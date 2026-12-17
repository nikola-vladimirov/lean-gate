import { expect, test } from 'claude-code/testing'

import { compareVersions, parseVersion, stampTemplate, templateOf, upgradePlan } from './templates'
import { readFront } from './vault'

test('D49: parseVersion takes major.minor only', () => {
  expect(parseVersion('1.2')).toEqual([1, 2])
  expect(parseVersion('10.20')).toEqual([10, 20])
  for (const bad of ['1.2.3', '1', '1.', '.2', '1.2 ', ' 1.2', 'a.2', '', '1234567.0']) expect(parseVersion(bad)).toBeUndefined()
})

test('D49: compareVersions orders versions and throws on a bad one', () => {
  expect(compareVersions('1.0', '1.1')).toBe(-1)
  expect(compareVersions('1.2', '1.2')).toBe(0)
  expect(compareVersions('2.0', '1.9')).toBe(1)
  expect(compareVersions('1.10', '1.9')).toBe(1)
  expect(() => compareVersions('1', '1.0')).toThrow('bad version')
})

test('D49: templateOf reads template: <type>@<version> from AGENTS.md', () => {
  expect(templateOf('---\ntemplate: wordpress-plugin@1.2\n---\nBody')).toEqual({ type: 'wordpress-plugin', version: '1.2' })
  for (const bad of ['---\ntemplate: bad_type@1.2\n---\n', '---\ntemplate: x@1.2.3\n---\n', '---\ntemplate: @1.2\n---\n', '---\nother: x\n---\n', '']) expect(templateOf(bad)).toBeUndefined()
})

test('D49: upgradePlan adds, updates untouched files, keeps the rest, flags both-changed, never removes, ignores unsafe paths', () => {
  const project = { 'same.md': 'same', 'updated.md': 'old text', 'conflict.md': 'owner changed', 'owner-only.md': 'owner', 'dropped.md': 'old', 'converged.md': 'new text', '_lean/x.md': 'x', '_LEAN/y.md': 'y', '../bad.md': 'x', '/abs.md': 'x' }
  const oldTpl = { 'TEMPLATE.md': 'meta', 'same.md': 'same', 'updated.md': 'old text', 'conflict.md': 'old', 'dropped.md': 'old', 'converged.md': 'old', 'old-only.md': 'old' }
  const newTpl = { 'TEMPLATE.md': 'meta new', 'same.md': 'same', 'updated.md': 'new text', 'conflict.md': 'new', 'converged.md': 'new text', 'new.md': 'new', 'constructor': 'c', '_lean/x.md': 'new', 'C:/evil.md': 'x' }
  expect(upgradePlan(project, oldTpl, newTpl)).toEqual({
    add: ['constructor', 'new.md'],
    update: ['updated.md'],
    keep: ['converged.md', 'dropped.md', 'owner-only.md', 'same.md'],
    conflict: ['conflict.md'],
  })
})

test('D49: stampTemplate sets template and keeps every other byte; bad values throw', () => {
  const after = stampTemplate('---\ntype: thing\nnote: hi\n---\nBody text', 'thing', '1.0')
  expect(after).toBe('---\ntype: thing\nnote: hi\ntemplate: thing@1.0\n---\nBody text')
  expect(readFront(stampTemplate('Just body', 'new-type', '2.3')).front.template).toBe('new-type@2.3')
  expect(() => stampTemplate('x', 'Bad Type', '1.0')).toThrow('bad template')
})
