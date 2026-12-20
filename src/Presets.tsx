import { useEffect, useRef, useState } from "react";
import { ArrowRight, Bookmark, Check, ChevronLeft, ChevronRight, Copy, MapPin, Pencil, Plus, RotateCcw, Trash2, X } from "lucide-react";
import { ApiError, inventoryRequest } from "./api";
import { fillCurrent, presetCounts, presetDraft, presetPreview, type PresetDraft } from "./bulkDraft";
import { countAt, type Inventory, type Item, type Place, type Preset, type PresetChange } from "./inventory";

type View = { type: "list" } | { type: "edit"; original?: Preset }
  | { type: "preview" | "delete"; original: Preset; data: Inventory; revision: number };
type Props = {
  data: Inventory; revision: number; initialPlace: string; actor: string; googleUser: boolean;
  setActor: (value: string) => void; refresh: () => Promise<void>;
  close: (message?: string) => void;
};
type Request = { id: string; revision: number; actor: string; change: PresetChange };
const placeName = (p: Place) => [p.floor, p.name].filter(Boolean).join("　");
const placeMode = (place: string) => !!place || window.matchMedia("(max-width: 680px)").matches;
const number = (v: number) => v.toLocaleString("ja-JP");

export default function Presets({ data, revision, initialPlace, actor, setActor, googleUser, refresh, close }: Props) {
  const presets = data.presets ?? [];
  const dialog = useRef<HTMLDialogElement>(null);
  const scrollArea = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<View>(() => ({ type: presets.length ? "list" : "edit" }));
  const [scope, setScope] = useState(initialPlace);
  const [single, setSingle] = useState(() => placeMode(initialPlace));
  const [placeId, setPlaceId] = useState(initialPlace || data.places[0]?.id);
  const [draft, setDraft] = useState<PresetDraft>({});
  const [name, setName] = useState("");
  const [dirty, setDirty] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [retry, setRetry] = useState<Request | null>(null);
  const locked = busy || !!retry;
  const selected = data.places.find(p => p.id === placeId) ?? data.places[0];
  const index = data.places.indexOf(selected);
  const matrix = view.type === "edit" && !single;
  const stale = (view.type === "preview" || view.type === "delete") && view.revision !== revision;
  const preview = view.type === "preview" ? presetPreview(view.data, view.original, scope) : [];
  const changes = preview.reduce((total, group) => total + group.rows.length, 0);
  const filled = Object.values(draft).map(row => Object.values(row).filter(v => v.trim()).length).filter(Boolean);
  const original = view.type !== "list" ? view.original : undefined;

  useEffect(() => {
    const el = dialog.current!;
    const old = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    el.showModal();
    return () => { el.close(); document.body.style.overflow = old; };
  }, []);
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = true; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
  useEffect(() => { scrollArea.current?.scrollTo(0, 0); }, [view, single, placeId, scope]);

  function leave(back = false) {
    if (busy || (retry && !confirm("通信結果が未確認です。閉じた後に履歴を確認してください。閉じますか？"))) return;
    if (!retry && dirty && !confirm("保存していない入力を破棄しますか？")) return;
    if (back && !retry) { setView({ type: "list" }); setDirty(false); setError(""); }
    else close();
  }
  function edit(preset?: Preset, duplicate = false) {
    setName(preset ? (duplicate ? (Array.from(preset.name).slice(0, 25).join("") + " のコピー") : preset.name) : "");
    setDraft(presetDraft(preset?.counts ?? {}));
    setSingle(placeMode(initialPlace));
    setPlaceId(initialPlace || data.places.find(p => preset?.counts[p.id])?.id || data.places[0]?.id);
    setView({ type: "edit", original: duplicate ? undefined : preset });
    setDirty(false); setError("");
  }
  function review(preset: Preset, type: "preview" | "delete") {
    setScope(initialPlace);
    setView({ type, original: preset, data, revision });
    setError("");
  }
  function buildChange(): PresetChange {
    if (view.type === "list" || stale) throw new Error("最新の内容を確認してください。");
    if (view.type === "delete") return { type: "preset_delete", presetId: view.original.id };
    if (view.type === "preview") {
      if (!changes) throw new Error("変更する個数がありません。");
      return { type: "preset_apply", presetId: view.original.id, ...(scope && { from: scope }) };
    }
    if (changedElsewhere)
      throw new Error("この設定はほかの人が変更しました。別名で保存するか、一覧から開き直してください。");
    const trimmed = name.trim();
    if (!trimmed) throw new Error("設定名を入力してください。");
    if (presets.some(p => p.id !== original?.id && p.name.normalize("NFKC") === trimmed.normalize("NFKC")))
      throw new Error("同じ名前の設定があります。別の名前を入力してください。");
    return { type: "preset_save", name: trimmed, counts: presetCounts(data, draft), presetId: original?.id };
  }
  async function submit() {
    if (busy) return;
    setError("");
    let request = retry;
    try {
      if (!actor.trim() && !googleUser && !request) throw new Error("履歴に表示する名前を入力してください。");
      request ??= { id: crypto.randomUUID(), actor: actor.trim(), revision, change: buildChange() };
      setBusy(true);
      await inventoryRequest(request);
      try { localStorage.setItem("festival-actor", request.actor); } catch {}
      const type = request.change.type;
      setRetry(null); setDirty(false);
      await refresh();
      close(type === "preset_save" ? "事前設定を保存しました。現在数は変わりません。"
        : type === "preset_apply" ? "事前設定を現在数に適用しました。" : "事前設定を削除しました。");
    } catch (e) {
      if (request && !(e instanceof ApiError && e.status < 500)) {
        setRetry(request);
        setError("保存結果を確認できません。同じ内容で再送しても重複しません。");
      } else {
        setRetry(null);
        setError(e instanceof Error ? e.message : "保存できませんでした。");
        if (e instanceof ApiError && [401, 403, 409].includes(e.status)) await refresh();
      }
    } finally { setBusy(false); }
  }
  function countInput(p: Place, i: Item) {
    const raw = draft[p.id]?.[i.id] ?? "";
    return <input aria-label={`${p.name}の${i.name}の事前設定`} type="text" inputMode="numeric" autoComplete="off"
      className={raw.trim() ? "is-filled" : ""} placeholder="―" value={raw}
      onChange={e => {
        const value = e.target.value;
        setDraft(old => ({ ...old, [p.id]: { ...old[p.id], [i.id]: value } }));
        setDirty(true); setError("");
      }}/>;
  }
  const changedElsewhere = view.type === "edit" && original &&
    JSON.stringify(presets.find(p => p.id === original.id)) !== JSON.stringify(original);
  const title = view.type === "list" ? "個数の事前設定" : view.type === "edit" ? (original ? "事前設定を編集" : "事前設定を作成")
    : view.type === "delete" ? "事前設定を削除" : "適用内容の確認";
  return <dialog ref={dialog} className={`preset-dialog${matrix ? " is-wide" : ""}`} aria-labelledby="preset-title"
    onCancel={e => { e.preventDefault(); leave(); }}>
    <div className="ps-heading">
      <span className="ps-icon"><Bookmark size={21}/></span><h2 id="preset-title">{title}</h2>
      <button aria-label="閉じる" disabled={busy} onClick={() => leave()}><X size={21}/></button>
    </div>
    <div className="ps-content" ref={scrollArea}>
      <fieldset disabled={locked}>
        {view.type === "list" && <>
          <p className="ps-hint">保存した設定はチーム全員で使えます。「適用内容を確認」から、場所を選んで現在数を変更できます。</p>
          {!presets.length && <p className="ps-info">保存した設定はありません。</p>}
          {presets.map(p => {
            const rows = Object.values(p.counts).filter(row => Object.keys(row).length);
            return <article className="ps-card" key={p.id}>
              <h3>{p.name}</h3>
              <p>{rows.length}か所 ・ {rows.reduce((n, row) => n + Object.keys(row).length, 0)}項目</p>
              <div className="ps-actions">
                <button onClick={() => edit(p)}><Pencil size={15}/>編集</button>
                <button onClick={() => edit(p, true)} disabled={presets.length >= 20}><Copy size={15}/>複製</button>
                <button onClick={() => review(p, "delete")} aria-label={p.name + "を削除"}><Trash2 size={16}/></button>
                <button className="ps-next" onClick={() => review(p, "preview")} disabled={!rows.length}>適用内容を確認<ArrowRight size={16}/></button>
              </div>
            </article>;
          })}
        </>}
        {view.type === "edit" && <>
          <p className="ps-hint">保存だけでは現在数も目標数も変わりません。<br/>空欄は適用の対象外です。<b>0 にする場合は「0」</b>を入力します。</p>
          <label>設定名<input value={name} maxLength={30} placeholder="例：文化祭の準備日" onChange={e => { setName(e.target.value); setDirty(true); setError(""); }}/></label>
          <div className="ps-bar">
            <div className="ps-switch">
              <button aria-pressed={single} onClick={() => setSingle(true)}>場所ごと</button>
              <button aria-pressed={!single} onClick={() => setSingle(false)}>一覧表</button>
            </div>
            <button className="ps-fill" onClick={() => {
              setDraft(fillCurrent(data, draft, single ? selected.id : "")); setDirty(true); setError("");
            }} disabled={!selected || !data.items.length}><Copy size={15}/>空欄に現在数を入れる</button>
          </div>
          {!selected || !data.items.length ? <p className="ps-info">先に「場所と備品の設定」で場所と備品を追加してください。</p>
            : single ? <>
              <div className="ps-places">
                <button aria-label="前の場所" disabled={!index} onClick={() => setPlaceId(data.places[index - 1].id)}><ChevronLeft size={20}/></button>
                <select aria-label="入力する場所" value={selected.id} onChange={e => setPlaceId(e.target.value)}>
                  {data.places.map((p, n) => <option key={p.id} value={p.id}>{n + 1}. {placeName(p)}{Object.values(draft[p.id] ?? {}).some(v => v.trim()) ? "　✓" : ""}</option>)}
                </select>
                <button aria-label="次の場所" disabled={index === data.places.length - 1} onClick={() => setPlaceId(data.places[index + 1].id)}><ChevronRight size={20}/></button>
              </div>
              <table className="ps-table"><thead><tr><th>備品</th><th>現在数</th><th>設定する数</th></tr></thead>
                <tbody>{data.items.map(i => <tr key={i.id}><th>{i.name}</th><td>{number(countAt(data, selected.id, i.id))}{i.unit}</td><td>{countInput(selected, i)}</td></tr>)}</tbody>
              </table>
            </> : <div className="ps-grid">
              <table className="ps-table"><thead><tr><th>場所</th>{data.items.map(i => <th key={i.id}>{i.name}<small>{i.unit}</small></th>)}</tr></thead>
                <tbody>{data.places.map(p => <tr key={p.id}><th>{p.floor && <small>{p.floor}</small>}{p.name}</th>
                  {data.items.map(i => <td key={i.id}>{countInput(p, i)}<small>現在 {number(countAt(data, p.id, i.id))}</small></td>)}</tr>)}</tbody>
              </table>
            </div>}
        </>}
        {view.type === "delete" && <p className="ps-hint">チーム共有の「{view.original.name}」を削除しますか？ 削除した設定は元に戻せません。現在数と目標数は変わりません。</p>}
        {view.type === "preview" && <>
          <h3>{view.original.name}</h3>
          <label>適用する場所<select value={scope} onChange={e => setScope(e.target.value)}>
            <option value="">設定のあるすべての場所</option>
            {view.data.places.filter(p => p.id === scope || Object.keys(view.original.counts[p.id] ?? {}).length > 0).map(p =>
              <option key={p.id} value={p.id}>{placeName(p)}のみ</option>)}
          </select></label>
          {!changes ? <p className="ps-info">{scope && !Object.keys(view.original.counts[scope] ?? {}).length ? "この場所には設定がありません。" : "現在数と同じです。変更する項目はありません。"}</p> :
            <p className="ps-hint"><b>{preview.length}か所・{changes}項目</b>の現在数を下記の数に変更します。<br/>表示のない項目と目標数は変わりません。</p>}
          {preview.map(({ place, rows }) => <section key={place.id} className="ps-diff">
            <h4><MapPin size={16}/>{placeName(place)}</h4>
            {rows.map(({ item, before, after }) => <div key={item.id}><span>{item.name}</span>
              <span>{number(before)}{item.unit}</span><ArrowRight size={16}/><b>{number(after)}{item.unit}</b></div>)}
          </section>)}
        </>}
        {view.type !== "list" && !googleUser && <label className="ps-actor">履歴に表示する名前（必須）<input value={actor} onChange={e => setActor(e.target.value)} maxLength={40}/></label>}
      </fieldset>
    </div>
    <div className="ps-footer">
      {changedElsewhere && !locked && <p role="alert">ほかの人が設定を変更しました。
        <button onClick={() => { setView({type: "edit"}); setError(""); setDirty(true); }}>入力内容を残して新規作成</button></p>}
      {error && <p role="alert">{error}</p>}
      {stale && !locked && <p role="alert">データが更新されました。最新の内容を確認してください。</p>}
      <div className="ps-buttons">
        {view.type === "list" ? <>
          <small>{presets.length} / 20 件</small><button className="primary" disabled={presets.length >= 20} onClick={() => edit()}><Plus size={18}/>新規作成</button>
        </> : <>
          <button disabled={locked} onClick={() => leave(true)}><ChevronLeft size={16}/>一覧</button>
          {view.type === "edit" && <small>{filled.length}か所・{filled.reduce((n, x) => n + x, 0)}項目</small>}
          {stale && !locked && original ? <button className="primary" onClick={() => {
            const fresh = presets.find(p => p.id === original.id);
            if (fresh && (view.type === "preview" || view.type === "delete")) {
              setView({ ...view, revision, data, original: fresh }); setError("");
            } else { setView({ type: "list" }); setError("この設定は削除されました。"); }
          }}><RotateCcw size={16}/>最新の内容を確認</button>
          : <button className="primary" onClick={submit} disabled={busy || (!retry && (!!changedElsewhere || (view.type === "preview" && !changes)))}>
            {!busy && <Check size={17}/>}{busy ? "保存中…" : retry ? "同じ内容で再送" : view.type === "edit" ? "設定を保存" : view.type === "delete" ? "削除する" : "現在数に適用"}
          </button>}
        </>}
      </div>
    </div>
  </dialog>;
}
