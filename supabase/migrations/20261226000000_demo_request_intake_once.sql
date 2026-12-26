-- PREPARED ONLY: apply after separate review/approval. Existing demo table/RLS unchanged.
begin;
create function public.create_demo_request_once(
 p_id uuid, p_workspace text, p_name text, p_company text, p_email text,
 p_phone text, p_date date, p_window text, p_message text,
 p_source text, p_fingerprint text, p_metadata jsonb
) returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare r public.demo_requests; k text;
begin
 if p_id is null or p_workspace not in ('manager','developer') or p_email is null or p_phone is null
    or p_fingerprint is null or length(p_fingerprint) <> 64 or jsonb_typeof(p_metadata) is distinct from 'object'
    or p_metadata->'meeting_preference'->>'mode' is null
    or p_metadata->'meeting_preference'->>'mode' not in ('online','office_visit')
    or (p_metadata->'meeting_preference'->>'mode' = 'office_visit' and
        coalesce(length(btrim(p_metadata->'meeting_preference'->>'city_area')),0) not between 2 and 160)
    or p_date is null or p_date < (now() at time zone 'Africa/Lagos')::date
    or p_date > (now() at time zone 'Africa/Lagos')::date + 365 then
   raise exception 'DEMO_REQUEST_INVALID';
 end if;
 -- Consistent global lock order; serializes same key, same identity and device quota.
 for k in select v from unnest(array['demo-id:'||p_id::text,
   'demo-email:'||p_workspace||':'||lower(p_email), 'demo-phone:'||p_workspace||':'||p_phone,
   'demo-fingerprint:'||p_fingerprint]) v order by v loop
   perform pg_advisory_xact_lock(hashtextextended(k,0));
 end loop;
 select * into r from public.demo_requests where id=p_id;
 if found then
   if r.request_fingerprint_hash is distinct from p_fingerprint or r.workspace_type is distinct from p_workspace
      or r.work_email is distinct from lower(p_email) or r.phone_number is distinct from p_phone
      or r.full_name is distinct from p_name or r.company_name is distinct from p_company
      or r.preferred_date is distinct from p_date or r.preferred_time_window is distinct from p_window
      or r.message is distinct from p_message
      or r.metadata->'meeting_preference' is distinct from p_metadata->'meeting_preference' then
     raise exception 'DEMO_REQUEST_RETRY_CONFLICT';
   end if;
   return jsonb_build_object('request',to_jsonb(r),'duplicate',true);
 end if;
 select * into r from public.demo_requests where workspace_type=p_workspace
   and (phone_number=p_phone or work_email=lower(p_email))
   and status in ('pending','contacted','scheduled') and created_at >= now()-interval '24 hours'
   order by created_at desc limit 1;
 if found then return jsonb_build_object('request',to_jsonb(r),'duplicate',true); end if;
 if (select count(*) from public.demo_requests where request_fingerprint_hash=p_fingerprint
     and created_at >= now()-interval '1 hour') >= 5 then
   raise exception 'DEMO_REQUEST_RATE_LIMITED';
 end if;
 insert into public.demo_requests(id,workspace_type,full_name,company_name,work_email,phone_number,
   preferred_date,preferred_time_window,message,source_path,request_fingerprint_hash,metadata)
 values(p_id,p_workspace,p_name,p_company,lower(p_email),p_phone,p_date,p_window,p_message,p_source,p_fingerprint,p_metadata)
 returning * into r;
 return jsonb_build_object('request',to_jsonb(r),'duplicate',false);
end;
$$;
revoke all on function public.create_demo_request_once(uuid,text,text,text,text,text,date,text,text,text,text,jsonb) from public,anon,authenticated;
grant execute on function public.create_demo_request_once(uuid,text,text,text,text,text,date,text,text,text,text,jsonb) to service_role;
notify pgrst, 'reload schema';
commit;
