import { useEffect, useRef, useState, type CSSProperties, type RefObject } from "react";
import { ArrowDownToLine, ArrowRight, ArrowUpRight, Bookmark, Check, ChevronLeft, ChevronRight, CircleAlert, Grid2X2, MapPin, Search, SlidersHorizontal, Table2, Target, X } from "lucide-react";
import { countAt, type Inventory, type Place, type Item } from "./inventory";

type Props = {
  data: Inventory;
  open: (mode: "adjust" | "transfer" | "targets", place?: string) => void;
  onItem: (id: string) => void;
  onPreset: (place: string) => void;
  onSettings: () => void;
  exportCSV: () => void;
};
const norm = (s: string) => s.trim().normalize("NFKC").toLowerCase();
const num = (n: number) => n.toLocaleString("ja-JP");
const targetAt = (data: Inventory, pid: string, item: string) => data.targets?.[pid]?.[item] ?? 0;

function CarouselButtons({ area, label, size }: { area: RefObject<HTMLDivElement | null>; label: string; size: number }) {
  const [state, setState] = useState({ prev: false, next: false });
  useEffect(() => {
    const el = area.current;
    if (!el) { setState({ prev:false, next:false }); return; }
    const measure = () => setState({ prev: el.scrollLeft > 2, next: el.scrollLeft + el.clientWidth < el.scrollWidth - 2 });
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    el.addEventListener("scroll", measure);
    measure();
    return () => { observer.disconnect(); el.removeEventListener("scroll", measure); };
  }, [area, size]);
  function page(direction: number) {
    const el = area.current;
    if (!el) return;
    const stride = (el.firstElementChild?.getBoundingClientRect().width ?? 0) + parseFloat(getComputedStyle(el).columnGap);
    const steps = Math.max(1, Math.round(el.clientWidth / stride));
    el.scrollBy({ left: steps * stride * direction, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
  }
  return state.prev || state.next ? <div className="rail-buttons">
    <button className="icon-button" disabled={!state.prev} onClick={() => page(-1)} aria-label={"前の"+label}><ChevronLeft/></button>
    <button className="icon-button" disabled={!state.next} onClick={() => page(1)} aria-label={"次の"+label}><ChevronRight/></button>
  </div> : null;
}

function SearchBox({ value, set, label }: { value:string; set:(q:string)=>void; label:string }) {
  return <div className="search"><Search size={17}/><input value={value} aria-label={label} placeholder={label} onChange={e=>set(e.target.value)}/>
    {value && <button aria-label={label.replace("を検索","の検索をクリア")} onClick={()=>set("")}><X size={16}/></button>}
  </div>;
}

export function Difference({ count, target }: {count:number;target:number}) {
  const gap = count-target;
  return target > 0 ? <span className={"difference "+(gap < 0 ? "short" : gap > 0 ? "over" : "just")}>
    {gap === 0 ? <><Check size={13}/>達成</> : <>{num(Math.abs(gap))}{gap<0 ? "不足" : "超過"}</>}
  </span> : <span className="no-target">未設定</span>;
}

const rowsPerPage = 6;

function StockList({data, place, items, onItem}: {
  data: Inventory; place: Place; items: Item[]; onItem: Props["onItem"];
}) {
  const [page, setPage] = useState(0);
  const last = Math.max(0, Math.ceil(items.length / rowsPerPage) - 1);
  const start = Math.min(page, last) * rowsPerPage;
  return <div className="stock-list">
    <div className="stock-list-heading"><span>備品</span><span>現在数</span><span>目標</span><span>過不足</span></div>
    {items.slice(start, start + rowsPerPage).map(i => {
      const count = countAt(data,place.id,i.id), target = targetAt(data,place.id,i.id);
      return <button className="stock-row" key={i.id} title={i.name} onClick={()=>onItem(i.id)}>
        <span>{i.name}</span><b>{num(count)}<small>{i.unit}</small></b><span>{target?num(target):"―"}</span>
        <Difference count={count} target={target}/>
      </button>;
    })}
    {last>0 && <div className="stock-pages">
      <button disabled={!start} aria-label={place.name+"の前の備品"} onClick={()=>setPage(Math.min(page,last)-1)}><ChevronLeft size={17}/>前へ</button>
      <span aria-live="polite">{start+1}–{Math.min(start+rowsPerPage,items.length)} / {items.length}件</span>
      <button disabled={page>=last} aria-label={place.name+"の次の備品"} onClick={()=>setPage(page+1)}>次へ<ChevronRight size={17}/></button>
    </div>}
  </div>;
}

export default function Dashboard({ data, open, onItem, onPreset, onSettings, exportCSV }: Props) {
  const [itemQuery,setItemQuery] = useState("");
  const [query,setQuery] = useState("");
  const [place,setPlace] = useState("");
  const [floor,setFloor] = useState("");
  const [shortage,setShortage] = useState(false);
  const [table,setTable] = useState(false);
  const summary = useRef<HTMLDivElement>(null);
  const grid = useRef<HTMLDivElement>(null);
  const find = norm(query);
  const summaryItems = data.items.filter(i => norm(i.name).includes(norm(itemQuery)));
  const extra = !norm(itemQuery);
  const statCount = summaryItems.length + (extra ? 2 : 0);
  const inFloor = data.places.filter(p => !floor || p.floor === floor);
  const matched = inFloor.filter(p => (!place || place===p.id) && (norm(p.name).includes(find) || data.items.some(i=>norm(i.name).includes(find))));
  const below = (pid:string, iid:string) => countAt(data,pid,iid) < targetAt(data,pid,iid);
  const itemsAt = (p:Place) => data.items.filter(i => (norm(p.name).includes(find) || norm(i.name).includes(find)) && (!shortage || below(p.id,i.id)));
  const places = shortage ? matched.filter(p => itemsAt(p).length > 0) : matched;
  const columns = data.items.filter(i => places.some(p => (norm(p.name).includes(find) || norm(i.name).includes(find)) && (!shortage || below(p.id,i.id))));
  const filtered = !!(query || floor || place || shortage);
  function reset() { setShortage(false); setQuery(""); setPlace(""); setFloor(""); }
  useEffect(()=>{ grid.current?.scrollTo(0,0); },[query,place,floor,shortage]);
  useEffect(()=>{ summary.current?.scrollTo(0,0); },[itemQuery]);
  useEffect(()=>{ if (place && !inFloor.some(p=>p.id===place)) setPlace(""); },[data,place,floor]);

  return <>
    <div className="section-heading item-summary-heading">
      <h2>備品の合計 <span>{summaryItems.length}種類</span></h2>
      <div className="summary-tools">
        <SearchBox label="備品を検索" value={itemQuery} set={setItemQuery}/>
        <CarouselButtons area={summary} label="備品" size={statCount}/>
      </div>
    </div>
    {statCount ? <div className="summary" role="region" aria-label="備品の合計" ref={summary}
      style={{"--cols": Math.min(4,Math.ceil(statCount/2))} as CSSProperties}>
      {summaryItems.map(i=>{
        const count = data.places.reduce((n,p)=>n+countAt(data,p.id,i.id),0);
        const target = data.places.reduce((n,p)=>n+targetAt(data,p.id,i.id),0);
        const occupied = data.places.filter(p=>countAt(data,p.id,i.id)>0).length;
        return <button key={i.id} className="stat item-stat" title={i.name+"の内訳"} onClick={()=>onItem(i.id)}>
          <span className="stat-top"><span>{i.name}</span><ChevronRight size={16}/></span>
          <span className="stat-detail">
            <span className={"stat-number"+(count>9999 ? " large-count":"")}>{num(count)}<small>{i.unit}</small></span>
            <span className="occupied"><MapPin size={13}/>{occupied}か所</span>
          </span>
          <span className="target-line">{target ? <><span>目標 <b>{num(target)}</b>{i.unit}</span><Difference count={count} target={target}/></> : <span>目標未設定</span>}</span>
        </button>;
      })}
      {extra && <>
        <button className="stat places-stat" onClick={onSettings}>
          <span className="stat-top">登録場所</span>
          <span className="stat-number">{data.places.length}<small>か所</small></span>
          <span className="target-line">場所を管理 <ArrowUpRight size={15}/></span>
        </button>
        <button className="stat presets-stat" onClick={()=>onPreset("")}>
          <span className="stat-top">保存した事前設定</span>
          <span className="stat-number">{data.presets?.length ?? 0}<small>件</small></span>
          <span className="target-line">{data.presets?.length ? "確認・適用" : "新しく作成"} <ArrowUpRight size={15}/></span>
        </button>
      </>}
    </div> : <div className="empty">該当する備品はありません。<button className="text-button" onClick={()=>setItemQuery("")}>検索をクリア</button></div>}

    <section className="inventory-section">
      <div className="section-heading">
        <h2>場所ごとの備品 <span>{places.length}</span></h2>
        <div className="carousel-controls">
          <div className="location-tools">
            <button className="small-button target-shortcut" onClick={()=>open("targets")}><Target size={17}/>目標を一括設定</button>
            <button className="small-button export" aria-label="CSVをダウンロード" onClick={exportCSV}><ArrowDownToLine size={17}/>CSV</button>
            {!table && <CarouselButtons area={grid} label="場所" size={places.length}/>}
          </div>
          <div className="switch" aria-label="表示方法">
            <button aria-pressed={!table} aria-label="カード表示" title="カード表示" onClick={()=>setTable(false)}><Grid2X2 size={17}/></button>
            <button aria-pressed={table} aria-label="一覧表で表示" title="一覧表で表示" onClick={()=>setTable(true)}><Table2 size={18}/></button>
          </div>
        </div>
      </div>
      <div className="toolbar">
        <div className="floor-tabs" aria-label="階で絞り込み">{["","1F","2F","3F","4F"].map(f=>
          <button key={f} aria-pressed={floor===f} onClick={()=>{setPlace("");setFloor(f);}}>{f || "すべて"}</button>)}</div>
        <button className="only-short" onClick={()=>setShortage(!shortage)} aria-pressed={shortage}><CircleAlert size={16}/>不足のみ</button>
        <SearchBox label="場所や備品を検索" value={query} set={setQuery}/>
        <select aria-label="場所で絞り込み" value={place} onChange={e=>setPlace(e.target.value)}>
          <option value="">すべての場所</option>{inFloor.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
      </div>
      {filtered && <div className="filter-status"><span>{places.length}か所を表示{shortage && " ・ 目標数に届いていない備品"}</span><button className="text-button" onClick={reset}><X size={14}/>絞り込みを解除</button></div>}
      {!places.length ? <div className="empty"><Search size={27}/><h3>{shortage && matched.length ? "不足している備品はありません" : "一致する場所・備品がありません"}</h3>
        {!data.places.length && <button className="small-button" onClick={onSettings}>場所を追加</button>}</div>
      : table ? <div className="comparison">
        <table><caption>場所別の現在数と目標数</caption><thead><tr><th>場所</th>{columns.map(i=><th key={i.id}><button onClick={()=>onItem(i.id)}>{i.name}<small>現在 / 目標（{i.unit}）</small></button></th>)}</tr></thead>
          <tbody>{places.map(p=><tr key={p.id}>
            <th scope="row"><button onClick={()=>open("adjust",p.id)} title="個数を設定">{p.floor && <small>{p.floor}</small>}{p.name}</button></th>
            {columns.map(i=>{
              const target=targetAt(data,p.id,i.id), count=countAt(data,p.id,i.id);
              const match=(!shortage||count<target) && (norm(p.name).includes(find)||norm(i.name).includes(find));
              return <td key={i.id}>{match ? <button onClick={()=>onItem(i.id)}><span><b>{num(count)}</b> / {target?num(target):"―"}</span>
                {target>0 && <Difference count={count} target={target}/>}</button> : "―"}</td>;
            })}
          </tr>)}</tbody>
        </table>
      </div> : <div className="location-grid" ref={grid} role="region" aria-label="場所ごとの備品">
        {places.map(p=><article key={p.id} className="location-card">
          <div className="location-header"><span className="place-icon"><MapPin size={19}/></span><h3>{p.name}</h3>{p.floor&&<span className="floor-badge">{p.floor}</span>}
            <button className="ps-place-open" onClick={()=>onPreset(p.id)} aria-label={p.name+"の事前設定"}><Bookmark size={15}/>事前設定</button></div>
          <StockList key={JSON.stringify([find,shortage,floor,place])} data={data} place={p} items={itemsAt(p)} onItem={onItem}/>
          <div className="location-actions">
            <button onClick={()=>open("adjust", p.id)}><SlidersHorizontal size={15}/>個数設定</button>
            <button onClick={()=>open("targets", p.id)}><Target size={15}/>目標設定</button>
            <button onClick={()=>open("transfer", p.id)}>移動 <ArrowRight size={15}/></button>
          </div>
        </article>)}
      </div>}
    </section>
  </>;
}
