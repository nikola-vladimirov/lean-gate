// What the chat engine decides without a process, the disk or the protocol library: how an agent's messages become ChatEvents, how
// its quota and cost reports become bars and prices, how a limit refusal is told from other errors, how a program is started on
// Windows, and which files an agent may touch. Everything here comes from another program, so each value is narrowed before it is
// used and a shape that does not fit is skipped, never guessed at. No obsidian and no node imports, so `claude plugin test .` runs it.
import type { Answers, Attachment, Caps, ChatEvent, Command, ConfigOption, ConfigValue, FileChange, Limit, Limits, McpServerSpec, Option, PlanEntry, QuestionField, SessionRow, Steered, Tokens, WorkFact } from './chat-types'
import { MAX_CHANGE_CHARS } from './diff'

type Rec = Record<string, unknown>
const isObj = (v: unknown): boolean => typeof v === 'object' && v !== null && !Array.isArray(v)
const rec = (v: unknown): Rec => (isObj(v) ? (v as Rec) : {})
const str = (v: unknown): string | undefined => (typeof v === 'string' ? v : undefined)
const num = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? v : undefined)
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : [])
const clip = (s: string, max: number): string => (s.length > max ? `${s.slice(0, max - 3)}...` : s)
// Text on one line, with control characters made into spaces.
const plain = (s: string): string => Array.from(s, c => (c.charCodeAt(0) < 32 ? ' ' : c)).join('').replace(/\s+/g, ' ').trim()
// Money to a millionth of a dollar: the difference of two running totals should not carry float noise.
const micro = (usd: number): number => Math.round(usd * 1e6) / 1e6

const MAX_TRACKED = 2000
const MAX_DETAIL = 4000
const MAX_CHANGES = 20
const MAX_PLAN = 100
const MAX_FIELDS = 20
const MAX_FIELD_OPTIONS = 50
const MAX_VALUE = 2000
const MAX_COMMANDS = 500
const MAX_OPTIONS = 12
const MAX_ROWS = 500

// ---- What an agent can do, from its answer to `initialize`

// How a saved session is reopened: `session/load` replays the conversation, `session/resume` does not.
export function resumeHow(init: unknown): 'load' | 'resume' | undefined {
  const a = rec(rec(init).agentCapabilities)
  if (a.loadSession === true) return 'load'
  return isObj(rec(a.sessionCapabilities).resume) ? 'resume' : undefined
}

export function capsOf(init: unknown): Caps {
  const a = rec(rec(init).agentCapabilities)
  const sessions = rec(a.sessionCapabilities)
  return {
    images: rec(a.promptCapabilities).image === true,
    load: resumeHow(init) !== undefined,
    list: isObj(sessions.list),
    // An agent that has subagent sessions says so in its session capabilities, or (claude-agent-acp) in what its session reads offer.
    subagents: isObj(sessions.subagents) || isObj(rec(rec(rec(init)._meta).sessionRead).subagents),
    quota: isObj(a.quota),
    // claude-agent-acp's `_session/steering`: a message into the running turn.
    steering: rec(rec(rec(init)._meta).steering).supported === true,
  }
}

// What `_session/steering` answered: taken into the running turn, or not taken because none runs. Anything else (an agent that started a
// turn of its own, say) leaves it open.
export function steeredAs(answer: unknown): Steered {
  const outcome = rec(answer).outcome
  if (outcome === 'injected') return 'injected'
  return outcome === 'promptRequired' ? 'idle' : 'unknown'
}

// The modes a session offers, from the answer to `session/new`, `session/load` or `session/resume`.
export function modesOf(response: unknown): { mode: string; modes: string[] } | undefined {
  const m = rec(rec(response).modes)
  const mode = str(m.currentModeId)
  if (mode === undefined) return undefined
  return { mode, modes: list(m.availableModes).flatMap(x => str(rec(x).id) ?? []) }
}

// ---- Messages from the agent during a chat

export interface MapState {
  // The session the chat opened. Any other session that sends updates is a subagent's.
  root: string
  seq: number
  // The text message being streamed: chunks that name no message continue it until something else happens.
  open: string
  openId: string
  tools: Map<string, { title: string; status: string; detail?: string; toolKind?: string; changes?: FileChange[] }>
  kids: Map<string, { name: string; state: string; parentTool?: string }>
  // The ids of the background commands and agents still running: closing the chat then ends the whole program (chat.ts).
  working: Set<string>
  modes: string[]
  // The settings the session offers now (model, effort, ...), as the pane was last told.
  config: ConfigOption[]
  turn: boolean
  // True while an agent replays a saved session: the cost it reports then is history, not spending.
  replay: boolean
  // base: the running total the root session reported last in this program; kids: the same for each subagent session, so each
  // counter is compared only with itself. last: the root's newest total. turn: spent in the running turn. moved: a total arrived in the
  // turn. claude-agent-acp's running total starts again at 0 in each program, a resumed session too (checked by the resume case of
  // chat.io.ts: 0.148 USD after the first program, 0.0088 after the first turn of the next), so every program starts from no base.
  // Measured for claude-agent-acp only; another agent whose total carries on across a resume is counted too high for its first turn
  // after one (the safe side for a spending cap).
  cost: { base?: number; kids: Map<string, number>; last?: number; turn?: number; moved: boolean }
}

export const newState = (): MapState => ({
  root: '',
  seq: 0,
  open: '',
  openId: '',
  tools: new Map(),
  kids: new Map(),
  working: new Set(),
  modes: [],
  config: [],
  turn: false,
  replay: false,
  cost: { kids: new Map(), moved: false },
})

// A map that keeps at most MAX_TRACKED entries: the oldest goes first.
function remember<V>(m: Map<string, V>, key: string, value: NoInfer<V>): void {
  if (!m.has(key) && m.size >= MAX_TRACKED) {
    const oldest = m.keys().next().value
    if (oldest !== undefined) m.delete(oldest)
  }
  m.set(key, value)
}

const textOf = (content: unknown): string => {
  const c = rec(content)
  return c.type === 'text' ? (str(c.text) ?? '') : ''
}

function chunk(s: MapState, u: Rec, role: 'agent' | 'user' | 'thought', child: string | undefined): ChatEvent[] {
  const text = textOf(u.content)
  // The pane already shows what the owner typed: an agent that echoes it back during a live turn would show it twice.
  if (text === '' || (role === 'user' && s.turn && !s.replay && child === undefined)) return []
  const given = str(u.messageId)
  const scope = `${child ?? 'root'}:${role}`
  const key = given === undefined ? scope : `${scope}:${given}`
  if (given !== undefined) s.openId = key
  else if (s.open !== key) s.openId = `${scope}:m${++s.seq}`
  s.open = key
  return [{ kind: 'text', id: s.openId, ...(child === undefined ? {} : { child }), role, text }]
}

// A command's output comes fenced as Markdown (claude-agent-acp); it is shown as it is, without the fence.
function unfenced(s: string): string {
  const t = s.trimEnd()
  const first = t.indexOf('\n')
  return t.startsWith('```') && t.endsWith('```') && first > 0 && first < t.length - 3 ? t.slice(first + 1, -3).replace(/\n$/, '') : s
}

// What a tool call shows when it is opened: the text it produced. Its edits are shown as diffs (changesOf).
function toolDetail(u: Rec): string | undefined {
  const parts: string[] = []
  for (const item of list(u.content)) {
    const c = rec(item)
    const t = c.type === 'content' ? textOf(c.content) : ''
    if (t !== '') parts.push(unfenced(t))
  }
  return parts.length === 0 ? undefined : clip(parts.join('\n'), MAX_DETAIL)
}

// A file too big to compare is cut just past the limit, so the diff says it is too big and the page never holds all of it.
const capped = (s: string): string => (s.length > MAX_CHANGE_CHARS ? s.slice(0, MAX_CHANGE_CHARS + 1) : s)

// The files a tool call edits, from its content's diffs. Undefined when there are none, so an update without them keeps the ones before.
function changesOf(content: unknown): FileChange[] | undefined {
  const out: FileChange[] = []
  for (const item of list(content)) {
    const c = rec(item)
    const path = c.type === 'diff' ? str(c.path) : undefined
    if (path === undefined || path === '') continue
    const before = str(c.oldText)
    out.push({ path, ...(before === undefined ? {} : { before: capped(before) }), after: capped(str(c.newText) ?? '') })
    if (out.length === MAX_CHANGES) break
  }
  return out.length === 0 ? undefined : out
}

const childEvent = (id: string, k: { name: string; state: string; parentTool?: string }): ChatEvent => ({
  kind: 'child',
  id,
  ...(k.parentTool === undefined ? {} : { parentTool: k.parentTool }),
  name: k.name,
  state: k.state,
})

// A subagent's card goes under the tool call that started it, once that call is known.
function adopt(s: MapState, kid: string, parentTool: string): ChatEvent[] {
  const k = s.kids.get(kid)
  if (k === undefined || k.parentTool !== undefined) return []
  k.parentTool = parentTool
  return [childEvent(kid, k)]
}

function tool(s: MapState, u: Rec, child: string | undefined): ChatEvent[] {
  const id = str(u.toolCallId)
  if (id === undefined || id === '') return []
  s.open = ''
  const before = s.tools.get(id)
  const title = str(u.title) ?? before?.title ?? str(u.name) ?? 'Tool'
  const status = str(u.status) ?? before?.status ?? 'pending'
  const detail = toolDetail(u) ?? before?.detail
  const toolKind = str(u.kind) ?? before?.toolKind
  const changes = changesOf(u.content) ?? before?.changes
  remember(s.tools, id, { title, status, detail, toolKind, changes })
  const events: ChatEvent[] = [
    {
      kind: 'tool',
      id,
      ...(child === undefined ? {} : { child }),
      title,
      status,
      ...(detail === undefined ? {} : { detail }),
      ...(toolKind === undefined ? {} : { toolKind }),
      ...(changes === undefined ? {} : { changes }),
    },
  ]
  // A call that works on a subagent's session names it: the card goes under that call.
  for (const item of list(u.content)) {
    const ref = rec(item)
    const kid = ref.type === 'session' ? str(ref.sessionId) : undefined
    if (kid !== undefined) events.push(...adopt(s, kid, id))
  }
  return events
}

// ---- Work that can outlive a turn (running.ts)

const TASK_ID = /^[A-Za-z0-9_-]{1,64}$/
const TASK_END = new Map<string, WorkFact['state']>([['completed', 'done'], ['failed', 'failed'], ['killed', 'stopped'], ['stopped', 'stopped'], ['cancelled', 'stopped']])
const taskEnd = (v: unknown): WorkFact['state'] => TASK_END.get(str(v) ?? '')

// One fact as an event. Which work still runs is kept, so closing a chat can end what it started.
function work(s: MapState, fact: WorkFact): ChatEvent {
  if (fact.state === 'done' || fact.state === 'failed' || fact.state === 'stopped') s.working.delete(fact.id)
  else if (fact.what === 'agent' || fact.background === true) s.working.add(fact.id)
  return { kind: 'work', ...fact }
}

// Claude Code's task messages (asked for in chat.ts): a background command or an agent started, moved or ended. A saved session's
// replay sends none, so nothing from history shows as running.
export function taskOf(s: MapState, params: unknown): ChatEvent[] {
  const n = rec(params)
  const m = rec(n.message)
  const id = str(m.task_id)
  if (s.replay || m.type !== 'system' || n.sessionId !== s.root || id === undefined || !TASK_ID.test(id)) return []
  if (m.subtype === 'task_started') {
    if (m.skip_transcript === true) return [] // the program's own housekeeping
    const what = str(m.task_type)?.endsWith('agent') === true ? 'agent' : 'process'
    // A command is named by what runs, as its card shows it (the adapter titles a shell call with the command itself); the model's
    // description only when the call was not seen.
    const command = what === 'process' ? s.tools.get(str(m.tool_use_id) ?? '')?.title : undefined
    const title = clip(plain(visible(command ?? str(m.description) ?? '')), 200)
    return [work(s, { id, what, ...(title === '' ? {} : { title }), state: 'running', background: m.is_backgrounded === true })]
  }
  if (m.subtype === 'task_updated') {
    const patch = rec(m.patch)
    const state = taskEnd(patch.status)
    if (state !== undefined) return [work(s, { id, state })]
    return patch.is_backgrounded === true ? [work(s, { id, background: true })] : []
  }
  if (m.subtype !== 'task_notification') return []
  const state = taskEnd(m.status)
  const output = str(m.output_file)
  return state === undefined ? [] : [work(s, { id, state, ...(output === undefined || output === '' ? {} : { output }) })]
}

// What a session update says of such work, read after mapUpdate has taken the same update in: a subagent's announcement, and the file
// a background command's result names for its output. The subagent's session id (a resumed one's ends in `:generation:n`) names its
// card, and stops it when the agent offers that.
export function workOf(s: MapState, params: unknown): ChatEvent[] {
  const u = rec(rec(params).update)
  if (s.replay) return []
  if (u.sessionUpdate === 'tool_call_update') {
    const result = rec(rec(rec(u._meta).claudeCode).toolResponse)
    const task = str(result.backgroundTaskId)
    const output = str(result.backgroundOutputPath)
    return task !== undefined && TASK_ID.test(task) && output !== undefined ? [work(s, { id: task, output })] : []
  }
  const card = str(u.sessionId) ?? ''
  const k = u.sessionUpdate === 'subagent_update' ? s.kids.get(card) : undefined
  if (k === undefined) return []
  const state = k.state === 'running' || k.state === 'waiting' || k.state === 'done' || k.state === 'failed' || k.state === 'stopped' ? k.state : undefined
  const cancel = rec(u.capabilities).cancel === undefined ? {} : { cancel: card }
  return [work(s, { id: card.replace(/:generation:\d+$/, ''), what: 'agent', title: k.name, ...(state === undefined ? {} : { state }), card, ...cancel })]
}

// A subagent's state in plain words.
function childState(v: unknown): string | undefined {
  const o = rec(v)
  const state = str(o.state)
  if (state === undefined) return undefined
  if (state === 'requires_action') return 'waiting'
  if (state !== 'idle') return state
  const why = str(o.stopReason)
  return why === 'cancelled' ? 'stopped' : why === 'error' || why === 'refusal' ? 'failed' : 'done'
}

// An announcement of a subagent session, or a patch of one: a field the update leaves out keeps its value.
function subagent(s: MapState, u: Rec): ChatEvent[] {
  const id = str(u.sessionId)
  if (id === undefined || id === '') return []
  const before = s.kids.get(id)
  const k = {
    name: clip(str(u.title) ?? before?.name ?? str(u.description) ?? id.slice(0, 8), 80),
    state: childState(u.state) ?? before?.state ?? 'running',
    parentTool: before?.parentTool,
  }
  remember(s.kids, id, k)
  return [childEvent(id, k)]
}

// A message between two sessions. In a subagent's own view it is that subagent's first message or its report; in the parent's
// view it names the subagent it was sent to, and the call that sent it (its id is the message id) is the call the card belongs under.
function sessionMessage(s: MapState, sid: string, u: Rec): ChatEvent[] {
  const to = str(u.recipientSessionId)
  const mid = str(u.messageId)
  if (s.root !== '' && sid !== s.root) {
    const text = list(u.content).map(textOf).join('')
    if (text === '') return []
    return [{ kind: 'text', id: `${sid}:msg:${mid ?? ++s.seq}`, child: sid, role: to === sid ? 'user' : 'agent', text }]
  }
  return to !== undefined && to !== sid && mid !== undefined ? adopt(s, to, mid) : []
}

// The whole task list, as a plan update gives it.
function planOf(u: Rec): PlanEntry[] {
  return list(u.entries)
    .slice(0, MAX_PLAN)
    .flatMap((item): PlanEntry[] => {
      const e = rec(item)
      const text = clip(plain(str(e.content) ?? ''), 300)
      return text === '' ? [] : [{ text, status: e.status === 'in_progress' || e.status === 'completed' ? e.status : 'pending' }]
    })
}

function commands(u: Rec): ChatEvent[] {
  const out: Command[] = []
  for (const item of list(u.availableCommands).slice(0, MAX_COMMANDS)) {
    const c = rec(item)
    const name = str(c.name)
    if (name === undefined || name === '') continue
    const hint = str(rec(c.input).hint)
    out.push({ name, description: clip(str(c.description) ?? '', 300), ...(hint === undefined ? {} : { hint }) })
  }
  return [{ kind: 'commands', commands: out }]
}

// ---- The settings a session offers (model, effort, speed, mode, ...): the `configOptions` of select type, or the older `models` field

// The id of the option made from the older `models` field of an answer: it is set with `session/set_model`, not `session/set_config_option`.
export const MODEL_OPTION = '__model'
const MAX_SETTINGS = 20
// A model list can be long: an agent that offers every model of every provider lists some hundreds.
const MAX_CHOICES = 500

const isModel = (o: ConfigOption): boolean => o.category === 'model' || o.id === 'model'

// The choices of a select option: its values, or the values inside its groups, each once.
function choices(options: unknown): ConfigValue[] {
  const out: ConfigValue[] = []
  const seen = new Set<string>()
  const add = (v: unknown): void => {
    const o = rec(v)
    const id = str(o.value)
    if (id === undefined || id === '' || seen.has(id) || out.length >= MAX_CHOICES) return
    seen.add(id)
    const description = clip(plain(str(o.description) ?? ''), 300)
    out.push({ id, name: clip(plain(str(o.name) ?? ''), 120) || id, ...(description === '' ? {} : { description }) })
  }
  for (const item of list(options)) {
    const inner = rec(item).options
    if (Array.isArray(inner)) inner.forEach(v => add(v))
    else add(item)
  }
  return out
}

function selectOf(v: unknown): ConfigOption | undefined {
  const o = rec(v)
  const id = str(o.id)
  const current = str(o.currentValue)
  // A boolean option (and a type this plugin does not know) is left out, as is one with nothing to choose.
  if (id === undefined || id === '' || current === undefined || (o.type !== undefined && o.type !== 'select')) return undefined
  const values = choices(o.options)
  if (values.length === 0) return undefined
  // An agent can run a value it does not list: the owner still sees what is chosen.
  if (current !== '' && !values.some(x => x.id === current)) values.unshift({ id: current, name: clip(plain(current), 120) })
  const category = str(o.category)
  return { id, name: clip(plain(str(o.name) ?? ''), 80) || id, ...(category === undefined || category === '' ? {} : { category }), current, values }
}

// The select options of a `configOptions` list, in the agent's order.
export function configOf(options: unknown): ConfigOption[] {
  const out: ConfigOption[] = []
  for (const item of list(options)) {
    const o = selectOf(item)
    if (o !== undefined && out.length < MAX_SETTINGS && !out.some(x => x.id === o.id)) out.push(o)
  }
  return out
}

// What an answer (to session/new, load or resume) lets the owner choose: its `configOptions`, and, when none of them is the model, the
// older `models` field as one option of its own.
export function settingsOf(answer: unknown): ConfigOption[] {
  const a = rec(answer)
  const options = configOf(a.configOptions)
  if (options.some(isModel)) return options
  const models = rec(a.models)
  const old = selectOf({
    id: MODEL_OPTION,
    name: 'Model',
    category: 'model',
    currentValue: models.currentModelId,
    options: list(models.availableModels).map(m => ({ value: rec(m).modelId, name: rec(m).name, description: rec(m).description })),
  })
  return old === undefined ? options : [old, ...options]
}

// A new list of settings from the agent: the option made from `models` stays unless the list has a model of its own.
function setting(s: MapState, next: ConfigOption[]): ChatEvent[] {
  const kept = next.some(isModel) ? [] : s.config.filter(o => o.id === MODEL_OPTION)
  s.config = [...kept, ...next]
  return [{ kind: 'config', options: [...s.config] }]
}

// The settings at the start of a session: an event only when there are any.
export function startConfig(s: MapState, answer: unknown): ChatEvent[] {
  s.config = settingsOf(answer)
  return s.config.length === 0 ? [] : [{ kind: 'config', options: [...s.config] }]
}

// Which request makes a change, or why it is refused: an option the agent did not offer, or a value it did not list.
export type Change = { route: 'config' | 'model' } | { problem: string }

export function changeOf(s: MapState, optionId: string, value: string): Change {
  const option = s.config.find(o => o.id === optionId)
  if (option === undefined) return { problem: `${clip(plain(optionId), 40)} is not a setting of this chat agent.` }
  if (!option.values.some(v => v.id === value)) return { problem: `${clip(plain(value), 60)} is not a choice of ${option.name}.` }
  return { route: optionId === MODEL_OPTION ? 'model' : 'config' }
}

// The settings after the agent took a change: the full list it answered with (a change can add or take away other settings, as a model
// without effort levels does), else the list it had with the new value in place.
export function changed(s: MapState, answer: unknown, optionId: string, value: string): ChatEvent[] {
  const next = configOf(rec(answer).configOptions)
  if (next.length > 0) return setting(s, next)
  s.config = s.config.map(o => (o.id === optionId ? { ...o, current: value } : o))
  return [{ kind: 'config', options: [...s.config] }]
}

// What a running total spent since the highest one before it: the difference, or the whole total when there is none or the counter went
// back (it started again). Counting too much is the safe side for a spending cap.
export function spentSince(before: number | undefined, total: number): number {
  return before !== undefined && total >= before ? micro(total - before) : total
}

// `usage_update` carries a session's running cost. Only dollars are priced: another unit (credits) is never turned into a price. Each
// session that reports (the chat's own, or a subagent's) is compared with its own last total.
function usage(s: MapState, u: Rec, sid: string): ChatEvent[] {
  const cost = rec(u.cost)
  const amount = num(cost.amount)
  if (amount === undefined || amount < 0 || cost.currency !== 'USD') return []
  const c = s.cost
  const total = micro(amount)
  const root = s.root === '' || sid === '' || sid === s.root
  const before = root ? c.base : c.kids.get(sid)
  const spent = spentSince(before, total)
  // A smaller total is a new counter: counted in full, and the base of the reports after it.
  if (root) {
    c.base = total
    c.last = total
  } else remember(c.kids, sid, total)
  if (s.replay) return []
  if (s.turn) {
    // The turn's price waits for the turn's end, to go out with its tokens.
    c.turn = micro((c.turn ?? 0) + spent)
    c.moved = true
    return []
  }
  // A subagent's report outside a turn is priced, and the session total stays the chat's own.
  return [{ kind: 'cost', turnUsd: spent, ...(c.last === undefined ? {} : { sessionUsd: c.last }) }]
}

export function mapUpdate(s: MapState, params: unknown): ChatEvent[] {
  const n = rec(params)
  const sid = str(n.sessionId) ?? ''
  const u = rec(n.update)
  const kind = str(u.sessionUpdate)
  const child = s.root !== '' && sid !== '' && sid !== s.root ? sid : undefined
  // Whatever a subagent says, its card exists first.
  const intro = child !== undefined && kind !== 'subagent_update' && !s.kids.has(child) ? subagent(s, { sessionId: child }) : []
  return [...intro, ...byKind(s, kind, u, sid, child)]
}

function byKind(s: MapState, kind: string | undefined, u: Rec, sid: string, child: string | undefined): ChatEvent[] {
  switch (kind) {
    case 'agent_message_chunk':
      return chunk(s, u, 'agent', child)
    case 'agent_thought_chunk':
      return chunk(s, u, 'thought', child)
    case 'user_message_chunk':
      return chunk(s, u, 'user', child)
    case 'tool_call':
    case 'tool_call_update':
      return tool(s, u, child)
    case 'plan':
      // A subagent's checklist is its own, not the chat's task list.
      return child === undefined ? [{ kind: 'plan', entries: planOf(u) }] : []
    case 'available_commands_update':
      return commands(u)
    case 'current_mode_update': {
      const mode = str(u.currentModeId)
      return mode === undefined ? [] : [{ kind: 'mode', mode, modes: [...s.modes] }]
    }
    case 'config_option_update':
      // A subagent's own settings are not the chat's.
      return child === undefined && Array.isArray(u.configOptions) ? setting(s, configOf(u.configOptions)) : []
    case 'usage_update':
      return usage(s, u, sid)
    case 'subagent_update':
      return subagent(s, u)
    case 'session_message':
      return sessionMessage(s, sid, u)
    default:
      return []
  }
}

// ---- A turn: from the prompt to the agent's answer

export function turnStart(s: MapState): void {
  s.turn = true
  s.open = ''
  s.cost.turn = undefined
  s.cost.moved = false
}

const count = (v: unknown): number => Math.max(0, Math.round(num(v) ?? 0))

// The tokens a turn used, from the prompt answer's `usage`. An agent that reports none gets none.
export function tokensOf(u: unknown): Tokens | undefined {
  const r = rec(u)
  if (num(r.inputTokens) === undefined && num(r.outputTokens) === undefined) return undefined
  return { input: count(r.inputTokens), output: count(r.outputTokens), cacheRead: count(r.cachedReadTokens), cacheWrite: count(r.cachedWriteTokens) }
}

// What the turn has cost so far, given out once.
export function costEvent(s: MapState, tokens: Tokens | undefined): ChatEvent[] {
  const { turn: turnUsd, moved } = s.cost
  s.cost.turn = undefined
  s.cost.moved = false
  if (turnUsd === undefined && tokens === undefined && !moved) return []
  return [{ kind: 'cost', ...(turnUsd === undefined ? {} : { turnUsd }), ...(s.cost.last === undefined ? {} : { sessionUsd: s.cost.last }), ...(tokens === undefined ? {} : { tokens }) }]
}

// The turn ended: its price and tokens (when the agent reported them), then `done` with the agent's stop reason as it gave it.
export function turnDone(s: MapState, response: unknown): ChatEvent[] {
  s.turn = false
  s.open = ''
  const r = rec(response)
  return [...costEvent(s, tokensOf(r.usage)), { kind: 'done', stop: str(r.stopReason) ?? 'end_turn' }]
}

// The turn failed: a stop the owner asked for is a normal end, a refused account is `limit-hit`, anything else is `error`.
export function turnFailed(s: MapState, error: unknown): ChatEvent[] {
  s.turn = false
  s.open = ''
  const spent = costEvent(s, undefined)
  if (rec(error).code === -32800) return [...spent, { kind: 'done', stop: 'cancelled' }]
  const limit = limitRefusal(error)
  return [...spent, limit === undefined ? { kind: 'error', message: errorText(error) } : { kind: 'limit-hit', message: limit }]
}

// ---- Errors

// Quota exceeded is -32003 in claude-agent-acp. Another agent may say it in words, so a few plain phrases count too.
const LIMIT_TEXT = /\b(?:quota exceeded|usage limit|limit reached|out of (?:credits|usage)|credit balance is too low)\b/i

function when(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return clip(plain(iso), 40)
  const two = (n: number): string => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}:${two(d.getMinutes())}`
}

// A sentence when a turn was refused because the account's limit is used up, else undefined.
export function limitRefusal(error: unknown): string | undefined {
  const e = rec(error)
  const data = rec(e.data)
  const message = clip(plain(str(e.message) ?? ''), 300)
  // A burst limit of the API is not a used-up account: only a window that rejected the request counts.
  const rejected = data.errorKind === 'rate_limit' && rec(data.rateLimit).status === 'rejected'
  if (e.code !== -32003 && !rejected && !LIMIT_TEXT.test(message)) return undefined
  const resets = str(data.resetsAt)
  const said = message === '' ? 'The account limit is reached' : message.replace(/\.+$/, '')
  return `${said}.${resets === undefined ? '' : ` Resets ${when(resets)}.`}`
}

// What an error says, for the owner. An agent's own words sit in `data` when the error itself is only "Internal error".
export function errorText(error: unknown): string {
  const e = rec(error)
  const base = plain(str(e.message) ?? '')
  const d = rec(e.data)
  const more = plain(str(d.details) ?? str(d.message) ?? str(d.error) ?? '')
  const text = more !== '' && !base.includes(more) ? (base === '' ? more : `${base}: ${more}`) : base
  return clip(text === '' ? 'The agent reported an error.' : text, 600)
}

// Why a chat agent could not be started, in a sentence; stderr is the end of what the program printed.
export function startProblem(name: string, error: unknown, stderr: string): string {
  const code = rec(error).code
  if (code === -32800) return `${name} did not answer in time.`
  if (code === -32000) return `${name} needs you to sign in first. Sign in with its own login, then start the chat again.`
  const said = plain(stderr).slice(-400)
  return `${name} could not start: ${errorText(error)}${said === '' ? '' : ` (${said})`}`
}

// ---- Quota: the account's windows, as the two bars

// One meter as a bar: used 0..1, the reset in unix seconds (0 when the agent gave none). A meter with no number says nothing.
function limitOf(m: Rec): Limit | undefined {
  const percent = num(m.usedPercent)
  const used = num(m.used)
  const cap = num(m.limit)
  const status = str(m.status) ?? 'ok'
  const fraction = percent !== undefined ? percent / 100 : used !== undefined && cap !== undefined && cap > 0 ? used / cap : status === 'exceeded' ? 1 : undefined
  if (fraction === undefined) return undefined
  const at = Date.parse(str(m.resetsAt) ?? '')
  return { used: Math.min(1, Math.max(0, fraction)), resetsAt: Number.isNaN(at) ? 0 : Math.floor(at / 1000), status }
}

// The snapshot of `quota/status` (or a `quota/status_update`) as the 5-hour and 7-day bars. claude-agent-acp names them in its
// `plan` pool; another agent is read by the window each meter covers (PT5H, P7D). A weekly window of one model and the extra-usage
// pool are not the account's own windows.
export function limitsOf(payload: unknown, now: number): Limits {
  const pools = list(rec(payload).pools).map(rec)
  const plan = pools.find(p => p.poolId === 'plan')
  const others = pools.filter(p => p !== plan && !/^(?:extra_usage|seven_day_)/.test(str(p.poolId) ?? ''))
  const find = (meterId: string, window: string): Limit | undefined => {
    for (const m of list(plan?.meters).map(rec)) {
      const hit = m.meterId === meterId ? limitOf(m) : undefined
      if (hit !== undefined) return hit
    }
    for (const pool of others) {
      for (const m of list(pool.meters).map(rec)) {
        const hit = m.meterId === meterId || m.window === window ? limitOf(m) : undefined
        if (hit !== undefined) return hit
      }
    }
    return undefined
  }
  const fiveHour = find('five_hour', 'PT5H')
  const sevenDay = find('seven_day', 'P7D')
  return { ...(fiveHour === undefined ? {} : { fiveHour }), ...(sevenDay === undefined ? {} : { sevenDay }), at: now }
}

// ---- Asking and answering

// Control, zero-width, blank-looking and text-direction characters: they could make a command look different on a card from what runs.
// eslint-disable-next-line no-control-regex, security/detect-unsafe-regex -- the control characters are what is looked for; one set of characters, nothing repeated
export const HIDDEN = /[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u00ad\u061c\u200b-\u200f\u2028-\u202e\u2060-\u2069\ufeff\u115f\u1160\u2800\u3164\uffa0\u{e0000}-\u{e007f}]/u
// eslint-disable-next-line security/detect-non-literal-regexp -- security-ok: the set above, for every match
const HIDDEN_ALL = new RegExp(HIDDEN.source, 'gu')
export const visible = (s: string): string => s.replace(/\r\n/g, '\n').replace(HIDDEN_ALL, c => `\\u{${(c.codePointAt(0) ?? 0).toString(16)}}`)

// What a permission request asks for in full: a command as written (with what it says about itself) when the title does not show all of
// it, else what the call says (a description, a plan to approve), else the input of a call that shows nothing else.
function askDetail(call: Rec, title: string, said: string | undefined, hasChanges: boolean): string | undefined {
  const input = rec(call.rawInput)
  const given = str(input.command)
  const command = given === undefined ? undefined : visible(given)
  // Never cut: the owner says yes to all of it.
  if (command !== undefined && command !== title) return said === undefined ? command : `${command}\n\n${said}`
  if (said !== undefined || command !== undefined || hasChanges || Object.keys(input).length === 0) return said
  return clip(JSON.stringify(input, null, 2), MAX_DETAIL)
}

// Claude Code's version, from the start-of-session message the adapter forwards when asked (`_claude/sdkMessage`): the only part taken.
export function claudeCodeOf(params: unknown): string | undefined {
  const message = rec(rec(params).message)
  if (message.type !== 'system' || message.subtype !== 'init') return undefined
  const version = str(message.claude_code_version)
  return version !== undefined && /^[0-9][0-9A-Za-z.+-]{0,39}$/.test(version) ? version : undefined
}

// A permission request as a question: its title, the options the agent gave (kept as they came) and what is asked, from the request and
// from what the call said before (an agent announces a call before it asks about it).
export function askOf(params: unknown, s?: MapState): { title: string; options: Option[]; detail?: string; toolKind?: string; changes?: FileChange[] } {
  const p = rec(params)
  const options: Option[] = []
  for (const item of list(p.options).slice(0, MAX_OPTIONS)) {
    const o = rec(item)
    const id = str(o.optionId)
    // An "always allow" choice names what it allows from now on, so it is kept long (the buttons wrap).
    if (id !== undefined && id !== '') options.push({ id, name: clip(plain(str(o.name) ?? id), 400), kind: str(o.kind) ?? 'allow_once' })
  }
  const call = rec(p.toolCall)
  const known = s?.tools.get(str(call.toolCallId) ?? '')
  const named = plain(str(call.title) ?? known?.title ?? 'Permission needed')
  // The title of a command is often the command itself.
  const title = clip(str(rec(call.rawInput).command) === undefined ? named : visible(named), 300)
  const toolKind = str(call.kind) ?? known?.toolKind
  const changes = changesOf(call.content) ?? known?.changes
  const detail = askDetail(call, title, toolDetail(call) ?? known?.detail, changes !== undefined)
  return { title, options, ...(detail === undefined ? {} : { detail }), ...(toolKind === undefined ? {} : { toolKind }), ...(changes === undefined ? {} : { changes }) }
}

// ---- Questions: an ACP form (claude-agent-acp's AskUserQuestion, and the forms of MCP servers)

export interface Asked {
  message: string
  fields: QuestionField[]
  numbers: string[] // the fields whose answer goes back as a number
}

// The options of a choice: `oneOf` or `anyOf` entries with a const, or a plain `enum`.
function optionsOf(schema: Rec): QuestionField['options'] {
  const titled = list(schema.oneOf).length > 0 ? list(schema.oneOf) : list(schema.anyOf)
  return (titled.length > 0 ? titled : list(schema.enum).map(v => ({ const: v }))).slice(0, MAX_FIELD_OPTIONS).flatMap(item => {
    const o = rec(item)
    const value = str(o.const)
    if (value === undefined || value === '' || value.length > MAX_VALUE) return []
    const description = plain(str(o.description) ?? '')
    return [{ value, label: clip(plain(str(o.title) ?? value), 200), ...(description === '' ? {} : { description: clip(description, 500) }) }]
  })
}

// A form elicitation as a question card. Undefined for anything else (a URL one is not offered).
export function questionOf(params: unknown): Asked | undefined {
  const p = rec(params)
  if (p.mode !== 'form') return undefined
  const schema = rec(p.requestedSchema)
  const properties = new Map(Object.entries(rec(schema.properties)).filter(([k]) => k !== '__proto__').slice(0, MAX_FIELDS * 2))
  const required = new Set(list(schema.required).flatMap(x => str(x) ?? []))
  // `<key>_custom` is the free text companion of the choice <key> (claude-agent-acp): an "Other" box of that field, not a question.
  const companion = (key: string): boolean => {
    const base = key.endsWith('_custom') ? rec(properties.get(key.slice(0, -'_custom'.length))) : {}
    return optionsOf(rec(base.items ?? base)).length > 0 && rec(properties.get(key)).type === 'string'
  }
  const fields: QuestionField[] = []
  const numbers: string[] = []
  for (const [key, raw] of properties) {
    if (fields.length === MAX_FIELDS) break
    if (companion(key)) continue
    const f = rec(raw)
    const type = str(f.type)
    const numeric = type === 'number' || type === 'integer'
    const options = type === 'array' ? optionsOf(rec(f.items)) : type === 'string' ? optionsOf(f) : []
    const kind: QuestionField['type'] | undefined =
      type === 'boolean' ? 'yesno' : type === 'array' ? (options.length > 0 ? 'choices' : undefined) : type === 'string' ? (options.length > 0 ? 'choice' : 'text') : numeric ? 'text' : undefined
    if (kind === undefined) continue
    if (numeric) numbers.push(key)
    const title = str(f.title)
    const description = str(f.description)
    fields.push({
      key,
      title: clip(plain(title ?? description ?? key), 200),
      ...(title === undefined || description === undefined ? {} : { description: clip(plain(description), 500) }),
      type: kind,
      options,
      required: required.has(key),
      other: (kind === 'choice' || kind === 'choices') && companion(`${key}_custom`),
    })
  }
  return { message: clip(str(p.message) ?? 'The agent asks a question.', 2000), fields, numbers }
}

// The answers as the form wants them back: one's own words under a choice go into its `_custom` field, a number goes as a number.
export function contentOf(asked: Asked, answers: Answers): Record<string, string | number | boolean | string[]> {
  const given = new Map(Object.entries(answers))
  const out: [string, string | number | boolean | string[]][] = []
  for (const f of asked.fields) {
    const v = given.get(f.key)
    if (v === undefined) continue
    const all = Array.isArray(v) ? v : [String(v)]
    if (f.type === 'yesno') out.push([f.key, v === true])
    else if (f.type === 'text') {
      const text = all.join(', ')
      if (!asked.numbers.includes(f.key)) out.push([f.key, text])
      else if (Number.isFinite(Number(text))) out.push([f.key, Number(text)])
    } else {
      const known = new Set(f.options.map(o => o.value))
      const picked = all.filter(x => known.has(x))
      const typed = all.filter(x => x !== '' && !known.has(x))
      if (f.type === 'choices' && picked.length > 0) out.push([f.key, picked])
      if (f.type === 'choice' && picked[0] !== undefined) out.push([f.key, picked[0]])
      if (f.other && typed.length > 0) out.push([`${f.key}_custom`, typed.join(', ')])
    }
  }
  return Object.fromEntries(out)
}

// ---- The tool servers of one chat, as `session/new` and `session/load` take them: HTTP ones, for an agent that takes those.

export function mcpOf(init: unknown, servers: readonly McpServerSpec[] | undefined): { type: 'http'; name: string; url: string; headers: { name: string; value: string }[] }[] {
  if (rec(rec(rec(init).agentCapabilities).mcpCapabilities).http !== true) return []
  return (servers ?? []).map(s => ({ type: 'http', name: s.name, url: s.url, headers: Object.entries(s.headers).map(([name, value]) => ({ name, value })) }))
}

export type Block = { type: 'text'; text: string } | { type: 'image'; data: string; mimeType: string }

const IMAGE_TYPES = new Set(['image/png', 'image/jpeg', 'image/gif', 'image/webp'])
const MAX_IMAGES = 8
// About 10 MB of picture: the pane scales pictures down first, so this is only a stop for a mistake.
const MAX_IMAGE_CHARS = 14_000_000
const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/

// The content blocks of a prompt: the pictures first (a model reads them best that way), then the text. Pictures go only to an
// agent that said it takes them, and only in a type and size that make sense.
export function promptOf(text: string, images: readonly Attachment[], takesImages: boolean): { blocks: Block[] } | { problem: string } {
  if (images.length > 0 && !takesImages) return { problem: 'This chat agent does not take images.' }
  if (images.length > MAX_IMAGES) return { problem: `At most ${MAX_IMAGES} images can go with one message.` }
  const blocks: Block[] = []
  for (const image of images) {
    if (!IMAGE_TYPES.has(image.mediaType)) return { problem: `${clip(plain(image.mediaType), 40)} is not a picture type that can be sent (png, jpeg, gif or webp).` }
    const data = image.base64
    if (data.length === 0 || data.length > MAX_IMAGE_CHARS || data.length % 4 !== 0 || !BASE64.test(data.slice(0, 1024))) {
      return { problem: 'An image is empty, too large, or not plain base64.' }
    }
    blocks.push({ type: 'image', data, mimeType: image.mediaType })
  }
  if (text.trim() !== '') blocks.push({ type: 'text', text })
  return blocks.length === 0 ? { problem: 'There is nothing to send.' } : { blocks }
}

// ---- Sessions an agent lists

export function rowsOf(agent: string, response: unknown, live: ReadonlySet<string>): SessionRow[] {
  const rows: SessionRow[] = []
  for (const item of list(rec(response).sessions).slice(0, MAX_ROWS)) {
    const s = rec(item)
    const id = str(s.sessionId)
    if (id === undefined || id === '') continue
    const at = Date.parse(str(s.updatedAt) ?? '')
    rows.push({
      id,
      agent,
      title: clip(plain(str(s.title) ?? ''), 200),
      cwd: str(s.cwd) ?? '',
      lastActivity: Number.isNaN(at) ? 0 : at,
      fromApp: false,
      archived: s.archived === true,
      live: live.has(id),
      recentInApp: false,
      own: false,
    })
  }
  return rows
}

// ---- Paths: which files an agent may touch

const slash = (p: string): string => p.replace(/\\/g, '/')

// A path with its . and .. resolved, written with slashes. Going up from the root stays at the root.
export function normalize(p: string): string {
  const parts = slash(p).split('/')
  const out: string[] = []
  for (const part of parts.slice(1)) {
    if (part === '' || part === '.') continue
    if (part === '..') out.pop()
    else out.push(part)
  }
  return [parts[0] ?? '', ...out].join('/')
}

// The target as a clean path when it is the root or lies under it, else undefined. Only a full path counts. On Windows the case of
// a name does not matter.
export function insideRoot(root: string, target: string, win: boolean): string | undefined {
  if (!/^(?:[A-Za-z]:[\\/]|[\\/])/.test(target)) return undefined
  const fold = (p: string): string => (win ? p.toLowerCase() : p)
  const r = fold(normalize(root)).replace(/\/+$/, '')
  const t = normalize(target)
  const f = fold(t)
  return f === r || f.startsWith(`${r}/`) ? t : undefined
}

// Whether a part (already folded) can be a short 8.3 name of a folder whose long name starts with `head` (lower case, no leading dot).
const shortOf = (part: string, head: string): boolean => {
  const m = /^\.?([^~]{1,9})~\d+$/.exec(part)
  const stem = m?.[1] ?? ''
  return stem.startsWith(head) && stem.length - head.length <= 4
}

// A path as Windows reads it, part by part: without case, without the dots and spaces it drops from the end of a name, and without the
// stream after a colon (_lean::$INDEX_ALLOCATION is the folder _lean).
const folded = (p: string): string[] =>
  slash(p)
    .split('/')
    .map(part => part.replace(/:.*$/s, '').replace(/[. ]+$/, '').toLowerCase())
    .filter(part => part !== '')

// A write the agent asks for that must be refused although it is under the chat's folder: anything in a `.obsidian` folder, or under one
// of the folders given (the vault's config folder, where Obsidian keeps every plugin's code and settings). The caller checks the path
// as written and its real path (links followed). Parts are compared without case and without trailing dots and spaces, on every system
// (refusing too much is the safe side). On Windows a part that can be the short 8.3 name of a barred folder (OBSIDI~1 for .obsidian:
// its first letters, up to four more, a ~ and a number) is refused; other names with a ~ and a digit are ordinary names.
export function writeBlocked(target: string, noWrite: readonly string[], win: boolean): boolean {
  const parts = folded(target)
  if (parts.includes('.obsidian')) return true
  if (win) {
    const barred = ['.obsidian', ...noWrite.map(d => folded(d).at(-1) ?? '')].map(n => n.replace(/^[. ]+/, '').slice(0, 5)).filter(n => n !== '')
    if (parts.some(p => barred.some(b => shortOf(p, b)))) return true
  }
  return noWrite.some(dir => {
    const d = folded(dir)
    return d.length > 0 && d.length <= parts.length && d.every((x, i) => x === parts.at(i))
  })
}

// ---- Starting a program. Never through a shell. On Windows the system cannot start a .cmd file without one, and an npm program is
// one (claude-agent-acp is a .cmd that runs node on a script), so the program the .cmd starts is found by reading it, and started
// directly. A .cmd that is not one of the plain forms below is refused, with the way out.

export interface LaunchHost {
  platform: string
  env: Record<string, string | undefined>
  isFile: (path: string) => boolean
  // The start of a small text file, or undefined when it cannot be read.
  head: (path: string) => Promise<string | undefined>
}
export type Launched = { file: string; args: string[] } | { problem: string }
export type Shim = { script: string } | { exe: string }

const KNOWN = ['.exe', '.com', '.cmd', '.bat']
const SCRIPTS = ['.js', '.mjs', '.cjs']
const dirOf = (p: string): string => p.slice(0, Math.max(0, p.lastIndexOf('/')))
const extOf = (p: string): string => /\.[A-Za-z0-9]{1,4}$/.exec(p.slice(p.lastIndexOf('/') + 1))?.[0]?.toLowerCase() ?? ''
const envOf = (env: Record<string, string | undefined>, name: string): string | undefined => Object.entries(env).find(([k]) => k.toUpperCase() === name)?.[1]
const dirsOf = (env: Record<string, string | undefined>): string[] =>
  (envOf(env, 'PATH') ?? '')
    .split(';')
    .map(d => slash(d.trim().replace(/^"|"$/g, '')).replace(/\/+$/, ''))
    // A relative entry (such as .), or one that starts with a single slash (relative to a drive), would be looked up in one folder and
    // started in another, the chat's own: only X:/... and //server/share/... are used.
    .filter(d => /^(?:[A-Za-z]:(?:\/|$)|\/\/[^/])/.test(d))

// Only these names are started, in the order the system would try them. A file with no extension (the sh script npm leaves beside
// its .cmd) is never one of them.
function runnable(env: Record<string, string | undefined>): string[] {
  const given = (envOf(env, 'PATHEXT') ?? '').toLowerCase().split(';').filter(e => KNOWN.includes(e))
  return given.length > 0 ? given : ['.exe', '.cmd', '.bat']
}

function which(name: string, dirs: readonly string[], exts: readonly string[], isFile: (path: string) => boolean): string | undefined {
  const names = KNOWN.includes(extOf(name)) ? [name] : exts.map(e => `${name}${e}`)
  for (const dir of dirs) {
    for (const n of names) {
      const file = `${dir}/${n}`
      if (isFile(file)) return file
    }
  }
  return undefined
}

// The plain forms of a .cmd that only starts another program: node on a script (npm's current and older spelling), a program in the
// .cmd's own folder tree, and a program at a full path. Each captures a path made of nothing but name characters: a % or a quote in
// it would be a variable or a second argument, so such a line is not read.
const SHIM_NODE = /"%_prog%"\s+"%dp0%[\\/]([^"%\r\n]+)"\s+%\*\s*$/im
const SHIM_NODE_OLD = /(?:"%~dp0[\\/]node\.exe"|\bnode)\s+"%~dp0[\\/]([^"%\r\n]+)"\s+%\*\s*$/im
const SHIM_EXE_HERE = /^"%dp0%[\\/]([^"%\r\n]+\.exe)"\s+%\*\s*$/im
const SHIM_EXE_FULL = /^"([A-Za-z]:[\\/][^"%\r\n]+\.exe)"\s+%\*\s*$/im

// What an npm .cmd starts: a script for node, or a program. dir is the folder of the .cmd. Undefined when it is neither.
export function parseShim(text: string, dir: string): Shim | undefined {
  const head = text.slice(0, 65536)
  const full = SHIM_EXE_FULL.exec(head)?.[1]
  if (full !== undefined) return { exe: normalize(full) }
  const here = SHIM_EXE_HERE.exec(head)?.[1]
  if (here !== undefined) return { exe: normalize(`${slash(dir)}/${slash(here)}`) }
  const script = SHIM_NODE.exec(head)?.[1] ?? SHIM_NODE_OLD.exec(head)?.[1]
  return script === undefined ? undefined : { script: normalize(`${slash(dir)}/${slash(script)}`) }
}

// The program and arguments that start `command`, or what is wrong with it, in words for the owner.
export async function launchFor(command: string, args: readonly string[], host: LaunchHost): Promise<Launched> {
  const name = command.trim()
  if (name === '' || /["\0\r\n]/.test(name)) return { problem: 'The chat agent has no usable command.' }
  if (args.some(a => typeof a !== 'string' || a.includes('\0'))) return { problem: 'An argument of the chat agent cannot be passed.' }
  const given = slash(name)
  const hasDir = given.includes('/')
  if (hasDir && !/^(?:[A-Za-z]:\/|\/)/.test(given)) return { problem: `${clip(name, 80)} is a relative path. Use a command name or a full path.` }
  // Where the system starts a program by its name, it is left to do so: still no shell.
  if (host.platform !== 'win32') return { file: name, args: [...args] }
  const dirs = hasDir ? [dirOf(given)] : dirsOf(host.env)
  const target = which(hasDir ? given.slice(given.lastIndexOf('/') + 1) : given, dirs, runnable(host.env), host.isFile)
  if (target === undefined) return { problem: `${clip(name, 80)} was not found. Install it, or give the full path to its .exe in the chat agent's settings.` }
  const ext = extOf(target)
  if (ext === '.exe' || ext === '.com') return { file: target, args: [...args] }
  const shim = parseShim((await host.head(target)) ?? '', dirOf(target))
  if (shim === undefined) return { problem: `${clip(target, 120)} is a batch file that cannot be started safely. Give the full path to the program's .exe instead.` }
  if ('exe' in shim) {
    return host.isFile(shim.exe) ? { file: shim.exe, args: [...args] } : { problem: `${clip(target, 120)} starts ${clip(shim.exe, 120)}, which was not found.` }
  }
  if (!SCRIPTS.includes(extOf(shim.script)) || !host.isFile(shim.script)) return { problem: `${clip(target, 120)} starts ${clip(shim.script, 120)}, which was not found.` }
  // As the .cmd itself does: the node.exe beside it, else the one on the PATH.
  const beside = `${dirOf(target)}/node.exe`
  const node = host.isFile(beside) ? beside : which('node', dirsOf(host.env), ['.exe'], host.isFile)
  if (node === undefined) return { problem: 'Node.js was not found. Install it, or give the full path to the chat agent\'s own .exe.' }
  return { file: node, args: [shim.script, ...args] }
}
