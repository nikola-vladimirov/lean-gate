// lean-gate's Obsidian plugin (4.0 P5): the vault as the control room. It never changes lean-gate's own settings files. Everything it
// does goes through the lean-gate command (an argument list, never a shell string) and shows what the command printed; the
// choices that are the owner's stay buttons the owner presses. Desktop only.
import { createHash } from 'crypto'
import { existsSync, readFileSync } from 'fs'
import { readFile, readdir, realpath } from 'fs/promises'
import { FileSystemAdapter, MarkdownView, Notice, Plugin, PluginSettingTab, Setting, TFile, type App, type TAbstractFile, type WorkspaceLeaf } from 'obsidian'
import { homedir } from 'os'
import { keysInEnv } from './agents'
import { APP_RECORDS_DEFAULT } from './app-records'
import { createBrowserTools } from './browser'
import type { Engine } from './chat-types'
import { CHAT_VIEW, ChatView, SESSIONS_VIEW, SessionsRedirect } from './chat-view'
import { inTurn, keepAside, replaceFile, settled } from './data-disk'
import { DATA_NAME, GOOD_NAME, found, notRead, startFrom, startSays, type Found, type Start } from './data-file'
import { HOME_VIEW, HomeView, registerOldViews, type HomeTab } from './home'
import { mayBeMarked, requestItems, type RequestItem } from './home-model'
import { askFix, askWhy } from './home-ui'
import { Host, ask, type HostBacking } from './host'
import { readChat, type ChatData, type ChatSettings } from './host-parts'
import {
  DEFAULT_SETTINGS,
  LIST_HEALTH,
  LIST_HELPERS,
  LIST_JOBS,
  LIST_MODELS,
  LIST_RUNS,
  clip,
  filterMatchers,
  fixShown,
  healthFixArgs,
  indexVault,
  inFolder,
  isExcluded,
  isPlaceholder,
  isSecretPath,
  jobOf,
  launchFor,
  mapLimit,
  onPath,
  oneLine,
  placeholderTitle,
  plural,
  probeFor,
  readSettings,
  resolveWhere,
  runArgs,
  slash,
  verdictArgs,
  type FixShown,
  type Resolved,
  type Settings,
  type VaultIndex,
  type Verdict,
} from './lean'
import { parseBoardExport, parseHealth, parseJobList, parseRunnerList, parseScanStatus, type Helper, type HealthFinding, type HealthReport, type JobRow, type RunRow, type Tool } from './parse'
import { isFile, probe, readHead, run, showInFolder, shown, type Result } from './run'
import { SiteList, vaultSiteIo } from './sites'
import { MOST_UNSEEN, NO_SKIP, bootSkip, readSkip, type Insides, type Skip, type SkipSettings, type Sure } from './skip'
import { createTerminalTools } from './terminal'
import { createToolServer } from './tools-server'
import { LEAN_DIR, inRepo } from '../core/vault'

const CLI_MS = 60_000
// A job can take a while: the helper has its own limits, and this is only the last stop. A Fix that zips a big folder is the same.
const RUN_MS = 30 * 60_000
// One Fix at a time, whichever finding it is for (lean-gate keeps a lock of its own as well).
const FIX_KEY = 'health-fix'
// At most this many notes are looked through for placeholders.
const MAX_SCAN = 20_000
const MAX_HITS = 200
const HEAD_BYTES = 64
const TITLE_BYTES = 2048
// data.json is written this long after the last change: it can hold some megabytes of answers, and a path is saved at every keystroke.
const SAVE_MS = 600

export interface JobItem {
  project: string
  row: JobRow
}
export interface Placeholder {
  path: string
  title: string
}
// The last Fix pressed on the Health tab: which finding, how it ended and what it printed.
export interface FixResult {
  title: string
  shown: FixShown
  text: string
}

// The chat engine, with the protocol library it brings, is loaded at its first use, not with the plugin.
function lazyEngine(): Engine {
  let engine: Engine | undefined
  let loading: Promise<Engine> | undefined
  const get = (): Promise<Engine> => (loading ??= import('./chat').then(m => (engine = m.createEngine())))
  return {
    start: async options => (await get()).start(options),
    list: async (agent, env, cwd) => (await get()).list(agent, env, cwd),
    stopAll: () => engine?.stopAll(),
  }
}

export default class LeanGatePlugin extends Plugin implements HostBacking {
  options: Settings = { ...DEFAULT_SETTINGS }
  // Obsidian loads notes only (E17): what data.json says now, and what this start did with it.
  skipSettings: SkipSettings = readSkip(undefined)
  skip: Skip = NO_SKIP
  // The helper picked on the Work tab for the next run; empty is the usual order.
  model = ''
  // The answer of the last Fix, kept here so the Health tab draws it again after it reads the list anew. Dismiss clears it.
  fixed: FixResult | undefined
  // The chat: its settings and its saved data share data.json with the two paths above. The host reads them from here at every use, and
  // onload replaces them with what was saved; they are declared before the host that is built from them.
  chatSettings: ChatSettings = readChat(undefined, APP_RECORDS_DEFAULT).settings
  chatData: ChatData = readChat(undefined, APP_RECORDS_DEFAULT).data
  chatEngine: Engine = lazyEngine()
  readonly chatHost: Host = new Host(this)
  private busy = new Set<string>()
  private listeners = new Set<() => void>()
  private later: number | undefined
  private saving: number | undefined
  // Set once the saved data is read: without it nothing is saved, or the usual settings would replace what is there.
  private savedRead = false
  // This start did not go by data.json: what it holds is kept aside before a save writes over it.
  private unread = false
  private leaving = false
  // The note the chat's wait was last told about, so a click on a pane that is not a note does not restart it.
  private seen: string | undefined
  // What waits on the owner: unanswered requests and chats that ask. Shown on the ribbon icon and on the Home tab.
  waiting = 0
  private ribbon: HTMLElement | undefined
  private counting: number | undefined
  private followed = new WeakSet<object>()
  private chatPaneCount = 0

  override async onload(): Promise<void> {
    // Before anything here waits: Obsidian lists the vault once the plugins have loaded (E17).
    const startSkipping = (read: (path: string) => string): Skip => bootSkip(this.app as unknown as Insides, this.manifest.dir, read, text => void new Notice(text, 15_000), o => this.sureOf(o))
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- security-ok: this plugin's own data.json and its good copy
    this.skip = startSkipping(path => readFileSync(path, 'utf8'))
    this.register(() => this.stopSkip())
    const start = await this.readSaved()
    const saved: unknown = start.data
    this.skipSettings = readSkip(saved)
    // An update loads this while the old plugin still writes data.json, so the first look can meet half a file. Without the wrap a
    // folder with left-out files would be deleted unasked.
    if (this.skipSettings.skipCode && !this.skip.used.skipCode) this.skip = startSkipping(() => JSON.stringify(saved))
    this.options = readSettings(saved)
    // The chat's saved data is read before anything can save: a save writes what is held here.
    const chat = readChat(saved, APP_RECORDS_DEFAULT)
    this.chatSettings = chat.settings
    this.chatData = chat.data
    this.savedRead = start.held !== true
    // Put right at once, so the next start finds a good data.json.
    if (start.from === 'copy') this.persist()
    this.registerView(HOME_VIEW, leaf => new HomeView(leaf, this))
    registerOldViews(this)
    const open = (id: string, name: string, tab: HomeTab, scroll = ''): void => {
      this.addCommand({ id, name, callback: () => this.tell(this.showHome(tab, scroll)) })
    }
    open('open-now', 'Open Home', 'home')
    open('open-projects', 'Open Projects', 'projects')
    open('open-running', 'Open Work', 'work')
    open('open-inspector', 'Show the open job', 'work', 'open-job')
    open('open-providers', 'Show helpers', 'work', 'helpers')
    open('open-settings', 'Open Settings', 'settings')
    open('open-health', 'Open Health', 'health')
    this.addCommand({ id: 'run-this-job', name: 'Run this job', callback: () => void this.runOpenJob() })
    this.ribbon = this.addRibbonIcon('inbox', 'lean-gate: what waits on you', () => this.tell(this.showHome('home')))
    this.ribbon.addClass('lg-ribbon')
    this.followWaiting()
    this.addSettingTab(new LeanGateSettings(this.app, this))
    try {
      this.startChat()
    } catch (error) {
      // The other panes are registered already: a chat that cannot start does not take them down.
      new Notice(`The lean-gate chat could not start: ${error instanceof Error ? error.message : 'something went wrong.'}`)
    }
    // Obsidian reads its cache once every plugin has loaded, so this comes before (E17).
    await this.skip.ready
  }

  // The chat's two panes, its commands and menus, and the wait before the open note's path is said to an idle chat.
  private startChat(): void {
    const { workspace } = this.app
    this.chatHost.setNoteDelay(this.chatSettings.noteDelaySec)
    // The tools a chat gets inside Obsidian (web viewer, terminal, side sessions). The server listens only once a chat asks for it.
    const terminal = createTerminalTools(this.app)
    // The list of running things (G7) reads the terminal's runs; Home draws again when it changes.
    this.chatHost.running.useTerminal(terminal)
    this.register(this.chatHost.running.onChange(() => this.countSoon()))
    this.addCommand({
      id: 'stop-background-runs',
      name: "Stop the chat's background runs",
      callback: () => {
        const stopped = terminal.stopBackground()
        new Notice(stopped === 0 ? 'No background run is going.' : `Stopped ${plural(stopped, 'background run')}.`)
      },
    })
    this.chatHost.useTools(
      createToolServer({
        app: this.app,
        sites: new SiteList(vaultSiteIo(this.app, () => this.inRepo())),
        browser: createBrowserTools(this.app),
        terminal,
        sessions: this.chatHost.sideSessions,
        confirm: (key, spec) => this.chatHost.confirmIn(key, spec),
        notify: text => void new Notice(text),
      }),
    )
    this.registerView(CHAT_VIEW, leaf => new ChatView(leaf, this.chatHost))
    this.registerView(SESSIONS_VIEW, leaf => new SessionsRedirect(leaf, this.chatHost))
    this.addCommand({ id: 'new-chat', name: 'New chat', callback: () => this.tell(this.chatHost.openChat({})) })
    this.addCommand({ id: 'open-sessions', name: 'Show chats', callback: () => this.tell(this.chatHost.showList()) })
    this.addCommand({
      id: 'ask-about-note',
      name: 'Ask about this note',
      checkCallback: checking => {
        const file = workspace.getActiveFile()
        if (file === null) return false
        if (!checking) this.askAbout(file.path, workspace.getActiveViewOfType(MarkdownView)?.editor.getSelection() ?? '')
        return true
      },
    })
    this.addRibbonIcon('message-square', 'lean-gate: chat', () => this.tell(this.showChat()))
    this.registerEvent(
      workspace.on('editor-menu', (menu, editor, info) => {
        const path = info.file?.path
        if (path === undefined) return
        menu.addItem(item => item.setTitle('Ask about this note').setIcon('message-square').onClick(() => this.askAbout(path, editor.getSelection())))
      }),
    )
    this.registerEvent(
      workspace.on('file-menu', (menu, file) => {
        if (!(file instanceof TFile) || file.extension !== 'md') return
        menu.addItem(item => item.setTitle('Ask about this note').setIcon('message-square').onClick(() => this.askAbout(file.path, '')))
      }),
    )
    // The wait starts over with each note; the chat pane says when it is open and idle, which is when the timer may speak.
    const follow = (): void => {
      const path = workspace.getActiveFile()?.path
      if (path === this.seen) return
      this.seen = path
      // The wait sends a path by itself: never one of a secret.
      this.chatHost.noteOpened(path !== undefined && isSecretPath(path) ? undefined : path)
    }
    this.registerEvent(workspace.on('file-open', follow))
    this.registerEvent(workspace.on('active-leaf-change', follow))
    workspace.onLayoutReady(() => {
      follow()
      // Names only, never the values. An account chat starts without these variables (agents.ts envFor), so this is a heads-up, not a fault.
      const names = keysInEnv(process.env, this.chatSettings.chatAgents)
      if (names.length > 0) {
        new Notice(
          `API key variables found in your environment: ${names.join(', ')}. Account chats start without them and without the other common provider key variables; each agent's own saved login is left as it is.`,
          15000,
        )
      }
    })
  }

  // The chat pane when there is one (and its chat goes on), else a new chat in a new pane.
  private async showChat(): Promise<void> {
    if (this.app.workspace.getLeavesOfType(CHAT_VIEW).length > 0) await this.reveal(CHAT_VIEW)
    else await this.chatHost.openChat({})
  }

  // A command that fails says so in a notice, never in silence.
  private tell(work: Promise<unknown>): void {
    void work.catch(error => new Notice(error instanceof Error ? error.message : 'Something went wrong.'))
  }

  // "Ask about this note": the chat pane is shown, and the note and the selected text go with the question typed there. A note picked in
  // the file list is opened first, so it is also the one the pane calls the open note.
  private askAbout(path: string, selection: string): void {
    this.tell(
      (async () => {
        if (this.app.workspace.getActiveFile()?.path !== path) await this.openNote(path)
        await this.chatHost.askAbout(path, selection)
      })(),
    )
  }

  // data.json holds the two paths, the chat's settings and its saved data, side by side. The write comes a moment after the last
  // change, one at a time, each of what is held when its turn comes; unloading writes at once. It replaces the file whole (data-disk.ts),
  // and the good copy follows every save that took (G1).
  persist(): void {
    window.clearTimeout(this.saving)
    this.saving = window.setTimeout(() => void this.flush(), SAVE_MS)
  }

  flush(): Promise<void> {
    window.clearTimeout(this.saving)
    this.saving = undefined
    // Nothing read (Obsidian quits in the first moment, or a file that cannot be opened): what is there must not be replaced.
    if (!this.savedRead) return Promise.resolve()
    // Not saveData: that one ends well when the write failed.
    return inTurn(async () => {
      if (this.unread) await this.keepUnread()
      const text = JSON.stringify(this.dataNow(), null, 2)
      await replaceFile(this.abs(this.ownFile(DATA_NAME)), text)
      await this.keepGood(text)
    }).catch((error: unknown) => {
      // An uninstall removes the folder right after the unload: a last save that finds it gone is no fault.
      if (!this.leaving || (error as { code?: unknown }).code !== 'ENOENT') new Notice('lean-gate could not save its settings. The last saved ones are kept.')
    })
  }

  // The last good copy of data.json (G1). One that could not be written loses nothing now, and the next save writes it again.
  private keepGood(text: string): Promise<void> {
    return replaceFile(this.abs(this.ownFile(GOOD_NAME)), text, { flush: false }).catch(() => undefined)
  }

  // Everything data.json holds.
  private dataNow(): Record<string, unknown> {
    return {
      ...this.options,
      ...this.skipSettings,
      ...this.chatSettings,
      ledger: this.chatData.ledger,
      answers: this.chatData.answers,
      ownSessions: this.chatData.ownSessions,
      limits: this.chatData.limits,
      unsent: this.chatData.unsent,
      queues: this.chatData.queues,
    }
  }

  // A file of this plugin's own folder, as a path in the vault.
  private ownFile(name: string): string {
    return `${this.manifest.dir ?? `${this.app.vault.configDir}/plugins/${this.manifest.id}`}/${name}`
  }

  // What the plugin starts from (G1): data.json, else its last good copy, else the usual settings. A start that did not go by
  // data.json says so once.
  private async readSaved(): Promise<Start> {
    // A reload or an update: the old load's last save is let to finish.
    await settled()
    // Through the adapter: an older version of the plugin writes through it, and this waits in the same queue.
    const at = (name: string): Promise<Found> => this.app.vault.adapter.read(this.ownFile(name)).then(found, notRead)
    const file = await at(DATA_NAME)
    if (file.state === 'good') {
      // The copy is brought up to date at a start too, not only by a save.
      void inTurn(() => this.keepGood(file.text))
      return startFrom(file, undefined)
    }
    this.unread = true
    const copy = await at(GOOD_NAME)
    const start = startFrom(file, copy)
    // Kept now, so the notice can name it; when that fails, the first save tries again and writes nothing until it works.
    const kept = file.state === 'broken' ? await this.keepUnread().catch(() => undefined) : undefined
    const written = start.from === 'copy' ? await this.app.vault.adapter.stat(this.ownFile(GOOD_NAME)).then(s => s?.mtime, () => undefined) : undefined
    const says = startSays(file.state, start, { saved: written === undefined ? undefined : new Date(written).toLocaleString(), kept })
    if (says !== undefined) new Notice(says, 0)
    return start
  }

  // What data.json holds and this start did not read is kept beside it; answers the kept file's path in the vault.
  private async keepUnread(): Promise<string | undefined> {
    const kept = await keepAside(this.abs(this.ownFile(DATA_NAME)))
    this.unread = false
    return kept === undefined ? undefined : this.ownFile(kept.slice(kept.lastIndexOf('/') + 1))
  }

  // Called at every keystroke of a path; the data is written a moment later and the open panes draw again once typing has stopped,
  // not for every letter.
  async saveSettings(): Promise<void> {
    this.persist()
    window.clearTimeout(this.later)
    this.later = window.setTimeout(() => this.changed(), 800)
  }

  override onunload(): void {
    window.clearTimeout(this.later)
    window.clearTimeout(this.counting)
    this.chatHost.dispose()
    this.chatEngine.stopAll()
    this.leaving = true
    void this.flush()
    // The plugin may be loaded again at once: nothing that ends late here may write the old settings over the new ones.
    this.savedRead = false
  }

  // ---- Where things are

  private adapter(): FileSystemAdapter | undefined {
    const a = this.app.vault.adapter
    return a instanceof FileSystemAdapter ? a : undefined
  }

  // The vault's folder on disk, when the vault is one.
  vaultPath(): string | undefined {
    return this.adapter()?.getBasePath()
  }

  // Whether the vault lies inside a git repository: lean-gate does not read its _lean/ then, so nothing here may act on it either.
  private inRepo(): boolean {
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- security-ok: looks for a .git above the vault
    return inRepo(slash(this.vaultPath() ?? ''), p => existsSync(p))
  }

  // A folder of the vault as a full path ('' is the vault itself).
  abs(project: string): string {
    const base = this.adapter()?.getBasePath() ?? ''
    return slash(project === '' ? base : `${base}/${project}`)
  }

  where(): Resolved {
    return resolveWhere(this.options, { platform: process.platform, env: process.env, home: homedir(), isFile })
  }

  // Why the panes cannot work yet, in a sentence, or nothing.
  problem(): string | undefined {
    if (this.adapter() === undefined) return 'lean-gate needs a vault that is a folder on this computer.'
    const w = this.where()
    return 'problem' in w ? w.problem : undefined
  }

  // Runs the lean-gate command in a folder of the vault.
  async cli(args: string[], project: string, timeoutMs = CLI_MS): Promise<Result> {
    const w = this.where()
    if ('problem' in w) return { ok: false, out: '', err: '', problem: w.problem }
    return run(launchFor(w.where, args), this.abs(project), timeoutMs)
  }

  // ---- What the vault holds

  // Asked before a folder is deleted that holds files Obsidian does not show (E17).
  private async sureOf({ folder, files, forGood }: Parameters<Sure>[0]): Promise<boolean> {
    const count = files.length < MOST_UNSEEN ? plural(files.length, 'file') : `${MOST_UNSEEN} files or more`
    const named = files.slice(0, 8).map(f => f.slice(folder.length + 1) || 'this folder cannot be read')
    const lines = [
      'lean-gate leaves code files out of Obsidian ("Load notes only"), so the folder can look empty.',
      files.length > named.length ? `${named.join(', ')} and more.` : `${named.join(', ')}.`,
      forGood ? 'They are deleted for good.' : 'They go to the trash with the folder.',
    ]
    return (await ask(this.app, { title: `${folder} holds ${count} Obsidian does not show. Delete them too?`, lines, yes: 'Delete everything in it' })) !== undefined
  }

  // Switched off while files are left out: Obsidian goes on not knowing them until it lists the vault again. An update loads the
  // plugin again at once, and says nothing.
  private stopSkip(): void {
    this.skip.stop()
    if (this.skip.state !== 'on') return
    window.setTimeout(() => {
      if ((this.app as unknown as { plugins?: { plugins?: object } }).plugins?.plugins?.[this.manifest.id as never] !== undefined) return
      new Notice('Obsidian still does not know the code files lean-gate left out. Reload Obsidian before you delete a folder or connect Sync.', 0)
    }, 3000)
  }

  private async excludedFiles(): Promise<string[]> {
    try {
      // Node's read: the adapter would queue it behind everything else, the listing of the vault at a start too.
      // eslint-disable-next-line security/detect-non-literal-fs-filename -- security-ok: Obsidian's own settings file of this vault
      const raw: unknown = JSON.parse(await readFile(`${this.abs(this.app.vault.configDir)}/app.json`, 'utf8'))
      const list = typeof raw === 'object' && raw !== null ? (raw as { userIgnoreFilters?: unknown }).userIgnoreFilters : undefined
      return Array.isArray(list) ? list.filter((x): x is string => typeof x === 'string') : []
    } catch {
      return []
    }
  }

  async index(): Promise<VaultIndex> {
    return indexVault(this.app.vault.getMarkdownFiles().map(f => f.path), filterMatchers(await this.excludedFiles()))
  }

  // Whether a file is in a Credentials folder, by its own path or where a link leads.
  private async secret(adapter: FileSystemAdapter, path: string): Promise<boolean> {
    const full = adapter.getFullPath(path)
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- security-ok: a note of this vault, only resolved
    return isSecretPath(path) || isSecretPath(await realpath(full).catch(() => full))
  }

  // The notes whose first line says the owner still has to fill them in (D45). Only notes that may hold the mark are opened
  // (the metadata cache knows), and only their first bytes: 64 to see it, 2 KB more of each note that has it, for its title.
  async placeholders(): Promise<{ items: Placeholder[]; scanned: number; capped: boolean }> {
    const adapter = this.adapter()
    if (adapter === undefined) return { items: [], scanned: 0, capped: false }
    const matchers = filterMatchers(await this.excludedFiles())
    // Templates are copied and then filled in: the mark in a template waits on nobody. Secrets are never opened.
    // The cache is asked first: it drops nearly every note of a big vault, and the other looks are slower.
    const all = this.app.vault.getMarkdownFiles().filter(f => mayBeMarked(this.app.metadataCache.getFileCache(f)) && !isExcluded(f.path, matchers) && !isSecretPath(f.path) && !f.path.split('/').includes('_templates'))
    const files = all.slice(0, MAX_SCAN)
    const found = await mapLimit(files, 32, async f => {
      try {
        return !(await this.secret(adapter, f.path)) && isPlaceholder(await readHead(adapter.getFullPath(f.path), HEAD_BYTES)) ? f.path : ''
      } catch {
        return ''
      }
    })
    const items = await mapLimit(found.filter(p => p !== '').sort().slice(0, MAX_HITS), 8, async path => {
      try {
        return { path, title: placeholderTitle(path, await readHead(adapter.getFullPath(path), TITLE_BYTES)) }
      } catch {
        return { path, title: placeholderTitle(path, '') }
      }
    })
    return { items, scanned: files.length, capped: all.length > files.length }
  }

  async readNote(path: string): Promise<string | undefined> {
    const f = this.app.vault.getAbstractFileByPath(path)
    const adapter = this.adapter()
    return f instanceof TFile && adapter !== undefined && !(await this.secret(adapter, path)) ? this.app.vault.cachedRead(f) : undefined
  }

  hasNote(path: string): boolean {
    return this.app.vault.getAbstractFileByPath(path) instanceof TFile
  }

  // A file of this vault the owner can be shown: one Obsidian has, else one only on disk (it can leave code files and
  // folders out, E17).
  hasFile(path: string): boolean {
    return this.hasNote(path) || (this.adapter() !== undefined && !path.split(/[\\/]/).includes('..') && isFile(this.abs(path)))
  }

  async openNote(path: string): Promise<void> {
    const f = this.app.vault.getAbstractFileByPath(path)
    const adapter = this.adapter()
    if (f instanceof TFile) await this.app.workspace.getLeaf(false).openFile(f)
    else if (adapter !== undefined && this.hasFile(path)) showInFolder(adapter.getFullPath(path))
    else new Notice(`${path} is not in this vault.`)
  }

  // The requests of this vault, read from their files: Home and the ribbon count need no lean-gate process for them, and
  // nothing here waits in Obsidian's queue.
  async requests(): Promise<RequestItem[]> {
    const adapter = this.adapter()
    // `lean-gate request approve` finds no requests in a vault inside a git repository.
    if (adapter === undefined || this.inRepo()) return []
    const dir = this.abs(`${LEAN_DIR}/requests`)
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- security-ok: the requests folder of this vault
    const names = await readdir(dir).catch(() => [])
    const files = await mapLimit(names.filter(name => name.endsWith('.md')), 8, async name => {
      // Read as `lean-gate request approve` reads the file: both hash the same text.
      // eslint-disable-next-line security/detect-non-literal-fs-filename -- security-ok: a request file of this vault
      const text = await readFile(`${dir}/${name}`, 'utf8').catch(() => '')
      return { name, text, seen: createHash('sha256').update(text, 'utf8').digest('hex') }
    })
    return requestItems(files)
  }

  // ---- What lean-gate says

  // The jobs of every project that has some, one command per project, four at a time.
  // shortcut: a project folder inside a bigger git repository is asked in the folder, but lean-gate looks for docs/jobs/ at the
  // repository's top, so the answer may be that repository's jobs; upgrade when a project card says where its jobs are (P6).
  async jobs(): Promise<{ items: JobItem[]; problems: string[] }> {
    const { jobProjects } = await this.index()
    const lists = await mapLimit(jobProjects, 4, async project => ({ project, r: await this.cli(LIST_JOBS, project) }))
    const items: JobItem[] = []
    const problems: string[] = []
    for (const { project, r } of lists) {
      if (r.ok) items.push(...parseJobList(r.out).map(row => ({ project, row })))
      else problems.push(`${project === '' ? 'this vault' : project}: ${clip(oneLine(shown(r)), 200)}`)
    }
    return { items, problems }
  }

  // The recent delegated runs on the board of every project that has one.
  async runs(): Promise<{ project: string; runs: RunRow[] }[]> {
    const { boardProjects } = await this.index()
    const boards = await mapLimit(boardProjects, 4, async project => ({ project, runs: parseBoardExport((await this.cli(LIST_RUNS, project)).out) }))
    return boards.filter(b => b.runs.length > 0)
  }

  async scan(): Promise<ReturnType<typeof parseScanStatus>> {
    return parseScanStatus((await this.cli(LIST_MODELS, '')).out)
  }

  // What Health found, from `health --json` run in the vault. The report is empty-handed when the command did not answer in that form.
  async health(): Promise<{ report: HealthReport | undefined; result: Result }> {
    const result = await this.cli(LIST_HEALTH, '')
    return { report: result.ok ? parseHealth(result.out) : undefined, result }
  }

  async helpers(): Promise<{ helpers: Helper[]; result: Result }> {
    const result = await this.cli(LIST_HELPERS, '')
    return { helpers: parseRunnerList(result.out), result }
  }

  // Whether a helper is up, in words. A server is asked only on this PC.
  async upText(h: Helper, tools: Tool[]): Promise<string> {
    const how = probeFor(h)
    if ('skip' in how) return how.skip
    if ('url' in how) return (await probe(how.url, 2500)) === undefined ? 'Not running' : 'Running'
    if ('own' in how) {
      const t = tools.find(x => x.name === how.own)
      return t === undefined ? 'Not found by the last scan' : `Installed${t.version === '' ? '' : ` (version ${t.version})`}`
    }
    return onPath(how.program, process.env, process.platform, isFile) === undefined ? 'Not installed' : 'Installed'
  }

  // Whether an environment variable holds something. Its value is never read out.
  hasKey(name: string): boolean {
    if (!/^[A-Z_][A-Z0-9_]{0,60}$/.test(name)) return false
    // eslint-disable-next-line security/detect-object-injection -- security-ok: the name was checked against a strict pattern just above
    const value = process.env[name]
    return typeof value === 'string' && value !== ''
  }

  // ---- What the owner presses

  isBusy(key: string): boolean {
    return this.busy.has(key)
  }

  // One piece of work per key at a time: a second press while the first is working does nothing.
  async once(key: string, label: string, work: () => Promise<void>): Promise<void> {
    if (this.busy.has(key)) {
      new Notice(`${label} is already being worked on.`)
      return
    }
    this.busy.add(key)
    try {
      await work()
    } catch (error) {
      new Notice(error instanceof Error ? error.message : 'Something went wrong.')
    } finally {
      this.busy.delete(key)
      this.changed()
    }
  }

  // Accept, Fix or Redo. Fix and Redo ask why first, since the reason becomes a lesson.
  async judge(project: string, name: string, word: Verdict): Promise<void> {
    let why = ''
    if (word !== 'accepted') {
      const asked = await askWhy(this.app, word === 'fixed' ? `Fix: what did you change in ${name}?` : `Redo: what should be done differently in ${name}?`)
      if (asked === undefined) return
      why = asked
    }
    await this.once(`judge:${inFolder(project, name)}`, name, async () => {
      const r = await this.cli(verdictArgs(name, word, why), project)
      new Notice(shown(r), 8000)
    })
  }

  async runJob(project: string, name: string): Promise<void> {
    await this.once(`run:${inFolder(project, name)}`, name, async () => {
      const args = runArgs(name, this.model)
      new Notice(`Running ${name} with ${this.model === '' ? 'the usual order of helpers' : this.model}. This can take a few minutes.`)
      const r = await this.cli(args, project, RUN_MS)
      new Notice(shown(r), 12000)
    })
  }

  // The Fix button of the Health tab. A window says what the Fix will do and that a backup is made first; on yes `health fix <id>` runs
  // once and its answer is kept for the tab. An exit 3 means the Fix is the owner's (or needs a choice): lean-gate printed the
  // command, the tab shows it to copy, and nothing here runs it or tries again.
  async fixFinding(finding: HealthFinding): Promise<void> {
    if (this.isBusy(FIX_KEY)) {
      new Notice('A Fix is already being worked on.')
      return
    }
    if (!(await askFix(this.app, finding))) return
    await this.once(FIX_KEY, 'A Fix', async () => {
      this.fixed = undefined
      const r = await this.cli(healthFixArgs(finding.id), '', RUN_MS)
      this.fixed = { title: finding.title, shown: fixShown(r), text: shown(r) }
    })
  }

  // The command "Run this job": the job whose CONTEXT.md is open.
  async runOpenJob(): Promise<void> {
    const file = this.app.workspace.getActiveFile()
    const job = file === null ? undefined : jobOf(file.path)
    if (job === undefined) {
      new Notice("Open a job's CONTEXT.md note first. A job is a folder named by its date inside docs/jobs/.")
      return
    }
    await this.runJob(job.project, job.name)
  }

  // ---- The panes and what waits

  async reveal(type: string): Promise<WorkspaceLeaf> {
    const { workspace } = this.app
    const leaf = workspace.getLeavesOfType(type)[0] ?? workspace.getRightLeaf(false) ?? workspace.getLeaf(true)
    if (leaf.view.getViewType() !== type) await leaf.setViewState({ type, active: true })
    await workspace.revealLeaf(leaf)
    return leaf
  }

  // The lean-gate pane, shown on a tab; `scroll` names the part to bring up.
  async showHome(tab: HomeTab, scroll = ''): Promise<void> {
    const home = this.app.workspace.getLeavesOfType(HOME_VIEW)[0]
    // A pane Obsidian has not built yet is built on this tab: the tab it was saved on would else be set after.
    if (home?.isDeferred === true) await home.setViewState({ type: HOME_VIEW, state: { tab } })
    const leaf = await this.reveal(HOME_VIEW)
    await leaf.loadIfDeferred?.()
    if (!(leaf.view instanceof HomeView)) return
    if (scroll !== '') leaf.view.state.scroll = scroll
    leaf.view.show(tab)
  }

  // Counts again a moment after a request file or the chats change. The files are followed once the vault has loaded.
  private followWaiting(): void {
    const { vault, workspace } = this.app
    const dir = `${LEAN_DIR}/requests`
    const touched = (file: TAbstractFile, old = ''): void => {
      if (file.path.startsWith(dir) || old.startsWith(dir)) this.countSoon()
    }
    workspace.onLayoutReady(() => {
      this.registerEvent(vault.on('create', f => touched(f)))
      this.registerEvent(vault.on('modify', f => touched(f)))
      this.registerEvent(vault.on('delete', f => touched(f)))
      this.registerEvent(vault.on('rename', (f, old) => touched(f, old)))
      this.registerEvent(workspace.on('layout-change', () => this.followChats()))
      this.registerEvent(workspace.on('active-leaf-change', () => this.followChats()))
      this.followChats()
      this.countSoon()
    })
  }

  // Every chat pane that is built (two panes, popout windows). One Obsidian has not loaded yet has no chats.
  chatPanes(): ChatView[] {
    return this.app.workspace.getLeavesOfType(CHAT_VIEW).flatMap(leaf => (leaf.view instanceof ChatView ? [leaf.view] : []))
  }

  // Follows the chats of each pane, and counts again when a pane comes or goes.
  private followChats(): void {
    const panes = this.chatPanes()
    const fresh = panes.filter(p => !this.followed.has(p.chats))
    for (const { chats } of fresh) {
      this.followed.add(chats)
      this.register(chats.onChange(() => {
        this.countSoon()
        this.chatHost.running.changed() // the strips and Home's list read the side sessions from the chats
      }))
    }
    if (fresh.length > 0 || panes.length !== this.chatPaneCount) this.countSoon()
    this.chatPaneCount = panes.length
  }

  private countSoon(): void {
    window.clearTimeout(this.counting)
    this.counting = window.setTimeout(() => void this.count(), 300)
  }

  private async count(): Promise<void> {
    const requests = await this.requests()
    // The chat that filed a request shows it above its input too (G11); a chat that needs you for those only is counted with them.
    const shownInChats = this.chatHost.showRequests(requests)
    const open = requests.filter(r => r.status === 'waiting').length
    const asking = this.chatPanes().flatMap(p => p.chats.list()).filter(c => c.state === 'needs-you' && !shownInChats.has(c.key)).length
    this.waiting = open + asking
    this.ribbon?.querySelector('.lg-ribbon-badge')?.remove()
    if (this.waiting > 0) this.ribbon?.createSpan({ cls: 'lg-ribbon-badge', text: String(this.waiting) })
    this.ribbon?.setAttribute('aria-label', this.waiting > 0 ? `lean-gate: ${this.waiting} waiting on you` : 'lean-gate: what waits on you')
    for (const leaf of this.app.workspace.getLeavesOfType(HOME_VIEW)) {
      if (!(leaf.view instanceof HomeView)) continue
      leaf.view.marks()
      leaf.view.chatsChanged()
    }
  }

  // Every open pane draws again when something changed.
  onChange(listener: () => void): () => void {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  changed(): void {
    for (const listener of this.listeners) listener()
  }
}

class LeanGateSettings extends PluginSettingTab {
  constructor(app: App, private readonly plugin: LeanGatePlugin) {
    super(app, plugin)
  }

  override display(): void {
    const { containerEl } = this
    containerEl.empty()
    new Setting(containerEl)
      .setName('Where lean-gate is')
      .setDesc('The lean-gate file, bin/lean-gate, inside the lean-gate folder. Leave this empty to use the copy Claude Code keeps in your .claude folder.')
      .addText(text =>
        text.setPlaceholder('E:/tools/lean-gate/bin/lean-gate').setValue(this.plugin.options.leanGate).onChange(async value => {
          this.plugin.options.leanGate = value.trim()
          await this.plugin.saveSettings()
        }),
      )
    new Setting(containerEl)
      .setName('Git Bash')
      .setDesc('The bash.exe that runs lean-gate on Windows. Leave this empty to look for Git for Windows in its usual places.')
      .addText(text =>
        text.setPlaceholder('C:/Program Files/Git/bin/bash.exe').setValue(this.plugin.options.bash).onChange(async value => {
          this.plugin.options.bash = value.trim()
          await this.plugin.saveSettings()
        }),
      )
    const answer = containerEl.createDiv({ cls: 'lg-muted', attr: { role: 'status', 'aria-live': 'polite' } })
    new Setting(containerEl)
      .setName('Check')
      .setDesc('Asks lean-gate which helpers it knows. Nothing is changed.')
      .addButton(button =>
        button.setButtonText('Check now').onClick(async () => {
          const found = this.plugin.problem()
          if (found !== undefined) {
            answer.setText(found)
            return
          }
          const { helpers, result } = await this.plugin.helpers()
          answer.setText(helpers.length > 0 ? `lean-gate answered: it knows ${helpers.length} helpers.` : shown(result))
        }),
      )
    containerEl.createEl('p', { cls: 'lg-muted', text: 'lean-gate keeps no key and no password in the vault. Where a helper needs one, the Work tab names the environment variable or the sign-in command.' })
    new Setting(containerEl)
      .setName('Everything else')
      .setDesc('Guardrails, who does what, How careful, the chat and its agents are in the lean-gate pane.')
      .addButton(button =>
        button
          .setButtonText('Open lean-gate settings')
          .setCta()
          .onClick(async () => {
            // Obsidian has no documented way to close its settings window.
            ;(this.app as unknown as { setting?: { close(): void } }).setting?.close()
            await this.plugin.showHome('settings')
          }),
      )
  }
}
