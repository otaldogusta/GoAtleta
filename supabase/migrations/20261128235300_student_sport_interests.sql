begin;

create table private.student_sport_interests (
  organization_id uuid not null references public.organizations(id) on delete cascade,
  student_id text not null references public.students(id) on delete cascade,
  interests jsonb not null check (
    jsonb_typeof(interests) = 'array' and jsonb_array_length(interests) between 1 and 15
  ),
  primary key (organization_id, student_id)
);

alter table private.student_sport_interests enable row level security;
revoke all on private.student_sport_interests from public, anon, authenticated, service_role;

create function private.check_student_sport_interest_access(p_org uuid, p_student text, p_write boolean)
returns void language plpgsql set search_path = '' as $$
declare
  actor uuid := auth.uid();
  owner_id uuid;
begin
  if actor is null then
    raise exception 'Acesso restrito à ficha do atleta.' using errcode = '42501';
  end if;
  if p_write then
    select s.student_user_id into owner_id from public.students s
    where s.id = p_student and s.organization_id = p_org
      and to_jsonb(s)->>'deleted_at' is null for update;
  else
    select s.student_user_id into owner_id from public.students s
    where s.id = p_student and s.organization_id = p_org
      and to_jsonb(s)->>'deleted_at' is null;
  end if;
  if not found or (actor is distinct from owner_id and not coalesce(public.is_org_admin(p_org), false))
    or exists (
      select from public.data_subject_requests d
      where d.student_id = p_student and d.request_type = 'deletion' and d.anonymized_at is not null
    ) then
    raise exception 'Acesso restrito à ficha do atleta.' using errcode = '42501';
  end if;
end;
$$;

create function public.get_student_sport_interests(p_org uuid, p_student text)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  perform private.check_student_sport_interest_access(p_org, p_student, false);
  return coalesce((
    select i.interests from private.student_sport_interests i
    where i.organization_id = p_org and i.student_id = p_student
  ), '[]'::jsonb);
end;
$$;

create function public.get_student_plan_sport_modalities(p_org uuid, p_student text)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  perform private.check_student_sport_interest_access(p_org, p_student, false);
  return coalesce((
    select jsonb_agg(distinct (activity->>'modality') order by (activity->>'modality'))
    from private.student_rede_plans plan
    join private.rede_plan_participations rule
      on rule.organization_id = plan.organization_id and rule.plan_key = plan.plan_key
    cross join lateral jsonb_array_elements(rule.items) activity
    where plan.organization_id = p_org and plan.student_id = p_student
      and not exists (
        select from private.student_participation_overrides preference
        where preference.organization_id = p_org and preference.student_id = p_student
          and preference.modality_key = private.participation_key(activity->>'modality')
          and preference.category_key = private.participation_key(activity->>'category')
          and not preference.included
      )
  ), '[]'::jsonb);
end;
$$;

create function public.set_student_sport_interests(p_org uuid, p_student text, p_interests jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare
  normalized jsonb;
begin
  perform private.check_student_sport_interest_access(p_org, p_student, true);
  if jsonb_typeof(p_interests) is distinct from 'array' then
    raise exception 'Confira os esportes selecionados.' using errcode = '22023';
  end if;
  if jsonb_array_length(p_interests) > 15 or exists (
    select from jsonb_array_elements(p_interests) item
    where jsonb_typeof(item) <> 'string' or (item #>> '{}') not in (
      'voleibol', 'voleibol_areia', 'futsal', 'futebol', 'basquete', 'fitness',
      'corrida', 'natacao', 'ciclismo', 'tenis', 'danca', 'artes_marciais',
      'handebol', 'skate', 'caminhada'
    )
  ) then
    raise exception 'Confira os esportes selecionados.' using errcode = '22023';
  end if;
  if jsonb_array_length(p_interests) = 0 then
    delete from private.student_sport_interests
    where organization_id = p_org and student_id = p_student;
    return;
  end if;
  select jsonb_agg(item order by first_position) into normalized
  from (
    select item, min(position) as first_position
    from jsonb_array_elements_text(p_interests) with ordinality as items(item, position)
    group by item
  ) distinct_items;
  insert into private.student_sport_interests (organization_id, student_id, interests)
    values (p_org, p_student, normalized)
    on conflict (organization_id, student_id) do update set interests = excluded.interests;
end;
$$;

create function private.clear_anonymized_sport_interests()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  delete from private.student_sport_interests where student_id = new.student_id;
  return new;
end;
$$;

create trigger clear_anonymized_sport_interests
  after update of anonymized_at on public.data_subject_requests
  for each row when (new.request_type = 'deletion' and old.anonymized_at is null and new.anonymized_at is not null)
  execute function private.clear_anonymized_sport_interests();

revoke all on function private.check_student_sport_interest_access(uuid, text, boolean),
  private.clear_anonymized_sport_interests(),
  public.get_student_plan_sport_modalities(uuid, text),
  public.get_student_sport_interests(uuid, text), public.set_student_sport_interests(uuid, text, jsonb)
  from public, anon, authenticated, service_role;
grant execute on function public.get_student_sport_interests(uuid, text),
  public.get_student_plan_sport_modalities(uuid, text),
  public.set_student_sport_interests(uuid, text, jsonb) to authenticated;

commit;
