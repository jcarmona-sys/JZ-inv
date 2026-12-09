import { buildInvitationUrl, createQrSvg, qrSvgDataUrl } from './qr.js?v=20261209-qr-fix'

const DEMO_NOTICE = 'Registro sintético de demostración. No autoriza el acceso al evento.'
const DEMO_ID = 'xW7HbMTJRznVVdK6q5xUWM-CZ5dURXST'

function wrapText(context, text, maxWidth) {
  const words = String(text).split(/\s+/)
  const lines = []
  let line = ''
  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word
    if (line && context.measureText(candidate).width > maxWidth) {
      lines.push(line)
      line = word
    } else line = candidate
  }
  if (line) lines.push(line)
  return lines
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const image = new Image()
    image.onload = () => resolve(image)
    image.onerror = () => reject(new Error('image-unavailable'))
    image.src = src
  })
}

async function savePassAsPng(guest, id, isDemo) {
  const url = buildInvitationUrl(id)
  const [qrImage, artwork] = await Promise.all([
    loadImage(qrSvgDataUrl(await createQrSvg(url, { title: `Código QR del pase ${guest.folio}` }))),
    loadImage(new URL('assets/optimized/pase-impreso.webp', document.baseURI).href),
  ])
  const canvas = document.createElement('canvas')
  canvas.width = 1200
  canvas.height = 1600
  const context = canvas.getContext('2d')
  if (!context) throw new Error('canvas-unavailable')

  context.fillStyle = '#FAF2E7'
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.strokeStyle = '#B69759'
  context.lineWidth = 3
  context.strokeRect(36, 36, 1128, 1528)
  context.lineWidth = 1
  context.strokeRect(54, 54, 1092, 1492)

  context.textAlign = 'center'
  context.fillStyle = '#792332'
  context.font = '600 28px Georgia, serif'
  context.letterSpacing = '5px'
  context.fillText('ZERET  &  JAVIER', 600, 120)
  context.font = '400 26px Georgia, serif'
  context.fillStyle = '#633B27'
  context.fillText('PASE PERSONAL', 600, 178)
  context.beginPath()
  context.moveTo(190, 205)
  context.lineTo(1010, 205)
  context.stroke()

  context.letterSpacing = '0px'
  context.fillStyle = '#421820'
  context.font = 'italic 60px "URW Chancery L", "Segoe Script", Georgia, serif'
  const nameLines = wrapText(context, guest.name, 1000).slice(0, 3)
  nameLines.forEach((line, index) => context.fillText(line, 600, 315 + index * 76))
  const infoTop = 360 + nameLines.length * 76

  context.fillStyle = '#792332'
  context.font = '700 74px Georgia, serif'
  context.fillText(String(guest.seats), 600, infoTop + 40)
  context.font = '18px Georgia, serif'
  context.fillStyle = '#633B27'
  context.fillText(guest.seats === 1 ? 'PERSONA AUTORIZADA' : 'PERSONAS AUTORIZADAS', 600, infoTop + 74)

  const tableText = guest.table ? `MESA · ${guest.table}` : 'TU MESA SERÁ ASIGNADA PRÓXIMAMENTE'
  context.font = '700 22px Georgia, serif'
  const tableLines = wrapText(context, tableText, 1000)
  tableLines.slice(0, 2).forEach((line, index) => context.fillText(line, 600, infoTop + 128 + index * 32))
  context.fillStyle = '#766053'
  context.font = '18px Georgia, serif'
  context.fillText(`FOLIO · ${guest.folio}`, 600, infoTop + 205)

  context.textAlign = 'left'
  context.fillStyle = '#792332'
  context.font = '700 17px Georgia, serif'
  context.fillText('FECHA', 425, 830)
  context.fillText('HORA', 425, 900)
  context.fillText('LUGAR', 425, 970)
  context.fillStyle = '#633B27'
  context.font = '22px Georgia, serif'
  context.fillText('Lunes 28 de diciembre de 2026', 425, 862)
  context.fillText('2:00 p. m.', 425, 932)
  context.font = '20px Georgia, serif'
  context.fillText('El Sauzi Terraza & Jardín', 425, 1002)
  context.font = '16px Georgia, serif'
  wrapText(context, 'Santos Degollado Oriente #84A, Col. Cuauhtémoc, Zitácuaro, Michoacán', 690)
    .slice(0, 3).forEach((line, index) => context.fillText(line, 425, 1032 + index * 25))

  context.save()
  context.beginPath()
  context.rect(100, 780, 275, 440)
  context.clip()
  context.drawImage(artwork, 100, 780, 275, 412)
  context.restore()
  context.fillStyle = '#B69759'
  context.strokeRect(100, 780, 275, 440)

  context.fillStyle = '#fff'
  context.fillRect(760, 1120, 270, 270)
  context.drawImage(qrImage, 770, 1130, 250, 250)
  context.textAlign = 'center'
  context.fillStyle = '#633B27'
  context.font = 'italic 16px Georgia, serif'
  context.fillText('Código personal · consulta actualizada en línea', 895, 1422)
  context.font = '15px Georgia, serif'
  context.fillStyle = '#792332'
  context.fillText(isDemo ? 'DEMO SINTÉTICO · SIN VALIDEZ DE ACCESO' : '28 · XII · 2026', 600, 1500)

  const blob = await new Promise((resolve, reject) => canvas.toBlob((value) => value ? resolve(value) : reject(new Error('download-unavailable')), 'image/png'))
  const downloadUrl = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = downloadUrl
  anchor.download = `JZ-pase-${String(guest.folio).replace(/[^A-Za-z0-9_-]/g, '-')}.png`
  anchor.click()
  window.setTimeout(() => URL.revokeObjectURL(downloadUrl), 1000)
}

function showPersonalWelcome(name) {
  const welcome = document.getElementById('opening-welcome')
  if (!welcome || !name) return
  welcome.textContent = `Con cariño, preparamos este lugar para ti, ${name}.`
  welcome.hidden = false
}

async function presentGuest(guest, id, isDemo) {
  document.getElementById('guest-name').textContent = guest.name
  document.getElementById('guest-seats').textContent = String(guest.seats)
  document.getElementById('guest-seat-label').textContent = guest.seats === 1 ? 'persona autorizada' : 'personas autorizadas'
  document.getElementById('guest-folio').textContent = guest.folio
  document.getElementById('guest-status').textContent = isDemo ? 'Demostración · sin validez' : 'Pase activo'
  const guestTable = document.getElementById('guest-table')
  guestTable.textContent = guest.table ? `Mesa · ${guest.table}` : 'Tu mesa será asignada próximamente.'
  guestTable.hidden = false
  const qr = document.getElementById('guest-qr')
  const inviteUrl = buildInvitationUrl(id)
  const qrImage = qrSvgDataUrl(await createQrSvg(inviteUrl, { title: `Código QR del pase ${guest.folio}` }))
  qr.src = qrImage
  qr.alt = isDemo ? 'Código QR sintético de demostración; sin validez de acceso.' : `Código QR personal del pase ${guest.folio}.`
  const expandedQr = document.getElementById('guest-qr-large')
  expandedQr.src = qrImage
  expandedQr.alt = qr.alt
  const card = document.getElementById('pass-card')
  card.setAttribute('aria-label', isDemo ? 'Pase sintético de demostración, sin validez de acceso.' : `Pase de ${guest.name}, folio ${guest.folio}.`)
  card.hidden = false
  card.querySelector('.pass-card__disclaimer').textContent = isDemo
    ? 'Pase sintético de demostración · sin validez de acceso'
    : 'Pase personal · muestra este código al ingresar'
  if (!isDemo) showPersonalWelcome(guest.name)
}

export async function initializeInvitations() {
  const id = new URLSearchParams(window.location.search).get('i')
  const message = document.getElementById('pass-message')
  const card = document.getElementById('pass-card')
  const retryButton = document.getElementById('retry-pass')
  const printButton = document.getElementById('print-pass')
  const saveButton = document.getElementById('save-pass')
  if (!message || !card || !id) return

  card.hidden = true
  message.hidden = false
  message.classList.remove('is-error')
  message.classList.add('is-loading')
  message.textContent = 'Preparando tu pase personal…'
  if (retryButton) retryButton.hidden = true

  const invalidLink = () => {
    message.classList.remove('is-loading')
    message.classList.add('is-error')
    message.textContent = 'No encontramos un pase activo asociado con este enlace. Si necesitas ayuda, contacta a Zeret y Javier.'
    if (retryButton) retryButton.hidden = true
  }

  if (!/^[A-Za-z0-9_-]{24,64}$/.test(id)) {
    invalidLink()
    return
  }

  let guest
  let isDemo = false
  try {
    if (id === DEMO_ID) {
      const dataUrl = new URL('data/guests.example.json', document.baseURI)
      const response = await fetch(dataUrl, { cache: 'no-cache' })
      if (!response.ok) throw new Error('demo-unavailable')
      const registry = await response.json()
      if (registry.testOnly === true && registry.notice === DEMO_NOTICE) {
        const fixture = registry.guests?.find((entry) => entry.id === id && entry.status === 'active')
        if (fixture) {
          guest = { name: fixture.name, seats: fixture.seats, folio: fixture.folio, table: null }
          isDemo = true
        }
      }
    } else {
      const { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, supabaseConfigured } = await import('./supabase-config.js?v=20261209-pass-states')
      if (!supabaseConfigured) throw new Error('configuration-unavailable')
      const response = await fetch(`${SUPABASE_URL.replace(/\/+$/, '')}/functions/v1/invite-lookup`, {
        method: 'POST',
        headers: { apikey: SUPABASE_PUBLISHABLE_KEY, 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: id }),
        cache: 'no-store',
      })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) {
        const error = new Error(data.code || (response.status === 404 ? 'invalid' : response.status === 410 ? 'revoked' : 'unavailable'))
        error.status = response.status
        throw error
      }
      guest = data
    }

    if (!guest || !Number.isInteger(guest.seats) || guest.seats < 1 || typeof guest.name !== 'string' || !guest.folio) {
      const error = new Error('invalid')
      error.status = 404
      throw error
    }
    await presentGuest(guest, id, isDemo)
    message.hidden = true
    message.classList.remove('is-loading', 'is-error')

    printButton.onclick = () => window.print()
    saveButton.onclick = async () => {
      saveButton.disabled = true
      saveButton.textContent = 'Preparando imagen…'
      try {
        await savePassAsPng(guest, id, isDemo)
      } catch {
        message.hidden = false
        message.classList.add('is-error')
        message.textContent = 'No pudimos generar la imagen del pase. Puedes imprimirlo o volver a intentarlo.'
      } finally {
        saveButton.disabled = false
        saveButton.textContent = 'Guardar pase como imagen'
      }
    }
  } catch (error) {
    message.classList.remove('is-loading')
    if (error?.status === 404 || error?.status === 410 || error?.message === 'invalid' || error?.message === 'revoked') {
      invalidLink()
    } else if (error?.message === 'qr-unavailable' || error?.message === 'canvas-unavailable') {
      message.classList.add('is-error')
      message.textContent = 'El pase se encontró, pero no se pudo preparar el QR. Recarga la invitación para volver a intentarlo.'
      if (retryButton) retryButton.hidden = false
    } else if (error?.status >= 500) {
      message.classList.add('is-error')
      message.textContent = 'El servicio de consulta está temporalmente ocupado. Vuelve a intentarlo en un momento.'
      if (retryButton) retryButton.hidden = false
    } else {
      message.classList.add('is-error')
      message.textContent = 'No pudimos cargar tu pase ahora. Comprueba tu conexión y vuelve a intentarlo.'
      if (retryButton) retryButton.hidden = false
    }
  }

  if (retryButton) retryButton.onclick = () => initializeInvitations()
}

const qrDialog = document.getElementById('qr-dialog')
document.getElementById('expand-guest-qr')?.addEventListener('click', () => qrDialog?.showModal())
document.getElementById('close-qr-dialog')?.addEventListener('click', () => qrDialog?.close())
