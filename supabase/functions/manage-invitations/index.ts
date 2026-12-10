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
const base64url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '')
const base64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes))

function backend() {
  const url = Deno.env.get('SUPABASE_URL')
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  const publishableKey = Deno.env.get('SUPABASE_ANON_KEY') ?? JSON.parse(Deno.env.get('SUPABASE_PUBLISHABLE_KEYS') ?? '{}').default
  if (!url || !serviceKey || !publishableKey) throw new Error('Missing backend configuration')
  return {
    userClient: createClient(url, publishableKey, { auth: { persistSession: false, autoRefreshToken: false } }),
    adminClient: createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } }),
  }
}

async function requireAdmin(request: Request) {
  const token = request.headers.get('Authorization')?.replace(/^Bearer\s+/i, '')
  if (!token) throw Object.assign(new Error('Inicia sesión para continuar.'), { status: 401 })
  const { userClient, adminClient } = backend()
  const { data: { user }, error } = await userClient.auth.getUser(token)
  if (error || !user) throw Object.assign(new Error('La sesión no es válida.'), { status: 401 })
  const { data: admin, error: adminError } = await adminClient.from('admin_users')
    .select('user_id').eq('user_id', user.id).eq('active', true).maybeSingle()
  if (adminError) throw adminError
  if (!admin) throw Object.assign(new Error('Esta cuenta no tiene acceso administrativo.'), { status: 403 })
  return { adminClient, user }
}

function cleanText(value: unknown, max: number, required = false) {
  const text = typeof value === 'string' ? value.trim() : ''
  if ((required && !text) || text.length > max) throw Object.assign(new Error('Revisa los campos de texto.'), { status: 400 })
  return text || null
}

function cleanPartySize(value: unknown) {
  const number = Number(value)
  if (!Number.isInteger(number) || number < 1 || number > 20) {
    throw Object.assign(new Error('El número de lugares debe estar entre 1 y 20.'), { status: 400 })
  }
  return number
}

async function encryptToken(token: string) {
  const encodedKey = Deno.env.get('GUEST_TOKEN_ENCRYPTION_KEY') ?? ''
  let rawKey: Uint8Array
  try { rawKey = Uint8Array.from(atob(encodedKey), (char) => char.charCodeAt(0)) }
  catch { rawKey = new Uint8Array() }
  if (rawKey.length !== 32) throw new Error('GUEST_TOKEN_ENCRYPTION_KEY must be a base64-encoded 32-byte key')
  const key = await crypto.subtle.importKey('raw', rawKey, 'AES-GCM', false, ['encrypt'])
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const encrypted = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(token))
  return `${base64(iv)}.${base64(new Uint8Array(encrypted))}`
}

async function decryptToken(value: string) {
  const encodedKey = Deno.env.get('GUEST_TOKEN_ENCRYPTION_KEY') ?? ''
  const rawKey = Uint8Array.from(atob(encodedKey), (char) => char.charCodeAt(0))
  if (rawKey.length !== 32) throw new Error('La clave privada de cifrado no está configurada.')
  const [ivText, encryptedText] = value.split('.')
  const decode = (text: string) => Uint8Array.from(atob(text), (char) => char.charCodeAt(0))
  const key = await crypto.subtle.importKey('raw', rawKey, 'AES-GCM', false, ['decrypt'])
  const decrypted = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: decode(ivText) }, key, decode(encryptedText))
  return new TextDecoder().decode(decrypted)
}

Deno.serve(async (request) => {
  const headers = corsHeaders(request.headers.get('Origin') ?? '')
  const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers })
  if (request.method === 'OPTIONS') return new Response(null, { headers })
  if (request.method !== 'POST') return reply({ error: 'Método no permitido.' }, 405)

  try {
    const { adminClient, user } = await requireAdmin(request)
    const body = await request.json()
    const action = body?.action

    if (action === 'list_guests') {
      const { data, error } = await adminClient.from('guests')
        .select('id,folio,first_name,last_name,party_size,table_id,status,notes,created_at,rsvp_status,rsvp_responded_at,event_tables(label),attendance(checked_in_at)')
        .order('folio').limit(1000)
      if (error) throw error
      return reply({ guests: data ?? [] })
    }

    if (action === 'rsvp_settings') {
      if (body?.isOpen === undefined) {
        const { data, error } = await adminClient.from('rsvp_settings').select('is_open,closes_at').eq('id', 1).single()
        if (error) throw error
        return reply({ isOpen: data.is_open && (!data.closes_at || new Date(data.closes_at).getTime() > Date.now()), closesAt: data.closes_at })
      }
      if (typeof body.isOpen !== 'boolean') throw Object.assign(new Error('Estado de confirmación no válido.'), { status: 400 })
      const { data, error } = await adminClient.from('rsvp_settings').update({ is_open: body.isOpen, updated_at: new Date().toISOString() })
        .eq('id', 1).select('is_open,closes_at').single()
      if (error) throw error
      return reply({ isOpen: data.is_open, closesAt: data.closes_at })
    }

    if (action === 'update_rsvp') {
      const guestId = cleanText(body.guestId, 36, true)
      const rsvpStatus = cleanText(body.status, 20, true)
      const { data, error } = await adminClient.rpc('admin_update_guest_rsvp', { p_guest_id: guestId, p_status: rsvpStatus })
      if (error) throw error
      return reply({ guestId, status: data.status, respondedAt: data.respondedAt })
    }

    if (action === 'create_guest') {
      const firstName = cleanText(body.firstName, 100, true)
      const lastName = cleanText(body.lastName, 100)
      const notes = cleanText(body.notes, 500)
      const partySize = cleanPartySize(body.partySize ?? 1)
      const tableId = body.tableId ? cleanText(body.tableId, 36, true) : null
      const tokenBytes = crypto.getRandomValues(new Uint8Array(32))
      const token = base64url(tokenBytes)
      const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token))
      const { data, error } = await adminClient.from('guests').insert({
        first_name: firstName, last_name: lastName, party_size: partySize,
        notes, token_hash: hex(new Uint8Array(digest)), token_ciphertext: await encryptToken(token),
      }).select('id,folio,first_name,last_name,party_size,table_id,status,notes').single()
      if (error) throw error
      if (tableId) {
        const { error: assignError } = await adminClient.rpc('assign_guests_to_table', { p_guest_ids: [data.id], p_table_id: tableId })
        if (assignError) {
          await adminClient.from('guests').delete().eq('id', data.id)
          throw assignError
        }
        data.table_id = tableId
      }
      return reply({ guest: data, link: `https://jcarmona-sys.github.io/JZ-inv/?i=${token}` }, 201)
    }

    if (action === 'update_guest') {
      const id = cleanText(body.id, 36, true)
      const { error: updateError } = await adminClient.rpc('update_guest_details', {
        p_guest_id: id,
        p_first_name: cleanText(body.firstName, 100, true),
        p_last_name: cleanText(body.lastName, 100),
        p_party_size: cleanPartySize(body.partySize),
        p_table_id: body.tableId ? cleanText(body.tableId, 36, true) : null,
        p_notes: cleanText(body.notes, 500),
      })
      if (updateError) throw updateError
      const { data, error } = await adminClient.from('guests').select('id,folio,first_name,last_name,party_size,table_id,status,notes').eq('id', id)
        .single()
      if (error) throw error
      return reply({ guest: data })
    }

    if (action === 'revoke_guest' || action === 'restore_guest') {
      const id = cleanText(body.id, 36, true)
      const { error: statusError } = await adminClient.rpc('set_guest_status', { p_guest_id: id, p_status: action === 'revoke_guest' ? 'revoked' : 'active' })
      if (statusError) throw statusError
      const { data, error } = await adminClient.from('guests').select('id,folio,status').eq('id', id).single()
      if (error) throw error
      return reply({ guest: data })
    }

    if (action === 'get_link') {
      const id = cleanText(body.id, 36, true)
      const { data, error } = await adminClient.from('guests').select('id,folio,token_ciphertext')
        .eq('id', id).single()
      if (error) throw error
      const token = await decryptToken(data.token_ciphertext)
      return reply({ folio: data.folio, link: `https://jcarmona-sys.github.io/JZ-inv/?i=${token}` })
    }

    if (action === 'list_tables') {
      const { data, error } = await adminClient.from('event_tables').select('id,label,capacity')
        .eq('purpose', 'guest').order('label')
      if (error) throw error
      return reply({ tables: data ?? [] })
    }

    if (action === 'create_table') {
      const label = cleanText(body.label, 60, true)
      const capacity = Number(body.capacity)
      if (!Number.isInteger(capacity) || capacity < 1 || capacity > 60) throw Object.assign(new Error('Capacidad entre 1 y 60.'), { status: 400 })
      const { data, error } = await adminClient.from('event_tables').insert({ label, capacity }).select('id,label,capacity').single()
      if (error) throw error
      return reply({ table: data }, 201)
    }

    if (action === 'update_table') {
      const id = cleanText(body.id, 36, true)
      const { data: currentTable, error: tableError } = await adminClient.from('event_tables')
        .select('purpose').eq('id', id).maybeSingle()
      if (tableError) throw tableError
      if (!currentTable || currentTable.purpose !== 'guest') return reply({ error: 'Esta mesa no se puede editar desde el panel de invitados.' }, 409)
      const label = cleanText(body.label, 60, true)
      const capacity = Number(body.capacity)
      if (!Number.isInteger(capacity) || capacity < 1 || capacity > 60) throw Object.assign(new Error('Capacidad entre 1 y 60.'), { status: 400 })
      const { error: capacityError } = await adminClient.rpc('update_event_table_capacity', { p_table_id: id, p_capacity: capacity })
      if (capacityError) throw capacityError
      const { data, error } = await adminClient.from('event_tables').update({ label }).eq('id', id).select('id,label,capacity').single()
      if (error) throw error
      return reply({ table: data })
    }

    if (action === 'delete_table') {
      const id = cleanText(body.id, 36, true)
      const { data: currentTable, error: tableError } = await adminClient.from('event_tables')
        .select('purpose').eq('id', id).maybeSingle()
      if (tableError) throw tableError
      if (!currentTable || currentTable.purpose !== 'guest') return reply({ error: 'Esta mesa no se puede eliminar desde el panel de invitados.' }, 409)
      const { count, error: countError } = await adminClient.from('guests').select('id', { count: 'exact', head: true }).eq('table_id', id)
      if (countError) throw countError
      if (count) return reply({ error: 'Reasigna primero los pases de esta mesa.' }, 409)
      const { error } = await adminClient.from('event_tables').delete().eq('id', id)
      if (error) throw error
      return reply({ ok: true })
    }

    if (action === 'assign_table') {
      const ids = Array.isArray(body.guestIds) ? body.guestIds.filter((id: unknown) => typeof id === 'string') : []
      const tableId = body.tableId === null ? null : cleanText(body.tableId, 36, true)
      const { error } = await adminClient.rpc('assign_guests_to_table', { p_guest_ids: ids, p_table_id: tableId })
      if (error) throw error
      return reply({ ok: true, assigned: ids.length })
    }

    throw Object.assign(new Error('Acción desconocida.'), { status: 400 })
  } catch (error) {
    const status = Number((error as { status?: number })?.status) || 500
    console.error('manage-invitations failed', status, error instanceof Error ? error.message : 'unknown error')
    return reply({ error: status >= 500 ? 'No se pudo completar la operación.' : (error as Error).message }, status)
  }
})
