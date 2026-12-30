-- Team -> Permissions (who sees a partner's inbox) and partner company logins read and
-- write through public.crm_partner_* functions, like the partner leads functions (#5).
-- The wa_bot schema is not exposed to the API, so the old direct calls failed silently:
-- access switches were not saved and partner logins could not be created.
-- Additive only. Server (service role) only.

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
alter table wa_bot.partner_access enable row level security;
alter table wa_bot.partner_users enable row level security;
revoke all on wa_bot.partner_access, wa_bot.partner_users from public, anon, authenticated;

create or replace function public.crm_partner_access_rows()
returns jsonb language sql stable security definer set search_path to ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('user_id', user_id, 'partner_slug', partner_slug, 'allowed', allowed)), '[]'::jsonb)
  from wa_bot.partner_access;
$$;

-- Returns ok | not_found | owner.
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

revoke all on function public.crm_partner_access_rows() from public, anon, authenticated;
revoke all on function public.crm_partner_set_access(uuid, text, boolean) from public, anon, authenticated;
revoke all on function public.crm_partner_users() from public, anon, authenticated;
revoke all on function public.crm_partner_user(uuid) from public, anon, authenticated;
revoke all on function public.crm_partner_user_add(uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.crm_partner_access_rows() to service_role;
grant execute on function public.crm_partner_set_access(uuid, text, boolean) to service_role;
grant execute on function public.crm_partner_users() to service_role;
grant execute on function public.crm_partner_user(uuid) to service_role;
grant execute on function public.crm_partner_user_add(uuid, text, text, text) to service_role;
