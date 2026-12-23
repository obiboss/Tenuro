-- Run ONLY against a new disposable database, never the application database.
\set ON_ERROR_STOP on
create role anon; create role authenticated; create role service_role;
create extension pgcrypto;
create table public_generated_receipts(landlord_full_name text, landlord_phone_number text, property_address text, generation_completed_at timestamptz);
create table public_generated_agreements(landlord_full_name text, landlord_phone_number text, property_address text, generation_completed_at timestamptz);
create table public_document_payments(identity_fingerprint text, product_type text, amount_kobo bigint, created_at timestamptz);
create table public_document_entitlements(identity_fingerprint text, product_type text, free_used int, free_allowance int, paid_remaining int, total_paid_purchased int);
create function fp(n text) returns text language sql as $$select encode(digest(lower(n)||chr(31)||'111'||chr(31)||'house','sha256'),'hex')$$;
insert into public_generated_receipts values
 ('Heavy','111','house','2026-01-01T12:00:00+01:00'),
 ('Heavy','111','house','2026-01-01T13:00:00+01:00'),
 ('Fresh','111','house','2026-01-02T22:00:00+01:00'),
 ('Old','111','house','2025-12-01T12:00:00+01:00'),
 ('Excluded boundary','111','house','2026-01-03T00:00:00+01:00');
insert into public_document_entitlements values (fp('Heavy'),'receipt',0,1,0,2),(fp('Fresh'),'receipt',1,1,0,0);
\ir ../supabase/migrations/20261219000000_admin_free_tools_filters.sql
do $$declare r jsonb;begin
 r:=get_platform_admin_free_tools_filtered(30,'receipt',1,10,null,'{}','2026-01-01','2026-01-02','top');
 if (r->>'top_users_total')::int<>2 or r#>>'{top_users,0,landlord_name}'<>'Heavy' then raise exception 'Top ranking/date bounds failed: %',r; end if;
 r:=get_platform_admin_free_tools_filtered(30,'receipt',1,10,null,'{}','2026-01-01','2026-01-02','recent');
 if r#>>'{top_users,0,landlord_name}'<>'Fresh' then raise exception 'Recent ranking failed'; end if;
 r:=get_platform_admin_free_tools_filtered(30,'receipt',1,10,null,'{}','2026-01-01','2026-01-02','exhausted');
 if (r->>'top_users_total')::int<>1 or r#>>'{top_users,0,landlord_name}'<>'Fresh' then raise exception 'Exhausted filter failed'; end if;
 r:=get_platform_admin_free_tools_filtered(30,'receipt',1,10,null,'{}','2026-01-01','2026-01-01','recent');
 if (r->>'top_users_total')::int<>1 then raise exception 'Single-day date range failed'; end if;
 r:=get_platform_admin_free_tools_filtered(30,'receipt',1,10,null,array[fp('Fresh')],'2026-01-01','2026-01-02','recent');
 if (r->>'top_users_total')::int<>1 then raise exception 'Excluded identity failed'; end if;
 r:=get_platform_admin_free_tools_filtered(30,'receipt',2,1,null,'{}','2026-01-01','2026-01-02','recent');
 if (r->>'top_users_total')::int<>2 or r#>>'{top_users,0,landlord_name}'<>'Heavy' then raise exception 'Pagination failed'; end if;
end$$;
select 'PASS: custom Lagos dates, old-event exclusion, ranking, exhausted filter, pagination and excluded identities' as result;
