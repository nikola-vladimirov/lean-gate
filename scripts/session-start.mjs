// SessionStart hook (4.0 P8 batch 6, from session-start.sh): lean-gate is always on. Prints the standing rules for every session,
// the WordPress pointer in a WordPress folder, the project's own lines (delegation, newest session draft, memory, inbox, setup)
// and the routing card. Same text, in the same order, as the shell hook gave. The lean-gate commands it used to start one by
// one run in this process (the shell and node started for each took about 1.2 s); only the ones that may touch the network or
// walk a repository (`sync pull`, `rules check`) get a process of their own, with a timeout. No shell, no Git Bash.
// A hook never blocks Claude Code because of its own error: a step that fails prints nothing, and the exit code is always 0.
import { Buffer } from 'node:buffer'
import { spawnSync } from 'node:child_process'
import { appendFileSync, closeSync, lstatSync, mkdirSync, openSync, readFileSync, readSync, readdirSync, realpathSync, renameSync, rmSync, statSync, writeFileSync, writeSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { dirname } from 'node:path'
import { clearTimeout, setTimeout } from 'node:timers'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { gateOn, ownerSettings, ownerVal } from './gate-on.mjs'

const DAY = 24 * 3600 * 1000
// The rule STALE_DAYS of core/standards.ts: a nudge is for more than this many days.
const STALE_DAYS = 30
const STDIN_WAIT = 2000
// A first line longer than this is cut (the hook's input is a few hundred bytes); a stream that never ends a line cannot fill the memory.
const MAX_STDIN = 8 * 1024 * 1024
// The hook's own timeout is 10 s (hooks/hooks.json): a command that runs long is stopped in time for the other lines to print.
const BUDGET = 8000

const exitNow = process.exit.bind(process)
const pluginDir = dirname(dirname(fileURLToPath(import.meta.url)))
const slash = p => p.replace(/\\/g, '/')
const stat = p => {
  try {
    return statSync(p)
  } catch {
    return undefined
  }
}
const isFile = p => stat(p)?.isFile() === true
const isDir = p => stat(p)?.isDirectory() === true
// The plugin data folder, where the hook keeps its marks (and, unset, a folder of its own in the temp folder).
const stateDir = () => process.env.CLAUDE_PLUGIN_DATA || `${process.env.TMPDIR || tmpdir()}/lean-gate`

// ---- The record's age (D14): counted here from the date in the record alone, with no process, as the shell counted it.

// <year> <month> <day> to days since 1970-01-01 (days_from_civil). No check that the date is real, and integer division truncates
// as the shell's does, so the same record gives the same number of days as before.
export function civilDays(year, month, day) {
  const y = month <= 2 ? year - 1 : year
  const era = Math.trunc(y / 400)
  const yoe = y - era * 400
  const doy = Math.trunc((153 * (month > 2 ? month - 3 : month + 9) + 2) / 5) + day - 1
  return era * 146097 + yoe * 365 + Math.trunc(yoe / 4) - Math.trunc(yoe / 100) + doy - 719468
}

// Days from the first `"updated": "YYYY-MM-DD"` in the first 4096 bytes of the record to today (local time); undefined when there
// is no such file or no such date.
export function standardsAge(file, now = new Date()) {
  if (!isFile(file)) return undefined
  let text
  try {
    const fd = openSync(file, 'r')
    try {
      const block = Buffer.alloc(4096)
      text = block.toString('latin1', 0, readSync(fd, block, 0, block.length, 0)).split('\0')[0]
    } finally {
      closeSync(fd)
    }
  } catch {
    return undefined
  }
  const was = /"updated"[ \t\n\r\f\v]*:[ \t\n\r\f\v]*"([0-9]{4})-([0-9]{2})-([0-9]{2})"/.exec(text ?? '')
  if (was === null) return undefined
  return civilDays(now.getFullYear(), now.getMonth() + 1, now.getDate()) - civilDays(Number(was[1]), Number(was[2]), Number(was[3]))
}

// ---- Small pieces of the shell the hook leaned on

// POSIX cksum (CRC-32, polynomial 0x04C11DB7, then the byte count): the setup mark of a folder is named by it, as it always was.
const CRC = new Uint32Array(256).map((_, i) => {
  let c = i << 24
  for (let k = 0; k < 8; k++) c = c & 0x80000000 ? (c << 1) ^ 0x04c11db7 : c << 1
  return c >>> 0
})
export function cksum(text) {
  const bytes = Buffer.from(text, 'utf8')
  let crc = 0
  const feed = byte => {
    crc = ((crc << 8) ^ CRC[((crc >>> 24) ^ byte) & 0xff]) >>> 0
  }
  for (const byte of bytes) feed(byte)
  for (let n = bytes.length; n > 0; n = Math.floor(n / 256)) feed(n % 256)
  return ~crc >>> 0
}

// The working folder as the shell's $PWD showed it under Git Bash (C:\x is /c/x), so the marks the shell hook made keep their names.
function pwd() {
  const dir = process.cwd()
  if (process.platform !== 'win32') return dir
  const posix = dir.replace(/^([A-Za-z]):[\\/]*/, (_, drive) => `/${drive.toLowerCase()}/`).replace(/\\/g, '/')
  return posix.length > 1 ? posix.replace(/\/$/, '') : posix
}

// grep -q: is this text anywhere in the file? Read a block at a time, so a big file costs no memory and a match ends the read.
function fileHas(file, text) {
  let fd
  try {
    fd = openSync(file, 'r')
  } catch {
    return false
  }
  try {
    const want = Buffer.from(text)
    const block = Buffer.alloc(65536 + want.length)
    let kept = 0
    for (;;) {
      const got = readSync(fd, block, kept, 65536, null)
      if (got === 0) return false
      const total = kept + got
      if (block.subarray(0, total).includes(want)) return true
      kept = Math.min(want.length - 1, total)
      block.copyWithin(0, total - kept, total)
    }
  } catch {
    return false
  } finally {
    closeSync(fd)
  }
}

// The *.php files of this folder (a glob never takes a name that starts with a dot).
const phpFiles = () => {
  try {
    return readdirSync('.').filter(name => name.endsWith('.php') && !name.startsWith('.') && isFile(name))
  } catch {
    return []
  }
}

// How many setup lines the mark of a folder says were printed: nothing is 0, a whole number is itself, and anything else is NaN, which
// is no more reminders (the shell's `[ -lt ]` failed on it).
function reminders(mark) {
  let text
  try {
    text = readFileSync(mark, 'utf8').replace(/\n+$/, '')
  } catch {
    return 0
  }
  if (text === '') return 0
  const count = /^[ \t]*[+-]?[0-9]+[ \t]*$/.test(text) ? Number(text) : NaN
  return Number.isSafeInteger(count) ? count : NaN
}

// find -mtime +N: whole 24-hour periods, so a file must be N+1 days old.
const olderThan = (file, days) => {
  try {
    return Math.floor((Date.now() - lstatSync(file).mtimeMs) / DAY) > days
  } catch {
    return false
  }
}

// ---- Running the lean-gate commands

// What a command of the core printed on stdout. Its stderr is dropped, as 2>/dev/null dropped it, and an exit inside the command
// (die) ends only that command. A command that cannot run prints nothing.
async function printed(run) {
  const { write: out } = process.stdout
  const { write: err } = process.stderr
  const exit = process.exit
  let text = ''
  process.stdout.write = chunk => {
    text += typeof chunk === 'string' ? chunk : Buffer.from(chunk).toString('utf8')
    return true
  }
  process.stderr.write = () => true
  process.exit = () => {
    throw new Error('exit')
  }
  try {
    await run()
  } catch {
    // the command failed: its lines stay as far as they got
  } finally {
    process.stdout.write = out
    process.stderr.write = err
    process.exit = exit
  }
  return text
}

const core = name => pathToFileURL(`${pluginDir}/core/${name}`).href

// The core's own CLI in a process of its own, for the commands that may wait on the network or walk a repository. Its stdout, or ''.
const cli = (args, started) =>
  spawnSync(process.execPath, [`${pluginDir}/core/cli.mjs`, ...args], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'ignore'],
    timeout: Math.max(500, BUDGET - (Date.now() - started)),
    shell: false,
    windowsHide: true,
    maxBuffer: 16 * 1024 * 1024,
  }).stdout ?? ''

// The first line of stdin, in at most `wait` ms: a stdin left open (a terminal, a test) must never hang the hook (the shell had read -t 2).
function firstLine(wait) {
  return new Promise(resolve => {
    let input
    try {
      input = process.stdin
      if (input.isTTY) return resolve('')
    } catch {
      return resolve('')
    }
    const chunks = []
    let size = 0
    const done = () => {
      clearTimeout(timer)
      resolve(Buffer.concat(chunks).toString('utf8').split('\n')[0] ?? '')
    }
    const timer = setTimeout(done, wait)
    input.on('data', chunk => {
      chunks.push(chunk)
      size += chunk.length
      if (chunk.includes(10) || size > MAX_STDIN) done()
    })
    input.on('end', done)
    input.on('error', done)
  })
}

// ---- Housekeeping

// Per-session markers older than 7 days go (setup-nag-* counts per project, so it stays), drafts older than 30 days move to
// sessions/archive/. Only dated draft names move, never over an archived one: the drafts folder can be an Obsidian folder with other notes.
function tidy(state, drafts) {
  try {
    for (const entry of readdirSync(state, { withFileTypes: true })) {
      if (entry.isFile() && /^(guard-docs-|guard-test-|nudge-)/.test(entry.name) && olderThan(`${state}/${entry.name}`, 7)) rmSync(`${state}/${entry.name}`, { force: true })
    }
  } catch {
    // no state folder yet
  }
  try {
    const old = readdirSync(drafts, { withFileTypes: true }).filter(entry => entry.isFile() && /^[0-9]{4}-[0-9]{2}-[0-9]{2}-[\s\S]*\.md$/.test(entry.name) && olderThan(`${drafts}/${entry.name}`, 30))
    if (old.length === 0) return
    mkdirSync(`${drafts}/archive`, { recursive: true })
    for (const entry of old) {
      try {
        if (stat(`${drafts}/archive/${entry.name}`) === undefined) renameSync(`${drafts}/${entry.name}`, `${drafts}/archive/${entry.name}`)
      } catch {
        // one draft that will not move is no reason to leave the others
      }
    }
  } catch {
    // no drafts folder, or no archive folder to move them to
  }
}

// ---- What the hook prints

const ROUTING_CARD = `lean-gate routing card (counts as the skill loaded; read SKILL.md there only when a task needs a guide, then only the one guide its table names):
- Goal: the fewest tokens to get oriented and get the work done, without losing information.
- Before a task: pick the model and tool for each part (the gate's routing outranks ROUTING.md). A new or adopted project runs STARTUP.md first. WordPress, WooCommerce, Bricks and block-editor code follows WORDPRESS.md.
- Cheapest first: know (state file, rules block, map), grep then read a range, delegate by path (lean-gate delegate run), one script per multi-step job, limit every output, Claude agents last, a fresh session at the limit.
- Tests run on every change; reviews are a release gate (lean-gate review-scope). Record lessons with lean-gate lesson.
- The gate and the user's own rules outrank the guides. Never delete (archive). Confirm anything outward-facing.
`

// E15: when to grill (grill.when) and where the answers go (grill.docs), one line for the session.
const GRILL = {
  off: 'never; do not start one',
  asked: 'only when the person asks (/lean-gate:grill)',
  fuzzy: 'grill a loose request before building it (/lean-gate:grill)',
  plans: 'grill before every plan (/lean-gate:grill)',
}
export const grillLine = ({ when, docs }) =>
  `lean-gate grilling (grill.when ${when}): ${GRILL[when]}.${when === 'off' ? '' : docs ? ' Settled answers go into the plan and the glossary.' : ' Keep the answers in the chat.'}`

// The text so far, as the shell's main printed it: a line at a time, and what a command printed as it printed it.
let out = ''
const echo = line => {
  out += `${line}\n`
}

// 5.0 (E4, E7), which the shell hook had no part in: the mistakes in the vault's settings files, said at a start, and the answers
// to requests filed from this folder that their session has not taken (it may have ended). Those stay for it, and are marked told.
async function fromVault(claude, session, fresh) {
  const { leanFor } = await import(core('vault-cli.mjs'))
  const { vault, problems } = leanFor(process.cwd())
  if (vault === undefined) return
  if (fresh) {
    for (const p of problems.slice(0, 3)) echo(`lean-gate: a mistake in the settings, so the last good value counts: ${p.file}:${p.line}: ${p.message}`)
    if (problems.length > 3) echo('lean-gate: there are more settings mistakes: lean-gate settings check lists them all.')
  }
  const dir = `${claude}/lean-gate/pending`
  if (!isDir(dir)) return
  const { parseRequest, isRequestId } = await import(core('dist/request.js'))
  const { gateNorm } = await import(core('shell-helpers.mjs'))
  for (const name of readdirSync(dir).sort()) {
    const m = /^([A-Za-z0-9-]+)\.request-([a-z0-9-]+)\.txt$/.exec(name)
    const file = `${dir}/${name}`
    if (m === null || m[1] === session || !isRequestId(m[2]) || isFile(`${file}.told`) || Date.now() - (stat(file)?.mtimeMs ?? 0) > 7 * DAY) continue
    try {
      const r = parseRequest(readFileSync(`${vault}/_lean/requests/${m[2]}.md`, 'utf8'))
      if (r === undefined || gateNorm(r.from) !== gateNorm(process.cwd())) continue
      // eslint-disable-next-line no-control-regex -- the control bytes are what this removes
      echo(readFileSync(file).subarray(0, 2000).toString('utf8').replace(/[\x00-\x1f]/g, ''))
      writeFileSync(`${file}.told`, '')
    } catch {
      // the request or its answer cannot be read: left for another start
    }
  }
}

// The folder by its real name: a session may be started through a link.
const realCwd = () => {
  try {
    return realpathSync.native(process.cwd())
  } catch {
    return ''
  }
}

async function build(src, started, session) {
  const root = process.env.CLAUDE_PLUGIN_ROOT || slash(pluginDir)
  const home = process.env.HOME || homedir()
  const claude = process.env.CLAUDE_CONFIG_DIR || `${home}/.claude`
  const lg = `${claude}/lean-gate`
  // Not on resume or compact: that conversation saw these lines when it started.
  const fresh = src !== 'resume' && src !== 'compact'

  echo('lean-gate (always on): read the index and state file first (in a tracker folder, run its start command instead); `lean-gate map` before big files; keep the state file current; reviews are a release gate (`lean-gate review-scope`); WordPress, WooCommerce, Bricks and block-editor code follows WORDPRESS.md.')
  // A session that starts inside a Credentials folder gets that line and no more: everything below looks into the folder.
  if (/[\\/]credentials([\\/]|$)/i.test(`${process.cwd()}\n${realCwd()}`)) return
  try {
    const { workStyle } = await import(core('dist/leanfile.js'))
    echo(grillLine(workStyle(ownerSettings(claude)).grill))
  } catch {
    // the settings cannot be read: the grill skill says when
  }

  const php = phpFiles()
  if (php.some(name => fileHas(name, 'Plugin Name:')) || fileHas('style.css', 'Theme Name:') || isFile('wp-config.php') || isFile('wp-config-sample.php') || fileHas('composer.json', 'wordpress') || fileHas('composer.json', 'woocommerce')) {
    echo(`WordPress project detected. Before changing code, read ${root}/skills/lean-gate/WORDPRESS.md: how to read the docs, check changelogs, best practices, and the security checklist and fixes.`)
    echo(`For WordPress.org submission, read ${root}/skills/lean-gate/reference/wordpress-agent-skills/wp-plugin-directory-guidelines.md. For static analysis, read reference/wordpress-agent-skills/wp-phpstan.md. Read only the one the task needs.`)
  }
  if (php.some(name => fileHas(name, 'WooCommerce')) || fileHas('composer.json', 'woocommerce')) {
    echo(`WooCommerce code detected. For order, product, checkout or payment code, read ${root}/skills/lean-gate/reference/guard-skills/woo-guard.md first.`)
  }

  // D14: one line when the WordPress standards are over 30 days old, in a WordPress folder only. The age is counted here from the date
  // in the record (no process); only a stale suite asks `standards nudge`, which says WordPress by the project card's own detection,
  // so the line never shows outside such a folder.
  if (fresh) {
    const age = standardsAge(process.env.LEAN_WP_STANDARDS || `${root}/skills/lean-gate/reference/wp-standards.json`)
    if (age !== undefined && age > STALE_DAYS) out += await printed(async () => (await import(core('standards-cli.mjs'))).runStandards(['nudge']))
  }

  // A chosen delegation runner that is down falls back on its own: show what work will use right now.
  if (isFile('.lean-project')) {
    const lines = []
    try {
      await (await import(core('delegate-cli.mjs'))).delegateCommand(['pick'], { cwd: process.cwd(), out: line => lines.push(line), err: () => {}, raw: () => {} })
    } catch {
      // no answer: none
    }
    echo(`lean-gate: delegated work goes to ${lines.join('\n').replace(/\n+$/, '') || 'none'} right now (none means Claude does it here).`)
  }

  // Continuity: one line naming this project's newest session draft (the path only, not its text). A row is date, project, path.
  const latest = (await printed(async () => (await import(core('sessions-cli.mjs'))).runSessions(['1', '--here'])))
    .split('\n')
    .map(row => (row.includes('\t') ? (row.split('\t')[2] ?? '') : row))
    .join('\n')
    .replace(/\n+$/, '')
  if (latest !== '') echo(`lean-gate: this project's newest session draft is ${latest}. Read it only if the task continues that work.`)

  // Memory: one line (counts, newest note, linked projects); the notes themselves load only on `lean-gate memory recall`. D26: what waits
  // outside the three homes (newer session drafts, Claude project notes, notes with no single target file).
  const memory = async args => (await printed(async () => (await import(core('memory-cli.mjs'))).runMemoryCmd(args))).replace(/\n+$/, '')
  const index = await memory(['index'])
  if (index !== '') echo(`lean-gate: ${index}. Run lean-gate memory recall when the task touches past work.`)
  const inbox = await memory(['inbox', '--line'])
  if (inbox !== '') echo(inbox)

  // Migration (D52): 2.x files and no 3.0 marker get one line; the report and the conversion wait for the owner.
  if (!isFile(`${lg}/migrated-3.0`) && (isDir(process.env.LEAN_MEMORY || `${home}/.claude/lean-gate/memory`) || isFile(`${claude}/lean-gate.json`))) {
    echo('lean-gate 3.0: settings from 2.x are not migrated yet. Run lean-gate migrate for the report (it writes nothing); the owner converts them with lean-gate migrate --apply in a terminal, or file it with lean-gate request add.')
  }
  // D13: a machine with no global file and no setup mark gets one line pointing at the first-run setup.
  if (!isFile(`${lg}/setup-done`) && !isFile(`${claude}/lean-gate.json`)) {
    echo('lean-gate: first run on this machine. lean-gate setup shows the setup (how careful, the task tracker, the tools on this machine); --yes does it.')
  }
  try {
    await fromVault(claude, session, fresh)
  } catch {
    // no vault, or it cannot be read: nothing to tell
  }
  // D9: the settings repo, when set up, fast-forwards at startup (never past the budget; prints only on a change or failure).
  if (fresh && isDir(`${lg}/settings-repo/.git`)) out += cli(['sync', 'pull', '--quiet'], started)
  // Toolchains (D12): tools the owner confirmed after a machine scan join the PATH of this session's shell.
  if (process.env.CLAUDE_ENV_FILE && isFile(`${lg}/machine.json`)) {
    const env = await printed(async () => (await import(core('scan-cli.mjs'))).runScan(['env']))
    try {
      appendFileSync(process.env.CLAUDE_ENV_FILE, env)
    } catch {
      // no env file to write to
    }
  }
  // Rule layers (D16): a project whose AGENTS.md holds the generated rules block hears when a source changed since the last build.
  if (fileHas('AGENTS.md', 'lean-gate rules: start')) out += cli(['rules', 'check', '--quiet'], started)

  // Setup: a project with docs or git but no recorded setup, or no delegation choice, gets one line. It is printed in up to three
  // sessions per project (a count in the mark file in the plugin data folder), then stops.
  const state = stateDir()
  const mark = `${state}/setup-nag-${cksum(pwd())}`
  const shown = reminders(mark)
  const needsSetup = (!isFile('.lean-project') && (isFile('CLAUDE.md') || isDir('docs') || isFile('README.md'))) || (!isFile('.lean-project-setup') && (isDir('docs') || isDir('.git')))
  if (needsSetup && shown < 3) {
    echo(`lean-gate setup not recorded here: before any plan or code change, run lean-gate project detect and follow ${root}/skills/lean-gate/STARTUP.md (ask only its open questions; the owner runs the setup), and ask once whether helpers outside Claude may take work here (lean-gate delegate set runner <value>).`)
    try {
      mkdirSync(state, { recursive: true })
      writeFileSync(mark, `${shown + 1}\n`)
    } catch {
      // the count is lost, the line was printed
    }
  }

  // The lean-gate skill itself in project folders (inProject in hooks/register.tsx), so no session edits code before it; the gate's
  // lean-gate-first rule counts the marker line as a load. A project: one of these files here, scope set to everywhere, or a registered folder.
  let project = ['AGENTS.md', 'CLAUDE.md', '.git', 'README.md', 'package.json', 'composer.json'].some(name => stat(name) !== undefined) || ownerVal('scope', undefined, `${claude}/lean-gate.json`) === 'everywhere'
  if (!project) {
    try {
      const { gateNorm, registeredProjects } = await import(core('shell-helpers.mjs'))
      const here = gateNorm(process.cwd())
      project = registeredProjects().some(path => path !== '' && (here === path || here.startsWith(`${path}/`)))
    } catch {
      // the registry cannot be read: not a registered folder
    }
  }
  // D28: a short routing card, not the whole skill; SKILL.md and its guides load when a task needs them.
  if (project && src !== 'resume' && isFile(`${root}/skills/lean-gate/SKILL.md`)) {
    echo('[lean-gate skill loaded at session start]')
    echo(`Base directory for this skill: ${root}/skills/lean-gate`)
    out += ROUTING_CARD
  }
}

async function main() {
  if (!gateOn('startup_notes')) return false
  const started = Date.now()
  // startup, resume, clear or compact; a resumed transcript already holds the skill text. The last "source" of the first line, as the shell read it.
  const first = await firstLine(STDIN_WAIT)
  const src = /^[^\n]*"source"[ \t\r\v\f]*:[ \t\r\v\f]*"([a-z]*)"/.exec(first)?.[1] ?? ''
  const session = /"session_id"\s*:\s*"([A-Za-z0-9-]*)"/.exec(first)?.[1] ?? ''
  tidy(stateDir(), process.env.CLAUDE_PLUGIN_OPTION_SESSION_DRAFTS_DIR || `${stateDir()}/sessions`)
  try {
    await build(src, started, session)
  } catch {
    // the lines printed before the failure stand
  }
  // What the shell's out=$(main) did: the text without its last line breaks, then one line break, and nothing at all for no text.
  // D28: its size is recorded for lean-gate tokens (the shell counted bytes too, in the C locale Git Bash runs in).
  const text = out.replace(/\n+$/, '')
  try {
    mkdirSync(stateDir(), { recursive: true })
    writeFileSync(`${stateDir()}/start-chars`, `${Buffer.byteLength(text)}\n`)
  } catch {
    // no record, no harm
  }
  if (text === '') return false
  written = true
  process.stdout.on('error', () => exitNow(0))
  // Leave when the text is written, not before: a pipe takes a write in its own time.
  setTimeout(() => exitNow(0), 3000).unref()
  process.stdout.write(`${text}\n`, () => exitNow(0))
  return true
}

// What goes wrong outside the steps that guard themselves ends the hook at once with the text gathered so far, not a hang until the
// hook's own timeout kills it and loses the lot.
let written = false
function bail() {
  try {
    const text = out.replace(/\n+$/, '')
    if (!written && text !== '') writeSync(1, `${text}\n`)
  } catch {
    // nothing can be written: leave quietly
  }
  exitNow(0)
}

if (import.meta.main !== false) {
  process.on('uncaughtException', bail)
  process.on('unhandledRejection', bail)
  // true: the text is being written, and the write's callback ends the hook.
  main().then(writing => writing || exitNow(0), bail)
}
