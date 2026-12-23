import { expect, test } from 'claude-code/testing'

import {
  DECISIONS_HEADING,
  STATE_HEADING,
  claudeItems,
  draftItems,
  inboxLine,
  isDraftName,
  memoryKey,
  memoryLayers,
  memoryType,
  mergeNotes,
  pickLayer,
  upsertSection,
  type InboxItem,
  type MemoryLayer,
} from './memory'

test('upsertSection appends a missing section at the end', () => {
  expect(upsertSection('# Plan\n\nIntro\n', '## Decisions', ['- First'], 'append')).toBe(
    '# Plan\n\nIntro\n\n## Decisions\n\n- First\n',
  )
})

test('upsertSection appends lines after the body and keeps the next section', () => {
  const text = '# Plan\n\n## Decisions\n\n- Old line\n\n## Next\n\nKeep this\n'

  expect(upsertSection(text, '## Decisions', ['- New line'], 'append')).toBe(
    '# Plan\n\n## Decisions\n\n- Old line\n- New line\n\n## Next\n\nKeep this\n',
  )
})

test('upsertSection replaces the body and keeps the next section', () => {
  const text = '# Plan\n\n## Decisions\n\n- Old line\n\n## Next\n\nKeep this\n'

  expect(upsertSection(text, '## Decisions', ['- New line'], 'replace')).toBe(
    '# Plan\n\n## Decisions\n\n- New line\n\n## Next\n\nKeep this\n',
  )
})

test('upsertSection includes subsections in their parent section', () => {
  const text = '## Decisions\n\nParent body\n\n### Details\n\nNested body\n\n## Next\n\nKeep this\n'

  expect(upsertSection(text, '## Decisions', ['New line'], 'append')).toBe(
    '## Decisions\n\nParent body\n\n### Details\n\nNested body\nNew line\n\n## Next\n\nKeep this\n',
  )
})

test('upsertSection keeps a CRLF file CRLF, also when the section is new', () => {
  const text = '## Decisions\r\n\r\nOld line\r\n\r\n## Next\r\n\r\nKeep this\r\n'

  expect(upsertSection(text, '## Decisions', ['New line'], 'replace')).toBe(
    '## Decisions\r\n\r\nNew line\r\n\r\n## Next\r\n\r\nKeep this\r\n',
  )
  expect(upsertSection('# Plan\r\n\r\nText\r\n', '## New', ['- One'], 'append')).toBe('# Plan\r\n\r\nText\r\n\r\n## New\r\n\r\n- One\r\n')
})

test('upsertSection ends the result with one newline', () => {
  const result = upsertSection('## Decisions\n\nOld line\n\n\n', '## Decisions', ['New line'], 'replace')

  expect(result).toBe('## Decisions\n\nNew line\n')
})

test('mergeNotes moves decisions and replaces state with the newest state note', () => {
  const result = mergeNotes({
    key: 'demo',
    path: '/repo',
    notes: [
      '- 2026-12-01 [decision] Keep the core pure',
      '- 2026-12-01 [state] Earlier state',
      '- 2026-12-02 [state] Newest state',
    ].join('\n'),
    plans: ['docs/PLAN.md'],
    states: ['STATE.md'],
    planText: '# Plan\n',
    stateText: `# State\n\n${STATE_HEADING}\n\n- 2026-11-01: Previous state\n\n## Other\n\nKeep this\n`,
    links: [],
  }, '2026-12-02')

  expect(result.plan).toEqual({
    file: 'docs/PLAN.md',
    text: `# Plan\n\n${DECISIONS_HEADING}\n\n- 2026-12-01: Keep the core pure\n`,
  })
  expect(result.state).toEqual({
    file: 'STATE.md',
    text: `# State\n\n${STATE_HEADING}\n\n- 2026-12-02: Newest state\n\n## Other\n\nKeep this\n`,
  })
  expect(result.archive).toEqual([
    '- 2026-12-01 [decision] Keep the core pure (merged 2026-12-02)',
    '- 2026-12-01 [state] Earlier state (merged 2026-12-02)',
    '- 2026-12-02 [state] Newest state (merged 2026-12-02)',
  ])
})

test('mergeNotes appends a second merge without adding another heading', () => {
  const first = mergeNotes({
    key: 'demo',
    path: '/repo',
    notes: '- 2026-12-01 [decision] First choice',
    plans: ['PLAN.md'],
    states: [],
    planText: '# Plan\n',
    links: [],
  }, '2026-12-02')

  const second = mergeNotes({
    key: 'demo',
    path: '/repo',
    notes: '- 2026-12-02 [decision] Second choice',
    plans: ['PLAN.md'],
    states: [],
    planText: first.plan?.text ?? '# Plan\n',
    links: [],
  }, '2026-12-03')

  expect(second.plan).toEqual({
    file: 'PLAN.md',
    text: `# Plan\n\n${DECISIONS_HEADING}\n\n- 2026-12-01: First choice\n- 2026-12-02: Second choice\n`,
  })
  expect(second.plan?.text.split(DECISIONS_HEADING)).toHaveLength(2)
})

test('mergeNotes keeps note and link tags in the inbox', () => {
  const result = mergeNotes({
    key: 'demo',
    path: '/repo',
    notes: [
      '- 2026-12-01 [decision] Move this decision',
      '- 2026-12-02 [note] Keep this context',
      '- 2026-12-02 [link] docs/RULES.md',
    ].join('\n'),
    plans: ['PLAN.md'],
    states: [],
    planText: '# Plan\n',
    links: ['docs/RULES.md'],
  }, '2026-12-02')

  expect(result.notes).toBe(
    '- 2026-12-02 [note] Keep this context\n- 2026-12-02 [link] docs/RULES.md',
  )
})

test('mergeNotes keeps decisions when two plan candidates remain', () => {
  const notes = '- 2026-12-01 [decision] Keep this decision'
  const result = mergeNotes({
    key: 'demo',
    path: '/repo',
    notes,
    plans: ['a/PLAN.md', 'b/PLAN.md'],
    states: [],
    planText: '# Plan\n',
    links: [],
  }, '2026-12-02')

  expect(result.notes).toBe(notes)
  expect(result.toPlan).toEqual([])
  expect(result.plan).toBeUndefined()
  expect(result.archive).toEqual([])
})

test('mergeNotes keeps everything when the project has no path', () => {
  const notes = [
    '- 2026-12-01 [decision] Keep this decision',
    '- 2026-12-01 [state] Keep this state',
    '- 2026-12-02 [note] Keep this note',
    '- 2026-12-02 [link] Keep this link',
  ].join('\n')
  const result = mergeNotes({
    key: 'demo',
    notes,
    plans: ['PLAN.md'],
    states: ['STATE.md'],
    planText: '# Plan\n',
    stateText: '# State\n',
    links: ['docs/RULES.md'],
  }, '2026-12-02')

  expect(result.notes).toBe(notes)
  expect(result.toPlan).toEqual([])
  expect(result.toState).toBeUndefined()
  expect(result.plan).toBeUndefined()
  expect(result.state).toBeUndefined()
  expect(result.archive).toEqual([])
})

test('draftItems sorts matching project drafts into open and merged', () => {
  const result = draftItems([
    {
      name: '2026-11-03-open0001.md',
      mtime: 30,
      text: '# Draft\n\nProject: MyApp\n\nFirst useful line\nSecond line\n',
    },
    { name: '2026-11-01-old00001.md', mtime: 10, text: '# Draft\nProject: myapp\n\nOld draft\n' },
    { name: '2026-11-02-equal001.md', mtime: 20, text: '# Draft\nProject: MYAPP\n\nMerged draft\n' },
    { name: '2026-11-04-other001.md', mtime: 40, text: '# Draft\nProject: elsewhere\n\nOther project\n' },
    { name: '2026-11-04-unmarked.md', mtime: 40, text: '# Draft\n\nNo project line\n' },
    // the owner's own notes in an Obsidian drafts folder are never listed or archived, Project line or not
    { name: 'Client call.md', mtime: 5, text: '# Client call notes\n\nProject: myapp\nBudget agreed\n' },
    { name: 'Sessions index.md', mtime: 50, text: 'Project: myapp\n' },
  ], 'myapp', 20)

  expect(result.merged).toEqual(['2026-11-01-old00001.md', '2026-11-02-equal001.md'])
  expect(result.open).toEqual([
    { source: 'draft', ref: '2026-11-03-open0001.md', mtime: 30, type: 'draft', text: 'First useful line' },
  ])
})

test('isDraftName takes only the dated names session-end writes', () => {
  expect(isDraftName('2026-12-02-ab12cd34.md')).toBe(true)
  expect(isDraftName('Client call.md')).toBe(false)
  expect(isDraftName('2026-12-02.md')).toBe(false)
  expect(isDraftName('notes-2026-12-02-x.md')).toBe(false)
})

test('memoryType reads top level and metadata types', () => {
  expect(memoryType('---\ntype: Project\n---\nBody\n')).toBe('project')
  expect(memoryType('---\nmetadata:\n  type: PROJECT\n---\nBody\n')).toBe('project')
  expect(memoryType('type: project\nBody without frontmatter\n')).toBe('')
})

test('claudeItems returns only new project notes with useful text', () => {
  const result = claudeItems([
    {
      name: 'described.md',
      mtime: 30,
      text: '---\ntype: project\ndescription: Described project note\n---\nBody line\n',
    },
    {
      name: 'body.md',
      mtime: 40,
      text: '---\nmetadata:\n  type: project\n---\n\nFirst body line\nSecond line\n',
    },
    { name: 'old.md', mtime: 20, text: '---\ntype: project\n---\nOld project\n' },
    { name: 'MEMORY.md', mtime: 30, text: '---\ntype: project\n---\nIndex\n' },
    { name: 'feedback.md', mtime: 30, text: '---\ntype: feedback\n---\nFeedback\n' },
    { name: 'user.md', mtime: 30, text: '---\ntype: user\n---\nUser fact\n' },
    { name: 'reference.md', mtime: 30, text: '---\ntype: reference\n---\nReference\n' },
  ], 20)

  expect(result).toEqual([
    { source: 'claude', ref: 'described.md', mtime: 30, type: 'project', text: 'Described project note' },
    { source: 'claude', ref: 'body.md', mtime: 40, type: 'project', text: 'First body line' },
  ])
})

test('inboxLine is empty when nothing waits', () => {
  expect(inboxLine(0, [], undefined)).toBe('')
})

test('inboxLine names every nonzero count and the state file', () => {
  const items: InboxItem[] = [
    { source: 'draft', ref: 'one.md', mtime: 1, type: 'draft', text: 'One' },
    { source: 'draft', ref: 'two.md', mtime: 2, type: 'draft', text: 'Two' },
    { source: 'claude', ref: 'project.md', mtime: 3, type: 'project', text: 'Project' },
  ]

  expect(inboxLine(1, items, 'STATE.md')).toBe(
    'lean-gate memory inbox: 1 lean-gate note(s) with no single plan or state file, 2 session draft(s) newer than the state file, 1 Claude project note(s) newer than the state file. Fold what still matters into STATE.md, then lean-gate memory done <ref> (lean-gate memory inbox lists them).',
  )
})

test('inboxLine omits zero counts and names a generic state file', () => {
  const items: InboxItem[] = [
    { source: 'claude', ref: 'project.md', mtime: 3, type: 'project', text: 'Project' },
  ]

  expect(inboxLine(0, items, undefined)).toBe(
    'lean-gate memory inbox: 1 Claude project note(s) newer than the state file. Fold what still matters into the state file, then lean-gate memory done <ref> (lean-gate memory inbox lists them).',
  )
})

test('memoryKey normalizes names for storage folders', () => {
  expect(memoryKey(' My Group! ')).toBe('my-group')
  expect(memoryKey('Group/One')).toBe('group-one')
})

test('memoryLayers collects unique groups and packs in order', () => {
  const result = memoryLayers([
    { name: 'global', kind: 'global', shareable: false, rules: [], packs: [] },
    { name: 'hard', kind: 'hard', shareable: false, rules: [], packs: [] },
    { name: 'repo', kind: 'repo', shareable: false, rules: [], packs: [] },
    { name: 'group:acme/RULES.md', kind: 'group', shareable: false, rules: [], packs: [] },
    { name: 'group:acme/service/docs/RULES.md', kind: 'group', shareable: false, rules: [], packs: [] },
    { name: 'group:acme/RULES.md', kind: 'group', shareable: false, rules: [], packs: [] },
    { name: 'pack:Type Safety', kind: 'pack', shareable: false, rules: [], packs: [] },
    { name: 'pack:Type Safety', kind: 'pack', shareable: false, rules: [], packs: [] },
  ])

  expect(result).toEqual([
    { key: 'group-acme', kind: 'group', name: 'acme', folder: 'acme' },
    { key: 'group-service', kind: 'group', name: 'service', folder: 'acme/service' },
    { key: 'pack-type-safety', kind: 'pack', name: 'Type Safety' },
  ])
})

test('pickLayer selects the innermost group and matches names without case', () => {
  const layers: MemoryLayer[] = [
    { key: 'group-outer', kind: 'group', name: 'Outer', folder: 'outer' },
    { key: 'group-inner', kind: 'group', name: 'Inner Team', folder: 'outer/inner' },
    { key: 'pack-api', kind: 'pack', name: 'API' },
  ]

  expect(pickLayer(layers, 'group')).toBe(layers[1])
  expect(pickLayer(layers, 'group:inner team')).toBe(layers[1])
  expect(pickLayer(layers, 'pack:api')).toBe(layers[2])
})

test('pickLayer explains an unknown layer name', () => {
  expect(pickLayer([], 'group:missing')).toBe(
    'no group missing for this folder (lean-gate memory layers)',
  )
})

test('pickLayer explains a folder with no group', () => {
  expect(pickLayer([], 'group')).toBe(
    'this folder is under no group folder (a parent with RULES.md or docs/RULES.md)',
  )
})

test('pickLayer explains a bad layer spec', () => {
  expect(pickLayer([], 'repo:local')).toBe('the layer is group, group:<name> or pack:<name>')
})
