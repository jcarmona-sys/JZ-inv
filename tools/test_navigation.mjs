import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const [html, app, invitations, adminHtml, admin] = await Promise.all([
  readFile(new URL('../index.html', import.meta.url), 'utf8'),
  readFile(new URL('../js/app.js', import.meta.url), 'utf8'),
  readFile(new URL('../js/invitations.js', import.meta.url), 'utf8'),
  readFile(new URL('../admin.html', import.meta.url), 'utf8'),
  readFile(new URL('../js/admin.js', import.meta.url), 'utf8'),
])

function auditDocument(source, label) {
  const ids = [...source.matchAll(/\bid="([^"]+)"/g)].map((match) => match[1])
  assert.equal(new Set(ids).size, ids.length, `${label} has duplicate IDs`)
  const targets = [...source.matchAll(/\bhref="#([^"]+)"/g)].map((match) => match[1])
  for (const target of targets) assert.ok(ids.includes(target), `${label} has a broken #${target} link`)
  return { ids, targets }
}

const publicDoc = auditDocument(html, 'invitation')
const adminDoc = auditDocument(adminHtml, 'admin')
assert.doesNotMatch(html, /<base\b/i, 'invitation links must resolve from the personalized URL')
assert.doesNotMatch(adminHtml, /<base\b/i, 'admin links must resolve from the panel URL')
const navTargets = [...html.matchAll(/<nav aria-label="Navegación principal">([\s\S]*?)<\/nav>/g)]
  .flatMap((match) => [...match[1].matchAll(/href="#([^"]+)"/g)].map((link) => link[1]))
assert.deepEqual(navTargets, ['historia', 'celebracion', 'pase'])
for (const id of navTargets) assert.ok(publicDoc.ids.includes(id), `nav target #${id} must exist`)

assert.match(app, /initializeSectionNavigation\(\)/)
assert.match(app, /new URL\(window\.location\.href\)/, 'floating shortcut must preserve the full custom URL')
assert.match(app, /destination\.hash = 'nuestra-cancion'/)
assert.doesNotMatch(app, /location\.reload\(|location\.assign\(/, 'internal navigation must not reload the page')
assert.match(invitations, /new URLSearchParams\(window\.location\.search\)\.get\('i'\)/)
assert.match(invitations, /guest\.rsvpStatus = saved\.status[\s\S]*?paintRsvp\(guest, false/)
assert.match(html, /name="referrer" content="no-referrer"/)
assert.match(html, /referrerpolicy="no-referrer"/)

const adminViews = [...adminHtml.matchAll(/data-view="([^"]+)"/g)].map((match) => match[1])
for (const view of adminViews) assert.ok(adminHtml.includes(`id="view-${view}"`), `admin view ${view} must exist`)
assert.match(admin, /history\.pushState\(\{ adminView: next \}/, 'admin view changes must be navigable with Back and Forward')
assert.match(admin, /addEventListener\('popstate'/)

const base = new URL('https://jcarmona-sys.github.io/JZ-inv/?i=SYNTHETIC_TOKEN_1234567890')
for (const target of [...publicDoc.targets, 'nuestra-cancion']) {
  const internal = new URL(base)
  internal.hash = target
  assert.equal(internal.searchParams.get('i'), 'SYNTHETIC_TOKEN_1234567890', `token lost at #${target}`)
  assert.equal(internal.pathname, '/JZ-inv/')
}

const externalLinks = [...html.matchAll(/<a\b[^>]*href="https?:[^>]+>/g)].map((match) => match[0])
for (const link of externalLinks.filter((item) => /target="_blank"/.test(item))) {
  assert.match(link, /rel="[^"]*noopener[^"]*"/, 'new-tab links must isolate the originating page')
}

console.log('PASS: all static anchor targets exist and IDs are unique')
console.log('PASS: token-bearing internal destinations preserve the query without page reloads')
console.log('PASS: RSVP state remains on the guest view after an update')
console.log('PASS: admin view history responds to Back and Forward')
