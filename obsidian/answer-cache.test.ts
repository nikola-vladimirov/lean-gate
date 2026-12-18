import { expect, test } from 'claude-code/testing'
import { cacheKey, emptyCache, getAnswer, putAnswer } from './answer-cache'

const HOUR = 60 * 60 * 1000

test('D3: the same key comes back with the cached answer', () => {
  const d = emptyCache()
  const key = cacheKey('what is X?', 'notes/x.md', 1000)
  putAnswer(d, key, 'X is 1', 5000)
  expect(getAnswer(d, key, 5000)).toBe('X is 1')
  // The key from the same parts still hits.
  expect(getAnswer(d, cacheKey('what is X?', 'notes/x.md', 1000), 6000)).toBe('X is 1')
})

test('D3: a different note mtime is a different key, so it is a miss', () => {
  const d = emptyCache()
  putAnswer(d, cacheKey('what is X?', 'notes/x.md', 1000), 'X is 1', 5000)
  expect(getAnswer(d, cacheKey('what is X?', 'notes/x.md', 2000), 5000)).toBeUndefined()
})

test('D3: an answer a day old is expired, and exactly 24 h counts as expired', () => {
  const d = emptyCache()
  const key = cacheKey('q', 'n.md', 0)
  putAnswer(d, key, 'a', 1000)
  expect(getAnswer(d, key, 1000 + 24 * HOUR - 1)).toBe('a')
  expect(getAnswer(d, key, 1000 + 24 * HOUR)).toBeUndefined()
  expect(getAnswer(d, key, 1000 + 24 * HOUR + 1)).toBeUndefined()
})

test('D3: the question is trimmed, so the same question with spacing hits', () => {
  const spaced = cacheKey('  what is X?  ', 'notes/x.md', 1000)
  const tight = cacheKey('what is X?', 'notes/x.md', 1000)
  expect(spaced).toBe(tight)
  const d = emptyCache()
  putAnswer(d, spaced, 'X is 1', 5000)
  expect(getAnswer(d, tight, 6000)).toBe('X is 1')
})

test('D3: two questions or two notes never share a key', () => {
  expect(cacheKey('a', 'b', 1) === cacheKey('ab', '', 1)).toBe(false)
  expect(cacheKey('a', 'b', 1) === cacheKey('a', 'b', 11)).toBe(false)
  expect(cacheKey('a"b', 'c', 1) === cacheKey('a', '"b', 1)).toBe(false)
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
