import type { Counts, Inventory, Preset } from "./inventory";

export function parseOptionalCount(text: string | undefined): number | undefined {
  const normalized = (text ?? "").normalize("NFKC").replaceAll(",", "").trim();
  if (!normalized) return undefined;
  if (!/^\d+$/.test(normalized) || Number(normalized) > 99999) {
    throw new Error("個数は0〜99,999の整数で入力してください。");
  }
  return Number(normalized);
}

export function buildTargetUpdate(data: Inventory, draft: Record<string, Record<string, string>>) {
  const targets = structuredClone(data.targets ?? {});
  let changed = false;
  for (const place of data.places) for (const item of data.items) {
    const value = parseOptionalCount(draft[place.id]?.[item.id]);
    if (value === undefined || value === (targets[place.id]?.[item.id] ?? 0)) continue;
    targets[place.id] ??= {};
    targets[place.id][item.id] = value;
    changed = true;
  }
  return { targets, changed };
}

export function buildBatchEntries(data: Inventory, place: string, draft: Record<string, string>, operation: "adjust" | "transfer") {
  return data.items.flatMap(item => {
    const value = parseOptionalCount(draft[item.id]);
    if (value === undefined) return [];
    if (operation === "transfer" ? value === 0 : value === (data.counts[place]?.[item.id] ?? 0)) return [];
    return [{ item: item.id, quantity: value }];
  });
}

export type PresetDraft = Record<string, Record<string, string>>;

export function presetDraft(counts: Counts): PresetDraft {
  return Object.fromEntries(Object.entries(counts).map(([place, row]) =>
    [place, Object.fromEntries(Object.entries(row).map(([item, count]) => [item, String(count)]))]));
}

// Fill only untouched cells. A missing current count represents a real zero.
export function fillCurrent(data: Inventory, draft: PresetDraft, scope: string) {
  const next = { ...draft };
  for (const p of data.places) {
    if (scope && scope !== p.id) continue;
    const row = next[p.id] = { ...draft[p.id] };
    for (const i of data.items) {
      if (!row[i.id]?.trim()) row[i.id] = String(data.counts[p.id]?.[i.id] ?? 0);
    }
  }
  return next;
}

// Keep explicit zeros and values equal to today's counts for future use.
export function presetCounts(data: Inventory, draft: PresetDraft): Counts {
  const counts: Counts = {};
  for (const [pid, row] of Object.entries(draft)) {
    const place = data.places.find(p => p.id === pid);
    for (const [iid, raw] of Object.entries(row)) {
      if (!raw.trim()) continue;
      const item = data.items.find(i => i.id === iid);
      if (!place || !item) throw new Error("入力中に場所か備品が削除されました。設定を開き直してください。");
      const digits = raw.normalize("NFKC").trim();
      if (!/^(?:[0-9]+|[0-9]{1,2},[0-9]{3})$/.test(digits) || Number(digits.replace(",", "")) > 99999) {
        throw new Error(`${place.name}の${item.name}は0〜99,999の整数で入力してください。`);
      }
      (counts[pid] ??= {})[iid] = Number(digits.replace(",", ""));
    }
  }
  if (!Object.keys(counts).length) throw new Error("少なくとも1つ、個数を入力してください。");
  return counts;
}

export function presetPreview(data: Inventory, preset: Preset, scope: string) {
  return data.places.flatMap(place => {
    if (scope && place.id !== scope) return [];
    const rows = data.items.flatMap(item => {
      const after = preset.counts[place.id]?.[item.id];
      const before = data.counts[place.id]?.[item.id] ?? 0;
      return after === undefined || before === after ? [] : [{ item, before, after }];
    });
    return rows.length ? [{ place, rows }] : [];
  });
}
