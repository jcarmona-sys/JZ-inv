// Production RSVP round-trip using one uniquely marked synthetic invitation.
// Run only when explicitly authorized; cleanup is scoped to this test's UUID+marker.
const { randomBytes, randomUUID, createHash } = require('node:crypto')
const { execFileSync } = require('node:child_process')
const { readFileSync, writeFileSync, rmSync, mkdtempSync } = require('node:fs')
const { tmpdir } = require('node:os')
const path = require('node:path')

const config = readFileSync(path.join(__dirname, '..', 'js', 'supabase-config.js'), 'utf8')
const supabaseUrl = config.match(/SUPABASE_URL = '([^']+)'/)?.[1]
const publishableKey = config.match(/SUPABASE_PUBLISHABLE_KEY = '([^']+)'/)?.[1]
if (!supabaseUrl || !publishableKey) throw new Error('Public Supabase configuration is unavailable')

const projectRoot = path.resolve(__dirname, '..')
const temporaryDir = mkdtempSync(path.join(tmpdir(), 'jz-inv-rsvp-e2e-'))
const sqlPath = path.join(temporaryDir, 'test.sql')
const guestId = randomUUID()
const marker = `SYNTHETIC-RSVP-E2E-${randomUUID()}`
const folio = `TEST-${randomUUID().slice(0, 8)}`
const token = randomBytes(32).toString('base64url')
const tokenHash = createHash('sha256').update(token).digest('hex')
const sqlText = (value) => `'${String(value).replaceAll("'", "''")}'`
let inserted = false

function query(sql) {
  writeFileSync(sqlPath, sql, { encoding: 'utf8', mode: 0o600 })
  const command = `npx --yes supabase db query --remote --yes --file ${sqlPath}`
  execFileSync('cmd.exe', ['/d', '/s', '/c', command], {
    cwd: projectRoot, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true,
  })
}

async function post(functionName, body) {
  return fetch(`${supabaseUrl.replace(/\/+$/, '')}/functions/v1/${functionName}`, {
    method: 'POST',
    headers: { apikey: publishableKey, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    cache: 'no-store',
  })
}

async function lookup(expectedStatus) {
  const response = await post('invite-lookup', { token })
  const data = await response.json()
  if (!response.ok || data.rsvpStatus !== expectedStatus || data.folio !== folio || data.name !== 'Synthetic RSVP Test') {
    throw new Error(`Invitation lookup did not return expected RSVP state (${expectedStatus})`)
  }
  return data
}

async function save(status) {
  const response = await post('rsvp-response', { token, status })
  const data = await response.json()
  if (!response.ok || data.status !== status || !data.respondedAt) {
    throw new Error(`RSVP response was not saved (${status})`)
  }
}

async function main() {
  try {
    inserted = true
    query(`insert into public.guests (id, folio, first_name, last_name, party_size, notes, token_hash, token_ciphertext)
      values (${sqlText(guestId)}::uuid, ${sqlText(folio)}, 'Synthetic RSVP Test', null, 1,
        ${sqlText(marker)}, ${sqlText(tokenHash)}, 'synthetic-e2e-no-recovery');`)
    await lookup('pending')
    await save('confirmed')
    const first = await lookup('confirmed')
    await save('declined')
    const second = await lookup('declined')
    if (first.respondedAt === second.respondedAt) throw new Error('Changing RSVP did not update its timestamp')
    process.stdout.write('PASS: synthetic token lookup, confirm, persisted state, change response, persisted update\n')
  } finally {
    if (inserted) {
      query(`delete from public.guests where id = ${sqlText(guestId)}::uuid and notes = ${sqlText(marker)};
        do $$ begin
          if exists (select 1 from public.guests where id = ${sqlText(guestId)}::uuid and notes = ${sqlText(marker)})
            or exists (select 1 from public.rsvp_rate_limits where guest_id = ${sqlText(guestId)}::uuid)
            or exists (select 1 from public.attendance where guest_id = ${sqlText(guestId)}::uuid) then
            raise exception 'Synthetic RSVP cleanup verification failed';
          end if;
        end $$;`)
      process.stdout.write('PASS: only the uniquely tagged synthetic RSVP record was removed\n')
    }
    rmSync(temporaryDir, { recursive: true, force: true })
  }
}

main().catch((error) => {
  let detail = String(error.stderr || error.message || 'unknown error')
  for (const value of [token, tokenHash, guestId, folio, marker]) detail = detail.replaceAll(value, '[redacted synthetic value]')
  process.stderr.write(`RSVP end-to-end test failed: ${detail.slice(-600).trim()}\n`)
  process.exitCode = 1
})
