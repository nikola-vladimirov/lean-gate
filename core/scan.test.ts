import { expect, test } from 'claude-code/testing'

import type { Found, Model, SkillRow } from './scan'
import {
  MIN_SCORE,
  briefFiles,
  briefPlace,
  canRun,
  chain,
  claudeAnswer,
  claudeLine,
  compareVersions,
  familyModels,
  denied,
  emptyMachine,
  minVersion,
  parseMachine,
  pickVersions,
  propose,
  rank,
  requiredVersions,
  scratchBelow,
  signature,
  skillScore,
  tierOf,
  trialPassed,
  unapproved,
} from './scan'

const SKILLS: SkillRow[] = [
  { match: 'opencode-go/kimi-k3.1-pro', read: 7, code: 9, review: 7, note: 'D58 trial: correct and the most concise; bulk code pick' },
  { match: 'opencode-go/gemini-4-argon', read: 9, code: 6, review: 6, note: 'D58 trial: correct and the fastest; reading and doc drafts pick' },
  { match: 'opencode-go/gpt-6-luna', read: 7, code: 7, review: 8, note: 'D58 trial: correct; second-opinion review pick' },
  { match: 'opencode/deepseek-v4.1-flash-free', read: 6, code: 6, review: 5, note: 'D58 trial: correct; free fallback' },
  { match: 'opencode-go/glm-5.3', read: 2, code: 2, review: 2, note: 'D58 trial: timed out at 7 minutes' },
  { match: 'opencode-go/grok-4.7', read: 2, code: 2, review: 2, note: 'D58 trial: timed out at 7 minutes' },
  { match: 'opencode-go/deepseek-v4-pro', read: 1, code: 1, review: 1, note: 'D58 trial: no answer' },
  { match: 'opencode-go/qwen4-max', read: 1, code: 1, review: 1, note: 'D58 trial: ran shell commands on its own, narration mixed into its answer' },
  { match: '*', read: 5, code: 4, review: 3, note: 'Unknown models: reading first; a trial still gates real work' },
]

const model = (id: string, tier: Model['tier'] = 'subscription'): Model => ({
  id,
  provider: id.split('/')[0] ?? 'unknown',
  tier,
  auth: 'test',
})

test('tierOf assigns tiers from providers authentication and local prefixes', () => {
  expect(tierOf('lmstudio', 'lmstudio/x', 'unknown')).toBe('local')
  expect(tierOf('ollama', 'ollama/x', 'unknown')).toBe('local')

  expect(tierOf('opencode', 'opencode/x-free', 'api-key')).toBe('free')
  expect(tierOf('opencode', 'opencode/x', 'api-key')).toBe('pay')
  expect(tierOf('opencode', 'opencode-go/x', 'api-key', true)).toBe('subscription')
  expect(tierOf('opencode', 'opencode-go/x', 'api-key', false)).toBe('pay')
  expect(tierOf('opencode', 'myserver/x', 'api-key', false, ['myserver'])).toBe('local')
  expect(tierOf('opencode', 'remote/x', 'api-key', false, ['myserver'])).toBe('pay')

  // An Ollama cloud model runs on Ollama's servers, so it is never local, also in a machine file that says it is.
  expect(tierOf('ollama', 'ollama/big:cloud', 'local')).toBe('free')
  expect(tierOf('opencode', 'myserver/big:480b-cloud', 'api-key', false, ['myserver'])).toBe('pay')
  expect(tierOf('ollama', 'ollama/cloudy:8b', 'local')).toBe('local')
  expect(parseMachine(JSON.stringify({ models: [{ id: 'ollama/big:cloud', provider: 'ollama', tier: 'local', auth: 'local' }] })).models[0]?.tier).toBe('free')

  expect(tierOf('gemini', 'gemini/x', 'oauth-personal')).toBe('free')
  expect(tierOf('gemini', 'gemini/x', 'gemini-api-key')).toBe('pay')
  expect(tierOf('gemini', 'gemini/x', 'unknown')).toBe('pay')

  expect(tierOf('codex', 'codex/x', 'chatgpt')).toBe('subscription')
  expect(tierOf('codex', 'codex/x', 'api-key')).toBe('pay')
  expect(tierOf('unknown', 'unknown/x', 'oauth-personal')).toBe('pay')
})

test('skillScore and rank apply table matches and ordering rules', () => {
  const firstWins: SkillRow[] = [
    { match: 'opencode-go/*', read: 8 },
    { match: 'opencode-go/kimi-k3.1-pro', read: 1 },
  ]
  expect(skillScore(firstWins, 'opencode-go/kimi-k3.1-pro', 'read')).toBe(8)
  expect(skillScore(SKILLS, 'new-provider/model', 'review')).toBe(3)
  expect(skillScore([{ match: '*', read: 9 }], 'any/model', 'code')).toBe(5)
  expect(skillScore([{ match: 'other/*', read: 1 }], 'any/model', 'read')).toBe(5)

  expect(skillScore(SKILLS, 'opencode-go/glm-5.3', 'read')).toBe(2)
  expect(skillScore(SKILLS, 'opencode-go/glm-5.3', 'read')).toBeLessThan(MIN_SCORE)

  const ranked = rank([
    model('opencode-go/gpt-6-luna'),
    model('opencode-go/glm-5.3'),
    model('pay/model', 'pay'),
    model('opencode-go/kimi-k3.1-pro'),
    model('opencode/deepseek-v4.1-flash-free', 'free'),
    model('opencode-go/gemini-4-argon'),
    model('local/low', 'local'),
  ], SKILLS, 'read')

  expect(ranked.map(m => m.id)).toEqual([
    'local/low',
    'opencode/deepseek-v4.1-flash-free',
    'opencode-go/gemini-4-argon',
    'opencode-go/gpt-6-luna',
    'opencode-go/kimi-k3.1-pro',
  ])
})

test('propose picks the best qualifying model for each kind', () => {
  const models = [
    model('opencode-go/kimi-k3.1-pro'),
    model('opencode-go/gemini-4-argon'),
    model('opencode-go/gpt-6-luna'),
  ]
  expect(propose(models, SKILLS)).toEqual({
    read: 'opencode-go/gemini-4-argon',
    code: 'opencode-go/kimi-k3.1-pro',
    review: 'opencode-go/gpt-6-luna',
  })

  expect(propose([
    model('opencode-go/glm-5.3'),
    model('pay/model', 'pay'),
  ], SKILLS)).toEqual({ read: undefined, code: undefined, review: undefined })
})

test('E16: the models Claude Code lists, its errors, an old answer without a list, and the saved record', () => {
  const answer = (subtype: string, response: object, extra: object = {}) => `{"type":"system"}\n${JSON.stringify({ type: 'control_response', response: { subtype, request_id: 'q', response, ...extra } })}\n`
  const listed = claudeAnswer(answer('success', { claude_code_version: '9.1.0', models: [{ value: 'default', displayName: 'Default' }, { value: 'opus', displayName: 'Opus 9\n', description: 'big' }, { value: 'claude-opus-8', displayName: 'Opus 8' }, { value: 'x y' }] }), 'q')
  expect(listed).toEqual({ version: '9.1.0', models: [{ id: 'claude/opus', name: 'Opus 9', description: 'big' }, { id: 'claude/claude-opus-8', name: 'Opus 8', description: '' }], problem: '' })
  expect(claudeLine({ ...listed!, path: '/c' })).toBe('claude: Claude Code 9.1.0 lists opus (Opus 9) and 1 more')
  expect(claudeAnswer(answer('error', {}, { error: 'not signed in' }), 'q')).toEqual({ version: '', models: familyModels(), problem: 'Claude Code answered with an error: not signed in' })
  const old = claudeAnswer(answer('success', { commands: [] }), 'q')
  expect(old).toMatchObject({ models: familyModels(), problem: 'this Claude Code lists no models' })
  expect(claudeLine({ ...old!, path: '/c' })).toBe('claude: this Claude Code lists no models; the family words haiku, sonnet, opus')
  for (const no of ['', 'not json\n', answer('success', {}).replace('"q"', '"other"')]) expect(claudeAnswer(no, 'q')).toBe(undefined)
  const machine = parseMachine(JSON.stringify({ claude: { path: '/c', version: '9', models: [{ id: 'claude/opus', name: 'Opus 9' }, { name: 'no id' }], problem: '' } }))
  expect(machine.claude).toEqual({ version: '9', path: '/c', models: [{ id: 'claude/opus', name: 'Opus 9', description: '' }], problem: '' })
  expect(parseMachine('{}').claude).toBe(undefined)
})

test('parseMachine rejects malformed input and keeps only valid fields', () => {
  for (const text of ['{bad', '[]', 'null']) {
    expect(parseMachine(text)).toEqual(emptyMachine())
  }

  const parsed = parseMachine(JSON.stringify({
    scanned: '2026-12-02',
    signature: 'sig',
    found: [
      { name: 'php', kind: 'runtime', path: '/bin/php', version: '8.2.1', drivable: false },
    ],
    models: [
      { id: 'good', provider: 'opencode', tier: 'free', auth: 'oauth' },
      { id: 'bad-tier', provider: 'opencode', tier: 'bogus', auth: 'oauth' },
      { id: 'missing-auth', provider: 'opencode', tier: 'free' },
    ],
    approved: ['good', 7],
    confirmedTools: ['php', false],
    trials: {
      good: { result: 'pass', date: '2026-12-02' },
      bad: { result: 'unknown', date: '2026-12-02' },
    },
    proposal: { read: 'good', code: 7, review: null },
    prefer: { read: 'preferred', code: false, review: 9 },
  }))

  expect(parsed).toEqual({
    scanned: '2026-12-02',
    signature: 'sig',
    found: [
      { name: 'php', kind: 'runtime', path: '/bin/php', version: '8.2.1', drivable: false },
    ],
    models: [
      { id: 'good', provider: 'opencode', tier: 'free', auth: 'oauth' },
    ],
    proposal: { read: 'good', code: undefined, review: undefined },
    approved: ['good'],
    prefer: { read: 'preferred', code: undefined, review: undefined },
    trials: { good: { result: 'pass', date: '2026-12-02' } },
    confirmedTools: ['php'],
    demoted: { read: [], code: [], review: [] },
  })
})

test('canRun explains every rejection and accepts a passed model', () => {
  const m = emptyMachine()
  m.models = [model('candidate', 'free'), model('paid', 'pay')]

  const expectFailure = (id: string, reason: string) => {
    const result = canRun(m, id)
    expect(result.ok).toBe(false)
    expect(result.why).toContain(id)
    expect(result.why).toContain(reason)
  }

  expectFailure('missing', 'not found')
  expectFailure('paid', 'pay-per-token')
  expectFailure('candidate', 'not approved')

  m.approved.push('candidate')
  expectFailure('candidate', 'has not passed')

  m.trials['candidate'] = { result: 'fail', date: '2026-12-02' }
  expectFailure('candidate', 'has not passed')

  m.trials['candidate'] = { result: 'pass', date: '2026-12-02' }
  expect(canRun(m, 'candidate')).toEqual({ ok: true })
})

test('chain puts a runnable preference first and omits models that cannot run', () => {
  const m = emptyMachine()
  m.models = [
    model('opencode-go/gemini-4-argon'),
    model('opencode-go/kimi-k3.1-pro'),
    model('opencode-go/gpt-6-luna'),
    model('local/blocked', 'local'),
  ]
  m.approved = [
    'opencode-go/gemini-4-argon',
    'opencode-go/kimi-k3.1-pro',
    'opencode-go/gpt-6-luna',
  ]
  for (const id of m.approved) {
    m.trials[id] = { result: 'pass', date: '2026-12-02' }
  }

  m.prefer.read = 'opencode-go/kimi-k3.1-pro'
  expect(chain(m, SKILLS, 'read')).toEqual([
    'opencode-go/kimi-k3.1-pro',
    'opencode-go/gemini-4-argon',
    'opencode-go/gpt-6-luna',
  ])

  m.prefer.code = 'local/blocked'
  expect(chain(m, SKILLS, 'code')).toEqual([
    'opencode-go/kimi-k3.1-pro',
    'opencode-go/gpt-6-luna',
    'opencode-go/gemini-4-argon',
  ])
})

test('signature is stable and unapproved excludes pay and approved models', () => {
  const found: Found[] = [
    { name: 'php', kind: 'runtime', path: '/bin/php', version: '8.2', drivable: true },
    { name: 'node', kind: 'runtime', path: '/bin/node', version: '20', drivable: true },
  ]
  const models = [model('b', 'free'), model('a', 'local')]
  const original = signature(found, models)

  expect(signature([...found].reverse(), [...models].reverse())).toBe(original)
  const changed = found.map(f => f.name === 'php' ? { ...f, version: '8.3' } : f)
  expect(signature(changed, models)).not.toBe(original)

  const m = emptyMachine()
  m.models = [
    model('local/one', 'local'),
    model('free/one', 'free'),
    model('subscription/one', 'subscription'),
    model('pay/one', 'pay'),
  ]
  m.approved = ['free/one']
  expect(unapproved(m)).toEqual(['local/one', 'subscription/one'])
})

test('version helpers read constraints and choose suitable installed versions', () => {
  expect(compareVersions('8.10', '8.9')).toBeGreaterThan(0)
  expect(compareVersions('18', '18.0.0')).toBe(0)

  const minimums: [string, string | undefined][] = [
    ['>=8.1', '8.1'],
    ['^7.4 || ^8.0', '7.4'],
    ['~7.4', '7.4'],
    ['8.1.*', '8.1'],
    ['>=18 <21', '18'],
    ['abc', undefined],
  ]
  for (const [constraint, expected] of minimums) {
    expect(minVersion(constraint)).toBe(expected)
  }

  const one = (name: string, text: string) => requiredVersions([{ name, text }])
  expect(one('composer.json', '{"require":{"php":">=8.1"}}')).toEqual({ php: '8.1' })
  expect(one('package.json', '{"engines":{"node":">=18 <21"}}')).toEqual({ node: '18' })
  expect(one('.nvmrc', 'v20\n')).toEqual({ node: '20' })
  expect(one('.tool-versions', 'nodejs 20.1.0\nphp 8.2\n')).toEqual({ node: '20.1.0', php: '8.2' })
  expect(one('plugin.php', '<?php\n * Requires PHP: 7.4\n')).toEqual({ php: '7.4' })

  expect(requiredVersions([
    { name: 'composer.json', text: '{bad' },
    { name: 'plugin.php', text: ' * Requires PHP: 7.4' },
  ])).toEqual({ php: '7.4' })

  expect(requiredVersions([
    { name: 'composer.json', text: '{"require":{"php":">=8.1"}}' },
    { name: 'plugin.php', text: ' * Requires PHP: 7.4' },
    { name: 'package.json', text: '{"engines":{"node":">=18 <21"}}' },
    { name: '.nvmrc', text: 'v20' },
  ])).toEqual({ php: '8.1', node: '18' })

  const installed = [
    { version: '8.2', path: '/php/8.2' },
    { version: '8.0', path: '/php/8.0' },
    { version: '8.10', path: '/php/8.10' },
    { version: '8.1', path: '/php/8.1' },
  ]
  expect(pickVersions('8.1', installed)).toEqual({ tests: '/php/8.1', tools: '/php/8.10' })

  const allOlder = pickVersions('9.0', installed)
  expect(allOlder.tests).toBeUndefined()
  expect(allOlder.tools).toBe('/php/8.10')

  expect(pickVersions(undefined, installed)).toEqual({ tests: '/php/8.0', tools: '/php/8.10' })
})

test('denied and briefFiles enforce sandbox file selection', () => {
  const deniedPaths = [
    '.env',
    '.env.local',
    'sub/.env',
    'wp-config.php',
    'TokenForge-WPORG-ACCESS.md',
    'key.pem',
    'id_ed25519',
    'credentials.json',
    '.npmrc',
    'auth.json',
    'lean-gate.json',
    '../x.md',
    'a/../../b',
    'C:\\p\\.env',
    // Windows aliases of a secret: a stream, trailing dots or spaces, a drive-relative path, a parent with a trailing space
    'wp-config.php::$DATA',
    'id_rsa::$DATA',
    'wp-config.php.',
    'id_rsa. .',
    'sub/.env ',
    'C:wp-config.php',
    'a/.. /b',
    'a/.../b',
    // secrets outside the old list
    '.git/config',
    'sub/.GIT/credentials-store',
    '.ssh/known_hosts',
    '.htpasswd',
    '.docker/config.json',
    '.mcp.json',
    // a Credentials folder, any case and depth
    'Credentials/notes.md',
    'a/CREDENTIALS/b.php',
    'x\\credentials. \\c.txt',
  ]
  for (const path of deniedPaths) {
    expect(denied(path)).toBe(true)
  }

  for (const path of ['docs/PLAN.md', 'src/env.ts', 'README.md', './docs/a.md', 'C:/p/docs/a.md', '.github/workflows/ci.yml', 'docs/v1.2.md', 'my-credentials/a.md']) {
    expect(denied(path)).toBe(false)
  }

  const brief = [
    '@file   docs/PLAN.md   ',
    'Some other line',
    '@file src/env.ts',
    '@file docs/PLAN.md',
    'Mention @file README.md in prose',
    '@file',
  ].join('\n')
  expect(briefFiles(brief)).toEqual(['docs/PLAN.md', 'src/env.ts'])
})

test('review fix 3: scratchBelow gives what lies below the Claude scratchpad root, on any drive, in any case and with either slash, and nothing else', () => {
  expect(scratchBelow('E:/Claude Sessions/.claude-tmp/claude/s/1/scratchpad/brief.md')).toBe('claude/s/1/scratchpad/brief.md')
  expect(scratchBelow('d:\\claude sessions\\.CLAUDE-TMP\\x\\b.md')).toBe('x/b.md')
  // a secret below the root is still a secret: the caller runs the deny list on this part
  expect(denied(scratchBelow('E:/Claude Sessions/.claude-tmp/claude/s/1/scratchpad/.env') ?? '')).toBe(true)
  expect(denied(scratchBelow('E:/Claude Sessions/.claude-tmp/claude/s/1/scratchpad/brief.md') ?? '')).toBe(false)
  for (const other of ['E:/Claude Sessions/brief.md', 'E:/Claude Sessions/.claude-tmp', 'E:/Claude Sessions/.claude-tmp/', 'E:/Claude Sessions/.claude-tmp-x/b.md', 'E:/x/Claude Sessions/.claude-tmp/b.md',
    '/Claude Sessions/.claude-tmp/b.md', '//host/share/Claude Sessions/.claude-tmp/b.md', 'EE:/Claude Sessions/.claude-tmp/b.md', 'C:/Users/me/.ssh/id_rsa', '']) {
    expect(scratchBelow(other)).toBeUndefined()
  }
})

test('review fix 3: briefPlace takes a brief only from the project, a temp folder or the Claude scratchpad root, by its real place', () => {
  const project = 'E:/Work/proj'
  const temps = ['C:/Users/me/AppData/Local/Temp']
  // inside the project (a job's .brief.md is): the path below it, and the flag that says the project holds it; a drive compares without case
  expect(briefPlace('E:/Work/proj/docs/jobs/2026-12-18-x/.brief.md', project, temps)).toEqual({ place: 'docs/jobs/2026-12-18-x/.brief.md', inProject: true })
  expect(briefPlace('e:/work/PROJ/brief.md', project, temps)).toEqual({ place: 'brief.md', inProject: true })
  // outside the project, in a temp folder or below the scratchpad root: accepted, and not flagged as the project's
  expect(briefPlace('C:/Users/me/AppData/Local/Temp/x/brief.md', project, temps)).toEqual({ place: 'x/brief.md', inProject: false })
  expect(briefPlace('E:/Claude Sessions/.claude-tmp/claude/s/1/scratchpad/brief.md', project, [])).toEqual({ place: 'claude/s/1/scratchpad/brief.md', inProject: false })
  // any other place is not: another project, a home folder, a sibling that only starts like the project's name, the folders themselves
  for (const other of ['E:/Work/other/brief.md', 'E:/Work/proj-2/brief.md', 'E:/Work/proj', 'E:/Work/proj/', 'C:/Users/me/.ssh/id_rsa', 'C:/Users/me/notes.md', 'C:/Users/me/AppData/Local/Temp',
    'C:/Users/me/AppData/Local/Temp2/b.md', 'E:/Claude Sessions/brief.md', '/etc/passwd', '']) {
    expect(briefPlace(other, project, temps)).toBeUndefined()
  }
  // a path with no drive compares with case, and the project wins when it lies inside a temp folder
  expect(briefPlace('/home/me/Proj/b.md', '/home/me/proj', [])).toBeUndefined()
  expect(briefPlace('/tmp/x/b.md', '/home/me/proj', ['/tmp'])).toEqual({ place: 'x/b.md', inProject: false })
  expect(briefPlace('C:/Users/me/AppData/Local/Temp/p/b.md', 'C:/Users/me/AppData/Local/Temp/p', temps)).toEqual({ place: 'b.md', inProject: true })
  expect(briefPlace('/anything', '/', ['/'])).toBeUndefined()
  // a secret is found in what lies below the folder, by the deny list, wherever the folder is
  expect(denied(briefPlace('C:/Users/me/AppData/Local/Temp/x/.env', project, temps)?.place ?? '')).toBe(true)
  expect(denied(briefPlace('E:/Work/proj/.ssh/id_rsa', project, temps)?.place ?? '')).toBe(true)
  expect(denied(briefPlace('E:/Work/proj/docs/jobs/2026-12-18-x/.brief.md', project, temps)?.place ?? '')).toBe(false)
})

test('trialPassed accepts only the exact trial answer', () => {
  const valid = { sum: 395, word: 'etag', list: [1, 2, 3] }
  const answer = JSON.stringify(valid)

  expect(trialPassed(answer)).toBe(true)
  expect(trialPassed(`Here is the answer:\n${answer}\nDone.`)).toBe(true)
  expect(trialPassed(JSON.stringify({ ...valid, sum: 394 }))).toBe(false)
  expect(trialPassed(JSON.stringify({ ...valid, word: 'gate' }))).toBe(false)
  expect(trialPassed(JSON.stringify({ ...valid, list: [1, 3, 2] }))).toBe(false)
  expect(trialPassed('The answer is 395 etag 1 2 3')).toBe(false)
  expect(trialPassed('{not json}')).toBe(false)
})
