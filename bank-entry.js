/* Local bank editor. No seeded balances, private data, or network requests. */
(()=>{
'use strict';
const details=document.getElementById('bankdetails'),template=document.getElementById('bankEntryTemplate');
if(!details||!template||typeof renderBank!=='function'||typeof save!=='function')return;
document.getElementById('legacyBankInit')?.remove();
details.replaceChildren(template.content.cloneNode(true));
const bankStamp=new Intl.DateTimeFormat('zh-TW',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
function validBankAmount(v){return v!==null&&v!==undefined&&v!==''&&Number.isFinite(Number(v))&&Number(v)>=0;}
function bankEntries(b){
 const history=Array.isArray(b?.history)?b.history.filter(x=>validBankAmount(x?.balance)&&dateValid(x.date)):[];
 if(!history.length&&validBankAmount(b?.balance)&&dateValid(b.date))return [{balance:Number(b.balance),date:b.date,recordedAt:null}];
 return history;
}
function renderBankPanel(){
 const b=state.bankReserve,has=validBankAmount(b?.balance);
 byId('banktotal').textContent=has?money(bankBalance()):'待確認';
 byId('bankcount').textContent=has?'(1)':'(0)';
 byId('bankpnl').textContent='—';
 byId('bankCurrent').textContent=has?'目前 '+money(bankBalance())+' · '+(dateValid(b.date)?b.date:'日期未記錄'):'尚未記錄銀行餘額';
 const list=byId('bankHistory'),items=bankEntries(b).slice().reverse();
 list.replaceChildren();
 if(!items.length){const empty=document.createElement('p');empty.className='hint';empty.textContent='尚無輸入紀錄。';list.append(empty);return;}
 for(const e of items){
   const row=document.createElement('div');row.className='bank-history-row';
   const date=document.createElement('span');date.textContent=e.date;
   const value=document.createElement('b');value.textContent=money(Number(e.balance));
   const status=document.createElement('small');
   status.textContent=e.recordedAt&&Number.isFinite(Date.parse(e.recordedAt))?'輸入於 '+bankStamp.format(new Date(e.recordedAt)):'舊餘額・未記錄輸入時間';
   row.append(date,value,status);list.append(row);
 }
}

function installBankEntry(){
 const amountEl=byId('bankAmount'), dateEl=byId('bankDate'), contributionEl=byId('bankContribution'), status=byId('bankSaveStatus');
 dateEl.value=twDate();
 byId('bankEditForm').addEventListener('submit',e=>{
  e.preventDefault();const prev=state.bankReserve,raw=amountEl.value,amount=Number(raw),date=dateEl.value,rawContribution=contributionEl.value,contribution=Number(rawContribution||0);
  if(!raw.trim()||!validBankAmount(amount)||!dateValid(date)||!validBankAmount(contribution)||contribution>amount){status.textContent='請確認餘額、日期與選填的儲備金額。';return;}
  const balance=Math.round(amount*100)/100,dep=Math.round(contribution*100)/100,recordedAt=new Date().toISOString();
  const entries=Array.isArray(prev?.contributions)?prev.contributions.slice():[];
  if(dep&&entries.some(x=>x.date===date&&x.amount===dep&&x.source==='salary')){status.textContent='已有相同日期及金額的固定收入儲備；清空選填欄即可只更新餘額。';return;}
  if(dep)entries.push({date,amount:dep,source:'salary'});
  state.bankReserve={...(prev||{}),balance,date,contributions:entries,history:[...bankEntries(prev),{balance,date,recordedAt}]};
  try{save();}catch(_){state.bankReserve=prev;status.textContent='裝置沒有成功儲存，原餘額未變更。';return;}
  amountEl.value='';contributionEl.value='';render();status.textContent='已儲存 · '+bankStamp.format(new Date(recordedAt));
 });
}

renderBank=renderBankPanel;
const baseBudget=renderMonthlyBudget;
renderMonthlyBudget=function(){
 baseBudget();
 const panel=byId('monthlyBudgetPanel');
 for(const button of panel?.querySelectorAll('button[onclick]')||[]) if(button.getAttribute('onclick').includes('[data-tab=allocate]'))button.remove();
};
updateBuildVersion=function(){
 const small=document.querySelector('h1 small');if(small)small.textContent='V27.1212.231900';
 document.title='MONO WEALTH V27.1212.231900';
};
installBankEntry();
renderBank();
renderMonthlyBudget();
updateBuildVersion();
})();
