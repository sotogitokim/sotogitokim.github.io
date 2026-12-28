-- 기존 예약 테이블 생성 후 한 번 실행. KST 기준.
begin;
set local lock_timeout='5s';
alter table public.appointment_customers alter name drop not null, alter birth_date drop not null, alter health_status drop not null;
alter table public.appointment_consents alter consent_date drop not null, alter consent_version drop not null;
alter table public.appointments add column if not exists completed_age_group text;
-- Keep failed R2 removals retryable after deleting the associated bookings.
create table if not exists public.ed_calendar_removals(
  object_key text primary key, scheduled_month date not null
);
alter table public.ed_calendar_removals enable row level security;
revoke all on public.ed_calendar_removals from public,anon,authenticated;
grant select,insert,delete on public.ed_calendar_removals to service_role;

create or replace function public.ed_calendar(op text, data jsonb)
returns jsonb language plpgsql security invoker
set search_path = pg_catalog, public set timezone='Asia/Seoul' as $$
declare
  aid uuid := (data->>'id')::uuid;
  oldrow public.appointments;
  state text := data->>'status';
  done timestamptz;
  deadline timestamptz;
  start_date date;
  end_date date;
  result jsonb;
  customer jsonb := data->'customer';
  consent jsonb := data->'consent';
  dob date;
  old_dob date;
  item record;
begin
  if op in ('previewMonth','clearMonth','pendingPhotos','removedPhotos') then
    if (data->>'month') is null or (data->>'month') !~ '^[0-9]{4}-(0[1-9]|1[012])$' then raise exception 'invalid'; end if;
    start_date := (data->>'month' || '-01')::date;
    end_date := start_date + interval '1 month';
    if op='removedPhotos' then
      delete from ed_calendar_removals where scheduled_month=start_date
        and object_key in (select jsonb_array_elements_text(data->'keys'));
      return 'true';
    elsif op='pendingPhotos' then
      return (select coalesce(jsonb_agg(object_key),'[]') from ed_calendar_removals where scheduled_month=start_date);
    end if;
    if op='clearMonth' then
      lock table appointments,appointment_images in share row exclusive mode;
    end if;
    select jsonb_build_object('count',count(*),'photos',coalesce(sum(cardinality(keys)),0),
      'revision',md5(coalesce(string_agg(concat(id,updated_at,keys),',' order by id),'')))
    into result from (
      select a.id,a.updated_at,array(select object_key from appointment_images i where i.appointment_id=a.id order by object_key) keys
      from appointments a where scheduled_at>=start_date and scheduled_at<end_date
    ) snapshot;
    if op='previewMonth' then
      return result || jsonb_build_object('pending',(select count(*) from ed_calendar_removals where scheduled_month=start_date));
    end if;
    if data->>'confirm' is distinct from data->>'month' or data->>'revision' is distinct from result->>'revision'
      then raise exception 'stale'; end if;
    for item in select id,completed_at,completed_age_group from appointments
        where scheduled_at>=start_date and scheduled_at<end_date loop
      insert into ed_calendar_removals select object_key,start_date from appointment_images where appointment_id=item.id;
      delete from appointment_images where appointment_id=item.id;
      delete from appointment_customers where appointment_id=item.id;
      delete from appointment_consents where appointment_id=item.id;
      delete from appointment_tattoos where appointment_id=item.id;
      update age_statistics set booking_count=booking_count-1
        where year=extract(year from item.completed_at) and month=extract(month from item.completed_at)
          and age_group=item.completed_age_group and booking_count>0;
      delete from appointments where id=item.id;
    end loop;
    return result;
  elsif op='month' then
    start_date := (data->>'month' || '-01')::date;
    select coalesce(jsonb_agg(jsonb_build_object('id',a.id,'code',booking_code,
      'date',scheduled_at::date,'time',to_char(scheduled_at,'HH24:MI'),'status',status,
      'minutes',estimated_duration,'name',case when delete_after is null or delete_after>now() then c.name end)
      order by scheduled_at,booking_code),'[]') into result
    from appointments a left join appointment_customers c on c.appointment_id=a.id
    where scheduled_at>=start_date and scheduled_at<start_date+interval '1 month';
    return result;
  elsif op='stats' then
    start_date := (data->>'from' || '-01')::date;
    end_date := (data->>'to' || '-01')::date + interval '1 month';
    with finished as (
      select id,total_price,actual_duration from appointments where status='COMPLETED'
      and (start_date is null or completed_at>=start_date) and (end_date is null or completed_at<end_date)
    ), works as (
      select t.body_part,t.style,t.size_cm,
        coalesce(t.actual_price,case when count(*) over(partition by f.id)=1 then f.total_price end) price
      from finished f join appointment_tattoos t on t.appointment_id=f.id
    )
    select jsonb_build_object('count',count(*),'total',sum(total_price),'priced',count(total_price),
      'average',round(avg(total_price)),'minutes',round(avg(actual_duration)),
      'works',(select coalesce(jsonb_agg(w),'[]') from works w),
      'ages',(select coalesce(jsonb_object_agg(age_group,n),'{}') from (
        select age_group,sum(booking_count) n from age_statistics
        where (start_date is null or make_date(year,month,1)>=start_date)
        and (end_date is null or make_date(year,month,1)<end_date)
        group by age_group having sum(booking_count)>0) g))
      into result from finished;
    return result;
  elsif op='expire' then
    delete from appointment_customers c using appointments a
      where c.appointment_id=a.id and a.delete_after<=now();
    update appointments set anonymized_at=now()
      where delete_after<=now() and anonymized_at is null;
    return (select coalesce(jsonb_agg(x),'[]') from
      (select id,object_key from appointment_images where delete_after<=now() order by delete_after limit 50) x);
  elsif op='purged' then
    delete from appointment_images where delete_after<=now() and id=(data->>'image')::uuid;
    return 'true';
  end if;

  if aid is not null then
    select * into oldrow from appointments where id=aid for update;
    if not found then raise exception 'missing'; end if;
    if op='detail' then
      return to_jsonb(oldrow) || jsonb_build_object(
        'date',oldrow.scheduled_at::date,'time',to_char(oldrow.scheduled_at,'HH24:MI'),
        'locked',coalesce(oldrow.delete_after<=now(),false),
        'customer',(select to_jsonb(c) from appointment_customers c where appointment_id=aid
          and (oldrow.delete_after is null or oldrow.delete_after>now())),
        'consent',(select to_jsonb(c) from appointment_consents c where appointment_id=aid),
        'tattoos',(select coalesce(jsonb_agg(t order by t.id),'[]') from appointment_tattoos t where appointment_id=aid),
        'images',(select coalesce(jsonb_agg(id order by created_at),'[]') from appointment_images
          where appointment_id=aid and (delete_after is null or delete_after>now())));
    end if;
    if oldrow.delete_after<=now() then raise exception 'expired'; end if;
    if op='attach' then
      insert into appointment_images(appointment_id,object_key,image_type,delete_after)
        values(aid,data->>'key','reference',oldrow.delete_after) returning to_jsonb(id) into result;
      return result;
    elsif op in ('image','detach') then
      select to_jsonb(object_key) into result from appointment_images
        where appointment_id=aid and id=(data->>'image')::uuid;
      if result is null then raise exception 'missing'; end if;
      if op='detach' then
        delete from appointment_images where appointment_id=aid and id=(data->>'image')::uuid;
      end if;
      return result;
    end if;
    if oldrow.updated_at is distinct from (data->>'updated_at')::timestamptz then raise exception 'stale'; end if;
    select birth_date into old_dob from appointment_customers where appointment_id=aid;
  end if;

  if op='save' then
    dob := (customer->>'birth_date')::date;
    if dob>current_date or btrim(customer->>'name')='' or
       jsonb_typeof(data->'tattoos') is distinct from 'array' or jsonb_array_length(data->'tattoos') not between 0 and 50
       then raise exception 'invalid'; end if;
    if state='COMPLETED' then done := coalesce(oldrow.completed_at,now()); end if;
    if state in ('COMPLETED','CANCELLED','NO_SHOW') then
      deadline := case when oldrow.status=state then oldrow.delete_after end;
      deadline := coalesce(deadline,coalesce(done,now())+interval '1 month');
    end if;
    if aid is null then
      insert into appointments(scheduled_at) values((data->>'scheduled_at')::timestamptz) returning id into aid;
    end if;
    update appointments set status=state, scheduled_at=(data->>'scheduled_at')::timestamptz,
      estimated_duration=(data->>'estimated_duration')::int,actual_duration=(data->>'actual_duration')::int,
      deposit=(data->>'deposit')::int,total_price=(data->>'total_price')::int,
      completed_at=done,delete_after=deadline,
      completed_age_group=(extract(year from age(done::date,dob))::int/10*10)::text || '대' where id=aid;
    update appointment_images set delete_after=deadline where appointment_id=aid;
    delete from appointment_customers where appointment_id=aid;
    insert into appointment_customers(appointment_id,name,birth_date,health_status,health_detail,tattoo_experience,customer_request,private_memo)
      values(aid,customer->>'name',dob,(customer->>'health_status')::boolean,customer->>'health_detail',
        (customer->>'tattoo_experience')::boolean,customer->>'customer_request',customer->>'private_memo');
    delete from appointment_consents where appointment_id=aid;
    insert into appointment_consents(appointment_id,adult_confirmed,personal_consent,health_consent,photo_consent,guide_confirmed,consent_date,consent_version)
      values(aid,(consent->>'adult_confirmed')::boolean,
      (consent->>'personal_consent')::boolean,(consent->>'health_consent')::boolean,
      (consent->>'photo_consent')::boolean,(consent->>'guide_confirmed')::boolean,
      (consent->>'consent_date')::date,consent->>'consent_version');
    delete from appointment_tattoos where appointment_id=aid and id not in
      (select (v->>'id')::uuid from jsonb_array_elements(data->'tattoos') v where v->>'id' is not null);
    for item in select * from jsonb_to_recordset(data->'tattoos') as t(id uuid,body_part text,style text,size_cm numeric,actual_price int)
    loop
      if item.id is null then
        insert into appointment_tattoos(appointment_id,body_part,style,size_cm,actual_price)
          values(aid,item.body_part,item.style,item.size_cm,item.actual_price);
      else
        update appointment_tattoos set body_part=item.body_part,style=item.style,size_cm=item.size_cm,actual_price=item.actual_price
          where id=item.id and appointment_id=aid;
        if not found then raise exception 'missing'; end if;
      end if;
    end loop;
  elsif op='delete' and aid is not null then
    if exists(select 1 from appointment_images where appointment_id=aid) then raise exception 'images'; end if;
    delete from appointment_customers where appointment_id=aid;
    delete from appointment_consents where appointment_id=aid;
    delete from appointment_tattoos where appointment_id=aid;
    delete from appointments where id=aid;
  else raise exception 'invalid'; end if;

  -- 완료 취소 및 생년월일 수정 시 기존 집계를 먼저 되돌린다.
  for item in select extract(year from d)::int y,extract(month from d)::int m,
    (extract(year from age(d::date,b))::int/10*10)::text || '대' g,delta
    from (values(oldrow.completed_at,old_dob,-1),(done,dob,1)) x(d,b,delta)
    where d is not null and b is not null
  loop
    if item.delta<0 then
      update age_statistics set booking_count=booking_count-1
        where year=item.y and month=item.m and age_group=item.g and booking_count>0;
    else
      insert into age_statistics(year,month,age_group,booking_count) values(item.y,item.m,item.g,1)
        on conflict(year,month,age_group) do update set booking_count=age_statistics.booking_count+1;
    end if;
  end loop;
  return jsonb_build_object('id',aid);
end $$;
revoke all on function public.ed_calendar(text,jsonb) from public,anon,authenticated;
grant execute on function public.ed_calendar(text,jsonb) to service_role;
commit;
