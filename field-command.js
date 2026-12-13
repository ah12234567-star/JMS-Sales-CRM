const byId=id=>document.getElementById(id);
const form=byId('task');
const dialog=document.querySelector('dialog');
const token=()=>sessionStorage.getItem('jms_auth_token')||localStorage.getItem('jms_auth_token');
const format=new Intl.NumberFormat('ar-SA');
const clock=new Intl.DateTimeFormat('ar-SA',{timeZone:'Asia/Riyadh',hour:'2-digit',minute:'2-digit'});
const metrics=[['field_visit','زيارات موثقة'],['phone_followup','متابعات هاتفية'],['customer_update','تحديثات العملاء']];
const eventText={field_visit:'أكمل زيارة ميدانية موثقة',phone_followup:'سجّل متابعة هاتفية',customer_update:'حدّث بيانات عميل',assigned:'صدر له تكليف',acknowledged:'أكّد استلام التكليف'};
let model=null,loading=false,requestId='',sending=false;
let map,markers,tiles,locationsKey='',tileErrors=false;
function node(tag,value='',className=''){
  const element=document.createElement(tag);
  element.textContent=value;
  if(className)element.className=className;
  return element;
}
async function api(body){
  if(!token())throw new Error('سجّل الدخول من الصفحة الرئيسية بحساب الإدارة أو مدير المبيعات.');
  const response=await fetch('/api/field-rounds'+(body?'':'?view=command'),{
    method:body?'POST':'GET',cache:'no-store',headers:{Authorization:'Bearer '+token(),'Content-Type':'application/json'},
    ...(body?{body:JSON.stringify(body)}:{})
  });
  if([401,403].includes(response.status))throw new Error('افتح الصفحة من حساب الإدارة أو مدير المبيعات.');
  if(!response.ok)throw new Error('تعذّر الاتصال بالبرنامج. أعد المحاولة.');
  return response.json();
}
function counter(label,value){
  const block=node('div','','kpi');
  block.append(node('span',label),node('b',value));
  return block;
}
function renderCard(rep){
  const card=node('article','','card');
  const header=node('div','','card-head'),identity=node('div','','identity'),name=node('div');
  name.append(node('h3',rep.name),node('p',rep.area||'لم يُحدّد مسار اليوم'));
  identity.append(node('span',rep.name.trim().split(/\s+/).slice(0,2).map(word=>word[0]).join(''),'avatar'),name);
  header.append(identity,node('span',rep.acknowledged?'تم الاستلام':rep.assigned?'بانتظار التأكيد':'دون تكليف','status '+(rep.acknowledged?'confirmed':rep.assigned?'pending':'')));
  const row=node('div','','metric-row');
  for(const [key,label] of metrics){
    const item=node('div','','metric');
    item.append(node('span',label),node('b',format.format(rep.counts[key])));row.append(item);
  }
  const pct=Math.round(rep.counts.field_visit*100/model.target);
  const goal=node('div','','goal-label');
  goal.append(node('span','هدف اليوم '+format.format(model.target)+' زيارات'),node('b',format.format(pct)+'٪'));
  const bar=node('progress');bar.max=model.target;bar.value=rep.counts.field_visit;bar.setAttribute('aria-label','الزيارات الموثقة من المستهدف');
  card.append(header,row,goal,bar);return card;
}
function renderMap(){
  const points=model.reps.filter(r=>r.location);
  byId('mapInfo').textContent=points.length?'اضغط على علامة المندوب لعرض وقت آخر تحديث.':'لم يُسجّل أي مندوب موقعًا اليوم.';
  if(!window.L){byId('mapInfo').textContent='تعذّر تحميل الخريطة.';return}
  if(!map){
    map=L.map('map',{scrollWheelZoom:false}).setView([21.54,39.19],11);
    tiles=L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'}).addTo(map);
    tiles.on('tileerror',()=>{tileErrors=true;byId('mapInfo').textContent='تعذّر تحميل بعض شوارع الخريطة.'});
    markers=L.layerGroup().addTo(map);
  }
  if(tileErrors)byId('mapInfo').textContent='تعذّر تحميل بعض شوارع الخريطة.';
  const key=JSON.stringify(points.map(r=>[r.id,r.location]));
  if(key===locationsKey)return;
  locationsKey=key;markers.clearLayers();
  const bounds=[];
  for(const r of points){
    const coords=[r.location.lat,r.location.lng],content=node('div');
    content.append(node('b',r.name),node('p','آخر موقع اليوم '+clock.format(new Date(r.location.at))));
    L.marker(coords,{title:r.name,icon:L.divIcon({className:'rep-pin',html:node('span',r.name[0]).outerHTML,iconSize:[32,32]})}).addTo(markers).bindPopup(content);
    bounds.push(coords);
  }
  if(bounds.length)map.fitBounds(bounds,{padding:[20,20],maxZoom:13});
}
function render(){
  const reps=model.reps,assigned=reps.filter(r=>r.assigned);
  byId('totals').replaceChildren(counter('استلام التكليف',format.format(assigned.filter(r=>r.acknowledged).length)+' من '+format.format(assigned.length)),
    ...metrics.map(([key,label])=>counter(label,format.format(reps.reduce((sum,rep)=>sum+rep.counts[key],0)))));
  byId('reps').replaceChildren(...reps.map(renderCard));
  const events=model.events.map(e=>{
    const entry=node('li'),time=node('time',clock.format(new Date(e.at)));entry.append(time,document.createTextNode(e.name+' · '+eventText[e.kind]));return entry;
  });
  byId('events').replaceChildren(...(events.length?events:[node('li','لم تُسجّل أحداث اليوم.')]));
  byId('stamp').textContent='اليوم '+model.date+' · آخر تحديث '+clock.format(new Date());
  byId('newTask').disabled=!reps.length;
  renderMap();
}
async function refresh(){
  if(loading)return;
  loading=true;byId('refresh').disabled=true;
  try{model=await api();render();byId('error').hidden=true}
  catch(e){byId('error').textContent=e.message;byId('error').hidden=false}
  finally{loading=false;byId('refresh').disabled=false}
}
byId('newTask').onclick=()=>{
  form.reset();form.elements.rep_id.replaceChildren(...model.reps.map(r=>new Option(r.name,r.id)));
  requestId='field-round-'+crypto.randomUUID();byId('hint').textContent='يظهر نص التكليف للمندوب عند فتح البرنامج.';
  dialog.showModal();
};
byId('cancel').onclick=()=>dialog.close();
dialog.oncancel=e=>{if(sending)e.preventDefault()};
form.onsubmit=async e=>{
  e.preventDefault();if(sending)return;
  const payload=Object.fromEntries(new FormData(form));
  if(!payload.area.trim()||!payload.message.trim()){byId('hint').textContent='اكتب المسار ونص الإشعار.';return}
  sending=true;for(const el of form.elements)el.disabled=true;
  try{
    await api({...payload,action:'assign',id:requestId});dialog.close();await refresh();
  }catch(err){byId('hint').textContent=err.message}
  finally{sending=false;for(const el of form.elements)el.disabled=false}
};
byId('refresh').onclick=refresh;
document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh()});
window.setInterval(()=>{if(!document.hidden&&!dialog.open)refresh()},30000);
refresh();
