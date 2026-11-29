-- Family self-service projects a bounded set of fields without granting table access.
create or replace function private.family_athlete_profile_json(
  p_student public.students,
  p_relationship public.student_relationships
)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object(
    'relationship_id', p_relationship.id,
    'organization_id', p_student.organization_id,
    'student_id', p_student.id,
    'name', p_student.name,
    'phone', p_student.phone,
    'photo_url', p_student.photo_url,
    'can_manage_health', p_relationship.can_view_health,
    'health_issue', case when p_relationship.can_view_health then p_student.health_issue end,
    'health_issue_notes', case when p_relationship.can_view_health then p_student.health_issue_notes end,
    'medication_use', case when p_relationship.can_view_health then p_student.medication_use end,
    'medication_notes', case when p_relationship.can_view_health then p_student.medication_notes end,
    'health_observations', case when p_relationship.can_view_health then p_student.health_observations end
  );
$$;

revoke all on function private.family_athlete_profile_json(public.students, public.student_relationships)
  from public, anon, authenticated;

create or replace function private.lock_my_family_athlete_profile(p_relationship_id uuid, p_for_write boolean)
returns public.student_relationships
language plpgsql
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_relationship public.student_relationships%rowtype;
begin
  select r.* into v_relationship
  from public.student_relationships r
  where r.id = p_relationship_id and r.user_id = v_actor
    and r.status = 'active' and r.relationship_kind = 'guardian'
    and r.can_view_profile;
  if not found then
    raise exception 'Athlete profile access denied' using errcode = '42501';
  end if;

  -- Finance takes the same student → relationship lock order. The read also
  -- takes a student lock before writing the health log's student foreign key.
  -- Some legacy schemas also have an optional soft-deletion timestamp.
  if p_for_write then
    perform 1 from public.students s
    where s.id = v_relationship.student_id and s.organization_id = v_relationship.organization_id
      and s.membership_status = 'active' and to_jsonb(s) ->> 'deleted_at' is null
    for no key update;
  else
    perform 1 from public.students s
    where s.id = v_relationship.student_id and s.organization_id = v_relationship.organization_id
      and s.membership_status = 'active' and to_jsonb(s) ->> 'deleted_at' is null
    for share;
  end if;
  if not found then
    raise exception 'Athlete profile access denied' using errcode = '42501';
  end if;

  select r.* into v_relationship
  from public.student_relationships r
  where r.id = p_relationship_id and r.user_id = v_actor
    and r.status = 'active' and r.relationship_kind = 'guardian' and r.can_view_profile
    and r.student_id = v_relationship.student_id and r.organization_id = v_relationship.organization_id
  for share;
  if not found then
    raise exception 'Athlete profile access denied' using errcode = '42501';
  end if;
  return v_relationship;
end;
$$;

revoke all on function private.lock_my_family_athlete_profile(uuid, boolean) from public, anon, authenticated;

create or replace function private.get_my_family_athlete_profile_v1(p_relationship_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
set row_security = off
as $$
declare
  v_actor uuid := auth.uid();
  v_relationship public.student_relationships%rowtype;
  v_student public.students%rowtype;
begin
  v_relationship := private.lock_my_family_athlete_profile(p_relationship_id, false);
  select s.* into strict v_student
  from public.students s
  where s.id = v_relationship.student_id and s.organization_id = v_relationship.organization_id;

  if v_relationship.can_view_health then
    insert into public.health_data_access_logs (student_id, accessed_by, reason, source, metadata)
    values (v_student.id, v_actor, 'family_profile_read', 'family_profile',
      jsonb_build_object('relationship_id', v_relationship.id));
  end if;

  return private.family_athlete_profile_json(v_student, v_relationship);
end;
$$;

create or replace function private.update_my_family_athlete_profile_v1(
  p_relationship_id uuid,
  p_patch jsonb,
  p_expected jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
set row_security = off
as $$
declare
  v_actor uuid := auth.uid();
  v_relationship public.student_relationships%rowtype;
  v_student public.students%rowtype;
  v_before jsonb;
  v_patch jsonb;
  v_result jsonb;
  v_photo_prefix constant text := '/storage/v1/object/public/student-photos/';
  v_photo_path text;
  v_health_fields constant text[] := array[
    'health_issue', 'health_issue_notes', 'medication_use', 'medication_notes', 'health_observations'
  ];
begin
  v_relationship := private.lock_my_family_athlete_profile(p_relationship_id, true);
  select s.* into strict v_student
  from public.students s
  where s.id = v_relationship.student_id and s.organization_id = v_relationship.organization_id;

  if jsonb_typeof(p_patch) is distinct from 'object'
    or jsonb_typeof(p_expected) is distinct from 'object'
    or p_patch = '{}'::jsonb
  then
    raise exception 'Invalid athlete profile fields' using errcode = '22023';
  end if;

  if exists (
      select 1 from jsonb_object_keys(p_patch) as f(key)
      where f.key <> all (array['name', 'phone', 'photo_url'] || v_health_fields)
        or not (p_expected ? f.key)
    )
    or exists (select 1 from jsonb_object_keys(p_expected) as f(key) where not (p_patch ? f.key))
  then
    raise exception 'Invalid athlete profile fields' using errcode = '22023';
  end if;

  if p_patch ?| v_health_fields and not v_relationship.can_view_health then
    raise exception 'Health data access denied' using errcode = '42501';
  end if;

  if exists (
    select 1 from jsonb_each(p_patch) as f(key, value)
    where case
      when f.key = 'name' then
        jsonb_typeof(f.value) <> 'string'
        or char_length(btrim(f.value #>> '{}')) not between 1 and 160
        or (f.value #>> '{}') ~ '[@[:cntrl:]]'
      when f.key = 'phone' then
        jsonb_typeof(f.value) <> 'string'
        or char_length(f.value #>> '{}') > 40
        or (btrim(f.value #>> '{}') <> '' and (
          btrim(f.value #>> '{}') !~ '^\+?[0-9() .-]+$'
          or char_length(regexp_replace(f.value #>> '{}', '[^0-9]', '', 'g')) not between 8 and 15
        ))
      when f.key in ('health_issue', 'medication_use') then jsonb_typeof(f.value) <> 'boolean'
      when f.key = 'photo_url' then
        jsonb_typeof(f.value) not in ('null', 'string') or char_length(f.value #>> '{}') > 300
      else
        jsonb_typeof(f.value) not in ('null', 'string') or char_length(f.value #>> '{}') > 2000
    end
  ) then
    raise exception 'Invalid athlete profile value' using errcode = '22023';
  end if;

  select jsonb_object_agg(f.key, case
    when f.key in ('name', 'phone') then to_jsonb(btrim(f.value #>> '{}'))
    when f.key in ('health_issue_notes', 'medication_notes', 'health_observations')
      then to_jsonb(nullif(btrim(f.value #>> '{}'), ''))
    else f.value
  end) into v_patch
  from jsonb_each(p_patch) as f(key, value);

  v_before := private.family_athlete_profile_json(v_student, v_relationship);
  if exists (
    select 1 from jsonb_each(v_patch) as f(key, value)
    where (v_before -> f.key) is distinct from f.value
      and (v_before -> f.key) is distinct from (p_expected -> f.key)
  ) then
    raise exception 'Athlete profile changed' using errcode = '40001';
  end if;
  if v_before @> v_patch then
    if v_relationship.can_view_health then
      insert into public.health_data_access_logs (student_id, accessed_by, reason, source, metadata)
      values (v_student.id, v_actor, 'family_profile_read', 'family_profile',
        jsonb_build_object('relationship_id', v_relationship.id));
    end if;
    return v_before;
  end if;

  v_result := v_before || v_patch;
  if (
    v_patch ?| array['health_issue', 'health_issue_notes']
    and (v_result ->> 'health_issue')::boolean is not true
    and v_result ->> 'health_issue_notes' is not null
  ) or (
    v_patch ?| array['medication_use', 'medication_notes']
    and (v_result ->> 'medication_use')::boolean is not true
    and v_result ->> 'medication_notes' is not null
  ) then
    raise exception 'Invalid athlete health notes' using errcode = '22023';
  end if;

  if v_patch ? 'photo_url' and (v_patch ->> 'photo_url') is not null
    and (v_before -> 'photo_url') is distinct from (v_patch -> 'photo_url')
  then
    v_photo_path := substr(v_patch ->> 'photo_url', char_length(v_photo_prefix) + 1);
    if not starts_with(v_patch ->> 'photo_url', v_photo_prefix)
      or split_part(v_photo_path, '/', 1) <> v_student.organization_id::text
      or split_part(v_photo_path, '/', 2) <> v_student.id
      or v_photo_path !~ '^[0-9a-f-]+/[A-Za-z0-9][A-Za-z0-9_.-]{0,127}/guardian-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    then
      raise exception 'Invalid athlete photo' using errcode = '22023';
    end if;

    perform 1 from storage.objects o
    where o.bucket_id = 'student-photos' and o.name = v_photo_path
      and o.owner_id::text = v_actor::text
      and o.metadata ->> 'mimetype' in ('image/jpeg', 'image/png', 'image/webp')
      and case when o.metadata ->> 'size' ~ '^[0-9]{1,7}$'
        then (o.metadata ->> 'size')::integer between 1 and 3145728 else false end
    for share;
    if not found then
      raise exception 'Invalid athlete photo' using errcode = '22023';
    end if;
  end if;

  update public.students s set
    name = v_result ->> 'name',
    phone = v_result ->> 'phone',
    photo_url = v_result ->> 'photo_url',
    health_issue = case when v_patch ? 'health_issue' then (v_result ->> 'health_issue')::boolean else s.health_issue end,
    health_issue_notes = case when v_patch ? 'health_issue_notes' then v_result ->> 'health_issue_notes' else s.health_issue_notes end,
    medication_use = case when v_patch ? 'medication_use' then (v_result ->> 'medication_use')::boolean else s.medication_use end,
    medication_notes = case when v_patch ? 'medication_notes' then v_result ->> 'medication_notes' else s.medication_notes end,
    health_observations = case when v_patch ? 'health_observations' then v_result ->> 'health_observations' else s.health_observations end
  where s.id = v_relationship.student_id and s.organization_id = v_relationship.organization_id
  returning s.* into v_student;

  if v_relationship.can_view_health then
    insert into public.health_data_access_logs (student_id, accessed_by, reason, source, metadata)
    values (v_student.id, v_actor,
      case when v_patch ?| v_health_fields then 'family_profile_update' else 'family_profile_read' end,
      'family_profile', jsonb_build_object('relationship_id', v_relationship.id));
  end if;

  return private.family_athlete_profile_json(v_student, v_relationship);
end;
$$;

create or replace function public.get_my_family_athlete_profile_v1(p_relationship_id uuid)
returns jsonb
language sql
security invoker
set search_path = ''
as $$ select private.get_my_family_athlete_profile_v1(p_relationship_id); $$;

create or replace function public.update_my_family_athlete_profile_v1(
  p_relationship_id uuid, p_patch jsonb, p_expected jsonb
)
returns jsonb
language sql
security invoker
set search_path = ''
as $$ select private.update_my_family_athlete_profile_v1(p_relationship_id, p_patch, p_expected); $$;

revoke all on function private.get_my_family_athlete_profile_v1(uuid),
  private.update_my_family_athlete_profile_v1(uuid, jsonb, jsonb),
  public.get_my_family_athlete_profile_v1(uuid),
  public.update_my_family_athlete_profile_v1(uuid, jsonb, jsonb)
  from public, anon, authenticated;
grant execute on function private.get_my_family_athlete_profile_v1(uuid),
  private.update_my_family_athlete_profile_v1(uuid, jsonb, jsonb),
  public.get_my_family_athlete_profile_v1(uuid),
  public.update_my_family_athlete_profile_v1(uuid, jsonb, jsonb)
  to authenticated;

-- Guardians can stage versioned uploads and sign only the athlete's current photo.
-- Existing team and athlete policies remain independently enforced by Storage.
create or replace function private.can_access_family_student_photo_object(
  p_name text,
  p_upload boolean
)
returns boolean
language sql
stable
security definer
set search_path = ''
set row_security = off
as $$
  select exists (
    select 1
    from public.student_relationships r
    join public.students s on s.id = r.student_id and s.organization_id = r.organization_id
    where r.user_id = (select auth.uid()) and r.status = 'active'
      and r.relationship_kind = 'guardian' and r.can_view_profile and s.membership_status = 'active'
      and to_jsonb(s) ->> 'deleted_at' is null
      and r.organization_id::text = split_part(p_name, '/', 1)
      and r.student_id = split_part(p_name, '/', 2)
      and case when p_upload then
        p_name ~ '^[0-9a-f-]+/[A-Za-z0-9][A-Za-z0-9_.-]{0,127}/guardian-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      else
        split_part(p_name, '/', 3) <> ''
        and split_part(split_part(s.photo_url, '?', 1), '/storage/v1/object/public/student-photos/', 2) = p_name
      end
  );
$$;

revoke all on function private.can_access_family_student_photo_object(text, boolean)
  from public, anon, authenticated;
grant execute on function private.can_access_family_student_photo_object(text, boolean)
  to authenticated;

create policy "student_photos guardian insert version"
on storage.objects for insert to authenticated
with check (
  bucket_id = 'student-photos'
  and owner_id::text = (select auth.uid())::text
  and private.can_access_family_student_photo_object(name, true)
);

create policy "student_photos guardian read current"
on storage.objects for select to authenticated
using (
  bucket_id = 'student-photos'
  and private.can_access_family_student_photo_object(name, false)
);


-- Keep the existing coordination gate and permit an explicit grant for active guardians.
create or replace function private.update_student_relationship_v2(
  p_relationship_id uuid,
  p_relationship_kind text,
  p_relationship_label text,
  p_can_view_profile boolean,
  p_can_view_schedule boolean,
  p_can_view_attendance boolean,
  p_can_view_progress boolean,
  p_can_view_health boolean,
  p_can_sign_consents boolean,
  p_can_view_financial boolean,
  p_can_pay boolean
)
returns void
language plpgsql
security definer
set search_path = ''
set row_security = off
as $$
declare
  v_actor uuid := auth.uid();
  v_relationship public.student_relationships%rowtype;
  v_kind text := lower(trim(coalesce(p_relationship_kind, '')));
  v_label text := nullif(trim(coalesce(p_relationship_label, '')), '');
begin
  if v_actor is null then
    raise exception 'AUTHENTICATION_REQUIRED';
  end if;

  select relationship.*
    into v_relationship
  from public.student_relationships relationship
  where relationship.id = p_relationship_id
  for update;

  if not found then
    raise exception 'RELATIONSHIP_NOT_FOUND';
  end if;
  if not public.can_manage_student_invites(
    v_relationship.student_id,
    v_relationship.organization_id
  ) then
    raise exception 'NOT_AUTHORIZED';
  end if;
  if v_relationship.status <> 'active' then
    raise exception 'RELATIONSHIP_NOT_ACTIVE';
  end if;
  if v_relationship.relationship_kind = 'athlete' or v_kind = 'athlete' then
    raise exception 'ATHLETE_RELATIONSHIP_IMMUTABLE';
  end if;
  if v_kind not in ('guardian', 'payer', 'viewer') then
    raise exception 'RELATIONSHIP_KIND_INVALID';
  end if;
  if char_length(coalesce(v_label, '')) > 80 then
    raise exception 'RELATIONSHIP_LABEL_INVALID';
  end if;

  update public.student_relationships relationship
  set
    relationship_kind = v_kind,
    relationship_label = v_label,
    can_view_profile = coalesce(p_can_view_profile, false),
    can_view_schedule = coalesce(p_can_view_schedule, false),
    can_view_attendance = coalesce(p_can_view_attendance, false),
    can_view_progress = coalesce(p_can_view_progress, false),
    can_view_health = v_kind = 'guardian' and p_can_view_profile is true
      and coalesce(p_can_view_health,
        v_relationship.relationship_kind = 'guardian'
        and v_relationship.can_view_profile
        and v_relationship.can_view_health),
    can_sign_consents = false,
    can_view_financial = coalesce(p_can_view_financial, false)
      or coalesce(p_can_pay, false),
    can_pay = coalesce(p_can_pay, false)
  where relationship.id = v_relationship.id;
end;
$$;

-- Older clients include a placeholder health flag in every edit. Preserve
-- the grant for eligible links until a caller explicitly uses the new RPC.
create or replace function private.update_student_relationship_v1(
  p_relationship_id uuid,
  p_relationship_kind text,
  p_relationship_label text,
  p_can_view_profile boolean,
  p_can_view_schedule boolean,
  p_can_view_attendance boolean,
  p_can_view_progress boolean,
  p_can_view_health boolean,
  p_can_sign_consents boolean,
  p_can_view_financial boolean,
  p_can_pay boolean
)
returns void
language sql
security invoker
set search_path = ''
as $$
  select private.update_student_relationship_v2(
    p_relationship_id, p_relationship_kind, p_relationship_label,
    p_can_view_profile, p_can_view_schedule, p_can_view_attendance,
    p_can_view_progress, null::boolean, p_can_sign_consents,
    p_can_view_financial, p_can_pay
  );
$$;

create or replace function public.update_student_relationship_v2(
  p_relationship_id uuid,
  p_relationship_kind text,
  p_relationship_label text,
  p_can_view_profile boolean,
  p_can_view_schedule boolean,
  p_can_view_attendance boolean,
  p_can_view_progress boolean,
  p_can_view_health boolean,
  p_can_sign_consents boolean,
  p_can_view_financial boolean,
  p_can_pay boolean
)
returns void
language sql
security invoker
set search_path = ''
as $$
  select private.update_student_relationship_v2(
    p_relationship_id, p_relationship_kind, p_relationship_label,
    p_can_view_profile, p_can_view_schedule, p_can_view_attendance,
    p_can_view_progress, p_can_view_health, p_can_sign_consents,
    p_can_view_financial, p_can_pay
  );
$$;

revoke all on function private.update_student_relationship_v2(uuid,text,text,boolean,boolean,boolean,boolean,boolean,boolean,boolean,boolean),
  public.update_student_relationship_v2(uuid,text,text,boolean,boolean,boolean,boolean,boolean,boolean,boolean,boolean)
  from public, anon, authenticated;
grant execute on function private.update_student_relationship_v2(uuid,text,text,boolean,boolean,boolean,boolean,boolean,boolean,boolean,boolean),
  public.update_student_relationship_v2(uuid,text,text,boolean,boolean,boolean,boolean,boolean,boolean,boolean,boolean)
  to authenticated;
