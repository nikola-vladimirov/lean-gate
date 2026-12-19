import { ItemView, Menu, Modal, Notice, type App, type WorkspaceLeaf } from 'obsidian'
import type { ChatHost, Limit, Limits, SessionRow } from './chat-types'
import { asOf, until } from './chat-view-parts'
import { money } from './ledger'
import { folderName, relativeTime } from './sessions'

export const SESSIONS_VIEW = 'lean-gate-sessions'

const plain = (error: unknown): string => (error instanceof Error ? error.message : 'Something went wrong.')

function action(parent: HTMLElement, label: string, click: () => void | Promise<void>, primary = false): HTMLButtonElement {
  const b = parent.createEl('button', { text: label, ...(primary ? { cls: 'mod-cta' } : {}) })
  b.addEventListener('click', () => {
    if (b.disabled) return
    b.disabled = true
    void (async () => {
      try {
        await click()
      } catch (error) {
        new Notice(plain(error))
      } finally {
        b.disabled = false
      }
    })()
  })
  return b
}

class ConfirmModal extends Modal {
  private answered = false

  constructor(app: App, private readonly done: (yes: boolean) => void) {
    super(app)
  }

  override onOpen(): void {
    const { contentEl } = this
    contentEl.createEl('h3', { text: 'Resume this session?' })
    contentEl.createEl('p', { text: 'This session was active in the Claude app under 2 minutes ago. Resuming it here while it is open there can break its history. Resume anyway?' })
    const actions = contentEl.createDiv({ cls: 'lgc-modal-actions' })
    const yes = actions.createEl('button', { text: 'Resume', cls: 'mod-cta' })
    yes.addEventListener('click', () => {
      this.answered = true
      this.done(true)
      this.close()
    })
    const no = actions.createEl('button', { text: 'Cancel' })
    no.addEventListener('click', () => this.close())
    no.focus()
  }

  override onClose(): void {
    this.contentEl.empty()
    if (!this.answered) this.done(false)
  }
}

class RenameModal extends Modal {
  private answered = false

  constructor(app: App, private readonly current: string, private readonly done: (title: string | undefined) => void) {
    super(app)
  }

  override onOpen(): void {
    const { contentEl } = this
    contentEl.createEl('h3', { text: 'Rename session' })
    contentEl.createEl('label', { text: 'Title', attr: { for: 'lgc-rename-title' } })
    const input = contentEl.createEl('input', { type: 'text', value: this.current, attr: { id: 'lgc-rename-title' } })
    const actions = contentEl.createDiv({ cls: 'lgc-modal-actions' })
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

export class SessionsView extends ItemView {
  private readonly host: ChatHost
  private turn = 0
  private interval: number | undefined
  private offLimits: (() => void) | undefined
  private showArchived = false
  private limits: Limits | undefined
  private countdowns: { el: HTMLElement; resetsAt: number }[] = []
  private asOfEl: HTMLElement | undefined
  private note: HTMLElement = createDiv()
  private limitsEl: HTMLElement = createDiv()
  private body: HTMLElement = createDiv()

  constructor(leaf: WorkspaceLeaf, host: ChatHost) {
    super(leaf)
    this.host = host
  }

  getViewType(): string {
    return SESSIONS_VIEW
  }

  getDisplayText(): string {
    return 'Sessions'
  }

  override getIcon(): string {
    return 'message-square'
  }

  override async onOpen(): Promise<void> {
    const root = this.contentEl
    root.empty()
    root.addClass('lgc-sessions-pane')
    const head = root.createDiv({ cls: 'lgc-head' })
    head.createEl('h4', { text: 'Sessions' })
    const actions = head.createDiv({ cls: 'lgc-head-actions' })
    action(actions, 'New chat', () => this.host.openChat({}), true)
    action(actions, 'Refresh', () => this.refresh())
    this.note = root.createDiv({ cls: 'lgc-note', attr: { role: 'status', 'aria-live': 'polite' } })
    this.limitsEl = root.createDiv({ cls: 'lgc-limits-wrap' })
    this.body = root.createDiv({ cls: 'lgc-body' })
    this.offLimits = this.host.onLimits(l => {
      this.limits = l
      this.renderLimits()
    })
    this.interval = window.setInterval(() => this.tick(), 30_000)
    await this.refresh()
  }

  override async onClose(): Promise<void> {
    this.offLimits?.()
    if (this.interval !== undefined) window.clearInterval(this.interval)
    this.turn++
  }

  private async refresh(): Promise<void> {
    this.limits = this.host.limits()
    this.renderLimits()
    const turn = ++this.turn
    const fresh = createDiv()
    this.say('Loading...')
    try {
      await this.draw(fresh)
      if (turn !== this.turn) return
      this.body.replaceChildren(...Array.from(fresh.childNodes))
      this.say('')
    } catch (error) {
      if (turn === this.turn) this.say(plain(error), true)
    }
  }

  private async draw(into: HTMLElement): Promise<void> {
    const today = into.createDiv({ cls: 'lgc-today' })
    this.drawToday(today)
    const list = into.createDiv({ cls: 'lgc-list' })
    await this.drawList(list)
  }

  private drawToday(parent: HTMLElement): void {
    const rows: string[] = []
    for (const agent of this.host.agents()) {
      for (const pool of agent.pools) {
        const usd = this.host.todayUsd(agent.id, pool)
        if (usd > 0) {
          rows.push(`${agent.name} (${pool === 'api' ? 'API' : 'Account'}): ${money(usd)}`)
        }
      }
    }
    if (rows.length === 0) return
    parent.createEl('h5', { text: 'Today' })
    const list = parent.createEl('ul', { cls: 'lgc-today-list' })
    for (const text of rows) {
      list.createEl('li', { text })
    }
  }

  private async drawList(parent: HTMLElement): Promise<void> {
    let rows: SessionRow[]
    try {
      rows = await this.host.sessions()
    } catch (error) {
      parent.createEl('p', { text: plain(error) })
      return
    }
    const toggle = parent.createDiv({ cls: 'lgc-archived-toggle' })
    const label = toggle.createEl('label')
    const checkbox = label.createEl('input', { type: 'checkbox' })
    checkbox.checked = this.showArchived
    checkbox.addEventListener('change', () => {
      this.showArchived = checkbox.checked
      void this.refresh()
    })
    label.createSpan({ text: 'Show archived' })
    const visible = rows.filter(r => this.showArchived || !r.archived)
    if (visible.length === 0) {
      parent.createEl('p', { text: 'No sessions.' })
      return
    }
    const names = new Map(this.host.agents().map(a => [a.id, a.name]))
    const groups = new Map<string, SessionRow[]>()
    for (const row of visible) {
      const group = groups.get(row.cwd)
      if (group === undefined) groups.set(row.cwd, [row])
      else group.push(row)
    }
    const sorted = Array.from(groups.entries()).sort((a, b) => {
      const aMax = Math.max(...a[1].map(r => r.lastActivity))
      const bMax = Math.max(...b[1].map(r => r.lastActivity))
      return bMax - aMax
    })
    for (const [cwd, group] of sorted) {
      group.sort((a, b) => b.lastActivity - a.lastActivity)
      const section = parent.createDiv({ cls: 'lgc-group' })
      const heading = section.createEl('h5', { cls: 'lgc-group-heading', text: folderName(cwd) })
      heading.title = cwd
      const ul = section.createEl('ul', { cls: 'lgc-session-list' })
      for (const row of group) {
        this.drawRow(ul, row, names)
      }
    }
  }

  private drawRow(ul: HTMLElement, row: SessionRow, names: Map<string, string>): void {
    const li = ul.createEl('li', { cls: 'lgc-session' })
    const main = li.createEl('button', { cls: 'lgc-session-button' })
    main.addEventListener('click', () => {
      void this.resumeRow(row)
    })
    main.createDiv({ cls: 'lgc-session-title', text: row.title })
    const meta = main.createDiv({ cls: 'lgc-session-meta' })
    meta.createSpan({ cls: 'lgc-session-agent', text: names.get(row.agent) ?? row.agent })
    meta.createSpan({ cls: 'lgc-session-time', text: relativeTime(row.lastActivity, Date.now()) })
    if (row.live) {
      const dot = meta.createSpan({ cls: 'lgc-live-dot', attr: { 'aria-label': 'live' } })
      dot.title = 'live'
    }
    if (row.fromApp) {
      meta.createSpan({ cls: 'lgc-app-tag', text: 'app' })
    }
    // Rename and Archive change this plugin's own record, so only a session it started has them.
    if (row.own) {
      const menuBtn = li.createEl('button', { cls: 'lgc-session-menu', attr: { 'aria-label': 'Session menu' } })
      menuBtn.setText('...')
      menuBtn.addEventListener('click', () => {
        this.showMenu(row, menuBtn)
      })
    }
  }

  private showMenu(row: SessionRow, button: HTMLElement): void {
    const menu = new Menu()
    menu.addItem(item => item.setTitle('Rename').onClick(() => {
      this.rename(row)
    }))
    menu.addItem(item => item.setTitle('Archive').onClick(() => {
      this.host.archiveSession(row.id)
      void this.refresh()
    }))
    const rect = button.getBoundingClientRect()
    menu.showAtPosition({ x: rect.left, y: rect.bottom })
  }

  private rename(row: SessionRow): void {
    new RenameModal(this.app, row.title, title => {
      if (title !== undefined && title !== '') {
        this.host.renameSession(row.id, title)
        void this.refresh()
      }
    }).open()
  }

  // Not named open: Obsidian calls a view's open(containerEl) to attach it and run onOpen.
  private async resumeRow(row: SessionRow): Promise<void> {
    if (row.recentInApp) {
      const yes = await new Promise<boolean>(resolve => {
        new ConfirmModal(this.app, resolve).open()
      })
      if (!yes) return
    }
    try {
      await this.host.openChat({ agentId: row.agent, cwd: row.cwd, resume: row.id })
    } catch (error) {
      new Notice(plain(error))
    }
  }

  private renderLimits(): void {
    const fresh = createDiv()
    const countdowns: { el: HTMLElement; resetsAt: number }[] = []
    const limits = this.limits
    this.asOfEl = undefined
    if (limits !== undefined && (limits.fiveHour !== undefined || limits.sevenDay !== undefined)) {
      const bar = fresh.createDiv({ cls: 'lgc-limits' })
      this.drawLimits(bar, limits, countdowns)
      // Limits kept from an earlier report say when they were read, as in the chat pane.
      this.asOfEl = fresh.createDiv({ cls: 'lean-gate-muted lgc-limits-asof', text: asOf(limits.at, Date.now()) })
    }
    this.limitsEl.replaceChildren(...Array.from(fresh.childNodes))
    this.countdowns = countdowns
  }

  private drawLimits(parent: HTMLElement, limits: Limits, countdowns: { el: HTMLElement; resetsAt: number }[]): void {
    const add = (label: string, limit: Limit | undefined): void => {
      if (limit === undefined) return
      const row = parent.createDiv({ cls: 'lgc-limit' })
      const head = row.createDiv({ cls: 'lgc-limit-head' })
      head.createSpan({ text: label })
      const pct = Math.round(limit.used * 100)
      head.createSpan({ cls: 'lgc-limit-pct', text: `${pct}%` })
      const bar = row.createDiv({ cls: 'lgc-limit-bar' })
      const fill = bar.createDiv({ cls: 'lgc-limit-fill' })
      fill.style.width = `${Math.min(100, Math.max(0, limit.used * 100))}%`
      fill.setAttribute('role', 'progressbar')
      fill.setAttribute('aria-valuenow', String(pct))
      fill.setAttribute('aria-valuemin', '0')
      fill.setAttribute('aria-valuemax', '100')
      // The same words as the chat pane: no countdown when the agent gave no reset time.
      const text = until(limit.resetsAt, Date.now())
      if (text === '') return
      countdowns.push({ el: row.createDiv({ cls: 'lgc-limit-reset', text }), resetsAt: limit.resetsAt })
    }
    add('5-hour', limits.fiveHour)
    add('7-day', limits.sevenDay)
  }

  private tick(): void {
    const now = Date.now()
    for (const c of this.countdowns) {
      c.el.setText(until(c.resetsAt, now))
    }
    if (this.asOfEl !== undefined && this.limits !== undefined) this.asOfEl.setText(asOf(this.limits.at, now))
  }

  private say(text: string, bad = false): void {
    this.note.setText(text)
    this.note.toggleClass('is-error', bad)
  }
}
