(function(){
  const A=JMSActivity;
  const tr=(ar,en)=>JMSFollow.t(ar,en);
  const el=id=>document.getElementById(id);
  const today=()=>new Date(Date.now()+10800000).toISOString().slice(0,10);
  function log(type,cid,rep,notes,next=''){
    const now=new Date().toISOString();
    db.visits ||= [];
    db.visits.unshift({id:crypto.randomUUID(),customer_id:cid,rep_id:rep,activity_type:type,
      date:today(),notes,next_visit_date:next,status:'recorded',created_at:now,updated_at:now,created_by:currentUser.id});
  }
  window.logCustomerChange=function(c,prior){
    const fields={name:'الاسم',phone:'الهاتف',city:'المدينة',rep_id:'المندوب',location:'العنوان',category:'التصنيف',debt_balance:'الرصيد',status:'الحالة',notes:'الملاحظات'};
    const changes=Object.keys(fields).filter(k=>String(prior[k]??(k==='debt_balance'?0:''))!==String(c[k]??''));
    if(!changes.length)return;
    c.updated_at=new Date().toISOString();
    log('customer_update',c.id,currentUser.role==='rep'?currentUser.id:c.rep_id,
      tr('تعديل ','Edited ')+changes.map(k=>tr(fields[k],k)).join('، ')+(changes.includes('notes')?' — '+c.notes:''));
  };
  window.setupActivityForm=function(){
    const select=el('activityKind'),saveBtn=el('activitySave'),notes=el('svStartNotes');
    for(const key of Object.keys(A.types))select.add(new Option(A.label(key),key));
    select.onchange=()=>{
      const field=select.value==='field_visit';
      el('svType').closest('label').hidden=!field;
      el('activityHelp').textContent=field?tr('يلزم تحديد الموقع عند الوصول والمغادرة بدقة ١٠٠ م أو أفضل، وفي نطاق ٢٥٠ م من موقع العميل المسجل ومن نقطة الوصول.','GPS required at both ends. Accuracy ≤100 m, within 250 m of arrival and the saved site when available.'):tr('سجّل تفاصيل النشاط. لن يُحتسب زيارة ميدانية.','Enter activity details. Excluded from field visits.');
      saveBtn.textContent=field?tr('تسجيل الوصول','Check in'):tr('حفظ النشاط','Save activity');
      notes.placeholder=tr('تفاصيل النشاط','Activity details');
    };
    select.onchange();
    saveBtn.onclick=()=>{
      if(!select.value)return alert(tr('اختر نوع النشاط','Select an activity'));
      const cid=el('svCustomer').value,c=db.customers.find(x=>x.id===cid);
      if(!c)return alert(tr('اختر العميل','Select a customer'));
      const rep=currentUser.role==='rep'?currentUser.id:c.rep_id;
      if(!rep||c.rep_id!==rep)return alert(tr('تحقق من مندوب العميل','Check customer assignment'));
      el('svRep').value=rep;
      if(select.value==='field_visit')return startSmartVisit();
      if(!notes.value.trim())return alert(tr('اكتب تفاصيل النشاط','Enter activity details'));
      saveBtn.disabled=true;
      const next=el('svNextDate').value;
      log(select.value,cid,rep,notes.value.trim(),next);
      if(next){c.next_visit_date=next;c.updated_at=new Date().toISOString()}
      save();closeModal();renderAll();
    };
    const customer=el('svCustomer');
    customer.onchange=()=>{el('svRep').value=db.customers.find(c=>c.id===customer.value)?.rep_id||''};
    customer.onchange();el('svRep').disabled=true;
  };
  window.showActivities=function(rows,target='activityReport'){
    const panel=el(target);
    if(!panel)return;
    const chosen=panel.dataset.kind||'',totals=A.counts(rows);
    panel.replaceChildren();
    const heading=document.createElement('strong');
    heading.textContent=target==='activityReport'?tr('الأنشطة حسب الفترة والمندوب','Activities by date and representative'):tr('أنشطة اليوم','Activities today');
    panel.append(heading);
    const bar=document.createElement('div');bar.style.cssText='display:flex;flex-wrap:wrap;gap:8px;margin:12px 0';
    panel.append(bar);
    for(const key of Object.keys(A.labels)){
      if(!totals[key]&&!Object.hasOwn(A.types,key)&&chosen!==key)continue;
      const button=document.createElement('button');
      button.className=key===chosen?'primary':'secondary';
      button.textContent=A.label(key)+' · '+totals[key];
      button.setAttribute('aria-pressed',String(chosen===key));
      button.onclick=()=>{panel.dataset.kind=chosen===key?'':key;showActivities(rows,target)};
      bar.append(button);
    }
    if(!chosen)return;
    const list=document.createElement('div');list.style.cssText='max-height:45vh;overflow:auto';
    for(const row of rows.filter(v=>A.classify(v)===chosen)){
      const p=document.createElement('p');
      p.textContent=[row.date,db.reps.find(r=>r.id===row.rep_id)?.name,db.customers.find(c=>c.id===row.customer_id)?.name,row.notes].filter(Boolean).join(' · ');
      list.append(p);
    }
    panel.append(list);
  };
})();
