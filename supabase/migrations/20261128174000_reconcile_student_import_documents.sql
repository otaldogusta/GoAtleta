-- Update-only document reconciliation. A preview retains row decisions and field
-- names, never the input documents. The apply request must resubmit the source.
create or replace function public.student_import_identity_text(value text)
returns text language sql immutable strict parallel safe set search_path = ''
as $$
  select trim(regexp_replace(translate(lower(value),
    'áàâãäéèêëíìîïóòôõöúùûüçñý', 'aaaaaeeeeiiiiooooouuuucny'), '[[:space:]]+', ' ', 'g'))
$$;
revoke all on function public.student_import_identity_text(text) from public, anon, authenticated;
grant execute on function public.student_import_identity_text(text) to service_role;

create or replace function public.reconcile_student_import_documents(
  p_org uuid, p_actor uuid, p_rows jsonb, p_source text, p_run uuid default null
) returns jsonb language plpgsql security invoker
set search_path = pg_catalog, extensions, public
as $$
declare
  rid uuid := coalesce(p_run, gen_random_uuid());
  previous public.student_import_runs%rowtype;
  source_key text;
  fingerprint_key text;
  plan jsonb;
  totals jsonb;
  row_plan jsonb;
  incoming jsonb;
  updated_count integer;
begin
  if p_org is null or p_actor is null or p_rows is null or jsonb_typeof(p_rows) <> 'array'
     or jsonb_array_length(p_rows) not between 1 and 500 or p_source is null or p_source !~ '^[a-f0-9]{64}$' then
    raise exception 'INVALID_DOCUMENT_BATCH';
  end if;
  perform 1 from public.organization_members where organization_id=p_org and user_id=p_actor and role_level>=50 for share;
  if not found then raise exception 'DOCUMENT_IMPORT_FORBIDDEN'; end if;
  source_key := encode(digest('documents-v1/' || rid::text || '/' || p_source,'sha256'),'hex');
  if p_run is not null then
    select * into previous from public.student_import_runs
    where id=p_run and organization_id=p_org and created_by=p_actor and source_sha256=source_key
      and summary->>'documentsOnly'='true' for update;
    if not found then raise exception 'DOCUMENT_PREVIEW_REQUIRED'; end if;
    if previous.status='applied' then
      return jsonb_build_object('documentsOnly',true,'mode','apply','status','applied','runId',rid,
        'summary',previous.summary,'sourceSha256',source_key,'rows','[]'::jsonb,'idempotent',true);
    end if;
    if previous.status<>'preview' or previous.mode<>'preview' then raise exception 'DOCUMENT_PREVIEW_REQUIRED'; end if;
    -- Prevent a new homonym, document reassignment, or concurrent profile edit
    -- between re-planning and updating. Ordinary readers remain unblocked.
    lock table public.students in share row exclusive mode;
  end if;
  fingerprint_key := nullif(public.get_student_cpf_hmac_secret(),'');
  if fingerprint_key is null and exists(select 1 from jsonb_array_elements(p_rows) x
       where x->>'cpf' is not null or x->>'guardian_cpf' is not null)
    then raise exception 'DOCUMENT_IMPORT_UNAVAILABLE'; end if;

  with source_rows as (
    select r.*, public.student_import_identity_text(r.name) as nn, public.student_import_identity_text(r.guardian_name) as gn,
      encode(hmac(r.cpf,fingerprint_key,'sha256'),'hex') as ch,
      encode(hmac(r.guardian_cpf,fingerprint_key,'sha256'),'hex') as gh
    from jsonb_to_recordset(p_rows) as r(n int,name text,birth date,guardian_name text,
      ra text,external_id text,cpf text,rg text,guardian_cpf text,guardian_hmac text,athlete_as_guardian_hmac text,flag text)
  ), roster as materialized (
    -- Some supported schemas predate the optional soft-delete column.
    select s.id,to_jsonb(s)->>'deleted_at' as deleted_at,s.ra,s.external_id,s.birthdate,
      nullif(regexp_replace(upper(s.rg),'[^A-Z0-9]','','g'),'') as raw_rg,
      nullif(regexp_replace(upper(s.rg_normalized),'[^A-Z0-9]','','g'),'') as indexed_rg,
      s.cpf_hmac,s.guardian_cpf_hmac,
      public.student_import_identity_text(s.name) as nn, public.student_import_identity_text(s.guardian_name) as gn
    from public.students s where s.organization_id=p_org
  ), candidates as (
    select i.*,c.ids, s.id as target_id,s.deleted_at,s.nn as target_name,s.gn as target_guardian,
      s.birthdate,coalesce(s.indexed_rg,s.raw_rg) as old_rg,s.raw_rg,s.indexed_rg,s.cpf_hmac,s.guardian_cpf_hmac,
      s.ra as old_ra,s.external_id as old_external,
      count(*) over (partition by s.id) as target_uses,
      count(*) over (partition by i.cpf) as cpf_uses,
      count(*) over (partition by i.rg) as rg_uses
    from source_rows i
    cross join lateral (
      select array_agg(m.id order by m.id) as ids from roster m
      where (m.nn=i.nn and i.nn<>'' and m.birthdate=i.birth and m.deleted_at is null)
         or m.ra=i.ra or m.external_id=i.external_id or m.cpf_hmac=i.ch
         or m.indexed_rg in (i.rg,i.cpf) or m.raw_rg in (i.rg,i.cpf)
    ) c
    left join roster s on cardinality(c.ids)=1 and s.id=c.ids[1]
  ), decisions as (
    select *,
      case
        when flag is not null then flag
        when (target_id is not null and target_uses>1) or (cpf is not null and cpf_uses>1) or (rg is not null and rg_uses>1)
          then 'DUPLICATE_INPUT'
        when target_id is null or deleted_at is not null or nn='' or nn<>target_name
          or (birth is not null and birthdate is not null and birth<>birthdate)
          or (ra is not null and old_ra is not null and ra<>old_ra)
          or (external_id is not null and old_external is not null and external_id<>old_external)
          then 'DOCUMENT_IDENTITY_REVIEW'
        when (cpf=guardian_cpf or athlete_as_guardian_hmac=guardian_cpf_hmac or gh=cpf_hmac)
          then 'DOCUMENT_ROLE_CONFLICT'
        when (gn<>'' and coalesce(target_guardian,'')<>'' and gn<>target_guardian)
          or (guardian_cpf is not null and guardian_cpf_hmac is null and
              (coalesce(target_guardian,'')='' or coalesce(gn,'')='' or gn<>target_guardian))
          then 'DOCUMENT_HOLDER_REVIEW'
        when (raw_rg is not null and indexed_rg is not null and raw_rg<>indexed_rg)
          or (ch is not null and cpf_hmac is not null and ch<>cpf_hmac)
          or (rg is not null and coalesce(old_rg,'')<>'' and rg<>old_rg and old_rg is distinct from cpf)
          or (guardian_hmac is not null and guardian_cpf_hmac is not null and guardian_hmac<>guardian_cpf_hmac)
          then 'DOCUMENT_VALUE_CONFLICT'
      end as issue,
      array_remove(array[
        case when cpf is not null and cpf_hmac is null then 'cpf' end,
        case when rg is not null and rg is distinct from old_rg then 'rg' end,
        case when cpf is not null and cpf=old_rg then 'legacy_rg' end,
        case when guardian_hmac is not null and guardian_cpf_hmac is null then 'guardian' end
      ],null) as changes
    from candidates
  )
  select jsonb_agg(jsonb_build_object(
    'rowNumber', n, 'action', case when issue is not null then 'conflict' when cardinality(changes)>0 then 'update' else 'skip' end,
    'matchedBy', case when target_id is not null then 'document_identity' end,
    'studentId', case when issue is null then target_id end,'classId',null,'className',null,
    'confidence',case when issue is null then 'high' else 'low' end,
    'flags',case when issue is null then '[]'::jsonb else jsonb_build_array(issue) end,
    'conflicts',null,'errorMessage',null,
    'fields',case when issue is null then to_jsonb(changes) else '[]'::jsonb end
  ) order by n) into plan from decisions;

  select jsonb_build_object('documentsOnly',true,'totalRows',count(*),'create',0,
    'update',count(*) filter(where x->>'action'='update'),'skip',count(*) filter(where x->>'action'='skip'),
    'conflict',count(*) filter(where x->>'action'='conflict'),'error',0,
    'confidenceHigh',count(*) filter(where x->>'confidence'='high'),'confidenceMedium',0,
    'confidenceLow',count(*) filter(where x->>'confidence'='low'),
    'flags', coalesce((select jsonb_object_agg(reason,amount) from
      (select y#>>'{flags,0}' reason,count(*) amount from jsonb_array_elements(plan) y
       where y->>'action'='conflict' group by 1) f),'{}'::jsonb),
    'planDigest',encode(digest(plan::text,'sha256'),'hex')
  ) into totals from jsonb_array_elements(plan) x;

  if p_run is null then
    insert into public.student_import_runs(id,organization_id,created_by,source_sha256,mode,policy,status,summary)
      values(rid,p_org,p_actor,source_key,'preview','conservador','preview',totals);
    insert into public.student_import_logs(run_id,row_number,action,matched_by,confidence,student_id,incoming,flags)
      select rid,(x->>'rowNumber')::int,x->>'action',x->>'matchedBy',x->>'confidence',x->>'studentId',
        jsonb_build_object('fields',x->'fields'),array(select jsonb_array_elements_text(x->'flags'))
      from jsonb_array_elements(plan) x;
  else
    if previous.summary->>'planDigest' is distinct from totals->>'planDigest' then
      raise exception 'DOCUMENT_PREVIEW_STALE';
    end if;
    if exists(select 1 from jsonb_array_elements(plan) x where x->'fields' ? 'cpf')
      and nullif(public.get_student_cpf_enc_secret(),'') is null then
      raise exception 'DOCUMENT_IMPORT_UNAVAILABLE';
    end if;
    for row_plan in select x from jsonb_array_elements(plan) x where x->>'action'='update' loop
      select x into strict incoming from jsonb_array_elements(p_rows) x where x->'n'=row_plan->'rowNumber';
      update public.students s set
        cpf_input=case when row_plan->'fields' ? 'cpf' then incoming->>'cpf' end,
        rg=case when row_plan->'fields' ? 'rg' then incoming->>'rg' when row_plan->'fields' ? 'legacy_rg' then null else s.rg end,
        rg_normalized=case when row_plan->'fields' ? 'rg' then incoming->>'rg' when row_plan->'fields' ? 'legacy_rg' then null else s.rg_normalized end,
        guardian_cpf_hmac=case when row_plan->'fields' ? 'guardian' then incoming->>'guardian_hmac' else s.guardian_cpf_hmac end
      where s.id=row_plan->>'studentId' and s.organization_id=p_org and (to_jsonb(s)->>'deleted_at') is null;
      get diagnostics updated_count=row_count;
      if updated_count<>1 then raise exception 'DOCUMENT_PREVIEW_STALE'; end if;
    end loop;
    update public.student_import_runs set mode='apply',status='applied',applied_at=now() where id=rid and organization_id=p_org;
  end if;
  return jsonb_build_object('documentsOnly',true,'mode',case when p_run is null then 'preview' else 'apply' end,
    'status',case when p_run is null then 'preview' else 'applied' end,'runId',rid,'sourceSha256',source_key,
    'summary',totals,'rows',plan,'idempotent',false);
end;
$$;
revoke all on function public.reconcile_student_import_documents(uuid,uuid,jsonb,text,uuid) from public, anon, authenticated;
grant execute on function public.reconcile_student_import_documents(uuid,uuid,jsonb,text,uuid) to service_role;
