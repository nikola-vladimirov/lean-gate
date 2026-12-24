// What the chat keeps in the plugin's data (data.json, next to the two lean-gate paths of lean.ts), and how it is read back. Pure: no
// Obsidian, no disk, so the tests run it. host.ts joins it to the plugin.
import { PRESETS } from './agents'
import { fitCache, type CacheData } from './answer-cache'
import type { Chat, ChatAgent, ConfigOption, Limit, Limits, Pool } from './chat-types'
import { oneLine, slash } from './lean'
import { prune, type LedgerData } from './ledger'
import { readQueues, type SavedQueues } from './queue'
import type { OwnSession } from './sessions'

export const LEDGER_DAYS = 60
// A question or an answer longer than this is not cached. data.json holds up to 200 of them, under 1 MB in all (answer-cache.ts), and
// is rewritten on every save.
export const QUESTION_CHARS = 2000
export const ANSWER_CHARS = 20_000
export const KEY_CHARS = 8000
// What data.json may hold at most, so a file that grew or was edited by hand cannot slow the plugin down or skew the ledger.
export const MAX_AGENTS = 50
export const MAX_DAYS = 400
export const MAX_SESSIONS = 5000
export const MAX_ASKED = 500
export const MAX_ENTRIES = 200
export const MAX_OWN = 1000
// What is remembered of an agent's settings: only the model, the effort and the speed, each a value up to this length. Anything else (a
// mode, an approval setting, an option an agent names its own way) is never remembered or set again by itself, so a choice that skips
// questions cannot come back in the next session.
export const PREF_KEYS: readonly string[] = ['model', 'thought_level', 'speed']
export const CONFIG_VALUE_CHARS = 200

// The key a setting is remembered under: its category when that is one of PREF_KEYS, or, with no category, its id when that is one;
// undefined for anything else (a category of its own wins over the id).
export const prefKey = (o: { id: string; category?: string }): string | undefined =>
  o.category !== undefined ? PREF_KEYS.find(k => k === o.category) : PREF_KEYS.find(k => k === o.id)

// The next remembered setting to put in place in a new session: the first option (in the order given) not looked at yet whose key is
// remembered with a value the option offers and does not hold now. Every option looked at goes into `done`, so a list the agent sends
// back after a change (a new model can bring an effort setting it did not have) is walked again from the top without repeats.
export function nextPreferred(options: readonly ConfigOption[], done: Set<string>, wanted: Record<string, string>): { id: string; value: string } | undefined {
  for (const o of options) {
    if (done.has(o.id)) continue
    done.add(o.id)
    const key = prefKey(o)
    const value = key === undefined ? undefined : Object.entries(wanted).find(([k]) => k === key)?.[1]
    if (value !== undefined && value !== o.current && o.values.some(v => v.id === value)) return { id: o.id, value }
  }
  return undefined
}

// ---- What is kept

export interface ChatSettings {
  chatAgents: ChatAgent[]
  defaultAgent: string
  defaultPool: Pool
  // Fixed: when an account limit is reached the chat asks, and offers the others (Host.fallbacks).
  limitFallback: 'ask'
  // Daily spend cap in USD per chat agent, API pool only; a hard stop. No entry means no cap.
  capUsd: Record<string, number>
  // Seconds a note stays open before its path goes to an idle chat; 0 is never.
  noteDelaySec: number
  appRecordsDir: string
  // Empty: look on the PATH, then in ~/.local/bin.
  claudeExe: string
  // What the owner picked in a chat for each agent (the model, the effort, the speed), as the value's id under the setting's category (or
  // its id when it has none): a new chat starts with them. Only the keys of PREF_KEYS.
  chatConfig: Record<string, Record<string, string>>
  // The owner was told once that a model picked in an OpenCode chat becomes OpenCode's own default everywhere.
  openCodeModelTold: boolean
}

export interface ChatData {
  ledger: LedgerData
  answers: CacheData
  ownSessions: OwnSession[]
  // The last limits an Account chat agent reported (with when they were read and which agent said them), so the bars show at once when
  // Obsidian starts, marked with their age, until fresh ones come. Left out of data.json until there are some.
  limits?: Limits
  // Sessions this plugin started and never sent a message to (the newest MAX_UNSENT). OpenCode lists such a session in its own list
  // (measured in chat.io.ts), so the Sessions pane leaves them out.
  unsent: string[]
  // The messages waiting in chats' queues, by the agent's session id (queue.ts). Left out of data.json when there are none.
  queues?: SavedQueues
}

export const MAX_UNSENT = 500

// A session started with no message yet: kept (once, the newest MAX_UNSENT) until its first turn begins (sent). Not one of Claude
// Code, which does not list such a session (measured in chat.io.ts), so there is nothing to leave out.
export function noteUnsent(unsent: string[], agentId: string, id: string): void {
  if (id === '' || agentId === 'claude-code' || unsent.includes(id)) return
  unsent.push(id)
  if (unsent.length > MAX_UNSENT) unsent.splice(0, unsent.length - MAX_UNSENT)
}

// Its first turn began: no longer an unsent session. True when it was one.
export function noteSent(unsent: string[], id: string): boolean {
  const at = unsent.indexOf(id)
  if (at < 0) return false
  unsent.splice(at, 1)
  return true
}

// Every reader below takes what data.json holds, which may be old, hand-edited or damaged, and returns something safe to use.
type Obj = Record<string, unknown>
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v)
const str = (v: unknown, max: number): string | undefined => (typeof v === 'string' && v.length <= max ? v : undefined)
const num = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? v : undefined)
const strings = (v: unknown, items: number, max: number): string[] | undefined =>
  Array.isArray(v) && v.length <= items && v.every(x => typeof x === 'string' && x.length <= max) ? (v as string[]) : undefined
// The last `max` entries of an object of non-negative numbers; a key that is not a short string or a value that is not a number is left out.
const sums = (v: unknown, max: number): Record<string, number> =>
  Object.fromEntries(isObj(v) ? Object.entries(v).flatMap(([k, n]) => (k.length <= 100 && typeof n === 'number' && Number.isFinite(n) && n >= 0 ? [[k, n] as [string, number]] : [])).slice(-max) : [])

const POOLS: Pool[] = ['account', 'api']
// An agent id is kept as it was given (an import from Agent Client may say "My Agent"): up to 64 characters, not blank, no control
// character, and no | (the ledger joins the id and the pool with it).
const NOT_IDS = new Set(['__proto__', 'constructor', 'prototype'])
const goodId = (id: string): boolean =>
  id.length <= 64 && id.trim() !== '' && !id.includes('|') && !NOT_IDS.has(id) && !Array.from(id).some(c => c.charCodeAt(0) < 32)
const VAR = /^[A-Za-z_][A-Za-z0-9_]{0,63}$/
const DAY = /^\d{4}-\d{2}-\d{2}$/

const copyAgent = (a: ChatAgent): ChatAgent => ({ ...a, args: [...a.args], keyVars: [...a.keyVars], pools: [...a.pools] })

// A missing field takes the preset's value when the id is a preset; a field of the wrong type drops the agent. The same rules hold for
// what is read back from data.json and for what is imported, so an imported agent is still there after a restart.
export function readAgent(v: unknown): ChatAgent | undefined {
  if (!isObj(v)) return undefined
  const id = str(v.id, 64)
  const command = str(v.command, 500)?.trim()
  if (id === undefined || !goodId(id) || command === undefined || command === '') return undefined
  const preset = PRESETS.find(p => p.id === id)
  const args = v.args === undefined ? (preset?.args ?? []) : strings(v.args, 50, 500)
  const keyVars = v.keyVars === undefined ? (preset?.keyVars ?? []) : strings(v.keyVars, 8, 64)
  if (args === undefined || keyVars === undefined || !keyVars.every(k => VAR.test(k))) return undefined
  const given: unknown[] = Array.isArray(v.pools) ? v.pools : (preset?.pools ?? [])
  // The API pool needs a variable to put the key in.
  const pools = POOLS.filter(p => given.includes(p) && (p === 'account' || keyVars.length > 0))
  const name = str(v.name, 80)?.trim()
  return {
    id,
    name: name === undefined || name === '' ? (preset?.name ?? id) : name,
    command,
    args: [...args],
    keyVars: [...keyVars],
    enabled: typeof v.enabled === 'boolean' ? v.enabled : (preset?.enabled ?? false),
    pools: pools.length > 0 ? pools : ['account'],
  }
}

function readAgents(v: unknown): ChatAgent[] {
  const out: ChatAgent[] = []
  for (const item of Array.isArray(v) ? v.slice(0, MAX_AGENTS) : []) {
    const agent = readAgent(item)
    if (agent !== undefined && !out.some(a => a.id === agent.id)) out.push(agent)
  }
  return out.length > 0 ? out : PRESETS.map(copyAgent)
}

function readCaps(v: unknown): Record<string, number> {
  return Object.fromEntries(isObj(v) ? Object.entries(v).flatMap(([id, n]) => (goodId(id) && typeof n === 'number' && Number.isFinite(n) && n > 0 ? [[id, n] as [string, number]] : [])) : [])
}

const plainText = (s: string): boolean => !Array.from(s).some(c => c.charCodeAt(0) < 32)
// A remembered setting's key (its category, or its id) and value (a value's id): short, one line, and a key that cannot reach the prototype.
const goodKey = (k: string): boolean => PREF_KEYS.includes(k)
const goodValue = (x: string): boolean => x !== '' && x.length <= CONFIG_VALUE_CHARS && plainText(x)

// What one agent remembers: the settings of PREF_KEYS that are well formed.
const readValues = (v: unknown): Record<string, string> =>
  Object.fromEntries(isObj(v) ? Object.entries(v).flatMap(([k, x]) => (goodKey(k) && typeof x === 'string' && goodValue(x) ? [[k, x] as [string, string]] : [])) : [])

// What is remembered for each agent. An agent that keeps nothing well formed is left out.
function readConfig(v: unknown): Record<string, Record<string, string>> {
  const rows: [string, Record<string, string>][] = []
  for (const [id, values] of isObj(v) ? Object.entries(v) : []) {
    const kept = readValues(values)
    if (goodId(id) && Object.keys(kept).length > 0) rows.push([id, kept])
  }
  return Object.fromEntries(rows.slice(0, MAX_AGENTS))
}

function readLedger(v: unknown): LedgerData {
  const o = isObj(v) ? v : {}
  const days = isObj(o.days) ? Object.entries(o.days).filter(([day, b]) => DAY.test(day) && isObj(b)).slice(-MAX_DAYS) : []
  return {
    days: Object.fromEntries(days.map(([day, b]): [string, Record<string, number>] => [day, sums(b, 100)])),
    sessions: sums(o.sessions, MAX_SESSIONS),
    firstApiAsked: strings(o.firstApiAsked, MAX_ASKED, 200) ?? [],
  }
}

function readAnswers(v: unknown): CacheData {
  const rows: [string, { answer: string; at: number }][] = []
  for (const [key, e] of Object.entries(isObj(v) && isObj(v.entries) ? v.entries : {})) {
    const at = isObj(e) ? num(e.at) : undefined
    if (isObj(e) && typeof e.answer === 'string' && e.answer.length <= ANSWER_CHARS && at !== undefined && key.length <= KEY_CHARS) rows.push([key, { answer: e.answer, at }])
  }
  const answers = { entries: Object.fromEntries(rows.slice(-MAX_ENTRIES)) }
  fitCache(answers)
  return answers
}

// One bar of the limits: how much is used (0 to 1), when it resets (unix seconds, 0 when unknown) and a short status word.
function readLimit(v: unknown): Limit | undefined {
  if (!isObj(v)) return undefined
  const used = num(v.used)
  const resetsAt = num(v.resetsAt)
  // A reset time past year 5000 in seconds is a time in milliseconds by mistake.
  if (used === undefined || used < 0 || resetsAt === undefined || resetsAt < 0 || resetsAt > 1e11) return undefined
  return { used: Math.min(1, used), resetsAt, status: str(v.status, 40) ?? '' }
}

// The limits that were kept: at least one bar, a time they were read that is not in the future (a clock gone wrong would make old
// numbers pass for fresh), and only the fields below.
export function readLimits(v: unknown, now: number): Limits | undefined {
  if (!isObj(v)) return undefined
  const at = num(v.at)
  const fiveHour = readLimit(v.fiveHour)
  const sevenDay = readLimit(v.sevenDay)
  if (at === undefined || at <= 0 || at > now + 300_000 || (fiveHour === undefined && sevenDay === undefined)) return undefined
  const agent = str(v.agent, 64)
  return { ...(fiveHour === undefined ? {} : { fiveHour }), ...(sevenDay === undefined ? {} : { sevenDay }), at, ...(agent !== undefined && goodId(agent) ? { agent } : {}) }
}

function readOwn(v: unknown): OwnSession[] {
  const out: OwnSession[] = []
  const seen = new Set<string>()
  for (const s of Array.isArray(v) ? v : []) {
    if (!isObj(s)) continue
    const id = str(s.id, 200)
    const agent = str(s.agent, 64)
    const title = str(s.title, 300)
    const cwd = str(s.cwd, 1000)
    const created = num(s.created)
    const lastActivity = num(s.lastActivity)
    if (id === undefined || id === '' || seen.has(id) || agent === undefined || title === undefined || cwd === undefined || created === undefined || lastActivity === undefined) continue
    seen.add(id)
    out.push({ id, agent, title, cwd, created, lastActivity, archived: s.archived === true })
  }
  return out.slice(-MAX_OWN)
}

// Old data.json files (only the two lean-gate paths, or nothing) give the defaults. The ledger is cut to its last 60 days.
// appRecordsDefault: where the Claude app keeps its records when the file does not say (app-records.ts knows it).
export function readChat(raw: unknown, appRecordsDefault: string): { settings: ChatSettings; data: ChatData } {
  const o = isObj(raw) ? raw : {}
  const ledger = readLedger(o.ledger)
  prune(ledger, new Date(), LEDGER_DAYS)
  const delay = num(o.noteDelaySec)
  const limits = readLimits(o.limits, Date.now())
  const queues = readQueues(o.queues)
  return {
    settings: {
      chatAgents: readAgents(o.chatAgents),
      defaultAgent: str(o.defaultAgent, 64) ?? 'claude-code',
      defaultPool: o.defaultPool === 'api' ? 'api' : 'account',
      limitFallback: 'ask',
      capUsd: readCaps(o.capUsd),
      noteDelaySec: delay === undefined ? 15 : Math.min(3600, Math.max(0, delay)),
      appRecordsDir: str(o.appRecordsDir, 500)?.trim() ?? appRecordsDefault,
      claudeExe: str(o.claudeExe, 500)?.trim() ?? '',
      chatConfig: readConfig(o.chatConfig),
      openCodeModelTold: o.openCodeModelTold === true,
    },
    data: {
      ledger,
      answers: readAnswers(o.answers),
      ownSessions: readOwn(o.ownSessions),
      ...(limits === undefined ? {} : { limits }),
      unsent: (strings(o.unsent, MAX_UNSENT * 2, 200) ?? []).filter(id => id !== '').slice(-MAX_UNSENT),
      ...(Object.keys(queues).length === 0 ? {} : { queues }),
    },
  }
}

export const capOf = (caps: Record<string, number>, agentId: string): number | undefined => Object.entries(caps).find(([id]) => id === agentId)?.[1]

// The caps with one agent's changed; a cap of 0 takes the entry out.
export const withCap = (caps: Record<string, number>, agentId: string, usd: number): Record<string, number> => ({
  ...Object.fromEntries(Object.entries(caps).filter(([id]) => id !== agentId)),
  ...(usd > 0 ? { [agentId]: usd } : {}),
})

type Config = Record<string, Record<string, string>>

// What is remembered for one agent, as a copy the caller may change.
export const configOf = (config: Config, agentId: string): Record<string, string> => ({ ...Object.entries(config).find(([id]) => id === agentId)?.[1] })

// The remembered settings with one value set for one agent. The same object comes back when nothing changes (the value is there
// already, or the agent id, the key or the value is not one that is kept), so the caller need not save.
export function withConfig(config: Config, agentId: string, key: string, value: string): Config {
  if (!goodId(agentId) || !goodKey(key) || !goodValue(value)) return config
  const mine = Object.entries(configOf(config, agentId))
  if (mine.some(([k, v]) => k === key && v === value)) return config
  const set: [string, string] = [key, value]
  const next = Object.fromEntries([...mine.filter(([k]) => k !== key), set])
  return { ...Object.fromEntries(Object.entries(config).filter(([id]) => id !== agentId)), [agentId]: next }
}

// The remembered settings without one of an agent's (the key given), or without any of them. The last one leaves no empty entry.
export function withoutConfig(config: Config, agentId: string, key?: string): Config {
  const rest = Object.entries(config).filter(([id]) => id !== agentId)
  const left = Object.entries(configOf(config, agentId)).filter(([k]) => key !== undefined && k !== key)
  const mine: [string, Record<string, string>][] = left.length > 0 ? [[agentId, Object.fromEntries(left)]] : []
  return Object.fromEntries([...rest, ...mine])
}

// What an agent remembers, in words for the settings page: the model first, then the others in the order they were set.
export function configWords(values: Record<string, string>): string {
  const rows = Object.entries(values)
  return [...rows.filter(([k]) => k === 'model'), ...rows.filter(([k]) => k !== 'model')].map(([k, v]) => `${k.replace(/_/g, ' ')} ${v}`).join(', ')
}

// Agent Client's own ids for the agents this plugin knows under another id.
const AGENT_CLIENT_IDS = new Map([
  ['claude-code-acp', 'claude-code'],
  ['codex-acp', 'codex'],
  ['gemini-cli', 'gemini'],
  ['kiro-cli', 'kiro'],
  ['hermes-agent', 'hermes'],
  ['pi-acp', 'pi'],
  ['grok-build', 'grok'],
])

// An imported agent under the id it is kept by (Agent Client's ids of the agents this plugin knows are mapped), checked by readAgent's
// rules; undefined when those rules drop it.
export const importedAs = (imp: ChatAgent): ChatAgent | undefined => readAgent({ ...imp, id: AGENT_CLIENT_IDS.get(imp.id) ?? imp.id })

// An agent this plugin knows takes the command, arguments and switch of the imported one (its name, key variables and pools stay); any
// other imported agent is added. One that readAgent would drop at the next start is skipped now.
export function mergeImported(current: ChatAgent[], imported: ChatAgent[]): ChatAgent[] {
  const out = current.map(copyAgent)
  for (const raw of imported) {
    const imp = importedAs(raw)
    if (imp === undefined) continue
    const id = imp.id
    const known = out.find(a => a.id === id)
    if (known !== undefined) {
      known.command = imp.command
      known.args = [...imp.args]
      known.enabled = imp.enabled
    } else if (out.length < MAX_AGENTS) out.push(copyAgent(imp))
  }
  return out
}

// ---- Small words

// Obsidian wants lower-case letters, digits and dashes in a secret's id. Each agent id gets its own: a plain id (lower-case words joined
// by single dashes, as every preset's) is used as it is, any other is written in hex after "x--", which a plain id can never contain.
export const keyId = (agentId: string): string =>
  /^[a-z0-9-]+$/.test(agentId) && !agentId.startsWith('-') && !agentId.endsWith('-') && !agentId.includes('--')
    ? `lean-gate-key-${agentId}`
    : `lean-gate-key-x--${Array.from(new TextEncoder().encode(agentId), b => b.toString(16).padStart(2, '0')).join('')}`

const sendingThrough = (chat: Chat, send: Chat['send'], steer: Chat['steer'] = (text, images) => chat.steer(text, images)): Chat => ({
  get sessionId() {
    return chat.sessionId
  },
  get caps() {
    return chat.caps
  },
  send,
  steer,
  answer: (askId, optionId) => chat.answer(askId, optionId),
  answerQuestion: (id, answers) => chat.answerQuestion(id, answers),
  setMode: mode => chat.setMode(mode),
  setConfig: (optionId, value) => chat.setConfig(optionId, value),
  refreshQuota: () => chat.refreshQuota(),
  stop: () => chat.stop(),
  stopChild: sessionId => chat.stopChild?.(sessionId) ?? Promise.resolve(),
  close: () => chat.close(),
  on: listener => chat.on(listener),
})

// The chat the host hands out: every turn, whoever sends it (the pane, the note timer, a fallback), and every message put into a running
// turn passes `check` first, which throws to refuse it (the API pool's daily cap).
export const gated = (chat: Chat, check: () => void): Chat =>
  sendingThrough(
    chat,
    async (text, images) => {
      check()
      await chat.send(text, images)
    },
    async (text, images) => {
      check()
      return await chat.steer(text, images)
    },
  )

// Lines waiting for a chat (a side session that ended its turn) go in front of its next prompt. A send that is refused puts them back,
// and so does a turn that fails, which the send itself does not say: the agent may never have read them.
// Not an async function: the engine says 'busy' inside send, and the pane looks for that as soon as send returns.
export const noted = (chat: Chat, take: () => string[], keep: (lines: string[]) => void): Chat =>
  sendingThrough(chat, (text, images) => {
    const lines = take()
    if (lines.length === 0) return chat.send(text, images)
    let failed = false
    const off = chat.on(e => {
      if (e.kind === 'error' || e.kind === 'limit-hit' || e.kind === 'exit') failed = true
    })
    return chat
      .send(`${lines.join('\n')}\n\n${text}`, images)
      .catch((error: unknown) => {
        failed = true
        throw error
      })
      .finally(() => {
        off()
        if (failed) keep(lines)
      })
  })

// ---- Side sessions: what a chat may ask for, and what it is told

export const MAX_SIDE_CHATS = 6 // side sessions open at once; a chat that starts them in a loop stops here
const SIDE_TITLE_CHARS = 80
const SIDE_PROMPT_CHARS = 50_000

// What an agent asked for, checked: it comes from a model. A folder is only looked at when one is given.
export function sideRequest(o: { title?: unknown; prompt?: unknown; cwd?: unknown }): { title: string; prompt: string; cwd?: string } {
  const title = typeof o.title === 'string' ? oneLine(o.title, SIDE_TITLE_CHARS) : ''
  if (title === '') throw new Error('A side session needs a title.')
  if (typeof o.prompt !== 'string' || o.prompt.trim() === '') throw new Error('A side session needs a prompt.')
  if (o.prompt.length > SIDE_PROMPT_CHARS) throw new Error(`The prompt is too long: at most ${SIDE_PROMPT_CHARS} characters.`)
  if (o.cwd !== undefined && typeof o.cwd !== 'string') throw new Error('The folder of a side session is a path.')
  const cwd = o.cwd?.trim()
  return { title, prompt: o.prompt, ...(cwd === undefined || cwd === '' ? {} : { cwd }) }
}

export const endedNote = (title: string, key: string): string => `The side session "${title}" ended its first turn. read_session with key ${key} gives its answer.`

// Whether dir is root or below it. Both are real absolute paths (links followed already); fold: the system ignores letter case.
export function withinFolder(root: string, dir: string, fold: boolean): boolean {
  const clean = (p: string): string => {
    const s = slash(p).replace(/\/+$/, '')
    return fold ? s.toLowerCase() : s
  }
  return clean(dir) === clean(root) || clean(dir).startsWith(`${clean(root)}/`)
}

export const poolName = (pool: Pool): string => (pool === 'api' ? 'API key' : 'account')
