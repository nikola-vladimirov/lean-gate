// 4.0 P6 (D49): `lean-gate template list | new <type> <folder> | upgrade [--path <folder>] [--apply | --undo]`. A template is
// _templates/<type>/ with a TEMPLATE.md (type, version) and the ICM folder to copy: the vault's _templates/ is searched first (the
// folder next to _lean/, else the nearest one above), then the plugin's own. A project records `template: <type>@<version>` in its
// AGENTS.md, and what it got in setup/template.json (one fingerprint per file), since that is how an upgrade tells a file the owner
// never changed from one they did: the old version's files are kept nowhere else. Upgrade shows the plan (a dry run); --apply copies
// every file it will change into backups/template-<date>/, adds and updates files, stamps the new version and prints how to undo;
// --undo puts the project back as it was. A conflict and a keep are never touched, and nothing is ever removed. Every path comes from
// a template or a manifest, so it is checked (core/projectfiles.ts safeRel) and never written through a link. Exit codes: 0 done,
// 1 refused, 2 usage.
import * as fs from 'node:fs'
import * as path from 'node:path'
import { Buffer } from 'node:buffer'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { parseArgs } from 'node:util'
import { fileURLToPath } from 'node:url'
import * as J from './dist/jobs.js'
import * as F from './dist/projectfiles.js'
import * as T from './dist/templates.js'
import * as V from './dist/vault.js'
import { findVault } from './vault-cli.mjs'
import { isCredentials } from './shell-helpers.mjs'

const USAGE = [
  'lean-gate template list [--path <folder>]',
  'lean-gate template new <type> <folder>',
  'lean-gate template upgrade [--path <folder>] [--apply | --undo]',
]

const MAX_FILE = 1000000
const MAX_FILES = 500
const MAX_TOTAL = 20000000
const MAX_DEPTH = 8
const SHOWN = 40
const pluginRoot = path.dirname(path.dirname(fileURLToPath(import.meta.url))).replace(/\\/g, '/')

const slash = p => p.replace(/\\/g, '/')
const pad = n => String(n).padStart(2, '0')
const stamp = d => `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`
const quote = s => (/^[\w@%+=:,./-]+$/.test(s) ? s : `"${s.replace(/(["\\$`])/g, '\\$1')}"`)
const sha = buf => createHash('sha256').update(buf).digest('hex')
const keyOf = p => slash(p).toLowerCase()
const lstat = file => {
  try {
    return fs.lstatSync(file)
  } catch {
    return undefined
  }
}
// A folder, following a link: the template folders are the owner's own arrangement. What is inside a template never is followed.
const isFolder = file => {
  try {
    return fs.statSync(file).isDirectory()
  } catch {
    return false
  }
}
const names = dir => {
  try {
    return fs.readdirSync(dir)
  } catch {
    return []
  }
}
const stop = (code, text) => {
  console.error(`lean-gate: ${text}`)
  process.exitCode = code
}

// A plain file's bytes (not a link, not a folder), or why not.
function readPlain(file, max) {
  const st = lstat(file)
  if (st === undefined) return { missing: true, problem: 'missing' }
  if (!st.isFile()) return { problem: 'not a plain file' }
  if (st.size > max) return { problem: `over ${max} bytes` }
  return { buf: fs.readFileSync(file) }
}

// Through a temp file and a rename: a half-written file is never seen, and a link planted at the name is replaced, not followed.
function writeAtomic(file, buf) {
  const tmp = `${file}.${process.pid}.lean-tmp`
  try {
    fs.writeFileSync(tmp, buf, { flag: 'wx' })
    fs.renameSync(tmp, file)
  } catch (error) {
    fs.rmSync(tmp, { force: true })
    throw error
  }
}

// AGENTS.md as text, only when it reads back to the same bytes: a text edit of anything else could damage it.
function textOf(buf, name) {
  const text = buf.toString('utf8')
  if (!Buffer.from(text, 'utf8').equals(buf)) throw new Error(`${name} is not valid UTF-8`)
  return text
}

// What "the same file" means. Line endings do not count (a checkout can turn LF into CRLF), and AGENTS.md is read without its
// template: line, which every upgrade changes. shortcut: only AGENTS.md is read as text, and a file with a NUL byte is compared as
// it is; upgrade this when a template holds another file that is edited as text and carries its own version line.
function fingerprint(rel, buf) {
  if (buf.includes(0)) return sha(buf)
  const bytes = buf.toString('latin1').replace(/\r\n/g, '\n')
  if (rel !== 'AGENTS.md') return sha(Buffer.from(bytes, 'latin1'))
  return sha(Buffer.from(J.setFrontmatter(textOf(buf, 'AGENTS.md').replace(/\r\n/g, '\n'), { template: '-' }), 'utf8'))
}

const fingerprints = files => Object.fromEntries([...files].map(([rel, buf]) => [rel, fingerprint(rel, buf)]))

// ---- Finding and reading templates

const listOf = root => dir => {
  try {
    return fs.readdirSync(dir === '' ? root : `${root}/${dir}`, { withFileTypes: true }).map(e => ({ name: e.name, kind: e.isSymbolicLink() ? 'other' : e.isDirectory() ? 'dir' : e.isFile() ? 'file' : 'other' }))
  } catch {
    return []
  }
}

// The vault's _templates/ for work at `from`: next to the _lean/ above it, else the nearest _templates/ above it. D22: only a folder
// outside every repo counts (V.outsideRepos, the rule findVault follows), so a _templates/ that came with a clone is never offered.
function vaultTemplates(from) {
  const vault = findVault(from)
  return (vault === undefined ? V.outsideRepos(from, fs.existsSync) : [vault]).map(c => `${c}/_templates`).find(isFolder)
}

// The folders that hold templates for work at each of `froms`: the vault's _templates/ of each, then the plugin's own. A folder
// reached twice is listed once.
function templateRoots(...froms) {
  const real = p => fs.realpathSync.native(p)
  const roots = []
  const own = `${pluginRoot}/_templates`
  for (const root of [...froms.map(from => ({ where: 'the vault', dir: vaultTemplates(from) })), { where: 'the plugin', dir: isFolder(own) ? own : undefined }]) {
    if (root.dir !== undefined && !roots.some(r => real(r.dir) === real(root.dir))) roots.push(root)
  }
  return roots
}

// The first folder named `type` in the roots, looked for from the project's folder and then from where the command runs: a vault
// template hides a plugin one of the same name, usable or not.
function findTemplate(from, type) {
  for (const root of templateRoots(from, slash(process.cwd()))) {
    const dir = `${root.dir}/${type}`
    if (lstat(dir) !== undefined) return { ...root, dir }
  }
  return undefined
}

// A template folder's TEMPLATE.md: its type and version, or why it is not usable.
function loadTemplate(dir, type) {
  if (lstat(dir)?.isDirectory() !== true) return { problem: 'it is not a plain folder' }
  const meta = readPlain(`${dir}/TEMPLATE.md`, 64000)
  if (meta.buf === undefined) return { problem: meta.missing ? 'it has no TEMPLATE.md' : `TEMPLATE.md is ${meta.problem}` }
  return F.templateMeta(meta.buf.toString('utf8'), type)
}

// Every file of a template as bytes, by relative path. Links are named and left out; TEMPLATE.md, lean-gate's own manifest and any
// _lean/ folder are not part of a project. Or why the template cannot be used.
function readTree(dir) {
  const held = []
  // Named by the caller: a project without the template's folder must not look complete.
  const isHeld = n => isCredentials(n) && held.push(n) > 0
  const walk = F.walkBounded(listOf(dir), { maxFiles: MAX_FILES, maxDepth: MAX_DEPTH, skipDir: n => n === '.git' || n === 'node_modules' || n.toLowerCase() === '_lean' || isHeld(n) })
  if (walk.truncated) return { problem: `it has more than ${MAX_FILES} files` }
  if (walk.deeper) return { problem: `it has folders more than ${MAX_DEPTH} levels deep` }
  const rels = walk.files.filter(rel => rel !== 'TEMPLATE.md' && rel !== F.MANIFEST)
  const refused = rels.filter(rel => !F.safeRel(rel))
  if (refused.length > 0) return { problem: `it holds names lean-gate will not write: ${refused.slice(0, 5).join(', ')}` }
  // shortcut: a file over 1 MB refuses the whole template (a template is plain text); raise MAX_FILE when one needs a big file.
  const files = new Map()
  let total = 0
  for (const rel of rels) {
    const got = readPlain(`${dir}/${rel}`, MAX_FILE)
    if (got.buf === undefined) return { problem: `${rel} is ${got.problem}` }
    total += got.buf.length
    if (total > MAX_TOTAL) return { problem: `it holds more than ${MAX_TOTAL / 1000000} MB` }
    files.set(rel, got.buf)
  }
  if (!files.has('AGENTS.md')) return { problem: 'it has no AGENTS.md to start from' }
  return { files, links: walk.others, held }
}

// ---- Files inside a project

// The first folder on the way to `rel` that exists and is a link or not a folder; a part that does not exist is fine.
function badWay(root, rel) {
  let at = root
  for (const part of rel.split('/').slice(0, -1)) {
    at = `${at}/${part}`
    const st = lstat(at)
    if (st === undefined) return undefined
    if (!st.isDirectory()) return at.slice(root.length + 1)
  }
  return undefined
}

// The folders on the way to `rel` that do not exist yet, top first.
function missingDirs(root, rel) {
  const out = []
  let at = root
  for (const part of rel.split('/').slice(0, -1)) {
    at = `${at}/${part}`
    if (lstat(at) === undefined) out.push(at.slice(root.length + 1))
  }
  return out
}

// A project file as the upgrade sees it: its bytes, that it is missing, or why it cannot be compared or written.
function projectFile(project, rel) {
  const bad = badWay(project, rel)
  if (bad !== undefined) return { problem: `${bad} is a link or not a folder` }
  const got = readPlain(`${project}/${rel}`, MAX_FILE)
  return got.missing ? { missing: true } : got.buf === undefined ? { problem: got.problem } : { buf: got.buf }
}

const listLines = (name, why, items) => {
  console.log(items.length === 0 ? `${name}: none` : `${name} (${items.length}): ${why}`)
  for (const rel of items.slice(0, SHOWN)) console.log(`  ${rel}`)
  if (items.length > SHOWN) console.log(`  and ${items.length - SHOWN} more`)
}

function usage(message) {
  if (message !== undefined) console.error(message)
  for (const line of USAGE) console.error(line)
  process.exitCode = 2
}

// ---- template list

function runList(args) {
  const { values } = parseArgs({ args, options: { path: { type: 'string' } }, allowPositionals: false, strict: true })
  const from = slash(path.resolve(values.path ?? process.cwd()))
  const roots = templateRoots(from)
  if (roots.length === 0) {
    console.log(`no templates: there is no _templates/ folder at or above ${from}, and the plugin ships none`)
    return
  }
  const seen = new Set()
  for (const root of roots) {
    console.log(`in ${root.where} (${root.dir}):`)
    const dirs = names(root.dir).filter(n => lstat(`${root.dir}/${n}`)?.isDirectory()).sort()
    if (dirs.length === 0) console.log('  none')
    for (const n of dirs) {
      const meta = T.TYPE.test(n) ? loadTemplate(`${root.dir}/${n}`, n) : { problem: 'the folder name is not lower-case letters, digits and dashes' }
      if (seen.has(n)) console.log(`  ${n}: not used, the vault has a template with this name`)
      else if ('problem' in meta) console.log(`  ${n}: not usable: ${meta.problem}`)
      else console.log(`  ${n} ${meta.version}`)
      seen.add(n)
    }
  }
}

// ---- template new

const inside = (parent, child) => {
  const rel = path.relative(parent, child)
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel))
}
const insideGit = dir => {
  try {
    return execFileSync('git', ['-C', dir, 'rev-parse', '--is-inside-work-tree'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 10000 }).trim() === 'true'
  } catch {
    return false
  }
}

function runNew(args) {
  const { positionals } = parseArgs({ args, options: {}, allowPositionals: true, strict: true })
  const [type, folder] = positionals
  if (positionals.length !== 2 || type === undefined || folder === undefined) return usage()
  if (!T.TYPE.test(type)) return stop(1, 'template new: a template name is lower-case letters, digits and dashes')
  const dest = slash(path.resolve(folder))
  const found = findTemplate(dest, type)
  if (found === undefined) return stop(1, `template new: no template named ${type} in the vault's _templates/ or the plugin's (lean-gate template list shows them)`)
  const meta = loadTemplate(found.dir, type)
  if ('problem' in meta) return stop(1, `template new: ${type} cannot be used: ${meta.problem}`)
  const tree = readTree(found.dir)
  if (tree.files === undefined) return stop(1, `template new: ${type} cannot be used: ${tree.problem}`)
  const agents = textOf(tree.files.get('AGENTS.md'), 'AGENTS.md')
  const hashes = fingerprints(tree.files)
  if (!isFolder(path.dirname(dest))) return stop(1, `template new: ${path.dirname(dest)} does not exist: a new project goes in a folder that is made inside an existing one`)
  const here = lstat(dest)
  if (here !== undefined && !here.isDirectory()) return stop(1, `template new: ${dest} is not a folder`)
  if (here !== undefined && names(dest).length > 0) return stop(1, `template new: ${dest} is not empty: a new project starts in a new, empty folder`)
  const real = fs.realpathSync.native(found.dir)
  const target = here === undefined ? path.join(fs.realpathSync.native(path.dirname(dest)), path.basename(dest)) : fs.realpathSync.native(dest)
  if (inside(real, target) || inside(target, real)) return stop(1, `template new: ${dest} and the template folder hold each other`)
  if (here === undefined) fs.mkdirSync(dest)
  for (const rel of [...tree.files.keys()].sort()) {
    const file = `${dest}/${rel}`
    fs.mkdirSync(path.dirname(file), { recursive: true })
    const bytes = rel === 'AGENTS.md' ? Buffer.from(T.stampTemplate(agents, type, meta.version), 'utf8') : tree.files.get(rel)
    fs.writeFileSync(file, bytes, { flag: 'wx' })
  }
  fs.mkdirSync(`${dest}/setup`, { recursive: true })
  fs.writeFileSync(`${dest}/${F.MANIFEST}`, F.renderManifest(type, meta.version, hashes), { flag: 'wx' })
  console.log(`created ${dest} from the ${type} template ${meta.version} (${tree.files.size} files; ${found.where})`)
  console.log(`AGENTS.md now says template: ${type}@${meta.version}, which is how a later lean-gate template upgrade finds this template`)
  if (tree.links.length > 0) console.log(`not copied (a link is never followed): ${tree.links.slice(0, 5).join(', ')}`)
  if (tree.held.length > 0) console.log('not copied: the folder of the template named credentials, which lean-gate does not open')
  if (insideGit(dest)) console.log(`note: ${dest} is inside a git repository, so the project's AGENTS.md and setup/ folder become part of it; lean-gate keeps its files next to a code repo, not in it`)
  console.log(`next: lean-gate project status --path ${quote(dest)} lists what is waiting on you; lean-gate project check --path ${quote(dest)} checks where a helper starts`)
}

// ---- template upgrade

// What upgrading the project would do, or why not. Reads only: the project's files that the template knows, and the template.
function buildPlan(project) {
  const agentsFile = readPlain(`${project}/AGENTS.md`, 200000)
  if (agentsFile.buf === undefined) return { problem: agentsFile.missing ? `there is no AGENTS.md in ${project}` : `AGENTS.md is ${agentsFile.problem}` }
  const agents = textOf(agentsFile.buf, 'AGENTS.md')
  const now = T.templateOf(agents)
  if (now === undefined) return { problem: 'AGENTS.md has no template: <type>@<version> line (version as 1.0), so lean-gate cannot tell which template this project came from' }
  const found = findTemplate(project, now.type)
  if (found === undefined) return { problem: `the template ${now.type} is not in the vault's _templates/ or the plugin's (lean-gate template list shows them)` }
  const meta = loadTemplate(found.dir, now.type)
  if ('problem' in meta) return { problem: `the template ${now.type} cannot be used: ${meta.problem}` }
  const order = T.compareVersions(now.version, meta.version)
  if (order > 0) return { problem: `the project is at ${now.version}, newer than the template (${meta.version}): there is nothing to upgrade` }
  if (order === 0) return { current: now }
  const tree = readTree(found.dir)
  if (tree.files === undefined) return { problem: `the template ${now.type} cannot be used: ${tree.problem}` }
  const fresh = fingerprints(tree.files)
  const man = F.parseManifest(readPlain(`${project}/${F.MANIFEST}`, MAX_FILE).buf?.toString('utf8'))
  const known = !('problem' in man) && man.type === now.type && man.version === now.version
  const note = known ? undefined : 'problem' in man && man.problem === `no ${F.MANIFEST}` ? `there is no ${F.MANIFEST}, so lean-gate cannot tell which files you changed: it only adds what is missing` : `${F.MANIFEST} does not match template: ${now.type}@${now.version} in AGENTS.md, so lean-gate cannot tell which files you changed: it only adds what is missing`
  const old = known ? man.files : {}
  const mine = {}
  const blocked = []
  for (const rel of [...new Set([...Object.keys(fresh), ...Object.keys(old)])].sort()) {
    const got = projectFile(project, rel)
    if (got.missing) continue
    if (got.buf === undefined) blocked.push(`${rel} (${got.problem})`)
    else mine[rel] = fingerprint(rel, got.buf)
  }
  const plan = T.upgradePlan(mine, old, fresh)
  const blockedPaths = new Set(blocked.map(b => b.slice(0, b.indexOf(' ('))))
  plan.add = plan.add.filter(rel => !blockedPaths.has(rel))
  return { project, now, to: meta.version, found, tree, fresh, plan, blocked, note, agents }
}

function showPlan(p) {
  console.log(`project: ${p.project}`)
  console.log(`template: ${p.now.type}, from ${p.now.version} to ${p.to} (${p.found.dir})`)
  if (p.note !== undefined) console.log(`note: ${p.note}`)
  listLines('add', 'in the new version and not in the project', p.plan.add)
  listLines('update', 'you never changed it and the template did, so the new version replaces it', p.plan.update)
  listLines('conflict', `you changed it and the template did too, so it is left alone; the new version is in ${p.found.dir}`, p.plan.conflict)
  listLines('keep', 'the same in both, yours alone, or dropped from the new version; left alone', p.plan.keep)
  if (p.blocked.length > 0) listLines('blocked', 'it cannot be compared or written; left alone', p.blocked)
  console.log(`AGENTS.md also gets template: ${p.now.type}@${p.to}, the only change to a file in conflict or kept`)
}

// Backups go in the vault's backups/ when the vault is a folder above the project, else beside the project (never inside it). The
// first one is where --apply writes; --undo looks in both.
const backupRoots = project => {
  const vault = findVault(project)
  const beside = `${slash(path.dirname(project))}/backups`
  return [...new Set([vault === undefined || keyOf(vault) === keyOf(project) ? beside : `${vault}/backups`, beside])]
}

function makeBackupDir(root) {
  fs.mkdirSync(root, { recursive: true })
  const base = `${root}/template-${stamp(new Date())}`
  for (let n = 1; n < 100; n++) {
    const dir = n === 1 ? base : `${base}-${n}`
    try {
      fs.mkdirSync(dir)
      return dir
    } catch (error) {
      if (error.code !== 'EEXIST') throw error
    }
  }
  throw new Error(`no free backup folder name under ${root}`)
}

function applyPlan(p) {
  const { project, now, to, plan } = p
  const writes = new Map()
  for (const rel of [...plan.add, ...plan.update]) writes.set(rel, p.tree.files.get(rel))
  // The stamp always goes in: on the template's own text when the owner never changed AGENTS.md, else on theirs.
  writes.set('AGENTS.md', Buffer.from(T.stampTemplate(plan.update.includes('AGENTS.md') ? textOf(p.tree.files.get('AGENTS.md'), 'AGENTS.md') : p.agents, now.type, to), 'utf8'))
  writes.set(F.MANIFEST, Buffer.from(F.renderManifest(now.type, to, p.fresh), 'utf8'))
  // Every check that can refuse comes before the first write.
  const before = {}
  const problems = []
  for (const rel of writes.keys()) {
    const got = projectFile(project, rel)
    if (got.problem !== undefined) problems.push(`${rel}: ${got.problem}`)
    else if (got.buf !== undefined) before[rel] = sha(got.buf)
    else if (!plan.add.includes(rel) && rel !== F.MANIFEST) problems.push(`${rel}: it is gone since the plan was made`)
  }
  for (const rel of plan.add) if (before[rel] !== undefined) problems.push(`${rel}: it exists, so it is not an add`)
  if (problems.length > 0) return stop(1, `template upgrade: nothing was changed: ${problems.slice(0, 5).join('; ')}`)
  const changed = [...writes.keys()].filter(rel => before[rel] !== undefined).sort()
  const added = [...writes.keys()].filter(rel => before[rel] === undefined).sort()
  const dirs = [...new Set([...writes.keys()].flatMap(rel => missingDirs(project, rel)))].sort()
  const backup = makeBackupDir(backupRoots(project)[0])
  for (const rel of changed) {
    fs.mkdirSync(path.dirname(`${backup}/files/${rel}`), { recursive: true })
    fs.copyFileSync(`${project}/${rel}`, `${backup}/files/${rel}`, fs.constants.COPYFILE_EXCL)
  }
  // The undo record first, so a run that stops half way can still be undone.
  const record = { project, type: now.type, from: now.version, to, date: new Date().toISOString(), changed, added, dirs, wrote: Object.fromEntries([...writes].map(([rel, bytes]) => [rel, sha(bytes)])) }
  fs.writeFileSync(`${backup}/undo.json`, `${JSON.stringify(record, null, 2)}\n`, { flag: 'wx' })
  // The stamp last: a run that stops before it is simply run again.
  const order = [...plan.add, ...plan.update].filter(rel => rel !== 'AGENTS.md').concat([F.MANIFEST, 'AGENTS.md'])
  for (const rel of order) {
    const file = `${project}/${rel}`
    fs.mkdirSync(path.dirname(file), { recursive: true })
    const got = readPlain(file, MAX_FILE)
    if ((got.buf === undefined ? undefined : sha(got.buf)) !== before[rel]) throw new Error(`${rel} changed while the upgrade ran; run it again (nothing is lost: ${backup} holds what was there)`)
    writeAtomic(file, writes.get(rel))
  }
  console.log(`upgraded ${now.type} from ${now.version} to ${to}: added ${plan.add.length}, updated ${plan.update.length} (and the stamp in AGENTS.md); left alone ${plan.conflict.length} in conflict and ${plan.keep.length} kept`)
  console.log(`backup: ${backup} (${changed.length} files copied)`)
  console.log(`undo: lean-gate template upgrade --path ${quote(project)} --undo`)
}

// The newest upgrade of this project that has not been undone: its folder and record, or why not.
function lastUpgrade(project) {
  let best
  for (const root of backupRoots(project)) {
    for (const name of names(root).filter(n => /^template-\d{8}-\d{6}(-\d\d?)?$/.test(n))) {
      const dir = `${root}/${name}`
      let rec
      try {
        rec = JSON.parse(readPlain(`${dir}/undo.json`, MAX_FILE).buf?.toString('utf8') ?? '')
      } catch {
        continue
      }
      if (rec === null || typeof rec !== 'object' || typeof rec.project !== 'string' || keyOf(rec.project) !== keyOf(project)) continue
      if (best === undefined || name > best.name) best = { name, dir, rec }
    }
  }
  return best ?? { problem: `there is no upgrade of ${project} to undo (looked in ${backupRoots(project).join(' and ')})` }
}

// A record read back from a file is checked like any input: only safe paths and real fingerprints.
function recordProblem(rec) {
  const rels = [...(Array.isArray(rec.changed) ? rec.changed : []), ...(Array.isArray(rec.added) ? rec.added : []), ...(Array.isArray(rec.dirs) ? rec.dirs : [])]
  const wrote = rec.wrote !== null && typeof rec.wrote === 'object' ? rec.wrote : undefined
  const ok = Array.isArray(rec.changed) && Array.isArray(rec.added) && Array.isArray(rec.dirs) && wrote !== undefined
    && rels.every(rel => typeof rel === 'string' && F.safeRel(rel)) && Object.entries(wrote).every(([rel, h]) => F.safeRel(rel) && /^[0-9a-f]{64}$/.test(h))
  return ok ? undefined : 'undo.json is not what lean-gate writes'
}

function moveFile(from, to) {
  fs.mkdirSync(path.dirname(to), { recursive: true })
  try {
    fs.renameSync(from, to)
  } catch (error) {
    if (error.code !== 'EXDEV') throw error
    fs.copyFileSync(from, to, fs.constants.COPYFILE_EXCL)
    if (sha(fs.readFileSync(from)) !== sha(fs.readFileSync(to))) throw new Error(`could not move ${from}`, { cause: error })
    fs.unlinkSync(from)
  }
}

function runUndo(project) {
  const last = lastUpgrade(project)
  if (last.problem !== undefined) return stop(1, `template upgrade: ${last.problem}`)
  const { dir, rec } = last
  const bad = recordProblem(rec)
  if (bad !== undefined) return stop(1, `template upgrade: ${dir}: ${bad}`)
  const current = rel => {
    const got = projectFile(project, rel)
    return got.problem !== undefined ? 'bad' : got.buf === undefined ? null : sha(got.buf)
  }
  // All or nothing: a file edited since the upgrade is the owner's, so the whole undo waits for them.
  const moved = []
  for (const rel of rec.changed) {
    const saved = readPlain(`${dir}/files/${rel}`, MAX_FILE)
    const now = current(rel)
    if (saved.buf === undefined) return stop(1, `template upgrade: the backup of ${rel} is gone from ${dir}: nothing was undone`)
    if (now !== rec.wrote[rel] && now !== sha(saved.buf)) moved.push(rel)
  }
  for (const rel of rec.added) {
    const now = current(rel)
    if (now !== null && now !== rec.wrote[rel]) moved.push(rel)
  }
  if (moved.length > 0) return stop(1, `template upgrade: ${moved.slice(0, 5).join(', ')} changed since the upgrade, so nothing was undone. The backup is in ${dir}: copy a file back by hand if you want it`)
  for (const rel of rec.changed) {
    const saved = readPlain(`${dir}/files/${rel}`, MAX_FILE).buf
    if (current(rel) !== sha(saved)) writeAtomic(`${project}/${rel}`, saved)
  }
  for (const rel of rec.added) if (current(rel) !== null) moveFile(`${project}/${rel}`, `${dir}/undone/${rel}`)
  for (const rel of [...rec.dirs].reverse()) {
    try {
      fs.rmdirSync(`${project}/${rel}`)
    } catch {
      // not empty: it holds something of the owner's
    }
  }
  fs.renameSync(`${dir}/undo.json`, `${dir}/undo.undone.json`)
  console.log(`undone: ${project} is back as it was before the upgrade from ${rec.from} to ${rec.to}; what the upgrade added is kept in ${dir}/undone`)
}

function runUpgrade(args) {
  const { values } = parseArgs({ args, options: { path: { type: 'string' }, apply: { type: 'boolean' }, undo: { type: 'boolean' } }, allowPositionals: false, strict: true })
  if (values.apply === true && values.undo === true) return usage('template upgrade: --apply and --undo do not go together')
  const project = slash(path.resolve(values.path ?? process.cwd()))
  if (!isFolder(project)) return stop(1, `template upgrade: ${project} is not a folder`)
  if (values.undo === true) return runUndo(project)
  const p = buildPlan(project)
  if (p.problem !== undefined) return stop(1, `template upgrade: ${p.problem}`)
  if (p.current !== undefined) {
    console.log(`up to date: ${project} is at ${p.current.type} ${p.current.version}, the template's version`)
    return
  }
  console.log(values.apply === true ? 'template upgrade' : 'template upgrade (dry run: nothing is written)')
  showPlan(p)
  if (values.apply !== true) {
    console.log(`command: lean-gate template upgrade --path ${quote(project)} --apply`)
    return
  }
  applyPlan(p)
}

// The card's template line (lean-gate project status): which template the project came from and whether there is a newer one.
export function templateLine(project, agents) {
  const now = T.templateOf(agents ?? '')
  if (now === undefined) return undefined
  const found = findTemplate(project, now.type)
  const meta = found === undefined ? undefined : loadTemplate(found.dir, now.type)
  if (meta === undefined || 'problem' in meta) return `template: ${now.type} ${now.version} (that template is not found, so lean-gate cannot say if there is a newer one)`
  const order = T.compareVersions(now.version, meta.version)
  if (order < 0) return `template: ${now.type} ${now.version} (the template has ${meta.version}: lean-gate template upgrade --path ${quote(project)})`
  return `template: ${now.type} ${now.version} (${order === 0 ? 'up to date' : `newer than the template, which has ${meta.version}`})`
}

export function runTemplate(args = []) {
  process.exitCode = 0
  const [cmd = '', ...rest] = args
  const table = { list: runList, new: runNew, upgrade: runUpgrade }
  if (!Object.hasOwn(table, cmd)) return usage()
  try {
    table[cmd](rest)
  } catch (error) {
    // A wrong option is a usage error; anything else (a file that cannot be read or written) is a refusal with its message.
    if (error?.code?.startsWith('ERR_PARSE_ARGS')) usage(error.message)
    else stop(1, `template ${cmd}: ${error instanceof Error ? error.message : String(error)}`)
  }
}
