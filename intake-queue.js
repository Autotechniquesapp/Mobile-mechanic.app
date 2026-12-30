(() => {
'use strict';

const DBKEY='mobile_mechanic_ai_approved_v7';
const sb=window.MobileMechanicSupabase;
if(!sb)return;
let intakeChannel=null;
let intakeChannelShop=null;
let queueRefreshPending=false;
const dashboardMarkup=new WeakMap();
let alertAudioArmed=false;
let queueInjecting=false;
let queuePollTimer=null;

function esc(v=''){return String(v).replace(/[&<>'\"]/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','\"':'&quot;'}[m]));}
function cache(){try{return JSON.parse(localStorage.getItem(DBKEY))||{};}catch{return {};}}
function shopId(){return cache().session?.shopId||null;}
function customerPhoneKey(value){const digits=String(value||'').replace(/\D/g,'');if(digits.length<10)return '';return digits.length>10?digits.slice(-10):digits;}
function customerEmailKey(value){return String(value||'').trim().toLowerCase();}
function sameCustomerIdentity(customer,phone,email){
  const phoneKey=customerPhoneKey(phone),emailKey=customerEmailKey(email);
  return Boolean((emailKey&&customerEmailKey(customer?.email)===emailKey)||(phoneKey&&customerPhoneKey(customer?.phone)===phoneKey));
}
function vehicleText(v={}){return [v.year,v.make,v.model,v.submodel].filter(Boolean).join(' ')||'Vehicle details pending';}
function phoneHref(value='',scheme='tel'){
  const raw=String(value||'').trim();
  const digits=raw.replace(/\D/g,'');
  if(digits.length<7)return '';
  const normalized=digits.length===10?`+1${digits}`:raw.replace(/[^+\d]/g,'');
  return `${scheme}:${encodeURIComponent(normalized)}`;
}
function intakePhoneMarkup(phone=''){
  const label=String(phone||'').trim();
  const call=phoneHref(label,'tel'),text=phoneHref(label,'sms');
  if(!call&&!text)return esc(label||'No phone');
  return `<span>${esc(label||'No phone')}</span><span class="list-actions" style="display:inline-flex;gap:6px;margin:0 0 0 8px;vertical-align:middle">${call?`<a class="btn btn-soft" style="padding:5px 8px;font-size:12px" href="${esc(call)}">Call</a>`:''}${text?`<a class="btn btn-soft" style="padding:5px 8px;font-size:12px" href="${esc(text)}">Text</a>`:''}</span>`;
}
function intakeAddressMarkup(i={}){
  const saved=String(i.address||i.current_location?.raw||'').trim();
  const coords=i.current_location||{};
  const lat=coords.lat??coords.latitude,lng=coords.lng??coords.lon??coords.longitude;
  const validCoords=lat!=null&&lng!=null&&Number.isFinite(Number(lat))&&Number.isFinite(Number(lng))&&Math.abs(Number(lat))<=90&&Math.abs(Number(lng))<=180;
  const destination=saved||(validCoords?`${Number(lat)},${Number(lng)}`:'');
  if(!destination)return 'No service location';
  const mapsUrl=`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(destination)}&travelmode=driving&dir_action=navigate`;
  return `<a href="${esc(mapsUrl)}" target="_blank" rel="noopener noreferrer" aria-label="Navigate to ${esc(destination)}" style="display:inline-flex;align-items:center;gap:6px;min-height:36px;color:#8acbff;text-decoration:underline;overflow-wrap:anywhere">${esc(destination)} <span aria-hidden="true">↗</span></a>`;
}
function intakeReceivedText(value=''){
  if(!value)return 'Intake received: date not available';
  try{return `Intake received: ${new Date(value).toLocaleString()}`;}catch{return 'Intake received: date not available';}
}
function notifyNewIntake(i={}){
  if(!('Notification' in window)||Notification.permission!=='granted')return;
  try{
    const title=`New intake: ${i.customer_name||'Customer'}`;
    const body=[vehicleText(i.vehicle||{}),i.phone].filter(Boolean).join(' • ');
    new Notification(title,{body,tag:`mma-intake-${i.id||Date.now()}`,renotify:true});
  }catch(err){console.warn('System intake notification unavailable',err);}
}
function notice(message,type=''){
  document.querySelector('.intake-queue-notice')?.remove();
  const d=document.createElement('div');d.className=`toast intake-queue-notice ${type}`;d.textContent=message;document.body.appendChild(d);setTimeout(()=>d.remove(),5200);
}
function armAudibleAlerts(){
  alertAudioArmed=true;
  try{
    if('speechSynthesis' in window){
      const u=new SpeechSynthesisUtterance('');u.volume=0;window.speechSynthesis.speak(u);
    }
  }catch{}
}
function speakNewCustomer(){
  try{navigator.vibrate?.([180,80,180]);}catch{}
  if(!('speechSynthesis' in window))return;
  try{
    window.speechSynthesis.cancel();
    const u=new SpeechSynthesisUtterance('New customer');
    u.rate=0.92;u.pitch=1;u.volume=1;u.lang='en-US';
    window.speechSynthesis.speak(u);
  }catch(err){console.warn('Spoken intake alert unavailable',err);}
}

async function pendingIntakes(sid=shopId()){
  if(!sid)return [];
  const {data,error}=await sb.from('intake_submissions').select('*').eq('shop_id',sid).eq('status','new').order('created_at',{ascending:false});
  if(error)throw error;return data||[];
}

async function pendingIntakeCount(sid=shopId()){
  if(!sid)return 0;
  const {count,error}=await sb.from('intake_submissions').select('id',{count:'exact',head:true}).eq('shop_id',sid).eq('status','new');
  if(error)throw error;return Number(count||0);
}

function renderQueueButton(count){
  if(!document.querySelector('.dash-head'))return;
  const existing=[...document.querySelectorAll('[data-production-intake-queue]')];
  existing.slice(1).forEach(el=>el.remove());
  let wrap=existing[0]||null;
  if(!wrap){
    wrap=document.createElement('button');
    wrap.type='button';wrap.dataset.productionIntakeQueue='1';
    wrap.className='priority-strip';
    wrap.style.width='100%';wrap.style.border='0';wrap.style.textAlign='left';wrap.style.cursor='pointer';
    const target=document.querySelector('.dash-status')||document.querySelector('.dashboard-grid');
    target?.insertAdjacentElement('afterend',wrap);
  }
  if(!wrap)return;
  if(wrap.dataset.intakeCount===String(count))return;
  wrap.innerHTML=`<span style="font-size:20px">📥</span><b>${count} Customer Intake${count===1?'':'s'} Waiting</b><span>Open intake queue ›</span>`;
  wrap.dataset.intakeCount=String(count);
}

function dashboardIntakeRoot(){
  return document.querySelector('[data-dashboard-intakes]');
}

function renderDashboardIntakes(root,count,items=[],message=''){
  const tile=document.querySelector('[data-dashboard-intake-count]');
  const total=root.querySelector('[data-dashboard-intake-total]');
  const list=root.querySelector('[data-dashboard-intake-list]');
  if(!tile||!total||!list)return;
  const label=count==null?'—':String(count);
  const markup=message?'<small class="muted">'+esc(message)+'</small>':items.length?items.map(i=>
    `<button type="button" class="ops-mini-job ops-intake-row" data-dashboard-intake-id="${esc(i.id)}"><div><b>${esc(i.customer_name||'Customer')}</b><span>${esc(vehicleText(i.vehicle||{}))}</span></div><small>${esc(window.MobileMechanicScheduleTime?.requestedLabel(i.availability)||i.availability||'No requested time')}</small></button>`
  ).join('')+(count>items.length?`<button type="button" class="ops-intake-more" data-dashboard-intake-all>View all ${count} intakes ›</button>`:''):'<small class="muted">Clear</small>';
  if(tile.querySelector('b').textContent!==label)tile.querySelector('b').textContent=label;
  if(total.textContent!==label)total.textContent=label;
  if(dashboardMarkup.get(list)!==markup){list.innerHTML=markup;dashboardMarkup.set(list,markup);}
  tile.dataset.intakeCount=count==null?'':label;
}

async function injectDashboardQueue(force=false){
  const sid=shopId(),root=dashboardIntakeRoot();
  if(!sid||(!root&&!document.querySelector('.dash-head'))||document.hidden)return;
  if(root&&root.dataset.intakeShop!==sid){
    root.dataset.intakeShop=sid;
    root.dataset.intakeLoaded='0';
    renderDashboardIntakes(root,null,[],'Loading…');
  }
  if(queueInjecting){if(force)queueRefreshPending=true;return;}
  if(root&&!force&&root.dataset.intakeLoaded==='1')return;
  queueInjecting=true;
  try{
    if(root){
      const [count,result]=await Promise.all([
        pendingIntakeCount(sid),
        sb.from('intake_submissions').select('id,customer_name,vehicle,availability,created_at').eq('shop_id',sid).eq('status','new').order('created_at',{ascending:false}).limit(3)
      ]);
      if(result.error)throw result.error;
      if(shopId()===sid&&dashboardIntakeRoot()===root){
        renderDashboardIntakes(root,count,result.data||[]);
        root.dataset.intakeLoaded='1';
      }
    }else{
      const count=await pendingIntakeCount(sid);
      if(shopId()===sid&&!dashboardIntakeRoot())renderQueueButton(count);
    }
  }catch(err){
    if(root&&shopId()===sid&&dashboardIntakeRoot()===root){
      renderDashboardIntakes(root,null,[],'Could not load intakes. Tap Open Intakes to retry.');
      root.dataset.intakeLoaded='1';
    }
    console.error('Could not load intake queue count',err);
  }finally{
    queueInjecting=false;
    const next=dashboardIntakeRoot();
    if(queueRefreshPending||next&&(next!==root||shopId()!==sid)){
      queueRefreshPending=false;
      setTimeout(()=>injectDashboardQueue(true),0);
    }
  }
}

async function refreshQueueOnResume(){
  if(document.hidden)return;
  await injectDashboardQueue(true);
  startRealtimeIntakeAlerts();
}

function startVisiblePolling(){
  if(queuePollTimer)return;
  queuePollTimer=setInterval(()=>{
    if(!document.hidden&&document.hasFocus()&&(dashboardIntakeRoot()||document.querySelector('.dash-head')))injectDashboardQueue(true);
  },60000);
}
function stopVisiblePolling(){
  if(queuePollTimer){clearInterval(queuePollTimer);queuePollTimer=null;}
}

function aiList(items=[]){return Array.isArray(items)&&items.length?`<ul style="margin:6px 0 0;padding-left:18px">${items.slice(0,6).map(x=>`<li style="margin:3px 0">${esc(typeof x==='string'?x:(x?.cause||x?.test||''))}</li>`).join('')}</ul>`:'';}
function partSearchTerm(part,vehicle={}){
  const api=window.MobileMechanicParts;
  if(api?.searchTerm)return api.searchTerm(part,vehicle);
  const name=typeof part==='string'?part:(part?.name||'');
  return [vehicle.year,vehicle.make,vehicle.model,vehicle.submodel,vehicle.engine,name].filter(Boolean).join(' ').trim()||name;
}
function partsLookupLinks(part,vehicle={}){
  const q=encodeURIComponent(partSearchTerm(part,vehicle));
  const links=[
    ['AutoZone Pro',`https://www.autozonepro.com/searchresult?searchText=${q}`],
    ["O'Reilly First Call",`https://www.firstcallonline.com/FirstCallOnline/search.html?search=${q}`],
    ['NAPA PROLink',`https://www.napaprolink.com/search?text=${q}`],
    ['Advance / Carquest',`https://my.advancepro.com/shop/search?searchTerm=${q}`],
    ['Google local availability',`https://www.google.com/search?q=${q}+near+me+available+today`]
  ];
  return `<div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:7px">${links.map(([name,url])=>`<a class="btn btn-soft" style="padding:6px 8px;font-size:12px" href="${esc(url)}" target="_blank" rel="noopener">Check ${esc(name)}</a>`).join('')}</div>`;
}
/*
 * Orderable parts are extracted by the shared catalog in parts-extraction.js,
 * which covers every repair category rather than the four no-start parts this
 * function used to hard-code. If that module failed to load, return nothing
 * rather than silently degrading to a starter-only parts list.
 */
function actionableParts(rows=[]){
  const api=window.MobileMechanicParts;
  if(!api?.extractParts)return [];
  return api.extractParts(rows);
}
function partsSuggestions(intake={},workup={},vehicle={}){
  const rows=Array.isArray(workup.parts_candidates)?workup.parts_candidates.slice(0,8):[];
  if(!rows.length)return'';
  const lookupParts=actionableParts(rows);
  const names=lookupParts.map(p=>p.name);
  const location=intake.address||intake.current_location?.raw||'';
  return `<div style="margin-top:9px;padding:9px;border:1px solid #39434e;background:#0b0f14;border-radius:9px"><b>Parts to inspect / may be needed</b>${aiList(rows)}${lookupParts.length?`<div style="margin-top:9px"><b>Parts availability search</b><p class="small muted" style="margin:4px 0 0">Open the supplier links, confirm fitment by VIN/engine, then quote the store price and availability.</p>${lookupParts.map(part=>`<div style="margin-top:8px;padding-top:8px;border-top:1px solid #26303a"><b>${esc(partSearchTerm(part,vehicle))}</b>${part.condition?`<div class="small muted" style="margin:3px 0 0">${esc(part.condition)}</div>`:''}${partsLookupLinks(part,vehicle)}</div>`).join('')}</div>${nearbyPartsMarkup(intake,names,location)}`:''}<p class="small muted" style="margin:7px 0 0">Do not order parts until testing confirms the failed component and the vehicle-specific fitment.</p></div>`;
}

/*
 * Mount point for the OpenStreetMap nearby-parts panel. open-map.js fills this
 * in via window.MobileMechanicMap so the mechanic sees the stores closest to
 * the customer's address right next to the parts the AI named.
 */
function nearbyPartsMarkup(intake={},partNames=[],location=''){
  if(!partNames.length)return'';
  return `<div style="margin-top:10px;padding-top:9px;border-top:1px solid #26303a" data-intake-parts-map="${esc(intake.id||'')}" data-parts-location="${esc(location)}" data-parts-names="${esc(partNames.join('|'))}"><b>Parts stores near the customer</b><p class="small muted" style="margin:4px 0 0">${location?`Searching around ${esc(location)}.`:'Add a service location to search around the customer.'} Call ahead to confirm stock before dispatch.</p></div>`;
}

function mountIntakePartsMaps(){
  const mapApi=window.MobileMechanicMap;
  if(!mapApi?.mount)return;
  document.querySelectorAll('[data-intake-parts-map]').forEach(el=>{
    if(el.dataset.partsMapReady==='1')return;
    el.dataset.partsMapReady='1';
    const parts=(el.dataset.partsNames||'').split('|').filter(Boolean);
    mapApi.mount(el,{location:el.dataset.partsLocation||'',parts});
  });
}
function laborSuggestions(workup={}){
  const rows=Array.isArray(workup.labor_suggestions)?workup.labor_suggestions.slice(0,8):[];
  if(!rows.length)return'';
  return `<div style="margin-top:9px;padding:9px;border:1px solid #39434e;background:#0b0f14;border-radius:9px"><b>⏱️ Labor guidance</b><div style="display:grid;gap:7px;margin-top:7px">${rows.map(x=>`<div><b>${esc(x?.operation||'Repair operation')}</b><div>${esc(x?.range||'Use vehicle-specific labor data')}</div>${x?.condition?`<div class="small muted">${esc(x.condition)}</div>`:''}</div>`).join('')}</div><p class="small muted" style="margin:7px 0 0">No billable time is added automatically. Confirm the failed part, exact vehicle configuration, labor source, and customer authorization first.</p></div>`;
}
function aiWorkupMarkup(i){
  const status=String(i.ai_status||'pending');
  const w=i.ai_workup||null;
  if(status==='complete'&&w){
    const causes=Array.isArray(w.likely_causes)?w.likely_causes.slice(0,5):[];
    const tests=Array.isArray(w.diagnostic_tests)?w.diagnostic_tests.slice(0,5):[];
    const safety=w.safety||{};
    return `<div style="margin-top:10px;border:1px solid #5c2227;background:#11161c;border-radius:10px;padding:10px">
      <div style="display:flex;justify-content:space-between;gap:8px;align-items:center;flex-wrap:wrap"><b style="color:#ff6b70">🤖 AI PRE-WORKUP</b><span class="badge red">PRELIMINARY</span></div>
      <p style="margin:7px 0 0"><b>Assessment:</b> ${esc(w.summary||'Preliminary assessment ready.')}</p>
      ${causes.length?`<div style="margin-top:7px"><b>Likely causes</b><ul style="margin:5px 0 0;padding-left:18px">${causes.map(c=>`<li style="margin:4px 0"><b>${esc(c.cause||'Possible cause')}</b>${c.likelihood?` <span class="muted">(${esc(c.likelihood)})</span>`:''}${c.why?` — ${esc(c.why)}`:''}</li>`).join('')}</ul></div>`:''}
      ${Array.isArray(w.first_checks)&&w.first_checks.length?`<div style="margin-top:7px"><b>First checks</b>${aiList(w.first_checks)}</div>`:''}
      ${tests.length?`<div style="margin-top:7px"><b>Confirmation tests</b><ul style="margin:5px 0 0;padding-left:18px">${tests.map(t=>`<li style="margin:4px 0"><b>${esc(t.test||'Test')}</b>${t.what_to_watch?` — watch for ${esc(t.what_to_watch)}`:''}${t.meaning?` <span class="muted">(${esc(t.meaning)})</span>`:''}</li>`).join('')}</ul></div>`:''}
      ${Array.isArray(w.do_not_overlook)&&w.do_not_overlook.length?`<div style="margin-top:7px"><b>Do not overlook</b>${aiList(w.do_not_overlook)}</div>`:''}
      ${partsSuggestions(i,w,i.vehicle||{})}
      ${laborSuggestions(w)}
      ${safety.note?`<div style="margin-top:8px;padding:7px 8px;border-left:3px solid #ef2a31;background:#1a1012;border-radius:6px"><b>Safety — ${esc(safety.level||'check')}:</b> ${esc(safety.note)}</div>`:''}
      ${w.source==='built_in'?'<div class="small" style="margin-top:8px;color:#ffb454"><b>Built-in fallback:</b> Paid AI did not run. '+esc(i.ai_error||'Provider unavailable')+'</div>':''}
      <p class="small muted" style="margin:8px 0 0">AI pre-workup only. Mechanic must verify the diagnosis before repair or estimate.</p>
    </div>`;
  }
  if(status==='processing')return `<div style="margin-top:9px;padding:9px;border:1px solid #303945;border-radius:9px"><b>🤖 AI pre-workup:</b> analyzing customer concern…</div>`;
  if(status==='error')return `<div style="margin-top:9px;padding:9px;border:1px solid #7a282d;background:#1a1012;border-radius:9px"><b>🤖 AI pre-workup could not finish.</b><div class="small muted" style="margin-top:4px">${esc(i.ai_error||'AI service error.')}</div><button class="btn btn-soft" style="margin-top:8px" data-retry-intake-ai="${esc(i.id)}">Retry AI Workup</button></div>`;
  return `<div style="margin-top:9px;padding:9px;border:1px solid #303945;border-radius:9px"><b>🤖 AI pre-workup:</b> queued for analysis… <button class="btn btn-soft" style="margin-left:6px" data-retry-intake-ai="${esc(i.id)}">Run Now</button></div>`;
}

function intakeVehicleDetails(v={}){
  const primary=[v.year,v.make,v.model,v.submodel||v.trim].filter(Boolean).join(' ')||'Vehicle details pending';
  const details=[];
  if(v.engine)details.push(`Engine: ${v.engine}`);
  if(v.vin)details.push(`VIN: ${v.vin}`);
  if(v.mileage)details.push(`Mileage: ${v.mileage}`);
  return {primary,details};
}
function intakeCard(i){
  const v=i.vehicle||{};
  const vehicle=intakeVehicleDetails(v);
  const when=i.created_at?new Date(i.created_at).toLocaleString():'';
  return `<div class="list-item" style="align-items:flex-start">
    <div class="list-icon">📥</div>
    <div class="list-main">
      <h3 style="margin:0 0 5px" role="link" tabindex="0" class="record-link" data-record-submission="${esc(i.id)}">${esc(i.customer_name||'Customer')}</h3>
      <div style="display:grid;gap:3px;margin-bottom:10px">
        <div><b>Phone:</b> ${intakePhoneMarkup(i.phone)}</div>
        <div><b>Received:</b> ${esc(intakeReceivedText(i.created_at).replace(/^Intake received:\s*/,''))}</div>
        <div><b>Address:</b> ${intakeAddressMarkup(i)}</div>
        ${i.email?`<div><b>Email:</b> ${esc(i.email)}</div>`:''}
      </div>
      <div style="padding:9px;border:1px solid #39434e;background:#0b0f14;border-radius:9px;margin-bottom:9px">
        <b>Vehicle</b>
        <div style="margin-top:4px">${esc(vehicle.primary)}</div>
        ${vehicle.details.length?`<div class="small muted" style="margin-top:3px">${vehicle.details.map(esc).join(' • ')}</div>`:''}
      </div>
      <div style="margin-bottom:8px"><b>Customer states:</b><br>${esc(i.customer_states||'No complaint entered')}</div>
      ${window.MobileMechanicRepairVideos?.markup(i)||''}
      <div style="padding:9px;border:1px solid #39434e;border-radius:9px">
        <b>Requested Date & Time</b>
        <div style="margin-top:4px">${esc(window.MobileMechanicScheduleTime?.requestedLabel(i.availability)||i.availability||'No requested date or time')}</div>
        ${when?`<div class="small muted" style="margin-top:3px">${esc(intakeReceivedText(i.created_at))}</div>`:''}
        <button class="btn btn-primary" style="margin-top:9px" data-convert-intake-calendar="${esc(i.id)}">📅 Add to Calendar</button>
      </div>
      <div class="list-actions" style="margin-top:10px"><button type="button" class="btn btn-soft" data-close-intake-modal>Close for Now</button><button type="button" class="btn btn-soft" data-delete-intake="${esc(i.id)}">Delete Intake</button></div>
    </div>
  </div>`;
}

async function openQueue(selectedId){
  const sid=shopId();if(!sid)return;
  try{
    const items=await pendingIntakes(sid);
    if(shopId()!==sid)return;
    if(selectedId)items.sort((a,b)=>Number(b.id===selectedId)-Number(a.id===selectedId));
    if(dashboardIntakeRoot())injectDashboardQueue(true);
    renderQueueButton(items.length);
    document.querySelector('.modal-backdrop')?.remove();
    const d=document.createElement('div');d.className='modal-backdrop';d.dataset.intakeQueueModal='1';
    d.innerHTML=`<div class="modal" style="max-width:880px"><div class="modal-head"><div><h2>Customer Intake Queue</h2><p class="small muted" style="margin:3px 0 0">Review the customer details, vehicle, concern, and requested appointment before adding it to the calendar. Close for Now keeps the intake waiting.</p></div><button class="close-btn" data-close-intake-modal>×</button></div><div class="list">${items.length?items.map(intakeCard).join(''):'<div class="customer-card" style="text-align:center"><h3>No waiting intakes</h3><p class="muted">New customer link submissions will appear here.</p></div>'}</div></div>`;
    document.body.appendChild(d);
    mountIntakePartsMaps();
  }catch(err){notice(err.message||'Could not open intake queue.','bad');}
}

async function retryAiWorkup(id,button){
  if(!id||button?.disabled)return;
  const original=button?.textContent||'Retry AI Workup';
  if(button){button.disabled=true;button.textContent='Analyzing…';}
  try{
    const {data,error}=await sb.functions.invoke('intake-ai-workup',{body:{intake_id:id}});
    if(error)throw new Error(error.message||'AI workup request failed.');
    if(data?.error)throw new Error(data.error);
    notice('AI pre-workup refreshed.','good');
    await openQueue();
  }catch(err){if(button){button.disabled=false;button.textContent=original;}notice(err.message||'AI workup failed.','bad');}
}

/*
 * The convert_intake_to_job RPC creates the customer, vehicle, and job, but the
 * job can come back without the intake's AI workup attached. Without it the
 * mechanic's work order opens blank and the whole pre-workup is lost at exactly
 * the moment it becomes useful. Backfill it here, preserving any work_order the
 * RPC already wrote.
 */
async function carryWorkupToJob(intakeId,jobId){
  const api=window.MobileMechanicParts;
  if(!jobId||!api?.hasDiagnosis)return false;
  try{
    const [{data:intake},{data:job}]=await Promise.all([
      sb.from('intake_submissions').select('ai_workup').eq('id',intakeId).maybeSingle(),
      sb.from('jobs').select('ai_workup').eq('id',jobId).maybeSingle()
    ]);
    const source=intake?.ai_workup;
    if(!api.hasDiagnosis(source))return false;
    if(api.hasDiagnosis(job?.ai_workup))return false;
    const merged={...source,work_order:job?.ai_workup?.work_order||undefined,carried_from_intake:intakeId};
    if(!merged.work_order)delete merged.work_order;
    const {error}=await sb.from('jobs').update({ai_workup:merged,updated_at:new Date().toISOString()}).eq('id',jobId);
    if(error)throw error;
    return true;
  }catch(err){console.warn('Could not carry AI workup to job',err);return false;}
}

/*
 * The conversion RPC intentionally owns customer/job creation. Before calling
 * it, align equivalent phone/email formatting with an existing customer in the
 * same shop so a returning customer is reused instead of inserted again.
 */
async function alignRepeatCustomerIdentity(intakeId){
  const sid=shopId();
  if(!sid)return false;
  const [intakeRes,customersRes]=await Promise.all([
    sb.from('intake_submissions').select('id,phone,email').eq('shop_id',sid).eq('id',intakeId).maybeSingle(),
    sb.from('customers').select('id,phone,email').eq('shop_id',sid)
  ]);
  if(intakeRes.error)throw intakeRes.error;
  if(customersRes.error)throw customersRes.error;
  const intake=intakeRes.data;
  if(!intake)return false;
  const match=(customersRes.data||[]).find(c=>sameCustomerIdentity(c,intake.phone,intake.email));
  if(!match)return false;
  const patch={};
  const intakePhone=customerPhoneKey(intake.phone),matchPhone=customerPhoneKey(match.phone);
  const intakeEmail=customerEmailKey(intake.email),matchEmail=customerEmailKey(match.email);
  if(intakePhone&&matchPhone===intakePhone&&match.phone!==intake.phone)patch.phone=match.phone;
  if(intakeEmail&&matchEmail===intakeEmail&&match.email!==intake.email)patch.email=match.email;
  if(!Object.keys(patch).length)return true;
  const {error}=await sb.from('intake_submissions').update({...patch,updated_at:new Date().toISOString()}).eq('shop_id',sid).eq('id',intakeId);
  if(error)throw error;
  return true;
}

async function confirmIntakeConversion(sid,id){
  if(shopId()!==sid)throw new Error('Shop session changed.');
  const {data:latest,error:readError}=await sb.from('intake_submissions').select('converted_job_id')
    .eq('shop_id',sid).eq('id',id).single();
  if(readError)throw readError;
  if(latest.converted_job_id)return latest.converted_job_id;
  await alignRepeatCustomerIdentity(id);
  const {data:jobId,error}=await sb.rpc('convert_schedule_intake_once',{p_shop_id:sid,p_intake_id:id});
  if(error)throw error;
  await carryWorkupToJob(id,jobId);
  return jobId;
}

async function convertIntakeToCalendar(id,button){
  const sid=shopId();
  if(!id||!sid||button.disabled)return;
  button.disabled=true;
  try{
    const {data:intake,error}=await sb.from('intake_submissions').select('*')
      .eq('shop_id',sid).eq('id',id).single();
    if(error||shopId()!==sid)throw new Error('This intake is unavailable.');
    const opened=window.MobileMechanicOpenSchedule?.({
      customerName:intake.customer_name,vehicle:intake.vehicle,phone:intake.phone,
      complaint:intake.customer_states,location:intake.address,currentLocation:intake.current_location,
      availability:intake.availability
    },{
      shopId:sid,intakeId:id,
      convert:()=>confirmIntakeConversion(sid,id)
    });
    if(!opened)throw new Error('Could not open the scheduling form.');
    const queue=document.querySelector('[data-intake-queue-modal]');
    const queueDisplay=queue?.style.display;
    if(queue)queue.style.display='none';
    opened.addEventListener('schedule-closed',()=>{
      if(opened.dataset.convertedJob){
        queue?.remove();
      }else if(queue){
        queue.style.display=queueDisplay;
        button.focus();
      }
    },{once:true});
  }catch{
    notice('Could not open this intake for scheduling. Try again.','bad');
  }finally{
    button.disabled=false;
  }
}
async function convertIntake(id,button){
  button.disabled=true;button.textContent='Converting…';
  try{
    const data=await confirmIntakeConversion(shopId(),id);
    notice('Customer, vehicle, and job created.','good');
    document.querySelector('.modal-backdrop')?.remove();
    const c=cache();
    if(c.session){c.session.activeJobId=data;localStorage.setItem(DBKEY,JSON.stringify(c));}
    location.hash='#jobs';location.reload();
  }catch(err){button.disabled=false;button.textContent='Convert to Job';notice(err.message||'Could not convert intake.','bad');}
}

async function deleteIntake(id,button){
  const sid=shopId();
  if(!id||!sid||button.disabled)return;
  if(!confirm('Permanently delete this intake? This cannot be undone. To keep it for later, choose Cancel and use Close for Now.'))return;
  button.disabled=true;
  try{
    const {data,error}=await sb.from('intake_submissions').delete().eq('id',id).eq('shop_id',sid).eq('status','new').select('id');
    if(error)throw error;
    if(!data?.length)throw new Error('This intake changed or could not be deleted. Refresh and try again.');
    notice('Intake deleted.','good');await openQueue();await injectDashboardQueue(true);
  }catch(err){button.disabled=false;notice(err.message||'Could not delete intake.','bad');}
}

function startRealtimeIntakeAlerts(){
  const sid=shopId();
  if(!sid){stopRealtimeIntakeAlerts();return;}
  if(intakeChannel&&intakeChannelShop===sid)return;
  stopRealtimeIntakeAlerts();
  intakeChannelShop=sid;
  intakeChannel=sb.channel(`shop-intakes-${sid}`)
    .on('postgres_changes',{event:'INSERT',schema:'public',table:'intake_submissions',filter:`shop_id=eq.${sid}`},payload=>{
      if(shopId()!==sid)return;
      const i=payload.new||{};
      notice(`📥 New customer intake: ${i.customer_name||'Customer'} — ${vehicleText(i.vehicle||{})}`,'good');
      notifyNewIntake(i);
      speakNewCustomer();
      injectDashboardQueue(true);
    })
    .on('postgres_changes',{event:'UPDATE',schema:'public',table:'intake_submissions',filter:`shop_id=eq.${sid}`},()=>{
      if(shopId()!==sid)return;
      injectDashboardQueue(true);
      if(document.querySelector('[data-intake-queue-modal]'))openQueue();
    })
    .on('postgres_changes',{event:'DELETE',schema:'public',table:'intake_submissions',filter:`shop_id=eq.${sid}`},()=>{
      if(shopId()===sid)injectDashboardQueue(true);
    })
    .subscribe(status=>{
      if(status==='CHANNEL_ERROR'||status==='TIMED_OUT')console.warn('Intake realtime notification unavailable:',status);
    });
}

function stopRealtimeIntakeAlerts(){
  if(intakeChannel){sb.removeChannel(intakeChannel);intakeChannel=null;}
  intakeChannelShop=null;
}

document.addEventListener('pointerdown',armAudibleAlerts,{once:true,capture:true});
document.addEventListener('keydown',armAudibleAlerts,{once:true,capture:true});
document.addEventListener('click',e=>{
  const preview=e.target.closest('[data-dashboard-intake-id],[data-dashboard-intake-all]');if(preview){e.preventDefault();openQueue(preview.dataset.dashboardIntakeId);return;}
  const q=e.target.closest('[data-production-intake-queue]');if(q){e.preventDefault();openQueue();return;}
  const close=e.target.closest('[data-close-intake-modal],[data-close-intake]');if(close){e.preventDefault();document.querySelector('[data-intake-queue-modal]')?.remove();return;}
  const del=e.target.closest('[data-delete-intake]');if(del){e.preventDefault();deleteIntake(del.dataset.deleteIntake,del);return;}
  const retry=e.target.closest('[data-retry-intake-ai]');if(retry){e.preventDefault();retryAiWorkup(retry.dataset.retryIntakeAi,retry);return;}
  const calendar=e.target.closest('[data-convert-intake-calendar]');if(calendar){e.preventDefault();convertIntakeToCalendar(calendar.dataset.convertIntakeCalendar,calendar);return;}
  const convert=e.target.closest('[data-convert-intake]');if(convert){e.preventDefault();convertIntake(convert.dataset.convertIntake,convert);return;}
},true);

let scheduled=false;
new MutationObserver(()=>{
  if(scheduled)return;scheduled=true;
  setTimeout(()=>{scheduled=false;if(!document.hidden){injectDashboardQueue();startRealtimeIntakeAlerts();}},100);
}).observe(document.documentElement,{subtree:true,childList:true});
window.addEventListener('hashchange',()=>setTimeout(refreshQueueOnResume,150));
window.addEventListener('focus',refreshQueueOnResume);
document.addEventListener('visibilitychange',()=>{if(document.hidden){stopVisiblePolling();}else{refreshQueueOnResume();startVisiblePolling();}});
window.addEventListener('beforeunload',()=>{stopVisiblePolling();stopRealtimeIntakeAlerts();});
setTimeout(()=>{refreshQueueOnResume();startVisiblePolling();},250);

})();

(() => {
  if (window.__MMAIntakeRepairLoaded) return;
  window.__MMAIntakeRepairLoaded = true;
  const s=document.createElement('script');
  s.src='intake-repair.js?v=20260914-share-card1&openIntakes=20261229&sharing=20261230';
  document.head.appendChild(s);
})();
