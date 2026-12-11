import {requireRole,json,readBody,supabase} from './auth-utils.js';
export default async function handler(req,res){
  if(req.method!=='POST')return json(res,405,{error:'method_not_allowed'});
  if(!requireRole(req,['admin','sales']))return json(res,403,{error:'صلاحية الإدارة مطلوبة'});
  try{
    const {rep,from,to,accounts}=await readBody(req);
    const validDate=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
    if(typeof rep!=='string'||!validDate(from)||!validDate(to)||to<from||to>new Date(Date.now()+10800000).toISOString().slice(0,10)||!Array.isArray(accounts)||!accounts.length||
      !accounts.every(a=>a&&/^\d+$/.test(a.code)&&Array.isArray(a.receipts)&&a.receipts.every(p=>p&&validDate(p.date)&&p.date>=from&&p.date<=to&&Number.isFinite(p.amount)&&p.amount>0&&typeof p.ref==='string'))||
      new Set(accounts.map(a=>a.code)).size!==accounts.length)return json(res,400,{error:'راجع تواريخ الكشف ورموز الحسابات ومبالغ السندات.'});
    await supabase('rpc/jms_import_receipt_statement',{method:'POST',body:JSON.stringify({p_rep:rep,p_from:from,p_to:to,p_accounts:accounts})});
    return json(res,200,{ok:true});
  }catch(e){
    const code=String(e.message).match(/unmatched_account: (\d+)/)?.[1];
    return json(res,code?409:500,{error:code?'تعذرت مطابقة الحساب '+code+' مع المندوب.':'تعذر حفظ الكشف. أعد المحاولة.'});
  }
}
