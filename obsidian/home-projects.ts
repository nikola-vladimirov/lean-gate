// The Projects tab: every project of PROJECTS.md, its state and plan notes, how careful work there is and who does it, and a chat in
// its folder.
/* eslint-disable security/detect-object-injection -- security-ok: keys are role, rule, level and settings names from fixed lists, or array indexes */
import { isAbsolute } from 'path'
import { ROLES } from '../core/modes'
import type { Project } from '../core/projectsmd'
import type { HomeView, Part } from './home'
import { actions, button, item, link, list, muted } from './home-ui'
import { carefulWord } from './lean'
import { load, projectsOf, remoteOf } from './settings-io'
import { cellPath, choiceFor, folderConfig, norm, projectCells, samePath, type ProjectCells, type Values } from './settings-model'
import { isFile } from './run'

const STATE_FILES = ['docs/HANDOFF.md', 'HANDOFF.md', 'STATE.md', 'docs/STATE.md']
const PLAN_FILES = ['docs/PLAN.md', 'PLAN.md']
export const ROLE_WORDS: Record<(typeof ROLES)[number], string> = { read: 'Reading', code: 'Code', complex: 'Complex work', review: 'Review', plan: 'Planning' }
export const SCOPE_WORDS = { on: 'yes', read: 'for reading only', local: 'on this computer only', off: 'no' } as const

// The full path of a folder or file named in PROJECTS.md; "root" and "." are the vault.
const full = (vault: string, path: string): string => norm(path === '' || path === '.' || path.toLowerCase() === 'root' ? vault : isAbsolute(path) ? path : `${vault}/${path}`)

// The note a PROJECTS.md cell names (in the project's folder, else the vault), else the first usual one that exists.
function noteOf(vault: string, project: Project, cell: string, usual: string[]): string | undefined {
  const named = cellPath(cell)
  const tries = named !== '' ? [`${project.path}/${named}`, full(vault, named)] : usual.map(u => `${project.path}/${u}`)
  return tries.map(norm).find(p => isFile(p)) ?? (named === '' ? undefined : norm(`${project.path}/${named}`))
}

function noteLink(row: HTMLElement, view: HomeView, vault: string, label: string, path: string, key: string): void {
  const inside = path.toLowerCase().startsWith(`${vault.toLowerCase()}/`)
  const rel = path.slice(vault.length + 1)
  if (inside && view.plugin.hasFile(rel)) link(row, view.plugin.hasNote(rel) ? label : `${label} (show in folder)`, () => view.plugin.openNote(rel), key)
  else muted(row, `${label}: ${inside ? `${rel} (not found)` : `${path} (outside this vault)`}`)
}

// How careful work in a project is, and who does each kind of it, in words.
export function carefulLines(values: Values, project: Project, remote: string | undefined): [string, string] {
  const choice = choiceFor(values, { name: project.name, path: project.path, remote })
  const config = folderConfig(values, choice)
  const where = choice.source === 'default' ? 'the default' : choice.source === 'remote' ? 'chosen for its git remote' : 'chosen for this folder'
  const careful = choice.mode === undefined ? 'How careful: not set (the Who does what below applies)' : `How careful: ${carefulWord(choice.mode.name)}, ${where}`
  const roles = ROLES.map(r => `${ROLE_WORDS[r].toLowerCase()} ${config.routing[r]}`).join(', ')
  const outside = choice.mode === undefined ? '' : ` Helpers outside Claude: ${SCOPE_WORDS[choice.mode.scope]}.`
  return [careful, `Who does what: ${roles}.${outside}${config.lead === '' ? '' : ` Lead: ${config.lead}.`}`]
}

async function projects(into: HTMLElement, view: HomeView): Promise<void> {
  const { plugin, state } = view
  const vault = norm(plugin.vaultPath() ?? '')
  const loaded = await load(plugin)
  const all = await projectsOf(plugin, loaded.projects)
  if (loaded.projects === undefined) {
    muted(into, 'This vault has no PROJECTS.md yet. Registering a project (lean-gate project setup) adds it there.')
    return
  }
  if (all.length === 0) {
    muted(into, 'PROJECTS.md lists no project: it reads the first table with a Folder column.')
    link(into, 'Open PROJECTS.md', () => plugin.openNote('PROJECTS.md'), 'projects-md')
    return
  }
  const cells = projectCells(loaded.projects)
  const remotes = await Promise.all(all.map(p => remoteOf(p.path)))
  const items = list(into)
  all.forEach((project, i) => {
    const li = item(items)
    const head = li.createDiv({ cls: 'lg-head' })
    head.createSpan({ cls: 'lg-strong', text: project.name })
    const other = project.aliases.filter(a => a.toLowerCase() !== project.name.toLowerCase())
    if (other.length > 0) head.createSpan({ cls: 'lg-muted', text: other.join(', ') })
    muted(li, samePath(project.path, vault) ? 'This vault' : project.path)

    const cell: ProjectCells | undefined = cells.find(c => samePath(full(vault, c.folder), project.path))
    const notes = actions(li)
    const stateNote = noteOf(vault, project, cell?.state ?? '', STATE_FILES)
    const planNote = noteOf(vault, project, cell?.plan ?? '', PLAN_FILES)
    if (stateNote !== undefined) noteLink(notes, view, vault, 'State', stateNote, `state:${project.path}`)
    if (planNote !== undefined) noteLink(notes, view, vault, 'Plan', planNote, `plan:${project.path}`)
    if (stateNote === undefined && planNote === undefined) muted(notes, 'No state or plan note yet.')

    const [careful, who] = carefulLines(loaded.values, project, remotes[i])
    li.createDiv({ text: careful })
    muted(li, who)

    const row = actions(li)
    button(row, 'Open chat here', () => plugin.chatHost.openChat({ cwd: project.path }), { key: `chat:${project.path}`, about: project.name })
    button(
      row,
      'Change how careful',
      () => {
        state.project = project.path
        state.scroll = `project:${project.path}`
        view.show('settings')
      },
      { key: `careful:${project.path}`, about: project.name },
    )
  })
}

export const PROJECT_PARTS: Part[] = [{ key: 'projects', draw: projects, watch: p => p === 'PROJECTS.md' || p.startsWith('_lean/') }]
