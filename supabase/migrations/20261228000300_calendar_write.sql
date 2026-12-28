-- 기존 예약 저장과 삭제를 재사용한다. R2 삭제 대기열은 같은 트랜잭션에서 갱신한다.
begin;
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
      'minutes',a.estimated_duration,'name',c.name,'total_price',a.total_price)
      from appointments a left join appointment_customers c on c.appointment_id=a.id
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
