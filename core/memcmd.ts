// Pure helpers for `lean-gate memory` (4.0 P8, ported from bin/lib/memory.sh): the project key, the note line, the one-line index, a
// tail, the plan file that holds the decision log, the layer a note is for and the order of `memory projects`. Reading and writing
// the store is the CLI's (core/memory-cli.mjs).
import type { MemoryLayer } from './memory.js'
import { asciiLower, byteCompare, byteLength, compareDigits, cutBytes, records } from './shellbits.js'

const encoder = new TextEncoder()

// cksum(1): CRC-32 with the polynomial 0x04C11DB7 over the bytes, then over the byte count (least significant byte first), complemented.
const CRC_TABLE: number[] = Array.from({ length: 256 }, (_, i) => {
  let c = i << 24
  for (let bit = 0; bit < 8; bit++) c = (c & 0x80000000) === 0 ? c << 1 : (c << 1) ^ 0x04c11db7
  return c >>> 0
})

export function cksum(bytes: Uint8Array): number {
  let crc = 0
  const feed = (byte: number): void => {
    crc = ((crc << 8) ^ (CRC_TABLE[((crc >>> 24) ^ byte) & 0xff] ?? 0)) >>> 0
  }
  for (const byte of bytes) feed(byte)
  for (let n = bytes.length; n > 0; n = Math.floor(n / 256)) feed(n % 256)
  return ~crc >>> 0
}

// mem_key: a project name as a store folder. ASCII lower case, every other byte (a UTF-8 letter is two or more) a hyphen, no hyphen
// or dot first, no hyphen last. A name with no ASCII letter left (Cyrillic, for one) still gets a stable key from its checksum.
// An empty name gives an empty key: the caller falls back to the folder name before it asks.
export function memKey(name: string): string {
  let kept = ''
  for (const byte of encoder.encode(asciiLower(name))) {
    const ok = (byte >= 0x61 && byte <= 0x7a) || (byte >= 0x30 && byte <= 0x39) || byte === 0x2e || byte === 0x5f || byte === 0x2d
    kept += ok ? String.fromCharCode(byte) : '-'
  }
  const key = kept.replace(/^[-.]+/, '').replace(/-+$/, '')
  return key !== '' || name === '' ? key : `p-${cksum(encoder.encode(name))}`
}

export const TAGS = ['decision', 'state', 'link', 'note']

export type MemArgs = { project: string; tag: string; layer: string; words: string }

// mem_args: --project, --layer and --tag with their values taken out (a missing value is empty); every other argument is a word of
// the note or a plain argument, joined by a line break (an empty word after the first leaves a second break, as it did).
export function memArgs(args: string[]): MemArgs {
  const out: MemArgs = { project: '', tag: 'note', layer: '', words: '' }
  for (let i = 0; i < args.length; i++) {
    const arg = args[i] ?? ''
    const value = args[i + 1] ?? ''
    if (arg === '--project') out.project = value
    else if (arg === '--layer') out.layer = value
    else if (arg === '--tag') out.tag = value
    else {
      out.words = `${out.words}${out.words === '' ? '' : '\n'}${arg}`
      continue
    }
    i++
  }
  return out
}

// The arguments the node-run subcommands (merge, inbox, done, layers) get: the words, one per line, none empty.
export const restOf = (words: string): string[] => words.split('\n').filter(word => word !== '')

// The first line of the words (`head -n 1`).
export const firstWord = (words: string): string => words.split('\n')[0] ?? ''

// `memory add` text: the words joined by spaces, trailing spaces gone.
export const noteText = (words: string): string => words.replace(/\n/g, ' ').replace(/ +$/, '')

export const noteLine = (date: string, tag: string, text: string): string => `- ${date} [${tag}] ${text.replace(/\n/g, ' ')}\n`

// mem_count: the lines that start with "- ".
export const countNotes = (text: string): number => records(text).filter(line => line.startsWith('- ')).length

// `memory list`: grep -n '^- ' with the colon made two spaces; the number is the line's own, so `forget` can use it.
export function listLines(text: string): string[] {
  return records(text).flatMap((line, i) => (line.startsWith('- ') ? [`${i + 1}  ${line.slice(2)}`] : []))
}

// tail -n count: the last lines; the last one keeps having no line end if it had none.
export function tailLines(text: string, count: number): string {
  if (text === '') return ''
  const lines = text.split('\n')
  const ended = lines[lines.length - 1] === ''
  if (ended) lines.pop()
  return lines.slice(-count).join('\n') + (ended ? '\n' : '')
}

// mem_cut: more than max bytes are cut to max - 1 and an ellipsis; a character is never cut in half.
export const memCut = (text: string, max: number): string => (byteLength(text) > max ? `${cutBytes(text, max - 1)}…` : text)

// cut -d' ' -f2: the second word, or the whole line when it has no space.
const secondWord = (line: string): string => (line.includes(' ') ? (line.split(' ')[1] ?? '') : line)

// The one line session start prints, or undefined when there is nothing to say. layers is "name (n), name (n)", links the file's text.
export function indexLine(key: string, notes: string, layers: string, links: string): string | undefined {
  const count = countNotes(notes)
  if (count === 0 && links === '' && layers === '') return undefined
  let text = `memory ${key}: ${count} notes`
  if (count > 0) {
    const last = records(notes).at(-1) ?? ''
    text += `, last ${secondWord(last)}; newest: ${memCut(last.replace(/^- [0-9-]* /, ''), 90)}`
  }
  if (layers !== '') text += `; layers: ${layers}`
  if (links !== '') text += `; linked: ${links.replace(/\n/g, ' ').replace(/ $/, '').replace(/ /g, ', ')}`
  return text
}

// The lines of a links file that end in a line break, which is all `while read` ever gave the loop; names that are no key are left
// out (a hand-edited ../x must never reach a path).
export const linkNames = (text: string): string[] =>
  text.split('\n').slice(0, -1).filter(name => /^[A-Za-z0-9._-]+$/.test(name) && name !== '.' && name !== '..')

// The links file after `link` (name added once) or `unlink`: every line but name (grep -vxF), each with its line end.
export const relink = (text: string, name: string, add: boolean): string =>
  records(text).filter(line => line !== name).map(line => `${line}\n`).join('') + (add ? `${name}\n` : '')

// `memory projects`: "<count>  <name>", most notes first, equal counts by the whole line, reversed (sort -rn).
export function projectRows(rows: { name: string; count: number }[]): string[] {
  const lines = rows.map(row => ({ count: row.count, line: `${row.count}  ${row.name}` }))
  return lines.sort((a, b) => b.count - a.count || byteCompare(b.line, a.line)).map(row => row.line)
}

const VERSIONED = /^PLAN-([0-9]+)\.([0-9]+)\.md$/

// The file a decision is also recorded in: docs/PLAN.md, else the newest PLAN-<n.n>.md by file name (docs/ or the top folder; the
// docs one when the names tie), else none (B10).
export function planFile(hasDocsPlan: boolean, docsNames: string[], topNames: string[]): string {
  if (hasDocsPlan) return 'docs/PLAN.md'
  const found = [...docsNames.map(name => ({ name, path: `docs/${name}` })), ...topNames.map(name => ({ name, path: name }))].flatMap(item => {
    const m = VERSIONED.exec(item.name)
    return m === null ? [] : [{ path: item.path, major: m[1] ?? '', minor: m[2] ?? '' }]
  })
  found.sort((a, b) => compareDigits(a.major, b.major) || compareDigits(a.minor, b.minor) || byteCompare(a.path, b.path))
  return found.at(-1)?.path ?? ''
}

// mem_pick_layer: the layer a --layer spec names (group, group:<name>, pack:<name>), or the reason it names none.
export function pickLayer(layers: MemoryLayer[], spec: string): { layer?: MemoryLayer; error?: string } {
  const colon = spec.indexOf(':')
  const kind = colon < 0 ? spec : spec.slice(0, colon)
  const name = colon < 0 ? '' : spec.slice(colon + 1)
  if (kind !== 'group' && kind !== 'pack') return { error: 'the layer is group, group:<name> or pack:<name>' }
  if (kind === 'group' && name === '') {
    const nearest = layers.filter(layer => layer.kind === 'group').at(-1)
    return nearest === undefined ? { error: 'this folder is under no group folder (a parent with RULES.md or docs/RULES.md)' } : { layer: nearest }
  }
  if (name === '') return { error: 'give the pack name: pack:<name>' }
  const hit = layers.find(layer => layer.kind === kind && asciiLower(layer.name) === asciiLower(name))
  return hit === undefined ? { error: `no ${kind} ${name} for this folder (lean-gate memory layers)` } : { layer: hit }
}
