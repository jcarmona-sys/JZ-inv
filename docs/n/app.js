import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from '../js/supabase-config.js'
import { RELEASE_AT, releasePhase, remainingParts } from './gate.mjs'

const OPEN_AT_TEXT = '2026-12-12T19:00:00.000Z'
const WEDDING_AT = Date.parse('2026-12-28T20:00:00.000Z')
const API_URL = `${SUPABASE_URL}/functions/v1/project-n`
const PHOTO_FILES = Object.freeze({
  bride: '01-zeret.webp',
  groom: '02-javier.webp',
  couple: '03-nosotros.webp',
  history: '04-nuestra-historia.webp',
  commitment: '05-compromiso.webp',
  closing: '06-para-siempre.webp',
})
const gate = document.querySelector('#gate')
const access = document.querySelector('#access')
const experience = document.querySelector('#experience')
const app = document.querySelector('.n-app')
const gateStatus = document.querySelector('#gate-status')
const gateDescription = document.querySelector('#gate-description')
const clockParts = {
  days: document.querySelector('#clock-days'),
  hours: document.querySelector('#clock-hours'),
  minutes: document.querySelector('#clock-minutes'),
  seconds: document.querySelector('#clock-seconds'),
}

let serverTimeBase = 0
let performanceBase = 0
let accessToken = null
let hasOpened = false
let lastClockCheck = 0
let weddingClockTimer = null

const element = (tag, className = '', text = '') => {
  const node = document.createElement(tag)
  if (className) node.className = className
  if (text !== undefined && text !== null) node.textContent = String(text)
  return node
}

function setStatus(message) {
  gateStatus.textContent = message
}

function estimatedServerTime() {
  return serverTimeBase + Math.max(0, performance.now() - performanceBase)
}

function formatClock(serverNow) {
  const values = remainingParts(serverNow)
  for (const [key, node] of Object.entries(clockParts)) {
    node.textContent = String(values[key]).padStart(2, '0')
  }
}

async function getClock() {
  const response = await fetch(API_URL, {
    method: 'GET',
    headers: { apikey: SUPABASE_PUBLISHABLE_KEY },
    cache: 'no-store',
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
  })
  const result = await response.json().catch(() => null)
  if (!response.ok || !result || !Number.isFinite(Number(result.serverNow))
    || Number(result.opensAt) !== RELEASE_AT || result.opensAt !== Date.parse(OPEN_AT_TEXT)) {
    throw new Error('clock_unavailable')
  }
  serverTimeBase = Number(result.serverNow)
  performanceBase = performance.now()
  lastClockCheck = performanceBase
  return result
}

function showAccess() {
  if (hasOpened || accessToken) return
  hasOpened = true
  gate.hidden = true
  access.hidden = false
  access.replaceChildren()
  const card = element('section', 'access__card')
  const eyebrow = element('p', 'n-kicker', 'Acceso reservado')
  const title = element('h1', '', 'Iniciar sesión')
  title.id = 'access-title'
  const intro = element('p', '', 'Usa una cuenta autorizada para continuar.')
  const form = element('form', 'access__form')
  form.autocomplete = 'on'

  const emailLabel = element('label', '', 'Correo electrónico')
  const email = element('input')
  email.id = 'n-email'
  email.name = 'email'
  email.type = 'email'
  email.required = true
  email.autocomplete = 'username'
  email.inputMode = 'email'
  emailLabel.htmlFor = email.id
  emailLabel.append(email)

  const passwordLabel = element('label', '', 'Contraseña')
  const password = element('input')
  password.id = 'n-password'
  password.name = 'password'
  password.type = 'password'
  password.required = true
  password.autocomplete = 'current-password'
  passwordLabel.htmlFor = password.id
  passwordLabel.append(password)

  const submit = element('button', '', 'Continuar')
  submit.type = 'submit'
  const status = element('p', 'access__status')
  status.id = 'access-status'
  status.setAttribute('role', 'status')
  status.setAttribute('aria-live', 'polite')
  form.append(emailLabel, passwordLabel, submit)
  card.append(eyebrow, title, intro, form, status)
  access.append(card)
  app.setAttribute('aria-busy', 'false')

  form.addEventListener('submit', async (event) => {
    event.preventDefault()
    if (!email.value.trim() || !password.value) return
    submit.disabled = true
    status.textContent = 'Verificando acceso.'
    try {
      const authResponse = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, {
        method: 'POST',
        headers: { apikey: SUPABASE_PUBLISHABLE_KEY, 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.value.trim(), password: password.value }),
        cache: 'no-store',
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
      })
      password.value = ''
      const authResult = await authResponse.json().catch(() => null)
      if (!authResponse.ok || typeof authResult?.access_token !== 'string') {
        status.textContent = 'No se pudo validar la cuenta. Revisa tus datos e inténtalo de nuevo.'
        return
      }
      const snapshotResponse = await fetch(API_URL, {
        method: 'POST',
        headers: {
          apikey: SUPABASE_PUBLISHABLE_KEY,
          Authorization: `Bearer ${authResult.access_token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ action: 'snapshot' }),
        cache: 'no-store',
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
      })
      const snapshot = await snapshotResponse.json().catch(() => null)
      if (snapshotResponse.status === 423 || snapshot?.state === 'locked') {
        accessToken = null
        hasOpened = false
        access.hidden = true
        gate.hidden = false
        gateDescription.textContent = 'Esta experiencia aún no está disponible.'
        setStatus('Comprobando disponibilidad.')
        await refreshClock()
        return
      }
      if (snapshotResponse.status === 401) {
        status.textContent = 'La sesión no pudo validarse. Inténtalo de nuevo.'
        return
      }
      if (snapshotResponse.status === 403) {
        status.textContent = 'Esta cuenta no tiene acceso.'
        return
      }
      if (!snapshotResponse.ok || !snapshot?.content || !snapshot?.overview) {
        status.textContent = 'No se pudo cargar la información protegida.'
        return
      }
      accessToken = authResult.access_token
      renderExperience(snapshot)
    } catch {
      password.value = ''
      status.textContent = 'No se pudo completar la conexión. Vuelve a intentarlo.'
    } finally {
      submit.disabled = false
    }
  })
  title.focus()
}

function photoUrl(key) {
  const file = PHOTO_FILES[key]
  if (!file) return null
  return new URL(`../assets/photos/${file}`, import.meta.url).href
}

function addPhoto(figureClass, key, alt) {
  const src = photoUrl(key)
  if (!src) return null
  const figure = element('figure', figureClass)
  const img = element('img')
  img.src = src
  img.alt = alt
  img.loading = 'lazy'
  img.decoding = 'async'
  figure.append(img)
  return figure
}

function sectionHeading(parent, eyebrow, title, description = '') {
  const heading = element('header', 'n-section__heading')
  heading.append(element('p', 'n-kicker', eyebrow))
  heading.append(element('h2', '', title))
  if (description) heading.append(element('p', '', description))
  parent.append(heading)
  return heading
}

function renderPortraits(parent, principals) {
  const section = element('section', 'n-section')
  section.setAttribute('aria-labelledby', 'n-people-title')
  sectionHeading(section, 'Dos caminos', 'Un mismo hogar', '')
  const title = section.querySelector('h2')
  title.id = 'n-people-title'
  const grid = element('div', 'n-portraits')
  const ordered = ['bride', 'groom']
  for (const role of ordered) {
    const person = principals.find((item) => item.role === role)
    if (!person) continue
    const photo = addPhoto('n-portrait', role, `Retrato de ${person.name}`)
    if (!photo) continue
    const caption = element('figcaption', '', person.name)
    photo.append(caption)
    grid.append(photo)
  }
  section.append(grid)
  parent.append(section)
}

function renderWeddingClock(parent, content, serverNow) {
  const section = element('section', 'n-section')
  section.id = 'fecha'
  sectionHeading(section, content.eventEyebrow, content.eventTitle, content.eventIntro)
  const clock = element('div', 'n-stats')
  clock.setAttribute('role', 'timer')
  clock.setAttribute('aria-label', content.eventTimerLabel)
  const parts = {}
  for (const key of ['days', 'hours', 'minutes', 'seconds']) {
    const unit = element('div', 'n-stat')
    const value = element('strong', '', '00')
    const label = element('span', '', content.units[key])
    unit.append(value, label)
    clock.append(unit)
    parts[key] = value
  }
  section.append(clock)
  parent.append(section)
  let baseServer = Number(serverNow)
  let basePerformance = performance.now()
  const update = () => {
    const remaining = Math.max(0, WEDDING_AT - (baseServer + performance.now() - basePerformance))
    const seconds = Math.floor(remaining / 1000)
    const values = {
      days: Math.floor(seconds / 86_400),
      hours: Math.floor((seconds % 86_400) / 3_600),
      minutes: Math.floor((seconds % 3_600) / 60),
      seconds: seconds % 60,
    }
    for (const [key, value] of Object.entries(values)) parts[key].textContent = String(value).padStart(2, '0')
  }
  update()
  if (weddingClockTimer !== null) clearInterval(weddingClockTimer)
  weddingClockTimer = setInterval(update, 1000)
}

function renderTimeline(parent, items) {
  const section = element('section', 'n-section')
  section.id = 'recorrido'
  const content = parent.__content
  sectionHeading(section, content.timelineEyebrow, content.timelineTitle, content.timelineIntro)
  const list = element('ol', 'n-timeline')
  for (const item of items) {
    const entry = element('li')
    const time = element('time', '', item.dateLabel)
    time.dateTime = item.date
    entry.append(time, element('h3', '', item.title), element('p', '', item.copy))
    list.append(entry)
  }
  section.append(list)
  parent.append(section)
}

function renderChapters(parent, items) {
  const section = element('section', 'n-section')
  section.id = 'capitulos'
  const content = parent.__content
  sectionHeading(section, content.chaptersEyebrow, content.chaptersTitle, content.chaptersIntro)
  const list = element('div', 'n-chapters')
  for (const item of items) {
    const chapter = element('article', 'n-chapter reveal')
    const figure = addPhoto('n-chapter__photo', item.photo, item.alt)
    const copy = element('div', 'n-chapter__copy')
    copy.append(element('p', 'n-kicker', item.eyebrow), element('h3', '', item.title), element('p', '', item.copy))
    if (figure) chapter.append(figure)
    chapter.append(copy)
    list.append(chapter)
  }
  section.append(list)
  parent.append(section)
}

function renderOverview(parent, overview, content) {
  const section = element('section', 'n-section')
  section.id = 'organizacion'
  sectionHeading(section, content.overviewEyebrow, content.overviewTitle, content.overviewIntro)
  const stats = element('div', 'n-stats')
  const responded = overview.confirmedInvitations + overview.declinedInvitations
  const responseRate = overview.guestInvitations ? Math.round((responded / overview.guestInvitations) * 100) : 0
  const assignedRate = overview.guestSeats ? Math.round((overview.assignedGuestSeats / overview.guestSeats) * 100) : 0
  const values = [
    [overview.guestInvitations, content.stats.invitationLabel],
    [overview.confirmedInvitations, content.stats.confirmedLabel],
    [`${responseRate}%`, content.stats.responseLabel],
    [`${assignedRate}%`, content.stats.assignmentLabel],
  ]
  for (const [value, label] of values) {
    const item = element('div', 'n-stat')
    item.append(element('strong', '', value), element('span', '', label))
    stats.append(item)
  }
  section.append(stats)
  const seatsIntro = element('p', 'n-section__heading', content.seatsNote.replace(/\$?\{people\}/, String(overview.plannedPeople)))
  section.append(seatsIntro)

  const tableMap = element('div', 'n-table-map')
  tableMap.setAttribute('aria-label', content.tableMapLabel)
  for (const table of overview.tables) {
    const item = element('div', 'n-table')
    item.dataset.purpose = table.purpose
    item.setAttribute('role', 'group')
    const label = element('strong', 'n-table__label', table.label)
    const seats = element('span', 'n-table__seats', `${table.occupied} ${content.seatWord} · ${table.capacity} ${content.capacityWord}`)
    const meter = element('progress', 'n-meter')
    meter.max = Math.max(1, table.capacity)
    meter.value = Math.min(table.capacity, table.occupied)
    meter.setAttribute('aria-label', `${table.label}: ${table.occupied} ${content.seatWord} de ${table.capacity}`)
    item.append(label, seats, meter)
    tableMap.append(item)
  }
  section.append(tableMap)
  parent.append(section)
}

function renderSong(parent, content) {
  const section = element('section', 'n-section')
  section.id = 'cancion'
  const card = element('div', 'n-song')
  card.append(element('p', 'n-kicker', content.songEyebrow), element('h2', '', 'Nuestra canción'))
  card.append(element('p', 'n-song__phrase', content.songPhrase))
  card.append(element('p', 'n-song__title', 'Arrópame · José Madero'))
  const player = element('div', 'n-song__player')
  const iframe = element('iframe')
  iframe.src = 'https://open.spotify.com/embed/track/2tw0PxSHWMSI5Syb5AnIPW?utm_source=generator&theme=0'
  iframe.title = 'Reproductor oficial de Spotify: Arrópame, de José Madero'
  iframe.loading = 'lazy'
  iframe.referrerPolicy = 'no-referrer'
  iframe.allow = 'clipboard-write; encrypted-media; fullscreen; picture-in-picture'
  player.append(iframe)
  const fallback = element('a', 'n-song__fallback', content.spotifyFallback)
  fallback.href = 'https://open.spotify.com/track/2tw0PxSHWMSI5Syb5AnIPW'
  fallback.target = '_blank'
  fallback.rel = 'noopener noreferrer'
  card.append(player, fallback)
  section.append(card)
  parent.append(section)
}

function enableReveals(root) {
  const items = [...root.querySelectorAll('.reveal')]
  if (!items.length) return
  if (matchMedia('(prefers-reduced-motion: reduce)').matches || !('IntersectionObserver' in window)) {
    items.forEach((item) => item.classList.add('is-visible'))
    return
  }
  const observer = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue
      entry.target.classList.add('is-visible')
      observer.unobserve(entry.target)
    }
  }, { threshold: 0.12 })
  items.forEach((item) => observer.observe(item))
}

function renderExperience(data) {
  const content = data.content
  experience.replaceChildren()
  experience.__content = content

  const skip = element('a', 'skip-link', content.skipLabel)
  skip.href = '#contenido-protegido'
  skip.id = 'n-skip'
  const header = element('header', 'n-topline')
  const brand = element('a', 'n-brand', 'JZ')
  brand.href = '#inicio-protegido'
  const nav = element('nav', 'n-nav')
  nav.setAttribute('aria-label', content.navigationLabel)
  for (const [target, label] of [['recorrido', content.navStory], ['fecha', content.navDate], ['organizacion', content.navEvent], ['cancion', content.navSong]]) {
    const link = element('a', '', label)
    link.href = `#${target}`
    nav.append(link)
  }
  const logout = element('button', 'n-logout', content.logoutLabel)
  logout.type = 'button'
  logout.addEventListener('click', () => {
    accessToken = null
    hasOpened = false
    if (weddingClockTimer !== null) clearInterval(weddingClockTimer)
    weddingClockTimer = null
    experience.hidden = true
    experience.replaceChildren()
    experience.setAttribute('aria-busy', 'true')
    access.hidden = false
    showAccess()
  })
  header.append(brand, nav, logout)
  experience.append(skip, header)

  const hero = element('section', 'n-hero')
  hero.id = 'inicio-protegido'
  hero.setAttribute('aria-labelledby', 'n-title')
  const copy = element('div', 'n-hero__copy')
  copy.append(element('p', 'n-kicker', content.eyebrow))
  const title = element('h1')
  title.id = 'n-title'
  const bride = data.principals.find((person) => person.role === 'bride')?.name ?? ''
  const groom = data.principals.find((person) => person.role === 'groom')?.name ?? ''
  title.append(document.createTextNode(bride), element('em', '', ' & '), document.createTextNode(groom))
  copy.append(title, element('p', 'n-hero__lead', content.lead))
  const heroPhoto = addPhoto('n-hero__photo', 'couple', content.heroAlt)
  if (heroPhoto) hero.append(copy, heroPhoto)
  else hero.append(copy)
  experience.append(hero)

  const intro = element('section', 'n-section n-section__heading')
  intro.id = 'contenido-protegido'
  intro.append(element('p', 'n-kicker', content.introEyebrow), element('h2', '', content.introTitle), element('p', '', content.introCopy))
  experience.append(intro)
  renderPortraits(experience, data.principals)
  renderWeddingClock(experience, content, data.serverNow)
  renderTimeline(experience, content.timeline)
  renderChapters(experience, content.chapters)
  renderOverview(experience, data.overview, content)
  renderSong(experience, content)

  const closing = element('section', 'n-closing')
  const closingPhoto = addPhoto('n-chapter__photo', 'closing', content.closingAlt)
  if (closingPhoto) closing.append(closingPhoto)
  closing.append(element('p', 'n-kicker', content.closingEyebrow))
  closing.append(element('blockquote', 'n-closing__quote', content.closingQuote))
  closing.append(element('p', 'n-closing__names', `${bride} & ${groom}`))
  experience.append(closing)
  experience.append(element('footer', 'n-footer', content.footer))

  experience.hidden = false
  experience.setAttribute('aria-busy', 'false')
  access.hidden = true
  app.setAttribute('aria-busy', 'false')
  enableReveals(experience)
  title.focus()
}

async function refreshClock() {
  try {
    const clock = await getClock()
    const serverNow = Number(clock.serverNow)
    if (releasePhase(serverNow) === 'open' || clock.state === 'open') {
      showAccess()
      return
    }
    formatClock(serverNow)
    gateDescription.textContent = 'Esta experiencia aún no está disponible.'
    setStatus('La disponibilidad se comprueba de forma segura.')
  } catch {
    setStatus('No se pudo comprobar la hora. El acceso permanece cerrado.')
  }
}

function tick() {
  if (gate.hidden || accessToken) return
  if (performance.now() - lastClockCheck >= 30_000) {
    refreshClock()
    return
  }
  const serverNow = estimatedServerTime()
  formatClock(serverNow)
  if (releasePhase(serverNow) === 'open') refreshClock()
}

app.setAttribute('aria-busy', 'true')
refreshClock()
setInterval(tick, 1000)
