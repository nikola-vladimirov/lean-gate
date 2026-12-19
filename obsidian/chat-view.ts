// The chat pane: one conversation with one chat agent (plan C1 to C17). What it needs from the plugin comes through ChatHost. Text from
// the agent, a tool or a note is untrusted: it is set as text, or parsed by parseMd() and drawn here with elements and text nodes only,
// never as HTML and never through Obsidian's Markdown renderer (whose code block processors would run what the agent wrote).
import { FileSystemAdapter, ItemView, MarkdownView, TFile, setIcon, type WorkspaceLeaf } from 'obsidian'
import type { Attachment, Chat, ChatAgent, ChatEvent, ChatHost, ConfigOption, Limit, Limits, Pool, Turn } from './chat-types'
import { clip, oneLine } from './lean'
import { money } from './ledger'
import { asOf, cacheable, cachedHandoff, costLine, dataUrl, finishedUpTo, fitSize, given, mayChange, num, parseMd, plain, safeUrl, sentEntry, statusOf, stopWords, until, type Inline, type MdBlock } from './chat-view-parts'
import { nextPreferred, prefKey } from './host-parts'
import { folderName, sessionTitle } from './sessions'

export const CHAT_VIEW = 'lean-gate-chat'

type Ev<K extends ChatEvent['kind']> = Extract<ChatEvent, { kind: K }>
type Cmd = Ev<'commands'>['commands'][number]
type Fallback = ReturnType<ChatHost['fallbacks']>[number]
type SavedRow = Parameters<ChatHost['saveSession']>[0]
type Click = () => void | Promise<void>
interface Start {
  agentId?: string
  pool?: Pool
  cwd?: string
  resume?: string
}
// What goes to the agent (text), what the owner sees (shown), and what the answer cache needs to know.
interface Msg {
  text: string
  shown: string
  images: Attachment[]
  note?: string
  cache?: { key: string; path: string; mtime: number }
}
interface Send {
  composer: boolean
  echo: boolean
}
// A piece of text being drawn: agent text as Markdown, everything else as plain text. upTo: how much of the Markdown is drawn for good
// (finishedUpTo); tail: the nodes of the rest, drawn again at each paint.
interface Entry {
  el: HTMLElement
  raw: string
  md: boolean
  timer: number | undefined
  upTo: number
  tail: ChildNode[]
}
interface ToolRow {
  id: string
  status: HTMLElement
  title: HTMLElement
  detail: HTMLElement
  kids: HTMLElement
}
interface Card {
  el: HTMLElement
  name: HTMLElement
  state: HTMLElement
  last: HTMLElement
  steps: HTMLElement
}

const MAX_SIDE = 1568 // the long side of a sent image, in pixels
const MAX_IMAGES = 6
const MAX_IMAGE_BYTES = 20 * 1024 * 1024
const MAX_B64 = 5_000_000 // characters of base64 for one image
const MAX_SELECTION = 20_000
const MAX_DETAIL = 4_000
const PAINT_MS = 120
const TICK_MS = 30_000
const APPLY_MS = 5_000 // the longest a first message waits for the settings chosen before to be put in place
const WARM_MS = 400 // how long a pane that has just opened waits for the plugin to tell it what to start before it starts a chat of its own
const BUSY_WORDS = 'Wait for the answer, or press Stop.'
const STARTING_WORDS = 'The chat is starting, one moment.'
const HEADINGS = ['h1', 'h2', 'h3', 'h4', 'h5', 'h6'] as const
// The settings an agent offers are drawn in this order of category; the rest follow in the order the agent gave them.
const CONFIG_ORDER = ['model', 'thought_level', 'speed']

// A pasted or dropped picture, drawn again in a canvas: the long side is at most MAX_SIDE, and the copy carries no camera data.
export async function shrink(file: Blob): Promise<Attachment> {
  if (!/^image\/(png|jpeg|gif|webp|bmp)$/.test(file.type)) throw new Error('Only PNG, JPEG, GIF, WebP and BMP images can be attached.')
  if (file.size > MAX_IMAGE_BYTES) throw new Error('That image is over 20 MB.')
  const bitmap = await createImageBitmap(file)
  try {
    const { w, h } = fitSize(bitmap.width, bitmap.height, MAX_SIDE)
    const canvas = createEl('canvas')
    canvas.width = w
    canvas.height = h
    const g = canvas.getContext('2d')
    if (g === null) throw new Error('Could not read that image.')
    g.fillStyle = '#ffffff' // the picture's own background pixels (a see-through image is sent on white), not styling
    g.fillRect(0, 0, w, h)
    g.drawImage(bitmap, 0, 0, w, h)
    let type = file.type === 'image/png' ? 'image/png' : 'image/jpeg'
    let url = canvas.toDataURL(type, 0.85)
    if (url.length > MAX_B64 && type === 'image/png') {
      type = 'image/jpeg'
      url = canvas.toDataURL(type, 0.85)
    }
    if (url.length > MAX_B64) throw new Error('That image is too large, even shrunk.')
    return { mediaType: type, base64: url.slice(url.indexOf(',') + 1) }
  } finally {
    bitmap.close()
  }
}

// ---- The pane

export class ChatView extends ItemView {
  private readonly host: ChatHost
  private readonly ready: Promise<void>
  private release: () => void = () => undefined
  private closed = false
  private gen = 0

  // The session: which chat agent and pool the next turn uses, where it works, and what was said (kept for a hand-off on a switch).
  private chat: Chat | undefined
  private off: (() => void) | undefined
  private offLimits: (() => void) | undefined
  private agentId = ''
  private pool: Pool = 'account'
  private cwd = ''
  private sessionId = ''
  // busy: a turn runs, as the engine says ('busy' events), whoever sent it. sending: the pane is sending a message of its own.
  private busy = false
  private sending = false
  // A tool call of the running turn may have changed a file, so its answer is not kept in the answer cache.
  private changed = false
  // How many turns have begun in this pane (busy true from the engine), so deliver can tell whether its prompt was taken.
  private begun = 0
  private starting = false
  // The start in progress, true when it worked (never fails: what went wrong is shown and kept in `again`), so a message typed meanwhile
  // waits for it.
  private starts: Promise<boolean> = Promise.resolve(true)
  // What failed to start and with which options, for the Retry button and for the next message, which tries again.
  private again: { o: Start; keep: boolean } | undefined
  private warmTimer: number | undefined
  private idle = false
  private resumed = false
  // A price came in this program (the first one after a resume may over-count, costLine).
  private priced = false
  // The note (and the text selected in it) the plugin's command or menu asked about: they go with the next question typed.
  private aim: { path: string; selection: string } | undefined
  private turns: Turn[] = []
  private turnStart = 0
  private handoff: string | undefined
  private saved: SavedRow | undefined
  private last: Msg | undefined
  private refused: Msg | undefined
  private answer = ''
  // The answer cache entry of the running turn, decided when it was sent: the agent that answers it, and only for a first question.
  private pending: (NonNullable<Msg['cache']> & { agent: string }) | undefined
  private lastId = ''
  private commands: Cmd[] = []
  private mode = ''
  private modes: string[] = []
  // The settings the agent offers for this session (model, effort, speed, ...), as it last said them; applying: what the owner chose
  // before is being put in place for a new session.
  private config: ConfigOption[] = []
  private applying: Promise<void> = Promise.resolve()
  private limits: Limits | undefined
  private counts: { el: HTMLElement; resetsAt: number }[] = []
  // The line that says when the bars were read, once they are over ten minutes old.
  private asOfEl: HTMLElement | undefined
  private images: Attachment[] = []

  // What is drawn.
  private agentSel: HTMLSelectElement = createEl('select')
  private poolEl: HTMLElement = createDiv()
  private modeSel: HTMLSelectElement = createEl('select')
  private configEl: HTMLElement = createDiv()
  private costHead: HTMLElement = createDiv()
  private workEl: HTMLElement = createDiv()
  private stopBtn: HTMLButtonElement = createEl('button')
  private infoEl: HTMLElement = createDiv()
  private limitsEl: HTMLElement = createDiv()
  private noteEl: HTMLElement = createDiv()
  private retryEl: HTMLElement = createDiv()
  private list: HTMLElement = createDiv()
  private emptyEl: HTMLElement = createDiv()
  private thumbsEl: HTMLElement = createDiv()
  private cmdEl: HTMLElement = createDiv()
  private input: HTMLTextAreaElement = createEl('textarea')
  private sendBtn: HTMLButtonElement = createEl('button')
  private turnEl: HTMLElement | undefined
  private costRow: HTMLElement | undefined
  private stick = true
  private pinning = false
  private readonly entries = new Map<string, Entry>()
  private readonly tools = new Map<string, ToolRow>()
  private readonly cards = new Map<string, Card>()
  private readonly openAsks = new Set<(said: string) => void>()

  constructor(leaf: WorkspaceLeaf, host: ChatHost) {
    super(leaf)
    this.host = host
    this.ready = new Promise<void>(resolve => {
      this.release = resolve
    })
  }

  // A constant, not a field: Obsidian calls getViewType() inside ItemView's constructor, before fields are set.
  getViewType(): string {
    return CHAT_VIEW
  }

  getDisplayText(): string {
    return 'Chat'
  }

  override getIcon(): string {
    return 'messages-square'
  }

  override async onOpen(): Promise<void> {
    const root = this.contentEl
    root.empty()
    root.addClass('lgc-chat')
    this.buildHead(root)
    this.limitsEl = root.createDiv({ cls: 'lgc-limits-wrap' })
    this.noteEl = root.createDiv({ cls: 'lean-gate-note', attr: { role: 'status', 'aria-live': 'polite' } })
    this.retryEl = root.createDiv({ cls: 'lgc-chat-retry' })
    this.list = root.createDiv({ cls: 'lgc-chat-list', attr: { role: 'log', 'aria-live': 'polite', 'aria-label': 'Conversation', tabindex: 0 } })
    this.list.addEventListener('scroll', () => {
      this.stick = this.list.scrollHeight - this.list.scrollTop - this.list.clientHeight < 48
    })
    this.showEmpty()
    this.buildComposer(root)
    this.wireDrops(root)
    const agents = this.enabled()
    const first = agents.find(a => a.id === this.host.defaultAgentId()) ?? agents[0]
    this.agentId = first?.id ?? ''
    this.pool = first === undefined ? 'account' : this.poolFor(first, undefined)
    this.limits = this.host.limits()
    this.offLimits = this.host.onLimits(l => this.setLimits(l))
    this.registerInterval(window.setInterval(() => this.tick(), TICK_MS))
    this.drawLimits()
    this.drawBusy()
    this.drawMode()
    if (agents.length === 0) this.say('No chat agent is enabled. Turn one on in the lean-gate settings.', true)
    else this.warmTimer = window.setTimeout(() => this.warm(), WARM_MS)
    this.release()
  }

  override async onClose(): Promise<void> {
    this.closed = true
    window.clearTimeout(this.warmTimer)
    this.gen++
    this.off?.()
    this.offLimits?.()
    this.chat?.close()
    this.chat = undefined
    this.report()
    for (const en of this.entries.values()) window.clearTimeout(en.timer)
    this.contentEl.empty()
  }

  // ---- What the plugin calls

  // Starts a session now (a new chat, or a session picked from the list). A failure is told in the pane, not thrown.
  async startWith(o: Start): Promise<void> {
    await this.ready
    // The plugin says what to start: the start the pane would have made of its own is not needed.
    window.clearTimeout(this.warmTimer)
    if (this.busy || this.sending) {
      const go = await this.host.confirm({ title: 'Stop the running turn?', lines: ['The agent is still working. Opening another chat ends this turn and clears the conversation on screen.'], yes: 'Stop and open' })
      if (!go) return
    }
    try {
      await this.begin(o, false)
      this.input.focus()
    } catch (error) {
      this.say(plain(error), true)
    }
  }

  // The session starts as soon as the pane is open, so the model and effort pickers and the limit bars are there before the first
  // message (starting a session costs no tokens, and it reaches the session list only with the first message). A pane the plugin opens
  // for a chat of its own is told what to start within a moment (startWith) and does not start this one. Only when no window would ask
  // anything (the folder is known without asking, and the pool is Account, which needs no yes): otherwise the first message starts it.
  // With keep: the page is empty anyway, and a note "Ask about this note" set meanwhile stays for the question typed next.
  private warm(): void {
    this.warmTimer = undefined
    if (this.closed || this.chat !== undefined || this.starting || this.pool !== 'account') return
    const cwd = given(this.cwd) ?? given(this.host.projectFolder(this.host.noteOpen()))
    if (cwd === undefined) return
    this.run(() => this.begin({ cwd }, true))
  }

  // "Ask about this note" from the plugin's command and menus: the note, and the text selected in it, go with the question typed next.
  async askAbout(path: string, selection = ''): Promise<void> {
    await this.ready
    this.aim = { path, selection }
    this.say(`${selection === '' ? 'This note goes' : 'This note and the selected text go'} with your next question. Type it, then press Enter.`)
    this.input.focus()
  }

  // Tells the plugin when a chat is open and waiting for the owner, which is when the note timer may speak.
  private report(): void {
    const idle = this.chat !== undefined && !this.busy && !this.sending && !this.starting && !this.closed
    if (idle === this.idle) return
    this.idle = idle
    this.host.setChatReady(idle)
  }

  // ---- The header: chat agent, pool, mode, cost, Stop; then the limits and the line that says what the next turn costs

  private buildHead(root: HTMLElement): void {
    const head = root.createDiv({ cls: 'lgc-chat-head' })
    this.agentSel = head.createEl('select', { cls: 'dropdown', attr: { 'aria-label': 'Chat agent' } })
    this.agentSel.addEventListener('change', () => this.run(() => this.switchTo({ agentId: this.agentSel.value })))
    this.poolEl = head.createDiv({ cls: 'lgc-chat-pools', attr: { role: 'group', 'aria-label': 'Paid from' } })
    this.modeSel = head.createEl('select', { cls: 'dropdown', attr: { 'aria-label': 'Mode' } })
    this.modeSel.addEventListener('change', () => this.run(() => this.setMode(this.modeSel.value)))
    this.configEl = head.createDiv({ cls: 'lgc-chat-config' })
    head.createDiv({ cls: 'lgc-chat-grow' })
    this.workEl = head.createSpan({ cls: 'lean-gate-muted' })
    this.costHead = head.createSpan({ cls: 'lean-gate-muted' })
    this.stopBtn = this.btn(head, 'Stop', () => this.stop())
    this.infoEl = root.createDiv({ cls: 'lean-gate-muted lgc-chat-info' })
  }

  private enabled(): ChatAgent[] {
    return this.host.agents().filter(a => a.enabled)
  }

  private agentFor(id: string | undefined): ChatAgent {
    const agents = this.enabled()
    const found = agents.find(a => a.id === (id ?? this.agentId))
    if (found !== undefined) return found
    if (id !== undefined) throw new Error(`The chat agent "${id}" is not enabled.`)
    const first = agents[0]
    if (first === undefined) throw new Error('No chat agent is enabled. Turn one on in the lean-gate settings.')
    return first
  }

  // The pool asked for when the agent offers it, else the plan (Account) so nothing is paid by accident, else the one it offers.
  private poolFor(agent: ChatAgent, want: Pool | undefined): Pool {
    if (want !== undefined && agent.pools.includes(want)) return want
    return agent.pools.includes('account') ? 'account' : (agent.pools[0] ?? 'account')
  }

  private syncHead(): void {
    const agents = this.enabled()
    const agent = agents.find(a => a.id === this.agentId)
    const lock = this.busy || this.sending || this.starting
    this.agentSel.empty()
    for (const a of agents) this.agentSel.createEl('option', { text: a.name, value: a.id })
    this.agentSel.value = this.agentId
    this.agentSel.disabled = lock || agents.length === 0
    const pools = agent?.pools ?? []
    this.poolEl.empty()
    this.poolEl.toggleClass('lgc-chat-off', pools.length < 2)
    const api: { ok: boolean; why?: string } = pools.includes('api') ? this.host.apiAllowed(this.agentId) : { ok: true }
    for (const p of pools) {
      const b = this.poolEl.createEl('button', { text: p === 'api' ? 'API' : 'Account', cls: 'lgc-chat-pool', attr: { 'aria-pressed': String(this.pool === p) } })
      if (p === 'api' && !api.ok) {
        b.setAttribute('aria-disabled', 'true')
        b.title = api.why ?? 'API turns are not allowed right now.'
      }
      b.disabled = lock
      b.addEventListener('click', () => this.run(() => this.pick(p)))
    }
    this.drawConfig(lock)
    this.infoEl.empty()
    const model = this.modelName()
    this.infoEl.createDiv({ text: `Next turn: ${this.pool === 'api' ? 'API (from credits)' : 'Account (on plan)'}${model === '' ? '' : `, model ${model}`}` })
    if (this.cwd !== '') this.infoEl.createDiv({ text: `Folder: ${folderName(this.cwd)}`, attr: { title: this.cwd } })
    if (pools.includes('api') && !api.ok) this.infoEl.createDiv({ text: `API is off: ${api.why ?? 'not allowed right now'}` })
  }

  private drawBusy(): void {
    this.stopBtn.disabled = !this.busy
    this.sendBtn.disabled = this.busy || this.sending
    this.list.setAttribute('aria-busy', String(this.busy))
    this.workEl.setText(this.starting ? 'Starting...' : this.busy ? 'Working...' : '')
    this.syncHead()
    this.report()
  }

  private setBusy(busy: boolean): void {
    this.busy = busy
    this.drawBusy()
  }

  private drawMode(): void {
    this.modeSel.empty()
    this.modeSel.toggleClass('lgc-chat-off', this.modes.length < 2)
    for (const m of this.modes) this.modeSel.createEl('option', { text: m, value: m })
    this.modeSel.value = this.mode
  }

  private drawCost(): void {
    const usd = this.sessionId === '' ? 0 : this.host.sessionUsd(this.sessionId)
    const model = this.modelName()
    this.costHead.setText(usd > 0 ? `Session ${money(usd)} ${this.pool === 'api' ? 'from credits' : 'on plan'}${model === '' ? '' : `, ${model}`}` : '')
  }

  // ---- The settings the agent offers (model, effort, speed, ...)

  // The model in use, in the agent's own words ('' when it offers no model setting).
  private modelName(): string {
    const o = this.config.find(x => x.category === 'model')
    return o === undefined ? '' : clip(oneLine(o.values.find(v => v.id === o.current)?.name ?? o.current), 40)
  }

  // All the settings, in the order the owner looks for them: model, effort, speed, then the rest as the agent gave them.
  private orderedConfig(): ConfigOption[] {
    const rank = (o: ConfigOption): number => {
      const at = CONFIG_ORDER.indexOf(o.category ?? '')
      return at < 0 ? CONFIG_ORDER.length : at
    }
    return [...this.config].sort((a, b) => rank(a) - rank(b))
  }

  // One small dropdown for each setting, with its name in front; disabled while a turn runs. A mode setting is left to the mode
  // dropdown while that one is drawn, so the mode is never there twice.
  private drawConfig(lock: boolean): void {
    const fresh = createDiv()
    for (const o of this.orderedConfig()) {
      if (o.category === 'mode' && this.modes.length >= 2) continue
      const label = fresh.createEl('label', { cls: 'lgc-chat-cfg' })
      label.createSpan({ cls: 'lgc-chat-cfg-name', text: clip(oneLine(o.name), 24) })
      const sel = label.createEl('select', { cls: 'dropdown' })
      if (!o.values.some(v => v.id === o.current)) sel.createEl('option', { text: clip(oneLine(o.current), 60), value: o.current })
      for (const v of o.values) {
        sel.createEl('option', { text: clip(oneLine(v.name), 60), value: v.id, ...(v.description === undefined ? {} : { title: clip(oneLine(v.description), 200) }) })
      }
      sel.value = o.current
      sel.disabled = lock
      sel.addEventListener('change', () => this.run(() => this.setConfig(o, sel.value)))
    }
    this.configEl.replaceChildren(...Array.from(fresh.childNodes))
  }

  // The owner picked a value: the agent takes it, then it is remembered for this agent (only the model, the effort and the speed:
  // prefKey). The change joins `applying`, so the next message waits for it. What the agent put in place comes in its config event.
  private async setConfig(o: ConfigOption, value: string): Promise<void> {
    const chat = this.chat
    if (chat === undefined) return
    const change = this.applying.then(() => chat.setConfig(o.id, value))
    this.applying = change.catch(() => undefined)
    try {
      await change
    } catch (error) {
      this.syncHead()
      throw error
    }
    const key = prefKey(o)
    if (key !== undefined) this.host.rememberConfig(this.agentId, key, this.config.find(x => x.id === o.id)?.current ?? value)
    this.syncHead()
    this.drawCost()
    this.input.focus()
  }

  // A new session starts with what the owner chose before for this agent (model, effort, speed), as far as the agent offers it: a value
  // it does not offer, or will not take, is skipped without a word and the session goes on with its own. One at a time, in order, and
  // the list walked again after each change (nextPreferred), because a new model can bring settings and values it did not have. The
  // first message waits for this (deliver).
  private async applyPreferred(chat: Chat): Promise<void> {
    const wanted = this.host.preferredConfig(this.agentId)
    const done = new Set<string>()
    for (;;) {
      if (this.chat !== chat || this.busy) return
      const next = nextPreferred(this.orderedConfig(), done, wanted)
      if (next === undefined) return
      try {
        await chat.setConfig(next.id, next.value)
        this.syncHead()
      } catch {
        // The agent would not take it: the session goes on with its own value.
      }
    }
  }

  // Limits come from the host (the last ones it kept, then each fresh report) and from this chat's own events. A report with no bar in
  // it leaves the last one as it was.
  private setLimits(l: Limits): void {
    if (l.fiveHour === undefined && l.sevenDay === undefined) return
    if (this.limits !== undefined && l.at < this.limits.at) return
    this.limits = l
    this.drawLimits()
  }

  // An Account chat shows the bars of the agent that reported them (they are the plan's limits, so a chat of an agent that reports none
  // has no bars), and says when they were read once that is over ten minutes ago. An API chat shows what the key has cost today instead.
  // The bars use the same markup as the sessions pane, so one set of rules in styles.css serves both.
  private drawLimits(): void {
    const fresh = createDiv()
    this.counts = []
    this.asOfEl = undefined
    const l = this.limits
    if (this.pool === 'api') {
      fresh.createDiv({ cls: 'lean-gate-muted', text: `Spent with the API key today: ${money(this.host.todayUsd(this.agentId, 'api'))}.` })
    } else if (l !== undefined && (l.agent === undefined || l.agent === this.agentId)) {
      const box = fresh.createDiv({ cls: 'lgc-limits' })
      this.bar(box, '5-hour', l.fiveHour)
      this.bar(box, '7-day', l.sevenDay)
      this.asOfEl = fresh.createDiv({ cls: 'lean-gate-muted lgc-limits-asof', text: asOf(l.at, Date.now()) })
    }
    this.limitsEl.replaceChildren(...Array.from(fresh.childNodes))
  }

  private bar(box: HTMLElement, label: string, limit: Limit | undefined): void {
    if (limit === undefined) return
    const used = Number.isFinite(limit.used) ? Math.min(1, Math.max(0, limit.used)) : 0
    const pct = Math.round(used * 100)
    const row = box.createDiv({ cls: 'lgc-limit' })
    const head = row.createDiv({ cls: 'lgc-limit-head' })
    head.createSpan({ text: label })
    head.createSpan({ cls: 'lgc-limit-pct', text: `${pct}%` })
    const track = row.createDiv({ cls: 'lgc-limit-bar' })
    const fill = track.createDiv({
      cls: used >= 0.95 ? 'lgc-limit-fill is-full' : used >= 0.8 ? 'lgc-limit-fill is-warn' : 'lgc-limit-fill',
      attr: { role: 'progressbar', 'aria-label': `${label} limit used`, 'aria-valuenow': pct, 'aria-valuemin': 0, 'aria-valuemax': 100 },
    })
    fill.style.width = `${pct}%`
    const text = until(limit.resetsAt, Date.now())
    if (text === '') return
    this.counts.push({ el: row.createDiv({ cls: 'lgc-limit-reset', text }), resetsAt: limit.resetsAt })
  }

  private tick(): void {
    const now = Date.now()
    for (const c of this.counts) c.el.setText(until(c.resetsAt, now))
    if (this.asOfEl !== undefined && this.limits !== undefined) this.asOfEl.setText(asOf(this.limits.at, now))
  }

  // ---- Starting, switching and ending a session

  // A session with the chat agent and pool asked for. The old one stays until the new one is up; a failure leaves it alone.
  // keep: the conversation on screen goes on (a switch), else the page starts empty (a new chat, or one picked from the list).
  // The start in progress is kept in `starts`, which a message typed meanwhile waits for.
  private begin(o: Start, keep: boolean): Promise<void> {
    const work = this.startSession(o, keep)
    this.starts = work.then(
      () => true,
      () => false,
    )
    return work
  }

  // Not named open: Obsidian calls a view's open(containerEl) to attach it and run onOpen, so a method of that name here replaces it.
  private async startSession(o: Start, keep: boolean): Promise<void> {
    const agent = this.agentFor(o.agentId)
    const pool = this.poolFor(agent, keep ? (o.pool ?? this.pool) : o.pool)
    const gen = ++this.gen
    this.starting = true
    this.drawBusy()
    try {
      const cwd =
        given(o.cwd) ?? given(this.cwd) ?? given(this.host.projectFolder(this.host.noteOpen())) ?? given(await this.host.pickFolder())
      if (cwd === undefined) throw new Error('Pick a folder for the chat to work in.')
      const chat = await this.host.start({ agentId: agent.id, pool, cwd, resume: o.resume })
      if (gen !== this.gen) {
        chat.close()
        return
      }
      this.install(chat, agent, pool, cwd, keep, o.resume !== undefined)
    } catch (error) {
      // With no chat to fall back on, the reason stays on the page with a Retry button, and the next message tries again.
      if (gen === this.gen && this.chat === undefined) this.failed(o, keep, error)
      throw error
    } finally {
      if (gen === this.gen) {
        this.starting = false
        this.drawBusy()
      }
    }
  }

  private failed(o: Start, keep: boolean, error: unknown): void {
    this.again = { o, keep }
    this.say(plain(error), true)
    this.retryEl.empty()
    this.btn(this.retryEl, 'Retry', () => this.retry())
  }

  // The same start again. The button goes while it tries, and comes back with the reason if it fails again.
  private async retry(): Promise<void> {
    const again = this.again
    this.retryEl.empty()
    await this.begin(again?.o ?? {}, again?.keep ?? true)
    this.input.focus()
  }

  private install(chat: Chat, agent: ChatAgent, pool: Pool, cwd: string, keep: boolean, resumed: boolean): void {
    const had = this.turns.length > 0
    this.off?.()
    this.chat?.close()
    this.closeAsks('Cancelled.')
    this.chat = chat
    this.agentId = agent.id
    this.pool = pool
    this.cwd = cwd
    this.sessionId = chat.sessionId
    this.resumed = resumed
    this.priced = false
    this.saved = undefined
    this.again = undefined
    this.retryEl.empty()
    if (!keep) this.aim = undefined
    this.mode = ''
    this.modes = []
    this.config = []
    this.commands = []
    this.lastId = ''
    for (const en of this.entries.values()) window.clearTimeout(en.timer)
    this.entries.clear()
    this.tools.clear()
    this.cards.clear()
    this.turnEl = undefined
    this.costRow = undefined
    if (keep) {
      this.handoff = had ? this.host.handoff(this.turns) : undefined
      if (had) {
        this.note(`New session with ${agent.name} (${pool === 'api' ? 'API' : 'Account'}). The conversation so far goes along as a short summary with your next message.`)
      }
    } else {
      // A new chat or a picked session replaces whatever was running: nothing of the old turn is left.
      this.list.empty()
      this.showEmpty()
      this.turns = []
      this.handoff = undefined
      this.pending = undefined
      this.refused = undefined
      this.last = undefined
    }
    // The new chat has no turn running; the old one's events no longer reach the pane.
    this.busy = false
    this.say('')
    // The chat is set before the listener is added: the events held back during start (the replay of a saved session) are handed over at once.
    this.off = chat.on(e => {
      if (chat === this.chat) this.handle(e)
    })
    // A new session (not a reopened one) takes what the owner chose before for this agent, as far as the agent offers it.
    this.applying = resumed ? Promise.resolve() : this.applyPreferred(chat).catch(() => undefined)
    // The limits are asked for at once, so the bars are fresh before the first message (only an Account chat has plan limits to show).
    if (pool === 'account' && chat.caps.quota) void chat.refreshQuota().catch(() => undefined)
    this.drawBusy()
    this.drawMode()
    this.drawCost()
    this.drawLimits()
    this.suggest()
  }

  // The header's agent or pool changed: a new session, and the conversation so far goes along as a summary.
  private async switchTo(o: Start): Promise<void> {
    if (this.busy || this.sending) {
      this.say('Wait for the answer, or press Stop, before switching.')
      this.syncHead()
      return
    }
    try {
      await this.begin(o, true)
      this.input.focus()
    } finally {
      this.syncHead()
    }
  }

  private async pick(p: Pool): Promise<void> {
    if (p === this.pool) return
    if (p === 'api') {
      const a = this.host.apiAllowed(this.agentId)
      if (!a.ok) {
        this.say(a.why ?? 'API turns are not allowed right now.', true)
        return
      }
    }
    await this.switchTo({ pool: p })
  }

  // The chat for a message: the one being started is waited for, and a start that failed is tried again as it was asked.
  // A start that was under way and failed (a switch to another agent or pool) stops the message: it never falls back on the chat that
  // was there, which runs on the agent or pool the owner just left. The typed text stays in the box and the reason on the status line.
  private async ensure(): Promise<Chat | undefined> {
    const waiting = this.starting
    if (!(await this.starts) && waiting) return undefined
    if (this.chat === undefined) await this.begin(this.again?.o ?? {}, this.again?.keep ?? true)
    return this.chat
  }

  private async setMode(mode: string): Promise<void> {
    if (this.chat === undefined) return
    try {
      await this.chat.setMode(mode)
    } catch (error) {
      this.drawMode()
      throw error
    }
  }

  private async stop(): Promise<void> {
    if (this.chat === undefined || !this.busy) return
    await this.chat.stop()
    this.input.focus()
  }

  // ---- What the agent says

  private handle(e: ChatEvent): void {
    switch (e.kind) {
      case 'busy':
        this.turnState(e.busy)
        break
      case 'started':
        this.sessionId = e.sessionId
        this.drawCost()
        break
      case 'text':
        this.text(e)
        break
      case 'tool':
        this.tool(e)
        break
      case 'child':
        this.child(e)
        break
      case 'ask':
        this.askBox(e)
        break
      case 'commands':
        this.commands = e.commands
        this.suggest()
        break
      case 'mode':
        this.mode = e.mode
        this.modes = e.modes
        this.drawMode()
        this.syncHead()
        break
      case 'config':
        this.config = e.options
        this.syncHead()
        this.drawCost()
        break
      case 'limits':
        // The limits of an API chat are not the plan's: only an Account chat's count.
        if (this.pool === 'account') this.setLimits({ ...e.limits, agent: this.agentId })
        break
      case 'cost':
        this.cost(e)
        break
      case 'done':
        this.finish(e.stop)
        break
      case 'limit-hit':
        this.limitHit(e.message)
        break
      case 'error':
        this.ended()
        this.note(e.message, true)
        break
      case 'exit':
        this.exited(e)
        break
    }
  }

  // The engine says when a turn begins and ends. A turn the pane did not send (the plugin's note context) gets its own block, and Stop
  // works for it at once. Text that comes with no turn running is drawn and never locks the composer.
  private turnState(busy: boolean): void {
    if (busy) {
      this.begun++
      if (!this.sending) this.turnEl = undefined
      this.changed = false
    }
    this.setBusy(busy)
  }

  private newTurn(): HTMLElement {
    this.emptyEl.remove()
    this.costRow = undefined
    this.turnEl = this.list.createDiv({ cls: 'lgc-chat-turn' })
    return this.turnEl
  }

  private turnBox(): HTMLElement {
    return this.turnEl ?? this.newTurn()
  }

  private text(e: Ev<'text'>): void {
    // A 'user' text is a message of the owner replayed from a saved session, or the prompt a subagent was given (a step of its card).
    if (e.role === 'user' && e.child === undefined) {
      this.userText(e)
      return
    }
    // Chunks are pieces of one message when their id is the same: the id already names the role and the subagent.
    let en = this.entries.get(e.id)
    if (en === undefined) {
      en = this.entry(e)
      this.entries.set(e.id, en)
    }
    en.raw += e.text
    if (en.md) this.schedule(en)
    else en.el.setText(en.raw)
    if (e.child !== undefined) this.card(e.child).last.setText(clip(oneLine(en.raw.trimEnd().split('\n').at(-1) ?? ''), 100))
    else if (e.role === 'agent') {
      const fresh = e.id !== this.lastId
      this.lastId = e.id
      this.remember(e.text, fresh)
      this.answer += (fresh && this.answer !== '' ? '\n\n' : '') + e.text
    }
    this.pin()
  }

  private entry(e: Ev<'text'>): Entry {
    const md = e.child === undefined && e.role === 'agent'
    let el: HTMLElement
    if (e.child !== undefined) el = this.card(e.child).steps.createDiv({ cls: e.role === 'thought' ? 'lgc-chat-step is-thought' : 'lgc-chat-step' })
    else if (e.role === 'thought') {
      const d = this.turnBox().createEl('details', { cls: 'lgc-chat-thought' })
      d.createEl('summary', { text: 'Thinking' })
      el = d.createDiv({ cls: 'lgc-chat-step is-thought' })
    } else el = this.turnBox().createDiv({ cls: 'lgc-chat-agent markdown-rendered' })
    return { el, raw: '', md, timer: undefined, upTo: 0, tail: [] }
  }

  // The owner's own message is drawn when it is sent; this is only what a resumed session replays.
  private userText(e: Ev<'text'>): void {
    let en = this.entries.get(e.id)
    if (en === undefined) {
      en = { el: this.newTurn().createDiv({ cls: 'lgc-chat-user' }), raw: '', md: false, timer: undefined, upTo: 0, tail: [] }
      this.entries.set(e.id, en)
      this.turns.push({ role: 'user', text: '' })
    }
    en.raw += e.text
    en.el.setText(en.raw)
    const last = this.turns.at(-1)
    if (last !== undefined) last.text += e.text
    this.lastId = ''
    this.pin()
  }

  private remember(text: string, fresh: boolean): void {
    const last = this.turns.at(-1)
    if (last?.role === 'agent') last.text += (fresh ? '\n\n' : '') + text
    else this.turns.push({ role: 'agent', text })
  }

  // Markdown is drawn at most every PAINT_MS while text streams in, into a page that is not shown yet, then swapped in.
  private schedule(en: Entry): void {
    if (en.timer !== undefined) return
    en.timer = window.setTimeout(() => {
      en.timer = undefined
      this.paint(en)
    }, PAINT_MS)
  }

  // Blocks that are finished are parsed and drawn once; only the block still growing is parsed and drawn again.
  private paint(en: Entry): void {
    if (this.closed) return
    for (const n of en.tail) n.remove()
    const cut = finishedUpTo(en.raw, en.upTo)
    if (cut > en.upTo) {
      const done = createDiv()
      this.drawBlocks(done, parseMd(en.raw.slice(en.upTo, cut)))
      en.el.append(...Array.from(done.childNodes))
      en.upTo = cut
    }
    const tail = createDiv()
    this.drawBlocks(tail, parseMd(en.raw.slice(en.upTo)))
    en.tail = Array.from(tail.childNodes)
    en.el.append(...en.tail)
    this.pin()
  }

  // The tree of parseMd, drawn with elements and text nodes only.
  private drawBlocks(parent: HTMLElement, blocks: MdBlock[]): void {
    for (const b of blocks) {
      switch (b.t) {
        case 'p':
          this.drawInline(parent.createEl('p'), b.c)
          break
        case 'h':
          this.drawInline(parent.createEl(HEADINGS[Math.min(6, Math.max(1, b.level)) - 1] ?? 'h6'), b.c)
          break
        case 'code': {
          const pre = parent.createEl('pre', { cls: 'lgc-md-code' })
          if (b.lang !== '') pre.createDiv({ cls: 'lgc-md-lang', text: b.lang })
          pre.createEl('code', { text: b.s })
          break
        }
        case 'list': {
          const list = parent.createEl(b.ordered ? 'ol' : 'ul')
          for (const item of b.items) this.drawInline(list.createEl('li'), item)
          break
        }
        case 'quote':
          this.drawBlocks(parent.createEl('blockquote'), b.c)
          break
        case 'table': {
          const box = parent.createDiv({ cls: 'lgc-md-table' })
          for (const row of b.rows) box.createDiv({ text: row.join('  |  ') })
          break
        }
        case 'hr':
          parent.createEl('hr')
          break
      }
    }
  }

  private drawInline(parent: HTMLElement, items: Inline[]): void {
    for (const x of items) {
      switch (x.t) {
        case 'text':
          parent.appendText(x.s)
          break
        case 'code':
          parent.createEl('code', { text: x.s })
          break
        case 'br':
          parent.createEl('br')
          break
        case 'strong':
        case 'em':
          this.drawInline(parent.createEl(x.t), x.c)
          break
        case 'link':
          this.link(parent, x.text, x.url)
          break
      }
    }
  }

  // A link is its words and its address. Only an http(s) address can be opened, by a click, after the owner confirmed its host.
  private link(parent: HTMLElement, text: string, url: string): void {
    const safe = safeUrl(url)
    if (safe === undefined) {
      parent.appendText(url === '' || url === text ? text : `${text} (${url})`)
      return
    }
    const b = parent.createEl('button', { cls: 'lgc-md-link', text: text === '' ? safe.host : text, attr: { title: `Open ${safe.href}` } })
    b.addEventListener('click', () => this.run(() => this.host.openLink(safe.href)))
    if (text !== url) parent.createSpan({ cls: 'lean-gate-muted', text: ` (${url})` })
  }

  private flushAll(): void {
    for (const en of this.entries.values()) {
      if (en.timer === undefined) continue
      window.clearTimeout(en.timer)
      en.timer = undefined
      this.paint(en)
    }
  }

  private tool(e: Ev<'tool'>): void {
    const key = `${e.child ?? ''}|${e.id}`
    let row = this.tools.get(key)
    if (row === undefined) {
      const wrap = (e.child === undefined ? this.turnBox() : this.card(e.child).steps).createDiv({ cls: 'lgc-chat-tool' })
      const box = wrap.createEl('details')
      const sum = box.createEl('summary')
      row = {
        id: e.id,
        status: sum.createSpan({ cls: 'lgc-chat-status' }),
        title: sum.createSpan({ cls: 'lgc-chat-tool-title' }),
        detail: box.createEl('pre', { cls: 'lgc-chat-detail' }),
        kids: wrap.createDiv({ cls: 'lgc-chat-kids' }),
      }
      this.tools.set(key, row)
    }
    const s = statusOf(e.status)
    row.status.setText(s.word)
    row.status.className = `lgc-chat-status ${s.cls}`
    row.title.setText(clip(oneLine(e.title), 200))
    if (e.detail !== undefined) row.detail.setText(clip(e.detail, MAX_DETAIL))
    if (mayChange(e.toolKind)) this.changed = true
    if (e.child !== undefined) this.card(e.child).last.setText(clip(oneLine(e.title), 100))
    this.pin()
  }

  // A subagent's card. Its steps are the events that carry its id; it sits under the tool call that started it.
  private card(id: string): Card {
    const had = this.cards.get(id)
    if (had !== undefined) return had
    const el = this.turnBox().createDiv({ cls: 'lgc-chat-child' })
    const head = el.createDiv({ cls: 'lgc-chat-child-head' })
    const c: Card = {
      el,
      name: head.createSpan({ cls: 'lgc-chat-child-name', text: 'Subagent' }),
      state: head.createSpan({ cls: 'lgc-chat-status' }),
      last: el.createDiv({ cls: 'lean-gate-muted lgc-chat-child-last' }),
      steps: createDiv({ cls: 'lgc-chat-steps' }),
    }
    const box = el.createEl('details')
    box.createEl('summary', { text: 'Steps' })
    box.appendChild(c.steps)
    this.cards.set(id, c)
    return c
  }

  private child(e: Ev<'child'>): void {
    const c = this.card(e.id)
    c.name.setText(clip(oneLine(e.name), 80))
    const s = statusOf(e.state)
    c.state.setText(s.word)
    c.state.className = `lgc-chat-status ${s.cls}`
    const parent = e.parentTool === undefined ? undefined : Array.from(this.tools.values()).find(t => t.id === e.parentTool)
    // The card was made where it was first seen; once its parent tool is known it moves under it.
    if (parent !== undefined) parent.kids.appendChild(c.el)
    this.pin()
  }

  // The agent asks (a permission): its own options are the buttons. Focus is not taken: the owner may be typing.
  private askBox(e: Ev<'ask'>): void {
    const chat = this.chat
    if (chat === undefined) return
    const box = this.turnBox().createDiv({ cls: 'lgc-chat-ask', attr: { role: 'group', 'aria-label': 'The agent asks' } })
    box.createDiv({ cls: 'lgc-chat-ask-title', text: e.title })
    const actions = box.createDiv({ cls: 'lean-gate-actions' })
    const settle = (said: string): void => {
      this.openAsks.delete(settle)
      actions.remove()
      box.createDiv({ cls: 'lean-gate-muted', text: said })
    }
    this.openAsks.add(settle)
    for (const o of e.options) {
      const b = actions.createEl('button', { text: o.name })
      if (o.kind.startsWith('reject')) b.addClass('mod-warning')
      else if (o.kind === 'allow_once') b.addClass('mod-cta')
      b.addEventListener('click', () => {
        settle(`You chose: ${o.name}`)
        chat.answer(e.id, o.id)
        this.input.focus()
      })
    }
    const no = actions.createEl('button', { text: 'Cancel' })
    no.addEventListener('click', () => {
      settle('Cancelled.')
      chat.answer(e.id, undefined)
      this.input.focus()
    })
    this.pin()
  }

  private closeAsks(said: string): void {
    for (const settle of Array.from(this.openAsks)) settle(said)
  }

  private cost(e: Ev<'cost'>): void {
    const line = costLine(this.pool, e, this.resumed && !this.priced && this.agentId !== 'claude-code')
    if (e.turnUsd !== undefined) this.priced = true
    if (line !== '') {
      const model = this.modelName()
      this.costRow ??= this.turnBox().createDiv({ cls: 'lean-gate-muted lgc-chat-cost' })
      this.costRow.setText(model === '' ? line : `${line}, ${model}`)
    }
    this.drawCost()
    // An API chat's spend for the day is on the bars' line: it has just grown.
    if (this.pool === 'api') this.drawLimits()
    this.pin()
  }

  // Every way a turn ends: what is still being drawn is finished, open questions are withdrawn, and the next cost line is a new one.
  private ended(): void {
    this.flushAll()
    this.closeAsks('Cancelled.')
    this.costRow = undefined
    this.setBusy(false)
  }

  private finish(stop: string): void {
    this.ended()
    const words = stopWords(stop)
    if (words !== '') this.note(words)
    const p = this.pending
    if (p !== undefined && cacheable({ stop, answer: this.answer, askedMtime: p.mtime, nowMtime: this.host.noteMtime(p.path), changed: this.changed })) {
      this.host.saveAnswer(p.key, p.path, p.mtime, p.agent, this.answer.trim())
    }
    this.pending = undefined
    if (this.saved !== undefined) {
      this.saved.lastActivity = Date.now()
      this.host.saveSession({ ...this.saved })
    }
  }

  // The turn was refused for an account limit: nothing is lost. The owner picks where to go on, and the refused message is sent there.
  private limitHit(message: string): void {
    this.ended()
    this.pending = undefined
    this.turns.splice(this.turnStart)
    this.refused = this.last
    const box = this.turnBox().createDiv({ cls: 'lgc-chat-limit-hit', attr: { role: 'alert' } })
    box.createDiv({ text: message })
    const options = this.host.fallbacks(this.agentId, this.pool)
    if (options.length === 0) {
      box.createDiv({ cls: 'lean-gate-muted', text: 'No other chat agent or pool is free right now. Try again after the limit resets.' })
      this.pin()
      return
    }
    box.createDiv({ cls: 'lean-gate-muted', text: 'Continue with:' })
    const actions = box.createDiv({ cls: 'lean-gate-actions' })
    const all: HTMLButtonElement[] = []
    for (const f of options) {
      all.push(
        this.btn(actions, `${f.label} (today ${money(f.todayUsd)})`, async () => {
          for (const b of all) b.disabled = true
          try {
            await this.continueWith(f)
            actions.remove()
            box.createDiv({ cls: 'lean-gate-muted', text: `Went on with ${f.label}.` })
          } catch (error) {
            for (const b of all) b.disabled = false
            throw error
          }
        }),
      )
    }
    this.pin()
  }

  // The same agent resumes its session (the other pool pays); another agent gets a summary. Either way the refused message goes again.
  private async continueWith(f: Fallback): Promise<void> {
    const refused = this.refused
    const same = f.agentId === this.agentId && this.chat?.caps.load === true
    await this.begin(same ? { agentId: f.agentId, pool: f.pool, resume: this.sessionId } : { agentId: f.agentId, pool: f.pool }, !same)
    this.refused = undefined
    if (refused !== undefined) await this.deliver(refused, { composer: false, echo: same })
  }

  private exited(e: Ev<'exit'>): void {
    const chat = this.chat
    this.off?.()
    this.off = undefined
    this.chat = undefined
    chat?.close()
    this.ended()
    const why = e.code === null ? 'it was stopped' : `exit code ${e.code}`
    this.note(`The chat agent stopped (${why}). Send a message to start a new session; the conversation goes along as a short summary.`, true)
    const tail = e.stderr.trim()
    if (tail !== '') {
      const d = this.list.createEl('details', { cls: 'lgc-chat-system' })
      d.createEl('summary', { text: 'What it printed' })
      d.createEl('pre', { cls: 'lgc-chat-detail', text: clip(tail, 1500) })
    }
  }

  // ---- Sending

  // True once the prompt was handed to the agent (its turn began), whatever happens to the turn after; false when it never went.
  private async deliver(m: Msg, o: Send): Promise<boolean> {
    // A chat that is still starting is not a reason to refuse: ensure() waits for it.
    if (this.busy || this.sending) {
      this.say(BUSY_WORDS)
      return false
    }
    let handed = false
    this.sending = true
    this.drawBusy()
    let held: string | undefined
    let pushed = false
    const draft = this.input.value
    try {
      const chat = await this.ensure()
      if (chat === undefined) return false
      // What the owner chose before (model, effort) is put in place first, so this turn already runs on it; a prompt never waits long.
      await Promise.race([this.applying, new Promise<void>(done => window.setTimeout(done, APPLY_MS))])
      // Starting the session asked once about paying from the API; the host's gate looks at the cap again for every turn. This early
      // look only keeps a refused message off the screen.
      const api = this.pool === 'api' ? this.host.apiAllowed(this.agentId) : { ok: true, why: undefined }
      if (!api.ok) throw new Error(api.why ?? 'API turns are not allowed right now.')
      if (m.images.length > 0 && !chat.caps.images) throw new Error(`${this.agentName()} does not take images. Remove them and send again.`)
      held = this.handoff
      const prompt = held === undefined ? m.text : `${held}\n\n${m.text}`
      this.handoff = undefined
      this.last = m
      this.answer = ''
      // A fallback to another agent, or an Ask again later in the conversation, is never kept (sentEntry).
      this.pending = sentEntry({ cache: m.cache, earlierTurns: this.turns.length, summary: held !== undefined, resumed: this.resumed, agentId: this.agentId })
      this.turnStart = this.turns.length
      this.turns.push({ role: 'user', text: m.shown })
      pushed = true
      if (o.composer) {
        this.input.value = ''
        this.images = []
        this.drawThumbs()
        this.suggest()
      }
      if (o.echo) this.userBubble(m)
      this.save(chat, m)
      if (m.note !== undefined && this.aim?.path === m.note) this.aim = undefined
      this.say('')
      this.input.focus()
      // The engine says 'busy' at once (synchronously in send) when it takes the prompt; a refusal (the cap, a misuse) says nothing.
      const begun = this.begun
      const sending = chat.send(prompt, m.images.length > 0 ? m.images : undefined)
      handed = this.begun > begun
      await sending
    } catch (error) {
      // The message did not go: what was typed comes back, and so does the hand-off summary.
      if (held !== undefined && this.handoff === undefined) this.handoff = held
      if (pushed) this.turns.splice(this.turnStart)
      if (o.composer && this.input.value === '') {
        this.input.value = draft
        this.images = m.images
        this.drawThumbs()
      }
      this.say(plain(error), true)
    } finally {
      this.sending = false
      this.drawBusy()
    }
    return handed
  }

  // A new session is saved with its title at the first message; every turn that ends moves its last activity. A session picked from
  // the list keeps the title it has.
  private save(chat: Chat, m: Msg): void {
    if (this.saved !== undefined || this.resumed) return
    const now = Date.now()
    this.saved = { id: chat.sessionId, agent: this.agentId, title: sessionTitle(new Date(now), m.shown), cwd: this.cwd, created: now, lastActivity: now }
    this.host.saveSession({ ...this.saved })
  }

  private userBubble(m: Msg): void {
    const bubble = this.newTurn().createDiv({ cls: 'lgc-chat-user' })
    bubble.createDiv({ text: m.shown })
    if (m.note !== undefined) bubble.createDiv({ cls: 'lean-gate-muted', text: `About note: ${m.note}` })
    if (m.images.length > 0) {
      const row = bubble.createDiv({ cls: 'lgc-chat-thumbs' })
      m.images.forEach((a, i) => row.createEl('img', { cls: 'lgc-chat-thumb', attr: { src: dataUrl(a), alt: `Attached image ${i + 1}` } }))
    }
    this.pin(true)
  }

  private agentName(): string {
    return this.enabled().find(a => a.id === this.agentId)?.name ?? 'This chat agent'
  }

  private async submit(): Promise<void> {
    if (this.aim !== undefined) {
      await this.askNote()
      return
    }
    const typed = this.input.value.trim()
    if (typed === '' && this.images.length === 0) return
    const text = typed === '' ? 'See the attached image.' : typed
    await this.deliver({ text, shown: text, images: this.images.slice() }, { composer: true, echo: true })
  }

  // "Ask about this note": the open note's path and the selection, with the question typed. An answer already kept is shown first.
  private async askNote(): Promise<void> {
    if (this.busy || this.sending || this.starting) {
      this.say(this.starting ? STARTING_WORDS : BUSY_WORDS)
      return
    }
    const aim = this.aim
    const path = aim?.path ?? this.host.noteOpen()
    if (path === undefined) {
      this.say('Open a note first, then ask about it.')
      return
    }
    const question = this.input.value.trim()
    if (question === '') {
      this.say('Type your question first, then press Ask about this note.')
      this.input.focus()
      return
    }
    let sel = aim === undefined ? this.selection(path) : aim.selection
    if (sel.length > MAX_SELECTION) {
      sel = sel.slice(0, MAX_SELECTION)
      this.say(`Only the first ${num(MAX_SELECTION)} characters of the selection are sent.`)
    }
    const quoted = sel === '' ? [] : ['Selected text:', ...sel.split('\n').map(l => `> ${l}`)]
    // The agent gets the note's place on disk, which it can open from any folder; the owner sees the path in the vault.
    const msg: Msg = { text: [`Open note: ${this.absolute(path)}`, ...quoted, '', question].join('\n'), shown: question, images: this.images.slice(), note: path }
    this.host.noteAsked(path)
    // An answer is kept for the same question to the same agent about the same note as it is now (its saved time, read here, when it is
    // asked); with a selection the selection is part of the question. Only the first question of a conversation: a follow-up means
    // something only after what was said before it, so it is never kept or answered from the cache.
    const mtime = this.host.noteMtime(path)
    const first = this.turns.length === 0 && this.handoff === undefined && !this.resumed
    if (first && msg.images.length === 0 && mtime !== undefined) {
      msg.cache = { key: sel === '' ? question : `${question}\n[selected text]\n${sel}`, path, mtime }
      const hit = this.host.cachedAnswer(msg.cache.key, path, mtime, this.agentId)
      if (hit !== undefined) {
        this.cached(msg, hit)
        return
      }
    }
    await this.deliver(msg, { composer: true, echo: true })
  }

  // A file of the vault as a path on disk.
  private absolute(path: string): string {
    const adapter = this.app.vault.adapter
    return adapter instanceof FileSystemAdapter ? adapter.getFullPath(path) : path
  }

  // The selection in an open editor of that note, if any (the chat itself has the focus, so the active view is no help).
  private selection(path: string): string {
    let found = ''
    this.app.workspace.iterateAllLeaves(leaf => {
      const v = leaf.view
      if (found === '' && v instanceof MarkdownView && v.file?.path === path && v.getMode() === 'source') found = v.editor.getSelection()
    })
    return found
  }

  private cached(m: Msg, answer: string): void {
    if (m.note !== undefined && this.aim?.path === m.note) this.aim = undefined
    this.userBubble(m)
    this.turns.push({ role: 'user', text: m.shown }, { role: 'agent', text: answer })
    // The agent never saw this question or its answer: the next message takes them along.
    const context = cachedHandoff(m.text, answer)
    this.handoff = context
    const box = this.turnBox().createDiv({ cls: 'lgc-chat-cached' })
    const head = box.createDiv({ cls: 'lgc-chat-cached-head' })
    head.createSpan({ cls: 'lgc-chat-tag', text: 'cached answer' })
    this.btn(head, 'Ask again', async () => {
      // Straight after the hit (the cached pair is still the last two turns): the pair goes, so the question is a first question again
      // and its fresh answer replaces the kept one. Later on it is a follow-up like any other.
      const pair = this.turns.slice(-2)
      const drop = this.handoff === context && !this.busy && !this.sending && !this.starting
      if (drop) {
        this.handoff = undefined
        this.turns.splice(-2, 2)
      }
      const went = await this.deliver(m, { composer: false, echo: true })
      // The message did not go (no session, the cap said no, the send failed) and the card is still on the page (no new chat since): the
      // pair and its hand-off come back for the next message.
      if (drop && !went && box.isConnected) {
        this.turns.push(...pair)
        this.handoff ??= context
      }
    })
    const body = box.createDiv({ cls: 'lgc-chat-agent markdown-rendered' })
    this.paint({ el: body, raw: answer, md: true, timer: undefined, upTo: 0, tail: [] })
    this.input.value = ''
    this.suggest()
    this.input.focus()
  }

  // ---- The input: text, slash commands, pictures

  private buildComposer(root: HTMLElement): void {
    const box = root.createDiv({ cls: 'lgc-chat-compose' })
    this.thumbsEl = box.createDiv({ cls: 'lgc-chat-thumbs' })
    this.cmdEl = box.createDiv({ cls: 'lgc-chat-cmds', attr: { role: 'group', 'aria-label': 'Command suggestions' } })
    this.cmdEl.addEventListener('keydown', e => this.cmdKey(e))
    this.input = box.createEl('textarea', {
      cls: 'lgc-chat-input',
      placeholder: 'Message. Enter sends, Shift+Enter adds a line.',
      attr: { rows: 3, 'aria-label': 'Message' },
    })
    this.input.addEventListener('keydown', e => this.key(e))
    this.input.addEventListener('input', () => this.suggest())
    this.input.addEventListener('paste', e => {
      const files = Array.from(e.clipboardData?.files ?? []).filter(f => f.type.startsWith('image/'))
      if (files.length === 0) return
      e.preventDefault()
      this.run(() => this.attach(files))
    })
    const actions = box.createDiv({ cls: 'lean-gate-actions' })
    this.sendBtn = this.btn(actions, 'Send', () => this.submit(), 'mod-cta')
    this.btn(actions, 'Ask about this note', () => this.askNote())
  }

  private key(e: KeyboardEvent): void {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
      e.preventDefault()
      this.run(() => this.submit())
      return
    }
    const first = this.cmdEl.firstElementChild
    if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && first instanceof HTMLElement) {
      e.preventDefault()
      first.focus()
    }
  }

  // Arrows move through the suggestions, Escape goes back to the input; Enter and Space press the focused one (they are buttons).
  private cmdKey(e: KeyboardEvent): void {
    const now = document.activeElement
    if (e.key === 'Escape') {
      e.preventDefault()
      this.input.focus()
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      const next = e.key === 'ArrowDown' ? now?.nextElementSibling : now?.previousElementSibling
      if (next instanceof HTMLElement) next.focus()
      else if (e.key === 'ArrowUp') this.input.focus()
    }
  }

  // Slash commands the agent offers, while the first word is being typed.
  private suggest(): void {
    this.cmdEl.empty()
    const typing = /^\/(\S*)$/.exec(this.input.value)
    if (typing === null) return
    const word = (typing[1] ?? '').toLowerCase()
    // The agent's command names have no slash: it is added here.
    for (const c of this.commands.filter(x => x.name.toLowerCase().startsWith(word)).slice(0, 8)) {
      const b = this.cmdEl.createEl('button', { cls: 'lgc-chat-cmd' })
      b.createSpan({ cls: 'lgc-chat-cmd-name', text: `/${c.name}` })
      b.createSpan({ cls: 'lean-gate-muted', text: [c.hint, c.description].filter(Boolean).join(' ') })
      b.addEventListener('click', () => {
        this.input.value = `/${c.name} `
        this.suggest()
        this.input.focus()
      })
    }
  }

  private async attach(files: File[]): Promise<void> {
    const chat = await this.ensure()
    if (chat === undefined) return
    if (!chat.caps.images) {
      this.say(`${this.agentName()} does not take images.`)
      return
    }
    try {
      for (const f of files) {
        if (this.images.length >= MAX_IMAGES) {
          this.say(`At most ${MAX_IMAGES} images go with one message.`)
          break
        }
        this.images.push(await shrink(f))
      }
    } finally {
      this.drawThumbs()
    }
  }

  private drawThumbs(): void {
    this.thumbsEl.empty()
    this.images.forEach((a, i) => {
      const box = this.thumbsEl.createDiv({ cls: 'lgc-chat-thumb-box' })
      box.createEl('img', { cls: 'lgc-chat-thumb', attr: { src: dataUrl(a), alt: `Attached image ${i + 1}` } })
      const x = box.createEl('button', { cls: 'lgc-chat-thumb-x', attr: { 'aria-label': `Remove image ${i + 1}` } })
      setIcon(x, 'x')
      x.addEventListener('click', () => {
        this.images.splice(i, 1)
        this.drawThumbs()
        this.input.focus()
      })
    })
  }

  // Pictures from outside Obsidian are attached; a file dragged from Obsidian's file list goes in as its path only.
  private wireDrops(root: HTMLElement): void {
    const wants = (e: DragEvent): boolean => (e.dataTransfer?.types.includes('Files') ?? false) || this.dragged().length > 0
    root.addEventListener('dragover', e => {
      if (!wants(e)) return
      e.preventDefault()
      e.stopPropagation()
      root.addClass('is-drop')
    })
    root.addEventListener('dragleave', e => {
      if (!(e.relatedTarget instanceof Node) || !root.contains(e.relatedTarget)) root.removeClass('is-drop')
    })
    root.addEventListener('drop', e => {
      root.removeClass('is-drop')
      const outside = Array.from(e.dataTransfer?.files ?? [])
      const pictures = outside.filter(f => f.type.startsWith('image/'))
      const vault = this.dragged()
      if (pictures.length === 0 && vault.length === 0 && outside.length === 0) return
      e.preventDefault()
      e.stopPropagation()
      if (pictures.length > 0) this.run(() => this.attach(pictures))
      else if (vault.length > 0) this.insert(vault.map(f => this.absolute(f.path)).join('\n'))
      else this.say('Only pictures can be attached. Drag a note from the file list to send its path.')
    })
  }

  // What is being dragged from Obsidian's file list is kept inside the app and is not in the typings, so it is read with care.
  private dragged(): TFile[] {
    const held: unknown = (this.app as unknown as { dragManager?: { draggable?: unknown } }).dragManager?.draggable
    if (typeof held !== 'object' || held === null) return []
    const { type, file, files } = held as { type?: unknown; file?: unknown; files?: unknown }
    const list: unknown[] = type === 'file' ? [file] : type === 'files' && Array.isArray(files) ? (files as unknown[]) : []
    return list.filter((f): f is TFile => f instanceof TFile)
  }

  private insert(text: string): void {
    this.input.setRangeText(text, this.input.selectionStart, this.input.selectionEnd, 'end')
    this.input.focus()
    this.suggest()
  }

  // ---- Small helpers

  // A button that starts async work: a failure is shown on the status line, never lost.
  private btn(parent: HTMLElement, label: string, click: Click, cls?: string): HTMLButtonElement {
    const b = parent.createEl('button', { text: label })
    if (cls !== undefined) b.addClass(cls)
    b.addEventListener('click', () => this.run(click))
    return b
  }

  private run(work: Click): void {
    void (async () => {
      try {
        await work()
      } catch (error) {
        this.say(plain(error), true)
      }
    })()
  }

  // The line under the header: read out when it changes; an error is red and also says so in words.
  private say(text: string, bad = false): void {
    this.noteEl.setText(text)
    this.noteEl.toggleClass('is-error', bad)
  }

  // A line in the conversation itself (a new session, a stop, an error), which stays.
  private note(text: string, bad = false): void {
    this.list.createDiv({ cls: bad ? 'lean-gate-muted lgc-chat-system is-error' : 'lean-gate-muted lgc-chat-system', text })
    this.pin()
  }

  private showEmpty(): void {
    this.emptyEl = this.list.createDiv({ cls: 'lean-gate-muted lgc-chat-empty', text: 'Ask anything.' })
  }

  // Follows the newest text, unless the owner has scrolled up to read.
  private pin(force = false): void {
    if (force) this.stick = true
    if (this.pinning) return
    this.pinning = true
    window.requestAnimationFrame(() => {
      this.pinning = false
      if (this.stick) this.list.scrollTop = this.list.scrollHeight
    })
  }
}
