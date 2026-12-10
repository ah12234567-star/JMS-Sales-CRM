(() => {
  const day = 86400000;
  const today = () => new Date(Date.now()+3*3600000).toISOString().slice(0,10);
  const age = date => date ? Math.max(0,(Date.parse(today())-Date.parse(date))/day) : null;
  const english = () => typeof document!=='undefined'&&document.documentElement.lang?.startsWith('en');
  const t = (ar,en) => english()?en:ar;
  const labels = () => [t('نشط','Active'),t('يحتاج متابعة','Follow up'),t('يحتاج زيارة','Visit needed'),t('آخر شراء قبل أكثر من 90 يومًا','Last purchase over 90 days ago'),t('بدون تاريخ فاتورة','No invoice date')];
  function tier(n){return n==null?4:n<=30?0:n<=60?1:n<=90?2:3}
  function status(c){
    const i=tier(age(c.last_invoice_date));
    return {label:labels()[i],late:i!==0,color:['#166534','#854d0e','#9a3412','#991b1b','#475569'][i],bg:['#dcfce7','#fef9c3','#ffedd5','#fee2e2','#f1f5f9'][i]};
  }
  const cash = n => n==null?'—':Number(n).toLocaleString('en-US',{maximumFractionDigits:2})+t(' ر.س',' SAR');
  function line(title,date,value){
    const valid=/^\d{4}-\d{2}-\d{2}$/.test(date);
    return '<div style="padding:7px 0;border-top:1px solid #dbe5ed"><strong>'+title+'</strong> · '+cash(value)+'<br>'+(valid?'<bdi>'+date+'</bdi> · '+age(date)+t(' يوم',' days'):t('لا يوجد تاريخ مسجل','No date recorded'))+'</div>';
  }
  function balance(c){
    const raw=Number(c.debt_balance)||0,available=Math.max(0,Number(c.advance_balance)||0,-raw),credit=available>=500?available:0,debt=raw>=500?raw:0;
    const label=credit?t('له رصيد','Customer credit'):debt?t('عليه مديونية','Amount due'):t('لا يوجد رصيد','No balance');
    const value=credit||debt;
    const display=value.toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:credit?4:2})+t(' ر.س',' SAR');
    return {credit,debt,label,display,text:label+' '+display};
  }
  function details(c){
    if(!c.sahli_imported_at)return '';
    const s=status(c);
    return '<section style="grid-column:1/-1;background:#f8fafc;padding:10px 12px;border-radius:12px;font-size:13px;line-height:1.6;color:#193450"><strong style="display:inline-block;padding:3px 10px;margin-bottom:6px;border-radius:14px;background:'+s.bg+';color:'+s.color+'">'+s.label+'</strong> · '+balance(c).text+line(t('آخر فاتورة','Last invoice'),c.last_invoice_date,c.last_invoice_amount)+line(t('آخر سداد','Last payment'),c.last_payment_date,c.last_payment_amount)+'</section>';
  }
  function contact(c,visit){
    return [visit,c?.last_invoice_date].map(d=>String(d||'').slice(0,10)).filter(d=>/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d&&d<=today()).sort().pop()||'';
  }
  function recordPayment(c,value){
    if(!Number.isFinite(value)||value<=0)return false;
    const prior=Number(c.debt_balance)||-Number(c.advance_balance)||(c.debt_age_bucket==='zeroed_small'?Number(c.debt_zeroed_under_500_original)||0:0);
    const original=Number((prior-value).toFixed(4));
    const net=Math.abs(original)<500?0:original;
    c.debt_balance=Math.max(0,net);
    c.advance_balance=Math.max(0,-net);
    c.account_balance_type=net<0?'advance':net>0?'debt':'clear';
    delete c.debt_zeroed_under_500_original;
    if(net<=0){
      c.debt_overdue=false;
      c.debt_age_bucket=c.account_balance_type;
      c.debt_age_label=net<0?'له رصيد':'لا يوجد رصيد';
    }
    if(original!==0&&net===0){
      c.debt_zeroed_under_500_original=original;
      c.debt_age_bucket='zeroed_small';
    }
    c.debt_aging_updated_at=c.updated_at=new Date().toISOString();
    return true;
  }
  window.JMSFollow={recordPayment,balance,contact,today,age,tier,status,details,labels,t,cash};
})();
