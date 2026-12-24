// The chat engine: starts a chat agent's program, speaks the Agent Client Protocol (ACP) with it over its standard input and output,
// and turns what it says into ChatEvents (the mapping itself is in chat-map.ts). One program and one session per chat. What only one
// agent offers is optional, so any ACP agent works. A program is never started through a shell, the environment is the one the
// caller built, and no value of it is ever logged.
import { spawn, type ChildProcess } from 'child_process'
import { lstat, mkdir, readFile, realpath, stat, writeFile } from 'fs/promises'
import { homedir } from 'os'
import { dirname, isAbsolute } from 'path'
import { Readable, Writable } from 'stream'
import {
  PROTOCOL_VERSION,
  RequestError,
  client,
  methods,
  ndJsonStream,
  type ClientApp,
  type ClientCapabilities,
  type ClientConnection,
  type CreateElicitationResponse,
  type NewSessionRequest,
  type ReadTextFileRequest,
  type RequestPermissionRequest,
  type RequestPermissionResponse,
  type SendRequestOptions,
  type WriteTextFileRequest,
} from '@agentclientprotocol/sdk/unstable'

import {
  askOf,
  capsOf,
  changeOf,
  changed,
  claudeCodeOf,
  contentOf,
  costEvent,
  errorText,
  insideRoot,
  launchFor,
  limitsOf,
  mapUpdate,
  mcpOf,
  modesOf,
  newState,
  promptOf,
  questionOf,
  resumeHow,
  rowsOf,
  startConfig,
  startProblem,
  steeredAs,
  taskOf,
  turnDone,
  turnFailed,
  turnStart,
  workOf,
  writeBlocked,
  type Asked,
  type MapState,
} from './chat-map'
import type { Answers, Attachment, Caps, Chat, ChatAgent, ChatEvent, Engine, SessionRow, StartOptions, Steered } from './chat-types'
import { isSecretPath } from './lean'
import { isFile, readHead, killTree } from './run'

const WIN = process.platform === 'win32'
// How long each step may take before the agent counts as not answering. A turn has no limit: the owner stops it.
const WAIT = { init: 30_000, open: 90_000, replay: 600_000, quota: 8_000, list: 20_000, config: 30_000 } as const
const MAX_STDERR = 4096
// Events kept for a listener that attaches later (the replay of an old session can be long); when full, the oldest DROP_HELD go at once.
const MAX_HELD = 20_000
const DROP_HELD = 2_000
const MAX_FILE = 5 * 1024 * 1024
const MAX_PAGES = 20
const MAX_LISTED = 2000
const CLOSE_GRACE_MS = 1500

// What this side can do, as the agent is told in `initialize`. `subagents` is what makes the claude-agent-acp adapter send subagents as
// sessions of their own, and `elicitation.form` what turns on its question cards (AskUserQuestion). No terminal: an agent that wants one
// is refused. No `plan`: the whole task list comes as one `plan` update.
const CLIENT: ClientCapabilities = { fs: { readTextFile: true, writeTextFile: true }, subagents: {}, elicitation: { form: {} } }
// Claude Code's task tools are off in the adapter's sessions unless these are set (probe/ask.mjs), so no task list would come. Of the
// raw SDK messages the one that opens a session is asked for (it names Claude Code's version, the one thing taken from it) and the
// task messages, which tell of background commands and agents (taskOf). An agent that does not know this `_meta` ignores it.
const SESSION_META = {
  claudeCode: {
    options: { env: { CLAUDE_CODE_ENABLE_TASKS: '1', CLAUDE_CODE_ENABLE_TODO_TOOLS: '1' } },
    emitRawSDKMessages: ['init', 'task_started', 'task_updated', 'task_notification'].map(subtype => ({ type: 'system', subtype })),
  },
}
const NO_CAPS: Caps = { images: false, load: false, list: false, subagents: false, quota: false, steering: false }
const STEER = '_session/steering'
const CANCELLED: RequestPermissionResponse = { outcome: { outcome: 'cancelled' } }

const noop = (): void => undefined
const within = (ms: number): SendRequestOptions => ({ cancellationSignal: AbortSignal.timeout(ms), stopWaitingOnCancel: true })

// ---- The program

interface Proc {
  child: ChildProcess
  conn: ClientConnection
  stderr: () => string
}

async function launch(agent: ChatAgent, env: Record<string, string>): Promise<{ file: string; args: string[] }> {
  const plan = await launchFor(agent.command, agent.args, { platform: process.platform, env, isFile, head: p => readHead(p, 65536).catch(() => undefined) })
  if ('problem' in plan) throw new Error(plan.problem)
  return plan
}

async function checkFolder(cwd: string): Promise<void> {
  if (!isAbsolute(cwd)) throw new Error(`${cwd} is not a full folder path.`)
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- security-ok: only asks whether the folder exists; nothing is read
  const info = await stat(cwd).catch(() => undefined)
  if (info === undefined || !info.isDirectory()) throw new Error(`The folder ${cwd} does not exist.`)
}

function startProcess(plan: { file: string; args: string[] }, env: Record<string, string>, cwd: string, app: ClientApp, onEnd: (code: number | null) => void): Proc {
  // On macOS and Linux it leads a process group of its own, so killTree ends what it started too.
  // security-ok: a program that launchFor found and an argument array, never a shell
  const child = spawn(plan.file, plan.args, { cwd, env, stdio: ['pipe', 'pipe', 'pipe'], shell: false, windowsHide: true, detached: process.platform !== 'win32' })
  const { stdin, stdout, stderr } = child
  if (!stdin || !stdout || !stderr) {
    child.kill()
    throw new Error('The program started without its pipes.')
  }
  // A pipe that breaks after the program ended is not an error of ours.
  const pipes: NodeJS.EventEmitter[] = [stdin, stdout, stderr]
  for (const pipe of pipes) pipe.on('error', noop)
  let tail = ''
  stderr.setEncoding('utf8')
  stderr.on('data', (d: string) => {
    tail = (tail + d).slice(-MAX_STDERR)
  })
  let ended = false
  const end = (code: number | null): void => {
    if (ended) return
    ended = true
    onEnd(code)
  }
  child.once('error', e => {
    tail = `${tail}\n${e.message}`.slice(-MAX_STDERR)
    end(null)
  })
  child.once('close', code => end(code))
  // The pipes can stay open a moment after the program ended, and its last words come in that moment.
  child.once('exit', code => {
    setTimeout(() => end(code), 300)
  })
  // The cast is the usual seam between node's streams and the web streams the protocol library takes.
  const conn = app.connect(ndJsonStream(Writable.toWeb(stdin) as unknown as WritableStream<Uint8Array>, Readable.toWeb(stdout) as unknown as ReadableStream<Uint8Array>))
  return { child, conn, stderr: () => tail }
}

// ---- Files an agent asks for: only under the chat's folder, and not through a link that leads out of it.

/* eslint-disable security/detect-non-literal-fs-filename -- security-ok: every path below went through insideRoot and realpath first */
async function firstExisting(path: string): Promise<string> {
  let probe = path
  for (let i = 0; i < 64; i++) {
    if (await lstat(probe).then(() => true, () => false)) return probe
    const up = dirname(probe)
    if (up === probe) break
    probe = up
  }
  return probe
}

// The path as written (clean), and as it really is: the real path of its deepest existing folder, plus the parts not made yet.
async function inside(root: string, file: string): Promise<{ here: string; real: string }> {
  const here = insideRoot(root, file, WIN)
  if (here === undefined) throw new RequestError(-32602, `${file.slice(0, 120)} is not under the chat's folder.`)
  const existing = await firstExisting(here)
  const real = await realpath(existing)
  if (insideRoot(await realpath(root), real, WIN) === undefined) throw new RequestError(-32602, `${file.slice(0, 120)} leads out of the chat's folder.`)
  return { here, real: `${real}${here.slice(existing.length)}` }
}

async function readInside(root: string, p: ReadTextFileRequest): Promise<string> {
  const { here: file, real } = await inside(root, p.path)
  // A link in the chat's folder can lead into one, so the real path is checked too.
  if (isSecretPath(file) || isSecretPath(real)) throw new RequestError(-32602, `${p.path.slice(0, 120)} is in a Credentials folder, which lean-gate does not read.`)
  const info = await stat(file)
  if (!info.isFile() || info.size > MAX_FILE) throw new RequestError(-32602, 'That is not a file this chat can read (not a file, or over 5 MB).')
  const text = await readFile(file, 'utf8')
  if (p.line == null && p.limit == null) return text
  const from = Math.max(0, (p.line ?? 1) - 1)
  return text
    .split('\n')
    .slice(from, p.limit == null ? undefined : from + p.limit)
    .join('\n')
}

async function writeInside(root: string, p: WriteTextFileRequest, noWrite: readonly string[]): Promise<void> {
  if (p.content.length > MAX_FILE) throw new RequestError(-32602, 'The file is too large to write from here (over 5 MB).')
  const { here: file, real } = await inside(root, p.path)
  if (isSecretPath(file) || isSecretPath(real)) throw new RequestError(-32602, `${p.path.slice(0, 120)} is in a Credentials folder, which lean-gate does not change.`)
  // Obsidian's own settings and every plugin's code live there, and lean-gate's settings in _lean: a write could change this plugin's
  // commands, plant code or move the owner's limits. Both the path as written and the real one are checked (a link in the chat's
  // folder can lead there), against the barred folders as written and as they really are.
  const hit = async (dirs: readonly string[]): Promise<boolean> => {
    const barred = [...dirs, ...(await Promise.all(dirs.map(d => realpath(d).catch(() => d))))]
    return writeBlocked(file, barred, WIN) || writeBlocked(real, barred, WIN)
  }
  const ours = (d: string): boolean => /[\\/]_lean$/i.test(d)
  const obsidians = await hit(noWrite.filter(d => !ours(d)))
  if (obsidians || (await hit(noWrite.filter(ours)))) {
    throw new RequestError(-32602, `${p.path.slice(0, 120)} is in ${obsidians ? "Obsidian's" : "lean-gate's"} settings folder, which this chat may not change.`)
  }
  await mkdir(dirname(file), { recursive: true })
  // shortcut: written in place, so a failed write can leave a partial file (the agent's own tools do the same); write to a temp file and rename if that ever matters.
  await writeFile(file, p.content, 'utf8')
}
/* eslint-enable security/detect-non-literal-fs-filename */

// ---- One chat

class AcpChat implements Chat {
  sessionId = ''
  caps: Caps = NO_CAPS
  readonly agentId: string
  private readonly o: StartOptions
  private readonly live: Set<AcpChat>
  private readonly map: MapState
  private proc: Proc | undefined
  private readonly listeners = new Set<(e: ChatEvent) => void>()
  // What the agent says before the first message (the start, the modes, the replay of a saved session) is kept, and every listener that
  // attaches is given it in order, so the host and the pane both see the start. It is dropped when the first message goes.
  private held: ChatEvent[] | undefined = []
  // The start and the latest mode, commands and settings are kept apart from `held`, so a long replay that fills it never pushes them out.
  private readonly pinned = new Map<'started' | 'mode' | 'commands' | 'config', ChatEvent>()
  private busy = false
  private closed = false
  private exited = false
  private killTimer: ReturnType<typeof setTimeout> | undefined
  // The permissions and questions that wait for the owner; child: asked by a subagent's session.
  private readonly asks = new Map<string, { ids: ReadonlySet<string>; child: boolean; resolve: (r: RequestPermissionResponse) => void }>()
  private readonly questions = new Map<string, { asked: Asked; child: boolean; resolve: (r: CreateElicitationResponse) => void }>()
  private askSeq = 0
  private claudeCode = '' // Claude Code's version, once the agent said it
  private mcp: ReturnType<typeof mcpOf> = []

  private constructor(o: StartOptions, live: Set<AcpChat>) {
    this.o = o
    this.live = live
    this.agentId = o.agent.id
    this.map = newState()
  }

  static async open(o: StartOptions, live: Set<AcpChat>): Promise<AcpChat> {
    const chat = new AcpChat(o, live)
    try {
      await chat.init()
    } catch (error) {
      const said = chat.proc?.stderr() ?? ''
      chat.kill()
      const why = startProblem(o.agent.name, error, said)
      const shown = chat.masked(why)
      throw new Error(shown, shown === why ? { cause: error } : undefined)
    }
    return chat
  }

  // What the agent printed, without the secrets it was given: a tool server's token and, when the API key pays, the key.
  private masked(text: string): string {
    const { o } = this
    const tokens = (o.mcp ?? []).flatMap(m => Object.values(m.headers)).flatMap(v => [v, v.split(' ').at(-1) ?? ''])
    const keys = o.pool === 'api' ? Object.entries(o.env).flatMap(([name, v]) => (o.agent.keyVars.includes(name) ? [v] : [])) : []
    return [...tokens, ...keys].filter(v => v.length >= 8).reduce((s, v) => s.split(v).join('[hidden]'), text)
  }

  private get agent(): ClientConnection['agent'] {
    if (this.proc === undefined) throw new Error('The chat agent is not running.')
    return this.proc.conn.agent
  }

  private async init(): Promise<void> {
    const { o } = this
    // Known before anything is waited for, so stopping everything stops this one too.
    this.live.add(this)
    await checkFolder(o.cwd)
    const plan = await launch(o.agent, o.env)
    if (this.closed) throw new Error('the chat was closed')
    this.proc = startProcess(plan, o.env, o.cwd, this.app(), code => this.onEnd(code))
    const init = await this.agent.request(methods.agent.initialize, { protocolVersion: PROTOCOL_VERSION, clientCapabilities: CLIENT }, within(WAIT.init))
    if (init.protocolVersion !== PROTOCOL_VERSION) throw new Error(`it speaks ACP version ${String(init.protocolVersion)}, and this plugin speaks ${PROTOCOL_VERSION}`)
    this.caps = capsOf(init)
    this.mcp = mcpOf(init, o.mcp)
    if (o.resume === undefined) await this.fresh()
    else await this.reopen(resumeHow(init), o.resume)
  }

  private async fresh(): Promise<void> {
    const setup: NewSessionRequest = { cwd: this.o.cwd, mcpServers: this.mcp, _meta: SESSION_META }
    const made = await this.agent.request(methods.agent.session.new, setup, within(WAIT.open))
    if (typeof made.sessionId !== 'string' || made.sessionId === '') throw new Error('it did not give a session id')
    this.sessionId = made.sessionId
    this.map.root = made.sessionId
    this.emit(this.started())
    this.emitModes(made)
    this.emitSettings(made)
  }

  // A saved session: `started` goes first, so the pane is ready for the replay of the conversation that follows.
  private async reopen(how: 'load' | 'resume' | undefined, id: string): Promise<void> {
    if (how === undefined) throw new Error('it cannot reopen a saved chat')
    this.sessionId = id
    this.map.root = id
    this.emit(this.started())
    this.map.replay = true
    try {
      const session = { sessionId: id, cwd: this.o.cwd, mcpServers: this.mcp, _meta: SESSION_META }
      const reply =
        how === 'load'
          ? await this.agent.request(methods.agent.session.load, session, within(WAIT.replay))
          : await this.agent.request(methods.agent.session.resume, session, within(WAIT.open))
      this.emitModes(reply)
      this.emitSettings(reply)
    } finally {
      this.map.replay = false
    }
  }

  // What the agent may ask of this side. A quota report or an update the library cannot read is left out, never fatal.
  private app(): ClientApp {
    return client({ name: 'lean-gate' })
      .onNotification(methods.client.session.update, ctx => this.onUpdate(ctx.params))
      .onNotification(methods.client.quota.statusUpdate, ctx => this.emit({ kind: 'limits', limits: limitsOf(ctx.params, Date.now()) }))
      .onNotification('_claude/sdkMessage', (params: unknown) => params, ctx => {
        for (const e of taskOf(this.map, ctx.params)) this.emit(e)
        // Claude Code says it again at every turn; only a new version is passed on.
        const claudeCode = claudeCodeOf(ctx.params)
        if (claudeCode === undefined || claudeCode === this.claudeCode) return
        this.claudeCode = claudeCode
        this.emit({ kind: 'agent-version', claudeCode })
      })
      .onRequest(methods.client.session.requestPermission, ctx => this.ask(ctx.params, ctx.signal))
      .onRequest(methods.client.elicitation.create, ctx => this.question(ctx.params, ctx.signal))
      .onRequest(methods.client.fs.readTextFile, async ctx => ({ content: await readInside(this.o.cwd, ctx.params) }))
      .onRequest(methods.client.fs.writeTextFile, async ctx => {
        await writeInside(this.o.cwd, ctx.params, this.o.noWrite ?? [])
        return {}
      })
  }

  private onUpdate(params: unknown): void {
    for (const e of [...mapUpdate(this.map, params), ...workOf(this.map, params)]) this.emit(e)
  }

  private started(): ChatEvent {
    return { kind: 'started', sessionId: this.sessionId, agent: this.o.agent.id, pool: this.o.pool, caps: this.caps }
  }

  private emitModes(response: unknown): void {
    const m = modesOf(response)
    if (m === undefined) return
    this.map.modes = m.modes
    this.emit({ kind: 'mode', mode: m.mode, modes: [...m.modes] })
  }

  // The settings the session offers (model, effort, ...), from the answer to session/new, load or resume.
  private emitSettings(answer: unknown): void {
    for (const e of startConfig(this.map, answer)) this.emit(e)
  }

  // The bars: asked by the pane right after the chat opens (refreshQuota) and by the engine after a refusal; the agent pushes the rest.
  private async refreshLimits(): Promise<void> {
    if (!this.caps.quota) return
    try {
      const status = await this.agent.request(methods.agent.quota.status, {}, within(WAIT.quota))
      this.emit({ kind: 'limits', limits: limitsOf(status, Date.now()) })
    } catch {
      // A quota report that does not come leaves the bars as they were.
    }
  }

  // ---- Events

  private emit(e: ChatEvent): void {
    if (this.held !== undefined) this.hold(this.held, e)
    for (const listener of [...this.listeners]) this.deliver(listener, e)
  }

  private deliver(listener: (e: ChatEvent) => void, e: ChatEvent): void {
    try {
      listener(e)
    } catch (error) {
      // The pane's own failure must not stop the chat; only its message is logged.
      console.error('[lean-gate] a chat listener failed:', error instanceof Error ? error.message : 'unknown error')
    }
  }

  // Chunks of one message that are kept are joined, so a long replay is a few events, not thousands.
  private hold(held: ChatEvent[], e: ChatEvent): void {
    if (e.kind === 'started' || e.kind === 'mode' || e.kind === 'commands' || e.kind === 'config') {
      this.pinned.set(e.kind, e)
      return
    }
    const last = held.at(-1)
    if (last?.kind === 'text' && e.kind === 'text' && last.id === e.id && last.role === e.role && last.child === e.child) {
      held[held.length - 1] = { ...last, text: last.text + e.text }
      return
    }
    if (held.length >= MAX_HELD) held.splice(0, DROP_HELD)
    held.push(e)
  }

  on(listener: (e: ChatEvent) => void): () => void {
    this.listeners.add(listener)
    if (this.held !== undefined) {
      for (const e of [...this.pinned.values(), ...this.held]) this.deliver(listener, e)
    }
    return () => {
      this.listeners.delete(listener)
    }
  }

  // ---- What the pane does

  // Every turn begins with `busy` true and ends in exactly one of `done`, `limit-hit` or `error` (a program that ended says so with `exit`
  // instead), then `busy` false; the returned promise settles after that. It rejects only for a misuse: a chat that has ended, a turn
  // already running, a bad picture (and then no `busy` is sent).
  async send(text: string, images: Attachment[] = []): Promise<void> {
    if (this.closed || this.exited) throw new Error('This chat has ended.')
    if (this.busy) throw new Error('A turn is already running. Stop it first.')
    const built = promptOf(text, images, this.caps.images)
    if ('problem' in built) throw new Error(built.problem)
    // The start is over: nothing is kept for a late listener from here on.
    this.held = undefined
    this.pinned.clear()
    this.busy = true
    this.emit({ kind: 'busy', busy: true })
    turnStart(this.map)
    try {
      const response = await this.agent.request(methods.agent.session.prompt, { sessionId: this.sessionId, prompt: built.blocks })
      for (const e of turnDone(this.map, response)) this.emit(e)
    } catch (error) {
      const events = turnFailed(this.map, error)
      // A program that ended says so in its exit event, and a chat the pane closed has no one to tell: neither is an error. What the
      // turn cost is always told: the ledger and the daily limit count it.
      for (const e of events) if (e.kind === 'cost' || (!this.exited && !this.closed)) this.emit(e)
      if (events.some(e => e.kind === 'limit-hit')) void this.refreshLimits()
    } finally {
      // The turn is over: what it still asked is answered. A subagent's own questions stay, it may go on in the background.
      this.withdrawAll(true)
      this.busy = false
      this.emit({ kind: 'busy', busy: false })
    }
  }

  // Puts a message into the turn that runs. 'idle': no turn runs, so the agent took nothing. 'unknown': no answer, or one that says
  // something else: it may have reached the agent. Rejects when the agent refused it.
  async steer(text: string, images: Attachment[] = []): Promise<Steered> {
    if (this.closed || this.exited) throw new Error('This chat has ended.')
    if (!this.caps.steering) throw new Error('This chat agent cannot take a message into a running turn.')
    const built = promptOf(text, images, this.caps.images)
    if ('problem' in built) throw new Error(built.problem)
    if (!this.busy) return 'idle'
    // promptRequired: with the turn over meanwhile, the agent takes nothing instead of starting a turn nobody here would see.
    const params = { sessionId: this.sessionId, prompt: built.blocks, _meta: { steering: { idleBehavior: 'promptRequired' } } }
    try {
      return steeredAs(await this.agent.request<unknown, typeof params>(STEER, params, within(WAIT.config)))
    } catch (error) {
      // An error the agent answers with is a refusal. No answer in time, a lost connection or an internal error leave it open.
      if (error instanceof RequestError && error.code !== -32603 && error.code !== -32800) throw new Error(errorText(error), { cause: error })
      return 'unknown'
    }
  }

  answer(askId: string, optionId: string | undefined): void {
    const ask = this.asks.get(askId)
    if (ask === undefined) return
    this.asks.delete(askId)
    // Anything but one of the options the agent offered is a refusal to choose.
    ask.resolve(optionId !== undefined && ask.ids.has(optionId) ? { outcome: { outcome: 'selected', optionId } } : CANCELLED)
  }

  answerQuestion(id: string, answers: Answers | undefined): void {
    const open = this.questions.get(id)
    if (open === undefined) return
    this.questions.delete(id)
    // A card closed without an answer: the agent is told the owner declined, and goes on.
    open.resolve(answers === undefined ? { action: 'decline' } : { action: 'accept', content: contentOf(open.asked, answers) })
  }

  private ask(params: RequestPermissionRequest, signal: AbortSignal): Promise<RequestPermissionResponse> {
    const asked = askOf(params, this.map)
    if (asked.options.length === 0 || this.closed || this.exited || signal.aborted) return Promise.resolve(CANCELLED)
    const id = `ask-${++this.askSeq}`
    return new Promise(resolve => {
      this.asks.set(id, { ids: new Set(asked.options.map(o => o.id)), child: params.sessionId !== this.sessionId, resolve })
      // The agent withdrew the question.
      signal.addEventListener('abort', () => this.withdraw(id), { once: true })
      this.emit({ kind: 'ask', id, ...asked })
    })
  }

  private question(params: unknown, signal: AbortSignal): Promise<CreateElicitationResponse> {
    const asked = questionOf(params)
    // A kind of form this side does not offer is declined, so the agent goes on.
    if (asked === undefined) return Promise.resolve({ action: 'decline' })
    if (this.closed || this.exited || signal.aborted) return Promise.resolve({ action: 'cancel' })
    const id = `question-${++this.askSeq}`
    const from = (params as { sessionId?: unknown }).sessionId
    return new Promise(resolve => {
      this.questions.set(id, { asked, child: typeof from === 'string' && from !== this.sessionId, resolve })
      signal.addEventListener('abort', () => this.withdraw(id), { once: true })
      this.emit({ kind: 'question', id, message: asked.message, fields: asked.fields })
    })
  }

  // The agent took a question or permission back, or the turn or the chat ended: it is answered as cancelled, and its card closes.
  private withdraw(id: string): void {
    const ask = this.asks.get(id)
    const question = this.questions.get(id)
    if (ask === undefined && question === undefined) return
    this.asks.delete(id)
    this.questions.delete(id)
    ask?.resolve(CANCELLED)
    question?.resolve({ action: 'cancel' })
    this.emit({ kind: 'question-closed', id })
  }

  // Every open permission and question, or only the ones of the chat's own session.
  private withdrawAll(own = false): void {
    for (const [id, open] of [...this.asks, ...this.questions]) if (!own || !open.child) this.withdraw(id)
  }

  // Asks the agent for its limits now (`quota/status`, which the adapter answers after reading the account's usage): they come to every
  // listener as a `limits` event. Never fails: a chat that has ended, an agent with no limits and an answer that does not come do nothing.
  async refreshQuota(): Promise<void> {
    if (this.closed || this.exited) return
    await this.refreshLimits()
  }

  async setMode(mode: string): Promise<void> {
    if (this.map.modes.length > 0 && !this.map.modes.includes(mode)) throw new Error(`${mode} is not a mode of this chat agent.`)
    await this.agent.request(methods.agent.session.setMode, { sessionId: this.sessionId, modeId: mode })
    this.emit({ kind: 'mode', mode, modes: [...this.map.modes] })
  }

  // Changes a setting of the session (the model, the effort, ...) between turns. An option or value the agent did not offer is refused
  // here, and what the agent refuses says why. Every listener is then told the settings as they are now.
  async setConfig(optionId: string, value: string): Promise<void> {
    if (this.closed || this.exited) throw new Error('This chat has ended.')
    if (this.busy) throw new Error('A turn is running. Change this setting when it has ended, or stop it first.')
    const change = changeOf(this.map, optionId, value)
    if ('problem' in change) throw new Error(change.problem)
    try {
      // The older `models` field has its own request, which the protocol library does not know by name.
      const answer =
        change.route === 'model'
          ? await this.agent.request<unknown, { sessionId: string; modelId: string }>('session/set_model', { sessionId: this.sessionId, modelId: value }, within(WAIT.config))
          : await this.agent.request(methods.agent.session.setConfigOption, { sessionId: this.sessionId, configId: optionId, value }, within(WAIT.config))
      for (const e of changed(this.map, answer, optionId, value)) this.emit(e)
    } catch (error) {
      throw new Error(errorText(error), { cause: error })
    }
  }

  async stop(): Promise<void> {
    // The agent is owed an answer to every open question when a turn is cancelled.
    this.withdrawAll()
    if (this.closed || this.exited) return
    await this.agent.notify(methods.agent.session.cancel, { sessionId: this.sessionId })
  }

  // One agent the chat started, by the session id the adapter gave it: the chat's own turn goes on.
  async stopChild(sessionId: string): Promise<void> {
    if (this.closed || this.exited) return
    await this.agent.notify(methods.agent.session.cancel, { sessionId })
  }

  // Ending the agent's input is how it is told to finish. A program that has not ended soon after is killed.
  close(): void {
    if (this.closed) return
    this.closed = true
    this.withdrawAll()
    // Only Windows ends the whole tree (killTree): elsewhere what left the program's process group may go on.
    this.emit({ kind: 'work-end', cut: !WIN })
    const proc = this.proc
    if (proc === undefined || this.exited) return
    // Background work outlives the program, which then has no parent left to find it by: the whole tree is ended while the program
    // lives. A turn under way is cancelled first and given a moment, so that what it has said is saved.
    if (this.map.working.size > 0) {
      if (!this.busy) return killTree(proc.child)
      void this.agent.notify(methods.agent.session.cancel, { sessionId: this.sessionId }).catch(noop)
    } else {
      proc.conn.close()
      proc.child.stdin?.end()
    }
    this.killTimer = setTimeout(() => killTree(proc.child), CLOSE_GRACE_MS)
  }

  // At once, with no grace: for a failed start and for the plugin unloading.
  kill(): void {
    this.closed = true
    this.live.delete(this)
    this.withdrawAll()
    // Now, not when the turn's promise fails: the plugin saves the ledger right after this.
    for (const e of costEvent(this.map, undefined)) this.emit(e)
    if (this.killTimer !== undefined) clearTimeout(this.killTimer)
    this.proc?.conn.close()
    if (this.proc !== undefined) killTree(this.proc.child)
  }

  private onEnd(code: number | null): void {
    if (this.exited) return
    this.exited = true
    if (this.killTimer !== undefined) clearTimeout(this.killTimer)
    this.withdrawAll()
    this.proc?.conn.close()
    this.live.delete(this)
    // It ended by itself (close() has said so already): what it ran may still be running.
    if (!this.closed) this.emit({ kind: 'work-end', cut: true })
    this.emit({ kind: 'exit', code, stderr: this.masked(this.proc?.stderr() ?? '') })
  }
}

// ---- Listing an agent's sessions: a short-lived program that is asked and then ended.

async function listSessions(agent: ChatAgent, env: Record<string, string>, cwd: string | undefined, live: ReadonlySet<AcpChat>, listing: Set<Proc>): Promise<SessionRow[]> {
  let proc: Proc | undefined
  try {
    const runIn = cwd ?? homedir()
    await checkFolder(runIn)
    proc = startProcess(await launch(agent, env), env, runIn, client({ name: 'lean-gate' }), noop)
    listing.add(proc)
    const peer = proc.conn.agent
    const init = await peer.request(methods.agent.initialize, { protocolVersion: PROTOCOL_VERSION, clientCapabilities: CLIENT }, within(WAIT.init))
    if (!capsOf(init).list) return []
    const mine = new Set([...live].filter(c => c.agentId === agent.id && c.sessionId !== '').map(c => c.sessionId))
    const rows: SessionRow[] = []
    let cursor: string | undefined
    for (let page = 0; page < MAX_PAGES; page++) {
      const reply = await peer.request(methods.agent.session.list, { cwd, cursor }, within(WAIT.list))
      rows.push(...rowsOf(agent.id, reply, mine))
      cursor = typeof reply.nextCursor === 'string' && reply.nextCursor !== '' ? reply.nextCursor : undefined
      if (cursor === undefined || rows.length >= MAX_LISTED) break
    }
    return rows
  } catch (error) {
    throw new Error(startProblem(agent.name, error, proc?.stderr() ?? ''), { cause: error })
  } finally {
    if (proc !== undefined) {
      listing.delete(proc)
      proc.conn.close()
      killTree(proc.child)
    }
  }
}

export function createEngine(): Engine {
  const live = new Set<AcpChat>()
  const listing = new Set<Proc>()
  return {
    start: o => AcpChat.open(o, live),
    list: (agent, env, cwd) => listSessions(agent, env, cwd, live, listing),
    stopAll: () => {
      for (const chat of [...live]) chat.kill()
      for (const proc of [...listing]) killTree(proc.child)
    },
  }
}
