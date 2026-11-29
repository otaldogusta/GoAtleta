begin;

create table private.rede_plan_classes (
  organization_id uuid not null references public.organizations(id) on delete cascade,
  plan_key text not null,
  class_id text not null references public.classes(id) on delete cascade,
  primary key (organization_id, plan_key, class_id)
);

alter table private.rede_plan_classes enable row level security;
revoke all on private.rede_plan_classes from public, anon, authenticated, service_role;

create function public.get_rede_plan_class_ids(p_org uuid, p_plan text)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  perform private.check_rede_plan(p_org, p_plan);
  return coalesce((
    select jsonb_agg(pc.class_id order by pc.class_id)
    from private.rede_plan_classes pc
    where pc.organization_id = p_org and pc.plan_key = private.participation_key(p_plan)
  ), '[]'::jsonb);
end;
$$;

create function public.set_rede_plan_class_ids(
  p_org uuid, p_plan text, p_class_ids jsonb, p_expected jsonb default null
)
returns void language plpgsql security definer set search_path = '' as $$
declare
  normalized_plan text := private.participation_key(p_plan);
begin
  perform private.check_rede_plan(p_org, p_plan);
  perform pg_advisory_xact_lock(hashtextextended(p_org::text || ':' || normalized_plan, 0));
  if p_expected is not null and public.get_rede_plan_class_ids(p_org, p_plan) is distinct from p_expected then
    raise exception 'As turmas do plano mudaram. Recarregue a regra.' using errcode = '40001';
  end if;
  if jsonb_typeof(p_class_ids) is distinct from 'array' or jsonb_array_length(p_class_ids) > 100 then
    raise exception 'Confira as turmas do plano.' using errcode = '22023';
  end if;
  if exists (
    select from jsonb_array_elements(p_class_ids) proposed
    where jsonb_typeof(proposed) is distinct from 'string'
      or not exists (
        select from public.classes c
        where c.id = proposed #>> '{}' and c.organization_id = p_org and to_jsonb(c)->>'deleted_at' is null
      )
  ) then
    raise exception 'Confira as turmas da organização.' using errcode = '22023';
  end if;

  delete from private.rede_plan_classes where organization_id = p_org and plan_key = normalized_plan;
  insert into private.rede_plan_classes (organization_id, plan_key, class_id)
    select distinct p_org, normalized_plan, item
    from jsonb_array_elements_text(p_class_ids) item;
end;
$$;

-- The selected class supplies the team and schedule. The sport still needs
-- to match the plan's activity rule. Missing or ambiguous input stays manual.
create function private.rede_plan_class_assignment(p_org uuid, p_student text, p_plan text)
returns jsonb language plpgsql set search_path = '' as $$
declare
  student public.students%rowtype;
  group_row public.classes%rowtype;
  class_ids text[];
  enrollment_status text;
begin
  select array_agg(pc.class_id order by pc.class_id) into class_ids
  from private.rede_plan_classes pc
  where pc.organization_id = p_org and pc.plan_key = private.participation_key(p_plan);
  if class_ids is null then
    return jsonb_build_object('status', 'unconfigured');
  end if;
  if cardinality(class_ids) <> 1 then
    return jsonb_build_object('status', 'review', 'reason', 'multiple_classes', 'classIds', class_ids);
  end if;

  select s.* into student from public.students s
  where s.id = p_student and s.organization_id = p_org and to_jsonb(s)->>'deleted_at' is null;
  select c.* into group_row from public.classes c
  where c.id = class_ids[1] and c.organization_id = p_org and to_jsonb(c)->>'deleted_at' is null;
  if student.id is null or coalesce(student.membership_status, 'active') <> 'active'
    or group_row.id is null
    or not exists (
      select from private.rede_plan_participations rule
      cross join lateral jsonb_array_elements(rule.items) item
      where rule.organization_id = p_org and rule.plan_key = private.participation_key(p_plan)
        and item->>'modality' = group_row.modality
    ) then
    return jsonb_build_object('status', 'review', 'reason', 'incompatible_class', 'classIds', class_ids);
  end if;

  select e.status into enrollment_status from public.student_class_enrollments e
  where e.organization_id = p_org and e.student_id = p_student and e.class_id = group_row.id;
  if enrollment_status = 'inactive' then
    return jsonb_build_object('status', 'review', 'reason', 'ended_enrollment', 'classIds', class_ids);
  end if;
  if coalesce(group_row.starttime, '') !~ '^([01]?[0-9]|2[0-3]):[0-5][0-9](:[0-5][0-9])?$'
    or coalesce(group_row.end_time, '') !~ '^([01]?[0-9]|2[0-3]):[0-5][0-9](:[0-5][0-9])?$'
    or jsonb_typeof(group_row.days) is distinct from 'array' then
    return jsonb_build_object('status', 'review', 'reason', 'missing_schedule', 'classIds', class_ids);
  end if;
  if jsonb_array_length(group_row.days) = 0
    or exists (select from jsonb_array_elements(group_row.days) day where day::text !~ '^[0-6]$')
    or group_row.starttime::time = group_row.end_time::time then
    return jsonb_build_object('status', 'review', 'reason', 'missing_schedule', 'classIds', class_ids);
  end if;

  return jsonb_build_object('status',
    case when enrollment_status = 'active' or student.classid = group_row.id then 'existing' else 'ready' end,
    'classId', group_row.id, 'className', group_row.name, 'unit', group_row.unit, 'days', group_row.days,
    'startTime', group_row.starttime, 'endTime', group_row.end_time);
end;
$$;

create or replace function public.add_student_rede_plan(p_org uuid, p_student text, p_plan text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  assignment jsonb;
  class_target text;
begin
  perform private.check_rede_plan(p_org, p_plan);
  perform pg_advisory_xact_lock(hashtextextended(p_org::text || ':' || private.participation_key(p_plan), 0));
  perform c.id from private.rede_plan_classes pc join public.classes c on c.id = pc.class_id
    where pc.organization_id = p_org and pc.plan_key = private.participation_key(p_plan)
      and c.organization_id = p_org order by c.id for share of c;
  perform private.check_participation_student(p_org, p_student, true);
  insert into private.student_rede_plans (organization_id, student_id, plan)
    values (p_org, p_student, btrim(p_plan)) on conflict do nothing;
  if not found then return; end if;

  assignment := private.rede_plan_class_assignment(p_org, p_student, p_plan);
  if assignment->>'status' <> 'ready' then return; end if;

  class_target := assignment->>'classId';
  insert into public.student_class_enrollments (id, organization_id, student_id, class_id, modality, status)
    select gen_random_uuid()::text, p_org, p_student, c.id, c.modality, 'active'
    from public.classes c where c.id = class_target and c.organization_id = p_org
    on conflict (organization_id, student_id, class_id) do nothing;
  if found then
    update public.students set classid = class_target
    where id = p_student and organization_id = p_org and nullif(btrim(classid), '') is null;
  end if;
end;
$$;

revoke all on function private.rede_plan_class_assignment(uuid, text, text) from public, anon, authenticated, service_role;
revoke all on function public.get_rede_plan_class_ids(uuid, text),
  public.set_rede_plan_class_ids(uuid, text, jsonb, jsonb) from public, anon, authenticated, service_role;
grant execute on function public.get_rede_plan_class_ids(uuid, text),
  public.set_rede_plan_class_ids(uuid, text, jsonb, jsonb) to authenticated;

-- Preview and confirm the same bounded set; financial data and identity documents
-- are never part of the plan import.
create or replace function public.reconcile_rede_plan_import(p_org uuid, p_rows jsonb, p_expected jsonb default null)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  decisions jsonb;
  item jsonb;
  lock_key text;
begin
  perform 1 from public.organization_members
    where user_id = auth.uid() and organization_id = p_org and role_level >= 50 for share;
  if not found then raise exception 'PLAN_IMPORT_FORBIDDEN' using errcode = '42501'; end if;
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) not between 1 and 1000 then
    raise exception 'INVALID_PLAN_BATCH';
  end if;
  if exists (select from jsonb_array_elements(p_rows) r where jsonb_typeof(r) <> 'object'
      or coalesce(r->>'row','') !~ '^[1-9][0-9]{0,3}$' or length(r->>'plan') > 500 or length(r->>'name') > 500)
    or (select count(distinct (r->>'row')::int) from jsonb_array_elements(p_rows) r) <> jsonb_array_length(p_rows) then
    raise exception 'INVALID_PLAN_ROWS';
  end if;
  if p_expected is not null then
    for lock_key in select distinct private.participation_key(r->>'plan') from jsonb_array_elements(p_rows) r order by 1 loop
      perform pg_advisory_xact_lock(hashtextextended(p_org::text || ':' || lock_key,0));
    end loop;
    -- Keep schedule changes from invalidating the plan assignment after rechecking the preview.
    perform c.id from public.classes c where c.organization_id = p_org and exists (
      select from private.rede_plan_classes pc where pc.organization_id = p_org and pc.class_id = c.id
        and pc.plan_key in (select private.participation_key(r->>'plan') from jsonb_array_elements(p_rows) r)
    ) order by c.id for share;
    -- Keep edits to the matched records from invalidating this confirmation.
    perform s.id from public.students s where s.organization_id = p_org
      and s.id in (select r->>'studentId' from jsonb_array_elements(p_expected) r)
      order by s.id for update;
  end if;

  with source as materialized (
    select (r->>'row')::int as n, public.student_import_identity_text(r->>'name') as name_key,
      r->>'birthDate' as birth, trim(r->>'plan') as plan, private.participation_key(r->>'plan') as plan_key
    from jsonb_array_elements(p_rows) r
  ), roster as materialized (
    select s.id, public.student_import_identity_text(s.name) as name_key, s.birthdate::text as birth,
      coalesce(s.membership_status,'active') = 'active' as active
    from public.students s where s.organization_id = p_org and to_jsonb(s)->>'deleted_at' is null
      and not exists (select from public.data_subject_requests d where d.student_id=s.id and d.request_type='deletion' and d.anonymized_at is not null)
  ), rules as materialized (
    select t.plan, case when t.plan <> '' then public.get_rede_plan_participations(p_org,t.plan) else '[]'::jsonb end as activities
    from (select distinct plan from source) t
  ), matches as (
    select i.*, coalesce(m.num,0) as num, m.id, m.active, coalesce(r.activities,'[]'::jsonb) as activities,
      count(*) over (partition by i.name_key,i.birth,i.plan_key) as uses
    from source i left join rules r on r.plan=i.plan
    left join (select name_key,birth,count(*) as num,min(id) as id,bool_and(active) as active
      from roster group by name_key,birth) m
      on i.name_key <> '' and i.name_key=m.name_key and i.birth ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' and i.birth=m.birth
  ), outcomes as (
    select m.*, case
      when coalesce(name_key,'')='' or coalesce(birth,'') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then 'incomplete'
      when num=0 then 'identity'
      when num>1 then 'ambiguous'
      when not active then 'inactive'
      when nullif(plan_key,'') is null then 'missing_plan'
      when uses > 1 then 'duplicate'
      when jsonb_array_length(activities)=0 then 'unmapped'
      when exists (select from private.student_rede_plans p where p.organization_id=p_org and p.student_id=m.id and
        not exists (select from source i where i.name_key=m.name_key and i.birth=m.birth
          and i.plan_key=p.plan_key)) then 'plan_change'
      when exists (select from private.student_rede_plans p where p.organization_id=p_org and p.student_id=m.id
        and p.plan_key=m.plan_key) then 'existing'
      else 'ready' end as status
    from matches m
  ) select jsonb_agg(jsonb_build_object('row',n,'plan',plan,'studentId',case when num=1 then id end,'status',status,'activities',activities,
    'classAssignment', case when status = 'existing' and assignment->>'status' = 'ready'
      then assignment || jsonb_build_object('status', 'review', 'reason', 'manual_review')
      else assignment end) order by n)
    into decisions from outcomes
    cross join lateral (select case when status in ('ready', 'existing')
      then private.rede_plan_class_assignment(p_org, id, plan) end as assignment) result;
  if p_expected is not null then
    if p_expected is distinct from decisions then raise exception 'PLAN_PREVIEW_CHANGED'; end if;
    for item in select d || jsonb_build_object('plan',r->>'plan') from jsonb_array_elements(decisions) d
      join jsonb_array_elements(p_rows) r on r->>'row'=d->>'row' where d->>'status'='ready' order by d->>'studentId',r->>'plan' loop
      perform public.add_student_rede_plan(p_org,item->>'studentId',item->>'plan');
    end loop;
  end if;
  return decisions;
end;
$$;

commit;
