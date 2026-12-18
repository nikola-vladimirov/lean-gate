// What the chat pane works out without Obsidian: sizes, words, the cost line, and the cleaning of agent text before it is drawn.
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

// Agent text is data from outside: a web image or frame in it would be fetched the moment it is drawn, and its address could carry what
// the agent read. So images become plain links, a link with a script or file scheme is blocked, and raw HTML is shown as text. Code
// (fenced or inline) is left alone.
// shortcut: inline code is found with a regex, not a full CommonMark parse; upgrade if odd backtick runs show up wrongly.
const flat = (s: string): string =>
  s
    .replace(/!\[([^\]]*)\]\(/g, '[image: $1](')
    .replace(/!\[([^\]]*)\]\[/g, '[image: $1][')
    .replace(/\]\(\s*<?\s*(?:javascript|vbscript|data|file):/gi, '](#blocked:')
    .replace(/<(?=[A-Za-z/!?])/g, '&lt;')

export function defang(md: string): string {
  let fence = ''
  const out: string[] = []
  for (const line of md.split('\n')) {
    const mark = /^ {0,3}(`{3,}|~{3,})/.exec(line)?.[1]
    if (mark !== undefined) {
      if (fence === '') fence = mark
      else if (mark.startsWith(fence.charAt(0)) && mark.length >= fence.length && line.trim() === mark) fence = ''
      out.push(line)
    } else if (fence !== '') out.push(line)
    else out.push(line.split(/(`+[^`]*`+)/).map((part, i) => (i % 2 === 1 ? part : flat(part))).join(''))
  }
  return out.join('\n')
}
