const DEMO_NOTICE = 'Registro sintético de demostración. No autoriza el acceso al evento.'
const DEMO_ID = 'xW7HbMTJRznVVdK6q5xUWM-CZ5dURXST'

async function loadQrGenerator() {
  if (typeof window.qrcode === 'function') return
  await new Promise((resolve, reject) => {
    const script = document.createElement('script')
    script.src = new URL('js/vendor/qrcode-generator.js', document.baseURI).href
    script.onload = resolve
    script.onerror = () => reject(new Error('No se pudo preparar el QR del pase.'))
    document.head.append(script)
  })
}

function makeQr(value) {
  const qr = window.qrcode(0, 'Q')
  qr.addData(value, 'Byte')
  qr.make()
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(qr.createSvgTag(5, 4))}`
}

export async function initializeInvitations() {
  const params = new URLSearchParams(window.location.search)
  const id = params.get('i')
  const message = document.getElementById('pass-message')
  const card = document.getElementById('pass-card')
  const printButton = document.getElementById('print-pass')
  if (!message || !card || !id) return

  if (!/^[A-Za-z0-9_-]{24,64}$/.test(id)) {
    message.textContent = 'El enlace no es válido. Solicita a Zeret y Javier el pase que te corresponde.'
    message.classList.add('is-error')
    return
  }

  try {
    let guest
    let isDemo = false
    if (id === DEMO_ID) {
      const dataUrl = new URL('data/guests.example.json', document.baseURI)
      const response = await fetch(dataUrl, { cache: 'no-cache' })
      if (!response.ok) throw new Error(`No se pudo cargar el pase de demostración (${response.status}).`)
      const registry = await response.json()
      if (registry.testOnly === true && registry.notice === DEMO_NOTICE) {
        const fixture = registry.guests?.find((entry) => entry.id === id && entry.status === 'active')
        if (fixture) {
          guest = { name: fixture.name, seats: fixture.seats, folio: fixture.folio, table: null }
          isDemo = true
        }
      }
    } else {
      const { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, supabaseConfigured } = await import('./supabase-config.js')
      if (!supabaseConfigured) throw new Error('Los pases personalizados estarán disponibles después de configurar la base privada.')
      const response = await fetch(`${SUPABASE_URL.replace(/\/+$/, '')}/functions/v1/invite-lookup`, {
        method: 'POST',
        headers: { apikey: SUPABASE_PUBLISHABLE_KEY, 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: id }),
        cache: 'no-store',
      })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(data.error || 'No encontramos un pase asociado con este enlace.')
      guest = data
    }
    if (!guest || !Number.isInteger(guest.seats) || guest.seats < 1) throw new Error('No encontramos un pase asociado con este enlace.')

    document.getElementById('guest-name').textContent = guest.name
    document.getElementById('guest-seats').textContent = String(guest.seats)
    document.getElementById('guest-seat-label').textContent = guest.seats === 1 ? 'persona' : 'personas'
    document.getElementById('guest-folio').textContent = guest.folio
    const guestTable = document.getElementById('guest-table')
    if (guest.table) { guestTable.textContent = `Mesa: ${guest.table}`; guestTable.hidden = false }
    else guestTable.hidden = true
    await loadQrGenerator()
    const qr = document.getElementById('guest-qr')
    qr.src = makeQr(`${window.location.origin}${window.location.pathname}?i=${encodeURIComponent(id)}`)
    qr.alt = isDemo ? 'Código QR sintético de demostración; sin validez de acceso.' : `Código QR personal del pase ${guest.folio}.`
    card.setAttribute('aria-label', isDemo ? 'Pase sintético de demostración, sin validez de acceso.' : `Pase de ${guest.name}, folio ${guest.folio}.`)
    card.hidden = false
    message.hidden = true
    if (isDemo) {
      card.querySelector('.pass-card__disclaimer').textContent = 'Pase sintético de demostración · sin validez de acceso'
    } else {
      card.querySelector('.pass-card__disclaimer').textContent = 'Pase personal · muestra este código al ingresar'
    }
  } catch (error) {
    message.textContent = error instanceof Error ? error.message : 'No se pudo consultar este pase. Revisa tu conexión y vuelve a abrir el enlace.'
    message.classList.add('is-error')
  }

  printButton?.addEventListener('click', () => window.print())
}
