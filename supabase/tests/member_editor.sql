begin;
set local role service_role;
do $$
declare
  a jsonb;
  b jsonb;
  args jsonb := '{"description_en":"English","name":"Test","image_key":"a.jpg","minimum_length":4,"description":"hello","status":"DRAFT"}';
begin
  a:=ed_member_edit('save',args)->'saved';
  b:=ed_member_edit('save',args||'{"image_key":"b.jpg"}')->'saved';
  assert a->>'serial_number' ~ '^[0-9]{5}$' and b->>'serial_number' ~ '^[0-9]{5}$';
  assert a->>'serial_number'<>b->>'serial_number';
  assert (select serial_number from club_members order by sort_order limit 1)=b->>'serial_number';
  perform ed_member_edit('order',jsonb_build_object('before',jsonb_build_array(b->'id',a->'id'),'ids',jsonb_build_array(a->'id',b->'id')));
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
  assert a->>'serial_number'='00015' and a->>'description_en'='English';
  assert a->>'image_key'='a.jpg';
  assert ed_member_edit('delete',a)->>'remove'='a.jpg';
end $$;
rollback;
