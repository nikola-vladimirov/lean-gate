// 4.0 P8, batch 1: what bin/lean-gate's shell helpers did, for the commands that now run in Node: paths and folders, the plugin's
// data folder, the token estimate, find_files, the files Claude Code loads on its own, the bytes the session-start hook prints,
// and safe file writes. No bash, awk, sort, wc or date is started. Paths come out with forward slashes, also on Windows, where
// bash showed the Git Bash form (/c/Users/...). Later batches import from here.
/* eslint-disable security/detect-non-literal-fs-filename, security/detect-object-injection -- security-ok: file helpers for the paths their callers name; keys come from fixed lists and file contents */
import { Buffer } from 'node:buffer'
import { spawnSync } from 'node:child_process'
import { appendFileSync, chmodSync, closeSync, existsSync, mkdirSync, mkdtempSync, openSync, readFileSync, readSync, readdirSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { delimiter, dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { TextDecoder } from 'node:util'
import * as S from './dist/shellbits.js'
import * as V from './dist/vault.js'
import { registry } from './dist/projectsmd.js'
import { registryList } from './dist/project.js'

export const { byteCompare, byteLength, cutBytes, asciiLower, gateNorm, eolOf, records, newlines } = S

// A reader that closes the pipe early (| head -n 1) is not an error, as it never was for the tools bash started.
process.stdout.on('error', error => {
  if (error.code === 'EPIPE') process.exit(0)
  throw error
})

export const slash = p => p.replace(/\\/g, '/')
export const pluginRoot = slash(dirname(dirname(fileURLToPath(import.meta.url))))

export function die(message) {
  console.error(`lean-gate: ${message}`)
  process.exit(1)
}

export const printLines = lines => process.stdout.write(lines.map(line => `${line}\n`).join(''))

// ---- A folder named Credentials holds the owner's secrets: lean-gate opens no file in one, whatever its case or depth.

export const isCredentials = name => name.toLowerCase() === 'credentials'
export const inCredentials = path => path.split(/[\\/]/).some(isCredentials)
// The Credentials folder a file path (relative to root) lies in, or undefined: the path up to it, or the file's own folder when a
// link leads there (git lists the files behind a junction as the project's own).
export function credentialsFolderOf(file, root = '.') {
  const parts = file.split(/[\\/]/)
  const at = parts.slice(0, -1).findIndex(isCredentials)
  if (at >= 0) return parts.slice(0, at + 1).join('/')
  return reachesCredentials(resolve(root, file)) ? dirname(file) : undefined
}
// The line a check prints for the folders it left out, so their code is not taken as checked; '' when it left none out.
export function notChecked(folders) {
  const all = [...new Set(folders.filter(Boolean))].sort()
  if (all.length === 0) return ''
  return `not checked: ${all.length} ${all.length === 1 ? 'folder' : 'folders'} named credentials: ${all.slice(0, 10).join(', ')}${all.length > 10 ? `, and ${all.length - 10} more` : ''}`
}
// The same for a path given to a command, by what it really is (a link into a Credentials folder counts). A file that is not there
// yet is judged by its folder; a plain file that is itself called credentials is no such folder.
export function reachesCredentials(path) {
  for (const at of [path, dirname(path)]) {
    try {
      const real = realpathSync.native(at)
      return inCredentials(isDir(real) ? real : dirname(real))
    } catch {
      // not there
    }
  }
  return false
}

// ---- Files and folders

export const stat = p => {
  try {
    return statSync(p)
  } catch {
    return undefined
  }
}
export const isFile = p => stat(p)?.isFile() === true
export const isDir = p => stat(p)?.isDirectory() === true
export const readText = file => {
  try {
    return readFileSync(file, 'utf8')
  } catch {
    return undefined
  }
}
const strict = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true })
// The text of a file we are about to rewrite: it throws on a byte that is not UTF-8, because writing it back would change it.
export const readStrict = file => strict.decode(readFileSync(file))

// wc -l: the newlines in a file, counted a block at a time. undefined when it cannot be read.
export function countNewlines(file) {
  let fd
  try {
    fd = openSync(file, 'r')
  } catch {
    return undefined
  }
  try {
    const block = Buffer.allocUnsafe(65536)
    let count = 0
    for (let got = readSync(fd, block, 0, block.length, null); got > 0; got = readSync(fd, block, 0, block.length, null)) {
      for (let i = 0; i < got; i++) if (block[i] === 10) count++
    }
    return count
  } catch {
    return undefined
  } finally {
    closeSync(fd)
  }
}

// tok: the estimate of what a file costs, bytes / 4.
export const tok = file => Math.floor((stat(file)?.size ?? 0) / 4)

// find_files: the files under dir (not links), leaving out version control, dependencies, build output, archives, every
// hidden name, a start folder with such a name, and every Credentials folder below the start. Paths are shown as find shows
// them, dir first. accept is asked each file name.
// (`find .` inside a folder never prunes the start, whatever the folder is called: say checkStart false for that.)
const PRUNED = new Set(['.git', 'node_modules', 'vendor', 'dist', 'build', 'archive', 'backups'])
const pruned = name => PRUNED.has(name) || (name.length > 1 && name.startsWith('.'))
export function findFiles(dir, accept = () => true, limit = Infinity, checkStart = true) {
  const found = []
  if (checkStart && pruned(dir.replace(/\/+$/, '').split('/').pop() ?? '')) return found
  const work = [[dir, dir.endsWith('/') ? dir : `${dir}/`]]
  for (let item = work.pop(); item !== undefined; item = work.pop()) {
    let entries
    try {
      entries = readdirSync(item[0], { withFileTypes: true })
    } catch {
      continue
    }
    for (const entry of entries) {
      if (pruned(entry.name) || (entry.isDirectory() && isCredentials(entry.name))) continue
      if (entry.isDirectory()) work.push([`${item[1]}${entry.name}`, `${item[1]}${entry.name}/`])
      else if (entry.isFile() && accept(entry.name)) {
        found.push(`${item[1]}${entry.name}`)
        if (found.length >= limit) return found
      }
    }
  }
  return found
}

const sleep = ms => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms)

// Windows will not replace a file another program holds for a moment (a search index, a virus scan): wait and try again.
function renameOver(from, to) {
  for (let attempt = 0; ; attempt++) {
    try {
      renameSync(from, to)
      return
    } catch (error) {
      if (attempt >= 6 || !['EPERM', 'EBUSY', 'EACCES'].includes(error.code)) throw error
      sleep(50)
    }
  }
}

// Writes data in a new file beside the target and renames it over, so a reader sees the old file or the new one and never half.
// before is the target's stat when its text was read (null: it was not there). If the target has changed since, nothing is
// replaced and false comes back; undefined skips the check.
export function replaceFile(file, data, before) {
  const temp = `${file}.lean-tmp-${process.pid}`
  try {
    writeFileSync(temp, data, { flag: 'wx' })
    const now = stat(file)
    const same = before === null ? now === undefined : now !== undefined && before !== undefined && now.size === before.size && now.mtimeMs === before.mtimeMs
    if (before !== undefined && !same) {
      rmSync(temp, { force: true })
      return false
    }
    if (now !== undefined) chmodSync(temp, now.mode & 0o777)
    renameOver(temp, file)
    return true
  } catch (error) {
    rmSync(temp, { force: true })
    throw error
  }
}

// Rewrites a file from its text: edit(text) gives the new text, or undefined to leave it. A file that another program changes
// between the read and the replace is read again, a few times. true when the file was replaced. With binary the text is the
// file's bytes one character each (latin1), so what edit does not touch comes back byte for byte even where it is not UTF-8.
export function editFile(file, edit, binary = false) {
  for (let attempt = 0; attempt < 5; attempt++) {
    const before = stat(file) ?? null
    const text = binary ? readFileSync(file, 'latin1') : readStrict(file)
    const next = edit(text)
    if (next === undefined || next === text) return false
    if (replaceFile(file, binary ? Buffer.from(next, 'latin1') : next, before)) return true
  }
  throw new Error(`${file} keeps changing, try again`)
}

// Makes the file with this text unless it is there, so two writers that start at once make it once.
export function createIfMissing(file, text) {
  mkdirSync(dirname(file), { recursive: true })
  try {
    writeFileSync(file, text, { flag: 'wx' })
  } catch (error) {
    if (error.code !== 'EEXIST') throw error
  }
}

// Adds lines to the end of a file in one write, with the file's own line end, after a line end if its last line has none. An append
// cannot lose another writer's line the way a rewrite can, so it does not go through a temp file.
export function appendLines(file, lines) {
  mkdirSync(dirname(file), { recursive: true })
  const text = readText(file) ?? ''
  const eol = text === '' ? '\n' : eolOf(text)
  appendFileSync(file, (text === '' || text.endsWith('\n') ? '' : eol) + lines.map(line => line + eol).join(''))
}

// ---- Where things live

export const homeDir = () => slash(process.env.HOME || process.env.USERPROFILE || homedir())
export const claudeDir = () => slash(process.env.CLAUDE_CONFIG_DIR || `${homeDir()}/.claude`)

// The plugin data folder: CLAUDE_PLUGIN_DATA in a hook, else the installed plugin's folder (the exact name first, then the first
// lean-gate-* by name), else where it would be.
export function dataDir() {
  if (process.env.CLAUDE_PLUGIN_DATA) return slash(process.env.CLAUDE_PLUGIN_DATA)
  const base = `${homeDir()}/.claude/plugins/data`
  let names
  try {
    names = readdirSync(base).filter(name => isDir(`${base}/${name}`))
  } catch {
    names = []
  }
  const found = names.includes('lean-gate-lean-gate') ? 'lean-gate-lean-gate' : names.filter(name => name.startsWith('lean-gate-')).sort(byteCompare)[0]
  return `${base}/${found ?? 'lean-gate'}`
}

export const lessonsFile = () => (process.env.LESSONS_FILE ? slash(process.env.LESSONS_FILE) : `${dataDir()}/LESSONS.md`)
// Session drafts: the session_drafts_dir setting, or the data folder's sessions (where the session-end hook writes).
export const sessionsDir = () => (process.env.CLAUDE_PLUGIN_OPTION_SESSION_DRAFTS_DIR ? slash(process.env.CLAUDE_PLUGIN_OPTION_SESSION_DRAFTS_DIR) : `${dataDir()}/sessions`)

// ---- The owner's vault and the project registry (5.0 E6, E7)

// What marks a folder above: `_lean` must be a folder, `.git` may be a folder or a file (a worktree, a submodule).
const marks = p => (p.endsWith('/.git') ? existsSync(p) : isDir(p))

// The folder that holds the owner's `_lean/` for `dir` (the nearest one up, else the vault the global lean-gate.json names), or
// undefined. D22: a `_lean/` inside a repo came with a clone and is skipped (V.ownerVault).
export function findVault(dir) {
  let pointer
  try {
    pointer = JSON.parse(readText(`${claudeDir()}/lean-gate.json`) ?? '{}')?.vault
  } catch {
    // a broken lean-gate.json names no vault
  }
  return V.vaultFor(V.ownerVault(slash(resolve(dir)), marks), pointer, marks)
}

// The registry: the rows of the vault's PROJECTS.md plus the lean-projects.json entries whose folder has no row. The one reader
// of both for the commands. raw: lean-projects.json; own: its usable entries (as the gate reads them); text: PROJECTS.md.
export function projectRegistry(dir = process.cwd()) {
  const vault = findVault(dir)
  const raw = readText(`${claudeDir()}/lean-projects.json`)
  const own = (registryList(raw) ?? []).flatMap(o => (typeof o?.name === 'string' && typeof o.path === 'string' && o.name !== '' && o.path !== ''
    ? [{ name: o.name, path: slash(o.path), aliases: Array.isArray(o.aliases) ? o.aliases.filter(a => typeof a === 'string') : [] }] : []))
  const text = vault === undefined ? undefined : readText(`${vault}/PROJECTS.md`)
  return { vault, raw, own, text, projects: vault === undefined ? own : registry(text, vault, own) }
}

// The registered project folders, each through gateNorm.
export const registeredProjects = dir => projectRegistry(dir).projects.map(p => gateNorm(p.path))

// ---- git and dates

// Runs git with an argument list, never a shell. status is null when git did not run; missing says it is not installed.
export function git(args, cwd) {
  const run = spawnSync('git', args, { cwd, encoding: 'utf8', shell: false, windowsHide: true, timeout: 60000, maxBuffer: 256 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'] })
  return { status: run.error ? null : run.status, stdout: run.stdout ?? '', missing: run.error?.code === 'ENOENT' }
}

// date +%F: the local date, as year-month-day.
export function localDate(time = Date.now()) {
  const date = new Date(time)
  const pad = n => String(n).padStart(2, '0')
  return `${String(date.getFullYear()).padStart(4, '0')}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

// ---- What a session loads

// The name Claude Code gives a folder under projects/: every character that is not a letter or digit becomes a dash.
export const slugOf = folder => slash(folder).replace(/^[a-z]:/, drive => drive.toUpperCase()).replace(/[^A-Za-z0-9]/g, '-')

// realpath, or the path itself when it cannot be resolved.
export const realPath = file => {
  try {
    return slash(realpathSync(file))
  } catch {
    return file
  }
}

// auto_loaded: the files Claude Code loads on its own for a session started in dir, in the order it reads them: the global
// CLAUDE.md, then from dir upward each CLAUDE.md, CLAUDE.local.md and .claude/CLAUDE.md, and the first project memory found
// (this folder's, else a parent's). Each as its real path, once.
export function autoLoaded(dir) {
  const home = `${homeDir()}/.claude`
  const found = []
  if (isFile(`${home}/CLAUDE.md`)) found.push(`${home}/CLAUDE.md`)
  let memory = false
  for (let at = resolve(dir); ; ) {
    for (const name of ['CLAUDE.md', 'CLAUDE.local.md', '.claude/CLAUDE.md']) if (isFile(join(at, name))) found.push(slash(join(at, name)))
    const note = `${home}/projects/${slugOf(at)}/memory/MEMORY.md`
    if (!memory && isFile(note)) {
      memory = true
      found.push(note)
    }
    const parent = dirname(at)
    if (parent === at) break
    at = parent
  }
  return [...new Set(found.map(realPath))]
}

// ---- The session-start hook

// Git Bash on Windows (never the Linux subsystem's bash in System32), or bash on the PATH elsewhere. undefined when there is none.
export function findBash() {
  const windows = process.platform === 'win32'
  const wanted = windows && process.env.CLAUDE_CODE_GIT_BASH_PATH ? [process.env.CLAUDE_CODE_GIT_BASH_PATH] : []
  for (const dir of (process.env.PATH ?? '').split(delimiter).filter(Boolean)) wanted.push(join(dir, windows ? 'bash.exe' : 'bash'))
  if (windows) {
    for (const root of [process.env.ProgramFiles, process.env['ProgramFiles(x86)'], process.env.LOCALAPPDATA && join(process.env.LOCALAPPDATA, 'Programs')]) {
      if (root) wanted.push(join(root, 'Git', 'bin', 'bash.exe'))
    }
  }
  return wanted.find(path => isFile(path) && !/[\\/](system32|syswow64|windowsapps)[\\/]/i.test(path))
}

const MARKER = Buffer.from('[lean-gate skill loaded at session start]')

// start_bytes: what the session-start hook prints in dir, as [bytes before the skill marker line, bytes from it on], a line
// counting its bytes and one for the newline. The hook runs in a scratch data folder with its input closed (it reads one line
// from it) and removes it. undefined when there is no way to run the hook (no scripts/session-start.mjs, and no bash).
export function startBytes(dir) {
  const script = join(pluginRoot, 'scripts', 'session-start')
  const node = isFile(`${script}.mjs`)
  const bash = node ? undefined : findBash()
  if (!node && (bash === undefined || !isFile(`${script}.sh`))) return undefined
  const data = mkdtempSync(join(tmpdir(), 'lean-gate-start-'))
  try {
    const run = spawnSync(node ? process.execPath : bash, [node ? `${script}.mjs` : `${script}.sh`], {
      cwd: dir,
      env: { ...process.env, CLAUDE_PLUGIN_DATA: data, CLAUDE_PLUGIN_ROOT: pluginRoot },
      stdio: ['ignore', 'pipe', 'ignore'],
      shell: false,
      windowsHide: true,
      timeout: 30000,
      maxBuffer: 16 * 1024 * 1024,
    })
    if (run.error) return undefined
    const sizes = [0, 0]
    let after = 0
    for (let start = 0; start < run.stdout.length; ) {
      const found = run.stdout.indexOf(10, start)
      const end = found < 0 ? run.stdout.length : found
      if (run.stdout.subarray(start, end).equals(MARKER)) after = 1
      sizes[after] += end - start + 1
      start = end + 1
    }
    return sizes
  } finally {
    rmSync(data, { recursive: true, force: true })
  }
}
