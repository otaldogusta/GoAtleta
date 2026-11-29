import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";

const db = new PGlite();
const organization = "aaaaaaaa-0000-4000-8000-000000000000";
const otherOrganization = "bbbbbbbb-0000-4000-8000-000000000000";
const admin = "00000000-0000-4000-8000-000000000001";
const visitor = "00000000-0000-4000-8000-000000000002";
const guest = "00000000-0000-4000-8000-000000000003";
const deletedUser = "00000000-0000-4000-8000-000000000004";
const metadata = {
  address: "Rua Pública, 12",
  cover_url: "https://images.example.test/escola.jpg",
  phone: "+554133334444",
};
const rows = async (query, args) => (await db.query(query, args)).rows;
const migration = name => readFileSync(new URL("../../supabase/migrations/" + name, import.meta.url), "utf8");
const read = org => rows("select * from public.get_organization_discovery_profile($1)", [org]);
const settings = org => rows("select * from public.get_organization_discovery_settings($1)", [org]);
const readUnits = org => rows("select * from public.list_organization_discovery_units($1)", [org]);
const unitSettings = org => rows("select * from public.list_organization_discovery_unit_settings($1)", [org]);
const publishUnit = (org, key, published) => rows(
  "select public.set_organization_discovery_unit_published($1,$2,$3)", [org, key, published],
);
const saveUnit = (org, name, address, phone, cover, revision = null) => rows(
  "select * from public.save_organization_unit_profile($1,$2,'Descrição interna',$3,'Madeira',array['Vestiário'],$4,'privado',$5,$6)",
  [org, name, address, phone, cover, revision],
);
const save = (org, published, revision, data = metadata) => rows(
  "select * from public.save_organization_discovery_profile($1,$2,$3,$4,$5,$6)",
  [org, data.address, data.cover_url, data.phone, published, revision],
);
const actAs = async user => {
  await db.exec("reset role; set role authenticated");
  await db.query("select set_config('request.jwt.claim.sub',$1,false)", [user ?? ""]);
};

try {
  await db.exec(`
    create role anon; create role authenticated;
    create schema auth;
    create table auth.users (id uuid primary key, is_anonymous boolean, deleted_at timestamptz);
    create function auth.uid() returns uuid language sql stable as
      $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
    create table public.organizations(id uuid primary key, name text);
    create table public.organization_members(organization_id uuid, user_id uuid, role_level int);
  `);
  const helpers = migration("2026021002_fix_org_member_policies.sql").split("-- Update organization_members policies")[0];
  await db.exec(helpers);
  const accessManagement = migration("20260909154929_platform_access_management.sql");
  const discoveryStart = accessManagement.indexOf("create or replace function public.search_access_request_organizations");
  const discoveryEnd = accessManagement.indexOf("create or replace function public.list_my_organization_access_requests");
  assert(discoveryStart >= 0 && discoveryEnd > discoveryStart);
  await db.exec(accessManagement.slice(discoveryStart, discoveryEnd));
  await db.exec(migration("20261127003507_organization_profile.sql"));
  await db.exec(migration("20261127004249_organization_unit_places.sql"));
  await db.exec(migration("20261127111218_organization_unit_profiles.sql"));
  await db.exec(migration("20261127134504_organization_discovery_profiles.sql"));
  await db.exec(migration("20261127140048_organization_discovery_units.sql"));
  await db.query("insert into auth.users values ($1,false,null),($2,false,null),($3,true,null),($4,false,now())",
    [admin, visitor, guest, deletedUser]);
  await db.query("insert into public.organizations values ($1,'Escola A'),($2,'Escola B')",
    [organization, otherOrganization]);
  await db.query("insert into public.organization_members values ($1,$3,50),($2,$4,50)",
    [organization, otherOrganization, admin, visitor]);
  await db.query("insert into public.organization_profile_details values ($1,'04252011000110','Rua Privada, 10')",
    [organization]);

  await actAs(admin);
  assert.deepEqual(await settings(organization), [
    { address: "", cover_url: "", phone: "", published: false, revision: 0 },
  ]);
  assert.deepEqual(await read(organization), []);
  await assert.rejects(save(otherOrganization, true, 0), { code: "42501" });
  await assert.rejects(save(organization, true, 0, { address: "", cover_url: "", phone: "" }), { code: "22023" });
  for (const cover_url of ["http://images.example.test/school.jpg", "https://user@images.example.test/school.jpg",
    "https://127.0.0.1/school.jpg", "https://images.example.test\\hidden.jpg"]) {
    await assert.rejects(save(organization, false, 0, { ...metadata, cover_url }), { code: "23514" });
  }
  await assert.rejects(save(organization, true, 0, { ...metadata, phone: "551234567890" }), { code: "23514" });
  assert.deepEqual(await save(organization, false, 0), [{ ...metadata, published: false, revision: 1 }]);

  await actAs(visitor);
  const searched = await rows("select * from public.search_access_request_organizations('Escola A')");
  assert.deepEqual(searched, [{ id: organization, name: "Escola A" }]);
  assert.deepEqual(await read(organization), []);
  await assert.rejects(settings(organization), { code: "42501" });
  await assert.rejects(save(organization, true, 1), { code: "42501" });
  await assert.rejects(db.exec("select * from public.organization_discovery_profiles"), { code: "42501" });

  await actAs(admin);
  assert.deepEqual(await save(organization, true, 1), [{ ...metadata, published: true, revision: 2 }]);
  assert.deepEqual(await save(organization, true, 1), [{ ...metadata, published: true, revision: 2 }]);
  await assert.rejects(save(organization, false, 1), { code: "40001" });
  await actAs(visitor);
  assert.deepEqual(await read(organization), [metadata]);
  assert.deepEqual(await read(otherOrganization), []);
  await assert.rejects(rows("select * from public.get_organization_profile($1)", [organization]), { code: "42501" });

  await actAs();
  assert.deepEqual(await read(organization), []);
  await actAs(guest);
  assert.deepEqual(await read(organization), []);
  await actAs(deletedUser);
  assert.deepEqual(await read(organization), []);
  await db.exec("reset role; set role anon");
  await assert.rejects(read(organization), { code: "42501" });
  await assert.rejects(settings(organization), { code: "42501" });
  await assert.rejects(save(organization, false, 2), { code: "42501" });

  await actAs(admin);
  assert.deepEqual(await save(organization, false, 2), [{ ...metadata, published: false, revision: 3 }]);
  assert.deepEqual(await settings(organization), [{ ...metadata, published: false, revision: 3 }]);
  await actAs(visitor);
  assert.deepEqual(await read(organization), []);
  console.log("Organization discovery profile publication, isolation, validation and revocation passed in isolated PostgreSQL.");

  await saveUnit(otherOrganization, "Pinhais", "Rua de outra organização", "554133331234", "");
  await actAs(admin);
  await saveUnit(organization, "Capão da Imbuia", "Rua do Capão, 10", "", "");
  await saveUnit(organization, "Pinhais", "Rua de Pinhais, 20", "554133334444", metadata.cover_url);
  await rows("select * from public.save_organization_unit_place($1,'Unidade do mapa','map-id-test',null)", [organization]);
  assert.deepEqual(await unitSettings(organization), [
    { unit_key: "capao da imbuia", name: "Capão da Imbuia", published: false, has_details: true },
    { unit_key: "pinhais", name: "Pinhais", published: false, has_details: true },
    { unit_key: "unidade do mapa", name: "Unidade do mapa", published: false, has_details: false },
  ]);
  assert.deepEqual(await readUnits(organization), []);
  await assert.rejects(publishUnit(organization, "unidade do mapa", true), { code: "22023" });
  await assert.rejects(publishUnit(organization, "unidade desconhecida", true), { code: "22023" });
  await assert.rejects(publishUnit(organization, "pinhais", null), { code: "22023" });
  await assert.rejects(publishUnit(otherOrganization, "pinhais", true), { code: "42501" });
  await assert.rejects(unitSettings(otherOrganization), { code: "42501" });
  await publishUnit(organization, "pinhais", true);
  await publishUnit(organization, "pinhais", true);
  await publishUnit(organization, "capao da imbuia", true);
  await actAs(visitor);
  assert.deepEqual(await read(organization), []);
  assert.deepEqual(await readUnits(organization), [
    { unit_key: "capao da imbuia", name: "Capão da Imbuia", address: "Rua do Capão, 10", cover_url: "", phone: "" },
    { unit_key: "pinhais", name: "Pinhais", address: "Rua de Pinhais, 20", cover_url: metadata.cover_url, phone: metadata.phone },
  ]);
  assert.deepEqual(await readUnits(otherOrganization), []);
  await assert.rejects(unitSettings(organization), { code: "42501" });
  await assert.rejects(publishUnit(organization, "pinhais", false), { code: "42501" });
  await publishUnit(otherOrganization, "pinhais", true);
  assert.equal((await readUnits(otherOrganization))[0].address, "Rua de outra organização");
  assert.equal((await readUnits(organization))[1].address, "Rua de Pinhais, 20");
  await assert.rejects(db.exec("select * from public.organization_discovery_units"), { code: "42501" });
  await assert.rejects(db.exec("select * from public.organization_discovery_unit_details"), { code: "42501" });
  await assert.rejects(db.exec("insert into public.organization_discovery_units values (null,null)"), { code: "42501" });

  for (const account of [null, guest, deletedUser]) {
    await actAs(account);
    assert.deepEqual(await readUnits(organization), []);
    await assert.rejects(unitSettings(organization), { code: "42501" });
  }
  await db.exec("reset role; set role anon");
  await assert.rejects(readUnits(organization), { code: "42501" });
  await assert.rejects(unitSettings(organization), { code: "42501" });
  await assert.rejects(publishUnit(organization, "pinhais", false), { code: "42501" });

  await actAs(admin);
  await saveUnit(organization, "Capão da Imbuia", "Rua atualizada, 31", "", "", 1);
  assert.equal((await readUnits(organization))[0].address, "Rua atualizada, 31");
  await saveUnit(organization, "Pinhais", "  ", "", "", 1);
  assert.equal((await readUnits(organization)).length, 1);
  assert.deepEqual((await unitSettings(organization))[1],
    { unit_key: "pinhais", name: "Pinhais", published: true, has_details: false });
  await publishUnit(organization, "pinhais", false);
  await publishUnit(organization, "pinhais", false);
  await publishUnit(organization, "capao da imbuia", false);
  await actAs(visitor);
  assert.deepEqual(await readUnits(organization), []);
  console.log("Organization unit discovery publication, projection, revocation and isolation passed in isolated PostgreSQL.");
} finally {
  await db.close();
}
