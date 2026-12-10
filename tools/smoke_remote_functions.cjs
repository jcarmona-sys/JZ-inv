const { readFileSync } = require('node:fs')

const source = readFileSync('js/supabase-config.js', 'utf8')
const url = source.match(/SUPABASE_URL = '([^']+)'/)[1]
const key = source.match(/SUPABASE_PUBLISHABLE_KEY = '([^']+)'/)[1]
const origin = 'https://jcarmona-sys.github.io'

async function post(name, body) {
  const response = await fetch(`${url}/functions/v1/${name}`, {
    method: 'POST',
    headers: { apikey: key, 'Content-Type': 'application/json', Origin: origin },
    body: JSON.stringify(body),
  })
  const result = await response.json().catch(() => ({}))
  const allowOrigin = response.headers.get('access-control-allow-origin')
  process.stdout.write(`${name}: ${response.status}; CORS=${allowOrigin}; body=${JSON.stringify(result)}\n`)
  return { status: response.status, allowOrigin, result }
}

const checks = [
  post('invite-lookup', { token: 'A'.repeat(43) }),
  post('check-in', { token: 'A'.repeat(43) }),
  post('manage-invitations', { action: 'list_guests' }),
]
const includeRsvp = process.argv.includes('--rsvp')
if (includeRsvp) checks.push(post('rsvp-response', { token: 'invalid', status: 'confirmed' }))

Promise.all(checks).then(([lookup, checkin, admin, rsvp]) => {
  if (lookup.status !== 404 || lookup.allowOrigin !== origin || checkin.status !== 401 || admin.status !== 401
    || (includeRsvp && (rsvp.status !== 400 || rsvp.allowOrigin !== origin))) {
    process.exitCode = 1
  }
}).catch((error) => {
  process.stderr.write(`${error.message}\n`)
  process.exitCode = 1
})
