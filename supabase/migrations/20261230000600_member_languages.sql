begin;
set local lock_timeout='5s';
alter table public.club_members add column description_en text not null default '';
grant select(description_en) on public.club_members to anon,authenticated;
create or replace function public.ed_member_edit(op text, data jsonb) returns jsonb
language plpgsql security invoker set search_path=pg_catalog,public as $$
declare
  target uuid := (data->>'id')::uuid;
  previous club_members;
  saved club_members;
  ids uuid[];
  serial text := nullif(trim(data->>'serial_number'),'');
  next_number int;
begin
  -- Serialize edits so a reorder cannot silently drop a member or overwrite a newer order.
  perform pg_advisory_xact_lock(3012026);
  if op='order' then
    select array_agg(id order by sort_order,serial_number) into ids from club_members;
    if to_jsonb(ids) is distinct from data->'before' then raise exception 'stale'; end if;
    if jsonb_array_length(data->'ids')<>cardinality(ids) or
       (select count(distinct value::uuid) from jsonb_array_elements_text(data->'ids')
          where value::uuid=any(ids))<>cardinality(ids) then raise exception 'invalid'; end if;
    update club_members m set sort_order=o.n::integer
      from jsonb_array_elements_text(data->'ids') with ordinality o(id,n)
      where m.id=o.id::uuid and m.sort_order<>o.n;
    return 'true';
  end if;
  if target is not null then
    select * into previous from club_members where id=target for update;
    if not found or previous.updated_at is distinct from (data->>'updated_at')::timestamptz then
      raise exception 'stale';
    end if;
  end if;
  if op='delete' and target is not null then
    delete from club_members where id=target;
  elsif op='save' then
    if target is null then
      -- The advisory lock above covers both number allocation and insertion.
      if serial is null then
        select coalesce(max(serial_number)::integer,0)+1 into next_number from club_members;
        if next_number>99999 then
          select n into next_number from generate_series(1,99999) as n
          where not exists(select 1 from club_members where serial_number=lpad(n::text,5,'0'))
          order by n limit 1;
          if not found then raise exception 'serials exhausted'; end if;
        end if;
        serial:=lpad(next_number::text,5,'0');
      end if;
      insert into club_members(serial_number,name,image_key,minimum_length,birth_date,description,description_en,status,sort_order)
        values(serial,trim(data->>'name'),data->>'image_key',(data->>'minimum_length')::numeric,
        nullif(data->>'birth_date','')::date,data->>'description',coalesce(data->>'description_en',''),data->>'status',
        (select coalesce(min(sort_order),1)-1 from club_members)) returning * into saved;
    else
      update club_members set serial_number=coalesce(serial,previous.serial_number),name=trim(data->>'name'),
        image_key=coalesce(data->>'image_key',previous.image_key),minimum_length=(data->>'minimum_length')::numeric,
        birth_date=nullif(data->>'birth_date','')::date,description=data->>'description',
        description_en=coalesce(data->>'description_en',previous.description_en),status=data->>'status'
        where id=target returning * into saved;
    end if;
  else raise exception 'invalid'; end if;
  return jsonb_build_object('saved',saved,'remove',case when previous.image_key is distinct from saved.image_key then previous.image_key end);
end $$;
revoke all on function public.ed_member_edit(text,jsonb) from public,anon,authenticated;
grant execute on function public.ed_member_edit(text,jsonb) to service_role;
commit;
