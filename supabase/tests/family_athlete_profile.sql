-- Fictitious family profiles and Storage metadata, isolated in one transaction.
begin;

-- Exercise the optional marker from legacy databases without altering the fixture schema permanently.
alter table public.students add column if not exists deleted_at timestamptz;

do $$
declare
  org constant uuid := '15000000-0000-4000-8000-000000000001';
  other_org constant uuid := '15000000-0000-4000-8000-000000000002';
  coordinator constant uuid := '16000000-0000-4000-8000-000000000001';
  guardian constant uuid := '16000000-0000-4000-8000-000000000002';
  outsider constant uuid := '16000000-0000-4000-8000-000000000003';
  viewer constant uuid := '16000000-0000-4000-8000-000000000004';
  athlete constant uuid := '16000000-0000-4000-8000-000000000005';
  payer constant uuid := '16000000-0000-4000-8000-000000000006';
  guarded constant uuid := '17000000-0000-4000-8000-000000000001';
  other_guarded constant uuid := '17000000-0000-4000-8000-000000000002';
  viewed constant uuid := '17000000-0000-4000-8000-000000000003';
  self_link constant uuid := '17000000-0000-4000-8000-000000000004';
  paid constant uuid := '17000000-0000-4000-8000-000000000005';
  unprofiled constant uuid := '17000000-0000-4000-8000-000000000006';
  athlete_id constant text := 'qa-family-profile-athlete';
  other_athlete_id constant text := 'qa-family-profile-other';
  photo_prefix constant text := '/storage/v1/object/public/student-photos/';
  legacy_object constant text := org::text || '/' || athlete_id || '/avatar';
  new_object constant text := org::text || '/' || athlete_id || '/guardian-18000000-0000-4000-8000-000000000001';
  other_object constant text := other_org::text || '/' || other_athlete_id || '/guardian-18000000-0000-4000-8000-000000000002';
  media jsonb := '{"mimetype":"image/jpeg","size":300}';
  legacy_url text := 'https://unit-test.supabase.co' || photo_prefix || legacy_object || '?v=1';
  snapshot jsonb;
begin
  insert into auth.users (id, email, is_anonymous)
  select value, value::text || '@example.invalid', false
  from unnest(array[coordinator, guardian, outsider, viewer, athlete, payer]) as users(value);
  insert into public.organizations (id, name, created_by) values
    (org, 'Instituição de teste A', coordinator), (other_org, 'Instituição de teste B', outsider);
  insert into public.organization_members (organization_id, user_id, role_level)
  values (org, coordinator, 50) on conflict do nothing;
  insert into public.students (id, organization_id, name, age, phone, createdat,
    health_issue, health_issue_notes, medication_use, health_observations, login_email, photo_url)
  values (athlete_id, org, 'Atleta de teste A', 13, '', now(),
      true, 'Observação anterior', false, 'Rotina de teste', 'login-qa@example.invalid', legacy_url),
    (other_athlete_id, other_org, 'Atleta de teste B', 14, '', now(),
      true, 'Observação de outra instituição', false, null, null, null);
  update public.students set student_user_id = athlete where id = athlete_id;

  insert into public.student_relationships (id, organization_id, student_id, user_id,
    relationship_kind, can_view_profile, can_view_health, can_view_financial, can_pay)
  values
    (guarded, org, athlete_id, guardian, 'guardian', true, false, false, false),
    (other_guarded, other_org, other_athlete_id, outsider, 'guardian', true, true, false, false),
    (viewed, org, athlete_id, viewer, 'viewer', true, true, false, false),
    (self_link, org, athlete_id, athlete, 'athlete', true, true, false, false),
    (paid, org, athlete_id, payer, 'payer', true, true, true, true),
    (unprofiled, other_org, other_athlete_id, guardian, 'guardian', false, true, false, false);
  insert into storage.objects (bucket_id, name, owner_id, metadata) values
    ('student-photos', legacy_object, coordinator::text, media),
    ('student-photos', other_object, outsider::text, media);

  assert not has_function_privilege('anon', 'public.get_my_family_athlete_profile_v1(uuid)', 'execute');
  assert not has_function_privilege('anon', 'public.update_my_family_athlete_profile_v1(uuid,jsonb,jsonb)', 'execute');
  assert not has_function_privilege('anon', 'public.update_student_relationship_v2(uuid,text,text,boolean,boolean,boolean,boolean,boolean,boolean,boolean,boolean)', 'execute');
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claim.sub', guardian::text, true);

  snapshot := public.get_my_family_athlete_profile_v1(guarded);
  assert snapshot ->> 'name' = 'Atleta de teste A';
  assert snapshot ->> 'can_manage_health' = 'false';
  assert snapshot -> 'health_issue_notes' = 'null'::jsonb;
  assert not (snapshot ?| array['login_email', 'student_user_id', 'birthdate']);

  begin
    perform public.get_my_family_athlete_profile_v1(other_guarded);
    raise exception 'foreign link read succeeded';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.get_my_family_athlete_profile_v1(unprofiled);
    raise exception 'profile grant ignored';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.update_my_family_athlete_profile_v1(other_guarded, '{"name":"Attempt"}', '{"name":"Atleta de teste B"}');
    raise exception 'foreign mutation succeeded';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.update_my_family_athlete_profile_v1(guarded, '{"health_observations":"Alteração sem concessão"}', '{"health_observations":null}');
    raise exception 'health grant ignored';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.update_my_family_athlete_profile_v1(guarded, '{"login_email":"novo@example.invalid"}', '{"login_email":"login-qa@example.invalid"}');
    raise exception 'identity change succeeded';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform public.update_my_family_athlete_profile_v1(guarded, '{"phone":"123"}', '{"phone":""}');
    raise exception 'invalid phone accepted';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform public.update_my_family_athlete_profile_v1(guarded, '{"name":"Nome de teste"}', '{}');
    raise exception 'missing baseline accepted';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform public.update_student_relationship_v2(guarded, 'guardian', 'Mãe',
      true, false, false, false, true, false, false, false);
    raise exception 'guardian self-authorized health data';
  exception when raise_exception then
    assert sqlerrm = 'NOT_AUTHORIZED';
  end;

  snapshot := public.update_my_family_athlete_profile_v1(
    guarded, '{"name":" Atleta revisado ","phone":"(41) 99999-5555"}', '{"name":"Atleta de teste A","phone":""}'
  );
  assert snapshot ->> 'name' = 'Atleta revisado' and snapshot ->> 'phone' = '(41) 99999-5555';
  assert snapshot -> 'health_observations' = 'null'::jsonb;
  assert public.update_my_family_athlete_profile_v1(
    guarded, '{"name":"Atleta revisado"}', '{"name":"Atleta de teste A"}'
  ) ->> 'name' = 'Atleta revisado', 'same intended value is retryable';
  begin
    perform public.update_my_family_athlete_profile_v1(
      guarded, '{"name":"Nome obsoleto","phone":"41999996666"}', '{"name":"Atleta de teste A","phone":"(41) 99999-5555"}'
    );
    raise exception 'stale field update succeeded';
  exception when serialization_failure then null;
  end;
  assert public.get_my_family_athlete_profile_v1(guarded) ->> 'phone' = '(41) 99999-5555';

  assert exists (select 1 from storage.objects where bucket_id = 'student-photos' and name = legacy_object);
  assert not exists (select 1 from storage.objects where bucket_id = 'student-photos' and name = other_object);
  begin
    insert into storage.objects (bucket_id, name, owner_id, metadata)
    values ('student-photos', other_org::text || '/' || other_athlete_id || '/guardian-18000000-0000-4000-8000-000000000003', guardian::text, media);
    raise exception 'unrelated object upload succeeded';
  exception when insufficient_privilege then null;
  end;
  insert into storage.objects (bucket_id, name, owner_id, metadata)
  values ('student-photos', new_object, guardian::text, media);
  assert not exists (select 1 from storage.objects where bucket_id = 'student-photos' and name = new_object);
  begin
    perform public.update_my_family_athlete_profile_v1(guarded,
      jsonb_build_object('photo_url', photo_prefix || other_object),
      jsonb_build_object('photo_url', legacy_url));
    raise exception 'unrelated photo reference succeeded';
  exception when invalid_parameter_value then null;
  end;
  snapshot := public.update_my_family_athlete_profile_v1(guarded,
    jsonb_build_object('photo_url', photo_prefix || new_object),
    jsonb_build_object('photo_url', legacy_url));
  assert snapshot ->> 'photo_url' = photo_prefix || new_object;
  assert exists (select 1 from storage.objects where bucket_id = 'student-photos' and name = new_object);
  assert not exists (select 1 from storage.objects where bucket_id = 'student-photos' and name = legacy_object);
  perform public.update_my_family_athlete_profile_v1(guarded,
    '{"photo_url":null}', jsonb_build_object('photo_url', photo_prefix || new_object));
  assert not exists (select 1 from storage.objects where bucket_id = 'student-photos' and name = new_object);

  perform set_config('request.jwt.claim.sub', coordinator::text, true);
  perform public.update_student_relationship_v2(guarded, 'guardian', 'Mãe',
    true, false, false, false, true, false, false, false);
  -- V1 callers may still submit false while editing unrelated permissions.
  perform public.update_student_relationship_v1(guarded, 'guardian', 'Responsável',
    true, true, false, false, false, false, false, false);
  perform public.update_student_relationship_v2(viewed, 'viewer', null,
    true, false, false, false, true, false, false, false);
  perform set_config('request.jwt.claim.sub', guardian::text, true);
  snapshot := public.get_my_family_athlete_profile_v1(guarded);
  assert snapshot ->> 'can_manage_health' = 'true';
  assert snapshot ->> 'health_observations' = 'Rotina de teste';
  snapshot := public.update_my_family_athlete_profile_v1(guarded,
    '{"health_issue":false,"health_issue_notes":null,"medication_use":true,"medication_notes":"Dados fictícios"}',
    '{"health_issue":true,"health_issue_notes":"Observação anterior","medication_use":false,"medication_notes":null}');
  assert snapshot ->> 'health_issue' = 'false';
  assert snapshot -> 'health_issue_notes' = 'null'::jsonb;
  assert snapshot ->> 'medication_notes' = 'Dados fictícios';

  perform set_config('request.jwt.claim.sub', coordinator::text, true);
  perform public.update_student_relationship_v2(guarded, 'guardian', 'Responsável',
    true, true, false, false, false, false, false, false);
  perform set_config('request.jwt.claim.sub', guardian::text, true);
  snapshot := public.get_my_family_athlete_profile_v1(guarded);
  assert snapshot ->> 'can_manage_health' = 'false';
  assert snapshot -> 'medication_notes' = 'null'::jsonb;

  perform set_config('request.jwt.claim.sub', viewer::text, true);
  begin
    perform public.get_my_family_athlete_profile_v1(viewed);
    raise exception 'viewer profile write surface exposed';
  exception when insufficient_privilege then null;
  end;
  perform set_config('request.jwt.claim.sub', athlete::text, true);
  begin
    perform public.get_my_family_athlete_profile_v1(self_link);
    raise exception 'athlete guardian surface exposed';
  exception when insufficient_privilege then null;
  end;
  perform set_config('request.jwt.claim.sub', payer::text, true);
  begin
    perform public.get_my_family_athlete_profile_v1(paid);
    raise exception 'payer guardian surface exposed';
  exception when insufficient_privilege then null;
  end;

  perform set_config('role', 'postgres', true);
  assert not (select can_view_health from public.student_relationships where id = viewed);
  assert exists (select 1 from public.students where id = athlete_id
    and login_email = 'login-qa@example.invalid' and student_user_id = athlete);
  assert exists (select 1 from public.students where id = other_athlete_id and name = 'Atleta de teste B');
  assert (select count(*) from public.health_data_access_logs where student_id = athlete_id
    and accessed_by = guardian and reason in ('family_profile_read', 'family_profile_update')) = 2;
  assert (select count(*) from public.health_data_access_logs where student_id = athlete_id
    and source = 'family_profile' and metadata = jsonb_build_object('relationship_id', guarded)) = 2;

  update public.students
  set deleted_at = now(), photo_url = photo_prefix || other_object
  where id = other_athlete_id;
  assert (select membership_status from public.students where id = other_athlete_id) = 'active';
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claim.sub', outsider::text, true);
  begin
    perform public.get_my_family_athlete_profile_v1(other_guarded);
    raise exception 'soft-deleted athlete profile exposed';
  exception when insufficient_privilege then null;
  end;
  assert not exists (select 1 from storage.objects where bucket_id = 'student-photos' and name = other_object);
  begin
    insert into storage.objects (bucket_id, name, owner_id, metadata)
    values ('student-photos', other_org::text || '/' || other_athlete_id || '/guardian-18000000-0000-4000-8000-000000000004', outsider::text, media);
    raise exception 'soft-deleted athlete photo accepted';
  exception when insufficient_privilege then null;
  end;

  perform set_config('role', 'postgres', true);
  update public.student_relationships set status = 'revoked', revoked_at = now() where id = guarded;
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claim.sub', guardian::text, true);
  begin
    perform public.update_my_family_athlete_profile_v1(guarded, '{"name":"Revogado"}', '{"name":"Atleta revisado"}');
    raise exception 'revoked relationship still updates';
  exception when insufficient_privilege then null;
  end;
end;
$$;

rollback;
