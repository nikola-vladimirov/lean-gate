import { expect, test } from 'claude-code/testing'

import { argvFor, BUILTIN_RUNNERS, claudeRunFor, isLocal, modelIsLocal, runnersFrom, type ClaudeRunner, type CliRunner } from './runners'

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
    expect([at('--tools'), at('--allowedTools'), at('--permission-mode')]).toEqual(['Read,Grep,Glob', 'Read,Grep,Glob', 'default'])
    expect(at('--disallowedTools')).toBe('Edit,Write,NotebookEdit,Bash,PowerShell,WebFetch,WebSearch,Agent,Task')
  }
  const omni = BUILTIN_RUNNERS['claude@omniroute'] as ClaudeRunner
  const p = claudeRunFor(omni, 'claude@omniroute/gpt-oss', 'review', { ANTHROPIC_AUTH_TOKEN: 's', OMNIROUTE_API_KEY: 'k' })
  expect(p.args.slice(0, 2)).toEqual(['-p', '--bare'])
  expect(p.env).toMatchObject({ ANTHROPIC_BASE_URL: 'http://localhost:20128', ANTHROPIC_API_KEY: 'k', ANTHROPIC_MODEL: 'gpt-oss', ANTHROPIC_DEFAULT_HAIKU_MODEL: 'gpt-oss', CLAUDE_CODE_SUBAGENT_MODEL: 'gpt-oss' })
  expect(p.env.ANTHROPIC_AUTH_TOKEN).toBeUndefined()
  expect(() => claudeRunFor(omni, 'claude@omniroute/gpt-oss', 'read', {})).toThrow('OMNIROUTE_API_KEY')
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
