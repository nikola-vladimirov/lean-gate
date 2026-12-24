// The dock above the input (G9). What waits for the owner is pinned there, oldest on top; a line stays in the conversation where each card
// was asked; the pane names another chat that waits. No obsidian here, so `claude plugin test .` runs it.
import type { ChatInfo } from './chat-types'
import { clip, oneLine } from './lean'

const ASKED_MAX = 200
const SAID_MAX = 300
const FIT_MS = 500

// A card's box that scrolls says so while some of what is in it is out of sight: a scroll bar alone is easy to miss. The line only takes
// room from the box, so showing it never makes everything fit: it cannot come and go, nor hold the buttons' guard (arm.ts). Returns what
// ends the looking, for when the card goes.
export function sayMore(body: HTMLElement, line: HTMLElement): () => void {
  const timer = window.setInterval(() => {
    const said = body.scrollHeight > body.clientHeight + 1 ? 'Scroll to read all of it.' : ''
    if (line.textContent !== said) line.setText(said)
  }, FIT_MS)
  return () => window.clearInterval(timer)
}

const flat = (s: string): string => oneLine(s, Number.MAX_SAFE_INTEGER)

// What a card asked, in one line: its parts (the question, the command) joined, and cut with "..." when long.
export const askedWords = (...parts: readonly string[]): string => clip(parts.map(flat).filter(Boolean).join(' '), ASKED_MAX)

// The line that stays in the conversation where a card was asked: what was asked and what became of it.
export function keptLine(asked: string, said: string): string {
  const [first = '', ...rest] = said.split('\n').map(flat).filter(Boolean)
  const outcome = first.endsWith(':') ? `${first} ${rest.join('; ')}` : [first, ...rest].join('; ')
  return `${asked} · ${clip(outcome || 'Answered.', SAID_MAX)}`
}

// What a permission card says under its heading: what is asked, and what says more about it. A command too long for its title (cut
// with "...") is shown once and whole: the detail begins with all of it.
export function askedParts(kind: string | undefined, title: string, detail: string | undefined): { what: string; more: string | undefined } {
  if (detail === undefined || detail === title) return { what: title, more: undefined }
  if (kind === 'execute' && title.endsWith('...') && detail.startsWith(title.slice(0, -3))) return { what: detail, more: undefined }
  return { what: title, more: detail }
}

// Said above the cards when more than one waits.
export const countWords = (n: number): string => (n > 1 ? `${n} waiting for you, oldest first` : '')

export interface WaitBar {
  key: string // the chat a click goes to
  words: string // the line
  label: string // what a screen reader says for it
}

// The line for chats that wait for the owner, other than the one on screen (shown; undefined when none is): it names the only one, or says
// how many there are, and goes to the one that has waited longest.
export function waitBar(chats: readonly ChatInfo[], shown: string | undefined, name: (chat: ChatInfo) => string): WaitBar | undefined {
  const since = (c: ChatInfo): number => c.waitingSince ?? c.lastActivity
  const waiting = chats.filter(c => c.state === 'needs-you' && c.key !== shown).sort((a, b) => since(a) - since(b))
  const first = waiting[0]
  if (first === undefined) return undefined
  const title = name(first)
  if (waiting.length === 1) return { key: first.key, words: `${title} needs you`, label: `${title} needs you. Go to it.` }
  const words = `${waiting.length} chats need you`
  return { key: first.key, words, label: `${words}. Go to the one that has waited longest, ${title}.` }
}
