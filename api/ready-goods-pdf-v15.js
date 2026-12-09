import fs from 'node:fs/promises';
import { createHash } from 'node:crypto';
const renderedPdfs=new Map();
import path from 'node:path';
import chromium from '@sparticuz/chromium';
import puppeteer from 'puppeteer-core';
import { authFromRequest, supabase } from './auth-utils.js';

const SETTINGS_ID='__company_settings__';
const VAT=.15;
const num=v=>Math.max(0,Number(v)||0);
const r2=v=>Math.round((num(v)+Number.EPSILON)*100)/100;
const fmt=v=>r2(v).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2});
const esc=v=>String(v??'').replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
const safeDataImage=v=>/^data:image\/(png|jpeg|jpg|webp);base64,/i.test(String(v||''))?String(v):'';

function finance(n){const sub=n.subtotal!==undefined?num(n.subtotal):num(n.total)/(1+VAT);const vat=n.vat_amount!==undefined?num(n.vat_amount):r2(sub*VAT);const total=n.total!==undefined?num(n.total):r2(sub+vat);return{sub,vat,total}}
function packFrom(o){if(!o)return'';const label=o.packaging_label||o.packaging||o.packing||o.package_label||o.packagingLabel;if(label)return String(label);const c=o.package_count??o.packages??o.cartons??o.bundles??o.packs_or_cartons??o.pack_count??o.package_qty;if(c===undefined||c===null||String(c)==='')return'';const u=o.package_unit||o.packaging_unit||o.pack_unit||(o.cartons!=null?'كرتون':o.bundles!=null?'شدة':'عبوة');return `${c} ${u}`}

async function resolvePackaging(n){
  const out=(n.items||[]).map(it=>packFrom(it));
  if(out.every(Boolean))return out;
  try{
    const cid=n.customer_id||n.customerId||'';
    if(!cid)return out.map(x=>x||'—');
    const stocks=await supabase(`jms_ready_stock?select=id,manufacturing_order_id,qty_kg,qty_pcs,attributes,updated_at&customer_id=eq.${encodeURIComponent(cid)}&order=updated_at.desc&limit=40`);
    for(let i=0;i<out.length;i++){
      if(out[i])continue;
      const it=n.items?.[i]||{};
      if(String(it.type||'').includes('كليشة')){out[i]='—';continue}
      let stock=(stocks||[])[0];
      if((stocks||[]).length>1){const target=num(it.qty);stock=[...stocks].sort((a,b)=>Math.min(Math.abs(num(a.qty_kg)-target),Math.abs(num(a.qty_pcs)-target))-Math.min(Math.abs(num(b.qty_kg)-target),Math.abs(num(b.qty_pcs)-target)))[0]}
      let p=packFrom(stock?.attributes);
      if(!p&&stock?.manufacturing_order_id){
        const ops=await supabase(`jms_mfg_operations?select=id,actual&manufacturing_order_id=eq.${encodeURIComponent(stock.manufacturing_order_id)}&work_center=eq.cutting&order=seq.desc&limit=1`);
        const op=ops?.[0];p=packFrom(op?.actual);
        if(!p&&op?.id){const moves=await supabase(`jms_mfg_movements?select=packs_or_cartons,attributes&operation_id=eq.${encodeURIComponent(op.id)}`);const labels=(moves||[]).map(m=>packFrom(m.attributes)).filter(Boolean);if(labels.length)p=labels.join(' + ');else{const total=(moves||[]).reduce((s,m)=>s+num(m.packs_or_cartons),0);if(total>0)p=`${r2(total)} عبوة`}}
      }
      out[i]=p||'—';
    }
  }catch(e){console.warn('ready goods packaging lookup:',e?.message||e)}
  return out.map(x=>x||'—');
}

async function fileData(paths,mime){for(const p of paths){try{const b=await fs.readFile(p);return `data:${mime};base64,${b.toString('base64')}`}catch(_){}}return''}
async function fontCss(){
  const base=path.join(process.cwd(),'node_modules','@fontsource','noto-sans-arabic','files');
  const regular=await fileData([path.join(base,'noto-sans-arabic-arabic-400-normal.woff2')],'font/woff2');
  const bold=await fileData([path.join(base,'noto-sans-arabic-arabic-700-normal.woff2')],'font/woff2');
  if(!regular)console.warn('Arabic PDF font not found');
  return `${regular?`@font-face{font-family:JMSArabic;src:url('${regular}') format('woff2');font-style:normal;font-weight:400;font-display:block}`:''}${bold?`@font-face{font-family:JMSArabic;src:url('${bold}') format('woff2');font-style:normal;font-weight:700;font-display:block}`:''}`;
}
async function defaultLogo(){return fileData([path.join(process.cwd(),'assets','company-logo-official.jpg')],'image/jpeg')}

const PDF_EN = {"فرق التقريب": "Rounding adjustment", "بيانات التحويل البنكي": "Bank transfer details", "اسم المستفيد": "Beneficiary", "رقم الحساب": "Account number", "الصنف": "Item", "الوصف": "Description", "المقاس": "Size", "الكمية": "Quantity", "الوحدة": "Unit", "التعبئة": "Packaging", "سعر الوحدة": "Unit price", "الإجمالي": "Total", "إشعار بضاعة جاهزة": "Ready Goods Notice", "رقم الإشعار": "Notice number", "التاريخ": "Date", "المُصدر": "Sales representative", "العميل": "Customer", "تفاصيل البضاعة الجاهزة": "Ready goods details", "الإجمالي قبل الضريبة": "Subtotal before VAT", "ضريبة القيمة المضافة 15%": "VAT 15%", "الإجمالي شامل الضريبة": "Total including VAT", "المدفوع سابقًا": "Amount received", "المبلغ المتبقي": "Balance due", "ريال سعودي": "Saudi Riyals", "يرجى تحويل المبلغ المتبقي وإرسال إشعار التحويل لتنسيق استلام البضاعة.": "Please transfer the balance due and send the transfer confirmation to arrange collection of your goods.", "هذا المستند إشعار بضاعة جاهزة صادر إلكترونيًا وليس فاتورة ضريبية.": "This electronically issued document is a ready goods notice, not a tax invoice.", "تواصل الشركة": "Company contact", "هاتف:": "Phone:", "إيميل:": "Email:", "الموقع / العنوان:": "Address:", "جدة، الصناعية الثانية": "Jeddah, Second Industrial City", "أكياس بلاستيك": "Plastic bags", "كليشة": "Printing plates", "كجم": "kg", "قطعة": "pcs"};
const pdfText=(value,english)=>english?(PDF_EN[value]||value):value;

function bankHtml(b,english=false){
  const t=value=>pdfText(value,english);
  if(!(b.bank_name||b.account_name||b.account_number||b.iban))return '';
  return `<div class="bankbar">
    <div class="bankhero"><small>${english?'Bank':'البنك'}</small><span>${esc(b.bank_name||'')}</span></div>
    <div class="bankcell beneficiary"><small>${t('اسم المستفيد')}</small><b>${esc(b.account_name||'—')}</b></div>
    <div class="bankcell"><small>${t('رقم الحساب')}</small><b dir="ltr">${esc(b.account_number||'—')}</b></div>
    <div class="bankcell iban"><small>IBAN</small><b dir="ltr">${esc(b.iban||'—')}</b></div>
  </div>`;
}

function hasData(value){
  return value!==null&&value!==undefined&&!['','-','—','–'].includes(String(value).trim());
}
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
function money(value,english=false){return `<span class="currency"><bdi class="number" dir="ltr">${Number(value)<0?'-':''}${fmt(Math.abs(Number(value)||0))}</bdi><span>${english?'SAR':'ريال'}</span></span>`}
function glyph(name){
  const paths={
    file:'M5 2h10l5 5v15H5z M14 2v6h6 M9 12h7 M9 16h7',
    date:'M3 6h18v15H3z M7 3v6 M17 3v6 M3 11h18 M8 16h2 M14 16h2',
    layers:'M2 7l10-5 10 5-10 5z M2 12l10 5 10-5 M2 17l10 5 10-5',
    user:'M16 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0 M4 21v-2a8 6 0 0 1 16 0v2z',
    bank:'M2 8l10-6 10 6z M5 11v7 M12 11v7 M19 11v7 M2 21h20',
    list:'M3 5h2 M9 5h12 M3 12h2 M9 12h12 M3 19h2 M9 19h12',
    coin:'M4 6a8 3 0 1 0 16 0 8 3 0 1 0-16 0 M4 6v12a8 3 0 0 0 16 0V6 M4 12a8 3 0 0 0 16 0'
  };
  return `<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round"><path d="${paths[name]}"/></svg>`;
}
function documentHtml(n,settings,packs,logo,font){
  const english=n.language==='en',t=value=>pdfText(value,english);
  const company=settings?.company||{},bank=settings?.bank||{},f=finance(n),items=n.items||[];
  const candidates=[
    {key:'index',label:'#',weight:4,value:(_,i)=>i+1},
    {key:'type',label:t('الصنف'),weight:13,value:it=>english?(it.type_en||t(it.type||it.name||it.product_name)):(it.type||it.name||it.product_name)},
    {key:'description',label:t('الوصف'),weight:24,value:it=>it.description},
    {key:'size',label:english?'Size / specs':'المقاس / المواصفات',weight:16,value:it=>[it.size,it.specifications||it.specs].filter(v=>hasData(v)&&typeof v!=='object').join(' · ')},
    {key:'qty',label:t('الكمية'),weight:10,numeric:true,value:it=>hasData(it.qty)?fmt(it.qty):''},
    {key:'unit',label:t('الوحدة'),weight:8,value:it=>english?(it.unit_en||t(it.unit)):it.unit},
    {key:'packaging',label:t('التعبئة'),weight:12,value:(_,i)=>packs[i]},
    {key:'price',label:t('سعر الوحدة'),weight:13,numeric:true,value:it=>hasData(it.unit_price)?fmt(it.unit_price):''},
    {key:'total',label:t('الإجمالي'),weight:16,numeric:true,value:it=>hasData(it.line_subtotal??it.line_total)?fmt(it.line_subtotal??it.line_total):hasData(it.qty)&&hasData(it.unit_price)?fmt(num(it.qty)*num(it.unit_price)):''}
  ];
  const density=items.length>14?'dense':items.length>8?'compact':items.length>3?'balanced':'comfortable';
  const columns=candidates.filter(c=>items.some((it,i)=>hasData(c.value(it,i))));
  const weight=columns.reduce((sum,c)=>sum+c.weight,0);
  const rows=items.map((it,i)=>`<tr>${columns.map(c=>`<td data-column="${c.key}" class="${c.numeric?'numeric':''}">${hasData(c.value(it,i))?`<bdi dir="${c.numeric?'ltr':'auto'}">${esc(c.value(it,i))}</bdi>`:''}</td>`).join('')}</tr>`).join('');
  const bankSection=bankHtml({...bank,account_name:bank.account_name||((bank.iban||bank.account_number)?company.name:"")},english);
  return `<!doctype html><html lang="${english?'en':'ar'}" dir="${english?'ltr':'rtl'}"><head><meta charset="utf-8"><style>${font}
    @page{size:A4 portrait;margin:12mm}
    *{box-sizing:border-box}html,body{margin:0;background:#fff}body{width:186mm}
    body{font-family:JMSArabic,Arial,sans-serif;color:#182033;-webkit-print-color-adjust:exact;print-color-adjust:exact}
    .doc{--row-pad:7mm;--section-gap:7mm;--cell-font:10pt;min-height:273mm;display:flex;flex-direction:column;justify-content:space-between;gap:var(--section-gap);border-top:1.5mm solid #8f1d3f;padding-top:6mm}
    header{display:flex;justify-content:space-between;align-items:center;gap:6mm;padding-bottom:5mm;border-bottom:.3mm solid #dfe3ea;break-inside:avoid}
    .brand{display:flex;align-items:center;gap:4mm;min-width:0}.brand img{width:28mm;height:26mm;object-fit:contain;flex:none}
    .brand h1{font-size:14pt;line-height:1.7;margin:0}.brand p{font:8pt Arial,sans-serif;margin:2mm 0 0;color:#475569}
    .title{text-align:left;flex:none}.title em{font:700 7.5pt Arial,sans-serif;letter-spacing:.2mm;color:#8f1d3f}.title h2{font-size:17pt;line-height:1.6;margin:2mm 0 0}
    .references{display:grid;grid-template-columns:1.5fr 1fr 1fr;gap:3mm;break-inside:avoid}
    .references div{background:#f1f5f9;border-radius:2mm;border:.25mm solid #dfe3ea;padding:3mm 4mm}
    .references small,.customer small{display:block;font-size:9pt;color:#475569;margin-bottom:1.5mm}
    .references b{display:block;font:700 12pt Arial,sans-serif;direction:ltr;text-align:right;color:#182033}
    .customer{border-right:1.2mm solid #8f1d3f;padding:3mm 4mm;background:#f8fafc;break-inside:avoid}.customer b{font-size:13pt;line-height:1.8}.phone{font:10pt Arial,sans-serif;margin-top:2mm;direction:ltr;text-align:right}
    .items{break-inside:auto}.section-title{font-size:11pt;margin:0 0 3mm;color:#334155}
    table{width:100%;table-layout:fixed;border-collapse:collapse;direction:rtl}thead{display:table-header-group}tr{break-inside:avoid}
    th{padding:3mm 1.5mm;background:#243247;color:#fff;font-size:9pt;text-align:right;line-height:1.6}
    td{padding:var(--row-pad) 1.5mm;border:.25mm solid #dfe3ea;font-size:var(--cell-font);line-height:1.7;text-align:right;overflow-wrap:anywhere;vertical-align:middle}
    tbody tr:nth-child(even){background:#f8fafc}td.numeric{text-align:right;font-family:Arial,sans-serif;font-variant-numeric:tabular-nums;white-space:nowrap;overflow-wrap:normal}
    .doc[data-density="balanced"]{--row-pad:3.5mm;--section-gap:5mm}
    .doc[data-density="compact"]{--row-pad:1.5mm;--section-gap:3mm;--cell-font:9pt}
    .doc[data-density="dense"]{--row-pad:.8mm;--section-gap:2.5mm;--cell-font:8.5pt}
    .doc[data-density="compact"] .summary>div,.doc[data-density="dense"] .summary>div{padding:2.2mm 4mm}
    .doc[data-density="dense"] .brand img{height:22mm}
    .doc[data-density="compact"] header,.doc[data-density="dense"] header{padding-bottom:2mm}
    .doc[data-density="compact"] .brand img,.doc[data-density="dense"] .brand img{height:18mm;width:22mm}
    .doc[data-density="compact"] .brand h1,.doc[data-density="dense"] .brand h1{font-size:12pt}
    .doc[data-density="compact"] .title h2,.doc[data-density="dense"] .title h2{font-size:14pt}
    .doc[data-density="compact"] .references div,.doc[data-density="dense"] .references div{padding:1.5mm 3mm}
    .doc[data-density="compact"] .references small,.doc[data-density="dense"] .references small{font-size:8pt;margin-bottom:1mm}
    .doc[data-density="compact"] .references b,.doc[data-density="dense"] .references b{font-size:10pt}
    .doc[data-density="compact"] .customer,.doc[data-density="dense"] .customer{padding:2mm 3mm}
    .doc[data-density="compact"] .customer b,.doc[data-density="dense"] .customer b{font-size:11pt}
    .doc[data-density="compact"] td,.doc[data-density="dense"] td{line-height:1.4}
    .doc[data-density="compact"] .due,.doc[data-density="dense"] .due{padding:4mm;gap:2mm}
    .doc[data-density="compact"] .due .number,.doc[data-density="dense"] .due .number{font-size:22pt}
    .number{font-family:Arial,sans-serif;font-variant-numeric:tabular-nums;white-space:nowrap;direction:ltr;unicode-bidi:isolate}
    .currency{display:inline-flex;direction:ltr;align-items:baseline;gap:2mm;white-space:nowrap}.currency .number{display:inline-block;min-width:24mm;text-align:right}.currency>span{direction:rtl;font-family:JMSArabic,Arial,sans-serif;font-size:9pt}
    .money{display:grid;grid-template-columns:1.5fr 1fr;gap:5mm;break-inside:avoid}
    .summary{border:.25mm solid #dfe3ea;border-radius:2mm;overflow:hidden}.summary>div{display:flex;justify-content:space-between;align-items:center;gap:3mm;padding:3.5mm 4mm;border-bottom:.25mm solid #e2e8f0;font-size:10pt}.summary>div:last-child{border-bottom:0}.summary .grand{background:#f1f5f9;font-weight:700}.summary .currency{min-width:31mm;justify-content:flex-start;font-size:12pt}
    .due{background:#172033;color:#fff;border-radius:3mm;padding:7mm 5mm;display:flex;flex-direction:column;justify-content:center;align-items:stretch;gap:4mm;text-align:right}.due>span{font-size:11pt}.due .number{font-size:27pt;font-weight:700;line-height:1.3}.due small{font-size:10pt}
    .closing{break-inside:avoid}.bank{margin-bottom:5mm;border:.25mm solid #dfe3ea;border-radius:2mm;overflow:hidden}.bankbar{display:flex;flex-wrap:wrap}.bankhero,.bankcell{padding:3mm;flex:1;min-width:35mm}.bankhero{background:#f1f5f9}.bankhero strong,.bankcell b{font-size:9pt}.bankhero span,.bankcell small{display:block;font-size:8pt;color:#475569;margin:1mm 0}.iban b{font:9pt Arial,sans-serif}
    .note{border-top:.25mm solid #dfe3ea;padding-top:4mm;font-size:9pt;line-height:1.9;color:#334155}.note p{margin:0 0 2mm}.note .legal{font-size:8pt;color:#475569}
    footer{display:grid;grid-template-columns:1fr 1.7fr 1.8fr;direction:rtl;align-items:center;gap:2mm;padding-top:4mm;border-top:.25mm solid #dfe3ea;font:8pt JMSArabic,Arial,sans-serif;color:#334155;break-inside:avoid}footer>span{display:flex;align-items:baseline;gap:1.5mm;min-width:0;white-space:nowrap}footer>span+span{border-right:.25mm solid #dfe3ea;padding-right:2mm}footer strong{font-size:8pt;color:#182033;flex:none}footer bdi[dir="ltr"]{font:8pt Arial,sans-serif}footer bdi[dir="rtl"]{font:8pt JMSArabic,Arial,sans-serif}
  html[lang="en"] table,html[lang="en"] footer{direction:ltr}
    html[lang="en"] th,html[lang="en"] td,html[lang="en"] .references b,html[lang="en"] .due,html[lang="en"] .phone{text-align:left}
    html[lang="en"] .title{text-align:right}
    html[lang="en"] .customer{border-right:0;border-left:1.2mm solid #8f1d3f}
    html[lang="en"] footer>span+span{border-right:0;border-left:.25mm solid #dfe3ea;padding-right:0;padding-left:2mm}
    html[lang="en"] footer{grid-template-columns:1fr 1.7fr 2fr;font-size:7pt}
    html[lang="en"] footer strong,html[lang="en"] footer bdi{font-size:7pt}
        .doc{--section-gap:5mm;--row-pad:2.5mm;--cell-font:9.5pt;min-height:270mm;border:0;padding:0;color:#172840;overflow-wrap:anywhere}
    header{display:block;position:relative;padding:0;border:0;isolation:isolate}
    .wave{position:absolute;inset:0;width:100%;height:30mm;z-index:-1}
    .brand{color:white;padding:2mm 5mm;gap:3mm}
    .brand img,.doc[data-density] .brand img{width:18mm;height:17mm;background:white;border-radius:2mm;padding:1mm}
    .brand p{color:#e2e8f0;margin:0;letter-spacing:.1mm}
    .title,html[lang=en] .title{margin:3mm 0 0;display:flex;align-items:center;flex-direction:row-reverse;justify-content:flex-end;gap:4mm}
    .title h2{margin:0;border-inline-start:1.4mm solid #91183a;padding-inline-start:3mm}
    .title em{letter-spacing:.35mm}
    .references{grid-template-columns:1.35fr 1fr 1.15fr}
    .references div,.customer{position:relative;padding:2mm 3mm;padding-inline-start:14mm;border-radius:2.5mm;background:linear-gradient(120deg,#fff,#f2f5fa);box-shadow:0 1mm 2mm #1728400b}
    .references svg,.customer svg{position:absolute;inset-inline-start:3.5mm;top:50%;transform:translateY(-50%);width:7mm;color:#92163c}
    .references small,.customer small{margin:0;font-size:8.5pt}
    .references b{font-size:11pt;line-height:1.6}
    .references div:last-child b{font:700 10pt/1.7 JMSArabic,Arial,sans-serif;direction:inherit}
    .customer{background:linear-gradient(110deg,#e6ecf5,#f8f9fc);border-inline-start:2mm solid #8d1539}
    .customer small{font-weight:bold;color:#891338}
    .section-title{display:flex;align-items:center;gap:2mm;color:#172840;margin:0 0 2mm;break-after:avoid}
    .section-title svg{width:5.5mm;color:#92163c}
    .section-title:after{content:"";height:.25mm;flex:1;background:#dbe1eb;margin-inline-start:2mm}
    table{border-collapse:separate;border-spacing:0}
    th,td{padding-inline:1mm;text-align:center;line-height:1.5;border:0;border-bottom:.2mm solid #dadfea;border-inline-end:.2mm solid #e2e5eb}
    th{padding-block:2mm;font-size:8.5pt;border-color:#435067;background:#1d304b}
    th:first-child{border-start-start-radius:2.4mm}th:last-child{border-start-end-radius:2.4mm}
    td:first-child{border-inline-start:.2mm solid #e2e5eb}
    td[data-column=description],td[data-column=type]{text-align:start;white-space:pre-line}
    td.numeric{text-align:center}td[data-column=total]{font-weight:bold}
    tbody tr:nth-child(even){background:#faf2f5}
    .money{grid-template-columns:minmax(0,1.4fr) minmax(0,1fr);gap:3mm}
    .summary{border-radius:3mm}.summary>div{padding:2.4mm 3mm;font-size:9.5pt}
    .summary .grand{background:#f8e9ef;color:#861437}
    .summary .currency{font-size:11pt;font-weight:bold}
    .due{background:radial-gradient(ellipse 95% 50% at 12% 128%,transparent 95%,#ffffff33 96%,transparent 97%),linear-gradient(130deg,#640924,#a21947 65%,#77082e);text-align:center;gap:1mm;padding:3mm;align-items:center}
    .due svg{width:7mm}.due .number{max-width:100%}.due small{font-size:9pt;border-radius:6mm;padding:.2mm 4mm;background:#ffffff18}
    .bank{border:0;overflow:visible;margin-bottom:3.5mm}
    .bankbar{display:grid;grid-template-columns:1fr 1.6fr 1.18fr 1.8fr;background:#f5f7fb;border:.25mm solid #dbe1eb;border-radius:2.5mm;padding:2.5mm 0}
    .bankhero,.bankcell{padding:0 2mm;min-width:0;background:none;text-align:center}
    .bankcell{border-inline-start:.25mm solid #cbd3e0}
    .bankhero small,.bankcell small{display:block;font-size:8pt;margin:0;color:#53617a}
    .bankcell b,.bankhero span{font-size:8.5pt;font-weight:700;color:#172840;margin:0}.iban b{font:8.2pt Arial,sans-serif}
    .note{padding:0;border:0}.note p:first-child{padding:1.6mm 3mm;background:#f9edf2;border-radius:2mm;color:#641431}
    .note .legal{margin:0;text-align:center}
    footer{background:#192c46;color:white;border:0;border-inline-start:2mm solid #a41b46;border-radius:2mm;padding:3mm;grid-template-columns:1fr 1.7fr 1.5fr}
    footer strong,footer bdi[dir]{color:white;font-size:7.4pt}footer>span{white-space:normal;flex-wrap:wrap;gap:1mm}footer>span+span{border-color:#ffffff55}
    .doc[data-density=balanced]{--row-pad:1.9mm;--section-gap:4mm}
    .doc.multi{display:block;min-height:0;--row-pad:1.7mm;--cell-font:9pt}
    .multi>*+*{margin-top:4mm}.multi .items{display:block}.multi .closing{break-after:avoid}
    .settlement{display:contents}.multi .settlement{display:block;break-inside:avoid}.multi .settlement>*+*{margin-top:4mm}
    .doc[data-density] .references div,.doc[data-density] .customer{padding-inline-start:14mm}.doc[data-density] .customer{padding-inline-end:32mm}
    .references div,.customer{box-shadow:none;background:#f5f7fb}
    .references{grid-template-columns:1.16fr 1.1fr 1fr}
    .doc[data-density] .references .issued{font:700 10pt/1.65 JMSArabic,Arial,sans-serif;direction:rtl;white-space:nowrap}
    .references .issued:dir(ltr){direction:ltr}
    .customer{overflow:hidden;padding-inline-end:32mm;background:#eef2f9}
    .customer .plant{width:40mm;inset-inline-start:auto;inset-inline-end:0;top:auto;bottom:0;transform:none;color:#d4deed}
    html[lang=ar] .wave{height:100%}
    html[lang=ar] .brand{padding:1mm 4mm;gap:4mm}
    html[lang=ar] .title{display:grid;gap:0;justify-content:start;margin:3mm 3mm 0;line-height:1.2;border-inline-start:1mm solid #94173d;padding-inline-start:4mm;text-align:right}
    html[lang=ar] .title h2{grid-row:1;border:0;padding:0;line-height:1.4}
    html[lang=ar] .title em{font:10pt Arial,sans-serif;letter-spacing:.2mm;color:#42516a}
    html[lang=en] .wave{transform:scaleX(-1);height:100%}html[lang=en] .title em{display:none}html[lang=en] .title{margin-top:6mm}html[lang=en] .brand{padding:1mm 4mm}
    .due{position:relative;overflow:hidden;background:linear-gradient(120deg,#610624,#a31643 62%,#720526)}
    .due .filigree{position:absolute;inset:auto 0 0;width:100%;height:34%;opacity:.55}
    .summary .grand{background:#f8e6ee}
    .section-title:after{display:none}
    .section-title{position:relative;padding-bottom:1mm}
    .section-title:before{content:"";position:absolute;bottom:0;inset-inline-start:0;width:21mm;height:.5mm;background:#981439}
    footer{position:relative;isolation:isolate;border:0;background:none;padding:6mm 5mm 2.5mm}
    footer svg{position:absolute;inset:0;width:100%;height:100%;z-index:-1}
    .note p:first-child{font-size:9.5pt;text-align:center}
    </style></head><body><main class="doc" data-density="${density}">
    <header><svg class="wave" aria-hidden="true" viewBox="0 0 720 160" preserveAspectRatio="none">
      <defs><linearGradient id="sky" x2="0" y2="1"><stop stop-color="#e9eff8"/><stop offset="1" stop-color="#b6c7db"/></linearGradient>
      <clipPath id="slope"><path d="M0 0H345Q225 105 0 158Z"/></clipPath></defs>
      <g clip-path="url(#slope)"><rect width="345" height="160" fill="url(#sky)"/>
      <path fill="#aabbd0" d="M0 123H260L0 160Z"/><path fill="#879ab2" d="M0 47L64 23V125H0Z"/>
      <path fill="#f3f6fa" d="M64 23L242 94V119L64 125Z"/><path fill="#344963" d="M0 80L64 63L242 104V108L64 76L0 92Z"/>
      <g stroke="#7c8da6" stroke-width="1"><path d="M64 23V125M104 39V124M139 53V123M167 65V122M190 74V122"/></g>
      <path fill="#50647e" d="M73 85L96 89V124H73ZM111 92L132 96V123H111ZM145 99L162 102V122H145ZM173 105L186 107V121H173Z"/>
      <path stroke="#ecf2fa" fill="none" d="M0 137L200 119M5 158L95 124M0 48L64 23L235 92"/></g>
      <path fill="#98163f" d="M95 132C163 105 203 26 238 0H345Q265 29 95 132Z"/>
      <path fill="#192b46" d="M0 158C216 108 210 40 307 0H720V86C610 95 395 49 190 105Q80 146 0 158Z"/>
    </svg><div class="brand">${logo?`<img src="${logo}" alt="شعار الشركة">`:''}<div><h1>${esc(company.name||'شركة جدة النموذجية للصناعة')}</h1><p>Jeddah Model Industrial Co. Ltd</p></div></div><div class="title"><em>Ready Goods Notice</em><h2>${t('إشعار بضاعة جاهزة')}</h2></div></header>
    <section class="references"><div>${glyph('file')}<small>${t('رقم الإشعار')}</small><b>${esc(n.number||'')}</b></div><div>${glyph('date')}<small>${t('التاريخ')}</small><b class="issued" dir="ltr">${esc(noticeDate(n))}</b></div><div>${glyph('layers')}<small>${t('المُصدر')}</small><b dir="auto">${esc(english?(n.rep_name_en||n.rep_name||''):(n.rep_name||''))}</b></div></section>
    <section class="customer"><svg class="plant" aria-hidden="true" viewBox="0 0 165 48"><path fill="currentColor" d="M0 48V32L54 8L94 24V7H101V27L109 30V1H116V33L150 45V48H82V33L65 27V48H56V16L5 37V48ZM10 48V38L25 32V48ZM31 48V30L50 22V48Z"/></svg>${glyph('user')}<small>${t('العميل')}</small><b>${esc(english?(n.customer_name_en||n.customer_name||''):(n.customer_name||''))}</b>${n.customer_phone?`<div class="phone">${esc(n.customer_phone)}</div>`:''}</section>
    <section class="items"><h3 class="section-title">${glyph('list')}${t('تفاصيل البضاعة الجاهزة')}</h3><table><colgroup>${columns.map(c=>`<col style="width:${(c.weight/weight*100).toFixed(3)}%">`).join('')}</colgroup><thead><tr>${columns.map(c=>`<th data-column="${c.key}">${esc(c.label)}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table></section>
    <div class="settlement"><section class="money"><div class="summary"><div><span>${t('الإجمالي قبل الضريبة')}</span>${money(f.sub,english)}</div><div><span>${t('ضريبة القيمة المضافة 15%')}</span>${money(f.vat,english)}</div>${Number(n.rounding_adjustment)?`<div><span>${t('فرق التقريب')}</span>${money(n.rounding_adjustment,english)}</div>`:''}<div class="grand"><span>${t('الإجمالي شامل الضريبة')}</span>${money(f.total,english)}</div><div><span>${t('المدفوع سابقًا')}</span>${money(n.paid,english)}</div></div><aside class="due"><svg class="filigree" aria-hidden="true" viewBox="0 0 300 60" preserveAspectRatio="none">${Array.from({length:13},(_,i)=>`<path d="M0 ${i*2} Q135 ${130-i*3} 300 ${22+i*2}" fill="none" stroke="#f5bbce" stroke-width=".55"/>`).join('')}</svg>${glyph('coin')}<span>${t('المبلغ المتبقي')}</span><bdi class="number" dir="ltr">${fmt(n.remaining)}</bdi><small>${t('ريال سعودي')}</small></aside></section>
    <section class="closing">${bankSection?`<section class="bank"><h3 class="section-title">${glyph('bank')}${t('بيانات التحويل البنكي')}</h3>${bankSection}</section>`:''}<div class="note"><p>${t('يرجى تحويل المبلغ المتبقي وإرسال إشعار التحويل لتنسيق استلام البضاعة.')}</p><p class="legal">${t('هذا المستند إشعار بضاعة جاهزة صادر إلكترونيًا وليس فاتورة ضريبية.')}</p></div></section>
    <footer aria-label="${t('تواصل الشركة')}"><svg viewBox="0 0 720 70" preserveAspectRatio="none" aria-hidden="true"><path fill="#97143d" d="M0 70V14Q50 -5 145 17Z"/><path fill="#192b46" d="M0 70Q36 4 136 13C300 21 643 21 686 16Q708 13 720 0V70Z"/></svg><span data-contact="phone"><strong>${t('هاتف:')}</strong><bdi dir="ltr">${esc(company.phone||'—')}</bdi></span><span data-contact="email"><strong>${t('إيميل:')}</strong><bdi dir="ltr">${esc(company.email||'—')}</bdi></span><span data-contact="address"><strong>${t('الموقع / العنوان:')}</strong><bdi dir="${english?'ltr':'rtl'}">${esc(english?(company.address_en||t('جدة، الصناعية الثانية')):(company.address||'—'))}</bdi></span></footer></div>
  </main></body></html>`;
}

async function fitPrintDocument(page){
  await page.evaluate(()=>{
    const doc=document.querySelector('.doc');
    if(!doc)return;
    const target=271*96/25.4;
    for(const cell of doc.querySelectorAll('.issued,td.numeric,.due .number,.currency .number')){
      let size=parseFloat(getComputedStyle(cell).fontSize);
      while(cell.scrollWidth>cell.clientWidth+1 && size>10)cell.style.fontSize=(--size)+'px';
      if(cell.scrollWidth>cell.clientWidth+1){cell.style.whiteSpace='normal';cell.style.overflowWrap='anywhere'}
    }
    for(const density of ['comfortable','balanced','compact','dense']){
      doc.dataset.density=density;
      if(doc.getBoundingClientRect().height<=target+1)return;
    }
    doc.classList.add('multi');
  });
}

export default async function handler(req,res){
  if(req.method!=='POST'){res.statusCode=405;return res.end('method_not_allowed')}
  const auth=authFromRequest(req);if(!auth){res.statusCode=401;return res.end('unauthorized')}
  try{
    let raw='';for await(const c of req)raw+=c;let body={};try{body=JSON.parse(raw||'{}')}catch(_){}
    const id=String(body.id||'');if(!id){res.statusCode=400;return res.end('id_required')}
    const rows=await supabase(`jms_ready_goods?select=id,data&id=eq.${encodeURIComponent(id)}&limit=1`);const n=rows?.[0]?.data;if(!n){res.statusCode=404;return res.end('notice_not_found')}
    if(auth.role==='rep'&&String(n.rep_id||'')!==String(auth.id)){res.statusCode=403;return res.end('forbidden')}
    const requestedRevision=Number(body.revision||0);
    const savedRevision=Number(n.revision||0);
    if(savedRevision<requestedRevision || (savedRevision===requestedRevision && Date.parse(n.updated_at)<Date.parse(body.updatedAt))){
      res.statusCode=409;res.setHeader('Content-Type','application/json');res.setHeader('Cache-Control','no-store');
      return res.end(JSON.stringify({error:'notice_sync_pending'}));
    }
    const sr=await supabase(`jms_ready_goods?select=data&id=eq.${encodeURIComponent(SETTINGS_ID)}&limit=1`);const settings=sr?.[0]?.data?.settings||sr?.[0]?.data||{};
    const [packs,font,repoLogo]=await Promise.all([resolvePackaging(n),fontCss(),defaultLogo()]);const logo=repoLogo||safeDataImage(body.logoData);
    if(!logo)throw new Error('Company logo is unavailable');
    const html=documentHtml(n,settings,packs,logo,font);
    const cacheKey=createHash('sha256').update(html).digest('hex');
    const cached=renderedPdfs.get(cacheKey);
    if(cached && Date.now()-cached.time<60000){
      res.statusCode=200;res.setHeader('Content-Type','application/pdf');
      res.setHeader('Content-Disposition',`attachment; filename="${String(n.number||'ready-goods').replace(/[^A-Za-z0-9_-]/g,'_')}.pdf"`);
      res.setHeader('Cache-Control','no-store');return res.end(cached.pdf);
    }
    const browser=await puppeteer.launch({args:chromium.args,executablePath:await chromium.executablePath(),headless:chromium.headless,defaultViewport:{width:794,height:1123}});
    try{const page=await browser.newPage();await page.setContent(html,{waitUntil:'domcontentloaded'});await page.evaluate(async()=>{if(document.fonts?.ready)await document.fonts.ready;await Promise.all([...document.images].map(i=>i.decode())) });await fitPrintDocument(page);const pdf=await page.pdf({format:'A4',printBackground:true,preferCSSPageSize:true,displayHeaderFooter:false,margin:{top:'0',right:'0',bottom:'0',left:'0'}});const buffer=Buffer.from(pdf);renderedPdfs.set(cacheKey,{time:Date.now(),pdf:buffer});while(renderedPdfs.size>4)renderedPdfs.delete(renderedPdfs.keys().next().value);res.statusCode=200;res.setHeader('Content-Type','application/pdf');res.setHeader('Content-Disposition',`attachment; filename="${String(n.number||'ready-goods').replace(/[^A-Za-z0-9_-]/g,'_')}.pdf"`);res.setHeader('Cache-Control','no-store');return res.end(Buffer.from(pdf))}finally{await browser.close()}
  }catch(e){console.error('ready-goods-pdf-v15 failed:',e);res.statusCode=500;res.setHeader('Content-Type','application/json; charset=utf-8');return res.end(JSON.stringify({ok:false,error:'pdf_generation_failed',message:e?.message||String(e)}))}
}

