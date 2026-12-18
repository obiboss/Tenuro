begin;

create table if not exists public.public_document_credit_packages (
  id uuid primary key default gen_random_uuid(),
  identity_fingerprint text not null,
  product_type text not null check (product_type in ('receipt', 'tenancy_agreement')),
  payment_reference text not null unique,
  credits_granted integer not null check (credits_granted > 0),
  credits_remaining integer not null check (credits_remaining >= 0),
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

create index if not exists public_document_credit_packages_active_idx
  on public.public_document_credit_packages
    (identity_fingerprint, product_type, expires_at)
  where credits_remaining > 0;

alter table public.public_document_credit_packages enable row level security;
alter table public.public_document_credit_packages force row level security;
revoke all on table public.public_document_credit_packages from public, anon, authenticated;
grant all on table public.public_document_credit_packages to service_role;

insert into public.public_document_credit_packages (
  identity_fingerprint,
  product_type,
  payment_reference,
  credits_granted,
  credits_remaining,
  expires_at,
  created_at
)
select
  entitlement.identity_fingerprint,
  entitlement.product_type,
  'legacy-' || entitlement.id::text,
  entitlement.paid_remaining,
  entitlement.paid_remaining,
  now() + interval '1 month',
  now()
from public.public_document_entitlements entitlement
where entitlement.paid_remaining > 0
on conflict (payment_reference) do nothing;

update public.public_document_entitlements
set free_allowance = 1,
    updated_at = now()
where free_allowance <> 1;

create or replace function public.consume_public_document_credit_with_identity(
  p_identity_fingerprint text,
  p_product_type text,
  p_landlord_name_fingerprint text,
  p_landlord_phone_fingerprint text,
  p_property_address_fingerprint text
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_free_allowance integer := 1;
  v_row public.public_document_entitlements;
  v_claimed boolean := false;
  v_package_id uuid;
  v_credit_type text;
  v_paid_remaining integer := 0;
begin
  if p_product_type not in ('receipt', 'tenancy_agreement') then
    raise exception 'Unsupported public document product';
  end if;

  insert into public.public_document_entitlements
    (identity_fingerprint, product_type, free_allowance)
  values (p_identity_fingerprint, p_product_type, v_free_allowance)
  on conflict (identity_fingerprint, product_type) do nothing;

  select * into v_row
  from public.public_document_entitlements
  where identity_fingerprint = p_identity_fingerprint
    and product_type = p_product_type
  for update;

  if v_row.free_used < v_free_allowance then
    if exists (
      select 1 from public.public_document_identity_claims
      where identity_fingerprint = p_identity_fingerprint
    ) then
      v_claimed := true;
    else
      insert into public.public_document_identity_claims (
        identity_fingerprint, landlord_name_fingerprint,
        landlord_phone_fingerprint, property_address_fingerprint
      ) values (
        p_identity_fingerprint, p_landlord_name_fingerprint,
        p_landlord_phone_fingerprint, p_property_address_fingerprint
      ) on conflict do nothing;
      v_claimed := found;
    end if;

    if v_claimed then
      update public.public_document_entitlements
      set free_used = free_used + 1, updated_at = now()
      where id = v_row.id returning * into v_row;
      v_credit_type := 'free';
    end if;
  end if;

  if not v_claimed then
    select id into v_package_id
    from public.public_document_credit_packages
    where identity_fingerprint = p_identity_fingerprint
      and product_type = p_product_type
      and credits_remaining > 0
      and expires_at > now()
    order by expires_at, created_at, id
    limit 1
    for update;

    if v_package_id is null then
      select coalesce(sum(credits_remaining), 0)::integer into v_paid_remaining
      from public.public_document_credit_packages
      where identity_fingerprint = p_identity_fingerprint
        and product_type = p_product_type
        and credits_remaining > 0
        and expires_at > now();
      return jsonb_build_object(
        'allowed', false,
        'free_remaining', greatest(v_free_allowance - v_row.free_used, 0),
        'paid_remaining', v_paid_remaining
      );
    end if;

    update public.public_document_credit_packages
    set credits_remaining = credits_remaining - 1
    where id = v_package_id;
    update public.public_document_entitlements
    set paid_remaining = greatest(paid_remaining - 1, 0), updated_at = now()
    where id = v_row.id;
    v_credit_type := 'paid';
  end if;

  select coalesce(sum(credits_remaining), 0)::integer into v_paid_remaining
  from public.public_document_credit_packages
  where identity_fingerprint = p_identity_fingerprint
    and product_type = p_product_type
    and credits_remaining > 0
    and expires_at > now();

  return jsonb_build_object(
    'allowed', true,
    'free_remaining', greatest(v_free_allowance - v_row.free_used, 0),
    'paid_remaining', v_paid_remaining,
    'remaining', greatest(v_free_allowance - v_row.free_used, 0) + v_paid_remaining,
    'supplying_entitlement_id', v_row.id,
    'supplying_package_id', v_package_id,
    'credit_type', v_credit_type
  );
end;
$$;

create or replace function public.consume_linked_public_document_credit(
  p_identity_fingerprint text,
  p_product_type text,
  p_landlord_name_fingerprint text,
  p_landlord_phone_fingerprint text,
  p_property_address_fingerprint text,
  p_link_phone_fingerprint text,
  p_link_address_fingerprint text
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_group_id uuid;
  v_free_allowance integer := 1;
  v_free_used integer := 0;
  v_paid_remaining integer := 0;
  v_spend_entitlement_id uuid;
  v_package_id uuid;
  v_credit_type text;
  v_claimed boolean := false;
begin
  if p_product_type not in ('receipt', 'tenancy_agreement') then
    raise exception 'Unsupported public document product';
  end if;

  v_group_id := public.resolve_public_document_identity_group(
    p_identity_fingerprint,
    p_link_phone_fingerprint,
    p_link_address_fingerprint
  );
  perform pg_advisory_xact_lock(
    hashtext('public-document-credit:' || v_group_id::text || ':' || p_product_type)
  );

  insert into public.public_document_entitlements
    (identity_fingerprint, product_type, free_allowance)
  values (p_identity_fingerprint, p_product_type, v_free_allowance)
  on conflict (identity_fingerprint, product_type) do nothing;

  select coalesce(sum(entitlement.free_used), 0)::integer
  into v_free_used
  from public.public_document_identity_group_memberships membership
  join public.public_document_entitlements entitlement
    on entitlement.identity_fingerprint = membership.identity_fingerprint
   and entitlement.product_type = p_product_type
  where membership.group_id = v_group_id and membership.status = 'active';

  if v_free_used < v_free_allowance then
    if exists (
      select 1 from public.public_document_identity_claims claim
      where claim.identity_fingerprint = p_identity_fingerprint
    ) then
      v_claimed := true;
    else
      insert into public.public_document_identity_claims (
        identity_fingerprint, landlord_name_fingerprint,
        landlord_phone_fingerprint, property_address_fingerprint
      ) values (
        p_identity_fingerprint, p_landlord_name_fingerprint,
        p_landlord_phone_fingerprint, p_property_address_fingerprint
      ) on conflict do nothing;
      v_claimed := found;

      if not v_claimed then
        select exists (
          select 1
          from public.public_document_identity_claims claim
          join public.public_document_identity_group_memberships member
            on member.identity_fingerprint = claim.identity_fingerprint
           and member.group_id = v_group_id and member.status = 'active'
          where claim.landlord_phone_fingerprint = p_landlord_phone_fingerprint
             or claim.property_address_fingerprint = p_property_address_fingerprint
        ) into v_claimed;
      end if;
    end if;

    if v_claimed then
      update public.public_document_entitlements
      set free_used = free_used + 1, updated_at = now()
      where identity_fingerprint = p_identity_fingerprint
        and product_type = p_product_type
      returning id into v_spend_entitlement_id;
      v_free_used := v_free_used + 1;
      v_credit_type := 'free';
    end if;
  end if;

  if not v_claimed then
    select credit_package.id, entitlement.id
    into v_package_id, v_spend_entitlement_id
    from public.public_document_identity_group_memberships membership
    join public.public_document_entitlements entitlement
      on entitlement.identity_fingerprint = membership.identity_fingerprint
     and entitlement.product_type = p_product_type
    join public.public_document_credit_packages credit_package
      on credit_package.identity_fingerprint = membership.identity_fingerprint
     and credit_package.product_type = p_product_type
    where membership.group_id = v_group_id
      and membership.status = 'active'
      and credit_package.credits_remaining > 0
      and credit_package.expires_at > now()
    order by
      (membership.identity_fingerprint = p_identity_fingerprint) desc,
      credit_package.expires_at,
      credit_package.created_at,
      credit_package.id
    limit 1
    for update of credit_package;

    if v_package_id is null then
      select coalesce(sum(credit_package.credits_remaining), 0)::integer
      into v_paid_remaining
      from public.public_document_identity_group_memberships membership
      join public.public_document_credit_packages credit_package
        on credit_package.identity_fingerprint = membership.identity_fingerprint
       and credit_package.product_type = p_product_type
      where membership.group_id = v_group_id
        and membership.status = 'active'
        and credit_package.credits_remaining > 0
        and credit_package.expires_at > now();
      return jsonb_build_object(
        'allowed', false,
        'free_remaining', greatest(v_free_allowance - v_free_used, 0),
        'paid_remaining', v_paid_remaining
      );
    end if;

    update public.public_document_credit_packages
    set credits_remaining = credits_remaining - 1
    where id = v_package_id;
    update public.public_document_entitlements
    set paid_remaining = greatest(paid_remaining - 1, 0), updated_at = now()
    where id = v_spend_entitlement_id;
    v_credit_type := 'paid';
  end if;

  select coalesce(sum(credit_package.credits_remaining), 0)::integer
  into v_paid_remaining
  from public.public_document_identity_group_memberships membership
  join public.public_document_credit_packages credit_package
    on credit_package.identity_fingerprint = membership.identity_fingerprint
   and credit_package.product_type = p_product_type
  where membership.group_id = v_group_id
    and membership.status = 'active'
    and credit_package.credits_remaining > 0
    and credit_package.expires_at > now();

  return jsonb_build_object(
    'allowed', true,
    'free_remaining', greatest(v_free_allowance - v_free_used, 0),
    'paid_remaining', v_paid_remaining,
    'remaining', greatest(v_free_allowance - v_free_used, 0) + v_paid_remaining,
    'supplying_entitlement_id', v_spend_entitlement_id,
    'supplying_package_id', v_package_id,
    'credit_type', v_credit_type
  );
end;
$$;

create or replace function public.consume_configured_paid_public_document_credit(
  p_identity_fingerprint text,
  p_product_type text,
  p_landlord_name_fingerprint text,
  p_landlord_phone_fingerprint text,
  p_property_address_fingerprint text,
  p_link_phone_fingerprint text,
  p_link_address_fingerprint text
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_linking_enabled boolean := false;
  v_group_id uuid;
  v_entitlement_id uuid;
  v_package_id uuid;
  v_free_allowance integer := 1;
  v_free_used integer := 0;
  v_paid_remaining integer := 0;
begin
  if p_product_type not in ('receipt', 'tenancy_agreement') then
    raise exception 'Unsupported public document product';
  end if;

  select enabled into v_linking_enabled
  from public.public_document_feature_settings
  where feature_key = 'identity_linking';

  if coalesce(v_linking_enabled, false) then
    v_group_id := public.resolve_public_document_identity_group(
      p_identity_fingerprint,
      p_link_phone_fingerprint,
      p_link_address_fingerprint
    );
    perform pg_advisory_xact_lock(
      hashtext('public-document-credit:' || v_group_id::text || ':' || p_product_type)
    );

    insert into public.public_document_entitlements
      (identity_fingerprint, product_type, free_allowance)
    values (p_identity_fingerprint, p_product_type, v_free_allowance)
    on conflict (identity_fingerprint, product_type) do nothing;

    select coalesce(sum(entitlement.free_used), 0)::integer
    into v_free_used
    from public.public_document_identity_group_memberships membership
    join public.public_document_entitlements entitlement
      on entitlement.identity_fingerprint = membership.identity_fingerprint
     and entitlement.product_type = p_product_type
    where membership.group_id = v_group_id and membership.status = 'active';

    select credit_package.id, entitlement.id
    into v_package_id, v_entitlement_id
    from public.public_document_identity_group_memberships membership
    join public.public_document_entitlements entitlement
      on entitlement.identity_fingerprint = membership.identity_fingerprint
     and entitlement.product_type = p_product_type
    join public.public_document_credit_packages credit_package
      on credit_package.identity_fingerprint = membership.identity_fingerprint
     and credit_package.product_type = p_product_type
    where membership.group_id = v_group_id
      and membership.status = 'active'
      and credit_package.credits_remaining > 0
      and credit_package.expires_at > now()
    order by
      (membership.identity_fingerprint = p_identity_fingerprint) desc,
      credit_package.expires_at,
      credit_package.created_at,
      credit_package.id
    limit 1
    for update of credit_package;

    select coalesce(sum(credit_package.credits_remaining), 0)::integer
    into v_paid_remaining
    from public.public_document_identity_group_memberships membership
    join public.public_document_credit_packages credit_package
      on credit_package.identity_fingerprint = membership.identity_fingerprint
     and credit_package.product_type = p_product_type
    where membership.group_id = v_group_id
      and membership.status = 'active'
      and credit_package.credits_remaining > 0
      and credit_package.expires_at > now();
  else
    perform pg_advisory_xact_lock(
      hashtext('public-document-credit:' || p_identity_fingerprint || ':' || p_product_type)
    );
    insert into public.public_document_entitlements
      (identity_fingerprint, product_type, free_allowance)
    values (p_identity_fingerprint, p_product_type, v_free_allowance)
    on conflict (identity_fingerprint, product_type) do nothing;

    select id, free_used into v_entitlement_id, v_free_used
    from public.public_document_entitlements
    where identity_fingerprint = p_identity_fingerprint
      and product_type = p_product_type
    for update;

    select id into v_package_id
    from public.public_document_credit_packages
    where identity_fingerprint = p_identity_fingerprint
      and product_type = p_product_type
      and credits_remaining > 0
      and expires_at > now()
    order by expires_at, created_at, id
    limit 1
    for update;

    select coalesce(sum(credits_remaining), 0)::integer into v_paid_remaining
    from public.public_document_credit_packages
    where identity_fingerprint = p_identity_fingerprint
      and product_type = p_product_type
      and credits_remaining > 0
      and expires_at > now();
  end if;

  if v_package_id is null then
    return jsonb_build_object(
      'allowed', false,
      'free_remaining', greatest(v_free_allowance - v_free_used, 0),
      'paid_remaining', v_paid_remaining
    );
  end if;

  update public.public_document_credit_packages
  set credits_remaining = credits_remaining - 1
  where id = v_package_id;
  update public.public_document_entitlements
  set paid_remaining = greatest(paid_remaining - 1, 0), updated_at = now()
  where id = v_entitlement_id;

  if coalesce(v_linking_enabled, false) then
    select coalesce(sum(credit_package.credits_remaining), 0)::integer
    into v_paid_remaining
    from public.public_document_identity_group_memberships membership
    join public.public_document_credit_packages credit_package
      on credit_package.identity_fingerprint = membership.identity_fingerprint
     and credit_package.product_type = p_product_type
    where membership.group_id = v_group_id
      and membership.status = 'active'
      and credit_package.credits_remaining > 0
      and credit_package.expires_at > now();
  else
    select coalesce(sum(credits_remaining), 0)::integer into v_paid_remaining
    from public.public_document_credit_packages
    where identity_fingerprint = p_identity_fingerprint
      and product_type = p_product_type
      and credits_remaining > 0
      and expires_at > now();
  end if;

  return jsonb_build_object(
    'allowed', true,
    'free_remaining', greatest(v_free_allowance - v_free_used, 0),
    'paid_remaining', v_paid_remaining,
    'remaining', greatest(v_free_allowance - v_free_used, 0) + v_paid_remaining,
    'supplying_entitlement_id', v_entitlement_id,
    'supplying_package_id', v_package_id,
    'credit_type', 'paid'
  );
end;
$$;

create or replace function public.grant_public_document_package(
  p_identity_fingerprint text,
  p_product_type text,
  p_payment_reference text,
  p_amount_kobo integer,
  p_credits integer
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_free_allowance integer := 1;
  v_payment_id uuid;
  v_row public.public_document_entitlements;
  v_paid_remaining integer := 0;
begin
  if p_product_type not in ('receipt', 'tenancy_agreement')
     or p_amount_kobo <= 0 or p_credits <= 0 then
    raise exception 'Invalid public document package';
  end if;

  insert into public.public_document_payments (
    identity_fingerprint, product_type, payment_reference, amount_kobo, credits_granted
  ) values (
    p_identity_fingerprint, p_product_type, p_payment_reference, p_amount_kobo, p_credits
  )
  on conflict (payment_reference) do nothing
  returning id into v_payment_id;

  insert into public.public_document_entitlements
    (identity_fingerprint, product_type, free_allowance)
  values (p_identity_fingerprint, p_product_type, v_free_allowance)
  on conflict (identity_fingerprint, product_type) do nothing;

  if v_payment_id is not null then
    insert into public.public_document_credit_packages (
      identity_fingerprint, product_type, payment_reference,
      credits_granted, credits_remaining, expires_at
    ) values (
      p_identity_fingerprint, p_product_type, p_payment_reference,
      p_credits, p_credits, now() + interval '1 month'
    );
    update public.public_document_entitlements
    set paid_remaining = paid_remaining + p_credits,
        total_paid_purchased = total_paid_purchased + p_credits,
        updated_at = now()
    where identity_fingerprint = p_identity_fingerprint
      and product_type = p_product_type;
  end if;

  select * into v_row
  from public.public_document_entitlements
  where identity_fingerprint = p_identity_fingerprint
    and product_type = p_product_type;
  select coalesce(sum(credits_remaining), 0)::integer into v_paid_remaining
  from public.public_document_credit_packages
  where identity_fingerprint = p_identity_fingerprint
    and product_type = p_product_type
    and credits_remaining > 0
    and expires_at > now();

  return jsonb_build_object(
    'granted', v_payment_id is not null,
    'free_remaining', greatest(v_free_allowance - v_row.free_used, 0),
    'paid_remaining', v_paid_remaining,
    'remaining', greatest(v_free_allowance - v_row.free_used, 0) + v_paid_remaining
  );
end;
$$;

drop function if exists public.release_exact_public_document_credit(uuid, text, text);

create function public.release_exact_public_document_credit(
  p_entitlement_id uuid,
  p_product_type text,
  p_credit_type text,
  p_package_id uuid
)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_identity_fingerprint text;
begin
  if p_product_type not in ('receipt', 'tenancy_agreement') then
    raise exception 'Unsupported public document product';
  end if;
  if p_credit_type not in ('free', 'paid') then
    raise exception 'Unsupported public document credit type';
  end if;

  if p_credit_type = 'free' then
    update public.public_document_entitlements
    set free_used = free_used - 1, updated_at = now()
    where id = p_entitlement_id
      and product_type = p_product_type
      and free_used > 0;
    return found;
  end if;

  if p_package_id is null then
    return false;
  end if;

  select identity_fingerprint into v_identity_fingerprint
  from public.public_document_credit_packages
  where id = p_package_id
    and product_type = p_product_type
    and expires_at > now()
  for update;
  if not found then return false; end if;

  update public.public_document_credit_packages
  set credits_remaining = credits_remaining + 1
  where id = p_package_id;
  update public.public_document_entitlements
  set paid_remaining = paid_remaining + 1, updated_at = now()
  where id = p_entitlement_id
    and identity_fingerprint = v_identity_fingerprint
    and product_type = p_product_type;
  if not found then
    raise exception 'Document entitlement for the consumed credit was not found';
  end if;
  return true;
end;
$$;

revoke all on function public.consume_public_document_credit_with_identity(
  text, text, text, text, text
) from public, anon, authenticated;
grant execute on function public.consume_public_document_credit_with_identity(
  text, text, text, text, text
) to service_role;
revoke all on function public.consume_linked_public_document_credit(
  text, text, text, text, text, text, text
) from public, anon, authenticated;
grant execute on function public.consume_linked_public_document_credit(
  text, text, text, text, text, text, text
) to service_role;
revoke all on function public.consume_configured_paid_public_document_credit(
  text, text, text, text, text, text, text
) from public, anon, authenticated;
grant execute on function public.consume_configured_paid_public_document_credit(
  text, text, text, text, text, text, text
) to service_role;
revoke all on function public.grant_public_document_package(
  text, text, text, integer, integer
) from public, anon, authenticated;
grant execute on function public.grant_public_document_package(
  text, text, text, integer, integer
) to service_role;
revoke all on function public.release_exact_public_document_credit(
  uuid, text, text, uuid
) from public, anon, authenticated;
grant execute on function public.release_exact_public_document_credit(
  uuid, text, text, uuid
) to service_role;

notify pgrst, 'reload schema';
commit;
