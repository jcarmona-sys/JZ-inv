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
  'Vary': 'Origin',
})
const hex = (bytes: Uint8Array) => [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('')

Deno.serve(async (request) => {
  const headers = corsHeaders(request.headers.get('Origin') ?? '')
  const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers })
  if (request.method === 'OPTIONS') return new Response(null, { headers })
  if (request.method !== 'POST') return reply({ error: 'Método no permitido.' }, 405)
  if (Number(request.headers.get('content-length') ?? 0) > 2048) return reply({ error: 'Solicitud no válida.' }, 413)

  try {
    const body = await request.json().catch(() => null)
    const token = body?.token
    const status = body?.status
    if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(token)
      || !['confirmed', 'declined'].includes(status)) {
      return reply({ error: 'No se pudo validar el enlace o la respuesta.' }, 400)
    }

    const url = Deno.env.get('SUPABASE_URL')
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
    if (!url || !serviceKey) return reply({ error: 'La confirmación todavía no está configurada.' }, 503)
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token))
    const service = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } })
    const { data, error } = await service.rpc('submit_invitation_rsvp', {
      p_token_hash_hex: hex(new Uint8Array(digest)),
      p_status: status,
    })
    if (error) throw error
    if (data?.status === 'invalid') return reply({ error: 'Este enlace no está activo.' }, 404)
    if (data?.status === 'closed') return reply({ error: 'El periodo de confirmación está cerrado.' }, 409)
    if (data?.status === 'rate_limited') return reply({ error: 'Se alcanzó el límite de cambios. Intenta más tarde.' }, 429)
    if (data?.status !== 'saved') return reply({ error: 'No se pudo guardar la respuesta.' }, 500)
    return reply({ status: data.rsvpStatus, respondedAt: data.respondedAt })
  } catch (error) {
    console.error('rsvp-response failed', error instanceof Error ? error.message : 'unknown error')
    return reply({ error: 'No se pudo guardar tu respuesta. Inténtalo de nuevo más tarde.' }, 500)
  }
})
