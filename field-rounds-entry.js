/* Entry points only: no changes to legacy visit/customer data or AI answers. */
(()=>{
 function install(){
  if(!['rep','admin','sales'].includes(window.currentUser?.role))return;
  const nav=document.querySelector('.sidebar nav');
  if(nav&&!document.getElementById('fieldRoundsNav')){
   const a=document.createElement('a');a.id='fieldRoundsNav';a.className='field-rounds-nav';a.href='/field-rounds.html';(window.JMSI18n?.setText || ((el,text)=>el.textContent=text))(a,"جولة اليوم");a.style.cssText='display:block;padding:13px;border-radius:12px;background:#1d4ed8;color:white;text-decoration:none;font-weight:bold';nav.appendChild(a);
  }
  for(const page of ['repAiAssistant','jmsAI']){
   const host=document.querySelector('#'+page+' .page-head, #'+page);
   if(host&&!document.getElementById('fieldRoundsAiLink-'+page)){
    const a=document.createElement('a');a.id='fieldRoundsAiLink-'+page;a.href='/field-rounds.html';(window.JMSI18n?.setText || ((el,text)=>el.textContent=text))(a,"سجّل جولة على منشآت جديدة");a.className='primary';a.style.cssText='display:inline-block;margin:10px 0;text-decoration:none';host.appendChild(a);
   }
  }
 }
 let timer;const observer=new MutationObserver(()=>{clearTimeout(timer);timer=setTimeout(install,150);});
 observer.observe(document.body,{childList:true,subtree:true});install();
})();

// Keep the existing navigation permission checks and use the command center as the manager entry point.
document.addEventListener('click',event=>{
  const button=event.target.closest('#fieldCommandEntry');
  if(!button||!['admin','sales'].includes(window.currentUser?.role))return;
  event.preventDefault();
  event.stopImmediatePropagation();
  location.assign('/field-command.html');
},true);

function openRepAdministration(){
  const url=new URL(location.href);
  if(url.searchParams.get('panel')!=='rep-admin'||!['admin','sales'].includes(window.currentUser?.role))return;
  const panel=document.getElementById('repsControl');
  if(!panel||document.getElementById('appView')?.classList.contains('hidden'))return;
  document.querySelectorAll('.nav.active,.page.active').forEach(el=>el.classList.remove('active'));
  panel.classList.add('active');
  document.getElementById('fieldCommandEntry')?.classList.add('active');
  window.renderRepsControl?.();
  url.searchParams.delete('panel');
  history.replaceState(null,'',url);
}
window.addEventListener('load',openRepAdministration);
