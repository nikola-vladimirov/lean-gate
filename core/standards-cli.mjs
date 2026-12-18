// 4.0 P7 (3.1 D14 to D16): `lean-gate standards status | update | nudge`. How old the WordPress standards are comes from one small
// file in the plugin (the rules are in core/standards.ts). `status` shows it. `update` changes no guide: the work is reading web
// pages and editing the guide, which is the lead session's, so it only writes the brief for it, as a job in the lean-gate repo when
// run there (through `lean-gate job new`, so the folder is named as every job is), else printed. It never fetches, never edits the
// guide and never commits. `nudge` is what session start runs, and only when the file is stale: the one line, in a WordPress
// folder by the project card's own detection (project-cli.mjs `typeOf`), never anywhere else.
/* eslint-disable security/detect-non-literal-fs-filename -- the record is the plugin's own file or the one LEAN_WP_STANDARDS names; the job folder is checked to be inside docs/jobs of the repo before anything is written */
import * as fs from 'node:fs'
import * as path from 'node:path'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import * as S from './dist/standards.js'

const pluginRoot = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const slash = p => p.replace(/\\/g, '/')
const pad = n => String(n).padStart(2, '0')
const today = () => {
  const d = new Date()
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}
const lstat = file => {
  try {
    return fs.lstatSync(file)
  } catch {
    return undefined
  }
}

const USAGE = [
  'lean-gate standards status    when the WordPress standards were last updated, how old that is, and the tool versions recorded then',
  'lean-gate standards update    write the brief for an update: a job in the lean-gate repo when run there, else printed (changes no guide)',
  `lean-gate standards nudge     the line session start prints in a WordPress folder once the standards are over ${S.STALE_DAYS} days old`,
]
function usage() {
  for (const line of USAGE) console.error(line)
  process.exitCode = 2
}

// ---- The record

// The plugin's own file, or the one LEAN_WP_STANDARDS names (the selftest points it at a scratch file).
export const recordFile = () => process.env.LEAN_WP_STANDARDS || path.join(pluginRoot, S.RECORD)

// What a record says on `now` (YYYY-MM-DD). It is read only as a plain file of at most S.MAX_RECORD bytes, never through a link.
export function standingNow(now, file = recordFile()) {
  const st = lstat(file)
  if (st === undefined) return { state: 'missing' }
  if (!st.isFile()) return { state: 'unreadable', why: 'it is not a plain file' }
  if (st.size > S.MAX_RECORD) return { state: 'unreadable', why: `it is over ${S.MAX_RECORD} bytes` }
  try {
    return S.standing(fs.readFileSync(file, 'utf8'), now)
  } catch {
    return { state: 'unreadable', why: 'it could not be read' }
  }
}

// ---- status

function runStatus() {
  const file = recordFile()
  const s = standingNow(today(), file)
  for (const line of S.statusLines(s, slash(file))) console.log(line)
  if (s.state === 'missing' || s.state === 'unreadable') process.exitCode = 1
}

// ---- nudge

// The kind of project the folder is comes from project-cli.mjs, the detection the project card uses; a WordPress type starts with
// "wordpress", as everywhere else it is asked. Loaded only here, and only for a stale record. A nudge is never worth an error.
async function runNudge() {
  const s = standingNow(today())
  if (s.state !== 'stale') return
  try {
    const { typeOf } = await import('./project-cli.mjs')
    const type = await typeOf(process.cwd())
    if (typeof type === 'string' && type.startsWith('wordpress')) console.log(S.nudgeLine(s.age))
  } catch {
    // no line
  }
  process.exitCode = 0
}

// ---- update

const git = (dir, args) => {
  try {
    return execFileSync('git', ['-C', dir, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 10000, windowsHide: true }).trim()
  } catch {
    return undefined
  }
}

// The lean-gate repo: its plugin manifest is named lean-gate and the skill folder is there.
function isLeanGateRepo(top) {
  const manifest = `${top}/.claude-plugin/plugin.json`
  const st = lstat(manifest)
  if (!st?.isFile() || st.size > 20000 || !lstat(`${top}/skills/lean-gate`)?.isDirectory()) return false
  try {
    return JSON.parse(fs.readFileSync(manifest, 'utf8')).name === 'lean-gate'
  } catch {
    return false
  }
}

// Makes the job with `lean-gate job new` and writes the brief into it as its contract (the frontmatter job new made stays). The folder
// job new prints must be a new standards job under docs/jobs of this repo, or nothing is written.
async function makeJob(top, facts) {
  let out
  try {
    out = execFileSync(process.execPath, [path.join(pluginRoot, 'core', 'cli.mjs'), 'job', 'new', S.JOB_NAME, '--kind', 'code'], {
      cwd: top, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 30000, windowsHide: true,
    })
  } catch (error) {
    return { problem: String(error.stderr || error.message).trim().split('\n')[0] }
  }
  const made = path.resolve(out.trim())
  const name = slash(path.relative(path.resolve(top, 'docs', 'jobs'), made))
  if (!S.isStandardsJob(name)) return { problem: `job new named ${slash(made)}, which is not a new ${S.JOB_NAME} job in docs/jobs` }
  const dir = slash(made)
  const file = `${dir}/CONTEXT.md`
  const J = await import('./dist/jobs.js')
  const st = lstat(file)
  if (!st?.isFile() || st.size > J.MAX_CONTRACT) return { dir, problem: `${file} is not the contract job new made` }
  const text = S.contractText(fs.readFileSync(file, 'utf8'), S.briefBody({ ...facts, title: `${name}: bring the WordPress standards up to date` }), J.setFrontmatter)
  if (text === undefined) return { dir, problem: `${file} has no frontmatter` }
  const problems = J.parseContract(text).problems
  if (problems.length > 0) return { dir, problem: `the brief is not a sound contract (${problems.join('; ')})` }
  fs.writeFileSync(file, text)
  return { dir }
}

async function runUpdate() {
  const now = today()
  const top = git(process.cwd(), ['rev-parse', '--show-toplevel'])
  const own = top !== undefined && top !== '' && isLeanGateRepo(slash(path.resolve(top)))
  // In the lean-gate repo the update changes that repo's record, so that is the one whose date it reads.
  const file = own ? `${slash(path.resolve(top))}/${S.RECORD}` : recordFile()
  const s = standingNow(now, file)
  if (s.state !== 'fresh' && s.state !== 'stale') {
    console.error(`lean-gate standards: no update can start: ${S.problemText(s, slash(file))}. lean-gate health says what to do.`)
    process.exitCode = 1
    return
  }
  const facts = { updated: s.updated, age: s.age, today: now, tools: s.tools }
  if (!own) {
    console.log('lean-gate standards update: this folder is not the lean-gate repo, so no job was made. Run it inside a lean-gate checkout to make the brief a job there.')
    console.log('Nothing was fetched, changed or committed. The brief:')
    console.log('')
    console.log(S.briefBody({ ...facts, title: 'Bring the WordPress standards up to date' }))
    return
  }
  const job = await makeJob(slash(path.resolve(top)), facts)
  if (job.problem !== undefined) {
    console.error(job.dir === undefined
      ? `lean-gate standards: no job was made (${job.problem}); the brief follows.`
      : `lean-gate standards: the job in ${job.dir} was left as job new made it (${job.problem}); the brief follows.`)
    console.log(S.briefBody({ ...facts, title: 'Bring the WordPress standards up to date' }))
    process.exitCode = 1
    return
  }
  console.log(`Wrote the update brief as a job: ${job.dir}/CONTEXT.md`)
  console.log(`It names the sources to read since ${s.updated} (${S.ageWords(s.age)}), the files to change and the rules: a branch, a what-changed list, the selftest, and your yes before any merge or release.`)
  console.log('Nothing was fetched, changed or committed. The job is for the lead session to do by hand, not for lean-gate job run.')
}

export async function runStandards(args = []) {
  process.exitCode = 0
  const [command, ...rest] = args
  if (rest.length > 0) return usage()
  if (command === 'status') return runStatus()
  if (command === 'update') return runUpdate()
  if (command === 'nudge') return runNudge()
  return usage()
}
