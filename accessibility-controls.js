(() => {
'use strict';
const LEVELS={small:.92,standard:1,large:1.16,xlarge:1.32};
const INTAKE_LEVELS={standard:1,large:1.5,xlarge:2};
const APP_DBKEY='mobile_mechanic_ai_approved_v7';
const CUSTOMER_KEY='mobileMechanicAI_customerTextSize';
const SHOP_KEY_PREFIX='mobileMechanicAI_shopTextSize:';
const GLOBAL_SHOP_KEY='mobileMechanicAI_shopTextSize:default';
const transient=new Map();

function read(key){try{return localStorage.getItem(key)??transient.get(key);}catch{return transient.get(key);}}
function write(key,value){transient.set(key,value);try{localStorage.setItem(key,value);}catch{}}
function readApp(){try{return JSON.parse(read(APP_DBKEY)||'{}');}catch{return {};}}
function currentShopId(){return readApp()?.session?.shopId||'';}
function validLevel(v){return Object.prototype.hasOwnProperty.call(LEVELS,v)?v:'standard';}
function shopStorageKey(){const sid=currentShopId();return sid?`${SHOP_KEY_PREFIX}${sid}`:GLOBAL_SHOP_KEY;}
function shopLevel(){return validLevel(read(shopStorageKey())||read(GLOBAL_SHOP_KEY)||'standard');}
function customerLevel(){return validLevel(read(CUSTOMER_KEY)||'standard');}
function intakeFrame(){
  const form=document.getElementById('intakeForm');
  if(form)return form.closest('.customer-frame')||form.closest('main.shell');
  // Keep the chosen size on the confirmation screen of a public intake.
  if(location.pathname.startsWith('/intake/')||new URLSearchParams(location.search).has('intake')||location.hash==='#new-intake')return document.querySelector('.customer-frame');
  return null;
}
function intakeLevel(){const level=customerLevel();return level==='small'?'standard':level;}
function spanish(){return document.documentElement.lang.toLowerCase().startsWith('es');}

function ensureStyles(){
  if(document.getElementById('mmaTextSizeStyles'))return;
  const style=document.createElement('style');
  style.id='mmaTextSizeStyles';
  style.textContent=`
    .text-size-control{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin:10px 0}
    .text-size-control>span{font-weight:800;margin-right:2px}
    .text-size-control button{min-width:44px;min-height:40px;padding:7px 10px;border-radius:10px;border:1px solid #3a414b;background:#171b21;color:inherit;font:inherit;font-weight:800;cursor:pointer}
    .text-size-control button.active{border-color:#ef2a31;box-shadow:0 0 0 2px rgba(239,42,49,.18);background:#241416}
    /* Intake only: scale text, not the entire page. The toolbar stays a stable
       size and grids reflow so larger text never needs horizontal scrolling. */
    [data-intake-text-root]{font-size:calc(16px * var(--intake-font-scale,1));line-height:1.5;overflow-wrap:anywhere}
    [data-intake-text-root] .text-size-control[data-intake="true"]{box-sizing:border-box;width:100%;justify-content:flex-end;align-items:center;gap:6px;margin:0;padding:10px 12px;background:#fff;color:#20242b;border-bottom:1px solid #d8dce2;font-size:16px;line-height:1.2}
    [data-intake-text-root] .text-size-control[data-intake="true"]>span{font-size:16px;font-weight:700;margin-right:3px}
    [data-intake-text-root] .text-size-control[data-intake="true"] button{flex:0 0 auto;min-width:44px;min-height:44px;border:1px solid #b4bac3;border-radius:8px;background:#f3f4f6;color:#20242b;font-size:18px;font-weight:800;line-height:1;white-space:nowrap;padding:6px 9px}
    [data-intake-text-root] .text-size-control[data-intake="true"] button.active{background:#b71924;color:#fff;border-color:#b71924;box-shadow:none}
    [data-intake-text-root] .text-size-control[data-intake="true"] button:focus-visible{outline:3px solid #1558b0;outline-offset:2px}
    [data-intake-text-root] :is(.customer-top,.brand,.customer-body,.customer-footer,.customer-card,.card,.field,.list-main){min-width:0}
    [data-intake-text-root] :is(.customer-top,.customer-alert,.btn-row,.field-inline,.lang,.mma-intake-cal-head){flex-wrap:wrap}
    [data-intake-text-root] :is(.customer-top p,.customer-shop span,.customer-shop b,.brand p,.customer-body p,.customer-alert,.customer-alert div,.customer-footer p,.notice,.muted,.small,.tiny,#intakeForm label,#intakeForm .list-main b,#intakeForm .list-main p,#intakeForm .badge){font-size:calc(16px * var(--intake-font-scale,1))!important;line-height:1.4!important;white-space:normal}
    [data-intake-text-root] :is(.customer-body h2,.customer-card h3,#intakeForm h2,#intakeForm h3){font-size:calc(18px * var(--intake-font-scale,1))!important;line-height:1.25!important}
    [data-intake-text-root] .brand h1{font-size:calc(24px * var(--intake-font-scale,1))!important;line-height:1.25!important}
    [data-intake-text-root] :is(#intakeForm input:not([type="radio"]):not([type="checkbox"]):not([type="hidden"]),#intakeForm select,#intakeForm textarea){box-sizing:border-box;width:100%;min-width:0;max-width:100%;height:auto;min-height:44px;font-size:calc(16px * var(--intake-font-scale,1))!important;line-height:1.4!important}
    [data-intake-text-root] #intakeForm textarea{min-height:calc(120px * var(--intake-font-scale,1));resize:vertical}
    [data-intake-text-root] :is(#intakeForm button,.customer-submit,.lang button,.intake-language button){min-height:44px;max-width:100%;font-size:calc(16px * var(--intake-font-scale,1))!important;line-height:1.3!important;white-space:normal;overflow-wrap:anywhere}
    [data-intake-text-root] .intake-language{flex-wrap:wrap;margin-left:auto;max-width:100%}
    [data-intake-text-root] #intakeForm .field-inline>input{flex:1 1 180px}
    [data-intake-text-root] #intakeForm :is(.row2,.row3,.grid){min-width:0}
    [data-intake-text-root][data-intake-size="large"] #intakeForm :is(.row2,.row3,.grid),
    [data-intake-text-root][data-intake-size="xlarge"] #intakeForm :is(.row2,.row3,.grid){grid-template-columns:minmax(0,1fr)!important}
    [data-intake-text-root] #intakeForm .mma-intake-days{grid-template-columns:repeat(auto-fit,minmax(min(100%,calc(60px * var(--intake-font-scale,1))),1fr))}
    [data-intake-text-root] #intakeForm .mma-intake-slots{grid-template-columns:repeat(auto-fit,minmax(min(100%,calc(90px * var(--intake-font-scale,1))),1fr))}
    [data-intake-text-root] #intakeForm :is(.mma-intake-cal-head b,.mma-intake-cal-head span,.mma-intake-day small,.mma-intake-day b,.mma-intake-cal-note,.mma-intake-cal-selected,.mma-intake-cal-status){font-size:calc(16px * var(--intake-font-scale,1))!important;line-height:1.3!important;white-space:normal}
    [data-intake-text-root] #intakeForm .mma-intake-day{height:auto;min-height:64px}
    @media(max-width:360px){[data-intake-text-root] .text-size-control[data-intake="true"]{padding:8px;gap:4px}[data-intake-text-root] .text-size-control[data-intake="true"]>span{font-size:14px}}
  `;
  document.head.appendChild(style);
}

function buttons(level,customer){
  return `<div class="text-size-control" data-text-size-control data-customer="${customer?'true':'false'}" aria-label="Text size"><span>Text size</span>${[['small','A−'],['standard','A'],['large','A+'],['xlarge','A++']].map(([k,label])=>`<button type="button" data-text-level="${k}" class="${level===k?'active':''}" aria-label="${k} text" aria-pressed="${level===k?'true':'false'}">${label}</button>`).join('')}</div>`;
}
function intakeButtons(){
  return `<div class="text-size-control" data-text-size-control data-customer="true" data-intake="true" role="group"><span data-intake-size-label>Text size</span>${[['standard','A'],['large','A+'],['xlarge','A++']].map(([k,label])=>`<button type="button" data-text-level="${k}">${label}</button>`).join('')}</div>`;
}
function syncButtons(control,level,intake){
  const es=spanish();
  if(intake){
    const label=es?'Tamaño de letra':'Text size';
    control.setAttribute('aria-label',label);
    const title=control.querySelector('[data-intake-size-label]');
    if(title.textContent!==label)title.textContent=label;
  }
  const labels=es?{standard:'Texto normal (100%)',large:'Texto grande (150%)',xlarge:'Texto extra grande (200%)'}:{standard:'Normal text (100%)',large:'Large text (150%)',xlarge:'Extra large text (200%)'};
  control.querySelectorAll('[data-text-level]').forEach(b=>{
    const active=b.dataset.textLevel===level;
    b.classList.toggle('active',active);
    b.setAttribute('aria-pressed',String(active));
    if(intake){b.setAttribute('aria-label',labels[b.dataset.textLevel]);b.title=labels[b.dataset.textLevel];}
  });
}
function mount(customer,level,frame){
  let existing=document.querySelector('[data-text-size-control]');
  if(existing&&(existing.dataset.customer!==String(customer)||Boolean(existing.dataset.intake)!==Boolean(frame)||frame&&!frame.contains(existing))){
    existing.remove();existing=null;
  }
  if(frame){
    if(!existing){
      frame.insertAdjacentHTML('afterbegin',intakeButtons());
      existing=frame.querySelector('[data-text-size-control]');
    }
    syncButtons(existing,level,true);return;
  }
  if(existing){syncButtons(existing,level,false);return;}
  if(customer){
    const customerFrame=document.querySelector('.customer-frame');
    if(customerFrame)customerFrame.insertAdjacentHTML('afterbegin',buttons(level,true));
    return;
  }
  const form=document.getElementById('settingsForm');
  if(form&&!form.querySelector('[data-accessibility-section]')){
    const section=document.createElement('section');
    section.className='card card-pad';section.dataset.accessibilitySection='true';section.style.marginTop='10px';
    section.innerHTML=`<div class="card-title">ACCESSIBILITY</div><div class="section-note">Choose the text size on this device for mechanic screens.</div><div class="divider"></div>${buttons(level,false)}`;
    form.appendChild(section);
  }
}

function apply(){
  ensureStyles();
  const frame=intakeFrame(),customer=Boolean(frame||document.querySelector('.customer-shell'));
  const level=frame?intakeLevel():customer?customerLevel():shopLevel();
  const scale=frame?INTAKE_LEVELS[level]:LEVELS[level]||1;
  document.documentElement.style.setProperty('--app-text-scale',String(frame?1:scale));
  document.querySelectorAll('[data-intake-text-root]').forEach(root=>{if(root!==frame){delete root.dataset.intakeTextRoot;delete root.dataset.intakeSize;root.style.removeProperty('--intake-font-scale');}});
  if(frame){
    frame.dataset.intakeTextRoot='true';frame.dataset.intakeSize=level;
    frame.style.setProperty('--intake-font-scale',String(scale));
  }
  if(document.body){
    document.body.style.zoom=frame?'1':String(scale);
    document.body.dataset.textSize=level;
  }
  mount(customer,level,frame);
}
function save(level,customer,intake){
  level=validLevel(level);
  if(customer)write(CUSTOMER_KEY,intake&&level==='small'?'standard':level);
  else write(shopStorageKey(),level);
  apply();
}

document.addEventListener('click',e=>{
  const b=e.target.closest?.('[data-text-level]');
  if(!b)return;
  const control=b.closest('[data-text-size-control]');
  if(!control)return;
  e.preventDefault();
  save(b.dataset.textLevel,control.dataset.customer==='true',control.dataset.intake==='true');
});
let queued=false;
function schedule(){
  if(queued)return;queued=true;
  const run=()=>{queued=false;apply();};
  if(typeof requestAnimationFrame==='function')requestAnimationFrame(run);else setTimeout(run,0);
}
new MutationObserver(schedule).observe(document.documentElement,{childList:true,subtree:true,attributes:true,attributeFilter:['lang']});
window.addEventListener('hashchange',()=>setTimeout(apply,30));
document.addEventListener('DOMContentLoaded',apply);
schedule();
})();
