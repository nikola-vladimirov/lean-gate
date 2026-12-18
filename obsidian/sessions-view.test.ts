import { expect, test } from 'claude-code/testing'
// These words are drawn by the sessions pane; they live in sessions.ts because a test cannot load a file that imports Obsidian.
import { countdown, folderName, relativeTime } from './sessions'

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

test('countdown', () => {
  const now = 1_000_000
  expect(countdown(now / 1000 + 45 * 60, now)).toBe('resets in 45 min')
  expect(countdown(now / 1000 + 2 * 3600 + 15 * 60, now)).toBe('resets in 2 h 15 min')
  expect(countdown(now / 1000 + 3 * 24 * 3600, now)).toBe('resets in 3 d')
  expect(countdown(now / 1000 - 1, now)).toBe('resetting now')
})

test('folder name', () => {
  expect(folderName('')).toBe('this vault')
  expect(folderName('C:\\work\\project')).toBe('project')
  expect(folderName('/home/me/project')).toBe('project')
})
