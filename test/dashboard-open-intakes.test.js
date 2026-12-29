const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {JSDOM}=require('jsdom');

const app=fs.readFileSync('app.js','utf8');
const queue=fs.readFileSync('intake-queue.js','utf8');
const fix=fs.readFileSync('intake-dashboard-fix.js','utf8');
const DBKEY='mobile_mechanic_ai_approved_v7';
const dashboard=app.slice(app.indexOf('function dashboard(){'),app.indexOf('function vehicleText(',app.indexOf('function dashboard(){')));
const items=[
  {id:'a',shop_id:'shop-a',status:'new',customer_name:'<Alex>',vehicle:{year:2015,make:'Honda',model:'CR-V'},availability:'Tomorrow',created_at:'2026-12-29'},
  {id:'b',shop_id:'shop-a',status:'new',customer_name:'Bea',vehicle:{make:'Ford'},created_at:'2026-12-28'},
  {id:'c',shop_id:'shop-a',status:'new',customer_name:'Cal',created_at:'2026-12-27'},
  {id:'d',shop_id:'shop-a',status:'new',customer_name:'Dee',created_at:'2026-12-26'},
  {id:'e',shop_id:'shop-a',status:'converted',customer_name:'Converted',created_at:'2026-12-29'},
  {id:'f',shop_id:'shop-b',status:'new',customer_name:'Other Shop',created_at:'2026-12-29'}
];

function setup(t){
  const dom=new JSDOM('<!doctype html><html><body><main class="content"></main></body></html>',{url:'https://www.mobile-mechanic.app/#dashboard',runScripts:'dangerously',pretendToBeVisual:true});
  t.after(()=>dom.window.close());
  const w=dom.window,doc=w.document;
  const db={session:{shopId:'shop-a'}};
  w.localStorage.setItem(DBKEY,JSON.stringify(db));
  const state={items:items.map(i=>({...i})),queries:[],handlers:{},error:false,removed:[]};
  w.MobileMechanicSupabase={
    from(table){
      const filters={},options={};
      const q={
        select(cols,opt){options.count=opt?.head;return q;},
        eq(key,value){filters[key]=value;return q;},
        order(){options.order=true;return q;},
        limit(n){options.limit=n;return q;},
        then(resolve,reject){
          state.queries.push({table,filters:{...filters},...options});
          const rows=state.items.filter(i=>Object.entries(filters).every(([k,v])=>i[k]===v)).sort((a,b)=>b.created_at.localeCompare(a.created_at));
          return Promise.resolve(state.error?{error:new Error('Offline')}:{data:rows.slice(0,options.limit||rows.length),count:rows.length,error:null}).then(resolve,reject);
        }
      };return q;
    },
    channel(name){const c={name,on(_,filter,fn){state.handlers[name+':'+filter.event]=fn;return c;},subscribe(){return c;}};return c;},
    removeChannel(channel){state.removed.push(channel.name);}
  };
  w.currentShop=()=>({setupComplete:true,jobs:[]});
  w.subscriptionOK=()=>true;w.canViewShopFinancials=()=>false;w.ic=()=>'';w.shopShell=html=>{doc.querySelector('main').innerHTML=html;};
  w.eval(dashboard+';dashboard();');
  w.eval(queue);
  w.eval(fix);
  const settle=ms=>new Promise(resolve=>setTimeout(resolve,ms));
  return {w,doc,state,db,settle};
}

test('dashboard shows the correct total, compact previews, and selected intake review',async t=>{
  const {doc,state,settle}=setup(t);await settle(500);
  assert.equal(doc.querySelector('[data-dashboard-intake-count] b').textContent,'4');
  const root=doc.querySelector('[data-dashboard-intakes]');
  assert.equal(root.querySelector('[data-dashboard-intake-total]').textContent,'4');
  assert.equal(root.querySelectorAll('[data-dashboard-intake-id]').length,3);
  assert.match(root.textContent,/<Alex>/);
  assert.match(root.textContent,/Tomorrow/);
  assert.match(root.textContent,/View all 4 intakes/);
  assert.doesNotMatch(root.textContent,/Converted|Other Shop/);
  assert.equal(root.querySelectorAll('alex').length,0,'customer data is escaped');
  assert.equal(doc.querySelectorAll('[data-production-intake-queue]').length,1);
  assert.equal(doc.querySelector('[data-mma-intake-dashboard-card]'),null,'legacy card must not duplicate the modern dashboard');
  const countBefore=state.queries.length;await settle(350);
  assert.equal(state.queries.length,countBefore,'dashboard should not poll in a mutation loop');
  root.querySelector('[data-dashboard-intake-id="b"]').click();await settle(250);
  const modal=doc.querySelector('[data-intake-queue-modal]');
  assert.ok(modal);
  assert.equal(modal.querySelector('[data-record-submission]').dataset.recordSubmission,'b');
  assert.equal(modal.querySelectorAll('[data-record-submission]').length,4);
  assert.ok(modal.querySelector('[data-convert-intake-calendar="b"]'));
  doc.querySelector('[data-close-intake-modal]').click();
  doc.querySelector('[data-dashboard-intake-count]').click();await settle(250);
  assert.ok(doc.querySelector('[data-intake-queue-modal]'));
  assert.ok(state.queries.every(q=>q.table==='intake_submissions'&&q.filters.shop_id==='shop-a'&&q.filters.status==='new'));
});

test('realtime updates and tenant switches refresh open intakes; empty stays compact',async t=>{
  const {doc,w,state,db,settle}=setup(t);await settle(500);
  state.items=state.items.filter(i=>i.shop_id!=='shop-a');
  state.handlers['shop-intakes-shop-a:UPDATE']();await settle(200);
  assert.equal(doc.querySelector('[data-dashboard-intake-count] b').textContent,'0');
  assert.equal(doc.querySelector('[data-dashboard-intake-list]').textContent,'Clear');
  db.session.shopId='shop-b';w.localStorage.setItem(DBKEY,JSON.stringify(db));
  w.dashboard();w.dispatchEvent(new w.Event('focus'));await settle(400);
  assert.equal(doc.querySelector('[data-dashboard-intake-count] b').textContent,'1');
  assert.match(doc.querySelector('[data-dashboard-intake-list]').textContent,/Other Shop/);
  assert.ok(state.removed.includes('shop-intakes-shop-a'));
  assert.ok(state.queries.some(q=>q.filters.shop_id==='shop-b'));
});

test('failed fetch shows unavailable rather than a misleading zero and recovers on focus',async t=>{
  const {doc,w,state,settle}=setup(t);state.error=true;
  await settle(500);
  assert.equal(doc.querySelector('[data-dashboard-intake-count] b').textContent,'—');
  assert.match(doc.querySelector('[data-dashboard-intake-list]').textContent,/Could not load intakes/);
  state.error=false;w.dispatchEvent(new w.Event('focus'));await settle(250);
  assert.equal(doc.querySelector('[data-dashboard-intake-count] b').textContent,'4');
});
