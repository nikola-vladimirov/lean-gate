import { expect, test } from 'claude-code/testing'

import { newestDrafts, projectOf } from './sessions'

const files = ['/d/2026-11-01-aaaa.md', '/d/2026-11-02-bbbb.md', '/d/2026-11-03-cccc.md', '/d/Sessions index.md']
const named: Record<string, string | undefined> = { '/d/2026-11-01-aaaa.md': 'alpha', '/d/2026-11-02-bbbb.md': 'beta', '/d/2026-11-03-cccc.md': 'alpha', '/d/Sessions index.md': '' }
const project = (file: string): string | undefined => named[file]

test('P8 sessions: the newest drafts come first, by name, as date, project and path with tabs', () => {
  expect(newestDrafts(files, '2', false, 'x', project)).toEqual(['Sessions i\t\t/d/Sessions index.md', '2026-11-03\talpha\t/d/2026-11-03-cccc.md'])
  expect(newestDrafts(files.slice(0, 3), '10', false, 'x', project)).toHaveLength(3)
})

test('P8 sessions: --here keeps this project only, and a draft that cannot be read is passed over and not counted', () => {
  expect(newestDrafts(files, '5', true, 'alpha', project)).toEqual(['2026-11-03\talpha\t/d/2026-11-03-cccc.md', '2026-11-01\talpha\t/d/2026-11-01-aaaa.md'])
  expect(newestDrafts(files.slice(0, 3), '1', false, 'x', file => (file.endsWith('cccc.md') ? undefined : project(file)))).toEqual(['2026-11-02\tbeta\t/d/2026-11-02-bbbb.md'])
})

test('P8 sessions: the count is read as awk reads a number', () => {
  expect(newestDrafts(files, 'abc', false, 'x', project)).toEqual([])
  expect(newestDrafts(files, '0', false, 'x', project)).toEqual([])
  expect(newestDrafts(files, '-1', false, 'x', project)).toEqual([])
  expect(newestDrafts(files, '2x', false, 'x', project)).toHaveLength(2)
  expect(newestDrafts(files, '1.5', false, 'x', project)).toHaveLength(2)
})

test('P8 sessions: the project is what follows "Project: " on the first such line, without a CR', () => {
  expect(projectOf(['# Draft', 'Project: alpha beta\r', 'Project: later'])).toBe('alpha beta')
  expect(projectOf(['project: lower', 'Project:none'])).toBe('')
  expect(projectOf([])).toBe('')
})
