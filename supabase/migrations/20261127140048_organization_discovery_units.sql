-- Publication is opt-in per unit and independent of the institution's general profile.
create table public.organization_discovery_units (
  organization_id uuid not null,
  unit_key text not null,
  primary key (organization_id, unit_key),
  foreign key (organization_id, unit_key)
    references public.organization_unit_directory(organization_id, name_key) on delete cascade
);

alter table public.organization_discovery_units enable row level security;
revoke all on table public.organization_discovery_units from public, anon, authenticated;

-- Reuse the same projection to determine eligibility and to return visitor data.
create view public.organization_discovery_unit_details with (security_invoker = true) as
select p.organization_id, p.unit_key,
  btrim(p.address, E' \t\r\n') as address,
  case when strpos(p.cover_url, chr(92)) = 0 then p.cover_url else '' end as cover_url,
  case when p.whatsapp <> '' then '+' || p.whatsapp else '' end as phone
from public.organization_unit_profiles p;

revoke all on table public.organization_discovery_unit_details from public, anon, authenticated;

create function public.list_organization_discovery_units(p_organization_id uuid)
returns table (unit_key text, name text, address text, cover_url text, phone text)
language sql stable security definer set search_path = '' as $$
  select d.name_key, d.name, p.address, p.cover_url, p.phone
  from public.organization_discovery_units published
  join public.organization_unit_directory d
    on (d.organization_id, d.name_key) = (published.organization_id, published.unit_key)
  join public.organization_discovery_unit_details p
    on (p.organization_id, p.unit_key) = (published.organization_id, published.unit_key)
  where published.organization_id = p_organization_id
    and (p.address <> '' or p.cover_url <> '' or p.phone <> '')
    and exists (
      select 1 from auth.users u
      where u.id = auth.uid() and not coalesce(u.is_anonymous, false) and u.deleted_at is null
    )
  order by d.name_key;
$$;

create function public.list_organization_discovery_unit_settings(p_organization_id uuid)
returns table (unit_key text, name text, published boolean, has_details boolean)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_org_admin(p_organization_id) or not exists (
    select 1 from auth.users u
    where u.id = auth.uid() and not coalesce(u.is_anonymous, false) and u.deleted_at is null
  ) then
    raise insufficient_privilege;
  end if;
  return query
    select d.name_key, d.name, s.unit_key is not null,
      coalesce(p.address <> '' or p.cover_url <> '' or p.phone <> '', false)
    from public.organization_unit_directory d
    left join public.organization_discovery_units s
      on (s.organization_id, s.unit_key) = (d.organization_id, d.name_key)
    left join public.organization_discovery_unit_details p
      on (p.organization_id, p.unit_key) = (d.organization_id, d.name_key)
    where d.organization_id = p_organization_id
    order by d.name_key;
end;
$$;

create function public.set_organization_discovery_unit_published(
  p_organization_id uuid, p_unit_key text, p_published boolean
)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_org_admin(p_organization_id) or not exists (
    select 1 from auth.users u
    where u.id = auth.uid() and not coalesce(u.is_anonymous, false) and u.deleted_at is null
  ) then
    raise insufficient_privilege;
  end if;
  if p_unit_key is null or char_length(p_unit_key) not between 1 and 120 or p_published is null then
    raise invalid_parameter_value;
  end if;

  -- Serialize publication with profile edits on the same unit.
  perform 1 from public.organization_unit_directory d
    where d.organization_id = p_organization_id and d.name_key = p_unit_key for update;
  if not found then
    raise invalid_parameter_value;
  end if;

  if p_published then
    if not exists (
      select 1 from public.organization_discovery_unit_details p
      where p.organization_id = p_organization_id and p.unit_key = p_unit_key
        and (p.address <> '' or p.cover_url <> '' or p.phone <> '')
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

revoke all on function public.list_organization_discovery_units(uuid) from public, anon, authenticated;
revoke all on function public.list_organization_discovery_unit_settings(uuid) from public, anon, authenticated;
revoke all on function public.set_organization_discovery_unit_published(uuid,text,boolean) from public, anon, authenticated;
grant execute on function public.list_organization_discovery_units(uuid) to authenticated;
grant execute on function public.list_organization_discovery_unit_settings(uuid) to authenticated;
grant execute on function public.set_organization_discovery_unit_published(uuid,text,boolean) to authenticated;
