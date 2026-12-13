import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const src=path=>readFileSync(path,'utf8');
test('manager report access and data minimization',async()=>{
 const ctx={authFromRequest:req=>req.auth,json:(_,code,body)=>({code,body}),console,supabase:async path=>{
   if(path.startsWith('jms_users'))return [{id:'r',data:{role:'rep',name:'أسامة'}}];
   if(path.startsWith('jms_customers'))return [499,500].map((debt_balance,i)=>({id:String(i+1),data:{rep_id:'r',debt_balance,name:'Client',debt_zeroed_under_500_original:499,notes:'private'}}));
   return [];
 }};
 vm.runInNewContext(src('activity-policy.js'),ctx);
 vm.runInNewContext(src('api/data-sync.js').replace(/^import .*$/gm,'').replace('export default ',''),ctx);
 const get=role=>ctx.handler({method:'GET',auth:{role},query:{view:'rep-follow'}},{setHeader(){}});
 assert.equal((await get('rep')).code,403);
 for(const role of ['admin','sales']){
  const {body,code}=await get(role);
  assert.equal(code,200);
  assert.deepEqual(Array.from(body.customers,c=>c.debt_balance),[0,500]);
  assert.doesNotMatch(JSON.stringify(body),/zeroed|499|محسوب|أقل من|private|age_label/);
 }
});
test('report groups, missing dates, escaped names and rep lookup',()=>{
 const ctx={window:{}};
 vm.runInNewContext(src('sahli-follow.js'),ctx);
 ctx.JMSFollow=ctx.window.JMSFollow;
 vm.runInNewContext(src('manager-follow.js').replace('window.JMSManagerReport=', 'Object.assign(window,{report,summary,matches});window.JMSManagerReport='),ctx);
 const reps=[{name:'أسامة'},{name:'مندوب المصنع'}];
 assert.equal(ctx.window.matches('تقرير عن مندوب اسامه',reps).length,1);
 const rows=[{name:'<script>',debt_balance:0,debt_age_label:'أقل من 500 ريال',debt_zeroed_under_500_original:125},{name:'A',last_invoice_date:ctx.JMSFollow.today(),debt_balance:800,sahli_imported_at:'2026-12-10'}];
 assert.deepEqual(Array.from(ctx.window.summary(rows).counts),[1,0,0,0,1]);
 const html=ctx.window.report(reps[0],rows,'all');
 assert.doesNotMatch(html,/500 ريال|125|<script>|zeroed/);
 assert.match(html,/&#60;script&#62;/);
 assert.doesNotMatch(ctx.window.report(reps[0],rows,'imported'),/&#60;script&#62;/);
});
test('linked empty customer appears once and stale devices cannot overwrite the link',async()=>{
 const ctx={authFromRequest:()=>({role:'admin'}),json:(_,code,body)=>({code,body}),readBody:req=>req.body,console,supabase:async path=>{
   if(path.startsWith('jms_users'))return [{id:'r',data:{role:'rep',name:'Rep'}}];
   if(path.includes('jms_duplicate_of='))return [{id:'2'}];
   if(path.startsWith('jms_customers'))return [{id:'1',data:{rep_id:'r',name:'A',account_code:'9',last_invoice_date:'2026-06-25'}},{id:'2',data:{rep_id:'r',name:'A',jms_duplicate_of:'1'}},{id:'3',data:{rep_id:'r',name:'A'}}];
   return [];
 }};
 vm.runInNewContext(src('activity-policy.js'),ctx);
 vm.runInNewContext(src('api/data-sync.js').replace(/^import .*$/gm,'').replace('export default ',''),ctx);
 const res={setHeader(){}};
 const report=await ctx.handler({method:'GET',query:{view:'rep-follow'}},res);
 assert.equal(report.body.customers.length,2);
 assert.equal(report.body.customers[0].last_invoice_date,'2026-06-25');
 const post=await ctx.handler({method:'POST',body:{data:{customers:[{id:'2'}]}}},res);
 assert.equal(post.body.count.customers,0);
});
test('Othman purchase cards filter every row, including customers without debts',()=>{
 const ctx={window:{}};
 vm.runInNewContext(src('sahli-follow.js'),ctx);
 ctx.JMSFollow=ctx.window.JMSFollow;
 vm.runInNewContext(src('manager-follow.js').replace('window.JMSManagerReport=', 'window.report=report;window.JMSManagerReport='),ctx);
 const counts=[4,5,4,53,1],days=[30,60,90,91,null];
 const rows=counts.flatMap((n,i)=>Array.from({length:n},(_,j)=>({
    rep_id:'r',name:'account-'+i+'-'+j,sahli_imported_at:'2026-12-10',debt_balance:j===0?900:0,
    last_invoice_date:i===4?'':new Date(Date.parse(ctx.JMSFollow.today())-days[i]*86400000).toISOString().slice(0,10)
 })));
 rows.push({name:'outside scope'});
 const render=i=>ctx.window.report({id:'r',name:'عثمان'},rows,'imported',i);
 counts.forEach((n,i)=>{
   const html=render(i);
   assert.equal((html.match(/<td>account-/g)||[]).length,n);
   assert.equal((html.split('<td>account-'+i+'-').length-1),n);
   assert.ok(html.includes('data-tier="'+i+'" aria-pressed="true"'));
   assert.ok(!html.includes('outside scope'));
   assert.ok(html.includes('إجمالي المديونية 900.00'));
 });
 rows.reverse();
 const full=render(-1);
 assert.ok(full.includes('عرض الكل (67)'));
 for(const filter of [-1,6]){
   const html=render(filter);
   const actual=Array.from(html.matchAll(/<td>account-(\d)-/g),m=>Number(m[1]));
   assert.deepEqual(actual,counts.flatMap((n,i)=>Array(filter===6?1:n).fill(i)));
   if(filter===-1)assert.equal(html.split('<tr class="group">').length-1,5);
 }
 assert.ok(ctx.window.report({name:'عثمان'},rows,'all',4).includes('outside scope'));
 assert.ok(ctx.window.report({name:'عثمان'},[rows[0]],'all',3).includes('لا يوجد عملاء في هذا التصنيف'));
});

test('credit balances have a separate printable filter, without double counting legacy amounts',()=>{
 const ctx={window:{},document:{documentElement:{lang:'ar'}}};
 vm.runInNewContext(src('sahli-follow.js'),ctx);
 ctx.JMSFollow=ctx.window.JMSFollow;
 vm.runInNewContext(src('manager-follow.js').replace('window.JMSManagerReport=', 'Object.assign(window,{report,summary});window.JMSManagerReport='),ctx);
 const rows=[{name:'credit-one',debt_balance:-500,advance_balance:500},{name:'credit-two',debt_balance:0,advance_balance:625},{name:'debtor',debt_balance:600}];
 const summary=ctx.window.summary(rows);
 assert.equal(summary.total,600);
 assert.equal(summary.debtors.length,1);
 const html=ctx.window.report({name:'test'},rows,'all',5);
 assert.match(html,/credit-one/);assert.match(html,/credit-two/);assert.match(html,/1,125.00/);assert.doesNotMatch(html,/debtor/);
 assert.equal(ctx.JMSFollow.balance(rows[0]).label,'له رصيد');
 assert.equal(ctx.JMSFollow.balance(rows[2]).label,'عليه مديونية');
});

test('overpayment and prior credit remain on customer side',()=>{
 const ctx={window:{}};
 vm.runInNewContext(src('sahli-follow.js'),ctx);
 const c={debt_balance:800};
 const f=ctx.window.JMSFollow;
 assert.ok(f.recordPayment(c,1000));
 assert.equal(c.debt_balance,0);assert.equal(c.advance_balance,0);assert.equal(c.debt_zeroed_under_500_original,-200);
 f.recordPayment(c,300);assert.equal(c.advance_balance,500);
 assert.equal(f.recordPayment(c,-10),false);
 assert.equal(f.balance(c).credit,500);
});
test('customer sync keeps imported dates on a stale upload and accepts a new import',async()=>{
 let saved;
 const prior={id:'r1',name:'R',rep_id:'rep',debt_balance:650,sahli_imported_at:'2026-12-10T09:00:00Z',last_invoice_date:'2026-11-23',last_payment_date:'2026-12-06'};
 const ctx={console,readBody:req=>req.body,authFromRequest:()=>({role:'admin'}),json:(_,code,body)=>({code,body}),supabase:async(path,opts)=>{
   if(opts?.method==='POST'){saved=JSON.parse(opts.body)[0].data;return []}
   if(path.startsWith('jms_customers'))return [{id:'r1',data:prior}];
   return [];
 }};
 vm.runInNewContext(src('activity-policy.js'),ctx);
 vm.runInNewContext(src('api/data-sync.js').replace(/^import .*$/gm,'').replace('export default ',''),ctx);
 const send=c=>ctx.handler({method:'POST',body:{data:{customers:[c]}}},{});
 await send({id:'r1',name:'R',rep_id:'rep',phone:'new',debt_balance:0});
 assert.equal(saved.last_invoice_date,prior.last_invoice_date);
 assert.equal(saved.last_payment_date,prior.last_payment_date);
 assert.equal(saved.sahli_imported_at,prior.sahli_imported_at);
 assert.equal(saved.debt_balance,650);
 assert.equal(saved.phone,'new');
 await send({...prior,last_invoice_date:'2026-12-10',sahli_imported_at:'2026-12-10T11:00:00Z'});
 assert.equal(saved.last_invoice_date,'2026-12-10');
 const old={...prior,debt_balance:650,debt_aging_updated_at:prior.sahli_imported_at,updated_at:'2026-12-10T12:00:00Z'};
 Object.assign(prior,{debt_balance:0,advance_balance:0,debt_aging_updated_at:'2026-12-10T11:30:00Z'});
 await send(old);
 assert.equal(saved.debt_balance,0);
 assert.equal(saved.debt_aging_updated_at,prior.debt_aging_updated_at);
 await send({...old,debt_aging_updated_at:'2026-12-10T12:01:00Z'});
 assert.equal(saved.debt_balance,650);
});

test('signed balances below the cutoff do not enter either total',()=>{
 const ctx={window:{}};
 vm.runInNewContext(src('sahli-follow.js'),ctx);
 vm.runInNewContext(src('activity-policy.js'),ctx);
 vm.runInNewContext(src('api/data-sync.js').replace(/^import .*$/gm,'').replace('export default ',''),ctx);
 for(const raw of [-500,-499.99,-0.005,0,0.1,499.99,500]){
  for(const c of [{debt_balance:raw},raw<0?{advance_balance:-raw}:{debt_balance:raw}]){
   const saved=ctx.zeroSmallCustomerDebt(c);
   for(const row of [c,saved]){
    const b=ctx.window.JMSFollow.balance(row);
    assert.equal(b.credit,raw<=-500?-raw:0);
    assert.equal(b.debt,raw>=500?raw:0);
   }
   if(raw&&Math.abs(raw)<500)assert.equal(saved.debt_zeroed_under_500_original,raw);
  }
 }
});
test('debt review print and workbook isolate the selected rep, scope and debtor rows',()=>{
 const ctx={window:{}};
 ctx.window=ctx;
 for(const path of ['vendor/xlsx.full.min.js','sahli-follow.js','manager-follow.js'])vm.runInNewContext(src(path).replace('window.JMSManagerReport=', 'Object.assign(window,{report,reviewData,reviewFile});window.JMSManagerReport='),ctx);
 const rep={name:'عثمان',id:'r'};
 const rows=[{name:'Old',debt_balance:700},{name:'Current',account_code:'001',debt_balance:500,last_invoice_date:ctx.JMSFollow.today()},{name:'Other',rep_id:'x',debt_balance:900},{name:'Credit',advance_balance:600},{name:'Small',debt_balance:499},{name:'Outside',debt_balance:950,sahli_imported_at:null}].map(c=>({rep_id:'r',sahli_imported_at:'2026-01-01',...c}));
 const html=ctx.report(rep,rows,'imported',6);
 assert.match(html,/مراجعة الديون/);assert.doesNotMatch(html,/Other|Credit|Small|Outside|له رصيد/);
 const x=ctx.XLSX,book=x.read(ctx.reviewFile(ctx.reviewData(rep,rows,'imported')),{type:'array'});
 const sheet=book.Sheets[book.SheetNames[0]];
 assert.equal(sheet.D2.v,1200);assert.equal(sheet.A4.v,'Current');assert.equal(sheet.B4.v,'001');assert.equal(sheet.A5.v,'Old');assert.equal(sheet.A6,undefined);
});
