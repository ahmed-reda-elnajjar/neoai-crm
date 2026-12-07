-- Follow-up board (/followup): per-lead sales activity in ONE query.
-- Without this function the page still works, it just reads each chat
-- separately (slower with many leads). Run once in Supabase → SQL Editor.
--
-- For every lead the caller can see (same scope as crm_list_leads):
--   sales_msgs        real WhatsApp messages sent by a salesperson (no notes, no call logs)
--   last_sales_msg_at the latest of those
--   sales_days        Cairo dates ('YYYY-MM-DD') a salesperson texted the customer
--   calls             [{at, note}] every logged phone call (the "__call__" notes)

create or replace function public.crm_lead_activity()
returns table (
  uid text,
  sales_msgs int,
  last_sales_msg_at timestamptz,
  sales_days text[],
  calls jsonb
)
language sql
stable
security definer
set search_path = public, wa_bot
as $$
  with me as (
    select w.role from public.crm_whoami() w limit 1
  ),
  scope as (
    select l.uid::text as uid
    from public.crm_list_leads() l
    -- Belt and braces: an agent only ever gets their own + unassigned leads,
    -- even though this function runs with elevated rights.
    where coalesce((select role from me), 'agent') in ('owner', 'sales_manager')
       or l.assigned_agent is null
       or l.assigned_agent::text = auth.uid()::text
  ),
  msgs as (
    select m.uid::text as uid,
           m.created_at,
           coalesce(m.text, '') as text,
           m.role::text as role,
           (coalesce(m.text, '') like '\_\_call\_\_%') as is_call,
           (m.role::text = 'sales'
              and coalesce(m.text, '') not like '\_\_call\_\_%'
              and coalesce(m.text, '') not like '\_\_note\_\_%') as is_text
    from wa_bot.messages m
    where m.uid::text in (select uid from scope)
  )
  select s.uid,
         count(*) filter (where m.is_text)::int,
         max(m.created_at) filter (where m.is_text),
         coalesce(array_agg(distinct to_char(m.created_at at time zone 'Africa/Cairo', 'YYYY-MM-DD'))
                    filter (where m.is_text), '{}'),
         coalesce(jsonb_agg(jsonb_build_object('at', m.created_at, 'note', btrim(substr(m.text, 9)))
                    order by m.created_at) filter (where m.is_call), '[]'::jsonb)
  from scope s
  left join msgs m on m.uid = s.uid
  group by s.uid;
$$;

revoke all on function public.crm_lead_activity() from public, anon;
grant execute on function public.crm_lead_activity() to authenticated;
