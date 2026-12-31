(() => {
'use strict';
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const text=value=>typeof value==='string'?value.trim():'';
function destination(row={}) {
  row=row||{};
  const loc=row.currentLocation||row.current_location||{};
  const address=[row.serviceAddress,row.service_address,row.jobAddress,row.job_address,row.location,row.location?.raw,row.location?.address,loc.raw,loc.address,row.address].map(text).find(Boolean);
  if(address)return address;
  const lat=loc.latitude??loc.lat??row.location?.latitude??row.location?.lat;
  const lng=loc.longitude??loc.lng??loc.lon??row.location?.longitude??row.location?.lng;
  if(lat==null||lng==null||String(lat).trim()===''||String(lng).trim()==='')return '';
  return Number.isFinite(Number(lat))&&Number.isFinite(Number(lng))&&Math.abs(Number(lat))<=90&&Math.abs(Number(lng))<=180?`${Number(lat)},${Number(lng)}`:'';
}
const id=value=>String(value??'');
const phone=value=>String(value||'').replace(/\D/g,'').replace(/^1(?=\d{10}$)/,'');
const email=value=>text(value).toLowerCase();
function sameContact(a={},b={}) {
  const p=phone(a.phone),e=email(a.email);
  return Boolean((p.length===10&&p===phone(b.phone))||(e&&e===email(b.email)));
}
function customerForJob(shop,job) {
  const key=id(job?.customerId||job?.customer_id);
  return key?shop?.customers?.find(c=>id(c.id)===key):null;
}
function forCustomer(shop,customer) {
  if(!customer)return '';
  const matches=(shop?.customers||[]).filter(c=>id(c.id)===id(customer.id)||sameContact(c,customer));
  const ids=new Set([id(customer.id),...matches.map(c=>id(c.id))].filter(Boolean));
  const jobs=(shop?.jobs||[]).filter(j=>ids.has(id(j.customerId||j.customer_id))).sort((a,b)=>id(b.createdAt).localeCompare(id(a.createdAt)));
  return destination(customer)||matches.map(destination).find(Boolean)||jobs.map(destination).find(Boolean)||'';
}
function forJob(shop,job) {
  return job?destination(job)||destination(customerForJob(shop,job)||{})||'':'';
}
// Only exact converted job IDs or normalized contact details may supply a recovered address.
function intakeForJob(intakes,jobId) {
  return id(jobId)?(intakes||[]).filter(i=>id(i.converted_job_id)===id(jobId)).map(destination).find(Boolean)||'':'';
}
function intakeForCustomer(intakes,customer) {
  return (intakes||[]).filter(i=>sameContact(customer,i)).map(destination).find(Boolean)||'';
}
function markup(address) {
  const value=text(address);
  return `<div class="mma-customer-address" data-customer-address style="margin:6px 0;line-height:1.5;overflow-wrap:anywhere"><b>Address:</b> ${value?`<a href="https://www.google.com/maps/dir/?api=1&amp;destination=${encodeURIComponent(value)}&amp;travelmode=driving" target="_blank" rel="noopener" style="color:inherit;text-decoration:underline;text-underline-offset:3px">${esc(value)}</a>`:'Not saved'}</div>`;
}
window.MobileMechanicCustomerAddress={destination,customerForJob,forCustomer,forJob,intakeForJob,intakeForCustomer,markup};
})();
