import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";

const db = new PGlite();
const org = "10000000-0000-4000-9000-000000000001";
const other = "10000000-0000-4000-9000-000000000002";
const athlete = "20000000-0000-4000-9000-000000000001";
const admin = "20000000-0000-4000-9000-000000000002";
const outsider = "20000000-0000-4000-9000-000000000003";
const signIn = (id) => db.query("select set_config('test.actor', $1, false)", [id]);
const get = async (student = "a", tenant = org) => (
  await db.query("select public.get_student_sport_interests($1, $2) as interests", [tenant, student])
).rows[0].interests;
const set = (interests, student = "a", tenant = org) => db.query(
  "select public.set_student_sport_interests($1, $2, $3)", [tenant, student, JSON.stringify(interests)]
);
const planModalities = async (student = "a", tenant = org) => (
  await db.query("select public.get_student_plan_sport_modalities($1, $2) as modalities", [tenant, student])
).rows[0].modalities;

try {
  await db.exec(`
    create schema private;
    create schema auth;
    create role anon;
    create role authenticated;
    create role service_role;
    create table public.organizations(id uuid primary key);
    create table public.students(id text primary key, organization_id uuid, student_user_id uuid, deleted_at timestamptz);
    create table public.data_subject_requests(student_id text, request_type text, anonymized_at timestamptz);
    create function auth.uid() returns uuid language sql stable
      as $$ select nullif(current_setting('test.actor', true), '')::uuid $$;
    create function public.is_org_admin(uuid) returns boolean language sql stable
      as $$ select $1 = '${org}'::uuid and auth.uid() = '${admin}'::uuid $$;
    create function public.can_manage_student_invites(text, uuid) returns boolean language sql stable as $$ select false $$;
    insert into public.organizations values ('${org}'), ('${other}');
    insert into public.students values
      ('a', '${org}', '${athlete}', null),
      ('b', '${org}', '${outsider}', null),
      ('c', '${other}', '${outsider}', null),
      ('d', '${org}', '${athlete}', now());
    insert into public.data_subject_requests values ('a', 'deletion', null);
  `);
  const participationMigration = new URL("../../supabase/migrations/20261128230317_student_sport_participations.sql", import.meta.url);
  await db.exec(await readFile(participationMigration, "utf8"));
  const migration = new URL("../../supabase/migrations/20261129041154_student_sport_interests.sql", import.meta.url);
  await db.exec(await readFile(migration, "utf8"));
  await db.exec(`
    insert into private.rede_plan_participations values ('${org}', 'plano a',
      '[{"modality":"voleibol","category":"Iniciação"},{"modality":"futsal","category":""}]');
    insert into private.student_rede_plans(organization_id, student_id, plan) values ('${org}', 'a', 'Plano A');
    insert into private.student_participation_overrides(organization_id, student_id, modality, category, included)
      values ('${org}', 'a', 'futsal', '', false);
  `);

  await db.exec("set role anon");
  await assert.rejects(get(), { code: "42501" });
  await assert.rejects(set(["futsal"]), { code: "42501" });
  await db.exec("set role authenticated");
  await assert.rejects(get(), { code: "42501" });
  await signIn(athlete);
  assert.deepEqual(await get(), []);
  assert.deepEqual(await planModalities(), ["voleibol"]);
  await assert.rejects(planModalities("b"), { code: "42501" });
  await assert.rejects(planModalities("a", other), { code: "42501" });
  await set(["futsal", "skate", "futsal"]);
  assert.deepEqual(await get(), ["futsal", "skate"]);
  await assert.rejects(set(["volei genérico"]), { code: "22023" });
  await assert.rejects(set([null]), { code: "22023" });
  await assert.rejects(set({ sport: "futsal" }), { code: "22023" });
  assert.deepEqual(await get(), ["futsal", "skate"]);
  await assert.rejects(get("b"), { code: "42501" });
  await assert.rejects(get("a", other), { code: "42501" });
  await assert.rejects(set(["futsal"], "d"), { code: "42501" });
  await assert.rejects(db.query("select * from private.student_sport_interests"), { code: "42501" });

  await signIn(outsider);
  await assert.rejects(get(), { code: "42501" });
  await assert.rejects(set(["corrida"]), { code: "42501" });
  await signIn(admin);
  assert.deepEqual(await get(), ["futsal", "skate"]);
  await assert.rejects(set(["corrida"], "c", other), { code: "42501" });
  await set([]);
  assert.deepEqual(await get(), []);
  await set(["natacao"]);
  assert.deepEqual(await get(), ["natacao"]);

  await db.exec("reset role; update public.data_subject_requests set anonymized_at = now()");
  const { rows } = await db.query("select count(*)::int as count from private.student_sport_interests");
  assert.equal(rows[0].count, 0);
  await db.exec("set role authenticated");
  await assert.rejects(get(), { code: "42501" });
  await signIn(athlete);
  await assert.rejects(set(["natacao"]), { code: "42501" });
  console.log("Student sport interests SQL checks passed.");
} finally {
  await db.close();
}
