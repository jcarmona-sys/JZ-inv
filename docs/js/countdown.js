export function initializeCountdown(startsAt) {
  const target = Date.parse(startsAt)
  const clock = document.getElementById('countdown-clock')
  const message = document.getElementById('countdown-message')
  if (!Number.isFinite(target) || !clock || !message) return

  let expired = false
  const tick = () => {
    const remaining = Math.max(0, target - Date.now())
    if (remaining === 0) {
      if (!expired) {
        expired = true
        clock.hidden = true
        message.textContent = 'Hoy comienza nuestra nueva historia.'
      }
      return
    }

    const seconds = Math.floor(remaining / 1000)
    const values = {
      days: Math.floor(seconds / 86400),
      hours: Math.floor((seconds % 86400) / 3600),
      minutes: Math.floor((seconds % 3600) / 60),
      seconds: seconds % 60,
    }
    for (const [id, value] of Object.entries(values)) {
      const node = document.getElementById(id)
      if (node) node.textContent = String(value).padStart(2, '0')
    }
  }

  tick()
  window.setInterval(tick, 1000)
}
