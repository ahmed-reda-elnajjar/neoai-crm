-- "شغلي النهارده": each salesperson's plan for the day, with a fixed time per customer.
-- Additive only: nothing that existed before is changed.
create table if not exists wa_bot.day_plan (
  day date not null,
  agent_id uuid not null references wa_bot.agents(user_id) on delete cascade,
  person_key text not null,          -- phone, so a customer with two records is one task
  uid text not null,
  kind text not null check (kind in ('reply','new','pay','warm','due','old','event')),
  slot_at timestamptz not null,
  created_at timestamptz not null default now(),
  primary key (day, agent_id, person_key)
);
alter table wa_bot.day_plan enable row level security;
revoke all on wa_bot.day_plan from public, anon, authenticated;

-- Today's plan: your own, or everyone's for managers.
create or replace function public.crm_day_plan(p_day date)
returns setof wa_bot.day_plan
language sql stable security definer set search_path to ''
as $$
  select p.* from wa_bot.day_plan p
  where p.day = p_day and wa_bot.crm_role() in ('owner', 'sales_manager', 'agent')
    and (wa_bot.crm_is_manager() or p.agent_id = auth.uid())
  order by p.agent_id, p.slot_at;
$$;
revoke all on function public.crm_day_plan(date) from public, anon;
grant execute on function public.crm_day_plan(date) to authenticated;

-- Saves a plan once per person per day; a second call the same day changes nothing,
-- so the times stay fixed.
create or replace function public.crm_save_day_plan(p_agent uuid, p_items jsonb)
returns integer
language plpgsql security definer set search_path to ''
as $$
declare v_day date := (now() at time zone 'Africa/Cairo')::date; v_n int;
begin
  if coalesce(not (wa_bot.crm_is_manager() or (wa_bot.crm_role() = 'agent' and p_agent = auth.uid())), true) then
    raise exception 'not allowed';
  end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) > 40 then raise exception 'bad plan'; end if;
  perform pg_advisory_xact_lock(hashtext('day_plan:' || p_agent::text));
  if exists (select 1 from wa_bot.day_plan where day = v_day and agent_id = p_agent) then return 0; end if;
  insert into wa_bot.day_plan (day, agent_id, person_key, uid, kind, slot_at)
  select v_day, p_agent, i->>'key', l.uid, i->>'kind', (i->>'at')::timestamptz
  from jsonb_array_elements(p_items) i
  join wa_bot.leads l on l.uid = i->>'uid' and (l.assigned_agent = p_agent or l.assigned_agent is null)
  where ((i->>'at')::timestamptz at time zone 'Africa/Cairo')::date = v_day
  on conflict do nothing;
  get diagnostics v_n = row_count;
  return v_n;
end; $$;
revoke all on function public.crm_save_day_plan(uuid, jsonb) from public, anon;
grant execute on function public.crm_save_day_plan(uuid, jsonb) to authenticated;

-- Salespeople, and whether they logged a call in the last 14 days (new unassigned chats
-- are only shared between those).
create or replace function public.crm_today_team()
returns table (user_id uuid, name text, active boolean, open_leads bigint)
language sql stable security definer set search_path to ''
as $$
  select a.user_id, a.name, exists (
    select 1 from wa_bot.messages m where m.sent_by = a.user_id and m.role = 'sales'
      and m.text like '\_\_call\_\_%' and m.created_at > now() - interval '14 days'),
    (select count(*) from wa_bot.leads l where l.assigned_agent = a.user_id and l.stage not in ('confirmed', 'lost'))
  from wa_bot.agents a
  where a.role = 'agent' and wa_bot.crm_role() in ('owner', 'sales_manager', 'agent')
  order by a.name;
$$;
revoke all on function public.crm_today_team() from public, anon;
grant execute on function public.crm_today_team() to authenticated;

-- Per customer: who wrote last, and did they ask about price or payment since our last touch.
-- A "touch" is a logged call or a message from a salesperson; notes don't count.
create or replace function public.crm_today_signals()
returns table (uid text, last_customer_at timestamptz, last_customer_text text,
               last_touch_at timestamptz, last_touch_by text, first_touch_today timestamptz, asks_price boolean)
language sql stable security definer set search_path to ''
as $$
  with scope as (
    select l.uid from wa_bot.leads l
    join wa_bot.agents a on a.user_id = auth.uid()
    where a.role in ('owner', 'sales_manager')
       or (a.role = 'agent' and (l.assigned_agent = a.user_id
           or (l.assigned_agent is null and wa_bot.crm_assign_mode() = 'first_reply')))
  ),
  m as (
    select x.uid, x.role, x.created_at, coalesce(x.text, '') as text, x.sent_by_name
    from wa_bot.messages x join scope s on s.uid = x.uid
    where (x.role = 'sales' and coalesce(x.text, '') not like '\_\_note\_\_%')
       or (x.role = 'user' and coalesce(x.text, '') not like '[طلب تسجيل من الموقع]%'
                           and coalesce(x.text, '') not like 'مرحباً NeoAI، سجلت%')
  ),
  touch as (
    select t.uid, max(t.created_at) as last_at,
           (array_agg(t.sent_by_name order by t.created_at desc))[1] as last_by,
           min(t.created_at) filter (where t.created_at >= (now() at time zone 'Africa/Cairo')::date::timestamp at time zone 'Africa/Cairo') as first_today
    from m t where t.role = 'sales' group by t.uid
  ),
  cust as (
    select c.uid, max(c.created_at) as last_at,
           (array_agg(left(c.text, 240) order by c.created_at desc))[1] as last_text,
           bool_or(c.text ~* '(سعر|بكام|بكم|تكلف|الدفع|ادفع|أدفع|تقسيط|قسط|احجز|أحجز|خصم|price|cost)'
                   and (t.last_at is null or c.created_at > t.last_at)) as price
    from m c left join touch t on t.uid = c.uid where c.role = 'user' group by c.uid
  )
  select s.uid, c.last_at, c.last_text, t.last_at, t.last_by, t.first_today, coalesce(c.price, false)
  from scope s left join touch t on t.uid = s.uid left join cust c on c.uid = s.uid
  order by s.uid;
$$;
revoke all on function public.crm_today_signals() from public, anon;
grant execute on function public.crm_today_signals() to authenticated;
