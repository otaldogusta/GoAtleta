-- Institution details remain separate from the member-visible organization listing.
create table public.organization_profile_details (
  organization_id uuid primary key references public.organizations(id) on delete cascade,
  cnpj text not null default '' check (cnpj = '' or cnpj ~ '^[A-Z0-9]{12}[0-9]{2}$'),
  address text not null default '' check (length(address) <= 500)
);
alter table public.organization_profile_details enable row level security;
revoke all on public.organization_profile_details from public, anon, authenticated;

create table public.organization_unit_directory (
  organization_id uuid not null references public.organizations(id) on delete cascade,
  name text not null check (name = btrim(name) and length(name) between 1 and 120),
  name_key text generated always as (lower(translate(regexp_replace(name, '[[:space:]]+', ' ', 'g'),
    'ÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇÑáàâãäéèêëíìîïóòôõöúùûüçñ','AAAAAEEEEIIIIOOOOOUUUUCNaaaaaeeeeiiiiooooouuuucn'))) stored,
  check (name_key <> 'sem unidade'),
  primary key (organization_id, name_key)
);
alter table public.organization_unit_directory enable row level security;
revoke all on public.organization_unit_directory from public, anon, authenticated;
grant select, insert on public.organization_unit_directory to authenticated;
create policy org_unit_directory_read on public.organization_unit_directory
  for select to authenticated using (public.is_org_member(organization_id));
create policy org_unit_directory_add on public.organization_unit_directory
  for insert to authenticated with check (public.is_org_admin(organization_id));

create function public.get_organization_profile(p_organization_id uuid)
returns table(organization_id uuid, name text, cnpj text, address text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_org_admin(p_organization_id) then
    raise insufficient_privilege;
  end if;
  return query
    select o.id, o.name, coalesce(p.cnpj, ''), coalesce(p.address, '')
      from public.organizations o
      left join public.organization_profile_details p on p.organization_id = o.id
      where o.id = p_organization_id;
end;
$$;

create function public.save_organization_profile(p_organization_id uuid, p_name text, p_cnpj text,
  p_address text, p_expected_name text, p_expected_cnpj text, p_expected_address text)
returns table(organization_id uuid, name text, cnpj text, address text)
language plpgsql security definer set search_path = '' as $$
declare
  previous_name text;
  previous_cnpj text;
  previous_address text;
  checksum int;
  weight int;
  digit int;
begin
  if not public.is_org_admin(p_organization_id) then
    raise insufficient_privilege;
  end if;
  p_name := btrim(p_name);
  p_address := btrim(p_address);
  if p_name is null or length(p_name) not between 1 and 200 or
     p_address is null or length(p_address) > 500 or p_cnpj is null then
    raise invalid_parameter_value;
  end if;
  if p_cnpj <> '' then
    if p_cnpj !~ '^[A-Z0-9]{12}[0-9]{2}$' or p_cnpj = repeat(left(p_cnpj,1),14) then
      raise invalid_parameter_value;
    end if;
    for digit in 13..14 loop
      checksum := 0;
      for i in 1..digit-1 loop
        weight := 2 + mod(digit-1-i, 8);
        checksum := checksum + (ascii(substr(p_cnpj,i,1))-48) * weight;
      end loop;
      if mod(mod(11-mod(checksum,11),11),10) <> substr(p_cnpj,digit,1)::int then
        raise invalid_parameter_value;
      end if;
    end loop;
  end if;
  select o.name into strict previous_name from public.organizations o where o.id = p_organization_id for update;
  select p.cnpj, p.address into previous_cnpj, previous_address from public.organization_profile_details p
    where p.organization_id = p_organization_id;
  if previous_name is distinct from p_expected_name
     or coalesce(previous_cnpj,'') is distinct from p_expected_cnpj
     or coalesce(previous_address,'') is distinct from p_expected_address then
    raise exception 'stale organization profile' using errcode = '40001';
  end if;
  if previous_name <> p_name then
    update public.organizations set name = p_name where id = p_organization_id;
  end if;
  insert into public.organization_profile_details (organization_id,cnpj,address)
    values(p_organization_id,p_cnpj,p_address)
    on conflict on constraint organization_profile_details_pkey do update
      set cnpj = excluded.cnpj, address = excluded.address;
  return query select p_organization_id, p_name, p_cnpj, p_address;
end;
$$;

revoke all on function public.get_organization_profile(uuid) from public, anon, authenticated;
revoke all on function public.save_organization_profile(uuid,text,text,text,text,text,text) from public, anon, authenticated;
grant execute on function public.get_organization_profile(uuid) to authenticated;
grant execute on function public.save_organization_profile(uuid,text,text,text,text,text,text) to authenticated;
