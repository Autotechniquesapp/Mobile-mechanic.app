(() => {
'use strict';
const KEY='mobile_mechanic_ai_approved_v7';
function context(){try{const db=JSON.parse(localStorage.getItem(KEY)||'{}');return {shop:db.shops?.[db.session?.shopId],sid:db.session?.shopId};}catch{return {};}}
function required(){const {shop}=context();return shop?.slug==='autotechniques'||/^autotechniques$/i.test(String(shop?.name||''));}
function esc(value){return String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
async function createLink(invoiceId,originalUrl){
 if(!required())return originalUrl;
 if(!invoiceId)throw new Error('Attach this Square invoice to a job before sharing its repair contract.');
 const sid=context().sid;
 const {data,error}=await window.MobileMechanicSupabase.rpc('create_customer_repair_payment',{p_invoice_id:invoiceId});
 if(error)throw error;
 if(sid!==context().sid)throw new Error('Shop changed. Reopen the invoice.');
 if(!/^[a-f0-9]{64}$/i.test(data?.token||''))throw new Error('Could not create the secure contract link.');
 // Android's local origin must never be sent to customers.
 const url=new URL('https://mobile-mechanic.app/');url.searchParams.set('signInvoice',data.token);return url.href;
}
async function show(invoiceId,originalUrl,options={}){
 const url=await createLink(invoiceId,originalUrl);
 document.querySelector('[data-repair-payment-dialog]')?.remove();
 const box=document.createElement('div');box.className='modal-backdrop';box.dataset.repairPaymentDialog='';
 const text=`Please review and sign your AutoTechniques repair agreement, then continue to Square to pay: ${url}`;
 const phone=String(options.phone||'').replace(/[^+\d]/g,'');
 box.innerHTML=`<section class="modal"><div class="modal-head"><h2>Repair contract & payment link</h2><button class="close-btn" data-contract-close aria-label="Close">×</button></div><p>The customer signs the agreement before continuing to Square. No message is sent automatically.</p><input aria-label="Contract and payment link" readonly value="${esc(url)}"><div class="btn-row"><button class="btn btn-primary" data-contract-copy>Copy Link</button><a class="btn btn-primary" href="sms:${esc(phone)}?body=${esc(encodeURIComponent(text))}">Create a Text</a><button class="btn btn-soft" data-contract-share>Share</button><a class="btn btn-soft" href="mailto:${esc(encodeURIComponent(options.email||''))}?subject=AutoTechniques%20repair%20agreement&body=${esc(encodeURIComponent(text))}">Create Email</a><a class="btn btn-soft" href="${esc(url)}" target="_blank" rel="noopener noreferrer">Open for Customer</a></div><p data-contract-status aria-live="polite"></p></section>`;
 document.body.appendChild(box);box.querySelector('[data-contract-close]').onclick=()=>box.remove();
 const status=msg=>{box.querySelector('[data-contract-status]').textContent=msg;};
 box.querySelector('[data-contract-copy]').onclick=async()=>{try{await navigator.clipboard.writeText(url);status('Contract and payment link copied.');}catch{status('Select and copy the link above.');}};
 box.querySelector('[data-contract-share]').onclick=async()=>{try{if(navigator.share)await navigator.share({title:'AutoTechniques repair agreement',text,url});else{await navigator.clipboard.writeText(url);status('Contract and payment link copied.');}}catch(e){if(e.name!=='AbortError')status('Select and copy the link above.');}};
 return url;
}
window.MobileMechanicRepairContract={required,createLink,show};
})();

