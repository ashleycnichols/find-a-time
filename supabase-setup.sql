-- Find a time: database setup.
-- Paste this whole file into Supabase > SQL Editor > New query, then click Run.
-- It's safe to run more than once, and running it again keeps existing polls and answers.
--
-- How access works:
--   * Poll owners sign in with an emailed link. Only a signed-in owner can create polls,
--     see the list of their polls, and edit or delete them.
--   * Anyone with a poll's link can open it and add, edit or remove answers, like When2meet.
--     Without the link, nobody can list polls or read answers.
--   * Polls made before sign-in existed have no owner. Any signed-in creator sees the list of
--     unclaimed polls and can claim theirs (on trust). Once claimed, only the owner sees it listed.

create extension if not exists pgcrypto with schema extensions;

create table if not exists public.polls (
  id         text primary key check (char_length(id) between 6 and 32),
  title      text not null check (char_length(title) between 1 and 100),
  tz         text not null check (char_length(tz) <= 64),
  dates      text[] not null,
  start_min  int not null,
  end_min    int not null,
  step       int not null check (step in (15, 30, 60)),
  slots      bigint[] not null check (cardinality(slots) between 1 and 2000),
  created_at timestamptz not null default now()
);
alter table public.polls add column if not exists owner_id uuid references auth.users(id) on delete set null;
create index if not exists polls_owner_idx on public.polls (owner_id);

create table if not exists public.responses (
  poll_id    text not null references public.polls(id) on delete cascade,
  id         text not null check (char_length(id) <= 70),
  name       text not null check (char_length(name) between 1 and 60),
  tz         text check (char_length(tz) <= 64),
  slots      bigint[] not null default '{}' check (cardinality(slots) <= 2000),
  updated_at timestamptz not null default now(),
  primary key (poll_id, id)
);

-- Lock the tables down. The site reads and writes through the functions below.
alter table public.polls     enable row level security;
alter table public.responses enable row level security;
revoke all on public.polls     from anon, authenticated;
revoke all on public.responses from anon, authenticated;
grant select on public.polls to authenticated; -- owners list their own polls (policy below)

drop policy if exists "read polls"       on public.polls;
drop policy if exists "create polls"     on public.polls;
drop policy if exists "owners read their polls" on public.polls;
drop policy if exists "read responses"   on public.responses;
drop policy if exists "add responses"    on public.responses;
drop policy if exists "edit responses"   on public.responses;
drop policy if exists "remove responses" on public.responses;

create policy "owners read their polls" on public.polls
  for select to authenticated using (owner_id = auth.uid());

-- Manage keys and the admin password from before sign-in are no longer used.
drop table if exists private.poll_keys;
drop table if exists private.admin;

-- The old functions that used manage keys to edit polls, replaced by sign-in.
drop function if exists public.can_manage_poll(text, text);
drop function if exists public.create_poll(text, text, text, text[], int, int, int, bigint[], text);
drop function if exists public.update_poll(text, text, text, text[], int, int, int, bigint[], text);
drop function if exists public.delete_poll(text, text);

-- Anyone with the link: read one poll.
create or replace function public.get_poll(p_id text)
returns json
language sql stable security definer set search_path = ''
as $$
  select json_build_object(
    'id', p.id, 'title', p.title, 'tz', p.tz, 'dates', p.dates,
    'start_min', p.start_min, 'end_min', p.end_min, 'step', p.step, 'slots', p.slots,
    'created_at', p.created_at,
    'is_owner', p.owner_id is not null and p.owner_id = auth.uid(),
    'has_owner', p.owner_id is not null)
  from public.polls p where p.id = p_id;
$$;

-- Anyone with the link: read, add, change and remove answers on that poll.
create or replace function public.list_responses(p_poll text)
returns json
language sql stable security definer set search_path = ''
as $$
  select coalesce(json_agg(json_build_object(
    'id', r.id, 'name', r.name, 'tz', r.tz, 'slots', r.slots, 'updated_at', r.updated_at)
    order by r.updated_at), '[]'::json)
  from public.responses r where r.poll_id = p_poll;
$$;

create or replace function public.save_response(p_poll text, p_id text, p_name text, p_tz text, p_slots bigint[])
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not exists (select 1 from public.polls where id = p_poll) then
    raise exception 'This poll no longer exists';
  end if;
  insert into public.responses (poll_id, id, name, tz, slots, updated_at)
  values (p_poll, p_id, p_name, p_tz, coalesce(p_slots, '{}'), now())
  on conflict (poll_id, id) do update
    set name = excluded.name, tz = excluded.tz, slots = excluded.slots, updated_at = now();
end;
$$;

create or replace function public.delete_response(p_poll text, p_id text)
returns void
language sql security definer set search_path = ''
as $$
  delete from public.responses where poll_id = p_poll and id = p_id;
$$;

-- Signed-in owners only: create, change and delete their own polls.
create or replace function public.create_poll(
  p_id text, p_title text, p_tz text, p_dates text[],
  p_start int, p_end int, p_step int, p_slots bigint[])
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'Sign in to create a poll';
  end if;
  insert into public.polls (id, title, tz, dates, start_min, end_min, step, slots, owner_id)
  values (p_id, p_title, p_tz, p_dates, p_start, p_end, p_step, p_slots, auth.uid());
end;
$$;

create or replace function public.update_poll(
  p_id text, p_title text, p_tz text, p_dates text[],
  p_start int, p_end int, p_step int, p_slots bigint[])
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  update public.polls
     set title = p_title, tz = p_tz, dates = p_dates, start_min = p_start,
         end_min = p_end, step = p_step, slots = p_slots
   where id = p_id and owner_id = auth.uid();
  if not found then
    raise exception 'Only the person who made this poll can change it';
  end if;
end;
$$;

create or replace function public.delete_poll(p_id text)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  delete from public.polls where id = p_id and owner_id = auth.uid();
  if not found then
    raise exception 'Only the person who made this poll can delete it';
  end if;
end;
$$;

-- Signed-in creators: see polls nobody owns yet, and claim one as theirs (on trust).
create or replace function public.list_unclaimed_polls()
returns json
language sql stable security definer set search_path = ''
as $$
  select case when auth.uid() is null then '[]'::json else coalesce(json_agg(json_build_object(
    'id', p.id, 'title', p.title, 'dates', p.dates, 'created_at', p.created_at)
    order by p.created_at desc), '[]'::json) end
  from public.polls p where p.owner_id is null;
$$;

-- Returns 'claimed', 'already_yours', 'taken' (someone else claimed it first) or 'not_found'.
create or replace function public.claim_poll(p_id text)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_owner uuid;
begin
  if auth.uid() is null then
    raise exception 'Sign in to claim a poll';
  end if;
  select owner_id into v_owner from public.polls where id = p_id;
  if not found then return 'not_found'; end if;
  if v_owner = auth.uid() then return 'already_yours'; end if;
  if v_owner is not null then return 'taken'; end if;
  update public.polls set owner_id = auth.uid() where id = p_id and owner_id is null;
  return 'claimed';
end;
$$;

drop function if exists public.claim_poll(text, text);

revoke all on function public.get_poll(text) from public;
revoke all on function public.claim_poll(text) from public;
revoke all on function public.list_unclaimed_polls() from public;
revoke all on function public.list_responses(text) from public;
revoke all on function public.save_response(text, text, text, text, bigint[]) from public;
revoke all on function public.delete_response(text, text) from public;
revoke all on function public.create_poll(text, text, text, text[], int, int, int, bigint[]) from public;
revoke all on function public.update_poll(text, text, text, text[], int, int, int, bigint[]) from public;
revoke all on function public.delete_poll(text) from public;

grant execute on function public.get_poll(text) to anon, authenticated;
grant execute on function public.list_responses(text) to anon, authenticated;
grant execute on function public.save_response(text, text, text, text, bigint[]) to anon, authenticated;
grant execute on function public.delete_response(text, text) to anon, authenticated;
grant execute on function public.create_poll(text, text, text, text[], int, int, int, bigint[]) to authenticated;
grant execute on function public.update_poll(text, text, text, text[], int, int, int, bigint[]) to authenticated;
grant execute on function public.delete_poll(text) to authenticated;
grant execute on function public.claim_poll(text) to authenticated;
grant execute on function public.list_unclaimed_polls() to authenticated;
