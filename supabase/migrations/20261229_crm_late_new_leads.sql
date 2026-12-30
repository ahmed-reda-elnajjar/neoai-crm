-- New customers: one salesperson takes them, everyone else stops seeing them at once; and a
-- new customer nobody contacted for half an hour is offered to the whole team, first press wins.
-- Additive, except crm_claim_lead, which keeps its behaviour and also locks the customer and
-- takes the same person's other unowned records.

alter table wa_bot.leads add column if not exists claimed_at timestamptz; -- last "خده ليا" on a late customer
alter table wa_bot.crm_settings
  add column if not exists late_minutes int not null default 30 check (late_minutes between 0 and 600), -- 0 = off
  add column if not exists work_from int not null default 10 check (work_from between 0 and 23),
  add column if not exists work_to int not null default 18 check (work_to between 1 and 24);

-- One person can have two records (website form + WhatsApp). Same rule as leadPhone() in src/lib/phone.ts.
create or replace function wa_bot.crm_person(p_phone text, p_uid text, p_contact text)
returns text language sql immutable set search_path to ''
as $$
  select case when p_phone ~ '^[1-9]\d{9,14}$' then p_phone
              when p_uid ~ '^[1-9]\d{9,14}$' then p_uid
              when p_contact ~ '^[1-9]\d{9,14}$' then p_contact
              else p_uid end;
$$;

-- Minutes between two instants that fall in working hours (Cairo; Friday is off).
create or replace function wa_bot.crm_work_minutes(p_a timestamptz, p_b timestamptz, p_from int, p_to int)
returns numeric language sql stable set search_path to ''
as $$
  select coalesce(sum(greatest(0, extract(epoch from
      least(p_b, (d + make_interval(hours => p_to)) at time zone 'Africa/Cairo')
      - greatest(p_a, (d + make_interval(hours => p_from)) at time zone 'Africa/Cairo')) / 60)), 0)
  from generate_series((p_a at time zone 'Africa/Cairo')::date::timestamp,
                       (p_b at time zone 'Africa/Cairo')::date::timestamp, interval '1 day') d
  where extract(dow from d) <> 5;
$$;

-- New customers (last 2 days) that no salesperson called or wrote to within late_minutes of
-- arriving, or of reaching their current salesperson. One row per person.
create or replace function wa_bot.crm_late_list()
returns table (uid text, person text, agent uuid, minutes int)
language sql stable security definer set search_path to ''
as $$
  with s as (select * from wa_bot.crm_settings where id and late_minutes > 0),
  people as (
    select l.uid, wa_bot.crm_person(l.phone, l.uid, l.contact_phone) as person, l.stage
    from wa_bot.leads l
  ),
  fresh as (
    select distinct on (p.person) l.uid, p.person, l.assigned_agent, l.followup_at,
      greatest(l.created_at, l.claimed_at,
               (select max(t.created_at) from wa_bot.lead_transfers t where t.uid = l.uid)) as since
    from wa_bot.leads l join people p on p.uid = l.uid
    where l.created_at > now() - interval '2 days' and coalesce(l.track, '') !~* 'free event'
    order by p.person, (l.assigned_agent is null), l.created_at
  )
  select f.uid, f.person, f.assigned_agent, floor(w.m)::int
  from fresh f
  cross join s
  cross join lateral (select wa_bot.crm_work_minutes(f.since, now(), s.work_from, s.work_to) as m) w
  left join wa_bot.agents a on a.user_id = f.assigned_agent
  where w.m >= s.late_minutes
    and (f.followup_at is null or f.followup_at <= now()) -- an agreed time is not late
    and (case when f.assigned_agent is null then s.assign_mode = 'first_reply' else a.role = 'agent' end)
    and not exists (select 1 from people p where p.person = f.person and p.stage in ('confirmed', 'lost'))
    and not exists (
      select 1 from people p join wa_bot.messages m on m.uid = p.uid
      where p.person = f.person and m.role = 'sales' and coalesce(m.text, '') not like '\_\_note\_\_%');
$$;

-- What the salespeople are shown. No phone number: it appears after "خده ليا".
create or replace function public.crm_late_leads()
returns table (uid text, name text, track text, minutes int, mine boolean, owner_name text)
language sql stable security definer set search_path to ''
as $$
  select x.uid, l.name, l.track, x.minutes, x.agent is not distinct from auth.uid(), a.name
  from wa_bot.crm_late_list() x
  join wa_bot.leads l on l.uid = x.uid
  left join wa_bot.agents a on a.user_id = x.agent
  where wa_bot.crm_role() = 'agent'
  order by x.minutes desc, x.uid;
$$;

-- "خده ليا" / first reply. Same rules as before, plus: the person's lock makes two salespeople
-- wait for each other, and their other unowned records move with them.
create or replace function public.crm_claim_lead(p_uid text)
returns text language plpgsql security definer set search_path to ''
as $function$
declare v_me wa_bot.agents; v_owner uuid; v_name text; v_person text;
begin
  select * into v_me from wa_bot.agents where user_id = auth.uid();
  if not found or v_me.role = 'marketing_manager' then raise exception 'not allowed'; end if;
  if v_me.role in ('owner','sales_manager') then
    if not exists (select 1 from wa_bot.leads where uid = p_uid) then raise exception 'customer not found'; end if;
    return v_me.name;
  end if;
  select wa_bot.crm_person(phone, uid, contact_phone) into v_person from wa_bot.leads where uid = p_uid;
  if not found then raise exception 'customer not found'; end if;
  perform pg_advisory_xact_lock(hashtext('crm_person:' || v_person));
  select assigned_agent into v_owner from wa_bot.leads where uid = p_uid for update;
  if v_owner is null and wa_bot.crm_assign_mode() = 'first_reply' then
    update wa_bot.leads set assigned_agent = v_me.user_id, updated_at = now()
     where assigned_agent is null
       and (uid = p_uid or wa_bot.crm_person(phone, uid, contact_phone) = v_person);
    v_owner := v_me.user_id;
  end if;
  if v_owner is distinct from v_me.user_id then
    select name into v_name from wa_bot.agents where user_id = v_owner;
    raise exception 'taken by %', coalesce(v_name, 'another teammate');
  end if;
  return v_me.name;
end; $function$;

-- "خده ليا" on a late customer: the first salesperson to press owns it, even if it was with a
-- colleague. Not late any more (someone pressed first, or called) -> the normal claim rules.
create or replace function public.crm_take_late_lead(p_uid text)
returns text language plpgsql security definer set search_path to ''
as $$
declare v_me wa_bot.agents; v_owner uuid; v_person text;
begin
  select * into v_me from wa_bot.agents where user_id = auth.uid();
  if not found or v_me.role <> 'agent' then raise exception 'not allowed'; end if;
  select wa_bot.crm_person(phone, uid, contact_phone) into v_person from wa_bot.leads where uid = p_uid;
  if not found then raise exception 'customer not found'; end if;
  perform pg_advisory_xact_lock(hashtext('crm_person:' || v_person));
  select assigned_agent into v_owner from wa_bot.leads where uid = p_uid for update;
  if not exists (select 1 from wa_bot.crm_late_list() x where x.uid = p_uid) then
    return public.crm_claim_lead(p_uid);
  end if;
  update wa_bot.leads set assigned_agent = v_me.user_id, claimed_at = now(), updated_at = now()
   where uid = p_uid
      or (wa_bot.crm_person(phone, uid, contact_phone) = v_person
          and (assigned_agent is null or assigned_agent = v_owner));
  return v_me.name;
end; $$;

-- Which of these customers the caller can no longer open (a colleague took them).
create or replace function public.crm_gone(p_uids text[])
returns setof text language sql stable security definer set search_path to ''
as $$
  select u from unnest(p_uids[1:300]) u where not wa_bot.crm_can_see(u);
$$;

-- Tell every open screen the moment a customer changes hands. Never blocks the change itself.
create or replace function wa_bot.lead_transfers_broadcast()
returns trigger language plpgsql security definer set search_path to ''
as $$
begin
  begin
    perform realtime.send(jsonb_build_object('uid', new.uid, 'to', new.to_agent), 'moved', 'crm-leads', true);
  exception when others then null;
  end;
  return null;
end; $$;
drop trigger if exists lead_transfers_broadcast on wa_bot.lead_transfers;
create trigger lead_transfers_broadcast after insert on wa_bot.lead_transfers
  for each row execute function wa_bot.lead_transfers_broadcast();

drop policy if exists crm_leads_listen on realtime.messages;
create policy crm_leads_listen on realtime.messages for select to authenticated
  using (realtime.topic() = 'crm-leads' and wa_bot.crm_role() in ('owner', 'sales_manager', 'agent'));

-- Owner setting (Team page).
create or replace function public.crm_late_rule()
returns json language sql stable security definer set search_path to ''
as $$
  select json_build_object('minutes', late_minutes, 'from', work_from, 'to', work_to)
  from wa_bot.crm_settings where id and wa_bot.crm_role() = 'owner';
$$;
create or replace function public.crm_set_late_rule(p_minutes int, p_from int, p_to int)
returns void language plpgsql security definer set search_path to ''
as $$
begin
  if wa_bot.crm_role() is distinct from 'owner' then raise exception 'owner only'; end if;
  if p_from >= p_to then raise exception 'bad hours'; end if;
  update wa_bot.crm_settings set late_minutes = p_minutes, work_from = p_from, work_to = p_to, updated_at = now() where id;
end; $$;

revoke all on function wa_bot.crm_late_list(), wa_bot.lead_transfers_broadcast() from public, anon, authenticated;
revoke all on function public.crm_late_leads(), public.crm_take_late_lead(text), public.crm_gone(text[]),
  public.crm_late_rule(), public.crm_set_late_rule(int, int, int) from public, anon;
grant execute on function public.crm_late_leads(), public.crm_take_late_lead(text), public.crm_gone(text[]),
  public.crm_late_rule(), public.crm_set_late_rule(int, int, int) to authenticated;
