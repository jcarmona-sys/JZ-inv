import assert from 'node:assert/strict'
import { RELEASE_AT, releasePhase, remainingParts } from '../n/gate.mjs'

assert.equal(RELEASE_AT, Date.parse('2026-12-12T19:00:00.000Z'))
assert.equal(releasePhase(Number.NaN), 'locked')
assert.equal(releasePhase(RELEASE_AT - 1), 'locked')
assert.equal(releasePhase(RELEASE_AT), 'open')
assert.equal(releasePhase(RELEASE_AT + 1), 'open')
assert.deepEqual(remainingParts(RELEASE_AT - 86_401_000), { days: 1, hours: 0, minutes: 0, seconds: 1 })
assert.deepEqual(remainingParts(RELEASE_AT), { days: 0, hours: 0, minutes: 0, seconds: 0 })
assert.deepEqual(remainingParts(RELEASE_AT + 1), { days: 0, hours: 0, minutes: 0, seconds: 0 })

console.log('PASS: release boundary, exact instant, and countdown arithmetic')
