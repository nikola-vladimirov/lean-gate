// Releases (D19 to D23, D41 to D48): recipes of library steps per target, approvals, staging, versions, findings files,
// dependency audits, checks per pack and the hard security lines. Pure: the CLI and the git hooks pass text in.

// ---- The step library (D19). A repo names steps from it only (D20); a step with no built-in command takes one from the
// global file (`release_commands.<step>`), so a cloned repo never makes lean-gate run its own commands.

export type StepDef = { label: string; outward: boolean; builtin: boolean; check: string; optional?: boolean }
export const STEPS: Record<string, StepDef> = {
  bump: { label: 'version bump', outward: false, builtin: true, check: 'every version file names the release version' },
  changelog: { label: 'changelog', outward: false, builtin: true, check: 'the changelog has a section for the release version' },
  checks: { label: 'deep checks', outward: false, builtin: true, check: 'static analysis and lint pass on the code changed since the last tag' },
  review: { label: 'scoped review', outward: false, builtin: true, check: 'the changed code is reviewed and the findings file has no open important finding' },
  'audit-security': { label: 'security audit', outward: false, builtin: true, check: 'the security scan of the changed files is clean or each finding is in the findings file' },
  'audit-perf': { label: 'performance audit', outward: false, builtin: true, check: 'the performance scan of the changed files is clean or each finding is in the findings file' },
  'audit-deps': { label: 'dependency audit', outward: false, builtin: true, check: 'no known high or critical vulnerability in the dependencies' },
  'audit-wporg': { label: 'WordPress.org compliance audit', outward: false, builtin: true, check: 'the plugin passes the WordPress.org checks', optional: true },
  'audit-a11y': { label: 'accessibility audit', outward: false, builtin: false, check: 'the accessibility checks pass', optional: true },
  'build-zip': { label: 'build the zip', outward: false, builtin: false, check: 'the zip is built and holds no dev files' },
  'playground-test': { label: 'test on a playground', outward: false, builtin: false, check: 'the build installs and runs on a test site' },
  tag: { label: 'tag', outward: false, builtin: true, check: 'the tag v<version> points at HEAD' },
  push: { label: 'push the branch and tag', outward: true, builtin: true, check: 'the remote has the branch and the tag' },
  'github-release': { label: 'GitHub release', outward: true, builtin: true, check: 'a GitHub release for the tag carries the changelog section' },
  'svn-deploy': { label: 'WordPress.org SVN deploy', outward: true, builtin: false, check: 'the SVN trunk and tag hold the release' },
  deploy: { label: 'deploy (SSH or rsync)', outward: true, builtin: false, check: 'the server runs the release' },
  'npm-publish': { label: 'npm publish', outward: true, builtin: false, check: 'npm has the version' },
  'plugin-update': { label: 'plugin update', outward: true, builtin: false, check: 'the update channel offers the version' },
  'tracker-move': { label: 'move the tracker cards', outward: true, builtin: false, check: 'the release cards are moved to done' },
}

// `audit security`, `Audit-Security` and `audit_security` all name `audit-security`.
export const stepName = (s: string) => s.trim().toLowerCase().replace(/[\s_]+/g, '-')

// ---- Recipes in AGENTS.md (D19, D21): a `## Release` section with `target <name>: <steps> (staging: <steps>)` lines and
// `requires: <project> <op> <version>` lines (before any target: every target; after one: that target).

export type Require = { project: string; op: string; version: string }
export type Target = { name: string; steps: string[]; staging: string[]; requires: Require[] }
export type Recipes = { targets: Target[]; errors: string[] }

const REQ = /^requires:\s*([A-Za-z0-9._-]+)\s*(>=|<=|>|<|=)\s*v?(\d+(?:\.\d+)*(?:-[0-9A-Za-z.-]+)?)\s*$/i
const TARGET = /^target\s+([A-Za-z0-9._-]+)\s*:\s*(.*)$/i

export function parseRecipes(text: string, custom: string[] = []): Recipes {
  const lines = text.replace(/\r/g, '').split('\n')
  const start = lines.findIndex(l => /^##\s+Release\s*$/i.test(l.trim()))
  const out: Recipes = { targets: [], errors: [] }
  if (start < 0) return out
  const known = (s: string) => s in STEPS || custom.includes(s)
  const global: Require[] = []
  for (const raw of lines.slice(start + 1)) {
    if (/^#{1,2}\s/.test(raw)) break
    const l = raw.trim().replace(/^[-*]\s+/, '')
    if (l === '' || /^(```|~~~)/.test(l)) continue
    const r = REQ.exec(l)
    if (r) {
      const req = { project: (r[1] ?? '').toLowerCase(), op: r[2] ?? '>=', version: r[3] ?? '' }
      const last = out.targets.at(-1)
      ;(last === undefined ? global : last.requires).push(req)
      continue
    }
    const t = TARGET.exec(l)
    if (!t) continue
    const name = (t[1] ?? '').toLowerCase()
    const m = /^(.*?)\s*(?:\(\s*staging\s*:\s*([^)]*)\))?\s*$/i.exec(t[2] ?? '')
    const list = (s: string | undefined) => (s ?? '').split(',').map(stepName).filter(Boolean)
    const steps = list(m?.[1])
    const staging = list(m?.[2])
    for (const s of [...steps, ...staging]) if (!known(s)) out.errors.push(`target ${name}: unknown step ${s} (D20: steps come from the library, custom commands from release_commands in the global file)`)
    if (out.targets.some(x => x.name === name)) out.errors.push(`target ${name} is named twice`)
    out.targets.push({ name, steps, staging, requires: [] })
  }
  for (const t of out.targets) t.requires = [...global, ...t.requires]
  return out
}

// D22: a target whose name says staging, test, dev, preview, qa or sandbox is not production: its steps never ask.
export const isStagingTarget = (name: string) => /(^|[-_.])(staging|stage|test|dev|preview|qa|sandbox)([-_.]|$)/i.test(name)

const REAL_REMOTE = new Set(['push', 'github-release'])

export type PlanRow = { step: string; label: string; outward: boolean; asks: boolean; staging: boolean; command: 'builtin' | 'global' | 'missing'; optional: boolean }

// The walk order: the recipe's steps, with the staging steps right before the first production outward step (a test on
// staging before anything is published). Optional audits (D48) run only when asked for with `with`.
export function planRows(t: Target, custom: string[] = [], withOptional: string[] = []): PlanRow[] {
  const staging = isStagingTarget(t.name)
  const order = [...t.steps]
  const firstOut = order.findIndex(s => STEPS[s]?.outward ?? false)
  order.splice(firstOut < 0 ? order.length : firstOut, 0, ...t.staging.filter(s => !order.includes(s)))
  const rows: PlanRow[] = []
  for (const s of order) {
    const def = STEPS[s]
    const optional = def?.optional === true
    if (optional && !withOptional.includes(s) && !withOptional.includes(s.replace(/^audit-/, ''))) continue
    const onStaging = staging || t.staging.includes(s)
    const outward = def?.outward ?? true
    rows.push({
      step: s,
      label: def?.label ?? s,
      outward,
      // The built-in push and GitHub release always reach the real remote, whatever the target is called, so they always ask.
      asks: outward && (!onStaging || REAL_REMOTE.has(s)),
      staging: onStaging,
      command: custom.includes(s) ? 'global' : def?.builtin === true ? 'builtin' : 'missing',
      optional,
    })
  }
  return rows
}

// The optional audits a recipe holds (D48): the owner is asked about them before the audits start.
export const optionalSteps = (t: Target) => [...t.steps, ...t.staging].filter(s => STEPS[s]?.optional === true)

// ---- Versions (D21, the bump step)

// Semver order: numbers part by part, a pre-release before its release, pre-release parts numerically when both are numbers.
export function compareVersions(a: string, b: string): number {
  const [ma = '', pa] = a.replace(/^v/i, '').split('-', 2)
  const [mb = '', pb] = b.replace(/^v/i, '').split('-', 2)
  const na = ma.split('.').map(Number)
  const nb = mb.split('.').map(Number)
  for (let i = 0; i < Math.max(na.length, nb.length); i++) {
    const d = (na[i] ?? 0) - (nb[i] ?? 0)
    if (d !== 0) return Math.sign(d)
  }
  if (pa === undefined || pb === undefined) return pa === pb ? 0 : pa === undefined ? 1 : -1
  const xa = pa.split('.')
  const xb = pb.split('.')
  for (let i = 0; i < Math.max(xa.length, xb.length); i++) {
    const p = xa[i]
    const q = xb[i]
    if (p === undefined || q === undefined) return p === undefined ? -1 : 1
    const d = /^\d+$/.test(p) && /^\d+$/.test(q) ? Number(p) - Number(q) : p.localeCompare(q)
    if (d !== 0) return Math.sign(d)
  }
  return 0
}

export function satisfies(have: string, r: Require): boolean {
  const c = compareVersions(have, r.version)
  return r.op === '>=' ? c >= 0 : r.op === '>' ? c > 0 : r.op === '<=' ? c <= 0 : r.op === '<' ? c < 0 : c === 0
}

export type VersionFile = { file: string; version: string }

// The version each known file names: plugin.json, package.json and composer.json `version`, a PHP plugin header or
// style.css `Version:`, and readme.txt `Stable tag:`. Files that name none are left out.
export function versionsIn(files: { file: string; text: string }[]): VersionFile[] {
  const out: VersionFile[] = []
  for (const { file, text } of files) {
    const name = file.split('/').pop() ?? file
    let v: string | undefined
    if (/\.json$/i.test(name)) {
      try {
        const j = JSON.parse(text) as { version?: unknown }
        if (typeof j.version === 'string') v = j.version
      } catch {
        v = undefined
      }
    } else if (/^readme\.txt$/i.test(name)) v = /^\s*Stable tag:\s*(\S+)/im.exec(text)?.[1]
    else if (/\.(php|css)$/i.test(name)) v = /^[\s*#@/]*Version:\s*(\S+)/im.exec(text.slice(0, 8192))?.[1]
    if (v !== undefined && v !== '') out.push({ file, version: v.replace(/^v/i, '') })
  }
  return out
}

// The bump step: every version file must name `want`; returns the ones that do not.
export const bumpMismatches = (found: VersionFile[], want: string) => found.filter(f => compareVersions(f.version, want) !== 0)

// ---- The changelog: a heading that names the version (`## 1.2.3`, `## [1.2.3] - date`, or readme.txt `= 1.2.3 =`).

const verRe = (v: string) => new RegExp(`(^|[^0-9A-Za-z.-])v?${v.replace(/^v/i, '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^0-9A-Za-z.-]|$)`)
export function changelogSection(text: string, version: string): string | undefined {
  const lines = text.replace(/\r/g, '').split('\n')
  const re = verRe(version)
  const head = (l: string) => /^#{1,3}\s/.test(l) || /^=+\s.*\s=+\s*$/.test(l)
  const start = lines.findIndex(l => head(l) && re.test(l))
  if (start < 0) return undefined
  const level = /^(#+)/.exec(lines[start] ?? '')?.[1]?.length
  let end = lines.length
  for (let i = start + 1; i < lines.length; i++) {
    const l = lines[i] ?? ''
    const h = /^(#+)\s/.exec(l)
    if ((h && level !== undefined && (h[1] ?? '').length <= level) || (level === undefined && /^=+\s.*\s=+\s*$/.test(l))) {
      end = i
      break
    }
  }
  return lines.slice(start + 1, end).join('\n').trim()
}

// ---- Findings (D46, D47): one markdown table per release. A private repo keeps it in docs/reviews/<version>.md; a public
// repo keeps it in the plugin data folder (D61), never in the repo.

export type Finding = { severity: string; where: string; test: string; status: string; note: string }
export const FINDINGS_HEADER = '| severity | file:line | test | status | note |'

export function findingsPath(isPublic: boolean, repoRoot: string, dataDir: string, project: string, version: string): string {
  const v = version.replace(/^v/i, '')
  return isPublic ? `${dataDir}/reviews/${project}/${v}.md` : `${repoRoot}/docs/reviews/${v}.md`
}

export const findingsTemplate = (project: string, version: string) =>
  [`# Review findings: ${project} ${version.replace(/^v/i, '')}`, '', 'Severity: critical, important or minor. Status: open, fixed or skipped. A fixed finding names the test that failed before the fix (D47), or a note starting "untestable:"; a skipped one needs a reason in the note.', '', FINDINGS_HEADER, '| --- | --- | --- | --- | --- |', ''].join('\n')

export function parseFindings(text: string): Finding[] {
  const out: Finding[] = []
  for (const line of text.replace(/\r/g, '').split('\n')) {
    if (!/^\s*\|/.test(line) || /^\s*\|\s*-/.test(line)) continue
    const cells = line.trim().replace(/^\||\|$/g, '').split('|').map(c => c.trim())
    if (cells[0]?.toLowerCase() === 'severity') continue
    const [severity = '', where = '', test = '', status = '', note = ''] = cells
    out.push({ severity: severity.toLowerCase(), where, test, status: status.toLowerCase(), note })
  }
  return out
}

// What stops the release: an open critical or important finding, a skip with no reason, a fix with no failing test and no
// "untestable:" reason, or a row with an unknown severity or status.
export function findingProblems(rows: Finding[]): string[] {
  const out: string[] = []
  for (const r of rows) {
    const at = r.where === '' ? '(no file:line)' : r.where
    if (!['critical', 'important', 'minor'].includes(r.severity)) out.push(`${at}: severity is critical, important or minor, not "${r.severity}"`)
    else if (!['open', 'fixed', 'skipped'].includes(r.status)) out.push(`${at}: status is open, fixed or skipped, not "${r.status}"`)
    else if (r.status === 'open' && r.severity !== 'minor') out.push(`${at}: open ${r.severity} finding`)
    else if (r.status === 'skipped' && r.note === '') out.push(`${at}: skipped with no reason`)
    else if (r.status === 'fixed' && r.test === '' && !/^untestable:\s*\S/i.test(r.note)) out.push(`${at}: fixed with no failing test named (D47) and no "untestable:" reason`)
  }
  return out
}

// ---- Dependency audits (D44)

export type Vulns = { critical: number; high: number; other: number }

// `npm audit --json`: metadata.vulnerabilities counts (npm 7 and later), else the advisories (npm 6).
export function npmAuditCounts(json: string): Vulns | undefined {
  try {
    const j = JSON.parse(json) as { metadata?: { vulnerabilities?: Record<string, number> }; advisories?: Record<string, { severity?: string }> }
    const v = j.metadata?.vulnerabilities
    if (v !== undefined) return { critical: v.critical ?? 0, high: v.high ?? 0, other: (v.moderate ?? 0) + (v.low ?? 0) + (v.info ?? 0) }
    // An answer with neither is npm saying why it did not audit (no lockfile, no network), never a clean audit.
    if (j.advisories === undefined) return undefined
    const out = { critical: 0, high: 0, other: 0 }
    for (const a of Object.values(j.advisories)) {
      if (a.severity === 'critical') out.critical++
      else if (a.severity === 'high') out.high++
      else out.other++
    }
    return out
  } catch {
    return undefined
  }
}

// `composer audit --format=json`: advisories per package, each with a severity (missing counts as high: unknown is not safe).
export function composerAuditCounts(json: string): Vulns | undefined {
  try {
    const j = JSON.parse(json) as { advisories?: Record<string, { severity?: string | null }[]> | unknown[] }
    const out = { critical: 0, high: 0, other: 0 }
    if (j.advisories === undefined) return undefined
    const lists = Array.isArray(j.advisories) ? [] : Object.values(j.advisories)
    for (const list of lists) {
      for (const a of list) {
        const s = (a.severity ?? '').toLowerCase()
        if (s === 'critical') out.critical++
        else if (s === 'high' || s === '') out.high++
        else out.other++
      }
    }
    return out
  } catch {
    return undefined
  }
}

// The two audits as arguments. The repo may be a clone: Composer loads its plugins and runs its scripts unless told not to, and both are
// global options, so they come before the command name.
export const NPM_AUDIT = ['audit', '--json']
export const COMPOSER_AUDIT = ['--no-plugins', '--no-scripts', 'audit', '--format=json', '--locked']

export type Launch = { command: string; args: string[]; verbatim: boolean }

// How to start a program found as a full path. On Windows a .cmd or .bat cannot start without cmd.exe, and cmd.exe /s strips one outer pair
// of quotes, so the whole line is quoted once more and passed verbatim (node would escape the quotes, and cmd could not find the tool). A
// quote inside a value is dropped, so a value cannot close the quoting. cmd.exe comes from ComSpec as a full path: a bare name is looked for
// in the current folder first.
export function launch(found: string, args: string[], win: boolean, comspec: string | undefined): Launch {
  if (!win || !/\.(cmd|bat)$/i.test(found)) return { command: found, args, verbatim: false }
  const quote = (value: string): string => `"${value.replace(/"/g, '')}"`
  return { command: comspec || 'cmd.exe', args: ['/d', '/s', '/c', `"${[found, ...args].map(quote).join(' ')}"`], verbatim: true }
}

const LOCKS: Record<string, string[]> = {
  'package.json': ['package-lock.json', 'pnpm-lock.yaml', 'yarn.lock', 'bun.lockb', 'bun.lock'],
  'composer.json': ['composer.lock'],
}

// D44 at commit: a staged manifest whose folder has a lockfile in the repo, with no lockfile staged next to it.
export function manifestsWithoutLock(staged: string[], exists: (path: string) => boolean): string[] {
  const out: string[] = []
  for (const p of staged) {
    const parts = p.replace(/\\/g, '/').split('/')
    const name = parts.pop() ?? ''
    const locks = LOCKS[name]
    if (locks === undefined) continue
    const dir = parts.length > 0 ? `${parts.join('/')}/` : ''
    const present = locks.filter(l => exists(`${dir}${l}`))
    if (present.length > 0 && !present.some(l => staged.includes(`${dir}${l}`))) out.push(p)
  }
  return out
}

// ---- Checks per pack (D41, D42): fast ones on the edited files before done, deep ones at release on the review list.

export type CheckDef = { tool: string; depth: 'fast' | 'deep'; files: RegExp; pack?: string; run: string[]; each?: boolean }
export const CHECKS: CheckDef[] = [
  { tool: 'php', depth: 'fast', files: /\.php$/i, run: ['php', '-l'], each: true },
  { tool: 'phpcs', depth: 'fast', files: /\.php$/i, pack: 'wordpress', run: ['phpcs', '-q', '--report=summary'] },
  { tool: 'pint', depth: 'fast', files: /\.php$/i, pack: 'laravel', run: ['pint', '--test'] },
  { tool: 'eslint', depth: 'fast', files: /\.(m?js|cjs|jsx|tsx?)$/i, run: ['eslint'] },
  { tool: 'bash', depth: 'fast', files: /\.(sh|bash)$/i, run: ['bash', '-n'], each: true },
  { tool: 'shellcheck', depth: 'fast', files: /\.(sh|bash)$/i, run: ['shellcheck', '-S', 'error'] },
  { tool: 'phpstan', depth: 'deep', files: /\.php$/i, pack: 'wordpress', run: ['phpstan', 'analyse', '--no-progress'] },
  { tool: 'phpstan', depth: 'deep', files: /\.php$/i, pack: 'laravel', run: ['phpstan', 'analyse', '--no-progress'] },
  { tool: 'tsc', depth: 'deep', files: /\.tsx?$/i, run: ['tsc', '--noEmit'] },
]

export type CheckRun = { tool: string; argv: string[][] }

// The commands for these files: deep includes the fast checks. A pack check runs only when the project lists that pack;
// one tool appears once (its argv lists cover the matching files).
export function checksFor(files: string[], depth: 'fast' | 'deep', packs: string[]): CheckRun[] {
  const out: CheckRun[] = []
  for (const c of CHECKS) {
    if (depth === 'fast' && c.depth === 'deep') continue
    if (c.pack !== undefined && !packs.includes(c.pack)) continue
    if (out.some(o => o.tool === c.tool)) continue
    const hit = files.filter(f => c.files.test(f))
    if (hit.length === 0) continue
    // tsc checks the project, not single files: its settings live in tsconfig.json.
    const argv = c.tool === 'tsc' ? [c.run] : c.each === true ? hit.map(f => [...c.run, f]) : [[...c.run, ...hit]]
    out.push({ tool: c.tool, argv })
  }
  return out
}

// ---- Hard security lines (D43): request input reaching eval, a shell, SQL or the page. Checked on the added lines of a
// commit; a pack sets the level (wordpress: block).

const INPUT = /\$_(GET|POST|REQUEST|COOKIE|SERVER|FILES)\b/
export function insecureLine(text: string, file: string): string | undefined {
  if (!/\.(php|phtml|inc)$/i.test(file)) {
    if (/\.(m?js|cjs|jsx|tsx?)$/i.test(file) && /\beval\s*\(\s*(req|request)\.(query|body|params)/.test(text)) return 'eval on request input'
    return undefined
  }
  if (!INPUT.test(text)) return undefined
  if (/\b(eval|assert|create_function)\s*\(/.test(text)) return 'eval on request input'
  if (/\b(shell_exec|exec|system|passthru|popen|proc_open)\s*\(/.test(text) || /`[^`]*\$_/.test(text)) return 'a shell command on request input'
  if (/\$wpdb\s*->\s*(query|get_results|get_row|get_var|get_col)\s*\(/.test(text) && !/->prepare\s*\(/.test(text)) return 'SQL with request input and no prepare'
  if (/\b(mysqli_query|mysql_query)\s*\(|->query\s*\(/.test(text) && !/prepare/.test(text)) return 'SQL with request input and no prepare'
  // Bounded: an unbounded [^;]* is quadratic on a long line with many echo words and no semicolon.
  if (/\b(echo|print)\b[^;]{0,400}\$_(GET|POST|REQUEST|COOKIE)\b/.test(text) && !/\b(esc_[a-z_]+|htmlspecialchars|htmlentities|intval|absint|wp_kses[a-z_]*|sanitize_[a-z_]+)\s*\(/.test(text)) return 'request input echoed unescaped'
  return undefined
}

// ---- Review mode (D45): who reviews. The second model comes from the approved list.

export const REVIEW_MODES = ['main+second', 'main', 'outside-first', 'two-outside'] as const
export type ReviewMode = (typeof REVIEW_MODES)[number]
export const isReviewMode = (v: unknown): v is ReviewMode => typeof v === 'string' && (REVIEW_MODES as readonly string[]).includes(v)

// Files a second model reviews in main+second mode: auth, payments, input handling, SQL, uploads, crypto, permissions.
export const isSecuritySensitive = (file: string) => /(auth|login|password|token|secret|crypt|payment|checkout|order|upload|sql|query|ajax|rest|api|nonce|permission|capabilit|admin|session|cookie|webhook)/i.test(file)

export function reviewPlan(mode: ReviewMode, files: string[], outside: string[]): string[] {
  const sensitive = files.filter(isSecuritySensitive)
  const second = outside[0]
  const other = outside[1]
  if (mode === 'main') return [`the main model reviews all ${files.length} changed file(s)`]
  if (mode === 'outside-first') return [`${second ?? 'an approved outside model (none approved: the main model alone)'} reviews all ${files.length} file(s) first`, 'the main model verifies each finding before it goes in the findings file']
  if (mode === 'two-outside') return [`${second ?? 'no approved outside model'} and ${other ?? 'no second approved model'} each review all ${files.length} file(s)`, 'the main model verifies each finding before it goes in the findings file']
  if (sensitive.length === 0) return [`the main model reviews all ${files.length} changed file(s)`, 'no security-sensitive files, so no second review']
  return [
    `the main model reviews all ${files.length} changed file(s)`,
    `${second ?? 'no approved outside model, so the main model again'} reviews the ${sensitive.length} security-sensitive file(s): ${sensitive.slice(0, 8).join(', ')}${sensitive.length > 8 ? ', ...' : ''}`,
    'the main model verifies the second model findings before they go in the findings file',
  ]
}
