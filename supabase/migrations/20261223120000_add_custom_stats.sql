-- Custom stats: ranked lists a user defines and orders by hand (e.g. "Top 10 riffs").
--
-- * custom_stats         one list: a name, what it holds, and how many places it has
-- * custom_stat_entries  what's on the list, either ranked or on the bench
-- * stats_layouts        the order of the sections on a user's stats page
--
-- Friends can read lists, ranked entries and the layout. The bench stays private.

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table public.custom_stats (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  entry_type text not null,
  size integer not null default 10,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint custom_stats_name_nonempty check (char_length(trim(name)) > 0),
  constraint custom_stats_name_length check (char_length(name) <= 80),
  constraint custom_stats_entry_type_check check (entry_type in ('moment', 'song', 'album', 'artist')),
  constraint custom_stats_size_range check (size between 1 and 100),
  -- Target for the entries' foreign key below.
  constraint custom_stats_id_entry_type_unique unique (id, entry_type)
);

create index custom_stats_user_id_idx on public.custom_stats (user_id);

create trigger custom_stats_set_updated_at
before update on public.custom_stats
for each row execute function public.set_updated_at();

create table public.custom_stat_entries (
  id uuid primary key default gen_random_uuid(),
  custom_stat_id uuid not null,
  entry_type text not null,
  -- Moments, songs and albums point into the library and are removed with the album.
  user_saved_album_id uuid references public.user_saved_albums(id) on delete cascade,
  track_number integer,
  -- Artists aren't rows in this schema, so they're stored by name.
  artist_name text,
  label text,
  start_seconds integer,
  end_seconds integer,
  note text not null default '',
  is_benched boolean not null default false,
  -- Order within the ranked list or within the bench. Gaps are fine; rank is the row's place in line.
  sort_order integer not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- Includes entry_type so entries always match their list, and so a list's type
  -- can't be changed while it has entries.
  constraint custom_stat_entries_stat_fkey
    foreign key (custom_stat_id, entry_type) references public.custom_stats (id, entry_type) on delete cascade,
  constraint custom_stat_entries_note_length check (char_length(note) <= 2000),
  constraint custom_stat_entries_label_length check (label is null or char_length(label) <= 120),
  constraint custom_stat_entries_track_positive check (track_number is null or track_number > 0),
  constraint custom_stat_entries_item_check check (
    case entry_type
      when 'artist' then artist_name is not null and char_length(trim(artist_name)) > 0
        and user_saved_album_id is null and track_number is null
      when 'album' then user_saved_album_id is not null and track_number is null and artist_name is null
      else user_saved_album_id is not null and track_number is not null and artist_name is null
    end
  ),
  constraint custom_stat_entries_moment_check check (
    case when entry_type = 'moment'
      then label is not null and char_length(trim(label)) > 0
        and start_seconds is not null and end_seconds is not null
        and start_seconds >= 0 and end_seconds > start_seconds
      else label is null and start_seconds is null and end_seconds is null
    end
  )
);

create index custom_stat_entries_custom_stat_id_idx on public.custom_stat_entries (custom_stat_id);
create index custom_stat_entries_user_saved_album_id_idx on public.custom_stat_entries (user_saved_album_id);

create trigger custom_stat_entries_set_updated_at
before update on public.custom_stat_entries
for each row execute function public.set_updated_at();

create table public.stats_layouts (
  user_id uuid primary key references auth.users(id) on delete cascade,
  -- Section keys in display order: 'albums', 'songs', ..., 'custom:<custom_stats.id>'.
  -- Unknown keys are ignored and missing ones are appended by the app.
  section_order text[] not null default '{}',
  updated_at timestamptz not null default now(),
  constraint stats_layouts_section_order_length check (cardinality(section_order) <= 1000)
);

create trigger stats_layouts_set_updated_at
before update on public.stats_layouts
for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Row level security
-- ---------------------------------------------------------------------------

create function public.is_friend_of_current_user(other_user_id uuid)
returns boolean
language sql
stable
set search_path = public
as $$
  select exists (
    select 1
    from public.friendships
    where (user_id = auth.uid() and friend_user_id = other_user_id)
       or (friend_user_id = auth.uid() and user_id = other_user_id)
  );
$$;

alter table public.custom_stats enable row level security;
alter table public.custom_stat_entries enable row level security;
alter table public.stats_layouts enable row level security;

create policy "custom_stats_all_own"
on public.custom_stats for all to authenticated
using (auth.uid() = user_id)
with check (auth.uid() = user_id);

create policy "custom_stats_select_friend"
on public.custom_stats for select to authenticated
using (public.is_friend_of_current_user(user_id));

create policy "custom_stat_entries_all_own"
on public.custom_stat_entries for all to authenticated
using (
  exists (select 1 from public.custom_stats s where s.id = custom_stat_id and s.user_id = auth.uid())
)
with check (
  exists (select 1 from public.custom_stats s where s.id = custom_stat_id and s.user_id = auth.uid())
  and (
    user_saved_album_id is null
    or exists (select 1 from public.user_saved_albums usa where usa.id = user_saved_album_id and usa.user_id = auth.uid())
  )
);

create policy "custom_stat_entries_select_friend"
on public.custom_stat_entries for select to authenticated
using (
  not is_benched
  and exists (
    select 1 from public.custom_stats s
    where s.id = custom_stat_id and public.is_friend_of_current_user(s.user_id)
  )
);

create policy "stats_layouts_all_own"
on public.stats_layouts for all to authenticated
using (auth.uid() = user_id)
with check (auth.uid() = user_id);

create policy "stats_layouts_select_friend"
on public.stats_layouts for select to authenticated
using (public.is_friend_of_current_user(user_id));

-- ---------------------------------------------------------------------------
-- Changes that touch several entries at once. Each locks the list first, so
-- two tabs can't overfill it. They run as the caller, so the policies above apply.
-- ---------------------------------------------------------------------------

-- Adds an entry at the last open rank, or at the end of the bench when the list is full.
create function public.add_custom_stat_entry(
  p_custom_stat_id uuid,
  p_user_saved_album_id uuid default null,
  p_track_number integer default null,
  p_artist_name text default null,
  p_label text default null,
  p_start_seconds integer default null,
  p_end_seconds integer default null,
  p_note text default ''
)
returns table (entry_id uuid, benched boolean)
language plpgsql
set search_path = public
as $$
declare
  stat public.custom_stats;
  goes_to_bench boolean;
begin
  select * into stat from public.custom_stats where id = p_custom_stat_id and user_id = auth.uid() for update;
  if not found then
    raise exception 'This custom stat no longer exists.';
  end if;

  select count(*) >= stat.size into goes_to_bench
  from public.custom_stat_entries e
  where e.custom_stat_id = stat.id and not e.is_benched;

  return query
  insert into public.custom_stat_entries as inserted (
    custom_stat_id, entry_type, user_saved_album_id, track_number, artist_name,
    label, start_seconds, end_seconds, note, is_benched, sort_order
  )
  values (
    stat.id, stat.entry_type, p_user_saved_album_id, p_track_number, p_artist_name,
    p_label, p_start_seconds, p_end_seconds, coalesce(p_note, ''), goes_to_bench,
    (
      select coalesce(max(e.sort_order), 0) + 1
      from public.custom_stat_entries e
      where e.custom_stat_id = stat.id and e.is_benched = goes_to_bench
    )
  )
  returning inserted.id, inserted.is_benched;
end;
$$;

-- Replaces the whole order. Both arrays together must name every entry exactly once.
create function public.set_custom_stat_order(p_custom_stat_id uuid, p_ranked uuid[], p_bench uuid[])
returns void
language plpgsql
set search_path = public
as $$
declare
  stat public.custom_stats;
  given integer := cardinality(p_ranked) + cardinality(p_bench);
  existing integer;
  updated integer;
begin
  select * into stat from public.custom_stats where id = p_custom_stat_id and user_id = auth.uid() for update;
  if not found then
    raise exception 'This custom stat no longer exists.';
  end if;
  if cardinality(p_ranked) > stat.size then
    raise exception 'This list only has % places.', stat.size;
  end if;

  select count(*) into existing from public.custom_stat_entries where custom_stat_id = stat.id;

  update public.custom_stat_entries e
  set is_benched = o.benched, sort_order = o.place
  from (
    select id, false as benched, place::integer from unnest(p_ranked) with ordinality as r(id, place)
    union all
    select id, true, place::integer from unnest(p_bench) with ordinality as b(id, place)
  ) o
  where e.id = o.id and e.custom_stat_id = stat.id;
  get diagnostics updated = row_count;

  if given is distinct from existing or updated <> existing then
    raise exception 'This list changed somewhere else. Reload to see the latest version.';
  end if;
end;
$$;

-- Renames, resizes or retypes a list. When it shrinks, entries past the new size
-- move to the front of the bench in the same order.
create function public.update_custom_stat(p_custom_stat_id uuid, p_name text, p_entry_type text, p_size integer)
returns void
language plpgsql
set search_path = public
as $$
declare
  bench_start integer;
begin
  update public.custom_stats
  set name = p_name, entry_type = p_entry_type, size = p_size
  where id = p_custom_stat_id and user_id = auth.uid();
  if not found then
    raise exception 'This custom stat no longer exists.';
  end if;

  select coalesce(min(sort_order), 1) into bench_start
  from public.custom_stat_entries
  where custom_stat_id = p_custom_stat_id and is_benched;

  update public.custom_stat_entries e
  set is_benched = true, sort_order = bench_start - 1 - (r.total - r.place)
  from (
    select id,
      (row_number() over (order by sort_order, id))::integer as place,
      (count(*) over ())::integer as total
    from public.custom_stat_entries
    where custom_stat_id = p_custom_stat_id and not is_benched
  ) r
  where e.id = r.id and r.place > p_size;
end;
$$;

-- ---------------------------------------------------------------------------
-- Removing albums. Album-based entries go through the foreign key; artist entries
-- go when the user's last album by that artist does.
-- ---------------------------------------------------------------------------

-- Same rule as extractArtistNames in src/lib/db/reviewsData.ts.
create function public.album_artist_names(artist_name text, metadata jsonb)
returns text[]
language sql
immutable
set search_path = public
as $$
  select coalesce(
    (
      select array_agg(name #>> '{}')
      from jsonb_array_elements(
        case when jsonb_typeof(metadata -> 'artists') = 'array' then metadata -> 'artists' else '[]'::jsonb end
      ) as name
      where jsonb_typeof(name) = 'string'
    ),
    array[artist_name]
  );
$$;

create function public.user_has_artist(p_user_id uuid, p_artist_name text, p_except_saved_album_id uuid)
returns boolean
language sql
stable
set search_path = public
as $$
  select exists (
    select 1
    from public.user_saved_albums usa
    join public.albums a on a.id = usa.album_id
    where usa.user_id = p_user_id
      and usa.id <> p_except_saved_album_id
      and p_artist_name = any (public.album_artist_names(a.artist_name, a.metadata))
  );
$$;

-- Security definer: deleting an account cascades here as the auth service's role,
-- which has no access to these tables.
create function public.remove_orphaned_artist_entries()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  delete from public.custom_stat_entries e
  using public.custom_stats s
  where s.id = e.custom_stat_id
    and s.user_id = old.user_id
    and e.entry_type = 'artist'
    and not public.user_has_artist(old.user_id, e.artist_name, old.id);
  return null;
end;
$$;

create trigger user_saved_albums_remove_artist_entries
after delete on public.user_saved_albums
for each row execute function public.remove_orphaned_artist_entries();

-- What removing an album would take off the caller's lists, for the confirmation dialog.
create function public.custom_stat_entries_lost_with_album(p_user_saved_album_id uuid)
returns table (stat_name text, entry_count integer)
language sql
stable
set search_path = public
as $$
  select s.name, count(*)::integer
  from public.custom_stats s
  join public.custom_stat_entries e on e.custom_stat_id = s.id
  where s.user_id = auth.uid()
    and (
      e.user_saved_album_id = p_user_saved_album_id
      or (
        e.entry_type = 'artist'
        and not public.user_has_artist(auth.uid(), e.artist_name, p_user_saved_album_id)
      )
    )
  group by s.id, s.name
  order by s.name;
$$;

-- Postgres lets everyone call new functions by default; only signed-in users need these.
revoke execute on function public.add_custom_stat_entry(uuid, uuid, integer, text, text, integer, integer, text) from public, anon;
revoke execute on function public.set_custom_stat_order(uuid, uuid[], uuid[]) from public, anon;
revoke execute on function public.update_custom_stat(uuid, text, text, integer) from public, anon;
revoke execute on function public.custom_stat_entries_lost_with_album(uuid) from public, anon;
revoke execute on function public.remove_orphaned_artist_entries() from public, anon, authenticated;
grant execute on function public.add_custom_stat_entry(uuid, uuid, integer, text, text, integer, integer, text) to authenticated;
grant execute on function public.set_custom_stat_order(uuid, uuid[], uuid[]) to authenticated;
grant execute on function public.update_custom_stat(uuid, text, text, integer) to authenticated;
grant execute on function public.custom_stat_entries_lost_with_album(uuid) to authenticated;
