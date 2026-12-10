export const RELEASE_AT = Date.parse('2026-12-12T19:00:00.000Z')

export function releasePhase(serverTimeMs) {
  return Number.isFinite(serverTimeMs) && serverTimeMs >= RELEASE_AT ? 'open' : 'locked'
}

export function remainingParts(serverTimeMs) {
  const remaining = Math.max(0, RELEASE_AT - serverTimeMs)
  const seconds = Math.floor(remaining / 1000)
  return {
    days: Math.floor(seconds / 86_400),
    hours: Math.floor((seconds % 86_400) / 3_600),
    minutes: Math.floor((seconds % 3_600) / 60),
    seconds: seconds % 60,
  }
}
