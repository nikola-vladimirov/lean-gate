// 4.0 P7 (3.1 D14 to D16): keeping the WordPress standards current. The suite is the guide, the references under it and the checks.
// One small file in the plugin records the day the suite was last brought up to date and the tool versions read then. This file
// says how old that is (Health and the session-start nudge ask it) and what the update brief says. Pure: standards-cli.mjs reads
// the files and the folder, so the tests need no disk. scripts/session-start.sh counts the same days in the shell, so a nudge
// costs no process while the suite is fresh: change STALE_DAYS there too.

// Over this many days old is stale: 30 is fresh, 31 is not.
export const STALE_DAYS = 30
// Inside the plugin, and inside a lean-gate checkout, which is where an update changes it.
export const RECORD = 'skills/lean-gate/reference/wp-standards.json'
export const MAX_RECORD = 20_000
export const JOB_NAME = 'wp-standards'
export const WORKER = 'the lead session, by hand (not for lean-gate job run)'

// D15: the tools whose release notes are one of the sources. The record keeps the version read at the last update.
export const TOOLS = [
  { id: 'wpcs', label: 'WPCS', releases: 'https://github.com/WordPress/WordPress-Coding-Standards/releases' },
  { id: 'plugin-check', label: 'Plugin Check', releases: 'https://github.com/WordPress/plugin-check/releases' },
  { id: 'phpstan-wordpress', label: 'phpstan-wordpress', releases: 'https://github.com/szepeviktor/phpstan-wordpress/releases' },
] as const

// ---- How old

const DAY_MS = 86_400_000

// The calendar day number of a YYYY-MM-DD date, or undefined when it is no real date (2026-02-30, 2026-13-01, a wrong shape).
export function dayNumber(date: string): number | undefined {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date)
  if (m === null) return undefined
  const t = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
  return new Date(t).toISOString().slice(0, 10) === date ? t / DAY_MS : undefined
}

// Days from `updated` to `today` (both YYYY-MM-DD, calendar days, so no time zone or daylight saving moves it).
export function ageDays(updated: string, today: string): number | undefined {
  const a = dayNumber(updated)
  const b = dayNumber(today)
  return a === undefined || b === undefined ? undefined : b - a
}

export type ToolVersion = { id: string; label: string; version: string | undefined }
export type Standing =
  | { state: 'missing' }
  | { state: 'unreadable'; why: string }
  | { state: 'fresh' | 'stale'; updated: string; age: number; tools: ToolVersion[] }

const VERSION = /^[0-9A-Za-z][0-9A-Za-z.+_-]{0,39}$/
// A version the record holds, or undefined: null and "not recorded yet" are the same, and a value that is no plain version is not shown.
const versionIn = (tools: unknown, id: string): string | undefined => {
  if (typeof tools !== 'object' || tools === null || Array.isArray(tools)) return undefined
  const v = Object.entries(tools).find(([k]) => k === id)?.[1]
  return typeof v === 'string' && VERSION.test(v) ? v : undefined
}

// What the record says, as of `today`. `text` is the file's text, or undefined when there is no file. A date that is no real
// date, or is more than a day ahead (a time zone is one day at most), makes the record unreadable, never fresh.
export function standing(text: string | undefined, today: string): Standing {
  if (text === undefined) return { state: 'missing' }
  let v: unknown
  try {
    v = JSON.parse(text.charCodeAt(0) === 0xfeff ? text.slice(1) : text)
  } catch {
    return { state: 'unreadable', why: 'it is not JSON' }
  }
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return { state: 'unreadable', why: 'it is not a JSON object' }
  const { updated, tools } = v as { updated?: unknown; tools?: unknown }
  if (typeof updated !== 'string') return { state: 'unreadable', why: 'it has no "updated" date (YYYY-MM-DD)' }
  const age = ageDays(updated, today)
  if (age === undefined) return { state: 'unreadable', why: `${JSON.stringify(updated.slice(0, 20))} is not a date like 2026-11-11` }
  if (age < -1) return { state: 'unreadable', why: `its date ${updated} is in the future` }
  return { state: age > STALE_DAYS ? 'stale' : 'fresh', updated, age, tools: TOOLS.map(t => ({ id: t.id, label: t.label, version: versionIn(tools, t.id) })) }
}

// ---- What lean-gate says

export const ageWords = (age: number): string => (age <= 0 ? 'today' : age === 1 ? '1 day ago' : `${age} days ago`)

// The one line session start prints in a WordPress folder.
export const nudgeLine = (age: number): string => `lean-gate: WordPress standards last updated ${age} days ago: run lean-gate standards update`

// Why a record cannot be used, in a sentence.
export const problemText = (s: Standing, file: string): string => (s.state === 'unreadable' ? `${file} cannot be used: ${s.why}` : `${file} is missing`)

export function statusLines(s: Standing, file: string): string[] {
  if (s.state === 'missing' || s.state === 'unreadable') return [`WordPress standards: no record of the last update. ${problemText(s, file)}.`, 'lean-gate health says what to do.']
  return [
    `WordPress standards: last updated ${s.updated}, ${ageWords(s.age)}.`,
    s.state === 'stale' ? `That is over ${STALE_DAYS} days: run lean-gate standards update.` : `Up to date: lean-gate asks for an update after ${STALE_DAYS} days.`,
    'Tool versions read at that update:',
    ...s.tools.map(t => `  ${t.label}: ${t.version ?? 'no version recorded yet'}`),
    `Record: ${file}`,
  ]
}

// ---- The update brief (D15, D16)

// The four groups of sources the owner chose (D15), every one read at every update.
export const SOURCES: { group: string; links: { name: string; url: string }[] }[] = [
  {
    group: 'Handbooks and guidelines',
    links: [
      { name: 'Plugin Developer Handbook', url: 'https://developer.wordpress.org/plugins/' },
      { name: 'Plugin Directory detailed guidelines', url: 'https://developer.wordpress.org/plugins/wordpress-org/detailed-plugin-guidelines/' },
      { name: 'Common APIs Handbook, security pages', url: 'https://developer.wordpress.org/apis/security/' },
    ],
  },
  { group: 'Tool release notes', links: TOOLS.map(t => ({ name: `${t.label} releases`, url: t.releases })) },
  {
    group: 'Platform news',
    links: [
      { name: 'make.wordpress.org/core dev notes', url: 'https://make.wordpress.org/core/tag/dev-notes/' },
      { name: 'WooCommerce developer blog', url: 'https://developer.woocommerce.com/blog/' },
    ],
  },
  {
    group: 'Security write-ups',
    links: [
      { name: 'Patchstack', url: 'https://patchstack.com/articles/' },
      { name: 'Wordfence', url: 'https://www.wordfence.com/blog/' },
      { name: 'WPScan', url: 'https://wpscan.com/blog/' },
    ],
  },
]

// The files an update may change. All of them are Working inputs of the job; the label says what each holds.
export const FILES: { label: string; path: string }[] = [
  { label: 'the record of the last update', path: RECORD },
  { label: 'the guide', path: 'skills/lean-gate/WORDPRESS.md' },
  { label: 'the handbook rules', path: 'skills/lean-gate/reference/wp-plugin-handbook.md' },
  { label: 'the directory guidelines, copied from another repo', path: 'skills/lean-gate/reference/wordpress-agent-skills/wp-plugin-directory-guidelines.md' },
  { label: 'the PHPStan guide, copied from another repo', path: 'skills/lean-gate/reference/wordpress-agent-skills/wp-phpstan.md' },
  { label: 'the WooCommerce guard, copied from another repo', path: 'skills/lean-gate/reference/guard-skills/woo-guard.md' },
  { label: 'the list of reference files and their source dates', path: 'skills/lean-gate/reference/README.md' },
  { label: 'the security and performance checks', path: 'core/audit-cli.mjs' },
  { label: 'the WordPress.org review checks', path: 'core/wporg-cli.mjs' },
  { label: 'the PHPCS standard and its install line', path: 'core/phpcs-cli.mjs' },
]

// Whether a folder name under docs/jobs is a job this command made: the day, `wp-standards`, and -2 to -99 when the name was taken.
export function isStandardsJob(name: string): boolean {
  const tail = /^\d{4}-\d{2}-\d{2}-([a-z0-9-]+)$/.exec(name)?.[1]
  return tail === JOB_NAME || (tail !== undefined && tail.startsWith(`${JOB_NAME}-`) && /^[2-9]$|^[1-9]\d$/.test(tail.slice(JOB_NAME.length + 1)))
}

// The contract of the update job: the frontmatter `lean-gate job new` made, with the worker line set (`setFront` is jobs.ts's
// setFrontmatter), and the brief under it, in the file's own line ends. undefined when the file has no frontmatter.
export function contractText(created: string, body: string, setFront: (text: string, updates: Record<string, string>) => string): string | undefined {
  const raw = setFront(created, { worker: WORKER })
  const front = /^---\r?\n[\s\S]*?\r?\n---\r?\n/.exec(raw.charCodeAt(0) === 0xfeff ? raw.slice(1) : raw)?.[0]
  if (front === undefined) return undefined
  const eol = front.includes('\r\n') ? '\r\n' : '\n'
  return `${front}${eol}${body.replace(/\n/g, eol)}`
}

export type Brief = { title: string; updated: string; age: number; today: string; tools: ToolVersion[] }

// The brief as a job contract: a title, the four sections a contract has, and nothing the sandbox would read as a file line. The
// same text is printed when the command runs outside the lean-gate repo.
export function briefBody(f: Brief): string {
  const read = f.tools.filter(t => t.version !== undefined)
  return [
    `# ${f.title}`,
    '',
    `Last update: ${f.updated} (${ageWords(f.age)}). Read what the sources below changed since then, and bring the guide and the checks up to date.`,
    '',
    'This is work for the lead session: it reads web pages and edits files. `lean-gate standards update` only made this brief: it fetched nothing, edited no guide and made no commit. Do not hand the work to a helper.',
    '',
    '## Inputs',
    ...FILES.map(x => `- Working (${x.label}): \`${x.path}\``),
    '',
    '## Process',
    `1. Make a branch in the lean-gate repo, for example \`wp-standards-${f.today}\`, and work only there. Never on \`main\`.`,
    `2. Read all four groups of sources for what changed since ${f.updated}. Note each page's date and address as you go.`,
    ...SOURCES.map(g => `   - ${g.group}: ${g.links.map(l => `${l.name} (${l.url})`).join('; ')}`),
    '3. Change only the files under Inputs. Write each rule in our own words with its source address, as the handbook file already does; do not paste long passages. A file marked "copied from another repo" is updated by copying the newer file from that repo (`skills/lean-gate/reference/README.md` names it), not by hand edits. A file named here that has moved: say so in the what-changed list instead of guessing. Run `lean-gate toc <file>` on each changed Markdown file that has a contents table.',
    '4. Write the what-changed list in `output/what-changed.md` of this job, or in your reply when there is no job. For each change: the file, what was added, changed or removed, the source (address and the date of the page) and why it matters. Then one line for each source that was read and needed no change, so the owner sees what was covered.',
    '5. Run the selftest: `bash bin/lean-gate selftest`. Fix what it finds, and say what is not yours.',
    '6. Ask the owner before merging, and again before releasing. Do not merge, push, tag or release without a clear yes to each.',
    `7. After the yes to the merge: in \`${RECORD}\`, set \`updated\` to that day's date and each tool's version to the release whose notes you read${read.length === 0 ? ' (none is recorded yet)' : ` (recorded now: ${read.map(t => `${t.label} ${t.version}`).join(', ')})`}, and commit that on the branch.`,
    '',
    '## Outputs',
    '- `what-changed.md` in `output/`',
    '- The changes on the branch, and the new `updated` date and tool versions in the record.',
    '',
    '## Check',
    'The owner reads `what-changed.md` and the diff, sees the selftest result, and says yes or no to the merge.',
    '',
  ].join('\n')
}
