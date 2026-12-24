// One chat: its own element with the conversation and its cards, the task list, the composer and the settings under it (plan C1 to C17,
// 5.0 E11 and E12). The pane (chat-view.ts) makes one for each open chat, shows one at a time and keeps the others running. What needs
// the plugin comes through ChatHost. Text from the agent, a tool or a note is untrusted: it is set as text, or parsed by parseMd() and
// drawn with elements and text nodes only, never as HTML and never through Obsidian's Markdown renderer (whose code block processors
// would run what the agent wrote).
import { existsSync } from 'fs'
import { FileSystemAdapter, MarkdownView, TFile, setIcon, type App } from 'obsidian'
import { normalize as nativePath } from 'path'

import grillSkill from '../skills/grill/SKILL.md'
import auditSkill from '../skills/ponytail-audit/SKILL.md'
import reviewSkill from '../skills/ponytail-review/SKILL.md'
import ponytailSkill from '../skills/ponytail/SKILL.md'

import { armRows } from './arm'
import { TaskList, askCard, confirmCard, diffView, questionCard, type Card, type Opener } from './chat-cards'
import { insideRoot, normalize } from './chat-map'
import { CodeBlocks } from './code-view'
import { askedWords, countWords, keptLine } from './dock'
import type { Attachment, Chat, ChatAgent, ChatEvent, ChatHost, ChatInfo, ChatState, ConfigOption, ConfirmSpec, ConversationApi, FileChange, Limit, Limits, OpenOptions, Pool, Turn } from './chat-types'
import { LEVELS, LeanChat, asOf, cacheable, cachedHandoff, costLine, dataUrl, finishedUpTo, fitSize, given, goneModel, isLevel, limitLine, limitWarning, mayChange, num, ownWords, parseMd, plain, poolFor, safeUrl, sentEntry, skillOf, statusOf, stopWords, until, withWords, type Inline, type MdBlock, type Part, type Skill, type SkillName } from './chat-view-parts'
import { nextPreferred, prefKey } from './host-parts'
import { clip, oneLine } from './lean'
import { money } from './ledger'
import { MAX_QUEUE_TEXT, Queue, queueLosses, toSaved, type NewQueued, type Queued } from './queue'
import { QueueView, type QueueActions } from './queue-view'
import { showInFolder } from './run'
import type { RequestItem } from './home-model'
import { isAnswer, RequestCards, type RequestDesk, type Trouble } from './request-card'
import { RunningStrip } from './running-view'
import { folderName, sessionTitle } from './sessions'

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
  told?: boolean // lean-gate's own words (tell), drawn as such
}
interface Send {
  composer: boolean
  echo: boolean
  // A message of the queue: still() says whether it is to be sent after all, handed() that the agent took it.
  still?: () => boolean
  handed?: () => void
  from?: Queued
}
// sent: the agent took the prompt, whatever happens to the turn after. Not sent, with why: something is wrong, so the queue is held.
// Without why: taken back, or the chat closed.
type Delivery = { sent: true } | { sent: false; why?: string }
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
  changes: HTMLElement
  shown: FileChange[] // what the changes area shows, so an update with the same changes does not redraw (and fold) it again
  kids: HTMLElement
}
// A subagent's card: its name, state and last line, its steps folded.
interface AgentCard {
  el: HTMLElement
  name: HTMLElement
  state: HTMLElement
  last: HTMLElement
  count: HTMLElement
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
const COMMANDS_MS = 1_500 // the longest a first message waits to learn whether the agent has lean-gate's commands
// lean-gate's skills, bundled as text: the commands every chat offers (E15).
const SKILLS: Record<SkillName, Skill> = { ponytail: skillOf(ponytailSkill), 'ponytail-review': skillOf(reviewSkill), 'ponytail-audit': skillOf(auditSkill), grill: skillOf(grillSkill) }
const BUSY_WORDS = 'Wait for the answer, or press Stop.'
const PLACEHOLDER = 'Message. Enter sends, Shift+Enter adds a line.'
const QUEUES = 'Message. Enter queues it, Shift+Enter adds a line.'
// Why a queue is held, as its line says.
const STOPPED = 'You pressed Stop.'
const NOT_WELL = 'The turn did not end normally.'
const STAYS_HELD = 'The queued messages stay held: press Send queue to send them.'
const MAYBE_SENT = 'The first message may have been sent already: use Send now or Remove on it.'

// What a queued message is when it goes: a note's lines first, then the words.
const msgOf = (i: Queued): Msg => ({
  text: i.context === undefined ? i.text : `${i.context}\n\n${i.text}`,
  shown: i.text,
  images: i.images.slice(),
  ...(i.note === undefined ? {} : { note: i.note }),
  ...(i.told === true ? { told: true } : {}),
})
const HEADINGS = ['h1', 'h2', 'h3', 'h4', 'h5', 'h6'] as const
// The settings an agent offers are drawn in this order of category; the rest follow in the order the agent gave them.
const CONFIG_ORDER = ['model', 'thought_level', 'speed']
// These stay in the row under the composer; the rest are behind More.
const IN_ROW = new Set(['model', 'thought_level', 'mode'])

// A small menu as a chip: its words are the value in use, and the native select lies over it unseen, so it opens, reads out and works
// with the keyboard as any select does. shown() puts the chosen value's words on the chip.
function chip(parent: HTMLElement, name: string): HTMLSelectElement {
  const box = parent.createDiv({ cls: 'lgc-chip', attr: { title: name } })
  box.createSpan({ cls: 'lgc-chip-text', attr: { 'aria-hidden': 'true' } })
  return box.createEl('select', { attr: { 'aria-label': name } })
}
function shown(sel: HTMLSelectElement): void {
  const words = sel.selectedOptions[0]?.text ?? ''
  sel.previousElementSibling?.setText(words)
  sel.parentElement?.setAttribute('title', `${sel.getAttribute('aria-label') ?? ''}: ${words}`)
  sel.parentElement?.toggleClass('is-disabled', sel.disabled)
}
// A topic that already starts with the time and date of the session title format is kept as it is.
const TITLED = /^\d\d:\d\d \d\d-\d\d-\d{4} /
// Vault files Obsidian shows itself. Any other is only shown in its folder: opening it with the system's program could run it.
const SHOWN = new Set(['md', 'canvas', 'base', 'pdf', 'png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'svg', 'avif', 'mp3', 'wav', 'm4a', 'ogg', 'flac', 'webm', 'mp4', 'mov', 'mkv', 'ogv', '3gp'])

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

const sameChanges = (a: readonly FileChange[], b: readonly FileChange[]): boolean =>
  a.length === b.length && a.every((c, i) => c.path === b[i]?.path && c.before === b[i]?.before && c.after === b[i]?.after)

export class Conversation implements ConversationApi {
  readonly key: string
  readonly el: HTMLElement
  private readonly app: App
  private readonly host: ChatHost
  private closed = false
  private gen = 0

  // The session: which chat agent and pool the next turn uses, where it works, and what was said (kept for a hand-off on a switch).
  private chat: Chat | undefined
  private off: (() => void) | undefined
  private readonly offLimits: () => void
  private readonly ticker: number
  private agentId = ''
  private pool: Pool = 'account'
  private want: Pool = 'account' // the setting or the owner's last pick, kept while an agent that does not offer it is used
  private cwd = ''
  private sessionId = ''
  // busy: a turn runs, as the engine says ('busy' events), whoever sent it. sending: this chat is sending a message of its own.
  private busy = false
  private sending = false
  // A tool call of the running turn may have changed a file, so its answer is not kept in the answer cache.
  private changed = false
  // How many turns have begun (busy true from the engine), so deliver can tell whether its prompt was taken.
  private begun = 0
  private starting = false
  private next: { agentId: string; pool: Pool } | undefined // what the start under way will use: a message typed now goes there
  private resuming = false // the start under way reopens a saved session
  // The start in progress, true when it worked (never fails: what went wrong is shown and kept in `again`), so a message typed meanwhile
  // waits for it.
  private starts: Promise<boolean> = Promise.resolve(true)
  // Pictures being read in: true once each of them is attached. A message sent meanwhile waits, and stays when one is missing.
  private attaching: Promise<boolean> | undefined
  // What failed to start and with which options, for the Retry button and for the next message, which tries again.
  private again: { o: Start; keep: boolean } | undefined
  private resumed = false
  private stopped = false // the chat agent's program ended; the next message starts a new session
  // A price came in this program (the first one after a resume may over-count, costLine).
  private priced = false
  private turnPriced = false
  private toldUnpriced = false // said once in a chat: an API turn came without a price
  // The note (and the text selected in it) the plugin's command or menu asked about: they go with the next question typed.
  private aim: { path: string; selection: string } | undefined
  private turns: Turn[] = []
  private turnStart = 0
  private handoff: string | undefined
  private saved: SavedRow | undefined
  private last: Msg | undefined
  private refused: Msg | undefined
  private answer = ''
  // The agent's messages: `current` is the one being written, `whole` the last one known to be complete (lastAnswer()).
  private current = { id: '', text: '' }
  private whole = ''
  // The answer cache entry of the running turn, decided when it was sent: the agent that answers it, and only for a first question.
  private pending: (NonNullable<Msg['cache']> & { agent: string }) | undefined
  private lastId = ''
  private commands: Cmd[] = []
  private commandsKnown = false
  private commandsCame: Promise<void> = Promise.resolve()
  private gotCommands: () => void = () => undefined
  private lean: LeanChat // the ponytail level of this chat and what goes with its messages (E15)
  private claudeCode = '' // Claude Code's version, once the agent says it (E16)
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

  // ---- The queue (queue.ts): what waits to be sent, kept on disk under `home` ('' while there is no session that can be reopened)
  private readonly queue = new Queue()
  private queueView!: QueueView
  private home = ''
  // What a send under way has taken from the box, which holds it until the agent takes the message.
  private claim: { draft: string; images: Attachment[] } | undefined
  private pumpTimer: number | undefined
  // The turn that runs or ran last: how it ended decides whether the next queued message goes.
  private running = false
  private judge = false // a turn ended and the queue has not looked at how yet
  private ending: string | undefined
  private stopAsked = false
  private steered = false // a message was put into it
  private turnFrom: Queued | undefined // the queued message it was started by
  private refusedId: string | undefined // that message, refused for a limit and back in the queue
  private readonly queueActions: QueueActions = {
    edit: id => {
      const can = this.queue.startEdit(id)
      if (can) this.queueChanged()
      return can
    },
    save: text => {
      const why = this.queue.saveEdit(text)
      if (why === undefined) this.queueChanged()
      else this.say(why, true)
      return why === undefined
    },
    cancel: () => {
      this.queue.endEdit()
      this.queueChanged()
    },
    remove: id => {
      this.queue.remove(id)
      this.queueChanged()
      this.say('Removed from the queue.')
    },
    sendNow: id => this.run(() => this.sendNow(id)),
    release: () => {
      this.queue.release()
      this.queueChanged()
      if (this.busy) this.say('The queue goes on after this turn.')
    },
    leave: () => this.input.focus(),
  }

  // What the pane reads about this chat (info()).
  private givenTitle: string | undefined
  private title = ''
  private parent: string | undefined
  private broke = false // the last turn ended in an error or at a limit
  private lastActivity = Date.now()
  private told = ''
  private readonly infoListeners = new Set<(i: ChatInfo) => void>()
  // The cards waiting for the owner, by id: calling one closes it, saying what became of it. askedAt: when each was asked, oldest first.
  private readonly waiting = new Map<string, (said: string) => void>()
  private readonly askedAt = new Map<string, number>()
  private seq = 0
  private requestCards: RequestCards | undefined

  // What is drawn.
  private agentSel: HTMLSelectElement = createEl('select')
  private poolEl: HTMLElement = createDiv()
  private modeSel: HTMLSelectElement = createEl('select')
  private configEl: HTMLElement = createDiv() // model and effort, in the row
  private moreEl: HTMLElement = createDiv() // the other settings, behind More
  private costHead: HTMLElement = createDiv()
  private workEl: HTMLElement = createDiv()
  private stopBtn: HTMLButtonElement = createEl('button')
  private infoEl: HTMLElement = createDiv()
  private limitsBtn: HTMLButtonElement = createEl('button')
  private spentEl: HTMLElement = createSpan()
  private limitsEl: HTMLElement = createDiv()
  private warnEl: HTMLElement = createDiv()
  private errorEl: HTMLElement = createDiv()
  private noteEl: HTMLElement = createDiv()
  private retryEl: HTMLElement = createDiv()
  private tasks!: TaskList
  private needEl: HTMLElement = createDiv()
  private countEl: HTMLElement = createDiv() // how many cards wait, when more than one does
  private disarm: () => void = () => undefined // takes off the guard of the cards' and the queue's buttons (arm.ts)
  private newsEl: HTMLElement = createDiv() // read out when a card is asked
  private runEl: HTMLElement = createDiv()
  private strip!: RunningStrip // what this chat started, in runEl (G7)
  private queueEl: HTMLElement = createDiv()
  private list: HTMLElement = createDiv()
  private emptyEl: HTMLElement = createDiv()
  private thumbsEl: HTMLElement = createDiv()
  private cmdEl: HTMLElement = createDiv()
  private input: HTMLTextAreaElement = createEl('textarea')
  private sendBtn: HTMLButtonElement = createEl('button')
  private paidEl: HTMLElement = createSpan() // 'API, paid', beside Send
  private leanSel: HTMLSelectElement = createEl('select')
  private grillBtn: HTMLButtonElement = createEl('button')
  private turnEl: HTMLElement | undefined
  private costRow: HTMLElement | undefined
  private stick = true
  private scrolledAt = 0 // when the list last followed the newest text
  private pinning: Window | undefined // the window whose next frame scrolls the list
  private readonly entries = new Map<string, Entry>()
  private readonly tools = new Map<string, ToolRow>()
  private readonly cards = new Map<string, AgentCard>()
  private codes: CodeBlocks | undefined // the buttons of the code blocks, from the first one drawn
  private readonly drawn = new WeakMap<Node, string>() // the block each node of the agent's text was drawn from

  // Opening a changed file from a diff or a permission card.
  private readonly opener: Opener = {
    label: path => {
      const local = this.vaultPath(path)
      return local === undefined || this.onDiskOnly(local) ? 'Show in folder' : 'Open file'
    },
    open: path => this.run(() => this.openFile(path)),
  }

  constructor(app: App, host: ChatHost, parent: HTMLElement, key: string) {
    this.app = app
    this.host = host
    this.key = key
    this.el = parent.createDiv({ cls: 'lgc-chat' })
    this.lean = new LeanChat(host.workStyle(), SKILLS)
    this.build()
    // What the list of running things asks of this chat: an agent's card, and to stop one.
    host.running.attach(key, {
      openAgent: card => this.showCard(card),
      stopAgent: session => this.chat?.stopChild?.(session) ?? Promise.resolve(),
    })
    this.defaults()
    this.limits = host.limits()
    this.offLimits = host.onLimits(l => {
      if (l.agent === this.agentId) this.setLimits(l)
    })
    this.ticker = window.setInterval(() => this.tick(), TICK_MS)
    this.drawLimits()
    this.drawBusy()
    this.drawMode()
    if (this.enabled().length === 0) this.say('No chat agent is enabled. Turn one on in the lean-gate settings.', true)
  }

  // The chat agent and pool of the settings, which a new chat starts with.
  private defaults(): void {
    const agents = this.enabled()
    const first = agents.find(a => a.id === this.host.defaultAgentId()) ?? agents[0]
    this.agentId = first?.id ?? ''
    this.want = this.host.defaultPool()
    this.pool = first === undefined ? 'account' : poolFor(first, this.want)
  }

  // ---- What the pane and the plugin call (ConversationApi)

  info(): ChatInfo {
    return {
      key: this.key,
      ...(this.sessionId === '' ? {} : { sessionId: this.sessionId }),
      title: this.givenTitle ?? (this.title === '' ? 'New chat' : this.title),
      agentId: this.agentId,
      pool: this.pool,
      cwd: this.cwd,
      state: this.state(),
      lastActivity: this.lastActivity,
      ...(this.parent === undefined ? {} : { parent: this.parent }),
      ...(this.queue.items.length === 0 ? {} : { queued: this.queue.items.length }),
      ...(this.broke ? { failed: true } : {}),
      ...(this.askedAt.size === 0 ? {} : { waitingSince: this.askedAt.values().next().value }),
    }
  }

  onInfo(listener: (i: ChatInfo) => void): () => void {
    this.infoListeners.add(listener)
    return () => {
      this.infoListeners.delete(listener)
    }
  }

  // Starts a session now (a new chat, or a session picked from the list), and sends the first message when one is given. A failure is
  // told in the chat, not thrown. The chat that was here goes first: when the new one cannot start (no key, the window about paying was
  // cancelled), the next message must not go to the old one, which may be paid from the other pool.
  async startWith(o: OpenOptions): Promise<void> {
    const runs = this.host.running.closing(this.key)
    // A queue with no saved session yet stays in this pane (leave), so opening another chat loses none of it.
    const lost = this.home === '' ? runs : this.closing()
    if (this.busy || this.sending || lost.length > 0) {
      const go = await this.host.confirm(
        lost.length === 0
          ? { title: 'Stop the running turn?', lines: ['The agent is still working. Opening another chat here ends this turn and clears the conversation.'], yes: 'Stop and open' }
          : { title: 'Open another chat here?', lines: ['It ends the chat that is here, which would lose:', ...lost], yes: runs.length > 0 ? 'Stop them and open' : 'Open anyway', no: 'Keep the chat open' },
      )
      if (!go) return
    }
    if (o.title !== undefined && o.title !== '') this.givenTitle = o.title
    if (o.parent !== undefined) this.parent = o.parent
    this.report()
    try {
      this.agentFor(o.agentId)
      this.leave()
      await this.begin({ agentId: o.agentId, pool: o.pool, cwd: o.cwd, resume: o.resume }, false)
    } catch (error) {
      this.say(plain(error), true)
      // What was to be sent stays in the box.
      if (o.prompt !== undefined) this.input.value = o.prompt
      return
    }
    const prompt = o.prompt
    if (prompt !== undefined && prompt !== '') this.run(() => this.send(prompt))
  }

  // The chat that was here ends, before another one is started in its place.
  private leave(): void {
    this.off?.()
    this.off = undefined
    this.chat?.close()
    this.chat = undefined
    this.sessionId = ''
    this.busy = false
    this.closeCards('Closed: a new session started.')
    this.mode = ''
    this.modes = []
    this.config = []
    this.drawMode()
    // What waits stays with its session and comes back with it; with no saved session yet it stays here, held.
    if (this.home === '') this.holdQueue('These were queued before this chat was opened.')
    else {
      this.queue.clear()
      this.home = ''
      this.drawQueue()
    }
  }

  async send(text: string): Promise<void> {
    const typed = text.trim()
    if (this.closed || typed === '') return
    if (this.mustQueue()) {
      this.enqueue({ text: typed, images: [] })
      return
    }
    await this.deliver({ text: typed, shown: typed, images: [] }, { composer: false, echo: true })
  }

  // lean-gate's own words (after the owner answered a request): now when the chat is idle, also past a held queue, else as the next turn,
  // or held with the queue when the turn that runs does not end well.
  tell(text: string): Promise<void> {
    // With no agent to take them they would start a session of their own.
    if (this.closed || this.stopped) return Promise.reject(new Error('The chat agent had stopped.'))
    const words = text.trim()
    if (words !== '') {
      this.queue.tell(clip(words, MAX_QUEUE_TEXT))
      this.queueChanged()
    }
    return Promise.resolve()
  }

  // "Ask about this note" from the plugin's command and menus: the note, and the text selected in it, go with the question typed next.
  async askAbout(path: string, selection = ''): Promise<void> {
    this.aim = { path, selection }
    this.say(`${selection === '' ? 'This note goes' : 'This note and the selected text go'} with your next question. Type it, then press Enter.`)
    this.input.focus()
  }

  // A yes or no card from the plugin (a new site, a side session). Undefined when it closes without an answer (Stop, the chat ends).
  confirm(o: ConfirmSpec): Promise<boolean | undefined> {
    if (this.closed) return Promise.resolve(undefined)
    const id = `confirm-${++this.seq}`
    return new Promise(resolve => {
      let done: (said?: string) => void = () => undefined
      let answered = false
      const answer = (yes: boolean | undefined, said?: string): void => {
        if (answered) return
        answered = true
        done(said)
        resolve(yes)
      }
      done = this.wait(id, confirmCard(this.needEl, o, answer), () => answer(undefined))
    })
  }

  // The lean-gate requests this chat's agent filed, on cards above the input until answered (G11). True when the chat now needs you
  // for nothing but them, so they are not counted twice.
  showRequests(all: readonly RequestItem[], desk: RequestDesk, trouble?: Trouble): boolean {
    if (this.closed) return false
    this.requestCards ??= new RequestCards({
      slot: this.needEl,
      session: () => this.sessionId,
      folder: () => this.cwd,
      wait: (id, card) => this.wait(id, card),
      note: (text, bad) => this.note(text, bad),
    })
    this.requestCards.show(all, desk, trouble)
    return this.waiting.size > 0 && Array.from(this.waiting.keys()).every(id => id.startsWith('request:'))
  }

  lastAnswer(): string {
    return this.whole.trim()
  }

  closing(): string[] {
    return [...this.host.running.closing(this.key), ...this.queueLoss()]
  }

  // The session starts early, so the model and effort pickers and the limit bars are there before the first message (starting a session
  // costs no tokens, and it reaches the session list only with the first message). Only when no window would ask anything (the folder is
  // known without asking, and the pool is Account, which needs no yes) and nothing was tried yet: otherwise the first message starts it.
  // Nothing was picked here yet either, so the settings are read again: they may have changed since the pane was opened.
  // With keep: the page is empty anyway, and a note "Ask about this note" set meanwhile stays for the question typed next.
  warm(): void {
    if (this.closed || this.chat !== undefined || this.starting || this.again !== undefined || this.turns.length > 0 || this.enabled().length === 0) return
    if (!this.stopped) this.defaults()
    this.drawBusy()
    this.drawLimits()
    if (this.pool !== 'account') {
      const api = this.host.apiAllowed(this.agentId)
      if (!api.ok) this.say(api.why ?? 'API turns are not allowed right now.', true)
      return
    }
    const cwd = given(this.cwd) ?? given(this.host.projectFolder(this.host.noteOpen()))
    if (cwd === undefined) return
    this.run(() => this.begin({ cwd }, true))
  }

  show(focus = true): void {
    this.el.removeClass('lgc-chat-hidden')
    this.pin(true)
    this.strip.show()
    if (focus) this.input.focus()
  }

  // At once: by the next frame the browser has moved the list itself, and that reads as the owner having scrolled up.
  fit(): void {
    this.toEnd()
  }

  hide(): void {
    this.el.addClass('lgc-chat-hidden')
    this.strip.hide()
  }

  dispose(): void {
    if (this.closed) return
    this.closed = true
    this.gen++
    this.off?.()
    this.offLimits()
    this.closeCards('Closed.')
    this.codes?.dispose()
    this.requestCards?.dispose()
    this.disarm()
    this.chat?.close()
    this.chat = undefined
    this.strip.dispose()
    this.host.running.detach(this.key)
    this.host.releaseTools(this.key)
    window.clearInterval(this.ticker)
    window.clearTimeout(this.pumpTimer)
    for (const en of this.entries.values()) window.clearTimeout(en.timer)
    this.el.remove()
    this.report()
    this.infoListeners.clear()
  }

  // ---- What the pane is told about this chat

  private state(): ChatState {
    if (this.closed) return 'ended'
    // A card can wait in a chat whose agent stopped (a request, G11): it still needs the owner.
    if (this.waiting.size > 0) return 'needs-you'
    if (this.stopped) return 'ended'
    const used = this.turns.length > 0 || this.resumed || this.queue.items.length > 0
    if (this.busy || this.sending || (this.starting && (used || this.resuming))) return 'working'
    return used ? 'idle' : 'new'
  }

  private report(): void {
    const i = this.info()
    const now = JSON.stringify([i.state, i.title, i.sessionId, i.agentId, i.pool, i.cwd, i.parent, i.queued, i.waitingSince])
    if (now === this.told) return
    this.told = now
    for (const listener of [...this.infoListeners]) listener(i)
  }

  // ---- Cards that wait for the owner

  // The card is pinned above the input, oldest on top, until it is answered; a line stays in the conversation where it was asked. The
  // returned function is for an answered card: the card goes, and the line says what became of it. With keep the card stays (a request
  // that runs, or shows how it ended): it waits no more, and a later call says more. Nothing here takes the focus.
  private wait(id: string, card: Card, cancelled: () => void = () => undefined): (said?: string, keep?: boolean) => void {
    if (card.el.parentElement !== this.needEl) this.needEl.appendChild(card.el)
    const asked = card.asked ?? askedWords(card.el.querySelector('.lgc-card-title')?.textContent ?? card.el.getAttribute('aria-label') ?? 'A request')
    const line = this.turnBox().createDiv({ cls: 'lean-gate-muted lgc-chat-asked' })
    let open = true
    let kept = false
    const done = (said = '', keep = false): void => {
      if (!open && !kept) return
      kept = keep
      line.setText(keptLine(asked, said))
      if (!keep) card.el.remove()
      if (!open) return
      open = false
      this.waiting.delete(id)
      this.askedAt.delete(id)
      this.needEl.scrollTop = 0 // the oldest that is left, from its top
      this.countEl.setText(countWords(this.waiting.size))
      this.report()
      this.pin()
    }
    this.waiting.set(id, said => {
      card.close(said)
      done(said)
      cancelled()
    })
    this.askedAt.set(id, Date.now())
    this.countEl.setText(countWords(this.waiting.size))
    this.newsEl.setText(`Waiting for you: ${asked}`)
    this.lastActivity = Date.now()
    this.report()
    // The dock takes room from the conversation: its last lines stay in sight.
    this.pin()
    return done
  }

  // A lean-gate request is not the agent's question: a Stop, a failed turn or a new session does not answer it (request-card.ts).
  private closeCards(said: string): void {
    for (const [id, close] of [...this.waiting]) if (!id.startsWith('request:')) close(said)
  }

  // ---- The chat's parts: above the conversation only what needs attention, under it the tasks and the composer with its row of settings

  private build(): void {
    const root = this.el
    this.errorEl = root.createDiv({ cls: 'lean-gate-note is-error', attr: { role: 'alert' } })
    this.retryEl = root.createDiv({ cls: 'lgc-chat-retry' })
    this.warnEl = root.createDiv({ cls: 'lgc-chat-warn', attr: { role: 'status' } })
    this.list = root.createDiv({ cls: 'lgc-chat-list', attr: { role: 'log', 'aria-live': 'polite', 'aria-label': 'Conversation', tabindex: 0 } })
    this.list.addEventListener('scroll', () => {
      this.stick = this.list.scrollHeight - this.list.scrollTop - this.list.clientHeight < 48
    })
    this.tasks = new TaskList(root)
    this.showEmpty()
    // Above the input, in this order: what waits for the owner, what runs, what is queued. Each slot is hidden while it is empty.
    const dock = root.createDiv({ cls: 'lgc-dock' })
    this.countEl = dock.createDiv({ cls: 'lgc-dock-count' })
    this.needEl = dock.createDiv({ cls: 'lgc-dock-need' })
    const cards = armRows(this.needEl, '.lean-gate-actions', '.lgc-card')
    this.runEl = dock.createDiv({ cls: 'lgc-dock-run' })
    this.strip = new RunningStrip(this.runEl, this.host.running, this.key)
    this.queueEl = dock.createDiv({ cls: 'lgc-dock-queue' })
    this.queueView = new QueueView(this.queueEl, this.queueActions)
    // A queued message that goes out can move the rows after it: a click meant for one of them must not press another's Send now.
    const queued = armRows(this.queueEl, '.lean-gate-actions', '.lgc-queue-item')
    this.disarm = () => {
      cards()
      queued()
    }
    this.newsEl = root.createDiv({ cls: 'lgc-sr', attr: { role: 'status', 'aria-live': 'polite' } })
    this.buildComposer(root)
    this.wireDrops(root)
  }

  // Under the composer: the agent, model, effort and mode as small menus in one row; then the limits in one line (which opens the bars)
  // and More (which opens the rest: account or API, the other settings, what the next turn costs, the folder).
  private buildSettings(box: HTMLElement): void {
    const row = box.createDiv({ cls: 'lgc-chat-chips' })
    this.agentSel = chip(row, 'Chat agent')
    this.agentSel.addEventListener('change', () => this.run(() => this.switchTo({ agentId: this.agentSel.value })))
    this.configEl = row.createDiv({ cls: 'lgc-chat-config' })
    this.modeSel = chip(row, 'Mode')
    this.modeSel.addEventListener('change', () => this.run(() => this.setMode(this.modeSel.value)))
    const foot = box.createDiv({ cls: 'lgc-chat-foot' })
    this.limitsBtn = foot.createEl('button', { cls: 'lgc-chat-limits-line', attr: { type: 'button', 'aria-expanded': 'false' } })
    this.spentEl = foot.createSpan({ cls: 'lean-gate-muted' })
    const more = foot.createEl('button', { cls: 'lgc-chat-more', text: 'More', attr: { type: 'button', 'aria-expanded': 'false' } })
    const panel = box.createDiv({ cls: 'lgc-chat-panel lgc-chat-off', attr: { role: 'group', 'aria-label': 'More chat settings' } })
    this.poolEl = panel.createDiv({ cls: 'lgc-chat-pools', attr: { role: 'group', 'aria-label': 'Paid from' } })
    this.moreEl = panel.createDiv({ cls: 'lgc-chat-others' })
    // lean-gate's own two: the ponytail level of this chat, and grilling.
    const lean = panel.createDiv({ cls: 'lgc-chat-lean' })
    const level = lean.createEl('label', { cls: 'lgc-chat-cfg' })
    level.createSpan({ cls: 'lgc-chat-cfg-name', text: 'Ponytail' })
    this.leanSel = level.createEl('select', { cls: 'dropdown' })
    for (const l of LEVELS) this.leanSel.createEl('option', { text: l, value: l })
    this.leanSel.addEventListener('change', () => this.pickLevel(this.leanSel.value))
    this.grillBtn = this.btn(lean, 'Grill me', () => this.grill())
    this.infoEl = panel.createDiv({ cls: 'lean-gate-muted lgc-chat-info' })
    this.costHead = panel.createDiv({ cls: 'lean-gate-muted' })
    this.limitsEl = box.createDiv({ cls: 'lgc-limits-wrap lgc-chat-off' })
    this.discloses(more, panel)
    this.discloses(this.limitsBtn, this.limitsEl)
  }

  // A button that shows and hides its panel; Escape on either closes it and goes back to the button.
  private discloses(button: HTMLButtonElement, panel: HTMLElement): void {
    const set = (open: boolean): void => {
      panel.toggleClass('lgc-chat-off', !open)
      button.setAttribute('aria-expanded', String(open))
      this.pin()
    }
    button.addEventListener('click', () => set(button.getAttribute('aria-expanded') !== 'true'))
    for (const el of [button, panel]) {
      el.addEventListener('keydown', (e: KeyboardEvent) => {
        if (e.key !== 'Escape' || button.getAttribute('aria-expanded') !== 'true') return
        e.preventDefault()
        e.stopPropagation()
        set(false)
        button.focus()
      })
    }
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

  private syncSettings(): void {
    const agents = this.enabled()
    const { agentId, pool } = this.next ?? { agentId: this.agentId, pool: this.pool }
    const agent = agents.find(a => a.id === agentId)
    const lock = this.busy || this.sending || this.starting
    this.agentSel.empty()
    for (const a of agents) this.agentSel.createEl('option', { text: a.name, value: a.id })
    this.agentSel.value = agentId
    this.agentSel.disabled = lock || agents.length === 0
    shown(this.agentSel)
    const pools = agent?.pools ?? []
    this.poolEl.empty()
    this.poolEl.toggleClass('lgc-chat-off', pools.length < 2)
    const api: { ok: boolean; why?: string } = pools.includes('api') ? this.host.apiAllowed(agentId) : { ok: true }
    for (const p of pools) {
      const b = this.poolEl.createEl('button', { text: p === 'api' ? 'API' : 'Account', cls: 'lgc-chat-pool', attr: { 'aria-pressed': String(pool === p) } })
      if (p === 'api' && !api.ok) {
        b.setAttribute('aria-disabled', 'true')
        b.title = api.why ?? 'API turns are not allowed right now.'
      }
      b.disabled = lock
      b.addEventListener('click', () => this.run(() => this.pick(p)))
    }
    this.drawConfig(lock)
    this.leanSel.value = this.lean.level
    this.grillBtn.toggleClass('lgc-chat-off', this.lean.style.grill.when === 'off')
    this.infoEl.empty()
    const model = this.next === undefined ? this.modelName() : ''
    this.infoEl.createDiv({ text: `Next turn: ${pool === 'api' ? 'API (from credits)' : 'Account (on plan)'}${model === '' ? '' : `, model ${model}`}` })
    if (this.cwd !== '') this.infoEl.createDiv({ text: `Folder: ${folderName(this.cwd)}`, attr: { title: this.cwd } })
    if (pools.includes('api') && !api.ok) this.infoEl.createDiv({ text: `API is off: ${api.why ?? 'not allowed right now'}` })
    // Paid use is said beside Send whenever the next message goes out with the API key.
    const paid = pool === 'api'
    this.paidEl.toggleClass('lgc-chat-off', !paid)
    if (paid) this.sendBtn.setAttribute('aria-label', 'Send, API, paid')
    else this.sendBtn.removeAttribute('aria-label')
  }

  // Stop stands beside Send while a turn runs, and what is sent then is queued; the focus never stays on a button that goes.
  private drawBusy(): void {
    if (!this.busy && this.el.ownerDocument.activeElement === this.stopBtn) this.input.focus()
    this.stopBtn.toggleClass('lgc-chat-off', !this.busy)
    this.stopBtn.disabled = !this.busy
    this.list.setAttribute('aria-busy', String(this.busy))
    this.workEl.setText(this.starting ? 'Starting...' : this.busy ? 'Working...' : '')
    this.syncSettings()
    this.report()
    this.drawQueue()
    this.pumpSoon()
  }

  private setBusy(busy: boolean): void {
    this.busy = busy
    this.drawBusy()
  }

  private drawMode(): void {
    this.modeSel.empty()
    this.modeSel.parentElement?.toggleClass('lgc-chat-off', this.modes.length < 2)
    for (const m of this.modes) this.modeSel.createEl('option', { text: m, value: m })
    this.modeSel.value = this.mode
    shown(this.modeSel)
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

  // One small menu for each setting: the model and effort as chips in the row, the rest with their names behind More; disabled while a
  // turn runs. A mode setting is left to the mode chip while that one is drawn, so the mode is never there twice.
  private drawConfig(lock: boolean): void {
    const row = createDiv()
    const more = createDiv()
    for (const o of this.orderedConfig()) {
      if (o.category === 'mode' && this.modes.length >= 2) continue
      const inRow = IN_ROW.has(o.category ?? '')
      const name = clip(oneLine(o.name), 24)
      let sel: HTMLSelectElement
      if (inRow) sel = chip(row, name)
      else {
        const label = more.createEl('label', { cls: 'lgc-chat-cfg' })
        label.createSpan({ cls: 'lgc-chat-cfg-name', text: name })
        sel = label.createEl('select', { cls: 'dropdown' })
      }
      if (!o.values.some(v => v.id === o.current)) sel.createEl('option', { text: clip(oneLine(o.current), 60), value: o.current })
      for (const v of o.values) {
        sel.createEl('option', { text: clip(oneLine(v.name), 60), value: v.id, ...(v.description === undefined ? {} : { title: clip(oneLine(v.description), 200) }) })
      }
      // The list of models is the running agent's own; its version is the foot of it.
      if (this.claudeCode !== '' && prefKey(o) === 'model') sel.createEl('option', { text: `From Claude Code ${this.claudeCode}`, value: '', attr: { disabled: true } })
      sel.value = o.current
      sel.disabled = lock
      sel.addEventListener('change', () => this.run(() => this.setConfig(o, sel.value)))
      if (inRow) shown(sel)
    }
    this.configEl.replaceChildren(...Array.from(row.childNodes))
    this.moreEl.replaceChildren(...Array.from(more.childNodes))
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
      this.syncSettings()
      throw error
    }
    const key = prefKey(o)
    if (key !== undefined) this.host.rememberConfig(this.agentId, key, this.config.find(x => x.id === o.id)?.current ?? value)
    this.syncSettings()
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
      if (next === undefined) break
      try {
        await chat.setConfig(next.id, next.value)
        this.syncSettings()
      } catch {
        // The agent would not take it: the session goes on with its own value.
      }
    }
    // The agent's list can lose the model picked before (a newer one, say): the session keeps the agent's own, and says so.
    const gone = goneModel(this.config, wanted)
    if (gone !== undefined) this.note(`The model you picked before (${clip(oneLine(gone), 60)}) is not offered any more: this chat uses ${this.modelName()}.`)
  }

  // ---- lean-gate's own: ponytail and grill (E15)

  // Waits a moment, once a session, for the agent's command list: whether it has lean-gate's commands decides what goes with a message.
  private async knowCommands(): Promise<void> {
    if (this.commandsKnown) return
    await Promise.race([this.commandsCame, new Promise<void>(done => window.setTimeout(done, COMMANDS_MS))])
    this.commandsKnown = true
  }

  // A level picked for this chat goes with the next message (LeanChat).
  private pickLevel(value: string): void {
    if (isLevel(value)) this.say(this.lean.pick(value, this.commands))
  }

  // The Grill entry: /grill with what is typed as its topic.
  private async grill(): Promise<void> {
    if (this.attaching !== undefined && !(await this.attaching)) return
    const { words, images } = this.unsentBox()
    const topic = words.replace(/^\/grill\b\s*/, '')
    const text = topic === '' ? '/grill' : `/grill ${topic}`
    if (this.mustQueue()) {
      this.enqueueBox({ text, images })
      return
    }
    await this.deliver({ text, shown: text, images }, { composer: true, echo: true })
  }

  // Limits come from the host (the last ones it kept, then each fresh report) and from this chat's own events. A report with no bar in
  // it leaves the last one as it was.
  private setLimits(l: Limits): void {
    if (l.fiveHour === undefined && l.sevenDay === undefined) return
    if (this.limits !== undefined && this.limits.agent === l.agent && l.at < this.limits.at) return
    this.limits = l
    this.drawLimits()
  }

  // An Account chat shows the plan's limits of the agent that reported them (an agent that reports none has no line) as one line, which
  // opens the bars with their reset times and when they were read once that is over ten minutes ago; a bar nearly full is also warned
  // of above the conversation. An API chat shows what the key has cost today instead. The bars use the same markup as other panes, so
  // one set of rules in the styles serves all.
  private drawLimits(): void {
    const fresh = createDiv()
    this.counts = []
    this.asOfEl = undefined
    const api = this.pool === 'api'
    const l = !api && this.limits !== undefined && (this.limits.agent === undefined || this.limits.agent === this.agentId) ? this.limits : undefined
    if (l !== undefined) {
      const box = fresh.createDiv({ cls: 'lgc-limits' })
      this.bar(box, '5-hour', l.fiveHour)
      this.bar(box, '7-day', l.sevenDay)
      this.asOfEl = fresh.createDiv({ cls: 'lean-gate-muted lgc-limits-asof', text: asOf(l.at, Date.now()) })
    }
    this.limitsEl.replaceChildren(...Array.from(fresh.childNodes))
    const line = l === undefined ? '' : limitLine(l)
    this.limitsBtn.setText(line)
    this.limitsBtn.setAttribute('aria-label', `Plan limits used: ${line}. Show the reset times.`)
    this.limitsBtn.toggleClass('lgc-chat-off', line === '')
    if (line === '') {
      this.limitsEl.addClass('lgc-chat-off')
      this.limitsBtn.setAttribute('aria-expanded', 'false')
    }
    this.spentEl.setText(api ? `Spent with the API key today: ${money(this.host.todayUsd(this.agentId, 'api'))}.` : '')
    this.warnEl.setText(l === undefined ? '' : limitWarning(l, Date.now()))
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
    // Only when the words change, so the status is not read out again every half minute for nothing.
    const said = this.warnEl.textContent ?? ''
    const warning = said === '' || this.limits === undefined ? '' : limitWarning(this.limits, now)
    if (warning !== '' && warning !== said) this.warnEl.setText(warning)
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

  private async startSession(o: Start, keep: boolean): Promise<void> {
    const agent = this.agentFor(o.agentId)
    const want = o.pool ?? (keep ? this.want : this.host.defaultPool())
    const pool = poolFor(agent, want)
    // A new session ends the program of the one here, and with it what that runs in the background: the owner says first.
    const lost = this.chat === undefined ? [] : this.host.running.closing(this.key)
    if (lost.length > 0 && !(await this.host.confirm({ title: 'Stop what runs and switch?', lines: ['A new session ends what this chat started:', ...lost], yes: 'Stop them and switch', no: 'Keep this session' }))) {
      throw new Error('This session was kept, so nothing was switched.')
    }
    const gen = ++this.gen
    this.starting = true
    this.next = { agentId: agent.id, pool }
    // With no chat to go back to, this is what the page stands for from now on, also when the start fails.
    if (this.chat === undefined) this.pays(agent, pool, want)
    this.resuming = o.resume !== undefined
    this.drawBusy()
    try {
      const cwd =
        given(o.cwd) ?? given(this.cwd) ?? given(this.host.projectFolder(this.host.noteOpen())) ?? given(await this.host.pickFolder())
      if (cwd === undefined) throw new Error('Pick a folder for the chat to work in.')
      const chat = await this.host.start({ agentId: agent.id, pool, cwd, resume: o.resume, key: this.key })
      if (gen !== this.gen) {
        chat.close()
        // A chat closed while it started: the tools the host made for it go too.
        if (this.closed) this.host.releaseTools(this.key)
        return
      }
      this.pays(agent, pool, want)
      this.install(chat, agent, cwd, keep, o.resume !== undefined)
    } catch (error) {
      // With no chat to fall back on, the reason stays on the page with a Retry button, and the next message tries again.
      if (gen === this.gen && this.chat === undefined) this.failed({ ...o, agentId: agent.id, pool: want }, keep, error)
      // What was queued does not go to a chat the owner did not get.
      if (gen === this.gen) this.holdQueue(plain(error))
      throw error
    } finally {
      if (gen === this.gen) {
        this.starting = false
        this.next = undefined
        this.drawBusy()
      }
    }
  }

  private pays(agent: ChatAgent, pool: Pool, want: Pool): void {
    // Nothing that waits is paid with the API key just because the pool changed.
    if (pool === 'api' && this.pool !== 'api') this.holdQueue('This chat is now paid with the API key.')
    this.agentId = agent.id
    this.pool = pool
    // An agent with one pool leaves nothing to choose, so what was chosen before stays.
    if (agent.pools.length > 1) this.want = want
    this.drawLimits()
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

  private install(chat: Chat, agent: ChatAgent, cwd: string, keep: boolean, resumed: boolean): void {
    const had = this.turns.length > 0
    // The same session reopened (the other pool pays): the chat's level and what it has heard stay.
    const same = resumed && chat.sessionId === this.sessionId
    this.off?.()
    this.chat?.close()
    this.closeCards('Closed: a new session started.')
    this.chat = chat
    this.cwd = cwd
    this.sessionId = chat.sessionId
    this.resumed = resumed
    this.stopped = false
    this.priced = false
    this.toldUnpriced = false
    this.saved = undefined
    this.again = undefined
    this.retryEl.empty()
    if (!keep) this.aim = undefined
    this.mode = ''
    this.modes = []
    this.config = []
    this.commands = []
    this.commandsKnown = false
    this.commandsCame = new Promise(resolve => (this.gotCommands = resolve))
    this.claudeCode = ''
    if (!same) this.lean.session(this.host.workStyle(), { keep, resumed })
    this.lastId = ''
    this.tasks.set([])
    for (const en of this.entries.values()) window.clearTimeout(en.timer)
    this.entries.clear()
    this.tools.clear()
    this.cards.clear()
    this.turnEl = undefined
    this.costRow = undefined
    if (keep) {
      this.handoff = had ? this.host.handoff(this.turns) : undefined
      if (had) {
        this.note(`New session with ${agent.name} (${this.pool === 'api' ? 'API' : 'Account'}). The conversation so far goes along as a short summary with your next message.`)
      }
    } else {
      // A new chat or a picked session replaces whatever was running: nothing of the old turn is left.
      this.list.empty()
      this.showEmpty()
      this.turns = []
      this.handoff = undefined
      this.pending = undefined
      this.refused = undefined
      this.refusedId = undefined
      this.last = undefined
      this.title = ''
      this.current = { id: '', text: '' }
      this.whole = ''
    }
    // The new chat has no turn running; the old one's events no longer reach this one.
    this.busy = false
    this.running = false
    this.judge = false
    this.ending = undefined
    this.stopAsked = false
    this.steered = false
    this.turnFrom = undefined
    // A session opened again brings back what waited with it.
    if (resumed && !same) {
      const saved = this.host.savedQueue(chat.sessionId)
      if (saved !== undefined) this.queue.restore(saved, 'These waited when the chat was closed.')
      this.keepWith(chat.sessionId)
    }
    this.say('')
    // The running list follows the program itself, so it also hears of the end of what it ran after this chat stops listening.
    this.host.running.follow(this.key, chat)
    // The chat is set before the listener is added: the events held back during start (the replay of a saved session) are handed over at once.
    this.off = chat.on(e => {
      if (chat === this.chat) this.handle(e)
    })
    // What a saved session replayed is complete.
    this.complete()
    // A new session (not a reopened one) takes what the owner chose before for this agent, as far as the agent offers it.
    this.applying = resumed ? Promise.resolve() : this.applyPreferred(chat).catch(() => undefined)
    // The limits are asked for at once, so the bars are fresh before the first message (only an Account chat has plan limits to show).
    if (this.pool === 'account' && chat.caps.quota) void chat.refreshQuota().catch(() => undefined)
    this.drawBusy()
    this.drawMode()
    this.drawCost()
    this.drawLimits()
    this.suggest()
  }

  // The agent or pool was changed: a new session, and the conversation so far goes along as a summary.
  private async switchTo(o: Start): Promise<void> {
    if (this.busy || this.sending) {
      this.say('Wait for the answer, or press Stop, before switching.')
      this.syncSettings()
      return
    }
    // A start that failed is tried again as asked, on what was picked now; another agent cannot reopen the session.
    const again = this.chat === undefined ? this.again : undefined
    try {
      await this.begin({ ...again?.o, ...(o.agentId === undefined ? {} : { resume: undefined }), ...o }, again?.keep ?? true)
      this.input.focus()
    } finally {
      this.syncSettings()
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
    while (this.starting && !this.closed) {
      // A newer start can take the place of the one waited for: then the newer one counts.
      const start = this.starts
      if (!(await start) && start === this.starts) return undefined
    }
    // A chat closed meanwhile starts nothing: nobody would see what it does, or stop it.
    if (this.closed) return undefined
    if (this.chat === undefined) {
      const o = this.again?.o ?? {}
      this.sameAsShown(o)
      await this.begin(o, this.again?.keep ?? true)
    }
    return this.chat
  }

  // The settings can change under an open chat (an agent switched off, a pool taken from it). A message then does not go to an agent or a
  // pool the page did not show: it stays in the box, the page shows the new one, and sending it again is the yes.
  private sameAsShown(o: Start): void {
    const agent = this.agentFor(o.agentId)
    const want = o.pool ?? this.want
    const pool = poolFor(agent, want)
    if (agent.id === this.agentId && pool === this.pool) return
    this.pays(agent, pool, want)
    throw new Error(`The settings changed: the next message goes to ${agent.name} and is paid ${pool === 'api' ? 'with the API key' : 'by its account'}. Send it again to go on.`)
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
    this.stopAsked = true
    this.holdQueue(STOPPED)
    // The engine answers its own open questions; the cards go with it.
    this.closeCards('Stopped.')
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
        this.report()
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
        this.askPermission(e)
        break
      case 'question':
        this.askQuestion(e)
        break
      case 'question-closed':
        this.waiting.get(e.id)?.('Closed without an answer.')
        break
      case 'plan':
        this.tasks.set(e.entries)
        break
      case 'commands':
        this.commands = e.commands
        this.gotCommands()
        this.suggest()
        break
      case 'agent-version':
        this.claudeCode = e.claudeCode
        this.syncSettings()
        break
      case 'mode':
        this.mode = e.mode
        this.modes = e.modes
        this.drawMode()
        this.syncSettings()
        break
      case 'config':
        this.config = e.options
        this.syncSettings()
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
        this.broke = true
        this.limitHit(e.message)
        break
      case 'error':
        this.broke = true
        this.ended()
        this.closeCards('Closed: the turn failed.')
        this.note(e.message, true)
        this.cutShort('The turn failed.')
        break
      case 'exit':
        this.exited(e)
        break
    }
  }

  // The engine says when a turn begins and ends. A turn this chat did not send (the plugin's note context) gets its own block, and Stop
  // works for it at once. Text that comes with no turn running is drawn and never locks the composer.
  private turnState(busy: boolean): void {
    this.lastActivity = Date.now()
    if (busy) {
      this.begun++
      if (!this.sending) {
        this.turnEl = undefined
        this.turnFrom = undefined
      }
      this.changed = false
      this.broke = false
      this.running = true
      this.judge = false
      this.ending = undefined
      this.stopAsked = false
      this.steered = false
    } else if (this.running) {
      this.running = false
      this.judge = true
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

  private complete(): void {
    if (this.current.text.trim() !== '') this.whole = this.current.text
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
    if (e.child !== undefined) {
      // Only the last line is cut out: splitting the whole message on every chunk grows with its length.
      const sofar = en.raw.trimEnd()
      this.card(e.child).last.setText(clip(oneLine(sofar.slice(sofar.lastIndexOf('\n') + 1)), 100))
    } else if (e.role === 'agent') {
      const fresh = e.id !== this.lastId
      this.lastId = e.id
      this.remember(e.text, fresh)
      this.answer += (fresh && this.answer !== '' ? '\n\n' : '') + e.text
      if (e.id !== this.current.id) {
        this.complete()
        this.current = { id: e.id, text: '' }
      }
      this.current.text += e.text
    }
    this.pin()
  }

  private entry(e: Ev<'text'>): Entry {
    const md = e.child === undefined && e.role === 'agent'
    let el: HTMLElement
    if (e.child !== undefined) el = this.step(this.card(e.child), e.role === 'thought' ? 'lgc-chat-step is-thought' : 'lgc-chat-step')
    else if (e.role === 'thought') {
      const d = this.turnBox().createEl('details', { cls: 'lgc-chat-thought' })
      d.createEl('summary', { text: 'Thinking' })
      el = d.createDiv({ cls: 'lgc-chat-step is-thought' })
    } else el = this.turnBox().createDiv({ cls: 'lgc-chat-agent markdown-rendered' })
    return { el, raw: '', md, timer: undefined, upTo: 0, tail: [] }
  }

  // The owner's own message is drawn when it is sent; this is only what a resumed session replays.
  private userText(e: Ev<'text'>): void {
    this.complete()
    let en = this.entries.get(e.id)
    if (en === undefined) {
      en = { el: this.newTurn().createDiv({ cls: 'lgc-chat-user' }), raw: '', md: false, timer: undefined, upTo: 0, tail: [] }
      this.entries.set(e.id, en)
      this.turns.push({ role: 'user', text: '' })
    }
    en.raw += e.text
    // lean-gate's own text, sent with this message, is one line here too and stays out of the summary of the conversation.
    const { own, added } = ownWords(en.raw)
    en.el.setText(own)
    if (added) en.el.createDiv({ cls: 'lean-gate-muted lgc-chat-added', text: "lean-gate's text went with this message" })
    if (isAnswer(own)) {
      en.el.addClass('lgc-chat-told')
      en.el.createDiv({ cls: 'lean-gate-muted', text: 'From lean-gate' })
    }
    const last = this.turns.at(-1)
    if (last !== undefined) last.text = own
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
    const cut = finishedUpTo(en.raw, en.upTo)
    const done = cut > en.upTo ? parseMd(en.raw.slice(en.upTo, cut)) : []
    const nodes = this.redraw(en.el, en.tail, [...done, ...parseMd(en.raw.slice(cut))])
    en.upTo = cut
    en.tail = nodes.slice(done.length)
    this.pin()
  }

  // The blocks in place of the nodes of the last paint. A node that still says the same stays, so a button in it keeps the focus.
  private redraw(parent: HTMLElement, old: ChildNode[], blocks: MdBlock[]): ChildNode[] {
    let kept = 0
    while (this.keeps(old.at(kept), blocks.at(kept))) kept++
    for (const n of old.slice(kept)) n.remove()
    const rest = createDiv()
    this.drawBlocks(rest, blocks.slice(kept))
    const added = Array.from(rest.childNodes)
    parent.append(...added)
    return [...old.slice(0, kept), ...added]
  }

  private keeps(node: ChildNode | undefined, b: MdBlock | undefined): boolean {
    if (node === undefined || b === undefined) return false
    const was = JSON.stringify(b)
    if (this.drawn.get(node) === was) return true
    // A code block or a quote that grew is changed in place.
    if (b.t === 'quote' && node.nodeName === 'BLOCKQUOTE') this.redraw(node as HTMLElement, Array.from(node.childNodes), b.c)
    else if (b.t !== 'code' || this.codes?.update(node, b) !== true) return false
    this.drawn.set(node, was)
    return true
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
        case 'code':
          this.codes ??= new CodeBlocks(this.app, this.el, () => this.cwd, () => this.scrolledAt)
          this.codes.draw(parent, b)
          break
        case 'list': {
          const list = parent.createEl(b.ordered ? 'ol' : 'ul', b.start === undefined ? undefined : { attr: { start: b.start } })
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
      if (parent.lastChild !== null) this.drawn.set(parent.lastChild, JSON.stringify(b))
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
      const wrap = e.child === undefined ? this.turnBox().createDiv({ cls: 'lgc-chat-tool' }) : this.step(this.card(e.child), 'lgc-chat-tool')
      const box = wrap.createEl('details')
      const sum = box.createEl('summary')
      row = {
        id: e.id,
        status: sum.createSpan({ cls: 'lgc-chat-status' }),
        title: sum.createSpan({ cls: 'lgc-chat-tool-title' }),
        detail: box.createEl('pre', { cls: 'lgc-chat-detail' }),
        changes: wrap.createDiv({ cls: 'lgc-changes' }),
        shown: [],
        kids: wrap.createDiv({ cls: 'lgc-chat-kids' }),
      }
      this.tools.set(key, row)
    }
    const s = statusOf(e.status)
    row.status.setText(s.word)
    row.status.className = `lgc-chat-status ${s.cls}`
    row.title.setText(clip(oneLine(e.title), 200))
    row.title.toggleClass('is-command', e.toolKind === 'execute')
    if (e.detail !== undefined) row.detail.setText(clip(e.detail, MAX_DETAIL))
    if (e.changes !== undefined && !sameChanges(e.changes, row.shown)) {
      row.shown = e.changes
      row.changes.empty()
      for (const change of e.changes) diffView(row.changes, change, this.opener)
    }
    if (mayChange(e.toolKind)) this.changed = true
    if (e.child !== undefined) this.card(e.child).last.setText(clip(oneLine(e.title), 100))
    else this.complete()
    this.pin()
  }

  // A subagent's card. Its steps are the events that carry its id; it sits under the tool call that started it.
  private card(id: string): AgentCard {
    const had = this.cards.get(id)
    if (had !== undefined) return had
    const el = this.turnBox().createDiv({ cls: 'lgc-chat-child' })
    const head = el.createDiv({ cls: 'lgc-chat-child-head' })
    const name = head.createSpan({ cls: 'lgc-chat-child-name', text: 'Subagent' })
    const state = head.createSpan({ cls: 'lgc-chat-status' })
    const last = el.createDiv({ cls: 'lean-gate-muted lgc-chat-child-last' })
    const box = el.createEl('details')
    const count = box.createEl('summary', { text: 'Steps' })
    const c: AgentCard = { el, name, state, last, count, steps: box.createDiv({ cls: 'lgc-chat-steps' }) }
    this.cards.set(id, c)
    return c
  }

  // An agent's card, opened and brought into view (the running list's Open).
  private showCard(id: string): void {
    const c = this.cards.get(id)
    if (c === undefined) return
    const box = c.el.querySelector('details')
    if (box !== null) box.open = true
    for (let p = c.el.parentElement; p !== null && p !== this.list; p = p.parentElement) if (p.tagName === 'DETAILS') p.setAttribute('open', '')
    this.stick = false
    this.list.scrollTop += c.el.getBoundingClientRect().top - this.list.getBoundingClientRect().top
    c.count.focus({ preventScroll: true })
  }

  private step(c: AgentCard, cls: string): HTMLElement {
    const el = c.steps.createDiv({ cls })
    c.count.setText(`Steps (${c.steps.childElementCount})`)
    return el
  }

  private child(e: Ev<'child'>): void {
    const c = this.card(e.id)
    c.name.setText(clip(oneLine(e.name), 80))
    const s = statusOf(e.state)
    c.state.setText(s.word)
    c.state.className = `lgc-chat-status ${s.cls}`
    const parent = e.parentTool === undefined ? undefined : Array.from(this.tools.values()).find(t => t.id === e.parentTool)
    // The card was made where it was first seen; once its parent tool is known it moves under it.
    if (parent !== undefined && c.el.parentElement !== parent.kids) parent.kids.appendChild(c.el)
    this.pin()
  }

  // ---- The agent asks: a permission (its own options are the buttons) or questions. Focus is not taken: the owner may be typing.

  private askPermission(e: Ev<'ask'>): void {
    const chat = this.chat
    if (chat === undefined) return
    let done: (said?: string) => void = () => undefined
    const draw = { markdown: (into: HTMLElement, text: string) => this.drawBlocks(into, parseMd(text)), opener: this.opener }
    const card = askCard(this.needEl, e, draw, (optionId, said) => {
      done(said)
      chat.answer(e.id, optionId)
      this.input.focus()
    })
    // A card the page closes itself (a failed turn) is answered too: a subagent may still wait for it.
    done = this.wait(e.id, card, () => chat.answer(e.id, undefined))
  }

  private askQuestion(e: Ev<'question'>): void {
    const chat = this.chat
    if (chat === undefined) return
    let done: (said?: string) => void = () => undefined
    const card = questionCard(this.needEl, e, `lgc-${this.key}-${e.id}`, (answers, said) => {
      done(said)
      chat.answerQuestion(e.id, answers)
      this.input.focus()
    })
    done = this.wait(e.id, card, () => chat.answerQuestion(e.id, undefined))
  }

  // ---- Opening a changed file

  // The path inside the vault of a file Obsidian can open, also before it is written (a card can come before its file). Obsidian
  // does not list files in hidden folders, so those are shown in the system's file manager instead.
  private vaultPath(path: string): string | undefined {
    const adapter = this.app.vault.adapter
    if (!(adapter instanceof FileSystemAdapter)) return undefined
    const base = normalize(adapter.getBasePath())
    const inside = insideRoot(base, path, process.platform === 'win32')
    if (inside === undefined) return undefined
    const local = inside.slice(base.length + 1)
    const ext = /\.([^./]+)$/.exec(local)?.[1]?.toLowerCase() ?? ''
    return local.split('/').some(part => part.startsWith('.')) || !SHOWN.has(ext) ? undefined : local
  }

  // A file Obsidian could open but does not have, though it is on disk: it can leave folders out (E17).
  private onDiskOnly(local: string): boolean {
    const adapter = this.app.vault.adapter
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- security-ok: a path inside the vault, only asked for
    return this.app.vault.getAbstractFileByPath(local) === null && adapter instanceof FileSystemAdapter && existsSync(adapter.getFullPath(local))
  }

  private async openFile(path: string): Promise<void> {
    const local = this.vaultPath(path)
    if (local !== undefined && !this.onDiskOnly(local)) {
      const file = this.app.vault.getAbstractFileByPath(local)
      if (!(file instanceof TFile)) throw new Error(`${local.slice(0, 200)} is not in the vault: not written yet, or moved or deleted.`)
      await this.app.workspace.getLeaf('tab').openFile(file)
      return
    }
    // A share path (\\server\...) would contact that server just by being shown.
    if (/^[\\/]{2}/.test(path) || !/^(?:[A-Za-z]:[\\/]|\/)/.test(path)) throw new Error(`${path.slice(0, 200)} is not a path on this computer's disks.`)
    showInFolder(nativePath(path))
  }

  // ---- The end of a turn

  private cost(e: Ev<'cost'>): void {
    const line = costLine(this.pool, e, this.resumed && !this.priced && this.agentId !== 'claude-code')
    if (e.turnUsd !== undefined) this.priced = this.turnPriced = true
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

  // Every way a turn ends: what is still being drawn is finished and the next cost line is a new one. Open questions and permissions are
  // closed by the engine as it answers them ('question-closed').
  private ended(): void {
    this.flushAll()
    this.costRow = undefined
    this.turnPriced = false
    this.lastActivity = Date.now()
    this.complete()
    this.setBusy(false)
  }

  private finish(stop: string): void {
    const priced = this.turnPriced
    this.ended()
    this.ending = stop
    if (stop === 'cancelled') this.closeCards('Stopped.')
    const words = stopWords(stop)
    if (words !== '') this.note(words)
    if (stop !== 'end_turn') this.cutShort(this.stopAsked ? STOPPED : words || NOT_WELL)
    else this.turnFrom = undefined
    if (this.pool === 'api' && !priced && !this.toldUnpriced) {
      this.toldUnpriced = true
      this.note(`${this.agentName()} reported no price for this turn: its cost is unknown and is not counted toward the daily limit.`)
    }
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
    this.closeCards('Closed: the limit is reached.')
    this.pending = undefined
    this.turns.splice(this.turnStart)
    this.refused = this.last
    // A refused message of the queue goes back to its front, so it is not lost and the ones after it do not overtake it.
    this.refusedId = this.turnFrom?.id
    if (this.turnFrom !== undefined) {
      this.queue.putBack(this.turnFrom)
      this.queueChanged()
    }
    this.cutShort('The account limit is reached.')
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
    const queued = this.refusedId
    const same = f.agentId === this.agentId && this.chat?.caps.load === true
    await this.begin(same ? { agentId: f.agentId, pool: f.pool, resume: this.sessionId } : { agentId: f.agentId, pool: f.pool }, !same)
    this.refused = undefined
    this.refusedId = undefined
    // A refused message of the queue goes on from there, as it stands now: not at all when the owner removed it meanwhile.
    if (queued !== undefined) await this.sendQueued(queued, same)
    else if (refused !== undefined) await this.deliver(refused, { composer: false, echo: same })
  }

  private exited(e: Ev<'exit'>): void {
    const chat = this.chat
    this.off?.()
    this.off = undefined
    this.chat = undefined
    chat?.close()
    this.stopped = true
    this.running = false
    this.judge = false
    this.ended()
    this.cutShort('The chat agent stopped.')
    this.closeCards('Closed: the chat agent stopped.')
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

  // A message typed or queued is sent as a turn of its own.
  private async deliver(m: Msg, o: Send): Promise<Delivery> {
    // A chat that is still starting is not a reason to refuse: ensure() waits for it.
    if (this.busy || this.sending) {
      this.say(BUSY_WORDS)
      return { sent: false }
    }
    let handed = false
    let why: string | undefined
    this.sending = true
    this.lastActivity = Date.now()
    const draft = this.input.value
    if (o.composer) this.claim = { draft, images: m.images }
    this.drawBusy()
    let held: string | undefined
    let pushed = false
    let bubble: HTMLElement | undefined
    // The box without what was sent: what was typed while the chat started stays.
    const unsent = (): string => (this.input.value.startsWith(draft) ? this.input.value.slice(draft.length).trimStart() : this.input.value)
    // Something is wrong, so what waits behind this message is held too.
    const refused = (reason: string): Delivery => {
      this.holdQueue(reason)
      return { sent: false, why: reason }
    }
    try {
      const chat = await this.ensure()
      if (chat === undefined) return this.closed ? { sent: false } : refused('The chat did not start.')
      // What the owner chose before (model, effort) is put in place first, so this turn already runs on it; a prompt never waits long.
      await Promise.race([this.applying, new Promise<void>(done => window.setTimeout(done, APPLY_MS))])
      // Starting the session asked once about paying from the API; the host's gate looks at the cap again for every turn. This early
      // look only keeps a refused message off the screen.
      const api = this.pool === 'api' ? this.host.apiAllowed(this.agentId) : { ok: true, why: undefined }
      if (!api.ok) throw new Error(api.why ?? 'API turns are not allowed right now.')
      if (m.images.length > 0 && !chat.caps.images) throw new Error(`${this.agentName()} does not take images. Remove them and send again.`)
      if (this.lean.waits(m.text)) await this.knowCommands()
      // On disk as on its way before it is handed over, so a reload in between never sends it by itself.
      if (o.from !== undefined) await this.keepQueue()
      // A queued message can be removed or edited while the chat gets ready for it.
      if (this.closed || o.still?.() === false) return { sent: false }
      const part = this.lean.compose(m.text, this.commands, this.agentId === 'claude-code', this.host.workStyle())
      if ('say' in part) {
        // Only for the chat: a level picked by a command is done, so the box is cleared; a refused grill stays in it.
        this.say(part.say)
        this.syncSettings()
        if (!part.clear) return refused(part.say)
        if (o.composer) {
          this.input.value = unsent()
          this.suggest()
        }
        o.handed?.()
        return { sent: true }
      }
      held = this.handoff
      const prompt = this.promptFor(part, held)
      this.handoff = undefined
      this.last = m
      this.answer = ''
      // A fallback to another agent, or an Ask again later in the conversation, is never kept (sentEntry).
      this.pending = sentEntry({ cache: m.cache, earlierTurns: this.turns.length, summary: held !== undefined, resumed: this.resumed, agentId: this.agentId })
      this.turnStart = this.turns.length
      this.turns.push({ role: 'user', text: m.shown })
      pushed = true
      if (o.composer) {
        this.input.value = unsent()
        this.claim = undefined
        this.images = this.images.filter(i => !m.images.includes(i))
        this.drawThumbs()
        this.suggest()
      }
      // A queued message goes on its own, so it does not scroll the list away from what the owner reads.
      if (o.echo) bubble = this.userBubble(m, part.lines, o.still === undefined)
      else for (const line of part.lines) this.note(line)
      this.save(chat, m)
      if (o.still === undefined && m.note !== undefined && this.aim?.path === m.note) this.aim = undefined
      this.say(o.composer && this.queue.held !== undefined ? STAYS_HELD : '')
      if (o.composer) this.input.focus()
      // The engine says 'busy' at once (synchronously in send) when it takes the prompt; a refusal (the cap, a misuse) says nothing.
      const begun = this.begun
      this.turnFrom = o.from
      const taken = (): void => {
        handed = true
        part.done()
        o.handed?.()
      }
      const sending = chat.send(prompt, m.images.length > 0 ? m.images : undefined)
      if (this.begun > begun) taken()
      this.syncSettings()
      await sending
      if (!handed && this.begun > begun) taken()
    } catch (error) {
      why = plain(error)
      this.say(why, true)
      // The message did not go: what was typed comes back, and so does the hand-off summary. A queued one stays in the queue instead.
      if (!handed) {
        if (held !== undefined && this.handoff === undefined) this.handoff = held
        if (pushed) this.turns.splice(this.turnStart)
        if (o.composer && pushed) {
          this.input.value = this.input.value === '' ? draft : `${draft}\n${this.input.value}`
          this.images = [...m.images, ...this.images]
          this.drawThumbs()
        }
        if (o.still !== undefined && bubble !== undefined) {
          bubble.remove()
          if (this.turnEl === bubble) this.turnEl = undefined
        }
      }
    } finally {
      this.claim = undefined
      this.sending = false
      this.drawBusy()
    }
    return handed ? { sent: true } : refused(why ?? 'The chat agent did not take the message.')
  }

  // What the agent gets: a command of the agent must lead, so the summary of the conversation so far goes after it.
  private promptFor(part: Part, summary: string | undefined): string {
    return withWords(summary === undefined ? part.text : part.command ? `${part.text}\n\n${summary}` : `${summary}\n\n${part.text}`, part.words)
  }

  // A new session is saved with its title at the first message; every turn that ends moves its last activity. A session picked from
  // the list keeps the title it has.
  private save(chat: Chat, m: Msg): void {
    if (this.saved !== undefined || this.resumed) return
    const now = Date.now()
    const topic = this.givenTitle ?? m.shown
    const title = TITLED.test(topic) ? topic : sessionTitle(new Date(now), topic)
    this.saved = { id: chat.sessionId, agent: this.agentId, title, cwd: this.cwd, created: now, lastActivity: now }
    this.title = title
    this.host.saveSession({ ...this.saved })
    this.keepWith(chat.sessionId)
    this.report()
  }

  // added: the lines that say what lean-gate sent with the message. follow: scrolled to also when the owner had scrolled up.
  private userBubble(m: Msg, added: readonly string[] = [], follow = true): HTMLElement {
    const turn = this.newTurn()
    const bubble = turn.createDiv({ cls: m.told === true ? 'lgc-chat-user lgc-chat-told' : 'lgc-chat-user' })
    if (m.told === true) bubble.createDiv({ cls: 'lean-gate-muted', text: 'From lean-gate' })
    bubble.createDiv({ text: m.shown })
    for (const line of added) bubble.createDiv({ cls: 'lean-gate-muted lgc-chat-added', text: line })
    if (m.note !== undefined) bubble.createDiv({ cls: 'lean-gate-muted', text: `About note: ${m.note}` })
    if (m.images.length > 0) {
      const row = bubble.createDiv({ cls: 'lgc-chat-thumbs' })
      m.images.forEach((a, i) => row.createEl('img', { cls: 'lgc-chat-thumb', attr: { src: dataUrl(a), alt: `Attached image ${i + 1}` } }))
    }
    this.pin(follow)
    return turn
  }

  private agentName(): string {
    return this.enabled().find(a => a.id === this.agentId)?.name ?? 'This chat agent'
  }

  private async submit(): Promise<void> {
    if (this.attaching !== undefined && !(await this.attaching)) return
    if (this.aim !== undefined) {
      await this.askNote()
      return
    }
    const { words, images } = this.unsentBox()
    if (words === '' && images.length === 0) return
    const text = words === '' ? 'See the attached image.' : words
    if (this.mustQueue()) {
      this.enqueueBox({ text, images })
      return
    }
    await this.deliver({ text, shown: text, images }, { composer: true, echo: true })
  }

  // "Ask about this note": the open note's path and the selection, with the question typed. An answer already kept is shown first.
  private async askNote(): Promise<void> {
    if (this.attaching !== undefined && !(await this.attaching)) return
    const aim = this.aim
    const path = aim?.path ?? this.host.noteOpen()
    if (path === undefined) {
      this.say('Open a note first, then ask about it.')
      return
    }
    const { words: question, images } = this.unsentBox()
    if (question === '') {
      // Nothing new in the box while a question is on its way: pressing Enter twice says nothing.
      if (this.claim !== undefined) return
      this.say('Type your question first, then press Ask about this note.')
      this.input.focus()
      return
    }
    let sel = aim === undefined ? this.selection(path) : aim.selection
    let cut = ''
    if (sel.length > MAX_SELECTION) {
      sel = sel.slice(0, MAX_SELECTION)
      cut = `Only the first ${num(MAX_SELECTION)} characters of the selection are sent.`
      this.say(cut)
    }
    const quoted = sel === '' ? [] : ['Selected text:', ...sel.split('\n').map(l => `> ${l}`)]
    // The agent gets the note's place on disk, which it can open from any folder; the owner sees the path in the vault.
    const context = [`Open note: ${this.absolute(path)}`, ...quoted].join('\n')
    const msg: Msg = { text: `${context}\n\n${question}`, shown: question, images, note: path }
    this.host.noteAsked(path)
    // Queued, the note and the selection are as they are now, when it is asked.
    if (this.mustQueue()) {
      if (this.enqueueBox({ text: question, context, note: path, images }, cut) && this.aim?.path === path) this.aim = undefined
      return
    }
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
    this.whole = answer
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
      if (drop && !went.sent && box.isConnected) {
        this.turns.push(...pair)
        this.handoff ??= context
      }
    })
    const body = box.createDiv({ cls: 'lgc-chat-agent markdown-rendered' })
    this.paint({ el: body, raw: answer, md: true, timer: undefined, upTo: 0, tail: [] })
    this.input.value = ''
    this.suggest()
    this.input.focus()
    this.report()
  }

  // ---- The queue: what waits, and when it goes (queue.ts holds it, queue-view.ts draws it)

  // A message typed now waits its turn: the agent works, the chat starts or sends, or queued messages that are not held go first.
  private mustQueue(): boolean {
    return this.busy || this.sending || this.starting || (this.queue.items.length > 0 && this.queue.held === undefined)
  }

  // What is in the box and not on its way: while a message is being sent, the box still holds it until the agent takes it.
  private unsentBox(): { words: string; images: Attachment[] } {
    const value = this.input.value
    const claim = this.claim
    if (claim === undefined) return { words: value.trim(), images: this.images.slice() }
    const words = value.startsWith(claim.draft) ? value.slice(claim.draft.length) : value
    return { words: words.trim(), images: this.images.filter(i => !claim.images.includes(i)) }
  }

  // Waits its turn; false when the queue does not take it (said on the status line).
  private enqueue(m: NewQueued): boolean {
    const why = this.queue.add(m)
    if (why !== undefined) {
      this.say(why, true)
      return false
    }
    this.queueChanged()
    return true
  }

  // What was typed goes to the queue: the box keeps only what is on its way already.
  private enqueueBox(m: NewQueued, also = ''): boolean {
    if (!this.enqueue(m)) return false
    const claim = this.claim
    this.input.value = claim !== undefined && this.input.value.startsWith(claim.draft) ? claim.draft : ''
    this.images = this.images.filter(i => !m.images.includes(i))
    this.drawThumbs()
    this.suggest()
    const waits = this.busy || this.sending || this.starting ? 'Queued: it goes out when the agent is done.' : 'Queued: it goes out after the messages before it.'
    this.say([also, this.queue.held === undefined ? waits : 'Queued. The queue is held: press Send queue.'].filter(Boolean).join(' '))
    return true
  }

  // Written under its session, the message on its way marked.
  private keepQueue(): Promise<void> {
    return this.home === '' ? Promise.resolve() : this.host.saveQueue(this.home, toSaved(this.queue.items, Date.now(), this.queue.out?.id))
  }

  // After every change to the queue: kept with its session, drawn, told, and looked at again.
  private queueChanged(): void {
    void this.keepQueue()
    this.drawQueue()
    this.report()
    this.pumpSoon()
  }

  // The queue is written under a session that can be opened again; when the chat goes on in another, it moves there.
  private keepWith(sessionId: string): void {
    const old = this.home
    this.home = sessionId
    this.queueChanged()
    // The new place is written before the old one is dropped: a stop in between leaves both, never neither.
    if (old !== '' && old !== sessionId) void this.host.saveQueue(old, undefined)
  }

  private holdQueue(why: string): void {
    const was = this.queue.held
    this.queue.hold(why)
    if (this.queue.items.length === 0 || was !== undefined) return
    // A status line that says when a queued message goes no longer holds.
    if (this.noteEl.textContent?.includes('Queued: ') === true) this.say('')
    this.queueChanged()
  }

  // A turn that did not end well: nothing more goes by itself, and what was put into it may not have been read.
  private cutShort(why: string): void {
    if (this.steered) this.note('What you sent into this turn may not have been read before it ended.')
    this.steered = false
    this.holdQueue(why)
  }

  // The queue, and what Enter does now.
  private drawQueue(): void {
    const q = this.queue
    const waits = this.mustQueue()
    this.sendBtn.title = waits ? 'Adds the message to the queue.' : ''
    this.input.setAttribute('placeholder', waits ? QUEUES : PLACEHOLDER)
    this.queueView.draw({
      items: q.items,
      held: q.held,
      editing: q.editing,
      out: q.out,
      sendNow: this.busy ? this.chat?.caps.steering === true : !this.sending && !this.starting,
      unsaved: this.home === '' && !this.sending && !this.starting,
    })
    // The queue takes room from the conversation: its last lines stay in sight.
    this.pin()
  }

  // The next queued message is looked for once everything that just happened has been taken in.
  private pumpSoon(): void {
    if (this.closed || this.pumpTimer !== undefined) return
    this.pumpTimer = window.setTimeout(() => {
      this.pumpTimer = undefined
      this.pump()
    }, 0)
  }

  // Sends the next queued message when nothing else runs, one at a time. A turn that ended any other way than well, or that did not say
  // how it ended, holds the queue.
  private pump(): void {
    if (this.closed || this.busy || this.sending || this.starting) return
    if (this.judge) {
      this.judge = false
      if (this.stopAsked || this.ending !== 'end_turn') this.holdQueue(this.stopAsked ? STOPPED : NOT_WELL)
    }
    if (this.queue.items[0]?.unsure === true) this.holdQueue(MAYBE_SENT)
    const next = this.queue.next()
    if (next !== undefined) this.run(() => this.sendQueued(next.id))
  }

  // Sends one queued message the way a typed one goes. It leaves the queue only when the agent took it.
  private async sendQueued(id: string, echo = true): Promise<void> {
    const item = this.queue.take(id)
    if (item === undefined) return
    const { text } = item
    this.drawQueue()
    const went = await this.deliver(msgOf(item), {
      composer: false,
      echo,
      from: item,
      // Removed, being edited or edited meanwhile: not as it was.
      still: () => this.queue.out?.id === id && this.queue.editing !== id && item.text === text,
      handed: () => {
        this.queue.remove(id)
        this.queueChanged()
      },
    })
    // A chat that closed meanwhile writes it back too: it was not handed over.
    if (went.sent || this.queue.get(id) === undefined) return
    if (went.why === undefined) this.queue.back(id)
    else this.queue.failed(id, went.why)
    this.queueChanged()
  }

  // While a turn runs the message goes into it (when the agent can); when nothing runs it goes out now, also from a held queue.
  private async sendNow(id: string): Promise<void> {
    if (this.busy) await this.steer(id)
    else if (!this.sending && !this.starting) await this.sendQueued(id)
  }

  // Send now into the running turn. The API cap is looked at first, as for every message paid with the key.
  private async steer(id: string): Promise<void> {
    const chat = this.chat
    if (chat === undefined) return
    const api = this.pool === 'api' ? this.host.apiAllowed(this.agentId) : { ok: true, why: undefined }
    if (!api.ok) {
      const why = api.why ?? 'API turns are not allowed right now.'
      this.say(why, true)
      this.holdQueue(why)
      return
    }
    const item = this.queue.take(id, true)
    if (item === undefined) return
    this.queueChanged()
    const m = msgOf(item)
    const stays = (): void => {
      this.queue.back(id)
      this.queueChanged()
    }
    try {
      if (m.images.length > 0 && !chat.caps.images) throw new Error(`${this.agentName()} does not take images.`)
      if (this.lean.waits(m.text)) await this.knowCommands()
      const part = this.lean.compose(m.text, this.commands, this.agentId === 'claude-code', this.host.workStyle())
      if ('say' in part) {
        this.say(part.say)
        if (part.clear) this.queue.remove(id)
        stays()
        return
      }
      const summary = this.handoff
      // On disk as on its way first, as for a queued message sent on its own.
      await this.keepQueue()
      if (this.closed || this.stopAsked || this.chat !== chat || this.queue.get(id) === undefined) {
        stays()
        return
      }
      const how = await chat.steer(this.promptFor(part, summary), m.images.length > 0 ? m.images : undefined)
      if (this.closed || this.queue.get(id) === undefined) return
      if (how === 'injected') {
        part.done()
        if (this.handoff === summary) this.handoff = undefined
        this.queue.remove(id)
        this.queueChanged()
        if (this.chat === chat) this.steeredIn(chat, m, part.lines)
      } else if (how === 'idle') {
        this.queue.back(id, true)
        this.queueChanged()
        this.say(this.queue.held === undefined ? 'The turn had just ended: it goes out next.' : 'The turn had just ended: it stays queued.')
      } else {
        item.unsure = true
        stays()
        this.holdQueue('It is not known whether the message reached the agent.')
      }
    } catch (error) {
      stays()
      this.say(`Not sent into the running turn: ${plain(error)} It stays queued.`, true)
    }
  }

  // Drawn where it went in. What the agent says next goes in a new block under it, and the answer is no longer one to one question.
  private steeredIn(chat: Chat, m: Msg, lines: readonly string[]): void {
    this.complete()
    this.steered = true
    this.pending = undefined
    this.turns.push({ role: 'user', text: m.shown })
    this.userBubble(m, [...lines, 'Sent into the running turn'], false)
    this.save(chat, m)
  }

  // What closing this chat would lose of its queue, one line each.
  private queueLoss(): string[] {
    return queueLosses(this.queue.items, this.home !== '')
  }

  // ---- The input: text, slash commands, pictures

  private buildComposer(root: HTMLElement): void {
    const box = root.createDiv({ cls: 'lgc-chat-compose' })
    this.noteEl = box.createDiv({ cls: 'lean-gate-note', attr: { role: 'status', 'aria-live': 'polite' } })
    this.thumbsEl = box.createDiv({ cls: 'lgc-chat-thumbs' })
    this.cmdEl = box.createDiv({ cls: 'lgc-chat-cmds', attr: { role: 'group', 'aria-label': 'Command suggestions' } })
    this.cmdEl.addEventListener('keydown', e => this.cmdKey(e))
    this.input = box.createEl('textarea', {
      cls: 'lgc-chat-input',
      // In attr: createEl's own `placeholder` leaves a textarea's empty.
      attr: { rows: 3, 'aria-label': 'Message', placeholder: PLACEHOLDER },
    })
    this.input.addEventListener('keydown', e => this.onKey(e))
    this.input.addEventListener('input', () => this.suggest())
    this.input.addEventListener('paste', e => {
      const files = Array.from(e.clipboardData?.files ?? []).filter(f => f.type.startsWith('image/'))
      if (files.length === 0) return
      e.preventDefault()
      this.run(() => this.attach(files))
    })
    const actions = box.createDiv({ cls: 'lean-gate-actions lgc-chat-send' })
    this.sendBtn = this.btn(actions, 'Send', () => this.submit(), 'mod-cta')
    this.stopBtn = this.btn(actions, 'Stop', () => this.stop())
    this.paidEl = actions.createSpan({ cls: 'lgc-chat-paid lgc-chat-off', text: 'API, paid', attr: { title: 'Messages from here are paid with the API key.' } })
    this.btn(actions, 'Ask about this note', () => this.askNote())
    this.workEl = actions.createSpan({ cls: 'lean-gate-muted' })
    this.buildSettings(box)
  }

  private onKey(e: KeyboardEvent): void {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
      e.preventDefault()
      this.run(() => this.submit())
      return
    }
    const first = this.cmdEl.firstElementChild
    // instanceOf, not instanceof: the elements of a popped-out pane belong to that window.
    if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && first?.instanceOf(HTMLElement) === true) {
      e.preventDefault()
      first.focus()
    }
  }

  // Arrows move through the suggestions, Escape goes back to the input; Enter and Space press the focused one (they are buttons).
  private cmdKey(e: KeyboardEvent): void {
    const now = this.el.ownerDocument.activeElement
    if (e.key === 'Escape') {
      e.preventDefault()
      this.input.focus()
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      const next = e.key === 'ArrowDown' ? now?.nextElementSibling : now?.previousElementSibling
      if (next?.instanceOf(HTMLElement) === true) next.focus()
      else if (e.key === 'ArrowUp') this.input.focus()
    }
  }

  // Slash commands the agent offers, while the first word is being typed.
  private suggest(): void {
    this.cmdEl.empty()
    const typing = /^\/(\S*)$/.exec(this.input.value)
    if (typing === null) return
    const word = (typing[1] ?? '').toLowerCase()
    // lean-gate's own commands first, then the agent's; one the agent has under the very same name is the agent's.
    const ours = (Object.keys(SKILLS) as SkillName[])
      .filter(n => (n !== 'grill' || this.lean.style.grill.when !== 'off') && !this.commands.some(c => c.name === n))
      .map(n => ({ name: n, description: SKILLS[n].description, hint: SKILLS[n].hint }))
    // Command names have no slash: it is added here.
    for (const c of [...ours, ...this.commands].filter(x => x.name.toLowerCase().startsWith(word)).slice(0, 8)) {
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

  // Before the chat has started it is not known whether the agent takes images: the send says so then, and the message stays.
  private async attach(files: File[]): Promise<void> {
    if (!this.starting && this.chat?.caps.images === false) {
      this.say(`${this.agentName()} does not take images.`)
      return
    }
    const work = this.addImages(files, this.attaching)
    const all = work.catch(() => false)
    this.attaching = all
    void all.then(() => {
      if (this.attaching === all) this.attaching = undefined
    })
    await work
  }

  // After the ones before it. False when one of them is not there.
  private async addImages(files: File[], before: Promise<boolean> | undefined): Promise<boolean> {
    const had = (await before) !== false
    try {
      for (const f of files) {
        if (this.images.length >= MAX_IMAGES) {
          this.say(`At most ${MAX_IMAGES} images go with one message.`)
          return false
        }
        this.images.push(await shrink(f))
      }
      return had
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
      const to = e.relatedTarget as Node | null // an element, or null when the drag leaves the window
      if (to?.instanceOf(Node) !== true || !root.contains(to)) root.removeClass('is-drop')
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

  // An error stands above the conversation, anything else just above the box it is about; each is read out when it changes, and an
  // error also says so in words.
  private say(text: string, bad = false): void {
    this.errorEl.setText(bad ? text : '')
    this.noteEl.setText(bad ? '' : text)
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
    // Frames of the window the pane is in: a popped-out pane renders while the main window may not. A frame asked of a window that
    // then closed never comes, so a move to another window asks again.
    const win = this.el.win
    if (this.pinning === win) return
    this.pinning = win
    win.requestAnimationFrame(() => {
      this.pinning = undefined
      this.toEnd()
    })
  }

  private toEnd(): void {
    if (!this.stick) return
    const was = this.list.scrollTop
    this.list.scrollTop = this.list.scrollHeight
    if (this.list.scrollTop !== was) this.scrolledAt = Date.now()
  }
}
