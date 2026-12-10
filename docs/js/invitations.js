const DEMO_NOTICE = 'Registro sintético de demostración. No autoriza el acceso al evento.'
const DEMO_ID = 'xW7HbMTJRznVVdK6q5xUWM-CZ5dURXST'
const labels = { pending: 'Pendiente de responder', confirmed: 'Asistencia confirmada', declined: 'No podrá asistir' }

function showPersonalWelcome(name) {
  const welcome = document.getElementById('opening-welcome')
  if (!welcome || !name) return
  welcome.textContent = `Con cariño, preparamos este lugar para ti, ${name}.`
  welcome.hidden = false
}

function paintGuest(guest, isDemo) {
  document.getElementById('guest-name').textContent = guest.name
  document.getElementById('guest-seats').textContent = String(guest.seats)
  document.getElementById('guest-seat-label').textContent = guest.seats === 1 ? 'lugar reservado' : 'lugares reservados'
  document.getElementById('guest-status').textContent = isDemo ? 'Vista de demostración' : 'Invitación personal'
  const table = document.getElementById('guest-table')
  table.textContent = guest.table ? `Mesa asignada · ${guest.table}` : 'La mesa se asignará más adelante.'
  table.hidden = false
  document.getElementById('pase').hidden = false
  document.getElementById('pass-card').hidden = false
  document.getElementById('rsvp').hidden = false
  document.getElementById('rsvp-form').hidden = false
  if (!isDemo) showPersonalWelcome(guest.name)
  paintRsvp(guest, isDemo)
}

function paintRsvp(guest, isDemo, notice = '') {
  const status = labels[guest.rsvpStatus] ?? labels.pending
  const state = document.getElementById('rsvp-state')
  const personalStatus = document.getElementById('guest-status')
  const timestamp = document.getElementById('rsvp-responded-at')
  const message = document.getElementById('rsvp-message')
  state.textContent = isDemo ? 'Demostración · no se guardan respuestas' : status
  if (personalStatus) personalStatus.textContent = isDemo ? 'Vista de demostración' : status
  timestamp.textContent = guest.respondedAt
    ? `Última respuesta · ${new Date(guest.respondedAt).toLocaleString('es-MX', { dateStyle: 'long', timeStyle: 'short', timeZone: 'America/Mexico_City' })}`
    : ''
  message.textContent = notice || (isDemo
    ? 'Este enlace muestra el diseño con información sintética.'
    : guest.rsvpOpen
      ? guest.rsvpStatus === 'pending' ? 'Por favor, indícanos si podrás acompañarnos.' : 'Puedes cambiar tu respuesta mientras la confirmación permanezca abierta.'
      : 'El periodo de confirmación está cerrado. Si necesitas corregir tu respuesta, comunícate con nosotros.')
  const action = document.getElementById('personal-rsvp-link')
  if (action) {
    action.hidden = isDemo
    action.textContent = !guest.rsvpOpen
      ? 'Ver mi respuesta'
      : guest.rsvpStatus === 'pending' ? 'Confirmar asistencia' : 'Modificar respuesta'
  }
  document.querySelectorAll('#rsvp-form button[type="submit"]').forEach((button) => {
    button.disabled = isDemo || !guest.rsvpOpen
  })
}

async function responseJson(response) {
  const data = await response.json().catch(() => ({}))
  if (!response.ok) {
    const error = new Error(data.error || `No se pudo completar la solicitud (${response.status}).`)
    error.status = response.status
    throw error
  }
  return data
}

export async function initializeInvitations() {
  const token = new URLSearchParams(window.location.search).get('i')
  const message = document.getElementById('pass-message')
  const retry = document.getElementById('retry-pass')
  if (!token) {
    document.querySelector('.site-header nav a[href="#pase"]')?.remove()
    document.querySelector('.site-header nav')?.classList.add('site-nav--general')
    return
  }
  if (!message) return

  document.getElementById('pase').hidden = false
  document.getElementById('pass-card').hidden = true
  document.getElementById('rsvp-form').hidden = true
  message.hidden = false
  message.classList.remove('is-error')
  message.classList.add('is-loading')
  message.textContent = 'Preparando tu invitación personal…'
  retry.hidden = true
  if (!/^[A-Za-z0-9_-]{24,64}$/.test(token)) {
    message.classList.remove('is-loading')
    message.classList.add('is-error')
    message.textContent = 'No encontramos una invitación activa asociada con este enlace.'
    return
  }

  let guest
  let isDemo = false
  try {
    if (token === DEMO_ID) {
      const response = await fetch(new URL('data/guests.example.json', document.baseURI), { cache: 'no-cache' })
      const registry = await response.json()
      const fixture = registry.testOnly === true && registry.notice === DEMO_NOTICE
        ? registry.guests?.find((entry) => entry.id === token && entry.status === 'active')
        : null
      if (!fixture) throw new Error('invalid')
      guest = { name: fixture.name, seats: fixture.seats, folio: fixture.folio, table: null, rsvpStatus: 'pending', respondedAt: null, rsvpOpen: false }
      isDemo = true
    } else {
      const { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, supabaseConfigured } = await import('./supabase-config.js?v=20261210-rsvp')
      if (!supabaseConfigured) throw new Error('configuration')
      const response = await fetch(`${SUPABASE_URL.replace(/\/+$/, '')}/functions/v1/invite-lookup`, {
        method: 'POST',
        headers: { apikey: SUPABASE_PUBLISHABLE_KEY, 'Content-Type': 'application/json' },
        body: JSON.stringify({ token }),
        cache: 'no-store',
        referrerPolicy: 'no-referrer',
      })
      const data = await responseJson(response)
      guest = {
        name: data.name, seats: data.seats, folio: data.folio, table: data.table,
        rsvpStatus: data.rsvpStatus, respondedAt: data.respondedAt, rsvpOpen: data.rsvpOpen === true,
      }
    }
    if (typeof guest.name !== 'string' || !Number.isInteger(guest.seats) || guest.seats < 1) throw new Error('invalid')
    paintGuest(guest, isDemo)
    message.hidden = true
    message.classList.remove('is-loading', 'is-error')

    document.getElementById('rsvp-form').onsubmit = async (event) => {
      event.preventDefault()
      if (isDemo || !guest.rsvpOpen) return
      const status = event.submitter?.value
      if (!['confirmed', 'declined'].includes(status)) return
      const buttons = [...event.currentTarget.querySelectorAll('button[type="submit"]')]
      buttons.forEach((button) => { button.disabled = true })
      document.getElementById('rsvp-message').textContent = 'Guardando tu respuesta…'
      try {
        const { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } = await import('./supabase-config.js?v=20261210-rsvp')
        const response = await fetch(`${SUPABASE_URL.replace(/\/+$/, '')}/functions/v1/rsvp-response`, {
          method: 'POST',
          headers: { apikey: SUPABASE_PUBLISHABLE_KEY, 'Content-Type': 'application/json' },
          body: JSON.stringify({ token, status }),
          cache: 'no-store',
          referrerPolicy: 'no-referrer',
        })
        const saved = await responseJson(response)
        guest.rsvpStatus = saved.status
        guest.respondedAt = saved.respondedAt
        paintRsvp(guest, false, status === 'confirmed'
          ? '¡Gracias por confirmar! Nos encantará compartir este día contigo.'
          : 'Gracias por avisarnos. Si tus planes cambian, puedes actualizar tu respuesta mientras el periodo siga abierto.')
      } catch (error) {
        paintRsvp(guest, false, error.status === 409
          ? 'El periodo de confirmación está cerrado.'
          : error.status === 429
            ? 'Se alcanzó el límite de cambios. Intenta de nuevo más tarde.'
            : error.status === 404
              ? 'Este enlace ya no está activo.'
              : 'No pudimos guardar tu respuesta. Comprueba tu conexión y vuelve a intentarlo.')
      } finally {
        buttons.forEach((button) => { button.disabled = !guest.rsvpOpen })
      }
    }
  } catch (error) {
    message.classList.remove('is-loading')
    message.classList.add('is-error')
    if (error.message === 'invalid' || error.status === 404 || error.status === 410) {
      message.textContent = 'No encontramos una invitación activa asociada con este enlace. Si necesitas ayuda, comunícate con Zeret y Javier.'
    } else if (error.status === 409) {
      message.textContent = 'El periodo de confirmación está cerrado.'
    } else {
      message.textContent = 'No pudimos cargar tu invitación ahora. Comprueba tu conexión y vuelve a intentarlo.'
      retry.hidden = false
    }
  }
  retry.onclick = () => initializeInvitations()
}
