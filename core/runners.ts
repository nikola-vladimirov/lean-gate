// 4.0 P3 HD1: helper adapters are data, not code. Built-in entries for the tools lean-gate drove in 3.0, plus the owner's own in
// ~/.claude/lean-gate/runners.json (global only: a cloned repo never names a program). Pure: runners-cli.mjs reads the file.

// input: how the brief reaches the tool. file: the brief is brief.md in the job folder and the argv names it; stdin: brief.md is
// piped in; inline: brief.md and then every other file in the folder are piped in (a tool with no file tools, as Ollama).
// output: text (stdout is the answer), opencode-json (OpenCode's JSON events; the text parts are the answer), out-file (the tool
// writes {out} itself).
export type CliRunner = { type?: 'cli'; command: string; run: string[]; input: 'file' | 'stdin' | 'inline'; output: 'text' | 'opencode-json' | 'out-file' }
// HD3: any OpenAI-compatible server (LM Studio, omniroute, Ollama's /v1, any URL). key_env names the environment variable that
// holds its key (never the key itself). local: the server runs the models on this machine; a URL that is not localhost never is.
export type HttpRunner = { type: 'http'; url: string; key_env?: string; local: boolean }
// HD4: Claude Code headless. No base_url: the owner's own Claude login. base_url: a backend profile (HD4), its key from `token`
// (a literal that is no secret, as Ollama's) or from the environment variable `key_env` names.
export type ClaudeRunner = { type: 'claude'; base_url?: string; token?: string; key_env?: string; local: boolean }
export type Runner = CliRunner | HttpRunner | ClaudeRunner

const LOCAL_URL = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?(\/|$)/i
// HD7: the `local` scope admits only a helper that runs here.
export const isLocal = (r: Runner): boolean => {
  if (r.type === 'http') return r.local && LOCAL_URL.test(r.url)
  if (r.type === 'claude') return r.local && r.base_url !== undefined && LOCAL_URL.test(r.base_url)
  return true
}
// An Ollama model named `...:cloud` or `...-cloud` runs on Ollama's servers, whatever the helper.
export const isCloud = (model: string): boolean => /(?:^|[-:])cloud$/.test(model)
export const modelIsLocal = (r: Runner, model: string): boolean => isLocal(r) && !isCloud(model)

// Placeholders in `command` and `run`: {model} (the full id), {model_bare} (without its `runner/` prefix), {out}, {auto} (the
// global opencode_auto flag; dropped when off), {opencode_cli} (the global or scanned OpenCode program).
export const BUILTIN_RUNNERS: Record<string, Runner> = {
  opencode: {
    command: '{opencode_cli}',
    // D53: plan, OpenCode's agent that refuses file changes; runs only when the owner allows unconfined OpenCode at all.
    run: ['run', '--agent', 'plan', '--model', '{model}', '{auto}', '--format', 'json', '--file', 'brief.md', 'Do the task in the attached brief. Reply with the result only.'],
    input: 'file',
    output: 'opencode-json',
  },
  // shortcut: the gemini and codex on PATH are used, not the scanned path; pass the path when a machine has several
  gemini: { command: 'gemini', run: ['-p', 'Do the task in the brief above. The files it names are in this folder. Reply with the result only.'], input: 'stdin', output: 'text' },
  codex: { command: 'codex', run: ['exec', '--sandbox', 'read-only', '--skip-git-repo-check', '--output-last-message', '{out}', '-'], input: 'stdin', output: 'out-file' },
  ollama: { command: 'ollama', run: ['run', '{model_bare}'], input: 'inline', output: 'text' },
  // HP2: LM Studio's local server (only while its app is open) and omniroute, which routes to remote models with its own key.
  lmstudio: { type: 'http', url: 'http://localhost:1234/v1', local: true },
  omniroute: { type: 'http', url: 'http://localhost:20128/v1', key_env: 'OMNIROUTE_API_KEY', local: false },
  // HP3: Claude Code itself, on the owner's login or on a backend profile (ids claude/<model>, claude@<profile>/<model>).
  claude: { type: 'claude', local: false },
  'claude@ollama': { type: 'claude', base_url: 'http://localhost:11434', token: 'ollama', local: true },
  'claude@omniroute': { type: 'claude', base_url: 'http://localhost:20128', key_env: 'OMNIROUTE_API_KEY', local: false },
}

// Only a claude helper may carry an @profile part.
const NAME = /^[a-z][a-z0-9-]{0,30}(@[a-z][a-z0-9-]{0,30})?$/
const KEY_ENV = /^[A-Z_][A-Z0-9_]{0,60}$/
const INPUTS = ['file', 'stdin', 'inline'] as const
const OUTPUTS = ['text', 'opencode-json', 'out-file'] as const
// One argument per line goes to the shell, so a value may not hold a line break.
const oneLine = (s: unknown): s is string => typeof s === 'string' && s !== '' && !/[\r\n\0]/.test(s)

// The owner's runners.json merged over the built-ins: a valid entry adds or replaces one by name; problems say what was skipped.
export function runnersFrom(text: string | undefined): { runners: Record<string, Runner>; problems: string[] } {
  const runners: Record<string, Runner> = { ...BUILTIN_RUNNERS }
  const problems: string[] = []
  if (text === undefined || text.trim() === '') return { runners, problems }
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch {
    return { runners, problems: ['runners.json is not valid JSON: the built-in helpers only'] }
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return { runners, problems: ['runners.json is not an object: the built-in helpers only'] }
  for (const [name, v] of Object.entries(parsed as Record<string, unknown>)) {
    if (typeof v === 'object' && v !== null && (v as { type?: unknown }).type === 'claude') {
      const c = v as Partial<ClaudeRunner>
      const ok = NAME.test(name) && (name === 'claude' || name.startsWith('claude@'))
        && (c.base_url === undefined || (typeof c.base_url === 'string' && /^https?:\/\/[^\s]+$/.test(c.base_url)))
        && (c.token === undefined || (typeof c.token === 'string' && /^\S{1,200}$/.test(c.token)))
        && (c.key_env === undefined || (typeof c.key_env === 'string' && KEY_ENV.test(c.key_env)))
      if (!ok) {
        problems.push(`runners.json: ${name} skipped (a claude helper is named claude or claude@<name>, base_url is http(s)://..., token one word of at most 200 characters, key_env an environment variable name)`)
        continue
      }
      runners[name] = { type: 'claude', ...(c.base_url === undefined ? {} : { base_url: c.base_url }), ...(c.token === undefined ? {} : { token: c.token }), ...(c.key_env === undefined ? {} : { key_env: c.key_env }), local: c.local === true }
      continue
    }
    if (typeof v === 'object' && v !== null && (v as { type?: unknown }).type === 'http') {
      const h = v as Partial<HttpRunner>
      const ok = NAME.test(name) && !name.includes('@') && typeof h.url === 'string' && /^https?:\/\/[^\s]+$/.test(h.url) && (h.key_env === undefined || (typeof h.key_env === 'string' && KEY_ENV.test(h.key_env)))
      if (!ok) {
        problems.push(`runners.json: ${name} skipped (an http helper needs url http(s)://..., and key_env, when given, is an environment variable name)`)
        continue
      }
      runners[name] = { type: 'http', url: h.url as string, ...(h.key_env === undefined ? {} : { key_env: h.key_env }), local: h.local === true }
      continue
    }
    const e = v as Partial<CliRunner> | null
    const ok = NAME.test(name) && !name.includes('@') && typeof e === 'object' && e !== null && oneLine(e.command) && Array.isArray(e.run) && e.run.every(oneLine)
      && INPUTS.includes(e.input as CliRunner['input']) && OUTPUTS.includes(e.output as CliRunner['output'])
    if (!ok) {
      problems.push(`runners.json: ${name} skipped (needs command, run as a list of one-line strings, input file|stdin|inline, output text|opencode-json|out-file)`)
      continue
    }
    runners[name] = { command: e.command as string, run: e.run as string[], input: e.input as CliRunner['input'], output: e.output as CliRunner['output'] }
  }
  return { runners, problems }
}

export type Vars = { model: string; out: string; auto: boolean; opencodeCli: string }

// The program and its arguments for one run, placeholders filled; {auto} is dropped when the flag is off.
export const bareModel = (model: string) => (model.includes('/') ? model.slice(model.indexOf('/') + 1) : model)

export function argvFor(r: CliRunner, v: Vars): { program: string; args: string[] } {
  const bare = bareModel(v.model)
  const fill = (s: string) => s.replace(/\{model\}/g, v.model).replace(/\{model_bare\}/g, bare).replace(/\{out\}/g, v.out).replace(/\{opencode_cli\}/g, v.opencodeCli)
  return { program: fill(r.command), args: r.run.flatMap(a => (a === '{auto}' ? (v.auto ? ['--auto'] : []) : [fill(a)])) }
}

// HP2: the GET <url>/models the scan sends an http helper, as the node program that makes it. The helper's key reaches that process in its
// environment (LEAN_GATE_HTTP_KEY, empty for a server that needs none, so a variable of the same name in the owner's environment is never
// sent), never in its arguments: a command line shows in every process list. undefined when the helper names a key variable (key_env)
// that is not set, so the helper is skipped.
const MODELS_SCRIPT = 'fetch(process.argv[1] + "/models", { headers: process.env.LEAN_GATE_HTTP_KEY ? { authorization: "Bearer " + process.env.LEAN_GATE_HTTP_KEY } : {}, signal: AbortSignal.timeout(4000) }).then(r => r.json()).then(j => console.log((j.data || []).map(m => m.id).join("\\n"))).catch(() => {})'
export function modelsCall(r: HttpRunner, env: Record<string, string | undefined>): { args: string[]; env: Record<string, string> } | undefined {
  const key = r.key_env === undefined ? undefined : env[r.key_env]
  if (r.key_env !== undefined && (key === undefined || key === '')) return undefined
  return { args: ['-e', MODELS_SCRIPT, r.url.replace(/\/+$/, '')], env: { LEAN_GATE_HTTP_KEY: key ?? '' } }
}

// Settings Claude Code reads that would point a run at another server or model: a plain `claude` run drops them, so a parent
// session on another backend never redirects it.
const BACKEND_ENV = ['ANTHROPIC_BASE_URL', 'ANTHROPIC_AUTH_TOKEN', 'ANTHROPIC_MODEL', 'ANTHROPIC_DEFAULT_OPUS_MODEL', 'ANTHROPIC_DEFAULT_SONNET_MODEL', 'ANTHROPIC_DEFAULT_HAIKU_MODEL', 'CLAUDE_CODE_SUBAGENT_MODEL']

// HD4: the arguments and environment of one headless Claude Code run. Read-only for every kind (no Edit, Write, Bash, web or
// agents): seen 2026-12-17, acceptEdits let a headless run edit a file outside its folder, and the job folder is thrown away
// anyway, so code comes back as text like every helper's. `kind` stays in the signature for the job contract (P4). lean-gate's
// own hooks and ponytail are off inside it. A profile adds --bare (no hooks, plugins or CLAUDE.md; Claude Code then offers Read
// and Edit only, so Read is all that is left) and points every model alias at the one model. Reads stay inside the run's folder:
// nothing is passed to --allowedTools (a bare `Read` there pre-approves every path, which removes Claude Code's own working-folder
// limit, and a Grep or Glob rule with a path matches nothing), so a read inside the folder needs no approval and one outside is
// refused, and blockReadsOutsideWorkingDirectories keeps it refused whatever the owner's own permission rules allow.
export function claudeRunFor(r: ClaudeRunner, model: string, _kind: string, env: Record<string, string | undefined>): { args: string[]; env: Record<string, string> } {
  const m = bareModel(model)
  const args = ['-p', ...(r.base_url === undefined ? [] : ['--bare']), '--model', m, '--tools', 'Read,Grep,Glob',
    '--disallowedTools', 'Edit,Write,NotebookEdit,Bash,PowerShell,WebFetch,WebSearch,Agent,Task',
    '--permission-mode', 'default', '--strict-mcp-config', '--disable-slash-commands', '--no-session-persistence',
    '--settings', JSON.stringify({ enabledPlugins: { 'lean-gate@lean-gate': false, 'ponytail@ponytail': false }, permissions: { blockReadsOutsideWorkingDirectories: true } })]
  const clean: Record<string, string> = {}
  for (const [k, v] of Object.entries(env)) if (v !== undefined && !BACKEND_ENV.includes(k)) clean[k] = v
  if (r.base_url === undefined) return { args, env: clean }
  const key = r.token ?? (r.key_env === undefined ? undefined : env[r.key_env])
  if (key === undefined || key === '') throw new Error(`the ${r.key_env ?? 'key'} for ${r.base_url} is not set`)
  Object.assign(clean, { ANTHROPIC_BASE_URL: r.base_url, ANTHROPIC_API_KEY: key, ANTHROPIC_MODEL: m, ANTHROPIC_DEFAULT_OPUS_MODEL: m,
    ANTHROPIC_DEFAULT_SONNET_MODEL: m, ANTHROPIC_DEFAULT_HAIKU_MODEL: m, CLAUDE_CODE_SUBAGENT_MODEL: m })
  return { args, env: clean }
}
