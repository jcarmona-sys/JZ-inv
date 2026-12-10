import { initializeAnimations, initializeCard } from './animations.js?v=20261209-card-dialog'
import { initializeCountdown } from './countdown.js'
import { initializeInvitations } from './invitations.js?v=20261209-qr-fix'

const byId = (id) => document.getElementById(id)
const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')

function initializeOpening() {
  const opening = byId('opening')
  const main = byId('contenido')
  const openButton = byId('open-invitation')
  const skipButton = byId('skip-opening')
  const title = byId('hero-title')
  let closeTimer

  if (!opening || !main || !openButton || !skipButton) return

  opening.hidden = false
  opening.setAttribute('aria-hidden', 'false')
  main.inert = true
  document.body.classList.add('is-intro-open')
  openButton.focus({ preventScroll: true })

  const finish = (animated) => {
    window.clearTimeout(closeTimer)
    if (!animated || prefersReducedMotion.matches) {
      opening.hidden = true
      opening.setAttribute('aria-hidden', 'true')
      main.inert = false
      document.body.classList.remove('is-intro-open')
      title?.focus({ preventScroll: true })
      return
    }
    opening.classList.add('is-opening')
    closeTimer = window.setTimeout(() => {
      opening.classList.add('is-leaving')
      window.setTimeout(() => {
        opening.hidden = true
        opening.setAttribute('aria-hidden', 'true')
        main.inert = false
        document.body.classList.remove('is-intro-open')
        title?.focus({ preventScroll: true })
      }, 420)
    }, 1000)
  }

  openButton.addEventListener('click', () => finish(true), { once: true })
  skipButton.addEventListener('click', () => finish(false), { once: true })
  opening.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') finish(false)
    if (event.key === 'Tab') {
      const controls = [openButton, skipButton]
      const first = controls[0]
      const last = controls[controls.length - 1]
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }
  })
}

function initializeSongShortcut() {
  const shortcut = document.querySelector('.song-fab')
  const section = document.getElementById('nuestra-cancion')
  if (!shortcut || !section) return
  shortcut.addEventListener('click', (event) => {
    event.preventDefault()
    const destination = new URL(window.location.href)
    destination.hash = 'nuestra-cancion'
    window.history.pushState(null, '', destination)
    section.scrollIntoView({ behavior: prefersReducedMotion.matches ? 'auto' : 'smooth', block: 'start' })
    section.focus({ preventScroll: true })
  })
}

function initializeSectionNavigation() {
  const navigation = document.querySelector('.site-header nav')
  if (!navigation) return
  const links = [...navigation.querySelectorAll('a[href^="#"]')]
  const sections = links
    .map((link) => ({ link, section: document.getElementById(link.hash.slice(1)) }))
    .filter(({ section }) => section)

  const activate = (sectionId) => {
    for (const { link, section } of sections) {
      const active = section.id === sectionId
      link.classList.toggle('is-active', active)
      if (active) link.setAttribute('aria-current', 'location')
      else link.removeAttribute('aria-current')
    }
  }

  for (const { link, section } of sections) {
    link.addEventListener('click', () => activate(section.id))
  }
  window.addEventListener('hashchange', () => activate(window.location.hash.slice(1)))

  if ('IntersectionObserver' in window) {
    const observer = new IntersectionObserver((entries) => {
      const visible = entries
        .filter((entry) => entry.isIntersecting)
        .sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0]
      if (visible) activate(visible.target.id)
    }, { rootMargin: '-18% 0px -62% 0px', threshold: [0, 0.15, 0.35, 0.6] })
    sections.forEach(({ section }) => observer.observe(section))
  } else {
    activate(window.location.hash.slice(1))
  }
}

async function loadEvent() {
  const dataUrl = new URL('data/event.json', document.baseURI)
  try {
    const response = await fetch(dataUrl, { cache: 'no-cache' })
    if (!response.ok) throw new Error(`No se pudo cargar la ficha del evento (${response.status}).`)
    const event = await response.json()
    const brideFirst = event.bride.split(/\s+/)[0]
    const groomFirst = event.groom.split(/\s+/)[0]
    byId('bride-short').textContent = brideFirst
    byId('groom-short').textContent = groomFirst
    byId('bride-first').textContent = brideFirst
    byId('groom-first').textContent = groomFirst
    byId('footer-bride').textContent = brideFirst
    byId('footer-groom').textContent = groomFirst
    document.querySelectorAll('[data-event-bride]').forEach((node) => { node.textContent = event.bride })
    document.querySelectorAll('[data-event-groom]').forEach((node) => { node.textContent = event.groom })
    document.querySelectorAll('[data-event-phrase]').forEach((node) => {
      node.textContent = `«${event.phrase.replace(/[.!?]+$/, '')}».`
    })
    document.querySelectorAll('[data-event-date]').forEach((node) => { node.textContent = event.dateLabel })
    document.querySelectorAll('[data-event-time]').forEach((node) => { node.textContent = event.timeLabel })
    document.querySelectorAll('[data-event-venue]').forEach((node) => { node.textContent = event.venue })
    document.querySelectorAll('[data-event-address]').forEach((node) => { node.textContent = event.address })
    const mapsLink = byId('maps-link')
    if (mapsLink) mapsLink.href = event.mapsUrl
    document.getElementById('guest-date')?.replaceChildren(document.createTextNode(event.dateLabel))
    document.getElementById('guest-time')?.replaceChildren(document.createTextNode(event.timeLabel))
    document.getElementById('guest-venue')?.replaceChildren(document.createTextNode(event.venue))
    document.getElementById('guest-address')?.replaceChildren(document.createTextNode(event.address))
    const calendarLink = byId('calendar-link')
    if (calendarLink) calendarLink.href = new URL('calendar/boda.ics', document.baseURI).href
    const countdownMessage = byId('countdown-message')
    if (countdownMessage) countdownMessage.textContent = `${event.dateLabel} · ${event.timeLabel}`
    return event
  } catch (error) {
    console.error(error)
    return {
      startsAt: '2026-12-28T14:00:00-06:00',
      dateLabel: 'Lunes 28 de diciembre de 2026',
    }
  }
}

initializeOpening()
initializeSongShortcut()
initializeSectionNavigation()
initializeCard()
initializeAnimations()
initializeInvitations()
loadEvent().then((event) => initializeCountdown(event.startsAt))
