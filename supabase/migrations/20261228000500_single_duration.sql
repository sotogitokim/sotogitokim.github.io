-- 예약 전체와 개별 타투 각각의 작업 시간은 분 단위다.
begin;
set local lock_timeout = '5s';
lock table public.appointments, public.appointment_tattoos in access exclusive mode;

update public.appointments set actual_duration=estimated_duration
where actual_duration is null and estimated_duration is not null;
update public.appointment_tattoos set actual_duration=estimated_duration
where actual_duration is null and estimated_duration is not null;

alter table public.appointments rename column actual_duration to duration;
alter table public.appointment_tattoos rename column actual_duration to duration;
-- 기존 복합 체크 제약에 예상 시간도 포함되어 있어 금액과 크기 검사를 다시 명시한다.
alter table public.appointments drop constraint ed_amounts, drop column estimated_duration,
  add constraint ed_amounts check (deposit>=0 and total_price>=0 and duration>=0);
alter table public.appointment_tattoos drop constraint ed_tattoo_values, drop column estimated_duration,
  add constraint ed_tattoo_values check (size_cm>0 and estimated_price>=0 and actual_price>=0 and duration>=0);

-- 기존 통계 행은 그대로 두고, 이후 완료·수정부터 duration을 기록한다.
create or replace function public.ed_record_completion(aid uuid)
returns void language sql security invoker set search_path=pg_catalog,public set timezone='Asia/Seoul' as $$
  insert into booking_statistics(id,completed_month,location_id,currency,total_price,minutes,age_group,experienced,works)
  select a.id,date_trunc('month',a.completed_at)::date,a.location_id,a.currency,a.total_price,
    a.duration,a.completed_age_group,c.tattoo_experience,
    coalesce((select jsonb_agg(jsonb_build_array(nullif(trim(t.body_part),''),nullif(trim(t.style),''),
      t.size_cm,t.actual_price,t.duration) order by t.id)
      from appointment_tattoos t where t.appointment_id=a.id),'[]')
  from appointments a left join appointment_customers c on c.appointment_id=a.id
  where a.id=aid and a.status='COMPLETED'
  on conflict(id) do update set completed_month=excluded.completed_month,location_id=excluded.location_id,
    currency=excluded.currency,total_price=excluded.total_price,minutes=excluded.minutes,
    age_group=excluded.age_group,experienced=excluded.experienced,works=excluded.works;
$$;
revoke all on function public.ed_record_completion(uuid) from public,anon,authenticated;
grant execute on function public.ed_record_completion(uuid) to service_role;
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
  unit text;
  work_country text;
  work_city text;
  place integer;
  amount numeric;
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
    for item in select id from appointments
        where scheduled_at>=start_date and scheduled_at<end_date loop
      insert into ed_calendar_removals select object_key,start_date from appointment_images where appointment_id=item.id;
      delete from appointment_images where appointment_id=item.id;
      delete from appointment_customers where appointment_id=item.id;
      delete from appointment_consents where appointment_id=item.id;
      delete from appointment_tattoos where appointment_id=item.id;
      delete from appointments where id=item.id;
    end loop;
    return result;
  elsif op='month' then
    start_date := (data->>'month' || '-01')::date;
    select coalesce(jsonb_agg(jsonb_build_object('id',a.id,'code',booking_code,
      'date',scheduled_at::date,'time',to_char(scheduled_at,'HH24:MI'),'status',status,
      'country',l.country,'city',l.city,'minutes',duration,'name',case when delete_after is null or delete_after>now() then c.name end)
      order by scheduled_at,booking_code),'[]') into result
    from appointments a left join appointment_customers c on c.appointment_id=a.id left join work_locations l on a.location_id=l.id
    where scheduled_at>=start_date and scheduled_at<start_date+interval '1 month';
    if data->>'locations'='true' then
      return jsonb_build_object('rows',result,'locations',(select coalesce(jsonb_agg(
        jsonb_build_array(country,city) order by country,city),'[]') from work_locations));
    end if;
    return result;
  elsif op='stats' then
    if data->>'report'='2' then return ed_work_stats(data); end if;
    -- 기존 원화 전용 화면에는 USD를 섞지 않는다.
    with f as (
      select * from booking_statistics where currency='KRW'
       and (data->>'from' is null or completed_month>=(data->>'from'||'-01')::date)
       and (data->>'to' is null or completed_month<=(data->>'to'||'-01')::date)
    )
    select jsonb_build_object('count',count(*),'total',sum(total_price),'priced',count(total_price),
      'average',round(avg(total_price)),'minutes',round(avg(minutes)),
      'works',(select coalesce(jsonb_agg(jsonb_build_object('body_part',w->>0,'style',w->>1,'size_cm',w->2,
        'price',coalesce((w->>3)::numeric,case when jsonb_array_length(works)=1 then total_price end))),'[]')
        from f cross join lateral jsonb_array_elements(works) w),
      'ages',(select coalesce(jsonb_object_agg(age_group,n),'{}') from
        (select age_group,count(*) n from f where age_group is not null group by age_group) g))
      into result from f;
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
      result := to_jsonb(oldrow) || jsonb_build_object(
        'country',(select country from work_locations where id=oldrow.location_id),
        'city',(select city from work_locations where id=oldrow.location_id),
        'date',oldrow.scheduled_at::date,'time',to_char(oldrow.scheduled_at,'HH24:MI'),
        'locked',coalesce(oldrow.delete_after<=now(),false),
        'customer',(select to_jsonb(c) from appointment_customers c where appointment_id=aid
          and (oldrow.delete_after is null or oldrow.delete_after>now())),
        'consent',(select to_jsonb(c) from appointment_consents c where appointment_id=aid),
        'tattoos',(select coalesce(jsonb_agg(t order by t.id),'[]') from appointment_tattoos t where appointment_id=aid),
        'images',(select coalesce(jsonb_agg(id order by created_at),'[]') from appointment_images
          where appointment_id=aid and (delete_after is null or delete_after>now())));
      -- 이미 열려 있는 구버전 화면에도 같은 분 값을 보낸다. DB에는 duration만 저장한다.
      if not (data ? 'singleDuration') then
        return result || jsonb_build_object('actual_duration',oldrow.duration,'estimated_duration',oldrow.duration,
          'tattoos',(select coalesce(jsonb_agg(t || jsonb_build_object('actual_duration',t->'duration')),'[]')
                     from jsonb_array_elements(result->'tattoos') t));
      end if;
      return result;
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

  end if;

  if op='save' then
    if not (data ? 'duration') then
      data := data || jsonb_build_object(
        'duration',coalesce(data->>'actual_duration',data->>'estimated_duration'),
        'tattoos',(select coalesce(jsonb_agg(t || jsonb_build_object('duration',
                    coalesce(t->>'duration',t->>'actual_duration',t->>'estimated_duration'))),'[]')
                   from jsonb_array_elements(data->'tattoos') t));
    end if;
    if oldrow.currency='USD' and not data ? 'currency' then raise exception 'stale'; end if;
    unit:=coalesce(data->>'currency',oldrow.currency,'KRW');
    if unit not in ('KRW','USD') then raise exception 'invalid'; end if;
    if data ? 'country' then
      work_country:=nullif(upper(trim(data->>'country')),'');
      work_city:=regexp_replace(trim(coalesce(data->>'city','')),'[[:space:]]+',' ','g');
      if work_country is null and work_city<>'' then raise exception 'invalid'; end if;
      if work_country is not null then
        select id into place from work_locations where country=work_country and lower(city)=lower(work_city);
        if place is null then
          insert into work_locations(country,city) values(work_country,work_city) on conflict do nothing;
          select id into strict place from work_locations where country=work_country and lower(city)=lower(work_city);
        end if;
      end if;
    else place:=oldrow.location_id; end if;
    for amount in select (data->>'deposit')::numeric union all select (data->>'total_price')::numeric
      union all select (v->>'actual_price')::numeric from jsonb_array_elements(data->'tattoos') v
    loop
      if amount is not null and (amount<0 or amount>=1000000000000 or
        amount<>round(amount,case when unit='USD' then 2 else 0 end)) then raise exception 'invalid'; end if;
    end loop;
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
      duration=(data->>'duration')::int,
      currency=unit,location_id=place,deposit=(data->>'deposit')::numeric,total_price=(data->>'total_price')::numeric,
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
    for item in select * from jsonb_to_recordset(data->'tattoos') as t(id uuid,body_part text,style text,size_cm numeric,actual_price numeric,duration int)
    loop
      if item.id is null then
        insert into appointment_tattoos(appointment_id,body_part,style,size_cm,actual_price,duration)
          values(aid,item.body_part,item.style,item.size_cm,item.actual_price,item.duration);
      else
        update appointment_tattoos set body_part=item.body_part,style=item.style,size_cm=item.size_cm,actual_price=item.actual_price,duration=item.duration
          where id=item.id and appointment_id=aid;
        if not found then raise exception 'missing'; end if;
      end if;
    end loop;
    if state='COMPLETED' then perform ed_record_completion(aid);
    elsif oldrow.status='COMPLETED' then delete from booking_statistics where id=aid;
    end if;
  elsif op='delete' and aid is not null then
    if exists(select 1 from appointment_images where appointment_id=aid) then raise exception 'images'; end if;
    delete from appointment_customers where appointment_id=aid;
    delete from appointment_consents where appointment_id=aid;
    delete from appointment_tattoos where appointment_id=aid;
    delete from appointments where id=aid;
  else raise exception 'invalid'; end if;

  if op='delete' and data->>'remove_stats'='true' then
    delete from booking_statistics where id=aid;
  end if;
  return jsonb_build_object('id',aid);
end $$;
revoke all on function public.ed_calendar(text,jsonb) from public,anon,authenticated;
grant execute on function public.ed_calendar(text,jsonb) to service_role;

create or replace function public.ed_calendar_write(op text, data jsonb)
returns jsonb language plpgsql security invoker
set search_path = pg_catalog, public set timezone='Asia/Seoul' as $$
declare
  aid uuid;
  target_month date;
  keys jsonb;
begin
  if op='save' then
    aid := (public.ed_calendar('save',data)->>'id')::uuid;
    return (select jsonb_build_object(
      'id',a.id,'code',a.booking_code,'date',a.scheduled_at::date,
      'time',to_char(a.scheduled_at,'HH24:MI'),'status',a.status,
      'country',l.country,'city',l.city,'currency',a.currency,'minutes',a.duration,'name',c.name,'total_price',a.total_price)
      from appointments a left join appointment_customers c on c.appointment_id=a.id left join work_locations l on l.id=a.location_id
      where a.id=aid);
  elsif op='delete' then
    aid := (data->>'id')::uuid;
    select date_trunc('month',scheduled_at)::date into target_month
      from appointments where id=aid for update;
    if not found then raise exception 'missing'; end if;
    with removed as (
      delete from appointment_images where appointment_id=aid returning object_key
    ), queued as (
      insert into ed_calendar_removals(object_key,scheduled_month)
      select object_key,target_month from removed returning object_key
    ) select coalesce(jsonb_agg(object_key),'[]') into keys from queued;
    -- 기존 버전 검사에서 실패하면 위 변경도 모두 롤백된다.
    perform public.ed_calendar('delete',data);
    return jsonb_build_object('month',to_char(target_month,'YYYY-MM'),'keys',keys);
  end if;
  raise exception 'invalid';
end $$;
revoke all on function public.ed_calendar_write(text,jsonb) from public,anon,authenticated;
grant execute on function public.ed_calendar_write(text,jsonb) to service_role;
commit;
