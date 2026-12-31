const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {JSDOM}=require('jsdom');
const source=fs.readFileSync('accessibility-controls.js','utf8');
const standalone=fs.readFileSync('intake/autotechniques/index.html','utf8');
const key='mobileMechanicAI_customerTextSize';
const tick=()=>new Promise(resolve=>setTimeout(resolve,45));
async function open(markup,url='https://mobile-mechanic.app/intake/autotechniques/',saved={}){
  const dom=new JSDOM(markup,{url,runScripts:'outside-only'});
  for(const [k,v] of Object.entries(saved))dom.window.localStorage.setItem(k,v);
  dom.window.eval(source);
  await tick();
  return dom;
}
const shared='<main id="app"><section class="customer-shell"><div class="customer-frame"><header class="customer-top">Intake</header><form id="intakeForm"><label>Name</label><input name="customerName"><textarea name="complaint"></textarea><button type="submit">Send</button></form></div></section></main>';
test('both the real AutoTechniques page and general intake mount the toolbar at the top, outside the form',async()=>{
  for(const html of [standalone,shared]){
    const dom=await open(html),d=dom.window.document,root=d.querySelector('[data-intake-text-root]'),control=d.querySelector('[data-text-size-control]');
    assert.ok(root);assert.ok(control);assert.equal(root.firstElementChild,control);
    assert.equal(control.closest('form'),null);assert.equal(control.querySelectorAll('[data-text-level]').length,3);
    assert.equal(control.querySelector('[data-text-level="standard"]').getAttribute('aria-pressed'),'true');
    assert.match(control.getAttribute('aria-label'),/Text size/);dom.window.close();
  }
});
test('large print is 150% and extra-large is 200%; changing size never submits or resets the intake',async()=>{
  const dom=await open(shared),w=dom.window,d=w.document,form=d.querySelector('form'),input=form.elements.customerName;
  let submissions=0;form.addEventListener('submit',e=>{e.preventDefault();submissions++;});
  input.value='Example';form.elements.complaint.value='Repair request';
  for(const [level,scale] of [['large','1.5'],['xlarge','2'],['standard','1']]){
    const b=d.querySelector(`[data-text-level="${level}"]`);b.click();
    assert.equal(d.querySelector('[data-intake-text-root]').style.getPropertyValue('--intake-font-scale'),scale);
    assert.equal(d.body.style.zoom,'1');assert.equal(b.getAttribute('aria-pressed'),'true');
    assert.equal(w.localStorage.getItem(key),level);
    assert.equal(input.value,'Example');assert.equal(form.elements.complaint.value,'Repair request');
  }
  assert.equal(submissions,0);assert.equal(d.querySelectorAll('[data-text-size-control]').length,1);w.close();
});
test('saved customer size survives reopening, while Spanish labels update when language changes',async()=>{
  const dom=await open(standalone,undefined,{[key]:'xlarge'}),d=dom.window.document;
  assert.equal(d.querySelector('[data-intake-text-root]').dataset.intakeSize,'xlarge');
  d.documentElement.lang='es';await tick();
  assert.equal(d.querySelector('[data-text-size-control]').getAttribute('aria-label'),'Tamaño de letra');
  assert.equal(d.querySelector('[data-text-level="xlarge"]').getAttribute('aria-label'),'Texto extra grande (200%)');
  dom.window.close();
});
test('dynamically rendered intake mounts once and does not alter mechanic accessibility preferences',async()=>{
  const shopKey='mobileMechanicAI_shopTextSize:default';
  const dom=await open('<div id="app"><form id="settingsForm"></form></div>','https://mobile-mechanic.app/#settings',{[shopKey]:'large',[key]:'xlarge'}),d=dom.window.document;
  assert.equal(d.body.style.zoom,'1.16');assert.ok(d.querySelector('[data-accessibility-section]'));
  d.getElementById('app').innerHTML=shared;await tick();
  assert.equal(d.querySelectorAll('[data-text-size-control]').length,1);
  assert.equal(d.querySelector('[data-intake-text-root]').dataset.intakeSize,'xlarge');
  d.querySelector('[data-text-level="standard"]').click();
  assert.equal(dom.window.localStorage.getItem(shopKey),'large');
  d.getElementById('app').innerHTML='<form id="settingsForm"></form>';await tick();
  assert.equal(d.body.style.zoom,'1.16');assert.equal(d.querySelector('[data-intake-text-root]'),null);
  dom.window.close();
});
test('both live HTML entry points load the shared versioned control',()=>{
  assert.match(standalone,/src="\.\.\/\.\.\/accessibility-controls\.js\?v=20261231-intake-text-size"/);
  assert.match(fs.readFileSync('index.html','utf8'),/src="accessibility-controls\.js\?v=20261231-intake-text-size"/);
});
