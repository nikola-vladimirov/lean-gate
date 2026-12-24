// The Home tab: what waits for the owner. Requests first (with the exact command each would run), then the chats that need the
// owner or are running, the jobs running or waiting, the files left for the owner to fill in, and the account limits.
import { Notice } from 'obsidian'
import type { Limit } from './chat-types'
import { asOf, until } from './chat-view-parts'
import { ago, commandLine, type RequestItem } from './home-model'
import type { HomeView, Part } from './home'
import { NOTICES_PART } from './home-notices'
import { actions, button, chip, item, link, list, muted, section } from './home-ui'
import { jobRow } from './home-work'
import type { Project } from '../core/projectsmd'
import { shownLine, shownText } from './request-card'
import { shown } from './run'
import { projectsOf } from './settings-io'
import { samePath } from './settings-model'

// An answered request stays on show this long; older ones are under Answered.
const FRESH_MS = 60 * 60_000
const OLDER = 20
const WORDS: Record<RequestItem['status'], [string, '' | 'warn' | 'bad' | 'good']> = {
  waiting: ['Waiting', 'warn'],
  running: ['Running', 'warn'],
  approved: ['Approved', 'good'],
  declined: ['Declined', ''],
  failed: ['Failed', 'bad'],
}

const folderName = (path: string): string => path.replace(/\\/g, '/').replace(/\/+$/, '').split('/').pop() ?? path
const projectName = (from: string, projects: Project[]): string => projects.find(p => samePath(p.path, from))?.name ?? folderName(from)

async function requests(into: HTMLElement, view: HomeView): Promise<void> {
  const { plugin } = view
  const problem = plugin.problem()
  if (problem !== undefined) {
    muted(into, problem)
    return
  }
  // From the files: the first thing on Home does not wait for a process to start.
  const all = await plugin.requests()
  const projects = await projectsOf(plugin)
  const now = Date.now()
  const open = all.filter(r => r.status === 'waiting' || r.status === 'running')
  const done = all.filter(r => !open.includes(r))
  const recent = done.filter(r => now - Date.parse(r.answered) < FRESH_MS)
  if (open.length === 0) muted(into, 'Nothing is waiting for your answer.')
  const cards = list(into)
  for (const r of [...open, ...recent]) card(item(cards), r, view, projectName(r.from, projects), now)
  const older = done.filter(r => !recent.includes(r)).slice(0, OLDER)
  if (older.length > 0) {
    const items = list(section(into, 'answered', `Answered earlier (${older.length})`, false))
    for (const r of older) card(item(items), r, view, projectName(r.from, projects), now)
  }
}

function card(li: HTMLElement, r: RequestItem, view: HomeView, project: string, now: number): void {
  const head = li.createDiv({ cls: 'lg-head' })
  head.createSpan({ cls: 'lg-strong', text: shownLine(r.title) })
  const [word, kind] = WORDS[r.status]
  if (r.status !== 'waiting') chip(head, word, kind)
  if (r.why !== '') li.createDiv({ cls: 'lg-why', text: shownText(r.why) })
  if (r.run.length > 0) li.createEl('pre', { cls: 'lg-code', text: shownLine(commandLine(r.run)), attr: { tabindex: 0, 'data-key': `cmd:${r.id}`, 'aria-label': 'The command this runs' } })
  else if (r.status === 'waiting') muted(li, 'No command: approving only says yes.')
  const meta = muted(li, `${project === '' ? 'the vault' : shownLine(project)}, asked ${ago(r.asked, now)}`)
  meta.title = shownLine(r.from)
  if (r.status === 'waiting') decide(li, r, view)
  else if (r.status !== 'running') {
    muted(li, `Answered ${ago(r.answered, now)}${r.exit === undefined || r.exit === 0 ? '' : `, the command ended with exit ${r.exit}`}.`)
    if (r.answer.trim() !== '') li.createEl('pre', { cls: 'lg-code', text: shownText(r.answer.trim()), attr: { tabindex: 0, 'data-key': `answer:${r.id}`, 'aria-label': 'The answer' } })
  }
}

function decide(li: HTMLElement, r: RequestItem, view: HomeView): void {
  const { plugin, state } = view
  const about = shownLine(r.title) // also the button's tooltip
  // Only a real click or key of the owner answers: a click a script makes reaches no button of this request.
  li.addEventListener(
    'click',
    e => {
      if (!e.isTrusted) e.stopPropagation()
    },
    true,
  )
  const row = actions(li)
  button(
    row,
    'Approve',
    async () => {
      const outcome = await plugin.chatHost.requestDesk.answer(r, { yes: true })
      if (outcome !== undefined) new Notice(shown(outcome.result), 12000)
    },
    { key: `approve:${r.id}`, primary: true, about },
  )
  button(
    row,
    'Decline',
    () => {
      state.declining = state.declining === r.id ? '' : r.id
      state.focus = state.declining === '' ? '' : `why:${r.id}`
      view.refresh('requests', 0)
    },
    { key: `decline:${r.id}`, about },
  )
  if (state.declining !== r.id) return
  const form = li.createDiv({ cls: 'lg-form' })
  const why = form.createEl('textarea', { cls: 'lg-area', attr: { rows: 2, 'data-key': `why:${r.id}`, 'aria-label': `Why decline ${r.title} (optional)`, placeholder: 'Why (optional)' } })
  why.addEventListener('input', () => {
    why.dataset.dirty = '1'
  })
  const yes = actions(form)
  button(
    yes,
    'Decline it',
    async () => {
      const outcome = await plugin.chatHost.requestDesk.answer(r, { yes: false, why: why.value })
      if (outcome === undefined) return
      new Notice(outcome.result.ok ? `Declined: ${shownLine(r.title)}` : shown(outcome.result), 8000)
      if (outcome.result.ok) state.declining = ''
    },
    { key: `declined:${r.id}`, primary: true, about },
  )
  button(
    yes,
    'Cancel',
    () => {
      state.declining = ''
      state.focus = `decline:${r.id}`
      view.refresh('requests', 0)
    },
    { key: `cancel:${r.id}`, about },
  )
}

// ---- Chats

async function chats(into: HTMLElement, view: HomeView): Promise<void> {
  const { plugin } = view
  const rows = plugin
    .chatPanes()
    .flatMap(pane => pane.chats.list().map(c => ({ pane, c })))
    .filter(({ c }) => c.state === 'needs-you' || c.state === 'working')
    .sort((a, b) => Number(b.c.state === 'needs-you') - Number(a.c.state === 'needs-you') || b.c.lastActivity - a.c.lastActivity)
  if (rows.length === 0) {
    muted(into, 'No chat is running or waiting for you.')
    return
  }
  const names = new Map(plugin.chatHost.agents().map(a => [a.id, a.name]))
  const items = list(into)
  for (const { pane, c } of rows) {
    const li = item(items)
    const head = li.createDiv({ cls: 'lg-head' })
    link(
      head,
      c.title === '' ? 'New chat' : c.title,
      async () => {
        pane.chats.show(c.key)
        await plugin.app.workspace.revealLeaf(pane.leaf)
      },
      `chat:${c.key}`,
    )
    chip(head, c.state === 'needs-you' ? 'Needs you' : 'Working', c.state === 'needs-you' ? 'warn' : '')
    muted(li, `${names.get(c.agentId) ?? c.agentId}, ${folderName(c.cwd)}`)
  }
}

// ---- Jobs, files to fill in, limits

async function jobs(into: HTMLElement, view: HomeView): Promise<void> {
  const problem = view.plugin.problem()
  if (problem !== undefined) return
  const found = await view.plugin.jobs()
  // What needs the owner first; a failed check stops a job until someone mends it.
  const order = ['waiting', 'failed', 'running']
  const rows = found.items.filter(i => order.includes(i.row.status)).sort((a, b) => order.indexOf(a.row.status) - order.indexOf(b.row.status))
  if (rows.length === 0) muted(into, 'No job is running or waiting for you.')
  if (rows.some(i => i.row.status === 'failed')) muted(into, 'A failed job stops: mend what its check.md says, then run it again.')
  const items = list(into)
  for (const row of rows) jobRow(view, item(items), row)
  for (const p of found.problems) muted(into, p)
}

const listed = new Set<string>()

async function inputs(into: HTMLElement, view: HomeView): Promise<void> {
  const { plugin } = view
  const holes = await plugin.placeholders()
  listed.clear()
  for (const h of holes.items) listed.add(h.path)
  if (holes.items.length === 0) {
    muted(into, 'No file is waiting for your input.')
    return
  }
  muted(into, 'Each starts with <!-- needs-input -->. Fill it in, then delete that first line.')
  const items = list(into)
  for (const { path, title } of holes.items) {
    const li = item(items)
    link(li, title, () => plugin.openNote(path), `input:${path}`)
    muted(li, path)
  }
  if (holes.capped) muted(into, `Only the first ${holes.scanned} notes were looked through.`)
}

function limits(into: HTMLElement, view: HomeView): void {
  const l = view.plugin.chatHost.limits()
  view.ticks.delete('limits')
  if (l === undefined || (l.fiveHour === undefined && l.sevenDay === undefined)) {
    muted(into, 'No limit read yet. It shows once a chat has run.')
    return
  }
  const counts: { el: HTMLElement; resetsAt: number }[] = []
  const bars = into.createDiv({ cls: 'lgc-limits' })
  const add = (label: string, limit: Limit | undefined): void => {
    if (limit === undefined) return
    const row = bars.createDiv({ cls: 'lgc-limit' })
    const head = row.createDiv({ cls: 'lgc-limit-head' })
    head.createSpan({ text: label })
    const pct = Math.round(Math.min(1, Math.max(0, limit.used)) * 100)
    head.createSpan({ cls: 'lgc-limit-pct', text: `${pct}%` })
    const bar = row.createDiv({ cls: 'lgc-limit-bar', attr: { role: 'progressbar', 'aria-label': `${label} limit used`, 'aria-valuenow': pct, 'aria-valuemin': 0, 'aria-valuemax': 100 } })
    bar.createDiv({ cls: limit.used >= 0.95 ? 'lgc-limit-fill is-full' : limit.used >= 0.8 ? 'lgc-limit-fill is-warn' : 'lgc-limit-fill' }).style.width = `${pct}%`
    const text = until(limit.resetsAt, Date.now())
    if (text !== '') counts.push({ el: row.createDiv({ cls: 'lgc-limit-reset', text }), resetsAt: limit.resetsAt })
  }
  add('5-hour', l.fiveHour)
  add('7-day', l.sevenDay)
  const read = into.createDiv({ cls: 'lg-muted', text: asOf(l.at, Date.now()) })
  view.ticks.set('limits', () => {
    for (const c of counts) c.el.setText(until(c.resetsAt, Date.now()))
    read.setText(asOf(l.at, Date.now()))
  })
}

export const HOME_PARTS: Part[] = [
  NOTICES_PART,
  { key: 'requests', title: 'Requests', draw: requests, watch: p => p.startsWith('_lean/requests') || p === 'PROJECTS.md' },
  { key: 'chats', title: 'Chats', draw: chats, follows: ['chats'] },
  { key: 'jobs', title: 'Jobs', draw: jobs, watch: p => p.includes('docs/jobs/') },
  { key: 'inputs', title: 'Files waiting for your input', draw: inputs, watch: p => listed.has(p) },
  { key: 'limits', title: 'Limits', draw: limits, follows: ['limits'] },
]
