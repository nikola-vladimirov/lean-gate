// 4.0 P8 batch 4: `lean-gate audit waste|security|perf|wporg`, ported from bin/lean-gate (cmd_waste, cmd_audit_security,
// cmd_audit_perf) and bin/lib/wporg.sh (the wporg audit lives in core/wporg-cli.mjs). Read-only scans of a project's code for waste,
// WordPress anti-patterns and performance, and the one write: `waste --apply` moves long comment blocks to docs/ARCHIVE.md.
// Nothing here uses a shell; the performance scan is the vendored scan.sh, which runs under the bash that Git for Windows brings.
import { Buffer } from 'node:buffer'
import { appendFileSync, chmodSync, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, realpathSync, renameSync, statSync, writeFileSync } from 'node:fs'
import { delimiter, dirname, join, resolve } from 'node:path'
import { homedir } from 'node:os'
import { execFileSync, spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { isCredentials, notChecked } from './shell-helpers.mjs'

const pluginRoot = dirname(dirname(fileURLToPath(import.meta.url)))
const slash = p => p.replace(/\\/g, '/')
const byBytes = (a, b) => Buffer.from(a).compare(Buffer.from(b))
const pad = n => String(n).padStart(2, '0')
const today = () => {
  const d = new Date()
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

const die = message => {
  console.error(`lean-gate: ${message}`)
  process.exitCode = 1
}
export const isFile = p => {
  try {
    return statSync(p).isFile()
  } catch {
    return false
  }
}
const isDir = p => {
  try {
    return statSync(p).isDirectory()
  } catch {
    return false
  }
}
const isLink = p => {
  try {
    return lstatSync(p).isSymbolicLink()
  } catch {
    return false
  }
}
const read = file => {
  try {
    return readFileSync(file, 'utf8')
  } catch {
    return undefined
  }
}
const readdirSafe = dir => {
  try {
    return readdirSync(dir)
  } catch {
    return []
  }
}
// Lines as awk reads them: split at \n, no empty record after a final newline, a trailing CR dropped.
export const records = text => {
  const lines = text.split('\n')
  if (lines[lines.length - 1] === '') lines.pop()
  return lines.map(l => l.replace(/\r$/, ''))
}

// Where bash is, when a vendored script needs it: Git for Windows first (the bash.exe in System32 starts WSL, which cannot run
// these scripts), then the PATH. Undefined when there is none.
export function findBash() {
  const win = process.platform === 'win32'
  const found = []
  if (win) {
    for (const base of [process.env.ProgramFiles, process.env['ProgramFiles(x86)'], process.env.LOCALAPPDATA ? join(process.env.LOCALAPPDATA, 'Programs') : undefined]) {
      if (base) found.push(join(base, 'Git', 'bin', 'bash.exe'), join(base, 'Git', 'usr', 'bin', 'bash.exe'))
    }
  }
  for (const dir of (process.env.PATH ?? '').split(delimiter).filter(Boolean)) {
    if (!(win && /[\\/]system32$/i.test(dir))) found.push(join(dir, win ? 'bash.exe' : 'bash'))
  }
  return found.find(isFile)
}

// find_files: the files under `root` that `want` accepts, as paths relative to it, in the order find lists them. Never entered or
// listed: version control, dependencies, build output, archives and hidden names. Links are not followed. `skip` can change which;
// a Credentials folder is never entered, and `left` collects the ones passed by.
const SKIP = new Set(['.git', 'node_modules', 'vendor', 'dist', 'build', 'archive', 'backups'])
export function walk(root, want, skip = name => SKIP.has(name) || /^\..+/.test(name), left = []) {
  const found = []
  const visit = (dir, prefix) => {
    for (const e of readdirSafeEntries(dir)) {
      if (skip(e.name)) continue
      const rel = `${prefix}${e.name}`
      if (e.isDirectory() && isCredentials(e.name)) left.push(rel)
      else if (e.isDirectory()) visit(join(dir, e.name), `${rel}/`)
      else if (e.isFile() && want(e.name)) found.push(rel)
    }
  }
  visit(root, '')
  return found
}
function readdirSafeEntries(dir) {
  try {
    return readdirSync(dir, { withFileTypes: true })
  } catch {
    return []
  }
}

// ---- waste

// The runs of 8 or more comment lines, as [start, end, length] (1-based). A run that starts on line 1 or 2 is the file header.
export function commentRuns(lines, mark) {
  const comment = s => (mark === '//' ? /^[ \t]*\/\//.test(s) : /^[ \t]*#/.test(s) && !/^[ \t]*#!/.test(s) && !/^[ \t]*#\[/.test(s))
  const runs = []
  let run = 0
  let start = 0
  lines.forEach((l, i) => {
    if (comment(l)) {
      if (run === 0) start = i + 1
      run++
      return
    }
    if (run >= 8 && start > 2) runs.push([start, i, run])
    run = 0
  })
  if (run >= 8 && start > 2) runs.push([start, lines.length, run])
  return runs
}

// add_action and add_filter lines that appear twice or more in a file: [count, line, [line numbers]], by the second sighting.
export function repeatedHooks(lines) {
  const seen = new Map()
  const order = []
  lines.forEach((l, i) => {
    if (!/^[ \t]*add_(action|filter)\(/.test(l)) return
    const t = l.replace(/^[ \t]+/, '')
    const at = [...(seen.get(t) ?? []), i + 1]
    seen.set(t, at)
    if (at.length === 2) order.push(t)
  })
  return order.map(t => [seen.get(t)?.length ?? 0, t, seen.get(t) ?? []])
}

// Rewrites a file through a temp file and a rename, keeping its mode (the shell version lost an executable bit).
function replaceFile(file, text) {
  const tmp = `${file}.lean-tmp`
  writeFileSync(tmp, text)
  try {
    chmodSync(tmp, statSync(file).mode & 0o7777)
  } catch {
    // a mode that cannot be copied is not worth stopping for
  }
  renameSync(tmp, file)
}

function gitOk(cwd, args) {
  try {
    execFileSync('git', ['-C', cwd, ...args], { stdio: 'ignore', timeout: 30000, windowsHide: true })
    return true
  } catch {
    return false
  }
}

// The files git lists under `cwd` (staged ones too), as paths relative to it; undefined when git cannot say. A change to any other file
// cannot be reverted by git. shortcut: names are compared as spelled, so a file whose case differs from git's (Windows) counts as untracked,
// is named and left alone; compare without case there if that ever matters.
function trackedFiles(cwd) {
  try {
    const list = execFileSync('git', ['-C', cwd, 'ls-files', '-z'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 60000, maxBuffer: 256 * 1024 * 1024, windowsHide: true })
    return new Set(list.split('\0').filter(Boolean))
  } catch {
    return undefined
  }
}

function waste(args) {
  let dir = '.'
  let apply = false
  for (const a of args) {
    if (a === '--apply') apply = true
    else dir = a
  }
  if (!isDir(dir)) return die(`audit waste: ${dir} is not a folder`)
  const root = realpathSync.native(dir)
  if (apply && !gitOk(root, ['rev-parse', '--is-inside-work-tree'])) return die('audit waste --apply needs a git repository, so every change can be reverted')
  const arch = join(root, 'docs', 'ARCHIVE.md')
  // The archive is written inside the project: a link at docs or at the file (a cloned repo can hold one) would lead the text anywhere.
  if (apply && (isLink(join(root, 'docs')) || isLink(arch))) return die('audit waste --apply: docs or docs/ARCHIVE.md is a link, and nothing is written through a link')
  // Only a file git lists is rewritten: the message says git reverts the change, and for any other file it cannot.
  const tracked = apply ? trackedFiles(root) : undefined
  if (apply && tracked === undefined) return die('audit waste --apply: git could not list its files, so nothing was changed')
  const out = [apply ? `WASTE in ${slash(root)} (applying: comment blocks move to docs/ARCHIVE.md)` : `WASTE in ${slash(root)} (dry run)`]
  const files = walk(root, n => /\.(php|js|ts|mjs|py|sh)$/.test(n)).sort(byBytes)
  let blocks = 0
  let logs = 0
  let hooks = 0
  const skipped = []
  for (const rel of files) {
    const file = join(root, rel)
    let bytes
    try {
      bytes = readFileSync(file)
    } catch {
      continue
    }
    const text = bytes.toString('utf8')
    const mark = /\.(sh|py)$/.test(rel) ? '#' : '//'
    let lines = records(text)
    const runs = commentRuns(lines, mark)
    if (runs.length > 0) {
      for (const [s, e, n] of runs) out.push(`  ${rel}:${s}-${e}  comment block, ${n} lines`)
      blocks += runs.length
      if (apply && !tracked?.has(rel)) skipped.push(rel)
      else if (apply) {
        if (!existsSync(arch)) {
          mkdirSync(dirname(arch), { recursive: true })
          writeFileSync(arch, '# Archive\n\n')
        }
        appendFileSync(arch, `\n## waste ${today()}: ${rel}\n\n`)
        // The file is worked on as its bytes, one character each (latin1), so what is not moved comes back as it was, also where it is not UTF-8
        // (the line numbers are the same as in the text above: a line end is one byte in every encoding). The pointer line is UTF-8, like the name in it.
        // Last block first, so the line numbers of the earlier ones still hold.
        let parts = bytes.toString('latin1').match(/[^\n]*\n|[^\n]+$/g) ?? []
        for (const [s, e] of [...runs].sort((a, b) => b[0] - a[0])) {
          appendFileSync(arch, Buffer.from(`\`\`\`\`\n${parts.slice(s - 1, e).map(p => (p.endsWith('\n') ? p : `${p}\n`)).join('')}\`\`\`\`\n\n`, 'latin1'))
          parts = [...parts.slice(0, s - 1), Buffer.from(`${mark} archived to docs/ARCHIVE.md (${rel}, lines ${s}-${e})\n`).toString('latin1'), ...parts.slice(e)]
        }
        const next = Buffer.from(parts.join(''), 'latin1')
        replaceFile(file, next)
        // What follows is read from the file as it is now, as the shell version read it.
        lines = records(next.toString('utf8'))
      }
    }
    if (rel.endsWith('.php')) {
      const found = lines.flatMap((l, i) => (l.includes('error_log(') ? [i + 1] : []))
      for (const n of found) out.push(`  ${rel}:${n}  debug log: error_log() (reported, not removed)`)
      logs += found.length
      const dup = repeatedHooks(lines)
      for (const [n, t, at] of dup) out.push(`  ${rel}  repeated hook ${n}x, lines${at.map(x => ` ${x}`).join('')}: ${t} (reported, not removed)`)
      hooks += dup.length
    }
  }
  out.push(`TOTAL: ${blocks} comment block(s), ${logs} debug log line(s), ${hooks} repeated hook(s)`)
  if (skipped.length > 0) out.push(`Not moved, git does not track these files so it could not revert them: ${skipped.join(', ')}`)
  if (!apply && blocks > 0) out.push('Dry run: nothing changed. Run with --apply to move the comment blocks (git reverts them). Debug logs and repeated hooks are never removed: removing them changes behaviour.')
  console.log(out.join('\n'))
}

// ---- security

// WordPress anti-patterns in one PHP or JS file: one line per finding, "file:line: what". Heuristic: each is a line to read.
export function securityFindings(text, lang, rel) {
  const lines = records(text)
  const all = `${lines.join('\n')}\n`
  const out = []
  const at = (i, msg) => out.push(`${rel}:${i}: ${msg}`)
  lines.forEach((l, index) => {
    const i = index + 1
    if (/^[ \t]*(\/\/|#|\*|\/\*)/.test(l)) return
    if (lang === 'js') {
      if (/innerHTML[ \t]*=|dangerouslySetInnerHTML/.test(l)) at(i, 'HTML set from script: check the value is escaped or trusted') // security-ok: the scan's own pattern, not a use
      return
    }
    if (/(echo|print)[^;]*\$_(GET|POST|REQUEST|COOKIE)/.test(l) && !/esc_|wp_kses|absint|intval|sanitize_/.test(l)) at(i, 'request data echoed without escaping')
    if (/\$wpdb->(query|get_results|get_var|get_row|get_col)\(/.test(l) && !/prepare\(/.test(l) && /\$[a-zA-Z_]/.test(l)) at(i, 'SQL built from a variable: check it goes through $wpdb->prepare()')
    if (/(^|[^a-z_])(eval|assert)[ \t]*\(/.test(l) || /unserialize[ \t]*\(/.test(l)) at(i, 'eval, assert or unserialize: never on request or stored data')
    if (/(include|require)(_once)?[ \t(].*\$_(GET|POST|REQUEST)/.test(l)) at(i, 'file included from request data')
    if (/(shell_exec|exec|system|passthru|popen)[ \t]*\(.*\$_/.test(l)) at(i, 'shell command built from request data')
    if (/(update_option|add_option|update_post_meta|update_user_meta|update_term_meta)[ \t]*\(.*\$_(POST|GET|REQUEST)/.test(l) && !/sanitize_|absint|intval|wp_kses|esc_/.test(l)) at(i, 'request data stored without sanitize_*')
    if (/[^_]wp_redirect[ \t]*\(/.test(l) && /\$_(GET|POST|REQUEST)/.test(l)) at(i, 'redirect to request data: use wp_safe_redirect() and check the target')
    if (/__return_true/.test(l) && /register_rest_route/.test(all)) at(i, 'REST route open to everyone (__return_true): fine for public reads only')
    // Meta Box CVE-2026-13355 (Patchstack, 2026-12-17): a registration form took the new user's role from the request.
    if (/['"]role['"][ \t]*=>[ \t]*\$_(GET|POST|REQUEST)|set_role[ \t]*\([ \t]*\$_(GET|POST|REQUEST)/.test(l)) at(i, 'user role taken from request data: set it on the server from a fixed list')
    // Popup Maker feed compromise (Wordfence, 2026-12-13): a custom wp_kses allowlist let <script> through.
    if (/['"]script['"][ \t]*=>[ \t]*(array[ \t]*\(|\[|true)/.test(l)) at(i, 'HTML allowlist permits <script>: escaping no longer blocks scripts')
  })
  if (lang === 'php') {
    if (/wp_ajax_|admin_post_|register_rest_route/.test(all) && !/current_user_can|check_ajax_referer|check_admin_referer|wp_verify_nonce|permission_callback/.test(all)) out.push(`${rel}: AJAX, admin-post or REST handler with no capability or nonce check in this file`)
    if (/\$_FILES/.test(all) && !/wp_handle_upload|wp_handle_sideload|wp_check_filetype/.test(all)) out.push(`${rel}: uploads read from $_FILES without a WordPress upload check`)
  }
  return out
}

// A path as the report names it: relative to `root` when it lies under it, else as given.
const nameUnder = (root, given) => {
  const here = slash(given)
  const cut = `${root}/`
  const same = process.platform === 'win32' ? here.toLowerCase().startsWith(cut.toLowerCase()) : here.startsWith(cut)
  return same ? here.slice(cut.length) : given
}

function security(args) {
  const named = isFile(args[0] ?? '')
  const left = []
  let root
  let files
  if (named) {
    // The release list from review-scope: only these files, as given.
    root = slash(realpathSync.native(process.cwd()))
    files = [...new Set(args.filter(a => /\.(php|js)$/.test(a)))].sort(byBytes).map(f => ({ abs: resolve(f), rel: nameUnder(root, f) }))
  } else {
    const dir = args[0] ?? '.'
    if (!isDir(dir)) return die(`audit security: ${dir} is not a folder`)
    root = slash(realpathSync.native(dir))
    files = walk(root, n => /\.(php|js)$/.test(n), undefined, left).sort(byBytes).map(rel => ({ abs: join(root, rel), rel }))
  }
  const out = []
  for (const { abs, rel } of files) {
    const text = read(abs)
    if (text === undefined) console.error(`lean-gate: audit security: cannot read ${rel}`)
    else out.push(...securityFindings(text, abs.endsWith('.php') ? 'php' : 'js', rel))
  }
  if (out.length > 0) console.log(out.join('\n'))
  console.log(`SECURITY AUDIT: ${out.length} finding(s) in ${files.length} file(s). Heuristic: read each line, do not trust it blindly. Fixes: skills/lean-gate/WORDPRESS.md, Fixes section.`)
  if (left.length > 0) console.log(notChecked(left))
}

// ---- perf

// The performance and HPOS scan of the wp-woo-performance-audit skill (its own scan.sh). Looks in $WP_PERF_AUDIT_HOME, then the
// copy this plugin vendors, then the installed plugin (newest version), then the user's skills folder. Read-only.
function perf(args) {
  let home = process.env.WP_PERF_AUDIT_HOME ?? ''
  if (home === '') {
    const own = join(pluginRoot, 'vendor', 'wp-audit', 'skills', 'wp-woo-performance-audit')
    if (isFile(join(own, 'scripts', 'scan.sh'))) home = own
  }
  if (home === '') {
    const cache = join(homedir(), '.claude', 'plugins', 'cache', 'wp-woo-performance-audit')
    const installed = readdirSafe(cache).flatMap(a => readdirSafe(join(cache, a)).map(b => join(cache, a, b, 'skills', 'wp-woo-performance-audit'))).filter(isDir)
    home = installed.sort((x, y) => x.localeCompare(y, undefined, { numeric: true })).at(-1) ?? join(homedir(), '.claude', 'skills', 'wp-woo-performance-audit')
  }
  const scan = join(home, 'scripts', 'scan.sh')
  if (!isFile(scan)) {
    console.error(`audit perf: the wp-woo-performance-audit skill is not at ${slash(home)}. Install it with /plugin install wp-woo-performance-audit@wp-woo-performance-audit, or set WP_PERF_AUDIT_HOME.`)
    process.exitCode = 1
    return
  }
  const bash = findBash()
  if (bash === undefined) return die('audit perf: scan.sh is a bash script and no bash was found (Git for Windows brings one)')
  const run = spawnSync(bash, [slash(scan), ...args], { stdio: 'inherit', shell: false, windowsHide: true, timeout: 600000 })
  if (run.error) return die(`audit perf: ${run.error.message}`)
  process.exitCode = run.status ?? 1
}

export async function runAudit(args) {
  const [what, ...rest] = args
  if (what === 'waste') return waste(rest)
  if (what === 'security') return security(rest)
  if (what === 'perf') return perf(rest)
  if (what === 'wporg') return (await import('./wporg-cli.mjs')).runWporg(rest)
  return die("audit: 'audit waste [dir] [--apply]', 'audit security [dir or files...]', 'audit perf [dir or files...]' or 'audit wporg [dir or zip]'")
}
