// The owner's ponytail and grill settings with the defaults filled in; core holds the one definition.
import type { WorkStyle } from '../core/leanfile'
import type { SavedQueue } from './queue'
import type { RequestItem } from './home-model'
import type { RequestDesk, Trouble } from './request-card'
import type { Running } from './running'

export type Pool = 'account' | 'api'

export interface ChatAgent {
  id: string                 // 'claude-code', 'opencode', 'codex', 'gemini', ...
  name: string
  command: string
  args: string[]
  keyVars: string[]          // API key variables this agent reads; keyVars[0] is the one set for the API pool
  enabled: boolean
  pools: Pool[]              // pools offered for this agent
}

export interface Limit { used: number; resetsAt: number; status: string }   // used 0..1, resetsAt unix seconds
export interface Limits { fiveHour?: Limit; sevenDay?: Limit; at: number; agent?: string }  // at: ms when read; agent: the chat agent that reported them (the host sets it)
export interface Option { id: string; name: string; kind: string }
export interface Command { name: string; description: string; hint?: string }
export interface Caps { images: boolean; load: boolean; list: boolean; subagents: boolean; quota: boolean; steering: boolean }
// What became of a message put into a running turn: taken into it, not taken as no turn runs, or not known.
export type Steered = 'injected' | 'idle' | 'unknown'
export interface Tokens { input: number; output: number; cacheRead: number; cacheWrite: number }
export interface ConfigValue { id: string; name: string; description?: string }
// A setting of the session that the agent lets the owner choose (model, effort, speed, mode, ...): current is the id of one of values.
export interface ConfigOption { id: string; name: string; category?: string; current: string; values: ConfigValue[] }

// One file an agent changed or asks to change: before is undefined for a new file. path is absolute.
export interface FileChange { path: string; before?: string; after: string }
export interface PlanEntry { text: string; status: 'pending' | 'in_progress' | 'completed' }
// One question of a card. type choice: one of options; choices: any of options; other: a free text answer is allowed as well.
export interface QuestionField { key: string; title: string; description?: string; type: 'choice' | 'choices' | 'text' | 'yesno'; options: { value: string; label: string; description?: string }[]; required: boolean; other: boolean }
export type Answers = Record<string, string | string[] | boolean>
export interface McpServerSpec { name: string; url: string; headers: Record<string, string> }

// One thing a chat started that can outlive a turn, as the engine learns of it (running.ts). Only what a message said is set.
export interface WorkFact {
  id: string
  what?: 'process' | 'agent'
  title?: string
  state?: 'running' | 'waiting' | 'done' | 'failed' | 'stopped'
  background?: boolean   // a command is listed once it runs behind the turn; an agent always
  card?: string          // an agent's card in the conversation
  cancel?: string        // the session id that stops this agent alone
  output?: string        // the file a background command writes its output to
}

export type ChatEvent =
  | { kind: 'started'; sessionId: string; agent: string; pool: Pool; caps: Caps }
  | { kind: 'text'; id: string; child?: string; role: 'agent' | 'user' | 'thought'; text: string }
  | { kind: 'tool'; id: string; child?: string; title: string; status: string; detail?: string; toolKind?: string; changes?: FileChange[] }   // changes: the files this call edits, for the diff view; toolKind: ACP's read, edit, execute, ...
  | { kind: 'child'; id: string; parentTool?: string; name: string; state: string }
  | { kind: 'ask'; id: string; title: string; options: Option[]; detail?: string; toolKind?: string; changes?: FileChange[] }
  | { kind: 'question'; id: string; message: string; fields: QuestionField[] }   // a question card; answered with answerQuestion
  | { kind: 'question-closed'; id: string }      // the agent took the question back, or the turn ended
  | { kind: 'plan'; entries: PlanEntry[] }       // the whole task list, every time it changes
  | { kind: 'commands'; commands: Command[] }
  | { kind: 'mode'; mode: string; modes: string[] }
  | { kind: 'limits'; limits: Limits }
  | { kind: 'config'; options: ConfigOption[] }   // the full current list of settings, sent at the start and on every change
  | { kind: 'agent-version'; claudeCode: string }   // the Claude Code behind this chat, once its first turn has told it
  | { kind: 'cost'; turnUsd?: number; sessionUsd?: number; tokens?: Tokens }
  | { kind: 'busy'; busy: boolean }             // a prompt turn began (true) or ended (false), whoever sent it
  | { kind: 'done'; stop: string }
  | { kind: 'limit-hit'; message: string }      // the turn was refused for an account limit
  | { kind: 'error'; message: string }
  | { kind: 'exit'; code: number | null; stderr: string }
  | ({ kind: 'work' } & WorkFact)
  | { kind: 'work-end'; cut: boolean }   // the chat's program ends, and what it ran with it; cut: that may still be running

export interface Attachment { mediaType: string; base64: string }

export interface Chat {
  readonly sessionId: string
  readonly caps: Caps
  send(text: string, images?: Attachment[]): Promise<void>
  steer(text: string, images?: Attachment[]): Promise<Steered>   // into the running turn (caps.steering); rejects when the agent does not take it
  answer(askId: string, optionId: string | undefined): void   // undefined = cancelled
  answerQuestion(id: string, answers: Answers | undefined): void   // undefined = the owner closed the card
  setMode(mode: string): Promise<void>
  setConfig(optionId: string, value: string): Promise<void>   // between turns only: a turn running rejects; an unknown option or value rejects
  refreshQuota(): Promise<void>   // asks the agent for its limits now: they come as a 'limits' event. Never rejects; an agent with no limits does nothing
  stop(): Promise<void>
  stopChild?(sessionId: string): Promise<void>   // ends one agent the chat started, and no other
  close(): void
  on(listener: (e: ChatEvent) => void): () => void
}

export interface StartOptions {
  agent: ChatAgent
  pool: Pool
  env: Record<string, string>   // the whole environment for the child process, already built by envFor()
  cwd: string
  resume?: string
  noWrite?: string[]            // folders the agent's file writes may never touch, even under cwd (the vault's config folder)
  mcp?: McpServerSpec[]         // extra tool servers for this chat only (the `obsidian` one)
}

export interface SessionRow {
  id: string; agent: string; title: string; cwd: string; lastActivity: number   // ms
  fromApp: boolean; archived: boolean; live: boolean; recentInApp: boolean
  own: boolean                  // started by this plugin, so it can be renamed and archived here
}

export interface Engine {
  start(o: StartOptions): Promise<Chat>
  list(agent: ChatAgent, env: Record<string, string>, cwd?: string): Promise<SessionRow[]>   // [] when the agent cannot list
  stopAll(): void
}

export interface Turn { role: 'user' | 'agent'; text: string }

// What the chat pane and the sessions pane need from the plugin. main.ts implements it.
export interface ChatHost {
  agents(): ChatAgent[]
  defaultAgentId(): string
  defaultPool(): Pool   // the setting "Pay with", also when it cannot be used now (no key): the chat says so, it never moves to the other pool
  start(o: { agentId: string; pool: Pool; cwd: string; resume?: string; key?: string }): Promise<Chat>   // checks the cap, builds env, asks once per session before an API chat; the host records the chat's cost itself
  apiAllowed(agentId: string): { ok: boolean; why?: string }
  todayUsd(agentId: string, pool: Pool): number
  sessionUsd(sessionId: string): number
  fallbacks(exceptAgentId: string, exceptPool: Pool): { agentId: string; pool: Pool; label: string; todayUsd: number }[]
  noteMtime(notePath: string): number | undefined   // the note's saved time, read when a question is asked; undefined: not a note of this vault
  cachedAnswer(question: string, notePath: string, mtime: number, agentId: string): string | undefined
  saveAnswer(question: string, notePath: string, mtime: number, agentId: string, answer: string): void
  confirm(o: ConfirmSpec): Promise<boolean>
  readonly running: Running   // what each chat started that still runs, or ran today (G7)
  openLink(url: string): Promise<void>   // only http(s), after the owner confirmed the host
  handoff(turns: Turn[]): string
  projectFolder(notePath: string | undefined): string | undefined
  pickFolder(): Promise<string | undefined>
  limits(): Limits | undefined
  onLimits(cb: (l: Limits) => void): () => void
  saveSession(row: { id: string; agent: string; title: string; cwd: string; created: number; lastActivity: number }): void
  sessions(): Promise<SessionRow[]>
  renameSession(id: string, title: string): void
  archiveSession(id: string): void
  openChat(o: OpenOptions): Promise<void>
  noteOpen(): string | undefined   // path of the open note in the vault, relative to the vault
  setChatReady(ready: boolean): void   // the pane: true while a chat is open and waiting for the owner (the note timer may speak), else false
  workStyle(): WorkStyle   // the owner's ponytail and grill settings, read fresh
  conversations(): Conversations | undefined   // undefined until the chat pane has been opened once
  toolsFor(key: string, cwd: string): Promise<McpServerSpec | undefined>   // the `obsidian` tools for one conversation
  releaseTools(key: string): void
  noteAsked(path: string): void   // the pane: the owner asked about this note, so the timer does not send its path as well
  savedQueue(sessionId: string): SavedQueue | undefined   // the messages that waited in this session's queue (queue.ts)
  saveQueue(sessionId: string, queue: SavedQueue | undefined): Promise<void> // written at once; undefined: nothing waits
  preferredConfig(agentId: string): Record<string, string>   // category (or option id) -> value id remembered for this agent
  rememberConfig(agentId: string, key: string, value: string): void   // key = category when present, else option id
}

export type { WorkStyle }

// ---- 5.0: many chats in one pane. One Conversation is one chat with its own element; the pane shows one at a time, the others go on.

export type ChatState = 'new' | 'idle' | 'working' | 'needs-you' | 'ended'
export interface ChatInfo {
  key: string                   // this plugin's own id of the open conversation, stable until it is disposed
  sessionId?: string            // the agent's id, once the chat has started
  title: string
  agentId: string
  pool: Pool
  cwd: string
  state: ChatState              // needs-you: an allow, question or confirm card is open
  waitingSince?: number         // ms: when the oldest card still open was asked
  lastActivity: number          // ms
  parent?: string               // key of the conversation that started this one (a side session)
  queued?: number               // messages that wait in its queue; left out when none
  failed?: boolean              // its last turn ended in an error or at a limit
}
export interface OpenOptions { agentId?: string; pool?: Pool; cwd?: string; resume?: string; title?: string; prompt?: string; parent?: string }
export interface ConfirmSpec { title: string; lines: string[]; yes: string; no?: string }

// conversation.ts: class Conversation implements this; constructor(app: App, host: ChatHost, parent: HTMLElement, key: string).
export interface ConversationApi {
  readonly key: string
  readonly el: HTMLElement
  info(): ChatInfo
  onInfo(listener: (i: ChatInfo) => void): () => void   // state, title or session changed
  startWith(o: OpenOptions): Promise<void>              // o.prompt is sent as the first message
  send(text: string): Promise<void>
  tell(text: string): Promise<void>                     // from lean-gate, not typed: goes out now when the chat is idle, else as the next turn, ahead of the queue
  askAbout(path: string, selection?: string): Promise<void>
  confirm(o: ConfirmSpec): Promise<boolean | undefined> // a card in the conversation; undefined when it closes without an answer
  showRequests(all: readonly RequestItem[], desk: RequestDesk, trouble?: Trouble): boolean // the cards of this chat's requests (G11); true: it needs you for them only
  lastAnswer(): string                                  // the agent's last whole message, '' when there is none
  closing(): string[]                                   // what closing the chat would end, one line each; empty: it closes unasked
  warm(): void                                          // starts the engine early, only when nothing would be asked; the pane calls it when really shown
  show(focus?: boolean): void                           // the pane shows it: scroll to the end, focus the composer unless focus is false
  fit(): void                                           // the pane changed its size: the newest lines stay in sight
  hide(): void
  dispose(): void                                       // ends the chat
}

// The open conversations, kept by the pane (chat-view.ts) and offered through ChatHost.conversations().
export interface Conversations {
  list(): ChatInfo[]
  get(key: string): ConversationApi | undefined
  open(o: OpenOptions, show: boolean): Promise<ConversationApi>   // show false: starts behind the one on screen
  show(key: string): void
  closeChat(key: string): void
  onChange(listener: () => void): () => void
}

// What the `obsidian` tool server (tools-server.ts) offers to one chat.
export interface ToolServer {
  register(key: string, cwd: string): Promise<McpServerSpec | undefined>   // starts the server on first use; undefined when it cannot (said once in a notice)
  release(key: string, spec?: McpServerSpec): void                       // its tokens stop working at once; with spec only that one
  stop(): Promise<void>
}
export interface SideSessions {
  propose(from: string, o: { title: string; prompt: string; cwd?: string }): Promise<{ accepted: boolean; key?: string }>   // a card in the chat `from`
  start(from: string, o: { title: string; prompt: string; cwd?: string }): Promise<{ key: string }>
  list(from: string): ChatInfo[]                                          // `from` and the sessions it started
  read(from: string, key: string): { info: ChatInfo; lastAnswer: string } | undefined
}
