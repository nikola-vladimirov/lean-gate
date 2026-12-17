import { expect, test } from 'claude-code/testing'

import { fillPlaceholder, isPlaceholder, placeholderTitle } from './placeholders'

test('D45: isPlaceholder takes the mark on the first line only, with a BOM, spaces or any case', () => {
  expect(isPlaceholder('<!-- needs-input -->\nbody')).toBe(true)
  expect(isPlaceholder('﻿   <!-- NEEDS-INPUT -->\r\nbody')).toBe(true)
  expect(isPlaceholder('body\n<!-- needs-input -->')).toBe(false)
  expect(isPlaceholder('')).toBe(false)
})

test('D45: placeholderTitle is the first heading after the mark, else the file name without .md', () => {
  expect(placeholderTitle('folder/file.md', '<!-- needs-input -->\n# My title\nbody')).toBe('My title')
  expect(placeholderTitle('folder\\file.md', '<!-- needs-input -->\nbody')).toBe('file')
  expect(placeholderTitle('folder/other.markdown', '<!-- needs-input -->\n#notheading')).toBe('other.markdown')
})

test('D45: fillPlaceholder drops the mark line and a BOM, keeps every other byte, and leaves other files alone', () => {
  expect(fillPlaceholder('﻿   <!-- needs-input -->\nbody')).toBe('body')
  expect(fillPlaceholder('<!-- needs-input -->\r\nline1\r\nline2  \r\n')).toBe('line1\r\nline2  \r\n')
  expect(fillPlaceholder('<!-- needs-input -->')).toBe('')
  expect(fillPlaceholder('body\n<!-- needs-input -->')).toBe('body\n<!-- needs-input -->')
})
