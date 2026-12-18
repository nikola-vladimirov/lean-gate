/* eslint-disable security/detect-object-injection -- security-ok: a key is made by cacheKey (JSON text that starts with a bracket), never a name that reaches the prototype; host-parts.ts reads the saved file back through Object.fromEntries */
export interface CacheData {
  entries: Record<string, { answer: string; at: number }>
}

export const emptyCache = (): CacheData => ({ entries: {} })

// JSON of the parts, so a question that looks like a path cannot collide with that path plus the mtime. The agent is a part: another
// agent's answer is never shown as this one's.
export const cacheKey = (question: string, notePath: string, noteMtime: number, agentId: string): string =>
  JSON.stringify([question.trim(), notePath, noteMtime, agentId])

const DAY_MS = 24 * 60 * 60 * 1000
const MAX_ENTRIES = 200
// What the cache may take in data.json, in bytes of its JSON, all entries together.
export const MAX_CACHE_BYTES = 1_000_000

const bytes = (s: string): number => new TextEncoder().encode(s).length

// The oldest entries go until there are at most MAX_ENTRIES and their JSON fits in MAX_CACHE_BYTES. Ties keep insertion order.
export function fitCache(d: CacheData): void {
  const rows = Object.entries(d.entries).map(([k, v]) => ({ k, at: v.at, size: bytes(JSON.stringify(k)) + bytes(JSON.stringify(v)) + 2 }))
  let total = rows.reduce((sum, r) => sum + r.size, 2)
  let count = rows.length
  if (count <= MAX_ENTRIES && total <= MAX_CACHE_BYTES) return
  rows.sort((a, b) => a.at - b.at)
  for (const r of rows) {
    if (count <= MAX_ENTRIES && total <= MAX_CACHE_BYTES) break
    delete d.entries[r.k]
    total -= r.size
    count--
  }
}

// A hit counts only while it is under a day old: exactly 24 h is expired.
export function getAnswer(d: CacheData, key: string, now: number): string | undefined {
  const e = d.entries[key]
  if (e === undefined) return undefined
  if (now - e.at >= DAY_MS) return undefined
  return e.answer
}

// When the cache is full (fitCache), the oldest answers go.
export function putAnswer(d: CacheData, key: string, answer: string, now: number): void {
  d.entries[key] = { answer, at: now }
  fitCache(d)
}
