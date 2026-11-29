-- Isolated SQL regression with fictitious rows. Storage bytes are not involved.
begin;

insert into auth.users (id, email, is_anonymous) values
  ('2a000000-0000-4000-8000-000000000001', 'branding-admin@example.invalid', false),
  ('2a000000-0000-4000-8000-000000000002', 'branding-visitor@example.invalid', false),
  ('2a000000-0000-4000-8000-000000000003', 'branding-anon@example.invalid', true);
insert into public.organizations (id, name, created_by) values
  ('2b000000-0000-4000-8000-000000000001', 'Instituição de teste de marca', '2a000000-0000-4000-8000-000000000001'),
  ('2b000000-0000-4000-8000-000000000002', 'Outra instituição de teste', '2a000000-0000-4000-8000-000000000002');
insert into public.organization_members (organization_id, user_id, role_level) values
  ('2b000000-0000-4000-8000-000000000001', '2a000000-0000-4000-8000-000000000001', 50),
  ('2b000000-0000-4000-8000-000000000002', '2a000000-0000-4000-8000-000000000002', 50)
on conflict do nothing;

set local role authenticated;
select set_config('request.jwt.claim.sub', '2a000000-0000-4000-8000-000000000001', true);

do $$
declare
  org constant uuid := '2b000000-0000-4000-8000-000000000001';
  other_org constant uuid := '2b000000-0000-4000-8000-000000000002';
  avatar constant text := org::text || '/avatar/first.jpg';
  cover constant text := org::text || '/cover/first.png';
  draft constant text := org::text || '/cover/draft.jpg';
  bad_mime constant text := org::text || '/cover/incorrect.png';
  other_avatar constant text := other_org::text || '/avatar/foreign.jpg';
  brand jsonb;
begin
  assert public.get_organization_branding(org) =
    jsonb_build_object('avatar_path', null, 'cover_path', null, 'revision', 0);
  begin
    insert into storage.objects (bucket_id, name) values ('organization-branding', other_avatar);
    raise exception 'Cross-organization insertion accepted';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.save_organization_branding(other_org, 'avatar', other_avatar, 0);
    raise exception 'Cross-organization save accepted';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.save_organization_branding(org, 'avatar', avatar, 0);
    raise exception 'Missing object accepted';
  exception when invalid_parameter_value then null;
  end;
  insert into storage.objects (bucket_id, name, metadata) values
    ('organization-branding', avatar, '{"size":300,"mimetype":"image/jpeg"}'),
    ('organization-branding', cover, '{"size":400,"mimetype":"image/png"}'),
    ('organization-branding', draft, '{"size":500,"mimetype":"image/jpeg"}'),
    ('organization-branding', bad_mime, '{"size":500,"mimetype":"image/jpeg"}');
  begin
    perform public.save_organization_branding(org, 'avatar', cover, 0);
    raise exception 'Path for a different image kind accepted';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform public.save_organization_branding(org, 'cover', bad_mime, 0);
    raise exception 'Unexpected object MIME type accepted';
  exception when invalid_parameter_value then null;
  end;
  brand := public.save_organization_branding(org, 'avatar', avatar, 0);
  assert brand = jsonb_build_object('avatar_path', avatar, 'cover_path', null, 'revision', 1);
  assert public.save_organization_branding(org, 'avatar', avatar, 0) = brand, 'Idempotent replay';
  begin
    perform public.save_organization_branding(org, 'cover', cover, 0);
    raise exception 'Stale revision accepted';
  exception when serialization_failure then null;
  end;
  assert public.save_organization_branding(org, 'cover', cover, 1) =
    jsonb_build_object('avatar_path', avatar, 'cover_path', cover, 'revision', 2);

  update storage.objects set metadata = '{}' where bucket_id = 'organization-branding' and name = avatar;
  assert not found, 'Published file may not be overwritten';
  delete from storage.objects where bucket_id = 'organization-branding' and name = avatar;
  assert not found, 'Published file may not be deleted through Storage';
end;
$$;

select set_config('request.jwt.claim.sub', '2a000000-0000-4000-8000-000000000002', true);

do $$
declare
  org constant uuid := '2b000000-0000-4000-8000-000000000001';
  avatar constant text := org::text || '/avatar/first.jpg';
  cover constant text := org::text || '/cover/first.png';
  draft constant text := org::text || '/cover/draft.jpg';
begin
  assert public.get_organization_branding(org) =
    jsonb_build_object('avatar_path', avatar, 'cover_path', cover, 'revision', 2);
  assert (select count(*) from storage.objects where bucket_id = 'organization-branding' and name in (avatar, cover)) = 2;
  assert not exists (select 1 from storage.objects where bucket_id = 'organization-branding' and name = draft);
  begin
    perform public.save_organization_branding(org, 'avatar', null, 2);
    raise exception 'Visitor removed the institution avatar';
  exception when insufficient_privilege then null;
  end;
end;
$$;

select set_config('request.jwt.claim.sub', '2a000000-0000-4000-8000-000000000003', true);

do $$
begin
  assert public.get_organization_branding('2b000000-0000-4000-8000-000000000001') is null;
  assert not exists (select 1 from storage.objects where bucket_id = 'organization-branding'
    and name like '2b000000-0000-4000-8000-000000000001/%');
end;
$$;

select set_config('request.jwt.claim.sub', '2a000000-0000-4000-8000-000000000001', true);

do $$
declare
  org constant uuid := '2b000000-0000-4000-8000-000000000001';
  cover constant text := org::text || '/cover/first.png';
begin
  assert public.save_organization_branding(org, 'avatar', null, 2) =
    jsonb_build_object('avatar_path', null, 'cover_path', cover, 'revision', 3);
end;
$$;

select set_config('request.jwt.claim.sub', '2a000000-0000-4000-8000-000000000002', true);

do $$
begin
  assert not exists (select 1 from storage.objects where bucket_id = 'organization-branding'
    and name = '2b000000-0000-4000-8000-000000000001/avatar/first.jpg');
end;
$$;

reset role;
set local role anon;

do $$
begin
  begin
    perform public.get_organization_branding('2b000000-0000-4000-8000-000000000001');
    raise exception 'Anonymous role can call the branding RPC';
  exception when insufficient_privilege then null;
  end;
end;
$$;

rollback;
