import { expect, test } from 'claude-code/testing'

import { chatGroups, folderName, mergeSessions, needsOwner, parseAppRecord, relativeTime, sessionTitle, shortTitle } from './sessions'
import type { AppRecord, OwnSession } from './sessions'
import type { ChatInfo, SessionRow } from './chat-types'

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

const row = (id: string, cwd: string, lastActivity: number, more: Partial<SessionRow> = {}): SessionRow => ({ id, agent: 'claude-code', title: `row ${id}`, cwd, lastActivity, fromApp: false, archived: false, live: false, recentInApp: false, own: false, ...more })
const chat = (key: string, cwd: string, lastActivity: number, more: Partial<ChatInfo> = {}): ChatInfo => ({ key, title: `chat ${key}`, agentId: 'claude-code', pool: 'account', cwd, state: 'idle', lastActivity, ...more })
const names = new Map([['claude-code', 'Claude Code']])
const shape = (groups: ReturnType<typeof chatGroups>) => groups.map(g => [g.cwd, g.entries.map(e => `${e.key ?? e.id}:${e.title}${e.sides.length > 0 ? `[${e.sides.map(s => s.key).join(',')}]` : ''}`)])

test('a title is shown without the time and date it starts with, and only then', () => {
  expect(shortTitle('09:05 18-12-2026 one two')).toBe('one two')
  expect(shortTitle('2026-12-18 09:05 one two')).toBe('one two')
  expect(shortTitle('09:05 18-12-2026')).toBe('09:05 18-12-2026')
  expect(shortTitle('09:05 18-12-2026 ')).toBe('09:05 18-12-2026 ')
  expect(shortTitle('Call at 09:05 18-12-2026 sharp')).toBe('Call at 09:05 18-12-2026 sharp')
})

test('the chat list: open chats and saved sessions as one list, side sessions under their chat, newest project first', () => {
  const rows = [row('s1', 'E:/a', 50, { title: 'saved title', own: true }), row('s2', 'E:/b', 900), row('s3', 'E:/a', 20, { archived: true })]
  const open = [
    chat('k1', 'E:/a', 100, { sessionId: 's1', state: 'working' }),
    chat('k2', 'E:/c', 400, { parent: 'k1', state: 'needs-you' }),
    chat('k3', 'E:/a', 10, { title: '' }),
  ]
  expect(shape(chatGroups(rows, open, { query: '', archived: false, names }))).toEqual([
    ['E:/b', ['s2:row s2']],
    // the side session is under its chat (not in its own folder), and its activity counts for that project
    ['E:/a', ['k1:saved title[k2]', 'k3:New chat']],
  ])
  const all = chatGroups(rows, open, { query: '', archived: true, names })
  expect(all[1]?.entries.map(e => e.id)).toEqual(['s1', 's3', 'k3'])
  expect(needsOwner(open)).toBe(1)
  // an open chat is listed even when its saved session is archived
  expect(chatGroups([row('s1', 'E:/a', 5, { archived: true })], [chat('k1', 'E:/a', 6, { sessionId: 's1' })], { query: '', archived: false, names })[0]?.entries.length).toBe(1)
})

test('the chat list: a search looks at title, project and agent, and keeps a chat whose side session matches', () => {
  const rows = [row('s2', 'E:/bravo', 90)]
  const open = [chat('k1', 'E:/alpha', 10), chat('k2', 'E:/alpha', 20, { parent: 'k1', title: 'Fix the tests' })]
  const find = (query: string) => shape(chatGroups(rows, open, { query, archived: false, names }))
  expect(find('FIX')).toEqual([['E:/alpha', ['k1:chat k1[k2]']]])
  expect(find('bravo')).toEqual([['E:/bravo', ['s2:row s2']]])
  expect(find('claude code').length).toBe(2)
  expect(find('nothing here')).toEqual([])
})

// The words the chat list draws; the countdown is until() of chat-view-parts.ts, tested there.
test('relative time', () => {
  const now = new Date(2026, 11, 18, 15, 0, 0).getTime()
  expect(relativeTime(now - 30_000, now)).toBe('just now')
  expect(relativeTime(now - 5 * 60_000, now)).toBe('5 min ago')
  const today = new Date(2026, 11, 18, 12, 0, 0).getTime()
  expect(relativeTime(today, now)).toBe('12:00')
  const yesterday = new Date(2026, 11, 17, 14, 2, 0).getTime()
  expect(relativeTime(yesterday, now)).toBe('yesterday 14:02')
  const older = new Date(2026, 11, 16, 14, 2, 0).getTime()
  expect(relativeTime(older, now)).toBe('16-12-2026 14:02')
})

test('folder name', () => {
  expect(folderName('')).toBe('this vault')
  expect(folderName('C:\\work\\project')).toBe('project')
  expect(folderName('/home/me/project')).toBe('project')
})
