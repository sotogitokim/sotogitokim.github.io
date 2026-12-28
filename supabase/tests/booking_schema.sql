-- Run on a disposable local database after applying the migration.
begin;
set local role service_role;
do $test$
declare
  a uuid;
  b uuid;
  tattoo uuid;
  code text;
begin
  if has_table_privilege('anon','public.appointments','SELECT') or
     has_table_privilege('authenticated','public.appointment_customers','SELECT') then
    raise exception 'client access is not allowed';
  end if;
  insert into public.appointments(scheduled_at) values(now()) returning id,booking_code into a,code;
  if code !~ '[A-Z]' or code !~ '[0-9]' or length(code)<>5 then raise exception 'bad code'; end if;
  begin
    insert into public.appointments(scheduled_at,booking_code) values(now(),code);
    raise exception 'duplicate code accepted';
  exception when unique_violation then null;
  end;
  insert into public.appointments(scheduled_at) values(now()) returning id into b;
  insert into public.appointment_tattoos(appointment_id) values(a) returning id into tattoo;
  begin
    insert into public.appointment_images(appointment_id,tattoo_id,object_key,image_type)
      values(b,tattoo,'test/sample.jpg','reference');
    raise exception 'wrong parent accepted';
  exception when foreign_key_violation then null;
  end;
  insert into public.age_statistics(year,month,age_group) values(2026,12,'test');
  begin
    insert into public.age_statistics(year,month,age_group) values(2026,12,'test');
    raise exception 'duplicate group accepted';
  exception when unique_violation then null;
  end;
end $test$;
rollback;
