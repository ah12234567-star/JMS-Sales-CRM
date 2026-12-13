// Management assignments only. Opening a notice never submits a round or records a visit.
(()=>{
  const app=document.getElementById('appView');
  let pending=false,dialog=null,owner='',retry=null;
  const session=()=>window.currentUser?.role==='rep'&&!app.classList.contains('hidden')
    ? sessionStorage.getItem('jms_auth_token')||localStorage.getItem('jms_auth_token')||'' : '';
  const day=()=>new Date(Date.now()+10800000).toISOString().slice(0,10);
  async function request(token,id){
    const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),12000);
    try{
      const response=await fetch('/api/field-rounds'+(id?'':'?view=pending-assignment'),{
        cache:'no-store',signal:controller.signal,headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
        ...(id?{method:'POST',body:JSON.stringify({action:'acknowledge',id})}:{})
      });
      if(!response.ok)throw new Error('assignment_request_failed');
      const data=await response.json();
      if(!data.ok)throw new Error('assignment_unavailable');
      return data;
    }finally{clearTimeout(timer)}
  }
  function dismiss(){
    if(dialog){dialog.close();dialog.remove();dialog=null}
  }
  function show(a,token){
    const en=document.documentElement.lang==='en';
    const t=(ar,english)=>en?english:ar;
    const box=document.createElement('dialog');
    dialog=box;owner=token;
    box.id='jmsAssignment';box.setAttribute('aria-labelledby','jmsTaskTitle');
    box.innerHTML=`<style>
    #jmsAssignment{position:fixed;inset:0;margin:auto;padding:0;border:0;border-radius:22px;width:min(92vw,440px);max-height:86dvh;overflow:auto;color:#122039;background:white;font-family:inherit;box-shadow:0 18px 60px #07183542}
    #jmsAssignment::backdrop{background:rgba(5,18,38,.62)}
    #jmsAssignment header{display:block;padding:20px 22px;background:#102642;color:white;text-align:start}
    #jmsAssignment h2{margin:6px 0 0;font-size:22px;color:white;line-height:1.5}
    #jmsAssignment article{padding:18px 22px;text-align:start}
    #jmsAssignment p{white-space:pre-wrap;overflow-wrap:anywhere;line-height:1.8;margin:0 0 14px;font-size:15px;color:#253954}
    #jmsAssignment button{display:block;width:100%;margin:6px 0;padding:13px;border:0;border-radius:12px;font:inherit;font-weight:700;background:#10634f;color:white}
    #jmsAssignment button+button{background:#ebf0f6;color:#172f4d}
    #jmsAssignment [role=alert]{color:#af2a33}
    </style><header><span></span><h2 id="jmsTaskTitle"></h2></header>
    <article><p dir="auto"></p><div role="alert"></div><button type="button"></button><button type="button"></button></article>`;
    box.querySelector('span').textContent=t('تكليف الإدارة · مسار اليوم','Management assignment · Today’s route')+' · '+a.date;
    box.querySelector('h2').textContent=a.area;
    box.querySelector('p').textContent=a.message;
    const [accept,later]=box.querySelectorAll('button');
    accept.textContent=t('تأكيد الاستلام وفتح الجولة','Confirm receipt and open round');
    later.textContent=t('لاحقًا','Later');
    later.onclick=dismiss;
    box.oncancel=e=>{e.preventDefault();if(!accept.disabled)dismiss()};
    accept.onclick=async()=>{
      if(session()!==token||day()!==a.date){dismiss();check();return}
      accept.disabled=later.disabled=true;
      try{
        const result=await request(token,a.id);
        if(!result.acknowledged_at)throw new Error('no_receipt');
        if(session()===token&&box===dialog)location.assign('/field-rounds.html?id='+encodeURIComponent(a.id));
      }catch{
        box.querySelector('[role=alert]').textContent=t('لم يتأكد الاستلام. تحقق من الاتصال وأعد المحاولة.','Receipt not confirmed. Check your connection and retry.');
        accept.disabled=later.disabled=false;
      }
    };
    document.body.appendChild(box);box.showModal();
  }
  async function check(){
    const token=session();
    if(dialog&&(owner!==token||dialog.dataset.day!==day()))dismiss();
    if(!token||pending||document.hidden||dialog)return;
    clearTimeout(retry);
    pending=true;
    try{
      const {assignment:a}=await request(token);
      if(a&&session()===token&&a.rep_id===window.currentUser.id&&a.date===day()&&!document.hidden){
        show(a,token);dialog.dataset.day=a.date;
      }
    }catch{retry=setTimeout(check,30000)}
    finally{pending=false;if(session()!==token)check()}
  }
  let hidden=app.classList.contains('hidden');
  new MutationObserver(()=>{
    const now=app.classList.contains('hidden');
    if(now!==hidden){hidden=now;check()}
  }).observe(app,{attributes:true,attributeFilter:['class']});
  window.addEventListener('pageshow',check);
  window.addEventListener('online',check);
  document.addEventListener('visibilitychange',check);
  check();
})();
