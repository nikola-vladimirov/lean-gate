# Obsidian chat: the frozen contract between cards

Lead's decisions of 2026-12-18 for `docs/plans/obsidian-chat.md`. Every card builds against this. Names, fields and signatures here are fixed; a card that needs a change says so in its reply instead of changing it.

All new files live in `obsidian/`. TypeScript, strict, ESM, no new dependencies except `@agentclientprotocol/sdk` (engine only). No em dashes anywhere. No attribution, AI or model names in code or comments.

## `chat-types.ts` (created by the engine card, verbatim, nothing else in it)

```ts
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
export interface Limits { fiveHour?: Limit; sevenDay?: Limit; at: number }  // at: ms when read
export interface Option { id: string; name: string; kind: string }
export interface Command { name: string; description: string; hint?: string }
export interface Caps { images: boolean; load: boolean; list: boolean; subagents: boolean; quota: boolean }
export interface Tokens { input: number; output: number; cacheRead: number; cacheWrite: number }

export type ChatEvent =
  | { kind: 'started'; sessionId: string; agent: string; pool: Pool; caps: Caps }
  | { kind: 'text'; id: string; child?: string; role: 'agent' | 'user' | 'thought'; text: string }
  | { kind: 'tool'; id: string; child?: string; title: string; status: string; detail?: string; toolKind?: string }   // toolKind: ACP's read, edit, execute, ...
  | { kind: 'child'; id: string; parentTool?: string; name: string; state: string }
  | { kind: 'ask'; id: string; title: string; options: Option[] }
  | { kind: 'commands'; commands: Command[] }
  | { kind: 'mode'; mode: string; modes: string[] }
  | { kind: 'limits'; limits: Limits }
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
  stop(): Promise<void>
  close(): void
  // Every listener that attaches before the first send is given what the chat said at its start (started, modes, the replay of a saved
  // session), in order, so the host and the pane both see it. Nothing is kept after the first send.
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
}
```

## Module APIs (each card exports exactly these, plus private helpers)

`agents.ts` (pure, no Obsidian import):
- `export const PRESETS: ChatAgent[]`: claude-code (`claude-agent-acp`, [], keyVars `['ANTHROPIC_API_KEY']`, pools both, enabled), opencode (`opencode`, `['acp']`, keyVars `[]`, pools `['account']`, enabled), codex (`codex-acp`, [], `['OPENAI_API_KEY', 'CODEX_API_KEY']`), gemini (`gemini`, `['--experimental-acp']`, `['GEMINI_API_KEY', 'GOOGLE_API_KEY']`), mistral-vibe (`vibe-acp`, `['MISTRAL_API_KEY']`), kiro (`kiro-cli`, `['acp']`), hermes (`hermes`, `['acp']`), pi (`pi-acp`), grok (`grok`, `['agent', 'stdio']`, `['XAI_API_KEY']`); the last seven disabled, pools both where keyVars is not empty.
- `export const ALWAYS_STRIP = ['ANTHROPIC_AUTH_TOKEN']`
- `export function importAgentClient(data: unknown): ChatAgent[]`: reads Agent Client's `data.json` shape `{ presetAgents: { [id]: { id, displayName, command, args?, enabled } }, customAgents?: [...] }`; copies id, name, command, args, enabled only; never env, apiKeySecretId or any secret; skips malformed entries; keyVars from PRESETS by id, else `[]`.
- `export function envFor(base: Record<string, string | undefined>, agent: ChatAgent, pool: Pool, apiKey: string | undefined, claudeExe: string | undefined, platform?: string): Record<string, string>` (`platform` defaults to `process.platform`; a test passes it, because a test file has no `process`): copies defined values of `base`; account: deletes every `agent.keyVars` name and `ALWAYS_STRIP`, and for claude-code also `ANTHROPIC_API_KEY`; api: throws `Error('no API key for <name>')` when apiKey is empty, else deletes `ALWAYS_STRIP` and the other keyVars and then sets `agent.keyVars[0]` to the key (so a token in the OS cannot override it); for claude-code sets `CLAUDE_CODE_EXECUTABLE` to claudeExe when given. Never logs a value.
- `export function keysInEnv(base: Record<string, string | undefined>, agents: ChatAgent[], platform?: string): string[]`: names of key variables set (non-empty) in base, for the startup warning. Names only.

`ledger.ts` (pure):
- `export interface LedgerData { days: Record<string, Record<string, number>>; sessions: Record<string, number>; firstApiAsked: string[] }` (day `YYYY-MM-DD` local, inner key `<agentId>|<pool>`, USD)
- `export const emptyLedger = (): LedgerData`
- `export function addCost(d: LedgerData, sessionId: string, agentId: string, pool: Pool, usd: number, now: Date): void` (ignores NaN, negative, non-finite)
- `export function todayUsd(d: LedgerData, agentId: string, pool: Pool, now: Date): number`
- `export function sessionUsd(d: LedgerData, sessionId: string): number`
- `export function capReached(d: LedgerData, agentId: string, capUsd: number | undefined, now: Date): boolean` (API pool only; cap undefined or 0 means no cap)
- `export function prune(d: LedgerData, now: Date, keepDays: number): void`
- `export const dayKey = (now: Date): string`
- `export const money = (usd: number): string` ("$0.00", under one cent "<$0.01", 0 "$0")

`answer-cache.ts` (pure):
- `export interface CacheData { entries: Record<string, { answer: string; at: number }> }`
- `export const emptyCache = (): CacheData`
- `export function cacheKey(question: string, notePath: string, noteMtime: number): string` (trimmed question, exact text otherwise)
- `export function getAnswer(d: CacheData, key: string, now: number): string | undefined` (24 h)
- `export function putAnswer(d: CacheData, key: string, answer: string, now: number): void` (keeps at most 500, drops oldest)

`handoff.ts` (pure, zero tokens: no model call):
- `export function handoffText(turns: Turn[], maxChars: number): string`: "Continuing a conversation from another agent." plus the first user turn (the goal) and the last turns that fit in maxChars, newest kept whole first, each line `User:` or `Agent:`, trimmed.

`sessions.ts` (pure: no disk, no Obsidian):
- `export interface AppRecord { cliSessionId: string; title?: string; cwd?: string; model?: string; archived: boolean; lastActivity?: number }`
- `export function parseAppRecord(data: unknown): AppRecord | undefined` (every field optional except cliSessionId; wrong types ignored)
- `export async function readAppRecords(dir: string): Promise<{ records: AppRecord[]; skipped: number }>`, now in `app-records.ts` (it reads the disk, and a test file can load only modules that do not; walks `dir` two folder levels down for `local_*.json`, read only, skips unreadable or invalid files and counts them, never throws for one bad file; missing dir gives `{ records: [], skipped: 0 }`)
- `export interface OwnSession { id: string; agent: string; title: string; cwd: string; created: number; lastActivity: number; archived: boolean }`
- `export function mergeSessions(acp: SessionRow[], app: AppRecord[], own: OwnSession[], live: Set<string>, now: number): SessionRow[]` (one row per id; title from own, else app, else acp; app records give rows for claude-code even when acp has none; `recentInApp` when the app record's lastActivity is under 2 minutes old; newest first)
- `export function sessionTitle(now: Date, firstMessage: string): string` (`HH:MM DD-MM-YYYY Topic`, topic the first six words, no line breaks, max 60 chars)
- `export const folderName`, `relativeTime` and `countdown`: the words the sessions pane draws (the last folder of a path or "this vault"; "5 min ago", "yesterday 14:02"; "resets in 2 h 15 min"), here so that a test can load them.
- `export const APP_RECORDS_DEFAULT: string`, now in `app-records.ts` (`%LOCALAPPDATA%\Claude-Data\claude_pzs8sxrjxfjjc\claude-code-sessions` resolved from `process.env.LOCALAPPDATA`, '' when unset)

`note-context.ts` (pure timer logic, timers injected):
- `export class NoteTimer { constructor(delayMs: number, send: (path: string) => void, timers?: { set: (f: () => void, ms: number) => unknown; clear: (h: unknown) => void }) ; setDelay(ms: number): void; opened(path: string | undefined): void; asked(path: string): void; setReady(ready: boolean): void; dispose(): void }`: after `delayMs` on the same open note, while ready (a chat is open and idle), calls `send(path)` once; a note just asked about or just sent is not sent again until another note was opened; delay 0 means never; switching notes restarts the wait.

Views: `chat-view.ts` exports `CHAT_VIEW = 'lean-gate-chat'` and `class ChatView extends ItemView` with `constructor(leaf: WorkspaceLeaf, host: ChatHost)` `async startWith(o: { agentId?: string; pool?: Pool; cwd?: string; resume?: string }): Promise<void>` and `async askAbout(path: string, selection?: string): Promise<void>` (the note, and the text selected in it, go with the question typed next; the host's command and menus call it with the editor selection). `sessions-view.ts` exports `SESSIONS_VIEW = 'lean-gate-sessions'` and `class SessionsView extends ItemView` with `constructor(leaf: WorkspaceLeaf, host: ChatHost)`. Both follow the existing panes' rule in `views.ts`: `getViewType()` returns a module constant, never a field (Obsidian calls it inside the constructor).

CSS: every new class starts with `lgc-`. Only the chat pane card edits `styles.css`; the sessions pane uses `lgc-` classes listed in its reply, and the assembler adds their rules.

## Settings (main.ts, assembler)

`chatAgents: ChatAgent[]`, `defaultAgent: string`, `defaultPool: Pool`, `limitFallback: 'ask'` (fixed by Q10), `capUsd: Record<string, number>` (daily, per agent, API pool, hard stop), `noteDelaySec: number` (15, 0 = never), `appRecordsDir: string`, `claudeExe: string` (default: `claude` resolved on PATH, else `%USERPROFILE%\.local\bin\claude.exe`), plus plugin data `ledger`, `answers`, `ownSessions`. API keys: Obsidian `app.secretStorage` when the running Obsidian has it, key id `lean-gate-key-<agentId>`; never in `data.json`.

## As built (assembly, 2026-12-18)

What changed from the first version of this contract while the cards were put together, and the modules the assembly added. A test file (`claude plugin test .`) can load only files that import no Obsidian and no node module, so the pure parts of the plugin sit in files of their own.

- **ChatHost.** `record` is gone: the host listens to each chat it starts and records its cost itself (only a turn's own `turnUsd`). `setChatReady(ready)` and `noteAsked(path)` are in: the pane says when a chat is open and waiting (the note timer may speak) and when the owner asked about a note. `start` asks once per session before an API chat (the pane does not ask), and keeps the session ids it asked about in `LedgerData.firstApiAsked`.
- **Engine.** `Chat.on` gives every listener that attaches before the first send what the chat said at its start, so the host and the pane both see `started`, the modes and the replay of a saved session.
- **API pool.** `envFor` also removes `ALWAYS_STRIP` for the API pool.
- **Files added.** `host.ts` (`Host`, `HostBacking`, the question window `ask`, `defaultClaudeExe`); `host-parts.ts` (`ChatSettings`, `ChatData`, `readChat(raw, appRecordsDefault)`, `capOf`, `withCap`, `mergeImported`, `keyId`, `poolName`); `chat-view-parts.ts` (the pane's sizes, words and cost line; since review round 1 also `parseMd`, `parseInline`, `safeUrl`, `cacheable`, `mayChange`, and no longer `defang`); `app-records.ts` (`readAppRecords`, `APP_RECORDS_DEFAULT`); `chat.io.ts` (run by `npm test` through `io-check.mjs`: a small agent made for the test, the records reader, and one short real turn each with Claude Code on the account pool and OpenCode).
- **Plugin.** `manifest.json` asks for Obsidian 1.11.4 (secret storage). `obsidian/package.json` depends on `@agentclientprotocol/sdk` 2.15.0 (imported as `@agentclientprotocol/sdk/unstable`) and `zod` 4.6.7, its peer; `main.js` carries both.

## Review round 1 (2026-12-19)

What the fixes of `.lean-gate-briefs/chat/review-1.md` changed in this contract.

- **Agent text is drawn by the pane itself.** Obsidian's `MarkdownRenderer` is no longer used for agent text: it fetched images an agent could slip past a regex, and it ran fenced blocks through other plugins' processors (`dataviewjs` runs JavaScript). `parseMd` turns the text into a tree of paragraphs, headings, code blocks (text, the language only as a label), lists, quotes, tables (plain text rows), rules, bold, italic, inline code and links; `chat-view.ts` draws the tree with elements and text nodes only. No image, HTML, embed or wikilink is ever resolved. A link shows its words and its address; it opens only on a click, through `ChatHost.openLink`, for http(s) only, after a window that names its host.
- **`busy`.** The engine sends `{ kind: 'busy', busy: true }` when a prompt turn begins, whoever sent it (the pane, the note timer, a fallback), and `busy: false` after its `done`, `limit-hit` or `error`. A `send` refused for a misuse sends neither. The pane's Working state and Stop come only from these; text that comes with no turn running is drawn and never locks the composer.
- **`Chat.on`.** `started` and the latest `mode` and `commands` are kept apart from the 20000 events held for a late listener, so a long replay never pushes them out; when the held events are full the oldest 2000 go at once.
- **The cap gate.** The host hands out an API chat wrapped by `gated` (host-parts.ts): every `send` checks the daily cap first, so the note timer and a fallback cannot spend past it. A turn already running is not cut off (its price is known only at its end); the setting's words say so.
- **Cost.** `LedgerData.totals` keeps the agent's running total of each session when it last reported. `Host.start` passes it as `StartOptions.baseUsd` when a session is resumed, and the first turn is priced from it (a total below it means the agent's counter started again, so the whole total is the turn's). Each session that reports a cost (the chat's own, or a subagent's) is compared with its own last total.
- **Answer cache.** The note's saved time is read when the question is asked (`noteMtime`) and is part of the key; the answer is saved only when the turn ended normally, the note's saved time is still the same, and no tool call of the turn may have changed a file (`cacheable`, `mayChange`: only `read`, `search`, `think` and `fetch` count as looking). At most 200 answers of up to 2000 characters are kept.
- **Account chats.** `envFor(base, agent, pool, apiKey, claudeExe, platform?, known?)`: the account pool removes `PROVIDER_KEYS` (the common provider key variables) and the key variables of every agent known (the presets and the owner's own), whatever the agent; `keysInEnv` names the same list. `claudeExe` is passed only when the file exists.
- **Agents.** An agent id is kept as given (up to 64 characters, not blank, no control character, no `|`, not `__proto__`, `constructor` or `prototype`), so an imported agent survives a restart; `mergeImported` checks every imported agent by `readAgent`'s rules. `keyId` gives each agent id its own secret: a plain id (lower-case words joined by single dashes, as every preset's) as it is, any other in hex after `x--`.
- **Files.** A write the agent asks for is refused in any `.obsidian` folder and under the vault's config folder (`StartOptions.noWrite`), even inside the chat's folder. A relative PATH entry is never searched for a program.
- **Sessions.** `SessionRow.own` marks the sessions this plugin started; only they have Rename and Archive. The countdown of both panes is `until` (no countdown when the reset time is unknown). The desktop app's records are kept 60 seconds.

## Review round 2 (2026-12-19)

What the fixes of `.lean-gate-briefs/chat/review-2.md` changed; where it differs from round 1 above, this wins.

- **Cost of a resumed session.** claude-agent-acp's running total starts again at 0 in each program, also when it resumes a session (the resume case of `chat.io.ts`: 0.148388 USD after the first program, 0.008838 after the first turn of the next). So `StartOptions.baseUsd` and `LedgerData.totals` are gone: every program counts from no base, and its whole first total is its first turn's. Within one program a smaller total is counted in full and never becomes the base of the turns after it. A subagent's report outside a turn carries the chat's own session total, never the subagent's.
- **API chats** go without every known provider key and every agent's key variables too; only the agent's own `keyVars[0]` is set.
- **Writes** are checked on the path as written and on its real path (links followed), part by part, without case and without trailing dots and spaces; on Windows a part with `~` and a digit (an 8.3 short name) is refused.
- **PATH** entries are used only as `X:/...` or `//server/share/...`; one that starts with a single slash is relative to a drive and skipped.
- **Parser.** Link brackets and parentheses are matched in one pass (at most 2000 characters apart), each mark is looked for about once, a backtick run over 16 is text, and `<https://...>` is read with a sticky pattern. While an answer streams in, `finishedUpTo` says where the finished blocks end; the pane draws those once and parses and draws only the rest again. A fence line always ends a list or a table, so every fence line opens a fence.
- **Answer cache.** `cacheKey(question, notePath, noteMtime, agentId)`; only the first question of a conversation (no earlier turn, no summary to hand on) is looked up or kept. Answers up to 20000 characters; `fitCache` keeps at most 200 entries and 1 MB of JSON, the oldest going first.

## Review round 3 (2026-12-19)

- **Cost.** The per-program counter is measured for claude-agent-acp only; for other agents it is assumed, and their first price after a resume says "may over-count after a resume" (`costLine(pool, c, maybeHigh)`). A total below the base is a new counter: counted in full, and it becomes the base (round 2's "a smaller total never becomes the base" is withdrawn).
- **Answer cache.** The entry is decided when the message is sent (`sentEntry`): no earlier turn, no summary along, not a reopened session, under the agent that answers it. After a cached hit the next message carries `cachedHandoff(question, answer)` in front.
- **Writes.** On Windows only a part that can be the 8.3 short name of a barred folder is refused (`.obsidian`, the last part of each `noWrite` folder; the host now also names the plugin's own folder): its first five letters, up to four more, `~` and a number. Other `~digit` names are allowed.
- **Streaming.** `finishedUpTo` ends a line at `\n`, `\r\n` or a lone `\r`, as `parseMd` does; a `\r` at the very end is not an end yet.

## Addendum 2026-12-19: model and session settings picker (owner: "where is my model picker")

Agents offer per-session settings through ACP `configOptions` (in the `session/new`, `session/load` or `session/resume` result, and pushed by `config_option_update`), set with `session/set_config_option`. claude-agent-acp offers categories `model`, `thought_level` (effort), `speed` and `mode`; other agents may offer `model` only, or the older `models` field (`availableModels`, `currentModelId`, set with `session/set_model`).

`chat-types.ts` additions:

```ts
export interface ConfigValue { id: string; name: string; description?: string }
export interface ConfigOption { id: string; name: string; category?: string; current: string; values: ConfigValue[] }
// ChatEvent gains:
//   | { kind: 'config'; options: ConfigOption[] }     // the full current list, sent on start and on every change
// Chat gains:
//   setConfig(optionId: string, value: string): Promise<void>
// ChatHost gains:
//   preferredConfig(agentId: string): Record<string, string>          // category (or option id) -> value id remembered for this agent
//   rememberConfig(agentId: string, key: string, value: string): void // key = category when present, else option id
```

Engine: maps `configOptions` of select type to `ConfigOption` (other types ignored); maps the older `models` field to one option `{ id: '__model', name: 'Model', category: 'model', ... }` whose `setConfig` calls `session/set_model`; replays the latest `config` event to every listener like `started`; `setConfig` refuses an unknown option or value, and is allowed between turns only (a running turn rejects with a clear message).

Pane: one compact dropdown per option in the header (model first, then thought_level, speed, others; mode stays where it is if the agent also sends it as a config option, no duplicate), disabled while a turn runs; a change calls `chat.setConfig` then `host.rememberConfig`. After a new session starts (not a resume), the pane applies `host.preferredConfig(agent)` values the agent offers, silently skipping ones it does not. The session price line and the "Next turn" line name the model in use.

Host: stores `chatConfig: Record<agentId, Record<key, value>>` in settings (validated, keys only `model`, `thought_level` and `speed`, values up to 200 chars); settings tab shows the remembered model per agent with a "Forget" button.

Review 5 (2026-12-19): the pane never writes its own value over the agent's answer (the engine's `config` event is the truth). Only `prefKey` keys are remembered or applied: the category `model`, `thought_level` or `speed`, or with no category an id of that name; a mode or anything else never. A new session applies them with `nextPreferred`, walking the agent's list again after each change it took, so a setting a remembered model brings is set too. An owner's change joins `applying`, so the next message waits for it (5 seconds at most). OpenCode keeps the last model set over ACP as its own default for new sessions everywhere (measured); the first time the owner changes an OpenCode chat's model a Notice says so, and `openCodeModelTold` in settings keeps it to once.

## Addendum 2026-12-19 (2): the session starts when the pane opens, and the limits are kept (owner: "i cant see my limits")

- **Pane.** A session starts as soon as the pane is open (after `WARM_MS`, so that the `startWith` that follows when the plugin opens the pane takes its place), and again right after a switch of chat agent or pool and after New chat. `session/new` costs no tokens, so the settings dropdowns, the commands and the limit bars are there before the first message. The session reaches the session list (`saveSession`) only with the first message. A start that fails shows its reason on the status line with a Retry button; the message box still works, a message typed while a start is under way waits for it (`starts`), and one sent after a failure starts it again with the same options (`again`). The empty page says "Ask anything." With no note open `Host.projectFolder` looks at the vault's top, so the start does not have to ask for a folder when the top holds an `AGENTS.md` or `CLAUDE.md`. Review 6: the open-time start (`warm`, with keep) runs only on the Account pool and only when the folder is known without `pickFolder`; otherwise the first message starts the chat; `starts` resolves to whether the start worked, and `ensure` sends nothing when a start it waited for failed. OpenCode lists a session closed before its first message (measured, pinned in `chat.io.ts`), so `ChatData.unsent: string[]` (data.json key `unsent`, the newest 500 ids) records each new session the host starts until its first turn begins (`busy`), and `Host.sessions()` leaves those ids out of the agents' lists.
- **Limits.** `Limits` gains `agent?: string`, the chat agent that reported them (the host sets it). `ChatData.limits?: Limits` (data.json key `limits`) keeps the last report of an Account chat; `readLimits(raw, now)` reads it back: at least one bar, `used` held to 0..1, `resetsAt` in seconds, 0 or more and under 1e11, a status text of at most 40 characters, `at` positive and at most 5 minutes ahead of the clock, `agent` a good id, no other field. `Host.limits()` returns it at once when the plugin loads; `Host.setLimits` replaces it, saves it and tells `onLimits`, except that a report with no bar leaves it as it was; the limits of an API chat are not kept. The pane draws what the host gives right away, replaces it when a fresh report comes, says `as of HH:MM` (`as of DD-MM HH:MM` on another day) once it is over 10 minutes old (`asOf`), and shows the bars only on the Account pool and only when `agent` is the pane's chat agent; on the API pool it shows today's spend with the key instead.
- **Quota.** `Chat.refreshQuota(): Promise<void>` asks the agent for its limits (`quota/status`, which the adapter answers after a usage read through the live session); the answer comes as a `limits` event. It never rejects, and an agent without quota, or a chat that has ended, does nothing. The engine no longer asks by itself when it starts a chat: the pane asks right after it installs an Account chat that offers quota. `gated` passes the call through, cap or not (it is not a turn). The engine still asks after a turn the account refused.
