// 4.0 P8 batch 5: `lean-gate delegate ...`, ported from bin/lib/delegate.sh. A brief goes to the helper the project or the machine's
// chain picks, from a sandbox folder of copies, and the answer is written to a file. The rules and their words are core/delegate.ts;
// this does the files and the processes. A helper is started only by spawn, with an argument list, from `lean-gate runner spec`, never
// through a shell, and from a program found as a full path (a bare name is looked for in the PATH folders only). Exit codes: 0 done,
// 1 refused or misused, 3 the work stays with the caller (refused, or no helper answered), 4 a run card still waits for its verdict.
/* eslint-disable security/detect-non-literal-fs-filename -- paths come from the project folder, the Claude folder, a sandbox folder lean-gate made or an answer path the caller named; only a sandbox folder is ever removed, and only after its name and place are checked */
import { spawn, spawnSync } from 'node:child_process'
import { appendFileSync, accessSync, closeSync, constants, createWriteStream, lstatSync, mkdirSync, mkdtempSync, openSync, readFileSync, readSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { Buffer } from 'node:buffer'
import { tmpdir } from 'node:os'
import { basename, delimiter, dirname, isAbsolute, join, resolve } from 'node:path'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { clearTimeout, setTimeout } from 'node:timers'
import { setTimeout as delay } from 'node:timers/promises'
import * as B from './dist/board.js'
import * as D from './dist/delegate.js'
import { boardAppend, boardFile, Refusal } from './board-cmd.mjs'
import { byteCompare, claudeDir, createIfMissing, dataDir, editFile, git, homeDir, isFile, pluginRoot, readText, slash, tok } from './shell-helpers.mjs'
import { globalWithLean } from './vault-cli.mjs'

const CLI = `${pluginRoot}/core/cli.mjs`
const SECOND = 1000
const MINUTE = 60 * SECOND
// A helper that runs this long is stuck (the claude and http helpers stop themselves at 15 and 10 minutes): the shell never stopped one.
const HELPER_MS = 30 * MINUTE
// OpenCode's events for one answer are a few MB at most; more than this is not one.
const MAX_EVENTS = 64 * 1024 * 1024
const IS_WINDOWS = process.platform === 'win32'

export const DEFAULT_OPENCODE_MODEL = D.DEFAULT_OPENCODE_MODEL

// A refusal that stops the command with exit 1, as the shell's die did.
class Die extends Error {}
const die = message => {
  throw new Die(message)
}

// Where a command's words go: its stdout, its stderr and its raw bytes, and the folder it runs for. `job run` hands the delegate a
// folder of its own and keeps the stdout lines, so the card the delegate made can be read from them.
export const consoleIo = (cwd = process.cwd()) => ({ cwd, out: line => console.log(line), err: line => console.error(line), raw: bytes => process.stdout.write(bytes) })

// ---- The files that say what runs

// The project's .lean-project (old name, kept): key=value lines, from `cwd`. A link, a folder or a file over 64 KB is not read (a cloned
// repo could point it at a secret): it counts as delegate=off, and says so once. `text` is undefined when there is no file.
function loadCfg(cwd, io) {
  const file = join(cwd, D.DELEGATE_CFG)
  let text
  let refused = false
  try {
    const st = lstatSync(file)
    if (st.isFile() && st.size <= D.MAX_CFG) text = readFileSync(file, 'latin1')
    else {
      refused = true
      text = 'delegate=off\n'
      io.err(`lean-gate: ${D.DELEGATE_CFG} is a link, a folder or too large to be a project file: it is not read, and delegation stays off here`)
    }
  } catch {
    // no file: no choice made
  }
  return { text, refused, get: key => D.cfgGet(text, key) }
}

// The owner's config: `_lean/` first, then ~/.claude/lean-gate.json (or under CLAUDE_CONFIG_DIR). The only place that says which
// program runs, whether it may act unasked (both only in lean-gate.json) and whether OpenCode is let in, so a repo's project file
// cannot. A file that is not a JSON object reads as empty.
function readGlobal(cwd = process.cwd()) {
  const text = readText(`${claudeDir()}/lean-gate.json`)
  let global = {}
  try {
    if (text !== undefined) global = D.asConfig(JSON.parse(text.charCodeAt(0) === 0xfeff ? text.slice(1) : text))
  } catch {
    // broken: read as empty
  }
  return globalWithLean(global, cwd)
}

export const machineFile = () => `${claudeDir()}/lean-gate/machine.json`
export const goModel = cwd => D.goModel(readGlobal(cwd))
export const runnerAuto = () => D.runnerAutoOf(readGlobal())
export const opencodeUnconfined = () => D.opencodeUnconfinedOf(readGlobal())
export const tierModel = (tier, cwd = process.cwd()) => D.tierModel(tier, loadCfg(cwd, silentIo(cwd)).get('opencode_model'), goModel(cwd))

const silentIo = cwd => ({ ...consoleIo(cwd), err: () => {} })

// ---- Programs

const startable = file => {
  if (!isFile(file)) return false
  if (IS_WINDOWS) return true
  try {
    accessSync(file, constants.X_OK)
    return true
  } catch {
    return false
  }
}

// The file to start for a program name. A full path stands as it is; a bare name is searched in the PATH folders only, never in the
// current folder, which Windows looks in first and which, for a helper, is the sandbox full of copies of project files. A relative
// path is no program. undefined when there is none.
export function findProgram(program) {
  if (program === '') return undefined
  const names = IS_WINDOWS ? [`${program}.exe`, `${program}.com`, program] : [program]
  if (/[\\/]/.test(program) || (IS_WINDOWS && /^[A-Za-z]:/.test(program))) return isAbsolute(program) ? names.find(startable) : undefined
  for (const entry of (process.env.PATH ?? '').split(delimiter)) {
    const folder = entry.replace(/^"(.*)"$/, '$1')
    if (folder === '' || !isAbsolute(folder)) continue
    const found = names.map(name => join(folder, name)).find(startable)
    if (found !== undefined) return found
  }
  return undefined
}

// The OpenCode desktop app updates its CLI folder (cli/<version>), so the newest installed copy; else the opencode on the PATH.
export function defaultOpencodeCli() {
  const base = `${homeDir()}/AppData/Roaming/ai.opencode.desktop/cli`
  let newest
  try {
    for (const name of readdirSync(base).sort(D.versionCompare)) if (isFile(`${base}/${name}/opencode-cli.exe`)) newest = `${base}/${name}/opencode-cli.exe`
  } catch {
    // the desktop app is not installed
  }
  return newest ?? slash(findProgram('opencode') ?? '')
}
export const runnerCli = () => D.runnerCliOf(readGlobal()) || defaultOpencodeCli()
// Is a runner up right now? opencode needs its CLI installed.
export const runnerUp = name => name === 'opencode' && isFile(runnerCli())

// ---- The project's choice

function chainOf(cfg, io) {
  const { chain, notes } = D.delegateChain(cfg.get('delegate'), cfg.get('runner'), cfg.get('fallback'))
  for (const note of notes) io.err(note)
  return chain
}
const onOf = cfg => D.delegateOn(cfg.get('delegate'), cfg.get('runner'))

// The project's prefer.<kind> ids, at most 5 valid ones; the rest are named on stderr and dropped.
function preferIds(cfg, kind, io) {
  const { ids, notes } = D.preferList(cfg.get(`prefer.${kind}`), kind)
  for (const note of notes) io.err(note)
  return ids
}

// The shell functions' names, for the selftest and other callers: each reads the folder it is given as the shell read the current one.
export const delegateOn = (cwd = process.cwd()) => onOf(loadCfg(cwd, silentIo(cwd)))
export const delegateChain = (cwd = process.cwd(), io = consoleIo(cwd)) => chainOf(loadCfg(cwd, io), io)
export const preferList = (kind, cwd = process.cwd(), io = consoleIo(cwd)) => preferIds(loadCfg(cwd, io), kind, io)

// ---- The sandbox folder: each run gets its own, with copies of the brief and the files it names (D64)

const tempBase = () => slash(resolve(process.env.TMPDIR || tmpdir()))
const lstat = file => {
  try {
    return lstatSync(file)
  } catch {
    return undefined
  }
}

// Removes one sandbox folder, and only one made by lean-gate in the temp folder. On Windows a helper's child process can hold the folder
// for a moment after it answers, so a failure is quiet and the next run's sweep removes the folder.
export function dropSandbox(dir) {
  const full = slash(resolve(dir))
  if (!D.sandboxName(basename(full)) || dirname(full).toLowerCase() !== tempBase().toLowerCase()) return
  try {
    rmSync(full, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
  } catch {
    // swept later
  }
}

// Sandbox folders older than an hour are left over from a run that was stopped.
function sweepSandboxes(base) {
  let names
  try {
    names = readdirSync(base)
  } catch {
    return
  }
  for (const name of names.filter(D.oldSandboxName)) {
    const st = lstat(`${base}/${name}`)
    if (st?.isDirectory() === true && Date.now() - st.mtimeMs >= 61 * MINUTE) dropSandbox(`${base}/${name}`)
  }
}

// A fresh folder with the brief and the files it names copied in by `lean-gate scan sandbox`, whose lines go to stderr. undefined when
// the folder or the copy failed.
export function makeSandbox(brief, cwd) {
  const base = tempBase()
  sweepSandboxes(base)
  let dir
  try {
    dir = slash(mkdtempSync(`${base}/lean-gate-run.`))
  } catch {
    return undefined
  }
  const copy = spawnSync(process.execPath, [CLI, 'scan', 'sandbox', brief, cwd, dir], { cwd, stdio: ['ignore', 2, 2], shell: false, windowsHide: true, timeout: 2 * MINUTE })
  if (copy.error !== undefined || copy.status !== 0) {
    dropSandbox(dir)
    return undefined
  }
  return dir
}

// The bytes of every file in a folder (what the helper reads), for the ledger's in side.
function folderBytes(dir) {
  let total = 0
  const walk = folder => {
    for (const entry of readdirSync(folder, { withFileTypes: true })) {
      if (entry.isDirectory()) walk(join(folder, entry.name))
      else if (entry.isFile()) total += lstat(join(folder, entry.name))?.size ?? 0
    }
  }
  try {
    walk(dir)
  } catch {
    // what could be read counts
  }
  return total
}

// ---- The scan, the mode and the board: the other parts of the core, called as they are

// `lean-gate scan <args>`: its stdout is captured (stdout 'inherit' leaves it to the terminal) and its stderr stays on ours.
function scan(args, cwd, stdout = 'pipe') {
  const run = spawnSync(process.execPath, [CLI, 'scan', ...args], { cwd, encoding: 'utf8', stdio: ['ignore', stdout, 'inherit'], shell: false, windowsHide: true, timeout: 2 * MINUTE })
  return { status: run.error === undefined ? run.status : null, stdout: run.stdout ?? '' }
}

// The folder mode's outside delegation: on (also when there is no mode), read, local or off. Off when there is no usable answer: the
// owner may have chosen to keep the work here. What is wrong goes to stderr.
export function modeScope(cwd) {
  const run = spawnSync(process.execPath, [CLI, 'mode', 'scope'], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'], shell: false, windowsHide: true, timeout: 30 * SECOND })
  const scope = (run.stdout ?? '').replace(/\n+$/, '')
  return ['on', 'read', 'local', 'off'].includes(scope) ? scope : 'off'
}

const boardPath = cwd => resolve(cwd, boardFile(cwd))

// Run cards with no verdict yet (one younger than 24 hours holds the next run; an older one only gets noted by `board open`).
function boardOpen(cwd) {
  return B.splitOpenRuns(B.parseBoard(readText(boardPath(cwd)) ?? ''), Date.now()).open
}

// A lock a run left when it died is taken over after this long; a run holds it for a few milliseconds.
const LOCK_STALE_MS = MINUTE

// 4.0 review fix 8: two runs that end together read the same board and would take the same card id, so the id is taken, and the card's
// three lines are written, while holding a lock file beside the board (an exclusive open: the second run waits for it). A lock that
// cannot be made at all (a folder that takes no new file), or is still not free after two minutes, does not stop the card: it is
// written as it was before, without one, and a line says so.
// shortcut: a stale lock is removed without a second look, so two runs that find the same dead lock in the same moment can both take
// the board; a lock a minute old is rare, and the clash it risks is the one this lock exists to prevent, so nothing more is done.
async function withBoardLock(file, work, io) {
  const lock = `${file}.lock`
  const until = Date.now() + 2 * LOCK_STALE_MS
  let held = false
  while (!held) {
    try {
      mkdirSync(dirname(file), { recursive: true })
      closeSync(openSync(lock, 'wx'))
      held = true
    } catch (error) {
      // EEXIST: another writer holds it. EPERM, EACCES and EBUSY come too while Windows is still deleting a lock, so they are tried again.
      if (Date.now() > until || (error.code !== 'EEXIST' && !['EPERM', 'EACCES', 'EBUSY'].includes(error.code))) {
        io.err(`lean-gate: no board lock could be made (${error.code ?? 'error'}): the card is written without one`)
        break
      }
      const old = lstat(lock)
      if (old !== undefined && Date.now() - old.mtimeMs > LOCK_STALE_MS) removeQuietly(lock)
      await delay(40 + Math.floor(Math.random() * 40))
    }
  }
  try {
    return work()
  } finally {
    if (held) removeQuietly(lock)
  }
}
// A lock that cannot be removed now stays until a later run finds it stale.
function removeQuietly(file) {
  try {
    rmSync(file, { force: true })
  } catch {
    // taken over as stale by a later run
  }
}

// A card for a run that answered (D24): add, move doing, and the run line with model, kind, brief, output, files and tokens.
async function cardRun(kind, brief, out, model, tokens, io) {
  const file = boardPath(io.cwd)
  const files = D.cardFiles(readText(resolve(io.cwd, brief)) ?? '')
  const id = await withBoardLock(file, () => {
    const next = B.nextRunId(B.parseBoard(readText(file) ?? ''))
    try {
      boardAppend('add', next, `${kind} run: ${basename(brief)}`, file)
      boardAppend('move', next, 'doing awaiting a verdict', file)
      boardAppend('run', next, B.runText({ model, kind, brief, output: out, files, tokens: String(tokens) }), file)
    } catch (error) {
      if (!(error instanceof Refusal)) throw error
      io.err(`lean-gate: ${error.message}`)
    }
    return next
  }, io)
  io.out(`card ${id}: give the verdict with lean-gate board verdict ${id} accepted|fixed|redone [why]`)
}

// What the run kept out of Claude goes into the ledger (a failure here never fails the run).
function ledgerAdd(cwd, kind, model, inTokens, outTokens) {
  const top = git(['rev-parse', '--show-toplevel'], cwd)
  const project = basename(top.status === 0 && top.stdout.trim() !== '' ? top.stdout.trim() : cwd)
  spawnSync(process.execPath, [CLI, 'tokens', 'add', '--ledger', `${dataDir()}/ledger.tsv`, '--project', project, '--kind', kind, '--model', model, '--in', String(inTokens), '--out', String(outTokens)], { cwd, stdio: 'ignore', shell: false, windowsHide: true, timeout: 30 * SECOND })
}

// ---- One helper run

// Does a file hold a byte that is not white space? (A failed helper still leaves a line end.)
function fileHasAnswer(file) {
  let fd
  try {
    fd = openSync(file, 'r')
  } catch {
    return false
  }
  try {
    const block = Buffer.allocUnsafe(65536)
    for (let got = readSync(fd, block, 0, block.length, null); got > 0; got = readSync(fd, block, 0, block.length, null)) {
      if (D.hasAnswer(block.subarray(0, got))) return true
    }
    return false
  } catch {
    return false
  } finally {
    closeSync(fd)
  }
}

// The copied files for a helper with no file tools: every plain file of the folder but a brief.md, in byte order of their paths.
function inlineFiles(dir) {
  const found = []
  const walk = (folder, prefix) => {
    for (const entry of readdirSync(folder, { withFileTypes: true })) {
      if (entry.isDirectory()) walk(join(folder, entry.name), `${prefix}${entry.name}/`)
      else if (entry.isFile() && entry.name !== 'brief.md') found.push(`${prefix}${entry.name}`)
    }
  }
  try {
    walk(dir, '')
  } catch {
    // what could be read is sent
  }
  return found.sort(byteCompare)
}

async function* inlineInput(dir) {
  yield readFileSync(join(dir, 'brief.md'))
  for (const relative of inlineFiles(dir)) {
    yield Buffer.from(D.inlineHeader(relative))
    yield readFileSync(join(dir, relative))
  }
}

// The helper's stdout goes where its adapter says: to the answer file (text), through OpenCode's events (opencode-json), or nowhere
// (out-file: it writes the answer file itself).
async function takeOutput(child, output, out) {
  if (output === 'text') await pipeline(child.stdout, createWriteStream(out))
  else if (output === 'opencode-json') {
    const chunks = []
    let size = 0
    for await (const chunk of child.stdout) {
      size += chunk.length
      if (size > MAX_EVENTS) throw new Error('more output than one answer')
      chunks.push(chunk)
    }
    writeFileSync(out, D.opencodeText(Buffer.concat(chunks).toString('utf8')))
  } else for await (const chunk of child.stdout) void chunk
}

// Starts one helper in the sandbox with its stdin as its adapter says, and waits for it. Its stderr is thrown away. The exit code
// does not count, as it never did: only an answer in the file does.
async function startHelper(program, parsed, dir, out, io) {
  let stdinFd
  try {
    if (parsed.input === 'stdin') stdinFd = openSync(join(dir, 'brief.md'), 'r')
  } catch {
    return false
  }
  // The answer file is made, or emptied, before the helper starts (the shell did too); one an out-file helper writes itself is only made
  // when it is not there. One that cannot be written means the helper is not started: its answer would be lost, and a model run costs.
  try {
    writeFileSync(out, '', { flag: parsed.output === 'out-file' ? 'a' : 'w' })
  } catch (error) {
    if (stdinFd !== undefined) closeSync(stdinFd)
    io.err(`lean-gate: cannot write ${out} (${error.code ?? 'error'})`)
    return false
  }
  const stdin = parsed.input === 'file' ? 'ignore' : parsed.input === 'stdin' ? stdinFd : 'pipe'
  const cannotStart = error => io.err(`lean-gate: cannot start ${basename(program)} (${error.code ?? 'error'}): a program that is a script needs a shell, which lean-gate never uses`)
  let timedOut = false
  try {
    let child
    try {
      child = spawn(program, parsed.args, { cwd: dir, stdio: [stdin, 'pipe', 'ignore'], shell: false, windowsHide: true })
    } catch (error) {
      cannotStart(error)
      return false
    }
    const timer = setTimeout(() => {
      timedOut = true
      child.kill()
    }, HELPER_MS)
    timer.unref()
    const ended = new Promise(resolveEnd => {
      child.once('error', error => resolveEnd(error))
      child.once('close', () => resolveEnd(undefined))
    })
    const fed = parsed.input === 'inline' ? pipeline(Readable.from(inlineInput(dir)), child.stdin).catch(() => {}) : Promise.resolve()
    // an answer file that cannot be written leaves the helper nothing to do: stop it rather than wait for it
    const taken = takeOutput(child, parsed.output, out).then(() => undefined, error => {
      child.kill()
      return error
    })
    const [spawnError, outputError] = await Promise.all([ended, taken, fed])
    clearTimeout(timer)
    if (spawnError !== undefined) {
      cannotStart(spawnError)
      return false
    }
    if (outputError !== undefined) {
      io.err(`lean-gate: cannot write ${out} (${outputError.code ?? 'error'})`)
      return false
    }
    if (timedOut) {
      io.err(`lean-gate: ${basename(program)} was stopped after ${HELPER_MS / MINUTE} minutes`)
      return false
    }
  } finally {
    if (stdinFd !== undefined) closeSync(stdinFd)
  }
  return fileHasAnswer(out)
}

// Sends the sandboxed brief (<dir>/brief.md) to one provider and model, as `lean-gate runner spec` says (4.0 HD1: the adapter is data,
// core/runners.ts plus ~/.claude/lean-gate/runners.json; this only runs what it says). The kind picks a claude helper's tools. True
// when the helper left an answer in `out`, so the caller tries the next one when not.
export async function runOn(provider, dir, out, model, kind = 'read', io = consoleIo()) {
  const spec = spawnSync(process.execPath, [CLI, 'runner', 'spec', provider, model || 'none', out, runnerCli(), runnerAuto() ? '1' : '', kind || 'read'], { cwd: io.cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], shell: false, windowsHide: true, timeout: MINUTE })
  if (spec.error !== undefined || spec.status !== 0) return false
  const parsed = D.parseSpec(spec.stdout)
  if (parsed === undefined || !['file', 'stdin', 'inline'].includes(parsed.input)) return false
  const program = findProgram(parsed.program)
  if (program === undefined) return false
  return startHelper(program, parsed, dir, out, io)
}

// ---- delegate run

async function run(args, io) {
  if (args.length < 2 || args.length > 4) die('delegate run: give <brief file> <output file> [read|code|review|free|go] [model]')
  const [brief, outArg, third = '', fourth = ''] = args
  if (!isFile(resolve(io.cwd, brief))) die(`delegate run: no brief at ${brief}`)
  const open = boardOpen(io.cwd)
  if (open.length > 0) {
    io.err(`lean-gate: run card(s) without a verdict: ${open.map(card => `${card.id} `).join('')}`)
    io.err('lean-gate: give each one first (lean-gate board verdict <card> accepted|fixed|redone [why]), then delegate again')
    return 4
  }
  const out = /^(?:\/|[A-Za-z]:)/.test(outArg) ? outArg : slash(resolve(io.cwd, outArg))
  const scope = modeScope(io.cwd)
  const refusal = D.scopeRefusal(scope, third)
  if (refusal !== undefined) {
    io.err(refusal)
    return 3
  }
  const cfg = loadCfg(io.cwd, io)
  const pairs = []
  const has = model => pairs.some(pair => pair.model === model)
  let delegating

  if (['read', 'code', 'review'].includes(third)) {
    // HD5: the project file says whether. An explicit delegate=off (or the old runner=none) keeps the work here; a folder with no
    // choice runs the machine chain, as in 3.0.
    if (cfg.get('delegate') + cfg.get('runner') !== '' && !onOf(cfg)) {
      io.err(`lean-gate: delegation is off for this project (${D.DELEGATE_CFG}): do the work here`)
      return 3
    }
    if (!isFile(machineFile())) {
      io.err('lean-gate: no machine scan yet (lean-gate scan, then the owner approves): do the work here')
      return 3
    }
    // The model named for this run first, then the project's prefer.<kind> list, then the machine chain; each must be able to run
    // here (approved, trialled) and, in a local-only folder, be local.
    for (const model of [...(fourth === '' ? [] : [fourth]), ...preferIds(cfg, third, io)]) {
      if (has(model)) continue
      const can = scan(['can-run', model], io.cwd)
      if (can.status !== 0) {
        io.err(`lean-gate: ${model} cannot run, using the next model`)
        continue
      }
      if (scope === 'local' && (scan(['model', model], io.cwd).stdout.split('\n')[0] ?? '').split('\t')[1] !== 'local') {
        io.err(`lean-gate: ${model} is not a local model and this folder's mode allows local only, using the next model`)
        continue
      }
      pairs.push({ provider: can.stdout.replace(/\n+$/, ''), model })
    }
    pairs.push(...chainPairs(scan(scope === 'local' ? ['chain', third, '--local'] : ['chain', third], io.cwd).stdout))
    delegating = true
  } else if (['', 'free', 'go'].includes(third)) {
    // A tier is the gate's routing speaking: it uses OpenCode whatever this project chose.
    let chain
    let models
    const go = goModel(io.cwd)
    if (third === '') {
      chain = chainOf(cfg, io)
      models = [D.tierModel('', cfg.get('opencode_model'), go)]
    } else if (third === 'free') {
      chain = ['opencode']
      models = [D.tierModel('free', cfg.get('opencode_model'), go)]
    } else {
      if (go === '') die('delegate run: OpenCode Go is off: use free, or file it with lean-gate request add (the owner sets opencode_go in _lean/who-does-what.md)')
      // Go has 5-hour, weekly and monthly limits: a failed Go run tries the free model before handing the work back.
      chain = ['opencode']
      models = [go, D.tierModel('free', cfg.get('opencode_model'), go)]
    }
    // A model of that tier for this run only, tried first (D58 picks one per kind of work); the tier's models stay the fallback.
    if (fourth !== '') {
      if (!D.OPENCODE_MODEL.test(fourth)) die('delegate run: bad model name')
      if ((third === 'go' && fourth.startsWith('opencode-go/')) || (third === 'free' && /^opencode\/.*-free$/.test(fourth))) models = [fourth, ...models]
      else die('delegate run: the model must belong to the tier (go: opencode-go/..., free: opencode/...-free)')
    }
    for (const runner of chain) {
      if (!runnerUp(runner)) {
        io.err(`lean-gate: ${runner} is down, trying the next runner`)
        continue
      }
      for (const model of models.filter(name => name !== '')) {
        if (has(model)) continue
        if (isFile(machineFile()) && scan(['can-run', model], io.cwd).status !== 0) continue
        pairs.push({ provider: runner, model })
      }
    }
    delegating = chain.length > 0
  } else die('delegate run: the third argument is read, code, review, free or go')

  let suspended = false
  if (pairs.length > 0) {
    // Each helper empties the answer file before it starts: what was in it comes back when none answers.
    const former = isFile(out) ? readFileSync(out) : undefined
    const dir = makeSandbox(brief, io.cwd)
    if (dir === undefined) {
      io.err('lean-gate: no sandbox (the brief was refused or is missing, or node and the built core are not there): do the work here')
      return 3
    }
    try {
      appendFileSync(join(dir, 'brief.md'), `\n${D.OUTPUT_LINE}\n`)
      const inTokens = Math.floor(folderBytes(dir) / 4)
      const unconfined = opencodeUnconfined()
      for (const { provider, model } of pairs) {
        if (model === '') continue
        // 4.0 D53: an OpenCode run cannot be held in, so it runs only when the owner allowed it in the global file.
        if (provider === 'opencode' && !unconfined) {
          suspended = true
          continue
        }
        if (await runOn(provider, dir, out, model, third || 'read', io)) {
          dropSandbox(dir)
          const used = tok(out)
          io.out(`delegated to ${provider} (${model}): ${used} tokens in ${outArg}. Verify it before using it.`)
          ledgerAdd(io.cwd, third || 'default', model, inTokens, used)
          await cardRun(third || 'default', brief, outArg, model, used, io)
          return 0
        }
        io.err(`lean-gate: ${provider} (${model}) gave no answer, trying the next one`)
      }
      if (former !== undefined && !(isFile(out) && former.equals(readFileSync(out)))) writeFileSync(out, former)
    } finally {
      dropSandbox(dir)
    }
  }
  if (suspended) io.err(D.OPENCODE_SUSPENDED)
  io.err(delegating ? 'lean-gate: no approved model gave an answer: do the work here' : 'lean-gate: delegation is off for this project: do the work here')
  return 3
}

// `scan chain` lines (provider, a tab, the model id) as pairs.
function chainPairs(text) {
  const pairs = []
  for (const line of text.split('\n')) {
    const tab = line.indexOf('\t')
    const model = tab < 0 ? '' : line.slice(tab + 1).replace(/^\t+/, '')
    if (model !== '') pairs.push({ provider: line.slice(0, tab).replace(/^\t+/, ''), model })
  }
  return pairs
}

// ---- The other commands

function config(io) {
  const cfg = loadCfg(io.cwd, io)
  if (cfg.text === undefined) io.out("no delegation choice for this project: ask the user (on or off), then 'lean-gate delegate set delegate <on|off>'")
  else if (!cfg.refused) {
    io.raw(readFileSync(join(io.cwd, D.DELEGATE_CFG)))
    chainOf(cfg, io)
  }
  const [delegate, runner] = [cfg.get('delegate'), cfg.get('runner')]
  const source = delegate !== '' ? `delegate=${delegate}` : runner !== '' ? `runner=${runner}` : 'no choice'
  io.out(`delegation: ${onOf(cfg) ? 'on' : 'off'} (from ${source})`)
  for (const kind of ['read', 'code', 'review']) if (cfg.get(`prefer.${kind}`) !== '') io.out(`prefer.${kind}: ${preferIds(cfg, kind, silentIo(io.cwd)).join(',')}`)
  io.out(`OpenCode Go: ${goModel(io.cwd) || 'off'} (the owner's choice: opencode_go in _lean/who-does-what.md or lean-gate.json)`)
  return 0
}

function set(args, io) {
  if (args.length !== 2) die('delegate set: give <key> <value>')
  const [key = '', value = ''] = args
  // the global file is read only for the one key that depends on it, as the shell read it
  const problem = D.setProblem(key, value, key === 'opencode_model' && goModel(io.cwd) !== '')
  if (problem !== undefined) die(problem)
  const file = join(io.cwd, D.DELEGATE_CFG)
  try {
    createIfMissing(file, '')
    // bytes as they are: the lines of the file that are not this key stay exactly as they were
    editFile(file, text => D.setCfgText(text, key, value), true)
  } catch {
    die(`delegate set: cannot write ${D.DELEGATE_CFG}`)
  }
  io.out(`saved ${key}=${value} in ${D.DELEGATE_CFG}`)
  if (key === 'runner') io.out(value === 'none' ? '4.0 reads runner=none as delegate=off' : `4.0 reads runner=${value} as delegate=on`)
  return 0
}

function check(io) {
  const cfg = loadCfg(io.cwd, io)
  const chosen = cfg.get('runner')
  const runner = chosen !== '' && chosen !== 'none' ? chosen : 'opencode'
  const chain = chainOf(cfg, io)
  if (!onOf(cfg)) io.out('delegation off: do the work here')
  else if (runnerUp(runner)) io.out(`${runner} is up`)
  else io.out(`${runner} is not available: delegation falls back in order (${chain.join(' ') || 'none'})`)
  return 0
}

function pick(io) {
  for (const runner of chainOf(loadCfg(io.cwd, io), io)) {
    if (runnerUp(runner)) {
      io.out(runner)
      return 0
    }
  }
  io.out('none')
  return 0
}

// One small brief a machine can check (D5): an approved model must pass it before it gets real work.
async function trial(args, io) {
  if (args.length !== 1) die('delegate trial: give <model>')
  const model = args[0] ?? ''
  if (!isFile(machineFile())) die('delegate trial: no machine scan yet (lean-gate scan)')
  const provider = (scan(['model', model], io.cwd).stdout.split('\n')[0] ?? '').split('\t')[0] ?? ''
  if (provider === '') die(`delegate trial: ${model} is not a usable model on this machine`)
  if (scan(['approved', model], io.cwd).status !== 0) die(`delegate trial: ${model} is not approved (lean-gate scan approve ${model})`)
  let dir
  try {
    dir = slash(mkdtempSync(`${tempBase()}/lean-gate-trial.`))
  } catch {
    die('delegate trial: no temp folder')
  }
  try {
    writeFileSync(`${dir}/brief.md`, scan(['trial-brief'], io.cwd).stdout)
    if (!(await runOn(provider, dir, `${dir}/answer.md`, model, 'read', io))) io.err(`lean-gate: ${model} gave no answer`)
    if (!isFile(`${dir}/answer.md`)) writeFileSync(`${dir}/answer.md`, '')
    return scan(['trial-record', model, `${dir}/answer.md`], io.cwd, 'inherit').status ?? 1
  } finally {
    dropSandbox(dir)
  }
}

// lean-gate delegate <sub> ...: the exit code, with its words on io.
export async function delegateCommand(args, io = consoleIo()) {
  const [sub = '', ...rest] = args
  try {
    switch (sub) {
      case 'config':
        return config(io)
      case 'set':
        return set(rest, io)
      case 'check':
        return check(io)
      case 'pick':
        return pick(io)
      case 'run':
        return await run(rest, io)
      case 'trial':
        return await trial(rest, io)
      default:
        return die("delegate: 'config', 'set <key> <value>', 'check', 'pick', 'run <brief> <output> [read|code|review|free|go] [model]' or 'trial <model>'")
    }
  } catch (error) {
    if (!(error instanceof Die)) throw error
    io.err(`lean-gate: ${error.message}`)
    return 1
  }
}

export async function runDelegate(args) {
  process.exitCode = await delegateCommand(args, consoleIo())
}
