import { expect, test } from 'claude-code/testing'

import { docRow, docsMayShip, duplicateLines, firstContext, skillBytes, skillGroups } from './costs'
import { NOTE, renderToc } from './toc'

const lines = (n: number, text = 'x'): string[] => Array.from({ length: n }, () => text)
const joined = (...parts: string[]): string => parts.join('\n') + '\n'

// Rows and flags were checked against the bash version (cost), 2026-12-18.

test('P8 cost: a doc row is tokens, lines, toc or blanks, the path, and what is wrong with it', () => {
  expect(docRow('docs/a.md', joined('# A', 'x'), 40)).toBe('      10     2 lines       docs/a.md')
  expect(docRow('README.md', joined('# A', ...lines(80)), 400)).toBe('     100    81 lines       README.md  <- NEEDS TOC')
  // a contents heading is a table of its own
  expect(docRow('README.md', joined('# A', '## Contents', ...lines(80)), 400)).toBe('     100    82 lines       README.md')
})

test('P8 cost: a table that is not what a fresh one would be is STALE, a fresh one is not', () => {
  const body = joined('# T', ...lines(90), '## A', 'a', '## B', 'b')
  const result = renderToc(body, false)
  if (result.rc !== 0) throw new Error('no table')
  expect(docRow('d.md', result.text, 4000)).toContain('toc  d.md')
  expect(docRow('d.md', result.text, 4000)).not.toContain('STALE')
  expect(docRow('d.md', result.text.replace('## B', '## C'), 4000)).toContain('<- STALE TOC')
})

test('P8 cost: a state or handoff file over 60 lines is flagged, an archive of one is not, and the flags join', () => {
  expect(docRow('docs/HANDOFF.md', joined(...lines(61)), 122)).toBe('      30    61 lines       docs/HANDOFF.md  <- STATE FILE OVER 60 LINES')
  expect(docRow('docs/HANDOFF.md', joined(...lines(60)), 120)).toBe('      30    60 lines       docs/HANDOFF.md')
  expect(docRow('STATE-archive.md', joined(...lines(90)), 180)).not.toContain('STATE FILE')
  expect(docRow('x/my-state.md', joined(...lines(90)), 180)).toContain('<- NEEDS TOC, STATE FILE OVER 60 LINES')
})

test('P8 cost: a line of 50 bytes or more that two files share is listed once, case and list marks ignored, in the order first seen', () => {
  const long = 'The same sentence in two files is paid twice and drifts apart.'
  const out = duplicateLines([
    { path: '/a.md', text: `- ${long}\nshort\n` },
    { path: '/b.md', text: `## ${long.toUpperCase()}\n> Second line that is also long enough to count as shared here.\n` },
    { path: '/c.md', text: `1. ${long}\n${NOTE}\n> second line that is also long enough to count as shared here.\n` },
  ])
  expect(out).toEqual(['', 'DUPLICATE LINES across files (keep one home, point to it): 2', `  "${long.toLowerCase()}"`, '    in /a.md, /b.md, /c.md', '  "second line that is also long enough to count as shared here."', '    in /b.md, /c.md'])
  expect(duplicateLines([{ path: '/a.md', text: `${long}\n${long}\n` }])).toEqual(['', 'DUPLICATE LINES across files (keep one home, point to it): 0'])
  // the contents note is never one, and 49 bytes is not enough
  expect(duplicateLines([{ path: '/a.md', text: `${NOTE}\n${'y'.repeat(49)}\n` }, { path: '/b.md', text: `${NOTE}\n${'y'.repeat(49)}\n` }])).toHaveLength(2)
})

test('P8 cost: ten duplicates are listed and all are counted; the length counts bytes, and a shown line is cut at 90 bytes', () => {
  const files = ['/a.md', '/b.md'].map(path => ({ path, text: Array.from({ length: 12 }, (_, i) => `${'k'.repeat(48)}${String(i).padStart(2, '0')}`).join('\n') }))
  const out = duplicateLines(files)
  expect(out[1]).toBe('DUPLICATE LINES across files (keep one home, point to it): 12')
  expect(out).toHaveLength(2 + 20)
  // 30 two-byte letters are 60 bytes, enough; 24 are 48 bytes, not
  expect(duplicateLines([{ path: '/a', text: 'é'.repeat(30) }, { path: '/b', text: 'é'.repeat(30) }])).toHaveLength(4)
  expect(duplicateLines([{ path: '/a', text: 'é'.repeat(24) }, { path: '/b', text: 'é'.repeat(24) }])).toHaveLength(2)
  expect(duplicateLines([{ path: '/a', text: 'é'.repeat(60) }, { path: '/b', text: 'é'.repeat(60) }])[2]).toBe(`  "${'é'.repeat(45)}"`)
})

test('P8 cost: a skill costs the bytes of its name, description and when_to_use lines in the first front matter block', () => {
  const skill = ['---', 'name: wp-x', 'description: Does the thing.', 'other: ignored', 'when_to_use: Always.', '---', 'name: not in the block', ''].join('\n')
  expect(skillBytes(skill)).toBe('name: wp-x'.length + 1 + 'description: Does the thing.'.length + 1 + 'when_to_use: Always.'.length + 1)
  expect(skillBytes('name: x\n')).toBe(0)
  expect(skillBytes('')).toBe(0)
})

test('P8 cost: skills are grouped by the first word of the folder name, the biggest group first, ties in reverse line order', () => {
  expect(skillGroups([
    { folder: 'wp-a', bytes: 400 },
    { folder: 'wp-b', bytes: 400 },
    { folder: 'bricks-x', bytes: 1600 },
    { folder: 'solo', bytes: 400 },
    { folder: 'tie-a', bytes: 800 },
  ])).toEqual(['     400    1 skills  bricks-*', '     200    2 skills  wp-*', '     200    1 skills  tie-*', '     100    1 skills  solo-*'])
})

test('P8 cost: the first reply context is the first value of each of the three counters in the first usage line', () => {
  expect(firstContext('{"usage":{"input_tokens":10,"cache_creation_input_tokens":200,"cache_read_input_tokens":3000,"output_tokens":9},"usage":{"input_tokens":5}}')).toBe(3210)
  expect(firstContext('{"input_tokens":null,"input_tokens":50}')).toBe(0)
  expect(firstContext('{"ephemeral_5m_input_tokens":7}')).toBe(0)
  expect(firstContext('no usage here')).toBe(0)
})

test('P8 cost: docs/ may ship when the build does not leave it out, and the reason names the project kind', () => {
  expect(docsMayShip({ gitattributes: '*.md text\ndocs export-ignore\n', packageJson: '{}' })).toBe('')
  expect(docsMayShip({ npmignore: 'src\n/docs/\n' })).toBe('')
  expect(docsMayShip({ npmignore: 'docs\r\n', packageJson: '{"name":"x"}' })).toBe('an npm package (package.json is not private)')
  expect(docsMayShip({ packageJson: '{"files":["dist"]}' })).toBe('')
  expect(docsMayShip({ packageJson: '{"files":["dist","docs"]}' })).toBe('an npm package (package.json is not private)')
  expect(docsMayShip({ phpPlugin: 'plugin.php' })).toBe('a WordPress plugin (plugin.php)')
  expect(docsMayShip({ style: '/* Theme Name: X */' })).toBe('a WordPress theme')
  expect(docsMayShip({ packageJson: '{"private": true}' })).toBe('')
  expect(docsMayShip({})).toBe('')
})
