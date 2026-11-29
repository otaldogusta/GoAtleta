import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";

const db = new PGlite();
const a = "aaaaaaaa-0000-4000-8000-000000000000";
const b = "bbbbbbbb-0000-4000-8000-000000000000";
const admin = "00000000-0000-4000-8000-000000000001";
const trainer = "00000000-0000-4000-8000-000000000002";
const outsider = "00000000-0000-4000-8000-000000000003";
const sql = name => readFileSync(new URL("../../supabase/migrations/" + name, import.meta.url), "utf8");
const scalarRows = async (query, args) => (await db.query(query, args)).rows;
const read = id => scalarRows("select * from public.get_organization_profile($1)", [id]);
const save = (newName, cnpj, prevName, previousCnpj = "") => scalarRows(
  "select * from public.save_organization_profile($1,$2,$3,$4,$5,$6,$7)", [a,newName,cnpj,"",prevName,previousCnpj,""]);
const actAs = async user => {
  await db.exec("reset role; set role authenticated");
  await db.query("select set_config('request.jwt.claim.sub',$1,false)", [user]);
};

try {
  await db.exec(`
    create role anon; create role authenticated;
    create schema auth;
    create function auth.uid() returns uuid language sql stable as
      $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
    create table public.organizations(id uuid primary key, name text);
    create table public.organization_members(organization_id uuid, user_id uuid, role_level int);
  `);
  const helpers = sql("2026021002_fix_org_member_policies.sql").split("-- Update organization_members policies")[0];
  await db.exec(helpers);
  await db.query("insert into public.organizations values ($1,'Escola A'),($2,'Escola B')",[a,b]);
  await db.query("insert into public.organization_members values ($1,$3,50),($1,$4,10),($2,$5,50)",[a,b,admin,trainer,outsider]);
  await db.exec(sql("20261127003507_organization_profile.sql"));
  await db.exec(sql("20261127004249_organization_unit_places.sql"));
  await db.exec(sql("20261127111218_organization_unit_profiles.sql"));
  await actAs(admin);
  assert.deepEqual(await read(a),[{ organization_id:a,name:"Escola A",cnpj:"",address:"" }]);
  await save("Escola nova","04252011000110","Escola A");
  await assert.rejects(save("Perdida","","Escola A"), /stale organization profile/);
  await assert.rejects(save("Inválida","04252011000111","Escola nova","04252011000110"));
  await assert.rejects(db.exec("select * from public.organization_profile_details"));
  assert.equal((await read(a))[0].name,"Escola nova");
  await save("Escola A","","Escola nova","04252011000110");
  await db.query("insert into public.organization_unit_directory (organization_id,name) values ($1,'São José')",[a]);
  await db.query("insert into public.organization_unit_directory (organization_id,name) values ($1,'SAO   JOSE') on conflict (organization_id,name_key) do nothing",[a]);
  assert.equal((await scalarRows("select name from public.organization_unit_directory")).length,1);
  await assert.rejects(db.query("insert into public.organization_unit_directory (organization_id,name) values ($1,'Outra')",[b]));
  await assert.rejects(read(b));
  await actAs(trainer);
  assert.equal((await scalarRows("select name from public.organization_unit_directory"))[0].name,"São José");
  await assert.rejects(save("Bloqueada","","Escola A"));
  await assert.rejects(read(a));
  await assert.rejects(db.query("insert into public.organization_unit_directory (organization_id,name) values ($1,'Terceira')",[a]));
  await actAs(outsider);
  assert.equal((await scalarRows("select name from public.organization_unit_directory")).length,0);
  await assert.rejects(read(a));
  await db.exec("reset role; set role anon");
  await assert.rejects(read(a));
  await assert.rejects(db.exec("select * from public.organization_unit_directory"));
  await actAs(admin);
  assert.deepEqual(await read(a),[{organization_id:a,name:"Escola A",cnpj:"",address:""}]);
  const setPlace = (org, unit, id, previous) => scalarRows(
    "select * from public.save_organization_unit_place($1,$2,$3,$4)", [org,unit,id,previous]);
  const readPlaces = () => scalarRows("select organization_id, unit_key, place_id from public.organization_unit_places order by unit_key");
  assert.deepEqual(await setPlace(a,"sao jose","place-a",null),[{organization_id:a,unit_name:"São José",place_id:"place-a"}]);
  await setPlace(a,"Unidade legada","place-b",null);
  await setPlace(a,"Unidade legada","place-c","place-b");
  await setPlace(a,"Unidade legada","place-c","place-b"); // repeat after an ambiguous network response
  await assert.rejects(setPlace(a,"Unidade legada","place-d","place-b"), /stale organization unit place/);
  await assert.rejects(setPlace(a,"Unidade legada","", "place-c"));
  await assert.rejects(setPlace(a,"Sem unidade","place-s",null));
  await assert.rejects(setPlace(b,"São José","place-x",null));
  assert.deepEqual(await readPlaces(),[
    {organization_id:a,unit_key:"sao jose",place_id:"place-a"},
    {organization_id:a,unit_key:"unidade legada",place_id:"place-c"},
  ]);
  await actAs(trainer);
  assert.deepEqual(await readPlaces(),[]);
  await assert.rejects(setPlace(a,"São José","place-x","place-a"));
  await assert.rejects(db.exec("update public.organization_unit_places set place_id='place-y'"));
  await actAs(outsider);
  assert.deepEqual(await readPlaces(),[]);
  await setPlace(b,"São José","place-other",null);
  assert.deepEqual(await readPlaces(),[{organization_id:b,unit_key:"sao jose",place_id:"place-other"}]);
  await db.exec("reset role; set role anon");
  await assert.rejects(readPlaces());
  await assert.rejects(setPlace(a,"São José","place-x","place-a"));

  const venue = (org, unit, revision, address = "Rua A, 20", cover = "https://images.example.com/quadra.jpg", amenities = ["Cobertura"]) => scalarRows(
    "select * from public.save_organization_unit_profile($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)",
    [org,unit,"Quadra de teste",address,"Areia",amenities,"5541999991234","quadra.qa",cover,revision],
  );
  const readVenues = () => scalarRows("select organization_id, unit_key, address, revision from public.organization_unit_profiles order by unit_key");
  await assert.rejects(readVenues());
  await assert.rejects(venue(a, "São José", null), { code: "42501" });
  await actAs(admin);
  assert.deepEqual(await readVenues(), []);
  const [firstVenue] = await venue(a, "São José", null);
  assert.equal(firstVenue.unit_key, "sao jose");
  assert.equal(firstVenue.revision, 1);
  assert.deepEqual(firstVenue.amenities, ["Cobertura"]);
  assert.equal((await venue(a, "SAO  JOSE", null))[0].revision, 1);
  const [updatedVenue] = await venue(a, "São José", 1, "Rua A, 22");
  assert.equal(updatedVenue.revision, 2);
  await assert.rejects(venue(a, "São José", 1, "Rua A, 24"), { code: "40001" });
  assert.equal((await venue(a, "São José", 1, "Rua A, 22"))[0].revision, 2);
  await assert.rejects(venue(a, "Ficha inválida", null, "", "http://images.example.com/quadra.jpg"), { code: "23514" });
  await assert.rejects(venue(a, "Ficha inválida", null, "", "https://user@images.example.com/quadra.jpg"), { code: "23514" });
  await assert.rejects(venue(a, "Ficha inválida", null, "", "", [null]), { code: "22023" });
  await assert.rejects(venue(a, "Ficha inválida", null, "", "", [["Cobertura"]]), { code: "22023" });
  await assert.rejects(venue(a, "Ficha inválida", null, "", "", ["   "]), { code: "22023" });
  await assert.rejects(venue(b, "São José", null), { code: "42501" });
  await assert.rejects(db.exec("update public.organization_unit_profiles set address='Bloqueada'"), { code: "42501" });
  assert.equal((await scalarRows("select name from public.organization_unit_directory where name='Ficha inválida'")).length, 0);
  assert.equal((await venue(a, "Legada sem ficha", null))[0].unit_key, "legada sem ficha");
  assert.deepEqual(await readVenues(), [
    {organization_id:a,unit_key:"legada sem ficha",address:"Rua A, 20",revision:1},
    {organization_id:a,unit_key:"sao jose",address:"Rua A, 22",revision:2},
  ]);
  assert.deepEqual(await readPlaces(), [
    {organization_id:a,unit_key:"sao jose",place_id:"place-a"},
    {organization_id:a,unit_key:"unidade legada",place_id:"place-c"},
  ]);
  await actAs(trainer);
  assert.deepEqual(await readVenues(), []);
  await assert.rejects(venue(a, "São José", 2, "Sem acesso"), { code: "42501" });
  await actAs(outsider);
  assert.deepEqual(await readVenues(), []);
  await assert.rejects(venue(a, "São José", 2, "Outra organização"), { code: "42501" });
  assert.equal((await venue(b, "São José", null))[0].organization_id, b);
  assert.deepEqual(await readVenues(), [{organization_id:b,unit_key:"sao jose",address:"Rua A, 20",revision:1}]);
  await actAs(admin);
  assert.equal((await venue(a, "Ohayō", null))[0].unit_key, "ohayō");
  console.log("Organization profile, concurrent edits, canonical units and organization permissions passed in isolated PostgreSQL.");
} finally {
  await db.close();
}
