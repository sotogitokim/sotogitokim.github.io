begin;
set local role service_role;
do $$
declare
 slot jsonb := '{"status":"BLOCKED","title":"병원","scheduled_at":"2027-01-31T23:00:00+09:00","duration":120,"check_overlap":true}';
 booking jsonb := '{"status":"CONFIRMED","scheduled_at":"2027-02-01T00:30:00+09:00","duration":30,"check_overlap":true,"customer":{},"consent":{"adult_confirmed":false,"personal_consent":false,"health_consent":false,"photo_consent":false,"guide_confirmed":false},"tattoos":[]}';
 saved jsonb;
begin
 saved := ed_calendar_write('save',slot);
 if saved->>'status' is distinct from 'BLOCKED' or exists(select from appointment_customers) or exists(select from appointment_consents)
    or exists(select from appointment_tattoos) or exists(select from booking_statistics) then raise exception 'slot'; end if;
 if not ed_calendar_write('save',booking) ? 'overlap' or (select count(*) from appointments)<>1 then raise exception 'overlap'; end if;
 if ed_calendar_write('save',slot||ed_calendar('detail',saved)) ? 'overlap' then raise exception 'self'; end if;
 if ed_calendar_write('save',booking||'{"scheduled_at":"2027-02-01T01:00:00+09:00"}') ? 'overlap' then raise exception 'boundary'; end if;
 perform ed_calendar_write('save',booking||'{"check_overlap":false}');
 if (select count(*) from appointments)<>3 then raise exception 'override'; end if;
 perform ed_calendar_write('delete',ed_calendar('detail',saved));
 perform ed_calendar_write('save',slot||'{"scheduled_at":"2027-02-02T00:00:00+09:00","duration":1440}');
 if not ed_calendar_write('save',booking||'{"scheduled_at":"2027-02-02T17:00:00+09:00"}') ? 'overlap' then raise exception 'full day'; end if;
end $$;
rollback;
