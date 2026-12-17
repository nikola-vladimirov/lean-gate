import { expect, test } from 'claude-code/testing'

import { listStages, nextRunFolder, nextStage, sharedAllowed, sharedListed, stageContract } from './stages'

test('D48: listStages keeps stage folders sorted by number and drops a duplicate number', () => {
  expect(listStages(['02_beta', '01_alpha', '03_gamma', '01_dupe', 'bad', '04_'])).toEqual([
    { dir: '01_alpha', n: 1, name: 'alpha' },
    { dir: '02_beta', n: 2, name: 'beta' },
    { dir: '03_gamma', n: 3, name: 'gamma' },
  ])
})

test('D48: stageContract reads Reads and Hands on, and refuses parent, absolute, empty and long paths', () => {
  const text = ['## Reads', '- `data/input.md`', '- `../bad.md`', '## Hands On', '- `outputs/draft.md`', '- `C:\\absolute`', '- `/abs`', '- ``', `- \`${'a'.repeat(301)}\``, '## Other', '- `ignored.md`'].join('\n')
  const c = stageContract(text)
  expect(c.reads).toEqual(['data/input.md'])
  expect(c.handsOn).toEqual(['outputs/draft.md'])
  expect(c.problems).toEqual(['../bad.md: parent segment', 'C:\\absolute: absolute path', '/abs: absolute path', 'empty path', `${'a'.repeat(301)}: path too long`])
})

test('D48: nextStage gives the next stage number after the current one', () => {
  const stages = [{ n: 1 }, { n: 3 }, { n: 2 }]
  expect(nextStage(stages, 1)).toBe(2)
  expect(nextStage(stages, 3)).toBeUndefined()
  expect(nextStage([], 1)).toBeUndefined()
})

test('D48: nextRunFolder counts per day and refuses a bad date', () => {
  expect(nextRunFolder([], '2026-12-17')).toBe('2026-12-17-01')
  expect(nextRunFolder(['2026-12-17-01', '2026-12-17-02', '2026-12-18-05'], '2026-12-17')).toBe('2026-12-17-03')
  expect(() => nextRunFolder([], '2026-13-01')).toThrow('bad date')
  expect(() => nextRunFolder([], '2026-02-30')).toThrow('bad date')
  expect(() => nextRunFolder([], '.*')).toThrow('bad date')
})

test('D50: sharedListed reads only the leading frontmatter, both list forms, valid names once', () => {
  expect(sharedListed('---\nshared: [alpha, beta, alpha, "delta"]\n---\nbody\n---\nshared: [ignored]\n')).toEqual(['alpha', 'beta', 'delta'])
  expect(sharedListed('---\nshared:\n  - alpha\n  - beta\n  - Alpha\n  - bad_name\n---\nbody')).toEqual(['alpha', 'beta'])
  expect(sharedListed('body\n---\nshared: [alpha]\n---')).toEqual([])
})

test('D50: sharedAllowed lets a job read only the shared folders the project lists, whatever the case', () => {
  expect(sharedAllowed('data/input.md', ['alpha'])).toBe(true)
  expect(sharedAllowed('_lean/shared/alpha/file.md', ['alpha'])).toBe(true)
  expect(sharedAllowed('./_lean/shared/alpha/folder/file.md', ['alpha'])).toBe(true)
  expect(sharedAllowed('_lean\\shared\\alpha\\file.md', ['alpha'])).toBe(true)
  expect(sharedAllowed('_lean/shared/beta/file.md', ['alpha'])).toBe(false)
  expect(sharedAllowed('_LEAN/Shared/beta/file.md', ['alpha'])).toBe(false)
  expect(sharedAllowed('_lean/shared/alpha/../beta/file.md', ['alpha'])).toBe(false)
  expect(sharedAllowed('_lean/shared/alpha', ['alpha'])).toBe(false)
})
