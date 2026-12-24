// The building blocks of the pane: buttons, fields that survive a redraw, collapsible sections, swapping in a new drawing, and the
// two question windows. Every control has a data-key that is unique in its tab, so the focus and what was typed carry over.
import { Modal, Notice, type App } from 'obsidian'
import { MIN_WHY, clip, fixPlan, oneLine, verdictProblem } from './lean'
import type { HealthFinding } from './parse'
import { shown, type Result } from './run'

export const plain = (error: unknown): string => (error instanceof Error ? error.message : 'Something went wrong.')

type Click = () => void | Promise<void>
type Field = HTMLInputElement | HTMLTextAreaElement

// A redraw removes the old controls: their blur must not save what is only half typed.
let swapping = false

export interface ButtonSpec {
  key: string
  primary?: boolean
  about?: string // what the button acts on, for a screen reader
  cls?: string
}

// A button. Its work may take a while and may fail: it is dimmed while it works, and a failure is told in a notice. While it
// works it is not `disabled`: that would take the keyboard focus away from it.
export function button(parent: HTMLElement, label: string, click: Click, o: ButtonSpec): HTMLButtonElement {
  const b = parent.createEl('button', { text: label, attr: { 'data-key': o.key, type: 'button' } })
  if (o.primary === true) b.addClass('mod-cta')
  if (o.cls !== undefined) b.addClass(o.cls)
  if (o.about !== undefined && o.about !== '') b.setAttribute('aria-label', `${label} ${o.about}`)
  b.addEventListener('click', () => {
    if (b.disabled || b.ariaDisabled === 'true') return
    b.ariaDisabled = 'true'
    void (async () => {
      try {
        await click()
      } catch (error) {
        new Notice(plain(error))
      } finally {
        b.ariaDisabled = null
      }
    })()
  })
  return b
}

// A button that reads as a link: for a name that opens a note.
export const link = (parent: HTMLElement, label: string, click: Click, key: string): HTMLButtonElement => button(parent, label, click, { key, cls: 'lg-link' })

export const muted = (parent: HTMLElement, text: string): HTMLElement => parent.createDiv({ cls: 'lg-muted', text })
export const chip = (parent: HTMLElement, text: string, kind: '' | 'warn' | 'bad' | 'good' = ''): HTMLElement =>
  parent.createSpan({ cls: kind === '' ? 'lg-chip' : `lg-chip is-${kind}`, text })
export const errorLine = (parent: HTMLElement, text: string): HTMLElement => parent.createDiv({ cls: 'lg-error', text, attr: { role: 'alert' } })
export const list = (parent: HTMLElement): HTMLElement => parent.createEl('ul', { cls: 'lg-items' })
export const item = (parent: HTMLElement): HTMLElement => parent.createEl('li', { cls: 'lg-item' })
export const actions = (parent: HTMLElement): HTMLElement => parent.createDiv({ cls: 'lg-actions' })

// A command that did not give what was asked: one line saying what, and everything it printed under a fold.
export function commandError(parent: HTMLElement, what: string, r: Result, key: string): void {
  errorLine(parent, `${what} ${r.problem ?? 'lean-gate did not answer with it. Is lean-gate up to date?'}`)
  if (r.problem === undefined) section(parent, key, 'What it printed', false).createEl('pre', { cls: 'lg-code', text: shown(r), attr: { tabindex: 0 } })
}

// copied: says so instead of the notice, which quotes the text (a chat's text never goes into a notice).
export async function copy(text: string, copied = (): void => void new Notice(`Copied: ${clip(text, 80)}`)): Promise<void> {
  try {
    await navigator.clipboard.writeText(text)
    copied()
  } catch {
    new Notice('Could not copy. Select the text and copy it by hand.')
  }
}

// ---- Fields that are saved when the typing ends

export interface FieldSpec {
  key: string
  value: string
  // Saves the value. A returned sentence says why it was not taken: the typed text then stays in the field.
  commit: (value: string) => Promise<string | undefined | void> | string | undefined | void
  label: string
}

// Saves on Enter, on leaving the field, and on `change`; never while a redraw takes the field away.
export function wire(el: Field, spec: FieldSpec): void {
  el.dataset.key = spec.key
  el.value = spec.value
  el.setAttribute('aria-label', spec.label)
  const commit = async (): Promise<void> => {
    if (swapping || el.dataset.dirty === undefined || !el.isConnected) return
    delete el.dataset.dirty
    failed(el, '')
    if (el.value === spec.value) return
    let problem: string | undefined | void
    try {
      problem = await spec.commit(el.value)
    } catch (failure) {
      problem = plain(failure)
    }
    if (typeof problem === 'string' && problem !== '') {
      el.dataset.dirty = '1'
      failed(el, problem)
    }
  }
  el.addEventListener('input', () => {
    el.dataset.dirty = '1'
  })
  el.addEventListener('change', () => void commit())
  el.addEventListener('blur', () => void commit())
}

export interface InputSpec extends FieldSpec {
  type?: 'text' | 'number'
  placeholder?: string
  min?: number
}

export function input(parent: HTMLElement, spec: InputSpec): HTMLInputElement {
  const el = parent.createEl('input', { type: spec.type ?? 'text', attr: { spellcheck: 'false', autocomplete: 'off' } })
  if (spec.placeholder !== undefined) el.placeholder = spec.placeholder
  if (spec.min !== undefined) el.min = String(spec.min)
  wire(el, spec)
  return el
}

export function area(parent: HTMLElement, spec: FieldSpec & { rows: number; cls?: string }): HTMLTextAreaElement {
  const el = parent.createEl('textarea', { cls: spec.cls ?? 'lg-area', attr: { rows: spec.rows, spellcheck: 'false' } })
  wire(el, spec)
  return el
}

export interface Choice {
  value: string
  label: string
}

export function select(parent: HTMLElement, spec: { key: string; value: string; label: string; choices: Choice[]; change: (value: string) => Promise<void> | void }): HTMLSelectElement {
  const el = parent.createEl('select', { cls: 'dropdown', attr: { 'data-key': spec.key, 'aria-label': spec.label } })
  for (const c of spec.choices) el.createEl('option', { value: c.value, text: c.label })
  el.value = spec.value
  el.addEventListener('change', () => {
    void (async () => {
      failed(el, '')
      try {
        await spec.change(el.value)
      } catch (error) {
        // Not taken: the list shows what still holds, and the row says why.
        el.value = spec.value
        failed(el, plain(error))
        new Notice(plain(error))
      }
    })()
  })
  return el
}

// ---- A change that was not taken

// Said in the row of its control until that control is changed again or the tab is left; a redraw keeps the line.
const failures = new Map<string, string>()
export const forgetFailures = (): void => failures.clear()

function mark(control: HTMLElement): void {
  const row = control.closest('.setting-item') ?? control.parentElement
  if (row === null) return
  row.querySelector(':scope > .lg-failed')?.remove()
  const said = Array.from(row.querySelectorAll<HTMLElement>('[data-key]'), el => failures.get(el.dataset.key ?? '')).filter(m => m !== undefined)
  if (said.length > 0) row.createDiv({ cls: 'lg-error lg-failed', text: said.join(' '), attr: { role: 'alert' } })
}

// Says why in the control's row; '' takes it back.
export function failed(control: HTMLElement, message: string): void {
  const key = control.dataset.key ?? ''
  if (message === '') failures.delete(key)
  else failures.set(key, message)
  // A redraw may have replaced the control while its change ran: the one on screen says it.
  const now = control.isConnected ? control : byKey(control.ownerDocument.body).get(key)
  if (now !== undefined) mark(now)
}

// ---- Collapsible sections

export function section(parent: HTMLElement, key: string, title: string, open: boolean): HTMLElement {
  const d = parent.createEl('details', { cls: 'lg-section', attr: { 'data-key': key } })
  d.open = open
  d.createEl('summary', { attr: { 'data-key': `${key}:summary` } }).createSpan({ text: title })
  return d.createDiv({ cls: 'lg-section-body' })
}

// ---- Swapping in a new drawing

const byKey = (root: HTMLElement): Map<string, HTMLElement> => {
  const out = new Map<string, HTMLElement>()
  for (const el of Array.from(root.querySelectorAll<HTMLElement>('[data-key]'))) out.set(el.dataset.key ?? '', el)
  return out
}

// Puts fresh's children where target's were. What was typed and not saved yet, the cursor, the focus and which sections were
// open carry over by data-key.
export function swap(target: HTMLElement, fresh: HTMLElement): void {
  const active = target.ownerDocument.activeElement as HTMLElement | null
  const focused = active !== null && target.contains(active) ? active : null
  const field = focused as Field | null
  const caret = field !== null && typeof field.selectionStart === 'number' ? ([field.selectionStart, field.selectionEnd ?? field.selectionStart] as const) : undefined
  const typed = new Map<string, string>()
  for (const el of Array.from(target.querySelectorAll<Field>('[data-dirty]'))) if (el.dataset.key !== undefined) typed.set(el.dataset.key, el.value)
  const open = new Map(Array.from(target.querySelectorAll<HTMLDetailsElement>('details[data-key]'), d => [d.dataset.key ?? '', d.open]))
  swapping = true
  try {
    target.replaceChildren(...Array.from(fresh.childNodes))
  } finally {
    swapping = false
  }
  const next = byKey(target)
  for (const [key, was] of open) {
    const d = next.get(key)
    if (d instanceof HTMLDetailsElement) d.open = was
  }
  for (const [key, value] of typed) {
    const el = next.get(key) as Field | undefined
    if (el === undefined) continue
    el.value = value
    el.dataset.dirty = '1'
  }
  for (const [key, el] of next) if (failures.has(key)) mark(el)
  if (focused === null) return
  const back = next.get(focused.dataset.key ?? '')
  if (back === undefined || back.matches(':disabled')) {
    // Its control is gone (a removed row) or off now: the keyboard goes on from this part, not from the top of the window.
    target.tabIndex = -1
    target.focus({ preventScroll: true })
    return
  }
  back.focus({ preventScroll: true })
  if (caret !== undefined && 'setSelectionRange' in back) {
    try {
      ;(back as Field).setSelectionRange(caret[0], caret[1])
    } catch {
      // a number field has no caret
    }
  }
}

// ---- Asking why (a Fix or a Redo of a job needs a reason, which becomes a lesson)

class WhyModal extends Modal {
  private answered = false

  constructor(
    app: App,
    private readonly question: string,
    private readonly done: (why: string | undefined) => void,
  ) {
    super(app)
  }

  override onOpen(): void {
    const { contentEl } = this
    contentEl.createEl('h3', { text: this.question })
    contentEl.createEl('label', { text: `Why? At least ${MIN_WHY} characters; it is kept as a lesson.`, attr: { for: 'lg-why' } })
    const field = contentEl.createEl('textarea', { cls: 'lg-area', attr: { id: 'lg-why', rows: 4 } })
    const hint = contentEl.createDiv({ cls: 'lg-error', attr: { role: 'alert' } })
    const submit = (): void => {
      const bad = verdictProblem('fixed', field.value)
      if (bad !== undefined) {
        hint.setText(bad)
        return
      }
      this.answered = true
      this.done(oneLine(field.value))
      this.close()
    }
    field.addEventListener('keydown', e => {
      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) submit()
    })
    const row = actions(contentEl)
    button(row, 'Save', submit, { key: 'save', primary: true })
    button(row, 'Cancel', () => this.close(), { key: 'cancel' })
    field.focus()
  }

  override onClose(): void {
    this.contentEl.empty()
    if (!this.answered) this.done(undefined)
  }
}

export const askWhy = (app: App, question: string): Promise<string | undefined> => new Promise(resolve => new WhyModal(app, question, resolve).open())

// ---- Asking before a Health Fix (one can move files and take them out of the Claude folder, so the owner says yes first)

class FixModal extends Modal {
  private answered = false

  constructor(
    app: App,
    private readonly finding: HealthFinding,
    private readonly done: (yes: boolean) => void,
  ) {
    super(app)
  }

  override onOpen(): void {
    const { contentEl } = this
    contentEl.createEl('h3', { text: 'Run this Fix?' })
    contentEl.createEl('p', { cls: 'lg-strong', text: this.finding.title })
    for (const line of fixPlan(this.finding.fix)) contentEl.createEl('p', { text: line })
    const row = actions(contentEl)
    button(
      row,
      'Yes, run it',
      () => {
        this.answered = true
        this.done(true)
        this.close()
      },
      { key: 'yes', primary: true },
    )
    // The way out has the focus: a stray Enter never starts a Fix.
    button(row, 'Cancel', () => this.close(), { key: 'cancel' }).focus()
  }

  override onClose(): void {
    this.contentEl.empty()
    if (!this.answered) this.done(false)
  }
}

export const askFix = (app: App, finding: HealthFinding): Promise<boolean> => new Promise(resolve => new FixModal(app, finding, resolve).open())
