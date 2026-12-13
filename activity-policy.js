// Same classifier in the browser, sync API and reporting engine. Never trust a stored KPI flag.
(function(root){
  const types={
    customer_update:['تحديث بيانات العميل','Customer update'],
    phone_followup:['متابعة هاتفية','Phone follow-up'],
    field_visit:['زيارة ميدانية','Field visit']
  };
  const labels={...types,unverified:['غير موثّق · خارج الإنجاز','Unverified · excluded'],open:['زيارة مفتوحة','Open visit'],other:['نشاط آخر','Other activity']};
  const label=k=>(labels[k]||labels.other)[root.document?.documentElement.lang==='en'?1:0];
  const valid=p=>!!p&&Number.isFinite(p.lat)&&Number.isFinite(p.lng)&&Math.abs(p.lat)<=90&&Math.abs(p.lng)<=180&&(p.lat!==0||p.lng!==0);
  function distance(a,b){
    const rad=Math.PI/180;
    const h=Math.sin((a.lat-b.lat)*rad/2)**2+Math.cos(a.lat*rad)*Math.cos(b.lat*rad)*Math.sin((a.lng-b.lng)*rad/2)**2;
    return 12742000*Math.asin(Math.sqrt(Math.min(1,h)));
  }
  function site(c){
    if(!c||!String(c.lat??'').trim()||!String(c.lng??'').trim())return null;
    const p={lat:Number(c.lat),lng:Number(c.lng)};
    return valid(p)?p:null;
  }
  function acceptable(p,anchor){
    return valid(p)&&Number.isFinite(p.accuracy)&&p.accuracy>0&&p.accuracy<=100&&(!valid(anchor)||distance(p,anchor)<=250);
  }
  function point(v,key){
    return v[key==='checkin'?'arrival_gps':'checkout_gps']??{lat:v[key+'_lat'],lng:v[key+'_lng'],accuracy:v[key+'_accuracy']};
  }
  const cancelled=v=>!!(v.deleted_at||v.deleted||v.cancelled_at||['unverified','cancelled','canceled','deleted','planned','not_visited','rejected'].includes(v.status));
  function open(v){
    return !cancelled(v)&&(!v.activity_type||v.activity_type==='field_visit')&&!!(v.smart||v.activity_type==='field_visit'||v.source==='daily_route')&&!!v.checkin_at&&!v.checkout_at&&!v.ended_at&&!['closed','completed'].includes(v.status);
  }
  function completed(v){
    if(!v?.customer_id||!v.rep_id||cancelled(v)||v.canonical_status==='cancelled'||v.record_type==='field_round')return false;
    if(v.activity_type?v.activity_type!=='field_visit':!(v.smart===true||v.source==='daily_route'||v.source==='field_workflow'))return false;
    if(['open','active','started','in_progress','arrived','recorded'].includes(v.status)||!(Date.parse(v.checkout_at)>Date.parse(v.checkin_at)))return false;
    const a=point(v,'checkin'),b=point(v,'checkout');
    return acceptable(a,v.customer_site)&&acceptable(b,v.customer_site)&&distance(a,b)<=250;
  }
  function classify(v){
    if(v.status==='unverified')return 'unverified';
    if(cancelled(v))return 'other';
    if(v.activity_type&&v.activity_type!=='field_visit')return Object.hasOwn(types,v.activity_type)?v.activity_type:'other';
    return completed(v)?'field_visit':open(v)?'open':'unverified';
  }
  function counts(rows){
    const out=Object.fromEntries(Object.keys(labels).map(k=>[k,0]));
    for(const row of rows)out[classify(row)]++;
    return out;
  }
  root.JMSActivity=Object.freeze({types,labels,label,point,site,acceptable,completed,open,classify,counts});
})(globalThis);
