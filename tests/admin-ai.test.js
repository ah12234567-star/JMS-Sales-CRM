import test from 'node:test';
import assert from 'node:assert/strict';
import {adminFallback,adminAnswer} from '../lib/admin-ai.js';
const today='2026-12-13',data={reps:[{id:'r',name:'أسامة',status:'active'}],customers:[{id:'c',rep_id:'r',name:'شركة أ',overdue_days:31,debt_balance:600,phone:'0500000000',last_payment_date:'2026-12-01',last_payment_amount:420}],collections:[]};
test('Sunday starts the Saudi reporting week',()=>{
 const p=adminFallback('مين أعلى مندوب مبيعات هذا الأسبوع؟',{},null,today);
 assert.deepEqual([p.action,p.from,p.to],['sales_rank',today,today]);
});
test('latest covering import supersedes prior daily totals',async()=>{
 const sheet={rep:'r',period_start:today,period_end:today,daily:[{day:today,gross:150,returns:50,paid:50}]};
 const answer=await adminAnswer({action:'sales_rank',from:today,to:today},data,{},today,async()=>[sheet,sheet]);
 assert.ok(answer.answer.includes((100).toLocaleString('ar-SA',{minimumFractionDigits:2})));
});
test('ranked customer follow-up resolves within current records',async()=>{
 const list=await adminAnswer({action:'overdue_days',days:30},data,{},today);
 const follow=await adminAnswer({action:'customer_detail',position:1},data,list.context,today);
 assert.match(follow.answer,/0500000000/);
 assert.match(follow.answer,/2026-12-01/);
});
test('partial coverage is not presented as zero',async()=>{
 const answer=await adminAnswer({action:'collections_compare',from:'2026-12-12',to:today},data,{},today,async()=>[]);
 assert.match(answer.answer,/تغطية غير مكتملة/);
 assert.doesNotMatch(answer.answer,/الفرق/);
});
