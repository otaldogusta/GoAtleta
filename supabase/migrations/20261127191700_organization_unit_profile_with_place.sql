create function public.save_organization_unit_profile_with_place(
  p_organization_id uuid, p_unit_name text, p_description text, p_address text,
  p_surface text, p_amenities text[], p_whatsapp text, p_instagram text, p_cover_url text,
  p_expected_revision integer, p_display_name text, p_cover_path text,
  p_place_id text, p_expected_place_id text,
  p_expected_organization_name text default null, p_organization_name text default null
) returns setof public.organization_unit_profiles
language plpgsql security invoker set search_path = '' as $$
declare
  saved public.organization_unit_profiles%rowtype;
begin
  -- Keep the profile writer's lock order. The place writer reuses the unit lock
  -- and any failure there rolls back the profile and organization name.
  select profile.* into strict saved
    from public.save_organization_unit_profile_with_preview(
      p_organization_id, p_unit_name, p_description, p_address, p_surface, p_amenities,
      p_whatsapp, p_instagram, p_cover_url, p_expected_revision, p_display_name, p_cover_path,
      p_expected_organization_name, p_organization_name
    ) profile;
  perform 1 from public.save_organization_unit_place(
    p_organization_id, p_unit_name, p_place_id, p_expected_place_id
  );
  return next saved;
end;
$$;

revoke all on function public.save_organization_unit_profile_with_place(
  uuid,text,text,text,text,text[],text,text,text,integer,text,text,text,text,text,text
) from public, anon, authenticated;
grant execute on function public.save_organization_unit_profile_with_place(
  uuid,text,text,text,text,text[],text,text,text,integer,text,text,text,text,text,text
) to authenticated;
