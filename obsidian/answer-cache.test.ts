import { expect, test } from 'claude-code/testing'
import { MAX_CACHE_BYTES, cacheKey, emptyCache, fitCache, getAnswer, putAnswer } from './answer-cache'

const HOUR = 60 * 60 * 1000

test('D3: the same key comes back with the cached answer', () => {
  const d = emptyCache()
  const key = cacheKey('what is X?', 'notes/x.md', 1000, 'claude-code')
  putAnswer(d, key, 'X is 1', 5000)
  expect(getAnswer(d, key, 5000)).toBe('X is 1')
  // The key from the same parts still hits.
  expect(getAnswer(d, cacheKey('what is X?', 'notes/x.md', 1000, 'claude-code'), 6000)).toBe('X is 1')
})

test('D3: a different note mtime is a different key, so it is a miss', () => {
  const d = emptyCache()
  putAnswer(d, cacheKey('what is X?', 'notes/x.md', 1000, 'claude-code'), 'X is 1', 5000)
  expect(getAnswer(d, cacheKey('what is X?', 'notes/x.md', 2000, 'claude-code'), 5000)).toBeUndefined()
})

test('D3: an answer a day old is expired, and exactly 24 h counts as expired', () => {
  const d = emptyCache()
  const key = cacheKey('q', 'n.md', 0, 'claude-code')
  putAnswer(d, key, 'a', 1000)
  expect(getAnswer(d, key, 1000 + 24 * HOUR - 1)).toBe('a')
  expect(getAnswer(d, key, 1000 + 24 * HOUR)).toBeUndefined()
  expect(getAnswer(d, key, 1000 + 24 * HOUR + 1)).toBeUndefined()
})

test('D3: the question is trimmed, so the same question with spacing hits', () => {
  const spaced = cacheKey('  what is X?  ', 'notes/x.md', 1000, 'claude-code')
  const tight = cacheKey('what is X?', 'notes/x.md', 1000, 'claude-code')
  expect(spaced).toBe(tight)
  const d = emptyCache()
  putAnswer(d, spaced, 'X is 1', 5000)
  expect(getAnswer(d, tight, 6000)).toBe('X is 1')
})

test('D3: two questions or two notes never share a key', () => {
  expect(cacheKey('a', 'b', 1, 'claude-code') === cacheKey('ab', '', 1, 'claude-code')).toBe(false)
  expect(cacheKey('a', 'b', 1, 'claude-code') === cacheKey('a', 'b', 11, 'claude-code')).toBe(false)
  expect(cacheKey('a"b', 'c', 1, 'claude-code') === cacheKey('a', '"b', 1, 'claude-code')).toBe(false)
  // another agent's answer is never this one's
  expect(cacheKey('a', 'b', 1, 'claude-code') === cacheKey('a', 'b', 1, 'opencode')).toBe(false)
})

test('D3: a 201st entry drops the oldest', () => {
  const d = emptyCache()
  for (let i = 0; i < 200; i++) putAnswer(d, `k${i}`, `a${i}`, 1000 + i)
  expect(Object.keys(d.entries).length).toBe(200)
  putAnswer(d, 'k200', 'a200', 1000 + 200)
  expect(Object.keys(d.entries).length).toBe(200)
  expect(getAnswer(d, 'k0', 2000)).toBeUndefined()
  expect(getAnswer(d, 'k1', 2000)).toBe('a1')
})

test('D3: the cache stays under 1 MB of JSON in all: the oldest answers go first, and a long answer is kept', () => {
  const d = emptyCache()
  const long = 'x'.repeat(19_000)
  for (let i = 0; i < 60; i++) putAnswer(d, cacheKey(`q${i}`, 'n.md', 1, 'claude-code'), long, 1000 + i)
  const size = new TextEncoder().encode(JSON.stringify(d.entries)).length
  expect(size <= MAX_CACHE_BYTES).toBe(true)
  expect(size > MAX_CACHE_BYTES - 40_000).toBe(true)
  // the newest is there whole, the oldest is gone
  expect(getAnswer(d, cacheKey('q59', 'n.md', 1, 'claude-code'), 2000)).toBe(long)
  expect(getAnswer(d, cacheKey('q0', 'n.md', 1, 'claude-code'), 2000)).toBeUndefined()
  // letters that take more than one byte count as what they take
  const wide = emptyCache()
  for (let i = 0; i < 40; i++) putAnswer(wide, `k${i}`, 'я'.repeat(19_000), i)
  expect(new TextEncoder().encode(JSON.stringify(wide.entries)).length <= MAX_CACHE_BYTES).toBe(true)
  // a cache that fits is left alone
  const small = { entries: { a: { answer: 'x', at: 1 } } }
  fitCache(small)
  expect(small).toEqual({ entries: { a: { answer: 'x', at: 1 } } })
})
