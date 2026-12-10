with rsvp_tables as (
  select c.relname as table_name,
         c.relrowsecurity as rls_enabled,
         has_table_privilege('anon', c.oid, 'select') as anon_select,
         has_table_privilege('authenticated', c.oid, 'select') as authenticated_select,
         has_table_privilege('service_role', c.oid, 'select') as service_role_select
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public'
    and c.relname in ('guests', 'attendance', 'rsvp_settings', 'rsvp_rate_limits')
), rsvp_columns as (
  select column_name, is_nullable, column_default
  from information_schema.columns
  where table_schema = 'public' and table_name = 'guests'
    and column_name in ('rsvp_status', 'rsvp_responded_at')
), guest_columns as (
  select column_name, is_nullable, column_default, data_type
  from information_schema.columns
  where table_schema = 'public' and table_name = 'guests'
    and column_name in ('id', 'folio', 'first_name', 'last_name', 'party_size', 'table_id', 'status', 'notes', 'token_hash', 'token_ciphertext', 'created_at')
), settings as (
  select id, is_open, closes_at from public.rsvp_settings where id = 1
)
select jsonb_build_object(
  'tables', (select jsonb_agg(to_jsonb(t) order by table_name) from rsvp_tables t),
  'columns', (select jsonb_agg(to_jsonb(c) order by column_name) from rsvp_columns c),
  'guest_columns', (select jsonb_agg(to_jsonb(gc) order by column_name) from guest_columns gc),
  'settings', (select jsonb_agg(to_jsonb(s)) from settings s),
  'synthetic_test_rows', (select count(*) from public.guests where notes like 'SYNTHETIC-RSVP-E2E-%')
) as verification;
