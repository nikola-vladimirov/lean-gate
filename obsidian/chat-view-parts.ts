// What the chat pane works out without Obsidian: sizes, words, the cost line, the cache rule, and agent Markdown as a tree of words.
// Pure, so the tests run it; chat-view.ts draws with it.
import type { Attachment, ChatEvent, Pool } from './chat-types'
import { clip } from './lean'
import { money } from './ledger'

type Ev<K extends ChatEvent['kind']> = Extract<ChatEvent, { kind: K }>

export const plain = (error: unknown): string => (error instanceof Error ? error.message : 'Something went wrong.')
export const num = (n: number): string => n.toLocaleString('en-US')
export const given = (s: string | undefined): string | undefined => (s === undefined || s === '' ? undefined : s)
export const dataUrl = (a: Attachment): string => `data:${a.mediaType};base64,${a.base64}`

export function fitSize(width: number, height: number, max: number): { w: number; h: number } {
  const k = Math.min(1, max / Math.max(width, height, 1))
  return { w: Math.max(1, Math.round(width * k)), h: Math.max(1, Math.round(height * k)) }
}

// "resets in 3 h 5 min", from a unix time in seconds. 0 means the agent did not say when: no text, so no countdown.
export function until(resetsAt: number, now: number): string {
  if (!Number.isFinite(resetsAt) || resetsAt <= 0) return ''
  const min = Math.floor((resetsAt * 1000 - now) / 60_000)
  if (min <= 0) return 'resetting now'
  if (min < 60) return `resets in ${min} min`
  const h = Math.floor(min / 60)
  return h < 24 ? `resets in ${h} h ${min % 60} min` : `resets in ${Math.floor(h / 24)} d ${h % 24} h`
}

// The cost line of one turn: account turns are labelled as plan use with the API price, API turns as credits; tokens only when
// there is no price; the cache saving whenever it is known.
export function costLine(pool: Pool, c: Ev<'cost'>): string {
  const parts: string[] = []
  if (c.turnUsd !== undefined) parts.push(pool === 'api' ? `${money(c.turnUsd)} from credits` : `on plan (API price ${money(c.turnUsd)})`)
  else if (c.tokens !== undefined) parts.push(`${num(c.tokens.input)} tokens in, ${num(c.tokens.output)} out`)
  if (c.tokens !== undefined && c.tokens.cacheRead > 0) parts.push(`cache saved ${num(c.tokens.cacheRead)} tokens`)
  return parts.join(', ')
}

// What the end of a turn says when it did not end the usual way.
export function stopWords(stop: string): string {
  switch (stop) {
    case 'end_turn':
      return ''
    case 'cancelled':
      return 'Stopped.'
    case 'max_tokens':
      return 'Stopped: the answer reached its length limit.'
    case 'max_turn_requests':
      return 'Stopped: the agent reached its limit of steps for one turn.'
    case 'refusal':
      return 'The agent declined to continue.'
    default:
      return `The turn ended: ${stop}.`
  }
}

// A tool or subagent state as a word, and the class that colours it (the word is always there too).
export function statusOf(status: string): { word: string; cls: string } {
  switch (status) {
    case 'pending':
    case 'waiting':
      return { word: 'waiting', cls: 'is-wait' }
    case 'in_progress':
    case 'running':
      return { word: 'running', cls: 'is-run' }
    case 'completed':
    case 'done':
      return { word: 'done', cls: 'is-done' }
    case 'failed':
    case 'error':
      return { word: 'failed', cls: 'is-bad' }
    default:
      return { word: status === '' ? 'unknown' : clip(status.replace(/_/g, ' '), 24), cls: 'is-wait' }
  }
}

// The cache rule: an answer is kept only for a turn that ended normally, said something, and left the note as it was when the question
// was asked (the same saved time, and no tool call that may have changed a file).
export function cacheable(o: { stop: string; answer: string; askedMtime: number; nowMtime: number | undefined; changed: boolean }): boolean {
  return o.stop === 'end_turn' && o.answer.trim() !== '' && !o.changed && o.nowMtime === o.askedMtime
}

// Tool kinds of ACP that only look: anything else (edit, delete, move, execute, other, or none given) may have changed a file.
const LOOKS = new Set(['read', 'search', 'think', 'fetch'])
export const mayChange = (toolKind: string | undefined): boolean => toolKind === undefined || !LOOKS.has(toolKind)

// A link the pane may open: http or https only, with a host. The host is what the confirm window names.
export function safeUrl(url: string): { href: string; host: string } | undefined {
  try {
    const u = new URL(url.trim())
    return (u.protocol === 'http:' || u.protocol === 'https:') && u.hostname !== '' ? { href: u.href, host: u.hostname } : undefined
  } catch {
    return undefined
  }
}

// ---- Agent text as Markdown, drawn by the pane itself
// Agent text is data from outside: a picture, a frame or HTML in it would be fetched or run the moment it is drawn, and a code block
// handed to Obsidian's renderer would run through other plugins' processors (dataviewjs runs JavaScript). So the pane never uses that
// renderer: this parser turns the text into a small tree of words, and chat-view.ts draws the tree with text nodes only. Pictures and
// HTML stay text, a link is its words plus its address, and code is text with its language as a label.

export type Inline =
  | { t: 'text'; s: string }
  | { t: 'code'; s: string }
  | { t: 'br' }
  | { t: 'strong' | 'em'; c: Inline[] }
  | { t: 'link'; text: string; url: string }

export type MdBlock =
  | { t: 'p'; c: Inline[] }
  | { t: 'h'; level: number; c: Inline[] }
  | { t: 'code'; lang: string; s: string }
  | { t: 'list'; ordered: boolean; items: Inline[][] }
  | { t: 'quote'; c: MdBlock[] }
  | { t: 'table'; rows: string[][] }
  | { t: 'hr' }

const MAX_DEPTH = 8
// How far a closing bracket (the words of a link) and a closing parenthesis (its address) are looked for.
const SCAN_TEXT = 500
const SCAN_URL = 2000

const FENCE = /^ {0,3}(`{3,}|~{3,})(.*)$/
const ITEM = /^ {0,3}([-*+]|\d{1,9}[.)])[ \t]+(.*)$/
const QUOTE = /^ {0,3}> ?(.*)$/
const INDENTED = /^(?: {4}|\t)/

function headingOf(line: string): { level: number; text: string } | undefined {
  const m = /^ {0,3}(#{1,6})(?=[ \t]|$)/.exec(line)
  if (m === null) return undefined
  const text = line.slice(m[0].length).trim()
  return { level: (m[1] ?? '#').length, text: /^#+$/.test(text) ? '' : text.replace(/[ \t]+#+$/, '') }
}

// Three or more of one of - * _ alone on a line, spaces allowed between.
const isRule = (line: string): boolean => {
  const t = line.replace(/[ \t]/g, '')
  return /^ {0,3}\S/.test(line) && t.length >= 3 && /^(?:-+|\*+|_+)$/.test(t)
}

// A fence opens only as CommonMark says: a backtick fence's info string has no backtick.
function fenceOpen(line: string): { mark: string; lang: string } | undefined {
  const m = FENCE.exec(line)
  if (m === null) return undefined
  const mark = m[1] ?? ''
  const info = (m[2] ?? '').trim()
  if (mark.startsWith('`') && info.includes('`')) return undefined
  return { mark, lang: info.split(/\s+/)[0] ?? '' }
}

const fenceCloses = (line: string, mark: string): boolean => {
  const m = /^ {0,3}(`{3,}|~{3,})[ \t]*$/.exec(line)
  return m !== null && (m[1] ?? '').charAt(0) === mark.charAt(0) && (m[1] ?? '').length >= mark.length
}

const startsBlock = (line: string): boolean =>
  fenceOpen(line) !== undefined || headingOf(line) !== undefined || isRule(line) || ITEM.test(line) || QUOTE.test(line)

const cells = (row: string): string[] =>
  row
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map(c => c.trim())

// The line under a table's head: cells of dashes, with a colon at either end for alignment.
const isTableRule = (line: string): boolean => /^[ \t|:-]+$/.test(line) && line.includes('-') && cells(line).every(c => /^:?-+:?$/.test(c))

export function parseMd(md: string, depth = 0): MdBlock[] {
  const lines = md.replace(/\r\n?/g, '\n').split('\n')
  const out: MdBlock[] = []
  let i = 0
  while (i < lines.length) {
    const line = lines.at(i) ?? ''
    if (line.trim() === '') {
      i++
      continue
    }
    const fence = fenceOpen(line)
    if (fence !== undefined) {
      const body: string[] = []
      i++
      while (i < lines.length && !fenceCloses(lines.at(i) ?? '', fence.mark)) body.push(lines.at(i++) ?? '')
      i++
      out.push({ t: 'code', lang: fence.lang, s: body.join('\n') })
      continue
    }
    if (INDENTED.test(line)) {
      const body: string[] = []
      while (i < lines.length && (INDENTED.test(lines.at(i) ?? '') || (lines.at(i) ?? '').trim() === '')) body.push((lines.at(i++) ?? '').replace(INDENTED, ''))
      while (body.length > 0 && (body.at(-1) ?? '').trim() === '') body.pop()
      out.push({ t: 'code', lang: '', s: body.join('\n') })
      continue
    }
    const heading = headingOf(line)
    if (heading !== undefined) {
      out.push({ t: 'h', level: heading.level, c: parseInline(heading.text, depth) })
      i++
      continue
    }
    if (isRule(line)) {
      out.push({ t: 'hr' })
      i++
      continue
    }
    if (QUOTE.test(line)) {
      const body: string[] = []
      while (i < lines.length && QUOTE.test(lines.at(i) ?? '')) body.push(QUOTE.exec(lines.at(i++) ?? '')?.[1] ?? '')
      out.push(depth >= MAX_DEPTH ? { t: 'p', c: [{ t: 'text', s: body.join('\n') }] } : { t: 'quote', c: parseMd(body.join('\n'), depth + 1) })
      continue
    }
    const item = ITEM.exec(line)
    if (item !== null) {
      const ordered = /\d/.test(item[1] ?? '')
      const items: string[][] = []
      while (i < lines.length) {
        const l = lines.at(i) ?? ''
        const m = ITEM.exec(l)
        const last = items.at(-1)
        if (m !== null && /\d/.test(m[1] ?? '') === ordered) items.push([m[2] ?? ''])
        else if (m === null && l.trim() !== '' && last !== undefined && (/^\s/.test(l) || !startsBlock(l))) last.push(l.trim())
        else break
        i++
      }
      out.push({ t: 'list', ordered, items: items.map(parts => parseInline(parts.join('\n'), depth)) })
      continue
    }
    if (line.includes('|') && isTableRule(lines.at(i + 1) ?? '')) {
      const rows: string[][] = [cells(line)]
      i += 2
      while (i < lines.length && (lines.at(i) ?? '').includes('|') && (lines.at(i) ?? '').trim() !== '') rows.push(cells(lines.at(i++) ?? ''))
      out.push({ t: 'table', rows })
      continue
    }
    const para: string[] = [line.trim()]
    i++
    while (i < lines.length && (lines.at(i) ?? '').trim() !== '' && !startsBlock(lines.at(i) ?? '')) para.push((lines.at(i++) ?? '').trim())
    out.push({ t: 'p', c: parseInline(para.join('\n'), depth) })
  }
  return out
}

// The index of the bracket that closes the one at `open`, counting nested pairs, or -1.
function closing(s: string, open: number, a: string, b: string, scan: number): number {
  let level = 0
  for (let k = open; k < s.length && k < open + scan; k++) {
    const ch = s.charAt(k)
    if (ch === '\\') k++
    else if (ch === a) level++
    else if (ch === b && --level === 0) return k
  }
  return -1
}

// [text](address) or ![words](address) at `at`, with an optional "title" after the address.
function linkAt(s: string, at: number): { text: string; url: string; end: number } | undefined {
  const close = closing(s, at, '[', ']', SCAN_TEXT)
  if (close < 0 || s.charAt(close + 1) !== '(') return undefined
  const end = closing(s, close + 1, '(', ')', SCAN_URL)
  if (end < 0) return undefined
  const inner = s.slice(close + 2, end).trim()
  const url = (/^<([^>]*)>/.exec(inner)?.[1] ?? inner.split(/\s+/)[0] ?? '').trim()
  return { text: s.slice(at + 1, close), url, end: end + 1 }
}

const PUNCT = /[!-/:-@[-`{-~]/

export function parseInline(s: string, depth = 0): Inline[] {
  const out: Inline[] = []
  let buf = ''
  const flush = (): void => {
    if (buf !== '') out.push({ t: 'text', s: buf })
    buf = ''
  }
  // A closing mark not found once is not found further on either: each is looked for at most once per miss.
  const missing = new Set<string>()
  const find = (mark: string, from: number): number => {
    if (missing.has(mark)) return -1
    const at = s.indexOf(mark, from)
    if (at < 0) missing.add(mark)
    return at
  }
  let i = 0
  while (i < s.length) {
    const ch = s.charAt(i)
    if (ch === '\\' && PUNCT.test(s.charAt(i + 1))) {
      buf += s.charAt(i + 1)
      i += 2
      continue
    }
    if (ch === '\n') {
      flush()
      out.push({ t: 'br' })
      i++
      continue
    }
    if (ch === '`') {
      let n = 1
      while (s.charAt(i + n) === '`') n++
      const run = '`'.repeat(n)
      // A code span closes only on a run of exactly the same length.
      let at = find(run, i + n)
      while (at >= 0 && (s.charAt(at + n) === '`' || s.charAt(at - 1) === '`')) at = s.indexOf(run, at + n)
      if (at < 0) {
        missing.add(run)
        buf += run
        i += n
        continue
      }
      flush()
      out.push({ t: 'code', s: s.slice(i + n, at).replace(/\n/g, ' ') })
      i = at + n
      continue
    }
    if (ch === '<') {
      const auto = /^<(https?:\/\/[^\s<>]+)>/.exec(s.slice(i, i + SCAN_URL))
      if (auto !== null) {
        flush()
        out.push({ t: 'link', text: auto[1] ?? '', url: auto[1] ?? '' })
        i += auto[0].length
        continue
      }
    }
    if ((ch === '[' || (ch === '!' && s.charAt(i + 1) === '[')) && find('](', i) >= 0) {
      const image = ch === '!'
      const link = linkAt(s, image ? i + 1 : i)
      if (link !== undefined) {
        flush()
        out.push({ t: 'link', text: image ? `image: ${link.text}` : link.text, url: link.url })
        i = link.end
        continue
      }
    }
    if ((ch === '*' || ch === '_') && depth < MAX_DEPTH) {
      const strong = s.charAt(i + 1) === ch
      const mark = strong ? ch + ch : ch
      // An underscore inside a word (snake_case) is not emphasis.
      const wordy = ch === '_' && /\w/.test(s.charAt(i - 1))
      let at = wordy || /\s/.test(s.charAt(i + mark.length)) ? -1 : find(mark, i + mark.length)
      // A strong mark closes on the last two of a longer run (**a *b***), so the single one inside closes first.
      if (strong && at >= 0 && s.charAt(at + 2) === ch) at++
      if (at > i + mark.length) {
        flush()
        out.push({ t: strong ? 'strong' : 'em', c: parseInline(s.slice(i + mark.length, at), depth + 1) })
        i = at + mark.length
        continue
      }
    }
    buf += ch
    i++
  }
  flush()
  return out
}
