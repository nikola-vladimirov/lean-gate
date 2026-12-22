// What the Home tab works out: the requests from their files, the command line a request would run and ages. Pure: no obsidian
// and no node, so `claude plugin test .` runs it.
import { clip, oneLine } from './lean'
import { parseRequest, type Request } from '../core/request'

// `seen` is the hash of the file's text as it was read: approving names it, so a changed request is refused.
export type RequestItem = Request & { seen: string }

// Both reach a command line: an id never starts with a dash, and the hash is 64 hex characters.
const ID = /^[A-Za-z0-9][A-Za-z0-9-]{0,120}$/
const HASH = /^[0-9a-f]{64}$/
const MAX_REQUESTS = 200

// The requests of a vault from their files, as `lean-gate request list --all` reads them: Home shows them without starting a
// process. A file that is no request, or is not named for its id, is left out. Newest first.
export function requestItems(files: readonly { name: string; text: string; seen: string }[]): RequestItem[] {
  return files
    .flatMap(({ name, text, seen }) => {
      const r = parseRequest(text)
      if (r === undefined || name !== `${r.id}.md`) return []
      return [{ ...r, title: clip(r.title, 300) || r.id, why: clip(r.why, 4000), from: clip(r.from, 500), answer: clip(r.answer, 6000), seen }]
    })
    .sort((a, b) => b.asked.localeCompare(a.asked) || b.id.localeCompare(a.id))
    .slice(0, MAX_REQUESTS)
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
