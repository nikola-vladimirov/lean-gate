// 4.0 P1, 5.0 F2 (E7): the `_lean/` folder on disk. Its settings are read over lean-gate.json (globalWithLean; a bad line keeps its
// key's last good value), a write of one goes into its file (writeSettings), `lean-gate settings check` gets the bad lines here
// (settingsCheck), and `lean-gate move-to-vault` copies the settings and standing rules in, keeping the originals, with --undo.
/* eslint-disable security/detect-non-literal-fs-filename, security/detect-object-injection -- security-ok: the paths are the owner's vault, settings and backups; keys come from fixed lists and the owner's own files */
import * as fs from 'node:fs'
import * as path from 'node:path'
import * as os from 'node:os'
import { execFileSync } from 'node:child_process'
import * as L from './dist/leanfile.js'
import * as V from './dist/vault.js'
import * as G from './dist/stages.js'
import { claudeDir, createIfMissing, editFile, findVault, gateNorm, registeredProjects, replaceFile } from './shell-helpers.mjs'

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
  const text = read(`${vault}/${V.LEAN_DIR}/${name}`)
  return text === undefined ? [] : [[name, text]]
}))

// The settings `_lean/` holds for `dir`, where it is, and its bad lines. A bad line keeps its key's last good value: those are kept
// in lean-gate/lean-good.json, which the gate reads and writes too, and written only when they change.
export function leanFor(dir) {
  const vault = findVault(dir)
  if (vault === undefined) return { lean: {}, problems: [] }
  const file = `${claudeDir()}/lean-gate/lean-good.json`
  const all = parseObject(read(file)) ?? {}
  const key = Object.keys(all).find(k => gateNorm(k) === gateNorm(vault)) ?? vault
  const before = isObject(all[key]) ? all[key] : {}
  const { settings, good, problems } = L.readLean(leanFiles(vault), before)
  if (JSON.stringify(good) !== JSON.stringify(before)) {
    try {
      fs.mkdirSync(path.dirname(file), { recursive: true })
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
    if (held) edits.set(home, { ...edits.get(home), [key]: value })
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

// Why a write of lean-gate.json would not take effect for `dir`: the keys it changes that `_lean/` sets, or undefined.
export function leanShadow(dir, before, after) {
  const { vault, lean } = leanFor(dir)
  if (vault === undefined) return undefined
  const keys = [...new Set([...Object.keys(before ?? {}), ...Object.keys(after ?? {})])]
    .filter(k => k in lean && JSON.stringify((before ?? {})[k]) !== JSON.stringify((after ?? {})[k]))
  if (keys.length === 0) return undefined
  return keys.map(k => `${k} lives in ${vault}/${V.LEAN_DIR}/${V.leanHome(k)} now: the owner edits it there (lean-gate.json is not changed)`).join('\n')
}

// ---- lean-gate move-to-vault

const USAGE = [
  'lean-gate move-to-vault [--path <workspace>]           show what would be copied into <workspace>/_lean/ (writes nothing)',
  'lean-gate move-to-vault [--path <workspace>] --apply   copy it, keeping every original; a backup and manifest make --undo possible',
  'lean-gate move-to-vault [--path <workspace>] --undo    put the workspace back as it was before the last --apply',
]

function insideGit(dir) {
  try {
    return execFileSync('git', ['-C', dir, 'rev-parse', '--is-inside-work-tree'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim() === 'true'
  } catch {
    return false
  }
}

// What --apply writes: path under _lean/ to the text, and where each came from.
function planFor(claudeDir) {
  const out = []
  const global = parseObject(read(join(claudeDir, 'lean-gate.json')))
  if (global !== undefined) for (const [name, text] of Object.entries(V.toLean(global))) out.push({ rel: name, text, from: 'lean-gate.json' })
  const rulesDir = join(claudeDir, 'lean-gate', 'rules')
  const names = isDir(rulesDir) ? fs.readdirSync(rulesDir).filter(n => /\.md$/i.test(n)).sort() : []
  // D33: the standing workspace rules become the global rule layer.
  for (const n of names) out.push({ rel: `rules/${n.toLowerCase() === 'workspace.md' ? 'global.md' : n}`, text: read(join(rulesDir, n)) ?? '', from: `lean-gate/rules/${n}` })
  // D36 (owner, option A): every project's memory folder, as it is, into _lean/notes/<project>/ (notes.md, notes-archive.md, links,
  // and the _layers folder).
  const memDir = join(claudeDir, 'lean-gate', 'memory')
  const files = isDir(memDir) ? fs.readdirSync(memDir, { recursive: true }).map(slash).filter(f => fs.statSync(join(memDir, f)).isFile()).sort() : []
  for (const f of files) out.push({ rel: `notes/${f}`, text: read(join(memDir, f)) ?? '', from: `lean-gate/memory/${f}` })
  return { global, out }
}

// Moves a folder into the backup, never deleting: a rename, else a copy whose file count is checked before the original goes.
function archiveDir(from, to) {
  fs.mkdirSync(path.dirname(to), { recursive: true })
  try {
    fs.renameSync(from, to)
    return
  } catch {
    // another volume: copy, count, then remove
  }
  fs.cpSync(from, to, { recursive: true })
  const count = d => fs.readdirSync(d, { recursive: true }).length
  if (count(from) !== count(to)) throw new Error(`archive check failed: ${from} and ${to} hold different file counts; nothing removed`)
  fs.rmSync(from, { recursive: true })
}

export function runVault(args) {
  let where = process.cwd()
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
  const vault = slash(path.resolve(where))
  const claudeDir = slash(process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude'))
  const backups = join(claudeDir, 'lean-gate', 'backups')
  const lean = `${vault}/${V.LEAN_DIR}`

  if (mode === 'undo') {
    const runs = isDir(backups) ? fs.readdirSync(backups).filter(n => n.startsWith('move-to-vault-') && fs.existsSync(join(backups, n, 'manifest.json'))).sort() : []
    const run = runs.reverse().find(n => parseObject(read(join(backups, n, 'manifest.json')))?.vault === vault)
    if (run === undefined) {
      console.error(`move-to-vault: no --apply to undo for ${vault}`)
      process.exitCode = 1
      return
    }
    const dir = join(backups, run)
    const m = parseObject(read(join(dir, 'manifest.json')))
    if (!m.leanExisted) archiveDir(lean, join(dir, 'undone', V.LEAN_DIR))
    else {
      for (const w of m.written) {
        const target = `${lean}/${w.rel}`
        if (w.before !== null) fs.copyFileSync(join(dir, w.before), target)
        else if (fs.existsSync(target)) {
          fs.mkdirSync(path.dirname(join(dir, 'undone', w.rel)), { recursive: true })
          fs.renameSync(target, join(dir, 'undone', w.rel))
        }
      }
    }
    fs.renameSync(join(dir, 'manifest.json'), join(dir, 'manifest.undone.json'))
    console.log(`undone: ${vault} is back as it was before ${run}; what --apply wrote is kept in ${dir}/undone`)
    return
  }

  // D22: lean files never go inside a code repo.
  if (insideGit(vault)) {
    console.error(`move-to-vault: ${vault} is inside a git work tree; _lean/ belongs in the workspace folder next to the repos, never in one`)
    process.exitCode = 1
    return
  }
  const { global, out } = planFor(claudeDir)
  if (global === undefined && fs.existsSync(join(claudeDir, 'lean-gate.json'))) {
    console.error('lean-gate.json is not a JSON object; fix it by hand first')
    process.exitCode = 1
    return
  }
  if (out.length === 0) {
    console.log('move-to-vault: nothing to copy (no settings in lean-gate.json and no standing rules)')
    return
  }
  const changes = out.filter(o => read(`${lean}/${o.rel}`) !== o.text)
  for (const o of out) console.log(`${changes.includes(o) ? (mode === 'apply' ? 'wrote' : 'would write') : 'same'} ${lean}/${o.rel} (from ${o.from})`)
  const kept = global === undefined ? [] : Object.keys(global).filter(k => !V.LEAN_KEYS.includes(k))
  if (kept.length > 0) console.log(`stays in lean-gate.json: ${kept.join(', ')}`)
  if (mode !== 'apply') {
    console.log(changes.length === 0 ? 'nothing to change' : 'dry run: run with --apply to copy (the owner runs it); originals are kept, --undo puts the folder back')
    return
  }
  if (changes.length === 0) return
  const dir = join(backups, `move-to-vault-${stamp(new Date())}`)
  fs.mkdirSync(dir, { recursive: true })
  const leanExisted = isDir(lean)
  const written = []
  changes.forEach((o, i) => {
    const target = `${lean}/${o.rel}`
    let before = null
    if (fs.existsSync(target)) {
      before = `before-${i}`
      fs.copyFileSync(target, join(dir, before))
    }
    written.push({ rel: o.rel, before })
  })
  // The manifest first, so a write that fails half way can still be undone.
  fs.writeFileSync(join(dir, 'manifest.json'), `${JSON.stringify({ vault, leanExisted, written }, null, 2)}\n`)
  for (const o of changes) {
    fs.mkdirSync(path.dirname(`${lean}/${o.rel}`), { recursive: true })
    fs.writeFileSync(`${lean}/${o.rel}`, o.text)
  }
  console.log(`backup and undo manifest: ${dir}`)
}
