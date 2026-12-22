// 4.0 P8 batch 5: the rules of delegation and of a job's run, ported from bin/lib/delegate.sh and bin/lib/jobs.sh. Pure: core/delegate-cli.mjs
// reads the files, asks the scan and starts the helpers, and core/jobs-cli.mjs runs a job around it. Every sentence they print on a
// refusal is here or in them, worded as the shell said it.

export const DELEGATE_CFG = '.lean-project'
// A project file is a few key=value lines: a file over this is not one, and is not read.
export const MAX_CFG = 65536
// Runners removed in 2.0: a config that still names one says so and falls back.
export const DELEGATE_REMOVED = ['llama', 'ollama', 'unsloth', 'aider', 'goose']
export const DEFAULT_OPENCODE_MODEL = 'opencode/deepseek-v4.1-flash-free'
// 4.0 D53: an OpenCode run cannot be held in, so it runs only when the owner sets "opencode_unconfined": true in the global file.
export const OPENCODE_SUSPENDED = 'lean-gate: OpenCode runs are suspended (4.0 D53: an OpenCode run can run shell commands, write files and start subagents whatever lean-gate asks). Use a kind run (read, code or review) with an ollama/ or claude@ollama/ model, or the owner sets "opencode_unconfined": true in ~/.claude/lean-gate.json'
// D29: the answer starts with a summary and stays short; what the helper reads is the in side of the ledger row.
export const OUTPUT_LINE = 'Output: start with a summary of at most three lines, then the result. Keep the whole reply under 800 words unless the brief asks for more.'

// A preferred model id: runner[@profile]/model. The repo file is untrusted, so only ids of this shape reach the scan.
// eslint-disable-next-line security/detect-unsafe-regex -- every quantifier is bounded (30, 30, 120), so it cannot backtrack badly
export const PREFER_ID = /^[a-z][a-z0-9-]{0,30}(@[a-z][a-z0-9-]{0,30})?\/[A-Za-z0-9_.:@/-]{1,120}$/
export const validPreferId = (id: string): boolean => PREFER_ID.test(id)
// The model a tier may name: one word, so a cloned repo cannot slip extra arguments into the runner.
export const OPENCODE_MODEL = /^opencode(-go)?\/[A-Za-z0-9_.-]{1,60}$/

// The value of the last `key=` line of a project file, with every CR taken out (sed -n "s/^key=//p" | tail -n 1 | tr -d '\r'). The
// key is matched as written: sed took the dot of `prefer.code` for any character.
export function cfgGet(text: string | undefined, key: string): string {
  let value = ''
  for (const line of (text ?? '').split('\n')) if (line.startsWith(`${key}=`)) value = line.slice(key.length + 1)
  return value.replace(/\r/g, '')
}

// 4.0 HD5: the project file says whether, not which. delegate=on|off wins; without it the old runner= decides (none or no file:
// off; any other runner: on), so no existing file needs editing.
export function delegateOn(delegate: string, runner: string): boolean {
  if (delegate === 'on') return true
  return delegate === '' && runner !== '' && runner !== 'none'
}

// The project's prefer.<kind> ids in order: at most 5 valid ones; the others are named in `notes` and dropped. An empty entry is
// skipped without a word. (The shell dropped the last entry when the file's line had no line end after it; here it is kept.)
export function preferList(raw: string, kind: string): { ids: string[]; notes: string[] } {
  const ids: string[] = []
  const notes: string[] = []
  for (const id of raw.split(',')) {
    if (id === '') continue
    if (!validPreferId(id)) notes.push(`lean-gate: prefer.${kind} in ${DELEGATE_CFG}: ${id} is not a model id, skipped`)
    else if (ids.length >= 5) notes.push(`lean-gate: prefer.${kind} in ${DELEGATE_CFG}: more than 5 models, ${id} skipped`)
    else ids.push(id)
  }
  return { ids, notes }
}

const words = (text: string): string[] => text.split(/[ \t\n]+/).filter(word => word !== '')

// Runners to try in order: the chosen one, then the fallbacks (default opencode), no repeats. Empty when the project does not
// delegate, so the work stays with Claude. A removed runner is named in `notes`, once, and skipped.
export function delegateChain(delegate: string, runner: string, fallback: string): { chain: string[]; notes: string[] } {
  const notes: string[] = []
  if (!delegateOn(delegate, runner)) return { chain: [], notes }
  // delegate=on with no runner (or runner=none): OpenCode, the one CLI runner the tiers use.
  if (runner === '' || runner === 'none') return { chain: ['opencode'], notes }
  const seen = new Set<string>()
  let opencode = false
  for (const name of [...words(runner), ...words((fallback === '' ? 'opencode' : fallback).replace(/,/g, ' '))]) {
    if (seen.has(name)) continue
    seen.add(name)
    if (DELEGATE_REMOVED.includes(name)) notes.push(`lean-gate: runner ${name} in ${DELEGATE_CFG} was removed in 2.0; falling back (runners now: none, opencode)`)
    if (name === 'opencode') opencode = true
  }
  return { chain: opencode ? ['opencode'] : [], notes }
}

// ---- The global config: what runs and whether it may act unasked come from here only, never from a repo's .lean-project.

export type Config = Record<string, unknown>
export const asConfig = (value: unknown): Config => (value !== null && typeof value === 'object' && !Array.isArray(value) ? (value as Config) : {})

// The Go model ("opencode_go"), empty while Go is off. Global only: a cloned repo cannot spend the subscription.
export function goModel(config: Config): string {
  const value = config.opencode_go
  return typeof value === 'string' && /^opencode-go\/[A-Za-z0-9_.-]+$/.test(value) ? value : ''
}
// "opencode_cli" is a path (backslashes become slashes); empty when the file names none.
export function runnerCliOf(config: Config): string {
  const value = config.opencode_cli
  return typeof value === 'string' ? value.replace(/\\/g, '/') : ''
}
export const runnerAutoOf = (config: Config): boolean => config.opencode_auto === true
// 4.0 D53: OpenCode runs only when this is the boolean true.
export const opencodeUnconfinedOf = (config: Config): boolean => config.opencode_unconfined === true

// The model for a tier: go (the Go model) or free (the project's free model, else the default). No tier: the project's model, where an
// opencode-go/ one counts only while Go is on. `projectModel` is the project file's opencode_model, as written.
export function tierModel(tier: string, projectModel: string, go: string): string {
  const model = OPENCODE_MODEL.test(projectModel) ? projectModel : ''
  const free = /^opencode\/.*-free$/.test(model)
  if (tier === 'go') return go
  if (tier === 'free') return free ? model : DEFAULT_OPENCODE_MODEL
  if (free) return model
  if (model.startsWith('opencode-go/')) return go !== '' ? model : DEFAULT_OPENCODE_MODEL
  return DEFAULT_OPENCODE_MODEL
}

// The folder mode's outside delegation (D3, D65 C5): what stops this run before anything is chosen, or undefined.
export function scopeRefusal(scope: string, third: string): string | undefined {
  if (scope === 'off') return "lean-gate: outside delegation is off in this folder's mode: do the work here"
  if (scope === 'read' && (third === 'code' || third === 'review')) return "lean-gate: this folder's mode sends only reading outside: do the work here"
  if (scope === 'local' && (third === '' || third === 'free' || third === 'go')) return `lean-gate: this folder's mode allows local models only, not the ${third === '' ? 'default' : third} tier: do the work here`
  return undefined
}

// ---- delegate set

// Why `delegate set <key> <value>` refuses, in the shell's words, or undefined. `goOn`: the global opencode_go names a Go model.
export function setProblem(key: string, value: string, goOn: boolean): string | undefined {
  switch (key) {
    case 'runner':
      return value === 'none' || value === 'opencode' ? undefined : 'delegate set: runner is none or opencode'
    case 'fallback':
      return value === 'none' || value === 'opencode' ? undefined : 'delegate set: fallback is opencode or none'
    case 'delegate':
      return value === 'on' || value === 'off' ? undefined : 'delegate set: delegate is on or off'
    case 'prefer.read':
    case 'prefer.code':
    case 'prefer.review': {
      const ids = value.split(',')
      if (!ids.every(validPreferId)) return `delegate set: ${key} holds something that is not a model id (runner/model, as ollama/qwen3:8b), or an empty entry`
      return ids.length <= 5 ? undefined : `delegate set: ${key} takes at most 5 models`
    }
    case 'opencode_cli':
    case 'opencode_auto':
      return `delegate set: ${key} is global only (a repo file could name its own program): set "${key}" in ~/.claude/lean-gate.json`
    case 'opencode_model':
      if (/^opencode\/[A-Za-z0-9_.-]{1,60}$/.test(value) && value.endsWith('-free')) return undefined
      if (value.startsWith('opencode-go/')) {
        if (!goOn) return 'delegate set: OpenCode Go is off: the owner sets opencode_go in _lean/who-does-what.md, or file it with lean-gate request add'
        if (OPENCODE_MODEL.test(value)) return undefined
      }
      return 'delegate set: opencode_model must be an opencode/*-free model, or opencode-go/* while Go is on'
    default:
      return `delegate set: unknown key ${key} (delegate, prefer.read, prefer.code, prefer.review, runner, fallback, opencode_model)`
  }
}

// The project file with `key=value` as its one line for the key: every old line for it goes, the rest stays byte for byte, and the
// new line goes last, on a line of its own (the shell glued it to a last line that had no line end).
export function setCfgText(text: string, key: string, value: string): string {
  const lines = text.split('\n')
  if (lines[lines.length - 1] === '') lines.pop()
  return `${lines.filter(line => !line.startsWith(`${key}=`)).map(line => `${line}\n`).join('')}${key}=${value}\n`
}

// ---- The run

// The `@file` lines of a brief as the card lists them: the path after `@file` and its white space, CRs out, trailing white space cut.
export function cardFiles(brief: string): string[] {
  const files: string[] = []
  for (const line of brief.split('\n')) {
    const head = /^@file[ \t\v\f\r]+/.exec(line)
    if (head === null) continue
    const file = line.slice(head[0].length).replace(/\r/g, '').replace(/[ \t\v\f]+$/, '')
    if (file !== '') files.push(file)
  }
  return files
}

export type Spec = { input: string; output: string; program: string; args: string[] }
// What `lean-gate runner spec` printed: line 1 the input mode, line 2 the output mode, line 3 the program, then one argument per
// line. Trailing line ends do not count (the shell's $(...) took them off, so a last empty argument was lost there too).
export function parseSpec(text: string): Spec | undefined {
  const [input, output, program, ...args] = text.replace(/\n+$/, '').split('\n')
  return input === undefined || output === undefined || program === undefined ? undefined : { input, output, program, args }
}

// OpenCode's JSON events, one per line: the answer is the text parts, then a line end. A line that is no event is skipped.
export function opencodeText(raw: string): string {
  let answer = ''
  for (const line of raw.split('\n')) {
    try {
      const event = JSON.parse(line) as { type?: unknown; part?: { text?: unknown } } | null
      if (event?.type === 'text' && typeof event.part?.text === 'string') answer += event.part.text
    } catch {
      // not an event
    }
  }
  return `${answer}\n`
}

// A failed helper still leaves a line end in the file, so an answer is a byte that is not white space (the C locale's: 9 to 13, 32).
export function hasAnswer(bytes: Uint8Array): boolean {
  for (const b of bytes) if (b !== 32 && (b < 9 || b > 13)) return true
  return false
}

// sort -V for the folder names of the OpenCode desktop app (2.5.1-x64 before 2.6.1-x64, 2.9.0 before 2.10.0): digit runs by value,
// everything else byte by byte. shortcut: GNU's rules for ~ and suffixes are not copied; upgrade if a version folder ever needs them
export function versionCompare(a: string, b: string): number {
  const chunks = (s: string) => s.match(/\d+|\D+/g) ?? []
  const [x, y] = [chunks(a), chunks(b)]
  for (let i = 0; i < Math.min(x.length, y.length); i++) {
    // eslint-disable-next-line security/detect-object-injection -- i is the loop's own counter
    const [p, q] = [x[i] ?? '', y[i] ?? '']
    const numbers = /^\d/.test(p) && /^\d/.test(q)
    const order = numbers ? BigInt(p) - BigInt(q) : p < q ? -1n : p > q ? 1n : 0n
    if (order !== 0n) return order < 0n ? -1 : 1
  }
  return x.length - y.length
}

// The name of a sandbox or trial folder lean-gate made (mktemp's six characters): the only kind it removes, so a wrong path
// handed to the cleanup never removes anything else.
export const sandboxName = (name: string): boolean => /^lean-gate-(run|trial)\.\w{6}$/.test(name)
// The names the sweep looks at (the shell's lean-gate-run.* and lean-gate-trial.*); it removes one only when it is a sandbox name too.
export const oldSandboxName = (name: string): boolean => /^lean-gate-(run|trial)\./.test(name)

// The file `job run` reserved for an answer (job brief made it): docs/jobs/<date>-<name>/output/answer*.md, the only file a failed run
// removes, and only while it holds nothing.
export const reservedOutput = (path: string): boolean => /\/docs\/jobs\/\d{4}-\d{2}-\d{2}-[^/]+\/output\/answer[^/]*\.md$/.test(path.replace(/\\/g, '/'))

// The newest card a delegate printed (its last `card D<n>: ...` line), for the job that ran it.
export function lastCard(lines: string[]): string | undefined {
  let found: string | undefined
  for (const line of lines) found = /^card (D[0-9]+):/.exec(line)?.[1] ?? found
  return found
}

// What the inline mode (Ollama has no file tools) sends after the brief for each other file of the sandbox.
export const inlineHeader = (relative: string): string => `\n--- file: ${relative} ---\n`
