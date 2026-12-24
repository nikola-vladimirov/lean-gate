// The cards of a chat: questions, Allow or Deny, the confirm card, the task list and the diff of a changed file. Each is drawn into the
// element it is given, with elements and text nodes only (what the agent or a tool wrote is never markup). conversation.ts keeps track of
// the open ones and pins them above the input. A card that asks is its title, a body that scrolls when tall, and its buttons under that.
import { setIcon } from 'obsidian'

import { visible } from './chat-map'
import type { Answers, ChatEvent, ConfirmSpec, FileChange, PlanEntry, QuestionField } from './chat-types'
import { MAX_CHANGE_CHARS, lineDiff, sizeOf, type DiffRow } from './diff'
import { askedParts, askedWords, sayMore } from './dock'

type Ev<K extends ChatEvent['kind']> = Extract<ChatEvent, { kind: K }>

// A card that waits for the owner: close() is for one that was not answered through it (Stop, say). Answered or closed, it leaves.
export interface Card {
  el: HTMLElement
  close(said: string): void
  asked?: string // what it asked, in one line: it stays in the conversation once the card is gone
}

// Opening a changed file: the button's words ('Open file', or what else can be done with it) and the action.
export interface Opener {
  label(path: string): string
  open(path: string): void
}

function card(parent: HTMLElement, cls: string, label: string): HTMLElement {
  return parent.createDiv({ cls: `lgc-card ${cls}`, attr: { role: 'group', 'aria-label': label } })
}

// A long command or diff scrolls in here, so the buttons under it stay in sight; the keyboard scrolls it too.
function scroller(el: HTMLElement, into: HTMLElement = el): { body: HTMLElement; leave: () => void } {
  const body = into.createDiv({ cls: 'lgc-card-body', attr: { tabindex: 0, role: 'group', 'aria-label': 'What is asked' } })
  const end = sayMore(body, into.createDiv({ cls: 'lean-gate-muted lgc-card-more' }))
  return {
    body,
    leave: () => {
      end()
      el.remove()
    },
  }
}

// ---- Allow or Deny

const HEADINGS: Record<string, string> = {
  execute: 'Run this command?',
  edit: 'Make this change?',
  delete: 'Delete this?',
  move: 'Move this?',
  read: 'Read this?',
  search: 'Search for this?',
  fetch: 'Open this address?',
  switch_mode: 'Go ahead with this plan?',
}

export function askCard(parent: HTMLElement, e: Ev<'ask'>, draw: { markdown(into: HTMLElement, text: string): void; opener: Opener }, choose: (optionId: string | undefined, said: string) => void): Card {
  const el = card(parent, 'lgc-ask', 'The agent asks for permission')
  const heading = HEADINGS[e.toolKind ?? ''] ?? 'Allow this?'
  el.createDiv({ cls: 'lgc-card-title', text: heading })
  const { body, leave } = scroller(el)
  const { what, more } = askedParts(e.toolKind, e.title, e.detail)
  body.createDiv({ cls: e.toolKind === 'execute' ? 'lgc-card-what is-command' : 'lgc-card-what', text: visible(what) })
  if (more !== undefined) {
    if (e.toolKind === 'switch_mode') draw.markdown(body.createDiv({ cls: 'lgc-card-plan markdown-rendered' }), more)
    // A command's detail is its description, a sentence rather than output.
    else if (e.toolKind === 'execute') body.createDiv({ cls: 'lean-gate-muted lgc-card-line', text: visible(more) })
    else body.createEl('pre', { cls: 'lgc-chat-detail', text: visible(more) })
  }
  for (const change of e.changes ?? []) diffView(body, change, draw.opener, true)
  const actions = el.createDiv({ cls: 'lean-gate-actions' })
  const button = (name: string, kind: string, optionId: string | undefined): void => {
    // An "always allow" option quotes the command in its name.
    const label = visible(name)
    const b = actions.createEl('button', { text: label })
    // Only "yes, this once" is the main button: a refusal and an "always" stay plain.
    if (kind === 'allow_once') b.addClass('mod-cta')
    b.addEventListener('click', () => {
      leave()
      choose(optionId, optionId === undefined ? 'Denied.' : `You chose: ${label}`)
    })
  }
  for (const o of e.options) button(o.name, o.kind, o.id)
  if (!e.options.some(o => o.kind.startsWith('reject'))) button('Deny', 'reject_once', undefined)
  return { el, close: leave, asked: askedWords(heading, visible(e.title)) }
}

// ---- Questions

interface Reader {
  key: string
  required: boolean
  read(): string | string[] | boolean | undefined
  first: HTMLElement
}

function field(form: HTMLFormElement, into: HTMLElement, f: QuestionField, name: string): Reader {
  const set = into.createEl('fieldset', { cls: 'lgc-q' })
  set.createEl('legend', { text: f.title })
  if (f.description !== undefined) set.createDiv({ cls: 'lean-gate-muted', text: f.description })
  const base = { key: f.key, required: f.required }
  if (f.type === 'text') {
    const box = set.createEl('textarea', { cls: 'lgc-q-text', attr: { rows: 2, 'aria-label': f.title } })
    box.addEventListener('keydown', e => {
      if (e.key !== 'Enter' || e.shiftKey || e.isComposing) return
      e.preventDefault()
      form.requestSubmit()
    })
    return { ...base, read: () => (box.value.trim() === '' ? undefined : box.value.trim()), first: box }
  }
  const multi = f.type === 'choices'
  const options = f.type === 'yesno' ? [{ value: 'yes', label: 'Yes' }, { value: 'no', label: 'No' }] : f.options
  const inputs = options.map(o => {
    const label = set.createEl('label', { cls: 'lgc-opt' })
    const input = label.createEl('input', { attr: { type: multi ? 'checkbox' : 'radio', name, value: o.value } })
    const words = label.createSpan({ cls: 'lgc-opt-words' })
    words.createSpan({ text: o.label })
    if ('description' in o && o.description !== undefined) words.createSpan({ cls: 'lean-gate-muted', text: o.description })
    return input
  })
  let other: { text: HTMLInputElement; pick: HTMLInputElement | undefined } | undefined
  if (f.other && f.type !== 'yesno') {
    const row = set.createDiv({ cls: 'lgc-opt lgc-opt-other' })
    const label = row.createEl('label', { cls: 'lgc-opt-label' })
    const pick = multi ? undefined : label.createEl('input', { attr: { type: 'radio', name, value: '' } })
    label.createSpan({ text: 'Other' })
    const text = row.createEl('input', { cls: 'lgc-q-other', attr: { type: 'text', 'aria-label': `${f.title}: your own answer` } })
    text.addEventListener('input', () => {
      if (pick !== undefined) pick.checked = text.value !== ''
    })
    other = { text, pick }
  }
  const read = (): string | string[] | boolean | undefined => {
    const picked = inputs.filter(i => i.checked).map(i => i.value)
    const typed = other?.text.value.trim() ?? ''
    if (multi) {
      const all = typed === '' ? picked : [...picked, typed]
      return all.length === 0 ? undefined : all
    }
    if (other?.pick?.checked === true) return typed === '' ? undefined : typed
    if (f.type === 'yesno') return picked.length === 0 ? undefined : picked[0] === 'yes'
    return picked[0]
  }
  return { ...base, read, first: inputs[0] ?? other?.text ?? set }
}

// What was answered, one line for each question.
function summary(fields: readonly QuestionField[], answers: Answers): string {
  const lines = fields.flatMap(f => {
    const value = answers[f.key]
    if (value === undefined) return []
    const word = (v: string): string => f.options.find(o => o.value === v)?.label ?? v
    const said = typeof value === 'boolean' ? (value ? 'Yes' : 'No') : Array.isArray(value) ? value.map(word).join(', ') : word(value)
    return [`${f.title}: ${said}`]
  })
  return `You answered:\n${lines.join('\n')}`
}

// name: a prefix for the radio groups, unique in the window.
export function questionCard(parent: HTMLElement, e: Ev<'question'>, name: string, answer: (answers: Answers | undefined, said: string) => void): Card {
  const el = card(parent, 'lgc-question', 'The agent asks a question')
  const form = el.createEl('form', { cls: 'lgc-form' })
  const { body, leave } = scroller(el, form)
  body.createDiv({ cls: 'lgc-card-title', text: e.message })
  const readers = e.fields.map((f, i) => field(form, body, f, `${name}-${i}`))
  const note = form.createDiv({ cls: 'lgc-card-note', attr: { role: 'alert' } })
  const actions = form.createDiv({ cls: 'lean-gate-actions' })
  // A form with no field (an MCP server's yes or no) is accepted or skipped.
  actions.createEl('button', { cls: 'mod-cta', text: readers.length === 0 ? 'Accept' : 'Answer', attr: { type: 'submit' } })
  const skip = actions.createEl('button', { text: 'Skip', attr: { type: 'button' } })
  form.addEventListener('submit', ev => {
    ev.preventDefault()
    const answers: Answers = {}
    let missing: HTMLElement | undefined
    for (const r of readers) {
      const value = r.read()
      if (value !== undefined) answers[r.key] = value
      else if (r.required) missing ??= r.first
    }
    if (missing !== undefined || (readers.length > 0 && Object.keys(answers).length === 0)) {
      note.setText(missing !== undefined ? 'Answer the required questions, or press Skip.' : 'Choose an answer, or press Skip.')
      const at = missing ?? readers[0]?.first
      at?.focus()
      return
    }
    leave()
    answer(answers, readers.length === 0 ? 'Accepted.' : summary(e.fields, answers))
  })
  skip.addEventListener('click', () => {
    leave()
    answer(undefined, 'Skipped.')
  })
  return { el, close: leave, asked: askedWords(visible(e.message)) }
}

// ---- The confirm card (the plugin's own yes or no: a new site, a side session)

export function confirmCard(parent: HTMLElement, o: ConfirmSpec, answer: (yes: boolean, said: string) => void): Card {
  const el = card(parent, 'lgc-confirm', o.title)
  el.createDiv({ cls: 'lgc-card-title', text: visible(o.title) })
  const { body, leave } = scroller(el)
  // The lines can come from an agent (a command, a prompt): what would hide in them or turn them around is spelled out.
  for (const line of o.lines) body.createDiv({ cls: 'lgc-card-line', text: visible(line) })
  const actions = el.createDiv({ cls: 'lean-gate-actions' })
  const button = (label: string, yes: boolean): void => {
    const b = actions.createEl('button', { text: label })
    if (yes) b.addClass('mod-cta')
    b.addEventListener('click', () => {
      leave()
      answer(yes, `You chose: ${label}`)
    })
  }
  button(o.yes, true)
  button(o.no ?? 'Cancel', false)
  return { el, close: leave, asked: askedWords(...[o.title, ...o.lines].map(visible)) }
}

// ---- The task list: one card above the conversation, updated in place

const TASK = {
  pending: { icon: 'circle', word: 'to do' },
  in_progress: { icon: 'loader', word: 'in progress' },
  completed: { icon: 'check-circle', word: 'done' },
} as const

export class TaskList {
  private readonly el: HTMLElement
  private readonly head: HTMLElement
  private readonly list: HTMLElement

  constructor(parent: HTMLElement) {
    // Folded to its one line (done, total and the task at hand) until the owner opens it, so the conversation keeps its room.
    this.el = parent.createDiv({ cls: 'lgc-tasks lgc-chat-off' })
    const box = this.el.createEl('details')
    this.head = box.createEl('summary')
    this.list = box.createEl('ul', { attr: { 'aria-label': 'Tasks' } })
  }

  set(entries: readonly PlanEntry[]): void {
    this.el.toggleClass('lgc-chat-off', entries.length === 0)
    const done = entries.filter(x => x.status === 'completed').length
    const now = entries.find(x => x.status === 'in_progress')
    this.head.setText(`Tasks: ${done} of ${entries.length} done${now === undefined ? '' : `, now: ${now.text}`}`)
    this.list.empty()
    for (const entry of entries) {
      const item = this.list.createEl('li', { cls: `lgc-task is-${entry.status}` })
      const icon = item.createSpan({ cls: 'lgc-task-icon', attr: { 'aria-hidden': 'true' } })
      setIcon(icon, TASK[entry.status].icon)
      item.createSpan({ cls: 'lgc-task-text', text: entry.text })
      item.createSpan({ cls: 'lgc-sr', text: `(${TASK[entry.status].word})` })
    }
  }
}

// ---- A changed file as a diff

const baseName = (path: string): string => path.split(/[\\/]/).filter(Boolean).at(-1) ?? path
const SIGN = { add: '+', del: '-', ctx: ' ' } as const
const OPEN_ROWS = 30 // a diff up to this many lines is shown unfolded
const PREVIEW_CHARS = 5_000 // of a change too big to compare: what is shown before the rest is asked for

function diffRow(body: HTMLElement, t: 'add' | 'del' | 'ctx', s: string, before?: HTMLElement): void {
  const row = createDiv({ cls: `lgc-diff-row is-${t}` })
  row.createSpan({ cls: 'lgc-diff-sign', text: SIGN[t] })
  row.createSpan({ cls: 'lgc-diff-text', text: visible(s) })
  if (before === undefined) body.appendChild(row)
  else body.insertBefore(row, before)
}

function diffRows(body: HTMLElement, rows: readonly DiffRow[]): void {
  for (const r of rows) {
    if (r.t !== 'fold') {
      diffRow(body, r.t, r.s)
      continue
    }
    const fold = body.createEl('button', { cls: 'lgc-diff-fold', text: `Show ${r.rows.length} unchanged lines`, attr: { type: 'button' } })
    fold.addEventListener('click', () => {
      for (const s of r.rows.slice(0, 400)) diffRow(body, 'ctx', s, fold)
      fold.remove()
    })
  }
}

// What the rows leave out can still be read: the new text as it is, all of it once asked for.
function wholeText(box: HTMLElement, text: string, shown: number): void {
  const pre = box.createEl('pre', { cls: 'lgc-diff-whole', text: visible(text.slice(0, shown)), attr: { tabindex: 0, 'aria-label': 'The new text' } })
  if (shown >= text.length) return
  const all = box.createEl('button', { cls: 'lgc-diff-fold', text: shown === 0 ? 'Show the whole new text' : 'Show all of the new text', attr: { type: 'button' } })
  all.addEventListener('click', () => {
    pre.setText(visible(text))
    all.remove()
    if (text.length > MAX_CHANGE_CHARS) box.createDiv({ cls: 'lean-gate-muted', text: 'The rest of it did not reach the chat.' })
  })
}

// asked: the owner is asked to allow this change, so one too big to compare is shown unfolded.
export function diffView(parent: HTMLElement, change: FileChange, opener: Opener, asked = false): void {
  const d = lineDiff(change.before, change.after)
  const wrap = parent.createDiv({ cls: 'lgc-diff' })
  const box = wrap.createEl('details')
  box.open = d.tooBig ? asked : d.rows.length <= OPEN_ROWS
  const head = box.createEl('summary', { cls: 'lgc-diff-head', attr: { title: visible(change.path) } })
  head.createSpan({ cls: 'lgc-diff-name', text: visible(baseName(change.path)) })
  const fresh = change.before === undefined ? 'new file, ' : ''
  head.createSpan({ cls: 'lgc-diff-count', text: d.tooBig ? `${fresh}too big to compare: ${sizeOf(change.after)}` : `${fresh}+${d.added} -${d.removed}` })
  const body = box.createDiv({ cls: 'lgc-diff-body' })
  diffRows(body, d.rows)
  if (d.tooBig && change.before !== undefined) body.createDiv({ cls: 'lean-gate-muted', text: `It replaces ${sizeOf(change.before)}.` })
  if (d.more > 0) body.createDiv({ cls: 'lean-gate-muted', text: `${d.more} more lines not shown.` })
  if (d.cut) wholeText(box, change.after, d.tooBig ? PREVIEW_CHARS : 0)
  const open = wrap.createEl('button', { cls: 'lgc-diff-open', text: opener.label(change.path), attr: { type: 'button' } })
  open.addEventListener('click', () => opener.open(change.path))
}
