// Who does what: the default for every folder, and How careful and who does what per project. A project that needs its own values
// gets its own preset in `modes` with a `folder_modes` row, as `lean-gate mode` does it. The Claude models to pick from are those
// the last scan heard from Claude Code.
/* eslint-disable security/detect-object-injection -- security-ok: keys are role, rule, level and settings names from fixed lists, or array indexes */
import { Notice } from 'obsidian'
import { isRunner, type RoutingKey } from '../hooks/gate'
import { PRESETS, ROLES, SCOPES, buildMode, modeNames, type Scope } from '../core/modes'
import type { Project } from '../core/projectsmd'
import type { HomeView, Part } from './home'
import { ROLE_WORDS, SCOPE_WORDS } from './home-projects'
import { ago } from './home-model'
import { input, muted, section, select, type Choice } from './home-ui'
import { carefulWord } from './lean'
import { shown } from './run'
import { projectsOf, remoteOf, save, savedClaudeScan } from './settings-io'
import { EFFORTS, choiceFor, editMode, editProject, familyLabel, folderConfig, joinRoute, modelChoices, modeFor, norm, splitRoute, useMode, type ClaudeScan, type ModeChange, type Target, type Values } from './settings-model'
import { editable, row, settingsPart, whole } from './settings-parts'

const WHO: Record<string, string> = { outside: 'An outside helper', free: 'A free OpenCode model', go: 'OpenCode Go' }
const capital = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1)

// Who, and how hard, for one kind of work: two lists, the second only for Claude.
function route(parent: HTMLElement, o: { key: string; role: RoutingKey; value: string; label: string; scan: ClaudeScan; change: (value: string) => Promise<void> }): void {
  const { model, effort } = splitRoute(o.value)
  select(parent, {
    key: `${o.key}:model`,
    value: model,
    label: `${o.label}: who`,
    choices: modelChoices(o.role, model, o.scan.models.map(m => m.word)).map(m => ({ value: m, label: WHO[m] ?? familyLabel(m, o.scan) })),
    change: m => o.change(joinRoute(m, effort)),
  }).addClass('lg-who')
  // A helper outside Claude has no effort to pick; its place stays, so the five rows line up.
  if (isRunner(model)) {
    parent.createSpan({ cls: 'lg-effort' })
    return
  }
  const efforts: Choice[] = EFFORTS.map(e => ({ value: e, label: `${capital(e)} effort` }))
  if (effort === '') efforts.unshift({ value: '', label: 'Usual effort' })
  else if (!efforts.some(e => e.value === effort)) efforts.push({ value: effort, label: effort })
  select(parent, { key: `${o.key}:effort`, value: effort, label: `${o.label}: how hard`, choices: efforts, change: e => o.change(joinRoute(model, e)) }).addClass('lg-effort')
}

// The five kinds of work, each with its helper and the most agents of it (empty for 0, which is no limit).
function roles(parent: HTMLElement, o: { key: string; routing: Record<RoutingKey, string>; caps: Record<RoutingKey, number>; who: string; scan: ClaudeScan; change: (c: ModeChange) => Promise<void> }): void {
  for (const role of ROLES) {
    const s = row(parent, ROLE_WORDS[role]).setClass('lg-role')
    const label = `${o.who}, ${ROLE_WORDS[role].toLowerCase()}`
    route(s.controlEl, { key: `${o.key}:${role}`, role, value: o.routing[role], label, scan: o.scan, change: r => o.change({ role, route: r }) })
    const cap = s.controlEl.createSpan({ cls: 'lg-cap', text: 'at most' })
    input(cap, {
      key: `${o.key}:${role}:cap`,
      value: o.caps[role] === 0 ? '' : String(o.caps[role]),
      label: `${label}: most agents, empty for no limit`,
      type: 'number',
      min: 0,
      placeholder: 'any',
      commit: text => {
        const n = text.trim() === '' ? 0 : whole(text, 0)
        return typeof n === 'string' ? n : o.change({ cap: { role, n } })
      },
    })
  }
}

const carefulChoices = (values: Values): Choice[] => modeNames(values.effective.modes).map(n => ({ value: n, label: carefulWord(n) }))

const defaultName = (values: Values): string => (typeof values.effective.default_mode === 'string' ? values.effective.default_mode : '')

// ---- The models Claude Code offers

const SCAN_MS = 5 * 60_000
// A check goes on over redraws, so it is kept here and not on the button.
let checking = false

function claudeModels(into: HTMLElement, view: HomeView, scan: ClaudeScan): void {
  const when = scan.checked === '' ? '' : ago(scan.checked, Date.now())
  const said = (): string => {
    if (scan.checked === '') return 'This computer has not been checked yet, so the model families are offered.'
    if (!scan.asked) return `The last check (${when}) asked no Claude Code: it found none, or an older lean-gate made it. The model families are offered.`
    if (scan.problem !== '') return `${capital(scan.problem)}, so the model families are offered. Checked ${when}.`
    return `As Claude Code ${scan.version} offers them, checked ${when}.`
  }
  const b = row(into, 'Claude models', said()).controlEl.createEl('button', { text: checking ? 'Checking' : 'Check again', attr: { 'data-key': 'claude-models', type: 'button' } })
  b.disabled = checking
  b.addEventListener('click', () => void checkAgain(view))
}

// The scan asks Claude Code for its models, and finds the other helpers on the way (lean-gate scan).
async function checkAgain(view: HomeView): Promise<void> {
  const redraw = (): void => {
    view.refresh('who', 0)
    view.refresh('by-project', 0)
  }
  if (checking) return
  checking = true
  redraw()
  const result = await view.plugin.cli(['scan'], '', SCAN_MS)
  checking = false
  if (!result.ok) new Notice(shown(result), 12000)
  redraw()
}

async function who(into: HTMLElement, view: HomeView): Promise<void> {
  const loaded = await editable(view)
  if (loaded === undefined) return
  const { values } = loaded
  const { plugin } = view
  const name = defaultName(values)
  const mode = name === '' ? undefined : buildMode(name, values.effective.modes)?.mode
  const scan = await savedClaudeScan()
  claudeModels(into, view, scan)

  // Leaving it out of the vault falls back to lean-gate.json, when that file names one.
  const fallback = typeof values.json.default_mode === 'string' ? values.json.default_mode : ''
  const s = row(into, 'How careful by default', 'For every folder without its own setting.')
  select(s.controlEl, {
    key: 'default-mode',
    value: values.lean.default_mode === undefined ? '' : name,
    label: 'How careful by default',
    choices: [{ value: '', label: fallback === '' ? 'Not set' : `As in lean-gate.json (${carefulWord(fallback)})` }, ...carefulChoices(values)],
    change: value => save(plugin, { default_mode: value === '' ? undefined : value }),
  })
  muted(into, mode === undefined ? 'Who does what in folders without their own setting:' : `Who does what with ${carefulWord(name)}, which every folder without its own setting uses:`)
  // A How careful setting goes before these, so a line written by hand in the file would look ignored without saying why.
  if (mode !== undefined && (values.lean.routing !== undefined || values.lean.agent_caps !== undefined))
    muted(into, `The routing and caps written in who-does-what.md are not used while ${carefulWord(name)} is the default; a change below is kept in careful.md.`)
  const config = folderConfig(values, { source: 'none', problems: [] })
  roles(into, {
    key: 'who',
    who: 'By default',
    routing: mode?.routing ?? config.routing,
    caps: mode?.caps ?? config.agent_caps,
    scan,
    change: change =>
      mode === undefined
        ? save(plugin, change.role !== undefined && change.route !== undefined ? { [`routing.${change.role}`]: change.route } : change.cap !== undefined ? { [`agent_caps.${change.cap.role}`]: change.cap.n } : {})
        : save(plugin, v => editMode(v, name, change)),
  })

  const count = (label: string, desc: string, key: 'max_agents' | 'delegate_after_lead_calls', min: number): void => {
    input(row(into, label, desc).controlEl, {
      key,
      value: String(config[key]),
      label,
      type: 'number',
      min,
      commit: text => {
        const n = whole(text, min)
        return typeof n === 'string' ? n : save(plugin, { [key]: n })
      },
    })
  }
  count('Most agents in one turn', '0 means no limit.', 'max_agents', 0)
  count('Reads before handing out', 'After this many reads in a row, Claude is reminded to hand the work out.', 'delegate_after_lead_calls', 1)
  input(row(into, 'OpenCode Go model', 'opencode-go/ and the model name; empty turns Go off.').controlEl, {
    key: 'opencode_go',
    value: config.opencode_go,
    label: 'OpenCode Go model',
    placeholder: 'off',
    commit: text => (text === '' || /^opencode-go\/[\w.-]{1,60}$/.test(text) ? save(plugin, { opencode_go: text }) : 'Empty, or opencode-go/ and the model name.'),
  })
}

// ---- By project

async function byProject(into: HTMLElement, view: HomeView): Promise<void> {
  const loaded = await editable(view)
  if (loaded === undefined) return
  const projects = await projectsOf(view.plugin, loaded.projects)
  if (projects.length === 0) {
    muted(into, 'No project in PROJECTS.md yet.')
    return
  }
  const [scan, remotes] = await Promise.all([savedClaudeScan(), Promise.all(projects.map(p => remoteOf(p.path)))])
  projects.forEach((p, i) => projectSettings(into, view, loaded.values, p, remotes[i], scan))
}

function projectSettings(into: HTMLElement, view: HomeView, values: Values, project: Project, remote: string | undefined, scan: ClaudeScan): void {
  const { plugin, state } = view
  const target: Target = { name: project.name, path: norm(project.path), remote }
  const choice = choiceFor(values, target)
  const own = choice.source === 'path' || choice.source === 'remote' ? choice.mode?.name : undefined
  const fallback = defaultName(values)
  const followed = fallback === '' ? 'Default (not set)' : `Default (${carefulWord(fallback)})`
  const key = `project:${target.path}`
  const word = own === undefined ? followed : carefulWord(own)
  const body = section(into, key, `${project.name}: ${word}`, state.project === target.path)
  body.parentElement?.addEventListener('toggle', () => {
    const open = (body.parentElement as HTMLDetailsElement).open
    if (open) state.project = target.path
    else if (state.project === target.path) state.project = ''
  })

  const s = row(body, 'How careful', choice.source === 'remote' ? 'Set for its git remote.' : choice.source === 'path' ? 'Set for this folder.' : 'It follows the default.')
  select(s.controlEl, {
    key: `${key}:careful`,
    value: own ?? '',
    label: `How careful in ${project.name}`,
    choices: [{ value: '', label: followed }, ...carefulChoices(values)],
    change: value => save(plugin, v => useMode(v, target, value === '' ? undefined : value)),
  })

  const mode = modeFor(values, choice)
  const change = (c: ModeChange): Promise<void> => save(plugin, v => editProject(v, target, c))
  muted(body, own !== undefined && !Object.prototype.hasOwnProperty.call(PRESETS, own) ? 'Its own values:' : 'Changing a value below gives this project its own setting:')
  select(row(body, 'Helpers outside Claude').controlEl, {
    key: `${key}:scope`,
    value: mode.scope,
    label: `${project.name}: helpers outside Claude`,
    choices: SCOPES.map(v => ({ value: v, label: capital(SCOPE_WORDS[v]) })),
    change: value => change({ scope: value as Scope }),
  })
  const lead = row(body, 'Lead session', 'Decides and hands out; no agent runs at its level.')
  input(lead.controlEl, {
    key: `${key}:lead`,
    value: mode.lead,
    label: `${project.name}: lead model and effort`,
    placeholder: 'none',
    commit: text => (text === '' || /^[\w.-]{1,40}:[\w-]{1,12}$/.test(text) ? change({ lead: text }) : 'A model and an effort, as opus:xhigh, or empty.'),
  })
  roles(body, { key, who: project.name, routing: mode.routing, caps: mode.caps, scan, change })
}

export const WHO_PART: Part = settingsPart('who', 'Who does what', who)
export const PROJECT_SETTINGS_PART: Part = settingsPart('by-project', 'By project', byProject)
