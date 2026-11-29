alter table public.students add column guardian_cpf_last4 text
  constraint students_guardian_cpf_last4_format check (guardian_cpf_last4 ~ '^[0-9]{4}$');

create function public.clear_student_guardian_cpf_last4()
returns trigger language plpgsql set search_path = '' as $$
begin
  if lower(btrim(new.guardian_name)) is distinct from lower(btrim(old.guardian_name)) then
    new.guardian_cpf_last4 := null;
  end if;
  return new;
end;
$$;

create trigger clear_student_guardian_cpf_last4_on_name_change
before update of guardian_name on public.students
for each row execute function public.clear_student_guardian_cpf_last4();
