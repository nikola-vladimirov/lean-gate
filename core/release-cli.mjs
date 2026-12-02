import * as fs from 'node:fs'
import * as path from 'node:path'
import * as os from 'node:os'
import { execFileSync } from 'node:child_process'
import * as Rel from './dist/release.js'
import { parseLayer } from './dist/rules.js'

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
    const found = execFileSync('git', ['rev-parse', '--show-toplevel'], {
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
  const reviewMode = Rel.isReviewMode(global.review_mode) ? global.review_mode : 'main+second'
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
  let registry = []
  try {
    const parsed = JSON.parse(read(join(context.claudeDir, 'lean-projects.json')) ?? '[]')
    if (Array.isArray(parsed)) registry = parsed
  } catch {
    registry = []
  }
  let bad = false
  for (const requirement of target.requires) {
    const wanted = requirement.project.toLowerCase()
    const entry = registry.find(item => {
      if (item === null || typeof item !== 'object') return false
      const aliases = Array.isArray(item.aliases) ? item.aliases : []
      return [item.name, ...aliases].some(name => typeof name === 'string' && name.toLowerCase() === wanted)
    })
    if (entry === undefined) {
      console.log(`unknown ${requirement.project}: not in ~/.claude/lean-projects.json`)
      bad = true
      continue
    }
    const folder = slash(typeof entry.path === 'string' ? entry.path : '')
    let have = versionsIn(folder)[0]?.version
    if (have === undefined) {
      try {
        const tag = execFileSync('git', ['-C', folder, 'describe', '--tags', '--abbrev=0'], {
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

function runAudit(root, tool) {
  const npm = tool === 'npm'
  const command = npm && process.platform === 'win32' ? 'cmd' : tool
  const args = npm
    ? process.platform === 'win32' ? ['/c', 'npm', 'audit', '--json'] : ['audit', '--json']
    : ['audit', '--format=json', '--locked']
  try {
    return {
      started: true,
      text: execFileSync(command, args, {
        cwd: root,
        encoding: 'utf8',
        maxBuffer: 16 * 1024 * 1024,
        stdio: ['ignore', 'pipe', 'pipe'],
      }),
    }
  } catch (error) {
    // A tool that is not installed never started: name it, do not read its (empty) output.
    if (error?.code === 'ENOENT') return { started: false }
    const stdout = output(error?.stdout)
    const stderr = output(error?.stderr)
    if (npm && process.platform === 'win32' && /not recognized|command not found|not found/i.test(`${stdout}\n${stderr}`)) {
      return { started: false }
    }
    if (error?.status !== undefined || error?.stdout !== undefined || error?.stderr !== undefined) {
      // Audit tools report vulnerabilities through both JSON and a nonzero status.
      return { started: true, text: stdout }
    }
    return { started: false }
  }
}

function releaseDeps(context) {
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
    const result = runAudit(context.root, audit.tool)
    if (!result.started) {
      console.log(`deps: ${audit.tool} not found, its audit did not run`)
      continue
    }
    const counts = audit.counts(result.text)
    if (counts === undefined) {
      console.log(`deps: could not read the ${audit.tool} audit output`)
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
  const specification = specifications[command]
  if (specification === undefined) {
    usage(RELEASE_USAGE)
    return
  }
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
      const text = execFileSync('git', args, {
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
  let command = found
  let args = argv.slice(1)
  let verbatim = false
  if (process.platform === 'win32' && /\.(cmd|bat)$/i.test(found)) {
    // cmd.exe /s strips one outer pair of quotes, so the whole line is quoted once more and passed verbatim (as scan-cli does);
    // without verbatim node escapes the quotes and cmd cannot find the tool.
    const quote = value => `"${String(value).replace(/"/g, '')}"`
    command = 'cmd.exe'
    args = ['/d', '/s', '/c', `"${[found, ...args].map(quote).join(' ')}"`]
    verbatim = true
  }
  try {
    execFileSync(command, args, {
      cwd: root,
      encoding: 'utf8',
      timeout: 120000,
      maxBuffer: 16 * 1024 * 1024,
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsVerbatimArguments: verbatim,
    })
    return { ok: true }
  } catch (error) {
    return { ok: false, stdout: output(error?.stdout), stderr: output(error?.stderr) }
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
  const files = normalizedFiles(root, names)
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
