# 예약 관리 배포

이미 예약 테이블 6개가 있는 프로젝트에서 진행한다. 기존 테이블과 데이터를 지우지 않는다.

1. Supabase SQL Editor에서 [예약 관리 함수](../../supabase/migrations/20261228000200_calendar.sql)와 [저장·사진 삭제 함수](../../supabase/migrations/20261228000300_calendar_write.sql)를 순서대로 실행한다.
2. 저장소 루트에서 `npx supabase functions deploy calendar --remote=sqhqqcmcizagglygdhlq`를 실행한다. 기존 관리자 인증과 R2_BOOKING_BUCKET 설정을 사용한다.
3. `npm run dev`로 시작하고 관리자 홈에서 예약 캘린더를 연다. 가상 고객과 테스트 사진으로 추가, 날짜 변경, 완료, 통계, 완료 취소를 확인한다. 테스트가 끝나면 예약을 삭제하고 첨부 사진도 함께 삭제되는지 확인한다. 사진 삭제가 실패하면 해당 월에서 남은 사진 삭제를 재시도한다.
4. 실제 고객을 등록하기 전에 아래 정기 삭제를 설정한다. GitHub Pages 반영은 기존 브랜치 배포 절차를 따른다.

## 정기 삭제

Supabase 프로젝트의 Vault에 같은 프로젝트의 legacy service_role JWT를 `calendar_service_role`이라는 이름으로 저장한다. 이 키는 강한 권한을 가지므로 채팅, GitHub, SQL 본문이나 프론트엔드에는 넣지 않는다. 해당 프로젝트에서 legacy 키를 쓰지 않으면 이 스크립트는 실행하지 않는다.

[정기 삭제 SQL](calendar-cleanup.sql)은 위 프로젝트 전용이다. 실행하면 만료된 기록이 실제로 삭제된다. Supabase Cron에서 ed-calendar-db-expiry 및 ed-calendar-photo-expiry의 실행 이력을 확인한다. HTTP 요청을 대기열에 넣은 것만으로 사진 삭제 성공을 판단할 수 없다. 만료된 이미지가 있을 때 calendar 함수의 POST 응답이 200인지, 다음 쿼리의 두 건수가 처리 후 0인지 확인한다. 네트워크 오류나 대량 처리 시 다음 주기에 재시도한다.

```sql
select
 (select count(*) from public.appointment_customers c join public.appointments a on c.appointment_id=a.id where a.delete_after<=now()) as remaining_customers,
 (select count(*) from public.appointment_images where delete_after<=now()) as remaining_photos;
```

[Supabase 정기 실행 공식 안내](https://supabase.com/docs/guides/functions/schedule-functions)

## 운영 기준

- 한국 시간 기준이다. 완료 시점부터 한 달 후 고객 정보, 건강 정보, 요청 사항, 메모와 참고 사진의 조회를 차단한다. 취소와 노쇼도 해당 상태로 바꾼 시점부터 한 달로 설정했다. 대기와 확정에는 만료일이 없으므로 지난 예약의 상태를 정리한다.
- 고객 정보는 15분마다, 사진은 15분마다 최대 50장씩 정리한다. 영구 보관되는 작업 부위와 스타일은 통계용 분류로만 쓰고 식별 정보를 입력하지 않는다. 예약번호, 동의 내역, 작업 정보, 금액과 일정은 남는다.
- 한 예약에서 완료를 여러 번 저장해도 연령대는 한 번만 집계한다. 연령대는 완료 당시 만 나이 기준이다. 보관 기한이 지난 예약은 읽기 전용이다.
- 완료 월을 기준으로 통계를 낸다. 총액에는 예약금을 포함한다. 미입력은 평균에서 제외하며 여러 타투의 개별 금액은 직접 기록한다. 크기 구간 설정은 현재 브라우저에만 저장된다.
