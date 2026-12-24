// The one lean-gate pane: tabs Home, Projects, Work, Settings and Health. Each tab is a list of parts that load and redraw on
// their own, so a slow command never holds up the rest, and a change on disk redraws only what it touches without losing what is
// being typed (home-ui.ts swap). The old panes' view types stay registered and open this one on their tab.
/* eslint-disable security/detect-object-injection -- security-ok: keys are role, rule, level and settings names from fixed lists, or array indexes */
import { ItemView, Notice, TFile, setIcon, type TAbstractFile, type ViewStateResult, type WorkspaceLeaf } from 'obsidian'
import { armRows } from './arm'
import { CHAT_VIEW, ChatView, SESSIONS_VIEW } from './chat-view'
import { tidyPanes, type PaneAt } from './home-model'
import type { default as LeanGatePlugin } from './main'
import { HOME_PARTS } from './home-home'
import { HEALTH_PARTS } from './home-health'
import { PROJECT_PARTS } from './home-projects'
import { WORK_PARTS } from './home-work'
import { SETTINGS_PARTS } from './settings-tab'
import { forgetFailures, plain, swap } from './home-ui'

export const HOME_VIEW = 'lean-gate-home'
export const TAB_IDS = ['home', 'projects', 'work', 'settings', 'health'] as const
export type HomeTab = (typeof TAB_IDS)[number]
const TAB_NAMES: Record<HomeTab, string> = { home: 'Home', projects: 'Projects', work: 'Work', settings: 'Settings', health: 'Health' }
export const isTab = (v: unknown): v is HomeTab => typeof v === 'string' && (TAB_IDS as readonly string[]).includes(v)

// One part of a tab. watch: the vault paths whose changes redraw it; follows: also redrawn on these events.
export interface Part {
  key: string
  title?: string
  draw: (into: HTMLElement, view: HomeView) => Promise<void> | void
  watch?: (path: string) => boolean
  follows?: readonly ('open-note' | 'chats' | 'limits')[]
  wait?: number // how long a change waits before the redraw (400 ms)
  loading?: string // what is said until the first draw is there
}

// What the tabs keep while the pane is open; a redraw reads it back.
export interface HomeState {
  declining: string // the request whose decline box is open
  query: string // the Settings search
  project: string // the project whose settings Settings shows open
  scroll: string // the part or control to scroll to after the next draw
  focus: string // the control to focus after the next draw
  drafts: Map<string, { base: string; text: string }> // RULES.md and PROJECTS.md as typed, until saved or discarded
}

const PARTS: Record<HomeTab, Part[]> = { home: HOME_PARTS, projects: PROJECT_PARTS, work: WORK_PARTS, settings: SETTINGS_PARTS, health: HEALTH_PARTS }
const WAIT_MS = 400

export class HomeView extends ItemView {
  tab: HomeTab = 'home'
  readonly state: HomeState = { declining: '', query: '', project: '', scroll: '', focus: '', drafts: new Map() }
  // Countdowns and ages keep their words current: a part that shows them sets its tick here under its key.
  readonly ticks = new Map<string, () => void>()
  private tabs = new Map<HomeTab, HTMLElement>()
  private panel: HTMLElement = createDiv()
  private bodies = new Map<string, HTMLElement>()
  private turns = new Map<string, number>()
  private timers = new Map<string, number>()
  private stops: (() => void)[] = []
  private drawn: HomeTab | undefined

  constructor(
    leaf: WorkspaceLeaf,
    readonly plugin: LeanGatePlugin,
  ) {
    super(leaf)
  }

  getViewType(): string {
    return HOME_VIEW
  }

  getDisplayText(): string {
    return 'lean-gate'
  }

  override getIcon(): string {
    return 'inbox'
  }

  override getState(): Record<string, unknown> {
    return { ...super.getState(), tab: this.tab }
  }

  override async setState(state: unknown, result: ViewStateResult): Promise<void> {
    const tab: unknown = typeof state === 'object' && state !== null ? (state as { tab?: unknown }).tab : undefined
    await super.setState(state, result)
    if (isTab(tab) && tab !== this.tab) this.show(tab)
  }

  override async onOpen(): Promise<void> {
    const root = this.contentEl
    root.empty()
    root.addClass('lg-home')
    const bar = root.createDiv({ cls: 'lg-bar' })
    const tablist = bar.createDiv({ cls: 'lg-tabs', attr: { role: 'tablist', 'aria-label': 'lean-gate' } })
    for (const id of TAB_IDS) {
      const b = tablist.createEl('button', { cls: 'lg-tab', text: TAB_NAMES[id], attr: { role: 'tab', id: `lg-tab-${id}`, type: 'button' } })
      b.addEventListener('click', () => this.show(id))
      b.addEventListener('keydown', e => this.tabKey(e, id))
      this.tabs.set(id, b)
    }
    const again = bar.createEl('button', { cls: 'lg-refresh clickable-icon', attr: { type: 'button', 'aria-label': 'Refresh' } })
    setIcon(again, 'refresh-cw')
    again.addEventListener('click', () => this.redraw())
    this.panel = root.createDiv({ cls: 'lg-panel', attr: { role: 'tabpanel', tabindex: '0' } })
    // Approve and Decline of a request wait like a card of the chat does (arm.ts).
    this.stops.push(armRows(root, '.lg-request .lg-actions', '.lg-request'))

    this.stops.push(this.plugin.onChange(() => this.redraw()))
    const { vault, workspace } = this.app
    const touched = (file: TAbstractFile, old?: string): void => this.onFile(old === undefined ? [file.path] : [file.path, old])
    this.registerEvent(vault.on('create', f => touched(f)))
    this.registerEvent(vault.on('delete', f => touched(f)))
    this.registerEvent(vault.on('rename', (f, old) => touched(f, old)))
    this.registerEvent(vault.on('modify', f => (f instanceof TFile ? touched(f) : undefined)))
    this.registerEvent(workspace.on('file-open', () => this.follow('open-note')))
    this.registerEvent(workspace.on('active-leaf-change', () => this.follow('open-note')))
    this.stops.push(this.plugin.chatHost.onLimits(() => this.follow('limits')))
    this.registerInterval(window.setInterval(() => this.ticks.forEach(t => t()), 30_000))
    this.redraw()
  }

  override async onClose(): Promise<void> {
    for (const stop of this.stops) stop()
    this.stops = []
    for (const timer of this.timers.values()) window.clearTimeout(timer)
    this.timers.clear()
    this.drawn = undefined
    this.bodies.clear()
    this.ticks.clear()
  }

  // Shows a tab. Another tab starts from nothing; the same one redraws in place.
  show(tab: HomeTab): void {
    this.tab = tab
    this.redraw()
    this.app.workspace.requestSaveLayout()
  }

  // Draws the tab's parts again, keeping the old content until the new is ready.
  redraw(): void {
    if (this.drawn !== this.tab) this.layOut()
    void Promise.all(PARTS[this.tab].map(part => this.fill(part))).then(() => this.wanted())
    this.marks()
  }

  // Draws one part of the shown tab again, after its changes have settled.
  refresh(key: string, wait?: number): void {
    const part = PARTS[this.tab].find(p => p.key === key)
    if (part === undefined) return
    window.clearTimeout(this.timers.get(key))
    this.timers.set(key, window.setTimeout(() => void this.fill(part).then(() => this.wanted()), wait ?? part.wait ?? WAIT_MS))
  }

  // The count of things that wait, next to Home.
  marks(): void {
    const b = this.tabs.get('home')
    if (b === undefined) return
    b.querySelector('.lg-count')?.remove()
    const n = this.plugin.waiting
    if (n > 0) b.createSpan({ cls: 'lg-count', text: String(n), attr: { 'aria-label': `${n} waiting` } })
  }

  private layOut(): void {
    this.drawn = this.tab
    forgetFailures()
    this.ticks.clear()
    this.bodies.clear()
    this.panel.empty()
    this.panel.scrollTop = 0
    this.panel.setAttribute('aria-labelledby', `lg-tab-${this.tab}`)
    for (const [id, b] of this.tabs) {
      const on = id === this.tab
      b.setAttribute('aria-selected', String(on))
      b.setAttribute('tabindex', on ? '0' : '-1')
      b.toggleClass('is-on', on)
    }
    this.contentEl.dataset.tab = this.tab
    for (const part of PARTS[this.tab]) {
      const box = this.panel.createDiv({ cls: 'lg-part', attr: { 'data-part': part.key } })
      if (part.title !== undefined) box.createEl('h3', { cls: 'lg-part-title', text: part.title })
      const body = box.createDiv({ cls: 'lg-part-body' })
      body.createDiv({ cls: 'lg-muted', text: part.loading ?? 'Loading' })
      this.bodies.set(part.key, body)
    }
  }

  // Draws one part again, ending when it is drawn.
  again(key: string): Promise<void> {
    const part = PARTS[this.tab].find(p => p.key === key)
    return part === undefined ? Promise.resolve() : this.fill(part)
  }

  private async fill(part: Part): Promise<void> {
    const tab = this.tab
    const turn = (this.turns.get(part.key) ?? 0) + 1
    this.turns.set(part.key, turn)
    const fresh = createDiv()
    const stale = (): boolean => this.turns.get(part.key) !== turn || this.tab !== tab
    try {
      await part.draw(fresh, this)
      const body = this.bodies.get(part.key)
      if (stale() || body === undefined) return
      swap(body, fresh)
      body.parentElement?.toggleClass('lg-empty', body.childElementCount === 0)
    } catch (error) {
      const body = this.bodies.get(part.key)
      if (stale() || body === undefined) return
      // The old content stays, with what went wrong above it; the next good draw replaces both.
      body.querySelector(':scope > .lg-part-error')?.remove()
      body.prepend(createDiv({ cls: 'lg-error lg-part-error', text: plain(error), attr: { role: 'alert' } }))
    }
  }

  // Scrolls to and focuses what a press asked for, once it is drawn.
  private wanted(): void {
    const find = (key: string): HTMLElement | undefined => Array.from(this.panel.querySelectorAll<HTMLElement>('[data-part], [data-key]')).find(el => el.dataset.part === key || el.dataset.key === key)
    const scroll = this.state.scroll === '' ? undefined : find(this.state.scroll)
    if (scroll !== undefined) {
      this.state.scroll = ''
      scroll.scrollIntoView({ block: 'start' })
    }
    const focus = this.state.focus === '' ? undefined : find(this.state.focus)
    if (focus !== undefined) {
      this.state.focus = ''
      focus.focus()
    }
  }

  private onFile(paths: string[]): void {
    for (const part of PARTS[this.tab]) if (part.watch !== undefined && paths.some(part.watch)) this.refresh(part.key)
  }

  private follow(what: NonNullable<Part['follows']>[number]): void {
    for (const part of PARTS[this.tab]) if (part.follows?.includes(what) === true) this.refresh(part.key)
  }

  // main.ts follows the chat panes; what shows chats draws again.
  chatsChanged(): void {
    this.follow('chats')
  }

  private tabKey(e: KeyboardEvent, at: HomeTab): void {
    const i = TAB_IDS.indexOf(at)
    const next = e.key === 'ArrowRight' ? i + 1 : e.key === 'ArrowLeft' ? i - 1 : e.key === 'Home' ? 0 : e.key === 'End' ? TAB_IDS.length - 1 : undefined
    if (next === undefined) return
    e.preventDefault()
    this.tabs.get(TAB_IDS.at(next % TAB_IDS.length) ?? 'home')?.focus()
  }
}

// The panes of 4.1.0, one per screen, and the tab of the lean-gate pane each stands for.
const OLD = new Map<string, HomeTab>([
  ['lean-gate-projects', 'projects'],
  ['lean-gate-now', 'home'],
  ['lean-gate-running', 'work'],
  ['lean-gate-inspector', 'work'],
  ['lean-gate-providers', 'work'],
  ['lean-gate-health', 'health'],
])

// The old panes of a saved layout are closed for one Home and one chat (home-model.ts says which), as soon as the layout is
// there. Panes of other plugins are never touched.
export function registerOldViews(plugin: LeanGatePlugin): void {
  let turn: Promise<void> = Promise.resolve()
  const tidy = (): void => {
    turn = turn.then(() => tidyLayout(plugin)).catch(error => void new Notice(`lean-gate could not tidy its old panes: ${plain(error)}`))
  }
  for (const type of OLD.keys()) {
    plugin.registerView(type, leaf => {
      // Obsidian calls getViewType inside ItemView's constructor, so the type comes from the closure, not a field.
      class OldPane extends ItemView {
        getViewType(): string {
          return type
        }
        getDisplayText(): string {
          return 'lean-gate'
        }
        override async onOpen(): Promise<void> {
          this.app.workspace.onLayoutReady(() => void window.setTimeout(tidy, 0))
        }
      }
      return new OldPane(leaf)
    })
  }
  // A pane not on screen is not built until it is shown, so it is looked for too.
  plugin.app.workspace.onLayoutReady(tidy)
}

async function tidyLayout(plugin: LeanGatePlugin): Promise<void> {
  const { workspace } = plugin.app
  const leaves: WorkspaceLeaf[] = []
  const panes: PaneAt[] = []
  workspace.iterateAllLeaves(leaf => {
    const { type, state, pinned } = leaf.getViewState()
    // A chats list pane that is built moves itself (chat-view.ts).
    const kind = OLD.has(type) ? 'old' : type === SESSIONS_VIEW && leaf.isDeferred ? 'list' : type === HOME_VIEW ? 'home' : type === CHAT_VIEW ? 'chat' : undefined
    if (kind === undefined) return
    const tab = OLD.get(type) ?? (state as { tab?: unknown } | undefined)?.tab
    leaves.push(leaf)
    const { view } = leaf
    const inUse = view instanceof HomeView ? view.state.drafts.size > 0 : view instanceof ChatView && view.inUse()
    panes.push({ kind, tab: typeof tab === 'string' ? tab : '', pinned: pinned === true, shown: view.containerEl.isShown(), inUse })
  })
  const plan = tidyPanes(panes)
  if (plan === undefined) return
  for (const [keep, view] of [
    [plan.home, { type: HOME_VIEW, state: { tab: plan.home?.tab } }],
    [plan.chat, { type: CHAT_VIEW }],
  ] as const) {
    const leaf = keep === undefined ? undefined : leaves.at(keep.at)
    if (keep === undefined || leaf === undefined) continue
    await leaf.setViewState({ ...view, active: false })
    leaf.setPinned(keep.pinned)
  }
  for (const i of plan.close) leaves.at(i)?.detach()
  for (const i of plan.show) {
    const leaf = leaves.at(i)
    if (leaf !== undefined) await workspace.revealLeaf(leaf)
  }
}
