// What the lean-gate panes know without Obsidian or the disk: names that go on a command line, how the command is started, plain
// words, and which notes to look at. No obsidian and no node imports, so `claude plugin test .` runs it.
import { noBom, type Helper, type HealthFix } from './parse'

export type Env = Record<string, string | undefined>

// ---- Names that reach a command line. Each is checked first, so nothing read from a note can turn into an option.

// A job folder, as `lean-gate job list` names it (core/jobs.ts JOB_DIR).
export const JOB_NAME = /^\d{4}-\d{2}-\d{2}-[a-z0-9][a-z0-9-]{0,43}$/
const TOOL_NAME = /^[a-z][a-z0-9-]{0,30}$/
const MODEL_NAME = /^[A-Za-z0-9_.:@/-]{1,120}$/
// A Health finding, as core/health.ts makes its id (a slug: lower-case letters, digits and dashes), never one that starts with a dash.
// parse.ts holds the same pattern for the list it reads; the tests check that the two agree.
export const FINDING_ID = /^[a-z0-9][a-z0-9-]{0,79}$/

// A helper and its model, as bin/lib/delegate.sh PREFER_ID writes it: tool/model or tool@profile/model.
export function isModelId(id: string): boolean {
  const slashAt = id.indexOf('/')
  if (slashAt < 1) return false
  const tool = id.slice(0, slashAt).split('@')
  return tool.length <= 2 && tool.every(part => TOOL_NAME.test(part)) && MODEL_NAME.test(id.slice(slashAt + 1))
}

export const VERDICTS = ['accepted', 'fixed', 'redone'] as const
export type Verdict = (typeof VERDICTS)[number]
// A fixed or redone verdict says why in at least this many characters, since the why becomes a lesson (core/board.ts MIN_WHY).
export const MIN_WHY = 8
const MAX_WHY = 500

// Text on one line, with control characters and runs of spaces made into one space, cut at max.
export function oneLine(s: string, max = MAX_WHY): string {
  const clean = Array.from(s, c => (c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127 ? ' ' : c)).join('')
  return clean.replace(/\s+/g, ' ').trim().slice(0, max)
}

const need = (ok: boolean, why: string): void => {
  if (!ok) throw new Error(why)
}

export function verdictProblem(word: string, why: string): string | undefined {
  if (!(VERDICTS as readonly string[]).includes(word)) return 'The answer is Accept, Fix or Redo.'
  if (word !== 'accepted' && oneLine(why).length < MIN_WHY) return `Say why in at least ${MIN_WHY} characters: it becomes a lesson.`
  return undefined
}

// The arguments of the lean-gate command for each thing the panes ask. A bad name throws a sentence for the owner.
export const LIST_JOBS = ['job', 'list']
export const LIST_HELPERS = ['runner', 'list']
export const LIST_MODELS = ['scan', 'status']
export const LIST_RUNS = ['board', 'export']
export const LIST_HEALTH = ['health', '--json']
export const LIST_PROJECTS = ['project', 'list']

export function verdictArgs(job: string, word: string, why = ''): string[] {
  need(JOB_NAME.test(job), `${oneLine(job, 40)} is not a job folder name.`)
  const bad = verdictProblem(word, why)
  if (bad !== undefined) throw new Error(bad)
  const text = oneLine(why)
  return ['job', 'verdict', job, word, ...(text === '' ? [] : [text])]
}

export function runArgs(job: string, model = ''): string[] {
  need(JOB_NAME.test(job), `${oneLine(job, 40)} is not a job folder name.`)
  need(model === '' || isModelId(model), `${oneLine(model, 40)} is not a helper id (tool/model).`)
  return ['job', 'run', job, ...(model === '' ? [] : [model])]
}

export function projectStatusArgs(dir: string): string[] {
  need(/^(?:[A-Za-z]:[\\/]|\/)/.test(dir), `${oneLine(dir, 60)} is not a full folder path.`)
  return ['project', 'status', '--path', dir]
}

export function healthFixArgs(id: string): string[] {
  need(FINDING_ID.test(id), `${oneLine(id, 40)} is not a finding id.`)
  return ['health', 'fix', id]
}

// ---- Starting the lean-gate command. It is a bash script, so on Windows it runs through Git Bash, as the lean-gate.cmd shim does.

export interface Settings {
  leanGate: string
  bash: string
}
export const DEFAULT_SETTINGS: Settings = { leanGate: '', bash: '' }

// What the vault's saved plugin data may hold: two short paths, nothing else. Anything else is dropped.
export function readSettings(data: unknown): Settings {
  const o = typeof data === 'object' && data !== null && !Array.isArray(data) ? (data as Record<string, unknown>) : {}
  const text = (v: unknown): string => (typeof v === 'string' && v.length <= 500 ? v.trim() : '')
  return { leanGate: text(o.leanGate), bash: text(o.bash) }
}

export interface Launch {
  file: string
  args: string[]
}
// script is what runs; bash is the program that runs it, or empty when script is a command that runs as it is.
export interface Where {
  script: string
  bash: string
}
export interface Machine {
  platform: string
  env: Env
  home: string
  isFile: (path: string) => boolean
}
export type Resolved = { where: Where } | { problem: string }

export const slash = (p: string): string => p.replace(/\\/g, '/')

export const launchFor = (w: Where, args: string[]): Launch => (w.bash === '' ? { file: w.script, args } : { file: w.bash, args: [w.script, ...args] })

// Where Git Bash usually is on Windows. System32's bash.exe is the Linux subsystem's: it would see other paths, so it is never used.
function gitBashes(env: Env): string[] {
  const roots = [env.ProgramFiles, env['ProgramFiles(x86)'], env.LOCALAPPDATA === undefined ? undefined : `${env.LOCALAPPDATA}/Programs`, 'C:/Program Files']
  return [env.CLAUDE_CODE_GIT_BASH_PATH, ...roots.map(r => (r === undefined || r === '' ? undefined : `${r}/Git/bin/bash.exe`))].flatMap(p => (p === undefined || p === '' ? [] : [slash(p)]))
}

export function findBash(setting: string, m: Machine): string | undefined {
  const given = slash(setting.trim())
  if (given !== '') return m.isFile(given) ? given : undefined
  if (m.platform !== 'win32') return 'bash'
  return gitBashes(m.env).find(p => m.isFile(p))
}

const WHERE_SETTING = 'Open Settings, then lean-gate, and give the path to the lean-gate file (bin/lean-gate).'

export function resolveWhere(s: Settings, m: Machine): Resolved {
  const given = slash(s.leanGate.trim())
  // A bare command name runs as it is, where the system can start it; Windows cannot start a script that way.
  if (given !== '' && !given.includes('/')) {
    return m.platform === 'win32' ? { problem: `${given} cannot be started on Windows by its name. ${WHERE_SETTING}` } : { where: { script: given, bash: '' } }
  }
  const claude = slash(m.env.CLAUDE_CONFIG_DIR || `${m.home}/.claude`)
  const script = (given === '' ? [`${claude}/plugins/marketplaces/lean-gate/bin/lean-gate`] : [given, `${given}/bin/lean-gate`]).find(p => m.isFile(p))
  if (script === undefined) {
    return { problem: given === '' ? `lean-gate was not found where Claude Code keeps it. ${WHERE_SETTING}` : `There is no lean-gate file at ${given}. ${WHERE_SETTING}` }
  }
  const bash = findBash(s.bash, m)
  if (bash === undefined) return { problem: 'Git Bash was not found. Install Git for Windows, or give the path to its bash.exe in Settings, then lean-gate.' }
  return { where: { script, bash } }
}

// A program on the PATH, as the system would find it (on Windows also with .exe, .cmd and the like added).
export function onPath(name: string, env: Env, platform: string, isFile: (path: string) => boolean): string | undefined {
  const win = platform === 'win32'
  const exts = win ? ['', ...(env.PATHEXT ?? '.EXE;.CMD;.BAT').toLowerCase().split(';').filter(e => e !== '')] : ['']
  for (const dir of (env.PATH ?? env.Path ?? '').split(win ? ';' : ':')) {
    if (dir === '') continue
    for (const ext of exts) {
      const file = `${slash(dir).replace(/\/+$/, '')}/${name}${ext}`
      if (isFile(file)) return file
    }
  }
  return undefined
}

// ---- Plain words (docs/PLAN-4.0.md "Plain words")

const CAREFUL = new Map([['Lean', 'Quick'], ['Balanced', 'Normal'], ['Quality', 'Careful'], ['Local', 'Private']])
// How careful a folder is, in the owner's words; a mode the owner made keeps its own name.
export const carefulWord = (mode: string): string => CAREFUL.get(mode) ?? mode

const STATUS = new Map([
  ['draft', 'Not run yet'],
  ['running', 'Running'],
  ['waiting', 'Waiting for you'],
  ['accepted', 'Accepted'],
  ['fixed', 'Fixed by hand'],
  ['redone', 'Sent back to redo'],
  ['failed', 'Failed its check'],
])
export const statusWord = (s: string): string => STATUS.get(s) ?? s

const KIND = new Map([['read', 'Reading'], ['code', 'Coding'], ['review', 'Reviewing']])
export const kindWord = (k: string): string => KIND.get(k) ?? k

// The first line of a job's check.md (or the word `job list` prints for it), as a short phrase.
export const checkWord = (check: string): string => {
  if (check === 'pass') return 'passed'
  if (check === 'none' || check === '') return 'none yet'
  return check.startsWith('fail') ? `failed${check.slice(4)}` : check
}

// A vault path joined to a folder of the vault ('' is the vault itself).
export const inFolder = (folder: string, rest: string): string => (folder === '' ? rest : `${folder}/${rest}`)

// A helper in a sentence, for the owner who has not read runners.json.
export function describeHelper(h: Helper): string {
  const where = h.local === undefined ? '' : h.local ? ' (its models run on this PC)' : ' (its models do not run on this PC)'
  if (h.kind === 'claude') return h.url === undefined ? 'Claude Code on your Claude login' : `Claude Code on the server at ${h.url}${where}`
  if (h.kind === 'http') return `A server at ${h.url ?? ''}${where}`
  return h.program === undefined || h.program.startsWith('{') ? 'Runs the program the last scan found' : `Runs the program ${h.program}`
}

// A count with its word: 1 file, 2 files. The count may be the ? that job list prints for a job it cannot read.
export const plural = (n: string | number, word: string): string => `${n} ${word}${String(n) === '1' ? '' : 's'}`

// ---- How a helper signs in. lean-gate never signs in for the owner and never keeps a key: it names the command to run, or the
// environment variable that holds the key.

export interface SignIn {
  how: 'login' | 'key' | 'none'
  command?: string
  keyEnv?: string
  text: string
}

const SIGN_IN = new Map<string, SignIn>([
  ['claude', { how: 'login', command: 'claude', text: 'Uses your Claude login. Run claude once and sign in if it asks.' }],
  ['claude@ollama', { how: 'login', command: 'ollama signin', text: "Runs on the Ollama on this PC. Local models need no sign-in; Ollama's cloud models need ollama signin." }],
  ['ollama', { how: 'login', command: 'ollama signin', text: "Local models need no sign-in. Ollama's cloud models need ollama signin." }],
  ['codex', { how: 'login', command: 'codex login', text: 'Sign in once with codex login.' }],
  ['gemini', { how: 'login', command: 'gemini', text: 'Run gemini once and sign in when it asks.' }],
  ['opencode', { how: 'login', command: 'opencode auth login', text: 'Connects the accounts OpenCode uses.' }],
  ['lmstudio', { how: 'none', text: 'No sign-in. Open the LM Studio app and start its local server.' }],
])

export function signInFor(h: Pick<Helper, 'name' | 'kind' | 'keyEnv'>): SignIn {
  if (h.keyEnv !== undefined) {
    return { how: 'key', keyEnv: h.keyEnv, text: `Needs an API key in the environment variable ${h.keyEnv}. Set it in Windows, never in the vault.` }
  }
  const known = SIGN_IN.get(h.name)
  if (known !== undefined) return known
  return h.kind === 'http' ? { how: 'none', text: 'No sign-in. The server has to be running.' } : { how: 'none', text: "Signs in with its own tool: see that tool's help." }
}

// What to try, to say whether a helper is up. A server is asked on this PC only; a program is looked for on the PATH; a tool the
// scan found under the helper's own name is looked up there.
export type Probe = { url: string } | { program: string } | { own: string } | { skip: string }

// Whether an address is an http(s) server on this PC. Nothing else is ever asked.
export function isLocalUrl(url: string): boolean {
  try {
    const u = new URL(url)
    return (u.protocol === 'http:' || u.protocol === 'https:') && ['localhost', '127.0.0.1', '[::1]'].includes(u.hostname)
  } catch {
    return false
  }
}

export function probeFor(h: Helper): Probe {
  if (h.kind === 'cli') {
    // {opencode_cli} and the like name no program here: the scan found the tool under the helper's own name.
    return h.program === undefined || h.program.startsWith('{') ? { own: h.name } : { program: h.program }
  }
  if (h.url === undefined) return { program: 'claude' }
  if (!isLocalUrl(h.url)) return { skip: 'Not checked: the server is not on this PC.' }
  return { url: h.kind === 'http' ? `${h.url.replace(/\/+$/, '')}/models` : h.url }
}

// ---- Health: what the window says before a Fix, and what the pane says after it

// What the window before a Fix says it will do. Only a Fix of kind run changes files, and it makes a backup first; the owner's Fix
// and the one that needs a choice are never run by Health, only shown, so they change nothing.
export function fixPlan(fix: HealthFix): string[] {
  const rule = '(A Fix that Health does run makes a backup first.)'
  if (fix.kind === 'run') return [fix.does, 'A backup is made first. When it is done it says what it did and how to undo it.']
  if (fix.kind === 'owner') return [`This one is yours to run, because ${fix.why}.`, `Health does not run it: it shows you the command (${fix.command}) to run in a terminal. Nothing is changed. ${rule}`]
  return [`This one needs your choice. ${fix.steps}`, `Health does not run it: it shows you the steps. Nothing is changed. ${rule}`]
}

export interface FixShown {
  how: 'done' | 'refused' | 'unknown' | 'yours' | 'stopped'
  // One sentence for the top of the answer; what the command printed goes under it.
  headline: string
  // Exit 3 when the Fix is the owner's: the command to run in a terminal, as the Fix printed it.
  command?: string
}

const MAX_COMMAND = 2000

// core/health-cli.mjs runFix prints an owner's Fix as `Not run: <title>`, `This one is yours to run, because <why>:` and the command
// on a line of its own, two spaces in. The command is read from there and nowhere else: it is shown and copied, never run.
function printedCommand(out: string): string | undefined {
  const rows = out.replace(/\r/g, '').split('\n')
  const at = rows.findIndex(l => l.startsWith('This one is yours to run'))
  const next = at < 0 ? '' : rows[at + 1] ?? ''
  const command = /^ {2}\S/.test(next) ? next.trim() : ''
  return command === '' || command.length > MAX_COMMAND ? undefined : command
}

// What `lean-gate health fix <id>` ended with: exit 0 done, 1 refused or failed, 2 no such finding, 3 not run because the Fix is the
// owner's or needs a choice. A command that could not start, was stopped, or ended any other way is `stopped`. Every Fix that is done
// prints what it did, so an exit 0 that printed nothing did not run: bin/lean-gate exits 0 when it finds no node, with a note on stderr.
export function fixShown(r: { code?: number; out: string; problem?: string }): FixShown {
  if (r.problem !== undefined || r.code === undefined) return { how: 'stopped', headline: 'The Fix could not run, or was stopped. It says:' }
  if (r.code === 0) return r.out.trim() === '' ? { how: 'stopped', headline: 'The Fix printed nothing, so it did not run. It says:' } : { how: 'done', headline: 'Done.' }
  if (r.code === 1) return { how: 'refused', headline: 'The Fix was refused or did not finish. lean-gate says:' }
  if (r.code === 2) return { how: 'unknown', headline: 'lean-gate does not list this finding now: it may be fixed already. It says:' }
  if (r.code === 3) {
    const command = printedCommand(r.out)
    return command === undefined ? { how: 'yours', headline: 'Not run. Health does not do this one for you. It says:' } : { how: 'yours', headline: 'Not run. Run this yourself in a terminal:', command }
  }
  return { how: 'stopped', headline: `The Fix stopped with exit code ${r.code}. It says:` }
}

// ---- Which notes to look at. Paths are vault paths; the filters are Obsidian's "Excluded files".

// An entry of Excluded files that is a plain name or path with at most one * (as in *-reference/): the text before the star and the
// text after it. An entry written /like this/ is a regular expression in Obsidian; it is not read here, so a vault file never
// makes this code build a pattern.
export interface Matcher {
  head: string
  tail: string | undefined
}

export function filterMatchers(filters: readonly string[]): Matcher[] {
  const out: Matcher[] = []
  for (const raw of filters.slice(0, 200)) {
    const f = raw.trim()
    const parts = f.split('*')
    if (f === '' || f.length > 120 || parts.length > 2 || (f.length > 1 && f.startsWith('/') && f.endsWith('/'))) continue
    out.push({ head: parts[0] ?? '', tail: parts[1] })
  }
  return out
}

// Whether a path holds the entry from the start of one of its folders or files, with the text after the star in the same name.
export function isExcluded(path: string, matchers: readonly Matcher[]): boolean {
  // The places a folder or file name starts: the start of the path, and after each slash.
  const starts = [0]
  for (let i = path.indexOf('/'); i >= 0; i = path.indexOf('/', i + 1)) starts.push(i + 1)
  return matchers.some(({ head, tail }) =>
    starts.some(at => {
      if (!path.startsWith(head, at)) return false
      if (tail === undefined) return true
      const from = at + head.length
      const found = path.indexOf(tail, from)
      return found >= 0 && !path.slice(from, found).includes('/')
    }),
  )
}

// A project holds its AGENTS.md at most this deep (Groundhogg/groundhogg-custom is two).
const PROJECT_DEPTH = 2

// The job a note belongs to, when the note is a job's CONTEXT.md. project is its folder in the vault ('' for the vault itself).
export function jobOf(path: string): { project: string; name: string } | undefined {
  const parts = path.split('/')
  const name = parts.at(-2) ?? ''
  if (parts.at(-1) !== 'CONTEXT.md' || parts.at(-3) !== 'jobs' || parts.at(-4) !== 'docs' || !JOB_NAME.test(name)) return undefined
  return { project: parts.slice(0, -4).join('/'), name }
}

export interface VaultIndex {
  projects: string[]
  jobProjects: string[]
  boardProjects: string[]
}

// One pass over the vault's paths. A project is a folder with an AGENTS.md, not the workspace's own (a name starting with _ or .).
export function indexVault(paths: readonly string[], matchers: readonly Matcher[]): VaultIndex {
  const projects = new Set<string>()
  const jobs = new Set<string>()
  const boards = new Set<string>()
  for (const p of paths) {
    if (isExcluded(p, matchers)) continue
    const parts = p.split('/')
    const file = parts.at(-1)
    const job = file === 'CONTEXT.md' ? jobOf(p) : undefined
    if (job !== undefined) jobs.add(job.project)
    else if (file === 'BOARD.md' && parts.at(-2) === 'docs') boards.add(parts.slice(0, -2).join('/'))
    else if (file === 'AGENTS.md' && parts.length > 1 && parts.length - 1 <= PROJECT_DEPTH) {
      const dir = parts.slice(0, -1)
      if (!dir.some(s => s.startsWith('_') || s.startsWith('.'))) projects.add(dir.join('/'))
    }
  }
  return { projects: byLower(projects), jobProjects: byLower(jobs), boardProjects: byLower(boards) }
}

// By lower-case text, not by locale: the same order on every machine.
export const byLower = (s: Iterable<string>): string[] => [...s].sort((a, b) => (a.toLowerCase() < b.toLowerCase() ? -1 : a.toLowerCase() > b.toLowerCase() ? 1 : 0))

// What `lean-gate project list` printed, as folders of the vault: each registered path under base (the vault's full path) that is
// one of the vault's folders, spelled as the vault spells it. The vault itself and paths outside it are left out. undefined when the
// output is not the JSON list (a lean-gate older than the command), so the caller falls back to the AGENTS.md scan.
export function vaultProjects(out: string, base: string, folders: readonly string[]): string[] | undefined {
  let raw: unknown
  try {
    raw = JSON.parse(out)
  } catch {
    return undefined
  }
  if (!Array.isArray(raw)) return undefined
  const norm = (p: string): string => slash(p).toLowerCase().replace(/\/+$/, '')
  const root = `${norm(base)}/`
  const known = new Map(folders.map(f => [norm(f), f]))
  const found = new Set<string>()
  for (const e of raw.slice(0, 2000)) {
    const path: unknown = typeof e === 'object' && e !== null ? (e as { path?: unknown }).path : undefined
    if (typeof path !== 'string' || !norm(path).startsWith(root)) continue
    const folder = known.get(norm(path).slice(root.length))
    if (folder !== undefined && folder !== '') found.add(folder)
  }
  return byLower(found)
}

// D45: a note whose first line is this is a placeholder the owner still has to fill. head is the start of the file. The same rule as
// core/placeholders.ts (a BOM, spaces and the case of the mark are ignored); lean.test.ts checks the two agree.
export const PLACEHOLDER = '<!-- needs-input -->'
export function isPlaceholder(head: string): boolean {
  const first = noBom(head).split(/\r?\n/, 1)[0] ?? ''
  return first.trim().toLowerCase() === PLACEHOLDER
}

// What the Now pane calls a placeholder: the first heading after the mark, else the file name without .md (as core/placeholders.ts).
export function placeholderTitle(path: string, head: string): string {
  for (const line of noBom(head).split(/\r?\n/).slice(1)) {
    const title = /^#\s/.test(line) ? line.slice(1).trim() : ''
    if (title !== '') return title
  }
  const name = path.split(/[\\/]/).pop() ?? ''
  return name.endsWith('.md') ? name.slice(0, -3) : name
}

// Runs fn over items, at most `limit` at a time, and returns the answers in the order of the items.
export async function mapLimit<T, R>(items: readonly T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const queue = items.entries()
  const done: [number, R][] = []
  const worker = async (): Promise<void> => {
    for (const [i, item] of queue) done.push([i, await fn(item)])
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker))
  return done.sort((a, b) => a[0] - b[0]).map(([, r]) => r)
}

export const clip = (s: string, max: number): string => (s.length > max ? `${s.slice(0, max - 3)}...` : s)
