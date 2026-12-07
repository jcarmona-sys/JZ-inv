const DEMO_NOTICE = 'Registro sintético de demostración. No autoriza el acceso al evento.'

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
    const dataUrl = new URL('data/guests.example.json', document.baseURI)
    const response = await fetch(dataUrl, { cache: 'no-cache' })
    if (!response.ok) throw new Error(`No se pudo cargar el registro de pases (${response.status}).`)
    const registry = await response.json()
    if (registry.testOnly !== true || registry.notice !== DEMO_NOTICE) {
      message.textContent = 'La vista estática solo incluye datos de demostración. Para emitir pases reales se requiere validación privada.'
      message.classList.add('is-error')
      return
    }
    const guest = registry.guests?.find((entry) => entry.id === id && entry.status === 'active' && entry.invitationType === 'digital')
    if (!guest || !Number.isInteger(guest.seats) || guest.seats < 1) {
      message.textContent = 'No encontramos un pase asociado con este enlace. Verifica que abriste el mensaje original.'
      message.classList.add('is-error')
      return
    }

    const isDemo = true
    document.getElementById('guest-name').textContent = guest.name
    document.getElementById('guest-seats').textContent = String(guest.seats)
    document.getElementById('guest-seat-label').textContent = guest.seats === 1 ? 'persona' : 'personas'
    document.getElementById('guest-folio').textContent = guest.folio
    document.getElementById('guest-qr').alt = isDemo
      ? 'Código QR de demostración. Este pase sintético no es válido para ingresar al evento.'
      : `Código QR del pase con folio ${guest.folio}.`
    card.setAttribute('aria-label', isDemo ? 'Pase sintético de demostración, sin validez de acceso.' : `Pase de ${guest.name}, folio ${guest.folio}.`)
    card.hidden = false
    message.hidden = true
    if (isDemo) {
      card.querySelector('.pass-card__disclaimer').textContent = 'Pase sintético de demostración · sin validez de acceso'
    }
  } catch {
    message.textContent = 'No se pudo consultar este pase. Revisa tu conexión y vuelve a abrir el enlace.'
    message.classList.add('is-error')
  }

  printButton?.addEventListener('click', () => window.print())
}
