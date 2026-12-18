// Reading what the lean-gate command prints, and the one note the Inspector shows. Pure: text in, rows out. A line that does not
// fit is skipped, never guessed at, and every list is capped, since the text comes from files in the vault.

const MAX_ROWS = 500
const MAX_TEXT = 200_000
const lines = (text: string): string[] => text.replace(/\r/g, '').split('\n')
const clip = (s: string, max: number): string => (s.length > max ? `${s.slice(0, max - 3)}...` : s)
// Written as a code, so that no byte order mark sits in this file's own text.
const BOM = String.fromCharCode(0xfeff)
export const noBom = (s: string): string => (s.startsWith(BOM) ? s.slice(1) : s)

// ---- lean-gate job list: `<folder>  status  kind  inputs:N  outputs:N  check:pass|fail|none`, one line per job

export interface JobRow {
  name: string
  status: string
  kind: string
  inputs: string
  outputs: string
  check: string
}
const JOB_LINE = /^(\d{4}-\d{2}-\d{2}-[a-z0-9][a-z0-9-]{0,43})\s+(\S+)\s+(\S+)\s+inputs:(\S+)\s+outputs:(\S+)\s+check:(\S+)\s*$/

export function parseJobList(text: string): JobRow[] {
  const rows: JobRow[] = []
  for (const line of lines(text)) {
    const m = JOB_LINE.exec(line)
    if (m === null || rows.length >= MAX_ROWS) continue
    const [, name = '', status = '', kind = '', inputs = '', outputs = '', check = ''] = m
    rows.push({ name, status, kind, inputs, outputs, check })
  }
  return rows
}

// ---- lean-gate runner list: `<name>: <what it is>, built in|runners.json`

export interface Helper {
  name: string
  kind: 'cli' | 'http' | 'claude'
  source: string
  detail: string
  // The server's address, the environment variable that holds its key, and whether it runs on this PC (servers only).
  url?: string
  keyEnv?: string
  local?: boolean
  // The program a command-line helper starts.
  program?: string
}
const HELPER_LINE = /^([a-z][a-z0-9@-]{0,62}): (.+), (built in|runners\.json)$/

// `http://localhost:1234/v1 (key from NAME), not local`: the address, the key's variable and where the server runs.
function server(s: string): { url: string; keyEnv?: string; local: boolean } | undefined {
  const url = /^(https?:\/\/[^\s,]+)/.exec(s)?.[1]
  const local = /, (local|not local)$/.exec(s)?.[1]
  if (url === undefined || local === undefined) return undefined
  return { url, keyEnv: /\(key from ([A-Z_][A-Z0-9_]{0,60})\)/.exec(s)?.[1], local: local === 'local' }
}

export function parseRunnerList(text: string): Helper[] {
  const out: Helper[] = []
  for (const line of lines(text)) {
    const m = HELPER_LINE.exec(line)
    if (m === null || out.length >= MAX_ROWS) continue
    const [, name = '', what = '', source = ''] = m
    const onClaude = /^Claude Code on (.+)$/.exec(what)?.[1]
    const found = server(onClaude ?? what)
    if (onClaude !== undefined) out.push({ name, kind: 'claude', source, detail: clip(what, 200), ...found })
    else if (found !== undefined) out.push({ name, kind: 'http', source, detail: clip(what, 200), ...found })
    else out.push({ name, kind: 'cli', source, detail: clip(what, 200), program: what.split(' ')[0] ?? '' })
  }
  return out
}

// ---- lean-gate scan status: tool lines, `models: N usable`, then `<tier> <id>[ approved][ trial pass|fail]` per model

export interface Model {
  id: string
  tier: string
  approved: boolean
  trial: 'pass' | 'fail' | 'none'
}
export interface Tool {
  name: string
  version: string
}
const MODEL_LINE = /^(local|free|subscription|pay) (\S+)( approved)?(?: trial (pass|fail))?$/
// A tool line is `name version path`; the version is empty for some tools, so there are two spaces.
const TOOL_LINE = /^([a-z][a-z0-9._-]*) (\S*) ((?:[A-Za-z]:[\\/]|\/|~).*)$/

export function parseScanStatus(text: string): { scanned: boolean; models: Model[]; tools: Tool[] } {
  const models = new Map<string, Model>()
  const tools: Tool[] = []
  let scanned = false
  for (const line of lines(text)) {
    if (line.startsWith('models: ')) {
      scanned = true
      continue
    }
    if (!scanned) {
      const t = TOOL_LINE.exec(line)
      if (t !== null && tools.length < MAX_ROWS) tools.push({ name: t[1] ?? '', version: t[2] ?? '' })
      continue
    }
    const m = MODEL_LINE.exec(line)
    if (m === null || models.size >= MAX_ROWS) continue
    const [, tier = '', id = '', approved, trial] = m
    // The same model can be listed twice: one entry that is approved or tried out is enough.
    const before = models.get(id)
    models.set(id, {
      id,
      tier,
      approved: approved !== undefined || before?.approved === true,
      trial: trial === 'pass' || trial === 'fail' ? trial : before?.trial ?? 'none',
    })
  }
  return { scanned, models: [...models.values()], tools }
}

// ---- lean-gate project status --path <folder>: `registered: ...` and `mode: <Name> (<why>)`

export interface ProjectStatus {
  registered: boolean
  inside?: string
  mode?: string
  modeWhy?: string
}

export function parseProjectStatus(text: string): ProjectStatus {
  const out: ProjectStatus = { registered: false }
  for (const line of lines(text)) {
    if (line.startsWith('registered: ')) {
      out.registered = line.startsWith('registered: yes')
      const inside = /; inside (\S+)/.exec(line)?.[1]
      if (inside !== undefined) out.inside = inside
    } else if (line.startsWith('mode: ')) {
      const rest = line.slice('mode: '.length)
      const name = rest.split(' ')[0] ?? ''
      if (name !== '' && name !== 'none') out.mode = name
      const why = /\((.*)\)/.exec(rest)?.[1]
      if (out.mode !== undefined && why !== undefined) out.modeWhy = clip(why, 120)
    }
  }
  return out
}

// ---- lean-gate board export: `- **D41** <title>: <status> (<who>)[: <why>]`, then `  - <who>: run: ...` and `  - <who>: verdict: ...`

export interface RunRow {
  id: string
  model: string
  kind: string
  brief: string
  files: number
  tokens: string
  verdict: string
  why: string
}
const CARD = /^- \*\*([A-Za-z0-9._-]{1,40})\*\* /
const SUB = /^\s+- [^:]*: (run|verdict): (.*)$/

// The newest delegated runs first. A card with no run line (a plain task) is not a run.
export function parseBoardExport(text: string, limit = 20): RunRow[] {
  const cards: RunRow[] = []
  let current: RunRow | undefined
  for (const line of lines(text)) {
    const card = CARD.exec(line)
    if (card !== null) {
      current = { id: card[1] ?? '', model: '', kind: '', brief: '', files: 0, tokens: '', verdict: '', why: '' }
      cards.push(current)
      continue
    }
    const sub = SUB.exec(line)
    if (current === undefined || sub === null) continue
    const body = sub[2] ?? ''
    if (sub[1] === 'verdict') {
      const colon = body.indexOf(':')
      current.verdict = clip((colon < 0 ? body : body.slice(0, colon)).trim(), 20)
      current.why = clip(colon < 0 ? '' : body.slice(colon + 1).trim(), 200)
      continue
    }
    // `model X; kind K; brief P; output O; files a, b; tokens N`, as core/board.ts parseRun reads it.
    const facts = new Map<string, string>()
    for (const part of body.split('; ')) {
      const space = part.indexOf(' ')
      if (space > 0) facts.set(part.slice(0, space), part.slice(space + 1).trim())
    }
    const files = facts.get('files') ?? ''
    current.model = clip(facts.get('model') ?? '', 120)
    current.kind = clip(facts.get('kind') ?? '', 20)
    current.brief = clip(facts.get('brief') ?? '', 300)
    current.files = files === '' || files === 'none' ? 0 : files.split(', ').length
    current.tokens = clip(facts.get('tokens') ?? '', 20)
  }
  return cards.filter(c => c.model !== '').reverse().slice(0, limit)
}

// ---- A job's CONTEXT.md and check.md, for the Inspector only. lean-gate itself checks them strictly when a job runs.

export interface ContractView {
  status: string
  kind: string
  worker: string
  card: string
  why: string
  inputs: string[]
}
const unquote = (s: string): string => clip(s.trim().replace(/^(["'])(.*)\1$/, '$2'), 200)

export function parseContract(text: string): ContractView {
  const body = noBom(text.slice(0, MAX_TEXT).replace(/\r/g, ''))
  const front = /^---\n([\s\S]*?)\n---(?:\n|$)/.exec(body)
  const fields = new Map<string, string>()
  for (const line of (front?.[1] ?? '').split('\n')) {
    const m = /^([A-Za-z_][\w-]*):[ \t]*(.*)$/.exec(line)
    if (m !== null) fields.set(m[1] ?? '', unquote(m[2] ?? ''))
  }
  // The list under `## Inputs`: a line in a code fence or an HTML comment is not shown, as in the preview.
  const rest = (front === null ? body : body.slice(front[0].length)).replace(/<!--[\s\S]*?-->/g, '')
  const inputs: string[] = []
  let fence = ''
  let inInputs = false
  for (const line of rest.split('\n')) {
    if (line.length > 2000) continue
    const f = /^\s*(```+|~~~+)/.exec(line)?.[1]
    if (f !== undefined) {
      fence = fence === '' ? f.charAt(0) : fence === f.charAt(0) ? '' : fence
      continue
    }
    if (fence !== '') continue
    const heading = /^(#{1,6})\s+(.*)$/.exec(line)
    if (heading !== null) {
      const level = (heading[1] ?? '').length
      if (level <= 2) inInputs = level === 2 && (heading[2] ?? '').trim().toLowerCase() === 'inputs'
      continue
    }
    if (!inInputs) continue
    const item = /^\s*(?:[-*+]|\d{1,3}[.)])\s+(\S.*)$/.exec(line)?.[1]
    const path = item === undefined ? undefined : /`([^`]+)`/.exec(item)?.[1]
    if (path !== undefined && inputs.length < 50) inputs.push(clip(path.trim(), 300))
  }
  const get = (key: string): string => fields.get(key) ?? ''
  return { status: get('status') || 'draft', kind: get('kind') || 'code', worker: get('worker'), card: get('card'), why: get('why'), inputs }
}

// The first line of check.md: `pass`, `fail: <why>`, or nothing.
export function checkLine(text: string | undefined): string {
  return clip(noBom(text ?? '').split(/\r?\n/, 1)[0]?.trim() ?? '', 200)
}

// ---- lean-gate health --json: `{ date, backups, workspace, findings: [{ id, title, lines, fix }] }` (core/health-cli.mjs)

// How a Fix is done (core/health.ts Fix): run by Health, the owner's to run, or the owner's to choose.
export type HealthFix = { kind: 'run'; does: string } | { kind: 'owner'; command: string; why: string } | { kind: 'hand'; steps: string }
export interface HealthFinding {
  id: string
  title: string
  lines: string[]
  fix: HealthFix
}
export interface HealthReport {
  backups: string
  findings: HealthFinding[]
  // The findings left out because they did not fit: an id that health.ts never makes (it reaches a command line), or a Fix of a kind not known here.
  skipped: number
}
// What health.ts makes ids of (a slug of lower-case letters, digits and dashes) and never one that starts with a dash. The same
// pattern as FINDING_ID in lean.ts, which checks an id again before it reaches a command line; lean.test.ts checks the two agree.
const FINDING_ID = /^[a-z0-9][a-z0-9-]{0,79}$/
const MAX_LINES = 20
const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const words = (v: unknown, max: number): string | undefined => (typeof v === 'string' ? clip(v, max) : undefined)

function healthFix(v: unknown): HealthFix | undefined {
  if (!isObject(v)) return undefined
  const { kind, does, command, why, steps } = v
  if (kind === 'run') {
    const d = words(does, 1200)
    return d === undefined ? undefined : { kind, does: d }
  }
  if (kind === 'owner') {
    // The command to copy is read from what the Fix prints (fixShown in lean.ts), never from here: this one is only for the window.
    const c = words(command, 2000)
    const w = words(why, 500)
    return c === undefined || w === undefined ? undefined : { kind, command: c, why: w }
  }
  const s = kind === 'hand' ? words(steps, 1200) : undefined
  return s === undefined ? undefined : { kind: 'hand', steps: s }
}

function healthFinding(v: unknown): HealthFinding | undefined {
  if (!isObject(v)) return undefined
  const { id, title, lines, fix } = v
  const how = healthFix(fix)
  if (typeof id !== 'string' || !FINDING_ID.test(id) || typeof title !== 'string' || title === '' || !Array.isArray(lines) || how === undefined) return undefined
  return { id, title: clip(title, 300), lines: lines.filter((l): l is string => typeof l === 'string').slice(0, MAX_LINES).map(l => clip(l, 500)), fix: how }
}

// The findings of `health --json`, or undefined when the text is not that JSON (not read, never guessed at).
export function parseHealth(text: string): HealthReport | undefined {
  let json: unknown
  try {
    json = JSON.parse(noBom(text))
  } catch {
    return undefined
  }
  if (!isObject(json) || !Array.isArray(json.findings)) return undefined
  const findings: HealthFinding[] = []
  let skipped = 0
  for (const item of json.findings) {
    const one = healthFinding(item)
    if (one === undefined || findings.length >= MAX_ROWS) skipped++
    else findings.push(one)
  }
  return { backups: words(json.backups, 300) ?? '', findings, skipped }
}
