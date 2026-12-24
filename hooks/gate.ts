// Pure rule logic for lean-gate: config merge and command checks. No engine calls here.

// The rule model (levels, rule ids, defaults, secrets, precedence) is host-neutral and lives in core/rules.ts.
import { DEFAULT_LEVELS, LEVELS, RETIRED_RULES, RULES, addedLines, effectiveLevel, isLevel, parseLayer, ruleSections, secretKind } from '../core/rules'
import { isProseFile } from '../core/prose'
import { sameRegistry } from '../core/projectsmd'
export { LEVELS, RULES, secretKind, tightenOnly } from '../core/rules'
export type { Level, Rule } from '../core/rules'
import type { Level, Rule } from '../core/rules'
// Config keys that no longer do anything: named at session start, never read.
export const RETIRED_KEYS = ['pr_repos']

// A task tracker the global config names (Planka first): the folders it covers, the commands that start and claim card work,
// and the patterns the tracker rules check. A pattern left out is '' and its check is skipped.
export type Tracker = { name: string; paths: string[]; start: string; sync: string; start_match: string; claim_match: string; code: string; branch: string; docs: string; mirrored: string; sync_match: string }
const TRACKER_RES = ['start_match', 'claim_match', 'code', 'branch', 'docs', 'mirrored', 'sync_match'] as const

// A rule the person builds in the band: which tools it watches ("Edit|Write", "*" = all), a regex over the call's text, a message.
// The shell helpers lean-gate switches: startup notes, the context nudge, doc and test guard hints, session drafts.
export const HELPERS = ['startup_notes', 'context_nudge', 'guard_hints', 'session_drafts', 'ponytail'] as const
export type HelperKey = (typeof HELPERS)[number]

export type CustomRule = { id: string; tool: string; match: string; message: string; level: Level }

// read = reading and writing text and images; complex = hard coding; the rest are what they say.
export const ROUTING_KEYS = ['read', 'code', 'complex', 'review', 'plan'] as const
export type RoutingKey = (typeof ROUTING_KEYS)[number]

export const CODING_SECTIONS: readonly RoutingKey[] = ['code', 'complex']

// The sections whose model:effort an agent was started with; an agent counts toward each of them.
export function sectionsFor(routing: Record<RoutingKey, string>, input: { model?: unknown; effort?: unknown }): RoutingKey[] {
  if (typeof input.model !== 'string' || typeof input.effort !== 'string') return []
  const want = `${input.model}:${input.effort}`.toLowerCase()
  return ROUTING_KEYS.filter(k => routing[k].toLowerCase() === want)
}

// Routing values that send the work to an OpenCode runner instead of a Claude agent: free models, or the OpenCode Go subscription.
export const RUNNER_ROUTES = ['free', 'go', 'outside'] as const
export const isRunner = (v: string) => (RUNNER_ROUTES as readonly string[]).includes(v)
export const runnerSections = (routing: Record<RoutingKey, string>): RoutingKey[] => ROUTING_KEYS.filter(k => isRunner(routing[k]))
// The Go model the global config allows ('' = Go off).
export const GO_MODEL = /^opencode-go\/[\w.-]{1,60}$/

export type Config = {
  mode: Level
  // Built-in rule names and custom rule ids.
  rules: Record<string, Level>
  custom: CustomRule[]
  delegate_after_lead_calls: number
  context_limit: number
  // Model:effort for each kind of work; a project file can change any of them.
  routing: Record<RoutingKey, string>
  // Most agents in one turn started with each section's model:effort (0 = no limit).
  agent_caps: Record<RoutingKey, number>
  // The lead session's model:effort from the folder's mode (D53); no agent may run at it ('' = no lead).
  lead: string
  // The folder's mode name, set by the adapter after the merge (never read from a file); '' = no mode.
  mode_name: string
  // Most Agent calls in one turn (0 = no limit) and a short workflow text shown to Claude each session.
  max_agents: number
  workflow: string
  // Per-folder workflow text (global file only): the longest path holding the session's folder beats the plain workflow.
  folder_workflows: { path: string; workflow: string }[]
  // Who works the tracker cards ({person} in a tracker's branch pattern) and the trackers; both from the global file only.
  person: string
  trackers: Tracker[]
  // The OpenCode Go model runs may use ('' = Go off, free models only). Global only: a cloned repo cannot spend the subscription.
  opencode_go: string
  // When on, the session prompt tells Claude to record project memory notes, or lessons, by itself.
  auto_memory: boolean
  phpcs_standard: string
  helpers: Record<HelperKey, boolean>
  auto_lessons: boolean
  state_file: string
  // Paths a public repo must not receive (rule no-demo-files-public); a regex source, case-insensitive.
  demo_pattern: string
  // End-of-turn reminders (state file, tests, PHPCS): 'once' a session until a turn fixes it, or 'every' turn.
  reminders: Record<string, 'once' | 'every'>
  // Session rules judge 'projects' only (a registered folder or one with a project marker), or 'everywhere'.
  scope: 'projects' | 'everywhere'
  // Warnings are counted and listed without the pop-up.
  quiet: boolean
}

export const DEFAULTS: Config = {
  // E2: the master level only caps. Each rule's own level decides, and only the ten hard stops default to block.
  mode: 'block',
  custom: [],
  demo_pattern: '(^|/)(demos?|examples?|samples?|screenshots?|scratch|backups?|fixtures)/|\\.(zip|sql|log|env)$',
  rules: { ...DEFAULT_LEVELS },
  max_agents: 0,
  workflow: '',
  folder_workflows: [],
  person: '',
  trackers: [],
  opencode_go: '',
  auto_memory: false,
  phpcs_standard: 'WordPress',
  helpers: { startup_notes: true, context_nudge: true, guard_hints: true, session_drafts: true, ponytail: true },
  auto_lessons: false,
  delegate_after_lead_calls: 8,
  context_limit: 300000,
  routing: { read: 'sonnet:medium', code: 'sonnet:high', complex: 'opus:high', review: 'opus:high', plan: 'opus:high' },
  agent_caps: { read: 0, code: 0, complex: 0, review: 0, plan: 0 },
  lead: '',
  mode_name: '',
  state_file: '',
  reminders: {},
  scope: 'projects',
  quiet: false,
}

export const norm = (p: string) => p.replace(/\\/g, '/')
// A folder named Credentials holds the owner's secrets: lean-gate opens no file in one, whatever its case or depth. Windows drops
// trailing dots and spaces, and CREDEN~1 is its short name.
export const inCredentials = (p: string) => /(^|\/)(credentials|creden~\d+)[. ]*\//i.test(norm(p))
// The first key-shaped string a diff adds: its kind and the file it is in, never the text. Per file, so a key over two lines counts.
// A Credentials folder is read here too, from git's data: a key may not pass because of the folder it is in.
export function secretInDiff(diff: string): { kind: string; file: string } | undefined {
  const added = new Map<string, string>()
  for (const { file, text } of addedLines(diff.slice(0, 2_000_000))) added.set(file, `${added.get(file) ?? ''}${text}\n`)
  for (const [file, text] of added) {
    const kind = secretKind(text)
    if (kind !== undefined) return { kind, file }
  }
  return undefined
}

// undefined = not a JSON object: the caller decides whether that is "defaults" (reading) or "do not touch" (writing).
export function parseStrict(text: string): Record<string, unknown> | undefined {
  try {
    const v: unknown = JSON.parse(text)
    return typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : undefined
  } catch {
    return undefined
  }
}

export const parseJson = (text: string): Record<string, unknown> => parseStrict(text) ?? {}

const obj = (v: unknown): Record<string, unknown> => (typeof v === 'object' && v !== null ? (v as Record<string, unknown>) : {})

// Defaults, then global, then project; `rules` and `routing` merge per key. Wrong-typed values are ignored.
// A pattern the gate will run: it compiles, is short, has no backreference and no quantified group that already holds a quantifier
// (the shape of (a+)+ and (a|aa)*, which can hang a regex engine for minutes). The match text is also capped at MATCH_CHARS.
// shortcut: a heuristic, not a proof; other exponential shapes are possible, so the global config stays the only place patterns come from.
export const MATCH_CHARS = 4000
const NESTED_QUANTIFIER = /\((?:[^()\\]|\\.)*(?:[+*]|\{\d+,\d*\})(?:[^()\\]|\\.)*\)(?:[+*]|\{\d+(?:,\d*)?\})/
const QUANTIFIED_ALT = /\((?:[^()\\]|\\.)*\|(?:[^()\\]|\\.)*\)(?:[+*]|\{\d+(?:,\d*)?\})/
const BACKREF = /\\[1-9]|\\k</
// Three or more unbounded wildcards backtrack polynomially on a long line with no match.
const MANY_WILDCARDS = (s: string) => (s.match(/(?<!\\)\.[*+]/g) ?? []).length >= 3
export const regexOk = (s: string) => {
  if (s.length > 300 || NESTED_QUANTIFIER.test(s) || QUANTIFIED_ALT.test(s) || BACKREF.test(s) || MANY_WILDCARDS(s)) return false
  try {
    new RegExp(s, 'i')
    return true
  } catch {
    return false
  }
}

// One entry of `custom_rules`, or undefined when it is malformed: bad id, a built-in's name, an empty or invalid regex.
function customRule(v: unknown): CustomRule | undefined {
  const r = obj(v)
  const { id, tool, match, message } = r
  if (typeof id !== 'string' || !/^[\w-]{1,40}$/.test(id) || (RULES as readonly string[]).includes(id)) return undefined
  if (typeof tool !== 'string' || tool === '' || tool.length > 60 || typeof match !== 'string' || match === '' || match.length > 300 || !regexOk(match)) return undefined
  return { id, tool, match, message: typeof message === 'string' ? message.slice(0, 200) : '', level: isLevel(r.level) ? r.level : 'warn' }
}

const escRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
// One entry of `trackers`, or undefined when it has no name or paths, or a pattern the gate will not run. {person} and {code} are
// filled into `branch` first; a branch that needs one that is not set is left out, so its check is skipped.
function tracker(v: unknown, person: string): Tracker | undefined {
  const r = obj(v)
  const text = (k: string) => (typeof r[k] === 'string' ? (r[k] as string).slice(0, 300) : '')
  const paths = (Array.isArray(r.paths) ? r.paths : []).filter((p): p is string => typeof p === 'string' && p.trim() !== '').map(p => norm(p.trim()).replace(/\/+$/, ''))
  if (text('name') === '' || paths.length === 0) return undefined
  const t: Tracker = { name: text('name').slice(0, 60), paths: paths.slice(0, 20), start: text('start'), sync: text('sync'), start_match: '', claim_match: '', code: '', branch: '', docs: '', mirrored: '', sync_match: '' }
  for (const k of TRACKER_RES) {
    let s = text(k)
    if (k === 'branch') s = (s.includes('{person}') && person === '') || (s.includes('{code}') && t.code === '') ? '' : s.replaceAll('{person}', escRe(person)).replaceAll('{code}', `(?:${t.code})`)
    if (s !== '' && !regexOk(s)) return undefined
    t[k] = s
  }
  return t
}

export function mergeConfig(...layers: Record<string, unknown>[]): Config {
  const c: Config = { ...DEFAULTS, helpers: { ...DEFAULTS.helpers }, rules: { ...DEFAULTS.rules }, routing: { ...DEFAULTS.routing }, agent_caps: { ...DEFAULTS.agent_caps }, custom: [], trackers: [], reminders: {} }
  let trackers: unknown[] = []
  for (const l of layers) {
    if (isLevel(l.mode)) c.mode = l.mode
    if (typeof l.demo_pattern === 'string' && regexOk(l.demo_pattern)) c.demo_pattern = l.demo_pattern
    // A later layer's rule with the same id replaces the earlier one; its level is its own until `rules` says otherwise.
    for (const raw of Array.isArray(l.custom_rules) ? l.custom_rules : []) {
      const cr = customRule(raw)
      if (cr === undefined) continue
      c.custom = [...c.custom.filter(x => x.id !== cr.id), cr]
      c.rules[cr.id] = cr.level
    }
    for (const [k, v] of Object.entries(obj(l.rules))) if (((RULES as readonly string[]).includes(k) || c.custom.some(x => x.id === k)) && isLevel(v)) c.rules[k] = v
    for (const k of ROUTING_KEYS) {
      const v = obj(l.routing)[k]
      // A model name with an optional effort only: the value is printed into the session prompt, and a repo can ship this file.
      if (typeof v === 'string' && /^[\w.-]{1,40}(:[\w-]{1,12})?$/.test(v)) c.routing[k] = v
      const cap = obj(l.agent_caps)[k]
      if (typeof cap === 'number' && Number.isInteger(cap) && cap >= 0) c.agent_caps[k] = cap
    }
    if (l.lead === '' || (typeof l.lead === 'string' && /^[\w.-]{1,40}:[\w-]{1,12}$/.test(l.lead))) c.lead = l.lead as string
    if (typeof l.delegate_after_lead_calls === 'number' && l.delegate_after_lead_calls > 0) c.delegate_after_lead_calls = l.delegate_after_lead_calls
    if (typeof l.context_limit === 'number' && l.context_limit > 0) c.context_limit = l.context_limit
    if (typeof l.state_file === 'string') c.state_file = l.state_file
    if (typeof l.max_agents === 'number' && Number.isInteger(l.max_agents) && l.max_agents >= 0) c.max_agents = l.max_agents
    if (typeof l.workflow === 'string') c.workflow = l.workflow.slice(0, 600)
    if (Array.isArray(l.folder_workflows))
      c.folder_workflows = l.folder_workflows.flatMap(v => {
        const r = obj(v)
        return typeof r.path === 'string' && r.path.trim() !== '' && typeof r.workflow === 'string' ? [{ path: norm(r.path.trim()).replace(/\/+$/, ''), workflow: r.workflow.slice(0, 600) }] : []
      }).slice(0, 40)
    for (const k of HELPERS) if (typeof obj(l.helpers)[k] === 'boolean') c.helpers[k] = obj(l.helpers)[k] as boolean
    if (typeof l.phpcs_standard === 'string' && /^[A-Za-z-]{3,30}$/.test(l.phpcs_standard)) c.phpcs_standard = l.phpcs_standard
    if (typeof l.auto_memory === 'boolean') c.auto_memory = l.auto_memory
    if (typeof l.auto_lessons === 'boolean') c.auto_lessons = l.auto_lessons
    for (const [k, v] of Object.entries(obj(l.reminders))) if (v === 'once' || v === 'every') c.reminders[k] = v
    if (l.scope === 'projects' || l.scope === 'everywhere') c.scope = l.scope
    if (typeof l.quiet === 'boolean') c.quiet = l.quiet
    if (typeof l.person === 'string' && /^[\w.-]{1,40}$/.test(l.person)) c.person = l.person
    if (Array.isArray(l.trackers)) trackers = l.trackers
    if (typeof l.opencode_go === 'string' && (l.opencode_go === '' || GO_MODEL.test(l.opencode_go))) c.opencode_go = l.opencode_go
  }
  // go with Go off would send work to a runner that refuses it: free models take it instead.
  for (const k of ROUTING_KEYS) if (c.routing[k] === 'go' && c.opencode_go === '') c.routing[k] = 'free'
  // Built after every layer, so {person} is the final one.
  c.trackers = trackers.slice(0, 20).flatMap(v => tracker(v, c.person) ?? [])
  return c
}

// A project's own config file can ship inside a cloned repo, so it may tune rules, routing and limits but cannot switch the whole
// gate off, add rules, set the demo pattern or put text into the session prompt: those come from the global file only.
// Rules it turns down are allowed but never silent: loweredRules names them for the session start.
export function projectLayer(l: Record<string, unknown>): Record<string, unknown> {
  const { mode: _m, workflow: _w, folder_workflows: _fw, custom_rules: _c, demo_pattern: _d, trackers: _t, person: _p, opencode_go: _g, lead: _l, modes: _ms, default_mode: _dm, folder_modes: _fm, quiet: _q, ...rest } = l
  // A repo may not send work to OpenCode Go: that spends the owner's subscription, which only the global file turns on.
  const routing = obj(rest.routing)
  if (Object.keys(routing).length > 0) rest.routing = Object.fromEntries(Object.entries(routing).filter(([, v]) => v !== 'go'))
  return rest
}

// Rule ids in a config file that are neither built in nor custom, and retired keys: the gate ignores them, so they are named.
export function unknownNames(c: Config, ...layers: Record<string, unknown>[]): string[] {
  const out = new Set<string>()
  for (const l of layers) {
    for (const k of Object.keys(obj(l.rules))) if (!(RULES as readonly string[]).includes(k) && !RETIRED_RULES.includes(k) && !c.custom.some(x => x.id === k)) out.add(k)
    for (const k of RETIRED_KEYS) if (k in l) out.add(k)
  }
  return [...out]
}

// The tracker whose folders hold `dir`: the path equals one of them or is inside it, compared case-insensitively.
export function trackerAt(c: Config, dir: string): Tracker | undefined {
  const d = norm(dir).replace(/\/+$/, '').toLowerCase()
  return c.trackers.find(t => t.paths.some(p => d === p.toLowerCase() || d.startsWith(`${p.toLowerCase()}/`)))
}

// The workflow text for `dir`: the longest folder_workflows path that is it or holds it, else the plain workflow ('' = none).
export function workflowAt(c: Config, dir: string): string {
  const d = norm(dir).replace(/\/+$/, '').toLowerCase()
  const hit = c.folder_workflows.filter(w => d === w.path.toLowerCase() || d.startsWith(`${w.path.toLowerCase()}/`)).sort((a, b) => b.path.length - a.path.length)[0]
  return hit?.workflow ?? c.workflow
}

// A tracker pattern as the rules run it ('' = not set, so the caller skips that check).
export const trackerRe = (s: string, flags = 'i') => (s === '' ? undefined : new RegExp(s, flags))

// The rules whose level the project file sets below the global one (block to warn, or anything to off).
export function loweredRules(global: Config, merged: Config): string[] {
  return Object.keys(global.rules).filter(r => LEVELS.indexOf(merged.rules[r] ?? 'off') < LEVELS.indexOf(global.rules[r] ?? 'off'))
}

// off if the mode or the rule is off; warn if the mode is warn; else the rule's own value.
export const effective = (c: Config, rule: string): Level => effectiveLevel(c.mode, c.rules[rule])

// ---- Rules added from your recurring reminders. Pure checks; register.tsx supplies the session facts.

// The terminals of the Claude app and of an Obsidian chat run a command line too, so every shell rule holds there.
const TERMINALS = ['mcp__obsidian__run_in_terminal', 'mcp__terminal__run_in_terminal']
const isShellTool = (tool: string) => tool === 'Bash' || tool === 'PowerShell' || tool === 'Monitor' || TERMINALS.includes(tool)
// The folder a shell call runs in: a terminal tool may name one, else the session's.
export const shellCwd = (tool: string, input: Record<string, unknown>, cwd: string) => (TERMINALS.includes(tool) && typeof input.cwd === 'string' && input.cwd !== '' ? resolveDir(cwd, input.cwd) : cwd)

// PowerShell text in the spelling the command parser reads (bash's), quotes above all: there a backtick escapes and a backslash never
// does, so `cd "C:\x\"; rm y` ends its quote before the semicolon. A here-string becomes one quoted word.
export function psText(command: string): string {
  const plain = (s: string) =>
    s.replace(/`\r?\n|`([\s\S])|\\(?=["'\s$`]|$)/g, (m, c?: string) => (m[0] === '\\' ? '/' : c === undefined ? ' ' : c === '\\' ? '/' : '"\'`'.includes(c) ? `\\${c}` : c))
  return command
    .split(/(@'[^\S\n]*\n[\s\S]*?\n'@|@"[^\S\n]*\n[\s\S]*?\n"@)/)
    .map((part, i) => {
      if (i % 2 === 0) return plain(part)
      const body = part.slice(part.indexOf('\n') + 1, part.lastIndexOf('\n'))
      return part[1] === "'" ? `'${body.replaceAll("'", "'\\''")}'` : `"${plain(body).replace(/(?<!\\)"/g, '\\"')}"`
    })
    .join('')
}

// Both terminals run PowerShell on Windows, so there their command is read as PowerShell's.
export const judgedInput = (tool: string, input: Record<string, unknown>, windows: boolean): Record<string, unknown> =>
  windows && TERMINALS.includes(tool) && typeof input.command === 'string' ? { ...input, command: psText(input.command) } : input

// The command a shell tool runs, or undefined for any other tool. Every shell counts for every rule, Monitor's script too.
export function shellCommand(tool: string, input: Record<string, unknown>): string | undefined {
  if (!isShellTool(tool)) return undefined
  const c = typeof input.command === 'string' ? input.command : ''
  return tool === 'PowerShell' ? psText(c) : c
}

// What a tool call says, as text a rule can read: the command, the new file text, the agent's prompt, else the input as JSON.
export function callText(tool: string, input: Record<string, unknown>): string {
  const s = (k: string) => (typeof input[k] === 'string' ? (input[k] as string) : '')
  const text = shellCommand(tool, input) ?? (tool === 'Edit' ? s('new_string') : tool === 'Write' ? s('content') : tool === 'Agent' ? `${s('description')}\n${s('prompt')}` : JSON.stringify(input))
  return text.slice(0, 20000)
}

// A custom rule's tool field: "Edit|Write", or "*" for any tool. "Bash" covers PowerShell and the terminals too: all are shells.
export const toolMatches = (spec: string, tool: string) => spec === '*' || spec.split('|').some(t => t.trim() === tool || (t.trim() === 'Bash' && isShellTool(tool)))

export function customHit(r: CustomRule, tool: string, input: Record<string, unknown>): boolean {
  if (!toolMatches(r.tool, tool)) return false
  try {
    return new RegExp(r.match, 'i').test(callText(tool, input).slice(0, MATCH_CHARS))
  } catch {
    return false
  }
}

// Every string an input holds, however deep (a message's blocks, a document's payload). A loop: a throw here would let the call through.
function stringsIn(input: unknown): string[] {
  const out: string[] = []
  const left = [input]
  while (left.length > 0) {
    const v = left.pop()
    if (typeof v === 'string') out.push(v)
    else if (typeof v === 'object' && v !== null) for (const x of Object.values(v).reverse()) left.push(x)
  }
  return out
}

// gh pr, issue or release commands carry a title, body or notes.
const GH_POST = /\bgh\s+(pr|issue|release)\b/
// An MCP tool that sends or posts, judged by its action (the name after the last `__`), so get_posts or list_messages do not count.
const OUTWARD_ACTION = /^(send|post|reply|publish|comment|add_comment|create_(issue|pull|page|comment|post|message))/i
export const isOutwardTool = (tool: string) => tool.startsWith('mcp__') && OUTWARD_ACTION.test(tool.slice(tool.lastIndexOf('__') + 2))

// no-em-dashes: what a call writes or sends: file text (Edit, Write, MultiEdit, NotebookEdit), a commit message, a gh post or an
// outward MCP post. Any other shell command is left alone.
export const hasEmDash = (tool: string, input: Record<string, unknown>) => {
  const dash = String.fromCharCode(0x2014)
  const shell = shellCommand(tool, input)
  if (shell !== undefined) return shell.includes(dash) && (GH_POST.test(shell) || isGitCommit(shell))
  return (outwardText(tool, input) ?? '').includes(dash)
}

// D59: the prose a call writes or sends, and where: a prose file's new text, a git commit (its message is in the command), a
// gh pr, issue or release command (title, body, notes), or an outward post through an MCP tool. Code files are left alone.
export function proseTarget(tool: string, input: Record<string, unknown>): { text: string; where: string } | undefined {
  const shell = shellCommand(tool, input)
  if (shell !== undefined) {
    if (GH_POST.test(shell)) return { text: shell, where: 'a GitHub post' }
    if (isGitCommit(shell)) return { text: shell, where: 'a commit message' }
    return undefined
  }
  if (tool === 'Edit' || tool === 'Write' || tool === 'MultiEdit') {
    const path = norm(String(input.file_path ?? ''))
    return isProseFile(path) ? { text: outwardText(tool, input) ?? '', where: path.split('/').pop() ?? path } : undefined
  }
  if (isOutwardTool(tool)) return { text: stringsIn(input).join('\n'), where: 'an outward post' }
  return undefined
}

// lean-gate-first and wp-skills-for-wp-code: a skill call names the skill in `skill`. The session-start hook prints the lean-gate
// routing card under LEAN_MARKER (D28), which counts as a load too.
// The lean-gate skill itself (lean-gate:ponytail and the other bundled skills do not count).
export const isLeanSkill = (name: string) => /^lean-gate(:lean-gate)?$/i.test(name.trim())
export const LEAN_MARKER = '[lean-gate skill loaded at session start]'
export const isWpSkill = (name: string) => /^wp-|wordpress|woocommerce/i.test(name.split(':').pop() ?? name)

// D8: the calls the mandatory gate holds until the skill is loaded and the folder is registered with a mode. Reads stay free.
export const GATED_TOOLS = new Set(['Write', 'Edit', 'MultiEdit', 'NotebookEdit', 'Agent', 'Task'])
// A delegated run, however the program is spelled: `lean-gate delegate run` or `opencode run` (opencode-ai, opencode-cli, quoted).
export const isDelegation = (cmd: string) =>
  walk(cmd, '', '').some(({ n, a }) => {
    const l = leanArgs(n, a)
    // 4.0 P4: `job run` and `job stage` send a job to a helper through `delegate run`.
    if (l !== undefined) return (l[0] === 'delegate' && l[1] === 'run') || (l[0] === 'job' && (l[1] === 'run' || l[1] === 'stage'))
    return ['opencode', 'opencode-ai', 'opencode-cli'].includes(n) && a.find(x => !x.v.startsWith('-'))?.v === 'run'
  })

// The plugin's CLI as node is given it: .../core/cli.mjs, or a bare cli.mjs run from inside core/. Another program's cli.mjs is not it.
const isLeanCli = (v: string) => /^(\.\/+)?cli\.mjs$/i.test(norm(v)) || resolveDir('/', v).toLowerCase().endsWith('/core/cli.mjs')

// The lean-gate arguments of a segment that runs lean-gate, however it is spelled: `lean-gate`, a path to it (quoted, backslashes,
// .cmd, any case), `bash <path>/lean-gate` or `node <path>/core/cli.mjs`, with options before the script (`node -r a.js core/cli.mjs`,
// `bash -o pipefail bin/lean-gate`); undefined for any other program.
// shortcut: the script is the first argument that names lean-gate, since an option's value (`-r a.js`, `--stack-size 2000`) cannot be
// told from it by position; an option value that is also named core/cli.mjs hides the real one, upgrade with a table of node's options.
export function leanArgs(n: string, a: Tok[]): string[] | undefined {
  if (n === 'lean-gate') return a.map(x => x.v)
  if (!['bash', 'sh', 'zsh', 'dash', 'node'].includes(n)) return undefined
  const k = a.findIndex(x => progName(x.v) === 'lean-gate' || (n === 'node' && isLeanCli(x.v)))
  return k < 0 ? undefined : a.slice(k + 1).map(x => x.v)
}
// The same behind a launcher exe() does not know or whose options take values (`timeout -k 5 10 lean-gate`, `xargs lean-gate`,
// `find -exec lean-gate`, `. bin/lean-gate`, `Start-Process lean-gate -ArgumentList "mode use x"`).
function launchedLean(a: Tok[]): string[] | undefined {
  const k = a.findIndex(x => progName(x.v) === 'lean-gate' || isLeanCli(x.v))
  return k < 0 ? undefined : a.slice(k + 1).flatMap(x => x.v.split(/[\s,]+/)).filter(v => v !== '' && !/^-(argumentlist|args)$/i.test(v))
}

// The walk's read-only helpers (lean-gate release plan, targets, ...): everything else under `release` is the walk itself.
const RELEASE_HELPERS = new Set(['plan', 'targets', 'requires', 'version', 'changelog', 'findings', 'deps', 'review-plan'])

// D65 G4: what only the owner decides, refused to Claude: registering a folder, mapping folders to modes, the machine setup,
// approving models, confirming tools, the migration, changing a setting or a mode by command, answering a request, and editing the
// files that hold them. The dry runs, --help and the read-only forms pass. Answers what it is, never the command.
export const ANSWERING = 'answering a request'
function ownerVerb(a: string[]): string | undefined {
  // Help is asked for as the last word of a bare command; anywhere else it is a value (`request decline <id> --why -h`). vendor retire
  // has no help: it does its work whatever follows.
  if (a.length <= 3 && a[0] !== 'vendor' && /^(--help|-h)$/.test(a[a.length - 1] ?? '') && !a.some(v => /^--(yes|apply|undo|web)$/.test(v))) return undefined
  const [s0 = '', s1 = '', s2 = ''] = a
  const yes = a.includes('--yes')
  if (s0 === 'vendor' && s1 === 'retire') return 'switching a plugin off in the Claude settings'
  if (s0 === 'sync' && s1 === 'init') return 'taking the settings of a settings repo'
  if (s0 === 'request' && (s1 === 'approve' || s1 === 'decline')) return ANSWERING
  if (s0 === 'project' && s1 === 'setup' && yes) return 'registering a folder'
  if (s0 === 'project' && s1 === 'unregister' && yes) return 'unregistering a folder'
  if (s0 === 'setup' && yes) return 'the machine setup'
  if (s0 === 'mode' && ['use', 'forget', 'edit', 'reset'].includes(s1)) return 'changing a mode or its folders'
  if (s0 === 'scan' && (['approve', 'revoke', 'demote'].includes(s1) || (s1 === 'tools' && s2 === 'confirm'))) return s1 === 'tools' ? 'confirming tools' : 'approving models'
  if (s0 === 'settings' && (s1 === 'set' || a.includes('--web'))) return 'changing settings'
  if (s0 === 'migrate' && (a.includes('--apply') || a.includes('--undo'))) return 'the migration'
  if (s0 === 'move-to-vault' && (a.includes('--apply') || a.includes('--undo'))) return 'moving settings into _lean'
  if (s0 === 'project' && s1 === 'links' && a.includes('--apply')) return 'linking a skill set into a project'
  if (s0 === 'health' && (s1 === 'fix' || s1 === 'housekeeping')) return 'a health fix (it archives and removes files under the Claude folder)'
  return undefined
}
// Windows reaches the same file through `name.json.`, `name.json ` and `name.json::$DATA`.
const plainName = (p: string) => (norm(p).split('/').pop() ?? '').replace(/:.*$/, '').replace(/[. ]+$/, '').toLowerCase()
const OWNER_FILES: Record<string, string> = { 'lean-projects.json': 'the project registry', 'lean-gate.json': 'the global settings', 'lean-good.json': 'the last good settings', 'machine.json': 'the machine scan', 'setup-done': 'the machine setup mark', 'migrated-3.0': 'the migration mark' }
// shortcut: machine.json counts anywhere by name; a project's own machine.json edit is refused too, which is rare.
// 4.0 D28: everything under a `_lean/` folder is the owner's; agents propose changes as a request. Windows reaches the same folder
// through `_lean.`, `_lean `, `_lean::$INDEX_ALLOCATION` (any stream suffix after a colon) and the drive-relative `C:_lean`.
const LEAN_PATH = /(^|[/:])_lean[. ]*(:|\/|$)/i
const LEAN_NAME = 'the _lean settings folder'
// The lean-gate plugin of any vault, whatever its settings folder is called: Obsidian runs that code and the programs its data.json
// names, so a write there would be a way around every other rule.
const PLUGIN_PATH = /(^|[/:])(\.[^/]+|obsidi~\d+)\/plugins[. ]*(:[^/]*)?\/(lean-gate|lean-g~\d+)[. ]*(:|\/|$)/i
const PLUGIN_NAME = 'the lean-gate plugin in Obsidian (the owner installs a build: copy main.js, manifest.json and styles.css from obsidian/ into that folder, then turn the plugin off and on)'
const ownerFolder = (p: string): string | undefined => (LEAN_PATH.test(p) ? LEAN_NAME : PLUGIN_PATH.test(resolveDir('', p)) ? PLUGIN_NAME : undefined)
// Windows' short names of those files (LEAN-G~1.JSO) reach them too.
const SHORT_NAME = /^(lean-[gp]|machin|setup-|migrat)~\d+(\.\w*)?$/
const ownerFile = (p: string): string | undefined => {
  const s = p.replace(/^:(?:\([^)]*\)|[/!^])*/, '')
  return OWNER_FILES[plainName(s)] ?? (SHORT_NAME.test(plainName(s)) ? 'a lean-gate settings file, by its short name' : undefined) ?? ownerFolder(norm(s).replace(/^["']|["']$/g, ''))
}
// The value glued to an option (`--output=x`, `-ox`), or the word itself.
const optionValue = (v: string) => {
  const eq = /^--?[\w-]+[=:](.*)$/.exec(v)
  if (eq) return eq[1] ?? ''
  return /^-\w/.test(v) && !v.startsWith('--') ? v.slice(2) : v
}
// The value glued after several short flags (`curl -so<file>`, `tar -xC<folder>`): which letter takes it is each program's own,
// so every tail counts. shortcut: after at most 12 flags; more are not typed.
const tails = (v: string) => {
  const run = Math.min(/^-[A-Za-z0-9]+/.exec(v)?.[0].length ?? 0, 13)
  return Array.from({ length: Math.max(run - 2, 0) }, (_, i) => v.slice(i + 3))
}
// A PowerShell list (`a.md,b/x.md`) and a brace list (`{a,b}/x`) name each of their parts.
const namedOwnerFile = (v: string) => ownerFile(v) ?? [optionValue(v), ...tails(v)].map(ownerFile).find(x => x !== undefined) ?? (/^[^\s,]*,\S*$/.test(v) ? v.split(/[,{}]+/).map(ownerFile).find(x => x !== undefined) : undefined)
// Instruction files and memory notes hold hosts, IPs and private rules: reading them stays on this PC, so delegate-more never counts them.
export function readsPrivateInstructions(tool: string, input: Record<string, unknown>): boolean {
  const match = (value: unknown): boolean => {
    if (typeof value !== 'string' || value === '') return false
    const path = norm(value)
    if (/(^|\/)\.\.(\/|$)/.test(path)) return false
    return /(^|\/)(CLAUDE|AGENTS)(\.local)?\.md$/i.test(path)
      || /(^|\/)\.claude\/lean-gate\/(rules|memory)(\/|$)/i.test(path)
      || /(^|\/)\.claude\/projects\/[^/]+\/memory(\/|$)/i.test(path)
  }
  if (tool === 'Read') return match(input.file_path)
  if (tool === 'Grep') return match(input.path)
  if (tool !== 'Glob') return false
  const pattern = input.pattern
  return match(input.path) || (typeof pattern === 'string' && /^(?:\/|~|[a-zA-Z]:)/.test(pattern) && match(pattern))
}

// E5: reading, listing and searching the owner's files always passes. These programs only read; `writes` names the options with
// which some of them write or run something.
const READERS = new Set([
  'cat', 'head', 'tail', 'less', 'more', 'grep', 'rg', 'jq', 'wc', 'type', 'ls', 'stat', 'diff', 'test', '[', '[[', 'findstr', 'find', 'tree', 'dir', 'du', 'file',
  'realpath', 'readlink', 'basename', 'dirname', 'md5sum', 'sha1sum', 'sha256sum', 'od', 'hexdump', 'base64', 'strings', 'sort', 'uniq', 'cut', 'tr', 'nl', 'tac', 'rev',
  'fold', 'paste', 'join', 'column', 'comm', 'cmp', 'where', 'clip', 'egrep', 'fgrep', 'cksum', 'xxd', 'which', 'date', 'seq', 'cygpath', 'mapfile', 'readarray',
  // PowerShell.
  'get-content', 'gc', 'get-childitem', 'gci', 'get-item', 'gi', 'test-path', 'resolve-path', 'split-path', 'join-path', 'select-string', 'sls', 'get-filehash',
  'get-member', 'gm', 'compare-object', 'write-output', 'write-host', 'where-object', '?', 'select-object', 'select', 'sort-object', 'measure-object', 'measure',
  'group-object', 'format-table', 'ft', 'format-list', 'fl', 'format-wide', 'out-string', 'out-host', 'out-null', 'convertto-json', 'convertfrom-json', 'convertfrom-csv', '@',
  // Shell words that write no file themselves.
  'echo', 'printf', 'pwd', 'true', 'false', 'read', 'sleep', 'set', 'shift', 'export', 'local', 'declare', 'readonly', 'exit', 'return', 'break', 'continue', 'for', 'done', 'fi', 'esac',
])
const writes = (n: string, v: string[]) =>
  (n === 'find' && v.some(x => /^-(delete|exec|execdir|ok|okdir|fprint0?|fprintf|fls)$/.test(x))) ||
  // The output letter may stand anywhere among the flags, its value glued or next; a long name may be shortened.
  (n === 'tree' && v.some(x => /^-[a-zA-Z]*o|^--output/.test(x))) ||
  (n === 'sort' && v.some(x => /^-[bdfghiMnRrVcCmsuz]*o|^--(o|co)/.test(x))) ||
  (n === 'base64' && v.some(x => /^-[a-zA-Z]*o|^--o/.test(x))) ||
  ((n === 'uniq' || n === 'xxd') && v.filter(x => !x.startsWith('-')).length > 1) ||
  (n === 'rg' && v.some(x => /^--(pre|hostname-bin)($|=)/.test(x))) ||
  (n === 'less' && v.some(x => /^-[aABcCdeEfFgGiIJKLmMnNqQrRsSuUVwWX~?]*[oO]/.test(x) || /^--lo/i.test(x)))
// awk writes through a redirect or a pipe in print, system() or a command piped into getline; a script from a file is unknown.
const AWK = new Set(['awk', 'gawk', 'mawk', 'nawk'])
const awkWrites = (v: string[]) => v.some(x => /^-[ifElopd]|^--(file|include|exec|load|pretty-print|profile|dump-variables)/.test(x) || /\bprintf?\b[^;{}\n]*[>|]|\bsystem\s*\(|\|\s*getline|\|&|@(load|include)\b/.test(x))
// The program xargs runs, its own options and their values skipped (none: it echoes), and any xargs it runs.
function xargsProgram(a: Tok[]): Tok[] {
  let i = 0
  while (a[i]?.v.startsWith('-') || a[i]?.v === 'xargs') i += /^-[InPLEdas]$/.test(a[i]?.v ?? '') ? 2 : 1
  return a.slice(i)
}
// True when the program only reads; xargs counts as what it runs, and sed with read-only options only.
function onlyReads(n: string, a: Tok[]): boolean {
  if (n === 'xargs') {
    const run = exe(xargsProgram(a))
    return run.length === 0 || onlyReads(progName(run[0]?.v ?? ''), run.slice(1))
  }
  if (n === 'sed') return sedFiles(a) !== undefined
  const v = a.map(x => x.v)
  if (AWK.has(n)) return !awkWrites(v)
  // ForEach-Object runs its script block (its commands are judged on their own) or a member (`% Delete`).
  if (n === '%' || n === 'foreach-object' || n === 'foreach') return a.length === 0
  return READERS.has(n) && !writes(n, v)
}
// PowerShell's `$x = <command>` and `foreach ($x in <command>)` run the command; a literal value is listed, as by echo.
const PS_ASSIGN = /^\$[\w:]+(=(.*))?$/
function assignedCommand(t: Tok[]): Tok[] {
  const m = PS_ASSIGN.exec(t[0]?.v ?? '')
  if (m === null) return t
  const glued = m[2] !== undefined && m[2] !== '' ? [{ v: m[2], q: t[0]?.q ?? false }, ...t.slice(1)] : undefined
  const rest = glued ?? (m[1] !== undefined ? t.slice(1) : t[1]?.v === '=' || t[1]?.v.toLowerCase() === 'in' ? t.slice(2) : undefined)
  if (rest === undefined) return t
  return rest[0]?.q === true ? [{ v: 'echo', q: false }, ...rest] : exe(rest)
}
// A segment that keeps names in a variable: bash `x=$(...)` or PowerShell `$x = ...`.
const keeps = (s: Tok[]) => (/^[A-Za-z_]\w*=/.test(s[0]?.v ?? '') && exe(s).length === 0) || assignedCommand(s) !== s
// A PowerShell expression on a variable or a member (`$_.Name -eq 'x'`, `(...).Count`) runs no program; a method call can.
const PS_VALUE = /^\$[\w:?^]*(\.\w+)*(\[\d+\])?$|^(\.\w+)+$/
const PS_OPERATOR = /^-[ci]?(eq|ne|gt|ge|lt|le|like|notlike|match|notmatch|contains|notcontains|in|notin|is|isnot|and|or|join|split|replace|f)$/i
const isExpression = (t: Tok[], command: string) => PS_VALUE.test(t[0]?.v ?? '') && (t.length === 1 || PS_OPERATOR.test(t[1]?.v ?? '')) && !/(\.|::)\w+\s*\(/.test(command)

// Git subcommands that do not change files in the work tree: reads, index-only operations and object checks.
const GIT_READERS = new Set(['status', 'log', 'show', 'diff', 'grep', 'ls-files', 'ls-tree', 'rev-parse', 'blame', 'cat-file', 'shortlog', 'describe', 'rev-list', 'whatchanged', 'add', 'commit', 'check-ignore', 'check-attr', 'hash-object'])
const gitReads = (a: Tok[]) => {
  const g = gitSub(a, '', '')
  return GIT_READERS.has(g.sub) || (g.sub === 'stash' && ['show', 'list'].includes(g.rest[0] ?? ''))
}

// The script a sed command is handed, whatever its other options (several -e are lines of one script), and whether it is read
// from stdin (`-f -`).
function sedScripts(a: { v: string }[]): { script: string; stdin: boolean } {
  const scripts: string[] = []
  const operands: string[] = []
  let named = false
  let stdin = false
  const take = (value: string | undefined, file: boolean) => {
    named = true
    if (value === undefined) return
    if (!file) scripts.push(value)
    else if (value === '-' || value === '/dev/stdin') stdin = true
  }
  for (let i = 0; i < a.length; i++) {
    const v = a[i]?.v ?? ''
    // A long name may be shortened: --e for --expression, --f for --file.
    const [, name = '', value] = /^--([a-z-]+)(?:=([\s\S]*))?$/.exec(v) ?? []
    if (name !== '') {
      if ('expression'.startsWith(name) || 'file'.startsWith(name)) take(value ?? a[++i]?.v, 'file'.startsWith(name))
      else if (value === undefined && 'line-length'.startsWith(name)) i++
    } else if (/^-./.test(v)) {
      // The first flag that takes a value takes the rest of the word: e and f a script, l a number, i and I a suffix.
      const [, flag, rest] = /^-[a-zA-Z]*?([efliI])([\s\S]*)$/.exec(v) ?? []
      if (flag === 'e' || flag === 'f') take(rest || a[++i]?.v, flag === 'f')
      else if (flag === 'l' && !rest) i++
    } else operands.push(v)
  }
  // Without -e or -f the first operand is the script; after BSD's `-i ''` it is the second.
  if (!named) scripts.push(...operands.slice(0, operands[0] === '' ? 2 : 1))
  return { script: scripts.join('\n'), stdin }
}

// The files a sed script writes (`w`, `W`, the w flag of `s`), and whether it runs a command (`e`, the e flag) or holds what this
// cannot follow, which counts the same. A file name runs to the end of its line.
function sedScript(s: string): { writes: string[]; runs: boolean } {
  const writes: string[] = []
  let runs = false
  let i = 0
  const at = (re: RegExp) => {
    re.lastIndex = i
    const m = re.exec(s)
    if (m !== null) i = re.lastIndex
    return m?.[0]
  }
  // Past the next `mark` no backslash escapes; in a pattern, one inside brackets does not end it.
  const past = (mark: string, pattern: boolean) => {
    while (i < s.length) {
      if (s[i] === mark) {
        i++
        return true
      }
      if (s[i] === '\\') i += 2
      else if (!pattern || s[i] !== '[') i++
      else if (at(/\[\^?\]?(?:\[:[a-z]*:\]|\[\.[^\n\]]{0,40}\.\]|\[=[^\n\]]{0,40}=\]|[^\]\n])*\]/y) === undefined) return false
    }
    return false
  }
  // A line number, `$`, /pattern/ or \cpatternc; none is fine too.
  const address = () => {
    if (at(/\d+(?:~\d+)?|\$|[+~]\d+/y) !== undefined || (s[i] !== '/' && s[i] !== '\\')) return true
    const mark = s[i] === '/' ? '/' : (s[++i] ?? '')
    i++
    if (mark === '' || !past(mark, true)) return false
    at(/(?:[ \t]*[IM])*/y)
    return true
  }
  for (;;) {
    at(/[\s;{}]*/y)
    if (i >= s.length) return { writes, runs }
    if (s[i] === '#') {
      at(/[^\n]*/y)
      continue
    }
    if (!address() || (at(/\s*,\s*/y) !== undefined && !address())) break
    at(/[\s!]*/y)
    const c = s[i++] ?? '?'
    if (c === '{' || c === '}') continue
    if (c === 's' || c === 'y') {
      const mark = s[i++] ?? '\n'
      if (mark === '\\' || mark === '\n' || !past(mark, c === 's') || !past(mark, false)) break
      // GNU sed lets blanks stand among the flags.
      if (c === 's' && at(/(?:[ \t]*[0-9egpimIM])*[ \t]*/y)?.includes('e') === true) runs = true
      if (c === 's' && s[i] === 'w') {
        i++
        writes.push((at(/[^\n]*/y) ?? '').trim())
      }
    } else if (c === 'w' || c === 'W') writes.push((at(/[^\n]*/y) ?? '').trim())
    else if (c === 'e') {
      // Its command is the rest of the line; the script goes on after it.
      runs = true
      at(/[^\n]*/y)
    } else if (c === 'r' || c === 'R') at(/[^\n]*/y)
    else if ('aic'.includes(c)) at(/(?:\\[\s\S]|[^\\\n])*/y)
    // A label ends at a blank too, and what follows may be a command.
    else if (':btTv'.includes(c)) {
      at(/[ \t]*[^;\s]*/y)
      continue
    } else if ('qQlL'.includes(c)) at(/[ \t]*\d*/y)
    else if (!'=dDgGhHnNpPxzF'.includes(c)) break
    // Only a separator, a closing brace or a comment may follow.
    if (at(/[ \t]*(?=$|[;\n}#])/y) === undefined) break
  }
  return { writes, runs: true }
}
// The programs a segment runs: its own and, behind xargs or find -exec, what those start. find's words are cut at each -exec, so
// a find that a find starts is covered in one pass (recursion would grow without bound on a crafted command).
function programs(n: string, a: Tok[]): [string, Tok[]][] {
  const run = (words: Tok[]): [string, Tok[]] => {
    const t = exe(words)
    return [progName(t[0]?.v ?? ''), t.slice(1)]
  }
  const own: [string, Tok[]][] = n === 'xargs' ? [[n, a], run(xargsProgram(a))] : [[n, a]]
  const [last, words] = own[own.length - 1] as [string, Tok[]]
  if (last !== 'find') return own
  const clauses: Tok[][] = []
  for (const x of words) {
    if (/^-(exec|execdir|ok|okdir)$/.test(x.v)) clauses.push([])
    else clauses[clauses.length - 1]?.push(x)
  }
  return [...own, ...clauses.map(run).flatMap(p => (p[0] === 'xargs' ? [p, run(xargsProgram(p[1]))] : [p]))]
}
// What a program writes through an argument rather than a redirect: a sed script's `w` files, dd's `of=`. Judged where it lands.
const writtenBy = (n: string, a: Tok[]): string[] =>
  programs(n, a).flatMap(([p, words]) => (p === 'dd' ? words.flatMap(x => /^of=([\s\S]*)$/.exec(x.v)?.[1] ?? []) : p === 'sed' ? sedScript(sedScripts(words).script).writes : []))

// Only known read-only sed options pass; a script that names an owner file or can run a shell command (e) counts as a write. Where
// its `w` files land is judged by writtenBy.
const sedFiles = (a: { v: string }[]): string[] | undefined => {
  const scripts: string[] = []
  const files: string[] = []
  let scripted = false
  for (let i = 0; i < a.length; i++) {
    const v = a[i]?.v ?? ''
    if (v === '-') {
      files.push(v)
      continue
    }
    if (v.startsWith('-')) {
      if (/^-[nErsuz]+$/.test(v)) continue
      let match = /^-[nErsuz]*e$/.exec(v)
      if (match) {
        const script = a[++i]?.v
        if (script === undefined) return undefined
        scripts.push(script)
        scripted = true
        continue
      }
      match = /^-[nErsuz]*e(.+)$/s.exec(v)
      if (match) {
        scripts.push(match[1] ?? '')
        scripted = true
        continue
      }
      if (['--quiet', '--silent', '--regexp-extended', '--separate', '--null-data', '--posix', '--debug'].includes(v)) continue
      if (v === '--expression') {
        const script = a[++i]?.v
        if (script === undefined) return undefined
        scripts.push(script)
        scripted = true
        continue
      }
      if (v.startsWith('--expression=')) {
        scripts.push(v.slice('--expression='.length))
        scripted = true
        continue
      }
      return undefined
    }
    if (!scripted) {
      scripts.push(v)
      scripted = true
    } else files.push(v)
  }
  const namesOwnerFile = scripts.some(script => Object.keys(OWNER_FILES).some(f => script.toLowerCase().includes(f.toLowerCase())))
  return namesOwnerFile || sedScript(scripts.join('\n')).runs ? undefined : files
}

// The targets of the redirects in a command text, as typed: `> f`, `>> f`, `2> f`, `&> f`, `>& f`, `>| f`. `2>&1` and `>&-` name no file.
const redirectTargets = (text: string): string[] =>
  [...text.slice(0, MATCH_CHARS).matchAll(/(?:^|[^>])>{1,2}(?:[|&](?![\d-]))?\s*["']?([^\s"';&|<>]{1,400})/g)].map(m => m[1] ?? '')
// The files a segment's redirects write: a `>` inside quotes is text (`grep "a > b"`); the target is the rest of the word, or the
// next word whole, spaces kept (`> "E:/a b/x"`).
function redirects(seg: Tok[]): string[] {
  return seg.flatMap((t, i) =>
    [...(t.m ?? t.v).matchAll(/>{1,2}[|&]?/g)].flatMap(m => {
      const end = m.index + m[0].length
      if (m[0].endsWith('&') && /^[\d-]/.test(t.v.slice(end))) return []
      const target = t.v.slice(end) || seg[i + 1]?.v
      return target === undefined ? [] : [target]
    })
  )
}

// A segment's words without its redirects and the names they lead to.
const REDIRECT = /[<>]/
const withoutRedirects = (seg: Tok[]): Tok[] => seg.filter((t, i) => !REDIRECT.test(t.m ?? t.v) && !/[<>][|&]?$/.test(seg[i - 1]?.m ?? seg[i - 1]?.v ?? ''))

// A script run by an interpreter may not even name the settings (`node -e "...'_lean/x'..."`), unless readFolders proves the whole
// command only reads.
const INTERPRETERS_OF_CODE = new Set(['node', 'nodejs', 'deno', 'bun', 'python', 'python3', 'py', 'php', 'ruby', 'perl'])
const CODE_NAMES = /(^|[^\w-])_lean([/\\'"]|$)|(^|[^.\w-])(lean-(?:good|gate|projects)\.json)|[/\\'"]plugins['"]?[/\\,\s]+['"]?lean-gate([/\\'"]|$)/i
// What the code names of the owner's, so the stop says that and not always the _lean folder.
const codeName = (text: string): string | undefined => {
  const m = CODE_NAMES.exec(text)
  if (m === null) return undefined
  return m[4] !== undefined ? OWNER_FILES[m[4].toLowerCase()] : /_lean/i.test(m[0]) ? LEAN_NAME : PLUGIN_NAME
}
// The bodies of a command's heredocs.
const heredocBodies = (command: string) => [...command.matchAll(/<<-?[ \t]*(['"]?)\\?([\w.-]+)\1[^\n]*\n([\s\S]*?)(?:\n[ \t]*\2(?=\s|$)|$)/g)].map(m => m[3] ?? '').join('\n')
// The vault documents code names (E6): a quoted string or a `name=value` word that is a path to one of the two, from `dir`.
// shortcut: a path built from pieces, or longer than 400 characters, is not followed.
const codeDocs = (text: string, dir: string, home: string) =>
  [...text.matchAll(/(['"])([^'"\n]{0,400})\1|=([^\s'"=]{1,400})/g)].flatMap(m => {
    const v = m[2] ?? m[3] ?? ''
    const d = /\.md/i.test(v) ? vaultDoc(resolveDir(dir, v.replace(/^[\s<>+|]+/, '').replace(/\\+/g, '/'), home)) : undefined
    return d === undefined ? [] : [d]
  })
// True for an interpreter or a sed that takes its script from stdin: no script file and no code among its arguments, or `-`.
function readsScript(seg: Tok[]): boolean {
  const [p, ...a] = withoutRedirects(exe(seg))
  const n = progName(p?.v ?? '')
  if (n === 'sed') return sedScripts(a).stdin
  if (!INTERPRETERS_OF_CODE.has(n)) return false
  // python's -W and -X take the next word.
  const k = a.findIndex((x, i) => !x.v.startsWith('-') && !/^-[WX]$/.test(a[i - 1]?.v ?? ''))
  return k < 0 || a.slice(0, k).some(x => x.v === '-')
}
// `cp _lean/x ../copy.md` only reads what it copies. Every place the copies may land (the last name, or inside it when it is a folder);
// undefined for another program, or a copy with options or a target that cannot be read here.
function copyTargets(n: string, all: Tok[], dir: string, home: string): string[] | undefined {
  const a = withoutRedirects(all)
  const names = a.filter(x => !x.v.startsWith('-')).map(x => x.v)
  const last = names.pop()
  if (n !== 'cp' || last === undefined || names.length === 0 || /[$*?`]/.test(last) || a.some(x => x.v.startsWith('-') && !/^-[rRfpavn]+$/.test(x.v))) return undefined
  const to = resolveDir(dir, last, home)
  return [to, ...names.map(v => `${to}/${baseName(v)}`)]
}
// A heredoc that only becomes a file's or a message's text (`cat > x.ts <<'EOF'`, `git commit -F - <<'EOF'`) is data: without its
// body here. One fed to a shell or another program, piped on, or with an unquoted mark (its $(...) runs) stays.
function withoutText(command: string): string {
  if (!/<<(?!<)/.test(command)) return command
  const lines = command.split('\n')
  const out: string[] = []
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] ?? ''
    const m = /<<-?\s*(['"])([\w.-]+)\1([^|]*)$/.exec(line)
    const n = m === null ? '' : progName(exe(segments(line.slice(0, m.index)).pop() ?? [])[0]?.v ?? '')
    const data = m !== null && ['cat', 'tee', 'git', 'gh'].includes(n)
    out.push(data ? `${line.slice(0, m.index)}${m[3]}` : line)
    while (data && ++i < lines.length && lines[i]?.trim() !== m[2]);
  }
  return out.join('\n')
}

// The vault's PROJECTS.md and RULES.md (E6), by path: the folder they are in and which of the two.
export function vaultDoc(path: string): { dir: string; doc: 'PROJECTS.md' | 'RULES.md' } | undefined {
  const parts = norm(path).replace(/\/+$/, '').split('/')
  const name = plainName(parts[parts.length - 1] ?? '')
  // The global rule files (~/.claude/lean-gate/rules/<name>.md) are read as a RULES.md is.
  const doc = name === 'projects.md' ? 'PROJECTS.md' : name === 'rules.md' || /(^|\/)lean-gate\/rules\/[^/]+\.md$/i.test(parts.join('/')) ? 'RULES.md' : undefined
  return doc === undefined ? undefined : { dir: parts.slice(0, -1).join('/'), doc }
}
const docsIn = (seg: Tok[], dir: string, home: string) => {
  // `cp x/RULES.md <folder>` names the document in that folder too.
  const names = withoutRedirects(seg)
  const last = names[names.length - 1]
  const into = resolveDir(dir, last?.v ?? '', home)
  return seg.flatMap(x =>
    [x.v, optionValue(x.v), ...tails(x.v)].flatMap(v => {
      const d = vaultDoc(resolveDir(dir, v, home))
      return d === undefined ? [] : last === undefined || x === last || !names.includes(x) ? [d] : [d, { dir: into, doc: d.doc }]
    })
  )
}
// The folders of every PROJECTS.md or RULES.md a shell command names, so the caller can check which of them are vaults.
export const docFolders = (command: string, cwd: string, home = ''): string[] => [
  // And of those that code in the command names, from each folder it runs in.
  ...new Set([
    ...walk(command, cwd, home).flatMap(s => [...docsIn(s.seg, s.dir, home), ...[...redirects(s.seg), ...writtenBy(s.n, s.a)].flatMap(t => vaultDoc(resolveDir(s.dir, t, home)) ?? [])]),
    ...[...new Set([cwd, ...walk(command, cwd, home).map(s => s.dir)])].flatMap(d => codeDocs(command, d, home)),
  ].map(d => d.dir)),
]

// Driving Obsidian from outside, to answer or change something there in the owner's place, is the owner's too. A command check
// sees only the command: what a script file does, a click by coordinates and a write the plugin itself makes after such a click
// are not seen, so this stops the direct ways only (docs/MANUAL.md).
export const DRIVING = 'driving Obsidian to answer or change something there'
const OBSIDIAN_CLI = /\bobsidian(\.exe|\.com)?["']?(\s+[\w:.-]+=\S*)*\s+(eval|command|dev:cdp)\b/i
const DEBUG_PORT = /Runtime\.(evaluate|callFunctionOn)|Input\.dispatch\w*Event|webSocketDebuggerUrl|connectOverCDP|\/json\/(list|version)\b|devtools\/(page|browser)\//i
const drivesObsidian = (text: string) =>
  (/\bobs\.mjs\b/i.test(text) && /\beval\b/.test(text)) || OBSIDIAN_CLI.test(text) || (DEBUG_PORT.test(text) && /obsidian|app\.plugins|lgc-|lean-gate/i.test(text))
// The owner's actions by name (approve, decline, allow a site, move to vault, a CLI change), or a change made to a control.
const OWNERS_ACTION = /\bapprove(?!d)|\bdecline(?!d)|\bdeclined:|\ballow(?!ed)|move-?to-?vault|move:apply|saveSettings|\.cli\s*\([^)]*['"](set|use|edit|reset|forget|revoke|demote|confirm|--apply|--undo|--yes)['"]/i
const CONTROL = /lean-gate-actions|lgc-card|mod-cta|data-key|\.lg-(?!tab)[\w-]+/
const CHANGES = /\.click\s*\(|dispatchEvent|\.checked\s*=(?!=)|\.value\s*=(?!=)/
// Programs that can reach the window; a command without one drives nothing, whatever it names (writing a script file, say).
const DRIVERS = /^(node|bun|deno|python3?|py|curl|wscat|websocat|powershell|pwsh|obs|obsidian.*)$|^\$/
const LOOKS = new Set(['grep', 'rg', 'findstr', 'select-string', 'sls', 'cat', 'head', 'tail', 'less', 'more', 'ls', 'dir', 'find', 'tree', 'get-content', 'gc', 'get-childitem', 'gci', 'sed', 'wc', 'diff'])
function drivesForTheOwner(command: string): boolean {
  const segs = allSegments(command).map(seg => {
    const t = assignedCommand(exe(seg))
    return { seg, n: progName(t[0]?.v ?? ''), a: t.slice(1) }
  })
  if (!segs.some(s => DRIVERS.test(s.n))) return false
  // A heredoc's body is not a segment, so then the command is judged as typed; else searches and reads, which only name things, are left out.
  const text = /<<(?!<)/.test(command)
    ? command
    : segs.filter(s => !((LOOKS.has(s.n) && onlyReads(s.n, s.a)) || (s.n === 'git' && gitReads(s.a)))).map(s => s.seg.map(x => x.v).join(' ')).join('\n')
  return drivesObsidian(text) && (OWNERS_ACTION.test(text) || (CONTROL.test(text) && CHANGES.test(text)))
}

// ---- E5: a Bash command that runs a python script passes when the whole of it is proven to only read (2026-12-24: a python read of
// two settings files was stopped). The proof lists what may stand in it: the quoting, words and programs of the command, and the
// names, attributes, modules and open() calls of each script. Anything else leaves the command to the judgement below. node, perl,
// ruby and php are not proven: in them a value in brackets reaches any method, or the text cannot be read without running it.

type Word = { v: string; quoted: boolean; expands: boolean }
type Simple = { words: Word[]; body?: string }
// Blanks, comments, redirects to /dev/null or the other stream, a heredoc with a quoted mark (its body is literal), separators, and
// words of plain, quoted, variable or glob parts.
const SHELL = new RegExp(
  [
    /(?<blank>[ \t]+)/,
    /(?<![^ \t\n;&|])(?<drop>(?:[12]?>|&>)[ \t]*\/dev\/null|[12]?>&[12])(?![^ \t\n;&|])/,
    /(?<![^ \t\n;&|])<<[ \t]*(?:'(?<mark>\w+)'|"(?<quotedMark>\w+)")(?![^ \t\n;&|])/,
    /(?<![^ \t\n;&|])(?<comment>#[^\n]*)/,
    /(?<next>\n|;|&&|\|\|?)/,
    /'(?<single>[^']*)'/,
    /"(?<double>(?:[^"\\$`]|\\[\s\S]|\$\{[A-Za-z_]\w*\}|\$(?![{([]))*)"/,
    /(?<variable>\$(?:[A-Za-z_]\w*|\{[A-Za-z_]\w*\}))/,
    /(?<glob>[*?[\]])/,
    /(?<bare>[\p{L}\p{M}\p{N}_./:=@%+,~^#-]+)/u,
  ].map(r => r.source).join('|'),
  'yu'
)
// The simple commands of a Bash command made only of those parts; undefined for anything else (a substitution, a write into a
// file, a subshell or group, a backslash outside quotes).
function simpleCommands(command: string): Simple[] | undefined {
  const re = new RegExp(SHELL)
  let current: Simple = { words: [] }
  const out = [current]
  let word: Word | undefined
  let heredoc: { mark: string; of: Simple } | undefined
  const add = (v: string, quoted: boolean, expands: boolean) => {
    word ??= { v: '', quoted: false, expands: false }
    word.v += v
    word.quoted ||= quoted
    word.expands ||= expands
  }
  const end = () => {
    if (word !== undefined) current.words.push(word)
    word = undefined
  }
  while (re.lastIndex < command.length) {
    const g = re.exec(command)?.groups
    if (g === undefined) return undefined
    if (g.single !== undefined) add(g.single, true, false)
    // Any `$` left unescaped counts as expanding: zsh has more forms than bash (`$=X`, `$~X`).
    else if (g.double !== undefined) add(g.double.replace(/\\([$`"\\\n])/g, (_, c: string) => (c === '\n' ? '' : c)), true, g.double.replace(/\\[\s\S]/g, '').includes('$'))
    else if (g.bare !== undefined) add(g.bare, false, false)
    else if (g.variable !== undefined || g.glob !== undefined) add(g.variable ?? g.glob ?? '', false, true)
    else {
      end()
      const mark = g.mark ?? g.quotedMark
      if (mark !== undefined) {
        if (heredoc !== undefined || current.body !== undefined) return undefined
        heredoc = { mark, of: current }
      } else if (g.next !== undefined) {
        if (g.next === '\n' && heredoc !== undefined) {
          // The body ends at the line that is the mark and nothing else, as bash ends it.
          const lines = command.slice(re.lastIndex).split('\n')
          const k = lines.indexOf(heredoc.mark)
          if (k < 0) return undefined
          heredoc.of.body = lines.slice(0, k).join('\n')
          re.lastIndex += lines.slice(0, k + 1).join('\n').length + 1
          heredoc = undefined
        }
        current = { words: [] }
        out.push(current)
      }
    }
  }
  end()
  return heredoc === undefined ? out : undefined
}

// The script a python command runs (what follows -c, or its heredoc) and whether -I keeps the folder off its path; undefined for
// another program, another option, a script file or a script piped in. -u only unbuffers.
function pythonScript({ words: [p, ...a], body }: Simple): { script: string; isolated: boolean } | undefined {
  if (p === undefined || p.quoted || p.expands || !/^(python3?|py)$/.test(p.v)) return undefined
  let i = 0
  let isolated = false
  for (; a[i]?.v === '-I' || a[i]?.v === '-u'; i++) isolated ||= a[i]?.v === '-I'
  if (a[i]?.v === '-c') {
    const code = a[i + 1]
    return code === undefined || code.expands ? undefined : { script: code.v, isolated }
  }
  return body !== undefined && (a[i] === undefined || a[i]?.v === '-') ? { script: body, isolated } : undefined
}

// What a proven script may use. open() has its own rule; PY_NEVER is refused even as a name the script makes up: each runs code,
// reaches past these, or is a keyword the proof does not follow (match and case among them bind names unseen).
const PY_KEYWORDS = new Set('False None True and as break continue def elif else except finally for if import in is lambda not or pass return try while with'.split(' '))
const PY_BUILTINS = new Set('abs all any bool bytes chr dict divmod enumerate filter float frozenset hex int isinstance issubclass iter len list map max min next oct ord pow print range repr reversed round set slice sorted str sum tuple zip Exception FileNotFoundError IOError IndexError KeyError OSError PermissionError TypeError UnicodeDecodeError ValueError'.split(' '))
const PY_NEVER = new Set('assert async await breakpoint case class classmethod compile copyright credits del delattr dir eval exec from getattr global globals hasattr help input license locals match memoryview nonlocal object property raise setattr staticmethod super type vars yield'.split(' '))
const PY_ATTRS = new Set('JSONDecodeError add append argv capitalize casefold count decode dumps encode endswith exit extend find format get index isdigit items join keys load loads lower lstrip pop read readline readlines reconfigure replace rfind rsplit rstrip setdefault sort split splitlines startswith stderr stdin stdout strip title update upper values'.split(' '))
const PY_MODULES = new Set(['json', 'sys'])
const PY_BLOCKS = new Set(['def', 'elif', 'else', 'except', 'finally', 'for', 'if', 'try', 'while', 'with'])
const PY_BEFORE_PARAM = new Set(['lambda', '(', ',', '*', '**'])
const PY_ASSIGN = /^(\*\*|\/\/|<<|>>|[-+*/%&|^])?=$/
const PY_READ_MODE = /^(['"])r[bt]?\1$/

// d: how deep in brackets the token stands.
type PyTok = { k: 'name' | 'str' | 'num' | 'op' | 'end'; v: string; d: number }
const PY_TOKEN = new RegExp(
  [
    /(?<skip>[ \t]+|\\\r?\n)/,
    /(?<comment>#[^\r\n]*)/,
    /(?<end>\r\n?|\n|;)/,
    /(?<str>(?:[rRuU]|[bB][rR]?|[rR][bB])?(?:'''(?:[^\\']|\\[\s\S]|'(?!''))*'''|"""(?:[^\\"]|\\[\s\S]|"(?!""))*"""|'(?:[^\\'\r\n]|\\[\s\S])*'|"(?:[^\\"\r\n]|\\[\s\S])*"))/,
    /(?<num>(?:0[xX](?:_?[\da-fA-F])+|0[oO](?:_?[0-7])+|0[bB](?:_?[01])+|(?:\d(?:_?\d)*(?:\.(?:\d(?:_?\d)*)?)?|\.\d(?:_?\d)*)(?:[eE][+-]?\d(?:_?\d)*)?[jJ]?)(?!\w))/,
    /(?<name>[A-Za-z_]\w*)/,
    /(?<op>\*\*=|\/\/=|>>=|<<=|\.\.\.|:=|==|!=|<=|>=|\+=|-=|\*=|\/=|%=|&=|\|=|\^=|\*\*|\/\/|<<|>>|[-+*/%&|^~<>=()[\]{},:.])/,
  ].map(r => r.source).join('|'),
  'y'
)
// The tokens of the part of Python the proof knows; undefined at anything else: an f-string, a name not in ASCII, a coding line,
// an unknown sign, a bracket with no pair.
function pyTokens(src: string): PyTok[] | undefined {
  const re = new RegExp(PY_TOKEN)
  const out: PyTok[] = []
  let depth = 0
  while (re.lastIndex < src.length) {
    const g = re.exec(src)?.groups
    if (g === undefined || (g.comment !== undefined && /coding[:=]/.test(g.comment))) return undefined
    if (g.end !== undefined && depth === 0) out.push({ k: 'end', v: '', d: 0 })
    else if (g.str !== undefined) out.push({ k: 'str', v: g.str, d: depth })
    else if (g.num !== undefined) out.push({ k: 'num', v: g.num, d: depth })
    else if (g.name !== undefined) {
      if (/^(f|t|fr|rf|tr|rt)$/i.test(g.name) && /['"]/.test(src.charAt(re.lastIndex))) return undefined
      out.push({ k: 'name', v: g.name, d: depth })
    } else if (g.op !== undefined) {
      if (/^[)\]}]$/.test(g.op) && --depth < 0) return undefined
      out.push({ k: 'op', v: g.op, d: depth })
      if (/^[([{]$/.test(g.op)) depth++
    }
  }
  // shortcut: a longer script is not proven, which bounds the forward scans of madeNames; a read is far below it.
  return depth === 0 && out.length <= 3000 ? out : undefined
}

// The names a script makes: assigned, looped over, a parameter, after `as`, or imported. undefined when it assigns an attribute
// (sys.stdout, json.load) or an allowed name, which would then mean something else.
function madeNames(t: PyTok[]): Set<string> | undefined {
  const made = new Set<string>()
  let ok = true
  const make = (name: string) => {
    if (PY_KEYWORDS.has(name)) return
    if (PY_BUILTINS.has(name) || PY_MODULES.has(name) || name === 'open') ok = false
    made.add(name)
  }
  // What stands left of `=` or between `for` and `in`; a subscript there only reads its own words.
  const assign = (from: number, to: number) => {
    for (let k = from; k < to; k++) {
      const x = t[k]
      if (x?.v === '.') ok = false
      else if (x?.v === '[' && k > from && (t[k - 1]?.k === 'name' || t[k - 1]?.v === ']')) while (k < to && !(t[k]?.v === ']' && t[k]?.d === x.d)) k++
      else if (x?.k === 'name') make(x.v)
    }
  }
  const upTo = (k: number, v: string, d: number) => {
    while (k < t.length && !(t[k]?.v === v && t[k]?.d === d)) k++
    return k
  }
  // The parameters are the names after the opening, a comma or a star; a default or a note after them only reads.
  const params = (from: number, to: number, d: number) => {
    for (let k = from; k < to; k++) if (t[k]?.k === 'name' && t[k]?.d === d && PY_BEFORE_PARAM.has(t[k - 1]?.v ?? '')) make(t[k]?.v ?? '')
  }
  let start = 0
  let equals = -1
  t.forEach((x, i) => {
    // A `:` ends a statement only after a block's head; elsewhere it is a note on the target (`sys.stdout: x = print`).
    if (x.k === 'end' || (x.v === ':' && x.d === 0 && PY_BLOCKS.has(t[start]?.v ?? ''))) {
      if (equals >= 0) assign(start, equals)
      start = i + 1
      equals = -1
    } else if (x.d === 0 && PY_ASSIGN.test(x.v)) equals = i
    else if (x.v === 'for') assign(i + 1, upTo(i + 1, 'in', x.d))
    else if (x.v === 'def') {
      make(t[i + 1]?.v ?? '')
      const d = t[i + 2]?.d ?? 0
      params(i + 3, upTo(i + 3, ')', d), d + 1)
    } else if (x.v === 'lambda') {
      // Its parameters end at its own `:`, not at one of a lambda in a default.
      let k = i + 1
      for (let nested = 0; k < t.length; k++) {
        if (t[k]?.d !== x.d) continue
        if (t[k]?.v === 'lambda') nested++
        else if (t[k]?.v === ':' && nested-- === 0) break
      }
      params(i + 1, k, x.d)
    } else if (x.v === 'as') {
      make(t[i + 1]?.v ?? '')
      if (t[i + 1]?.k !== 'name' || !/^([:,)])?$/.test(t[i + 2]?.v ?? '')) ok = false
    } else if (x.v === 'import') {
      for (let k = i + 1; PY_MODULES.has(t[k]?.v ?? ''); k += 2) made.add(t[k]?.v ?? '')
    }
  })
  if (equals >= 0) assign(start, equals)
  return ok ? made : undefined
}

// `import json, sys` and no other form of it.
function importsOnly(t: PyTok[], i: number): boolean {
  for (let k = i + 1; PY_MODULES.has(t[k]?.v ?? ''); k += 2) if (t[k + 1]?.v !== ',') return t[k + 1] === undefined || t[k + 1]?.k === 'end'
  return false
}

// open(path), open(path, 'r' | 'rb' | 'rt'), and mode='r', encoding, errors or newline by name: no mode that is not written out,
// no * or **, no opener.
const openArg = (a: PyTok[], n: number): boolean => {
  const [first, second, value] = a
  if (first === undefined) return true
  if (second?.v === '=') return first.v === 'mode' ? a.length === 3 && PY_READ_MODE.test(value?.v ?? '') : ['encoding', 'errors', 'newline'].includes(first.v)
  return first.v !== '*' && first.v !== '**' && (n === 0 || (n === 1 && a.length === 1 && PY_READ_MODE.test(first.v)))
}
function opensToRead(t: PyTok[], bracket: number): boolean {
  const d = t[bracket]?.d ?? 0
  const args: PyTok[][] = [[]]
  for (const x of t.slice(bracket + 1)) {
    if (x.v === ')' && x.d === d) return args.every(openArg)
    if (x.v === ',' && x.d === d + 1) args.push([])
    else args[args.length - 1]?.push(x)
  }
  return false
}

// True when nothing in the script can write: each attribute is an allowed one; each other name a keyword, an allowed builtin, or
// one the script makes (json and sys by import, and no other module); and open() only reads.
function readsOnlyPy(src: string): boolean {
  const t = pyTokens(src)
  const made = t === undefined ? undefined : madeNames(t)
  if (t === undefined || made === undefined) return false
  return t.every((x, i) => {
    if (x.v === ':=') return false
    if (x.k !== 'name') return true
    if (x.v.includes('__')) return false
    if (t[i - 1]?.v === '.') return PY_ATTRS.has(x.v)
    if (x.v === 'import') return importsOnly(t, i)
    // The name of a keyword argument refers to nothing: `indent=2`.
    if (PY_KEYWORDS.has(x.v) || (x.d > 0 && t[i + 1]?.v === '=')) return true
    if (x.v === 'open') return t[i + 1]?.v === '(' && opensToRead(t, i + 1)
    return !PY_NEVER.has(x.v) && (PY_BUILTINS.has(x.v) || made.has(x.v))
  })
}

// Programs with no option that writes or runs one, so a variable or a glob in their words changes nothing.
const PLAIN_READERS = new Set(['basename', 'cat', 'cmp', 'cut', 'diff', 'dirname', 'du', 'echo', 'egrep', 'fgrep', 'grep', 'head', 'jq', 'ls', 'nl', 'pwd', 'realpath', 'stat', 'tail', 'tr', 'true', 'wc'])
// Readers that write or run with an option: their words are literal and hold none of those.
const CHECKED_READERS = new Set(['find', 'rg', 'sort'])

// The folders a proven command may run a script in without -I, where a module could stand in for an imported one; undefined when
// the command is not proven to only read. shortcut: a script file is not followed, so neither is what python itself starts with.
export function readFolders(command: string, cwd: string, home = ''): string[] | undefined {
  if (command.length > 20_000 || !/\bpy(thon3?)?\b/.test(command)) return undefined
  const commands = simpleCommands(command)
  if (commands === undefined) return undefined
  // A cd that fails leaves the shell where it was, so each folder on the way counts; one that cannot be followed loses them all.
  let dirs = [norm(cwd)]
  let lost = false
  let scripts = 0
  const out = new Set<string>()
  for (const c of commands) {
    const py = pythonScript(c)
    const [p, ...a] = c.words
    if (py !== undefined) {
      if (!readsOnlyPy(py.script) || (lost && !py.isolated)) return undefined
      if (!py.isolated) for (const d of dirs) out.add(d)
      scripts++
    } else if (c.body !== undefined || p?.quoted === true || p?.expands === true) return undefined
    else if (p?.v === 'cd') {
      const to = a.length === 1 && a[0]?.expands === false && !a[0].v.startsWith('-') ? a[0].v : undefined
      // From each of them, as the cd before this one may be the one that failed. Too many to look into count as lost.
      dirs = [...new Set([...dirs, ...(to === undefined ? [] : dirs.map(d => resolveDir(d, to, home)))])]
      if (to === undefined || dirs.length > 32) lost = true
      dirs = dirs.slice(0, 32)
    } else if (p !== undefined && !PLAIN_READERS.has(p.v) && !(CHECKED_READERS.has(p.v) && !a.some(x => x.expands) && !writes(p.v, a.map(x => x.v)))) return undefined
  }
  return scripts === 0 ? undefined : [...out]
}
// Beside a script, what an import may run instead of the library's: a module file, or a folder that is a package under the name of a
// module that json, a traceback or open() imports, in python 3.8 to 3.14 (the private ones start with `_`).
export const PY_MODULE_FILE = /\.(py|pyw|pyc|pyd|so)$/i
export const PY_PACKAGE =
  /^(_\w+|annotationlib|ast|bisect|codecs|codeop|collections|contextlib|copyreg|dis|encodings|enum|functools|heapq|importlib|inspect|io|itertools|json|keyword|linecache|locale|opcode|operator|re|reprlib|signal|sre_\w+|string|struct|textwrap|token|tokenize|traceback|types|typing|unicodedata|warnings|weakref)$/i

// cwd: the folder the session runs in. A relative name points from it, and from the folders a cd in the command then sets, so a write
// that names no `_lean/` (`cd _lean && cp a careful.md`) is still the owner's. vaults: folders whose PROJECTS.md and RULES.md are the
// owner's; groups: folders whose RULES.md may lower a rule; planted: folders of readFolders that hold such a module. shortcut: only
// the cd's of this command and the folder the engine reports are followed; upgrade if the engine ever lags behind a cd of an
// earlier call. Names kept in a variable and used in a later call, names with a glob or a backslash in them, script files and text
// piped into a shell are not followed.
export function ownerOnly(tool: string, input: Record<string, unknown>, cwd = '', vaults: string[] = [], home = '', groups: string[] = [], planted: string[] = []): string | undefined {
  if (['Write', 'Edit', 'MultiEdit', 'NotebookEdit'].includes(tool)) {
    const f = ownerFile(resolveDir(cwd, String(input.file_path ?? input.notebook_path ?? ''), home))
    return f === undefined ? undefined : `an edit of ${f}`
  }
  const cmd = shellCommand(tool, input)
  if (cmd === undefined) return undefined
  // With the text of its heredocs: a command may write a script and run it.
  if (drivesForTheOwner(cmd)) return DRIVING
  // E5: reading passes for a python script too. Only Bash: PowerShell quotes otherwise.
  const reading = tool === 'Bash' ? readFolders(cmd, cwd, home) : undefined
  if (reading !== undefined && !reading.some(d => planted.includes(d))) return undefined
  const typed = withoutText(cmd)
  const folders = (list: string[]) => new Set(list.map(v => norm(v).replace(/\/+$/, '').toLowerCase()))
  const owned = folders(vaults)
  const ruled = folders([...vaults, ...groups])
  const vaultOwned = (d: { dir: string; doc: string } | undefined) => d !== undefined && (d.doc === 'RULES.md' ? ruled : owned).has(d.dir.toLowerCase())
  // What a shell writes is not read, so the way out for a plain line is named.
  const shellWrite = (doc: string) => `a change to ${doc} by a shell command (the Edit tool may change its plain text)`
  const scriptWrite = (doc: string) => `a change to ${doc} by a script (to only read it: cat or the Read tool; the Edit tool may change its plain text)`
  const segs = walk(cmd, cwd, home)
  for (const [i, { dir, seg }] of segs.entries()) {
    const typedWords = assignedCommand(exe(seg))
    const t = exe(typedWords.flatMap(x => namedWords(segs, i, x)))
    const n = progName(t[0]?.v ?? '')
    const a = t.slice(1)
    // Not behind a launcher: `env --chdir=<folder> cp a b` lands elsewhere.
    const copies = copyTargets(progName(seg[0]?.v ?? ''), a, dir, home)
    const reads = onlyReads(n, a) || isExpression(typedWords, cmd) || (copies !== undefined && !copies.some(x => ownerFile(x) !== undefined || vaultOwned(vaultDoc(x))))
    const args = leanArgs(n, a) ?? (reads || n === 'git' ? undefined : launchedLean(a))
    const verb = args === undefined ? undefined : ownerVerb(args)
    if (verb !== undefined) return verb
    // 4.0 D28 inside the folder: a segment that runs in `_lean/` writes there unless it only reads. A redirect is judged where it lands
    // (a bare name is inside), anything but a reader is refused (a program with no path argument writes into its own folder), and sed
    // and git's command-running options count as writers: a sed script's `w` and git's --output name a bare file.
    const inside = ownerFolder(dir)
    const landed = [...redirects(seg), ...writtenBy(n, a)].map(x => resolveDir(dir, x, home))
    const into = landed.map(x => ownerFile(x)).find(x => x !== undefined)
    if (into !== undefined) return `a change to ${into}`
    const written = landed.map(x => vaultDoc(x)).find(vaultOwned)
    if (written !== undefined) return shellWrite(written.doc)
    // A segment that runs no program writes nothing by itself, and the command a request asks for is data for the owner.
    if (t.length === 0 || (args?.[0] === 'request' && args[1] === 'add')) continue
    // The vault's two documents: a shell may read them, add and commit them; any other use counts as a change.
    const named = docsIn(seg, dir, home).find(vaultOwned)
    if (named !== undefined && !reads && !(n === 'git' && gitReads(a))) return shellWrite(named.doc)
    if (n === 'sed' && inside === undefined) {
      const files = sedFiles(a)
      if (files !== undefined) continue
    }
    if (n === 'git' && gitReads(a)) {
      const risky = a.some((x, i) =>
        x.v === '-c'
          ? Object.keys(OWNER_FILES).some(f => (a[i + 1]?.v ?? '').toLowerCase().includes(f))
          : x.v.startsWith('-O') || x.v.startsWith('--open-files-in-pager') || x.v === '--ext-diff' || /^--output(?:=|$)/.test(x.v) || x.v.startsWith('--config-env')
      ) || /\bGIT_\w+\s*=/.test(cmd.slice(0, MATCH_CHARS))
      if (!risky) continue
      const hit = Object.entries(OWNER_FILES).find(([f]) => cmd.slice(0, MATCH_CHARS).toLowerCase().includes(f))
      if (hit) return `a change to ${hit[1]}`
      if (inside === undefined) continue
    }
    // A node one-liner is never judged read-only: no pattern catches every way a script writes (3.0.2 review).
    if (n === 'sed' || !reads) {
      const runs = programs(n, a)
      const interpreted = runs.some(([p]) => INTERPRETERS_OF_CODE.has(p))
      const how = interpreted ? ' by a script (to only read it: cat, jq or the Read tool)' : ''
      if (inside !== undefined) return `a change to ${inside}${how}`
      // The command a shell is handed is judged in its own segments.
      const handed = new Set(handedOn(exe(seg)))
      // seg, not a: `env -C <folder> cmd` and `env --chdir=<folder> cmd` keep the folder in what exe() strips.
      // From the folder too: `cd .obsidian/plugins && cp a lean-gate/main.js`, or a build folder copied in among the plugins.
      const words = seg.filter(x => !handed.has(x))
      const at = (v: string) => resolveDir(dir, v, home)
      const f = words.map(x => namedOwnerFile(x.v) ?? ownerFolder(at(x.v))).find(x => x !== undefined)
      if (f !== undefined) return `a change to ${f}${how}`
      if (words.some(x => plainName(x.v) === 'lean-gate') && words.some(x => PLUGIN_PATH.test(`${at(x.v)}/lean-gate`))) return `a change to ${PLUGIN_NAME}${how}`
      // Code handed as text names a file inside it: an interpreter's script, a writing awk's program and variables, a sed script
      // that runs commands.
      const seds = runs.filter(([p]) => p === 'sed').map(([, w]) => sedScripts(w))
      const texts = [...runs.filter(([p]) => INTERPRETERS_OF_CODE.has(p) || AWK.has(p)).flatMap(([, w]) => w.map(x => x.v)), ...seds.filter(x => sedScript(x.script).runs).map(x => x.script)]
      const heredoc = (interpreted || seds.some(x => x.stdin)) && /<<(?!<)/.test(typed)
      const code = args === undefined ? (texts.map(x => codeName(x)).find(Boolean) ?? (heredoc ? codeName(typed) : undefined)) : undefined
      if (code !== undefined) return `a change to ${code}${how}`
      const doc = [...texts, heredoc ? heredocBodies(typed) : ''].flatMap(x => codeDocs(x, dir, home)).find(vaultOwned)
      if (doc !== undefined) return scriptWrite(doc.doc)
    }
  }
  // Code piped into a program that runs what it reads is its script: what the statement names counts as named by it.
  const dirs = [...new Set([cwd, ...segs.map(s => s.dir)])]
  for (const part of statements(typed)) {
    if (!allSegments(part).slice(1).some(readsScript)) continue
    const code = codeName(part)
    if (code !== undefined) return `a change to ${code} by a script (to only read it: cat, jq or the Read tool)`
    const doc = dirs.flatMap(d => codeDocs(part, d, home)).find(vaultOwned)
    if (doc !== undefined) return scriptWrite(doc.doc)
  }
  // A redirect into one of those files, whatever program writes it. Where a program may run quoted text (xargs sh -c, a heredoc to
  // bash), the statement is read as typed too.
  const targets = allSegments(cmd).flatMap(redirects)
  for (const part of /<<(?!<)/.test(typed) ? [typed] : statements(typed)) if (!allSegments(part).every(s => passes(s, cmd))) targets.push(...redirectTargets(part))
  const hit = targets.map(x => ownerFile(x)).find(x => x !== undefined)
  if (hit !== undefined) return `a change to ${hit}`
  // Reading passes, but not as the source of a write: find _lean | xargs rm, gci _lean | Remove-Item, rm $(ls _lean).
  const fed = fedToWriter(typed)
  return fed === undefined ? undefined : `a change to ${fed}`
}

// The command's statements: split at `;`, `&&`, `||`, `&` and line ends outside quotes, backticks and parentheses, so a pipeline
// stays whole (a line that ends in `|` goes on).
export function statements(command: string): string[] {
  const out: string[] = []
  let start = 0
  let depth = 0
  let quote = ''
  for (let i = 0; i < command.length; i++) {
    const c = command[i] as string
    if (quote !== '') {
      if (c === '\\' && quote === '"') i++
      else if (c === quote) quote = ''
    } else if (c === '\\') i++
    else if (c === "'" || c === '"' || c === '`') quote = c
    else if (c === '(') depth++
    else if (c === ')') depth--
    else if (depth <= 0 && (c === ';' || (c === '\n' && !command.slice(start, i).trimEnd().endsWith('|')) || (c === '&' && command[i + 1] !== '>' && !'>|'.includes(command[i - 1] ?? ' ')) || (c === '|' && command[i + 1] === '|'))) {
      out.push(command.slice(start, i))
      if ((c === '&' || c === '|') && command[i + 1] === c) i++
      start = i + 1
    }
  }
  out.push(command.slice(start))
  return out.filter(s => s.trim() !== '')
}

// The words after a search's pattern: the pattern names no file (`grep -rn "_lean" core`).
function afterPattern(a: Tok[]): Tok[] {
  if (a.some(x => /^(-e|-f|--regexp|--file)(=|$)|^-pattern$/i.test(x.v))) return a
  const k = a.findIndex(x => !x.v.startsWith('-') && !/^\/[a-z]+(:.*)?$/i.test(x.v))
  return a.filter((_, i) => i !== k)
}
// The owner file a segment's output can carry: what a reader lists, not what it searches for. `p=_lean` keeps a name too.
function lists(seg: Tok[]): string | undefined {
  const t = assignedCommand(exe(seg))
  if (t.length === 0) return seg.map(x => namedOwnerFile(x.v.replace(/^[A-Za-z_]\w*=/, ''))).find(x => x !== undefined)
  const n = progName(t[0]?.v ?? '')
  const a = t.slice(1)
  if (n !== 'git' && !onlyReads(n, a)) return undefined
  const grepAt = n === 'git' ? a.findIndex(x => x.v === 'grep') : -1
  const named = ['grep', 'rg', 'findstr', 'select-string', 'sls'].includes(n) ? afterPattern(a) : grepAt >= 0 ? afterPattern(a.slice(grepAt + 1)) : a
  return named.map(x => namedOwnerFile(x.v)).find(x => x !== undefined)
}
// True when a segment writes nothing it is handed: a reader, tee (it writes the files it names, judged by name), a folder change,
// a read-only git call, a lean-gate command (the owner's ones are refused above) or a shell handed a command (its own segments).
function passes(seg: Tok[], command: string): boolean {
  const t = assignedCommand(exe(seg))
  const n = progName(t[0]?.v ?? '')
  const a = t.slice(1)
  return n === '' || n === 'tee' || n === 'tee-object' || CD.has(n) || onlyReads(n, a) || isExpression(t, command) || (n === 'git' && gitReads(a)) || leanArgs(n, a) !== undefined || handedOn(exe(seg)).length > 0
}
// The owner file that reaches a writer: a listing in the same statement as a program that writes. A loop, or a listing kept in a
// variable, carries names past its statement, so then the whole command counts as one.
function fedToWriter(command: string): string | undefined {
  const parts = statements(command)
  const carried = (s: Tok[][]) => s.some(keeps) && s.some(x => lists(x) !== undefined)
  const whole = allSegments(command).some(s => s[0]?.q === false && /^(for|while|until|foreach)$/i.test(s[0].v)) || parts.some(p => carried(allSegments(p)))
  for (const part of whole ? [command] : parts) {
    const segs = allSegments(part)
    const fed = segs.map(lists).find(x => x !== undefined)
    if (fed !== undefined && segs.some(s => !passes(s, command))) return fed
  }
  return undefined
}

// wp-skills-for-wp-code: a PHP file that is WordPress code, by its path or by what is being written.
// shortcut: an Edit that changes plain lines of a WordPress file has no WordPress word in it and passes; upgrade by reading the file.
const WP_HINT = /\b(add_action|add_filter|wp_[a-z_]+|esc_(html|attr|url)|__\(|ABSPATH|WC_[A-Za-z_]+|woocommerce_[a-z_]+)\b|Plugin Name:/
export const isWpCode = (path: string, text: string) => /\.php$/i.test(path) && (/(^|\/)wp-content\//i.test(norm(path)) || WP_HINT.test(text))

// review-edited-files-only: an agent asked to review or audit, with nothing that scopes it to the edited files.
const SCOPED = /review-scope|edited files|changed files|git diff|\bonly (the )?(edited|changed)|[\w./-]+\.(php|js|jsx|ts|tsx|py|sh|css|scss)\b/i
export function reviewUnscoped(input: Record<string, unknown>): boolean {
  const text = callText('Agent', input)
  return /\b(review|audit)\b/i.test(text) && !SCOPED.test(text)
}

// docs-before-builder: a call that reads documentation. Fetching or searching the web, reading a docs file, or loading a WordPress or Bricks skill.
const DOCS_PATH = /(^|[\\/])(docs?|documentation|reference)[\\/]|WORDPRESS\.md|developer\.wordpress|woocommerce\.github|academy\.bricksbuilder/i
export function readsDocs(tool: string, input: Record<string, unknown>): boolean {
  if (tool === 'WebFetch' || tool === 'WebSearch') return true
  if (tool === 'Read') return DOCS_PATH.test(String(input.file_path ?? ''))
  if (tool === 'Skill') return isWpSkill(String(input.skill ?? '')) || /bricks/i.test(String(input.skill ?? ''))
  return false
}

// Builder code: WordPress code, or anything that names Bricks.
export const isBuilderCode = (path: string, text: string) => isWpCode(path, text) || (/\.(php|js|jsx|ts|tsx|css|scss|json)$/i.test(path) && /\bbricks\b/i.test(`${norm(path)} ${text}`))

// changelog-before-tag: none of the files changed since the last tag is a changelog or readme.
export const changelogMissing = (changed: string[]) => changed.length > 0 && !changed.some(f => /(^|\/)(changelog|changes|history|readme)[^/]*$/i.test(f.trim()))

// True when a segment is `git commit` (verdict-before-next holds it while a delegated run has no verdict).
export function isGitCommit(command: string): boolean {
  return allSegments(command).some(seg => {
    const t = exe(seg)
    if (progName(t[0]?.v ?? '') !== 'git') return false
    const a = t.slice(1).map(x => x.v)
    let i = 0
    while (i < a.length && (a[i] ?? '').startsWith('-')) i += ['-C', '-c', '--git-dir', '--work-tree', '--namespace'].includes(a[i] ?? '') ? 2 : 1
    return a[i] === 'commit'
  })
}

// True when a segment is `git push` that sends commits (not `--delete`). A directory from -C or cd is not followed: the session cwd is used.
export function isGitPush(command: string): boolean {
  return allSegments(command).some(seg => {
    const t = exe(seg)
    if (progName(t[0]?.v ?? '') !== 'git') return false
    const a = t.slice(1).map(x => x.v)
    let i = 0
    while (i < a.length && (a[i] ?? '').startsWith('-')) i += ['-C', '-c', '--git-dir', '--work-tree', '--namespace'].includes(a[i] ?? '') ? 2 : 1
    return a[i] === 'push' && !a.slice(i + 1).some(v => v === '--delete' || v === '-d')
  })
}

// no-demo-files-public: the changed paths a public repo should not get.
export const demoPaths = (files: string[], pattern: string): string[] => {
  const re = new RegExp(pattern, 'i')
  return files.map(f => f.trim()).filter(f => f !== '' && re.test(f))
}

// Rules 1 and 2: the Agent tool input.
// Haiku passes only when its model and effort match a section that does no coding (the routing table says which).
export function agentProblems(input: { model?: unknown; effort?: unknown }, routing?: Record<RoutingKey, string>, lead = ''): { rule: Rule; detail: string }[] {
  const out: { rule: Rule; detail: string }[] = []
  const model = typeof input.model === 'string' ? input.model : ''
  const effort = typeof input.effort === 'string' ? input.effort : ''
  if (model === '' || effort === '') out.push({ rule: 'agent-needs-model-effort', detail: `model=${model || '-'} effort=${effort || '-'}` })
  // D53: the lead session is the only one at the decision level; checked first, so its own message wins.
  if (lead !== '' && `${model}:${effort}`.toLowerCase() === lead.toLowerCase()) out.push({ rule: 'lead-only', detail: `${model}:${effort} is the lead's level` })
  if (/haiku/i.test(model)) {
    const hit = routing === undefined ? [] : sectionsFor(routing, input)
    if (hit.length === 0 || hit.some(k => CODING_SECTIONS.includes(k))) out.push({ rule: 'no-haiku-coding', detail: `model=${model}` })
  }
  // With work routed to OpenCode, an agent must match a Claude section: any other model:effort is runner work done on Claude.
  const runners = routing === undefined ? [] : runnerSections(routing)
  if (routing !== undefined && model !== '' && effort !== '' && runners.length > 0 && sectionsFor(routing, input).length === 0)
    out.push({ rule: 'opencode-routed-work', detail: `${model}:${effort} matches no work Claude does here (helpers outside Claude: ${runners.map(k => `${k}=${routing[k]}`).join(', ')})` })
  return out
}

// tracker-brief: an agent briefed from a tracker folder names its card and AGENT_NAME, and any AGENT_MODEL= or AGENT_EFFORT= in
// the brief is the model and effort the call really uses.
export function briefProblems(t: Tracker, input: Record<string, unknown>): string[] {
  const text = callText('Agent', input)
  const out: string[] = []
  if (trackerRe(t.code)?.test(text.slice(0, MATCH_CHARS)) === false) out.push('no card code')
  if (!/\bAGENT_NAME\b/.test(text)) out.push('no AGENT_NAME')
  for (const [k, v] of [['MODEL', input.model], ['EFFORT', input.effort]] as const) {
    for (const m of text.matchAll(new RegExp(`\\bAGENT_${k}=([\\w.:-]+)`, 'g'))) {
      if (typeof v !== 'string' || (m[1] ?? '').toLowerCase() !== v.toLowerCase()) out.push(`AGENT_${k}=${m[1]} but the call uses ${typeof v === 'string' ? v : 'none'}`)
    }
  }
  return out
}

// no-secrets-outward: key-shaped strings, each with a name the message can use instead of the secret itself.
// A hardcoded value counts only when it mixes lower case, upper case and digits (an option name or nonce action does not), and a
// PEM header only with key data after it (code that builds a PEM does not).

// The text a call sends out: a shell command, the new text of an Edit, Write, MultiEdit or NotebookEdit, or what an outward MCP
// tool posts (every string it is given).
export function outwardText(tool: string, input: Record<string, unknown>): string | undefined {
  const s = (v: unknown) => (typeof v === 'string' ? v : '')
  if (tool === 'MultiEdit') return (Array.isArray(input.edits) ? input.edits : []).map(e => s(obj(e).new_string)).join('\n')
  if (tool === 'NotebookEdit') return s(input.new_source)
  if (isOutwardTool(tool)) return stringsIn(input).join('\n')
  return shellCommand(tool, input) ?? (tool === 'Edit' ? s(input.new_string) : tool === 'Write' ? s(input.content) : undefined)
}

// ---- Command parsing: segments of tokens, with quoted text and heredoc bodies kept out of the way.

// m: the word with each quoted `>` blanked, so a redirect check can tell text from a redirect; absent when there is none.
export type Tok = { v: string; q: boolean; m?: string }

// The line after the heredoc's closing delimiter. With none it was no heredoc (`(( x = 1 << 2 ))`), so the text after it is judged.
function afterHeredoc(cmd: string, from: number, delim: string): number {
  let i = from
  while (i < cmd.length) {
    const nl = cmd.indexOf('\n', i)
    const end = nl < 0 ? cmd.length : nl
    if (cmd.slice(i, end).trim() === delim) return end + 1
    i = end + 1
  }
  return from
}

// Splits a shell command on unquoted && || ; | & newlines and ( ). A quoted word is one token flagged `q`.
// Command substitutions ($( ) and backticks, also inside double quotes) are parsed too and their segments come last.
// shortcut: no variable expansion, aliases, functions or arithmetic; a backslash outside quotes escapes only a space, a quote, a
// backtick, another backslash and a line end (so a Windows path stays literal).
export function segments(cmd: string): Tok[][] {
  const extra: Tok[][] = []
  // Past 50 substitutions inside one another the rest is cut at every mark: a stack overflow here would let the call through.
  let level = 0
  const scan = (start: number, inSub: boolean): { out: Tok[][]; end: number } => {
    if (level >= 50) return { out: cmd.slice(start).split(/[\n;|&()"'`$]+/).map(p => p.split(/\s+/).filter(v => v !== '').map(v => ({ v, q: false }))).filter(x => x.length > 0), end: cmd.length }
    level++
    try {
      return scanned(start, inSub)
    } finally {
      level--
    }
  }
  const scanned = (start: number, inSub: boolean): { out: Tok[][]; end: number } => {
    const out: Tok[][] = [[]]
    let cur = ''
    let has = false
    let quoted = false
    // Where in the word a `>` stands inside quotes.
    let quotedGt = new Set<number>()
    // Where the word's quoted text starts and ends, so a brace outside it is known to be unquoted.
    let qStart = Infinity
    let qEnd = 0
    let heredoc: { mark: string; quoted: boolean; to: Tok[] } | undefined
    const last = () => out[out.length - 1] as Tok[]
    const word = () => {
      if (has) {
        // Unquoted braces that do not pair up inside the word ({git, v1}, a bare { or }: a bash group or a PowerShell script
        // block) end the segment as ; does. ${VAR}, @{u} and find's {} pair up and stay.
        const lead = cur.includes('}') ? 0 : Math.min(/^\{*/.exec(cur)?.[0].length ?? 0, qStart)
        const trail = cur.includes('{') ? 0 : Math.min(/\}*$/.exec(cur)?.[0].length ?? 0, cur.length - qEnd)
        const v = cur.slice(lead, cur.length - trail)
        const m = quotedGt.size === 0 ? undefined : cur.split('').map((ch, k) => (quotedGt.has(k) ? ' ' : ch)).join('').slice(lead, cur.length - trail)
        if (lead > 0 && last().length > 0) out.push([])
        if (v !== '' || (lead === 0 && trail === 0)) last().push(m === undefined ? { v, q: quoted } : { v, q: quoted, m })
        if (trail > 0 && last().length > 0) out.push([])
      }
      cur = ''
      has = false
      quoted = false
      quotedGt = new Set()
      qStart = Infinity
      qEnd = 0
    }
    // Appends quoted text, noting each `>` in it.
    const quote = (s: string) => {
      for (let k = 0; k < s.length; k++) if (s[k] === '>') quotedGt.add(cur.length + k)
      cur += s
    }
    const cut = () => {
      word()
      if (last().length > 0) out.push([])
    }
    // A `...` substitution; returns the index after the closing backtick.
    const tick = (i: number) => {
      const j = cmd.indexOf('`', i + 1)
      const end = j < 0 ? cmd.length : j
      extra.push(...segments(cmd.slice(i + 1, end)))
      return end + 1
    }
    let i = start
    while (i < cmd.length) {
      const c = cmd[i] as string
      const next = cmd[i + 1]
      if (c === ')' && inSub) {
        word()
        return { out: out.filter(x => x.length > 0), end: i + 1 }
      }
      if (c === "'") {
        const j = cmd.indexOf("'", i + 1)
        const end = j < 0 ? cmd.length : j
        qStart = Math.min(qStart, cur.length)
        quote(cmd.slice(i + 1, end))
        qEnd = cur.length
        has = quoted = true
        i = end + 1
      } else if (c === '"') {
        qStart = Math.min(qStart, cur.length)
        i++
        while (i < cmd.length && cmd[i] !== '"') {
          if (cmd[i] === '$' && cmd[i + 1] === '(') {
            const r = scan(i + 2, true)
            extra.push(...r.out)
            i = r.end
          } else if (cmd[i] === '`') i = tick(i)
          else {
            if (cmd[i] === '\\' && '$`"\\\n'.includes(cmd[i + 1] ?? 'x')) i++
            quote(cmd[i] ?? '')
            i++
          }
        }
        qEnd = cur.length
        has = quoted = true
        i++
      } else if (c === '$' && next === "'") {
        // $'...': here a backslash does escape a quote.
        qStart = Math.min(qStart, cur.length)
        for (i += 2; i < cmd.length && cmd[i] !== "'"; i++) {
          const ch = cmd[i] === '\\' ? (cmd[++i] ?? '') : undefined
          quote(ch === undefined ? (cmd[i] ?? '') : ch === 'n' ? '\n' : ch === 't' ? '\t' : ch)
        }
        qEnd = cur.length
        has = quoted = true
        i++
      } else if (c === '$' && next === '"') {
        i++
      } else if (c === '$' && next === '(') {
        const r = scan(i + 2, true)
        extra.push(...r.out)
        i = r.end
      } else if (c === '`') i = tick(i)
      else if (c === '\\' && (next === '\n' || (next === '\r' && cmd[i + 2] === '\n'))) {
        // The command goes on in the next line.
        i += next === '\n' ? 2 : 3
      } else if (c === '\\' && next !== undefined && ' \\\'"`'.includes(next)) {
        quote(next)
        has = true
        i += 2
      } else if (c === '\n') {
        word()
        const piped = last()
        cut()
        const from = i + 1
        i = heredoc === undefined ? from : afterHeredoc(cmd, from, heredoc.mark)
        if (heredoc !== undefined) {
          const body = cmd.slice(from, i).split('\n').filter(l => l.trim() !== heredoc?.mark).join('\n')
          // A shell runs the body, straight or down the pipe; elsewhere only the substitutions of an unquoted mark run.
          if (readsCommands(heredoc.to) || readsCommands(piped)) extra.push(...segments(body))
          else if (!heredoc.quoted && /\$\(|`/.test(body)) extra.push(...segments(`"${body.replaceAll('"', ' ')}"`).slice(1))
        }
        heredoc = undefined
      } else if (c === '<' && next === '<' && cmd[i + 2] !== '<' && cmd[i - 1] !== '<') {
        word()
        const m = /^<<-?\s*(['"]?)(\\?)([\w.-]+)\1/.exec(cmd.slice(i))
        heredoc = m?.[3] === undefined ? undefined : { mark: m[3], quoted: m[1] !== '' || m[2] !== '', to: last() }
        i += m ? m[0].length : 2
      } else if (c === '#' && !has) {
        while (i < cmd.length && cmd[i] !== '\n') i++
      } else if (c === ' ' || c === '\t' || c === '\r') {
        word()
        i++
      } else if (c === ';' || c === '(' || c === ')') {
        cut()
        i++
      } else if (c === '|' && cmd[i - 1] === '>') {
        cur += c
        has = true
        i++
      } else if (c === '|') {
        cut()
        i += next === '|' ? 2 : 1
      } else if (c === '&' && next === '&') {
        cut()
        i += 2
      } else if (c === '&' && (next === '>' || cmd[i - 1] === '>')) {
        cur += c
        has = true
        i++
      } else if (c === '&') {
        cut()
        i++
      } else {
        cur += c
        has = true
        i++
      }
    }
    word()
    return { out: out.filter(x => x.length > 0), end: i }
  }
  return [...scan(0, false).out, ...extra]
}

const baseName = (w: string) => (norm(w).split('/').pop() ?? w).toLowerCase()
// A program's name without directory or launcher extension: C:\x\opencode.cmd -> opencode.
export const progName = (w: string) => baseName(w).replace(/\.(exe|cmd|bat|phar|js|mjs|cjs)$/, '')
const ENV_ASSIGN = /^[A-Za-z_]\w*=/
// The programs that run another one, with their options that take the next word.
const WRAPPERS: Record<string, RegExp | undefined> = {
  env: /^(-[uC]|--(unset|chdir))$/, sudo: /^(-[ugpCDhrtTU]|--(user|group))$/, timeout: /^(-[ks]|--(kill-after|signal))$/, npx: /^(-p|--package)$/, time: /^-[fo]$/, nice: /^(-n|--adjustment)$/,
  stdbuf: /^(-[ioe]|--(input|output|error))$/, exec: /^-a$/, bunx: undefined, nohup: undefined, command: undefined, setsid: undefined, winpty: undefined, builtin: undefined,
}
// Keywords that open a segment but run nothing themselves: `if x; then git tag v1; fi`, `! git push`.
const KEYWORDS = new Set(['if', 'then', 'elif', 'else', 'do', 'while', 'until', '!'])

// The command a segment really runs: keywords, env-var prefixes and wrappers (env, timeout N, npx, ...) stripped.
export function exe(seg: Tok[]): Tok[] {
  const t = seg.slice()
  for (;;) {
    const w = t[0]?.v
    if (w === undefined) return t
    if (ENV_ASSIGN.test(w) || (KEYWORDS.has(w.toLowerCase()) && t[0]?.q === false)) t.shift()
    else if (Object.hasOwn(WRAPPERS, progName(w))) {
      const valued = WRAPPERS[progName(w)]
      t.shift()
      while (t[0] !== undefined && (t[0].v.startsWith('-') || ENV_ASSIGN.test(t[0].v))) if (valued?.test(t.shift()?.v ?? '')) t.shift()
      // timeout's own first word is the time.
      if (progName(w) === 'timeout') t.shift()
    } else return t
  }
}

// A shell with no script and no -c takes its commands from what it is fed.
function readsCommands(seg: Tok[]): boolean {
  const [p, ...a] = withoutRedirects(exe(seg))
  if (['iex', 'invoke-expression'].includes(progName(p?.v ?? ''))) return a.length === 0
  if (!['bash', 'sh', 'zsh', 'dash', 'pwsh', 'powershell'].includes(progName(p?.v ?? ''))) return false
  return a.some(x => /^-(s|command)?$/i.test(x.v)) || a.every(x => x.v.startsWith('-') && !/^-[a-z]*c$/.test(x.v))
}

// The words of a segment that are a command handed to another shell: bash/sh/zsh -c|-lc|-ec, eval, cmd /c, powershell -Command.
const SHELLS = ['bash', 'sh', 'zsh', 'dash', 'cmd', 'powershell', 'pwsh']
function handedOn(t: Tok[]): Tok[] {
  const n = progName(t[0]?.v ?? '')
  const a = t.slice(1)
  const after = (k: number) => (k >= 0 ? a.slice(k + 1) : [])
  if (['bash', 'sh', 'zsh', 'dash'].includes(n)) {
    // Options may follow the c, in its word or after it: `bash -ce "x"`, `bash -c -- "x"`.
    const rest = after(a.findIndex(x => /^-[a-zA-Z]*c[a-zA-Z]*$/.test(x.v)))
    return rest.slice(rest.findIndex(x => !/^[-+]/.test(x.v))).slice(0, 1)
  }
  if (n === 'eval' || n === 'iex' || n === 'invoke-expression') return a
  // `//c` is Git Bash's spelling of `/c`.
  if (n === 'cmd') return after(a.findIndex(x => /^\/{1,2}[ck]$/i.test(x.v)))
  if (n === 'powershell' || n === 'pwsh') {
    const k = a.findIndex(x => /^[-/]c(o|om|omm|omma|omman|ommand)?$/i.test(x.v))
    if (k >= 0) return after(k)
    // Windows PowerShell takes a command without -Command too.
    const first = a.findIndex((x, i) => !x.v.startsWith('-') && !/^-(ex|ep|w|v|of|outputf|if|inputf|psc|config|wo)/i.test(a[i - 1]?.v ?? ''))
    return first < 0 || a.some(x => /^-(f|file|e|ec|en|enc|encodedcommand)$/i.test(x.v)) || /\.ps1$/i.test(a[first]?.v ?? '') ? [] : a.slice(first)
  }
  // Behind a launcher exe() does not know (`xargs sh -c "x"`, `find -exec bash -c "x"`, `start cmd /c x`); a name in a reader's or a
  // message's words runs nothing.
  if ((READERS.has(n) && n !== 'find') || n === 'git' || n === 'gh') return []
  const k = t.findIndex((w, i) => i > 0 && !w.q && SHELLS.includes(progName(w.v)))
  return k < 0 ? [] : handedOn(t.slice(k))
}
// The command string a segment hands to another shell, if it does.
function inner(t: Tok[]): string | undefined {
  const words = handedOn(t)
  const text = words.map(x => x.v).join(' ')
  const k = t.indexOf(words[0] as Tok)
  return words.length === 0 ? undefined : t.slice(0, k).some(x => ['powershell', 'pwsh', 'iex', 'invoke-expression'].includes(progName(x.v))) ? psText(text) : text
}
// What a segment prints, for a shell that reads it from a pipe (`echo "x" | bash`, PowerShell's `"x" | iex`), or a shell's own `<<< "x"`.
function piped(t: Tok[]): string | undefined {
  const k = t.findIndex(x => x.v.startsWith('<<<'))
  if (k >= 0 && readsCommands(t)) return t[k]?.v === '<<<' ? t[k + 1]?.v : t[k]?.v.slice(3)
  const n = progName(t[0]?.v ?? '')
  return ['echo', 'printf', 'write-output'].includes(n) ? t.slice(1).map(x => x.v).join(' ') : t.length === 1 && t[0]?.q ? t[0].v : undefined
}

// Every segment of the command, plus the segments of the string a shell is handed, right after that segment.
export function allSegments(command: string, depth = 0): Tok[][] {
  const segs = segments(command)
  const fed = segs.some(readsCommands)
  return segs.flatMap(seg => {
    const s = depth < 3 ? (inner(exe(seg)) ?? (fed ? piped(exe(seg)) : undefined)) : undefined
    return s === undefined ? [seg] : [seg, ...allSegments(s, depth + 1)]
  })
}

// Rule 3. Only `-free` ends an allowed model name, or an `opencode-go/` model when Go is on (`go`). A model is read from
// -m/--model; `run` without one is a problem. --help, -h, --version, models and auth never run a model.
export function opencodeProblem(command: string, go = false): string | undefined {
  for (const seg of allSegments(command)) {
    const t = exe(seg)
    // opencode-cli is the desktop app's copy (lean-gate delegate runs it).
    if (!['opencode', 'opencode-ai', 'opencode-cli'].includes(progName(t[0]?.v ?? ''))) continue
    const args = t.slice(1)
    const first = args[0]?.v ?? ''
    if (['models', 'auth'].includes(first) || args.some(a => ['--help', '-h', '--version'].includes(a.v))) continue
    let model: string | undefined
    args.forEach((a, i) => {
      if (a.v === '-m' || a.v === '--model') model = args[i + 1]?.v ?? ''
      else if (a.v.startsWith('--model=')) model = a.v.slice(8)
      else if (a.v.startsWith('-m=')) model = a.v.slice(3)
    })
    // shortcut: a bare `opencode` (the TUI) or another subcommand without -m passes; only `run` or an explicit model is checked.
    if (model === undefined && first !== 'run') continue
    const name = (model ?? '').split('/').pop() ?? ''
    if (go && model !== undefined && GO_MODEL.test(model)) continue
    if (!name.endsWith('-free')) return model === undefined ? 'no model given' : `model ${model}`
  }
  return undefined
}

// ---- Rule 4: real release actions only.

// A path as the next command sees it: backslashes to slashes, ~ to home, Git Bash /e/x to E:/x, relative joined to dir, . and .. resolved.
export function resolveDir(dir: string, p: string, home = ''): string {
  let q = norm(p)
  if (home !== '' && (q === '~' || q.startsWith('~/'))) q = norm(home).replace(/\/+$/, '') + q.slice(1)
  q = q.replace(/^\/([a-zA-Z])(?=\/|$)/, (_m, d: string) => `${d.toUpperCase()}:`)
  const abs = /^([a-zA-Z]:)?\//.test(q) || /^[a-zA-Z]:$/.test(q) ? q : `${norm(dir).replace(/\/+$/, '')}/${q}`
  const parts: string[] = []
  for (const s of abs.split('/')) {
    if (s === '..') {
      if (parts.length > 1) parts.pop()
    } else if (s !== '.' && (s !== '' || parts.length <= 1)) parts.push(s)
  }
  return parts.join('/') || '/'
}

const TAG_READONLY = /^(-l|--list|-d|--delete|-v|--verify|--contains|--no-contains|--merged|--no-merged|--points-at|-n\d*)$/
const TAG_VALUE = /^(-m|-F|-u|--message|--file|--local-user|--cleanup|--format|--sort)$|^-[a-zA-Z]*m$/
const PUSH_VALUE = /^(-o|--push-option|--repo|--receive-pack|--exec)$/
// A refspec that names a tag: refs/tags/..., anything built from a variable, or the word `tag`. A version-shaped name (v1.2.0, but
// also a branch called 1.x or v2) is a tag only if the repo has that tag; `check` carries the name for the caller to ask git.
const TAGLIKE = /refs\/tags\/|\$|^tag$/
const VERSIONLIKE = /^\+?v?\d+(\.\d+)*([-+.][\w.]+)?(:.*)?$/
export type Release = { dir: string; what: string; check?: string }
export type GitCall = { dir: string; sub: string; rest: string[] }

// A git segment's subcommand and the arguments after it, in the folder -C points it at.
function gitSub(a: Tok[], dir: string, home: string): GitCall {
  let d = dir
  let i = 0
  for (; i < a.length; i++) {
    const v = a[i]?.v ?? ''
    if (v === '-C') d = resolveDir(d, a[++i]?.v ?? '.', home)
    else if (v === '-c' || v === '--git-dir' || v === '--work-tree' || v === '--namespace' || v === '--attr-source') i++
    else if (!v.startsWith('-')) break
  }
  return { dir: d, sub: a[i]?.v ?? '', rest: a.slice(i + 1).map(t => t.v) }
}

function gitRelease({ dir: d, sub, rest }: GitCall): Release | undefined {
  if (sub === 'tag') {
    let name: string | undefined
    for (let k = 0; k < rest.length; k++) {
      const v = rest[k] as string
      if (TAG_READONLY.test(v) || v.startsWith('--list=')) return undefined
      if (TAG_VALUE.test(v)) k++
      else if (!v.startsWith('-')) name ??= v
    }
    return name === undefined ? undefined : { dir: d, what: `git tag ${name}` }
  }
  if (sub === 'push') {
    let all = false
    const pos: string[] = []
    for (let k = 0; k < rest.length; k++) {
      const v = rest[k] as string
      if (v === '--delete' || v === '-d') return undefined
      if (v === '--tags' || v === '--follow-tags' || v === '--mirror') all = true
      else if (PUSH_VALUE.test(v)) k++
      else if (!v.startsWith('-')) pos.push(v)
    }
    const refs = pos.slice(1)
    if (all || refs.some(r => TAGLIKE.test(r))) return { dir: d, what: 'git push of tags' }
    const v = refs.find(r => VERSIONLIKE.test(r))
    return v === undefined ? undefined : { dir: d, what: 'git push of tags', check: v.replace(/^\+/, '').split(':')[0] }
  }
  return undefined
}

// The first release action in the command and the directory it runs in, or undefined.
export const releaseAction = (command: string, cwd: string, home = ''): Release | undefined => releaseActions(command, cwd, home)[0]

// The commands that change folder: bash, cmd and PowerShell names (progName is lower case). -Path and -LiteralPath are skipped as flags.
const CD = new Set(['cd', 'pushd', 'chdir', 'set-location', 'sl', 'push-location'])

// Each segment's program and arguments with the folder it runs in, and its raw tokens (what exe() strips is still in them: a wrapper's
// option, an assignment, a redirect that starts the segment).
// shortcut: cd, pushd, Set-Location and -C are followed inside one command only; a cd made by an earlier Bash call is not visible, so the
// session cwd is used (upgrade if the engine exposes the Bash tool's working directory). A cd inside ( ) or after && is followed as if it
// ran in the shell itself, so what comes after a subshell is judged in its folder, which is the safe side for owner-only.
function walk(command: string, cwd: string, home: string): { n: string; a: Tok[]; dir: string; seg: Tok[] }[] {
  const out: { n: string; a: Tok[]; dir: string; seg: Tok[] }[] = []
  let dir = norm(cwd)
  for (const seg of allSegments(command)) {
    const t = exe(seg)
    const n = progName(t[0]?.v ?? '')
    const a = t.slice(1)
    // cmd's `cd /d <folder>`: the switch is not the folder.
    const p = CD.has(n) ? a.find(x => !x.v.startsWith('-') && !/^\/d$/i.test(x.v)) : undefined
    if (p !== undefined) dir = resolveDir(dir, p.v, home)
    else out.push({ n, a, dir, seg })
  }
  return out
}

// Every git call in the command with the folder it runs in (the tracker rules find their repo this way).
export const gitCalls = (command: string, cwd: string, home = ''): GitCall[] => walk(command, cwd, home).flatMap(s => (s.n === 'git' ? [gitSub(s.a, s.dir, home)] : []))

// Every release action in the command, in order (a tag and its push can share one command).
export function releaseActions(command: string, cwd: string, home = ''): Release[] {
  const found: Release[] = []
  for (const { n, a, dir } of walk(command, cwd, home)) {
    if (n === 'git') {
      const r = gitRelease(gitSub(a, dir, home))
      if (r) found.push(r)
    } else if (n === 'gh') {
      const pos: string[] = []
      for (let k = 0; k < a.length; k++) {
        const v = (a[k] as Tok).v
        if (v === '-R' || v === '--repo') k++
        else if (!v.startsWith('-')) pos.push(v)
      }
      if (pos[0] === 'release' && ['create', 'upload', 'edit', 'delete'].includes(pos[1] ?? '')) found.push({ dir, what: `gh release ${pos[1]}` })
    } else if (leanArgs(n, a)?.[0] === 'release' && !RELEASE_HELPERS.has(leanArgs(n, a)?.[1] ?? '')) {
      // The walk tags, pushes and publishes by itself, so it is a release action; its read-only helpers are not.
      found.push({ dir, what: 'lean-gate release' })
    } else if (n === 'php') {
      if (!a.some(x => x.v === '-l') && a.some(x => baseName(x.v) === 'zip.php')) found.push({ dir, what: 'zip.php' })
    } else if (['node', 'bash', 'sh'].includes(n)) {
      const script = a.find(x => !x.v.startsWith('-'))
      if (script !== undefined && baseName(script.v) === 'zip.php') found.push({ dir, what: 'zip.php' })
    }
  }
  return found
}

// Long options of git commit whose value is the next argument when no = joins it.
const COMMIT_VALUE = /^--(author|date|template|cleanup|trailer|fixup|squash|pathspec-from-file)$/

// tracker-git-codes: a `git commit`'s subject line (undefined with -F, -C or no -m, '' when the shell builds it), -a, and the
// pathspecs it names (the commit then takes only those paths).
// A PowerShell here-string (@'...'@) keeps its @ marks in the token; a $(cat <<EOF ...) message reads as '' here, so the
// caller takes its first line from the command text (heredocSubject).
export function commitArgs(rest: string[]): { subject?: string; all: boolean; paths: string[] } {
  let msg: string | undefined
  let file = false
  let all = false
  const paths: string[] = []
  for (let k = 0; k < rest.length; k++) {
    const x = rest[k] ?? ''
    if (x === '--') {
      paths.push(...rest.slice(k + 1))
      break
    }
    if (x === '--all') all = true
    else if (/^--(file|reuse-message|reedit-message)(=|$)/.test(x)) {
      file = true
      if (!x.includes('=')) k++
    } else if (x === '--message') {
      // The value is taken even when an earlier -m set the subject, so it is never read as a pathspec.
      const v = rest[++k] ?? ''
      msg ??= v
    } else if (x.startsWith('--message=')) msg ??= x.slice(10)
    else if (COMMIT_VALUE.test(x)) k++
    else if (/^-[a-zA-Z]/.test(x)) {
      // Bundled short flags: -am "msg", -mMSG. A flag that takes a value ends the bundle, and takes the next argument when it is last.
      for (let i = 1; i < x.length; i++) {
        const ch = x[i] ?? ''
        if (ch === 'a') all = true
        else if (ch === 'F' || ch === 'C' || ch === 'c') file = true
        else if (ch === 'm') {
          const v = i + 1 < x.length ? x.slice(i + 1) : (rest[++k] ?? '')
          msg ??= v
        }
        if ('FCct'.includes(ch) && i + 1 === x.length) k++
        if ('mFCctuS'.includes(ch)) break
      }
    } else if (!x.startsWith('-')) paths.push(x)
  }
  return { subject: file || msg === undefined ? undefined : (msg.replace(/^@\s*/, '').trim().split('\n')[0] ?? ''), all, paths }
}

// The branch a `git checkout -b <name>` or `git switch -c <name>` creates and moves to.
export function newBranch({ sub, rest }: GitCall): string | undefined {
  const k = rest.findIndex(v => (sub === 'checkout' && /^-[bB]$/.test(v)) || (sub === 'switch' && /^(-[cC]|--create|--force-create)$/.test(v)))
  return k < 0 ? undefined : rest[k + 1]
}
// shortcut: the first heredoc in the command; one written before the commit's own (cat > f <<EOF) is read instead, upgrade if that bites.
export const heredocSubject = (command: string) => /<<-?\s*['"]?\w+['"]?[^\n]*\n([^\n]*)/.exec(command)?.[1]?.trim() ?? ''

export const CODE_EDITED = /\.(php|js|jsx|ts|tsx|py|sh|css|scss)$/i
export const STATE_FILE = /(HANDOFF|STATE)[^/\\]*\.md$/i

export const isStateFile = (path: string, configured: string) => (configured !== '' ? norm(path).endsWith(norm(configured)) : STATE_FILE.test(path))

// ---- Rule 7: a test command is a test runner, or an interpreter running a test script. Lint and typecheck are not tests.
const TEST_NAMES = new Set(['phpunit', 'pytest', 'vitest', 'jest', 'pest', 'mocha', 'ava'])
// Tools whose `test` subcommand runs the tests: bun test, go test, cargo test, make test.
const TEST_SUBCOMMAND = new Set(['bun', 'deno', 'go', 'cargo', 'dotnet', 'make'])
const INTERPRETERS = new Set(['php', 'node', 'bash', 'sh', 'python', 'python3', 'py'])
const TEST_PATH = /(^|[\\/])tests?[\\/][^ ]*\.(php|js|mjs|sh)$/i
const TEST_SCRIPT = /(test|check|harness)[^/\\]*\.php$/i

// PHP_CodeSniffer or its fixer, run directly, through composer scripts or through lean-gate phpcs.
export function isPhpcsCommand(command: string): boolean {
  return allSegments(command).some(seg => {
    const t = exe(seg)
    const n = progName(t[0]?.v ?? '')
    const a = t.slice(1).map(x => x.v)
    if (n === 'phpcs' || n === 'phpcbf') return true
    if (n === 'lean-gate') return a[0] === 'phpcs'
    if (n === 'composer') return a[0] === 'run' && /^(lint|phpcs|cs)/.test(a[1] ?? '') || a[0] === 'lint' || a[0] === 'phpcs'
    return INTERPRETERS.has(n) && a.some(x => /(^|\/)phpc(s|bf)(\.phar)?$/.test(x))
  })
}

// lean-gate audit wporg, run directly or through bash.
export function isWporgAuditCommand(command: string): boolean {
  return allSegments(command).some(seg => {
    let a = exe(seg).map(x => x.v)
    if (INTERPRETERS.has(progName(a[0] ?? ''))) a = a.slice(1).filter(x => !x.startsWith('-'))
    return progName(a[0] ?? '') === 'lean-gate' && a[1] === 'audit' && a[2] === 'wporg'
  })
}

// svn global options that take a value (they can come before the subcommand).
const SVN_VALUE_OPTS = new Set(['--username', '--password', '--config-dir', '--config-option'])

// An `svn commit` / `svn ci` in the command: its message ('' when none is given), or no message when it comes from a file (-F).
// undefined when the command has no svn commit.
export function svnCommit(command: string): { message?: string } | undefined {
  for (const seg of allSegments(command)) {
    const a = exe(seg).map(x => x.v)
    if (progName(a[0] ?? '') !== 'svn') continue
    let i = 1
    while ((a[i] ?? '').startsWith('-')) i += SVN_VALUE_OPTS.has(a[i] ?? '') ? 2 : 1
    if (!['commit', 'ci'].includes(a[i] ?? '')) continue
    const rest = a.slice(i + 1)
    if (rest.some(x => x === '--file' || x.startsWith('--file=') || x.startsWith('-F'))) return {}
    for (let k = 0; k < rest.length; k++) {
      const x = rest[k] ?? ''
      if (x === '-m' || x === '--message') return { message: rest[k + 1] ?? '' }
      if (x.startsWith('--message=')) return { message: x.slice(10) }
      if (x.startsWith('-m')) return { message: x.slice(2) }
    }
    return { message: '' }
  }
  return undefined
}

// G14: a WordPress.org SVN commit message that says nothing about the change: empty, one word, or a stock phrase.
export const vagueCommitMessage = (msg: string) =>
  msg.trim().split(/\s+/).filter(Boolean).length < 2 || /^(update[sd]?|clean ?up|fix(es)?|wip|test|changes|minor( changes| fix(es)?)?|small fix(es)?|commit|tweaks?)\.?$/i.test(msg.trim())

// A program named through a variable set earlier in the same command (`C=/x/claude.exe; "$C" plugin test .`): its value. B9: the
// last assignment in a segment before this one wins, and only a leading NAME=value word is an assignment (never quoted text).
function varProgram(before: Tok[][], w: string): string {
  const name = /^\$\{?([A-Za-z_]\w*)\}?$/.exec(w)?.[1]
  if (name === undefined) return w
  let value = w
  for (const seg of before) {
    // PowerShell: `$x = "lean-gate"` and `$x="lean-gate"`.
    const [p, eq, v] = seg.map(t => t.v)
    if (seg.length === 3 && eq === '=' && p?.toLowerCase() === `$${name}`.toLowerCase()) value = v ?? w
    else if (seg.length === 1 && p?.toLowerCase().startsWith(`$${name}=`.toLowerCase())) value = p.slice(name.length + 2)
    for (const t of /^(export|declare|local|readonly|typeset)$/.test(seg[0]?.v ?? '') ? seg.slice(1) : seg) {
      if (!ENV_ASSIGN.test(t.v)) break
      if (t.v.startsWith(`${name}=`)) value = t.v.slice(name.length + 1)
    }
  }
  return value
}
// A word that is a variable the command set before it, as the words it stands for (`LG="node core/cli.mjs"; $LG settings list`).
function namedWords(segs: { seg: Tok[] }[], i: number, x: Tok): Tok[] {
  if (!x.v.startsWith('$')) return [x]
  const value = varProgram(segs.slice(0, i).map(s => s.seg), x.v)
  if (value === x.v) return [x]
  return x.q ? [{ v: value, q: true }] : value.split(/\s+/).filter(v => v !== '').map(v => ({ v, q: false }))
}

export function isTestCommand(command: string): boolean {
  const segs = allSegments(command)
  return segs.some((seg, i) => {
    const t = exe(seg)
    const w = t[0]?.v ?? ''
    const n = progName(w.startsWith('$') ? varProgram(segs.slice(0, i), w) : w)
    const a = t.slice(1).map(x => x.v)
    if (TEST_NAMES.has(n)) return true
    if (TEST_SUBCOMMAND.has(n)) return a[0] === 'test'
    if (['npm', 'pnpm', 'yarn', 'composer'].includes(n)) return a[0] === 'test' || (a[0] === 'run' && (a[1] ?? '').startsWith('test')) || (n === 'npm' && (a[0] ?? '') === 'run-script' && (a[1] ?? '').startsWith('test'))
    if (n === 'claude') return a[0] === 'plugin' && a[1] === 'test'
    if (!INTERPRETERS.has(n)) return false
    if (n === 'node' && a.includes('--test')) return true
    const k = a.findIndex(x => !x.startsWith('-'))
    const script = a[k]
    if (script === undefined) return false
    if (n === 'php' && progName(script) === 'artisan') return a[k + 1] === 'test'
    return TEST_NAMES.has(progName(script)) || TEST_PATH.test(script) || (n === 'php' && TEST_SCRIPT.test(script))
  })
}

// D36 output-limiter: the noisy program a command runs with nothing to limit its output, else undefined. Noisy: ssh with a
// remote command, wp list or query commands, curl to the screen, log readers and test runs. A limiter anywhere in the text
// counts (so one inside an ssh command's quotes does): head, tail, grep, wc, jq, awk, --fields, a count format, or a redirect.
// shortcut: the limiter is matched in the whole text, so a word like "head" in a URL passes; parse the remote command if that misleads
const SSH_VALUE_OPTS = new Set(['-p', '-i', '-l', '-o', '-F', '-J', '-L', '-R', '-D', '-b', '-c', '-E', '-e', '-m', '-O', '-Q', '-S', '-W', '-w', '-B'])
const LIMITER = /(^|[\s|;&(])(head|tail|grep|rg|wc|jq|awk|less|more|cut)(\s|$)|--fields\b|--field\b|--format[= ](count|ids)\b|--porcelain\b|(^|[^0-9&<>])>>?\s*[^\s&>]/
export function needsLimiter(command: string): string | undefined {
  if (LIMITER.test(command)) return undefined
  if (isTestCommand(command)) return 'a test run'
  for (const seg of allSegments(command)) {
    const t = exe(seg)
    const n = progName(t[0]?.v ?? '')
    const a = t.slice(1).map(x => x.v)
    if (n === 'ssh') {
      let words = 0
      for (let i = 0; i < a.length; i++) {
        const w = a[i] ?? ''
        if (SSH_VALUE_OPTS.has(w)) i++
        else if (!w.startsWith('-')) words++
      }
      if (words > 1) return 'ssh'
    }
    if (n === 'wp' && a.some(w => ['list', 'query', 'search', 'export', 'search-replace', 'get-all'].includes(w))) return 'wp'
    if (n === 'curl' && !a.some(w => /^(-[a-zA-Z]*[oOI][a-zA-Z]*|--output|--remote-name|--head)$/.test(w))) return 'curl'
    if (n === 'journalctl' && !a.some(w => /^(-n|--lines)/.test(w))) return 'journalctl'
    if (['docker', 'podman', 'kubectl'].includes(n) && a.includes('logs') && !a.some(w => w.startsWith('--tail'))) return `${n} logs`
    if (n === 'cat' && a.some(w => /\.log$/i.test(w))) return 'a log file'
  }
  return undefined
}

// D42 fast checks: a lint, syntax or static check (php -l, phpcs, pint, eslint, tsc, bash -n, shellcheck, phpstan, lean-gate checks).
export function isCheckCommand(command: string): boolean {
  return allSegments(command).some(seg => {
    const t = exe(seg)
    const n = progName(t[0]?.v ?? '')
    const a = t.slice(1).map(x => x.v)
    if (['phpcs', 'pint', 'eslint', 'tsc', 'shellcheck', 'phpstan', 'larastan'].includes(n)) return true
    if (n === 'php' || n === 'bash' || n === 'sh') return a.includes('-l') || a.includes('-n')
    if (n === 'lean-gate') return a[0] === 'checks' || a[0] === 'phpcs'
    if (['npm', 'pnpm', 'yarn'].includes(n)) return a[0] === 'run' && /^(lint|typecheck|check)/.test(a[1] ?? '')
    return false
  })
}

// D37: a command of two or more steps, in a form that matches the same sequence run again (spacing does not count).
export function sequenceKey(command: string): string | undefined {
  const segs = allSegments(command).filter(s => s.length > 0)
  if (segs.length < 2) return undefined
  return segs.map(s => s.map(t => t.v).join(' ')).join(' ; ').slice(0, 2000)
}

// Project registry: the projects the hub knows, matched by folder or by name. Detection reads; it never acts.
export type Project = { name: string; path: string; aliases: string[] }

export function parseRegistry(text: string | undefined): Project[] {
  const list = (() => {
    try {
      return JSON.parse(text ?? '[]') as unknown
    } catch {
      return []
    }
  })()
  if (!Array.isArray(list)) return []
  const out: Project[] = []
  for (const p of list) {
    const o = obj(p)
    if (typeof o.name !== 'string' || typeof o.path !== 'string' || o.name === '' || o.path === '') continue
    out.push({ name: o.name, path: norm(o.path), aliases: Array.isArray(o.aliases) ? o.aliases.filter((a): a is string => typeof a === 'string' && a.length >= 4) : [] })
  }
  return out.slice(0, 200)
}

// The project whose folder holds `cwd` (the longest path wins).
export function projectAt(reg: Project[], cwd: string): Project | undefined {
  const c = norm(cwd).toLowerCase()
  return reg.filter(p => c === p.path.toLowerCase() || c.startsWith(`${p.path.toLowerCase()}/`)).sort((a, b) => b.path.length - a.path.length)[0]
}

// ---- The vault's PROJECTS.md and RULES.md (E6): what a file tool's write to them changes for the gate.

// The text a Write, Edit or MultiEdit leaves; undefined when an edit's old text is not in the file as it stands.
export function editedText(tool: string, input: Record<string, unknown>, before: string): string | undefined {
  const lf = (v: unknown) => (typeof v === 'string' ? v.replace(/\r\n/g, '\n') : '')
  if (tool === 'Write') return lf(input.content)
  let text = lf(before)
  for (const raw of tool === 'MultiEdit' && Array.isArray(input.edits) ? input.edits : [input]) {
    const e = obj(raw)
    const from = lf(e.old_string)
    const to = lf(e.new_string)
    if (from === '') text = text === '' ? to : text
    else if (!text.includes(from)) return undefined
    else text = e.replace_all === true ? text.split(from).join(to) : text.replace(from, () => to)
  }
  return text
}

// Every gate tag with its level and hard mark, by the part of RULES.md it sits in.
function gateMarks(text: string): string {
  const { common, types } = ruleSections(text)
  const parts: [string, string][] = [['', common], ...Object.entries(types)]
  return parts.flatMap(([part, body]) => parseLayer(body, 'RULES.md', 'global').rules.flatMap(r => (r.gate === undefined ? [] : [`${part}|${r.gate}|${r.level ?? ''}|${r.hard}`]))).sort().join('\n')
}

// A write is the owner's where it changes what the gate reads: the project registry, or a rule's gate tag or level. `after`
// undefined: an edit that cannot be worked out counts as a change.
export function vaultDocChange(doc: 'PROJECTS.md' | 'RULES.md', before: string, after: string | undefined, vault: string): string | undefined {
  const same = after !== undefined && (doc === 'PROJECTS.md' ? sameRegistry(before, after, vault) : gateMarks(before) === gateMarks(after))
  return same ? undefined : doc === 'PROJECTS.md' ? 'a change to the project list in PROJECTS.md' : 'a change to a rule level in RULES.md'
}
