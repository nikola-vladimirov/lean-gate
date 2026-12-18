import { expect, test } from 'claude-code/testing'

import { asciiLower, awkNum, byteCompare, byteLength, compareDigits, cutBytes, eolOf, escapeGlob, gateNorm, joinRecs, newlines, records, splitRecs, stripCr } from './shellbits'

test('P8 helpers: bytes are UTF-8 bytes, and a cut never leaves half a character', () => {
  expect(byteLength('aé€')).toBe(6)
  expect(cutBytes('aéb', 3)).toBe('aé')
  expect(cutBytes('aéb', 2)).toBe('a')
  expect(cutBytes('abc', 10)).toBe('abc')
  expect(cutBytes('€€', 5)).toBe('€')
  expect(cutBytes('x', 0)).toBe('')
})

test('P8 helpers: lower case is A to Z only, and strings sort by their bytes', () => {
  expect(asciiLower('ÀBC Ж')).toBe('Àbc Ж')
  expect(['b', 'a', 'B', '_c', '1', 'é', 'ab'].sort(byteCompare)).toEqual(['1', 'B', '_c', 'a', 'ab', 'b', 'é'])
  expect(byteCompare('a', 'a')).toBe(0)
  expect(byteCompare('€', '\u{1F600}')).toBeLessThan(0)
})

test('P8 helpers: a record is a line without its newline; a last line with none counts and an empty text has none', () => {
  expect(records('a\nb\n')).toEqual(['a', 'b'])
  expect(records('a\nb')).toEqual(['a', 'b'])
  expect(records('a\n\n')).toEqual(['a', ''])
  expect(records('')).toEqual([])
  expect(records('\n')).toEqual([''])
  expect(stripCr('a\r')).toBe('a')
  expect(stripCr('a\r\r')).toBe('a\r')
  expect(newlines('a\nb')).toBe(1)
})

test('P8 helpers: lines keep the end they had, and one with none gets the file\'s', () => {
  expect(splitRecs('a\r\nb\nc')).toEqual([{ body: 'a', eol: '\r\n' }, { body: 'b', eol: '\n' }, { body: 'c', eol: '' }])
  expect(joinRecs(splitRecs('a\r\nb\nc'), '\r\n')).toBe('a\r\nb\nc\r\n')
  expect(joinRecs(splitRecs('a\r\nb\r\n'), '\n')).toBe('a\r\nb\r\n')
  expect(splitRecs('')).toEqual([])
  expect(eolOf('a\r\nb\r\nc\n')).toBe('\r\n')
  expect(eolOf('a\r\nb\nc\n')).toBe('\n')
  expect(eolOf('a')).toBe('\n')
})

test('P8 helpers: awk reads the number a string starts with, else 0', () => {
  expect([awkNum('10'), awkNum('5abc'), awkNum('abc'), awkNum(' 7'), awkNum('-1'), awkNum('1.5'), awkNum('.5'), awkNum('1e2'), awkNum('')]).toEqual([10, 5, 0, 7, -1, 1.5, 0.5, 100, 0])
})

test('P8 helpers: paths are compared lower case, with forward slashes, one slash in a row, /e/ as e:/ and no slash at the end', () => {
  expect(gateNorm('E:\\Claude Sessions\\Proj\\')).toBe('e:/claude sessions/proj')
  expect(gateNorm('/e/Foo//Bar/')).toBe('e:/foo/bar')
  expect(gateNorm('/e')).toBe('e:')
  expect(gateNorm('/e/')).toBe('e:')
  expect(gateNorm('/')).toBe('/')
  expect(gateNorm('/tmp/X')).toBe('/tmp/x')
  expect(gateNorm('E:/')).toBe('e:')
})

test('P8 helpers: a glob character in a name gets a backslash; digit strings compare as numbers of any size', () => {
  expect(escapeGlob('a[1]*?\\b')).toBe('a\\[1\\]\\*\\?\\\\b')
  expect(escapeGlob('plain')).toBe('plain')
  expect(compareDigits('008', '8')).toBe(0)
  expect(compareDigits('9', '10')).toBeLessThan(0)
  expect(compareDigits('12345678901234567890', '12345678901234567891')).toBeLessThan(0)
  expect(compareDigits('0', '000')).toBe(0)
})
