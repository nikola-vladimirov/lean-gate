// The six panes and the two question windows. Thin on purpose: what a name may be, which command a button runs and what a line of its
// answer means are in lean.ts and parse.ts, which the tests cover. Text from a note or from the command is always set as text, never
// as HTML.
import { ItemView, Modal, Notice, type App, type WorkspaceLeaf } from 'obsidian'
import type { default as LeanGatePlugin, FixResult, JobItem } from './main'
import { MIN_WHY, carefulWord, checkWord, clip, describeHelper, fixPlan, inFolder, jobOf, kindWord, mapLimit, oneLine, plural, projectStatusArgs, signInFor, statusWord, verdictProblem } from './lean'
import { checkLine, parseContract, parseProjectStatus, type HealthFinding, type Model } from './parse'
import { shown } from './run'

interface PaneInfo {
  id: string
  name: string
  type: string
  icon: string
}
const INFO = {
  projects: { id: 'projects', name: 'Projects', type: 'lean-gate-projects', icon: 'folder' },
  now: { id: 'now', name: 'Now', type: 'lean-gate-now', icon: 'inbox' },
  running: { id: 'running', name: 'Running', type: 'lean-gate-running', icon: 'play' },
  inspector: { id: 'inspector', name: 'Inspector', type: 'lean-gate-inspector', icon: 'search' },
  providers: { id: 'providers', name: 'Providers', type: 'lean-gate-providers', icon: 'plug' },
  health: { id: 'health', name: 'Health', type: 'lean-gate-health', icon: 'heart-pulse' },
} satisfies Record<string, PaneInfo>
export const NOW = INFO.now.type

// ---- Small helpers for building the page

type Click = () => void | Promise<void>
const plain = (error: unknown): string => (error instanceof Error ? error.message : 'Something went wrong.')

// A button. Its work may take a while and may fail: it is dimmed while it works (so a second press does nothing), and a failure is
// told in a notice, never lost. `about` is what a row's button acts on, so a screen reader can tell the rows' buttons apart.
function button(parent: HTMLElement, label: string, click: Click, primary = false, about = ''): HTMLButtonElement {
  const b = parent.createEl('button', { text: label, ...(primary ? { cls: 'mod-cta' } : {}) })
  if (about !== '') b.setAttribute('aria-label', `${label} ${about}`)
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

// A button that looks like a link: for a name that opens a note.
function link(parent: HTMLElement, label: string, click: Click): HTMLButtonElement {
  const b = button(parent, label, click)
  b.addClass('lean-gate-link')
  return b
}

const heading = (parent: HTMLElement, text: string): HTMLElement => parent.createEl('h5', { text })
const muted = (parent: HTMLElement, text: string): HTMLElement => parent.createDiv({ cls: 'lean-gate-muted', text })
const list = (parent: HTMLElement): HTMLElement => parent.createEl('ul', { cls: 'lean-gate-list' })
const row = (parent: HTMLElement): HTMLElement => parent.createEl('li', { cls: 'lean-gate-row' })
const folderName = (project: string): string => (project === '' ? 'this vault' : project)

async function copy(text: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text)
    new Notice(`Copied: ${clip(text, 80)}`)
  } catch {
    new Notice('Could not copy. Select the command and copy it by hand.')
  }
}

// ---- Asking why (a Fix or a Redo needs a reason, which becomes a lesson)

class WhyModal extends Modal {
  private answered = false

  constructor(app: App, private readonly question: string, private readonly done: (why: string | undefined) => void) {
    super(app)
  }

  override onOpen(): void {
    const { contentEl } = this
    contentEl.createEl('h3', { text: this.question })
    contentEl.createEl('label', { text: `Why? At least ${MIN_WHY} characters; it is kept as a lesson.`, attr: { for: 'lean-gate-why' } })
    const input = contentEl.createEl('textarea', { cls: 'lean-gate-why', attr: { id: 'lean-gate-why', rows: 4 } })
    const hint = contentEl.createDiv({ cls: 'lean-gate-note is-error', attr: { role: 'alert' } })
    const submit = (): void => {
      const bad = verdictProblem('fixed', input.value)
      if (bad !== undefined) {
        hint.setText(bad)
        return
      }
      this.answered = true
      this.done(oneLine(input.value))
      this.close()
    }
    input.addEventListener('keydown', e => {
      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) submit()
    })
    const actions = contentEl.createDiv({ cls: 'lean-gate-actions' })
    button(actions, 'Save', submit, true)
    button(actions, 'Cancel', () => this.close())
    input.focus()
  }

  override onClose(): void {
    this.contentEl.empty()
    if (!this.answered) this.done(undefined)
  }
}

// The reason typed, or nothing when the owner cancelled.
export const askWhy = (app: App, question: string): Promise<string | undefined> => new Promise(resolve => new WhyModal(app, question, resolve).open())

// ---- Asking before a Fix (one can move files and take them out of the Claude folder, so the owner says yes first)

class FixModal extends Modal {
  private answered = false

  constructor(app: App, private readonly finding: HealthFinding, private readonly done: (yes: boolean) => void) {
    super(app)
  }

  override onOpen(): void {
    const { contentEl } = this
    contentEl.createEl('h3', { text: 'Run this Fix?' })
    contentEl.createEl('p', { cls: 'lean-gate-title', text: this.finding.title })
    for (const line of fixPlan(this.finding.fix)) contentEl.createEl('p', { text: line })
    const actions = contentEl.createDiv({ cls: 'lean-gate-actions' })
    button(actions, 'Yes, run it', () => {
      this.answered = true
      this.done(true)
      this.close()
    }, true)
    // The way out has the focus: a stray Enter never starts a Fix.
    button(actions, 'Cancel', () => this.close()).focus()
  }

  override onClose(): void {
    this.contentEl.empty()
    if (!this.answered) this.done(false)
  }
}

// Whether the owner said yes to the Fix. Closing the window or pressing Cancel is no.
export const askFix = (app: App, finding: HealthFinding): Promise<boolean> => new Promise(resolve => new FixModal(app, finding, resolve).open())

// ---- A pane: a title, a Refresh button, a line for messages and the body, drawn again whenever something changed

abstract class Pane extends ItemView {
  protected note: HTMLElement = createDiv()
  protected body: HTMLElement = createDiv()
  private turn = 0
  private stop: (() => void) | undefined

  constructor(leaf: WorkspaceLeaf, protected readonly plugin: LeanGatePlugin) {
    super(leaf)
  }

  // A getter on each pane class, not a field: Obsidian calls getViewType() inside ItemView's constructor, before fields are set.
  protected abstract get info(): PaneInfo

  protected abstract draw(into: HTMLElement): Promise<void>

  // A pane that follows more than the plugin's own changes (the Inspector follows the open note) adds its listeners here.
  protected listen(): void {}

  getViewType(): string {
    return this.info.type
  }

  getDisplayText(): string {
    return this.info.name
  }

  override getIcon(): string {
    return this.info.icon
  }

  override async onOpen(): Promise<void> {
    const root = this.contentEl
    root.empty()
    root.addClass('lean-gate-pane')
    const head = root.createDiv({ cls: 'lean-gate-head' })
    head.createEl('h4', { text: this.info.name })
    button(head, 'Refresh', () => this.refresh())
    this.note = root.createDiv({ cls: 'lean-gate-note', attr: { role: 'status', 'aria-live': 'polite' } })
    this.body = root.createDiv({ cls: 'lean-gate-body' })
    this.stop = this.plugin.onChange(() => void this.refresh())
    this.listen()
    await this.refresh()
  }

  override async onClose(): Promise<void> {
    this.stop?.()
    this.turn++
  }

  // Draws into a page that is not shown yet, and swaps it in only if no newer refresh has begun meanwhile.
  async refresh(): Promise<void> {
    const turn = ++this.turn
    const fresh = createDiv()
    this.say('Loading...')
    try {
      const problem = this.plugin.problem()
      if (problem === undefined) await this.draw(fresh)
      else fresh.createEl('p', { text: problem })
      if (turn !== this.turn) return
      this.body.replaceChildren(...Array.from(fresh.childNodes))
      this.say('')
    } catch (error) {
      if (turn === this.turn) this.say(plain(error), true)
    }
  }

  protected say(text: string, bad = false): void {
    this.note.setText(text)
    this.note.toggleClass('is-error', bad)
  }
}

// ---- Projects: each registered project in the vault and each folder with an AGENTS.md note, and how careful lean-gate is there

class ProjectsPane extends Pane {
  constructor(leaf: WorkspaceLeaf, plugin: LeanGatePlugin) {
    super(leaf, plugin)
  }

  protected get info(): PaneInfo {
    return INFO.projects
  }

  protected async draw(into: HTMLElement): Promise<void> {
    const projects = await this.plugin.projects()
    if (projects.length === 0) {
      muted(into, 'No project found. A project is a folder added to lean-gate, or a folder with an AGENTS.md note in it.')
      return
    }
    muted(into, 'How careful says how much lean-gate checks the work in a folder.')
    const items = list(into)
    const rows = projects.map(project => {
      const li = row(items)
      const agents = `${project}/AGENTS.md`
      if (this.plugin.hasNote(agents)) link(li, project, () => this.plugin.openNote(agents))
      else li.createDiv({ text: project })
      return { project, info: muted(li, 'Checking...') }
    })
    // The folders are asked four at a time and fill in as they answer, so the list shows at once.
    void mapLimit(rows, 4, async ({ project, info }) => {
      try {
        const r = await this.plugin.cli(projectStatusArgs(this.plugin.abs(project)), project)
        if (!r.ok) {
          info.setText(shown(r))
          return
        }
        const s = parseProjectStatus(r.out)
        const careful = s.mode === undefined ? 'How careful: not set.' : `How careful: ${carefulWord(s.mode)}.`
        const known = s.registered ? 'lean-gate knows this project.' : s.inside === undefined ? 'Not added to lean-gate yet.' : `Not added on its own (it is inside ${s.inside}).`
        info.setText(`${careful} ${known}`)
        if (s.modeWhy !== undefined) info.title = s.modeWhy
      } catch (error) {
        info.setText(plain(error))
      }
    })
  }
}

// ---- Now: what waits on the owner

function jobRow(plugin: LeanGatePlugin, parent: HTMLElement, item: JobItem, judging: boolean): void {
  const { project, row: job } = item
  const li = row(parent)
  const top = li.createDiv({ cls: 'lean-gate-title' })
  const note = inFolder(project, `docs/jobs/${job.name}/CONTEXT.md`)
  link(top, job.name, () => plugin.openNote(note))
  top.createSpan({ cls: 'lean-gate-muted', text: folderName(project) })
  muted(li, `${kindWord(job.kind)}. It may read ${plural(job.inputs, 'file')} and has ${plural(job.outputs, 'answer')}. Check: ${checkWord(job.check)}.`)
  const actions = li.createDiv({ cls: 'lean-gate-actions' })
  button(actions, 'Open', () => plugin.openNote(note), false, job.name)
  if (!judging) return
  button(actions, 'Accept', () => plugin.judge(project, job.name, 'accepted'), true, job.name)
  button(actions, 'Fix', () => plugin.judge(project, job.name, 'fixed'), false, job.name)
  button(actions, 'Redo', () => plugin.judge(project, job.name, 'redone'), false, job.name)
}

class NowPane extends Pane {
  constructor(leaf: WorkspaceLeaf, plugin: LeanGatePlugin) {
    super(leaf, plugin)
  }

  protected get info(): PaneInfo {
    return INFO.now
  }

  protected async draw(into: HTMLElement): Promise<void> {
    const [jobs, holes] = await Promise.all([this.plugin.jobs(), this.plugin.placeholders()])
    const waiting = jobs.items.filter(i => i.row.status === 'waiting')
    const failed = jobs.items.filter(i => i.row.status === 'failed')

    heading(into, 'Jobs waiting for you')
    if (waiting.length === 0) muted(into, 'No job is waiting for your answer.')
    else {
      muted(into, 'Accept it as it is, Fix it by hand, or Redo it. Fix and Redo ask why.')
      const items = list(into)
      for (const item of waiting) jobRow(this.plugin, items, item, true)
    }

    if (failed.length > 0) {
      heading(into, 'Jobs that failed their check')
      muted(into, 'A failed job stops. Mend what its check.md says, then run it again from the Inspector.')
      const items = list(into)
      for (const item of failed) jobRow(this.plugin, items, item, false)
    }

    heading(into, 'Files waiting for you to fill in')
    if (holes.items.length === 0) muted(into, 'No file is waiting for your input.')
    else {
      muted(into, 'Each starts with <!-- needs-input -->. Fill it in, then delete that first line.')
      const items = list(into)
      for (const { path, title } of holes.items) {
        const li = row(items)
        link(li, title, () => this.plugin.openNote(path))
        muted(li, path)
      }
    }
    muted(into, `Looked through ${holes.scanned} notes${holes.capped ? ' (only the first ones: there are more)' : ''}.`)

    if (jobs.problems.length > 0) {
      heading(into, 'Could not look at')
      const items = list(into)
      for (const problem of jobs.problems) row(items).setText(problem)
    }
  }
}

// ---- Running: what is running now, and the recent runs on each project's board

class RunningPane extends Pane {
  constructor(leaf: WorkspaceLeaf, plugin: LeanGatePlugin) {
    super(leaf, plugin)
  }

  protected get info(): PaneInfo {
    return INFO.running
  }

  protected async draw(into: HTMLElement): Promise<void> {
    const [jobs, boards] = await Promise.all([this.plugin.jobs(), this.plugin.runs()])

    heading(into, 'Running now')
    const running = jobs.items.filter(i => i.row.status === 'running')
    if (running.length === 0) muted(into, 'No job is running.')
    else {
      const items = list(into)
      for (const item of running) jobRow(this.plugin, items, item, false)
    }

    heading(into, 'Recent runs')
    if (boards.length === 0) muted(into, 'No run on any board yet.')
    for (const { project, runs } of boards) {
      into.createEl('h6', { text: folderName(project) })
      const items = list(into)
      for (const r of runs) {
        const li = row(items)
        const top = li.createDiv({ cls: 'lean-gate-title' })
        top.createSpan({ text: r.id })
        top.createSpan({ text: `Helper: ${r.model}` })
        muted(li, `${kindWord(r.kind)}. Brief: ${r.brief}`)
        muted(li, `${plural(r.files, 'file')} read${r.tokens === '' ? '' : `, ${r.tokens} tokens`}. ${r.verdict === '' ? 'Waiting for you.' : `${statusWord(r.verdict)}${r.why === '' ? '' : `: ${r.why}`}`}`)
      }
    }
  }
}

// ---- Inspector: the job whose CONTEXT.md is open

class InspectorPane extends Pane {
  // The note the pane drew for, and the job folder (with its slash) whose files are watched; empty when no job is open.
  private shown = ''
  private watched = ''
  private timer: number | undefined

  constructor(leaf: WorkspaceLeaf, plugin: LeanGatePlugin) {
    super(leaf, plugin)
  }

  protected get info(): PaneInfo {
    return INFO.inspector
  }

  // Follows the open note, and draws again when a note of the job is saved.
  protected override listen(): void {
    const { workspace, vault } = this.app
    const follow = (): void => {
      if ((workspace.getActiveFile()?.path ?? '') !== this.shown) void this.refresh()
    }
    this.registerEvent(workspace.on('file-open', follow))
    this.registerEvent(workspace.on('active-leaf-change', follow))
    this.registerEvent(
      vault.on('modify', file => {
        if (this.watched === '' || !file.path.startsWith(this.watched)) return
        window.clearTimeout(this.timer)
        this.timer = window.setTimeout(() => void this.refresh(), 600)
      }),
    )
  }

  override async onClose(): Promise<void> {
    window.clearTimeout(this.timer)
    await super.onClose()
  }

  protected async draw(into: HTMLElement): Promise<void> {
    const file = this.app.workspace.getActiveFile()
    const job = file === null ? undefined : jobOf(file.path)
    this.shown = file?.path ?? ''
    this.watched = job === undefined ? '' : `${inFolder(job.project, `docs/jobs/${job.name}`)}/`
    if (file === null || job === undefined) {
      muted(into, "Open a job's CONTEXT.md note to see it here. A job is a folder named by its date inside docs/jobs/.")
      return
    }
    const dir = inFolder(job.project, `docs/jobs/${job.name}`)
    const [text, check, scan] = await Promise.all([this.app.vault.cachedRead(file), this.plugin.readNote(`${dir}/check.md`), this.plugin.scan()])
    const c = parseContract(text)
    const line = checkLine(check)

    heading(into, job.name)
    const facts = into.createEl('dl', { cls: 'lean-gate-facts' })
    const fact = (name: string, value: string): void => {
      facts.createEl('dt', { text: name })
      facts.createEl('dd', { text: value })
    }
    fact('State', statusWord(c.status))
    fact('Kind of work', kindWord(c.kind))
    // The template's own line (<tool and model, ...>) is a blank to fill in, not a helper.
    if (c.worker !== '' && !/^<.*>$/.test(c.worker)) fact('Helper noted in the job', c.worker)
    fact('Check', line === '' ? 'none yet' : line)
    if (c.why !== '') fact('Last reason given', c.why)
    muted(into, folderName(job.project))

    heading(into, 'What the helper may read')
    if (c.inputs.length === 0) muted(into, 'The Inputs list names no file, so nothing would be sent.')
    else {
      muted(into, 'Only these files are sent. Edit the Inputs list in this note to change what the helper reads.')
      const items = list(into)
      for (const input of c.inputs) {
        const li = row(items)
        const path = inFolder(job.project, input)
        if (this.plugin.hasNote(path)) link(li, input, () => this.plugin.openNote(path))
        else li.createSpan({ text: /^<.*>$/.test(input) ? `${input} (not filled in yet)` : input })
      }
    }

    const key = `run:${inFolder(job.project, job.name)}`
    const waiting = c.status === 'waiting'
    heading(into, 'Run it')
    const choose = into.createDiv({ cls: 'lean-gate-actions' })
    choose.createEl('label', { text: 'Helper', attr: { for: 'lean-gate-helper' } })
    const select = choose.createEl('select', { cls: 'dropdown', attr: { id: 'lean-gate-helper' } })
    select.createEl('option', { text: 'The usual order (lean-gate chooses)', value: '' })
    const approved = scan.models.filter(m => m.approved)
    for (const m of approved) select.createEl('option', { text: modelLabel(m), value: m.id })
    select.value = approved.some(m => m.id === this.plugin.model) ? this.plugin.model : ''
    select.addEventListener('change', () => {
      this.plugin.model = select.value
    })
    if (approved.length === 0) muted(into, scan.scanned ? 'No helper is approved yet. In a terminal: lean-gate scan approve <helper>.' : 'lean-gate has not looked for helpers yet. In a terminal: lean-gate scan.')
    const actions = into.createDiv({ cls: 'lean-gate-actions' })
    const run = button(actions, 'Run this job', () => this.plugin.runJob(job.project, job.name), true)
    run.disabled = waiting || this.plugin.isBusy(key)
    if (waiting) muted(into, 'This job is waiting for your answer. Accept, Fix or Redo it before it runs again.')
    if (this.plugin.isBusy(key)) muted(into, 'Running now. This can take a few minutes.')
    if (waiting) {
      const judge = into.createDiv({ cls: 'lean-gate-actions' })
      button(judge, 'Accept', () => this.plugin.judge(job.project, job.name, 'accepted'), true)
      button(judge, 'Fix', () => this.plugin.judge(job.project, job.name, 'fixed'))
      button(judge, 'Redo', () => this.plugin.judge(job.project, job.name, 'redone'))
    }
  }
}

function modelLabel(m: Model): string {
  if (m.trial === 'pass') return m.id
  return `${m.id} (${m.trial === 'fail' ? 'try-out failed' : 'not tried out yet'})`
}

// ---- Providers: each helper, whether it is up, and how it signs in

class ProvidersPane extends Pane {
  constructor(leaf: WorkspaceLeaf, plugin: LeanGatePlugin) {
    super(leaf, plugin)
  }

  protected get info(): PaneInfo {
    return INFO.providers
  }

  protected async draw(into: HTMLElement): Promise<void> {
    const { helpers, result } = await this.plugin.helpers()
    if (helpers.length === 0) {
      into.createEl('p', { text: shown(result) })
      return
    }
    muted(into, 'The helpers lean-gate can send jobs to. lean-gate never signs in for you and never keeps a key: it shows the command to run, or the variable that holds the key.')
    const tools = (await this.plugin.scan()).tools
    const items = list(into)
    const rows = helpers.map(h => {
      const li = row(items)
      const top = li.createDiv({ cls: 'lean-gate-title' })
      top.createSpan({ text: h.name })
      top.createSpan({ cls: 'lean-gate-muted', text: h.source === 'built in' ? 'built in' : 'added by you' })
      muted(li, describeHelper(h))
      const status = muted(li, 'Checking...')
      const sign = signInFor(h)
      const how = muted(li, `Sign in: ${sign.text} `)
      const command = sign.command
      if (command !== undefined) {
        how.createEl('code', { text: command })
        button(how, 'Copy', () => copy(command), false, command)
      }
      if (sign.keyEnv !== undefined) {
        muted(li, `${sign.keyEnv} is ${this.plugin.hasKey(sign.keyEnv) ? 'set' : 'not set (set it in Windows, then restart Obsidian)'}.`)
      }
      return { h, status }
    })
    void mapLimit(rows, 6, async ({ h, status }) => {
      try {
        status.setText(await this.plugin.upText(h, tools))
      } catch (error) {
        status.setText(plain(error))
      }
    })
  }
}

// ---- Health: what lean-gate found in the Claude folder, each with a Fix button

// What the last Fix said. The command, when the Fix is the owner's, is in a box that can be selected and has a Copy button; it is never run
// from here. The printed words are under it, as text.
function fixResult(plugin: LeanGatePlugin, parent: HTMLElement, last: FixResult): void {
  const { command, headline, how } = last.shown
  const box = parent.createDiv({ cls: 'lean-gate-result', attr: { role: how === 'done' || how === 'yours' ? 'status' : 'alert' } })
  box.createDiv({ cls: 'lean-gate-title', text: last.title })
  box.createDiv({ text: headline })
  if (command !== undefined) {
    const field = box.createEl('textarea', { cls: 'lean-gate-command', text: command, attr: { 'aria-label': 'The command to run in a terminal', rows: Math.min(8, Math.ceil(command.length / 40)) } })
    field.readOnly = true
  }
  box.createEl('pre', { cls: 'lean-gate-output', text: last.text })
  const actions = box.createDiv({ cls: 'lean-gate-actions' })
  if (command !== undefined) button(actions, 'Copy', () => copy(command), true, 'the command')
  button(actions, 'Dismiss', () => {
    plugin.fixed = undefined
    box.remove()
  })
}

class HealthPane extends Pane {
  constructor(leaf: WorkspaceLeaf, plugin: LeanGatePlugin) {
    super(leaf, plugin)
  }

  protected get info(): PaneInfo {
    return INFO.health
  }

  protected async draw(into: HTMLElement): Promise<void> {
    if (this.plugin.fixed !== undefined) fixResult(this.plugin, into, this.plugin.fixed)
    const { report, result } = await this.plugin.health()
    if (report === undefined) {
      into.createEl('p', { text: result.ok ? `lean-gate answered, but not in a form this plugin reads. Is lean-gate up to date? ${clip(oneLine(shown(result)), 200)}` : shown(result) })
      return
    }
    if (report.findings.length === 0 && report.skipped === 0) muted(into, 'Nothing to fix.')
    if (report.findings.length > 0) {
      muted(into, 'What lean-gate found in your Claude folder. A Fix makes a backup first, then says what it did and how to undo it. A Fix that is yours to run shows you the command to run in a terminal.')
      const items = list(into)
      for (const finding of report.findings) {
        const li = row(items)
        li.createDiv({ cls: 'lean-gate-title', text: finding.title })
        for (const line of finding.lines) muted(li, line)
        button(li.createDiv({ cls: 'lean-gate-actions' }), 'Fix', () => this.plugin.fixFinding(finding), false, clip(finding.title, 80))
      }
      if (report.backups !== '') muted(into, `Backups and zips go to ${report.backups}.`)
    }
    if (report.skipped > 0) muted(into, `${plural(report.skipped, 'finding')} left out: lean-gate described ${report.skipped === 1 ? 'it' : 'them'} in a way this plugin does not read. In a terminal: lean-gate health.`)
  }
}

export const PANES = [
  { ...INFO.projects, make: (leaf: WorkspaceLeaf, plugin: LeanGatePlugin): ItemView => new ProjectsPane(leaf, plugin) },
  { ...INFO.now, make: (leaf: WorkspaceLeaf, plugin: LeanGatePlugin): ItemView => new NowPane(leaf, plugin) },
  { ...INFO.running, make: (leaf: WorkspaceLeaf, plugin: LeanGatePlugin): ItemView => new RunningPane(leaf, plugin) },
  { ...INFO.inspector, make: (leaf: WorkspaceLeaf, plugin: LeanGatePlugin): ItemView => new InspectorPane(leaf, plugin) },
  { ...INFO.providers, make: (leaf: WorkspaceLeaf, plugin: LeanGatePlugin): ItemView => new ProvidersPane(leaf, plugin) },
  { ...INFO.health, make: (leaf: WorkspaceLeaf, plugin: LeanGatePlugin): ItemView => new HealthPane(leaf, plugin) },
]
