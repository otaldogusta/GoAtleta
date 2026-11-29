-- Registry contacts only. Account access and attendance have independent lifecycles.
create table private.student_additional_guardians (
  id uuid primary key default gen_random_uuid(),
  student_id text not null references public.students(id) on delete cascade,
  name text not null,
  cpf_hmac text not null check (cpf_hmac ~ '^[0-9a-f]{64}$'),
  cpf_last4 text not null check (cpf_last4 ~ '^[0-9]{4}$'),
  created_by uuid not null,
  created_at timestamptz not null default now(),
  unique (student_id, cpf_hmac)
);
alter table private.student_additional_guardians enable row level security;
revoke all on private.student_additional_guardians from public, anon, authenticated, service_role;

-- The LGPD flow anonymizes the student in place and then timestamps the
-- deletion request, within the same transaction that locks the student.
create function private.erase_anonymized_student_guardians() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  delete from private.student_additional_guardians where student_id = new.student_id;
  return new;
end;
$$;
revoke all on function private.erase_anonymized_student_guardians() from public, anon, authenticated, service_role;
create trigger erase_anonymized_student_guardians after update of anonymized_at on public.data_subject_requests
  for each row when (new.request_type = 'deletion' and old.anonymized_at is null and new.anonymized_at is not null)
  execute function private.erase_anonymized_student_guardians();

create function public.list_student_additional_guardians(p_organization_id uuid, p_student_id text)
returns table(id uuid, name text, cpf_last4 text)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if auth.uid() is null or not coalesce(public.can_manage_student_invites(p_student_id, p_organization_id), false) then
    raise exception 'STUDENT_GUARDIAN_FORBIDDEN' using errcode = '42501';
  end if;
  return query
    select g.id, g.name, g.cpf_last4
    from private.student_additional_guardians g
    where g.student_id = p_student_id
    order by g.created_at, g.id;
end;
$$;
revoke all on function public.list_student_additional_guardians(uuid,text) from public, anon, service_role;
grant execute on function public.list_student_additional_guardians(uuid,text) to authenticated;

-- Explicit-actor counterpart of can_manage_student_invites for the verified Edge.
-- An absent staff member loses write access for the duration of a substitution.
create function private.can_add_student_guardian(p_org uuid, p_student text, p_actor uuid)
returns boolean language sql stable security invoker set search_path = ''
as $$
  select exists (
    select from public.students s
    join public.organization_members m on m.organization_id = s.organization_id and m.user_id = p_actor
    left join public.organization_member_permissions p
      on p.organization_id = m.organization_id and p.user_id = m.user_id and p.permission_key = 'students'
    where s.id = p_student and s.organization_id = p_org
      and (m.role_level >= 50 or (
        coalesce(p.is_allowed, public.default_member_permission(m.role_level, 'students'))
        and exists (select from public.classes c where c.id = s.classid and c.organization_id = p_org)
        and (
          (exists (select from public.class_staff f where f.class_id = s.classid and f.organization_id = p_org and f.user_id = p_actor)
           and not exists (select from public.class_staff_substitutions t where t.class_id = s.classid
             and t.organization_id = p_org and t.absent_user_id = p_actor and t.status <> 'cancelled'
             and current_date between t.starts_on and t.ends_on))
          or exists (select from public.class_staff_substitutions t where t.class_id = s.classid
            and t.organization_id = p_org and t.replacement_user_id = p_actor and t.status <> 'cancelled'
            and current_date between t.starts_on and t.ends_on)
        )
      ))
  );
$$;
revoke all on function private.can_add_student_guardian(uuid,text,uuid) from public, anon, authenticated, service_role;

-- Called only after the Edge verifies the user's JWT and calculates the existing
-- importer's guardian fingerprint. The raw digits are used transiently to check
-- the athlete's separately keyed fingerprint and legacy RG field.
create function public.add_student_additional_guardian(
  p_organization_id uuid, p_student_id text, p_actor uuid, p_name text, p_cpf text, p_guardian_hmac text,
  p_athlete_name text default null, p_birth_date date default null
) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  student public.students%rowtype;
  contact private.student_additional_guardians%rowtype;
  full_name text := trim(regexp_replace(p_name, '[[:space:]]+', ' ', 'g'));
  name_key text := public.student_import_identity_text(full_name);
  athlete_key text;
  matched_students text[];
begin
  if not private.can_add_student_guardian(p_organization_id, p_student_id, p_actor) then
    raise exception 'STUDENT_GUARDIAN_FORBIDDEN' using errcode = '42501';
  end if;
  if p_athlete_name is not null or p_birth_date is not null then
    -- The reviewed workbook relies on a unique identity match. Prevent a
    -- concurrent roster edit/insert introducing a second match before commit.
    lock table public.students in share mode;
    select array_agg(s.id) into matched_students from public.students s
      where s.organization_id = p_organization_id and s.birthdate = p_birth_date
        and to_jsonb(s)->>'deleted_at' is null
        and public.student_import_identity_text(s.name) = public.student_import_identity_text(p_athlete_name);
    if matched_students is distinct from array[p_student_id] then
      raise exception 'STUDENT_GUARDIAN_IDENTITY_REVIEW' using errcode = '40001';
    end if;
  end if;
  select * into student from public.students
    where id = p_student_id and organization_id = p_organization_id for update;
  if not found or to_jsonb(student)->>'deleted_at' is not null or student.name = 'Aluno anonimizado'
      or exists (select from public.data_subject_requests r where r.student_id = p_student_id
          and r.request_type = 'deletion' and r.anonymized_at is not null)
      or not private.can_add_student_guardian(p_organization_id, p_student_id, p_actor) then
    raise exception 'STUDENT_GUARDIAN_FORBIDDEN' using errcode = '42501';
  end if;
  if full_name is null or length(full_name) > 160 or position(' ' in full_name) = 0
      or p_cpf is null or p_cpf !~ '^[0-9]{11}$'
      or p_guardian_hmac is null or p_guardian_hmac !~ '^[0-9a-f]{64}$' then
    raise exception 'STUDENT_GUARDIAN_INVALID' using errcode = '22023';
  end if;
  if student.cpf_hmac is not null then
    athlete_key := nullif(public.get_student_cpf_hmac_secret(), '');
    if athlete_key is null then raise exception 'STUDENT_GUARDIAN_UNAVAILABLE'; end if;
    if student.cpf_hmac = encode(extensions.hmac(p_cpf, athlete_key, 'sha256'), 'hex') then
      raise exception 'STUDENT_GUARDIAN_CONFLICT' using errcode = '23505';
    end if;
  end if;
  if p_guardian_hmac = student.guardian_cpf_hmac or name_key = public.student_import_identity_text(student.guardian_name)
      or p_cpf in (regexp_replace(student.rg, '[. /-]', '', 'g'), student.rg_normalized) then
    raise exception 'STUDENT_GUARDIAN_CONFLICT' using errcode = '23505';
  end if;

  select * into contact from private.student_additional_guardians
    where student_id = p_student_id and cpf_hmac = p_guardian_hmac;
  if found then
    if public.student_import_identity_text(contact.name) <> name_key then
      raise exception 'STUDENT_GUARDIAN_CONFLICT' using errcode = '23505';
    end if;
  else
    if exists (select from private.student_additional_guardians g
        where g.student_id = p_student_id and public.student_import_identity_text(g.name) = name_key) then
      raise exception 'STUDENT_GUARDIAN_CONFLICT' using errcode = '23505';
    end if;
    insert into private.student_additional_guardians(student_id,name,cpf_hmac,cpf_last4,created_by)
      values (p_student_id,full_name,p_guardian_hmac,right(p_cpf,4),p_actor)
      returning * into contact;
  end if;
  return jsonb_build_object('id',contact.id,'name',contact.name,'cpf_last4',contact.cpf_last4);
end;
$$;
revoke all on function public.add_student_additional_guardian(uuid,text,uuid,text,text,text,text,date) from public, anon, authenticated;
grant execute on function public.add_student_additional_guardian(uuid,text,uuid,text,text,text,text,date) to service_role;
