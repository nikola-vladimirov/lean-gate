// What the Settings and Projects tabs work out from the settings files: the values in force (read the way the gate reads them),
// which file a change goes to, How careful per project, the rule tags of RULES.md and the columns of PROJECTS.md. Pure: no
// obsidian and no disk, so `claude plugin test .` runs it.
/* eslint-disable security/detect-object-injection -- security-ok: keys are role names, settings keys this plugin writes, array indexes and names checked with hasOwn */
import { isRunner, mergeConfig, type Config, type RoutingKey } from '../hooks/gate'
import { editFront, emptyLeanFile, homeOf, readLean, readLeanFile, type Problem } from '../core/leanfile'
import { PRESETS, ROLES, modeLayer, normRemote, resolveMode, type Mode, type ModeChoice, type Scope } from '../core/modes'
import { parseLayer, resolveLevels, ruleSections, RULES, type Level } from '../core/rules'
import { CLAUDE_FAMILIES } from '../core/scan'

type Obj = Record<string, unknown>
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v)
const obj = (v: unknown): Obj => (isObj(v) ? v : {})
const has = (o: object, k: string): boolean => Object.prototype.hasOwnProperty.call(o, k)
const isPreset = (name: string): boolean => has(PRESETS, name)
export const norm = (p: string): string => p.replace(/\\/g, '/').replace(/\/+$/, '')
export const samePath = (a: string, b: string): boolean => norm(a).toLowerCase() === norm(b).toLowerCase()

// ---- The values in force

export interface Sources {
  json: Obj // ~/.claude/lean-gate.json
  files: Record<string, string | undefined> // the _lean/ files by name
  good: Obj // the last good values of this vault (lean-good.json)
}
export interface Values {
  json: Obj // lean-gate.json
  lean: Obj // what _lean/ sets
  effective: Obj // lean-gate.json with what _lean/ sets on top, as the gate reads it
  problems: Problem[]
}

export function readValues(src: Sources): Values {
  const r = readLean(src.files, src.good)
  return { json: src.json, lean: r.settings, effective: { ...src.json, ...r.settings }, problems: r.problems }
}

// The edits per file for a set of key changes. A map _lean/ does not hold yet takes the entries lean-gate.json has along, since a
// map in _lean/ wins whole and would otherwise drop them.
export function planWrites(changes: Obj, values: Values): { file: string; changes: Obj }[] {
  const out = new Map<string, Obj>()
  for (const [key, value] of Object.entries(changes)) {
    const file = homeOf(key)
    if (file === undefined) throw new Error(`${key} has no settings file.`)
    const into = out.get(file) ?? {}
    out.set(file, into)
    const dot = key.indexOf('.')
    if (dot > 0) {
      const map = key.slice(0, dot)
      if (values.lean[map] === undefined && isObj(values.effective[map])) {
        for (const [k, v] of Object.entries(values.effective[map])) if (!(`${map}.${k}` in into)) into[`${map}.${k}`] = v
      }
    }
    into[key] = value
  }
  return [...out].map(([file, c]) => ({ file, changes: c }))
}

export const editLeanText = (file: string, text: string | undefined, changes: Obj): string => editFront(text ?? emptyLeanFile(file), changes)

const entryOf = (values: Obj, key: string): unknown => {
  const dot = key.indexOf('.')
  return dot < 0 ? values[key] : obj(values[key.slice(0, dot)])[key.slice(dot + 1)]
}

// The first of the changes a file does not hold, both read the way the gate reads it: a save reads its file back with this.
export function unwritten(file: string, text: string | undefined, changes: Obj): string | undefined {
  const want = readLeanFile(file, editLeanText(file, undefined, changes)).values
  const have = readLeanFile(file, text ?? '').values
  return Object.keys(changes).find(key => JSON.stringify(entryOf(have, key)) !== JSON.stringify(entryOf(want, key)))
}

// ---- Rules

// For each line of RULES.md: whether it holds for every project, split as ruleSections (core/rules.ts) splits it: a
// "## For <type>" section runs to the next level 1 or 2 heading outside a fence. retag needs it line by line.
function commonLines(text: string): boolean[] {
  let typed = false
  let fenced = false
  return text.split('\n').map(line => {
    if (/^\s*(```|~~~)/.test(line)) fenced = !fenced
    const heading = fenced ? null : /^#{1,2}\s+(.+?)\r?$/.exec(line)
    if (heading !== null) typed = /^For\s+[a-z][a-z0-9-]{0,40}\s*#*\s*$/i.test(heading[1] ?? '')
    return !typed
  })
}

export interface Pin {
  level?: Level
  hard: boolean
}

// The rules RULES.md tags with a level or marks [hard].
export function rulePins(text: string | undefined): Map<string, Pin> {
  const out = new Map<string, Pin>()
  if (text === undefined) return out
  for (const r of parseLayer(ruleSections(text).common, 'RULES.md', 'global').rules) {
    if (r.gate === undefined || (r.level === undefined && !r.hard)) continue
    out.set(r.gate, { level: r.level, hard: r.hard || out.get(r.gate)?.hard === true })
  }
  return out
}

// Changes the level word of every [gate: id] tag of RULES.md that holds for all projects. Nothing else is touched.
export function retag(text: string, id: string, level: Level): string {
  if (!/^[a-z0-9][a-z0-9-]{0,60}$/.test(id)) return text
  const keep = commonLines(text)
  // eslint-disable-next-line security/detect-non-literal-regexp -- security-ok: id passed the pattern above
  const tag = new RegExp(`\\[gate:\\s*${id}\\s*(?:,\\s*(?:off|warn|block)\\s*)?\\]`, 'gi')
  let fenced = false
  return text
    .split('\n')
    .map((line, i) => {
      if (/^\s*(```|~~~)/.test(line)) fenced = !fenced
      return !fenced && keep[i] === true && /^[-*]\s/.test(line) ? line.replace(tag, `[gate: ${id}, ${level}]`) : line
    })
    .join('\n')
}

export interface RuleState {
  config: Config // the values without a How careful layer
  levels: Record<string, Level> // with RULES.md on top
  pins: Map<string, Pin>
}

export function ruleState(values: Values, rulesMd: string | undefined): RuleState {
  const config = mergeConfig(values.effective)
  const layers = rulesMd === undefined ? [] : [parseLayer(ruleSections(rulesMd).common, 'RULES.md', 'global')]
  const known = (id: string): boolean => (RULES as readonly string[]).includes(id) || config.custom.some(c => c.id === id)
  return { config, levels: resolveLevels(config.rules, layers, known).levels, pins: rulePins(rulesMd) }
}

// ---- Who does what

export const EFFORTS = ['low', 'medium', 'high', 'xhigh', 'max'] as const

// What the saved scan (machine.json) heard from Claude Code (E16). Only the family word is saved in a setting: Claude's own
// agents are started by family, so a newer model is used without a change.
export interface ClaudeScan {
  checked: string // when the scan ran; '' before the first one
  asked: boolean // false when the scan has nothing of Claude Code: none found, or an older scan
  version: string
  problem: string // why Claude Code did not list its models
  models: { word: string; name: string }[] // the family words, each with the model it stands for ('' unknown)
}

const str = (v: unknown): string => (typeof v === 'string' ? v : '')

export function claudeScan(machine: unknown): ClaudeScan {
  const scan = obj(machine)
  const claude = obj(scan.claude)
  const models = (Array.isArray(claude.models) ? claude.models : []).filter(isObj).flatMap(m => {
    // A full id names one release: only a family word can be saved.
    const word = /^claude\/([a-z]+)$/.exec(str(m.id))?.[1]
    return word === undefined ? [] : [{ word, name: str(m.name) }]
  })
  return { checked: str(scan.scanned), asked: isObj(scan.claude), version: str(claude.version), problem: str(claude.problem), models }
}

// The word as it is saved, with the model it stands for when the scan knows: 'opus (Opus 5.6)'.
export function familyLabel(word: string, scan: ClaudeScan): string {
  const name = scan.models.find(m => m.word === word)?.name ?? ''
  return name === '' ? word : `${word} (${name})`
}

// The model choices for a kind of work: coding never gets the smallest model, complex work and planning never go outside.
export function modelChoices(role: RoutingKey, current: string, offered: readonly string[] = []): string[] {
  const words = offered.length > 0 ? offered : CLAUDE_FAMILIES
  const claude = role === 'code' || role === 'complex' ? words.filter(m => m !== 'haiku') : [...words]
  const all = role === 'complex' || role === 'plan' ? claude : [...claude, 'outside', 'free', 'go']
  return current === '' || all.includes(current) ? all : [...all, current]
}

export function splitRoute(value: string): { model: string; effort: string } {
  const at = value.indexOf(':')
  return at < 0 ? { model: value, effort: '' } : { model: value.slice(0, at), effort: value.slice(at + 1) }
}

export const joinRoute = (model: string, effort: string): string => (model === '' || isRunner(model) ? model : `${model}:${effort || 'high'}`)

// ---- How careful, per project

export interface Target {
  name: string // the project's name, for the name of its own setting
  path: string // full path, forward slashes
  remote?: string
}

export const choiceFor = (values: Values, target: Target): ModeChoice => resolveMode(values.effective, { dir: target.path, remote: target.remote })

const rowsOf = (values: Values): Obj[] => (Array.isArray(values.effective.folder_modes) ? values.effective.folder_modes.filter(isObj) : [])
const pathRow = (r: Obj, t: Target): boolean => typeof r.path === 'string' && r.path.trim() !== '' && samePath(r.path, t.path)
const remoteRow = (r: Obj, t: Target): boolean => t.remote !== undefined && typeof r.remote === 'string' && r.remote.trim() !== '' && normRemote(r.remote) === normRemote(t.remote)
const uses = (values: Values, rows: Obj[], name: string): number => rows.filter(r => r.mode === name).length + (values.effective.default_mode === name ? 1 : 0)

// The row that decides for this project: one for its git remote wins over one for its folder.
const decidingRow = (rows: Obj[], t: Target): number => {
  const byRemote = rows.findIndex(r => remoteRow(r, t))
  return byRemote >= 0 ? byRemote : rows.findIndex(r => pathRow(r, t))
}

// A name for a project's own How careful setting, never a preset's or one already in use.
function baseName(project: string): string {
  return (project.replace(/[^\w-]+/g, '-').replace(/^[^A-Za-z]+/, '') || 'Project').slice(0, 28)
}
export function presetNameFor(values: Values, project: string): string {
  const modes = obj(values.effective.modes)
  const rows = rowsOf(values)
  const taken = (n: string): boolean => isPreset(n) || has(modes, n) || uses(values, rows, n) > 0
  const base = baseName(project)
  let name = base
  for (let i = 2; taken(name); i++) name = `${base}-${i}`
  return name
}

// How careful for a project: a setting's name, or nothing to follow the default. A setting lean-gate made for the project and
// that nothing uses any more goes with it (as `lean-gate mode reset` would).
export function useMode(values: Values, t: Target, name: string | undefined): Obj {
  const rows = rowsOf(values).map(r => ({ ...r }))
  if (name !== undefined) {
    const at = decidingRow(rows, t)
    if (at >= 0) rows[at] = { ...rows[at], mode: name }
    else rows.push({ path: t.path, mode: name })
    return { folder_modes: rows }
  }
  const gone = rows.filter(r => pathRow(r, t) || remoteRow(r, t))
  const left = rows.filter(r => !gone.includes(r))
  const modes = { ...obj(values.effective.modes) }
  let dropped = false
  // eslint-disable-next-line security/detect-non-literal-regexp -- security-ok: baseName leaves only letters, digits, _ and -
  const own = new RegExp(`^${baseName(t.name)}(-\\d+)?$`)
  for (const r of gone) {
    const m = typeof r.mode === 'string' ? r.mode : ''
    if (own.test(m) && !isPreset(m) && uses(values, left, m) === 0 && has(modes, m)) {
      delete modes[m]
      dropped = true
    }
  }
  return { folder_modes: left, ...(dropped ? { modes } : {}) }
}

export interface ModeChange {
  role?: RoutingKey
  route?: string
  scope?: Scope
  lead?: string
  cap?: { role: RoutingKey; n: number }
}

// An edit of a setting, as `lean-gate mode edit <name> key=value` writes it.
export function editMode(values: Values, name: string, c: ModeChange): Obj {
  const modes = { ...obj(values.effective.modes) }
  const own = { ...obj(modes[name]) }
  if (c.role !== undefined && c.route !== undefined) own.routing = { ...obj(own.routing), [c.role]: c.route }
  if (c.scope !== undefined) own.scope = c.scope
  if (c.lead !== undefined) own.lead = c.lead
  if (c.cap !== undefined) own.caps = { ...obj(own.caps), [c.cap.role]: c.cap.n }
  modes[name] = own
  return { modes }
}

// A whole setting of its own, copied from the one in force: an own setting starts from the gate's defaults, so all of it is written.
function fullMode(m: Mode, c: ModeChange): Obj {
  const caps: Record<string, number> = {}
  for (const r of ROLES) {
    const n = c.cap?.role === r ? c.cap.n : m.caps[r]
    if (n !== 0) caps[r] = n
  }
  const routing = { ...m.routing, ...(c.role !== undefined && c.route !== undefined ? { [c.role]: c.route } : {}) }
  return {
    scope: c.scope ?? m.scope,
    lead: c.lead ?? m.lead,
    routing,
    ...(Object.keys(caps).length > 0 ? { caps } : {}),
    ...(Object.keys(m.hints).length > 0 ? { hints: { ...m.hints } } : {}),
    ...(Object.keys(m.rules).length > 0 ? { rules: { ...m.rules } } : {}),
  }
}

// What applies with no setting at all: the plain Who does what, outside helpers on.
export function plainMode(values: Values): Mode {
  const config = mergeConfig(values.effective)
  return { name: '', scope: 'on', routing: { ...config.routing }, caps: { ...config.agent_caps }, lead: config.lead, hints: {}, rules: {} }
}

// The effective mode of a folder, or the plain one.
export const modeFor = (values: Values, choice: ModeChoice): Mode => choice.mode ?? plainMode(values)

// Who does what for one project: its own setting is edited, and a project without one gets one copied from what it has now.
export function editProject(values: Values, t: Target, c: ModeChange): Obj {
  const rows = rowsOf(values).map(r => ({ ...r }))
  const at = decidingRow(rows, t)
  const name = at >= 0 && typeof rows[at]?.mode === 'string' ? (rows[at]?.mode as string) : undefined
  if (name !== undefined && !isPreset(name) && uses(values, rows, name) === 1 && has(obj(values.effective.modes), name)) return editMode(values, name, c)
  const fresh = presetNameFor(values, t.name)
  const modes = { ...obj(values.effective.modes), [fresh]: fullMode(modeFor(values, choiceFor(values, t)), c) }
  if (at >= 0) rows[at] = { ...rows[at], mode: fresh }
  else rows.push({ path: t.path, mode: fresh })
  return { modes, folder_modes: rows }
}

// The merged config of a folder: the values with its How careful setting on top, as the gate merges them.
export const folderConfig = (values: Values, choice: ModeChoice): Config => mergeConfig(values.effective, ...(choice.mode === undefined ? [] : [modeLayer(choice.mode)]))

// ---- PROJECTS.md: the state and plan columns (core/projectsmd.ts reads the folders; this reads the links)

export interface ProjectCells {
  folder: string
  state: string
  plan: string
}

const cells = (line: string): string[] =>
  line
    .trim()
    .replace(/^\||\|$/g, '')
    .split(/(?<!\\)\|/)
    .map(c => c.replace(/\\\|/g, '|').trim())

export function projectCells(text: string): ProjectCells[] {
  const lines = text.split(/\r?\n/)
  for (let i = 0; i + 1 < lines.length; i++) {
    if (!lines[i]?.trimStart().startsWith('|') || !/^\s*\|[\s:|-]+\|?\s*$/.test(lines[i + 1] ?? '')) continue
    const head = cells(lines[i] ?? '').map(h => h.replace(/[`*]/g, '').trim().toLowerCase())
    const folder = head.indexOf('folder')
    if (folder < 0) continue
    const at = (word: string): number => head.findIndex(h => h.startsWith(word))
    const state = at('state')
    const plan = at('plan')
    const out: ProjectCells[] = []
    for (let j = i + 2; j < lines.length && lines[j]?.trimStart().startsWith('|'); j++) {
      const row = cells(lines[j] ?? '')
      const named = row[folder] ?? ''
      out.push({ folder: (/`([^`]+)`/.exec(named)?.[1] ?? named.replace(/[*<>]/g, '')).trim(), state: state < 0 ? '' : (row[state] ?? ''), plan: plan < 0 ? '' : (row[plan] ?? '') })
    }
    return out
  }
  return []
}

// The file a cell names: a code span, a link or a wiki link, else the first word that ends in .md.
export function cellPath(cell: string): string {
  const m = /`([^`]+)`/.exec(cell) ?? /\[[^\]]*\]\(<?([^)>]+)>?\)/.exec(cell) ?? /\[\[([^\]|#]+)/.exec(cell) ?? /(\S+\.md)\b/i.exec(cell)
  const path = (m?.[1] ?? '').trim()
  return path === '' || /^[a-z][a-z0-9+.-]+:\/\//i.test(path) ? '' : path
}

// ---- Browser sites (_lean/browser.md)

// A host as the list holds it: a domain (which covers its subdomains), or localhost or 127.0.0.1 with an optional port.
export function siteHost(text: string): string | undefined {
  const s = text.trim().toLowerCase()
  if (s === '' || /\s/.test(s)) return undefined
  let u: URL
  try {
    u = new URL(/^[a-z][a-z0-9+.-]*:\/\//.test(s) ? s : `http://${s}`)
  } catch {
    return undefined
  }
  const host = u.hostname
  if (host === 'localhost' || host === '127.0.0.1') return u.port === '' ? host : `${host}:${u.port}`
  // eslint-disable-next-line security/detect-unsafe-regex -- security-ok: labels hold no dot, so each split is the only one
  return /^([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+([a-z]{2,63}|xn--[a-z0-9-]{1,59})$/.test(host) ? host : undefined
}
