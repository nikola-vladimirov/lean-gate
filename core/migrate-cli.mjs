// lean-gate 3.0 migration (D52, D54, D56): the dry-run report, --apply (backup, then convert) and --undo. The plan itself is
// pure (core/migrate.ts); this file only reads, backs up and writes.
/* eslint-disable security/detect-non-literal-fs-filename, security/detect-object-injection -- security-ok: the paths are the owner's own settings, memory and project files; keys come from this command's options and those files */
import * as fs from 'node:fs'
import * as path from 'node:path'
import * as os from 'node:os'
import { execFileSync } from 'node:child_process'
import * as M from './dist/migrate.js'
import { projectRegistry } from './shell-helpers.mjs'

const slash = p => p.replace(/\\/g, '/')
const join = (...parts) => slash(path.join(...parts))
const read = file => {
  try {
    return fs.readFileSync(file, 'utf8')
  } catch {
    return undefined
  }
}
const isDir = folder => {
  try {
    return fs.statSync(folder).isDirectory()
  } catch {
    return false
  }
}
const message = error => error && typeof error.message === 'string' ? error.message : String(error)

function key(name) {
  return name.toLowerCase().replace(/[^a-z0-9._-]/g, '-').replace(/^[-.]+/, '').replace(/-+$/, '')
}

function timestamps(now) {
  const pad = n => String(n).padStart(2, '0')
  const year = String(now.getFullYear()).padStart(4, '0')
  const month = pad(now.getMonth() + 1)
  const day = pad(now.getDate())
  return {
    date: `${year}-${month}-${day}`,
    stamp: `${year}${month}${day}-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`,
  }
}

function parseArgs(args) {
  let mode = 'dry'
  let workspace
  for (let i = 0; i < args.length; i++) {
    const arg = args[i]
    if (arg === '--workspace') {
      if (workspace !== undefined || i + 1 >= args.length || args[i + 1].startsWith('--')) return undefined
      workspace = args[++i]
    } else if (arg === '--apply' || arg === '--undo') {
      if (mode !== 'dry') return undefined
      mode = arg === '--apply' ? 'apply' : 'undo'
    } else {
      return undefined
    }
  }
  return { mode, workspace }
}

function projectFolder() {
  try {
    const top = execFileSync('git', ['rev-parse', '--show-toplevel'], {
      cwd: process.cwd(),
      encoding: 'utf8',
      stdio: 'pipe',
    }).trim()
    return slash(top || process.cwd())
  } catch {
    return slash(process.cwd())
  }
}

function findClaudeMd(workspace) {
  if (workspace !== undefined) {
    const file = slash(path.resolve(workspace, 'CLAUDE.md'))
    const text = read(file)
    return text === undefined ? undefined : { path: file, text }
  }
  const folders = []
  for (let folder = projectFolder(); ; folder = slash(path.dirname(folder))) {
    folders.push(folder)
    if (path.dirname(folder) === folder) break
  }
  for (const folder of folders.reverse()) {
    const file = join(folder, 'CLAUDE.md')
    const text = read(file)
    if (text !== undefined && M.standingSection(text) !== undefined) return { path: file, text }
  }
  return undefined
}

function matchingFiles(folder, test) {
  const scan = (dir, prefix) => {
    let entries
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true })
    } catch {
      return []
    }
    return entries
      .filter(entry => entry.isFile() && test(entry.name))
      .map(entry => `${prefix}${entry.name}`)
      .sort()
  }
  return [...scan(folder, ''), ...scan(join(folder, 'docs'), 'docs/')]
}

function gatherMemory(memoryRoot, registry) {
  let folders
  try {
    folders = fs.readdirSync(memoryRoot, { withFileTypes: true })
      .filter(entry => entry.isDirectory())
      .map(entry => entry.name)
      .sort()
  } catch {
    return []
  }
  const memory = []
  for (const folder of folders) {
    const notes = read(join(memoryRoot, folder, 'notes.md'))
    if (notes === undefined) continue
    const links = [...new Set((read(join(memoryRoot, folder, 'links')) ?? '')
      .split('\n').map(line => line.trim()).filter(Boolean))]
    // A registry entry by its name, its folder or an old name of it (5.0: the rows of PROJECTS.md keep those as aliases).
    const found = registry.find(entry => [entry.name, path.basename(entry.path), ...entry.aliases].some(n => key(n) === folder))
    let projectPath
    if (found) {
      const candidate = slash(found.path).replace(/\/+$/, '')
      if (isDir(candidate)) projectPath = candidate
    }
    let plans = []
    let states = []
    let planText
    let stateText
    if (projectPath !== undefined) {
      plans = matchingFiles(projectPath, M.isPlanName)
      states = matchingFiles(projectPath, M.isStateName)
      const planFile = M.pickFile(plans, M.PLAN_PREFERRED).file
      const stateFile = M.pickFile(states, M.STATE_PREFERRED).file
      if (planFile !== undefined) planText = read(join(projectPath, planFile))
      if (stateFile !== undefined) stateText = read(join(projectPath, stateFile))
    }
    memory.push({ key: folder, notes, links, path: projectPath, plans, states, planText, stateText })
  }
  return memory
}

function compareBytes(source, destination) {
  if (!fs.readFileSync(source).equals(fs.readFileSync(destination))) {
    throw new Error(`backup differs for ${source}`)
  }
}

function copyVerified(source, destination) {
  fs.mkdirSync(slash(path.dirname(destination)), { recursive: true })
  fs.copyFileSync(source, destination)
  compareBytes(source, destination)
}

function verifyTree(source, destination) {
  if (!fs.statSync(source).isDirectory()) {
    compareBytes(source, destination)
    return
  }
  for (const name of fs.readdirSync(source)) {
    verifyTree(join(source, name), join(destination, name))
  }
}

function applyMigration(plan, paths, date) {
  const stamp = timestamps(new Date()).stamp
  const folder = join(paths.backupRoot, stamp)
  const targets = [...new Set([
    ...plan.writes.map(write => write.path),
    ...plan.appendArchive.map(archive => archive.path),
  ])]
  try {
    fs.mkdirSync(join(folder, 'files'), { recursive: true })
    const entries = targets.map((target, n) => ({
      path: target,
      backup: fs.existsSync(target) ? `files/${n}` : null,
    }))
    for (const entry of entries) {
      if (entry.backup !== null) copyVerified(entry.path, join(folder, entry.backup))
    }
    const extras = [
      join(paths.claudeDir, 'lean-gate.json'),
      paths.registry,
      join(paths.pluginData, 'LESSONS.md'),
      join(paths.pluginData, 'LESSONS-ARCHIVE.md'),
    ]
    for (const extra of extras) {
      if (fs.existsSync(extra)) copyVerified(extra, join(folder, 'extra', path.basename(extra)))
    }
    if (fs.existsSync(paths.memoryRoot)) {
      const destination = join(folder, 'memory-tree')
      fs.cpSync(paths.memoryRoot, destination, { recursive: true })
      verifyTree(paths.memoryRoot, destination)
    }
    fs.writeFileSync(
      join(folder, 'manifest.json'),
      `${JSON.stringify({ stamp, date, entries }, null, 2)}\n`,
      'utf8',
    )
  } catch (error) {
    console.log(`lean-gate: backup failed (${message(error)}); nothing was changed`)
    process.exitCode = 2
    return
  }
  try {
    for (const write of plan.writes) {
      fs.mkdirSync(slash(path.dirname(write.path)), { recursive: true })
      const temporary = `${write.path}.lean-gate-tmp`
      fs.writeFileSync(temporary, write.text, 'utf8')
      fs.renameSync(temporary, write.path)
    }
    for (const archive of plan.appendArchive) {
      fs.mkdirSync(slash(path.dirname(archive.path)), { recursive: true })
      let prefix = ''
      if (fs.existsSync(archive.path)) {
        const previous = fs.readFileSync(archive.path)
        if (previous.length > 0 && previous[previous.length - 1] !== 10) prefix = '\n'
      }
      fs.appendFileSync(archive.path, `${prefix}${archive.lines.join('\n')}\n`, 'utf8')
    }
    fs.writeFileSync(paths.marker, stamp, 'utf8')
  } catch (error) {
    console.log(`lean-gate: migration stopped (${message(error)}); run lean-gate migrate --undo to restore`)
    process.exitCode = 2
    return
  }
  console.log(`migrated: ${plan.writes.length} files written, ${plan.appendArchive.length} archives appended; backup in ${folder}; lean-gate migrate --undo restores.`)
}

function undoMigration(paths) {
  let names
  try {
    names = fs.readdirSync(paths.backupRoot, { withFileTypes: true })
      .filter(entry => entry.isDirectory())
      .map(entry => entry.name)
  } catch {
    names = []
  }
  const folder = names.sort().reverse()
    .map(name => join(paths.backupRoot, name))
    .find(candidate => fs.existsSync(join(candidate, 'manifest.json')))
  if (!folder) {
    console.log('nothing to undo')
    return
  }
  const manifestPath = join(folder, 'manifest.json')
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'))
  for (const [n, entry] of manifest.entries.entries()) {
    if (entry.backup !== null) {
      fs.mkdirSync(slash(path.dirname(entry.path)), { recursive: true })
      // Edits made after the migration are kept beside the backup before the old text comes back.
      if (fs.existsSync(entry.path)) {
        fs.mkdirSync(join(folder, 'undo-replaced'), { recursive: true })
        fs.copyFileSync(entry.path, join(folder, 'undo-replaced', String(n)))
      }
      fs.copyFileSync(join(folder, entry.backup), entry.path)
      console.log(`restored ${entry.path}`)
    } else if (fs.existsSync(entry.path)) {
      const created = join(folder, 'created', String(n))
      fs.mkdirSync(slash(path.dirname(created)), { recursive: true })
      fs.renameSync(entry.path, created)
      console.log(`moved ${entry.path} to ${created}`)
    }
  }
  if (fs.existsSync(paths.marker)) fs.renameSync(paths.marker, join(folder, 'migrated-3.0'))
  fs.renameSync(manifestPath, join(folder, 'manifest-undone.json'))
  console.log(`undone from ${folder}`)
}

export async function runMigrate(args) {
  const options = parseArgs(args)
  if (!options) {
    console.error('usage: lean-gate migrate [--apply | --undo] [--workspace <dir>]')
    process.exitCode = 2
    return
  }

  const home = slash(os.homedir())
  const claudeDir = slash(process.env.CLAUDE_CONFIG_DIR || path.join(home, '.claude'))
  const lgDir = join(claudeDir, 'lean-gate')
  const memoryRoot = slash(process.env.LEAN_MEMORY || path.join(home, '.claude', 'lean-gate', 'memory'))
  const layerPath = join(lgDir, 'rules', 'workspace.md')
  const homePrefix = home.replace(/\/+$/, '')
  const comparedLayer = process.platform === 'win32' ? layerPath.toLowerCase() : layerPath
  const comparedHome = process.platform === 'win32' ? homePrefix.toLowerCase() : homePrefix
  const importPath = comparedLayer.startsWith(comparedHome)
    ? `~${layerPath.slice(homePrefix.length)}`
    : layerPath
  const paths = {
    claudeDir,
    memoryRoot,
    registry: join(claudeDir, 'lean-projects.json'),
    pluginData: slash(process.env.CLAUDE_PLUGIN_DATA || path.join(claudeDir, 'plugins', 'data', 'lean-gate-lean-gate')),
    marker: join(lgDir, 'migrated-3.0'),
    backupRoot: join(lgDir, 'migrate-backup'),
  }

  if (options.mode === 'undo') {
    undoMigration(paths)
    return
  }
  if (fs.existsSync(paths.marker)) {
    if (options.mode === 'apply') {
      console.log('Already migrated; run lean-gate migrate --undo first.')
      process.exitCode = 1
    } else {
      console.log(`Already migrated (backup ${(read(paths.marker) ?? '').trim()}); lean-gate migrate --undo restores.`)
    }
    return
  }

  const { date } = timestamps(new Date())
  const plan = M.planMigration({
    date,
    claudeMd: findClaudeMd(options.workspace),
    layerPath,
    importPath,
    layerExists: fs.existsSync(layerPath),
    memory: gatherMemory(memoryRoot, projectRegistry(options.workspace).projects),
    memoryRoot,
  })

  if (options.mode === 'apply') {
    applyMigration(plan, paths, date)
    return
  }
  for (const line of plan.report) console.log(line)
  for (const write of plan.writes) console.log(`  write ${write.path} (${write.why})`)
  for (const archive of plan.appendArchive) console.log(`  append ${archive.lines.length} lines to ${archive.path}`)
  console.log('Dry run: nothing written. lean-gate migrate --apply backs up every file, then converts.')
}
