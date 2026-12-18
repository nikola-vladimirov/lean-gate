import { expect, test } from 'claude-code/testing'

import { frontier } from './frontier'

const table = (...rows: string[]): string => ['## 3. Decisions', '', '| # | Decision | Default | Status |', '|---|---|---|---|', ...rows].join('\n') + '\n'

// Expected lines are what the bash version (awk) printed for the same table, 2026-12-18.

test('P8 frontier: open decisions whose prerequisites are settled come first, the others wait', () => {
  const plan = table('| D1 | Storage | sqlite | decided |', '| D2 | Auth provider | none | open |', '| D3 | Sync model, needs D2 | pull | open |', '| D4 | Theme | light | open |')
  expect(frontier(plan)).toEqual(['DECIDED 1, OPEN 3', 'ASK NOW (open, every prerequisite decided):', '  D2  Auth provider', '  D4  Theme', 'WAITING:', '  D3  waits for D2'])
})

test('P8 frontier: nothing open says so, and a plan with no table is the same case', () => {
  expect(frontier(table('| D1 | A | x | decided |', '| D2 | B | y | Decided 2026 |'))).toEqual(['DECIDED 2, OPEN 0', 'FRONTIER empty: every decision is settled'])
  expect(frontier('# Plan\nno table here\n')).toEqual(['DECIDED 0, OPEN 0', 'FRONTIER empty: every decision is settled'])
})

test('P8 frontier: decisions that wait on each other, or on an id that is not there, are stuck', () => {
  const loop = table('| D1 | A, needs D2 | x | open |', '| D2 | B, needs D1 | y | open |')
  expect(frontier(loop)).toEqual(['DECIDED 0, OPEN 2', 'ASK NOW (open, every prerequisite decided):', 'WAITING:', '  D1  waits for D2', '  D2  waits for D1', 'STUCK: every open decision waits on another; check the needs references for cycles or unknown IDs'])
  expect(frontier(table('| D1 | A | needs D9 | open |'))).toContain('  D1  waits for D9')
})

test('P8 frontier: needs counts anywhere in the row, in every segment, and a settled prerequisite does not hold anything', () => {
  const plan = table('| D1 | A | x | decided |', '| D2 | B | needs D1 | open |', '| D3 | C | y needs D2 | open |', '| D4 | D, needs D1 | but needs D3 | open |')
  expect(frontier(plan)).toEqual(['DECIDED 1, OPEN 3', 'ASK NOW (open, every prerequisite decided):', '  D2  B', 'WAITING:', '  D3  waits for D2', '  D4  waits for D3'])
})

test('P8 frontier: the status is the last cell, any case, open or anything that starts with it; a repeated id takes the later row', () => {
  const plan = table('| D1 | A | x | Open (ask the owner) |', '| D2 | B | y | closed |', '| D1 | A again | z | decided |', '| D3 | C | w | OPEN |')
  expect(frontier(plan)).toEqual(['DECIDED 2, OPEN 1', 'ASK NOW (open, every prerequisite decided):', '  D3  C'])
})

test('P8 frontier: CRLF text reads the same as LF', () => {
  const lf = table('| D1 | A | x | open |', '| D2 | B, needs D1 | y | open |')
  expect(frontier(lf.replace(/\n/g, '\r\n'))).toEqual(frontier(lf))
})
