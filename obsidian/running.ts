// What each chat started that can outlive a turn (G7, G8): background commands, agents and side sessions. Fed by the engine's events,
// by the chat list (side sessions) and by the terminal's runs; the strip above the input and Home, Work read it. No files and no screen
// here.
import type { Chat, ChatInfo, ChatState, WorkFact } from './chat-types'
import { isSecretPath } from './lean'
import type { RunControls, RunInfo, TerminalTools } from './terminal'

export type WorkKind = 'process' | 'agent' | 'side'
export type WorkState = NonNullable<WorkFact['state']>

export interface WorkItem {
  id: string
  kind: WorkKind
  title: string
  state: WorkState
  started: number
  ended?: number
  cut?: boolean                       // its chat's program ended and left it: it may still run, and it stays until dismissed
  card?: string                       // an agent's card in the conversation
  cancel?: string                     // the session id that stops this agent alone
  output?: string                     // the file a background command writes to
  run?: { id: string; tab: boolean }  // a run of the terminal
  side?: string                       // a side session's chat key
}

// listed: a command that runs inside the turn is not shown. dismissed: taken off the strip; Home keeps it for the day.
interface Held extends WorkItem { listed: boolean; dismissed?: boolean }

const FADE_MS = 60_000 // how long a good one stays on the strip after it finished
const KEEP = 50 // finished ones kept per chat
const LINES = 40 // of a run's output

export const KIND_WORDS: Record<WorkKind, string> = { process: 'Background process', agent: 'Agent', side: 'Side session' }
const SIDE_STATE = new Map<ChatState, WorkState>([['working', 'running'], ['needs-you', 'waiting'], ['idle', 'done'], ['ended', 'failed']])

export const isGoing = (i: { state: WorkState }): boolean => i.state === 'running' || i.state === 'waiting'
// Running first, oldest first; then the finished, newest first.
export const order = (a: WorkItem, b: WorkItem): number =>
  Number(isGoing(b)) - Number(isGoing(a)) || (isGoing(a) ? a.started - b.started : (b.ended ?? 0) - (a.ended ?? 0))

export const stateWords = (i: WorkItem): string => (i.state === 'waiting' ? 'waiting for you' : i.cut === true ? 'cut off, may still be running' : i.state)

// Only what can be ended alone: an agent by its session, a background run by the terminal. Never by a process id from the agent's text.
export const canStop = (i: WorkItem): boolean => isGoing(i) && (i.cancel !== undefined || i.run?.tab === false)

export function howToStop(i: WorkItem): string {
  if (!isGoing(i) || canStop(i)) return ''
  if (i.side !== undefined) return 'To stop it, open its chat and press Stop.'
  if (i.run !== undefined) return 'To stop it, close its terminal tab.'
  return 'To stop it, ask the agent in this chat, or close the chat.'
}

export function lasted(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000))
  if (s < 60) return `${s} s`
  const min = Math.floor(s / 60)
  return min < 60 ? `${min} min` : `${Math.floor(min / 60)} h ${min % 60} min`
}

// How long it has run, or ran.
export const timeOf = (i: WorkItem, now: number): string => lasted((i.ended ?? now) - i.started)

// The strip closed: how many, the first one's title (the only part a narrow pane cuts), and apart its time, which is not read out as it
// ticks.
export function headline(items: readonly WorkItem[], now: number): { count: string; title: string; time: string } {
  const going = items.filter(isGoing)
  const bad = items.filter(i => i.state === 'failed' || i.cut === true)
  const lead = going.length > 0 ? going : bad.length > 0 ? bad : items
  const first = lead[0]
  if (first === undefined) return { count: '', title: '', time: '' }
  const word = going.length > 0 ? 'running' : bad.length === 0 ? 'finished' : bad.every(i => i.cut === true) ? 'cut off' : 'failed'
  return { count: `${lead.length} ${word}: `, title: first.title, time: timeOf(first, now) }
}

// The output file the adapter named for a background command: only that task's own .output file is ever read, and never from another
// computer (`//host/...`): opening that would sign in there.
export function isOutputFile(path: string, id: string): boolean {
  const p = path.replace(/\\/g, '/')
  return /^(?:[A-Za-z]:)?\/(?!\/)/.test(p) && !p.split('/').includes('..') && p.endsWith(`/tasks/${id}.output`) && !isSecretPath(path)
}

// ---- What one chat started

export class ChatWork {
  private readonly items = new Map<string, Held>()

  // One fact from the engine. Only a start makes a thing: the end of one never seen (a resumed session's unfinished task) is no news.
  fact(f: WorkFact, now: number): void {
    let item = this.items.get(f.id)
    if (item === undefined) {
      if (f.what === undefined || f.state === undefined || !isGoing({ state: f.state })) return
      item = { id: f.id, kind: f.what, title: f.what, state: f.state, started: now, listed: false }
      this.items.set(f.id, item)
    }
    // An agent that is also a task is one thing, and it is shown also while it runs inside the turn.
    if (f.what === 'agent') Object.assign(item, { kind: 'agent', listed: true })
    if (f.background === true) item.listed = true
    if (f.title !== undefined) item.title = f.title
    if (f.card !== undefined) item.card = f.card
    if (f.cancel !== undefined) item.cancel = f.cancel
    if (f.output !== undefined) item.output = f.output
    if (f.state !== undefined) this.move(item, f.state, now)
  }

  // The terminal's runs of this chat, all of them each time.
  runs(runs: readonly RunInfo[], now: number): void {
    for (const r of runs) {
      const id = `run:${r.id}`
      const state: WorkState = r.state === 'running' ? 'running' : r.state === 'closed' || r.exit === 'stopped' ? 'stopped' : r.exit === 0 ? 'done' : 'failed'
      let item = this.items.get(id)
      if (item === undefined) {
        item = { id, kind: 'process', title: r.title, state: 'running', started: now, listed: true, run: { id: r.id, tab: r.where === 'tab' } }
        this.items.set(id, item)
      }
      if (state !== item.state) this.move(item, state, now)
    }
  }

  // The chats this one started (ChatInfo.parent), all of them each time: one that is no longer there was closed.
  sides(chats: readonly ChatInfo[], now: number): void {
    const seen = new Set<string>()
    for (const c of chats) {
      const id = `side:${c.key}`
      seen.add(id)
      let item = this.items.get(id)
      // A turn that failed, or a program that stopped while it worked, is a failure. One that had finished stays finished.
      if (c.state === 'ended' && (item === undefined || !isGoing(item))) continue
      const state = c.state === 'idle' && c.failed === true ? 'failed' : SIDE_STATE.get(c.state)
      if (state === undefined) continue
      if (item === undefined) {
        if (!isGoing({ state })) continue
        item = { id, kind: 'side', title: c.title, state, started: now, listed: true, side: c.key }
        this.items.set(id, item)
      }
      item.title = c.title
      if (state !== item.state) this.move(item, state, now)
    }
    for (const item of this.items.values()) if (item.side !== undefined && !seen.has(item.id) && isGoing(item)) this.move(item, 'stopped', now)
  }

  // The chat's program ends: what it ran ends with it (cut: it may still be running). Runs and side sessions have their own life.
  end(cut: boolean, now: number): void {
    for (const item of [...this.items.values()]) {
      if (item.run !== undefined || item.side !== undefined || !isGoing(item)) continue
      if (cut) item.cut = true
      this.move(item, 'stopped', now)
    }
  }

  dismiss(id: string): void {
    const item = this.items.get(id)
    if (item !== undefined && !isGoing(item)) item.dismissed = true
  }

  // What the strip shows: a good one leaves a minute after it finished, a failed or cut off one stays until dismissed.
  strip(now: number): WorkItem[] {
    return this.listed(i => i.dismissed !== true && (isGoing(i) || i.cut === true || i.state === 'failed' || now - (i.ended ?? now) < FADE_MS))
  }

  // What Home shows: what runs, and what finished today.
  today(now: number): WorkItem[] {
    const day = new Date(now).toDateString()
    return this.listed(i => isGoing(i) || new Date(i.ended ?? now).toDateString() === day)
  }

  // The program's own work that still runs, which closing the chat would end.
  closing(): string[] {
    return this.listed(i => isGoing(i) && i.run === undefined && i.side === undefined).map(i => `${KIND_WORDS[i.kind]}: ${i.title}`)
  }

  empty(): boolean {
    return this.items.size === 0
  }

  private listed(keep: (i: Held) => boolean): WorkItem[] {
    return [...this.items.values()].filter(i => i.listed && keep(i)).sort(order)
  }

  private move(item: Held, state: WorkState, now: number): void {
    if (isGoing({ state })) {
      // The same one again (an agent resumed) runs anew.
      if (!isGoing(item)) Object.assign(item, { started: now, ended: undefined, cut: undefined, dismissed: undefined })
      item.state = state
      return
    }
    // The first end counts; a failure said after 'done' counts too.
    if (!isGoing(item) && !(state === 'failed' && item.state === 'done')) return
    item.state = state
    item.ended ??= now
    // A command that ran inside the turn leaves no trace.
    if (!item.listed) this.items.delete(item.id)
    this.trim()
  }

  private trim(): void {
    const done = [...this.items.values()].filter(i => !isGoing(i) && i.listed).sort((a, b) => (a.ended ?? 0) - (b.ended ?? 0))
    for (const item of done.slice(0, -KEEP)) {
      // A terminal's run is read again from the terminal, so it is only hidden.
      if (item.run === undefined) this.items.delete(item.id)
      else item.listed = false
    }
  }
}

// ---- All chats

// What an open chat can be asked about its own things.
export interface Actions {
  openAgent(card: string): void
  stopAgent(session: string): Promise<void>
}

export interface Row { key: string; chat: string; open: boolean; item: WorkItem }

type Terminal = Pick<TerminalTools, 'list' | 'read'> & RunControls
interface ChatEntry { work: ChatWork; name: string; actions?: Actions }

export class Running {
  private readonly chats = new Map<string, ChatEntry>()
  private readonly listeners = new Set<() => void>()
  private terminal: Terminal | undefined

  // pane: every open chat of every pane, and how one is brought on screen.
  constructor(private readonly pane: { chats(): ChatInfo[]; show(key: string): Promise<void> }, private readonly now: () => number = Date.now) {}

  useTerminal(terminal: Terminal): void {
    this.terminal = terminal
    terminal.onChange(() => this.changed())
  }

  attach(key: string, actions: Actions): void {
    this.entry(key).actions = actions
  }

  // The chat closed. What it finished stays for Home today.
  detach(key: string): void {
    const e = this.chats.get(key)
    if (e === undefined) return
    e.actions = undefined
    if (e.work.empty() && (this.terminal?.list(key).length ?? 0) === 0) this.chats.delete(key)
    this.changed()
  }

  // The events of a chat's program, followed as long as it lives: also its last ones, after the chat stopped listening.
  follow(key: string, chat: Pick<Chat, 'on'>): void {
    let over = false // the program is ending: nothing it says after that counts
    chat.on(e => {
      if (over || (e.kind !== 'work' && e.kind !== 'work-end')) return
      const { work } = this.entry(key)
      if (e.kind === 'work') work.fact(e, this.now())
      else {
        over = true
        work.end(e.cut, this.now())
      }
      this.changed()
    })
  }

  onChange(listener: () => void): () => void {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  // Something changed: side sessions and runs are read again, then whoever shows them draws.
  changed(): void {
    const chats = this.pane.chats()
    for (const key of this.chats.keys()) this.sync(key, chats)
    for (const listener of [...this.listeners]) listener()
  }

  strip(key: string): WorkItem[] {
    return this.sync(key, this.pane.chats())?.work.strip(this.now()) ?? []
  }

  // Every chat's: the running first, then what finished today.
  home(): Row[] {
    const chats = this.pane.chats()
    const open = new Set(chats.map(c => c.key))
    return [...this.chats.keys()]
      .flatMap(key => {
        const e = this.sync(key, chats)
        return e === undefined ? [] : e.work.today(this.now()).map(item => ({ key, chat: e.name, open: open.has(key), item }))
      })
      .sort((a, b) => order(a.item, b.item))
  }

  closing(key: string): string[] {
    return this.chats.get(key)?.work.closing() ?? []
  }

  dismiss(key: string, id: string): void {
    this.chats.get(key)?.work.dismiss(id)
    this.changed()
  }

  show(key: string): Promise<void> {
    return this.pane.show(key)
  }

  // A side session's chat, a run's tab, or an agent's card.
  async open(key: string, item: WorkItem): Promise<void> {
    if (item.side !== undefined) await this.pane.show(item.side)
    else if (item.run?.tab === true) await this.terminal?.reveal(key, item.run.id)
    else if (item.card !== undefined) this.chats.get(key)?.actions?.openAgent(item.card)
  }

  // Stops this one only.
  async stop(key: string, item: WorkItem): Promise<void> {
    if (item.run !== undefined) this.terminal?.stop(key, item.run.id)
    else if (item.cancel !== undefined) await this.chats.get(key)?.actions?.stopAgent(item.cancel)
  }

  // The last lines a run of the terminal printed.
  async runOutput(key: string, id: string): Promise<string> {
    return (await this.terminal?.read(key, id, LINES))?.text ?? ''
  }

  private entry(key: string): ChatEntry {
    let e = this.chats.get(key)
    if (e === undefined) {
      e = { work: new ChatWork(), name: 'Chat' }
      this.chats.set(key, e)
    }
    return e
  }

  private sync(key: string, chats: ChatInfo[]): ChatEntry | undefined {
    const e = this.chats.get(key)
    if (e === undefined) return undefined
    e.name = chats.find(c => c.key === key)?.title ?? e.name
    e.work.sides(chats.filter(c => c.parent === key), this.now())
    e.work.runs(this.terminal?.list(key) ?? [], this.now())
    return e
  }
}
