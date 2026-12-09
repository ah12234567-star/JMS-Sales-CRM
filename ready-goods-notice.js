/* JMS Ready Goods Notice — searchable customer picker + automatic VAT. */
(function(){
  'use strict';
  // Several cached shells load this module. Keep the original draft and handlers.
  if(window.JMSReadyGoods){window.JMSReadyGoods.ensure?.();return;}
const gregorianDate=new Intl.DateTimeFormat('en-GB',{calendar:'gregory',numberingSystem:'latn',timeZone:'Asia/Riyadh',day:'2-digit',month:'2-digit',year:'numeric'});
function noticeDate(n){
  const raw=String(n.date||'').replace(/[٠-٩]/g,c=>String(c.charCodeAt(0)-1632)).replace(/[۰-۹]/g,c=>String(c.charCodeAt(0)-1776)).replace(/[\u200e\u200f\u061c]/g,'').trim();
  const dmy=raw.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-]((?:19|20)\d{2})$/);
  if(dmy)return [dmy[1].padStart(2,'0'),dmy[2].padStart(2,'0'),dmy[3]].join('/');
  const iso=raw.match(/^((?:19|20)\d{2})-(\d{2})-(\d{2})$/);
  if(iso)return [iso[3],iso[2],iso[1]].join('/');
  // Legacy notices used ar-SA device dates. Use their original Riyadh issue instant.
  const issued=new Date(/^\d{4}-\d{2}-\d{2}T/.test(raw)?raw:n.created_at||NaN);
  return Number.isFinite(issued.getTime())?gregorianDate.format(issued):'—';
}
  const PAGE_ID='readyGoodsNotice';
  const NAV_ID='readyGoodsNoticeNav';
  const STYLE_ID='readyGoodsNoticeStyle';
  const BANK_STORE='jms_company_bank_v1';
  const VAT_RATE=0.15;
  let draftItems=[];
  let selectedCustomerId='';

  const esc=v=>String(v??'').replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
  const num=v=>Math.max(0,Number(v)||0);
  const round2=v=>Math.round((num(v)+Number.EPSILON)*100)/100;
  const fmt=v=>round2(v).toLocaleString('ar-SA',{minimumFractionDigits:2,maximumFractionDigits:2});
  const norm=v=>String(v??'').trim().toLowerCase().replace(/\s+/g,' ');
  const isRep=()=>window.currentUser?.role==='rep';
  const notices=()=>{db.readyGoodsNotices=db.readyGoodsNotices||[];return db.readyGoodsNotices};
  const mine=()=>notices().filter(n=>!isRep()||String(n.rep_id)===String(window.currentUser?.id)).sort((a,b)=>String(b.created_at).localeCompare(String(a.created_at)));
  const bank=()=>{try{return JSON.parse(localStorage.getItem(BANK_STORE)||'{}')}catch(_){return {}}};
  const makeNo=()=>`RGN-${new Date().getFullYear()}-${String(notices().length+1).padStart(4,'0')}`;

  function customers(){try{return typeof allowedCustomers==='function'?allowedCustomers():((db&&db.customers)||[])}catch(_){return []}}

  function css(){
    if(document.getElementById(STYLE_ID))return;
    const s=document.createElement('style');s.id=STYLE_ID;s.textContent=`
      #${NAV_ID}{width:100%;border:0;background:transparent;color:inherit;text-align:right;padding:12px 14px;border-radius:12px;font:inherit;font-weight:800;cursor:pointer}
      #${NAV_ID}:hover,#${NAV_ID}.active{background:rgba(37,99,235,.12);color:#2563eb}
      .rgn-hero{display:flex;justify-content:space-between;gap:14px;align-items:center;padding:18px;border-radius:20px;background:linear-gradient(135deg,#0f172a,#1e3a8a);color:#fff;margin-bottom:16px}.rgn-hero h2{margin:0 0 5px}.rgn-hero p{margin:0;color:#dbeafe}.rgn-badge{padding:8px 12px;border-radius:999px;background:rgba(255,255,255,.13);font-size:12px;font-weight:900;white-space:nowrap}
      .rgn-grid{display:grid;grid-template-columns:1fr 1fr;gap:14px}.rgn-card{background:#fff;border:1px solid #e5e7eb;border-radius:18px;padding:16px;box-shadow:0 8px 24px rgba(15,23,42,.05)}.rgn-card h3{margin:0 0 12px}.rgn-field{display:flex;flex-direction:column;gap:6px;margin-bottom:10px}.rgn-field span{font-size:12px;font-weight:800;color:#475569}.rgn-field input,.rgn-field select{width:100%;box-sizing:border-box;border:1px solid #cbd5e1;border-radius:12px;padding:11px 12px;font-family:inherit;background:#fff}
      .rgn-customer-picker{position:relative}.rgn-customer-search{height:52px!important;font-size:16px!important;padding-inline-start:44px!important;background:#fff!important}.rgn-search-icon{position:absolute;left:14px;top:38px;color:#64748b;font-size:18px;pointer-events:none}.rgn-customer-results{display:none;position:absolute;z-index:100;left:0;right:0;top:78px;background:#fff;border:1px solid #cbd5e1;border-radius:14px;box-shadow:0 18px 42px rgba(15,23,42,.16);max-height:300px;overflow:auto;padding:6px}.rgn-customer-results.show{display:block}.rgn-customer-option{width:100%;border:0;background:#fff;border-radius:10px;padding:11px 12px;text-align:right;font:inherit;cursor:pointer}.rgn-customer-option:hover,.rgn-customer-option:active{background:#eff6ff}.rgn-customer-option b{display:block;color:#0f172a;font-size:14px}.rgn-customer-option small{display:block;color:#64748b;margin-top:3px}.rgn-customer-selected{margin-top:7px;padding:9px 11px;border-radius:11px;background:#ecfdf5;color:#166534;font-size:12px;font-weight:800;display:none}.rgn-customer-selected.show{display:block}
      .rgn-items{display:grid;gap:10px}.rgn-item{border:1px solid #e2e8f0;background:#f8fafc;border-radius:15px;padding:12px}.rgn-item-grid{display:grid;grid-template-columns:1.2fr 1fr 1fr .8fr .8fr 1fr auto;gap:8px;align-items:end}.rgn-item-grid .rgn-field{margin:0}.rgn-remove{height:42px;border:0;border-radius:11px;background:#fee2e2;color:#b91c1c;font-weight:900;padding:0 12px}.rgn-line-total{margin-top:8px;font-size:12px;color:#64748b}.rgn-price-note{margin-top:5px;color:#2563eb;font-size:11px;font-weight:800}
      .rgn-summary{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:9px;margin-top:14px}.rgn-kpi{padding:12px;border-radius:15px;background:#f8fafc;border:1px solid #e2e8f0;min-width:0}.rgn-kpi span{display:block;font-size:11px;color:#64748b;font-weight:800;line-height:1.5}.rgn-kpi b{display:block;font-size:17px;margin-top:4px;white-space:nowrap}.rgn-kpi.vat{background:#fff7ed;border-color:#fed7aa}.rgn-kpi.total{background:#eef2ff;border-color:#c7d2fe}.rgn-kpi.remaining{background:#eff6ff;border-color:#bfdbfe}.rgn-kpi.remaining b{color:#1d4ed8}.rgn-kpi input{width:100%;box-sizing:border-box;margin-top:7px;border:1px solid #cbd5e1;border-radius:10px;padding:8px;font-family:inherit}
      .rgn-actions{display:flex;flex-wrap:wrap;gap:9px;margin-top:14px}.rgn-actions button{border:0;border-radius:12px;padding:11px 15px;font-family:inherit;font-weight:900;cursor:pointer}.rgn-primary{background:#2563eb;color:#fff}.rgn-secondary{background:#e2e8f0;color:#0f172a}.rgn-whatsapp{background:#16a34a;color:#fff}.rgn-list{display:grid;gap:10px}.rgn-row{display:grid;grid-template-columns:1.4fr .8fr .8fr auto;gap:10px;align-items:center;border:1px solid #e2e8f0;border-radius:14px;padding:12px}.rgn-row small{color:#64748b}.rgn-empty{padding:24px;text-align:center;color:#64748b;border:1px dashed #cbd5e1;border-radius:14px}
      .rgn-print{direction:rtl;font-family:Cairo,Arial,sans-serif;color:#0f172a;background:#fff;padding:26px;width:760px;box-sizing:border-box}.rgn-print-head{display:flex;justify-content:space-between;border-bottom:3px solid #1d4ed8;padding-bottom:14px;margin-bottom:18px}.rgn-print-title h1{font-size:23px;margin:0}.rgn-print-title p{margin:4px 0 0;color:#64748b}.rgn-print-meta{text-align:left;font-size:12px}.rgn-print table{width:100%;border-collapse:collapse;margin:18px 0}.rgn-print th,.rgn-print td{border:1px solid #cbd5e1;padding:9px;text-align:center;font-size:12px}.rgn-print th{background:#f1f5f9}.rgn-print-total{margin-right:auto;width:360px}.rgn-print-total div{display:flex;justify-content:space-between;padding:8px 0;border-bottom:1px solid #e2e8f0}.rgn-print-total .due{font-size:17px;font-weight:900;color:#1d4ed8}.rgn-bank{margin-top:18px;padding:14px;border-radius:12px;background:#f8fafc;border:1px solid #e2e8f0;font-size:12px}.rgn-note{margin-top:18px;font-size:11px;color:#64748b}
      @media(max-width:1100px){.rgn-summary{grid-template-columns:repeat(3,1fr)}}
      @media(max-width:920px){.rgn-grid{grid-template-columns:1fr}.rgn-item-grid{grid-template-columns:1fr 1fr}.rgn-summary{grid-template-columns:1fr 1fr}.rgn-row{grid-template-columns:1fr 1fr}.rgn-hero{align-items:flex-start;flex-direction:column}.rgn-actions button{flex:1;min-width:140px}.rgn-customer-results{position:fixed;left:14px;right:14px;top:24%;max-height:52vh;border-radius:18px;padding:8px}.rgn-customer-option{padding:14px 12px}.rgn-customer-option b{font-size:16px}}
      @media(max-width:520px){.rgn-summary{grid-template-columns:1fr}.rgn-item-grid{grid-template-columns:1fr}.rgn-remove{width:100%}}
    `;document.head.appendChild(s);
  }

  function customerSearchText(c){return norm([c.name,c.phone,c.city,c.district,c.location,c.account_code,c.customer_code].filter(Boolean).join(' '))}
  function filteredCustomers(q=''){const all=customers(),query=norm(q);if(!query)return all.slice(0,30);return all.filter(c=>customerSearchText(c).includes(query)).slice(0,40)}
  function customerLabel(c){return [c.phone,c.account_code?`كود ${c.account_code}`:'',c.city,c.district].filter(Boolean).join(' · ')}
  function renderCustomerResults(q=''){
    const box=document.getElementById('rgnCustomerResults');if(!box)return;const rows=filteredCustomers(q);
    box.innerHTML=rows.length?rows.map(c=>`<button type="button" class="rgn-customer-option" onclick="JMSReadyGoods.selectCustomer('${esc(c.id)}')"><b>${esc(c.name||'بدون اسم')}</b><small>${esc(customerLabel(c)||'بدون بيانات إضافية')}</small></button>`).join(''):"<div class=\"rgn-empty\" style=\"padding:16px\" data-i18n=\"ui_4f71a2cad8ad\">لا يوجد عميل مطابق للبحث</div>";box.classList.add('show');
  }
  function searchCustomers(value){selectedCustomerId='';const hidden=document.getElementById('rgnCustomer');if(hidden)hidden.value='';document.getElementById('rgnCustomerSelected')?.classList.remove('show');renderCustomerResults(value)}
  function selectCustomer(id){const c=customers().find(x=>String(x.id)===String(id));if(!c)return;selectedCustomerId=String(c.id);const hidden=document.getElementById('rgnCustomer');if(hidden)hidden.value=selectedCustomerId;const input=document.getElementById('rgnCustomerSearch');if(input)input.value=c.name||'';document.getElementById('rgnCustomerResults')?.classList.remove('show');const badge=document.getElementById('rgnCustomerSelected');if(badge){badge.textContent=`تم اختيار: ${c.name}${c.phone?' — '+c.phone:''}`;badge.classList.add('show')}}

  function newItem(type='أكياس بلاستيك'){return {id:(crypto.randomUUID?crypto.randomUUID():String(Date.now()+Math.random())),type,description:'',size:'',qty:1,unit:type==='كليشة'?'قطعة':'كجم',unit_price:0}}
  function itemSubtotal(it){return round2(num(it.qty)*num(it.unit_price))}
  function subtotal(){return round2(draftItems.reduce((s,it)=>s+itemSubtotal(it),0))}
  function financials(){const sub=subtotal(),vat=round2(sub*VAT_RATE),total=round2(sub+vat),paid=num(document.getElementById('rgnPaid')?.value),remaining=round2(Math.max(0,total-paid));return {subtotal:sub,vat_rate:VAT_RATE,vat_amount:vat,total,paid,remaining}}

  function pageHtml(){return `
    <div class="rgn-hero"><div><h2 data-i18n="ui_28a7ad5452ed">إشعار بضاعة جاهزة</h2><p data-i18n="ui_14f6eff59c12">المندوب يدخل السعر قبل الضريبة، والنظام يحتسب ضريبة القيمة المضافة تلقائيًا</p></div><div class="rgn-badge" data-i18n="ui_827eeddd022e">VAT 15% تلقائي</div></div>
    <div class="rgn-grid"><div class="rgn-card"><h3 data-i18n="ui_a3a59d7bdeb6">إنشاء إشعار جديد</h3>
      <div class="rgn-field rgn-customer-picker"><span data-i18n="ui_a042411e90be">العميل</span><input id="rgnCustomerSearch" class="rgn-customer-search" autocomplete="off" placeholder="ابحث باسم العميل أو رقم الجوال أو كود الحساب" oninput="JMSReadyGoods.searchCustomers(this.value)" onfocus="JMSReadyGoods.searchCustomers(this.value)" data-i18n-placeholder="ui_208609ede2d5"><span class="rgn-search-icon">⌕</span><input id="rgnCustomer" type="hidden" value=""><div id="rgnCustomerResults" class="rgn-customer-results"></div><div id="rgnCustomerSelected" class="rgn-customer-selected"></div></div>
      <div class="rgn-items" id="rgnItems"></div><button type="button" class="rgn-secondary" onclick="JMSReadyGoods.addItem()" data-i18n="ui_743f1e98cd87">+ إضافة صنف</button>
      <div class="rgn-summary"><div class="rgn-kpi"><span data-i18n="ui_76165bc3874a">الإجمالي قبل الضريبة</span><b id="rgnSubtotal" data-no-i18n>0.00 ريال</b></div><div class="rgn-kpi vat"><span data-i18n="ui_834b90058142">ضريبة القيمة المضافة 15%</span><b id="rgnVat" data-no-i18n>0.00 ريال</b></div><div class="rgn-kpi total"><span data-i18n="ui_6f5bd3a8e930">الإجمالي شامل الضريبة</span><b id="rgnTotal" data-no-i18n>0.00 ريال</b></div><div class="rgn-kpi"><span data-i18n="ui_db48b5760387">المدفوع سابقًا</span><input id="rgnPaid" type="number" min="0" step="0.01" value="0" oninput="JMSReadyGoods.recalc()"></div><div class="rgn-kpi remaining"><span data-i18n="ui_a707de32d885">المبلغ المتبقي</span><b id="rgnRemaining" data-no-i18n>0.00 ريال</b></div></div>
      <div class="rgn-actions"><button class="rgn-primary" onclick="JMSReadyGoods.save()" data-i18n="ui_a9ffb9a55fc7">حفظ الإشعار</button><button class="rgn-secondary" onclick="JMSReadyGoods.reset()" data-i18n="ui_7d99c412ba64">تفريغ</button></div>
    </div><div class="rgn-card"><h3 data-i18n="ui_4734d9cdfce0">الإشعارات السابقة</h3><div id="rgnList" class="rgn-list"></div></div></div>`}

  function ensure(){css();const main=document.querySelector('.main'),nav=document.querySelector('.sidebar nav');if(main&&!document.getElementById(PAGE_ID)){const sec=document.createElement('section');sec.id=PAGE_ID;sec.className='page';sec.innerHTML=pageHtml();main.appendChild(sec)}if(nav&&!document.getElementById(NAV_ID)){const b=document.createElement('button');b.id=NAV_ID;b.type='button';(window.JMSI18n?.setText || ((el,text)=>el.textContent=text))(b,"إشعار بضاعة جاهزة");b.style.display=isRep()?'block':'none';const q=nav.querySelector('[data-page="quotes"]');if(q)q.insertAdjacentElement('afterend',b);else nav.appendChild(b);b.addEventListener('click',openPage)}const b=document.getElementById(NAV_ID);if(b)b.style.display=isRep()?'block':'none';if(document.getElementById(PAGE_ID)&&!draftItems.length){draftItems=[newItem()];renderItems();renderList();recalc()}}
  function openPage(){document.querySelectorAll('.nav,.page').forEach(x=>x.classList.remove('active'));document.getElementById(NAV_ID)?.classList.add('active');document.getElementById(PAGE_ID)?.classList.add('active');renderList();renderItems();recalc();const input=document.getElementById('rgnCustomerSearch');if(input&&!selectedCustomerId)input.value='';document.getElementById('rgnCustomerResults')?.classList.remove('show');const main=document.querySelector('.main');if(main)main.scrollTop=0;window.scrollTo(0,0)}

  function renderItems(){const root=document.getElementById('rgnItems');if(!root)return;root.innerHTML=draftItems.map(it=>`<div class="rgn-item" data-rgn-item="${esc(it.id)}"><div class="rgn-item-grid">
    <div class="rgn-field"><span data-i18n="ui_5b12a452b19e">الصنف</span><select onchange="JMSReadyGoods.patch('${it.id}','type',this.value)"><option ${it.type==='أكياس بلاستيك'?'selected':''}>أكياس بلاستيك</option><option ${it.type==='رول بلاستيك'?'selected':''}>رول بلاستيك</option><option ${it.type==='كليشة'?'selected':''}>كليشة</option><option ${it.type==='أخرى'?'selected':''}>أخرى</option></select></div>
    <div class="rgn-field"><span data-i18n="ui_95023fc76e1b">الوصف</span><input value="${esc(it.description)}" placeholder="مثال: كيس تي شيرت" data-rgn-field="description"></div>
    <div class="rgn-field"><span data-i18n="ui_d32ec91fdd57">المقاس</span><input value="${esc(it.size)}" placeholder="مثال: 32 × 40 سم" data-rgn-field="size"></div>
    <div class="rgn-field"><span data-i18n="ui_935e21853946">الكمية</span><input type="number" min="0" step="0.01" value="${it.qty}" data-rgn-field="qty"></div>
    <div class="rgn-field"><span data-i18n="ui_9a08d7d4bf73">الوحدة</span><select onchange="JMSReadyGoods.patch('${it.id}','unit',this.value)">${['كجم','حبة','رول','قطعة'].map(u=>`<option ${it.unit===u?'selected':''}>${u}</option>`).join('')}</select></div>
    <div class="rgn-field"><span data-i18n="ui_6be680c1f5d5">سعر الوحدة قبل الضريبة</span><input type="number" min="0" step="0.01" value="${it.unit_price}" inputmode="decimal" data-rgn-field="unit_price"><small class="rgn-price-note" data-i18n="ui_1dddc3d710ca">النظام يضيف 15% تلقائيًا</small></div>
    <button class="rgn-remove" type="button" onclick="JMSReadyGoods.removeItem('${it.id}')">حذف</button></div><div class="rgn-line-total"><span data-i18n="ui_36068cc80114">إجمالي الصنف قبل الضريبة: </span><b data-rgn-line="${it.id}">${fmt(itemSubtotal(it))} ريال</b></div></div>`).join('')}

  function readDraftInputs(){
    const root=document.getElementById('rgnItems');
    if(!root)return;
    root.querySelectorAll('[data-rgn-item]').forEach(card=>{
      const item=draftItems.find(x=>String(x.id)===card.dataset.rgnItem);
      if(!item)return;
      card.querySelectorAll('[data-rgn-field]').forEach(input=>{
        const key=input.dataset.rgnField;
        if(['description','size','qty','unit_price','packaging_label'].includes(key))
          item[key]=['qty','unit_price'].includes(key)?num(input.value):input.value;
      });
    });
  }
  function recalc(){readDraftInputs();const f=financials();const ids={rgnSubtotal:f.subtotal,rgnVat:f.vat_amount,rgnTotal:f.total,rgnRemaining:f.remaining};Object.entries(ids).forEach(([id,val])=>{const el=document.getElementById(id);if(el)el.textContent=fmt(val)+' ريال'});draftItems.forEach(it=>{const el=document.querySelector(`[data-rgn-line="${CSS.escape(String(it.id))}"]`);if(el)el.textContent=fmt(itemSubtotal(it))+' ريال'});return f}
  function patch(itemId,key,value){readDraftInputs();const it=draftItems.find(x=>String(x.id)===String(itemId));if(!it)return;it[key]=['qty','unit_price'].includes(key)?num(value):value;if(key==='type'&&value==='كليشة'&&it.unit==='كجم'){it.unit='قطعة';renderItems()}else if(key==='type'||key==='unit'){renderItems()}recalc()}
  function addItem(type){readDraftInputs();draftItems.push(newItem(type||'أكياس بلاستيك'));renderItems();recalc()}
  function removeItem(itemId){readDraftInputs();if(draftItems.length===1)return alert('يجب وجود صنف واحد على الأقل');draftItems=draftItems.filter(x=>String(x.id)!==String(itemId));renderItems();recalc()}
  function reset(){draftItems=[newItem()];selectedCustomerId='';const h=document.getElementById('rgnCustomer');if(h)h.value='';const s=document.getElementById('rgnCustomerSearch');if(s)s.value='';document.getElementById('rgnCustomerSelected')?.classList.remove('show');const p=document.getElementById('rgnPaid');if(p)p.value='0';renderItems();recalc()}

  function saveNotice(){const customerId=selectedCustomerId||document.getElementById('rgnCustomer')?.value,customer=customers().find(c=>String(c.id)===String(customerId)),f=recalc();if(!customer)return alert('ابحث عن العميل واختره أولًا');if(!draftItems.length||draftItems.some(x=>!x.type||num(x.qty)<=0))return alert('راجع الأصناف والكميات');if(f.paid>f.total)return alert('المبلغ المدفوع لا يمكن أن يكون أكبر من الإجمالي شامل الضريبة');const n={id:(crypto.randomUUID?crypto.randomUUID():String(Date.now())),number:makeNo(),created_at:new Date().toISOString(),date:gregorianDate.format(new Date()),customer_id:customer.id,customer_name:customer.name,customer_phone:customer.phone||'',rep_id:window.currentUser?.id,rep_name:window.currentUser?.name||'',items:draftItems.map(x=>({...x,line_subtotal:itemSubtotal(x),line_total:itemSubtotal(x)})),subtotal:f.subtotal,vat_rate:f.vat_rate,vat_amount:f.vat_amount,total:f.total,paid:f.paid,remaining:f.remaining,status:'draft',pricing_mode:'net_plus_vat'};notices().push(n);save();renderList();reset();alert('تم حفظ إشعار '+n.number);return n}
  function renderList(){const root=document.getElementById('rgnList');if(!root)return;const list=mine();if(!list.length){root.innerHTML="<div class=\"rgn-empty\" data-i18n=\"ui_c95bb059808d\">لا توجد إشعارات حتى الآن</div>";return}root.innerHTML=list.slice(0,30).map(n=>`<div class="rgn-row"><div><b>${esc(n.customer_name)}</b><br><small>${esc(n.number)} • ${esc(noticeDate(n))}</small></div><div><small data-i18n="ui_6f5bd3a8e930">الإجمالي شامل الضريبة</small><br><b>${fmt(n.total)} ريال</b></div><div><small data-i18n="ui_b2127e3a35be">المتبقي</small><br><b>${fmt(n.remaining)} ريال</b></div><div class="rgn-actions" style="margin:0"><button class="rgn-secondary" onclick="JMSReadyGoods.exportPdf('${n.id}')">PDF</button><button class="rgn-whatsapp" onclick="JMSReadyGoods.share('${n.id}')">واتساب</button></div></div>`).join('')}
  function getNotice(id){return notices().find(x=>String(x.id)===String(id))}
  function noticeFin(n){if(n.pricing_mode==='net_plus_vat'||n.subtotal!==undefined){const sub=num(n.subtotal),vat=n.vat_amount!==undefined?num(n.vat_amount):round2(sub*VAT_RATE),total=n.total!==undefined?num(n.total):round2(sub+vat);return {subtotal:sub,vat_amount:vat,total}}return {subtotal:num(n.total),vat_amount:0,total:num(n.total)}}
  function printHtml(n){const b=bank(),bankReady=b.bank_name||b.iban||b.account_name,f=noticeFin(n);return `<div class="rgn-print" id="rgnPrint"><div class="rgn-print-head"><div class="rgn-print-title"><h1 data-i18n="ui_6370a7c01bec">إشعار قيمة البضاعة الجاهزة</h1><p data-i18n="ui_c981dbff26a3">شركة جدة النموذجية للصناعة</p></div><div class="rgn-print-meta"><b>${esc(n.number)}</b><br>${esc(noticeDate(n))}<br>المندوب: ${esc(n.rep_name)}</div></div><div><b data-i18n="ui_a9fd8b729e26">العميل:</b> ${esc(n.customer_name)}${n.customer_phone?` &nbsp; | &nbsp; <b data-i18n="ui_9b9aa4d7bcbf">الجوال:</b> ${esc(n.customer_phone)}`:''}</div><table><thead><tr><th>#</th><th data-i18n="ui_5b12a452b19e">الصنف</th><th data-i18n="ui_95023fc76e1b">الوصف</th><th data-i18n="ui_d32ec91fdd57">المقاس</th><th data-i18n="ui_935e21853946">الكمية</th><th data-i18n="ui_9a08d7d4bf73">الوحدة</th><th data-i18n="ui_6be680c1f5d5">سعر الوحدة قبل الضريبة</th><th data-i18n="ui_76165bc3874a">الإجمالي قبل الضريبة</th></tr></thead><tbody>${(n.items||[]).map((it,i)=>`<tr><td>${i+1}</td><td>${esc(it.type)}</td><td>${esc(it.description||'-')}</td><td>${esc(it.size||'-')}</td><td>${fmt(it.qty)}</td><td>${esc(it.unit)}</td><td>${fmt(it.unit_price)}</td><td>${fmt(it.line_subtotal??it.line_total)}</td></tr>`).join('')}</tbody></table><div class="rgn-print-total"><div><span data-i18n="ui_76165bc3874a">الإجمالي قبل الضريبة</span><b>${fmt(f.subtotal)} ريال</b></div><div><span>ضريبة القيمة المضافة ${Math.round((n.vat_rate??VAT_RATE)*100)}%</span><b>${fmt(f.vat_amount)} ريال</b></div><div><span data-i18n="ui_6f5bd3a8e930">الإجمالي شامل الضريبة</span><b>${fmt(f.total)} ريال</b></div><div><span data-i18n="ui_db48b5760387">المدفوع سابقًا</span><b>${fmt(n.paid)} ريال</b></div><div class="due"><span data-i18n="ui_a707de32d885">المبلغ المتبقي</span><b>${fmt(n.remaining)} ريال</b></div></div><div class="rgn-bank"><b data-i18n="ui_23bbdab97478">بيانات التحويل البنكي</b><br>${bankReady?`${b.bank_name?`البنك: ${esc(b.bank_name)}<br>`:''}${b.account_name?`اسم الحساب: ${esc(b.account_name)}<br>`:''}${b.iban?`IBAN: ${esc(b.iban)}<br>`:''}${b.account_number?`رقم الحساب: ${esc(b.account_number)}`:''}`:'بيانات الحساب البنكي غير مضافة.'}</div><div class="rgn-note" data-i18n="ui_e312db1a13e1">يرجى تحويل المبلغ المتبقي وإرسال إشعار التحويل لتنسيق استلام البضاعة. هذا المستند إشعار بضاعة جاهزة وليس فاتورة ضريبية.</div></div>`}
  async function pdfBlob(n){if(typeof html2pdf!=='function')throw new Error('PDF engine unavailable');const wrap=document.createElement('div');wrap.style.position='fixed';wrap.style.left='-10000px';wrap.style.top='0';wrap.innerHTML=printHtml(n);document.body.appendChild(wrap);try{return await html2pdf().set({margin:0.2,filename:`${n.number}.pdf`,image:{type:'jpeg',quality:.98},html2canvas:{scale:2,useCORS:true},jsPDF:{unit:'in',format:'a4',orientation:'portrait'}}).from(wrap.firstElementChild).outputPdf('blob')}finally{wrap.remove()}}
  async function exportPdf(id){const n=getNotice(id);if(!n)return;const blob=await pdfBlob(n),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=`${n.number}-${n.customer_name}.pdf`;a.click();setTimeout(()=>URL.revokeObjectURL(url),3000)}
  async function shareNotice(id){const n=getNotice(id);if(!n)return;const f=noticeFin(n),text=`عميلنا العزيز ${n.customer_name}\nنفيدكم بأن البضاعة الخاصة بكم جاهزة.\nالقيمة قبل الضريبة: ${fmt(f.subtotal)} ريال\nضريبة القيمة المضافة: ${fmt(f.vat_amount)} ريال\nالإجمالي شامل الضريبة: ${fmt(f.total)} ريال\nالمدفوع: ${fmt(n.paid)} ريال\nالمتبقي: ${fmt(n.remaining)} ريال\nرقم الإشعار: ${n.number}`;try{const blob=await pdfBlob(n),file=new File([blob],`${n.number}.pdf`,{type:'application/pdf'});if(navigator.canShare?.({files:[file]})&&navigator.share){await navigator.share({title:'إشعار بضاعة جاهزة',text,files:[file]});return}}catch(e){console.warn(e)}const phone=String(n.customer_phone||'').replace(/\D/g,'').replace(/^0/,'966');window.open(`https://wa.me/${phone}?text=${encodeURIComponent(text)}`,'_blank')}

  window.JMSReadyGoods={ensure,open:openPage,addItem,removeItem,patch,recalc,reset,save:saveNotice,exportPdf,share:shareNotice,renderList,searchCustomers,selectCustomer,VAT_RATE};
  document.addEventListener('input',e=>{
    if(e.target?.closest?.('#rgnItems [data-rgn-field]'))recalc();
  });
  document.addEventListener('change',e=>{
    if(e.target?.closest?.('#rgnItems [data-rgn-field]'))recalc();
  });
  function boot(){ensure();setTimeout(ensure,800);setTimeout(ensure,2500)}
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot);else boot();
  document.addEventListener('click',e=>{if(!e.target.closest?.('.rgn-customer-picker'))document.getElementById('rgnCustomerResults')?.classList.remove('show');setTimeout(()=>{const b=document.getElementById(NAV_ID);if(b)b.style.display=isRep()?'block':'none'},60)},true);
})();
