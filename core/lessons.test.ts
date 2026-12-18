import { expect, test } from 'claude-code/testing'

import { cleanField, cleanText, countEntries, drop, entryLine, hasRule, HEADER, lessonKey, parseLessonArgs, promote, review, rulesView } from './lessons'

// Expectations marked "bash" were taken from the bash version (awk) on the same text, 2026-12-18.
const file = (...entries: string[]): string => ['# Lessons', '', '## Local rules', '', '## Entries', '', ...entries, ''].join('\n')

test('P8 lessons: two lessons are the same when only case, punctuation and spacing differ', () => {
  expect(lessonKey('Haiku passes  fixture-work, at LOW effort!')).toBe('haiku passes fixture work at low effort')
  expect(lessonKey('  ...A  ')).toBe('a')
  expect(lessonKey('Ünï ТЕСТ x')).toBe('n x')
  expect(lessonKey('')).toBe('')
})

test('P8 lessons: the text loses its line ends and trailing spaces, a project or mode loses its bars, and an empty text is refused', () => {
  expect(cleanText('a\r\nb  \n')).toBe('a  b')
  expect(cleanText('x | y')).toBe('x | y')
  expect(cleanText('  \n')).toBeNull()
  expect(cleanField('a | b\r\nc')).toBe('a  bc')
  expect(entryLine('2026-12-18', 'p', 'm', 'text | with bar')).toBe('- 2026-12-18 | p | m | text | with bar')
})

test('P8 lessons: words join into the text, --mode and --project take the next word, and a trailing --mode ends the parse', () => {
  expect(parseLessonArgs(['Use', 'tabs', '--mode', 'build', 'always', '--project', 'p'])).toEqual({ text: 'Use tabs always', mode: 'build', project: 'p' })
  expect(parseLessonArgs(['x', '--mode'])).toEqual({ text: 'x', mode: '', project: '-' })
  expect(parseLessonArgs([])).toEqual({ text: '', mode: '-', project: '-' })
  expect(parseLessonArgs(['', 'a', '', 'b'])).toEqual({ text: 'a  b', mode: '-', project: '-' })
})

test('P8 lessons: entries and rules are found by their text, in their own section only', () => {
  const text = file('- 2026-12-01 | p | m | Same text here', '- 2026-12-02 | p | m | same TEXT here!', '- 2026-12-03 | p | m | Other').replace('## Local rules\n', '## Local rules\n- A rule\n')
  expect(countEntries(text, lessonKey('Same text here'))).toBe(2)
  expect(countEntries(text, lessonKey('A rule'))).toBe(0)
  expect(hasRule(text, lessonKey('a rule'))).toBe(true)
  expect(hasRule(text, lessonKey('Other'))).toBe(false)
  expect(countEntries(HEADER.join('\n'), 'x')).toBe(0)
})

test('P8 lessons: promoting moves every entry with the text to the archive and puts the rule once right under Local rules', () => {
  const text = file('- 2026-12-01 | p | m | Same text here', '- 2026-12-02 | p | m | Other', '- 2026-12-03 | q | n | same text here')
  const key = lessonKey('Same text here')
  const first = promote(text, key, '- Same text here', '\n')
  expect(first.text).toBe(file('- 2026-12-02 | p | m | Other').replace('## Local rules\n', '## Local rules\n- Same text here\n'))
  expect(first.archived).toEqual(['- 2026-12-01 | p | m | Same text here', '- 2026-12-03 | q | n | same text here'])
  // a rule that is there already is not added again (bash)
  expect(promote(first.text + '- 2026-12-04 | p | m | Same text here\n', key, '- Same text here', '\n').text.split('\n').filter(line => line === '- Same text here')).toHaveLength(1)
})

test('P8 lessons: a file with CRLF keeps CRLF on every line it had, and the added rule takes it too', () => {
  const crlf = file('- 2026-12-01 | p | m | Same text here', '- 2026-12-02 | p | m | Other').replace(/\n/g, '\r\n')
  const out = promote(crlf, lessonKey('Same text here'), '- Same text here', '\r\n')
  expect(out.text).toBe(file('- 2026-12-02 | p | m | Other').replace('## Local rules\n', '## Local rules\n- Same text here\n').replace(/\n/g, '\r\n'))
  expect(out.archived).toEqual(['- 2026-12-01 | p | m | Same text here'])
  expect(drop(crlf, lessonKey('Other'), '\r\n').text).toBe(file('- 2026-12-01 | p | m | Same text here').replace(/\n/g, '\r\n'))
})

test('P8 lessons: dropping moves the entries to the archive marked superseded and leaves rules and other lines', () => {
  const text = file('- 2026-12-01 | p | m | Old rule', '- 2026-12-02 | p | m | Keep', '- 2026-12-03 | p | m | old RULE.').replace('## Local rules\n', '## Local rules\n- Old rule\n')
  const out = drop(text, lessonKey('Old rule'), '\n')
  expect(out.archived).toEqual(['- 2026-12-01 | p | m | Old rule (superseded)', '- 2026-12-03 | p | m | old RULE. (superseded)'])
  expect(out.text).toBe(file('- 2026-12-02 | p | m | Keep').replace('## Local rules\n', '## Local rules\n- Old rule\n'))
  expect(drop(text, lessonKey('nothing like it'), '\n').archived).toEqual([])
})

test('P8 lessons: review lists entries older than the cutoff that no rule covers, with their line numbers', () => {
  const text = file('- 2026-01-01 | p | m | Old unpromoted', '- 2026-01-02 | p | m | Covered', '- 2026-12-31 | p | m | Fresh').replace('## Local rules\n', '## Local rules\n- Covered\n')
  expect(review(text, '2026-06-01')).toEqual(['L8: - 2026-01-01 | p | m | Old unpromoted', '1 unpromoted lesson(s) older than 2026-06-01'])
  expect(review(text, '2026-01-01')).toEqual(['0 unpromoted lesson(s) older than 2026-01-01'])
  expect(review('', '')).toEqual(['0 unpromoted lesson(s) older than '])
  // a rule written after the entry does not cover it, as awk read the file once
  const late = ['## Entries', '- 2026-01-01 | p | m | Late', '## Local rules', '- Late'].join('\n')
  expect(review(late, '2026-06-01')).toEqual(['L2: - 2026-01-01 | p | m | Late', '1 unpromoted lesson(s) older than 2026-06-01'])
})

test('P8 lessons: the list shows the Local rules section as it is and counts the entries; a CRLF file reads the same', () => {
  const text = file('- 2026-12-01 | p | m | One', '- 2026-12-02 | p | m | Two').replace('## Local rules\n', '## Local rules\n- A rule\n')
  expect(rulesView(text)).toEqual({ rules: ['## Local rules', '- A rule', ''], entries: 2 })
  expect(rulesView(text.replace(/\n/g, '\r\n'))).toEqual(rulesView(text))
  expect(rulesView('')).toEqual({ rules: [], entries: 0 })
})
