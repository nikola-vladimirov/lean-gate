// lean-gate's Obsidian plugin (4.0 P5): the vault as the control room. It never changes lean-gate's own settings files. Everything it
// does goes through the lean-gate command (an argument list, never a shell string) and shows what the command printed; the
// choices that are the owner's stay buttons the owner presses. Desktop only.
import { FileSystemAdapter, Notice, Plugin, PluginSettingTab, Setting, TFile, TFolder, type App } from 'obsidian'
import { homedir } from 'os'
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

export default class LeanGatePlugin extends Plugin {
  options: Settings = { ...DEFAULT_SETTINGS }
  // The helper picked in the Inspector for the next run; empty is the usual order.
  model = ''
  // The answer of the last Fix, kept here so the Health pane draws it again after it reads the list anew. The pane's Dismiss clears it.
  fixed: FixResult | undefined
  private busy = new Set<string>()
  private listeners = new Set<() => void>()
  private later: number | undefined

  override async onload(): Promise<void> {
    this.options = readSettings(await this.loadData())
    for (const pane of PANES) {
      this.registerView(pane.type, leaf => pane.make(leaf, this))
      this.addCommand({ id: `open-${pane.id}`, name: `Open ${pane.name}`, callback: () => void this.reveal(pane.type) })
    }
    this.addCommand({ id: 'run-this-job', name: 'Run this job', callback: () => void this.runOpenJob() })
    this.addRibbonIcon('inbox', 'lean-gate: what waits on you', () => void this.reveal(NOW))
    this.addSettingTab(new LeanGateSettings(this.app, this))
  }

  // Saved at every keystroke of a path; the open panes draw again once typing has stopped, not for every letter.
  async saveSettings(): Promise<void> {
    await this.saveData(this.options)
    window.clearTimeout(this.later)
    this.later = window.setTimeout(() => this.changed(), 800)
  }

  override onunload(): void {
    window.clearTimeout(this.later)
  }

  // ---- Where things are

  private adapter(): FileSystemAdapter | undefined {
    const a = this.app.vault.adapter
    return a instanceof FileSystemAdapter ? a : undefined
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

  async reveal(type: string): Promise<void> {
    const { workspace } = this.app
    const leaf = workspace.getLeavesOfType(type)[0] ?? workspace.getRightLeaf(false) ?? workspace.getLeaf(true)
    if (leaf.view.getViewType() !== type) await leaf.setViewState({ type, active: true })
    await workspace.revealLeaf(leaf)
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
  }
}
