import { expect, test } from 'claude-code/testing'

import { detect, questions, registryEntries, setupPlan, statusLines, withPacks, type Facts } from './project'
import { BLOCK_END, BLOCK_START, parseLayer } from './rules'

const PACKS = ['public-repo', 'text', 'wordpress']
const PLUGIN_PHP = `<?php\n/**\n * Plugin Name: My Plugin\n * Version: 1.2.0\n * WC requires at least: 8.0\n */\n`
const facts = (over: Partial<Facts> = {}): Facts => ({ dir: 'E:/work/my-plugin', names: [], files: {}, global: {}, packs: PACKS, ...over })
const wporg = (over: Partial<Facts> = {}) => facts({
  names: ['.git', 'my-plugin.php', 'readme.txt', 'includes'],
  files: { 'my-plugin.php': PLUGIN_PHP, 'readme.txt': '=== My Plugin ===\nStable tag: 1.2.0\n' },
  remote: 'git@github.com:Acme/My-Plugin.git',
  ...over,
})
const ids = (f: Facts) => questions(detect(f), f).map(q => q.id)

test('a WordPress.org plugin is detected from its header and readme', () => {
  const d = detect(wporg())
  expect(d).toMatchObject({ type: 'wordpress-plugin', name: 'My Plugin', distribution: 'wporg', remote: 'github.com/acme/my-plugin', gitRoot: true, public: 'unknown', start: 'adopted', modeSource: 'none', packs: ['wordpress'] })
  expect(d.stack).toEqual(['php', 'wordpress', 'woocommerce'])
  expect(d.evidence.distribution).toBe('readme.txt Stable tag 1.2.0')
  expect(d.registered).toBeUndefined()
  expect(d.mode).toBeUndefined()
})

test('a theme, a Laravel app and node apps', () => {
  const theme = detect(facts({ names: ['style.css', 'functions.php'], files: { 'style.css': '/*\nTheme Name: Bricks Child\nTemplate: bricks\n*/', 'functions.php': '<?php' } }))
  expect(theme).toMatchObject({ type: 'wordpress-theme', name: 'Bricks Child', distribution: 'unknown', packs: ['wordpress'] })
  expect(theme.stack).toContain('bricks')

  const composer = JSON.stringify({ name: 'laravel/laravel', require: { 'laravel/framework': '^11.0' } })
  const laravel = facts({ dir: 'E:/work/books', names: ['app', 'artisan', 'composer.json', 'package.json'], files: { 'composer.json': composer, 'package.json': '{"private":true}' } })
  expect(detect(laravel)).toMatchObject({ type: 'laravel-app', name: 'books', distribution: 'private', packs: [] })
  expect(detect(laravel).stack).toEqual(['php', 'composer', 'laravel', 'node'])
  expect(detect({ ...laravel, packs: [...PACKS, 'laravel'] }).packs).toEqual(['laravel'])

  const pkg = { name: 'tool', version: '1.0.0', private: true, devDependencies: { typescript: '^5' } }
  const node = (p: object) => detect(facts({ names: ['package.json', 'src'], files: { 'package.json': JSON.stringify(p) } }))
  expect(node(pkg)).toMatchObject({ type: 'node-app', name: 'tool', distribution: 'private', public: 'no', packs: [] })
  expect(node(pkg).evidence.distribution).toBe('package.json private')
  expect(node(pkg).stack).toEqual(['node', 'typescript'])
  expect(node({ ...pkg, private: false }).distribution).toBe('npm')
})

test('an empty folder is new, of type other, and named after the folder', () => {
  const d = detect(facts({ dir: 'E:\\work\\Fresh\\', names: ['.git'] }))
  expect(d).toMatchObject({ dir: 'E:/work/Fresh', type: 'other', name: 'Fresh', start: 'new', distribution: 'unknown', public: 'no', stack: [], packs: [] })
})

test('registry, tracker and mode come from the global files', () => {
  const global = { trackers: [{ name: 'Planka', paths: ['E:\\Work'] }], folder_modes: [{ remote: 'https://github.com/acme/my-plugin', mode: 'Quality' }] }
  const d = detect(wporg({ global, registry: JSON.stringify([{ name: 'Hub', path: 'E:/work' }, { name: 'Other', path: 'E:/elsewhere' }]) }))
  // Next 0: a child folder of a registered workspace is inside it, not registered itself.
  expect(d).toMatchObject({ tracker: 'Planka', inside: { name: 'Hub', path: 'E:/work' }, mode: 'Quality', modeSource: 'remote' })
  expect(d.registered).toBeUndefined()
  expect(statusLines(d)[1]).toBe('registered: no; inside Hub (E:/work): register this folder on its own with lean-gate project setup')
  const own = detect(wporg({ global, registry: JSON.stringify([{ name: 'Hub', path: 'E:/work' }, { name: 'Mine', path: 'E:\\Work\\My-Plugin\\' }]) }))
  expect(own).toMatchObject({ registered: { name: 'Mine', path: 'E:/Work/My-Plugin' } })
  expect(own.inside).toBeUndefined()
  expect(questions(d, { global, packs: PACKS })[0]?.options[0]?.description).toContain('Found: Quality applies now (by git remote)')
})

test('questions are few and skip what detection found', () => {
  expect(ids(wporg())).toEqual(['mode', 'public'])
  const pub = questions(detect(wporg()), { global: {}, packs: PACKS }).find(q => q.id === 'public')
  expect(pub?.options[0]?.label).toBe('public')
  expect(pub?.options[0]?.description).toContain('Recommended. Found: github.com/acme/my-plugin')
  expect(ids(facts({ names: ['.git'] }))).toEqual(['mode', 'type', 'distribution'])
  expect(ids(facts({ names: ['src', 'package.json'], files: { 'package.json': '{"name":"x","version":"1.0.0"}' } }))).toEqual(['mode'])
  const site = facts({ names: ['.git', 'wp-config.php', 'wp-content'], files: { 'wp-config.php': "define( 'WP_HOME', 'https://shop.example.com' );" }, remote: 'https://github.com/acme/shop' })
  expect(ids(site)).toEqual(['mode', 'public', 'audience', 'live', 'staging'])
  expect(questions(detect(site), site).find(q => q.id === 'live')?.options[0]?.label).toBe('https://shop.example.com')
  for (const f of [wporg(), facts(), site]) {
    for (const q of questions(detect(f), f)) {
      expect(q.header.length <= 12 && q.options.length >= 2 && q.options.length <= 4).toBe(true)
      expect(q.options[0]?.description.startsWith('Recommended.')).toBe(true)
    }
  }
})

test('the plan registers once, by path in any case or slash', () => {
  const old = { name: 'Hub', path: 'E:/work', aliases: ['hubby'], extra: 1 }
  const fresh = setupPlan(wporg({ registry: JSON.stringify([old]) }), {}, '2026-12-02')
  expect(fresh.registry).toEqual([old, { name: 'My Plugin', path: 'E:/work/my-plugin', aliases: [] }])
  const again = setupPlan(wporg({ registry: JSON.stringify([{ name: 'Mine', path: 'e:\\Work\\My-Plugin\\' }]) }), {}, '2026-12-02')
  expect(again.registry).toBeUndefined()
  expect(again.notes).toContain('already registered as Mine')
  expect(setupPlan(wporg({ registry: '{"not":"a list"}' }), {}, '2026-12-02').error).toContain('not a JSON list')
})

test('the plan maps by remote when the folder has one, else by path, and not at all when the mode already applies', () => {
  const byRemote = setupPlan(wporg({ global: { other: true } }), { mode: 'lean' }, '2026-12-02')
  expect(byRemote.global).toEqual({ other: true, folder_modes: [{ remote: 'github.com/acme/my-plugin', mode: 'Lean' }] })
  const noRemote = setupPlan(wporg({ remote: undefined }), {}, '2026-12-02')
  expect(noRemote.global?.folder_modes).toEqual([{ path: 'E:/work/my-plugin', mode: 'Balanced' }])
  // A remote from a parent folder's repository would map every folder in it.
  const parentRepo = setupPlan(wporg({ names: ['my-plugin.php', 'readme.txt'] }), {}, '2026-12-02')
  expect(parentRepo.global?.folder_modes).toEqual([{ path: 'E:/work/my-plugin', mode: 'Balanced' }])
  expect(setupPlan(wporg({ global: { default_mode: 'Balanced' } }), {}, '2026-12-02').global).toBeUndefined()
  const broken = setupPlan(wporg({ global: { folder_modes: [{ remote: 'github.com/acme/my-plugin', mode: 'Gone' }] } }), {}, '2026-12-02')
  expect(broken.global).toBeUndefined()
  expect(broken.notes.some(n => n.includes('already maps github.com/acme/my-plugin to Gone'))).toBe(true)
  expect(setupPlan(wporg(), { mode: 'Nope' }, '2026-12-02').error).toContain('unknown mode Nope')
  expect(setupPlan(wporg(), { packs: ['laravel'] }, '2026-12-02').error).toContain('unknown pack laravel')
})

test('the packs line merges outside the generated block and never touches it', () => {
  const block = `${BLOCK_START}\n- lean-gate packs: inside\n- a compiled rule\n${BLOCK_END}`
  const text = `# Repo\n\n- lean-gate packs: public-repo\n\n${block}\n`
  const plan = setupPlan(wporg({ files: { ...wporg().files, 'AGENTS.md': text } }), {}, '2026-12-02')
  expect(plan.agents).toBe(`# Repo\n\n- lean-gate packs: public-repo, wordpress\n\n${block}\n`)
  expect(withPacks(undefined, ['wordpress'])).toBe('lean-gate packs: wordpress\n')
  const noLine = withPacks(`# Repo\r\n${block}\r\n`, ['wordpress'])
  expect(noLine).toBe(`# Repo\r\nlean-gate packs: wordpress\r\n\r\n${block}\r\n`)
  expect(parseLayer(noLine, 'repo', 'repo').packs).toEqual(['wordpress'])
  expect(withPacks('# Repo', ['a', 'b'])).toBe('# Repo\n\nlean-gate packs: a, b\n')
  const same = setupPlan(wporg({ files: { ...wporg().files, 'AGENTS.md': 'lean-gate packs: wordpress\n' } }), { packs: [] }, '2026-12-02')
  expect(same.agents).toBeUndefined()
  expect(same.notes).toContain('AGENTS.md keeps its packs wordpress; remove them by hand if they no longer apply')
})

test('the marker is written once, and a rerun on the result changes nothing', () => {
  const first = setupPlan(wporg(), {}, '2026-12-02')
  expect(first.marker).toBe('2026-12-02 adopted\n')
  expect(setupPlan(facts({ names: [] }), {}, '2026-12-02').marker).toBe('2026-12-02 new\n')
  const after = wporg({
    global: first.global ?? {},
    registry: JSON.stringify(first.registry),
    files: { ...wporg().files, 'AGENTS.md': first.agents, '.lean-project-setup': first.marker },
  })
  const rerun = setupPlan(after, {}, '2026-12-03')
  expect(rerun.changes).toEqual([])
  expect(rerun.notes).toContain('.lean-project-setup kept: 2026-12-02 adopted')
})

test('project list: the registry entries with a name and a path, slashes forward, others skipped', () => {
  const text = JSON.stringify([{ name: 'a', path: 'E:\\w\\a\\', aliases: ['x'] }, { name: '', path: 'E:/w/b' }, { name: 'c' }, 'junk', { name: 'd', path: 'E:/w/d' }])
  expect(registryEntries(text)).toEqual([{ name: 'a', path: 'E:/w/a' }, { name: 'd', path: 'E:/w/d' }])
  expect(registryEntries(undefined)).toEqual([])
  expect(registryEntries('{"not":"a list"}')).toEqual([])
})
