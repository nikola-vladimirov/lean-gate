// 5.0 F2 (E4): a request is what only the owner may decide, one Markdown file in <vault>/_lean/requests/. Claude files it with
// `lean-gate request add`; the owner approves or declines it. Pure (no node, no obsidian): the command line reads and writes the
// text here. The frontmatter is the request, the body holds why it is asked and, under `## Answer`, what came of it.

import { editFront, readFront, writeFront } from './leanfile.js'
import { secretKind } from './rules.js'

export const STATUSES = ['waiting', 'running', 'approved', 'declined', 'failed'] as const
export type Status = (typeof STATUSES)[number]
export const PROGRAMS: readonly string[] = ['lean-gate', 'git', 'gh']
export const ANSWER_CHARS = 4000

export type Request = {
  id: string
  status: Status
  title: string
  why: string
  run: string[] // empty: approving only says yes
  from: string // the folder the command runs in
  session: string
  asked: string
  answered: string
  exit: number | undefined
  answer: string
}

// eslint-disable-next-line no-control-regex -- control characters are what this refuses
const CONTROL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f]/
// In a command also newlines, tabs and the invisible, blank-looking and direction-changing characters (the set of `hidden` in
// obsidian/tools-server.ts): the owner must see what runs.
// eslint-disable-next-line no-control-regex -- control characters are what this refuses
const HIDDEN = /[\u0000-\u001f\u007f-\u009f\u00ad\u061c\u115f\u1160\u200b-\u200f\u2028-\u202e\u2060-\u2069\u2800\u3164\ufeff\uffa0\u{e0000}-\u{e007f}]/u

export const slug = (title: string): string =>
  title.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-/, '').slice(0, 40).replace(/-$/, '') || 'request'

// The time in the id is UTC, as `asked` is.
export const requestId = (title: string, now: Date): string => {
  const iso = now.toISOString()
  return `${iso.slice(0, 10)}-${iso.slice(11, 19).replaceAll(':', '')}-${slug(title)}`
}
export const isRequestId = (id: string): boolean => /^\d{4}-\d{2}-\d{2}-\d{6}-[a-z0-9-]{1,60}$/.test(id)

// Why a title or a why is refused.
export function textProblem(title: string, why: string): string | undefined {
  if (title.trim() === '') return 'a request needs a title'
  if (title.length > 200) return 'the title is longer than 200 characters'
  if (why.length > ANSWER_CHARS) return `the why is longer than ${ANSWER_CHARS} characters`
  if (HIDDEN.test(title) || CONTROL.test(why)) return 'the title and why take no control characters'
  return secretKind(title) !== undefined || secretKind(why) !== undefined ? 'the title or why holds what looks like a secret: file it without it' : undefined
}

// Why a command is refused, when it is filed and again before it runs: no shell ever reads it.
export function runProblem(run: readonly string[]): string | undefined {
  const [program, first] = run
  if (program === undefined) return undefined
  if (!PROGRAMS.includes(program)) return `a request runs ${PROGRAMS.join(', ')} only`
  if (run.length > 40) return 'the command has more than 40 arguments'
  if (run.join(' ').length > 2000) return 'the command is longer than 2,000 characters'
  if (run.some(a => HIDDEN.test(a))) return 'the command holds control or invisible characters'
  if (secretKind(run.join(' ')) !== undefined) return 'the command holds what looks like a secret'
  return program === 'lean-gate' && first === 'request' ? 'a request cannot run lean-gate request' : undefined
}

export function newRequest(r: Pick<Request, 'id' | 'title' | 'why' | 'run' | 'from' | 'session' | 'asked'>): string {
  const front = { id: r.id, status: 'waiting', title: r.title, asked: r.asked, from: r.from, session: r.session, ...(r.run.length > 0 ? { run: r.run } : {}) }
  // The first `## Answer` line is where the answer starts, so one inside the why is made a smaller heading.
  const why = r.why.replace(/\r\n/g, '\n').replace(/^ {0,3}## Answer[ \t]*$/gm, '### Answer').trim()
  return `${writeFront(front)}\n${why === '' ? '' : `${why}\n`}`
}

const str = (v: unknown): string => (typeof v === 'string' ? v : '')

// A command's output is kept in a code block; the owner's own words are not.
function unfence(text: string): string {
  const m = /^(`{3,})[^\n]*\n([\s\S]*)\n\1$/.exec(text)
  return m === null ? text : (m[2] ?? '')
}

// undefined when the text is not a request (no id or status, or a run that is not a list of words).
export function parseRequest(text: string): Request | undefined {
  const { front, body } = readFront(text)
  const id = str(front.id)
  const status = str(front.status)
  const run = front.run ?? []
  if (!isRequestId(id) || !(STATUSES as readonly string[]).includes(status) || !Array.isArray(run) || !run.every(a => typeof a === 'string')) return undefined
  const lines = body.replace(/\r\n/g, '\n').split('\n')
  const at = lines.findIndex(l => l.trimEnd() === '## Answer')
  return {
    id,
    status: status as Status,
    title: str(front.title),
    why: lines.slice(0, at < 0 ? lines.length : at).join('\n').trim(),
    run: run as string[],
    from: str(front.from),
    session: str(front.session),
    asked: str(front.asked),
    answered: str(front.answered),
    exit: typeof front.exit === 'number' ? front.exit : undefined,
    answer: at < 0 ? '' : unfence(lines.slice(at + 1).join('\n').trim()),
  }
}

export const running = (text: string): string => editFront(text, { status: 'running' })

// The answer goes into the frontmatter and under `## Answer` (the last 4,000 characters). output: a command's, in a code block.
export function answered(text: string, a: { status: Status; answered: string; exit?: number; answer: string; output?: boolean }): string {
  const eol = text.includes('\r\n') ? '\r\n' : '\n'
  const front = editFront(text, { status: a.status, answered: a.answered, exit: a.exit })
  let words = a.answer.replace(/\r\n/g, '\n').slice(-ANSWER_CHARS).trim()
  if (words === '') return front
  if (a.output) {
    const ticks = '`'.repeat(Math.max(3, ...[...words.matchAll(/`+/g)].map(m => m[0].length + 1)))
    words = `${ticks}text\n${words}\n${ticks}`
  }
  return `${front.trimEnd()}${eol}${eol}## Answer${eol}${eol}${words.replaceAll('\n', eol)}${eol}`
}

// What Claude is told, in one line.
export function answerLine(r: Request): string {
  const line = (s: string): string => s.replace(/\s+/g, ' ').trim().slice(0, 200)
  const name = `your request "${line(r.title)}" (${r.id})`
  const more = `Read it with lean-gate request show ${r.id}.`
  if (r.status === 'declined') return `lean-gate: the owner said no to ${name}${r.answer === '' ? '.' : `: ${line(r.answer)}`}`
  if (r.status === 'failed') return `lean-gate: the owner approved ${name}, but the command failed (exit ${r.exit ?? '?'}): ${line(r.answer.trim().split('\n').pop() ?? '')} ${more}`
  return `lean-gate: the owner approved ${name}${r.run.length === 0 ? '.' : `, and the command ran (exit ${r.exit ?? 0}). ${more}`}`
}
