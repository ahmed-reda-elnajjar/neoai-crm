-- Email and marketing choice from a partner's registration page (e.g. SmarThinkerz).
-- One row per partner + phone; a new registration with the same number replaces it.
-- Additive only: nothing that existed before is changed.
create table if not exists wa_bot.partner_contacts (
  partner_slug text not null check (partner_slug ~ '^[a-z0-9-]{2,40}$'),
  phone text not null check (phone ~ '^[1-9][0-9]{9,14}$'),
  email text not null check (length(email) <= 254),
  marketing_consent boolean not null default false,  -- NeoAI's other courses and offers
  consent_text text,                                 -- the exact sentence that was ticked
  page text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (partner_slug, phone)
);
-- Read and written only by the server (service role).
alter table wa_bot.partner_contacts enable row level security;
revoke all on wa_bot.partner_contacts from public, anon, authenticated;
grant select, insert, update, delete on wa_bot.partner_contacts to service_role;
