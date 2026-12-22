// What the Home tab works out: the request list the command prints, the command line a request would run and ages. Pure: no
// obsidian and no node, so `claude plugin test .` runs it.
import { clip, oneLine } from './lean'

export type RequestStatus = 'waiting' | 'running' | 'approved' | 'declined' | 'failed'
const STATUSES: readonly string[] = ['waiting', 'running', 'approved', 'declined', 'failed']

export interface RequestItem {
  id: string
  status: RequestStatus
  title: string
  why: string
  run: string[] // empty: approving only says yes
  from: string
  asked: string
  answered: string
  exit: number | undefined
  answer: string
  seen: string // the hash of the file's text as listed: approving names it, so a changed request is refused
}

// Both reach a command line: an id never starts with a dash, and the hash is 64 hex characters.
const ID = /^[A-Za-z0-9][A-Za-z0-9-]{0,120}$/
const HASH = /^[0-9a-f]{64}$/
const MAX_REQUESTS = 200
const str = (v: unknown, max: number): string => (typeof v === 'string' ? clip(v, max) : '')

// The JSON of `lean-gate request list --json`; undefined when the text is not that list. An entry that does not fit is left out.
export function parseRequests(text: string): RequestItem[] | undefined {
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    return undefined
  }
  if (!Array.isArray(raw)) return undefined
  const out: RequestItem[] = []
  for (const e of raw.slice(0, MAX_REQUESTS)) {
    if (typeof e !== 'object' || e === null) continue
    const r = e as Record<string, unknown>
    const { id, status, seen, run, exit } = r
    if (typeof id !== 'string' || !ID.test(id) || typeof status !== 'string' || !STATUSES.includes(status) || typeof seen !== 'string' || !HASH.test(seen)) continue
    out.push({
      id,
      status: status as RequestStatus,
      title: str(r.title, 300) || id,
      why: str(r.why, 4000),
      run: Array.isArray(run) ? run.filter((a): a is string => typeof a === 'string').slice(0, 40) : [],
      from: str(r.from, 500),
      asked: str(r.asked, 40),
      answered: str(r.answered, 40),
      exit: typeof exit === 'number' ? exit : undefined,
      answer: str(r.answer, 6000),
      seen,
    })
  }
  return out
}

// What a run list reads like in a terminal. Only for the screen: the command itself is run as a list, never as a line.
export const commandLine = (run: readonly string[]): string =>
  run.map(a => (/^[A-Za-z0-9_@%+=:,./\\~^-]+$/.test(a) ? a : `"${a.replace(/"/g, '\\"')}"`)).join(' ')

export function ago(iso: string, now: number): string {
  const t = Date.parse(iso)
  if (Number.isNaN(t)) return ''
  const s = Math.max(0, now - t) / 1000
  if (s < 60) return 'just now'
  if (s < 3600) return `${Math.floor(s / 60)} min ago`
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`
  const days = Math.floor(s / 86400)
  return `${days} ${days === 1 ? 'day' : 'days'} ago`
}

export function approveArgs(r: Pick<RequestItem, 'id' | 'seen'>): string[] {
  if (!ID.test(r.id) || !HASH.test(r.seen)) throw new Error('This request cannot be approved from here.')
  return ['request', 'approve', r.id, '--seen', r.seen]
}

export function declineArgs(id: string, why: string): string[] {
  if (!ID.test(id)) throw new Error('This request cannot be declined from here.')
  const words = oneLine(why)
  return ['request', 'decline', id, ...(words === '' ? [] : ['--why', words])]
}

export const LIST_REQUESTS = ['request', 'list', '--all', '--json']
