import { expect, test } from 'claude-code/testing'

import { agentsType, inRepo, leanHome, leanSettings, LEAN_KEYS, outsideRepos, ownerVault, readFront, toLean, vaultCandidates, withLean, writeFront } from './vault'

const GLOBAL = {
  mode: 'block',
  rules: { 'tests-before-done': 'warn', 'no-haiku-coding': 'off' },
  reminders: { 'tests-before-done': 'every' },
  custom_rules: [{ id: 'no-ftp', tool: 'Bash', match: 'ftp://', message: 'no ftp: use sftp', level: 'block' }],
  scope: 'projects',
  quiet: false,
  routing: { read: 'outside', code: 'outside', review: 'opus:high', complex: 'sonnet:max' },
  agent_caps: { 'sonnet:high': 1 },
  max_agents: 3,
  modes: { Mine: { base: 'Lean', routing: { review: 'opus:high' } } },
  default_mode: 'Lean',
  folder_modes: [{ path: 'E:/work/a', mode: 'Quality' }, { remote: 'github.com/acme/x', mode: 'Mine' }],
  trackers: [{ name: 'Planka', paths: ['E:/work'], start: 'planka start' }],
  release_commands: { deploy: 'rsync -a dist/ host:' },
  person: 'nick',
}

test('P1: the _lean files hold the settings keys and read back the same values; program keys stay global (D2)', () => {
  const files = toLean(GLOBAL)
  expect(Object.keys(files).sort()).toEqual(['careful.md', 'guardrails.md', 'who-does-what.md'])
  expect(files['guardrails.md']).toContain('\nrules.tests-before-done: warn\n')
  expect(files['who-does-what.md']).toContain('\nrouting.review: opus:high\n')
  const lean = leanSettings(files)
  const picked = Object.fromEntries(Object.entries(GLOBAL).filter(([k]) => LEAN_KEYS.includes(k)))
  expect(lean).toEqual(picked)
  for (const k of ['trackers', 'release_commands', 'person']) expect(k in lean).toBe(false)
  expect(withLean(GLOBAL, lean)).toEqual(GLOBAL)
})

test('P1: a key _lean sets wins whole over lean-gate.json; a key it does not set falls back', () => {
  const files = { 'guardrails.md': '---\nmode: warn\nrules.tests-before-done: block\n---\n# Guardrails\n' }
  const merged = withLean(GLOBAL, leanSettings(files))
  expect(merged.mode).toBe('warn')
  expect(merged.rules).toEqual({ 'tests-before-done': 'block' })
  expect(merged.routing).toEqual(GLOBAL.routing)
  // A key that belongs to another file is ignored where it is found.
  expect(leanSettings({ 'careful.md': '---\nmode: off\ndefault_mode: Quality\n---\n' })).toEqual({ default_mode: 'Quality' })
})

test('P1: frontmatter reads what Obsidian writes: block lists, quotes, numbers, booleans; strings that look like numbers stay strings', () => {
  const { front, body } = readFront('\uFEFF---\r\ntags:\r\n  - a\r\n  - "b c"\r\nn: 12\r\nyes: true\r\nq: \'it\'\'s\'\r\nempty:\r\ncolon: opus:high\r\n---\r\nbody here\r\n')
  expect(front).toEqual({ tags: ['a', 'b c'], n: 12, yes: true, q: "it's", empty: null, colon: 'opus:high' })
  expect(body).toBe('body here\r\n')
  expect(readFront('no frontmatter').front).toEqual({})
  expect(readFront('---\nagent_caps.sonnet:high: 1\n"agent_caps.opus:high": 2\n---\n').front).toEqual({ 'agent_caps.sonnet:high': 1, 'agent_caps.opus:high': 2 })
  const tricky = { a: '12', b: 'true', c: 'a: b', d: 'x ', e: '', f: 'E:/Claude Sessions/x', g: 'sonnet:max' }
  expect(readFront(writeFront(tricky)).front).toEqual(tricky)
})

// The paths that exist, as the exists function the rule is given.
const at = (...paths: string[]) => (p: string) => paths.includes(p)

test('4.0 D22: a _lean/ inside a repo came with a clone and is never the owner\'s; the walk goes on up past it', () => {
  // The repo's own _lean/ beside a .git folder, or a .git file (a worktree or a submodule): skipped, nothing above it.
  expect(ownerVault('C:/ws/repo', at('C:/ws/repo/_lean', 'C:/ws/repo/.git'))).toBeUndefined()
  // The session opened in a subfolder of the repo: the repo's _lean/ at its top, and a _lean/ in the subfolder, are both the repo's.
  expect(ownerVault('C:/ws/repo/sub/deep', at('C:/ws/repo/_lean', 'C:/ws/repo/.git'))).toBeUndefined()
  expect(ownerVault('C:/ws/repo/sub/deep', at('C:/ws/repo/sub/_lean', 'C:/ws/repo/.git'))).toBeUndefined()
  // The owner's vault above the repo still counts, and the repo's own is passed on the way up.
  const vault = at('C:/ws/_lean', 'C:/ws/repo/_lean', 'C:/ws/repo/.git')
  expect(ownerVault('C:/ws/repo/sub', vault)).toBe('C:/ws')
  expect(ownerVault('C:\\ws\\repo\\sub\\', vault)).toBe('C:/ws')
  // The same vault with no repo below it, and one at a drive root (the gate's own test folder).
  expect(ownerVault('C:/ws/proj', at('C:/ws/_lean'))).toBe('C:/ws')
  expect(ownerVault('C:/proj', at('C:/_lean'))).toBe('C:')
  // A vault that has a .git above it is inside a repo too.
  expect(ownerVault('C:/ws/proj', at('C:/ws/_lean', 'C:/.git'))).toBeUndefined()
  expect(ownerVault('C:/ws/proj', at('C:/ws/_lean', 'C:/ws/.git'))).toBeUndefined()
  // No _lean/ anywhere is none; a .git below the vault does not matter.
  expect(ownerVault('C:/ws/proj', at())).toBeUndefined()
  expect(ownerVault('C:/ws/proj/sub', at('C:/ws/_lean', 'C:/ws/proj/.git'))).toBe('C:/ws')
  expect(inRepo('C:/ws/repo/sub', at('C:/ws/repo/.git'))).toBe(true)
  expect(inRepo('C:/ws/repo', at('C:/ws/repo/sub/.git'))).toBe(false)
})

test('4.0 D22 for _templates/: only the folders outside every repo can hold the owner\'s; the repo\'s own folders never do', () => {
  // A clone's own _templates/ is in a folder that holds .git, or below one (a subfolder, a worktree's .git file counts as well): skipped, the workspace above stays.
  expect(outsideRepos('C:/ws/repo', at('C:/ws/repo/.git'))).toEqual(['C:/ws', 'C:'])
  expect(outsideRepos('C:/ws/repo/sub/deep', at('C:/ws/repo/.git'))).toEqual(['C:/ws', 'C:'])
  expect(outsideRepos('C:\\ws\\repo\\sub\\', at('C:/ws/repo/.git'))).toEqual(['C:/ws', 'C:'])
  // No repo: every folder up to the drive. A .git below the folder does not matter.
  expect(outsideRepos('C:/ws/proj', at())).toEqual(['C:/ws/proj', 'C:/ws', 'C:'])
  expect(outsideRepos('C:/ws/proj', at('C:/ws/proj/sub/.git'))).toEqual(['C:/ws/proj', 'C:/ws', 'C:'])
  // A workspace that is itself in a repo, or a repo at the drive root, has none: nothing in it is the owner's.
  expect(outsideRepos('C:/ws/proj', at('C:/ws/.git'))).toEqual(['C:'])
  expect(outsideRepos('C:/ws/proj', at('C:/.git'))).toEqual([])
})

test('P1: where _lean lives, which file holds a key, and the type layer name', () => {
  expect(vaultCandidates('E:\\Claude Sessions\\proj\\')).toEqual(['E:/Claude Sessions/proj', 'E:/Claude Sessions', 'E:'])
  expect(leanHome('folder_modes')).toBe('careful.md')
  expect(leanHome('trackers')).toBeUndefined()
  expect(agentsType('---\ntype: wordpress-plugin\n---\n# x')).toBe('wordpress-plugin')
  expect(agentsType('---\ntype: ../x\n---\n')).toBeUndefined()
  expect(agentsType(undefined)).toBeUndefined()
})
