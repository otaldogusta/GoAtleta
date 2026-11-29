-- The institution's identity is separate from its private official details,
-- discovery contact settings and unit photos.
create table public.organization_branding (
  organization_id uuid primary key references public.organizations(id) on delete cascade,
  avatar_path text,
  cover_path text,
  revision integer not null default 1 check (revision > 0)
);

alter table public.organization_branding enable row level security;
revoke all on public.organization_branding from public, anon, authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('organization-branding', 'organization-branding', false, 2097152, array['image/jpeg', 'image/png']);

create schema if not exists private;

create function private.organization_branding_actor()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from auth.users u
    where u.id = auth.uid() and not coalesce(u.is_anonymous, false) and u.deleted_at is null
  );
$$;

create function private.organization_branding_path_org(p_path text)
returns uuid language sql immutable set search_path = '' as $$
  select case when p_path ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/(avatar|cover)/[A-Za-z0-9_-]{1,100}[.](jpg|jpeg|png)$'
    then split_part(p_path, '/', 1)::uuid end;
$$;

create function private.can_upload_organization_branding(p_path text)
returns boolean language sql stable security definer set search_path = '' as $$
  select private.organization_branding_actor()
    and public.is_org_admin(private.organization_branding_path_org(p_path));
$$;

create function private.can_read_organization_branding(p_path text)
returns boolean language sql stable security definer set search_path = '' as $$
  select private.organization_branding_actor() and (
    public.is_org_admin(private.organization_branding_path_org(p_path))
    or exists (
      select 1 from public.organization_branding b
      where b.organization_id = private.organization_branding_path_org(p_path)
        and p_path in (b.avatar_path, b.cover_path)
    )
  );
$$;

revoke all on function private.organization_branding_actor() from public, anon, authenticated;
revoke all on function private.organization_branding_path_org(text) from public, anon, authenticated;
revoke all on function private.can_upload_organization_branding(text) from public, anon, authenticated;
revoke all on function private.can_read_organization_branding(text) from public, anon, authenticated;
grant execute on function private.can_upload_organization_branding(text) to authenticated;
grant execute on function private.can_read_organization_branding(text) to authenticated;

create policy organization_branding_object_insert on storage.objects
for insert to authenticated with check (
  bucket_id = 'organization-branding' and private.can_upload_organization_branding(name)
);

create policy organization_branding_object_read on storage.objects
for select to authenticated using (
  bucket_id = 'organization-branding' and private.can_read_organization_branding(name)
);

-- Objects are immutable. Replacing or removing an image changes only its
-- pointer, so readers cannot access an obsolete file via Storage RLS.
create function public.get_organization_branding(p_organization_id uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select case when private.organization_branding_actor() then coalesce(
    (select jsonb_build_object('avatar_path', b.avatar_path, 'cover_path', b.cover_path, 'revision', b.revision)
      from public.organization_branding b where b.organization_id = p_organization_id),
    jsonb_build_object('avatar_path', null, 'cover_path', null, 'revision', 0)
  ) end;
$$;

create function public.save_organization_branding(
  p_organization_id uuid, p_kind text, p_path text, p_expected_revision integer
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  current_brand public.organization_branding%rowtype;
  next_avatar text;
  next_cover text;
begin
  if not private.organization_branding_actor() or not public.is_org_admin(p_organization_id) then
    raise insufficient_privilege;
  end if;
  if p_kind is null or p_kind not in ('avatar', 'cover')
    or p_expected_revision is null or p_expected_revision < 0 then
    raise invalid_parameter_value;
  end if;
  if p_path is not null and (
    private.organization_branding_path_org(p_path) is distinct from p_organization_id
    or split_part(p_path, '/', 2) <> p_kind
  ) then
    raise invalid_parameter_value;
  end if;

  -- Lock the organization to serialize updates including the first save.
  perform 1 from public.organizations o where o.id = p_organization_id for update;
  if not found or not public.is_org_admin(p_organization_id) then
    raise insufficient_privilege;
  end if;

  select b.* into current_brand from public.organization_branding b where b.organization_id = p_organization_id;
  next_avatar := case when p_kind = 'avatar' then p_path else current_brand.avatar_path end;
  next_cover := case when p_kind = 'cover' then p_path else current_brand.cover_path end;
  if (next_avatar, next_cover) is not distinct from (current_brand.avatar_path, current_brand.cover_path) then
    return public.get_organization_branding(p_organization_id);
  end if;
  if coalesce(current_brand.revision, 0) <> p_expected_revision then
    raise exception 'stale organization branding' using errcode = '40001';
  end if;
  if p_path is not null and not exists (
    select 1 from storage.objects o where o.bucket_id = 'organization-branding' and o.name = p_path
      and o.metadata->>'mimetype' = case when right(p_path, 4) = '.png' then 'image/png' else 'image/jpeg' end
      and case when o.metadata->>'size' ~ '^[0-9]{1,7}$'
        then (o.metadata->>'size')::integer between 1 and 2097152 else false end
  ) then
    raise invalid_parameter_value;
  end if;

  insert into public.organization_branding as b (organization_id, avatar_path, cover_path)
    values (p_organization_id, next_avatar, next_cover)
    on conflict (organization_id) do update
      set avatar_path = excluded.avatar_path, cover_path = excluded.cover_path, revision = b.revision + 1
    returning b.* into current_brand;
  return jsonb_build_object('avatar_path', current_brand.avatar_path, 'cover_path', current_brand.cover_path,
    'revision', current_brand.revision);
end;
$$;

revoke all on function public.get_organization_branding(uuid) from public, anon, authenticated;
revoke all on function public.save_organization_branding(uuid,text,text,integer) from public, anon, authenticated;
grant execute on function public.get_organization_branding(uuid) to authenticated;
grant execute on function public.save_organization_branding(uuid,text,text,integer) to authenticated;
