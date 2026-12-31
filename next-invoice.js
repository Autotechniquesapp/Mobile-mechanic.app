(() => {
'use strict';
if(window.__MMANextInvoiceInitialized)return;
window.__MMANextInvoiceInitialized=true;
const sb=window.MobileMechanicSupabase;
const DBKEY='mobile_mechanic_ai_approved_v7';
let state=null,mounting=false,squareDraft=null,squareBusy=false,tapBusy=false,tapRequested=null,saving=false,saveQueue=Promise.resolve(),importRows=[],importContext=null,importBusy=false;

function read(){try{return JSON.parse(localStorage.getItem(DBKEY)||'{}');}catch{return {};}}
function context(){const db=read(),sid=db.session?.shopId,shop=sid?db.shops?.[sid]:null,job=shop?.jobs?.find?.(j=>String(j.id)===String(db.session?.activeJobId))||null;return {db,sid,shop,job};}
function canManagePayments(){const {db,shop}=context(),user=shop?.users?.find?.(row=>String(row.id)===String(db.session?.userId));return ['owner','shop_owner','manager','service_writer'].includes(String(user?.role||''));}
function esc(v=''){return String(v??'').replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));}
function money(v){return new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(Number(v||0));}
function toast(msg,type=''){document.querySelector('.next-estimate-toast')?.remove();const d=document.createElement('div');d.className=`toast next-estimate-toast ${type}`;d.textContent=msg;document.body.appendChild(d);setTimeout(()=>d.remove(),3600);}
function shopRate(){return Number(context().shop?.settings?.laborRate||75);}
function pricing(){const s=context().shop||{};return {laborRate:Number(s.settings?.laborRate||s.laborRate||75),partsMarkup:Number(s.settings?.partsMarkup||s.partsMarkup||0),taxRate:Number(s.settings?.taxRate||s.taxRate||0),travelFee:Number(s.settings?.travelFee||s.travelFee||0)};}
function roundMoney(v){return Math.round((Number(v)||0)*100)/100;}
function blank(){return {status:'draft',parts:[],labor:[],tax_rate:0,tax_enabled:false,travel_fee:0,travel_enabled:false,deposit_mode:'none',deposit_amount:null,deposit_percent:null};}
function partAmount(item){const p=window.MobileMechanicPricing;try{const r=p?.partAmount?.(item,pricing());if(r&&!r.estimated&&Number.isFinite(Number(r.amount)))return Number(r.amount);}catch{}const raw=item?.amount??item?.price??item?.cost;const n=Number(raw);return raw!==null&&raw!==undefined&&raw!==''&&Number.isFinite(n)&&n>=0?n:null;}
function laborFromWork(item){if(item?.flat_fee)return {name:String(item.name||'Labor'),flat_fee:true,hours:null,rate:null,amount:roundMoney(item.amount??0)};const rate=Number(item?.rate??shopRate()),hours=item?.hours??null;const p=window.MobileMechanicPricing;let amount=null;try{const r=p?.laborAmount?.(item,pricing());if(r&&!r.estimated&&Number.isFinite(Number(r.amount)))amount=Number(r.amount);}catch{}if(amount===null&&hours!==null&&hours!==''&&Number.isFinite(Number(hours)))amount=roundMoney(Number(hours)*rate);return {name:String(item?.name||'Labor'),hours,rate,amount};}
function seedFromWorkOrder(wo){const defaults=blank();const parts=(wo.parts||[]).map(x=>{const amount=partAmount(x),quantity=Math.max(1,Number(x?.quantity)||1);return {name:String(x?.name||'Part'),amount,quantity,unit_price:amount===null?null:roundMoney(amount/quantity)};}).filter(x=>x.amount!==null&&x.amount>=0);const labor=(wo.work||[]).map(laborFromWork).filter(x=>x.amount!==null&&x.amount>=0);return {...defaults,parts,labor};}
async function load(job){
  if(!sb||!job?.id)return blank();
  const {sid}=context();
  const {data,error}=await sb.from('jobs').select('ai_workup,customer_id').eq('id',job.id).eq('shop_id',sid).maybeSingle();if(error)throw error;
  const wo=data?.ai_workup?.work_order||{};
  const saved=wo.additional_estimate||wo.next_invoice||null;
  const n=structuredClone(saved?{...blank(),...saved}:seedFromWorkOrder(wo));
  n.parts=Array.isArray(n.parts)?n.parts:[];n.labor=Array.isArray(n.labor)?n.labor:[];
  n.parts=n.parts.map(x=>{const quantity=Math.max(1,Number(x.quantity)||1),amount=x.amount===null||x.amount===undefined?null:roundMoney(x.amount);return {...x,quantity,amount,unit_price:x.unit_price===null||x.unit_price===undefined?(amount===null?null:roundMoney(amount/quantity)):roundMoney(x.unit_price)};});
  n.labor=n.labor.map(x=>{const row={...x,flat_fee:!!x.flat_fee,hours:x.hours??null,rate:x.flat_fee?null:Number(x.rate||shopRate()),amount:x.amount??null};recalc(row);return row;});
  n.tax_rate=Math.max(0,Number(n.tax_rate??0)||0);
  n.travel_fee=Math.max(0,roundMoney(n.travel_fee??0));
  n.tax_enabled=n.tax_enabled===true;
  n.travel_enabled=n.travel_enabled===true;
  n.deposit_mode=['none','fixed','percent'].includes(n.deposit_mode)?n.deposit_mode:Number(n.deposit_amount)>0?'fixed':'none';
  const {shop}=context();
  const customerId=data?.customer_id||job?.customerId||job?.customer_id;
  const localCustomer=shop?.customers?.find?.(x=>String(x.id)===String(customerId));
  n.recipient_email=String(n.recipient_email||job?.email||localCustomer?.email||'').trim();
  if(!n.recipient_email&&customerId){
   try{
    const {data:customer,error:emailError}=await sb.from('customers').select('email')
     .eq('shop_id',sid).eq('id',customerId).maybeSingle();
    if(!emailError)n.recipient_email=String(customer?.email||'').trim();
   }catch{} // Customer email can still be entered manually.
  }
  return n;
}
// Reuse the original billed invoice before opening a second, empty billing record.
// The original may predate the additional-work editor and have a different source tag.
async function loadSquareDraft(job){
 if(!sb||!job?.id)return null;
 const {sid}=context();
 const {data,error}=await sb.from('invoices').select('*').eq('job_id',job.id).eq('shop_id',sid).order('created_at',{ascending:false}).limit(100);
 if(error)throw error;
 const rows=(data||[]).filter(row=>!['void','canceled','cancelled'].includes(String(row.status||'').toLowerCase())
   && (row.payment_processor==='square'||row.processor_metadata?.square_invoice_id||row.processor_metadata?.payment_link_id
     ||['additional_work_estimate','square_import'].includes(row.processor_metadata?.source)));
 // A published/draft Square invoice or checkout link always takes precedence;
 // otherwise an older local draft could generate a second payment request.
 const squareLinked=rows.find(row=>row.processor_metadata?.square_invoice_id);
 if(squareLinked)return squareLinked;
 const checkoutLinked=rows.find(row=>row.processor_metadata?.payment_link_id);
 if(checkoutLinked)return checkoutLinked;
 const original=rows.find(row=>row.processor_metadata?.source!=='additional_work_estimate'
   && Array.isArray(row.line_items)&&row.line_items.length>0);
 return original||rows.find(row=>row.processor_metadata?.source==='additional_work_estimate'
   && Array.isArray(row.line_items)&&row.line_items.length>0)
   ||rows.find(row=>Array.isArray(row.line_items)&&row.line_items.length>0)
   ||rows.find(row=>row.processor_metadata?.source==='additional_work_estimate')||null;
}
// A local invoice can exist without a matching AI work-order estimate. Its saved
// line items are the source of truth: never show $0 and offer to bill them again.
function stateFromExistingInvoice(current,invoice){
 if(!invoice||!Array.isArray(invoice.line_items)||!invoice.line_items.length)return current;
 const parts=[],labor=[];let travel=0;
 for(const item of invoice.line_items){
  const amount=Number(item?.amount??item?.total);
  if(!Number.isFinite(amount)||amount<0)continue;
  const name=String(item.description||item.name||'Service');
  const kind=String(item.kind||item.type||'').toLowerCase();
  const quantity=Math.max(1,Number(item.quantity)||1);
  if(kind==='travel'){travel+=amount;continue;}
  if(kind==='part'||kind==='parts'){
   parts.push({name,quantity,amount:roundMoney(amount),unit_price:roundMoney(Number(item.unit_price??amount/quantity))});
  }else{
   const hours=Number(item.labor_hours),rate=Number(item.labor_rate);
   const hourly=item.flat_fee!==true&&Number.isFinite(hours)&&hours>0&&Number.isFinite(rate)&&rate>=0;
   labor.push(hourly?{name,flat_fee:false,hours,rate,amount:roundMoney(amount)}
     :{name,flat_fee:true,hours:null,rate:null,amount:roundMoney(amount)});
  }
 }
 const meta=invoice.processor_metadata||{},tax=Number(invoice.tax||0),base=parts.reduce((n,x)=>n+x.amount,0)+labor.reduce((n,x)=>n+x.amount,0);
 const taxRate=Number(meta.tax_rate);
 return {...current,parts,labor,
  tax_rate:Number.isFinite(taxRate)&&taxRate>=0?taxRate:base>0?roundMoney(tax/base*100):0,
  tax_enabled:tax>0,preserved_tax:roundMoney(tax),
  travel_fee:roundMoney(travel),
  travel_enabled:travel>0};
}
function isSquareCheckoutLink(invoice){return !!invoice?.processor_metadata?.payment_link_id&&!invoice?.processor_metadata?.square_invoice_id;}
function recalc(item){if(item.flat_fee){item.amount=item.amount===null||item.amount===''?null:roundMoney(item.amount);return;}const h=Number(item.hours),r=Number(item.rate??shopRate());item.amount=Number.isFinite(h)&&h>=0&&item.hours!==null&&item.hours!==''?roundMoney(h*r):null;}
function partsTotal(){return roundMoney((state?.parts||[]).reduce((sum,x)=>sum+(Number(x.amount)||0),0));}
function laborTotal(){return roundMoney((state?.labor||[]).reduce((sum,x)=>sum+(Number(x.amount)||0),0));}
function travelTotal(){return state?.travel_enabled?roundMoney(Math.max(0,Number(state.travel_fee)||0)):0;}
function taxTotal(){if(state?.preserved_tax!=null)return roundMoney(state.preserved_tax);return state?.tax_enabled?roundMoney((partsTotal()+laborTotal())*Math.max(0,Number(state.tax_rate)||0)/100):0;}
function subtotal(){return roundMoney(partsTotal()+laborTotal()+travelTotal());}
function estimateTotal(){return roundMoney(subtotal()+taxTotal());}
function chosenDeposit(){if(state?.deposit_mode==='none')return 0;if(state?.deposit_mode==='percent')return roundMoney(estimateTotal()*Math.max(0,Number(state.deposit_percent)||0)/100);return roundMoney(Math.max(0,Number(state?.deposit_amount)||0));}
function validDeposit(){const deposit=chosenDeposit(),total=estimateTotal();if(state?.deposit_mode==='none')return 0;if(!(deposit>0))throw new Error('Choose the deposit amount for this job.');if(deposit>=total)throw new Error('The deposit must be less than the total so a final balance remains.');return deposit;}
function financialsLocked(){
 if(!squareDraft)return false;
 const status=String(squareDraft.status||'draft').toLowerCase();
 const paid=Number(squareDraft.processor_metadata?.total_paid||0)>0
   ||Number(squareDraft.processor_metadata?.received_payment_total||0)>0;
 // Square disallows changing the amount-bearing order lines after an invoice is
 // attached. Lock synced invoices and any local draft that has collected money.
 return isSquareCheckoutLink(squareDraft)||!!squareDraft.processor_metadata?.square_invoice_id
   ||squareDraft.processor_metadata?.source==='square_import'||paid
   ||['paid','refunded','partially_refunded','void','canceled','cancelled'].includes(status);
}
function vehicleText(v={}){return [v.year,v.make,v.model,v.trim].filter(Boolean).join(' ');}
function priorJobs(){const {shop,job}=context();if(!shop||!job)return[];const customerId=String(job.customerId||job.customer_id||''),vin=String(job.vehicle?.vin||'').trim().toLowerCase();return (shop.jobs||[]).filter(x=>String(x.id)!==String(job.id)&&((customerId&&String(x.customerId||x.customer_id||'')===customerId)||(vin&&String(x.vehicle?.vin||'').trim().toLowerCase()===vin))).sort((a,b)=>String(b.createdAt||b.created_at||'').localeCompare(String(a.createdAt||a.created_at||'')));}
function partLine(x,i){const locked=financialsLocked();return `<div class="nxe-edit-row"><label>Part / description<input type="text" data-nxe-name data-nxe-type="parts" data-nxe-index="${i}" placeholder="Part name" value="${esc(x.name||'')}" ${locked?'disabled':''}></label><label>Quantity<input type="number" min="1" step="1" data-nxe-quantity data-nxe-index="${i}" value="${esc(x.quantity||1)}" ${locked?'disabled':''}></label><label>Unit price ($)<input type="number" min="0" step="0.01" inputmode="decimal" data-nxe-unit-price data-nxe-index="${i}" value="${esc(x.unit_price??'')}" ${locked?'disabled':''}></label><strong data-nxe-line-total="parts" data-nxe-index="${i}">${money(x.amount)}</strong>${locked?'':`<button type="button" class="nxe-remove" data-nxe-remove data-nxe-type="parts" data-nxe-index="${i}" aria-label="Remove part">×</button>`}</div>`;}
function laborLine(x,i){const locked=financialsLocked();return `<div class="nxe-edit-row"><label class="nxe-description">Labor / service<input type="text" data-nxe-name data-nxe-type="labor" data-nxe-index="${i}" value="${esc(x.name||'Labor')}" ${locked?'disabled':''}></label><label class="nxe-flat-check"><input type="checkbox" data-nxe-labor-kind data-nxe-index="${i}" ${x.flat_fee?'checked':''} ${locked?'disabled':''}> Flat rate</label>${x.flat_fee?`<label>Flat amount ($)<input type="number" min="0" step="0.01" inputmode="decimal" data-nxe-flat-amount data-nxe-index="${i}" value="${esc(x.amount??'')}" ${locked?'disabled':''}></label>`:`<label>Hours<input type="number" min="0" step="0.1" inputmode="decimal" data-nxe-hours data-nxe-index="${i}" value="${esc(x.hours??'')}" ${locked?'disabled':''}></label><label>Rate ($/hr)<input type="number" min="0" step="0.01" inputmode="decimal" data-nxe-rate data-nxe-index="${i}" value="${esc(x.rate??shopRate())}" ${locked?'disabled':''}></label>`}<strong data-nxe-line-total="labor" data-nxe-index="${i}">${money(x.amount)}</strong>${locked?'':`<button type="button" class="nxe-remove" data-nxe-remove data-nxe-type="labor" data-nxe-index="${i}" aria-label="Remove labor">×</button>`}${!locked&&!x.flat_fee?`<div class="nxe-labor-lookup"><button type="button" class="btn btn-soft" data-identifix-open-row data-nxe-index="${i}">Direct-Hit lookup</button><button type="button" class="btn btn-soft" data-identifix-add-row data-nxe-index="${i}">Paste labor hours</button></div>`:''}</div>`;}
function group(title,type,items){return `<section class="nxe-group"><div class="nxe-head"><h4>${title}</h4>${financialsLocked()?'':`<button class="btn btn-soft" type="button" data-nxe-add="${type}">+ Add ${type==='parts'?'Part':'Labor'}</button>`}</div>${items.length?items.map((x,i)=>type==='parts'?partLine(x,i):laborLine(x,i)).join(''):`<div class="nxe-empty">No ${type} added.</div>`}</section>`;}
function recipientEmail(){
 const {job,shop}=context();
 const customer=shop?.customers?.find?.(c=>String(c.id)===String(job?.customerId||job?.customer_id));
 return String(state?.recipient_email||squareDraft?.processor_metadata?.recipient_email||job?.email||customer?.email||'').trim();
}
function squareTotalMismatch(){
 const meta=squareDraft?.processor_metadata||{};
 return meta.square_total!=null&&Math.abs(Number(meta.square_total)-Number(squareDraft?.total||0))>0.005;
}
function squareActions(){
 if(isSquareCheckoutLink(squareDraft)){
  const url=squareDraft.processor_payment_url||'';
  return `<section class="nxe-square"><b>Existing Square checkout link</b><small>This is a payment link, not a Square Invoice. It will not appear in Square's Invoices list. Do not create another invoice or take another payment while this link is active.</small><div class="nxe-square-actions">${url?'<button class="btn btn-primary" type="button" data-nxe-open-payment-link>Open Existing Payment Link</button>':''}<button class="btn btn-soft" type="button" data-nxe-open-square-dashboard>Open Square</button></div></section>`;
 }
 const hasDraft=!!squareDraft?.processor_metadata?.square_invoice_id;
 if(hasDraft){const num=squareDraft?.processor_metadata?.square_invoice_number||'',meta=squareDraft?.processor_metadata||{},mismatch=squareTotalMismatch(),status=String(squareDraft?.processor_status||squareDraft?.status||'DRAFT').toUpperCase(),url=squareDraft?.processor_payment_url||squareDraft?.payment_links?.square||'',draft=status==='DRAFT',actions=[`<button class="btn btn-primary" type="button" data-nxe-open-square-dashboard>Open in Square (review)</button>`,draft&&!mismatch?`<button class="btn btn-soft" type="button" data-nxe-publish-square ${squareBusy?'disabled':''}>Publish / Share</button>`:'',url?`<button class="btn btn-soft" type="button" data-nxe-open-payment-link>Open Customer Link</button><button class="btn btn-soft" type="button" data-nxe-copy-payment-link>Copy / Text Link</button>`:'',`<button class="btn btn-soft" type="button" data-nxe-refresh-square>Refresh</button>`].filter(Boolean).join('');return `<section class="nxe-square"><div><b>Square ${esc(status.replaceAll('_',' '))}</b>${num?`<small>Invoice ${esc(num)}</small>`:''}<small>${money(Number(meta.total_paid||0))} paid • ${money(Number(meta.remaining_calculated??Math.max(0,Number(squareDraft.total||0)-Number(meta.total_paid||0))))} remaining</small><small>${Number(meta.deposit_amount||0)>0?`${money(meta.deposit_amount)} deposit requested, balance due later`:'Full payment requested'}.</small><small>Square total: ${money(meta.square_total??squareDraft.total)} • App total: ${money(squareDraft.total)}</small>${mismatch?`<strong class="nxe-square-mismatch">STOP: Square has an extra ${money(Math.max(0,Number(meta.square_total)-Number(squareDraft.total)))} in charges or tax. Do not send or collect payment. Review the existing invoice in Square.</strong>`:''}<small>To change a Square-linked invoice, cancel or revise it in Square first. To collect an in-person payment with a fresh signature, use Take Tap Payment here.</small></div><div class="nxe-square-actions">${actions}</div>${draft&&!mismatch?`<div class="nxe-email-send"><label>Customer email<input type="email" autocomplete="email" inputmode="email" data-nxe-recipient-email placeholder="customer@example.com" value="${esc(recipientEmail())}" ${squareBusy?'disabled':''}></label><button class="btn btn-primary" type="button" data-nxe-email-square ${squareBusy?'disabled':''}>${window.MobileMechanicRepairContract?.required()?'Create Contract Email':'Email Customer to Pay'}</button><small>${window.MobileMechanicRepairContract?.required()?'Opens sharing options for the contract and payment link; you send the message.':'Square emails this invoice and its secure payment link when you press the button.'} Deposit or full balance is based on the saved invoice.</small></div>`:''}</section>`;}
 if(squareDraft&&squareDraft.status!=='draft')return `<section class="nxe-payment"><b>${squareDraft.status==='paid'?'Paid':'Partially paid'}</b><small>Payment history and remaining balance are below.</small></section>`;
 const total=estimateTotal(),deposit=chosenDeposit(),final=Math.max(0,total-deposit),mode=state.deposit_mode||'none';
 return `<section class="nxe-payment"><b>Deposit / payment terms</b><label>Deposit option<select data-nxe-deposit-mode><option value="none" ${mode==='none'?'selected':''}>No deposit, pay in full</option><option value="fixed" ${mode==='fixed'?'selected':''}>Fixed deposit ($)</option><option value="percent" ${mode==='percent'?'selected':''}>Percentage deposit (%)</option></select></label>${mode==='none'?'':`<label>${mode==='percent'?'Deposit percentage':'Deposit amount'}<span class="nxe-money-input"><input id="nxeDepositAmount" data-nxe-deposit-amount type="number" min="0" max="${mode==='percent'?99.99:Math.max(0,total-.01).toFixed(2)}" step="0.01" inputmode="decimal" value="${esc(mode==='percent'?(state.deposit_percent??''):(state.deposit_amount??''))}" placeholder="${mode==='percent'?'Percent':'Amount'}">${mode==='percent'?'%':'$'}</span></label>`}<div class="nxe-balance"><span>Deposit due</span><strong data-nxe-total="deposit">${money(deposit)}</strong></div><div class="nxe-balance"><span>Balance due</span><strong data-nxe-total="balance">${money(final)}</strong></div><div class="nxe-actions"><button class="btn btn-primary btn-wide" type="button" data-nxe-save-draft ${squareBusy?'disabled':''}>${squareBusy?'Saving to Square…':'Save Draft in Square'}</button></div><small>Your edits save here automatically. Press Save Draft in Square to create an unsent Square invoice. Nothing is sent or charged until you choose to publish or collect payment.</small></section>`;
}
function tapAmount(){if(squareTotalMismatch())return 0;if(!squareDraft)return estimateTotal();const status=String(squareDraft.processor_status||squareDraft.status||'').toUpperCase();if(['PAID','CANCELED','CANCELLED','REFUNDED','PARTIALLY_REFUNDED'].includes(status))return 0;return Math.max(0,Number(squareDraft.total||0)-Number(squareDraft.processor_metadata?.total_paid||0));}
function tapActions(){if(squareDraft?.processor_metadata?.source==='square_import'||isSquareCheckoutLink(squareDraft))return '';const total=tapAmount();if(!(total>0))return '';const requested=tapRequested===null?total:tapRequested;return `<section class="nxe-tap"><div><b>In-person tap payment</b><small>Choose a partial payment or the full remaining balance.</small><label>Amount to collect ($)<input type="number" data-nxe-tap-amount min="0.01" max="${total.toFixed(2)}" step="0.01" inputmode="decimal" value="${esc(requested)}" ${tapBusy?'disabled':''}></label><small>Remaining balance: ${money(total)}</small></div><button class="btn btn-primary" type="button" data-nxe-tap-square ${tapBusy?'disabled':''}>${tapBusy?'Opening…':`Take Tap Payment ${money(requested)}`}</button></section>`;}
// Interpret stated prices and labor time only. Never invent provider data or a price.
function parseQuickEstimate(text,defaultRate){
 const parts=[],labor=[];
 const normalized=String(text||'').replace(/\r/g,'').replace(/\b\d{1,3}(?:,\d{3})+(?:\.\d+)?\b/g,n=>n.replaceAll(',','')).replace(/\b(\d+(?:\.\d+)?)\s+dollars\s+and\s+(\d{1,2})\s+cents\b/gi,(_,d,c)=>'$'+d+'.'+c.padStart(2,'0')).replace(/\b(\d+(?:\.\d+)?)\s+dollars\b/gi,'$$$1');
 for(let segment of normalized.split(/\n|;|\.(?=\s+[a-z])|,\s*(?=(?:part|labor|service)\b)|\s+and\s+(?=(?:part|labor|service)\b)/i)){
  segment=segment.trim();if(!segment)continue;
  const isLabor=/\b(?:labor|labour|hours?|hrs?|service|flat rate|replace|install|diagnose|repair|inspect|adjust)\b/i.test(segment)&&!/^parts?\b/i.test(segment);
  const prices=[...segment.matchAll(/\$\s*(\d+(?:\.\d{1,2})?)(?![\d.])/g)],price=prices.length===1?prices[0]:null;
  const hours=segment.match(/\b(\d+(?:\.\d+)?)\s*(?:hours?|hrs?)\b/i);
  const rate=prices.length>1?null:segment.match(/(?:\bat\s*\$?\s*|\$\s*)(\d+(?:\.\d{1,2})?)\s*(?:\/\s*(?:hr|hour)|per\s+hour|an\s+hour)/i);
  const qty=isLabor?null:segment.match(/^\s*(?:parts?\s*[:\-]?\s*)?(\d+)\s*(?:x\s+|(?=[a-z]))/i);
  let name=segment.replace(/^\s*(?:parts?|labor|labour|service)\s*[:\-]?\s*/i,'')
   .replace(/\b\d+(?:\.\d+)?\s*(?:hours?|hrs?)\b/i,'')
   .replace(/(?:\bat\s*)?\$\s*\d+(?:\.\d{1,2})?/g,'')
   .replace(/\bat\s*\d+(?:\.\d+)?\s*(?:\/\s*(?:hr|hour)|per\s+hour|an\s+hour)/gi,'')
   .replace(/\b(?:per hour|an hour|each|flat rate)\b|\/\s*(?:hr|hour)\b/gi,'').replace(/\b(?:at|for)\s*$/i,'').trim();
  if(qty)name=name.replace(/^\d+\s*(?:x\s+)?/i,'').trim();
  name=name.replace(/^\W+|\W+$/g,'').trim();
  if(isLabor){
   const h=hours?Number(hours[1]):null,r=prices.length>1?null:rate?Number(rate[1]):(h!==null&&price&&/\b(?:at|per)\b|\/hr/i.test(segment)?Number(price[1]):Number(defaultRate));
   if(h!==null&&price&&!rate&&!/\bat\s*\$/i.test(segment)){
    labor.push({name:(name||'Labor')+' ('+h+' hours)',flat_fee:true,hours:null,rate:null,amount:roundMoney(Number(price[1]))});
   }else if(h!==null){
    labor.push({name:name||'Labor',flat_fee:false,hours:h,rate:Number.isFinite(r)&&r>=0?r:null,amount:Number.isFinite(r)&&r>=0?roundMoney(h*r):null});
   }else labor.push({name:name||'Labor',flat_fee:true,hours:null,rate:null,amount:price?roundMoney(Number(price[1])):null});
  }else{
   const quantity=qty?Math.max(1,Number(qty[1])):1;
   const stated=price?roundMoney(Number(price[1])):null;
   const unit_price=stated===null?null:quantity===1||/\b(?:each|per unit|at)\b/i.test(segment)?stated:/\btotal\b/i.test(segment)&&Math.round(stated*100)%quantity===0?roundMoney(stated/quantity):null;
   parts.push({name,quantity,unit_price,amount:unit_price===null?null:roundMoney(unit_price*quantity)});
  }
 }
 return {parts,labor};
}
function quickEstimateMarkup(){
 return `<section class="nxe-group nxe-quick"><div class="nxe-head"><h4>Quick Estimate</h4><button type="button" class="btn btn-soft" data-nxe-dictate>🎙 Dictate</button></div><label for="nxeQuickText">Say or type the work and known prices</label><textarea id="nxeQuickText" data-nxe-quick-text rows="3" placeholder="Labor water pump replacement 2 hours at $100 per hour; part water pump $85">${esc(state.quick_estimate_text||'')}</textarea><small>Review the itemized rows below. Unknown prices stay blank; look up verified prices and labor times before billing.</small><button type="button" class="btn btn-primary" data-nxe-quick-apply>Add to invoice</button></section>`;
}
let dictationBusy=false;
async function dictateQuick(){
 if(dictationBusy||financialsLocked()||!state)return;
 const before=context(),draft=state,button=document.querySelector('[data-nxe-dictate]');
 const append=text=>{const after=context();if(state!==draft||before.sid!==after.sid||String(before.job?.id)!==String(after.job?.id)||financialsLocked())return;const input=document.querySelector('[data-nxe-quick-text]');if(!input)return;input.value=[input.value.trim(),String(text||'').trim()].filter(Boolean).join('; ');draft.quick_estimate_text=input.value;input.focus();};
 const cap=window.Capacitor;dictationBusy=true;if(button)button.disabled=true;
 try{
  if(cap?.isNativePlatform?.()&&cap.isPluginAvailable?.('NativeDictation')){
   const plugin=cap.Plugins?.NativeDictation||cap.registerPlugin('NativeDictation');
   const result=await plugin.start({language:'en-US'});if(!result?.cancelled)append(result?.text);return;
  }
  const SR=window.SpeechRecognition||window.webkitSpeechRecognition;
  if(!SR){document.querySelector('[data-nxe-quick-text]')?.focus();toast('Use the microphone on your keyboard to dictate, or type your estimate.');return;}
  await new Promise((resolve,reject)=>{const recognition=new SR();recognition.lang='en-US';recognition.interimResults=false;recognition.onresult=e=>append(e.results[0][0].transcript);recognition.onerror=e=>reject(new Error(e.error||'Voice input failed'));recognition.onend=resolve;recognition.start();});
 }catch(error){toast('Dictation unavailable. Use the keyboard microphone or type your estimate.','bad');}
 finally{dictationBusy=false;const current=document.querySelector('[data-nxe-dictate]');if(current)current.disabled=false;}
}
function applyQuickEstimate(){
 if(!state||financialsLocked())return;
 const input=document.querySelector('[data-nxe-quick-text]'),text=input?.value.trim();if(!text)return toast('Dictate or type an estimate first.','bad');
 const lines=parseQuickEstimate(text,shopRate());
 if(!lines.parts.length&&!lines.labor.length)return toast('Enter at least one service or part.','bad');
 state.parts.push(...lines.parts);state.labor.push(...lines.labor);state.quick_estimate_text='';rerender();
 queueInvoiceSave(true).catch(()=>{});toast('Estimate lines added. Review descriptions, hours and prices before saving to Square.','good');
}
function markup(){
 const {shop,job}=context();
 const pt=partsTotal(),lt=laborTotal(),tt=taxTotal(),tr=travelTotal(),imported=squareDraft?.processor_metadata?.source==='square_import',locked=financialsLocked();
 const total=locked?Number(squareDraft?.processor_metadata?.square_total??squareDraft?.total??0):estimateTotal();
 return `<section class="nxe" data-next-invoice><div class="nxe-title"><div><div class="eyebrow">PAYMENT</div><h3>Square Invoice</h3><small>${imported?'Imported from your existing Square invoice.':'Uses the Parts and Labor entered in the work order above, or the charges saved on this invoice. Edit here before sending it to Square.'}</small></div>${!locked&&estimateComplete()?'<button type="button" class="btn btn-primary" data-nxe-save-draft '+(squareBusy?'disabled':'')+'>Save in Square</button>':''}</div>
 ${window.MobileMechanicCustomerAddress?.markup(window.MobileMechanicCustomerAddress.forJob(shop,job))||''}
 ${receivedPayments()}
 ${locked?`<section class="nxe-summary">${(squareDraft?.line_items||[]).map(item=>`<div><span>${esc(item.description)} × ${esc(item.quantity||1)}</span><strong>${money(item.amount)}</strong></div>`).join('')}<div><span>Tax</span><strong>${money(squareDraft?.tax)}</strong></div><div class="nxe-total"><span>Square invoice total</span><strong>${money(total)}</strong></div></section>`:`
 ${quickEstimateMarkup()}
 ${group('Labor / services','labor',state.labor)}
 ${group('Parts','parts',state.parts)}
 <section class="nxe-summary nxe-edit-totals">
 <div><span>Labor</span><strong data-nxe-total="labor">${money(lt)}</strong></div><div><span>Parts</span><strong data-nxe-total="parts">${money(pt)}</strong></div>
 ${tr>0?`<div><span>Existing travel charge</span><strong data-nxe-total="travel">${money(tr)}</strong></div>`:''}
 ${tt>0?`<div><span>Existing tax</span><strong data-nxe-total="tax">${money(tt)}</strong></div>`:''}
 <div class="nxe-total"><span>Invoice total</span><strong data-nxe-total="grand">${money(total)}</strong></div>
 </section>`}
 ${squareActions()}<div class="nxe-actions nxe-document-actions"><button class="btn btn-soft" type="button" data-invoice-print>Print / PDF</button><button class="btn btn-soft" type="button" data-invoice-sign>Customer Signature</button></div><button class="btn btn-soft btn-wide" type="button" data-nxe-import-square>Import existing Square invoice</button>${tapActions()}</section>`;
}
function receivedPayments(){
 const meta=squareDraft?.processor_metadata||{},rows=meta.received_payments||[],balance=squareDraft?Math.max(0,Number(meta.remaining_calculated??Number(squareDraft.total)-Number(meta.total_paid||0))):estimateTotal();
 const labels={cash:'Cash',zelle:'Zelle',cash_app:'Cash App',other:'Other',square_pos:'Square Tap'};
 return `<section class="nxe-payment"><b>Payments received</b><div>${money(meta.total_paid||0)} paid · ${money(balance)} remaining</div>${rows.map(p=>`<div class="nxe-history-row"><b>${esc(labels[p.method]||p.method)} · ${money(p.amount)}${Number(p.refunded_amount)>0?' · Refunded '+money(p.refunded_amount):''}</b><small>${esc(new Date(p.recorded_at).toLocaleString())}${p.reference?' · '+esc(p.reference):''}</small>${meta.square_invoice_id&&!p.reconciled_at?`<button type="button" class="btn btn-soft" data-nxe-match-payment="${esc(p.id)}">Match payment recorded in Square</button>`:''}</div>`).join('')}${balance>0&&squareDraft?.status!=='void'?'<button class="btn btn-primary" type="button" data-nxe-record-payment>Record Payment — Cash / Cash App / Zelle / Other</button>':''}${meta.square_invoice_id&&Number(meta.received_payment_total)>0?'<small>This payment is saved here. Record it as received in Square too, then Refresh and match it above so the Square payment link shows the correct balance.</small>':''}</section>`;
}
function closeReceivedPayment(){document.querySelector('[data-received-payment-modal]')?.remove();}
function openReceivedPayment(){
 const balance=squareDraft?Math.max(0,Number(squareDraft.processor_metadata?.remaining_calculated??Number(squareDraft.total)-Number(squareDraft.processor_metadata?.total_paid||0))):estimateTotal();
 if(!(balance>0))return;
 closeReceivedPayment();const panel=document.createElement('div');panel.className='modal-backdrop';panel.dataset.receivedPaymentModal='1';panel.dataset.requestId=crypto.randomUUID();panel.dataset.jobId=context().job.id;panel.dataset.shopId=context().sid;
 panel.innerHTML=`<section class="modal" role="dialog" aria-modal="true" aria-label="Record payment received"><div class="modal-head"><h2>Record Payment Received</h2><button type="button" class="close-btn" data-nxe-payment-close aria-label="Close">×</button></div><p>Remaining balance: ${money(balance)}</p><div class="field"><label>Payment method<select data-received-method><option value="cash">Cash</option><option value="zelle">Zelle</option><option value="cash_app">Cash App</option><option value="other">Other</option></select></label></div><div class="field"><label>Amount received ($)<input data-received-amount type="number" min="0.01" max="${balance.toFixed(2)}" step="0.01" inputmode="decimal" value="${balance.toFixed(2)}"></label></div><div class="field"><label>Reference or note (optional)<input data-received-reference maxlength="250" placeholder="Transaction reference or other payment method"></label></div><p class="muted small">Use this after you receive the payment.</p><p data-received-error role="status"></p><button type="button" class="btn btn-primary" data-nxe-payment-save>Record Payment</button></section>`;
 document.body.appendChild(panel);panel.querySelector('select').focus();
}
async function saveReceivedPayment(){
 const panel=document.querySelector('[data-received-payment-modal]'),button=panel?.querySelector('[data-nxe-payment-save]');if(!panel||button.disabled)return;
 button.disabled=true;
 try{
  const amount=Number(panel.querySelector('[data-received-amount]').value);if(!(amount>0)||Math.abs(amount*100-Math.round(amount*100))>0.00001)throw new Error('Enter a payment amount in dollars and cents.');
  if(String(context().job?.id)!==panel.dataset.jobId||String(context().sid)!==panel.dataset.shopId)throw new Error('Job changed. Reopen the payment form.');
  await queueInvoiceSave(true);if(!squareDraft){if(!estimateComplete())throw new Error('Finish the invoice prices before recording payment.');await ensureLocalInvoice(0);}
  const {data,error}=await sb.rpc('record_received_invoice_payment',{p_invoice_id:squareDraft.id,p_amount:amount,p_method:panel.querySelector('[data-received-method]').value,p_reference:panel.querySelector('[data-received-reference]').value.trim(),p_request_id:panel.dataset.requestId});
  if(error)throw error;squareDraft=data;tapRequested=null;closeReceivedPayment();rerender();toast('Payment recorded.','good');await window.MobileMechanicRefreshJobStatuses?.();
 }catch(error){panel.querySelector('[data-received-error]').textContent=error.message||'Could not record payment.';}finally{button.disabled=false;}
}
async function matchReceivedPayment(id){try{await refreshSquare();const {data,error}=await sb.rpc('match_received_payment_in_square',{p_payment_id:id});if(error)throw error;squareDraft=data;tapRequested=null;rerender();toast('Payment matched to Square.','good');}catch(error){toast(error.message||'Could not match payment.','bad');}}
function css(){if(document.getElementById('next-estimate-style'))return;const s=document.createElement('style');s.id='next-estimate-style';s.textContent=`
.nxe-import-row{background:#0a0e13;border:1px solid #39434d;border-radius:9px;padding:10px;margin-top:9px}.nxe-import-row b,.nxe-import-row small,.nxe-import-row strong{display:block;margin-bottom:5px}.nxe-import-row small{color:#9da7b2}[data-nxe-import-search]{width:100%;box-sizing:border-box;margin:6px 0 10px}.nxe{background:#10151b;border:1px solid #63262b;border-radius:14px;padding:13px;margin:10px 0}.nxe-title,.nxe-head,.nxe-summary>div,.nxe-payment label,.nxe-balance,.nxe-square{display:flex;align-items:center;justify-content:space-between;gap:10px}.nxe-title h3{margin:2px 0 0;font-size:18px}.nxe-title small{display:block;color:#9da7b2;font-size:10px;margin-top:2px}.nxe-group{margin-top:12px}.nxe-head h4{margin:0;font-size:13px;text-transform:uppercase;letter-spacing:.04em}.nxe-head .btn{padding:5px 9px!important;min-height:30px!important;font-size:11px!important}.nxe-row{display:grid;gap:8px;align-items:center;background:#0a0e13;border:1px solid #28313a;border-radius:9px;padding:9px;margin-top:7px}.nxe-part{grid-template-columns:minmax(0,1fr) 128px 24px}.nxe-labor{grid-template-columns:minmax(0,1fr) 80px 110px 24px}.nxe-row>b{font-size:12px}.nxe-row label>span:first-child{display:block;font-size:9px;color:#8e99a5;margin-bottom:3px}.nxe-row input{width:100%;box-sizing:border-box;background:#111820;color:#fff;border:1px solid #39434d;border-radius:7px;padding:7px}.nxe-line-total{text-align:right}.nxe-line-total small,.nxe-line-total strong{display:block}.nxe-line-total small{font-size:9px;color:#8e99a5}.nxe-line-total strong{font-size:12px;margin-top:2px}.nxe-remove{border:0;background:transparent;color:#cbd2d9;font-size:20px;line-height:1;cursor:pointer}.nxe-empty{font-size:11px;color:#8e99a5;padding:9px}.nxe-summary{margin-top:12px;background:#0a0e13;border:1px solid #39434d;border-radius:9px;padding:10px}.nxe-summary>div{font-size:11px;padding:3px 0}.nxe-total{border-top:1px solid #39434d;margin-top:5px;padding-top:8px!important;font-size:14px!important}.nxe-payment{margin-top:10px;background:#0a0e13;border:1px solid #39434d;border-radius:9px;padding:10px}.nxe-payment label{font-size:12px}.nxe-money-input{display:flex;align-items:center;gap:4px}.nxe-money-input input{width:112px}.nxe-balance{font-size:11px;margin:8px 0 10px}.nxe-square{margin-top:10px;background:#0a0e13;border:1px solid #39434d;border-radius:9px;padding:10px}.nxe-square b,.nxe-square small{display:block}.nxe-square small{font-size:10px;color:#9da7b2;margin-top:2px}.nxe-square-actions{display:flex;gap:7px;flex-wrap:wrap}.nxe-history-link{width:100%;margin-top:10px;background:transparent;color:#f3f5f7;border:1px solid #303841;border-radius:9px;padding:10px 11px;display:flex;align-items:center;gap:8px;text-align:left;cursor:pointer}.nxe-history-link span{margin-left:auto;background:#232b33;border-radius:999px;padding:2px 7px;font-size:10px}.nxe-history-link strong{font-size:18px}.nxe-history-modal{position:fixed;inset:0;z-index:9999;background:rgba(0,0,0,.72);display:flex;align-items:center;justify-content:center;padding:16px}.nxe-history-card{width:min(520px,100%);max-height:82vh;overflow:auto;background:#10151b;border:1px solid #3a454f;border-radius:14px;padding:14px}.nxe-history-head{display:flex;align-items:center;justify-content:space-between;gap:10px}.nxe-history-head h3{margin:0}.nxe-history-close{border:0;background:transparent;color:#fff;font-size:24px}.nxe-history-row{display:block;width:100%;text-align:left;background:#0a0e13;color:#fff;border:1px solid #28313a;border-radius:9px;padding:9px;margin-top:7px}.nxe-history-row b,.nxe-history-row small{display:block}.nxe-history-row small{color:#9da7b2;margin-top:3px}
@media(max-width:620px){.nxe-part{grid-template-columns:minmax(0,1fr) 105px 22px}.nxe-labor{grid-template-columns:minmax(0,1fr) 65px 86px 22px}.nxe{padding:11px}.nxe-title h3{font-size:16px}.nxe-square{align-items:flex-start;flex-direction:column}.nxe-square-actions{width:100%}}
.nxe-tap{display:flex;align-items:flex-start;flex-direction:column;gap:10px;margin-top:10px;background:#0a0e13;border:1px solid #39434d;border-radius:9px;padding:10px}.nxe-tap b,.nxe-tap small{display:block}.nxe-tap small{font-size:10px;color:#9da7b2;margin-top:2px}.nxe-tap .btn{width:100%}
.nxe-edit-row{display:flex;gap:8px;align-items:end;flex-wrap:wrap;background:#0a0e13;border:1px solid #29333d;border-radius:10px;padding:10px;margin:7px 0}
.nxe-edit-row label{display:flex;flex:1 1 100px;min-width:80px;gap:4px;flex-direction:column;color:#b5bdc7;font-size:11px}
.nxe-edit-row label.nxe-description{flex:3 1 220px}.nxe-edit-row input,.nxe-payment select,.nxe-payment input,.nxe-adjust input[type=number]{box-sizing:border-box;min-height:36px;width:100%;background:#111820;color:white;border:1px solid #39434d;border-radius:7px;padding:7px;font-size:14px}
.nxe-edit-row>strong{font-size:14px;min-width:70px;text-align:right}.nxe-flat-check{flex:0 0 78px!important;flex-direction:row!important;align-items:center}.nxe-flat-check input{min-height:auto;width:auto}
.nxe-edit-totals .nxe-adjust{display:flex;gap:10px;align-items:center;justify-content:space-between;flex-wrap:wrap;padding:6px 0}
.nxe-adjust label{display:flex;align-items:center;gap:7px;min-width:120px}.nxe-adjust input[type=number]{max-width:130px}.nxe-adjust input[type=checkbox]{width:18px;height:18px}
.nxe-square-mismatch{display:block;margin-top:8px;padding:10px;border-radius:8px;border:2px solid #ef4444;background:#3b1417;color:#fff;font-size:13px;line-height:1.4}.nxe-email-send{display:flex;flex-wrap:wrap;align-items:end;gap:10px;width:100%;margin-top:12px;padding-top:12px;border-top:1px solid #39434d}.nxe-email-send label{display:flex;flex:1 1 190px;flex-direction:column;font-size:12px;gap:6px;color:#c7cdd7}.nxe-email-send input{min-height:40px;padding:8px;color:#fff;background:#111820;border:1px solid #39434d;border-radius:8px}.nxe-email-send button{min-height:40px}.nxe-email-send small{width:100%;font-size:11px;color:#abb5c1}.nxe-payment{display:grid;gap:10px}.nxe-payment label{display:flex;align-items:center;flex-wrap:wrap;justify-content:space-between;gap:10px}.nxe-payment select{max-width:230px}.nxe-payment small{color:#aeb6c0;font-size:10px}
.nxe-actions{display:grid;grid-template-columns:1fr 1fr;gap:10px}.nxe-actions .btn{width:100%}
.nxe-quick textarea{width:100%;min-height:92px;resize:vertical;padding:10px;color:inherit;background:#11161c;border:1px solid #42454b;border-radius:8px}.nxe-quick>label{display:block;margin:8px 0 4px}.nxe-quick>small{display:block;margin:6px 0 10px}.nxe-quick .btn{min-height:42px}
@media(max-width:620px){.nxe-edit-row label.nxe-description{flex-basis:100%}.nxe-actions{grid-template-columns:1fr}.nxe-adjust input[type=number]{max-width:100px}}
`;document.head.appendChild(s);}
async function save(silent=false){
 const {sid,job}=context();if(!sb||!job?.id||!state||financialsLocked())return;
 const snapshot=structuredClone(state);
 try{
  const {data,error}=await sb.from('jobs').select('ai_workup').eq('id',job.id).eq('shop_id',sid).single();if(error)throw error;
  const ai={...(data.ai_workup||{})},wo={...(ai.work_order||{})};
  wo.additional_estimate={...snapshot,updated_at:new Date().toISOString()};
  delete wo.next_invoice;ai.work_order=wo;
  const r=await sb.from('jobs').update({ai_workup:ai,updated_at:new Date().toISOString()}).eq('id',job.id).eq('shop_id',sid);if(r.error)throw r.error;
  if(squareDraft&&!squareDraft.processor_metadata?.square_invoice_id&&String(squareDraft.status||'draft')==='draft'){
   const lines=invoiceLines(),amount=subtotal(),tax=taxTotal(),deposit=chosenDeposit();
   const processor_metadata={...(squareDraft.processor_metadata||{}),source:squareDraft.processor_metadata?.source||'additional_work_estimate',tax_rate:state.tax_rate,tax_enabled:!!state.tax_enabled,travel_fee:travelTotal(),travel_enabled:!!state.travel_enabled,deposit_mode:state.deposit_mode,deposit_amount:deposit,deposit_percent:state.deposit_percent??null,recipient_email:state.recipient_email||null,final_balance_amount:roundMoney(estimateTotal()-deposit),balance_due_on_completion:deposit>0};
   const update=await sb.from('invoices').update({line_items:lines,subtotal:amount,tax,total:estimateTotal(),processor_metadata,updated_at:new Date().toISOString()}).eq('id',squareDraft.id).eq('shop_id',sid).eq('status','draft').select('*').single();
   if(update.error)throw update.error;squareDraft=update.data;
  }else if(!squareDraft && estimateComplete()){
   // Save a printable invoice locally; creating it does NOT send a Square invoice.
   const deposit=chosenDeposit(),processor_metadata={
    source:'additional_work_estimate',manual_draft:true,
    tax_rate:state.tax_rate,tax_enabled:!!state.tax_enabled,
    travel_fee:travelTotal(),travel_enabled:!!state.travel_enabled,
    deposit_mode:state.deposit_mode,deposit_amount:deposit,
    deposit_percent:state.deposit_percent??null,
    recipient_email:state.recipient_email||null,
    final_balance_amount:roundMoney(estimateTotal()-deposit),
    balance_due_on_completion:deposit>0
   };
   const row={shop_id:sid,job_id:job.id,estimate_id:null,status:'draft',
    line_items:invoiceLines(),subtotal:subtotal(),tax:taxTotal(),total:estimateTotal(),
    payment_links:{},payment_processor:'square',processor_metadata};
   const created=await sb.from('invoices').insert(row).select('*').single();
   if(created.error)throw created.error;squareDraft=created.data;
  }
  if(!silent)toast('Invoice draft saved.','good');
 }catch(e){toast(e.message||'Could not save invoice draft.','bad');throw e;}
}
function rerender(){const el=document.querySelector('[data-next-invoice]');if(el)el.outerHTML=markup();}
function add(type){
 if(!state||financialsLocked())return;
 if(type==='parts')state.parts.push({name:'',amount:null,quantity:1,unit_price:null});
 else state.labor.push({name:'Labor',flat_fee:true,hours:null,rate:null,amount:null});
 rerender();
 const list=document.querySelectorAll(`[data-nxe-name][data-nxe-type="${type}"]`);list[list.length-1]?.focus();
 queueInvoiceSave(true).catch(()=>{});
}
function estimateComplete(){return (state.parts.length+state.labor.length>0||travelTotal()>0)&&state.parts.every(x=>x.amount!==null&&Number(x.amount)>=0&&x.name?.trim())&&state.labor.every(x=>x.amount!==null&&Number(x.amount)>=0&&x.name?.trim())&&estimateTotal()>0;}
async function squareError(error,fallback){let detail='';try{const payload=await error.context?.json?.();detail=payload?.error||payload?.message||'';}catch{}return new Error(detail||error.message||fallback);}
async function squareSyncRequest(body,sid=context().sid){const {data,error}=await sb.functions.invoke('square-sync',{body:{...body,shop_id:sid}});if(error){let detail='';try{detail=(await error.context?.json?.())?.error||'';}catch{}throw new Error(detail||error.message||'Square request failed.');}if(data?.error)throw new Error(data.error);return data;}
function closeImport(){document.querySelector('[data-nxe-import-modal]')?.remove();importContext=null;}
function renderImportRows(){const list=document.querySelector('[data-nxe-import-list]');if(!list||!importContext)return;const query=(document.querySelector('[data-nxe-import-search]')?.value||'').trim().toLowerCase(),digits=query.replace(/\D/g,''),rows=importRows.filter(row=>[row.customer_name,row.customer_email,row.customer_phone,row.invoice_number,row.title].some(value=>String(value||'').toLowerCase().includes(query))||(digits.length>=3&&String(row.customer_phone||'').replace(/\D/g,'').includes(digits)));list.innerHTML=rows.map(row=>{const other=row.job_id&&String(row.job_id)!==String(importContext.jobId),same=String(row.job_id||'')===String(importContext.jobId);return `<article class="nxe-import-row"><b>${esc(row.customer_name||row.customer_email||'Square customer')}</b><small>Invoice ${esc(row.invoice_number||row.external_id)} · ${esc(row.status.replaceAll('_',' '))}</small><small>${esc(row.title)}${row.created_at?' · '+esc(new Date(row.created_at).toLocaleDateString()):''}</small><strong>${money(row.total)} total · ${money(row.paid)} paid · ${money(row.balance)} remaining</strong><button class="btn btn-primary" type="button" data-nxe-import-id="${esc(row.external_id)}" ${other||importBusy?'disabled':''}>${other?'Attached to another job':same?'Already attached — refresh':'Attach to this job'}</button></article>`;}).join('')||'<p>No matching invoices. Search another name or invoice number, or refresh from Square.</p>';}
async function openImport(){const {sid,job}=context();if(!sb||!job?.id||!canManagePayments())return;closeImport();importContext={sid,jobId:job.id};const captured=importContext;importRows=[];document.body.insertAdjacentHTML('beforeend',`<div class="nxe-history-modal" data-nxe-import-modal><section class="nxe-history-card" role="dialog" aria-modal="true" aria-label="Import existing Square invoice"><header class="nxe-history-head"><h3>Import Square invoice</h3><button class="nxe-history-close" type="button" data-nxe-import-close aria-label="Close">×</button></header><p>Select the invoice you already made in Square for ${esc(job.customerName||'this job')}. Check the number and amount before attaching.</p><label>Search customer, phone, or invoice number<input type="search" data-nxe-import-search placeholder="Name or invoice number"></label><button class="btn btn-soft" type="button" data-nxe-import-reload>Refresh from Square</button><div data-nxe-import-list aria-live="polite">Loading from Square…</div></section></div>`);try{const data=await squareSyncRequest({action:'list_import_invoices'},sid);if(importContext!==captured)return;importRows=data.invoices||[];renderImportRows();document.querySelector('[data-nxe-import-search]')?.focus();}catch(error){if(importContext===captured){const list=document.querySelector('[data-nxe-import-list]');if(list)list.textContent=error.message;}}}
async function attachImport(externalId){if(importBusy||!importContext||!canManagePayments())return;const captured=importContext;importBusy=true;renderImportRows();try{const data=await squareSyncRequest({action:'import_invoice',job_id:captured.jobId,external_invoice_id:externalId},captured.sid);const current=context();if(String(current.sid)===String(captured.sid)&&String(current.job?.id)===String(captured.jobId)){squareDraft=data.invoice;rerender();}if(importContext===captured)closeImport();toast('Existing Square invoice attached to the job.','good');}catch(error){toast(error.message||'Could not attach the invoice.','bad');}finally{importBusy=false;renderImportRows();}}
function invoiceLines(){
 const parts=state.parts.filter(x=>x.name?.trim()&&x.amount!==null&&Number(x.amount)>=0).map(x=>({kind:'part',description:x.name,quantity:Math.max(1,Number(x.quantity)||1),unit_price:Number(x.unit_price)||0,amount:roundMoney(x.amount)}));
 const labor=state.labor.filter(x=>x.name?.trim()&&x.amount!==null&&Number(x.amount)>=0).map(x=>({kind:'labor',description:x.name,quantity:1,amount:roundMoney(x.amount),...(!x.flat_fee?{labor_hours:Number(x.hours||0),labor_rate:Number(x.rate??shopRate())}:{flat_fee:true})}));
 if(travelTotal()>0)labor.push({kind:'travel',description:'Mobile service travel',quantity:1,unit_price:travelTotal(),amount:travelTotal()});
 return [...parts,...labor];
}
function invoiceMeta(deposit){return {...(squareDraft?.processor_metadata||{}),source:squareDraft?.processor_metadata?.source||'additional_work_estimate',estimate_snapshot_at:new Date().toISOString(),deposit_mode:state.deposit_mode,deposit_amount:deposit,deposit_percent:state.deposit_percent??null,recipient_email:state.recipient_email||null,final_balance_amount:roundMoney(estimateTotal()-deposit),balance_due_on_completion:deposit>0,tax_rate:state.tax_rate,tax_enabled:!!state.tax_enabled,travel_fee:travelTotal(),travel_enabled:!!state.travel_enabled};}
async function ensureLocalInvoice(deposit){
 const {sid,job}=context(),total=estimateTotal(),lines=invoiceLines(),processor_metadata=invoiceMeta(deposit);
 if(squareDraft){if(financialsLocked())throw new Error('This invoice is already connected to Square. Refresh or revise it there.');const {data,error}=await sb.from('invoices').update({line_items:lines,subtotal:subtotal(),tax:taxTotal(),total,processor_metadata}).eq('id',squareDraft.id).eq('shop_id',sid).eq('status','draft').select('*').single();if(error)throw error;squareDraft=data;return data;}
 const row={shop_id:sid,job_id:job.id,estimate_id:null,status:'draft',line_items:lines,subtotal:subtotal(),tax:taxTotal(),total,payment_links:{},payment_processor:'square',processor_metadata};
 const {data,error}=await sb.from('invoices').insert(row).select('*').single();if(error)throw error;squareDraft=data;return data;
}
async function ensureTapInvoice(){
 const {sid,job}=context(),total=estimateTotal(),lines=invoiceLines(),processor_metadata={...invoiceMeta(chosenDeposit()),pos_tap_payment:true,pos_tap_requested_at:new Date().toISOString()};
 if(squareDraft)return squareDraft;
 const row={shop_id:sid,job_id:job.id,estimate_id:null,status:'draft',line_items:lines,subtotal:subtotal(),tax:taxTotal(),total,payment_links:{},payment_processor:'square',processor_metadata};
 const {data,error}=await sb.from('invoices').insert(row).select('*').single();if(error)throw error;squareDraft=data;return data;
}
async function createSquareDraft(){
 if(squareBusy||financialsLocked())return;
 if(!estimateComplete()){toast('Enter the labor or parts price before saving a Square draft.','bad');return;}
 let deposit;try{deposit=validDeposit();}catch(error){toast(error.message,'bad');return;}
 const originalJobId=context().job?.id;
 let locallySaved=false;
 squareBusy=true;rerender();
 try{
   // Field changes auto-save locally. Only this explicit action syncs to Square.
   await queueInvoiceSave(true);
   locallySaved=true;
   if(String(context().job?.id)!==String(originalJobId))throw new Error('Job changed. Reopen the invoice.');
   const inv=await ensureLocalInvoice(deposit);
   const {data,error}=await sb.functions.invoke('square-invoice',{body:{
      action:'create_draft',invoice_id:inv.id,deposit_amount:deposit,balance_days_until_due:365
   }});
   if(error){let message=error.message||'Could not create Square draft.';try{message=(await error.context?.json?.())?.error||message;}catch{}throw new Error(message);}
   if(data?.error)throw new Error(data.error);
   const latest=await loadSquareDraft(context().job);
   if(!latest?.processor_metadata?.square_invoice_id)throw new Error('Square created the draft but this app could not refresh it. Check Square Invoices before retrying.');
   squareDraft=latest;
   const invoiceNumber=String(data.invoice_number||latest.processor_metadata.square_invoice_number||'');
   toast(`Saved in Square as a draft${invoiceNumber?' #'+invoiceNumber:''}. It has not been sent.`,'good');
 }catch(error){
   toast(`${locallySaved?'Invoice saved here, but Square sync failed: ':'Could not save: '}${error.message||'Unknown error'}`,'bad');
 }finally{squareBusy=false;rerender();}
}
function squareDashboardUrl(){
 return squareDraft?.processor_metadata?.environment==='sandbox'
   ? 'https://squareupsandbox.com/dashboard'
   : 'https://squareup.com/dashboard/sales/invoices';
}
function openSquareDashboard(){
 if(!squareDraft?.processor_metadata?.square_invoice_id)return toast('Save the draft in Square first.','bad');
 // Square has no documented dashboard deep link for a specific draft.
 window.open(squareDashboardUrl(),'_blank','noopener');
}
async function emailSquareInvoice(){
 if(window.MobileMechanicRepairContract?.required()){if(!paymentLink())await publishSquare();if(paymentLink())await openPaymentLink();return;}
 if(squareBusy||!squareDraft?.processor_metadata?.square_invoice_id)return;
 const email=String(document.querySelector('[data-nxe-recipient-email]')?.value||recipientEmail()).trim();
 if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||email.length>254){
  toast('Enter the customer email address before sending.','bad');return;
 }
 if(state)state.recipient_email=email;
 const jobId=context().job?.id;
 squareBusy=true;rerender();
 try{
  const {data,error}=await sb.functions.invoke('square-invoice',{body:{
    action:'email',invoice_id:squareDraft.id,recipient_email:email
  }});
  if(error){let message=error.message||'Square email failed.';try{message=(await error.context?.json?.())?.error||message;}catch{}throw new Error(message);}
  if(data?.error)throw new Error(data.error);
  if(String(context().job?.id)===String(jobId))squareDraft=await loadSquareDraft(context().job);
  toast(`Square accepted the payment email for ${email}.`,'good');
 }catch(e){toast(e.message||'Could not send the payment email.','bad');}
 finally{squareBusy=false;rerender();}
}
function paymentLink(){return squareDraft?.processor_payment_url||squareDraft?.payment_links?.square||'';}
async function confirmReturnedTap(){
 let result;try{result=JSON.parse(localStorage.getItem('mm_square_pos_result')||'null');}catch{return;}
 if(!result||result.confirmed||result.error||!result.payment)return;
 let request;try{request=JSON.parse(result.data?.['com.squareup.pos.REQUEST_METADATA']||result.data?.state||'null');}catch{return;}
 if(!request?.request_id||String(request.invoice_id)!==String(squareDraft?.id))return;
 const {data,error}=await sb.functions.invoke('square-invoice',{body:{action:'confirm_pos_payment',invoice_id:request.invoice_id,request_id:request.request_id,transaction_id:result.payment}});
 if(error)throw await squareError(error,'Could not verify the returned tap payment.');if(data?.error)throw new Error(data.error);
 squareDraft=data.invoice;result.confirmed=true;localStorage.setItem('mm_square_pos_result',JSON.stringify(result));tapRequested=null;rerender();toast('Tap payment verified and added to this invoice.','good');await window.MobileMechanicRefreshJobStatuses?.();
}
async function openPaymentLink(){if(window.MobileMechanicRepairContract?.required()){try{await window.MobileMechanicRepairContract.show(squareDraft?.id,paymentLink(),{phone:context().job?.phone,email:recipientEmail()});}catch(e){toast(e.message,'bad');}return;}const url=paymentLink();if(!url)return toast('Publish the Square invoice first.','bad');window.open(url,'_blank','noopener');}
async function copyPaymentLink(){if(window.MobileMechanicRepairContract?.required())return openPaymentLink();const url=paymentLink();if(!url)return toast('Publish the Square invoice first.','bad');try{await navigator.clipboard.writeText(url);toast('Customer payment link copied.','good');}catch{toast(url,'good');}}
async function publishSquare(){if(squareBusy||!squareDraft?.id)return;squareBusy=true;rerender();try{const {data,error}=await sb.functions.invoke('square-invoice',{body:{action:'publish',invoice_id:squareDraft.id}});if(error)throw await squareError(error,'Could not publish Square invoice.');if(data?.error)throw new Error(data.error);squareDraft=await loadSquareDraft(context().job);rerender();toast(data?.payment_url?'Square payment link is ready.':'Square invoice published.','good');}catch(e){toast(e.message||'Could not publish Square invoice.','bad');}finally{squareBusy=false;rerender();}}
async function refreshSquare(){if(!squareDraft?.id)return;try{await confirmReturnedTap();if(squareDraft.processor_metadata?.source==='square_import'){const data=await squareSyncRequest({action:'import_invoice',job_id:context().job.id,external_invoice_id:squareDraft.processor_metadata.square_invoice_id});squareDraft=data.invoice;rerender();toast('Square invoice refreshed.','good');return;}const {data,error}=await sb.functions.invoke('square-invoice',{body:{action:'status',invoice_id:squareDraft.id}});if(error)throw await squareError(error,'Could not refresh Square status.');if(data?.error)throw new Error(data.error);squareDraft=await loadSquareDraft(context().job);rerender();toast(`Square invoice is ${String(data.status||'updated').replaceAll('_',' ')}.`,'good');}catch(e){toast(e.message||'Could not refresh Square status.','bad');}finally{await window.MobileMechanicRefreshJobStatuses?.();}}
function posCallbackUrl(){const url=new URL('square-pos-callback.html',location.href);url.search='';url.hash='';return url.toString();}
function posUrl(data){const ua=navigator.userAgent||'';if(/android/i.test(ua))return data.android_url;if(/iphone|ipad|ipod/i.test(ua))return data.ios_url;return data.ios_url||data.android_url;}
async function takeTapPayment(){if(tapBusy)return;if(!financialsLocked()&&!estimateComplete())return toast('Complete all labor and part prices before taking a payment.','bad');const requested=roundMoney(tapRequested===null?tapAmount():tapRequested);if(!(requested>0)||requested>tapAmount()){toast('Enter an amount greater than zero and no more than the remaining balance.','bad');return;}if(!(tapAmount()>0)){toast('This invoice has no collectible balance.','bad');return;}tapBusy=true;rerender();try{await save(true);const inv=await ensureTapInvoice();if(/^autotechniques/i.test(String(context().shop?.slug||context().shop?.name||''))&&!window.MobileMechanicJobPaperwork?.prepareCardSignature)throw new Error('Customer signing is not ready. Reopen the job before taking a payment.');if(window.MobileMechanicJobPaperwork&&!(await window.MobileMechanicJobPaperwork.prepareCardSignature(inv.id,requested)))return;const {data,error}=await sb.functions.invoke('square-invoice',{body:{action:'pos_checkout_link',invoice_id:inv.id,amount:requested,callback_url:posCallbackUrl(),note:`Mobile Mechanic AI job ${context().job?.customerName||''}`.trim()}});if(error)throw await squareError(error,'Could not open Square POS.');if(data?.error)throw new Error(data.error);const url=posUrl(data);if(!url)throw new Error('Square did not return a POS link.');toast('Opening Square Point of Sale for tap payment.','good');location.href=url;}catch(e){toast(e.message||'Could not open Square POS.','bad');}finally{tapBusy=false;rerender();}}
function openHistory(){document.querySelector('[data-nxe-history-modal]')?.remove();const jobs=priorJobs(),wrap=document.createElement('div');wrap.className='nxe-history-modal';wrap.dataset.nxeHistoryModal='1';wrap.innerHTML=`<div class="nxe-history-card"><div class="nxe-history-head"><h3>Previous Jobs</h3><button class="nxe-history-close" type="button" data-nxe-history-close aria-label="Close">×</button></div>${jobs.length?jobs.map(j=>`<div class="nxe-history-row"><b>${esc(vehicleText(j.vehicle)||'Vehicle')} • ${esc(j.status||'Job')}</b><small>${esc(j.complaint||'No complaint saved.')}</small></div>`).join(''):'<div class="nxe-empty">No previous jobs for this customer or vehicle.</div>'}</div>`;document.body.appendChild(wrap);}
function closeHistory(){document.querySelector('[data-nxe-history-modal]')?.remove();}
function refreshInvoiceAmounts(){
  const root=document.querySelector('[data-next-invoice]');
  if(!root||!state||financialsLocked())return;
  const display=(key,amount)=>{const node=root.querySelector('[data-nxe-total="'+key+'"]');if(node)node.textContent=money(amount);};
  display('parts',partsTotal());display('labor',laborTotal());
  display('tax',taxTotal());display('travel',travelTotal());display('grand',estimateTotal());
  display('deposit',chosenDeposit());display('balance',Math.max(0,roundMoney(estimateTotal()-chosenDeposit())));
  for(const type of ['parts','labor'])for(const [index,line] of state[type].entries()){
    const node=root.querySelector('[data-nxe-line-total="'+type+'"][data-nxe-index="'+index+'"]');
    if(node)node.textContent=money(line.amount);
  }
}
function queueInvoiceSave(silent=true){
  const jobId=context().job?.id;
  saveQueue=saveQueue.catch(()=>{}).then(()=>{
    if(!jobId || String(context().job?.id)!==String(jobId))return;
    return save(silent);
  });
  return saveQueue;
}
function editInvoiceField(el){
 if(!state||financialsLocked())return false;
 const index=Number(el.dataset.nxeIndex);
 const type=el.dataset.nxeType;
 if(el.matches('[data-nxe-name]')){if(state[type]?.[index])state[type][index].name=el.value;return true;}
 if(el.matches('[data-nxe-unit-price],[data-nxe-quantity]')){
  const part=state.parts[index];if(!part)return false;
  if(el.matches('[data-nxe-quantity]'))part.quantity=Math.max(1,Math.floor(Number(el.value)||1));
  else part.unit_price=el.value===''?null:roundMoney(Math.max(0,Number(el.value)||0));
  part.amount=part.unit_price===null?null:roundMoney(part.unit_price*part.quantity);
  return true;
 }
 if(el.matches('[data-nxe-flat-amount],[data-nxe-hours],[data-nxe-rate],[data-nxe-labor-kind]')){
  const line=state.labor[index];if(!line)return false;
  if(el.matches('[data-nxe-labor-kind]')){
   line.flat_fee=el.checked;
   if(line.flat_fee)line.amount=line.amount??null;
   else{line.hours=line.hours??null;line.rate=line.rate??shopRate();}
  }else if(el.matches('[data-nxe-flat-amount]'))line.amount=el.value===''?null:roundMoney(Math.max(0,Number(el.value)||0));
  else if(el.matches('[data-nxe-hours]'))line.hours=el.value===''?null:Math.max(0,Number(el.value)||0);
  else line.rate=el.value===''?shopRate():Math.max(0,Number(el.value)||0);
  recalc(line);return true;
 }
 if(el.matches('[data-nxe-deposit-mode]')){state.deposit_mode=el.value;return true;}
 if(el.matches('[data-nxe-deposit-amount]')){if(state.deposit_mode==='percent')state.deposit_percent=el.value===''?null:Math.min(100,Math.max(0,Number(el.value)||0));else state.deposit_amount=el.value===''?null:roundMoney(Math.max(0,Number(el.value)||0));return true;}
 return false;
}
function bind(){
 document.addEventListener('input',e=>{
   const el=e.target;
   if(el.matches?.('[data-nxe-quick-text]')){if(state&&!financialsLocked())state.quick_estimate_text=el.value;return;}
   if(el.matches?.('[data-nxe-tap-amount]')){tapRequested=el.value===''?0:Number(el.value);const button=document.querySelector('[data-nxe-tap-square]');if(button)button.textContent=`Take Tap Payment ${money(tapRequested)}`;return;}
   if(el.matches?.('[data-nxe-import-search]')){renderImportRows();return;}
   if(!el.closest?.('[data-next-invoice]')||el.matches('select,[type="checkbox"]'))return;
   if(el.matches('[data-nxe-recipient-email]')){if(state)state.recipient_email=el.value.trim();return;}
   if(editInvoiceField(el))refreshInvoiceAmounts();
 });
 document.addEventListener('keydown',e=>{if(e.key==='Escape')closeImport();});
 document.addEventListener('change',e=>{
  const el=e.target;
  if(!el.closest?.('[data-next-invoice]'))return;
  if(editInvoiceField(el)){
    if(el.matches('select,[type="checkbox"]'))rerender();
    else refreshInvoiceAmounts(); // Do not destroy the Save/Print button during blur.
    queueInvoiceSave(true).catch(()=>{});
  }
 },true);
 document.addEventListener('click',e=>{
  if(e.target.closest?.('[data-nxe-record-payment]')){e.preventDefault();openReceivedPayment();return;}
  if(e.target.closest?.('[data-nxe-payment-close]')||e.target.matches?.('[data-received-payment-modal]')){e.preventDefault();closeReceivedPayment();return;}
  if(e.target.closest?.('[data-nxe-payment-save]')){e.preventDefault();saveReceivedPayment();return;}
  const matched=e.target.closest?.('[data-nxe-match-payment]');if(matched){e.preventDefault();matchReceivedPayment(matched.dataset.nxeMatchPayment);return;}
  if(e.target.closest?.('[data-nxe-import-square],[data-nxe-import-reload]')){e.preventDefault();openImport();return;}
  if(e.target.closest?.('[data-nxe-import-close]')||e.target.matches?.('[data-nxe-import-modal]')){e.preventDefault();closeImport();return;}
  const imported=e.target.closest?.('[data-nxe-import-id]');if(imported){e.preventDefault();attachImport(imported.dataset.nxeImportId);return;}
  if(e.target.closest?.('[data-nxe-dictate]')){e.preventDefault();dictateQuick();return;}
  if(e.target.closest?.('[data-nxe-quick-apply]')){e.preventDefault();applyQuickEstimate();return;}
  const a=e.target.closest?.('[data-nxe-add]');if(a){e.preventDefault();add(a.dataset.nxeAdd);return;}
  const r=e.target.closest?.('[data-nxe-remove]');if(r&&state&&!financialsLocked()){e.preventDefault();state[r.dataset.nxeType].splice(Number(r.dataset.nxeIndex),1);rerender();queueInvoiceSave(true).catch(()=>{});return;}
  if(e.target.closest?.('[data-nxe-save-draft]')){e.preventDefault();createSquareDraft();return;}
  if(e.target.closest?.('[data-nxe-create-square]')){e.preventDefault();createSquareDraft();return;}
  if(e.target.closest?.('[data-nxe-email-square]')){e.preventDefault();emailSquareInvoice();return;}
  if(e.target.closest?.('[data-nxe-open-square-dashboard]')){e.preventDefault();openSquareDashboard();return;}
  if(e.target.closest?.('[data-nxe-publish-square]')){e.preventDefault();publishSquare();return;}
  if(e.target.closest?.('[data-nxe-open-payment-link]')){e.preventDefault();openPaymentLink();return;}
  if(e.target.closest?.('[data-nxe-copy-payment-link]')){e.preventDefault();copyPaymentLink();return;}
  if(e.target.closest?.('[data-nxe-refresh-square]')){e.preventDefault();refreshSquare();return;}
  if(e.target.closest?.('[data-nxe-tap-square]')){e.preventDefault();takeTapPayment();return;}
  if(e.target.closest?.('[data-nxe-history]')){e.preventDefault();openHistory();return;}
  if(e.target.closest?.('[data-nxe-history-close]')){e.preventDefault();closeHistory();return;}
  if(e.target.matches?.('[data-nxe-history-modal]'))closeHistory();
 },true);
}
async function mount(){if(mounting||document.querySelector('[data-next-invoice]'))return;const {db,job}=context();if(db.session?.role!=='shop'||!job||!canManagePayments())return;const work=document.querySelector('[data-job-work-order]');if(!work)return;mounting=true;try{css();const [loaded,existing]=await Promise.all([load(job),loadSquareDraft(job)]);squareDraft=existing;state=stateFromExistingInvoice(loaded,existing);if(!work.isConnected||String(context().job?.id)!==String(job.id)||document.querySelector('[data-next-invoice]'))return;work.insertAdjacentHTML('afterend',markup());try{await confirmReturnedTap();}catch(error){toast(error.message,'bad');}}finally{mounting=false;}}
window.MobileMechanicInvoiceEditor={flushSave:()=>queueInvoiceSave(true)};
bind();new MutationObserver(()=>setTimeout(mount,0)).observe(document.documentElement,{childList:true,subtree:true});window.addEventListener('hashchange',()=>{state=null;squareDraft=null;tapRequested=null;closeHistory();closeImport();setTimeout(mount,150);});setTimeout(mount,900);
})();



