-- JZ-inv private guest register. No guest table is exposed through the public Data API.
create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;

create sequence if not exists public.guest_folio_seq start 1;

create table if not exists public.admin_users (
  user_id uuid primary key references auth.users(id) on delete cascade,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.event_tables (
  id uuid primary key default gen_random_uuid(),
  label text not null unique check (char_length(trim(label)) between 1 and 60),
  capacity integer not null check (capacity between 1 and 60),
  created_at timestamptz not null default now()
);

create table if not exists public.guests (
  id uuid primary key default gen_random_uuid(),
  folio text not null unique,
  first_name text not null check (char_length(trim(first_name)) between 1 and 100),
  last_name text check (last_name is null or char_length(trim(last_name)) <= 100),
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  token_ciphertext text not null,
  party_size integer not null default 1 check (party_size between 1 and 20),
  table_id uuid references public.event_tables(id) on delete set null,
  status text not null default 'active' check (status in ('active', 'revoked')),
  notes text check (notes is null or char_length(notes) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.attendance (
  id uuid primary key default gen_random_uuid(),
  guest_id uuid not null unique references public.guests(id) on delete restrict,
  checked_by uuid not null references public.admin_users(user_id) on delete restrict,
  checked_in_at timestamptz not null default now()
);

create index if not exists guests_name_idx on public.guests using btree (lower(first_name), lower(coalesce(last_name, '')));
create index if not exists guests_table_idx on public.guests(table_id) where status = 'active';
create index if not exists guests_status_idx on public.guests(status);

create or replace function public.assign_guest_folio()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if new.folio is null or new.folio = '' then
    new.folio := 'JZ-' || lpad(nextval('public.guest_folio_seq')::text, 3, '0');
  end if;
  return new;
end;
$$;

drop trigger if exists guests_assign_folio on public.guests;
create trigger guests_assign_folio before insert on public.guests
for each row execute function public.assign_guest_folio();

create or replace function public.touch_updated_at()
returns trigger language plpgsql set search_path = public, pg_temp as $$
begin new.updated_at := now(); return new; end;
$$;

drop trigger if exists guests_touch_updated_at on public.guests;
create trigger guests_touch_updated_at before update on public.guests
for each row execute function public.touch_updated_at();

-- Public bearer-link lookup returns only the data required to display one active invitation.
create or replace function public.lookup_invitation(p_token_hash_hex text)
returns table (folio text, first_name text, last_name text, party_size integer, table_label text)
language sql stable security definer
set search_path = public, pg_temp
as $$
  select g.folio, g.first_name, g.last_name, g.party_size, t.label
  from public.guests g
  left join public.event_tables t on t.id = g.table_id
  where g.status = 'active'
    and p_token_hash_hex ~ '^[0-9a-f]{64}$'
    and g.token_hash = p_token_hash_hex
  limit 1;
$$;

-- Group assignment is serialized per table and checks total authorized seats atomically.
create or replace function public.assign_guests_to_table(p_guest_ids uuid[], p_table_id uuid)
returns void
language plpgsql security definer
set search_path = public, pg_temp
as $$
declare
  v_capacity integer;
  v_existing integer := 0;
  v_selected integer := 0;
  v_count integer := 0;
  v_guest record;
begin
  if p_guest_ids is null or cardinality(p_guest_ids) = 0 then
    raise exception 'Selecciona al menos un pase.' using errcode = '22023';
  end if;
  if (select count(distinct item) from unnest(p_guest_ids) as ids(item)) <> cardinality(p_guest_ids) then
    raise exception 'La selección contiene duplicados.' using errcode = '22023';
  end if;

  if p_table_id is not null then
    select capacity into v_capacity from public.event_tables where id = p_table_id for update;
    if not found then raise exception 'La mesa no existe.' using errcode = 'P0002'; end if;
  end if;

  for v_guest in
    select id, party_size from public.guests
    where id = any(p_guest_ids) and status = 'active'
    for update
  loop
    v_count := v_count + 1;
    v_selected := v_selected + v_guest.party_size;
  end loop;

  if v_count <> cardinality(p_guest_ids) then
    raise exception 'Un pase seleccionado no existe o está revocado.' using errcode = 'P0002';
  end if;

  if p_table_id is not null then
    select coalesce(sum(party_size), 0)::integer into v_existing
    from public.guests
    where table_id = p_table_id and status = 'active' and not (id = any(p_guest_ids));
    if v_existing + v_selected > v_capacity then
      raise exception 'La mesa no tiene capacidad suficiente.' using errcode = '23514';
    end if;
  end if;

  update public.guests set table_id = p_table_id where id = any(p_guest_ids) and status = 'active';
end;
$$;

create or replace function public.update_event_table_capacity(p_table_id uuid, p_capacity integer)
returns void
language plpgsql security definer
set search_path = public, pg_temp
as $$
declare
  v_used integer;
begin
  if p_capacity < 1 or p_capacity > 60 then raise exception 'Capacidad fuera de rango.' using errcode = '22023'; end if;
  perform 1 from public.event_tables where id = p_table_id for update;
  if not found then raise exception 'La mesa no existe.' using errcode = 'P0002'; end if;
  select coalesce(sum(party_size), 0)::integer into v_used from public.guests where table_id = p_table_id and status = 'active';
  if p_capacity < v_used then raise exception 'La capacidad no puede ser menor a los lugares ya asignados.' using errcode = '23514'; end if;
  update public.event_tables set capacity = p_capacity where id = p_table_id;
end;
$$;

create or replace function public.update_guest_details(
  p_guest_id uuid, p_first_name text, p_last_name text, p_party_size integer, p_table_id uuid, p_notes text
)
returns void
language plpgsql security definer
set search_path = public, pg_temp
as $$
declare
  v_guest public.guests%rowtype;
  v_capacity integer;
  v_existing integer := 0;
begin
  if p_party_size < 1 or p_party_size > 20 then raise exception 'El número de lugares debe estar entre 1 y 20.' using errcode = '22023'; end if;
  select * into v_guest from public.guests where id = p_guest_id for update;
  if not found then raise exception 'El pase no existe.' using errcode = 'P0002'; end if;

  if v_guest.status = 'active' and p_table_id is not null then
    select capacity into v_capacity from public.event_tables where id = p_table_id for update;
    if not found then raise exception 'La mesa no existe.' using errcode = 'P0002'; end if;
    select coalesce(sum(party_size), 0)::integer into v_existing from public.guests
      where table_id = p_table_id and status = 'active' and id <> p_guest_id;
    if v_existing + p_party_size > v_capacity then
      raise exception 'La mesa no tiene capacidad suficiente.' using errcode = '23514';
    end if;
  end if;

  update public.guests set first_name = p_first_name, last_name = p_last_name,
    party_size = p_party_size, table_id = p_table_id, notes = p_notes
  where id = p_guest_id;
end;
$$;

create or replace function public.set_guest_status(p_guest_id uuid, p_status text)
returns void
language plpgsql security definer
set search_path = public, pg_temp
as $$
declare
  v_guest public.guests%rowtype;
  v_capacity integer;
  v_used integer;
begin
  if p_status not in ('active', 'revoked') then raise exception 'Estado de pase no válido.' using errcode = '22023'; end if;
  select * into v_guest from public.guests where id = p_guest_id for update;
  if not found then raise exception 'El pase no existe.' using errcode = 'P0002'; end if;
  if p_status = 'active' and v_guest.status = 'revoked' and v_guest.table_id is not null then
    select capacity into v_capacity from public.event_tables where id = v_guest.table_id for update;
    if found then
      select coalesce(sum(party_size), 0)::integer into v_used from public.guests
        where table_id = v_guest.table_id and status = 'active' and id <> p_guest_id;
      if v_used + v_guest.party_size > v_capacity then
        raise exception 'No hay suficiente capacidad en la mesa para restaurar este pase.' using errcode = '23514';
      end if;
    end if;
  end if;
  update public.guests set status = p_status where id = p_guest_id;
end;
$$;

-- One attendance row per invitation. The guest-row lock plus unique index prevents duplicate scans.
create or replace function public.record_guest_check_in(p_guest_id uuid, p_checked_by uuid)
returns jsonb
language plpgsql security definer
set search_path = public, pg_temp
as $$
declare
  v_guest public.guests%rowtype;
  v_table text;
  v_checked timestamptz;
begin
  select * into v_guest from public.guests where id = p_guest_id for update;
  if not found then return jsonb_build_object('status', 'invalid'); end if;
  if v_guest.status <> 'active' then return jsonb_build_object('status', 'revoked', 'folio', v_guest.folio); end if;

  select checked_in_at into v_checked from public.attendance where guest_id = p_guest_id;
  if found then
    select label into v_table from public.event_tables where id = v_guest.table_id;
    return jsonb_build_object('status', 'duplicate', 'folio', v_guest.folio,
      'name', trim(v_guest.first_name || ' ' || coalesce(v_guest.last_name, '')),
      'partySize', v_guest.party_size, 'table', v_table, 'checkedInAt', v_checked);
  end if;

  insert into public.attendance(guest_id, checked_by) values (p_guest_id, p_checked_by)
  on conflict (guest_id) do nothing returning checked_in_at into v_checked;
  select label into v_table from public.event_tables where id = v_guest.table_id;
  return jsonb_build_object('status', 'registered', 'folio', v_guest.folio,
    'name', trim(v_guest.first_name || ' ' || coalesce(v_guest.last_name, '')),
    'partySize', v_guest.party_size, 'table', v_table, 'checkedInAt', v_checked);
end;
$$;

alter table public.admin_users enable row level security;
alter table public.event_tables enable row level security;
alter table public.guests enable row level security;
alter table public.attendance enable row level security;

-- The browser can call only the narrowly scoped public lookup. Admin CRUD uses authenticated
-- Edge Functions; no direct table grants are given to anon or authenticated roles.
revoke all on public.admin_users, public.event_tables, public.guests, public.attendance from public, anon, authenticated;
grant all on public.admin_users, public.event_tables, public.guests, public.attendance to service_role;
revoke all on sequence public.guest_folio_seq from public, anon, authenticated;
grant usage, select on sequence public.guest_folio_seq to service_role;

revoke all on function public.lookup_invitation(text) from public;
grant execute on function public.lookup_invitation(text) to anon, authenticated;
revoke all on function public.assign_guests_to_table(uuid[], uuid) from public, anon, authenticated;
revoke all on function public.update_event_table_capacity(uuid, integer) from public, anon, authenticated;
revoke all on function public.update_guest_details(uuid, text, text, integer, uuid, text) from public, anon, authenticated;
revoke all on function public.set_guest_status(uuid, text) from public, anon, authenticated;
revoke all on function public.record_guest_check_in(uuid, uuid) from public, anon, authenticated;
grant execute on function public.assign_guests_to_table(uuid[], uuid) to service_role;
grant execute on function public.update_event_table_capacity(uuid, integer) to service_role;
grant execute on function public.update_guest_details(uuid, text, text, integer, uuid, text) to service_role;
grant execute on function public.set_guest_status(uuid, text) to service_role;
grant execute on function public.record_guest_check_in(uuid, uuid) to service_role;
