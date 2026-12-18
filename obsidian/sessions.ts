// What the session list is made of, and how it is written out. Pure (no disk, no Obsidian), so the tests run it; the reader of the
// Claude app's records is in app-records.ts.
import type { SessionRow } from './chat-types'

const RECENT_MS = 120_000

export interface AppRecord {
  cliSessionId: string
  title?: string
  cwd?: string
  model?: string
  archived: boolean
  lastActivity?: number
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

export function parseAppRecord(data: unknown): AppRecord | undefined {
  if (!isObject(data) || typeof data.cliSessionId !== 'string') return undefined
  const out: AppRecord = { cliSessionId: data.cliSessionId, archived: data.isArchived === true }
  if (typeof data.title === 'string') out.title = data.title
  if (typeof data.cwd === 'string') out.cwd = data.cwd
  if (typeof data.model === 'string') out.model = data.model
  if (typeof data.lastActivityAt === 'number' && Number.isFinite(data.lastActivityAt)) out.lastActivity = data.lastActivityAt
  return out
}

export interface OwnSession {
  id: string
  agent: string
  title: string
  cwd: string
  created: number
  lastActivity: number
  archived: boolean
}

export function mergeSessions(acp: SessionRow[], app: AppRecord[], own: OwnSession[], live: Set<string>, now: number): SessionRow[] {
  const acpById = new Map<string, SessionRow>()
  for (const row of acp) {
    const before = acpById.get(row.id)
    if (before === undefined || row.lastActivity > before.lastActivity) acpById.set(row.id, row)
  }
  const appById = new Map<string, AppRecord>()
  for (const row of app) {
    const before = appById.get(row.cliSessionId)
    if (before === undefined || (row.lastActivity ?? 0) > (before.lastActivity ?? 0)) appById.set(row.cliSessionId, row)
  }
  const ownById = new Map<string, OwnSession>()
  for (const row of own) {
    const before = ownById.get(row.id)
    if (before === undefined || row.lastActivity > before.lastActivity) ownById.set(row.id, row)
  }
  const ids = new Set<string>([...acpById.keys(), ...appById.keys(), ...ownById.keys()])
  const rows: SessionRow[] = []
  for (const id of ids) {
    const a = acpById.get(id)
    const p = appById.get(id)
    const o = ownById.get(id)
    const lastActivity = Math.max(a?.lastActivity ?? 0, p?.lastActivity ?? 0, o?.lastActivity ?? 0)
    const appRecent = p?.lastActivity !== undefined && now - p.lastActivity < RECENT_MS
    rows.push({
      id,
      agent: a?.agent ?? o?.agent ?? 'claude-code',
      title: o?.title || p?.title || a?.title || '',
      cwd: o?.cwd || p?.cwd || a?.cwd || '',
      lastActivity,
      fromApp: p !== undefined || (a?.fromApp ?? false),
      archived: (o?.archived ?? false) || (p?.archived ?? false) || (a?.archived ?? false),
      live: live.has(id) || (a?.live ?? false),
      recentInApp: appRecent,
    })
  }
  rows.sort((x, y) => y.lastActivity - x.lastActivity)
  return rows
}

const two = (n: number): string => (n < 10 ? `0${n}` : String(n))

export function sessionTitle(now: Date, firstMessage: string): string {
  const prefix = `${two(now.getHours())}:${two(now.getMinutes())} ${two(now.getDate())}-${two(now.getMonth() + 1)}-${now.getFullYear()} `
  const words = firstMessage.replace(/\s+/g, ' ').trim().split(' ').filter(Boolean)
  const topic = words.slice(0, 6).join(' ') || 'Chat'
  return `${prefix}${topic.slice(0, Math.max(0, 60 - prefix.length))}`
}

// ---- Words for the list (the sessions pane draws them)

// The last folder of a path, or "this vault" for no path.
export function folderName(cwd: string): string {
  if (cwd === '') return 'this vault'
  return cwd.split(/[\\/]/).filter(Boolean).at(-1) ?? cwd
}

// "just now", "5 min ago", the time today, "yesterday 14:02", else the date and time.
export function relativeTime(ms: number, now: number): string {
  const diff = now - ms
  if (diff < 60_000) return 'just now'
  const minutes = Math.floor(diff / 60_000)
  if (minutes < 60) return `${minutes} min ago`
  const date = new Date(ms)
  const nowDate = new Date(now)
  const time = `${two(date.getHours())}:${two(date.getMinutes())}`
  const sameDay = date.getFullYear() === nowDate.getFullYear() && date.getMonth() === nowDate.getMonth() && date.getDate() === nowDate.getDate()
  if (sameDay) return time
  const yesterday = new Date(now)
  yesterday.setDate(yesterday.getDate() - 1)
  const isYesterday = date.getFullYear() === yesterday.getFullYear() && date.getMonth() === yesterday.getMonth() && date.getDate() === yesterday.getDate()
  if (isYesterday) return `yesterday ${time}`
  return `${two(date.getDate())}-${two(date.getMonth() + 1)}-${date.getFullYear()} ${time}`
}

// "resets in 2 h 15 min", from a unix time in seconds.
export function countdown(resetsAt: number, now: number): string {
  const ms = resetsAt * 1000 - now
  if (ms <= 0) return 'resetting now'
  const minutes = Math.floor(ms / 60_000)
  if (minutes < 60) return `resets in ${minutes} min`
  const hours = Math.floor(minutes / 60)
  const rem = minutes % 60
  if (hours < 24) return rem === 0 ? `resets in ${hours} h` : `resets in ${hours} h ${rem} min`
  const days = Math.floor(hours / 24)
  const remH = hours % 24
  return remH === 0 ? `resets in ${days} d` : `resets in ${days} d ${remH} h`
}
