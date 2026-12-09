export const INVITATION_BASE_URL = 'https://jcarmona-sys.github.io/JZ-inv/'
const TOKEN_PATTERN = /^[A-Za-z0-9_-]{24,64}$/
let qrLibraryPromise

export function tokenFromLink(value) {
  let token = String(value ?? '').trim()
  try {
    const parsed = new URL(token, INVITATION_BASE_URL)
    token = parsed.searchParams.get('i') || token
  } catch { /* Accept a raw token. */ }
  if (!TOKEN_PATTERN.test(token)) throw new Error('El enlace personal no contiene un token válido.')
  return token
}

export function buildInvitationUrl(value) {
  const url = new URL(INVITATION_BASE_URL)
  url.searchParams.set('i', tokenFromLink(value))
  return url.href
}

export function loadQrLibrary() {
  if (typeof window.qrcode === 'function') return Promise.resolve()
  if (qrLibraryPromise) return qrLibraryPromise

  qrLibraryPromise = new Promise((resolve, reject) => {
    const script = document.createElement('script')
    script.src = new URL('js/vendor/qrcode-generator.js', document.baseURI).href
    script.dataset.jzQrLibrary = 'true'
    script.onload = () => typeof window.qrcode === 'function'
      ? resolve()
      : reject(new Error('qr-unavailable'))
    script.onerror = () => reject(new Error('qr-unavailable'))
    document.head.append(script)
  }).catch((error) => {
    qrLibraryPromise = undefined
    throw error
  })

  return qrLibraryPromise
}

export async function createQrSvg(value, { cellSize = 8, title = 'Código QR personal' } = {}) {
  await loadQrLibrary()
  const qr = window.qrcode(0, 'Q')
  qr.addData(String(value), 'Byte')
  qr.make()
  return qr.createSvgTag({ cellSize, margin: cellSize * 4, scalable: true, title })
}

export function qrSvgDataUrl(svg) {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
}

export function downloadSvg(svg, fileName) {
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }))
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = `${fileName}.svg`
  anchor.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export async function downloadPng(value, fileName, { size = 1200 } = {}) {
  const svg = await createQrSvg(value, { cellSize: 6 })
  const source = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }))
  try {
    const image = new Image()
    image.src = source
    await image.decode()
    const canvas = document.createElement('canvas')
    canvas.width = size
    canvas.height = size
    const context = canvas.getContext('2d')
    if (!context) throw new Error('canvas-unavailable')
    context.fillStyle = '#fff'
    context.fillRect(0, 0, size, size)
    context.imageSmoothingEnabled = false
    context.drawImage(image, 0, 0, size, size)
    const blob = await new Promise((resolve, reject) => canvas.toBlob((result) => result ? resolve(result) : reject(new Error('download-unavailable')), 'image/png'))
    const downloadUrl = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = downloadUrl
    anchor.download = `${fileName}.png`
    anchor.click()
    window.setTimeout(() => URL.revokeObjectURL(downloadUrl), 1000)
  } finally {
    URL.revokeObjectURL(source)
  }
}
