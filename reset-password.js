(() => {
'use strict';
const form=document.getElementById('recoveryForm'),status=document.getElementById('resetStatus');
const link=new URLSearchParams(location.hash.slice(1));
if(link.get('type')!=='recovery'||!link.has('access_token')||!link.has('refresh_token')||!window.supabase){
  status.textContent='This recovery link is missing or expired. Request a new password reset email.';return;
}
// Do not replace a user's existing application session with the temporary recovery session.
const sb=window.supabase.createClient('https://rapcejqlydedceegbcrs.supabase.co','sb_publishable_w8kcE-A3iHqL9YHr_MiTNQ_WtkWaNJx',{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:true}});
let recoveryUser=null;
sb.auth.onAuthStateChange((event,session)=>{
  if(event==='PASSWORD_RECOVERY'&&session?.user?.id){
    recoveryUser=session.user.id;form.hidden=false;status.textContent='Choose a password of at least 8 characters.';
  }
});
sb.auth.getSession().then(({error})=>{if(error||!recoveryUser)setTimeout(()=>{if(!recoveryUser)status.textContent='This recovery link is invalid or expired. Request a new reset email.';},1000);}).catch(()=>{status.textContent='Could not verify this recovery link.';});
form.addEventListener('submit',async e=>{
  e.preventDefault();
  const password=document.getElementById('newPassword').value,confirm=document.getElementById('confirmPassword').value,btn=form.querySelector('button');
  if(!recoveryUser||password.length<8||password!==confirm){status.textContent='Enter matching passwords of at least 8 characters.';return;}
  btn.disabled=true;
  try{
    const {data,error}=await sb.auth.getUser();
    if(error||data.user?.id!==recoveryUser)throw new Error('Recovery session expired. Request a new reset email.');
    const result=await sb.auth.updateUser({password});
    if(result.error)throw result.error;
    form.reset();form.hidden=true;recoveryUser=null;status.textContent='Password changed. You can now sign in.';
    await sb.auth.signOut({scope:'local'});
  }catch(error){status.textContent=error.message||'Could not reset your password.';}
  finally{btn.disabled=false;}
});
})();
