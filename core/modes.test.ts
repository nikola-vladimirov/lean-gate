import { expect, test } from 'claude-code/testing'

import {
  BASE_ROUTING,
  OUTSIDE,
  PRESETS,
  ROLES,
  buildMode,
  findRemote,
  folderModes,
  joinPath,
  modeLayer,
  modeNames,
  modeText,
  normRemote,
  remoteFromConfig,
  resolveMode,
} from './modes'

test('PRESETS contains Lean Balanced Quality and Local', () => {
  for (const name of ['Lean', 'Balanced', 'Quality', 'Local']) {
    expect(PRESETS[name]?.name).toBe(name)
  }
})

test('Quality disables outside delegation for every route', () => {
  expect(PRESETS.Quality.scope).toBe('off')
  for (const role of ROLES) {
    expect(PRESETS.Quality.routing[role]).not.toBe(OUTSIDE)
  }
})

test('Balanced routes only reading outside', () => {
  expect(PRESETS.Balanced.routing.read).toBe(OUTSIDE)
  for (const role of ROLES) {
    if (role !== 'read') expect(PRESETS.Balanced.routing[role]).not.toBe(OUTSIDE)
  }
})

test('Every preset has a lead and keeps complex work and planning inside', () => {
  for (const mode of Object.values(PRESETS)) {
    expect(mode.lead).not.toBe('')
    expect(mode.routing.complex).not.toBe(OUTSIDE)
    expect(mode.routing.plan).not.toBe(OUTSIDE)
  }
})

test('buildMode rejects an unknown mode without an own entry', () => {
  expect(buildMode('Missing', { Other: {} })).toBeUndefined()
})

test('buildMode rejects invalid mode names', () => {
  for (const name of ['1x', 'a b']) {
    expect(buildMode(name, { [name]: {} })).toBeUndefined()
  }
})

test('buildMode preserves an unedited preset routing scope and lead', () => {
  const built = buildMode('Balanced', { Balanced: {} })!
  expect({
    routing: built.mode.routing,
    scope: built.mode.scope,
    lead: built.mode.lead,
  }).toEqual({
    routing: PRESETS.Balanced.routing,
    scope: PRESETS.Balanced.scope,
    lead: PRESETS.Balanced.lead,
  })
})

test('buildMode overrides one preset route and keeps the others', () => {
  const built = buildMode('Quality', {
    Quality: { routing: { read: 'opus:low' } },
  })!
  expect(built.mode.routing).toEqual({
    ...PRESETS.Quality.routing,
    read: 'opus:low',
  })
})

test('buildMode starts an own mode from the base routing', () => {
  const built = buildMode('Custom', { Custom: {} })!
  expect(built.mode.routing).toEqual(BASE_ROUTING)
  expect(built.mode.scope).toBe('off')
  expect(built.mode.lead).toBe('')
})

test('buildMode drops invalid fields and names each problem', () => {
  const built = buildMode('Invalid', {
    Invalid: {
      scope: 'sometimes',
      lead: 'a b',
      routing: { read: 'a b' },
      caps: { read: -1, code: 1.5 },
    },
  })!

  expect(built.mode.scope).toBe('off')
  expect(built.mode.lead).toBe('')
  expect(built.mode.routing.read).toBe(BASE_ROUTING.read)
  expect(built.mode.caps.read).toBe(0)
  expect(built.mode.caps.code).toBe(0)
  expect(built.problems).toEqual([
    'Invalid: scope is on, read, local or off',
    'Invalid: lead is a model:effort',
    'Invalid: routing.read is a model:effort or outside',
    'Invalid: caps.read is a whole number',
    'Invalid: caps.code is a whole number',
  ])
})

test('buildMode makes hints one line and limits them to 200 characters', () => {
  const built = buildMode('Hints', {
    Hints: { hints: { read: `first\r\nsecond ${'x'.repeat(220)}` } },
  })!
  expect(built.mode.hints.read).toBe(`first second ${'x'.repeat(187)}`)
  expect(built.mode.hints.read?.length).toBe(200)
})

test('buildMode keeps only valid rule levels', () => {
  const built = buildMode('Rules', {
    Rules: {
      rules: {
        keep: 'warn',
        disable: 'off',
        invalid: 'loud',
        numeric: 2,
      },
    },
  })!
  expect(built.mode.rules).toEqual({ keep: 'warn', disable: 'off' })
})

test('buildMode falls back and names complex and plan routes sent outside', () => {
  const built = buildMode('Outside', {
    Outside: {
      scope: 'on',
      routing: { complex: OUTSIDE, plan: OUTSIDE },
    },
  })!

  expect(built.mode.routing.complex).toBe(BASE_ROUTING.complex)
  expect(built.mode.routing.plan).toBe(BASE_ROUTING.plan)
  expect(built.problems).toEqual([
    'Outside: complex never goes outside, so it uses opus:high',
    'Outside: plan never goes outside, so it uses opus:high',
  ])
})

test('buildMode falls back for outside reading when scope is off', () => {
  const built = buildMode('Offline', {
    Offline: { scope: 'off', routing: { read: OUTSIDE } },
  })!
  expect(built.mode.routing.read).toBe(BASE_ROUTING.read)
  expect(built.problems).toEqual([
    'Offline: read outside delegation is off, so it uses sonnet:medium',
  ])
})

test('buildMode allows outside reading but not outside code with read scope', () => {
  const built = buildMode('ReadOnly', {
    ReadOnly: {
      scope: 'read',
      routing: { read: OUTSIDE, code: OUTSIDE },
    },
  })!
  expect(built.mode.routing.read).toBe(OUTSIDE)
  expect(built.mode.routing.code).toBe(BASE_ROUTING.code)
  expect(built.problems).toEqual([
    'ReadOnly: code outside delegation is for reading only, so it uses sonnet:high',
  ])
})

test('buildMode keeps outside code with local or on scope', () => {
  for (const scope of ['local', 'on'] as const) {
    const built = buildMode('Owned', {
      Owned: { scope, routing: { code: OUTSIDE } },
    })!
    expect(built.mode.routing.code).toBe(OUTSIDE)
    expect(built.problems).toEqual([])
  }
})

test('buildMode edits do not change PRESETS across repeated builds', () => {
  const before = JSON.stringify(PRESETS)
  const edits = {
    Lean: {
      routing: { code: 'sonnet:low' },
      caps: { read: 4 },
      hints: { code: 'Changed hint' },
    },
  }
  const first = buildMode('Lean', edits)!
  const second = buildMode('Lean', edits)!

  expect(second).toEqual(first)
  expect(first.mode.routing.code).toBe('sonnet:low')
  expect(JSON.stringify(PRESETS)).toBe(before)
})

test('modeNames lists presets before unique valid own names', () => {
  expect(modeNames({
    Custom: {},
    Lean: {},
    Extra: {},
    '1x': {},
    'a b': {},
  })).toEqual(['Lean', 'Balanced', 'Quality', 'Local', 'Custom', 'Extra'])
})

test('normRemote normalizes common git remote spellings', () => {
  const urls = [
    'git@github.com:Owner/Repo.git',
    'https://github.com/owner/repo',
    'https://user:tok@github.com/owner/repo.git/',
    'ssh://git@github.com:22/owner/repo.git',
  ]
  for (const url of urls) {
    expect(normRemote(url)).toBe('github.com/owner/repo')
  }
  expect(normRemote('https://github.com/owner/other')).not.toBe('github.com/owner/repo')
})

test('remoteFromConfig prefers origin over an earlier remote', () => {
  const text = [
    '[remote "upstream"]',
    'url = https://github.com/other/first.git',
    '[remote "origin"]',
    'url = git@github.com:Owner/Repo.git',
  ].join('\n')
  expect(remoteFromConfig(text)).toBe('git@github.com:Owner/Repo.git')
})

test('remoteFromConfig uses the first remote without origin', () => {
  const text = [
    '[remote "first"]',
    'url = https://github.com/owner/first.git',
    '[remote "second"]',
    'url = https://github.com/owner/second.git',
  ].join('\n')
  expect(remoteFromConfig(text)).toBe('https://github.com/owner/first.git')
})

test('remoteFromConfig ignores urls outside remote sections', () => {
  const text = [
    'url = https://github.com/owner/ignored.git',
    '[remote "only"]',
    'url = https://github.com/owner/kept.git',
    '[core]',
    'url = https://github.com/owner/also-ignored.git',
  ].join('\n')
  expect(remoteFromConfig(text)).toBe('https://github.com/owner/kept.git')
})

test('remoteFromConfig handles CRLF text', () => {
  const text = '[remote "origin"]\r\n\turl = https://github.com/owner/repo.git\r\n'
  expect(remoteFromConfig(text)).toBe('https://github.com/owner/repo.git')
})

test('remoteFromConfig returns undefined without a remote', () => {
  expect(remoteFromConfig('[core]\nrepositoryformatversion = 0')).toBeUndefined()
})

test('joinPath returns absolute paths unchanged', () => {
  expect(joinPath('/ignored', 'C:/x/y')).toBe('C:/x/y')
  expect(joinPath('/ignored', '/x/y')).toBe('/x/y')
})

test('joinPath resolves parent segments', () => {
  expect(joinPath('C:/r/.git/worktrees/w', '../..')).toBe('C:/r/.git')
})

test('joinPath drops current directory segments', () => {
  expect(joinPath('C:/r', './a/./b')).toBe('C:/r/a/b')
})

test('findRemote finds a plain repository from a nested folder', async () => {
  const files = new Map([
    ['/w/p/.git/config', '[remote "origin"]\nurl = https://github.com/owner/repo.git'],
  ])
  const read = async (path: string) => files.get(path)
  expect(await findRemote(read, '/w/p/sub/dir')).toBe('https://github.com/owner/repo.git')
})

test('findRemote follows a worktree gitdir and commondir', async () => {
  const files = new Map([
    ['/w/wt/.git', 'gitdir: /w/main/.git/worktrees/wt\n'],
    ['/w/main/.git/worktrees/wt/commondir', '../..\n'],
    ['/w/main/.git/config', '[remote "origin"]\nurl = git@github.com:Owner/Repo.git'],
  ])
  const read = async (path: string) => files.get(path)
  expect(await findRemote(read, '/w/wt')).toBe('git@github.com:Owner/Repo.git')
})

test('findRemote returns undefined when no repository exists', async () => {
  const files = new Map<string, string>()
  const read = async (path: string) => files.get(path)
  expect(await findRemote(read, '/w/none/sub')).toBeUndefined()
})

test('folderModes drops unusable rows and normalizes paths', () => {
  expect(folderModes([
    { mode: 'Lean' },
    { remote: 'github.com/owner/repo', mode: 'a b' },
    { remote: '', path: '', mode: 'Local' },
    { path: 'C:\\work\\project\\', mode: 'Lean' },
    { path: '/w/other///', mode: 'Quality' },
  ])).toEqual([
    { remote: undefined, path: 'C:/work/project', mode: 'Lean' },
    { remote: undefined, path: '/w/other', mode: 'Quality' },
  ])
})

test('resolveMode prefers a remote row over a path row', () => {
  const choice = resolveMode({
    folder_modes: [
      { path: '/w', mode: 'Quality' },
      { remote: 'git@github.com:Owner/Repo.git', mode: 'Lean' },
    ],
  }, { remote: 'https://github.com/owner/repo', dir: '/w/project' })

  expect(choice.source).toBe('remote')
  expect(choice.mode?.name).toBe('Lean')
})

test('resolveMode chooses the longest matching path', () => {
  const choice = resolveMode({
    folder_modes: [
      { path: '/w', mode: 'Quality' },
      { path: '/w/project', mode: 'Lean' },
    ],
  }, { dir: '/w/project/src' })

  expect(choice.source).toBe('path')
  expect(choice.mode?.name).toBe('Lean')
})

test('resolveMode matches paths without regard to case', () => {
  const choice = resolveMode({
    folder_modes: [{ path: '/Work/Project', mode: 'Balanced' }],
  }, { dir: '/work/project/src' })

  expect(choice.source).toBe('path')
  expect(choice.mode?.name).toBe('Balanced')
})

test('resolveMode requires a whole matching path segment', () => {
  const choice = resolveMode({
    folder_modes: [{ path: '/w/pro', mode: 'Lean' }],
  }, { dir: '/w/project' })

  expect(choice.source).toBe('none')
  expect(choice.mode).toBeUndefined()
})

test('resolveMode applies the default when nothing matches', () => {
  const choice = resolveMode({
    folder_modes: [{ path: '/elsewhere', mode: 'Lean' }],
    default_mode: 'Balanced',
  }, { dir: '/w/project' })

  expect(choice.source).toBe('default')
  expect(choice.mode?.name).toBe('Balanced')
})

test('resolveMode reports a missing mode and tries the next source', () => {
  const choice = resolveMode({
    folder_modes: [
      { remote: 'github.com/owner/repo', mode: 'Missing' },
      { path: '/w', mode: 'Quality' },
    ],
  }, { remote: 'https://github.com/owner/repo', dir: '/w/project' })

  expect(choice.source).toBe('path')
  expect(choice.mode?.name).toBe('Quality')
  expect(choice.problems).toEqual(['mode Missing (remote) does not exist'])
})

test('resolveMode returns no mode when nothing is configured', () => {
  const choice = resolveMode({}, { dir: '/w/project' })
  expect(choice.source).toBe('none')
  expect(choice.mode).toBeUndefined()
  expect(choice.problems).toEqual([])
})

test('modeLayer carries routing agent caps rules and lead', () => {
  const mode = buildMode('Layer', {
    Layer: {
      scope: 'on',
      lead: 'opus:max',
      routing: { read: OUTSIDE },
      caps: { read: 3 },
      rules: { 'no-any': 'warn' },
    },
  })!.mode

  expect(modeLayer(mode)).toEqual({
    routing: { ...BASE_ROUTING, read: OUTSIDE },
    agent_caps: { read: 3, code: 0, complex: 0, review: 0, plan: 0 },
    rules: { 'no-any': 'warn' },
    lead: 'opus:max',
  })
})

test('modeText is empty without a mode', () => {
  expect(modeText({ source: 'none', problems: [] })).toEqual([])
})

test('modeText names the mode and source and omits an unset lead', () => {
  const mode = buildMode('Text', {
    Text: { hints: { read: 'Read carefully', review: 'Review twice' } },
  })!.mode

  expect(modeText({ mode, source: 'path', problems: [] })).toEqual([
    'How careful: Text (chosen by folder); work may go to helpers outside Claude: off.',
    'read: Read carefully',
    'review: Review twice',
  ])
})

test('modeText includes a set lead and one line per hint', () => {
  const mode = buildMode('LeadText', {
    LeadText: { lead: 'opus:high', hints: { code: 'Check the work' } },
  })!.mode
  const lines = modeText({ mode, source: 'remote', problems: [] })

  expect(lines.length).toBe(3)
  expect(lines[0]).toBe('How careful: LeadText (chosen by git remote); work may go to helpers outside Claude: off.')
  expect(lines[1]).toContain('This session is the lead (opus:high)')
  expect(lines[2]).toBe('code: Check the work')
})
