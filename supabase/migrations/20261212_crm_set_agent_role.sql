-- Team page: the owner changes a teammate's role (login and password untouched).
-- Run once in Supabase → SQL Editor. Only the service role (server) may call it;
-- the API route checks that the caller is the account owner first.
create or replace function public.crm_set_agent_role(p_user_id uuid, p_role text)
returns void
language plpgsql
security definer
set search_path = public, wa_bot
as $$
begin
  if p_role not in ('agent', 'sales_manager', 'marketing_manager') then
    raise exception 'Invalid role: %', p_role;
  end if;
  update wa_bot.agents set role = p_role
  where user_id = p_user_id and role <> 'owner';
end;
$$;

revoke all on function public.crm_set_agent_role(uuid, text) from public, anon, authenticated;
grant execute on function public.crm_set_agent_role(uuid, text) to service_role;
