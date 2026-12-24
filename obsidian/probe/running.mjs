/* global process, console, setTimeout */
/* eslint-disable security/detect-non-literal-fs-filename, security/detect-unsafe-regex -- security-ok: a test probe run by hand: the paths come from its own command line, the agent may only reach files inside the scratch folder, and the one pattern is bounded */
// G7: drives the real Claude adapter over ACP as chat.ts does, with a stand-in long command, and keeps every message: how background
// commands and agents are told, stopped and replayed. It makes real turns on this PC's account login, so run it with care. It allows
// only the stand-in command and refuses everything else.
//   node probe/running.mjs <scratch folder> <out.jsonl> [main|orphan|askstop|replay <session id>]
// main: two background commands (one fails) and two agents, one of them stopped by session/cancel with its own session id. orphan: a
// command still running when the adapter's input ends. askstop: the agent is asked to stop its command. replay: session/load.
import { spawn } from 'node:child_process'
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import { createInterface } from 'node:readline'

const [dir = '', out = '', scenario = 'main', session = ''] = process.argv.slice(2)
if (dir === '' || out === '') {
  console.error('usage: node probe/running.mjs <scratch folder> <out.jsonl> [main|orphan|askstop|replay <session id>]')
  process.exit(2)
}
const root = resolve(dir)
mkdirSync(root, { recursive: true })
writeFileSync(
  join(root, 'wait.mjs'),
  "const [s = '5', code = '0'] = process.argv.slice(2)\nconsole.log(`waiting ${s} s`)\nsetTimeout(() => { console.log(`done with code ${code}`); process.exit(Number(code)) }, Number(s) * 1000)\n",
)
writeFileSync(out, '')
const keep = (side, msg) => appendFileSync(out, `${JSON.stringify({ side, msg })}\n`)

const adapter = process.env.ACP_ADAPTER ?? join(process.env.APPDATA ?? join(homedir(), 'AppData/Roaming'), 'npm/node_modules/@agentclientprotocol/claude-agent-acp/dist/index.js')
// As an account chat: no provider key, nothing from a Claude Code this may run under.
const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(CLAUDE|ANTHROPIC|MCP_|INIAPP|OPENAI_API|GEMINI_API|GOOGLE_API)/i.test(k)))
const claude = join(homedir(), '.local/bin/claude.exe')
if (existsSync(claude)) env.CLAUDE_CODE_EXECUTABLE = claude

const META = {
  claudeCode: {
    options: { env: { CLAUDE_CODE_ENABLE_TASKS: '1', CLAUDE_CODE_ENABLE_TODO_TOOLS: '1' } },
    emitRawSDKMessages: ['init', 'task_started', 'task_updated', 'task_notification', 'task_progress', 'background_tasks_changed'].map(subtype => ({ type: 'system', subtype })),
  },
}

const child = spawn(process.execPath, [adapter], { cwd: root, env, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true })
let errors = ''
child.stderr.on('data', d => (errors = (errors + d).slice(-4000)))
const pending = new Map()
const tools = new Map()
const tasks = new Map() // task id -> its end, once it has one
const agents = new Map() // child session id -> state
let next = 0
const write = msg => {
  keep('us', msg)
  child.stdin.write(`${JSON.stringify(msg)}\n`)
}
const call = (method, params) =>
  new Promise((ok, no) => {
    const id = ++next
    pending.set(id, { ok, no })
    write({ jsonrpc: '2.0', id, method, params })
  })
const inside = p => typeof p === 'string' && resolve(p).toLowerCase().startsWith(`${root.toLowerCase()}\\`)

// Only the stand-in command, as written.
function permit(params) {
  const tool = { ...tools.get(params.toolCall?.toolCallId), ...params.toolCall }
  const ok = /^node wait\.mjs \d{1,3} \d( [a-z0-9]{1,12})?$/.test(String(tool.rawInput?.command ?? '').trim())
  const option = params.options.find(o => o.kind === (ok ? 'allow_once' : 'reject_once'))
  return option ? { outcome: { outcome: 'selected', optionId: option.optionId } } : { outcome: { outcome: 'cancelled' } }
}

createInterface({ input: child.stdout }).on('line', line => {
  let msg
  try {
    msg = JSON.parse(line)
  } catch {
    return
  }
  keep('agent', msg)
  if (msg.method === '_claude/sdkMessage') {
    const m = msg.params.message
    if (m.subtype === 'task_started') tasks.set(m.task_id, undefined)
    if (m.subtype === 'task_notification') tasks.set(m.task_id, m.status)
    console.log(`  ${m.subtype} ${m.task_id ?? ''} ${m.status ?? m.patch?.status ?? ''}`)
  }
  if (msg.method === 'session/update') {
    const u = msg.params.update
    if (u.toolCallId) tools.set(u.toolCallId, { ...tools.get(u.toolCallId), ...u })
    if (u.sessionUpdate === 'subagent_update') {
      agents.set(u.sessionId, u.state?.state ?? agents.get(u.sessionId))
      console.log(`  subagent_update ${u.sessionId} ${JSON.stringify(u.state ?? {})}`)
    }
  }
  if (msg.method === undefined) {
    const p = pending.get(msg.id)
    pending.delete(msg.id)
    return p === undefined ? undefined : msg.error ? p.no(new Error(JSON.stringify(msg.error))) : p.ok(msg.result)
  }
  if (msg.id === undefined) return
  const reply = result => write({ jsonrpc: '2.0', id: msg.id, result })
  const refuse = (code, message) => write({ jsonrpc: '2.0', id: msg.id, error: { code, message } })
  if (msg.method === 'session/request_permission') return reply(permit(msg.params))
  if (msg.method === 'fs/read_text_file') return inside(msg.params.path) ? reply({ content: readFileSync(msg.params.path, 'utf8') }) : refuse(-32602, 'outside')
  refuse(-32601, 'no such method')
})

const sleep = ms => new Promise(ok => setTimeout(ok, ms))
const prompt = (sid, text) => Promise.race([call('session/prompt', { sessionId: sid, prompt: [{ type: 'text', text }] }), sleep(240_000).then(() => Promise.reject(new Error('no end of turn')))])
const run = (seconds, code, tag) => `the Bash tool with run_in_background true and the command: node wait.mjs ${seconds} ${code} ${tag}`
const agent = (description, seconds, tag) =>
  `Start one subagent with the Agent tool, run_in_background true, description "${description}", prompt "Use the Bash tool, not in the background, with the command: node wait.mjs ${seconds} 0 ${tag}  Then reply with the word done."`

try {
  await call('initialize', { protocolVersion: 1, clientCapabilities: { fs: { readTextFile: true, writeTextFile: true }, subagents: {}, elicitation: { form: {} } } })
  if (scenario === 'replay') {
    await call('session/load', { sessionId: session, cwd: root, mcpServers: [], _meta: META })
    await sleep(6000)
  } else {
    const made = await call('session/new', { cwd: root, mcpServers: [], _meta: META })
    const sid = made.sessionId
    console.log(`session ${sid}`)
    if (made.modes?.availableModes?.some(m => m.id === 'default')) await call('session/set_mode', { sessionId: sid, modeId: 'default' })
    if (scenario === 'orphan') {
      await prompt(sid, `Use ${run(15, 0, 'orphan')}  Then reply with the word started and end your turn.`)
    } else if (scenario === 'askstop') {
      await prompt(sid, `Use ${run(90, 0, 'askstop')}  Then reply with the word started and end your turn.`)
      await sleep(1000)
      await prompt(sid, 'Stop the background command you started.')
    } else {
      await prompt(
        sid,
        `This is a test of a chat window's list of background work. Do exactly this and keep every text very short.\n1. Use ${run(25, 0, 'bgok')}\n2. Use ${run(8, 1, 'bgfail')}\n3. ${agent('slow reply', 20, 'sub1')}\n4. ${agent('stop me', 90, 'sub2')}\n5. Reply with the word started and end your turn. Do not wait and do not check on them.\nWhen you are later told that one of them finished or failed, reply with only the word ok and do nothing else.`,
      )
      await sleep(4000)
      // One agent alone, by its own session id, as the protocol's subagent form offers it.
      const last = [...agents].filter(([, state]) => state === 'running').at(-1)
      if (last) write({ jsonrpc: '2.0', method: 'session/cancel', params: { sessionId: last[0] } })
      const until = Date.now() + 100_000
      while (Date.now() < until && [...tasks.values()].includes(undefined)) await sleep(1000)
      await sleep(5000)
    }
  }
} catch (error) {
  console.error(error.message)
  console.error(errors.slice(-1500))
  process.exitCode = 1
} finally {
  child.stdin.end()
  setTimeout(() => child.kill(), 3000).unref()
}
