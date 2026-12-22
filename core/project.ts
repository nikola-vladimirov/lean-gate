// Detect-first project setup (D14): one look at a folder answers most of the old startup cards, asks only the rest, and plans the
// registration the owner runs (G4). Pure: project-cli.mjs reads and writes, this file decides.

import { buildMode, folderModes, modeNames, normRemote, resolveMode, type Scope } from './modes.js'
import { BLOCK_END, BLOCK_START, parseLayer } from './rules.js'

export const TYPES = ['wordpress-plugin', 'wordpress-theme', 'wordpress-site', 'laravel-app', 'node-app', 'static-site', 'other'] as const
export type ProjectType = (typeof TYPES)[number]
export type Distribution = 'wporg' | 'npm' | 'private' | 'unknown'
export const DEFAULT_MODE = 'Balanced'

// files: texts by top-level name (composer.json, package.json, style.css, readme.txt, wp-config.php, AGENTS.md, .lean-project-setup
// and the top-level *.php files); a missing file is left out. remote: the raw url findRemote gives. packs: the pack names that exist.
// vault: the folder whose PROJECTS.md is the registry, when there is one (5.0 E6); registry is then its projects as JSON.
export type Facts = {
  dir: string
  names: string[]
  files: Partial<Record<string, string>>
  remote?: string
  registry?: string
  vault?: string
  global: Record<string, unknown>
  packs: string[]
}

export type Detection = {
  dir: string
  type: ProjectType
  name: string
  stack: string[]
  start: 'new' | 'adopted'
  remote?: string
  gitRoot: boolean
  // Visibility needs the network, so a remote leaves it unknown.
  public: 'no' | 'unknown'
  distribution: Distribution
  tracker?: string
  registered?: { name: string; path: string }
  // A registered folder that holds this one, when this folder has no entry of its own (HANDOFF Next 0).
  inside?: { name: string; path: string }
  mode?: string
  modeSource: 'remote' | 'path' | 'default' | 'none'
  packs: string[]
  agentsPacks: string[]
  marker?: string
  live?: string
  evidence: Record<string, string>
  problems: string[]
}

const obj = (v: unknown): Record<string, unknown> => (typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : {})
const parse = (text: string | undefined): unknown => {
  try {
    return JSON.parse(text ?? '')
  } catch {
    return undefined
  }
}
const slash = (p: string) => p.trim().replace(/\\/g, '/').replace(/\/+$/, '')
// shortcut: paths compare case-insensitively like the gate's projectAt and resolveMode; two Linux folders differing in case collide
const key = (p: string) => slash(p).toLowerCase()
const within = (dir: string, p: string) => key(dir) === key(p) || key(dir).startsWith(`${key(p)}/`)
const field = (text: string | undefined, re: RegExp) => re.exec(text ?? '')?.[1]?.replace(/\*\/\s*$/, '').trim() || undefined

const PLUGIN_NAME = /^[ \t/*#@]*Plugin Name:[ \t]*([^\r\n]*)/im
const THEME_NAME = /^[ \t/*#@]*Theme Name:[ \t]*([^\r\n]*)/im
const TEMPLATE = /^[ \t/*#@]*Template:[ \t]*([^\r\n]*)/im
const WOO = /^[ \t/*#@]*(?:WC requires at least:|Requires Plugins:[^\r\n]*woocommerce)/im
const STABLE = /^[ \t]*Stable tag:[ \t]*(\S+)/im
const WP_URL = /define\(\s*['"](WP_HOME|WP_SITEURL)['"]\s*,\s*['"](https?:\/\/[^'"\s]+)['"]/i

// The registry as a raw list (entries kept as they are), [] when missing, undefined when it is not a JSON list.
export function registryList(text: string | undefined): unknown[] | undefined {
  if (text === undefined || text.trim() === '') return []
  const v = parse(text)
  return Array.isArray(v) ? v : undefined
}

// The registry's usable entries: a name and a path, both non-empty, the path with forward slashes. [] when it is not a list.
export function registryEntries(text: string | undefined): { name: string; path: string }[] {
  return (registryList(text) ?? []).map(obj).flatMap(o => (typeof o.name === 'string' && typeof o.path === 'string' && o.name !== '' && o.path !== '' ? [{ name: o.name, path: slash(o.path) }] : []))
}

export function detect(f: Facts): Detection {
  const dir = slash(f.dir)
  const has = (n: string) => f.names.includes(n)
  const ev: Record<string, string> = {}
  const composer = obj(parse(f.files['composer.json']))
  const pkgRaw = parse(f.files['package.json'])
  const pkg = obj(pkgRaw)
  const requires = { ...obj(composer.require), ...obj(composer['require-dev']) }
  const deps = { ...obj(pkg.dependencies), ...obj(pkg.devDependencies) }
  const php = Object.entries(f.files).filter(([n]) => /\.php$/i.test(n) && n.toLowerCase() !== 'wp-config.php')
  const plugin = php.map(([n, t]) => ({ file: n, text: t, name: field(t, PLUGIN_NAME) })).find(p => p.name !== undefined)
  const theme = field(f.files['style.css'], THEME_NAME)

  const rows: [boolean, ProjectType, string][] = [
    [has('wp-config.php') || has('wp-includes'), 'wordpress-site', has('wp-config.php') ? 'wp-config.php' : 'wp-includes'],
    [plugin !== undefined, 'wordpress-plugin', `${plugin?.file} Plugin Name`],
    [composer.type === 'wordpress-plugin', 'wordpress-plugin', 'composer.json type'],
    [theme !== undefined, 'wordpress-theme', 'style.css Theme Name'],
    [composer.type === 'wordpress-theme', 'wordpress-theme', 'composer.json type'],
    [has('artisan'), 'laravel-app', 'artisan'],
    ['laravel/framework' in requires, 'laravel-app', 'composer.json requires laravel/framework'],
    [pkgRaw !== undefined, 'node-app', 'package.json'],
    [has('index.html'), 'static-site', 'index.html'],
  ]
  const hit = rows.find(r => r[0])
  const type: ProjectType = hit?.[1] ?? 'other'
  ev.type = hit?.[2] ?? 'no plugin header, theme stylesheet, wp-config.php, artisan, package.json or index.html'
  const wp = type.startsWith('wordpress')

  const pkgName = typeof pkg.name === 'string' && pkg.name !== '' ? pkg.name : undefined
  const composerName = typeof composer.name === 'string' && composer.name !== '' && composer.name !== 'laravel/laravel' ? composer.name : undefined
  const named = ([
    [type === 'wordpress-plugin' ? plugin?.name : undefined, `${plugin?.file} Plugin Name`],
    [type === 'wordpress-theme' ? theme : undefined, 'style.css Theme Name'],
    [type === 'node-app' ? pkgName : undefined, 'package.json name'],
    [type === 'laravel-app' ? composerName : undefined, 'composer.json name'],
  ] as [string | undefined, string][]).find(r => r[0] !== undefined)
  const name = named?.[0] ?? (dir.split('/').pop() || dir)
  ev.name = named?.[1] ?? 'folder name'

  const stack: string[] = []
  const add = (s: string, when: boolean) => {
    if (when && !stack.includes(s)) stack.push(s)
  }
  add('php', php.length > 0 || f.files['composer.json'] !== undefined || wp || type === 'laravel-app')
  add('composer', f.files['composer.json'] !== undefined)
  add('wordpress', wp)
  add('woocommerce', WOO.test(plugin?.text ?? '') || Object.keys(requires).some(k => k.startsWith('woocommerce/')))
  const template = field(f.files['style.css'], TEMPLATE)
  if (type === 'wordpress-theme' && template !== undefined) add(template.toLowerCase(), true)
  add('laravel', type === 'laravel-app')
  add('node', pkgRaw !== undefined)
  for (const d of ['typescript', 'react', 'vue', 'next', 'vite']) add(d, Object.prototype.hasOwnProperty.call(deps, d))
  add('typescript', has('tsconfig.json'))

  const visible = f.names.filter(n => !n.startsWith('.'))
  const start = visible.length > 0 ? 'adopted' : 'new'
  ev.start = visible.length > 0 ? `found ${visible.slice(0, 3).join(', ')}${visible.length > 3 ? ' and more' : ''}` : 'the folder holds no files yet'

  const remote = f.remote === undefined || f.remote.trim() === '' ? undefined : normRemote(f.remote)
  const gitRoot = has('.git')
  if (remote !== undefined) ev.remote = gitRoot ? '.git/config' : "a parent folder's git config"
  ev.public = remote === undefined ? 'no git remote' : 'visibility is not checked offline'

  const stable = STABLE.exec(f.files['readme.txt'] ?? '')?.[1]
  const npm = pkgName !== undefined && typeof pkg.version === 'string' && pkg.version !== '' && pkg.private !== true
  const [distribution, distWhy]: [Distribution, string] =
    stable !== undefined ? ['wporg', `readme.txt Stable tag ${stable}`]
      : type === 'node-app' && npm ? ['npm', `package.json ${pkgName}@${String(pkg.version)}, not private`]
        : type === 'node-app' ? ['private', pkg.private === true ? 'package.json private' : 'package.json has no name or version to publish']
          : type === 'wordpress-site' || type === 'laravel-app' || type === 'static-site' ? ['private', 'a site or app is not shipped as a package']
            : ['unknown', f.files['readme.txt'] === undefined ? 'no readme.txt' : 'no Stable tag in readme.txt']
  ev.distribution = distWhy

  const trackers = Array.isArray(f.global.trackers) ? f.global.trackers.map(obj) : []
  const tracker = trackers.find(t => typeof t.name === 'string' && Array.isArray(t.paths) && t.paths.some(p => typeof p === 'string' && p.trim() !== '' && within(dir, p)))?.name as string | undefined

  const entries = registryEntries(f.registry)
  const holder = entries.filter(p => within(dir, p.path)).sort((a, b) => b.path.length - a.path.length)[0]
  const registered = holder !== undefined && key(holder.path) === key(dir) ? holder : undefined
  const inside = registered === undefined ? holder : undefined

  const choice = resolveMode(f.global, { remote, dir })
  if (choice.mode !== undefined) ev.mode = { remote: 'by git remote', path: 'by folder', default: 'the default mode', none: '' }[choice.source]

  const packs = (wp ? ['wordpress'] : type === 'laravel-app' ? ['laravel'] : []).filter(p => f.packs.includes(p))
  const agents = f.files['AGENTS.md']
  const url = WP_URL.exec(f.files['wp-config.php'] ?? '')
  if (url) ev.live = `wp-config.php ${url[1]}`

  return {
    dir, type, name, stack, start, gitRoot, distribution,
    ...(remote === undefined ? {} : { remote }),
    public: remote === undefined ? 'no' : 'unknown',
    ...(tracker === undefined ? {} : { tracker }),
    ...(registered === undefined ? {} : { registered }),
    ...(inside === undefined ? {} : { inside }),
    ...(choice.mode === undefined ? {} : { mode: choice.mode.name }),
    modeSource: choice.source,
    packs,
    agentsPacks: agents === undefined ? [] : parseLayer(agents, 'repo:AGENTS.md', 'repo').packs,
    ...(f.files['.lean-project-setup'] === undefined ? {} : { marker: f.files['.lean-project-setup'].trim() }),
    ...(url?.[2] === undefined ? {} : { live: url[2] }),
    evidence: ev,
    problems: choice.problems,
  }
}

// ---- The questions detection could not answer, shaped for AskUserQuestion cards: the recommended option first.

export type Option = { label: string; description: string }
export type Question = { id: 'mode' | 'type' | 'distribution' | 'public' | 'audience' | 'live' | 'staging'; header: string; question: string; options: Option[] }

const SCOPE_TEXT: Record<Scope, string> = { on: 'outside models read and code', read: 'outside models read only', local: 'local models only', off: 'Claude models only' }
const rec = (text: string) => `Recommended. ${text}`

export function questions(d: Detection, f: Pick<Facts, 'global' | 'packs'>): Question[] {
  const out: Question[] = []
  const ask = (id: Question['id'], header: string, question: string, options: Option[]) => out.push({ id, header, question, options })

  const names = modeNames(f.global.modes)
  const first = d.mode ?? (names.includes(DEFAULT_MODE) ? DEFAULT_MODE : (names[0] ?? DEFAULT_MODE))
  const scope = (n: string) => {
    const m = buildMode(n, f.global.modes)?.mode
    return m === undefined ? n : SCOPE_TEXT[m.scope]
  }
  ask('mode', 'Mode', `Which mode should ${d.name} use?`, [first, ...names.filter(n => n !== first)].slice(0, 4).map((n, i) => ({
    label: n,
    description: i > 0 ? scope(n) : rec(d.mode !== undefined ? `Found: ${n} applies now (${d.evidence.mode}); ${scope(n)}` : `Nothing maps this folder yet; ${scope(n)}`),
  })))

  const wpPack = f.packs.includes('wordpress') ? '; adds the wordpress pack' : ''
  if (d.type === 'other') {
    ask('type', 'Type', `What kind of project is ${d.name}?`, [
      { label: 'other', description: rec(`Found: ${d.evidence.type}`) },
      { label: 'wordpress-plugin', description: `a WordPress plugin${wpPack}` },
      { label: 'wordpress-site', description: `a WordPress site${wpPack}` },
      { label: 'node-app', description: 'a Node app or package' },
    ])
  }
  if (d.distribution === 'unknown') {
    const wp = d.type.startsWith('wordpress')
    ask('distribution', 'Distribution', `How does ${d.name} reach its users?`, [
      { label: 'private', description: rec(`Found: ${d.evidence.distribution}; a private zip or install for clients or internal use`) },
      { label: wp ? 'wporg' : 'public', description: wp ? 'on WordPress.org (needs readme.txt with a Stable tag)' : 'published for anyone' },
      { label: 'paid', description: 'a paid add-on or product' },
    ])
  }
  if (d.public === 'unknown') {
    const pack = f.packs.includes('public-repo') ? '; adds the public-repo pack' : ''
    const options = [{ label: 'private', description: 'only invited people can read the repo' }, { label: 'public', description: `anyone can read the repo${pack}` }]
    if (d.distribution === 'wporg' || d.distribution === 'npm') options.reverse()
    options[0] = { label: options[0]!.label, description: rec(`Found: ${d.remote}, ${d.evidence.public}; ${options[0]!.description}`) }
    ask('public', 'Repo', `Is the repository ${d.remote} public?`, options)
  }
  if (d.distribution === 'private') {
    const site = d.type === 'wordpress-site' || d.type === 'static-site'
    const options = [{ label: 'clients', description: 'built for your clients' }, { label: 'internal', description: 'only you or your team use it' }, { label: 'public', description: 'anyone can use it, for example a public site or service' }]
    if (!site) options.reverse()
    options[0] = { label: options[0]!.label, description: rec(`Found: ${d.evidence.distribution}; ${options[0]!.description}`) }
    ask('audience', 'Audience', `Who is ${d.name} for?`, options)
  }
  if (d.type === 'wordpress-site') {
    ask('live', 'Live host', `Which host serves the public ${d.name} site?`, d.live !== undefined
      ? [{ label: d.live, description: rec(`Found: ${d.evidence.live}`) }, { label: 'not live', description: 'the site is not public yet' }]
      : [{ label: 'not live', description: rec('Found: no WP_HOME or WP_SITEURL in wp-config.php; type the host under Other if it is live') }, { label: 'this folder', description: 'this folder is the live site' }])
    ask('staging', 'Staging', `Is there a staging copy of ${d.name}?`, [
      { label: 'none', description: rec('Found: nothing names a staging host; type its host under Other if there is one') },
      { label: 'this folder', description: 'this folder is the staging copy' },
    ])
  }
  return out.slice(0, 5)
}

// ---- The setup plan: what registration changes. Existing entries, rows, lines and files are kept (D14: never overwrite).

export type Answers = { mode?: string; packs?: string[]; name?: string }
export type Plan = { error?: string; mode?: string; changes: string[]; notes: string[]; global?: Record<string, unknown>; registry?: unknown[]; agents?: string; marker?: string }

// shortcut: a packs line inside a fenced code block counts as the line to merge into; parseLayer ignores it there
const PACKS_LINE = /^([ \t]*[-*]?[ \t]*)lean-gate packs:[^\r\n]*/im

// AGENTS.md with the packs line set to `packs`: the first line outside the generated block is replaced, else one is added before
// the block or at the end. The block itself is never touched.
export function withPacks(text: string | undefined, packs: string[]): string {
  const line = `lean-gate packs: ${packs.join(', ')}`
  if (text === undefined) return `${line}\n`
  const eol = text.includes('\r\n') ? '\r\n' : '\n'
  const s = text.indexOf(BLOCK_START)
  const e = text.indexOf(BLOCK_END)
  const [head, block, tail] = s >= 0 && e > s ? [text.slice(0, s), text.slice(s, e + BLOCK_END.length), text.slice(e + BLOCK_END.length)] : [text, '', '']
  const put = (_all: string, pre: string) => pre + line
  if (PACKS_LINE.test(head)) return head.replace(PACKS_LINE, put) + block + tail
  if (PACKS_LINE.test(tail)) return head + block + tail.replace(PACKS_LINE, put)
  const sep = (t: string) => (t === '' || t.endsWith('\n') ? '' : eol)
  if (block !== '') return `${head}${sep(head)}${line}${eol}${eol}${block}${tail}`
  return `${text}${sep(text)}${text.trim() === '' ? '' : eol}${line}${eol}`
}

export function setupPlan(f: Facts, a: Answers, today: string): Plan {
  const d = detect(f)
  const changes: string[] = []
  const notes: string[] = []
  const fail = (error: string): Plan => ({ error, changes: [], notes: [] })

  const list = registryList(f.registry)
  if (list === undefined) return fail('lean-projects.json is not a JSON list; fix it by hand first')
  const name = (a.name ?? d.name).trim()
  if (name === '' || name.length > 80 || /[\r\n]/.test(name)) return fail('a project name is 1 to 80 characters on one line')
  const names = modeNames(f.global.modes)
  const mode = a.mode === undefined ? (d.mode ?? DEFAULT_MODE) : names.find(n => n.toLowerCase() === a.mode?.toLowerCase())
  if (mode === undefined) return fail(`unknown mode ${a.mode} (${names.join(', ')})`)
  const packs = a.packs ?? d.packs
  const missing = packs.filter(p => !f.packs.includes(p))
  if (missing.length > 0) return fail(`unknown pack ${missing.join(', ')} (have: ${f.packs.join(', ') || 'none'})`)

  let registry: unknown[] | undefined
  const same = list.map(obj).find(o => typeof o.path === 'string' && key(o.path) === key(d.dir))
  if (same !== undefined) notes.push(`already registered as ${String(same.name)}`)
  else {
    if (list.some(o => typeof obj(o).name === 'string' && String(obj(o).name).toLowerCase() === name.toLowerCase())) notes.push(`another folder is also named ${name}; pass --name to tell them apart`)
    registry = [...list, { name, path: d.dir, aliases: [] }]
    changes.push(`register ${name} at ${d.dir} in ${f.vault === undefined ? 'lean-projects.json' : 'PROJECTS.md'}`)
  }

  let global: Record<string, unknown> | undefined
  if (mode === d.mode) notes.push(`mode ${mode} already applies (${d.evidence.mode})`)
  else {
    const byRemote = d.remote !== undefined && d.gitRoot
    const where = byRemote ? (d.remote as string) : d.dir
    const rows = f.global.folder_modes
    const old = folderModes(rows).find(r => (byRemote ? r.remote !== undefined && normRemote(r.remote) === where : r.path !== undefined && key(r.path) === key(where)))
    if (rows !== undefined && !Array.isArray(rows)) notes.push('folder_modes is not a list, so no mode row was added')
    else if (old !== undefined) notes.push(`folder_modes already maps ${where} to ${old.mode}; change it with lean-gate mode use ${mode} ${byRemote ? '--remote' : `--path ${where}`}`)
    else {
      global = { ...f.global, folder_modes: [...((rows as unknown[] | undefined) ?? []), byRemote ? { remote: where, mode } : { path: where, mode }] }
      changes.push(`map ${where} to mode ${mode} in the mode settings (by ${byRemote ? 'git remote' : 'folder'})`)
    }
  }

  const merged = [...d.agentsPacks, ...packs.filter(p => !d.agentsPacks.includes(p))]
  let agents: string | undefined
  if (merged.length > d.agentsPacks.length) {
    agents = withPacks(f.files['AGENTS.md'], merged)
    changes.push(`${f.files['AGENTS.md'] === undefined ? 'create' : 'update'} AGENTS.md: lean-gate packs: ${merged.join(', ')}`)
  }
  const kept = d.agentsPacks.filter(p => !packs.includes(p))
  if (a.packs !== undefined && kept.length > 0) notes.push(`AGENTS.md keeps its packs ${kept.join(', ')}; remove them by hand if they no longer apply`)

  let marker: string | undefined
  if (d.marker !== undefined) notes.push(`.lean-project-setup kept: ${d.marker || '(empty)'}`)
  else {
    marker = `${today} ${d.start}\n`
    changes.push(`write .lean-project-setup: ${today} ${d.start}`)
  }
  return { mode, changes, notes, ...(global === undefined ? {} : { global }), ...(registry === undefined ? {} : { registry }), ...(agents === undefined ? {} : { agents }), ...(marker === undefined ? {} : { marker }) }
}

// ---- Text output for the CLI.

const listed = (xs: string[]) => (xs.length > 0 ? xs.join(', ') : 'none')
// eslint-disable-next-line security/detect-object-injection -- security-ok: k is one of the fixed evidence names
const why = (d: Detection, k: string) => (d.evidence[k] ? ` (${d.evidence[k]})` : '')
const registeredText = (d: Detection) => (d.registered !== undefined ? `yes, as ${d.registered.name} (${d.registered.path})`
  : d.inside !== undefined ? `no; inside ${d.inside.name} (${d.inside.path}): register this folder on its own with lean-gate project setup` : 'no')
const modeNow = (d: Detection) => (d.mode === undefined ? 'none (nothing maps this folder, and there is no default mode)' : `${d.mode}${why(d, 'mode')}`)

export function detectionLines(d: Detection, qs: Question[]): string[] {
  const out = [
    `folder: ${d.dir}`,
    `type: ${d.type}${why(d, 'type')}`,
    `name: ${d.name}${why(d, 'name')}`,
    `stack: ${listed(d.stack)}`,
    `start: ${d.start} (${d.evidence.start})`,
    `remote: ${d.remote === undefined ? 'none' : `${d.remote}${why(d, 'remote')}`}; public: ${d.public} (${d.evidence.public})`,
    `distribution: ${d.distribution}${why(d, 'distribution')}`,
    `tracker: ${d.tracker ?? 'none'}`,
    `registered: ${registeredText(d)}`,
    `mode now: ${modeNow(d)}`,
    `packs: suggested ${listed(d.packs)}; in AGENTS.md ${listed(d.agentsPacks)}`,
    `marker: ${d.marker === undefined ? 'none' : d.marker || '(empty)'}`,
    ...d.problems.map(p => `problem: ${p}`),
  ]
  if (d.live !== undefined) out.splice(7, 0, `live: ${d.live}${why(d, 'live')}`)
  out.push(qs.length === 0 ? 'questions: none' : 'questions:')
  qs.forEach((q, i) => {
    out.push(`${i + 1}. [${q.header}] ${q.question}`)
    for (const o of q.options) out.push(`   - ${o.label}: ${o.description}`)
  })
  return out
}

export const statusLines = (d: Detection): string[] => [
  `folder: ${d.dir}`,
  `registered: ${registeredText(d)}`,
  `mode: ${modeNow(d)}`,
  `packs: ${listed(d.agentsPacks)}${d.agentsPacks.length > 0 ? ' (AGENTS.md)' : ''}`,
  `marker: ${d.marker === undefined ? 'none' : d.marker || '(empty)'}`,
  ...d.problems.map(p => `problem: ${p}`),
]
