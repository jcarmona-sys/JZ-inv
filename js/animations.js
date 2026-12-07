export function initializeCard() {
  const card = document.getElementById('invitation-card')
  const button = document.getElementById('flip-card')
  const status = document.getElementById('card-face-status')
  const front = document.querySelector('.invitation-card__face--front')
  const back = document.querySelector('.invitation-card__face--back')
  if (!card || !button || !status || !front || !back) return

  const showReverse = (reverse) => {
    card.classList.toggle('is-flipped', reverse)
    button.setAttribute('aria-pressed', String(reverse))
    button.innerHTML = reverse ? 'Ver frente <span aria-hidden="true">↻</span>' : 'Ver reverso <span aria-hidden="true">↻</span>'
    status.textContent = reverse ? 'Reverso' : 'Frente'
    front.setAttribute('aria-hidden', String(reverse))
    back.setAttribute('aria-hidden', String(!reverse))
  }

  button.addEventListener('click', () => showReverse(!card.classList.contains('is-flipped')))
}

export function initializeAnimations() {
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  const hero = document.querySelector('.hero')
  const glow = document.querySelector('.hero__glow')
  if (!reduceMotion && hero && glow && window.matchMedia('(pointer: fine)').matches) {
    let queued = false
    let point = { x: 0, y: 0 }
    hero.addEventListener('pointermove', (event) => {
      point = {
        x: ((event.clientX - window.innerWidth / 2) / window.innerWidth) * 5,
        y: ((event.clientY - window.innerHeight / 2) / window.innerHeight) * 5,
      }
      if (queued) return
      queued = true
      window.requestAnimationFrame(() => {
        glow.style.setProperty('--depth-x', `${point.x.toFixed(1)}px`)
        glow.style.setProperty('--depth-y', `${point.y.toFixed(1)}px`)
        queued = false
      })
    }, { passive: true })
    hero.addEventListener('pointerleave', () => {
      glow.style.setProperty('--depth-x', '0px')
      glow.style.setProperty('--depth-y', '0px')
    }, { passive: true })
  }

  const targets = document.querySelectorAll('.reveal')
  if (!targets.length || reduceMotion || !('IntersectionObserver' in window)) {
    targets.forEach((target) => target.classList.add('is-visible'))
    return
  }

  const observer = new IntersectionObserver((entries, currentObserver) => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue
      entry.target.classList.add('is-visible')
      currentObserver.unobserve(entry.target)
    }
  }, { threshold: 0.12, rootMargin: '0px 0px -5% 0px' })

  targets.forEach((target) => {
    target.classList.add('reveal-ready')
    observer.observe(target)
  })
}
