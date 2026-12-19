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
export interface Caps { images: boolean; load: boolean; list: boolean; subagents: boolean; quota: boolean }
export interface Tokens { input: number; output: number; cacheRead: number; cacheWrite: number }
export interface ConfigValue { id: string; name: string; description?: string }
// A setting of the session that the agent lets the owner choose (model, effort, speed, mode, ...): current is the id of one of values.
export interface ConfigOption { id: string; name: string; category?: string; current: string; values: ConfigValue[] }

export type ChatEvent =
  | { kind: 'started'; sessionId: string; agent: string; pool: Pool; caps: Caps }
  | { kind: 'text'; id: string; child?: string; role: 'agent' | 'user' | 'thought'; text: string }
  | { kind: 'tool'; id: string; child?: string; title: string; status: string; detail?: string; toolKind?: string }   // toolKind: ACP's read, edit, execute, ...
  | { kind: 'child'; id: string; parentTool?: string; name: string; state: string }
  | { kind: 'ask'; id: string; title: string; options: Option[] }
  | { kind: 'commands'; commands: Command[] }
  | { kind: 'mode'; mode: string; modes: string[] }
  | { kind: 'limits'; limits: Limits }
  | { kind: 'config'; options: ConfigOption[] }   // the full current list of settings, sent at the start and on every change
  | { kind: 'cost'; turnUsd?: number; sessionUsd?: number; tokens?: Tokens }
  | { kind: 'busy'; busy: boolean }             // a prompt turn began (true) or ended (false), whoever sent it
  | { kind: 'done'; stop: string }
  | { kind: 'limit-hit'; message: string }      // the turn was refused for an account limit
  | { kind: 'error'; message: string }
  | { kind: 'exit'; code: number | null; stderr: string }

export interface Attachment { mediaType: string; base64: string }

export interface Chat {
  readonly sessionId: string
  readonly caps: Caps
  send(text: string, images?: Attachment[]): Promise<void>
  answer(askId: string, optionId: string | undefined): void   // undefined = cancelled
  setMode(mode: string): Promise<void>
  setConfig(optionId: string, value: string): Promise<void>   // between turns only: a turn running rejects; an unknown option or value rejects
  refreshQuota(): Promise<void>   // asks the agent for its limits now: they come as a 'limits' event. Never rejects; an agent with no limits does nothing
  stop(): Promise<void>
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
  start(o: { agentId: string; pool: Pool; cwd: string; resume?: string }): Promise<Chat>   // checks the cap, builds env, asks once per session before an API chat; the host records the chat's cost itself
  apiAllowed(agentId: string): { ok: boolean; why?: string }
  todayUsd(agentId: string, pool: Pool): number
  sessionUsd(sessionId: string): number
  fallbacks(exceptAgentId: string, exceptPool: Pool): { agentId: string; pool: Pool; label: string; todayUsd: number }[]
  noteMtime(notePath: string): number | undefined   // the note's saved time, read when a question is asked; undefined: not a note of this vault
  cachedAnswer(question: string, notePath: string, mtime: number, agentId: string): string | undefined
  saveAnswer(question: string, notePath: string, mtime: number, agentId: string, answer: string): void
  confirm(o: { title: string; lines: string[]; yes: string }): Promise<boolean>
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
  openChat(o: { agentId?: string; pool?: Pool; cwd?: string; resume?: string }): Promise<void>
  noteOpen(): string | undefined   // path of the open note in the vault, relative to the vault
  setChatReady(ready: boolean): void   // the pane: true while a chat is open and waiting for the owner (the note timer may speak), else false
  noteAsked(path: string): void   // the pane: the owner asked about this note, so the timer does not send its path as well
  preferredConfig(agentId: string): Record<string, string>   // category (or option id) -> value id remembered for this agent
  rememberConfig(agentId: string, key: string, value: string): void   // key = category when present, else option id
}
