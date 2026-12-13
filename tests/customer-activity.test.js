import {proof} from './field-proof.js';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
test('customer badges use invoice history even without field visits',()=>{
 const ctx={window:{},document:{documentElement:{lang:'ar'}},lastVisitDate:()=>'',customerOrders:()=>[]};
 vm.runInNewContext(readFileSync('sahli-follow.js','utf8'),ctx);
 ctx.JMSFollow=ctx.window.JMSFollow;
 const app=readFileSync('app.js','utf8');
 vm.runInNewContext(app.slice(app.indexOf('function customerAiLabel(c)'),app.indexOf('function buildDailyTasks()')),ctx);
 vm.runInNewContext(app.slice(app.lastIndexOf('window.customerState = function(c)'),app.indexOf('window.roleText = function(r)',app.lastIndexOf('window.customerState = function(c)'))),ctx);
 const f=ctx.JMSFollow;
 for(const [days,index] of [[0,0],[30,0],[31,1],[60,1],[61,2],[90,2],[91,3],[null,4]]){
   const c={sahli_imported_at:'time',last_invoice_date:days===null?'':new Date(Date.parse(f.today())-days*86400000).toISOString().slice(0,10),last_payment_date:f.today()};
   assert.equal(ctx.customerAiLabel(c),f.labels()[index]);
   assert.equal(ctx.window.customerState(c)[0],f.labels()[index]);
 }
 assert.equal(f.contact({last_invoice_date:'2026-12-02'},'2026-07-01'),'2026-12-02');
 assert.equal(f.contact({last_invoice_date:'2026-12-02'},'2026-12-04'),'2026-12-04');
});
test('invoice date informs alerts and date ranges without creating field visits',()=>{
 const db={customers:[{id:'a',last_invoice_date:'2026-01-20',last_payment_date:'2026-02-15'},{id:'b',last_payment_date:'2026-02-15'},{id:'c',last_invoice_date:'2026-02-30'}],visits:[{customer_id:'a',date:'2026-01-01'}]};
 const ctx={db,window:{}};
 vm.runInNewContext(readFileSync('activity-policy.js','utf8'),ctx);
 vm.runInNewContext(readFileSync('sahli-follow.js','utf8'),ctx);
 ctx.JMSFollow=ctx.window.JMSFollow;
 const app=readFileSync('app.js','utf8');
 vm.runInNewContext(app.slice(app.indexOf('function lastVisit(cid)'),app.indexOf('\n}',app.indexOf('function includeInvoiceContacts'))+2),ctx);
 assert.equal(ctx.lastVisit('a'),'2026-01-20');
 assert.equal(ctx.lastVisit('b'),'');
 assert.equal(ctx.lastVisit('c'),'');
 const ids=new Set();
 ctx.includeInvoiceContacts(ids,db.customers,'2026-02-01','2026-02-28');
 assert.equal(ids.size,0);
 ctx.includeInvoiceContacts(ids,db.customers,'2026-01-20','2026-01-20');
 assert.deepEqual([...ids],['a']);
 assert.equal(db.visits.length,1);
 db.visits[0].date='2026-02-10';
 assert.equal(ctx.lastVisit('a'),'2026-01-20');
 Object.assign(db.visits[0],proof,{rep_id:'r'});
 assert.equal(ctx.lastVisit('a'),'2026-02-10');
});