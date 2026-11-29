-- Keep one outstanding invitation from a guardian per athlete and institution.
lock table public.student_relationship_invites in share row exclusive mode;

-- Prefer a usable link when consolidating older invitations.
with ranked as (
  select i.id, row_number() over (
    partition by i.organization_id, i.student_id
    order by (
      i.expires_at > now() and exists (
        select 1 from public.student_relationships g
        where g.id = i.guardian_issuer_relationship_id
          and g.organization_id = i.organization_id and g.student_id = i.student_id
          and g.user_id = i.created_by and g.relationship_kind = 'guardian' and g.status = 'active'
      )
    ) desc, i.created_at desc, i.id desc
  ) as position
  from public.student_relationship_invites i
  where i.relationship_kind = 'athlete' and i.guardian_issuer_relationship_id is not null
    and i.used_at is null and i.revoked_at is null
)
update public.student_relationship_invites i
set revoked_at = now(), revocation_reason = 'superseded'
from ranked r
where r.id = i.id and r.position > 1 and i.used_at is null and i.revoked_at is null;

create unique index student_relationship_invites_pending_guardian_athlete_unique
  on public.student_relationship_invites (organization_id, student_id)
  where relationship_kind = 'athlete' and guardian_issuer_relationship_id is not null
    and used_at is null and revoked_at is null;

create or replace function public.create_guardian_athlete_invite(
  p_org_id uuid, p_student_id text, p_token_hash text, p_invited_email text
)
returns table(invite_id uuid, expires_at timestamptz)
language plpgsql security definer set search_path = '' as $$
declare
  g public.student_relationships%rowtype;
  s public.students%rowtype;
  v_email text := lower(trim(p_invited_email));
begin
  if auth.uid() is null then raise exception 'AUTHENTICATION_REQUIRED'; end if;
  if p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$' then raise exception 'INVITE_TOKEN_HASH_INVALID'; end if;
  if v_email is null or v_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then raise exception 'INVITE_EMAIL_REQUIRED'; end if;

  select * into s from public.students
    where id = p_student_id and organization_id = p_org_id for update;
  if not found or s.membership_status <> 'active' or s.student_access_revoked_at is not null then
    raise exception 'STUDENT_NOT_FOUND';
  end if;
  select * into g from public.student_relationships
    where organization_id = p_org_id and student_id = p_student_id
      and user_id = auth.uid() and relationship_kind = 'guardian' and status = 'active'
      and created_by is not null for update;
  if not found then raise exception 'NOT_AUTHORIZED'; end if;
  if s.student_user_id is not null or exists (
    select 1 from public.student_relationships
    where organization_id = p_org_id and student_id = p_student_id
      and relationship_kind = 'athlete' and status = 'active'
  ) then raise exception 'ATHLETE_ALREADY_LINKED'; end if;
  if exists (select 1 from auth.users where id = auth.uid() and lower(email) = v_email) then
    raise exception 'INVITE_EMAIL_MISMATCH';
  end if;

  -- Keep the existing same-recipient replacement rule for the shared recipient index.
  update public.student_relationship_invites
    set revoked_at = now(), revoked_by = auth.uid(), revocation_reason = 'superseded'
    where organization_id = p_org_id and student_id = p_student_id
      and relationship_kind = 'athlete' and used_at is null and revoked_at is null
      and (guardian_issuer_relationship_id is not null or invited_email = v_email);

  return query insert into public.student_relationship_invites
    (organization_id, student_id, token_hash, invited_email, invited_via, relationship_kind, created_by,
      guardian_issuer_relationship_id, can_view_profile, can_view_schedule, can_view_attendance, can_view_progress)
    values (p_org_id, p_student_id, p_token_hash, v_email, 'link', 'athlete', auth.uid(), g.id, true, true, true, true)
    returning student_relationship_invites.id, student_relationship_invites.expires_at;
end;
$$;

revoke all on function public.create_guardian_athlete_invite(uuid, text, text, text) from public, anon;
grant execute on function public.create_guardian_athlete_invite(uuid, text, text, text) to authenticated;
