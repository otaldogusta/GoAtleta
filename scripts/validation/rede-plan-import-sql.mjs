import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";

const db = new PGlite();
const org = "10000000-0000-4000-9000-000000000001";
const other = "10000000-0000-4000-9000-000000000002";
const actor = "20000000-0000-4000-9000-000000000001";
const migration = name => readFile(new URL("../../supabase/migrations/" + name, import.meta.url), "utf8");
const activity = [{ modality: "futebol", category: "" }];
const base = { row: 1, name: "Aluna Teste", birthDate: "2012-01-01", plan: "Plano A" };
const reconcile = async (rows, expected = null, tenant = org) => (await db.query(
  "select public.reconcile_rede_plan_import($1,$2,$3) as decisions",
  [tenant, JSON.stringify(rows), expected === null ? null : JSON.stringify(expected)],
)).rows[0].decisions;
try {
  await db.exec(`create schema private; create schema auth; create role anon; create role authenticated; create role service_role;
    create table organizations(id uuid primary key);
    create table students(id text primary key, organization_id uuid, name text, birthdate date, membership_status text);
    create table data_subject_requests(student_id text,request_type text,anonymized_at timestamptz);
    create table organization_members(organization_id uuid,user_id uuid,role_level integer);
    create function auth.uid() returns uuid language sql as $$ select '${actor}'::uuid $$;
    create function public.is_org_admin(uuid) returns boolean language sql as $$ select $1='${org}' $$;
    create function public.can_manage_student_invites(text,uuid) returns boolean language sql as $$ select false $$;
    insert into organizations values ('${org}'),('${other}');
    insert into organization_members values ('${org}','${actor}',50);
    insert into students values ('a','${org}','Aluna Teste','2012-01-01','active'),
      ('x','${other}','Aluna Teste','2012-01-01','active'),('b','${org}','Outra Aluna','2012-01-01','inactive');`);
  const identity = await migration("20261128174000_reconcile_student_import_documents.sql");
  await db.exec(identity.slice(0,identity.indexOf("create or replace function public.reconcile_student_import_documents")));
  await db.exec(await migration("20261128230317_student_sport_participations.sql"));
  await db.exec(await migration("20261128230320_rede_plan_import.sql"));
  await db.exec("set role authenticated");
  const rule = async (plan, items, before = []) => db.query("select public.set_rede_plan_participations($1,$2,$3,$4)",
    [org,plan,JSON.stringify(items),JSON.stringify(before)]);
  await rule("Plano A", activity);
  await assert.rejects(reconcile([base],null,other),{code:"42501"});
  for (const [changes, status] of [[{ name:"Outra Aluna" },"inactive"],[{ birthDate:"" },"incomplete"],[{name:"Nome diferente"},"identity"],[{ plan:"X" },"unmapped"],[{ plan:"" },"missing_plan"]]) {
    assert.equal((await reconcile([{ ...base, ...changes }]))[0].status,status);
  }
  assert.deepEqual((await reconcile([base,{...base,row:2}])).map(r => r.status),["duplicate","duplicate"]);
  const ready = await reconcile([base]);
  assert.equal(ready[0].status,"ready");
  assert.equal(ready[0].studentId,"a");
  assert.deepEqual(ready[0].activities,activity);
  await rule("Plano A",[],activity);
  await assert.rejects(reconcile([base],ready),/PLAN_PREVIEW_CHANGED/);
  await rule("Plano A",activity);
  await db.exec(`reset role; insert into students values('dup','${org}','Aluna Teste','2012-01-01','active'); set role authenticated`);
  assert.equal((await reconcile([base]))[0].status,"ambiguous");
  await assert.rejects(reconcile([base],ready),/PLAN_PREVIEW_CHANGED/);
  await db.exec("reset role; delete from students where id='dup'; set role authenticated");
  await reconcile([base],ready);
  assert.equal((await reconcile([base]))[0].status,"existing");
  await rule("Plano B",activity);
  const b = {...base,plan:"Plano B",row:2};
  assert.equal((await reconcile([b]))[0].status,"plan_change");
  const combined = await reconcile([base,b]);
  assert.deepEqual(combined.map(r=>r.status),["existing","ready"]);
  await reconcile([base,b],combined);
  assert.equal((await reconcile([base]))[0].status,"plan_change");
  await assert.rejects(reconcile([base,b],combined),/PLAN_PREVIEW_CHANGED/);
  console.log("PASS Rede plan import, review and stale confirmation");
} finally {
  await db.close();
}
