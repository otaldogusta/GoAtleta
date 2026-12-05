import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { btree_gist } from "@electric-sql/pglite/contrib/btree_gist";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";

const db = new PGlite({ extensions: { btree_gist, pgcrypto } });
const athlete = "f4900000-0000-4000-8000-000000000001";
const otherAthlete = "f4900000-0000-4000-8000-000000000002";
const firstOrg = "f49a0000-0000-4000-8000-000000000001";
const secondOrg = "f49a0000-0000-4000-8000-000000000002";
const cpf = "00012345601";
const mask = `***.***.***-${cpf.slice(-2)}`;

const asAthlete = async (id) => {
  await db.exec("reset role");
  await db.query("select set_config('request.jwt.claim.sub', $1, false)", [id]);
  await db.exec("set role authenticated");
};

const save = async (id, cpfInput, genderIdentity) => (
  await db.query("select * from public.save_my_student_personal_profile($1, $2, $3)", [id, cpfInput, genderIdentity])
).rows;

try {
  await db.exec(`
    create role anon;
    create role authenticated;
    create role service_role;
    create schema auth;
    create schema extensions;
    create extension pgcrypto with schema extensions;
    create function auth.uid() returns uuid language sql as $$
      select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid;
    $$;
    create function public.is_org_admin(uuid) returns boolean language sql as $$select false$$;
    create table public.organizations (id uuid primary key);
    create table public.students (
      id text primary key,
      organization_id uuid not null references public.organizations(id),
      student_user_id uuid,
      name text not null,
      rg_normalized text,
      gender_identity text
    );
  `);
  for (const file of [
    "202603061010_add_student_cpf_masked_hmac.sql",
    "202603061030_add_student_cpf_encrypted_and_reveal.sql",
    "20260703133701_restrict_cpf_secret_rpc_access.sql",
    "20260913163919_enforce_student_cpf_account_consistency.sql",
    "20261205015839_student_self_personal_profile.sql",
  ]) {
    await db.exec(await readFile(new URL(`../../supabase/migrations/${file}`, import.meta.url), "utf8"));
  }
  await db.exec(`
    insert into private.app_secrets (key, value) values
      ('student_cpf_hmac_secret', 'fixture-cpf-hmac'),
      ('student_cpf_enc_secret', 'fixture-cpf-encryption');
    grant usage on schema auth, private to authenticated;
    grant select, update on public.students to authenticated;
    alter table public.students enable row level security;
    create policy own_student_read on public.students
      for select to authenticated using (student_user_id = auth.uid());
  `);
  await db.query("insert into public.organizations values ($1), ($2)", [firstOrg, secondOrg]);
  await db.query(`insert into public.students (id, organization_id, student_user_id, name) values
    ('self', $1, $2, 'Atleta de teste'),
    ('duplicate-in-org', $1, $2, 'Ficha de teste na mesma instituição'),
    ('same-account', $3, $2, 'Atleta de teste em outra instituição'),
    ('other-account', $3, $4, 'Outra conta de teste')`, [firstOrg, athlete, secondOrg, otherAthlete]);

  await db.exec("set role anon");
  await assert.rejects(save("self", cpf, "Homem"), { code: "42501" });
  await asAthlete("");
  await assert.rejects(save("self", cpf, "Homem"), { code: "42501", message: "AUTH_REQUIRED" });
  await asAthlete(athlete);
  await assert.rejects(save("other-account", null, "Homem"), { code: "42501", message: "STUDENT_PROFILE_ACCESS_DENIED" });
  await assert.rejects(save("self", "00012345600", "Homem"), { code: "22023", message: "INVALID_CPF_FORMAT" });
  assert.equal((await db.query("update public.students set name = 'Outro nome' where id = 'self' returning id")).rows.length, 0);

  assert.deepEqual(await save("self", cpf, "Homem"), [{ cpf_masked: mask, gender_identity: "Homem" }]);
  assert.deepEqual(await save("self", null, "Não binário"), [{ cpf_masked: mask, gender_identity: "Não binário" }]);
  await assert.rejects(save("duplicate-in-org", cpf, null), { code: "23505", message: "STUDENT_CPF_CONFLICT" });

  await asAthlete(otherAthlete);
  await assert.rejects(save("other-account", cpf, "Mulher"), { code: "23P01", message: "STUDENT_CPF_CONFLICT" });
  await asAthlete(athlete);
  assert.deepEqual(await save("same-account", cpf, null), [{ cpf_masked: mask, gender_identity: null }]);
  await db.exec("reset role");
  const persisted = (await db.query(`
    select name, cpf_input is null as raw_cleared, cpf_hmac is not null as fingerprinted,
      cpf_encrypted is not null as encrypted, gender_identity
    from public.students where id = 'self'
  `)).rows[0];
  assert.deepEqual(persisted, {
    name: "Atleta de teste", raw_cleared: true, fingerprinted: true, encrypted: true, gender_identity: "Não binário",
  });
  assert.deepEqual((await db.query("select cpf_masked, gender_identity from public.students where id = 'other-account'")).rows, [
    { cpf_masked: null, gender_identity: null },
  ]);

  await asAthlete(athlete);
  assert.deepEqual(await save("self", "", ""), [{ cpf_masked: null, gender_identity: null }]);
  console.log("Student self personal profile SQL passed (isolated).");
} finally {
  await db.close();
}
