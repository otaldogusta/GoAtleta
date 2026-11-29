-- A discoverable profile is explicitly published by its institution.
-- Existing organization profile details and unit contacts do not populate it.
create table public.organization_discovery_profiles (
  organization_id uuid primary key references public.organizations(id) on delete cascade,
  address text not null check (char_length(address) <= 500),
  cover_url text not null check (
    char_length(cover_url) <= 2048 and
    (cover_url = '' or (
      cover_url ~ '^https://[a-zA-Z0-9.-]+\.[a-zA-Z][a-zA-Z0-9-]*(/|[?#]|$)'
      and cover_url !~ '[[:space:][:cntrl:]]' and strpos(cover_url, chr(92)) = 0
    ))
  ),
  phone text not null check (phone = '' or phone ~ '^[+][1-9][0-9]{9,14}$'),
  published boolean not null default false,
  revision integer not null default 1 check (revision > 0),
  check (not published or address <> '' or cover_url <> '' or phone <> '')
);

alter table public.organization_discovery_profiles enable row level security;
revoke all on table public.organization_discovery_profiles from public, anon, authenticated;

create function public.get_organization_discovery_profile(p_organization_id uuid)
returns table (address text, cover_url text, phone text)
language sql stable security definer set search_path = '' as $$
  -- As in search_access_request_organizations, any existing organization is
  -- eligible for discovery. Publication here is independently controlled.
  select p.address, p.cover_url, p.phone
  from public.organization_discovery_profiles p
  where p.organization_id = p_organization_id and p.published
    and exists (
      select 1 from auth.users u
      where u.id = auth.uid() and not coalesce(u.is_anonymous, false)
        and u.deleted_at is null
    );
$$;

create function public.get_organization_discovery_settings(p_organization_id uuid)
returns table (address text, cover_url text, phone text, published boolean, revision integer)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_org_admin(p_organization_id) then
    raise insufficient_privilege;
  end if;
  return query
    select coalesce(p.address, ''), coalesce(p.cover_url, ''), coalesce(p.phone, ''),
      coalesce(p.published, false), coalesce(p.revision, 0)
    from public.organizations o
    left join public.organization_discovery_profiles p on p.organization_id = o.id
    where o.id = p_organization_id;
end;
$$;

create function public.save_organization_discovery_profile(
  p_organization_id uuid, p_address text, p_cover_url text, p_phone text,
  p_published boolean, p_expected_revision integer
)
returns table (address text, cover_url text, phone text, published boolean, revision integer)
language plpgsql security definer set search_path = '' as $$
declare
  saved public.organization_discovery_profiles%rowtype;
begin
  if not public.is_org_admin(p_organization_id) then
    raise insufficient_privilege;
  end if;
  if p_address is null or p_cover_url is null or p_phone is null or p_published is null
    or p_expected_revision is null or p_expected_revision < 0 then
    raise invalid_parameter_value;
  end if;

  p_address := btrim(p_address, E' \t\r\n');
  p_cover_url := btrim(p_cover_url);
  p_phone := btrim(p_phone);
  if p_published and p_address = '' and p_cover_url = '' and p_phone = '' then
    raise invalid_parameter_value;
  end if;

  -- Lock the institution to serialize edits, including the first save.
  perform 1 from public.organizations o where o.id = p_organization_id for update;
  if not found then
    raise insufficient_privilege;
  end if;
  select p.* into saved from public.organization_discovery_profiles p
    where p.organization_id = p_organization_id;

  if saved.revision is not null and (saved.address, saved.cover_url, saved.phone, saved.published)
      is not distinct from (p_address, p_cover_url, p_phone, p_published) then
    return query select saved.address, saved.cover_url, saved.phone, saved.published, saved.revision;
    return;
  end if;
  if coalesce(saved.revision, 0) <> p_expected_revision then
    raise exception 'stale organization discovery profile' using errcode = '40001';
  end if;

  insert into public.organization_discovery_profiles as p
    (organization_id, address, cover_url, phone, published)
    values (p_organization_id, p_address, p_cover_url, p_phone, p_published)
    on conflict on constraint organization_discovery_profiles_pkey do update set
      address = excluded.address, cover_url = excluded.cover_url, phone = excluded.phone,
      published = excluded.published, revision = p.revision + 1
    returning p.* into saved;
  return query select saved.address, saved.cover_url, saved.phone, saved.published, saved.revision;
end;
$$;

revoke all on function public.get_organization_discovery_profile(uuid) from public, anon, authenticated;
revoke all on function public.get_organization_discovery_settings(uuid) from public, anon, authenticated;
revoke all on function public.save_organization_discovery_profile(uuid,text,text,text,boolean,integer)
  from public, anon, authenticated;
grant execute on function public.get_organization_discovery_profile(uuid) to authenticated;
grant execute on function public.get_organization_discovery_settings(uuid) to authenticated;
grant execute on function public.save_organization_discovery_profile(uuid,text,text,text,boolean,integer) to authenticated;
