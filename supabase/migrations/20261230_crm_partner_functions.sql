-- The API does not expose the wa_bot schema, so the CRM server reads and writes partner
-- data through these functions. Server (service role) only. Additive only.

-- Email + marketing choice from the partner's page. The latest form for a number wins.
create or replace function public.crm_partner_save_contact(
  p_slug text, p_phone text, p_email text, p_marketing boolean, p_consent_text text, p_page text)
returns void
language sql security definer set search_path to ''
as $$
  insert into wa_bot.partner_contacts as c (partner_slug, phone, email, marketing_consent, consent_text, page)
  values (p_slug, p_phone, p_email, coalesce(p_marketing, false), nullif(p_consent_text, ''), p_page)
  on conflict (partner_slug, phone) do update set
    email = excluded.email, marketing_consent = excluded.marketing_consent,
    consent_text = excluded.consent_text, page = excluded.page, updated_at = now();
$$;

create or replace function public.crm_partner_contacts(p_slug text)
returns table (phone text, email text, marketing_consent boolean)
language sql stable security definer set search_path to ''
as $$
  select c.phone, c.email, c.marketing_consent from wa_bot.partner_contacts c where c.partner_slug = p_slug;
$$;

-- Customers of one partner: their number was recorded from the partner's link, or the website
-- form saved on the customer carries "ref=<slug>".
-- "replied": they wrote to us on WhatsApp, not counting the form the bot saves in the chat.
-- One json value, so the API's row limit can't cut the list.
create or replace function public.crm_partner_leads(p_slug text, p_phones text[])
returns jsonb
language sql stable security definer set search_path to ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'uid', l.uid, 'name', l.name, 'phone', l.phone, 'contact_phone', l.contact_phone,
    'track', l.track, 'stage', l.stage, 'created_at', l.created_at, 'assigned_agent_name', a.name,
    'replied', exists (
      select 1 from wa_bot.messages m where m.uid = l.uid and m.role = 'user'
        and m.text not like '[طلب تسجيل من الموقع]%')
  )), '[]'::jsonb)
  from wa_bot.leads l
  left join wa_bot.agents a on a.user_id = l.assigned_agent
  where l.uid = any(p_phones) or l.phone = any(p_phones) or l.contact_phone = any(p_phones)
    or l.notes ~* ('[?&]ref=' || p_slug || '(\s|&|$)');
$$;

revoke all on function public.crm_partner_save_contact(text, text, text, boolean, text, text) from public, anon, authenticated;
revoke all on function public.crm_partner_contacts(text) from public, anon, authenticated;
revoke all on function public.crm_partner_leads(text, text[]) from public, anon, authenticated;
grant execute on function public.crm_partner_save_contact(text, text, text, boolean, text, text) to service_role;
grant execute on function public.crm_partner_contacts(text) to service_role;
grant execute on function public.crm_partner_leads(text, text[]) to service_role;
