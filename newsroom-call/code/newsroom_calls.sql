-- Approval calls from the newsroom site: the site asks an editor by phone (ElevenLabs agent
-- "Newsroom Agent Call") before a story reaches the anchor screens. Every function checks the publish key.
--
-- Assumes, from the existing newsroom schema:
--   private.key_ok(p_key text) returns boolean      -- compares with a bcrypt-hashed publish key
--   public.anchor_stories(id bigint, title, text, model, created_at)
--   public.publish_story(p_key, p_text, p_model, p_title) returns bigint  -- inserts a story; anchors get it by Realtime
-- In your platform, replace these with your own key check and publish step.

create table public.newsroom_calls (
  id bigint generated always as identity primary key,
  callee text not null,                 -- the label of a server-side callee (never a phone number)
  callee_name text not null default '',
  title text not null default '',
  text text not null,
  model text not null default 'eleven_v4',
  conversation_id text,
  status text not null default 'starting'
    check (status in ('starting','ringing','in_call','processing','done','failed')),
  decision text check (decision is null or decision in ('approve','reject','hold')),
  note text,
  error text,
  story_id bigint references public.anchor_stories(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.newsroom_calls enable row level security;   -- no policies: reachable only through the functions below

create function public.newsroom_call_create(p_key text, p_callee text, p_callee_name text, p_title text, p_text text, p_model text)
returns bigint language plpgsql security definer set search_path = '' as $$
declare v_id bigint;
begin
  if not private.key_ok(p_key) then raise exception 'invalid publish key' using errcode = '28000'; end if;
  if coalesce(trim(p_text), '') = '' then raise exception 'empty story'; end if;
  if length(p_text) > 3000 then raise exception 'story longer than 3000 characters'; end if;
  insert into public.newsroom_calls (callee, callee_name, title, text, model)
  values (p_callee, coalesce(p_callee_name, ''), coalesce(p_title, ''), trim(p_text), coalesce(p_model, 'eleven_v4'))
  returning id into v_id;
  return v_id;
end $$;

create function public.newsroom_call_set(p_key text, p_id bigint, p_status text,
  p_conversation_id text default null, p_decision text default null, p_note text default null, p_error text default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not private.key_ok(p_key) then raise exception 'invalid publish key' using errcode = '28000'; end if;
  update public.newsroom_calls set
    status = coalesce(p_status, status),
    conversation_id = coalesce(p_conversation_id, conversation_id),
    decision = coalesce(p_decision, decision),
    note = coalesce(p_note, note),
    error = coalesce(p_error, error),
    updated_at = now()
  where id = p_id;
end $$;

create function public.newsroom_call_get(p_key text, p_id bigint)
returns json language plpgsql security definer set search_path = '' as $$
declare v json;
begin
  if not private.key_ok(p_key) then raise exception 'invalid publish key' using errcode = '28000'; end if;
  select row_to_json(c) into v from public.newsroom_calls c where c.id = p_id;
  return v;
end $$;

-- Sends an approved story to the anchors exactly once, however many times it is called.
create function public.newsroom_call_publish(p_key text, p_id bigint)
returns bigint language plpgsql security definer set search_path = '' as $$
declare c public.newsroom_calls; v_story bigint;
begin
  if not private.key_ok(p_key) then raise exception 'invalid publish key' using errcode = '28000'; end if;
  select * into c from public.newsroom_calls where id = p_id for update;
  if not found or c.decision is distinct from 'approve' then return null; end if;
  if c.story_id is not null then return c.story_id; end if;
  v_story := public.publish_story(p_key, c.text, c.model, c.title);
  update public.newsroom_calls set story_id = v_story, updated_at = now() where id = p_id;
  return v_story;
end $$;

revoke all on function public.newsroom_call_create(text,text,text,text,text,text) from public;
revoke all on function public.newsroom_call_set(text,bigint,text,text,text,text,text) from public;
revoke all on function public.newsroom_call_get(text,bigint) from public;
revoke all on function public.newsroom_call_publish(text,bigint) from public;
grant execute on function public.newsroom_call_create(text,text,text,text,text,text) to anon, authenticated;
grant execute on function public.newsroom_call_set(text,bigint,text,text,text,text,text) to anon, authenticated;
grant execute on function public.newsroom_call_get(text,bigint) to anon, authenticated;
grant execute on function public.newsroom_call_publish(text,bigint) to anon, authenticated;
