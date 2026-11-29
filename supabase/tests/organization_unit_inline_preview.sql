-- Isolated regression with fictitious rows and Storage metadata.
begin;

insert into auth.users (id, email, is_anonymous) values
  ('3a000000-0000-4000-8000-000000000001', 'unit-admin@example.invalid', false),
  ('3a000000-0000-4000-8000-000000000002', 'unit-visitor@example.invalid', false),
  ('3a000000-0000-4000-8000-000000000003', 'unit-anon@example.invalid', true);
insert into public.organizations (id, name, created_by) values
  ('3b000000-0000-4000-8000-000000000001', 'Instituição A', '3a000000-0000-4000-8000-000000000001'),
  ('3b000000-0000-4000-8000-000000000002', 'Instituição B', '3a000000-0000-4000-8000-000000000002');
insert into public.organization_members (organization_id, user_id, role_level) values
  ('3b000000-0000-4000-8000-000000000001', '3a000000-0000-4000-8000-000000000001', 50),
  ('3b000000-0000-4000-8000-000000000002', '3a000000-0000-4000-8000-000000000002', 50)
on conflict do nothing;

set local role authenticated;
select set_config('request.jwt.claim.sub', '3a000000-0000-4000-8000-000000000001', true);

do $$
declare
  org constant uuid := '3b000000-0000-4000-8000-000000000001';
  other_org constant uuid := '3b000000-0000-4000-8000-000000000002';
  cover constant text := org::text || '/unit-cover/first.jpg';
  draft constant text := org::text || '/unit-cover/draft.jpg';
  invalid_mime constant text := org::text || '/unit-cover/mime.jpg';
  foreign_cover constant text := other_org::text || '/unit-cover/other.jpg';
  saved public.organization_unit_profiles%rowtype;
begin
  insert into storage.objects (bucket_id, name, metadata) values
    ('organization-branding', cover, '{"size":300,"mimetype":"image/jpeg"}'),
    ('organization-branding', draft, '{"size":300,"mimetype":"image/jpeg"}'),
    ('organization-branding', invalid_mime, '{"size":300,"mimetype":"image/png"}');
  begin
    insert into storage.objects (bucket_id, name) values ('organization-branding', foreign_cover);
    raise exception 'Cross-organization upload accepted';
  exception when insufficient_privilege then null;
  end;

  select * into strict saved from public.save_organization_unit_profile_with_preview(
    org, 'São José', '', '', '', '{}', '', '', '', null, 'São José no cartão', cover, 'Instituição A', 'Instituição nova'
  );
  assert saved.unit_key = 'sao jose' and saved.revision = 1;
  assert saved.display_name = 'São José no cartão' and saved.cover_path = cover;
  assert (select name from public.get_organization_profile(org)) = 'Instituição nova';
  assert (select name from public.organization_unit_directory where organization_id = org) = 'São José';
  assert (select has_details from public.list_organization_discovery_unit_settings(org)), 'A cover can publish the unit by itself';
  assert not exists (select 1 from public.list_organization_discovery_units_with_cover(org)), 'Draft is not public';

  select * into strict saved from public.save_organization_unit_profile_with_preview(
    org, 'São José', '', '', '', '{}', '', '', '', null, 'São José no cartão', cover, 'Instituição A', 'Instituição nova'
  );
  assert saved.revision = 1, 'Replay preserves revision';
  begin
    perform public.save_organization_unit_profile_with_preview(
      org, 'São José', '', 'Outro endereço', '', '{}', '', '', '', 1, 'Outro nome', cover, 'Instituição obsoleta', 'Instituição B'
    );
    raise exception 'Stale official name accepted';
  exception when serialization_failure then null;
  end;
  begin
    perform public.save_organization_unit_profile_with_preview(
      org, 'São José', '', 'Outro endereço', '', '{}', '', '', '', 0, 'Outro nome', cover, 'Instituição nova', 'Instituição B'
    );
    raise exception 'Stale unit revision accepted';
  exception when serialization_failure then null;
  end;
  assert (select name from public.get_organization_profile(org)) = 'Instituição nova', 'Stale unit save did not rename the organization';
  assert (select address from public.organization_unit_profiles where organization_id = org) = '';
  begin
    perform public.save_organization_unit_profile_with_preview(
      org, 'São José', '', '', '', '{}', '', '', '', 1, '', invalid_mime
    );
    raise exception 'Non-JPEG object accepted';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform public.save_organization_unit_profile_with_preview(
      org, 'São José', '', '', '', '{}', '', '', '', 1, '', foreign_cover
    );
    raise exception 'Cross-organization cover accepted';
  exception when invalid_parameter_value then null;
  end;
end;
$$;

select set_config('request.jwt.claim.sub', '3a000000-0000-4000-8000-000000000002', true);
do $$
declare
  org constant uuid := '3b000000-0000-4000-8000-000000000001';
begin
  assert not exists (select 1 from storage.objects where name = org::text || '/unit-cover/first.jpg'), 'Unpublished file leaked';
  begin
    perform public.save_organization_unit_profile_with_preview(
      org, 'São José', '', '', '', '{}', '', '', '', 1, 'Não autorizado', null
    );
    raise exception 'Visitor saved another organization profile';
  exception when insufficient_privilege then null;
  end;
end;
$$;

select set_config('request.jwt.claim.sub', '3a000000-0000-4000-8000-000000000001', true);
select public.set_organization_discovery_unit_published('3b000000-0000-4000-8000-000000000001', 'sao jose', true);
do $$
declare
  org constant uuid := '3b000000-0000-4000-8000-000000000001';
  saved public.organization_unit_profiles%rowtype;
begin
  select * into strict saved from public.save_organization_unit_profile(
    org, 'São José', '', 'Rua Nova', '', '{}', '554133334444', '', '', 1
  );
  assert saved.revision = 2 and saved.display_name = 'São José no cartão'
    and saved.cover_path = org::text || '/unit-cover/first.jpg', 'Legacy saves preserve inline fields';
end;
$$;

select set_config('request.jwt.claim.sub', '3a000000-0000-4000-8000-000000000002', true);
do $$
declare
  org constant uuid := '3b000000-0000-4000-8000-000000000001';
  cover constant text := org::text || '/unit-cover/first.jpg';
begin
  assert exists (select 1 from public.list_organization_discovery_units_with_cover(org)
    where unit_key = 'sao jose' and name = 'São José no cartão' and cover_path = cover
      and address = 'Rua Nova' and phone = '+554133334444');
  assert (select name from public.list_organization_discovery_units(org)) = 'São José no cartão';
  assert exists (select 1 from storage.objects where name = cover);
  assert not exists (select 1 from storage.objects where name = org::text || '/unit-cover/draft.jpg');
end;
$$;

select set_config('request.jwt.claim.sub', '3a000000-0000-4000-8000-000000000003', true);
do $$
declare
  org constant uuid := '3b000000-0000-4000-8000-000000000001';
begin
  assert not exists (select 1 from public.list_organization_discovery_units_with_cover(org));
  assert not exists (select 1 from storage.objects where name = org::text || '/unit-cover/first.jpg');
end;
$$;

select set_config('request.jwt.claim.sub', '3a000000-0000-4000-8000-000000000001', true);
do $$
declare
  org constant uuid := '3b000000-0000-4000-8000-000000000001';
  saved public.organization_unit_profiles%rowtype;
begin
  select * into strict saved from public.save_organization_unit_profile_with_preview(
    org, 'São José', '', 'Rua Nova', '', '{}', '554133334444', '', '', 2, '', null
  );
  assert saved.revision = 3 and saved.display_name = '' and saved.cover_path is null;
end;
$$;

select set_config('request.jwt.claim.sub', '3a000000-0000-4000-8000-000000000002', true);
do $$
declare
  org constant uuid := '3b000000-0000-4000-8000-000000000001';
begin
  assert (select name from public.list_organization_discovery_units_with_cover(org)) = 'São José';
  assert not exists (select 1 from storage.objects where name = org::text || '/unit-cover/first.jpg');
end;
$$;

reset role;
set local role anon;
do $$
begin
  assert not has_function_privilege(current_user, 'public.list_organization_discovery_units_with_cover(uuid)', 'EXECUTE');
  assert not has_function_privilege(current_user,
    'public.save_organization_unit_profile_with_preview(uuid,text,text,text,text,text[],text,text,text,integer,text,text,text,text)', 'EXECUTE');
end;
$$;

rollback;
