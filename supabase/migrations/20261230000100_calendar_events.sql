begin;
set local lock_timeout='5s';
set local time zone 'Asia/Seoul';
lock table public.appointments in share row exclusive mode;
create table public.calendar_events (
  id uuid primary key default gen_random_uuid(),
  kind text not null check(kind in ('GUEST_WORK','HOLIDAY')),
  starts_at timestamptz not null,
  ends_at timestamptz not null check(ends_at>starts_at),
  title text check(length(title)<=30),
  location_id integer references public.work_locations,
  updated_at timestamptz not null default now(),
  check ((kind='GUEST_WORK')=(location_id is not null))
);
alter table public.calendar_events enable row level security;
revoke all on public.calendar_events from public,anon,authenticated;
grant select,insert,update,delete on public.calendar_events to service_role;

-- Abort instead of discarding any unexpected linked booking data.
do $$ begin
  if exists (select 1 from appointments a where a.status='BLOCKED' and (
    exists(select from appointment_customers where appointment_id=a.id) or
    exists(select from appointment_consents where appointment_id=a.id) or
    exists(select from appointment_tattoos where appointment_id=a.id) or
    exists(select from appointment_images where appointment_id=a.id)
  )) then raise exception 'blocked appointment has booking data'; end if;
end $$;
insert into calendar_events(id,kind,starts_at,ends_at,title,updated_at)
select id,'HOLIDAY',scheduled_at,scheduled_at+duration*interval '1 minute',title,updated_at
from appointments where status='BLOCKED';
delete from appointments where status='BLOCKED';
alter table appointments drop constraint ed_status,
  add constraint ed_status check(status in ('PENDING','CONFIRMED','DESIGN_PENDING',
    'DESIGN_REVISION','DESIGN_FINISHED','COMPLETED','CANCELLED','NO_SHOW'));

create function public.ed_schedule(op text,data jsonb) returns jsonb
language plpgsql security invoker set search_path=pg_catalog,public set timezone='Asia/Seoul' as $$
declare
  first_day date;
  event_id uuid := (data->>'id')::uuid;
  location integer;
  region text := upper(trim(data->>'country'));
  town text := regexp_replace(trim(data->>'city'),'[[:space:]]+',' ','g');
  label text := nullif(trim(data->>'title'),'');
  category text := data->>'kind';
  start_time timestamptz := (data->>'start')::timestamptz;
  end_time timestamptz := (data->>'end')::timestamptz;
begin
  if op='month' then
    first_day := (data->>'month'||'-01')::date;
    return jsonb_build_object('rows',ed_calendar('month',jsonb_build_object('month',data->>'month')),
      'events',(select coalesce(jsonb_agg(jsonb_build_object(
        'id',e.id,'kind',kind,'title',title,'updated_at',updated_at,
        'start',to_char(starts_at,'YYYY-MM-DD"T"HH24:MI'),
        'end',to_char(ends_at,'YYYY-MM-DD"T"HH24:MI'),
        'country',l.country,'city',l.city) order by starts_at,ends_at desc,e.id),'[]')
        from calendar_events e left join work_locations l on l.id=e.location_id
        where starts_at < first_day+interval '1 month' and ends_at>first_day));
  elsif op='deleteEvent' then
    delete from calendar_events where id=event_id and updated_at=(data->>'updated_at')::timestamptz;
    if not found then raise exception 'stale'; end if;
    return 'true';
  elsif op='saveEvent' then
    if category='GUEST_WORK' then
      if coalesce(town,'')='' then raise exception 'invalid'; end if;
      insert into work_locations(country,city) values(region,town) on conflict do nothing;
      select id into strict location from work_locations where country=region and lower(city)=lower(town);
      label := null;
    end if;
    if event_id is null then
      insert into calendar_events(kind,starts_at,ends_at,title,location_id)
        values(category,start_time,end_time,label,location) returning id into event_id;
    else
      update calendar_events set kind=category,starts_at=start_time,ends_at=end_time,
        title=label,location_id=location,updated_at=clock_timestamp()
        where id=event_id and updated_at=(data->>'updated_at')::timestamptz;
      if not found then raise exception 'stale'; end if;
    end if;
    return (select jsonb_build_object(
        'id',e.id,'kind',kind,'title',title,'updated_at',updated_at,
        'start',to_char(starts_at,'YYYY-MM-DD"T"HH24:MI'),
        'end',to_char(ends_at,'YYYY-MM-DD"T"HH24:MI'),
        'country',l.country,'city',l.city) from calendar_events e left join work_locations l on l.id=e.location_id where e.id=event_id);
  end if;
  raise exception 'invalid';
end $$;
revoke all on function public.ed_schedule(text,jsonb) from public,anon,authenticated;
grant execute on function public.ed_schedule(text,jsonb) to service_role;
commit;
