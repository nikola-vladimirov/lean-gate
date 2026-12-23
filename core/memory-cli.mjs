/* eslint-disable security/detect-non-literal-fs-filename, security/detect-object-injection -- security-ok: the memory notes of the owner's vault or Claude folder; names are checked before they make a path */
import { Buffer } from 'node:buffer'
import * as fs from 'node:fs'
import * as path from 'node:path'
import * as os from 'node:os'
import { fileURLToPath } from 'node:url'
import * as Cmd from './dist/memcmd.js'
import * as Mem from './dist/memory.js'
import * as Mig from './dist/migrate.js'
import { loadLayers } from './dist/rules.js'
import { inRepo } from './dist/vault.js'
import { createIfMissing, die, editFile, findVault, git, homeDir, printLines, readStrict, sessionsDir } from './shell-helpers.mjs'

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

  // Each file is read again when it is written, so what another session or the owner changed meanwhile stays; a plan or state file that
  // is not UTF-8 stops the merge before anything is written, and the notes wait. The archive gets the notes before the inbox loses them.
  const again = change => Mem.mergeNotes({ ...gathered.input, ...change }, localDate(Date.now()))
  for (const target of [result.plan, result.state]) if (target !== undefined) readStrict(join(dir, target.file))
  if (result.archive.length > 0) readStrict(join(root, key, 'notes.md'))
  if (result.plan !== undefined) editFile(join(dir, result.plan.file), planText => again({ planText }).plan?.text)
  if (result.state !== undefined) editFile(join(dir, result.state.file), stateText => again({ stateText }).state?.text)
  // Only when notes moved: a project with no notes must not get a memory folder from a draft archive.
  if (result.archive.length > 0) {
    appendLines(join(root, key, 'notes-archive.md'), result.archive)
    const moved = new Set(result.archived.map(note => note.raw))
    editFile(join(root, key, 'notes.md'), text => text.split('\n').filter(line => !moved.has(line.replace(/\r$/, ''))).join('\n'))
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
  if (read(indexPath) === undefined) return
  const marker = `(${ref})`
  let moved = []
  editFile(indexPath, text => {
    const lines = text.split('\n')
    moved = lines.filter(line => line.includes(marker)).map(line => line.replace(/\r$/, ''))
    return lines.filter(line => !line.includes(marker)).join('\n')
  })
  if (moved.length === 0) return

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

const claudeHome = () => slash(process.env.CLAUDE_CONFIG_DIR || path.join(slash(os.homedir()), '.claude'))

// The memory layers of a folder (D27), as the rule layers name them; none when the layers cannot be read.
async function layerList(dir, claudeDir) {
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
  const { layers: found } = await loadLayers(io, { project: dir, claudeDir, pluginRoot: pluginRoot(), vault: findVault(dir) })
  return Mem.memoryLayers(found)
}

async function layers(dir, claudeDir) {
  for (const layer of await layerList(dir, claudeDir)) {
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
  const claudeDir = claudeHome()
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

// ---- The whole command (4.0 P8, from bin/lib/memory.sh): add, list, recall, forget, link, unlink, index and projects here; merge,
// inbox, done and layers through runMemory above. The pure parts are core/memcmd.ts.

const isDir = file => {
  try {
    return fs.statSync(file).isDirectory()
  } catch {
    return false
  }
}

// D36: $LEAN_MEMORY, else the nearest _lean/notes above this folder (the vault), else the notes of the vault lean-gate.json names
// (a worktree or another folder outside it, 5.0), else ~/.claude/lean-gate/memory. D22: a _lean/ inside a repo came with a clone and
// is skipped, so notes never land in a repo.
function memoryRoot() {
  if (process.env.LEAN_MEMORY) return slash(process.env.LEAN_MEMORY)
  for (let dir = slash(process.cwd()); ; ) {
    if (isDir(`${dir}/_lean/notes`) && !inRepo(dir, fs.existsSync)) return `${dir}/_lean/notes`
    const parent = slash(path.dirname(dir))
    if (parent === dir) break
    dir = parent
  }
  const vault = findVault(process.cwd())
  return vault !== undefined && isDir(`${vault}/_lean/notes`) ? `${vault}/_lean/notes` : `${homeDir()}/.claude/lean-gate/memory`
}

// A line at the end of a file: after a line end when the file has none (the bash append glued it on), made if the file is not there.
function appendText(file, text, encoding) {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  let prefix = ''
  try {
    const size = fs.statSync(file).size
    const fd = size > 0 ? fs.openSync(file, 'r') : undefined
    if (fd !== undefined) {
      try {
        const last = Buffer.alloc(1)
        fs.readSync(fd, last, 0, 1, size - 1)
        if (last[0] !== 10) prefix = '\n'
      } finally {
        fs.closeSync(fd)
      }
    }
  } catch {
    // no file yet
  }
  fs.appendFileSync(file, Buffer.from(prefix + text, encoding))
}

const countIn = folder => Cmd.countNotes(read(`${folder}/notes.md`) ?? '')

const namesOf = folder => {
  try {
    return fs.readdirSync(folder)
  } catch {
    return []
  }
}

const namesIn = folder => namesOf(folder).filter(name => isFile(`${folder}/${name}`))

export async function runMemoryCmd(args) {
  const sub = args[0] ?? ''
  const given = Cmd.memArgs(args.slice(1))
  const cwd = slash(process.cwd())
  const found = git(['rev-parse', '--show-toplevel'], cwd)
  const printed = found.status === 0 ? found.stdout.replace(/\n+$/, '') : ''
  const top = printed === '' ? cwd : slash(printed)
  const folder = top.slice(top.lastIndexOf('/') + 1)
  const keyOf = name => Cmd.memKey(name === '' ? folder : name)
  const root = memoryRoot()
  const key = keyOf(given.project)
  const dir = `${root}/${key}`
  if (key === '') die('memory: no project name (use --project)')

  if (sub === 'add') {
    const text = Cmd.noteText(given.words)
    if (!Cmd.TAGS.includes(given.tag)) die('memory add: tag is decision, state, link or note')
    if (text === '') die('memory add: give the note text')
    const line = Cmd.noteLine(localDate(Date.now()), given.tag, text)
    if (given.layer !== '') {
      // D27: a fact for every project under a group folder, or using a pack, lives at that layer.
      const picked = Cmd.pickLayer(await layerList(top, claudeHome()), given.layer)
      if (picked.layer === undefined) {
        console.error(picked.error)
        die('memory add --layer: see above')
      }
      const home = `${root}/_layers/${picked.layer.key}`
      appendText(`${home}/notes.md`, line, 'utf8')
      console.log(`memory: noted for ${picked.layer.kind} ${picked.layer.name} (${countIn(home)} notes)`)
      return
    }
    appendText(`${dir}/notes.md`, line, 'utf8')
    console.log(`memory: noted for ${key} (${countIn(dir)} notes)`)
    // A decision belongs in the repo's PLAN decision log too: memory is a pointer, the repo is the record.
    if (given.tag === 'decision') {
      const plan = Cmd.planFile(isFile(`${top}/docs/PLAN.md`), namesIn(`${top}/docs`), namesIn(top))
      if (plan !== '') console.log(`Also record it in ${plan}'s decision log: the repo is the source of truth.`)
    }
  } else if (sub === 'list') {
    const text = read(`${dir}/notes.md`)
    if (text === undefined) console.log(`memory: nothing for ${key}`)
    else printLines(Cmd.listLines(text))
  } else if (sub === 'recall') {
    const notes = read(`${dir}/notes.md`)
    const links = read(`${dir}/links`)
    const withNotes = (await layerList(top, claudeHome())).filter(layer => isFile(`${root}/_layers/${layer.key}/notes.md`))
    if (notes === undefined && links === undefined && withNotes.length === 0) {
      console.log(`memory: nothing for ${key}`)
      return
    }
    console.log(`# ${key}`)
    if (notes !== undefined) process.stdout.write(Cmd.tailLines(notes, 20))
    for (const layer of withNotes) {
      console.log(`# ${layer.kind}: ${layer.name}`)
      process.stdout.write(Cmd.tailLines(read(`${root}/_layers/${layer.key}/notes.md`) ?? '', 3))
    }
    for (const name of Cmd.linkNames(links ?? '')) {
      const linked = read(`${root}/${name}/notes.md`)
      if (linked === undefined) continue
      console.log(`# linked: ${name}`)
      process.stdout.write(Cmd.tailLines(linked, 3))
    }
  } else if (sub === 'forget') {
    const n = Cmd.firstWord(given.words)
    if (!/^[0-9]+$/.test(n)) die('memory forget: give the note number (memory list)')
    const file = `${dir}/notes.md`
    // The bytes as they are (latin1 one character each), so a note that is not UTF-8 comes back unchanged.
    let text
    try {
      text = fs.readFileSync(file, 'latin1')
    } catch {
      text = undefined
    }
    if (text === undefined || BigInt(n) < 1n || BigInt(n) > BigInt(text.split('\n').length - 1)) die(`memory forget: no note ${n} for ${key}`)
    const at = Number(n)
    appendText(`${dir}/notes-archive.md`, `${text.split('\n')[at - 1]}\n`, 'latin1')
    editFile(file, current => {
      const parts = current.split('\n')
      parts.splice(at - 1, 1)
      return parts.join('\n')
    }, true)
    console.log(`memory: note ${n} moved to notes-archive.md`)
  } else if (sub === 'link' || sub === 'unlink') {
    console.error('lean-gate: layers replace links (D27): lean-gate memory add "<text>" --layer group|group:<name>|pack:<name>')
    const other = keyOf(Cmd.firstWord(given.words))
    if (other === '' || other === key) die(`memory ${sub}: give another project's name`)
    // A link needs both projects to exist (a mistyped name must not create a folder).
    if (sub === 'link' && !isDir(`${root}/${other}`)) die(`memory link: no memory for ${other} (lean-gate memory projects)`)
    fs.mkdirSync(dir, { recursive: true })
    for (const [from, to] of [[key, other], [other, key]]) {
      if (!isDir(`${root}/${from}`)) continue
      const links = `${root}/${from}/links`
      createIfMissing(links, '')
      editFile(links, text => Cmd.relink(text, to, sub === 'link'), true)
    }
    console.log(`memory: ${key} ${sub}ed ${other}`)
  } else if (sub === 'index') {
    let layerText = ''
    if (isDir(`${root}/_layers`)) {
      const withNotes = (await layerList(top, claudeHome())).filter(layer => isFile(`${root}/_layers/${layer.key}/notes.md`))
      layerText = withNotes.map(layer => `${layer.name} (${countIn(`${root}/_layers/${layer.key}`)})`).join(', ')
    }
    const line = Cmd.indexLine(key, read(`${dir}/notes.md`) ?? '', layerText, read(`${dir}/links`) ?? '')
    if (line !== undefined) console.log(line)
  } else if (sub === 'projects') {
    const names = namesOf(root)
    const rows = names.filter(name => !name.startsWith('.') && name !== '_layers' && isDir(`${root}/${name}`)).map(name => ({ name, count: countIn(`${root}/${name}`) }))
    printLines(Cmd.projectRows(rows))
  } else if (['merge', 'inbox', 'done', 'layers'].includes(sub)) {
    // D26, D27: merge the inbox into the three homes, list or archive what waits, show the layers. Any failure is exit 1.
    process.exitCode = 0
    await runMemory([sub, ...Cmd.restOf(given.words), '--root', root, '--key', key, '--dir', top, '--drafts', sessionsDir()])
    if (process.exitCode) process.exitCode = 1
  } else {
    die('memory: add, list, recall, forget, link, unlink, index, projects, merge, inbox, done or layers')
  }
}
