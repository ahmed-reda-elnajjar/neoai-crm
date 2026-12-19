-- Partner companies (e.g. Smart Thinkerz) that market NeoAI courses with their own
-- registration link: https://neoai.us.com/courses/<course>?ref=<slug>
--
-- How a lead is tied to a partner:
--   1) The website form remembers ?ref=<slug> and, on submit, sends it with the phone
--      number to the CRM (/api/partner/track) -> wa_bot.lead_partners.
--   2) Fallback: the website registration message the bot stores in the chat
--      mentions "ref=<slug>".
-- Each partner gets a private page /partner/<access_key> with numbers and statuses
-- only (no names, phones or chats). Partners never get a Supabase login.
--
-- Run once in Supabase -> SQL Editor.

create table if not exists wa_bot.partners (
  slug        text primary key check (slug ~ '^[a-z0-9-]{2,40}$'),
  name        text not null,
  access_key  text not null unique default replace(gen_random_uuid()::text, '-', ''),
  active      boolean not null default true,
  created_at  timestamptz not null default now()
);

create table if not exists wa_bot.lead_partners (
  phone       text primary key,            -- digits with country code, e.g. 2010xxxxxxxx
  partner     text not null references wa_bot.partners(slug) on update cascade,
  page        text,
  created_at  timestamptz not null default now()
);

alter table wa_bot.partners      enable row level security;
alter table wa_bot.lead_partners enable row level security;
-- No policies: only the server (service role) and the functions below read them.
revoke all on wa_bot.partners, wa_bot.lead_partners from anon, authenticated;

insert into wa_bot.partners (slug, name)
values ('smarthinkerz', 'Smart Thinkerz Academy')
on conflict (slug) do nothing;

-- uid -> partner slug for every lead that came through a partner.
create or replace function wa_bot.lead_partner_map()
returns table (uid text, partner text)
language sql
stable
security definer
set search_path = ''
as $$
  select distinct on (l.uid) l.uid, x.partner
  from wa_bot.leads l
  join lateral (
    select lp.partner, 1 as pri, lp.created_at
    from wa_bot.lead_partners lp
    where lp.phone in (l.uid, coalesce(l.phone, ''), coalesce(l.contact_phone, ''))
    union all
    select p.slug, 2, m.created_at
    from wa_bot.messages m
    join wa_bot.partners p on m.text ilike '%ref=' || p.slug || '%'
    where m.uid = l.uid and m.role = 'user'
      and coalesce(m.text, '') like '[طلب تسجيل من الموقع]%'
  ) x on true
  order by l.uid, x.pri, x.created_at;
$$;
revoke all on function wa_bot.lead_partner_map() from public, anon, authenticated;

-- For the CRM (Leads page): managers see which partner each lead came from.
create or replace function public.crm_lead_partners()
returns table (uid text, partner_slug text, partner_name text)
language sql
stable
security definer
set search_path = ''
as $$
  select m.uid, p.slug, p.name
  from wa_bot.lead_partner_map() m
  join wa_bot.partners p on p.slug = m.partner
  where exists (
    select 1 from wa_bot.agents a
    where a.user_id = auth.uid() and a.role in ('owner', 'sales_manager', 'marketing_manager')
  );
$$;
revoke all on function public.crm_lead_partners() from public, anon;
grant execute on function public.crm_lead_partners() to authenticated;

-- For the partner's own page. Server-only (service role); returns nothing for a wrong key.
create or replace function public.crm_partner_report(p_key text)
returns table (partner_name text, created_at timestamptz, course text, stage text)
language sql
stable
security definer
set search_path = ''
as $$
  select p.name, l.created_at, nullif(l.track, ''), l.stage
  from wa_bot.partners p
  join wa_bot.lead_partner_map() m on m.partner = p.slug
  join wa_bot.leads l on l.uid = m.uid
  where p.access_key = p_key and p.active
  order by l.created_at desc;
$$;
revoke all on function public.crm_partner_report(text) from public, anon, authenticated;
grant execute on function public.crm_partner_report(text) to service_role;

create or replace function public.crm_partner_name(p_key text)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select name from wa_bot.partners where access_key = p_key and active;
$$;
revoke all on function public.crm_partner_name(text) from public, anon, authenticated;
grant execute on function public.crm_partner_name(text) to service_role;

-- Owner's list of partners and their private page keys (Leads page).
create or replace function public.crm_list_partners()
returns table (slug text, name text, access_key text, active boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select p.slug, p.name,
         case when exists (select 1 from wa_bot.agents a where a.user_id = auth.uid() and a.role = 'owner')
              then p.access_key end,
         p.active
  from wa_bot.partners p
  where exists (
    select 1 from wa_bot.agents a
    where a.user_id = auth.uid() and a.role in ('owner', 'sales_manager', 'marketing_manager')
  )
  order by p.created_at;
$$;
revoke all on function public.crm_list_partners() from public, anon;
grant execute on function public.crm_list_partners() to authenticated;

-- Website form -> CRM: remember which partner sent this phone number. Server-only.
-- Keeps the first partner that brought the number.
create or replace function public.crm_track_partner_lead(p_ref text, p_phone text, p_page text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from wa_bot.partners where slug = p_ref and active) then
    return false;
  end if;
  insert into wa_bot.lead_partners (phone, partner, page)
  values (p_phone, p_ref, left(p_page, 300))
  on conflict (phone) do nothing;
  return true;
end;
$$;
revoke all on function public.crm_track_partner_lead(text, text, text) from public, anon, authenticated;
grant execute on function public.crm_track_partner_lead(text, text, text) to service_role;

-- CRM "Partners" page (owner + managers): every lead that came through a partner.
create or replace function public.crm_partner_leads()
returns table (
  uid text, partner_slug text, partner_name text, name text, phone text, track text,
  stage text, assigned_agent_name text, created_at timestamptz, attributed_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select l.uid, p.slug, p.name, l.name,
         coalesce(nullif(l.contact_phone, ''), nullif(l.phone, ''), l.uid),
         l.track, l.stage, a.name, l.created_at,
         (select min(lp.created_at) from wa_bot.lead_partners lp
           where lp.phone in (l.uid, coalesce(l.phone, ''), coalesce(l.contact_phone, '')))
  from wa_bot.lead_partner_map() m
  join wa_bot.partners p on p.slug = m.partner
  join wa_bot.leads l on l.uid = m.uid
  left join wa_bot.agents a on a.user_id = l.assigned_agent
  where exists (
    select 1 from wa_bot.agents me
    where me.user_id = auth.uid() and me.role in ('owner', 'sales_manager', 'marketing_manager')
  )
  order by l.created_at desc;
$$;
revoke all on function public.crm_partner_leads() from public, anon;
grant execute on function public.crm_partner_leads() to authenticated;
