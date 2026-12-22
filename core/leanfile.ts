// 5.0 F2 (E6, E7): the `_lean/*.md` files ARE the settings: Markdown whose frontmatter holds them, the body being the owner's own
// text. Pure (no node, no obsidian): the gate, the command line and the Obsidian plugin all import it. Reading keeps the good
// values and names each bad line; writing changes only the lines of the keys it is given, every other byte stays.
// It imports only modules that import nothing at run time, so that no import cycle can reach vault.ts.
/* eslint-disable security/detect-object-injection -- security-ok: keys and line numbers of the owner's own file; maps are built with Object.fromEntries */
/* eslint-disable security/detect-unsafe-regex -- security-ok: each runs on one line of the owner's own file or on a value whose length is checked first */

import { buildMode, MODE_NAME, PRESETS, ROLES, ROUTE } from './modes.js'
import { REVIEW_MODES } from './release.js'

export interface Problem {
  file: string
  line: number // counts from 1 in the whole file
  key: string // '' when the problem belongs to no one key
  message: string
}

export const LEAN_FILES: Record<string, { keys: string[]; title: string; about: string }> = {
  'careful.md': {
    keys: ['modes', 'default_mode', 'folder_modes'],
    title: 'How careful',
    about: 'The How careful presets (modes) and which one applies where: default_mode for every folder, folder_modes per folder or git remote.',
  },
  'who-does-what.md': {
    keys: ['routing', 'agent_caps', 'max_agents', 'delegate_after_lead_calls', 'opencode_go'],
    title: 'Who does what',
    about: 'Per kind of work (routing.read, routing.code, routing.review and the rest), the model and effort that does it, and how many helpers may run at once.',
  },
  'guardrails.md': {
    keys: ['mode', 'rules', 'reminders', 'custom_rules', 'scope', 'quiet'],
    title: 'Guardrails',
    about: 'Every rule and its level: off, warn (Remind me) or block (Stop me). mode is the level for the whole gate.',
  },
  'general.md': {
    keys: ['helpers', 'ponytail', 'grill', 'auto_memory', 'auto_lessons', 'context_limit', 'phpcs_standard', 'state_file', 'demo_pattern', 'review_mode', 'workflow', 'folder_workflows', 'person', 'trackers'],
    title: 'General',
    about: 'Everything else lean-gate reads: its helpers, how short it builds (ponytail), when it grills, memory, the context limit, the workflow text and your trackers.',
  },
  'browser.md': {
    keys: ['sites'],
    title: 'Browser',
    about: 'The sites Claude may open in the Obsidian browser without asking first, one host name each.',
  },
}

// The maps written as one dotted line per entry (`rules.tests-before-done: warn`), so Obsidian's Properties view edits them.
export const DOTTED: ReadonlySet<string> = new Set(['rules', 'reminders', 'routing', 'agent_caps', 'helpers', 'ponytail', 'grill'])
// 5.0 E15: the levels of ponytail and the times of grilling, in the order Settings shows them.
export const PONYTAIL_LEVELS = ['off', 'lite', 'full', 'ultra'] as const
export const GRILL_WHEN = ['off', 'asked', 'fuzzy', 'plans'] as const
// Keys that name programs or switch on unattended runs: they stay in ~/.claude/lean-gate.json only.
export const GLOBAL_ONLY: readonly string[] = ['release_commands', 'opencode_cli', 'opencode_auto', 'opencode_unconfined']

const topOf = (key: string): string => (key.includes('.') ? key.slice(0, key.indexOf('.')) : key)
export const homeOf = (key: string): string | undefined => Object.entries(LEAN_FILES).find(([, f]) => f.keys.includes(topOf(key)))?.[0]

export const emptyLeanFile = (name: string): string => `---\n---\n# ${LEAN_FILES[name]?.title ?? name}\n\n${LEAN_FILES[name]?.about ?? ''}\n`

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const has = (o: object, k: string): boolean => Object.prototype.hasOwnProperty.call(o, k)
const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b)

// ---- Frontmatter: the YAML that lean-gate writes and Obsidian's Properties view writes back (block lists, block maps, folded lines).
// shortcut: no anchors, tags or multi-document YAML; a value in such a form reads as text, and the schema check then names it.

const NUM = /^-?\d+(\.\d+)?$/
const SKIP = /^\s*(#.*)?$/
const FENCE = /^---[ \t]*$/
const KEY = /^([^\s#-].*?):(?:\s+(.*))?$/
const QUOTED_KEY = /^("(?:[^"\\]|\\.)*"|'(?:[^']|'')*')[ \t]*:(?:[ \t]+(.*))?$/
const QUOTED = /^("(?:[^"\\]|\\.)*"|'(?:[^']|'')*')/
const indentOf = (line: string): number => line.length - line.trimStart().length
const isDash = (line: string): boolean => /^\s*-(\s|$)/.test(line)

type Line = { text: string; at: number } // at: the line's index in the file
type Item = { value: unknown; from: number; to: number }
type Value = { value: unknown; items?: Item[]; broken?: string }
type Entry = Value & { key: string; line: number; end: number }
type Front = { lines: string[]; close: number; entries: Entry[]; strays: Line[]; broken?: string }

function scalar(raw: string): unknown {
  const v = raw.trim()
  if (v === '') return ''
  if (/^[[{"]/.test(v)) {
    try {
      return JSON.parse(v)
    } catch {
      return v
    }
  }
  if (v.startsWith("'") && v.endsWith("'") && v.length >= 2) return v.slice(1, -1).replace(/''/g, "'")
  if (v === 'true' || v === 'false') return v === 'true'
  if (v === 'null' || v === '~') return null
  if (NUM.test(v)) return Number(v)
  return v
}

function keyLine(line: string): { key: string; raw: string } | undefined {
  const m = QUOTED_KEY.exec(line) ?? KEY.exec(line)
  if (m === null) return undefined
  const key = (m[1] ?? '').trim()
  return { key: /^["']/.test(key) ? String(scalar(key)) : key, raw: m[2] ?? '' }
}

// Where the closing bracket of a `[` or `{` value is, quotes respected (the length when it never closes).
function flowEnd(s: string): number {
  let depth = 0
  let quote = ''
  for (let i = 0; i < s.length; i++) {
    const c = s.charAt(i)
    if (quote !== '') {
      if (c === '\\' && quote === '"') i++
      else if (c === quote) quote = ''
    } else if (c === '"' || c === "'") quote = c
    else if (c === '[' || c === '{') depth++
    else if ((c === ']' || c === '}') && --depth === 0) return i + 1
  }
  return s.length
}

// Where a trailing comment starts: the first `#` after a space that is outside quotes and brackets (the length when there is none).
function commentAt(value: string): number {
  const quoted = QUOTED.exec(value.trimStart())
  const from = quoted !== null ? value.length - value.trimStart().length + quoted[0].length : /^\s*[[{]/.test(value) ? flowEnd(value) : 0
  const m = /(^|\s)#/.exec(value.slice(from))
  return m === null ? value.length : from + m.index
}

// One value as written. A settings file (comments true) drops a trailing comment and names an unclosed quote or bracket.
function read(raw: string, comments: boolean): { value: unknown; broken?: string } {
  if (!comments) return { value: scalar(raw) }
  const v = raw.slice(0, commentAt(raw)).trim()
  if (/^["']/.test(v) && QUOTED.exec(v)?.[0] !== v) return { value: v, broken: 'the quotation mark is not closed' }
  const value = scalar(v)
  if (typeof value !== 'string' || !/^[[{]/.test(v)) return { value }
  const flat = /^\[([^[\]{}"']*)\]$/.exec(v)
  if (flat !== null) return { value: (flat[1] ?? '').split(',').map(s => s.trim()).filter(s => s !== '').map(scalar) }
  return { value, broken: 'the brackets do not match, or a value inside them is not quoted' }
}

// The nested YAML under a key with nothing on its line: a list (`- item`) or a map.
function node(ls: Line[], start: number, comments: boolean, broken: string[]): Value & { next: number } {
  const indent = indentOf(ls[start]?.text ?? '')
  const deeper = (j: number): boolean => ls[j] !== undefined && indentOf(ls[j]?.text ?? '') > indent
  // A value on a line, with the deeper lines folded into it.
  const inline = (first: string, next: number): Value & { next: number } => {
    const parts = [first]
    let j = next
    while (deeper(j)) parts.push((ls[j++]?.text ?? '').trim())
    const got = read(parts.join(' '), comments)
    if (got.broken !== undefined) broken.push(got.broken)
    return { value: got.value, next: j }
  }
  const dashes = isDash(ls[start]?.text ?? '')
  const items: Item[] = []
  const pairs: [string, unknown][] = []
  let k = start
  for (let line = ls[k]; line !== undefined && indentOf(line.text) === indent && isDash(line.text) === dashes; line = ls[k]) {
    let got: Value & { next: number }
    if (dashes) {
      const rest = line.text.slice(indent + 1).trimStart()
      if (rest === '' || rest.startsWith('#')) got = deeper(k + 1) ? node(ls, k + 1, comments, broken) : { value: null, next: k + 1 }
      else if (keyLine(rest) !== undefined) {
        // A map that starts on the dash line: its keys sit where that text starts.
        ls[k] = { at: line.at, text: ' '.repeat(line.text.length - rest.length) + rest }
        got = node(ls, k, comments, broken)
      } else got = inline(rest, k + 1)
      items.push({ value: got.value, from: line.at, to: ls[got.next - 1]?.at ?? line.at })
    } else {
      const kv = keyLine(line.text.slice(indent))
      if (kv === undefined) {
        broken.push('a line inside it is not "key: value"')
        k++
        continue
      }
      const after = ls[k + 1]
      const nested = deeper(k + 1) || (after !== undefined && indentOf(after.text) === indent && isDash(after.text))
      const value = comments ? kv.raw.slice(0, commentAt(kv.raw)).trim() : kv.raw.trim()
      got = value !== '' ? inline(kv.raw, k + 1) : nested ? node(ls, k + 1, comments, broken) : { value: null, next: k + 1 }
      pairs.push([kv.key, got.value])
    }
    k = got.next
  }
  return dashes ? { value: items.map(i => i.value), items, next: k } : { value: Object.fromEntries(pairs), next: k }
}

// `|` keeps the line breaks, `>` folds them into spaces.
function blockText(below: Line[], folded: boolean, chomp: string): string {
  const first = below.find(l => l.text.trim() !== '')
  const pad = first === undefined ? 0 : indentOf(first.text)
  let s = below.map(l => l.text.slice(pad)).join('\n')
  if (folded) s = s.replace(/([^\n])\n(?=[^\n])/g, '$1 ')
  return chomp === '+' ? `${s}\n` : `${s.replace(/\n+$/, '')}${chomp === '-' ? '' : '\n'}`
}

// The value of a key line and of the lines below it that belong to it.
function valueOf(raw: string, below: Line[], comments: boolean): Value {
  const inline = comments ? raw.slice(0, commentAt(raw)).trim() : raw.trim()
  const content = below.filter(l => !SKIP.test(l.text))
  if (inline === '') {
    if (content.length === 0) return { value: null }
    const broken: string[] = []
    const got = node([...content], 0, comments, broken)
    if (got.next < content.length) broken.push('a line below it is not part of the value')
    return { value: got.value, items: got.items, broken: broken[0] }
  }
  const block = /^([|>])([+-]?)$/.exec(inline)
  if (block !== null) return { value: blockText(below, block[1] === '>', block[2] ?? '') }
  return read([raw, ...content.map(l => l.text.trim())].join(' '), comments)
}

function parse(text: string, comments: boolean): Front {
  const lines = text.split(/(?<=\n)/)
  const line = (i: number): string => (lines[i] ?? '').replace(/^\uFEFF/, '').replace(/\r?\n$/, '')
  const out: Front = { lines, close: -1, entries: [], strays: [] }
  if (!FENCE.test(line(0))) return out
  for (let i = 1; i < lines.length && out.close < 0; i++) if (FENCE.test(line(i))) out.close = i
  if (out.close < 0) return { ...out, broken: 'the settings start with --- on line 1 but the closing --- is missing' }
  for (let i = 1; i < out.close; i++) {
    const first = line(i)
    if (SKIP.test(first)) continue
    const kv = keyLine(first)
    if (kv === undefined) {
      out.strays.push({ text: first, at: i })
      continue
    }
    const empty = (comments ? kv.raw.slice(0, commentAt(kv.raw)) : kv.raw).trim() === ''
    let end = i
    for (let j = i + 1; j < out.close; j++) {
      const next = line(j)
      if (SKIP.test(next)) continue
      if (!/^\s/.test(next) && !(empty && isDash(next))) break
      end = j
    }
    const below = Array.from({ length: end - i }, (_, n) => ({ text: line(i + 1 + n), at: i + 1 + n }))
    out.entries.push({ key: kv.key, line: i, end, ...valueOf(kv.raw, below, comments) })
    i = end
  }
  return out
}

// The frontmatter of a Markdown file as an object ({} when there is none), and the body after it.
export function readFront(text: string): { front: Record<string, unknown>; body: string } {
  const p = parse(text, false)
  if (p.close < 0) return { front: {}, body: text.replace(/^\uFEFF/, '') }
  return { front: Object.fromEntries(p.entries.map(e => [e.key, e.value])), body: p.lines.slice(p.close + 1).join('') }
}

// A string goes bare only when YAML (Obsidian) and lean-gate both read it back as that same text.
const PLAIN = /^[A-Za-z0-9_./+-][A-Za-z0-9_./@+: -]*$/
const YAML_SCALAR = /^(true|false|null|~|[-+]?(\d+(\.\d*)?|\.\d+)([eE][-+]?\d+)?|0x[0-9a-f]+|0o[0-7]+|[-+]?\.(inf|nan))$/i
function show(v: unknown): string {
  if (typeof v === 'string') return PLAIN.test(v) && !/^-(\s|$)|[ :]$|: /.test(v) && !YAML_SCALAR.test(v) ? v : JSON.stringify(v)
  return typeof v === 'object' && v !== null ? JSON.stringify(v) : String(v)
}
const keyText = (k: string): string => (/^[A-Za-z0-9_][A-Za-z0-9_./:-]*$/.test(k) && !k.endsWith(':') ? k : JSON.stringify(k))

// Frontmatter text for an object, in its key order.
export const writeFront = (front: Record<string, unknown>): string => `---\n${Object.entries(front).map(([k, v]) => `${keyText(k)}: ${show(v)}`).join('\n')}\n---\n`

// ---- Writing in place.

// A settings line at the top with no --- before it: the opening line was lost, this is not a file of plain text.
function lostFence(text: string, p: Front): string | undefined {
  if (p.close >= 0) return undefined
  const first = text.replace(/^\uFEFF/, '').split('\n').find(l => l.trim() !== '')
  const kv = first === undefined ? undefined : keyLine(first.replace(/\r$/, ''))
  return kv !== undefined && homeOf(kv.key) !== undefined ? 'the settings must start with --- on line 1' : undefined
}

// The parsed file for a write: a file whose settings block is broken is not written at all.
function writable(text: string): Front {
  const p = parse(text, true)
  const lost = p.broken ?? lostFence(text, p)
  if (lost !== undefined) throw new Error(`nothing is written: ${lost}`)
  return p
}

// A block list with new items: an item that stays keeps its lines and the comments above it.
function blockList(old: string[], start: number, items: Item[], values: unknown[], eol: string): string[] {
  let from = 1
  const blocks = items.map(i => {
    const to = i.to - start
    const block = { value: i.value, lines: old.slice(from, to + 1), used: false }
    from = to + 1
    return block
  })
  const pad = /^\s*/.exec(old[(items[0]?.from ?? start) - start] ?? '')?.[0] ?? ''
  return values.flatMap(v => {
    const hit = blocks.find(b => !b.used && same(b.value, v))
    if (hit === undefined) return [`${pad}- ${show(v)}${eol}`]
    hit.used = true
    return hit.lines
  })
}

// The lines that replace an entry: the key, its spacing and its comment stay, and a block list stays a block list.
function rewrite(old: string[], entry: Entry, value: unknown, eol: string): string[] {
  const first = old[0] ?? ''
  const body = first.replace(/\r?\n$/, '')
  const end = first.slice(body.length) || eol
  const raw = keyLine(body)?.raw ?? ''
  const head = body.slice(0, body.length - raw.length)
  const kept = raw.slice(0, commentAt(raw)).trimEnd()
  const tail = raw.slice(kept.length)
  const scalars = Array.isArray(value) && value.length > 0 && value.every(v => typeof v !== 'object' || v === null)
  if (kept === '' && entry.items !== undefined && scalars) return [first, ...blockList(old, entry.line, entry.items, value as unknown[], end)]
  return [`${head}${/\s$/.test(head) ? '' : ' '}${show(value)}${tail !== '' && !/^\s/.test(tail) ? ' ' : ''}${tail}${end}`]
}

function editKey(text: string, key: string, value: unknown): string {
  const p = writable(text)
  const eol = text.includes('\r\n') ? '\r\n' : '\n'
  const added = `${keyText(key)}: ${show(value)}${eol}`
  if (p.close < 0) {
    if (value === undefined) return text
    const bom = text.startsWith('\uFEFF') ? '\uFEFF' : ''
    return `${bom}---${eol}${added}---${eol}${text.slice(bom.length)}`
  }
  const lines = [...p.lines]
  const hits = p.entries.filter(e => e.key === key)
  const last = hits[hits.length - 1]
  const top = topOf(key)
  // A dotted key whose map is one JSON line: the map is edited, and written as dotted lines from then on.
  const whole = top !== key && last === undefined && DOTTED.has(top) ? p.entries.filter(e => e.key === top).pop()?.value : undefined
  if (isObj(whole)) {
    const map = Object.fromEntries(Object.entries(whole).filter(([k]) => k !== key.slice(top.length + 1)))
    return editMap(text, top, value === undefined ? map : { ...map, [key.slice(top.length + 1)]: value })
  }
  if (value === undefined) {
    for (const e of [...hits].reverse()) lines.splice(e.line, e.end - e.line + 1)
  } else if (last !== undefined) {
    lines.splice(last.line, last.end - last.line + 1, ...rewrite(lines.slice(last.line, last.end + 1), last, value, eol))
  } else {
    const sibling = top === key ? undefined : p.entries.filter(e => e.key.startsWith(`${top}.`)).pop()
    lines.splice(sibling === undefined ? p.close : sibling.end + 1, 0, added)
  }
  return lines.join('')
}

// A whole map goes into its dotted lines: only the entries that differ are touched, entries no longer in it go.
function editMap(text: string, key: string, map: Record<string, unknown>): string {
  const entries = writable(text).entries
  const now = new Map(entries.filter(e => e.key.startsWith(`${key}.`)).map(e => [e.key, e.value]))
  let out = entries.some(e => e.key === key) ? editKey(text, key, undefined) : text
  for (const k of now.keys()) if (!has(map, k.slice(key.length + 1))) out = editKey(out, k, undefined)
  for (const [sub, v] of Object.entries(map)) if (!now.has(`${key}.${sub}`) || !same(now.get(`${key}.${sub}`), v)) out = editKey(out, `${key}.${sub}`, v)
  return out
}

// Changes keys in place. undefined removes a key's lines; a new dotted key goes after the last line of its map, any other new key
// at the end of the frontmatter; a whole map given for a dotted key changes only its entries that differ. Every other byte stays.
export const editFront = (text: string, changes: Record<string, unknown>): string =>
  Object.entries(changes).reduce((out, [key, value]) => (DOTTED.has(key) && (value === undefined || isObj(value)) ? editMap(out, key, value ?? {}) : editKey(out, key, value)), text)

// ---- The schema: what each key takes. A check returns '' for a good value, else what the key takes or what is wrong.

const LEVELS = ['off', 'warn', 'block']
// hooks/gate.ts HELPERS. ponytail stays here as the old key that ponytail.level replaced (workStyle reads it).
const HELPERS = ['startup_notes', 'context_nudge', 'guard_hints', 'session_drafts', 'ponytail']
const OBSIDIAN_KEYS = new Set(['tags', 'tag', 'aliases', 'alias', 'cssclasses', 'cssclass', 'publish', 'permalink'])

// The patterns hooks/gate.ts refuses (regexOk), so a rule or tracker the gate would skip is named here.
export function patternOk(s: string): boolean {
  const nested = /\((?:[^()\\]|\\.)*(?:[+*]|\{\d+,\d*\})(?:[^()\\]|\\.)*\)(?:[+*]|\{\d+(?:,\d*)?\})/
  const alternation = /\((?:[^()\\]|\\.)*\|(?:[^()\\]|\\.)*\)(?:[+*]|\{\d+(?:,\d*)?\})/
  if (s.length > 300 || nested.test(s) || alternation.test(s) || /\\[1-9]|\\k</.test(s) || (s.match(/(?<!\\)\.[*+]/g) ?? []).length >= 3) return false
  try {
    // eslint-disable-next-line security/detect-non-literal-regexp -- security-ok: only compiled, to see that it compiles
    new RegExp(s, 'i')
    return true
  } catch {
    return false
  }
}

function hostOk(v: string): boolean {
  if (/^(localhost|127\.0\.0\.1)(:\d{1,5})?$/i.test(v)) return true
  const labels = v.split('.')
  return v.length <= 253 && labels.length > 1 && labels.every(l => /^[\p{L}\p{N}-]{1,63}$/u.test(l) && !l.startsWith('-') && !l.endsWith('-'))
}

type Check = (v: unknown) => string
const whole = (min: number, max: number): Check => v => (typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max ? '' : `a whole number from ${min} to ${max}`)
const word = (words: readonly string[]): Check => v => (typeof v === 'string' && words.includes(v) ? '' : `${words.slice(0, -1).join(', ')} or ${words[words.length - 1]}`)
const shaped = (re: RegExp, what: string): Check => v => (typeof v === 'string' && re.test(v) ? '' : what)
const flag: Check = v => (typeof v === 'boolean' ? '' : 'true or false')
const words: Check = v => (typeof v === 'string' ? '' : 'text')

const VALUES: Record<string, Check> = {
  mode: word(LEVELS),
  scope: word(['projects', 'everywhere']),
  quiet: flag,
  auto_memory: flag,
  auto_lessons: flag,
  max_agents: whole(0, 100),
  delegate_after_lead_calls: whole(1, 1000),
  context_limit: whole(1000, 10_000_000),
  opencode_go: shaped(/^(opencode-go\/[\w.-]{1,60})?$/, 'a model of the form opencode-go/name'),
  phpcs_standard: shaped(/^[A-Za-z-]{3,30}$/, 'a standard name such as WordPress-Extra'),
  state_file: words,
  workflow: words,
  demo_pattern: v => (typeof v === 'string' && patternOk(v) ? '' : 'a pattern lean-gate can run'),
  review_mode: word(REVIEW_MODES),
  person: shaped(/^[\w.-]{1,40}$/, 'a short name of letters, digits, dots or dashes'),
  default_mode: shaped(MODE_NAME, 'the name of a mode'),
}

// One entry of a dotted map: its name after the dot and its value.
const ENTRIES: Record<string, (name: string, v: unknown) => string> = {
  rules: (id, v) => (/^[\w-]{1,60}$/.test(id) ? word(LEVELS)(v) : 'a rule name after the dot'),
  reminders: (id, v) => (/^[\w-]{1,60}$/.test(id) ? word(['once', 'every'])(v) : 'a rule name after the dot'),
  routing: (role, v) => ((ROLES as readonly string[]).includes(role) ? shaped(ROUTE, 'a model:effort, outside, free or go')(v) : `one of ${ROLES.join(', ')} after the dot`),
  agent_caps: (name, v) => (ROUTE.test(name) ? whole(0, 100)(v) : 'a role or a model:effort after the dot'),
  helpers: (name, v) => (HELPERS.includes(name) ? flag(v) : `one of ${HELPERS.join(', ')} after the dot`),
  ponytail: (name, v) => (name === 'level' ? word(PONYTAIL_LEVELS)(v) : 'only level after the dot'),
  grill: (name, v) => (name === 'when' ? word(GRILL_WHEN)(v) : name === 'docs' ? flag(v) : 'when or docs after the dot'),
}

const text = (v: unknown): boolean => typeof v === 'string' && v.trim() !== ''
const TRACKER_PATTERNS = ['start_match', 'claim_match', 'code', 'branch', 'docs', 'mirrored', 'sync_match']

// One item of a list key.
const ITEMS: Record<string, Check> = {
  sites: v => (typeof v === 'string' && hostOk(v) ? '' : 'it is not a host name such as example.com or localhost:8080'),
  folder_workflows: v => (isObj(v) && text(v.path) && typeof v.workflow === 'string' ? '' : 'it needs a path and a workflow'),
  folder_modes: v => (isObj(v) && typeof v.mode === 'string' && MODE_NAME.test(v.mode) && (text(v.remote) || text(v.path)) ? '' : 'it needs a mode and a path or a remote'),
  custom_rules: v => {
    if (!isObj(v) || typeof v.id !== 'string' || !/^[\w-]{1,40}$/.test(v.id)) return 'it needs an id of letters, digits, dashes or underscores'
    if (!text(v.tool) || String(v.tool).length > 60) return 'it needs a tool'
    if (!text(v.match) || !patternOk(String(v.match))) return 'it needs a match pattern lean-gate can run'
    return v.level === undefined || LEVELS.includes(String(v.level)) ? '' : 'its level is off, warn or block'
  },
  trackers: v => {
    if (!isObj(v) || !text(v.name) || !Array.isArray(v.paths) || v.paths.length === 0 || !v.paths.every(text)) return 'it needs a name and a list of paths'
    const bad = TRACKER_PATTERNS.find(k => text(v[k]) && !patternOk(String(v[k]).replaceAll('{person}', 'x').replaceAll('{code}', 'x')))
    return bad === undefined ? '' : `its ${bad} is not a pattern lean-gate can run`
  },
}

function elsewhere(name: string, key: string): string {
  const home = homeOf(key)
  if (home !== undefined && home !== name) return `${key} belongs in ${home}`
  if (GLOBAL_ONLY.includes(key)) return `${key} is read from ~/.claude/lean-gate.json only`
  return `lean-gate has no setting named ${key}`
}

// The key a line that is not "key: value" was meant for: the longest start of it that names a key of this file.
function meant(name: string, line: string): string {
  const parts = (/^\s*([^\s#]+)/.exec(line)?.[1] ?? '').split(':')
  for (let n = parts.length; n > 0; n--) {
    const key = parts.slice(0, n).join(':')
    const top = topOf(key)
    if (homeOf(key) === name && (top === key || (DOTTED.has(top) && ROUTE.test(key.slice(top.length + 1))))) return key
  }
  return ''
}

type Checked = { values: Record<string, unknown>; problems: Problem[]; bad: Set<string>; broken: boolean }

function check(name: string, source: string): Checked {
  const own = LEAN_FILES[name]
  const out: Checked = { values: {}, problems: [], bad: new Set(), broken: false }
  if (own === undefined) return out
  const say = (line: number, key: string, message: string): void => void out.problems.push({ file: name, line: line + 1, key, message })
  const fail = (line: number, key: string, message: string): void => {
    out.bad.add(key)
    say(line, key, message)
  }
  const p = parse(source, true)
  const lost = p.broken ?? lostFence(source, p)
  if (lost !== undefined) {
    say(0, '', lost)
    return { ...out, broken: true }
  }
  for (const s of p.strays) {
    const key = meant(name, s.text)
    if (key !== '') out.bad.add(key)
    say(s.at, key, 'this line is not "key: value"')
  }
  const dotted = new Map<string, [string, unknown][]>()
  const final = new Map(p.entries.map(e => [e.key, e]))
  const lineOf = new Map<string, number>()
  for (const e of p.entries) {
    if (OBSIDIAN_KEYS.has(e.key)) continue
    if (final.get(e.key) !== e) {
      say(final.get(e.key)?.line ?? e.line, e.key, `${e.key} is written twice: this line counts`)
      continue
    }
    const top = topOf(e.key)
    if (!own.keys.includes(top) || (top !== e.key && !DOTTED.has(top))) {
      say(e.line, e.key, elsewhere(name, e.key))
      continue
    }
    lineOf.set(e.key, e.line)
    if (e.broken !== undefined) {
      fail(e.line, e.key, `${e.key}: ${e.broken}`)
      continue
    }
    if (e.value === null || e.value === '') continue // empty: not set
    if (DOTTED.has(top)) {
      if (top === e.key && !isObj(e.value)) fail(e.line, top, `${top} takes one line per entry: ${top}.name: value`)
      const entries: [string, unknown][] = top !== e.key ? [[e.key.slice(top.length + 1), e.value]] : Object.entries(isObj(e.value) ? e.value : {})
      for (const [sub, v] of entries) {
        const wrong = ENTRIES[top]?.(sub, v) ?? ''
        if (wrong !== '') fail(e.line, `${top}.${sub}`, `${top}.${sub} takes ${wrong}`)
        else dotted.set(top, [...(dotted.get(top) ?? []), [sub, v]])
      }
      continue
    }
    const item = ITEMS[top]
    if (item !== undefined) {
      if (!Array.isArray(e.value)) {
        fail(e.line, top, `${top} takes a list`)
        continue
      }
      const good = e.value.filter((v, i) => {
        const wrong = item(v)
        if (wrong !== '') fail(e.items?.[i]?.from ?? e.line, top, `${top} item ${i + 1}: ${wrong}`)
        return wrong === ''
      })
      // A list with no good item is left out, so it cannot stand in for an empty one.
      if (good.length > 0 || e.value.length === 0) out.values[top] = good
      continue
    }
    if (top === 'modes') {
      if (!isObj(e.value)) {
        fail(e.line, top, 'modes takes an object of modes by name')
        continue
      }
      const given = Object.entries(e.value)
      const good = given.filter(([mode, settings]) => {
        const built = isObj(settings) ? buildMode(mode, { [mode]: settings }) : undefined
        const wrong = built === undefined ? [`${mode}: a mode takes a name of letters, digits, dashes or underscores and its settings`] : built.invalid
        for (const w of wrong) fail(e.line, top, `modes: ${w}`)
        return built !== undefined
      })
      if (good.length > 0 || given.length === 0) out.values[top] = Object.fromEntries(good)
      continue
    }
    const wrong = VALUES[top]?.(e.value) ?? ''
    if (wrong !== '') fail(e.line, top, `${top} takes ${wrong}`)
    else out.values[top] = e.value
  }
  for (const [top, entries] of dotted) out.values[top] = Object.fromEntries(entries)
  // A mode named here must exist, when this file holds the owner's modes (else they are still in lean-gate.json).
  if (isObj(out.values.modes)) {
    const known = new Set([...Object.keys(PRESETS), ...Object.keys(out.values.modes)])
    const missing = (mode: unknown, key: string): boolean => {
      const gone = typeof mode === 'string' && !known.has(mode)
      if (gone) fail(lineOf.get(key) ?? 0, key, `${key}: there is no mode named ${String(mode)}`)
      return gone
    }
    if (missing(out.values.default_mode, 'default_mode')) delete out.values.default_mode
    if (Array.isArray(out.values.folder_modes)) out.values.folder_modes = out.values.folder_modes.filter(r => !missing((r as { mode: unknown }).mode, 'folder_modes'))
  }
  return out
}

// Reads one file against the schema: only good values in `values` (dotted maps rebuilt), each bad line in `problems`.
export function readLeanFile(name: string, source: string): { values: Record<string, unknown>; problems: Problem[] } {
  const { values, problems } = check(name, source)
  return { values, problems }
}

// All files. good: the last good values by key; a key whose line is bad keeps good[key] (a dotted entry keeps its own entry). A
// key no longer in its file, or whose file is gone, is not set.
export function readLean(files: Record<string, string | undefined>, good: Record<string, unknown>): { settings: Record<string, unknown>; problems: Problem[]; good: Record<string, unknown> } {
  const settings: [string, unknown][] = []
  const kept: [string, unknown][] = []
  const problems: Problem[] = []
  for (const [name, file] of Object.entries(LEAN_FILES)) {
    const source = files[name]
    if (source === undefined) continue
    const got = check(name, source)
    problems.push(...got.problems)
    for (const key of file.keys) {
      const was = has(good, key) ? good[key] : undefined
      let value = got.broken ? was : got.values[key]
      let clean = value
      if (!got.broken && DOTTED.has(key)) {
        const map = Object.entries(isObj(value) ? value : {})
        const old = isObj(was) ? was : {}
        for (const k of got.bad) if (k.startsWith(`${key}.`) && has(old, k.slice(key.length + 1))) map.push([k.slice(key.length + 1), old[k.slice(key.length + 1)]])
        if (got.bad.has(key)) map.unshift(...Object.entries(old))
        value = clean = map.length > 0 ? Object.fromEntries(map) : undefined
      } else if (!got.broken && got.bad.has(key)) {
        // The good items of a list with a bad one count while there is no last good list; they are not kept as one.
        value = was ?? value
        clean = was
      }
      if (value !== undefined) settings.push([key, value])
      if (clean !== undefined) kept.push([key, clean])
    }
  }
  return { settings: Object.fromEntries(settings), problems, good: Object.fromEntries(kept) }
}

export type WorkStyle = { ponytail: (typeof PONYTAIL_LEVELS)[number]; grill: { when: (typeof GRILL_WHEN)[number]; docs: boolean } }
// 5.0 E15: the level a session or chat starts with and the grill setting, from the merged settings (lean-gate.json with _lean/ over
// it), defaults filled in. An old helpers.ponytail: false reads as off while ponytail.level is not set.
export function workStyle(settings: Record<string, unknown>): WorkStyle {
  const map = (key: string): Record<string, unknown> => {
    const v = settings[key]
    return isObj(v) ? v : {}
  }
  const grill = map('grill')
  return {
    ponytail: PONYTAIL_LEVELS.find(l => l === map('ponytail').level) ?? (map('helpers').ponytail === false ? 'off' : 'full'),
    grill: { when: GRILL_WHEN.find(w => w === grill.when) ?? 'fuzzy', docs: grill.docs !== false },
  }
}
