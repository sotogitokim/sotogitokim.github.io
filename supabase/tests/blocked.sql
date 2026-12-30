-- Run against an empty disposable DB with all migrations applied.
begin;
set local role service_role;
do $$
declare
  h jsonb;
  g jsonb;
  data jsonb;
begin
  h:=ed_schedule('saveEvent','{"kind":"HOLIDAY","title":"휴일","memo":"private","start":"2027-01-31T23:00","end":"2027-02-01T01:00"}');
  g:=ed_schedule('saveEvent','{"kind":"GUEST_WORK","country":"JP","city":"Tokyo","start":"2027-01-10T10:00","end":"2027-03-01T00:00"}');
  insert into appointments(scheduled_at,status,duration) values
    ('2027-01-31 23:00+09','DESIGN_REVISION',120),
    ('2027-01-31 23:00+09','CONFIRMED',60),
    ('2027-01-31 23:00+09','CANCELLED',90),
    ('2027-02-02 00:00+09','CONFIRMED',90);
  data:=ed_schedule('month','{"month":"2027-02"}');
  assert jsonb_array_length(data->'carry')=1 and data->'carry'->0->>'status'='DESIGN_REVISION';
  assert jsonb_array_length(data->'rows')=1;
  assert data->'events' @> jsonb_build_array(h,g);
  data:=ed_schedule('month','{"month":"2027-02","windowStart":"2027-02-01","windowEnd":"2027-02-02"}');
  assert jsonb_array_length(data->'slots')=2 and not data ? 'rows' and not data ? 'events';
  assert not exists(select from jsonb_array_elements(data->'slots') slot where slot ?| array['name','memo','city']);
  assert jsonb_array_length(ed_schedule('month','{"month":"2027-03"}')->'events')=0;
  h:=ed_schedule('saveEvent',h-'memo');
  assert h->>'memo'='private';
  h:=ed_schedule('saveEvent',h||'{"memo":null}');
  assert h->>'memo' is null;
  perform ed_schedule('deleteEvent',h);
  perform ed_schedule('deleteEvent',g);
  assert not exists(select from calendar_events);
end $$;
rollback;
