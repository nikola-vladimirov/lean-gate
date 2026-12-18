import { expect, test } from 'claude-code/testing'

import { cardCodes, dueLine, fullReviewBase, recordFullReview, tagsAfter } from './reviewscope'

test('P8 review-scope: card codes that start a commit subject come once each, by prefix then number', () => {
  const subjects = ['EN10 later', 'EN8 Fibank', 'CM2: x', 'EN8 again', 'fix EN9 inside', 'EN11x glued', 'ABCDE1 long', 'ab3 lower', 'A1 one letter', 'ABCD12_x', 'XY007 padded', 'XY7 same number']
  // bash: CM2 EN8 EN10 (and XY007: XY7 is the same number, the first one in the log stays)
  expect(cardCodes(subjects)).toBe('CM2 EN8 EN10 XY007')
  expect(cardCodes([])).toBe('')
  expect(cardCodes(['EN9 a', 'EN100 b', 'EN20 c', 'AB1 d', 'ZZZZ5 e'])).toBe('AB1 EN9 EN20 EN100 ZZZZ5')
})

test('P8 review-scope: the full review of this repository is its own line, else the old bare tag', () => {
  const file = 'E:/a\tv1.0.0\nE:/b\tv2.0.0\nE:/a\tv1.1.0\n'
  expect(fullReviewBase(file, 'E:/a')).toBe('v1.1.0')
  expect(fullReviewBase(file, 'E:/b')).toBe('v2.0.0')
  expect(fullReviewBase(file, 'E:/c')).toBe('')
  expect(fullReviewBase('v0.9.0\nv0.8.0\n', 'E:/a')).toBe('v0.9.0')
  expect(fullReviewBase('\n\nE:/a\tv1\n', 'E:/zzz')).toBe('')
  expect(fullReviewBase('', 'E:/a')).toBe('')
})

test('P8 review-scope: recording replaces this repository\'s line and keeps the others', () => {
  expect(recordFullReview('E:/a\tv1.0.0\nE:/b\tv2.0.0\n', 'E:/a', 'v1.2.0')).toBe('E:/b\tv2.0.0\nE:/a\tv1.2.0\n')
  expect(recordFullReview('', 'E:/a', 'v1.0.0')).toBe('E:/a\tv1.0.0\n')
  // an old bare tag and a blank line do not carry over
  expect(recordFullReview('v0.9.0\n\nE:/b\tv2.0.0\n', 'E:/a', 'v1.0.0')).toBe('E:/b\tv2.0.0\nE:/a\tv1.0.0\n')
})

test('P8 review-scope: a full review is due with no record, a new major version, or 5 releases since the last one', () => {
  expect(dueLine('', false, 'v1.2.0', 0)).toBe('yes: no full review recorded yet')
  expect(dueLine('v1.0.0', false, 'v1.2.0', 2)).toBe('yes: no full review recorded yet')
  expect(dueLine('v1.9.0', true, 'v2.0.0', 1)).toBe('yes: a new major version since v1.9.0')
  expect(dueLine('v1.0.0', true, 'v1.5.0', 5)).toBe('yes: 5 releases since the full review at v1.0.0')
  expect(dueLine('v1.0.0', true, 'v1.4.0', 4)).toBe('no: 4 release(s) since the full review at v1.0.0')
  expect(dueLine('v1.0.0', true, 'v1.0.0', 0)).toBe('no: 0 release(s) since the full review at v1.0.0')
})

test('P8 review-scope: the releases since a tag are the tags after it in the sorted list', () => {
  const sorted = ['v1.0.0-beta.1', 'v1.0.0-beta.2', 'v1.0.0', 'v1.1.0']
  expect(tagsAfter(sorted, 'v1.0.0-beta.2')).toBe(2)
  expect(tagsAfter(sorted, 'v1.1.0')).toBe(0)
  expect(tagsAfter(sorted, 'v9')).toBe(0)
  expect(tagsAfter([], 'v1')).toBe(0)
})
