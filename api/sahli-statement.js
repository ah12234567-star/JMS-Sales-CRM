import {requireRole,json,readBody,supabase} from './auth-utils.js';
export default async function handler(req,res){
  if(!['GET','POST'].includes(req.method))return json(res,405,{error:'method_not_allowed'});
  if(!requireRole(req,['admin','sales']))return json(res,403,{error:'صلاحية الإدارة مطلوبة'});
  try{
    if(req.method==='GET'){
      const rep=String(req.query?.rep||'');
      if(!rep)return json(res,400,{error:'اختر المندوب'});
      const records=await supabase('jms_rep_statement_reports?select=period_start,period_end,daily&rep=eq.'+encodeURIComponent(rep)+'&order=imported_at.desc&limit=1');
      return json(res,200,{report:records[0]||null});
    }
    let body=req.body??await readBody(req);
    if(typeof body==='string'||Buffer.isBuffer(body)){
      try{body=JSON.parse(String(body))}catch{body=null}
    }
    const {rep,from,to,accounts}=body||{};
    const invalid=error=>json(res,400,{error});
    const today=new Date(Date.now()+10800000).toISOString().slice(0,10);
    const validDate=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
    if(!body||!Object.keys(body).length)return invalid('لم تصل بيانات الكشف إلى الخادم. حدّث الصفحة واختر الملف مجددًا.');
    if(typeof rep!=='string'||!rep.trim())return invalid('اختر المندوب قبل الحفظ.');
    if(!validDate(from)||!validDate(to)||to<from)return invalid('فترة الكشف غير صالحة. راجع تاريخ البداية والنهاية.');
    if(to>today)return invalid('نهاية الكشف '+to+' بعد تاريخ اليوم '+today+'. حدّث الصفحة وأعد المعاينة حتى اليوم.');
    if(!Array.isArray(accounts)||!accounts.length)return invalid('لم تصل حسابات مطابقة للحفظ.');
    const seen=new Set(),hasSales=accounts.some(a=>a?.sales!==undefined);
    for(const [index,a] of accounts.entries()){
      if(!a||typeof a.code!=='string'||!/^\d+$/.test(a.code))return invalid('رمز الحساب غير صالح في البند '+(index+1));
      if(seen.has(a.code))return invalid('رمز حساب مكرر في الكشف '+a.code);
      seen.add(a.code);
      if(!Array.isArray(a.receipts)||(hasSales&&!Array.isArray(a.sales)))return invalid('بيانات الحركات ناقصة للحساب '+a.code);
      for(const [kind,items] of [['سند قبض',a.receipts],['فاتورة أو مرتجع',a.sales||[]]]){
        for(const [i,x] of items.entries()){
          const tag='الحساب '+a.code+' · '+kind+' رقم '+(i+1);
          if(!validDate(x?.date)||x.date<from||x.date>to)return invalid(tag+' · التاريخ غير صالح أو خارج الفترة');
          if(!Number.isFinite(x.amount)||x.amount<0||(items===a.receipts&&x.amount===0))return invalid(tag+' · المبلغ غير صالح');
          if(items===a.receipts?typeof x.ref!=='string':!['sale','return'].includes(x.kind))return invalid(tag+' · راجع نوع الحركة ورقم الوثيقة');
        }
      }
    }
    await supabase(hasSales?'rpc/jms_import_performance_statement':'rpc/jms_import_receipt_statement',{method:'POST',body:JSON.stringify({p_rep:rep,p_from:from,p_to:to,p_accounts:accounts})});
    if(hasSales){
      const saved=await supabase('jms_rep_statement_reports?select=period_start,period_end,imported_at&rep=eq.'+encodeURIComponent(rep)+'&order=imported_at.desc&limit=1');
      if(saved[0]?.period_start!==from||saved[0]?.period_end!==to)return json(res,409,{error:'تعذر التحقق من ظهور الكشف للفترة المحددة. حدّث التقرير قبل إعادة الاستيراد.'});
    }
    return json(res,200,{ok:true});
  }catch(e){
    const code=String(e.message).match(/unmatched_account: (\d+)/)?.[1];
    return json(res,code?409:500,{error:code?'تعذرت مطابقة الحساب '+code+' مع المندوب.':'تعذر حفظ الكشف. أعد المحاولة.'});
  }
}
