-- Supabase SQL Editor에서 전체를 한 번에 실행한다. 예시 데이터는 삽입하지 않는다.
-- 기존 행을 삭제하지 않는다. 가져온 값이 대상 형식이나 범위에 맞지 않으면 전체 변경을 취소한다.
begin;
-- 시간대가 없는 예약 일시는 한국 시간으로 해석한다.
set local time zone 'Asia/Seoul';
set local datestyle = 'ISO, YMD';
set local lock_timeout = '5s';
set local search_path = pg_catalog, public;

-- 열과 필수 여부를 한 곳에 정의한다. 임시 테이블은 트랜잭션 종료 시 사라진다.
create temporary table spec_appointments (
  id uuid not null,
  booking_code text not null,
  status text not null,
  scheduled_at timestamptz not null,
  estimated_duration integer,
  actual_duration integer,
  deposit integer,
  total_price integer,
  receipt_url text,
  completed_at timestamptz,
  delete_after timestamptz,
  anonymized_at timestamptz,
  created_at timestamptz not null,
  updated_at timestamptz not null
) on commit drop;

create temporary table spec_appointment_customers (
  appointment_id uuid not null,
  name text not null,
  birth_date date not null,
  health_status boolean not null,
  health_detail text,
  tattoo_experience boolean,
  customer_request text,
  private_memo text
) on commit drop;

create temporary table spec_appointment_tattoos (
  id uuid not null,
  appointment_id uuid not null,
  tattoo_type text,
  body_part text,
  size_cm numeric,
  style text,
  estimated_price integer,
  actual_price integer,
  estimated_duration integer,
  actual_duration integer
) on commit drop;

create temporary table spec_appointment_images (
  id uuid not null,
  appointment_id uuid not null,
  tattoo_id uuid,
  object_key text not null,
  image_type text not null,
  created_at timestamptz not null,
  delete_after timestamptz
) on commit drop;

create temporary table spec_appointment_consents (
  appointment_id uuid not null,
  adult_confirmed boolean not null,
  personal_consent boolean not null,
  health_consent boolean not null,
  photo_consent boolean not null,
  guide_confirmed boolean not null,
  consent_date date not null,
  consent_version text not null
) on commit drop;

create temporary table spec_age_statistics (
  year integer not null,
  month integer not null,
  age_group text not null,
  booking_count integer not null
) on commit drop;

do $setup$
declare
  t text;
  spec regclass;
  dest regclass;
  col record;
  pk text[];
  current_pk text[];
  conversion text;
  has_values boolean;
  target_type text;
begin
  foreach t in array array['appointments','appointment_customers','appointment_tattoos',
      'appointment_images','appointment_consents','age_statistics'] loop
    spec := ('pg_temp.spec_' || t)::regclass;
    execute format('create table if not exists public.%I (like %s)', t, spec);
    dest := ('public.' || t)::regclass;
    execute format('lock table %s in access exclusive mode', dest);
    pk := case
      when t='age_statistics' then array['year','month','age_group']
      when t in ('appointment_customers','appointment_consents') then array['appointment_id']
      else array['id'] end;
    select array_agg(a.attname::text order by k.pos) into current_pk
      from pg_constraint c cross join lateral unnest(c.conkey) with ordinality k(num,pos)
      join pg_attribute a on a.attrelid=c.conrelid and a.attnum=k.num
      where c.conrelid=dest and c.contype='p';
    if current_pk is not null and current_pk <> pk then
      raise exception '% primary key mismatch: % expected %',t,current_pk,pk;
    end if;

    for col in
      select s.attname as name,s.atttypid,s.atttypmod,s.attnotnull,
             a.atttypid as actual,a.attidentity,a.attgenerated,a.attnotnull as required
      from pg_attribute s left join pg_attribute a on a.attrelid=dest
        and a.attname=s.attname and not a.attisdropped
      where s.attrelid=spec and s.attnum>0 and not s.attisdropped
    loop
      target_type := format_type(col.atttypid,col.atttypmod);
      if col.actual is null or col.attidentity<>'' or col.attgenerated<>'' then
        raise exception 'Check missing or generated column %.%',t,col.name;
      end if;
      if col.actual <> col.atttypid then
        -- CSV에서 추론된 타입을 정규화한다. 정수는 소수점 반올림 없이 변환한다.
        if col.actual in ('text'::regtype,'varchar'::regtype) and target_type <> 'text' then
          conversion := format($cast$nullif(btrim(%I::text),'')::%s$cast$,col.name,target_type);
        elsif target_type='integer' and col.actual in ('int8'::regtype,'int2'::regtype) then
          conversion := format('%I::integer',col.name);
        elsif target_type='timestamp with time zone' and col.actual='timestamp'::regtype then
          conversion := format('%I at time zone ''Asia/Seoul''',col.name);
        elsif target_type='text' or
              (target_type in ('integer','numeric') and col.actual in
               ('int2'::regtype,'int4'::regtype,'int8'::regtype,'numeric'::regtype,'float4'::regtype,'float8'::regtype)) then
          conversion := format('%I::text::%s',col.name,target_type);
        else
          execute format('select exists(select 1 from %s where %I is not null)',dest,col.name) into has_values;
          if has_values then
            raise exception 'Check %.%: cannot safely convert % to %',t,col.name,format_type(col.actual,null),target_type;
          end if;
          conversion := format('null::%s',target_type);
        end if;
        begin
          execute format('alter table %s alter column %I drop default',dest,col.name);
          execute format('alter table %s alter column %I type %s using %s',dest,col.name,target_type,conversion);
        exception when data_exception then
          raise exception 'Check %.%: invalid format or out of range for %. No changes applied.',t,col.name,target_type;
        end;
      end if;
      if col.attnotnull and not col.required then
        execute format('alter table %s alter column %I set not null',dest,col.name);
      end if;
    end loop;
    if current_pk is null then
      execute format('alter table %s add primary key (%s)',dest,array_to_string(pk,','));
    end if;
    if pk=array['id'] then
      execute format('alter table %s alter column id set default gen_random_uuid()',dest);
    end if;
    if t like 'appointment\_%' then
      execute format('alter table %s alter column appointment_id drop default',dest);
    end if;
    execute format('alter table %s enable row level security',dest);
    execute format('revoke all on table %s from public, anon, authenticated',dest);
    execute format('grant select,insert,update,delete on table %s to service_role',dest);
  end loop;
end $setup$;

alter table public.appointments
  alter column status set default 'CONFIRMED',
  alter column created_at set default now(),
  alter column updated_at set default now();
alter table public.appointment_images
  alter column created_at set default now(),
  alter column tattoo_id drop default;
alter table public.age_statistics alter column booking_count set default 0;

-- 고유 인덱스는 예약번호가 겹칠 때 중복 저장을 막는다.
create unique index if not exists ed_booking_code_key on public.appointments(booking_code);
create unique index if not exists ed_image_key on public.appointment_images(object_key);
create unique index if not exists ed_tattoo_parent on public.appointment_tattoos(appointment_id,id);
create index if not exists ed_schedule on public.appointments(scheduled_at);
create index if not exists ed_cleanup on public.appointments(delete_after) where anonymized_at is null;
create index if not exists ed_image_parent on public.appointment_images(appointment_id,tattoo_id);
create index if not exists ed_image_cleanup on public.appointment_images(delete_after);

-- 예약 자체의 삭제는 R2 정리 및 자식 행 처리 후에만 허용한다.
do $constraints$
declare item record;
begin
  for item in select * from (values
    ('appointments','ed_code','check (booking_code ~ ''^[A-Z0-9]{5}$'')'),
    ('appointments','ed_status','check (status in (''PENDING'',''CONFIRMED'',''COMPLETED'',''CANCELLED'',''NO_SHOW''))'),
    ('appointments','ed_amounts','check (deposit>=0 and total_price>=0 and estimated_duration>=0 and actual_duration>=0)'),
    ('appointment_customers','ed_customer_fk','foreign key (appointment_id) references public.appointments(id)'),
    ('appointment_consents','ed_consent_fk','foreign key (appointment_id) references public.appointments(id)'),
    ('appointment_tattoos','ed_tattoo_fk','foreign key (appointment_id) references public.appointments(id)'),
    ('appointment_tattoos','ed_tattoo_values','check (size_cm>0 and estimated_price>=0 and actual_price>=0 and estimated_duration>=0 and actual_duration>=0)'),
    ('appointment_images','ed_image_fk','foreign key (appointment_id) references public.appointments(id)'),
    ('appointment_images','ed_image_tattoo_fk','foreign key (appointment_id,tattoo_id) references public.appointment_tattoos(appointment_id,id)'),
    ('age_statistics','ed_age_values','check (year>0 and month between 1 and 12 and booking_count>=0)')
  ) as rules(tbl,rule,definition) loop
    if not exists(select 1 from pg_constraint where conrelid=('public.'||item.tbl)::regclass and conname=item.rule) then
      execute format('alter table public.%I add constraint %I %s',item.tbl,item.rule,item.definition);
    end if;
  end loop;
end $constraints$;

-- 고객용 식별번호는 접근 인증에 사용하지 않는다.
create or replace function public.ed_booking_fields() returns trigger
language plpgsql set search_path = pg_catalog as $fn$
declare
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  candidate text;
begin
  if tg_op='INSERT' and new.booking_code is null then
    for attempt in 1..20 loop
      select string_agg(substr(alphabet,1+floor(random()*length(alphabet))::int,1),'')
        into candidate from generate_series(1,5);
      if candidate !~ '[A-Z]' or candidate !~ '[0-9]' then continue; end if;
      perform pg_advisory_xact_lock(17831,hashtext(candidate));
      if not exists(select 1 from public.appointments where booking_code=candidate) then
        new.booking_code := candidate;
        exit;
      end if;
    end loop;
    if new.booking_code is null then raise exception 'Retry booking code generation'; end if;
  end if;
  new.updated_at := now();
  return new;
end $fn$;
revoke execute on function public.ed_booking_fields() from public,anon,authenticated;
create or replace trigger ed_booking_fields before insert or update on public.appointments
for each row execute function public.ed_booking_fields();

-- 적용 결과 6행을 확인한다.
-- 읽기 전용. 고객 정보나 실제 행은 표시하지 않는다.
with names(name) as (values ('appointments'),('appointment_customers'),
 ('appointment_tattoos'),('appointment_images'),('appointment_consents'),('age_statistics'))
select n.name as table_name,
  case when c.oid is null then 'missing' else 'exists' end as state,
  c.relrowsecurity as rls,
  case when c.oid is not null then
    has_table_privilege('anon', c.oid, 'SELECT,INSERT,UPDATE,DELETE') or
    has_table_privilege('authenticated', c.oid, 'SELECT,INSERT,UPDATE,DELETE')
  end as client_table_access,
  (select pg_get_constraintdef(oid) from pg_constraint where conrelid=c.oid and contype='p') as primary_key,
  (select count(*) from pg_constraint where conrelid=c.oid and contype='f') as foreign_keys,
  (select string_agg(attname || ' ' || format_type(atttypid,atttypmod), ', ' order by attnum)
   from pg_attribute where attrelid=c.oid and attnum>0 and not attisdropped) as columns
from names n left join pg_class c on c.oid=to_regclass('public.'||n.name)
order by n.name;
commit;
