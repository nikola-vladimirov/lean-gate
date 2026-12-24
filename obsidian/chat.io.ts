// Tests of the chat engine (chat.ts) and of the reader of the Claude app's records (app-records.ts) against programs and files that really
// exist on this PC: a small agent made here, which speaks just enough of the protocol to be exact about what the engine hands to its
// listeners, and the real chat agents the plugin offers, one short turn each (Claude Code through its adapter on the account pool, with a
// small picture, and OpenCode). A real agent that is not installed is skipped with a line that says so. `claude plugin test .` lets a
// test file import nothing but its own files, so these run under plain node instead (`npm test` in obsidian/, through io-check.mjs).
// Not a *.test.ts on purpose.
/* eslint-disable security/detect-non-literal-fs-filename -- the tests write and read only inside the scratch folder they make */
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'
import test, { type TestContext } from 'node:test'
import { crc32, deflateSync } from 'node:zlib'

import { PRESETS, envFor } from './agents'
import { readAppRecords } from './app-records'
import { createEngine } from './chat'
import { MODEL_OPTION } from './chat-map'
import { LeanChat, goneModel, skillOf, withWords, type Skill, type SkillName } from './chat-view-parts'
import type { Chat, ChatAgent, ChatEvent, ConfigOption } from './chat-types'
import { onPath } from './lean'
import { isFile } from './run'

const scratch = (): string => mkdtempSync(join(tmpdir(), 'lean-gate-chat-'))

// The scratch folder goes, with a few tries: the last helper programs of a chat agent can hold their folder for a moment after it ended.
function clean(dir: string): void {
  try {
    rmSync(dir, { recursive: true, force: true, maxRetries: 12, retryDelay: 250 })
  } catch (error) {
    console.log(`note: ${dir} could not be removed (${error instanceof Error ? error.message : 'unknown error'})`)
  }
}

const kinds = (events: ChatEvent[]): string[] => events.map(e => e.kind)

// A listener that keeps everything it is told.
function listen(chat: Chat): ChatEvent[] {
  const seen: ChatEvent[] = []
  chat.on(e => seen.push(e))
  return seen
}

async function waitFor(what: string, ok: () => boolean, ms: number): Promise<void> {
  const end = Date.now() + ms
  while (!ok()) {
    if (Date.now() > end) throw new Error(`gave up waiting for ${what}`)
    await new Promise(resolve => setTimeout(resolve, 50))
  }
}

// ---- A small agent of our own: initialize, session/new with two modes, and a prompt that answers in two pieces. Its first argument picks
// how it offers settings: 'config' (select options, and a boolean one that is to be left out) or 'models' (the older models field), or
// 'cards': it asks questions and permissions, sends a task list and an edit, and takes HTTP tool servers; 'version': like 'config', and at
// each prompt it forwards Claude Code's start messages as the adapter does; 'words': it logs each prompt. What it is asked to change (and,
// for 'cards' and 'version', what it was started with and answered) it writes to calls.log in its folder.

const FAKE_AGENT = `
import { appendFileSync } from 'node:fs'
import { createInterface } from 'node:readline'
const variant = process.argv[2] || ''
const send = m => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', ...m }) + '\\n')
const say = text => send({ method: 'session/update', params: { sessionId: 'fake-1', update: { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text } } } })
const calls = (m, p) => appendFileSync('calls.log', JSON.stringify({ m, p }) + '\\n')
if (variant === 'leak') process.stderr.write('bad key ' + process.env.FAKE_KEY, () => process.exit(1))
let model = 'small'
let effort = 'low'
// the big model has no effort levels, as with some real agents
const options = () => [
  { id: 'model', name: 'Model', category: 'model', type: 'select', currentValue: model, options: [{ value: 'small', name: 'Small' }, { value: 'big', name: 'Big' }, { value: 'locked', name: 'Locked' }] },
  ...(model === 'big' ? [] : [{ id: 'effort', name: 'Effort', category: 'thought_level', type: 'select', currentValue: effort, options: [{ value: 'low', name: 'Low' }, { value: 'high', name: 'High' }] }]),
  { id: 'fast', name: 'Fast', category: 'speed', type: 'boolean', currentValue: false },
]
const models = { currentModelId: 'm1', availableModels: [{ modelId: 'm1', name: 'M one' }, { modelId: 'm2', name: 'M two', description: 'the second' }, { modelId: 'm3', name: 'M three' }] }
const waiting = new Map()
createInterface({ input: process.stdin }).on('line', line => {
  let msg
  try { msg = JSON.parse(line) } catch { return }
  if (msg.method === undefined && waiting.has(msg.id)) return waiting.get(msg.id)(msg)
  if (variant === 'cards' && (msg.method === 'initialize' || msg.method === 'session/new')) calls(msg.method, msg.params)
  if (msg.method === 'initialize') send({ id: msg.id, result: { protocolVersion: 1, agentCapabilities: { promptCapabilities: { image: true }, ...(variant === 'cards' ? { mcpCapabilities: { http: true } } : {}) }, authMethods: [] } })
  else if (msg.method === 'session/new') {
    const modes = { currentModeId: 'default', availableModes: [{ id: 'default', name: 'Default' }, { id: 'plan', name: 'Plan' }] }
    if (variant === 'version') calls(msg.method, msg.params)
    send({ id: msg.id, result: { sessionId: 'fake-1', modes, ...(variant === 'config' || variant === 'version' ? { configOptions: options() } : {}), ...(variant === 'models' ? { models } : {}) } })
  } else if (msg.method === 'session/set_config_option') {
    calls(msg.method, msg.params)
    if (msg.params.value === 'locked') return send({ id: msg.id, error: { code: -32602, message: 'Invalid params', data: { details: 'Invalid value for config option ' + msg.params.configId + ': locked' } } })
    if (msg.params.configId === 'model') model = msg.params.value
    if (msg.params.configId === 'effort') effort = msg.params.value
    send({ id: msg.id, result: { configOptions: options() } })
  } else if (msg.method === 'session/set_model') {
    calls(msg.method, msg.params)
    if (msg.params.modelId === 'm3') return send({ id: msg.id, error: { code: -32602, message: 'Model not found' } })
    send({ id: msg.id, result: {} })
  } else if (msg.method === 'session/prompt') {
    const text = (msg.params.prompt.find(b => b.type === 'text') || {}).text || ''
    if (text === 'fail') return send({ id: msg.id, error: { code: -32603, message: 'boom' } })
    if (variant === 'words') calls(msg.method, msg.params)
    if (text.startsWith('spend')) {
      // money goes, and the turn never ends by itself; 'spend out': the program stops, after it printed its key
      send({ method: 'session/update', params: { sessionId: 'fake-1', update: { sessionUpdate: 'usage_update', used: 1, size: 2, cost: { amount: 0.5, currency: 'USD' } } } })
      if (text === 'spend out') process.stderr.write('bad key ' + process.env.FAKE_KEY, () => process.exit(3))
      return say('spent')
    }
    if (variant === 'version') {
      const raw = message => send({ method: '_claude/sdkMessage', params: { sessionId: 'fake-1', message } })
      raw({ type: 'system', subtype: 'status', claude_code_version: '9.9.9' })
      raw({ type: 'system', subtype: 'init', claude_code_version: '2.1.354' })
    }
    if (text === 'push') {
      // the agent changes a setting on its own and says so
      effort = 'low'
      send({ method: 'session/update', params: { sessionId: 'fake-1', update: { sessionUpdate: 'config_option_update', configOptions: options() } } })
    }
    if (text.startsWith('read ')) {
      // asks this side to read a file, and says what came back: the text, or the refusal's words
      const id = 'r' + msg.id
      waiting.set(id, r => {
        say(r.error ? 'refused: ' + r.error.message : r.result.content)
        send({ id: msg.id, result: { stopReason: 'end_turn' } })
      })
      return send({ jsonrpc: '2.0', id, method: 'fs/read_text_file', params: { sessionId: 'fake-1', path: text.slice(5) } })
    }
    if (text.startsWith('write ')) {
      // asks this side to write a file, and says what came back: ok, or the refusal's words
      const id = 'w' + msg.id
      waiting.set(id, r => {
        say(r.error ? 'refused: ' + r.error.message : 'ok')
        send({ id: msg.id, result: { stopReason: 'end_turn' } })
      })
      return send({ jsonrpc: '2.0', id, method: 'fs/write_text_file', params: { sessionId: 'fake-1', path: text.slice(6), content: 'x' } })
    }
    if (variant === 'cards') {
      const update = u => send({ method: 'session/update', params: { sessionId: 'fake-1', update: u } })
      const request = (id, method, params, then) => {
        waiting.set(id, then)
        send({ id, method, params })
      }
      const form = { mode: 'form', sessionId: 'fake-1', message: 'Which color?', requestedSchema: { type: 'object', properties: { q: { type: 'string', title: 'Color', oneOf: [{ const: 'Red', title: 'Red' }, { const: 'Blue', title: 'Blue' }] }, q_custom: { type: 'string', title: 'Other' } } } }
      const permission = sessionId => ({ sessionId, toolCall: { toolCallId: 't1' }, options: [{ optionId: 'yes', name: 'Yes', kind: 'allow_once' }, { optionId: 'no', name: 'No', kind: 'reject_once' }] })
      const end = stopReason => send({ id: msg.id, result: { stopReason } })
      const answered = who => r => calls('answered ' + who, r.result ?? r.error)
      update({ sessionUpdate: 'tool_call', toolCallId: 't1', title: 'Edit a.txt', kind: 'edit', status: 'pending', content: [{ type: 'diff', path: 'a.txt', oldText: 'a', newText: 'b' }] })
      if (text === 'ask') {
        update({ sessionUpdate: 'plan', entries: [{ content: 'One', status: 'in_progress', priority: 'medium' }] })
        return request('q', 'elicitation/create', form, r => {
          answered('question')(r)
          request('p', 'session/request_permission', permission('fake-1'), p => {
            answered('permission')(p)
            end('end_turn')
          })
        })
      }
      if (text === 'left') {
        // asks and ends the turn without waiting; a subagent's request is its own
        request('q', 'elicitation/create', form, answered('question'))
        request('p', 'session/request_permission', permission('fake-1'), answered('permission'))
        request('k', 'session/request_permission', permission('kid-1'), answered('kid'))
        return setTimeout(() => end('end_turn'), 100)
      }
      if (text === 'kid') {
        // a subagent asks for an answer and a permission of its own while the chat's own session asks too; each answer is written
        // under the name of the request that got it
        update({ sessionUpdate: 'subagent_update', sessionId: 'kid-1', title: 'Clean the build', state: { state: 'running' } })
        send({ method: 'session/update', params: { sessionId: 'kid-1', update: { sessionUpdate: 'tool_call', toolCallId: 't2', title: 'rm -r build', kind: 'execute', status: 'pending' } } })
        let open = 3
        const done = who => r => {
          answered(who)(r)
          if (--open === 0) end('end_turn')
        }
        request('kq', 'elicitation/create', { ...form, sessionId: 'kid-1', message: 'Which size?' }, done('kid question'))
        request('kp', 'session/request_permission', { ...permission('kid-1'), toolCall: { toolCallId: 't2' } }, done('kid permission'))
        return request('p', 'session/request_permission', permission('fake-1'), done('permission'))
      }
      if (text === 'wait') {
        let open = 2
        const done = who => r => {
          answered(who)(r)
          if (--open === 0) end('cancelled')
        }
        request('q', 'elicitation/create', form, done('question'))
        return request('p', 'session/request_permission', permission('fake-1'), done('permission'))
      }
      if (text === 'withdraw') {
        request('p', 'session/request_permission', permission('fake-1'), r => {
          answered('permission')(r)
          end('end_turn')
        })
        return setTimeout(() => send({ method: '$/cancel_request', params: { requestId: 'p' } }), 100)
      }
    }
    say('hello ')
    say('there')
    const reply = () => send({ id: msg.id, result: { stopReason: 'end_turn', usage: { inputTokens: 5, outputTokens: 2, totalTokens: 7 } } })
    if (text === 'slow') setTimeout(reply, 400)
    else reply()
  } else if (msg.id !== undefined) send({ id: msg.id, error: { code: -32601, message: 'no such method' } })
})
`

const fakeAgent = (dir: string, variant = ''): ChatAgent => {
  const script = join(dir, 'agent.mjs')
  writeFileSync(script, FAKE_AGENT)
  return { id: 'fake', name: 'Fake', command: process.execPath, args: variant === '' ? [script] : [script, variant], keyVars: [], enabled: true, pools: ['account'] }
}

test('the engine hands what it held back at the start to every listener that attaches before the first message, and keeps nothing after it', async () => {
  const dir = scratch()
  const engine = createEngine()
  try {
    const agent = fakeAgent(dir)
    const chat = await engine.start({ agent, pool: 'account', env: envFor(process.env, agent, 'account', undefined, undefined), cwd: dir })
    assert.equal(chat.sessionId, 'fake-1')
    assert.equal(chat.caps.images, true)
    // two listeners that attach one after the other (the host, then the pane) both see the start
    const host = listen(chat)
    const pane = listen(chat)
    assert.deepEqual(kinds(host), ['started', 'mode'])
    assert.deepEqual(pane, host)
    assert.deepEqual(host[1], { kind: 'mode', mode: 'default', modes: ['default', 'plan'] })
    await chat.send('hi')
    // a turn is framed by busy true and busy false, whoever sent it
    assert.deepEqual(kinds(host).slice(2), ['busy', 'text', 'text', 'cost', 'done', 'busy'])
    assert.deepEqual(host[2], { kind: 'busy', busy: true })
    assert.deepEqual(host.at(-1), { kind: 'busy', busy: false })
    assert.deepEqual(pane, host)
    assert.equal(host.filter(e => e.kind === 'text').map(e => (e.kind === 'text' ? e.text : '')).join(''), 'hello there')
    assert.deepEqual(host.find(e => e.kind === 'cost'), { kind: 'cost', tokens: { input: 5, output: 2, cacheRead: 0, cacheWrite: 0 } })
    // after the first message the start is no longer kept: a listener that comes now is told only what happens from now on
    const late: ChatEvent[] = []
    chat.on(e => late.push(e))
    assert.deepEqual(late, [])
    // closing ends the program, and every listener hears it
    chat.close()
    await waitFor('the program to end', () => kinds(host).includes('exit') && kinds(pane).includes('exit') && kinds(late).includes('exit'), 15_000)
  } finally {
    engine.stopAll()
    clean(dir)
  }
})

test('busy: a failed turn still ends with busy false, and a send refused while a turn runs says nothing', async () => {
  const dir = scratch()
  const engine = createEngine()
  try {
    const agent = fakeAgent(dir)
    const chat = await engine.start({ agent, pool: 'account', env: envFor(process.env, agent, 'account', undefined, undefined), cwd: dir })
    const seen = listen(chat)
    await chat.send('fail')
    assert.deepEqual(kinds(seen).slice(-3), ['busy', 'error', 'busy'])
    assert.deepEqual(seen.at(-1), { kind: 'busy', busy: false })
    // a second message while the first runs is refused, and no busy event comes of it (the pane is never left locked)
    const slow = chat.send('slow')
    const before = seen.length
    await assert.rejects(chat.send('again'), /A turn is already running/)
    assert.equal(seen.slice(before).filter(e => e.kind === 'busy').length, 0)
    await slow
    const busy = seen.filter(e => e.kind === 'busy').map(e => (e.kind === 'busy' ? e.busy : undefined))
    assert.deepEqual(busy, [true, false, true, false])
    chat.close()
  } finally {
    engine.stopAll()
    clean(dir)
  }
})

test('an agent neither reads nor writes a file in a Credentials folder, whatever its spelling or through a link into it', async () => {
  const dir = scratch()
  const engine = createEngine()
  try {
    const agent = fakeAgent(dir)
    mkdirSync(join(dir, 'a', 'CREDENTIALS'), { recursive: true })
    writeFileSync(join(dir, 'a', 'CREDENTIALS', 'TEST.md'), 'secret')
    writeFileSync(join(dir, 'plain.md'), 'plain')
    symlinkSync(join(dir, 'a', 'CREDENTIALS'), join(dir, 'ln'), 'junction')
    const chat = await engine.start({ agent, pool: 'account', env: envFor(process.env, agent, 'account', undefined, undefined), cwd: dir, noWrite: [] })
    const seen = listen(chat)
    const answer = async (path: string): Promise<string> => {
      const from = seen.length
      await chat.send(`read ${path}`)
      return said(seen.slice(from))
    }
    assert.equal(await answer(join(dir, 'plain.md')), 'plain')
    for (const bad of [join(dir, 'a', 'CREDENTIALS', 'TEST.md'), join(dir, 'a', 'credentials', 'TEST.md'), `${join(dir, 'a')}/Credentials./TEST.md`, join(dir, 'ln', 'TEST.md')]) {
      assert.match(await answer(bad), /^refused: .*Credentials folder/)
      const from = seen.length
      await chat.send(`write ${bad}`)
      assert.match(said(seen.slice(from)), /^refused: .*Credentials folder/)
    }
    assert.equal(readFileSync(join(dir, 'a', 'CREDENTIALS', 'TEST.md'), 'utf8'), 'secret')
    chat.close()
  } finally {
    engine.stopAll()
    clean(dir)
  }
})

test('an agent\'s write is refused in a .obsidian folder however it is named, and through a link that leads into one', async () => {
  const dir = scratch()
  const engine = createEngine()
  try {
    const agent = fakeAgent(dir)
    mkdirSync(join(dir, '.obsidian'))
    // a link in the chat's folder that leads to .obsidian (a junction on Windows needs no rights)
    symlinkSync(join(dir, '.obsidian'), join(dir, 'cfg'), 'junction')
    const chat = await engine.start({ agent, pool: 'account', env: envFor(process.env, agent, 'account', undefined, undefined), cwd: dir, noWrite: [join(dir, 'vault-config')] })
    const seen = listen(chat)
    const answer = async (path: string): Promise<string> => {
      const from = seen.length
      await chat.send(`write ${path}`)
      return said(seen.slice(from))
    }
    assert.equal(await answer(join(dir, 'fine.txt')), 'ok')
    assert.equal(readFileSync(join(dir, 'fine.txt'), 'utf8'), 'x')
    for (const bad of [join(dir, '.obsidian', 'a.json'), join(dir, '.OBSIDIAN.', 'b.json'), join(dir, 'cfg', 'c.json'), join(dir, 'cfg', 'new', 'd.json'), join(dir, 'vault-config', 'e.json')]) {
      assert.match(await answer(bad), /^refused: .*Obsidian's settings folder/)
    }
    if (process.platform === 'win32') assert.match(await answer(join(dir, 'OBSIDI~1', 'f.json')), /^refused/)
    chat.close()
  } finally {
    engine.stopAll()
    clean(dir)
  }
})

test('an agent\'s write is refused in a _lean folder named in noWrite, however it is spelled, and through a link into it', async () => {
  const dir = scratch()
  const engine = createEngine()
  try {
    const agent = fakeAgent(dir)
    mkdirSync(join(dir, '_lean'))
    writeFileSync(join(dir, '_lean', 'kept.md'), 'keep')
    symlinkSync(join(dir, '_lean'), join(dir, 'ln'), 'junction')
    const chat = await engine.start({ agent, pool: 'account', env: envFor(process.env, agent, 'account', undefined, undefined), cwd: dir, noWrite: [join(dir, '_lean')] })
    const seen = listen(chat)
    const answer = async (path: string): Promise<string> => {
      const from = seen.length
      await chat.send(`write ${path}`)
      return said(seen.slice(from))
    }
    assert.equal(await answer(join(dir, 'fine.txt')), 'ok')
    const bad = [['_lean', 'kept.md'], ['_lean', 'new.md'], ['ln', 'kept.md'], ['ln', 'deep', 'new.md'], ['_LEAN', 'new.md'], ['_lean.', 'new.md']]
    for (const parts of bad) assert.match(await answer(join(dir, ...parts)), /^refused: .*lean-gate's settings folder/, parts.join('/'))
    assert.equal(readFileSync(join(dir, '_lean', 'kept.md'), 'utf8'), 'keep')
    assert.deepEqual(readdirSync(join(dir, '_lean')), ['kept.md'])
    // and no folder of another spelling was made beside it
    assert.deepEqual(readdirSync(dir).filter(n => /^_lean/i.test(n)), ['_lean'])
    chat.close()
  } finally {
    engine.stopAll()
    clean(dir)
  }
})

test('start says in words when the folder is not there or the program cannot be found', async () => {
  const dir = scratch()
  const engine = createEngine()
  try {
    const agent = fakeAgent(dir)
    const env = envFor(process.env, agent, 'account', undefined, undefined)
    await assert.rejects(engine.start({ agent, pool: 'account', env, cwd: join(dir, 'not-there') }), /Fake could not start: The folder .* does not exist/)
    const missing: ChatAgent = { ...agent, id: 'missing', name: 'Missing', command: 'lean-gate-no-such-chat-agent', args: [] }
    await assert.rejects(engine.start({ agent: missing, pool: 'account', env, cwd: dir }), /Missing could not start/)
  } finally {
    engine.stopAll()
    clean(dir)
  }
})

test('what a turn has cost is told when the chat is closed or its program stops in the middle of it, and the key it was given is never shown', async () => {
  const dir = scratch()
  const engine = createEngine()
  try {
    const key = 'made-up-marker-123456' // security-ok: a made-up marker, to see that it is hidden
    const agent: ChatAgent = { ...fakeAgent(dir), keyVars: ['FAKE_KEY'], pools: ['api'] }
    const start = async (): Promise<{ chat: Chat; seen: ChatEvent[] }> => {
      const chat = await engine.start({ agent, pool: 'api', env: envFor(process.env, agent, 'api', key, undefined), cwd: dir })
      return { chat, seen: listen(chat) }
    }
    const costs = (seen: ChatEvent[]): (number | undefined)[] => seen.flatMap(e => (e.kind === 'cost' ? [e.turnUsd] : []))
    const one = await start()
    const turn = one.chat.send('spend')
    await waitFor('the spending', () => said(one.seen) === 'spent', 10_000)
    one.chat.close()
    await turn
    assert.deepEqual(costs(one.seen), [0.5])
    const two = await start()
    await two.chat.send('spend out')
    await waitFor('the program to end', () => kinds(two.seen).includes('exit'), 10_000)
    assert.deepEqual(costs(two.seen), [0.5])
    const exit = two.seen.find(e => e.kind === 'exit')
    assert.equal(exit?.kind === 'exit' ? exit.stderr : '', 'bad key [hidden]')
    // the plugin goes: told before stopAll returns, as its last save comes right after; and told once
    const three = await start()
    const cut = three.chat.send('spend')
    await waitFor('the spending', () => said(three.seen) === 'spent', 10_000)
    engine.stopAll()
    assert.deepEqual(costs(three.seen), [0.5])
    await cut
    assert.deepEqual(costs(three.seen), [0.5])
    const leak = { ...agent, args: [...agent.args, 'leak'] }
    await assert.rejects(engine.start({ agent: leak, pool: 'api', env: envFor(process.env, leak, 'api', key, undefined), cwd: dir }), (e: Error) => /bad key \[hidden\]/.test(e.message) && !e.message.includes(key) && e.cause === undefined)
  } finally {
    engine.stopAll()
    clean(dir)
  }
})

test('stopping everything also stops a chat whose program has not started yet', async () => {
  const dir = scratch()
  const engine = createEngine()
  try {
    const agent = fakeAgent(dir, 'version')
    const starting = engine.start({ agent, pool: 'account', env: envFor(process.env, agent, 'account', undefined, undefined), cwd: dir })
    engine.stopAll()
    await assert.rejects(starting, /closed/)
    assert.equal(isFile(join(dir, 'calls.log')), false)
  } finally {
    engine.stopAll()
    clean(dir)
  }
})

// ---- 5.0: question and permission cards, the task list, edits and the chat's own tool servers

const startCards = async (engine: ReturnType<typeof createEngine>, dir: string): Promise<{ chat: Chat; seen: ChatEvent[] }> => {
  const agent = fakeAgent(dir, 'cards')
  const chat = await engine.start({
    agent,
    pool: 'account',
    env: envFor(process.env, agent, 'account', undefined, undefined),
    cwd: dir,
    mcp: [{ name: 'obsidian', url: 'http://127.0.0.1:9/mcp', headers: { Authorization: 'Bearer test-token-1234' } }],
  })
  return { chat, seen: listen(chat) }
}
const ids = (seen: ChatEvent[], kind: 'ask' | 'question' | 'question-closed'): string[] => seen.flatMap(e => (e.kind === kind ? [e.id] : []))
const answers = (dir: string): Map<string, unknown> => new Map(asked(dir).flatMap(c => (c.m.startsWith('answered ') ? [[c.m.slice(9), c.p] as const] : [])))

test('5.0: a question, a permission with its diff and the task list reach the chat, and the answers reach the agent', async () => {
  const dir = scratch()
  const engine = createEngine()
  try {
    const { chat, seen } = await startCards(engine, dir)
    chat.on(e => {
      if (e.kind === 'question') chat.answerQuestion(e.id, { q: 'green' })
      if (e.kind === 'ask') chat.answer(e.id, 'yes')
    })
    await chat.send('ask')
    const init = asked(dir).find(c => c.m === 'initialize')?.p as { clientCapabilities: Record<string, unknown> }
    assert.deepEqual(init.clientCapabilities.elicitation, { form: {} })
    const made = asked(dir).find(c => c.m === 'session/new')?.p as { mcpServers: unknown; _meta: { claudeCode: { options: { env: Record<string, string> } } } }
    assert.deepEqual(made.mcpServers, [{ type: 'http', name: 'obsidian', url: 'http://127.0.0.1:9/mcp', headers: [{ name: 'Authorization', value: 'Bearer test-token-1234' }] }])
    assert.equal(made._meta.claudeCode.options.env.CLAUDE_CODE_ENABLE_TASKS, '1')
    assert.deepEqual(seen.find(e => e.kind === 'plan'), { kind: 'plan', entries: [{ text: 'One', status: 'in_progress' }] })
    const question = seen.find(e => e.kind === 'question')
    assert.equal(question?.kind === 'question' && question.fields.length === 1 && question.fields[0]?.other, true)
    const ask = seen.find(e => e.kind === 'ask')
    assert.deepEqual(ask, {
      kind: 'ask',
      id: ask?.kind === 'ask' ? ask.id : '',
      title: 'Edit a.txt',
      options: [{ id: 'yes', name: 'Yes', kind: 'allow_once' }, { id: 'no', name: 'No', kind: 'reject_once' }],
      toolKind: 'edit',
      changes: [{ path: 'a.txt', before: 'a', after: 'b' }],
    })
    assert.deepEqual(Object.fromEntries(answers(dir)), { question: { action: 'accept', content: { q_custom: 'green' } }, permission: { outcome: { outcome: 'selected', optionId: 'yes' } } })
    assert.deepEqual(ids(seen, 'question-closed'), [])
  } finally {
    engine.stopAll()
    clean(dir)
  }
})

test('5.0: the Claude Code behind a chat is told once, from the start message the adapter forwards; a model picked before that is gone is named', async () => {
  const dir = scratch()
  const engine = createEngine()
  try {
    const agent = fakeAgent(dir, 'version')
    const chat = await engine.start({ agent, pool: 'account', env: envFor(process.env, agent, 'account', undefined, undefined), cwd: dir })
    const seen = listen(chat)
    await chat.send('hi')
    await chat.send('again')
    const made = asked(dir).find(c => c.m === 'session/new')?.p as { _meta: { claudeCode: { emitRawSDKMessages: unknown } } }
    assert.deepEqual(made._meta.claudeCode.emitRawSDKMessages, ['init', 'task_started', 'task_updated', 'task_notification'].map(subtype => ({ type: 'system', subtype })))
    assert.deepEqual(seen.filter(e => e.kind === 'agent-version'), [{ kind: 'agent-version', claudeCode: '2.1.354' }])
    const options = configs(seen)[0] ?? []
    assert.equal(goneModel(options, { model: 'gone' }), 'gone')
    assert.equal(goneModel(options, { model: 'big' }), undefined)
  } finally {
    engine.stopAll()
    clean(dir)
  }
})

test('5.0: an agent without lean-gate hears when to grill once, with the first message of each new chat; a changed setting counts from the next', async () => {
  const dir = scratch()
  const engine = createEngine()
  try {
    const agent = fakeAgent(dir, 'words')
    // the real skills, from the folder the test runs in (obsidian/)
    const skills = Object.fromEntries((['ponytail', 'ponytail-review', 'ponytail-audit', 'grill'] as const).map(n => [n, skillOf(readFileSync(join('..', 'skills', n, 'SKILL.md'), 'utf8'))])) as Record<SkillName, Skill>
    const lean = new LeanChat({ ponytail: 'off', grill: { when: 'fuzzy', docs: true } }, skills)
    // a new chat with the given setting and two messages; what the agent got
    const chatTurns = async (when: 'off' | 'asked' | 'fuzzy' | 'plans'): Promise<string[]> => {
      const now = { ponytail: 'off' as const, grill: { when, docs: true } }
      const chat = await engine.start({ agent, pool: 'account', env: envFor(process.env, agent, 'account', undefined, undefined), cwd: dir })
      lean.session(now, { keep: false, resumed: false })
      const before = isFile(join(dir, 'calls.log')) ? asked(dir).length : 0
      for (const text of ['make me a photo tool', 'and again']) {
        const made = lean.compose(text, [], false, now)
        assert.ok('text' in made)
        await chat.send(withWords(made.text, made.words))
        made.done()
      }
      chat.close()
      return asked(dir).slice(before).map(c => (c.p as { prompt: { text: string }[] }).prompt[0]?.text ?? '')
    }
    const fuzzy = withWords('make me a photo tool', ['When a request is loose, first ask me rounds of short questions, each with a recommended answer, until it is settled; when it is clear, just start. Settled answers go into the plan.'])
    const plans = withWords('make me a photo tool', ['Before every plan, first ask me rounds of short questions, each with a recommended answer, until it is settled. Settled answers go into the plan.'])
    // the setting changes between chats, each way
    assert.deepEqual(await chatTurns('off'), ['make me a photo tool', 'and again'])
    assert.deepEqual(await chatTurns('fuzzy'), [fuzzy, 'and again'])
    assert.deepEqual(await chatTurns('asked'), ['make me a photo tool', 'and again'])
    assert.deepEqual(await chatTurns('plans'), [plans, 'and again'])
    assert.deepEqual(await chatTurns('off'), ['make me a photo tool', 'and again'])
  } finally {
    engine.stopAll()
    clean(dir)
  }
})

test('5.0: what is left open when the turn ends is cancelled; a subagent\'s own request stays', async () => {
  const dir = scratch()
  const engine = createEngine()
  try {
    const { chat, seen } = await startCards(engine, dir)
    await chat.send('left')
    const [question, permission, kid] = [ids(seen, 'question')[0], ids(seen, 'ask')[0], ids(seen, 'ask')[1]]
    assert.deepEqual(ids(seen, 'question-closed').sort(), [permission, question].sort())
    await waitFor('the two cancellations', () => answers(dir).size === 2, 10_000)
    assert.deepEqual(Object.fromEntries(answers(dir)), { question: { action: 'cancel' }, permission: { outcome: { outcome: 'cancelled' } } })
    chat.answer(kid ?? '', 'no')
    await waitFor('the subagent\'s answer', () => answers(dir).has('kid'), 10_000)
    assert.deepEqual(answers(dir).get('kid'), { outcome: { outcome: 'selected', optionId: 'no' } })
    chat.close()
  } finally {
    engine.stopAll()
    clean(dir)
  }
})

test('5.0: a subagent\'s question and permission show as cards, and each answer goes back to the request that asked', async () => {
  const dir = scratch()
  const engine = createEngine()
  try {
    const { chat, seen } = await startCards(engine, dir)
    chat.on(e => {
      if (e.kind === 'question') chat.answerQuestion(e.id, { q: 'Red' })
      // the subagent's command is refused, the chat's own edit allowed
      if (e.kind === 'ask') chat.answer(e.id, e.toolKind === 'execute' ? 'no' : 'yes')
    })
    await chat.send('kid')
    assert.ok(seen.some(e => e.kind === 'child' && e.id === 'kid-1'))
    // the subagent's permission is titled after the call its own session announced
    const cards = seen.flatMap(e => (e.kind === 'ask' ? [e.title] : e.kind === 'question' ? [e.message] : []))
    assert.deepEqual(cards, ['Which size?', 'rm -r build', 'Edit a.txt'])
    assert.deepEqual(Object.fromEntries(answers(dir)), {
      'kid question': { action: 'accept', content: { q: 'Red' } },
      'kid permission': { outcome: { outcome: 'selected', optionId: 'no' } },
      permission: { outcome: { outcome: 'selected', optionId: 'yes' } },
    })
    chat.close()
  } finally {
    engine.stopAll()
    clean(dir)
  }
})

test('5.0: stop answers every open card as cancelled, and so does the agent taking a request back', async () => {
  const dir = scratch()
  const engine = createEngine()
  try {
    const { chat, seen } = await startCards(engine, dir)
    const turn = chat.send('wait')
    await waitFor('both cards', () => ids(seen, 'ask').length === 1 && ids(seen, 'question').length === 1, 10_000)
    await chat.stop()
    await turn
    assert.equal(ids(seen, 'question-closed').length, 2)
    assert.deepEqual(seen.filter(e => e.kind === 'done'), [{ kind: 'done', stop: 'cancelled' }])
    assert.deepEqual(Object.fromEntries(answers(dir)), { question: { action: 'cancel' }, permission: { outcome: { outcome: 'cancelled' } } })
    const before = ids(seen, 'question-closed').length
    await chat.send('withdraw')
    assert.equal(ids(seen, 'question-closed').length, before + 1)
    // A card open when the chat closes is closed too.
    void chat.send('wait').catch(() => undefined)
    await waitFor('two new cards', () => ids(seen, 'ask').length === 3 && ids(seen, 'question').length === 2, 10_000)
    chat.close()
    assert.equal(ids(seen, 'question-closed').length, before + 3)
  } finally {
    engine.stopAll()
    clean(dir)
  }
})

// ---- Settings of the session: the model and the rest

// What the agent was asked to change, as the fake agent wrote it down.
const asked = (dir: string): { m: string; p: unknown }[] =>
  readFileSync(join(dir, 'calls.log'), 'utf8')
    .trim()
    .split('\n')
    .map(line => JSON.parse(line) as { m: string; p: unknown })

// The lists of settings the listener was told, oldest first.
const configs = (seen: ChatEvent[]): ConfigOption[][] => seen.flatMap(e => (e.kind === 'config' ? [e.options] : []))

// The settings as one line, for the report of a test: id (category) = current, of how many choices.
const describeConfig = (options: ConfigOption[]): string => options.map(o => `${o.id} (${o.category ?? 'no category'}) = ${o.current} of ${o.values.length}`).join('; ')

test('settings: every listener that attaches before the first message gets them, a change reaches all of them, and what cannot be changed is refused in words', async () => {
  const dir = scratch()
  const engine = createEngine()
  try {
    const agent = fakeAgent(dir, 'config')
    const chat = await engine.start({ agent, pool: 'account', env: envFor(process.env, agent, 'account', undefined, undefined), cwd: dir })
    const host = listen(chat)
    const pane = listen(chat)
    assert.deepEqual(kinds(host), ['started', 'mode', 'config'])
    assert.deepEqual(pane, host)
    // the select options are kept with their category; the boolean one is left out
    assert.deepEqual(configs(host)[0]?.map(o => [o.id, o.category, o.current]), [['model', 'model', 'small'], ['effort', 'thought_level', 'low']])
    // a change reaches every listener, and the agent was asked as the protocol says
    await chat.setConfig('effort', 'high')
    assert.equal(configs(host).at(-1)?.find(o => o.id === 'effort')?.current, 'high')
    assert.deepEqual(configs(pane), configs(host))
    assert.deepEqual(asked(dir), [{ m: 'session/set_config_option', p: { sessionId: 'fake-1', configId: 'effort', value: 'high' } }])
    // a setting the agent changes on its own is told to every listener too
    await chat.send('push')
    assert.equal(configs(host).at(-1)?.find(o => o.id === 'effort')?.current, 'low')
    assert.deepEqual(configs(pane), configs(host))
    // the agent's answer is the truth: the big model has no effort levels, so that setting goes
    await chat.setConfig('model', 'big')
    assert.deepEqual(configs(host).at(-1)?.map(o => o.id), ['model'])
    // refused here: an option or a value the agent did not offer, and an option that went with the last change
    await assert.rejects(chat.setConfig('nope', 'x'), /nope is not a setting of this chat agent/)
    await assert.rejects(chat.setConfig('effort', 'high'), /effort is not a setting of this chat agent/)
    await assert.rejects(chat.setConfig('model', 'huge'), /huge is not a choice of Model/)
    // refused by the agent: its own words, and nothing changes
    const before = host.length
    await assert.rejects(chat.setConfig('model', 'locked'), /Invalid params: Invalid value for config option model: locked/)
    assert.equal(host.length, before)
    assert.equal(configs(host).at(-1)?.find(o => o.id === 'model')?.current, 'big')
    // not while a turn runs; then it works again
    const slow = chat.send('slow')
    await assert.rejects(chat.setConfig('model', 'small'), /A turn is running/)
    await slow
    await chat.setConfig('model', 'small')
    assert.equal(configs(host).at(-1)?.find(o => o.id === 'model')?.current, 'small')
    chat.close()
    await waitFor('the program to end', () => kinds(host).includes('exit'), 15_000)
    await assert.rejects(chat.setConfig('model', 'big'), /This chat has ended/)
  } finally {
    engine.stopAll()
    clean(dir)
  }
})

test('settings: the older models field is one model option, changed with session/set_model, and a refusal leaves it as it was', async () => {
  const dir = scratch()
  const engine = createEngine()
  try {
    const agent = fakeAgent(dir, 'models')
    const chat = await engine.start({ agent, pool: 'account', env: envFor(process.env, agent, 'account', undefined, undefined), cwd: dir })
    const host = listen(chat)
    assert.deepEqual(kinds(host), ['started', 'mode', 'config'])
    assert.deepEqual(
      configs(host)[0]?.map(o => [o.id, o.category, o.current, o.values.map(v => v.id).join(',')]),
      [[MODEL_OPTION, 'model', 'm1', 'm1,m2,m3']],
    )
    await chat.setConfig(MODEL_OPTION, 'm2')
    assert.equal(configs(host).at(-1)?.[0]?.current, 'm2')
    assert.deepEqual(asked(dir), [{ m: 'session/set_model', p: { sessionId: 'fake-1', modelId: 'm2' } }])
    await assert.rejects(chat.setConfig(MODEL_OPTION, 'm3'), /Model not found/)
    assert.equal(configs(host).at(-1)?.[0]?.current, 'm2')
    chat.close()
    await waitFor('the program to end', () => kinds(host).includes('exit'), 15_000)
  } finally {
    engine.stopAll()
    clean(dir)
  }
})

// ---- The Claude app's records: read only, and a bad file never stops the rest

test('readAppRecords reads each record two folders down, counts what it skips, never throws and never writes', async () => {
  const dir = scratch()
  try {
    const org = join(dir, 'account-1', 'org-1')
    mkdirSync(org, { recursive: true })
    mkdirSync(join(dir, 'account-1', 'backlog'), { recursive: true })
    const good = join(org, 'local_good.json')
    writeFileSync(good, JSON.stringify({ cliSessionId: 's1', title: 'A title', cwd: 'C:/work', model: 'm', isArchived: false, lastActivityAt: 1700000000000, extra: 'ignored' }))
    writeFileSync(join(org, 'local_few.json'), JSON.stringify({ cliSessionId: 's2' }))
    writeFileSync(join(org, 'local_broken.json'), '{ not json')
    writeFileSync(join(org, 'local_no_id.json'), JSON.stringify({ title: 'no id' }))
    writeFileSync(join(org, 'local_big.json'), JSON.stringify({ cliSessionId: 's3', pad: 'x'.repeat(1024 * 1024) }))
    writeFileSync(join(org, 'deleted_old.json'), JSON.stringify({ cliSessionId: 's4' }))
    writeFileSync(join(org, 'notes.txt'), 'not a record')
    // a record one folder too deep or too shallow is not read
    writeFileSync(join(dir, 'account-1', 'local_shallow.json'), JSON.stringify({ cliSessionId: 's5' }))
    mkdirSync(join(org, 'deeper'))
    writeFileSync(join(org, 'deeper', 'local_deep.json'), JSON.stringify({ cliSessionId: 's6' }))
    const before = readFileSync(good, 'utf8')
    const mtime = statSync(good).mtimeMs
    const { records, skipped } = await readAppRecords(dir)
    assert.deepEqual(records.map(r => r.cliSessionId).sort(), ['s1', 's2'])
    assert.deepEqual(records.find(r => r.cliSessionId === 's1'), { cliSessionId: 's1', title: 'A title', cwd: 'C:/work', model: 'm', archived: false, lastActivity: 1700000000000 })
    assert.deepEqual(records.find(r => r.cliSessionId === 's2'), { cliSessionId: 's2', archived: false })
    assert.equal(skipped, 3)
    assert.equal(readFileSync(good, 'utf8'), before)
    assert.equal(statSync(good).mtimeMs, mtime)
    // a folder that is not there, or none named, gives nothing
    assert.deepEqual(await readAppRecords(join(dir, 'not-there')), { records: [], skipped: 0 })
    assert.deepEqual(await readAppRecords(''), { records: [], skipped: 0 })
  } finally {
    clean(dir)
  }
})

// ---- The real chat agents

// A solid-colour picture, made here so that no file has to be kept beside the test.
function png(width: number, height: number, [r, g, b]: [number, number, number]): Buffer {
  const piece = (type: string, data: Buffer): Buffer => {
    const length = Buffer.alloc(4)
    length.writeUInt32BE(data.length)
    const body = Buffer.concat([Buffer.from(type, 'latin1'), data])
    const check = Buffer.alloc(4)
    check.writeUInt32BE(crc32(body))
    return Buffer.concat([length, body, check])
  }
  const head = Buffer.alloc(13)
  head.writeUInt32BE(width, 0)
  head.writeUInt32BE(height, 4)
  head[8] = 8 // bits per colour
  head[9] = 2 // truecolour
  const row = Buffer.concat([Buffer.from([0]), ...Array.from({ length: width }, () => Buffer.from([r, g, b]))])
  const raw = Buffer.concat(Array.from({ length: height }, () => row))
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), piece('IHDR', head), piece('IDAT', deflateSync(raw)), piece('IEND', Buffer.alloc(0))])
}

const onThePath = (name: string): string | undefined => onPath(name, process.env, process.platform, isFile)

// What a chat agent said in the turn, as one text.
const said = (seen: ChatEvent[]): string => seen.map(e => (e.kind === 'text' && e.role === 'agent' ? e.text : '')).join('')

async function ended(chat: Chat, seen: ChatEvent[]): Promise<void> {
  chat.close()
  await waitFor('the program to end', () => kinds(seen).includes('exit'), 20_000)
}

// A turn the account of the owner has no room for is not a fault of the code: the test says so and stops.
function noRoom(t: TestContext, name: string, seen: ChatEvent[]): boolean {
  const hit = seen.find(e => e.kind === 'limit-hit')
  if (hit?.kind !== 'limit-hit') return false
  t.skip(`${name}: the account has no room right now (${hit.message})`)
  console.log(`SKIP ${name}: the account has no room right now`)
  return true
}

test('claude-code on the account pool: one turn with a picture gives started, text, limits, cost and done', { timeout: 300_000 }, async t => {
  const agent = PRESETS.find(a => a.id === 'claude-code')
  const adapter = agent === undefined ? undefined : onThePath(agent.command)
  const exe = onThePath(process.platform === 'win32' ? 'claude.exe' : 'claude') ?? [join(homedir(), '.local', 'bin', process.platform === 'win32' ? 'claude.exe' : 'claude')].find(isFile)
  if (agent === undefined || adapter === undefined || exe === undefined) {
    const why = adapter === undefined ? `${agent?.command ?? 'claude-agent-acp'} was not found on the PATH` : 'the native claude program was not found'
    console.log(`SKIP claude-code: ${why}`)
    t.skip(why)
    return
  }
  const dir = scratch()
  const engine = createEngine()
  try {
    // The account pool: envFor takes every key variable out of the environment, so this turn can only be paid by the plan.
    const env = envFor(process.env, agent, 'account', undefined, exe)
    assert.equal(env.ANTHROPIC_API_KEY, undefined)
    assert.equal(env.ANTHROPIC_AUTH_TOKEN, undefined)
    const began = Date.now()
    const chat = await engine.start({ agent, pool: 'account', env, cwd: dir })
    const seen = listen(chat)
    assert.equal(chat.caps.images, true)
    // the bars: the pane asks for them right after the start (refreshQuota), so they are there before the first message
    if (chat.caps.quota) await chat.refreshQuota()
    const picture = png(16, 16, [255, 0, 0]).toString('base64')
    await chat.send('What colour is the picture? Answer with one word.', [{ mediaType: 'image/png', base64: picture }])
    if (noRoom(t, 'claude-code', seen)) return
    assert.deepEqual(seen.filter(e => e.kind === 'error'), [])
    const started = seen.find(e => e.kind === 'started')
    assert.ok(started?.kind === 'started' && started.sessionId !== '' && started.agent === 'claude-code' && started.pool === 'account')
    assert.match(said(seen), /red/i)
    // the bars, when the adapter offers them
    if (chat.caps.quota) await waitFor('the limits', () => kinds(seen).includes('limits'), 20_000)
    const limits = seen.find(e => e.kind === 'limits')
    if (chat.caps.quota) assert.ok(limits?.kind === 'limits' && (limits.limits.fiveHour !== undefined || limits.limits.sevenDay !== undefined))
    // the price of the turn, which an account turn reports too (as the API price)
    const cost = seen.find(e => e.kind === 'cost')
    assert.ok(cost?.kind === 'cost' && typeof cost.turnUsd === 'number' && Number.isFinite(cost.turnUsd) && cost.turnUsd >= 0)
    assert.deepEqual(seen.find(e => e.kind === 'done'), { kind: 'done', stop: 'end_turn' })
    t.diagnostic(`claude-code: ${Date.now() - began} ms, price of the turn ${cost.turnUsd} USD, limits ${chat.caps.quota ? 'asked and answered' : 'not offered'}`)
    await ended(chat, seen)
  } finally {
    engine.stopAll()
    clean(dir)
  }
})

// Whether claude-agent-acp's running cost total starts again with each program or carries on across a resume decides how the first turn
// after a resume is priced (chat-map.ts newState). Two account turns, the second in a new program that resumes the first's session.
test('claude-code resume: the running cost total of a resumed session, in a second program', { timeout: 300_000 }, async t => {
  const agent = PRESETS.find(a => a.id === 'claude-code')
  const adapter = agent === undefined ? undefined : onThePath(agent.command)
  const exe = onThePath(process.platform === 'win32' ? 'claude.exe' : 'claude') ?? [join(homedir(), '.local', 'bin', process.platform === 'win32' ? 'claude.exe' : 'claude')].find(isFile)
  if (agent === undefined || adapter === undefined || exe === undefined) {
    console.log('SKIP claude-code resume: the adapter or the native claude program was not found')
    t.skip('claude-code is not installed')
    return
  }
  const dir = scratch()
  const engine = createEngine()
  try {
    const env = envFor(process.env, agent, 'account', undefined, exe)
    const total = (seen: ChatEvent[]): number | undefined => {
      const c = seen.filter(e => e.kind === 'cost').at(-1)
      return c?.kind === 'cost' ? c.sessionUsd : undefined
    }
    const first = await engine.start({ agent, pool: 'account', env, cwd: dir })
    const one = listen(first)
    await first.send('Reply with the single word: one')
    if (noRoom(t, 'claude-code resume', one)) return
    const total1 = total(one)
    await ended(first, one)
    if (!first.caps.load) {
      t.skip('the adapter cannot reopen a session')
      return
    }
    const second = await engine.start({ agent, pool: 'account', env, cwd: dir, resume: first.sessionId })
    const two = listen(second)
    await second.send('Reply with the single word: two')
    if (noRoom(t, 'claude-code resume', two)) return
    const total2 = total(two)
    t.diagnostic(`claude-code resume: running total after the first program ${String(total1)} USD, after the first turn of the resumed program ${String(total2)} USD`)
    assert.ok(typeof total1 === 'number' && typeof total2 === 'number')
    // each program counts from its own start (chat-map.ts newState): the resumed program's first turn is priced at its whole total
    const priced = two.filter(e => e.kind === 'cost').at(-1)
    assert.equal(priced?.kind === 'cost' ? priced.turnUsd : undefined, total2)
    await ended(second, two)
  } finally {
    engine.stopAll()
    clean(dir)
  }
})

// The pane starts a session when it opens, and on each switch and New chat; a session that never got a message must not fill the
// agent's own list (and so the Sessions pane) with empty rows.
test('claude-code: a session closed before its first message is not in the agent\'s own session list', { timeout: 120_000 }, async t => {
  const agent = PRESETS.find(a => a.id === 'claude-code')
  const adapter = agent === undefined ? undefined : onThePath(agent.command)
  const exe = onThePath(process.platform === 'win32' ? 'claude.exe' : 'claude') ?? [join(homedir(), '.local', 'bin', process.platform === 'win32' ? 'claude.exe' : 'claude')].find(isFile)
  if (agent === undefined || adapter === undefined || exe === undefined) {
    console.log('SKIP claude-code empty session: the adapter or the native claude program was not found')
    t.skip('claude-code is not installed')
    return
  }
  const dir = scratch()
  const engine = createEngine()
  try {
    const env = envFor(process.env, agent, 'account', undefined, exe)
    const chat = await engine.start({ agent, pool: 'account', env, cwd: dir })
    const seen = listen(chat)
    if (!chat.caps.list) {
      t.skip('the adapter cannot list its sessions')
      return
    }
    const id = chat.sessionId
    await ended(chat, seen)
    const rows = await engine.list(agent, env, dir)
    t.diagnostic(`claude-code empty session: ${rows.length} rows listed for the folder, the unsent session ${rows.some(r => r.id === id) ? 'is' : 'is not'} among them`)
    assert.equal(rows.some(r => r.id === id), false)
  } finally {
    engine.stopAll()
    clean(dir)
  }
})

// OpenCode keeps a session from session/new alone, so Host.sessions() leaves out the ids it records as unsent (ChatData.unsent).
// If this starts failing, OpenCode stopped listing them and that filter can go.
test('opencode: a session closed before its first message is still in the agent\'s own session list', { timeout: 120_000 }, async t => {
  const agent = PRESETS.find(a => a.id === 'opencode')
  if (agent === undefined || onThePath(agent.command) === undefined) {
    console.log('SKIP opencode empty session: opencode was not found on the PATH')
    t.skip('opencode was not found on the PATH')
    return
  }
  const dir = scratch()
  const engine = createEngine()
  try {
    const env = envFor(process.env, agent, 'account', undefined, undefined)
    const chat = await engine.start({ agent, pool: 'account', env, cwd: dir })
    const seen = listen(chat)
    if (!chat.caps.list) {
      t.skip('opencode does not list its sessions')
      return
    }
    const id = chat.sessionId
    await ended(chat, seen)
    const rows = await engine.list(agent, env, dir)
    t.diagnostic(`opencode empty session: ${rows.length} rows listed for the folder, the unsent session ${rows.some(r => r.id === id) ? 'is' : 'is not'} among them`)
    assert.equal(rows.some(r => r.id === id), true)
  } finally {
    engine.stopAll()
    clean(dir)
  }
})

test('opencode: one turn gives started, text and done', { timeout: 300_000 }, async t => {
  const agent = PRESETS.find(a => a.id === 'opencode')
  if (agent === undefined || onThePath(agent.command) === undefined) {
    console.log(`SKIP opencode: ${agent?.command ?? 'opencode'} was not found on the PATH`)
    t.skip('opencode was not found on the PATH')
    return
  }
  const dir = scratch()
  const engine = createEngine()
  try {
    const began = Date.now()
    const chat = await engine.start({ agent, pool: 'account', env: envFor(process.env, agent, 'account', undefined, undefined), cwd: dir })
    const seen = listen(chat)
    await chat.send('Reply with the single word: ok')
    if (noRoom(t, 'opencode', seen)) return
    assert.deepEqual(seen.filter(e => e.kind === 'error'), [])
    assert.ok(seen.some(e => e.kind === 'started' && e.agent === 'opencode' && e.pool === 'account'))
    assert.match(said(seen), /ok/i)
    // a price is optional here: an agent that reports none gets none, and one that does is a number
    const cost = seen.find(e => e.kind === 'cost')
    if (cost?.kind === 'cost' && cost.turnUsd !== undefined) assert.ok(Number.isFinite(cost.turnUsd) && cost.turnUsd >= 0)
    assert.ok(seen.some(e => e.kind === 'done'))
    t.diagnostic(`opencode: ${Date.now() - began} ms`)
    await ended(chat, seen)
  } finally {
    engine.stopAll()
    clean(dir)
  }
})

// What the pane needs when it opens: a fresh session's settings come with its start, and its limits come when they are asked for (the pane
// asks right after the start, with refreshQuota). No message is sent, so no tokens are spent.
test('claude-code: a fresh session reports its settings and its limits before any prompt', { timeout: 120_000 }, async t => {
  const agent = PRESETS.find(a => a.id === 'claude-code')
  const adapter = agent === undefined ? undefined : onThePath(agent.command)
  const exe = onThePath(process.platform === 'win32' ? 'claude.exe' : 'claude') ?? [join(homedir(), '.local', 'bin', process.platform === 'win32' ? 'claude.exe' : 'claude')].find(isFile)
  if (agent === undefined || adapter === undefined || exe === undefined) {
    console.log('SKIP claude-code fresh session: the adapter or the native claude program was not found')
    t.skip('claude-code is not installed')
    return
  }
  const dir = scratch()
  const engine = createEngine()
  try {
    const chat = await engine.start({ agent, pool: 'account', env: envFor(process.env, agent, 'account', undefined, exe), cwd: dir })
    const seen = listen(chat)
    const first = configs(seen)[0]
    assert.ok(first !== undefined && first.length > 0, 'the session sent its settings before any prompt')
    assert.ok(first.some(o => o.category === 'model' && o.values.length > 1), 'a model setting with more than one choice')
    assert.ok(first.every(o => o.values.some(v => v.id === o.current)), 'every setting lists the value it has')
    if (chat.caps.quota) {
      await chat.refreshQuota()
      const limits = seen.find(e => e.kind === 'limits')
      assert.ok(limits?.kind === 'limits', 'the limits came before any prompt')
      const bars = [limits.limits.fiveHour, limits.limits.sevenDay].filter(b => b !== undefined)
      assert.ok(bars.length > 0, 'at least one of the 5-hour and 7-day bars')
      assert.ok(bars.every(b => b.used >= 0 && b.used <= 1 && b.resetsAt >= 0), 'each bar has its use (0 to 1) and its reset time')
      assert.ok(Math.abs(Date.now() - limits.limits.at) < 60_000, 'the limits were read just now')
      t.diagnostic(`claude-code: settings ${describeConfig(first)}; limits ${bars.map(b => `${Math.round(b.used * 100)}% resets at ${b.resetsAt}`).join(', ')}`)
    } else {
      t.diagnostic(`claude-code: settings ${describeConfig(first)}; the adapter offers no limits`)
    }
    // nothing was sent to the model: no turn began
    assert.equal(kinds(seen).includes('busy'), false, 'no turn ran')
    await ended(chat, seen)
  } finally {
    engine.stopAll()
    clean(dir)
  }
})

// The settings of a real session cost nothing: no turn is sent, so no tokens are spent.
test('claude-code: the session offers a model option with more than one choice, and setConfig switches to another model', { timeout: 300_000 }, async t => {
  const agent = PRESETS.find(a => a.id === 'claude-code')
  const adapter = agent === undefined ? undefined : onThePath(agent.command)
  const exe = onThePath(process.platform === 'win32' ? 'claude.exe' : 'claude') ?? [join(homedir(), '.local', 'bin', process.platform === 'win32' ? 'claude.exe' : 'claude')].find(isFile)
  if (agent === undefined || adapter === undefined || exe === undefined) {
    console.log('SKIP claude-code settings: the adapter or the native claude program was not found')
    t.skip('claude-code is not installed')
    return
  }
  const dir = scratch()
  const engine = createEngine()
  try {
    const chat = await engine.start({ agent, pool: 'account', env: envFor(process.env, agent, 'account', undefined, exe), cwd: dir })
    const seen = listen(chat)
    const first = configs(seen)[0]
    assert.ok(first !== undefined, 'the session sent its settings')
    t.diagnostic(`claude-code settings: ${describeConfig(first)}`)
    assert.ok(first.every(o => o.values.some(v => v.id === o.current)), 'every setting lists the value it has')
    const model = first.find(o => o.category === 'model')
    assert.ok(model !== undefined && model.values.length > 1, 'a model option with more than one choice')
    // The other models, one after another until the agent takes one: a model this account may not use is refused in words, and that is
    // the agent's answer, not a fault of the engine. The first four are tried.
    const refused: string[] = []
    let took: string | undefined
    for (const other of model.values.filter(v => v.id !== model.current).slice(0, 4)) {
      try {
        await chat.setConfig(model.id, other.id)
        took = other.id
        break
      } catch (error) {
        refused.push(`${other.id}: ${error instanceof Error ? error.message : 'refused'}`)
      }
    }
    assert.ok(took !== undefined, `the agent took none of the first four other models (${refused.join(' | ')})`)
    assert.equal(configs(seen).at(-1)?.find(o => o.id === model.id)?.current, took)
    t.diagnostic(`claude-code: model ${model.current} switched to ${took}${refused.length > 0 ? `, after refusals: ${refused.join(' | ')}` : ''}; settings now ${describeConfig(configs(seen).at(-1) ?? [])}`)
    await ended(chat, seen)
  } finally {
    engine.stopAll()
    clean(dir)
  }
})

test('opencode: the session offers its settings, and a change of model is taken', { timeout: 300_000 }, async t => {
  const agent = PRESETS.find(a => a.id === 'opencode')
  if (agent === undefined || onThePath(agent.command) === undefined) {
    console.log(`SKIP opencode settings: ${agent?.command ?? 'opencode'} was not found on the PATH`)
    t.skip('opencode was not found on the PATH')
    return
  }
  const dir = scratch()
  const engine = createEngine()
  try {
    const chat = await engine.start({ agent, pool: 'account', env: envFor(process.env, agent, 'account', undefined, undefined), cwd: dir })
    const seen = listen(chat)
    const first = configs(seen)[0]
    assert.ok(first !== undefined && first.length > 0, 'the session sent its settings')
    t.diagnostic(`opencode settings: ${describeConfig(first)}`)
    assert.ok(first.every(o => o.values.some(v => v.id === o.current)), 'every setting lists the value it has')
    const model = first.find(o => o.category === 'model')
    const other = model?.values.find(v => v.id !== model.current)
    if (model === undefined || other === undefined) {
      t.diagnostic('opencode offers no second model')
    } else {
      // OpenCode keeps the model set through the protocol as the one every new session begins on, so the test puts the model back.
      try {
        await chat.setConfig(model.id, other.id)
        assert.equal(configs(seen).at(-1)?.find(o => o.id === model.id)?.current, other.id)
        t.diagnostic(`opencode: model switched to the next one; settings now ${describeConfig(configs(seen).at(-1) ?? [])}`)
      } finally {
        await chat.setConfig(model.id, model.current)
      }
      assert.equal(configs(seen).at(-1)?.find(o => o.id === model.id)?.current, model.current)
    }
    await ended(chat, seen)
  } finally {
    engine.stopAll()
    clean(dir)
  }
})
