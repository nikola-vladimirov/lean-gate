// 5.0 F2 (E4): `lean-gate request add|list|show|approve|decline`. Claude files what only the owner may decide, as a file in
// <vault>/_lean/requests/ (core/request.ts is the format); the owner answers it on Home in Obsidian or in a terminal, and the
// gate keeps approve and decline from Claude. An approved command runs here, with no shell.
/* eslint-disable security/detect-non-literal-fs-filename -- security-ok: the request files of the owner's vault and lean-gate's own pending folder; ids are checked before they name a file */
import * as fs from 'node:fs'
import * as path from 'node:path'
import { createHash } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import * as Q from './dist/request.js'
import * as V from './dist/vault.js'
import { secretKind } from './dist/rules.js'
import { findVault, obsidianAbove } from './vault-cli.mjs'
import { claudeDir, editFile, findBash, pluginRoot, slash } from './shell-helpers.mjs'

// The plugin waits half an hour for an approval; the command gets a little less, so its answer is still written.
const RUN_MS = 25 * 60_000

const USAGE = [
  'lean-gate request add "<title>" [--why "<text>"] [-- <lean-gate|git|gh> <args...>]   ask the owner; prints the id',
  'lean-gate request list [--all] [--json]                                             what waits (or all), newest first',
  'lean-gate request show <id>                                                         one request and its hash',
  'lean-gate request approve <id> --seen <hash>                                        the owner: run it as it was shown',
  'lean-gate request decline <id> [--why "<text>"]                                     the owner: say no',
]

class Refusal extends Error {}
const refuse = message => {
  throw new Refusal(message)
}
const usage = () => {
  for (const line of USAGE) console.error(line)
  process.exitCode = 2
}

const isDir = p => {
  try {
    return fs.statSync(p).isDirectory()
  } catch {
    return false
  }
}
const read = file => {
  try {
    return fs.readFileSync(file, 'utf8')
  } catch {
    return undefined
  }
}
const hash = text => createHash('sha256').update(text, 'utf8').digest('hex')
const sessionId = v => String(v ?? '').replace(/[^A-Za-z0-9-]/g, '')
const folder = vault => `${vault}/${V.LEAN_DIR}/requests`
const oneLine = s => s.replace(/[\s\u0000-\u001f\u007f-\u009f]+/g, ' ').trim() // eslint-disable-line no-control-regex -- kept off the screen
const nowStamp = () => new Date().toISOString().replace(/\.\d+Z$/, 'Z')

// The vault of `dir`: its _lean/ (or the vault lean-gate.json names); for a new request else the nearest Obsidian vault
// outside every repo.
const vaultOf = (dir, create) => findVault(dir) ?? (create ? obsidianAbove(dir) : undefined)

// The request of an id, from the vault of this folder.
function requestFile(id) {
  if (!Q.isRequestId(id)) refuse(`not a request id: ${oneLine(id).slice(0, 80)}`)
  const vault = vaultOf(process.cwd(), false)
  if (vault === undefined) refuse('there is no vault with requests here (run it in the vault)')
  const file = `${folder(vault)}/${id}.md`
  if (read(file) === undefined) refuse(`there is no request ${id} in ${folder(vault)}`)
  return file
}

// Every request of the vault, newest first; a file that is no request, or is not named for its id, is left out.
function all(vault) {
  const dir = folder(vault)
  if (!isDir(dir)) return []
  const out = []
  for (const name of fs.readdirSync(dir)) {
    if (!name.endsWith('.md')) continue
    const text = read(`${dir}/${name}`)
    const request = text === undefined ? undefined : Q.parseRequest(text)
    if (request !== undefined && name === `${request.id}.md`) out.push({ ...request, seen: hash(text) })
  }
  return out.sort((a, b) => b.asked.localeCompare(a.asked) || b.id.localeCompare(a.id))
}

function add(args) {
  const split = args.indexOf('--')
  const words = split < 0 ? args : args.slice(0, split)
  const run = split < 0 ? [] : args.slice(split + 1)
  let title
  let why = ''
  for (let i = 0; i < words.length; i++) {
    if (words[i] === '--why' && i + 1 < words.length) why = words[++i]
    else if (title === undefined && !words[i].startsWith('--')) title = words[i]
    else return usage()
  }
  if (title === undefined || (split >= 0 && run.length === 0)) return usage()
  const problem = Q.textProblem(title, why) ?? Q.runProblem(run)
  if (problem !== undefined) refuse(problem)
  const cwd = slash(process.cwd())
  const vault = vaultOf(cwd, true)
  if (vault === undefined) refuse('there is no vault here: no _lean/ or .obsidian/ folder above this one, outside every git repo')
  fs.mkdirSync(folder(vault), { recursive: true })
  const now = new Date()
  const base = Q.requestId(title, now)
  for (let n = 1; n < 100; n++) {
    const id = n === 1 ? base : `${base}-${n}`
    const text = Q.newRequest({ id, title: title.trim(), why, run, from: cwd, session: sessionId(process.env.CLAUDE_CODE_SESSION_ID), asked: now.toISOString().replace(/\.\d+Z$/, 'Z') })
    try {
      fs.writeFileSync(`${folder(vault)}/${id}.md`, text, { flag: 'wx' })
    } catch (error) {
      if (error.code === 'EEXIST') continue
      throw error
    }
    console.log(id)
    console.error('filed: the owner answers it on Home in Obsidian; go on with other work')
    return
  }
  refuse('too many requests with this title in one second')
}

function list(args) {
  if (args.some(a => a !== '--all' && a !== '--json')) return usage()
  const vault = vaultOf(process.cwd(), false)
  const requests = vault === undefined ? [] : all(vault)
  const shown = args.includes('--all') ? requests : requests.filter(r => r.status === 'waiting' || r.status === 'running')
  if (args.includes('--json')) {
    console.log(JSON.stringify(shown))
    return
  }
  if (shown.length === 0) console.log(args.includes('--all') ? 'no requests' : 'nothing waits for an answer (--all shows the answered ones)')
  for (const r of shown) console.log(`${r.status.padEnd(8)} ${r.id}  ${oneLine(r.title)}`)
}

function show(args) {
  if (args.length !== 1) return usage()
  const text = read(requestFile(args[0]))
  console.log(text.trimEnd())
  console.log(`\nhash: ${hash(text)}`)
}

// One answer at a time: an exclusive lock file beside the request; one left by a process that died is taken after a minute.
function locked(file, action) {
  const lock = `${file}.lock`
  let fd
  try {
    fd = fs.openSync(lock, 'wx')
  } catch (error) {
    if (error.code !== 'EEXIST') throw error
    let old = 0
    try {
      old = Date.now() - fs.statSync(lock).mtimeMs
    } catch {
      // released meanwhile
    }
    if (old < 60_000) refuse('this request is being answered right now')
    fs.rmSync(lock, { force: true })
    fd = fs.openSync(lock, 'wx')
  }
  try {
    return action()
  } finally {
    fs.closeSync(fd)
    fs.rmSync(lock, { force: true })
  }
}

// The answer in the file and, for the session that asked, in the pending folder the prompt hook reads.
function answer(file, result) {
  let request
  editFile(file, text => {
    const next = Q.answered(text, result)
    request = Q.parseRequest(next)
    return next
  })
  const session = sessionId(request?.session)
  if (request === undefined || session === '') return
  const pending = `${claudeDir()}/lean-gate/pending`
  fs.mkdirSync(pending, { recursive: true })
  fs.writeFileSync(`${pending}/${session}.request-${request.id}.txt`, `${Q.answerLine(request)}\n`)
}

// lean-gate runs as this checkout's own code, never by PATH: the names bin/lean-gate maps, the rest straight to core/cli.mjs.
// The bash-only commands go through bin/lean-gate.
function leanCommand(args) {
  const [first, ...rest] = args
  if (first === 'selftest' || first === 'vendor' || first === 'core') {
    const bash = findBash()
    if (bash === undefined) refuse('bash is needed to run this command')
    return [bash, [`${pluginRoot}/bin/lean-gate`, ...args]]
  }
  const renamed = { board: ['board-cmd'], memory: ['memory-cmd'], tokens: ['tokens-cmd'], status: ['project', 'status'] }
  const mapped = Object.hasOwn(renamed, first ?? '') ? [...renamed[first], ...rest] : first === 'map' && rest[0] === 'predict' ? ['predict', ...rest.slice(1)] : first === 'cost' ? ['cost', rest[0] ?? '.'] : args
  return [process.execPath, [`${pluginRoot}/core/cli.mjs`, ...mapped]]
}

// git or gh by its full path, from the absolute folders of the PATH only, so one in the run folder is never run.
function program(name) {
  const file = process.platform === 'win32' ? `${name}.exe` : name
  return (process.env.PATH ?? '')
    .split(path.delimiter)
    .filter(dir => path.isAbsolute(dir))
    .map(dir => path.join(dir, file))
    .find(p => fs.existsSync(p) && !isDir(p))
}

// Runs the command of a request: the list goes to the program as it is, with no input to answer and no shell.
function execute(run, cwd) {
  const [name, ...args] = run
  const [command, argv] = name === 'lean-gate' ? leanCommand(args) : [program(name), args]
  if (command === undefined) return { exit: 127, output: `${name} is not on the PATH` }
  const done = spawnSync(command, argv, {
    cwd,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    shell: false,
    windowsHide: true,
    timeout: RUN_MS,
    maxBuffer: 64 * 1024 * 1024,
    env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GH_PROMPT_DISABLED: '1' },
  })
  const output = `${done.stdout ?? ''}${done.stderr ?? ''}`
  if (done.error !== undefined) return { exit: done.error.code === 'ETIMEDOUT' ? 124 : 126, output: `${output}\n${done.error.message}` }
  return { exit: done.status ?? 1, output }
}

function approve(args) {
  const [id, flag, seen] = args
  if (args.length !== 3 || flag !== '--seen') return usage()
  const file = requestFile(id)
  const request = locked(file, () => {
    const text = read(file) ?? ''
    if (hash(text) !== seen) refuse('the request changed since you read it: read it again, then approve it')
    const r = Q.parseRequest(text)
    if (r === undefined) refuse('this file is not a request lean-gate can read')
    if (r.status !== 'waiting') refuse(`this request is ${r.status} already`)
    const problem = Q.runProblem(r.run)
    if (problem !== undefined) refuse(problem)
    if (r.run.length > 0 && !isDir(r.from)) refuse(`its folder is gone: ${oneLine(r.from)}`)
    // Running first, so a second approval finds nothing to do.
    editFile(file, t => Q.running(t))
    return r
  })
  if (request.run.length === 0) {
    answer(file, { status: 'approved', answered: nowStamp(), answer: '' })
    console.log(`approved: ${oneLine(request.title)}`)
    return
  }
  let result
  try {
    result = execute(request.run, request.from)
  } catch (error) {
    result = { exit: 126, output: error.message }
  }
  const secret = secretKind(result.output)
  const output = secret === undefined ? result.output : `(the output held what looks like ${secret} and is not kept)`
  answer(file, { status: result.exit === 0 ? 'approved' : 'failed', answered: nowStamp(), exit: result.exit, answer: output, output: true })
  console.log(`approved: ${oneLine(request.title)}; the command ended with exit ${result.exit}`)
  const tail = output.trim().split('\n').slice(-20).join('\n')
  if (tail !== '') console.log(tail)
  if (result.exit !== 0) process.exitCode = 1
}

function decline(args) {
  const [id, flag, why] = args
  if (args.length !== 1 && !(args.length === 3 && flag === '--why')) return usage()
  const words = why ?? ''
  if (secretKind(words) !== undefined) refuse('the reason holds what looks like a secret: say it without it')
  const file = requestFile(id)
  locked(file, () => {
    const r = Q.parseRequest(read(file) ?? '')
    if (r === undefined) refuse('this file is not a request lean-gate can read')
    // The run was cut off (the computer went down, say): past its time limit nothing will ever answer it, so this ends it.
    const cut = r.status === 'running' && Date.now() - fs.statSync(file).mtimeMs > RUN_MS + 60_000
    if (r.status === 'running' && !cut) refuse('this request is running: wait for its answer')
    if (r.status !== 'waiting' && !cut) refuse(`this request is ${r.status} already`)
    answer(file, cut ? { status: 'failed', answered: nowStamp(), answer: `${words}\nThe command was cut off: check what it did.`.trim() } : { status: 'declined', answered: nowStamp(), answer: words })
    console.log(cut ? `ended: ${id} (its command was cut off: check what it did)` : `declined: ${id}`)
  })
}

export function runRequest(args) {
  const [command, ...rest] = args
  const commands = { add, list, show, approve, decline }
  if (!Object.hasOwn(commands, command ?? '')) return usage()
  try {
    commands[command](rest)
  } catch (error) {
    if (!(error instanceof Refusal)) throw error
    console.error(`lean-gate request: ${error.message}`)
    process.exitCode = 1
  }
}
