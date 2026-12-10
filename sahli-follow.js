(() => {
  const day = 86400000;
  const today = () => new Date(Date.now()+3*3600000).toISOString().slice(0,10);
  const age = date => date ? Math.max(0,(Date.parse(today())-Date.parse(date))/day) : null;
  const english = () => document.documentElement.lang?.startsWith('en');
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
  function details(c){
    if(!c.sahli_imported_at)return '';
    const s=status(c);
    return '<section style="grid-column:1/-1;background:#f8fafc;padding:10px 12px;border-radius:12px;font-size:13px;line-height:1.6;color:#193450"><strong style="display:inline-block;padding:3px 10px;margin-bottom:6px;border-radius:14px;background:'+s.bg+';color:'+s.color+'">'+s.label+'</strong> · '+t('المديونية ','Debt ')+cash(c.debt_balance)+(c.advance_balance>0?' · '+t('دائن ','Credit ')+cash(c.advance_balance):'')+line(t('آخر فاتورة','Last invoice'),c.last_invoice_date,c.last_invoice_amount)+line(t('آخر سداد','Last payment'),c.last_payment_date,c.last_payment_amount)+'</section>';
  }
  function contact(c,visit){
    return [visit,c.last_invoice_date].map(d=>String(d||'').slice(0,10)).filter(d=>/^\d{4}-\d{2}-\d{2}$/.test(d)).sort().pop()||'';
  }
  window.JMSFollow={contact,today,age,tier,status,details,labels,t,cash};
})();
