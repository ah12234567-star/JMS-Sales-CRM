/* Professional mobile customer workspace for sales representatives. */
(function () {
  'use strict';

  const STYLE_ID = 'jmsRepMobileProStyle';
  let observer = null;
  let cleaning = false;

  function isRep() { return window.currentUser?.role === 'rep'; }
  function esc(value) {
    return String(value ?? '').replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[char]);
  }

  function injectStyle() {
    if (document.getElementById(STYLE_ID)) return;
    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = `
      body.jms-rep-pro #customers .page-head{background:linear-gradient(135deg,#0f172a 0%,#172554 58%,#1d4ed8 100%);color:#fff;border:0;border-radius:24px;padding:18px;margin:0 0 14px;box-shadow:0 16px 34px rgba(15,23,42,.18)}
      body.jms-rep-pro #customers .page-head h2{color:#fff;font-size:24px;margin:0 0 4px}
      body.jms-rep-pro #customers .page-head p{color:#bfdbfe;font-size:13px}
      body.jms-rep-pro #customers .page-head>button{background:#fff!important;color:#172554!important;border-radius:14px!important;padding:10px 14px!important}
      .rep-pro-summary{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin:0 0 12px}
      .rep-pro-summary>div{background:#fff;border:1px solid #e2e8f0;border-radius:17px;padding:11px;text-align:center;box-shadow:0 8px 20px rgba(15,23,42,.05)}
      .rep-pro-summary b{display:block;font-size:21px;color:#0f172a}.rep-pro-summary span{font-size:11px;color:#64748b}
      body.jms-rep-pro #customerSearch{height:50px;border-radius:16px;background:#fff;border:1px solid #dbe3ef;padding:0 16px;margin-bottom:12px;font-size:15px;box-shadow:0 7px 18px rgba(15,23,42,.04)}
      body.jms-rep-pro #customersGrid{display:grid;grid-template-columns:repeat(auto-fit,minmax(330px,1fr));gap:12px}
      body.jms-rep-pro #customersGrid>.customer-card:not(.rep-pro-card),body.jms-rep-pro #customersGrid>.route-item,body.jms-rep-pro #customersGrid>.customer-status-strip{display:none!important}
      .rep-pro-card{position:relative!important;overflow:hidden!important;background:#fff!important;border:1px solid #e2e8f0!important;border-radius:22px!important;padding:16px!important;margin:0!important;box-shadow:0 10px 28px rgba(15,23,42,.07)!important}
      .rep-pro-card:before{content:'';position:absolute;inset:0 0 auto;height:4px;background:linear-gradient(90deg,#2563eb,#7c3aed)}
      .rep-pro-head{display:flex;justify-content:space-between;align-items:flex-start;gap:12px;padding-top:3px}
      .rep-pro-title{min-width:0}.rep-pro-title h3{margin:0 0 7px;font-size:18px;line-height:1.45;color:#0f172a;overflow-wrap:anywhere}
      .rep-pro-title p{margin:0;color:#64748b;font-size:12px;line-height:1.7}
      .rep-pro-status{flex:0 0 auto;display:flex;align-items:center;gap:6px;border-radius:999px;padding:7px 9px;background:#fff7ed;color:#9a3412;font-size:11px;font-weight:900}
      .rep-pro-status.ok{background:#ecfdf5;color:#166534}.rep-pro-status:before{content:'';width:7px;height:7px;border-radius:50%;background:currentColor}
      .rep-pro-metrics{display:grid;grid-template-columns:repeat(3,1fr);gap:7px;margin:13px 0}
      .rep-pro-metric{background:#f8fafc;border:1px solid #e8edf4;border-radius:14px;padding:9px 6px;text-align:center;min-width:0}
      .rep-pro-metric b{display:block;color:#0f172a;font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.rep-pro-metric span{display:block;color:#94a3b8;font-size:10px;margin-top:3px}
      .rep-pro-primary{display:grid;grid-template-columns:1fr 1fr;gap:8px}
      .rep-pro-primary button,.rep-pro-more summary,.rep-pro-more-grid button{min-height:44px;border:0;border-radius:13px;padding:10px;font:inherit;font-size:13px;font-weight:900;cursor:pointer}
      .rep-pro-primary .jms-go-customer{grid-column:1/-1;background:#eff6ff;color:#1d4ed8;border:1px solid #bfdbfe}
      .rep-pro-primary .jms-go-customer.active{background:#dbeafe;color:#1e40af;border-color:#60a5fa}
      .rep-pro-primary .visit{background:#0f172a;color:#fff}.rep-pro-primary .order{background:#166534;color:#fff}.rep-pro-primary .meeting{background:#2563eb;color:#fff}.rep-pro-primary .profile{background:#ede9fe;color:#5b21b6}
      .rep-pro-more{margin-top:8px}.rep-pro-more summary{list-style:none;display:flex;align-items:center;justify-content:center;gap:8px;background:#f1f5f9;color:#334155}.rep-pro-more summary::-webkit-details-marker{display:none}.rep-pro-more summary:after{content:'⌄';font-size:16px}.rep-pro-more[open] summary:after{transform:rotate(180deg)}
      .rep-pro-more-grid{display:grid;grid-template-columns:1fr 1fr;gap:7px;padding-top:8px}.rep-pro-more-grid button{background:#fff;border:1px solid #dbe3ef;color:#334155}.rep-pro-more-grid button.danger{color:#b45309;background:#fff7ed;border-color:#fed7aa}
      .rep-pro-empty{grid-column:1/-1;background:#fff;border:1px dashed #cbd5e1;border-radius:20px;padding:30px;text-align:center;color:#64748b}
      @media(max-width:600px){
        body.jms-rep-pro .main{padding:calc(env(safe-area-inset-top,0px) + 88px) 12px calc(env(safe-area-inset-bottom,0px) + 126px)!important;overflow-x:hidden!important}
        body.jms-rep-pro #customers{padding-bottom:18px!important}
        body.jms-rep-pro #customers .page-head{border-radius:20px;padding:15px;align-items:center!important;flex-direction:row!important}
        body.jms-rep-pro #customers .page-head h2{font-size:21px}.rep-pro-summary b{font-size:19px}
        body.jms-rep-pro #customersGrid{grid-template-columns:1fr;gap:16px;padding-bottom:18px}
        .rep-pro-card{border-radius:19px!important;padding:14px!important;scroll-margin-bottom:140px}
        .rep-pro-card:has(.rep-pro-more[open]){margin-bottom:8px!important}
        .rep-pro-more[open]{padding-bottom:4px}
        .rep-pro-title h3{font-size:17px}.rep-pro-primary button,.rep-pro-more summary,.rep-pro-more-grid button{min-height:46px;font-size:13px}
      }
      @media(max-width:370px){.rep-pro-summary{grid-template-columns:1fr 1fr}.rep-pro-summary>div:last-child{grid-column:1/-1}.rep-pro-more-grid{grid-template-columns:1fr}}
    `;
    document.head.appendChild(style);
  }

  function customerList() {
    const source = typeof allowedCustomers === 'function' ? allowedCustomers() : (db.customers || []);
    const query = String(document.getElementById('customerSearch')?.value || '').trim().toLowerCase();
    const filter=document.getElementById("purchaseTier")?.value;
    return source.filter(c=>!filter||String(JMSFollow.tier(JMSFollow.age(c.last_invoice_date)))===filter).filter(c => !query || [c.name,c.phone,c.city,c.district,c.location,c.account_code].join(' ').toLowerCase().includes(query));
  }

  function visitInfo(customer) {
    const date = typeof lastVisit === 'function' ? lastVisit(customer.id) : '';
    if(customer.sahli_imported_at)return {...JMSFollow.status(customer),date:[date,customer.last_invoice_date].filter(Boolean).sort().pop()||'—'};
    const days = typeof daysFrom === 'function' ? daysFrom(date) : 999;
    if (!date) return { date:'لم تتم', label:'يحتاج زيارة', late:true };
    if (days >= 30) return { date, label:`متأخر ${days} يوم`, late:true };
    return { date, label:'متابع', late:false };
  }

  function renderSummary(list) {
    const search = document.getElementById('customerSearch');
    if (!search) return;
    let summary = document.getElementById('repProSummary');
    if (!summary) {
      summary = document.createElement('div');
      summary.id = 'repProSummary';
      summary.className = 'rep-pro-summary';
      search.insertAdjacentElement('beforebegin', summary);
    }
    const all = typeof allowedCustomers === 'function' ? allowedCustomers() : list;
    const late = all.filter(c => visitInfo(c).late).length;
    const todayText = new Date().toLocaleDateString('ar-SA',{weekday:'long'});
    summary.innerHTML = `<div><b>${all.length}</b><span data-i18n="ui_51109adcef3f">عملائي</span></div><div><b>${late}</b><span data-i18n="ui_fa1c85afb4a6">يحتاجون متابعة</span></div><div><b>${esc(todayText)}</b><span data-i18n="ui_3f2e5630902e">خطة اليوم</span></div>`;
  }

  function card(customer) {
    const info = visitInfo(customer);
    const debt = Number(customer.debt_balance || 0);
    const phone = String(customer.phone || '').trim();
    const place = [customer.city || 'جدة', customer.district || customer.location].filter(Boolean).join(' · ');
    const code = customer.account_code ? ` · كود ${esc(customer.account_code)}` : '';
    const safeId = esc(customer.id), safeName = esc(customer.name);
    return `<article class="customer-card rep-pro-card" data-customer-id="${safeId}">
      <div class="rep-pro-head"><div class="rep-pro-title"><h3>${safeName}</h3><p>${esc(place || 'جدة')}${code}${phone ? ` · ${esc(phone)}` : ''}</p></div><span class="rep-pro-status ${info.late?'':'ok'}">${esc(info.label)}</span></div>
      <div class="rep-pro-metrics">
        ${JMSFollow.details(customer)}
        <div class="rep-pro-metric"><b>${esc(info.date)}</b><span>${customer.sahli_imported_at?JMSFollow.t('آخر متابعة','Last contact'):JMSFollow.t('آخر زيارة','Last visit')}</span></div>
        <div class="rep-pro-metric"><b>${esc(customer.next_date || 'غير محدد')}</b><span data-i18n="ui_7b0ae93ece0a">الموعد القادم</span></div>
        <div class="rep-pro-metric"><b>${debt ? esc(typeof money==='function' ? money(debt) : debt) : 'لا يوجد'}</b><span data-i18n="ui_8ef13d3ef3ca">المديونية</span></div>
      </div>
      <div class="rep-pro-primary">
        <button class="jms-go-customer" type="button" onclick="window.jmsRepGoToCustomer&&window.jmsRepGoToCustomer('${safeId}',this.closest('.rep-pro-card').querySelector('h3').textContent.trim())">🚗 متجه للعميل</button>
        <button class="visit" type="button" onclick="quickVisit('${safeId}')">تسجيل زيارة</button>
        <button class="order" type="button" onclick="openQuoteForm('${safeId}')">طلب جديد</button>
        <button class="meeting" type="button" onclick="appointment('${safeId}')">تحديد موعد</button>
        <button class="profile" type="button" onclick="jmsOpenCustomer360Growth('${safeId}')">ملف العميل</button>
      </div>
      <details class="rep-pro-more"><summary data-i18n="ui_1999c9ae88f6">المزيد من الأدوات</summary><div class="rep-pro-more-grid">
        <button type="button" onclick="editCustomerPro('${safeId}')">تعديل البيانات</button>
        <button type="button" onclick="openCustomerNote('${safeId}')">إضافة ملاحظة</button>
        <button type="button" onclick="openCustomerMap('${safeId}')">فتح الموقع</button>
        <button class="danger" type="button" onclick="openCollection('${safeId}')">تسجيل تحصيل</button>
        ${phone ? `<button type="button" onclick="sendSatisfactionWhatsApp('${safeId}')">رسالة واتساب</button>` : ''}
        <button type="button" onclick="openQuoteForm('${safeId}')">إنشاء عرض سعر</button>
      </div></details>
    </article>`;
  }

  function removeStrayGridElements() {
    const grid = document.getElementById('customersGrid');
    if (!grid) return;
    Array.from(grid.children).forEach(child => {
      if (!child.matches('.rep-pro-card,.rep-pro-empty')) child.remove();
    });
  }

  function renderRepCustomers() {
    if (!isRep()) return;
    injectStyle();
    document.body.classList.add('jms-rep-pro');
    const grid = document.getElementById('customersGrid');
    if (!grid) return;
    const list = customerList();
    renderSummary(list);
    cleaning = true;
    grid.innerHTML = list.map(card).join('') || "<div class=\"rep-pro-empty\" data-i18n=\"ui_a660ae4b1102\">لا يوجد عملاء مطابقون للبحث</div>";
    cleaning = false;
    setTimeout(() => window.jmsRepLiveLocation?.refreshOwnState?.(), 0);
  }

  function cleanLegacyEnhancements() {
    if (!isRep() || cleaning) return;
    cleaning = true;
    removeStrayGridElements();
    document.querySelectorAll('.rep-pro-card').forEach(cardEl => {
      Array.from(cardEl.children).forEach(child => {
        if (!child.matches('.rep-pro-head,.rep-pro-metrics,.rep-pro-primary,.rep-pro-more')) child.remove();
      });
    });
    cleaning = false;
  }

  function activate() {
    if (!isRep()) return;
    injectStyle();
    window.renderCustomers = renderRepCustomers;
    const search = document.getElementById('customerSearch');
    if (search && search.dataset.repProBound !== '1') {
      search.dataset.repProBound = '1';
      search.placeholder = 'ابحث باسم العميل أو كود الحساب أو الجوال';
      search.addEventListener('input', renderRepCustomers);
    }
    if(search&&!document.getElementById('purchaseTier')){
      const select=document.createElement('select');
      select.id='purchaseTier';select.style.cssText='width:100%;margin:8px 0;padding:10px;border-radius:10px';
      select.add(new Option(JMSFollow.t('كل العملاء حسب آخر شراء','All purchase statuses'),''));
      JMSFollow.labels().forEach((label,i)=>select.add(new Option(label,String(i))));
      select.onchange=renderRepCustomers;search.after(select);
    }
    renderRepCustomers();
    const grid = document.getElementById('customersGrid');
    if (grid && !observer) {
      observer = new MutationObserver(() => {
        clearTimeout(window.__jmsRepMobileCleanTimer);
        window.__jmsRepMobileCleanTimer = setTimeout(cleanLegacyEnhancements, 40);
      });
      observer.observe(grid, { childList:true, subtree:true });
    }
  }

  let currentDay=JMSFollow.today();
  setInterval(()=>{if(currentDay!==JMSFollow.today()){currentDay=JMSFollow.today();if(isRep())renderRepCustomers()}},60000);
  document.addEventListener('DOMContentLoaded', () => setTimeout(activate, 900));
  window.addEventListener('load', () => { setTimeout(activate, 1800); setTimeout(activate, 4200); });
  document.addEventListener('click', event => { if (event.target.closest('.nav[data-page="customers"]')) setTimeout(activate, 120); });
})();
