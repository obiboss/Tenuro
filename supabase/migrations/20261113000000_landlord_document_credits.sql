begin;

create table if not exists public.landlord_document_entitlements (
  landlord_id uuid not null references public.profiles(id) on delete cascade,
  product_type text not null check (product_type in ('receipt', 'tenancy_agreement')),
  free_used boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (landlord_id, product_type)
);

create table if not exists public.landlord_document_credit_packages (
  id uuid primary key default gen_random_uuid(),
  landlord_id uuid not null references public.profiles(id) on delete cascade,
  product_type text not null check (product_type in ('receipt', 'tenancy_agreement')),
  payment_reference text not null unique,
  amount_kobo integer not null check (amount_kobo > 0),
  credits_granted integer not null check (credits_granted > 0),
  credits_remaining integer not null check (credits_remaining >= 0),
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

create table if not exists public.landlord_document_credit_usage (
  id uuid primary key default gen_random_uuid(),
  landlord_id uuid not null references public.profiles(id) on delete cascade,
  product_type text not null check (product_type in ('receipt', 'tenancy_agreement')),
  workflow_key text not null,
  credit_type text not null check (credit_type in ('free', 'paid')),
  package_id uuid references public.landlord_document_credit_packages(id),
  status text not null default 'consumed' check (status in ('consumed', 'released')),
  created_at timestamptz not null default now(),
  unique (landlord_id, product_type, workflow_key)
);

create table if not exists public.landlord_document_payment_intents (
  reference text primary key,
  landlord_id uuid not null references public.profiles(id) on delete cascade,
  product_type text not null check (product_type in ('receipt', 'tenancy_agreement')),
  expected_amount_kobo integer not null check (expected_amount_kobo > 0),
  credit_count integer not null check (credit_count > 0),
  currency text not null default 'NGN' check (currency = 'NGN'),
  status text not null default 'pending' check (status in ('pending', 'verified', 'failed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists landlord_document_credit_packages_active_idx
  on public.landlord_document_credit_packages (landlord_id, product_type, expires_at)
  where credits_remaining > 0;
create index if not exists landlord_document_payment_intents_owner_idx
  on public.landlord_document_payment_intents (landlord_id, created_at desc);

alter table public.landlord_document_entitlements enable row level security;
alter table public.landlord_document_entitlements force row level security;
alter table public.landlord_document_credit_packages enable row level security;
alter table public.landlord_document_credit_packages force row level security;
alter table public.landlord_document_credit_usage enable row level security;
alter table public.landlord_document_credit_usage force row level security;
alter table public.landlord_document_payment_intents enable row level security;
alter table public.landlord_document_payment_intents force row level security;
revoke all on public.landlord_document_entitlements,
  public.landlord_document_credit_packages,
  public.landlord_document_credit_usage,
  public.landlord_document_payment_intents from public, anon, authenticated;
grant all on public.landlord_document_entitlements,
  public.landlord_document_credit_packages,
  public.landlord_document_credit_usage,
  public.landlord_document_payment_intents to service_role;

create or replace function public.consume_landlord_document_credit(
  p_landlord_id uuid,
  p_product_type text,
  p_workflow_key text
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_usage public.landlord_document_credit_usage;
  v_package_id uuid;
  v_free_remaining integer;
  v_paid_remaining integer;
begin
  if p_product_type not in ('receipt', 'tenancy_agreement') or p_workflow_key = '' then
    raise exception 'Invalid landlord document credit request';
  end if;

  perform pg_advisory_xact_lock(hashtext(
    'landlord-document-credit:' || p_landlord_id::text || ':' || p_product_type
  ));

  select * into v_usage
  from public.landlord_document_credit_usage
  where landlord_id = p_landlord_id
    and product_type = p_product_type
    and workflow_key = p_workflow_key
  for update;

  if found and v_usage.status = 'consumed' then
    select coalesce(sum(credits_remaining), 0) into v_paid_remaining
    from public.landlord_document_credit_packages
    where landlord_id = p_landlord_id and product_type = p_product_type
      and expires_at > now();
    select case when free_used then 0 else 1 end into v_free_remaining
    from public.landlord_document_entitlements
    where landlord_id = p_landlord_id and product_type = p_product_type;
    return jsonb_build_object('allowed', true, 'credit_type', v_usage.credit_type,
      'package_id', v_usage.package_id, 'free_remaining', coalesce(v_free_remaining, 1),
      'paid_remaining', coalesce(v_paid_remaining, 0), 'replay', true);
  end if;

  insert into public.landlord_document_entitlements (landlord_id, product_type)
  values (p_landlord_id, p_product_type)
  on conflict (landlord_id, product_type) do nothing;

  if exists (
    select 1 from public.landlord_document_entitlements
    where landlord_id = p_landlord_id and product_type = p_product_type and not free_used
  ) then
    update public.landlord_document_entitlements
    set free_used = true, updated_at = now()
    where landlord_id = p_landlord_id and product_type = p_product_type;
    insert into public.landlord_document_credit_usage
      (landlord_id, product_type, workflow_key, credit_type, package_id, status)
    values (p_landlord_id, p_product_type, p_workflow_key, 'free', null, 'consumed')
    on conflict (landlord_id, product_type, workflow_key) do update
      set credit_type = 'free', package_id = null, status = 'consumed';
  else
    select id into v_package_id
    from public.landlord_document_credit_packages
    where landlord_id = p_landlord_id and product_type = p_product_type
      and expires_at > now() and credits_remaining > 0
    order by expires_at, created_at, id
    limit 1
    for update;

    if v_package_id is null then
      select case when free_used then 0 else 1 end into v_free_remaining
      from public.landlord_document_entitlements
      where landlord_id = p_landlord_id and product_type = p_product_type;
      select coalesce(sum(credits_remaining), 0) into v_paid_remaining
      from public.landlord_document_credit_packages
      where landlord_id = p_landlord_id and product_type = p_product_type
        and expires_at > now();
      return jsonb_build_object('allowed', false,
        'free_remaining', coalesce(v_free_remaining, 0),
        'paid_remaining', coalesce(v_paid_remaining, 0));
    end if;

    update public.landlord_document_credit_packages
    set credits_remaining = credits_remaining - 1
    where id = v_package_id;
    insert into public.landlord_document_credit_usage
      (landlord_id, product_type, workflow_key, credit_type, package_id, status)
    values (p_landlord_id, p_product_type, p_workflow_key, 'paid', v_package_id, 'consumed')
    on conflict (landlord_id, product_type, workflow_key) do update
      set credit_type = 'paid', package_id = excluded.package_id, status = 'consumed';
  end if;

  select case when free_used then 0 else 1 end into v_free_remaining
  from public.landlord_document_entitlements
  where landlord_id = p_landlord_id and product_type = p_product_type;
  select coalesce(sum(credits_remaining), 0) into v_paid_remaining
  from public.landlord_document_credit_packages
  where landlord_id = p_landlord_id and product_type = p_product_type
    and expires_at > now();
  return jsonb_build_object('allowed', true, 'credit_type',
    case when v_package_id is null then 'free' else 'paid' end,
    'package_id', v_package_id, 'free_remaining', coalesce(v_free_remaining, 0),
    'paid_remaining', coalesce(v_paid_remaining, 0), 'replay', false);
end;
$$;

create or replace function public.release_landlord_document_credit(
  p_landlord_id uuid,
  p_product_type text,
  p_workflow_key text
)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_usage public.landlord_document_credit_usage;
begin
  perform pg_advisory_xact_lock(hashtext(
    'landlord-document-credit:' || p_landlord_id::text || ':' || p_product_type
  ));
  select * into v_usage from public.landlord_document_credit_usage
  where landlord_id = p_landlord_id and product_type = p_product_type
    and workflow_key = p_workflow_key and status = 'consumed'
  for update;
  if not found then return false; end if;

  if v_usage.credit_type = 'free' then
    update public.landlord_document_entitlements
    set free_used = false, updated_at = now()
    where landlord_id = p_landlord_id and product_type = p_product_type;
  elsif v_usage.package_id is not null then
    update public.landlord_document_credit_packages
    set credits_remaining = credits_remaining + 1
    where id = v_usage.package_id and expires_at > now();
  end if;

  update public.landlord_document_credit_usage set status = 'released' where id = v_usage.id;
  return true;
end;
$$;

create or replace function public.grant_landlord_document_package(
  p_landlord_id uuid,
  p_product_type text,
  p_payment_reference text,
  p_amount_kobo integer,
  p_credits integer
)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if p_product_type not in ('receipt', 'tenancy_agreement')
     or p_amount_kobo <= 0 or p_credits <= 0 then
    raise exception 'Invalid landlord document package';
  end if;
  insert into public.landlord_document_credit_packages
    (landlord_id, product_type, payment_reference, amount_kobo, credits_granted,
     credits_remaining, expires_at)
  values (p_landlord_id, p_product_type, p_payment_reference, p_amount_kobo,
     p_credits, p_credits, now() + interval '1 month')
  on conflict (payment_reference) do nothing;
  if found then return true; end if;
  return exists (
    select 1 from public.landlord_document_credit_packages
    where payment_reference = p_payment_reference
      and landlord_id = p_landlord_id
      and product_type = p_product_type
      and amount_kobo = p_amount_kobo
      and credits_granted = p_credits
  );
end;
$$;

revoke all on function public.consume_landlord_document_credit(uuid, text, text)
  from public, anon, authenticated;
revoke all on function public.release_landlord_document_credit(uuid, text, text)
  from public, anon, authenticated;
revoke all on function public.grant_landlord_document_package(uuid, text, text, integer, integer)
  from public, anon, authenticated;
grant execute on function public.consume_landlord_document_credit(uuid, text, text)
  to service_role;
grant execute on function public.release_landlord_document_credit(uuid, text, text)
  to service_role;
grant execute on function public.grant_landlord_document_package(uuid, text, text, integer, integer)
  to service_role;

notify pgrst, 'reload schema';
commit;
