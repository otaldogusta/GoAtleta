import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";

const db = new PGlite({ extensions: { pgcrypto } });
const org = "dac10000-0000-4000-9000-000000000001";
const foreign = "dac10000-0000-4000-9000-000000000002";
const actor = "dad10000-0000-4000-9000-000000000001";
const otherActor = "dad10000-0000-4000-9000-000000000002";
const cpf = "52998224725", guardianCpf = "11144477735";
const hash = (key, value) => createHmac("sha256", key).update(value).digest("hex");
const mig = (name) => readFile(new URL("../../supabase/migrations/" + name, import.meta.url), "utf8");
const row = {
  n: 3, name: "Átleta Fictício", birth: "2010-01-01", guardian_name: "Responsável Fictício",
  cpf, rg: null, guardian_cpf: guardianCpf, guardian_hmac: hash("guardian",guardianCpf),
  athlete_as_guardian_hmac: hash("guardian",cpf),
};
async function call(rows=[row], run=null, who=actor, tenant=org) {
  const source=hash("edge-test",JSON.stringify(rows));
  return (await db.query("select public.reconcile_student_import_documents($1,$2,$3,$4,$5) result",
    [tenant,who,JSON.stringify(rows),source,run])).rows[0].result;
}
async function reason(input, expected) {
  const preview=await call([input]);
  assert.deepEqual(preview.rows[0].flags,[expected]);
  assert.equal(preview.summary.update,0);
  assert.equal(preview.summary.create,0);
}
try {
  await db.exec("create role authenticated; create role anon; create role service_role bypassrls; create schema auth; create schema extensions; create extension pgcrypto with schema extensions;");
  await db.exec("create table auth.users(id uuid primary key); create table public.organizations(id uuid primary key); create table public.organization_members(organization_id uuid,user_id uuid,role_level int); create table public.classes(id text primary key);");
  await db.exec("create function public.is_org_admin(uuid) returns boolean language sql as 'select false';");
  await db.exec("create table public.students(id text primary key,organization_id uuid not null,name text,ra text,birthdate date,guardian_name text,deleted_at timestamptz,membership_status text,rg text,cpf_input text,cpf_hmac text,cpf_masked text,cpf_encrypted bytea,cpf_encryption_version int);");
  await db.exec(await mig("2026022606_students_import_v1.sql"));
  await db.exec("create function public.get_student_cpf_hmac_secret() returns text language sql as 'select ''athlete-test''::text'; create function public.get_student_cpf_enc_secret() returns text language sql as 'select ''encryption-test''::text';");
  await db.exec(await mig("20260703133701_restrict_cpf_secret_rpc_access.sql"));
  await db.exec("create trigger trg_students_apply_documents_fields before insert or update on public.students for each row execute function public.students_apply_documents_fields();");
  await db.exec(await mig("20261128174000_reconcile_student_import_documents.sql"));
  await db.query("insert into public.organizations values ($1),($2)",[org,foreign]);
  await db.query("insert into auth.users values ($1),($2)",[actor,otherActor]);
  await db.query("insert into public.organization_members values ($1,$2,50),($1,$3,50)",[org,actor,otherActor]);
  // Legacy raw RG and normalized-only records both exist. Preserve existing history/status.
  await db.query("insert into public.students(id,organization_id,name,birthdate,guardian_name,rg,membership_status) values ('s1',$1,'Atleta Ficticio','2010-01-01','Responsavel Ficticio',$2,'inactive'),('other',$3,'Atleta Ficticio','2010-01-01','Responsavel Ficticio',null,'active')",[org,cpf,foreign]);
  await db.exec("grant usage on schema extensions to service_role; grant all on public.students,public.organization_members,public.student_import_runs,public.student_import_logs to service_role; set role service_role");
  await reason({...row, guardian_name:""}, "DOCUMENT_HOLDER_REVIEW");
  await reason({...row, guardian_name:"", cpf:null, rg:cpf}, "DOCUMENT_HOLDER_REVIEW");
  await reason({...row, guardian_name:"Outro responsável"}, "DOCUMENT_HOLDER_REVIEW");
  await reason({...row, name:"Pessoa distinta"}, "DOCUMENT_IDENTITY_REVIEW");
  await reason({...row, cpf:null, rg:"65489711", guardian_cpf:null,guardian_hmac:null}, "DOCUMENT_VALUE_CONFLICT");
  assert.equal((await call([row,{...row,n:4}])).summary.conflict,2);
  assert.equal((await call([row],null,actor,foreign).then(()=>false,()=>true)),true);
  const preview=await call();
  assert.equal(preview.rows[0].studentId,"s1"); assert.equal(preview.summary.update,1);
  await assert.rejects(()=>call([row], preview.runId,otherActor),/DOCUMENT_PREVIEW_REQUIRED/);
  await assert.rejects(()=>call([{...row,guardian_name:"Mudou"}],preview.runId),/DOCUMENT_PREVIEW_REQUIRED/);
  // Competing identity after preview must invalidate the original preview.
  await db.query("insert into public.students(id,organization_id,name,birthdate) values('second',$1,'Atleta Ficticio','2010-01-01')",[org]);
  await assert.rejects(()=>call([row],preview.runId),/DOCUMENT_PREVIEW_STALE/);
  await db.exec("delete from public.students where id='second'");
  const applied=await call([row],preview.runId);
  assert.equal(applied.summary.update,1);assert.equal(applied.summary.create,0);
  assert.equal((await call([row],preview.runId)).idempotent,true);
  const saved=(await db.query("select cpf_hmac,cpf_input,cpf_masked,cpf_encrypted is not null as encrypted,guardian_cpf_hmac,rg,rg_normalized,membership_status from public.students where id='s1'")).rows[0];
  assert.deepEqual(saved,{cpf_hmac:hash("athlete-test",cpf),cpf_input:null,cpf_masked:"***.***.***-25",encrypted:true,guardian_cpf_hmac:hash("guardian",guardianCpf),rg:null,rg_normalized:null,membership_status:"inactive"});
  assert.equal((await call()).summary.skip,1);
  const logs=(await db.query("select to_jsonb(l)::text val from public.student_import_logs l")).rows;
  for(const value of [cpf,guardianCpf,row.guardian_hmac,saved.cpf_hmac]) {
    assert.ok(!JSON.stringify([logs,applied,preview]).includes(value),"document leaked into result or audit");
  }
  // The optional soft-delete column exists in hosted installations but not in
  // every installation created from the migration history. Exercise both.
  await db.exec("reset role; update public.students set deleted_at=now() where id='s1'; set role service_role");
  await reason(row,"DOCUMENT_IDENTITY_REVIEW");
  await db.exec("reset role; alter table public.students drop column deleted_at; set role service_role");
  const legacyInput={...row,cpf:null,rg:"00875634X",guardian_cpf:null,guardian_hmac:null,athlete_as_guardian_hmac:null};
  const legacyPreview=await call([legacyInput]);
  assert.equal(legacyPreview.summary.update,1);
  assert.equal((await call([legacyInput],legacyPreview.runId)).summary.update,1);
  assert.equal((await db.query("select rg from public.students where id='s1'")).rows[0].rg,"00875634X");
  await db.exec("reset role; set role authenticated");
  await assert.rejects(()=>call(),/permission denied/);
  console.log("[student-import-documents] update-only, identity review, actor/org scope, receipt binding, stale plan, replay, CPF trigger, sanitized logs passed.");
} finally {
  await db.close();
}
