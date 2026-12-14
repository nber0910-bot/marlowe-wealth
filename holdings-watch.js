/* Portfolio view only. Never writes asset quantities, ledgers, valuation data or quotes used in summaries. */
(()=>{
'use strict';
const pane=byId('holdings-market'), entry=byId('watchOpen'), button=byId('watchRefresh'), list=byId('watchRows'), status=byId('watchStatus');
if(!pane||!entry||!button||!list||!status)return;
const securities=new Map(), series=new Map(), cryptos=new Map(), cryptoErrors=new Map(), errors=new Map(), dailyLoadedAt=new Map();
let shown=false, reading=false, timer=0, sockets=[], retry=0, reattempt=0, generation=0, pendingRender=0, oldScroll=0;
const minute=60000, twZone='Asia/Taipei', twClock=new Intl.DateTimeFormat('zh-TW',{timeZone:twZone,month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
const verified=(n)=>Number.isFinite(Number(n))&&Number(n)>0;
const stamp=(s)=>typeof s==='number'?(s<1e12?s*1000:s):Date.parse(s||'');
const actualTime=(t)=>Number.isFinite(t)&&t>0&&t<=Date.now()+60000;
const clock=(t)=>actualTime(t)?twClock.format(new Date(t)):'時間未提供';
const indices=[
 {id:'TWII',symbol:'^TWII',name:'加權指數',currency:'TWD',index:true},
 {id:'TXF',symbol:'WTX&',name:'台指期（近月）',currency:'TWD',index:true},
 {id:'VIX',symbol:'^VIX',name:'VIX 波動率',currency:'USD',index:true},
 {id:'SOX',symbol:'^SOX',name:'費半',currency:'USD',index:true},
 {id:'DXY',symbol:'DX-Y.NYB',name:'美元指數 DXY',currency:'USD',index:true},
 {id:'SP500',symbol:'^GSPC',name:'S&P 500',currency:'USD',index:true},
 {id:'NASDAQ',symbol:'^IXIC',name:'NASDAQ',currency:'USD',index:true},
 {id:'DJI',symbol:'^DJI',name:'道瓊',currency:'USD',index:true}
];
const symbols=a=>a.index?[a.symbol]:securityQuoteSymbols(a);
// App's legacy grouping is visual, not proof that an asset is a physical collectible.
const knownFunds=new Set(['FUBON_SP500','FUBON_NASDAQ100','YUANTA_NEW','YUANTA_DIV']);
const chartedFund=a=>a.type==='fund'&&a.currency==='TWD'&&knownFunds.has(a.id);
const listedInCollection=new Set(['NVDA','KO','TSLA','AAPL','DIS','COKE','SPCX']);
const securityInWatch=a=>!['fund','bank','crypto'].includes(a.type)&&(a.type!=='collection'||listedInCollection.has(a.id))&&securityQuoteSymbols(a).length>0;
const isCrypto=a=>a.type==='crypto'&&a.currency==='TWD'&&['BTC','ETH'].includes(a.id);
const watchAssets=()=>state.assets.filter(a=>position(a).q>0);
const pct=(q,p)=>verified(p)&&verified(q)?(Number(q)/Number(p)-1)*100:null;
const bank=()=>{const v=state.bankReserve?.balance;return v!==null&&v!==undefined&&String(v).trim()!==''&&Number.isFinite(Number(v))?Number(v):null;};
const bankAsset={id:'存款',name:'銀行存款',type:'bank',currency:'TWD'};
function cashHealth(){
 const balance=bank();
 if(balance===null)return {tone:'gray',label:'待確認',reason:'尚未記錄銀行存款，不將未知金額當作零。'};
 return {tone:balance<30000?'red':balance<90000?'yellow':'green',label:balance<30000?'不健康':balance<90000?'危險':'健康',
  reason:'目前記錄的銀行存款：'+watchAmount(balance,'TWD')+'\n未滿 NT$30,000：不健康\nNT$30,000 至未滿 NT$90,000：危險\nNT$90,000 起：健康\n只按 APP 已記錄的銀行存款判斷；不含投資部位，也不會自行扣除未記錄的交割款或帳單。'};
}
function pointsFor(arr){
 const seen=new Map();
 for(const point of Array.isArray(arr)?arr.slice(-320):[]){
  const t=stamp(point?.time),v=Number(point?.value);
  if(actualTime(t)&&verified(v))seen.set(t,v);
 }
 return [...seen.entries()].sort((a,b)=>a[0]-b[0]).slice(-120).map(([time,value])=>({time,value}));
}
function chart(points,tone){
 if(points.length<2)return '<small>—</small>';
 const lo=Math.min(...points.map(x=>x.value)),hi=Math.max(...points.map(x=>x.value)),t0=points[0].time,t1=points.at(-1).time;
 const line=points.map(p=>(2+(p.time-t0)/Math.max(1,t1-t0)*86).toFixed(2)+','+(hi===lo?15:28-(p.value-lo)/(hi-lo)*26).toFixed(2)).join(' ');
 return '<svg class="'+tone+'" viewBox="0 0 90 30" aria-label="期間走勢" role="img"><polyline points="'+line+'" fill="none" stroke="currentColor" stroke-width="1.8" vector-effect="non-scaling-stroke" stroke-linecap="round" stroke-linejoin="round"/></svg>';
}
function watchAmount(amount,currency){return new Intl.NumberFormat('zh-TW',{style:'currency',currency:currency==='USD'?'USD':'TWD',minimumFractionDigits:2,maximumFractionDigits:4}).format(Number(amount));}
function describe(a){
 if(isCrypto(a)&&cryptos.has(a.id)){
  const q=cryptos.get(a.id), live=!cryptoErrors.has(a.id)&&!!q.trade&&Date.now()-q.trade<180000, tradeFresh=q.trade&&Date.now()-q.trade<180000;
  return {value:q.tradePrice??q.tickerPrice,delta:q.delta,points:q.points||[],label:live?'即時 · BitoPro':tradeFresh?'最後成交 · 串流未連線':'BitoPro 最近成交',ts:q.trade||null,note:cryptoErrors.get(a.id)||'',period:'24 小時'};
 }
 const fallback=price(a), line=series.get(a.id);
 if(chartedFund(a)&&line?.daily?.length){
   const daily=line.daily,last=daily.at(-1);
   const q=validQuote(fallback)&&fallback.date>last.date?fallback:last, prior=daily.filter(x=>x.date<q.date).at(-1);
   return {value:Number(q.value),delta:pct(q.value,prior?.value),points:pointsFor(daily.slice(-30).map(x=>({time:x.date+'T00:00:00Z',value:x.value}))),label:'公布淨值',date:q.date,note:'',period:'淨值變動'};
 }
 const q=securities.get(a.id)||fallback;
 const t=stamp(q?.quote_time||q?.retrieved_at), p=verified(q?.value)?Number(q.value):null;
 const market=securityInWatch(a);
 const change=market&&line&&q&&line.date===q.date?pct(p,line.prev_close):null;
 let label='無行情';
 if(a.type==='fund')label='基金淨值';
 else if(a.type==='collection'&&!market)label='參考估值';
 else if(isCrypto(a)&&p!==null)label='最近行情 · 非串流';
 else if(market&&p!==null)label=q.automatic===false?'手動參考價':'最近行情 · 可能延遲';
 return {value:p,delta:change,points:line?.points||[],label,ts:actualTime(t)&&q?.automatic!==false?t:null,date:q?.date,note:errors.get(a.id)||cryptoErrors.get(a.id)||'',period:'今日'};
}
function healthFor(a){
 if(a.type==='bank')return cashHealth();
 if(!securityInWatch(a)&&!isCrypto(a)&&!chartedFund(a))return {tone:'gray',label:'未評估',reason:'這類資產不套用股票與 ETF 的技術門檻。'};
 const dataset=series.get(a.id), input=dataset?.daily||[];
 const sorted=[...new Map(input.filter(x=>dateValid(x?.date)&&verified(x?.value)).map(x=>[x.date,Number(x.value)])).entries()].sort((a,b)=>a[0].localeCompare(b[0])).slice(-61);
 if(sorted.length<61)return {tone:'gray',label:'資料不足',reason:chartedFund(a)?'需要 61 筆同級別的公告淨值，才可比較 20／60 筆趨勢與波動。':'需要 61 筆已完成的日線，才可比較 20／60 日趨勢與波動。'};
 const t=Date.parse(sorted.at(-1)[0]+'T00:00:00Z');if(Date.now()-t>7*86400000)return {tone:'gray',label:'資料過期',reason:'最新有效收盤價超過 7 天，不對照過期資料亮燈。'};
 const xs=sorted.map(x=>x[1]),avg=a=>a.reduce((u,v)=>u+v,0)/a.length;
 const tail=xs.at(-1),m20=avg(xs.slice(-20)),m60=avg(xs.slice(-60));
 const daily=xs.slice(1).map((v,i)=>Math.log(v/xs[i]));
 const vol=a=>{const m=avg(a);return Math.sqrt(avg(a.map(x=>(x-m)**2)));};
 const v20=vol(daily.slice(-20)),v60=vol(daily);
 const flags=[tail<m20,m20<m60,v60>1e-8&&v20>v60*1.5], n=flags.filter(Boolean).length;
 return {tone:n>1?'red':n===1?'yellow':'green',label:n>1?'不健康':n===1?'危險':'健康',
  reason:[flags[0]?'注意：收盤低於 20 日均線':'收盤不低於 20 日均線',flags[1]?'注意：20 日均線低於 60 日均線':'20 日均線不低於 60 日均線',flags[2]?'注意：20 日波動高於 60 日波動的 1.5 倍':'短期波動未高於門檻',(chartedFund(a)?'同級別公告淨值':isCrypto(a)?'BitoPro 台幣日線（UTC）':'交易日收盤')+'截至 '+sorted.at(-1)[0]].join('\n')};
}
function row(a,s){
 const sign=Number.isFinite(s.delta)?s.delta>0?'watch-up':s.delta<0?'watch-down':'':'';
 const delta=Number.isFinite(s.delta)?(s.delta>0?'+':'')+s.delta.toFixed(2)+'%':'—';
 const lamp=healthFor(a);
 const info=(s.ts?clock(s.ts):s.date||'')+(s.note?' · '+s.note:'');
 const healthIcon='<span aria-hidden="true"></span><small>'+safe(lamp.label)+'</small>';
 const lampClass='watch-lamp watch-lamp-'+lamp.tone;
 const light=a.type==='bank'
   ?'<span class="'+lampClass+'" role="img" aria-label="現金健康：'+safe(lamp.label)+'">'+healthIcon+'</span>'
   :'<button type="button" class="'+lampClass+'" data-watch-health="'+safe(a.id)+'" aria-label="'+safe(a.id+' 技術健康 '+lamp.label)+'">'+healthIcon+'</button>';
 const hasChart=a.type!=='bank';
 const action=(cls,label,contents)=>'<'+(hasChart?'button type="button" data-watch-chart="'+safe(a.id)+'" aria-haspopup="dialog" aria-label="'+safe((a.name||a.id)+' '+label)+'"':'div')+' class="'+cls+'">'+contents+'</'+(hasChart?'button':'div')+'>';
 const cells=action('watch-title',chartedFund(a)?'淨值走勢':'K 線','<b>'+safe(a.name||a.id)+'</b><small>'+safe(a.id+' · '+s.label)+'</small>'+(info?'<small class="watch-meta">'+safe(info)+'</small>':''))+
  action('watch-chart',chartedFund(a)?'開啟淨值圖':'開啟 K 線圖',chart(s.points,sign))+
  action('watch-quote',chartedFund(a)?'查看淨值圖':'查看 K 線圖','<b>'+safe(s.value!==null&&s.value!==undefined?watchAmount(s.value,a.currency):'—')+'</b><small class="'+sign+'">'+(delta==='—'?'—':safe(s.period+' '+delta))+'</small>');
 return '<div class="watch-row" data-watch-symbol="'+safe(a.id)+'">'+cells+light+'</div>';
}
// Personal, direct provider connection. Optional device storage stays out of the portfolio and URL.
let taiexSocket=null, taiexKey='', taiexTick=null, taiexPending=0, taiexNeedsAttention=false;
const fugleLabel=byId('taiexLiveStatus'), fugleForm=byId('taiexLiveForm'), fugleKeyInput=byId('taiexLiveKey');

const keyVault=(()=>{
 const dbName='mono-wealth-fugle-device-v1', box='vault', recordId='taiex-quote-key';
 function opened(){return new Promise((ok,no)=>{
  const r=indexedDB.open(dbName,1);
  r.onupgradeneeded=()=>r.result.createObjectStore(box);
  r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error);
 });}
 async function access(mode,op){
  const db=await opened();
  try{return await new Promise((ok,no)=>{
   const tx=db.transaction(box,mode), req=op(tx.objectStore(box));
   tx.oncomplete=()=>ok(req.result);tx.onabort=tx.onerror=()=>no(tx.error||req.error);
  });}finally{db.close();}
 }
 return {
  async read(){
   const v=await access('readonly',s=>s.get(recordId));if(!v)return '';
   return new TextDecoder().decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:v.iv},v.cryptoKey,v.encrypted));
  },
  async save(value){
   const cryptoKey=await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']);
   const iv=crypto.getRandomValues(new Uint8Array(12));
   const encrypted=await crypto.subtle.encrypt({name:'AES-GCM',iv},cryptoKey,new TextEncoder().encode(value));
   await access('readwrite',s=>s.put({iv,cryptoKey,encrypted},recordId));
  },
  forget(){return access('readwrite',s=>s.delete(recordId));}
 };
})();
let taiexIntent=0, rememberOnAuth=false, vaultQueue=Promise.resolve();
const fugleRemember=byId('taiexLiveRemember'), fugleForget=byId('taiexLiveForget'), fugleStorageStatus=byId('taiexLiveStorageStatus');
function vaultWrite(op){const job=vaultQueue.then(op);vaultQueue=job.catch(()=>{});return job;}
async function restoreFugle(){
 const intent=taiexIntent;
 try{
  const key=await keyVault.read();
  if(intent!==taiexIntent||!key)return;
  taiexKey=key;fugleRemember.checked=true;fugleStorageStatus.textContent='已在這台裝置保存';startFugle();
 }catch{if(intent===taiexIntent)fugleStorageStatus.textContent='無法讀取裝置儲存，可使用本次連線';}
}

const dayFugle=(t)=>new Intl.DateTimeFormat('sv-SE',{timeZone:twZone}).format(new Date(t));
function fugleFresh(t, now=Date.now()){return t<=now+2000&&now-t<=30000;}
function fugleIndex(payload, now=Date.now()){
 const d=payload?.data;
 if(!['snapshot','data'].includes(payload?.event)||payload.channel!=='indices'||d?.symbol!=='IX0001'||d.exchange!=='TWSE'||d.type!=='INDEX'||typeof d.index!=='number'||!verified(d.index)||!Number.isSafeInteger(d.time)||d.time<1e15)return null;
 const time=Math.floor(d.time/1000), day=dayFugle(time);
 if(!actualTime(time)||time>now+2000||day!==dayFugle(now))return null;
 return {time,value:d.index,day};
}
function stopFugle(){
 clearTimeout(taiexPending);taiexPending=0;
 const s=taiexSocket;taiexSocket=null;if(s)s.close();
}
function startFugle(){
 if(!taiexKey||!shown||document.hidden||taiexSocket||taiexNeedsAttention)return;
 let s;
 try{s=new WebSocket('wss://api.fugle.tw/marketdata/v1.0/stock/streaming');}catch{fugleLabel.textContent='無法建立連線';return;}
 taiexSocket=s;fugleLabel.textContent='等待富果行情';
 const fail=(message)=>{if(taiexSocket!==s)return;taiexNeedsAttention=true;stopFugle();fugleLabel.textContent=message;queueDraw();};
 taiexPending=setTimeout(()=>fail('尚未收到盤中行情'),12000);
 let authenticated=false;
 s.onopen=()=>{if(taiexSocket===s)s.send(JSON.stringify({event:'auth',data:{apikey:taiexKey}}));};
 s.onmessage=({data})=>{
  if(taiexSocket!==s||typeof data!=='string'||data.length>65536)return;
  let m;try{m=JSON.parse(data);}catch{return;}
  if(m?.event==='authenticated'&&!authenticated){
   authenticated=true;
   if(rememberOnAuth){
    rememberOnAuth=false;
    const intent=taiexIntent, key=taiexKey;
    vaultWrite(()=>keyVault.save(key)).then(()=>{
     if(intent===taiexIntent)fugleStorageStatus.textContent='已在這台裝置保存';
    }).catch(()=>{if(intent===taiexIntent)fugleStorageStatus.textContent='無法保存金鑰，本次仍可使用';});
   }
   s.send(JSON.stringify({event:'subscribe',data:{channel:'indices',symbol:'IX0001'}}));return;
  }
  if(m?.event==='error'){fail('連線未開通，請確認富果金鑰及方案');return;}
  if(!authenticated)return;
  const tick=fugleIndex(m);
  if(!tick||tick.time<(taiexTick?.time??0))return;
  clearTimeout(taiexPending);taiexTick=tick;fugleLabel.textContent='';queueDraw();
 };
 s.onclose=()=>fail('富果行情已斷線，可重新連線');
 s.onerror=()=>fail('富果行情無法連線，可重新連線');
}
byId('taiexLiveOpen').addEventListener('click',()=>byId('taiexLiveDialog').showModal());
byId('taiexLiveCancel').addEventListener('click',()=>byId('taiexLiveDialog').close());
byId('taiexLiveDialog').addEventListener('close',()=>{fugleKeyInput.value='';});
fugleForm.addEventListener('submit',e=>{
 e.preventDefault();const key=fugleKeyInput.value.trim();if(!key)return;
 const intent=++taiexIntent;
 taiexKey=key;fugleKeyInput.value='';taiexNeedsAttention=false;stopFugle();
 rememberOnAuth=fugleRemember.checked;
 fugleStorageStatus.textContent=rememberOnAuth?'驗證成功後儲存':'僅本次使用';
 // Invalidate any queued write and retire a previously saved key when replacing it.
 vaultWrite(()=>keyVault.forget()).catch(()=>{if(intent===taiexIntent)fugleStorageStatus.textContent='無法清除舊金鑰，請清除網站資料';});
 byId('taiexLiveDialog').close();startFugle();
});

fugleForget.addEventListener('click',async()=>{
 const intent=++taiexIntent;
 taiexKey='';taiexTick=null;rememberOnAuth=false;taiexNeedsAttention=false;
 stopFugle();fugleRemember.checked=false;fugleKeyInput.value='';fugleLabel.textContent='';queueDraw();
 try{await vaultWrite(()=>keyVault.forget());if(intent===taiexIntent)fugleStorageStatus.textContent='已忘記金鑰';}
 catch{if(intent===taiexIntent)fugleStorageStatus.textContent='無法刪除儲存，請清除網站資料';}
});
void restoreFugle();

function drawIndices(){
 const grid=byId('watchIndexGrid');
 grid.innerHTML=indices.map(a=>{
  const live=securities.get(a.id), shared=feed.indices?.[a.id], stream=a.id==='TWII' ? taiexTick : null,
   q=stream&&stream.time>=stamp(live?.quote_time||0)?{value:stream.value,quote_time:stream.time}:live||shared,
   t=stamp(q?.quote_time||(a.id==='TWII'?null:q?.retrieved_at));
  const data=series.get(a.id), raw=live&&data?.date===live.date?pct(live.value,data.prev_close):(live?null:shared?.change_pct), change=raw===null||raw===undefined||raw===''?null:Number(raw);
  const streaming=!!stream&&q?.quote_time===stream.time;
  const displayChange=streaming?(live?.date===stream.day?pct(stream.value,data?.prev_close):null):change;
  const css=Number.isFinite(displayChange)?displayChange>0?'watch-up':displayChange<0?'watch-down':'':'';
  const label=Number.isFinite(displayChange)?(displayChange>0?'+':'')+displayChange.toFixed(2)+'%':'—';
  return '<button class="watch-index" type="button" data-index-chart="'+safe(a.id)+'" aria-haspopup="dialog" aria-label="'+safe(a.name+' K 線')+'"><div><b>'+safe(a.name)+'</b><time>'+safe(actualTime(t)?clock(t):q?.date||(errors.has(a.id)?'暫無行情':'待查詢'))+'</time>'+ (a.id==='TWII' ? '<small>'+safe(streaming?(fugleFresh(stream.time)&&taiexSocket?'富果・盤中串流':'最近有效指數'):'備援・可能延遲')+'</small>' : '') + '</div><div class="watch-index-data"><strong>'+safe(verified(q?.value)?Number(q.value).toLocaleString('zh-TW',{maximumFractionDigits:2}):'—')+'</strong><small class="'+css+'">'+label+'</small></div></button>';
 }).join('');
}
function draw(){
 if(!shown||document.hidden)return;
 drawIndices();
 const rows=watchAssets().map(a=>row(a,describe(a)));
 rows.push(row(bankAsset,{value:bank(),delta:null,points:[],label:bank()===null?'餘額未記錄':'已記錄金額',period:'',note:''}));
 const next=document.createElement('template');next.innerHTML=rows.join('');
 const previous=new Map([...list.children].map(el=>[el.dataset.watchSymbol,el]));
 let at=list.firstElementChild;
 for(const fresh of [...next.content.children]){
  let target=previous.get(fresh.dataset.watchSymbol);
  if(!target||target.children.length!==fresh.children.length||[...fresh.children].some((el,i)=>target.children[i].tagName!==el.tagName)){
   if(target===at)at=at.nextElementSibling;
   target?.remove();target=fresh;
  }else for(const [i,el] of [...fresh.children].entries()){
   const current=target.children[i];if(current.innerHTML!==el.innerHTML)current.innerHTML=el.innerHTML;
   for(const name of ['aria-label','class'])if(el.hasAttribute(name)&&current.getAttribute(name)!==el.getAttribute(name))current.setAttribute(name,el.getAttribute(name));
  }
  previous.delete(fresh.dataset.watchSymbol);
  if(target!==at)list.insertBefore(target,at);
  at=target.nextElementSibling;
 }
 for(const el of previous.values())el.remove();
}
function queueDraw(){if(pendingRender)return;pendingRender=setTimeout(()=>{pendingRender=0;draw();},250);}
async function refresh(){
 if(!shown||document.hidden||reading)return;
 const version=generation;
 reading=true;button.disabled=true;status.textContent='正在整理持倉行情…';
 const assets=[...indices,...watchAssets().filter(securityInWatch)];
 let ok=0, fail=0;
 try {
   const cfg=await fetchSecurityWithDeadline('quote-config.json',4000);
   if(!cfg.ok||!cfg.data?.endpoint)throw Error('股票與 ETF 查價服務尚未設定');
   const endpoint=new URL(cfg.data.endpoint,location.href);
   if((endpoint.protocol!=='https:'&&endpoint.origin!==location.origin)||endpoint.username||endpoint.password)throw Error('查價服務網址無效');
   let i=0;
   await Promise.all(Array.from({length:Math.min(5,assets.length)},async()=>{
    while(i<assets.length&&shown&&version===generation){
      const a=assets[i++];let got=false,why='無法取得行情';
      for(const symbol of symbols(a)){
       if(!shown||version!==generation)break;
       const url=new URL(endpoint);url.searchParams.set('symbol',symbol);url.searchParams.set('currency',a.currency);url.searchParams.set('series','1');
       try{
        const result=await fetchSecurityWithDeadline(url,8500),q=result.data,t=stamp(q?.quote_time||q?.retrieved_at);
        if(!result.ok||!verified(q?.value)||q?.symbol!==symbol||q.currency!==a.currency||!actualTime(t)||!dateValid(q.date)){
         why=typeof q?.error==='string'?q.error:'來源未提供有效行情';continue;
        }
        if(version!==generation)break;
        const old=securities.get(a.id);if(!old||stamp(old.quote_time||old.retrieved_at)<=t)securities.set(a.id,{...q,automatic:true});
        if(Array.isArray(q.intraday)){
         const pts=pointsFor(q.intraday);
         series.set(a.id,{points:pts,date:q.date,prev_close:verified(q.prev_close)?Number(q.prev_close):null,daily:Array.isArray(q.daily_closes)?q.daily_closes.slice(-90):[]});
        }
        errors.delete(a.id);got=true;ok++;break;
       }catch(e){why=e.name==='AbortError'?'查詢逾時':'無法連線';}
      }
      if(!got&&version===generation){errors.set(a.id,why.slice(0,120));fail++;}
      if(version===generation)queueDraw();
    }
   }));
   if(version===generation)status.textContent=(ok?'已查詢 '+ok+' 項指數／標的。':'')+(fail?' '+fail+' 檔未能更新，保留最近可用報價。':'')+'加密貨幣狀態以各列為準。';
 }catch(e){if(version===generation)status.textContent=e.message+'；保留已有資料。';}
 finally{if(version===generation){reading=false;button.disabled=false;draw();}}
}
let fundCheckedAt=0;
async function refreshFundHistory(){
 const now=Date.now(),version=generation;
 if(!watchAssets().some(chartedFund)||now-fundCheckedAt<1200000)return;
 fundCheckedAt=now;
 try{
  const r=await fetchSecurityWithDeadline('fund-history.json',6000);
  if(!r.ok||r.data?.schema!=='mono-public-fund-nav-v1'||version!==generation){fundCheckedAt=0;return;}
  for(const a of watchAssets().filter(chartedFund)){
   const entry=r.data?.funds?.[a.id];if(entry?.currency!=='TWD'||!Array.isArray(entry.daily_closes))continue;
   const daily=[...new Map(entry.daily_closes.filter(x=>dateValid(x.date)&&x.date<=twDate()&&verified(x.value)).map(x=>[x.date,Number(x.value)])).entries()].sort((a,b)=>a[0].localeCompare(b[0])).slice(-90).map(([date,value])=>({date,value}));
   if(daily.length)series.set(a.id,{daily});
  }
  queueDraw();
 }catch(_){fundCheckedAt=0;}
}
async function refreshCryptoHistory(){
 const version=generation,now=Date.now(),sec=Math.floor(now/1000),assets=watchAssets().filter(isCrypto);
 await Promise.all(assets.map(async a=>{
  if(now-(dailyLoadedAt.get(a.id)||0)<600000)return;
  dailyLoadedAt.set(a.id,now);
  try{
   const uri=new URL('https://api.bitopro.com/v3/trading-history/'+a.id.toLowerCase()+'_twd');
   uri.search=new URLSearchParams({resolution:'1d',from:String(sec-90*86400),to:String(sec)});
   const r=await fetchSecurityWithDeadline(uri,7500);
   if(!r.ok||!Array.isArray(r.data?.data)||version!==generation)return;
   const daily=r.data.data.map(x=>({t:Number(x.timestamp),value:Number(x.close)})).filter(x=>Number.isFinite(x.t)&&x.t%86400000===0&&x.t+86400000<=Date.now()&&verified(x.value)).map(x=>({date:new Date(x.t).toISOString().slice(0,10),value:x.value}));
   if(daily.length)series.set(a.id,{daily});
   queueDraw();
  }catch(_){}
 }));
}
function stopStreams(){for(const sock of sockets){sock.onclose=null;sock.close();}sockets=[];clearTimeout(reattempt);reattempt=0;}
function connectStreams(){
 stopStreams();if(!shown||document.hidden)return;
 const allowed=new Set(watchAssets().filter(isCrypto).map(x=>x.id+'_TWD'));
 if(!allowed.size)return;
 const current=generation;
 for(const pair of allowed)cryptoErrors.set(pair.split('_')[0],'串流連線中');
 const open=(channel)=>{
  const sock=new WebSocket('wss://stream.bitopro.com/ws/v1/pub/'+channel+'/'+[...allowed].join(','));
  sockets.push(sock);
  sock.onmessage=e=>{
   if(current!==generation||!shown)return;
   try{
    const q=JSON.parse(e.data);if(!allowed.has(q.pair))return;
    const id=q.pair.split('_')[0], prev=cryptos.get(id)||{points:[]};
    if(q.event==='TICKER'&&verified(q.lastPrice)){
     const time=stamp(q.timestamp);if(!actualTime(time))return;
     const raw=q.priceChange24hr;
     cryptos.set(id,{...prev,tickerPrice:Number(q.lastPrice),delta:raw!==null&&raw!==undefined&&raw!==''&&Number.isFinite(Number(raw))?Number(raw):null});
    }else if(q.event==='TRADE'&&Array.isArray(q.data)){
     const points=pointsFor([...prev.points,...q.data.map(v=>({time:stamp(v.timestamp),value:Number(v.price)}))]);
     if(!points.length)return;
     const last=points.at(-1);cryptos.set(id,{...prev,points,trade:last.time,tradePrice:last.value});
     cryptoErrors.delete(id);retry=0;
    }
    queueDraw();
   }catch(_){}
  };
  sock.onerror=()=>{if(channel==='trades')for(const pair of allowed)cryptoErrors.set(pair.split('_')[0],'串流連線中斷');queueDraw();};
  sock.onclose=()=>{if(current!==generation||!shown||document.hidden)return;if(channel==='trades')for(const pair of allowed)cryptoErrors.set(pair.split('_')[0],'串流重連中');queueDraw();if(!reattempt)reattempt=setTimeout(connectStreams,Math.min(30000,2000*2**Math.min(retry++,4)));};
 };
 try{open('trades');open('tickers');}catch(_){for(const pair of allowed)cryptoErrors.set(pair.split('_')[0],'無法啟動串流');draw();}
}
function stop(){stopFugle();shown=false;generation++;reading=false;button.disabled=false;clearInterval(timer);clearTimeout(pendingRender);pendingRender=0;stopStreams();}
function close(){stop();document.querySelector('[data-tab="overview"]')?.click();if(byId('overview')?.classList.contains('hidden')){document.querySelectorAll('main>section').forEach(el=>el.classList.toggle('hidden',el.id!=='overview'));document.body.classList.remove('risk-mode');}window.scrollTo(0,oldScroll);entry.focus({preventScroll:true});}
entry.addEventListener('click',()=>{
 oldScroll=window.scrollY;shown=true;generation++;
 document.querySelectorAll('main>section').forEach(el=>el.classList.toggle('hidden',el!==pane));
 window.scrollTo(0,0);byId('watchHeading')?.focus({preventScroll:true});
 draw();connectStreams();startFugle();void refresh();void refreshCryptoHistory();void refreshFundHistory();
 clearInterval(timer);timer=setInterval(()=>{if(shown&&!document.hidden){draw();void refresh();void refreshCryptoHistory();void refreshFundHistory();}},30000);
});
byId('watchIndexGrid').addEventListener('click',e=>{
 const target=e.target.closest('[data-index-chart]');if(!target)return;
 const index=indices.find(x=>x.id===target.dataset.indexChart);
 if(index)window.dispatchEvent(new CustomEvent('mono:index-chart',{detail:{...index}}));
});
list.addEventListener('click',e=>{
 const chartTrigger=e.target.closest('[data-watch-chart]');
 if(chartTrigger){
  const a=watchAssets().find(x=>x.id===chartTrigger.dataset.watchChart);
  if(!a)return;
  const kind=a.type==='fund'?'nav':isCrypto(a)?'crypto':securityInWatch(a)?'security':'unavailable';
  const candidates=kind==='security'?symbols(a):[a.id], chosen=securities.get(a.id)?.symbol;
  const order=[...new Set([...(candidates.includes(chosen)?[chosen]:[]),...candidates])];
  window.dispatchEvent(new CustomEvent('mono:index-chart',{detail:{id:a.id,symbol:order[0],symbols:order,name:a.name||a.id,currency:a.currency,kind}}));
  return;
 }
 const trigger=e.target.closest('[data-watch-health]');if(!trigger)return;
 const a=trigger.dataset.watchHealth===bankAsset.id?bankAsset:watchAssets().find(x=>x.id===trigger.dataset.watchHealth);if(!a)return;const h=healthFor(a);
 byId('watchHealthDisclaimer').hidden=a.type==='bank';
 byId('watchHealthName').textContent=(a.name||a.id)+' · '+h.label;byId('watchHealthWhy').textContent=h.reason;
 byId('watchHealthDialog').showModal();
});
byId('watchBack').addEventListener('click',close);button.addEventListener('click',()=>{startFugle();void refresh();});
document.addEventListener('keydown',e=>{if(shown&&!byId('taiexLiveDialog')?.open&&!byId('watchHealthDialog').open&&!byId('indexCandlesDialog')?.open&&e.key==='Escape'){e.preventDefault();close();}});
document.querySelectorAll('[data-tab]').forEach(el=>el.addEventListener('click',()=>{if(shown)stop();},true));
document.addEventListener('visibilitychange',()=>{if(!shown)return;if(document.hidden){stopStreams();stopFugle();}else{draw();connectStreams();taiexNeedsAttention=false;startFugle();void refresh();void refreshCryptoHistory();void refreshFundHistory();}});
})();
