import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL, supabaseConfigured } from './supabase-config.js?v=20261210-rsvp'

const $ = (id) => document.getElementById(id)
const state = { session: null, guests: [], tables: [], selected: new Set(), rsvpOpen: true }
const API_ROOT = SUPABASE_URL.replace(/\/+$/, '')
let pendingCsvRows = []

function escapeHtml(value = '') {
  return String(value).replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char])
}

function setStatus(id, message, kind = '') {
  const element = $(id)
  if (!element) return
  element.textContent = message
  element.dataset.kind = kind
}

async function requestJson(url, options = {}) {
  let response
  try { response = await fetch(url, options) }
  catch (error) {
    const endpoint = new URL(url).pathname.startsWith('/functions/') ? 'servicio de administración' : 'acceso'
    console.warn('[JZ-inv network failure]', { endpoint, name: error instanceof Error ? error.name : 'Error' })
    throw new Error(`No se pudo conectar con el ${endpoint}. Comprueba tu conexión e inténtalo de nuevo.`)
  }
  const contentType = response.headers.get('content-type') ?? ''
  const data = contentType.includes('json') ? await response.json().catch(() => null) : null
  if (!response.ok) {
    const code = String(data?.error_code ?? data?.error?.code ?? data?.code ?? '').toLowerCase()
    const serverMessage = [data?.message, data?.msg, data?.error_description, data?.error?.message]
      .find((value) => typeof value === 'string')?.toLowerCase() ?? ''
    console.warn('[JZ-inv API]', { status: response.status, code: code || undefined, json: !!data })
    if (code === 'email_not_confirmed' || serverMessage.includes('email not confirmed')) {
      throw new Error('El correo de administración aún no está confirmado. Revisa tu bandeja de entrada.')
    }
    if (code === 'invalid_credentials' || code === 'invalid_grant' || serverMessage.includes('invalid login credentials')) {
      throw new Error('El correo o la contraseña no coinciden. Revísalos e inténtalo de nuevo.')
    }
    if (code.includes('rate_limit') || response.status === 429) {
      throw new Error('Se realizaron varios intentos. Espera un momento antes de volver a iniciar sesión.')
    }
    if (code === 'user_banned' || code === 'user_locked') {
      throw new Error('El acceso está temporalmente bloqueado. Inténtalo más tarde o contacta a los novios.')
    }
    if (response.status === 400 && code) throw new Error('No fue posible completar el acceso. Revisa que la cuenta esté habilitada e inténtalo de nuevo.')
    if (response.status === 401) throw new Error('La sesión no fue aceptada. Vuelve a iniciar sesión.')
    if (response.status === 403) throw new Error('La cuenta inició sesión, pero no tiene permiso administrativo activo.')
    if (typeof data?.error === 'string' && data.error.length <= 220) throw new Error(data.error)
    throw new Error('No se pudo completar la solicitud. Inténtalo de nuevo en unos momentos.')
  }
  if (!data || typeof data !== 'object') throw new Error('No pudimos procesar la respuesta. Inténtalo de nuevo.')
  return data
}

async function refreshSession() {
  if (!state.session) throw new Error('Inicia sesión para continuar.')
  if (state.session.expiresAt - Date.now() > 60_000) return state.session.accessToken
  const data = await requestJson(`${API_ROOT}/auth/v1/token?grant_type=refresh_token`, {
    method: 'POST',
    headers: { apikey: SUPABASE_PUBLISHABLE_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({ refresh_token: state.session.refreshToken }),
  })
  state.session = { accessToken: data.access_token, refreshToken: data.refresh_token, expiresAt: Date.now() + data.expires_in * 1000 }
  return state.session.accessToken
}

async function functionCall(name, body) {
  const token = await refreshSession()
  return requestJson(`${API_ROOT}/functions/v1/${name}`, {
    method: 'POST',
    headers: { apikey: SUPABASE_PUBLISHABLE_KEY, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
}

async function signIn(email, password) {
  const data = await requestJson(`${API_ROOT}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: { apikey: SUPABASE_PUBLISHABLE_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  })
  state.session = { accessToken: data.access_token, refreshToken: data.refresh_token, expiresAt: Date.now() + data.expires_in * 1000 }
}

async function signOut() {
  if (state.session) {
    const token = state.session.accessToken
    fetch(`${API_ROOT}/auth/v1/logout`, { method: 'POST', headers: { apikey: SUPABASE_PUBLISHABLE_KEY, Authorization: `Bearer ${token}` } }).catch(() => {})
  }
  state.session = null
  state.guests = []
  state.tables = []
  $('admin-app').hidden = true
  $('login-panel').hidden = false
  $('login-password').value = ''
  setStatus('login-status', 'Cerraste sesión.')
}

async function getLink(guest) {
  const result = await functionCall('manage-invitations', { action: 'get_link', id: guest.id })
  const link = new URL(result.link)
  if (link.origin !== 'https://jcarmona-sys.github.io' || link.pathname !== '/JZ-inv/') throw new Error('El enlace generado no corresponde a esta invitación. No lo compartas; inténtalo de nuevo más tarde.')
  return link.href
}

function guestTableName(guest) {
  const related = guest.event_tables
  return Array.isArray(related) ? related[0]?.label : related?.label
}

function fullName(guest) { return [guest.first_name, guest.last_name].filter(Boolean).join(' ') }

async function loadData() {
  const [guestResult, tableResult, settingsResult] = await Promise.all([
    functionCall('manage-invitations', { action: 'list_guests' }),
    functionCall('manage-invitations', { action: 'list_tables' }),
    functionCall('manage-invitations', { action: 'rsvp_settings' }),
  ])
  state.guests = guestResult.guests ?? []
  state.tables = tableResult.tables ?? []
  state.rsvpOpen = settingsResult.isOpen === true
  renderAll()
  $('login-panel').hidden = true
  $('admin-app').hidden = false
  navigate(location.hash.slice(1) || 'overview', false)
}

function renderTableOptions(selected = '') {
  const currentFilter = $('guest-table-filter').value
  const options = ['<option value="">Sin asignar</option>', ...state.tables.map((table) =>
    `<option value="${escapeHtml(table.id)}" ${table.id === selected ? 'selected' : ''}>${escapeHtml(table.label)}</option>`)]
  $('guest-table').innerHTML = options.join('')
  $('bulk-table').innerHTML = options.join('')
  const filterOptions = ['<option value="">Todas las mesas</option>', '<option value="__unassigned">Sin mesa</option>', ...state.tables.map((table) =>
    `<option value="${escapeHtml(table.id)}">${escapeHtml(table.label)}</option>`)]
  $('guest-table-filter').innerHTML = filterOptions.join('')
  $('guest-table-filter').value = state.tables.some((table) => table.id === currentFilter) ? currentFilter : ''
}

function renderStats() {
  const active = state.guests.filter((guest) => guest.status === 'active')
  const assigned = active.filter((guest) => Boolean(guest.table_id))
  const usedByTable = new Map(state.tables.map((table) => [table.id, active
    .filter((guest) => guest.table_id === table.id)
    .reduce((sum, guest) => sum + guest.party_size, 0)]))
  $('stat-active').textContent = String(active.length)
  $('stat-confirmed').textContent = String(active.filter((guest) => guest.rsvp_status === 'confirmed').length)
  $('stat-declined').textContent = String(active.filter((guest) => guest.rsvp_status === 'declined').length)
  $('stat-pending').textContent = String(active.filter((guest) => guest.rsvp_status === 'pending').length)
  $('stat-assigned').textContent = String(assigned.length)
  $('stat-capacity-free').textContent = String(state.tables.reduce((sum, table) => sum + Math.max(0, table.capacity - usedByTable.get(table.id)), 0))
  $('stat-unassigned').textContent = String(active.filter((guest) => !guest.table_id).length)
  $('stat-confirmed-seats').textContent = String(active.filter((guest) => guest.rsvp_status === 'confirmed').reduce((sum, guest) => sum + guest.party_size, 0))
  $('rsvp-window-label').textContent = state.rsvpOpen ? 'Periodo de respuesta abierto' : 'Periodo de respuesta cerrado'
  $('rsvp-window-note').textContent = state.rsvpOpen ? 'Los invitados pueden actualizar su respuesta desde el enlace personal.' : 'Las respuestas ya no se pueden modificar desde los enlaces personales.'
  $('toggle-rsvp-window').textContent = state.rsvpOpen ? 'Cerrar confirmaciones' : 'Abrir confirmaciones'
}

function rowHtml(guest) {
  const attendance = Array.isArray(guest.attendance) ? guest.attendance[0] : guest.attendance
  const stateClass = guest.status === 'revoked' ? ' status-pill--revoked' : ''
  const restoreAction = guest.status === 'revoked'
    ? '<button type="button" data-action="restore">Restaurar</button>'
    : '<button type="button" data-action="revoke">Revocar</button>'
  const rsvpOptions = [['pending', 'Pendiente'], ['confirmed', 'Confirmó'], ['declined', 'Declinó']]
    .map(([value, label]) => `<option value="${value}" ${guest.rsvp_status === value ? 'selected' : ''}>${label}</option>`).join('')
  const arrived = attendance?.checked_in_at
    ? new Date(attendance.checked_in_at).toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Mexico_City' })
    : 'Pendiente'
  return `<tr data-guest-id="${escapeHtml(guest.id)}">
    <td><input type="checkbox" data-select-guest aria-label="Seleccionar ${escapeHtml(fullName(guest))}" ${state.selected.has(guest.id) ? 'checked' : ''} /></td>
    <td><span class="guest-name">${escapeHtml(fullName(guest))}</span><span class="guest-folio">${escapeHtml(guest.folio)}</span></td>
    <td>${escapeHtml(guest.party_size)}</td><td>${escapeHtml(guestTableName(guest) || '—')}</td>
    <td><label class="visually-hidden" for="rsvp-${escapeHtml(guest.id)}">Respuesta RSVP de ${escapeHtml(fullName(guest))}</label><select id="rsvp-${escapeHtml(guest.id)}" data-rsvp-change ${guest.status !== 'active' ? 'disabled' : ''}>${rsvpOptions}</select>${guest.rsvp_responded_at ? `<small>${escapeHtml(new Date(guest.rsvp_responded_at).toLocaleDateString('es-MX', { timeZone: 'America/Mexico_City' }))}</small>` : ''}</td>
    <td><span class="status-pill${stateClass}">${guest.status === 'revoked' ? 'Revocada' : arrived === 'Pendiente' ? 'Pendiente' : `Llegó · ${escapeHtml(arrived)}`}</span></td>
    <td><div class="row-actions">
      ${guest.status === 'active' ? '<button type="button" data-action="view">Abrir invitación</button><button type="button" data-action="copy">Copiar enlace</button><button type="button" data-action="whatsapp">WhatsApp</button>' : '<span class="admin-note">Invitación revocada</span>'}<button type="button" data-action="edit">Editar</button><button type="button" data-action="assign">Asignar mesa</button>${restoreAction}
    </div></td></tr>`
}

function filteredGuests() {
  const query = $('guest-search').value.trim().toLocaleLowerCase('es-MX')
  const tableFilter = $('guest-table-filter').value
  const rsvpFilter = $('guest-rsvp-filter').value
  const statusFilter = $('guest-status-filter').value
  return state.guests.filter((guest) => {
    const searchMatch = `${fullName(guest)} ${guest.folio}`.toLocaleLowerCase('es-MX').includes(query)
    const tableMatch = tableFilter === '__unassigned' ? !guest.table_id : !tableFilter || guest.table_id === tableFilter
    const statusMatch = !statusFilter || guest.status === statusFilter
    const rsvpMatch = !rsvpFilter || guest.rsvp_status === rsvpFilter
    return searchMatch && tableMatch && statusMatch && rsvpMatch
  })
}

function renderGuests() {
  const guests = filteredGuests()
  $('guest-rows').innerHTML = guests.length
    ? guests.map(rowHtml).join('')
    : '<tr><td colspan="7" class="table-empty">No hay invitados que coincidan.</td></tr>'
  $('selection-bar').hidden = false
  $('selection-count').textContent = `${state.selected.size} seleccionados`
  $('assign-selected').disabled = state.selected.size === 0
  $('select-all').checked = guests.length > 0 && guests.every((guest) => state.selected.has(guest.id))
  renderStats()
}

function renderTables() {
  const active = state.guests.filter((guest) => guest.status === 'active')
  const unassigned = active.filter((guest) => !guest.table_id).length
  $('table-unassigned').innerHTML = `${unassigned} pases activos sin mesa. <a class="text-button" href="#guests">Asignar desde invitados</a>`
  $('table-list').innerHTML = state.tables.map((table) => {
    const assigned = active.filter((guest) => guest.table_id === table.id)
    const seats = assigned.reduce((sum, guest) => sum + guest.party_size, 0)
    const confirmed = assigned.filter((guest) => guest.rsvp_status === 'confirmed').length
    const pending = assigned.filter((guest) => guest.rsvp_status === 'pending').length
    const declined = assigned.filter((guest) => guest.rsvp_status === 'declined').length
    return `<article class="table-item" data-table-id="${escapeHtml(table.id)}">
      <h3>${escapeHtml(table.label)}</h3><p>${seats} de ${table.capacity} lugares · ${assigned.length} invitaciones · ${confirmed} confirmaron · ${pending} pendientes · ${declined} declinaron</p>
      <div class="row-actions"><button type="button" data-table-action="edit">Editar capacidad</button><button type="button" data-table-action="delete">Eliminar mesa</button></div>
      <div class="table-inline-edit" hidden><label>Nombre<input data-table-label value="${escapeHtml(table.label)}" maxlength="60" /></label><label>Capacidad<input data-table-capacity type="number" min="1" max="60" value="${escapeHtml(table.capacity)}" /></label><button class="admin-button admin-button--primary" type="button" data-table-action="save">Guardar</button><button class="admin-button admin-button--quiet" type="button" data-table-action="cancel">Cancelar</button></div>
    </article>`
  }).join('') || '<p class="table-empty">Aún no hay mesas. Crea la primera arriba.</p>'
}

function renderAll() { renderTableOptions(); renderGuests(); renderTables() }

function navigate(view, updateHistory = true) {
  const allowed = ['overview', 'guests', 'tables', 'arrivals']
  const next = allowed.includes(view) ? view : 'overview'
  document.querySelectorAll('.admin-view').forEach((panel) => { panel.hidden = panel.id !== `view-${next}` })
  document.querySelectorAll('.admin-nav button').forEach((button) => {
    if (button.dataset.view === next) button.setAttribute('aria-current', 'page')
    else button.removeAttribute('aria-current')
  })
  if (updateHistory && location.hash !== `#${next}`) history.pushState({ adminView: next }, '', `#${next}`)
}

function resetGuestForm() {
  $('guest-form').reset()
  $('guest-id').value = ''
  $('guest-form-title').textContent = 'Nuevo invitado'
  $('save-guest').textContent = 'Crear pase'
  $('guest-form-card').hidden = true
  setStatus('guest-form-status', '')
  const result = $('new-pass-result')
  if (result) { result.hidden = true; result.replaceChildren() }
}

function showGuestForm(guest = null) {
  $('guest-form-card').hidden = false
  $('guest-form-title').textContent = guest ? `Editar ${guest.folio}` : 'Nuevo invitado'
  $('save-guest').textContent = guest ? 'Guardar cambios' : 'Crear pase'
  $('guest-id').value = guest?.id ?? ''
  $('guest-first-name').value = guest?.first_name ?? ''
  $('guest-last-name').value = guest?.last_name ?? ''
  $('guest-party-size').value = guest?.party_size ?? 1
  renderTableOptions(guest?.table_id ?? '')
  $('guest-form-card').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' })
  $('guest-first-name').focus({ preventScroll: true })
}

function showNewPassResult(guest, link) {
  const result = $('new-pass-result')
  if (!result) return
  link = new URL(link).href
  const safeLink = escapeHtml(link)
  result.innerHTML = `<p><strong>Invitación creada · ${escapeHtml(guest.folio)}</strong></p><label>Enlace personal<input readonly value="${safeLink}" /></label><div class="row-actions"><button type="button" data-pass-action="view">Abrir invitación</button><button type="button" data-pass-action="copy">Copiar enlace</button><button type="button" data-pass-action="whatsapp">Compartir por WhatsApp</button><button type="button" data-pass-action="edit">Editar invitado</button></div>`
  result.dataset.guestId = guest.id
  result.hidden = false
  result.dataset.link = link
}

function parseCsvRows(text) {
  const rows = []
  let row = [], value = '', quoted = false
  const input = text.replace(/^\uFEFF/, '')
  for (let index = 0; index < input.length; index += 1) {
    const char = input[index]
    if (quoted && char === '"' && input[index + 1] === '"') { value += '"'; index += 1 }
    else if (char === '"') quoted = !quoted
    else if (char === ',' && !quoted) { row.push(value.trim()); value = '' }
    else if ((char === '\n' || char === '\r') && !quoted) {
      if (char === '\r' && input[index + 1] === '\n') index += 1
      row.push(value.trim()); if (row.some(Boolean)) rows.push(row); row = []; value = ''
    } else value += char
  }
  if (quoted) throw new Error('Hay comillas sin cerrar en el CSV.')
  row.push(value.trim()); if (row.some(Boolean)) rows.push(row)
  if (!rows.length) return []
  const normalize = (header) => header.toLocaleLowerCase('es-MX').trim().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[ -]+/g, '_')
  const headers = rows.shift().map(normalize)
  if (new Set(headers).size !== headers.length) throw new Error('La fila 1 contiene encabezados repetidos.')
  const indexOf = (...names) => headers.findIndex((header) => names.includes(header))
  const columns = {
    firstName: indexOf('nombre', 'first_name'),
    lastName: indexOf('apellido', 'apellidos', 'last_name'),
    table: indexOf('mesa', 'table'),
    partySize: indexOf('personas', 'party_size', 'lugares'),
    notes: indexOf('notas', 'notes'),
  }
  if (columns.firstName < 0) throw new Error('El CSV debe incluir una columna nombre.')
  return rows.map((values, index) => {
    const get = (column) => column < 0 ? '' : String(values[column] ?? '').trim()
    const guest = {
      rowNumber: index + 2,
      firstName: get(columns.firstName),
      lastName: get(columns.lastName),
      tableLabel: get(columns.table),
      partySize: get(columns.partySize) ? Number(get(columns.partySize)) : 1,
      notes: get(columns.notes),
      errors: [],
      warnings: [],
    }
    if (!guest.firstName) guest.errors.push('Falta el nombre.')
    if (guest.firstName.length > 100) guest.errors.push('El nombre supera 100 caracteres.')
    if (guest.lastName.length > 100) guest.errors.push('El apellido supera 100 caracteres.')
    if (!Number.isInteger(guest.partySize) || guest.partySize < 1 || guest.partySize > 20) guest.errors.push('Personas debe ser un entero de 1 a 20.')
    if (guest.notes.length > 500) guest.errors.push('Las notas superan 500 caracteres.')
    return guest
  }).filter((guest) => guest.firstName || guest.lastName || guest.tableLabel || guest.notes || guest.rowNumber)
}

function normalizePersonName(value) {
  return String(value ?? '').trim().toLocaleLowerCase('es-MX').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ')
}

function checkCsvRows(rows) {
  const existing = new Set(state.guests.map((guest) => `${normalizePersonName(guest.first_name)}|${normalizePersonName(guest.last_name)}`))
  const imported = new Map()
  const byLabel = new Map(state.tables.map((table) => [normalizePersonName(table.label), table]))
  for (const row of rows) {
    const key = `${normalizePersonName(row.firstName)}|${normalizePersonName(row.lastName)}`
    if (row.firstName && (existing.has(key) || imported.has(key))) {
      row.warnings.push('Posible nombre repetido; revisa antes de continuar. No se descartará automáticamente.')
    }
    if (row.firstName) imported.set(key, row.rowNumber)
    row.tableId = null
    if (row.tableLabel) {
      const table = byLabel.get(normalizePersonName(row.tableLabel))
      if (table) row.tableId = table.id
      else row.errors.push(`No existe la mesa «${row.tableLabel}».`)
    }
  }
  return rows
}

function renderCsvPreview(rows) {
  pendingCsvRows = rows
  const preview = $('csv-preview')
  const body = $('csv-preview-rows')
  body.replaceChildren()
  for (const item of rows) {
    const tr = document.createElement('tr')
    const result = [...item.errors, ...item.warnings]
    const cells = [item.rowNumber, item.firstName || '—', item.lastName || '—', item.tableLabel || 'Sin asignar', item.partySize, result.length ? result.join(' ') : 'Lista para importar']
    cells.forEach((text, index) => {
      const td = document.createElement('td')
      td.textContent = String(text)
      if (index === cells.length - 1) td.dataset.kind = item.errors.length ? 'error' : item.warnings.length ? 'warning' : 'ok'
      tr.append(td)
    })
    body.append(tr)
  }
  const valid = rows.filter((row) => row.errors.length === 0).length
  const invalid = rows.length - valid
  const warnings = rows.filter((row) => row.warnings.length).length
  $('csv-preview-summary').textContent = `${rows.length} filas: ${valid} válidas, ${invalid} con errores, ${warnings} posibles duplicados. Los nombres repetidos no se omiten automáticamente.`
  const button = $('confirm-csv-import')
  button.textContent = `Importar ${valid} filas válidas`
  button.disabled = valid === 0
  preview.hidden = false
  preview.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' })
}

function csvEscape(value) { return `"${String(value ?? '').replaceAll('"', '""')}"` }

function exportCsv() {
  const rows = [['folio', 'nombre', 'apellido', 'personas', 'mesa', 'estado_invitacion', 'respuesta_rsvp', 'respondida_en', 'estado_llegada', 'ingreso', 'observaciones']]
  for (const guest of state.guests) {
    const attendance = Array.isArray(guest.attendance) ? guest.attendance[0] : guest.attendance
    rows.push([guest.folio, guest.first_name, guest.last_name, guest.party_size, guestTableName(guest), guest.status,
      guest.rsvp_status, guest.rsvp_responded_at ?? '', attendance ? 'llegó' : 'pendiente', attendance?.checked_in_at ?? '', guest.notes])
  }
  const csv = '\uFEFF' + rows.map((row) => row.map(csvEscape).join(',')).join('\r\n')
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
  const a = document.createElement('a'); a.href = url; a.download = 'JZ-invitados.csv'; a.click(); URL.revokeObjectURL(url)
}

function exportTableDistribution() {
  const rows = [['folio', 'nombre', 'apellido', 'mesa', 'capacidad_mesa', 'personas', 'respuesta_rsvp', 'respondida_en', 'llegada', 'ingreso']]
  for (const guest of state.guests) {
    const table = state.tables.find((item) => item.id === guest.table_id)
    const attendance = Array.isArray(guest.attendance) ? guest.attendance[0] : guest.attendance
    rows.push([guest.folio, guest.first_name, guest.last_name, table?.label ?? 'Sin mesa', table?.capacity ?? '', guest.party_size,
      guest.rsvp_status, guest.rsvp_responded_at ?? '', attendance ? 'llegó' : 'pendiente', attendance?.checked_in_at ?? ''])
  }
  const csv = '\uFEFF' + rows.map((row) => row.map(csvEscape).join(',')).join('\r\n')
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
  const a = document.createElement('a'); a.href = url; a.download = 'JZ-distribucion-mesas.csv'; a.click(); URL.revokeObjectURL(url)
}

function showCheckin(data) {
  const result = $('checkin-result')
  result.hidden = false
  result.dataset.status = data.status || 'error'
  const messages = {
    registered: 'Llegada registrada: ' + data.name + ' · ' + data.folio + ' · ' + data.partySize + ' lugares' + (data.table ? ' · ' + data.table : ' · sin mesa asignada') + '.',
    duplicate: 'La llegada ya estaba registrada: ' + data.name + ' · ' + data.folio + (data.checkedInAt ? ' · ' + new Date(data.checkedInAt).toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Mexico_City' }) : '') + '.',
    revoked: 'Invitación revocada: ' + (data.folio || 'desconocida') + '.',
    invalid: 'No encontramos una invitación activa. No se registró la llegada.',
  }
  result.textContent = messages[data.status] || data.error || 'No se pudo registrar la llegada.'
  loadData().catch(() => {})
}

async function checkIn(guestId) {
  if (!/^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(guestId)) throw new Error('Selecciona una invitación válida.')
  const data = await functionCall('check-in', { guestId })
  showCheckin(data)
}

function handleManualSearch() {
  const query = $('manual-search').value.trim().toLocaleLowerCase('es-MX')
  if (!query) { $('manual-results').replaceChildren(); return }
  const guests = state.guests.filter((guest) => (fullName(guest) + ' ' + guest.folio).toLocaleLowerCase('es-MX').includes(query)).slice(0, 8)
  $('manual-results').innerHTML = guests.length ? guests.map((guest) => {
    const attendance = Array.isArray(guest.attendance) ? guest.attendance[0] : guest.attendance
    const alreadyArrived = Boolean(attendance && attendance.checked_in_at)
    return '<div class="manual-result"><span><strong>' + escapeHtml(fullName(guest)) + '</strong><small>' + escapeHtml(guest.folio) + ' · ' + guest.party_size + ' lugares · ' + (guest.status === 'active' ? 'activa' : 'revocada') + ' · RSVP: ' + escapeHtml(guest.rsvp_status) + '</small></span><button class="admin-button admin-button--quiet" data-checkin-id="' + escapeHtml(guest.id) + '" type="button" ' + (guest.status !== 'active' || alreadyArrived ? 'disabled' : '') + '>' + (alreadyArrived ? 'Llegada registrada' : 'Registrar llegada') + '</button></div>'
  }).join('') : '<p class="admin-note">No hay coincidencias.</p>'
}

function bindEvents() {
  $('login-form').addEventListener('submit', async (event) => {
    event.preventDefault()
    setStatus('login-status', 'Validando acceso…')
    const submit = $('login-form').querySelector('button[type="submit"]'); submit.disabled = true
    try {
      await signIn($('login-email').value.trim(), $('login-password').value)
      $('login-password').value = ''
      $('login-form').hidden = true
      $('retry-load-data').hidden = false
      setStatus('login-status', 'Sesión validada. Cargando permisos y datos privados…')
      try { await loadData() }
      catch (error) { setStatus('login-status', `La autenticación fue correcta, pero no se cargó el panel: ${error.message}`, 'error') }
    }
    catch (error) { setStatus('login-status', error.message, 'error') }
    finally { submit.disabled = false }
  })

  $('retry-load-data').addEventListener('click', async () => {
    const retry = $('retry-load-data'); retry.disabled = true
    setStatus('login-status', 'Reintentando cargar el panel…')
    try { await loadData() }
    catch (error) { setStatus('login-status', `La sesión es válida, pero no se cargaron los datos: ${error.message}`, 'error') }
    finally { retry.disabled = false }
  })

  $('sign-out').addEventListener('click', signOut)
  document.querySelectorAll('[data-view]').forEach((button) => button.addEventListener('click', () => navigate(button.dataset.view)))
  document.querySelectorAll('[data-go-view]').forEach((button) => button.addEventListener('click', () => navigate(button.dataset.goView)))
  $('guest-search').addEventListener('input', renderGuests)
  $('guest-table-filter').addEventListener('change', renderGuests)
  $('guest-rsvp-filter').addEventListener('change', renderGuests)
  $('guest-status-filter').addEventListener('change', renderGuests)
  $('toggle-rsvp-window').addEventListener('click', async () => {
    const next = !state.rsvpOpen
    if (!window.confirm(next ? '¿Abrir confirmaciones para que los invitados puedan responder o cambiar su respuesta?' : '¿Cerrar las confirmaciones? Los invitados ya no podrán responder desde sus enlaces.')) return
    try {
      await functionCall('manage-invitations', { action: 'rsvp_settings', isOpen: next })
      await loadData()
      setStatus('guest-list-status', next ? 'Confirmaciones abiertas.' : 'Confirmaciones cerradas.')
    } catch (error) { setStatus('guest-list-status', error.message, 'error') }
  })
  $('new-guest').addEventListener('click', () => showGuestForm())
  $('close-guest-form').addEventListener('click', resetGuestForm)
  $('cancel-guest').addEventListener('click', resetGuestForm)
  $('guest-form').addEventListener('submit', async (event) => {
    event.preventDefault()
    const id = $('guest-id').value
    const current = id ? state.guests.find((guest) => guest.id === id) : null
    const formData = { firstName: $('guest-first-name').value, lastName: $('guest-last-name').value, partySize: Number($('guest-party-size').value), notes: current?.notes ?? null, tableId: $('guest-table').value || null }
    $('save-guest').disabled = true
    try {
      if (id) {
        await functionCall('manage-invitations', { action: 'update_guest', id, ...formData })
        setStatus('guest-form-status', 'Cambios guardados. El folio y el enlace personal se conservaron.')
      } else {
        const created = await functionCall('manage-invitations', { action: 'create_guest', ...formData })
        showNewPassResult(created.guest, created.link)
        setStatus('guest-form-status', 'Token aleatorio cifrado y pase emitido.')
      }
      await loadData()
      if (id) { $('guest-form-card').hidden = false; $('guest-id').value = id }
    } catch (error) { setStatus('guest-form-status', error.message, 'error') }
    finally { $('save-guest').disabled = false }
  })

  $('guest-rows').addEventListener('change', (event) => {
    const row = event.target.closest('tr')
    if (event.target.matches('[data-select-guest]')) {
      const id = row.dataset.guestId
      if (event.target.checked) state.selected.add(id); else state.selected.delete(id)
      renderGuests()
    }
    if (event.target.matches('[data-rsvp-change]')) {
      functionCall('manage-invitations', { action: 'update_rsvp', guestId: row.dataset.guestId, status: event.target.value })
        .then(() => loadData())
        .then(() => setStatus('guest-list-status', 'Respuesta RSVP actualizada por administración.'))
        .catch((error) => { setStatus('guest-list-status', error.message, 'error'); loadData().catch(() => {}) })
    }
  })
  $('select-all').addEventListener('change', () => {
    for (const guest of filteredGuests()) {
      if ($('select-all').checked) state.selected.add(guest.id); else state.selected.delete(guest.id)
    }
    renderGuests()
  })
  $('guest-rows').addEventListener('click', async (event) => {
    const button = event.target.closest('[data-action]')
    if (!button) return
    const row = button.closest('tr'), guest = state.guests.find((item) => item.id === row.dataset.guestId)
    try {
      if (button.dataset.action === 'edit') showGuestForm(guest)
      if (button.dataset.action === 'view' || button.dataset.action === 'whatsapp') {
        const shareWindow = window.open('about:blank', '_blank')
        if (!shareWindow) throw new Error('Permite ventanas emergentes para abrir o compartir la invitación.')
        shareWindow.opener = null
        const link = await getLink(guest)
        if (button.dataset.action === 'view') shareWindow.location.replace(link)
        else {
          const message = `Hola ${fullName(guest)}, nos hará mucha ilusión compartir contigo nuestra boda el 28 de diciembre de 2026. Aquí está tu invitación personal: ${link}`
          shareWindow.location.replace(`https://wa.me/?text=${encodeURIComponent(message)}`)
        }
      }
      if (button.dataset.action === 'copy') await navigator.clipboard.writeText(await getLink(guest))
      if (button.dataset.action === 'assign' || button.dataset.action === 'edit') showGuestForm(guest)
      if (button.dataset.action === 'revoke' || button.dataset.action === 'restore') {
        await functionCall('manage-invitations', { action: button.dataset.action === 'revoke' ? 'revoke_guest' : 'restore_guest', id: guest.id })
        await loadData()
      }
      if (button.dataset.action === 'copy') setStatus('guest-list-status', `Enlace de ${guest.folio} copiado.`)
      if (button.dataset.action === 'whatsapp') setStatus('guest-list-status', `Se preparó WhatsApp con la invitación de ${fullName(guest)}. Confirma el envío dentro de WhatsApp.`)
    } catch (error) { setStatus('guest-list-status', error.message, 'error') }
  })

  $('new-pass-result').addEventListener('click', async (event) => {
    const action = event.target.closest('[data-pass-action]')?.dataset.passAction
    if (!action) return
    const link = $('new-pass-result').dataset.link
    try {
      if (action === 'copy') await navigator.clipboard.writeText(link)
      if (action === 'view') window.open(link, '_blank', 'noopener,noreferrer')
      if (action === 'whatsapp') {
        const shareWindow = window.open('about:blank', '_blank')
        if (!shareWindow) throw new Error('Permite ventanas emergentes para compartir por WhatsApp.')
        shareWindow.opener = null
        const name = $('guest-first-name').value.trim()
        shareWindow.location.replace(`https://wa.me/?text=${encodeURIComponent(`Hola ${name}, nos hará mucha ilusión compartir contigo nuestra boda el 28 de diciembre de 2026. Aquí está tu invitación personal: ${link}`)}`)
      }
      if (action === 'edit') {
        const guest = state.guests.find((item) => item.id === $('new-pass-result').dataset.guestId)
        if (guest) showGuestForm(guest)
      }
    } catch (error) { setStatus('guest-form-status', error.message, 'error') }
  })

  $('export-csv').addEventListener('click', exportCsv)
  $('export-tables').addEventListener('click', exportTableDistribution)
  $('csv-input').addEventListener('change', async (event) => {
    const file = event.target.files?.[0]
    if (!file) return
    try {
      const rows = checkCsvRows(parseCsvRows(await file.text()))
      if (!rows.length) throw new Error('El CSV no contiene filas para revisar.')
      renderCsvPreview(rows)
      setStatus('guest-list-status', `Vista previa lista: ${rows.length} filas. Nada se ha guardado todavía.`)
    } catch (error) {
      setStatus('guest-list-status', `No se pudo revisar el CSV: ${error.message}`, 'error')
      $('csv-preview').hidden = true
    }
  })

  $('cancel-csv-import').addEventListener('click', () => {
    pendingCsvRows = []
    $('csv-preview').hidden = true
    $('csv-input').value = ''
    setStatus('guest-list-status', 'Importación cancelada. No se guardaron filas.')
  })

  $('confirm-csv-import').addEventListener('click', async (event) => {
    const button = event.currentTarget
    const validRows = pendingCsvRows.filter((row) => row.errors.length === 0)
    if (!validRows.length) return
    const skipped = pendingCsvRows.length - validRows.length
    const duplicateWarnings = validRows.filter((row) => row.warnings.length > 0).length
    const confirmation = `Se crearán ${validRows.length} pases nuevos con 1 persona por defecto. ${skipped ? `${skipped} filas con errores se omitirán. ` : ''}${duplicateWarnings ? `${duplicateWarnings} filas tienen nombres posiblemente repetidos; se conservarán como filas distintas. ` : ''}¿Confirmas guardar?`
    if (!window.confirm(confirmation)) return
    button.disabled = true
    $('cancel-csv-import').disabled = true
    let created = 0
    let failed = 0
    for (const row of validRows) {
      const resultCell = $('csv-preview-rows').querySelectorAll('tr')[pendingCsvRows.indexOf(row)]?.lastElementChild
      try {
        await functionCall('manage-invitations', {
          action: 'create_guest', firstName: row.firstName, lastName: row.lastName,
          partySize: row.partySize, notes: row.notes, tableId: row.tableId,
        })
        created += 1
        if (resultCell) { resultCell.textContent = 'Pase creado'; resultCell.dataset.kind = 'ok' }
      } catch (error) {
        failed += 1
        if (resultCell) { resultCell.textContent = `No se creó: ${error.message}`; resultCell.dataset.kind = 'error' }
      }
    }
    try { await loadData() }
    catch (error) { setStatus('guest-list-status', `Se crearon ${created}; fallaron ${failed}. No se pudo actualizar la lista: ${error.message}`, 'error') }
    if (!failed) setStatus('guest-list-status', `Importación completada: ${created} pases nuevos.${skipped ? ` ${skipped} filas con errores se omitieron.` : ''}`)
    else setStatus('guest-list-status', `Importación parcial: ${created} pases nuevos y ${failed} errores. Revisa el resultado de cada fila.`, 'error')
    button.disabled = true
    $('cancel-csv-import').disabled = false
  })

  $('assign-selected').addEventListener('click', async () => {
    const ids = [...state.selected]
    try {
      await functionCall('manage-invitations', { action: 'assign_table', guestIds: ids, tableId: $('bulk-table').value || null })
      state.selected.clear(); await loadData()
    setStatus('guest-list-status', `${ids.length} pases actualizados. Se respetó la capacidad de cada mesa.`)
    } catch (error) { setStatus('guest-list-status', error.message, 'error') }
  })
  $('table-form').addEventListener('submit', async (event) => {
    event.preventDefault()
    try {
      await functionCall('manage-invitations', { action: 'create_table', label: $('table-label').value, capacity: Number($('table-capacity').value) })
      $('table-form').reset()
      await loadData(); setStatus('guest-list-status', 'Mesa creada.')
    } catch (error) { window.alert(error.message) }
  })
  $('table-list').addEventListener('click', async (event) => {
    const action = event.target.closest('[data-table-action]')?.dataset.tableAction
    if (!action) return
    const card = event.target.closest('[data-table-id]')
    const table = state.tables.find((item) => item.id === card.dataset.tableId)
    if (action === 'edit') card.querySelector('.table-inline-edit').hidden = false
    if (action === 'cancel') card.querySelector('.table-inline-edit').hidden = true
    if (action === 'save') {
      try {
        await functionCall('manage-invitations', { action: 'update_table', id: table.id, label: card.querySelector('[data-table-label]').value, capacity: Number(card.querySelector('[data-table-capacity]').value) })
        await loadData()
      } catch (error) { window.alert(error.message) }
    }
    if (action === 'delete') {
      try { await functionCall('manage-invitations', { action: 'delete_table', id: table.id }); await loadData() }
      catch (error) { window.alert(error.message) }
    }
  })

  $('manual-search-button').addEventListener('click', handleManualSearch)
  $('manual-search').addEventListener('keydown', (event) => { if (event.key === 'Enter') handleManualSearch() })
  $('manual-results').addEventListener('click', async (event) => {
    const button = event.target.closest('[data-checkin-id]')
    if (!button) return
    try { await checkIn(button.dataset.checkinId) }
    catch (error) { showCheckin({ status: 'error', error: error.message }) }
  })
  window.addEventListener('popstate', () => { if (!$('admin-app').hidden) navigate(location.hash.slice(1) || 'overview', false) })
  window.addEventListener('hashchange', () => { if (!$('admin-app').hidden) navigate(location.hash.slice(1), false) })
}

if (!supabaseConfigured) {
  $('setup-notice').hidden = false
  $('login-form').querySelectorAll('input,button').forEach((control) => { control.disabled = true })
}
else setStatus('login-status', 'Tu acceso es reservado al equipo de la celebración.')
bindEvents()
