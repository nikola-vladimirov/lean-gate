import { expect, test } from 'claude-code/testing'
import { newRequest } from '../core/request'
import { ago, approveArgs, commandLine, declineArgs, requestItems } from './home-model'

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
