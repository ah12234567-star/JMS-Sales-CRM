create table public.jms_rep_statement_reports(
  rep text not null, period_start date not null, period_end date not null,
  daily jsonb not null, imported_at timestamptz not null default now(),
  primary key(rep,period_start,period_end)
);
alter table public.jms_rep_statement_reports enable row level security;
revoke all on public.jms_rep_statement_reports from public,anon,authenticated;
grant select,insert,update on public.jms_rep_statement_reports to service_role;
create function public.jms_import_performance_statement(p_rep text,p_from date,p_to date,p_accounts jsonb)
returns integer language plpgsql set search_path=public,pg_temp as $$
declare matched integer; report jsonb;
begin
  matched:=jms_import_receipt_statement(p_rep,p_from,p_to,p_accounts);
  if exists(select 1 from jsonb_array_elements(p_accounts) a where jsonb_typeof(a->'sales') is distinct from 'array') then raise exception 'missing_sales'; end if;
  with movements as (
    select a->>'code' code,x->>'date' as "day",'receipt' kind,(x->>'amount')::numeric amount
    from jsonb_array_elements(p_accounts) a cross join lateral jsonb_array_elements(a->'receipts') x
    union all
    select a->>'code',x->>'date',x->>'kind',(x->>'amount')::numeric
    from jsonb_array_elements(p_accounts) a cross join lateral jsonb_array_elements(a->'sales') x
  ), daily as (
    select code,day,coalesce(sum(amount) filter(where kind='sale'),0) gross,
      coalesce(sum(amount) filter(where kind='return'),0) as "returns",
      coalesce(sum(amount) filter(where kind='receipt'),0) paid,
      count(*) filter(where kind='sale') invoices,count(*) filter(where kind='receipt') receipts,
      count(*) filter(where kind='return') return_count
    from movements group by code,day
  ) select coalesce(jsonb_agg(to_jsonb(daily) order by day,code),'[]'::jsonb) into report from daily;
  insert into jms_rep_statement_reports(rep,period_start,period_end,daily) values(p_rep,p_from,p_to,report)
    on conflict(rep,period_start,period_end) do update set daily=excluded.daily,imported_at=now();
  return matched;
end $$;
revoke all on function public.jms_import_performance_statement(text,date,date,jsonb) from public,anon,authenticated;
grant execute on function public.jms_import_performance_statement(text,date,date,jsonb) to service_role;
