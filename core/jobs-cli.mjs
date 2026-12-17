// 4.0 P4 (D8, D9, D31): `lean-gate job new | list | brief | set | verdict | check`, jobs as folders. bin/lib/jobs.sh runs the delegate
// around it; this does the file work and every check, with the pure rules in core/jobs.ts. A job is
// <project>/docs/jobs/YYYY-MM-DD-short-name/ with CONTEXT.md (the contract), output/ and check.md. The project is the git top level,
// else the current folder. A job is named on the command line by its folder name, or by its name after the date when only one job
// has it. `brief <job>` and `set <job> key=value...` are for bin/lib/jobs.sh. Exit codes: 0 done, 1 refused, 2 usage, 3 a failed
// check stops the run, 4 the job waits for its verdict.
import * as fs from 'node:fs'
import * as path from 'node:path'
import { execFileSync } from 'node:child_process'
import * as B from './dist/board.js'
import * as J from './dist/jobs.js'
import * as S from './dist/scan.js'
import * as V from './dist/vault.js'

const USAGE = [
  'lean-gate job new <short-name> [--kind read|code|review]',
  'lean-gate job list',
  'lean-gate job run <job> [model]',
  'lean-gate job verdict <job> accepted|fixed|redone [why]',
  'lean-gate job check <job>',
  '<job> is the folder name (2026-12-17-fix-login), or the name after the date (fix-login) when only one job has it',
]

const slash = p => p.replace(/\\/g, '/')
const pad = n => String(n).padStart(2, '0')
const today = () => {
  const d = new Date()
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}
const stop = (code, text) => {
  console.error(`lean-gate: ${text}`)
  process.exitCode = code
}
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

// A plain file's text. A link, a folder or a file over `max` bytes is not read: a link in a cloned repo could point at a secret.
function readPlain(file, max) {
  const st = lstat(file)
  const name = path.basename(file)
  if (st === undefined) return { problem: `${name} is missing` }
  if (!st.isFile()) return { problem: `${name} is not a plain file` }
  if (st.size > max) return { problem: `${name} is over ${max} bytes` }
  return { text: fs.readFileSync(file, 'utf8') }
}

// Through a temp file and a rename: a half-written file is never seen, and a link planted at the name is replaced, not followed.
function writeFile(file, text) {
  const tmp = `${file}.${process.pid}.tmp`
  try {
    fs.writeFileSync(tmp, text, { flag: 'wx' })
    fs.renameSync(tmp, file)
  } catch (error) {
    fs.rmSync(tmp, { force: true })
    throw error
  }
}

// Sets frontmatter keys in a contract that was just read; the rest of the file stays as it was.
function writeContext(file, text, updates) {
  const next = J.setFrontmatter(text, updates)
  if (next !== text) writeFile(file, next)
}

function projectRoot() {
  try {
    const top = execFileSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 10000 }).trim()
    if (top !== '') return slash(path.resolve(top))
  } catch {
    // not a repository: the folder itself is the project
  }
  return slash(process.cwd())
}

// The job folder for `id`, or why there is none.
function jobFor(id) {
  const project = projectRoot()
  const root = `${project}/docs/jobs`
  const found = J.findJob(names(root), id)
  if (found.name === undefined) return { problem: found.problem }
  const dir = `${root}/${found.name}`
  if (!lstat(dir)?.isDirectory()) return { problem: `${found.name} is not a plain folder` }
  return { project, name: found.name, dir }
}

// The outputs that hold something. The empty file a run reserved, and a dot file, are not outputs.
function outputsOf(dir) {
  return names(`${dir}/output`).filter(n => {
    const st = lstat(`${dir}/output/${n}`)
    return !n.startsWith('.') && st !== undefined && st.isFile() && st.size > 0
  })
}

// Whether an input can go on the desk: a plain file with something in it whose real place is still inside the project (a link
// could lead out of it, or to a secret).
function inputProblem(project, rel) {
  const file = path.join(project, rel)
  let st
  try {
    st = fs.statSync(file)
  } catch {
    return `input missing: ${rel}`
  }
  if (!st.isFile()) return `input is not a file: ${rel}`
  if (st.size === 0) return `input is empty: ${rel}`
  try {
    const back = slash(path.relative(fs.realpathSync.native(project), fs.realpathSync.native(file)))
    if (back.startsWith('..') || path.isAbsolute(back) || J.pathRefusal(back) !== undefined) return `input is refused (a link leads outside the project or to a secret file): ${rel}`
  } catch {
    return `input missing: ${rel}`
  }
  return undefined
}

// The check there judged an earlier run: keep it beside the new one (check-1.md, check-2.md), unless it is the same as `next`.
function archiveCheck(dir, next) {
  const file = `${dir}/check.md`
  const st = lstat(file)
  if (!st?.isFile()) return
  if (next !== undefined && st.size <= 200000 && fs.readFileSync(file, 'utf8').trim() === next.trim()) return
  try {
    fs.renameSync(file, `${dir}/${J.archiveCheckName(names(dir))}`)
  } catch (error) {
    // another run of this job moved it first
    if (error.code !== 'ENOENT') throw error
  }
}

// A run that cannot start: check.md says why on its first line, the status is failed, exit 3.
function failRun(job, text, problems) {
  const line = J.failLine(problems)
  archiveCheck(job.dir, line)
  writeFile(`${job.dir}/check.md`, `${line}\n`)
  if (text !== undefined) writeContext(`${job.dir}/CONTEXT.md`, text, { status: 'failed' })
  stop(3, `job ${job.name}: ${line}`)
}

// The next free output name, taken by creating the file: a second run of the job meanwhile takes the next one.
function reserveOutput(outDir) {
  for (let tries = 0; tries < 20; tries++) {
    const name = J.nextOutputName(names(outDir))
    try {
      fs.writeFileSync(`${outDir}/${name}`, '', { flag: 'wx' })
      return name
    } catch (error) {
      if (error.code !== 'EEXIST') throw error
    }
  }
  throw new Error('no free output name')
}

// job brief <job>: the check before a run. A fail stops it (exit 3). Otherwise .brief.md holds the contract and one @file line per
// input and nothing else (only the listed files can reach the sandbox), the next output is reserved, the status is running, and
// one line goes to bin/lib/jobs.sh: the brief, the output and the kind, tab-separated.
function runBrief(args) {
  const job = jobFor(args[0] ?? '')
  if (job.problem !== undefined) return stop(1, `job: ${job.problem}`)
  const file = `${job.dir}/CONTEXT.md`
  const c = readPlain(file, J.MAX_CONTRACT)
  if (c.text === undefined) return failRun(job, undefined, [c.problem])
  const { contract, problems } = J.parseContract(c.text)
  if (contract.status === 'waiting') return stop(4, `job ${job.name} is waiting for its verdict: lean-gate job verdict ${job.name} accepted|fixed|redone [why]`)
  const { paths, refused } = J.inputPaths(c.text, job.project)
  const all = [...problems, ...refused]
  if (paths.length === 0 && refused.length === 0 && !problems.some(p => p.includes('"## Inputs"'))) all.push('Inputs lists no file')
  for (const p of paths) {
    const why = inputProblem(job.project, p)
    if (why !== undefined) all.push(why)
  }
  const outDir = `${job.dir}/output`
  if (lstat(outDir) !== undefined && !lstat(outDir).isDirectory()) all.push('output is not a plain folder')
  // The sandbox and the check drop every \r before they read lines, so the brief is written without them: no line can start
  // with @file here that the check did not see.
  const body = (c.text.charCodeAt(0) === 0xfeff ? c.text.slice(1) : c.text).replace(/\r/g, '').trimEnd()
  const brief = `${body}\n\n${paths.map(p => `@file ${p}`).join('\n')}\n`
  const copied = S.briefFiles(brief)
  if (all.length === 0 && (copied.length !== paths.length || copied.some((f, i) => f !== paths[i]))) all.push('the brief would name a file the Inputs list does not')
  if (all.length > 0) return failRun(job, c.text, all)
  fs.mkdirSync(outDir, { recursive: true })
  archiveCheck(job.dir)
  const reserved = reserveOutput(outDir)
  writeFile(`${job.dir}/.brief.md`, brief)
  writeContext(file, c.text, { status: 'running' })
  console.log([`${job.dir}/.brief.md`, `${outDir}/${reserved}`, contract.kind].join('\t'))
}

// job set <job> key=value...: status, card and why, each checked (used by bin/lib/jobs.sh).
function runSet(args) {
  const [id = '', ...pairs] = args
  if (pairs.length === 0) return stop(2, 'job set: give <job> key=value...')
  const job = jobFor(id)
  if (job.problem !== undefined) return stop(1, `job: ${job.problem}`)
  const updates = {}
  for (const pair of pairs) {
    const at = pair.indexOf('=')
    const key = at < 0 ? '' : pair.slice(0, at)
    const value = at < 0 ? '' : J.oneLine(pair.slice(at + 1))
    const bad = at < 0 ? `${pair} is not key=value` : J.settingProblem(key, value)
    if (bad !== undefined) return stop(1, `job set: ${bad}`)
    updates[key] = value
  }
  const file = `${job.dir}/CONTEXT.md`
  const c = readPlain(file, J.MAX_CONTRACT)
  if (c.text === undefined) return stop(1, `job ${job.name}: ${c.problem}`)
  writeContext(file, c.text, updates)
}

// job verdict [--check] <job> accepted|fixed|redone [why]: check.md gets the verdict line, the frontmatter the status and why.
// --check only looks (and prints the job's folder name and its board card, tab-separated), so bin/lib/jobs.sh can give the board
// the verdict first and then name the job by its folder.
function runVerdict(args) {
  const check = args[0] === '--check'
  const [id = '', word = '', ...rest] = check ? args.slice(1) : args
  const why = J.oneLine(rest.join(' '))
  const bad = B.checkVerdict(word, why)
  if (bad !== undefined) return stop(1, `job verdict: ${bad}`)
  const job = jobFor(id)
  if (job.problem !== undefined) return stop(1, `job: ${job.problem}`)
  const file = `${job.dir}/CONTEXT.md`
  const c = readPlain(file, J.MAX_CONTRACT)
  if (c.text === undefined) return stop(1, `job ${job.name}: ${c.problem}`)
  const { contract, problems } = J.parseContract(c.text)
  if (problems.length > 0) return stop(1, `job verdict: ${job.name}: mend its contract first: ${problems.join('; ')}`)
  if (contract.status === 'failed') return stop(1, `job verdict: ${job.name} failed its check, and a fail stops it: mend the inputs and run it again`)
  if (contract.status === 'running') return stop(1, `job verdict: ${job.name} is running`)
  if (outputsOf(job.dir).length === 0) return stop(1, `job verdict: ${job.name} has no output to judge: run it first`)
  // A check.md that cannot be read back whole is not written over.
  const checkFile = `${job.dir}/check.md`
  const old = readPlain(checkFile, 200000)
  if (old.text === undefined && lstat(checkFile) !== undefined) return stop(1, `job verdict: ${job.name}: ${old.problem}`)
  if (check) {
    console.log(`${job.name}\t${contract.card}`)
    return
  }
  writeFile(checkFile, J.checkText(old.text, word, why, today()))
  writeContext(file, c.text, { status: word, why })
  console.log(`verdict ${word} on ${job.name}`)
}

// job check <job>: the first line of check.md, or none.
function runCheck(args) {
  const job = jobFor(args[0] ?? '')
  if (job.problem !== undefined) return stop(1, `job: ${job.problem}`)
  const { line } = J.parseCheck(readPlain(`${job.dir}/check.md`, 200000).text)
  console.log(line === '' ? 'none' : line)
}

// job list: <folder name>  status  kind  inputs:N  outputs:N  check:pass|fail|none, one line per job, oldest first.
function runList() {
  const root = `${projectRoot()}/docs/jobs`
  const jobs = J.jobNames(names(root))
  if (jobs.length === 0) {
    console.log('(no jobs yet: lean-gate job new <short-name>)')
    return
  }
  for (const name of jobs) {
    const dir = `${root}/${name}`
    const c = lstat(dir)?.isDirectory() ? readPlain(`${dir}/CONTEXT.md`, J.MAX_CONTRACT) : {}
    const contract = c.text === undefined ? undefined : J.parseContract(c.text).contract
    const inputs = c.text === undefined ? '?' : J.inputItems(c.text).length
    const result = J.parseCheck(readPlain(`${dir}/check.md`, 200000).text).result
    console.log([name, contract?.status ?? '?', contract?.kind ?? '?', `inputs:${inputs}`, `outputs:${outputsOf(dir).length}`, `check:${result}`].join('  '))
  }
}

// The nearest _templates/brief/CONTEXT.md, walking up from the project, else the built-in copy.
function findTemplate(project) {
  for (const dir of V.vaultCandidates(project)) {
    const t = readPlain(`${dir}/_templates/brief/CONTEXT.md`, J.MAX_CONTRACT)
    if (t.text !== undefined) return t.text
  }
  return J.TEMPLATE
}

// job new <short-name> [--kind read|code|review]: a folder named for today and the short name (-2, -3 when taken) with CONTEXT.md and
// output/. The folder is made with a plain mkdir, so two jobs created at once never share a name: the second one tries the next.
function runNew(args) {
  let name
  let kind = 'code'
  for (let i = 0; i < args.length; i++) {
    const arg = args[i] ?? ''
    if (arg === '--kind' && args[i + 1] !== undefined) kind = args[++i] ?? ''
    else if (name === undefined && !arg.startsWith('-')) name = arg
    else return usage()
  }
  const bad = J.checkShortName(name ?? '')
  if (bad !== undefined) return stop(1, `job new: ${bad}`)
  if (!J.KINDS.includes(kind)) return stop(1, 'job new: --kind is read, code or review')
  const project = projectRoot()
  const root = `${project}/docs/jobs`
  const template = findTemplate(project)
  fs.mkdirSync(root, { recursive: true })
  const date = today()
  for (let tries = 0; tries < 20; tries++) {
    const id = J.jobFolderName(names(root), date, name)
    if (id === undefined) return stop(1, `job new: ${name} already has 99 jobs for ${date}; use another name`)
    const dir = `${root}/${id}`
    try {
      fs.mkdirSync(dir)
    } catch (error) {
      if (error.code === 'EEXIST') continue
      throw error
    }
    fs.mkdirSync(`${dir}/output`)
    fs.writeFileSync(`${dir}/CONTEXT.md`, J.fillTemplate(template, { id, project: path.basename(project), kind }), { flag: 'wx' })
    console.log(dir)
    return
  }
  stop(1, 'job new: other jobs took every name tried; run it again')
}

function usage() {
  for (const line of USAGE) console.error(line)
  process.exitCode = 2
}

export function runJob(args) {
  const [cmd = '', ...rest] = args
  const table = { new: runNew, list: runList, brief: runBrief, set: runSet, verdict: runVerdict, check: runCheck }
  if (Object.hasOwn(table, cmd)) table[cmd](rest)
  else usage()
}
