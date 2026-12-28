-- 실제 보관 기한에 도달한 고객 정보와 사진을 영구 삭제한다.
-- calendar 함수 배포 후 Supabase Vault에 calendar_service_role 이름으로
-- 이 프로젝트의 service_role JWT를 등록하고 실행한다. SQL에 키를 붙여 넣지 않는다.
begin;
create extension if not exists pg_cron;
create extension if not exists pg_net;
do $$
begin
 if not exists (select from vault.decrypted_secrets
    where name='calendar_service_role' and decrypted_secret like 'eyJ%.%.%')
 then raise exception 'Check Vault calendar_service_role'; end if;
end $$;

-- DB 만료 처리는 R2나 네트워크 장애와 독립적으로 실행한다.
select cron.schedule('ed-calendar-db-expiry','*/15 * * * *',
  $job$do $task$ begin perform public.ed_calendar('expire','{}'::jsonb); end $task$;$job$);

-- 삭제할 사진이 있는 경우에만 함수를 호출한다. 실패한 파일은 다음 실행에서 재시도한다.
select cron.schedule('ed-calendar-photo-expiry','2,17,32,47 * * * *',
$job$
select net.http_post(
 url := 'https://sqhqqcmcizagglygdhlq.supabase.co/functions/v1/calendar?op=expire',
 headers := jsonb_build_object('Content-Type','application/json','Authorization',
   'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name='calendar_service_role')),
 body := '{}'::jsonb, timeout_milliseconds := 60000
) where exists(select from public.appointment_images where delete_after<=now());
$job$);
commit;
