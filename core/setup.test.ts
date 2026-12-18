import { expect, test } from 'claude-code/testing'

import { mergeConfig, regexOk } from '../hooks/gate'
import { BLOCK_END, BLOCK_START } from './rules'
import {
  APPS,
  RULE_POINTER_FILES,
  TRACKER_CHOICES,
  adapterLines,
  adapterReport,
  hookState,
  planSetup,
  pointerLine,
  setupStatus,
  statusLines,
  trackerPreset,
  withPointer,
  type AdapterFacts,
  type TrackerChoice,
} from './setup'

const PRESET_NAMES = TRACKER_CHOICES.filter((c): c is Exclude<TrackerChoice, 'none'> => c !== 'none')
const FIELDS = ['name', 'start', 'sync', 'start_match', 'claim_match', 'code', 'branch', 'docs', 'mirrored', 'sync_match'] as const
const re = (s: string) => new RegExp(s, 'i')
// The tracker as the gate runs it: {code} is filled into branch.
const gated = (choice: Exclude<TrackerChoice, 'none'>) => {
  const merged = mergeConfig({ trackers: [trackerPreset(choice, ['E:/proj'])] }).trackers
  expect(merged.length).toBe(1)
  return merged[0]!
}
const subject = (code: string, text: string) => new RegExp(`^(?:${code})`, 'i').test(text)

test('every preset is a valid tracker the gate keeps', () => {
  expect(trackerPreset('none', ['E:/proj'])).toBeUndefined()
  for (const choice of PRESET_NAMES) {
    const t = trackerPreset(choice, ['E:/proj'])
    expect(t).toBeDefined()
    if (t === undefined) continue
    expect(t.paths).toEqual(['E:/proj'])
    for (const f of FIELDS) expect(typeof t[f]).toBe('string')
    expect(t.name !== '' && t.start !== '' && t.start_match !== '' && t.claim_match !== '' && t.code !== '').toBe(true)
    for (const f of ['start_match', 'claim_match', 'code', 'branch', 'docs', 'mirrored', 'sync_match'] as const) {
      expect(regexOk(t[f]) || t[f] === '').toBe(true)
    }
    const g = gated(choice)
    expect(g.name).toBe(t.name)
    expect(g.start_match).toBe(t.start_match)
    expect(g.branch).toBe(t.branch.replace('{code}', `(?:${t.code})`))
  }
})

test('trackerPreset normalises folders and needs one', () => {
  expect(trackerPreset('github', [])).toBeUndefined()
  expect(trackerPreset('github', ['  '])).toBeUndefined()
  expect(trackerPreset('github', ['E:\\Work\\app\\', 'E:/Work/other/'])?.paths).toEqual(['E:/Work/app', 'E:/Work/other'])
})

test('GitHub preset matches gh issue commands and GH-12 or #12 codes', () => {
  const t = gated('github')
  for (const cmd of ['gh issue list', 'cd repo && gh issue list --assignee @me', 'GH_TOKEN=x gh issue view 12', 'git status; gh issue status']) expect(re(t.start_match).test(cmd)).toBe(true)
  for (const cmd of ['echo gh issue list', 'git issue list', 'gh pr list', 'gh issue create']) expect(re(t.start_match).test(cmd)).toBe(false)
  for (const cmd of ['gh issue create --title x', 'gh issue develop 12 --checkout', 'gh issue edit 12 --add-assignee @me']) expect(re(t.claim_match).test(cmd)).toBe(true)
  for (const cmd of ['gh issue edit 12 --title x', 'gh issue list', 'echo gh issue create']) expect(re(t.claim_match).test(cmd)).toBe(false)
  expect(subject(t.code, '#12 fix login')).toBe(true)
  expect(subject(t.code, 'GH-12 fix login')).toBe(true)
  expect(subject(t.code, 'fix login')).toBe(false)
  expect(re(t.branch).test('nick/GH-12-fix-login')).toBe(true)
  expect(re(t.branch).test('main')).toBe(false)
  expect(re(t.branch).test('nick/fix-login')).toBe(false)
  expect(t.sync_match + t.mirrored + t.sync).toBe('')
  expect(re(t.docs).test('docs/README.md') && !re(t.docs).test('src/a.ts')).toBe(true)
})

test('Linear preset matches linear issue commands and team codes', () => {
  const t = gated('linear')
  for (const cmd of ['linear issue list', 'cd app && linear issue view ENG-12']) expect(re(t.start_match).test(cmd)).toBe(true)
  for (const cmd of ['echo linear issue list', 'linear team list']) expect(re(t.start_match).test(cmd)).toBe(false)
  for (const cmd of ['linear issue start ENG-12', 'linear issue create --title x', 'linear issue update ENG-12 --state "In Progress"']) expect(re(t.claim_match).test(cmd)).toBe(true)
  for (const cmd of ['linear issue update ENG-12 --title x', 'linear issue list']) expect(re(t.claim_match).test(cmd)).toBe(false)
  expect(subject(t.code, 'ENG-123 add login')).toBe(true)
  expect(subject(t.code, 'add login')).toBe(false)
  expect(re(t.branch).test('nick/eng-123-add-login')).toBe(true)
  expect(re(t.branch).test('add-login')).toBe(false)
})

test('Planka preset is the hub template: start, claim, sync and mirrored docs', () => {
  const t = gated('planka')
  expect(re(t.start_match).test('node planka/planka.mjs start commerce')).toBe(true)
  expect(re(t.start_match).test('node "planka/planka.mjs" start commerce')).toBe(true)
  expect(re(t.start_match).test('node planka/planka.mjs list')).toBe(false)
  expect(re(t.claim_match).test('node planka/planka.mjs create EN "x"')).toBe(true)
  expect(re(t.claim_match).test('node planka/planka.mjs move EN8 "In Progress"')).toBe(true)
  expect(re(t.claim_match).test('node planka/planka.mjs move EN8 Done')).toBe(false)
  expect(re(t.sync_match).test('node planka/sync.mjs commerce')).toBe(true)
  for (const p of ['docs/PLAN.md', 'CLAUDE.md', 'Nashenski-HANDOFF.md']) expect(re(t.mirrored).test(p)).toBe(true)
  expect(re(t.mirrored).test('src/a.ts')).toBe(false)
  expect(subject(t.code, 'EN8 add the courier')).toBe(true)
  expect(re(t.branch).test('nick/EN8-add-courier')).toBe(true)
})

test('planSetup sets the default mode and keeps every other key and tracker', () => {
  const other = { name: 'Mine', paths: ['E:/x'], start: 's' }
  const current = { mode: 'block', rules: { 'no-haiku-coding': 'block' }, trackers: [other], person: 'nick' }
  const plan = planSetup(current, { tracker: 'github', paths: ['E:/proj'] })
  expect(plan.error).toBeUndefined()
  expect(plan.next.default_mode).toBe('Balanced')
  expect(plan.next.mode).toBe('block')
  expect(plan.next.person).toBe('nick')
  expect(plan.next.rules).toEqual({ 'no-haiku-coding': 'block' })
  const trackers = plan.next.trackers as { name: string }[]
  expect(trackers.map(t => t.name)).toEqual(['Mine', 'GitHub Issues'])
  expect(trackers[0]).toEqual(other)
  expect(plan.changes.length).toBe(2)
  // The input is not touched.
  expect(current.trackers.length).toBe(1)
  expect('default_mode' in current).toBe(false)
})

test('planSetup leaves an existing default mode and an existing tracker of that name alone', () => {
  const first = planSetup({}, { mode: 'lean', tracker: 'github', paths: ['E:/a'] })
  expect(first.next.default_mode).toBe('Lean')
  const again = planSetup(first.next, { mode: 'Quality', tracker: 'github', paths: ['E:/b'] })
  expect(again.changes).toEqual([])
  expect(again.next).toEqual(first.next)
  expect(again.notes.length).toBe(2)
  expect(again.notes[0]).toContain('lean-gate mode use Quality --default')
  expect(planSetup(first.next, {}).notes[0]).toBe('default_mode stays Lean')
})

test('planSetup rejects an unknown mode, tracker or missing folder, and accepts the owner\'s own mode', () => {
  expect(planSetup({}, { mode: 'Turbo' }).error).toContain('unknown mode Turbo')
  expect(planSetup({}, { tracker: 'jira', paths: ['E:/a'] }).error).toContain('unknown tracker jira')
  expect(planSetup({}, { tracker: 'planka', paths: [] }).error).toContain('--path')
  expect(planSetup({ modes: { Mine: { scope: 'off' } } }, { mode: 'mine' }).next.default_mode).toBe('Mine')
  expect(planSetup({}, {}).changes).toEqual(['set default_mode to Balanced'])
})

test('planSetup does not touch trackers that is not a list, or past the gate limit', () => {
  const odd = planSetup({ trackers: 'x' }, { tracker: 'linear', paths: ['E:/a'] })
  expect(odd.next.trackers).toBe('x')
  expect(odd.notes[0]).toContain('not a list')
  const full = Array.from({ length: 20 }, (_, i) => ({ name: `T${i}`, paths: ['E:/a'] }))
  const capped = planSetup({ trackers: full }, { tracker: 'linear', paths: ['E:/a'] })
  expect((capped.next.trackers as unknown[]).length).toBe(20)
  expect(capped.notes[0]).toContain('20 trackers')
  expect(planSetup({}, { tracker: 'planka', paths: ['E:/a'] }).notes[0]).toContain('template')
})

test('setupStatus says what is done and what is not', () => {
  const none = setupStatus({ global: {}, scanned: '', models: 0, approved: 0 })
  expect(none.map(r => r.done)).toEqual([false, false, true, false, false])
  expect(statusLines(none)[0]).toBe('todo setup: not done: lean-gate setup --yes')
  const all = setupStatus({ done: '2026-12-02', global: { default_mode: 'Lean', trackers: [{ name: 'Linear' }, 7] }, scanned: '2026-12-02T10:00:00Z', models: 5, approved: 2 })
  expect(all.every(r => r.done)).toBe(true)
  expect(statusLines(all)).toEqual([
    'ok   setup: done 2026-12-02',
    'ok   default mode: Lean',
    'ok   tracker: Linear',
    'ok   machine scan: 2026-12-02, 5 models found',
    'ok   approved models: 2 approved',
  ])
})

const OURS = (name: string) => `#!/bin/sh\n# lean-gate managed hook: x\nnode "$cli" hook ${name} "$@"\n`
const BLOCK = `# Rules\n${BLOCK_START}\n- a rule\n${BLOCK_END}\n`
const ALL_ON_PATH = Object.fromEntries(APPS.map(a => [a.command, `/bin/${a.command}`]))

test('hookState reads our hook files', () => {
  expect(hookState({ 'pre-commit': OURS('pre-commit'), 'pre-push': OURS('pre-push') })).toBe('installed')
  expect(hookState({ 'pre-commit': OURS('pre-commit') })).toBe('partial')
  expect(hookState({ 'pre-commit': OURS('pre-commit'), 'pre-push': '#!/bin/sh\nhusky\n' })).toBe('partial')
  expect(hookState({ 'pre-commit': OURS('pre-push') })).toBe('other')
  expect(hookState({ 'pre-commit': '#!/bin/sh\nhusky\n' })).toBe('other')
  expect(hookState({})).toBe('none')
})

test('adapterReport: a set up repository leaves no gaps and Claude Code is the only full level', () => {
  const facts: AdapterFacts = {
    onPath: { ...ALL_ON_PATH, antigravity: undefined },
    repo: 'E:/proj',
    files: { agents: BLOCK, claude: '@AGENTS.md\n', gemini: 'x\n\n  @AGENTS.md  \r\n' },
    hooks: { 'pre-commit': OURS('pre-commit'), 'pre-push': OURS('pre-push') },
  }
  const r = adapterReport(facts)
  expect(r.gaps).toEqual([])
  expect(r.commands).toEqual([])
  expect(r.apps.map(a => a.name)).toEqual(['Claude Code', 'Codex', 'OpenCode', 'Gemini CLI', 'Antigravity'])
  expect(r.apps.map(a => a.found)).toEqual([true, true, true, true, false])
  expect(r.apps.map(a => a.level)).toEqual(['full: plugin hooks and panel, git hooks', 'instructions + git hooks', 'instructions + git hooks', 'instructions + git hooks', 'not on PATH'])
  expect(r.apps[0]).toEqual({ id: 'claude', name: 'Claude Code', command: 'claude', found: true, path: '/bin/claude', block: 'yes', import: 'yes', importFile: 'CLAUDE.md', hooks: 'installed', level: 'full: plugin hooks and panel, git hooks', note: '' })
  expect(r.apps[1]?.import).toBe('not needed')
  expect(r.apps[1]?.importFile).toBeUndefined()
})

test('adapterReport: an empty repository lists the gaps and the commands that fill them', () => {
  const r = adapterReport({ onPath: ALL_ON_PATH, repo: 'E:/proj', files: { agents: '# mine\n' }, hooks: {} })
  expect(r.apps.map(a => a.block)).toEqual(['no', 'no', 'no', 'no', 'no'])
  expect(r.apps.map(a => a.level)).toEqual(['full: plugin hooks and panel', 'none yet', 'none yet', 'none yet', 'none yet'])
  expect(r.commands).toEqual(['lean-gate rules build', 'lean-gate hooks install'])
  expect(r.gaps).toContain('AGENTS.md has no lean-gate rules block')
  expect(r.gaps).toContain('CLAUDE.md does not import @AGENTS.md')
  expect(r.gaps).toContain('GEMINI.md is missing: create it with the line @AGENTS.md')
  expect(r.gaps).toContain('git hooks: none')
  const lines = adapterLines(r)
  expect(lines[0]).toBe('folder: E:/proj')
  expect(lines[lines.length - 1]).toBe('fix: lean-gate rules build; lean-gate hooks install')
  expect(lines).toContain('Codex: on PATH (/bin/codex)')
  expect(lines).toContain('  enforcement: none yet (no proven hook adapter yet)')
})

test('adapterReport: apps not on the PATH need no import, a foreign hook is chained, no repo means no gaps', () => {
  const foreign = adapterReport({ onPath: { claude: '/bin/claude' }, repo: 'E:/proj', files: { agents: BLOCK, claude: 'no import here' }, hooks: { 'pre-commit': 'husky' } })
  expect(foreign.gaps).toEqual(["CLAUDE.md does not import @AGENTS.md", "the git hooks are not lean-gate's (hooks install chains them)"])
  expect(foreign.apps[3]?.found).toBe(false)
  expect(foreign.apps[3]?.level).toBe('not on PATH')
  const nowhere = adapterReport({ onPath: ALL_ON_PATH, files: {}, hooks: {} })
  expect(nowhere.repo).toBeUndefined()
  expect(nowhere.gaps).toEqual([])
  expect(nowhere.apps[0]?.hooks).toBe('no repo')
  expect(nowhere.apps[1]?.level).toBe('none yet')
  expect(adapterLines(nowhere)[0]).toContain('not in a git repository')
})

test('adapterReport: a block with no end marker does not count', () => {
  const r = adapterReport({ onPath: ALL_ON_PATH, repo: 'E:/proj', files: { agents: `${BLOCK_START}\n- a rule\n` }, hooks: {} })
  expect(r.apps[1]?.block).toBe('no')
})

const MARKER = '<!-- lean-gate: workspace rules -->'
const PTR = pointerLine('E:/Claude Sessions/CLAUDE.md')

test('pointerLine is one line with the marker and the path', () => {
  expect(PTR).toContain(MARKER)
  expect(PTR).toContain('E:/Claude Sessions/CLAUDE.md')
  expect(PTR.includes('\n')).toBe(false)
})

test('RULE_POINTER_FILES names the three agents and their files', () => {
  expect(RULE_POINTER_FILES.map(f => f.id)).toEqual(['opencode', 'codex', 'gemini'])
  expect(RULE_POINTER_FILES.every(f => f.file.endsWith('.md'))).toBe(true)
})

test('withPointer on undefined makes a file that is just the line', () => {
  expect(withPointer(undefined, PTR)).toBe(`${PTR}\n`)
})

test('withPointer appends the line to a file that lacks it and keeps its text', () => {
  const out = withPointer('# my rules\nsome text', PTR)
  expect(out).toContain('# my rules')
  expect(out).toContain('some text')
  expect(out?.endsWith(`${PTR}\n`)).toBe(true)
})

test('withPointer does nothing when the same line is already there', () => {
  expect(withPointer(`${PTR}\n`, PTR)).toBeUndefined()
  expect(withPointer(PTR, PTR)).toBeUndefined()
})

test('withPointer replaces an old path and keeps the other lines', () => {
  const old = pointerLine('E:/old/CLAUDE.md')
  const out = withPointer(`keep one\n${old}\nkeep two\n`, PTR)
  expect(out).not.toContain('E:/old/CLAUDE.md')
  expect(out).toContain('E:/Claude Sessions/CLAUDE.md')
  expect(out).toContain('keep one')
  expect(out).toContain('keep two')
  expect((out ?? '').split(MARKER).length - 1).toBe(1)
})

test('withPointer keeps CRLF in a CRLF file', () => {
  const old = pointerLine('E:/old/CLAUDE.md')
  const replaced = withPointer(`a\r\n${old}\r\nb\r\n`, PTR)
  expect(replaced).toContain(PTR)
  expect((replaced ?? '').split('\r\n').join('')).not.toContain('\n')
  const appended = withPointer('a\r\nb\r\n', PTR)
  expect(appended).toContain(PTR)
  expect((appended ?? '').split('\r\n').join('')).not.toContain('\n')
})
