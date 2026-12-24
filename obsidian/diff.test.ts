import { expect, test } from 'claude-code/testing'

import { MAX_CHANGE_CHARS, MAX_SHOWN, lineDiff, sizeOf, type DiffRow } from './diff'

const show = (rows: DiffRow[]): string[] => rows.map(r => (r.t === 'fold' ? `fold ${r.rows.length}` : `${r.t === 'add' ? '+' : r.t === 'del' ? '-' : ' '}${r.s}`))
const numbered = (n: number): string => Array.from({ length: n }, (_, i) => `line ${i + 1}`).join('\n')

test('diff: one changed line keeps three lines around it and folds the rest', () => {
  const before = `${numbered(20)}\n`
  const d = lineDiff(before, before.replace('line 10\n', 'line ten\n'))
  expect(show(d.rows)).toEqual(['fold 6', ' line 7', ' line 8', ' line 9', '-line 10', '+line ten', ' line 11', ' line 12', ' line 13', 'fold 7'])
  expect([d.added, d.removed, d.more, d.tooBig]).toEqual([1, 1, 0, false])
})

test('diff: a new file is all additions, an emptied one all removals, and line ends do not count as changes', () => {
  expect(show(lineDiff(undefined, 'a\nb\n').rows)).toEqual(['+a', '+b'])
  expect(show(lineDiff('a\nb', '').rows)).toEqual(['-a', '-b'])
  const same = lineDiff('a\r\nb\r\nc\r\n', 'a\nb\nc\n')
  expect([same.added, same.removed]).toEqual([0, 0])
  expect(show(same.rows)).toEqual(['fold 3'])
})

test('diff: lines moved and added are found as the shortest edit', () => {
  const d = lineDiff('a\nb\nc\nd', 'a\nc\nd\nb\ne')
  expect([d.added, d.removed]).toEqual([2, 1])
  expect(show(d.rows)).toEqual([' a', '-b', ' c', ' d', '+b', '+e'])
})

test('diff: big input is capped: too long is not compared, too many lines are cut off and counted', () => {
  expect(lineDiff(undefined, 'x'.repeat(MAX_CHANGE_CHARS + 1)).tooBig).toBe(true)
  const d = lineDiff(undefined, numbered(MAX_SHOWN + 25))
  expect([d.rows.length, d.more, d.added]).toEqual([MAX_SHOWN, 25, MAX_SHOWN + 25])
  // so different that the edit search gives up: the old lines, then the new ones
  const far = lineDiff(numbered(1500), Array.from({ length: 1500 }, (_, i) => `other ${i}`).join('\n'))
  expect([far.added, far.removed]).toEqual([1500, 1500])
  expect(far.rows[0]).toEqual({ t: 'del', s: 'line 1' })
})

test('diff: a very long line is clipped', () => {
  const d = lineDiff(undefined, 'y'.repeat(1000))
  const row = d.rows[0]
  expect(row?.t === 'add' ? row.s.length : 0).toBe(400)
})

test('diff: a change the rows do not hold all of says so, and how big a side is', () => {
  expect(lineDiff(undefined, 'a\nb').cut).toBe(false)
  expect([lineDiff(undefined, numbered(MAX_SHOWN + 1)).cut, lineDiff('y'.repeat(401), 'y').cut, lineDiff(undefined, 'x'.repeat(MAX_CHANGE_CHARS + 1)).cut]).toEqual([true, true, true])
  expect([sizeOf(numbered(3)), sizeOf('a\n'), sizeOf(numbered(1000))]).toEqual(['3 lines, 20 characters', '1 line, 2 characters', '1,000 lines, 8,892 characters'])
  expect(sizeOf('x'.repeat(MAX_CHANGE_CHARS + 1))).toBe('over 500,000 characters')
})
