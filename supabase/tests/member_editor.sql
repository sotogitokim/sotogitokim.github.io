begin;
set local role service_role;
do $$
declare
  a jsonb;
  b jsonb;
  sort_args jsonb;
  args jsonb := '{"description_en":"English","name":"Test","image_key":"a.jpg","minimum_length":4,"description":"hello","status":"DRAFT"}';
begin
  insert into member_image_cleanup values('a.jpg',now()+interval '10 minutes');
  a:=ed_member_edit('save',args||'{"staged":true}')->'saved';
  assert not exists(select 1 from member_image_cleanup);
  assert not a ?| array['description','description_en','image_key'];
  b:=ed_member_edit('save',args||'{"image_key":"b.jpg"}')->'saved';
  assert a->>'serial_number' ~ '^[0-9]{5}$' and b->>'serial_number' ~ '^[0-9]{5}$';
  assert a->>'serial_number'<>b->>'serial_number';
  assert (select serial_number from club_members order by sort_order limit 1)=b->>'serial_number';
  sort_args:=jsonb_build_object('before',jsonb_build_array(b->'id',a->'id'),
    'ids',jsonb_build_array(a->'id',b->'id'));
  begin
    perform ed_member_edit('order',sort_args||'{"timestamps":[]}');
    raise exception 'accepted stale reorder';
  exception when raise_exception then
    if sqlerrm <> 'stale' then raise; end if;
  end;
  sort_args:=sort_args||jsonb_build_object('timestamps',jsonb_build_array(b->'updated_at',a->'updated_at'));
  assert ed_member_edit('order',sort_args)->'versions' ? (a->>'id');
  assert (select serial_number from club_members order by sort_order limit 1)=a->>'serial_number';
  begin
    perform ed_member_edit('delete',a);
    raise exception 'accepted stale deletion';
  exception when raise_exception then
    if sqlerrm <> 'stale' then raise; end if;
  end;
  select to_jsonb(m) into a from club_members m where m.id=(a->>'id')::uuid;
  if b->>'serial_number'='00015' then delete from club_members where id=(b->>'id')::uuid; end if;
  a:=ed_member_edit('save',(a-'image_key'-'description_en')||'{"serial_number":"00015","status":"PUBLISHED","birth_date":"2026-12-30"}')->'saved';
  select to_jsonb(m) into a from club_members m where m.id=(a->>'id')::uuid;
  assert a->>'serial_number'='00015' and a->>'description_en'='English';
  assert a->>'image_key'='a.jpg';
  insert into member_image_cleanup values ('replacement.jpg',now()+interval '10 minutes');
  assert ed_member_edit('save',a||'{"image_key":"replacement.jpg","staged":true}')->>'remove'='a.jpg';
  assert ed_member_cleanup()='["a.jpg"]'::jsonb;
  select to_jsonb(m) into a from club_members m where m.id=(a->>'id')::uuid;
  assert ed_member_edit('delete',a)->>'remove'='replacement.jpg';
  assert ed_member_cleanup() @> '["replacement.jpg"]'::jsonb;
  insert into member_image_cleanup(object_key) values('pending.jpg');
  insert into member_image_cleanup(object_key) select image_key from club_members;
  insert into member_image_cleanup values ('interrupted.jpg',now()+interval '10 minutes');
  assert jsonb_array_length(ed_member_cleanup())=3;
  begin
    perform ed_member_edit('save',args||'{"image_key":"pending.jpg","staged":true}');
    raise exception 'accepted expired upload';
  exception when raise_exception then
    if sqlerrm <> 'stale' then raise; end if;
  end;
end $$;
rollback;
