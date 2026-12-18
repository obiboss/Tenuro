\set ON_ERROR_STOP on
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000101',false);
set role authenticated;
do $$ begin
  begin
    perform delete_landlord_tenant_under_review('00000000-0000-0000-0000-000000000011','tenant','00000000-0000-0000-0000-000000000102');
    raise exception 'TEST FAILED: caller mismatch allowed';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
do $$ begin
  if (select count(*) from tenants) <> 1 then raise exception 'TEST FAILED: unauthorized deletion'; end if;
end $$;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000102',false);
set role authenticated;
do $$ begin
  begin
    perform delete_landlord_tenant_under_review('00000000-0000-0000-0000-000000000011','tenant','00000000-0000-0000-0000-000000000102');
    raise exception 'TEST FAILED: foreign record allowed';
  exception when raise_exception then
    if sqlerrm <> 'Tenant not found or already deleted.' then raise; end if;
  end;
end $$;
reset role;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000101',false);
update tenants set onboarding_status='approved';
set role authenticated;
do $$ begin
  begin
    perform delete_landlord_tenant_under_review('00000000-0000-0000-0000-000000000011','tenant','00000000-0000-0000-0000-000000000101');
    raise exception 'TEST FAILED: approved tenant allowed';
  exception when raise_exception then
    if sqlerrm <> 'Only tenants awaiting review can be deleted.' then raise; end if;
  end;
end $$;
reset role;
update tenants set onboarding_status='submitted_for_landlord_review';
insert into tenancies values ('00000000-0000-0000-0000-000000000051','00000000-0000-0000-0000-000000000011','00000000-0000-0000-0000-000000000001','active',null,null);
set role authenticated;
do $$ begin
  begin
    perform delete_landlord_tenant_under_review('00000000-0000-0000-0000-000000000011','tenant','00000000-0000-0000-0000-000000000101');
    raise exception 'TEST FAILED: tenancy history allowed';
  exception when raise_exception then
    if sqlerrm <> 'This tenant has a tenancy and cannot be deleted from review.' then raise; end if;
  end;
end $$;
reset role;
delete from tenancies;
set role authenticated;
select delete_landlord_tenant_under_review('00000000-0000-0000-0000-000000000011','tenant','00000000-0000-0000-0000-000000000101');
reset role;
do $$ begin
  if exists(select 1 from tenants) or exists(select 1 from notifications)
    or exists(select 1 from guarantors) or exists(select 1 from tenant_activation_tokens)
    then raise exception 'TEST FAILED: related information remains'; end if;
  if (select status from units limit 1) <> 'vacant' then raise exception 'TEST FAILED: unit not released'; end if;
end $$;

-- An existing tenant claim must never release another occupant's apartment.
insert into tenants values ('00000000-0000-0000-0000-000000000012','00000000-0000-0000-0000-000000000101','00000000-0000-0000-0000-000000000001','approved',null);
insert into tenancies values ('00000000-0000-0000-0000-000000000052','00000000-0000-0000-0000-000000000012','00000000-0000-0000-0000-000000000001','active',null,null);
update units set status='occupied';
insert into existing_tenant_claims values ('00000000-0000-0000-0000-000000000061','00000000-0000-0000-0000-000000000101','00000000-0000-0000-0000-000000000001','submitted',null,null,null,now()+interval '1 day');
set role authenticated;
select delete_landlord_tenant_under_review('00000000-0000-0000-0000-000000000061','claim','00000000-0000-0000-0000-000000000101');
reset role;
do $$ begin
  if exists(select 1 from existing_tenant_claims) then raise exception 'TEST FAILED: claim remains'; end if;
  if (select status from units limit 1) <> 'occupied' then raise exception 'TEST FAILED: occupant displaced'; end if;
end $$;
select 'PASS: ownership, status, tenancy guard, cascading deletion and occupied-unit protection' as result;
