begin;
set local role service_role;
do $$
declare
 payload jsonb := '{"scheduled_at":"2026-05-01T00:30:00+09:00","status":"COMPLETED","total_price":120000,
 "customer":{"name":"TEST","birth_date":"1995-01-01","health_status":true},
 "consent":{"adult_confirmed":true,"personal_consent":true,"health_consent":true,"guide_confirmed":true,"photo_consent":false,"consent_date":"2026-04-01","consent_version":"v1.0"},
 "tattoos":[{"size_cm":10,"body_part":"팔"},{"size_cm":5,"style":"레터링"}]}';
 ref jsonb;
 info jsonb;
 stats jsonb;
 photo jsonb;
begin
 ref:=ed_calendar_write('save',payload);
 if length(ref->>'code')<>5 or ref->>'total_price'<>'120000' then raise exception 'receipt'; end if;
 info:=ed_calendar('detail',ref);
 if info->>'time'<>'00:30' or jsonb_array_length(ed_calendar('month','{"month":"2026-05"}'))<>1 then raise exception 'timezone'; end if;
 perform ed_calendar('save',info);
 stats:=ed_calendar('stats','{}');
 if stats->>'count'<>'1' or stats->>'total'<>'120000' or jsonb_array_length(stats->'works')<>2 or (select sum(booking_count) from age_statistics)<>1 then raise exception 'stats'; end if;
 photo:=ref||jsonb_build_object('image',ed_calendar('attach',ref||'{"key":"test.jpg"}'));
 if ed_calendar('image',photo)<>'"test.jpg"' then raise exception 'image'; end if;
 perform ed_calendar('detach',photo);
 perform ed_calendar('save',ed_calendar('detail',ref)||'{"status":"CONFIRMED"}');
 if (select sum(booking_count) from age_statistics)<>0 then raise exception 'age'; end if;
 perform ed_calendar('attach',ref||'{"key":"a.jpg"}');
 perform ed_calendar('attach',ref||'{"key":"b.jpg"}');
 begin
   perform ed_calendar_write('delete',ref||'{"updated_at":"2001-01-01"}');
   raise exception 'stale deletion';
 exception when others then if sqlerrm<>'stale' then raise; end if; end;
 if jsonb_array_length(ed_calendar('detail',ref)->'images')<>2 or exists(select from ed_calendar_removals) then raise exception 'delete rollback'; end if;
 info:=ed_calendar_write('delete',ed_calendar('detail',ref));
 if jsonb_array_length(info->'keys')<>2 or info->>'month'<>'2026-05' or exists(select from appointments) then raise exception 'delete'; end if;
 perform ed_calendar('removedPhotos',info);
 ref:=ed_calendar('save',payload);
 update appointments set delete_after=now()-interval '1 hour';
 perform ed_calendar('expire','{}');
 if exists(select from appointment_customers) or ed_calendar('stats','{}')->>'count'<>'1' then raise exception 'cleanup'; end if;
 perform ed_calendar('attach',ed_calendar('save',payload||'{"status":"CONFIRMED"}')||'{"key":"one.jpg"}');
 ref:=ed_calendar('save','{"scheduled_at":"2026-05-31T23:59:00+09:00","status":"CONFIRMED","customer":{},"consent":{"adult_confirmed":false,"personal_consent":false,"health_consent":false,"guide_confirmed":false,"photo_consent":false},"tattoos":[]}');
 perform ed_calendar('attach',ref||'{"key":"two.jpg"}');
 info:=ed_calendar('previewMonth','{"month":"2026-05"}');
 perform ed_calendar('attach',ref||'{"key":"three.jpg"}');
 begin
   perform ed_calendar('clearMonth',info||'{"month":"2026-05","confirm":"2026-05"}');
   raise exception 'stale deletion accepted';
 exception when others then if sqlerrm<>'stale' then raise; end if; end;
 perform ed_calendar('save',payload||'{"scheduled_at":"2026-06-01T00:00:00+09:00"}');
 info:=ed_calendar('previewMonth','{"month":"2026-05"}');
 if info->>'photos'<>'3' or info->>'count'<>'3' then raise exception 'preview %',info; end if;
 perform ed_calendar('clearMonth',info||'{"month":"2026-05","confirm":"2026-05"}');
 if (select count(*) from appointments)<>1 or (select sum(booking_count) from age_statistics)<>1
   or jsonb_array_length(ed_calendar('pendingPhotos','{"month":"2026-05"}'))<>3 then raise exception 'month clear'; end if;
 perform ed_calendar('removedPhotos','{"month":"2026-05","keys":["one.jpg","three.jpg"]}');
 if ed_calendar('pendingPhotos','{"month":"2026-05"}')<>'["two.jpg"]' then raise exception 'retry'; end if;
end $$;
rollback;
