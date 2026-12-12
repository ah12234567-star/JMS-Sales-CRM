(()=>{
'use strict';
const manager=()=>['admin','sales'].includes((window.currentUser|| (typeof currentUser!=='undefined'?currentUser:null))?.role);
const token=()=>sessionStorage.getItem('jms_auth_token');
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const norm=v=>String(v||'').replace(/[أإآ]/g,'ا').replace(/[ة]/g,'ه').replace(/[ـً-ْ]/g,'').trim().toLowerCase();
const amount=n=>n==null?'—':Number(n).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2});
const valid=s=>/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s))?s:'';
const tiers=['نشط','يحتاج متابعة','يحتاج زيارة','متوقف عن الشراء','بدون تاريخ فاتورة'];
const ranges=['حتى 30 يومًا','31 إلى 60 يومًا','61 إلى 90 يومًا','أكثر من 90 يومًا','آخر فاتورة غير معروفة'];
const creditAmount=n=>Number(n).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:4});
function summary(rows){
 const list=rows.map(c=>{
   const invoice=valid(c.last_invoice_date),payment=valid(c.last_payment_date);
   const days=JMSFollow.age(invoice),paid=JMSFollow.age(payment);
   return {name:c.name,code:c.account_code,invoice,payment,days,paid,iv:c.last_invoice_amount,pv:c.last_payment_amount,rolling:c.receipt_history?.complete?c.receipt_history.amount30:null,...JMSFollow.balance(c),tier:JMSFollow.tier(days)};
 }).sort((a,b)=>a.tier-b.tier||(b.days??-1)-(a.days??-1));
 const debtors=list.filter(c=>c.debt>0).sort((a,b)=>b.debt-a.debt);
 return {list,debtors,total:debtors.reduce((s,c)=>s+c.debt,0),counts:tiers.map((_,i)=>list.filter(c=>c.tier===i).length)};
}
function table(rows){
 return '<div class="scroll"><table><thead><tr>'+['العميل','آخر تحصيل','قيمة آخر تحصيل','تحصيل آخر 30 يوم','المديونية الحالية','له رصيد','آخر فاتورة','قيمتها','منذ (يوم)','حالة الشراء'].map(x=>'<th>'+x+'</th>').join('')+'</tr></thead><tbody>'+rows.map(c=>'<tr><td>'+esc(c.name)+'<small>'+esc(c.code)+'</small></td>'+[c.payment||'—',c.payment?amount(c.pv):'—',amount(c.rolling),amount(c.debt),c.credit?creditAmount(c.credit):'—',c.invoice||'—',c.invoice?amount(c.iv):'—',c.days??'—'].map(x=>'<td dir="ltr">'+esc(x)+'</td>').join('')+'<td><span class="t'+c.tier+'">'+tiers[c.tier]+'</span></td></tr>').join('')+'</tbody></table></div>';
}
function grouped(rows){
 return tiers.map((label,i)=>{
   const members=rows.filter(c=>c.tier===i);
   if(!members.length)return '';
   const heading=label+' · '+ranges[i]+' · عدد العملاء '+members.length;
   return table(members).replace('<thead>','<thead><tr class="group"><th colspan="10" class="t'+i+'">'+heading+'</th></tr>');
 }).join('');
}
const reviewHeaders=['العميل','رقم الحساب','المديونية الحالية','آخر فاتورة','قيمتها','آخر تحصيل','قيمة آخر تحصيل','تحصيل آخر 30 يوم','حالة الشراء','تمت المراجعة','موعد السداد المتوقع','ملاحظات المندوب'];
function reviewData(rep,all,scope){
 const {list}=summary(all.filter(c=>String(c.rep_id)===String(rep.id)&&(scope!=='imported'||(c.sahli_imported_at||c.receipt_history))));
 const rows=list.filter(c=>c.debt>0).map(c=>[String(c.name||''),String(c.code||''),c.debt,c.invoice||'',c.iv??'',c.payment||'',c.pv??'',c.rolling??'',tiers[c.tier],'','','']);
 return {rows,title:'مراجعة الديون · '+rep.name+' · '+JMSFollow.today()+' · '+(scope==='imported'?'عملاء سهلي':'كل العملاء'),total:rows.reduce((sum,r)=>sum+r[2],0)};
}
function reviewHtml({rows,title,total}){
 return '<div class="heading"><h2>'+esc(title)+'</h2><button data-tier="-1">عرض الكل</button></div>'+
 '<h3>عدد العملاء '+rows.length+' · إجمالي المديونية '+amount(total)+' ريال</h3>'+
 (rows.length?'<div class="scroll"><table class="review"><thead><tr>'+reviewHeaders.map(h=>'<th>'+h+'</th>').join('')+'</tr></thead><tbody>'+
 rows.map(r=>'<tr>'+r.map((v,i)=>'<td>'+(i===9?'□':v===''?(i>9?'':'—'):esc([2,4,6,7].includes(i)?amount(v):v))+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>':'<p>لا توجد مديونيات في النطاق المختار.</p>');
}
function reviewFile({rows,title,total}){
 const book=XLSX.utils.book_new();
 const sheet=XLSX.utils.aoa_to_sheet([[title],['عدد العملاء',rows.length,'إجمالي المديونية بالريال',total],reviewHeaders,...rows]);
 sheet['!cols']=[46,18,23,17,15,17,15,18,23,18,23,42].map(wch=>({wch}));
 sheet['!merges']=[XLSX.utils.decode_range('A1:L1')];
 sheet['!autofilter']={ref:'A3:L'+(rows.length+3)};
 book.Workbook={Views:[{RTL:true}]};
 XLSX.utils.book_append_sheet(book,sheet,'مراجعة الديون');
 return XLSX.write(book,{type:'array',bookType:'xlsx'});
}
function report(rep,all,scope,filter=-1){
 if(filter===6)return reviewHtml(reviewData(rep,all,scope));
 const imported=all.filter(c=>(c.sahli_imported_at||c.receipt_history));
 const {list,debtors,total,counts}=summary(scope==='imported'?imported:all);
 const top=debtors[0];
 const credits=list.filter(c=>c.credit>0).sort((a,b)=>b.credit-a.credit);
 const totalCredit=rows=>creditAmount(rows.reduce((s,c)=>s+c.credit,0));
 const kpi=(title,value,style='')=>'<div class="'+style+'">'+title+'<b>'+value+'</b></div>';
 const title='<h2>تقرير متابعة العملاء والتحصيل · '+esc(rep.name)+'</h2><p>شركة جدة النموذجية للصناعة　 |　 '+JMSFollow.today()+'　 |　 '+(scope==='imported'?'عملاء سهلي':'كل العملاء')+'　 |　 المبالغ بالريال السعودي</p>';
 const dates=imported.map(c=>Date.parse(c.sahli_imported_at)).filter(Number.isFinite);
 const historyRows=all.filter(c=>c.receipt_history);
 const cutoff=historyRows[0]?.receipt_history.asof;
 const receiptsNote=cutoff?'<p>تحصيل آخر 30 يوم حتى '+esc(cutoff)+' · مجموع الحسابات ذات الفترة المكتملة '+amount(list.reduce((v,c)=>v+(Number(c.rolling)||0),0))+' ريال · — تعني أن الكشف لا يغطي الفترة لهذا الحساب.</p>':'<p>استورد كشف حساب تفصيلي لعرض تحصيل آخر 30 يوم.</p>';
 const coverage=receiptsNote+'<p>بيانات سهلي متوفرة لـ '+imported.length+' من '+all.length+' عميلًا'+(dates.length?' · آخر استيراد '+new Date(Math.max(...dates)+10800000).toISOString().slice(0,10):' · لم تُستورد الفواتير والدفعات بعد')+'</p>';
 if(!list.length)return title+coverage+'<p>لا يوجد عملاء في النطاق المختار.</p>';
 const totals='<div class="statsRow">'+kpi('عدد العملاء',list.length)+kpi('إجمالي المديونية',amount(total))+'<button class="debtFilter" type="button" data-tier="6" aria-pressed="false">مراجعة الديون<small>عملاء عليهم مديونية</small><b>'+debtors.length+'</b></button>'+'<button class="creditFilter" type="button" data-tier="5" aria-pressed="false">لهم رصيد ('+credits.length+')<b>'+totalCredit(credits)+'</b></button>'+kpi('بدون تاريخ سداد مسجل',list.filter(c=>!c.payment).length)+'</div>';
 const buttons='<div class="heading"><h3>حالة العملاء حسب آخر شراء</h3><button type="button" data-tier="-1" aria-pressed="'+(filter===-1)+'">عرض الكل ('+list.length+')</button></div>'+
 '<div class="statsRow filters">'+tiers.map((x,i)=>'<button type="button" class="t'+i+'" data-tier="'+i+'" aria-pressed="'+(filter===i)+'">'+x+'<small>'+ranges[i]+'</small><b>'+counts[i]+' · '+(counts[i]*100/list.length).toFixed(1)+'%</b></button>').join('')+'</div>';
 if(filter>=0&&filter<=5){
   const rows=filter===5?credits:list.filter(c=>c.tier===filter);
   return title+coverage+buttons+'<section class="results" aria-live="polite"><h3>'+(filter===5?'عملاء لهم رصيد':tiers[filter])+' · عدد العملاء '+rows.length+' · إجمالي المديونية '+amount(rows.reduce((s,c)=>s+c.debt,0))+' ريال · لهم رصيد '+totalCredit(rows)+' ريال</h3>'+
     (rows.length?(filter>=5?grouped(rows):table(rows)):'<p>لا يوجد عملاء في هذا التصنيف.</p>')+'</section>';
 }
 return title+coverage+totals+buttons+
 '<h3>أولويات المتابعة</h3>'+
 (top?'<p>أعلى مديونية لدى '+esc(top.name)+' بمبلغ '+amount(top.debt)+' ريال، وتمثل '+(100*top.debt/total).toFixed(1)+'% من الإجمالي. '+(top.payment?'آخر سداد مسجل قبل '+top.paid+' يومًا.':'لا يوجد تاريخ سداد مسجل.')+'</p>':'')+
 (counts[3]?'<p>مضى أكثر من 90 يومًا على آخر شراء لـ '+counts[3]+' من العملاء. ابدأ بالتواصل مع '+list.filter(c=>c.tier===3).slice(0,3).map(c=>esc(c.name)).join('، ')+'.</p>':'')+
 '<p>حالة الشراء مبنية على تاريخ الفاتورة. تحديد التأخر في السداد يحتاج إلى تاريخ الاستحقاق. الرمز «—» يعني أن البيانات غير متوفرة.</p>'+
 grouped(list);
}
const css=`
.performance td{white-space:normal;vertical-align:top}.performance td small{line-height:1.6}.performance .scroll{margin-bottom:12px}
:host{direction:rtl;font:14px Arial,sans-serif;color:#163650}
*{box-sizing:border-box}nav,.statsRow{display:flex;flex-wrap:wrap;gap:9px}
nav{position:sticky;top:0;padding:12px 0;background:white;z-index:1}
button,select{font:inherit;border:1px solid #cedce6;padding:10px;border-radius:9px;background:white;color:#163650;cursor:pointer;max-width:100%}
nav button:first-of-type{background:#11675e;color:white}h2{margin:12px 0 4px}h3{color:#11675e;margin:18px 0 9px}p{line-height:1.6;margin:6px 0}
.heading{display:flex;align-items:center;justify-content:space-between;gap:8px;margin:14px 0 9px}
.heading h3{margin:0}.heading button{color:#11675e;font-weight:bold;white-space:nowrap}
.filters button{text-align:right;border:2px solid transparent;transition:border-color .12s}
.filters button:hover,.filters button[aria-pressed=true]{border-color:currentColor}
.filters button[aria-pressed=true] b:before{content:'✓ '}
button:focus-visible{outline:3px solid #227cb2;outline-offset:2px}
.results{scroll-margin-top:12px}
.creditFilter{flex:1 1 130px;background:#dcfce7;color:#166534;border-color:#86cf9d;text-align:right}.creditFilter:hover{border-color:#166534}
.statsRow div,.filters button{flex:1 1 130px;padding:12px;background:#eaf2fa;border-radius:12px}
b,small{display:block;margin-top:5px}b{font-size:20px}small{font-size:12px;opacity:.85}
.review td:nth-child(3){color:#943a22}.review td:nth-child(11){min-width:100px}.review td{border:1px solid #cbd5df}.review td:first-child{min-width:135px}#shareDebt{background:#11675e;color:white}.debtFilter{flex:1 1 130px;text-align:right;background:#eaf2fa}
.group th{text-align:right;font-size:15px;padding:10px 12px}
.scroll{overflow:auto;margin-top:14px}table{width:100%;font:13px Arial;border-collapse:collapse;text-align:center}
th,td{padding:9px 6px;white-space:nowrap}th{background:#193d5b;color:white}td:first-child{text-align:right;white-space:normal;min-width:170px}
td:nth-child(3){color:#11675e;font-weight:bold}tr:nth-child(even){background:#f4f8fa}span{border-radius:7px;padding:4px}
.t0{background:#d9f7e6!important;color:#145737}.t1{background:#fff3be!important;color:#735707}.t2{background:#ffe7cf!important;color:#924511}.t3{background:#ffe4e3!important;color:#942e36}.t4{background:#eef1f5!important;color:#415064}
@page{size:A4 landscape;margin:10mm}
@media print{.review{table-layout:fixed;width:100%}.review td,.review th{white-space:normal;overflow-wrap:anywhere;font-size:10px}.review th:first-child,.review th:last-child{width:15%}.review td{height:32px}thead{display:table-header-group;break-after:avoid}.group th{font-size:13px;padding:6px}.heading button,.filters:has(button[aria-pressed=true]),.heading:has(button[aria-pressed=false]){display:none}body{font:13px Arial;color:#163650;print-color-adjust:exact}nav{display:none}.scroll{overflow:visible}table{font-size:11px}td,th{padding:4px}td:last-child,th{white-space:normal}td:nth-child(3){color:#11675e;font-weight:bold}tr,.statsRow{break-inside:avoid}h3{break-after:avoid}}
`;
function matches(q,reps){
 const words=norm(q).split(/[^\p{L}\p{N}]+/u);
 return reps.filter(r=>(norm(r.name).split(' ')[0]!=='مندوب'&&words.includes(norm(r.name).split(' ')[0]))||(norm(r.name)&&norm(q).includes(norm(r.name))));
}
function reviewStatement(parent,selected,all,active,{statement,lines,count,preview}){
 const dialog=document.createElement('dialog');
 dialog.dir='rtl';
 dialog.style.cssText='width:min(1050px,94vw);max-height:90dvh;border:none;border-radius:14px;padding:0';
 const host=document.createElement('div');dialog.append(host);
 const root=host.attachShadow({mode:'open'});
 root.innerHTML='<style>'+css+'</style><nav><button id="save"></button><button id="back">إلغاء بدون حفظ</button></nav><main style="padding:0 18px 16px"><h3>معاينة قبل الحفظ</h3><p style="white-space:pre-line"></p><details><summary></summary><div style="white-space:pre-line"></div></details>'+JMSPerformance.render(statement,selected,all)+'</main>';
 const save=root.querySelector('#save'),info=root.querySelector('details');
 save.textContent=lines.length?'حفظ المطابق فقط ('+count+') وعرض التقرير':'حفظ وعرض التقرير';
 root.querySelector('p').textContent=preview;
 info.hidden=!lines.length;info.open=!!lines.length;
 info.querySelector('summary').textContent='الحسابات المستبعدة من الأرقام أدناه ('+lines.length+')';
 info.querySelector('div').textContent=lines.join('\n');
 if(!active())return false;
 parent.append(dialog);
 return new Promise(resolve=>{
   const cancel=()=>dialog.close();
   parent.addEventListener('close',cancel);
   dialog.onclose=()=>{parent.removeEventListener('close',cancel);dialog.remove();resolve(dialog.returnValue==='save'&&active())};
   save.onclick=()=>dialog.close('save');root.querySelector('#back').onclick=cancel;
   dialog.showModal();
 });
}
async function openReport(question=''){
 if(!manager()||!token())return;
 const session=token();
 const dlg=document.createElement('dialog');
 dlg.style.cssText='width:min(1180px,97vw);max-width:97vw;max-height:94dvh;padding:0;border:0;border-radius:16px;box-shadow:0 10px 65px #132f5366;background:white';
 const host=document.createElement('div');host.style.padding='0 16px 20px';
 dlg.append(host);document.body.append(dlg);
 const root=host.attachShadow({mode:'open'});
 root.innerHTML='<style>'+css+'</style><nav><select aria-label="المندوب"><option value="">اختر المندوب</option></select><select aria-label="نطاق التقرير"><option value="all">كل العملاء</option><option value="imported">عملاء سهلي فقط</option></select><button disabled>طباعة / حفظ PDF</button><button>إغلاق</button><button type="button" id="performance" disabled>تقرير المبيعات والتحصيل</button><button type="button" id="importStatement" disabled>استيراد كشف سهلي</button><input id="statementFile" type="file" accept=".xlsx,.xls" hidden><button id="reload">تحديث التقرير</button><button hidden id="shareDebt">مشاركة كشف الديون</button><button hidden id="xlsDebt">تنزيل Excel</button><small role="status"></small></nav><main>جارٍ تحميل التقرير…</main>';
 const [rep,scope]=root.querySelectorAll('select'),[print,close]=root.querySelectorAll('button'),body=root.querySelector('main');
 const active=()=>dlg.open&&manager()&&token()===session;
 close.onclick=()=>dlg.close();dlg.showModal();
 const timer=setInterval(()=>{if(!active())dlg.close()},500);
 const reload=root.querySelector('#reload'),status=root.querySelector('small');
 const share=root.querySelector('#shareDebt'),download=root.querySelector('#xlsDebt');
 let fresh=false, importing=false, performanceRequest=0;
 const performance=root.querySelector('#performance');
 const importer=root.querySelector('#importStatement'),file=root.querySelector('#statementFile');
 importer.onclick=()=>file.click();
 let cycle,loaded=false,tierNow=/مبيعات|تحصيل|سنوي|sales|collections/i.test(question)?7:-1,serial=0;
 const refresh=async()=>{
 if(!active())return;
 const request=++serial;
 status.textContent='جارٍ التحديث…';
 try{
   const response=await fetch('/api/data-sync?view=rep-follow',{headers:{Authorization:'Bearer '+session},cache:'no-store'});
   if(!response.ok)throw Error();
   const data=await response.json();
   if(!active()||request!==serial)return;
   if(!Array.isArray(data.customers))throw Error();
   const first=!loaded,oldRep=rep.value,scroll=dlg.scrollTop;
   rep.options.length=1;
   for(const r of data.reps)rep.add(new Option(r.name,r.id));
   const found=matches(question,data.reps);
   if(first&&found.length===1)rep.value=found[0].id;
   if(!first)rep.value=oldRep;
   fresh=loaded=true;
   status.textContent='آخر قراءة من الخادم '+new Date().toLocaleTimeString('ar-SA',{timeZone:'Asia/Riyadh'});
   function draw(reset,filter=-1){
     if(!active())return;
     tierNow=filter;
     const viewRequest=++performanceRequest;
     const selected=data.reps.find(r=>String(r.id)===rep.value);
     print.disabled=!selected||!fresh;
     performance.disabled=!selected||!fresh;
     importer.disabled=!selected||!fresh||importing;
     file.onchange=async()=>{
       if(!active()||!selected||importing||!fresh)return;
       importing=true;importer.disabled=true;rep.disabled=true;
       try{
         const result=await JMSStatement.selectFile(file,selected.id,selected.name,data.customers,session,details=>reviewStatement(dlg,selected,all,active,details));
         if(result){
           dlg.scrollTop=0;tierNow=7;
           await refresh();
           if(active())alert(result.excluded?'حُفظ تقرير جزئي لعدد '+result.saved+' حساب. الأرقام المستبعدة '+result.excluded.join('، '):'تم حفظ كشف سهلي.');
         }
       }catch(error){if(active())alert(error.message)}
       finally{importing=false;rep.disabled=false;importer.disabled=!fresh||!rep.value}
     };
     share.hidden=download.hidden=!selected||filter!==6;
     share.disabled=download.disabled=true;
     if(!selected){body.textContent='اختر المندوب لعرض تقرير المتابعة والتحصيل.';return}
     const all=data.customers.filter(c=>String(c.rep_id)===rep.value);
     performance.textContent=filter===7?'العودة لتقرير المتابعة':'تقرير المبيعات والتحصيل';
     performance.onclick=()=>draw(false,filter===7?-1:7);
     if(filter===7){
       dlg.scrollTop=0;
       print.disabled=true;print.textContent='طباعة تقرير المبيعات / PDF';
       body.textContent='جارٍ قراءة كشف المبيعات والتحصيل…';
       fetch('/api/sahli-statement?rep='+encodeURIComponent(selected.id),{headers:{Authorization:'Bearer '+session},cache:'no-store'})
         .then(async response=>{if(!response.ok)throw Error();return response.json()})
         .then(({report:statement})=>{
           if(!active()||viewRequest!==performanceRequest)return;
           if(!statement){
             body.innerHTML='<h3>لا يوجد كشف مبيعات وتحصيل محفوظ باسم '+esc(selected.name)+'</h3><p>اختر ملف كشف الحساب التفصيلي من سهلي، ثم راجع الأرقام واضغط حفظ وعرض التقرير.</p><button type="button" id="chooseStatement">استيراد كشف سهلي</button>';
             body.querySelector('#chooseStatement').onclick=()=>importer.click();return;
           }
           body.innerHTML=JMSPerformance.render(statement,selected,all);print.disabled=!fresh;
         }).catch(()=>{if(active()&&viewRequest===performanceRequest)body.textContent='تعذر تحميل التقرير. اضغط تحديث التقرير.'});
       return;
     }
     if(reset)scope.value=all.some(c=>(c.sahli_imported_at||c.receipt_history))?'imported':'all';
     body.innerHTML=report(selected,all,scope.value,filter);
     if(filter===6){
       const snapshot=reviewData(selected,all,scope.value);
       share.disabled=download.disabled=!fresh||!snapshot.rows.length;
       const send=async native=>{
         if(!active()||!fresh||tierNow!==6||selected.id!==rep.value||!snapshot.rows.length)return;
         try{
           const file=new File([reviewFile(snapshot)],'JMS-'+selected.name+'-'+JMSFollow.today()+'.xlsx',{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
           if(native&&navigator.share&&navigator.canShare?.({files:[file]})){
             await navigator.share({files:[file],title:snapshot.title});return;
           }
           const link=document.createElement('a');
           link.download=file.name;link.href=URL.createObjectURL(file);link.click();
           setTimeout(()=>URL.revokeObjectURL(link.href),60000);
           if(native)status.textContent='المشاركة المباشرة غير متاحة. أرفق ملف Excel من التنزيلات.';
         }catch(e){if(e.name!=='AbortError')alert('تعذر تجهيز الملف أو مشاركته. جرّب تنزيل Excel أو حفظ PDF.')}
       };
       share.onclick=()=>send(true);download.onclick=()=>send(false);
     }
     print.textContent=filter===6?'طباعة الديون / حفظ PDF':filter<0?'طباعة / حفظ PDF':'طباعة التصنيف / حفظ PDF';
     dlg.scrollTop=0;
     if(filter>=0&&filter!==6&&body.querySelector(".heading")){
       const current=body.querySelector('[data-tier="'+filter+'"]');
       current?.focus({preventScroll:true});
       const top=body.querySelector('.heading').getBoundingClientRect().top;
       dlg.scrollTop=Math.max(0,top-root.querySelector('nav').getBoundingClientRect().bottom-8);
     }
   }
   body.onclick=event=>{
     const button=event.target.closest('button[data-tier]');
     if(!button)return;
     const tier=Number(button.dataset.tier);
     draw(false,button.getAttribute('aria-pressed')==='true'?-1:tier);
   };
   rep.onchange=()=>draw(true);scope.onchange=()=>draw(false);draw(first,tierNow);
   if(!first)dlg.scrollTop=scroll;
   print.onclick=()=>{
     if(!active()||!rep.value)return;
     const win=window.open('','_blank');
     if(!win)return alert('اسمح بفتح نافذة الطباعة');
     win.opener=null;
     win.document.write('<!doctype html><html dir="rtl" lang="ar"><meta charset="utf-8"><title>JMS · تقرير المندوب</title><style>'+css+'</style><body>'+body.innerHTML+'</body></html>');
     win.document.close();win.focus();win.print();
   };
 }catch{
   if(!active()||request!==serial)return;
   status.textContent='تعذر التحديث، البيانات قديمة';
   if(!loaded)body.textContent='تعذر تحميل التقرير. تحقق من الاتصال ثم اضغط تحديث التقرير.';
   fresh=false;importer.disabled=true;share.disabled=download.disabled=print.disabled=true;
 }
 };
 reload.onclick=refresh;
 window.addEventListener('focus',refresh);
 window.addEventListener('jms-balances-saved',refresh);
 cycle=setInterval(()=>{if(!document.hidden)refresh()},30000);
 dlg.onclose=()=>{clearInterval(timer);clearInterval(cycle);window.removeEventListener('focus',refresh);window.removeEventListener('jms-balances-saved',refresh);dlg.remove()};
 await refresh();
}
window.JMSManagerReport={open:openReport,request(q){
 if(!manager()||!token()||!/(تقرير|report)/i.test(q)||/زيارات|حضور|دوام|عروض|انتاج|إنتاج|أمس|اليوم|شهر|أسبوع|اسبوع|مقارن|تصدير الطلبات/.test(q))return false;
 if(!/مندوب|مناديب|\brep\b/i.test(q)&&!matches(q,typeof db!=='undefined'?db.reps||[]:[]).length)return false;
 openReport(q);return true;
}};
})();