/* Read-only market charts. No writes to positions, pricing, or the ledger. */
(()=>{
'use strict';
const dlg=byId('indexCandlesDialog'), title=byId('candleTitle'), graph=byId('candleGraph'), notice=byId('candleStatus'), source=byId('candleCredit'), picker=byId('candlePicker'), line=byId('candleDetail');
if(!dlg||!graph||!picker)return;
const cache=new Map(), dayMs=86400000, limits={day:50,week:45,month:28}, names={day:'日 K',week:'週 K',month:'月 K'};
const fmt=x=>new Intl.NumberFormat('zh-TW',{maximumFractionDigits:2}).format(x);
let focusIndex=null,range='day',bars=[],visible=[],selection=-1,metadata=null,rev=0,lastTrigger=null;
function candleValid(x,nav){
 if(!x||!dateValid(x.date)||x.date>new Date(Date.now()+14*3600000).toISOString().slice(0,10))return false;
 if(nav)return Number.isFinite(x.close)&&x.close>0;
 if(!['open','high','low','close'].every(k=>Number.isFinite(x[k])&&x[k]>0))return false;
 return x.low<=Math.min(x.open,x.close)&&x.high>=Math.max(x.open,x.close)&&x.low<=x.high;
}
function aggregate(rows,period){
 if(period==='day')return rows;
 const grouped=new Map();
 for(const c of rows){
  const dt=new Date(c.date+'T00:00:00Z');
  const key=period==='month'?c.date.slice(0,7):new Date(+dt-((dt.getUTCDay()+6)%7)*dayMs).toISOString().slice(0,10);
  const prev=grouped.get(key);
  if(!prev)grouped.set(key,{...c,period:key,begin:c.date});
  else if(focusIndex.kind==='nav')grouped.set(key,{...prev,close:c.close,date:c.date});
  else grouped.set(key,{...prev,low:Math.min(prev.low,c.low),high:Math.max(prev.high,c.high),close:c.close,date:c.date});
 }
 return [...grouped.values()];
}
function renderSelection(){
 const e=visible[selection]; if(!e){picker.hidden=true;line.textContent='';return;}
 picker.hidden=false;
 byId('candleDate').textContent=e.begin&&e.begin!==e.date?e.begin+'～'+e.date:e.date;
 line.textContent=focusIndex.kind==='nav'?'淨值 '+fmt(e.close):'開 '+fmt(e.open)+'　高 '+fmt(e.high)+'　低 '+fmt(e.low)+'　收 '+fmt(e.close);
 byId('candlePrev').disabled=selection<=0;byId('candleNext').disabled=selection>=visible.length-1;
 for(const g of graph.querySelectorAll('[data-candle-n]')) g.classList.toggle('selected',Number(g.dataset.candleN)===selection);
}
function chart(){
 const nav=focusIndex?.kind==='nav';
 for(const node of document.querySelectorAll('[data-candle-range]')){node.setAttribute('aria-pressed',String(node.dataset.candleRange===range));node.textContent=nav?{day:'日線',week:'週線',month:'月線'}[node.dataset.candleRange]:names[node.dataset.candleRange];}
 visible=aggregate(bars,range).slice(-limits[range]);
 if(!visible.length){graph.innerHTML='';picker.hidden=true;line.textContent='';return;}
 selection=visible.length-1;
 const l=Math.min(...visible.map(x=>nav?x.close:x.low)),h=Math.max(...visible.map(x=>nav?x.close:x.high)),margin=Math.max((h-l)*.06,h*.001);
 const lo=l-margin,hi=h+margin,w=480,ht=230,x0=7,x1=425,y0=9,y1=201,step=(x1-x0)/visible.length;
 const y=(v)=>(y0+(hi-v)/Math.max(hi-lo,1e-8)*(y1-y0)).toFixed(2);
 const mid=(lo+hi)/2;
 const scale=[hi,mid,lo].map(v=>'<path d="M'+x0+' '+y(v)+'H'+x1+'" stroke="#2d3f56"/><text x="'+(x1+4)+'" y="'+y(v)+'" dominant-baseline="central" fill="#a6b5c9" font-size="9">'+safe(fmt(v))+'</text>').join('');
 const candles=nav?'':visible.map((e,i)=>{
  const x=x0+(i+.5)*step,q=Math.max(1,Math.min(10,step*.69)),color=e.close>=e.open?'#ff7882':'#53cda1';
  const high=Number(y(e.high)),low=Number(y(e.low)),top=Math.min(Number(y(e.open)),Number(y(e.close))),height=Math.max(1,Math.abs(Number(y(e.open))-Number(y(e.close))));
  return '<g data-candle-n="'+i+'"><rect class="candle-hit" x="'+(x-step/2).toFixed(2)+'" y="'+y0+'" width="'+step.toFixed(2)+'" height="'+(y1-y0)+'" fill="transparent"/><path d="M'+x.toFixed(2)+' '+high+'V'+low+'" stroke="'+color+'" stroke-width="1.15"/><rect x="'+(x-q/2).toFixed(2)+'" y="'+top+'" width="'+q.toFixed(2)+'" height="'+height.toFixed(2)+'" fill="'+color+'"/></g>';
 }).join('');
 const navLine=nav?'<polyline points="'+visible.map((e,i)=>(x0+(i+.5)*step).toFixed(2)+','+y(e.close)).join(' ')+'" fill="none" stroke="#79c4ff" stroke-width="2"/>'+visible.map((e,i)=>{const x=x0+(i+.5)*step;return '<g data-candle-n="'+i+'"><rect class="candle-hit" x="'+(x-step/2).toFixed(2)+'" y="'+y0+'" width="'+step.toFixed(2)+'" height="'+(y1-y0)+'" fill="transparent"/><circle cx="'+x.toFixed(2)+'" cy="'+y(e.close)+'" r="2" fill="#79c4ff"/></g>';}).join(''):'';
 const tail=visible.at(-1);
 graph.innerHTML='<svg viewBox="0 0 '+w+' '+ht+'" aria-label="'+safe(focusIndex.name+' '+(nav?{day:'日線',week:'週線',month:'月線'}[range]+'淨值圖':names[range]+'蠟燭圖'))+'" role="img"><style>.selected>.candle-hit{fill:#9cc7ff19}</style>'+scale+(nav?navLine:candles)+'<text x="'+x0+'" y="221" fill="#a6b5c9" font-size="10">'+visible[0].date+'</text><text x="'+x1+'" y="221" text-anchor="end" fill="#a6b5c9" font-size="10">'+tail.date+'</text></svg>';
 renderSelection();
}
function showData(value,id){
 bars=value.candles;
 metadata=value;
 notice.textContent=focusIndex.kind==='nav'?(bars.length?'依公告淨值繪製，週／月線取該期間最後一筆公告值。':'沒有可用的公告淨值。'):bars.length?(metadata.incomplete?'最近一根可能未完成，以來源交易日為準。':'切換日 K、週 K、月 K；點圖或用左右鍵查看每根 K 線。'):'來源沒有可用的完整開高低收。';
 source.textContent=(value.source||'')+(value.series_note?' · '+value.series_note:'');
 chart();
}
async function open(detail){
 if(!detail?.id||!detail?.symbol||!detail?.currency)return;
 focusIndex=detail;lastTrigger=document.activeElement;
 range='day';bars=[];visible=[];metadata=null;const token=++rev;
 title.textContent=detail.name+(detail.kind==='nav'?' 淨值走勢':' K 線');
 notice.textContent=detail.kind==='nav'?'讀取公告淨值…':'讀取開盤、高點、低點、收盤…';source.textContent='';chart();
 if(!dlg.open)dlg.showModal();
 if(detail.kind==='unavailable'){byId('candleRange').hidden=true;notice.textContent='這個標的目前沒有可核對的歷史行情資料。';return;}
 byId('candleRange').hidden=false;
 const key=[detail.kind||'index',detail.currency,detail.id].join('|');
 const prev=cache.get(key);
 if(prev&&Date.now()-prev.at<300000){showData(prev.data,detail.id);return;}
 try{
  let r, expected=detail.symbol;
  if(detail.kind==='nav'){
   const f=await fetchSecurityWithDeadline('fund-history.json',8000),fund=f.data?.funds?.[detail.id];
   if(!f.ok||fund?.currency!==detail.currency||!Array.isArray(fund.daily_closes))throw Error('目前無法取得這檔基金的公告淨值');
   r={ok:true,data:{symbol:detail.symbol,currency:detail.currency,source:'基金公司｜同級別台幣公告淨值',candles:fund.daily_closes.map(({date,value})=>({date,close:value}))}};
  }else if(detail.kind==='crypto'){
   if(!['BTC','ETH'].includes(detail.id)||detail.currency!=='TWD')throw Error('不支援的交易對');
   const end=Math.floor(Date.now()/1000),u=new URL('https://api.bitopro.com/v3/trading-history/'+detail.id.toLowerCase()+'_twd');
   u.search=new URLSearchParams({resolution:'1d',from:String(end-365*86400),to:String(end)});
   const f=await fetchSecurityWithDeadline(u,10000);
   if(!f.ok||!Array.isArray(f.data?.data))throw Error('目前無法取得 BitoPro 台幣日線');
   const t=Date.now(), candles=f.data.data.filter(x=>Number.isFinite(Number(x.timestamp))&&Number(x.timestamp)>0&&Number(x.timestamp)%dayMs===0&&Number(x.timestamp)<=t).map(x=>({date:new Date(Number(x.timestamp)).toISOString().slice(0,10),open:Number(x.open),high:Number(x.high),low:Number(x.low),close:Number(x.close)}));
   r={ok:true,data:{symbol:detail.symbol,currency:detail.currency,source:'BitoPro｜台幣交易對、UTC 日線',incomplete:candles.some(x=>x.date===new Date(t).toISOString().slice(0,10)),candles}};
  }else if(detail.id==='TXF')r=await fetchSecurityWithDeadline('txf-candles.json',10000);
  else {
   const config=await fetchSecurityWithDeadline('quote-config.json',4000);
   if(!config.ok||!config.data?.endpoint)throw Error('K 線來源尚未設定');
   const url=new URL(config.data.endpoint,location.href);
   if((url.protocol!=='https:'&&url.origin!==location.origin)||url.username||url.password)throw Error('K 線來源網址無效');
   url.searchParams.set('currency',detail.currency);url.searchParams.set('candles','1');
   for(const sym of detail.symbols||[detail.symbol]){
    if(token!==rev||!dlg.open)return;
    expected=sym;url.searchParams.set('symbol',sym);
    try{r=await fetchSecurityWithDeadline(url,12000);}catch(e){r={ok:false,data:{error:e.name==='AbortError'?'K 線來源逾時':'無法連線到 K 線來源'}};}
    if(r.ok&&r.data?.symbol===sym&&r.data?.currency===detail.currency&&r.data?.candles?.length)break;
   }
  }
  const d=r.data;
  if(token!==rev||!dlg.open)return;
  if(!r.ok||d?.symbol!==expected||d?.currency!==detail.currency||!Array.isArray(d?.candles))throw Error(d?.error||'目前無法取得這個標的的歷史資料');
  const candles=[...new Map(d.candles.slice(-2200).filter(x=>candleValid(x,detail.kind==='nav')).map(c=>[c.date,c])).values()].sort((a,b)=>a.date.localeCompare(b.date));
  const result={...d,candles};if(candles.length)cache.set(key,{at:Date.now(),data:result});
  showData(result,detail.id);
 }catch(e){if(token===rev&&dlg.open)notice.textContent=e.name==='AbortError'?'K 線讀取逾時，請稍後重新開啟。':String(e.message).slice(0,130);}
}
window.addEventListener('mono:index-chart',e=>void open(e.detail));
dlg.addEventListener('close',()=>{rev++; if(lastTrigger?.isConnected)lastTrigger.focus({preventScroll:true});else byId('watchIndexGrid')?.querySelector('button')?.focus({preventScroll:true});});
byId('candleRange').addEventListener('click',e=>{const r=e.target.closest('[data-candle-range]')?.dataset.candleRange;if(r in limits&&r!==range){range=r;chart();}});
graph.addEventListener('click',e=>{const t=e.target.closest('[data-candle-n]');if(t){selection=Number(t.dataset.candleN);renderSelection();}});
function step(delta){if(selection<0)return;selection=Math.min(visible.length-1,Math.max(0,selection+delta));renderSelection();}
byId('candlePrev').addEventListener('click',()=>step(-1));byId('candleNext').addEventListener('click',()=>step(1));
dlg.addEventListener('keydown',e=>{if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();step(e.key==='ArrowLeft'?-1:1);}});
})();
