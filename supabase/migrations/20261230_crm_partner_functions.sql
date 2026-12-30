-- Partner pages (SmarThinkerz inbox, Partners, partner report, portal, Team -> Permissions)
-- read and write the bot's data through public.crm_partner_* functions, like the rest of the CRM.
-- Why: the wa_bot schema is not exposed to the Supabase API, so the old direct
-- .schema("wa_bot") calls failed ("Invalid schema: wa_bot") and every partner page showed 0.
-- Additive only: existing tables and data are not changed.
-- These functions run only with the server's service key: signed-in users and the public
-- cannot call them.

-- Tables the partner code expects (created only if missing).
create table if not exists wa_bot.partner_access (
  user_id uuid not null,
  partner_slug text not null check (partner_slug ~ '^[a-z0-9-]{2,40}$'),
  allowed boolean not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, partner_slug)
);
create table if not exists wa_bot.partner_users (
  user_id uuid primary key,
  partner_slug text not null check (partner_slug ~ '^[a-z0-9-]{2,40}$'),
  name text not null,
  email text not null,
  created_at timestamptz not null default now()
);
create table if not exists wa_bot.partner_contacts (
  partner_slug text not null check (partner_slug ~ '^[a-z0-9-]{2,40}$'),
  phone text not null check (phone ~ '^[1-9][0-9]{9,14}$'),
  email text not null check (length(email) <= 254),
  marketing_consent boolean not null default false,
  consent_text text,
  page text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (partner_slug, phone)
);
alter table wa_bot.partner_access enable row level security;
alter table wa_bot.partner_users enable row level security;
alter table wa_bot.partner_contacts enable row level security;
revoke all on wa_bot.partner_access, wa_bot.partner_users, wa_bot.partner_contacts from public, anon, authenticated;

-- Leads that came through a partner: their number was tagged from the partner's page, or the
-- bot's saved website registration mentions "ref=<slug>". "replied" = the customer wrote on
-- WhatsApp (anything other than the saved website form).
create or replace function public.crm_partner_leads(p_slug text, p_phones text[])
returns jsonb language sql stable security definer set search_path to ''
as $$
  with hit as (
    select l.uid, l.name, l.phone, l.contact_phone, l.track, l.stage, l.assigned_agent, l.created_at
    from wa_bot.leads l
    where p_slug ~ '^[a-z0-9-]{2,40}$'
      and (l.uid = any(coalesce(p_phones, '{}'))
        or l.phone = any(coalesce(p_phones, '{}'))
        or l.contact_phone = any(coalesce(p_phones, '{}'))
        or l.uid in (select m.uid from wa_bot.messages m
                     where m.role = 'user' and m.text ilike '%ref=' || p_slug || '%'))
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'uid', h.uid, 'name', h.name, 'phone', h.phone, 'contact_phone', h.contact_phone,
    'track', h.track, 'stage', h.stage, 'assigned_agent', h.assigned_agent,
    'assigned_agent_name', a.name, 'created_at', h.created_at,
    'replied', exists (select 1 from wa_bot.messages m
                       where m.uid = h.uid and m.role = 'user'
                         and m.text not like '[طلب تسجيل من الموقع]%')
  ) order by h.created_at desc), '[]'::jsonb)
  from hit h
  left join wa_bot.agents a on a.user_id = h.assigned_agent;
$$;

-- Who on the team may see which partner's section.
create or replace function public.crm_partner_access_rows()
returns jsonb language sql stable security definer set search_path to ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('user_id', user_id, 'partner_slug', partner_slug, 'allowed', allowed)), '[]'::jsonb)
  from wa_bot.partner_access;
$$;

-- Owner turns one staff member's access on or off. Returns ok | not_found | owner.
create or replace function public.crm_partner_set_access(p_user uuid, p_slug text, p_allowed boolean)
returns text language plpgsql security definer set search_path to ''
as $$
declare r text;
begin
  select a.role into r from wa_bot.agents a where a.user_id = p_user;
  if not found then return 'not_found'; end if;
  if r = 'owner' then return 'owner'; end if;
  insert into wa_bot.partner_access (user_id, partner_slug, allowed, updated_at)
  values (p_user, p_slug, p_allowed, now())
  on conflict (user_id, partner_slug) do update set allowed = excluded.allowed, updated_at = now();
  return 'ok';
end;
$$;

-- Partner company logins.
create or replace function public.crm_partner_users()
returns jsonb language sql stable security definer set search_path to ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('user_id', user_id, 'partner_slug', partner_slug,
    'name', name, 'email', email, 'created_at', created_at) order by created_at), '[]'::jsonb)
  from wa_bot.partner_users;
$$;

create or replace function public.crm_partner_user(p_user uuid)
returns jsonb language sql stable security definer set search_path to ''
as $$
  select jsonb_build_object('partner_slug', partner_slug, 'name', name, 'email', email)
  from wa_bot.partner_users where user_id = p_user;
$$;

create or replace function public.crm_partner_user_add(p_user uuid, p_slug text, p_name text, p_email text)
returns void language sql security definer set search_path to ''
as $$
  insert into wa_bot.partner_users (user_id, partner_slug, name, email) values (p_user, p_slug, p_name, p_email);
$$;

-- Email + "NeoAI's other offers" choice from a partner page. The latest form wins.
create or replace function public.crm_partner_contact_save(
  p_slug text, p_phone text, p_email text, p_marketing boolean, p_consent_text text, p_page text)
returns void language sql security definer set search_path to ''
as $$
  insert into wa_bot.partner_contacts (partner_slug, phone, email, marketing_consent, consent_text, page, updated_at)
  values (p_slug, p_phone, p_email, p_marketing, nullif(left(coalesce(p_consent_text, ''), 300), ''), left(coalesce(p_page, ''), 300), now())
  on conflict (partner_slug, phone) do update set
    email = excluded.email, marketing_consent = excluded.marketing_consent,
    consent_text = excluded.consent_text, page = excluded.page, updated_at = now();
$$;

create or replace function public.crm_partner_contacts(p_slug text)
returns jsonb language sql stable security definer set search_path to ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('phone', phone, 'email', email, 'marketing_consent', marketing_consent)), '[]'::jsonb)
  from wa_bot.partner_contacts where partner_slug = p_slug;
$$;

-- Server only.
do $$
declare f text;
begin
  foreach f in array array[
    'public.crm_partner_leads(text, text[])',
    'public.crm_partner_access_rows()',
    'public.crm_partner_set_access(uuid, text, boolean)',
    'public.crm_partner_users()',
    'public.crm_partner_user(uuid)',
    'public.crm_partner_user_add(uuid, text, text, text)',
    'public.crm_partner_contact_save(text, text, text, boolean, text, text)',
    'public.crm_partner_contacts(text)'
  ] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;
