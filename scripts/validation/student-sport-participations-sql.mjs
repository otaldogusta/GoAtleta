import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";

const db = new PGlite();
const org = "10000000-0000-0000-0000-000000000001";
const other = "10000000-0000-0000-0000-000000000002";
const person = "20000000-0000-0000-0000-000000000001";
const coach = "20000000-0000-0000-0000-000000000002";
const sport = { modality: "voleibol", category: "Sub 15" };
const football = { modality: "futebol", category: "" };
const sql = async (name, ...args) => (await db.query(
  "select public." + name + "(" + args.map((_, i) => "$" + (i+1)).join(",") + ") as result", args,
)).rows[0].result;
const rule = (items, expected, plan = "Plano A") =>
  sql("set_rede_plan_participations",org,plan,JSON.stringify(items),JSON.stringify(expected));
const add = (plan, student = "a") => sql("add_student_rede_plan",org,student,plan);
const view = () => sql("get_student_participations",org,"a");
const override = (item, mode) => sql("set_student_participation",org,"a",item.modality,item.category,mode);
const login = user => db.query("select set_config('app.actor',$1,false)",[user]);
try {
  await db.exec(`create schema private; create schema auth; create role anon; create role authenticated; create role service_role;
    create table organizations (id uuid primary key); create table students(id text primary key,organization_id uuid);
    create table data_subject_requests(student_id text,request_type text,anonymized_at timestamptz);
    create table attendance_logs(id text); create table student_class_enrollments(id text);
    create function auth.uid() returns uuid language sql as $$ select nullif(current_setting('app.actor',true),'')::uuid $$;
    create function public.is_org_admin(uuid) returns boolean language sql as $$ select auth.uid()='${person}' and $1='${org}' $$;
    create function public.can_manage_student_invites(text,uuid) returns boolean language sql as $$
      select auth.uid()='${coach}' and $1='a' and $2='${org}' $$;
    insert into organizations values ('${org}'),('${other}'); insert into students values ('a','${org}'),('b','${other}');
    insert into attendance_logs values ('historical call'); insert into student_class_enrollments values ('class one');`);
  await db.exec(await readFile(new URL("../../supabase/migrations/20261128190000_student_sport_participations.sql",import.meta.url),"utf8"));
  await login(person);
  await db.exec("set role authenticated");
  await assert.rejects(add("wrong","b"),{code:"42501"});
  await assert.rejects(sql("get_rede_plan_participations",other,"Plano A"),{code:"42501"});
  await assert.rejects(rule([{modality:"sub",category:""}],[]),{code:"22023"});
  await assert.rejects(rule([{modality:"voleibol"}],[]),{code:"22023"});
  await assert.rejects(db.query("select * from private.student_rede_plans"),{code:"42501"});
  await rule([sport,football,{...sport,category:"sub  15"}],[]);
  await assert.rejects(rule([],[]),{code:"40001"});
  await add("Plano A"); await add("PLáNO  A"); await add("Plano B");
  await rule([football],[],"Plano B");
  let state = await view();
  assert.deepEqual(state.plans,["Plano A","Plano B"]);
  assert.equal(state.participations.length,2);
  assert.deepEqual(state.participations[0],{...football,source:"plan",plans:["Plano A","Plano B"]});
  await override(football,"exclude");
  await override(sport,"include");
  await add("Plano A");
  const oldRule = await sql("get_rede_plan_participations",org,"Plano A");
  await rule([],oldRule);
  state = await view();
  assert.deepEqual(state.excluded,[football]);
  assert.deepEqual(state.participations,[{...sport,source:"manual",plans:[]}]);
  await override(football,"automatic");
  await sql("remove_student_rede_plan",org,"a","Plano B");
  state = await view();
  assert.deepEqual(state.plans,["Plano A"]);
  assert.deepEqual(state.participations,[{...sport,source:"manual",plans:[]}]);
  await login(coach); await view();
  await assert.rejects(override(football,"include"),{code:"42501"});
  await assert.rejects(sql("get_student_participations",org,"b"),{code:"42501"});
  await login("");
  await assert.rejects(view(),{code:"42501"});
  await login(person);
  await db.exec("reset role; insert into data_subject_requests values ('a','deletion',null); update data_subject_requests set anonymized_at=now()");
  await assert.rejects(view(),{code:"42501"});
  for(const name of ["student_participation_overrides","student_rede_plans"]) {
    assert.equal((await db.query("select count(*)::integer n from private."+name)).rows[0].n,0);
  }
  assert.deepEqual((await db.query("select * from attendance_logs")).rows,[{id:"historical call"}]);
  assert.deepEqual((await db.query("select * from student_class_enrollments")).rows,[{id:"class one"}]);
  console.log("PASS student sport participation SQL contracts");
} finally {
  await db.close();
}
