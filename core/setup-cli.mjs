import * as fs from 'node:fs'
import * as path from 'node:path'
import * as os from 'node:os'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import * as S from './dist/setup.js'
import { parseMachine } from './dist/scan.js'
import { globalWithLean, writeSettings } from './vault-cli.mjs'

const slash = p => p.replace(/\\/g, '/')
const join = (...parts) => slash(path.join(...parts))
const resolveFolder = folder => slash(path.resolve(folder ?? process.cwd()))
const cliFile = join(path.dirname(fileURLToPath(import.meta.url)), 'cli.mjs')
const isObject = value => typeof value === 'object' && value !== null && !Array.isArray(value)

const isFile = file => {
  try {
    return fs.statSync(file).isFile()
  } catch {
    return false
  }
}
const read = file => (isFile(file) ? fs.readFileSync(file, 'utf8') : undefined)

const pad = n => String(n).padStart(2, '0')
const stamp = now => `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`
const today = () => { const now = new Date(); return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}` }

function usage(message) {
  if (message !== undefined) console.error(message)
  for (const line of [
    'lean-gate setup [--mode <Lean|Balanced|Quality|Local>] [--tracker none|planka|github|linear] [--path <folder>] [--yes]',
    'lean-gate setup status',
    'lean-gate setup rule-pointers <workspace rules file> [--yes]',
    'lean-gate adapters [--json]',
  ]) console.error(line)
  process.exitCode = 2
}

function claudePaths() {
  const claudeDir = slash(process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude'))
  const leanDir = join(claudeDir, 'lean-gate')
  return {
    globalFile: join(claudeDir, 'lean-gate.json'),
    backups: join(leanDir, 'backups'),
    done: join(leanDir, 'setup-done'),
    machine: join(leanDir, 'machine.json'),
    migrated: join(leanDir, 'migrated-3.0'),
    // The 2.x memory store, where lean-gate migrate and bin/lib/memory.sh look for it.
    memory: slash(process.env.LEAN_MEMORY || path.join(os.homedir(), '.claude', 'lean-gate', 'memory')),
  }
}

const isDir = folder => {
  try {
    return fs.statSync(folder).isDirectory()
  } catch {
    return false
  }
}

// The global file as an object ({} when it does not exist), or undefined after saying why not.
function loadGlobal(paths) {
  const raw = read(paths.globalFile)
  if (raw === undefined) return {}
  let value
  try {
    value = JSON.parse(raw)
  } catch {
    value = undefined
  }
  if (isObject(value)) return value
  console.error('lean-gate.json is not a JSON object; fix it by hand first')
  process.exitCode = 1
  return undefined
}

// A backup of the old file, then a temp file and a rename, as `lean-gate mode` writes it.
function writeGlobal(paths, json) {
  let backup
  if (fs.existsSync(paths.globalFile)) {
    fs.mkdirSync(paths.backups, { recursive: true })
    // A second write in the same second gets a -n suffix, so an earlier backup is never overwritten.
    const base = join(paths.backups, `lean-gate.json.${stamp(new Date())}`)
    backup = base
    for (let n = 1; fs.existsSync(backup); n++) backup = `${base}-${n}`
    fs.copyFileSync(paths.globalFile, backup)
  }
  fs.mkdirSync(path.dirname(paths.globalFile), { recursive: true })
  const temporary = `${paths.globalFile}.lean-gate-tmp`
  fs.writeFileSync(temporary, `${JSON.stringify(json, null, 2)}\n`, 'utf8')
  fs.renameSync(temporary, paths.globalFile)
  return backup
}

function parseSetupArgs(args) {
  const opts = { paths: [], yes: false }
  for (let i = 0; i < args.length; i++) {
    const flag = args[i]
    if (flag === '--yes') {
      opts.yes = true
      continue
    }
    const value = args[i + 1]
    if (!['--mode', '--tracker', '--path'].includes(flag) || value === undefined || value.startsWith('--')) return undefined
    i++
    if (flag === '--mode') opts.mode = value
    else if (flag === '--tracker') opts.tracker = value
    else opts.paths.push(value)
  }
  return opts
}

function showStatus(paths) {
  const file = loadGlobal(paths)
  if (file === undefined) return
  const done = read(paths.done)
  const machine = parseMachine(read(paths.machine))
  const rows = S.setupStatus({
    ...(done === undefined ? {} : { done: done.trim() || 'yes' }),
    // As lean-gate reads them here: `_lean/` first (5.0 E7).
    global: globalWithLean(file, process.cwd()),
    scanned: machine.scanned,
    models: machine.models.length,
    approved: machine.approved.length,
  })
  for (const line of S.statusLines(rows)) console.log(line)
}

// D7: one pointer line per other agent's global rules file, so OpenCode, Codex and Gemini read the owner's workspace rules.
function runRulePointers(args) {
  let yes = false
  const files = []
  for (const a of args) {
    if (a === '--yes') yes = true
    else if (a.startsWith('--')) {
      usage()
      return
    } else files.push(a)
  }
  if (files.length !== 1) {
    usage()
    return
  }
  // A pointer to a file that is not there, or a path that would break the marker line, would mislead every agent: refused.
  if (/[\r\n]/.test(files[0]) || files[0].includes('-->') || !isFile(path.resolve(files[0]))) {
    console.error(`lean-gate setup rule-pointers: ${files[0].replace(/[\r\n]/g, ' ')} is not an existing rules file (or its path holds a line break or -->).`)
    process.exitCode = 1
    return
  }
  const rules = slash(path.resolve(files[0]))
  const line = S.pointerLine(rules)
  const home = os.homedir()
  console.log(yes ? 'lean-gate setup rule-pointers' : 'lean-gate setup rule-pointers (dry run: nothing is written, add --yes to do it)')
  console.log(`workspace rules: ${rules}`)
  const now = new Date()
  for (const f of S.RULE_POINTER_FILES) {
    const file = join(home, f.file)
    const folder = path.dirname(file)
    if (!isDir(folder)) {
      console.log(`${f.id}: skip (agent not installed) ${file}`)
      continue
    }
    let current
    try {
      current = read(file)
    } catch (error) {
      // One file that cannot be read is told, and the other agents still get their pointer.
      console.error(`lean-gate setup rule-pointers: ${f.id}: cannot read ${file}: ${error instanceof Error ? error.message : String(error)}`)
      process.exitCode = 1
      continue
    }
    const next = S.withPointer(current, line)
    if (next === undefined) {
      console.log(`${f.id}: ok ${file}`)
      continue
    }
    console.log(`${f.id}: ${current === undefined ? 'add' : 'update'} ${file}`)
    if (!yes) continue
    try {
      if (current !== undefined) {
        const backup = `${file}.lean-gate-${stamp(now)}.bak`
        fs.copyFileSync(file, backup)
        console.log(`  backup ${backup}`)
      }
      fs.mkdirSync(folder, { recursive: true })
      fs.writeFileSync(file, next, 'utf8')
      console.log(`  wrote ${file}`)
    } catch (error) {
      console.error(`lean-gate setup rule-pointers: ${file}: ${error instanceof Error ? error.message : String(error)}`)
      process.exitCode = 1
    }
  }
}

export async function runSetup(args = []) {
  process.exitCode = 0
  const paths = claudePaths()
  if (args[0] === 'status') {
    if (args.length === 1) showStatus(paths)
    else usage()
    return
  }
  if (args[0] === 'rule-pointers') {
    runRulePointers(args.slice(1))
    return
  }
  const opts = parseSetupArgs(args)
  if (opts === undefined) {
    usage()
    return
  }
  const file = loadGlobal(paths)
  if (file === undefined) return
  // 5.0 E7: the settings as lean-gate reads them here; a change goes where its key lives.
  const current = globalWithLean(file, process.cwd())
  const folders = opts.paths.length > 0 ? opts.paths.map(resolveFolder) : [resolveFolder()]
  const plan = S.planSetup(current, { mode: opts.mode, tracker: opts.tracker, paths: folders })
  if (plan.error !== undefined) {
    usage(plan.error)
    return
  }

  console.log(opts.yes ? 'lean-gate setup' : 'lean-gate setup (dry run: nothing is written, add --yes to do it)')
  console.log(`global file: ${paths.globalFile}`)
  for (const change of plan.changes) console.log(`will: ${change}`)
  if (plan.changes.length === 0) console.log('will: leave the global file as it is')
  console.log('will: run the machine scan (lean-gate scan), so you can approve models after')
  console.log(`will: write ${paths.done}`)
  // A machine with no global file and no 2.x memory never ran 2.x: mark it migrated, or session start would ask for a migration.
  const fresh = !fs.existsSync(paths.globalFile) && !isDir(paths.memory) && !fs.existsSync(paths.migrated)
  if (fresh) console.log(`will: write ${paths.migrated} (no 2.x settings or memory here, nothing to migrate)`)
  for (const note of plan.notes) console.log(`note: ${note}`)
  if (!opts.yes) return

  if (fresh) {
    fs.mkdirSync(path.dirname(paths.migrated), { recursive: true })
    fs.writeFileSync(paths.migrated, `fresh 3.0 setup ${today()}, nothing from 2.x\n`, 'utf8')
  }
  if (plan.changes.length > 0) {
    // What `_lean/` holds is written into its md file, the rest into lean-gate.json (as `lean-gate mode` writes).
    let done
    try {
      done = writeSettings(process.cwd(), file, current, plan.next)
    } catch (error) {
      console.error(`lean-gate setup: ${error.message}`)
      process.exitCode = 1
      return
    }
    for (const written of done.files) console.log(`wrote ${written}`)
    if (JSON.stringify(done.json) !== JSON.stringify(file)) {
      const backup = writeGlobal(paths, done.json)
      console.log(`wrote ${paths.globalFile}${backup === undefined ? ' (new file)' : ` (backup ${backup})`}`)
    }
  }
  try {
    execFileSync(process.execPath, [cliFile, 'scan'], { stdio: 'inherit', env: process.env })
  } catch {
    console.error('lean-gate setup: the scan failed. Run lean-gate scan, then lean-gate setup --yes again.')
    process.exitCode = 1
    return
  }
  fs.mkdirSync(path.dirname(paths.done), { recursive: true })
  fs.writeFileSync(paths.done, `${today()}\n`, 'utf8')
  console.log('setup done')
  console.log('next: lean-gate scan status, then lean-gate scan approve --proposal (or approve models one by one)')
}

const git = (args, cwd) => {
  try {
    return execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 15000 }).trim()
  } catch {
    return undefined
  }
}

// The command's file on the PATH (PATHEXT on Windows), found by looking, never by running it.
function which(command) {
  const dirs = (process.env.PATH ?? '').split(path.delimiter).filter(Boolean)
  const exts = process.platform === 'win32' ? [...(process.env.PATHEXT ?? '.COM;.EXE;.BAT;.CMD').toLowerCase().split(';').filter(Boolean), ''] : ['']
  for (const dir of dirs) {
    for (const ext of exts) {
      const file = path.join(dir, command + ext)
      if (isFile(file)) return slash(file)
    }
  }
  return undefined
}

export async function runAdapters(args = []) {
  process.exitCode = 0
  const json = args.length === 1 && args[0] === '--json'
  if (args.length > 0 && !json) {
    usage()
    return
  }
  const top = git(['rev-parse', '--show-toplevel'], process.cwd())
  const repo = top === undefined || top === '' ? undefined : slash(top)
  const onPath = {}
  for (const app of S.APPS) onPath[app.command] = which(app.command)
  // Claude Code sets CLAUDECODE in its shells; its installer does not always put claude on the PATH.
  if (onPath.claude === undefined && process.env.CLAUDECODE) onPath.claude = 'this session'

  const facts = { onPath, files: {}, hooks: {} }
  if (repo !== undefined) {
    facts.repo = repo
    facts.files = { agents: read(join(repo, 'AGENTS.md')), claude: read(join(repo, 'CLAUDE.md')), gemini: read(join(repo, 'GEMINI.md')) }
    const hooksDir = git(['rev-parse', '--git-path', 'hooks'], repo)
    if (hooksDir !== undefined && hooksDir !== '') {
      const dir = path.resolve(repo, hooksDir)
      facts.hooks = { 'pre-commit': read(path.join(dir, 'pre-commit')), 'pre-push': read(path.join(dir, 'pre-push')) }
    }
  }
  const report = S.adapterReport(facts)
  console.log(json ? JSON.stringify(report, null, 2) : S.adapterLines(report).join('\n'))
}
