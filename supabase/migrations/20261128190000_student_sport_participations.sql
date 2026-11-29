begin;

create function private.participation_key(value text) returns text
language sql immutable strict set search_path = '' as $$
  select translate(lower(btrim(regexp_replace(value, '[[:space:]]+', ' ', 'g'))),
    'áàâãäéèêëíìîïóòôõöúùûüç', 'aaaaaeeeeiiiiooooouuuuc')
$$;

create table private.rede_plan_participations (
  organization_id uuid not null references public.organizations(id) on delete cascade,
  plan_key text not null,
  items jsonb not null,
  primary key (organization_id, plan_key)
);
create table private.student_rede_plans (
  organization_id uuid not null references public.organizations(id) on delete cascade,
  student_id text not null references public.students(id) on delete cascade,
  plan text not null,
  plan_key text generated always as (private.participation_key(plan)) stored,
  primary key (student_id, organization_id, plan_key)
);
create table private.student_participation_overrides (
  organization_id uuid not null references public.organizations(id) on delete cascade,
  student_id text not null references public.students(id) on delete cascade,
  modality text not null,
  category text not null,
  modality_key text generated always as (private.participation_key(modality)) stored,
  category_key text generated always as (private.participation_key(category)) stored,
  included boolean not null,
  primary key (student_id, organization_id, modality_key, category_key)
);
alter table private.rede_plan_participations enable row level security;
alter table private.student_rede_plans enable row level security;
alter table private.student_participation_overrides enable row level security;
revoke all on private.rede_plan_participations, private.student_rede_plans,
  private.student_participation_overrides from public, anon, authenticated, service_role;

create function private.clear_anonymized_participations() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from private.student_rede_plans where student_id = new.student_id;
  delete from private.student_participation_overrides where student_id = new.student_id;
  return new;
end
$$;
create trigger clear_anonymized_participations after update of anonymized_at on public.data_subject_requests
  for each row when (new.request_type = 'deletion' and old.anonymized_at is null and new.anonymized_at is not null)
  execute function private.clear_anonymized_participations();

create function private.check_participation_student(p_org uuid, p_student text, p_write boolean) returns void
language plpgsql set search_path = '' as $$
begin
  if auth.uid() is null or not (coalesce(public.is_org_admin(p_org), false)
      or (not p_write and coalesce(public.can_manage_student_invites(p_student, p_org), false))) then
    raise exception 'Acesso restrito à instituição.' using errcode = '42501';
  end if;
  if p_write then
    perform 1 from public.students s where id = p_student and organization_id = p_org
      and to_jsonb(s)->>'deleted_at' is null for update;
  else
    perform 1 from public.students s where id = p_student and organization_id = p_org
      and to_jsonb(s)->>'deleted_at' is null;
  end if;
  if not found or exists(select from public.data_subject_requests where student_id = p_student
      and request_type = 'deletion' and anonymized_at is not null) then
    raise exception 'Ficha indisponível.' using errcode = '42501';
  end if;
end
$$;

create function private.check_rede_plan(p_org uuid, p_plan text) returns void
language plpgsql set search_path = '' as $$
begin
  if auth.uid() is null or not coalesce(public.is_org_admin(p_org),false) then
    raise exception 'Acesso restrito à coordenação.' using errcode = '42501';
  end if;
  if coalesce(length(private.participation_key(p_plan)),0) not between 1 and 500 or length(p_plan) > 500 then
    raise exception 'Confira o plano da Rede.' using errcode = '22023';
  end if;
end
$$;

create function public.get_rede_plan_participations(p_org uuid,p_plan text) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform private.check_rede_plan(p_org,p_plan);
  return coalesce((select items from private.rede_plan_participations
    where organization_id = p_org and plan_key = private.participation_key(p_plan)), '[]'::jsonb);
end
$$;

create function public.set_rede_plan_participations(p_org uuid,p_plan text,p_items jsonb,p_expected jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_items jsonb;
begin
  perform private.check_rede_plan(p_org,p_plan);
  perform pg_advisory_xact_lock(hashtextextended(p_org::text || ':' || private.participation_key(p_plan),0));
  if public.get_rede_plan_participations(p_org,p_plan) is distinct from p_expected then
    raise exception 'A regra mudou. Recarregue o plano.' using errcode = '40001';
  end if;
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items)>100 then
    raise exception 'Confira as participações.' using errcode = '22023';
  end if;
  if exists(select from jsonb_array_elements(p_items) j where jsonb_typeof(j->'modality') is distinct from 'string'
    or jsonb_typeof(j->'category') is distinct from 'string' or j->>'modality' not in ('voleibol','voleibol_areia','futsal','futebol','basquete','fitness')
    or length(j->>'modality') > 120 or length(j->>'category') > 120) then
    raise exception 'Confira a modalidade e a categoria.' using errcode = '22023';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('modality',modality,'category',category) order by mk,ck),'[]') into v_items
    from (select distinct on (mk,ck) mk,ck,btrim(modality) modality,btrim(category) category
      from (select *,private.participation_key(x.modality) mk,private.participation_key(x.category) ck
        from jsonb_to_recordset(p_items) as x(modality text,category text)) keys
      order by mk,ck,modality,category) items;
  insert into private.rede_plan_participations values(p_org,private.participation_key(p_plan),v_items)
    on conflict (organization_id,plan_key) do update set items=excluded.items;
end
$$;

create function public.add_student_rede_plan(p_org uuid,p_student text,p_plan text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.check_rede_plan(p_org,p_plan);
  perform private.check_participation_student(p_org,p_student,true);
  insert into private.student_rede_plans(organization_id,student_id,plan) values(p_org,p_student,btrim(p_plan))
    on conflict do nothing;
end
$$;

create function public.remove_student_rede_plan(p_org uuid,p_student text,p_plan text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.check_rede_plan(p_org,p_plan);
  perform private.check_participation_student(p_org,p_student,true);
  delete from private.student_rede_plans where organization_id=p_org and student_id=p_student
    and plan_key=private.participation_key(p_plan);
end
$$;
create function public.set_student_participation(p_org uuid,p_student text,p_modality text,p_category text,p_mode text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.check_participation_student(p_org,p_student,true);
  if p_modality is null or p_modality not in ('voleibol','voleibol_areia','futsal','futebol','basquete','fitness')
    or p_category is null or length(p_category)>120 or p_mode is null or p_mode not in ('include','exclude','automatic') then
    raise exception 'Confira a participação.' using errcode = '22023';
  end if;
  if p_mode = 'automatic' then
    delete from private.student_participation_overrides where organization_id=p_org and student_id=p_student
      and modality_key=private.participation_key(p_modality) and category_key=private.participation_key(p_category);
  else
    insert into private.student_participation_overrides(organization_id,student_id,modality,category,included)
      values (p_org,p_student,btrim(p_modality),btrim(p_category),p_mode='include')
      on conflict (student_id,organization_id,modality_key,category_key) do update set included=excluded.included,
        modality=excluded.modality, category=excluded.category;
  end if;
end
$$;

create function public.get_student_participations(p_org uuid,p_student text) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform private.check_participation_student(p_org,p_student,false);
  return (with plans as (
    select plan,plan_key from private.student_rede_plans where student_id=p_student and organization_id=p_org
  ), automatic as (
    select private.participation_key(item.modality) modality_key,private.participation_key(item.category) category_key,
      min(item.modality) modality,min(item.category) category,jsonb_agg(p.plan order by p.plan) plans
    from plans p join private.rede_plan_participations r on r.organization_id=p_org and r.plan_key=p.plan_key
    cross join lateral jsonb_to_recordset(r.items) item(modality text,category text)
    group by 1,2
  ), overrides as (
    select * from private.student_participation_overrides where organization_id=p_org and student_id=p_student
  ), combined as (
    select coalesce(o.modality,a.modality) modality,coalesce(o.category,a.category) category,
      case when o.included is null then 'plan' else 'manual' end source,
      coalesce(a.plans,'[]') plans,coalesce(o.included,true) included
    from automatic a full join overrides o using (modality_key,category_key)
  ) select jsonb_build_object(
    'plans',coalesce((select jsonb_agg(plan order by plan) from plans),'[]'),
    'participations',coalesce((select jsonb_agg(to_jsonb(c)-'included' order by modality,category) from combined c where included),'[]'),
    'excluded',coalesce((select jsonb_agg(jsonb_build_object('modality',modality,'category',category) order by modality,category)
      from combined where not included),'[]')
  ));
end
$$;

revoke all on function private.clear_anonymized_participations(),private.check_participation_student(uuid,text,boolean),
  private.participation_key(text),private.check_rede_plan(uuid,text) from public,anon,authenticated,service_role;
revoke all on function public.get_student_participations(uuid,text),public.set_student_participation(uuid,text,text,text,text),
  public.get_rede_plan_participations(uuid,text),public.set_rede_plan_participations(uuid,text,jsonb,jsonb),
  public.add_student_rede_plan(uuid,text,text),public.remove_student_rede_plan(uuid,text,text) from public,anon,authenticated,service_role;
grant execute on function public.get_student_participations(uuid,text),public.set_student_participation(uuid,text,text,text,text),
  public.get_rede_plan_participations(uuid,text),public.set_rede_plan_participations(uuid,text,jsonb,jsonb),
  public.add_student_rede_plan(uuid,text,text),public.remove_student_rede_plan(uuid,text,text) to authenticated;

commit;
