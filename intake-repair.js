(() => {
'use strict';
const DBKEY='mobile_mechanic_ai_approved_v7';
function db(){try{return JSON.parse(localStorage.getItem(DBKEY)||'{}');}catch{return {};}}
function currentShop(){const d=db(),sid=d.session?.shopId;return sid?d.shops?.[sid]:null;}
function intakeUrl(shop){return shop?.slug?`https://mobile-mechanic.app/intake/${encodeURIComponent(shop.slug)}`:'';}
function refreshLinkField(){const input=document.getElementById('intakeLink'),shop=currentShop();if(input&&shop?.slug){const u=intakeUrl(shop);if(input.value!==u)input.value=u;}}
new MutationObserver(()=>refreshLinkField()).observe(document.documentElement,{childList:true,subtree:true});
window.addEventListener('hashchange',()=>setTimeout(refreshLinkField,30));
setTimeout(refreshLinkField,300);

function loadOnce(key,src){
  if(window[key])return;
  window[key]=true;
  const s=document.createElement('script');s.src=src;document.head.appendChild(s);
}
loadOnce('__MMAIntakeSchedulingLoaded','intake-scheduling.js?v=20260829-0045');
loadOnce('__MMASettingsEnhancementsLoaded','settings-enhancements.js?v=20260914-share-card1');
loadOnce('__MMAIntakeDashboardFixLoaded','intake-dashboard-fix.js?v=20260914-share-card1&openIntakes=20261229');
})();
