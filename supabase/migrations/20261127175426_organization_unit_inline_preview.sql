-- A public unit label does not change the directory key used by classes and places.
create function private.organization_unit_cover_path_org(p_path text)
returns uuid language sql immutable set search_path = '' as $$
  select case when p_path ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/unit-cover/[A-Za-z0-9_-]{1,100}[.]jpg$'
    then split_part(p_path, '/', 1)::uuid end;
$$;

alter table public.organization_unit_profiles
  add column display_name text not null default ''
    check (display_name = btrim(display_name) and char_length(display_name) <= 120),
  add column cover_path text
    check (cover_path is null or private.organization_unit_cover_path_org(cover_path) is not distinct from organization_id);

-- Reuse the public projection for publication eligibility and visitor rendering.
create or replace view public.organization_discovery_unit_details with (security_invoker = true) as
select p.organization_id, p.unit_key,
  btrim(p.address, E' \t\r\n') as address,
  case when strpos(p.cover_url, chr(92)) = 0 then p.cover_url else '' end as cover_url,
  case when p.whatsapp <> '' then '+' || p.whatsapp else '' end as phone,
  p.display_name, p.cover_path,
  (btrim(p.address, E' \t\r\n') <> '' or
    (p.cover_url <> '' and strpos(p.cover_url, chr(92)) = 0) or
    p.whatsapp <> '' or p.cover_path is not null) as has_details
from public.organization_unit_profiles p;

revoke all on table public.organization_discovery_unit_details from public, anon, authenticated;

create function private.can_upload_organization_unit_cover(p_path text)
returns boolean language sql stable security definer set search_path = '' as $$
  select private.organization_branding_actor()
    and coalesce(public.is_org_admin(private.organization_unit_cover_path_org(p_path)), false);
$$;

create function private.can_read_organization_unit_cover(p_path text)
returns boolean language sql stable security definer set search_path = '' as $$
  select private.organization_branding_actor() and (
    coalesce(public.is_org_admin(private.organization_unit_cover_path_org(p_path)), false)
    or exists (
      select 1 from public.organization_unit_profiles p
      join public.organization_discovery_units d using (organization_id, unit_key)
      where p.organization_id = private.organization_unit_cover_path_org(p_path)
        and p.cover_path = p_path
    )
  );
$$;

revoke all on function private.organization_unit_cover_path_org(text) from public, anon, authenticated;
revoke all on function private.can_upload_organization_unit_cover(text) from public, anon, authenticated;
revoke all on function private.can_read_organization_unit_cover(text) from public, anon, authenticated;
grant execute on function private.can_upload_organization_unit_cover(text) to authenticated;
grant execute on function private.can_read_organization_unit_cover(text) to authenticated;

create policy organization_unit_cover_insert on storage.objects
for insert to authenticated with check (
  bucket_id = 'organization-branding' and private.can_upload_organization_unit_cover(name)
);

create policy organization_unit_cover_read on storage.objects
for select to authenticated using (
  bucket_id = 'organization-branding' and private.can_read_organization_unit_cover(name)
);

create function public.list_organization_discovery_units_with_cover(p_organization_id uuid)
returns table (unit_key text, name text, address text, cover_url text, phone text, cover_path text)
language sql stable security definer set search_path = '' as $$
  select d.name_key, coalesce(nullif(p.display_name, ''), d.name), p.address, p.cover_url, p.phone, p.cover_path
  from public.organization_discovery_units published
  join public.organization_unit_directory d
    on (d.organization_id, d.name_key) = (published.organization_id, published.unit_key)
  join public.organization_discovery_unit_details p
    on (p.organization_id, p.unit_key) = (published.organization_id, published.unit_key)
  where published.organization_id = p_organization_id and p.has_details
    and private.organization_branding_actor()
  order by d.name_key;
$$;

create or replace function public.list_organization_discovery_units(p_organization_id uuid)
returns table (unit_key text, name text, address text, cover_url text, phone text)
language sql stable security definer set search_path = '' as $$
  select d.unit_key, d.name, d.address, d.cover_url, d.phone
  from public.list_organization_discovery_units_with_cover(p_organization_id) d
  order by d.unit_key;
$$;

create or replace function public.list_organization_discovery_unit_settings(p_organization_id uuid)
returns table (unit_key text, name text, published boolean, has_details boolean)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.organization_branding_actor() or not coalesce(public.is_org_admin(p_organization_id), false) then
    raise insufficient_privilege;
  end if;
  return query
    select d.name_key, d.name, s.unit_key is not null, coalesce(p.has_details, false)
    from public.organization_unit_directory d
    left join public.organization_discovery_units s
      on (s.organization_id, s.unit_key) = (d.organization_id, d.name_key)
    left join public.organization_discovery_unit_details p
      on (p.organization_id, p.unit_key) = (d.organization_id, d.name_key)
    where d.organization_id = p_organization_id
    order by d.name_key;
end;
$$;

create or replace function public.set_organization_discovery_unit_published(
  p_organization_id uuid, p_unit_key text, p_published boolean
) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.organization_branding_actor() or not coalesce(public.is_org_admin(p_organization_id), false) then
    raise insufficient_privilege;
  end if;
  if p_unit_key is null or char_length(p_unit_key) not between 1 and 120 or p_published is null then
    raise invalid_parameter_value;
  end if;

  perform 1 from public.organization_unit_directory d
    where d.organization_id = p_organization_id and d.name_key = p_unit_key for update;
  if not found then
    raise invalid_parameter_value;
  end if;

  if p_published then
    if not exists (
      select 1 from public.organization_discovery_unit_details p
      where p.organization_id = p_organization_id and p.unit_key = p_unit_key and p.has_details
    ) then
      raise invalid_parameter_value;
    end if;
    insert into public.organization_discovery_units (organization_id, unit_key)
      values (p_organization_id, p_unit_key)
      on conflict on constraint organization_discovery_units_pkey do nothing;
  else
    delete from public.organization_discovery_units s
      where s.organization_id = p_organization_id and s.unit_key = p_unit_key;
  end if;
end;
$$;

create function public.save_organization_unit_profile_with_preview(
  p_organization_id uuid, p_unit_name text, p_description text, p_address text,
  p_surface text, p_amenities text[], p_whatsapp text, p_instagram text, p_cover_url text,
  p_expected_revision integer, p_display_name text, p_cover_path text,
  p_expected_organization_name text default null, p_organization_name text default null
) returns setof public.organization_unit_profiles
language plpgsql security definer set search_path = '' as $$
declare
  selected_unit public.organization_unit_directory%rowtype;
  previous_profile public.organization_unit_profiles%rowtype;
  saved public.organization_unit_profiles%rowtype;
  previous_name text;
begin
  if not private.organization_branding_actor() or not coalesce(public.is_org_admin(p_organization_id), false) then
    raise insufficient_privilege;
  end if;
  p_display_name := btrim(p_display_name);
  if p_display_name is null or char_length(p_display_name) > 120
    or ((p_expected_organization_name is null) <> (p_organization_name is null)) then
    raise invalid_parameter_value;
  end if;

  if p_organization_name is not null then
    p_organization_name := btrim(p_organization_name);
    if char_length(p_organization_name) not between 1 and 200 then
      raise invalid_parameter_value;
    end if;
    -- Serialize official name edits while permitting the directory foreign key lock.
    select o.name into strict previous_name from public.organizations o
      where o.id = p_organization_id for no key update;
    if previous_name is distinct from p_expected_organization_name
      and previous_name is distinct from p_organization_name then
      raise exception 'stale organization name' using errcode = '40001';
    end if;
  end if;

  insert into public.organization_unit_directory as d (organization_id, name)
    values (p_organization_id, btrim(p_unit_name))
    on conflict on constraint organization_unit_directory_pkey do update set name = d.name
    returning d.* into selected_unit;

  select p.* into previous_profile from public.organization_unit_profiles p
    where (p.organization_id, p.unit_key) = (p_organization_id, selected_unit.name_key);

  if not coalesce(public.is_org_admin(p_organization_id), false) then
    raise insufficient_privilege;
  end if;
  if previous_profile.revision is distinct from p_expected_revision and
    (previous_profile.description, previous_profile.address, previous_profile.surface, previous_profile.amenities,
      previous_profile.whatsapp, previous_profile.instagram, previous_profile.cover_url, previous_profile.display_name,
      previous_profile.cover_path) is distinct from
    (p_description, p_address, p_surface, p_amenities, p_whatsapp, p_instagram, p_cover_url, p_display_name, p_cover_path) then
    raise exception 'stale organization unit profile' using errcode = '40001';
  end if;

  if p_cover_path is not null and (
    private.organization_unit_cover_path_org(p_cover_path) is distinct from p_organization_id or not exists (
      select 1 from storage.objects o
      where o.bucket_id = 'organization-branding' and o.name = p_cover_path and o.metadata->>'mimetype' = 'image/jpeg'
        and case when o.metadata->>'size' ~ '^[0-9]{1,7}$'
          then (o.metadata->>'size')::integer between 1 and 2097152 else false end
    )
  ) then
    raise invalid_parameter_value;
  end if;

  -- Keep validation and compatibility of existing fields in the original save.
  select p.* into strict saved from public.save_organization_unit_profile(
    p_organization_id, p_unit_name, p_description, p_address, p_surface, p_amenities,
    p_whatsapp, p_instagram, p_cover_url, p_expected_revision
  ) p;
  if (saved.display_name, saved.cover_path) is distinct from (p_display_name, p_cover_path) then
    update public.organization_unit_profiles p
      set display_name = p_display_name, cover_path = p_cover_path,
        revision = case when saved.revision = previous_profile.revision then saved.revision + 1 else saved.revision end
      where (p.organization_id, p.unit_key) = (p_organization_id, selected_unit.name_key)
      returning p.* into saved;
  end if;

  if p_organization_name is not null and previous_name is distinct from p_organization_name then
    update public.organizations set name = p_organization_name where id = p_organization_id;
  end if;
  return next saved;
end;
$$;

revoke all on function public.list_organization_discovery_units_with_cover(uuid) from public, anon, authenticated;
grant execute on function public.list_organization_discovery_units_with_cover(uuid) to authenticated;
revoke all on function public.save_organization_unit_profile_with_preview(uuid,text,text,text,text,text[],text,text,text,integer,text,text,text,text)
  from public, anon, authenticated;
grant execute on function public.save_organization_unit_profile_with_preview(uuid,text,text,text,text,text[],text,text,text,integer,text,text,text,text)
  to authenticated;
