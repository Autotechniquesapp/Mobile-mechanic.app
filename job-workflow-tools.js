(() => {
'use strict';
const DBKEY='mobile_mechanic_ai_approved_v7';
const sb=window.MobileMechanicSupabase;
let loadingInvoice=false;
let recognition=null;
let listening=false;

function read(){try{return JSON.parse(localStorage.getItem(DBKEY)||'{}');}catch{return {};}}
function write(db){try{localStorage.setItem(DBKEY,JSON.stringify(db));}catch{}}
function context(){const db=read(),sid=db.session?.shopId,shop=sid?db.shops?.[sid]:null,job=shop?.jobs?.find?.(j=>String(j.id)===String(db.session?.activeJobId))||null,user=shop?.users?.find?.(u=>String(u.id)===String(db.session?.userId))||null,customer=shop?.customers?.find?.(c=>String(c.id)===String(job?.customerId||job?.customer_id||''))||null;return {db,sid,shop,job,user,customer};}
function canManagePayments(){const {user}=context();return ['owner','shop_owner','manager','service_writer'].includes(String(user?.role||''));}
function route(){return (location.hash||'#login').slice(1).split('?')[0];}
function esc(v=''){return String(v??'').replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));}
function toast(msg,type=''){const d=document.createElement('div');d.className=`toast ${type}`;d.textContent=msg;document.body.appendChild(d);setTimeout(()=>d.remove(),2800);}
function hideSecondOpinion(){document.querySelectorAll('[data-route="ai-second"],[data-action="second-opinion"]').forEach(el=>el.remove());if(route()==='ai-second')location.hash='#jobs';}
function injectCss(){if(document.getElementById('simple-job-payment-style'))return;const s=document.createElement('style');s.id='simple-job-payment-style';s.textContent=`
[data-route="ai-second"],[data-action="second-opinion"]{display:none!important}
body.mma-simple-payment .jwo-ai-wrap,
body.mma-simple-payment [data-job-paperwork]{display:none!important}
body.mma-simple-payment:has([data-next-invoice]) .jwo-quick,
body.mma-simple-payment:has([data-next-invoice]) [data-jwo-section="parts"],
body.mma-simple-payment:has([data-next-invoice]) [data-jwo-section="work"],
body.mma-simple-payment:has([data-next-invoice]) .jwo-totals,
body.mma-simple-payment:has([data-next-invoice]) .jwo-fin{display:none!important}
body.mma-simple-payment .mma-hide-on-payment,
body.mma-simple-payment .work-white{display:none!important}
body.mma-simple-payment .jwo{box-shadow:none;border-color:#303841}
.jwt-supplier-card{background:#0a0e13;border:1px solid #303841;border-radius:10px;padding:11px;margin-top:8px}.jwt-supplier-title{display:flex;justify-content:space-between;gap:8px;align-items:flex-start;flex-wrap:wrap}.jwt-supplier-title b{font-size:12px}.jwt-supplier-title span{font-size:10px;color:#8e99a5}.jwt-supplier-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:7px;margin-top:9px}.jwt-supplier{display:block;text-decoration:none;background:#111820;border:1px solid #39434d;border-radius:9px;padding:9px;color:#fff}.jwt-supplier b,.jwt-supplier span{display:block}.jwt-supplier b{font-size:12px}.jwt-supplier span{font-size:9px;color:#9aa4b0;margin-top:3px}.jwt-note{margin:9px 0 0;font-size:9px;color:#8e99a5;line-height:1.4}@media(max-width:620px){.jwt-supplier-grid{grid-template-columns:1fr}}
`;document.head.appendChild(s);}
function loadInvoice(){if(window.__MMASimpleJobPaymentLoaded||loadingInvoice)return;if(window.__MMANextInvoiceInitialized){window.__MMASimpleJobPaymentLoaded=true;return;}if([...document.scripts].some(s=>s.getAttribute('src')?.split('?')[0]==='next-invoice.js'))return;loadingInvoice=true;const s=document.createElement('script');s.src='next-invoice.js?v=20261030-tax-guard1&paid=20261103&payments=20261107&invoice=20261114-original-reuse1&quick=20261230&customerAddress=20261231';s.dataset.simpleJobPayment='1';s.onload=()=>{window.__MMASimpleJobPaymentLoaded=true;loadingInvoice=false;setTimeout(simplifyJobPayment,0);};s.onerror=()=>{loadingInvoice=false;};document.head.appendChild(s);}
function paymentActionRow(work){const shell=work?.parentElement;if(!shell)return null;const rows=[...shell.querySelectorAll(':scope > .btn-row')];return rows.find(row=>row.querySelector('[data-route="findings"],[data-route="service-info"],[data-action="ask-vehicle"],[data-route="ai-second"]'))||null;}
function simplifyJobPayment(){hideSecondOpinion();injectCss();const work=document.querySelector('[data-job-work-order]');if(!work||!canManagePayments()){document.body.classList.remove('mma-simple-payment');return;}document.body.classList.add('mma-simple-payment');const title=document.querySelector('.page-title h2');if(title)title.textContent='Repair Order & Invoice';const sub=title?.parentElement?.querySelector('p');if(sub)sub.textContent='Edit charges, tax, travel and deposits directly; no checklists.';document.querySelector('.jwo-ai-wrap')?.classList.add('mma-hide-on-payment');paymentActionRow(work)?.classList.add('mma-hide-on-payment');loadInvoice();}
function locationText(job,customer){const loc=job?.serviceAddress||job?.service_address||job?.address||job?.jobAddress||job?.job_address||job?.location?.address||customer?.serviceAddress||customer?.service_address||customer?.address||'';if(typeof loc==='string'&&loc.trim())return loc.trim();const lat=job?.lat??job?.latitude??job?.location?.lat??customer?.lat??customer?.latitude,lng=job?.lng??job?.longitude??job?.location?.lng??customer?.lng??customer?.longitude;return Number.isFinite(Number(lat))&&Number.isFinite(Number(lng))?`${Number(lat)},${Number(lng)}`:'';}
function mapUrl(name,where){const q=where?`${name} near ${where}`:name;return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`;}
function supplierMarkup(where){const names=['AutoZone','O’Reilly Auto Parts','NAPA Auto Parts','Advance Auto Parts','Dealership Parts'];return `<div class="jwt-supplier-grid">${names.map(name=>`<a class="jwt-supplier" href="${esc(mapUrl(name,where))}" target="_blank" rel="noopener"><b>${esc(name)}</b><span>Find / call / navigate in Google Maps</span></a>`).join('')}</div>`;}
function mountFindingsSuppliers(){const title=document.querySelector('.page-title h2');if(!title||!/Technician Findings/i.test(title.textContent||'')||document.querySelector('[data-jwt-suppliers]'))return;const {job,customer}=context();if(!job)return;injectCss();const where=locationText(job,customer),card=document.createElement('div');card.className='jwt-supplier-card';card.dataset.jwtSuppliers='1';card.innerHTML=`<div class="jwt-supplier-title"><b>Nearby Parts Suppliers</b><span>${where?`Around ${esc(where)}`:'Uses Google Maps near your current area.'}</span></div>${supplierMarkup(where)}<p class="jwt-note">Live inventory/pricing still requires a supplier integration. These shortcuts only find the store, phone, hours, and directions.</p>`;document.querySelector('.work-white')?.appendChild(card);}
function speechSupported(){return !!(window.SpeechRecognition||window.webkitSpeechRecognition);}
function findingTextarea(){return document.querySelector('#findingText,[data-jwt-findings]');}
function setVoiceButton(on){listening=on;const b=document.querySelector('[data-action="voice-findings"]');if(b){b.classList.toggle('live',on);b.textContent=on?'■ Stop Dictation':'🎤 Dictate Findings';}}
async function saveFindings(text,{quiet=false}={}){const {db,sid,shop,job}=context();if(!job)return;job.findings=text;if(shop&&sid){db.shops[sid]=shop;write(db);}if(sb&&job.id){try{const r=await sb.from('jobs').update({findings:text,updated_at:new Date().toISOString()}).eq('id',job.id).eq('shop_id',sid);if(r.error)throw r.error;if(!quiet)toast('Findings saved.','good');}catch(err){if(!quiet)toast(err?.message||'Could not save findings.','bad');}}}
function startVoiceFindings(){if(!speechSupported())return toast('Voice dictation is not supported in this browser.','bad');if(listening){try{recognition?.stop();}catch{}return;}const box=findingTextarea();if(!box)return;const SR=window.SpeechRecognition||window.webkitSpeechRecognition;recognition=new SR();recognition.continuous=true;recognition.interimResults=false;recognition.lang='en-US';let base=box.value?.trim()||'';recognition.onstart=()=>setVoiceButton(true);recognition.onerror=e=>{setVoiceButton(false);toast(e.error==='not-allowed'?'Microphone permission is blocked.':`Voice error: ${e.error||'unknown'}`,'bad');};recognition.onend=()=>setVoiceButton(false);recognition.onresult=ev=>{let text='';for(let i=ev.resultIndex;i<ev.results.length;i++)if(ev.results[i].isFinal)text+=(text?' ':'')+(ev.results[i][0]?.transcript?.trim()||'');if(!text)return;base=[base,text].filter(Boolean).join(base?'. ':'');box.value=base;box.dispatchEvent(new Event('input',{bubbles:true}));saveFindings(base,{quiet:true});};try{recognition.start();}catch(err){setVoiceButton(false);toast(err?.message||'Could not start microphone.','bad');}}
function run(){hideSecondOpinion();injectCss();if(document.querySelector('[data-job-work-order]'))simplifyJobPayment();else document.body.classList.remove('mma-simple-payment');mountFindingsSuppliers();}

document.addEventListener('click',e=>{const voice=e.target.closest?.('[data-action="voice-findings"]');if(voice){e.preventDefault();e.stopImmediatePropagation();startVoiceFindings();}},true);
new MutationObserver(()=>setTimeout(run,0)).observe(document.documentElement,{childList:true,subtree:true});
window.addEventListener('hashchange',()=>{try{recognition?.stop();}catch{}setTimeout(run,80);});
setTimeout(run,500);
})();

