export function initializeMusic() {
  const audio = document.getElementById('wedding-audio')
  const controls = document.getElementById('music-controls')
  const source = audio?.dataset.authorizedSource?.trim()
  if (!audio || !controls || !source) return

  audio.src = new URL(source, document.baseURI).href
  audio.volume = 0.35
  const play = document.getElementById('music-toggle')
  const mute = document.getElementById('music-mute')
  const status = document.getElementById('music-status')
  controls.hidden = false

  try { audio.muted = sessionStorage.getItem('jz-music-muted') === 'true' } catch { /* Private browsing can disable storage. */ }
  const update = () => {
    play.textContent = audio.paused ? 'Reproducir' : 'Pausar'
    play.setAttribute('aria-label', audio.paused ? 'Reproducir música' : 'Pausar música')
    mute.textContent = audio.muted ? 'Activar sonido' : 'Silenciar'
    mute.setAttribute('aria-label', audio.muted ? 'Activar sonido' : 'Silenciar música')
  }
  const start = async () => {
    try { await audio.play(); status.textContent = 'Reproducción iniciada.' }
    catch { status.textContent = 'El navegador no pudo iniciar la reproducción. Usa el botón para volver a intentarlo.' }
    update()
  }

  document.getElementById('open-invitation')?.addEventListener('click', start, { once: true })
  play.addEventListener('click', () => { if (audio.paused) start(); else audio.pause() })
  mute.addEventListener('click', () => {
    audio.muted = !audio.muted
    try { sessionStorage.setItem('jz-music-muted', String(audio.muted)) } catch { /* Optional preference only. */ }
    update()
  })
  audio.addEventListener('play', update)
  audio.addEventListener('pause', update)
  audio.addEventListener('error', () => { status.textContent = 'No se pudo cargar el audio autorizado.' })
  update()
}
