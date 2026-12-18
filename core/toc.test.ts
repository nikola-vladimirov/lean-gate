import { expect, test } from 'claude-code/testing'

import { NOTE, renderToc, tocEntries, tocIsStale } from './toc'

// The expectations were taken from the bash version (toc_render, awk) on the same text, 2026-12-18.
const doc = (...tail: string[]): string[] => ['# T', 'intro', ...Array.from({ length: 90 }, () => 'x'), ...tail]
const SECTIONS = ['## A', 'a', '### A1', 'a1', '```', '## not a heading', '```', '## B', 'b']
const text = (lines: string[], eol = '\n'): string => lines.join(eol) + eol

function rendered(input: string, force = false): string {
  const result = renderToc(input, force)
  if (result.rc !== 0) throw new Error(`no table: rc ${result.rc}`)
  return result.text
}

test('P8 toc: a table goes above the first ## heading, one line per ## and ###, with the range each covers; a fenced ## is no heading', () => {
  const out = rendered(text(doc(...SECTIONS))).split('\n')
  expect(out.slice(0, 2)).toEqual(['# T', 'intro'])
  expect(out.slice(92)).toEqual([NOTE, '', '<!-- toc -->', '- 101-107: A', '  - 103-107: A1', '- 108-109: B', '<!-- /toc -->', '', '## A', 'a', '### A1', 'a1', '```', '## not a heading', '```', '## B', 'b', ''])
})

test('P8 toc: a second run changes nothing, and a run after an edit moves the ranges', () => {
  const first = rendered(text(doc(...SECTIONS)))
  expect(rendered(first)).toBe(first)
  const edited = first.replace('\na\n', '\na\nmore\nmore\n')
  expect(tocIsStale(edited)).toBe(true)
  expect(rendered(edited)).toContain('- 101-109: A')
  expect(tocIsStale(first)).toBe(false)
})

test('P8 toc: under 80 lines with no table is left alone, unless forced; no ## heading gives nothing to number', () => {
  const short = text(['# Short', '## A', 'x'])
  expect(renderToc(short, false)).toEqual({ rc: 3 })
  expect(rendered(short, true)).toBe(text(['# Short', NOTE, '', '<!-- toc -->', '- 8-9: A', '<!-- /toc -->', '', '## A', 'x']))
  expect(renderToc(text(['# No sections', 'text']), true)).toEqual({ rc: 4 })
  // a ## inside a fence is not a place for the table
  expect(renderToc(text(['# T', '```', '## in a fence', '```']), true)).toEqual({ rc: 4 })
})

test('P8 toc: CRLF stays CRLF, and a mixed file keeps the end each line had', () => {
  const crlf = rendered(text(['# Short', '## A', 'x'], '\r\n'), true)
  expect(crlf).toBe(text(['# Short', NOTE, '', '<!-- toc -->', '- 8-9: A', '<!-- /toc -->', '', '## A', 'x'], '\r\n'))
  const mixed = rendered('# Short\n## A\r\nx\r\ny\r\n', true)
  expect(mixed).toBe(`# Short\r\n${NOTE}\r\n\r\n<!-- toc -->\r\n- 8-10: A\r\n<!-- /toc -->\r\n\r\n## A\r\nx\r\ny\r\n`.replace('# Short\r\n', '# Short\n'))
  // a last line with no end gets one, as before
  expect(rendered('# Short\n## A\nx', true).endsWith('## A\nx\n')).toBe(true)
})

test('P8 toc: only the first marker pair counts, and an opening marker with no closing one is no table', () => {
  const two = text(['<!-- toc -->', '- 1-1: old', '<!-- /toc -->', '## A', 'a', '<!-- toc -->', '- 9-9: other', '<!-- /toc -->'])
  // the second pair is body text: section A runs to the end of the file
  expect(rendered(two, true)).toBe(text(['<!-- toc -->', '- 4-8: A', '<!-- /toc -->', '## A', 'a', '<!-- toc -->', '- 9-9: other', '<!-- /toc -->']))
  const open = rendered(text(['<!-- toc -->', '## A', 'a']), true)
  expect(open.split('\n').filter(line => line === '<!-- toc -->')).toHaveLength(2)
})

test('P8 toc: the entries counted are every line that looks like one, and a table with a stray CR in a line is stale', () => {
  expect(tocEntries(text(['- 1-2: a', '  - 3-4: b', 'not - 5-6: x', '- 7-8 no colon']))).toBe(2)
  expect(tocIsStale(text(['# T']))).toBe(true)
  const fresh = rendered(text(['# Short', '## A', 'x']), true)
  expect(tocIsStale(fresh)).toBe(false)
  expect(tocIsStale(fresh.replace('x\n', 'x\r\n'))).toBe(false)
  expect(tocIsStale(fresh.replace('x\n', 'x\ry\n'))).toBe(true)
})
