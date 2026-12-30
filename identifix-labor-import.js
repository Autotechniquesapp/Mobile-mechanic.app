(() => {
'use strict';
const DBKEY='mobile_mechanic_ai_approved_v7';
const IDENTIFIX_URL='https://dh.identifix.com/Default/LogOnIdentifix';
function context(){try{const d=JSON.parse(localStorage.getItem(DBKEY)||'{}'),shop=d.shops?.[d.session?.shopId];return {shopId:d.session?.shopId,job:shop?.jobs?.find(j=>String(j.id)===String(d.session?.activeJobId))};}catch{return {};}}
function toast(msg,type=''){document.querySelector('.identifix-import-toast')?.remove();const d=document.createElement('div');d.className='toast identifix-import-toast '+type;d.textContent=msg;document.body.appendChild(d);setTimeout(()=>d.remove(),3200);}
function parseHours(text=''){const raw=String(text).trim(),m=raw.match(/^(\d+(?:\.\d+)?)\s*(?:hrs?|hours?)?$/i)||raw.match(/\b(\d+(?:\.\d+)?)\s*(?:hrs?|hours?)\b/i);const n=m?Number(m[1]):NaN;return Number.isFinite(n)&&n>0?n:null;}
function openRow(button){
  const {job}=context(),row=button.closest('.nxe-edit-row'),name=row?.querySelector('[data-nxe-name]')?.value.trim(),v=job?.vehicle||{};
  if(!job||!name)return toast('Enter the labor or service description first.','bad');
  const query=[[v.year,v.make,v.model,v.engine].filter(Boolean).join(' '),name].filter(Boolean).join(' — ');
  window.open(IDENTIFIX_URL,'_blank','noopener');
  if(navigator.clipboard?.writeText)navigator.clipboard.writeText(query).then(()=>toast('Vehicle and labor description copied. Paste in Direct-Hit to search.','good')).catch(()=>toast('Direct-Hit opened. Search by the vehicle and service description.'));
  else toast('Direct-Hit opened. Search by the vehicle and service description.');
}
let busy=false;
async function addTime(button){
  if(busy)return;busy=true;
  try{
    const before=context(),row=button.closest('.nxe-edit-row'),input=row?.querySelector('[data-nxe-hours]'),name=row?.querySelector('[data-nxe-name]')?.value;
    if(!before.job||!input||input.disabled||!name)throw new Error('Open an editable hourly labor line first.');
    let raw='';try{raw=await navigator.clipboard.readText();}catch{}
    let hours=parseHours(raw);
    // Always confirm the exact hours. Never import arbitrary copied numbers or vehicle years.
    const confirmed=prompt('Confirm labor hours for '+name+' from Direct-Hit:',hours==null?'':String(hours));
    if(confirmed===null)return;
    hours=parseHours(confirmed);
    if(hours===null)throw new Error('Enter a valid positive labor time.');
    const after=context();
    if(!input.isConnected||input.disabled||before.shopId!==after.shopId||before.job.id!==after.job?.id)throw new Error('The job changed. Open the labor line again.');
    // Use the invoice editor’s own state, validation, totals, permissions and save queue.
    input.value=String(hours);input.dispatchEvent(new Event('input',{bubbles:true}));input.dispatchEvent(new Event('change',{bubbles:true}));
    toast('Labor hours entered. Review the invoice totals and save.','good');
  }catch(error){toast(error.message||'Could not import labor time.','bad');}finally{busy=false;}
}
document.addEventListener('click',e=>{const open=e.target.closest?.('[data-identifix-open-row]');if(open){e.preventDefault();openRow(open);return;}const add=e.target.closest?.('[data-identifix-add-row]');if(add){e.preventDefault();addTime(add);}},true);
})();
