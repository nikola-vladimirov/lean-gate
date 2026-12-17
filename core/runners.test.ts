import { expect, test } from 'claude-code/testing'

import { argvFor, BUILTIN_RUNNERS, isLocal, runnersFrom, type CliRunner } from './runners'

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
  expect(argvFor(BUILTIN_RUNNERS.opencode as CliRunner, v)).toEqual({ program: 'C:/oc/opencode-cli.exe', args: ['run', '--model', 'ollama/deepseek-v4.1-flash:cloud', '--format', 'json', '--file', 'brief.md', 'Do the task in the attached brief. Reply with the result only.'] })
  expect(argvFor(BUILTIN_RUNNERS.opencode as CliRunner, { ...v, auto: true }).args.slice(0, 4)).toEqual(['run', '--model', 'ollama/deepseek-v4.1-flash:cloud', '--auto'])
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
