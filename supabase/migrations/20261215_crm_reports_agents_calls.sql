-- Reports for the whole sales team + calls front and centre.
-- * crm_daily_report: managers see every lead; a sales agent sees ONLY
--   customers assigned to them or that they texted/called themselves.
--   Adds call_log (every call with its comment).
-- * crm_calls_report: every logged phone call between two Cairo dates with
--   its comment; a sales agent gets only the calls they logged.

-- Comment of a logged call: drops the "__call__" prefix and the "— name" signature.
create or replace function wa_bot.crm_call_note(p_text text)
returns text language sql immutable set search_path = '' as $$
  select nullif(btrim(regexp_replace(regexp_replace(coalesce(p_text, ''), '^__call__\s*', ''), '\n\s*—[^\n]*$', '')), '');
$$;

drop function if exists public.crm_daily_report(int);
create function public.crm_daily_report(p_days int default 30)
returns table (
  uid text, name text, phone text, track text, source text, created_at timestamptz, stage text,
  assigned_agent_name text, needs_followup boolean, followup_reason text,
  first_contact_at timestamptz, first_contact_by text, first_contact_kind text, handlers text[],
  sales_msgs int, calls int, customer_msgs int, ai_msgs int, call_log jsonb
)
language sql stable security definer set search_path = ''
as $$
  with me as (
    select a.user_id, a.role from wa_bot.agents a where a.user_id = auth.uid()
  ),
  scope as (
    select l.*
    from wa_bot.leads l
    join me on true
    where l.created_at >= ((now() at time zone 'Africa/Cairo')::date - greatest(least(p_days, 366), 1) + 1)::timestamp
                          at time zone 'Africa/Cairo'
      and (
        me.role in ('owner', 'sales_manager', 'marketing_manager')
        or (me.role = 'agent' and (
              l.assigned_agent = me.user_id
              or exists (select 1 from wa_bot.messages m
                         where m.uid = l.uid and m.role = 'sales' and m.sent_by = me.user_id)))
      )
  ),
  touches as (
    select m.uid, m.created_at,
           case when coalesce(m.text, '') like '\_\_call\_\_%' then 'call' else 'text' end as kind,
           coalesce(nullif(m.sent_by_name, ''), ag.name,
             case when coalesce(m.text, '') like '\_\_call\_\_%'
                  then nullif(btrim(substring(m.text from '—\s*([^\n]+)\s*$')), '') end) as who,
           m.text
    from wa_bot.messages m
    left join wa_bot.agents ag on ag.user_id = m.sent_by
    where m.role = 'sales'
      and coalesce(m.text, '') not like '\_\_note\_\_%'
      and m.uid in (select s.uid from scope s)
  ),
  firsts as (
    select distinct on (t.uid) t.uid, t.created_at, t.kind, t.who from touches t order by t.uid, t.created_at
  ),
  agg as (
    select t.uid,
           array_agg(distinct t.who) filter (where t.who is not null) as handlers,
           (count(*) filter (where t.kind = 'text'))::int as sales_msgs,
           (count(*) filter (where t.kind = 'call'))::int as calls,
           coalesce(jsonb_agg(jsonb_build_object('at', t.created_at, 'by', t.who, 'note', wa_bot.crm_call_note(t.text))
                     order by t.created_at) filter (where t.kind = 'call'), '[]'::jsonb) as call_log
    from touches t group by t.uid
  ),
  convo as (
    select m.uid,
           (count(*) filter (where m.role = 'user' and coalesce(m.text, '') not like '[طلب تسجيل من الموقع]%'))::int as customer_msgs,
           (count(*) filter (where m.role = 'model'))::int as ai_msgs
    from wa_bot.messages m where m.uid in (select s.uid from scope s) group by m.uid
  )
  select s.uid, s.name, coalesce(nullif(s.contact_phone, ''), s.phone), s.track, s.source, s.created_at, s.stage,
         a.name, coalesce(s.needs_followup, false), s.followup_reason,
         f.created_at, f.who, f.kind, coalesce(g.handlers, '{}'),
         coalesce(g.sales_msgs, 0), coalesce(g.calls, 0), coalesce(c.customer_msgs, 0), coalesce(c.ai_msgs, 0),
         coalesce(g.call_log, '[]'::jsonb)
  from scope s
  left join wa_bot.agents a on a.user_id = s.assigned_agent
  left join firsts f on f.uid = s.uid
  left join agg g on g.uid = s.uid
  left join convo c on c.uid = s.uid
  order by s.created_at desc;
$$;
revoke all on function public.crm_daily_report(int) from public, anon;
grant execute on function public.crm_daily_report(int) to authenticated;

create or replace function public.crm_calls_report(p_from date, p_to date)
returns table (uid text, lead_name text, stage text, track text, at timestamptz, by_id uuid, by_name text, note text)
language sql stable security definer set search_path = ''
as $$
  with me as (select a.user_id, a.role from wa_bot.agents a where a.user_id = auth.uid())
  select m.uid, l.name, l.stage, l.track, m.created_at, m.sent_by,
         coalesce(nullif(m.sent_by_name, ''), ag.name, nullif(btrim(substring(m.text from '—\s*([^\n]+)\s*$')), '')),
         wa_bot.crm_call_note(m.text)
  from wa_bot.messages m
  join wa_bot.leads l on l.uid = m.uid
  left join wa_bot.agents ag on ag.user_id = m.sent_by
  join me on true
  where m.role = 'sales'
    and coalesce(m.text, '') like '\_\_call\_\_%'
    and (p_to - p_from) between 0 and 400
    and m.created_at >= (p_from::timestamp at time zone 'Africa/Cairo')
    and m.created_at <  ((p_to + 1)::timestamp at time zone 'Africa/Cairo')
    and (
      me.role in ('owner', 'sales_manager', 'marketing_manager')
      or (me.role = 'agent' and m.sent_by = me.user_id)
    )
  order by m.created_at desc;
$$;
revoke all on function public.crm_calls_report(date, date) from public, anon;
grant execute on function public.crm_calls_report(date, date) to authenticated;
