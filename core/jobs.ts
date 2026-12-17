// 4.0 P4 (D8, D9, D31): a delegated job is a folder <project>/docs/jobs/YYYY-MM-DD-short-name/ holding CONTEXT.md (the contract),
// output/ and check.md (first line `pass` or `fail: <why>`). Pure: jobs-cli.mjs does the file work. Everything read from a project
// file is untrusted: it is checked here before it names a path, a board card or a status.
import type { Verdict } from './board.js'
import { denied } from './scan.js'
import { readFront, writeFront } from './vault.js'

export const KINDS = ['read', 'code', 'review'] as const
export type Kind = (typeof KINDS)[number]
export const STATUSES = ['draft', 'running', 'waiting', 'accepted', 'fixed', 'redone', 'failed'] as const
export type Status = (typeof STATUSES)[number]
export const SECTIONS = ['Inputs', 'Process', 'Outputs', 'Check'] as const

export const SHORT_NAME = /^[a-z0-9][a-z0-9-]{0,40}$/
// A job folder: the date, then the short name (up to 41 characters) and, when the name was taken that day, -2 to -99.
export const JOB_DIR = /^(\d{4}-\d{2}-\d{2})-([a-z0-9][a-z0-9-]{0,43})$/
const MAX_SAME_DAY = 99
export const MAX_CONTRACT = 200_000
export const MAX_INPUTS = 50
const MAX_WHY = 500
const MAX_FAIL = 300
const MAX_PATH = 300

const BOM = String.fromCharCode(0xfeff)
const noBom = (s: string): string => (s.startsWith(BOM) ? s.slice(1) : s)
const isKind = (v: unknown): v is Kind => typeof v === 'string' && (KINDS as readonly string[]).includes(v)
export const isStatus = (v: unknown): v is Status => typeof v === 'string' && (STATUSES as readonly string[]).includes(v)
// A frontmatter value as text: empty when the key is empty or missing, and "(a list)" for a block list, which no key here takes.
const str = (v: unknown): string =>
  typeof v === 'string' ? v.trim() : typeof v === 'number' || typeof v === 'boolean' ? String(v) : v === undefined || v === null ? '' : '(a list)'
const clip = (s: string, n = 80): string => s.slice(0, n)

// A note on one line: line breaks and runs of spaces become one space, cut at max.
export const oneLine = (s: string, max = MAX_WHY): string => s.replace(/\s+/g, ' ').trim().slice(0, max)

// ---- Names: a short name, a folder for its day, and how a job is found by either

export function checkShortName(name: string): string | undefined {
  if (SHORT_NAME.test(name)) return undefined
  return 'a job name is lower-case letters, digits and dashes, 1 to 41 characters, starting with a letter or digit (like fix-login)'
}

// A date as YYYY-MM-DD that exists on the calendar (a leap day only in a leap year).
export function isDate(date: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date)
  if (m === null) return false
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])]
  const t = new Date(Date.UTC(y, mo - 1, d))
  return t.getUTCFullYear() === y && t.getUTCMonth() === mo - 1 && t.getUTCDate() === d
}

// The folder for a new job (D31): the date and the short name, and with -2, -3 and on while that name is taken (names compare
// without case, as on Windows). Undefined for a date or name that is no good, or when 99 are taken. The caller still claims the
// folder with a plain mkdir, so two jobs made at once never share one.
export function jobFolderName(existing: string[], date: string, slug: string): string | undefined {
  if (!isDate(date) || !SHORT_NAME.test(slug)) return undefined
  const used = new Set(existing.map(n => n.toLowerCase()))
  for (let n = 1; n <= MAX_SAME_DAY; n++) {
    const name = n === 1 ? `${date}-${slug}` : `${date}-${slug}-${n}`
    if (!used.has(name)) return name
  }
  return undefined
}

// The job folders among `names`, oldest first. A folder that is not named YYYY-MM-DD-short-name is not a job.
export const jobNames = (names: string[]): string[] => names.filter(n => JOB_DIR.test(n)).sort()

// A job by its folder name, or by its name after the date (fix-login, or fix-login-2 for the second of a day) when only one job has
// it. Two or more are refused and listed. A part of a name is never taken for it: a wrong word must not judge another job.
export function findJob(names: string[], id: string): { name?: string; problem?: string } {
  if (!/^[a-z0-9][a-z0-9-]{0,60}$/.test(id)) return { problem: `${clip(id, 40) || '(nothing)'} is not a job: give its folder name (2026-12-17-fix-login) or its name after the date (fix-login)` }
  const jobs = jobNames(names)
  const whole = jobs.find(n => n === id)
  if (whole !== undefined) return { name: whole }
  const hits = jobs.filter(n => n.slice(11) === id)
  const only = hits[0]
  if (hits.length === 1 && only !== undefined) return { name: only }
  return { problem: hits.length === 0 ? `no job ${id}` : `${id} is more than one job (${hits.join(', ')}): give the whole folder name` }
}

// Names compare without case, as on Windows.
function firstFree(taken: string[], name: (n: number) => string): string {
  const used = new Set(taken.map(t => t.toLowerCase()))
  for (let n = 1; ; n++) if (!used.has(name(n).toLowerCase())) return name(n)
}

// answer.md, then answer-2.md, answer-3.md: a redo writes a second output beside the first.
export const nextOutputName = (existing: string[]): string => firstFree(existing, n => (n === 1 ? 'answer.md' : `answer-${n}.md`))

// Where the check of an earlier run is kept when a new run starts: check-1.md, check-2.md.
export const archiveCheckName = (existing: string[]): string => firstFree(existing, n => `check-${n}.md`)

// ---- The contract

export type Contract = {
  brief: string
  project: string
  worker: string
  kind: Kind | undefined
  status: Status | undefined
  card: string
  why: string
}

const FENCE = /^\s*(```|~~~)/

// A line without its <!-- ... --> parts, and whether a comment is still open at its end. One pass, so a line of nothing but
// `<!--` costs no more than a short one.
function stripComments(line: string, inside: boolean): { text: string; inside: boolean } {
  let text = ''
  let at = 0
  let hidden = inside
  for (;;) {
    if (hidden) {
      const end = line.indexOf('-->', at)
      if (end < 0) return { text, inside: true }
      at = end + 3
      hidden = false
    } else {
      const open = line.indexOf('<!--', at)
      if (open < 0) return { text: text + line.slice(at), inside: false }
      text += line.slice(at, open)
      at = open + 4
      hidden = true
    }
  }
}

// The visible lines under each `## Heading` (lower-cased). A line in a code fence or an HTML comment is hidden, as in the preview,
// so a file listed there is never taken. A `###` heading stays inside its section; a `#` or `##` heading ends it.
function sectionsOf(text: string): { sections: Map<string, string[]>; repeated: string[] } {
  const sections = new Map<string, string[]>()
  const repeated: string[] = []
  let current: string[] | undefined
  let fence = ''
  let comment = false
  for (const raw of readFront(text).body.replace(/\r/g, '').split('\n')) {
    let line = raw
    if (fence !== '') {
      if (FENCE.exec(raw)?.[1] === fence) fence = ''
      continue
    }
    const shown = stripComments(line, comment)
    comment = shown.inside
    line = shown.text
    const f = FENCE.exec(line)
    if (f !== null) {
      fence = f[1] ?? ''
      continue
    }
    const h = /^(#{1,6})\s+(\S.*)$/.exec(line)
    const level = h?.[1]?.length ?? 9
    if (level <= 2) {
      current = undefined
      if (level === 2) {
        const name = (h?.[2] ?? '').trim().toLowerCase()
        if (sections.has(name)) repeated.push(name)
        current = sections.get(name) ?? []
        sections.set(name, current)
      }
      continue
    }
    current?.push(line)
  }
  return { sections, repeated }
}

// The frontmatter and the shape of a contract, with what is wrong with it in plain words. kind and status are undefined when the
// file names one that does not exist; a missing one takes its default (code, draft).
export function parseContract(text: string): { contract: Contract; problems: string[] } {
  const problems: string[] = []
  const { front } = readFront(text)
  if (Object.keys(front).length === 0) problems.push('CONTEXT.md has no frontmatter (the lines between two --- marks, with brief, project, kind and status)')
  const kindRaw = str(front.kind)
  const statusRaw = str(front.status)
  const card = str(front.card)
  const kind = kindRaw === '' ? 'code' : isKind(kindRaw) ? kindRaw : undefined
  const status = statusRaw === '' ? 'draft' : isStatus(statusRaw) ? statusRaw : undefined
  if (kind === undefined) problems.push(`kind is read, code or review, not "${clip(kindRaw, 30)}"`)
  if (status === undefined) problems.push(`status is ${STATUSES.join(', ')}, not "${clip(statusRaw, 30)}"`)
  // The card is passed to the board as a card id, so it is checked here.
  if (card !== '' && !/^D\d{1,6}$/.test(card)) problems.push(`card is a board card like D12, not "${clip(card, 30)}"`)
  const { sections, repeated } = sectionsOf(text)
  for (const name of SECTIONS) {
    const key = name.toLowerCase()
    if (!sections.has(key)) problems.push(`no "## ${name}" section`)
    else if (repeated.includes(key)) problems.push(`"## ${name}" appears more than once`)
  }
  // The sandbox copies every line that starts with @file, whatever section it is in: only the list may name a file.
  if (text.replace(/\r/g, '').split('\n').some(l => /^\s*@file/i.test(l))) problems.push('a line starts with @file: name a file under "## Inputs" instead')
  if (text.length > MAX_CONTRACT) problems.push(`CONTEXT.md is over ${MAX_CONTRACT} characters`)
  return { contract: { brief: str(front.brief), project: str(front.project), worker: str(front.worker), kind, status, card, why: str(front.why) }, problems }
}

// The list items under `## Inputs`, as written (trimmed).
export function inputItems(text: string): string[] {
  const lines = sectionsOf(text).sections.get('inputs') ?? []
  return lines.flatMap(line => /^\s*(?:[-*+]|\d{1,3}[.)])\s+(\S.*)$/.exec(line)?.[1]?.trim() ?? [])
}

// ---- Inputs: the desk (D9). Only what the list names reaches the helper.

const SECRET_NAME = [/^\.env(\..*)?$/i, /\.pem$/i, /\.key$/i, /^id_rsa/i, /^credentials/i]

// Why a project-relative path may not go to a helper, or undefined. Adds the sandbox's own deny list to the secret names.
export function pathRefusal(rel: string): string | undefined {
  const p = rel.replace(/\\/g, '/')
  if (p.includes(':')) return 'a colon is not allowed in a path'
  const segments = p.split('/')
  if (segments.includes('..')) return '".." is not allowed in a path'
  // Windows drops trailing dots and spaces from a name, so `.env.` is `.env`.
  if (segments.some(s => SECRET_NAME.some(re => re.test(s.replace(/[. ]+$/, ''))))) return 'a secret-looking file name'
  if (denied(p)) return 'a path the sandbox refuses'
  return undefined
}

// A path as written, made project-relative with forward slashes, or what is wrong with it. An absolute path must lie inside the
// project (drive-letter paths compare without case, as on Windows).
function inputPath(raw: string, project: string): { path?: string; problem?: string } {
  const p = raw.trim().replace(/\\/g, '/')
  if (/^<[^<>]*>$/.test(p)) return { problem: `${p} is still the template's placeholder: write the real path` }
  if (p === '' || p.length > MAX_PATH || [...p].some(c => c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127)) return { problem: `"${clip(p, 40)}" is not a usable path` }
  let rel = p
  if (/^[A-Za-z]:\//.test(p) || p.startsWith('/')) {
    const root = project.replace(/\\/g, '/').replace(/\/+$/, '')
    const inside = /^[A-Za-z]:/.test(p) ? p.toLowerCase().startsWith(`${root.toLowerCase()}/`) : p.startsWith(`${root}/`)
    if (!inside) return { problem: `${p} is outside the project` }
    rel = p.slice(root.length + 1)
  }
  if (rel.split('/').includes('..')) return { problem: `${p} has a ".." in it` }
  const clean = rel.split('/').filter(s => s !== '' && s !== '.').join('/')
  if (clean === '') return { problem: `${p} names no file` }
  const why = pathRefusal(clean)
  return why === undefined ? { path: clean } : { problem: `${clean} is refused: ${why}` }
}

// One backticked path per item, after an optional `Working ...:` or `Reference ...:` label. Anything else on the line is refused,
// so a prose item such as "do not read `x`" can never put x on the desk.
const ITEM = /^(?:(?:Working|Reference)\b[^`]*:\s*)?`([^`]+)`\s*$/

// The files a contract's Inputs list names (project-relative, no repeats) and what was refused, in plain words.
export function inputPaths(text: string, project: string): { paths: string[]; refused: string[] } {
  const paths: string[] = []
  const refused: string[] = []
  for (const item of inputItems(text)) {
    const m = ITEM.exec(item)
    if (m === null) {
      refused.push(`Inputs: "${clip(item, 50)}" is not one backticked path (write - \`docs/file.md\` or - Working: \`docs/file.md\`)`)
      continue
    }
    const got = inputPath(m[1] ?? '', project)
    if (got.path !== undefined) paths.push(got.path)
    else refused.push(`Inputs: ${got.problem ?? 'refused'}`)
  }
  const unique = [...new Set(paths)]
  if (unique.length > MAX_INPUTS) refused.push(`Inputs: ${unique.length} files; the most is ${MAX_INPUTS}`)
  return { paths: unique, refused }
}

// ---- Frontmatter, kept byte for byte

const KEY = /^[A-Za-z0-9_][A-Za-z0-9_.-]*$/

// One `key: value` line. A value that does not start with a letter or digit is always quoted, so Obsidian reads it as text.
function renderLine(key: string, value: string): string {
  if (!KEY.test(key)) throw new Error(`not a frontmatter key: ${key}`)
  if (value === '' || !/^[A-Za-z0-9]/.test(value)) return `${key}: ${JSON.stringify(value)}`
  return writeFront({ [key]: value }).split('\n')[1] ?? ''
}

// Sets frontmatter keys: an existing key changes where it stands (and loses its old block-list lines and repeats), a new one goes
// at the end of the block, a file with no frontmatter gets one. Every other byte stays: line endings, a BOM, the body.
export function setFrontmatter(text: string, updates: Record<string, string>): string {
  const bom = text.startsWith(BOM) ? BOM : ''
  const src = text.slice(bom.length)
  const entries = Object.entries(updates)
  const m = /^---(\r?\n)([\s\S]*?)(\r?\n---)(?=\r?\n|$)/.exec(src)
  if (m === null) return `${bom}---\n${entries.map(([k, v]) => renderLine(k, v)).join('\n')}\n---\n${src}`
  const nl = m[1] ?? '\n'
  const out: string[] = []
  const done = new Set<string>()
  let skip = false
  let skipItems = false
  for (const line of (m[2] ?? '').split('\n')) {
    const bare = line.replace(/\r$/, '')
    if (skip && (/^[ \t]+\S/.test(bare) || (skipItems && /^-\s+/.test(bare)))) continue
    skip = false
    const key = /^([A-Za-z0-9_][A-Za-z0-9_.-]*):(?:\s|$)/.exec(bare)?.[1]
    if (key !== undefined && Object.hasOwn(updates, key)) {
      skip = true
      skipItems = /^[^:]*:\s*$/.test(bare)
      if (!done.has(key)) {
        out.push(`${renderLine(key, new Map(entries).get(key) ?? '')}${line.endsWith('\r') ? '\r' : ''}`)
        done.add(key)
      }
      continue
    }
    out.push(line)
  }
  const added = entries.filter(([k]) => !done.has(k)).map(([k, v]) => `${nl}${renderLine(k, v)}`).join('')
  return `${bom}---${nl}${out.join('\n')}${added}${m[3] ?? ''}${src.slice(m[0].length)}`
}

// ---- A new job

// The template of `_templates/brief/CONTEXT.md`, used when the workspace has none. Its <NNN-short-name> is the template's own
// wording: the job's folder name goes in its place (see fillTemplate).
export const TEMPLATE = [
  '---',
  'brief: <NNN-short-name>',
  'project: <Project>',
  'worker: <tool and model, e.g. claude-code sonnet, opencode deepseek-v4-pro>',
  'status: draft',
  '---',
  '',
  '# <NNN-short-name>: <one job, one line>',
  '',
  '## Inputs',
  '- Working (this job): `<exact path>`',
  '- Reference (every job): `<exact path>`',
  '',
  'Do NOT load: anything not listed above.',
  '',
  '## Process',
  '1. If an input is missing or empty, stop and say which.',
  '2. <step>',
  '',
  '## Outputs',
  '- `<file>` in `output/`',
  '',
  '## Check',
  '<one check: a command, a person, or a small model>. It writes `check.md` beside `output/`, first line `pass` or `fail: <why>`. A fail stops the work.',
  '',
].join('\n')

// A template with this job's folder name, project and kind filled in, and its status set to draft. The name replaces the
// placeholder in either spelling (the old <NNN-short-name> or <YYYY-MM-DD-short-name>).
export function fillTemplate(template: string, f: { id: string; project: string; kind: Kind }): string {
  const named = template.replaceAll('<NNN-short-name>', f.id).replaceAll('<YYYY-MM-DD-short-name>', f.id)
  return setFrontmatter(named, { brief: f.id, project: f.project, kind: f.kind, status: 'draft' })
}

// ---- The check and the verdict

// check.md's first line: `pass`, `fail: <why>`, or none (no file, an empty first line, or anything else).
export function parseCheck(text: string | undefined): { result: 'pass' | 'fail' | 'none'; line: string } {
  const line = noBom(text ?? '').split(/\r?\n/)[0]?.trim() ?? ''
  if (/^pass$/i.test(line)) return { result: 'pass', line }
  if (/^fail(:.*)?$/i.test(line)) return { result: 'fail', line }
  return { result: 'none', line }
}

// The first line of a failed check: the problems (each once), one line, cut so check.md stays readable.
export const failLine = (problems: string[]): string => `fail: ${[...new Set(problems)].join('; ')}`.slice(0, MAX_FAIL)

// check.md after a verdict. A file whose first line is a result keeps it (and the rest); otherwise the first line is `pass`, or
// `fail: <why>` for a redone job, with what was there under it. The verdict goes on a last line: `verdict: <word> <date>[: why]`.
export function checkText(existing: string | undefined, verdict: Verdict, why: string, date: string): string {
  const note = oneLine(why)
  const old = noBom(existing ?? '')
  const first = verdict === 'redone' ? `fail: ${note === '' ? 'redone' : note}` : 'pass'
  const head = parseCheck(old).result === 'none' ? [first, old.trim()].filter(s => s !== '').join('\n') : old.replace(/\s+$/, '')
  return `${head}\nverdict: ${verdict} ${date}${note === '' ? '' : `: ${note}`}\n`
}

// What `lean-gate job set` may write: only these keys, each with a checked value.
export function settingProblem(key: string, value: string): string | undefined {
  if (key === 'status') return isStatus(value) ? undefined : `status is ${STATUSES.join(', ')}`
  if (key === 'card') return value === '' || /^D\d{1,6}$/.test(value) ? undefined : 'card is a board card like D12, or empty'
  if (key === 'why') return undefined
  return `${clip(key, 20)} cannot be set here (status, card or why)`
}
