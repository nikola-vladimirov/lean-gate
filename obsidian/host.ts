// The glue of the chats: it starts a chat (daily cap, API key, environment, the `obsidian` tools), keeps the cost ledger, the answer cache
// and the sessions of this plugin in the plugin's data, runs side sessions, and answers what the pane and its chats ask of ChatHost. The
// rules are in agents.ts, ledger.ts, answer-cache.ts, handoff.ts, sessions.ts, note-context.ts and host-parts.ts; this file joins them to
// Obsidian, the vault and the disk.
import { Modal, Notice, TFile, type App, type EventRef, type WorkspaceLeaf } from 'obsidian'
import { realpathSync, statSync } from 'fs'
import { homedir } from 'os'
import { isAbsolute, join, normalize, resolve } from 'path'
import { envFor, importAgentClient } from './agents'
import type { RequestItem } from './home-model'
import { answerMessage, requestDesk, type RequestDesk, type RequestPlugin } from './request-card'
import { cacheKey, getAnswer, putAnswer } from './answer-cache'
import { readAppRecords } from './app-records'
import type { Chat, ChatAgent, ChatEvent, ChatInfo, ConfirmSpec, ConversationApi, Conversations, Engine, Limits, McpServerSpec, OpenOptions, Pool, SessionRow, SideSessions, ToolServer, Turn, WorkStyle } from './chat-types'
import { CHAT_VIEW, ChatView, type HeldChats, type PaneHost } from './chat-view'
import { poolFor, safeUrl } from './chat-view-parts'
import { handoffText } from './handoff'
import { ANSWER_CHARS, capOf, configOf, endedNote, gated, importedAs, keyId, MAX_ASKED, MAX_OWN, MAX_SIDE_CHATS, mergeImported, noted, noteSent, noteUnsent, poolName, QUESTION_CHARS, sideRequest, withConfig, withinFolder, type ChatData, type ChatSettings } from './host-parts'
import { claudeProgram, inFolder, oneLine } from './lean'
import { addCost, capReached, hasPriced, money, sessionUsd as ledgerSession, todayUsd as ledgerToday } from './ledger'
import { NoteTimer } from './note-context'
import { withQueue, type SavedQueue } from './queue'
import { isFile } from './run'
import { Running } from './running'
import { mergeSessions, type AppRecord } from './sessions'
import { workStyleNow } from './settings-io'

const HANDOFF_CHARS = 6000
const TITLE_CHARS = 200
const MAX_IMPORT = 1_000_000
// A chat agent's own session list (one short-lived program per ask) is kept this long, and the agent gets this long to answer: the
// engine ends what it started.
const LIST_KEEP_MS = 60_000
const LIST_WAIT_MS = 20_000
// The desktop app's records (one file each, read in turn) are kept this long, so the checkbox and Refresh do not read them all again.
const RECORDS_KEEP_MS = 60_000

// ---- Small things from the machine

function isDir(path: string): boolean {
  try {
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- security-ok: only asks whether the path is a folder; nothing is read
    return statSync(path, { throwIfNoEntry: false })?.isDirectory() === true
  } catch {
    return false
  }
}

// Where the native claude.exe is, when the settings do not say (never the desktop app's copy).
export const defaultClaudeExe = (): string => normalize(claudeProgram(process.env, process.platform, homedir(), isFile))

// The work's answer, or the fallback when it fails or takes longer than `ms`.
const within = <T>(ms: number, work: Promise<T>, fallback: T): Promise<T> =>
  new Promise(done => {
    const timer = window.setTimeout(() => done(fallback), ms)
    const settle = (value: T): void => {
      window.clearTimeout(timer)
      done(value)
    }
    void work.then(settle, () => settle(fallback))
  })

// ---- A window with a question, an optional field and two buttons

export interface Ask {
  title: string
  lines: string[]
  input?: { label: string; value: string; secret?: boolean }
  yes: string
  no?: string // the words of the way out, 'Cancel' when not given
  // A sentence when the field's text is not acceptable: the window stays open and shows it.
  check?: (value: string) => string | undefined
}

class AskModal extends Modal {
  private answered = false

  constructor(app: App, private readonly spec: Ask, private readonly done: (value: string | undefined) => void) {
    super(app)
  }

  override onOpen(): void {
    const { contentEl, spec } = this
    contentEl.createEl('h3', { text: spec.title })
    for (const line of spec.lines) contentEl.createEl('p', { text: line })
    let field: HTMLInputElement | undefined
    if (spec.input !== undefined) {
      contentEl.createEl('label', { text: spec.input.label, attr: { for: 'lean-gate-ask' } })
      field = contentEl.createEl('input', { cls: 'lean-gate-why', attr: { id: 'lean-gate-ask', type: spec.input.secret === true ? 'password' : 'text', autocomplete: 'off', spellcheck: 'false' } })
      field.value = spec.input.value
    }
    const hint = contentEl.createDiv({ cls: 'lean-gate-note is-error', attr: { role: 'alert' } })
    const submit = (): void => {
      const value = field?.value ?? ''
      const bad = spec.check?.(value)
      if (bad !== undefined) {
        hint.setText(bad)
        return
      }
      this.answered = true
      this.done(value)
      this.close()
    }
    field?.addEventListener('keydown', e => {
      if (e.key === 'Enter') submit()
    })
    const actions = contentEl.createDiv({ cls: 'lean-gate-actions' })
    actions.createEl('button', { text: spec.yes, cls: 'mod-cta' }).addEventListener('click', submit)
    const cancel = actions.createEl('button', { text: spec.no ?? 'Cancel' })
    cancel.addEventListener('click', () => this.close())
    // A question without a field has its way out focused: a stray Enter never says yes.
    if (field === undefined) cancel.focus()
    else field.focus()
  }

  override onClose(): void {
    this.contentEl.empty()
    if (!this.answered) this.done(undefined)
  }
}

// The text typed ('' when the window has no field), or nothing when the owner cancelled.
export const ask = (app: App, spec: Ask): Promise<string | undefined> => new Promise(done => new AskModal(app, spec, done).open())

// ---- The host

// What the plugin gives the host: Obsidian, the chat's settings and data (read afresh at every use, so the settings tab's changes
// count at once), the engine, a debounced save, the vault's folder on disk, the pane that shows a view type, and lean-gate's requests.
export interface HostBacking extends RequestPlugin {
  app: App
  chatSettings: ChatSettings
  chatData: ChatData
  chatEngine: Engine
  persist(): void
  flush(): Promise<void> // saves now
  vaultPath(): string | undefined
  reveal(type: string): Promise<WorkspaceLeaf>
}

interface Secrets {
  getSecret(id: string): string | null
  setSecret(id: string, secret: string): void
}

// A chat started by another chat (a side session): the mode it runs in is the asker's at the time it asked.
interface Side {
  parent: string // the key of the chat that asked
  title: string
  agentId: string // the asker's chat agent, which it starts with
  mode: string // '' when the chat agent has no modes
  why?: string // why it did not start
  ran: boolean // its first turn has ended
}

// A side session asked for and checked, not started yet.
interface Asked {
  asker: ConversationApi
  title: string
  prompt: string
  cwd: string
}

type SideAsk = { title: string; prompt: string; cwd?: string }

export class Host implements PaneHost {
  // What the tool server gets for side sessions (E12). A member of its own, as its `start` is not ChatHost's.
  readonly sideSessions: SideSessions = {
    propose: (from, o) => this.propose(from, o),
    start: async (from, o) => ({ key: await this.startSide(from, this.asked(from, o, true)) }),
    list: from => this.conversationsOf(from)?.list().filter(i => i.key === from || i.parent === from) ?? [],
    read: (from, key) => this.read(from, key),
  }

  // Chats started here and not ended yet, each with the conversation that runs it and the mode it is in.
  private readonly live = new Map<Chat, { key?: string; mode: string }>()
  private readonly panes: ChatView[] = [] // the open chat panes, the newest last
  private readonly sides = new Map<string, Side>() // side sessions by their conversation key
  private readonly notes = new Map<string, string[]>() // lines that wait for a chat's next prompt, by conversation key
  private readonly held = new Set<HeldChats>() // the chats of a closed pane, while the owner decides
  // What each chat started that runs or ran today (G7): the pane's strip and Home, Work read it.
  readonly running = new Running({ chats: () => this.openChats(), show: key => this.showChat(key) })
  private tools: ToolServer | undefined
  private ending = false
  private readonly limitListeners = new Set<(l: Limits) => void>()
  private readonly listed = new Map<string, { at: number; rows: SessionRow[] }>()
  private records: { dir: string; at: number; rows: AppRecord[] } | undefined
  private queueWritten: Promise<void> = Promise.resolve() // the last write of the saved queues
  private readonly timer: NoteTimer
  private readonly quit: EventRef
  // Approve and decline, one way for Home and for the chats (G11).
  readonly requestDesk: RequestDesk

  constructor(private readonly b: HostBacking) {
    this.requestDesk = requestDesk(b, (all, now) => this.tellChat(all, now))
    this.timer = new NoteTimer(b.chatSettings.noteDelaySec * 1000, path => this.noteContext(path))
    // Obsidian quits without unloading its plugins, but waits for this: a turn that is cut off still counts what it has cost.
    this.quit = b.app.workspace.on('quit', tasks => {
      b.chatEngine.stopAll()
      tasks.addPromise(b.flush())
    })
  }

  private get s(): ChatSettings {
    return this.b.chatSettings
  }

  private get d(): ChatData {
    return this.b.chatData
  }

  // ---- Chat agents

  private find(id: string): ChatAgent | undefined {
    return this.s.chatAgents.find(a => a.id === id)
  }

  agents(): ChatAgent[] {
    return this.s.chatAgents.filter(a => a.enabled)
  }

  defaultAgentId(): string {
    const on = this.agents()
    return on.find(a => a.id === this.s.defaultAgent)?.id ?? on[0]?.id ?? this.s.defaultAgent
  }

  defaultPool(): Pool {
    return this.s.defaultPool
  }

  // What the owner picked in a chat for this agent (the model, the effort, the speed), as the value's id under the setting's category (or
  // its id): the pane applies what the agent offers to a new session.
  preferredConfig(agentId: string): Record<string, string> {
    return configOf(this.s.chatConfig, agentId)
  }

  // A pick the owner made in a chat, kept for the next new chat of that agent. Only an agent in the settings is remembered.
  rememberConfig(agentId: string, key: string, value: string): void {
    if (this.find(agentId) === undefined) return
    // OpenCode keeps the last model set over ACP as its own default, also outside Obsidian: told once, the first time.
    if (agentId === 'opencode' && key === 'model' && !this.s.openCodeModelTold) {
      new Notice('OpenCode keeps this model as its default for new sessions everywhere (the terminal and its app too), not only in this chat.', 15000)
      this.s.openCodeModelTold = true
      this.b.persist()
    }
    const next = withConfig(this.s.chatConfig, agentId, key, value)
    if (next === this.s.chatConfig) return
    this.s.chatConfig = next
    this.b.persist()
  }

  // The claude.exe the adapter is told to use, only when that file is there: otherwise the adapter finds its own.
  private exe(): string | undefined {
    const given = this.s.claudeExe.trim()
    const path = given === '' ? defaultClaudeExe() : given
    return isFile(path) ? path : undefined
  }

  // ---- The API key: Obsidian's secret storage, never data.json and never shown

  private secrets(): Secrets | undefined {
    const store = (this.b.app as unknown as { secretStorage?: Secrets }).secretStorage
    return store !== undefined && typeof store.getSecret === 'function' && typeof store.setSecret === 'function' ? store : undefined
  }

  private keyOf(agentId: string): string | undefined {
    try {
      const value = this.secrets()?.getSecret(keyId(agentId))
      return typeof value === 'string' && value.trim() !== '' ? value : undefined
    } catch {
      return undefined
    }
  }

  hasSecretStore(): boolean {
    return this.secrets() !== undefined
  }

  hasKey(agentId: string): boolean {
    return this.keyOf(agentId) !== undefined
  }

  // An empty key takes the key out.
  setKey(agentId: string, value: string): void {
    const store = this.secrets()
    if (store === undefined) throw new Error('This version of Obsidian has no secret storage. Update Obsidian to 1.11.4 or later.')
    store.setSecret(keyId(agentId), value.trim())
  }

  apiAllowed(agentId: string): { ok: boolean; why?: string } {
    const agent = this.find(agentId)
    if (agent === undefined) return { ok: false, why: 'That chat agent is not in the lean-gate settings.' }
    if (!agent.pools.includes('api')) return { ok: false, why: `${agent.name} does not use an API key.` }
    if (this.secrets() === undefined) return { ok: false, why: 'This version of Obsidian has no secret storage, so the API key cannot be used. Update Obsidian to 1.11.4 or later, then add the key in the lean-gate settings.' }
    if (this.keyOf(agentId) === undefined) return { ok: false, why: `There is no API key for ${agent.name}. Add the key in the lean-gate settings.` }
    const cap = capOf(this.s.capUsd, agentId)
    if (capReached(this.d.ledger, agentId, cap, new Date())) return { ok: false, why: `${agent.name} has reached its daily API limit of ${money(cap ?? 0)}. Raise the limit in the lean-gate settings, or wait for tomorrow.` }
    return { ok: true }
  }

  private mustAllowApi(agentId: string): void {
    const allowed = this.apiAllowed(agentId)
    if (!allowed.ok) throw new Error(allowed.why ?? 'The API key cannot be used.')
  }

  // The first API turn of a session asks once, with what the key has cost today. A session that was asked before (it is resumed) does
  // not ask again. The pane does not ask: this is the only place.
  private async confirmApi(agent: ChatAgent, resume: string | undefined): Promise<boolean> {
    if (resume !== undefined && this.d.ledger.firstApiAsked.includes(resume)) return true
    const cap = capOf(this.s.capUsd, agent.id)
    const spent = `Spent with this key today: ${money(this.todayUsd(agent.id, 'api'))}${cap === undefined ? '' : ` of ${money(cap)}`}.`
    // Claude Code always tells its price; for every other agent it is known once it has told one.
    const uncounted = agent.id === 'claude-code' || hasPriced(this.d.ledger, agent.id) ? [] : [`${agent.name} has reported no price so far. While it reports none, its cost is not counted and the daily limit cannot stop it.`]
    const yes = await ask(this.b.app, { title: `Pay with the API key for ${agent.name}?`, lines: ['This chat is paid from your API credits, not from your plan.', spent, ...uncounted], yes: 'Use the API key' })
    return yes !== undefined
  }

  // Kept in data.json (the newest 500), so a session picked from the list days later is not asked about again.
  private rememberApi(sessionId: string): void {
    const asked = this.d.ledger.firstApiAsked
    if (!asked.includes(sessionId)) asked.push(sessionId)
    if (asked.length > MAX_ASKED) asked.splice(0, asked.length - MAX_ASKED)
    this.b.persist()
  }

  // ---- Starting a chat

  async start(o: { agentId: string; pool: Pool; cwd: string; resume?: string; key?: string }): Promise<Chat> {
    try {
      return await this.startChat(o)
    } catch (error) {
      // A side session that cannot start tells the chat that asked why.
      const side = o.key === undefined ? undefined : this.sides.get(o.key)
      if (side !== undefined) side.why = error instanceof Error ? error.message : 'Something went wrong.'
      throw error
    }
  }

  private async startChat(o: { agentId: string; pool: Pool; cwd: string; resume?: string; key?: string }): Promise<Chat> {
    const agent = this.find(o.agentId)
    if (agent === undefined) throw new Error('That chat agent is not in the lean-gate settings.')
    if (!agent.enabled) throw new Error(`${agent.name} is switched off. Switch it on in the lean-gate settings.`)
    if (agent.command.trim() === '') throw new Error(`${agent.name} has no command. Give it in the lean-gate settings.`)
    if (!agent.pools.includes(o.pool)) throw new Error(`${agent.name} does not offer the ${poolName(o.pool)} pool.`)
    // A folder that is not there makes the system say the command is missing, which sends the owner looking in the wrong place.
    if (!isDir(o.cwd)) throw new Error(o.cwd === '' ? 'No folder was given for the chat.' : `The folder ${o.cwd} does not exist.`)
    let key: string | undefined
    if (o.pool === 'api') {
      this.mustAllowApi(agent.id)
      if (!(await this.confirmApi(agent, o.resume))) throw new Error('Cancelled. The API key was not used.')
      // The window can stay open a long time, also after the plugin went: the cap and the key are looked at again.
      this.mustRun()
      this.mustAllowApi(agent.id)
      key = this.keyOf(agent.id)
    }
    const env = envFor(process.env, agent, o.pool, key, this.exe(), process.platform, this.s.chatAgents)
    const vault = this.b.vaultPath()
    const mcp = o.key === undefined ? undefined : await this.toolsFor(o.key, o.cwd)
    this.mustRun()
    const starting = this.b.chatEngine.start({
      agent,
      pool: o.pool,
      env,
      cwd: o.cwd,
      resume: o.resume,
      // The config folder holds every plugin; this plugin's own folder is named too, so its short 8.3 name is refused as well. _lean holds
      // the owner's settings, job requests and allowed sites (browser.md); the vault's PROJECTS.md and RULES.md stay writable.
      noWrite: vault === undefined ? [] : [join(vault, this.b.app.vault.configDir), join(vault, this.b.app.vault.configDir, 'plugins', 'lean-gate'), join(vault, '_lean')],
      ...(mcp === undefined ? {} : { mcp: [mcp] }),
    })
    // The tools go with the program that was given them: a switch that fails leaves the chat that goes on with its own.
    const toolsGone = (): void => {
      if (o.key !== undefined && mcp !== undefined) this.tools?.release(o.key, mcp)
    }
    const raw = await starting.catch((error: unknown) => {
      toolsGone()
      throw error
    })
    raw.on(e => {
      if (e.kind === 'exit') toolsGone()
    })
    // Every turn of an API chat passes the cap, whoever sends it: the pane, the note timer or a fallback.
    const capped = o.pool === 'api' ? gated(raw, () => this.mustAllowApi(agent.id)) : raw
    const own = o.key
    const chat = own === undefined ? capped : noted(capped, () => this.takeNotes(own), lines => this.notes.set(own, [...lines, ...(this.notes.get(own) ?? [])]))
    this.track(chat, agent, o.pool, own)
    const side = own === undefined ? undefined : this.sides.get(own)
    // Only with the agent it started with: a switch to another agent is the owner's own doing, and its modes are others.
    if (side !== undefined && side.agentId === agent.id) await this.sameRights(chat, side.mode)
    // A new session is unsent until its first turn begins (track); one picked from the list was sent to before.
    if (o.resume === undefined) {
      noteUnsent(this.d.unsent, agent.id, chat.sessionId)
      this.b.persist()
    }
    if (o.pool === 'api') this.rememberApi(chat.sessionId)
    return chat
  }

  // The host listens first (the engine hands what it held back to every listener): cost goes to the ledger, limits to the shared
  // limits (only an Account chat's: they are the plan's limits), the mode is kept, a side session's first turn is told to the chat that
  // asked, and a chat whose program ended is no longer live.
  private track(chat: Chat, agent: ChatAgent, pool: Pool, key: string | undefined): void {
    const state = { key, mode: '' }
    this.live.set(chat, state)
    chat.on(e => {
      if (e.kind === 'cost') this.record(chat.sessionId, agent.id, pool, e)
      else if (e.kind === 'limits' && pool === 'account') this.setLimits(e.limits, agent.id)
      else if (e.kind === 'mode') state.mode = e.mode
      else if (e.kind === 'exit') this.live.delete(chat)
      else if (e.kind === 'busy' && e.busy && noteSent(this.d.unsent, chat.sessionId)) this.b.persist()
      else if (e.kind === 'busy' && !e.busy && key !== undefined) this.turnEnded(key)
    })
  }

  // The newest chat a conversation runs.
  private chatOf(key: string): [Chat, { key?: string; mode: string }] | undefined {
    return Array.from(this.live).reverse().find(([, state]) => state.key === key)
  }

  // A side session never gets more rights than the chat that asked (E12): it runs in the asker's mode, or it does not start.
  private async sameRights(chat: Chat, mode: string): Promise<void> {
    if (mode === '') return
    try {
      await chat.setMode(mode)
    } catch (error) {
      chat.close()
      this.live.delete(chat)
      throw error
    }
  }

  // The lines that wait for this chat's next prompt, taken.
  private takeNotes(key: string): string[] {
    const lines = this.notes.get(key) ?? []
    this.notes.delete(key)
    return lines
  }

  // A side session's first turn has ended: the chat that asked hears of it with its next prompt.
  private turnEnded(key: string): void {
    const side = this.sides.get(key)
    if (side === undefined || side.ran) return
    side.ran = true
    this.notes.set(side.parent, [...(this.notes.get(side.parent) ?? []), endedNote(side.title, key)])
  }

  // ---- The `obsidian` tools of a chat (E12)

  // main.ts hands the tool server over once it has made it.
  useTools(server: ToolServer): void {
    this.tools = server
  }

  // None while there is no server, or when it cannot take the chat (it says so itself).
  async toolsFor(key: string, cwd: string): Promise<McpServerSpec | undefined> {
    return await this.tools?.register(key, cwd).catch(() => undefined)
  }

  releaseTools(key: string): void {
    this.tools?.release(key)
  }

  // A yes or no card in the chat `key` (the tool server asks about a new site). No open chat, or no answer: undefined.
  async confirmIn(key: string, spec: ConfirmSpec): Promise<boolean | undefined> {
    return await this.conversationsOf(key)?.get(key)?.confirm(spec)
  }

  // ---- Side sessions: chats a chat starts, behind the one on screen

  // What was asked, checked: the asking chat is open, the folder is real, and there is room for one more.
  private asked(from: string, o: SideAsk, within: boolean): Asked {
    const { title, prompt, cwd } = sideRequest(o)
    const chats = this.conversationsOf(from)
    const asker = chats?.get(from)
    if (chats === undefined || asker === undefined) throw new Error('This chat is not open any more.')
    const base = asker.info().cwd
    let folder = base
    if (cwd !== undefined) {
      if (!isAbsolute(cwd) || !isDir(cwd)) throw new Error(`${cwd} is not a folder on this computer. Give its full path.`)
      folder = realpathSync.native(cwd)
      // Without a card a side session stays in the asker's folder or below it: real paths, so a link cannot lead out.
      if (within && !withinFolder(realpathSync.native(base), folder, process.platform === 'win32')) {
        throw new Error(`start_session only starts in ${base} or a folder below it. Use propose_session for another folder.`)
      }
    }
    this.mustHaveRoom(chats)
    return { asker, title, prompt, cwd: folder }
  }

  // Asked again when the side session starts: several cards can wait for their yes at once.
  private mustHaveRoom(chats: Conversations): void {
    if (chats.list().filter(i => i.parent !== undefined && i.state !== 'ended').length >= MAX_SIDE_CHATS) {
      throw new Error(`${MAX_SIDE_CHATS} side sessions are open already. Close one before starting another.`)
    }
  }

  private async propose(from: string, o: SideAsk): Promise<{ accepted: boolean; key?: string }> {
    const asked = this.asked(from, o, false)
    const yes = await asked.asker.confirm({ title: `Start a side session: ${asked.title}`, lines: [`Folder: ${asked.cwd}`, asked.prompt], yes: 'Start it' })
    if (!yes) return { accepted: false }
    return { accepted: true, key: await this.startSide(from, asked) }
  }

  // Behind the chat on screen, with the asker's agent and pool. An API session asks about the key once, as every new one does.
  private async startSide(from: string, o: Asked): Promise<string> {
    const chats = this.conversationsOf(from)
    if (chats === undefined) throw new Error('This chat is not open any more.')
    this.mustHaveRoom(chats)
    const { agentId, pool } = o.asker.info()
    const chat = await chats.open({ agentId, pool, cwd: o.cwd, title: o.title, prompt: o.prompt, parent: from }, false)
    if (chat.info().sessionId === undefined) throw new Error(`The side session did not start. ${this.sides.get(chat.key)?.why ?? 'Its chat says why.'}`)
    return chat.key
  }

  // A chat reads itself and the sessions it started, nothing else.
  private read(from: string, key: string): { info: ChatInfo; lastAnswer: string } | undefined {
    const chat = this.conversationsOf(from)?.get(key)
    const info = chat?.info()
    if (chat === undefined || info === undefined || (info.key !== from && info.parent !== from)) return undefined
    return { info, lastAnswer: chat.lastAnswer() }
  }

  // ---- Cost

  // A turn's own cost is added to the day and the session (each program of a resumed session counts from its own start, chat-map.ts).
  // The host is the only one that records: the panes read the totals back.
  private record(sessionId: string, agentId: string, pool: Pool, cost: Extract<ChatEvent, { kind: 'cost' }>): void {
    if (cost.turnUsd === undefined) return
    addCost(this.d.ledger, sessionId, agentId, pool, cost.turnUsd, new Date())
    this.b.persist()
  }

  todayUsd(agentId: string, pool: Pool): number {
    return ledgerToday(this.d.ledger, agentId, pool, new Date())
  }

  sessionUsd(sessionId: string): number {
    return ledgerSession(this.d.ledger, sessionId)
  }

  // The shared limits come from the chat agent that reported them last; its account is out of room while one of its bars is full.
  // A reset time of 0 is unknown, and the bar then counts as still full.
  private accountFull(agentId: string): boolean {
    const l = this.d.limits
    if (l === undefined || agentId !== l.agent) return false
    return [l.fiveHour, l.sevenDay].some(x => x !== undefined && x.used >= 1 && (x.resetsAt === 0 || x.resetsAt * 1000 > Date.now()))
  }

  fallbacks(exceptAgentId: string, exceptPool: Pool): { agentId: string; pool: Pool; label: string; todayUsd: number }[] {
    const out: { agentId: string; pool: Pool; label: string; todayUsd: number }[] = []
    for (const agent of this.agents()) {
      for (const pool of agent.pools) {
        if (agent.id === exceptAgentId && pool === exceptPool) continue
        if (pool === 'api' ? !this.apiAllowed(agent.id).ok : this.accountFull(agent.id)) continue
        out.push({ agentId: agent.id, pool, label: `${agent.name} (${poolName(pool)})`, todayUsd: this.todayUsd(agent.id, pool) })
      }
    }
    return out
  }

  // ---- The answer cache: a note of this vault only, keyed by its saved time when the question was asked, so an edit makes it a miss

  // The owner's ponytail and grill settings, read fresh as a chat starts.
  workStyle(): WorkStyle {
    return workStyleNow(this.b.vaultPath())
  }

  noteMtime(notePath: string): number | undefined {
    const file = this.b.app.vault.getAbstractFileByPath(notePath)
    return file instanceof TFile ? file.stat.mtime : undefined
  }

  cachedAnswer(question: string, notePath: string, mtime: number, agentId: string): string | undefined {
    if (question.length > QUESTION_CHARS) return undefined
    return getAnswer(this.d.answers, cacheKey(question, notePath, mtime, agentId), Date.now())
  }

  // mtime is the note's saved time when the question was asked; the pane saves only when it is still that (chat-view-parts cacheable).
  saveAnswer(question: string, notePath: string, mtime: number, agentId: string, answer: string): void {
    if (question.length > QUESTION_CHARS || answer.length > ANSWER_CHARS) return
    putAnswer(this.d.answers, cacheKey(question, notePath, mtime, agentId), answer, Date.now())
    this.b.persist()
  }

  async confirm(o: ConfirmSpec): Promise<boolean> {
    return (await ask(this.b.app, o)) !== undefined
  }

  // A link from agent text: only http(s), and only after the owner saw its host and said yes.
  async openLink(url: string): Promise<void> {
    const safe = safeUrl(url)
    if (safe === undefined) throw new Error('Only web links (http or https) can be opened from the chat.')
    if (await this.confirm({ title: `Open a link to ${safe.host}?`, lines: [safe.href], yes: 'Open link' })) window.open(safe.href, '_blank', 'noopener,noreferrer')
  }

  handoff(turns: Turn[]): string {
    return handoffText(turns, HANDOFF_CHARS)
  }

  // ---- Where a chat starts

  // The nearest folder above the note (the vault's own top included) that holds an AGENTS.md or a CLAUDE.md, as a path on disk. With no
  // note open only the vault's top is looked at, so a chat that starts when the pane opens does not have to ask.
  projectFolder(notePath: string | undefined): string | undefined {
    const base = this.b.vaultPath()
    if (base === undefined) return undefined
    const folders = notePath === undefined ? [] : notePath.split('/').slice(0, -1)
    for (let n = folders.length; n >= 0; n--) {
      const dir = folders.slice(0, n).join('/')
      if (['AGENTS.md', 'CLAUDE.md'].some(f => this.b.app.vault.getAbstractFileByPath(inFolder(dir, f)) instanceof TFile)) return join(base, dir)
    }
    return undefined
  }

  async pickFolder(): Promise<string | undefined> {
    const typed = await ask(this.b.app, {
      title: 'Which folder should the chat work in?',
      lines: ['The chat agent starts in this folder and can read and change the files in it.'],
      input: { label: 'Folder', value: this.b.vaultPath() ?? '' },
      yes: 'Start here',
      check: value => (isAbsolute(value.trim()) && isDir(value.trim()) ? undefined : 'That is not a folder on this computer. Give its full path.'),
    })
    return typed === undefined ? undefined : resolve(typed.trim())
  }

  noteOpen(): string | undefined {
    return this.b.app.workspace.getActiveFile()?.path
  }

  // The note's place on disk, which a chat started in a folder below the vault's top can still open.
  private absolute(notePath: string): string {
    const base = this.b.vaultPath()
    return base === undefined ? notePath : join(base, notePath)
  }

  // ---- Limits

  // The last limits an Account chat agent reported, kept in data.json with the time they were read and the agent that said them, so the
  // bars are there at once when Obsidian starts (the panes mark their age).
  limits(): Limits | undefined {
    return this.d.limits
  }

  onLimits(cb: (l: Limits) => void): () => void {
    this.limitListeners.add(cb)
    return () => this.limitListeners.delete(cb)
  }

  private setLimits(l: Limits, agentId: string): void {
    // A report with no bar in it (a login whose plan the agent cannot read) leaves the last good one as it was.
    if (l.fiveHour === undefined && l.sevenDay === undefined) return
    const kept: Limits = { ...l, agent: agentId }
    this.d.limits = kept
    this.b.persist()
    for (const cb of [...this.limitListeners]) {
      try {
        cb(kept)
      } catch {
        // A pane that fails to draw must not stop the others.
      }
    }
  }

  // ---- Sessions: the ones this plugin started (kept in data.json), the chat agents' own lists and the desktop app's records

  saveSession(row: { id: string; agent: string; title: string; cwd: string; created: number; lastActivity: number }): void {
    const own = this.d.ownSessions
    const known = own.find(s => s.id === row.id)
    if (known !== undefined) known.lastActivity = Math.max(known.lastActivity, row.lastActivity)
    else own.push({ id: row.id, agent: row.agent, title: oneLine(row.title, TITLE_CHARS) || 'Chat', cwd: row.cwd, created: row.created, lastActivity: row.lastActivity, archived: false })
    if (own.length > MAX_OWN) {
      own.sort((x, y) => x.lastActivity - y.lastActivity)
      own.splice(0, own.length - MAX_OWN)
    }
    this.b.persist()
  }

  savedQueue(sessionId: string): SavedQueue | undefined {
    return Object.entries(this.d.queues ?? {}).find(([id]) => id === sessionId)?.[1]
  }

  // At once, not after persist's moment: a reload must not lose a queued message, nor bring back one already handed over.
  saveQueue(sessionId: string, queue: SavedQueue | undefined): Promise<void> {
    const all = this.d.queues ?? {}
    const next = withQueue(all, sessionId, queue)
    if (next !== all) {
      this.d.queues = next
      this.queueWritten = this.b.flush()
    }
    return this.queueWritten
  }

  renameSession(id: string, title: string): void {
    const session = this.d.ownSessions.find(s => s.id === id)
    const clean = oneLine(title, TITLE_CHARS)
    if (session === undefined || clean === '') return
    session.title = clean
    this.b.persist()
  }

  archiveSession(id: string): void {
    const session = this.d.ownSessions.find(s => s.id === id)
    if (session === undefined) return
    session.archived = true
    this.b.persist()
  }

  // One agent's own list. An agent that cannot start, or does not answer in time, gives no rows and is asked again next time; a list that
  // came is kept, without its live marks (the host knows which chats are live, and those change faster than the list is asked for).
  private async listFor(agent: ChatAgent): Promise<SessionRow[]> {
    const hit = this.listed.get(agent.id)
    if (hit !== undefined && Date.now() - hit.at < LIST_KEEP_MS) return hit.rows
    const env = envFor(process.env, agent, 'account', undefined, this.exe(), process.platform, this.s.chatAgents)
    const answer = await within<SessionRow[] | undefined>(LIST_WAIT_MS, this.b.chatEngine.list(agent, env), undefined)
    if (answer === undefined) return []
    const rows = answer.map(r => ({ ...r, live: false }))
    this.listed.set(agent.id, { at: Date.now(), rows })
    return rows
  }

  private async appRecords(): Promise<AppRecord[]> {
    const dir = this.s.appRecordsDir
    if (dir === '') return []
    const hit = this.records
    if (hit !== undefined && hit.dir === dir && Date.now() - hit.at < RECORDS_KEEP_MS) return hit.rows
    const rows = (await readAppRecords(dir).catch(() => ({ records: [], skipped: 0 }))).records
    this.records = { dir, at: Date.now(), rows }
    return rows
  }

  savedTitle(sessionId: string): string | undefined {
    return this.d.ownSessions.find(s => s.id === sessionId)?.title
  }

  async sessions(): Promise<SessionRow[]> {
    const [lists, app] = await Promise.all([Promise.all(this.agents().map(a => this.listFor(a).catch((): SessionRow[] => []))), this.appRecords()])
    const on = new Set(this.agents().map(a => a.id))
    const live = new Set(Array.from(this.live.keys(), c => c.sessionId))
    // A session of a chat agent that is switched off cannot be resumed, so it is not listed.
    // A session started here and never sent to is not listed, though an agent (OpenCode) keeps it in its own list.
    const unsent = new Set(this.d.unsent)
    const listed = lists.flat().filter(r => !unsent.has(r.id))
    return mergeSessions(listed, app, this.d.ownSessions, live, Date.now()).filter(r => on.has(r.agent))
  }

  // ---- Panes and the chats in them

  addPane(pane: ChatView): void {
    this.panes.push(pane)
    pane.report()
  }

  removePane(pane: ChatView): void {
    const at = this.panes.indexOf(pane)
    if (at >= 0) this.panes.splice(at, 1)
    const next = this.newestPane()
    if (next === undefined) this.timer.setReady(false)
    else next.report()
  }

  newestPane(): ChatView | undefined {
    return this.panes.at(-1)
  }

  async showOpen(sessionId: string): Promise<boolean> {
    for (const pane of this.panes) {
      const open = pane.chats.list().find(i => i.sessionId === sessionId)
      if (open === undefined) continue
      await this.b.app.workspace.revealLeaf(pane.leaf)
      pane.chats.show(open.key)
      return true
    }
    return false
  }

  // The chats of the newest pane, undefined until a chat pane is open.
  conversations(): Conversations | undefined {
    return this.panes.at(-1)?.chats
  }

  private conversationsOf(key: string): Conversations | undefined {
    return this.panes.find(p => p.chats.get(key) !== undefined)?.chats
  }

  // Every chat that is open: in the panes, and of a closed pane while the owner decides.
  private openChats(): ChatInfo[] {
    return [...this.panes.flatMap(p => p.chats.list()), ...[...this.held].flatMap(h => h.items.map(i => i.conv.info()))]
  }

  private async showChat(key: string): Promise<void> {
    const pane = this.panes.find(p => p.chats.get(key) !== undefined)
    if (pane === undefined) {
      if ([...this.held].some(h => h.items.some(i => i.conv.key === key))) throw new Error('The pane of this chat was closed. Answer the question about closing it first.')
      return
    }
    await this.b.app.workspace.revealLeaf(pane.leaf)
    pane.chats.show(key)
  }

  // ---- lean-gate requests in the chats that filed them (G11)

  // Given every request file read: each open chat draws and updates the cards of its own. Answers the keys of the chats that need you
  // for those only.
  showRequests(all: readonly RequestItem[]): Set<string> {
    const only = new Set<string>()
    for (const pane of this.panes) for (const i of pane.chats.list()) if (pane.chats.get(i.key)?.showRequests(all, this.requestDesk) === true) only.add(i.key)
    return only
  }

  // The answer goes to the chat that filed the request as its next message. A chat that is not open gets nothing, and one that cannot
  // take it now says why; lean-gate's own note takes the answer to the agent either way.
  private tellChat(all: readonly RequestItem[], r: RequestItem): void {
    for (const pane of this.panes) {
      const info = pane.chats.list().find(i => r.session !== '' && i.sessionId === r.session)
      const chat = info === undefined ? undefined : pane.chats.get(info.key)
      if (info === undefined || chat === undefined) continue
      const why = info.state === 'ended' ? 'the chat agent had stopped' : info.pool === 'api' ? this.apiAllowed(info.agentId).why : undefined
      chat.showRequests(all, this.requestDesk, why === undefined ? undefined : { id: r.id, why })
      if (why === undefined) void chat.tell(answerMessage(r)).catch(() => new Notice('lean-gate could not send the answer of a request to its chat. It still reaches the agent with its next message.'))
      return
    }
  }

  // Before a chat of `o` starts: a side session takes the asker's chat agent and mode.
  opening(key: string, o: OpenOptions): void {
    if (o.parent === undefined) return
    this.sides.set(key, { parent: o.parent, title: o.title ?? 'Side session', agentId: o.agentId ?? '', mode: this.chatOf(o.parent)?.[1].mode ?? '', ran: false })
  }

  // A chat was closed. Its program takes a moment to end, so its session stops counting as live here and now.
  closed(key: string): void {
    for (const [chat, state] of this.live) if (state.key === key) this.live.delete(chat)
    this.sides.delete(key)
    this.notes.delete(key)
  }

  stopping(): boolean {
    return this.ending
  }

  // Nobody would end a chat that starts after the plugin went.
  private mustRun(): void {
    if (this.ending) throw new Error('lean-gate was switched off, so the chat did not start.')
  }

  // The pane was closed while chats worked, ran something in the background or had queued messages that cannot be kept: they go on
  // until the owner says. Anything but a yes brings the pane back with them.
  async keepRunning(held: HeldChats, working: number, lost: string[] = []): Promise<void> {
    this.held.add(held)
    const runs = held.items.some(i => this.running.closing(i.conv.key).length > 0)
    const end = await this.confirm(
      lost.length === 0
        ? {
            title: working === 1 ? 'End the chat that is working?' : `End ${working} working chats?`,
            lines: ['You closed the chat pane. Cancel opens it again with the chats still running.'],
            yes: working === 1 ? 'End it' : 'End them',
          }
        : { title: runs ? 'Close the chats and stop what runs?' : 'Close the chats?', lines: ['You closed the chat pane. Ending its chats would lose:', ...lost], yes: runs ? 'Stop them and close' : 'Close anyway', no: 'Keep the chat open' },
    )
    if (!this.held.delete(held)) return
    if (end) held.end()
    else await (await this.pane()).adopt(held)
  }

  // The chat agent and pool a chat opens with when none is named.
  filled(o: OpenOptions): OpenOptions {
    const agentId = o.agentId ?? this.defaultAgentId()
    return { ...o, agentId, pool: o.pool ?? poolFor(this.find(agentId), this.defaultPool()), cwd: o.cwd || undefined }
  }

  // Shows the chat pane (a new one in the right sidebar when there is none) and opens a chat in it.
  async openChat(o: OpenOptions): Promise<void> {
    await (await this.pane()).openChat(this.filled(o))
  }

  async showList(): Promise<void> {
    await (await this.pane()).showList()
  }

  // The chat pane, shown, and ready to be used.
  private async pane(): Promise<ChatView> {
    const leaf = await this.b.reveal(CHAT_VIEW)
    // Obsidian before 1.7.2 has no deferred views, so no such method.
    await leaf.loadIfDeferred?.()
    if (!(leaf.view instanceof ChatView)) throw new Error('The chat pane did not open.')
    return leaf.view
  }

  // ---- The open note (not in ChatHost: main.ts tells the host which note is open)

  noteOpened(path: string | undefined): void {
    this.timer.opened(path)
  }

  setNoteDelay(seconds: number): void {
    this.timer.setDelay(seconds * 1000)
  }

  // The pane says when the chat on screen is open and waiting for the owner, which is when the note timer may speak.
  setChatReady(ready: boolean): void {
    this.timer.setReady(ready)
  }

  // The pane says it sent the open note's path itself, so the wait does not send it a second time.
  noteAsked(path: string): void {
    this.timer.asked(path)
  }

  // The timer's message: the note's place on disk, to the chat on screen, with a reminder that keeps the answer short.
  private noteContext(path: string): void {
    const key = this.panes.at(-1)?.shownKey()
    const chat = key === undefined ? undefined : this.chatOf(key)?.[0]
    if (chat !== undefined) void chat.send(`Open note: ${this.absolute(path)} (context only, no reply needed)`).catch(() => undefined)
  }

  // "Ask about this note" from the command and the menus: the pane is shown and takes the note and the selected text along with the
  // question the owner types next.
  async askAbout(path: string, selection: string): Promise<void> {
    const view = await this.pane()
    await view.askAbout(path, selection)
  }

  // ---- Settings the tab asks for

  // Copies what Agent Client keeps of its agents (never its keys or environment). Says in a sentence what happened.
  async importFromAgentClient(): Promise<string> {
    let raw: unknown
    try {
      const text = await this.b.app.vault.adapter.read(`${this.b.app.vault.configDir}/plugins/agent-client/data.json`)
      if (text.length > MAX_IMPORT) return "Agent Client's settings file is too big to read."
      raw = JSON.parse(text)
    } catch {
      return "Agent Client's settings were not found in this vault."
    }
    const found = importAgentClient(raw)
    if (found.length === 0) return 'Agent Client has no agents to copy.'
    const usable = found.filter(a => importedAs(a) !== undefined).length
    this.s.chatAgents = mergeImported(this.s.chatAgents, found)
    this.b.persist()
    const skipped = found.length - usable
    return `Copied ${usable} agents from Agent Client${skipped === 0 ? '' : `; skipped ${skipped} with an id, command or arguments this plugin cannot keep`}. Its keys and environment were not copied.`
  }

  dispose(): void {
    this.ending = true
    this.b.app.workspace.offref(this.quit)
    this.timer.dispose()
    this.limitListeners.clear()
    for (const held of this.held) held.end()
    this.held.clear()
    this.live.clear()
    void this.tools?.stop().catch(() => undefined)
  }
}
