-- Lets the Sales Inbox delete a message a salesperson sent by mistake
-- (voice note, file, text). Run once in Supabase → SQL Editor.
-- Only role = 'sales' messages, only in chats the caller can see
-- (owner / sales manager: all; agent: their own + unassigned).
-- Returns the deleted message's text (so the app can remove its attachment),
-- or NULL when nothing was deleted.

create or replace function public.crm_delete_sales_message(p_id bigint)
returns text
language plpgsql
volatile
security definer
set search_path = public, wa_bot
as $$
declare
  v_role text;
  v_text text;
begin
  if auth.uid() is null then
    return null;
  end if;
  select w.role into v_role from public.crm_whoami() w limit 1;

  delete from wa_bot.messages m
  where m.id = p_id
    and m.role::text = 'sales'
    and m.uid::text in (
      select l.uid::text
      from public.crm_list_leads() l
      where coalesce(v_role, 'agent') in ('owner', 'sales_manager')
         or l.assigned_agent is null
         or l.assigned_agent::text = auth.uid()::text
    )
  returning coalesce(m.text, '') into v_text;

  return v_text;
end;
$$;

revoke all on function public.crm_delete_sales_message(bigint) from public, anon;
grant execute on function public.crm_delete_sales_message(bigint) to authenticated;
