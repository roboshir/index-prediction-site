import { createContext, useContext, Fragment, useEffect, useMemo, useState } from "react";
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { BarChart3, Check, Crown, Search, Trophy } from "lucide-react";
import { LegalPage } from "./LegalPage";
import { StockSelectionIllustration, WeightIllustration } from "./StepIllustrations";
import { entryWindow } from "./contestSchedule";
import { api } from "./api";
import type { EntryDetail, EntryResult, RankingRow, StockOption, StockPick } from "./types";

type Page = "home" | "entry" | "complete" | "ranking" | "lookup" | "participants" | "index" | "terms" | "privacy";
type Navigate = (page:Page,id?:string)=>void;
const defaultStocks = ["7203", "9984", "6758", "8306", "9432"];
const stockNames: Record<string, string> = { "7203":"トヨタ自動車", "9984":"ソフトバンクG", "6758":"ソニーG", "8306":"三菱UFJ", "9432":"NTT", "8058":"三菱商事", "7974":"任天堂", "6861":"キーエンス", "6501":"日立製作所", "4502":"武田薬品" };

function Button({ children, onClick, kind = "primary", disabled = false, type = "button" }: { children: React.ReactNode; onClick?: () => void; kind?: "primary"|"ghost"|"outline"; disabled?: boolean; type?: "button"|"submit" }) { return <button type={type} disabled={disabled} onClick={onClick} className={`btn ${kind}`}>{children}</button>; }
function Card({ children, className = "" }: { children: React.ReactNode; className?: string }) { return <section className={`card ${className}`}>{children}</section>; }
function Rate({ value }: { value: number }) { return <span className={value >= 0 ? "positive" : "negative"}>{value >= 0 ? "+" : ""}{value.toFixed(2)}%</span>; }

type ContestData = Awaited<ReturnType<typeof api.contest>>["contest"];
const ContestContext = createContext<{contest:ContestData;rankingContest:ContestData;open:boolean;label:string;state:string}>({contest:null,rankingContest:null,open:false,label:"受付状況を確認中…",state:"loading"});
function useContestSchedule(){
  const [contest,setContest]=useState<ContestData>(null);
  const [rankingContest,setRankingContest]=useState<ContestData>(null);
  const [ready,setReady]=useState(false);
  const [failed,setFailed]=useState(false);
  const [clock,setClock]=useState({server:Date.now(),received:performance.now()});
  const [now,setNow]=useState(Date.now());
  useEffect(()=>{
    let active=true;
    const refresh=()=>api.contest().then(data=>{if(active){setContest(data.contest);setRankingContest(data.rankingContest);setClock({server:data.serverNow,received:performance.now()});setNow(data.serverNow);setReady(true);setFailed(false)}}).catch(()=>{if(active){setFailed(true);setReady(true)}});
    void refresh();
    const timer=window.setInterval(()=>{void refresh()},30000);
    const focus=()=>{void refresh()};
    window.addEventListener("focus",focus);
    return()=>{active=false;window.clearInterval(timer);window.removeEventListener("focus",focus)};
  },[]);
  useEffect(()=>{const tick=()=>setNow(clock.server+performance.now()-clock.received);tick();const timer=window.setInterval(tick,1000);return()=>window.clearInterval(timer)},[clock]);
  return {contest,rankingContest,...(!ready?{open:false,label:"受付状況を確認中…",state:"loading"}:failed?{open:false,label:"受付状況を取得できません",state:"error"}:entryWindow(contest,now))};
}

export default function App() {
  const schedule=useContestSchedule();
  const initialRoute=window.location.pathname.match(/^\/(index|participants)\/([^/]+)$/);
  const [page, setPage] = useState<Page>((initialRoute?.[1] as Page | undefined) ?? pageFromPath(window.location.pathname));
  const [detailId,setDetailId]=useState(decodeURIComponent(initialRoute?.[2] ?? ""));
  const [completed, setCompleted] = useState<EntryResult | null>(null);
  useEffect(()=>{const onPop=()=>{const route=window.location.pathname.match(/^\/(index|participants)\/([^/]+)$/);setDetailId(decodeURIComponent(route?.[2] ?? ""));setPage((route?.[1] as Page | undefined) ?? pageFromPath(window.location.pathname))};window.addEventListener("popstate",onPop);return()=>window.removeEventListener("popstate",onPop)},[]);
  const navigate:Navigate = (next,id) => { const path=(next==="index"||next==="participants")&&id?`/${next}/${encodeURIComponent(id)}`:["ranking","terms","privacy","entry"].includes(next)?`/${next}`:"/";window.history.pushState({},"",path);setDetailId(id||"");setPage(next);window.scrollTo({ top: 0, behavior: "smooth" }); };
  return <ContestContext.Provider value={schedule}><div className="app"><Header page={page} navigate={navigate}/><main>
    {page === "home" && <HomePage navigate={navigate}/>} {page === "entry" && <EntryPage key={schedule.contest?.id??"none"} onDone={(v) => { setCompleted(v); navigate("complete"); }}/>} {page === "complete" && completed && <CompletePage result={completed} navigate={navigate}/>} {page === "ranking" && <RankingPage key={schedule.rankingContest?.id??"none"} navigate={navigate}/>} {page === "lookup" && <LookupPage/>} {page === "participants" && <ParticipantsPage key={detailId} contestId={detailId}/>} {page === "index" && <IndexPage id={detailId} navigate={navigate}/>}
    {(page === "terms" || page === "privacy") && <LegalPage kind={page}/>}
  </main><Footer/></div></ContestContext.Provider>;
}

function pageFromPath(path:string):Page { return path==="/terms"?"terms":path==="/privacy"?"privacy":path==="/ranking"?"ranking":path==="/entry"?"entry":"home"; }

function Header({ page, navigate }: { page: Page; navigate: (p: Page) => void }) { const schedule=useContext(ContestContext); const nav: Array<[Page,string]> = [["home","トップ"],["ranking","ランキング"]]; return <header className="header"><button className="brand" onClick={() => navigate("home")}><span className="brand-mark">M</span><span>マイ指数レース</span></button><nav>{nav.map(([p,l]) => <button key={p} className={page===p?"active":""} onClick={() => navigate(p)}>{l}</button>)}</nav><Button disabled={!schedule.open} onClick={() => navigate("entry")}>{schedule.label}</Button></header>; }

function HomePage({ navigate }: { navigate: Navigate }) {
  const schedule=useContext(ContestContext);
  const {contest}=schedule;
  return <><section className="hero"><div className="eyebrow">FREE SIMULATION CONTEST</div><h1>選ぶのは、<em>5銘柄。</em><br/>競うのは、あなたの視点。</h1><p>日本株5銘柄と構成比率を決めて、オリジナル指数を作り、上昇率を競って賞品をGETしよう。実際の投資や金銭取引はありません。</p><div className="hero-actions"><Button disabled={!schedule.open} onClick={() => navigate("entry")}>{schedule.label}</Button><Button kind="outline" onClick={() => navigate("ranking")}>ランキングを見る</Button></div></section>
  <section className="section contest"><div><div className="eyebrow">次回大会</div><h2>{contest?.name || "次回大会は未定です"}</h2><p>{schedule.open?"参加無料。5銘柄のウェイト合計を100%にしてエントリーしてください。":schedule.label}</p>{contest&&<ContestPrizes contest={contest}/>}</div>{contest&&<div className="stats"><div><small>エントリー期間（日本時間）</small><strong>{contest?.entryStart} — {contest?.entryEnd}</strong></div><div><small>コンテスト期間</small><strong>{contest?.contestStart} — {contest?.contestEnd}</strong></div><div><small>次回大会の参加者</small><span className="participant-stat-actions"><strong>{contest.participantCount}<span>人</span></strong><a className="participant-list-link" href={`/participants/${contest.id}`}>参加者一覧を見る <span aria-hidden="true">→</span></a></span></div></div>}</section>
  <HomeRanking navigate={navigate}/>
  <section className="section"><div className="section-head"><div><div className="eyebrow">HOW IT WORKS</div><h2>3ステップで参加</h2></div></div><div className="steps"><Card><span>01</span><Crown/><h3>5銘柄を選ぶ</h3><p>日本株から重複しない5銘柄を選択します。</p><StockSelectionIllustration/></Card><Card><span>02</span><BarChart3/><h3>比率を決める</h3><p>各5〜50%、合計100%になるよう調整します。</p><WeightIllustration/></Card><Card><span>03</span><Trophy/><h3>上昇率を競う</h3><p>ランキングTOP3を目指して、賞品をGETしよう！</p><PrizeIllustration/></Card></div></section></>;
}

function ContestPrizes({ contest }: { contest: NonNullable<ContestData> }) {
  return <div className="monthly-prizes"><div className="prize-title"><Trophy/><div><small>{contest.name}の賞品</small><strong>上位3名にプレゼント</strong></div></div><div className="prize-list">{[{name:contest.prize1Name,amount:contest.prize1Amount},{name:contest.prize2Name,amount:contest.prize2Amount},{name:contest.prize3Name,amount:contest.prize3Amount}].map((prize,i)=><div className={`prize${i===0?" first":""}`} key={i}><span>{i+1}位</span><strong>{prize.amount.toLocaleString("ja-JP")}円分</strong><small>{prize.name}</small></div>)}</div></div>;
}

function ParticipantsPage({ contestId }: { contestId: string }) {
  const [page, setPage] = useState(1);
  const [data, setData] = useState<Awaited<ReturnType<typeof api.participants>> | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    api.participants(contestId, page)
      .then(result => { if (active) setData(result); })
      .catch(error => { if (active) setError(error.message); });
    return () => { active = false; };
  }, [contestId, page]);

  function changePage(next: number) {
    setData(null);
    setError("");
    setPage(next);
  }

  return <div className="page ranking-page">
    <nav className="breadcrumb" aria-label="パンくずリスト"><a href="/">トップページ</a><span aria-hidden="true">›</span><span aria-current="page">参加者一覧</span></nav>
    <div className="page-title"><h1>参加者一覧</h1>{data && <p>{data.contestName} · {data.total}人</p>}</div>
    {error ? <p role="alert">{error}</p> : !data ? <p role="status">読み込み中…</p> : <Card>
      {data.items.length ? <div className="table-wrap"><table><thead><tr><th>ニックネーム</th><th>指数名</th></tr></thead>
        <tbody>{data.items.map(entry => <tr key={entry.entryPublicId}><td>{entry.nickname}</td>
          <td><a className="participant-list-link" href={`/index/${encodeURIComponent(entry.entryPublicId)}`}>{entry.indexName}</a></td></tr>)}</tbody></table></div>
        : <p>まだ参加者はいません。</p>}
      {data.totalPages > 1 && <div className="pager">
        <Button kind="outline" disabled={data.page <= 1} onClick={() => changePage(data.page - 1)}>前へ</Button>
        <span>{data.page} / {data.totalPages}</span>
        <Button kind="outline" disabled={data.page >= data.totalPages} onClick={() => changePage(data.page + 1)}>次へ</Button>
      </div>}
    </Card>}
  </div>;
}

function HomeRanking({ navigate }: { navigate: (p: Page) => void }) {
  const {rankingContest}=useContext(ContestContext);
  const [rows,setRows]=useState<RankingRow[]>([]); const [asOf,setAsOf]=useState<string|null>(null);
  useEffect(()=>{setRows([]);setAsOf(null);let active=true;api.rankings(1).then(r=>{if(active){setRows(r.items.slice(0,5));setAsOf(r.asOf)}}).catch(()=>{if(active){setRows([]);setAsOf(null)}});return()=>{active=false}},[rankingContest?.id]);
  return <section className="section home-ranking"><div className="section-head ranking-heading"><div><div className="eyebrow">{rankingContest ? `開催中の大会 · ${rankingContest.name}` : "開催中の大会はありません"}</div><h2>現在のランキング</h2><p>{asOf?`${asOf} 終値時点`:"株価データの反映をお待ちください"}</p></div><Button kind="outline" onClick={()=>navigate("ranking")}>全ランキングを見る</Button></div>{rankingContest&&<ContestPrizes contest={rankingContest}/>}<RankingDisclosure/><Card><div className="table-wrap"><table><thead><tr><th>順位</th><th>ニックネーム</th><th>指数名</th><th>現在指数</th><th>騰落率</th></tr></thead><tbody><RankingRows rows={rows} navigate={navigate}/></tbody></table></div></Card></section>;
}

function PrizeIllustration(){return <svg className="prize-illustration" viewBox="0 0 280 135" fill="none" aria-hidden="true"><ellipse cx="140" cy="123" rx="115" ry="9" fill="#edf4e7"/><path d="M49 80h59v42H49z" fill="#dbe8ed"/><path d="M108 56h64v66h-64z" fill="#f8d66d"/><path d="M172 91h59v31h-59z" fill="#f1ddca"/><g fill="#374132" fontFamily="sans-serif" fontSize="20" fontWeight="700" textAnchor="middle"><text x="79" y="107">2</text><text x="140" y="94">1</text><text x="201" y="114">3</text></g><path d="M126 15h28v13a14 14 0 0 1-28 0V15Z" fill="#efb92c"/><path d="M126 19h-9v6c0 8 7 12 14 12m23-18h9v6c0 8-7 12-14 12m-9 6v10m-9 0h18" stroke="#bc8814" strokeWidth="3" strokeLinecap="round"/><path d="m67 36 3 7 8 1-6 5 2 8-7-4-7 4 2-8-6-5 8-1Zm143-12 2 5 6 1-4 4 1 6-5-3-5 3 1-6-4-4 6-1Z" fill="#a8cf55"/><path d="m90 23 5 6m91 27 6-4m-153 13 6-3m191 4 5 6" stroke="#91b74d" strokeWidth="3" strokeLinecap="round"/></svg>}

function RankingDisclosure(){return <p className="ranking-disclosure">構成銘柄は現在すべて公開しています。近日中に、上位5位は5銘柄すべて、6位以下は5銘柄のうち3銘柄のみの公開へ変更予定です。</p>}

function EntryPage({ onDone }: { onDone: (v: EntryResult) => void }) {
  const [form, setForm] = useState({ contact:"", nickname:"", indexName:"" }); const [picks,setPicks]=useState<StockPick[]>(defaultStocks.map((code)=>({code,weight:20}))); const [error,setError]=useState(""); const [loading,setLoading]=useState(false);
  const schedule=useContext(ContestContext);
  const [agreed,setAgreed]=useState(false);
  const total=useMemo(()=>picks.reduce((s,p)=>s+Number(p.weight),0),[picks]);
  const submit=async(e:React.FormEvent)=>{e.preventDefault();setError(""); if(!schedule.open)return setError(schedule.label); if(!agreed)return setError("利用規約とプライバシーポリシーをご確認のうえ、同意してください。"); if(picks.some(p=>!p.code))return setError("5つすべての銘柄を検索結果から選んでください。"); if(new Set(picks.map(p=>p.code)).size!==5)return setError("同じ銘柄は選択できません。"); if(total!==100)return setError("ウェイト合計を100%にしてください。"); setLoading(true); try{onDone(await api.createEntry({...form,stocks:picks,contestId:schedule.contest!.id}));}catch(e){setError(e instanceof Error?e.message:"登録できませんでした。");}finally{setLoading(false)}};
  if(!schedule.open)return <div className="page narrow"><div className="page-title"><div className="eyebrow">ENTRY</div><h1>エントリー受付</h1></div><Card><p role="status">{schedule.label}</p>{schedule.contest&&<p>受付期間：{schedule.contest.entryStart} 0:00 〜 {schedule.contest.entryEnd} 23:59（日本時間）</p>}<a href="/">トップページへ戻る</a></Card></div>;
  return <div className="page narrow"><div className="page-title"><div className="eyebrow">ENTRY</div><h1>オリジナル指数を作る</h1></div><form onSubmit={submit}><Card><h2>基本情報</h2><div className="form-grid"><div className="entry-contact">
  <label>連絡先<input type="text" autoCapitalize="none" spellCheck={false} placeholder="メールアドレスまたは @ユーザー名" aria-describedby="contact-note" required maxLength={254} value={form.contact} onChange={e=>setForm({...form, contact:e.target.value})}/></label>
  <small id="contact-note" className="field-note">入賞時のご連絡に使用します。Xを入力する場合はDMを受け取れるようにしてください。</small>
</div><label>ニックネーム<input required maxLength={30} value={form.nickname} onChange={e=>setForm({...form,nickname:e.target.value})}/></label><label>オリジナル指数名<input required maxLength={40} value={form.indexName} onChange={e=>setForm({...form,indexName:e.target.value})}/></label></div></Card><Card><div className="stock-head"><div><h2>5銘柄と構成比率</h2><p>証券コードまたは銘柄名で検索。各5〜50%、合計100%</p></div><div className={total===100?"total ok":"total"}>合計 <strong>{total}%</strong></div></div><div className="stock-list">{picks.map((pick,i)=><div className="stock-row" key={i}><span className="num">{i+1}</span><StockSearch value={pick.code} label={`${i+1}銘柄目`} onChange={code=>setPicks(picks.map((p,j)=>j===i?{...p,code}:p))}/><label className="weight"><input type="number" min="5" max="50" required value={pick.weight} onChange={e=>setPicks(picks.map((p,j)=>j===i?{...p,weight:Number(e.target.value)}:p))}/><span>%</span></label></div>)}</div></Card>{error&&<div className="error">{error}</div>}<label className="consent-check"><input type="checkbox" required checked={agreed} onChange={e=>setAgreed(e.target.checked)}/><span><a href="/terms" target="_blank" rel="noopener noreferrer">利用規約</a>と<a href="/privacy" target="_blank" rel="noopener noreferrer">プライバシーポリシー</a>を確認し、同意します（別タブで開きます）。</span></label><Button type="submit" disabled={loading||!agreed}>{loading?"登録しています…":schedule.label}</Button></form></div>;
}

function StockSearch({ value, label, onChange }: { value: string; label: string; onChange: (code: string) => void }) {
  const [query,setQuery]=useState(value); const [items,setItems]=useState<StockOption[]>([]); const [open,setOpen]=useState(false); const [loading,setLoading]=useState(false);
  useEffect(()=>{if(!open)return;const timer=window.setTimeout(()=>{setLoading(true);api.stocks(query).then(r=>setItems(r.items)).catch(()=>setItems([])).finally(()=>setLoading(false))},180);return()=>window.clearTimeout(timer)},[query,open]);
  const choose=(stock:StockOption)=>{onChange(stock.code);setQuery(`${stock.code}｜${stock.name}`);setOpen(false)};
  return <div className="stock-search"><input role="combobox" aria-label={label} aria-expanded={open} autoComplete="off" value={query} placeholder="コード・銘柄名で検索" onFocus={()=>setOpen(true)} onBlur={()=>window.setTimeout(()=>setOpen(false),120)} onChange={e=>{setQuery(e.target.value);onChange("");setOpen(true)}}/>{open&&<div className="stock-options" role="listbox">{loading?<div className="stock-option muted">検索中…</div>:items.length?items.map(stock=><button type="button" role="option" key={stock.code} onMouseDown={e=>e.preventDefault()} onClick={()=>choose(stock)}><strong>{stock.code}</strong><span>{stock.name}</span><small>{stock.market}</small></button>):<div className="stock-option muted">該当する銘柄がありません</div>}</div>}</div>;
}

function CompletePage({result,navigate}:{result:EntryResult;navigate:Navigate}) { return <div className="page narrow"><Card className="complete"><div className="success"><Check/></div><div className="eyebrow">ENTRY COMPLETE</div><h1>エントリーが完了しました</h1><p>ご自身の指数は、下のボタンから確認できます。</p><div className="summary"><div><small>ニックネーム</small><strong>{result.nickname}</strong></div><div><small>指数名</small><strong>{result.indexName}</strong></div>{result.stocks.map(s=><div key={s.code}><span>{s.code} {s.name||stockNames[s.code]||""}</span><b>{s.weight}%</b></div>)}</div><Button onClick={()=>navigate("index",result.entryPublicId)}>登録した指数を見る</Button></Card></div>; }

const compositionColors=["#74b900","#3185d8","#ee8b16","#9b5bd6","#dc4f70"];
function sortedStocks(stocks:RankingRow["stocks"]){return [...stocks].sort((a,b)=>b.weight-a.weight||a.code.localeCompare(b.code,"ja"))}
function CompositionPie({stocks}:{stocks:RankingRow["stocks"]}){const sorted=sortedStocks(stocks);let position=0;const segments=sorted.map((stock,i)=>{const start=position;position+=stock.weight;return `${compositionColors[i%compositionColors.length]} ${start}% ${position}%`});return <div className="composition-pie"><strong>構成比</strong><div className="pie-visual" style={{background:`conic-gradient(${segments.join(",")})`}} role="img" aria-label={sorted.map(stock=>`${stock.code} ${stock.name} ${stock.weight}%`).join("、")}><span>5銘柄</span></div><div className="pie-legend">{sorted.map((stock,i)=><div key={stock.code}><i style={{background:compositionColors[i%compositionColors.length]}}/><span className="pie-legend-label" title={`${stock.code} ${stock.name}`}><strong>{stock.code}</strong> {stock.name}</span><b>{stock.weight}%</b></div>)}</div></div>}

function RankingRows({rows,navigate}:{rows:RankingRow[];navigate:Navigate}){return <>{rows.map(r=><tr className="ranking-row" key={r.entryPublicId}><td><b className="rank">{r.rank}</b></td><td>{r.nickname}</td><td>{r.indexName}<button type="button" className="composition-toggle" onClick={()=>navigate("index",r.entryPublicId)}>詳しく見る</button></td><td>{r.indexValue.toFixed(2)}</td><td><Rate value={r.returnRate}/></td></tr>)}{!rows.length&&<tr><td colSpan={5} className="empty">ランキングデータはまだありません。</td></tr>}</>}

function RankingBreadcrumb({ navigate, detail = false }: { navigate: Navigate; detail?: boolean }) {
  const follow = (event: React.MouseEvent<HTMLAnchorElement>, page: "home" | "ranking") => {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    navigate(page);
  };

  return <nav className="breadcrumb" aria-label="パンくずリスト">
    <a href="/" onClick={event => follow(event, "home")}>トップページ</a>
    <span aria-hidden="true">›</span>
    {detail ? <>
      <a href="/ranking" onClick={event => follow(event, "ranking")}>ランキング</a>
      <span aria-hidden="true">›</span>
      <span aria-current="page">指数詳細</span>
    </> : <span aria-current="page">ランキング</span>}
  </nav>;
}

function RankingPage({navigate}:{navigate:Navigate}){
  const {rankingContest}=useContext(ContestContext);
  const[rows,setRows]=useState<RankingRow[]>([]);
  const[page,setPage]=useState(1);const[total,setTotal]=useState(1);
  const[asOf,setAsOf]=useState<string|null>(null);const[error,setError]=useState("");
  const[query,setQuery]=useState("");const[field,setField]=useState("all");
  const[filter,setFilter]=useState({query:"",field:"all"});const[loading,setLoading]=useState(false);
  useEffect(()=>{
    let active=true;setLoading(true);setError("");setRows([]);
    api.rankings(page,filter.query,filter.field).then(r=>{if(active){setRows(r.items);setTotal(r.totalPages);setAsOf(r.asOf)}})
      .catch(e=>{if(active)setError(e.message)}).finally(()=>{if(active)setLoading(false)});
    return()=>{active=false};
  },[page,filter]);
  const search=(e:React.FormEvent)=>{e.preventDefault();setPage(1);setFilter({query:query.trim(),field})};
  return <div className="page ranking-page"><RankingBreadcrumb navigate={navigate}/>
  <div className="page-title"><div className="eyebrow">{rankingContest ? `開催中の大会 · ${rankingContest.name}` : "開催中の大会はありません"}</div><h1>ランキング</h1>{asOf&&<p>{asOf} 終値時点の最新順位です。</p>}{rankingContest&&<ContestPrizes contest={rankingContest}/>}<RankingDisclosure/></div>
    <Card><form className="ranking-search" role="search" onSubmit={search}>
      <label>検索対象<select value={field} onChange={e=>setField(e.target.value)}><option value="all">すべて</option><option value="nickname">ニックネーム</option><option value="indexName">指数名</option></select></label>
      <label>キーワード<input type="search" maxLength={100} placeholder="ニックネーム・指数名で検索" value={query} onChange={e=>setQuery(e.target.value)}/></label>
      <Button type="submit">検索</Button><Button kind="outline" onClick={()=>{setQuery("");setField("all");setPage(1);setFilter({query:"",field:"all"})}}>クリア</Button>
    </form><div className="table-wrap" aria-busy={loading}><table><thead><tr><th>順位</th><th>ニックネーム</th><th>指数名</th><th>現在指数</th><th>騰落率</th></tr></thead><tbody>
      {loading?<tr><td colSpan={5} className="empty" role="status">読み込み中…</td></tr>:error?<tr><td colSpan={5} className="empty">ランキングを取得できませんでした。</td></tr>:filter.query&&!rows.length?<tr><td colSpan={5} className="empty" role="status">該当する指数はありません。</td></tr>:<RankingRows rows={rows} navigate={navigate}/>}
    </tbody></table></div>{error&&<div className="error">{error}</div>}<div className="pager"><Button kind="outline" disabled={loading||page<=1} onClick={()=>setPage(page-1)}>前へ</Button><span>{page} / {total}</span><Button kind="outline" disabled={loading||page>=total} onClick={()=>setPage(page+1)}>次へ</Button></div></Card></div>;
}

function LookupPage(){const[id,setId]=useState("");const[data,setData]=useState<EntryDetail|null>(null);const[error,setError]=useState("");const search=async(e:React.FormEvent)=>{e.preventDefault();setError("");try{setData(await api.entry(id.trim()))}catch(e){setData(null);setError(e instanceof Error?e.message:"見つかりませんでした")}};return <div className="page"><div className="page-title"><div className="eyebrow">MY RESULT</div><h1>自分の成績を確認</h1></div><form className="search-box" onSubmit={search}><Search/><input aria-label="Entry ID" placeholder="Entry IDを入力" value={id} onChange={e=>setId(e.target.value)}/><Button type="submit">確認する</Button></form>{error&&<div className="error">{error}</div>}{data&&<div className="result-grid"><Card className="score"><small>CURRENT RANK</small><strong>{data.rank?`${data.rank}位`:'—'}</strong><div><span>現在指数 <b>{data.indexValue.toFixed(2)}</b></span><span>騰落率 <b><Rate value={data.returnRate}/></b></span></div></Card><Card><h2>{data.indexName}</h2><p>{data.nickname} さん</p><div className="holdings">{data.stockReturns.map(s=><div key={s.code}><span>{s.code} {s.name||stockNames[s.code]||""}<small>{s.weight}%</small></span><b>{s.returnRate==null?'—':<Rate value={s.returnRate}/>}</b></div>)}</div></Card><Card className="chart-card"><h2>日次インデックス</h2><div className="chart"><ResponsiveContainer width="100%" height="100%"><AreaChart data={data.history}><defs><linearGradient id="fill" x1="0" y1="0" x2="0" y2="1"><stop offset="5%" stopColor="#74b900" stopOpacity={.25}/><stop offset="95%" stopColor="#74b900" stopOpacity={0}/></linearGradient></defs><CartesianGrid stroke="#dce3d7" vertical={false}/><XAxis dataKey="date" hide/><YAxis domain={["auto","auto"]} stroke="#788272"/><Tooltip/><Area type="monotone" dataKey="indexValue" stroke="#74b900" fill="url(#fill)" strokeWidth={3}/></AreaChart></ResponsiveContainer></div></Card></div>}</div>}

function Footer(){return <footer><div className="brand"><span className="brand-mark">M</span><span>マイ指数レース</span></div><p>教育・エンターテインメント目的のシミュレーションです。投資助言・勧誘ではありません。</p><nav className="footer-legal" aria-label="規約・個人情報"><a href="/terms">利用規約</a><a href="/privacy">プライバシーポリシー</a></nav><span>© 2026 マイ指数レース</span></footer>}

function IndexPage({id,navigate}:{id:string;navigate:Navigate}){const[data,setData]=useState<EntryDetail|null>(null);const[error,setError]=useState("");useEffect(()=>{let meta=document.querySelector('meta[name="robots"]') as HTMLMetaElement|null;if(!meta){meta=document.createElement("meta");meta.name="robots";document.head.appendChild(meta)}const previous=meta.content;meta.content="noindex, nofollow";api.entry(id).then(setData).catch(e=>setError(e.message));return()=>{if(meta)meta.content=previous}},[id]);if(error)return <div className="page"><div className="error">{error}</div><Button kind="outline" onClick={()=>navigate("ranking")}>ランキングへ戻る</Button></div>;if(!data)return <div className="page"><p>読み込み中…</p></div>;return <div className="page index-detail"><RankingBreadcrumb navigate={navigate} detail/><div className="page-title"><div className="eyebrow">INDEX DETAIL</div><h1>{data.indexName}</h1><p>{data.nickname} さんのオリジナル指数</p><p>参加大会　{data.contestName}</p></div><div className="index-summary"><Card className="score"><small>CURRENT RANK</small><strong>{data.rank?`${data.rank}位`:"—"}</strong><div><span>現在指数 <b>{data.indexValue.toFixed(2)}</b></span><span>騰落率 <b><Rate value={data.returnRate}/></b></span></div></Card><Card className="index-pie"><CompositionPie stocks={data.stockReturns}/></Card></div><Card><h2>構成銘柄</h2><div className="index-holdings">{sortedStocks(data.stockReturns).map(stock=><div key={stock.code}><span><strong>{stock.code}</strong> {stock.name}<small>基準 {stock.baseDate||"—"}　{stock.basePrice==null?"終値なし":`${stock.basePrice.toLocaleString("ja-JP",{maximumFractionDigits:2})}円`}</small></span><b>{stock.weight}%</b></div>)}</div></Card><Card className="chart-card"><h2>指数の推移</h2><div className="chart"><ResponsiveContainer width="100%" height="100%"><AreaChart data={data.history}><CartesianGrid stroke="#dce3d7" vertical={false}/><XAxis dataKey="date" stroke="#788272"/><YAxis domain={["auto","auto"]} stroke="#788272"/><Tooltip formatter={(value)=>[Number(value).toFixed(2),"指数値"]}/><Area type="monotone" dataKey="indexValue" stroke="#74b900" fill="#74b90020" strokeWidth={3}/></AreaChart></ResponsiveContainer></div></Card></div>}
