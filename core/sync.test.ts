import { expect, test } from 'claude-code/testing'

import {
  SYNCED_KEYS,
  diffKeys,
  fileChanges,
  gitErrorLine,
  maskUrl,
  mergeSynced,
  parseSettings,
  pickSynced,
  remoteKind,
  safeRulePath,
  settingsText,
} from './sync'

test('pickSynced keeps only the synced keys, sorted', () => {
  const picked = pickSynced({ routing: { a: 1 }, opencode_go: true, modes: {}, max_agents: 3, machine: 'x' })

  expect(Object.keys(picked)).toEqual(['max_agents', 'modes', 'routing'])
  expect(SYNCED_KEYS).toContain('demo_pattern')
  // E15: ponytail moved out of helpers, which was synced, so it and grilling still travel.
  expect(SYNCED_KEYS).toContain('ponytail')
  expect(SYNCED_KEYS).toContain('grill')
  expect(SYNCED_KEYS).not.toContain('opencode_go')
})

test('settingsText is sorted 2-space JSON that ends with a newline', () => {
  const text = settingsText(pickSynced({ routing: { z: 1, a: [{ b: 1, a: 2 }] }, modes: {} }))

  expect(text).toBe('{\n  "modes": {},\n  "routing": {\n    "a": [\n      {\n        "a": 2,\n        "b": 1\n      }\n    ],\n    "z": 1\n  }\n}\n')
})

test('parseSettings drops non-synced keys and rejects non-objects', () => {
  expect(parseSettings('{"modes":{},"opencode_go":true}')).toEqual({ modes: {} })
  expect(parseSettings('[1]')).toBeUndefined()
  expect(parseSettings('nope')).toBeUndefined()
})

test('settingsText keeps a hostile __proto__ key as plain data', () => {
  const picked = pickSynced({ modes: JSON.parse('{"__proto__":{"x":1},"a":2}') })

  expect(settingsText(picked)).toContain('"__proto__": {')
})

test('mergeSynced changes only differing synced keys and keeps the rest', () => {
  const local = { modes: { a: 1 }, max_agents: 2, opencode_go: true, other: 'mine' }
  const remote = { modes: { a: 1 }, max_agents: 4, routing: { r: 1 }, opencode_go: false, other: 'theirs' }
  const { merged, changed } = mergeSynced(local, remote)

  expect(changed).toEqual(['max_agents', 'routing'])
  expect(merged).toEqual({ modes: { a: 1 }, max_agents: 4, routing: { r: 1 }, opencode_go: true, other: 'mine' })
  expect(local.max_agents).toBe(2)
})

test('mergeSynced treats key order inside a value as no change and keeps a key the remote lacks', () => {
  const { merged, changed } = mergeSynced({ modes: { a: 1, b: 2 }, quiet: true }, { modes: { b: 2, a: 1 } })

  expect(changed).toEqual([])
  expect(merged).toEqual({ modes: { a: 1, b: 2 }, quiet: true })
})

test('diffKeys names synced keys that differ, including one-sided ones', () => {
  expect(diffKeys({ modes: {}, quiet: true, opencode_go: true }, { modes: {}, quiet: false, person: 'x' })).toEqual(['person', 'quiet'])
  expect(diffKeys({}, {})).toEqual([])
})

test('fileChanges lists files to write and to remove', () => {
  const current = { 'a.md': 'one', 'b.md': 'two', 'old.md': 'x' }
  const wanted = { 'a.md': 'one', 'b.md': 'changed', 'packs/new.md': 'n' }

  expect(fileChanges(current, wanted)).toEqual({ write: ['b.md', 'packs/new.md'], remove: ['old.md'] })
  expect(fileChanges({}, {})).toEqual({ write: [], remove: [] })
})

test('remoteKind accepts https, ssh and scp urls only', () => {
  expect(remoteKind('https://github.com/me/settings.git')).toBe('https')
  expect(remoteKind('https://me:token@github.com/me/s.git')).toBe('https')
  expect(remoteKind('ssh://git@host:2222/me/s.git')).toBe('ssh')
  expect(remoteKind('git@github.com:me/settings.git')).toBe('scp')
  for (const bad of ['http://host/x.git', 'ext::sh -c id', '-oProxyCommand=x', 'file:///x', 'https://host', 'https://ho st/x', 'C:\\repos\\x', '', '../repo', 'ftp://h/x']) {
    expect(remoteKind(bad)).toBeUndefined()
  }
})

test('safeRulePath allows only relative markdown paths without dot segments', () => {
  for (const good of ['a.md', 'packs/wordpress.md', 'packs/deep/x.md']) expect(safeRulePath(good)).toBe(true)
  const bad = ['', '.md', 'a.txt', '../a.md', 'a/../b.md', './a.md', 'a//b.md', '/etc/a.md', 'C:/a.md', 'a\\b.md', 'a/b/', 'a\u0000b.md',`${'x'.repeat(200)}.md`]
  for (const path of bad) expect(safeRulePath(path)).toBe(false)
})

test('maskUrl hides credentials and gitErrorLine picks the useful line', () => {
  expect(maskUrl('fatal: unable to access https://me:ghp_secret@github.com/me/s.git/')).toBe('fatal: unable to access https://github.com/me/s.git/')
  expect(maskUrl('git@github.com:me/s.git')).toBe('git@github.com:me/s.git')
  expect(gitErrorLine('warning: x\r\nfatal: repository not found\r\nhint: y\r\n')).toBe('fatal: repository not found')
  expect(gitErrorLine('! [rejected] main -> main\nlast line\n')).toBe('last line')
  expect(gitErrorLine('')).toBe('git failed')
})
