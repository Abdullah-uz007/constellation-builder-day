-- Constellation database.
-- Run this once in the SQL editor of a new Supabase project. It creates the tables, the security
-- rules and the functions the app calls, and turns on Realtime for the people table.


-- Tags must be 1 to 24 characters each -----------------------------------------------------------
create or replace function public.tags_ok(t text[]) returns boolean
language sql immutable as $$
  select coalesce(bool_and(char_length(x) between 1 and 24), false) from unnest(t) as x
$$;


-- Everyone on the map ---------------------------------------------------------------------------
create table public.people (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 40),
  tags text[] not null check (cardinality(tags) between 1 and 3),
  find_me text check (find_me is null or char_length(find_me) <= 60),
  is_demo boolean not null default false, -- marked seeded demo rows during the build
  created_at timestamptz not null default now(),
  constraint people_tags_short check (public.tags_ok(tags))
);

-- The public can read the map and add people. There is no update or delete policy,
-- so nobody can change or remove anyone directly.
alter table public.people enable row level security;
create policy "anyone can read" on public.people for select to anon, authenticated using (true);
create policy "anyone can add" on public.people for insert to anon, authenticated with check (true);

-- Realtime: push every insert and delete on people to the browsers.
alter publication supabase_realtime add table public.people;


-- Private tables: no public access at all, only the functions below can use them ---------------
create table public.person_keys (
  person_id uuid primary key references public.people(id) on delete cascade,
  key text not null -- a random secret the browser keeps in localStorage
);
alter table public.person_keys enable row level security;
revoke all on public.person_keys from anon, authenticated;

create table public.likes (
  from_id uuid not null references public.people(id) on delete cascade,
  to_id uuid not null references public.people(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (from_id, to_id)
);
alter table public.likes enable row level security;
revoke all on public.likes from anon, authenticated;


-- Functions the app calls (supabase.rpc) ---------------------------------------------------------

-- Add a person and remember the secret key of the device that added them.
create or replace function public.add_person(p_name text, p_tags text[], p_find_me text, p_key text)
returns public.people language plpgsql security definer set search_path = public as $$
declare r public.people;
begin
  if p_key is null or length(p_key) < 20 then raise exception 'bad key'; end if;
  insert into public.people(name, tags, find_me) values (p_name, p_tags, nullif(trim(p_find_me), '')) returning * into r;
  insert into public.person_keys(person_id, key) values (r.id, p_key);
  return r;
end $$;

-- Remove a person, only with their key. Returns false if the key is wrong.
create or replace function public.delete_person(p_id uuid, p_key text)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  delete from public.people p using public.person_keys k
  where p.id = p_id and k.person_id = p_id and k.key = p_key;
  return found;
end $$;

-- Swipe right on someone. Returns true when they already swiped right on you: a match.
create or replace function public.like_person(p_from uuid, p_key text, p_to uuid)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.person_keys where person_id = p_from and key = p_key) then
    raise exception 'not you';
  end if;
  if p_from = p_to then return false; end if;
  insert into public.likes(from_id, to_id) values (p_from, p_to) on conflict do nothing;
  return exists (select 1 from public.likes where from_id = p_to and to_id = p_from);
end $$;

-- Your mutual matches, only with your key.
create or replace function public.my_matches(p_id uuid, p_key text)
returns setof public.people language sql security definer set search_path = public as $$
  select p.* from public.people p
  where exists (select 1 from public.person_keys k where k.person_id = p_id and k.key = p_key)
    and exists (select 1 from public.likes a where a.from_id = p_id and a.to_id = p.id)
    and exists (select 1 from public.likes b where b.from_id = p.id and b.to_id = p_id);
$$;

revoke execute on function public.add_person(text, text[], text, text) from public;
revoke execute on function public.delete_person(uuid, text) from public;
revoke execute on function public.like_person(uuid, text, uuid) from public;
revoke execute on function public.my_matches(uuid, text) from public;
grant execute on function public.add_person(text, text[], text, text) to anon, authenticated;
grant execute on function public.delete_person(uuid, text) to anon, authenticated;
grant execute on function public.like_person(uuid, text, uuid) to anon, authenticated;
grant execute on function public.my_matches(uuid, text) to anon, authenticated;
