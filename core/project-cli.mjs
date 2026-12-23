/* eslint-disable security/detect-non-literal-fs-filename, security/detect-object-injection -- security-ok: the files of the folder the command was run on, the settings and the registry */
import * as fs from 'node:fs'
import * as fsp from 'node:fs/promises'
import * as path from 'node:path'
import * as os from 'node:os'
import { Buffer } from 'node:buffer'
import { parseArgs } from 'node:util'
import { fileURLToPath } from 'node:url'
import { execFileSync } from 'node:child_process'
import * as P from './dist/project.js'
import * as F from './dist/projectfiles.js'
import * as G from './dist/stages.js'
import { hookRefs } from './dist/health.js'
import { findRemote, modeNames } from './dist/modes.js'
import { isPlaceholder, placeholderTitle } from './dist/placeholders.js'
import * as R from './dist/projectsmd.js'
import { PACK_NAME } from './dist/rules.js'
import { twoReadCheck } from './dist/tworead.js'
import { projectRegistry, readStrict, replaceFile } from './shell-helpers.mjs'
import { globalWithLean, sharedFor, writeSettings } from './vault-cli.mjs'
import { templateLine } from './templates-cli.mjs'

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
  'lean-gate project check [--path <folder>]',
  'lean-gate project questions [--path <folder>]',
  'lean-gate project answer <id> <answer> [--path <folder>]',
  'lean-gate project links [--path <folder>] [--apply]',
  'lean-gate project list',
  'lean-gate project unregister [--path <folder>] [--yes]',
]
function usage(message) {
  if (message !== undefined) console.error(message)
  for (const line of USAGE) console.error(line)
  process.exitCode = 2
}

function claudePaths() {
  const claudeDir = slash(process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude'))
  return {
    claudeDir,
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
  // 5.0 E6: with a vault the registry is PROJECTS.md and the json entries with no row. A broken lean-projects.json is passed as it
  // is, so setup names it.
  const reg = projectRegistry(dir)
  return {
    dir,
    names,
    files,
    remote: await findRemote(read, dir),
    registry: reg.vault === undefined || P.registryList(reg.raw) === undefined ? reg.raw : JSON.stringify(reg.projects),
    ...(reg.vault === undefined ? {} : { vault: reg.vault }),
    // 4.0 P1: detection sees the settings as lean-gate reads them, `_lean/` first.
    global: globalWithLean(global, dir),
    rawGlobal: global,
    packs: [...new Set([...packNames(join(pluginRoot, 'packs')), ...packNames(paths.userPacks)])].sort(),
  }
}

// A backup of the old file, then a temp file and a rename, as lean-gate mode writes the global file.
// One that is there and cannot be read as UTF-8 is left as it is: the new text was made from what was read, so it would lose the rest.
function writeFile(file, text, backups) {
  if (fs.existsSync(file)) {
    try {
      readStrict(file)
    } catch {
      throw new Error(`${file} cannot be read as UTF-8 text, so it is left as it is`)
    }
  }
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
  replaceFile(file, text)
  return backup
}

const quote = s => (/^[\w@%+=:,./-]+$/.test(s) ? s : `"${s.replace(/(["\\$`])/g, '\\$1')}"`)

// PROJECTS.md with the folder registered: its retired row is active again, else a new row; the name stays as an alias.
function addedRow(text, vault, dir, name) {
  const there = R.projectRows(text, vault).some(r => r.path.toLowerCase() === dir.toLowerCase())
  const next = there ? R.setStatus(text, vault, dir, 'active') : R.addProjectRow(text, { name, folder: R.folderCell(dir, vault), status: 'active' })
  return R.addAliases(next, vault, dir, [name])
}

// 5.0 E6: takes a folder out of the registry: its row in PROJECTS.md is marked retired and its lean-projects.json entry goes (the
// file backed up). Nothing is removed from the vault. Without --yes only the plan is shown.
function unregister(dir, yes) {
  const paths = claudePaths()
  const reg = projectRegistry(dir)
  const same = p => p.replace(/\\/g, '/').replace(/(.)\/+$/, '$1').toLowerCase() === dir.toLowerCase()
  const list = P.registryList(reg.raw)
  if (list === undefined) return fail('unregister: lean-projects.json is not a JSON list; fix it by hand first')
  const left = list.filter(o => typeof o?.path !== 'string' || !same(o.path))
  const row = reg.vault !== undefined && R.parseProjects(reg.text ?? '', reg.vault).some(p => same(p.path))
  if (!row && left.length === list.length) {
    console.log(`${dir} is not registered: nothing to change`)
    return
  }
  console.log(yes ? 'lean-gate project unregister' : 'lean-gate project unregister (dry run: nothing is written)')
  console.log(`folder: ${dir}`)
  if (row) console.log(`will: set the Status of its row in ${reg.vault}/PROJECTS.md to retired`)
  if (left.length !== list.length) console.log(`will: take its entry out of ${paths.registry} (a backup is kept)`)
  if (!yes) {
    console.log(`command: lean-gate project unregister --path ${quote(dir)} --yes`)
    console.log(`unregistering is the owner's: run the command in a terminal, or file it with: lean-gate request add ${quote(`Unregister ${dir.split('/').pop()}`)} -- lean-gate project unregister --path ${quote(dir)} --yes`)
    return
  }
  if (row) writeFile(`${reg.vault}/PROJECTS.md`, R.setStatus(reg.text, reg.vault, dir, `retired ${today()}`), paths.backups)
  if (left.length !== list.length) writeFile(paths.registry, `${JSON.stringify(left, null, 2)}\n`, paths.backups)
  console.log('unregistered')
}

// ---- 4.0 P6 (D45 to D50): what a project holds for lean-gate. The rules are pure, in core/projectfiles.ts.

const lstat = file => {
  try {
    return fs.lstatSync(file)
  } catch {
    return undefined
  }
}
const names = dir => {
  try {
    return fs.readdirSync(dir)
  } catch {
    return []
  }
}
// A plain file's text, never through a link and at most `max` bytes: what a project holds is not trusted to be small or honest.
function readPlain(file, max = 200000) {
  const st = lstat(file)
  return st?.isFile() && st.size <= max ? fs.readFileSync(file, 'utf8') : undefined
}
// The first bytes of a file as text (a cut multi-byte letter at the end does not matter: only the first lines are read).
async function firstBytes(file, count) {
  let handle
  try {
    handle = await fsp.open(file, 'r')
    const buf = Buffer.alloc(count)
    return buf.toString('utf8', 0, (await handle.read(buf, 0, count, 0)).bytesRead)
  } catch {
    return undefined
  } finally {
    await handle?.close()
  }
}
// Text from a file or a setting, one line, no control characters: it goes to a terminal.
const plain = s => [...s].map(c => (c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127 ? ' ' : c)).join('').slice(0, 200)
const entriesOf = root => dir => {
  try {
    return fs.readdirSync(dir === '' ? root : `${root}/${dir}`, { withFileTypes: true }).map(e => ({ name: e.name, kind: e.isSymbolicLink() ? 'other' : e.isDirectory() ? 'dir' : e.isFile() ? 'file' : 'other' }))
  } catch {
    return []
  }
}

// D45: the Markdown files whose first line is <!-- needs-input -->: what still waits for the owner. At most 2000 files and 6 folders
// deep, shallow files first; node_modules, .git, vendor, _lean, _templates and Credentials (lean-gate never opens a file there) are
// not read; a link is never followed. shortcut: only the first 2 KB of a file are read, so a title below that falls back to the file
// name; read more when that happens in real notes.
const SCAN_SKIP = new Set(['node_modules', '.git', 'vendor', '_lean', '_templates', 'credentials'])
const SCAN_FILES = 2000
const SCAN_DEPTH = 6
const SHOWN = 200
async function placeholdersIn(dir) {
  const walk = F.walkBounded(entriesOf(dir), { maxFiles: SCAN_FILES, maxDepth: SCAN_DEPTH, skipDir: n => SCAN_SKIP.has(n.toLowerCase()) })
  const notes = walk.files.filter(f => /\.md$/i.test(f))
  const found = []
  // 16 files at once: on a disk that has not read them lately this is several times faster than one by one.
  for (let i = 0; i < notes.length; i += 16) {
    const texts = await Promise.all(notes.slice(i, i + 16).map(async rel => ({ rel, text: await firstBytes(`${dir}/${rel}`, 2048) })))
    for (const { rel, text } of texts) if (text !== undefined && isPlaceholder(text)) found.push({ rel, title: placeholderTitle(rel, text) })
  }
  return { found, walk }
}

function waitingLines({ found, walk }) {
  const out = [found.length === 0 ? 'waiting on you: nothing (no Markdown file starts with <!-- needs-input -->)' : `waiting on you: ${found.length} ${found.length === 1 ? 'file starts' : 'files start'} with <!-- needs-input -->`]
  for (const f of found.slice(0, SHOWN)) out.push(`  ${plain(f.rel)}: ${plain(f.title)}`)
  if (found.length > SHOWN) out.push(`  and ${found.length - SHOWN} more`)
  if (walk.truncated) out.push(`  only the first ${SCAN_FILES} files were looked at: run this inside a smaller folder to see the rest`)
  if (walk.deeper) out.push(`  folders more than ${SCAN_DEPTH} levels down were not looked at`)
  return out
}

// D46: setup/questions.md. Read and written only as a plain file, and only inside the project's own setup/ folder.
const questionsPath = dir => `${dir}/${F.QUESTIONS}`
function readQuestions(dir) {
  if (lstat(questionsPath(dir)) === undefined) return {}
  const text = readPlain(questionsPath(dir))
  return text === undefined ? { problem: `${F.QUESTIONS} is a link, a folder or over 200000 bytes, so lean-gate will not read or write it` } : { text }
}
function writeQuestions(dir, text) {
  const folder = lstat(`${dir}/setup`)
  if (folder !== undefined && !folder.isDirectory()) throw new Error('setup is a link or a file, so lean-gate will not write in it')
  writeFile(questionsPath(dir), text)
}
function showQuestions(text) {
  const items = F.parseQuestions(text)
  console.log(`${F.QUESTIONS}: ${items.filter(i => !i.done).length} open, ${items.filter(i => i.done).length} answered`)
  for (const i of items) console.log(`  ${i.done ? 'answered' : 'open    '} ${i.id}: ${plain(i.done ? i.answer ?? '(ticked, with no answer written)' : i.text)}`)
}
const fail = text => {
  console.error(`lean-gate project: ${text}`)
  process.exitCode = 1
}

// project questions: the file with every question detection asks (new, or the missing ones added), what is answered kept.
function questionsCmd(dir, facts, detection) {
  const old = readQuestions(dir)
  if (old.problem !== undefined) return fail(old.problem)
  const next = F.syncQuestions(old.text, P.questions(detection, facts), detection.name)
  if (next === old.text) console.log(`${F.QUESTIONS} is up to date`)
  else {
    writeQuestions(dir, next)
    console.log(`${old.text === undefined ? 'wrote' : 'updated'} ${questionsPath(dir)}`)
  }
  showQuestions(next)
}

// project answer <id> <answer>: ticks the question and writes the answer on its line; the file is made first when there is none.
function answerCmd(dir, facts, detection, words) {
  const [id, ...rest] = words
  if (id === undefined || !/^[a-z][a-z0-9-]{0,30}$/.test(id) || rest.length === 0) return usage('lean-gate project answer <id> <answer>: the id is a question in setup/questions.md')
  let answer = rest.join(' ')
  if (id === 'mode') {
    const known = modeNames(facts.global.modes)
    const hit = known.find(n => n.toLowerCase() === answer.trim().toLowerCase())
    if (hit === undefined) return fail(`unknown mode ${plain(answer)} (${known.join(', ')})`)
    answer = hit
  }
  const old = readQuestions(dir)
  if (old.problem !== undefined) return fail(old.problem)
  const done = F.answerQuestion(F.syncQuestions(old.text, P.questions(detection, facts), detection.name), id, answer)
  if (done.text === undefined) return fail(done.problem)
  writeQuestions(dir, done.text)
  console.log(`answered ${id}: ${plain(answer.trim())}`)
  showQuestions(done.text)
}

// What detect and setup take from the file: the questions to skip, and the answers.
function answersOf(dir) {
  const text = readQuestions(dir).text
  return text === undefined ? {} : F.answersOf(F.parseQuestions(text))
}

// D47: the entry file (CLAUDE.md, else AGENTS.md; a CLAUDE.md that imports AGENTS.md counts as one with it) names CONTEXT.md or a
// stage, and that file names what to read next. Returns twoReadCheck's answer and whether CLAUDE.md imported AGENTS.md.
function twoRead(dir) {
  const files = {}
  for (const name of ['CLAUDE.md', 'AGENTS.md', 'CONTEXT.md']) {
    const text = readPlain(`${dir}/${name}`)
    if (text !== undefined) files[name] = text
  }
  for (const s of G.listStages(names(`${dir}/stages`).filter(n => lstat(`${dir}/stages/${n}`)?.isDirectory()))) {
    const text = readPlain(`${dir}/stages/${s.dir}/CONTEXT.md`)
    if (text !== undefined) files[`stages/${s.dir}/CONTEXT.md`] = text
  }
  const imports = files['CLAUDE.md'] !== undefined && files['AGENTS.md'] !== undefined && files['CLAUDE.md'].split(/\r?\n/).some(l => l.trim() === '@AGENTS.md')
  if (imports) files['CLAUDE.md'] += `\n${files['AGENTS.md']}`
  return { r: twoReadCheck(files), imports }
}

// project check: read only; exit 1 when a fresh helper would not find where to start in two reads.
function check(dir) {
  const { r, imports } = twoRead(dir)
  console.log(r.pass ? `two-read check: pass (${r.steps.join(', then ')})` : `two-read check: fail: ${r.problem}`)
  if (!r.pass && r.steps.length > 0) console.log(`  read so far: ${r.steps.join(', then ')}`)
  if (imports) console.log('  CLAUDE.md imports AGENTS.md, so the two count as one read')
  process.exitCode = r.pass ? 0 : 1
}

// D15: where the skill set of this type is parked, what stands at <project>/.claude/skills, and what that means.
function skillState(dir, paths, detection) {
  const set = F.skillSet(detection.type)
  const root = slash(process.env.LEAN_SKILLS_OFF || join(paths.claudeDir, 'skills-off'))
  const parked = set === undefined ? undefined : `${root}/${set}`
  const link = `${dir}/.claude/skills`
  const real = p => {
    try {
      return fs.realpathSync.native(p)
    } catch {
      return undefined
    }
  }
  const here = lstat(link)
  const target = here?.isSymbolicLink() ? real(link) : undefined
  const state = F.linkState(here === undefined ? { kind: 'none' } : here.isSymbolicLink() ? { kind: 'link', same: parked !== undefined && target !== undefined && target === real(parked) } : { kind: here.isDirectory() ? 'dir' : 'file' })
  return { set, parked, link, state, target, count: parked === undefined ? 0 : names(parked).filter(n => !n.startsWith('.')).length, unneeded: set === undefined && target !== undefined && target === real(`${root}/wp`) }
}

function skillsLine(s) {
  if (s.set === undefined) return s.unneeded ? 'skills: none for this kind of project, but .claude/skills links to the wp skills (lean-gate project links)' : 'skills: none for this kind of project'
  return `skills: the ${s.set} set: ${{ missing: 'not linked here (lean-gate project links)', linked: 'linked', 'other-link': '.claude/skills links somewhere else', folder: '.claude/skills is a real folder', file: '.claude/skills is a file' }[s.state]}`
}

async function cardLines(dir, paths, facts, detection) {
  const out = [`type: ${detection.type}${detection.evidence.type ? ` (${detection.evidence.type})` : ''}`]
  const tpl = templateLine(dir, facts.files['AGENTS.md'])
  if (tpl !== undefined) out.push(tpl)
  out.push(skillsLine(skillState(dir, paths, detection)))
  const { vault, asked, registered } = sharedFor(dir)
  out.push(...F.sharedLines(asked, vault, n => lstat(`${vault}/_lean/shared/${n}`)?.isDirectory() === true))
  // 4.0 review fix 6: what AGENTS.md lists counts only for a registered project
  if (asked.length > 0 && !registered) out.push('  not used: shared data needs a registered project (lean-gate project setup)')
  const q = readQuestions(dir).text
  if (q !== undefined) {
    const items = F.parseQuestions(q)
    out.push(`setup questions: ${items.filter(i => !i.done).length} open, ${items.filter(i => i.done).length} answered (${F.QUESTIONS})`)
  }
  out.push(...waitingLines(await placeholdersIn(dir)))
  return out
}

const git = (dir, args) => {
  try {
    return execFileSync('git', ['-C', dir, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 10000 }).trim()
  } catch {
    return undefined
  }
}

// The line that keeps the link out of git, and the exclude file it goes in: nothing when the folder is in no repository.
function excludePlan(dir) {
  const top = git(dir, ['rev-parse', '--show-toplevel'])
  const where = git(dir, ['rev-parse', '--git-path', 'info/exclude'])
  if (top === undefined || top === '' || where === undefined || where === '') return undefined
  const line = F.excludeLine(slash(path.relative(fs.realpathSync.native(top), fs.realpathSync.native(dir))))
  const file = slash(path.resolve(dir, where))
  const text = lstat(file) === undefined ? undefined : readPlain(file, 1000000)
  if (lstat(file) !== undefined && text === undefined) return { file, why: 'is a link or too big to edit' }
  return { file, line, next: line === undefined ? undefined : F.withExclude(text, line) }
}

const hooksOf = file => {
  try {
    return hookRefs(JSON.parse(readPlain(file, 1000000) ?? '').hooks)
  } catch {
    return []
  }
}
const guardName = r => /[\w.-]+\.(?:mjs|cjs|js|sh|py|php)\b/.exec(r.command)?.[0] ?? r.command.slice(0, 40)

// D16: the edit guards for this type. Only shown: a hook in a settings file is the owner's to move.
function guardLines(dir, paths, detection) {
  const g = F.guardsFor(detection.type, hooksOf(`${paths.claudeDir}/settings.json`), hooksOf(`${dir}/.claude/settings.local.json`))
  if (g.attached.length + g.move.length + g.elsewhere.length === 0) return ['guards: none in the global hooks, none attached here']
  const out = ['guards (checks that run on every edit):']
  for (const r of g.attached) out.push(`  attached here: ${plain(guardName(r))}`)
  for (const r of g.move) {
    out.push(`  ${plain(guardName(r))} is for a ${detection.type} project but sits in the global hooks, so every project pays for it. To attach it here, put this in ${dir}/.claude/settings.local.json and take it out of ${paths.claudeDir}/settings.json (both are yours to edit):`)
    out.push(`    ${F.hookJson(r)}`)
  }
  for (const r of g.elsewhere) out.push(`  ${plain(guardName(r))} is for another kind of project but sits in the global hooks, so it runs here too`)
  return out
}

// D15 and D16 project links: the skill set of this type linked into the project (a link inside the project and a line in git's
// exclude file, nothing of the owner's), and the guards shown. Without --apply nothing is written. shortcut: the wp set is the
// only one linked by type (the Bricks sets stay with lean-gate pack); add a set to skillSet in core/projectfiles.ts when one is wanted.
function links(dir, paths, detection, apply) {
  const s = skillState(dir, paths, detection)
  console.log(apply ? 'lean-gate project links' : 'lean-gate project links (dry run: nothing is written)')
  console.log(`folder: ${dir}`)
  console.log(`type: ${detection.type}`)
  let make = false
  if (s.set === undefined) console.log(skillsLine(s))
  else if (s.count === 0) {
    console.log(`skills: nothing is parked in ${s.parked}: lean-gate pack off ${s.set} parks the global ${s.set} skills there first`)
    if (apply) process.exitCode = 1
  } else {
    console.log(`skills: the ${s.set} set, ${s.count} skills parked in ${s.parked}`)
    const claude = lstat(`${dir}/.claude`)
    if (claude !== undefined && !claude.isDirectory()) {
      console.log('  .claude is a link or a file, so lean-gate will not put a link in it')
      if (apply) process.exitCode = 1
    } else {
      make = s.state === 'missing'
      console.log(`  ${{ missing: `${s.link} does not exist: it ${apply ? 'is linked' : 'would be linked'} to ${s.parked}`, linked: `${s.link} already links to the ${s.set} skills: nothing to do`, 'other-link': `${s.link} links to ${s.target ?? 'somewhere else'}: left alone`, folder: `${s.link} is a real folder: left alone (link the skills one by one by hand, or move them)`, file: `${s.link} is a file: left alone` }[s.state]}`)
    }
  }
  if (make) {
    const x = excludePlan(dir)
    if (x !== undefined) {
      if (x.why !== undefined) console.log(`  ${x.file} ${x.why}: add the line for ${s.link} by hand`)
      else if (x.line === undefined) console.log(`  the folder's name has a character a git pattern would misread: add a line for ${s.link} to ${x.file} by hand`)
      else console.log(x.next === undefined ? `  ${x.file} already keeps it out of git` : `  ${x.file}: ${apply ? 'adds' : 'would add'} ${x.line}, so git does not list the link`)
    }
    if (apply) {
      if (lstat(`${dir}/.claude`) === undefined) fs.mkdirSync(`${dir}/.claude`)
      fs.symlinkSync(s.parked, s.link, 'junction')
      console.log(`linked ${s.link} to ${s.parked}`)
      if (x?.next !== undefined) writeFile(x.file, x.next)
    } else console.log(`command: lean-gate project links --path ${quote(dir)} --apply`)
  }
  for (const line of guardLines(dir, paths, detection)) console.log(line)
  if (!apply) console.log('the guards are only shown: moving a hook is yours')
}

async function setup(dir, opts) {
  const paths = claudePaths()
  const facts = await gather(dir, paths)
  if (facts === undefined) return
  const packs = opts.packs === undefined ? undefined : opts.packs.trim().toLowerCase() === 'none' ? [] : opts.packs.split(',').map(p => p.trim().toLowerCase()).filter(Boolean)
  // D46: an answer to the mode question in setup/questions.md stands in for --mode, so a setup that stopped half way resumes.
  const answered = answersOf(dir)
  const plan = P.setupPlan(facts, { mode: opts.mode ?? answered.mode, packs, name: opts.name }, today())
  if (plan.error !== undefined) {
    console.error(`lean-gate project setup: ${plan.error}${opts.mode === undefined && answered.mode !== undefined ? ` (the mode comes from the answer in ${F.QUESTIONS}; pass --mode to use another)` : ''}`)
    process.exitCode = 1
    return
  }
  if (opts.mode === undefined && answered.mode !== undefined) plan.notes.push(`mode ${plan.mode} comes from the answer in ${F.QUESTIONS}`)
  const left = readQuestions(dir).text
  const open = left === undefined ? 0 : F.parseQuestions(left).filter(i => !i.done).length
  if (open > 0) plan.notes.push(`${open} setup ${open === 1 ? 'question is' : 'questions are'} still open in ${F.QUESTIONS} (lean-gate project questions)`)
  // D47: setup says whether a fresh helper would find where to start (said only when the folder has an entry file at all).
  const start = twoRead(dir).r
  if (start.problem !== 'no CLAUDE.md or AGENTS.md') plan.notes.push(start.pass ? `two-read check passes (${start.steps.join(', then ')})` : `two-read check fails: ${start.problem} (lean-gate project check)`)
  console.log(opts.yes ? 'lean-gate project setup' : 'lean-gate project setup (dry run: nothing is written)')
  console.log(`folder: ${dir}`)
  for (const change of plan.changes) console.log(`will: ${change}`)
  for (const note of plan.notes) console.log(`note: ${note}`)
  if (plan.changes.length === 0) {
    console.log('nothing to change: this folder is set up')
    return
  }
  if (!opts.yes) {
    const chosen = packs ?? P.detect(facts).packs
    const args = ['--path', quote(dir), '--mode', plan.mode, '--packs', chosen.length > 0 ? chosen.join(',') : 'none', ...(opts.name === undefined ? [] : ['--name', quote(opts.name)])]
    console.log(`command: lean-gate project setup ${args.join(' ')} --yes`)
    const title = quote(`Register ${(opts.name ?? P.detect(facts).name).trim()}`)
    console.log(`registration is the owner's: run the command in a terminal, or file it with: lean-gate request add ${title} -- lean-gate project setup ${args.join(' ')} --yes`)
    return
  }
  const wrote = (file, backup) => console.log(`wrote ${file}${backup === undefined ? ' (new file)' : ` (backup ${backup})`}`)
  // The settings first: a mode row for modes that live in `_lean/careful.md` goes there, and a broken file stops the setup with
  // nothing written.
  if (plan.global !== undefined) {
    let done
    try {
      done = writeSettings(dir, facts.rawGlobal, facts.global, plan.global)
    } catch (error) {
      console.error(`lean-gate project setup: ${error.message}`)
      process.exitCode = 1
      return
    }
    for (const file of done.files) console.log(`wrote ${file}`)
    if (JSON.stringify(done.json) !== JSON.stringify(facts.rawGlobal)) wrote(paths.globalFile, writeFile(paths.globalFile, `${JSON.stringify(done.json, null, 2)}\n`, paths.backups))
  }
  if (plan.registry !== undefined) {
    if (facts.vault === undefined) wrote(paths.registry, writeFile(paths.registry, `${JSON.stringify(plan.registry, null, 2)}\n`, paths.backups))
    else {
      const file = `${facts.vault}/PROJECTS.md`
      wrote(file, writeFile(file, addedRow(read(file) ?? '', facts.vault, dir, (opts.name ?? P.detect(facts).name).trim()), paths.backups))
    }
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

// 4.0 P7: the kind of project a folder is, by the detection the card uses. The WordPress standards nudge asks it, so the nudge and
// the card never disagree about what a WordPress folder is. undefined when the global file cannot be read.
export async function typeOf(dir) {
  const facts = await gather(slash(path.resolve(dir)).replace(/(.)\/+$/, '$1'), claudePaths())
  return facts === undefined ? undefined : P.detect(facts).type
}

const OPTIONS = {
  detect: { json: { type: 'boolean' }, path: { type: 'string' } },
  setup: { path: { type: 'string' }, mode: { type: 'string' }, packs: { type: 'string' }, name: { type: 'string' }, yes: { type: 'boolean' } },
  status: { path: { type: 'string' } },
  check: { path: { type: 'string' } },
  questions: { path: { type: 'string' } },
  answer: { path: { type: 'string' } },
  links: { path: { type: 'string' }, apply: { type: 'boolean' } },
  list: {},
  unregister: { path: { type: 'string' }, yes: { type: 'boolean' } },
}

export async function runProject(args = []) {
  process.exitCode = 0
  const [command, ...rest] = args
  if (!Object.prototype.hasOwnProperty.call(OPTIONS, command ?? '')) return usage()
  let parsed
  try {
    parsed = parseArgs({ args: rest, options: OPTIONS[command], allowPositionals: command === 'answer', strict: true })
  } catch (error) {
    return usage(error instanceof Error ? error.message : undefined)
  }
  // Read-only: the registered projects as JSON, one { name, path } each, for the Obsidian Projects pane.
  if (command === 'list') {
    const reg = projectRegistry()
    if (P.registryList(reg.raw) === undefined) return fail('list: lean-projects.json is not a JSON list; fix it by hand first')
    console.log(JSON.stringify(reg.projects.map(p => ({ name: p.name, path: p.path }))))
    return
  }
  const opts = parsed.values
  const dir = slash(path.resolve(opts.path ?? process.cwd())).replace(/(.)\/+$/, '$1')
  // Before the folder check: a folder that is gone can still be taken out of the registry.
  if (command === 'unregister') return unregister(dir, opts.yes === true)
  if (!stat(dir)?.isDirectory()) {
    console.error(`lean-gate project: ${dir} is not a folder`)
    process.exitCode = 1
    return
  }
  if (command === 'setup') return setup(dir, opts)
  if (command === 'check') return check(dir)
  const paths = claudePaths()
  const facts = await gather(dir, paths)
  if (facts === undefined) return
  const detection = P.detect(facts)
  try {
    if (command === 'status') {
      for (const line of [...P.statusLines(detection), ...(await cardLines(dir, paths, facts, detection))]) console.log(line)
      return
    }
    if (command === 'links') return links(dir, paths, detection, opts.apply === true)
    if (command === 'questions') return questionsCmd(dir, facts, detection)
    if (command === 'answer') return answerCmd(dir, facts, detection, parsed.positionals)
  } catch (error) {
    return fail(`${command}: ${error instanceof Error ? error.message : String(error)}`)
  }
  // D46: a question answered in setup/questions.md is not asked again.
  const answered = answersOf(dir)
  const qs = P.questions(detection, facts).filter(q => !Object.hasOwn(answered, q.id))
  const said = Object.entries(answered).map(([id, answer]) => `${id}: ${plain(answer)}`)
  if (opts.json) console.log(JSON.stringify({ detection, questions: qs, answered }, null, 2))
  else {
    for (const line of P.detectionLines(detection, qs)) console.log(line)
    if (said.length > 0) console.log(`answered in ${F.QUESTIONS}: ${said.join('; ')}`)
  }
}
