import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";

const db = new PGlite();
const org = "aaaaaaaa-0000-4000-8000-000000000000";
const otherOrg = "bbbbbbbb-0000-4000-8000-000000000000";
const admin = "00000000-0000-4000-8000-000000000001";
const outsider = "00000000-0000-4000-8000-000000000002";
const trainer = "00000000-0000-4000-8000-000000000003";
const migration = name => readFileSync(new URL("../../supabase/migrations/" + name + ".sql", import.meta.url), "utf8");
const rows = async (query, args) => (await db.query(query, args)).rows;
const actor = async id => {
  await db.exec("reset role; set role authenticated");
  await db.query("select set_config('request.jwt.claim.sub', $1, false)", [id]);
};
const save = ({
  unit = "São José", address = "Rua A, 20", revision = null,
  place = "place-a", expectedPlace = null, expectedName = null, name = null,
} = {}) => rows(
  `select * from public.save_organization_unit_profile_with_place(
    $1, $2, '', $3, '', '{}', '', '', '', $4, '', null, $5, $6, $7, $8
  )`, [org, unit, address, revision, place, expectedPlace, expectedName, name],
);
const stored = () => rows(`
  select p.address, p.revision, m.place_id
  from public.organization_unit_profiles p
  left join public.organization_unit_places m using (organization_id, unit_key)
  where p.organization_id = $1
`, [org]);
const officialName = async () => (await rows("select name from public.get_organization_profile($1)", [org]))[0]?.name;

try {
  await db.exec(`
    create role anon; create role authenticated;
    create schema auth; create schema storage;
    create function auth.uid() returns uuid language sql stable as
      $$select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid$$;
    create table auth.users(id uuid primary key, is_anonymous boolean, deleted_at timestamptz);
    create table storage.buckets(id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
    create table storage.objects(bucket_id text, name text, metadata jsonb);
    create table public.organizations(id uuid primary key, name text);
    create table public.organization_members(organization_id uuid, user_id uuid, role_level int);
  `);
  await db.exec(migration("2026021002_fix_org_member_policies").split("-- Update organization_members policies")[0]);
  const accessManagement = migration("20260909154929_platform_access_management");
  const discoveryStart = accessManagement.indexOf("create or replace function public.search_access_request_organizations");
  const discoveryEnd = accessManagement.indexOf("create or replace function public.list_my_organization_access_requests");
  assert(discoveryStart >= 0 && discoveryEnd > discoveryStart);
  await db.exec(accessManagement.slice(discoveryStart, discoveryEnd));
  for (const name of [
    "20261127003507_organization_profile",
    "20261127004249_organization_unit_places",
    "20261127111218_organization_unit_profiles",
    "20261127134504_organization_discovery_profiles",
    "20261127140048_organization_discovery_units",
    "20261127170706_organization_branding",
    "20261127175426_organization_unit_inline_preview",
    "20261127191700_organization_unit_profile_with_place",
  ]) {
    await db.exec(migration(name));
  }
  await db.query("insert into auth.users values ($1,false,null), ($2,false,null), ($3,false,null)", [admin, outsider, trainer]);
  await db.query("insert into public.organizations values ($1,'Clube A'), ($2,'Clube B')", [org, otherOrg]);
  await db.query("insert into public.organization_members values ($1,$3,50), ($2,$4,50), ($1,$5,10)",
    [org, otherOrg, admin, outsider, trainer]);

  await db.exec("set role anon");
  await assert.rejects(save(), { code: "42501" });
  await actor(outsider);
  await assert.rejects(save(), { code: "42501" });
  await actor(trainer);
  await assert.rejects(save(), { code: "42501" });
  await actor(admin);
  assert.deepEqual(await stored(), []);

  await assert.rejects(save({ place: "local inválido" }), { code: "22023" });
  assert.deepEqual(await stored(), []);
  assert.deepEqual(await rows("select name from public.organization_unit_directory"), []);

  const first = await save();
  assert.equal(first.length, 1);
  assert.equal(first[0].unit_key, "sao jose");
  assert.equal(first[0].revision, 1);
  assert.deepEqual(await stored(), [{ address: "Rua A, 20", revision: 1, place_id: "place-a" }]);

  const next = {
    address: "Rua B, 50", revision: 1, place: "place-b", expectedPlace: "place-a",
    expectedName: "Clube A", name: "Clube Renomeado",
  };
  await assert.rejects(save({ ...next, expectedPlace: "place-obsolete" }), { code: "40001" });
  assert.deepEqual(await stored(), [{ address: "Rua A, 20", revision: 1, place_id: "place-a" }]);
  assert.equal(await officialName(), "Clube A", "A place conflict rolls back the official name.");
  await assert.rejects(save({ ...next, revision: 0 }), { code: "40001" });
  assert.deepEqual(await stored(), [{ address: "Rua A, 20", revision: 1, place_id: "place-a" }]);
  assert.equal(await officialName(), "Clube A");

  assert.equal((await save(next))[0].revision, 2);
  assert.deepEqual(await stored(), [{ address: "Rua B, 50", revision: 2, place_id: "place-b" }]);
  assert.equal(await officialName(), "Clube Renomeado");
  assert.equal((await save(next))[0].revision, 2, "A retry after success does not increment the revision.");

  await actor(outsider);
  await assert.rejects(save({ revision: 2, expectedPlace: "place-b" }), { code: "42501" });
  await actor(admin);
  assert.deepEqual(await stored(), [{ address: "Rua B, 50", revision: 2, place_id: "place-b" }]);
  console.log("Unit profile and place atomicity, rollback, conflict handling and permissions passed in isolated PostgreSQL.");
} finally {
  await db.close();
}
