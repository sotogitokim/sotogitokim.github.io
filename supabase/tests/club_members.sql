-- Run on an empty disposable database.
begin;
set local role service_role;
do $$
declare
  original public.club_members;
  edited public.club_members;
begin
  insert into club_members(serial_number,name,image_key,minimum_length)
    values ('00001','A','members/a.webp',2.5) returning * into original;
  assert original.status = 'DRAFT';
  update club_members set status='PUBLISHED',description='**Hello**'
    where id=original.id returning * into edited;
  assert edited.updated_at>original.updated_at and edited.created_at=original.created_at;
  insert into club_members(serial_number,name,image_key,minimum_length)
    values ('00002','B','members/b.webp',1);
  begin
    update club_members set serial_number='00001' where serial_number='00002';
    raise exception 'accepted duplicate number';
  exception when unique_violation then null;
  end;
  begin
    update club_members set serial_number='1234';
    raise exception 'accepted short number';
  exception when check_violation then null;
  end;
  begin
    update club_members set minimum_length=0;
    raise exception 'accepted zero length';
  exception when check_violation then null;
  end;
end $$;
set local role anon;
do $$
begin
  assert (select array_agg(serial_number) from public.club_members)=array['00001'];
  assert (select description from public.club_members)='**Hello**';
  assert not has_column_privilege('public.club_members','birth_date','select');
  assert not has_table_privilege('public.club_members','insert');
end $$;
set local role authenticated;
do $$
begin
  assert (select array_agg(serial_number) from public.club_members)=array['00001'];
  assert not has_table_privilege('public.club_members','update');
end $$;
rollback;
