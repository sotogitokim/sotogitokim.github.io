-- 읽기 전용. 고객 정보나 실제 행은 표시하지 않는다.
with names(name) as (values ('appointments'),('appointment_customers'),
 ('appointment_tattoos'),('appointment_images'),('appointment_consents'),('age_statistics'))
select n.name as table_name,
  case when c.oid is null then 'missing' else 'exists' end as state,
  c.relrowsecurity as rls,
  case when c.oid is not null then
    has_table_privilege('anon', c.oid, 'SELECT,INSERT,UPDATE,DELETE') or
    has_table_privilege('authenticated', c.oid, 'SELECT,INSERT,UPDATE,DELETE')
  end as client_table_access,
  (select pg_get_constraintdef(oid) from pg_constraint where conrelid=c.oid and contype='p') as primary_key,
  (select count(*) from pg_constraint where conrelid=c.oid and contype='f') as foreign_keys,
  (select string_agg(attname || ' ' || format_type(atttypid,atttypmod), ', ' order by attnum)
   from pg_attribute where attrelid=c.oid and attnum>0 and not attisdropped) as columns
from names n left join pg_class c on c.oid=to_regclass('public.'||n.name)
order by n.name;
