create or replace function public.get_my_student_class_history(
  p_student_id text,
  p_organization_id uuid
)
returns table (class_id text, class_name text, unit text, status text)
language sql
stable
security definer
set search_path = ''
as $$
  with own_student as (
    select s.id, s.organization_id, s.classid, s.membership_status
    from public.students s
    where s.id = p_student_id
      and s.organization_id = p_organization_id
      and s.student_user_id = (select auth.uid())
      and (to_jsonb(s) ->> 'deleted_at') is null
  ), enrollments as (
    select e.class_id, e.status
    from own_student s
    join public.student_class_enrollments e
      on e.student_id = s.id and e.organization_id = s.organization_id
  ), assignments as (
    select e.class_id, e.status
    from enrollments e
    cross join own_student s
    where e.status = 'inactive' or s.membership_status is distinct from 'inactive'
    union all
    select s.classid, 'active'
    from own_student s
    where s.membership_status is distinct from 'inactive'
      and s.classid is not null
      and not exists (select 1 from enrollments e where e.class_id = s.classid)
  )
  select c.id, c.name, c.unit, a.status
  from assignments a
  join public.classes c on c.id = a.class_id and c.organization_id = p_organization_id
  order by a.status, c.name, c.id;
$$;

revoke all on function public.get_my_student_class_history(text, uuid) from public, anon;
grant execute on function public.get_my_student_class_history(text, uuid) to authenticated;
