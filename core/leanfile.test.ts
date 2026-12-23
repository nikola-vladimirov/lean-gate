import { expect, test } from 'claude-code/testing'

import { editFront, emptyLeanFile, homeOf, LEAN_FILES, readLean, readLeanFile, workStyle } from './leanfile'

// A file as the owner and Obsidian leave it: a BOM, CRLF, comments, blank lines, a quoted key, body lines that look like settings.
const GUARD = '\uFEFF---\r\n# my rules\r\nmode: warn   # the whole gate\r\n\r\n"rules.tests-before-done": block\r\nrules.no-haiku-coding: off\r\nreminders.state-file-fresh: once\r\nscope: projects\r\nquiet: false\r\n---\r\n# Guardrails\r\n\r\nmode: this line is body text\r\n'

test('editFront changes one line and keeps every other byte', () => {
  expect(editFront(GUARD, { mode: 'block' })).toBe(GUARD.replace('mode: warn   # the whole gate', 'mode: block   # the whole gate'))
  expect(editFront(GUARD, { 'rules.tests-before-done': 'warn' })).toBe(GUARD.replace('"rules.tests-before-done": block', '"rules.tests-before-done": warn'))
  // A new dotted key goes after its map's last line, any other new key at the end of the settings.
  expect(editFront(GUARD, { 'rules.verdict-before-next': 'warn' })).toBe(GUARD.replace('rules.no-haiku-coding: off\r\n', 'rules.no-haiku-coding: off\r\nrules.verdict-before-next: warn\r\n'))
  expect(editFront(GUARD, { custom_rules: [] })).toBe(GUARD.replace('quiet: false\r\n---', 'quiet: false\r\ncustom_rules: []\r\n---'))
  expect(editFront(GUARD, { scope: undefined })).toBe(GUARD.replace('scope: projects\r\n', ''))
  expect(editFront(GUARD, { 'rules.no-haiku-coding': 'off', mode: 'warn', nothing: undefined })).toBe(GUARD)
})

test('editFront: keys with colons, a whole map changes only its entries, a JSON map becomes dotted lines', () => {
  const who = '---\nrouting.read: outside\nagent_caps.sonnet:high: 1\nagent_caps.opus:high: 2\n\n# the most at once\nmax_agents: 3\n---\nbody\n'
  expect(readLeanFile('who-does-what.md', who)).toEqual({ values: { routing: { read: 'outside' }, agent_caps: { 'sonnet:high': 1, 'opus:high': 2 }, max_agents: 3 }, problems: [] })
  expect(editFront(who, { 'agent_caps.sonnet:high': 4 })).toBe(who.replace('sonnet:high: 1', 'sonnet:high: 4'))
  expect(editFront(who, { agent_caps: { 'sonnet:high': 1, 'sonnet:max': 5 } })).toBe(who.replace('agent_caps.opus:high: 2\n', 'agent_caps.sonnet:max: 5\n'))
  expect(editFront(who, { agent_caps: undefined })).toBe(who.replace('agent_caps.sonnet:high: 1\nagent_caps.opus:high: 2\n', ''))
  const line = '---\nrules: {"a-rule":"warn"}\n---\n'
  expect(editFront(line, { 'rules.b-rule': 'off' })).toBe('---\nrules.a-rule: warn\nrules.b-rule: off\n---\n')
  expect(editFront(line, { 'rules.a-rule': undefined })).toBe('---\n---\n')
  expect(editFront('\uFEFF# Notes\n', { mode: 'warn' })).toBe('\uFEFF---\nmode: warn\n---\n# Notes\n')
})

test('the block lists and maps Obsidian writes are read, and stay block lists when changed', () => {
  const browser = '---\ntags:\n  - lean\nsites:\n  # the shop\n  - example.com\n  - localhost:8080   # the dev server\n---\n'
  expect(readLeanFile('browser.md', browser)).toEqual({ values: { sites: ['example.com', 'localhost:8080'] }, problems: [] })
  expect(editFront(browser, { sites: ['example.com', 'localhost:8080', 'new.example.org'] })).toBe(browser.replace('dev server\n', 'dev server\n  - new.example.org\n'))
  expect(editFront(browser, { sites: ['localhost:8080'] })).toBe(browser.replace('  # the shop\n  - example.com\n', ''))
  const careful = '---\nfolder_modes:\n  - path: E:/work/a\n    mode: Quality\n  - remote: github.com/acme/x\n    mode: Mine\nmodes:\n  Mine:\n    lead: opus:xhigh\n    routing:\n      review: opus:high\ndefault_mode: Mine\n---\n'
  expect(readLeanFile('careful.md', careful)).toEqual({
    values: { folder_modes: [{ path: 'E:/work/a', mode: 'Quality' }, { remote: 'github.com/acme/x', mode: 'Mine' }], modes: { Mine: { lead: 'opus:xhigh', routing: { review: 'opus:high' } } }, default_mode: 'Mine' },
    problems: [],
  })
  expect(editFront(careful, { default_mode: 'Lean' })).toBe(careful.replace('default_mode: Mine', 'default_mode: Lean'))
  expect(editFront(careful, { modes: undefined })).toBe(careful.replace('modes:\n  Mine:\n    lead: opus:xhigh\n    routing:\n      review: opus:high\n', ''))
  const folded = '---\nworkflow: "Plan first,\n  then build"\nstate_file: >-\n  docs/HANDOFF.md\n---\n'
  expect(readLeanFile('general.md', folded)).toEqual({ values: { workflow: 'Plan first, then build', state_file: 'docs/HANDOFF.md' }, problems: [] })
})

const ALL: Record<string, Record<string, unknown>> = {
  'careful.md': {
    modes: { Mine: { scope: 'on', routing: { read: 'outside' }, caps: { code: 2 }, hints: { code: 'check: twice # really' } } },
    default_mode: 'Mine',
    folder_modes: [{ path: 'E:/a b', mode: 'Lean' }, { remote: 'github.com/a/b', mode: 'Mine' }],
  },
  'who-does-what.md': { routing: { read: 'outside', code: 'free', review: 'go', complex: 'sonnet:max', plan: 'fable' }, agent_caps: { 'sonnet:high': 0, read: 2 }, max_agents: 0, delegate_after_lead_calls: 8, opencode_go: 'opencode-go/glm-5.3' },
  'guardrails.md': { mode: 'block', rules: { 'tests-before-done': 'warn', 'no-haiku-coding': 'off' }, reminders: { 'state-file-fresh': 'every' }, custom_rules: [{ id: 'no-ftp', tool: 'Bash', match: 'ftp://', message: 'no ftp: use sftp', level: 'block' }], scope: 'everywhere', quiet: true },
  'general.md': { helpers: { ponytail: false }, ponytail: { level: 'lite' }, grill: { when: 'plans', docs: false }, auto_memory: true, auto_lessons: false, context_limit: 500000, phpcs_standard: 'WordPress-Extra', state_file: 'docs/HANDOFF.md', demo_pattern: '(^|/)demo/', review_mode: 'main', workflow: 'true', folder_workflows: [{ path: 'E:/w', workflow: '- one: two' }], person: '123', trackers: [{ name: 'Planka', paths: ['E:/work'], branch: '^{person}/' }] },
  'browser.md': { sites: ['example.com', '127.0.0.1:3000', 'münchen.de'] },
}

test('every key of every file takes a value and reads back the same; writing it again changes nothing', () => {
  for (const [file, values] of Object.entries(ALL)) {
    // eslint-disable-next-line security/detect-object-injection -- security-ok: the test's own file names
    expect(Object.keys(values).sort()).toEqual([...(LEAN_FILES[file]?.keys ?? [])].sort())
    const text = editFront(emptyLeanFile(file), values)
    expect(readLeanFile(file, text)).toEqual({ values, problems: [] })
    expect(editFront(text, values)).toBe(text)
    for (const key of Object.keys(values)) expect(homeOf(key)).toBe(file)
  }
  expect(homeOf('agent_caps.sonnet:high')).toBe('who-does-what.md')
  expect(homeOf('release_commands')).toBeUndefined()
})

test('a bad value is left out and named with its line', () => {
  const cases: [string, string][] = [
    ['guardrails.md', 'mode: loud'],
    ['guardrails.md', 'rules.tests-before-done: stop'],
    ['guardrails.md', 'reminders.x: often'],
    ['guardrails.md', 'quiet: yes'],
    ['guardrails.md', 'scope: all'],
    ['guardrails.md', 'custom_rules: [{"id":"x","tool":"Bash","match":"(a+)+"}]'],
    ['guardrails.md', 'custom_rules: [{"id":"x","tool":"Bash"'],
    ['guardrails.md', 'trackers: []'],
    ['guardrails.md', 'release_commands: {}'],
    ['guardrails.md', 'mood: fine'],
    ['who-does-what.md', 'routing.read: two words'],
    ['who-does-what.md', 'routing.speak: outside'],
    ['who-does-what.md', 'agent_caps.sonnet:high: -1'],
    ['who-does-what.md', 'max_agents: 101'],
    ['who-does-what.md', 'delegate_after_lead_calls: 0'],
    ['who-does-what.md', 'opencode_go: opencode/paid'],
    ['general.md', 'context_limit: 999'],
    ['general.md', 'context_limit: "300000"'],
    ['general.md', 'auto_memory: on'],
    ['general.md', 'helpers.ponytales: false'],
    ['general.md', 'review_mode: nobody'],
    ['general.md', 'phpcs_standard: x'],
    ['general.md', 'workflow: "half'],
    ['careful.md', 'default_mode: two words'],
    ['careful.md', 'folder_modes: [{"mode":"Lean"}]'],
    ['careful.md', 'modes: {"Mine":{"scope":"sometimes"}}'],
    ['browser.md', 'sites: [https://example.com]'],
    ['browser.md', 'sites: ["*.example.com"]'],
    ['browser.md', 'sites: [example.com:80]'],
    ['browser.md', 'sites: localhost'],
  ]
  for (const [file, line] of cases) {
    const r = readLeanFile(file, `---\n\n${line}\n---\n`)
    expect({ line, problems: r.problems.map(p => p.line) }).toEqual({ line, problems: [3] })
    if (!line.startsWith('modes:')) expect({ line, values: r.values }).toEqual({ line, values: {} })
  }
  // A mode whose settings are off is kept (buildMode takes it); an outside route its scope refuses is no mistake.
  expect(readLeanFile('careful.md', '---\nmodes: {"Mine":{"scope":"off","routing":{"read":"outside"}}}\n---\n').problems).toEqual([])
  // A mode named elsewhere in the file must exist.
  expect(readLeanFile('careful.md', '---\nmodes: {"Mine":{}}\ndefault_mode: Lena\n---\n').values).toEqual({ modes: { Mine: {} } })
})

test('readLean: a broken line keeps the last good value and names the line; a removed key is not set', () => {
  const good = { mode: 'block', rules: { 'tests-before-done': 'block', 'no-haiku-coding': 'off' }, max_agents: 3, quiet: true, sites: ['example.com'] }
  const files = {
    'guardrails.md': '---\nmode: wram\nrules.tests-before-done: stop\nrules.state-file-fresh: warn\n---\n',
    'who-does-what.md': '---\n# x\nmax_agents 4\n---\n',
    'browser.md': '---\nsites:\n  - ok.example.com\n  - not a host\n---\n',
  }
  const r = readLean(files, good)
  expect(r.settings).toEqual({ max_agents: 3, mode: 'block', rules: { 'state-file-fresh': 'warn', 'tests-before-done': 'block' }, sites: ['example.com'] })
  expect(r.good).toEqual(r.settings)
  expect(r.problems.map(p => [p.file, p.line, p.key])).toEqual([
    ['who-does-what.md', 3, 'max_agents'],
    ['guardrails.md', 2, 'mode'],
    ['guardrails.md', 3, 'rules.tests-before-done'],
    ['browser.md', 4, 'sites'],
  ])
  // With no good value yet, the good items of a list count now but are not kept as the good ones.
  const first = readLean({ 'browser.md': files['browser.md'] }, {})
  expect(first.settings).toEqual({ sites: ['ok.example.com'] })
  expect(first.good).toEqual({})
  // The closing or the opening line lost: every last good value of the file stays, and nothing is written into it.
  for (const lost of ['---\nmode: off\n', 'mode: off\n---\n']) {
    const b = readLean({ 'guardrails.md': lost }, good)
    expect(b.settings).toEqual({ mode: 'block', rules: good.rules, quiet: true })
    expect(b.problems.map(p => [p.line, p.key])).toEqual([[1, '']])
    expect(() => editFront(lost, { mode: 'warn' })).toThrow('nothing is written')
  }
  expect(readLean({}, good).settings).toEqual({})
})

test('ponytail and grill are checked, and workStyle fills the defaults', () => {
  expect(readLeanFile('general.md', '---\nponytail.level: off\ngrill.when: plans\ngrill.docs: false\n---\n')).toEqual({ values: { ponytail: { level: 'off' }, grill: { when: 'plans', docs: false } }, problems: [] })
  expect(readLeanFile('general.md', '---\nponytail.level: max\nponytail.size: full\ngrill.when: always\ngrill.docs: maybe\n---\n').problems.map(p => p.message)).toEqual([
    'ponytail.level takes off, lite, full or ultra',
    'ponytail.size takes only level after the dot',
    'grill.when takes off, asked, fuzzy or plans',
    'grill.docs takes true or false',
  ])
  expect(homeOf('ponytail.level')).toBe('general.md')
  expect(homeOf('grill.docs')).toBe('general.md')
  expect(editFront(emptyLeanFile('general.md'), { grill: { when: 'asked', docs: true } })).toContain('grill.when: asked\ngrill.docs: true\n')
  expect(workStyle({})).toEqual({ ponytail: 'full', grill: { when: 'fuzzy', docs: true } })
  expect(workStyle({ ponytail: { level: 'ultra' }, grill: { when: 'off', docs: false } })).toEqual({ ponytail: 'ultra', grill: { when: 'off', docs: false } })
  expect(workStyle({ helpers: { ponytail: false } }).ponytail).toBe('off')
  expect(workStyle({ helpers: { ponytail: false }, ponytail: { level: 'lite' } }).ponytail).toBe('lite')
})
