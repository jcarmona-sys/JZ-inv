const fs = require('node:fs')
const path = require('node:path')

const config = fs.readFileSync(path.join(__dirname, '..', 'js', 'supabase-config.js'), 'utf8')
const url = config.match(/SUPABASE_URL\s*=\s*'([^']+)'/)?.[1]
const key = config.match(/SUPABASE_PUBLISHABLE_KEY\s*=\s*'([^']+)'/)?.[1]
const expectedRelease = Date.parse('2026-12-12T19:00:00.000Z')

if (!url || !key) throw new Error('Public endpoint configuration is incomplete')
const endpoint = `${url}/functions/v1/project-n`

async function main() {
  const clockResponse = await fetch(endpoint, {
    headers: { apikey: key, Origin: 'https://jcarmona-sys.github.io' },
    cache: 'no-store',
  })
  const clock = await clockResponse.json()
  if (!clockResponse.ok || !Number.isFinite(Number(clock.serverNow)) || clock.opensAt !== expectedRelease) {
    throw new Error('The server clock endpoint did not return the expected release metadata')
  }
  if ('content' in clock || 'principals' in clock || 'overview' in clock) {
    throw new Error('The public clock response contained protected fields')
  }

  const unlocked = Number(clock.serverNow) >= expectedRelease
  const noSessionResponse = await fetch(endpoint, {
    method: 'POST',
    headers: {
      apikey: key,
      Origin: 'https://jcarmona-sys.github.io',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ action: 'snapshot' }),
    cache: 'no-store',
  })
  const noSession = await noSessionResponse.json()
  if (unlocked) {
    if (noSessionResponse.status !== 401) throw new Error('Post-release requests must require an authenticated session')
  } else if (noSessionResponse.status !== 423 || noSession.state !== 'locked') {
    throw new Error('The experience did not remain locked before the server release time')
  }
  if ('content' in noSession || 'principals' in noSession || 'overview' in noSession) {
    throw new Error('An unauthenticated response contained protected fields')
  }

  for (const table of ['project_n_access', 'project_n_principals', 'project_n_content']) {
    const response = await fetch(`${url}/rest/v1/${table}?select=*`, {
      headers: { apikey: key, Authorization: `Bearer ${key}` },
      cache: 'no-store',
    })
    const body = await response.text()
    if (response.ok && body !== '[]') throw new Error(`A public request exposed rows from ${table}`)
  }

  const deniedOriginResponse = await fetch(endpoint, {
    headers: { apikey: key, Origin: 'https://example.invalid' },
    cache: 'no-store',
  })
  if (deniedOriginResponse.headers.get('access-control-allow-origin')) {
    throw new Error('The endpoint enabled CORS for an unapproved origin')
  }
  console.log(`PASS: server clock available; release state ${unlocked ? 'open, auth required' : 'locked'}; no protected data returned`)
}

main().catch((error) => {
  console.error(error.message)
  process.exitCode = 1
})
