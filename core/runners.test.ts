import { expect, test } from 'claude-code/testing'

import { argvFor, BUILTIN_RUNNERS, runnersFrom } from './runners'

const v = { model: 'ollama/deepseek-v4.1-flash:cloud', out: 'C:/job/answer.md', auto: false, opencodeCli: 'C:/oc/opencode-cli.exe' }

test('HP1: the built-in helpers give the same command lines as 3.0.4 run_on', () => {
  expect(argvFor(BUILTIN_RUNNERS.opencode!, v)).toEqual({ program: 'C:/oc/opencode-cli.exe', args: ['run', '--model', 'ollama/deepseek-v4.1-flash:cloud', '--format', 'json', '--file', 'brief.md', 'Do the task in the attached brief. Reply with the result only.'] })
  expect(argvFor(BUILTIN_RUNNERS.opencode!, { ...v, auto: true }).args.slice(0, 4)).toEqual(['run', '--model', 'ollama/deepseek-v4.1-flash:cloud', '--auto'])
  expect(argvFor(BUILTIN_RUNNERS.ollama!, v)).toEqual({ program: 'ollama', args: ['run', 'deepseek-v4.1-flash:cloud'] })
  expect(argvFor(BUILTIN_RUNNERS.codex!, v).args).toEqual(['exec', '--sandbox', 'read-only', '--skip-git-repo-check', '--output-last-message', 'C:/job/answer.md', '-'])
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
