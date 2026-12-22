/* global process, console, setTimeout */
/* eslint-disable security/detect-non-literal-fs-filename, security/detect-object-injection -- security-ok: a test probe run by hand: the paths come from its own command line, the agent may only reach files inside the scratch folder, and the keys are those of the agent's own form */
// F0 Q1: drives the real Claude adapter over ACP and keeps every message, to see which `initialize` capability turns on question cards
// and what the messages look like: a question with options, several answers and free text, a permission request with a diff, a plan
// update, a subagent and a short command. It makes real turns on this PC's account login, so run it with care. It allows only an edit
// inside the folder it is given and the one command it asks for, and refuses everything else.
//   node probe/ask.mjs <scratch folder> <out.jsonl> [words of a model name] [--no-form] [--agent=<words>] [--ask=<prompt>]
// The folder gets a note.txt. --no-form leaves the form elicitation capability out, to see what changes without it. --agent adds words to
// the step that starts a subagent (a gate on this PC may ask for them). --ask sends another prompt instead. The CLAUDE_CODE_ENABLE_* task
// switches are kept in the environment, so they can be tried.
import { spawn } from 'node:child_process'
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import { createInterface } from 'node:readline'

const [dir = '', out = '', ...rest] = process.argv.slice(2)
const form = !rest.includes('--no-form')
const model = rest.find(a => !a.startsWith('--'))
const agentWords = rest.find(a => a.startsWith('--agent='))?.slice(8) ?? ''
const ask = rest.find(a => a.startsWith('--ask='))?.slice(6)
if (dir === '' || out === '') {
  console.error('usage: node probe/ask.mjs <scratch folder> <out.jsonl> [model words] [--no-form] [--agent=<words>] [--ask=<prompt>]')
  process.exit(2)
}
const root = resolve(dir)
mkdirSync(root, { recursive: true })
writeFileSync(join(root, 'note.txt'), 'hello world\nsecond line\n')
writeFileSync(out, '')

const adapter = process.env.ACP_ADAPTER ?? join(process.env.APPDATA ?? join(homedir(), 'AppData/Roaming'), 'npm/node_modules/@agentclientprotocol/claude-agent-acp/dist/index.js')
// As an account chat: no provider key, nothing from a Claude Code this may run under.
const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => /^CLAUDE_CODE_ENABLE_(TASKS|TODO_TOOLS)$/.test(k) || !/^(CLAUDE|ANTHROPIC|MCP_|INIAPP|OPENAI_API|GEMINI_API|GOOGLE_API)/i.test(k)))
const claude = join(homedir(), '.local/bin/claude.exe')
if (existsSync(claude)) env.CLAUDE_CODE_EXECUTABLE = claude

const child = spawn(process.execPath, [adapter], { cwd: root, env, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true })
let errors = ''
child.stderr.on('data', d => (errors = (errors + d).slice(-4000)))
const pending = new Map()
const tools = new Map()
let next = 0
const keep = (side, msg) => appendFileSync(out, `${JSON.stringify({ side, msg })}\n`)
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

function answerForm(params) {
  const content = {}
  for (const [key, schema] of Object.entries(params.requestedSchema?.properties ?? {})) {
    if (schema.oneOf) content[key] = schema.oneOf.at(-1).const
    else if (schema.items?.anyOf) content[key] = schema.items.anyOf.slice(0, 2).map(o => o.const)
    else if (key.endsWith('_custom') && params.requestedSchema.properties[key.slice(0, -7)]?.items) content[key] = 'a short slogan'
  }
  return { action: 'accept', content }
}

function permit(params) {
  const tool = { ...tools.get(params.toolCall?.toolCallId), ...params.toolCall }
  const input = tool.rawInput ?? {}
  const ok = (inside(input.file_path) && tool.kind === 'edit') || input.command === 'echo done'
  const want = ok ? 'allow_once' : 'reject_once'
  const option = params.options.find(o => o.kind === want)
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
  if (msg.method === undefined) {
    const p = pending.get(msg.id)
    if (p === undefined) return
    pending.delete(msg.id)
    return msg.error ? p.no(new Error(JSON.stringify(msg.error))) : p.ok(msg.result)
  }
  if (msg.method === 'session/update') {
    const u = msg.params.update
    if (u.toolCallId) tools.set(u.toolCallId, { ...tools.get(u.toolCallId), ...u })
    return
  }
  if (msg.id === undefined) return
  const reply = result => write({ jsonrpc: '2.0', id: msg.id, result })
  const refuse = (code, message) => write({ jsonrpc: '2.0', id: msg.id, error: { code, message } })
  if (msg.method === 'session/request_permission') return reply(permit(msg.params))
  if (msg.method === 'elicitation/create') return reply(answerForm(msg.params))
  if (msg.method === 'fs/read_text_file') return inside(msg.params.path) ? reply({ content: readFileSync(msg.params.path, 'utf8') }) : refuse(-32602, 'outside')
  if (msg.method === 'fs/write_text_file') {
    if (!inside(msg.params.path)) return refuse(-32602, 'outside')
    writeFileSync(msg.params.path, msg.params.content)
    return reply({})
  }
  refuse(-32601, 'no such method')
})

const PROMPT = `This is a test of a chat window. Do these steps in order, keep every text very short.
1. Use the AskUserQuestion tool once with two questions. First: header "Color", question "Which color?", options "Red" (description "warm") and "Blue" (description "calm"), one answer. Second: header "Extras", question "Which extras?", options "Tagline" and "Border", several answers allowed.
2. Make a task list with your task or todo tool: "Read the note", "Change the greeting", "Report". Then mark the first one completed.
3. In note.txt replace the word hello with goodbye, using the Edit tool.
4. Start one subagent with the Agent tool ${agentWords} with the task: "Read note.txt in this folder and reply with its first word only." Wait for it.
5. Run exactly this command: echo done
6. Reply with the word finished.`

try {
  await call('initialize', { protocolVersion: 1, clientCapabilities: { fs: { readTextFile: true, writeTextFile: true }, subagents: {}, ...(form ? { elicitation: { form: {} } } : {}) } })
  const made = await call('session/new', { cwd: root, mcpServers: [] })
  const sid = made.sessionId
  if (made.modes?.availableModes?.some(m => m.id === 'default')) await call('session/set_mode', { sessionId: sid, modeId: 'default' })
  const option = made.configOptions?.find(o => o.category === 'model' || o.id === 'model')
  const values = option?.options?.flatMap(o => o.options ?? [o]) ?? []
  const pick = model && values.find(v => `${v.value} ${v.name}`.toLowerCase().includes(model.toLowerCase()))
  if (pick) await call('session/set_config_option', { sessionId: sid, configId: option.id, value: pick.value })
  console.log(`modes: ${made.modes?.availableModes?.map(m => m.id).join(' ')}; models offered: ${values.map(v => v.value).join(' ')}; used: ${pick?.value ?? 'the default'}`)
  const done = await Promise.race([call('session/prompt', { sessionId: sid, prompt: [{ type: 'text', text: ask ?? PROMPT }] }), new Promise((_, no) => setTimeout(() => no(new Error('no end of turn in 5 minutes')), 300_000))])
  console.log(`stop: ${done.stopReason}`)
} catch (error) {
  console.error(error.message)
  console.error(errors)
  process.exitCode = 1
} finally {
  child.stdin.end()
  setTimeout(() => child.kill(), 3000).unref()
}
