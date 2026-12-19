import { expect, test } from 'claude-code/testing'

import { addCost, capReached, dayKey, emptyLedger, money, prune, sessionUsd, todayUsd } from './ledger'

test('ledger: totals add across two agents and both pools', () => {
  const d = emptyLedger()
  const now = new Date(2026, 0, 15, 10, 0, 0)
  addCost(d, 's1', 'claude-code', 'account', 1.25, now)
  addCost(d, 's1', 'claude-code', 'api', 2.5, now)
  addCost(d, 's2', 'opencode', 'account', 0.75, now)
  addCost(d, 's2', 'opencode', 'api', 3, now)
  expect(todayUsd(d, 'claude-code', 'account', now)).toBe(1.25)
  expect(todayUsd(d, 'claude-code', 'api', now)).toBe(2.5)
  expect(todayUsd(d, 'opencode', 'account', now)).toBe(0.75)
  expect(todayUsd(d, 'opencode', 'api', now)).toBe(3)
})

test('ledger: costs before and after local midnight land on different days', () => {
  const d = emptyLedger()
  const before = new Date(2026, 0, 15, 23, 59, 59, 999)
  const after = new Date(2026, 0, 16, 0, 0, 0, 0)
  addCost(d, 's1', 'claude-code', 'api', 1, before)
  addCost(d, 's1', 'claude-code', 'api', 2, after)
  expect(Object.keys(d.days).sort()).toEqual([dayKey(before), dayKey(after)])
  expect(todayUsd(d, 'claude-code', 'api', before)).toBe(1)
  expect(todayUsd(d, 'claude-code', 'api', after)).toBe(2)
})

test('ledger: sessionUsd sums every cost for the session across days and pools', () => {
  const d = emptyLedger()
  addCost(d, 's1', 'claude-code', 'api', 1, new Date(2026, 0, 15, 12))
  addCost(d, 's1', 'claude-code', 'account', 2, new Date(2026, 0, 16, 12))
  addCost(d, 's2', 'claude-code', 'api', 9, new Date(2026, 0, 15, 12))
  expect(sessionUsd(d, 's1')).toBe(3)
  expect(sessionUsd(d, 's2')).toBe(9)
  expect(sessionUsd(d, 'missing')).toBe(0)
})

test('ledger: capReached uses the API total and ignores undefined or 0 caps', () => {
  const d = emptyLedger()
  const now = new Date(2026, 0, 15, 12)
  addCost(d, 's1', 'claude-code', 'api', 4, now)
  expect(capReached(d, 'claude-code', 5, now)).toBe(false)
  expect(capReached(d, 'claude-code', 4, now)).toBe(true)
  expect(capReached(d, 'claude-code', 3, now)).toBe(true)
  expect(capReached(d, 'claude-code', undefined, now)).toBe(false)
  expect(capReached(d, 'claude-code', 0, now)).toBe(false)
  addCost(d, 's2', 'claude-code', 'account', 100, now)
  expect(capReached(d, 'claude-code', 5, now)).toBe(false)
})

test('ledger: NaN, negative and non-finite costs are ignored', () => {
  const d = emptyLedger()
  const now = new Date(2026, 0, 15, 12)
  addCost(d, 's1', 'claude-code', 'api', Number.NaN, now)
  addCost(d, 's1', 'claude-code', 'api', -1, now)
  addCost(d, 's1', 'claude-code', 'api', Infinity, now)
  addCost(d, 's1', 'claude-code', 'api', -Infinity, now)
  expect(todayUsd(d, 'claude-code', 'api', now)).toBe(0)
  expect(sessionUsd(d, 's1')).toBe(0)
  expect(d.days).toEqual({})
  expect(d.sessions).toEqual({})
})

test('ledger: prune keeps the last N local days', () => {
  const d = emptyLedger()
  const day = (n: number): Date => new Date(2026, 0, n, 12)
  for (const n of [10, 11, 12, 13]) {
    addCost(d, `s${n}`, 'claude-code', 'api', n, day(n))
  }
  prune(d, day(13), 3)
  expect(Object.keys(d.days).sort()).toEqual([dayKey(day(11)), dayKey(day(12)), dayKey(day(13))])
  prune(d, day(13), 0)
  expect(d.days).toEqual({})
})

test('ledger: money formats dollars and under one cent', () => {
  expect(money(0)).toBe('$0')
  expect(money(0.004)).toBe('<$0.01')
  expect(money(0.01)).toBe('$0.01')
  expect(money(1.5)).toBe('$1.50')
  expect(money(123.456)).toBe('$123.46')
})
