import { INVITATION_BASE_URL, SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL, supabaseConfigured } from './supabase-config.js'

const $ = (id) => document.getElementById(id)
const state = { session: null, guests: [], tables: [], selected: new Set(), camera: null, scanTimer: 0, detector: null }
const API_ROOT = SUPABASE_URL.replace(/\/+$/, '')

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
  const response = await fetch(url, options)
  const data = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(data.error || data.message || `Solicitud fallida (${response.status}).`)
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
  await loadData()
}

async function signOut() {
  stopCamera()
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

function qrSvg(value) {
  if (typeof window.qrcode !== 'function') throw new Error('No se pudo cargar el generador local de QR.')
  const qr = window.qrcode(0, 'Q')
  qr.addData(value, 'Byte')
  qr.make()
  return qr.createSvgTag(5, 4)
}

function svgData(svg) { return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}` }

function downloadSvg(svg, fileName) {
  const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = `${fileName}.svg`
  anchor.click()
  URL.revokeObjectURL(url)
}

async function getLink(guest) {
  const result = await functionCall('manage-invitations', { action: 'get_link', id: guest.id })
  return result.link
}

function guestTableName(guest) {
  const related = guest.event_tables
  return Array.isArray(related) ? related[0]?.label : related?.label
}

function fullName(guest) { return [guest.first_name, guest.last_name].filter(Boolean).join(' ') }

async function loadData() {
  const [guestResult, tableResult] = await Promise.all([
    functionCall('manage-invitations', { action: 'list_guests' }),
    functionCall('manage-invitations', { action: 'list_tables' }),
  ])
  state.guests = guestResult.guests ?? []
  state.tables = tableResult.tables ?? []
  renderAll()
  $('login-panel').hidden = true
  $('admin-app').hidden = false
  navigate(location.hash.slice(1) || 'overview', false)
}

function renderTableOptions(selected = '') {
  const options = ['<option value="">Sin asignar</option>', ...state.tables.map((table) =>
    `<option value="${escapeHtml(table.id)}" ${table.id === selected ? 'selected' : ''}>${escapeHtml(table.label)}</option>`)]
  $('guest-table').innerHTML = options.join('')
  $('bulk-table').innerHTML = options.join('')
}

function renderStats() {
  const active = state.guests.filter((guest) => guest.status === 'active')
  $('stat-active').textContent = String(active.length)
  $('stat-seats').textContent = String(active.reduce((sum, guest) => sum + guest.party_size, 0))
  $('stat-arrived').textContent = String(state.guests.filter((guest) => guest.attendance?.length).length)
  $('stat-unassigned').textContent = String(active.filter((guest) => !guest.table_id).length)
}

function rowHtml(guest) {
  const attendance = Array.isArray(guest.attendance) ? guest.attendance[0] : guest.attendance
  const stateLabel = guest.status === 'revoked' ? 'Revocado' : attendance ? 'Ingresó' : 'Activo'
  const stateClass = guest.status === 'revoked' ? ' status-pill--revoked' : ''
  const restoreAction = guest.status === 'revoked'
    ? '<button type="button" data-action="restore">Restaurar</button>'
    : '<button type="button" data-action="revoke">Revocar</button>'
  return `<tr data-guest-id="${escapeHtml(guest.id)}">
    <td><input type="checkbox" data-select-guest aria-label="Seleccionar ${escapeHtml(fullName(guest))}" ${state.selected.has(guest.id) ? 'checked' : ''} /></td>
    <td><span class="guest-name">${escapeHtml(fullName(guest))}</span><span class="guest-folio">${escapeHtml(guest.folio)}</span></td>
    <td>${escapeHtml(guest.party_size)}</td><td>${escapeHtml(guestTableName(guest) || '—')}</td>
    <td><span class="status-pill${stateClass}">${stateLabel}</span></td>
    <td><div class="row-actions">
      <button type="button" data-action="copy">Copiar enlace</button>
      <button type="button" data-action="qr">QR</button>
      <button type="button" data-action="edit">Editar</button>${restoreAction}
    </div></td></tr>`
}

function renderGuests() {
  const query = $('guest-search').value.trim().toLocaleLowerCase('es-MX')
  const guests = state.guests.filter((guest) => `${fullName(guest)} ${guest.folio}`.toLocaleLowerCase('es-MX').includes(query))
  $('guest-rows').innerHTML = guests.length
    ? guests.map(rowHtml).join('')
    : '<tr><td colspan="6" class="table-empty">No hay invitados que coincidan.</td></tr>'
  $('selection-bar').hidden = state.selected.size === 0
  $('selection-count').textContent = `${state.selected.size} seleccionados`
  $('select-all').checked = guests.length > 0 && guests.every((guest) => state.selected.has(guest.id))
  renderStats()
}

function renderTables() {
  $('table-list').innerHTML = state.tables.map((table) => {
    const assigned = state.guests.filter((guest) => guest.status === 'active' && guest.table_id === table.id)
    const seats = assigned.reduce((sum, guest) => sum + guest.party_size, 0)
    return `<article class="table-item" data-table-id="${escapeHtml(table.id)}">
      <h3>${escapeHtml(table.label)}</h3><p>${seats} de ${table.capacity} lugares asignados · ${assigned.length} pases</p>
      <div class="row-actions"><button type="button" data-table-action="edit">Editar capacidad</button><button type="button" data-table-action="delete">Eliminar mesa</button></div>
      <div class="table-inline-edit" hidden><label>Nombre<input data-table-label value="${escapeHtml(table.label)}" maxlength="60" /></label><label>Capacidad<input data-table-capacity type="number" min="1" max="60" value="${escapeHtml(table.capacity)}" /></label><button class="admin-button admin-button--primary" type="button" data-table-action="save">Guardar</button><button class="admin-button admin-button--quiet" type="button" data-table-action="cancel">Cancelar</button></div>
    </article>`
  }).join('') || '<p class="table-empty">Aún no hay mesas. Crea la primera arriba.</p>'
}

function renderAll() { renderGuests(); renderTables(); renderTableOptions() }

function navigate(view, updateHash = true) {
  const allowed = ['overview', 'guests', 'tables', 'scanner']
  const next = allowed.includes(view) ? view : 'overview'
  document.querySelectorAll('.admin-view').forEach((panel) => { panel.hidden = panel.id !== `view-${next}` })
  document.querySelectorAll('.admin-nav button').forEach((button) => {
    if (button.dataset.view === next) button.setAttribute('aria-current', 'page')
    else button.removeAttribute('aria-current')
  })
  if (state.camera && next !== 'scanner') stopCamera()
  if (updateHash) history.replaceState(null, '', `#${next}`)
}

function resetGuestForm() {
  $('guest-form').reset()
  $('guest-id').value = ''
  $('guest-party-size').value = '1'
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
  $('guest-party-size').value = String(guest?.party_size ?? 1)
  $('guest-notes').value = guest?.notes ?? ''
  renderTableOptions(guest?.table_id ?? '')
  $('guest-form-card').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' })
  $('guest-first-name').focus({ preventScroll: true })
}

function showNewPassResult(guest, link) {
  const result = $('new-pass-result')
  if (!result) return
  const safeLink = escapeHtml(link)
  result.innerHTML = `<p><strong>Pase creado · ${escapeHtml(guest.folio)}</strong></p><label>Enlace personal<input readonly value="${safeLink}" /></label><div class="row-actions"><button type="button" data-pass-action="copy">Copiar enlace</button><button type="button" data-pass-action="qr">Descargar QR SVG</button><button type="button" data-pass-action="print">Imprimir pase</button></div>`
  result.dataset.guestId = guest.id
  result.hidden = false
  result.dataset.link = link
}

function parseCsv(text) {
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
  row.push(value.trim()); if (row.some(Boolean)) rows.push(row)
  if (!rows.length) return []
  const headers = rows.shift().map((header) => header.toLocaleLowerCase('es-MX').normalize('NFD').replace(/[\u0300-\u036f]/g, ''))
  const nameIndex = headers.indexOf('nombre')
  if (nameIndex < 0) throw new Error('El CSV debe incluir una columna nombre.')
  return rows.map((values) => ({
    firstName: values[nameIndex] ?? '',
    lastName: values[headers.indexOf('apellido')] ?? '',
    partySize: Number(values[headers.indexOf('personas')] || 1),
    notes: values[headers.indexOf('notas')] ?? '',
  })).filter((guest) => guest.firstName)
}

function csvEscape(value) { return `"${String(value ?? '').replaceAll('"', '""')}"` }

function exportCsv() {
  const rows = [['folio', 'nombre', 'apellido', 'personas', 'mesa', 'estado', 'asistencia', 'ingreso', 'observaciones']]
  for (const guest of state.guests) {
    const attendance = Array.isArray(guest.attendance) ? guest.attendance[0] : guest.attendance
    rows.push([guest.folio, guest.first_name, guest.last_name, guest.party_size, guestTableName(guest), guest.status,
      attendance ? 'ingresó' : 'pendiente', attendance?.checked_in_at ?? '', guest.notes])
  }
  const csv = '\uFEFF' + rows.map((row) => row.map(csvEscape).join(',')).join('\r\n')
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
  const a = document.createElement('a'); a.href = url; a.download = 'JZ-invitados.csv'; a.click(); URL.revokeObjectURL(url)
}

function escapePrint(value) { return escapeHtml(value).replaceAll('`', '&#96;') }

function writePrintWindow(win, { title, body, styles }) {
  if (!win) throw new Error('El navegador bloqueó la ventana de impresión. Permite ventanas emergentes para generar el documento.')
  win.document.open()
  win.document.write(`<!doctype html><html lang="es-MX"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapePrint(title)}</title><style>${styles}</style></head><body>${body}<script>window.addEventListener('load',()=>setTimeout(()=>window.print(),250))<\/script></body></html>`)
  win.document.close()
}

async function printPass(guest, win = window.open('', '_blank')) {
  const link = await getLink(guest)
  const qr = svgData(qrSvg(link))
  const image = new URL('assets/optimized/pase-impreso.webp', document.baseURI).href
  writePrintWindow(win, {
    title: `Pase ${guest.folio}`,
    body: `<main class="pass"><img class="art" src="${escapePrint(image)}" alt="Arte de pase original"><section><p class="eyebrow">Invitación de boda</p><h1>Zeret <i>&</i> Javier</h1><p class="person">${escapePrint(fullName(guest))}</p><p class="date">Lunes 28 de diciembre de 2026 · 2:00 p. m.</p><p class="seats">${guest.party_size} ${guest.party_size === 1 ? 'persona' : 'personas'}</p><p class="folio">Folio ${escapePrint(guest.folio)}</p><img class="qr" src="${qr}" alt="QR del pase ${escapePrint(guest.folio)}"></section></main>`,
    styles: `*{box-sizing:border-box}body{margin:0;padding:12mm;background:#fffaf3;color:#633b27;font:16px/1.45 Georgia,serif}.pass{display:grid;grid-template-columns:40% 1fr;gap:10mm;align-items:center;width:100%;max-width:180mm;margin:auto;padding:10mm;border:1px solid #b69759}.art{width:100%;height:auto;border:1px solid #b69759}.pass section{text-align:center}.eyebrow,.folio{color:#792332;letter-spacing:.15em;text-transform:uppercase;font-size:10px}.pass h1{margin:8px 0;color:#421820;font:italic 38px Georgia,serif}.pass h1 i{color:#b69759}.person{font-size:24px}.date{font-size:14px}.seats{color:#792332;font-size:32px}.qr{width:36mm;height:36mm;image-rendering:pixelated}@media print{@page{size:A5 portrait;margin:8mm}body{padding:0}.pass{max-width:none}}`,
  })
}

async function printLabels(guests, win = window.open('', '_blank')) {
  if (!win) throw new Error('Permite ventanas emergentes para imprimir las etiquetas.')
  setStatus('guest-list-status', 'Preparando QR de etiquetas…')
  const labels = await Promise.all(guests.map(async (guest) => ({ guest, link: await getLink(guest) })))
  const body = `<main class="sheet">${labels.map(({ guest, link }) => `<article class="label"><img src="${svgData(qrSvg(link))}" alt="Código QR ${escapePrint(guest.folio)}"><strong>${escapePrint(guest.folio)}</strong></article>`).join('')}</main>`
  writePrintWindow(win, {
    title: 'Etiquetas QR · Zeret y Javier',
    body,
    styles: `*{box-sizing:border-box}body{margin:0;color:#111;font:10pt Arial,sans-serif}.sheet{display:grid;grid-template-columns:repeat(4,36mm);grid-auto-rows:42mm;gap:4mm;justify-content:center;align-content:start}.label{display:grid;place-content:center;justify-items:center;gap:1mm;width:36mm;height:42mm;border:.2mm dashed #888;break-inside:avoid}.label img{width:25mm;height:25mm;image-rendering:pixelated}.label strong{font:700 8pt Arial,sans-serif;letter-spacing:.03em}@page{size:letter;margin:18mm 20mm}@media screen{body{padding:20px;background:#eee}.sheet{min-height:243mm;width:176mm;margin:auto;padding:8.5mm 10mm;background:white;box-shadow:0 3px 20px #0002}}`,
  })
  setStatus('guest-list-status', `${labels.length} etiquetas listas. Elige “Guardar como PDF” o una impresora en el diálogo.`)
}

function showCheckin(data) {
  const result = $('checkin-result')
  result.hidden = false
  if (data.status === 'registered') result.dataset.status = data.table ? 'registered' : 'no-table'
  else result.dataset.status = data.status || 'error'
  const messages = {
    registered: `Ingreso registrado: ${data.name} · ${data.folio} · ${data.partySize} lugares${data.table ? ` · ${data.table}` : ' · sin mesa asignada'}.`,
    duplicate: `Pase ya utilizado: ${data.name} · ${data.folio}${data.checkedInAt ? ` · ${new Date(data.checkedInAt).toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' })}` : ''}.`,
    revoked: `Pase revocado: ${data.folio || 'desconocido'}.`,
    invalid: 'Pase desconocido o inválido. No se registró la asistencia.',
  }
  result.textContent = messages[data.status] || data.error || 'No se pudo validar el pase.'
  loadData().catch(() => {})
}

async function checkIn({ token = '', guestId = '' }) {
  const data = await functionCall('check-in', { token, guestId })
  showCheckin(data)
  return data
}

function tokenFromValue(value) {
  const input = value.trim()
  try {
    const parsed = new URL(input)
    const token = parsed.searchParams.get('i')
    if (token) return token
  } catch { /* A pasted QR token may be entered directly. */ }
  return /^[A-Za-z0-9_-]{43}$/.test(input) ? input : ''
}

async function handleManualSearch() {
  const query = $('manual-search').value.trim()
  if (!query) return
  const token = tokenFromValue(query)
  if (token) {
    $('manual-results').replaceChildren()
    try { await checkIn({ token }) } catch (error) { showCheckin({ status: 'error', error: error.message }) }
    return
  }
  const normalized = query.toLocaleLowerCase('es-MX')
  const guests = state.guests.filter((guest) => `${fullName(guest)} ${guest.folio}`.toLocaleLowerCase('es-MX').includes(normalized)).slice(0, 8)
  $('manual-results').innerHTML = guests.length ? guests.map((guest) => `<div class="manual-result"><span><strong>${escapeHtml(fullName(guest))}</strong><small>${escapeHtml(guest.folio)} · ${guest.party_size} lugares · ${guest.status === 'active' ? 'activo' : 'revocado'}</small></span><button class="admin-button admin-button--quiet" data-checkin-id="${escapeHtml(guest.id)}" type="button">Registrar</button></div>`).join('') : '<p class="admin-note">No hay coincidencias.</p>'
}

async function startCamera() {
  if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
    setStatus('scanner-status', 'La cámara requiere HTTPS y un navegador compatible. Usa la búsqueda manual.', 'error')
    return
  }
  if (!('BarcodeDetector' in window)) {
    setStatus('scanner-status', 'Este navegador no incluye lector QR nativo. Usa la búsqueda manual; no se registró nada.', 'error')
    return
  }
  try {
    const formats = await BarcodeDetector.getSupportedFormats()
    if (!formats.includes('qr_code')) throw new Error('Este navegador no admite lectura QR.')
    state.detector = new BarcodeDetector({ formats: ['qr_code'] })
    state.camera = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' } } })
    $('scanner-video').srcObject = state.camera
    $('scanner-video').hidden = false
    $('camera-placeholder').hidden = true
    $('start-scanner').hidden = true
    $('stop-scanner').hidden = false
    await $('scanner-video').play()
    setStatus('scanner-status', 'Cámara activa. Centra el QR del pase en el recuadro.')
    scanLoop()
  } catch (error) {
    stopCamera()
    setStatus('scanner-status', error.message || 'No se pudo abrir la cámara. Revisa el permiso del navegador.', 'error')
  }
}

async function scanLoop() {
  clearTimeout(state.scanTimer)
  if (!state.camera || !state.detector) return
  try {
    const codes = await state.detector.detect($('scanner-video'))
    const value = codes.find((code) => code.rawValue)?.rawValue
    if (value) {
      stopCamera()
      const token = tokenFromValue(value)
      if (!token) { showCheckin({ status: 'invalid' }); return }
      try { await checkIn({ token }) } catch (error) { showCheckin({ status: 'error', error: error.message }) }
      setStatus('scanner-status', 'Escaneo terminado. Pulsa “Abrir cámara” para el siguiente pase.')
      return
    }
  } catch { /* Continue gently; focus may temporarily be lost. */ }
  state.scanTimer = window.setTimeout(scanLoop, 240)
}

function stopCamera() {
  clearTimeout(state.scanTimer)
  state.camera?.getTracks().forEach((track) => track.stop())
  state.camera = null
  if ($('scanner-video')) { $('scanner-video').pause(); $('scanner-video').srcObject = null; $('scanner-video').hidden = true }
  if ($('camera-placeholder')) $('camera-placeholder').hidden = false
  if ($('start-scanner')) $('start-scanner').hidden = false
  if ($('stop-scanner')) $('stop-scanner').hidden = true
}

function bindEvents() {
  $('login-form').addEventListener('submit', async (event) => {
    event.preventDefault()
    setStatus('login-status', 'Validando acceso…')
    const submit = $('login-form').querySelector('button[type="submit"]'); submit.disabled = true
    try { await signIn($('login-email').value.trim(), $('login-password').value); $('login-password').value = '' }
    catch (error) { setStatus('login-status', error.message, 'error') }
    finally { submit.disabled = false }
  })

  $('sign-out').addEventListener('click', signOut)
  document.querySelectorAll('[data-view]').forEach((button) => button.addEventListener('click', () => navigate(button.dataset.view)))
  document.querySelectorAll('[data-go-view]').forEach((button) => button.addEventListener('click', () => navigate(button.dataset.goView)))
  $('guest-search').addEventListener('input', renderGuests)
  $('new-guest').addEventListener('click', () => showGuestForm())
  $('close-guest-form').addEventListener('click', resetGuestForm)
  $('cancel-guest').addEventListener('click', resetGuestForm)
  $('guest-form').addEventListener('submit', async (event) => {
    event.preventDefault()
    const id = $('guest-id').value
    const formData = { firstName: $('guest-first-name').value, lastName: $('guest-last-name').value, partySize: Number($('guest-party-size').value), notes: $('guest-notes').value, tableId: $('guest-table').value || null }
    $('save-guest').disabled = true
    try {
      if (id) {
        await functionCall('manage-invitations', { action: 'update_guest', id, ...formData })
        setStatus('guest-form-status', 'Cambios guardados. El folio y el QR se conservaron.')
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
    if (!event.target.matches('[data-select-guest]')) return
    const id = event.target.closest('tr').dataset.guestId
    if (event.target.checked) state.selected.add(id); else state.selected.delete(id)
    renderGuests()
  })
  $('select-all').addEventListener('change', () => {
    const query = $('guest-search').value.trim().toLocaleLowerCase('es-MX')
    for (const guest of state.guests.filter((g) => `${fullName(g)} ${g.folio}`.toLocaleLowerCase('es-MX').includes(query))) {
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
      if (button.dataset.action === 'copy') await navigator.clipboard.writeText(await getLink(guest))
      if (button.dataset.action === 'qr') downloadSvg(qrSvg(await getLink(guest)), guest.folio)
      if (button.dataset.action === 'revoke' || button.dataset.action === 'restore') {
        await functionCall('manage-invitations', { action: button.dataset.action === 'revoke' ? 'revoke_guest' : 'restore_guest', id: guest.id })
        await loadData()
      }
      if (button.dataset.action === 'copy') setStatus('guest-list-status', `Enlace de ${guest.folio} copiado.`)
    } catch (error) { setStatus('guest-list-status', error.message, 'error') }
  })

  $('new-pass-result').addEventListener('click', async (event) => {
    const action = event.target.closest('[data-pass-action]')?.dataset.passAction
    if (!action) return
    const link = $('new-pass-result').dataset.link
    const guest = state.guests.find((item) => item.id === $('new-pass-result').dataset.guestId)
    try {
      if (action === 'copy') await navigator.clipboard.writeText(link)
      if (action === 'qr' && guest) downloadSvg(qrSvg(link), guest.folio)
      if (action === 'print' && guest) await printPass(guest)
    } catch (error) { setStatus('guest-form-status', error.message, 'error') }
  })

  $('export-csv').addEventListener('click', exportCsv)
  $('csv-input').addEventListener('change', async (event) => {
    const file = event.target.files?.[0]
    if (!file) return
    try {
      const guests = parseCsv(await file.text())
      if (!guests.length) throw new Error('El CSV no contiene filas con nombre.')
      if (!window.confirm(`Se crearán ${guests.length} pases nuevos. ¿Deseas continuar?`)) return
      let created = 0
      for (const guest of guests) { await functionCall('manage-invitations', { action: 'create_guest', ...guest }); created += 1 }
      await loadData()
      setStatus('guest-list-status', `Importación completada: ${created} pases nuevos.`)
    } catch (error) { setStatus('guest-list-status', `Importación detenida: ${error.message}`, 'error') }
    finally { event.target.value = '' }
  })

  $('assign-selected').addEventListener('click', async () => {
    const ids = [...state.selected]
    try {
      await functionCall('manage-invitations', { action: 'assign_table', guestIds: ids, tableId: $('bulk-table').value || null })
      state.selected.clear(); await loadData()
      setStatus('guest-list-status', `${ids.length} pases actualizados. La capacidad se validó en la base privada.`)
    } catch (error) { setStatus('guest-list-status', error.message, 'error') }
  })
  $('print-labels').addEventListener('click', async () => {
    const selectedGuests = state.guests.filter((guest) => state.selected.has(guest.id))
    try { await printLabels(selectedGuests) } catch (error) { setStatus('guest-list-status', error.message, 'error') }
  })

  $('table-form').addEventListener('submit', async (event) => {
    event.preventDefault()
    try {
      await functionCall('manage-invitations', { action: 'create_table', label: $('table-label').value, capacity: Number($('table-capacity').value) })
      $('table-form').reset(); $('table-capacity').value = '8'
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

  $('start-scanner').addEventListener('click', startCamera)
  $('stop-scanner').addEventListener('click', stopCamera)
  $('manual-search-button').addEventListener('click', handleManualSearch)
  $('manual-search').addEventListener('keydown', (event) => { if (event.key === 'Enter') handleManualSearch() })
  $('manual-results').addEventListener('click', async (event) => {
    const button = event.target.closest('[data-checkin-id]')
    if (!button) return
    try { await checkIn({ guestId: button.dataset.checkinId }) }
    catch (error) { showCheckin({ status: 'error', error: error.message }) }
  })
  document.addEventListener('visibilitychange', () => { if (document.hidden) stopCamera() })
  window.addEventListener('hashchange', () => { if (!$('admin-app').hidden) navigate(location.hash.slice(1), false) })
}

if (!supabaseConfigured) {
  $('setup-notice').hidden = false
  $('login-form').querySelectorAll('input,button').forEach((control) => { control.disabled = true })
}
else setStatus('login-status', 'Acceso seguro. La clave pública se limita por RLS y nunca incluye secretos administrativos.')
bindEvents()
