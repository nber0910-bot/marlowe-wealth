/* Strategy-only valuation. No inputs, broker data, or quotes leave the device. */
(function(){
'use strict';
const defaults=new Map([
 ...'9917 2891 2412 00713 00918 O ADP PG SCHD USMV PAAA SGOV SPHY IAUM IGLD KO YUANTA_DIV AYT0029'.split(' ').map(id=>[id,'defense']),
 ...'VOO 00646 009816 BTC ETH NVDA FUBON_SP500 FUBON_NASDAQ100 YUANTA_NEW AYT0008'.split(' ').map(id=>[id,'attack'])
]);
const keys=['attack','defense','unclassified'];
const labels={attack:'攻擊',defense:'防守',unclassified:'待分類'};
const colors={attack:'#bd6655',defense:'#85b6f8',unclassified:'#8295ad'};
const code=id=>String(id).trim().toUpperCase();
function role(id){
 if(id==='@BANK')return 'defense';
 const saved=state.strategyRoles?.[code(id)];
 return keys.includes(saved)?saved:defaults.get(code(id))??'unclassified';
}
function bankKey(){
 const b=state.bankReserve;
 const h=Array.isArray(b?.history)?b.history.at(-1):null;
 return JSON.stringify([b?.balance??null,b?.date??null,h?.recordedAt??null,Array.isArray(b?.history)?b.history.length:0]);
}
function confirmedOnly(a,trades){
 let q=num(a.qty)||0;
 for(const t of trades){
  if(t.estimated)continue;
  const n=num(t.qty)||0;
  if(t.side==='buy')q+=n;
  else if(t.side==='sell'&&n<=q+1e-8){q-=n;if(Math.abs(q)<1e-8)q=0;}
 }
 return q;
}
function compute(legacyTotals){
 const b=state.bankReserve;
 const hasBank=b?.balance!=null&&String(b.balance).trim()!==''&&Number.isFinite(Number(b.balance))&&Number(b.balance)>=0;
 const cash=hasBank?Number(b.balance):0;
 const reconciliation=state.strategyCashReconciliation;
 const reviewed=hasBank&&reconciliation?.key===bankKey()&&Number.isFinite(reconciliation?.overlap)&&reconciliation.overlap>=0&&reconciliation.overlap<=cash;
 const overlap=reviewed?reconciliation.overlap:0;
 const assets=state.assets;
 const filledAfterBank=hasBank&&state.trades.some(t=>!t.estimated&&t.side==='buy'&&t.date>= (dateValid(b.date)?b.date:'0000-00-00')&&num(t.qty)>0);
 const rows=[], totals={attack:0,defense:0,unclassified:0};
 let missing=0, estimates=0;
 for(const a of assets){
  const trades=state.trades.filter(t=>t.asset===a.id).sort((x,y)=>String(x.date).localeCompare(String(y.date))||(x.created||0)-(y.created||0));
  const pending=trades.filter(t=>t.estimated).length;
  estimates+=pending;
  const q=confirmedOnly(a,trades), p=price(a), rate=a.currency==='USD'?fx():1;
  const mv=q>0&&validQuote(p)&&rate>0?q*num(p.value)*rate:null;
  const value=Number.isFinite(mv)?mv:null;
  const label=role(a.id);
  if(value!==null)totals[label]+=value;
  else if(q>0)missing++;
  rows.push({id:code(a.id),name:a.name,label,q,value,pending});
 }
 for(const id of defaults.keys())if(!['AYT0008','AYT0029'].includes(id)&&!rows.some(r=>r.id===id))rows.push({id,label:role(id),q:0,value:null,pending:0});
 if(hasBank)totals.defense+=cash-overlap;
 const total=keys.reduce((sum,k)=>sum+totals[k],0);
 const ratio=total>0?Object.fromEntries(keys.map(k=>[k,totals[k]/total*100])):null;
 return {rows,ratio,missing,estimates,hasBank,cash,overlap,reviewed,filledAfterBank,old:attackDefenseDisplay(legacyTotals)};
}
const dialog=byId('strategyClassDialog'), list=byId('strategyClassList'), opener=byId('strategyClassOpen');
let last, totalsLast;
function currentBar(result){
 const values=result.ratio;
 if(!values)return strategyRatioMarkup('目前比例',null,2);
 const visible=keys.filter(k=>k!=='unclassified'||values[k]>0);
 return '<div class="strategy-ratio"><div class="strategy-ratio-label"><span>目前比例</span><span class="strategy-ratio-value">'+visible.map(k=>'<span class="strategy-'+k+'">'+labels[k]+' '+values[k].toFixed(2)+'%</span>').join('')+'</span></div><div class="strategy-bar" aria-hidden="true">'+visible.map(k=>'<span style="width:'+values[k]+'%;background:'+colors[k]+'"></span>').join('')+'</div></div>';
}
const formatRatio=(ratio,items)=>ratio?items.map(k=>labels[k]+' '+ratio[k].toFixed(2)+'%').join('／'):'尚無估值';
function showDetail(rebuild=true){
 if(!last)return;
 byId('strategyCompare').textContent='舊算法：'+formatRatio(last.old,keys.slice(0,2))+'。新算法：'+formatRatio(last.ratio,keys)+'。兩者使用同一畫面的行情及庫存。';
 byId('strategyCashInfo').textContent=(last.hasBank
  ?'銀行存款（防守）：'+money(last.cash)+'；攻防計入 '+money(last.cash-last.overlap)+'。'
  :'銀行餘額未確認，不計入。')+
 (last.reviewed?' 交割重疊已手動核對。':last.filledAfterBank?' 餘額日期當日或其後有成交，可能仍含待扣款，請依券商及銀行紀錄核對。':'')+
 ' 待交割款不另加；排除 '+last.estimates+' 筆預估入庫。'+(last.missing?' 另有 '+last.missing+' 檔持倉待估值。':'');
 byId('strategyCashOverlap').max=last.cash;
 if(!rebuild)return;
 byId('strategyCashOverlap').value=last.reviewed?String(last.overlap):'';
 byId('strategyCashOverlap').disabled=!last.hasBank;
 byId('strategyCashForm').querySelector('button').disabled=!last.hasBank;
 list.replaceChildren();
 const ordered=[...last.rows].sort((a,b)=>Number(b.q>0)-Number(a.q>0)||a.id.localeCompare(b.id));
 for(const r of ordered){
  const row=document.createElement('div');row.className='strategy-row';
  const box=document.createElement('div'), name=document.createElement('b'), status=document.createElement('small');
  name.textContent=r.id+(r.name&&r.name!==r.id?' · '+r.name:'');
  status.textContent=(r.value!==null?money(r.value):r.q>0?'待估值':'無已確認持倉')+(r.pending?'・預估入庫不計':'');
  box.append(name,status);
  const select=document.createElement('select');select.dataset.strategyTicker=r.id;select.setAttribute('aria-label',r.id+' 攻防分類');
  for(const k of keys)select.add(new Option(labels[k],k,false,k===r.label));
  row.append(box,select);list.append(row);
 }
}
function legacyTotals(){
 const t={bank:bankBalance()};
 for(const a of state.assets){const z=valuation(a);if(z.q>0&&Number.isFinite(z.value))t[a.type]=(t[a.type]||0)+z.value;}
 return t;
}
function render(t){
 totalsLast=t;
 last=compute(t);
 byId('strategyActual').innerHTML=currentBar(last);
 const ref={attack:60,defense:40};
 const reference=strategyRatioMarkup('健康比例（暫定）',ref,0);
 byId('strategyHealthy').innerHTML=reference;
 byId('strategyHealthyDetails').innerHTML=reference;
 const r=last.ratio;
 const points=(x,goal)=>{const d=x-goal;return (d>=0?'+':'−')+Math.abs(d).toFixed(2);};
 byId('strategyGap').textContent=r?'較暫定比例：攻擊 '+points(r.attack,60)+'、防守 '+points(r.defense,40)+' 個百分點。'+(r.unclassified>0?' 含待分類市值。':''):'尚無估值，無法比較。';
 if(dialog.open)showDetail(false);
}
opener.hidden=false;
opener.addEventListener('click',()=>{render(legacyTotals());showDetail();byId('strategyClassStatus').textContent='';dialog.showModal();});
function saveField(k,value){
 const old=state[k];
 state[k]=value;
 try{save();}catch(e){if(old===undefined)delete state[k];else state[k]=old;throw e;}
}
list.addEventListener('change',e=>{
 const id=e.target.dataset.strategyTicker,val=e.target.value;
 if(!id||!keys.includes(val)||!last.rows.some(r=>r.id===id))return;
 try{saveField('strategyRoles',{...state.strategyRoles,[id]:val});byId('strategyClassStatus').textContent=id+' 已儲存為'+labels[val]+'。';}
 catch{e.target.value=role(id);byId('strategyClassStatus').textContent='儲存失敗，分類未變更。';}
 render(totalsLast||legacyTotals());
});
byId('strategyCashForm').addEventListener('submit',e=>{
 e.preventDefault();
 const el=byId('strategyCashOverlap'), raw=el.value.trim(), n=Number(raw);
 const status=byId('strategyClassStatus');
 // If the balance was edited while the dialog was open, refresh before accepting the amount.
 const snapshot=bankKey();
 if(snapshot!==dialog.dataset.bankKey){showDetail();dialog.dataset.bankKey=snapshot;status.textContent='銀行餘額已更新，請重新核對。';return;}
 if(!last.hasBank||!Number.isFinite(n)||n<0||n>last.cash){status.textContent='扣款不得大於已確認銀行餘額。';return;}
 try{saveField('strategyCashReconciliation',raw?{key:snapshot,overlap:n}:null);status.textContent='已儲存交割核對。';render(totalsLast||legacyTotals());}
 catch{status.textContent='儲存失敗，原資料未變更。';}
});
opener.addEventListener('click',()=>{dialog.dataset.bankKey=bankKey();});
renderStrategy=render;
render(legacyTotals());
})();
