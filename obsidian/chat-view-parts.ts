// What the chat pane works out without Obsidian: sizes, words, the cost line, the cache rule, and agent Markdown as a tree of words.
// Pure, so the tests run it; chat-view.ts draws with it.
import type { Attachment, ChatAgent, ChatEvent, ConfigOption, Limit, Limits, Pool, WorkStyle } from './chat-types'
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

// How old limits may be, in milliseconds, before the bars say when they were read.
export const LIMITS_STALE_MS = 10 * 60_000

const two = (n: number): string => String(n).padStart(2, '0')

// "as of 14:05" for limits read more than ten minutes ago (with the day, "as of 18-12 14:05", when it was not today); '' while they are
// fresh, or when the time is not a time.
export function asOf(at: number, now: number): string {
  if (!Number.isFinite(at) || at <= 0 || now - at <= LIMITS_STALE_MS) return ''
  const read = new Date(at)
  const today = new Date(now)
  const sameDay = read.getFullYear() === today.getFullYear() && read.getMonth() === today.getMonth() && read.getDate() === today.getDate()
  return `as of ${sameDay ? '' : `${two(read.getDate())}-${two(read.getMonth() + 1)} `}${two(read.getHours())}:${two(read.getMinutes())}`
}

// The plan's limits as one thin line, "5 h 16 %, 7 d 26 %"; '' when there is no bar.
const bars = (l: Limits): [string, Limit][] => ([['5 h', l.fiveHour], ['7 d', l.sevenDay]] as const).flatMap(([name, x]) => (x === undefined || !Number.isFinite(x.used) ? [] : [[name, x]]))
const percent = (used: number): number => Math.round(Math.min(1, Math.max(0, used)) * 100)

export function limitLine(l: Limits): string {
  return bars(l).map(([name, x]) => `${name} ${percent(x.used)} %`).join(', ')
}

// What needs attention: each bar at 80 % or more (the bars' own warning colour), with when it resets; '' while there is room.
export function limitWarning(l: Limits, now: number): string {
  const high = bars(l).filter(([, x]) => x.used >= 0.8)
  if (high.length === 0) return ''
  const words = high.map(([name, x]) => [`${name} ${percent(x.used)} %`, until(x.resetsAt, now)].filter(Boolean).join(', '))
  return `Limit nearly used up: ${words.join('; ')}.`
}

// The cost line of one turn: account turns are labelled as plan use with the API price, API turns as credits; tokens only when
// there is no price; the cache saving whenever it is known. maybeHigh: the first price after a resume of an agent whose running total
// was not measured (only Claude Code's is known to start again with each program), which may hold the cost of earlier programs too.
// The pool that pays when `want` is asked for: that one when the agent offers it, else the one it does offer.
export function poolFor(agent: ChatAgent | undefined, want: Pool): Pool {
  return agent === undefined || agent.pools.includes(want) ? want : (agent.pools[0] ?? 'account')
}

export function costLine(pool: Pool, c: Ev<'cost'>, maybeHigh = false): string {
  const parts: string[] = []
  if (c.turnUsd !== undefined) parts.push(pool === 'api' ? `${money(c.turnUsd)} from credits` : `on plan (API price ${money(c.turnUsd)})`)
  else if (c.tokens !== undefined) parts.push(`${num(c.tokens.input)} tokens in, ${num(c.tokens.output)} out`)
  if (c.turnUsd !== undefined && maybeHigh) parts.push('may over-count after a resume')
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
    case 'unknown':
      return 'The agent did not say how the turn ended.'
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

// The answer cache entry of a message, decided when it is sent: only for the first question the session hears (no earlier turn, no
// summary along, not a reopened session), and under the agent that answers it, which after a fallback is not the one first asked.
export function sentEntry<T extends object>(o: { cache: T | undefined; earlierTurns: number; summary: boolean; resumed: boolean; agentId: string }): (T & { agent: string }) | undefined {
  return o.cache !== undefined && o.earlierTurns === 0 && !o.summary && !o.resumed ? { ...o.cache, agent: o.agentId } : undefined
}

// What goes in front of the next message after an answer came from the cache: the agent never saw that question or that answer.
export const cachedHandoff = (question: string, answer: string, max = 6000): string =>
  clip(`Earlier in this conversation, answered from a saved answer (you have not seen it):\nUser: ${question.trim()}\nAgent: ${answer.trim()}`, max)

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
  | { t: 'code'; lang: string; s: string; open?: true; num?: string } // open: its closing fence has not come (yet); num: "2." of the list item it stands for
  | { t: 'list'; ordered: boolean; items: Inline[][]; start?: number } // start: the first number of an ordered list, when it is not 1
  | { t: 'quote'; c: MdBlock[] }
  | { t: 'table'; rows: string[][] }
  | { t: 'hr' }

const MAX_DEPTH = 8
// How far a closing bracket or parenthesis may be from the one it closes, and the longest backtick run that can open a code span.
const SCAN = 2000
const MAX_TICKS = 16
// <https://...> at one place (sticky): the address stops at the next < or space, so the text is read once in all.
const AUTOLINK = /<(https?:\/\/[^\s<>]{1,2000})>/y

const FENCE = /^( *)(`{3,}|~{3,})(.*)$/
const ITEM = /^ {0,3}([-*+]|\d{1,9}[.)])[ \t]+(.*)$/
// A list item's line at any depth: what matches is as wide as the item's text is indented.
const MARKER = /^ *(?:[-*+]|\d{1,9}[.)])[ \t]{1,4}/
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

// A fence opens only as CommonMark says: indented by at most three spaces more than the text of the list item it is in (base), and a
// backtick fence's info string has no backtick.
function fenceOpen(line: string, base = 0): { mark: string; lang: string } | undefined {
  const m = FENCE.exec(line)
  if (m === null || (m[1] ?? '').length > base + 3) return undefined
  const mark = m[2] ?? ''
  const info = (m[3] ?? '').trim()
  if (mark.startsWith('`') && info.includes('`')) return undefined
  return { mark, lang: info.split(/\s+/)[0] ?? '' }
}

const fenceCloses = (line: string, mark: string, base: number): boolean => {
  const m = /^( *)(`{3,}|~{3,})[ \t]*$/.exec(line)
  return m !== null && (m[1] ?? '').length <= base + 3 && (m[2] ?? '').charAt(0) === mark.charAt(0) && (m[2] ?? '').length >= mark.length
}

const startsBlock = (line: string): boolean =>
  fenceOpen(line) !== undefined || headingOf(line) !== undefined || isRule(line) || ITEM.test(line) || QUOTE.test(line)

// Says line by line which lines open, fill and close a fence; parseMd and finishedUpTo both go by it. It keeps where the text of each
// list item above begins, as a fence in a nested list is indented by more than three spaces. strip: how far the block under an
// opening line is indented, which is not part of its text.
function fenceReader(): (line: string) => { lang: string; strip: number; num?: string } | 'body' | 'close' | undefined {
  const columns: number[] = [] // deepest last
  let fence: { mark: string; base: number } | undefined
  let blank = false
  return line => {
    if (fence !== undefined) {
      if (!fenceCloses(line, fence.mark, fence.base)) return 'body'
      fence = undefined
      return 'close'
    }
    const after = blank
    const text = line.trimStart()
    blank = text === ''
    if (blank) return undefined
    const indent = line.length - text.length
    // The first character is looked at before any pattern: this runs on every line each time more of an answer arrives.
    const marker = /^[-*+\d]/.test(text) && !isRule(line) ? MARKER.exec(line) : null
    // A line that starts a block, or comes after a blank one, ends the items it is not indented under; another is their lazy next line.
    if ((columns.at(-1) ?? 0) > indent && (after || marker !== null || startsBlock(line))) while ((columns.at(-1) ?? 0) > indent) columns.pop()
    const base = columns.at(-1) ?? 0
    // Deeper than base + 3 it is no item, but the text of one or an indented block.
    const column = marker !== null && indent <= base + 3 ? marker[0].length : undefined
    if (column !== undefined) columns.push(column)
    // A fence begins its line, or is the first thing of a list item ("- ```sh"): the block under it is then indented as the item is.
    const rest = column === undefined ? text : line.slice(column)
    if (!rest.startsWith('`') && !rest.startsWith('~')) return undefined
    const open = column === undefined ? fenceOpen(line, base) : fenceOpen(rest)
    if (open === undefined) return undefined
    fence = { mark: open.mark, base: column ?? base }
    const num = column === undefined ? '' : line.slice(0, column).trim()
    return { lang: open.lang, strip: column ?? indent, ...(/^\d/.test(num) ? { num } : {}) }
  }
}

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
  const marks = lines.map(fenceReader())
  const opens = (n: number): boolean => typeof marks.at(n) === 'object'
  const out: MdBlock[] = []
  let i = 0
  while (i < lines.length) {
    const line = lines.at(i) ?? ''
    if (line.trim() === '') {
      i++
      continue
    }
    const fence = marks.at(i)
    if (typeof fence === 'object') {
      const body: string[] = []
      // As CommonMark says, what the fence itself is indented by (a block in a list) is not part of its text.
      while (marks.at(++i) === 'body') {
        const l = lines.at(i) ?? ''
        let cut = 0
        while (cut < fence.strip && l.charAt(cut) === ' ') cut++
        body.push(l.slice(cut))
      }
      const closed = marks.at(i) === 'close'
      // Without a closing fence the text's last line end is not one more line of the code.
      if (!closed && body.at(-1) === '') body.pop()
      i++
      out.push({ t: 'code', lang: fence.lang, s: body.join('\n'), ...(closed ? {} : { open: true as const }), ...(fence.num === undefined ? {} : { num: fence.num }) })
      continue
    }
    if (INDENTED.test(line)) {
      const body: string[] = []
      while (i < lines.length && !opens(i) && (INDENTED.test(lines.at(i) ?? '') || (lines.at(i) ?? '').trim() === '')) body.push((lines.at(i++) ?? '').replace(INDENTED, ''))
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
        // A fence line always ends the list, as it ends a paragraph: finishedUpTo relies on every fence line opening a fence.
        if (opens(i)) break
        if (m !== null && /\d/.test(m[1] ?? '') === ordered) items.push([m[2] ?? ''])
        else if (m === null && l.trim() !== '' && last !== undefined && (/^\s/.test(l) || !startsBlock(l))) last.push(l.trim())
        else break
        i++
      }
      // Steps with a block between them are lists of their own: each goes on from the number the agent wrote.
      const start = ordered ? parseInt(item[1] ?? '', 10) : 1
      out.push({ t: 'list', ordered, items: items.map(parts => parseInline(parts.join('\n'), depth)), ...(start === 1 ? {} : { start }) })
      continue
    }
    if (line.includes('|') && isTableRule(lines.at(i + 1) ?? '')) {
      const rows: string[][] = [cells(line)]
      i += 2
      while (i < lines.length && (lines.at(i) ?? '').includes('|') && (lines.at(i) ?? '').trim() !== '' && !opens(i)) rows.push(cells(lines.at(i++) ?? ''))
      out.push({ t: 'table', rows })
      continue
    }
    const para: string[] = [line.trim()]
    i++
    while (i < lines.length && (lines.at(i) ?? '').trim() !== '' && !opens(i) && !startsBlock(lines.at(i) ?? '')) para.push((lines.at(i++) ?? '').trim())
    out.push({ t: 'p', c: parseInline(para.join('\n'), depth) })
  }
  return out
}

// Where the text can be cut while it streams in: the start of the last line that begins a new top-level block (a line with no indent
// after a blank line, outside a fence), from a cut made before. parseMd of the text before the cut and of the text after it give the
// blocks of the whole, so the pane parses only the part after the cut again. The last line may still be growing, so it is never judged.
export function finishedUpTo(md: string, from: number): number {
  const read = fenceReader()
  let blank = false
  let cut = from
  let at = from
  let cr = -2
  let lf = -2
  while (at < md.length) {
    // A line ends at \n, \r\n or a lone \r, as parseMd reads it; a \r at the very end may still become \r\n, so it is not an end yet.
    // the next \n and the next \r are kept while they are still ahead, so a text without one is not read again for every line
    if (lf !== -1 && lf < at) lf = md.indexOf('\n', at)
    if (cr !== -1 && cr < at) cr = md.indexOf('\r', at)
    const nl = cr >= 0 && (lf < 0 || cr < lf) && cr + 1 < md.length ? cr : lf
    if (nl < 0) break
    const line = md.slice(at, nl)
    const mark = read(line)
    if (mark !== 'body' && mark !== 'close' && blank && /^\S/.test(line)) cut = at
    blank = mark === undefined && line.trim() === ''
    at = md.charAt(nl) === '\r' && md.charAt(nl + 1) === '\n' ? nl + 2 : nl + 1
  }
  return cut
}

// Every bracket of one kind with the one that closes it, counting nested pairs, in one pass (a backslash escapes the next character).
function pairsOf(s: string, a: string, b: string): Map<number, number> {
  const pairs = new Map<number, number>()
  const open: number[] = []
  for (let k = 0; k < s.length; k++) {
    const ch = s.charAt(k)
    if (ch === '\\') k++
    else if (ch === a) open.push(k)
    else if (ch === b) {
      const from = open.pop()
      if (from !== undefined && k - from <= SCAN) pairs.set(from, k)
    }
  }
  return pairs
}

// [text](address) or ![words](address) at `at`, with an optional "title" after the address.
function linkAt(s: string, at: number, brackets: Map<number, number>, parens: Map<number, number>): { text: string; url: string; end: number } | undefined {
  const close = brackets.get(at) ?? -1
  if (close < 0 || s.charAt(close + 1) !== '(') return undefined
  const end = parens.get(close + 1) ?? -1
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
  // The next place of each mark is kept: while it is still ahead it is the answer, and a mark not found is not found further on either,
  // so the text is read about once per mark, not once per place it is looked for from.
  const next = new Map<string, number>()
  const find = (mark: string, from: number): number => {
    const known = next.get(mark)
    if (known !== undefined && (known < 0 || known >= from)) return known
    const at = s.indexOf(mark, from)
    next.set(mark, at)
    return at
  }
  // The brackets and parentheses of links, matched once, when the first link is looked at.
  let links: { brackets: Map<number, number>; parens: Map<number, number> } | undefined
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
      // A code span closes only on a run of exactly the same length. A run longer than MAX_TICKS is text.
      let at = n > MAX_TICKS ? -1 : find(run, i + n)
      while (at >= 0 && (s.charAt(at + n) === '`' || s.charAt(at - 1) === '`')) at = find(run, at + n)
      if (at < 0) {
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
      AUTOLINK.lastIndex = i
      const auto = AUTOLINK.exec(s)
      if (auto !== null) {
        flush()
        out.push({ t: 'link', text: auto[1] ?? '', url: auto[1] ?? '' })
        i += auto[0].length
        continue
      }
    }
    if ((ch === '[' || (ch === '!' && s.charAt(i + 1) === '[')) && find('](', i) >= 0) {
      const image = ch === '!'
      links ??= { brackets: pairsOf(s, '[', ']'), parens: pairsOf(s, '(', ')') }
      const link = linkAt(s, image ? i + 1 : i, links.brackets, links.parens)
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

// ---- lean-gate's own commands (E15): ponytail and grill, for every chat agent. Their texts are lean-gate's skills, bundled.

export type Level = WorkStyle['ponytail']
export const LEVELS: readonly Level[] = ['off', 'lite', 'full', 'ultra']
export const isLevel = (s: string): s is Level => (LEVELS as readonly string[]).includes(s)
export type SkillName = 'ponytail' | 'ponytail-review' | 'ponytail-audit' | 'grill'

export interface Skill { name: string; description: string; hint: string; body: string }

// A skill file: its frontmatter (name, the first sentence of description, argument-hint) and the text after it.
export function skillOf(file: string): Skill {
  const text = file.replace(/\r\n/g, '\n')
  const end = text.startsWith('---\n') ? text.indexOf('\n---', 3) : -1
  const head = end < 0 ? [] : text.slice(4, end).split('\n')
  const field = (key: string): string => {
    const line = head.find(l => l.startsWith(`${key}:`))
    return line === undefined ? '' : line.slice(key.length + 1).trim().replace(/^"(.*)"$/, '$1')
  }
  const description = field('description')
  const stop = description.search(/[.!?](\s|$)/)
  return {
    name: field('name'),
    description: stop < 0 ? description : description.slice(0, stop + 1),
    hint: field('argument-hint'),
    body: (end < 0 ? text : text.slice(text.indexOf('\n', end + 1) + 1)).trim(),
  }
}

// The text for an agent that may lack lean-gate's commands and, without question cards, the question tool: said in plain words.
export function plainWords(body: string, cards: boolean): string {
  const said = body.replace(/`lean-gate ([a-z-]+)[^`]*`/g, "lean-gate's $1 command")
  return cards ? said : said.replace(/ \([^()]*AskUserQuestion[^()]*\)/g, '').replace(/`?AskUserQuestion`?/g, 'your question tool')
}

// The agent's own command for one of ours: lean-gate's (Claude with the plugin), one of that very name, or the ponytail plugin's.
export const agentsOwn = (commands: readonly { name: string }[], name: string): string | undefined =>
  [`lean-gate:${name}`, name, `ponytail:${name}`].find(w => commands.some(c => c.name === w))

// The command that sets the ponytail level: the separate plugin's while it is on (its hook is the one listening then, lean-gate's stays
// quiet, and it knows only its own names), else lean-gate's, else one of that very name.
export const levelCommand = (commands: readonly { name: string }[]): string | undefined =>
  ['ponytail:ponytail', 'lean-gate:ponytail', 'ponytail'].find(w => commands.some(c => c.name === w))

// Whether the agent puts the ponytail level in place by itself as it starts (lean-gate's hook, or the separate plugin's).
export const ownsPonytail = (commands: readonly { name: string }[]): boolean => commands.some(c => c.name === 'lean-gate:ponytail' || c.name === 'ponytail:ponytail')

// A message that is one of our commands: which one, and what follows it.
export function typedCommand(text: string): { name: SkillName; args: string } | undefined {
  const said = text.trim()
  const m = /^\/(ponytail-review|ponytail-audit|ponytail|grill)(?=\s|$)/.exec(said)
  return m === null ? undefined : { name: m[1] as SkillName, args: said.slice(m[0].length).trim() }
}

// What goes with a message to an agent without a ponytail of its own, so it works at this chat's level: the skill's text once a
// session (it says what every level means), then one line at each change. heard: the level the agent has ('off' in a new session).
export function levelWords(level: Level, heard: Level, hasText: boolean, skill: Skill, cards: boolean): { words: string; label: string } | undefined {
  if (level === heard) return undefined
  if (level === 'off') return { words: 'Stop ponytail now: answer in your usual way.', label: 'ponytail off' }
  const words = hasText ? `The ponytail level is now ${level}.` : `${plainWords(skill.body, cards)}\n\nThe level for this chat: ${level}.`
  return { words, label: `ponytail ${level}` }
}

// When to grill, for an agent without lean-gate's grilling (grill.when fuzzy or plans), in a few words of ours. /grill sends it all.
export function grillWhen({ when, docs }: WorkStyle['grill']): { words: string; label: string } | undefined {
  if (when !== 'fuzzy' && when !== 'plans') return undefined
  const ask = 'first ask me rounds of short questions, each with a recommended answer, until it is settled'
  const words = when === 'fuzzy' ? `When a request is loose, ${ask}; when it is clear, just start.` : `Before every plan, ${ask}.`
  return { words: docs ? `${words} Settled answers go into the plan.` : words, label: when === 'fuzzy' ? 'grilling for loose requests' : 'grilling before plans' }
}

// What lean-gate adds in one line under the message.
export const sentLine = (labels: readonly string[]): string => `${labels.join(' and ')}, sent with this message`

// One of our commands as a request and the skill's text, for an agent without that command.
export function commandWords(name: Exclude<SkillName, 'ponytail'>, args: string, skill: Skill, cards: boolean, keepInChat = false): { message: string; words: string; line: string } {
  const message = {
    grill: args === '' ? 'Grill me. If you do not know about what yet, ask me that first.' : `Grill me on this: ${args}`,
    'ponytail-review': args === '' ? 'Review the current change.' : `Review this: ${args}`,
    'ponytail-audit': args === '' ? 'Audit this repository.' : `Audit this folder: ${args}`,
  }[name]
  const words = `${plainWords(skill.body, cards)}${keepInChat ? '\n\nThe setting grill.docs is off: keep the answers in this chat and sum them up at the end.' : ''}`
  return { message, words, line: `${name}, sent with this message` }
}

// The message as the agent gets it: the owner's words first (they name the session), then what lean-gate adds, marked as such.
export const WORDS_MARK = '\n\n---\n\nFrom lean-gate, for this chat:\n\n'
export const withWords = (message: string, words: readonly string[]): string => [message, ...words].join(WORDS_MARK)

// The model the owner picked before, when this agent's list no longer has it (a newer agent offers other names).
export function goneModel(options: readonly ConfigOption[], wanted: Record<string, string>): string | undefined {
  const model = options.find(o => (o.category ?? o.id) === 'model')
  const pick = wanted.model
  return model === undefined || pick === undefined || model.values.some(v => v.id === pick) ? undefined : pick
}

// A replayed message without what lean-gate added to it when it was sent.
export function ownWords(text: string): { own: string; added: boolean } {
  const at = text.indexOf(WORDS_MARK)
  return at < 0 ? { own: text, added: false } : { own: text.slice(0, at), added: true }
}

// A message with what lean-gate adds to it: the text that goes as the message, the skills' words after it, the lines that say so, and
// what holds once it has reached the agent. command: the text is a command of the agent, so nothing may go in front of it.
export interface Part {
  text: string
  words: string[]
  lines: string[]
  command: boolean
  done(): void
}

// What a message becomes: what goes to the agent, or what to say when it was only for the chat (clear: the box is emptied).
export type Composed = Part | { say: string; clear: boolean }

type Named = readonly { name: string }[]

// lean-gate's own for one chat: its ponytail level, what its session has heard of it, and whether the session still has to hear when to
// grill. Pure, so the tests run it against an agent; the chat keeps one and shows what it says.
export class LeanChat {
  level: Level
  style: WorkStyle // the owner's settings as read when the chat started
  private readonly skills: Record<SkillName, Skill>
  private heard: Level | undefined // the level the session has; undefined: a new one, not decided yet
  private hasText = false // the session has had the ponytail skill's text
  private opening = false // a new session hears when to grill with its first message

  constructor(style: WorkStyle, skills: Record<SkillName, Skill>) {
    this.style = style
    this.skills = skills
    this.level = style.ponytail
  }

  // Another session is in place. A new chat starts at the owner's level and one that goes on in a new session (keep) keeps its own; a
  // saved session reopened has had its level, and when to grill, already.
  session(style: WorkStyle, o: { keep: boolean; resumed: boolean }): void {
    this.style = style
    if (!o.keep) this.level = style.ponytail
    this.heard = o.resumed ? this.level : undefined
    this.hasText = false
    this.opening = !o.resumed
  }

  // A level picked for this chat goes with the next message, and the session hears it once. What to tell the owner, '' for nothing.
  pick(level: Level, commands: Named): string {
    this.level = level
    return level === this.heardLevel(commands) ? '' : `ponytail ${level}: it goes with your next message.`
  }

  // Whether what goes with this message depends on the agent's commands, so that they are worth a moment's wait.
  waits(text: string): boolean {
    if (typedCommand(text) !== undefined || (this.opening && grillWhen(this.style.grill) !== undefined)) return true
    return this.heard === undefined && (this.level !== 'off' || this.style.ponytail !== 'off')
  }

  // What goes with this message. An agent with a command of lean-gate's gets that command; any other gets the text after the message.
  // current: the owner's settings as they are now.
  compose(text: string, commands: Named, cards: boolean, current: WorkStyle): Composed {
    const typed = typedCommand(text)
    const part: Part = { text, words: [], lines: [], command: false, done: () => undefined }
    if (/^(stop ponytail|normal mode)[.!]?$/i.test(text.trim())) {
      const lines = this.heardLevel(commands) === 'off' ? [] : ['ponytail off for this chat']
      this.level = 'off'
      return { ...part, lines, done: () => (this.heard = 'off') }
    }
    if (typed?.name === 'ponytail') return this.ponytail(part, typed.args, commands, cards, current)
    if (typed !== undefined) return this.skill(part, typed.name, typed.args, commands, cards, current)
    // Another command of the agent goes as it is: what is added would become its arguments. It waits for a plain message.
    return text.startsWith('/') ? part : this.add(part, commands, cards, current)
  }

  // The level the session has: a new one with a ponytail of its own starts at the owner's level by itself.
  private heardLevel(commands: Named): Level {
    return this.heard ?? (ownsPonytail(commands) ? this.style.ponytail : 'off')
  }

  // `/ponytail [level] [message]`. With the agent's own command it goes as typed; else a level alone stays here and goes with the next
  // message. A bare one turns it on again when it is off.
  private ponytail(part: Part, args: string, commands: Named, cards: boolean, current: WorkStyle): Composed {
    const [, first = '', rest = ''] = /^(\S*)\s*([\s\S]*)$/.exec(args) ?? []
    const picked = isLevel(first) ? first : undefined
    const level = picked ?? (this.level !== 'off' ? this.level : this.style.ponytail !== 'off' ? this.style.ponytail : 'full')
    const own = levelCommand(commands)
    if (own !== undefined) {
      const done = (): void => {
        this.level = level
        this.heard = level
      }
      return { ...part, text: `/${own}${args === '' ? '' : ` ${args}`}`, command: true, lines: own === 'ponytail' ? [] : [`sent as /${own}`], done }
    }
    this.level = level
    const message = picked === undefined ? args : rest
    if (message !== '') return this.add({ ...part, text: message }, commands, cards, current)
    return { say: level === this.heardLevel(commands) ? `ponytail ${level} in this chat.` : `ponytail ${level}: it goes with your next message.`, clear: true }
  }

  // `/grill` and the reviews: the agent's own command when it has one, else a request with the skill's text.
  private skill(part: Part, name: Exclude<SkillName, 'ponytail'>, args: string, commands: Named, cards: boolean, current: WorkStyle): Composed {
    const own = agentsOwn(commands, name)
    if (own !== undefined) return { ...part, text: `/${own}${args === '' ? '' : ` ${args}`}`, command: true, lines: own === name ? [] : [`sent as /${own}`] }
    if (name === 'grill' && current.grill.when === 'off') return { say: 'Grilling is off (grill.when). Turn it on in the lean-gate settings, under How Claude works.', clear: false }
    const c = commandWords(name, args, this.skills[name], cards, name === 'grill' && !current.grill.docs)
    return this.add({ ...part, text: c.message, words: [c.words], lines: [c.line] }, commands, cards, current)
  }

  // What the session has not heard yet goes with this message: the chat's level, and in a new one without lean-gate's grilling, when to
  // grill. Both are said in one line.
  private add(part: Part, commands: Named, cards: boolean, current: WorkStyle): Part {
    const level = this.level
    const heard = this.heardLevel(commands)
    const own = levelCommand(commands)
    let { text, command } = part
    const words = [...part.words]
    const labels: string[] = []
    let told = level === heard
    let textSent = false
    if (!told && own !== undefined) {
      // An agent with a ponytail of its own takes a change only through its command (its hook records it, and it has the rules
      // already), so beside another skill's text the change waits for a message that can be the command's argument.
      if (words.length === 0) {
        text = `/${own} ${level} ${text}`
        command = true
        labels.push(`ponytail ${level}`)
        told = true
      }
    } else if (!told) {
      const change = levelWords(level, heard, this.hasText, this.skills.ponytail, cards)
      if (change !== undefined) {
        words.push(change.words)
        labels.push(change.label)
        textSent = level !== 'off'
      }
      told = true
    }
    const grill = this.opening && !commands.some(c => c.name === 'lean-gate:grill') ? grillWhen(current.grill) : undefined
    if (grill !== undefined) {
      words.push(grill.words)
      labels.push(grill.label)
    }
    const done = (): void => {
      if (told) this.heard = level
      this.hasText ||= textSent
      this.opening = false
      part.done()
    }
    return { text, command, words, lines: [...(labels.length === 0 ? [] : [sentLine(labels)]), ...part.lines], done }
  }
}
