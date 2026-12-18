import { expect, test } from 'claude-code/testing'

import { argvFor, BUILTIN_RUNNERS, claudeRunFor, isLocal, modelIsLocal, modelsCall, runnersFrom, type ClaudeRunner, type CliRunner, type HttpRunner } from './runners'

test('HP3: claude helpers: built-ins, profiles in runners.json, and which models are local', () => {
  expect(BUILTIN_RUNNERS['claude@ollama']).toEqual({ type: 'claude', base_url: 'http://localhost:11434', token: 'ollama', local: true })
  expect(modelIsLocal(BUILTIN_RUNNERS['claude@ollama'] as ClaudeRunner, 'qwen3:8b')).toBe(true)
  expect(modelIsLocal(BUILTIN_RUNNERS['claude@ollama'] as ClaudeRunner, 'deepseek-v4.1-flash:1214-cloud')).toBe(false)
  expect(isLocal(BUILTIN_RUNNERS.claude as ClaudeRunner)).toBe(false)
  expect(isLocal(BUILTIN_RUNNERS['claude@omniroute'] as ClaudeRunner)).toBe(false)
  const { runners, problems } = runnersFrom(JSON.stringify({
    'claude@mine': { type: 'claude', base_url: 'http://localhost:9999', token: 'x', local: true },
    'claude@spaced': { type: 'claude', base_url: 'http://localhost:1', token: 'has space' },
    'other@x': { type: 'claude', base_url: 'http://localhost:2' },
    'http@x': { type: 'http', url: 'http://localhost:2/v1' },
    'cli@x': { command: 'x', run: [], input: 'stdin', output: 'text' },
  }))
  expect(runners['claude@mine']).toEqual({ type: 'claude', base_url: 'http://localhost:9999', token: 'x', local: true })
  expect(problems.map(p => p.split(' ')[1])).toEqual(['claude@spaced', 'other@x', 'http@x', 'cli@x'])
})

test('HP3: a claude run: tools by kind, never Agent or Bash (D52), lean-gate off inside, profile env, and a missing key', () => {
  const login = BUILTIN_RUNNERS.claude as ClaudeRunner
  const read = claudeRunFor(login, 'claude/sonnet', 'read', { A: '1', B: undefined, ANTHROPIC_BASE_URL: 'http://localhost:11434', ANTHROPIC_MODEL: 'x' })
  expect(read.args.slice(0, 5)).toEqual(['-p', '--model', 'sonnet', '--tools', 'Read,Grep,Glob'])
  expect(read.args.join(' ')).toContain('"lean-gate@lean-gate":false')
  // A parent session on another backend never redirects a run on the owner's login.
  expect(read.env).toEqual({ A: '1' })
  // Read-only for code too: a headless acceptEdits run once edited a file outside its folder.
  const code = claudeRunFor(login, 'claude/opus', 'code', {})
  for (const r of [read, code]) {
    const at = (flag: string) => r.args[r.args.indexOf(flag) + 1]
    expect([at('--tools'), at('--permission-mode')]).toEqual(['Read,Grep,Glob', 'default'])
    expect(at('--disallowedTools')).toBe('Edit,Write,NotebookEdit,Bash,PowerShell,WebFetch,WebSearch,Agent,Task')
  }
  const omni = BUILTIN_RUNNERS['claude@omniroute'] as ClaudeRunner
  const p = claudeRunFor(omni, 'claude@omniroute/gpt-oss', 'review', { ANTHROPIC_AUTH_TOKEN: 's', OMNIROUTE_API_KEY: 'k' })
  expect(p.args.slice(0, 2)).toEqual(['-p', '--bare'])
  expect(p.env).toMatchObject({ ANTHROPIC_BASE_URL: 'http://localhost:20128', ANTHROPIC_API_KEY: 'k', ANTHROPIC_MODEL: 'gpt-oss', ANTHROPIC_DEFAULT_HAIKU_MODEL: 'gpt-oss', CLAUDE_CODE_SUBAGENT_MODEL: 'gpt-oss' })
  expect(p.env.ANTHROPIC_AUTH_TOKEN).toBeUndefined()
  expect(() => claudeRunFor(omni, 'claude@omniroute/gpt-oss', 'read', {})).toThrow('OMNIROUTE_API_KEY')
})

test('review fix 2: a claude run pre-approves no read anywhere: no --allowedTools, and the settings refuse reads outside the run folder', () => {
  // A bare `--allowedTools Read` lets Claude Code read any path, which removes its own working-folder limit, and a Grep or Glob rule with a
  // path matches nothing. So nothing is pre-approved: a read inside the run's folder needs no approval, one outside is refused (no prompt can
  // be answered headless), and the settings key keeps that refusal whatever the owner's own permission rules allow.
  const settings = '{"enabledPlugins":{"lean-gate@lean-gate":false,"ponytail@ponytail":false},"permissions":{"blockReadsOutsideWorkingDirectories":true}}'
  const rest = ['--tools', 'Read,Grep,Glob', '--disallowedTools', 'Edit,Write,NotebookEdit,Bash,PowerShell,WebFetch,WebSearch,Agent,Task', '--permission-mode', 'default', '--strict-mcp-config', '--disable-slash-commands', '--no-session-persistence', '--settings', settings]
  const login = BUILTIN_RUNNERS.claude as ClaudeRunner
  expect(claudeRunFor(login, 'claude/sonnet', 'read', {}).args).toEqual(['-p', '--model', 'sonnet', ...rest])
  const omni = BUILTIN_RUNNERS['claude@omniroute'] as ClaudeRunner
  expect(claudeRunFor(omni, 'claude@omniroute/gpt-oss', 'code', { OMNIROUTE_API_KEY: 'k' }).args).toEqual(['-p', '--bare', '--model', 'gpt-oss', ...rest])
  for (const kind of ['read', 'code', 'review']) expect(claudeRunFor(login, 'claude/opus', kind, {}).args).not.toContain('--allowedTools')
})

test('review fix 12: the scan gives an http helper its key in the environment, never in the arguments of the process it starts', () => {
  const key = 'sk-test-0123456789abcdef'
  const helper: HttpRunner = { type: 'http', url: 'http://localhost:20128/v1/', key_env: 'MY_KEY', local: false }
  const call = modelsCall(helper, { MY_KEY: key, OTHER: 'x' })
  expect(call?.args.some(a => a.includes(key))).toBe(false)
  expect(call?.args[0]).toBe('-e')
  expect(call?.args[1]).toContain('process.env.LEAN_GATE_HTTP_KEY')
  expect(call?.args[2]).toBe('http://localhost:20128/v1')
  expect(call?.args.length).toBe(3)
  expect(call?.env).toEqual({ LEAN_GATE_HTTP_KEY: key })
  // a key variable that is not set, or empty, means the helper is skipped, as before
  expect(modelsCall(helper, {})).toBeUndefined()
  expect(modelsCall(helper, { MY_KEY: '' })).toBeUndefined()
  // a server that needs no key gets none, whatever else is in the environment (even a variable of the same name)
  const open: HttpRunner = { type: 'http', url: 'http://localhost:1234/v1', local: true }
  expect(modelsCall(open, { MY_KEY: key, LEAN_GATE_HTTP_KEY: key })?.env).toEqual({ LEAN_GATE_HTTP_KEY: '' })
  expect(modelsCall(open, {})?.args[2]).toBe('http://localhost:1234/v1')
})

test('HP2: http helpers: LM Studio is local, omniroute is not; a local flag on a remote URL never counts; bad entries are skipped', () => {
  expect(isLocal(BUILTIN_RUNNERS.lmstudio!)).toBe(true)
  expect(isLocal(BUILTIN_RUNNERS.omniroute!)).toBe(false)
  const { runners, problems } = runnersFrom(JSON.stringify({
    mine: { type: 'http', url: 'http://127.0.0.1:8080/v1', local: true },
    far: { type: 'http', url: 'https://llm.example.com/v1', local: true, key_env: 'FAR_KEY' },
    badurl: { type: 'http', url: 'ftp://x' },
    badkey: { type: 'http', url: 'http://localhost:1/v1', key_env: 'not a name' },
  }))
  expect(isLocal(runners.mine!)).toBe(true)
  expect(isLocal(runners.far!)).toBe(false)
  expect(runners.far).toEqual({ type: 'http', url: 'https://llm.example.com/v1', key_env: 'FAR_KEY', local: true })
  expect(problems.map(p => p.split(' ')[1])).toEqual(['badurl', 'badkey'])
  expect(isLocal(BUILTIN_RUNNERS.ollama!)).toBe(true)
})

const v = { model: 'ollama/deepseek-v4.1-flash:cloud', out: 'C:/job/answer.md', auto: false, opencodeCli: 'C:/oc/opencode-cli.exe' }

test('HP1: the built-in helpers give the same command lines as 3.0.4 run_on', () => {
  expect(argvFor(BUILTIN_RUNNERS.opencode as CliRunner, v)).toEqual({ program: 'C:/oc/opencode-cli.exe', args: ['run', '--agent', 'plan', '--model', 'ollama/deepseek-v4.1-flash:cloud', '--format', 'json', '--file', 'brief.md', 'Do the task in the attached brief. Reply with the result only.'] })
  expect(argvFor(BUILTIN_RUNNERS.opencode as CliRunner, { ...v, auto: true }).args.slice(0, 6)).toEqual(['run', '--agent', 'plan', '--model', 'ollama/deepseek-v4.1-flash:cloud', '--auto'])
  expect(argvFor(BUILTIN_RUNNERS.ollama as CliRunner, v)).toEqual({ program: 'ollama', args: ['run', 'deepseek-v4.1-flash:cloud'] })
  expect(argvFor(BUILTIN_RUNNERS.codex as CliRunner, v).args).toEqual(['exec', '--sandbox', 'read-only', '--skip-git-repo-check', '--output-last-message', 'C:/job/answer.md', '-'])
  expect(BUILTIN_RUNNERS.gemini).toMatchObject({ command: 'gemini', input: 'stdin', output: 'text' })
  expect(BUILTIN_RUNNERS.ollama!.input).toBe('inline')
})

test('HP1: runners.json adds or replaces a helper only when the entry is whole; bad files keep the built-ins', () => {
  const good = { command: 'lms-chat', run: ['--model', '{model_bare}'], input: 'stdin', output: 'text' }
  const { runners, problems } = runnersFrom(JSON.stringify({ lmstudio: good, ollama: { ...good, command: 'my-ollama' }, Bad: good, nl: { ...good, run: ['a\nb'] }, half: { command: 'x' } }))
  expect(runners.lmstudio).toEqual(good)
  expect(runners.ollama!.command).toBe('my-ollama')
  expect(runners.opencode).toEqual(BUILTIN_RUNNERS.opencode)
  expect(problems.map(p => p.split(' ')[1])).toEqual(['Bad', 'nl', 'half'])
  expect(runnersFrom('{ nope').problems[0]).toContain('not valid JSON')
  expect(runnersFrom('[]').runners).toEqual(BUILTIN_RUNNERS)
})
