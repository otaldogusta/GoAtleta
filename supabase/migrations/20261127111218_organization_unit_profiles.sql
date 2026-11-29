-- Editable venue details belong to the unit directory entry, independently of its map reference.
create table public.organization_unit_profiles (
  organization_id uuid not null,
  unit_key text not null,
  description text not null default '' check (char_length(description) <= 2000),
  address text not null default '' check (char_length(address) <= 500),
  surface text not null default '' check (char_length(surface) <= 80),
  amenities text[] not null default '{}' check (coalesce(array_ndims(amenities), 1) = 1 and cardinality(amenities) <= 12),
  whatsapp text not null default '' check (whatsapp = '' or whatsapp ~ '^[1-9][0-9]{9,14}$'),
  instagram text not null default '' check (instagram = '' or instagram ~ '^[a-zA-Z0-9_][a-zA-Z0-9_.]{0,29}$'),
  cover_url text not null default '' check (
    char_length(cover_url) <= 2048 and
    (cover_url = '' or (cover_url ~ '^https://[a-zA-Z0-9.-]+\.[a-zA-Z][a-zA-Z0-9-]*(/|[?#]|$)'
      and cover_url !~ '[[:space:][:cntrl:]]'))
  ),
  revision integer not null default 1 check (revision > 0),
  primary key (organization_id, unit_key),
  foreign key (organization_id, unit_key)
    references public.organization_unit_directory(organization_id, name_key) on delete cascade
);

alter table public.organization_unit_profiles enable row level security;
revoke all on public.organization_unit_profiles from public, anon, authenticated;
grant select on public.organization_unit_profiles to authenticated;
create policy organization_unit_profiles_read_admin on public.organization_unit_profiles
  for select to authenticated using (public.is_org_admin(organization_id));

create function public.save_organization_unit_profile(
  p_organization_id uuid, p_unit_name text, p_description text, p_address text,
  p_surface text, p_amenities text[], p_whatsapp text, p_instagram text, p_cover_url text,
  p_expected_revision integer
) returns setof public.organization_unit_profiles
language plpgsql security definer set search_path = '' as $$
declare
  selected_unit public.organization_unit_directory%rowtype;
  saved public.organization_unit_profiles%rowtype;
begin
  if not public.is_org_admin(p_organization_id) then
    raise insufficient_privilege;
  end if;
  if p_amenities is null or coalesce(array_ndims(p_amenities), 1) <> 1 or cardinality(p_amenities) > 12 or exists (
    select 1 from pg_catalog.unnest(p_amenities) as items(amenity)
    where amenity is null or char_length(amenity) > 60 or amenity !~ '[^[:space:]]'
  ) then
    raise invalid_parameter_value;
  end if;

  -- The directory's row lock serializes edits and first saves, also for units inherited from classes.
  insert into public.organization_unit_directory as d (organization_id, name)
    values (p_organization_id, btrim(p_unit_name))
    on conflict on constraint organization_unit_directory_pkey do update set name = d.name
    returning d.* into selected_unit;

  select p.* into saved from public.organization_unit_profiles p
    where p.organization_id = p_organization_id and p.unit_key = selected_unit.name_key;
  if saved.revision is not null and
    (saved.description, saved.address, saved.surface, saved.amenities, saved.whatsapp, saved.instagram, saved.cover_url)
      is not distinct from (p_description, p_address, p_surface, p_amenities, p_whatsapp, p_instagram, p_cover_url) then
    return next saved;
    return;
  end if;
  if saved.revision is distinct from p_expected_revision then
    raise exception 'stale organization unit profile' using errcode = '40001';
  end if;

  insert into public.organization_unit_profiles as p
    (organization_id, unit_key, description, address, surface, amenities, whatsapp, instagram, cover_url)
    values (p_organization_id, selected_unit.name_key, p_description, p_address, p_surface,
      p_amenities, p_whatsapp, p_instagram, p_cover_url)
    on conflict on constraint organization_unit_profiles_pkey do update set
      description = excluded.description, address = excluded.address, surface = excluded.surface,
      amenities = excluded.amenities, whatsapp = excluded.whatsapp, instagram = excluded.instagram,
      cover_url = excluded.cover_url, revision = p.revision + 1
    returning p.* into saved;
  return next saved;
end;
$$;

revoke all on function public.save_organization_unit_profile(uuid,text,text,text,text,text[],text,text,text,integer)
  from public, anon, authenticated;
grant execute on function public.save_organization_unit_profile(uuid,text,text,text,text,text[],text,text,text,integer)
  to authenticated;
