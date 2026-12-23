import { expect, test } from 'claude-code/testing'

import {
  GATE_HINTS,
  isPlanName,
  isStateName,
  MD_END,
  MD_START,
  migrateMemory,
  parseNotes,
  pickFile,
  planMigration,
  pointerText,
  ruleLine,
  standingSection,
} from './migrate'
import { RULES } from './rules'
import { DEFAULT_TAB, TABS, TOP_ROW, sectionHome, visibleItems } from './tabs'

test('standingSection finds standing rules and respects heading boundaries', () => {
  const text = [
    '# Project',
    '## Standing rules (every project)',
    '- First rule',
    '* Second rule',
    '  Indented detail',
    'Prose note',
    '',
    '## Next',
    '- Outside rule',
  ].join('\n')
  const section = standingSection(text)!

  expect(section.heading).toBe('## Standing rules (every project)')
  expect(section.bullets).toEqual(['First rule', 'Second rule'])
  expect(section.other).toBe(2)
  expect(section.end).toBe(text.indexOf('## Next'))

  const topLevel = '## Standing rules (every project)\n- Inside\n# Next\n- Outside'
  const topSection = standingSection(topLevel)!
  expect(topSection.bullets).toEqual(['Inside'])
  expect(topSection.end).toBe(topLevel.indexOf('# Next'))

  expect(standingSection('# Project\n- General guidance')).toBeUndefined()
  expect(standingSection(`## Standing rules (every project)\n${MD_START}\n@RULES.md`)).toBeUndefined()
})

test('ruleLine adds only the matching known gate tags', () => {
  expect(ruleLine('Avoid an em dash in prose')).toBe('- Avoid an em dash in prose [gate: no-em-dashes]')
  expect(ruleLine('Do not use Haiku for coding')).toBe('- Do not use Haiku for coding [gate: no-haiku-coding]')

  const review = 'Review only the code changed since the last release'
  expect(ruleLine(review)).toBe(`- ${review} [gate: review-edited-files-only]`)
  expect(ruleLine(review)).not.toContain('release-needs-review')
  expect(ruleLine('Keep the README useful')).toBe('- Keep the README useful')

  for (const [, id] of GATE_HINTS) expect(RULES as readonly string[]).toContain(id)
})

test('pointerText replaces only the section body with an import pointer', () => {
  const text = [
    '# Project',
    '',
    'Intro stays.',
    '',
    '## Standing rules (every project)',
    '- First rule',
    '- Second rule',
    '',
    '## Next',
    'Ending stays.',
  ].join('\n')
  const section = standingSection(text)!
  const result = pointerText(text, section, 'layers/RULES.md')

  expect(result.slice(0, section.start)).toBe(text.slice(0, section.start))
  expect(result.endsWith(text.slice(section.end))).toBe(true)
  expect(result).toContain(section.heading)

  const start = result.indexOf(MD_START)
  const end = result.indexOf(MD_END)
  expect(start).toBeGreaterThan(result.indexOf(section.heading))
  expect(end).toBeGreaterThan(start)
  expect(end).toBeLessThan(result.indexOf('## Next'))
  expect(result.slice(start, end)).toContain('\n@layers/RULES.md\n')
  expect(standingSection(result)).toBeUndefined()
})

test('parseNotes reads dated notes and skips other lines', () => {
  const raw = '- 2026-11-08 [decision] text'
  const notes = parseNotes(['# Notes', raw, 'not a note', '- 2026-11-08 decision text'].join('\n'))

  expect(notes).toEqual([
    {
      date: '2026-11-08',
      tag: 'decision',
      text: 'text',
      raw,
    },
  ])
})

test('pickFile chooses a target or explains why it cannot', () => {
  expect(pickFile([], [])).toEqual({ why: 'no file found' })
  expect(pickFile(['PLAN.md'], [])).toEqual({ file: 'PLAN.md' })
  expect(pickFile(['a.md', 'b.md'], ['b.md'])).toEqual({ file: 'b.md' })
  expect(pickFile(['a.md', 'b.md'], ['missing.md'])).toEqual({
    why: 'several candidates (a.md, b.md)',
  })
})

test('migrateMemory moves decisions and newest state and keeps the inbox safe', () => {
  const date = '2026-12-02'
  const notes = [
    '# Inbox',
    '- 2026-11-01 [decision] Use a plan',
    '- 2026-12-01 [state] Newest state',
    '- 2026-11-03 [note] Keep this note',
    '- 2026-11-02 [state] Older state',
    '- 2026-11-05 [decision] Keep decisions together',
    '- 2026-11-04 [link] See other project',
  ].join('\n')
  const base = {
    key: 'alpha',
    notes,
    plans: ['docs/PLAN.md'],
    states: ['HANDOFF.md'],
    planText: '# Plan\n',
    stateText: '# State\n',
    links: ['beta'],
  }
  const moved = migrateMemory({ ...base, path: '/work/alpha' }, date)

  expect(moved.plan).toEqual({
    file: 'docs/PLAN.md',
    text: [
      '# Plan',
      '',
      `## Decisions from lean-gate memory (migrated ${date})`,
      '',
      '- 2026-11-01: Use a plan',
      '- 2026-11-05: Keep decisions together',
      '',
    ].join('\n'),
  })
  expect(moved.toState?.date).toBe('2026-12-01')
  expect(moved.state).toEqual({
    file: 'HANDOFF.md',
    text: [
      '# State',
      '',
      `## Last lean-gate memory state (migrated ${date})`,
      '',
      '- 2026-12-01: Newest state',
      '',
    ].join('\n'),
  })
  expect(moved.archive).toEqual([
    `- 2026-11-01 [decision] Use a plan (migrated ${date})`,
    `- 2026-11-05 [decision] Keep decisions together (migrated ${date})`,
    `- 2026-12-01 [state] Newest state (migrated ${date})`,
    `- 2026-11-02 [state] Older state (migrated ${date})`,
  ])
  expect(moved.kept.map(note => note.tag)).toEqual(['note', 'link'])
  expect(moved.notes).toBe([
    '# Inbox',
    '- 2026-11-03 [note] Keep this note',
    '- 2026-11-04 [link] See other project',
  ].join('\n'))

  const noPath = migrateMemory(base, date)
  expect(noPath.toPlan).toEqual([])
  expect(noPath.toState).toBeUndefined()
  expect(noPath.archived).toEqual([])
  expect(noPath.archive).toEqual([])
  expect(noPath.kept.map(note => note.raw)).toEqual(parseNotes(notes).map(note => note.raw))
  expect(noPath.notes).toBe(notes)
  expect(noPath.plan).toBeUndefined()
  expect(noPath.state).toBeUndefined()

  const decision = '- 2026-11-01 [decision] Use a plan'
  const unreadable = migrateMemory({
    key: 'alpha',
    path: '/work/alpha',
    notes: decision,
    plans: ['docs/PLAN.md'],
    states: [],
    links: [],
  }, date)
  expect(unreadable.toPlan).toEqual([])
  expect(unreadable.notes).toBe(decision)
  expect(unreadable.archived).toEqual([])
  expect(unreadable.report.join('\n')).toContain('docs/PLAN.md could not be read')

  const ambiguous = migrateMemory({
    key: 'alpha',
    path: '/work/alpha',
    notes: decision,
    plans: ['a.md', 'b.md'],
    states: [],
    planText: '# Plan\n',
    links: [],
  }, date)
  expect(ambiguous.toPlan).toEqual([])
  expect(ambiguous.plan).toBeUndefined()
  expect(ambiguous.notes).toBe(decision)
  expect(ambiguous.archived).toEqual([])
})

test('planMigration plans layer and memory writes without moving empty projects', () => {
  const input = {
    date: '2026-12-02',
    claudeMd: {
      path: '/work/CLAUDE.md',
      text: '# Project\n\n## Standing rules (every project)\n- Avoid an em dash\n',
    },
    layerPath: '/work/RULES.md',
    importPath: 'RULES.md',
    layerExists: false,
    memory: [{
      key: 'alpha',
      path: '/work/alpha',
      notes: '- 2026-11-08 [decision] Use a plan\n- 2026-11-09 [state] Current state',
      plans: ['PLAN.md'],
      states: ['HANDOFF.md'],
      planText: '# Plan\n',
      stateText: '# State\n',
      links: [],
    }],
    memoryRoot: '/memory',
  }
  const planned = planMigration(input)

  expect(planned.writes.map(write => write.path)).toEqual([
    '/work/RULES.md',
    '/work/CLAUDE.md',
    '/work/alpha/PLAN.md',
    '/work/alpha/HANDOFF.md',
    '/memory/alpha/notes.md',
  ])
  expect(planned.writes[0]?.text).toContain('- Avoid an em dash [gate: no-em-dashes]')
  expect(planned.writes[1]?.text).toContain('@RULES.md')
  expect(planned.appendArchive).toEqual([{
    path: '/memory/alpha/notes-archive.md',
    lines: [
      '- 2026-11-08 [decision] Use a plan (migrated 2026-12-02)',
      '- 2026-11-09 [state] Current state (migrated 2026-12-02)',
    ],
  }])

  const existing = planMigration({ ...input, layerExists: true, memory: [] })
  expect(existing.writes).toEqual([])
  expect(existing.appendArchive).toEqual([])
  expect(existing.report.join('\n')).toContain('Standing rules: /work/RULES.md exists already')

  const empty = planMigration({
    date: input.date,
    layerPath: input.layerPath,
    importPath: input.importPath,
    layerExists: false,
    memory: [{
      key: 'empty',
      path: '/work/empty',
      notes: '# Inbox\n- 2026-11-01 [note] Keep me',
      plans: ['PLAN.md'],
      states: ['HANDOFF.md'],
      planText: '# Plan\n',
      stateText: '# State\n',
      links: [],
    }],
    memoryRoot: '/memory',
  })
  expect(empty.writes).toEqual([])
  expect(empty.appendArchive).toEqual([])
})

test('two memory folders of one project, and one file that is plan and state, keep every note', () => {
  const base = { path: '/work/app', plans: ['PLAN.md'], states: ['STATE.md'], planText: '# Plan\n', stateText: '# State\n', links: [] }
  const input = { date: '2026-12-01', layerPath: '/l.md', importPath: '~/l.md', layerExists: false, memoryRoot: '/memory' }
  const plan = planMigration({ ...input, memory: [
    { ...base, key: 'app', notes: '- 2026-11-01 [decision] First\n- 2026-11-01 [state] One' },
    { ...base, key: 'old-app', notes: '- 2026-11-02 [decision] Second\n- 2026-11-02 [state] Two' },
  ] })
  const last = (path: string) => plan.writes.filter(w => w.path === path).at(-1)?.text ?? ''
  for (const word of ['First', 'Second']) expect(last('/work/app/PLAN.md')).toContain(word)
  for (const word of ['One', 'Two']) expect(last('/work/app/STATE.md')).toContain(word)

  const both = planMigration({ ...input, memory: [{ ...base, plans: ['PLAN-STATE.md'], states: ['PLAN-STATE.md'], planText: '# Both\n', stateText: '# Both\n', key: 'app', notes: '- 2026-11-01 [decision] First\n- 2026-11-01 [state] One' }] })
  const text = both.writes.filter(w => w.path === '/work/app/PLAN-STATE.md').at(-1)?.text ?? ''
  for (const word of ['First', 'One']) expect(text).toContain(word)
})

test('tabs expose the expected order visibility and section homes', () => {
  expect(TABS.map(tab => tab.id)).toEqual(['status', 'work', 'project', 'rules'])
  expect(DEFAULT_TAB).toBe('status')

  const allItems = [...TOP_ROW, ...TABS.flatMap(tab => tab.items)]
  const ids = allItems.map(item => item.id)
  expect(new Set(ids).size).toBe(ids.length)

  for (const tab of TABS) {
    expect(visibleItems(tab.id, false).every(item => !item.advanced)).toBe(true)
    expect(visibleItems(tab.id, true)).toEqual(tab.items)
  }

  for (const id of ['helpers', 'ponytail', 'settings', 'packs', 'wordpress']) {
    expect(allItems.find(item => item.id === id)?.advanced).toBe(true)
  }

  expect(sectionHome('Model routing')).toEqual([{ tab: 'work', item: 'routing' }])
  const oldSections = [
    'Project',
    'Tracker',
    'Rules',
    'Rule builder',
    'Model routing',
    'Workflow and limits',
    'Settings',
    'Built-in helpers',
    'Project memory',
    'Board',
    'Lessons and local rules',
    'Review',
    'Ponytail',
    'WordPress checks',
    'Packs',
    'Rule stats (7 days)',
    'Recent violations',
  ]
  for (const section of oldSections) expect(sectionHome(section).length).toBeGreaterThan(0)
})

test('plan and state names match the word only, never inside another word or an archive', () => {
  for (const n of ['PLAN.md', 'PLAN-3.0.md', 'docs-plan.md', 'Nashenski-PLAN.md']) expect(isPlanName(n)).toBe(true)
  for (const n of ['explanation.md', 'planka.md', 'PLAN-ARCHIVE.md', 'PLAN.txt']) expect(isPlanName(n)).toBe(false)
  for (const n of ['HANDOFF.md', 'TokenForge-HANDOFF.md', 'STATE.md', 'state.md']) expect(isStateName(n)).toBe(true)
  for (const n of ['ESTATE.md', 'HANDOFF-ARCHIVE.md', 'statement.md']) expect(isStateName(n)).toBe(false)
})
