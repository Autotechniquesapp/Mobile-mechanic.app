const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const {JSDOM}=require('jsdom');
const app=fs.readFileSync('app.js','utf8');
test('empty work-board columns collapse without hiding active jobs',()=>{
  const dom=new JSDOM('<body></body>');
  const s={jobs:[{id:'waiting',status:'AI Pre-Workup',customerName:'Waiting'},{id:'done',status:'Completed'}]};
  const ctx={currentShop:()=>s,esc:String,vehicleText:()=>'',assetTerm:()=>'',ic:()=>'',pageTitle:()=>'',scheduleWindow:()=>'',shopShell:h=>dom.window.document.body.innerHTML=h};
  vm.runInNewContext(app.slice(app.indexOf('function jobs(){'),app.indexOf('function jobById('))+';jobs();',ctx);
  const doc=dom.window.document;
  assert.ok(doc.querySelector('[data-open-job="waiting"]').closest('details').open);
  assert.equal(doc.querySelector('[data-open-job="done"]'),null);
  for(const col of doc.querySelectorAll('.ops-board-col'))if(!col.querySelector('[data-open-job]'))assert.equal(col.open,false);
  dom.window.close();
});
test('appearance preferences are per-user, per-shop and display shop timezone',()=>{
  const {window:w}=new JSDOM('',{url:'https://www.mobile-mechanic.app/',runScripts:'outside-only'});
  const key='mobile_mechanic_ai_approved_v7';
  function session(userId,shopId){w.localStorage.setItem(key,JSON.stringify({session:{userId,shopId},shops:{a:{timezone:'America/Phoenix'},b:{timezone:'America/New_York'}}}));}
  session('one','a');w.eval(fs.readFileSync('schedule-time.js','utf8'));const st=w.MobileMechanicScheduleTime;
  assert.equal(st.savePreferences({dateFormat:'numeric',hour12:false,showQuickActions:false}),true);
  assert.equal(st.formatDate('2027-01-01T03:00:00Z'),'12/31/2026');
  assert.equal(st.formatTime('2027-01-01T03:00:00Z'),'20:00');
  assert.equal(st.requestedLabel('12/31/2026 at 8:00 PM'),'20:00 · 12/31/2026');
  session('two','a');assert.equal(st.preferences().hour12,true);
  session('one','b');assert.equal(st.preferences().showQuickActions,true);
  session('one','a');assert.equal(st.preferences().showQuickActions,false);
  w.close();
});
test('fleet groups existing customer vehicles and exact unit jobs, and searches VIN',()=>{
  const dom=new JSDOM('<body></body>'),doc=dom.window.document;
  const s={customers:[{id:'co',name:'Truck Co',vehicles:[{id:'v1',make:'Ford',vin:'VIN1'},{id:'v2',make:'Ram',vin:'VIN2'}]},{id:'other',name:'Other',vehicles:[{id:'v3',make:'Ford',vin:'VIN3'}]}],jobs:[{id:'one',customerId:'co',vehicle:{id:'v1'},complaint:'Oil change',status:'Completed',createdAt:'2026-12-01'},{id:'two',customerId:'other',vehicle:{id:'v3'},complaint:'Brakes',status:'In Progress'}]};
  const esc=v=>String(v??'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
  vm.runInNewContext(app.slice(app.indexOf('function fleet(){'),app.indexOf('function roadside(){'))+';fleet();',{currentShop:()=>s,document:doc,esc,assetTerm:()=>'',vehicleText:v=>v.make,scheduleWindow:()=>'',pageTitle:()=>'',shopShell:h=>doc.body.innerHTML=h});
  assert.equal(doc.querySelectorAll('.fleet-unit').length,3);assert.equal(doc.querySelector('[data-open-job="one"]').closest('.fleet-unit').querySelector('summary b').textContent,'Ford');
  const search=doc.getElementById('fleetSearch');search.value='vin3';search.dispatchEvent(new dom.window.Event('input'));assert.equal(doc.querySelectorAll('.fleet-account:not([hidden])').length,1);assert.match(doc.querySelector('.fleet-account:not([hidden])').textContent,/Other/);
  dom.window.close();
});
test('platform user management validates role and selected-shop membership before requesting a reset',async()=>{
  const ts=fs.readFileSync('supabase/functions/platform-admin/index.ts','utf8');
  const source=require('node:module').stripTypeScriptTypes(ts.replace(/^import[^\n]+\n/,''));
  let handler,role='platform_owner',member={user_id:'target',status:'active'},requests=[],authReads=[],queries=[];
  const q=(table)=>{const filters={};const chain={select(){return chain},eq(k,v){filters[k]=v;return chain},order(){return chain},limit(){return chain},insert:async()=>({}),maybeSingle:async()=>{queries.push({table,filters:{...filters}});return {data:table==='platform_admins'?{active:true,role}:table==='shop_members'?member:{} }},single:async()=>({data:{shop_id:'s',comped_permanent:true}}),then(resolve){return Promise.resolve({data:[member]}).then(resolve)}};return chain;};
  const createClient=(url,key,options)=>key==='service'?{from:q,auth:{admin:{getUserById:async id=>{authReads.push(id);return {data:{user:{email:'actual@example.invalid',user_metadata:{full_name:'Member'}}}}}}}}:options?.global?{auth:{getUser:async()=>({data:{user:{id:'owner'}}})}}:{auth:{resetPasswordForEmail:async(email,options)=>{requests.push({email,options});return {error:null}}}};
  vm.runInNewContext(source,{createClient,Deno:{env:{get:k=>k.endsWith('SERVICE_ROLE_KEY')?'service':k.endsWith('ANON_KEY')?'anon':'https://test.invalid'},serve:fn=>handler=fn},Response,Request,crypto,TextEncoder,Date,console});
  const call=body=>handler(new Request('https://test.invalid',{method:'POST',headers:{Authorization:'Bearer fake'},body:JSON.stringify(body)}));
  role='support_admin';assert.equal((await call({action:'send_shop_user_reset',shop_id:'s',user_id:'target'})).status,403);assert.equal(requests.length,0);
  role='platform_owner';member=null;assert.equal((await call({action:'send_shop_user_reset',shop_id:'s',user_id:'target'})).status,404);assert.equal(requests.length,0);
  member={user_id:'target',status:'active',role:'technician'};
  const list=await (await call({action:'shop_users',shop_id:'s'})).json();assert.equal(list.users[0].email,'actual@example.invalid');
  assert.equal((await call({action:'send_shop_user_reset',shop_id:'s',user_id:'target',email:'attacker@example.invalid'})).status,200);
  assert.equal(requests[0].email,'actual@example.invalid');assert.equal(requests[0].options.redirectTo,'https://www.mobile-mechanic.app/');
  assert.ok(queries.some(x=>x.table==='shop_members'&&x.filters.shop_id==='s'&&x.filters.user_id==='target'));
});
