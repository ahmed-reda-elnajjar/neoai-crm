-- Daily leads report (/daily): one row per lead that arrived in the last
-- p_days days (Cairo time), with who reached them first, how, and when,
-- everyone who texted/called them, and where they are now.
-- Managers only (owner / sales manager / marketing manager).
create or replace function public.crm_daily_report(p_days int default 30)
returns table (
  uid text,
  name text,
  phone text,
  track text,
  source text,
  created_at timestamptz,
  stage text,
  assigned_agent_name text,
  needs_followup boolean,
  followup_reason text,
  first_contact_at timestamptz,
  first_contact_by text,
  first_contact_kind text,
  handlers text[],
  sales_msgs int,
  calls int,
  customer_msgs int,
  ai_msgs int
)
language sql
stable
security definer
set search_path = ''
as $$
  with me as (
    select a.role from wa_bot.agents a where a.user_id = auth.uid()
  ),
  scope as (
    select l.*
    from wa_bot.leads l
    where exists (select 1 from me where me.role in ('owner', 'sales_manager', 'marketing_manager'))
      and l.created_at >= ((now() at time zone 'Africa/Cairo')::date - greatest(least(p_days, 366), 1) + 1)::timestamp
                          at time zone 'Africa/Cairo'
  ),
  touches as (
    -- Real salesperson contact: WhatsApp texts/files and logged phone calls
    -- (internal "__note__" notes don't count).
    select m.uid,
           m.created_at,
           case when coalesce(m.text, '') like '\_\_call\_\_%' then 'call' else 'text' end as kind,
           coalesce(
             nullif(m.sent_by_name, ''),
             ag.name,
             case when coalesce(m.text, '') like '\_\_call\_\_%'
                  then nullif(btrim(substring(m.text from '—\s*([^\n]+)\s*$')), '') end
           ) as who
    from wa_bot.messages m
    left join wa_bot.agents ag on ag.user_id = m.sent_by
    where m.role = 'sales'
      and coalesce(m.text, '') not like '\_\_note\_\_%'
      and m.uid in (select s.uid from scope s)
  ),
  firsts as (
    select distinct on (t.uid) t.uid, t.created_at, t.kind, t.who
    from touches t
    order by t.uid, t.created_at
  ),
  agg as (
    select t.uid,
           array_agg(distinct t.who) filter (where t.who is not null) as handlers,
           (count(*) filter (where t.kind = 'text'))::int as sales_msgs,
           (count(*) filter (where t.kind = 'call'))::int as calls
    from touches t
    group by t.uid
  ),
  convo as (
    select m.uid,
           -- the landing-page form arrives as a user message; it isn't the customer writing
           (count(*) filter (where m.role = 'user' and coalesce(m.text, '') not like '[طلب تسجيل من الموقع]%'))::int as customer_msgs,
           (count(*) filter (where m.role = 'model'))::int as ai_msgs
    from wa_bot.messages m
    where m.uid in (select s.uid from scope s)
    group by m.uid
  )
  select s.uid,
         s.name,
         coalesce(nullif(s.contact_phone, ''), s.phone),
         s.track,
         s.source,
         s.created_at,
         s.stage,
         a.name,
         coalesce(s.needs_followup, false),
         s.followup_reason,
         f.created_at,
         f.who,
         f.kind,
         coalesce(g.handlers, '{}'),
         coalesce(g.sales_msgs, 0),
         coalesce(g.calls, 0),
         coalesce(c.customer_msgs, 0),
         coalesce(c.ai_msgs, 0)
  from scope s
  left join wa_bot.agents a on a.user_id = s.assigned_agent
  left join firsts f on f.uid = s.uid
  left join agg g on g.uid = s.uid
  left join convo c on c.uid = s.uid
  order by s.created_at desc;
$$;

revoke all on function public.crm_daily_report(int) from public, anon;
grant execute on function public.crm_daily_report(int) to authenticated;
