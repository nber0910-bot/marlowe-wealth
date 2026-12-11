'use strict';
// MONO WEALTH V27.1211.104500 — full valuation coverage and header build version.
// Never change this storage key: existing holdings and trades live here.
const KEY='marlowe_wealth_v2', BTC_STALE_HOURS=2;
// V26.1113.09: monthly budget and reliable add-asset; historical contributions and snapshots visible in calendar; preserved storage.
const initial=[['009816','009816','tw','TWD',1205,19015],['00646','元大 S&P500','tw','TWD',281,22016],['VOO','VOO','us','USD',0.06109,43.04],['FUBON_SP500','富邦標普500','fund','TWD',3307.47,36700],['FUBON_NASDAQ100','富邦 NASDAQ-100','fund','TWD',2705.29,31000],['YUANTA_NEW','元大新主流','fund','TWD',133.5,24800],['YUANTA_DIV','元大台灣高股息優質龍頭','fund','TWD',212.8,7539],['BTC','Bitcoin (BTC)','crypto','TWD',0,0]];
const seed=()=>({version:2,assets:initial.map(([id,name,type,currency,qty,cost])=>({id,name,type,currency,qty,cost,verified:false})),trades:[],manual:{},fxOverride:null});
let state;
try{state=JSON.parse(localStorage.getItem(KEY))||seed();}catch{state=seed();}
if(!Array.isArray(state.assets))state.assets=[];
if(!Array.isArray(state.trades))state.trades=[];
if(!state.manual||typeof state.manual!=='object')state.manual={};
if(!state.history||typeof state.history!=='object'||Array.isArray(state.history))state.history={};
if(!Array.isArray(state.history.snapshots))state.history.snapshots=[];
// Preserve the existing one-time BTC migration. Never auto-add 00713 or VOO trades.
if(!state.assets.some(a=>a.id==='BTC'))state.assets.push({id:'BTC',name:'Bitcoin (BTC)',type:'crypto',currency:'TWD',qty:0,cost:0,verified:true});
const btcAsset=state.assets.find(a=>a.id==='BTC');
if(!(Number(btcAsset.qty)>0)&&!state.trades.some(t=>t.asset==='BTC'))state.trades.push({asset:'BTC',side:'buy',date:'2026-11-13',qty:0.0012974,price:2368360,fee:0,created:1794500000001,feeUnverified:true,note:'BitoPro BTC/TWD spot; fee pending verification'});
if(!state.manual.BTC)state.manual.BTC={value:2362249,date:'2026-11-13',source:'BitoPro 截圖參考價（非即時）'};
// ETH 2026-11-14: narrowly scoped repair of the duplicated opening lot and
// incorrectly entered NT$719 as a per-ETH price. No other asset is changed.
function repairKnownEthDuplicate(){
  const a=state.assets.find(x=>x.id==='ETH');
  const trades=state.trades.filter(t=>t.asset==='ETH');
  if(!a||trades.length!==1)return false;
  const t=trades[0];
  const match=(x,y)=>Math.abs(Number(x)-y)<1e-7;
  if(t.side!=='buy'||t.date!=='2026-11-14'||!match(t.qty,0.01129778)||
     !match(t.price,719)||!match(a.qty,0.01129778)||
     !(Number(a.cost)>=0&&Number(a.cost)<20)||Number(t.fee||0)!==0)return false;
  // Preserve the observed 0.01129778 ETH account balance. This consolidated
  // ledger quantity includes dust; exchange execution was 0.0112774 ETH.
  // Keep the reported NT$719 as provisional total cost until fee reconciliation.
  a.qty=0;a.cost=0;a.verified=false;
  t.price=719/Number(t.qty);
  t.note='2026/11/14 合併持有數量 0.01129778 ETH；交易所現貨成交 0.0112774 ETH，差額 0.00002038 ETH 來源待核對。NT$719 為回報總投入，成本暫估。';
  t.costProvisional=true;
  state.ethRepairVersion='2026-11-14-consolidated-v1';
  return true;
}
repairKnownEthDuplicate();
// Repair the specific legacy ETH cost error visible in the 2026-11-14 screenshots.
// A stored NT$8.12 was incorrectly treated as the TOTAL TWD cost for 0.01129778 ETH.
// The reported NT$719 is a PROVISIONAL total outlay, not a price per ETH.
// Never change quantities, add trades, or alter a different ETH position.
function repairLegacyEthCost812(){
  const a=state.assets.find(x=>x.id==='ETH');
  if(!a||a.currency!=='TWD'||state.ethCost812Repair)return false;
  const trades=state.trades.filter(t=>t.asset==='ETH');
  const near=(x,y,tol=1e-6)=>Number.isFinite(Number(x))&&Math.abs(Number(x)-y)<tol;
  const expectedQty=0.01129778;
  if(trades.length===0 && near(a.qty,expectedQty,1e-8) && near(a.cost,8.12,0.015)){
    a.cost=719;
    a.verified=false;
    a.costProvisional=true;
    state.ethCost812Repair='2026-11-14-opening-cost-719-provisional';
    return true;
  }
  if(trades.length===1){
    const t=trades[0];
    const q=Number(a.qty||0)+Number(t.qty||0);
    const total=Number(a.cost||0)+Number(t.qty||0)*Number(t.price||0)+Number(t.fee||0);
    if(t.side==='buy'&&t.date==='2026-11-14'&&near(q,expectedQty,1e-8)&&near(total,8.12,0.015)&&near(a.qty,0,1e-8)&&Number(t.qty)>0){
      t.price=719/Number(t.qty);
      t.costProvisional=true;
      t.note='ETH 原成本 NT$8.12 為錯誤總成本；依回報總投入 NT$719 暫估，實際扣款與手續費待核對。';
      state.ethCost812Repair='2026-11-14-trade-cost-719-provisional';
      return true;
    }
  }
  return false;
}
repairLegacyEthCost812();
const DEFENSIVE_ETFS={PAAA:['PGIM AAA CLO ETF','bond','12月收益核心'],IAUM:['iShares Gold Trust Micro','metal','12月黃金分散'],SGOV:['iShares 0-3 Month Treasury Bond ETF','bond','既有核心防守'],VRIG:['Invesco Variable Rate Investment Grade ETF','bond','高息防守候選'],FLRN:['SPDR Bloomberg Investment Grade Floating Rate ETF','bond','高息防守候選'],SPSB:['SPDR Portfolio Short Term Corporate Bond ETF','bond','短期公司債候選'],IGLD:['FT Vest Gold Strategy Target Income ETF','metal','黃金收益候選']};
function ensureSgov(){for(const [id,[name,type]] of Object.entries(DEFENSIVE_ETFS)){if(!state.assets.some(a=>String(a.id).toUpperCase()===id))state.assets.push({id,name:id,type,currency:'USD',qty:0,cost:0,verified:true});}}
ensureSgov();
function migrateCategories(){for(const a of state.assets){if(['NVDA','KO','TSLA','AAPL','DIS','COKE','SPCX'].includes(a.id.toUpperCase()))a.type='collection';if(['GLDM','GLD','IGLD','IAUM'].includes(a.id.toUpperCase()))a.type='metal';if(a.id.toUpperCase()==='PAAA')a.type='bond';}if(!Array.isArray(state.incomePlans))state.incomePlans=[];}
migrateCategories();
const save=()=>localStorage.setItem(KEY,JSON.stringify(state));
save();
let feed={prices:{},fx:null,updated_at:null},feedError=null;
let dailyMarketArchive={schema:'marlowe-market-observations-v1',observations:[]};
const byId=id=>document.getElementById(id);
const num=n=>Number(n);
const safe=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const money=(n,c='TWD')=>Number.isFinite(n)?new Intl.NumberFormat('zh-TW',{style:'currency',currency:c,maximumFractionDigits:2}).format(n):'待估值';
const fmtQty=n=>Number(n).toFixed(8).replace(/0+$/,'').replace(/\.$/,'');
const today=()=>new Date(Date.now()-new Date().getTimezoneOffset()*60000).toISOString().slice(0,10);
const twDate=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const dateValid=d=>/^\d{4}-\d{2}-\d{2}$/.test(String(d))&&!Number.isNaN(Date.parse(d+'T00:00:00Z'));
const closeEnough=(a,b)=>Math.abs(a-b)<1e-7;
function fx(){const v=num(state.fxOverride??feed.fx?.value);return v>0?v:null;}
function validQuote(p){return !!p&&typeof p==='object'&&p.value!==null&&p.value!==undefined&&p.value!==''&&Number.isFinite(Number(p.value))&&Number(p.value)>0;}
function validBtcFeedQuote(p){if(!validQuote(p)||p.currency!=='TWD'||p.pair!=='btc_twd')return false;const t=Date.parse(p.retrieved_at||'');return Number.isFinite(t)&&t<=Date.now()+300000;}
function btcQuote(){const p=feed.prices?.BTC;if(validBtcFeedQuote(p))return {...p,automatic:true};const m=state.manual?.BTC;return validQuote(m)?{...m,automatic:false}:null;}
let snapshotPricing=false;

const supplementalQuotes=new Map(), supplementalErrors=new Map(), supplementalChecks=new Map();
let lastSupplementalRefresh=0, completedTaipeiRefresh='', supplementalJob=null, pendingSupplementalCheck=false;
function securityQuoteSymbols(a){
 const code=String(a.id||'').trim().toUpperCase();
 if(code==='BTC'||code==='ETH')return [];
 if(a.currency==='TWD'){
  if(/^\d{4,6}[A-Z]?\.(TW|TWO)$/.test(code))return [code];
  return /^\d{4,6}[A-Z]?$/.test(code)?[code+'.TW',code+'.TWO']:[];
 }
 if(a.currency!=='USD')return [];
 const symbol=code.replace('.','-');
 return /^[A-Z][A-Z0-9]{0,11}(?:-[A-Z0-9]{1,4})?$/.test(symbol)?[symbol]:[];
}
const securityQuoteKey=a=>String(a.id)+'|'+a.currency;
function usableSupplementalQuote(a, fallback){
 const q=supplementalQuotes.get(securityQuoteKey(a));if(!q||snapshotPricing)return null;
 if(!validQuote(fallback))return q;
 if(q.date!==fallback.date)return q.date>fallback.date?q:null;
 const ts=Date.parse(fallback.retrieved_at);
 return !Number.isFinite(ts)||Date.parse(q.retrieved_at)>=ts?q:null;
}
async function fetchSecurityWithDeadline(url,time){
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),time);
 try{
  const response=await fetch(url,{cache:'no-store',signal:controller.signal});
  return {ok:response.ok,status:response.status,data:await response.json().catch(()=>null)};
 }finally{clearTimeout(timer);}
}
async function refreshSupplementalQuotes(force=false, now=new Date()){
 if(supplementalJob){pendingSupplementalCheck=true;return supplementalJob;}
 const epoch=+now; const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',hourCycle:'h23'}).formatToParts(now);
 const t=Object.fromEntries(parts.map(p=>[p.type,p.value])),day=t.year+'-'+t.month+'-'+t.day;
 const evening=Number(t.hour)>=20&&completedTaipeiRefresh!==day;
 const eligible=state.assets.map(a=>({a,symbols:securityQuoteSymbols(a),key:securityQuoteKey(a)})).filter(x=>x.symbols.length);
 const keys=new Set(eligible.map(x=>x.key));
 for(const m of [supplementalQuotes,supplementalErrors,supplementalChecks])for(const key of m.keys())if(!keys.has(key))m.delete(key);
 const items=eligible.filter(x=>force||evening||!supplementalChecks.has(x.key)||epoch-supplementalChecks.get(x.key)>=(supplementalErrors.has(x.key)?300000:3600000));
 if(!items.length)return {attempted:0,ok:0};
 const run=async()=>{
  let endpoint, passed=0;
  try{
   const cfg=await fetchSecurityWithDeadline('quote-config.json',3500);
   if(cfg.status===404||(cfg.ok&&!cfg.data?.endpoint))throw Error('自動報價服務尚未設定');
   if(!cfg.ok)throw Error('行情服務設定讀取失敗');
   endpoint=new URL(cfg.data.endpoint,location.href);
   if((endpoint.protocol!=='https:'&&endpoint.origin!==location.origin)||endpoint.username||endpoint.password)throw Error('行情服務網址無效');
  }catch(e){
   for(const x of items){supplementalChecks.set(x.key,epoch);if(!validQuote(feed.prices?.[x.a.id]))supplementalErrors.set(x.key,e.message==='自動報價服務尚未設定'?e.message:'行情服務設定讀取失敗');}
   if(evening)completedTaipeiRefresh=day;
   return {attempted:items.length,ok:0};
  }
  async function retrieve(x){
   supplementalChecks.set(x.key,epoch);
   let reason='找不到有效報價';
   for(const symbol of x.symbols){
    try{
     const url=new URL(endpoint);url.searchParams.set('symbol',symbol);url.searchParams.set('currency',x.a.currency);
     const res=await fetchSecurityWithDeadline(url,12000);
     if(!res.ok){reason=typeof res.data?.error==='string'?res.data.error.slice(0,120):'行情服務回應失敗（HTTP '+res.status+'）';continue;}
     const q=res.data,time=Date.parse(q?.retrieved_at);
     if(q?.symbol!==symbol||q.currency!==x.a.currency||!validQuote(q)||!dateValid(q.date)||!Number.isFinite(time)||time>epoch+300000){reason='報價無效、代碼或幣別不符';continue;}
     const old=supplementalQuotes.get(x.key);
     if(!old||time>=Date.parse(old.retrieved_at))supplementalQuotes.set(x.key,q);
     supplementalErrors.delete(x.key);passed++;return;
    }catch(err){reason=err.name==='AbortError'?'行情查詢逾時':'行情服務連線失敗';}
   }
   supplementalErrors.set(x.key,reason);
  }
  let index=0;
  await Promise.all(Array.from({length:Math.min(items.length,5)},async()=>{while(index<items.length)await retrieve(items[index++]);}));
  if(passed)lastSupplementalRefresh=epoch;
  if(evening)completedTaipeiRefresh=day;
  return {attempted:items.length,ok:passed};
 };
 supplementalJob=run();
 try{return await supplementalJob;}finally{
  supplementalJob=null;
  if(pendingSupplementalCheck){pendingSupplementalCheck=false;void refreshSupplementalQuotes().then(r=>{if(r.attempted)render();});}
 }
}
function securityQuoteFailure(a,p){
 const key=securityQuoteKey(a),scheduleError=feed.update_status?.errors?.[a.id];
 const sharedQuote=feed.prices?.[a.id];
 const successfulIds=feed.update_status?.successful_ids;
 const sharedOK=!feedError&&!scheduleError&&validQuote(sharedQuote)&&(!Array.isArray(successfulIds)||successfulIds.includes(a.id));
 const supplementalOK=!!usableSupplementalQuote(a,sharedQuote)&&!supplementalErrors.has(key);
 const problem=sharedOK||supplementalOK?null:(scheduleError||supplementalErrors.get(key)||(!feedError?null:securityQuoteSymbols(a).length?feedError:null));
 if(problem)return (validQuote(p)?(p.automatic?'保留最近報價；更新失敗：':'顯示手動參考價；自動報價失敗：'):'報價失敗：')+String(problem).slice(0,150);
 return !validQuote(p)&&securityQuoteSymbols(a).length&&!supplementalChecks.has(key)?'正在查詢市場報價':'';
}


function price(a){if(a.id==='BTC')return btcQuote();if(a.id==='ETH'){const live=feed.prices?.ETH;if(validCryptoFeedQuote(live,'eth_twd'))return {...live,automatic:true};const m=state.manual?.ETH;return validQuote(m)?{...m,automatic:false}:null;}const manual=state.manual[a.id],base=feed.prices?.[a.id],extra=feed.extended_prices?.[a.id],staticQuote=!snapshotPricing&&validQuote(extra)&&Date.now()-Date.parse(extra.retrieved_at)<7200000&&Date.now()>=Date.parse(extra.retrieved_at)&&(!base||extra.date>=base.date)?extra:base,live=usableSupplementalQuote(a,staticQuote)||staticQuote;if(validQuote(live)&&(!validQuote(manual)||(live.date||'')>=(manual.date||'')))return {...live,automatic:true};return validQuote(manual)?{...manual,automatic:false}:validQuote(live)?{...live,automatic:true}:null;}
function validCryptoFeedQuote(p,pair){return validQuote(p)&&p.currency==='TWD'&&p.pair===pair&&Number.isFinite(Date.parse(p.retrieved_at||''))&&Date.parse(p.retrieved_at)<=Date.now()+300000;}
function btcQuoteStatus(){const p=btcQuote();if(!p)return {label:'無可用報價',detail:'尚未取得 BTC/TWD 價格',stale:true};if(!p.automatic)return {label:'手動參考價',detail:'目前使用手動價格，並非即時行情',stale:true};const stale=Date.now()-Date.parse(p.retrieved_at)>BTC_STALE_HOURS*3600000;return {label:stale?'行情已過期':'自動行情正常',detail:stale?'超過 2 小時未取得新報價，仍顯示最後有效價格':(p.usd_price?'美元行情換算台幣':'最近一次成功取得的行情快照'),stale};}
function taiwanTime(value){const t=Date.parse(value||'');return Number.isFinite(t)?new Intl.DateTimeFormat('zh-TW',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false}).format(new Date(t)):'時間未知';}
function renderBtcStatus(){
  const el=byId('btcPriceNote');if(!el)return;
  const held=state.assets.map(a=>({a,z:valuation(a)})).filter(x=>x.z.q>0);
  const covered=held.filter(x=>x.z.value!==null).length;
  const rows=held.map(({a,z})=>{
    const p=z.p,has=validQuote(p),auto=!!p?.automatic||(a.id!=='BTC'&&a.id!=='ETH'&&!state.manual[a.id]&&!!feed.prices?.[a.id]);
    const time=p?.retrieved_at?taiwanTime(p.retrieved_at):p?.date||'未知';
    const stale=auto&&p?.retrieved_at&&Date.now()-Date.parse(p.retrieved_at)>BTC_STALE_HOURS*3600000;
    const label=z.value===null?'待估值':stale?'行情逾時':auto?'自動行情':'手動／參考';
    const unit=a.type==='crypto'?'幣':'單位';
    const source=p?.source||(auto?'自動行情':'手動參考價');
    return `<div style="padding:13px 0;border-top:1px solid rgba(155,185,220,.18)">
      <div class="between"><b>${safe(a.id)} · ${safe(a.name)}</b><small class="${z.value===null||stale?'negative':'positive'}">${safe(label)}</small></div>
      <small>數量：${fmtQty(z.q)} ${unit}</small><br>
      <small>單價：${has?money(Number(p.value),a.currency):'缺少有效行情'}</small><br>
      <small>台幣估值：${z.value===null?'待估值':money(z.value)}</small><br>
      <small>來源：${has?safe(source):'未取得'} · 報價／擷取時間：${safe(time)}</small>
      ${p?.usd_price?`<br><small>美元單價：US$${Number(p.usd_price).toLocaleString('en-US')} · USD/TWD：${Number(p.usd_twd).toFixed(4)}（${safe(p.fx_date||'日期未知')}）</small>`:a.currency==='USD'?`<br><small>換算匯率 USD/TWD：${fx()?fx().toFixed(4):'待補'}</small>`:''}
      ${a.id==='ETH'&&!has?'<br><small>ETH/TWD 尚未取得有效報價；請檢查 market.json 或手動行情。</small>':''}
    </div>`;
  }).join('');
  el.innerHTML=`<b>逐檔估值明細 · ${covered} / ${held.length} 檔</b><p class="hint">只計算實際持有標的，價格可能來自不同日期；非券商正式結算。</p>${rows||'<p class="hint">目前沒有持倉</p>'}`;
}
function updateBuildVersion(){
  const heading=document.querySelector('h1');if(!heading||!heading.textContent.includes('WEALTH'))return;
  const small=heading.querySelector('small');
  if(small)small.textContent='V27.1211.104500';
  else heading.insertAdjacentHTML('beforeend',' <small>V27.1211.104500</small>');
  document.title='MONO WEALTH V27.1211.104500';
}

function position(a){let q=num(a.qty)||0,c=num(a.cost)||0;const trades=state.trades.filter(t=>t.asset===a.id).sort((x,y)=>String(x.date).localeCompare(String(y.date))||(x.created||0)-(y.created||0));for(const t of trades){const tq=num(t.qty)||0,tp=num(t.price)||0,tf=num(t.fee)||0;if(t.side==='buy'){q+=tq;c+=tq*tp+tf;}else if(t.side==='sell'&&tq<=q+1e-8){const avg=q>0?c/q:0;c-=avg*tq;q-=tq;if(Math.abs(q)<1e-8){q=0;c=0;}}}return {q,c};}
// Historical settlement costs are independent of live FX. Match reconciled opening lots only.
const reconciledOpening={VOO:{qty:0.06109,cost:43.04,twd:1418},'00646':{qty:281,cost:22016,twd:22021}};
function fixedCost(a){let q=Number(a.qty)||0,c=Number(a.cost)||0;const b=reconciledOpening[a.id];let twd=b&&Math.abs(q-b.qty)<1e-8&&Math.abs(c-b.cost)<0.01?b.twd:a.currency==='TWD'?c:Number(a.costTwdAtEntry)||null;if(q===0)twd=0;for(const t of state.trades.filter(t=>t.asset===a.id).sort((x,y)=>String(x.date).localeCompare(String(y.date))||(x.created||0)-(y.created||0))){const n=Number(t.qty)||0;if(t.side==='buy'){const v=a.currency==='TWD'?n*Number(t.price)+Number(t.fee||0):Number(t.twdTotal)>0?Number(t.twdTotal):Number(t.fxAtEntry)>0?(n*Number(t.price)+Number(t.fee||0))*Number(t.fxAtEntry):null;twd=twd===null||v===null?null:twd+v;q+=n;}else if(t.side==='sell'&&q>0&&n<=q){if(twd!==null)twd*=1-n/q;q-=n;if(q<1e-8)twd=0;}}return twd;}
function valuation(a){const {q,c}=position(a),p=price(a),rate=a.currency==='USD'?fx():1,valid=q>0&&validQuote(p)&&rate>0;return {q,c,p,value:valid?q*num(p.value)*rate:null,costTwd:fixedCost(a)};}
function reconcileNov24(){if(state.reconcileNov24)return;const near=(a,b)=>Math.abs(Number(a)-b)<1e-8;const fixes=[['VOO','2026-11-12',1,23008,697.67,0.7],['NVDA','2026-11-13',1,5277,160.16,0],['KO','2026-11-16',1,3307,100.14,0]];for(const [id,date,qty,twd,price,fee] of fixes){const ts=state.trades.filter(t=>t.asset===id&&t.date===date&&t.side==='buy'&&near(t.qty,qty));if(ts.length===1){Object.assign(ts[0],{twdTotal:twd,price,fee,settlementVerified:true});}}const a=state.assets.find(x=>x.id==='00713');const t=state.trades.filter(x=>x.asset==='00713'&&x.date==='2026-11-16'&&near(x.qty,50));if(a&&near(a.qty,78)&&near(a.cost,4960)&&t.length===1&&near(t[0].price,63.55))t[0].fee=1.5;const x=state.assets.find(x=>x.id==='009816');if(x&&near(x.qty,1205)&&near(x.cost,19015))x.cost=19015;const e=state.assets.find(x=>x.id==='ETH');const et=state.trades.filter(t=>t.asset==='ETH');if(e&&near(e.qty,0)&&et.length===1&&near(et[0].qty,0.01129778)){e.qty=0.00000978;e.cost=0;e.costProvisional=true;et[0].costProvisional=true;}state.reconcileNov24=true;save();}
reconcileNov24();
function estimatedTrades(id){return state.trades.filter(t=>t.asset===id&&t.estimated===true);}
const CATEGORY_ORDER=['fund','tw','us','bond','metal','crypto','collection','bank'];
const CATEGORY_INFO={tw:{name:'台股',color:'#83b8ff'},us:{name:'美股',color:'#83d9c1'},bond:{name:'債券',color:'#e2c46e'},fund:{name:'基金',color:'#c5a4ff'},crypto:{name:'加密貨幣',color:'#f2bd74'},metal:{name:'黃金',color:'#d4af37'},collection:{name:'收藏',color:'#d58faf'},bank:{name:'銀行存款',color:'#8295ad'}};
function installCompactPortfolioSort(){
 const select=byId('portfolioSort'),holder=byId('compactPortfolioSort');if(!select||!holder)return;
 const trigger=byId('compactPortfolioSortButton'),menu=byId('compactPortfolioSortMenu');
 const rows=Array.from(select.options,o=>{
  const item=document.createElement('button');item.type='button';item.setAttribute('role','menuitemradio');
  item.tabIndex=-1;item.textContent=o.text;item.addEventListener('click',()=>{select.value=o.value;select.dispatchEvent(new Event('change',{bubbles:true}));close(true);});
  menu.append(item);return item;
 });
 const current=()=>Math.max(0,select.selectedIndex);
 function sync(){trigger.querySelector('span').textContent=select.options[current()].text;rows.forEach((el,i)=>el.setAttribute('aria-checked',String(i===current())));}
 function close(focus=false){menu.hidden=true;trigger.setAttribute('aria-expanded','false');if(focus)trigger.focus();}
 function open(){menu.hidden=false;trigger.setAttribute('aria-expanded','true');rows[current()].focus();}
 trigger.addEventListener('click',()=>menu.hidden?open():close(true));
 trigger.addEventListener('keydown',e=>{if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();open();}});
 menu.addEventListener('keydown',e=>{
  const index=rows.indexOf(document.activeElement);
  if(e.key==='Escape'){e.preventDefault();close(true);}
  else if(e.key==='Tab'){close(true);}
  else if(['ArrowDown','ArrowUp','Home','End'].includes(e.key)){
   e.preventDefault();const n=rows.length,j=e.key==='Home'?0:e.key==='End'?n-1:(index+(e.key==='ArrowDown'?1:-1)+n)%n;rows[j].focus();
  }
 });
 document.addEventListener('pointerdown',e=>{if(!holder.contains(e.target))close();});
 select.addEventListener('change',sync);sync();select.hidden=true;holder.hidden=false;
}

function categoryRows(type){return state.assets.filter(a=>a.type===type).map(a=>({asset:a,...valuation(a)})).filter(z=>z.q>0);}
function renderCategoryDetails(totals){
 const sort=byId('portfolioSort')?.value||'default';
 for(const type of CATEGORY_ORDER){
  const el=byId(type+'details');if(!el)continue;if(type==='bank'){renderBank();continue;}
  const rows=categoryRows(type).map(z=>({...z,pnl:z.value!==null&&z.costTwd!==null?z.value-z.costTwd:null}));
  if(['value','valueAsc','pnl','pnlAsc'].includes(sort)){const k=sort.startsWith('value')?'value':'pnl',dir=sort.endsWith('Asc')?1:-1;rows.sort((a,b)=>a[k]===null?(b[k]===null?0:1):b[k]===null?-1:dir*(a[k]-b[k]));}
  else if(sort==='name')rows.sort((a,b)=>a.asset.name.localeCompare(b.asset.name,'zh-Hant'));
  const count=byId(type+'count');if(count)count.textContent='('+rows.length+')';
  const categoryPnl=rows.reduce((s,z)=>s+(z.pnl??0),0);
  const hasUnknown=rows.some(z=>z.pnl===null);
  const p=byId(type+'pnl');if(p){p.textContent=hasUnknown?(rows.some(z=>z.pnl!==null)?'部分 '+(categoryPnl>=0?'+':'')+money(categoryPnl):'損益待確認'):(categoryPnl>=0?'+':'')+money(categoryPnl);p.className=hasUnknown?'muted':categoryPnl<0?'negative':'positive';}
  el.innerHTML=rows.length?rows.map(z=>{
   const a=z.asset,pct=z.pnl!==null&&z.costTwd>0?z.pnl/z.costTwd*100:null;
   const n=z.q<1?fmtQty(z.q):new Intl.NumberFormat('zh-TW',{maximumFractionDigits:6}).format(z.q);
   return `<div class="portfolio-position" role="button" tabindex="0" data-asset-detail="${safe(a.id)}"><div class="position-name"><b>${safe(a.name)}</b><small>${safe(a.id)}${estimatedTrades(a.id).length?' · 預估入庫':''}</small></div><div class="position-value"><b>${n}</b><small>${z.value!==null?money(z.value):'待估值'}</small></div><div class="position-pnl ${z.pnl===null?'muted':z.pnl<0?'negative':'positive'}"><b>${z.pnl===null?'待確認':(z.pnl>=0?'+':'')+money(z.pnl)}</b><small>${pct===null?'—':(pct>=0?'+':'')+pct.toFixed(2)+'%'}</small>${securityQuoteFailure(a,z.p)?'<small>'+safe(securityQuoteFailure(a,z.p))+'</small>':''}</div></div>`;
  }).join(''):'<p class="hint" style="padding:12px">目前沒有持倉</p>';
 }
}
function renderMarketTicker(){
 const el=byId('marketTicker');if(!el)return;
 const names=[['TWII','加權指數'],['SP500','S&P 500'],['NASDAQ','NASDAQ'],['SOX','費半'],['DJI','道瓊']];
 const items=names.map(([id,name])=>({name,p:feed.indices?.[id]}));
 items.push({name:'BTC／TWD',p:feed.prices?.BTC});
 const format=n=>new Intl.NumberFormat('en-US',{maximumFractionDigits:2}).format(n);
 const parts=items.map(({name,p})=>{
  if(!validQuote(p))return `<span class="ticker-item"><b>${safe(name)}</b><em>待更新</em></span>`;
  const change=Number(p.change_pct),validChange=Number.isFinite(change)&&p.change_pct!==undefined;
  const cls=!validChange?'muted':change<0?'negative':'positive';
  const detail=validChange?`<em class="${cls}">${change>0?'▲':change<0?'▼':'—'} ${Math.abs(change).toFixed(2)}%</em>`:'<em class="muted">延遲行情</em>';
  return `<span class="ticker-item" title="報價日期 ${safe(p.date||'未知')}"><b>${safe(name)}</b><strong>${format(Number(p.value))}</strong>${detail}</span>`;
 }).join('');
 el.innerHTML=parts+parts;
 el.style.animationTimingFunction=`steps(${items.length},end)`;
 el.style.setProperty('--ticker-count',String(items.length));
 el.style.setProperty('--ticker-duration',String(items.length*2.3)+'s');
}
function renderAllocation(totals){const donut=byId('allocationDonut'),legend=byId('allocationLegend'),center=byId('allocationCenter');if(!donut||!legend||!center)return;const total=CATEGORY_ORDER.reduce((s,t)=>s+Math.max(0,totals[t]||0),0);if(!(total>0)){donut.style.background='#34465e';donut.setAttribute('aria-label','尚無可估值資產');center.textContent='待估值';legend.innerHTML='<small>尚無可估值的資產配置資料</small>';return;}let sum=0;const seg=[];for(const t of CATEGORY_ORDER){const v=Math.max(0,totals[t]||0);if(!v)continue;const start=sum/total*100;sum+=v;seg.push(`${CATEGORY_INFO[t].color} ${start.toFixed(5)}% ${(sum/total*100).toFixed(5)}%`);}donut.style.background=`conic-gradient(${seg.join(',')})`;donut.setAttribute('aria-label',CATEGORY_ORDER.map(t=>`${CATEGORY_INFO[t].name} ${((totals[t]||0)/total*100).toFixed(1)}%`).join('、'));center.textContent='100%';legend.innerHTML=CATEGORY_ORDER.map(t=>`<div class="allocation-legend-row"><span class="allocation-legend-name"><span class="allocation-dot" style="background:${CATEGORY_INFO[t].color}"></span>${CATEGORY_INFO[t].name}</span><span class="allocation-legend-value">${((totals[t]||0)/total*100).toFixed(1)}%</span></div>`).join('');}
function installAssetCardInteractions(){document.querySelectorAll('.asset-card').forEach(card=>{const toggle=()=>card.setAttribute('aria-expanded',String(card.classList.toggle('is-open')));const heading=card.querySelector('.asset-heading')||card;heading.setAttribute('role','button');heading.setAttribute('tabindex','0');heading.addEventListener('click',toggle);heading.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();toggle();}});});}

// History snapshots are observations, NOT verified exchange closes.
// Never backfill missing days or infer returns across a trade/position change.
function snapshotCandidate(){
  if(!feed.updated_at)return null;
  let value=0,cost=0,covered=0,all=0;
  const positions={}, prices={}, quoteDates={};
  for(const a of state.assets){
    const z=valuation(a);
    if(z.q<=0)continue;
    all++;
    if(z.value===null||z.costTwd===null||!validQuote(z.p))continue;
    covered++;value+=z.value;cost+=z.costTwd;
    positions[a.id]={q:z.q,c:z.c,currency:a.currency};
    prices[a.id]=Number(z.p.value);
    quoteDates[a.id]=z.p.date||'';
  }
  if(!all||covered!==all||!Number.isFinite(value)||!Number.isFinite(cost))return null;
  return {date:twDate(),observedAt:new Date().toISOString(),value,cost,
    unrealized:value-cost,positions,prices,quoteDates,fx:fx(),fxDate:feed.fx?.date||'',coverage:covered};
}
function recordSnapshot(){
  let s; snapshotPricing=true;try{s=snapshotCandidate();}finally{snapshotPricing=false;}if(!s)return;
  const arr=state.history.snapshots;
  const hour=Number(new Intl.DateTimeFormat("en-GB",{timeZone:"Asia/Taipei",hour:"2-digit",hourCycle:"h23"}).format(new Date()));
  s.formal=feed.formal_archive_date===s.date;
  const i=arr.findIndex(x=>x.date===s.date);
  if(i>=0){if(arr[i].formal)return;arr[i]=s;}else arr.push(s);
  arr.sort((a,b)=>String(a.date).localeCompare(String(b.date)));
  save();
}

function samePositions(a,b){if(!a||!b)return false;const ka=Object.keys(a),kb=Object.keys(b);return ka.length===kb.length&&ka.every(k=>b[k]&&closeEnough(Number(a[k].q),Number(b[k].q))&&closeEnough(Number(a[k].c),Number(b[k].c))&&a[k].currency===b[k].currency);}
function dateAfter(d){const x=new Date(d+'T00:00:00Z');x.setUTCDate(x.getUTCDate()+1);return x.toISOString().slice(0,10);}
function dailyChanges(){
  const arr=calendarSnapshots().filter(x=>dateValid(x.date))
    .sort((a,b)=>a.date.localeCompare(b.date));
  const map={};
  for(let i=1;i<arr.length;i++){
    const previous=arr[i-1],current=arr[i];
    if(dateAfter(previous.date)!==current.date)continue;
    let amount=null,method='';
    // If both snapshots include per-asset prices, compare yesterday's holdings
    // at both observed prices. Cash invested is never counted as profit.
    if(previous.prices&&current.prices&&previous.positions){
      let delta=0,valid=true;
      for(const [id,pos] of Object.entries(previous.positions)){
        const p0=Number(previous.prices[id]),p1=Number(current.prices[id]);
        const q=Number(pos.q);
        const r0=pos.currency==='USD'?Number(previous.fx):1;
        const r1=pos.currency==='USD'?Number(current.fx):1;
        if(!(p0>0&&p1>0&&r0>0&&r1>0&&q>=0)){
          valid=false;break;
        }
        delta+=q*(p1*r1-p0*r0);
      }
      // Do not claim a complete daily portfolio P&L when assets were sold,
      // since sale proceeds and realized profit cannot be inferred here.
      const sold=Object.entries(previous.positions).some(([id,pos])=>
        Number(current.positions?.[id]?.q??0)<Number(pos.q)-1e-7);
      if(valid&&!sold&&!state.trades.some(t=>t.date===current.date&&(t.side==='sell'||t.estimated))){amount=delta;method='期初持倉按兩次行情估值的價格變動（已排除新買入本金）';}
    }
    // Older snapshots do not contain individual prices.
    if(amount===null&&samePositions(previous.positions,current.positions)&&!state.trades.some(t=>t.date===current.date)){
      amount=Number(current.unrealized)-Number(previous.unrealized);
      method='持倉不變時的未實現損益差額';
    }
    if(!Number.isFinite(amount))continue;
    map[current.date]={amount,pct:previous.value>0?amount/previous.value*100:null,
      previous,current,method};
  }
  return map;
}

// Daily market history uses a local position anchor. The GitHub archive contains
// quotes only: never mistake it for a brokerage trade ledger.
function archivedDailyChanges(){
  const result={};
  const observations=(dailyMarketArchive.observations||[]).filter(x=>dateValid(x.date)&&x.prices&&typeof x.prices==='object');
  const observationByDay=new Map(observations.map(x=>[x.date,x]));
  const anchors=calendarSnapshots().filter(x=>dateValid(x.date)&&x.positions&&x.prices)
    .sort((a,b)=>a.date.localeCompare(b.date));
  if(!anchors.length)return result;
  // For dates with a saved local snapshot, use its actual observed positions.
  // For later dates, advance those positions only through explicitly recorded trades.
  const allDates=[...new Set([...observationByDay.keys(),...anchors.map(x=>x.date)])].sort();
  const tradeDays=new Map();
  for(const t of state.trades){if(dateValid(t.date)){
    if(!tradeDays.has(t.date))tradeDays.set(t.date,[]);
    tradeDays.get(t.date).push(t);
  }}
  const quoteOf=(ob,id)=>{
    const p=ob?.prices?.[id];
    return validQuote(p)?{value:Number(p.value),date:p.date||'',source:p.source||''}:null;
  };
  function quotesFor(date){
    const obs=observationByDay.get(date);
    if(obs&&!anchors.some(x=>x.date===date))return {prices:obs.prices,fx:obs.fx,date,kind:'archive',capturedAt:obs.captured_at};
    const anchor=anchors.find(x=>x.date===date);
    if(!anchor)return null;
    const prices=Object.fromEntries(Object.entries(anchor.prices).map(([id,value])=>[id,{value,date:anchor.quoteDates?.[id]||'',source:'本機估值快照（非同步報價）'}]));
    return {prices,fx:{value:anchor.fx,date:anchor.fxDate||''},date,kind:'snapshot',capturedAt:anchor.observedAt};
  }
  const validRate=(x)=>x?.fx&&Number(x.fx.value)>0?Number(x.fx.value):null;
  for(let i=1;i<allDates.length;i++){
    const day=allDates[i],prior=allDates[i-1];
    if(dateAfter(prior)!==day)continue;
    const anchor=anchors.filter(x=>x.date<=prior).at(-1);
    if(!anchor)continue;
    // A newer local snapshot is authoritative for holdings, not archived quotes.
    let positions=JSON.parse(JSON.stringify(anchor.positions));
    let unsafe=false;
    for(const [tradeDay, trades] of [...tradeDays.entries()].sort((a,b)=>a[0].localeCompare(b[0]))){
      if(tradeDay<=anchor.date||tradeDay>prior)continue;
      for(const t of trades){
        const pos=positions[t.asset];
        if(!pos||t.estimated){unsafe=true;break;}
        const qty=Number(t.qty);
        if(!(qty>0)||!Number.isFinite(qty)){unsafe=true;break;}
        if(t.side==='buy')pos.q+=qty;
        else if(t.side==='sell'&&pos.q>=qty)pos.q-=qty;
        else unsafe=true;
      }
      if(unsafe)break;
    }
    // For a trade on the result day, measure the movement of yesterday's holdings
    // only. A sale or an estimated trade makes that date unverified.
    if((tradeDays.get(day)||[]).some(t=>t.side!=='buy'||t.estimated))unsafe=true;
    if(unsafe)continue;
    const before=quotesFor(prior),after=quotesFor(day);
    if(!before||!after)continue;
    let amount=0,previousValue=0,covered=0;
    const stale=[],missing=[];
    for(const [id,pos] of Object.entries(positions)){
      const qty=Number(pos.q);
      if(!(qty>0))continue;
      const p0=quoteOf(before,id),p1=quoteOf(after,id);
      const r0=pos.currency==='USD'?validRate(before):1;
      const r1=pos.currency==='USD'?validRate(after):1;
      if(!p0||!p1||!r0||!r1){missing.push(id);continue;}
      
      const old=qty*p0.value*r0,now=qty*p1.value*r1;
      previousValue+=old;amount+=now-old;covered++;
      // Different source dates and repeated NAVs are not synchronous daily closes.
      if(!p0.date||!p1.date||p0.date!==prior||p1.date!==day)stale.push(id);
    }
    if(missing.length||!covered)continue;
    const status=stale.length?'暫估（混合報價日期）':'行情估算（非券商結算）';
    result[day]={amount,pct:previousValue>0?amount/previousValue*100:null,
      previous:{date:prior,value:previousValue},current:{date:day,value:previousValue+amount},
      method:`${status}；以前一日持倉按兩次封存報價比較，排除當日新買入本金。${stale.length?'非當日報價：'+stale.join('、')+'。':''}`,
      provisional:true,source:'daily-history.json',staleCount:stale.length};
  }
  return result;
}
function calendarDailyChanges(){
  const derived=archivedDailyChanges(),saved=dailyChanges();
  // Local comparisons can use different mixed quote dates too: label as estimates.
  for(const [date,x] of Object.entries(saved)){
    derived[date]={...x,provisional:true,
      method:'本機兩次估值觀測比較（不同標的可能使用不同日期報價；非正式單日結算）。'+x.method};
  }
  return derived;
}

let calendarBackupSnapshots=[];
function calendarSnapshots(){
  const map=new Map(calendarBackupSnapshots.filter(x=>dateValid(x.date)&&x.positions).map(x=>[x.date,x]));
  for(const x of state.history.snapshots||[])if(dateValid(x.date)&&x.positions)map.set(x.date,x);
  return [...map.values()];
}
async function loadCalendarBackup(){try{const r=await fetch('calendar-snapshots.json',{cache:'no-store'});if(!r.ok)return;const j=await r.json();if(Array.isArray(j.snapshots))calendarBackupSnapshots=j.snapshots;renderCalendar();renderPeriodMetrics();}catch(e){console.warn('Calendar reference unavailable',e);}}
let calendarDate=new Date(),calendarMode='daily',calendarSelected=null;
function setCalendarMonth(offset){
  calendarDate=new Date(calendarDate.getFullYear(),calendarDate.getMonth()+offset,1);
  calendarSelected=null;renderCalendar();
}
function calendarSigned(n){return (n>0?'+':'')+money(n);}
function calendarTone(n){return n>0?'negative':n<0?'positive':'';}
function calendarArchiveIndex(){
  const map={};if(!historicalArchive)return map;
  for(const e of historicalArchive.historical_events||[]){
    if(!dateValid(e.date))continue;
    (map[e.date]??={events:[],snapshots:[]}).events.push(e);
  }
  for(const s of historicalArchive.asset_snapshots||[]){
    if(!dateValid(s.date))continue;
    (map[s.date]??={events:[],snapshots:[]}).snapshots.push(s);
  }
  return map;
}
function calendarArchiveName(x){return x.asset_name||x.asset_id||'投資紀錄';}
function calendarScopeName(scope){return ({five_funds_only:'五檔基金',four_funds_only:'四檔基金',funds_only:'基金部位',website_reported_total:'網站總資產'})[scope]||scope||'資產';}
// Documentary historical amounts are display-only. Never add to localStorage or P/L.
function calendarHistoryDay(entry){
  const events=entry?.events||[], snaps=entry?.snapshots||[];
  const amounts=events.map(e=>historicalNumber(e.amount_twd)).filter(n=>n!==null);
  const allContribution=events.length>0&&events.every(e=>e.kind==='reported_contribution'&&historicalNumber(e.amount_twd)!==null);
  const contributed=allContribution?amounts.reduce((a,b)=>a+b,0):null;
  const snapshot=snaps.find(x=>historicalNumber(x.market_value_twd)!==null)||null;
  return {contributed,snapshot,events,snaps};
}
function calendarHistoricalSummary(prefix,archive){
  const monthly=(historicalArchive?.monthly_overview||[]).find(m=>m.month===prefix);
  const dates=Object.keys(archive).filter(d=>d.startsWith(prefix));
  const contributionDates=dates.filter(d=>calendarHistoryDay(archive[d]).contributed!==null);
  const knownContribution=contributionDates.reduce((sum,d)=>sum+calendarHistoryDay(archive[d]).contributed,0);
  const snapshots=dates.flatMap(d=>(archive[d].snapshots||[]).map(x=>({...x,day:d})));
  const monthlyAmount=historicalNumber(monthly?.reported_investment_twd);
  const scope=monthly?.through_date?'（僅截至 '+safe(monthly.through_date)+'）':'';
  const monthText=monthlyAmount===null?'月投入金額待核對':
    '先前回報月投入：'+(monthly?.approximate?'約 ':'')+money(monthlyAmount)+scope;
  const dailyText=contributionDates.length?'｜其中 '+contributionDates.length+' 天有逐日投入紀錄（合計 '+money(knownContribution)+'，不可與月額重複加總）':'';
  const snapText=snapshots.length?'｜'+snapshots.length+' 筆歷史資產快照':'';
  return '<div class="calendar-historical-summary"><b>📚 '+safe(prefix.replace('-',' 年 '))+' 月 · 歷史投資</b>'+
    '<p style="margin:7px 0">'+monthText+dailyText+snapText+'</p>'+
    '<small>歷史投入與資產快照只供參考，來源可能待核對；不是當日損益，也不會再計入目前本金。'+
    (monthly?.detail?' '+safe(monthly.detail):'')+'</small></div>';
}
function installCalendarArchiveStyle(){
  if(byId('calendarArchiveStyle'))return;
  const el=document.createElement('style');el.id='calendarArchiveStyle';
  el.textContent=`.calendar-cell{position:relative}.calendar-archive-dot{display:block;font-size:10px;line-height:1.15;margin-top:3px;color:#a9cfff;font-weight:700}.calendar-archive-legend{font-size:12px;line-height:1.6;opacity:.85;margin:10px 0}.calendar-archive-entry{padding:10px 0;border-bottom:1px solid rgba(160,190,220,.2)}.calendar-archive-entry small{display:block;opacity:.75;margin-top:4px}.calendar-archive-hint{font-size:12px;opacity:.8;margin:7px 0}.calendar-cell .calendar-amount{overflow-wrap:anywhere}.calendar-historical-summary{margin:12px 0;padding:13px;border:1px solid #49617c;border-radius:14px;background:rgba(80,115,160,.09)}.calendar-history-figure{display:block;font-size:10px;line-height:1.3;margin-top:4px;color:#b8d7ff;overflow-wrap:anywhere}.calendar-history-figure.snapshot{color:#e6c9a6}.calendar-history-figure.pnl{color:#b5e6d0}.calendar-history-figure.uncertain{opacity:.85}.calendar-cell{min-height:100px!important;align-content:start}.calendar-history-figure{word-break:break-word}.calendar-historical-summary{display:block}.calendar-cell .calendar-archive-dot{margin-top:4px}`;
  document.head.appendChild(el);
}
function renderCalendar(){
  const grid=byId('calendarGrid');if(!grid)return;
  installCalendarArchiveStyle();
  const year=calendarDate.getFullYear(),month=calendarDate.getMonth();
  const prefix=`${year}-${String(month+1).padStart(2,'0')}`;
  const changes=calendarDailyChanges(),archive=calendarArchiveIndex();
  const marketDays=Object.fromEntries((dailyMarketArchive.observations||[]).filter(x=>dateValid(x.date)).map(x=>[x.date,x]));
  byId('calendarMonth').textContent=`${year} 年 ${month+1} 月`;
  const first=new Date(year,month,1),last=new Date(year,month+1,0).getDate();
  const offset=first.getDay();
  const rows=[];
  for(let start=0;start<Math.ceil((offset+last)/7)*7;start+=7){
    const days=[];for(let j=0;j<7;j++){const n=start+j-offset+1;days.push(n>=1&&n<=last?n:null);}rows.push(days);
  }
  // Always explain WHY the calendar has no P/L rather than leaving a wall of dashes.
  let coveragePanel=byId('calendarCoveragePanel');
  if(!coveragePanel){
    coveragePanel=document.createElement('div');
    coveragePanel.id='calendarCoveragePanel';
    coveragePanel.className='card';
    coveragePanel.style.cssText='margin:12px 0;padding:15px;border:1px solid #49617c;border-radius:15px';
    grid.parentNode.insertBefore(coveragePanel,grid);
  }
  // A separate history banner avoids misleading users that archived P/L coverage starts their investment history.
  let historyBanner=byId('calendarHistoricalSummary');
  if(!historyBanner){
    historyBanner=document.createElement('div');historyBanner.id='calendarHistoricalSummary';
    coveragePanel.parentNode.insertBefore(historyBanner,coveragePanel);
  }
  historyBanner.innerHTML=calendarHistoricalSummary(prefix,archive);historyBanner.style.display=(Object.keys(archive).some(d=>d.startsWith(prefix))||(historicalArchive?.monthly_overview||[]).some(m=>m.month===prefix))?'block':'none';
  const monthObserved=Object.keys(marketDays).filter(d=>d.startsWith(prefix)).sort();
  const localAnchors=calendarSnapshots().filter(x=>dateValid(x.date)&&x.positions);
  const newestAnchor=localAnchors.slice().sort((a,b)=>b.date.localeCompare(a.date))[0];
  const allComputed=Object.keys(changes).filter(d=>d.startsWith(prefix));
  coveragePanel.innerHTML='<b>每日損益資料狀態</b>'+
    '<p style="margin:7px 0">本月行情封存：'+monthObserved.length+' 天｜可比較損益：'+allComputed.length+' 天｜本機持倉快照：'+localAnchors.length+' 筆</p>'+
    (allComputed.length
      ?'<small>≈ 表示依封存行情估算；基金可能延遲，並非券商正式結算。</small>'
      :'<small>目前尚無連續兩日的可比行情與持倉基準，因此不會編造每日、每週或每月損益。'+
        (newestAnchor?'持倉基準日：'+safe(newestAnchor.date)+'。':'尚無完整持倉快照。')+
        (monthObserved.length?'最近封存日：'+safe(monthObserved.at(-1))+'。':'本月尚無行情封存。')+'</small>');
  const monthEntries=Object.entries(changes).filter(([d])=>d.startsWith(prefix));
  const monthAmount=monthEntries.reduce((sum,[,x])=>sum+x.amount,0);
  const pnl=byId('calendarMonthPnl');
  // Partial daily observations are not a verified full-month return.
  pnl.textContent=monthEntries.length?'已知日暫估 '+calendarSigned(monthAmount):'—';
  pnl.className=monthEntries.length?calendarTone(monthAmount):'';
  const firstComparable=monthEntries.slice().sort((a,b)=>a[0].localeCompare(b[0]))[0];
  const baseValue=Number(firstComparable?.[1]?.previous?.value);
  byId('calendarMonthReturn').textContent=monthEntries.length&&baseValue>0?
    '≈'+(monthAmount/baseValue*100).toFixed(2)+'%（僅有資料日）':'—';
  grid.style.gridTemplateColumns='repeat(7,minmax(0,1fr))';
  let html=['日','一','二','三','四','五','六'].map(x=>`<div class="calendar-head">${x}</div>`).join('');
  let cumulative=0;
  for(const days of rows){
    let weekAmount=0,weekCount=0;
    for(const n of days){
      if(!n){html+='<div class="calendar-cell empty"></div>';continue;}
      const d=`${prefix}-${String(n).padStart(2,'0')}`,x=changes[d],h=archive[d];
      if(x){weekAmount+=x.amount;weekCount++;cumulative+=x.amount;}
      // Cumulative daily mode only sums known daily P/L; never substitutes a historical
      // snapshot's cumulative P/L, which may cover only a subset of holdings.
      const shown=x?(calendarMode==='daily'?x.amount:cumulative):null;
      const amountText=shown===null?'—':('≈'+(shown>0?'+':'')+Math.round(shown).toLocaleString('zh-TW'));
      const percentText=x&&calendarMode==='daily'&&x.pct!==null?(x.pct>0?'+':'')+x.pct.toFixed(2)+'%':'';
      const hist=calendarHistoryDay(h);
      const contributionLine=hist.contributed!==null?
        `<span class="calendar-history-figure">投入 ${safe(Math.round(hist.contributed).toLocaleString('zh-TW'))}</span>`:'';
      const snapLine=hist.snapshot?
        `<span class="calendar-history-figure snapshot">◆ 市值 ${safe(Math.round(Number(hist.snapshot.market_value_twd)).toLocaleString('zh-TW'))}</span>`:'';
      const snapPnl=hist.snapshot&&historicalNumber(hist.snapshot.cumulative_pnl_twd)!==null?
        `<span class="calendar-history-figure pnl">累計 ${hist.snapshot.cumulative_pnl_twd>0?'+':''}${safe(Math.round(Number(hist.snapshot.cumulative_pnl_twd)).toLocaleString('zh-TW'))}</span>`:'';
      const otherEventLine=hist.events.length&&hist.contributed===null?
        `<span class="calendar-history-figure uncertain">● ${hist.events.length} 筆交易參考</span>`:'';
      const archiveText=(contributionLine+snapLine+snapPnl+otherEventLine)||
        (marketDays[d]?'<span class="calendar-archive-dot">▣ 行情</span>':'');
      html+=`<button type="button" class="calendar-cell ${x?(shown>0?'positive-day':shown<0?'negative-day':''):''} ${d===twDate()?'today':''} ${d===calendarSelected?'selected':''}" data-calendar-day="${d}" style="color:inherit;cursor:pointer"><span class="calendar-day">${n}</span><span class="calendar-amount ${shown===null?'':calendarTone(shown)}">${amountText}</span><span class="calendar-percent">${percentText}</span>${archiveText}</button>`;
    }
  }
  grid.innerHTML=html;
  grid.querySelectorAll('[data-calendar-day]').forEach(button=>button.addEventListener('click',()=>{calendarSelected=button.dataset.calendarDay;renderCalendar();}));
  const detail=byId('calendarDetail');
  if(detail){
    const x=calendarSelected?changes[calendarSelected]:null;
    const h=calendarSelected?archive[calendarSelected]:null;
    const marketDay=calendarSelected?marketDays[calendarSelected]:null;
    let body=x?`<p class="${calendarTone(x.amount)}">暫估 ${calendarSigned(x.amount)}${x.pct===null?'':`（${x.pct.toFixed(2)}%）`}</p><p class="hint">${safe(x.method)}<br>前次觀測：${money(x.previous.value)}<br>當次觀測：${money(x.current.value)}<br>觀測估算，非券商官方日結。</p>`:'<p class="hint">當日沒有可核實的單日損益，故顯示「—」。</p>';
    const localSnapshot=calendarSelected?calendarSnapshots().find(s=>s.date===calendarSelected&&Number.isFinite(Number(s.value))):null;
    if(localSnapshot){
      body+='<h4>◆ 本機資產估值快照（非單日損益）</h4>'+
        '<div class="calendar-archive-entry"><b>當時市值：'+money(Number(localSnapshot.value))+'</b>'+
        '<div>當時持倉成本換算：'+money(Number(localSnapshot.cost))+'</div>'+
        '<div>當時未實現損益：'+money(Number(localSnapshot.unrealized))+'</div>'+
        '<small>估值時間：'+safe(taiwanTime(localSnapshot.observedAt))+
        '。價格可能來自不同報價日；成本含以當時匯率換算的美元部位。</small></div>';
    }
    if(h){
      body+='<h4>歷史投資紀錄（不計入每日損益）</h4>';
      for(const a of h.snapshots){
        const status=historicalStatusLabels[a.status]||'待核對';
        body+=`<div class="calendar-archive-entry"><b>◆ ${safe(calendarScopeName(a.scope))} · 資產快照</b><div>當時市值：${a.approximate?'約 ':''}${historicalMoney(a.market_value_twd)}</div>${historicalNumber(a.cumulative_pnl_twd)!==null?`<div>當時累計損益：${historicalMoney(a.cumulative_pnl_twd)}（非單日損益）</div>`:''}<small>${safe(status)} · ${safe(archiveSource(a.source_id))}</small>${a.notes?`<small>${safe(a.notes)}</small>`:''}</div>`;
      }
      for(const a of h.events){
        const status=historicalStatusLabels[a.status]||'待核對';
        const parts=[historicalNumber(a.amount_twd)!==null?'回報投入 '+historicalMoney(a.amount_twd):null,historicalNumber(a.twd_total)!==null?'預估扣款 '+historicalMoney(a.twd_total):null,historicalNumber(a.quantity)!==null?'數量 '+fmtQty(a.quantity):null];
        body+=`<div class="calendar-archive-entry"><b>● ${safe(calendarArchiveName(a))} · ${a.side==='buy'?'買入參考':'投資紀錄'}</b><div>${parts.filter(Boolean).map(safe).join(' · ')||'金額待核對'}</div><small>${safe(status)} · ${safe(archiveSource(a.source_id))}</small></div>`;
      }
    }
    if(marketDay){
      const quotes=Object.entries(marketDay.prices||{}).map(([id,p])=>`<div class="calendar-archive-entry"><b>${safe(id)}</b>：${validQuote(p)?safe(p.value):'無報價'} <small>報價日期 ${safe(p?.date||'未知')} · ${safe(p?.source||'來源未知')}</small></div>`).join('');
      body+=`<h4>▣ 當日可得行情（非同步收盤）</h4><p class="hint">擷取時間：${safe(taiwanTime(marketDay.captured_at))}。各標的報價日期可能不同，不能直接當成正式單日損益。</p>${quotes}`;
    }
    detail.innerHTML=`<h3>${calendarSelected?safe(calendarSelected)+' · ':'每日'}損益明細</h3>`+body;
  }
  const archiveCount=Object.keys(archive).filter(d=>d.startsWith(prefix)).length;
  const note=byId('calendarNote');
  const marketCount=Object.keys(marketDays).filter(d=>d.startsWith(prefix)).length;
  note.textContent=`本月 ${archiveCount} 天有歷史事件／快照標記；${marketCount} 天有行情觀測；${monthEntries.length} 天有可比較的單日損益。`+
    '日曆內的「投入」是歷史回報本金、「◆ 市值」是當時資產快照、「累計」是當時累積損益，均非單日損益；點日期看來源。≈ 才是封存行情暫估的單日變動。週／月損益只加總有資料日期，不代表完整期間。';
}


function renderPeriodMetrics(){
  const changes=calendarDailyChanges();
  const today=twDate();
  const todayDate=new Date(today+'T12:00:00+08:00');
  const dateBefore=(days)=>{const d=new Date(todayDate.getTime()-days*86400000);return new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit'}).format(d)};
  for(const [key,span] of [['Today',1],['7',7],['30',30]]){
    const from=dateBefore(span-1);
    const entries=Object.entries(changes).filter(([date])=>date>=from&&date<=today);
    const el=byId('period'+key),hint=byId('period'+key+'Hint');
    if(!el||!hint)continue;
    if(!entries.length){el.textContent='—';el.className='';hint.textContent='無可比資料';continue;}
    const total=entries.reduce((n,[,x])=>n+x.amount,0);
    el.textContent='≈'+calendarSigned(total);
    el.className=calendarTone(total);
    hint.textContent=`${entries.length}/${span} 日有資料 · 暫估`;
  }
}

function installCalendar(){byId('calendarPrev')?.addEventListener('click',()=>setCalendarMonth(-1));byId('calendarNext')?.addEventListener('click',()=>setCalendarMonth(1));byId('calendarDailyMode')?.addEventListener('click',()=>{calendarMode='daily';byId('calendarDailyMode').classList.add('active');byId('calendarCumulativeMode').classList.remove('active');renderCalendar();});byId('calendarCumulativeMode')?.addEventListener('click',()=>{calendarMode='cumulative';byId('calendarCumulativeMode').classList.add('active');byId('calendarDailyMode').classList.remove('active');renderCalendar();});}
function openingAssets(){return state.assets.filter(a=>Number(a.qty)>0);}
function saveOpeningDate(id){
  const a=state.assets.find(x=>x.id===id);
  if(!a)return;
  const input=byId('opening-date-'+id);
  const d=input?.value||'';
  if(d&&(!dateValid(d)||d>twDate()))return alert('請輸入有效且不晚於今天的日期');
  a.openingDate=d;
  save();renderHistory();
  alert(d?'首次投入日期已儲存':'已清除首次投入日期');
}
function renderHistory(){
  const y=byId('recordYearFilter'),m=byId('recordMonthFilter'),type=byId('recordTypeFilter');
  if(!y||!m||!type)return;
  const opening=openingAssets();
  // The old trade-type filter no longer applies to this read-only history view.
  const typeLabel=type.closest('label');
  if(typeLabel)typeLabel.style.display='none';else type.style.display='none';
  type.value='all';
  const years=[...new Set([
    ...state.trades.map(t=>String(t.date||'').slice(0,4)),
    ...opening.map(a=>String(a.openingDate||'').slice(0,4))
  ].filter(v=>/^\d{4}$/.test(v)))].sort().reverse();
  const selectedYear=y.value;
  y.innerHTML='<option value="all">全部年份</option>'+years.map(v=>
    `<option value="${v}">${v} 年</option>`).join('');
  y.value=years.includes(selectedYear)?selectedYear:'all';
  const matchesDate=d=>(y.value==='all'||String(d).startsWith(y.value+'-'))&&
    (m.value==='all'||String(d).slice(5,7)===m.value);
  const entries=[];
  // Trades are managed exclusively on the 交易 tab; records show opening positions only.
  {
    for(const a of opening){
      const d=a.openingDate||'';
      if(!d&&(y.value!=='all'||m.value!=='all'))continue;
      if(d&&!matchesDate(d))continue;
      entries.push({date:d,order:0,html:`<div class="item">
        <div class="between"><b>${safe(a.name)} · 期初持倉</b>
        <small>${d?safe(d):'日期待補'}</small></div>
        <small>${fmtQty(a.qty)} 單位 · 期初成本 ${money(Number(a.cost),a.currency)}</small>
        <p class="hint">首次投入日期僅供時間排序，不代表全部單位於當天一次買入。</p></div>`});
    }
  }
  entries.sort((a,b)=>b.date.localeCompare(a.date)||b.order-a.order);
  byId('recordlist').innerHTML=entries.length?entries.map(x=>x.html).join(''):
    '<p class="history-empty">此篩選條件下沒有已記錄資料</p>';
  const openingEl=byId('openingHistoryList');
  if(openingEl)openingEl.innerHTML=opening.slice().sort((a,b)=>
    String(a.openingDate||'9999').localeCompare(String(b.openingDate||'9999')))
    .map(a=>`<div class="history-entry"><div class="between"><b>${safe(a.name)}</b>
      <span class="${a.openingDate?'':'history-unknown'}">${a.openingDate?safe(a.openingDate):'日期待補'}</span></div>
      <small>${fmtQty(a.qty)} 單位 · 期初成本 ${money(Number(a.cost),a.currency)}</small>
      <label>首次投入日期（不知道可留空）
      <input type="date" id="opening-date-${safe(a.id)}" value="${safe(a.openingDate||'')}" max="${twDate()}"></label>
      <button class="secondary" type="button" onclick="saveOpeningDate('${safe(a.id)}')">儲存日期</button>
      </div>`).join('')||'<p class="hint">目前沒有期初持倉</p>';
  const totalCost=state.assets.reduce((sum,a)=>{
    const z=valuation(a);return sum+(z.costTwd??0);
  },0);
  byId('historyTotalCost').textContent=money(totalCost);
  const costTitle=byId('historyTotalCost')?.parentElement?.querySelector('small, .muted, .label, p');
  // Cost is current holdings cost translated at today's FX, NOT verified lifetime contributions.
  if(costTitle&&/已知累積投入本金/.test(costTitle.textContent))costTitle.textContent='目前持倉成本（含匯率換算，非歷年累積投入）';
  byId('historyTradeCount').textContent=state.trades.filter(t=>!t.estimated).length+
    ' 筆已記錄／'+state.trades.filter(t=>t.estimated).length+' 筆預估';
  byId('historyUnknownCount').textContent=opening.filter(a=>!a.openingDate).length+' 檔';
  const thisMonth=twDate().slice(0,7);
  let known=0,uncertain=0;
  for(const t of state.trades){
    if(!String(t.date).startsWith(thisMonth)||t.side!=='buy')continue;
    const a=state.assets.find(x=>x.id===t.asset);if(!a)continue;
    if(a.currency==='TWD')known+=Number(t.qty)*Number(t.price)+(Number(t.fee)||0);
    else if(Number.isFinite(Number(t.twdTotal))&&Number(t.twdTotal)>0)known+=Number(t.twdTotal);
    else uncertain++;
  }
  byId('historyMonthInput').textContent=money(known)+(uncertain?'（另有待核對）':'')+'（僅網站交易簿）';
}

// External history is DOCUMENTARY ONLY: never add it to assets, trades, or snapshots.
let historicalArchive=null;
let historicalArchiveError='讀取中…';
const historicalStatusLabels={reported_confirmed:'先前對話已確認',confirmed_in_backup:'備份有紀錄',reported_unverified:'待核對原始紀錄',needs_review:'待核對',estimated:'預估交易',historical_snapshot:'歷史快照'};
const historicalSourceLabels={personal_handoff_20261115:'個人歷史交接檔（2026/11/15）',personal_app_backup_20261115:'MONO WEALTH APP 備份（2026/11/15）',backup_20261113:'2026/11/13 JSON 備份',conversation_history:'先前對話紀錄',previous_compilation:'先前對話彙整（未重驗原圖）'};
function historicalNumber(v){return v===null||v===undefined||v===''?null:Number.isFinite(Number(v))?Number(v):null;}
function historicalMoney(v){const n=historicalNumber(v);return n===null?'—':money(n);}
function ensureHistoricalArchivePanel(){
  let panel=byId('historicalArchivePanel');if(panel)return panel;
  const section=byId('records');if(!section)return null;
  panel=document.createElement('div');panel.id='historicalArchivePanel';panel.className='card';
  const heading=document.createElement('h2');heading.textContent='2026/03 起 · 歷史投資檔案';panel.appendChild(heading);
  const explanation=document.createElement('p');explanation.className='hint';explanation.textContent='以下是 history.json 的唯讀歷史參考，不會更動持倉、成本、交易紀錄或每日損益。歷史投入不會再加到目前本金。';panel.appendChild(explanation);
  const controls=document.createElement('div');controls.className='record-filters';
  const yearLabel=document.createElement('label');yearLabel.textContent='歷史年份';
  const year=document.createElement('select');year.id='historicalArchiveYear';yearLabel.appendChild(year);
  const statusLabel=document.createElement('label');statusLabel.textContent='核對狀態';
  const status=document.createElement('select');status.id='historicalArchiveStatus';
  status.innerHTML='<option value="all">全部狀態</option><option value="confirmed">已確認／有備份</option><option value="pending">待核對</option><option value="estimated">預估</option><option value="snapshot">歷史快照</option>';
  statusLabel.appendChild(status);controls.append(yearLabel,statusLabel);panel.appendChild(controls);
  const monthLabel=document.createElement('label');monthLabel.textContent='歷史月份';
  const month=document.createElement('select');month.id='historicalArchiveMonth';month.innerHTML='<option value="all">全部月份</option>'+Array.from({length:12},(_,i)=>`<option value="${String(i+1).padStart(2,'0')}">${i+1} 月</option>`).join('');
  monthLabel.appendChild(month);panel.appendChild(monthLabel);
  const info=document.createElement('div');info.id='historicalArchiveInfo';panel.appendChild(info);
  const list=document.createElement('div');list.id='historicalArchiveList';panel.appendChild(list);
  const monthly=document.createElement('details');monthly.id='historicalArchiveMonthly';monthly.innerHTML='<summary>查看 3～11 月每月整理摘要</summary><div id="historicalArchiveMonthlyContent"></div>';panel.appendChild(monthly);
  section.insertBefore(panel,section.children[1]||null);
  [year,month,status].forEach(el=>el.addEventListener('change',renderHistoricalArchive));
  return panel;
}
function archiveCategory(status,kind){
  if(kind==='snapshot')return 'snapshot';
  if(status==='reported_confirmed'||status==='confirmed_in_backup')return 'confirmed';
  if(status==='estimated')return 'estimated';
  return 'pending';
}
function archiveSource(id){return historicalSourceLabels[id]||id||'來源未標示';}
function renderHistoricalArchive(){
  if(!ensureHistoricalArchivePanel())return;
  const info=byId('historicalArchiveInfo'),list=byId('historicalArchiveList'),monthly=byId('historicalArchiveMonthlyContent');
  if(!historicalArchive){info.innerHTML=`<p class="hint">${safe(historicalArchiveError)}</p>`;list.innerHTML='';if(monthly)monthly.innerHTML='';return;}
  const archive=historicalArchive;
  const events=archive.historical_events||[],snaps=archive.asset_snapshots||[],months=archive.monthly_overview||[];
  const year=byId('historicalArchiveYear'),month=byId('historicalArchiveMonth'),status=byId('historicalArchiveStatus');
  const availableYears=[...new Set([...events,...snaps].map(x=>String(x.date||'').slice(0,4)).filter(x=>/^\d{4}$/.test(x)))].sort().reverse();
  const oldYear=year.value;year.innerHTML='<option value="all">全部年份</option>'+availableYears.map(x=>`<option value="${x}">${x} 年</option>`).join('');year.value=availableYears.includes(oldYear)?oldYear:'all';
  const rows=[...events.map(x=>({...x,archiveKind:'event'})),...snaps.map(x=>({...x,archiveKind:'snapshot'}))].filter(x=>
    (year.value==='all'||x.date.startsWith(year.value+'-'))&&
    (month.value==='all'||x.date.slice(5,7)===month.value)&&
    (status.value==='all'||archiveCategory(x.status,x.archiveKind)===status.value)
  ).sort((a,b)=>b.date.localeCompare(a.date)||a.id.localeCompare(b.id));
  const confirmed=events.filter(x=>archiveCategory(x.status,'event')==='confirmed').length;
  const pending=events.filter(x=>archiveCategory(x.status,'event')==='pending').length;
  info.innerHTML=`<p class="hint">資料範圍：${safe(archive.coverage?.start||'未知')} ～ ${safe(archive.coverage?.end||'未知')} · ${events.length} 筆歷史事件（${confirmed} 筆先前確認或備份有紀錄、${pending} 筆待核對） · ${snaps.length} 筆資產快照。所有紀錄均不重複計入本金。</p>`;
  list.innerHTML=rows.length?rows.map(x=>{
    const isSnap=x.archiveKind==='snapshot';
    const name=isSnap?({'five_funds_only':'五檔基金','four_funds_only':'四檔基金','funds_only':'基金部位','website_reported_total':'網站總資產'}[x.scope]||x.scope):x.asset_name||x.asset_id||'未標示標的';
    const parts=isSnap?[
      '歷史市值 '+(x.approximate?'約 ':'')+historicalMoney(x.market_value_twd),
      historicalNumber(x.cost_twd)!==null?'當時成本 '+historicalMoney(x.cost_twd):null,
      historicalNumber(x.cumulative_pnl_twd)!==null?'當時累計損益 '+historicalMoney(x.cumulative_pnl_twd):null,
      '單日損益未核實'
    ]:[
      historicalNumber(x.amount_twd)!==null?'先前回報投入 '+historicalMoney(x.amount_twd):null,
      historicalNumber(x.twd_total)!==null?'當時預估扣款 '+historicalMoney(x.twd_total):null,
      historicalNumber(x.quantity)!==null?'數量 '+fmtQty(x.quantity):null,
      historicalNumber(x.price_twd)!==null?'參考單價 '+historicalMoney(x.price_twd):null,
      historicalNumber(x.price_usd)!==null?'參考單價 '+money(Number(x.price_usd),'USD'):null
    ];
    const tag=historicalStatusLabels[x.status]||x.status||'待核對';
    return `<div class="history-entry"><div class="between"><b>${safe(x.date)} · ${safe(name)}</b><small class="${archiveCategory(x.status,x.archiveKind)==='pending'?'history-unknown':'muted'}">${safe(tag)}</small></div><p class="hint">${parts.filter(Boolean).map(safe).join(' · ')}</p><small>來源：${safe(archiveSource(x.source_id))}</small>${x.notes?`<p class="hint">${safe(x.notes)}</p>`:''}</div>`;
  }).join(''):'<p class="history-empty">此篩選條件下沒有歷史紀錄</p>';
  if(monthly)monthly.innerHTML=months.map(x=>`<div class="history-entry"><b>${safe(x.month)}</b><p class="hint">先前回報投入：${x.approximate?'約 ':''}${historicalMoney(x.reported_investment_twd)} · ${safe(historicalStatusLabels[x.amount_status]||'待核對')}</p><small>${safe(x.detail||'')}${x.through_date?'（截至 '+safe(x.through_date)+'）':''}</small></div>`).join('');
}
async function loadHistoricalArchive(){
  ensureHistoricalArchivePanel();
  try{
    const response=await fetch('./history.json?v=261117183000',{cache:'no-store'});
    if(!response.ok)throw Error('找不到 history.json（HTTP '+response.status+'）');
    const data=await response.json();
    if(data.schema!=='marlowe-wealth-history-v1'||!Array.isArray(data.historical_events)||!Array.isArray(data.asset_snapshots)||!Array.isArray(data.monthly_overview))throw Error('history.json 格式不符合預期');
    historicalArchive=data;historicalArchiveError='';
  }catch(error){historicalArchive=null;historicalArchiveError='歷史檔案讀取失敗：'+error.message+'。請確認 history.json 已放在與 app.js 相同的 GitHub 根目錄。';}
  renderHistoricalArchive();renderCalendar();
}
function installHistoryFilters(){for(const id of ['recordYearFilter','recordMonthFilter','recordTypeFilter'])byId(id)?.addEventListener('change',renderHistory);}

function render(){
 ensureSgov();migrateCategories();
 const totals={tw:0,us:0,bond:0,fund:0,crypto:0},counts={tw:0,us:0,bond:0,fund:0,crypto:0};
 let v=0,covered=0,all=0,knownCost=0,costCount=0,pairedValue=0,pairedCost=0,pairedCount=0;
 for(const a of state.assets){
   const z=valuation(a);if(z.q<=0)continue;all++;
   const costKnown=Number.isFinite(z.costTwd),priced=Number.isFinite(z.value);
   if(costKnown){knownCost+=z.costTwd;costCount++;}
   if(priced){totals[a.type]=(totals[a.type]||0)+z.value;counts[a.type]=(counts[a.type]||0)+1;v+=z.value;covered++;
     if(costKnown){pairedValue+=z.value;pairedCost+=z.costTwd;pairedCount++;}
   }
 }
 totals.bank=bankBalance();window.monoInvestmentValue=v;window.monoTotalValue=v+totals.bank;window.monoInvestmentCovered=covered;updateHeroAssetMode();
 const hasPnl=pairedCount>0,partial=pairedCount<all,pnl=pairedValue-pairedCost;
 const prefix=partial?'部分 ':'';const ret=pairedCost>0?((pnl/pairedCost)*100).toFixed(2)+'%':null;
 byId('pnl').textContent=hasPnl?(partial?'部分未實現損益 ':'可估值部位未實現損益 ')+money(pnl)+(ret?'（'+ret+'）':''):'損益待確認';
 byId('pnl').className=!hasPnl?'muted':pnl<0?'negative':'positive';
 const hp=byId('heroPnlValue'),hr=byId('heroReturn'),hc=byId('heroCost');
 if(hp){hp.textContent=hasPnl?prefix+money(pnl):'待確認';hp.style.color=!hasPnl?'':pnl<0?'#63c895':'#ff747e';}
 if(hr){hr.textContent=ret?prefix+ret:'—';hr.style.color=!ret?'':pnl<0?'#63c895':'#ff747e';}
 if(hc)hc.textContent=costCount?(costCount<all?'已知小計 ':'')+money(knownCost):all?'待確認':money(0);
 const estCount=state.trades.filter(t=>t.estimated).length;byId('coverage').textContent=`已估值 ${covered}/${all} 檔持有標的（零持倉不計入）；未估值部位不計入總額。美元成本以實際台幣交割款或成交匯率固定換算；「已知小計」不含缺成本標的，「部分」損益及報酬率只計入同時有市值及成本的標的。加密貨幣成本暫估。`+(estCount?` 有 ${estCount} 筆預估入庫，股數及損益可能變動。`:'');for(const type of CATEGORY_ORDER.filter(t=>t!=='bank'))byId(type+'total').textContent=counts[type]?money(totals[type]):categoryRows(type).length?'待估值':money(0);byId('count').textContent=covered+' / '+all;byId('progresslabel').textContent=covered?`${((v+totals.bank)/300000*100).toFixed(1)}%（部分估值${estCount?'・含預估':''}）`:'—';byId('progress').style.width=Math.max(0,Math.min(100,(v+totals.bank)/300000*100))+'%';renderCategoryDetails(totals);updateMarketLights();renderMarketTicker();renderAssetTrend();renderAllocation(totals);renderStrategy(totals);renderDecemberDecision();renderIncomeHistory();renderBtcStatus();renderPeriodMetrics();byId('marketinfo').innerHTML=state.assets.map(a=>{
  const z=valuation(a),held=z.q>0,p=z.p,quoteOk=validQuote(p);
  const rate=a.currency==='USD'?fx():1;
  const priced=held&&z.value!==null;
  const automatic=!!p?.automatic||(a.id!=='BTC'&&a.id!=='ETH'&&!state.manual[a.id]&&!!feed.prices?.[a.id]);
  const source=p?.source||(automatic?'自動行情':'手動參考價');
  const time=p?.retrieved_at?taiwanTime(p.retrieved_at):p?.date||'日期未知';
  const quoteIssue=securityQuoteFailure(a,p);
  const reason=!held?'目前無持倉':!quoteOk?'缺少有效行情':!(rate>0)?'缺少 USD/TWD 匯率':'已估值';
  const staleCrypto=automatic&&(a.id==='BTC'||a.id==='ETH')&&p?.retrieved_at&&Date.now()-Date.parse(p.retrieved_at)>BTC_STALE_HOURS*3600000;
  const ageDays=p?.date?Math.floor((Date.parse(twDate()+'T00:00:00Z')-Date.parse(p.date+'T00:00:00Z'))/86400000):Infinity;
  const staleOther=automatic&&a.type==='fund'&&ageDays>5 || automatic&&(['tw','us','bond','metal','collection'].includes(a.type))&&ageDays>5;
  const status=quoteIssue||(staleCrypto?'行情過期・僅供參考':staleOther?'報價過期・僅供參考':reason);
  return `<div class="item"><div class="between"><b>${safe(a.name)}${a.id==='BTC'||a.id==='ETH'?' · '+safe(a.id):''}</b><small class="${priced?'positive':'negative'}">${safe(status)}</small></div>
    ${DEFENSIVE_ETFS[a.id]?`<small>${safe(DEFENSIVE_ETFS[a.id][0])} · ${safe(DEFENSIVE_ETFS[a.id][2])}</small><br><small>配息／收益率：${feed.etf_income?.[a.id]?.last_distribution!=null?money(feed.etf_income[a.id].last_distribution,'USD')+' · '+safe(feed.etf_income[a.id].date)+' · 過去12月現金配息率 '+(feed.etf_income[a.id].trailing_yield_pct==null?'待更新':feed.etf_income[a.id].trailing_yield_pct.toFixed(2)+'%'):'待取得資料'}</small><br><small>台幣參考單價：${quoteOk&&rate>0?money(Number(p.value)*rate):'待更新'}</small><br>`:''}
    <small>持有數量：${fmtQty(z.q)} ${a.type==='crypto'?'幣':'單位'}</small><br>
    <small>參考單價：${quoteOk?money(Number(p.value),a.currency):'無有效報價'}</small><br>
    <small>台幣市值：${held?(priced?money(z.value):'待估值'):'不計入覆蓋率'}</small><br>
    <small>報價來源：${quoteOk?safe(source):'未取得'} · ${safe(time)}${automatic?' · 自動行情':' · 手動／參考'}</small>
    ${a.currency==='USD'?`<br><small>USD/TWD：${rate>0?rate.toFixed(4):'待補'}</small>`:''}
    ${a.id==='BTC'&&held?`<p class="hint">${safe(btcQuoteStatus().detail)}</p>`:''}
    ${a.id==='ETH'&&held&&!quoteOk?'<p class="hint">ETH/TWD 尚無有效報價，請檢查 market.json 是否提供 ETH 行情，或在下方輸入手動參考價。</p>':''}
  </div>`;
}).join('');byId('holdlist').innerHTML=state.assets.filter(a=>position(a).q>0||!DEFENSIVE_ETFS[a.id]).map(a=>{const z=valuation(a),n=estimatedTrades(a.id).length,s=a.id==='BTC'?btcQuoteStatus():null;return `<div class="item"><div class="between"><b>${safe(a.name)}</b><small>${safe(CATEGORY_INFO[a.type]?.name||a.type)}${n?' · 🟡 含預估 '+n+' 筆':''}</small></div><p class="muted">${safe(a.id)} · ${a.type==='crypto'?z.q.toFixed(8):z.q.toFixed(5)} 單位 · 成本 ${money(z.c,a.currency)}</p><div class="between"><b>${money(z.value)}</b><small>${z.value!==null&&z.costTwd!==null?money(z.value-z.costTwd):'損益待確認'}</small></div><small>${z.p?'報價 '+safe(z.p.automatic?taiwanTime(z.p.retrieved_at):z.p.date||'未知'):'尚未取得價格'} · ${a.verified?'已核對':'期初成本待核對'}${n?' · 預估持倉非券商正式股數':''}</small>${s?`<p class="hint ${s.stale?'negative':'positive'}">${safe(s.label)}</p>`:''}<details><summary>校正期初持倉</summary><label>期初數量<input type="number" step="any" id="q-${safe(a.id)}" value="${a.qty}"></label><label>期初總成本（${a.currency}）<input type="number" step="any" id="c-${safe(a.id)}" value="${a.cost}"></label><button onclick="updateBase('${safe(a.id)}')">儲存校正</button><p class="hint">此處只改期初基準，不會清除後續交易。</p></details></div>`;}).join('');for(const id of ['tradeasset','manualasset']){const el=byId(id),selected=el.value;el.innerHTML=state.assets.map(a=>`<option value="${safe(a.id)}">${safe(a.name)}</option>`).join('');if(state.assets.some(a=>a.id===selected))el.value=selected;}{const stamp=Math.max(Date.parse(feed.updated_at)||0,lastSupplementalRefresh);byId('heroUpdatedAt').textContent=stamp?taiwanTime(new Date(stamp).toISOString()):'尚未更新';}byId('feeddate').textContent=feed.updated_at?'行情檔更新：'+taiwanTime(feed.updated_at):'尚未取得自動行情';byId('feedstatus').textContent=feedError?'行情讀取失敗':feed.updated_at?('行情檔已讀取'+(feed.update_status?.failed_ids?.length?'・'+feed.update_status.failed_ids.length+' 檔更新失敗':'・逐檔核對日期')):'行情未就緒';updateEstimatePreview();renderPendingSummary();renderHistory();renderHistoricalArchive();renderCalendar();renderMonthlyBudget();renderTradeLedger();}
function updateBase(id){const a=state.assets.find(x=>x.id===id),q=num(byId('q-'+id)?.value),c=num(byId('c-'+id)?.value);if(!a||!Number.isFinite(q)||q<0||!Number.isFinite(c)||c<0)return alert('請填入有效數值');a.qty=q;a.cost=c;a.verified=true;save();render();}
function showAddAsset(){byId('assetform').classList.toggle('hidden');}

// V26.1113.09: Monthly contribution budget. Ledger purchases and user-confirmed
// unlogged contributions are separate; never re-import documentary history.
const MONTHLY_BUDGET=30000;
function budgetMonth(){return twDate().slice(0,7);}
function budgetLedger(month,source="salary"){
  let amount=0,unknown=[];
  for(const t of state.trades){
    if(t.side!=='buy'||!String(t.date||'').startsWith(month)||(source==='extra'?t.incomeSource!=='extra':t.incomeSource==='extra'))continue;
    const a=state.assets.find(x=>x.id===t.asset);
    if(!a)continue;
    let cost=null;
    if(a.currency==='TWD')cost=Number(t.qty)*Number(t.price)+(Number(t.fee)||0);
    else if(Number(t.twdTotal)>0)cost=Number(t.twdTotal);
    else if(Number(t.fxAtEntry)>0)cost=(Number(t.qty)*Number(t.price)+(Number(t.fee)||0))*Number(t.fxAtEntry);
    else unknown.push(a.id+' '+String(t.date));
    if(cost!==null&&Number.isFinite(cost)&&cost>=0)amount+=cost;
  }
  return {amount,unknown};
}

// Local historical portfolio snapshots only: no fabricated points or deposits counted as returns.
let trendDays=30;
function renderAssetTrend(){
 const plot=byId('assetTrendPlot'), caption=byId('assetTrendCaption');if(!plot||!caption)return;
 const all=(state.history?.snapshots||[]).filter(x=>dateValid(x.date)&&Number.isFinite(Number(x.value))&&Number(x.value)>0).sort((a,b)=>a.date.localeCompare(b.date));
 const cutoff=new Date();cutoff.setDate(cutoff.getDate()-trendDays+1);const cutoffDate=cutoff.toLocaleDateString('en-CA',{timeZone:'Asia/Taipei'});
 const data=all.filter(x=>x.date>=cutoffDate);
 const heading=byId('trendPeriodTitle');if(heading)heading.textContent=`資產走勢（${trendDays} 日）`;
 const number=byId('trendObservationCount');if(number)number.textContent=`${data.length} 筆快照`;
 if(data.length<2){plot.innerHTML='<div class="trend-empty">尚無足夠的資產快照，持續更新後即可顯示走勢。</div>';caption.textContent=`近 ${trendDays} 日僅 ${data.length} 筆資料 · 不補造缺漏日期`;return;}
 const w=320,h=76,left=5,right=315,top=8,bottom=63;
 const vals=data.map(x=>Number(x.value)),min=Math.min(...vals),max=Math.max(...vals),span=max-min||1;
 const begin=Date.parse(data[0].date+'T00:00:00Z'),finish=Date.parse(data[data.length-1].date+'T00:00:00Z');
 const points=data.map(x=>({x:left+(Date.parse(x.date+'T00:00:00Z')-begin)/Math.max(86400000,finish-begin)*(right-left),y:bottom-(Number(x.value)-min)/span*(bottom-top),date:x.date,value:Number(x.value)}));
 const segments=[];
 for(let i=1;i<points.length;i++){
  const prev=points[i-1],cur=points[i];
  if(Date.parse(cur.date+'T00:00:00Z')-Date.parse(prev.date+'T00:00:00Z')!==86400000)continue;
  const rising=cur.value>prev.value,falling=cur.value<prev.value;
  const color=rising?'#fb7185':falling?'#45c998':'#a5b4c9';
  const path=`M${prev.x.toFixed(2)} ${prev.y.toFixed(2)} L${cur.x.toFixed(2)} ${cur.y.toFixed(2)}`;
  segments.push(`<path d="${path} L${cur.x.toFixed(2)} ${bottom} L${prev.x.toFixed(2)} ${bottom} Z" fill="${color}" opacity=".11"/><path d="${path}" fill="none" stroke="${color}" stroke-width="2.7" stroke-linecap="round"/>`);
 }
 const overall=vals.at(-1)-vals[0],overallColor=overall>0?'#fb7185':overall<0?'#45c998':'#b7c5d7';
 plot.innerHTML=`<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="實際資產快照走勢，紅色上漲、綠色下跌，缺漏日期不連線"><path d="M${left} ${bottom} H${right}" stroke="#2b3a50" stroke-width=".8"/>${segments.join('')}</svg><div class="trend-date-row"><small>${safe(data[0].date)}</small><small>${safe(data[data.length-1].date)}</small></div>`;
 caption.innerHTML=`<span style="color:${overallColor}">${overall>0?'▲':overall<0?'▼':'—'} 市值${overall>0?'增加':overall<0?'減少':'持平'}</span> · ${data.length} 筆觀測 · 非扣除投入後的報酬`;
}

function installAssetTrend(){byId('miniTrendButton')?.addEventListener('click',()=>{const el=byId('assetTrendCard');el.hidden=!el.hidden;if(!el.hidden){renderAssetTrend();el.scrollIntoView({behavior:'smooth',block:'nearest'});}});document.querySelectorAll('.trend-controls button').forEach(b=>b.addEventListener('click',()=>{trendDays=Number(b.dataset.days);document.querySelectorAll('.trend-controls button').forEach(x=>x.classList.toggle('selected',x===b));renderAssetTrend();}));}

function installOverviewRefresh(){
 const btn=byId('overviewRefreshButton'),note=byId('overviewRefreshNote');if(!btn||!note)return;
 let request=0;
 btn.addEventListener('click',async()=>{
  const id=++request;
  btn.disabled=true;btn.setAttribute('aria-busy','true');btn.textContent='…';
  note.hidden=false;note.textContent='更新中…';
  const before=feed.updated_at||'';
  const reset=()=>{if(id===request){btn.disabled=false;btn.removeAttribute('aria-busy');btn.textContent='↻';}};
  try{
   const additional=await loadFeed(true,true,()=>{
    if(id!==request)return;
    const after=feed.updated_at||'';
    if(feedError){
     const code=feedError.match(/HTTP (\d{3})/);
     note.textContent=feedError==='連線逾時'?'更新逾時':code?'讀取失敗（'+code[1]+'）':feedError==='行情格式不正確'?'行情格式錯誤':'讀取失敗';
    }else{
     const failCount=feed.update_status?.failed_ids?.length||0;
     note.textContent=failCount?failCount+' 檔報價未更新':after===before?'暫無新行情':'行情已更新';
    }
    reset();
   });
   if(id===request&&additional?.ok)note.textContent='已更新 '+additional.ok+' 檔補充報價';
  }catch(e){if(id===request)note.textContent='更新未完成';}
  finally{reset();if(id===request)void loadDailyMarketArchive();}
 });
}

function installEthSetup(){
  const section=byId('trade');if(!section||byId('ethSetupPanel'))return;
  const panel=document.createElement('div');panel.className='card';panel.id='ethSetupPanel';
  panel.style.cssText='padding:15px;margin:12px 0';
  panel.innerHTML='<h3>ETH · 11/14 買入資料</h3><p class="hint">BitoPro 截圖：目前 0.01129778 ETH；11/14 現貨交易增加 0.0112774 ETH；成交均價約 NT$63,665。剩餘 0.00002038 ETH 來源與成本尚待核對。NT$719 為使用者回報投入，需核對實際扣款與手續費。以下不會自動新增交易，避免重複。</p><button type="button" id="ethPrepareTrade">準備 ETH 買入表單（不會直接儲存）</button>';
  const ledger=byId('tradeLedgerPanel');if(ledger)section.insertBefore(panel,ledger);else section.appendChild(panel);
  byId('ethPrepareTrade').addEventListener('click',()=>{
    let a=state.assets.find(x=>x.id==='ETH');
    if(!a){state.assets.push({id:'ETH',name:'Ethereum (ETH)',type:'crypto',currency:'TWD',qty:0,cost:0,verified:false});save();render();}
    if(state.trades.some(t=>t.asset==='ETH'&&t.date==='2026-11-14'&&t.side==='buy'))return alert('11/14 已有 ETH 買入交易，請在下方修改原交易，不要重複新增。');
    byId('tradeasset').value='ETH';byId('tradeside').value='buy';byId('tradedate').value='2026-11-14';
    byId('tradeqty').value='0.0112774';byId('tradeprice').value='63665';byId('tradefee').value='0';
    tradeFxFields();
    alert('已填入 11/14 ETH 交易草稿，尚未儲存。請先核對手續費與實際台幣扣款，再按「儲存交易」。剩餘 0.00002038 ETH 需另行核對，勿直接重複買入。');
    byId('tradeqty').scrollIntoView({behavior:'smooth',block:'center'});
  });
}
function installEthCostRepair(){
  const holdings=byId('holdings');if(!holdings||byId('ethCostRepairPanel'))return;
  const panel=document.createElement('div');panel.className='card';panel.id='ethCostRepairPanel';
  panel.style.cssText='padding:16px;margin:12px 0';
  panel.innerHTML='<h3>ETH 成本核對</h3><p class="hint" id="ethRepairInfo"></p><button type="button" id="ethRepairButton">以 NT$719 暫時校正 ETH 總成本（不增加數量）</button><p class="hint">這是你回報的投入金額，不代表已核實交易扣款或手續費。此操作只更正期初成本，不新增交易，也不會自動計入本月交易簿。</p>';
  holdings.appendChild(panel);
  byId('ethRepairButton').addEventListener('click',()=>{
    const a=state.assets.find(x=>x.id==='ETH');if(!a)return alert('尚未建立 ETH 標的');
    if(state.trades.some(t=>t.asset==='ETH'))return alert('ETH 已有交易流水，請先核對交易及期初持倉，不自動覆寫成本。');
    const z=position(a);
    if(Math.abs(z.q-0.01129778)>0.00000001)return alert('目前 ETH 數量與截圖不符，請先核對，不自動覆寫。');
    if(!confirm('將 ETH 期初總成本由 '+money(Number(a.cost))+' 改為暫估 NT$719？數量維持 '+fmtQty(z.q)+' ETH，沒有新增交易。本月投入不會因此重複計算。'))return;
    a.cost=719;a.verified=false;a.costProvisional=true;
    save();render();alert('ETH 參考成本已校正為 NT$719，數量未變。實際扣款與手續費仍待核對。');
  });
}
function renderEthCostRepair(){
  const panel=byId('ethCostRepairPanel');if(!panel)return;
  const a=state.assets.find(x=>x.id==='ETH');if(!a){panel.style.display='none';return;}
  panel.style.display='';const z=position(a),hasTrades=state.trades.some(t=>t.asset==='ETH');
  byId('ethRepairInfo').textContent='目前 '+fmtQty(z.q)+' ETH｜成本 '+money(z.c)+'。'+(hasTrades?'已有 ETH 交易，請核對流水後再校正。':'沒有 ETH 交易流水；只校正成本，不增加幣數。');
  byId('ethRepairButton').disabled=hasTrades||Math.abs(z.q-0.01129778)>0.00000001;
}
function renderMonthlyBudget(){
 installHeroToggle();
 const panel=byId('monthlyBudgetPanel');if(!panel)return;
 const month=budgetMonth(),ledger=budgetLedger(month),adjustment=Number(state.monthlyBudget?.[month]||0),total=ledger.amount+adjustment+bankMonthly(month);
 const ratio=Math.max(0,Math.min(100,total/MONTHLY_BUDGET*100)),tone=total>=MONTHLY_BUDGET?'#ff7188':'#8dbbff';
 panel.innerHTML=`<div class="between"><small>${safe(month)} · 每月投入預算</small><small>預算使用率 ${(total/MONTHLY_BUDGET*100).toFixed(1)}%</small></div><div class="budget-amount" style="color:${tone}">${Math.round(total).toLocaleString('zh-TW')} <span style="font-size:15px;color:#b7c5d7">/ 30,000</span></div><div class="budget-track"><div style="height:100%;width:${ratio}%;background:${tone}"></div></div><div class="budget-sub">固定／未分類買入：${money(ledger.amount)}　｜　已確認固定儲備：${money(bankMonthly(month))}　｜　其他已投入調整：${money(adjustment)}</div>${ledger.unknown.length?`<p class="hint">${ledger.unknown.length} 筆交易缺少可核對台幣扣款，尚未計入。</p>`:''}<details><summary>校正本月投入（避免漏算）</summary><p class="hint">只填未登錄交易簿的額外投入，避免重複計算。</p><label>其他已投入金額（TWD）<input type="number" step="0.01" id="monthlyBudgetAdjustment" value="${adjustment}"></label><button type="button" id="monthlyBudgetSave">儲存本月調整</button></details>`;
 panel.insertAdjacentHTML('beforeend',`<p class="hint">631 固定收入｜721 額外收入；未分類舊交易暫列固定預算。剩餘 ${money(Math.max(0,MONTHLY_BUDGET-total))}。額外收入計畫 ${money(state.incomePlans.filter(x=>x.type==='extra'&&x.date.startsWith(month)).reduce((n,x)=>n+x.amount,0))}（非成交）；額外收入已登錄買入 ${money(budgetLedger(month,"extra").amount)}。</p><button type="button" onclick="document.querySelector('[data-tab=allocate]').click()">前往收入分配</button>`);
 byId('monthlyBudgetSave').addEventListener('click',()=>{const raw=byId('monthlyBudgetAdjustment').value;if(raw.trim()===''||!Number.isFinite(Number(raw)))return alert('請輸入有效的台幣金額');state.monthlyBudget??={};state.monthlyBudget[month]=Number(raw);save();renderMonthlyBudget();});
}
function installHeroToggle(){
 const summary=byId('heroSummary'),period=byId('heroPeriodView'),toggle=byId('heroToggleView'),back=byId('periodTodayReturn');
 if(!summary||!period||!toggle||toggle.dataset.bound)return;toggle.dataset.bound='1';
 toggle.addEventListener('click',()=>{if(monoHeroMode!=='assets')return;summary.hidden=true;period.hidden=false;});
 const returnToOverview=()=>{period.hidden=true;summary.hidden=false;};
 back?.addEventListener('click',returnToOverview);
 back?.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();returnToOverview();}});
}

function installReliableAddAsset(){
  const holdings=byId('holdings');if(!holdings||byId('reliableAssetPanel'))return;
  const panel=document.createElement('div');panel.id='reliableAssetPanel';panel.className='card';
  panel.style.cssText='padding:16px;margin:12px 0';
  panel.innerHTML=`<h2>＋新增投資標的</h2>
    <p class="hint">新標的先以零持倉建立，再到「交易」登錄買入。已存在的標的不會重複新增。</p>
    <label>代碼<input id="newAssetSymbol" placeholder="例如 NVDA" autocapitalize="characters"></label>
    <label>名稱<input id="newAssetName" placeholder="例如 NVIDIA"></label>
    <label>類型<select id="newAssetType"><option value="us">美股</option><option value="bond">債券</option><option value="tw">台股 ETF</option><option value="fund">基金</option><option value="crypto">加密貨幣</option><option value="metal">黃金</option><option value="collection">收藏</option></select></label>
    <label>計價幣別<select id="newAssetCurrency"><option value="USD">USD</option><option value="TWD">TWD</option></select></label>
    <button type="button" id="newAssetSubmit">確認新增標的</button>`;
  holdings.appendChild(panel);
  byId('newAssetType').addEventListener('change',()=>{
    byId('newAssetCurrency').value=['us','bond','metal','collection'].includes(byId('newAssetType').value)?'USD':'TWD';
  });
  byId('newAssetSubmit').addEventListener('click',()=>{
    const id=byId('newAssetSymbol').value.trim().toUpperCase().replace(/\s+/g,'');
    const name=byId('newAssetName').value.trim()||id;
    const type=byId('newAssetType').value,currency=byId('newAssetCurrency').value;
    if(!/^[A-Z0-9._-]{1,30}$/.test(id))return alert('請輸入有效代碼，例如 NVDA');
    if(state.assets.some(a=>String(a.id).toUpperCase()===id))return alert('此標的已存在，請直接新增交易');
    state.assets.push({id,name,type,currency,qty:0,cost:0,verified:true});
    save();render();void refreshSupplementalQuotes().then(r=>{if(r.attempted)render();});
    byId('newAssetSymbol').value='';byId('newAssetName').value='';
    alert(id+' 已建立。請前往「交易」輸入正式買入紀錄。');
  });
}

function addAsset(){const id=byId('asymbol').value.trim().toUpperCase();if(!id||state.assets.some(a=>a.id===id))return alert('代碼空白或已存在');state.assets.push({id,name:byId('aname').value.trim()||id,type:byId('atype').value,currency:byId('acurrency').value,qty:0,cost:0,verified:true});save();render();showAddAsset();void refreshSupplementalQuotes().then(r=>{if(r.attempted)render();});}
function uniqueTradeId(){let id=Date.now();while(state.trades.some(t=>t.created===id))id++;return id;}
function tradeFxFields(){
  const a=state.assets.find(x=>x.id===byId('tradeasset')?.value);
  const el=byId('tradeFxFields');if(!el)return;
  el.style.display=a?.currency==='USD'?'':'none';
  // Do not prefill a historical transaction with today's FX rate.
}
function installTradeLedger(){
  const section=byId('trade');if(!section)return;
  const submit=section.querySelector('button[onclick="addTrade()"]');
  if(submit&&!submit.dataset.boundSubmit){
    submit.removeAttribute('onclick');
    submit.addEventListener('click',addTrade);
    submit.dataset.boundSubmit='1';
  }
  if(submit&&!byId('tradeFxFields')){
    const fields=document.createElement('div');fields.id='tradeFxFields';
    fields.innerHTML='<label>成交當時 USD/TWD 匯率（選填）<input type="number" step="any" min="0" id="tradeFxAtEntry" placeholder="例如 32.84"></label><label>實際台幣扣款／入帳（選填，優先採用）<input type="number" step="any" min="0" id="tradeTwdTotal" placeholder="例如 24600"></label><p class="hint">若不知道實際扣款，可先填成交匯率；不填則月投入暫列待核對。勿把同一筆交易再記入其他投入調整。</p>';
    submit.parentNode.insertBefore(fields,submit);
    byId('tradeasset')?.addEventListener('change',tradeFxFields);
    tradeFxFields();
  }
  if(!byId('tradeLedgerPanel')){
    const panel=document.createElement('div');panel.className='card';panel.id='tradeLedgerPanel';
    panel.innerHTML='<h2>交易明細 · 編輯／刪除</h2><p class="hint">修改原交易，不會新增第二筆。美元買入缺少台幣扣款可直接在此補填。期初持倉請至「持倉」校正。</p><div id="tradeLedgerList"></div>';
    const firstCard=section.querySelector('.card');
    if(firstCard)section.insertBefore(panel,firstCard);else section.prepend(panel);
  }
}
function renderTradeLedger(){
  const el=byId('tradeLedgerList');if(!el)return;
  const rows=state.trades.map((trade,originalIndex)=>({trade,originalIndex})).sort((a,b)=>
    String(b.trade.date).localeCompare(String(a.trade.date))||(Number(b.trade.created)||0)-(Number(a.trade.created)||0));
  el.innerHTML=rows.length?rows.map(({trade:t,originalIndex:i})=>{
    const a=state.assets.find(x=>x.id===t.asset),curr=a?.currency||'TWD';
    const total=Number(t.qty)*Number(t.price)+(Number(t.fee)||0);
    const twd=Number(t.twdTotal)>0?money(Number(t.twdTotal)):(curr==='USD'&&Number(t.fxAtEntry)>0?money(total*Number(t.fxAtEntry)):'待核對');
    const missing=curr==='USD'&&t.side==='buy'&&!(Number(t.twdTotal)>0)&&!(Number(t.fxAtEntry)>0);
    return `<div class="item"><div class="between"><b>${safe(t.asset)} · ${t.side==='sell'?'賣出':'買入'}${t.estimated?' · 🟡 預估':''}</b><small>${safe(t.date||'日期未知')}</small></div>
      <p class="muted">${fmtQty(t.qty)} 單位 × ${money(Number(t.price),curr)} · 手續費 ${money(Number(t.fee)||0,curr)}</p>
      <small>交易總金額：${money(total,curr)}${t.costProvisional?'（暫估）':''}</small>
      ${curr==='USD'?`<small>台幣金額：${twd} · 成交匯率：${Number(t.fxAtEntry)>0?Number(t.fxAtEntry).toFixed(4):'待核對'}</small>`:''}
      ${missing?'<p class="hint" style="color:#ffd36a">⚠ 尚未計入月投入預算；請補成交當時匯率或實際台幣扣款。</p>':''}
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px"><button type="button" class="secondary" data-edit-trade="${i}">編輯</button><button type="button" class="secondary" data-delete-trade="${i}">刪除</button></div>
      <div id="trade-editor-${i}"></div></div>`;
  }).join(''):'<p class="hint">目前沒有交易明細；期初持倉仍會顯示在「持倉」。</p>';
  // Delegation works after every re-render, including iOS Safari / installed PWA.
  if(!el.dataset.actionsInstalled){
    el.addEventListener('click',event=>{
      const button=event.target.closest('button[data-edit-trade],button[data-delete-trade]');
      if(!button||!el.contains(button))return;
      const index=Number(button.dataset.editTrade??button.dataset.deleteTrade);
      if(!Number.isInteger(index)||index<0||index>=state.trades.length)return alert('找不到交易，請重新整理。');
      if(button.hasAttribute('data-edit-trade'))editTrade(state.trades[index],index);
      else deleteTradeRecord(state.trades[index]);
    });
    el.dataset.actionsInstalled='1';
  }
}
function deleteTradeRecord(t){
  if(!t)return;
  if(!confirm(`確定刪除 ${t.date} ${t.asset} 的這筆${t.side==='sell'?'賣出':'買入'}交易？\n數量：${fmtQty(t.qty)}，這會影響持倉、成本及月預算。`))return;
  if(!confirm('最後確認：刪除後無法直接復原。你已經備份資料，確定要刪除嗎？'))return;
  const i=state.trades.indexOf(t);if(i<0)return;
  state.trades.splice(i,1);save();render();
}
function editTrade(t,index){
  if(!t)return;
  const holder=byId('trade-editor-'+index);if(!holder)return;
  if(holder.innerHTML.trim()){holder.innerHTML='';return;}
  const a=state.assets.find(x=>x.id===t.asset),usd=a?.currency==='USD';
  const control=(name,label,value,kind='number')=>`<label style="display:block;margin:8px 0">${label}<input data-trade-field="${name}" type="${kind}" ${kind==='number'?'step="any" min="0"':''} value="${safe(value??'')}"></label>`;
  holder.innerHTML=`<div style="margin-top:12px;padding:12px;border:1px solid #49617c;border-radius:12px">
    <b>編輯 ${safe(t.asset)} 原交易</b>
    ${control('date','成交日期',t.date,'date')}<label>資金來源<select data-trade-field="incomeSource"><option value="salary" ${t.incomeSource!=='extra'?'selected':''}>固定／一般</option><option value="extra" ${t.incomeSource==='extra'?'selected':''}>額外收入</option></select></label>
    ${control('qty','成交數量',t.qty)}
    ${control('price','成交單價（'+(a?.currency||'TWD')+'）',t.price)}
    ${control('fee','手續費（'+(a?.currency||'TWD')+'）',t.fee||0)}
    ${usd?control('fxAtEntry','成交當時 USD/TWD 匯率（可留空）',t.fxAtEntry??'')+control('twdTotal','實際台幣扣款／入帳（可留空，優先計入預算）',t.twdTotal??''):''}
    <p class="hint">${usd?'只需填匯率或實際台幣金額其中一項；不要把同筆買入再記入「其他已投入」。':'此操作只修改原交易。'}</p>
    <div style="display:flex;gap:8px;flex-wrap:wrap"><button type="button" data-save-edit>儲存修改</button><button type="button" class="secondary" data-cancel-edit>取消</button></div></div>`;
  holder.querySelector('[data-cancel-edit]').addEventListener('click',()=>holder.innerHTML='');
  holder.querySelector('[data-save-edit]').addEventListener('click',()=>{
    const get=k=>holder.querySelector(`[data-trade-field="${k}"]`)?.value.trim()??'';
    const date=get('date'),qty=Number(get('qty')),price=Number(get('price')),fee=Number(get('fee'));
    if(!dateValid(date)||!(qty>0)||!(price>0)||!(fee>=0)||!Number.isFinite(fee))return alert('請填有效日期、正數數量及價格，手續費不可為負數。');
    const rateRaw=usd?get('fxAtEntry'):'',totalRaw=usd?get('twdTotal'):'';
    if(rateRaw&&!(Number(rateRaw)>0)||totalRaw&&!(Number(totalRaw)>0))return alert('匯率及台幣扣款必須大於零。');
    if(!confirm(`確定修改 ${t.asset} ${date} 的原交易？不會新增第二筆。`))return;
    const old={...t};Object.assign(t,{date,qty,price,fee,incomeSource:get("incomeSource")});
    if(usd){t.fxAtEntry=rateRaw?Number(rateRaw):null;t.twdTotal=totalRaw?Number(totalRaw):null;}
    if(t.estimated){t.estimated=false;t.confirmedAt=new Date().toISOString();}
    if(a){let q=Number(a.qty)||0;
      const trades=state.trades.filter(x=>x.asset===a.id).sort((x,y)=>String(x.date).localeCompare(String(y.date))||(x.created||0)-(y.created||0));
      for(const item of trades){q+=item.side==='buy'?Number(item.qty):-Number(item.qty);
        if(q< -1e-7){Object.assign(t,old);return alert('修改後會超額賣出，已取消。');}}
    }
    save();render();alert('已更新原交易及月投入計算。');
  });
}
// Legacy links: navigate to the single trade-management interface.
function editTradeFromHistory(created){
  const i=state.trades.findIndex(x=>Number(x.created)===Number(created));
  if(i<0)return alert('找不到交易');
  document.querySelector('[data-tab="trade"]')?.click();
  renderTradeLedger();editTrade(state.trades[i],i);
  byId('trade-editor-'+i)?.scrollIntoView({behavior:'smooth',block:'center'});
}
function deleteTradeFromHistory(created){
  const t=state.trades.find(x=>Number(x.created)===Number(created));
  if(t)deleteTradeRecord(t);
}
function addTrade(){
  const asset=byId('tradeasset').value,side=byId('tradeside').value,date=byId('tradedate').value;
  const qty=Number(byId('tradeqty').value),p=Number(byId('tradeprice').value),fee=Number(byId('tradefee').value||0);
  if(!dateValid(date)||!(qty>0)||!(p>0)||!Number.isFinite(fee)||fee<0)return alert('請填入完整有效的交易資料');
  const a=state.assets.find(x=>x.id===asset);if(!a)return alert('找不到投資標的');
  if(side==='sell'&&qty>position(a).q+1e-8)return alert('賣出數量超過持倉');
  const duplicate=state.trades.some(t=>t.asset===asset&&t.side===side&&t.date===date&&closeEnough(Number(t.qty),qty)&&closeEnough(Number(t.price),p));
  if(duplicate&&!confirm('已有相同標的、日期、數量與價格的紀錄，仍要新增嗎？'))return;
  const trade={asset,side,date,qty,price:p,fee,created:uniqueTradeId(),incomeSource:byId('tradeIncomeSource').value};
  if(a.currency==='USD'){
    const rateRaw=byId('tradeFxAtEntry')?.value.trim()||'',totalRaw=byId('tradeTwdTotal')?.value.trim()||'';
    if(rateRaw&&!(Number(rateRaw)>0)||totalRaw&&!(Number(totalRaw)>0))return alert('成交匯率與台幣金額必須大於零');
    if(rateRaw)trade.fxAtEntry=Number(rateRaw);
    if(totalRaw)trade.twdTotal=Number(totalRaw);
  }
  state.trades.push(trade);save();render();alert('交易已儲存');
}

function deleteTrade(created){if(!confirm('確定刪除這筆交易？'))return;state.trades=state.trades.filter(t=>t.created!==created);save();render();}
function saveManual(){const id=byId('manualasset').value,value=num(byId('manualprice').value),date=byId('manualdate').value;if(!(value>0)||!dateValid(date))return alert('請填價格與日期');state.manual[id]={value,date,source:'手動輸入'};save();render();if(id==='BTC'&&validBtcFeedQuote(feed.prices?.BTC))alert('手動價格已儲存為備援。BTC 目前仍優先使用 BitoPro 自動行情。');}
function clearManual(){delete state.manual[byId('manualasset').value];save();render();}
function saveFx(){const raw=byId('fx').value,next=raw===''?null:num(raw);if(next!==null&&!(next>0))return alert('匯率必須大於 0');state.fxOverride=next;save();render();}
function exportData(){const blob=new Blob([JSON.stringify({exported_at:new Date().toISOString(),...state,archivedSavings:savingsRead()},null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='wealth-v2-backup-'+new Date().toISOString().slice(0,10)+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
async function importData(e){const file=e.target.files?.[0];if(!file)return;try{const x=JSON.parse(await file.text());if(x.version!==2||!Array.isArray(x.assets)||!Array.isArray(x.trades))throw Error('非 V2 備份');if(!confirm('確定覆蓋目前 V2 資料？請先備份。'))return;state=x;if(Array.isArray(x.archivedSavings))localStorage.setItem(SAVINGS_KEY,JSON.stringify({version:1,entries:x.archivedSavings}));ensureSgov();if(!state.manual||typeof state.manual!=='object')state.manual={};if(!state.history||typeof state.history!=='object')state.history={};if(!Array.isArray(state.history.snapshots))state.history.snapshots=[];save();render();void refreshSupplementalQuotes().then(r=>{if(r.attempted)render();});}catch(err){alert('匯入失敗：'+err.message);}finally{e.target.value='';}}
function resetDemo(){if(!confirm('這會清除目前 V2 的持倉與交易，確定嗎？'))return;state={version:2,assets:[],trades:[],manual:{},fxOverride:null,history:{snapshots:[]}};save();render();}
async function loadDailyMarketArchive(){try{const r=await fetch('daily-history.json?t='+Date.now(),{cache:'no-store'});if(!r.ok)return;const j=await r.json();if(j?.schema!=='marlowe-market-observations-v1'||!Array.isArray(j.observations))return;dailyMarketArchive=j;renderCalendar();renderPeriodMetrics();renderAssetTrend();}catch(e){console.warn('daily-history unavailable:',e.message);}}
async function loadFeed(bust=false,forceQuotes=false,onSharedDone){
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),8000);
 try{
  const r=await fetch('market.json'+(bust?'?t='+Date.now():''),{cache:'no-store',signal:controller.signal});
  if(!r.ok)throw Error('伺服器回應 HTTP '+r.status);
  const j=await r.json();
  if(!j||!j.prices||typeof j.prices!=='object'||Array.isArray(j.prices))throw Error('行情格式不正確');
  feed=j;feedError=null;recordSnapshot();render();window.dispatchEvent(new Event('wealth:feed-loaded'));
 }catch(e){
  feedError=e.name==='AbortError'?'連線逾時':e.message;
  render();byId('feedstatus').textContent='行情讀取失敗';byId('feeddate').textContent=feedError;
 }finally{
  clearTimeout(timer);onSharedDone?.();
 }
 const extra=await refreshSupplementalQuotes(forceQuotes);if(extra.attempted)render();return extra;
}
function installEstimatedUI(){const select=byId('tradeasset');if(!select||byId('estimatePanel'))return;const section=select.closest('section')||select.parentElement.parentElement,panel=document.createElement('div');panel.id='estimatePanel';panel.className='item';panel.innerHTML=`<h3>🟡 預估入庫（台幣定期定額）</h3><p class="hint">已下單／扣款但尚未取得正式股數時使用。儲存後立即計入持倉與估值；股數為預估值。</p><label>總投入金額（TWD，含手續費）<input id="estimateTwd" type="number" min="0" step="0.01" value="24600" inputmode="decimal"></label><label>手續費率（%）<input id="estimateFeeRate" type="number" min="0" step="0.001" value="0.1" inputmode="decimal"></label><label>參考 USD/TWD 匯率<input id="estimateFx" type="number" min="0" step="any" placeholder="自動行情匯率，可自行修改" inputmode="decimal"></label><label>參考成交價（USD／股）<input id="estimatePrice" type="number" min="0" step="any" placeholder="自動帶入 VOO 行情，可自行修改" inputmode="decimal"></label><p id="estimatePreview" class="hint">等待參考價格與匯率…</p><button id="estimateSave" type="button">立即預估入庫</button><p class="hint">請勿再用上方「儲存交易」重複新增同一筆。</p>`;section.appendChild(panel);byId('estimateSave').addEventListener('click',addEstimatedTrade);for(const id of ['estimateTwd','estimateFeeRate','estimateFx','estimatePrice'])byId(id).addEventListener('input',updateEstimatePreview);select.addEventListener('change',updateEstimatePreview);byId('tradeside').addEventListener('change',updateEstimatePreview);}
function estimateInputs(){const a=state.assets.find(x=>x.id===byId('tradeasset')?.value),total=num(byId('estimateTwd')?.value),feeRate=num(byId('estimateFeeRate')?.value),rate=num(byId('estimateFx')?.value)||fx(),p=num(byId('estimatePrice')?.value)||num(a&&price(a)?.value),feeTwd=Math.round(total*feeRate/100*100)/100,principal=total-feeTwd;return {a,total,feeRate,rate,p,feeTwd,principal,qty:principal/rate/p,feeUsd:feeTwd/rate};}
function updateEstimatePreview(){const panel=byId('estimatePanel');if(!panel)return;const a=state.assets.find(x=>x.id===byId('tradeasset').value),enabled=!!a&&a.currency==='USD'&&byId('tradeside').value==='buy';panel.style.display=enabled?'':'none';if(!enabled)return;const rateEl=byId('estimateFx'),pEl=byId('estimatePrice');if(!rateEl.dataset.userEdited&&fx())rateEl.value=fx();const current=num(price(a)?.value);if(!pEl.dataset.userEdited&&current>0)pEl.value=current;const x=estimateInputs();byId('estimatePreview').textContent=x.total>0&&x.feeRate>=0&&x.principal>0&&x.rate>0&&x.p>0?`手續費 ${money(x.feeTwd)}｜買入本金 ${money(x.principal)}｜預估 ${fmtQty(x.qty)} 股｜匯率 ${x.rate}｜參考股價 ${money(x.p,'USD')}`:'請填入有效金額、參考匯率與美元股價後即可估算。';}
function addEstimatedTrade(){const x=estimateInputs(),date=byId('tradedate').value;if(!x.a||x.a.currency!=='USD'||!dateValid(date)||!(x.total>0)||!(x.feeRate>=0)||!(x.principal>0)||!(x.rate>0)||!(x.p>0)||!Number.isFinite(x.qty))return alert('請確認日期、台幣金額、費率、匯率與美元股價');if(!confirm(`將 ${money(x.total)} 記為「預估入庫」？\n預估 ${fmtQty(x.qty)} 股 ${x.a.id}。\n正式成交後可修正原交易。`))return;const duplicate=state.trades.some(t=>t.asset===x.a.id&&t.side==='buy'&&t.date===date&&t.estimated&&closeEnough(Number(t.twdTotal),x.total));if(duplicate)return alert('已有相同日期與金額的預估入庫，未新增重複交易。');state.trades.push({asset:x.a.id,side:'buy',date,qty:x.qty,price:x.p,fee:x.feeUsd,created:uniqueTradeId(),estimated:true,incomeSource:byId('tradeIncomeSource').value,twdTotal:x.total,twdFee:x.feeTwd,fxAtEntry:x.rate});save();render();alert('已預估入庫；請勿重複新增同一筆交易');}
function confirmEstimatedTrade(created){const t=state.trades.find(t=>t.created===created&&t.estimated);if(!t)return alert('找不到預估交易');const qRaw=prompt('輸入券商實際成交股數（股）：',String(t.qty));if(qRaw===null)return;const pRaw=prompt('輸入實際美元成交均價（USD／股）：',String(t.price));if(pRaw===null)return;const fRaw=prompt('輸入實際交易手續費（USD）：',String(t.fee));if(fRaw===null)return;const q=Number(qRaw),p=Number(pRaw),f=Number(fRaw);if(!qRaw.trim()||!pRaw.trim()||!fRaw.trim()||!(q>0)||!(p>0)||!Number.isFinite(f)||f<0)return alert('成交股數、價格、手續費必須為有效數值');if(!confirm('確認實際股數、成交價與手續費已核對？將直接修正原交易，不另新增。'))return;t.qty=q;t.price=p;t.fee=f;t.estimated=false;t.confirmedAt=new Date().toISOString();save();render();alert('已確認入庫，原交易已更新');}
function renderPendingSummary(){let el=byId('estimatedSummary');if(!el){const target=byId('total')?.closest('.card')||byId('total')?.parentElement;if(!target)return;el=document.createElement('div');el.id='estimatedSummary';el.className='item';target.appendChild(el);}const pending=state.trades.filter(t=>t.estimated);if(!pending.length){el.style.display='none';return;}el.style.display='';const total=pending.reduce((s,t)=>s+(num(t.twdTotal)||0),0);el.innerHTML=`<b>🟡 預估入庫 · ${pending.length} 筆</b><p>已記入持倉的預估投入：${money(total)}</p><small>此金額已反映於預估持倉，請勿與總資產再相加。實際成交股數、匯率及損益仍待券商確認。</small>`;}

const MONO_GOAL_KEY="mono_wealth_milestone_v1"; let monoGoal=300000; try { const saved=Number(localStorage.getItem(MONO_GOAL_KEY)); if(Number.isSafeInteger(saved)&&saved>=300000&&saved%100000===0)monoGoal=saved; } catch(e){} let monoHeroMode='assets';
function updateHeroAssetMode(){
 const invest=Number(window.monoTotalValue||0),mode=monoHeroMode;
 if(Number.isFinite(invest)&&invest>=monoGoal){monoGoal=Math.max(monoGoal,(Math.floor(invest/100000)+1)*100000);try{localStorage.setItem(MONO_GOAL_KEY,String(monoGoal));}catch(e){}}
 const goal=monoGoal;
 byId("valuationHero").dataset.mode=mode;
 byId("heroGoalAmount").textContent=money(goal);
 byId('total').textContent=money(invest);byId('heroBankNote').textContent='金融投資 '+money(window.monoInvestmentValue||0)+' · 銀行 '+(state.bankReserve?money(bankBalance()):'待確認');
 byId('heroViewTitle').textContent=mode==='trend'?'投資走勢 ↻':mode==='goal'?`${goal/10000} 萬計畫 ↻`:'個人總資產';
 byId('heroModeSwitch').hidden=mode==='trend';byId('heroTrendWrap').hidden=mode!=='trend';
 byId('heroSummary').hidden=mode!=='assets'||!byId('heroPeriodView').hidden;
 byId('heroSavingsSummary').hidden=mode!=='goal';byId('heroSavingsProgress').hidden=mode!=='goal';
 if(mode!=='assets')byId('heroPeriodView').hidden=true;
 byId('heroSavingsPercent').textContent=(invest/goal*100).toFixed(2)+'%';
 const ledger=budgetLedger(budgetMonth()), day=Number(twDate().slice(-2));
 byId('heroSavingsRemaining').textContent=ledger.unknown.length?'待核對':money((ledger.amount)/day);
 byId('heroSavingsProgressFill').style.width=Math.min(100,Math.max(0,invest/goal*100))+'%';
}
function installSavingsHeroSwitch(){const toggle=()=>{monoHeroMode=({assets:'trend',trend:'goal',goal:'assets'})[monoHeroMode];byId('heroPeriodView').hidden=true;updateHeroAssetMode();renderAssetTrend();};for(const el of [byId('heroModeSwitch'),byId('heroViewTitle')]){el.setAttribute('role','button');el.tabIndex=0;el.addEventListener('click',toggle);el.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();toggle();}});}}
function installAssetDetails(){const grid=byId('assetGrid');const open=e=>{const row=e.target.closest('[data-asset-detail]');if(!row)return;const a=state.assets.find(x=>x.id===row.dataset.assetDetail);if(!a)return;const z=valuation(a),cut=new Date(Date.now()-29*86400000).toISOString().slice(0,10),map=new Map();for(const o of dailyMarketArchive.observations||[]){const p=o.prices?.[a.id];if(validQuote(p)&&dateValid(p.date)&&p.date>=cut)map.set(p.date,Number(p.value));}if(validQuote(z.p)&&dateValid(z.p.date)&&z.p.date>=cut)map.set(z.p.date,Number(z.p.value));const points=[...map].sort((x,y)=>x[0].localeCompare(y[0])),values=points.map(x=>x[1]),lo=Math.min(...values),hi=Math.max(...values);const coords=points.map((x,i)=>`${8+i*304/Math.max(1,points.length-1)},${95-(x[1]-lo)/Math.max(hi-lo,1e-9)*85}`).join(' ');byId('assetDetailBody').innerHTML=`<h2>${safe(a.name)} · 30 日走勢</h2><p>${z.p?money(Number(z.p.value),a.currency):'待報價'} · ${safe(z.p?.date||'')}</p>${points.length>1?`<svg viewBox="0 0 320 105"><polyline points="${coords}" fill="none" stroke="#a5cafa" stroke-width="2.5"/></svg><small>${points[0][0]} ～ ${points.at(-1)[0]} · ${points.length} 筆有效報價</small>`:'<p>歷史報價不足，不補造曲線。</p>'}<p>持有 ${fmtQty(z.q)} · 成本 ${z.costTwd===null?'待確認':money(z.costTwd)}</p><p>損益 ${z.value===null||z.costTwd===null?'待確認':money(z.value-z.costTwd)}</p>`;byId('assetDetailDialog').showModal();};grid.addEventListener('click',open);grid.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){if(e.target.closest('[data-asset-detail]')){e.preventDefault();open(e);}}});}
// SAVINGS V27.1211.104500: separate ledger, never written to marlowe_wealth_v2.
const SAVINGS_KEY='mono_wealth_savings_v1';
function savingsRead(){
  try{const x=JSON.parse(localStorage.getItem(SAVINGS_KEY));return x&&Array.isArray(x.entries)?x.entries:[];}
  catch(e){console.warn('Savings ledger unreadable:',e);return [];}
}
function savingsBalance(entries=savingsRead()){
  return Math.round(entries.reduce((sum,x)=>sum+(x.kind==='deposit'?1:-1)*Number(x.amount||0),0)*100)/100;
}
function savingsMoney(n){return 'NT$'+Number(n||0).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2});}
function renderSavings(){
  const entries=savingsRead(),balance=savingsBalance(entries);
  updateHeroAssetMode();
  if(typeof renderAllocation==='function' && typeof state!=='undefined' && Array.isArray(state.assets)){
    const alloc={tw:0,us:0,bond:0,fund:0,crypto:0,cash:Math.max(0,balance)};
    for(const asset of state.assets){const z=valuation(asset);if(z.q>0&&z.value!==null&&Object.prototype.hasOwnProperty.call(alloc,asset.type))alloc[asset.type]+=z.value;}
    renderAllocation(alloc);
  }
  for(const id of ['savingstotal','savingsrowtotal','savingsBalance']){
    const node=document.getElementById(id);if(node)node.textContent=savingsMoney(balance);
  }
  const count=document.getElementById('savingsRecordCount');if(count)count.textContent=entries.length+' 筆';
  const list=document.getElementById('savingsHistory');
  if(list)list.innerHTML=entries.length?entries.slice().reverse().map(x=>`<div class="savings-entry"><div><b>${x.kind==='deposit'?'新增存款':'提領存款'}</b><small>${safe(x.date)}${x.note?' · '+safe(x.note):''}</small></div><div class="savings-entry-right"><strong style="color:${x.kind==='deposit'?'#ff747e':'#63c895'}">${x.kind==='deposit'?'+':'−'}${savingsMoney(x.amount)}</strong><button type="button" data-savings-delete="${safe(x.id)}">刪除</button></div></div>`).join(''):'<p class="hint">尚無存款紀錄，第一次存入後會顯示在這裡。</p>';
}
function installSavings(){
  const form=document.getElementById('savingsForm');if(!form)return;
  const date=document.getElementById('savingsDate');
  date.value=new Date(Date.now()+8*3600000).toISOString().slice(0,10);
  form.addEventListener('submit',e=>{
    e.preventDefault();const kind=document.getElementById('savingsAction').value;
    const raw=document.getElementById('savingsAmount').value;
    const amount=Number(raw),day=date.value,note=document.getElementById('savingsNote').value.trim();
    if(!raw||!Number.isFinite(amount)||amount<=0||Math.round(amount*100)!==amount*100)return alert('請輸入有效的新台幣金額（最多兩位小數）');
    if(!/^\d{4}-\d{2}-\d{2}$/.test(day)||Number.isNaN(Date.parse(day)))return alert('請填寫有效日期');
    const entries=savingsRead();if(kind==='withdraw'&&amount>savingsBalance(entries))return alert('提領金額不能超過目前存款');
    if(!confirm(`確認${kind==='deposit'?'新增':'提領'}存款 ${savingsMoney(amount)}？`))return;
    entries.push({id:String(Date.now())+'-'+Math.random().toString(36).slice(2,9),kind,amount,date:day,note});
    try{localStorage.setItem(SAVINGS_KEY,JSON.stringify({version:1,entries}));}
    catch(err){return alert('儲存失敗：'+err.message);}
    document.getElementById('savingsAmount').value='';document.getElementById('savingsNote').value='';renderSavings();
  });
  document.getElementById('savingsHistory')?.addEventListener('click',e=>{
    const btn=e.target.closest('[data-savings-delete]');if(!btn)return;
    const entries=savingsRead(),item=entries.find(x=>x.id===btn.dataset.savingsDelete);if(!item)return;
    if(!confirm(`確定刪除 ${item.date} 的${item.kind==='deposit'?'存款':'提領'} ${savingsMoney(item.amount)}？`))return;
    const next=entries.filter(x=>x.id!==item.id);
    if(savingsBalance(next)<-0.001)return alert('刪除後餘額將為負數，請先處理後續提領紀錄');
    try{localStorage.setItem(SAVINGS_KEY,JSON.stringify({version:1,entries:next}));renderSavings();}
    catch(err){alert('刪除失敗：'+err.message);}
  });
  renderSavings();
}


function bankBalance(){return Number(state.bankReserve?.balance)||0;}
function bankMonthly(month){return (state.bankReserve?.contributions||[]).filter(x=>x.date.startsWith(month)&&x.source==='salary').reduce((n,x)=>n+x.amount,0);}
function renderBank(){const b=state.bankReserve;byId('banktotal').textContent=b?money(bankBalance()):'待確認';byId('bankcount').textContent=b?'(1)':'(0)';byId('bankpnl').textContent='—';byId('bankdetails').innerHTML=`<div class="item"><b>元大銀行 · 台幣儲備</b><p>${b?money(bankBalance())+' · '+safe(b.date):'尚未確認餘額'}</p><button type="button" onclick="document.querySelector('[data-tab=allocate]').click()">管理銀行儲備</button></div>`;}
const PLAN_RULES={salary:[['VOO／00646',30],['QQQM',13],['009816',12],['GLDM',5],['SGOV',30],['元大銀行',10]],extra:[['VOO／00646',35],['QQQM',15],['009816',15],['GLDM',5],['SGOV',20],['自由消費',10]]};
function planRows(amount,type){const cents=Math.round(amount*100);let used=0;return PLAN_RULES[type].map(([name,pct],i)=>{const n=i===5?cents-used:Math.floor(cents*pct/100);used+=n;return {name,pct,amount:n/100};});}
function renderPlanPreview(){const planDate=byId('incomeDate').value,hold=usesDefenseFirst2027(planDate);byId('incomeSave').disabled=hold;if(hold){byId('incomePreview').textContent=DEFENSE_FIRST_2027_PLAN_HOLD;return;}const amount=Number(byId('incomeAmount').value),type=byId('incomeType').value;if(!Number.isFinite(amount)||amount<=0){byId('incomePreview').textContent='請輸入可分配淨收入';return;}byId('incomePreview').innerHTML=planRows(amount,type).map(r=>`<div class="between item"><span>${r.name} · ${r.pct}%</span><b>${money(r.amount)}</b></div>`).join('');}
function renderIncomeHistory(){const el=byId('incomeHistory');if(!el)return;const month=budgetMonth(),plans=state.incomePlans||[];el.innerHTML=`<p class="hint">本月固定計畫 ${money(plans.filter(x=>x.type==='salary'&&x.date.startsWith(month)).reduce((n,x)=>n+x.amount,0))}｜額外計畫 ${money(plans.filter(x=>x.type==='extra'&&x.date.startsWith(month)).reduce((n,x)=>n+x.amount,0))}</p>`+plans.slice().reverse().map(x=>`<details class="item"><summary>${safe(x.date)} · ${x.type==='salary'?'631':'721'} · ${money(x.amount)} · ${safe(x.note)}</summary>${planRows(x.amount,x.type).map((r,i)=>`<label><input type="checkbox" style="width:auto" data-plan="${safe(x.id)}" data-line="${i}" ${x.done?.[i]?'checked':''}> ${r.name} ${money(r.amount)}</label>`).join('')}<small>手動執行核對，不新增交易或存款。</small><button type="button" data-plan-delete="${safe(x.id)}">刪除計畫</button></details>`).join('');const bank=byId('bankCurrent');if(bank)bank.textContent=state.bankReserve?money(bankBalance())+' · '+state.bankReserve.date:'尚未確認';}

const DEFENSE_FIRST_2027=Object.freeze({start:'2027-01-01',end:'2027-12-31',confirmed:'2026-12-11'});
function usesDefenseFirst2027(day){return day>=DEFENSE_FIRST_2027.start&&day<=DEFENSE_FIRST_2027.end;}
function defenseFirst2027Markup(day){
 const p=DEFENSE_FIRST_2027,status=day<p.start?'尚未生效':day>p.end?'已結束':'執行中';
 const bar=(left,right)=>'<div class="strategy-bar"><span style="width:80%;background:'+left+'"></span><span style="width:20%;background:'+right+'"></span></div>';
 return '<small>2027 DEFENSE FIRST｜雙82制度</small>'
  +'<p class="hint">'+status+'｜適用期間 '+p.start.replaceAll('-','/')+'－'+p.end.replaceAll('-','/')+'｜比例確認 '+p.confirmed.replaceAll('-','/')+'</p>'
  +'<small>基本防守資金｜激進型防守債券 80%・黃金 20%</small>'+bar('#85b6f8','#d4af37')
  +'<small>超額資金｜攻擊型資產 80%・穩健型防守資產 20%</small>'+bar('#bd6655','#86d7c0')
  +'<p class="hint">每月先完成基本防守任務；完成前不分配超額進攻預算，完成後才分配剩餘可投資資金。每月基本防守金額待確認。</p>'
  +'<p class="hint">激進型防守與穩健型防守每月動態評選，不固定標的。以上比例只適用新增資金，不是整體持倉的固定攻防比例。</p>';
}
const DEFENSE_FIRST_2027_PLAN_HOLD='2027 雙82制度：每月基本防守金額待確認，暫不計算配置金額或分配超額進攻預算。';
// Approved one-month decision; read-only plan, never auto-books a trade.
function decemberDecision(){return {version:'2026-12-10-01',month:'2026-12',start:'2026-12-10',budget:10000,estimate:10366,lines:[{id:'PAAA',qty:3,unit:1822,color:'#529c92'},{id:'SGOV',qty:1,unit:3531,color:'#85b6f8'},{id:'IAUM',qty:1,unit:1369,color:'#d4af37'}]};}
function decemberProgress(plan,trades){return plan.lines.map(line=>{const matches=trades.filter(t=>t.asset===line.id&&t.side==='buy'&&!t.estimated&&dateValid(t.date)&&t.date>=plan.start&&t.date<=plan.month+'-31'&&Number.isFinite(Number(t.qty))&&Number(t.qty)>0);const bought=matches.reduce((n,t)=>n+Number(t.qty),0);return {...line,bought,done:Math.min(line.qty,bought)};});}
function renderDecemberDecision(){
 const plan=decemberDecision(),today=twDate(),goal=byId('strategyTarget'),panel=byId('decemberDecisionPanel');if(!goal||!panel)return;
 goal.innerHTML=defenseFirst2027Markup(today);
 const general='<small>631 新增資金目標｜股票55%・黃金5%・債券30%・銀行10%</small><div class="strategy-bar"><span style="width:55%;background:#bd6655"></span><span style="width:5%;background:#d4af37"></span><span style="width:30%;background:#85b6f8"></span><span style="width:10%;background:#86d7c0"></span></div>';
 const decemberTarget=`<small>2026 年 12 月限定｜年終激進防守・已批准配置</small><div class="strategy-bar">${plan.lines.map(l=>`<span style="width:${l.qty*l.unit/plan.estimate*100}%;background:${l.color}"></span>`).join('')}</div><small>${plan.lines.map(l=>`${l.id} ${(l.qty*l.unit/plan.estimate*100).toFixed(2)}%`).join('・')}</small><p class="hint">債券 86.79%・黃金 13.21%・股票 0%｜整股例外；原研究目標 70/25/5。631／721 一般制度保留。</p>`;
 panel.hidden=false;const archiveOpen=panel.querySelector('details')?.open===true;
 const rows=decemberProgress(plan,state.trades),done=rows.reduce((n,l)=>n+l.done,0),target=rows.reduce((n,l)=>n+l.qty,0);
 const status=done>=target?'股數已達標・仍須核對交割':done>0?'部分成交・核對交割':'配置已批准・資金待核對';
 panel.innerHTML=`<details${archiveOpen?' open':''}><summary>2026 歷史策略｜12 月年終防守、631／721</summary>${decemberTarget}${general}<div class="between"><small>2026-12 · 年終買進計畫</small><small>${status}</small></div><div class="budget-amount">${money(plan.estimate)}</div><div class="budget-sub">原計畫 ${money(plan.budget)}｜核准預估增加 ${money(plan.estimate-plan.budget)}</div>${rows.map(l=>`<div class="item"><div class="between"><b style="color:${l.color}">${l.id} · ${l.qty} 股</b><b>${money(l.qty*l.unit)}</b></div><small>券商參考 ${money(l.unit)}／股｜已登錄買入 ${fmtQty(l.bought)} 股</small></div>`).join('')}<div class="between"><small>成交股數進度</small><small>${fmtQty(done)} / ${target} 股</small></div><div class="budget-track"><div style="height:100%;width:${done/target*100}%;background:#85b6f8"></div></div><p class="hint">決策版本 ${plan.version}｜12/10–12/31 同標的正式買入紀錄推算；不計既有持倉或預估入庫。計畫不計入資產或已投入；實際成交由交易簿計入一次。金額為券商估價，費用及扣款待核對。下單前確認薪資入帳、必要支出、預備金及交割安全。</p></details>`;
}
const STRATEGY_REFERENCE_DEFENSE=40; // Display-only reference, not an approved allocation rule.
const STRATEGY_UI_COLLAPSED_KEY='mono_wealth_strategy_collapsed_v1';
function attackDefenseDisplay(t){
 const total=CATEGORY_ORDER.reduce((n,k)=>n+(t[k]||0),0);
 const def=(t.bond||0)+(t.bank||0)+(t.metal||0);
 if(!(total>0))return null;
 const defense=def/total*100;
 return {attack:100-defense,defense};
}
function strategyRatioMarkup(label,ratio,digits){
 const amounts=ratio?'攻擊 '+ratio.attack.toFixed(digits)+'%、防守 '+ratio.defense.toFixed(digits)+'%':'尚無估值';
 const values=ratio?'<span class="strategy-attack">攻擊 '+ratio.attack.toFixed(digits)+'%</span><span class="strategy-defense">防守 '+ratio.defense.toFixed(digits)+'%</span>':'<span>尚無估值</span>';
 const size=Math.min(100,Math.max(0,ratio?.defense??0));
 const bars=ratio?'<span style="width:'+(100-size)+'%;background:#bd6655"></span><span style="width:'+size+'%;background:#85b6f8"></span>':'';
 return '<div class="strategy-ratio" role="group" aria-label="'+label+'：'+amounts+'"><div class="strategy-ratio-label" aria-hidden="true"><span>'+label+'</span><span class="strategy-ratio-value">'+values+'</span></div><div class="strategy-bar" aria-hidden="true">'+bars+'</div></div>';
}
function renderStrategy(t){
 const current=attackDefenseDisplay(t),ref={attack:100-STRATEGY_REFERENCE_DEFENSE,defense:STRATEGY_REFERENCE_DEFENSE};
 byId('strategyActual').innerHTML=strategyRatioMarkup('目前比例',current,2);
 const reference=strategyRatioMarkup('健康比例（暫定）',ref,0);
 byId('strategyHealthy').innerHTML=reference;
 byId('strategyHealthyDetails').innerHTML=reference;
 const gap=current?current.defense-ref.defense:null;
 const diff=(gap===null?null:Math.abs(gap).toFixed(2));
 byId('strategyGap').textContent=gap===null?'差距：尚無估值，無法比較。':Number(diff)===0?'較暫定比例：相差 0.00 個百分點。':'較暫定比例：攻擊'+(gap<0?'高':'低')+' '+diff+'、防守'+(gap<0?'低':'高')+' '+diff+' 個百分點。';
}
function installStrategyCard(){
 const card=byId('strategyOverview'),collapse=byId('strategyCollapse'),flip=byId('strategyFlip'),body=byId('strategyBody'),face=byId('strategyFace');
 if(!card||!collapse||!flip||!body||!face)return;
 let collapsed=false,back=false,flipping=false;
 try{collapsed=localStorage.getItem(STRATEGY_UI_COLLAPSED_KEY)==='1';}catch{}
 function showCollapse(){
  card.classList.toggle('is-collapsed',collapsed);
  collapse.setAttribute('aria-expanded',String(!collapsed));
  collapse.setAttribute('aria-label',collapsed?'展開攻防配置':'收合攻防配置');
  body.setAttribute('aria-hidden',String(collapsed));body.inert=collapsed;
 }
 function showFace(){
  byId('strategyFront').hidden=back;byId('strategyBack').hidden=!back;
  byId('strategyTitleFace').textContent=back?'DETAILS':'STRATEGY';
  flip.setAttribute('aria-label',back?'攻防配置 DETAILS，顯示目前比例':'攻防配置 STRATEGY，顯示詳情');
 }
 collapse.addEventListener('click',()=>{
  collapsed=!collapsed;showCollapse();
  try{localStorage.setItem(STRATEGY_UI_COLLAPSED_KEY,collapsed?'1':'0');}catch{}
 });
 flip.addEventListener('click',async()=>{
  if(flipping)return;
  if(collapsed||typeof face.animate!=='function'||window.matchMedia?.('(prefers-reduced-motion: reduce)').matches){back=!back;showFace();return;}
  flipping=true;
  try{
   const outgoing=face.animate([{transform:'rotateY(0deg)'},{transform:'rotateY(-90deg)'}],{duration:135,easing:'ease-in',fill:'forwards'});
   await outgoing.finished.catch(()=>{});
   back=!back;showFace();outgoing.cancel();
   const incoming=face.animate([{transform:'rotateY(90deg)'},{transform:'rotateY(0deg)'}],{duration:165,easing:'ease-out'});
   await incoming.finished.catch(()=>{});
  }finally{flipping=false;}
 });
 showCollapse();showFace();
}
function installAllocation(){byId('incomeDate').value=twDate();byId('bankDate').value=twDate();for(const id of ['incomeType','incomeAmount','incomeDate'])byId(id).addEventListener('input',renderPlanPreview);renderPlanPreview();byId('incomeSave').onclick=()=>{const amount=Number(byId('incomeAmount').value),date=byId('incomeDate').value,type=byId('incomeType').value,note=byId('incomeNote').value.trim();if(usesDefenseFirst2027(date))return alert(DEFENSE_FIRST_2027_PLAN_HOLD);if(!Number.isFinite(amount)||amount<=0||!dateValid(date))return alert('請確認金額及日期');if(!confirm('儲存分配計畫？不會新增交易或存款。'))return;state.incomePlans.push({id:String(Date.now()),amount:Math.round(amount*100)/100,date,type,note,done:[]});save();render();};byId('incomeHistory').addEventListener('change',e=>{const x=state.incomePlans.find(x=>x.id===e.target.dataset.plan);if(x){x.done??=[];x.done[Number(e.target.dataset.line)]=e.target.checked;save();}});byId('incomeHistory').addEventListener('click',e=>{const id=e.target.dataset.planDelete;if(id&&confirm('刪除此分配計畫？不影響交易。')){state.incomePlans=state.incomePlans.filter(x=>x.id!==id);save();render();}});byId('bankSave').onclick=()=>{const raw=byId('bankAmount').value,amount=Number(raw),date=byId('bankDate').value,contribution=Number(byId('bankContribution').value||0);if(!raw.trim()||!Number.isFinite(amount)||amount<0||!dateValid(date)||!Number.isFinite(contribution)||contribution<0||contribution>amount)return alert('請核對餘額、日期及新增儲備');if(!confirm('確認實際銀行餘額？請勿重複登記同一筆固定收入儲備。'))return;const entries=state.bankReserve?.contributions||[];if(contribution&&entries.some(x=>x.date===date&&x.amount===contribution))return alert('已有相同日期及金額的儲備紀錄');if(contribution)entries.push({date,amount:contribution,source:'salary'});state.bankReserve={balance:amount,date,contributions:entries};byId('bankContribution').value='';save();render();};}

document.querySelectorAll('[data-tab]').forEach(b=>b.addEventListener('click',()=>{document.querySelectorAll('main>section').forEach(s=>s.classList.toggle('hidden',s.id!==b.dataset.tab));document.querySelectorAll('[data-tab]').forEach(x=>x.classList.toggle('active',x===b));window.scrollTo(0,0);}));
byId('tradedate').value=today();byId('manualdate').value=today();
try{updateBuildVersion();installReliableAddAsset();installTradeLedger();installEthSetup();installOverviewRefresh();installAssetTrend();installEstimatedUI();installSavingsHeroSwitch();installAssetDetails();for(const id of ['estimateFx','estimatePrice'])byId(id)?.addEventListener('input',e=>{e.target.dataset.userEdited='1';});installAssetCardInteractions();installAllocation();installStrategyCard();const sortEl=byId('portfolioSort');sortEl.value=state.portfolioSort||'default';if(!sortEl.value)sortEl.value='default';sortEl.addEventListener('change',()=>{state.portfolioSort=sortEl.value;save();renderCategoryDetails({});});installCompactPortfolioSort();installCalendar();installHistoryFilters();render();loadHistoricalArchive();loadCalendarBackup();loadDailyMarketArchive();loadFeed();}catch(e){byId('feedstatus').textContent='程式錯誤：'+e.message;alert('WEALTH 啟動失敗：'+e.message);}

/* MARKET RISK toggle: tapping active Overview enters risk mode. */
(function(){const btn=document.querySelector('[data-tab="overview"]');if(!btn)return;let risk=false;const setRisk=on=>{risk=on;document.body.classList.toggle('risk-mode',on);document.querySelectorAll('main>section').forEach(s=>s.classList.toggle('hidden',s.id!==(on?'market-risk':'overview')));if(on&&window.loadMarketRisk)window.loadMarketRisk();window.scrollTo(0,0);};btn.addEventListener('click',function(e){if(risk){e.stopImmediatePropagation();setRisk(false);return;}if(btn.classList.contains('active')&&!document.getElementById('overview').classList.contains('hidden')){e.stopImmediatePropagation();setRisk(true);}},true);document.querySelectorAll('[data-tab]:not([data-tab="overview"])').forEach(b=>b.addEventListener('click',()=>{risk=false;document.body.classList.remove('risk-mode')},true));})();

// Foreground polling; server schedule operates independently.
let lastPoll=Date.now();async function pollMarket(){if(Date.now()-lastPoll<55000)return;lastPoll=Date.now();await loadFeed(true);await loadDailyMarketArchive();}setInterval(pollMarket,60000);document.addEventListener('visibilitychange',()=>{if(!document.hidden)pollMarket();});

// Market lights: calendar-based, overnight remains opt-in until verified.
function marketClock(zone,now){const p=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',weekday:'short',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(now).map(x=>[x.type,x.value]));return {date:`${p.year}-${p.month}-${p.day}`,day:p.weekday,m:Number(p.hour)*60+Number(p.minute)};}
function marketOpen(kind,now=new Date()){
 if(kind==='crypto')return true;
 const c=marketClock(kind==='tw'?'Asia/Taipei':'America/New_York',now),cal={...(window.MONO_CALENDAR?.[kind]||{}),...(feed.market_calendar?.[kind]||{})};
 const session=(date,day)=>Object.prototype.hasOwnProperty.call(cal,date)?cal[date]:['Sat','Sun'].includes(day)?null:undefined;
 const close=session(c.date,c.day);
 if(kind==='tw'){if(c.m<540||c.m>=810||close===null)return false;return close===undefined?null:c.m<close;}
 const enabled=now.getTime()>=Date.parse('2026-12-07T02:00:00Z');
 if(enabled&&c.m>=1260){const next=new Date(c.date+'T00:00:00Z');next.setUTCDate(next.getUTCDate()+1);const n=session(next.toISOString().slice(0,10),['Sun','Mon','Tue','Wed','Thu','Fri','Sat'][next.getUTCDay()]);return n===undefined?null:n!==null;}
 if(close===null)return false;
 if(c.m>=1200||(!enabled&&c.m<240))return false;
 if(close===undefined)return null;
 return c.m<(close===780?1020:1200);
}
function updateMarketLights(){for(const type of ['tw','us','bond','metal','crypto','collection']){const dot=document.querySelector(`[data-asset-type="${type}"] .market-light`);if(!dot)continue;const rows=categoryRows(type);const kinds=type==='crypto'?['crypto']:type==='tw'?['tw']:type==='us'?['us']:[...new Set(rows.map(z=>z.asset.currency==='TWD'?'tw':'us'))];const values=kinds.map(k=>marketOpen(k));const value=values.length&&values.every(v=>v===true)?true:values.length&&values.every(v=>v===false)?false:null;dot.hidden=!rows.length;dot.style.background=value===null?'#94a3b8':value?'#22c55e':'#ef4444';dot.title=value===null?'交易日曆缺少當日資料或分類包含不同市場':value?'交易所時段（不代表券商或個別標的可交易）':'休市';}}
setInterval(updateMarketLights,15000);

// Dividend records are informational only; never modify positions, cash or trades.
const DIV_CATALOG={'00713':'元大台灣高息低波','009816':'凱基台灣TOP50','00646':'元大S&P500','VOO':'Vanguard S&P500','SGOV':'核心防守','PAAA':'AAA CLO 每月配息','VRIG':'高息防守候選','FLRN':'高息防守候選','SPSB':'短期公司債候選','IGLD':'黃金收益候選','NVDA':'輝達','KO':'可口可樂','AAPL':'蘋果','TSLA':'特斯拉','DIS':'迪士尼','SPCX':'標的身分待核實','MCD':'麥當勞','2330':'台積電','NKE':'Nike','LOGI':'羅技'};
let divMode='upcoming';
function divRecords(){return Array.isArray(state.dividendReceipts)?state.dividendReceipts:[];}
function renderDividends(){
 const records=divRecords(), sum=records.reduce((n,r)=>n+Number(r.netTwd||0),0), held=state.assets.find(a=>a.id==='00713'), eligible=held&&Math.abs(position(held).q-128)<1e-8, event={id:'00713:2026-12-21',asset:'00713',ex:'2026-12-21',amount:160};
 const pending=!records.some(r=>r.id===event.id)&&eligible;
 byId('dividendSummary').innerHTML=`<p>累計已確認入帳（TWD）</p><h2>${money(sum)}</h2><p>已知待確認配息 ${pending?money(event.amount):'—'}</p><small>不含未公告或未核對事件；不自動計入資產。</small>`;
 const body=byId('dividendBody');
 if(divMode==='upcoming'){body.innerHTML=(pending?`<div class="item"><b>00713 元大台灣高息低波</b><p>預計 ${money(event.amount)} · 券商截圖試算</p><p>除息日 ${event.ex}｜發放日 待公告核對</p><small>每股金額及除息資格待核對；未入帳。</small></div>`:'<p>目前無已核對的待領事件。</p>')+'<p class="hint">其他標的未來公告尚未接通，請以券商或發行商為準。</p>';}
 else if(divMode==='received'){body.innerHTML=records.map(r=>`<div class="item"><b>${safe(r.asset)} · ${safe(r.date)}</b><p>${money(r.netTwd)} 實際入帳</p></div>`).join('')||'<p>尚無已確認入帳紀錄</p>';body.insertAdjacentHTML('beforeend',`<div class="item"><label>標的<select id="divAsset">${Object.keys(DIV_CATALOG).map(k=>`<option>${safe(k)}</option>`).join('')}</select></label><label>除息日期<input id="divEx" type="date"></label><label>實際入帳日期<input id="divPaid" type="date"></label><label>實際到手台幣（已扣稅費）<input id="divNet" type="number" min="0" step="0.01"></label><button id="divSave">確認入帳</button><small>僅記錄股利；銀行餘額另行核對。</small></div>`);byId('divSave').onclick=()=>{const asset=byId('divAsset').value,ex=byId('divEx').value,date=byId('divPaid').value,netTwd=Number(byId('divNet').value),id=asset+':'+ex;if(!dateValid(ex)||!dateValid(date)||date<ex||date>today()||!(netTwd>0)||!Number.isFinite(netTwd))return alert('請確認日期與實際金額');if(records.some(r=>r.id===id))return alert('此配息已登記');state.dividendReceipts=[...records,{id,asset,ex,date,netTwd}];save();renderDividends();};}
 else {body.innerHTML=Object.entries(DIV_CATALOG).map(([id,name])=>{const a=state.assets.find(x=>x.id===id),q=a?position(a).q:0,d=feed.etf_income?.[id],history=d?.history||[];return `<details class="item"><summary>${safe(id)} ${safe(name)} · ${q>0?'持有':'觀察'} · ${d?'有歷史配息':id==='TSLA'?'一般無配息':'待核對'}</summary><p>最近每股配息：${d?money(d.last_distribution,id==='2330'||/^00/.test(id)?'TWD':'USD'):'待取得'}</p><p>最近除息日：${safe(d?.date||'待取得')}｜下次發放日：待公告</p>${history.slice().reverse().map(h=>`<p>${safe(h.ex_date)} · ${safe(h.amount)}</p>`).join('')}<small>歷史資料來源 Yahoo Finance；非未來配息公告。</small></details>`;}).join('');}
}
byId('dividendOpen').onclick=()=>{document.querySelectorAll('main>section').forEach(s=>s.classList.toggle('hidden',s.id!=='dividends'));renderDividends();window.scrollTo(0,0);};
byId('dividendBack').onclick=()=>document.querySelector('[data-tab="overview"]').click();
document.querySelectorAll('[data-div-mode]').forEach(b=>b.onclick=()=>{divMode=b.dataset.divMode;renderDividends();});
window.addEventListener('wealth:feed-loaded',()=>{if(!byId('dividends').classList.contains('hidden'))renderDividends();});
