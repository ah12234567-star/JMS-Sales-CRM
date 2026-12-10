import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
test('Sahli workbook preview, account matching, limits, and payment dates',async()=>{
 const customers=['001','2','3','4','5'].map(account_code=>({account_code,id:account_code,name:'Test',rep_id:'rep-a',debt_balance:999}));
 const nodes={smartDebtImportFile:{files:[{name:'test.xlsx'}]},debtImportResult:{},debtImportConflicts:{prepend(btn){this.btn=btn}}};
 const ctx={db:{customers,visits:[]},currentUser:{role:'admin'},setInterval(){},addEventListener(){},save(){},document:{documentElement:{lang:'ar'},getElementById:id=>nodes[id],createElement:()=>({})}};
 ctx.window=ctx;
 for(const p of ['vendor/xlsx.full.min.js','sahli-follow.js','smart-debt-import-rep-conflicts-v2.js'])vm.runInNewContext(readFileSync(p,'utf8'),ctx);
 const x=ctx.XLSX,wb=x.utils.book_new();
 const rows=[['عمر آخر الدفعات'],['رقم الحساب','اسم الحساب','مدين','دائن','الرصيد','تاريخ آخر دفعة','قيمة آخر دفعة','عمر آخر دفعة','تاريخ آخر فاتورة','قيمة آخر فاتورة'],
 ['001','A',3000,123,'٤٩٩٫٩٩','١٥/٠٤/٢٠٢٥','١٬٢٠٠',55,45658,700],['2','B',0,0,500],['3','C',0,0,'(500)'],['4','D',0,0,900],['4','D',0,0,800],['5','E',0,0,600,'31/02/2025'],['6','F',0,0,999]];
 x.utils.book_append_sheet(wb,x.utils.aoa_to_sheet(rows),'Sheet1');
 ctx.FileReader=class{readAsArrayBuffer(){this.onload({target:{result:x.write(wb,{type:'array',bookType:'xlsx'})}})}};
 ctx.runSmartDebtImportV2();
 assert.equal(customers[0].debt_balance,999);
 assert.ok(nodes.debtImportConflicts.btn,nodes.debtImportResult.textContent);
 await nodes.debtImportConflicts.btn.onclick();
 assert.deepEqual(customers.map(c=>c.debt_balance),[0,500,0,999,999]);
 assert.equal(customers[0].last_invoice_date,'2025-01-01');
 assert.equal(customers[0].last_payment_date,'2025-04-15');
 assert.equal(customers[0].last_payment_amount,1200);
 assert.equal(customers[2].advance_balance,500);
 assert.equal(customers[1].last_payment_date,'');
 assert.equal(ctx.db.visits.length,0);
 assert.deepEqual([0,30,31,60,61,90,91,null].map(ctx.JMSFollow.tier),[0,0,1,1,2,2,3,4]);
 assert.match(ctx.JMSFollow.details(customers[0]),/2025-04-15/);
});