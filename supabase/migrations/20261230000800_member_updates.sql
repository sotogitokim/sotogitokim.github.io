begin;
set local lock_timeout='5s';
-- Stage uploads before PUT. The key reservation and the member update
-- are resolved in the same transaction. Only unreferenced keys may be retried.
create table public.member_image_cleanup(
  object_key text primary key,
  retry_after timestamptz not null default now()
);
alter table public.member_image_cleanup enable row level security;
revoke all on public.member_image_cleanup from public,anon,authenticated;
grant select,insert,delete on public.member_image_cleanup to service_role;

create function public.ed_member_cleanup() returns jsonb
language sql stable security invoker set search_path=pg_catalog,public as $$
  select coalesce(jsonb_agg(object_key),'[]'::jsonb) from (
    select object_key from member_image_cleanup q
    where q.retry_after<=now() and not exists(
      select 1 from club_members m where m.image_key=q.object_key
    ) order by retry_after limit 10
  ) pending;
$$;
revoke all on function public.ed_member_cleanup() from public,anon,authenticated;
grant execute on function public.ed_member_cleanup() to service_role;

create or replace function public.ed_member_edit(op text, data jsonb) returns jsonb
language plpgsql security invoker set search_path=pg_catalog,public as $$
declare
  target uuid := (data->>'id')::uuid;
  previous club_members;
  saved club_members;
  ids uuid[];
  versions jsonb;
  obsolete text;
  serial text := nullif(trim(data->>'serial_number'),'');
begin
  -- Serialize edits so a reorder cannot silently drop a member or overwrite a newer order.
  perform pg_advisory_xact_lock(3012026);
  if op='order' then
    select array_agg(id order by sort_order,serial_number) into ids from club_members;
    if to_jsonb(ids) is distinct from data->'before' then raise exception 'stale'; end if;
    -- Old clients reload the list after each reorder. New clients reuse card data.
    if data ? 'timestamps' and exists(
      select 1 from unnest(ids) with ordinality o(id,n)
      join club_members m on m.id=o.id
      where m.updated_at is distinct from (data->'timestamps'->>(o.n::int-1))::timestamptz
    ) then raise exception 'stale'; end if;
    if jsonb_array_length(data->'ids')<>cardinality(ids) or
       (select count(distinct value::uuid) from jsonb_array_elements_text(data->'ids')
          where value::uuid=any(ids))<>cardinality(ids) then raise exception 'invalid'; end if;
    with changed as (
    update club_members m set sort_order=o.n::integer
      from jsonb_array_elements_text(data->'ids') with ordinality o(id,n)
      where m.id=o.id::uuid and m.sort_order<>o.n
      returning m.id,m.updated_at
    ) select coalesce(jsonb_object_agg(id,updated_at),'{}') into versions from changed;
    return jsonb_build_object('versions',versions);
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
    if data ? 'image_key' then
      delete from member_image_cleanup where object_key=data->>'image_key' and retry_after>clock_timestamp();
      if data->>'staged'='true' and not found then raise exception 'stale'; end if;
    end if;
    if target is null then
      -- The advisory lock above covers both number allocation and insertion.
      if serial is null then
        for attempt in 1..16 loop
          serial:=lpad(floor(random()*100000)::int::text,5,'0');
          exit when not exists(select 1 from club_members where serial_number=serial);
          serial:=null;
        end loop;
        if serial is null then
          select lpad(n::text,5,'0') into serial from generate_series(0,99999) n
            where not exists(select 1 from club_members where serial_number=lpad(n::text,5,'0'))
            order by random() limit 1;
          if not found then raise exception 'serials exhausted'; end if;
        end if;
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
  if previous.image_key is distinct from saved.image_key and previous.image_key is not null
     and not exists(select 1 from club_members where image_key=previous.image_key) then
    obsolete:=previous.image_key;
    insert into member_image_cleanup(object_key) values(obsolete) on conflict do nothing;
  end if;
  return jsonb_build_object('saved',case when saved.id is not null then jsonb_build_object(
    'id',saved.id,'serial_number',saved.serial_number,'name',saved.name,
    'status',saved.status,'updated_at',saved.updated_at) end,'remove',obsolete);
end $$;
revoke all on function public.ed_member_edit(text,jsonb) from public,anon,authenticated;
grant execute on function public.ed_member_edit(text,jsonb) to service_role;
commit;
