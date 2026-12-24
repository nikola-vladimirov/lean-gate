// The chat list that slides over the conversation (E11): the chats open in the pane and the saved sessions grouped by project, a mark on
// the ones that work or wait for the owner, side sessions under the chat that started them, search, and today's spend and limits.
// Sessions of the Claude app are read only: they can be resumed, not renamed or archived. Titles and folders are data from outside, so
// they are drawn as text only.
import { Menu, Modal, setIcon, type App } from 'obsidian'
import type { ChatHost, Conversations, Limit, Limits, SessionRow } from './chat-types'
import { asOf, plain, until } from './chat-view-parts'
import { money } from './ledger'
import { chatGroups, folderName, relativeTime, shortTitle, type ListEntry } from './sessions'

export interface ListActions {
  pick(entry: ListEntry): void
  newChat(): void
  close(): void // the list asks to be put away (Escape, its close button, a click outside)
  changed?(): void // a chat was renamed or archived, so the title bar draws again
  current?(): string | undefined // the key of the chat on screen
}

const TICK_MS = 30_000
// What a click may land on without putting the list away: its own button, and the windows and menus that float over the pane.
const KEEP = '.lg-list-toggle, .menu, .modal-container, .suggestion-container, .notice'

class RenameModal extends Modal {
  private answered = false

  constructor(app: App, private readonly current: string, private readonly done: (title: string | undefined) => void) {
    super(app)
  }

  override onOpen(): void {
    const { contentEl } = this
    contentEl.createEl('h3', { text: 'Rename chat' })
    contentEl.createEl('label', { text: 'Title', attr: { for: 'lg-rename-title' } })
    const input = contentEl.createEl('input', { type: 'text', value: this.current, attr: { id: 'lg-rename-title' } })
    const actions = contentEl.createDiv({ cls: 'lg-modal-actions' })
    const save = actions.createEl('button', { text: 'Save', cls: 'mod-cta' })
    save.addEventListener('click', () => {
      const title = input.value.trim()
      if (title === '') return
      this.answered = true
      this.done(title)
      this.close()
    })
    const cancel = actions.createEl('button', { text: 'Cancel' })
    cancel.addEventListener('click', () => this.close())
    input.addEventListener('keydown', e => {
      if (e.key === 'Enter') save.click()
    })
    input.focus()
    input.select()
  }

  override onClose(): void {
    this.contentEl.empty()
    if (!this.answered) this.done(undefined)
  }
}

export class ChatList {
  readonly el: HTMLElement
  private readonly search: HTMLInputElement
  private readonly noteEl: HTMLElement
  private readonly body: HTMLElement
  private readonly todayEl: HTMLElement
  private readonly limitsEl: HTMLElement
  private rows: SessionRow[] = []
  private query = ''
  private archived = false
  private turn = 0
  private frame = 0
  private countdowns: { el: HTMLElement; resetsAt: number }[] = []
  private asOfEl: HTMLElement | undefined
  private limits: Limits | undefined
  // What is listened to while the list is out.
  private release: (() => void)[] = []
  private readonly offLimits: () => void

  constructor(
    private readonly app: App,
    private readonly host: ChatHost,
    parent: HTMLElement,
    private readonly on: ListActions,
    private readonly chats: () => Conversations | undefined = () => host.conversations(),
  ) {
    this.el = parent.createDiv({ cls: 'lg-list', attr: { role: 'region', 'aria-label': 'Chats' } })
    this.el.addEventListener('keydown', e => this.key(e))
    const head = this.el.createDiv({ cls: 'lg-list-head' })
    head.createEl('h4', { text: 'Chats' })
    this.icon(head, 'plus', 'New chat', () => this.on.newChat())
    this.icon(head, 'x', 'Close the chat list', () => this.on.close())
    this.search = this.el.createEl('input', { cls: 'lg-list-search', type: 'search', placeholder: 'Search chats', attr: { 'aria-label': 'Search chats' } })
    this.search.addEventListener('input', () => {
      this.query = this.search.value
      this.draw()
    })
    const scroll = this.el.createDiv({ cls: 'lg-list-scroll' })
    this.noteEl = scroll.createDiv({ cls: 'lg-list-note', attr: { role: 'status', 'aria-live': 'polite' } })
    this.body = scroll.createDiv()
    const toggle = scroll.createEl('label', { cls: 'lg-list-archived' })
    const box = toggle.createEl('input', { type: 'checkbox' })
    box.addEventListener('change', () => {
      this.archived = box.checked
      this.draw()
    })
    toggle.createSpan({ text: 'Show archived' })
    const foot = this.el.createDiv({ cls: 'lg-list-foot' })
    this.limitsEl = foot.createDiv()
    this.todayEl = foot.createDiv()
    this.offLimits = host.onLimits(l => this.setLimits(l))
  }

  // Shows or hides it. Shown, it reads the saved sessions again and puts the cursor in the search field.
  setOpen(open: boolean): void {
    for (const stop of this.release.splice(0)) stop()
    this.el.toggleClass('is-open', open)
    if (!open) return
    const doc = this.el.ownerDocument
    // instanceOf, not instanceof: the elements of a popped-out pane belong to that window.
    const outside = (e: PointerEvent): void => {
      const t = e.target as Node | null
      if (t !== null && !this.el.contains(t) && !(t.instanceOf(Element) && t.closest(KEEP) !== null)) this.on.close()
    }
    doc.addEventListener('pointerdown', outside, true)
    const timer = window.setInterval(() => this.tick(), TICK_MS)
    const offChats = this.chats()?.onChange(() => this.later())
    this.release = [() => doc.removeEventListener('pointerdown', outside, true), () => window.clearInterval(timer), () => offChats?.()]
    this.query = ''
    this.search.value = ''
    void this.refresh()
    this.search.focus({ preventScroll: true })
  }

  dispose(): void {
    this.setOpen(false)
    window.clearTimeout(this.frame)
    this.frame = 0
    this.offLimits()
    this.turn++
  }

  // The open chats are drawn at once; the saved sessions when the agents and the app's records have answered.
  async refresh(): Promise<void> {
    const turn = ++this.turn
    this.draw()
    this.drawToday()
    this.setLimits(this.host.limits())
    if (this.rows.length === 0) this.say('Loading saved chats.')
    try {
      const rows = await this.host.sessions()
      if (turn !== this.turn) return
      this.rows = rows
      this.say('')
      this.draw()
    } catch (error) {
      if (turn === this.turn) this.say(plain(error), true)
    }
  }

  // ---- Drawing

  // One redraw for a burst of changes. A timer, not an animation frame: a popped-out pane must not wait on a hidden main window.
  private later(): void {
    if (this.frame !== 0) return
    this.frame = window.setTimeout(() => {
      this.frame = 0
      this.draw()
    }, 30)
  }

  private draw(): void {
    const focused = this.el.ownerDocument.activeElement
    const held = focused !== null && focused.instanceOf(HTMLElement) && this.body.contains(focused) ? { chat: focused.dataset.chat, menu: focused.dataset.menu } : undefined
    const names = new Map(this.host.agents().map(a => [a.id, a.name]))
    const groups = chatGroups(this.rows, this.chats()?.list() ?? [], { query: this.query, archived: this.archived, names })
    this.body.empty()
    if (groups.length === 0) this.body.createDiv({ cls: 'lean-gate-muted', text: this.query === '' ? 'No chats yet.' : 'No chat matches.' })
    for (const group of groups) {
      const section = this.body.createDiv({ cls: 'lg-list-group' })
      section.createEl('h5', { cls: 'lg-list-project', text: folderName(group.cwd), attr: { title: group.cwd } })
      const ul = section.createEl('ul', { cls: 'lg-list-rows' })
      for (const entry of group.entries) this.row(ul, entry, group.cwd, names)
    }
    // Drawing again must not throw the keyboard out of the list.
    if (held === undefined) return
    const same = Array.from(this.body.querySelectorAll<HTMLElement>('button')).find(b => (held.chat === undefined ? b.dataset.menu === held.menu : b.dataset.chat === held.chat))
    ;(same ?? this.search).focus({ preventScroll: true })
  }

  private row(ul: HTMLElement, e: ListEntry, project: string, names: ReadonlyMap<string, string>): void {
    const li = ul.createEl('li', { cls: 'lg-row' })
    const line = li.createDiv({ cls: 'lg-row-line' })
    const main = line.createEl('button', { cls: 'lg-row-main', attr: { 'data-chat': e.id } })
    if (e.key !== undefined && e.key === this.on.current?.()) main.setAttribute('aria-current', 'true')
    main.createSpan({ cls: 'lg-row-title', text: shortTitle(e.title), attr: { title: e.title } })
    const meta = main.createSpan({ cls: 'lg-row-meta' })
    const mark = markOf(e)
    if (mark !== undefined) meta.createSpan({ cls: `lg-mark is-${mark.kind}`, text: mark.text })
    meta.createSpan({ text: names.get(e.agent) ?? e.agent })
    meta.createSpan({ text: relativeTime(e.lastActivity, Date.now()) })
    if (e.cwd !== project) meta.createSpan({ text: folderName(e.cwd), attr: { title: e.cwd } })
    if (e.row?.fromApp === true) meta.createSpan({ cls: 'lg-mark', text: 'app' })
    main.addEventListener('click', () => this.run(() => this.pick(e)))
    // Close is for an open chat; Rename and Archive change this plugin's own record, so only a session it started has them.
    if (e.key !== undefined || e.row?.own === true) {
      const more = this.icon(line, 'more-horizontal', `Menu for ${e.title}`, () => this.menu(e, more))
      more.addClass('lg-row-menu')
      more.dataset.menu = e.id
    }
    if (e.sides.length === 0) return
    const sides = li.createEl('ul', { cls: 'lg-list-rows lg-list-sides', attr: { 'aria-label': `Side sessions of ${e.title}` } })
    for (const side of e.sides) this.row(sides, side, e.cwd, names)
  }

  private drawToday(): void {
    this.todayEl.empty()
    const lines = this.host.agents().flatMap(a =>
      a.pools.flatMap(pool => {
        const usd = this.host.todayUsd(a.id, pool)
        return usd > 0 ? [`${a.name} (${pool === 'api' ? 'API' : 'Account'}): ${money(usd)}`] : []
      }),
    )
    if (lines.length === 0) return
    this.todayEl.createDiv({ cls: 'lg-list-label', text: 'Today' })
    const ul = this.todayEl.createEl('ul', { cls: 'lg-list-today' })
    for (const text of lines) ul.createEl('li', { text })
  }

  private setLimits(l: Limits | undefined): void {
    this.limits = l
    this.limitsEl.empty()
    this.countdowns = []
    this.asOfEl = undefined
    if (l === undefined || (l.fiveHour === undefined && l.sevenDay === undefined)) return
    const box = this.limitsEl.createDiv({ cls: 'lgc-limits' })
    this.bar(box, '5-hour', l.fiveHour)
    this.bar(box, '7-day', l.sevenDay)
    this.asOfEl = this.limitsEl.createDiv({ cls: 'lean-gate-muted lgc-limits-asof', text: asOf(l.at, Date.now()) })
  }

  // The same markup as the bars of a chat, so one set of rules serves both.
  private bar(box: HTMLElement, label: string, limit: Limit | undefined): void {
    if (limit === undefined) return
    const used = Number.isFinite(limit.used) ? Math.min(1, Math.max(0, limit.used)) : 0
    const pct = Math.round(used * 100)
    const row = box.createDiv({ cls: 'lgc-limit' })
    const head = row.createDiv({ cls: 'lgc-limit-head' })
    head.createSpan({ text: label })
    head.createSpan({ cls: 'lgc-limit-pct', text: `${pct}%` })
    const track = row.createDiv({ cls: 'lgc-limit-bar' })
    const fill = track.createDiv({
      cls: used >= 0.95 ? 'lgc-limit-fill is-full' : used >= 0.8 ? 'lgc-limit-fill is-warn' : 'lgc-limit-fill',
      attr: { role: 'progressbar', 'aria-label': `${label} limit used`, 'aria-valuenow': pct, 'aria-valuemin': 0, 'aria-valuemax': 100 },
    })
    fill.style.width = `${pct}%`
    const text = until(limit.resetsAt, Date.now())
    if (text !== '') this.countdowns.push({ el: row.createDiv({ cls: 'lgc-limit-reset', text }), resetsAt: limit.resetsAt })
  }

  private tick(): void {
    const now = Date.now()
    for (const c of this.countdowns) c.el.setText(until(c.resetsAt, now))
    if (this.asOfEl !== undefined && this.limits !== undefined) this.asOfEl.setText(asOf(this.limits.at, now))
  }

  // ---- What a row does

  private async pick(e: ListEntry): Promise<void> {
    if (e.key === undefined && e.row?.recentInApp === true) {
      const yes = await this.host.confirm({ title: 'Resume this session?', lines: ['This session was active in the Claude app under 2 minutes ago. Resuming it here while it is open there can break its history.'], yes: 'Resume anyway' })
      if (!yes) return
    }
    this.on.pick(e)
  }

  private menu(e: ListEntry, button: HTMLElement): void {
    const menu = new Menu()
    if (e.key !== undefined) menu.addItem(i => i.setTitle('Close chat').setIcon('x').onClick(() => this.run(async () => { await this.closeChat(e) })))
    const row = e.row
    if (row?.own === true) {
      menu.addItem(i => i.setTitle('Rename').setIcon('pencil').onClick(() => this.rename(row)))
      menu.addItem(i => i.setTitle('Archive').setIcon('archive').onClick(() => this.run(() => this.archive(e, row))))
    }
    const at = button.getBoundingClientRect()
    menu.showAtPosition({ x: at.left, y: at.bottom })
  }

  // False when the owner keeps a chat that is still working, or that would lose something: what runs in its background, or queued
  // messages that cannot be kept.
  private async closeChat(e: ListEntry): Promise<boolean> {
    if (e.key === undefined) return true
    const working = e.state === 'working' || e.state === 'needs-you'
    const lost = this.chats()?.get(e.key)?.closing() ?? []
    const keep =
      lost.length > 0
        ? !(await this.host.confirm({ title: 'Close this chat?', lines: [`Closing "${e.title}" would lose:`, ...lost, ...(working ? ['The agent is also still working.'] : [])], yes: this.host.running.closing(e.key).length > 0 ? 'Stop them and close' : 'Close anyway', no: 'Keep the chat open' }))
        : working && !(await this.host.confirm({ title: 'End this working chat?', lines: [`"${e.title}" is still working. Closing it stops the agent.`], yes: 'End it' }))
    if (keep) return false
    this.chats()?.closeChat(e.key)
    // Its saved session takes its place in the list.
    void this.refresh()
    return true
  }

  private rename(row: SessionRow): void {
    new RenameModal(this.app, row.title, title => {
      if (title === undefined) return
      this.host.renameSession(row.id, title)
      this.on.changed?.()
      void this.refresh()
    }).open()
  }

  // Archiving puts the chat away, so it also ends it when it is open.
  private async archive(e: ListEntry, row: SessionRow): Promise<void> {
    if (!(await this.closeChat(e))) return
    this.host.archiveSession(row.id)
    this.on.changed?.()
    await this.refresh()
  }

  // ---- Keyboard: Escape puts the list away; the arrows walk the chats, up from the first one to the search field

  private key(e: KeyboardEvent): void {
    if (e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      this.on.close()
      return
    }
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
    const chats = Array.from(this.body.querySelectorAll<HTMLElement>('.lg-row-main'))
    const at = chats.indexOf(e.target as HTMLElement)
    if (at < 0 && e.target !== this.search) return
    e.preventDefault()
    const next = e.key === 'ArrowDown' ? chats[at + 1] : at === 0 ? this.search : chats[at - 1]
    next?.focus()
  }

  // ---- Small helpers

  private icon(parent: HTMLElement, name: string, label: string, click: () => void): HTMLButtonElement {
    const b = parent.createEl('button', { cls: 'clickable-icon', attr: { 'aria-label': label } })
    setIcon(b, name)
    b.addEventListener('click', click)
    return b
  }

  private run(work: () => Promise<void>): void {
    void work().catch(error => this.say(plain(error), true))
  }

  private say(text: string, bad = false): void {
    this.noteEl.setText(text)
    this.noteEl.toggleClass('is-error', bad)
  }
}

// The word a row is marked with (never colour alone).
function markOf(e: ListEntry): { kind: 'needs' | 'working' | 'open' | 'ended' | 'live'; text: string } | undefined {
  if (e.state === 'needs-you') return { kind: 'needs', text: 'Needs you' }
  if (e.state === 'working') return { kind: 'working', text: 'Working' }
  if (e.state === 'ended') return { kind: 'ended', text: 'Ended' }
  if (e.key !== undefined) return { kind: 'open', text: 'Open' }
  return e.row?.live === true ? { kind: 'live', text: 'live' } : undefined
}
