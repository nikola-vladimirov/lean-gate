import { expect, test } from 'claude-code/testing'

import { applyVault, HARD_STOPS, planLines, planVault, readSources, undoVault, type Io } from './migrate-vault'
import { readLean, workStyle } from './leanfile'
import { parseProjects } from './projectsmd'
import { leanSettings, LEAN_DIR, withLean } from './vault'

const VAULT = 'E:/ws'
const CLAUDE = 'C:/u/.claude'
const BACKUP = `${CLAUDE}/lean-gate/backups/move-to-vault-1`

const parent = (p: string): string => p.slice(0, Math.max(p.lastIndexOf('/'), 0))

// A file system in memory. stopAfter: the writes that work before one fails, for a move that stops half way.
function disk(start: Record<string, string>, folders: string[] = []) {
  const files = new Map(Object.entries(start))
  const dirs = new Set<string>()
  const under = (p: string) => {
    for (let d = parent(p); d !== ''; d = parent(d)) dirs.add(d)
  }
  for (const p of [...files.keys(), ...folders.map(f => `${f}/x`)]) under(p)
  const state = { stopAfter: Infinity }
  const put = (path: string, text: string) => {
    files.set(path, text)
    under(path)
  }
  const io: Io = {
    read: p => files.get(p),
    files: d => [...files.keys()].filter(p => p.startsWith(`${d}/`)).map(p => p.slice(d.length + 1)),
    isDir: p => dirs.has(p),
    write: (p, text) => {
      if (state.stopAfter-- <= 0) throw new Error('the disk is full')
      put(p, text)
    },
    copy: (from, to) => put(to, files.get(from) as string),
    move: (from, to) => {
      put(to, files.get(from) as string)
      files.delete(from)
    },
    removeEmptyDir: d => {
      if (![...files.keys(), ...dirs].some(p => p.startsWith(`${d}/`))) dirs.delete(d)
    },
  }
  return { io, files, dirs, state }
}

const OLD_JSON = {
  mode: 'block',
  person: 'nick',
  rules: { 'no-haiku-coding': 'block', 'no-em-dashes': 'block', 'release-needs-review': 'block', 'owner-only': 'block' },
  modes: { Lean: { rules: { 'max-agents': 'block', 'lead-only': 'block' } } },
  default_mode: 'Lean',
  folder_modes: [{ path: 'E:/ws/a', mode: 'Lean' }],
  agent_caps: {},
  workflow: 'Lead plans: never writes code; uses "outside" builders',
  panel: true,
  panel_start: 'closed',
  release_commands: ['release.sh'],
}

const FILES: Record<string, string> = {
  [`${CLAUDE}/lean-gate.json`]: `${JSON.stringify(OLD_JSON, null, 2)}\n`,
  [`${CLAUDE}/lean-projects.json`]: `${JSON.stringify([
    { name: 'ws', path: 'E:\\ws', aliases: [] },
    { name: 'nashenski-engine', path: 'E:/ws/N/Engine Dir', aliases: ['Nashenski Engine', 'engine'] },
    { name: 'old', path: 'E:/ws/old' },
    { name: 'gone', path: 'E:/wt/gone' },
    { name: 'tf', path: 'E:/ws/tf' },
  ])}\n`,
  [`${CLAUDE}/lean-gate/rules/workspace.md`]: '# Workspace\r\n\r\n- Already here [gate: no-em-dashes]\r\n- A new global rule [gate: phpcs-before-done, block]\r\n',
  [`${CLAUDE}/lean-gate/memory/p/notes.md`]: 'note of p\n',
  [`${CLAUDE}/lean-gate/memory/q/notes.md`]: 'older note of q\n',
  [`${VAULT}/${LEAN_DIR}/notes/q/notes.md`]: 'newer note of q\n',
  [`${VAULT}/${LEAN_DIR}/rules/wordpress-plugin.md`]: '- Escape output\n- Use nonces\n',
  [`${VAULT}/${LEAN_DIR}/guardrails.md`]: '---\nmode: warn # my choice\n---\n# Guardrails\n',
  [`${VAULT}/RULES.md`]: '# Rules\n\n- Already here [gate: no-em-dashes]\n- Also here [gate: max-agents, block]\n\n## For wordpress-plugin\n\n- Escape output\n\n## Other\n\n- Last\n',
  [`${VAULT}/PROJECTS.md`]: '# PROJECTS\n\n| Project | Folder | Status |\n|---|---|---|\n| Workspace | root | active |\n| Nashenski Engine | `N/Engine Dir/` | active |\n| TF (old) | `tf/` | retired |\n',
}
const FOLDERS = ['E:/ws/a', 'E:/ws/N/Engine Dir', 'E:/ws/old', 'E:/ws/tf']

const plan = (d: ReturnType<typeof disk>) => planVault(readSources(d.io, VAULT, CLAUDE))
const lean = (d: ReturnType<typeof disk>) => Object.fromEntries(['careful.md', 'who-does-what.md', 'guardrails.md', 'general.md', 'browser.md'].map(n => [n, d.files.get(`${VAULT}/${LEAN_DIR}/${n}`)]))
const settings = (d: ReturnType<typeof disk>) => withLean(JSON.parse(d.files.get(`${CLAUDE}/lean-gate.json`) ?? '{}') as Record<string, unknown>, leanSettings(lean(d)))

test('the hard stops are the ten of the contract', () => {
  expect([...HARD_STOPS].sort()).toEqual(['agent-needs-model-effort', 'distinctive-session-names', 'free-opencode-only', 'lead-only', 'lean-gate-first', 'no-haiku-coding', 'no-secrets-outward', 'opencode-routed-work', 'owner-only', 'verdict-before-next'])
})

test('the plan says every change; the move keeps what the settings, rules and registry meant', () => {
  const d = disk(FILES, FOLDERS)
  const was = settings(d)
  const p = plan(d)
  const said = planLines(p).join('\n')
  for (const line of [
    'rule no-em-dashes in _lean/guardrails.md: Stop me becomes Remind me',
    'rule max-agents of the mode Lean: Stop me becomes Remind me',
    'rule max-agents in RULES.md: Stop me becomes Remind me',
    `rule phpcs-before-done from ${CLAUDE}/lean-gate/rules/workspace.md: Stop me becomes Remind me`,
    'the rule release-needs-review is gone',
    'old window settings are dropped from lean-gate.json',
    `${CLAUDE}/lean-gate/rules holds no rule file after the move: a link to that folder will point to an empty folder`,
    'mode: _lean/guardrails.md already sets it',
    'E:/wt/gone is registered but the folder is gone',
    'tf (E:/ws/tf) is no longer registered: its row in PROJECTS.md says retired',
    'stays in lean-gate.json: release_commands',
    'agent_caps is empty in lean-gate.json, which means not set',
    `${CLAUDE}/lean-gate/rules/workspace.md: moved into the backup`,
    `${CLAUDE}/lean-projects.json: moved into the backup`,
    `${VAULT}/${LEAN_DIR}/notes/p/notes.md: a copy of ${CLAUDE}/lean-gate/memory/p/notes.md`,
    '+ rules.owner-only: block',
    'registered projects: 5 now, 4 after the move',
  ]) expect(said).toContain(line)
  expect(said).not.toContain('notes/q/notes.md')
  expect(said).not.toContain('panel')
  applyVault(d.io, VAULT, BACKUP, p.changes)

  // The settings in force are the old ones, but for the levels named and the keys that are gone.
  expect(settings(d)).toEqual({
    ...was,
    rules: { 'no-haiku-coding': 'block', 'no-em-dashes': 'warn', 'owner-only': 'block' },
    modes: { Lean: { rules: { 'max-agents': 'warn', 'lead-only': 'block' } } },
    agent_caps: undefined,
    panel: undefined,
    panel_start: undefined,
    vault: VAULT,
  })
  expect(JSON.parse(d.files.get(`${CLAUDE}/lean-gate.json`) as string)).toEqual({ release_commands: ['release.sh'], vault: VAULT })
  expect(d.files.get(`${VAULT}/${LEAN_DIR}/guardrails.md`)).toContain('---\nmode: warn # my choice\n')
  expect(d.files.has(`${CLAUDE}/lean-projects.json`)).toBe(false)
  expect(d.files.has(`${CLAUDE}/lean-gate/rules/workspace.md`)).toBe(false)
  expect(d.files.has(`${VAULT}/${LEAN_DIR}/rules/wordpress-plugin.md`)).toBe(false)
  expect(d.files.get(`${VAULT}/${LEAN_DIR}/notes/q/notes.md`)).toBe('newer note of q\n')
  expect(d.files.get(`${VAULT}/RULES.md`)).toBe('# Rules\n\n- Already here [gate: no-em-dashes]\n- Also here [gate: max-agents, warn]\n\n## For wordpress-plugin\n\n- Escape output\n- Use nonces\n\n## Other\n\n- Last\n\n## Moved from lean-gate\n\n- A new global rule [gate: phpcs-before-done, warn]\n')
  const projects = d.files.get(`${VAULT}/PROJECTS.md`) as string
  expect(projects).toContain('| old | `old/` | active |')
  expect(projects).toContain('| gone | `E:/wt/gone` | missing folder |')
  // Every old name and alias is still a name or an alias of its folder.
  expect(parseProjects(projects, VAULT).map(x => [x.path, x.name, x.aliases])).toEqual([
    [VAULT, 'ws', ['Workspace']],
    ['E:/ws/N/Engine Dir', 'Engine Dir', ['Nashenski Engine', 'nashenski-engine', 'engine']],
    ['E:/ws/old', 'old', ['old']],
    ['E:/wt/gone', 'gone', ['gone']],
  ])

  // A second run finds nothing to do.
  expect(plan(d).changes).toEqual([])
})

test('undo gives every file back byte for byte, also after a move that stopped half way', () => {
  const back = (d: ReturnType<typeof disk>) => Object.fromEntries([...d.files].filter(([p]) => !p.startsWith(`${CLAUDE}/lean-gate/backups/`)))
  const d = disk(FILES, FOLDERS)
  const dirs = [...d.dirs].sort()
  const p = plan(d)
  applyVault(d.io, VAULT, BACKUP, p.changes)
  d.files.set(`${VAULT}/RULES.md`, `${d.files.get(`${VAULT}/RULES.md`)}- the owner's line after the move\n`)
  undoVault(d.io, BACKUP)
  expect(back(d)).toEqual(FILES)
  expect([...d.dirs].filter(x => !x.startsWith(`${CLAUDE}/lean-gate/backups`)).sort()).toEqual(dirs)
  // What was there before the undo is kept, the owner's line with it.
  expect([...d.files].some(([path, text]) => path.startsWith(`${BACKUP}/undone/`) && text.includes('after the move'))).toBe(true)
  expect(d.files.has(`${BACKUP}/manifest.undone.json`)).toBe(true)

  for (let writes = 1; writes < p.changes.length; writes++) {
    const half = disk(FILES, FOLDERS)
    half.state.stopAfter = writes
    let stopped = false
    try {
      applyVault(half.io, VAULT, BACKUP, plan(half).changes)
    } catch {
      stopped = true
    }
    half.state.stopAfter = Infinity
    if (stopped) undoVault(half.io, BACKUP)
    if (stopped) expect(back(half)).toEqual(FILES)
  }
})

test('a registry that the table already holds adds no row and no column; a broken file stops the plan', () => {
  const d = disk({ [`${CLAUDE}/lean-projects.json`]: '[{"name":"a","path":"E:/ws/a"}]\n', [`${VAULT}/PROJECTS.md`]: '| Project | Folder |\n|---|---|\n| a | `a/` |\n' }, FOLDERS)
  // The starter files make the vault, so the registry in PROJECTS.md is read after lean-projects.json is gone.
  const starters = ['careful.md', 'who-does-what.md', 'guardrails.md', 'general.md'].map(n => `${VAULT}/${LEAN_DIR}/${n}`)
  expect(plan(d).changes.map(c => c.path)).toEqual([...starters, `${CLAUDE}/lean-gate.json`, `${CLAUDE}/lean-projects.json`])
  expect(planLines(plan(d)).join('\n')).not.toContain('starts settings in this vault')
  const broken = disk({ [`${CLAUDE}/lean-gate.json`]: '{', [`${CLAUDE}/lean-projects.json`]: '[]' })
  expect(plan(broken).error).toContain('lean-gate.json is not a JSON object')
  expect(plan(disk({ [`${CLAUDE}/lean-projects.json`]: '{}' })).error).toContain('lean-projects.json is not a JSON list')
})

test('an old helpers.ponytail becomes ponytail.level, and the settings in force mean the same', () => {
  const run = (json: string, general?: string) => {
    const d = disk({ [`${CLAUDE}/lean-gate.json`]: json, ...(general === undefined ? {} : { [`${VAULT}/${LEAN_DIR}/general.md`]: general }) })
    const was = workStyle(settings(d))
    const p = plan(d)
    applyVault(d.io, VAULT, BACKUP, p.changes)
    expect(workStyle(settings(d))).toEqual(was)
    expect(plan(d).changes).toEqual([])
    return { general: d.files.get(`${VAULT}/${LEAN_DIR}/general.md`) ?? '', now: settings(d), said: p.words.join('\n') }
  }
  const a = run('{"helpers":{"ponytail":false,"context_nudge":false}}\n')
  expect([a.now.helpers, a.now.ponytail]).toEqual([{ context_nudge: false }, { level: 'off' }])
  expect(a.said).toContain('helpers.ponytail: false becomes ponytail.level: off')
  // The map in general.md won whole before, so what lean-gate.json had beside it was not in force and is not moved in.
  const b = run('{"helpers":{"startup_notes":false}}\n', '---\nhelpers.ponytail: false\n---\nMy words.\n')
  expect([b.now.helpers, b.now.ponytail]).toEqual([undefined, { level: 'off' }])
  expect(b.general).toBe('---\nponytail.level: off\n---\nMy words.\n')
  const c = run('{"helpers":{"ponytail":true}}\n')
  expect([c.now.helpers, c.now.ponytail]).toEqual([undefined, undefined])
  expect(c.said).toContain('the old key helpers.ponytail is dropped')
  const e = run('{"helpers":{"ponytail":false},"ponytail":{"level":"lite"}}\n')
  expect(e.now.ponytail).toEqual({ level: 'lite' })
})

test('with no settings and nothing to move, the move starts the vault: four files that set nothing, and undo takes them back', () => {
  const d = disk({}, [VAULT])
  const p = plan(d)
  expect(planLines(p).join('\n')).toContain('starts settings in this vault')
  applyVault(d.io, VAULT, BACKUP, p.changes)
  expect(['careful.md', 'who-does-what.md', 'guardrails.md', 'general.md'].every(n => d.files.has(`${VAULT}/${LEAN_DIR}/${n}`))).toBe(true)
  expect(readLean(lean(d), {})).toEqual({ settings: {}, problems: [], good: {} })
  expect(settings(d)).toEqual({ vault: VAULT })
  expect(plan(d).changes).toEqual([])
  undoVault(d.io, BACKUP)
  expect([...d.files.keys()].filter(path => !path.startsWith(`${CLAUDE}/lean-gate/backups/`))).toEqual([])
  // Another vault named before is said in the words.
  const other = disk({ [`${CLAUDE}/lean-gate.json`]: '{"vault":"D:/notes"}\n' }, [VAULT])
  expect(planLines(plan(other)).join('\n')).toContain('lean-gate.json names this vault instead of D:/notes')
})

test('the words say when a link to the old rules folder will show no rules, and nothing when packs stay', () => {
  const said = (extra: Record<string, string>) => planLines(plan(disk({ [`${CLAUDE}/lean-gate/rules/a.md`]: '- One\n', ...extra }, [VAULT]))).join('\n')
  expect(said({ [`${CLAUDE}/lean-gate/rules/a.md.bak`]: 'x' })).toContain('will point to a folder without rules (1 other files stay)')
  expect(said({ [`${CLAUDE}/lean-gate/rules/packs/mine.md`]: '- Two\n' })).not.toContain('a link to that folder')
})
