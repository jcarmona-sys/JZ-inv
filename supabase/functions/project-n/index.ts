import { createClient } from 'npm:@supabase/supabase-js@2'

const OPEN_AT = Date.parse('2026-12-12T19:00:00.000Z')
const allowedOrigins = new Set([
  'https://jcarmona-sys.github.io',
  'http://127.0.0.1:8000',
  'http://localhost:8000',
])

function headersFor(origin: string) {
  return {
    ...(allowedOrigins.has(origin) ? { 'Access-Control-Allow-Origin': origin } : {}),
    'Access-Control-Allow-Headers': 'authorization, apikey, content-type',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store, private, max-age=0',
    'Pragma': 'no-cache',
    'Vary': 'Origin',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
  }
}

function clients() {
  const url = Deno.env.get('SUPABASE_URL')
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  const publishableKey = Deno.env.get('SUPABASE_ANON_KEY')
    ?? JSON.parse(Deno.env.get('SUPABASE_PUBLISHABLE_KEYS') ?? '{}').default
  if (!url || !serviceKey || !publishableKey) throw new Error('backend_unavailable')
  return {
    auth: createClient(url, publishableKey, { auth: { persistSession: false, autoRefreshToken: false } }),
    service: createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } }),
  }
}

function total(rows: Array<{ party_size: number }>) {
  return rows.reduce((sum, row) => sum + Number(row.party_size || 0), 0)
}

Deno.serve(async (request) => {
  const headers = headersFor(request.headers.get('Origin') ?? '')
  const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers })
  if (request.method === 'OPTIONS') return new Response(null, { headers })

  const now = Date.now()
  if (request.method === 'GET') {
    return reply({ state: now >= OPEN_AT ? 'open' : 'locked', serverNow: now, opensAt: OPEN_AT })
  }
  if (request.method !== 'POST') return reply({ error: 'Método no permitido.' }, 405)
  if (Number(request.headers.get('content-length') ?? 0) > 2048) return reply({ error: 'Solicitud no válida.' }, 413)
  if (now < OPEN_AT) return reply({ state: 'locked', serverNow: now, opensAt: OPEN_AT }, 423)

  try {
    const accessToken = request.headers.get('Authorization')?.replace(/^Bearer\s+/i, '')
    if (!accessToken) return reply({ error: 'Inicia sesión para continuar.' }, 401)
    const { auth, service } = clients()
    const { data: { user }, error: authError } = await auth.auth.getUser(accessToken)
    if (authError || !user) return reply({ error: 'La sesión no es válida.' }, 401)

    const { data: permitted, error: permitError } = await service.from('project_n_access')
      .select('user_id').eq('user_id', user.id).eq('active', true).maybeSingle()
    if (permitError) throw permitError
    if (!permitted) return reply({ error: 'Esta cuenta no tiene acceso.' }, 403)

    const { data: admin, error: adminError } = await service.from('admin_users')
      .select('user_id').eq('user_id', user.id).eq('active', true).maybeSingle()
    if (adminError) throw adminError
    if (!admin) return reply({ error: 'Esta cuenta ya no está autorizada.' }, 403)

    const [guestResult, tableResult, principalResult, contentResult] = await Promise.all([
      service.from('guests').select('party_size,table_id,rsvp_status,status')
        .eq('status', 'active').limit(10000),
      service.from('event_tables').select('id,label,capacity,purpose').order('label').limit(250),
      service.from('project_n_principals').select('person_key,first_name,last_name,event_table_id').order('person_key'),
      service.from('project_n_content').select('payload').eq('id', 1).maybeSingle(),
    ])
    if (guestResult.error || tableResult.error || principalResult.error || contentResult.error) {
      throw new Error('private_snapshot_unavailable')
    }

    const guests = guestResult.data ?? []
    const tables = tableResult.data ?? []
    const principals = principalResult.data ?? []
    const content = contentResult.data?.payload
    if (!content || principals.length !== 2
      || !principals.some((person) => person.person_key === 'bride')
      || !principals.some((person) => person.person_key === 'groom')) {
      return reply({ error: 'La experiencia todavía no está disponible.' }, 503)
    }

    const active = guests.filter((guest) => guest.status === 'active')
    const confirmed = active.filter((guest) => guest.rsvp_status === 'confirmed')
    const declined = active.filter((guest) => guest.rsvp_status === 'declined')
    const pending = active.filter((guest) => guest.rsvp_status === 'pending')
    const occupiedByTable = new Map<string, number>()
    for (const guest of active) {
      if (guest.table_id) occupiedByTable.set(guest.table_id, (occupiedByTable.get(guest.table_id) ?? 0) + Number(guest.party_size || 0))
    }
    const principalByTable = new Map<string, number>()
    for (const person of principals) {
      principalByTable.set(person.event_table_id, (principalByTable.get(person.event_table_id) ?? 0) + 1)
    }

    return reply({
      state: 'open',
      serverNow: Date.now(),
      opensAt: OPEN_AT,
      content,
      principals: principals.map(({ person_key, first_name, last_name }) => ({
        role: person_key,
        name: [first_name, last_name].filter(Boolean).join(' '),
      })),
      overview: {
        guestInvitations: active.length,
        guestSeats: total(active),
        assignedGuestSeats: total(active.filter((guest) => guest.table_id)),
        confirmedInvitations: confirmed.length,
        confirmedSeats: total(confirmed),
        declinedInvitations: declined.length,
        pendingInvitations: pending.length,
        coupleMembers: principals.length,
        plannedPeople: total(active) + principals.length,
        tables: tables.map((table) => ({
          label: table.label,
          capacity: table.capacity,
          occupied: table.purpose === 'couple'
            ? principalByTable.get(table.id) ?? 0
            : occupiedByTable.get(table.id) ?? 0,
          purpose: table.purpose,
        })),
      },
    })
  } catch (error) {
    console.error('project-n snapshot failed', error instanceof Error ? error.name : 'unknown')
    return reply({ error: 'No se pudo cargar la información protegida.' }, 500)
  }
})
