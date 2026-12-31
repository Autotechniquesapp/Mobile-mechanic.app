const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const read=p=>fs.readFileSync(p,'utf8');
const window={};vm.runInNewContext(read('customer-address.js'),{window});
const api=window.MobileMechanicCustomerAddress;
const customer={id:'c1',name:'Example Customer',phone:'(928) 555-0101',address:'100 Main St, Yuma, AZ'};
const other={id:'c2',name:customer.name,phone:'928-555-0102',address:'200 Other St'};
const shop={customers:[customer,other],jobs:[]};
test('job service address takes priority, falling back to the exact linked customer',()=>{
  assert.equal(api.forJob(shop,{customerId:'c1',location:'300 Service St'}),'300 Service St');
  assert.equal(api.forJob(shop,{customerId:'c1',location:' '}),customer.address);
  assert.equal(api.forJob(shop,{customerId:'c2'}),other.address);
  assert.equal(api.forJob(shop,{customerName:customer.name}),'');
});
test('legacy intake recovery uses the converted job ID or exact contact, never customer name',()=>{
  const intakes=[{customer_name:customer.name,phone:other.phone,converted_job_id:'other',address:other.address},{phone:'+1 928 555 0101',converted_job_id:'job',address:'400 Intake St'}];
  assert.equal(api.intakeForJob(intakes,'job'),'400 Intake St');
  assert.equal(api.intakeForCustomer(intakes,customer),'400 Intake St');
  assert.equal(api.intakeForCustomer(intakes,{name:customer.name}),'');
});
test('customer profile uses another saved record or their own service history, never an unrelated customer',()=>{
  const noAddress={...customer,address:''};
  assert.equal(api.forCustomer({customers:[noAddress,other],jobs:[{customerId:'c1',location:'500 Visit St'}]},noAddress),'500 Visit St');
  assert.equal(api.forCustomer({customers:[noAddress,other],jobs:[]},noAddress),'');
});
test('GPS coordinates are accepted, invalid or absent GPS is not rendered as an address',()=>{
  assert.equal(api.destination({current_location:{latitude:'32.7',longitude:'-114.6'}}),'32.7,-114.6');
  assert.equal(api.destination({current_location:{latitude:null,longitude:null}}),'');
  assert.equal(api.destination({current_location:{latitude:100,longitude:0}}),'');
  assert.equal(api.destination({current_location:{latitude:'',longitude:''}}),'');
});
test('address links encode directions and escape untrusted markup; missing address is explicit',()=>{
  const address='<script>alert("x")</script> & Main St',markup=api.markup(address);
  assert.ok(!markup.includes('<script>'));
  const href=markup.match(/href="([^"]+)"/)[1].replaceAll('&amp;','&');
  assert.equal(new URL(href).searchParams.get('destination'),address);
  assert.match(api.markup(''),/Not saved/);
  assert.doesNotMatch(api.markup(''),/href=/);
});
test('Square invoice rows show the exact job location or linked customer address before action buttons',()=>{
  const square=read('square-sync.js'),from=square.indexOf('function invoiceRow(row)'),to=square.indexOf('function paymentRow(',from);
  const render=vm.runInNewContext(square.slice(from,to)+';invoiceRow',{window,context:()=>({shop:{...shop,jobs:[{id:'j1',customerId:'c1',location:'600 Actual St'}]}}),esc:String,money:String});
  const base={status:'UNPAID',source:'mirror',total:25,paid:0,balance:25};
  assert.match(render({...base,jobId:'j1',customerAddress:other.address}),/600 Actual St/);
  assert.doesNotMatch(render({...base,jobId:'j1',customerAddress:other.address}),/200 Other St/);
  assert.match(render({...base,customerAddress:other.address}),/200 Other St/);
  assert.match(render(base),/Not saved/);
});
test('address helper is loaded before workspace bootstrap and embedded explicitly in job and invoice screens',()=>{
  const html=read('index.html'),app=read('app.js'),invoice=read('next-invoice.js');
  assert.ok(html.indexOf('customer-address.js?')<html.indexOf('supabase-production.js?'));
  assert.match(app,/MobileMechanicCustomerAddress\.forCustomer\(s,c\)/);
  assert.equal((app.match(/MobileMechanicCustomerAddress\.forJob\(s,j\)/g)||[]).length,2);
  assert.match(invoice,/MobileMechanicCustomerAddress\.forJob\(shop,job\)/);
  assert.match(read('record-links.js'),/addressBox&&recovered/);
  assert.match(read('supabase-production.js'),/intakeForJob\(intakesRes.data,j.id\)/);
});
