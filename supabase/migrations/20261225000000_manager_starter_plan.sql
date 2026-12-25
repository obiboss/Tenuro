-- PREPARED FOR REVIEW ONLY. Do not apply to production without release approval.
-- No backfill: existing subscriptions, trials, dates, amounts and provider codes stay unchanged.
begin;

create or replace function public.enforce_manager_starter_unit_limit()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if tg_op = 'UPDATE' and new.organization_id = old.organization_id then return new; end if;
  perform pg_advisory_xact_lock(hashtextextended('manager-unit-plan:' || new.organization_id::text, 0));
  if exists (select 1 from public.business_subscriptions s
      where s.manager_organization_id = new.organization_id and s.workspace_type = 'manager'
        and s.metadata @> '{"manager_plan_version":1,"manager_plan_tier":"starter"}'::jsonb)
     and (select count(*) from public.manager_units u where u.organization_id = new.organization_id) >= 50 then
    raise exception 'MANAGER_STARTER_UNIT_LIMIT: Starter includes up to 50 units.' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
create trigger manager_starter_unit_limit before insert or update of organization_id on public.manager_units
for each row execute function public.enforce_manager_starter_unit_limit();

create or replace function public.enforce_manager_starter_enrollment()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if new.workspace_type = 'manager' and new.metadata @> '{"manager_plan_version":1,"manager_plan_tier":"starter"}'::jsonb then
    perform pg_advisory_xact_lock(hashtextextended('manager-unit-plan:' || new.manager_organization_id::text, 0));
    if (select count(*) from public.manager_units u where u.organization_id = new.manager_organization_id) > 50 then
      raise exception 'MANAGER_STARTER_UNIT_LIMIT: This company requires Premium.' using errcode = 'P0001';
    end if;
  end if;
  return new;
end;
$$;
create trigger manager_starter_enrollment before update of metadata on public.business_subscriptions
for each row execute function public.enforce_manager_starter_enrollment();

-- Claim one checkout slot before any provider initialization, including races.
create or replace function public.claim_manager_plan_checkout(
  p_subscription_id uuid, p_owner_profile_id uuid, p_reference text,
  p_interval text, p_plan_code text, p_tier text, p_metadata jsonb
) returns public.business_subscription_payments
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_subscription public.business_subscriptions;
  v_payment public.business_subscription_payments;
  v_amount bigint;
begin
  select * into strict v_subscription from public.business_subscriptions where id = p_subscription_id;
  if v_subscription.workspace_type <> 'manager' or v_subscription.owner_profile_id <> p_owner_profile_id then raise exception 'Manager owner required'; end if;
  perform pg_advisory_xact_lock(hashtextextended('manager-unit-plan:' || v_subscription.manager_organization_id::text, 0));
  select * into strict v_subscription from public.business_subscriptions where id = p_subscription_id for update;
  if v_subscription.status in ('active','cancelled') and v_subscription.current_period_end > now() then raise exception 'A paid period is already active'; end if;
  if p_tier = 'starter' and v_subscription.status = 'trialing' and v_subscription.trial_expires_at > now() then raise exception 'The free period is still active'; end if;
  if p_tier = 'starter' and p_interval = 'monthly' then
    v_amount := 2000000;
    if (select count(*) from public.manager_units where organization_id = v_subscription.manager_organization_id) > 50 then raise exception 'MANAGER_STARTER_UNIT_LIMIT: This company requires Premium'; end if;
  elsif p_tier = 'premium' and p_interval in ('monthly','annual') then
    v_amount := case when p_interval = 'monthly' then 7000000 else 60000000 end;
  else raise exception 'Invalid Manager plan'; end if;
  if p_plan_code is null or btrim(p_plan_code) = '' or
     p_metadata->>'manager_plan_tier' is distinct from p_tier or
     p_metadata->>'manager_plan_version' is distinct from '1' or
     p_metadata->>'business_subscription_id' is distinct from v_subscription.id::text or
     p_metadata->>'owner_profile_id' is distinct from p_owner_profile_id::text or
     p_metadata->>'workspace_id' is distinct from v_subscription.manager_organization_id::text then raise exception 'Checkout metadata mismatch'; end if;
  -- A different recent pending plan must finish/fail/expire before another is opened.
  select * into v_payment from public.business_subscription_payments
    where business_subscription_id = p_subscription_id and status = 'initialized'
      and created_at > now() - interval '20 minutes' order by created_at desc limit 1;
  if found then return v_payment; end if;
  insert into public.business_subscription_payments(business_subscription_id,owner_profile_id,payment_reference,
    billing_interval,expected_amount_kobo,paystack_plan_code,metadata)
    values(p_subscription_id,p_owner_profile_id,p_reference,p_interval,v_amount,p_plan_code,p_metadata)
    returning * into v_payment;
  return v_payment;
end;
$$;

-- Called only after the server verifies the transaction with Paystack. Both the
-- payment and entitlement are committed together; no partially marked-paid row.
create or replace function public.activate_manager_plan_payment(
  p_payment_id uuid, p_transaction_id bigint, p_paid_at timestamptz, p_verified_payload jsonb
) returns public.business_subscriptions
language plpgsql security definer set search_path = public, pg_temp set timezone = 'UTC' as $$
declare
  v_payment public.business_subscription_payments;
  v_subscription public.business_subscriptions;
  v_tier text;
  v_period_end timestamptz;
begin
  -- Same lock order as unit creation: organization advisory lock, then rows.
  select s.* into strict v_subscription from public.business_subscriptions s
    join public.business_subscription_payments p on p.business_subscription_id = s.id
    where p.id = p_payment_id;
  if v_subscription.workspace_type <> 'manager' then raise exception 'Manager subscription required'; end if;
  perform pg_advisory_xact_lock(hashtextextended('manager-unit-plan:' || v_subscription.manager_organization_id::text, 0));
  select * into strict v_subscription from public.business_subscriptions where id = v_subscription.id for update;
  select * into strict v_payment from public.business_subscription_payments where id = p_payment_id for update;
  v_tier := v_payment.metadata->>'manager_plan_tier';
  if v_payment.metadata->>'manager_plan_version' is distinct from '1'
     or v_tier not in ('starter','premium') or v_tier is null
     or v_payment.currency_code <> 'NGN'
     or v_payment.owner_profile_id <> v_subscription.owner_profile_id
     or v_payment.metadata->>'workspace_type' is distinct from 'manager'
     or v_payment.metadata->>'workspace_id' is distinct from v_subscription.manager_organization_id::text
     or v_payment.metadata->>'owner_profile_id' is distinct from v_subscription.owner_profile_id::text
     or (v_tier = 'starter' and (v_payment.billing_interval <> 'monthly' or v_payment.expected_amount_kobo <> 2000000))
     or (v_tier = 'premium' and not ((v_payment.billing_interval = 'monthly' and v_payment.expected_amount_kobo = 7000000)
                                   or (v_payment.billing_interval = 'annual' and v_payment.expected_amount_kobo = 60000000)))
     or p_transaction_id is null or p_transaction_id <= 0
     or p_paid_at is null or p_paid_at > now() + interval '5 minutes'
     or p_paid_at < v_payment.created_at - interval '5 minutes'
     or (p_verified_payload->>'id')::bigint is distinct from p_transaction_id
     or coalesce(case when jsonb_typeof(p_verified_payload->'plan') = 'string' then p_verified_payload->>'plan' else p_verified_payload#>>'{plan,plan_code}' end, '') <> v_payment.paystack_plan_code
     or p_verified_payload->'metadata'->>'owner_profile_id' is distinct from v_subscription.owner_profile_id::text
     or p_verified_payload->'metadata'->>'business_subscription_id' is distinct from v_subscription.id::text
     or p_verified_payload->>'reference' is distinct from v_payment.payment_reference
     or p_verified_payload->>'status' is distinct from 'success'
     or p_verified_payload->>'currency' is distinct from 'NGN'
     or (p_verified_payload->>'amount')::bigint is distinct from v_payment.expected_amount_kobo
     or p_verified_payload->'metadata'->>'manager_plan_tier' is distinct from v_tier
     or p_verified_payload->'metadata'->>'workspace_id' is distinct from v_subscription.manager_organization_id::text then
    raise exception 'Manager plan payment mismatch';
  end if;
  if v_payment.status = 'paid' then return v_subscription; end if;
  if v_subscription.last_payment_at is not null and p_paid_at <= v_subscription.last_payment_at then raise exception 'Stale plan payment'; end if;
  if v_subscription.status in ('active','cancelled') and v_subscription.current_period_end > now() then
    raise exception 'A paid period is already active; do not replace it';
  end if;
  -- Enrollment trigger rechecks count while this same organization lock is held.
  v_period_end := p_paid_at + case when v_payment.billing_interval = 'annual' then interval '1 year' else interval '1 month' end;
  update public.business_subscriptions set
    status = 'active', billing_interval = v_payment.billing_interval,
    amount_kobo = v_payment.expected_amount_kobo, paystack_plan_code = v_payment.paystack_plan_code,
    current_period_start = p_paid_at, current_period_end = v_period_end, last_payment_at = p_paid_at,
    cancel_at_period_end = false, cancelled_at = null,
    metadata = (case when jsonb_typeof(metadata) = 'object' then metadata else jsonb_build_object('legacy_metadata',metadata) end) || jsonb_build_object('manager_plan_version',1,'manager_plan_tier',v_tier)
    where id = v_subscription.id returning * into v_subscription;
  update public.business_subscription_payments set status = 'paid', paystack_transaction_id = p_transaction_id,
    paid_at = p_paid_at, verified_payload = p_verified_payload, failure_reason = null where id = p_payment_id;
  return v_subscription;
end;
$$;

-- Tiered renewals preserve any remaining paid time and commit the receipt and
-- access extension together. No initial enrollment can use this entry point.
create or replace function public.record_manager_plan_renewal(
  p_subscription_id uuid, p_reference text, p_transaction_id bigint,
  p_paid_at timestamptz, p_plan_code text, p_interval text, p_amount bigint,
  p_verified_payload jsonb
) returns public.business_subscriptions
language plpgsql security definer set search_path = public, pg_temp set timezone = 'UTC' as $$
declare
  v_subscription public.business_subscriptions;
  v_payment public.business_subscription_payments;
  v_tier text;
  v_start timestamptz;
begin
  select * into strict v_subscription from public.business_subscriptions where id = p_subscription_id;
  perform pg_advisory_xact_lock(hashtextextended('manager-unit-plan:' || v_subscription.manager_organization_id::text, 0));
  select * into strict v_subscription from public.business_subscriptions where id = p_subscription_id for update;
  v_tier := v_subscription.metadata->>'manager_plan_tier';
  if v_subscription.workspace_type <> 'manager' or v_subscription.metadata->>'manager_plan_version' is distinct from '1'
     or v_tier is null or v_tier not in ('starter','premium')
     or v_subscription.paystack_plan_code is distinct from p_plan_code
     or v_subscription.paystack_subscription_code is null or v_subscription.paystack_customer_code is null
     or p_verified_payload->'customer'->>'customer_code' is distinct from v_subscription.paystack_customer_code
     or (v_tier = 'starter' and (p_interval <> 'monthly' or p_amount <> 2000000))
     or (v_tier = 'premium' and not ((p_interval = 'monthly' and p_amount = 7000000) or (p_interval = 'annual' and p_amount = 60000000)))
     or p_transaction_id is null or p_transaction_id <= 0 or p_paid_at is null or p_paid_at > now()+interval '5 minutes'
     or (p_verified_payload->>'id')::bigint is distinct from p_transaction_id
     or p_verified_payload->>'reference' is distinct from p_reference
     or p_verified_payload->>'currency' is distinct from 'NGN'
     or p_verified_payload->>'status' is distinct from 'success'
     or (p_verified_payload->>'amount')::bigint is distinct from p_amount
     or coalesce(case when jsonb_typeof(p_verified_payload->'plan') = 'string' then p_verified_payload->>'plan' else p_verified_payload#>>'{plan,plan_code}' end,'') <> p_plan_code then
    raise exception 'Manager renewal mismatch';
  end if;
  select * into v_payment from public.business_subscription_payments where payment_reference = p_reference for update;
  if found then
    if v_payment.business_subscription_id <> p_subscription_id then raise exception 'Renewal belongs to another company'; end if;
    if v_payment.status = 'paid' then return v_subscription; end if;
    raise exception 'Unfinished checkout cannot be treated as a renewal';
  end if;
  if v_subscription.last_payment_at is not null and p_paid_at <= v_subscription.last_payment_at then raise exception 'Stale renewal'; end if;
  v_start := greatest(p_paid_at, case when v_subscription.status in ('active','cancelled') then v_subscription.current_period_end else null end);
  insert into public.business_subscription_payments(business_subscription_id,owner_profile_id,payment_reference,
    billing_interval,expected_amount_kobo,paystack_plan_code,status,paystack_transaction_id,paid_at,verified_payload,metadata)
    values(p_subscription_id,v_subscription.owner_profile_id,p_reference,p_interval,p_amount,p_plan_code,'paid',p_transaction_id,p_paid_at,p_verified_payload,
      jsonb_build_object('product','bopa_business_subscription','payment_type','automatic_renewal','manager_plan_version',1,'manager_plan_tier',v_tier));
  update public.business_subscriptions set status='active',billing_interval=p_interval,amount_kobo=p_amount,
    current_period_start=v_start,current_period_end=v_start+case when p_interval='annual' then interval '1 year' else interval '1 month' end,
    last_payment_at=p_paid_at,cancel_at_period_end=false,cancelled_at=null where id=p_subscription_id returning * into v_subscription;
  return v_subscription;
end;
$$;

create or replace function public.manager_starter_plan_readiness()
returns integer language sql security definer set search_path = public, pg_temp as $$
  select case when
    (select count(*) from pg_trigger where not tgisinternal and tgenabled in ('O','A') and
      ((tgrelid = 'public.manager_units'::regclass and tgname = 'manager_starter_unit_limit'
          and tgfoid = 'public.enforce_manager_starter_unit_limit'::regproc)
       or (tgrelid = 'public.business_subscriptions'::regclass and tgname = 'manager_starter_enrollment'
          and tgfoid = 'public.enforce_manager_starter_enrollment'::regproc))) = 2
    and to_regprocedure('public.claim_manager_plan_checkout(uuid,uuid,text,text,text,text,jsonb)') is not null
    and to_regprocedure('public.record_manager_plan_renewal(uuid,text,bigint,timestamptz,text,text,bigint,jsonb)') is not null
    and to_regprocedure('public.activate_manager_plan_payment(uuid,bigint,timestamptz,jsonb)') is not null
  then 1 else 0 end;
$$;

revoke all on function public.enforce_manager_starter_unit_limit(),
  public.enforce_manager_starter_enrollment(), public.manager_starter_plan_readiness(),
  public.record_manager_plan_renewal(uuid,text,bigint,timestamptz,text,text,bigint,jsonb),
  public.claim_manager_plan_checkout(uuid,uuid,text,text,text,text,jsonb),
  public.activate_manager_plan_payment(uuid,bigint,timestamptz,jsonb) from public, anon, authenticated;
grant execute on function public.manager_starter_plan_readiness(),
  public.record_manager_plan_renewal(uuid,text,bigint,timestamptz,text,text,bigint,jsonb),
  public.claim_manager_plan_checkout(uuid,uuid,text,text,text,text,jsonb),
  public.activate_manager_plan_payment(uuid,bigint,timestamptz,jsonb) to service_role;
commit;
