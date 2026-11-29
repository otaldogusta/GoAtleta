create schema if not exists private;

create table private.student_primary_guardian_cpf (
  student_id text primary key references public.students(id) on delete cascade,
  guardian_name text not null,
  cpf_encrypted bytea not null
);

alter table private.student_primary_guardian_cpf enable row level security;
revoke all on private.student_primary_guardian_cpf from public, anon, authenticated;

create function public.reveal_primary_guardian_cpf(p_student_id text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  org_id uuid;
  encrypted_value bytea;
  secret text;
begin
  select s.organization_id, g.cpf_encrypted into org_id, encrypted_value
  from public.students s
  left join private.student_primary_guardian_cpf g on g.student_id = s.id
    and lower(btrim(g.guardian_name)) = lower(btrim(s.guardian_name))
  where s.id = p_student_id;

  if auth.uid() is null or org_id is null or not public.is_org_admin(org_id) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if encrypted_value is null then
    raise exception 'CPF_NOT_AVAILABLE' using errcode = '22023';
  end if;
  secret := nullif(public.get_student_cpf_enc_secret(), '');
  if secret is null then
    raise exception 'MISSING_CPF_ENC_SECRET' using errcode = '22000';
  end if;

  insert into public.sensitive_data_access_logs
    (actor_user_id, organization_id, resource_type, resource_id, field_name, reason)
  values (auth.uid(), org_id, 'student', p_student_id, 'guardian_cpf', 'consulta_responsavel_principal');

  return extensions.pgp_sym_decrypt(encrypted_value, secret);
end;
$$;

revoke all on function public.reveal_primary_guardian_cpf(text) from public, anon;
grant execute on function public.reveal_primary_guardian_cpf(text) to authenticated;
