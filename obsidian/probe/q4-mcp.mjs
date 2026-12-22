/* global process, console, setTimeout, clearTimeout, Buffer */
// Q4: does the Claude adapter take a local HTTP MCP server with a header token per session, and how long does its client wait?
// A tiny server, two sessions with their own token, one short turn on the account pool (no key variables, no user settings).
//   node probe/q4-mcp.mjs [seconds the slow tools take, default 70] [scratch folder]
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync } from 'node:fs'
import { createServer } from 'node:http'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { Readable, Writable } from 'node:stream'
import { PROTOCOL_VERSION, client, methods, ndJsonStream } from '@agentclientprotocol/sdk/unstable'

const SLOW = Number(process.argv[2] ?? 70)
const cwd = process.argv[3] ?? 'E:/Claude Sessions/.claude-tmp/5.0/E/q4'
mkdirSync(cwd, { recursive: true })
const began = Date.now()
const at = () => `${((Date.now() - began) / 1000).toFixed(1)}s`
const log = []
const tokens = { 'Bearer token-a': 'session A', 'Bearer token-b': 'session B' }
const TOOLS = [
  { name: 'whoami', description: 'Says which chat this is.', inputSchema: { type: 'object', properties: {} } },
  { name: 'slow_json', description: 'Answers after some seconds, as one JSON body.', inputSchema: { type: 'object', properties: {} } },
  { name: 'slow_sse', description: 'Answers after some seconds, as an event stream opened at once.', inputSchema: { type: 'object', properties: {} } },
]

const server = createServer((req, res) => {
  const chunks = []
  req.on('data', c => chunks.push(c))
  req.on('end', () => {
    const who = tokens[req.headers.authorization ?? ''] ?? 'no token'
    let msg
    try {
      msg = JSON.parse(Buffer.concat(chunks).toString('utf8') || 'null')
    } catch {
      msg = 'not json'
    }
    const note = { at: at(), who, http: req.method, method: msg?.method, accept: req.headers.accept, origin: req.headers.origin, host: req.headers.host, version: req.headers['mcp-protocol-version'], protocol: msg?.params?.protocolVersion, tool: msg?.params?.name }
    log.push(note)
    res.on('close', () => {
      if (!res.writableFinished) log.push({ at: at(), who, closedByClient: msg?.method, tool: msg?.params?.name })
    })
    const json = (status, body) => {
      res.writeHead(status, { 'content-type': 'application/json' })
      res.end(body === undefined ? '' : JSON.stringify(body))
    }
    if (who === 'no token') return json(401)
    if (req.method !== 'POST') return json(405)
    if (msg?.id === undefined) return json(202)
    const ok = result => json(200, { jsonrpc: '2.0', id: msg.id, result })
    const text = t => ({ content: [{ type: 'text', text: t }] })
    if (msg.method === 'initialize') return ok({ protocolVersion: msg.params.protocolVersion, capabilities: { tools: {} }, serverInfo: { name: 'probe', version: '1' } })
    if (msg.method === 'ping') return ok({})
    if (msg.method === 'tools/list') return ok({ tools: TOOLS })
    if (msg.method === 'tools/call' && msg.params.name === 'whoami') return ok(text(who))
    if (msg.method === 'tools/call' && msg.params.name === 'slow_json') return void setTimeout(() => ok(text(`json after ${SLOW} s`)), SLOW * 1000)
    if (msg.method === 'tools/call' && msg.params.name === 'slow_sse') {
      res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store' })
      res.flushHeaders()
      return void setTimeout(() => res.end(`event: message\ndata: ${JSON.stringify({ jsonrpc: '2.0', id: msg.id, result: text(`sse after ${SLOW} s`) })}\n\n`), SLOW * 1000)
    }
    json(200, { jsonrpc: '2.0', id: msg.id, error: { code: -32601, message: 'no such method' } })
  })
})
await new Promise(ok => server.listen(0, '127.0.0.1', ok))
const url = `http://127.0.0.1:${server.address().port}/mcp`

// The adapter's program, as the plugin starts it: node with its script, never a shell.
const npm = join(process.env.APPDATA ?? join(homedir(), 'AppData/Roaming'), 'npm')
const script = join(npm, 'node_modules/@agentclientprotocol/claude-agent-acp/dist/index.js')
const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(CLAUDE|ANTHROPIC_|OPENAI_|CODEX_|GEMINI_|GOOGLE_API|MISTRAL_|XAI_|OPENROUTER_|DEEPSEEK_|GROQ_)/i.test(k)))
const exe = join(homedir(), '.local/bin/claude.exe')
if (existsSync(exe)) env.CLAUDE_CODE_EXECUTABLE = exe
const child = spawn(process.execPath, [script], { cwd, env, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true })
let stderr = ''
child.stderr.on('data', d => (stderr = (stderr + d).slice(-3000)))

const said = []
const asked = []
const app = client({ name: 'lean-gate-probe' })
  .onNotification(methods.client.session.update, ({ params }) => {
    const u = params.update
    if (u.sessionUpdate === 'agent_message_chunk' && u.content?.type === 'text') said.push(u.content.text)
    if (u.sessionUpdate === 'tool_call' || u.sessionUpdate === 'tool_call_update') if (u.status === 'completed' || u.status === 'failed') log.push({ at: at(), toolUpdate: u.status, title: u.title, content: JSON.stringify(u.content ?? u.rawOutput ?? '').slice(0, 300) })
  })
  .onRequest(methods.client.session.requestPermission, ({ params }) => {
    asked.push(params.toolCall?.title)
    const yes = params.options.find(o => o.kind === 'allow_once') ?? params.options[0]
    return { outcome: { outcome: 'selected', optionId: yes.optionId } }
  })
const conn = app.connect(ndJsonStream(Writable.toWeb(child.stdin), Readable.toWeb(child.stdout)))
const stop = setTimeout(() => {
  console.log(JSON.stringify({ gaveUp: at(), log, said: said.join(''), stderr }, null, 1))
  child.kill()
  process.exit(1)
}, (SLOW * 2 + 120) * 1000)
try {
  const init = await conn.agent.request(methods.agent.initialize, { protocolVersion: PROTOCOL_VERSION, clientCapabilities: {} })
  const meta = { claudeCode: { options: { settingSources: [] } } }
  const spec = token => ({ type: 'http', name: 'obsidian', url, headers: [{ name: 'Authorization', value: `Bearer ${token}` }] })
  const a = await conn.agent.request(methods.agent.session.new, { cwd, mcpServers: [spec('token-a')], _meta: meta })
  // A third argument "mode": only say which permission mode a session starts in (no turn, no cost).
  if (process.argv[4] === 'mode') {
    console.log(JSON.stringify({ adapter: init.agentInfo?.version, startMode: a.modes?.currentModeId, modes: a.modes?.availableModes?.map(m => m.id) }))
    clearTimeout(stop)
    child.kill()
    server.close()
    process.exit(0)
  }
  const b = await conn.agent.request(methods.agent.session.new, { cwd, mcpServers: [spec('token-b')], _meta: meta })
  const prompt = 'Call these tools of the obsidian server one after another, once each, in this order: whoami, slow_json, slow_sse. Then reply with exactly three lines: the text each call returned, or its error. Do not retry a failed call.'
  const turn = await conn.agent.request(methods.agent.session.prompt, { sessionId: a.sessionId, prompt: [{ type: 'text', text: prompt }] })
  console.log(JSON.stringify({ adapter: init.agentInfo?.version, mcpCapabilities: init.agentCapabilities?.mcpCapabilities, sessions: [a.sessionId !== '', b.sessionId !== ''], stop: turn.stopReason, asked, said: said.join(''), log }, null, 1))
} catch (error) {
  console.log(JSON.stringify({ failed: error.message, data: error.data, log, stderr }, null, 1))
} finally {
  clearTimeout(stop)
  child.kill()
  server.close()
}
