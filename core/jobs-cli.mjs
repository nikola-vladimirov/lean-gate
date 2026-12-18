// 4.0 P4 (D8, D9, D31, D48, D50): `lean-gate job new | list | run | stage | brief | set | verdict | check | archive`, jobs as folders. This does
// the file work and every check, with the pure rules in core/jobs.ts, and (4.0 P8 batch 5, from bin/lib/jobs.sh) runs the delegate and
// the board around it: `run`, `stage` and `verdict` are the whole flows. A job is
// <project>/docs/jobs/YYYY-MM-DD-short-name/ with CONTEXT.md (the contract), output/ and check.md. The project is the git top level,
// else the current folder. A job is named on the command line by its folder name, or by its name after the date when only one job
// has it. `stage <NN or name>` makes the job for one stage of the project (stages/NN_name/) and runs it; `brief <job>` and
// `set <job> key=value...` are the two steps `run` uses. Exit codes: 0 done, 1 refused, 2 usage, 3 a failed check stops the run (or the
// stage), or no helper answered, 4 the job waits for its verdict.
import * as fs from 'node:fs'
import * as path from 'node:path'
import { execFileSync, spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import * as B from './dist/board.js'
import * as D from './dist/delegate.js'
import * as J from './dist/jobs.js'
import * as S from './dist/scan.js'
import * as G from './dist/stages.js'
import * as V from './dist/vault.js'
import { boardAppend, boardFile } from './board-cmd.mjs'
import { sharedFor, sharedReal } from './vault-cli.mjs'

const CLI = path.join(path.dirname(fileURLToPath(import.meta.url)), 'cli.mjs')

const USAGE = [
  'lean-gate job new <short-name> [--kind read|code|review]',
  'lean-gate job list',
  'lean-gate job run <job> [model]',
  'lean-gate job stage <NN or name> [model]',
  'lean-gate job verdict <job> accepted|fixed|redone [why]',
  'lean-gate job check <job>',
  'lean-gate job archive [--days 30] [--apply]',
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

// Whether a file can go on the desk: a plain file with something in it. A problem in plain words, or undefined.
function fileProblem(file, rel) {
  let st
  try {
    st = fs.statSync(file)
  } catch {
    return `input missing: ${rel}`
  }
  if (!st.isFile()) return `input is not a file: ${rel}`
  if (st.size === 0) return `input is empty: ${rel}`
  return undefined
}

// Whether a project file can go on the desk: its real place is still inside the project (a link could lead out of it, or to a
// secret).
function inputProblem(project, rel) {
  const file = path.join(project, rel)
  const plain = fileProblem(file, rel)
  if (plain !== undefined) return plain
  try {
    const back = slash(path.relative(fs.realpathSync.native(project), fs.realpathSync.native(file)))
    if (back.startsWith('..') || path.isAbsolute(back) || J.pathRefusal(back) !== undefined) return `input is refused (a link leads outside the project or to a secret file): ${rel}`
  } catch {
    return `input missing: ${rel}`
  }
  return undefined
}

// Shared data (D50) lies in the vault, not in the project: a path `_lean/shared/<folder>/...` is read from the vault root, and by
// its real place, which must be inside a folder the project lists.
function sharedInputProblem(vault, listed, rel) {
  const file = path.join(vault, rel)
  const plain = fileProblem(file, rel)
  if (plain !== undefined) return plain
  const real = sharedReal(vault, listed, file)
  if (real.problem === 'missing') return `input missing: ${rel}`
  if (real.rel === undefined) return `input is refused (${real.problem}): ${rel}`
  return J.pathRefusal(real.rel) === undefined ? undefined : `input is refused (a secret file): ${rel}`
}

// What stops these Inputs paths (project-relative, from the pure check) from going on the desk, in plain words. A path into
// _lean/shared/ passes only when the project is registered and its AGENTS.md lists the folder under `shared:`.
function deskProblems(project, paths) {
  const { vault, listed, registered } = sharedFor(project)
  const problems = []
  for (const p of paths) {
    const shared = J.isSharedPath(p)
    const listing = shared ? J.sharedProblem(p, listed) : undefined
    const why = !shared ? inputProblem(project, p)
      : !registered ? `${p} is shared data and shared data needs a registered project (lean-gate project setup)`
        : listing !== undefined ? listing
          : vault === undefined ? `${p} is shared data and there is no _lean folder above the project`
            : sharedInputProblem(vault, listed, p)
    if (why !== undefined) problems.push(why)
  }
  return problems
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
  all.push(...deskProblems(job.project, paths))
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

// Where the accepted answer of a stage job goes (D48): a new run folder in the stage's outputs/. A problem in plain words, or the
// answer to copy and the folder to put it in.
function handOnPlan(job, stage) {
  const stageDir = `${job.project}/stages/${stage}`
  if (!lstat(stageDir)?.isDirectory() || !lstat(`${stageDir}/CONTEXT.md`)?.isFile()) return { problem: `its stage ${stage} is gone (stages/${stage}/CONTEXT.md)` }
  const outputs = `${stageDir}/outputs`
  if (lstat(outputs) !== undefined && !lstat(outputs).isDirectory()) return { problem: `stages/${stage}/outputs is not a plain folder` }
  const answer = J.newestOutput(outputsOf(job.dir))
  return answer === undefined ? { problem: 'it has no answer to hand on' } : { source: `${job.dir}/output/${answer}`, outputs }
}

// Copies the answer into the stage's next run folder, as answer.md, and returns where it went (project-relative). The folder is
// made with a plain mkdir, so two answers handed on at once never share a run.
function handOn(stage, plan) {
  fs.mkdirSync(plan.outputs, { recursive: true })
  for (let tries = 0; tries < 20; tries++) {
    const run = G.nextRunFolder(names(plan.outputs), today())
    const dir = `${plan.outputs}/${run}`
    try {
      fs.mkdirSync(dir)
    } catch (error) {
      if (error.code === 'EEXIST') continue
      throw error
    }
    try {
      fs.copyFileSync(plan.source, `${dir}/answer.md`, fs.constants.COPYFILE_EXCL)
    } catch (error) {
      // an empty run folder would be the newest run of the stage and hand on nothing
      try {
        fs.rmdirSync(dir)
      } catch {
        // not empty after all: leave it
      }
      throw error
    }
    return `stages/${stage}/outputs/${run}/answer.md`
  }
  throw new Error('no free run folder')
}

// job verdict [--check] <job> accepted|fixed|redone [why]: check.md gets the verdict line, the frontmatter the status and why. An
// accepted answer of a stage job is handed on to its stage's next run folder.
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
  // Only an accepted answer is handed on: a fixed one was mended by hand, and the file here is the helper's own.
  const hand = word === 'accepted' && contract.stage !== '' ? handOnPlan(job, contract.stage) : undefined
  if (hand?.problem !== undefined) return stop(1, `job verdict: ${job.name}: ${hand.problem}`)
  if (check) {
    console.log(`${job.name}\t${contract.card}`)
    return
  }
  const handed = hand === undefined ? undefined : handOn(contract.stage, hand)
  writeFile(checkFile, J.checkText(old.text, word, why, today()))
  writeContext(file, c.text, { status: word, why })
  console.log(`verdict ${word} on ${job.name}`)
  if (handed !== undefined) console.log(`handed on: ${handed}`)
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

// Days between two YYYY-MM-DD dates. A date is a calendar day, so no time zone or daylight saving moves it.
const dayNumber = date => Date.UTC(Number(date.slice(0, 4)), Number(date.slice(5, 7)) - 1, Number(date.slice(8, 10))) / 86400000

// How many days old a job is on `now` (YYYY-MM-DD), by the date in its folder name; undefined when the name has no real date.
export function jobAge(name, now) {
  const date = J.JOB_DIR.exec(name)?.[1]
  return date === undefined || !J.isDate(date) ? undefined : dayNumber(now) - dayNumber(date)
}

// The name a job takes in the archive: its own, or with -2, -3 and on while that name is taken there (names compare without case).
export function archiveName(name, taken) {
  const used = new Set(taken.map(t => t.toLowerCase()))
  for (let n = 1; n <= 99; n++) {
    const candidate = n === 1 ? name : `${name}-${n}`
    if (!used.has(candidate.toLowerCase())) return candidate
  }
  return undefined
}

// job archive [--days N] [--apply] (D31): the accepted jobs older than N days (default 30, by the date in the folder name) move from
// docs/jobs/ to archive/jobs/ of the project, under the same name, or with -2, -3 and on when that name is taken there. A dry run
// unless --apply. The move is one rename, never a copy and a delete: a folder that cannot be renamed (a program holds it open)
// stays where it is, and is named. Failed, open, waiting, running, fixed and redone jobs stay.
function runArchive(args) {
  let days = 30
  let apply = false
  for (let i = 0; i < args.length; i++) {
    const arg = args[i] ?? ''
    if (arg === '--apply') apply = true
    else if (arg === '--days' && args[i + 1] !== undefined) {
      const given = args[++i] ?? ''
      if (!/^\d{1,5}$/.test(given)) return stop(1, 'job archive: --days is a whole number of days, like --days 30')
      days = Number(given)
    } else return usage()
  }
  const project = projectRoot()
  const root = `${project}/docs/jobs`
  const archive = `${project}/archive/jobs`
  // Both ends are plain folders inside the project: a link at either (a cloned repo can hold one) could lead the jobs anywhere.
  for (const dir of [`${project}/docs`, root, `${project}/archive`, archive]) {
    if (lstat(dir) !== undefined && !lstat(dir)?.isDirectory()) return stop(1, `job archive: ${dir.slice(project.length + 1)} is not a plain folder`)
  }
  const now = today()
  const old = J.jobNames(names(root)).filter(name => {
    const age = jobAge(name, now)
    if (age === undefined || age <= days || !lstat(`${root}/${name}`)?.isDirectory()) return false
    const c = readPlain(`${root}/${name}/CONTEXT.md`, J.MAX_CONTRACT)
    return c.text !== undefined && J.parseContract(c.text).contract.status === 'accepted'
  })
  if (old.length === 0) {
    console.log(`job archive: nothing to move (no accepted job is older than ${days} days)`)
    return
  }
  const taken = names(archive)
  const plan = []
  for (const name of old) {
    const to = archiveName(name, taken)
    if (to === undefined) {
      stop(1, `job archive: ${name} stays: ${name}-2 to ${name}-99 are all taken in archive/jobs`)
      continue
    }
    taken.push(to)
    plan.push({ name, to })
  }
  const moved = []
  if (apply && plan.length > 0) {
    fs.mkdirSync(archive, { recursive: true })
    for (const { name, to } of plan) {
      try {
        fs.renameSync(`${root}/${name}`, `${archive}/${to}`)
        moved.push({ name, to })
      } catch (error) {
        stop(1, `job archive: ${name} stays where it is: ${error.code ?? error.message} (is a program using the folder?)`)
      }
    }
  }
  const shown = apply ? moved : plan
  const what = `accepted job(s) older than ${days} days`
  console.log(apply ? `job archive: moved ${moved.length} ${what} to archive/jobs/:` : `job archive: ${plan.length} ${what} would move to archive/jobs/ (nothing changed; --apply moves them):`)
  for (const { name, to } of shown) console.log(`  ${name} -> archive/jobs/${to}`)
}

// The nearest _templates/brief/CONTEXT.md, walking up from the project, else the built-in copy. D22: a _templates/ inside a repo came
// with a clone, so only the folders outside every repo are looked at (V.outsideRepos, the rule findVault follows).
function findTemplate(project) {
  for (const dir of V.outsideRepos(project, fs.existsSync)) {
    const t = readPlain(`${dir}/_templates/brief/CONTEXT.md`, J.MAX_CONTRACT)
    if (t.text !== undefined) return t.text
  }
  return J.TEMPLATE
}

// The folder of a new job: today's date and the short name (-2, -3 when taken), with output/ and a CONTEXT.md made by text(id). The
// folder is made with a plain mkdir, so two jobs created at once never share a name: the second one tries the next.
function createJob(project, short, text) {
  const root = `${project}/docs/jobs`
  fs.mkdirSync(root, { recursive: true })
  const date = today()
  for (let tries = 0; tries < 20; tries++) {
    const id = J.jobFolderName(names(root), date, short)
    if (id === undefined) return { problem: `${short} already has 99 jobs for ${date}; use another name` }
    const dir = `${root}/${id}`
    try {
      fs.mkdirSync(dir)
    } catch (error) {
      if (error.code === 'EEXIST') continue
      throw error
    }
    fs.mkdirSync(`${dir}/output`)
    fs.writeFileSync(`${dir}/CONTEXT.md`, text(id), { flag: 'wx' })
    return { id, dir }
  }
  return { problem: 'other jobs took every name tried; run it again' }
}

// job new <short-name> [--kind read|code|review]: a job folder from the nearest brief template.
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
  const template = findTemplate(project)
  const made = createJob(project, name, id => J.fillTemplate(template, { id, project: path.basename(project), kind }))
  if (made.problem !== undefined) return stop(1, `job new: ${made.problem}`)
  console.log(made.dir)
}

// The files of the newest run of a stage: stages/<dir>/outputs/<run>/<file>, project-relative, or why there are none.
function runFiles(stagesDir, dir) {
  const outputs = `${stagesDir}/${dir}/outputs`
  const run = J.newestRun(names(outputs).filter(r => lstat(`${outputs}/${r}`)?.isDirectory()))
  const files = run === undefined ? [] : names(`${outputs}/${run}`).filter(f => !f.startsWith('.') && (lstat(`${outputs}/${run}/${f}`)?.size ?? 0) > 0 && lstat(`${outputs}/${run}/${f}`)?.isFile())
  if (files.length === 0) return { problem: `the stage before (${dir}) has no accepted answer yet: run it, and accept it, first` }
  const odd = files.filter(f => /[`\r\n]/.test(f))
  if (odd.length > 0) return { problem: `the newest run of ${dir} holds a file name with a backtick or a line break` }
  return { paths: files.map(f => `stages/${dir}/outputs/${run}/${f}`) }
}

// job stage <NN or name>: the job for one stage of the project (D48). Its Inputs are the stage's own CONTEXT.md, the files its
// `## Reads` list names and, from the second stage on, the files of the newest run of the stage before. `stage:` in its contract
// says where an accepted answer is handed on. Nothing is made when the stage cannot run (exit 3), so no failed job is left behind.
function runStage(args) {
  if (args.length !== 1) return usage()
  const project = projectRoot()
  const stagesDir = `${project}/stages`
  const stages = G.listStages(names(stagesDir).filter(n => lstat(`${stagesDir}/${n}`)?.isDirectory()))
  const found = J.findStage(stages, args[0] ?? '')
  if (found.stage === undefined) return stop(1, `job stage: ${found.problem}`)
  const { dir, n } = found.stage
  const context = readPlain(`${stagesDir}/${dir}/CONTEXT.md`, J.MAX_CONTRACT)
  if (context.text === undefined) return stop(3, `job stage: ${dir}: ${context.problem}`)
  // stageContract says whether the stage file is sound; its Reads are then read as strictly as any Inputs list.
  const reads = J.listedPaths(context.text, 'reads', project)
  const kind = J.stageKind(context.text)
  const problems = [...G.stageContract(context.text).problems, ...reads.refused]
  if (kind === undefined) problems.push('kind is read, code or review')
  const before = J.previousStage(stages, n)
  const previous = before === undefined ? { paths: [] } : runFiles(stagesDir, before.dir)
  if (previous.problem !== undefined) problems.push(previous.problem)
  const desk = [...new Set([`stages/${dir}/CONTEXT.md`, ...reads.paths, ...(previous.paths ?? [])])]
  if (desk.length > J.MAX_INPUTS) problems.push(`${desk.length} files on the desk; the most is ${J.MAX_INPUTS}`)
  if (problems.length === 0) problems.push(...deskProblems(project, desk))
  if (problems.length > 0) return stop(3, `job stage: ${dir} cannot run: ${[...new Set(problems)].join('; ')}`)
  const made = createJob(project, J.stageJobName(dir) ?? 'stage', id => J.stageJobText({ id, project: path.basename(project), kind: kind ?? 'code', stage: dir, reads: reads.paths, previous: previous.paths ?? [] }))
  if (made.problem !== undefined) return stop(1, `job stage: ${made.problem}`)
  console.error(`lean-gate: job stage: ${made.id} made for ${dir}: ${desk.length} files on the desk${before === undefined ? '' : `, ${(previous.paths ?? []).length} from ${before.dir}`}`)
  console.log(made.id)
}

function usage() {
  for (const line of USAGE) console.error(line)
  process.exitCode = 2
}

// ---- run, stage and verdict: the delegate and the board around the steps above (from bin/lib/jobs.sh)

// Runs one of this file's own synchronous steps and gives back the lines it printed on stdout and the exit code it set; what it says
// on stderr goes out as it is said.
function capture(step, args) {
  const lines = []
  const log = console.log
  const saved = process.exitCode
  process.exitCode = 0
  console.log = (...parts) => lines.push(parts.join(' '))
  try {
    step(args)
  } finally {
    console.log = log
  }
  const code = Number(process.exitCode ?? 0)
  process.exitCode = saved
  return { code, lines }
}

// The empty file a failed run reserved goes; an output with text in it stays, and so does anything that is not a job's answer file.
function removeReserved(out) {
  const st = lstat(out)
  if (!D.reservedOutput(out) || st?.isFile() !== true || st.size > 1_000_000 || D.hasAnswer(fs.readFileSync(out))) return
  fs.rmSync(out, { force: true })
}

// job run <job> [model]: the check (brief), the delegate from the project root, then the job and its card put in agreement. Exit 3: the
// check failed or no helper answered; 4: a verdict is owed first.
async function jobRun(args) {
  if (args.length < 1 || args.length > 2) return stop(1, 'job run: give <job> [model]')
  const [id = '', model = ''] = args
  if (model !== '' && !D.validPreferId(model)) return stop(1, `job run: ${model} is not a model id (runner/model, as ollama/qwen3:8b)`)
  // A failed check exits 3 with its reason already printed, and nothing is sent.
  const spec = capture(runBrief, [id])
  if (spec.code !== 0) {
    process.exitCode = spec.code
    return
  }
  const [brief = '', out = '', kind = ''] = (spec.lines[0] ?? '').split('\t')
  if (!(lstat(brief)?.isFile() === true && out !== '' && kind !== '')) return stop(1, 'job run: the check gave no brief')
  // The job is named once, by the folder the check found, so a name another job takes meanwhile cannot move the later steps.
  const job = path.basename(path.dirname(brief))
  // The delegate runs in the project root, where @file paths are read from and the board is found.
  const top = projectRoot()
  const { consoleIo, delegateCommand } = await import('./delegate-cli.mjs')
  const printed = []
  const rc = await delegateCommand(['run', brief, out, kind, ...(model === '' ? [] : [model])], { ...consoleIo(top), out: line => printed.push(line) })
  if (printed.length > 0) console.log(printed.join('\n'))
  if (rc !== 0) {
    removeReserved(out)
    capture(runSet, [job, 'status=draft'])
    process.exitCode = rc
    return
  }
  const card = D.lastCard(printed)
  if (capture(runSet, [job, 'status=waiting', ...(card === undefined ? [] : [`card=${card}`])]).code !== 0) return stop(1, `job run: the answer is in ${out}, but the job's status was not saved`)
  // The card names its job, so the board reads as a list of jobs.
  if (card !== undefined) {
    try {
      boardAppend('note', card, `job docs/jobs/${job}`, path.resolve(top, boardFile(top)))
    } catch {
      // the note is a courtesy: the card and the job already agree
    }
  }
  console.log(`job ${job}: the answer is in ${out}; judge it with lean-gate job verdict ${job} accepted|fixed|redone [why]`)
}

// job stage <NN or name> [model]: the node side checks the stage and makes the job (exit 3 and nothing made when the stage cannot
// run), then it runs like any job. The model is checked first, so a bad one leaves no job behind.
async function jobStage(args) {
  if (args.length < 1 || args.length > 2) return stop(1, 'job stage: give <NN or name> [model]')
  const [stage = '', model = ''] = args
  if (model !== '' && !D.validPreferId(model)) return stop(1, `job stage: ${model} is not a model id (runner/model, as ollama/qwen3:8b)`)
  const made = capture(runStage, [stage])
  if (made.code !== 0) {
    process.exitCode = made.code
    return
  }
  await jobRun([made.lines[0] ?? '', ...(model === '' ? [] : [model])])
}

// job verdict <job> accepted|fixed|redone [why]: the board first, since it can refuse (only the lead writes verdicts, the card must have
// a run), and then the job stays as it was.
function jobVerdict(args) {
  if (args.length < 2) return stop(1, 'job verdict: give <job> accepted|fixed|redone [why]')
  const [id = '', word = '', ...rest] = args
  const why = rest.join(' ')
  const given = why === '' ? [] : [why]
  // The check prints the job's folder name and its card, tab-separated; the name is used from here on.
  const found = capture(runVerdict, ['--check', id, word, ...given])
  if (found.code !== 0) {
    process.exitCode = found.code
    return
  }
  const [job = '', card = ''] = (found.lines[0] ?? '').split('\t')
  if (card !== '') {
    const board = spawnSync(process.execPath, [CLI, 'board-cmd', 'verdict', card, word, ...given], { cwd: projectRoot(), stdio: 'inherit', shell: false, windowsHide: true, timeout: 300000 })
    if (board.status !== 0) return stop(1, `job verdict: the board did not take it, so the job is unchanged (to judge it without the card: lean-gate job set ${job} card=)`)
  }
  runVerdict([job, word, ...given])
}

export async function runJob(args) {
  const [cmd = '', ...rest] = args
  const table = { new: runNew, list: runList, run: jobRun, stage: jobStage, brief: runBrief, set: runSet, verdict: jobVerdict, check: runCheck, archive: runArchive }
  if (Object.hasOwn(table, cmd)) await table[cmd](rest)
  else stop(1, "job: 'new <short-name> [--kind read|code|review]', 'list', 'run <job> [model]', 'stage <NN or name> [model]', 'verdict <job> accepted|fixed|redone [why]', 'check <job>' or 'archive [--days 30] [--apply]'")
}
