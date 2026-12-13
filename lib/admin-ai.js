import {norm,resolveEntity,validDate} from './ai-engine.js';
import {supabase} from '../api/auth-utils.js';

export const adminInstructions = `
لحساب المدير فقط يمكن أيضًا اختيار action من sales_rank أو collections_compare أو overdue_days أو customer_detail.
sales_rank لترتيب صافي المبيعات من فواتير سهلي بعد المرتجعات. collections_compare لمقارنة التحصيل بين يومين، from لليوم الأول زمنيا وto للثاني.
overdue_days للتأخر عن تاريخ استحقاق موثق، days عدد الأيام. customer_detail لرقم التواصل وآخر دفعة. position ترتيب العميل في القائمة السابقة يبدأ من 1. إذا ذكر العميل بالاسم استخدم customer.
أفضل مندوب أو تحليل المبيعات بدون فترة يعني sales_rank هذا الأسبوع حتى اليوم. ملخص اليوم يعني rep_activity لجميع المناديب اليوم. الأسبوع يبدأ الأحد. احتفظ بالفترة والمندوب عند التصفية. استخدم قائمة المراجع السابقة لفهم الترتيب.`;

const cash=value=>value.toLocaleString('ar-SA',{minimumFractionDigits:2,maximumFractionDigits:2})+' ريال';
const day=(date,delta)=>new Date(Date.parse(date+'T00:00:00Z')+delta*86400000).toISOString().slice(0,10);
export function adminFallback(question,base,previous,today){
 const q=norm(question),p={...base};
 if(/مبيعات|بالمبيع|افضل مندوب/.test(q)){
  p.action='sales_rank';
  if(!p.from){p.from=day(today,-new Date(today+'T00:00:00Z').getUTCDay());p.to=today;}
 }
 if(/تحصيل|تحصل/.test(q)&&/امس/.test(q)&&/اليوم/.test(q)){p.action='collections_compare';p.from=day(today,-1);p.to=today;}
 if(/متاخر|تاخر/.test(q)&&/\d+\s*يوم/.test(q)){p.action='overdue_days';p.days=Number(q.match(/(\d+)\s*يوم/)[1]);}
 if(/رقم التواصل|رقم تواصل|جوال|اخر دفعه|اخر سداد/.test(q)){p.action='customer_detail';p.position=/الاول/.test(q)?1:/الثاني/.test(q)?2:undefined;}
 if(/ملخص اليوم/.test(q))p.action='rep_activity';
 if(/حاله طلب|اكتمل تجهيز/.test(q))p.action='order_tracking';
 if(/الاسبوع/.test(q)&&/هذا|الحالي/.test(q)){p.from=day(today,-new Date(today+'T00:00:00Z').getUTCDay());p.to=today;}
 if(/امس/.test(q)&&!q.includes('اليوم'))p.from=p.to=day(today,-1);
 if(p.action==='quotes'&&/مرسل/.test(q))p.status='sent';
 if(previous?.action==='overdue_days'&&/^رتب/.test(q))Object.assign(p,{action:'overdue_days',days:previous.days,rep:previous.rep,customer:previous.customer});
 return p;
}

export async function adminAnswer(plan,data,previous,today,read=supabase){
 const {action}=plan;
 if(!['sales_rank','collections_compare','overdue_days','customer_detail'].includes(action))return null;
 const context={...plan};
 const reply=(answer,sources=[])=>({ok:true,mode:'admin_verified',context,answer,sources});
 if(plan.clarification)return reply(plan.clarification);
 const rep=resolveEntity(plan.rep,data.reps);
 if(rep.question)return reply(rep.question);
 const customers=data.customers.filter(c=>!c.deleted_at&&c.status!=='deleted'&&c.deleted!==true&&(!rep.item||String(c.rep_id)===String(rep.item.id)));
 const selected=resolveEntity(plan.customer,customers);
 if(selected.question)return reply(selected.question);
 if(action==='customer_detail'){
  const ref=Number(plan.position)||0;
  const c=ref?customers.find(c=>String(c.id)===previous?.customerIds?.[ref-1]):selected.item;
  if(!c)return reply('حدد اسم العميل أو ترتيبه في آخر قائمة معروضة.');
  const receipts=data.collections.filter(r=>r.customer_id===c.id).map(r=>({date:String(r.date||r.created_at||'').slice(0,10),amount:r.amount}));
  if(c.last_payment_date)receipts.push({date:c.last_payment_date,amount:c.last_payment_amount});
  const last=receipts.filter(r=>validDate(r.date)).sort((a,b)=>b.date.localeCompare(a.date))[0];
  context.customer=c.name;context.customerIds=previous?.customerIds;
  return reply([c.name,'رقم التواصل '+(c.phone||c.mobile||'غير مسجل'),'آخر دفعة مسجلة '+(last?last.date+(last.amount!=null?' بمبلغ '+cash(Number(last.amount)):''):'غير متاحة')].join('\n'),[{type:'customer',id:c.id,label:c.name}]);
 }
 if(action==='overdue_days'){
  const days=Number(plan.days);
  if(!Number.isInteger(days)||days<0)return reply('كم يومًا بعد تاريخ الاستحقاق تريد استخدامه؟');
  const debtors=(selected.item?[selected.item]:customers).filter(c=>Number(c.debt_balance)>0);
  const known=debtors.filter(c=>c.overdue_days!=null&&String(c.overdue_days).trim()!==''&&Number.isFinite(Number(c.overdue_days)));
  const rows=known.filter(c=>Number(c.overdue_days)>days).sort((a,b)=>(plan.sort==='asc'?1:-1)*(a.debt_balance-b.debt_balance));
  const shown=rows.slice(0,Math.min(50,Number(plan.limit)||10));context.customerIds=shown.map(c=>String(c.id));
  return reply(['تأخر أكثر من '+days+' يومًا وفق أيام التأخر الموثقة. عدد العملاء المطابقين '+rows.length,...shown.map((c,i)=>(i+1)+'. '+c.name+' — إجمالي مديونيته '+cash(Number(c.debt_balance))),...(known.length<debtors.length?['تعذر تحديد أيام التأخر لـ '+(debtors.length-known.length)+' عميل ذي رصيد. يلزم تاريخ استحقاق الرصيد المفتوح.']:[])].join('\n'),shown.map(c=>({type:'customer',id:c.id,label:c.name})));
 }
 const from=validDate(plan.from),to=validDate(plan.to)||today;
 if(!from||from>to||Date.parse(to)-Date.parse(from)>366*86400000)return reply('حدد فترة صحيحة حتى سنة لقراءة كشوف سهلي.');
 const params=new URLSearchParams({select:'rep,period_start,period_end,imported_at,daily',period_start:'lte.'+to,period_end:'gte.'+from,order:'imported_at.desc,rep.asc,period_start.asc,period_end.asc',limit:'100'});
 if(rep.item)params.set('rep','eq.'+rep.item.id);
 const reports=[];
 for(let offset=0;;offset+=100){params.set('offset',String(offset));const page=await read('jms_rep_statement_reports?'+params);reports.push(...page);if(page.length<100)break;}
 const reps=(rep.item?[rep.item]:data.reps.filter(r=>r.status==='active'||reports.some(s=>s.rep===r.id))).filter(r=>!selected.item||r.id===selected.item.rep_id);
 const lines=[],missing=[];let first=0,second=0,covered=0;
 for(const r of reps){
  const sheets=reports.filter(s=>s.rep===r.id);
  let sales=0,a=0,b=0,complete=true;
  const dates=[];
  if(action==='collections_compare')dates.push(...new Set([from,to]));
  else for(let d=from;d<=to;d=day(d,1))dates.push(d);
  for(const d of dates){
   const sheet=sheets.find(s=>s.period_start<=d&&s.period_end>=d);
   if(!sheet){complete=false;break;}
   for(const row of sheet.daily.filter(x=>x.day===d&&(!selected.item||x.code===selected.item.account_code))){
    sales+=Math.round(Number(row.gross)*100)-Math.round(Number(row.returns)*100);
    if(d===from)a+=Math.round(Number(row.paid)*100);
    if(d===to)b+=Math.round(Number(row.paid)*100);
   }
  }
  if(!complete){missing.push(r.name);continue;}
  covered++;first+=a;second+=b;lines.push({name:r.name,amount:sales/100});
 }
 const body=['كشوف سهلي المستوردة · '+from+' إلى '+to];
 if(covered&&action==='collections_compare')body.push('التحصيل '+from+' = '+cash(first/100),'التحصيل '+to+' = '+cash(second/100),'الفرق '+cash((second-first)/100));
 if(covered&&action==='sales_rank')body.push('صافي المبيعات بعد المرتجعات للمناديب ذوي التغطية الكاملة',...lines.sort((a,b)=>(plan.sort==='asc'?1:-1)*(a.amount-b.amount)).slice(0,Number(plan.limit)||10).map((r,i)=>(i+1)+'. '+r.name+' — '+cash(r.amount)));
 if(!covered)body.push('لا يتوفر كشف يغطي الفترة المطلوبة بالكامل.');
 if(missing.length)body.push('تغطية غير مكتملة · '+missing.join('، '));
 return reply(body.join('\n'));
}
