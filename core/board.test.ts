import { expect, test } from 'claude-code/testing'

import {
  MIN_WHY,
  STALE_RUN_HOURS,
  boardLine,
  checkVerdict,
  findBoard,
  nextRunId,
  openRuns,
  parseBoard,
  parseRun,
  runAgeHours,
  runOf,
  runText,
  splitOpenRuns,
} from './board'
import { chain, emptyMachine, lastDemoted, parseMachine, propose } from './scan'

test('parseBoard reads board entries and skips malformed markdown', () => {
  const text = [
    '# Board',
    '',
    '- 2026-12-02 16:17 | lead | add | D1 | title',
    '- 2026-12-02 16:18 | helper | note | D2 | keep | this',
    '2026-12-02 16:19 | lead | add | D3 | no dash',
    '- x2026-12-02 16:20 | lead | add | D4 | no digit',
    '- 2026-12-02 16:21 | lead | add | D5',
  ].join('\r\n')

  expect(parseBoard(text)).toEqual([
    { at: '2026-12-02 16:17', who: 'lead', verb: 'add', id: 'D1', text: 'title' },
    { at: '2026-12-02 16:18', who: 'helper', verb: 'note', id: 'D2', text: 'keep | this' },
  ])
})

test('boardLine writes clean parseable entries', () => {
  const line = boardLine(' 2026-12-02\r\n16:17 ', 'le|ad\n', 'add', 'D1', ' title\r\nnext ')

  expect(line).toBe('- 2026-12-02 16:17 | lead | add | D1 | title next')
  expect(parseBoard(line)).toEqual([
    { at: '2026-12-02 16:17', who: 'lead', verb: 'add', id: 'D1', text: 'title next' },
  ])
})

test('runText and parseRun round trip run information', () => {
  const withFiles = {
    model: 'opencode/a',
    kind: 'code',
    brief: 'briefs/d1.md',
    output: 'out/d1.md',
    files: ['src/a.ts', 'src/b.ts'],
    tokens: '123',
  }
  const withoutFiles = { ...withFiles, files: [], tokens: '0' }

  expect(parseRun(runText(withFiles))).toEqual(withFiles)
  expect(runText(withoutFiles)).toContain('files none')
  expect(parseRun(runText(withoutFiles))).toEqual(withoutFiles)
  expect(parseRun('model only')).toEqual({
    model: 'only',
    kind: '',
    brief: '',
    output: '',
    files: [],
    tokens: '',
  })
})

test('openRuns follows runs and closing verdicts', () => {
  const entry = (verb: string, id: string, text = '') => ({
    at: '2026-12-02 16:17',
    who: 'lead',
    verb,
    id,
    text,
  })
  const run = (id: string, model = 'm') => entry('run', id, runText({
    model,
    kind: 'code',
    brief: 'b',
    output: 'o',
    files: [],
    tokens: '1',
  }))

  expect(openRuns([run('D1')]).map(x => x.id)).toEqual(['D1'])
  for (const text of ['accepted: done', 'fixed: why', 'redone: again']) {
    expect(openRuns([run('D1'), entry('verdict', 'D1', text)])).toEqual([])
  }
  expect(openRuns([run('D1'), entry('verdict', 'D1', 'deferred: later')]).map(x => x.id)).toEqual(['D1'])

  const reopened = openRuns([
    run('D1', 'old'),
    entry('verdict', 'D1', 'accepted'),
    run('D1', 'new'),
  ])
  expect(reopened.map(x => x.id)).toEqual(['D1'])
  expect(reopened[0]?.run.model).toBe('new')

  expect(openRuns(['add', 'move', 'note'].map(verb => entry(verb, 'D2', 'model ignored')))).toEqual([])
})

test('splitOpenRuns: a run older than STALE_RUN_HOURS is stale, newer or unreadable is open', () => {
  const now = new Date(2026, 11, 14, 12, 0).getTime()
  const run = (id: string, at: string) => ({ at, who: 'lead', verb: 'run', id, text: 'model m' })
  const lines = [
    run('D1', '2026-12-10 09:00'),
    run('D2', '2026-12-14 11:00'),
    run('D3', 'soon'),
    run('D4', '2026-12-15 09:00'),
    run('D5', '2026-12-14 09:00'),
    { at: '2026-12-14 09:01', who: 'lead', verb: 'verdict', id: 'D5', text: 'accepted' },
  ]

  const { open, stale } = splitOpenRuns(lines, now)
  expect(stale.map(r => r.id)).toEqual(['D1'])
  expect(open.map(r => r.id)).toEqual(['D2', 'D3', 'D4'])
  expect(runAgeHours('2026-12-14 10:00', now)).toBe(2)
  expect(runAgeHours('soon', now)).toBe(0)
})

test('runOf returns the newest run for a card', () => {
  const info = (model: string) => ({
    model,
    kind: 'code',
    brief: `${model}.md`,
    output: `${model}.out`,
    files: [`${model}.ts`],
    tokens: '1',
  })
  const entry = (verb: string, id: string, text = '') => ({ at: '', who: 'lead', verb, id, text })
  const lines = [
    entry('run', 'D1', runText(info('old'))),
    entry('run', 'D9', runText(info('other'))),
    entry('note', 'D2'),
    entry('run', 'D1', runText(info('new'))),
  ]

  expect(runOf(lines, 'D1')).toEqual(info('new'))
  expect(runOf(lines, 'D2')).toBeUndefined()
})

test('nextRunId chooses the next numeric D card', () => {
  const lines = (ids: string[]) => ids.map(id => ({ at: '', who: 'lead', verb: 'add', id, text: '' }))

  expect(nextRunId([])).toBe('D1')
  expect(nextRunId(lines(['D2', 'D10']))).toBe('D11')
  expect(nextRunId(lines(['T3', 'Dx']))).toBe('D1')
})

test('checkVerdict enforces reasons for changes', () => {
  expect(checkVerdict('accepted', '')).toBeUndefined()

  for (const verdict of ['fixed', 'redone'] as const) {
    expect(checkVerdict(verdict, ' '.repeat(MIN_WHY))).toContain('needs a reason')
    expect(checkVerdict(verdict, ` ${'x'.repeat(MIN_WHY)} `)).toBeUndefined()
  }

  expect(checkVerdict('rejected', 'a long enough reason')).toBe('the verdict is accepted, fixed or redone')
})

test('findBoard resolves environment repositories worktrees and fallbacks', async () => {
  const read = (files: Map<string, string>) => async (path: string) => files.get(path)
  const noDir = async () => false
  const empty = new Map<string, string>()

  expect(await findBoard(read(empty), noDir, '/ignored', 'C:\\work\\BOARD.md')).toBe('C:/work/BOARD.md')

  const repoDirs = new Set(['/w/p/.git'])
  expect(await findBoard(
    read(empty),
    async (path: string) => repoDirs.has(path),
    '/w/p/a/b',
  )).toBe('/w/p/docs/BOARD.md')

  const worktree = new Map([
    ['/w/wt/.git', 'gitdir: /w/main/.git/worktrees/wt\n'],
    ['/w/main/.git/worktrees/wt/commondir', '../..\n'],
  ])
  expect(await findBoard(read(worktree), noDir, '/w/wt')).toBe('/w/main/docs/BOARD.md')

  const submodule = new Map([
    ['/w/sub/.git', 'gitdir: /w/main/.git/modules/sub\n'],
  ])
  expect(await findBoard(read(submodule), noDir, '/w/sub')).toBe('/w/sub/docs/BOARD.md')

  expect(await findBoard(read(empty), noDir, '/w/none/a')).toBe('/w/none/a/docs/BOARD.md')
})

test('scan demotion reorders proposals parsing and chains', () => {
  const model = (id: string) => ({ id, provider: 'test', tier: 'free' as const, auth: 'oauth' })
  const a = model('a')
  const b = model('b')
  const c = model('c')
  const rows = [{ match: '*', read: 5, code: 5, review: 5 }]

  expect(lastDemoted(['a', 'b', 'c', 'd'], ['d', 'b'])).toEqual(['a', 'c', 'b', 'd'])

  expect(propose([a, b], rows, { read: ['a'] })).toEqual({
    read: 'b',
    code: 'a',
    review: 'a',
  })
  expect(propose([a], rows, { read: ['a'] }).read).toBe('a')

  const parsed = parseMachine(JSON.stringify({
    demoted: { read: ['a', 1, 'b', null], code: 'a', review: ['c'] },
  }))
  expect(parsed.demoted).toEqual({ read: ['a', 'b'], code: [], review: ['c'] })
  expect(parseMachine('{}').demoted).toEqual({ read: [], code: [], review: [] })

  const machine = emptyMachine()
  machine.models = [a, b, c]
  machine.approved = ['a', 'b', 'c']
  machine.prefer.read = 'a'
  machine.demoted.read = ['a']
  machine.trials = {
    a: { result: 'pass', date: '2026-12-02' },
    b: { result: 'pass', date: '2026-12-02' },
    c: { result: 'fail', date: '2026-12-02' },
  }

  expect(chain(machine, rows, 'read')).toEqual(['b', 'a'])
})
