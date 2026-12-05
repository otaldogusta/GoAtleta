create or replace function private.save_my_student_personal_profile(
  p_student_id text,
  p_cpf_input text,
  p_gender_identity text
)
returns table (cpf_masked text, gender_identity text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor_id uuid := (select auth.uid());
  expected_digit integer;
begin
  if actor_id is null then
    raise exception 'AUTH_REQUIRED' using errcode = '42501';
  end if;

  if p_cpf_input is not null and p_cpf_input <> '' then
    if p_cpf_input !~ '^[0-9]{11}$' or p_cpf_input = repeat(left(p_cpf_input, 1), 11) then
      raise exception 'INVALID_CPF_FORMAT' using errcode = '22023';
    end if;

    for check_position in 10..11 loop
      select ((sum(substr(p_cpf_input, digit_index, 1)::integer * (check_position + 1 - digit_index)) * 10) % 11) % 10
        into expected_digit
        from generate_series(1, check_position - 1) as digits(digit_index);
      if expected_digit <> substr(p_cpf_input, check_position, 1)::integer then
        raise exception 'INVALID_CPF_FORMAT' using errcode = '22023';
      end if;
    end loop;
  end if;

  if char_length(btrim(p_gender_identity)) > 100 then
    raise exception 'INVALID_GENDER_IDENTITY' using errcode = '22023';
  end if;

  -- The documents trigger owns CPF masking, encryption, and fingerprints.
  return query
  update public.students as student
  set cpf_input = p_cpf_input,
      gender_identity = case
        when p_gender_identity is null then student.gender_identity
        else nullif(btrim(p_gender_identity), '')
      end
  where student.id = p_student_id
    and student.student_user_id = actor_id
    and student.organization_id is not null
  returning student.cpf_masked, student.gender_identity;

  if not found then
    raise exception 'STUDENT_PROFILE_ACCESS_DENIED' using errcode = '42501';
  end if;
exception
  when unique_violation or exclusion_violation then
    raise exception 'STUDENT_CPF_CONFLICT' using errcode = sqlstate;
end;
$$;

revoke all on function private.save_my_student_personal_profile(text, text, text) from public, anon, authenticated;
grant execute on function private.save_my_student_personal_profile(text, text, text) to authenticated;

create or replace function public.save_my_student_personal_profile(
  p_student_id text,
  p_cpf_input text,
  p_gender_identity text
)
returns table (cpf_masked text, gender_identity text)
language sql
security invoker
set search_path = ''
as $$
  select saved.cpf_masked, saved.gender_identity
  from private.save_my_student_personal_profile(p_student_id, p_cpf_input, p_gender_identity) as saved;
$$;

revoke all on function public.save_my_student_personal_profile(text, text, text) from public, anon, authenticated;
grant execute on function public.save_my_student_personal_profile(text, text, text) to authenticated;
