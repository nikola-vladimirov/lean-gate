import * as fs from 'node:fs'
import * as path from 'node:path'
import * as os from 'node:os'
import { execFileSync, spawnSync } from 'node:child_process'
import * as Rel from './dist/release.js'
import * as Walk from './dist/relwalk.js'
import { parseLayer } from './dist/rules.js'
import { findProgram } from './delegate-cli.mjs'
import { findExecutable, searchPath } from './phpcs-cli.mjs'
import { appendLines, byteCompare, credentialsFolderOf, dataDir, die, findBash, git, notChecked, pluginRoot, projectRegistry } from './shell-helpers.mjs'
import { globalWithLean } from './vault-cli.mjs'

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
const output = value => value === undefined || value === null ? '' : String(value)
const commaList = value => (value ?? '').split(',').map(item => item.trim()).filter(Boolean)

// git by its full path, found in the PATH folders only, for the commands that run without asking (the helpers and checks): on Windows a bare name is
// looked for in the current folder first, and a clone may hold its own git.exe. Empty when git is not there, so each call fails as a missing git does.
// shortcut: the walk's own git and gh calls (a release action the owner approves) still use bare names; fix them in shell-helpers.git() and ghProgram().
const GIT = findProgram('git') ?? ''

const RELEASE_USAGE = 'usage: lean-gate release plan [<target>] [--with a,b] [--tsv] | targets | requires <target> | version [--want <v>] | changelog <version> [--notes] | findings <version> [--init] [--public 1|0] [--data <dir>] [--project <name>] | deps | review-plan [--files <file>] [--outside a,b] [--mode <mode>]'
const CHECKS_USAGE = 'usage: lean-gate checks fast|deep [--root <dir>] [--packs a,b] [files...]'

function usage(message) {
  console.error(message)
  process.exitCode = 2
}

function parseOptions(args, values = [], flags = []) {
  const options = {}
  const positional = []
  for (let i = 0; i < args.length; i++) {
    const arg = args[i]
    if (values.includes(arg)) {
      if (i + 1 >= args.length || args[i + 1].startsWith('--')) return undefined
      options[arg.slice(2)] = args[++i]
    } else if (flags.includes(arg)) {
      options[arg.slice(2)] = true
    } else if (arg.startsWith('--')) {
      return undefined
    } else {
      positional.push(arg)
    }
  }
  return { options, positional }
}

function projectRoot(option) {
  if (option !== undefined) return slash(option)
  try {
    const found = execFileSync(GIT, ['rev-parse', '--show-toplevel'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim()
    if (found !== '') return slash(found)
  } catch {
    // A release can still inspect an explicitly standalone folder.
  }
  return slash(process.cwd())
}

function releaseContext(rootOption) {
  const root = projectRoot(rootOption)
  const home = slash(os.homedir())
  const claudeDir = slash(process.env.CLAUDE_CONFIG_DIR || join(home, '.claude'))
  let global = {}
  try {
    const parsed = JSON.parse(read(join(claudeDir, 'lean-gate.json')) ?? '{}')
    if (parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed)) global = parsed
  } catch {
    global = {}
  }
  const commands = global.release_commands
  const custom = commands !== null && typeof commands === 'object' && !Array.isArray(commands)
    ? Object.keys(commands)
    : []
  // release_commands stays in lean-gate.json; review_mode is read `_lean/` first.
  const { review_mode: mode } = globalWithLean(global, root)
  const reviewMode = Rel.isReviewMode(mode) ? mode : 'main+second'
  const agents = read(join(root, 'AGENTS.md')) ?? ''
  return { root, claudeDir, custom, reviewMode, agents }
}

function writeText(file, text) {
  fs.mkdirSync(slash(path.dirname(file)), { recursive: true })
  const temporary = `${file}.lean-gate-tmp`
  fs.writeFileSync(temporary, text, 'utf8')
  fs.renameSync(temporary, file)
}

function versionsIn(folder) {
  const files = []
  const add = file => {
    const text = read(join(folder, file))
    if (text !== undefined) files.push({ file: slash(file), text })
  }
  for (const file of ['.claude-plugin/plugin.json', 'package.json', 'composer.json', 'style.css', 'readme.txt']) add(file)
  let php
  try {
    php = fs.readdirSync(folder, { withFileTypes: true })
      .filter(entry => entry.isFile() && /\.php$/i.test(entry.name))
      .map(entry => entry.name)
      .sort()
  } catch {
    php = []
  }
  for (const file of php) {
    const text = read(join(folder, file))
    if (text !== undefined && text.slice(0, 8192).includes('Plugin Name:')) files.push({ file, text })
  }
  return Rel.versionsIn(files)
}

function releasePlan(context, targetName, options) {
  const recipes = Rel.parseRecipes(context.agents, context.custom)
  if (recipes.targets.length === 0) {
    console.log('release: no targets in AGENTS.md (a "## Release" section with "target <name>: <steps>" lines)')
    process.exitCode = 1
    return
  }
  if (recipes.errors.length > 0) {
    for (const error of recipes.errors) console.log(`error: ${error}`)
    process.exitCode = 1
    return
  }
  if (targetName === undefined) {
    if (recipes.targets.length === 1) {
      targetName = recipes.targets[0].name
    } else {
      console.log(`release: pick a target: ${recipes.targets.map(target => target.name).join(', ')}`)
      process.exitCode = 2
      return
    }
  }
  const target = recipes.targets.find(item => item.name === targetName)
  if (target === undefined) {
    console.log(`release: no target ${targetName}`)
    process.exitCode = 2
    return
  }
  const rows = Rel.planRows(target, context.custom, commaList(options.with))
  const missing = rows.filter(row => row.command === 'missing')
  if (options.tsv) {
    for (const row of rows) {
      console.log([
        row.step,
        row.outward ? '1' : '0',
        row.asks ? '1' : '0',
        row.staging ? '1' : '0',
        row.command,
      ].join('\t'))
    }
    if (missing.length > 0) process.exitCode = 1
    return
  }

  console.log(`release plan: ${target.name} (${Rel.isStagingTarget(target.name) ? 'staging' : 'production'})`)
  rows.forEach((row, index) => {
    const asking = row.asks ? 'asks the owner' : 'runs without asking'
    const staging = row.staging ? ', staging' : ''
    const command = row.command === 'global'
      ? ', command from release_commands'
      : row.command === 'missing' ? ', NO COMMAND' : ''
    console.log(`  ${index + 1}. ${row.step}: ${row.label}, ${asking}${staging}${command}`)
  })
  for (const step of Rel.optionalSteps(target)) {
    if (!rows.some(row => row.step === step)) {
      console.log(`optional, ask the owner before the audits start: ${step} (add --with ${step.replace(/^audit-/, '')})`)
    }
  }
  for (const requirement of target.requires) {
    console.log(`requires: ${requirement.project} ${requirement.op} ${requirement.version}`)
  }
  for (const row of missing) {
    console.log(`missing command: ${row.step}: add release_commands.${row.step} to ~/.claude/lean-gate.json`)
  }
  if (missing.length > 0) process.exitCode = 1
}

function releaseRequires(context, targetName) {
  const recipes = Rel.parseRecipes(context.agents, context.custom)
  const target = recipes.targets.find(item => item.name === targetName)
  if (target === undefined) {
    console.log(`release: no target ${targetName}`)
    process.exitCode = 2
    return
  }
  if (target.requires.length === 0) {
    console.log('requires: none')
    return
  }
  const registry = projectRegistry(context.root).projects
  let bad = false
  for (const requirement of target.requires) {
    const wanted = requirement.project.toLowerCase()
    const entry = registry.find(item => [item.name, ...item.aliases].some(name => name.toLowerCase() === wanted))
    if (entry === undefined) {
      console.log(`unknown ${requirement.project}: not a registered project (PROJECTS.md or ~/.claude/lean-projects.json)`)
      bad = true
      continue
    }
    const folder = slash(entry.path)
    let have = versionsIn(folder)[0]?.version
    if (have === undefined) {
      try {
        const tag = execFileSync(GIT, ['-C', folder, 'describe', '--tags', '--abbrev=0'], {
          encoding: 'utf8',
          stdio: ['ignore', 'pipe', 'ignore'],
        }).trim().replace(/^v/i, '')
        if (tag !== '') have = tag
      } catch {
        have = undefined
      }
    }
    if (have === undefined) {
      console.log(`unknown ${requirement.project}: no version found in ${folder}`)
      bad = true
      continue
    }
    const ok = Rel.satisfies(have, requirement)
    console.log(`${ok ? 'ok' : 'unmet'} ${requirement.project} ${have} ${requirement.op} ${requirement.version}`)
    if (!ok) bad = true
  }
  if (bad) process.exitCode = 1
}

function releaseVersion(context, options) {
  const found = versionsIn(context.root)
  for (const file of found) console.log(`${file.file} ${file.version}`)
  if (found.length === 0) {
    console.log('version: no version file found')
    process.exitCode = 1
    return
  }
  if (options.want !== undefined) {
    const mismatches = Rel.bumpMismatches(found, options.want)
    for (const file of mismatches) {
      console.log(`mismatch: ${file.file} has ${file.version}, the release is ${options.want}`)
    }
    if (mismatches.length > 0) process.exitCode = 1
  }
}

function releaseChangelog(context, version, options) {
  let found
  for (const file of ['CHANGELOG.md', 'changelog.md', 'readme.txt']) {
    const text = read(join(context.root, file))
    if (text === undefined) continue
    const section = Rel.changelogSection(text, version)
    if (section !== undefined) {
      found = { file, section }
      break
    }
  }
  if (found === undefined) {
    console.log(`changelog: no section for ${version} in CHANGELOG.md or readme.txt`)
    process.exitCode = 1
  } else if (options.notes) {
    console.log(found.section)
  } else {
    console.log(`changelog: ${found.file} has ${version}`)
  }
}

// A release version as a file name: digits first, then letters, digits, dots, plus and minus, never a path.
const safeVersion = version => /^v?\d[0-9A-Za-z.+-]{0,63}$/.test(version) && !version.includes('..')

function releaseFindings(context, version, options) {
  if (!safeVersion(version)) {
    console.log(`findings: ${version} is not a release version (like 1.2.3 or 1.2.3-beta.1)`)
    process.exitCode = 2
    return
  }
  const isPublic = options.public === undefined || options.public === '1'
  const data = options.data === undefined ? join(context.claudeDir, 'lean-gate') : slash(options.data)
  const project = options.project ?? path.basename(context.root)
  const findingsPath = slash(Rel.findingsPath(isPublic, context.root, data, project, version))
  if (options.init) {
    if (fs.existsSync(findingsPath)) {
      console.log(`exists ${findingsPath}`)
    } else {
      writeText(findingsPath, Rel.findingsTemplate(project, version))
      console.log(`created ${findingsPath}`)
    }
    return
  }
  const text = read(findingsPath)
  if (text === undefined) {
    console.log(`findings: no file at ${findingsPath} (lean-gate release findings ${version} --init)`)
    process.exitCode = 1
    return
  }
  const rows = Rel.parseFindings(text)
  const problems = Rel.findingProblems(rows)
  if (problems.length > 0) {
    for (const problem of problems) console.log(`blocks: ${problem}`)
    process.exitCode = 1
    return
  }
  console.log(`findings: ${rows.length} row(s) in ${findingsPath}, nothing blocks`)
}

// The dependency audits run in a folder that may be a clone, and without asking. So npm and Composer are found in the PATH folders only (cmd.exe
// looks in the current folder first, and a repo's own npm.cmd, npm.bat or php.exe would run), Composer loads no plugin and runs no script of
// the repo, and an audit that runs over two minutes is stopped.
const AUDIT_MS = 120000

// A PATH with its relative entries left out: the current folder is never a place to look.
const absoluteOnly = pathEnv => pathEnv.split(path.delimiter).map(folder => folder.replace(/^"(.*)"$/, '$1')).filter(folder => path.isAbsolute(folder)).join(path.delimiter)

// How to start one audit (a Launch), or { missing } with the reason. On Windows Composer's launcher is a .bat, so the composer.phar beside it
// runs through php, as the wporg audit does (core/wporg-cli.mjs). shortcut: a Composer launcher with no composer.phar beside it (a scoop
// shim) is reported, not run through cmd.exe as npm.cmd is; do that if it ever matters.
function auditCall(tool) {
  const win = process.platform === 'win32'
  if (tool === 'npm') {
    const folders = absoluteOnly(process.env.PATH ?? '')
    const npm = (win ? ['npm.cmd', 'npm.exe'] : ['npm']).map(name => findExecutable(name, folders)).find(found => found !== undefined)
    return npm === undefined ? { missing: 'npm not found in the PATH' } : Rel.launch(npm, Rel.NPM_AUDIT, win, process.env.ComSpec)
  }
  const folders = absoluteOnly(searchPath())
  const composer = findExecutable('composer', folders)
  if (composer === undefined) return { missing: 'composer not found in the PATH' }
  if (!win || /\.exe$/i.test(composer)) return Rel.launch(composer, Rel.COMPOSER_AUDIT, win, process.env.ComSpec)
  const phar = join(path.dirname(composer), 'composer.phar')
  const php = findExecutable('php', folders)
  if (php === undefined || !isFile(phar)) return { missing: 'composer found, but not php or composer.phar beside it' }
  return Rel.launch(php, [phar, ...Rel.COMPOSER_AUDIT], win, process.env.ComSpec)
}

// One audit in `root`: { text } with what it printed, { timedOut }, or { missing } with why it did not run.
// shortcut: on Windows the timeout stops cmd.exe and not what it started, so a hung npm keeps running until it ends on its own; kill the whole tree (taskkill /T) if that ever matters.
export function runAudit(root, tool, timeout = AUDIT_MS) {
  const call = auditCall(tool)
  if (call.missing !== undefined) return call
  try {
    return {
      text: execFileSync(call.command, call.args, {
        cwd: root,
        encoding: 'utf8',
        maxBuffer: 16 * 1024 * 1024,
        stdio: ['ignore', 'pipe', 'pipe'],
        timeout,
        windowsHide: true,
        windowsVerbatimArguments: call.verbatim,
        // What cmd.exe or a launcher starts by a bare name is looked for in the PATH only, never in the repo.
        env: { ...process.env, NoDefaultCurrentDirectoryInExePath: '1' },
      }),
    }
  } catch (error) {
    if (error?.code === 'ETIMEDOUT') return { timedOut: true }
    // A program that could not start never ran: say so, do not read its (empty) output.
    if (error?.code === 'ENOENT') return { missing: `${tool} could not be started` }
    // Audit tools report vulnerabilities through both JSON and a nonzero status.
    if (error?.status !== undefined || error?.stdout !== undefined || error?.stderr !== undefined) return { text: output(error?.stdout) }
    return { missing: `${tool} could not be started` }
  }
}

export function releaseDeps(context, timeout = AUDIT_MS) {
  const audits = [
    { manifest: 'package.json', tool: 'npm', counts: Rel.npmAuditCounts },
    { manifest: 'composer.json', tool: 'composer', counts: Rel.composerAuditCounts },
  ].filter(audit => isFile(join(context.root, audit.manifest)))
  if (audits.length === 0) {
    console.log('deps: no package.json or composer.json')
    return
  }
  let bad = false
  for (const audit of audits) {
    const result = runAudit(context.root, audit.tool, timeout)
    if (result.missing !== undefined) {
      console.log(`deps: ${result.missing}, its audit did not run`)
      continue
    }
    if (result.timedOut) {
      console.log(`deps: the ${audit.tool} audit ran longer than ${timeout / 1000} seconds and was stopped`)
      bad = true
      continue
    }
    const counts = audit.counts(result.text)
    if (counts === undefined) {
      console.log(`deps: the ${audit.tool} audit gave no counts, so it says nothing about the dependencies${/ENOLOCK/.test(result.text) ? ' (it needs a lockfile)' : ''}`)
      bad = true
      continue
    }
    console.log(`deps ${audit.tool}: critical ${counts.critical}, high ${counts.high}, other ${counts.other}`)
    if (counts.critical > 0 || counts.high > 0) bad = true
  }
  if (bad) process.exitCode = 1
}

function releaseReviewPlan(context, options) {
  const mode = options.mode ?? context.reviewMode
  const text = options.files === undefined ? undefined : read(slash(options.files))
  const files = (text ?? '').replace(/\r/g, '').split('\n')
    .map(file => file.trim())
    .filter(Boolean)
    .map(slash)
  console.log(`review mode: ${mode}`)
  for (const line of Rel.reviewPlan(mode, files, commaList(options.outside))) console.log(`- ${line}`)
}

// ---- The walk (4.0 P8, from bin/lib/release.sh): lean-gate release [<target>] [--version <v>] [--go <step>] [--with a,b] [--ack <step>]
// It prints the plan, checks the requirements and the version, then runs each step in order. Local and staging steps run; it stops
// before every production outward step and says what it will do (D22): run it again with --go <step> after the owner's yes. A step
// that asks the owner runs only when --go names exactly that step, and the walk never runs an outward step on its own. Every step is
// a check or is safe to repeat, so a rerun walks the done steps again quickly. The pure rules are core/relwalk.ts.

const cliFile = `${pluginRoot}/core/cli.mjs`
const LONG = 30 * 60 * 1000

const exitOf = run => (run.error ? 1 : (run.status ?? 1))

// This CLI in a process of its own, as bash ran `node core/cli.mjs`: its output goes straight through, or comes back (what it says on
// stderr still goes straight through, unless quiet drops it, as 2>/dev/null did).
function viaCli(args, capture, quiet = false) {
  const run = spawnSync(process.execPath, [cliFile, ...args], {
    encoding: 'utf8',
    stdio: ['ignore', capture ? 'pipe' : 'inherit', quiet ? 'ignore' : 'inherit'],
    shell: false,
    windowsHide: true,
    timeout: LONG,
    maxBuffer: 256 * 1024 * 1024,
  })
  return { status: exitOf(run), stdout: run.stdout ?? '' }
}

// The same with stdout and stderr in one stream, in the order they were written (2>&1).
function viaCliMerged(args) {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'lean-gate-merged-'))
  const file = path.join(folder, 'out')
  const fd = fs.openSync(file, 'w', 0o600)
  try {
    const run = spawnSync(process.execPath, [cliFile, ...args], { stdio: ['ignore', fd, fd], shell: false, windowsHide: true, timeout: LONG })
    fs.closeSync(fd)
    return { status: exitOf(run), text: fs.readFileSync(file, 'utf8') }
  } finally {
    fs.rmSync(folder, { recursive: true, force: true })
  }
}

// A program with its output on ours (git, gh, the owner's own commands). No timeout shorter than a release: a push waits for a network.
const runInherit = (program, args, extra = {}) =>
  exitOf(spawnSync(program, args, { stdio: 'inherit', shell: false, windowsHide: true, timeout: LONG, ...extra }))

const gitText = (args, cwd) => {
  const run = git(args, cwd)
  return run.status === 0 ? run.stdout.replace(/\n+$/, '') : undefined
}

// The release's base: the newest tag that is not this release's own (a rerun after the tag step must not review nothing).
const lastTag = (version, cwd) => gitText(['describe', '--tags', '--abbrev=0', '--exclude', `v${version}`, 'HEAD'], cwd) ?? ''
// That tag as a commit id: a cloned repo's tag named like an option (--output=<path>) must never reach git diff as one.
const baseCommit = (version, cwd) => {
  const tag = lastTag(version, cwd)
  return tag === '' ? undefined : gitText(['rev-parse', '--verify', '-q', `refs/tags/${tag}^{commit}`], cwd)
}

// The files changed since the base (the review-scope list), without the findings files; none before a tag. NUL-separated, so a name
// with a letter beyond ASCII or a space comes through as it is.
function changedSince(version, root) {
  const base = baseCommit(version, root)
  if (base === undefined || base === '') return []
  const names = [
    ...git(['diff', '--name-only', '-z', base, '--'], root).stdout.split('\0'),
    ...git(['ls-files', '--others', '--exclude-standard', '-z'], root).stdout.split('\0'),
  ]
  return [...new Set(names)]
    .filter(name => name !== '' && !name.startsWith('docs/reviews/') && isFile(join(root, name)))
    .sort(byteCompare)
}

// Why a step had no file to look at: before the first release there is nothing to compare with, and then nothing was checked.
const noFiles = (version, root, what) => (lastTag(version, root) === '' ? `no release tag yet, so no file was checked by this step (${what})` : 'nothing changed since the last tag')

// The files a check or a review may open: none in a folder named Credentials. The folders left out are named, so their code is
// not taken as checked.
function openable(files, root) {
  const held = files.map(name => credentialsFolderOf(name, root))
  const left = notChecked(held)
  if (left !== '') console.log(left)
  return files.filter((_, i) => held[i] === undefined)
}

// The GitHub CLI. LEAN_GH names another program, as LEAN_CLAUDE does for `start`: the environment is the person's, never a repo's.
const ghProgram = () => process.env.LEAN_GH || 'gh'

// Public or private decides where the findings file lives (D61): no remote counts as private, an unknown answer as public.
function publicFlag(root) {
  if ((gitText(['remote'], root) ?? '') === '') return '0'
  const run = spawnSync(ghProgram(), ['repo', 'view', '--json', 'isPrivate', '-q', '.isPrivate'], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], shell: false, windowsHide: true, timeout: 60000 })
  return !run.error && (run.stdout ?? '').replace(/\n+$/, '') === 'true' ? '0' : '1'
}

// A custom step's command from the global file (D20); empty when none.
function customCommand(claudeDir, step) {
  try {
    const commands = JSON.parse(read(join(claudeDir, 'lean-gate.json')) ?? '').release_commands
    if (commands !== null && typeof commands === 'object' && Object.hasOwn(commands, step) && typeof commands[step] === 'string') return commands[step]
  } catch {
    // no global file, or one that is not JSON: no custom command
  }
  return ''
}

// Outward steps that ran, one "folder, target, version, step" line each (D22): a rerun with --go for a later step walks past them
// instead of stopping before them again. A record an earlier walk wrote in Git Bash's spelling of the folder still counts.
const doneFile = () => `${dataDir()}/release-steps.tsv`
function isDone(folder, target, version, step) {
  const lines = new Set((read(doneFile()) ?? '').split('\n'))
  return [folder, Walk.msysForm(folder)].some(key => lines.has(Walk.doneLine(key, target, version, step)))
}

// The audit of the changed files, in batches of a command line's length as xargs made them; what each printed, errors in its place.
function auditOutput(kind, files) {
  let text = ''
  for (let start = 0; start < files.length; ) {
    let end = start
    let size = 0
    while (end < files.length && (end === start || size + files[end].length + 1 <= 24000)) size += files[end++].length + 1
    const part = viaCliMerged(['audit', kind, ...files.slice(start, end)]).text
    // Without its closing count the audit did not run: no findings then is not a pass.
    if (!/^(SECURITY AUDIT|SCAN): /m.test(part)) return { text: `${text}${part}`.trimEnd(), ran: false }
    text += part
    start = end
  }
  return { text: text.replace(/\n+$/, ''), ran: true }
}

// Runs one step; non-zero stops the walk.
async function releaseStep(step, version, target, ack, root, claudeDir) {
  if (step === 'bump') {
    if (viaCli(['release', 'version', '--want', version], false).status !== 0) {
      console.log(`bump: every version file must name ${version}`)
      return 1
    }
    // The base leaves out this release's own tag, so a rerun after the tag step compares with the previous release.
    const last = lastTag(version, root)
    if (last !== '' && !(Rel.compareVersions(version, last.replace(/^v/, '')) > 0)) {
      console.log(`bump: ${version} is not newer than the last tag ${last}`)
      return 1
    }
    return 0
  }
  if (step === 'changelog') return viaCli(['release', 'changelog', version], false).status
  if (step === 'checks') {
    const files = changedSince(version, root)
    if (files.length === 0) {
      console.log(`checks: ${noFiles(version, root, 'lean-gate checks deep <files> checks them')}`)
      return 0
    }
    process.exitCode = 0
    await runChecks(['deep', ...files])
    const code = process.exitCode ?? 0
    process.exitCode = 0
    return code
  }
  if (step === 'review') {
    const head = Walk.firstLine(viaCli(['review-scope'], true, true).stdout)
    if (head !== '') process.stdout.write(head)
    const changed = openable(changedSince(version, root), root)
    console.log(`Changed since ${lastTag(version, root)}: ${changed.length} file(s)`)
    const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'lean-gate-review-'))
    try {
      const list = path.join(folder, 'files')
      fs.writeFileSync(list, changed.map(name => `${name}\n`).join(''))
      const chain = viaCli(['scan', 'chain', 'review'], true, true).stdout
      viaCli(['release', 'review-plan', '--files', slash(list), '--outside', Walk.outsideList(chain)], false)
    } finally {
      fs.rmSync(folder, { recursive: true, force: true })
    }
    const pub = publicFlag(root)
    const found = viaCliMerged(['release', 'findings', version, '--public', pub])
    if (/^findings: no file/m.test(found.text)) {
      viaCli(['release', 'findings', version, '--init', '--public', pub], false)
      console.log('review: review the changed files as planned above, record each finding in that file (fixed with its failing test, or skipped with a reason), then run the release again')
      return 1
    }
    process.stdout.write(`${found.text.replace(/\n+$/, '')}\n`)
    return found.status
  }
  if (step === 'audit-security' || step === 'audit-perf') {
    if (!Walk.packsOf(read(join(root, 'AGENTS.md')) ?? '').includes('wordpress')) {
      console.log(`${step}: skipped, no matching pack (D48: this scan is the wordpress pack's)`)
      return 0
    }
    const files = openable(changedSince(version, root).filter(name => /\.(php|js)$/.test(name)), root)
    if (files.length === 0) {
      console.log(`${step}: ${noFiles(version, root, `lean-gate audit ${step.slice('audit-'.length)} . reads them all`)}`)
      return 0
    }
    const { text: out, ran } = auditOutput(step.slice('audit-'.length), files)
    process.stdout.write(Walk.lastLines(out, 30))
    if (!ran && ack !== step) {
      console.log(`${step}: the audit did not run (see above): settle that, or rerun with --ack ${step} to go on without it`)
      return 1
    }
    const count = Walk.findingCount(out)
    if (count > 0 && ack !== step) {
      console.log(`${step}: ${count} finding(s): record each in the findings file (fixed with its failing test, or skipped with a reason), then rerun with --ack ${step}`)
      return 1
    }
    return 0
  }
  if (step === 'audit-deps') return viaCli(['release', 'deps'], false).status
  if (step === 'audit-wporg') return viaCli(['audit', 'wporg', '.'], false).status
  if (step === 'tag') {
    if (gitText(['rev-parse', '-q', '--verify', `refs/tags/v${version}`], root) !== undefined) {
      if (gitText(['rev-parse', `v${version}^{commit}`], root) !== gitText(['rev-parse', 'HEAD'], root)) {
        console.log(`tag: v${version} exists on another commit`)
        return 1
      }
      console.log(`tag: v${version} already on HEAD`)
      return 0
    }
    const made = runInherit('git', ['tag', '-a', `v${version}`, '-m', `v${version}`], { cwd: root })
    if (made === 0) console.log(`tag: v${version} made`)
    return made
  }
  if (step === 'push') {
    const branch = runInherit('git', ['push', 'origin', 'HEAD'], { cwd: root })
    return branch === 0 ? runInherit('git', ['push', 'origin', `v${version}`], { cwd: root }) : branch
  }
  if (step === 'github-release') {
    const notes = viaCli(['release', 'changelog', version, '--notes'], true)
    if (notes.status !== 0) return 1
    const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'lean-gate-notes-'))
    try {
      const file = path.join(folder, 'notes.md')
      fs.writeFileSync(file, notes.stdout, { mode: 0o600 })
      return runInherit(ghProgram(), ['release', 'create', `v${version}`, '--title', `v${version}`, '--notes-file', file, ...(version.includes('-') ? ['--prerelease'] : [])], { cwd: root })
    } finally {
      fs.rmSync(folder, { recursive: true, force: true })
    }
  }
  const command = customCommand(claudeDir, step)
  if (command === '') {
    console.log(`${step}: no command: add release_commands.${step} to ~/.claude/lean-gate.json`)
    return 1
  }
  const bash = findBash()
  if (bash === undefined) {
    console.log(`${step}: release_commands.${step} is a shell command and no bash was found (Git for Windows brings one)`)
    return 1
  }
  return runInherit(bash, ['-c', command], { cwd: root, env: { ...process.env, LG_VERSION: version, LG_TARGET: target } })
}

// The walk: 0 when it finished or stopped to ask the owner, 1 when it stopped on a problem.
async function walk(args) {
  let target = ''
  let version = ''
  let go = ''
  let withList = ''
  let ack = ''
  const valueAfter = i => {
    if (i + 1 >= args.length) die(`release: ${args[i]} needs a value`)
    return args[i + 1]
  }
  for (let i = 0; i < args.length; i++) {
    const arg = args[i]
    if (arg === '--version') version = valueAfter(i++).replace(/^v/, '')
    else if (arg === '--go') go = valueAfter(i++)
    else if (arg === '--with') withList = valueAfter(i++)
    else if (arg === '--ack') ack = valueAfter(i++)
    else if (arg.startsWith('-')) die(`release: unknown option ${arg}`)
    else target = arg
  }
  const printed = gitText(['rev-parse', '--show-toplevel'], process.cwd())
  try {
    process.chdir(printed === undefined || printed === '' ? process.cwd() : printed)
  } catch {
    return 1
  }
  const root = slash(process.cwd())
  const extra = withList === '' ? [] : ['--with', withList]
  if (viaCli(['release', 'plan', ...(target === '' ? [] : [target]), ...extra], false).status !== 0) return 1
  if (target === '') target = viaCli(['release', 'targets'], true).stdout.split('\n')[0] ?? ''
  const plan = viaCli(['release', 'plan', target, '--tsv', ...extra], true)
  if (plan.status !== 0) return 1
  if (viaCli(['release', 'requires', target], false).status !== 0) {
    console.log('release: stopped, a required project version is not met (D21)')
    return 1
  }
  // The release version: --version, else the one every version file names (the bump step checks they agree).
  if (version === '') {
    const found = viaCli(['release', 'version'], true)
    version = found.status === 0 ? ((found.stdout.split('\n')[0] ?? '').trim().split(/\s+/).at(-1) ?? '') : ''
  }
  if (version === '') die('release: no version (give --version <v>)')
  const problem = Walk.versionProblem(version)
  if (problem !== undefined) die(problem)
  const rows = plan.stdout.replace(/\n+$/, '').split('\n')
  const total = rows.filter(row => row !== '').length
  const claudeDir = releaseContext(root).claudeDir
  let number = 0
  for (const line of rows) {
    const row = Walk.planRow(line)
    if (row.step === '') continue
    number++
    const action = Walk.walkAction(row.asks, go, row.step, isDone(root, target, version, row.step))
    if (action === 'skip') {
      console.log(`== step ${number}/${total}: ${row.step} (done in an earlier walk after the owner's yes, skipped)`)
      continue
    }
    if (action === 'stop') {
      console.log(`release: stopped before step ${number}/${total}, ${row.step} (production, outward): it will ${Walk.describeStep(row.step, version, customCommand(claudeDir, row.step))}.`)
      console.log(`Ask the owner. On a yes: lean-gate release ${target} --version ${version} --go ${row.step}`)
      return 0
    }
    console.log(`== step ${number}/${total}: ${row.step}${row.staging ? ' (staging)' : ''}`)
    if ((await releaseStep(row.step, version, target, ack, root, claudeDir)) !== 0) {
      console.log(`release: stopped at ${row.step}`)
      return 1
    }
    if (row.asks) appendLines(doneFile(), [Walk.doneLine(root, target, version, row.step)])
    if (go === row.step) go = ''
  }
  console.log(`release: ${target} ${version} done`)
  return 0
}

export async function runRelease(args) {
  const command = args[0]
  const specifications = {
    plan: { values: ['--root', '--with'], flags: ['--tsv'], positions: [0, 1] },
    targets: { values: ['--root'], flags: [], positions: [0, 0] },
    requires: { values: ['--root'], flags: [], positions: [1, 1] },
    version: { values: ['--root', '--want'], flags: [], positions: [0, 0] },
    changelog: { values: ['--root'], flags: ['--notes'], positions: [1, 1] },
    findings: { values: ['--root', '--public', '--data', '--project'], flags: ['--init'], positions: [1, 1] },
    deps: { values: ['--root'], flags: [], positions: [0, 0] },
    'review-plan': { values: ['--root', '--files', '--outside', '--mode'], flags: [], positions: [0, 0] },
  }
  // Anything else is the walk: a target, or an option of it.
  if (command === undefined || !Object.hasOwn(specifications, command)) {
    process.exitCode = await walk(args)
    return
  }
  const specification = specifications[command]
  const parsed = parseOptions(args.slice(1), specification.values, specification.flags)
  if (parsed === undefined || parsed.positional.length < specification.positions[0] || parsed.positional.length > specification.positions[1]) {
    usage(RELEASE_USAGE)
    return
  }
  const { options, positional } = parsed
  if ((command === 'review-plan' && options.mode !== undefined && !Rel.isReviewMode(options.mode)) ||
      (command === 'findings' && options.public !== undefined && !['0', '1'].includes(options.public))) {
    usage(RELEASE_USAGE)
    return
  }
  const context = releaseContext(options.root)
  if (command === 'plan') {
    releasePlan(context, positional[0], options)
  } else if (command === 'targets') {
    const recipes = Rel.parseRecipes(context.agents, context.custom)
    for (const target of recipes.targets) console.log(target.name)
  } else if (command === 'requires') {
    releaseRequires(context, positional[0])
  } else if (command === 'version') {
    releaseVersion(context, options)
  } else if (command === 'changelog') {
    releaseChangelog(context, positional[0], options)
  } else if (command === 'findings') {
    releaseFindings(context, positional[0], options)
  } else if (command === 'deps') {
    releaseDeps(context)
  } else {
    releaseReviewPlan(context, options)
  }
}

function changedFiles(root) {
  const files = []
  for (const args of [['diff', '--name-only', 'HEAD'], ['ls-files', '--others', '--exclude-standard']]) {
    try {
      // quotepath off: a name with a letter beyond ASCII comes as it is on disk, else no file is found under it.
      const text = execFileSync(GIT, ['-c', 'core.quotepath=off', ...args], {
        cwd: root,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'ignore'],
      })
      files.push(...text.replace(/\r/g, '').split('\n').filter(Boolean))
    } catch {
      // An unborn HEAD can still have untracked files from the second command.
    }
  }
  return files
}

// A name is the path as typed, from the current folder (so `checks fast bad.sh` in a subfolder finds it), else from the root
// (the release walk's list); either way it must lie inside the root.
function normalizedFiles(root, names) {
  const files = []
  for (const name of names) {
    const typed = path.resolve(process.cwd(), name)
    const source = isFile(typed) ? typed : path.resolve(root, name)
    const file = slash(path.relative(root, source))
    if (file === '' || file === '..' || file.startsWith('../') || path.isAbsolute(file) || !isFile(join(root, file)) || files.includes(file)) continue
    files.push(file)
  }
  return files
}

// Syntax checks never run code, so their tools come from the PATH only: a repo's committed vendor/bin/php or
// node_modules/.bin/bash must not stand in for them.
const PATH_ONLY = new Set(['php', 'bash', 'shellcheck'])

function findTool(root, tool) {
  const extensions = process.platform === 'win32' ? ['.exe', '.cmd', '.bat'] : []
  const names = process.platform === 'win32'
    ? [...extensions.map(extension => `${tool}${extension}`), tool]
    : [tool]
  const pathFolders = (process.env.PATH ?? '').split(path.delimiter).filter(Boolean)
  const folders = PATH_ONLY.has(tool) ? pathFolders : [join(root, 'vendor/bin'), join(root, 'node_modules/.bin'), ...pathFolders]
  for (const folder of folders) {
    for (const name of names) {
      const candidate = join(folder, name)
      if (isFile(candidate)) return candidate
    }
  }
  return undefined
}

function executeCheck(root, found, argv) {
  const start = Rel.launch(found, argv.slice(1), process.platform === 'win32', process.env.ComSpec)
  try {
    execFileSync(start.command, start.args, {
      cwd: root,
      encoding: 'utf8',
      timeout: 120000,
      maxBuffer: 16 * 1024 * 1024,
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsVerbatimArguments: start.verbatim,
    })
    return { ok: true }
  } catch (error) {
    return { ok: false, stdout: output(error?.stdout), stderr: output(error?.stderr) || output(error?.message) }
  }
}

function printCheckFailure(result) {
  let text = `${result.stdout ?? ''}${result.stderr ?? ''}`
  if (result.stdout && result.stderr && !result.stdout.endsWith('\n')) {
    text = `${result.stdout}\n${result.stderr}`
  }
  text = text.replace(/\r/g, '').trimEnd()
  if (text === '') return
  for (const line of text.split('\n').slice(-20)) console.log(`  ${line}`)
}

export async function runChecks(args) {
  const depth = args[0]
  if (!['fast', 'deep'].includes(depth)) {
    usage(CHECKS_USAGE)
    return
  }
  const parsed = parseOptions(args.slice(1), ['--root', '--packs'])
  if (parsed === undefined) {
    usage(CHECKS_USAGE)
    return
  }
  const { options } = parsed
  const root = projectRoot(options.root)
  const agents = read(join(root, 'AGENTS.md')) ?? ''
  const packs = options.packs === undefined
    ? parseLayer(agents, 'repo:AGENTS.md', 'repo').packs
    : commaList(options.packs)
  const names = parsed.positional.length > 0 ? parsed.positional : changedFiles(root)
  const files = openable(normalizedFiles(root, names), root)
  const runs = Rel.checksFor(files, depth, packs)
  if (files.length === 0 || runs.length === 0) {
    console.log('checks: nothing to check')
    return
  }
  const knownFiles = new Set(files)
  let failed = false
  for (const run of runs) {
    const found = findTool(root, run.tool)
    if (found === undefined) {
      const count = new Set(run.argv.flatMap(argv => argv.slice(1).filter(arg => knownFiles.has(arg)))).size
      console.log(`checks: ${run.tool} not found, ${count} file(s) not checked by it`)
      continue
    }
    let ok = true
    for (const argv of run.argv) {
      const result = executeCheck(root, found, argv)
      if (!result.ok) {
        console.log(`fail ${run.tool}`)
        printCheckFailure(result)
        failed = true
        ok = false
        break
      }
    }
    if (ok) console.log(`ok ${run.tool}`)
  }
  if (failed) process.exitCode = 1
}
