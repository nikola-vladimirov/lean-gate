/* global process, console, fetch, setTimeout */
// A stand-in chat agent for measuring how late a card is seen (G10, probe/g10.mjs). It speaks ACP on stdin and stdout.
// The prompt says what it does:
//   history <n>   n messages of Markdown and n tool rows, so the chat is long
//   stream <n>    n times: text streams, a permission is asked, text goes on while the owner answers
//   confirm <n>   the same, but the card is asked for by the obsidian tool server (run_in_terminal, never allowed to run)
// Every ask carries the time it was sent, so the time it spent on the way is known.
import { createInterface } from 'node:readline'

const SESSION = 'g10'
const send = m => process.stdout.write(`${JSON.stringify({ jsonrpc: '2.0', ...m })}\n`)
const update = u => send({ method: 'session/update', params: { sessionId: SESSION, update: u } })
const say = (messageId, text) => update({ sessionUpdate: 'agent_message_chunk', messageId, content: { type: 'text', text } })
const sleep = ms => new Promise(r => setTimeout(r, ms))
const waiting = new Map()
let tools
let seq = 0
let stopped = false
const request = (method, params) =>
  new Promise(ok => {
    const id = `g10-${++seq}`
    waiting.set(id, ok)
    send({ id, method, params })
  })

const para = i =>
  `Step ${i}: looking at **the code** in \`conversation.ts\` and the files around it, then what calls it.\n\n- first finding ${i}\n- second finding ${i}\n\n\`\`\`ts\nconst x${i} = ${i}\nfunction f${i}() { return x${i} * 2 }\n\`\`\`\n\nThen the next thing happens, and it is written down.\n\n`

const row = (id, title, kind, status, text) =>
  update({ sessionUpdate: 'tool_call', toolCallId: id, title, kind, status, content: [{ type: 'content', content: { type: 'text', text } }] })

async function history(n) {
  for (let i = 0; i < n; i++) {
    say(`h${i}`, para(i))
    row(`ht${i}`, `Read file ${i}.ts`, 'read', 'completed', `line one of ${i}\nline two of ${i}\n`)
    if (i % 10 === 9) await sleep(5)
  }
}

// Text every 15 ms with a tool row now and then, until `until` says stop.
async function flow(round, until) {
  for (let k = 0; !until(k) && !stopped; k++) {
    say(`s${round}`, k % 25 === 24 ? '\n\n```sh\nnpm test\n```\n\n' : `word${k} of the answer, which **goes on**. `)
    if (k % 30 === 29) row(`st${round}-${k}`, `Search for thing ${k}`, 'search', 'completed', `found ${k} matches`)
    await sleep(15)
  }
}

async function permissionRound(round) {
  await flow(round, k => k >= 80)
  const command = `npm test -- --round ${round}`
  row(`p${round}`, command, 'execute', 'pending', '')
  let answered = false
  const answer = request('session/request_permission', {
    sessionId: SESSION,
    toolCall: { toolCallId: `p${round}`, title: command, kind: 'execute', rawInput: { command } },
    options: [{ optionId: 'yes', name: 'Yes', kind: 'allow_once' }, { optionId: 'no', name: 'No', kind: 'reject_once' }],
    _meta: { g10Sent: Date.now() },
  }).then(() => (answered = true))
  // The work goes on while the question waits, as with a subagent or a second tool call.
  await Promise.all([answer, flow(`${round}w`, () => answered)])
}

async function confirmRound(round) {
  await flow(round, k => k >= 80)
  let answered = false
  const call = fetch(tools.url, {
    method: 'POST',
    headers: { ...Object.fromEntries(tools.headers.map(h => [h.name, h.value])), 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: round, method: 'tools/call', params: { name: 'run_in_terminal', arguments: { command: `echo g10 ${Date.now()}`, title: 'g10' } } }),
  })
    .then(r => r.json())
    .catch(error => console.error('g10 tool call failed', error.message))
    .finally(() => (answered = true))
  await Promise.all([call, flow(`${round}c`, () => answered)])
}

createInterface({ input: process.stdin }).on('line', async line => {
  let msg
  try {
    msg = JSON.parse(line)
  } catch {
    return
  }
  if (msg.method === undefined) return waiting.get(msg.id)?.(msg)
  if (msg.method === 'initialize') {
    send({ id: msg.id, result: { protocolVersion: 1, agentCapabilities: { promptCapabilities: { image: true }, mcpCapabilities: { http: true } }, authMethods: [] } })
  } else if (msg.method === 'session/new') {
    tools = (msg.params.mcpServers ?? []).find(s => s.name === 'obsidian')
    send({ id: msg.id, result: { sessionId: SESSION } })
  } else if (msg.method === 'session/cancel') {
    stopped = true
  } else if (msg.method === 'session/prompt') {
    stopped = false
    const [what, n] = String(msg.params.prompt.find(b => b.type === 'text')?.text ?? '').split(/\s+/)
    const count = Math.min(1000, Number(n) || 1)
    if (what === 'history') await history(count)
    else if (what === 'stream') for (let i = 0; i < count && !stopped; i++) await permissionRound(i)
    else if (what === 'confirm' && tools !== undefined) for (let i = 0; i < count && !stopped; i++) await confirmRound(i)
    else say('plain', `nothing to do for "${what}"`)
    send({ id: msg.id, result: { stopReason: stopped ? 'cancelled' : 'end_turn' } })
  } else if (msg.id !== undefined) send({ id: msg.id, error: { code: -32601, message: 'no such method' } })
})
