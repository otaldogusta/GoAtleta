import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";

const db = new PGlite();
const org = "00000000-0000-4000-8000-000000000001";
const other = "00000000-0000-4000-8000-000000000002";
const user = "00000000-0000-4000-8000-000000000003";
const migration = new URL("../../supabase/migrations/20261126210000_my_student_class_history.sql", import.meta.url);
const read = async (id, organization = org) =>
  (await db.query("select * from public.get_my_student_class_history($1,$2)", [id, organization])).rows;

try {
  await db.exec(`
    create role authenticated;
    create role anon;
    create schema auth;
    create function auth.uid() returns uuid language sql stable as
      $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
    create table students(id text, organization_id uuid, student_user_id uuid,
      classid text, membership_status text, deleted_at timestamptz);
    create table student_class_enrollments(student_id text, organization_id uuid, class_id text, status text);
    create table classes(id text, organization_id uuid, name text, unit text);
    insert into students values ('self','${org}','${user}','current','active',null),
      ('legacy','${other}','${user}','legacy-class','active',null),
      ('other-student','${org}','${other}','current','active',null),
      ('removed','${org}','${user}','current','active',now());
    insert into classes values ('current','${org}','Turma A','Unidade A'),
      ('former','${org}','Turma B','Unidade B'),('legacy-class','${other}','Turma C','Unidade C');
    insert into student_class_enrollments values ('self','${org}','current','active'),
      ('self','${org}','former','inactive'),('self','${org}','legacy-class','inactive'),
      ('other-student','${org}','current','active');
  `);
  await db.exec(await readFile(migration, "utf8"));
  await db.query("select set_config('request.jwt.claim.sub',$1,false)", [user]);
  await db.exec("set role authenticated");
  assert.deepEqual(await read("self"), [
    { class_id: "current", class_name: "Turma A", unit: "Unidade A", status: "active" },
    { class_id: "former", class_name: "Turma B", unit: "Unidade B", status: "inactive" },
  ]);
  assert.deepEqual(await read("self", other), []);
  assert.deepEqual(await read("other-student"), []);
  assert.deepEqual(await read("removed"), []);
  assert.deepEqual((await read("legacy", other)).map(row => row.status), ["active"]);
  await db.exec(`reset role; update student_class_enrollments set status='inactive'
    where student_id='self' and class_id='current'; set role authenticated;`);
  assert.deepEqual((await read("self")).map(row => row.status), ["inactive", "inactive"]);
  await db.exec("reset role; set role anon");
  await assert.rejects(() => read("self"), error => error.code === "42501");
  console.log("Histórico próprio, vínculos legados e isolamento conferidos em PostgreSQL local.");
} finally {
  await db.close();
}
