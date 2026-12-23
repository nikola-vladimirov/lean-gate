// 4.0 P3: `lean-gate runner spec <name> <model> <out> <opencode-cli> [auto] [kind]` prints how one delegated run goes, for
// bin/lib/delegate.sh to execute: line 1 the input mode, line 2 the output mode, line 3 the program, then one argument per line.
// An http helper's spec runs `lean-gate runner http <name> <model>`, which sends stdin to the server and prints the answer;
// a claude helper's runs `lean-gate runner claude <name> <model> <kind>`, which runs Claude Code headless in the job folder.
// `lean-gate runner list` names every helper adapter and where it comes from. The owner's entries come from
// ~/.claude/lean-gate/runners.json only, never from a project folder.
/* global fetch, AbortSignal, setTimeout, clearTimeout */
import * as fs from 'node:fs'
import * as path from 'node:path'
import * as os from 'node:os'
import { fileURLToPath } from 'node:url'
import { spawn } from 'node:child_process'
import * as R from './dist/runners.js'
import { findProgram } from './delegate-cli.mjs'

const read = p => {
  try {
    return fs.readFileSync(p, 'utf8')
  } catch {
    return undefined
  }
}
const cliFile = path.join(path.dirname(fileURLToPath(import.meta.url)), 'cli.mjs')

export function loadRunners() {
  const claudeDir = process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude')
  return R.runnersFrom(read(path.join(claudeDir, 'lean-gate', 'runners.json')))
}

const describe = r => {
  if (r.type === 'http') return `${r.url}${r.key_env ? ` (key from ${r.key_env})` : ''}, ${R.isLocal(r) ? 'local' : 'not local'}`
  // Never the token itself.
  if (r.type === 'claude') return r.base_url === undefined ? 'Claude Code on your Claude login' : `Claude Code on ${r.base_url}${r.key_env ? ` (key from ${r.key_env})` : ''}, ${R.isLocal(r) ? 'local' : 'not local'}`
  return `${r.command} ${r.run.join(' ')} (input ${r.input}, output ${r.output})`
}

const CLAUDE_TIMEOUT_MS = 15 * 60 * 1000

// One headless Claude Code run in the current folder (the job's sandbox): the prompt on stdin, the answer on stdout. True when
// it answered. Errors name the program and exit code only: its stderr and environment may hold the key.
async function claudeAnswer(r, model, kind, prompt) {
  let run
  try {
    run = R.claudeRunFor(r, model, kind, process.env)
  } catch (e) {
    console.error(`lean-gate: ${e instanceof Error ? e.message : 'no key'}, so Claude Code cannot run on it`)
    return false
  }
  // shortcut: Windows uses claude.exe (the native installer's); an npm install's claude.cmd would need a shell, so it is not found.
  // The full path from the PATH folders only: the run's folder is the sandbox, which holds the brief's files, and a Windows
  // lookup that tried the current folder first would start a claude.exe copied in there (Node 24 does not, older ones did).
  const program = findProgram('claude')
  if (program === undefined) {
    console.error('lean-gate: cannot run claude (not found on the PATH)')
    return false
  }
  const child = spawn(program, run.args, { cwd: process.cwd(), env: run.env, shell: false, stdio: ['pipe', 'pipe', 'ignore'], windowsHide: true })
  const result = await new Promise(resolve => {
    let out = ''
    const timer = setTimeout(() => child.kill(), CLAUDE_TIMEOUT_MS)
    child.stdout.setEncoding('utf8').on('data', d => { out += d })
    child.stdin.on('error', () => {})
    child.on('error', err => {
      clearTimeout(timer)
      console.error(`lean-gate: cannot run ${program} (${err.code ?? 'error'})`)
      resolve({ code: -1, out: '' })
    })
    child.on('close', code => {
      clearTimeout(timer)
      resolve({ code, out })
    })
    child.stdin.end(`The files named in the brief are in the current folder. Work only inside the current folder.\n\n${prompt}`)
  })
  if (result.code === 0 && result.out.trim() !== '') {
    process.stdout.write(result.out.endsWith('\n') ? result.out : `${result.out}\n`)
    return true
  }
  if (result.code !== -1) console.error(`lean-gate: Claude Code ${result.code === null ? 'timed out' : `stopped with exit ${result.code}`} and gave no answer`)
  return false
}

// The answer of an OpenAI-compatible server to one prompt, or undefined after saying why not.
export async function httpAnswer(r, model, prompt, timeoutMs = 600000) {
  const key = r.key_env ? process.env[r.key_env] : undefined
  if (r.key_env && !key) {
    console.error(`lean-gate: ${r.key_env} is not set, so the helper at ${r.url} cannot be reached`)
    return undefined
  }
  try {
    const res = await fetch(`${r.url.replace(/\/+$/, '')}/chat/completions`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(key ? { authorization: `Bearer ${key}` } : {}) },
      body: JSON.stringify({ model: R.bareModel(model), messages: [{ role: 'user', content: prompt }] }),
      signal: AbortSignal.timeout(timeoutMs),
    })
    if (!res.ok) {
      console.error(`lean-gate: ${r.url} answered HTTP ${res.status}`)
      return undefined
    }
    const j = await res.json()
    const text = j?.choices?.[0]?.message?.content
    return typeof text === 'string' ? text : undefined
  } catch (e) {
    console.error(`lean-gate: ${r.url} not reached (${e instanceof Error ? e.message : 'error'})`)
    return undefined
  }
}

export async function runRunner(args) {
  const { runners, problems } = loadRunners()
  for (const p of problems) console.error(`lean-gate: ${p}`)
  if (args[0] === 'list') {
    for (const [name, r] of Object.entries(runners)) console.log(`${name}: ${describe(r)}${R.BUILTIN_RUNNERS[name] === r ? ', built in' : ', runners.json'}`)
    return
  }
  const pick = name => (Object.hasOwn(runners, name) ? runners[name] : undefined)
  if (args[0] === 'http' && args.length === 3) {
    const r = pick(args[1])
    if (r?.type !== 'http') {
      process.exitCode = 1
      return
    }
    const answer = await httpAnswer(r, args[2], fs.readFileSync(0, 'utf8'))
    if (answer === undefined) process.exitCode = 1
    else process.stdout.write(`${answer}\n`)
    return
  }
  if (args[0] === 'claude' && args.length === 4) {
    const r = pick(args[1])
    if (r?.type !== 'claude' || !(await claudeAnswer(r, args[2], args[3], fs.readFileSync(0, 'utf8')))) process.exitCode = 1
    return
  }
  if (args[0] !== 'spec' || args.length < 5) {
    console.error('lean-gate runner spec <name> <model> <out> <opencode-cli> [auto] [kind] | lean-gate runner list')
    process.exitCode = 2
    return
  }
  const [, name, model, out, opencodeCli, auto, kind] = args
  const r = pick(name)
  if (r === undefined) {
    process.exitCode = 1
    return
  }
  const { program, args: argv } = r.type === 'http'
    ? { program: process.execPath, args: [cliFile, 'runner', 'http', name, model] }
    : r.type === 'claude'
      ? { program: process.execPath, args: [cliFile, 'runner', 'claude', name, model, kind || 'read'] }
      : R.argvFor(r, { model, out, auto: auto === '1', opencodeCli })
  // A claude run reads brief.md on stdin and opens the copied files itself; an http server gets them inline.
  const input = r.type === 'http' ? 'inline' : r.type === 'claude' ? 'stdin' : r.input
  const output = r.type === 'http' || r.type === 'claude' ? 'text' : r.output
  if (program === '' || [program, ...argv].some(a => /[\r\n]/.test(a))) {
    process.exitCode = 1
    return
  }
  process.stdout.write([input, output, program, ...argv].join('\n') + '\n')
}
