/* eslint-disable security/detect-object-injection -- security-ok: a key is made by cacheKey (JSON text that starts with a bracket), never a name that reaches the prototype; host-parts.ts reads the saved file back through Object.fromEntries */
export interface CacheData {
  entries: Record<string, { answer: string; at: number }>
}

export const emptyCache = (): CacheData => ({ entries: {} })

// JSON of the three parts, so a question that looks like a path cannot collide with that path plus the mtime.
export const cacheKey = (question: string, notePath: string, noteMtime: number): string =>
  JSON.stringify([question.trim(), notePath, noteMtime])

const DAY_MS = 24 * 60 * 60 * 1000
const MAX_ENTRIES = 200

// A hit counts only while it is under a day old: exactly 24 h is expired.
export function getAnswer(d: CacheData, key: string, now: number): string | undefined {
  const e = d.entries[key]
  if (e === undefined) return undefined
  if (now - e.at >= DAY_MS) return undefined
  return e.answer
}

// At most 200 entries: when full, the oldest goes. Ties keep insertion order.
export function putAnswer(d: CacheData, key: string, answer: string, now: number): void {
  d.entries[key] = { answer, at: now }
  const pairs = Object.entries(d.entries).map(([k, v]) => [k, v.at] as const)
  if (pairs.length <= MAX_ENTRIES) return
  pairs.sort((a, b) => a[1] - b[1])
  for (const [k] of pairs.slice(0, pairs.length - MAX_ENTRIES)) delete d.entries[k]
}
