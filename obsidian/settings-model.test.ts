/* eslint-disable security/detect-object-injection -- security-ok: keys are the literals of this test */
import { expect, test } from 'claude-code/testing'
import { workStyle } from '../core/leanfile'
import { RULES } from '../core/rules'
import { GROUPS, HARD_STOPS, RULE_LINES, groupsOf } from './settings-rules'
import { cellPath, choiceFor, claudeScan, editLeanText, editMode, editProject, familyLabel, modelChoices, planWrites, projectCells, readValues, retag, ruleState, siteHost, unwritten, useMode } from './settings-model'

const values = (json: Record<string, unknown>, files: Record<string, string | undefined> = {}) => readValues({ json, files, good: {} })
const lean = (front: string) => `---\n${front}\n---\n`

test('5.0 Settings: every rule has its plain line and sits in a group, and the hard stops are rules', () => {
  expect(RULES.filter(r => RULE_LINES[r] === undefined)).toEqual([])
  const grouped = GROUPS.flatMap(([, ids]) => ids)
  expect(RULES.filter(r => !grouped.includes(r))).toEqual([])
  expect([...HARD_STOPS].filter(r => !(RULES as readonly string[]).includes(r))).toEqual([])
  expect(groupsOf(['mine']).at(-1)).toEqual(['Your own rules', ['mine']])
})

test('5.0 Settings: the vault wins over lean-gate.json, and a map moved into the vault brings the json entries with it', () => {
  const v = values({ mode: 'block', rules: { 'no-em-dashes': 'off', 'tests-before-done': 'block' } }, { 'guardrails.md': lean('mode: warn') })
  expect(v.effective.mode).toBe('warn')
  const [write] = planWrites({ 'rules.no-em-dashes': 'block' }, v)
  expect(write).toEqual({ file: 'guardrails.md', changes: { 'rules.no-em-dashes': 'block', 'rules.tests-before-done': 'block' } })
  const text = editLeanText(write?.file ?? '', undefined, write?.changes ?? {})
  expect(values({}, { 'guardrails.md': text }).effective.rules).toEqual({ 'no-em-dashes': 'block', 'tests-before-done': 'block' })
  expect(() => planWrites({ release_commands: [] }, v)).toThrow('no settings file')
})

const RULES_MD = ['# Rules', '- No dashes [gate: no-em-dashes, warn]', '```', '- [gate: no-em-dashes, warn]', '```', '## For wp', '- Ours [gate: no-em-dashes, off]', '## More', '- Tests first [gate: tests-before-done]'].join('\n')

test('5.0 Settings: how Claude works reads the note over lean-gate.json, and a bad word is a mistake, not a level', () => {
  const set = values({ ponytail: { level: 'ultra' } }, { 'general.md': lean(['ponytail.level: lite', 'grill.when: off', 'grill.docs: false'].join(String.fromCharCode(10))) })
  expect(workStyle(set.effective)).toEqual({ ponytail: 'lite', grill: { when: 'off', docs: false } })
  const bad = values({}, { 'general.md': lean('ponytail.level: loud') })
  expect(bad.problems.length).toBe(1)
  expect(workStyle(bad.effective).ponytail).toBe('full')
})

test('5.0 Settings: a level written in RULES.md is shown, and changing it changes only the tags that hold everywhere', () => {
  const state = ruleState(values({ mode: 'block', rules: { 'no-em-dashes': 'off' } }), RULES_MD)
  expect(state.levels['no-em-dashes']).toBe('warn')
  const changed = retag(RULES_MD, 'no-em-dashes', 'block').split('\n')
  expect(changed[1]).toBe('- No dashes [gate: no-em-dashes, block]')
  expect(changed[3]).toBe('- [gate: no-em-dashes, warn]')
  expect(changed[6]).toBe('- Ours [gate: no-em-dashes, off]')
  expect(retag(RULES_MD, 'tests-before-done', 'off').split('\n')[8]).toBe('- Tests first [gate: tests-before-done, off]')
})

const shop = { name: 'shop', path: 'E:/v/shop' }

test('5.0 Settings: How careful for a project gets a row, and its own values go with it when it follows the default again', () => {
  const start = values({}, { 'careful.md': lean('default_mode: Balanced') })
  expect(choiceFor(start, shop).source).toBe('default')
  const own = values({}, { 'careful.md': editLeanText('careful.md', lean('default_mode: Balanced'), editProject(start, shop, { role: 'code', route: 'opus:low' })) })
  expect(choiceFor(own, shop).mode?.name).toBe('shop')
  expect(choiceFor(own, shop).mode?.routing.code).toBe('opus:low')
  // What it had before comes along.
  expect(choiceFor(own, shop).mode?.lead).toBe('opus:xhigh')
  // A second change edits the same setting instead of making another.
  expect(Object.keys((editProject(own, shop, { scope: 'off' }) as { modes: object }).modes)).toEqual(['shop'])
  const back = useMode(own, shop, undefined)
  expect(back).toEqual({ folder_modes: [], modes: {} })
  expect(useMode(start, shop, 'Quality')).toEqual({ folder_modes: [{ path: 'E:/v/shop', mode: 'Quality' }] })
})

test('5.0 Settings: coding never gets the smallest model and complex work never goes outside', () => {
  expect(modelChoices('code', '')).toEqual(['sonnet', 'opus', 'outside', 'free', 'go'])
  expect(modelChoices('complex', 'fable')).toEqual(['sonnet', 'opus', 'fable'])
  expect(modelChoices('read', 'haiku')).toContain('haiku')
})

test('5.0 Settings: the Claude family words come from the scan, each with the model it stands for; only the word is saved', () => {
  const claude = (models: unknown[], problem = '') => ({ version: '2.1.354', path: 'C:/bin/claude.exe', models, problem })
  const scan = claudeScan({ scanned: '2026-12-22T10:00:00Z', claude: claude([{ id: 'claude/opus', name: 'Opus 5.6' }, { id: 'claude/sonnet', name: '' }, { id: 'claude/opus-4-1', name: 'Opus 4.1' }, { id: 'claude/haiku', name: 'Haiku 4.5' }]) })
  expect(scan.models.map(m => m.word)).toEqual(['opus', 'sonnet', 'haiku'])
  expect([scan.version, scan.checked, scan.asked, scan.problem]).toEqual(['2.1.354', '2026-12-22T10:00:00Z', true, ''])
  expect([familyLabel('opus', scan), familyLabel('sonnet', scan), familyLabel('fable', scan)]).toEqual(['opus (Opus 5.6)', 'sonnet', 'fable'])
  const words = scan.models.map(m => m.word)
  expect(modelChoices('code', '', words)).toEqual(['opus', 'sonnet', 'outside', 'free', 'go'])
  expect(modelChoices('read', 'fable', words)).toEqual(['opus', 'sonnet', 'haiku', 'outside', 'free', 'go', 'fable'])
  // Nothing of Claude Code in the scan: the family words.
  for (const old of [{}, { scanned: '2026-12-01T10:00:00Z', models: [{ id: 'claude/opus' }] }]) {
    expect([claudeScan(old).asked, claudeScan(old).models]).toEqual([false, []])
    expect(modelChoices('complex', '', claudeScan(old).models.map(m => m.word))).toEqual(['sonnet', 'opus'])
  }
})

test('5.0 Settings: the state and plan links of PROJECTS.md, and sites as the list keeps them', () => {
  const table = '| Project | **Folder** | State | Plan |\n|---|---|---|---|\n| Shop | `shop` | [handoff](docs/HANDOFF.md) | none |\n'
  expect(projectCells(table)).toEqual([{ folder: 'shop', state: '[handoff](docs/HANDOFF.md)', plan: 'none' }])
  expect(cellPath('[handoff](docs/HANDOFF.md)')).toBe('docs/HANDOFF.md')
  expect(cellPath('`STATE.md` in the folder')).toBe('STATE.md')
  expect(cellPath('see docs/PLAN.md')).toBe('docs/PLAN.md')
  expect(cellPath('[site](https://example.com/x.md)')).toBe('')
  expect(siteHost('https://Sub.Example.com/path')).toBe('sub.example.com')
  expect(siteHost('localhost:8080')).toBe('localhost:8080')
  expect(siteHost('not a host')).toBe(undefined)
  expect(siteHost('com')).toBe(undefined)
  expect(siteHost('пример.бг')).toBe('xn--e1afmkfd.xn--90ae')
})

// What Settings does on a change, on file texts held in memory: plan the writes, edit each text, read them all again.
const change = (files: Record<string, string | undefined>, changes: Record<string, unknown>, json: Record<string, unknown> = {}) => {
  const next = { ...files }
  for (const { file, changes: c } of planWrites(changes, values(json, files))) next[file] = editLeanText(file, next[file], c)
  return { files: next, read: values(json, next) }
}

test('5.0 Settings: a save is read back, so a value the file does not hold is named and never lost silently', () => {
  const changes = { auto_memory: true, 'helpers.guard_hints': false }
  const written = editLeanText('general.md', undefined, changes)
  expect(unwritten('general.md', written, changes)).toBeUndefined()
  expect(unwritten('general.md', written.replace('auto_memory: true', 'auto_memory: false'), changes)).toBe('auto_memory')
  expect(unwritten('general.md', lean('auto_memory: true'), changes)).toBe('helpers.guard_hints')
  expect(unwritten('general.md', undefined, changes)).toBe('auto_memory')
})

test('5.0 Settings: what each kind of control changes is in its file and reads back', () => {
  const cases: [string, Record<string, unknown>, string][] = [
    ['guardrails.md', { mode: 'warn' }, 'mode: warn'],
    ['guardrails.md', { scope: 'everywhere' }, 'scope: everywhere'],
    ['guardrails.md', { quiet: true }, 'quiet: true'],
    ['guardrails.md', { 'rules.read-cache': 'off' }, 'rules.read-cache: off'],
    ['guardrails.md', { 'reminders.ponytail-active': 'every' }, 'reminders.ponytail-active: every'],
    ['careful.md', { default_mode: 'Quality' }, 'default_mode: Quality'],
    ['who-does-what.md', { 'routing.code': 'opus:low' }, 'routing.code:'],
    ['who-does-what.md', { 'agent_caps.code': 2 }, 'agent_caps.code: 2'],
    ['who-does-what.md', { max_agents: 3 }, 'max_agents: 3'],
    ['who-does-what.md', { delegate_after_lead_calls: 5 }, 'delegate_after_lead_calls: 5'],
    ['who-does-what.md', { opencode_go: 'opencode-go/x-1' }, 'opencode_go: opencode-go/x-1'],
    ['general.md', { 'helpers.guard_hints': false }, 'helpers.guard_hints: false'],
    ['general.md', { 'ponytail.level': 'lite' }, 'ponytail.level: lite'],
    ['general.md', { 'grill.when': 'plans' }, 'grill.when: plans'],
    ['general.md', { 'grill.docs': false }, 'grill.docs: false'],
    ['general.md', { auto_memory: true }, 'auto_memory: true'],
    ['general.md', { auto_lessons: true }, 'auto_lessons: true'],
    ['general.md', { context_limit: 300000 }, 'context_limit: 300000'],
    ['general.md', { phpcs_standard: 'WordPress-Extra' }, 'phpcs_standard: WordPress-Extra'],
    ['general.md', { state_file: 'STATE.md' }, 'state_file: STATE.md'],
    ['general.md', { demo_pattern: '[.]zip$' }, 'demo_pattern:'],
    ['general.md', { person: 'nick' }, 'person: nick'],
    ['general.md', { review_mode: 'main' }, 'review_mode: main'],
    ['general.md', { workflow: 'Plan first: then build.' }, 'workflow:'],
    ['general.md', { folder_workflows: [{ path: 'E:/v/shop', workflow: 'Tests first.' }] }, 'folder_workflows:'],
    ['general.md', { trackers: [{ name: 'gh', paths: ['E:/v/shop'] }] }, 'trackers:'],
    ['browser.md', { sites: ['example.com', 'localhost:8080'] }, 'sites:'],
    ['browser.md', { sites: [] }, 'sites:'],
  ]
  for (const [file, changes, line] of cases) {
    const { files, read } = change({}, changes)
    expect(files[file]).toContain(line)
    expect(read.problems).toEqual([])
    for (const [key, value] of Object.entries(changes)) {
      const [top = '', name] = key.split(/\.(.*)/)
      const got = read.effective[top]
      expect(name === undefined ? got : (got as Record<string, unknown>)[name]).toEqual(value)
    }
  }
  // Not set takes the line out again, so lean-gate.json or nothing answers.
  const set = change({}, { default_mode: 'Quality' })
  expect(change(set.files, { default_mode: undefined }, { default_mode: 'Lean' }).read.effective.default_mode).toBe('Lean')
})

test('5.0 Settings: a project change and a default How careful change are written as lean-gate mode writes them', () => {
  const start = change({}, { default_mode: 'Balanced' })
  const own = change(start.files, editProject(start.read, shop, { role: 'review', route: 'opus:xhigh' }) as Record<string, unknown>)
  expect(choiceFor(own.read, shop).mode?.routing.review).toBe('opus:xhigh')
  expect(own.files['careful.md']).toContain('folder_modes')
  const edited = change(start.files, editMode(start.read, 'Balanced', { cap: { role: 'code', n: 2 } }) as Record<string, unknown>)
  expect(choiceFor(edited.read, shop).mode?.caps.code).toBe(2)
  const picked = change(start.files, useMode(start.read, shop, 'Lean') as Record<string, unknown>)
  expect(choiceFor(picked.read, shop).mode?.name).toBe('Lean')
})

test('5.0 Settings: what is written by hand in a file, in the forms Obsidian writes, is what Settings shows', () => {
  const read = values({}, {
    'guardrails.md': lean('mode: block\nrules.tests-before-done: warn\nquiet: true'),
    'general.md': lean('helpers.startup_notes: false\ncontext_limit: 120000\nworkflow: "Plan first."'),
    'browser.md': lean('sites:\n  - example.com\n  - localhost:8080'),
    'careful.md': lean('default_mode: Quality'),
  })
  expect(read.problems).toEqual([])
  expect(read.effective.mode).toBe('block')
  expect(read.effective.quiet).toBe(true)
  expect(read.effective.rules).toEqual({ 'tests-before-done': 'warn' })
  expect(read.effective.helpers).toEqual({ startup_notes: false })
  expect(read.effective.context_limit).toBe(120000)
  expect(read.effective.workflow).toBe('Plan first.')
  expect(read.effective.sites).toEqual(['example.com', 'localhost:8080'])
  expect(read.effective.default_mode).toBe('Quality')
  // A mistake is named with its file and line.
  const bad = values({}, { 'general.md': lean('auto_memory: yes please') })
  expect(bad.problems.map(p => [p.file, p.line, p.key])).toEqual([['general.md', 2, 'auto_memory']])
})
