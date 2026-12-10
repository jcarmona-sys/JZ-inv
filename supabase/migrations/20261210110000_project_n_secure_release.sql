-- Isolated, server-gated private experience and a reserved event table.
-- Existing invitation rows, tokens, assignments, RSVP, and attendance remain intact.

alter table public.event_tables
  add column if not exists purpose text not null default 'guest';

do $$ begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.event_tables'::regclass
      and conname = 'event_tables_purpose_valid'
  ) then
    alter table public.event_tables add constraint event_tables_purpose_valid
      check (purpose in ('guest', 'couple'));
  end if;
end $$;

create table if not exists public.project_n_access (
  user_id uuid primary key references auth.users(id) on delete cascade,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.project_n_principals (
  person_key text primary key check (person_key in ('bride', 'groom')),
  first_name text not null check (char_length(trim(first_name)) between 1 and 100),
  last_name text not null check (char_length(trim(last_name)) between 1 and 100),
  event_table_id uuid not null references public.event_tables(id) on delete restrict,
  created_at timestamptz not null default now()
);

create table if not exists public.project_n_content (
  id smallint primary key check (id = 1),
  payload jsonb not null check (jsonb_typeof(payload) = 'object'),
  updated_at timestamptz not null default now()
);

alter table public.project_n_access enable row level security;
alter table public.project_n_principals enable row level security;
alter table public.project_n_content enable row level security;
revoke all on public.project_n_access, public.project_n_principals, public.project_n_content
  from public, anon, authenticated;
grant all on public.project_n_access, public.project_n_principals, public.project_n_content
  to service_role;

create or replace function public.assign_guests_to_table(p_guest_ids uuid[], p_table_id uuid)
returns void
language plpgsql security definer
set search_path = public, pg_temp
as $$
declare
  v_capacity integer;
  v_purpose text;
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
    select capacity, purpose into v_capacity, v_purpose
    from public.event_tables where id = p_table_id for update;
    if not found then raise exception 'La mesa no existe.' using errcode = 'P0002'; end if;
    if v_purpose <> 'guest' then
      raise exception 'La mesa reservada no admite asignaciones de invitados.' using errcode = '23514';
    end if;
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
  v_purpose text;
begin
  if p_capacity < 1 or p_capacity > 60 then raise exception 'Capacidad fuera de rango.' using errcode = '22023'; end if;
  select purpose into v_purpose from public.event_tables where id = p_table_id for update;
  if not found then raise exception 'La mesa no existe.' using errcode = 'P0002'; end if;
  if v_purpose <> 'guest' then raise exception 'La capacidad de la mesa reservada no se modifica aquí.' using errcode = '23514'; end if;
  select coalesce(sum(party_size), 0)::integer into v_used
  from public.guests where table_id = p_table_id and status = 'active';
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
  v_purpose text;
begin
  if p_party_size < 1 or p_party_size > 20 then raise exception 'El número de lugares debe estar entre 1 y 20.' using errcode = '22023'; end if;
  select * into v_guest from public.guests where id = p_guest_id for update;
  if not found then raise exception 'El pase no existe.' using errcode = 'P0002'; end if;

  if v_guest.status = 'active' and p_table_id is not null then
    select capacity, purpose into v_capacity, v_purpose
    from public.event_tables where id = p_table_id for update;
    if not found then raise exception 'La mesa no existe.' using errcode = 'P0002'; end if;
    if v_purpose <> 'guest' then raise exception 'La mesa reservada no admite asignaciones de invitados.' using errcode = '23514'; end if;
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
  v_purpose text;
begin
  if p_status not in ('active', 'revoked') then raise exception 'Estado de pase no válido.' using errcode = '22023'; end if;
  select * into v_guest from public.guests where id = p_guest_id for update;
  if not found then raise exception 'El pase no existe.' using errcode = 'P0002'; end if;
  if p_status = 'active' and v_guest.status = 'revoked' and v_guest.table_id is not null then
    select capacity, purpose into v_capacity, v_purpose
    from public.event_tables where id = v_guest.table_id for update;
    if found then
      if v_purpose <> 'guest' then raise exception 'La mesa reservada no admite asignaciones de invitados.' using errcode = '23514'; end if;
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

revoke all on function public.assign_guests_to_table(uuid[], uuid) from public, anon, authenticated;
revoke all on function public.update_event_table_capacity(uuid, integer) from public, anon, authenticated;
revoke all on function public.update_guest_details(uuid, text, text, integer, uuid, text) from public, anon, authenticated;
revoke all on function public.set_guest_status(uuid, text) from public, anon, authenticated;
grant execute on function public.assign_guests_to_table(uuid[], uuid) to service_role;
grant execute on function public.update_event_table_capacity(uuid, integer) to service_role;
grant execute on function public.update_guest_details(uuid, text, text, integer, uuid, text) to service_role;
grant execute on function public.set_guest_status(uuid, text) to service_role;
