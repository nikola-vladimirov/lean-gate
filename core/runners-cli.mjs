// 4.0 P3: `lean-gate runner spec <name> <model> <out> <opencode-cli> [auto]` prints how one delegated run goes, for
// bin/lib/delegate.sh to execute: line 1 the input mode, line 2 the output mode, line 3 the program, then one argument per line.
// An http helper's spec runs `lean-gate runner http <name> <model>`, which sends stdin to the server and prints the answer.
// `lean-gate runner list` names every helper adapter and where it comes from. The owner's entries come from
// ~/.claude/lean-gate/runners.json only, never from a project folder.
/* global fetch, AbortSignal */
import * as fs from 'node:fs'
import * as path from 'node:path'
import * as os from 'node:os'
import { fileURLToPath } from 'node:url'
import * as R from './dist/runners.js'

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

const describe = r => (r.type === 'http' ? `${r.url}${r.key_env ? ` (key from ${r.key_env})` : ''}, ${R.isLocal(r) ? 'local' : 'not local'}` : `${r.command} ${r.run.join(' ')} (input ${r.input}, output ${r.output})`)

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
  if (args[0] !== 'spec' || args.length < 5) {
    console.error('lean-gate runner spec <name> <model> <out> <opencode-cli> [auto] | lean-gate runner list')
    process.exitCode = 2
    return
  }
  const [, name, model, out, opencodeCli, auto] = args
  const r = pick(name)
  if (r === undefined) {
    process.exitCode = 1
    return
  }
  const { program, args: argv } = r.type === 'http'
    ? { program: process.execPath, args: [cliFile, 'runner', 'http', name, model] }
    : R.argvFor(r, { model, out, auto: auto === '1', opencodeCli })
  const input = r.type === 'http' ? 'inline' : r.input
  const output = r.type === 'http' ? 'text' : r.output
  if (program === '' || [program, ...argv].some(a => /[\r\n]/.test(a))) {
    process.exitCode = 1
    return
  }
  process.stdout.write([input, output, program, ...argv].join('\n') + '\n')
}
