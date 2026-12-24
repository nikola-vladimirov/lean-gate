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
// process. A file that is no request, or is not named for its id, is left out. What is open first, then the newest first, so that
// one that waits is never cut off by the answered ones.
export function requestItems(files: readonly { name: string; text: string; seen: string }[]): RequestItem[] {
  const answered = (r: Request): boolean => r.status !== 'waiting' && r.status !== 'running'
  return files
    .flatMap(({ name, text, seen }) => {
      const r = parseRequest(text)
      if (r === undefined || name !== `${r.id}.md`) return []
      return [{ ...r, title: clip(r.title, 300) || r.id, why: clip(r.why, 4000), from: clip(r.from, 4096), answer: clip(r.answer, 6000), seen }]
    })
    .sort((a, b) => Number(answered(a)) - Number(answered(b)) || b.asked.localeCompare(a.asked) || b.id.localeCompare(a.id))
    .slice(0, MAX_REQUESTS)
}

// A pane of ours in a saved layout: an old one (a screen of 4.1.0 each), the old chats list, a Home, a chat.
export interface PaneAt {
  kind: 'old' | 'list' | 'home' | 'chat'
  // The tab an old pane stands for, or a Home was saved on; '' for none.
  tab: string
  pinned: boolean
  shown: boolean
  // A chat that runs or holds a message not sent, or a Home with text not saved: it is never closed.
  inUse?: boolean
}
export interface Tidying {
  // The first old pane turns into the one Home, pinned as it was, unless a Home is in use.
  home?: { at: number; tab: string; pinned: boolean }
  // The old chats list turns into the chat, when there is no chat.
  chat?: { at: number; pinned: boolean }
  close: number[]
  // The kept panes that take the front: what they replace was on screen.
  show: number[]
}

// What is closed and kept after an upgrade: one Home in the place of the first old pane, and one chat. Nothing when no old
// pane is there, so a layout of this version is never touched. Panes of other plugins are not passed in.
export function tidyPanes(panes: readonly PaneAt[]): Tidying | undefined {
  const of = (kind: PaneAt['kind']): number[] => panes.flatMap((p, i) => (p.kind === kind ? [i] : []))
  const at = (i: number | undefined): PaneAt | undefined => (i === undefined ? undefined : panes.at(i))
  const old = of('old')
  const lists = of('list')
  if (old.length === 0 && lists.length === 0) return undefined
  const plan: Tidying = { close: [], show: [] }
  const [first] = old
  const homes = of('home')
  const used = homes.find(i => at(i)?.inUse === true)
  const free = (list: number[]): number[] => list.filter(i => at(i)?.inUse !== true)
  if (first !== undefined && used !== undefined) {
    plan.close.push(...old, ...free(homes))
    if (old.some(i => at(i)?.shown === true)) plan.show.push(used)
  } else if (first !== undefined) {
    const seen = [...old, ...homes].find(i => at(i)?.shown === true)
    plan.home = { at: first, tab: at(seen)?.tab || at(homes[0])?.tab || 'home', pinned: at(first)?.pinned === true }
    plan.close.push(...old.slice(1), ...homes)
    if (seen !== undefined) plan.show.push(first)
  }
  const chats = of('chat')
  const chat = chats.find(i => at(i)?.inUse === true) ?? chats.find(i => at(i)?.pinned === true) ?? chats[0]
  if (chat !== undefined) plan.close.push(...free(chats).filter(i => i !== chat), ...lists)
  else if (lists[0] !== undefined) {
    plan.chat = { at: lists[0], pinned: at(lists[0])?.pinned === true }
    plan.close.push(...lists.slice(1))
  }
  const front = chat ?? lists[0]
  if (front !== undefined && lists.some(i => at(i)?.shown === true)) plan.show.push(front)
  return plan
}

// Whether a note may start with the placeholder mark, by what Obsidian's cache knows of it: the mark is a comment (html), so
// only notes that start with one are opened. A note the cache does not know yet is opened too.
export function mayBeMarked(cache: { sections?: readonly { type: string; position: { start: { line: number } } }[] } | null): boolean {
  if (cache === null) return true
  const first = cache.sections?.[0]
  return first !== undefined && first.position.start.line === 0 && ['html', 'comment', 'code'].includes(first.type)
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
