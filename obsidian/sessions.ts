// What the chat list is made of, and how it is written out. Pure (no disk, no Obsidian), so the tests run it; the reader of the
// Claude app's records is in app-records.ts.
import type { ChatInfo, ChatState, SessionRow } from './chat-types'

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
      own: o !== undefined,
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

// ---- The chat list: the chats open in the pane and the saved sessions as one list, grouped by project

export interface ListEntry {
  id: string // the session id, or the conversation's key before it has one
  key?: string // the open conversation, when the chat is open in the pane
  row?: SessionRow // the saved or listed session, when there is one
  title: string
  agent: string
  cwd: string
  lastActivity: number
  state?: ChatState // open chats only
  sides: ListEntry[] // the open chats this one started
}
export interface ListGroup {
  cwd: string
  entries: ListEntry[]
}

// A saved title (the one given or renamed) is better than the conversation's own, which does not hear of a rename.
export const chatTitle = (saved: string | undefined, own: string): string => saved || own || 'New chat'

// A title starts with when the chat began. The title bar and the list show the words first; the list says the age anyway.
export const shortTitle = (title: string): string => title.replace(/^(\d\d:\d\d \d\d-\d\d-\d{4}|\d{4}-\d\d-\d\d \d\d:\d\d) +(?=\S)/, '')

export const needsOwner = (open: readonly ChatInfo[]): number => open.filter(i => i.state === 'needs-you').length

const latest = (e: ListEntry): number => e.sides.reduce((at, s) => Math.max(at, latest(s)), e.lastActivity)
const newestFirst = (entries: ListEntry[]): ListEntry[] => {
  for (const e of entries) newestFirst(e.sides)
  return entries.sort((a, b) => latest(b) - latest(a))
}

// Open chats come with their state; a chat another open chat started sits under it. A search keeps a parent whose side session matches.
export function chatGroups(
  rows: readonly SessionRow[],
  open: readonly ChatInfo[],
  o: { query: string; archived: boolean; names: ReadonlyMap<string, string> },
): ListGroup[] {
  const byId = new Map(rows.map(r => [r.id, r]))
  const opened = new Set<string>()
  const byKey = new Map<string, ListEntry>()
  const made = open.map(i => {
    const row = i.sessionId === undefined ? undefined : byId.get(i.sessionId)
    if (row !== undefined) opened.add(row.id)
    const lastActivity = Math.max(i.lastActivity, row?.lastActivity ?? 0)
    const entry: ListEntry = { id: i.sessionId ?? i.key, key: i.key, row, title: chatTitle(row?.title, i.title), agent: i.agentId, cwd: i.cwd || (row?.cwd ?? ''), lastActivity, state: i.state, sides: [] }
    byKey.set(i.key, entry)
    return { entry, parent: i.parent }
  })
  const top: ListEntry[] = []
  for (const { entry, parent } of made) {
    const above = parent === undefined ? undefined : byKey.get(parent)
    if (above === undefined || above === entry) top.push(entry)
    else above.sides.push(entry)
  }
  for (const row of rows) {
    if (opened.has(row.id) || (row.archived && !o.archived)) continue
    top.push({ id: row.id, row, title: row.title || 'Untitled chat', agent: row.agent, cwd: row.cwd, lastActivity: row.lastActivity, sides: [] })
  }
  const query = o.query.trim().toLowerCase()
  const hit = (e: ListEntry): boolean => [e.title, folderName(e.cwd), o.names.get(e.agent) ?? e.agent].some(s => s.toLowerCase().includes(query))
  const narrow = (entries: ListEntry[]): ListEntry[] =>
    query === ''
      ? entries
      : entries.flatMap(e => {
          if (hit(e)) return [e]
          const sides = narrow(e.sides)
          return sides.length > 0 ? [{ ...e, sides }] : []
        })
  const groups = new Map<string, ListEntry[]>()
  for (const e of newestFirst(narrow(top))) {
    const group = groups.get(e.cwd)
    if (group === undefined) groups.set(e.cwd, [e])
    else group.push(e)
  }
  // The entries are newest first already, so the groups are in the order of their newest chat.
  return Array.from(groups, ([cwd, entries]) => ({ cwd, entries }))
}

// ---- Words for the list (chat-list.ts draws them)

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
