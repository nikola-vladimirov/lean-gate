import { expect, test } from 'claude-code/testing'

import { mergeSessions, parseAppRecord, sessionTitle } from './sessions'
import type { AppRecord, OwnSession } from './sessions'
import type { SessionRow } from './chat-types'

test('D1: an app record keeps the known fields and ignores the rest', () => {
  expect(parseAppRecord({
    cliSessionId: 's1',
    title: 'A title',
    cwd: 'C:/work',
    model: 'm1',
    isArchived: true,
    lastActivityAt: 1700000000000,
    extra: 'x',
  })).toEqual({
    cliSessionId: 's1',
    title: 'A title',
    cwd: 'C:/work',
    model: 'm1',
    archived: true,
    lastActivity: 1700000000000,
  })
  expect(parseAppRecord({ title: 'no id' })).toBeUndefined()
  expect(parseAppRecord({
    cliSessionId: 's2',
    title: 1,
    cwd: null,
    model: ['x'],
    isArchived: 'yes',
    lastActivityAt: 'y',
  })).toEqual({ cliSessionId: 's2', archived: false })
  for (const value of [null, [], 'x', 1, undefined]) expect(parseAppRecord(value)).toBeUndefined()
})

test('D1: sessions merge by id, keep the own title, the app rows, the live set and the 2 minute window', () => {
  const now = 1_700_000_000_000
  const acp: SessionRow[] = [
    { id: 'a', agent: 'claude-code', title: 'acp a', cwd: '/acp', lastActivity: now - 500_000, fromApp: false, archived: false, live: false, recentInApp: false, own: false },
    { id: 'c', agent: 'agent-c', title: 'acp c', cwd: '/c', lastActivity: now - 10_000, fromApp: false, archived: false, live: false, recentInApp: false, own: false },
  ]
  const app: AppRecord[] = [
    { cliSessionId: 'a', title: 'app a', cwd: '/app', archived: false, lastActivity: now - 200_000 },
    { cliSessionId: 'b', title: 'app b', cwd: '/b', archived: false, lastActivity: now - 119_000 },
    { cliSessionId: 'd', title: 'app d', cwd: '/d', archived: true, lastActivity: now - 121_000 },
  ]
  const own: OwnSession[] = [
    { id: 'a', agent: 'claude-code', title: 'own a', cwd: '/own', created: now - 900_000, lastActivity: now - 100_000, archived: false },
    { id: 'e', agent: 'agent-e', title: 'own e', cwd: '/e', created: now - 800_000, lastActivity: now - 50_000, archived: true },
  ]
  const rows = mergeSessions(acp, app, own, new Set(['c']), now)
  expect(rows.map(r => r.id)).toEqual(['c', 'e', 'a', 'b', 'd'])
  expect(rows.find(r => r.id === 'a')).toEqual({
    id: 'a',
    agent: 'claude-code',
    title: 'own a',
    cwd: '/own',
    lastActivity: now - 100_000,
    fromApp: true,
    archived: false,
    live: false,
    recentInApp: false,
    own: true,
  })
  // only a session this plugin started is its own (Rename and Archive are offered for it alone)
  expect(rows.find(r => r.id === 'b')).toMatchObject({ agent: 'claude-code', title: 'app b', fromApp: true, recentInApp: true, own: false })
  expect(rows.find(r => r.id === 'c')).toMatchObject({ agent: 'agent-c', title: 'acp c', live: true, recentInApp: false, own: false })
  expect(rows.find(r => r.id === 'd')).toMatchObject({ agent: 'claude-code', archived: true, recentInApp: false })
  expect(rows.find(r => r.id === 'e')).toMatchObject({ agent: 'agent-e', archived: true, fromApp: false, own: true })
})

test('D1: a title is the local time, the date and the first six words on one line', () => {
  const now = new Date(2026, 11, 18, 9, 5)
  expect(sessionTitle(now, '  one two\nthree four five six seven eight ')).toBe('09:05 18-12-2026 one two three four five six')
  expect(sessionTitle(now, '')).toBe('09:05 18-12-2026 Chat')
  expect(sessionTitle(now, '   \n\t ')).toBe('09:05 18-12-2026 Chat')
  const long = sessionTitle(now, 'a'.repeat(100))
  expect(long.length).toBe(60)
  expect(long).toBe(`09:05 18-12-2026 ${'a'.repeat(43)}`)
})
