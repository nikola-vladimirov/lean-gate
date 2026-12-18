// lean-gate's Obsidian plugin (4.0 P5): the vault as the control room. It never changes lean-gate's own settings files. Everything it
// does goes through the lean-gate command (an argument list, never a shell string) and shows what the command printed; the
// choices that are the owner's stay buttons the owner presses. Desktop only.
import { FileSystemAdapter, MarkdownView, Notice, Plugin, PluginSettingTab, Setting, TFile, TFolder, type App, type WorkspaceLeaf } from 'obsidian'
import { homedir } from 'os'
import { keysInEnv } from './agents'
import { APP_RECORDS_DEFAULT } from './app-records'
import { createEngine } from './chat'
import type { ChatAgent, Engine } from './chat-types'
import { CHAT_VIEW, ChatView } from './chat-view'
import { Host, ask, defaultClaudeExe, type HostBacking } from './host'
import { capOf, configOf, configWords, readChat, withCap, withoutConfig, type ChatData, type ChatSettings } from './host-parts'
import {
  DEFAULT_SETTINGS,
  LIST_HEALTH,
  LIST_HELPERS,
  LIST_JOBS,
  LIST_MODELS,
  LIST_PROJECTS,
  LIST_RUNS,
  byLower,
  clip,
  filterMatchers,
  fixShown,
  healthFixArgs,
  indexVault,
  inFolder,
  isExcluded,
  isPlaceholder,
  jobOf,
  launchFor,
  mapLimit,
  onPath,
  oneLine,
  placeholderTitle,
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
  vaultProjects,
} from './lean'
import { parseBoardExport, parseHealth, parseJobList, parseRunnerList, parseScanStatus, type Helper, type HealthFinding, type HealthReport, type JobRow, type RunRow, type Tool } from './parse'
import { isFile, probe, readHead, run, shown, type Result } from './run'
import { SESSIONS_VIEW, SessionsView } from './sessions-view'
import { PANES, askFix, askWhy, NOW } from './views'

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
// The last Fix pressed in the Health pane: which finding, how it ended and what it printed.
export interface FixResult {
  title: string
  shown: FixShown
  text: string
}

export default class LeanGatePlugin extends Plugin implements HostBacking {
  options: Settings = { ...DEFAULT_SETTINGS }
  // The helper picked in the Inspector for the next run; empty is the usual order.
  model = ''
  // The answer of the last Fix, kept here so the Health pane draws it again after it reads the list anew. The pane's Dismiss clears it.
  fixed: FixResult | undefined
  // The chat: its settings and its saved data share data.json with the two paths above. The host reads them from here at every use, and
  // onload replaces them with what was saved; they are declared before the host that is built from them.
  chatSettings: ChatSettings = readChat(undefined, APP_RECORDS_DEFAULT).settings
  chatData: ChatData = readChat(undefined, APP_RECORDS_DEFAULT).data
  chatEngine: Engine = createEngine()
  readonly chatHost: Host = new Host(this)
  private busy = new Set<string>()
  private listeners = new Set<() => void>()
  private later: number | undefined
  private saving: number | undefined
  private writes: Promise<void> = Promise.resolve()
  // The note the chat's wait was last told about, so a click on a pane that is not a note does not restart it.
  private seen: string | undefined

  override async onload(): Promise<void> {
    const saved: unknown = await this.loadData()
    this.options = readSettings(saved)
    // The chat's saved data is read before anything can save: a save writes what is held here.
    const chat = readChat(saved, APP_RECORDS_DEFAULT)
    this.chatSettings = chat.settings
    this.chatData = chat.data
    for (const pane of PANES) {
      this.registerView(pane.type, leaf => pane.make(leaf, this))
      this.addCommand({ id: `open-${pane.id}`, name: `Open ${pane.name}`, callback: () => void this.reveal(pane.type) })
    }
    this.addCommand({ id: 'run-this-job', name: 'Run this job', callback: () => void this.runOpenJob() })
    this.addRibbonIcon('inbox', 'lean-gate: what waits on you', () => void this.reveal(NOW))
    this.addSettingTab(new LeanGateSettings(this.app, this))
    try {
      this.startChat()
    } catch (error) {
      // The other panes are registered already: a chat that cannot start does not take them down.
      new Notice(`The lean-gate chat could not start: ${error instanceof Error ? error.message : 'something went wrong.'}`)
    }
  }

  // The chat's two panes, its commands and menus, and the wait before the open note's path is said to an idle chat.
  private startChat(): void {
    const { workspace } = this.app
    this.chatHost.setNoteDelay(this.chatSettings.noteDelaySec)
    this.registerView(CHAT_VIEW, leaf => new ChatView(leaf, this.chatHost))
    this.registerView(SESSIONS_VIEW, leaf => new SessionsView(leaf, this.chatHost))
    this.addCommand({ id: 'new-chat', name: 'New chat', callback: () => this.tell(this.chatHost.openChat({})) })
    this.addCommand({ id: 'open-sessions', name: 'Open sessions', callback: () => void this.reveal(SESSIONS_VIEW) })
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
      this.chatHost.noteOpened(path)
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
  // change, one at a time, each of what is held when its turn comes; unloading writes at once.
  persist(): void {
    window.clearTimeout(this.saving)
    this.saving = window.setTimeout(() => void this.flush(), SAVE_MS)
  }

  flush(): Promise<void> {
    window.clearTimeout(this.saving)
    this.saving = undefined
    this.writes = this.writes
      .then(() => this.saveData({ ...this.options, ...this.chatSettings, ledger: this.chatData.ledger, answers: this.chatData.answers, ownSessions: this.chatData.ownSessions, limits: this.chatData.limits, unsent: this.chatData.unsent }))
      .catch(() => {
        new Notice('lean-gate could not save its settings.')
      })
    return this.writes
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
    this.chatHost.dispose()
    this.chatEngine.stopAll()
    void this.flush()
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

  private async excludedFiles(): Promise<string[]> {
    try {
      const raw: unknown = JSON.parse(await this.app.vault.adapter.read(`${this.app.vault.configDir}/app.json`))
      const list = typeof raw === 'object' && raw !== null ? (raw as { userIgnoreFilters?: unknown }).userIgnoreFilters : undefined
      return Array.isArray(list) ? list.filter((x): x is string => typeof x === 'string') : []
    } catch {
      return []
    }
  }

  async index(): Promise<VaultIndex> {
    return indexVault(this.app.vault.getMarkdownFiles().map(f => f.path), filterMatchers(await this.excludedFiles()))
  }

  // The Projects pane's folders: every registered project inside the vault (`lean-gate project list`) and every folder with an
  // AGENTS.md. An older lean-gate without that command gives the AGENTS.md folders only.
  async projects(): Promise<string[]> {
    const matchers = filterMatchers(await this.excludedFiles())
    const { projects } = indexVault(this.app.vault.getMarkdownFiles().map(f => f.path), matchers)
    const r = await this.cli(LIST_PROJECTS, '')
    const folders = this.app.vault.getAllLoadedFiles().flatMap(f => (f instanceof TFolder ? [f.path] : []))
    const listed = r.ok ? vaultProjects(r.out, this.abs(''), folders) : undefined
    return listed === undefined ? projects : byLower(new Set([...projects, ...listed.filter(p => !isExcluded(`${p}/`, matchers))]))
  }

  // The notes whose first line says the owner still has to fill them in (D45). Only the first bytes of each note are read: 64 to
  // see the mark, and 2 KB more of each note that has it, for its title.
  async placeholders(): Promise<{ items: Placeholder[]; scanned: number; capped: boolean }> {
    const adapter = this.adapter()
    if (adapter === undefined) return { items: [], scanned: 0, capped: false }
    const matchers = filterMatchers(await this.excludedFiles())
    // Templates are copied and then filled in: the mark in a template waits on nobody.
    const all = this.app.vault.getMarkdownFiles().filter(f => !isExcluded(f.path, matchers) && !f.path.split('/').includes('_templates'))
    const files = all.slice(0, MAX_SCAN)
    const found = await mapLimit(files, 32, async f => {
      try {
        return isPlaceholder(await readHead(adapter.getFullPath(f.path), HEAD_BYTES)) ? f.path : ''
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
    return f instanceof TFile ? this.app.vault.cachedRead(f) : undefined
  }

  hasNote(path: string): boolean {
    return this.app.vault.getAbstractFileByPath(path) instanceof TFile
  }

  async openNote(path: string): Promise<void> {
    const f = this.app.vault.getAbstractFileByPath(path)
    if (f instanceof TFile) await this.app.workspace.getLeaf(false).openFile(f)
    else new Notice(`${path} is not in this vault.`)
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

  // One job is judged or run at a time: a second press while the first is working does nothing.
  private async working(key: string, label: string, work: () => Promise<void>): Promise<void> {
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
    await this.working(`judge:${inFolder(project, name)}`, name, async () => {
      const r = await this.cli(verdictArgs(name, word, why), project)
      new Notice(shown(r), 8000)
    })
  }

  async runJob(project: string, name: string): Promise<void> {
    await this.working(`run:${inFolder(project, name)}`, name, async () => {
      const args = runArgs(name, this.model)
      new Notice(`Running ${name} with ${this.model === '' ? 'the usual order of helpers' : this.model}. This can take a few minutes.`)
      const r = await this.cli(args, project, RUN_MS)
      new Notice(shown(r), 12000)
    })
  }

  // The Fix button of the Health pane. A window says what the Fix will do and that a backup is made first; on yes `health fix <id>` runs
  // once and its answer is kept for the pane. An exit 3 means the Fix is the owner's (or needs a choice): lean-gate printed the
  // command, the pane shows it to copy, and nothing here runs it or tries again.
  async fixFinding(finding: HealthFinding): Promise<void> {
    if (this.isBusy(FIX_KEY)) {
      new Notice('A Fix is already being worked on.')
      return
    }
    if (!(await askFix(this.app, finding))) return
    await this.working(FIX_KEY, 'A Fix', async () => {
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

  // ---- The panes

  async reveal(type: string): Promise<WorkspaceLeaf> {
    const { workspace } = this.app
    const leaf = workspace.getLeavesOfType(type)[0] ?? workspace.getRightLeaf(false) ?? workspace.getLeaf(true)
    if (leaf.view.getViewType() !== type) await leaf.setViewState({ type, active: true })
    await workspace.revealLeaf(leaf)
    return leaf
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
  // What the last import said. Kept here because pressing the button draws the page again.
  private imported = ''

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
    const answer = containerEl.createDiv({ cls: 'lean-gate-note', attr: { role: 'status', 'aria-live': 'polite' } })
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
    containerEl.createEl('p', { cls: 'lean-gate-muted', text: 'lean-gate keeps no key and no password in the vault. Where a helper needs one, the Providers pane names the environment variable or the sign-in command.' })
    this.chatSection()
  }

  // The chat's settings. A change is kept at once in memory (the host reads it from there) and written to data.json a moment later.
  private chatSection(): void {
    const { containerEl } = this
    const { chatSettings: s, chatHost: host } = this.plugin
    const save = (): void => this.plugin.persist()

    new Setting(containerEl).setName('Chat').setHeading()
    containerEl.createEl('p', { cls: 'lean-gate-muted', text: "A chat agent is a program that runs on this computer when a chat starts. API keys are kept in Obsidian's secret storage, never in the vault." })
    new Setting(containerEl).setName('Chat agent to start with').addDropdown(drop => {
      for (const a of host.agents()) drop.addOption(a.id, a.name)
      drop.setValue(host.defaultAgentId()).onChange(value => {
        s.defaultAgent = value
        save()
      })
    })
    new Setting(containerEl)
      .setName('Pay with')
      .setDesc("Account is the chat agent's own sign-in. API key is the key set below, paid per use.")
      .addDropdown(drop =>
        drop.addOption('account', 'Account').addOption('api', 'API key').setValue(s.defaultPool).onChange(value => {
          s.defaultPool = value === 'api' ? 'api' : 'account'
          save()
        }),
      )
    new Setting(containerEl)
      .setName('Send the open note after (seconds)')
      .setDesc('When a note has stayed open this long and the chat is waiting, its path is sent to the chat. 0 means never.')
      .addText(text => {
        text.inputEl.type = 'number'
        text.inputEl.min = '0'
        text.setValue(String(s.noteDelaySec)).onChange(value => {
          const seconds = Number(value)
          if (value.trim() === '' || !Number.isFinite(seconds) || seconds < 0) return
          s.noteDelaySec = Math.min(3600, seconds)
          host.setNoteDelay(s.noteDelaySec)
          save()
        })
      })
    new Setting(containerEl)
      .setName('Claude app sessions folder')
      .setDesc('Read only. Where the Claude desktop app keeps its session records, so those sessions are in the list too. Empty leaves them out.')
      .addText(text =>
        text.setPlaceholder(APP_RECORDS_DEFAULT).setValue(s.appRecordsDir).onChange(value => {
          s.appRecordsDir = value.trim()
          save()
        }),
      )
    new Setting(containerEl)
      .setName('Path to claude.exe')
      .setDesc('The native claude.exe the Claude Code chat runs. Empty looks for it on the PATH, then in .local/bin.')
      .addText(text =>
        text.setPlaceholder(defaultClaudeExe()).setValue(s.claudeExe).onChange(value => {
          s.claudeExe = value.trim()
          save()
        }),
      )

    new Setting(containerEl).setName('Chat agents').setHeading()
    new Setting(containerEl)
      .setName('Import from Agent Client')
      .setDesc("Copies the command, arguments and on/off switch of each agent from the Agent Client plugin's settings in this vault. Its keys and environment are not copied.")
      .addButton(button =>
        button.setButtonText('Import').onClick(async () => {
          this.imported = await host.importFromAgentClient()
          new Notice(this.imported)
          this.display()
        }),
      )
    containerEl.createDiv({ cls: 'lean-gate-note', text: this.imported, attr: { role: 'status', 'aria-live': 'polite' } })
    for (const agent of s.chatAgents) this.agentRows(agent)
  }

  // One chat agent: its switch, and, while it is on, its command, arguments, pools, daily API limit and API key.
  private agentRows(a: ChatAgent): void {
    const { containerEl } = this
    const { chatSettings: s, chatHost: host } = this.plugin
    const save = (): void => this.plugin.persist()

    new Setting(containerEl)
      .setName(a.name)
      .setDesc(a.enabled ? `Runs ${[a.command, ...a.args].join(' ')}` : 'Switched off.')
      .addToggle(toggle =>
        toggle.setValue(a.enabled).onChange(on => {
          a.enabled = on
          save()
          this.display()
        }),
      )
    if (!a.enabled) return
    new Setting(containerEl).setName(`${a.name}: command`).addText(text =>
      text.setValue(a.command).onChange(value => {
        a.command = value.trim()
        save()
      }),
    )
    // shortcut: the arguments are split at spaces, so one that holds a space cannot be written here; edit data.json for that.
    new Setting(containerEl)
      .setName(`${a.name}: arguments`)
      .setDesc('Separated by spaces.')
      .addText(text =>
        text.setValue(a.args.join(' ')).onChange(value => {
          a.args = value.split(/\s+/).filter(x => x !== '')
          save()
        }),
      )
    // The model, the effort and the speed are picked in the chat header; the pick is kept for this agent, and a new chat starts with it.
    const kept = configOf(s.chatConfig, a.id)
    const none = Object.keys(kept).length === 0
    new Setting(containerEl)
      .setName(`${a.name}: remembered model and settings`)
      .setDesc(none ? 'Nothing yet. Pick a model in the chat header, and the next new chat starts with it.' : `New chats start with: ${configWords(kept)}. A session you resume keeps its own.`)
      .addButton(button =>
        button
          .setButtonText('Forget')
          .setDisabled(none)
          .onClick(() => {
            s.chatConfig = withoutConfig(s.chatConfig, a.id)
            save()
            this.display()
          }),
      )
    // An agent without a key variable has no API pool to offer.
    if (a.keyVars.length === 0) return
    new Setting(containerEl)
      .setName(`${a.name}: pays with`)
      .setDesc(`The API key is given to the agent as ${a.keyVars[0] ?? 'its key variable'}, and only on the API key pool.`)
      .addDropdown(drop =>
        drop
          .addOption('account', 'Account only')
          .addOption('api', 'API key only')
          .addOption('both', 'Account and API key')
          .setValue(a.pools.length > 1 ? 'both' : a.pools[0] ?? 'account')
          .onChange(value => {
            a.pools = value === 'both' ? ['account', 'api'] : value === 'api' ? ['api'] : ['account']
            save()
            this.display()
          }),
      )
    if (!a.pools.includes('api')) return
    new Setting(containerEl)
      .setName(`${a.name}: daily API limit (USD)`)
      .setDesc('Past this much spent today, every API turn is refused (yours and the note context) until tomorrow or until you raise it. A turn already running is not cut off: its price is known only when it ends, so one long turn can go past the limit. Empty means no limit.')
      .addText(text => {
        text.inputEl.type = 'number'
        text.inputEl.min = '0'
        const cap = capOf(s.capUsd, a.id)
        text.setPlaceholder('No limit').setValue(cap === undefined ? '' : String(cap)).onChange(value => {
          const usd = Number(value)
          s.capUsd = withCap(s.capUsd, a.id, value.trim() !== '' && Number.isFinite(usd) && usd > 0 ? usd : 0)
          save()
        })
      })
    const store = host.hasSecretStore()
    // Only whether there is a key is shown, never the key.
    const state = (): string => (!store ? 'This version of Obsidian has no secret storage (it needs 1.11.4 or later), so a key cannot be set.' : host.hasKey(a.id) ? 'key set' : 'no key')
    const key = new Setting(containerEl).setName(`${a.name}: API key`).setDesc(state())
    key.addButton(button =>
      button
        .setButtonText('Set API key')
        .setDisabled(!store)
        .onClick(async () => {
          const value = await ask(this.app, {
            title: `API key for ${a.name}`,
            lines: ["The key is kept in Obsidian's secret storage, not in the vault, and is shown nowhere. Save the field empty to remove the key."],
            input: { label: 'API key', value: '', secret: true },
            yes: 'Save',
          })
          if (value === undefined) return
          try {
            host.setKey(a.id, value)
            key.setDesc(state())
          } catch (error) {
            new Notice(error instanceof Error ? error.message : 'The key could not be saved.')
          }
        }),
    )
  }
}
