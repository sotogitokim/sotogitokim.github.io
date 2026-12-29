begin;
set local role service_role;
do $$
declare
 payload jsonb := '{"scheduled_at":"2026-05-01T00:30:00+09:00","status":"COMPLETED","total_price":120000,
 "title":"샘플 예약","customer":{"name":"TEST","birth_date":"1995-01-01","health_status":true,"tattoo_experience":true},
 "consent":{"adult_confirmed":true,"personal_consent":true,"health_consent":true,"guide_confirmed":true,"photo_consent":false,"consent_date":"2026-04-01","consent_version":"v1.0"},
 "tattoos":[{"size_cm":10,"body_part":"팔"},{"size_cm":5,"style":"레터링"}]}';
 ref jsonb;
 info jsonb;
 stats jsonb;
 photo jsonb;
begin
 ref:=ed_calendar_write('save',payload);
 if length(ref->>'code')<>5 or (ref->>'total_price')::numeric<>120000 then raise exception 'receipt'; end if;
 info:=ed_calendar('detail',ref);
 if ref->>'title' is distinct from '샘플 예약' or info->>'title' is distinct from '샘플 예약'
    or ed_calendar('month','{"month":"2026-05"}')->0->>'title' is distinct from '샘플 예약'
    or not info->'tattoos' @> '[{"body_part":"팔"},{"style":"레터링"}]'::jsonb
    or info->'customer'->>'tattoo_experience' is distinct from 'true'
 then raise exception 'booking fields'; end if;
 begin
   perform ed_calendar_write('save',payload||jsonb_build_object('title',repeat('가',31)));
   raise exception 'long title accepted';
 exception when string_data_right_truncation then null; end;
 if info->>'time'<>'00:30' or jsonb_array_length(ed_calendar('month','{"month":"2026-05"}'))<>1 then raise exception 'timezone'; end if;
 perform ed_calendar('save',info);
 stats:=ed_calendar('stats','{}');
 if stats->>'count'<>'1' or (stats->>'total')::numeric<>120000 or jsonb_array_length(stats->'works')<>2 or (select count(age_group) from booking_statistics)<>1 then raise exception 'stats'; end if;
 photo:=ref||jsonb_build_object('image',ed_calendar('attach',ref||'{"key":"test.jpg"}'));
 if ed_calendar('image',photo)<>'"test.jpg"' then raise exception 'image'; end if;
 perform ed_calendar('detach',photo);
 perform ed_calendar('save',ed_calendar('detail',ref)||'{"status":"CONFIRMED"}');
 if (select count(age_group) from booking_statistics)<>0 then raise exception 'age'; end if;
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
 if exists(select from appointments where title is not null) then raise exception 'expired title'; end if;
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
 if (select count(*) from appointments)<>1 or (select count(age_group) from booking_statistics)<>2
   or jsonb_array_length(ed_calendar('pendingPhotos','{"month":"2026-05"}'))<>3 then raise exception 'month clear'; end if;
 perform ed_calendar('removedPhotos','{"month":"2026-05","keys":["one.jpg","three.jpg"]}');
 if ed_calendar('pendingPhotos','{"month":"2026-05"}')<>'["two.jpg"]' then raise exception 'retry'; end if;
 stats:=ed_calendar('stats','{"report":2}');
 if stats->>'count'<>'2' or stats->>'tattoos'<>'4' then raise exception 'independent statistics %',stats; end if;
 ref:=ed_calendar_write('save',payload||'{"currency":"USD","duration":85,"deposit":50.10,"total_price":300.55,"country":"AU","city":"Sydney","tattoos":[{"size_cm":10,"actual_price":300.55,"duration":55}]}');
 info:=ed_calendar('detail',ref||'{"singleDuration":true}');
 if info->>'duration' is distinct from '85' or info->'tattoos'->0->>'duration' is distinct from '55'
    or info ? 'estimated_duration' or info ? 'actual_duration' or ref->>'minutes' is distinct from '85'
    or (select minutes from booking_statistics where id=(ref->>'id')::uuid) is distinct from 85
    then raise exception 'duration mismatch'; end if;
 if info->>'city'<>'Sydney' or info->>'currency'<>'USD' or info->>'total_price'<>'300.55' then raise exception 'location or money'; end if;
 perform ed_calendar_write('save',info||'{"city":"sydney","total_price":333.33}');
 stats:=ed_calendar('stats','{"report":2,"country":"AU","city":"Sydney","currency":"USD","cuts":[10,12]}');
 if stats->>'count'<>'1' or not stats->'bookings' @> '[{"k":"summary","total":333.33}]'::jsonb
    or not stats->'groups' @> '[{"k":"size","label":"1","average":300.55,"minutes":55}]'::jsonb then raise exception 'group mismatch %',stats; end if;
 perform ed_calendar_write('delete',ed_calendar('detail',ref));
 if ed_calendar('stats','{"report":2,"currency":"USD"}')->>'count'<>'1' then raise exception 'retain deleted'; end if;
 ref:=ed_calendar_write('save',payload);
 perform ed_calendar_write('delete',ed_calendar('detail',ref)||'{"remove_stats":true}');
 if ed_calendar('stats','{"report":2}')->>'count'<>'3' then raise exception 'optional removal'; end if;
 ref:=ed_calendar_write('save',payload||'{"country":"JP","tattoos":[{"size_cm":1},{"size_cm":2},{"size_cm":4},{"size_cm":9},{"size_cm":15},{"size_cm":20},{"size_cm":30},{"size_cm":40},{"size_cm":50},{"size_cm":60},{"body_part":"손"}]}');
 stats:=ed_calendar('stats','{"report":2,"country":"JP"}');
 if jsonb_array_length(stats->'groups')<>10
    or not stats->'groups' @> '[{"k":"size","label":"8","n":2},{"k":"size","label":null,"n":1}]'::jsonb
    or exists(select from jsonb_array_elements(stats->'groups') g where g->>'k'<>'size')
    or exists(select from jsonb_array_elements(stats->'bookings') b where b->>'k'='experience')
    or exists(select from booking_statistics cross join lateral jsonb_array_elements(works) w where jsonb_array_length(w)<>3)
 then raise exception 'size buckets %',stats; end if;
 begin
   perform ed_calendar_write('save',payload||'{"total_price":3.15,"currency":"KRW"}');
   raise exception 'fractional krw accepted';
 exception when others then if sqlerrm<>'invalid' then raise;end if;end;
end $$;
rollback;
