const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const {JSDOM}=require('jsdom');
const tick=async()=>{for(let i=0;i<5;i++)await new Promise(r=>setImmediate(r));};
function setup(row,fail=false){
 const dom=new JSDOM('<main id="app"></main>',{url:'https://mobile-mechanic.app/?signInvoice='+'a'.repeat(64),runScripts:'outside-only'}),w=dom.window,calls=[];
 w.setTimeout=()=>{};w.MobileMechanicSupabase={rpc:async(name,args)=>{calls.push({name,args});if(name==='sign_customer_invoice_acceptance'){if(fail)return {error:{message:'Invoice changed'}};row.status='signed';row.signature_name=args.p_name;row.signed_at=new Date().toISOString();row.payment_url='https://square.link/u/test';}return {data:row};}};
 w.eval(fs.readFileSync('estimate-approvals.js','utf8'));return {w,calls,close:()=>w.close()};
}
function row(status='pending'){return {status,expires_at:'2027-01-01',snapshot:{online_payment:true,shop:{name:'AutoTechniques'},invoice:{total:100,balance:100,line_items:[{description:'Repair',amount:100}]},repair_contract:{version:'2026-12-02',title:'Repair agreement',clauses:[{title:'Repairs by others',text:'Unrelated services do not void coverage. <script>bad()</script>'}]},payment_terms:{deposit:40}}};}
test('contract requires name and intent, then reveals Square only after persisted signature; printable copy remains',async()=>{
 const r=row(),x=setup(r);await x.w.MobileMechanicEstimatePublic();const d=x.w.document;
 assert.match(d.body.textContent,/Unrelated services do not void/);assert.equal(d.querySelector('script'),null);assert.equal(d.querySelector('a[href*="square.link"]'),null);
 d.querySelector('#invoiceSignatureSubmit').click();await tick();assert.equal(x.calls.filter(x=>x.name==='sign_customer_invoice_acceptance').length,0);
 d.querySelector('#invoiceSignatureName').value='TEST CUSTOMER';d.querySelector('#invoiceSignatureAccept').checked=true;d.querySelector('#invoiceSignatureSubmit').click();await tick();
 assert.equal(d.querySelector('a[href*="square.link"]').getAttribute('rel'),'noreferrer');assert.ok(d.querySelector('#printSignedContract'));assert.match(d.body.textContent,/Signing does not mark the invoice paid/);x.close();
});
test('failed signing stays on contract and never opens payment',async()=>{const x=setup(row(),true);await x.w.MobileMechanicEstimatePublic();const d=x.w.document;d.querySelector('#invoiceSignatureName').value='TEST CUSTOMER';d.querySelector('#invoiceSignatureAccept').checked=true;d.querySelector('#invoiceSignatureSubmit').click();await tick();assert.equal(d.querySelector('a[href*="square.link"]'),null);assert.equal(d.querySelector('#invoiceSignatureSubmit').disabled,false);x.close();});
for(const status of ['pending','changed','expired','revoked','closed'])test(`${status} never renders a payment destination`,async()=>{const r=row(status);r.payment_url='https://square.link/u/test';const x=setup(r);await x.w.MobileMechanicEstimatePublic();assert.equal(x.w.document.querySelector('a[href*="square.link"]'),null);x.close();});
for(const url of ['javascript:alert(1)','https://square.link.evil.example/pay','https://evil.example'])test(`rejects unsafe destination ${url}`,async()=>{const r=row('signed');r.payment_url=url;const x=setup(r);await x.w.MobileMechanicEstimatePublic();assert.equal(x.w.document.querySelector('a'),null);x.close();});
test('Android sharing uses the public app link, encodes SMS, and never sends a message',async()=>{
 const dom=new JSDOM('<body></body>',{url:'https://localhost/',runScripts:'outside-only'}),w=dom.window,calls=[];
 w.localStorage.setItem('mobile_mechanic_ai_approved_v7',JSON.stringify({session:{shopId:'s'},shops:{s:{slug:'autotechniques'}}}));
 w.MobileMechanicSupabase={rpc:async(n,a)=>{calls.push({n,a});return {data:{token:'a'.repeat(64)}};}};
 w.eval(fs.readFileSync('repair-contract.js','utf8'));await w.MobileMechanicRepairContract.show('invoice',null,{phone:'(928) 555-1234'});
 assert.equal(calls[0].n,'create_customer_repair_payment');assert.equal(w.document.querySelector('input').value,'https://mobile-mechanic.app/?signInvoice='+'a'.repeat(64));
 const sms=w.document.querySelector('a[href^="sms:"]').getAttribute('href');assert.ok(sms.startsWith('sms:9285551234?body='));assert.match(decodeURIComponent(sms),/review and sign/);assert.equal(calls.length,1);w.close();
});
test('contract creation fails closed and other shops keep their own payment flow',async()=>{
 const dom=new JSDOM('<body></body>',{url:'https://mobile-mechanic.app/',runScripts:'outside-only'}),w=dom.window;
 const db={session:{shopId:'s'},shops:{s:{slug:'autotechniques'}}};w.localStorage.setItem('mobile_mechanic_ai_approved_v7',JSON.stringify(db));w.MobileMechanicSupabase={rpc:async()=>({error:new Error('Denied')})};w.eval(fs.readFileSync('repair-contract.js','utf8'));
 await assert.rejects(w.MobileMechanicRepairContract.createLink('invoice','https://square.link/u/test'),/Denied/);await assert.rejects(w.MobileMechanicRepairContract.createLink(null),/Attach/);
 db.shops.s.slug='another-shop';w.localStorage.setItem('mobile_mechanic_ai_approved_v7',JSON.stringify(db));assert.equal(await w.MobileMechanicRepairContract.createLink('invoice','https://square.link/u/test'),'https://square.link/u/test');w.close();
});

