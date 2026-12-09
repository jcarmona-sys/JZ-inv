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
  const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers })
  if (request.method === 'OPTIONS') return new Response(null, { headers })
  if (request.method !== 'POST') return reply({ error: 'Método no permitido.' }, 405)

  try {
    const token = request.headers.get('Authorization')?.replace(/^Bearer\s+/i, '')
    const url = Deno.env.get('SUPABASE_URL')!
    const publishableKey = Deno.env.get('SUPABASE_ANON_KEY') ?? JSON.parse(Deno.env.get('SUPABASE_PUBLISHABLE_KEYS') ?? '{}').default
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
    if (!token || !url || !publishableKey || !serviceKey) return reply({ error: 'Inicia sesión para continuar.' }, 401)

    const authClient = createClient(url, publishableKey, { auth: { persistSession: false, autoRefreshToken: false } })
    const service = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } })
    const { data: { user }, error: authError } = await authClient.auth.getUser(token)
    if (authError || !user) return reply({ error: 'La sesión no es válida.' }, 401)
    const { data: admin, error: adminError } = await service.from('admin_users').select('user_id')
      .eq('user_id', user.id).eq('active', true).maybeSingle()
    if (adminError) throw adminError
    if (!admin) return reply({ error: 'Esta cuenta no tiene acceso al escáner.' }, 403)

    const body = await request.json()
    let guestId = typeof body.guestId === 'string' ? body.guestId : ''
    if (!guestId && typeof body.token === 'string' && /^[A-Za-z0-9_-]{43}$/.test(body.token)) {
      const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(body.token))
      const { data: guest, error } = await service.from('guests').select('id')
        .eq('token_hash', hex(new Uint8Array(digest))).maybeSingle()
      if (error) throw error
      guestId = guest?.id ?? ''
    }
    if (!/^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(guestId)) return reply({ status: 'invalid' })

    const { data, error } = await service.rpc('record_guest_check_in', { p_guest_id: guestId, p_checked_by: user.id })
    if (error) throw error
    return reply(data)
  } catch (error) {
    console.error('check-in failed', error instanceof Error ? error.message : 'unknown error')
    return reply({ error: 'No se pudo registrar la asistencia.' }, 500)
  }
})
