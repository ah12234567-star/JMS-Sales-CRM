import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
test('statement preview excludes only with consent and recalculates totals',async()=>{
 const prompts=[],posts=[],answers=[];
 const ctx={window:{},confirm:m=>{prompts.push(m);return answers.shift()},fetch:async(_,req)=>{posts.push(JSON.parse(req.body));return {ok:true}}};
 for(const path of ['vendor/xlsx.full.min.js','sahli-statement.js'])vm.runInNewContext(readFileSync(path,'utf8'),ctx);
 const x=ctx.XLSX,book=x.utils.book_new();
 const rows=[['من تاريخ 01/01/2026 إلى تاريخ 30/11/2026'],['التاريخ','اسم و رمز الحساب','المستند','دائن محلي','الوثيقة','مدين محلي'],
 ['01/02/2026','11 - عميل','سند قبض',100,'2',0],['01/02/2026','11 - عميل','مبيعات',0,'1',500],
 ['01/02/2026','22 - ناقص','سند قبض',400,'3',0],['01/02/2026','33 - آخر','مبيعات',0,'5',900],['01/02/2026','44 - مكرر','سند قبض',10,'6',0]];
 x.utils.book_append_sheet(book,x.utils.aoa_to_sheet(rows),'sheet');
 const input={files:[{name:'test.xls',arrayBuffer:async()=>x.write(book,{type:'array',bookType:'xls'})}]};
 const customers=['11','44','44'].map(account_code=>({rep_id:'y',account_code})).concat({rep_id:'o',account_code:'33'});
 const run=(cs=customers)=>ctx.window.JMSStatement.selectFile(input,'y','ياسر',cs,'test');
 await assert.rejects(run([]),/لم يُحفظ/);
 let preview;
 assert.equal(await ctx.window.JMSStatement.selectFile(input,'y','ياسر',customers,'test',data=>{preview=data;return false}),false);
 assert.equal(preview.lines.length,3);
 assert.equal(preview.statement.daily.length,1);
 assert.equal(preview.statement.daily[0].gross,500);
 assert.equal(preview.statement.daily[0].paid,100);
 assert.equal(posts.length,0);
 answers.push(false);assert.equal(await run(),false);
 answers.push(true,false);assert.equal(await run(),false);assert.equal(posts.length,0);
 answers.push(true,true);const result=await run();
 assert.match(prompts[0],/ناقص.*غير مسجل/);assert.match(prompts[0],/لدى مندوب آخر/);assert.match(prompts[0],/رقم مكرر/);
 assert.match(prompts.at(-1),/المبيعات 500.00.*التحصيل 100.00/);
 assert.deepEqual(posts[0].accounts.map(a=>a.code),['11']);assert.equal(result.excluded.length,3);
 answers.push(true);assert.equal(await run(['11','22','33','44'].map(account_code=>({rep_id:'y',account_code}))),true);
 assert.equal(posts[1].accounts.length,4);
});
test('annual header is capped at Riyadh today before preview and save, future entries are blocked',async()=>{
 const ctx={window:{},Date:class extends Date{static now(){return Date.parse('2026-12-11T22:30:00Z')}}};
 let sent,preview;
 ctx.fetch=async(_,request)=>{sent=JSON.parse(request.body);return {ok:true}};
 for(const path of ['vendor/xlsx.full.min.js','sahli-statement.js'])vm.runInNewContext(readFileSync(path,'utf8'),ctx);
 const x=ctx.XLSX;
 const run=async date=>{
   const book=x.utils.book_new();
   x.utils.book_append_sheet(book,x.utils.aoa_to_sheet([['من تاريخ 01/01/2026 إلى تاريخ 31/12/2026'],['التاريخ','اسم و رمز الحساب','المستند','دائن محلي','الوثيقة','مدين محلي'],[date,'123 - عميل','سند قبض',100,'2',0]]),'sheet');
   return ctx.window.JMSStatement.selectFile({files:[{name:'test.xls',arrayBuffer:async()=>x.write(book,{type:'array',bookType:'xls'})}]},'r','ياسر',[{rep_id:'r',account_code:'123'}],'test',r=>{preview=r;return true});
 };
 await run('12/12/2026');
 assert.equal(sent.to,'2026-12-12');assert.equal(preview.statement.period_end,sent.to);assert.match(preview.preview,/2026-12-31/);
 sent=null;
 await assert.rejects(run('13/12/2026'),/123.*2026-12-13/);assert.equal(sent,null);
});
test('server handles parsed and raw requests and identifies rejected fields before writes',async()=>{
 let writes=0;
 const ctx={Buffer,Date:class extends Date{static now(){return Date.parse('2026-12-12T06:00:00Z')}},requireRole:()=>true,json:(_,code,body)=>({code,body}),readBody:async req=>req.raw,supabase:async path=>{
   if(path.startsWith('rpc/')){writes++;return 1}
   return [{period_start:'2026-01-01',period_end:'2026-12-12'}];
 }};
 vm.runInNewContext(readFileSync('api/sahli-statement.js','utf8').replace(/^import .*$/gm,'').replace('export default ',''),ctx);
 const data={rep:'rep-yaser',from:'2026-01-01',to:'2026-12-12',accounts:[{code:'11',sales:[],receipts:[{date:'2026-12-12',amount:20,ref:'A'}]}]};
 const send=body=>ctx.handler({method:'POST',body},{});
 for(const body of [data,JSON.stringify(data),Buffer.from(JSON.stringify(data))])assert.equal((await send(body)).code,200);
 assert.equal((await ctx.handler({method:'POST',raw:data},{})).code,200);
 assert.match((await send({...data,to:'2026-12-31'})).body.error,/2026-12-31/);
 assert.match((await send({...data,accounts:[...data.accounts,...data.accounts]})).body.error,/مكرر/);
 data.accounts[0].receipts[0].amount=0;
 assert.match((await send(data)).body.error,/11.*المبلغ/);assert.equal(writes,4);
});