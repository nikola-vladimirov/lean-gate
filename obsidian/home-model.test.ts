import { expect, test } from 'claude-code/testing'
import { newRequest } from '../core/request'
import { ago, approveArgs, commandLine, declineArgs, mayBeMarked, requestItems, tidyPanes, type PaneAt } from './home-model'

const HASH = 'a'.repeat(64)
const ID = '2026-12-22-160500-review'
const file = (id: string, asked: string, name = `${id}.md`) => ({ name, seen: HASH, text: newRequest({ id, title: 'Review', why: 'because', run: ['lean-gate', 'mode', 'edit'], from: 'E:/v', session: '', asked }) })

test('5.0 Home: requests come from their files, newest first; a file that is no request or is not named for its id is left out', () => {
  const later = '2026-12-22-170000-later'
  const got = requestItems([file(ID, '2026-12-22T16:05:00Z'), file(later, '2026-12-22T17:00:00Z'), file('2026-12-22-180000-copy', '2026-12-22T18:00:00Z', 'copy.md'), { name: 'note.md', seen: HASH, text: 'a note' }])
  expect(got.map(r => r.id)).toEqual([later, ID])
  expect(got[1]?.status).toBe('waiting')
  expect(got[1]?.why).toBe('because')
  expect(got[1]?.run).toEqual(['lean-gate', 'mode', 'edit'])
  expect(got[1]?.seen).toBe(HASH)
})

test('5.0 Home: approving sends the hash of the text shown; declining sends a reason on one line, or none', () => {
  expect(approveArgs({ id: ID, seen: HASH })).toEqual(['request', 'approve', ID, '--seen', HASH])
  expect(declineArgs(ID, '')).toEqual(['request', 'decline', ID])
  expect(declineArgs(ID, 'not\nnow')).toEqual(['request', 'decline', ID, '--why', 'not now'])
})

test('5.0 Home: the command is shown with what would need quotes in them, and ages in words', () => {
  expect(commandLine(['git', 'commit', '-m', 'two words'])).toBe('git commit -m "two words"')
  const now = Date.parse('2026-12-22T18:05:00Z')
  expect(ago('2026-12-22T18:04:40Z', now)).toBe('just now')
  expect(ago('2026-12-22T16:05:00Z', now)).toBe('2 h ago')
  expect(ago('', now)).toBe('')
})

test('5.0 Home: only a note that starts with a comment, or is not in the cache yet, is opened for the mark', () => {
  const at = (type: string, line: number) => ({ sections: [{ type, position: { start: { line } } }] })
  expect(mayBeMarked(null)).toBe(true)
  expect(mayBeMarked(at('html', 0))).toBe(true)
  expect(mayBeMarked(at('heading', 0))).toBe(false)
  expect(mayBeMarked(at('html', 2))).toBe(false)
  expect(mayBeMarked(at('yaml', 0))).toBe(false)
  expect(mayBeMarked({})).toBe(false)
})

const pane = (kind: PaneAt['kind'], tab = '', pinned = true, shown = false): PaneAt => ({ kind, tab, pinned, shown })

test('5.0 upgrade: the old panes become one Home in the place of the first, and one chat stays', () => {
  // The right side bar of 4.1.0 after 5.0 added a Home beside it: chat, health, now, inspector, sessions, running, projects, providers, home.
  const saved = [pane('chat'), pane('old', 'health'), pane('old', 'home'), pane('old', 'work'), pane('list'), pane('old', 'work'), pane('old', 'projects'), pane('old', 'work'), pane('home', 'settings', false, true)]
  expect(tidyPanes(saved)).toEqual({ home: { at: 1, tab: 'settings', pinned: true }, close: [2, 3, 5, 6, 7, 8, 4], show: [1] })
})

test('5.0 upgrade: an old pane on screen gives its tab; with none on screen the Home keeps its own', () => {
  expect(tidyPanes([pane('old', 'health', false, false), pane('old', 'work', false, true)])).toEqual({ home: { at: 0, tab: 'work', pinned: false }, close: [1], show: [0] })
  expect(tidyPanes([pane('old', 'health'), pane('home', 'projects')])).toEqual({ home: { at: 0, tab: 'projects', pinned: true }, close: [1], show: [] })
})

test('5.0 upgrade: a chat that runs or holds words not sent, and a Home with text not saved, are never closed', () => {
  const used = (p: PaneAt): PaneAt => ({ ...p, inUse: true })
  expect(tidyPanes([pane('old', 'health'), pane('chat'), used(pane('chat', '', false)), used(pane('chat', '', false))])).toEqual({ home: { at: 0, tab: 'home', pinned: true }, close: [1], show: [] })
  expect(tidyPanes([pane('old', 'health', true, true), used(pane('home', 'settings')), pane('home')])).toEqual({ close: [0, 2], show: [1] })
  expect(tidyPanes([pane('list'), pane('chat'), pane('home'), used(pane('home'))])).toEqual({ close: [0], show: [] })
})

test('5.0 upgrade: the chats list turns into the chat only when there is none, and a layout without old panes is left as it is', () => {
  expect(tidyPanes([pane('list', '', true, true)])).toEqual({ chat: { at: 0, pinned: true }, close: [], show: [0] })
  expect(tidyPanes([pane('chat', '', false), pane('chat'), pane('list', '', false, true)])).toEqual({ close: [0, 2], show: [1] })
  expect(tidyPanes([pane('home', 'work'), pane('chat'), pane('chat'), pane('home')])).toBeUndefined()
})

test('5.0 Home: a request that waits comes before the answered ones, so a long history never cuts it off', () => {
  const old = file('2026-01-01-000000-old', '2026-01-01T00:00:00Z')
  const done = Array.from({ length: 250 }, (_, i) => {
    const f = file(`2026-12-22-${String(100000 + i)}-done`, '2026-12-22T16:05:00Z')
    return { ...f, text: f.text.replace('status: waiting', 'status: approved') }
  })
  const got = requestItems([...done, old])
  expect(got.length).toBe(200)
  expect(got[0]?.id).toBe('2026-01-01-000000-old')
})
