// Tests of the chat engine (chat.ts) and of the reader of the Claude app's records (app-records.ts) against programs and files that really
// exist on this PC: a small agent made here, which speaks just enough of the protocol to be exact about what the engine hands to its
// listeners, and the real chat agents the plugin offers, one short turn each (Claude Code through its adapter on the account pool, with a
// small picture, and OpenCode). A real agent that is not installed is skipped with a line that says so. `claude plugin test .` lets a
// test file import nothing but its own files, so these run under plain node instead (`npm test` in obsidian/, through io-check.mjs).
// Not a *.test.ts on purpose.
/* eslint-disable security/detect-non-literal-fs-filename -- the tests write and read only inside the scratch folder they make */
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'
import test, { type TestContext } from 'node:test'
import { crc32, deflateSync } from 'node:zlib'

import { PRESETS, envFor } from './agents'
import { readAppRecords } from './app-records'
import { createEngine } from './chat'
import type { Chat, ChatAgent, ChatEvent } from './chat-types'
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

// ---- A small agent of our own: initialize, session/new with two modes, and a prompt that answers in two pieces

const FAKE_AGENT = `
import { createInterface } from 'node:readline'
const send = m => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', ...m }) + '\\n')
const say = text => send({ method: 'session/update', params: { sessionId: 'fake-1', update: { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text } } } })
const waiting = new Map()
createInterface({ input: process.stdin }).on('line', line => {
  let msg
  try { msg = JSON.parse(line) } catch { return }
  if (msg.method === undefined && waiting.has(msg.id)) return waiting.get(msg.id)(msg)
  if (msg.method === 'initialize') send({ id: msg.id, result: { protocolVersion: 1, agentCapabilities: { promptCapabilities: { image: true } }, authMethods: [] } })
  else if (msg.method === 'session/new') send({ id: msg.id, result: { sessionId: 'fake-1', modes: { currentModeId: 'default', availableModes: [{ id: 'default', name: 'Default' }, { id: 'plan', name: 'Plan' }] } } })
  else if (msg.method === 'session/prompt') {
    const text = (msg.params.prompt.find(b => b.type === 'text') || {}).text || ''
    if (text === 'fail') return send({ id: msg.id, error: { code: -32603, message: 'boom' } })
    if (text.startsWith('write ')) {
      // asks this side to write a file, and says what came back: ok, or the refusal's words
      const id = 'w' + msg.id
      waiting.set(id, r => {
        say(r.error ? 'refused: ' + r.error.message : 'ok')
        send({ id: msg.id, result: { stopReason: 'end_turn' } })
      })
      return send({ jsonrpc: '2.0', id, method: 'fs/write_text_file', params: { sessionId: 'fake-1', path: text.slice(6), content: 'x' } })
    }
    say('hello ')
    say('there')
    const reply = () => send({ id: msg.id, result: { stopReason: 'end_turn', usage: { inputTokens: 5, outputTokens: 2, totalTokens: 7 } } })
    if (text === 'slow') setTimeout(reply, 400)
    else reply()
  } else if (msg.id !== undefined) send({ id: msg.id, error: { code: -32601, message: 'no such method' } })
})
`

const fakeAgent = (dir: string): ChatAgent => {
  const script = join(dir, 'agent.mjs')
  writeFileSync(script, FAKE_AGENT)
  return { id: 'fake', name: 'Fake', command: process.execPath, args: [script], keyVars: [], enabled: true, pools: ['account'] }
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
    const picture = png(16, 16, [255, 0, 0]).toString('base64')
    await chat.send('What colour is the picture? Answer with one word.', [{ mediaType: 'image/png', base64: picture }])
    if (noRoom(t, 'claude-code', seen)) return
    assert.deepEqual(seen.filter(e => e.kind === 'error'), [])
    const started = seen.find(e => e.kind === 'started')
    assert.ok(started?.kind === 'started' && started.sessionId !== '' && started.agent === 'claude-code' && started.pool === 'account')
    assert.match(said(seen), /red/i)
    // the bars: asked once when the chat opens, so they are there by the end of the turn when the adapter offers them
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
