create role anon;
create role authenticated;
create schema auth;
create function auth.uid() returns uuid language sql stable as
$$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
grant usage on schema auth to authenticated;
grant execute on function auth.uid() to authenticated;
create table units(id uuid primary key, status text, deleted_at timestamptz, updated_at timestamptz);
create table tenants(id uuid primary key, landlord_id uuid, unit_id uuid references units, onboarding_status text, deleted_at timestamptz);
create table tenancies(id uuid primary key, tenant_id uuid references tenants on delete restrict, unit_id uuid references units, tenancy_status text, deleted_at timestamptz, archived_at timestamptz);
create table existing_tenant_claims(id uuid primary key, landlord_id uuid, unit_id uuid references units, status text, deleted_at timestamptz, approved_tenant_id uuid references tenants, approved_tenancy_id uuid references tenancies, token_expires_at timestamptz);
create table notifications(id uuid primary key, tenant_id uuid references tenants on delete set null);
create table guarantors(id uuid primary key, tenant_id uuid references tenants on delete cascade);
create table tenant_activation_tokens(id uuid primary key, tenant_id uuid references tenants on delete cascade);
insert into units values ('00000000-0000-0000-0000-000000000001','reserved',null,now());
insert into tenants values
 ('00000000-0000-0000-0000-000000000011','00000000-0000-0000-0000-000000000101','00000000-0000-0000-0000-000000000001','submitted_for_landlord_review',null);
insert into guarantors values ('00000000-0000-0000-0000-000000000021','00000000-0000-0000-0000-000000000011');
insert into tenant_activation_tokens values ('00000000-0000-0000-0000-000000000031','00000000-0000-0000-0000-000000000011');
insert into notifications values ('00000000-0000-0000-0000-000000000041','00000000-0000-0000-0000-000000000011');
