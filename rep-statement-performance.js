(() => {
  'use strict';
  const money = value => (value/100).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2});
  const safe = value => String(value??'').replace(/[&<>"']/g,ch=>'&#'+ch.charCodeAt(0)+';');
  const number = value => '<bdi>'+money(value)+'</bdi>';
  const cents = value => Math.round(Number(value)*100);
  const monthName = key => new Intl.DateTimeFormat('ar-EG',{month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(key+'-01T00:00:00Z'));
  function bucket(){return {gross:0,returns:0,net:0,paid:0,invoices:0,receipts:0,returnCount:0,clients:new Map(),payers:new Set()}}
  function add(b,row){
    const gross=cents(row.gross),returns=cents(row.returns),paid=cents(row.paid);
    b.gross+=gross;b.returns+=returns;b.net+=gross-returns;b.paid+=paid;
    b.invoices+=row.invoices;b.receipts+=row.receipts;b.returnCount+=row.return_count;
    const client=b.clients.get(row.code)||{net:0,paid:0};
    client.net+=gross-returns;client.paid+=paid;b.clients.set(row.code,client);
    if(row.receipts)b.payers.add(row.code);
  }
  function months(report){
    const result=new Map(),total=bucket();
    const cursor=new Date(report.period_start.slice(0,7)+'-01T00:00:00Z');
    while(cursor.toISOString().slice(0,10)<=report.period_end){
      const key=cursor.toISOString().slice(0,7);
      cursor.setUTCMonth(cursor.getUTCMonth()+1);
      const last=new Date(cursor.getTime()-86400000).toISOString().slice(0,10);
      result.set(key,{...bucket(),key,full:report.period_start<=key+'-01'&&last<=report.period_end});
    }
    for(const row of report.daily){add(result.get(row.day.slice(0,7)),row);add(total,row)}
    return {series:[...result.values()],total};
  }
  const table=(headers,rows)=>'<div class="scroll"><table><thead><tr>'+headers.map(h=>'<th>'+h+'</th>').join('')+'</tr></thead><tbody>'+rows.map(r=>'<tr>'+r.map(x=>'<td>'+x+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
  function movement(delta,prior){
    if(!delta)return 'دون تغيّر';
    return (delta>0?'ارتفاع ':'انخفاض ')+number(Math.abs(delta))+' ريال'+(prior>0?' ('+(100*Math.abs(delta)/prior).toFixed(1)+'%)':'');
  }
  function drivers(a,b,field,names){
    const change=b[field]-a[field];
    if(!change)return 'دون تغيّر في الإجمالي';
    const codes=new Set([...a.clients.keys(),...b.clients.keys()]);
    const ranked=[...codes].map(code=>({code,d:(b.clients.get(code)?.[field]||0)-(a.clients.get(code)?.[field]||0)}))
      .filter(x=>x.d*change>0).sort((x,y)=>Math.abs(y.d)-Math.abs(x.d)).slice(0,3);
    return movement(change,a[field])+'<small>'+ranked.map(x=>safe(names.get(x.code)||x.code)+' '+number(x.d)).join('، ')+'</small>';
  }
  function render(report,rep,customers){
    const {series,total}=months(report);
    const names=new Map(customers.map(c=>[String(c.account_code),c.name]));
    const header='<h2>تقرير المبيعات والتحصيل · '+safe(rep.name)+'</h2><p>فترة كشف سهلي: <bdi>'+safe(report.period_start)+'</bdi> إلى <bdi>'+safe(report.period_end)+'</bdi> · المبالغ بالريال السعودي</p>';
    const overview='<div class="statsRow">'+[['إجمالي المبيعات',total.gross],['مرتجعات المبيعات',total.returns],['صافي المبيعات',total.net],['التحصيل',total.paid]].map(([label,value])=>'<div>'+label+'<b>'+number(value)+'</b></div>').join('')+'</div>';
    const complete=series.filter(x=>x.full);
    const extremes=(field,label)=>{
      const sorted=[...complete].sort((a,b)=>b[field]-a[field]);
      if(!sorted.length)return '';
      const line=x=>monthName(x.key)+' ('+number(x[field])+' ريال)';
      return '<p>'+label+' · الأعلى '+line(sorted[0])+'، والأقل '+line(sorted[sorted.length-1])+'.</p>';
    };
    const rows=series.map(b=>[monthName(b.key)+(b.full?'':' · جزئي'),b.invoices,number(b.gross),number(b.returns),number(b.net),b.payers.size,b.receipts,number(b.paid),b.receipts?number(Math.round(b.paid/b.receipts)):'—']);
    const detail=table(['الشهر','فواتير','المبيعات','المرتجعات','صافي المبيعات','عملاء سددوا','سندات القبض','التحصيل','متوسط السند'],rows);
    const changes=[];
    for(let i=1;i<series.length;i++){
      const a=series[i-1],b=series[i];
      if(a.full&&b.full)changes.push([monthName(a.key)+' ← '+monthName(b.key),drivers(a,b,'net',names),drivers(a,b,'paid',names)]);
    }
    let partial='';
    const end=series.at(-1),prior=series.at(-2);
    if(end&&!end.full&&prior?.full){
      const day=Number(report.period_end.slice(-2)),priorLast=new Date(Date.parse(end.key+'-01')-86400000).getUTCDate();
      const through=Math.min(day,priorLast),a=bucket(),b=bucket();
      for(const row of report.daily){if(Number(row.day.slice(-2))<=through){if(row.day.startsWith(prior.key))add(a,row);if(row.day.startsWith(end.key))add(b,row)}}
      partial='<h3>الشهر الجزئي · مقارنة الأيام 1 إلى '+through+'</h3>'+table(['المؤشر',monthName(prior.key),monthName(end.key),'التغيّر'],[['صافي المبيعات',number(a.net),number(b.net),movement(b.net-a.net,a.net)],['التحصيل',number(a.paid),number(b.paid),movement(b.paid-a.paid,a.paid)]]);
    }
    return '<article class="performance">'+header+overview+'<h3>مقارنة الأشهر المكتملة</h3>'+extremes('net','صافي المبيعات')+extremes('paid','التحصيل')+detail+partial+
      (changes.length?'<h3>من أين جاء الارتفاع أو النزول؟</h3><p>تحت كل فرق تظهر أكبر مساهمات العملاء في اتجاه التغيّر مقارنة بالشهر السابق.</p>'+table(['الفترة','صافي المبيعات','التحصيل'],changes):'')+'<p>التحصيل من سندات القبض وقد يخص فواتير صدرت في فترات سابقة. صافي المبيعات حسب قيمة الفواتير والمرتجعات في الكشف.</p></article>';
  }
  window.JMSPerformance={months,render};
})();
