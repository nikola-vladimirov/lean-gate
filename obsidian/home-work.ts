// The Work tab: the job whose note is open, what the chats started, every job by state, the recent runs on the boards, and the helpers
// jobs can go to.
import type { JobItem } from './main'
import type { HomeView, Part } from './home'
import { actions, button, chip, commandError, copy, item, link, list, muted, section, select } from './home-ui'
import { checkWord, describeHelper, inFolder, jobOf, kindWord, mapLimit, plural, signInFor, statusWord } from './lean'
import { checkLine, parseContract, type Model } from './parse'
import { shown } from './run'
import { KIND_WORDS, canStop, howToStop, isGoing, stateWords, timeOf, type Row } from './running'
import { hasOutput, outputWords } from './running-view'

const folderName = (project: string): string => (project === '' ? 'this vault' : project)
const jobNote = (project: string, name: string): string => inFolder(project, `docs/jobs/${name}/CONTEXT.md`)

// One job in a list: its name opens its note; a job that waits takes the owner's answer here.
export function jobRow(view: HomeView, li: HTMLElement, { project, row: job }: JobItem): void {
  const { plugin } = view
  const key = `${project}/${job.name}`
  const note = jobNote(project, job.name)
  const head = li.createDiv({ cls: 'lg-head' })
  link(head, job.name, () => plugin.openNote(note), `job:${key}`)
  head.createSpan({ cls: 'lg-muted', text: folderName(project) })
  chip(head, statusWord(job.status), job.status === 'failed' ? 'bad' : job.status === 'waiting' || job.status === 'running' ? 'warn' : '')
  muted(li, `${kindWord(job.kind)}. It may read ${plural(job.inputs, 'file')} and has ${plural(job.outputs, 'answer')}. Check: ${checkWord(job.check)}.`)
  if (job.status !== 'waiting') return
  const row = actions(li)
  button(row, 'Accept', () => plugin.judge(project, job.name, 'accepted'), { key: `accept:${key}`, primary: true, about: job.name })
  button(row, 'Fix', () => plugin.judge(project, job.name, 'fixed'), { key: `fix:${key}`, about: job.name })
  button(row, 'Redo', () => plugin.judge(project, job.name, 'redone'), { key: `redo:${key}`, about: job.name })
}

const modelLabel = (m: Model): string => (m.trial === 'pass' ? m.id : `${m.id} (${m.trial === 'fail' ? 'try-out failed' : 'not tried out yet'})`)

// The job whose CONTEXT.md note is open: what it is, what the helper may read, and running or judging it.
async function openJob(into: HTMLElement, view: HomeView): Promise<void> {
  const { plugin } = view
  const file = plugin.app.workspace.getActiveFile()
  const job = file === null ? undefined : jobOf(file.path)
  if (file === null || job === undefined) return
  const dir = inFolder(job.project, `docs/jobs/${job.name}`)
  watched = `${dir}/`
  const [text, check, scan] = await Promise.all([plugin.readNote(file.path), plugin.readNote(`${dir}/check.md`), plugin.scan()])
  if (text === undefined) return
  const c = parseContract(text)
  const box = into.createDiv({ cls: 'lg-card' })
  box.createDiv({ cls: 'lg-strong', text: `This job: ${job.name}` })
  const facts = box.createEl('dl', { cls: 'lg-facts' })
  const fact = (name: string, value: string): void => {
    facts.createEl('dt', { text: name })
    facts.createEl('dd', { text: value })
  }
  fact('State', statusWord(c.status))
  fact('Kind of work', kindWord(c.kind))
  // The template's own line (<tool and model, ...>) is a blank to fill in, not a helper.
  if (c.worker !== '' && !/^<.*>$/.test(c.worker)) fact('Helper noted in the job', c.worker)
  fact('Check', checkLine(check) === '' ? 'none yet' : checkLine(check))
  if (c.why !== '') fact('Last reason given', c.why)
  fact('Project', folderName(job.project))

  box.createDiv({ cls: 'lg-strong', text: 'What the helper may read' })
  if (c.inputs.length === 0) muted(box, 'The Inputs list names no file, so nothing would be sent.')
  else {
    muted(box, 'Only these files are sent. Edit the Inputs list in this note to change what the helper reads.')
    const items = list(box)
    for (const input of c.inputs) {
      const li = item(items)
      const path = inFolder(job.project, input)
      if (plugin.hasFile(path)) link(li, plugin.hasNote(path) ? input : `${input} (show in folder)`, () => plugin.openNote(path), `read:${input}`)
      else li.createSpan({ text: /^<.*>$/.test(input) ? `${input} (not filled in yet)` : input })
    }
  }

  const waiting = c.status === 'waiting'
  const busy = plugin.isBusy(`run:${inFolder(job.project, job.name)}`)
  const choose = actions(box)
  choose.createSpan({ text: 'Helper' })
  const approved = scan.models.filter(m => m.approved)
  // A pick that is not in the list any more is not kept: Run uses what the list shows.
  if (!approved.some(m => m.id === plugin.model)) plugin.model = ''
  select(choose, {
    key: 'helper',
    value: plugin.model,
    label: 'Helper to run this job',
    choices: [{ value: '', label: 'The usual order (lean-gate chooses)' }, ...approved.map(m => ({ value: m.id, label: modelLabel(m) }))],
    change: value => {
      plugin.model = value
    },
  })
  if (approved.length === 0) muted(box, scan.scanned ? 'No helper is approved yet. In a terminal: lean-gate scan approve <helper>.' : 'lean-gate has not looked for helpers yet. In a terminal: lean-gate scan.')
  const row = actions(box)
  const run = button(row, 'Run this job', () => plugin.runJob(job.project, job.name), { key: 'run-job', primary: true, about: job.name })
  run.disabled = waiting || busy
  if (waiting) {
    muted(box, 'This job is waiting for your answer. Accept, Fix or Redo it before it runs again.')
    const judge = actions(box)
    button(judge, 'Accept', () => plugin.judge(job.project, job.name, 'accepted'), { key: 'accept-open', primary: true, about: job.name })
    button(judge, 'Fix', () => plugin.judge(job.project, job.name, 'fixed'), { key: 'fix-open', about: job.name })
    button(judge, 'Redo', () => plugin.judge(job.project, job.name, 'redone'), { key: 'redo-open', about: job.name })
  }
  if (busy) muted(box, 'Running now. This can take a few minutes.')
}
let watched = ''

const GROUPS: [status: string[], title: string][] = [
  [['waiting'], 'Waiting for you'],
  [['running'], 'Running'],
  [['failed'], 'Failed their check'],
  [['draft'], 'Not run yet'],
]

async function jobs(into: HTMLElement, view: HomeView): Promise<void> {
  const problem = view.plugin.problem()
  if (problem !== undefined) {
    muted(into, problem)
    return
  }
  const found = await view.plugin.jobs()
  if (found.items.length === 0) muted(into, 'No job yet. A job is a folder named by its date inside docs/jobs/.')
  for (const [status, title] of GROUPS) {
    const rows = found.items.filter(i => status.includes(i.row.status))
    if (rows.length === 0) continue
    into.createEl('h4', { text: title })
    if (status.includes('failed')) muted(into, 'A failed job stops. Mend what its check.md says, then open its note and run it again.')
    const items = list(into)
    for (const row of rows) jobRow(view, item(items), row)
  }
  const done = found.items.filter(i => !GROUPS.some(([s]) => s.includes(i.row.status)))
  if (done.length > 0) {
    const items = list(section(into, 'done-jobs', `Done (${done.length})`, false))
    for (const row of done) jobRow(view, item(items), row)
  }
  if (found.problems.length > 0) {
    into.createEl('h4', { text: 'Could not look at' })
    for (const p of found.problems) muted(into, p)
  }
}

async function runs(into: HTMLElement, view: HomeView): Promise<void> {
  const problem = view.plugin.problem()
  if (problem !== undefined) return
  const boards = await view.plugin.runs()
  if (boards.length === 0) muted(into, 'No run on any board yet.')
  for (const { project, runs: rows } of boards) {
    into.createEl('h4', { text: folderName(project) })
    const items = list(into)
    for (const r of rows) {
      const li = item(items)
      const head = li.createDiv({ cls: 'lg-head' })
      head.createSpan({ cls: 'lg-strong', text: r.id })
      head.createSpan({ text: `Helper: ${r.model}` })
      muted(li, `${kindWord(r.kind)}. Brief: ${r.brief}`)
      muted(li, `${plural(r.files, 'file')} read${r.tokens === '' ? '' : `, ${r.tokens} tokens`}. ${r.verdict === '' ? 'Waiting for you.' : `${statusWord(r.verdict)}${r.why === '' ? '' : `: ${r.why}`}`}`)
    }
  }
}

async function helpers(into: HTMLElement, view: HomeView): Promise<void> {
  const { plugin } = view
  const problem = plugin.problem()
  if (problem !== undefined) return
  const { helpers: found, result } = await plugin.helpers()
  if (found.length === 0) {
    if (result.ok) muted(into, shown(result))
    else commandError(into, 'The helpers could not be read:', result, 'helpers-error')
    return
  }
  muted(into, 'lean-gate never signs in for you and never keeps a key: it shows the command to run, or the variable that holds the key.')
  const tools = (await plugin.scan()).tools
  const items = list(into)
  const rows = found.map(h => {
    const li = item(items)
    const head = li.createDiv({ cls: 'lg-head' })
    head.createSpan({ cls: 'lg-strong', text: h.name })
    head.createSpan({ cls: 'lg-muted', text: h.source === 'built in' ? 'built in' : 'added by you' })
    const status = chip(head, 'Checking')
    muted(li, describeHelper(h))
    const sign = signInFor(h)
    const how = muted(li, `Sign in: ${sign.text} `)
    const command = sign.command
    if (command !== undefined) {
      const line = how.createDiv({ cls: 'lg-command' })
      line.createEl('code', { text: command })
      button(line, 'Copy', () => copy(command), { key: `copy:${h.name}`, about: command })
    }
    if (sign.keyEnv !== undefined) muted(li, `${sign.keyEnv} is ${plugin.hasKey(sign.keyEnv) ? 'set' : 'not set (set it in Windows, then restart Obsidian)'}.`)
    return { h, status }
  })
  // The states fill in as each answers, after the list is on screen.
  void mapLimit(rows, 6, async ({ h, status }) => {
    try {
      status.setText(await plugin.upText(h, tools))
    } catch (error) {
      status.setText(error instanceof Error ? error.message : 'Unknown')
    }
  })
}

// What every chat started that runs now or finished today (G7, G8): the list of the strip above a chat's input, with its chat.
function started(into: HTMLElement, view: HomeView): void {
  const rows = view.plugin.chatHost.running.home()
  view.ticks.delete('started')
  if (rows.length === 0) {
    muted(into, 'Nothing a chat started is running, and nothing has finished today.')
    return
  }
  // The view's half-minute tick is soon enough for a time, and for a run's tab the owner closed.
  if (rows.some(r => isGoing(r.item))) view.ticks.set('started', () => view.refresh('started'))
  const items = list(into)
  for (const row of rows) startedRow(item(items), view, row)
}

function startedRow(li: HTMLElement, view: HomeView, { key, chat, open, item: work }: Row): void {
  const store = view.plugin.chatHost.running
  const id = `started:${key}:${work.id}`
  const about = `${KIND_WORDS[work.kind]} ${work.title}`
  const head = li.createDiv({ cls: 'lg-head' })
  head.createSpan({ cls: 'lg-strong', text: work.title })
  head.createSpan({ cls: 'lg-muted', text: KIND_WORDS[work.kind] })
  chip(head, stateWords(work), work.state === 'failed' ? 'bad' : work.cut === true ? 'warn' : '')
  const ended = work.ended === undefined ? '' : `, ended ${new Date(work.ended).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
  const where = muted(li, `${timeOf(work, Date.now())}${ended}. Chat: `)
  if (open) link(where, chat, () => store.show(key), `${id}:chat`)
  else where.appendText(`${chat} (closed)`)
  const how = howToStop(work)
  if (how !== '') muted(li, how)
  const bar = actions(li)
  // An agent's card is only there while its chat is open.
  if (work.side !== undefined || work.run?.tab === true || (open && work.card !== undefined)) {
    const look = async (): Promise<void> => {
      if (work.card !== undefined) await store.show(key)
      await store.open(key, work)
    }
    button(bar, 'Open', look, { key: `${id}:open`, about })
  }
  if (canStop(work)) button(bar, 'Stop', () => store.stop(key, work), { key: `${id}:stop`, about })
  if (!hasOutput(work)) return
  const box = li.createEl('details', { attr: { 'data-key': `${id}:output` } })
  box.createEl('summary', { text: 'Output', attr: { 'data-key': `${id}:output:summary`, 'aria-label': `Output of ${about}` } })
  const pre = box.createEl('pre', { cls: 'lg-code', attr: { tabindex: 0 } })
  box.addEventListener('toggle', () => {
    if (box.open) void outputWords(store, key, work).then(text => pre.setText(text))
  })
}

export const WORK_PARTS: Part[] = [
  { key: 'open-job', draw: openJob, follows: ['open-note'], watch: p => watched !== '' && p.startsWith(watched) },
  { key: 'started', title: 'Started by chats', draw: started, follows: ['chats'] },
  { key: 'jobs', title: 'Jobs', draw: jobs, watch: p => p.includes('docs/jobs/'), wait: 2000 },
  { key: 'runs', title: 'Runs on the boards', draw: runs, watch: p => p.endsWith('docs/BOARD.md'), wait: 2000 },
  { key: 'helpers', title: 'Helpers', draw: helpers },
]
