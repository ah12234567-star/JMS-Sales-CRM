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