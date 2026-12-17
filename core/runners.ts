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
export type Runner = CliRunner | HttpRunner

const LOCAL_URL = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?(\/|$)/i
// HD7: the `local` scope admits only a helper that runs here.
export const isLocal = (r: Runner): boolean => r.type === 'http' ? r.local && LOCAL_URL.test(r.url) : true

// Placeholders in `command` and `run`: {model} (the full id), {model_bare} (without its `runner/` prefix), {out}, {auto} (the
// global opencode_auto flag; dropped when off), {opencode_cli} (the global or scanned OpenCode program).
export const BUILTIN_RUNNERS: Record<string, Runner> = {
  opencode: {
    command: '{opencode_cli}',
    run: ['run', '--model', '{model}', '{auto}', '--format', 'json', '--file', 'brief.md', 'Do the task in the attached brief. Reply with the result only.'],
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
}

const NAME = /^[a-z][a-z0-9-]{0,30}$/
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
    if (typeof v === 'object' && v !== null && (v as { type?: unknown }).type === 'http') {
      const h = v as Partial<HttpRunner>
      const ok = NAME.test(name) && typeof h.url === 'string' && /^https?:\/\/[^\s]+$/.test(h.url) && (h.key_env === undefined || (typeof h.key_env === 'string' && /^[A-Z_][A-Z0-9_]{0,60}$/.test(h.key_env)))
      if (!ok) {
        problems.push(`runners.json: ${name} skipped (an http helper needs url http(s)://..., and key_env, when given, is an environment variable name)`)
        continue
      }
      runners[name] = { type: 'http', url: h.url as string, ...(h.key_env === undefined ? {} : { key_env: h.key_env }), local: h.local === true }
      continue
    }
    const e = v as Partial<CliRunner> | null
    const ok = NAME.test(name) && typeof e === 'object' && e !== null && oneLine(e.command) && Array.isArray(e.run) && e.run.every(oneLine)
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
