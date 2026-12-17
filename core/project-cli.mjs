import * as fs from 'node:fs'
import * as path from 'node:path'
import * as os from 'node:os'
import { Buffer } from 'node:buffer'
import { parseArgs } from 'node:util'
import { fileURLToPath } from 'node:url'
import * as P from './dist/project.js'
import { findRemote } from './dist/modes.js'
import { PACK_NAME } from './dist/rules.js'
import { globalWithLean, leanShadow } from './vault-cli.mjs'

const slash = p => p.replace(/\\/g, '/')
const join = (...parts) => slash(path.join(...parts))
const pluginRoot = join(path.dirname(fileURLToPath(import.meta.url)), '..')
const isObject = value => typeof value === 'object' && value !== null && !Array.isArray(value)
const stat = file => {
  try {
    return fs.statSync(file)
  } catch {
    return undefined
  }
}
const read = file => (stat(file)?.isFile() ? fs.readFileSync(file, 'utf8') : undefined)
// The first 8 KB, as WordPress reads plugin headers; a big PHP file is never read whole.
function head(file) {
  const fd = fs.openSync(file, 'r')
  try {
    const buf = Buffer.alloc(8192)
    return buf.toString('utf8', 0, fs.readSync(fd, buf, 0, buf.length, 0))
  } finally {
    fs.closeSync(fd)
  }
}

const pad = n => String(n).padStart(2, '0')
const stamp = now => `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`
const today = () => { const now = new Date(); return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}` }

const USAGE = [
  'lean-gate project detect [--json] [--path <folder>]',
  'lean-gate project setup [--path <folder>] [--mode <name>] [--packs a,b|none] [--name <n>] [--yes]',
  'lean-gate project status [--path <folder>]',
]
function usage(message) {
  if (message !== undefined) console.error(message)
  for (const line of USAGE) console.error(line)
  process.exitCode = 2
}

function claudePaths() {
  const claudeDir = slash(process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude'))
  return {
    globalFile: join(claudeDir, 'lean-gate.json'),
    registry: join(claudeDir, 'lean-projects.json'),
    backups: join(claudeDir, 'lean-gate', 'backups'),
    userPacks: join(claudeDir, 'lean-gate', 'rules', 'packs'),
  }
}

const packNames = dir => (stat(dir)?.isDirectory() ? fs.readdirSync(dir) : [])
  .filter(n => /\.md$/i.test(n)).map(n => n.slice(0, -3).toLowerCase()).filter(n => PACK_NAME.test(n))

// The global file must be a JSON object to be read or rewritten; a broken one is fixed by hand first.
function loadGlobal(file) {
  const raw = read(file)
  if (raw === undefined) return {}
  try {
    const value = JSON.parse(raw)
    if (isObject(value)) return value
  } catch {
    // reported below
  }
  console.error('lean-gate.json is not a JSON object; fix it by hand first')
  process.exitCode = 1
  return undefined
}

const WANTED = ['composer.json', 'package.json', 'style.css', 'wp-config.php', 'AGENTS.md', '.lean-project-setup']

async function gather(dir, paths) {
  const global = loadGlobal(paths.globalFile)
  if (global === undefined) return undefined
  const names = fs.readdirSync(dir)
  const files = {}
  for (const name of WANTED) if (stat(join(dir, name))?.isFile()) files[name] = read(join(dir, name))
  // WordPress also accepts README.txt.
  const readme = names.find(n => n.toLowerCase() === 'readme.txt')
  if (readme !== undefined && stat(join(dir, readme))?.isFile()) files['readme.txt'] = read(join(dir, readme))
  for (const name of names.filter(n => /\.php$/i.test(n) && n !== 'wp-config.php').slice(0, 40)) {
    if (stat(join(dir, name))?.isFile()) files[name] = head(join(dir, name))
  }
  return {
    dir,
    names,
    files,
    remote: await findRemote(read, dir),
    registry: read(paths.registry),
    // 4.0 P1: detection sees the settings as lean-gate reads them, `_lean/` first.
    global: globalWithLean(global, dir),
    rawGlobal: global,
    packs: [...new Set([...packNames(join(pluginRoot, 'packs')), ...packNames(paths.userPacks)])].sort(),
  }
}

// A backup of the old file, then a temp file and a rename, as lean-gate mode writes the global file.
function writeFile(file, text, backups) {
  let backup
  if (backups !== undefined && fs.existsSync(file)) {
    fs.mkdirSync(backups, { recursive: true })
    // A second write in the same second gets a -n suffix, so an earlier backup is never overwritten.
    const base = join(backups, `${path.basename(file)}.${stamp(new Date())}`)
    backup = base
    for (let n = 1; fs.existsSync(backup); n++) backup = `${base}-${n}`
    fs.copyFileSync(file, backup)
  }
  fs.mkdirSync(path.dirname(file), { recursive: true })
  const temporary = `${file}.lean-gate-tmp`
  fs.writeFileSync(temporary, text, 'utf8')
  fs.renameSync(temporary, file)
  return backup
}

const quote = s => (/^[\w@%+=:,./-]+$/.test(s) ? s : `"${s.replace(/(["\\$`])/g, '\\$1')}"`)

async function setup(dir, opts) {
  const paths = claudePaths()
  const facts = await gather(dir, paths)
  if (facts === undefined) return
  const packs = opts.packs === undefined ? undefined : opts.packs.trim().toLowerCase() === 'none' ? [] : opts.packs.split(',').map(p => p.trim().toLowerCase()).filter(Boolean)
  const plan = P.setupPlan(facts, { mode: opts.mode, packs, name: opts.name }, today())
  if (plan.error !== undefined) {
    console.error(`lean-gate project setup: ${plan.error}`)
    process.exitCode = 1
    return
  }
  console.log(opts.yes ? 'lean-gate project setup' : 'lean-gate project setup (dry run: nothing is written)')
  console.log(`folder: ${dir}`)
  for (const change of plan.changes) console.log(`will: ${change}`)
  for (const note of plan.notes) console.log(`note: ${note}`)
  if (plan.changes.length === 0) {
    console.log('nothing to change: this folder is set up')
    return
  }
  // A mode row for a folder whose modes live in `_lean/careful.md` goes there, by the owner's hand; nothing is half written.
  // The plan is built on the merged view: only the keys it changes go onto the file as it is.
  const changed = plan.global === undefined ? [] : Object.keys(plan.global).filter(k => JSON.stringify(plan.global[k]) !== JSON.stringify(facts.global[k]))
  if (plan.global !== undefined) plan.global = { ...facts.rawGlobal, ...Object.fromEntries(changed.map(k => [k, plan.global[k]])) }
  const shadow = plan.global === undefined ? undefined : leanShadow(dir, facts.rawGlobal, plan.global)
  if (shadow !== undefined) {
    console.error(`lean-gate project setup: ${shadow}`)
    process.exitCode = 1
    return
  }
  if (!opts.yes) {
    const chosen = packs ?? P.detect(facts).packs
    const args = ['--path', quote(dir), '--mode', plan.mode, '--packs', chosen.length > 0 ? chosen.join(',') : 'none', ...(opts.name === undefined ? [] : ['--name', quote(opts.name)])]
    console.log(`command: lean-gate project setup ${args.join(' ')} --yes`)
    console.log("registration is the owner's: run it yourself or press Register in the panel")
    return
  }
  if (plan.global !== undefined) {
    const backup = writeFile(paths.globalFile, `${JSON.stringify(plan.global, null, 2)}\n`, paths.backups)
    console.log(`wrote ${paths.globalFile}${backup === undefined ? ' (new file)' : ` (backup ${backup})`}`)
  }
  if (plan.registry !== undefined) {
    const backup = writeFile(paths.registry, `${JSON.stringify(plan.registry, null, 2)}\n`, paths.backups)
    console.log(`wrote ${paths.registry}${backup === undefined ? ' (new file)' : ` (backup ${backup})`}`)
  }
  if (plan.agents !== undefined) {
    writeFile(join(dir, 'AGENTS.md'), plan.agents)
    console.log(`wrote ${join(dir, 'AGENTS.md')}`)
  }
  if (plan.marker !== undefined) {
    writeFile(join(dir, '.lean-project-setup'), plan.marker)
    console.log(`wrote ${join(dir, '.lean-project-setup')}`)
  }
  console.log('setup done')
}

const OPTIONS = {
  detect: { json: { type: 'boolean' }, path: { type: 'string' } },
  setup: { path: { type: 'string' }, mode: { type: 'string' }, packs: { type: 'string' }, name: { type: 'string' }, yes: { type: 'boolean' } },
  status: { path: { type: 'string' } },
}

export async function runProject(args = []) {
  process.exitCode = 0
  const [command, ...rest] = args
  if (!Object.prototype.hasOwnProperty.call(OPTIONS, command ?? '')) return usage()
  let opts
  try {
    opts = parseArgs({ args: rest, options: OPTIONS[command], allowPositionals: false, strict: true }).values
  } catch (error) {
    return usage(error instanceof Error ? error.message : undefined)
  }
  const dir = slash(path.resolve(opts.path ?? process.cwd())).replace(/(.)\/+$/, '$1')
  if (!stat(dir)?.isDirectory()) {
    console.error(`lean-gate project: ${dir} is not a folder`)
    process.exitCode = 1
    return
  }
  if (command === 'setup') return setup(dir, opts)
  const facts = await gather(dir, claudePaths())
  if (facts === undefined) return
  const detection = P.detect(facts)
  if (command === 'status') {
    for (const line of P.statusLines(detection)) console.log(line)
    return
  }
  const qs = P.questions(detection, facts)
  if (opts.json) console.log(JSON.stringify({ detection, questions: qs }, null, 2))
  else for (const line of P.detectionLines(detection, qs)) console.log(line)
}
