-- Preview and confirm the same bounded set; financial data and identity documents
-- are never part of the plan import.
create function public.reconcile_rede_plan_import(p_org uuid, p_rows jsonb, p_expected jsonb default null)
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
  ) select jsonb_agg(jsonb_build_object('row',n,'plan',plan,'studentId',case when num=1 then id end,'status',status,'activities',activities) order by n)
    into decisions from outcomes;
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
revoke all on function public.reconcile_rede_plan_import(uuid,jsonb,jsonb) from public, anon, service_role;
grant execute on function public.reconcile_rede_plan_import(uuid,jsonb,jsonb) to authenticated;
