import '../activity-policy.js';
import {salesView,withPieceEstimates,mergeSalesEdit} from '../lib/quote-privacy.js';
import { json, readBody, authFromRequest, supabase } from './auth-utils.js';

const TABLES={customers:'jms_customers',quotes:'jms_quotes',visits:'jms_visits',orders:'jms_orders',collections:'jms_collections'};
const STRONG_REP_KEYS=['sales_rep_id','representative_id','agent_id','salesman_id','repId'];
const ALL_REP_KEYS=[...STRONG_REP_KEYS,'rep_id'];
function clean(v){return String(v??'').trim();}
function norm(v){return clean(v).toLowerCase().replace(/[\u064B-\u065F\u0670]/g,'').replace(/[إأآا]/g,'ا').replace(/ة/g,'ه').replace(/ى/g,'ي').replace(/ـ/g,'').replace(/[^\p{L}\p{N}]+/gu,'');}
function zeroSmallCustomerDebt(item){
  if(!item)return item;
  const raw=Number(item.debt_balance||0);
  const balance=raw||-Math.max(0,Number(item.advance_balance)||0);
  if(balance<=-500)return {...item,debt_balance:0,advance_balance:-balance,account_balance_type:'advance',debt_overdue:false};
  if(balance!==0&&Math.abs(balance)<500){
    return {
      ...item,
      debt_zeroed_under_500_original: balance,advance_balance:0,
      debt_balance:0,
      account_balance_type:'clear',
      debt_age_bucket:'zeroed_small',
      debt_age_label:'لا يوجد رصيد',
      debt_overdue:false,
      aging_30:0,
      aging_60:0,
      aging_90:0,
      aging_120:0,
      aging_150:0,
      aging_over_150:0
    };
  }
  return item;
}
function repResolver(reps){
  const byId=new Map(reps.map(r=>[clean(r.id),r.id]));
  const byEmail=new Map(reps.filter(r=>r.email).map(r=>[clean(r.email).toLowerCase(),r.id]));
  return value=>{
    const raw=clean(value);if(!raw)return '';
    if(byId.has(raw))return byId.get(raw);
    if(byEmail.has(raw.toLowerCase()))return byEmail.get(raw.toLowerCase());
    const n=norm(raw);const hit=reps.find(r=>{const rn=norm(r.name);return rn&&(rn===n||rn.includes(n)||n.includes(rn));});
    return hit?.id||'';
  };
}
function repFromKeys(item,resolve,keys=ALL_REP_KEYS){
  for(const key of keys){const id=resolve(item?.[key]);if(id)return id;}
  return '';
}
function ownedBy(auth,item){return auth.role!=='rep'||String(item?.rep_id||'')===String(auth.id);}
function activityRepByCustomer(rawTables,resolve){
  const votes=new Map();
  const add=(customerId,repId,weight=1)=>{
    const c=clean(customerId),r=clean(repId);if(!c||!r)return;
    if(!votes.has(c))votes.set(c,new Map());
    const m=votes.get(c);m.set(r,(m.get(r)||0)+weight);
  };
  for(const key of ['quotes','orders','visits','collections']){
    for(const item of rawTables[key]||[]){
      const rep=repFromKeys(item,resolve);if(!rep)continue;
      add(item.customer_id,rep,key==='quotes'||key==='orders'?3:1);
    }
  }
  const out=new Map();
  for(const [customerId,m] of votes.entries()){
    const ranked=[...m.entries()].sort((a,b)=>b[1]-a[1]);
    if(ranked[0])out.set(customerId,ranked[0][0]);
  }
  return out;
}

// Visit history now includes every activity kind. Do not truncate summaries at the REST row limit.
async function activityHistory(){
  const all=[];
  for(let offset=0;;offset+=1000){
    const page=await supabase('jms_visits?select=id,data,updated_at&order=updated_at.desc,id.asc&limit=1000&offset='+offset);
    all.push(...page);
    if(page.length<1000)return all;
    if(offset&&page[0].id===all[0].id)throw new Error('activity_pagination_failed');
  }
}

export default async function handler(req,res){
  const auth=authFromRequest(req);if(!auth)return json(res,401,{ok:false,error:'unauthorized'});
  try{
    const report=req.method==='GET'&&req.query?.view==='rep-follow';
    if(report&&!['admin','sales'].includes(auth.role))return json(res,403,{error:'forbidden'});
    const users=await supabase('jms_users?select=id,email,data,updated_at&order=updated_at.desc');
    let reps=(users||[]).map(u=>({
      id:u.id,
      name:u.data?.name||u.email||u.id,
      email:u.email||'',
      role:u.data?.role||'',
      status:u.data?.status||'active'
    })).filter(u=>u.role==='rep');
    if(auth.role==='rep')reps=reps.filter(r=>String(r.id)===String(auth.id));
    const resolve=repResolver(reps);

    if(req.method==='GET'){
      const rawTables={};
      for(const [key,table] of Object.entries(TABLES)){
        const rows=key==='visits'?await activityHistory():await supabase(table+'?select=id,data,updated_at&order=updated_at.desc');
        rawTables[key]=(rows||[]).map(r=>({...r.data,id:r.data?.id||r.id,_cloud_updated_at:r.updated_at}));
      }
      const activityMap=activityRepByCustomer(rawTables,resolve);
      const out={reps};let unmappedCustomers=0,unmappedDebt=0,inferredCustomers=0;

      out.customers=(rawTables.customers||[]).map(raw=>{
        const strong=repFromKeys(raw,resolve,STRONG_REP_KEYS);
        const activity=activityMap.get(clean(raw.id))||'';
        const fallback=resolve(raw.rep_id);
        const rep_id=strong||activity||fallback||'';
        if(activity&&activity!==fallback)inferredCustomers++;
        const item=zeroSmallCustomerDebt({...raw,rep_id});
        if(!rep_id){unmappedCustomers++;unmappedDebt+=Number(item.debt_balance||0);}
        return item;
      }).filter(x=>ownedBy(auth,x));

      // Only suppress a verified duplicate when its primary is also visible.
      const visible=new Map(out.customers.map(c=>[String(c.id),c]));
      out.linkedCustomerIds=[];
      out.customers=out.customers.filter(c=>{
        if(c.deleted_at&&c.status==='deleted'&&!c.jms_duplicate_of){
          out.linkedCustomerIds.push(String(c.id));
          return false;
        }
        const primary=visible.get(String(c.jms_duplicate_of||''));
        if(!primary||primary===c||primary.jms_duplicate_of||primary.rep_id!==c.rep_id||
           !primary.account_code||c.account_code||primary.name!==c.name||Number(c.debt_balance||0)!==0)return true;
        out.linkedCustomerIds.push(String(c.id));
        return false;
      });
      if(report){
        res.setHeader('Cache-Control','private, no-store');
        const histories=await supabase('rpc/jms_receipt_summary',{method:'POST',body:'{}'});
        const lookup=new Map(histories.map(h=>[JSON.stringify([h.rep,h.code]),h]));
        const fields=['rep_id','name','account_code','debt_balance','advance_balance','last_invoice_date','last_invoice_amount','last_payment_date','last_payment_amount','sahli_imported_at'];
        return json(res,200,{ok:true,reps:reps.map(({id,name})=>({id,name})),customers:out.customers.filter(c=>!c.deleted_at&&!c.deleted&&c.status!=='deleted').map(c=>{
          const customer=Object.fromEntries(fields.map(k=>[k,c[k]]));
          const history=lookup.get(JSON.stringify([c.rep_id,String(c.account_code)]));
          if(history){
            customer.receipt_history=history;
            if(history.last && history.last.date>=(customer.last_payment_date||'')){
              customer.last_payment_date=history.last.date;
              customer.last_payment_amount=history.last.amount;
            }
          }
          return customer;
        })});
      }
      for(const key of ['quotes','visits','orders','collections']){
        out[key]=(rawTables[key]||[]).map(raw=>({...raw,rep_id:repFromKeys(raw,resolve)})).filter(x=>ownedBy(auth,x));
      }

      for(const key of ['orders','quotes']){
        out[key]=out[key].map(auth.role==='admin'?withPieceEstimates:salesView);
      }
      const debtByRep={};
      for(const c of out.customers){
        const id=c.rep_id||'unmapped';
        debtByRep[id]=(debtByRep[id]||0)+Number(c.debt_balance||0);
      }
      console.info('JMS debt mapping diagnostics',JSON.stringify({inferredCustomers,unmappedCustomers,unmappedDebt,debtByRep}));
      return json(res,200,{ok:true,data:out,diagnostics:{unmappedCustomers,unmappedDebt,inferredCustomers}});
    }
    if(req.method==='POST'){
      const body=await readBody(req),data=body?.data||{},result={};
      const sites=new Map();
      for(const [key,table] of Object.entries(TABLES)){
        const source=Array.isArray(data[key])?data[key]:[];
        if(!source.length){result[key]=0;continue;}
        // Older sessions send whole customer lists. Preserve the last reviewed
        // Sahli snapshot when saving unrelated changes from those sessions.
        const existingCustomers=new Map();
        if(key==='customers'||(key==='visits'&&!sites.size)){
          const existing=await supabase('jms_customers?select=id,data');
          for(const row of existing){
            sites.set(String(row.id),JMSActivity.site(row.data));
            if(key==='customers')existingCustomers.set(String(row.id),row.data);
          }
        }
        const normalized=source.filter(x=>{
          const old=existingCustomers.get(String(x?.id));
          return !old?.jms_duplicate_of&&!old?.deleted_at&&(!old||ownedBy(auth,old));
        }).map(x=>{
          const mapped={...x,rep_id:repFromKeys(x,resolve)||clean(x?.rep_id)};

          if(key==='customers'){
            const prior=existingCustomers.get(String(x.id));
            if(prior?.sahli_imported_at||prior?.debt_aging_updated_at){
              const previous=Date.parse(prior.sahli_imported_at);
              const incoming=Date.parse(mapped.sahli_imported_at);
              if(!Number.isFinite(incoming)||incoming<previous||auth.role!=='admin'){
                for(const field of ['sahli_imported_at','last_invoice_date','last_invoice_amount','last_payment_date','last_payment_amount']){
                  if(field in prior)mapped[field]=prior[field];
                }
              }
              // An aging-only import can leave the invoice snapshot unchanged.
              const before=Date.parse(prior.debt_aging_updated_at)||previous||0;
              const after=Date.parse(mapped.debt_aging_updated_at)||incoming||0;
              if(after<before || (after===before && !(Date.parse(mapped.updated_at)>Date.parse(prior.updated_at)))){
                delete mapped.debt_zeroed_under_500_original;
                if(after<before&&prior.account_code)mapped.account_code=prior.account_code;
                for(const field of Object.keys(prior)){
                  if(/^(debt_|aging_|advance_balance$|account_balance_type$)/.test(field))mapped[field]=prior[field];
                }
                if(!(Date.parse(mapped.updated_at)>Date.parse(prior.updated_at)))mapped.updated_at=prior.updated_at;
              }
            }
            delete mapped.jms_duplicate_of;
            delete mapped.deleted_at;
          }
          return key==='customers'?zeroSmallCustomerDebt(mapped):mapped;
        });
        const allowed=normalized.filter(x=>x&&x.id&&ownedBy(auth,x)).slice(0,key==='visits'?normalized.length:1000);
        if(!allowed.length){result[key]=0;continue;}
        if(auth.role!=='admin' && (key==='quotes'||key==='orders')){
          for(let start=0;start<allowed.length;start+=50){
            const batch=allowed.slice(start,start+50);
            const ids=batch.map(row=>'"'+String(row.id).replace(/["\\]/g,'')+'"').join(',');
            const existing=await supabase(table+'?select=id,data&id=in.('+encodeURIComponent(ids)+')');
            const byId=new Map(existing.map(row=>[String(row.id),row.data]));
            for(let i=0;i<batch.length;i++){
              const prior=byId.get(String(batch[i].id));
              if(auth.role==='rep' && prior && !ownedBy(auth,prior))return json(res,403,{error:'forbidden'});
              allowed[start+i]=mergeSalesEdit(batch[i],prior);
            }
          }
        }
        if(key==='visits'){
          // Whole-list sync may replay old devices. Keep the original classification and arrival evidence.
          const stored=await activityHistory();
          const prior=new Map(stored.map(row=>[String(row.id),row.data]));
          for(let i=allowed.length-1;i>=0;i--){
            const row=allowed[i];
            const previous=prior.get(String(row.id));
            if(previous&&!ownedBy(auth,previous))return json(res,403,{error:'forbidden'});
            if(previous){
              for(const k of ['activity_type','customer_id','rep_id','checkin_at','checkin_lat','checkin_lng','checkin_accuracy','arrival_gps','source','smart','date']){
                row[k]=previous[k];
              }
              if(!JMSActivity.open(previous)||(!row.checkout_at&&!row.cancelled_at)){
                // Completed and historical entries are not editable through an unrelated sync.
                allowed.splice(i,1);
                continue;
              }
            }
            row.customer_site=previous&&Object.hasOwn(previous,'customer_site')?previous.customer_site:sites.get(String(row.customer_id))||null;
            row.activity_class=JMSActivity.classify(row);
          }
          if(!allowed.length){result[key]=0;continue;}
        }
        const now=new Date().toISOString();
        const rows=allowed.map(x=>({id:String(x.id),data:{...x,updated_at:x.updated_at||now},updated_at:x.updated_at||now}));
        await supabase(table+'?on_conflict=id',{method:'POST',headers:{Prefer:'resolution=merge-duplicates,return=minimal'},body:JSON.stringify(rows)});
        if(key==='customers'&&body.verifyBalances===true){
          const saved=await supabase('jms_customers?select=id,data');
          const keyed=new Map(saved.map(row=>[String(row.id),row.data]));
          const ok=source.every(c=>{
            const row=keyed.get(String(c.id));
            return row && ['rep_id','debt_aging_updated_at','account_code','last_invoice_date','last_payment_date'].every(k=>String(c[k]??'')===String(row[k]??'')) &&
              ['debt_balance','advance_balance','last_invoice_amount','last_payment_amount'].every(k=>Number(c[k]||0)===Number(row[k]||0));
          });
          if(!ok)return json(res,409,{error:'balance_verification_failed'});
          result.verified=true;
        }
        result[key]=rows.length;
      }
      return json(res,200,{ok:true,count:result});
    }
    return json(res,405,{ok:false,error:'method_not_allowed'});
  }catch(e){console.error('data-sync failed',e);return json(res,500,{ok:false,error:'server_error'});}
}
