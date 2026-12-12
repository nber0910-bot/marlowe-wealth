/* Reads one public news file without sending identifiers or changing portfolio state. */
(()=>{
'use strict';
const entry=document.getElementById('newsOpen'), dialog=document.getElementById('portfolio-news');
if(!entry||!dialog)return;
const filter=document.getElementById('portfolioNewsFilter'), status=document.getElementById('portfolioNewsStatus'), list=document.getElementById('portfolioNewsItems'), refresh=document.getElementById('portfolioNewsRefresh');
const remote='https://raw.githubusercontent.com/nber0910-bot/marlowe-wealth/main/public-news.json';
const allowHosts=new Set(['mops.twse.com.tw','www.federalreserve.gov','www.sec.gov','www.cftc.gov']);
const scopes=[
 {tag:'台灣市場',types:['tw','fund'],words:/台股|臺股|台灣加權|臺灣加權|台灣央行|臺灣央行|台灣證券交易所|臺灣證券交易所/i},
 {tag:'美國市場',types:['us','fund','collection'],words:/S&P\s*500|Nasdaq(?:\s*100)?|美股|美國公債殖利率|federal open market committee|FOMC|federal funds rate/i},
 {tag:'利率／債券',types:['bond'],words:/利率決策|美債|公債殖利率|federal open market committee|FOMC|federal funds rate|Treasury yields|Treasury bond/i},
 {tag:'黃金市場',types:['gold','metal'],words:/金價|黃金|gold prices|gold futures|gold bullion/i},
 {tag:'加密市場',types:['crypto'],words:/比特幣|以太幣|加密資產|加密貨幣|\b(?:bitcoin|ethereum|crypto(?:currency|currencies)?|digital assets)\b/i}
];
const fmt=new Intl.DateTimeFormat('zh-TW',{timeZone:'Asia/Taipei',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
let feed=null, stamp=0, req=null, oldScroll=0;
const isOpen=()=>!dialog.classList.contains('hidden');
const node=(tag,txt,cls)=>{const n=document.createElement(tag);if(txt!==undefined)n.textContent=txt;if(cls)n.className=cls;return n;};
const symbol=(s)=>String(s??'').toUpperCase().replace(/\.(TW|TWO)$/,'').replace(/\./g,'-');
const validDate=s=>typeof s==='string'&&Number.isFinite(Date.parse(s));
const ageMs=14*86400000;
function ago(date){
 const n=Math.max(0,Math.floor((Date.now()-Date.parse(date))/60000));
 return n<1?'剛剛':n<60?n+' 分鐘前':n<1440?Math.floor(n/60)+' 小時前':fmt.format(new Date(date));
}
function assets(){
 if(typeof state==='undefined'||!Array.isArray(state.assets))return [];
 return state.assets.filter(a=>a.type!=='bank'&&position(a).q>0).map(a=>({id:String(a.id),symbol:symbol(a.id),name:String(a.name||a.id),type:a.type}));
}
function directMatch(article,a){
 if(Array.isArray(article.symbols)&&article.symbols.some(code=>symbol(code)===a.symbol))return true;
 if(allowHosts.has(new URL(article.url).hostname)&&a.name.length>=4&&a.name!==a.id){
  const n=a.name.normalize('NFKC').toLowerCase().replace(/[\s-]/g,'');
  const headline=article.title.normalize('NFKC').toLowerCase().replace(/[\s-]/g,'');
  if(n.length>=4&&headline.includes(n))return true;
 }
 if(/^(?:\d{4,6}[A-Z]?|[A-Z][A-Z0-9-]{2,10})$/.test(a.symbol)&&(/^[0-9]/.test(a.symbol)||a.symbol!=='ETH')){
  const escaped=a.symbol.replace(/[-]/g,'\\-');
  if(new RegExp('(?:^|[^A-Za-z0-9])'+escaped+'(?=$|[^A-Za-z0-9])').test(article.title))return true;
 }
 return a.symbol==='BTC'&&/\bbitcoin\b|比特幣/i.test(article.title)||a.symbol==='ETH'&&/\bethereum\b|以太幣/i.test(article.title);
}
function topicMatch(article,a){return scopes.find(x=>x.types.includes(a.type)&&x.words.test(article.title))?.tag||null;}
const majorEvent=/停止買賣|暫停交易|終止上市|下市|清算|法院裁定重整|聲請破產|重大違約|財報重編|重大資安事件|\b(?:bankruptcy petition|files for bankruptcy|notice of delisting|trading (?:halt|suspension)|credit default|restates financial statements)\b/i;
const policyEvent=/利率決策|聯準會宣布(?:升息|降息)|央行宣布(?:升息|降息)|federal funds rate|fomc (?:issues (?:a )?)?statement|monetary policy decision/i;
const severeFormItems=new Set(['1.03','1.05','2.04','3.01','4.02']);
const newsLights={red:'重度相關・嚴重',yellow:'有關聯・留意',green:'普通消息'};
function lightFor(a,direct){
 const filing=a.source==='美國 SEC｜公司重大事件申報'&&Array.isArray(a.event_items)&&a.event_items.some(x=>severeFormItems.has(x));
 const major=majorEvent.test(a.title)&&!/(解除|恢復|取消|澄清|否認|was lifted|resumption|denies)/i.test(a.title);
 return direct.length&&(major||filing)?'red':direct.length||policyEvent.test(a.title)?'yellow':'green';
}
function clean(value){
 if(value?.schema!=='mono-public-news-v1'||!Array.isArray(value.items)||!validDate(value.updated_at))throw Error('新聞資料格式不正確。');
 const now=Date.now(), seen=new Set();
 const items=value.items.slice(0,3200).filter(x=>{
  if(typeof x?.title!=='string'||!x.title.trim()||typeof x.source!=='string'||!validDate(x.date))return false;
  const t=Date.parse(x.date);if(t>now+300000||now-t>ageMs)return false;
  try{const u=new URL(x.url);if(u.protocol!=='https:'||u.username||u.password||!allowHosts.has(u.hostname))return false;}catch{return false;}
  const k=x.title.normalize('NFKC').toLowerCase().replace(/[\s\p{P}]/gu,'');if(seen.has(k))return false;seen.add(k);return true;
 });
 return {...value,items};
}
function refreshFilters(){
 const old=filter.value;
 filter.replaceChildren(node('option','全部持倉'));filter.options[0].value='all';
 for(const a of assets()){const o=node('option',a.name);o.value='asset:'+a.id;filter.append(o);}
 if([...filter.options].some(o=>o.value===old))filter.value=old;
}
function render(){
 if(!feed)return;
 const aa=assets().filter(a=>filter.value==='all'||filter.value==='asset:'+a.id), hits=[];
 for(const article of feed.items){
  const direct=aa.filter(a=>directMatch(article,a)).map(a=>a.name);
  const related=direct.length?[]:[...new Set(aa.map(a=>topicMatch(article,a)).filter(Boolean))];
  if(direct.length||related.length)hits.push({article,direct,related});
 }
 hits.sort((a,b)=>Date.parse(b.article.date)-Date.parse(a.article.date)||Number(!!b.direct.length)-Number(!!a.direct.length));
 list.replaceChildren(...hits.slice(0,60).map(({article:a,direct})=>{
  const card=node('article',undefined,'portfolio-news-card');
  const link=node('a',a.title.slice(0,200));link.href=a.url;link.target='_blank';link.rel='noopener noreferrer';
  const meta=node('p',a.source+' · '+ago(a.date)+(typeof a.reference==='string'?' · '+a.reference.slice(0,35):''),'portfolio-news-meta');
  if(a.detail==='mops')link.setAttribute('aria-label',a.title+'（前往公開資訊觀測站，依代號與日期查詢）');
  const tone=lightFor(a,direct),lamp=node('span',undefined,'portfolio-news-light news-light-'+tone);
  lamp.setAttribute('role','img');lamp.setAttribute('aria-label',newsLights[tone]);lamp.title=newsLights[tone];
  card.append(link,meta,lamp);return card;
 }));
 const lag=Date.now()-Date.parse(feed.updated_at)>8*3600000?' · 資料未於 8 小時內更新':'';
 const partial=Array.isArray(feed.unavailable)&&feed.unavailable.length?' · '+feed.unavailable.length+' 個來源暫未更新':'';
 status.textContent=(hits.length?'符合 '+hits.length+' 則'+(hits.length>60?'，顯示前 60 則':''):'最近 14 天的已接入來源沒有符合此篩選的新聞')+' · 整理時間 '+fmt.format(new Date(feed.updated_at))+lag+partial;
}
async function load(force=false){
 if(req)return;
 if(!force&&feed&&Date.now()-stamp<300000){render();return;}
 req=new AbortController();refresh.disabled=true;status.textContent='讀取公開新聞…';
 try{
  const result=await Promise.allSettled([remote,'public-news.json'].map(async path=>{
   const abort=new AbortController();const timeout=setTimeout(()=>abort.abort(),8500);const stop=()=>abort.abort();req.signal.addEventListener('abort',stop,{once:true});
   try{
    const r=await fetch(path,{cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer',signal:abort.signal});
    if(!r.ok)throw Error('新聞來源未就緒');
    return clean(await r.json());
   }finally{clearTimeout(timeout);}
  }));
  const newest=result.flatMap(r=>r.status==='fulfilled'?[r.value]:[]).sort((a,b)=>Date.parse(b.updated_at)-Date.parse(a.updated_at))[0];
  if(!newest)throw Error('新聞資料暫時無法載入。');
  feed=newest;stamp=Date.now();if(isOpen())render();
 }catch(e){if(isOpen()){if(feed){render();status.textContent+=' · 更新失敗，保留上次資料';}else{list.replaceChildren();status.textContent='新聞暫時無法載入，請稍後按「更新」。';}}}
 finally{req=null;refresh.disabled=false;}
}
entry.addEventListener('click',()=>{
 oldScroll=window.scrollY;refreshFilters();
 document.querySelectorAll('main>section').forEach(el=>el.classList.toggle('hidden',el!==dialog));
 window.scrollTo(0,0);document.getElementById('portfolioNewsTitle').focus({preventScroll:true});void load();
});
filter.addEventListener('change',render);refresh.addEventListener('click',()=>void load(true));
document.getElementById('portfolioNewsBack').addEventListener('click',()=>{
 document.querySelector('[data-tab="overview"]')?.click();
 window.scrollTo(0,oldScroll);entry.focus({preventScroll:true});
});
})();
