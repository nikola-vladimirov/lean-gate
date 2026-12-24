// The strip above the input (G7): what this chat started and still runs, or has just ended. Closed it is one line, open it is the list.
// Titles and output come from agents and programs, so they are only ever set as text.
import { Notice } from 'obsidian'
import { open } from 'fs/promises'
import { plain, statusOf } from './chat-view-parts'
import { KIND_WORDS, canStop, headline, howToStop, isGoing, isOutputFile, stateWords, timeOf, type Running, type WorkItem } from './running'
import { lastLines, plain as clean } from './terminal'

const TAIL = 16_384
const TICK_MS = 1000

// The end of a command's output file, as text.
async function tail(path: string): Promise<string> {
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- security-ok: isOutputFile let through only a task's own .output file
  const file = await open(path, 'r')
  try {
    const info = await file.stat()
    if (!info.isFile()) return ''
    const buffer = Buffer.alloc(Math.min(info.size, TAIL))
    const { bytesRead } = await file.read(buffer, 0, buffer.length, info.size - buffer.length)
    return buffer.toString('utf8', 0, bytesRead)
  } finally {
    await file.close()
  }
}

// A command's output can be read: a background run from the terminal, a task from the file the adapter named. An agent's file is its
// whole transcript, and its card says it better.
export const hasOutput = (item: WorkItem): boolean => item.kind === 'process' && (item.run?.tab === false || item.output !== undefined)

export async function outputOf(running: Running, key: string, item: WorkItem): Promise<string> {
  if (item.run !== undefined) return await running.runOutput(key, item.run.id)
  if (item.output === undefined || !isOutputFile(item.output, item.id)) return ''
  return lastLines(clean(await tail(item.output)), 40)
}

// The words a row shows when its output cannot be given.
export const outputWords = (running: Running, key: string, item: WorkItem): Promise<string> =>
  outputOf(running, key, item).then(
    text => (text === '' ? 'Nothing printed yet.' : text),
    () => 'Its output cannot be read.',
  )

const set = (el: HTMLElement, text: string): void => {
  if (el.textContent !== text) el.setText(text)
}

interface RowEls {
  li: HTMLElement
  item: WorkItem
  kind: HTMLElement
  title: HTMLElement
  state: HTMLElement
  time: HTMLElement
  buttons: HTMLElement
  note: HTMLElement
  out?: HTMLElement
  shown: string // which buttons are drawn: they are made again only when that changes
}

export class RunningStrip {
  private root: HTMLDetailsElement | undefined
  private summary: HTMLElement = createEl('summary')
  private line: HTMLElement = createSpan()
  private count: HTMLElement = createSpan()
  private first: HTMLElement = createSpan()
  private age: HTMLElement = createSpan()
  private list: HTMLElement = createEl('ul')
  private readonly rows = new Map<string, RowEls>()
  private timer: number | undefined
  private visible = true
  private readonly off: () => void

  constructor(private readonly slot: HTMLElement, private readonly running: Running, private readonly key: string) {
    this.off = running.onChange(() => this.draw())
  }

  show(): void {
    this.visible = true
    this.draw()
  }

  hide(): void {
    this.visible = false
    this.stopTimer()
  }

  dispose(): void {
    this.off()
    this.clear()
  }

  private draw(): void {
    if (!this.visible) return
    const items = this.running.strip(this.key)
    if (items.length === 0) {
      this.clear()
      return
    }
    if (this.root === undefined) this.build()
    const now = Date.now()
    const head = headline(items, now)
    set(this.count, head.count)
    set(this.first, head.title)
    this.line.title = head.count + head.title // all of it on hover: the title is cut in a narrow pane
    set(this.age, `, ${head.time}`)
    const keep = new Set(items.map(i => i.id))
    for (const [id, row] of this.rows) {
      if (keep.has(id)) continue
      // A row that goes takes the keyboard with it: it goes back to the strip's line.
      if (row.li.contains(row.li.ownerDocument.activeElement)) this.summary.focus()
      row.li.remove()
      this.rows.delete(id)
    }
    items.forEach((item, at) => {
      const row = this.rows.get(item.id) ?? this.newRow(item)
      // eslint-disable-next-line security/detect-object-injection -- security-ok: at is an index of our own list
      const there = this.list.children[at]
      if (there !== row.li) this.list.insertBefore(row.li, there ?? null)
      this.fill(row, item, now)
    })
    // Only while a time runs, or a finished one is about to leave.
    if (items.some(i => isGoing(i) || (i.state !== 'failed' && i.cut !== true))) this.startTimer()
    else this.stopTimer()
  }

  private build(): void {
    const root = this.slot.createEl('details', { cls: 'lgc-run' })
    this.summary = root.createEl('summary')
    const words = this.summary.createSpan({ cls: 'lgc-run-words' })
    this.line = words.createSpan({ cls: 'lgc-run-line', attr: { 'aria-live': 'polite' } })
    this.count = this.line.createSpan({ cls: 'lgc-run-count' })
    this.first = this.line.createSpan({ cls: 'lgc-run-first' })
    this.age = words.createSpan({ cls: 'lgc-run-age' })
    this.list = root.createEl('ul', { cls: 'lgc-run-list', attr: { 'aria-label': 'What this chat started' } })
    this.root = root
  }

  private clear(): void {
    this.stopTimer()
    this.root?.remove()
    this.root = undefined
    this.rows.clear()
  }

  private startTimer(): void {
    this.timer ??= window.setInterval(() => {
      // A folded sidebar shows nothing: show() starts the time again.
      if (this.slot.isShown()) this.draw()
      else this.stopTimer()
    }, TICK_MS)
  }

  private stopTimer(): void {
    window.clearInterval(this.timer)
    this.timer = undefined
  }

  private newRow(item: WorkItem): RowEls {
    const li = createEl('li', { cls: 'lgc-run-row' })
    const head = li.createDiv({ cls: 'lgc-run-head' })
    const kind = head.createSpan({ cls: 'lgc-run-kind lean-gate-muted' })
    const title = head.createSpan({ cls: 'lgc-run-title' })
    const meta = li.createDiv({ cls: 'lgc-run-meta' })
    const state = meta.createSpan({ cls: 'lgc-chat-status' })
    const time = meta.createSpan({ cls: 'lgc-run-time lean-gate-muted' })
    const buttons = meta.createSpan({ cls: 'lgc-run-actions' })
    const note = li.createDiv({ cls: 'lgc-run-note lean-gate-muted' })
    const row: RowEls = { li, item, kind, title, state, time, buttons, note, shown: '' }
    this.rows.set(item.id, row)
    return row
  }

  private fill(row: RowEls, item: WorkItem, now: number): void {
    row.item = item
    set(row.kind, KIND_WORDS[item.kind])
    set(row.title, item.title)
    row.title.title = item.title
    set(row.state, stateWords(item))
    row.state.className = `lgc-chat-status ${statusOf(item.state).cls}`
    set(row.time, timeOf(item, now))
    set(row.note, howToStop(item))
    this.buttons(row)
    // An open output follows the command while it runs.
    if (row.out !== undefined && isGoing(item)) void this.load(row)
  }

  private buttons(row: RowEls): void {
    const item = row.item
    const openable = item.side !== undefined || item.card !== undefined || item.run?.tab === true || hasOutput(item)
    const stoppable = canStop(item)
    const dismissable = !isGoing(item) && (item.state === 'failed' || item.cut === true)
    const want = [openable, stoppable, dismissable, item.title].join()
    if (want === row.shown) return
    row.shown = want
    row.buttons.empty()
    const about = `${KIND_WORDS[item.kind]} ${item.title}`
    if (openable) {
      const b = this.button(row.buttons, 'Open', about, () => this.openOne(row, b))
      if (hasOutput(item)) b.setAttribute('aria-expanded', String(row.out !== undefined))
    }
    if (stoppable) this.button(row.buttons, 'Stop', about, () => this.running.stop(this.key, row.item))
    if (dismissable) this.button(row.buttons, 'Dismiss', about, () => this.running.dismiss(this.key, row.item.id))
  }

  private button(parent: HTMLElement, label: string, about: string, click: () => unknown): HTMLButtonElement {
    const b = parent.createEl('button', { text: label, attr: { type: 'button', 'aria-label': `${label} ${about}` } })
    b.addEventListener('click', () => {
      void (async () => {
        await click()
      })().catch(error => new Notice(plain(error)))
    })
    return b
  }

  private async openOne(row: RowEls, button: HTMLButtonElement): Promise<void> {
    if (!hasOutput(row.item)) return this.running.open(this.key, row.item)
    if (row.out !== undefined) {
      row.out.remove()
      row.out = undefined
    } else {
      row.out = row.li.createEl('pre', { cls: 'lgc-chat-detail lgc-run-out', text: 'Reading...', attr: { tabindex: 0 } })
      await this.load(row)
    }
    button.setAttribute('aria-expanded', String(row.out !== undefined))
  }

  private async load(row: RowEls): Promise<void> {
    const out = row.out
    if (out === undefined) return
    const text = await outputWords(this.running, this.key, row.item)
    if (out.textContent === text) return
    set(out, text)
    out.scrollTop = out.scrollHeight
  }
}
