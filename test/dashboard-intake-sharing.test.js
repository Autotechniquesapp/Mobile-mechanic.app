const test=require('node:test');
const assert=require('node:assert/strict');
const {JSDOM}=require('jsdom');
const fs=require('node:fs');
const app=fs.readFileSync('app.js','utf8');
const css=fs.readFileSync('styles.css','utf8');
const part=(a,b)=>app.slice(app.indexOf(a),app.indexOf(b,app.indexOf(a)));
function setup(t){
  const dom=new JSDOM('<body><main></main></body>',{url:'https://www.mobile-mechanic.app/#dashboard',runScripts:'outside-only'});
  t.after(()=>dom.window.close());const w=dom.window,doc=w.document;
  const shop={slug:'test-shop',name:'Test Shop',setupComplete:true,customers:[{name:'Test Customer',phone:'5550100123'}],jobs:[]};
  const state={copy:[],routes:[],toasts:[],texts:[]};
  const setClipboard=fn=>Object.defineProperty(w.navigator,'clipboard',{configurable:true,value:{writeText:fn}});
  setClipboard(async v=>state.copy.push(v));
  w.currentShop=()=>shop;w.subscriptionOK=()=>true;w.canViewShopFinancials=()=>false;w.ic=()=>'';w.esc=String;
  w.shopShell=(html)=>doc.querySelector('main').innerHTML=html;
  w.pageTitle=()=>'';w.toast=(...args)=>state.toasts.push(args);
  w.go=r=>{state.routes.push(r);if(r==='send-intake')w.sendIntake();};
  w.closeDrawer=()=>{};w.publicIntake=()=>{state.routes.push('preview')};
  w.eval(part('function intakeUrl(','function approvalUrl(')+part('function dashboard(){','function vehicleText(')+part('function sendIntake(){','function customers(){')+part("// Route and job navigation use delegation","function setupSpeech(")+';dashboard();');
  return {w,doc,shop,state,setClipboard};
}
test('dashboard has permanent copy and send actions independent of optional quick actions',async t=>{
  const {doc,shop,state}=setup(t);
  const card=doc.querySelector('.ops-intake-share');
  assert.ok(card);assert.ok(card.querySelector('[data-action="copy-intake"]'));
  assert.ok(!card.closest('.ops-head-actions,.ops-actions'));
  assert.match(css,/\.ops-intake-share-actions\s*\{[^}]*display:grid/);
  card.querySelector('[data-action="copy-intake"]').click();await Promise.resolve();
  assert.deepEqual(state.copy,['https://mobile-mechanic.app/intake/test-shop']);
  shop.slug='different-shop';
  card.querySelector('[data-action="copy-intake"]').click();await Promise.resolve();
  assert.equal(state.copy.at(-1),'https://mobile-mechanic.app/intake/different-shop');
  card.querySelector('[data-route="send-intake"]').click();
  assert.equal(doc.getElementById('intakeLink').value,'https://mobile-mechanic.app/intake/different-shop');
  assert.ok(doc.querySelector('[data-action="text-intake"]'));
  assert.ok(doc.querySelector('[data-action="share-intake"]'));
  assert.ok(doc.querySelector('[data-action="preview-intake"]'));
});
test('Android native text chooser opens with customer number and active shop URL; no message is sent',async t=>{
  const {doc,w,state}=setup(t);
  Object.defineProperty(w.navigator,'userAgent',{value:'Android'});
  w.Capacitor={isPluginAvailable:()=>true,Plugins:{NativeDictation:{chooseTextApp:async payload=>state.texts.push(payload)}}};
  doc.querySelector('.ops-intake-share [data-route="send-intake"]').click();
  doc.getElementById('intakeTextPhone').value='(555) 010-0123';
  doc.querySelector('[data-action="text-intake"]').click();
  assert.equal(state.texts[0].phone,'5550100123');
  assert.match(state.texts[0].message,/https:\/\/mobile-mechanic\.app\/intake\/test-shop$/);
});
test('clipboard rejection falls back to WebView copy and then opens the form link if unavailable',async t=>{
  const {doc,state,setClipboard}=setup(t);
  setClipboard(async()=>{throw Error('not permitted')});
  doc.execCommand=cmd=>{assert.equal(cmd,'copy');assert.equal(doc.activeElement.value,'https://mobile-mechanic.app/intake/test-shop');return true;};
  doc.querySelector('[data-action="copy-intake"]').click();await new Promise(r=>setImmediate(r));
  assert.equal(state.toasts.at(-1)[1],'good');assert.equal(doc.querySelector('textarea'),null);
  doc.execCommand=()=>false;
  doc.querySelector('[data-action="copy-intake"]').click();await new Promise(r=>setImmediate(r));
  assert.equal(state.routes.at(-1),'send-intake');assert.equal(doc.getElementById('intakeLink').readOnly,true);
  assert.equal(state.toasts.at(-1)[1],'bad');
});
test('both drawers expose the intake route without using feature flags; older handlers do not intercept the buttons',()=>{
  assert.match(part('function mobileDrawer(','function rail('),/\['send-intake','send','Share Intake Form'\]/);
  assert.match(part('function rail(','function bottomNav('),/\['send-intake','send','Share Intake Form'\]/);
  for(const path of ['github-pages-intake.js','intake-repair.js']){
    assert.doesNotMatch(fs.readFileSync(path,'utf8'),/closest\?\.\('\[data-action="(?:copy|share)-intake"\]'\)/);
  }
});
