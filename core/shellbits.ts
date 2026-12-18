// Small pure helpers for the ported read and display commands (4.0 P8, batches 1 and 3). They stand in for what bash got from awk,
// sort and tr in the C locale: byte lengths, ASCII-only lower case, byte order, an awk record and an awk number. The files
// that use them are core/shell-helpers.mjs and the *.ts command modules next to this one.

const encoder = new TextEncoder()

export const byteLength = (s: string): number => encoder.encode(s).length

// The longest start of s that fits in max UTF-8 bytes. awk's substr cut bytes and could leave half a character; this never does.
export function cutBytes(s: string, max: number): string {
  let used = 0
  let end = 0
  for (const ch of s) {
    const size = byteLength(ch)
    if (used + size > max) break
    used += size
    end += ch.length
  }
  return s.slice(0, end)
}

// tolower in the C locale: A to Z only. A JS toLowerCase would also change accented and Cyrillic capitals.
export const asciiLower = (s: string): string => s.replace(/[A-Z]+/g, part => part.toLowerCase())

// sort in the C locale: by UTF-8 bytes, a shorter string first when one starts the other.
export function byteCompare(a: string, b: string): number {
  const x = encoder.encode(a)
  const y = encoder.encode(b)
  const common = Math.min(x.length, y.length)
  for (let i = 0; i < common; i++) {
    const diff = (x[i] ?? 0) - (y[i] ?? 0)
    if (diff !== 0) return diff
  }
  return x.length - y.length
}

// A line as awk reads it: the text without its newline. A last line with no newline counts; an empty text has no line.
export function records(text: string): string[] {
  if (text === '') return []
  const lines = text.split('\n')
  if (lines[lines.length - 1] === '') lines.pop()
  return lines
}

export const stripCr = (line: string): string => (line.endsWith('\r') ? line.slice(0, -1) : line)

// wc -l: the newlines in the text.
export const newlines = (text: string): number => text.split('\n').length - 1

// A line and what ended it: '\n', '\r\n', or '' for a last line that had no end.
export type Rec = { body: string; eol: string }

export function splitRecs(text: string): Rec[] {
  return records(text).map((piece, i, all) => {
    const last = i === all.length - 1 && !text.endsWith('\n')
    return piece.endsWith('\r') ? { body: piece.slice(0, -1), eol: '\r\n' } : { body: piece, eol: last ? '' : '\n' }
  })
}

// Puts the lines back; a line with no end of its own (a new one, or the last of a file with no final newline) gets eol.
export const joinRecs = (recs: Rec[], eol: string): string => recs.map(rec => rec.body + (rec.eol === '' ? eol : rec.eol)).join('')

// The line end a file uses: CRLF when it has more of those than bare LF, else LF.
export function eolOf(text: string): string {
  const crlf = text.split('\r\n').length - 1
  return crlf > 0 && crlf >= newlines(text) - crlf ? '\r\n' : '\n'
}

// awk's idea of a number in a string: what it starts with, else 0 ("5abc" is 5, "abc" is 0).
export function awkNum(s: string): number {
  const found = /^[ \t\n]*([-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?)/.exec(s)
  return found?.[1] === undefined ? 0 : Number(found[1])
}

// The way the registry and the folders are compared: lower case, forward slashes, one slash in a row, Git Bash's /e/ as e:/,
// no slash at the end (scripts/gate-on.sh gate_norm).
export const gateNorm = (path: string): string =>
  asciiLower(path).replace(/\\/g, '/').replace(/\/+/g, '/').replace(/^\/([a-z])(\/|$)/, '$1:/').replace(/(.)\/$/, '$1')

// A name as a line of a .ignore file: the characters a glob reads as its own get a backslash.
export const escapeGlob = (name: string): string => name.replace(/[\][*?\\]/g, '\\$&')

// Digit strings compared as numbers of any size: 008 equals 8.
export function compareDigits(a: string, b: string): number {
  const x = a.replace(/^0+(?=\d)/, '')
  const y = b.replace(/^0+(?=\d)/, '')
  return x.length - y.length || (x < y ? -1 : x > y ? 1 : 0)
}
