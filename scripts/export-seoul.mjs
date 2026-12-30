// Run from the repository root. The CLI must be logged into the source project.
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
const ref = "sqhqqcmcizagglygdhlq";
const tables = [
  "work_locations",
  "appointments",
  "appointment_customers",
  "appointment_consents",
  "appointment_tattoos",
  "appointment_images",
  "booking_statistics",
  "age_statistics",
  "ed_calendar_removals",
];
const names = tables.map((t) => "'" + t + "'").join(",");
const query = tables
  .map(
    (t) => `
  select '${t}' as name, count(*) as n,
    encode(convert_to(coalesce(jsonb_agg(to_jsonb(r)), '[]')::text, 'UTF8'), 'hex') as data
  from public.${t} r`,
  )
  .join(" union all ");
const output = execFileSync(
  process.env.SUPABASE_BIN || "supabase",
  ["db", "query", "--remote=" + ref, "--read-only", query, "-o", "json"],
  {
    encoding: "utf8",
    maxBuffer: 32 * 1024 * 1024,
    stdio: ["ignore", "pipe", "inherit"],
  },
);
const { rows } = JSON.parse(output);
if (rows.length !== tables.length) throw Error("Incomplete snapshot");
const schema = readdirSync("supabase/migrations")
  .filter((f) => f.endsWith(".sql"))
  .sort()
  .map((f) =>
    readFileSync("supabase/migrations/" + f, "utf8")
      .replace(/^begin;\s*$/im, "")
      .replace(/commit;\s*$/i, "")
      .replace(/-- 적용 결과 6행을 확인한다\.[\s\S]*$/, ""),
  )
  .join("\n");
const now = new Date().toISOString();
let sql = `-- everything-donut-seoul · ${now}
-- 새 프로젝트의 SQL Editor에서 전체 실행. 실제 예약 정보가 포함된 비공개 파일입니다.
-- 아래 hex 값은 암호화되지 않았습니다. 공유하거나 Git에 올리지 마세요.
begin;
do $guard$
begin
  if exists(select from pg_class where relnamespace='public'::regnamespace and relname in (${names}))
    or exists(select from pg_proc where pronamespace='public'::regnamespace and proname in
      ('ed_booking_fields','ed_calendar','ed_calendar_write','ed_work_stats','ed_record_completion'))
  then raise exception 'Target is not empty. No changes made.'; end if;
end $guard$;
${schema}
-- Preserve original updated_at while importing existing bookings.
set local time zone 'UTC';
alter table public.appointments disable trigger ed_booking_fields;
do $restore$
declare snapshot jsonb;
begin
`;
for (const table of tables) {
  const entry = rows.find((r) => r.name === table);
  if (
    !entry ||
    !/^[a-f0-9]+$/.test(entry.data) ||
    !Number.isSafeInteger(Number(entry.n))
  )
    throw Error("Unexpected export: " + table);
  const records = JSON.parse(Buffer.from(entry.data, "hex").toString("utf8"));
  if (records.length !== Number(entry.n))
    throw Error("Incomplete export: " + table);
  console.log(table, records.length);
  sql += `
  snapshot:=convert_from(decode('${entry.data}','hex'),'UTF8')::jsonb;
  insert into public.${table} ${table === "work_locations" ? "overriding system value" : ""}
    select * from jsonb_populate_recordset(null::public.${table},snapshot);
  if (select count(*) from public.${table}) <> ${records.length}
     or exists(select value from jsonb_array_elements(snapshot)
               except all select to_jsonb(r) from public.${table} r)
  then raise exception 'Restore mismatch: ${table}'; end if;
`;
}
sql += `end $restore$;
alter table public.appointments enable trigger ed_booking_fields;
select setval(pg_get_serial_sequence('public.work_locations','id'),
  coalesce(max(id),1),max(id) is not null) from public.work_locations;
do $security$
begin
  if exists(select from pg_class where relnamespace='public'::regnamespace
    and relname in (${names}) and (not relrowsecurity
      or has_table_privilege('anon',oid,'SELECT,INSERT,UPDATE,DELETE')
      or has_table_privilege('authenticated',oid,'SELECT,INSERT,UPDATE,DELETE')))
  then raise exception 'Unsafe table privileges'; end if;
end $security$;
commit;
${tables.map((t) => "select '" + t + "' as table_name, count(*) as rows from public." + t).join("\nunion all\n")};
`;
mkdirSync(".private-migration", { recursive: true, mode: 0o700 });
const file =
  ".private-migration/everything-donut-seoul-" +
  now.replace(/[:.]/g, "-") +
  ".sql";
writeFileSync(file, sql, { mode: 0o600, flag: "wx" });
console.log(file);
