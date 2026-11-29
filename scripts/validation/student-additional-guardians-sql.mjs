import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";

const db = new PGlite({ extensions: { pgcrypto } });
const migration = (name) => readFile(new URL("../../supabase/migrations/" + name, import.meta.url), "utf8");
const org = "dac10000-0000-4000-9000-000000000001";
const other = "dac10000-0000-4000-9000-000000000002";
const member = "dad10000-0000-4000-9000-000000000001";
const outsider = "dad10000-0000-4000-9000-000000000002";
const substitute = "dad10000-0000-4000-9000-000000000003";
const cpf = "11144477735";
const primaryCpf = "52998224725";
const athleteCpf = "12345678909";
const hash = (key, value) => createHmac("sha256", key).update(value).digest("hex");
const add = async ({ tenant = org, id = "one", actor = member, name = "Contato Teste",
  document = cpf, athlete = null, birth = null } = {}) => (await db.query(
  "select public.add_student_additional_guardian($1,$2,$3,$4,$5,$6,$7,$8) as contact",
  [tenant, id, actor, name, document, hash("edge-test", document), athlete, birth],
)).rows[0].contact;
const list = async (tenant = org) => (await db.query(
  "select * from public.list_student_additional_guardians($1,'one')", [tenant],
)).rows;

try {
  await db.exec(`create schema auth; create schema private; create schema extensions;
    create extension pgcrypto with schema extensions;
    create role anon; create role authenticated; create role service_role bypassrls;
    create table public.students(id text primary key, name text, organization_id uuid, classid text, birthdate date,
      guardian_name text, guardian_cpf_hmac text, cpf_hmac text, rg text, rg_normalized text, membership_status text);
    create table public.data_subject_requests(student_id text, request_type text, anonymized_at timestamptz);
    create table public.attendance_logs(studentid text, presence boolean);
    create table public.student_relationships(student_id text, status text);
    create table public.organization_members(organization_id uuid, user_id uuid, role_level integer);
    create table public.organization_member_permissions(organization_id uuid, user_id uuid, permission_key text, is_allowed boolean);
    create table public.classes(id text, organization_id uuid);
    create table public.class_staff(class_id text, organization_id uuid, user_id uuid);
    create table public.class_staff_substitutions(class_id text, organization_id uuid, absent_user_id uuid,
      replacement_user_id uuid, status text, starts_on date, ends_on date);
    create function public.default_member_permission(integer,text) returns boolean language sql as $$select true$$;
    create function auth.uid() returns uuid language sql stable as
      $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
    create function public.is_org_admin(id uuid) returns boolean language sql as
      $$select exists(select from public.organization_members where organization_id=id and user_id=auth.uid() and role_level>=50)$$;
    create function public.has_org_member_permission(id uuid, scope text) returns boolean language sql as
      $$select public.is_org_admin(id) and scope='students'$$;
    create function public.is_class_staff(text) returns boolean language sql as $$select false$$;
    create function public.get_student_cpf_hmac_secret() returns text language sql as $$select 'athlete-test'::text$$;`);
  const invites = await migration("20260825214632_atomic_student_invite_claim.sql");
  await db.exec(invites.slice(invites.indexOf("create or replace function public.can_manage_student_invites("),
    invites.indexOf('create policy "student_invites select own"')));
  const documents = await migration("20261128174000_reconcile_student_import_documents.sql");
  await db.exec(documents.slice(0,documents.indexOf("create or replace function public.reconcile_student_import_documents(")));
  await db.exec(await migration("20261128210332_student_additional_guardians.sql"));
  await db.query("insert into organization_members values ($1,$2,50)", [org,member]);
  await db.query(`insert into students(id,name,organization_id,birthdate,guardian_name,guardian_cpf_hmac,cpf_hmac,membership_status)
    values ('one','Átleta A',$1,'2012-01-02','Familiar Original',$2,$3,'active'),('two','Atleta B',$1,'2012-01-03',null,null,null,'active'),
    ('foreign','Atleta A',$4,'2012-01-02',null,null,null,'active')`, [org,hash("edge-test",primaryCpf),hash("athlete-test",athleteCpf),other]);
  await db.exec("insert into attendance_logs values ('one',true); insert into student_relationships values ('one','active'); set role service_role");
  await assert.rejects(() => add({actor:outsider}), {code:"42501"});
  await assert.rejects(() => add({tenant:other}), {code:"42501"});
  await assert.rejects(() => add({document:primaryCpf}), {code:"23505"});
  await assert.rejects(() => add({name:"FAMILIAR ORIGINAL"}), {code:"23505"});
  await assert.rejects(() => add({document:athleteCpf}), {code:"23505"});
  await assert.rejects(() => add({athlete:"Atleta B",birth:"2012-01-02"}), {code:"40001"});
  const contact = await add({athlete:"atleta a",birth:"2012-01-02"});
  assert.deepEqual(contact, {id:contact.id,name:"Contato Teste",cpf_last4:cpf.slice(-4)});
  assert.deepEqual(await add({name:"  CONTATO    TESTE "}), contact);
  await assert.rejects(() => add({name:"Outro Nome"}), {code:"23505"});
  await assert.rejects(() => add({document:"93541134780"}), {code:"23505"});
  assert.notEqual((await add({id:"two"})).id, contact.id); // Siblings may share a guardian.
  await db.exec("reset role");
  await db.query("insert into organization_members values ($1,$2,10),($1,$3,10)", [org,outsider,substitute]);
  await db.query("insert into classes values ('class-one',$1)", [org]);
  await db.query("insert into class_staff values ('class-one',$1,$2)", [org,outsider]);
  await db.exec("update students set classid='class-one' where id='one'; set role service_role");
  assert.deepEqual(await add({actor:outsider}), contact);
  await db.exec("reset role");
  await db.query("insert into class_staff_substitutions values ('class-one',$1,$2,$3,'active',current_date,current_date)", [org,outsider,substitute]);
  await db.exec("set role service_role");
  await assert.rejects(() => add({actor:outsider}), {code:"42501"});
  assert.deepEqual(await add({actor:substitute}), contact);
  await db.exec("reset role");
  await db.query("insert into organization_member_permissions values ($1,$2,'students',false)", [org,substitute]);
  await db.exec("set role service_role");
  await assert.rejects(() => add({actor:substitute}), {code:"42501"});
  await db.exec("reset role; insert into students(id,name,organization_id,birthdate) select 'duplicate',name,organization_id,birthdate from students where id='one'; set role service_role");
  await assert.rejects(() => add({athlete:"Atleta A",birth:"2012-01-02"}), {code:"40001"});
  await db.exec("reset role; set role authenticated");
  await db.query("select set_config('request.jwt.claim.sub',$1,false)", [member]);
  assert.deepEqual(await list(), [contact]);
  await assert.rejects(() => list(other), {code:"42501"});
  await assert.rejects(() => add(), {code:"42501"});
  await assert.rejects(() => db.query("select * from private.student_additional_guardians"), {code:"42501"});
  await db.exec("reset role; set role anon");
  await assert.rejects(() => list(), {code:"42501"});
  await db.exec("reset role; update public.students set membership_status='inactive' where id='one'");
  assert.deepEqual((await db.query("select guardian_name,guardian_cpf_hmac from students where id='one'")).rows,
    [{guardian_name:"Familiar Original",guardian_cpf_hmac:hash("edge-test",primaryCpf)}]);
  assert.deepEqual((await db.query("select * from attendance_logs")).rows,[{studentid:"one",presence:true}]);
  assert.deepEqual((await db.query("select * from student_relationships")).rows,[{student_id:"one",status:"active"}]);
  const stored = (await db.query("select * from private.student_additional_guardians where student_id='one'")).rows;
  assert.equal(stored.length, 1);
  assert.ok(!JSON.stringify(stored).includes(cpf));
  await db.exec("insert into data_subject_requests values ('one','deletion',null); update data_subject_requests set anonymized_at=now() where student_id='one'; set role service_role");
  await assert.rejects(() => add(), {code:"42501"});
  await db.exec("reset role");
  assert.deepEqual((await db.query("select student_id from private.student_additional_guardians")).rows, [{student_id:"two"}]);
  console.log("Additional guardians: protected CPF, identity, replay, conflicts, org scope, legacy, attendance and LGPD passed.");
} finally {
  await db.close();
}
