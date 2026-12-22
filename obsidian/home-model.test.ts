import { expect, test } from 'claude-code/testing'
import { LIST_REQUESTS, ago, approveArgs, commandLine, declineArgs, parseRequests } from './home-model'

const HASH = 'a'.repeat(64)
const one = { id: '2026-12-22-160500-review-on-opus', status: 'waiting', title: 'Review', why: 'because', run: ['lean-gate', 'mode', 'edit'], from: 'E:/v', asked: '2026-12-22T16:05:00Z', seen: HASH }

test('5.0 Home: the request list is read, a bad id, status or hash is dropped, and junk is not a list', () => {
  const out = JSON.stringify([one, { ...one, id: '--all' }, { ...one, status: 'done' }, { ...one, seen: 'x' }, 'junk'])
  const got = parseRequests(out)
  expect(got?.map(r => r.id)).toEqual([one.id])
  expect(got?.[0]?.run).toEqual(['lean-gate', 'mode', 'edit'])
  expect(parseRequests('{"id":1}')).toBe(undefined)
  expect(parseRequests('no request yet')).toBe(undefined)
  expect(LIST_REQUESTS).toEqual(['request', 'list', '--all', '--json'])
})

test('5.0 Home: approving sends the hash of the text shown; declining sends a reason on one line, or none', () => {
  expect(approveArgs({ id: one.id, seen: HASH })).toEqual(['request', 'approve', one.id, '--seen', HASH])
  expect(declineArgs(one.id, '')).toEqual(['request', 'decline', one.id])
  expect(declineArgs(one.id, 'not\nnow')).toEqual(['request', 'decline', one.id, '--why', 'not now'])
})

test('5.0 Home: the command is shown with what would need quotes in them, and ages in words', () => {
  expect(commandLine(['git', 'commit', '-m', 'two words'])).toBe('git commit -m "two words"')
  const now = Date.parse('2026-12-22T18:05:00Z')
  expect(ago('2026-12-22T18:04:40Z', now)).toBe('just now')
  expect(ago('2026-12-22T16:05:00Z', now)).toBe('2 h ago')
  expect(ago('', now)).toBe('')
})
