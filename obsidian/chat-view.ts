// The chat pane (E11): a title bar with the chat list button and New chat, every open chat (one on screen, the others go on behind it)
// and the chat list that slides over them. It keeps the Conversations the host asks for; what a chat does is in conversation.ts.
import { ItemView, Notice, setIcon, type WorkspaceLeaf } from 'obsidian'
import { ChatList } from './chat-list'
import type { ChatHost, ChatInfo, ConversationApi, Conversations, OpenOptions } from './chat-types'
import { plain } from './chat-view-parts'
import { Conversation } from './conversation'
import { waitBar } from './dock'
import { chatTitle, needsOwner, shortTitle, type ListEntry } from './sessions'

export const CHAT_VIEW = 'lean-gate-chat'
export const SESSIONS_VIEW = 'lean-gate-sessions' // the old Sessions pane: a saved layout or a link to it opens the list

// How long a pane that has just been shown waits before it starts the chat's engine early, so a pane shown to open a chat of its own
// (a resume, New chat) does not start one that it then throws away.
const WARM_MS = 400

// What the pane needs from the host beyond ChatHost.
export interface PaneHost extends ChatHost {
  addPane(pane: ChatView): void
  removePane(pane: ChatView): void
  opening(key: string, o: OpenOptions): void // before a chat of `o` starts: a side session keeps to its asker's rights
  closed(key: string): void // a chat was closed
  keepRunning(held: HeldChats, working: number, lost: string[]): Promise<void> // the pane was closed while chats worked, or would lose something
  stopping(): boolean // the plugin is being unloaded
  savedTitle(sessionId: string): string | undefined
  filled(o: OpenOptions): OpenOptions // the chat agent and pool a chat opens with when none is named
  showList(): Promise<void>
  newestPane(): ChatView | undefined // the pane whose chat the note timer speaks to
  showOpen(sessionId: string): Promise<boolean> // goes to the pane that has this session open, if one does
}

interface Item {
  conv: ConversationApi
  slot: HTMLElement
  off: () => void
  fresh: boolean // nothing was asked of it yet, so New chat and a resume may use it
}

// The chats of a pane that was closed while they worked: they go on until the owner says.
export interface HeldChats {
  items: Item[]
  current?: string
  end(): void
}

class PaneChats implements Conversations {
  convs: HTMLElement = createDiv()
  private readonly items = new Map<string, Item>()
  private current: string | undefined
  private readonly listeners = new Set<() => void>()

  constructor(
    private readonly host: PaneHost,
    private readonly make: (slot: HTMLElement, key: string) => ConversationApi,
    private readonly switched: () => void,
  ) {}

  list(): ChatInfo[] {
    return Array.from(this.items.values(), i => i.conv.info())
  }

  get(key: string): ConversationApi | undefined {
    return this.items.get(key)?.conv
  }

  currentItem(): Item | undefined {
    return this.current === undefined ? undefined : this.items.get(this.current)
  }

  // A new chat for `o`, started behind the one on screen unless `show`.
  async open(o: OpenOptions, show: boolean): Promise<ConversationApi> {
    const item = this.add(o)
    this.host.opening(item.conv.key, o)
    if (show) this.show(item.conv.key)
    await item.conv.startWith(o)
    return item.conv
  }

  // focus false: brought up without taking the keyboard (the pane itself, not the owner, did it).
  show(key: string, focus = true): void {
    const item = this.items.get(key)
    if (item === undefined) return
    const before = this.currentItem()
    this.current = key
    for (const i of this.items.values()) i.slot.toggleClass('is-off', i !== item)
    if (before !== undefined && before !== item) before.conv.hide()
    item.conv.show(focus)
    this.switched()
    this.changed()
  }

  closeChat(key: string): void {
    const item = this.items.get(key)
    if (item === undefined) return
    this.items.delete(key)
    this.drop(item)
    if (this.current !== key) {
      this.changed()
      return
    }
    this.current = undefined
    const next = this.list().sort((a, b) => b.lastActivity - a.lastActivity)[0]
    this.show(next?.key ?? this.add({}).conv.key)
  }

  onChange(listener: () => void): () => void {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  add(o: OpenOptions): Item {
    const key = crypto.randomUUID()
    const slot = this.convs.createDiv({ cls: 'lg-chat-slot is-off' })
    const item: Item = { conv: this.make(slot, key), slot, off: () => undefined, fresh: o.resume === undefined && o.prompt === undefined && o.parent === undefined }
    this.items.set(key, item)
    this.watch(item)
    this.changed()
    return item
  }

  // Takes the chats out of this pane, still running.
  detach(): HeldChats {
    const items = Array.from(this.items.values())
    const current = this.current
    for (const item of items) item.off()
    this.items.clear()
    this.current = undefined
    return { items, current, end: () => items.forEach(item => this.drop(item)) }
  }

  // Takes over the chats of a closed pane, in place of the empty chat a new pane starts with.
  adopt(held: HeldChats): void {
    for (const [key, item] of [...this.items]) {
      if (!item.fresh) continue
      this.items.delete(key)
      this.drop(item)
    }
    for (const item of held.items) {
      this.convs.appendChild(item.slot)
      this.items.set(item.conv.key, item)
      this.watch(item)
    }
    const key = held.current ?? held.items[0]?.conv.key
    if (key !== undefined) this.show(key, false)
    this.changed()
  }

  disposeAll(): void {
    const items = Array.from(this.items.values())
    this.items.clear()
    this.current = undefined
    for (const item of items) this.drop(item)
  }

  private watch(item: Item): void {
    item.off = item.conv.onInfo(info => {
      if (info.state !== 'new') item.fresh = false
      this.changed()
    })
  }

  private drop(item: Item): void {
    item.off()
    this.host.closed(item.conv.key)
    item.conv.dispose()
    item.slot.remove()
  }

  private changed(): void {
    for (const listener of [...this.listeners]) listener()
  }
}

export class ChatView extends ItemView {
  readonly chats: PaneChats
  private readonly host: PaneHost
  private readonly ready: Promise<void>
  private release: () => void = () => undefined
  private chatList: ChatList | undefined
  private listButton: HTMLButtonElement = createEl('button')
  private badge: HTMLElement = createSpan()
  private chatName: HTMLElement = createDiv()
  // Another chat waits for the owner (G9): one line above the shown chat's dock, or under the list while it is out.
  private readonly elsewhere: HTMLButtonElement = createEl('button', { cls: 'lgc-elsewhere', attr: { type: 'button' } })
  private elsewhereKey: string | undefined
  private news: HTMLElement = createDiv()
  private listOut = false
  private visible = false
  private warmTimer: number | undefined
  private watcher: ResizeObserver | undefined

  constructor(leaf: WorkspaceLeaf, host: PaneHost) {
    super(leaf)
    this.host = host
    this.ready = new Promise<void>(resolve => {
      this.release = resolve
    })
    this.chats = new PaneChats(
      host,
      (slot, key) => new Conversation(this.app, host, slot, key),
      () => this.warmSoon(),
    )
  }

  // A constant, not a field: Obsidian calls getViewType() inside ItemView's constructor, before fields are set.
  getViewType(): string {
    return CHAT_VIEW
  }

  getDisplayText(): string {
    return 'Chat'
  }

  override getIcon(): string {
    return 'messages-square'
  }

  override async onOpen(): Promise<void> {
    const root = this.contentEl
    root.empty()
    root.addClass('lg-chat-pane')
    const bar = root.createDiv({ cls: 'lg-chat-bar' })
    this.listButton = bar.createEl('button', { cls: 'clickable-icon lg-list-toggle', attr: { 'aria-label': 'Chats', 'aria-expanded': 'false' } })
    setIcon(this.listButton, 'list')
    this.badge = this.listButton.createSpan({ cls: 'lg-badge', attr: { 'aria-hidden': 'true' } })
    this.listButton.addEventListener('click', () => (this.listOut ? this.closeList() : this.openList()))
    this.chatName = bar.createDiv({ cls: 'lg-chat-title' })
    const plus = bar.createEl('button', { cls: 'clickable-icon', attr: { 'aria-label': 'New chat' } })
    setIcon(plus, 'plus')
    plus.addEventListener('click', () => this.tell(this.newChat()))
    this.news = root.createDiv({ cls: 'lgc-sr', attr: { role: 'status', 'aria-live': 'polite' } })
    this.elsewhere.empty()
    this.elsewhere.createSpan({ cls: 'lgc-elsewhere-words' })
    setIcon(this.elsewhere.createSpan(), 'arrow-right')
    this.registerDomEvent(this.elsewhere, 'click', () => {
      if (this.elsewhereKey === undefined) return
      this.closeList()
      this.chats.show(this.elsewhereKey)
    })
    const stage = root.createDiv({ cls: 'lg-chat-stage' })
    this.chats.convs = stage.createDiv()
    this.chatList = new ChatList(
      this.app,
      this.host,
      stage,
      {
        pick: entry => this.tell(this.pick(entry)),
        newChat: () => this.tell(this.newChat()),
        close: () => this.closeList(),
        changed: () => this.drawBar(),
        current: () => this.chats.currentItem()?.conv.key,
      },
      () => this.chats,
    )
    this.registerDomEvent(root, 'keydown', e => {
      if (e.key !== 'Escape' || !this.listOut) return
      e.preventDefault()
      e.stopPropagation()
      this.closeList()
    })
    this.register(this.chats.onChange(() => this.drawBar()))
    // The first chat is drawn at once; its engine starts when the pane is really shown.
    this.chats.show(this.chats.add({}).conv.key, false)
    this.watch()
    this.register(root.onWindowMigrated(() => this.watch()))
    this.registerEvent(this.app.workspace.on('layout-change', () => this.keepClear()))
    this.host.addPane(this)
    this.release()
  }

  override async onClose(): Promise<void> {
    this.watcher?.disconnect()
    window.clearTimeout(this.warmTimer)
    this.chatList?.dispose()
    // Before the chats leave the pane: it must not go with them into another one.
    this.elsewhere.remove()
    this.host.removePane(this)
    const working = this.chats.list().filter(i => i.state === 'working' || i.state === 'needs-you').length
    const lost = this.chats.list().flatMap(i => (this.chats.get(i.key)?.closing() ?? []).map(line => `${i.title}: ${line}`))
    if ((working === 0 && lost.length === 0) || this.unloading()) this.chats.disposeAll()
    else this.tell(this.host.keepRunning(this.chats.detach(), working, lost))
    this.contentEl.empty()
  }

  // The plugin is being unloaded: Obsidian forgets the view type and closes its views before the plugin's own onunload, so the host
  // cannot say so yet. The registry is internal and only read; without it a working chat would be asked about once more.
  private unloading(): boolean {
    const types = (this.app as unknown as { viewRegistry?: { viewByType?: object } }).viewRegistry?.viewByType
    return this.host.stopping() || (types !== undefined && !Object.hasOwn(types, CHAT_VIEW))
  }

  // ---- What the plugin calls

  // Whether closing the pane would lose something: a chat with messages, words typed or a picture not sent yet.
  inUse(): boolean {
    const typed = Array.from(this.contentEl.querySelectorAll('textarea')).some(t => t.value.trim() !== '')
    return typed || this.contentEl.querySelector('.lgc-chat-thumb-x') !== null || this.chats.list().some(i => i.state !== 'new')
  }

  // A session open already is shown; else the untouched chat on screen is used, or a new one is made. A failure is told in the chat.
  async openChat(o: OpenOptions): Promise<void> {
    await this.ready
    window.clearTimeout(this.warmTimer)
    this.closeList()
    // One session never runs twice: it may be open here or in another pane.
    if (o.resume !== undefined && (await this.host.showOpen(o.resume))) return
    const item = this.chats.currentItem()
    // A new chat without a folder of its own works where the chat on screen works.
    const cwd = o.cwd ?? (o.resume === undefined ? item?.conv.info().cwd || undefined : undefined)
    const want: OpenOptions = cwd === undefined ? o : { ...o, cwd }
    if (item === undefined || !item.fresh) {
      await this.chats.open(want, true)
      return
    }
    const now = item.conv.info()
    this.chats.show(now.key)
    // The untouched chat on screen may already be the one asked for.
    if (now.sessionId !== undefined && o.resume === undefined && o.prompt === undefined && o.agentId === now.agentId && o.pool === now.pool && (o.cwd === undefined || o.cwd === now.cwd)) return
    if (o.resume !== undefined || o.prompt !== undefined) item.fresh = false
    await item.conv.startWith(want)
  }

  async askAbout(path: string, selection: string): Promise<void> {
    await this.ready
    this.closeList()
    const item = this.chats.currentItem() ?? this.chats.add({})
    this.chats.show(item.conv.key)
    item.fresh = false // a later New chat must not wipe what was asked about
    await item.conv.askAbout(path, selection)
  }

  async showList(): Promise<void> {
    await this.ready
    this.openList()
  }

  // Takes the chats of a pane that was closed while they worked.
  async adopt(held: HeldChats): Promise<void> {
    await this.ready
    this.chats.adopt(held)
  }

  shownKey(): string | undefined {
    return this.chats.currentItem()?.conv.key
  }

  // Says whether the note timer may speak. Only the newest pane says it, as the note goes to its chat.
  report(): void {
    if (this.host.newestPane() !== this) return
    const info = this.chats.currentItem()?.conv.info()
    this.host.setChatReady(info?.sessionId !== undefined && (info.state === 'idle' || info.state === 'new'))
  }

  // ---- The bar and the list

  private async pick(entry: ListEntry): Promise<void> {
    this.closeList()
    if (entry.key !== undefined) {
      this.chats.show(entry.key)
      return
    }
    const row = entry.row
    // Opened here, not through the host, so it stays in this pane when there are two.
    if (row !== undefined) await this.openChat(this.host.filled({ agentId: row.agent, cwd: row.cwd, resume: row.id, title: entry.title }))
  }

  private async newChat(): Promise<void> {
    this.closeList()
    const item = this.chats.currentItem()
    const now = item?.conv.info()
    const want = this.host.filled({ cwd: now?.cwd })
    // An untouched chat is the new chat, unless the settings changed since or another agent or pool was picked in it.
    if (item?.fresh === true && now?.agentId === want.agentId && now?.pool === want.pool) {
      this.chats.show(item.conv.key)
      return
    }
    await this.openChat(want)
  }

  private openList(): void {
    this.listOut = true
    this.listButton.setAttribute('aria-expanded', 'true')
    this.chats.convs.inert = true
    this.chatList?.setOpen(true)
    this.drawWaiting()
  }

  private closeList(): void {
    if (!this.listOut) return
    const list = this.chatList?.el
    const inside = list?.contains(list.ownerDocument.activeElement) === true
    this.listOut = false
    this.listButton.setAttribute('aria-expanded', 'false')
    this.chats.convs.inert = false
    this.chatList?.setOpen(false)
    if (inside) this.listButton.focus()
    this.drawWaiting()
  }

  private drawBar(): void {
    const info = this.chats.currentItem()?.conv.info()
    const title = info === undefined ? '' : this.titleOf(info)
    this.chatName.setText(shortTitle(title))
    this.chatName.setAttribute('title', title)
    const waiting = needsOwner(this.chats.list())
    this.badge.setText(waiting === 0 ? '' : String(waiting))
    this.listButton.setAttribute('aria-label', waiting === 0 ? 'Chats' : `Chats, ${waiting} waiting for you`)
    this.drawWaiting()
    this.report()
  }

  private titleOf(info: ChatInfo): string {
    return chatTitle(info.sessionId === undefined ? undefined : this.host.savedTitle(info.sessionId), info.title)
  }

  // The chats change often, so the page is touched only when the line or its place does. With the list out no chat is on screen.
  private drawWaiting(): void {
    const shown = this.chats.currentItem()?.conv
    const bar = waitBar(this.chats.list(), this.listOut ? undefined : shown?.key, c => shortTitle(this.titleOf(c)))
    this.elsewhereKey = bar?.key
    const words = this.elsewhere.firstElementChild
    if (bar === undefined) {
      if (words?.textContent === '') return
      this.elsewhere.remove()
      this.news.setText('')
      words?.setText('')
      return
    }
    const place = this.listOut ? this.chatList?.el : shown?.el
    if (place === undefined) return
    const before = this.listOut ? null : place.querySelector(':scope > .lgc-dock')
    if (this.elsewhere.parentElement !== place || this.elsewhere.nextElementSibling !== before) place.insertBefore(this.elsewhere, before)
    if (words === null || (words.textContent === bar.words && this.elsewhere.getAttribute('aria-label') === bar.label)) return
    words.setText(bar.words)
    this.elsewhere.setAttribute('aria-label', bar.label)
    this.elsewhere.setAttribute('title', bar.label)
    this.news.setText(bar.words)
  }

  // ---- The window the pane is in

  // The pane's size and the status bar's, followed by the observer of the pane's own window: a popped-out pane must not wait on the main one.
  private watch(): void {
    this.watcher?.disconnect()
    this.watcher = new (this.contentEl.win as typeof window).ResizeObserver(() => {
      this.keepClear()
      this.lookedAt()
      this.chats.currentItem()?.conv.fit()
    })
    this.watcher.observe(this.contentEl)
    const bar = this.contentEl.doc.querySelector('.status-bar')
    if (bar !== null) this.watcher.observe(bar)
  }

  // Obsidian's status bar floats over what is under it, so the pane ends above it wherever it is: a sidebar, the main area, or a window
  // that has none.
  private keepClear(): void {
    const pane = this.contentEl.getBoundingClientRect()
    const bar = this.contentEl.doc.querySelector('.status-bar')?.getBoundingClientRect()
    const under = bar !== undefined && bar.height > 0 && bar.left < pane.right && bar.right > pane.left && bar.top < pane.bottom
    this.contentEl.style.paddingBottom = under ? `${pane.bottom - bar.top}px` : ''
  }

  // The pane is really shown when it has a size: hidden behind another tab or in a folded sidebar it has none.
  private lookedAt(): void {
    const visible = this.contentEl.clientWidth > 0 && this.contentEl.clientHeight > 0
    if (visible === this.visible) return
    this.visible = visible
    if (!visible) return
    this.chats.currentItem()?.conv.show(false)
    this.warmSoon()
  }

  private warmSoon(): void {
    window.clearTimeout(this.warmTimer)
    this.warmTimer = window.setTimeout(() => {
      if (this.visible) this.chats.currentItem()?.conv.warm()
    }, WARM_MS)
  }

  // Work started from a button: a failure is said in a notice, never lost.
  private tell(work: Promise<unknown>): void {
    void work.catch(error => new Notice(plain(error)))
  }
}

// The old Sessions pane: a saved layout or a link to it opens the chat pane with its list out, then goes.
export class SessionsRedirect extends ItemView {
  private readonly host: PaneHost

  constructor(leaf: WorkspaceLeaf, host: PaneHost) {
    super(leaf)
    this.host = host
  }

  getViewType(): string {
    return SESSIONS_VIEW
  }

  getDisplayText(): string {
    return 'Chats'
  }

  override async onOpen(): Promise<void> {
    // Not from inside onOpen: Obsidian is still putting this view in its leaf.
    window.setTimeout(() => this.app.workspace.onLayoutReady(() => void this.move()), 0)
  }

  private async move(): Promise<void> {
    try {
      if (this.app.workspace.getLeavesOfType(CHAT_VIEW).length > 0) this.leaf.detach()
      else await this.leaf.setViewState({ type: CHAT_VIEW, active: true })
      await this.host.showList()
    } catch (error) {
      new Notice(plain(error))
    }
  }
}
