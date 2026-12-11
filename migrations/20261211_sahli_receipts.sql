create table public.jms_sahli_receipt_history (
  rep text not null, code text not null, coverage datemultirange not null,
  receipts jsonb not null, primary key(rep,code)
);
alter table public.jms_sahli_receipt_history enable row level security;
revoke all on public.jms_sahli_receipt_history from public, anon, authenticated;
grant select, insert, update on public.jms_sahli_receipt_history to service_role;

create function public.jms_import_receipt_statement(p_rep text,p_from date,p_to date,p_accounts jsonb)
returns integer language plpgsql set search_path=public,pg_temp as $$
declare acc jsonb; period datemultirange; matched integer; processed integer:=0;
begin
  if p_from is null or p_to is null or p_from>p_to or p_to>(now() at time zone 'Asia/Riyadh')::date or jsonb_typeof(p_accounts)<>'array' then
    raise exception 'invalid_period';
  end if;
  period:=datemultirange(daterange(p_from,p_to,'[]'));
  perform pg_advisory_xact_lock(hashtextextended('receipt-import:'||p_rep,0));
  for acc in select value from jsonb_array_elements(p_accounts) order by value->>'code' loop
    select count(*) into matched from jms_customers where data->>'rep_id'=p_rep and data->>'account_code'=acc->>'code' and coalesce(data->>'status','')<>'deleted' and coalesce(data->>'deleted_at','')='' and coalesce(data->>'deleted','false')<>'true';
    if matched<>1 then raise exception 'unmatched_account: %',acc->>'code'; end if;
    if exists(select 1 from jsonb_array_elements(acc->'receipts') x where (x->>'date')::date not between p_from and p_to or (x->>'amount')::numeric<=0) then raise exception 'invalid_receipt'; end if;
    insert into jms_sahli_receipt_history as h values(p_rep,acc->>'code',period,acc->'receipts')
    on conflict(rep,code) do update set coverage=h.coverage+excluded.coverage,
      receipts=coalesce((select jsonb_agg(x order by ord) from jsonb_array_elements(h.receipts) with ordinality t(x,ord)
        where (x->>'date')::date not between p_from and p_to),'[]'::jsonb)||excluded.receipts;
    processed:=processed+1;
  end loop;
  return processed;
end $$;
revoke all on function public.jms_import_receipt_statement(text,date,date,jsonb) from public,anon,authenticated;
grant execute on function public.jms_import_receipt_statement(text,date,date,jsonb) to service_role;

create function public.jms_receipt_summary() returns jsonb language sql stable set search_path=public,pg_temp as $$
with ranges as (select rep,max(upper(coverage)-1) as cutoff from jms_sahli_receipt_history group by rep)
select coalesce(jsonb_agg(jsonb_build_object('rep',h.rep,'code',h.code,'asof',r.cutoff,
  'complete',h.coverage @> daterange(r.cutoff-29,r.cutoff,'[]'),'amount30',p.total,'last',p.latest)), '[]'::jsonb)
from jms_sahli_receipt_history h join ranges r using(rep)
cross join lateral (select coalesce(sum((x->>'amount')::numeric) filter(where (x->>'date')::date between r.cutoff-29 and r.cutoff),0) total,
 (array_agg(x order by x->>'date' desc,ord desc))[1] latest
 from jsonb_array_elements(h.receipts) with ordinality a(x,ord)) p
$$;
revoke all on function public.jms_receipt_summary() from public,anon,authenticated;
grant execute on function public.jms_receipt_summary() to service_role;
