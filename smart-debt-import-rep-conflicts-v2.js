/* JMS UPDATE 15B V2: robust smart debt import - supports bank/ERP aging sheets with header rows */
(function(){
  'use strict';
  const VERSION='2026-08-22-smart-debt-import-v2';
  const RESULT_KEY='jms_last_smart_debt_import_v2';

  function store(){ try{return (typeof db!=='undefined'?db:window.db)||{};}catch(_){return window.db||{};} }
  function user(){ try{return window.currentUser || (typeof currentUser!=='undefined'?currentUser:null);}catch(_){return window.currentUser||null;} }
  function canUse(){ const u=user(); return !!u && u.role==='admin'; }
  function saveNow(){ try{ if(typeof save==='function') save(); else window.save?.(); }catch(e){ console.error('JMS debt import save failed', e); } }
  function esc(v){ return String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
  function uid(){ return (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : String(Date.now()+Math.random()); }
  function clean(v){ return String(v ?? '').trim(); }
  function norm(v){
    return clean(v).toLowerCase()
      .replace(/[\u064B-\u065F\u0670]/g,'')
      .replace(/[إأآا]/g,'ا').replace(/ة/g,'ه').replace(/ى/g,'ي').replace(/ـ/g,'')
      .replace(/\b(شركة|شركه|مؤسسة|موسسه|مؤسسه|مطاعم|مطعم|محلات|محل|فرع|للتجارة|للتجاره|التجارة|التجاره|مركز|مجموعة|مجموعه)\b/g,'')
      .replace(/[^\p{L}\p{N}]+/gu,'')
      .trim();
  }
  function headerNorm(v){ return clean(v).toLowerCase().replace(/[\u064B-\u065F\u0670]/g,'').replace(/[إأآا]/g,'ا').replace(/ة/g,'ه').replace(/ى/g,'ي').replace(/ـ/g,'').replace(/[^\p{L}\p{N}]+/gu,'').trim(); }
  function number(v){
    let s=String(v ?? '').trim();
    if(!s) return 0;
    let neg=false;
    if(/^\(.+\)$/.test(s)){ neg=true; s=s.slice(1,-1); }
    s=s.replace(/,/g,'').replace(/ريال|ر\.س|SAR/gi,'').replace(/\s/g,'');
    const n=Number(s.replace(/[^\d.-]/g,''));
    if(!Number.isFinite(n)) return 0;
    return neg ? -Math.abs(n) : n;
  }
  function money(v){ return Number(v||0).toLocaleString('ar-SA',{maximumFractionDigits:2}); }
  function normalizePhone(v){
    let p=String(v ?? '').trim();
    if(/e\+?/i.test(p)){ const n=Number(p); if(!isNaN(n)) p=String(Math.trunc(n)); }
    p=p.replace(/\D/g,'');
    if(!p) return '';
    if(p.startsWith('00966')) p=p.slice(2);
    if(p.startsWith('966')) return p;
    if(p.startsWith('05') && p.length===10) return '966'+p.slice(1);
    if(p.startsWith('5') && p.length===9) return '966'+p;
    return p;
  }
  function repNameById(id){ const s=store(); return (s.reps||[]).find(r=>String(r.id)===String(id))?.name || (s.users||[]).find(u=>String(u.id)===String(id))?.name || id || 'بدون مندوب'; }
  function findRepFromValue(v){
    const s=store(); const raw=clean(v); if(!raw) return '';
    const low=raw.toLowerCase();
    if(low.includes('yaser') || raw.includes('ياسر')) return 'rep-yaser';
    if(low.includes('osman') || low.includes('othman') || raw.includes('عثمان')) return 'rep-osman';
    let r=(s.reps||[]).find(x=>clean(x.id)===raw); if(r) return r.id;
    r=(s.reps||[]).find(x=>String(x.email||'').toLowerCase()===low); if(r) return r.id;
    r=(s.reps||[]).find(x=>norm(x.name).includes(norm(raw)) || norm(raw).includes(norm(x.name))); if(r) return r.id;
    return '';
  }
  function selectedRepFromUi(rowRepValue){
    const selector=document.getElementById('debtImportTargetRep');
    const v=selector?selector.value:'file';
    if(v && v!=='file') return v;
    return findRepFromValue(rowRepValue);
  }

  function parseCsvLine(line){
    const cells=[]; let cur='', q=false;
    for(let i=0;i<line.length;i++){
      const ch=line[i];
      if(ch==='"' && line[i+1]==='"'){cur+='"';i++;continue;}
      if(ch==='"'){q=!q;continue;}
      if(ch===',' && !q){cells.push(cur);cur='';continue;}
      cur+=ch;
    }
    cells.push(cur);
    return cells.map(x=>x.trim());
  }
  function csvRows(text){ return String(text||'').replace(/^\ufeff/,'').replace(/\r/g,'').split('\n').filter(x=>x.trim()).map(parseCsvLine); }
  function readFileRows(file, cb){
    const ext=file.name.toLowerCase().split('.').pop();
    const reader=new FileReader();
    reader.onload=e=>{
      try{
        if(ext==='xlsx'||ext==='xls'){
          if(!window.XLSX) throw new Error('مكتبة قراءة Excel غير محملة. حدث الصفحة وجرب مرة ثانية.');
          const wb=XLSX.read(new Uint8Array(e.target.result),{type:'array',cellNF:true});
          const sh=wb.Sheets[wb.SheetNames[0]];
          const rows=XLSX.utils.sheet_to_json(sh,{header:1,defval:'',blankrows:true});
          const range=XLSX.utils.decode_range(sh['!ref']);
          rows.forEach((row,i)=>row.forEach((v,j)=>{
            const cell=sh[XLSX.utils.encode_cell({r:i+range.s.r,c:j+range.s.c})];
            if(typeof v==='number'&&/^0\d+$/.test(cell?.w))row[j]=cell.w;
            if(wb.Workbook?.WBProps?.date1904&&typeof v==='number'&&cell?.t==='n'&&XLSX.SSF.is_date(cell.z||''))row[j]=v+1462;
          }));
          cb(rows,null);
        }else cb(csvRows(String(e.target.result||'')), null);
      }catch(err){ cb(null, err.message || String(err)); }
    };
    if(ext==='xlsx'||ext==='xls') reader.readAsArrayBuffer(file); else reader.readAsText(file,'UTF-8');
  }

  const digits=v=>clean(v).replace(/[٠-٩۰-۹]/g,c=>String(c.charCodeAt(0)%16)).replace(/[\u200e\u200f\u061c]/g,'');
  function amount(v,required=false){
    let s=digits(v).replace(/ريال|ر\.س|SAR|\s/gi,'').replace(/٫/g,'.').replace(/٬/g,',');
    if(!s||s==='-'||s==='—'){if(required)throw Error('الرصيد فارغ');return null}
    s=s.replace(/^\((.*)\)$/,'-$1');
    if(!/^[+-]?(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?$/.test(s))throw Error('مبلغ غير واضح');
    return Number(s.replace(/,/g,''));
  }
  function dateCell(v){
    let s=digits(v).split(/[T ]/)[0];
    if(!s||/^(0|-|—)$/.test(s))return '';
    if(/^\d{5}(\.\d+)?$/.test(s))s=new Date((Math.floor(+s)-25569)*86400000).toISOString().slice(0,10);
    const parts=s.split(/[.\/-]/);
    if(parts.length!==3||parts.some(x=>!/^\d+$/.test(x)))throw Error('تاريخ غير واضح');
    if(parts[0].length!==4)parts.reverse();
    const [y,m,d]=parts.map(Number);if(![2,4].includes(parts[0].length))throw Error('راجع السنة');
    const iso=new Date(Date.UTC(y<100?2000+y:y,m-1,d)).toISOString().slice(0,10);
    if(iso < '1901-01-01'||iso>JMSFollow.today()||+iso.slice(5,7)!==m||+iso.slice(8)!==d)throw Error('راجع التاريخ الميلادي');
    return iso;
  }
  const fields=[
    ['رقم الحساب','رمز الحساب','كود الحساب','رقم العميل','الرمز','كود العميل','account_code','account number'],
    ['اسم الحساب','اسم العميل','الاسم','العميل','customer name','name'],
    ['الرصيد','الرصيد الحالي','رصيد الحساب','balance','debt_balance'],
    ['تاريخ آخر فاتورة','تاريخ آخر فاتوره مبيعات','last_invoice_date'],
    ['قيمة آخر فاتورة','مبلغ آخر فاتورة','last_invoice_amount'],
    ['تاريخ آخر دفعة','تاريخ آخر سداد','تاريخ آخر دفع','last_payment_date'],
    ['قيمة آخر دفعة','مبلغ آخر دفعة','قيمة آخر سداد','مبلغ آخر سداد','last_payment_amount']
  ];
  function sahliRows(rows){
    const indexes=row=>fields.map(group=>row.reduce((a,h,i)=>group.some(k=>headerNorm(k)===headerNorm(h))?[...a,i]:a,[]));
    const buckets=['30 يوم','60 يوم','90 يوم','120 يوم','150 يوم','فوق 150 يوم'].map(headerNorm);
    let start=rows.findIndex(row=>indexes(row).slice(3).some(a=>a.length));
    const agingOnly=start<0;
    if(agingOnly)start=rows.findIndex(row=>indexes(row)[2].length&&row.map(headerNorm).includes(buckets[0]));
    const headers=(rows[start]||[]).map(headerNorm);
    const bucketCols=buckets.map(k=>headers.indexOf(k));
    if(start>=0&&agingOnly&&buckets.some((k,i)=>bucketCols[i]<0||headers.lastIndexOf(k)!==bucketCols[i]))throw Error('تأكد من أعمدة أعمار الديون');
    if(start<0)return null;
    const cols=indexes(rows[start]);
    cols.forEach((a,i)=>{if(a.length>1||(!a.length&&i>=2&&(!agingOnly||i===2)))throw Error('عمود مفقود أو مكرر — '+fields[i][0])});
    const byName=!cols[0].length;
    const rep=document.getElementById('debtImportTargetRep')?.value;
    if(byName&&!cols[1].length)throw Error('يلزم رقم الحساب أو اسم العميل');
    if(byName&&(!rep||rep==='file'))throw Error('الملف بدون رقم حساب. اختر المندوب ثم أعد المعاينة للمطابقة بالاسم الكامل ضمن عملائه فقط.');
    const exact=v=>clean(v).normalize('NFC').replace(/[\u200e\u200f\u061c]/g,'').replace(/\s+/g,' ').trim();
    const read=row=>cols.map(a=>row[a[0]]);
    const chosen=rep&&rep!=='file'?rep:'';
    const allowMove=chosen&&document.getElementById('debtDuplicatePolicy')?.value==='move';
    const allowAdd=chosen&&document.getElementById('debtMissingPolicy')?.value==='create';
    const names=new Map(),pending=new Map(),pendingNames=new Map();
    const accounts=new Map();
    for(const c of store().customers||[]){
      const full=exact(c.name);
      if(full)names.set(full,names.has(full)?null:c);
      if(byName){
        if(String(c.rep_id)!==rep)continue;
        const key=exact(c.name);
        if(key)accounts.set(key,accounts.has(key)?null:c);
        continue;
      }
      for(const key of new Set([c.account_code,c.erp_code,c.customer_code,c.code].map(digits).filter(Boolean))){
        accounts.set(key,accounts.has(key)?null:c);
      }
    }
    const seen=new Set(),duplicate=new Set(),plan=[];
    rows.slice(start+1).forEach((row,i)=>{
      const [raw,name,b,id,iv,pd,pv]=read(row),code=digits(raw);
      if(!clean(b)&&(!code||code==='0')&&(!clean(name)||name===0))return;
      if(/^(المجموع|الإجمالي|الاجمالي|المجموع الكلي|total|grand total)$/i.test(code))return;
      if(!code&&(!exact(name)||/^(المجموع|الإجمالي|الاجمالي|المجموع الكلي|total|grand total)$/i.test(exact(name))))return;
      const full=exact(name);
      let c=accounts.get(byName?full:code);
      const item={code,name:clean(name),line:start+i+2};
      plan.push(item);
      if(c===undefined&&chosen&&full&&names.has(full)){
        c=names.get(full);
        if(c&&code&&[c.account_code,c.erp_code,c.customer_code,c.code].some(v=>digits(v)&&digits(v)!==code)){
          item.error='الاسم مرتبط برقم حساب مختلف';return;
        }
        if(c&&String(c.rep_id)!==chosen&&!allowMove){
          item.error=byName?'لا يوجد اسم مطابق لدى المندوب':'الحساب لا يتبع المندوب المختار';return;
        }
      }
      if(c===undefined&&allowAdd&&full&&full!=='0'){
        const key=code||full;
        if(!pending.has(key))pending.set(key,{id:'',name:clean(name),account_code:code,rep_id:chosen});
        c=pending.get(key);
        if(pendingNames.has(full))duplicate.add(pendingNames.get(full)),duplicate.add(c);
        pendingNames.set(full,c);
        item.create=true;
      }
      item.c=c;
      if(!c){item.error=c===null?'أكثر من مطابقة بالنظام':byName?'لا يوجد اسم مطابق لدى المندوب':'لا توجد مطابقة برقم الحساب';return}
      if(c.deleted||c.deleted_at||c.jms_duplicate_of||c.status==='deleted'){item.error='حساب غير متاح';return}
      if(chosen&&String(c.rep_id)!==chosen){
        if(!allowMove){item.error='الحساب لا يتبع المندوب المختار';return}
        item.move=chosen;
      }
      if(seen.has(c))duplicate.add(c);
      seen.add(c);
      try{
        item.balance=amount(b,true);
        if(agingOnly){
          item.patch={};
          item.aging=Object.fromEntries(['d30','d60','d90','d120','d150','over150'].map((k,i)=>[k,amount(row[bucketCols[i]])||0]));
          return;
        }
        item.patch={last_invoice_date:dateCell(id),last_invoice_amount:amount(iv),last_payment_date:dateCell(pd),last_payment_amount:amount(pv)};
        for(const k of ['invoice','payment']){
          if(!item.patch['last_'+k+'_date']&&item.patch['last_'+k+'_amount'])throw Error('مبلغ بدون تاريخ');
        }
      }catch(e){item.error=e.message}
    });
    for(const item of plan)if(duplicate.has(item.c))item.error='حساب مكرر بالملف';
    return plan;
  }
  function preview(plan,file,result,rows){
    // The cloud poll recreates objects even when no business fields changed.
    const signature=items=>JSON.stringify(items.filter(x=>!x.error).map(({line,c,move,create})=>[move,create,
      line,c.id,c.name,c.rep_id,c.account_code,c.customer_code,c.erp_code,c.code,
      Number(c.debt_balance||0),Number(c.advance_balance||0),c.last_invoice_date,
      c.last_invoice_amount,c.last_payment_date,c.last_payment_amount,c.sahli_imported_at,
      c.status,c.deleted,c.deleted_at,c.jms_duplicate_of,c.debt_aging_updated_at
    ]));
    const reviewed=signature(plan);
    const target=document.getElementById('debtImportTargetRep');
    const selected=target?.value;
    const valid=plan.filter(x=>!x.error);
    const box=document.getElementById('debtImportConflicts');
    result.textContent='جاهز للتحديث '+valid.length+' | مستبعد '+(plan.length-valid.length)+' | نقل '+valid.filter(x=>x.move).length+' | إضافة '+valid.filter(x=>x.create).length;
    const money=JMSFollow.cash;
    box.innerHTML='<div style="overflow:auto;max-height:42vh"><table style="white-space:nowrap;width:max-content"><thead><tr>'+['الصف','الحساب','اسم الملف','العميل بالنظام','الإجراء','المندوب','رصيد الملف','عليه مديونية','له رصيد','آخر فاتورة','قيمتها','آخر دفعة','قيمتها','التصنيف / الملاحظة'].map(x=>'<th>'+x+'</th>').join('')+'</tr></thead><tbody>'+plan.map(x=>{
      const p=x.aging?x.c:x.patch||{};
      return '<tr style="background:'+(x.error?'#fff1ed':'#f0fdfa')+'">'+[x.line,x.code,x.name,x.c?.name,x.error?'مستبعد':x.create?'إضافة':x.move?'نقل':'تحديث',x.c&&repNameById(x.c.rep_id)+(x.move?' ← '+repNameById(x.move):''),money(x.balance),x.error?'—':money(x.balance>=500?x.balance:0),x.error?'—':money(x.balance<=-500?-x.balance:0),p.last_invoice_date,money(p.last_invoice_amount),p.last_payment_date,money(p.last_payment_amount),x.error||JMSFollow.status(p).label].map(v=>'<td style="padding:7px">'+esc(v)+'</td>').join('')+'</tr>';
    }).join('')+'</tbody></table></div>';
    const absent=()=>!selected||selected==='file'?[]:(store().customers||[]).filter(c=>
      c.rep_id===selected&&c.account_code&&!c.deleted&&!c.deleted_at&&!c.jms_duplicate_of&&c.status!=='deleted'&&
      (Number(c.debt_balance)||Number(c.advance_balance))&&!plan.some(x=>x.c?.id===c.id||digits(x.code)===digits(c.account_code)));
    const missing=absent();
    const missingStamp=signature(missing.map(c=>({c})));
    if(valid.length&&missing.length){
      const section=document.createElement('details');
      section.innerHTML='<summary>حسابات برصيد غير واردة في الملف ('+missing.length+') — حدد فقط ما تأكدت أن رصيده صفر</summary><div style="max-height:20vh;overflow:auto">'+missing.map((c,i)=>'<label style="display:block"><input type="checkbox" data-clear="'+i+'"> تصفير '+esc(c.name)+' · '+esc(c.account_code)+' · '+(Number(c.advance_balance)?'له ':'عليه ')+money(Number(c.advance_balance)||Number(c.debt_balance))+'</label>').join('')+'</div>';
      box.prepend(section);
    }
    if(!valid.length)return;
    const btn=document.createElement('button');
    btn.className='primary';btn.textContent='اعتماد تحديث '+valid.length+' حساب';
    box.prepend(btn);
    btn.onclick=async()=>{
      if(btn.disabled||!canUse())return;
      if(target?.value!==selected||document.getElementById('smartDebtImportFile')?.files?.[0]!==file)return alert('تغير الملف أو المندوب. أعد المعاينة قبل الاعتماد');
      const current=sahliRows(rows);
      if(!current||signature(current)!==reviewed)return alert('تغيرت بيانات الحسابات أو المطابقة. أعد المعاينة قبل الاعتماد');
      const valid=current.filter(x=>!x.error);
      const checks=Array.from(box.querySelectorAll?.('input[data-clear]:checked')||[]);
      if(checks.length){
        const fresh=absent();
        if(signature(fresh.map(c=>({c})))!==missingStamp)return alert('تغيرت الأرصدة، أعد المعاينة');
        const clear=checks.map(el=>fresh[Number(el.dataset.clear)]);
        if(!confirm('تأكيد تصفير الحسابات غير الواردة في الملف؟\n'+clear.map(c=>c.name+' · '+c.account_code).join('\n')))return;
        for(const c of clear)valid.push({c,balance:0,patch:{}});
      }
      btn.disabled=true;
      const backup=valid.map(x=>({...x.c}));
      try{
        for(const {c,balance,patch,create,move,code,aging} of valid){
          if(create){
            Object.assign(c,{id:uid(),created_at:new Date().toISOString(),status:'active',category:'عميل',credit_limit:0});
            store().customers.push(c);
          }
          if(move||create){
            const to=move||c.rep_id;
            c.assignment_history=[{id:uid(),customer_id:c.id,customer_name:c.name,from_rep_id:create?'':c.rep_id,to_rep_id:to,by:user().name||user().id,at:new Date().toISOString(),reason:'استيراد سهلي'},...(c.assignment_history||[])];
            c.rep_id=to;
            c.sales_rep_id=to;
          }
          if(code&&!c.account_code)c.account_code=code;
          applyDebt(c,{balance,aging:aging||{d30:0,d60:0,d90:0,d120:0,d150:0,over150:0}},false);
          Object.assign(c,patch,{sahli_imported_at:c.updated_at});
        }
        save();
      }catch(e){
        valid.forEach(({c,create},i)=>{if(create){const k=store().customers.indexOf(c);if(k>=0)store().customers.splice(k,1);return}for(const key of Object.keys(c))delete c[key];Object.assign(c,backup[i])});
        result.textContent='فشل الحفظ المحلي، أعد المعاينة';return;
      }
      box.innerHTML='';
      result.textContent='تم الحفظ على الجهاز، جارٍ التحقق من المزامنة';
      window.renderCustomers?.();
      let synced=false;
      try{synced=await window.JMSAuthenticatedCloud?.pushAccounts(valid.map(x=>x.c))}catch{}
      result.textContent=synced?'تم التحقق من حفظ '+valid.length+' حساب على الخادم · مستبعد '+plan.filter(x=>x.error).length:'الحفظ المحلي فقط مؤكد. تعذر التحقق من أرصدة التقرير، راجع الاتصال وأعد المعاينة';
    };
  }
  function hasAny(text, words){ const n=headerNorm(text); return words.some(w=>n.includes(headerNorm(w))); }
  function headerScore(row){
    const cells=(row||[]).map(x=>String(x??'')); let score=0;
    if(cells.some(c=>hasAny(c,['الرمز','كود العميل','رقم الحساب','accountcode','customer code','code']))) score+=2;
    if(cells.some(c=>hasAny(c,['الاسم','اسم العميل','العميل','customer name','name']))) score+=3;
    if(cells.some(c=>hasAny(c,['مندوب الحساب','اسم المندوب','المندوب','rep','salesman']))) score+=2;
    if(cells.some(c=>hasAny(c,['الرصيد','المديونية','balance','amount']))) score+=3;
    if(cells.some(c=>hasAny(c,['30 يوم','60 يوم','90 يوم','120 يوم','150 يوم','فوق 150','over 150','aging']))) score+=2;
    return score;
  }
  function findHeaderRow(rows){
    let best={idx:0,score:0};
    for(let i=0;i<Math.min(rows.length,30);i++){
      const score=headerScore(rows[i]||[]);
      if(score>best.score) best={idx:i,score};
    }
    return best.score>=5 ? best.idx : 0;
  }
  function indexByAliases(headers, aliases){
    const normalized=headers.map(headerNorm);
    for(const a of aliases){ const na=headerNorm(a); let i=normalized.findIndex(h=>h===na); if(i>=0) return i; }
    for(const a of aliases){ const na=headerNorm(a); let i=normalized.findIndex(h=>h.includes(na) || na.includes(h)); if(i>=0) return i; }
    return -1;
  }
  function detectColumns(headers){
    return {
      code:indexByAliases(headers,['الرمز','كود العميل','رقم الحساب','account_code','customer_code','erp_code','code']),
      name:indexByAliases(headers,['الاسم','اسم العميل','العميل','customer name','customer','name']),
      phone:indexByAliases(headers,['الجوال','رقم الجوال','الهاتف','phone','mobile']),
      city:indexByAliases(headers,['المدينة','city']),
      rep:indexByAliases(headers,['مندوب الحساب','المندوب','اسم المندوب','rep_name','rep_id','salesman','sales rep']),
      balance:indexByAliases(headers,['الرصيد','رصيد المديونية','المديونية','balance','debt_balance','amount']),
      d30:indexByAliases(headers,['30 يوم','0-30','0_30','aging_30','30']),
      d60:indexByAliases(headers,['60 يوم','31-60','31_60','aging_60','60']),
      d90:indexByAliases(headers,['90 يوم','61-90','61_90','aging_90','90']),
      d120:indexByAliases(headers,['120 يوم','91-120','91_120','aging_120','120']),
      d150:indexByAliases(headers,['150 يوم','121-150','121_150','aging_150','150']),
      over150:indexByAliases(headers,['فوق 150 يوم','اكثر من 150','أكثر من 150','over150','over 150','aging_over_150'])
    };
  }
  function normalizeRowsFromSheet(rows){
    rows=Array.isArray(rows)?rows:[];
    if(!rows.length) return {items:[], headerRow:0, headers:[]};
    const headerRow=findHeaderRow(rows);
    const headers=(rows[headerRow]||[]).map(x=>String(x??'').trim());
    const col=detectColumns(headers);
    const items=[];
    for(let r=headerRow+1;r<rows.length;r++){
      const row=rows[r]||[];
      if(!row.some(x=>String(x??'').trim())) continue;
      const name=clean(col.name>=0?row[col.name]:'');
      const phone=normalizePhone(col.phone>=0?row[col.phone]:'');
      const code=clean(col.code>=0?row[col.code]:'');
      if(!name && !phone && !code) continue;
      const city=clean(col.city>=0?row[col.city]:'') || 'جدة';
      const repRaw=clean(col.rep>=0?row[col.rep]:'');
      const balance=number(col.balance>=0?row[col.balance]:0);
      const item={
        rowNumber:r+1, name, phone, code, city, repRaw,
        rep_id:selectedRepFromUi(repRaw),
        balance,
        aging:{
          d30:number(col.d30>=0?row[col.d30]:0), d60:number(col.d60>=0?row[col.d60]:0), d90:number(col.d90>=0?row[col.d90]:0),
          d120:number(col.d120>=0?row[col.d120]:0), d150:number(col.d150>=0?row[col.d150]:0), over150:number(col.over150>=0?row[col.over150]:0)
        }
      };
      items.push(item);
    }
    return {items, headerRow:headerRow+1, headers, columns:col};
  }

  function similarName(a,b){ const x=norm(a), y=norm(b); if(!x||!y) return false; if(x===y) return true; return Math.min(x.length,y.length)>=5 && (x.includes(y)||y.includes(x)); }
  function findCustomer(row){
    const customers=store().customers||[];
    if(row.phone){ const hit=customers.find(c=>normalizePhone(c.phone)===row.phone); if(hit) return {customer:hit, reason:'نفس رقم الجوال'}; }
    if(row.code){ const hit=customers.find(c=>['account_code','customer_code','code','erp_code'].some(k=>clean(c[k])===row.code)); if(hit) return {customer:hit, reason:'نفس رمز الحساب'}; }
    if(row.name){ const exact=customers.find(c=>similarName(c.name,row.name) && (!c.city || !row.city || clean(c.city)===clean(row.city))); if(exact) return {customer:exact, reason:'اسم مشابه/مطابق في نفس المدينة'}; }
    return null;
  }
  function ageMeta(aging,balance){
    if(balance<0) return {code:'advance', label:'رصيد دائن / دفعة مقدمة', overdue:false};
    if(balance>0 && balance<500) return {code:'zeroed_small', label:'أقل من 500 ريال', overdue:false};
    if(number(aging.over150)>0) return {code:'over150',label:'أكثر من 150 يوم',overdue:true};
    if(number(aging.d150)>0) return {code:'121_150',label:'121–150 يوم',overdue:true};
    if(number(aging.d120)>0) return {code:'91_120',label:'91–120 يوم',overdue:true};
    if(number(aging.d90)>0) return {code:'61_90',label:'61–90 يوم',overdue:true};
    if(number(aging.d60)>0) return {code:'31_60',label:'31–60 يوم',overdue:true};
    if(number(aging.d30)>0) return {code:'0_30',label:'حتى 30 يوم',overdue:false};
    return {code:balance>0?'debt':'clear',label:balance>0?'مديونية بدون عمر':'لا توجد مديونية',overdue:false};
  }
  function applyDebt(customer,row,moveRep){
    const originalBalance=Number(row.balance);
    const zeroSmall=originalBalance!==0 && Math.abs(originalBalance)<500;
    if(originalBalance===0)row={...row,aging:{d30:0,d60:0,d90:0,d120:0,d150:0,over150:0}};
    const age=zeroSmall?{code:'zeroed_small',overdue:false}:ageMeta(row.aging,originalBalance);
    if(zeroSmall){
      customer.debt_zeroed_under_500_original=originalBalance;
      age.label='لا يوجد رصيد';
      row={...row,balance:0,aging:{d30:0,d60:0,d90:0,d120:0,d150:0,over150:0}};
    }else{
      delete customer.debt_zeroed_under_500_original;
    }
    customer.account_code=row.code || customer.account_code || customer.customer_code || '';
    customer.phone=customer.phone || row.phone || '';
    customer.city=customer.city || row.city || 'جدة';
    if(moveRep && row.rep_id){customer.rep_id=row.rep_id;customer.sales_rep_id=row.rep_id;}
    customer.debt_balance=Math.max(0,row.balance);
    customer.advance_balance=row.balance<0?Math.abs(row.balance):0;
    customer.account_balance_type=row.balance<0?'advance':row.balance>0?'debt':'clear';
    customer.aging_30=row.aging.d30; customer.aging_60=row.aging.d60; customer.aging_90=row.aging.d90;
    customer.aging_120=row.aging.d120; customer.aging_150=row.aging.d150; customer.aging_over_150=row.aging.over150;
    customer.debt_age_bucket=age.code; customer.debt_age_label=age.label; customer.debt_overdue=!!age.overdue;
    customer.debt_aging_updated_at=new Date().toISOString(); customer.debt_aging_source='smart_debt_import_v2';
    customer.updated_at=new Date().toISOString();
  }
  function addMissing(row){
    const s=store(); s.customers ||= [];
    const c={id:uid(),name:row.name||row.code||'عميل بدون اسم',phone:row.phone||'',city:row.city||'جدة',district:'',location:'',category:'عميل',status:'active',rep_id:row.rep_id||'',credit_limit:0,created_at:new Date().toISOString()};
    applyDebt(c,row,false); s.customers.push(c); return c;
  }
  function processItems(items){
    const policy=document.getElementById('debtDuplicatePolicy')?.value || 'conflict';
    const missingPolicy=document.getElementById('debtMissingPolicy')?.value || 'skip';
    let updated=0,moved=0,created=0,skipped=0; const conflicts=[], unmatched=[];
    (items||[]).forEach(row=>{
      if(!row.rep_id){ conflicts.push({row:row.rowNumber,name:row.name,phone:row.phone,oldRep:'-',newRep:'-',reason:'لا يوجد مندوب في الملف ولم يتم اختيار مندوب'}); skipped++; return; }
      const dup=findCustomer(row);
      if(!dup){
        if(missingPolicy==='create'){ addMissing(row); created++; }
        else { unmatched.push({row:row.rowNumber,name:row.name,phone:row.phone,rep_id:row.rep_id,balance:row.balance,reason:'لم يتم العثور على عميل مطابق'}); skipped++; }
        return;
      }
      const c=dup.customer; const oldRep=c.rep_id||''; const newRep=row.rep_id||oldRep;
      if(oldRep && newRep && oldRep!==newRep && policy!=='move'){
        conflicts.push({row:row.rowNumber,name:row.name||c.name,phone:row.phone||c.phone,existingName:c.name,oldRep,newRep,reason:dup.reason}); skipped++; return;
      }
      applyDebt(c,row,policy==='move' && oldRep!==newRep);
      if(oldRep!==c.rep_id) moved++; else updated++;
    });
    localStorage.setItem(RESULT_KEY,JSON.stringify({updated,moved,created,skipped,conflicts,unmatched,at:new Date().toISOString()}));
    saveNow();
    if(typeof renderAll==='function') renderAll();
    if(typeof renderCustomers==='function') renderCustomers();
    return {updated,moved,created,skipped,conflicts,unmatched};
  }
  function renderResult(out, meta){
    const box=document.getElementById('debtImportResult');
    const list=document.getElementById('debtImportConflicts');
    if(box) box.textContent=`تمت معالجة ملف الديون\nصف العناوين: ${meta.headerRow}\nالصفوف المقروءة: ${meta.itemsCount}\nالمحدّث: ${out.updated}\nالمنقول: ${out.moved}\nالمضاف: ${out.created}\nالمتجاهل: ${out.skipped}\nتعارضات المندوب: ${out.conflicts.length}\nغير مطابق: ${out.unmatched.length}`;
    let html='';
    if(out.conflicts.length){
      html += `<div class="panel import-conflict-panel"><h3 data-i18n="ui_28f1a626c47a">تعارضات المندوب</h3><p data-i18n="ui_529c0d958180">لم يتم تعديل هؤلاء حتى لا تختلط ديون ياسر مع عثمان أو العكس.</p><div class="table-wrap"><table><thead><tr><th data-i18n="ui_ae8adcc1e7fa">السطر</th><th data-i18n="ui_00384fb0d676">الاسم في الملف</th><th data-i18n="ui_0b6aa9453dfb">الجوال</th><th data-i18n="ui_aae2c837921a">موجود باسم</th><th data-i18n="ui_6dc5545baad1">المندوب الحالي</th><th data-i18n="ui_8a51335f30d4">المندوب المطلوب</th><th data-i18n="ui_c3b023d78238">السبب</th></tr></thead><tbody>${out.conflicts.slice(0,120).map(x=>`<tr><td>${esc(x.row)}</td><td>${esc(x.name||'-')}</td><td>${esc(x.phone||'-')}</td><td>${esc(x.existingName||'-')}</td><td>${esc(repNameById(x.oldRep))}</td><td>${esc(repNameById(x.newRep))}</td><td>${esc(x.reason)}</td></tr>`).join('')}</tbody></table></div></div>`;
    }
    if(out.unmatched.length){
      html += `<div class="panel import-conflict-panel"><h3 data-i18n="ui_c07a761a2d08">عملاء غير مطابقين</h3><p data-i18n="ui_5dba71a30e38">لم يتم العثور عليهم في العملاء. غيّر خيار "إذا العميل غير موجود" إلى إضافة عميل جديد إذا كنت تريد إضافتهم.</p><div class="table-wrap"><table><thead><tr><th data-i18n="ui_ae8adcc1e7fa">السطر</th><th data-i18n="ui_52ab09847cf8">الاسم</th><th data-i18n="ui_0b6aa9453dfb">الجوال</th><th data-i18n="ui_4059aaa08477">المندوب</th><th data-i18n="ui_f311da916aa5">الرصيد</th></tr></thead><tbody>${out.unmatched.slice(0,120).map(x=>`<tr><td>${esc(x.row)}</td><td>${esc(x.name||'-')}</td><td>${esc(x.phone||'-')}</td><td>${esc(repNameById(x.rep_id))}</td><td>${money(x.balance)}</td></tr>`).join('')}</tbody></table></div></div>`;
    }
    if(list) list.innerHTML=html || "<div class=\"import-ok\" data-i18n=\"ui_bd609e5a61e7\">لا توجد تعارضات.</div>";
  }

  window.openSmartDebtImport=function(){
    if(!canUse()) return alert('استيراد الديون متاح فقط لمدير النظام');
    const s=store(); s.reps ||= []; s.customers ||= [];
    const repOptions=(s.reps||[]).map(r=>`<option value="${esc(r.id)}">${esc(r.name)}</option>`).join('');
    const body=document.getElementById('modalBody')||window.modalBody;
    const m=document.getElementById('modal')||window.modal;
    if(!body || !m) return alert('تعذر فتح نافذة الاستيراد');
    body.innerHTML=`<h2>استيراد الديون ومتابعة العملاء</h2>
      <div class="import-help">لتقرير عمر آخر الدفعات من سهلي، ارفع الملف ثم راجع المعاينة. إذا لم يوجد رقم حساب، اختر المندوب لمطابقة الاسم الكامل ضمن عملائه فقط. اختر مندوبًا محددًا لتفعيل خيارات النقل والإضافة، وراجع الإجراء قبل الاعتماد. يُعرض الرصيد المدين أو الدائن الأقل من 500 ريال بصفر.</div>
      <div class="form-grid two">
        <label><span data-i18n="ui_3079c035153d">ربط الديون على المندوب
          </span><select id="debtImportTargetRep"><option value="file" data-i18n="ui_a7fb561bf572">حسب الملف / مندوب الحساب</option>${repOptions}</select>
        </label>
        <label><span data-i18n="ui_17f29615738d">سياسة تعارض المندوب
          </span><select id="debtDuplicatePolicy"><option value="conflict" data-i18n="ui_4bf64517565f">اعرض تعارض ولا تنقل</option><option value="move" data-i18n="ui_a91706fa428c">انقل العميل للمندوب المختار وحدث الدين</option></select>
        </label>
        <label><span data-i18n="ui_4b2a34df10c7">إذا العميل غير موجود
          </span><select id="debtMissingPolicy"><option value="skip" data-i18n="ui_36c8dea7e4bc">اعرضه كغير مطابق ولا تضيفه</option><option value="create" data-i18n="ui_51e5dbff9356">أضف عميل جديد على المندوب المختار</option></select>
        </label>
        <label><span data-i18n="ui_d800aa59e431">ملف الديون Excel / CSV
          </span><input id="smartDebtImportFile" type="file" accept=".xlsx,.xls,.csv">
        </label>
      </div>
      <div class="import-actions"><button class="import" onclick="runSmartDebtImportV2()" >قراءة الملف ومعاينة تقرير سهلي</button></div>
      <div id="debtImportResult" class="import-result">لم يتم الاستيراد بعد.</div>
      <div id="debtImportConflicts"></div>`;
    m.classList.remove('hidden');
  };
  window.runSmartDebtImportV2=function(){
    const file=document.getElementById('smartDebtImportFile')?.files?.[0] || document.getElementById('debtImportFile')?.files?.[0];
    const result=document.getElementById('debtImportResult');
    if(!canUse()||!file) return alert('اختر ملف الديون أولاً');
    if(result)result.textContent='جارٍ قراءة الملف…';
    readFileRows(file,(rows,err)=>{
      if(err){ if(result) result.textContent='خطأ: '+err; return; }
      if(!canUse())return;
      document.getElementById('debtImportConflicts').innerHTML='';
      try{
        const plan=sahliRows(rows);
        if(plan)return preview(plan,file,result,rows);
        if(rows.slice(0,30).some(row=>row.some(h=>/فاتور|دفع|سداد|payment|invoice/i.test(String(h)))) || !confirm('لم يتم اكتشاف تقرير سهلي. هل تريد تنفيذ استيراد أعمار الديون التقليدي الآن؟')){
          result.textContent='تحقق من أعمدة تاريخ وقيمة آخر فاتورة وآخر دفعة ورقم الحساب والرصيد';return;
        }
      }catch(e){result.textContent=e.message;return}
      const parsed=normalizeRowsFromSheet(rows);
      if(!parsed.items.length){ if(result) (window.JMSI18n?.setText || ((el,text)=>el.textContent=text))(result,'لم أستطع قراءة أي عميل من الملف. تأكد أن الملف يحتوي أعمدة الاسم/الرصيد أو الرمز/الرصيد.'); return; }
      const out=processItems(parsed.items);
      renderResult(out,{headerRow:parsed.headerRow,itemsCount:parsed.items.length});
    });
  };

  function injectButton(){
    if(!canUse()) return;
    const page=document.getElementById('customers'); if(!page) return;
    const head=page.querySelector('.page-head'); if(!head) return;
    let actions=head.querySelector('.head-actions'); if(!actions){ actions=document.createElement('div'); actions.className='head-actions'; head.appendChild(actions); }
    const ids=['jmsDebtAgingImportBtn','jmsSmartDebtImportBtn'];
    for(const id of ids){ const old=document.getElementById(id); if(old){ old.onclick=window.openSmartDebtImport; (window.JMSI18n?.setText || ((el,text)=>el.textContent=text))(old,'استيراد الديون الذكي V2'); old.style.display=''; } }
    if(!document.getElementById('jmsSmartDebtImportV2Btn')){
      const btn=document.createElement('button'); btn.id='jmsSmartDebtImportV2Btn'; btn.type='button'; btn.className='primary secondary'; (window.JMSI18n?.setText || ((el,text)=>el.textContent=text))(btn,'استيراد الديون الذكي V2'); btn.onclick=window.openSmartDebtImport; actions.appendChild(btn);
    }
  }
  function injectStyle(){
    if(document.getElementById('jmsSmartDebtImportV2Style')) return;
    const st=document.createElement('style'); st.id='jmsSmartDebtImportV2Style';
    st.textContent='.import-help{background:#f8fafc;border:1px solid #e2e8f0;padding:12px;border-radius:14px;margin:10px 0;line-height:1.8}.import-result{background:#0f172a;color:#fff;border-radius:14px;padding:12px;white-space:pre-wrap;margin-top:10px}.import-conflict-panel{margin-top:12px}.table-wrap{overflow:auto}.table-wrap table{width:100%;border-collapse:collapse}.table-wrap th,.table-wrap td{border-bottom:1px solid #e5e7eb;padding:8px;text-align:right;white-space:nowrap}.import-ok{padding:12px;border-radius:14px;background:#ecfdf5;border:1px solid #a7f3d0;color:#047857;margin-top:10px;font-weight:800}';
    document.head.appendChild(st);
  }
  function tick(){ injectStyle(); injectButton(); }
  window.addEventListener('load',()=>setTimeout(tick,500));
  setInterval(tick,1800);
})();
