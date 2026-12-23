// 4.0 P7: `lean-gate health` (D17), the archive Fixes and the monthly housekeeping (D18), and the PATH launchers (D19).
// It lists what is wrong in plain words and changes nothing; each finding has one `lean-gate health fix <id>` command that
// backs up first and says what it did. A Fix that would write an owner-only file is printed for the owner, never run.
// An archive is zip, count the files in the zip against the originals, and only then remove. Memory folders are never touched.
/* eslint-disable security/detect-non-literal-fs-filename -- paths are built from the Claude folder, the home folder, the backups folder or a folder the owner named; the few that come from a file (a transcript's folder, the machine scan's tool paths) are only looked at, never written */
/* eslint-disable security/detect-object-injection -- keys are list positions or ids this file and health.ts made */
import * as fs from 'node:fs'
import * as fsp from 'node:fs/promises'
import * as os from 'node:os'
import * as path from 'node:path'
import { Buffer } from 'node:buffer'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import * as H from './dist/health.js'
import { standingNow } from './standards-cli.mjs'
import { findVault } from './vault-cli.mjs'
import { isCredentials } from './shell-helpers.mjs'

const WIN = process.platform === 'win32'
const pluginRoot = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const slash = p => p.replace(/\\/g, '/')
const isObject = v => typeof v === 'object' && v !== null && !Array.isArray(v)
const pad = n => String(n).padStart(2, '0')

const USAGE = [
  'lean-gate health [--workspace <folder>] [--json]       list what to look at, in plain words (changes nothing)',
  'lean-gate health fix <id> [--workspace <folder>]       run one Fix: it backs up first and says what it did',
  'lean-gate health housekeeping [--workspace <folder>]   the monthly archive run; only when "housekeeping" is on in lean-gate.json',
]

class Refusal extends Error {}

// ---- Where things are

export function makeEnv({ workspace } = {}) {
  const now = new Date()
  const claudeDir = slash(path.resolve(process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude')))
  const home = slash(os.homedir())
  const ws = workspace === undefined ? findVault(process.cwd()) : slash(path.resolve(workspace))
  return {
    now: now.getTime(),
    date: `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`,
    time: `${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`,
    home,
    claudeDir,
    binDir: `${home}/.local/bin`,
    workspace: ws,
    // Zips and backups go next to the projects when there is a workspace; else into lean-gate's own backups folder.
    backups: ws === undefined ? `${claudeDir}/lean-gate/backups` : `${ws}/backups`,
  }
}

const lstat = p => {
  try {
    return fs.lstatSync(p)
  } catch {
    return undefined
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
const names = dir => {
  try {
    return fs.readdirSync(dir, { withFileTypes: true })
  } catch {
    return []
  }
}
const newest = files => files.reduce((m, f) => Math.max(m, f.mtimeMs), 0)

// ---- Reading, several at once (the chat folders, the snapshots, the plugin cache and the copies: thousands of files)

// At most this many reads run at a time. libuv reads with 4 threads unless it is told otherwise before its first such read, and
// loading lean-gate's own files takes none.
const AT_ONCE = 16
process.env.UV_THREADPOOL_SIZE ??= String(AT_ONCE)
let reading = 0
let turns = []
let served = 0
// One read, when a turn is free. skip is asked at that moment: true means nobody needs the answer any more, and gives undefined.
async function inTurn(skip, run) {
  if (reading >= AT_ONCE) await new Promise(go => turns.push(go))
  else reading++
  try {
    return skip?.() ? undefined : await run()
  } finally {
    // The oldest waiter goes next, taken by its place: a huge copy queues very many, and shifting them all along is slow.
    if (served < turns.length) turns[served++]()
    else {
      reading--
      turns = []
      served = 0
    }
  }
}
const lstatSoon = (p, skip) => inTurn(skip, () => fsp.lstat(p).catch(() => undefined))
const namesSoon = (dir, skip) => inTurn(skip, () => fsp.readdir(dir, { withFileTypes: true }).catch(() => []))

// Every file under root (never through a link): relative path, size, mtime, in path order; links are listed apart and left alone.
// days: a file changed within them makes the whole recent, and the walk stops there. until: after that time nothing more is read,
// and the walk says partial. countOnly(rel): a file that is only counted, so it is not looked at.
async function walk(root, prefix, { now, days, until = Infinity, countOnly } = {}) {
  const out = { files: [], links: [], recent: false, partial: false }
  const stop = () => out.recent || (Date.now() > until && (out.partial = true))
  const visit = async rel => {
    const entries = (await namesSoon(rel === '' ? root : `${root}/${rel}`, stop)) ?? []
    await Promise.all(entries.map(async e => {
      const r = rel === '' ? e.name : `${rel}/${e.name}`
      const name = `${prefix}/${r}`
      if (e.isSymbolicLink()) out.links.push(name)
      else if (e.isDirectory()) await visit(r)
      else if (e.isFile()) {
        if (countOnly?.(name)) return out.files.push({ rel: name, size: 0, mtimeMs: 0 })
        const st = await lstatSoon(`${root}/${r}`, stop)
        if (st === undefined) return
        if (days !== undefined && !H.isOlder(st.mtimeMs, now, days)) out.recent = true
        else out.files.push({ rel: name, size: st.size, mtimeMs: st.mtimeMs })
      }
    }))
  }
  await visit('')
  out.files.sort((a, b) => (a.rel < b.rel ? -1 : 1))
  out.links.sort()
  return out
}

// The command's file on the PATH (PATHEXT on Windows), found by looking, never by running it.
function which(command) {
  const dirs = (process.env.PATH ?? '').split(path.delimiter).filter(Boolean)
  const exts = WIN ? [...(process.env.PATHEXT ?? '.COM;.EXE;.BAT;.CMD').toLowerCase().split(';').filter(Boolean), ''] : ['']
  for (const dir of dirs) {
    for (const ext of exts) {
      const st = lstat(path.join(dir, command + ext))
      if (st !== undefined && st.isFile()) return true
    }
  }
  return false
}

// ---- What an archive would hold

const newPlan = (kind, base) => ({ kind, base, files: [], left: [], groups: 0, examples: [], partial: false })
function addGroup(plan, group, example) {
  for (const f of group.files) {
    const why = H.archiveSkip(f.rel)
    if (why === undefined) plan.files.push(f)
    else plan.left.push({ rel: f.rel, why })
  }
  for (const l of group.links) plan.left.push({ rel: l, why: 'link' })
  plan.groups++
  if (example !== undefined && plan.examples.length < 30) plan.examples.push(example)
}
const summary = plan => ({ files: plan.files.length, bytes: plan.files.reduce((n, f) => n + f.size, 0), groups: plan.groups, examples: plan.examples, left: plan.left.length, partial: plan.partial })
// A walked folder goes in the plan when all of it was read and nothing in it is recent.
function addOld(plan, w, example) {
  if (w.recent) return
  if (w.partial) plan.partial = true
  else if (w.files.length > 0) addGroup(plan, w, example)
}

const SESSION = /^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})(\.jsonl)?$/i

// D18: chats not touched for 30 days: the .jsonl and the folder beside it that holds the helper chats and tool output.
async function collectTranscripts(env, skipSlugs, until) {
  const plan = newPlan('old-transcripts', env.claudeDir)
  const root = `${env.claudeDir}/projects`
  const late = () => Date.now() > until && (plan.partial = true)
  const projects = ((await namesSoon(root, late)) ?? []).filter(p => p.isDirectory() && !skipSlugs.has(p.name))
  const chats = await Promise.all(projects.map(async p => {
    const sessions = new Map()
    for (const e of (await namesSoon(`${root}/${p.name}`, late)) ?? []) {
      const m = SESSION.exec(e.name)
      if (m === null || !(m[2] === undefined ? e.isDirectory() : e.isFile())) continue
      const s = sessions.get(m[1]) ?? sessions.set(m[1], {}).get(m[1])
      if (m[2] === undefined) s.folder = e.name
      else s.log = e.name
    }
    return Promise.all([...sessions.values()].map(s => readChat(env, root, p.name, s, until)))
  }))
  for (const w of chats.flat()) addOld(plan, w)
  return plan
}

// One chat. The log is looked at first: most chats are recent, and then the folder beside it is never read.
async function readChat(env, root, slug, { log, folder }, until) {
  let late = false
  const st = log === undefined ? undefined : await lstatSoon(`${root}/${slug}/${log}`, () => (late = Date.now() > until))
  if (st !== undefined && !H.isOlder(st.mtimeMs, env.now, H.AGE_DAYS.transcripts)) return { recent: true }
  const age = { now: env.now, days: H.AGE_DAYS.transcripts, until }
  const w = folder === undefined || late ? { files: [], links: [], partial: late } : await walk(`${root}/${slug}/${folder}`, `projects/${slug}/${folder}`, age)
  if (st !== undefined) w.files.unshift({ rel: `projects/${slug}/${log}`, size: st.size, mtimeMs: st.mtimeMs })
  return w
}

function readHead(file) {
  let fd
  try {
    fd = fs.openSync(file, 'r')
    const buf = Buffer.alloc(262144)
    return buf.toString('utf8', 0, fs.readSync(fd, buf, 0, buf.length, 0))
  } catch {
    return ''
  } finally {
    if (fd !== undefined) fs.closeSync(fd)
  }
}

// D18: the chat folders of worktrees that were removed. The folder a chat ran in is read from its newest log, and the rest of the
// chat folder only when that folder is gone. slugs: what old transcripts leaves alone, also the ones not checked in time.
async function collectWorktrees(env, until) {
  const plan = newPlan('removed-worktrees', env.claudeDir)
  const slugs = new Set()
  const root = `${env.claudeDir}/projects`
  const listed = (await namesSoon(root, () => Date.now() > until && (plan.partial = true))) ?? []
  const projects = listed.filter(p => p.isDirectory() && /worktree/i.test(p.name))
  const gone = await Promise.all(projects.map(p => readWorktree(env, `${root}/${p.name}`, p.name, until)))
  gone.forEach((w, i) => {
    if (w === undefined) return
    slugs.add(projects[i].name)
    addOld(plan, w, projects[i].name)
  })
  return { plan, slugs }
}

// One worktree's chat folder: its files when the worktree is gone and nothing in it is recent, else undefined.
async function readWorktree(env, dir, slug, until) {
  let late = false
  const stop = () => (late ||= Date.now() > until)
  const logs = ((await namesSoon(dir, stop)) ?? []).filter(e => e.isFile() && e.name.endsWith('.jsonl'))
  const seen = await Promise.all(logs.map(async e => ({ name: e.name, st: await lstatSoon(`${dir}/${e.name}`, stop) })))
  if (late) return { partial: true }
  const top = seen.filter(l => l.st !== undefined).sort((a, b) => b.st.mtimeMs - a.st.mtimeMs)[0]
  if (top === undefined) return undefined
  const cwd = H.cwdOf(readHead(`${dir}/${top.name}`))
  if (cwd === undefined || !path.isAbsolute(cwd) || fs.existsSync(cwd)) return undefined
  const w = await walk(dir, `projects/${slug}`, { now: env.now, days: H.AGE_DAYS.worktrees, until })
  if (w.recent) return undefined
  if (w.partial) return w
  const facts = { slug, cwd, cwdExists: false, rootExists: fs.existsSync(path.parse(cwd).root), newestMs: newest(w.files), nowMs: env.now }
  return H.removedWorktree(facts) ? w : undefined
}

// D18: rewind snapshots (file-history/<session>/) not touched for 14 days.
async function collectSnapshots(env, until) {
  const plan = newPlan('old-snapshots', env.claudeDir)
  const root = `${env.claudeDir}/file-history`
  const sessions = (await namesSoon(root, () => Date.now() > until && (plan.partial = true))) ?? []
  const age = { now: env.now, days: H.AGE_DAYS.snapshots, until }
  const walked = await Promise.all(sessions.filter(d => d.isDirectory()).map(d => walk(`${root}/${d.name}`, `file-history/${d.name}`, age)))
  for (const w of walked) addOld(plan, w)
  return plan
}

// D18: plugin versions in the cache that installed_plugins.json no longer names, of a plugin that is installed.
async function collectVersions(env, until) {
  const plan = newPlan('old-plugin-versions', env.claudeDir)
  const registry = parseObject(read(`${env.claudeDir}/plugins/installed_plugins.json`))
  if (registry === undefined || !isObject(registry.plugins)) return plan
  const installed = Object.values(registry.plugins).flatMap(v => (Array.isArray(v) ? v : [])).map(e => (isObject(e) && typeof e.installPath === 'string' ? e.installPath : '')).filter(Boolean)
  if (installed.length === 0) return plan
  const late = () => Date.now() > until && (plan.partial = true)
  const folders = async dir => ((await namesSoon(dir, late)) ?? []).filter(e => e.isDirectory()).map(e => e.name)
  const cache = `${env.claudeDir}/plugins/cache`
  const versions = []
  for (const market of await folders(cache)) {
    for (const plugin of await folders(`${cache}/${market}`)) {
      for (const version of await folders(`${cache}/${market}/${plugin}`)) {
        const rel = `plugins/cache/${market}/${plugin}/${version}`
        // Only a version that is not installed, of a plugin that is, can be old (asked with a time of 0): no other one is read.
        if (H.oldPluginVersion(`${env.claudeDir}/${rel}`, installed, 0, env.now)) versions.push({ rel, example: `${plugin} ${version}` })
      }
    }
  }
  const age = { now: env.now, days: H.AGE_DAYS.plugins, until }
  const walked = await Promise.all(versions.map(v => walk(`${env.claudeDir}/${v.rel}`, v.rel, age)))
  walked.forEach((w, i) => addOld(plan, w, versions[i].example))
  return plan
}

// A copy of the Claude folder left beside it (`.claude.old-...`), archived with the same exclusions as everything else. Only what
// an archive would hold is measured; the rest is only counted.
async function collectCopies(env, until) {
  const parent = path.posix.dirname(env.claudeDir)
  const plan = newPlan('old-claude-copy', parent)
  const own = path.posix.basename(env.claudeDir)
  const copies = names(parent).filter(e => e.isDirectory() && e.name !== own && H.staleCopy(e.name, own)).map(e => e.name)
  const walked = await Promise.all(copies.map(c => walk(`${parent}/${c}`, c, { until, countOnly: rel => H.archiveSkip(rel) !== undefined })))
  walked.forEach((w, i) => {
    if (w.partial) plan.partial = true
    addGroup(plan, w, copies[i])
  })
  return plan
}

function collectLoose(env) {
  const out = []
  for (const dir of [env.claudeDir, `${env.claudeDir}/plugins`]) {
    for (const e of names(dir)) {
      if (!e.isFile() || !H.looseBackup(e.name)) continue
      const st = lstat(`${dir}/${e.name}`)
      if (st !== undefined && H.isOlder(st.mtimeMs, env.now, H.AGE_DAYS.backups)) out.push({ from: `${dir}/${e.name}`, name: e.name })
    }
  }
  return out
}

// ---- The launchers in ~/.local/bin and the tools the machine scan found

// Candidates for a program that moved: the same file name near the old place (up to three folders up, three deep, at most 3000
// entries looked at), the machine scan's own paths, and the PATH.
function findMoved(target, scanned) {
  const base = path.posix.basename(target).toLowerCase()
  const found = new Set()
  let dir = path.posix.dirname(target)
  for (let up = 0; up < 3 && !fs.existsSync(dir); up++) dir = path.posix.dirname(dir)
  if (fs.existsSync(dir) && dir.split('/').filter(Boolean).length >= 4) {
    const queue = [[dir, 0]]
    let seen = 0
    while (queue.length > 0 && seen < 3000) {
      const [d, depth] = queue.shift()
      for (const e of names(d)) {
        seen++
        if (e.isFile() && e.name.toLowerCase() === base) found.add(`${d}/${e.name}`)
        else if (e.isDirectory() && depth < 3 && e.name !== 'node_modules' && e.name !== '.git' && !isCredentials(e.name)) queue.push([`${d}/${e.name}`, depth + 1])
      }
    }
  }
  for (const p of scanned) if (path.posix.basename(p).toLowerCase() === base && fs.existsSync(p)) found.add(p)
  for (const d of (process.env.PATH ?? '').split(path.delimiter).filter(Boolean)) {
    const p = slash(path.join(d, path.basename(target)))
    if (lstat(p)?.isFile()) found.add(p)
  }
  found.delete(target)
  return [...found]
}

const COMMAND = /^[a-z0-9][a-z0-9._-]{0,40}$/i
function toolFacts(env) {
  const machine = parseObject(read(`${env.claudeDir}/lean-gate/machine.json`))
  let catalog
  try {
    catalog = JSON.parse(fs.readFileSync(path.join(pluginRoot, 'catalog', 'catalog.json'), 'utf8'))
  } catch {
    catalog = undefined
  }
  const scanned = []
  const byName = new Map()
  if (machine !== undefined && Array.isArray(machine.found)) {
    for (const f of machine.found) {
      if (!isObject(f) || typeof f.name !== 'string' || typeof f.path !== 'string') continue
      scanned.push(slash(f.path))
      if (f.kind === 'provider' || f.kind === 'cli') byName.set(f.name, [...(byName.get(f.name) ?? []), slash(f.path)])
    }
  }
  const have = new Set(names(env.binDir).filter(e => !e.isDirectory()).map(e => e.name.replace(/\.(cmd|bat|sh|exe)$/i, '').toLowerCase()))
  const strayTools = []
  const movedTools = []
  for (const [name, paths] of byName) {
    const commands = (Array.isArray(catalog) ? catalog : []).find(c => isObject(c) && c.name === name)?.commands
    if (!Array.isArray(commands) || commands.length === 0 || !commands.every(c => typeof c === 'string' && COMMAND.test(c))) continue
    const there = paths.filter(p => fs.existsSync(p))
    if (there.length === 0) movedTools.push({ name, path: paths[0] })
    else if (!commands.some(c => which(c) || have.has(c.toLowerCase()))) strayTools.push({ name, path: there[0], command: commands[commands.length - 1] })
  }
  return { strayTools, movedTools, scanned }
}

function launcherFacts(env, scanned) {
  const stale = new Map()
  for (const e of names(env.binDir)) {
    const ext = path.extname(e.name).toLowerCase()
    // parseShim knows these kinds of launcher only: a program in the folder is not looked at.
    if (!e.isFile() || !['', '.sh', '.cmd', '.bat'].includes(ext)) continue
    const file = `${env.binDir}/${e.name}`
    const st = lstat(file)
    const text = st !== undefined && st.size <= 1024 ? read(file) : undefined
    const shim = text === undefined ? undefined : H.parseShim(text, ext)
    if (shim === undefined) continue
    const native = H.inFlavor(shim.target, 'drive', WIN)
    if (fs.existsSync(native)) continue
    const name = e.name.slice(0, e.name.length - ext.length)
    const entry = stale.get(name) ?? { name, files: [], target: shim.target, candidates: [] }
    entry.files.push(file)
    for (const c of findMoved(native, scanned)) if (!entry.candidates.includes(c)) entry.candidates.push(c)
    stale.set(name, entry)
  }
  return [...stale.values()]
}

// D8: the version of the global chat adapter (@agentclientprotocol/claude-agent-acp), read from the folder where npm puts global
// packages, so no npm runs and nothing is fetched. null when it is not installed there or its package.json cannot be read.
function acpVersionFact() {
  const roots = WIN
    ? [process.env.APPDATA ? path.join(process.env.APPDATA, 'npm', 'node_modules') : undefined]
    : [process.env.npm_config_prefix ? path.join(process.env.npm_config_prefix, 'lib', 'node_modules') : undefined, '/opt/homebrew/lib/node_modules', '/usr/local/lib/node_modules']
  for (const root of roots) {
    if (root === undefined) continue
    const json = parseObject(read(path.join(root, '@agentclientprotocol', 'claude-agent-acp', 'package.json')))
    if (typeof json?.version === 'string') return json.version
  }
  return null
}

// ---- Everything Health looks at. `only`: one finding's id, so a Fix does not walk what it will not touch. ms: how long the
// listing reads before it gives what it has as "at least"; a Fix and the housekeeping take all the time they need.
const LIST_MS = 6000

export async function gather(env, only, { ms = Infinity } = {}) {
  const until = Date.now() + ms
  const want = id => only === undefined || only === id
  const run = (kind, collect) => (want(kind) ? collect() : newPlan(kind, env.claudeDir))
  // The small things first, so their time counts against the limit and the listing is never much longer than it.
  const tools = toolFacts(env)
  const staleLaunchers = launcherFacts(env, tools.scanned)
  const worktrees = want('removed-worktrees') || want('old-transcripts') ? await collectWorktrees(env, until) : { plan: newPlan('removed-worktrees', env.claudeDir), slugs: new Set() }
  const [transcripts, snapshots, versions] = await Promise.all([
    run('old-transcripts', () => collectTranscripts(env, worktrees.slugs, until)),
    run('old-snapshots', () => collectSnapshots(env, until)),
    run('old-plugin-versions', () => collectVersions(env, until)),
  ])
  // The copies last: a copy of the whole Claude folder can be huge, and its size is the one that can wait.
  const copies = await run('old-claude-copy', () => collectCopies(env, until))
  const plans = { 'removed-worktrees': worktrees.plan, 'old-transcripts': transcripts, 'old-snapshots': snapshots, 'old-plugin-versions': versions, 'old-claude-copy': copies }
  const loose = collectLoose(env)
  const settings = parseObject(read(`${env.claudeDir}/settings.json`))
  const binNames = names(env.binDir).filter(e => !e.isDirectory()).map(e => e.name)
  const facts = {
    win: WIN,
    claudeDir: env.claudeDir,
    backups: env.backups,
    date: env.date,
    localBin: { dir: env.binDir, names: binNames, onPath: H.dirOnPath(env.binDir, (process.env.PATH ?? '').split(path.delimiter).filter(Boolean), WIN) },
    enabledPlugins: isObject(settings?.enabledPlugins) ? settings.enabledPlugins : {},
    hooks: H.hookRefs(settings?.hooks),
    skills: names(`${env.claudeDir}/skills`).filter(e => (e.isDirectory() || e.isSymbolicLink()) && !e.name.startsWith('.')).map(e => e.name),
    loose: loose.map(l => l.name),
    storage: Object.fromEntries(Object.entries(plans).map(([k, p]) => [k, summary(p)])),
    staleLaunchers,
    strayTools: tools.strayTools,
    movedTools: tools.movedTools,
    // 3.1 D14 to D16: how old the WordPress standards are, from the record in the plugin.
    standards: standingNow(env.date),
    // D8: the global Claude chat adapter's version, or null when it is not installed there.
    acpVersion: acpVersionFact(),
  }
  return { facts, plans, loose }
}

// ---- Writing

const backupDir = env => {
  const dir = `${env.backups}/health-${env.date}`
  fs.mkdirSync(dir, { recursive: true })
  return dir
}
// A copy of a file before it changes; never over an earlier copy.
function backupFile(env, file, sub = '') {
  const dir = sub === '' ? backupDir(env) : `${backupDir(env)}/${sub}`
  fs.mkdirSync(dir, { recursive: true })
  const dest = `${dir}/${path.posix.basename(file)}.${env.time}`
  fs.copyFileSync(file, dest, fs.constants.COPYFILE_EXCL)
  return dest
}
// The new text beside the file, then a rename; `wx` so a leftover of another run is never overwritten.
function writeAtomic(file, text, mode) {
  const tmp = `${file}.lean-tmp-${process.pid}`
  try {
    fs.writeFileSync(tmp, text, { flag: 'wx', mode })
    fs.renameSync(tmp, file)
  } catch (error) {
    try {
      fs.unlinkSync(tmp)
    } catch {
      // no temp file was made
    }
    throw error
  }
}
const writeManifest = (env, name, data) => {
  const file = `${backupDir(env)}/${name}-${env.time}.json`
  fs.writeFileSync(file, `${JSON.stringify(data, null, 2)}\n`)
  return file
}

// Two Fixes at once (a zip of gigabytes and a second one on the same files) is never wanted.
async function withLock(env, fn) {
  const lock = `${env.claudeDir}/lean-gate/health.lock`
  fs.mkdirSync(path.posix.dirname(lock), { recursive: true })
  try {
    fs.writeFileSync(lock, `${process.pid} ${new Date().toISOString()}\n`, { flag: 'wx' })
  } catch (error) {
    const st = lstat(lock)
    if (st === undefined || error.code !== 'EEXIST') throw error
    if (env.now - st.mtimeMs < 6 * 3600_000) throw new Refusal(`another health Fix is running (${lock}); if it is not, delete that file and run again`)
    fs.writeFileSync(lock, `${process.pid} ${new Date().toISOString()}\n`)
  }
  try {
    return await fn()
  } finally {
    try {
      fs.unlinkSync(lock)
    } catch {
      // already gone
    }
  }
}

// ---- The archive: zip, count, then remove

let zipToolCache
// bsdtar writes zip (tar.exe on Windows 10 and later, tar on macOS); GNU tar does not.
function zipTool() {
  if (zipToolCache !== undefined) return zipToolCache || undefined
  const candidates = WIN ? [`${slash(process.env.SystemRoot || 'C:/Windows')}/System32/tar.exe`] : ['bsdtar', 'tar']
  zipToolCache = ''
  for (const c of candidates) {
    try {
      if (/bsdtar|libarchive/i.test(execFileSync(c, ['--version'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 15000 }))) {
        zipToolCache = c
        break
      }
    } catch {
      // not here
    }
  }
  return zipToolCache || undefined
}
export const haveZipTool = () => zipTool() !== undefined

// files: relative paths under base; out: the zip to write. Names go in by a list file, one per line, never through a shell.
export function defaultZip(files, { base, out }) {
  const tool = zipTool()
  if (tool === undefined) throw new Refusal('no zip tool: bsdtar is needed to write the archive (tar.exe in Windows 10 and later); nothing was removed')
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lean-health-'))
  try {
    const list = path.join(dir, 'list.txt')
    fs.writeFileSync(list, `${files.join('\n')}\n`, { mode: 0o600 })
    execFileSync(tool, ['--format', 'zip', '-cf', out, '-C', base, '-T', list], { stdio: ['ignore', 'ignore', 'pipe'], maxBuffer: 1 << 26, timeout: 6 * 3600_000, windowsHide: true })
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
}

// What the zip says it holds, read from its own central directory (not from the tool that wrote it).
function readZip(file) {
  const fd = fs.openSync(file, 'r')
  try {
    const size = fs.fstatSync(fd).size
    const tail = Buffer.alloc(Math.min(size, 131072))
    fs.readSync(fd, tail, 0, tail.length, size - tail.length)
    const end = H.zipEnd(tail)
    if (end === undefined || end.cdOffset + end.cdSize > size || end.cdSize > 1 << 29) return { size }
    const cd = Buffer.alloc(end.cdSize)
    let got = 0
    while (got < cd.length) {
      const n = fs.readSync(fd, cd, got, cd.length - got, end.cdOffset + got)
      if (n < 1) return { size }
      got += n
    }
    const found = H.zipFiles(cd)
    return { size, zip: found !== undefined && found.entries === end.entries ? found : undefined }
  } finally {
    fs.closeSync(fd)
  }
}

// Empty folders left behind, deepest first. A folder that still holds something (a memory folder) stays. The top folders of the
// Claude folder (projects, file-history, plugins) stay even when empty, unless the archive was a copy of the whole folder.
function prune(base, relDirs, keepTop) {
  const all = new Set()
  for (const d of relDirs) {
    for (let cur = d; cur !== '.' && cur !== ''; cur = path.posix.dirname(cur)) if (!keepTop || cur.includes('/')) all.add(cur)
  }
  for (const d of [...all].sort((a, b) => b.length - a.length)) {
    try {
      fs.rmdirSync(`${base}/${d}`)
    } catch {
      // not empty: it holds something that stays
    }
  }
}

// Zips the plan's files, checks the zip, and only then removes them. Returns what was done; a refusal throws and removes nothing.
export function archivePlan(env, plan, { zip = defaultZip } = {}) {
  // Only a plan that was read in full is ever archived.
  if (plan.partial) throw new Refusal('not all of it was read; nothing was removed')
  const files = plan.files
  const dir = `${env.backups}/claude-home-cleanup-${env.date}`
  fs.mkdirSync(dir, { recursive: true })
  // Never over an earlier zip or a failed one: the name takes a number when the second is already used.
  let stem = `${dir}/${plan.kind}-${env.time}`
  for (let n = 2; [`${stem}.zip`, `${stem}.partial.zip`, `${stem}.failed.zip`].some(p => fs.existsSync(p)); n++) stem = `${dir}/${plan.kind}-${env.time}-${n}`
  const partial = `${stem}.partial.zip`
  // A big archive takes minutes and writes nothing meanwhile: say what is happening first.
  console.log(`Zipping ${nFiles(files.length)} (${H.fmtBytes(files.reduce((n, f) => n + f.size, 0))}) of ${plan.kind} to ${stem}.zip ...`)
  const failed = () => {
    if (!fs.existsSync(partial)) return ''
    fs.renameSync(partial, `${stem}.failed.zip`)
    return ` The unfinished zip is kept as ${stem}.failed.zip; delete it when you have looked.`
  }
  try {
    zip(files.map(f => f.rel), { base: plan.base, out: partial })
  } catch (error) {
    if (error instanceof Refusal) throw error
    throw new Refusal(`the zip could not be written (${String(error.message).split('\n')[0]}); nothing was removed.${failed()}`)
  }
  const back = readZip(partial)
  const check = H.archiveCheck(files.length, back.zip, back.size)
  if (!check.ok) throw new Refusal(`refused: ${check.why}. Nothing was removed.${failed()}`)
  fs.renameSync(partial, `${stem}.zip`)
  // The list goes down before anything is removed, so a stop half way still says what was archived.
  fs.writeFileSync(`${stem}.files.txt`, `${files.length} files from ${plan.base}\n${files.map(f => f.rel).join('\n')}\n`)
  const changed = []
  const dirs = new Set()
  let removed = 0
  for (const f of files) {
    const st = lstat(`${plan.base}/${f.rel}`)
    if (st === undefined) continue
    if (!st.isFile() || st.size !== f.size || st.mtimeMs !== f.mtimeMs || f.rel.split('/').includes('..')) {
      changed.push(f.rel)
      continue
    }
    try {
      fs.unlinkSync(`${plan.base}/${f.rel}`)
    } catch {
      changed.push(f.rel) // in use: the zip has it, the original stays
      continue
    }
    removed++
    dirs.add(path.posix.dirname(f.rel))
  }
  prune(plan.base, dirs, plan.kind !== 'old-claude-copy')
  return { zip: `${stem}.zip`, list: `${stem}.files.txt`, archived: files.length, removed, changed, left: plan.left.length, check: check.why, bytes: back.size }
}

const nFiles = n => `${n} ${n === 1 ? 'file' : 'files'}`
function reportArchive(plan, r) {
  console.log(`Archived ${nFiles(r.archived)} (${H.fmtBytes(plan.files.reduce((n, f) => n + f.size, 0))}) of ${plan.kind}.`)
  console.log(`  zip: ${r.zip} (${H.fmtBytes(r.bytes)})`)
  console.log(`  check: ${r.check}`)
  console.log(`  removed ${nFiles(r.removed)} from ${plan.base}; memory folders were not touched`)
  if (r.changed.length > 0) console.log(`  kept ${nFiles(r.changed.length)} that changed while the zip was written, or are in use (the zip has their older state)`)
  if (r.left > 0) console.log(`  left in place: ${nFiles(r.left)} (memory folders, your lean-gate settings files, sign-in files, links, names a zip list cannot carry)`)
  console.log(`  what is in it: ${r.list}`)
  console.log(`  to restore: tar -xf "${r.zip}" -C "${plan.base}"`)
}

// ---- The other Fixes

function fixDuplicateTools(env) {
  const file = `${env.claudeDir}/settings.json`
  const text = read(file)
  const json = parseObject(text)
  if (json === undefined) throw new Refusal(`${file} is not a JSON object; fix it by hand first`)
  const keys = H.duplicateTools(isObject(json.enabledPlugins) ? json.enabledPlugins : {})
  if (keys.length === 0) return console.log('Nothing to do: no standalone copy is on twice any more.')
  const backup = backupFile(env, file)
  for (const k of keys) json.enabledPlugins[k] = false
  if (read(file) !== text) throw new Refusal(`${file} changed while it was being read; run the Fix again`)
  writeAtomic(file, `${JSON.stringify(json, null, 2)}\n`)
  console.log(`Switched off ${keys.join(', ')} in ${file} (lean-gate has its own). It takes effect in the next session.`)
  console.log(`  backup: ${backup}`)
  console.log(`  to undo: copy ${backup} over ${file}`)
}

function fixSkills(env) {
  const active = `${env.claudeDir}/skills`
  const moves = []
  for (const set of H.SKILL_SETS) {
    for (const e of names(active)) {
      if ((e.isDirectory() || e.isSymbolicLink()) && !e.name.startsWith('.') && /^[\w.-]+$/.test(e.name) && set.match(e.name)) moves.push({ from: `${active}/${e.name}`, to: `${env.claudeDir}/skills-off/${set.id}/${e.name}`, set: set.id })
    }
  }
  if (moves.length === 0) return console.log('Nothing to do: no WordPress or Bricks skills are listed at the start of a session.')
  const manifest = writeManifest(env, 'skills-parked', { moves })
  let done = 0
  const kept = []
  for (const m of moves) {
    fs.mkdirSync(path.posix.dirname(m.to), { recursive: true })
    if (fs.existsSync(m.to)) {
      kept.push(m.from)
      continue
    }
    fs.renameSync(m.from, m.to)
    done++
  }
  console.log(`Parked ${done} skills in ${env.claudeDir}/skills-off/ (next session). Nothing was deleted.`)
  if (kept.length > 0) console.log(`  left ${kept.length} where they were: a skill of that name is already parked`)
  console.log(`  list of what moved: ${manifest}`)
  console.log(`  to undo: lean-gate pack on ${[...new Set(moves.map(m => m.set))].join(' and lean-gate pack on ')}`)
}

function fixLoose(env, loose) {
  if (loose.length === 0) return console.log('Nothing to do: no old config backups lie loose.')
  const dest = `${env.claudeDir}/backups/config`
  fs.mkdirSync(dest, { recursive: true })
  const moves = []
  for (const l of loose) {
    let to = `${dest}/${l.name}`
    for (let n = 1; fs.existsSync(to); n++) to = `${dest}/${l.name}.${n}`
    moves.push({ from: l.from, to })
  }
  const manifest = writeManifest(env, 'config-backups-moved', { moves })
  for (const m of moves) fs.renameSync(m.from, m.to)
  console.log(`Moved ${moves.length} old config backups to ${dest}. Nothing was deleted.`)
  console.log(`  list of what moved: ${manifest}`)
  console.log('  to undo: move each file back as that list says')
}

function fixLaunchers(env, stale) {
  const picked = H.pickTarget(stale.candidates, WIN)
  if (picked.target === undefined) throw new Refusal(`no single program was found for ${stale.name}; point the launcher at it by hand`)
  const manifest = []
  for (const file of stale.files) {
    const ext = path.extname(file).toLowerCase()
    const text = read(file)
    const shim = text === undefined ? undefined : H.parseShim(text, ext)
    if (shim === undefined) throw new Refusal(`${file} is no longer a simple one-line launcher; left alone`)
    const target = H.inFlavor(picked.target, H.flavorOf(shim.target), WIN)
    if (!H.safeTarget(target)) throw new Refusal(`${target} has characters Health will not put into a launcher; point ${file} at it by hand`)
    const next = H.retarget(text, shim, target)
    const parsed = H.parseShim(next, ext)
    if (parsed === undefined || parsed.target !== target) throw new Refusal(`the corrected ${file} would not read back as a launcher; left alone`)
    const backup = backupFile(env, file, 'launchers')
    writeAtomic(file, next, 0o755)
    manifest.push({ file, backup, was: shim.target, now: target })
    console.log(`Pointed ${file} at ${target}`)
    console.log(`  backup: ${backup}`)
  }
  writeManifest(env, `launchers-${stale.name}`, { changed: manifest })
  console.log(`  to undo: copy each backup over its launcher`)
}

function fixToolPath(env, tool) {
  if (!COMMAND.test(tool.command)) throw new Refusal(`${tool.command} is not a name Health will make a launcher for`)
  const st = lstat(tool.path)
  if (st === undefined || !st.isFile()) throw new Refusal(`${tool.path} is not a file any more; run lean-gate scan`)
  const made = []
  fs.mkdirSync(env.binDir, { recursive: true })
  const forms = WIN ? [['sh', ''], ['cmd', '.cmd']] : [['sh', '']]
  for (const [form, ext] of forms) {
    const target = H.inFlavor(tool.path, form === 'cmd' ? 'win' : 'msys', WIN)
    if (!H.safeTarget(target)) throw new Refusal(`${target} has characters Health will not put into a launcher; make ${tool.command} by hand`)
    const file = `${env.binDir}/${tool.command}${ext}`
    if (fs.existsSync(file)) throw new Refusal(`${file} is already there; left alone`)
    fs.writeFileSync(file, H.shimText(form, target), { flag: 'wx', mode: 0o755 })
    made.push(file)
    console.log(`Made ${file}, which runs ${target}`)
  }
  writeManifest(env, `launchers-${tool.command}`, { made })
  console.log('  nothing was replaced, so there is nothing to back up; to undo, delete the new launcher files')
  if (!H.dirOnPath(env.binDir, (process.env.PATH ?? '').split(path.delimiter).filter(Boolean), WIN)) console.log(`  ${env.binDir} is not on the PATH yet: see the path-local-bin finding`)
}

// ---- The commands

const unknownId = (list, id) => {
  console.error(`lean-gate health: no finding named "${id}" right now.${list.length > 0 ? ` Findings: ${list.map(f => f.id).join(', ')}` : ' Nothing needs fixing.'}`)
  process.exitCode = 2
}

async function runFix(env, id) {
  // A Fix reads all it will touch, however long that takes: no time limit here.
  const { facts, plans, loose } = await gather(env, id)
  const list = H.findings(facts)
  const f = list.find(x => x.id === id)
  if (f === undefined) return unknownId(list, id)
  if (f.fix.kind === 'owner') {
    console.log(`Not run: ${f.title}`)
    console.log(`This one is yours to run, because ${f.fix.why}:`)
    console.log(`  ${f.fix.command}`)
    process.exitCode = 3
    return
  }
  if (f.fix.kind === 'hand') {
    console.log(`Not run: ${f.title}`)
    console.log(`This one needs your choice. ${f.fix.steps}`)
    process.exitCode = 3
    return
  }
  // The net under every run-Fix: whatever it says it writes, an owner-only file is never Health's to change.
  const owned = f.writes.find(H.isOwnerFile)
  if (owned !== undefined) {
    console.log(`Not run: ${f.title}`)
    console.log(`It would change ${owned}, which is yours. Make the change yourself.`)
    process.exitCode = 3
    return
  }
  await withLock(env, () => {
    if (H.ARCHIVE_KINDS.includes(id)) {
      const plan = plans[id]
      reportArchive(plan, archivePlan(env, plan))
    } else if (id === 'duplicate-tools') fixDuplicateTools(env)
    else if (id === 'skills-everywhere') fixSkills(env)
    else if (id === 'loose-backups') fixLoose(env, loose)
    else if (id.startsWith('launcher-')) fixLaunchers(env, facts.staleLaunchers.find(l => `launcher-${slugOf(l.name)}` === id))
    else if (id.startsWith('path-')) fixToolPath(env, facts.strayTools.find(t => `path-${slugOf(t.name)}` === id))
    else throw new Refusal(`no Fix is written for ${id}`)
  })
}
const slugOf = s => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')

// D18, Q6: off until the owner switches it on in lean-gate.json ("housekeeping": "monthly" or true); then once in 30 days.
async function runHousekeeping(env) {
  const config = parseObject(read(`${env.claudeDir}/lean-gate.json`))
  if (config?.housekeeping !== true && config?.housekeeping !== 'monthly') {
    console.log('Housekeeping is off. It stays off until you add "housekeeping": "monthly" to lean-gate.json (that file is yours); lean-gate health lists what it would archive.')
    return
  }
  const mark = `${env.claudeDir}/lean-gate/housekeeping-last`
  const last = Date.parse((read(mark) ?? '').trim())
  if (Number.isFinite(last) && env.now - last < 30 * H.DAY) {
    const d = new Date(last)
    console.log(`Housekeeping is not due: the last run was ${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} and it runs once in 30 days.`)
    return
  }
  await withLock(env, async () => {
    let failed = false
    for (const kind of H.HOUSEKEEPING_KINDS) {
      const plan = (await gather(env, kind)).plans[kind]
      if (plan.files.length === 0) continue
      try {
        reportArchive(plan, archivePlan(env, plan))
      } catch (error) {
        if (!(error instanceof Refusal)) throw error
        failed = true
        console.error(`lean-gate health: ${kind}: ${error.message}`)
      }
    }
    if (failed) {
      process.exitCode = 1
      return
    }
    fs.writeFileSync(mark, `${new Date(env.now).toISOString()}\n`)
    console.log('Housekeeping done. It runs again in 30 days.')
  })
}

function parseArgs(args) {
  const out = { cmd: 'list', json: false, workspace: undefined, id: undefined }
  const rest = [...args]
  if (rest[0] === 'fix' || rest[0] === 'housekeeping') out.cmd = rest.shift()
  while (rest.length > 0) {
    const a = rest.shift()
    if (a === '--json' && out.cmd === 'list') out.json = true
    else if (a === '--workspace' && rest.length > 0 && !rest[0].startsWith('--')) out.workspace = rest.shift()
    else if (out.cmd === 'fix' && out.id === undefined && !a.startsWith('-')) out.id = a
    else return undefined
  }
  return out.cmd === 'fix' && out.id === undefined ? undefined : out
}

export async function runHealth(args) {
  process.exitCode = 0
  const opts = parseArgs(args)
  if (opts === undefined) {
    for (const l of USAGE) console.error(l)
    process.exitCode = 2
    return
  }
  if (opts.workspace !== undefined && !fs.statSync(path.resolve(opts.workspace), { throwIfNoEntry: false })?.isDirectory()) {
    console.error(`lean-gate health: ${opts.workspace} is not a folder`)
    process.exitCode = 2
    return
  }
  const env = makeEnv({ workspace: opts.workspace })
  try {
    if (opts.cmd === 'fix') await runFix(env, opts.id)
    else if (opts.cmd === 'housekeeping') await runHousekeeping(env)
    else {
      const list = H.findings((await gather(env, undefined, { ms: LIST_MS })).facts)
      if (opts.json) console.log(JSON.stringify({ date: env.date, backups: env.backups, workspace: env.workspace ?? null, findings: list.map(f => ({ id: f.id, title: f.title, lines: f.lines, fix: f.fix })) }, null, 2))
      else for (const line of H.render(list, { backups: env.backups }, env.workspace !== undefined)) console.log(line)
    }
  } catch (error) {
    console.error(`lean-gate health: ${error instanceof Error ? error.message : String(error)}`)
    process.exitCode = 1
  }
}
