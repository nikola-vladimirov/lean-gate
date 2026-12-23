// 4.0 P1, 5.0 F2 (E7): the `_lean/` folder on disk. Its settings are read over lean-gate.json (globalWithLean; a bad line keeps its
// key's last good value), a write of one goes into its file (writeSettings), `lean-gate settings check` gets the bad lines here
// (settingsCheck), and `lean-gate move-to-vault` moves the settings, the standing rules and the project list into the vault
// (migrate-vault.ts), with a backup of every file it changes and --undo.
/* eslint-disable security/detect-non-literal-fs-filename, security/detect-object-injection -- security-ok: the paths are the owner's vault, settings and backups; keys come from fixed lists and the owner's own files */
import * as fs from 'node:fs'
import * as path from 'node:path'
import { execFileSync } from 'node:child_process'
import * as L from './dist/leanfile.js'
import { applyVault, planLines, planVault, readSources, undoVault } from './dist/migrate-vault.js'
import * as V from './dist/vault.js'
import * as G from './dist/stages.js'
import { claudeDir, createIfMissing, editFile, findVault, gateNorm, homeDir, inCredentials, readStrict, registeredProjects, replaceFile } from './shell-helpers.mjs'

export { findVault }

const slash = p => p.replace(/\\/g, '/')
const join = (...parts) => slash(path.join(...parts))
const isObject = v => typeof v === 'object' && v !== null && !Array.isArray(v)
const isDir = p => {
  try {
    return fs.statSync(p).isDirectory()
  } catch {
    return false
  }
}
const read = p => {
  try {
    return fs.readFileSync(p, 'utf8')
  } catch {
    return undefined
  }
}
const parseObject = text => {
  try {
    const v = JSON.parse(text ?? '')
    return isObject(v) ? v : undefined
  } catch {
    return undefined
  }
}
const pad = n => String(n).padStart(2, '0')
const stamp = d => `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`

// The `_lean/` settings files of a vault, by name.
const leanFiles = vault => Object.fromEntries(Object.keys(V.LEAN_FILES).flatMap(name => {
  const file = `${vault}/${V.LEAN_DIR}/${name}`
  const text = read(file)
  // One that is there but cannot be read counts as broken (a frontmatter with no end), so its last good values stay.
  return text !== undefined ? [[name, text]] : fs.existsSync(file) ? [[name, '---']] : []
}))

// The last good values of every vault; {} when there is no file, undefined when it is there but cannot be read or is not a JSON
// object: writing over it would lose them all.
const keptValues = file => {
  try {
    return parseObject(fs.readFileSync(file, 'utf8'))
  } catch (error) {
    return error.code === 'ENOENT' ? {} : undefined
  }
}

// The settings `_lean/` holds for `dir`, where it is, and its bad lines. A bad line keeps its key's last good value: those are kept
// in lean-gate/lean-good.json, which the gate reads and writes too, and written only when they change.
export function leanFor(dir) {
  const vault = findVault(dir)
  if (vault === undefined) return { lean: {}, problems: [] }
  const file = `${claudeDir()}/lean-gate/lean-good.json`
  const kept = keptValues(file)
  const all = kept ?? {}
  const key = Object.keys(all).find(k => gateNorm(k) === gateNorm(vault)) ?? vault
  const before = isObject(all[key]) ? all[key] : {}
  const { settings, good, problems } = L.readLean(leanFiles(vault), before)
  if (kept !== undefined && JSON.stringify(good) !== JSON.stringify(before)) {
    try {
      fs.mkdirSync(path.dirname(file), { recursive: true })
      // replaceFile writes a new file beside it and renames, so two sessions never leave half a file.
      replaceFile(file, `${JSON.stringify({ ...all, [key]: good }, null, 2)}\n`)
    } catch {
      // a read-only home: the next read works it out again
    }
  }
  return { vault, lean: settings, problems: problems.map(p => ({ ...p, file: `${vault}/${V.LEAN_DIR}/${p.file}` })) }
}

// lean-gate.json as lean-gate reads it for `dir`: `_lean/` first, the file for the rest.
export const globalWithLean = (global, dir) => V.withLean(global, leanFor(dir).lean)

// `lean-gate settings check`: the bad lines of the `_lean/` files that count at `dir`, with the lines to print.
export function settingsCheck(dir = process.cwd()) {
  const { vault, problems } = leanFor(dir)
  const lines = vault === undefined ? ['no _lean/ folder here: the settings are those of lean-gate.json']
    : problems.length === 0 ? [`settings in ${vault}/${V.LEAN_DIR}/: no problems`]
      : problems.map(p => `${p.file}:${p.line}: ${p.message}`)
  return { vault, problems, lines }
}

const holds = (text, key) => text !== undefined && Object.keys(L.readFront(text).front).some(f => f === key || f.startsWith(`${key}.`))

// What a change of one key writes into its `_lean/` file. A map with a line per entry: only the entries that changed, so a line lean-gate
// cannot read stays as the owner wrote it. A list or an object on its own: the whole value, and that is made from the last good one
// when the file holds a bad item, so then nothing is written and the owner fixes the item first.
function leanChanges(vault, name, text, key, before, value) {
  const { values, problems } = L.readLeanFile(name, text)
  if (!L.DOTTED.has(key)) {
    const bad = typeof (value ?? before) === 'object' ? problems.find(p => p.key === key) : undefined
    if (bad !== undefined) throw new Error(`nothing is written, fix this line first: ${vault}/${V.LEAN_DIR}/${name}:${bad.line}: ${bad.message}`)
    return { [key]: value }
  }
  const was = isObject(before) ? before : {}
  const next = isObject(value) ? value : {}
  const now = isObject(values[key]) ? values[key] : {}
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)
  return Object.fromEntries([...new Set([...Object.keys(was), ...Object.keys(next)])].flatMap(sub => {
    const id = `${key}.${sub}`
    return same(was[sub], next[sub]) && (same(now[sub], next[sub]) || problems.some(p => p.key === id)) ? [] : [[id, next[sub]]]
  }))
}

// 5.0 E7: a settings write from the command line. A key `_lean/` sets goes into its file through editFront, and so does one that
// lean-gate.json does not set while the vault keeps settings in `_lean/`; the rest stays for lean-gate.json. json: lean-gate.json
// as it is; before: the settings as lean-gate reads them here (globalWithLean); after: the same with the change. Gives the
// lean-gate.json object to write and the `_lean/` files written. Throws, writing nothing, when one of them cannot be written.
export function writeSettings(dir, json, before, after) {
  const vault = findVault(dir)
  const files = vault === undefined ? {} : leanFiles(vault)
  const kept = Object.keys(files).length > 0
  const next = { ...json }
  const edits = new Map()
  for (const key of new Set([...Object.keys(before), ...Object.keys(after)])) {
    const value = after[key]
    if (JSON.stringify(before[key]) === JSON.stringify(value)) continue
    const home = V.leanHome(key)
    const held = home !== undefined && kept && (holds(files[home], key) || !Object.hasOwn(json, key))
    if (held) edits.set(home, { ...edits.get(home), ...leanChanges(vault, home, files[home] ?? '', key, before[key], value) })
    else if (value !== undefined) next[key] = value
    // What `_lean/` drops goes from lean-gate.json too, so it does not come back from there.
    if (value === undefined || (held && L.DOTTED.has(key) && Object.keys(value).length === 0)) delete next[key]
  }
  // Every new text first: a file that cannot be written stops the whole write.
  for (const [name, changes] of edits) L.editFront(files[name] ?? L.emptyLeanFile(name), changes)
  const written = []
  for (const [name, changes] of edits) {
    const file = `${vault}/${V.LEAN_DIR}/${name}`
    if (files[name] === undefined) createIfMissing(file, L.emptyLeanFile(name))
    editFile(file, text => L.editFront(text, changes))
    written.push(file)
  }
  return { json: next, files: written }
}

// 4.0 D50: the vault's shared data (_lean/shared/<name>/). A project may read only the folders its AGENTS.md lists under `shared:`;
// without an AGENTS.md (or a link or a huge file at its name) nothing is listed. 4.0 review fix 6: a cloned repo carries its own
// AGENTS.md and could list the owner's folders, so the list counts only for a registered project, one whose folder is an exact entry
// of lean-projects.json (compared as the gate compares it). `listed` is what counts (empty for an unregistered project); `asked` is
// what AGENTS.md names, for the project card and for saying why a path was refused.
export function sharedFor(project) {
  const dir = slash(path.resolve(project))
  let text = ''
  try {
    const st = fs.lstatSync(`${dir}/AGENTS.md`)
    if (st.isFile() && st.size <= 200000) text = fs.readFileSync(`${dir}/AGENTS.md`, 'utf8')
  } catch {
    // no AGENTS.md
  }
  const asked = G.sharedListed(text)
  const registered = registeredProjects(dir).includes(gateNorm(dir))
  return { vault: findVault(project), listed: registered ? asked : [], asked, registered }
}

// A file in the vault's shared data, by its real place: `_lean/shared/<folder>/...` with the folder the file really lies in, when
// the project lists that folder (a link inside a listed folder cannot lead into an unlisted one), else why not.
export function sharedReal(vault, listed, file) {
  let real
  let root
  try {
    real = fs.realpathSync.native(file)
    root = fs.realpathSync.native(`${vault}/${V.LEAN_DIR}/shared`)
  } catch {
    return { problem: 'missing' }
  }
  const inside = slash(path.relative(root, real))
  if (inside.startsWith('..') || path.isAbsolute(inside)) return { problem: 'its real place is outside _lean/shared/' }
  const rel = `${V.LEAN_DIR}/shared/${inside}`
  return G.sharedAllowed(rel, listed) ? { rel } : { problem: 'its real place is a shared folder this project does not list' }
}

// ---- lean-gate move-to-vault

const USAGE = [
  'lean-gate move-to-vault [--path <vault>]           show what would move into the vault (writes nothing)',
  'lean-gate move-to-vault [--path <vault>] --apply   move it, with a backup of every file it changes (the owner runs it)',
  'lean-gate move-to-vault [--path <vault>] --undo    put every file back as it was before the last --apply (the owner runs it)',
]

// The nearest folder at or above dir that Obsidian uses as a vault, outside every git repo.
export const obsidianAbove = dir => V.outsideRepos(slash(path.resolve(dir)), fs.existsSync).find(c => isDir(`${c}/.obsidian`))

function insideGit(dir) {
  try {
    return execFileSync('git', ['-C', dir, 'rev-parse', '--is-inside-work-tree'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim() === 'true'
  } catch {
    return false
  }
}

// What the move reads becomes the text it writes, so a file that is not UTF-8 stops it.
const readSource = file => {
  if (!fs.existsSync(file)) return undefined
  try {
    return readStrict(file)
  } catch (error) {
    throw new Error(`${file}: ${error.message}`, { cause: error })
  }
}

// The files the move reads and writes (migrate-vault.ts). A file that is there but cannot be read stops the move, so it is never
// written over as if it were new. A move never loses bytes: across volumes it copies, compares and only then removes the source.
const diskIo = {
  read: file => {
    try {
      return fs.readFileSync(file, 'utf8')
    } catch (error) {
      if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return undefined
      throw error
    }
  },
  isDir,
  files: dir => (isDir(dir) ? fs.readdirSync(dir, { recursive: true }).map(slash).filter(f => !inCredentials(f) && fs.statSync(join(dir, f)).isFile()) : []),
  write: (file, text) => {
    fs.mkdirSync(path.dirname(file), { recursive: true })
    replaceFile(file, text)
  },
  copy: (from, to) => {
    fs.mkdirSync(path.dirname(to), { recursive: true })
    fs.copyFileSync(from, to)
  },
  move: (from, to) => {
    fs.mkdirSync(path.dirname(to), { recursive: true })
    try {
      fs.renameSync(from, to)
    } catch {
      fs.copyFileSync(from, to, fs.constants.COPYFILE_EXCL)
      if (!fs.readFileSync(from).equals(fs.readFileSync(to))) throw new Error(`the copy of ${from} differs, so it stays where it is`)
      fs.unlinkSync(from)
    }
  },
  removeEmptyDir: dir => {
    try {
      fs.rmdirSync(dir)
    } catch {
      // not empty, or gone already
    }
  },
}

export function runVault(args) {
  let where
  let mode = 'show'
  for (let i = 0; i < args.length; i++) {
    const a = args[i]
    if (a === '--path' && args[i + 1] !== undefined) where = args[++i]
    else if (a === '--apply' || a === '--undo') mode = a.slice(2)
    else {
      for (const l of USAGE) console.error(l)
      process.exitCode = 2
      return
    }
  }
  const vault = slash(path.resolve(where ?? findVault(process.cwd()) ?? obsidianAbove(process.cwd()) ?? process.cwd()))
  const backups = join(claudeDir(), 'lean-gate', 'backups')
  const fail = message => {
    console.error(`move-to-vault: ${message}`)
    process.exitCode = 1
  }

  if (mode === 'undo') {
    // The newest move of this vault that is not undone yet.
    const dir = (isDir(backups) ? fs.readdirSync(backups) : []).filter(n => n.startsWith('move-to-vault-')).sort().reverse().map(n => join(backups, n)).find(d => {
      const m = parseObject(read(join(d, 'manifest.json')))
      return m?.vault === vault && Array.isArray(m.files)
    })
    if (dir === undefined) return fail(`there is no move of ${vault} to undo`)
    try {
      undoVault(diskIo, dir)
    } catch (error) {
      return fail(`not everything is back: ${error.message}. The backup is in ${dir}`)
    }
    console.log(`undone: every file is as it was before the move; what was there just now is kept in ${dir}/undone`)
    return
  }

  // D22: lean files never go inside a code repo.
  if (insideGit(vault)) return fail(`${vault} is inside a git work tree; the vault is the folder next to the repos, never one of them`)
  let plan
  try {
    plan = planVault(readSources({ ...diskIo, read: readSource }, vault, claudeDir(), `${homeDir()}/.claude/lean-gate/memory`))
  } catch (error) {
    return fail(`a file could not be read: ${error.message}`)
  }
  if (plan.error !== undefined) return fail(plan.error)
  if (plan.changes.length === 0) {
    console.log(`nothing to move: ${vault} holds it all already`)
    return
  }
  console.log([`the move into the vault ${vault}:`, '', ...planLines(plan), ''].join('\n'))
  if (mode !== 'apply') {
    console.log('dry run: nothing was written. The owner runs it with --apply: every file it changes is backed up first, and --undo puts it back.')
    return
  }
  // A second move in the same second gets its own folder, so no backup is written over.
  const name = join(backups, `move-to-vault-${stamp(new Date())}`)
  let dir = name
  for (let n = 2; fs.existsSync(dir); n++) dir = `${name}-${n}`
  try {
    applyVault(diskIo, vault, dir, plan.changes)
  } catch (error) {
    return fail(`stopped half way: ${error.message}. Put everything back with: lean-gate move-to-vault --path "${vault}" --undo (backup: ${dir})`)
  }
  console.log(`moved. The backup and the undo list are in ${dir}`)
}
