import { createClient } from 'npm:@supabase/supabase-js@2'

const allowedOrigins = new Set([
  'https://jcarmona-sys.github.io',
  'http://127.0.0.1:8000',
  'http://localhost:8000',
])
const corsHeaders = (origin: string) => ({
  ...(allowedOrigins.has(origin) ? { 'Access-Control-Allow-Origin': origin } : {}),
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'no-store',
})

const hex = (bytes: Uint8Array) => [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('')

Deno.serve(async (request) => {
  const headers = corsHeaders(request.headers.get('Origin') ?? '')
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers })
  if (request.method === 'OPTIONS') return new Response(null, { headers })
  if (request.method !== 'POST') return json({ error: 'Método no permitido.' }, 405)

  try {
    const { token } = await request.json()
    if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(token)) {
      return json({ error: 'No encontramos un pase asociado con este enlace.' }, 404)
    }

    const url = Deno.env.get('SUPABASE_URL')!
    const publishableKey = Deno.env.get('SUPABASE_ANON_KEY')
      ?? JSON.parse(Deno.env.get('SUPABASE_PUBLISHABLE_KEYS') ?? '{}').default
    if (!url || !publishableKey) return json({ error: 'La consulta de pases aún no está configurada.' }, 503)

    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token))
    const supabase = createClient(url, publishableKey, { auth: { persistSession: false, autoRefreshToken: false } })
    const { data, error } = await supabase.rpc('lookup_invitation', { p_token_hash_hex: hex(new Uint8Array(digest)) })
    if (error) throw error
    const guest = Array.isArray(data) ? data[0] : null
    if (!guest) return json({ error: 'No encontramos un pase asociado con este enlace.' }, 404)

    return json({
      folio: guest.folio,
      name: [guest.first_name, guest.last_name].filter(Boolean).join(' '),
      seats: guest.party_size,
      table: guest.table_label ?? null,
      rsvpStatus: guest.rsvp_status,
      respondedAt: guest.rsvp_responded_at,
      rsvpOpen: guest.rsvp_open === true,
    })
  } catch (error) {
    console.error('invite-lookup failed', error instanceof Error ? error.message : 'unknown error')
    return json({ error: 'No se pudo consultar el pase. Intenta de nuevo más tarde.' }, 500)
  }
})
