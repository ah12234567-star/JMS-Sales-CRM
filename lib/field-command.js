import '../activity-policy.js';
import {json,supabase} from '../api/auth-utils.js';
import {clean} from './field-rounds.js';

const active = user => user.role==='rep' && !['disabled','inactive'].includes(user.status);
const timeOf = row => row.checkout_at || row.updated_at || row.created_at;
const isoDay = stamp => new Date(Date.parse(stamp)+10800000).toISOString().slice(0,10);
async function readAll(path){
  const rows=[];
  for(let offset=0;;offset+=500){
    const page=await supabase(path+'&order=id.asc&limit=500&offset='+offset);
    rows.push(...page);
    if(page.length<500)return rows;
  }
}
export async function fieldOverview(res,auth,date){
  if(!['sales','admin'].includes(auth.role))return json(res,403,{ok:false});
  const [users,visits,routes]=await Promise.all([
    readAll('jms_users?select=id,name:data->>name,role:data->>role,status:data->>status,location:data->last_location&data->>role=eq.rep'),
    readAll('jms_visits?select=id,data&data->>date=eq.'+date),
    readAll('jms_routes?select=id,data&data->>record_type=eq.field_round&data->>entry_method=eq.management_assignment&data->>date=eq.'+date)
  ]);
  const events=[];
  const reps=users.filter(active).map(user=>{
    const rows=visits.map(r=>r.data).filter(r=>r.rep_id===user.id);
    for(const row of rows){
      const kind=JMSActivity.classify(row),at=timeOf(row);
      if(Object.hasOwn(JMSActivity.types,kind)&&Number.isFinite(Date.parse(at)))events.push({kind,at,name:user.name});
    }
    const assignments=routes.map(r=>r.data).filter(r=>r.rep_id===user.id).sort((a,b)=>String(b.created_at).localeCompare(String(a.created_at)));
    for(const a of assignments){
      if(a.created_at)events.push({name:user.name,at:a.created_at,kind:'assigned'});
      if(a.acknowledged_at)events.push({name:user.name,at:a.acknowledged_at,kind:'acknowledged'});
    }
    const a=assignments[0],p=user.location;
    const hasPoint=Number.isFinite(p?.lat)&&Number.isFinite(p?.lng)&&Math.abs(p.lat)<=90&&Math.abs(p.lng)<=180&&(p.lat||p.lng)&&Number.isFinite(Date.parse(p.updated_at))&&isoDay(p.updated_at)===date;
    return {id:user.id,name:user.name,counts:JMSActivity.counts(rows),area:a?.area||'',assigned:!!a,acknowledged:!!a?.acknowledged_at,
      location:hasPoint?{lat:p.lat,lng:p.lng,at:p.updated_at}:null};
  });
  events.sort((a,b)=>Date.parse(b.at)-Date.parse(a.at));
  return json(res,200,{ok:true,date,target:8,reps,events:events.slice(0,20)});
}

export async function assignRound(res,auth,date,body){
  if(!['sales','admin'].includes(auth.role))return json(res,403,{ok:false});
  const area=clean(body.area,120),message=clean(body.message,2000);
  if(!area||!message||!/^field-round-[a-f0-9-]{36}$/.test(body.id||'')||typeof body.rep_id!=='string')return json(res,400,{ok:false});
  const users=await supabase('jms_users?select=id,name:data->>name,role:data->>role,status:data->>status&id=eq.'+encodeURIComponent(body.rep_id));
  if(!users[0]||!active(users[0]))return json(res,400,{ok:false});
  const now=new Date().toISOString();
  const data={id:body.id,record_type:'field_round',rep_id:body.rep_id,rep_name:users[0].name,date,area,source_text:message,
    status:'draft',entries:[],clarification:'',created_at:now,updated_at:now,assigned_by:auth.id,entry_method:'management_assignment'};
  const rows=await supabase('jms_routes?on_conflict=id',{method:'POST',headers:{Prefer:'resolution=ignore-duplicates,return=representation'},body:JSON.stringify([{id:data.id,data,updated_at:now}])});
  if(!rows.length){
    const [prior]=await supabase('jms_routes?select=data&id=eq.'+encodeURIComponent(data.id));
    if(!prior||['assigned_by','rep_id','date','area','source_text','entry_method'].some(k=>prior.data[k]!==data[k]))return json(res,409,{ok:false});
  }
  return json(res,200,{ok:true,id:data.id});
}
