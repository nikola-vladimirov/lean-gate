// lean-gate core: the 2.x to 3.0 migration plan (D52, D54, D56). Pure: the CLI reads the files, passes their text in, shows the
// report, and on the owner's yes backs everything up and writes the files this plan returns. Nothing here touches a disk.

import { RULES } from './rules.js'

// ---- Standing rules (D56): a workspace CLAUDE.md section becomes the workspace rule layer.

export const MD_START = '<!-- lean-gate: start -->'
export const MD_END = '<!-- lean-gate: end -->'
const STANDING = /^##\s+Standing rules\b.*$/im

export type Section = { heading: string; start: number; end: number; bullets: string[]; other: number }

// The `## Standing rules` section: where it starts and ends in the text, its top-level bullets, and how many other non-empty
// lines it holds (indented lines and prose are counted, never moved). Undefined when there is none or it was already moved.
export function standingSection(text: string): Section | undefined {
  const m = STANDING.exec(text)
  if (!m) return undefined
  const start = m.index
  const bodyStart = start + m[0].length
  const next = text.slice(bodyStart).search(/^#{1,2}\s/m)
  const end = next < 0 ? text.length : bodyStart + next
  const body = text.slice(bodyStart, end)
  if (body.includes(MD_START)) return undefined
  const bullets: string[] = []
  let other = 0
  for (const line of body.replace(/\r/g, '').split('\n')) {
    if (/^[-*]\s+\S/.test(line)) bullets.push(line.replace(/^[-*]\s+/, '').trim())
    else if (line.trim() !== '') other++
  }
  return { heading: m[0].trim(), start, end, bullets, other }
}

// Words that name a gate rule, first match wins. Only ids the gate knows; a line with no match stays guidance.
export const GATE_HINTS: [RegExp, string][] = [
  [/em dash/i, 'no-em-dashes'],
  [/\bhaiku\b/i, 'no-haiku-coding'],
  [/session (titles|naming|names)/i, 'distinctive-session-names'],
  [/lean-gate (skill|first)|start with the lean-gate|load the (lean-gate )?skill/i, 'lean-gate-first'],
  [/ponytail/i, 'ponytail-active'],
  [/wordpress skills|wp-\* skills/i, 'wp-skills-for-wp-code'],
  [/(only|just) (the )?code changed|edited files only|changed since the last release/i, 'review-edited-files-only'],
  [/secret/i, 'no-secrets-outward'],
  [/pay-per-token|paid zen|free models/i, 'free-opencode-only'],
  [/\bphpcs\b/i, 'phpcs-before-done'],
  [/state file/i, 'state-file-fresh'],
  [/tests? before/i, 'tests-before-done'],
]

// A bullet as a rule line: its gate tag (no level, so the level the settings give still applies and nothing changes on migration).
export function ruleLine(bullet: string): string {
  const hit = GATE_HINTS.find(([re, id]) => re.test(bullet) && (RULES as readonly string[]).includes(id))
  return hit ? `- ${bullet} [gate: ${hit[1]}]` : `- ${bullet}`
}

export function workspaceLayer(bullets: string[], source: string, date: string): string {
  return [
    '# Workspace rules',
    '',
    `Moved from the "Standing rules" section of \`${source}\` by \`lean-gate migrate\` on ${date} (D56). Each rule names the memory note`,
    'that holds its why. Private: this file never reaches a public repo.',
    '',
    ...bullets.map(ruleLine),
    '',
  ].join('\n')
}

// The CLAUDE.md text with the section body replaced by a pointer and an import of the layer, between lean-gate's markers.
export function pointerText(text: string, s: Section, importPath: string): string {
  const body = [
    '',
    '',
    MD_START,
    'Moved to the lean-gate workspace rule layer by `lean-gate migrate` (3.0) and loaded here. Each rule names its memory note (the why); edit the layer, not this section.',
    '',
    `@${importPath}`,
    MD_END,
    '',
    '',
  ].join('\n')
  return text.slice(0, s.start) + s.heading + body + text.slice(s.end).replace(/^\n+/, '')
}

// ---- Memory notes (D54)

export type Note = { date: string; tag: string; text: string; raw: string }
const NOTE = /^- (\d{4}-\d{2}-\d{2}) \[([a-z]+)\] (.*)$/

export function parseNotes(text: string): Note[] {
  return text.replace(/\r/g, '').split('\n').flatMap(raw => {
    const m = NOTE.exec(raw)
    return m ? [{ date: m[1] ?? '', tag: m[2] ?? 'note', text: (m[3] ?? '').trim(), raw }] : []
  })
}

// The one file a note can go to, or why there is none: exactly one candidate, or the preferred name among several.
export function pickFile(candidates: string[], preferred: string[]): { file?: string; why?: string } {
  if (candidates.length === 0) return { why: 'no file found' }
  if (candidates.length === 1) return { file: candidates[0] }
  const p = preferred.find(x => candidates.includes(x))
  return p ? { file: p } : { why: `several candidates (${candidates.join(', ')})` }
}
// Plan and state file names: the word PLAN, HANDOFF or STATE between separators, so explanation.md or ESTATE.md never count;
// archives never count.
const word = (w: string) => new RegExp(`(^|[-_. ])${w}([-_. ]|$)`, 'i')
const named = (name: string, w: string) => /\.md$/i.test(name) && !/archive/i.test(name) && word(w).test(name.replace(/\.md$/i, ''))
export const isPlanName = (name: string) => named(name, 'PLAN')
export const isStateName = (name: string) => named(name, 'HANDOFF') || named(name, 'STATE')
export const PLAN_PREFERRED = ['docs/PLAN.md', 'PLAN.md']
export const STATE_PREFERRED = ['docs/HANDOFF.md', 'HANDOFF.md', 'docs/STATE.md', 'STATE.md']

// A section appended at the end of a markdown file (a blank line before it).
export function appendSection(text: string, heading: string, lines: string[]): string {
  return `${text.replace(/\s*$/, '')}\n\n${heading}\n\n${lines.join('\n')}\n`
}

export type MemoryInput = { key: string; notes: string; path?: string; plans: string[]; states: string[]; planText?: string; stateText?: string; links: string[] }
export type MemoryResult = {
  key: string
  path?: string
  toPlan: Note[]
  toState?: Note
  archived: Note[]
  kept: Note[]
  plan?: { file: string; text: string }
  state?: { file: string; text: string }
  notes: string
  archive: string[]
  report: string[]
}

// decision notes go to the plan file, the newest state note to the state file, every moved or older state note to the archive;
// notes and links stay in the inbox (notes.md). A project with no folder, or no single target file, keeps those notes.
// verb names the run in headings and archive lines: migrated (2.x to 3.0) or merged (the session-end inbox merge, D26).
export function migrateMemory(m: MemoryInput, date: string, verb = 'migrated'): MemoryResult {
  const notes = parseNotes(m.notes)
  // A target whose text could not be read is no target: its notes stay in the inbox rather than be archived unwritten.
  const target = (c: string[], pref: string[], text?: string): { file?: string; why?: string } => {
    if (m.path === undefined) return { why: 'no registered folder' }
    const p = pickFile(c, pref)
    return p.file !== undefined && text === undefined ? { why: `${p.file} could not be read` } : p
  }
  const plan = target(m.plans, PLAN_PREFERRED, m.planText)
  const state = target(m.states, STATE_PREFERRED, m.stateText)
  const decisions = notes.filter(n => n.tag === 'decision')
  const states = notes.filter(n => n.tag === 'state')
  const toPlan = plan.file !== undefined ? decisions : []
  const newest = states.length > 0 ? [...states].sort((a, b) => a.date.localeCompare(b.date)).at(-1) : undefined
  const toState = state.file !== undefined ? newest : undefined
  const archived = [...toPlan, ...(state.file !== undefined ? states : [])]
  const kept = notes.filter(n => !archived.includes(n))
  const report: string[] = [`${m.key}${m.path ? ` (${m.path})` : ''}: ${notes.length} notes`]
  if (decisions.length > 0) report.push(plan.file ? `  ${decisions.length} decision notes -> ${plan.file}` : `  ${decisions.length} decision notes stay in the inbox: ${plan.why}`)
  if (states.length > 0) report.push(state.file ? `  newest state note -> ${state.file}; ${states.length} state notes archived` : `  ${states.length} state notes stay in the inbox: ${state.why}`)
  const rest = kept.length
  if (rest > 0) report.push(`  ${rest} notes stay in the inbox (notes.md)`)
  if (m.links.length > 0) report.push(`  linked to ${m.links.join(', ')}: shared facts belong in a common parent folder's RULES.md or a pack (D27); links kept`)
  const keptRaw = new Set(kept.map(n => n.raw))
  const out: MemoryResult = {
    key: m.key,
    path: m.path,
    toPlan,
    toState,
    archived,
    kept,
    notes: m.notes.replace(/\r/g, '').split('\n').filter(l => !NOTE.test(l) || keptRaw.has(l)).join('\n'),
    archive: archived.map(n => `${n.raw} (${verb} ${date})`),
    report,
  }
  if (plan.file && toPlan.length > 0 && m.planText !== undefined) out.plan = { file: plan.file, text: appendSection(m.planText, `## Decisions from lean-gate memory (${verb} ${date})`, toPlan.map(n => `- ${n.date}: ${n.text}`)) }
  // One file can be both the plan and the state: the state goes after what the plan just got.
  const stateText = state.file !== undefined && state.file === out.plan?.file ? out.plan.text : m.stateText
  if (state.file && toState && stateText !== undefined) out.state = { file: state.file, text: appendSection(stateText, `## Last lean-gate memory state (${verb} ${date})`, [`- ${toState.date}: ${toState.text}`]) }
  return out
}

// ---- The whole plan

export type Write = { path: string; text: string; why: string }
export type MigrationInput = {
  date: string
  claudeMd?: { path: string; text: string }
  layerPath: string
  importPath: string
  layerExists: boolean
  memory: MemoryInput[]
  memoryRoot: string
}
export type MigrationPlan = { writes: Write[]; appendArchive: { path: string; lines: string[] }[]; report: string[] }

export function planMigration(i: MigrationInput): MigrationPlan {
  const writes: Write[] = []
  const appendArchive: { path: string; lines: string[] }[] = []
  const report: string[] = ['lean-gate 3.0 migration: what becomes what', '']
  const s = i.claudeMd ? standingSection(i.claudeMd.text) : undefined
  if (!i.claudeMd || !s) report.push('Standing rules: no "## Standing rules" section to move (none found, or already moved)')
  else if (i.layerExists) report.push(`Standing rules: ${i.layerPath} exists already; left as it is (move the section by hand)`)
  else {
    const tagged = s.bullets.map(ruleLine).filter(l => l.includes('[gate:')).length
    writes.push({ path: i.layerPath, text: workspaceLayer(s.bullets, i.claudeMd.path, i.date), why: `${s.bullets.length} standing rules, ${tagged} with a gate tag` })
    writes.push({ path: i.claudeMd.path, text: pointerText(i.claudeMd.text, s, i.importPath), why: 'section body becomes a pointer and an import of the layer' })
    report.push(`Standing rules: ${s.bullets.length} bullets in ${i.claudeMd.path} -> ${i.layerPath} (${tagged} with a gate tag); the section keeps a pointer and an @ import`)
    if (s.other > 0) report.push(`  ${s.other} other lines in the section (not bullets) are kept only in the backup; check them`)
  }
  report.push('', 'Memory notes (decision -> plan file, newest state -> state file, notes and links stay in the inbox):')
  // Two memory folders can belong to one project (its name and an old one): the second builds on what the first wrote.
  const written = (file: string | undefined, text: string | undefined) => writes.filter(w => w.path === file).at(-1)?.text ?? text
  for (const given of i.memory) {
    const at = (file: string | undefined) => (file === undefined ? undefined : `${given.path}/${file}`)
    const m = {
      ...given,
      planText: written(at(pickFile(given.plans, PLAN_PREFERRED).file), given.planText),
      stateText: written(at(pickFile(given.states, STATE_PREFERRED).file), given.stateText),
    }
    const r = migrateMemory(m, i.date)
    report.push(...r.report)
    if (r.plan) writes.push({ path: `${m.path}/${r.plan.file}`, text: r.plan.text, why: `${r.toPlan.length} decisions from memory` })
    if (r.state) writes.push({ path: `${m.path}/${r.state.file}`, text: r.state.text, why: 'newest state note from memory' })
    if (r.archived.length > 0) {
      writes.push({ path: `${i.memoryRoot}/${m.key}/notes.md`, text: r.notes, why: `${r.archived.length} notes moved out of the inbox` })
      appendArchive.push({ path: `${i.memoryRoot}/${m.key}/notes-archive.md`, lines: r.archive })
    }
  }
  report.push('', `Files written: ${writes.length}; archives appended: ${appendArchive.length}. Every file is backed up first; lean-gate migrate --undo restores.`)
  return { writes, appendArchive, report }
}
