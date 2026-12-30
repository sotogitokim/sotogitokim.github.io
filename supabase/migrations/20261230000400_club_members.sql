begin;
set local lock_timeout = '5s';

create table public.club_members (
  id uuid primary key default gen_random_uuid(),
  serial_number text not null unique check (serial_number ~ '^[0-9]{5}$'),
  name text not null check (btrim(name) <> ''),
  image_key text not null check (btrim(image_key) <> ''),
  minimum_length numeric not null check (minimum_length > 0 and minimum_length < 'Infinity'::numeric),
  birth_date date,
  description text not null default '',
  status text not null default 'DRAFT' check (status in ('DRAFT', 'PUBLISHED')),
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on column public.club_members.serial_number is 'Organism Number (5 digits, including leading zeros)';
comment on column public.club_members.description is 'Markdown source';

create function public.ed_club_member_timestamps() returns trigger
language plpgsql security invoker set search_path = pg_catalog as $$
begin
  new.created_at := old.created_at;
  new.updated_at := clock_timestamp();
  return new;
end $$;
revoke all on function public.ed_club_member_timestamps() from public, anon, authenticated;
create trigger ed_club_member_timestamps before update on public.club_members
  for each row execute function public.ed_club_member_timestamps();

alter table public.club_members enable row level security;
revoke all on public.club_members from public, anon, authenticated;
grant select, insert, update, delete on public.club_members to service_role;
grant select (serial_number, name, image_key, minimum_length, description)
  on public.club_members to anon, authenticated;
create policy club_members_published on public.club_members
  for select to anon, authenticated using (status = 'PUBLISHED');
commit;
