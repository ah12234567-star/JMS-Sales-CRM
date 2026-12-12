(() => {
  'use strict';
  const clean = v => String(v ?? '').replace(/[٠-٩]/g,c=>String(c.charCodeAt(0)-1632)).replace(/[\u200e\u200f]/g,'').trim();
  function iso(value) {
    if(typeof value==='number'){
      const d=XLSX.SSF.parse_date_code(value);
      if(!d)return '';
      value=[d.d,d.m,d.y].join('/');
    }
    const m=clean(value).match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
    const date=m?[m[3],m[2].padStart(2,'0'),m[1].padStart(2,'0')].join('-'):clean(value);
    return /^\d{4}-\d{2}-\d{2}$/.test(date)&&Number.isFinite(Date.parse(date))&&new Date(date).toISOString().slice(0,10)===date?date:'';
  }
  function parse(book){
    const accounts=new Map(); let from='',to='',count=0,cents=0;
    for(const sheet of book.SheetNames){
      const rows=XLSX.utils.sheet_to_json(book.Sheets[sheet],{header:1,raw:true,blankrows:false});
      const head=rows.findIndex(r=>r.map(clean).includes('المستند')&&r.map(clean).includes('دائن محلي'));
      if(head<0)continue;
      const labels=rows[head].map(clean);
      const col=key=>labels.findIndex(x=>x.replace(/\s/g,'')===key.replace(/\s/g,''));
      const [date,account,kind,credit,ref,debit]=['التاريخ','اسم و رمز الحساب','المستند','دائن محلي','الوثيقة','مدين محلي'].map(col);
      if(debit<0)throw Error('فعّل عمود مدين محلي لحساب المبيعات.');
      if([date,account,kind,credit].includes(-1))throw Error('فعّل عمود «اسم و رمز الحساب» في كشف حساب تفصيلي.');
      const range=rows.slice(0,head).flat().map(clean).join(' ');
      const read=prefix=>iso(range.match(new RegExp(prefix+'\\s*تاريخ\\s*[:：]?\\s*([0-9/-]+)'))?.[1]);
      const start=read('من'),end=read('(?:إلى|الى)');
      if(!start||!end||end<start||(from&&(start!==from||end!==to)))throw Error('تحقق من فترة التقرير في رأس الكشف.');
      from=start;to=end;
      for(const [index,row] of rows.slice(head+1).entries()){
        const type=clean(row[kind]);
        const receipt=type==='سند قبض';
        const sale=type==='مبيعات'||type==='مردود مبيعات';
        const day=iso(row[date]);
        if(!day&&!receipt&&!sale)continue;
        const fail=msg=>{throw Error(sheet+' · صف '+(head+2+index)+' · '+msg)};
        if(!day||day<from||day>to){if(receipt||sale)fail('تاريخ حركة غير صالح');continue}
        const code=clean(row[account]).match(/^(\d+)\s*[-–—]/)?.[1];
        if(!code)fail('رمز الحساب مفقود. فعّل عمود اسم و رمز الحساب.');
        const name=clean(row[account]).replace(/^\d+\s*[-–—]\s*/,'').trim();
        if(!accounts.has(code))accounts.set(code,{code,name,receipts:[],sales:[]});
        if(sale){
          const readAmount=cell=>Number(clean(cell).replace(/[,٬]/g,'').replace('٫','.'));
          const net=readAmount(row[debit])-readAmount(row[credit]);
          const amount=type==='مبيعات'?net:-net;
          if(!Number.isFinite(amount)||amount<0)fail('راجع قيمة فاتورة المبيعات أو المرتجع');
          accounts.get(code).sales.push({kind:type==='مبيعات'?'sale':'return',date:day,amount});
        }
        if(!receipt)continue;
        const amount=Number(clean(row[credit]).replace(/[,٬]/g,'').replace('٫','.'));
        if(!Number.isFinite(amount)||amount<=0)fail('راجع قيمة سند القبض الدائنة');
        accounts.get(code).receipts.push({date:day,amount,ref:clean(row[ref])});
        count++;cents+=Math.round(amount*100);
      }
    }
    if(!accounts.size)throw Error('لم يتم العثور على حركات حسابات. اختر كشف حساب تفصيلي من سهلي.');
    return {from,to,accounts:[...accounts.values()],count,total:cents/100};
  }
  async function selectFile(input,repId,repName,customers,session,review){
    const file=input.files[0];input.value='';if(!file)return false;
    const report=parse(XLSX.read(await file.arrayBuffer(),{type:'array'}));
    const today=new Date(Date.now()+10800000).toISOString().slice(0,10);
    const originalEnd=report.to;
    if(report.from>today)throw Error('تاريخ بداية الكشف '+report.from+' بعد اليوم '+today);
    if(originalEnd>today)report.to=today;
    const known=new Map();
    customers.filter(c=>c.rep_id===repId).forEach(c=>known.set(String(c.account_code),(known.get(String(c.account_code))||0)+1));
    const missing=report.accounts.filter(a=>known.get(a.code)!==1);
    const accepted=report.accounts.filter(a=>known.get(a.code)===1);
    for(const a of accepted){
      const future=[...a.sales,...a.receipts].find(x=>x.date>today);
      if(future)throw Error('الحساب '+a.code+' · توجد حركة بتاريخ '+future.date+' بعد اليوم. صدّر كشف سهلي حتى '+today+' وأعد الاستيراد.');
    }
    const money=n=>n.toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:4});
    const totals=rows=>{
      const receipts=rows.flatMap(a=>a.receipts);
      const net=rows.flatMap(a=>a.sales).reduce((s,x)=>s+(x.kind==='sale'?x.amount:-x.amount),0);
      const paid=receipts.reduce((s,x)=>s+x.amount,0);
      return rows.length+' حساب · '+receipts.length+' سند قبض · صافي المبيعات '+money(net)+' ريال · التحصيل '+money(paid)+' ريال';
    };
    const lines=missing.map(a=>{
      const reason=known.has(a.code)?'رقم مكرر لدى المندوب':customers.some(c=>String(c.account_code)===a.code)?'لدى مندوب آخر':'رقم غير مسجل';
      const sameName=a.name&&customers.filter(c=>c.rep_id===repId&&clean(c.name)===a.name);
      const hint=sameName?.length===1?' · يوجد اسم مطابق برقم '+(sameName[0].account_code||'غير مسجل'):'';
      return a.code+' — '+(a.name||'بدون اسم')+' · '+reason+hint+'\n'+totals([a]);
    });
    if(!accepted.length)throw Error('لا يوجد حساب مطابق لدى '+repName+'، لم يُحفظ شيء.\n'+lines.join('\n'));
    if(missing.length&&!review){
      const warning=['مراجعة الحسابات قبل الحفظ · '+repName,'لن تدخل هذه الحسابات في التقرير',...lines,
        'إجمالي المستبعد من الكشف',totals(missing),'لإدراجها، ألغِ العملية وطابق أرقامها في العملاء ثم أعد الاستيراد.',
        'هل تريد متابعة معاينة الحسابات المطابقة فقط؟'].join('\n');
      if(!confirm(warning))return false;
    }
    report.accounts=accepted.map(({code,receipts,sales})=>({code,receipts,sales}));
    const preview=[repName,file.name,originalEnd>today?`نهاية الكشف ${originalEnd} بعد اليوم. سيُحفظ حتى ${today} بتوقيت السعودية فقط.`:`` ,report.from+' — '+report.to,totals(accepted),
      missing.length?'تقرير جزئي · استبعاد '+missing.length+' حساب. سيحل هذا التقرير محل أي تقرير لنفس الفترة.':'',
      'حفظ الكشف وتحديث التقرير؟'].filter(Boolean).join('\n');
    if(review){
      const daily=[];
      for(const a of accepted){
        const dates=new Map();
        for(const x of [...a.sales,...a.receipts]){
          if(!dates.has(x.date))dates.set(x.date,{day:x.date,code:a.code,gross:0,returns:0,paid:0,invoices:0,receipts:0,return_count:0});
          const row=dates.get(x.date);
          if(x.kind==='sale'){row.gross+=x.amount;row.invoices++}
          else if(x.kind==='return'){row.returns+=x.amount;row.return_count++}
          else {row.paid+=x.amount;row.receipts++}
        }
        daily.push(...dates.values());
      }
      if(!await review({statement:{period_start:report.from,period_end:report.to,daily},lines,count:accepted.length,preview}))return false;
    }else if(!confirm(preview))return false;
    const response=await fetch('/api/sahli-statement',{method:'POST',headers:{Authorization:'Bearer '+session,'Content-Type':'application/json'},body:JSON.stringify({rep:repId,from:report.from,to:report.to,accounts:report.accounts})});
    if(!response.ok)throw Error((await response.json().catch(()=>({}))).error||'تعذر الحفظ. أعد المحاولة.');
    return missing.length?{saved:accepted.length,excluded:missing.map(a=>a.code)}:true;
  }
  window.JMSStatement={parse,selectFile};
})();
