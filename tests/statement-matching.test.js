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