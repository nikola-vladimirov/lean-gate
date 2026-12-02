import * as fs from 'node:fs'
import * as path from 'node:path'
import * as os from 'node:os'
import { fileURLToPath } from 'node:url'
import * as Mem from './dist/memory.js'
import * as Mig from './dist/migrate.js'
import { loadLayers } from './dist/rules.js'

const slash = p => p.replace(/\\/g, '/')
const join = (...parts) => slash(path.join(...parts))
const read = file => {
  try {
    return fs.readFileSync(file, 'utf8')
  } catch {
    return undefined
  }
}
const isFile = file => {
  try {
    return fs.statSync(file).isFile()
  } catch {
    return false
  }
}
const fileTime = file => {
  try {
    return fs.statSync(file).mtimeMs
  } catch {
    return 0
  }
}

function localDate(time) {
  const date = new Date(time)
  const pad = n => String(n).padStart(2, '0')
  return `${String(date.getFullYear()).padStart(4, '0')}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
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

// `test` keeps the read to the names that can matter (dated drafts): a vault folder's other notes are never read whole.
function inboxFiles(folder, test = () => true) {
  if (folder === undefined) return []
  let names
  try {
    names = fs.readdirSync(folder, { withFileTypes: true })
      .filter(entry => entry.isFile() && test(entry.name))
      .map(entry => entry.name)
      .sort()
  } catch {
    return []
  }
  return names.map(name => {
    const file = join(folder, name)
    return { name, text: read(file) ?? '', mtime: fileTime(file) }
  })
}

function gatherProject(root, key, dir) {
  const plans = matchingFiles(dir, Mig.isPlanName)
  const states = matchingFiles(dir, Mig.isStateName)
  const planFile = Mig.pickFile(plans, Mig.PLAN_PREFERRED).file
  const stateFile = Mig.pickFile(states, Mig.STATE_PREFERRED).file
  const planText = planFile === undefined ? undefined : read(join(dir, planFile))
  const stateText = stateFile === undefined ? undefined : read(join(dir, stateFile))
  const links = (read(join(root, key, 'links')) ?? '')
    .replace(/\r/g, '')
    .split('\n')
    .map(line => line.trim())
    .filter(Boolean)
  return {
    input: {
      key,
      notes: read(join(root, key, 'notes.md')) ?? '',
      path: dir,
      plans,
      states,
      planText,
      stateText,
      links,
    },
    stateFile,
    stateTime: stateFile === undefined ? 0 : fileTime(join(dir, stateFile)),
  }
}

function writeText(file, text) {
  fs.mkdirSync(slash(path.dirname(file)), { recursive: true })
  const temporary = `${file}.lean-gate-tmp`
  fs.writeFileSync(temporary, text, 'utf8')
  fs.renameSync(temporary, file)
}

function appendLines(file, lines) {
  if (lines.length === 0) return
  fs.mkdirSync(slash(path.dirname(file)), { recursive: true })
  let prefix = ''
  if (fs.existsSync(file)) {
    const previous = fs.readFileSync(file)
    if (previous.length > 0 && previous[previous.length - 1] !== 10) prefix = '\n'
  }
  fs.appendFileSync(file, `${prefix}${lines.join('\n')}\n`, 'utf8')
}

function availableArchiveName(folder, name) {
  const extension = path.extname(name)
  const stem = name.slice(0, name.length - extension.length)
  let candidate = name
  for (let n = 2; fs.existsSync(join(folder, candidate)); n++) {
    candidate = `${stem}-${n}${extension}`
  }
  return candidate
}

function moveToArchive(file, folder) {
  fs.mkdirSync(folder, { recursive: true })
  const name = availableArchiveName(folder, path.basename(file))
  fs.renameSync(file, join(folder, name))
}

function parseArgs(args) {
  const command = args[0]
  if (!['merge', 'inbox', 'done', 'layers'].includes(command)) return undefined
  const options = {}
  const positional = []
  for (let i = 1; i < args.length; i++) {
    const arg = args[i]
    if (['--root', '--key', '--dir', '--drafts', '--claude'].includes(arg)) {
      if (i + 1 >= args.length || args[i + 1].startsWith('--')) return undefined
      options[arg.slice(2)] = args[++i]
    } else if (command === 'merge' && (arg === '--apply' || arg === '--quiet')) {
      options[arg.slice(2)] = true
    } else if (command === 'inbox' && arg === '--line') {
      options.line = true
    } else if (command === 'done' && positional.length === 0 && !arg.startsWith('--')) {
      positional.push(arg)
    } else {
      return undefined
    }
  }
  if (command === 'done' && positional.length !== 1) return undefined
  const required = command === 'layers' ? ['dir'] : command === 'done' ? [] : ['root', 'key', 'dir']
  if (required.some(name => options[name] === undefined)) return undefined
  return { command, options, ref: positional[0] }
}

async function merge(options, root, key, dir, drafts, project) {
  const gathered = gatherProject(root, key, dir)
  const result = Mem.mergeNotes(gathered.input, localDate(Date.now()))
  const mergedDrafts = Mem.draftItems(inboxFiles(drafts, Mem.isDraftName), project, gathered.stateTime).merged
  if (result.plan === undefined && result.state === undefined && result.archive.length === 0 && mergedDrafts.length === 0) {
    if (!options.quiet) console.log(`memory: nothing to merge for ${key}`)
    return
  }
  if (!options.apply) {
    for (const line of result.report) console.log(line)
    if (mergedDrafts.length > 0) console.log(`drafts to archive: ${mergedDrafts.length}`)
    console.log('dry run: add --apply to write')
    return
  }

  if (result.plan !== undefined) writeText(join(dir, result.plan.file), result.plan.text)
  if (result.state !== undefined) writeText(join(dir, result.state.file), result.state.text)
  // Only when notes moved: a project with no notes must not get a memory folder from a draft archive.
  if (result.archive.length > 0) {
    const notes = result.notes !== '' && !result.notes.endsWith('\n') ? `${result.notes}\n` : result.notes
    writeText(join(root, key, 'notes.md'), notes)
    appendLines(join(root, key, 'notes-archive.md'), result.archive)
  }
  for (const name of mergedDrafts) {
    moveToArchive(join(drafts, name), join(drafts, 'archive'))
  }

  const decisions = result.toPlan.length
  const states = result.toState === undefined ? 0 : 1
  const archivedNotes = result.archive.length
  const parts = []
  if (decisions > 0) parts.push(`${decisions} decision(s)${result.plan !== undefined ? ' to plan file' : ''}`)
  if (states > 0) parts.push(`${states} state note(s)${result.state !== undefined ? ' to state file' : ''}`)
  const archived = []
  if (archivedNotes > 0) archived.push(`${archivedNotes} note(s)`)
  if (mergedDrafts.length > 0) archived.push(`${mergedDrafts.length} draft(s)`)
  if (archived.length > 0) parts.push(`archived ${archived.join(' and ')}`)
  console.log(`memory: merged ${parts.join(', ')}`)
}

function inbox(options, root, key, dir, drafts, claude, project) {
  const gathered = gatherProject(root, key, dir)
  const result = Mem.mergeNotes(gathered.input, localDate(Date.now()))
  const notesWaiting = result.kept.filter(note => note.tag === 'decision' || note.tag === 'state').length
  const items = [
    ...Mem.draftItems(inboxFiles(drafts, Mem.isDraftName), project, gathered.stateTime).open,
    ...Mem.claudeItems(inboxFiles(claude), gathered.stateTime),
  ]
  if (options.line) {
    const line = Mem.inboxLine(notesWaiting, items, gathered.stateFile)
    if (line !== '') console.log(line)
    return
  }
  if (notesWaiting === 0 && items.length === 0) {
    console.log('memory inbox: empty')
    return
  }
  for (const item of items) {
    console.log(`${item.source} ${item.ref} ${localDate(item.mtime)} ${item.text}`)
  }
  if (notesWaiting > 0) console.log(`notes waiting for a single plan or state file: ${notesWaiting}`)
}

function archiveClaudeIndex(claude, ref) {
  const indexPath = join(claude, 'MEMORY.md')
  const index = read(indexPath)
  if (index === undefined) return
  const marker = `(${ref})`
  const lines = index.replace(/\r/g, '').split('\n')
  const moved = lines.filter(line => line.includes(marker))
  const kept = lines.filter(line => !line.includes(marker))
  if (moved.length === 0) return
  writeText(indexPath, kept.join('\n'))

  const archivePath = join(claude, 'archive', 'MEMORY-archive.md')
  fs.mkdirSync(slash(path.dirname(archivePath)), { recursive: true })
  const previous = read(archivePath)
  const prefix = previous === undefined || previous.length === 0
    ? '# Archived memory index\n'
    : previous.endsWith('\n') ? '' : '\n'
  fs.appendFileSync(archivePath, `${prefix}${moved.join('\n')}\n`, 'utf8')
}

function done(ref, drafts, claude) {
  if (ref === '' || ref.includes('..') || /[\\/]/.test(ref)) {
    console.error('done: give a file name from lean-gate memory inbox')
    process.exitCode = 1
    return
  }
  if (drafts !== undefined && Mem.isDraftName(ref) && isFile(join(drafts, ref))) {
    moveToArchive(join(drafts, ref), join(drafts, 'archive'))
    console.log(`archived ${ref}`)
    return
  }
  if (isFile(join(claude, ref))) {
    const text = read(join(claude, ref)) ?? ''
    if (Mem.memoryType(text) === 'feedback') {
      console.error("done: feedback notes stay where they are: each is a workspace rule's why (D56)")
      process.exitCode = 1
      return
    }
    moveToArchive(join(claude, ref), join(claude, 'archive'))
    archiveClaudeIndex(claude, ref)
    console.log(`archived ${ref}`)
    return
  }
  console.error(`done: ${ref} is not in the inbox`)
  process.exitCode = 1
}

const pluginRoot = () => slash(path.dirname(path.dirname(fileURLToPath(import.meta.url))))

async function layers(dir, claudeDir) {
  const io = {
    read: file => read(file),
    list: folder => {
      try {
        return fs.readdirSync(folder)
      } catch {
        return []
      }
    },
  }
  const { layers: found } = await loadLayers(io, { project: dir, claudeDir, pluginRoot: pluginRoot() })
  for (const layer of Mem.memoryLayers(found)) {
    console.log(`${layer.key}\t${layer.kind}\t${layer.name}`)
  }
}

export async function runMemory(args) {
  const parsed = parseArgs(args)
  if (parsed === undefined) {
    console.error('usage: lean-gate memory merge [--apply] [--quiet] | inbox [--line] | done <ref> | layers')
    process.exitCode = 2
    return
  }
  const { command, options, ref } = parsed
  const home = slash(os.homedir())
  const claudeDir = slash(process.env.CLAUDE_CONFIG_DIR || path.join(home, '.claude'))
  const cwd = slash(process.cwd())
  const claude = options.claude === undefined
    ? join(claudeDir, 'projects', cwd.replace(/[^A-Za-z0-9]/g, '-'), 'memory')
    : slash(options.claude)
  const dir = options.dir === undefined ? undefined : slash(options.dir)
  const drafts = options.drafts === undefined ? undefined : slash(options.drafts)
  const project = path.basename(process.cwd())

  if (command === 'merge') {
    await merge(options, slash(options.root), options.key, dir, drafts, project)
  } else if (command === 'inbox') {
    inbox(options, slash(options.root), options.key, dir, drafts, claude, project)
  } else if (command === 'done') {
    done(ref, drafts, claude)
  } else {
    await layers(dir, claudeDir)
  }
}
