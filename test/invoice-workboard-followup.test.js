const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const {JSDOM}=require('jsdom');
const app=fs.readFileSync('app.js','utf8'),editor=fs.readFileSync('next-invoice.js','utf8');
const part=(source,a,b)=>source.slice(source.indexOf(a),source.indexOf(b,source.indexOf(a)));
const settle=()=>new Promise(r=>setImmediate(r));
test('work board groups every active job once, shows date/address and allows rescheduling',()=>{
 const dom=new JSDOM('<body></body>'),d=dom.window.document;
 const date=offset=>new Date(Date.now()+offset*86400000).toISOString();
 const jobs=[{id:'old',status:'Scheduled',scheduledStart:date(-3),location:'Old address'},{id:'today',status:'Scheduled',scheduledStart:date(0),location:'Today address'},{id:'future',status:'Scheduled',scheduledStart:date(3),location:'Future address'},{id:'approval',status:'Awaiting Approval'},{id:'working',status:'In Progress'},{id:'done',status:'Completed'}];
 vm.runInNewContext(part(app,'function jobs(){','function jobById(')+';jobs();',{currentShop:()=>({jobs}),esc:String,vehicleText:()=>'',assetTerm:()=>'',ic:()=>'',pageTitle:()=>'',scheduleWindow:j=>j.scheduledStart,shopShell:h=>d.body.innerHTML=h});
 for(const [id,group] of [['old','Past / Overdue'],['today','Today'],['future','Upcoming'],['approval','Awaiting Approval'],['working','In Progress']]){
  const cards=d.querySelectorAll('[data-open-job="'+id+'"]');assert.equal(cards.length,1);assert.match(cards[0].closest('details').querySelector('summary').textContent,new RegExp(group));
 }
 const old=d.querySelector('[data-open-job="old"]');assert.match(old.textContent,/Old address/);assert.match(old.querySelector('.ops-job-scheduled').textContent,/T/);assert.match(old.querySelector('[data-action="schedule-job"]').textContent,/Reschedule/);
 assert.equal(d.querySelector('[data-open-job="done"]'),null);dom.window.close();
});
test('asynchronous labor guide mounting is idempotent even during rapid DOM mutations',async t=>{
 const dom=new JSDOM('<body><section data-job-work-order><div class="jwo-complaint">Complaint</div></section></body>',{url:'https://mobile-mechanic.app',runScripts:'outside-only'});
 t.after(()=>dom.window.close());const w=dom.window,d=w.document,timers=[];w.setTimeout=fn=>timers.push(fn);
 let observer,finish;
 w.MutationObserver=class{constructor(fn){observer=fn}observe(){}};
 w.localStorage.setItem('mobile_mechanic_ai_approved_v7',JSON.stringify({session:{role:'shop',shopId:'a',activeJobId:'j'},shops:{a:{jobs:[{id:'j'}]}}}));
 w.MobileMechanicSupabase={from(){const q={select:()=>q,eq:()=>q,in:()=>new Promise(resolve=>finish=resolve)};return q;}};
 const script=fs.readFileSync('labor-data-integrations.js','utf8');w.eval(script);w.eval(script);
 observer();observer();observer();const tasks=timers.splice(0).map(fn=>fn());
 assert.ok(finish);finish({data:[{provider:'identifix',public_settings:{preferred:true}}]});await Promise.all(tasks);
 assert.equal(d.querySelectorAll('[data-labor-guide-button]').length,1);
 observer();await Promise.all(timers.splice(0).map(fn=>fn()));assert.equal(d.querySelectorAll('[data-labor-guide-button]').length,1);
});
test('quick estimate uses explicit prices, shop labor rate only when needed, and leaves missing part prices blank',()=>{
 const ctx={roundMoney:v=>Math.round(v*100)/100};
 vm.runInNewContext(part(editor,'function parseQuickEstimate(','function quickEstimateMarkup(')+';globalThis.parse=parseQuickEstimate;',ctx);
 const lines=JSON.parse(JSON.stringify(ctx.parse('Labor water pump replacement 2 hours at $100 per hour; part water pump $85; part 2 gaskets at $10 each; part coolant; labor diagnosis 1 hour',125)));
 assert.equal(lines.labor[0].name,'water pump replacement');assert.equal(lines.labor[0].amount,200);
 assert.equal(lines.parts[0].name,'water pump');assert.equal(lines.parts[0].amount,85);
 assert.equal(lines.parts[1].quantity,2);assert.equal(lines.parts[1].amount,20);
 assert.equal(lines.parts[2].amount,null);assert.equal(lines.labor[1].amount,125);
 const flat=ctx.parse('labor replace starter 150 dollars',100);assert.equal(flat.labor[0].amount,150);
 assert.equal(ctx.parse('labor 2 hours $120',100).labor[0].amount,120);
});
test('new drafts never add tax or travel automatically, previous invoice charges are preserved',()=>{
 const ctx={roundMoney:v=>Math.round((Number(v)||0)*100)/100};
 vm.runInNewContext(part(editor,'function blank(){','function partAmount(')+part(editor,'function stateFromExistingInvoice(','function recalc(')+part(editor,'function recalc(','function financialsLocked(')+';globalThis.blankInvoice=blank;globalThis.loadInvoice=stateFromExistingInvoice;globalThis.calc=()=>[taxTotal(),travelTotal(),estimateTotal()];',ctx);
 ctx.state=ctx.blankInvoice();assert.equal(ctx.state.tax_enabled,false);assert.equal(ctx.state.travel_enabled,false);
 ctx.state=ctx.loadInvoice(ctx.state,{tax:9.27,line_items:[{kind:'labor',description:'Repair',amount:100},{kind:'travel',description:'Travel',amount:25}],processor_metadata:{tax_rate:8.4,travel_fee:50}});
 assert.deepEqual(Array.from(ctx.calc()),[9.27,25,134.27]);
 assert.match(editor,/state\.parts\.push\(\{name:''/);assert.match(editor,/state\.labor\.push\(\{name:'Labor'/);
 for(const attr of ['data-nxe-tax-enabled','data-nxe-travel-enabled'])assert.ok(!editor.includes(attr));
});
test('service guide card has actionable provider links and does not claim automatic retrieval',async t=>{
 const dom=new JSDOM('<body><div id="host"></div></body>',{url:'https://mobile-mechanic.app',runScripts:'outside-only'});t.after(()=>dom.window.close());const w=dom.window,d=w.document;w.fetch=async()=>({ok:true,json:async()=>({results:[]})});
 w.eval(fs.readFileSync('service-information.js','utf8'));w.MobileMechanicServiceInformation.render(d.querySelector('#host'),{job:{vehicle:{year:2015,make:'Honda',model:'CR-V',engine:'2.4L'}}});
 d.querySelector('[data-service-query]').value='water pump';d.querySelector('[data-service-category="parts-labor"]').click();await settle();
 assert.match(d.querySelector('[data-provider-query]').value,/2015 Honda CR-V 2.4L water pump/);
 assert.match(d.querySelector('.service-provider').textContent,/Automatic retrieval is not connected/);
 assert.match(d.querySelector('.service-provider a').href,/dh\.identifix\.com/);
});
