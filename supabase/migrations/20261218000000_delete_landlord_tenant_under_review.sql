begin;

-- Restrict permanent removal to the caller's own records before approval.
-- Deletion and releasing the unit succeed or roll back together.
create or replace function public.delete_landlord_tenant_under_review(
  p_record_id uuid,
  p_record_type text,
  p_landlord_id uuid
) returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_unit_id uuid;
  v_record record;
begin
  if auth.uid() is null or auth.uid() <> p_landlord_id then
    raise exception 'You do not have permission to delete this tenant.' using errcode = '42501';
  end if;

  if p_record_type = 'tenant' then
    select * into v_record from public.tenants
      where id = p_record_id and landlord_id = p_landlord_id and deleted_at is null
      for update;
    if not found then
      raise exception 'Tenant not found or already deleted.';
    end if;
    if v_record.onboarding_status::text not in
      ('invited', 'documents_submitted', 'profile_complete', 'submitted_for_landlord_review', 'waitlisted') then
      raise exception 'Only tenants awaiting review can be deleted.';
    end if;
    if exists (select 1 from public.tenancies where tenant_id = p_record_id) then
      raise exception 'This tenant has a tenancy and cannot be deleted from review.';
    end if;
    v_unit_id := v_record.unit_id;
    perform 1 from public.units where id = v_unit_id for update;
    -- Remove pending messages containing the applicant's information as well.
    delete from public.notifications where tenant_id = p_record_id;
    -- Guarantors, activation tokens and other owned rows use ON DELETE CASCADE.
    delete from public.tenants where id = p_record_id and landlord_id = p_landlord_id;
  elsif p_record_type = 'claim' then
    select * into v_record from public.existing_tenant_claims
      where id = p_record_id and landlord_id = p_landlord_id and deleted_at is null
      for update;
    if not found then
      raise exception 'Tenant record not found or already deleted.';
    end if;
    if v_record.status::text not in ('pending', 'submitted')
      or v_record.approved_tenant_id is not null or v_record.approved_tenancy_id is not null then
      raise exception 'Only tenant records awaiting review can be deleted.';
    end if;
    v_unit_id := v_record.unit_id;
    perform 1 from public.units where id = v_unit_id for update;
    delete from public.existing_tenant_claims where id = p_record_id and landlord_id = p_landlord_id;
  else
    raise exception 'Invalid tenant record type.';
  end if;

  -- Never release an apartment belonging to another occupant or applicant.
  if not exists (
    select 1 from public.tenancies where unit_id = v_unit_id
      and tenancy_status::text = 'active' and deleted_at is null and archived_at is null
  ) and not exists (
    select 1 from public.tenants where unit_id = v_unit_id and deleted_at is null
      and onboarding_status::text in ('invited', 'documents_submitted', 'profile_complete',
        'submitted_for_landlord_review', 'waitlisted', 'approved')
  ) and not exists (
    select 1 from public.existing_tenant_claims where unit_id = v_unit_id and deleted_at is null
      and (status::text = 'submitted' or (status::text = 'pending' and token_expires_at > now()))
  ) then
    update public.units set status = 'vacant', updated_at = now()
      where id = v_unit_id and deleted_at is null and status::text = 'reserved';
  end if;
end;
$$;

revoke all on function public.delete_landlord_tenant_under_review(uuid, text, uuid) from public, anon;
grant execute on function public.delete_landlord_tenant_under_review(uuid, text, uuid) to authenticated;

commit;
