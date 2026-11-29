-- The operational unit name stays in the directory. Only the Google place ID is persisted.
create table public.organization_unit_places (
  organization_id uuid not null,
  unit_key text not null,
  place_id text not null check (place_id <> '' and place_id !~ '[[:space:][:cntrl:]]'),
  primary key (organization_id, unit_key),
  foreign key (organization_id, unit_key)
    references public.organization_unit_directory(organization_id, name_key) on delete cascade
);
alter table public.organization_unit_places enable row level security;
revoke all on public.organization_unit_places from public, anon, authenticated;
grant select on public.organization_unit_places to authenticated;
create policy organization_unit_places_read_admin on public.organization_unit_places
  for select to authenticated using (public.is_org_admin(organization_id));

create function public.save_organization_unit_place(
  p_organization_id uuid, p_unit_name text, p_place_id text, p_expected_place_id text
) returns table (organization_id uuid, unit_name text, place_id text)
language plpgsql security definer set search_path = '' as $$
declare
  selected_unit public.organization_unit_directory%rowtype;
  previous_id text;
begin
  if not public.is_org_admin(p_organization_id) then
    raise insufficient_privilege;
  end if;
  if p_place_id is null or p_place_id = '' or p_place_id ~ '[[:space:][:cntrl:]]' then
    raise invalid_parameter_value;
  end if;
  -- The insert also registers legacy units taken from the organization's classes.
  -- On conflict the saved spelling wins and its row lock serializes concurrent selections.
  insert into public.organization_unit_directory as d (organization_id, name)
    values (p_organization_id, btrim(p_unit_name))
    on conflict on constraint organization_unit_directory_pkey do update set name = d.name
    returning d.* into selected_unit;

  select p.place_id into previous_id from public.organization_unit_places p
    where p.organization_id = p_organization_id and p.unit_key = selected_unit.name_key;
  if previous_id is distinct from p_place_id then
    if previous_id is distinct from p_expected_place_id then
      raise exception 'stale organization unit place' using errcode = '40001';
    end if;
    insert into public.organization_unit_places (organization_id, unit_key, place_id)
      values (p_organization_id, selected_unit.name_key, p_place_id)
      on conflict on constraint organization_unit_places_pkey do update set place_id = excluded.place_id;
  end if;
  return query select p_organization_id, selected_unit.name, p_place_id;
end;
$$;
revoke all on function public.save_organization_unit_place(uuid,text,text,text) from public, anon, authenticated;
grant execute on function public.save_organization_unit_place(uuid,text,text,text) to authenticated;
