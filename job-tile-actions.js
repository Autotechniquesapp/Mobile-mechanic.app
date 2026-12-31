(() => {
'use strict';
const DBKEY='mobile_mechanic_ai_approved_v7';
const read=()=>{try{return JSON.parse(localStorage.getItem(DBKEY))||{};}catch{return {};}};
const write=db=>localStorage.setItem(DBKEY,JSON.stringify(db));
const esc=v=>String(v??'').replace(/[&<>'"]/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[m]));
const ic=name=>`<svg class="svg-icon" aria-hidden="true"><use href="#i-${name}"></use></svg>`;
const vehicleText=v=>[v?.year,v?.make,v?.model,v?.trim||v?.submodel].filter(Boolean).join(' ')||'Vehicle details pending';
function ensureStyles(){if(document.getElementById('jobTileActionsDarkStyles'))return;const s=document.createElement('style');s.id='jobTileActionsDarkStyles';s.textContent=`
[data-job-tile-actions-modal]{background:rgba(0,0,0,.78)!important;backdrop-filter:blur(6px);padding:14px!important;}
[data-job-tile-actions-modal] .modal{background:#07090c!important;color:#f7f7f8!important;border:1px solid rgba(239,42,49,.72)!important;box-shadow:0 22px 70px rgba(0,0,0,.7),0 0 0 1px rgba(239,42,49,.22)!important;max-height:92vh;overflow:auto;}
[data-job-tile-actions-modal] .modal-head{border-bottom:1px solid rgba(239,42,49,.35)!important;background:#0d1117!important;color:#fff!important;}
[data-job-tile-actions-modal] h2,[data-job-tile-actions-modal] h3,[data-job-tile-actions-modal] b{color:#fff!important;}
[data-job-tile-actions-modal] p,[data-job-tile-actions-modal] td{color:#d7dbe3!important;}
[data-job-tile-actions-modal] .job-banner,[data-job-tile-actions-modal] .work-card{background:#101319!important;color:#f7f7f8!important;border:1px solid rgba(239,42,49,.38)!important;border-radius:8px!important;}
[data-job-tile-actions-modal] .avatar{background:#ef2a31!important;color:#fff!important;}
[data-job-tile-actions-modal] .table-wrap{overflow:auto;border:1px solid rgba(255,255,255,.1)!important;border-radius:8px!important;background:#080a0f!important;}
[data-job-tile-actions-modal] table{width:100%;border-collapse:collapse;background:#080a0f!important;color:#f7f7f8!important;}
[data-job-tile-actions-modal] th,[data-job-tile-actions-modal] td{background:#080a0f!important;border-bottom:1px solid rgba(255,255,255,.08)!important;padding:10px;text-align:left;vertical-align:top;}
[data-job-tile-actions-modal] th{color:#ff5b61!important;width:38%;font-weight:800;}
[data-job-tile-actions-modal] .btn-soft{background:#171b22!important;color:#fff!important;border:1px solid rgba(255,255,255,.14)!important;}
[data-job-tile-actions-modal] .btn-primary{background:#ef2a31!important;color:#fff!important;border-color:#ef2a31!important;}
[data-job-tile-actions-modal] .btn-danger{background:#7f1117!important;color:#fff!important;border-color:#ef2a31!important;}
[data-job-tile-actions-modal] .btn-green{background:#167a3d!important;color:#fff!important;border-color:#22a35a!important;}
[data-job-tile-actions-modal] .close-btn{background:#171b22!important;color:#fff!important;border:1px solid rgba(255,255,255,.18)!important;}
.mma-completed-hidden{display:none!important;}
.mma-completed-section{margin-top:14px;background:#0d1117!important;border:1px solid rgba(239,42,49,.38)!important;border-radius:8px!important;padding:10px!important;color:#f7f7f8!important;}
.mma-completed-section summary{cursor:pointer;font-weight:900;color:#fff!important;list-style:none;display:flex;justify-content:space-between;gap:12px;align-items:center;}
.mma-completed-section summary::-webkit-details-marker{display:none;}
.mma-completed-section summary span{color:#ff5b61!important;font-weight:800;}
.mma-completed-list{display:grid;gap:8px;margin-top:10px;}
.mma-completed-job{width:100%;text-align:left;background:#080a0f!important;color:#f7f7f8!important;border:1px solid rgba(255,255,255,.12)!important;border-radius:8px!important;padding:10px!important;}
.mma-completed-job b{display:block;color:#fff!important;}
.mma-completed-job small{color:#b8c0cc!important;}
.mma-vehicle-card{display:grid;grid-template-columns:auto 1fr;gap:10px;align-items:start;background:#080a0f!important;border:1px solid rgba(239,42,49,.45)!important;border-radius:8px!important;padding:12px!important;margin-bottom:10px!important;}
.mma-vehicle-card[role="button"]{cursor:pointer!important;touch-action:manipulation;}
.mma-vehicle-card[role="button"]:focus,.mma-vehicle-card[role="button"]:active{outline:2px solid #ef2a31;outline-offset:2px;}
.mma-vehicle-icon{width:42px;height:42px;border-radius:8px;background:#ef2a31!important;color:#fff!important;display:grid;place-items:center;}
.mma-vehicle-main{min-width:0;}
.mma-vehicle-title{display:block;color:#fff!important;font-size:1.08rem!important;font-weight:900!important;line-height:1.25!important;margin-bottom:5px;}
.mma-vehicle-meta{display:flex;flex-wrap:wrap;gap:6px;}
.mma-vehicle-chip{background:#151922!important;border:1px solid rgba(255,255,255,.12)!important;color:#d7dbe3!important;border-radius:999px!important;padding:5px 8px!important;font-size:.86rem!important;}
[data-open-customer-intake]{cursor:pointer!important;touch-action:manipulation;position:relative;}
[data-open-customer-intake]:active{border-color:rgba(239,42,49,.8)!important;background:#11151b!important;}
.mma-clickable-name{cursor:pointer!important;text-decoration:underline;text-decoration-color:#ef2a31;text-underline-offset:3px;}
.mma-tech-intake{padding:12px!important}.mma-tech-intake h3{margin:0 0 8px!important;font-size:13px!important;text-transform:uppercase;letter-spacing:.04em}.mma-tech-concern{background:#080a0f;border:1px solid rgba(239,42,49,.35);border-radius:8px;padding:10px;margin-bottom:8px}.mma-tech-concern b{display:block;color:#ff5b61!important;font-size:11px;text-transform:uppercase;margin-bottom:4px}.mma-tech-concern p{margin:0!important;line-height:1.4!important}.mma-tech-grid{display:grid;grid-template-columns:1fr 1fr;gap:7px}.mma-tech-field{background:#080a0f;border:1px solid rgba(255,255,255,.1);border-radius:8px;padding:8px}.mma-tech-field b{display:block!important;font-size:10px!important;color:#9da6b1!important;text-transform:uppercase;margin-bottom:3px}.mma-tech-field span,.mma-tech-field a{font-size:12px;color:#fff!important;overflow-wrap:anywhere}.mma-tech-more{margin-top:8px;border-top:1px solid rgba(255,255,255,.08);padding-top:8px}.mma-tech-more summary{cursor:pointer;font-size:11px;color:#b8c0cc}.mma-tech-more .table-wrap{margin-top:8px}@media(max-width:620px){.mma-tech-grid{grid-template-columns:1fr}}
`;document.head.appendChild(s);}
function shop(){const db=read();return db.shops?.[db.session?.shopId]||null;}
function jobById(id){return shop()?.jobs?.find(j=>String(j.id)===String(id))||null;}
function customerById(id){return shop()?.customers?.find(c=>String(c.id)===String(id))||null;}
function customerJobs(customer){
  if(!customer)return [];
  const phone=phoneKey(customer.phone),email=String(customer.email||'').trim().toLowerCase();
  return (shop()?.jobs||[]).filter(job=>{
    if(String(job.customerId||'')===String(customer.id))return true;
    const jobPhone=phoneKey(job.phone||job.intake?.phone),jobEmail=String(job.email||job.intake?.email||'').trim().toLowerCase();
    return (phone.length===10&&jobPhone===phone)||(email&&jobEmail===email);
  }).sort((a,b)=>String(b.createdAt||b.updatedAt||'').localeCompare(String(a.createdAt||a.updatedAt||'')));
}
function phoneKey(value){const digits=String(value||'').replace(/\D/g,'');return digits.length>10?digits.slice(-10):digits;}
async function findCustomerIntake(customer){
  const sb=window.MobileMechanicSupabase,s=shop();
  if(!sb||!s?.id||!customer)return null;
  const {data,error}=await sb.from('intake_submissions')
    .select('id,customer_name,phone,email,address,current_location,availability,vehicle,customer_states,status,created_at,ai_workup')
    .eq('shop_id',s.id).order('created_at',{ascending:false}).limit(150);
  if(error)throw error;
  const phone=phoneKey(customer.phone),email=String(customer.email||'').trim().toLowerCase();
  return (data||[]).find(row=>{
    const rowPhone=phoneKey(row.phone),rowEmail=String(row.email||'').trim().toLowerCase();
    return (email&&rowEmail===email)||(phone.length===10&&rowPhone===phone);
  })||null;
}
function intakeModel(customer,intake){
  const v=intake?.vehicle||{},loc=window.MobileMechanicCustomerAddress?.destination(intake)||intake?.current_location?.raw||intake?.address||window.MobileMechanicCustomerAddress?.forCustomer(shop(),customer)||customer?.address||'';
  return {
    customerName:intake?.customer_name||customer?.name||'Customer',phone:intake?.phone||customer?.phone||'',email:intake?.email||customer?.email||'',
    vehicle:{year:v.year||'',make:v.make||'',model:v.model||'',trim:v.submodel||v.trim||'',engine:v.engine||'',drive:v.drivetrain||v.drive||'',vin:v.vin||'',plate:v.license_plate||v.plate||'',mileage:v.mileage||''},
    complaint:intake?.customer_states||'',availability:intake?.availability||'',location:loc,createdAt:intake?.created_at||'',status:'Customer Intake'
  };
}
function openSavedIntake(customer,intake,job){
  ensureStyles();close();const model=intakeModel(customer,intake),d=document.createElement('div');d.className='modal-backdrop';d.dataset.jobTileActionsModal='1';
  d.innerHTML=`<div class="modal" role="dialog" aria-modal="true" aria-label="Customer intake form"><div class="modal-head"><h2>${esc(model.customerName)}</h2><button class="close-btn" type="button" data-job-panel-close aria-label="Close">×</button></div><div class="job-banner" style="margin-bottom:10px"><div class="avatar">${esc(String(model.customerName||'C').split(/\s+/).map(x=>x[0]).join('').slice(0,2))}</div><div class="job-banner-main"><b>${esc(model.customerName)}</b><p>${esc(model.complaint||'No complaint entered')}</p></div><span class="badge ${job?'red':'orange'}">${esc(job?.status||'Intake')}</span></div>${window.MobileMechanicCustomerAddress?.markup(model.location)||''}${vehicleCard(model)}${compactIntake(model)}<div class="btn-row" style="margin-top:10px">${job?`<button class="btn btn-primary" data-job-panel-open="${esc(job.id)}">${ic('wrench')} Open Full Job</button><button class="btn btn-soft" data-job-panel-schedule="${esc(job.id)}">${ic('calendar')} ${job.scheduledStart?'Edit Time':'Schedule'}</button><button class="btn btn-danger" data-job-panel-delete="${esc(job.id)}">Delete Job</button>`:'<span class="badge orange">Saved intake only — no linked job yet</span>'}</div></div>`;
  document.body.appendChild(d);
}
function openCustomerRecord(customer){
  ensureStyles();close();const v=(customer?.vehicles||[])[0]||{},model={customerName:customer?.name||'Customer',phone:customer?.phone||'',email:customer?.email||'',vehicle:v,complaint:'',availability:'',location:window.MobileMechanicCustomerAddress?.forCustomer(shop(),customer)||customer?.address||'',status:'Customer Record'},d=document.createElement('div');d.className='modal-backdrop';d.dataset.jobTileActionsModal='1';
  d.innerHTML=`<div class="modal" role="dialog" aria-modal="true" aria-label="Customer record"><div class="modal-head"><h2>${esc(model.customerName)}</h2><button class="close-btn" type="button" data-job-panel-close aria-label="Close">×</button></div>${window.MobileMechanicCustomerAddress?.markup(model.location)||''}${vehicleCard(model)}<div class="work-card"><h3>Customer Intake Form</h3><p>No saved intake submission is attached to this customer yet.</p><div class="table-wrap"><table><tbody><tr><th>Phone</th><td>${esc(model.phone||'Not entered')}</td></tr><tr><th>Email</th><td>${esc(model.email||'Not entered')}</td></tr><tr><th>Address</th><td>${esc(model.location||'Not entered')}</td></tr></tbody></table></div></div></div>`;
  document.body.appendChild(d);
}
async function openCustomerIntake(id){
  const customer=customerById(id),jobs=customerJobs(customer);if(!customer)return toast('Customer not found.','bad');
  try{const intake=await findCustomerIntake(customer);if(intake){openSavedIntake(customer,intake,jobs[0]||null);return;}}catch(err){console.warn('Customer intake lookup failed',err);}
  if(jobs.length){openPanel(jobs[0].id);return;}
  openCustomerRecord(customer);
}
function scheduleEnd(start,j){const mins=Math.max(15,Math.round(Number(j.estimatedLaborHours||1)*60)+Number(j.travelMinutes||0)+Number(j.bufferMinutes??15));return new Date(new Date(start).getTime()+mins*60000);}
function scheduleWindow(j){if(!j?.scheduledStart)return j?.availability||j?.preferredTime||j?.preferredDate||'Schedule time not set';const start=new Date(j.scheduledStart),end=j.scheduledEnd?new Date(j.scheduledEnd):scheduleEnd(j.scheduledStart,j);return `${start.toLocaleDateString()} ${start.toLocaleTimeString([],{hour:'numeric',minute:'2-digit'})} - ${end.toLocaleTimeString([],{hour:'numeric',minute:'2-digit'})}`;}
function toast(msg,type='good'){document.querySelector('.toast')?.remove();const d=document.createElement('div');d.className=`toast ${type}`;d.textContent=msg;document.body.appendChild(d);setTimeout(()=>d.remove(),2700);}
function close(){document.querySelector('[data-job-tile-actions-modal]')?.remove();}
function setActive(id){const db=read();if(db.session){db.session.activeJobId=id;write(db);}}
function label(k){return String(k).replace(/([a-z0-9])([A-Z])/g,'$1 $2').replace(/[_-]+/g,' ').replace(/\b\w/g,c=>c.toUpperCase());}
function plain(v){if(v==null||v==='')return '';if(Array.isArray(v))return v.filter(x=>x!=null&&x!=='').map(x=>typeof x==='object'?JSON.stringify(x):String(x)).join(', ');if(typeof v==='object')return '';return String(v);}
function fieldRows(obj,skip=new Set(),prefix=''){
  if(!obj||typeof obj!=='object')return [];
  const rows=[];
  Object.entries(obj).forEach(([k,v])=>{
    if(skip.has(k)||k.startsWith('_'))return;
    if(v==null||v===''||(Array.isArray(v)&&!v.length))return;
    if(typeof v==='object'&&!Array.isArray(v)){Object.entries(v).forEach(([ck,cv])=>{const pv=plain(cv);if(pv)rows.push([`${prefix}${label(k)} ${label(ck)}`,pv]);});return;}
    const pv=plain(v);if(pv)rows.push([`${prefix}${label(k)}`,pv]);
  });
  return rows;
}
function intakeRows(j){
  const skip=new Set(['id','customerId','assignedTo','createdAt','updatedAt','completedAt','cancelledAt','deletedAt','status','estimate','invoice','approval','photos','receipts','carfax','findings']);
  const rows=[['Customer',j.customerName||j.name],['Phone',j.phone],['Email',j.email],['Vehicle',vehicleText(j.vehicle)],['Complaint / Request',j.complaint||j.concern||j.description],['Preferred Time',scheduleWindow(j)],['Location',j.location||j.address]].filter(([,v])=>v&&v!=='Vehicle details pending');
  fieldRows(j.intake||j.intakeForm||j.form||j.request||{},new Set()).forEach(r=>rows.push(r));
  fieldRows(j,skip).forEach(r=>{if(!rows.some(([a])=>a===r[0]))rows.push(r);});
  return rows.slice(0,60);
}
function vehicleCard(j,jobId=''){
  const v=j.vehicle||{};
  const chips=[
    v.engine&&`Engine: ${v.engine}`,
    v.mileage&&`Mileage: ${v.mileage}`,
    v.drive&&`Drive: ${v.drive}`,
    v.plate&&`Plate: ${v.plate}`,
    v.vin&&`VIN: ${v.vin}`
  ].filter(Boolean);
  const action=jobId?` role="button" tabindex="0" data-job-panel-open="${esc(jobId)}" aria-label="Open ${esc(vehicleText(v))} job"`:'';
  return `<div class="mma-vehicle-card"${action}><div class="mma-vehicle-icon">${ic('car')}</div><div class="mma-vehicle-main"><b class="mma-vehicle-title">${esc(vehicleText(v))}</b><div class="mma-vehicle-meta">${chips.length?chips.map(x=>`<span class="mma-vehicle-chip">${esc(x)}</span>`).join(''):'<span class="mma-vehicle-chip">Vehicle details pending</span>'}</div></div></div>`;
}
function nameClickedInTile(e,tile,j){
  const hit=e.target.closest('button,a,[role="button"],b,strong,span,h2,h3,h4,p,small');
  if(!hit||!j)return false;
  const txt=(hit.textContent||'').trim().toLowerCase();
  const name=String(j.customerName||j.name||'').trim().toLowerCase();
  return !!name && txt.includes(name);
}
function patchCustomerNames(){
  document.querySelectorAll('[data-open-job],.mmp-job-row[data-job]').forEach(el=>{
    const j=jobById(el.dataset.openJob||el.dataset.job);
    const name=String(j?.customerName||j?.name||'').trim();
    if(!name)return;
    el.querySelectorAll('b,strong,span,h2,h3,h4,p,small,button,a').forEach(n=>{
      if((n.textContent||'').trim().includes(name))n.classList.add('mma-clickable-name');
    });
  });
}
function patchCustomerTiles(){
  document.querySelectorAll('[data-open-customer-intake]').forEach(tile=>{
    if(tile.dataset.mmaCustomerTileBound==='1')return;tile.dataset.mmaCustomerTileBound='1';
    tile.setAttribute('aria-label',`Open ${customerById(tile.dataset.openCustomerIntake)?.name||'customer'} intake form`);
    tile.addEventListener('click',e=>{if(e.target.closest('button,a,input,select,textarea'))return;e.preventDefault();e.stopPropagation();openCustomerIntake(tile.dataset.openCustomerIntake);});
    tile.addEventListener('keydown',e=>{if(e.key!=='Enter'&&e.key!==' ')return;e.preventDefault();e.stopPropagation();openCustomerIntake(tile.dataset.openCustomerIntake);});
  });
}
function interactiveValue(k,v){const key=String(k||'').toLowerCase(),text=String(v||'');if(key==='phone'){const dial=text.replace(/[^+\d]/g,'');return dial?`<a href="tel:${esc(dial)}">${esc(text)}</a>`:esc(text);}if(key==='email'&&text.includes('@'))return `<a href="mailto:${encodeURIComponent(text)}">${esc(text)}</a>`;if(/location|address/.test(key))return `<a href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(text)}" target="_blank" rel="noopener">${esc(text)}</a>`;return esc(text);}
function intakeTable(j){const rows=intakeRows(j);if(!rows.length)return '<p>No intake answers saved on this job.</p>';return `<div class="table-wrap"><table class="estimate-table"><tbody>${rows.map(([k,v])=>`<tr><th>${esc(k)}</th><td>${interactiveValue(k,v)}</td></tr>`).join('')}</tbody></table></div>`;}
function compactIntake(j){
  const complaint=j?.complaint||j?.concern||j?.description||'No complaint entered';
  const phone=j?.phone||'',email=j?.email||'',loc=window.MobileMechanicCustomerAddress?.forJob(shop(),j)||j?.location||j?.address||'';
  const preferred=scheduleWindow(j);
  const phoneHref=phone?String(phone).replace(/[^0-9+]/g,''):'';
  return `<div class="work-card mma-tech-intake"><h3>Customer Intake</h3><div class="mma-tech-concern"><b>Customer says</b><p>${esc(complaint)}</p></div><div class="mma-tech-grid">
    <div class="mma-tech-field"><b>Phone</b>${phone?`<a href="tel:${esc(phoneHref)}">${esc(phone)}</a>`:'<span>Not entered</span>'}</div>
    <div class="mma-tech-field"><b>Service location</b>${loc?interactiveValue('address',loc):'<span>Not saved</span>'}</div>
    <div class="mma-tech-field"><b>Requested time</b><span>${esc(preferred)}</span></div>
    ${email?`<div class="mma-tech-field"><b>Email</b><span>${esc(email)}</span></div>`:''}
  </div>${window.MobileMechanicRepairVideos?.markup(j)||''}<details class="mma-tech-more"><summary>More intake details</summary>${intakeTable(j)}</details></div>`;
}
function isCompleted(j){return String(j?.status||'').toLowerCase()==='completed'||!!j?.completedAt;}
function completedJobs(){const s=shop();const seen=new Set(),out=[];[...(s?.completedJobs||[]),...(s?.jobs||[]).filter(isCompleted)].forEach(j=>{const id=String(j.id||'');if(id&&!seen.has(id)){seen.add(id);out.push(j);}});return out.sort((a,b)=>String(b.completedAt||b.updatedAt||b.createdAt||'').localeCompare(String(a.completedAt||a.updatedAt||a.createdAt||'')));}
function tileLabel(j){return `${j.customerName||'Customer'} - ${vehicleText(j.vehicle)}`;}
function renderCompletedSection(){
  const route=(location.hash||'#dashboard').replace('#','').split('?')[0]||'dashboard';
  if(!['jobs','dashboard','calendar'].includes(route))return;
  const jobs=completedJobs();
  const root=document.querySelector('.content')||document.getElementById('app')||document.body;
  document.querySelectorAll('[data-open-job],.mmp-job-row[data-job]').forEach(el=>{
    const id=String(el.dataset.openJob||el.dataset.job||'');
    const j=jobById(id);
    if(j&&isCompleted(j))el.classList.add('mma-completed-hidden');
  });
  const existing=document.querySelector('[data-mma-completed-section]');
  if(!jobs.length){existing?.remove();return;}
  const sig=jobs.map(j=>String(j.id)+':' + String(j.completedAt||j.status||'')).join('|');
  if(existing?.dataset.sig===sig)return;
  existing?.remove();
  const details=document.createElement('details');
  details.className='mma-completed-section';
  details.dataset.mmaCompletedSection='1';
  details.dataset.sig=sig;
  details.innerHTML=`<summary>Completed Jobs <span>${jobs.length}</span></summary><div class="mma-completed-list">${jobs.map(j=>`<button class="mma-completed-job" type="button" data-mma-completed-open="${esc(j.id)}"><b>${esc(tileLabel(j))}</b><small>${esc(j.completedAt?new Date(j.completedAt).toLocaleString():'Completed')}</small></button>`).join('')}</div>`;
  root.appendChild(details);
}
function removeCompletedFromActive(id){document.querySelectorAll(`[data-open-job="${CSS.escape(String(id))}"],.mmp-job-row[data-job="${CSS.escape(String(id))}"]`).forEach(el=>el.classList.add('mma-completed-hidden'));}
function openNativeJob(id){const tile=document.querySelector(`[data-open-job="${CSS.escape(String(id))}"]`);if(tile){tile.dataset.mmaNativeOpen='1';close();tile.click();setTimeout(()=>delete tile.dataset.mmaNativeOpen,0);return;}location.hash='#jobs';}
function openSchedule(id){close();let btn=document.querySelector(`[data-action="schedule-job"][data-job="${CSS.escape(String(id))}"]`);if(btn){btn.click();return;}location.hash='#calendar';setTimeout(()=>document.querySelector(`[data-action="schedule-job"][data-job="${CSS.escape(String(id))}"]`)?.click(),250);}
function markTileCompleted(id){document.querySelectorAll(`[data-open-job="${CSS.escape(String(id))}"],.mmp-job-row[data-job="${CSS.escape(String(id))}"]`).forEach(tile=>{tile.classList.add('completed');tile.querySelectorAll('.badge,small,span,b').forEach(n=>{if(/AI Pre-Workup|Scheduled|In Progress|Needs Time|Awaiting Approval|Job/i.test(n.textContent||''))n.textContent=(n.textContent||'').replace(/AI Pre-Workup|Scheduled|In Progress|Needs Time|Awaiting Approval|Job/i,'Completed');});});}
function dispatchPersistentAction(action,id){const button=document.createElement('button');button.type='button';button.hidden=true;button.dataset.action=action;button.dataset.job=String(id);document.body.appendChild(button);close();button.click();setTimeout(()=>button.remove(),0);}
function completeJob(id){if(!jobById(id))return toast('Job not found.','bad');dispatchPersistentAction('complete-job',id);}
function declineJob(id){if(!jobById(id))return toast('Job not found.','bad');const ok=window.confirm('Mark this job as customer declined? It will stay in the records but leave active work.');if(ok)dispatchPersistentAction('decline-job',id);}
function deleteJob(id){if(!jobById(id))return toast('Job not found.','bad');const ok=window.confirm('Delete this job permanently? This cannot be undone.');if(ok)dispatchPersistentAction('delete-job',id);}
function maps(j){const loc=window.MobileMechanicCustomerAddress?.forJob(shop(),j)||j?.location||j?.address||'';if(!loc)return toast('No location saved.','bad');window.open(`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(loc)}`,'_blank','noopener');}
function openPanel(id){ensureStyles();const j=jobById(id);if(!j)return;setActive(j.id);close();const done=j.status==='Completed';const d=document.createElement('div');d.className='modal-backdrop';d.dataset.jobTileActionsModal='1';d.innerHTML=`<div class="modal" role="dialog" aria-modal="true" aria-label="Job intake and options"><div class="modal-head"><h2>${esc(j.customerName||'Customer Intake')}</h2><button class="close-btn" type="button" data-job-panel-close aria-label="Close">×</button></div><div class="job-banner" style="margin-bottom:10px"><div class="avatar">${esc(String(j.customerName||'J').split(/\s+/).map(x=>x[0]).join('').slice(0,2))}</div><div class="job-banner-main"><b class="mma-clickable-name" role="button" tabindex="0" data-job-panel-customer="${esc(j.customerId||'')}">${esc(j.customerName||'Customer')}</b><p>${esc(j.complaint||j.concern||j.description||'No complaint entered')}</p></div><span class="badge ${done?'green':'red'}">${esc(j.status||'Job')}</span></div>${vehicleCard(j,j.id)}${compactIntake(j)}<div class="btn-row" style="margin-top:10px"><button class="btn btn-primary" data-job-panel-open="${esc(j.id)}">${ic('wrench')} Open Full Job</button><button class="btn btn-soft" data-job-panel-schedule="${esc(j.id)}">${ic('calendar')} ${j.scheduledStart?'Edit Time':'Schedule'}</button><button class="btn btn-soft" data-job-panel-findings="${esc(j.id)}">Findings</button><button class="btn btn-soft" data-job-panel-estimate="${esc(j.id)}">${ic('money')} Estimate</button><button class="btn btn-soft" data-job-panel-maps="${esc(j.id)}">Google Maps</button>${done?'<span class="badge green">Already completed</span>':`<button class="btn btn-green" data-job-panel-complete="${esc(j.id)}">${ic('check')} Complete</button>`}<button class="btn btn-soft" data-job-panel-decline="${esc(j.id)}">Customer Declined</button><button class="btn btn-danger" data-job-panel-delete="${esc(j.id)}">Delete Job</button></div></div>`;document.body.appendChild(d);}
function patchLabels(){document.querySelectorAll('[data-open-job],[data-job]').forEach(el=>{const id=el.dataset.openJob||el.dataset.job,j=jobById(id);if(!j)return;el.querySelectorAll('b,small').forEach(node=>{if(node.textContent&&!node.textContent.includes('Vehicle details pending'))return;node.textContent=node.textContent.replace('Vehicle details pending',vehicleText(j.vehicle));});});}
document.addEventListener('click',e=>{const customerTile=e.target.closest?.('[data-open-customer-intake]');if(customerTile){const nested=e.target.closest('button,a,input,select,textarea');if(!nested||nested===customerTile){e.preventDefault();e.stopImmediatePropagation();openCustomerIntake(customerTile.dataset.openCustomerIntake);return;}}const completedOpen=e.target.closest('[data-mma-completed-open]');if(completedOpen){e.preventDefault();openPanel(completedOpen.dataset.mmaCompletedOpen);return;}const closeBtn=e.target.closest('[data-job-panel-close]');if(closeBtn||e.target.matches('[data-job-tile-actions-modal]')){e.preventDefault();close();return;}const customer=e.target.closest('[data-job-panel-customer]');if(customer){e.preventDefault();e.stopPropagation();const id=customer.dataset.jobPanelCustomer;if(id)openCustomerIntake(id);return;}const del=e.target.closest('[data-job-panel-delete]');if(del){e.preventDefault();deleteJob(del.dataset.jobPanelDelete);return;}const decline=e.target.closest('[data-job-panel-decline]');if(decline){e.preventDefault();declineJob(decline.dataset.jobPanelDecline);return;}const complete=e.target.closest('[data-job-panel-complete]');if(complete){e.preventDefault();completeJob(complete.dataset.jobPanelComplete);return;}const schedule=e.target.closest('[data-job-panel-schedule]');if(schedule){e.preventDefault();openSchedule(schedule.dataset.jobPanelSchedule);return;}const mapsBtn=e.target.closest('[data-job-panel-maps]');if(mapsBtn){e.preventDefault();maps(jobById(mapsBtn.dataset.jobPanelMaps));return;}const full=e.target.closest('[data-job-panel-open],[data-job-panel-estimate]');if(full){e.preventDefault();openNativeJob(full.dataset.jobPanelOpen||full.dataset.jobPanelEstimate);return;}const findings=e.target.closest('[data-job-panel-findings]');if(findings){e.preventDefault();setActive(findings.dataset.jobPanelFindings);close();location.hash='#findings';return;}const tile=e.target.closest('[data-open-job],.mmp-job-row[data-job]');if(tile&&!tile.dataset.mmaNativeOpen){const id=tile.dataset.openJob||tile.dataset.job;const j=jobById(id);const control=e.target.closest('button,a,input,select,textarea');const nestedControl=control&&control!==tile;if(nameClickedInTile(e,tile,j)||!nestedControl){e.preventDefault();e.stopImmediatePropagation();openNativeJob(id);return;}}},true);
document.addEventListener('keydown',e=>{const customerLink=e.target.closest?.('[data-job-panel-customer],[data-job-panel-open]');if(customerLink&&(e.key==='Enter'||e.key===' ')){e.preventDefault();customerLink.click();return;}const customerTile=e.target.closest?.('[data-open-customer-intake]');if(customerTile&&(e.key==='Enter'||e.key===' ')&&(!e.target.closest('button,a,input,select,textarea')||e.target===customerTile)){e.preventDefault();openCustomerIntake(customerTile.dataset.openCustomerIntake);return;}const tile=e.target.closest?.('[data-open-job],.mmp-job-row[data-job]');if(tile&&(e.key==='Enter'||e.key===' ')){e.preventDefault();openPanel(tile.dataset.openJob||tile.dataset.job);}},true);let patchTimer=0;
function schedulePatch(){clearTimeout(patchTimer);patchTimer=setTimeout(()=>{patchLabels();patchCustomerNames();patchCustomerTiles();renderCompletedSection();},180);}
const appRoot=document.getElementById('app')||document.body;
new MutationObserver(schedulePatch).observe(appRoot,{subtree:true,childList:true});
window.addEventListener('hashchange',schedulePatch);
window.addEventListener('load',schedulePatch);
schedulePatch();
})();



