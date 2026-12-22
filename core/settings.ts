// lean-gate core: the settings views outside Claude Code (D51). The pure parts: the field table, validation, the next JSON
// and the web page's request guards. Files, terminal and sockets live in settings-cli.mjs.
/* eslint-disable security/detect-object-injection -- keys come from the field table or the DYNAMIC pattern, never raw input */

import { GRILL_WHEN, PONYTAIL_LEVELS, workStyle } from './leanfile.js'
import { MODE_NAME, modeNames } from './modes.js'
import { REVIEW_MODES } from './release.js'
import { DEFAULT_LEVELS, LEVELS, RULES } from './rules.js'
import { TABS, TOP_ROW, visibleItems, type TabItem } from './tabs.js'

type Json = Record<string, unknown>
export type Value = string | number | boolean

type Shape =
  | { kind: 'enum'; values: readonly string[] }
  | { kind: 'bool' }
  | { kind: 'int'; min: number; max: number }
  | { kind: 'text'; what: string; ok: (text: string, json?: Json) => boolean; empty: 'unset' | 'keep' }
export type Field = Shape & { item: string; key: string; label: string; def: Value }

const isObject = (value: unknown): value is Json => typeof value === 'object' && value !== null && !Array.isArray(value)
const obj = (value: unknown): Json => (isObject(value) ? value : {})
const has = (object: Json, key: string): boolean => Object.prototype.hasOwnProperty.call(object, key)
const field = (item: string, key: string, label: string, def: Value, shape: Shape): Field => ({ item, key, label, def, ...shape })
const flag = (item: string, key: string, label: string, def: boolean): Field => field(item, key, label, def, { kind: 'bool' })
const whole = (min: number, max: number): Shape => ({ kind: 'int', min, max })
const oneOf = (values: readonly string[]): Shape => ({ kind: 'enum', values })

const GO_MODEL = /^opencode-go\/[\w.-]{1,60}$/

// Only keys with a simple type are here; the rest of the manual's keys have a CLI command or are hand-edited.
export const FIELDS: Field[] = [
  field('mode', 'mode', 'Master level', 'block', oneOf(LEVELS)),
  field('mode-presets', 'default_mode', 'Default mode', '', {
    kind: 'text', what: 'a mode name, or empty for none', empty: 'unset',
    ok: (text, json) => MODE_NAME.test(text) && (json === undefined || modeNames(json.modes).includes(text)),
  }),
  field('opencode-go', 'opencode_go', 'OpenCode Go model', '', {
    kind: 'text', what: 'opencode-go/<model>, or empty for off', empty: 'keep', ok: text => GO_MODEL.test(text),
  }),
  field('agents', 'max_agents', 'Most Agent calls in one turn (0 = no limit)', 0, whole(0, 100)),
  field('delegate-after', 'delegate_after_lead_calls', 'Reads in a row before delegating', 8, whole(1, 1000)),
  field('context-limit', 'context_limit', 'Context limit in tokens', 300000, whole(1000, 10_000_000)),
  flag('helpers', 'helpers.startup_notes', 'Startup notes', true),
  flag('helpers', 'helpers.context_nudge', 'Context nudge', true),
  flag('helpers', 'helpers.guard_hints', 'Guard hints', true),
  flag('helpers', 'helpers.session_drafts', 'Session drafts', true),
  field('ponytail', 'ponytail.level', 'Ponytail: how short to build', 'full', oneOf(PONYTAIL_LEVELS)),
  field('grill', 'grill.when', 'Grilling: when to ask first', 'fuzzy', oneOf(GRILL_WHEN)),
  flag('grill', 'grill.docs', 'Grilling: answers into the plan and glossary', true),
  field('settings', 'scope', 'Folders the session rules judge', 'projects', oneOf(['projects', 'everywhere'])),
  flag('settings', 'quiet', 'Warnings without a pop-up', false),
  flag('memory', 'auto_memory', 'Claude records project memory by itself', false),
  flag('lessons', 'auto_lessons', 'Claude records lessons by itself', false),
  field('review-scope', 'review_mode', 'Who reviews a release', REVIEW_MODES[0], oneOf(REVIEW_MODES)),
]

// Items with no simple key, and the command (or place) that manages each; an item with a field may add one too.
export const LINES: Record<string, string> = {
  context: 'the meter counts against context_limit (Work tab)',
  advanced: 'the --advanced flag here, the switch on the web page',
  'state-age': 'lean-gate setup status',
  tests: 'lean-gate checks fast',
  'setup-needed': 'lean-gate setup status',
  'next-action': 'lean-gate setup status',
  migration: 'lean-gate migrate',
  'mode-presets': 'lean-gate mode list (use, edit, reset)',
  delegation: 'lean-gate mode scope',
  models: 'lean-gate scan status (lean-gate scan asks the installed tools)',
  routing: 'lean-gate mode edit <name> <role>=<model:effort>',
  settings: 'lean-gate sync status',
  registry: 'lean-gate setup status',
  memory: 'lean-gate memory list',
  lessons: 'lean-gate lessons',
  board: 'lean-gate board',
  tracker: 'lean-gate setup --tracker <preset>',
  'review-scope': 'lean-gate review-scope',
  'memory-import': 'lean-gate memory inbox',
  'rule-levels': 'lean-gate rules show; add one with lean-gate settings set rules.<id> <off|warn|block>',
  'rule-layers': 'lean-gate rules build',
  stats: 'lean-gate stats 7',
  violations: 'lean-gate stats 7',
  'custom-rules': 'lean-gate rules show',
  packs: 'lean-gate pack',
  wordpress: 'lean-gate audit perf',
}

const DYNAMIC = /^(rules|reminders)\.([a-z][a-z0-9-]{1,40})$/

function customIds(json?: Json): string[] {
  const rows: unknown[] = Array.isArray(json?.custom_rules) ? json.custom_rules : []
  return rows.flatMap(row => (isObject(row) && typeof row.id === 'string' ? [row.id] : []))
}

// A table field, or a per-rule one (`rules.<id>`, `reminders.<id>`) for a rule the gate knows.
export function fieldFor(key: string, json?: Json): Field | undefined {
  const fixed = FIELDS.find(f => f.key === key)
  if (fixed !== undefined) return fixed
  const match = DYNAMIC.exec(key)
  const group = match?.[1]
  const id = match?.[2]
  if (group === undefined || id === undefined) return undefined
  if (!(RULES as readonly string[]).includes(id) && !customIds(json).includes(id)) return undefined
  return group === 'rules'
    ? field('rule-levels', key, `Level of ${id}`, DEFAULT_LEVELS[id] ?? 'warn', oneOf(LEVELS))
    : field('rule-levels', key, `Reminder of ${id}`, 'once', oneOf(['once', 'every']))
}

export type Checked = { ok: true; value: Value | undefined } | { ok: false; error: string }
const good = (value: Value | undefined): Checked => ({ ok: true, value })
const bad = (error: string): Checked => ({ ok: false, error })

function check(f: Field, raw: unknown, json?: Json): Checked {
  if (f.kind === 'bool') {
    if (typeof raw === 'boolean') return good(raw)
    return raw === 'true' || raw === 'false' ? good(raw === 'true') : bad('expected true or false')
  }
  if (f.kind === 'int') {
    const n = typeof raw === 'number' ? raw : typeof raw === 'string' && /^\d{1,9}$/.test(raw) ? Number(raw) : NaN
    return Number.isInteger(n) && n >= f.min && n <= f.max ? good(n) : bad(`expected a whole number from ${f.min} to ${f.max}`)
  }
  if (typeof raw !== 'string') return bad('expected text')
  if (f.kind === 'enum') return f.values.includes(raw) ? good(raw) : bad(`expected one of ${f.values.join(', ')}`)
  if (raw === '') return good(f.empty === 'unset' ? undefined : '')
  return f.ok(raw, json) ? good(raw) : bad(`expected ${f.what}`)
}

// The parsed value of `raw` (a string from the CLI or a typed JSON value), or why not. `json` lets default_mode and the
// per-rule keys check against the file's own modes and custom rules.
export function validate(key: string, raw: unknown, json?: Json): Checked {
  const f = fieldFor(key, json)
  return f === undefined ? bad(`unknown key ${key} (lean-gate settings lists them)`) : check(f, raw, json)
}

// The next JSON with `key` set (undefined removes it); every other key stays. Call validate first.
export function apply(json: Json, key: string, value: Value | undefined): Json {
  const put = (target: Json, name: string): Json => {
    const next = { ...target }
    if (value === undefined) delete next[name]
    else next[name] = value
    return next
  }
  const dot = key.indexOf('.')
  if (dot === -1) return put(json, key)
  const group = key.slice(0, dot)
  return { ...json, [group]: put(obj(json[group]), key.slice(dot + 1)) }
}

export type Row = {
  key: string
  label: string
  kind: Field['kind']
  allowed: string
  choices: string[]
  min?: number
  max?: number
  value: string
  source: 'file' | 'default' | 'invalid'
  bad: string
}

const allowedOf = (f: Field): string =>
  f.kind === 'enum' ? f.values.join('|') : f.kind === 'bool' ? 'true|false' : f.kind === 'int' ? `${f.min}..${f.max}` : f.what

function rawOf(json: Json, key: string): unknown {
  // 5.0 E15: an old helpers.ponytail false reads as the level off until the level is set (migration rewrites it).
  if (key === 'ponytail.level' && obj(json.ponytail).level === undefined && obj(json.helpers).ponytail === false) return 'off'
  const dot = key.indexOf('.')
  if (dot === -1) return has(json, key) ? json[key] : undefined
  const inner = obj(json[key.slice(0, dot)])
  return has(inner, key.slice(dot + 1)) ? inner[key.slice(dot + 1)] : undefined
}

function row(f: Field, json: Json): Row {
  const raw = rawOf(json, f.key)
  const checked = raw === undefined ? undefined : check(f, raw, json)
  const source = checked === undefined ? 'default' : checked.ok ? 'file' : 'invalid'
  const value = checked?.ok ? checked.value ?? '' : f.def
  return {
    key: f.key,
    label: f.label,
    kind: f.kind,
    allowed: allowedOf(f),
    choices: f.kind === 'enum' ? [...f.values] : f.kind === 'bool' ? ['true', 'false'] : [],
    ...(f.kind === 'int' ? { min: f.min, max: f.max } : {}),
    value: String(value),
    source,
    bad: source === 'invalid' ? JSON.stringify(raw) : '',
  }
}

// The effective row of a key (the file's value, else the default), or undefined for an unknown key.
export function lookup(json: Json, key: string): Row | undefined {
  const f = fieldFor(key, json)
  return f === undefined ? undefined : row(f, json)
}

// ---- Ponytail (5.0 E15): the level of a session. scripts/ponytail.mjs writes it per session; the gate reads the same.

// The level a session starts with: ponytail.level (workStyle), unless the project's .lean-gate.json turns ponytail off (or on).
export function ponytailLevel(owner: Json, project: Json = {}): string {
  const level: string = workStyle(owner).ponytail
  if (project.ponytail === false) return 'off'
  return project.ponytail === true && level === 'off' ? 'full' : level
}

// The session's state file: `full` (from the setting at its start) or `pick:lite` (picked there).
export function ponytailState(text: string | undefined): { level: string; picked: boolean } | undefined {
  const m = /^(pick:)?(off|lite|full|ultra)\s*$/.exec(text ?? '')
  return m === null ? undefined : { level: String(m[2]), picked: m[1] !== undefined }
}

// The level a prompt picks: `/ponytail <level>` (or `/lean-gate:ponytail`), a bare one (on again when off), "stop ponytail"
// or "normal mode" as the whole prompt; undefined when it picks nothing.
export function ponytailPick(prompt: string, now: string, start: string): string | undefined {
  const said = prompt.trim().toLowerCase().replace(/[.!?\s]+$/, '')
  if (said === 'stop ponytail' || said === 'normal mode') return 'off'
  const m = /^\/(?:lean-gate:)?ponytail(?:\s+(\S+))?(?:\s|$)/.exec(said)
  if (m === null) return undefined
  if (m[1] === undefined) return now !== 'off' ? undefined : start !== 'off' ? start : 'full'
  return (PONYTAIL_LEVELS as readonly string[]).includes(m[1]) ? m[1] : undefined
}

// The separate ponytail plugin switched on in Claude's settings.json: lean-gate's own ponytail then stays quiet.
export const ponytailPlugin = (settingsJson: string | undefined): boolean => /"ponytail@[a-z-]*"\s*:\s*true/.test(settingsJson ?? '')

export type ViewItem = { id: string; label: string; advanced: boolean; rows: Row[]; line: string }
export type ViewTab = { id: string; title: string; items: ViewItem[] }
export type View = { top: ViewItem[]; tabs: ViewTab[] }

// Per-rule keys already in the file, so the Rules tab lists what is set.
function ruleRows(json: Json): Row[] {
  const keys = (['rules', 'reminders'] as const).flatMap(group => Object.keys(obj(json[group])).map(id => `${group}.${id}`))
  return keys.flatMap(key => {
    const f = fieldFor(key, json)
    return f === undefined ? [] : [row(f, json)]
  })
}

// Every view draws from TABS and TOP_ROW. `advanced` false drops the advanced items, as the Simple view does.
export function view(json: Json, advanced: boolean): View {
  const shape = (item: TabItem): ViewItem => ({
    id: item.id,
    label: item.label,
    advanced: item.advanced,
    rows: [...FIELDS.filter(f => f.item === item.id).map(f => row(f, json)), ...(item.id === 'rule-levels' ? ruleRows(json) : [])],
    line: LINES[item.id] ?? '',
  })
  return { top: TOP_ROW.map(shape), tabs: TABS.map(t => ({ id: t.id, title: t.title, items: visibleItems(t.id, advanced).map(shape) })) }
}

// ---- The web page's request guards. The CLI passes the real constant-time compare as `equal`.

export const MAX_BODY = 16 * 1024
export type Req = { method: string; path: string; host?: unknown; origin?: unknown; contentType?: unknown; headerToken?: unknown; queryToken?: unknown }
export type Ctx = { port: number; token: string; equal: (a: string, b: string) => boolean }
export type Verdict = { ok: true } | { ok: false; status: number; why: string }

export const tokenOk = (expected: string, given: unknown, equal: Ctx['equal']): boolean =>
  expected !== '' && typeof given === 'string' && given.length === expected.length && equal(expected, given)

// A Host other than the two loopback names with the server's port is a DNS-rebinding attempt.
export function hostOk(host: unknown, port: number): boolean {
  if (typeof host !== 'string') return false
  const lower = host.toLowerCase()
  return lower === `127.0.0.1:${port}` || lower === `localhost:${port}`
}

// A request with no Origin (curl, a same-origin GET) passes; one with an Origin must come from the page's own origin.
export const originOk = (origin: unknown, host: string): boolean => origin === undefined || origin === `http://${host.toLowerCase()}`

export const isJson = (contentType: unknown): boolean =>
  typeof contentType === 'string' && contentType.split(';')[0]?.trim().toLowerCase() === 'application/json'

const no = (status: number, why: string): Verdict => ({ ok: false, status, why })

export function guard(req: Req, ctx: Ctx): Verdict {
  if (!hostOk(req.host, ctx.port)) return no(403, 'forbidden')
  const api = req.path.startsWith('/api/')
  const post = req.method === 'POST' && api
  if (req.method !== 'GET' && !post) return no(405, 'method not allowed')
  if (!tokenOk(ctx.token, api ? req.headerToken : req.queryToken, ctx.equal)) return no(403, 'forbidden')
  if (post && !isJson(req.contentType)) return no(415, 'send application/json')
  if (post && !originOk(req.origin, String(req.host))) return no(403, 'forbidden')
  return { ok: true }
}

export type Change = { ok: true; key: string; value: Value } | { ok: false; error: string }

// The page's POST body: {"key": <text>, "value": <text, number or boolean>}.
export function parseChange(text: string): Change {
  let data: unknown
  try {
    data = JSON.parse(text)
  } catch {
    return { ok: false, error: 'the body is not JSON' }
  }
  if (!isObject(data) || typeof data.key !== 'string') return { ok: false, error: 'expected {"key": ..., "value": ...}' }
  const value = data.value
  if (typeof value !== 'string' && typeof value !== 'number' && typeof value !== 'boolean') return { ok: false, error: 'value must be text, a number or a boolean' }
  return { ok: true, key: data.key, value }
}
