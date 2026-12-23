-- Material + feedback links per course session (shown and edited on /sessions).
-- course_id / session_n match src/lib/sessions.ts.
create table if not exists wa_bot.session_links (
  course_id text not null,
  session_n int not null,
  material_url text,
  feedback_url text,
  updated_by uuid,
  updated_at timestamptz not null default now(),
  primary key (course_id, session_n),
  check (material_url is null or material_url ~* '^https?://'),
  check (feedback_url is null or feedback_url ~* '^https?://')
);
alter table wa_bot.session_links enable row level security;
revoke all on wa_bot.session_links from public, anon, authenticated;

-- Everyone on the team can read.
create or replace function public.crm_session_links()
returns table (course_id text, session_n int, material_url text, feedback_url text)
language sql stable security definer set search_path to ''
as $$
  select l.course_id, l.session_n, l.material_url, l.feedback_url
  from wa_bot.session_links l
  where wa_bot.crm_role() is not null;
$$;
revoke all on function public.crm_session_links() from public, anon;
grant execute on function public.crm_session_links() to authenticated;

-- Owner and managers can edit. An empty value clears the link.
create or replace function public.crm_set_session_link(p_course_id text, p_session_n int, p_kind text, p_url text)
returns void
language plpgsql security definer set search_path to ''
as $$
declare v_url text := nullif(btrim(p_url), '');
begin
  if coalesce(wa_bot.crm_role() not in ('owner', 'sales_manager', 'marketing_manager'), true) then
    raise exception 'Not allowed';
  end if;
  if p_kind = 'material' then
    insert into wa_bot.session_links as l (course_id, session_n, material_url, updated_by)
    values (p_course_id, p_session_n, v_url, auth.uid())
    on conflict (course_id, session_n) do update
      set material_url = excluded.material_url, updated_by = excluded.updated_by, updated_at = now();
  elsif p_kind = 'feedback' then
    insert into wa_bot.session_links as l (course_id, session_n, feedback_url, updated_by)
    values (p_course_id, p_session_n, v_url, auth.uid())
    on conflict (course_id, session_n) do update
      set feedback_url = excluded.feedback_url, updated_by = excluded.updated_by, updated_at = now();
  else
    raise exception 'Unknown link kind: %', p_kind;
  end if;
end;
$$;
revoke all on function public.crm_set_session_link(text, int, text, text) from public, anon;
grant execute on function public.crm_set_session_link(text, int, text, text) to authenticated;

-- Feedback forms that already exist (Mentimeter).
insert into wa_bot.session_links (course_id, session_n, feedback_url) values
  ('ai-powered-marketing-lab', 1, 'https://form.menti.com/s/alwu84fko4zg'),
  ('ai-powered-marketing-lab', 2, 'https://form.menti.com/s/alhgg1kwqms9'),
  ('ai-powered-marketing-lab', 3, 'https://form.menti.com/s/aln68sm3mgmh'),
  ('ai-powered-marketing-lab', 4, 'https://form.menti.com/s/aldjkougj69r'),
  ('ai-powered-marketing-lab', 5, 'https://form.menti.com/s/alkfq8xj1g57'),
  ('ai-powered-marketing-lab', 6, 'https://form.menti.com/s/alazhh57gf41'),
  ('ai-powered-marketing-lab', 7, 'https://form.menti.com/s/alb6wivybzey'),
  ('ai-powered-marketing-lab', 8, 'https://form.menti.com/s/alj7wi4ab4kd'),
  ('ai-powered-marketing-lab-r2', 1, 'https://form.menti.com/s/alks1xwhwy3t'),
  ('ai-powered-marketing-lab-r2', 2, 'https://form.menti.com/s/alw71y2p19cw'),
  ('ai-powered-marketing-lab-r2', 3, 'https://form.menti.com/s/alof3wprze58'),
  ('ai-powered-marketing-lab-r2', 4, 'https://form.menti.com/s/alzqf5dqtyun'),
  ('ai-powered-marketing-lab-r2', 5, 'https://form.menti.com/s/alwxbridx8x3'),
  ('ai-powered-marketing-lab-r2', 6, 'https://form.menti.com/s/alsm76n2ms9y'),
  ('ai-powered-marketing-lab-r2', 7, 'https://form.menti.com/s/al2o6yhfcwx2'),
  ('ai-powered-marketing-lab-r2', 8, 'https://form.menti.com/s/aluzdrsu49tf'),
  ('ai-automation-lab', 1, 'https://form.menti.com/s/alanm5ezibwr'),
  ('ai-automation-lab', 2, 'https://form.menti.com/s/al5huezmdzdi'),
  ('ai-automation-lab', 3, 'https://form.menti.com/s/al4jswmqu3o8'),
  ('ai-automation-lab', 4, 'https://form.menti.com/s/alfoxafhyjnn')
on conflict (course_id, session_n) do nothing;
