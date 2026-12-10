-- RSVP for existing invitations. This migration adds columns and tables only;
-- it preserves guest tokens, tables, assignments, and historical check-ins.

alter table public.guests
  add column if not exists rsvp_status text not null default 'pending',
  add column if not exists rsvp_responded_at timestamptz;

do $$ begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.guests'::regclass
      and conname = 'guests_rsvp_status_valid'
  ) then
    alter table public.guests add constraint guests_rsvp_status_valid
      check (rsvp_status in ('pending', 'confirmed', 'declined'));
  end if;
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.guests'::regclass
      and conname = 'guests_rsvp_timestamp_consistent'
  ) then
    alter table public.guests add constraint guests_rsvp_timestamp_consistent
      check ((rsvp_status = 'pending' and rsvp_responded_at is null)
        or (rsvp_status in ('confirmed', 'declined') and rsvp_responded_at is not null));
  end if;
end $$;

create table if not exists public.rsvp_settings (
  id smallint primary key check (id = 1),
  is_open boolean not null default true,
  closes_at timestamptz,
  updated_at timestamptz not null default now()
);
insert into public.rsvp_settings (id, is_open) values (1, true)
on conflict (id) do nothing;

-- Bounded re-submissions per invitation. Rows contain no guest names or IPs.
create table if not exists public.rsvp_rate_limits (
  guest_id uuid primary key references public.guests(id) on delete cascade,
  window_started_at timestamptz not null default now(),
  attempts integer not null default 0 check (attempts >= 0)
);

alter table public.rsvp_settings enable row level security;
alter table public.rsvp_rate_limits enable row level security;
revoke all on public.rsvp_settings, public.rsvp_rate_limits from public, anon, authenticated;
grant all on public.rsvp_settings, public.rsvp_rate_limits to service_role;

-- Change the narrow lookup response to include only this invite's RSVP state.
drop function if exists public.lookup_invitation(text);
create function public.lookup_invitation(p_token_hash_hex text)
returns table (
  folio text,
  first_name text,
  last_name text,
  party_size integer,
  table_label text,
  rsvp_status text,
  rsvp_responded_at timestamptz,
  rsvp_open boolean
)
language sql stable security definer
set search_path = public, pg_temp
as $$
  select g.folio, g.first_name, g.last_name, g.party_size, t.label,
    g.rsvp_status, g.rsvp_responded_at,
    coalesce(s.is_open and (s.closes_at is null or s.closes_at > now()), false)
  from public.guests g
  left join public.event_tables t on t.id = g.table_id
  left join public.rsvp_settings s on s.id = 1
  where g.status = 'active'
    and p_token_hash_hex ~ '^[0-9a-f]{64}$'
    and g.token_hash = p_token_hash_hex
  limit 1;
$$;
revoke all on function public.lookup_invitation(text) from public;
grant execute on function public.lookup_invitation(text) to anon, authenticated;

-- The Edge Function calls this using the server-only service role. The
-- transaction locks the invite row and can only change the two RSVP fields.
create or replace function public.submit_invitation_rsvp(p_token_hash_hex text, p_status text)
returns jsonb
language plpgsql security definer
set search_path = public, pg_temp
as $$
declare
  v_guest public.guests%rowtype;
  v_open boolean;
  v_closes_at timestamptz;
  v_attempts integer;
  v_responded_at timestamptz;
begin
  if p_token_hash_hex is null or p_token_hash_hex !~ '^[0-9a-f]{64}$'
    or p_status not in ('confirmed', 'declined') then
    return jsonb_build_object('status', 'invalid');
  end if;

  select * into v_guest from public.guests
  where token_hash = p_token_hash_hex and status = 'active'
  for update;
  if not found then return jsonb_build_object('status', 'invalid'); end if;

  select is_open, closes_at into v_open, v_closes_at
  from public.rsvp_settings where id = 1;
  if not found or not v_open or (v_closes_at is not null and v_closes_at <= now()) then
    return jsonb_build_object('status', 'closed');
  end if;

  insert into public.rsvp_rate_limits as rl (guest_id, window_started_at, attempts)
  values (v_guest.id, now(), 1)
  on conflict (guest_id) do update set
    window_started_at = case when rl.window_started_at < now() - interval '1 hour' then now() else rl.window_started_at end,
    attempts = case when rl.window_started_at < now() - interval '1 hour' then 1 else rl.attempts + 1 end
  returning attempts into v_attempts;
  if v_attempts > 20 then return jsonb_build_object('status', 'rate_limited'); end if;

  update public.guests set rsvp_status = p_status, rsvp_responded_at = now()
  where id = v_guest.id returning rsvp_responded_at into v_responded_at;
  return jsonb_build_object('status', 'saved', 'rsvpStatus', p_status, 'respondedAt', v_responded_at);
end;
$$;
revoke all on function public.submit_invitation_rsvp(text, text) from public, anon, authenticated;
grant execute on function public.submit_invitation_rsvp(text, text) to service_role;

create or replace function public.admin_update_guest_rsvp(p_guest_id uuid, p_status text)
returns jsonb
language plpgsql security definer
set search_path = public, pg_temp
as $$
declare
  v_responded_at timestamptz;
begin
  if p_status not in ('pending', 'confirmed', 'declined') then
    raise exception 'Respuesta RSVP no válida.' using errcode = '22023';
  end if;
  update public.guests
  set rsvp_status = p_status,
      rsvp_responded_at = case when p_status = 'pending' then null else now() end
  where id = p_guest_id and status = 'active'
  returning rsvp_responded_at into v_responded_at;
  if not found then raise exception 'El invitado no existe o está inactivo.' using errcode = 'P0002'; end if;
  return jsonb_build_object('status', p_status, 'respondedAt', v_responded_at);
end;
$$;
revoke all on function public.admin_update_guest_rsvp(uuid, text) from public, anon, authenticated;
grant execute on function public.admin_update_guest_rsvp(uuid, text) to service_role;
