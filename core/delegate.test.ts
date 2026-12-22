import { expect, test } from 'claude-code/testing'

import {
  asConfig,
  cardFiles,
  cfgGet,
  DEFAULT_OPENCODE_MODEL,
  delegateChain,
  delegateOn,
  goModel,
  hasAnswer,
  inlineHeader,
  lastCard,
  oldSandboxName,
  opencodeText,
  opencodeUnconfinedOf,
  parseSpec,
  preferList,
  reservedOutput,
  runnerAutoOf,
  runnerCliOf,
  sandboxName,
  scopeRefusal,
  setCfgText,
  setProblem,
  tierModel,
  validPreferId,
  versionCompare,
} from './delegate'

test('P8b5: cfgGet takes the last line for a key, drops every CR and matches the key as written', () => {
  expect(cfgGet('runner=none\nrunner=opencode\r\n', 'runner')).toBe('opencode')
  expect(cfgGet('delegate=on\r\nrunner=a\rb\r\n', 'runner')).toBe('ab')
  expect(cfgGet('preferXcode=ollama/x:1\n', 'prefer.code')).toBe('')
  expect(cfgGet(' delegate=on\nxdelegate=on\n', 'delegate')).toBe('')
  expect(cfgGet('delegate=on', 'delegate')).toBe('on')
  expect(cfgGet(undefined, 'delegate')).toBe('')
  expect(cfgGet('delegate=\n', 'delegate')).toBe('')
})

test('P8b5 HD5: the project file says whether; an old runner= reads the same; delegate= wins', () => {
  expect(delegateOn('', 'opencode')).toBe(true)
  expect(delegateOn('', 'none')).toBe(false)
  expect(delegateOn('off', 'opencode')).toBe(false)
  expect(delegateOn('on', '')).toBe(true)
  expect(delegateOn('on', 'none')).toBe(true)
  expect(delegateOn('', '')).toBe(false)
  expect(delegateOn('maybe', 'opencode')).toBe(false)
})

test('P8b5: a model id is runner[@profile]/model, and only one line of it', () => {
  for (const ok of ['ollama/qwen3:8b', 'claude@ollama/x:1', 'opencode-go/kimi-k3.1-pro', 'lmstudio/a/b']) expect(validPreferId(ok)).toBe(true)
  for (const bad of ['bad id', '*', '', 'Ollama/x', 'ollama/', 'ollama/x\nollama/y', 'ollama/x y', '1ollama/x', 'a@b@c/x', `ollama/${'x'.repeat(121)}`]) expect(validPreferId(bad)).toBe(false)
})

test('P8b5: prefer list: bad ids and a sixth are named and dropped, the last entry is kept without a line end', () => {
  const first = preferList('bad id,*,ollama/qwen3:8b,claude@ollama/x:1', 'code')
  expect(first.ids).toEqual(['ollama/qwen3:8b', 'claude@ollama/x:1'])
  expect(first.notes).toEqual([
    'lean-gate: prefer.code in .lean-project: bad id is not a model id, skipped',
    'lean-gate: prefer.code in .lean-project: * is not a model id, skipped',
  ])
  const many = preferList('a/1,a/2,a/3,a/4,a/5,a/6,,a/7', 'read')
  expect(many.ids).toEqual(['a/1', 'a/2', 'a/3', 'a/4', 'a/5'])
  expect(many.notes).toEqual(['lean-gate: prefer.read in .lean-project: more than 5 models, a/6 skipped', 'lean-gate: prefer.read in .lean-project: more than 5 models, a/7 skipped'])
  expect(preferList('', 'review')).toEqual({ ids: [], notes: [] })
})

test('P8b5: the chain: off has none, a removed runner is named once and skipped, delegate=on means opencode', () => {
  expect(delegateChain('off', 'opencode', '')).toEqual({ chain: [], notes: [] })
  expect(delegateChain('', '', '')).toEqual({ chain: [], notes: [] })
  expect(delegateChain('on', '', '')).toEqual({ chain: ['opencode'], notes: [] })
  expect(delegateChain('on', 'none', '')).toEqual({ chain: ['opencode'], notes: [] })
  expect(delegateChain('', 'opencode', '')).toEqual({ chain: ['opencode'], notes: [] })
  const removed = delegateChain('', 'llama', 'llama,opencode')
  expect(removed.chain).toEqual(['opencode'])
  expect(removed.notes).toEqual(['lean-gate: runner llama in .lean-project was removed in 2.0; falling back (runners now: none, opencode)'])
  expect(delegateChain('', 'llama', 'none')).toEqual({ chain: [], notes: ['lean-gate: runner llama in .lean-project was removed in 2.0; falling back (runners now: none, opencode)'] })
  expect(delegateChain('', 'goose aider', 'ollama,opencode').notes).toHaveLength(3)
  expect(delegateChain('', 'opencode', 'opencode,opencode').chain).toEqual(['opencode'])
})

test('P8b5: the global config: Go model, program and auto come from it alone, and only as the right kind of value', () => {
  expect(goModel(asConfig({ opencode_go: 'opencode/paid' }))).toBe('')
  expect(goModel(asConfig({ opencode_go: 'opencode-go/glm-5.3' }))).toBe('opencode-go/glm-5.3')
  expect(goModel(asConfig({ opencode_go: 'opencode-go/glm 5.3' }))).toBe('')
  expect(goModel(asConfig({ opencode_go: 5 }))).toBe('')
  expect(goModel(asConfig({ modes: { X: { opencode_go: 'opencode-go/x' } } }))).toBe('')
  expect(goModel(asConfig(['opencode-go/x']))).toBe('')
  expect(runnerCliOf(asConfig({ opencode_cli: 'C:\\x\\oc.exe' }))).toBe('C:/x/oc.exe')
  expect(runnerCliOf(asConfig({ opencode_cli: 'C:/x/oc.exe' }))).toBe('C:/x/oc.exe')
  expect(runnerCliOf(asConfig({}))).toBe('')
  expect(runnerCliOf(asConfig({ opencode_cli: 3 }))).toBe('')
  expect(runnerAutoOf(asConfig({ opencode_auto: true }))).toBe(true)
  for (const not of [false, 'true', 1, null]) expect(runnerAutoOf(asConfig({ opencode_auto: not }))).toBe(false)
  expect(runnerAutoOf(asConfig({}))).toBe(false)
  // D53: OpenCode stays suspended for anything but the boolean true
  expect(opencodeUnconfinedOf(asConfig({ opencode_unconfined: true }))).toBe(true)
  for (const not of [false, 'true', 1, null, {}]) expect(opencodeUnconfinedOf(asConfig({ opencode_unconfined: not }))).toBe(false)
  expect(opencodeUnconfinedOf(asConfig({}))).toBe(false)
  expect(opencodeUnconfinedOf(asConfig({ x: { opencode_unconfined: true } }))).toBe(false)
})

test('P8b5: the model of a tier: a Go model counts only while Go is on, free never takes one, a model with a space is ignored', () => {
  expect(tierModel('', 'opencode-go/kimi-k3', 'opencode-go/glm-5.3')).toBe('opencode-go/kimi-k3')
  expect(tierModel('', 'opencode-go/kimi-k3', '')).toBe(DEFAULT_OPENCODE_MODEL)
  expect(tierModel('free', 'opencode-go/kimi-k3', 'opencode-go/glm-5.3')).toBe(DEFAULT_OPENCODE_MODEL)
  expect(tierModel('free', 'opencode/big-free', '')).toBe('opencode/big-free')
  expect(tierModel('', 'opencode/big-free', '')).toBe('opencode/big-free')
  expect(tierModel('', 'opencode/paid', '')).toBe(DEFAULT_OPENCODE_MODEL)
  expect(tierModel('', '', '')).toBe(DEFAULT_OPENCODE_MODEL)
  expect(tierModel('free', 'opencode/a-free --auto', '')).toBe(DEFAULT_OPENCODE_MODEL)
  expect(tierModel('go', 'opencode/big-free', 'opencode-go/glm-5.3')).toBe('opencode-go/glm-5.3')
  expect(tierModel('go', '', '')).toBe('')
})

test('P8b5: the folder mode stops a run before a model is chosen', () => {
  expect(scopeRefusal('off', 'read')).toBe("lean-gate: outside delegation is off in this folder's mode: do the work here")
  expect(scopeRefusal('off', '')).toContain('is off')
  expect(scopeRefusal('read', 'code')).toBe("lean-gate: this folder's mode sends only reading outside: do the work here")
  expect(scopeRefusal('read', 'review')).toContain('only reading')
  expect(scopeRefusal('read', 'read')).toBeUndefined()
  expect(scopeRefusal('read', 'free')).toBeUndefined()
  expect(scopeRefusal('local', 'free')).toBe("lean-gate: this folder's mode allows local models only, not the free tier: do the work here")
  expect(scopeRefusal('local', 'go')).toContain('not the go tier')
  expect(scopeRefusal('local', '')).toContain('not the default tier')
  expect(scopeRefusal('local', 'code')).toBeUndefined()
  expect(scopeRefusal('on', 'code')).toBeUndefined()
})

test('P8b5: delegate set takes only the keys it knows, with values it can check, and never the program or --auto', () => {
  expect(setProblem('runner', 'llama', false)).toBe('delegate set: runner is none or opencode')
  expect(setProblem('runner', 'none', false)).toBeUndefined()
  expect(setProblem('fallback', 'x', false)).toBe('delegate set: fallback is opencode or none')
  expect(setProblem('delegate', 'maybe', false)).toBe('delegate set: delegate is on or off')
  expect(setProblem('delegate', 'off', false)).toBeUndefined()
  expect(setProblem('prefer.code', 'ollama/qwen3:8b,bad id', false)).toContain('holds something that is not a model id')
  expect(setProblem('prefer.code', 'ollama/qwen3:8b', false)).toBeUndefined()
  expect(setProblem('prefer.code', 'a/1,', false)).toContain('or an empty entry')
  expect(setProblem('prefer.code', '', false)).toContain('or an empty entry')
  expect(setProblem('prefer.review', 'a/1,a/2,a/3,a/4,a/5', false)).toBeUndefined()
  expect(setProblem('prefer.review', 'a/1,a/2,a/3,a/4,a/5,a/6', false)).toBe('delegate set: prefer.review takes at most 5 models')
  // a line break in a value would write a second line into the file
  expect(setProblem('prefer.read', 'a/1\ndelegate=on', false)).toContain('not a model id')
  expect(setProblem('opencode_cli', '/tmp/x', false)).toBe('delegate set: opencode_cli is global only (a repo file could name its own program): set "opencode_cli" in ~/.claude/lean-gate.json')
  expect(setProblem('opencode_auto', 'true', true)).toContain('is global only')
  expect(setProblem('opencode_model', 'opencode-go/x', false)).toBe('delegate set: OpenCode Go is off: the owner sets opencode_go in _lean/who-does-what.md, or file it with lean-gate request add')
  expect(setProblem('opencode_model', 'opencode-go/x', true)).toBeUndefined()
  expect(setProblem('opencode_model', 'opencode/big-free', false)).toBeUndefined()
  expect(setProblem('opencode_model', 'opencode/paid', true)).toBe('delegate set: opencode_model must be an opencode/*-free model, or opencode-go/* while Go is on')
  expect(setProblem('opencode_model', 'opencode/a-free\nrunner=x-free', false)).toContain('must be an opencode/*-free model')
  expect(setProblem('opencode_model', 'opencode-go/a b', true)).toContain('must be an opencode/*-free model')
  expect(setProblem('nosuch', 'x', true)).toBe('delegate set: unknown key nosuch (delegate, prefer.read, prefer.code, prefer.review, runner, fallback, opencode_model)')
})

test('P8b5: the project file after a set: one line for the key, the rest byte for byte, the new line on a line of its own', () => {
  expect(setCfgText('', 'delegate', 'on')).toBe('delegate=on\n')
  expect(setCfgText('runner=none\ndelegate=off\nprefer.code=a/1\n', 'delegate', 'on')).toBe('runner=none\nprefer.code=a/1\ndelegate=on\n')
  expect(setCfgText('delegate=off\r\nrunner=opencode\r\n', 'delegate', 'on')).toBe('runner=opencode\r\ndelegate=on\n')
  // no line end after the last line: the shell glued the new line to it
  expect(setCfgText('runner=opencode', 'delegate', 'on')).toBe('runner=opencode\ndelegate=on\n')
  expect(setCfgText('delegate=off\ndelegate=on\n', 'delegate', 'off')).toBe('delegate=off\n')
  expect(setCfgText('x\n\ny\n', 'delegate', 'on')).toBe('x\n\ny\ndelegate=on\n')
  // a key that only starts like another is not that key
  expect(setCfgText('delegated=1\n', 'delegate', 'on')).toBe('delegated=1\ndelegate=on\n')
})

test('P8b5: the files a card lists are the brief\'s @file lines, one each, as written', () => {
  expect(cardFiles('Do it.\n@file docs/a.md\n@file   docs/b c.md  \r\n@file\n@file \n@filex nope\n  @file nope\n@file docs/a.md\n')).toEqual(['docs/a.md', 'docs/b c.md', 'docs/a.md'])
  expect(cardFiles('')).toEqual([])
  expect(cardFiles('@file\ta.md\r\n@file a\rb.md')).toEqual(['a.md', 'ab.md'])
})

test('P8b5: a spec is the input mode, the output mode, the program and one argument per line', () => {
  expect(parseSpec('file\ntext\nollama\nrun\nqwen3\n')).toEqual({ input: 'file', output: 'text', program: 'ollama', args: ['run', 'qwen3'] })
  expect(parseSpec('stdin\ntext\nnode\n\nx\n')).toEqual({ input: 'stdin', output: 'text', program: 'node', args: ['', 'x'] })
  // trailing line ends are not part of it, so a last empty argument is gone, as the shell lost it
  expect(parseSpec('file\ntext\nollama\nrun\n\n')?.args).toEqual(['run'])
  expect(parseSpec('')).toBeUndefined()
  expect(parseSpec('file\ntext\n')).toBeUndefined()
})

test('P8b5: OpenCode\'s answer is its text events; a line that is no event is skipped; the answer ends with a line end', () => {
  const raw = ['{"type":"step_start"}', '{"type":"text","part":{"text":"Hello "}}', 'not json', '', '{"type":"text","part":{"text":"world"}}', '{"type":"text"}', '{"type":"text","part":{"text":5}}', 'null'].join('\n')
  expect(opencodeText(raw)).toBe('Hello world\n')
  expect(opencodeText('')).toBe('\n')
})

test('P8b5: an answer is a byte that is not white space', () => {
  expect(hasAnswer(new Uint8Array())).toBe(false)
  expect(hasAnswer(Uint8Array.from([32, 9, 13, 10, 11, 12, 10]))).toBe(false)
  expect(hasAnswer(Uint8Array.from([10, 32, 120]))).toBe(true)
  // a no-break space is a byte of an answer, as grep's [^[:space:]] counted it
  expect(hasAnswer(Uint8Array.from([0xc2, 0xa0]))).toBe(true)
  expect(hasAnswer(Uint8Array.from([0]))).toBe(true)
})

test('P8b5: folder versions sort by value', () => {
  expect(['2.10.0', '2.9.0', '2.5.1-x64', '2.6.1-x64'].sort(versionCompare)).toEqual(['2.5.1-x64', '2.6.1-x64', '2.9.0', '2.10.0'])
  expect(versionCompare('2.6.1', '2.6.1')).toBe(0)
  expect(versionCompare('2.6', '2.6.1')).toBeLessThan(0)
  expect(versionCompare('007', '7')).toBe(0)
})

test('P8b5: only a folder lean-gate made is removed after a run, and only an empty reserved answer after a failed one', () => {
  expect(sandboxName('lean-gate-run.Ab3dE9')).toBe(true)
  expect(sandboxName('lean-gate-trial.x_9QzZ')).toBe(true)
  for (const bad of ['lean-gate-run.', 'lean-gate-run.abc', 'lean-gate-run.Ab3dE9x', 'lean-gate-run.Ab3dE9/..', '/tmp/lean-gate-run.Ab3dE9', 'lean-gate-other.Ab3dE9', 'xlean-gate-run.Ab3dE9', '..', '']) expect(sandboxName(bad)).toBe(false)
  expect(oldSandboxName('lean-gate-run.old')).toBe(true)
  expect(oldSandboxName('lean-gate-trial.x')).toBe(true)
  expect(oldSandboxName('other')).toBe(false)
  expect(reservedOutput('E:/p/docs/jobs/2026-12-17-fix-login/output/answer.md')).toBe(true)
  expect(reservedOutput('E:\\p\\docs\\jobs\\2026-12-17-fix-login-2\\output\\answer-3.md')).toBe(true)
  for (const bad of ['E:/p/docs/jobs/2026-12-17-x/output/other.md', 'E:/p/docs/jobs/x/output/answer.md', 'E:/p/answer.md', 'E:/p/docs/jobs/2026-12-17-x/output/answer/../../../CONTEXT.md', 'E:/p/docs/jobs/2026-12-17-x/output/answer.txt']) expect(reservedOutput(bad)).toBe(false)
})

test('P8b5: the card a run made is the last one its delegate printed', () => {
  expect(lastCard(['delegated to x (m): 3 tokens in o. Verify it before using it.', 'card D7: give the verdict with lean-gate board verdict D7 accepted|fixed|redone [why]'])).toBe('D7')
  expect(lastCard(['card D1: a', 'card D12: b'])).toBe('D12')
  expect(lastCard(['  card D1: a', 'card X1: b', 'cards D2'])).toBeUndefined()
  expect(lastCard([])).toBeUndefined()
  expect(inlineHeader('docs/a.md')).toBe('\n--- file: docs/a.md ---\n')
})
