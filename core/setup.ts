// First-run setup (D13) and the adapter report (D49). Pure: setup-cli.mjs reads and writes, this file decides.

import { modeNames } from './modes.js'
import { BLOCK_END, BLOCK_START } from './rules.js'
import { AGENTS_IMPORT } from './tokens.js'

const obj = (v: unknown): Record<string, unknown> => (typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : {})

// ---- Tracker presets (D13). The same shape as the gate's Tracker (hooks/gate.ts); a test runs every preset through mergeConfig.

export type TrackerPreset = { name: string; paths: string[]; start: string; sync: string; start_match: string; claim_match: string; code: string; branch: string; docs: string; mirrored: string; sync_match: string }
export const TRACKER_CHOICES = ['none', 'planka', 'github', 'linear'] as const
export type TrackerChoice = (typeof TRACKER_CHOICES)[number]
export const isTrackerChoice = (v: unknown): v is TrackerChoice => typeof v === 'string' && (TRACKER_CHOICES as readonly string[]).includes(v)

// A command at the start of a command line or after ; & |, with at most one VAR=value before it. The gate rejects a quantified group
// that holds a quantifier, so the VAR=value prefix is optional, not repeated.
const AT = String.raw`(?:^|[;&|]\s*)(?:\w+=\S*\s)?`
// Any person prefix, so the preset needs no `person` in the global file; {code} is filled in by the gate.
const BRANCH = String.raw`^[^/]+/{code}-`
const DOCS = String.raw`\.md$`
const NONE = { sync: '', mirrored: '', sync_match: '' }

const TEMPLATES: Record<Exclude<TrackerChoice, 'none'>, Omit<TrackerPreset, 'paths'>> = {
  // Planka has no common CLI: this is the hub's script layout (planka/planka.mjs, planka/sync.mjs); edit start and sync to yours.
  planka: {
    name: 'Planka',
    start: 'node planka/planka.mjs start <project>',
    sync: 'node planka/sync.mjs <project>',
    start_match: String.raw`\bplanka\.mjs["']?\s+start\b`,
    claim_match: String.raw`\bplanka\.mjs["']?\s+(create\b|move\s+\S+\s+["']?In Progress)`,
    code: String.raw`[A-Z]{2,4}\d+`,
    branch: BRANCH,
    docs: DOCS,
    mirrored: String.raw`(^|/)(docs/[^/]+\.md|CLAUDE\.md|[^/]*-(INDEX|HANDOFF|PLAN|RULES)\.md)$`,
    sync_match: String.raw`planka/sync\.mjs`,
  },
  github: {
    name: 'GitHub Issues',
    start: 'gh issue list --assignee @me --state open',
    start_match: String.raw`${AT}gh\s+issue\s+(?:list|status|view)\b`,
    claim_match: String.raw`${AT}gh\s+issue\s+(?:(?:create|develop)\b|edit\b.*--add-assignee)`,
    // GitHub links GH-12 and #12 in a commit subject to the issue.
    code: String.raw`(?:GH-|#)\d+`,
    branch: BRANCH,
    docs: DOCS,
    ...NONE,
  },
  // The Linear CLI most people use is schpet/linear-cli (`linear issue ...`); the team key pattern is generic, so narrow it to yours.
  linear: {
    name: 'Linear',
    start: 'linear issue list',
    start_match: String.raw`${AT}linear\s+issue\s+(?:list|view)\b`,
    claim_match: String.raw`${AT}linear\s+issue\s+(?:(?:start|create)\b|update\b.*--state)`,
    code: String.raw`[A-Z][A-Z0-9]{1,5}-\d+`,
    branch: BRANCH,
    docs: DOCS,
    ...NONE,
  },
}

// Folders as the gate compares them: forward slashes, no trailing slash.
export const trackerFolder = (p: string) => p.trim().replace(/\\/g, '/').replace(/\/+$/, '')

// The tracker entry for the global file's `trackers`, or undefined for `none` or when there is no folder.
export function trackerPreset(choice: TrackerChoice, paths: string[]): TrackerPreset | undefined {
  const folders = paths.map(trackerFolder).filter(p => p !== '')
  return choice === 'none' || folders.length === 0 ? undefined : { ...TEMPLATES[choice], paths: folders }
}

// What the owner still edits after the preset is added.
const EDIT_NOTE: Partial<Record<TrackerChoice, string>> = {
  planka: 'Planka is a template: edit start, sync and code in the global file to your own scripts and card prefixes',
  linear: 'Linear: code matches any TEAM-123; narrow it to your team keys in the global file',
}

// ---- The setup plan: the global file's JSON and the options in, the changes and the next JSON out. Existing keys stay.

export type SetupOptions = { mode?: string; tracker?: string; paths?: string[] }
export type SetupPlan = { error?: string; changes: string[]; notes: string[]; next: Record<string, unknown> }

const MAX_TRACKERS = 20

export function planSetup(current: Record<string, unknown>, opts: SetupOptions): SetupPlan {
  const next = { ...current }
  const changes: string[] = []
  const notes: string[] = []
  const fail = (error: string): SetupPlan => ({ error, changes: [], notes: [], next: current })

  const names = modeNames(current.modes)
  const mode = names.find(n => n.toLowerCase() === (opts.mode ?? 'Balanced').toLowerCase())
  if (mode === undefined) return fail(`unknown mode ${opts.mode} (${names.join(', ')})`)
  const choice = opts.tracker ?? 'none'
  if (!isTrackerChoice(choice)) return fail(`unknown tracker ${choice} (${TRACKER_CHOICES.join(', ')})`)

  if (typeof current.default_mode === 'string' && current.default_mode !== '') {
    const change = opts.mode !== undefined && current.default_mode !== mode ? `; change it with lean-gate mode use ${mode} --default` : ''
    notes.push(`default_mode stays ${current.default_mode}${change}`)
  } else {
    next.default_mode = mode
    changes.push(`set default_mode to ${mode}`)
  }

  if (choice !== 'none') {
    const rows = current.trackers
    const preset = trackerPreset(choice, opts.paths ?? [])
    if (preset === undefined) return fail('a tracker needs a folder: pass --path <folder>')
    if (rows !== undefined && !Array.isArray(rows)) notes.push('trackers in the global file is not a list, so no tracker was added')
    else if ((rows ?? []).some(r => String(obj(r).name).toLowerCase() === preset.name.toLowerCase())) notes.push(`tracker ${preset.name} is already in the global file; left alone`)
    else if ((rows ?? []).length >= MAX_TRACKERS) notes.push(`the global file already has ${MAX_TRACKERS} trackers (the gate counts at most that many)`)
    else {
      next.trackers = [...((rows as unknown[] | undefined) ?? []), preset]
      changes.push(`add tracker ${preset.name} for ${preset.paths.join(', ')}`)
      const edit = EDIT_NOTE[choice]
      if (edit !== undefined) notes.push(edit)
    }
  }
  return { changes, notes, next }
}

// ---- Setup status: what is done and what is not.

export type StatusFacts = { done?: string; global: Record<string, unknown>; scanned: string; models: number; approved: number }
export type StatusRow = { item: string; done: boolean; detail: string }

export function setupStatus(f: StatusFacts): StatusRow[] {
  const trackers = (Array.isArray(f.global.trackers) ? f.global.trackers : []).map(t => obj(t).name).filter((n): n is string => typeof n === 'string')
  const mode = typeof f.global.default_mode === 'string' && f.global.default_mode !== '' ? f.global.default_mode : undefined
  return [
    { item: 'setup', done: f.done !== undefined, detail: f.done !== undefined ? `done ${f.done}` : 'not done: lean-gate setup --yes' },
    { item: 'default mode', done: mode !== undefined, detail: mode ?? 'none: lean-gate setup --yes, or lean-gate mode use <name> --default' },
    { item: 'tracker', done: true, detail: trackers.length > 0 ? trackers.join(', ') : 'none (optional: lean-gate setup --tracker github --yes)' },
    { item: 'machine scan', done: f.scanned !== '', detail: f.scanned !== '' ? `${f.scanned.slice(0, 10)}, ${f.models} models found` : 'not run: lean-gate scan' },
    { item: 'approved models', done: f.approved > 0, detail: f.approved > 0 ? `${f.approved} approved` : 'none yet: lean-gate scan approve --proposal' },
  ]
}

export const statusLines = (rows: StatusRow[]): string[] => rows.map(r => `${r.done ? 'ok  ' : 'todo'} ${r.item}: ${r.detail}`)

// ---- The adapter report (D49): which agent apps are here and what holds in this repository.

export const APPS = [
  { id: 'claude', name: 'Claude Code', command: 'claude', file: 'CLAUDE.md', note: '' },
  { id: 'codex', name: 'Codex', command: 'codex', file: 'AGENTS.md', note: 'no proven hook adapter yet' },
  { id: 'opencode', name: 'OpenCode', command: 'opencode', file: 'AGENTS.md', note: 'no proven hook adapter yet' },
  { id: 'gemini', name: 'Gemini CLI', command: 'gemini', file: 'GEMINI.md', note: 'no proven hook adapter yet' },
  { id: 'antigravity', name: 'Antigravity', command: 'antigravity', file: 'AGENTS.md', note: 'no CLI to drive, only the app' },
] as const

export type FileState = 'yes' | 'no' | 'no file' | 'no repo'
export type HookState = 'installed' | 'partial' | 'other' | 'none' | 'no repo'
// onPath: the resolved command by name, undefined when it is not on the PATH. File texts are undefined when the file is missing.
export type AdapterFacts = {
  onPath: Record<string, string | undefined>
  repo?: string
  files: { agents?: string; claude?: string; gemini?: string }
  hooks: { 'pre-commit'?: string; 'pre-push'?: string }
}
export type AdapterRow = { id: string; name: string; command: string; found: boolean; path?: string; block: FileState; import: FileState | 'not needed'; importFile?: string; hooks: HookState; level: string; note: string }
export type AdapterReport = { repo?: string; apps: AdapterRow[]; gaps: string[]; commands: string[] }

export const hasBlock = (text: string | undefined): FileState => (text === undefined ? 'no file' : text.indexOf(BLOCK_START) >= 0 && text.indexOf(BLOCK_END) > text.indexOf(BLOCK_START) ? 'yes' : 'no')
export const hasImport = (text: string | undefined): FileState => (text === undefined ? 'no file' : text.replace(/\r/g, '').split('\n').some(l => l.trim() === AGENTS_IMPORT) ? 'yes' : 'no')

// A hook file of ours calls `lean-gate hook <name>` (core/cli.mjs hookText).
const isOurs = (text: string | undefined, name: string) => text !== undefined && text.includes('lean-gate') && text.includes(`hook ${name}`)
export function hookState(hooks: AdapterFacts['hooks']): HookState {
  const ours = (['pre-commit', 'pre-push'] as const).filter(n => isOurs(hooks[n], n)).length
  if (ours === 2) return 'installed'
  if (ours === 1) return 'partial'
  return hooks['pre-commit'] !== undefined || hooks['pre-push'] !== undefined ? 'other' : 'none'
}

export function adapterReport(f: AdapterFacts): AdapterReport {
  const repo = f.repo
  const block: FileState = repo === undefined ? 'no repo' : hasBlock(f.files.agents)
  const hooks: HookState = repo === undefined ? 'no repo' : hookState(f.hooks)
  const apps = APPS.map((a): AdapterRow => {
    const path = f.onPath[a.command]
    const text = a.id === 'claude' ? f.files.claude : a.id === 'gemini' ? f.files.gemini : undefined
    const imp: FileState | 'not needed' = a.file === 'AGENTS.md' ? 'not needed' : repo === undefined ? 'no repo' : hasImport(text)
    const instructions = block === 'yes' && (imp === 'yes' || imp === 'not needed')
    const parts = [instructions ? 'instructions' : '', hooks === 'installed' ? 'git hooks' : ''].filter(Boolean)
    const level = path === undefined ? 'not on PATH' : a.id === 'claude' ? `full: plugin hooks and panel${hooks === 'installed' ? ', git hooks' : ''}` : parts.length > 0 ? parts.join(' + ') : 'none yet'
    return { id: a.id, name: a.name, command: a.command, found: path !== undefined, ...(path === undefined ? {} : { path }), block, import: imp, ...(a.file === 'AGENTS.md' ? {} : { importFile: a.file }), hooks, level, note: a.note }
  })
  const gaps: string[] = []
  const commands: string[] = []
  const fix = (gap: string, command?: string) => {
    gaps.push(gap)
    if (command !== undefined && !commands.includes(command)) commands.push(command)
  }
  if (repo !== undefined) {
    if (block !== 'yes') fix('AGENTS.md has no lean-gate rules block', 'lean-gate rules build')
    for (const r of apps) {
      if (!r.found || r.importFile === undefined || r.import === 'yes') continue
      // rules build creates CLAUDE.md but only edits a GEMINI.md that exists.
      if (r.import === 'no file' && r.id === 'gemini') fix(`GEMINI.md is missing: create it with the line ${AGENTS_IMPORT}`)
      else fix(`${r.importFile} does not import ${AGENTS_IMPORT}`, 'lean-gate rules build')
    }
    if (hooks !== 'installed') fix(hooks === 'other' ? 'the git hooks are not lean-gate\'s (hooks install chains them)' : `git hooks: ${hooks}`, 'lean-gate hooks install')
  }
  return { ...(repo === undefined ? {} : { repo }), apps, gaps, commands }
}

export function adapterLines(r: AdapterReport): string[] {
  const out = [r.repo === undefined ? 'folder: not in a git repository (instructions and hooks are per repository)' : `folder: ${r.repo}`]
  for (const a of r.apps) {
    out.push(`${a.name}: ${a.found ? `on PATH (${a.path})` : `${a.command} not on PATH`}`)
    out.push(`  AGENTS.md rules block: ${a.block}${a.importFile === undefined ? '' : `; ${a.importFile} ${AGENTS_IMPORT} import: ${a.import}`}; git hooks: ${a.hooks}`)
    out.push(`  enforcement: ${a.level}${a.found && a.note !== '' ? ` (${a.note})` : ''}`)
  }
  if (r.gaps.length > 0) out.push('gaps:', ...r.gaps.map(g => `  - ${g}`))
  if (r.commands.length > 0) out.push(`fix: ${r.commands.join('; ')}`)
  return out
}

// ---- D7: pointer lines in the other agents' global rules files.

// The marker lets a later run find the line it wrote, so it can tell the current path from an old one.
const POINTER_MARKER = '<!-- lean-gate: workspace rules -->'

// Each chat agent's own global rules file, relative to the home folder; its parent folder is the install check.
export const RULE_POINTER_FILES = [
  { id: 'opencode', file: '.config/opencode/AGENTS.md' },
  { id: 'codex', file: '.codex/AGENTS.md' },
  { id: 'gemini', file: '.gemini/GEMINI.md' },
] as const

// One line: the instruction, then the marker hidden in an HTML comment so it never shows in the rendered rules.
export function pointerLine(workspaceRules: string): string {
  return `Also follow the workspace rules in ${workspaceRules} (read it at the start of a task). ${POINTER_MARKER}`
}

// The text with the pointer line at the end, or undefined when it is already there with the same path. A marker line with
// an old path is replaced in place; other lines stay. The file's line ending style is kept.
export function withPointer(text: string | undefined, line: string): string | undefined {
  const eol = text !== undefined && text.includes('\r\n') ? '\r\n' : '\n'
  if (text === undefined) return `${line}${eol}`
  const lines = text.replace(/\r\n/g, '\n').split('\n')
  const at = lines.findIndex(l => l.includes(POINTER_MARKER))
  if (at >= 0) {
    const current = lines[at] ?? ''
    if (current.trim() === line.trim()) return undefined
    lines[at] = line
    return lines.join(eol)
  }
  while (lines.length > 0 && lines[lines.length - 1] === '') lines.pop()
  lines.push(line)
  return `${lines.join(eol)}${eol}`
}
