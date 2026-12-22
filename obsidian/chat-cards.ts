// The cards of a chat: questions, Allow or Deny, the confirm card, the task list and the diff of a changed file. Each is drawn into the
// element it is given, with elements and text nodes only (what the agent or a tool wrote is never markup). conversation.ts keeps track of
// the open ones.
import { setIcon } from 'obsidian'

import type { Answers, ChatEvent, ConfirmSpec, FileChange, PlanEntry, QuestionField } from './chat-types'
import { lineDiff, type DiffRow } from './diff'

type Ev<K extends ChatEvent['kind']> = Extract<ChatEvent, { kind: K }>

// A card that waits for the owner: close() takes its controls away and says what became of it.
export interface Card {
  el: HTMLElement
  close(said: string): void
}

// Opening a changed file: the button's words ('Open file', or what else can be done with it) and the action.
export interface Opener {
  label(path: string): string
  open(path: string): void
}

function card(parent: HTMLElement, cls: string, label: string): HTMLElement {
  return parent.createDiv({ cls: `lgc-card ${cls}`, attr: { role: 'group', 'aria-label': label } })
}

// What a closed card says, once.
function closing(el: HTMLElement, controls: HTMLElement): (said: string) => void {
  let open = true
  return said => {
    if (!open) return
    open = false
    controls.remove()
    el.addClass('is-closed')
    // Answered: its diffs fold away (the tool's own card above still shows the change).
    for (const d of Array.from(el.querySelectorAll('details'))) d.open = false
    el.createDiv({ cls: 'lean-gate-muted lgc-card-said', text: said })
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

export function askCard(parent: HTMLElement, e: Ev<'ask'>, draw: { markdown(into: HTMLElement, text: string): void; opener: Opener }, choose: (optionId: string | undefined) => void): Card {
  const el = card(parent, 'lgc-ask', 'The agent asks for permission')
  el.createDiv({ cls: 'lgc-card-title', text: HEADINGS[e.toolKind ?? ''] ?? 'Allow this?' })
  el.createDiv({ cls: e.toolKind === 'execute' ? 'lgc-card-what is-command' : 'lgc-card-what', text: e.title })
  if (e.detail !== undefined && e.detail !== e.title) {
    if (e.toolKind === 'switch_mode') draw.markdown(el.createDiv({ cls: 'lgc-card-plan markdown-rendered' }), e.detail)
    // A command's detail is its description, a sentence rather than output.
    else if (e.toolKind === 'execute') el.createDiv({ cls: 'lean-gate-muted lgc-card-line', text: e.detail })
    else el.createEl('pre', { cls: 'lgc-chat-detail', text: e.detail })
  }
  for (const change of e.changes ?? []) diffView(el, change, draw.opener)
  const actions = el.createDiv({ cls: 'lean-gate-actions' })
  const close = closing(el, actions)
  const button = (label: string, kind: string, optionId: string | undefined): void => {
    const b = actions.createEl('button', { text: label })
    // Only "yes, this once" is the main button: a refusal and an "always" stay plain.
    if (kind === 'allow_once') b.addClass('mod-cta')
    b.addEventListener('click', () => {
      close(optionId === undefined ? 'Denied.' : `You chose: ${label}`)
      choose(optionId)
    })
  }
  for (const o of e.options) button(o.name, o.kind, o.id)
  if (!e.options.some(o => o.kind.startsWith('reject'))) button('Deny', 'reject_once', undefined)
  return { el, close }
}

// ---- Questions

interface Reader {
  key: string
  required: boolean
  read(): string | string[] | boolean | undefined
  first: HTMLElement
}

function field(form: HTMLFormElement, f: QuestionField, name: string): Reader {
  const set = form.createEl('fieldset', { cls: 'lgc-q' })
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
export function questionCard(parent: HTMLElement, e: Ev<'question'>, name: string, answer: (answers: Answers | undefined) => void): Card {
  const el = card(parent, 'lgc-question', 'The agent asks a question')
  el.createDiv({ cls: 'lgc-card-title', text: e.message })
  const form = el.createEl('form', { cls: 'lgc-form' })
  const readers = e.fields.map((f, i) => field(form, f, `${name}-${i}`))
  const note = form.createDiv({ cls: 'lgc-card-note', attr: { role: 'alert' } })
  const actions = form.createDiv({ cls: 'lean-gate-actions' })
  // A form with no field (an MCP server's yes or no) is accepted or skipped.
  actions.createEl('button', { cls: 'mod-cta', text: readers.length === 0 ? 'Accept' : 'Answer', attr: { type: 'submit' } })
  const skip = actions.createEl('button', { text: 'Skip', attr: { type: 'button' } })
  const close = closing(el, form)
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
    close(readers.length === 0 ? 'Accepted.' : summary(e.fields, answers))
    answer(answers)
  })
  skip.addEventListener('click', () => {
    close('Skipped.')
    answer(undefined)
  })
  return { el, close }
}

// ---- The confirm card (the plugin's own yes or no: a new site, a side session)

export function confirmCard(parent: HTMLElement, o: ConfirmSpec, answer: (yes: boolean) => void): Card {
  const el = card(parent, 'lgc-confirm', o.title)
  el.createDiv({ cls: 'lgc-card-title', text: o.title })
  for (const line of o.lines) el.createDiv({ cls: 'lgc-card-line', text: line })
  const actions = el.createDiv({ cls: 'lean-gate-actions' })
  const close = closing(el, actions)
  const button = (label: string, yes: boolean): void => {
    const b = actions.createEl('button', { text: label })
    if (yes) b.addClass('mod-cta')
    b.addEventListener('click', () => {
      close(`You chose: ${label}`)
      answer(yes)
    })
  }
  button(o.yes, true)
  button(o.no ?? 'Cancel', false)
  return { el, close }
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

function diffRow(body: HTMLElement, t: 'add' | 'del' | 'ctx', s: string, before?: HTMLElement): void {
  const row = createDiv({ cls: `lgc-diff-row is-${t}` })
  row.createSpan({ cls: 'lgc-diff-sign', text: SIGN[t] })
  row.createSpan({ cls: 'lgc-diff-text', text: s })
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

export function diffView(parent: HTMLElement, change: FileChange, opener: Opener): void {
  const d = lineDiff(change.before, change.after)
  const wrap = parent.createDiv({ cls: 'lgc-diff' })
  const box = wrap.createEl('details')
  box.open = !d.tooBig && d.rows.length <= OPEN_ROWS
  const head = box.createEl('summary', { cls: 'lgc-diff-head', attr: { title: change.path } })
  head.createSpan({ cls: 'lgc-diff-name', text: baseName(change.path) })
  head.createSpan({ cls: 'lgc-diff-count', text: d.tooBig ? 'too big to show' : `${change.before === undefined ? 'new file, ' : ''}+${d.added} -${d.removed}` })
  const body = box.createDiv({ cls: 'lgc-diff-body' })
  diffRows(body, d.rows)
  if (d.more > 0) body.createDiv({ cls: 'lean-gate-muted', text: `${d.more} more lines not shown.` })
  const open = wrap.createEl('button', { cls: 'lgc-diff-open', text: opener.label(change.path), attr: { type: 'button' } })
  open.addEventListener('click', () => opener.open(change.path))
}
