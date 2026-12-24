// Which pool pays for a chat, which one its page shows, and what its queue sends (run by io-check.mjs under plain node, no browser): a
// real Conversation on a page that keeps only elements, words and clicks, with a host that notes every start and every message. The queue
// is tried with the real engine and a small agent of its own.
/* eslint-disable security/detect-non-literal-fs-filename -- the tests write and read only inside the scratch folder they make */
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import type { App } from 'obsidian'

import { envFor } from './agents'
import { createEngine } from './chat'
import type { Chat, ChatAgent, ChatEvent, ChatHost, ConfirmSpec, Pool } from './chat-types'
import { Conversation } from './conversation'
import { Host, type HostBacking } from './host'
import { readChat } from './host-parts'
import { addCost } from './ledger'
import { withQueue, type SavedQueue, type SavedQueues } from './queue'
import { Running } from './running'
import { CodeBlocks } from './code-view'

type Opts = { text?: string; cls?: string; value?: string; attr?: Record<string, unknown> }
class El {
  children: El[] = []
  parentElement: El | null = null
  own = ''
  value = ''
  disabled = false
  open = false
  title = ''
  scrollTop = 0
  readonly style = {}
  readonly classes = new Set<string>()
  readonly attrs = new Map<string, string>()
  readonly heard = new Map<string, ((e: unknown) => void)[]>()
  readonly ownerDocument = { activeElement: null }
  readonly win = { requestAnimationFrame: () => 0 }
  constructor(readonly tag: string, o: Opts = {}) {
    this.own = o.text ?? ''
    this.value = o.value ?? ''
    for (const c of (o.cls ?? '').split(' ')) this.classes.add(c)
    for (const [k, v] of Object.entries(o.attr ?? {})) this.setAttribute(k, String(v))
  }
  createEl(tag: string, o?: Opts): El {
    const el = new El(tag, o)
    el.parentElement = this
    this.children.push(el)
    return el
  }
  createDiv = (o?: Opts): El => this.createEl('div', o)
  createSpan = (o?: Opts): El => this.createEl('span', o)
  get childNodes(): El[] { return this.children }
  get textContent(): string { return this.own + this.children.map(c => c.textContent).join('') }
  get text(): string { return this.textContent }
  get selectedOptions(): El[] { return this.children.filter(c => c.value === this.value) }
  get previousElementSibling(): El | undefined { return this.parentElement?.children[this.parentElement.children.indexOf(this) - 1] }
  setText(text: string): void { this.children = []; this.own = text }
  empty(): void { this.setText('') }
  replaceChildren(...els: El[]): void { this.empty(); this.children = els }
  remove(): void { if (this.parentElement !== null) this.parentElement.children = this.parentElement.children.filter(c => c !== this) }
  insertBefore(el: El, before: El | null): void {
    el.remove()
    el.parentElement = this
    this.children.splice(before === null ? this.children.length : this.children.indexOf(before), 0, el)
  }
  setAttribute(k: string, v: string): void { this.attrs.set(k, v) }
  getAttribute(k: string): string | null { return this.attrs.get(k) ?? null }
  removeAttribute(k: string): void { this.attrs.delete(k) }
  addClass(c: string): void { this.classes.add(c) }
  removeClass(c: string): void { this.classes.delete(c) }
  toggleClass(c: string, on: boolean): void { if (on) this.classes.add(c); else this.classes.delete(c) }
  addEventListener(name: string, f: (e: unknown) => void): void { this.heard.set(name, [...(this.heard.get(name) ?? []), f]) }
  querySelector(): null { return null }
  querySelectorAll(): El[] { return [] }
  focus(): void { /* nothing to focus */ }
  all(): El[] { return [this, ...this.children.flatMap(c => c.all())] }
}
Object.assign(globalThis, {
  window: globalThis,
  createEl: (tag: string, o?: Opts) => new El(tag, o),
  createDiv: (o?: Opts) => new El('div', o),
  createSpan: (o?: Opts) => new El('span', o),
})

const NO_KEY = 'There is no API key for Claude Code.'
const agentOf = (id: string, name: string, pools: Pool[]): ChatAgent => ({ id, name, command: 'x', args: [], keyVars: [], enabled: true, pools })

// The chat as an untouched pane shows it, and what the owner can do in it. key: whether there is one; yes: the answer to the window
// that asks about paying. store: the saved queues, shared by two chats to stand for a reload.
const kept = (queues: SavedQueues, session: string): SavedQueue | undefined => Object.entries(queues).find(([id]) => id === session)?.[1]

function setup(t: { after(f: () => void): void }, setting: Pool, key: boolean, store: { queues: SavedQueues } = { queues: {} }) {
  const s = { setting, key, yes: true, agents: [agentOf('claude-code', 'Claude Code', ['account', 'api']), agentOf('opencode', 'OpenCode', ['account'])], went: [] as string[], starts: [] as string[], limit: false, usd: undefined as number | undefined, hold: Promise.resolve(), heard: undefined as ((e: ChatEvent) => void) | undefined, answered: [] as unknown[], asked: [] as ConfirmSpec[], folder: 'C:/work', note: undefined as string | undefined, real: undefined as ((o: { pool: Pool; cwd: string; resume?: string }) => Promise<Chat>) | undefined }
  const host = {
    agents: () => s.agents,
    defaultAgentId: () => 'claude-code',
    defaultPool: () => s.setting,
    apiAllowed: () => (s.key ? { ok: true } : { ok: false, why: NO_KEY }),
    async start(o: { agentId: string; pool: Pool; cwd: string; resume?: string }): Promise<Chat> {
      await s.hold
      if (o.pool === 'api' && !s.key) throw new Error(NO_KEY)
      if (o.pool === 'api' && !s.yes) throw new Error('Cancelled. The API key was not used.')
      s.starts.push(`${o.agentId} ${o.pool}${o.resume === undefined ? '' : ` ${o.resume}`}`)
      if (s.real !== undefined) return await s.real(o)
      const told: ((e: ChatEvent) => void)[] = []
      const say = (e: ChatEvent): void => { for (const f of told) f(e) }
      return {
        sessionId: o.resume ?? `s${s.starts.length}`,
        caps: { images: false, load: true, quota: false },
        on(f: (e: ChatEvent) => void) {
          told.push(f)
          s.heard = say
          f({ kind: 'commands', commands: [] })
          return () => undefined
        },
        async send(text: string) {
          await Promise.resolve()
          say({ kind: 'busy', busy: true })
          say({ kind: 'busy', busy: false })
          if (s.limit && o.pool === 'account') say({ kind: 'limit-hit', message: 'The limit is reached.' })
          else {
            s.went.push(`${text.split('\n')[0] ?? ''}: ${o.agentId} ${o.pool}`)
            if (s.usd !== undefined) say({ kind: 'cost', turnUsd: s.usd })
            say({ kind: 'done', stop: 'end_turn' })
          }
        },
        answer: (id: string, option: string | undefined) => void s.answered.push([id, option]),
        answerQuestion: (id: string, given: unknown) => void s.answered.push([id, given]),
        close: () => undefined,
      } as unknown as Chat
    },
    fallbacks: () => [{ agentId: 'claude-code', pool: 'api', label: 'Claude Code (API key)', todayUsd: 0 }],
    workStyle: () => ({ ponytail: 'off', grill: { when: 'off', docs: false } }),
    limits: () => undefined,
    onLimits: () => () => undefined,
    projectFolder: () => s.folder,
    noteOpen: () => s.note,
    noteAsked: () => undefined,
    noteMtime: () => undefined,
    confirm: (spec: ConfirmSpec) => {
      s.asked.push(spec)
      return Promise.resolve(true)
    },
    todayUsd: () => 0,
    sessionUsd: () => 0,
    preferredConfig: () => ({}),
    saveSession: () => undefined,
    releaseTools: () => undefined,
    handoff: () => 'summary',
    savedQueue: (id: string) => kept(store.queues, id),
    saveQueue: (id: string, queue: SavedQueue | undefined): Promise<void> => {
      store.queues = withQueue(store.queues, id, queue)
      return Promise.resolve()
    },
    running: new Running({ chats: () => [], show: () => Promise.resolve() }),
  }
  const root = new El('div')
  const conv = new Conversation({ vault: { adapter: {} } } as unknown as App, host as unknown as ChatHost, root as unknown as HTMLElement, 'k')
  t.after(() => conv.dispose())
  const find = (ok: (el: El) => boolean): El | undefined => root.all().find(ok)
  const settle = (): Promise<void> => new Promise(resolve => setTimeout(resolve, 20))
  return {
    s,
    conv,
    // The page's three signs of who pays; they must agree, whatever happened.
    page(): string {
      const next = find(el => el.own.startsWith('Next turn: '))?.own ?? ''
      const api = next.startsWith('Next turn: API')
      const tag = find(el => el.classes.has('lgc-chat-paid'))?.classes.has('lgc-chat-off') === false
      assert.equal(tag, api, 'the tag beside Send and the line under More say the same')
      assert.equal(conv.info().pool, api ? 'api' : 'account')
      return `${find(el => el.tag === 'select' && el.attrs.get('aria-label') === 'Chat agent')?.value ?? ''} ${api ? 'api' : 'account'}`
    },
    says: (words: string) => find(el => el.own.includes(words)) !== undefined,
    async click(words: string) {
      const button = find(el => el.tag === 'button' && el.own.startsWith(words))
      assert.ok(button !== undefined, `there is a button ${words}`)
      for (const f of button.heard.get('click') ?? []) f({})
      await settle()
    },
    count: (words: string): number => root.all().filter(el => el.own.includes(words)).length,
    all: (): El[] => root.all(),
    box(): El {
      const box = find(el => el.attrs.get('aria-label') === 'Message')
      assert.ok(box !== undefined)
      return box
    },
    async agent(id: string) {
      const sel = find(el => el.attrs.get('aria-label') === 'Chat agent')
      assert.ok(sel !== undefined)
      sel.value = id
      for (const f of sel.heard.get('change') ?? []) f({})
      await settle()
    },
    async open(o: Parameters<Conversation['startWith']>[0]) {
      await conv.startWith(o)
    },
    async warm() {
      conv.warm()
      await settle()
    },
    async send(text: string) {
      await conv.send(text)
      await settle()
    },
  }
}

test('pay: an untouched chat follows the setting, and an API chat does not start by itself', async t => {
  const api = setup(t, 'api', true)
  assert.equal(api.page(), 'claude-code api')
  await api.warm()
  assert.deepEqual(api.s.starts, [])
  await api.send('one')
  assert.deepEqual(api.s.went, ['one: claude-code api'])
  const account = setup(t, 'account', true)
  await account.warm()
  assert.equal(account.page(), 'claude-code account')
  await account.send('one')
  assert.deepEqual(account.s.went, ['one: claude-code account'])
  // Nothing was picked or started yet, so a changed setting counts when the pane is shown again.
  const late = setup(t, 'api', true)
  late.s.setting = 'account'
  await late.warm()
  assert.equal(late.page(), 'claude-code account')
})

test('pay: with no key the chat says so and nothing goes out on the account, until the owner picks it', async t => {
  const c = setup(t, 'api', false)
  await c.warm()
  assert.ok(c.says(NO_KEY))
  await c.send('one')
  await c.send('two')
  assert.equal(c.page(), 'claude-code api')
  assert.deepEqual([c.s.starts, c.s.went], [[], []])
  await c.click('Account')
  assert.equal(c.page(), 'claude-code account')
  await c.send('three')
  assert.deepEqual(c.s.went, ['three: claude-code account'])
})

test('pay: a chat asked for in an untouched account chat never falls back on that chat', async t => {
  for (const [key, yes] of [[false, true], [true, false]] as const) {
    const c = setup(t, 'account', key)
    await c.warm()
    assert.deepEqual(c.s.starts, ['claude-code account'])
    c.s.setting = 'api'
    c.s.yes = yes
    await c.open({ agentId: 'claude-code', pool: 'api', resume: 'old' })
    assert.equal(c.page(), 'claude-code api')
    await c.send('one')
    assert.deepEqual(c.s.went, [])
    // The session that was picked stays the one that is opened, also after the other pool is chosen.
    await c.click('Account')
    await c.send('two')
    assert.deepEqual([c.s.starts.at(-1), c.s.went], ['claude-code account old', ['two: claude-code account']])
  }
})

test('pay: Retry goes on with what was asked', async t => {
  const c = setup(t, 'account', false)
  await c.open({ agentId: 'claude-code', pool: 'api' })
  assert.equal(c.page(), 'claude-code api')
  c.s.key = true
  await c.click('Retry')
  assert.equal(c.page(), 'claude-code api')
  await c.send('one')
  assert.deepEqual(c.s.went, ['one: claude-code api'])
})

test('pay: a switch keeps what the owner chose, and a switch that fails keeps the chat and its pool', async t => {
  const c = setup(t, 'api', true)
  await c.agent('opencode')
  assert.equal(c.page(), 'opencode account')
  await c.agent('claude-code')
  assert.equal(c.page(), 'claude-code api')
  await c.click('Account')
  assert.equal(c.page(), 'claude-code account')
  await c.agent('opencode')
  await c.agent('claude-code')
  assert.equal(c.page(), 'claude-code account')
  // A chat opened with an agent that has one pool: the setting still decides once another agent is picked.
  const other = setup(t, 'api', true)
  await other.open({ agentId: 'opencode', pool: 'account' })
  await other.agent('claude-code')
  assert.equal(other.page(), 'claude-code api')
  c.s.yes = false
  await c.click('API')
  assert.equal(c.page(), 'claude-code account')
  await c.send('one')
  assert.deepEqual(c.s.went, ['one: claude-code account'])
})

test('pay: at the limit the other pool is used only when its button is pressed, and is shown from then on', async t => {
  const c = setup(t, 'account', true)
  c.s.limit = true
  await c.send('one')
  assert.equal(c.page(), 'claude-code account')
  assert.deepEqual(c.s.went, [])
  await c.click('Claude Code (API key)')
  assert.equal(c.page(), 'claude-code api')
  assert.deepEqual(c.s.went, ['one: claude-code api'])
})

test('pay: a pool or an agent taken away in the settings stops the message once, and the page shows what pays now', async t => {
  const c = setup(t, 'api', true)
  c.s.agents = [agentOf('claude-code', 'Claude Code', ['account'])]
  await c.send('one')
  assert.deepEqual(c.s.went, [])
  assert.ok(c.says('is paid by its account'))
  assert.equal(c.page(), 'claude-code account')
  await c.send('one')
  assert.deepEqual(c.s.went, ['one: claude-code account'])
})

test('what is typed while the chat starts stays in the box when the message before it goes', async t => {
  const c = setup(t, 'account', true)
  let start = (): void => undefined
  c.s.hold = new Promise<void>(resolve => (start = resolve))
  c.box().value = 'one'
  await c.click('Send')
  c.box().value = 'one\nand another'
  start()
  await new Promise(resolve => setTimeout(resolve, 40))
  assert.deepEqual(c.s.went, ['one: claude-code account'])
  assert.equal(c.box().value, 'and another')
  c.box().value = 'two'
  await c.click('Send')
  assert.equal(c.box().value, '')
})

test('a card that a failed turn closes is answered, so a subagent does not wait for it for ever', async t => {
  const c = setup(t, 'account', true)
  await c.send('one')
  c.s.heard?.({ kind: 'ask', id: 'a1', title: 'rm x', options: [{ id: 'yes', name: 'Yes', kind: 'allow_once' }] })
  c.s.heard?.({ kind: 'question', id: 'q1', message: 'Which?', fields: [] })
  assert.equal(c.conv.info().state, 'needs-you')
  c.s.heard?.({ kind: 'error', message: 'boom' })
  assert.deepEqual(c.s.answered, [['a1', undefined], ['q1', undefined]])
  assert.equal(c.conv.info().state, 'idle')
})

test('pay: an API turn without a price is said to be not counted, once in a chat; one with a price, and an account turn, say nothing', async t => {
  const c = setup(t, 'api', true)
  c.s.usd = 0.5
  await c.send('one')
  assert.equal(c.count('cost is unknown'), 0)
  c.s.usd = undefined
  await c.send('two')
  await c.send('three')
  assert.equal(c.count('cost is unknown'), 1)
  const plan = setup(t, 'account', true)
  await plan.send('one')
  assert.equal(plan.count('cost is unknown'), 0)
})

test('pay: the window about paying says that the daily limit cannot stop an agent that has reported no price', async () => {
  const { settings, data } = readChat({ defaultPool: 'api' }, '')
  const codex = settings.chatAgents.find(a => a.id === 'codex')
  assert.ok(codex !== undefined)
  codex.enabled = true
  const backing = {
    app: { workspace: { on: () => ({}), offref: () => undefined }, vault: { configDir: '.obsidian' }, secretStorage: { getSecret: () => 'made-up-marker', setSecret: () => undefined } },
    chatSettings: settings,
    chatData: data,
    chatEngine: {},
    persist: () => undefined,
    vaultPath: () => process.cwd(),
  }
  const words = async (agentId: string): Promise<string> => {
    const start = new Host(backing as unknown as HostBacking).start({ agentId, pool: 'api', cwd: process.cwd() })
    const window = (globalThis as unknown as { lgWindow: { spec: { lines: string[] }; done(value?: string): void } }).lgWindow
    window.done(undefined)
    await assert.rejects(start, /Cancelled/)
    return window.spec.lines.join(' ')
  }
  assert.match(await words(codex.id), /has reported no price .* the daily limit cannot stop it/)
  assert.doesNotMatch(await words('claude-code'), /cannot stop/)
  addCost(data.ledger, 's', codex.id, 'account', 0.1, new Date())
  assert.doesNotMatch(await words(codex.id), /cannot stop/)
})

test('quitting Obsidian stops the chats, then saves, and Obsidian waits for the save', () => {
  const did: string[] = []
  const waits: unknown[] = []
  const saved = Promise.resolve()
  let quit: ((tasks: { addPromise(p: unknown): void }) => void) | undefined
  const { settings, data } = readChat({}, '')
  const host = new Host({
    app: { workspace: { on: (name: string, f: typeof quit) => { if (name === 'quit') quit = f; return name }, offref: (ref: string) => did.push(`off ${ref}`) } },
    chatSettings: settings,
    chatData: data,
    chatEngine: { stopAll: () => did.push('stop') },
    flush: () => { did.push('save'); return saved },
  } as unknown as HostBacking)
  quit?.({ addPromise: p => waits.push(p) })
  assert.deepEqual([did, waits], [['stop', 'save'], [saved]])
  host.dispose()
  assert.equal(did.at(-1), 'off quit')
})

test('a link to a chat of a closed pane says that the question about closing it comes first', async () => {
  const { settings, data } = readChat({}, '')
  const host = new Host({ app: { workspace: { on: () => ({}), offref: () => undefined } }, chatSettings: settings, chatData: data } as unknown as HostBacking)
  const show = (key: string): Promise<void> => (host as unknown as { showChat(key: string): Promise<void> }).showChat(key)
  void host.keepRunning({ items: [{ conv: { key: 'k' } }] } as unknown as Parameters<Host['keepRunning']>[0], 1)
  await assert.rejects(show('k'), /question about closing it/)
  await show('gone')
})

test('pay: a yes in the window about paying starts nothing once the plugin has gone', async () => {
  const starts: string[] = []
  const { settings, data } = readChat({ defaultPool: 'api' }, '')
  const backing = {
    app: { workspace: { on: () => ({}), offref: () => undefined }, vault: { configDir: '.obsidian' }, secretStorage: { getSecret: () => 'made-up-marker', setSecret: () => undefined } },
    chatSettings: settings,
    chatData: data,
    chatEngine: { start: async (o: { pool: Pool }) => { starts.push(o.pool); throw new Error('not needed further') } },
    persist: () => undefined,
    vaultPath: () => process.cwd(),
  }
  const pay = async (gone: boolean): Promise<string[]> => {
    const tools: string[] = []
    const host = new Host(backing as unknown as HostBacking)
    host.useTools({ register: async key => { tools.push(key); return undefined }, release: () => undefined, stop: async () => undefined })
    const start = host.start({ agentId: 'claude-code', pool: 'api', cwd: process.cwd(), key: 'k' })
    const window = (globalThis as unknown as { lgWindow: { done(value: string): void } }).lgWindow
    if (gone) host.dispose()
    window.done('')
    await assert.rejects(start, gone ? /switched off/ : /not needed further/)
    return tools
  }
  assert.deepEqual([await pay(false), starts], [['k'], ['api']])
  assert.deepEqual([await pay(true), starts], [[], ['api']])
})

// ---- The queue (plan G3 to G6), on the real engine

// A turn whose text names 'wait X' stays open until the test writes go-X (or Stop cancels it); 'boom' fails, 'limit' hits the account
// limit the first time. With 'steer' it offers _session/steering: 'refuse' is refused, 'odd' answered as no adapter would.
const QUEUE_AGENT = `
import { appendFileSync, existsSync, writeFileSync } from 'node:fs'
import { createInterface } from 'node:readline'
const steering = process.argv[2] === 'steer'
const send = m => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', ...m }) + '\\n')
const calls = (m, p) => appendFileSync('calls.log', JSON.stringify({ m, p }) + '\\n')
let open
const end = stopReason => { const { id, timer } = open; clearInterval(timer); open = undefined; send({ id, result: { stopReason } }) }
createInterface({ input: process.stdin }).on('line', line => {
  let msg
  try { msg = JSON.parse(line) } catch { return }
  const text = (msg.params?.prompt ?? []).filter(b => b.type === 'text').map(b => b.text).join('')
  if (text.includes('die')) process.exit(3)
  if (msg.method === 'initialize') send({ id: msg.id, result: { protocolVersion: 1, agentCapabilities: { sessionCapabilities: { resume: {} }, promptCapabilities: { image: true } }, authMethods: [], ...(steering ? { _meta: { steering: { supported: true } } } : {}) } })
  else if (msg.method === 'session/new') send({ id: msg.id, result: { sessionId: 'q-' + process.pid } })
  else if (msg.method === 'session/resume') send({ id: msg.id, result: {} })
  else if (msg.method === 'session/cancel') { if (open) end('cancelled') }
  else if (msg.method === '_session/steering') {
    calls(msg.method, msg.params)
    if (text.includes('refuse')) send({ id: msg.id, error: { code: -32602, message: 'not now' } })
    else send({ id: msg.id, result: { outcome: !open ? 'promptRequired' : text.includes('odd') ? 'startedNewTurn' : 'injected' } })
  } else if (msg.method === 'session/prompt') {
    calls(msg.method, msg.params)
    if (text.includes('boom')) return send({ id: msg.id, error: { code: -32603, message: 'boom' } })
    if (text.includes('no reason')) return send({ id: msg.id, result: {} })
    if (text.includes('limit') && !existsSync('limit-was-hit')) {
      writeFileSync('limit-was-hit', '')
      return send({ id: msg.id, error: { code: -32603, message: 'usage limit reached' } })
    }
    const wait = /wait (\\w+)/.exec(text)
    if (wait === null) return send({ id: msg.id, result: { stopReason: 'end_turn' } })
    open = { id: msg.id, timer: setInterval(() => { if (existsSync('go-' + wait[1])) end('end_turn') }, 20) }
  } else if (msg.id !== undefined) send({ id: msg.id, error: { code: -32601, message: 'no such method' } })
})
`

const pause = (ms: number): Promise<void> => new Promise(resolve => setTimeout(resolve, ms))

async function until(what: string, ok: () => boolean): Promise<void> {
  const end = Date.now() + 15_000
  while (!ok()) {
    if (Date.now() > end) throw new Error(`gave up waiting for ${what}`)
    await pause(20)
  }
}

const hidden = (el: El | null): boolean => el !== null && (el.classes.has('lgc-chat-off') || hidden(el.parentElement))

// A folder and an engine for one test. One hook, so that every agent is stopped before its folder goes.
function queueRoom(t: { after(f: () => void): void }) {
  const dir = mkdtempSync(join(tmpdir(), 'lean-gate-queue-'))
  const engine = createEngine()
  t.after(() => {
    engine.stopAll()
    rmSync(dir, { recursive: true, force: true, maxRetries: 12, retryDelay: 250 })
  })
  return { dir, engine }
}

// A chat on the real engine, and what the owner does with its queue.
function queueChat(t: { after(f: () => void): void }, o: { steer?: boolean; store?: { queues: SavedQueues }; room?: ReturnType<typeof queueRoom>; handing?: () => void } = {}) {
  const { dir, engine } = o.room ?? queueRoom(t)
  const script = join(dir, 'agent.mjs')
  writeFileSync(script, QUEUE_AGENT)
  const agent: ChatAgent = { id: 'claude-code', name: 'Claude Code', command: process.execPath, args: o.steer === true ? [script, 'steer'] : [script], keyVars: [], enabled: true, pools: ['account', 'api'] }
  const c = setup(t, 'account', true, o.store)
  c.s.agents = [agent]
  c.s.folder = dir
  c.s.real = async start => {
    const chat = await engine.start({ agent, pool: start.pool, env: envFor(process.env, agent, 'account', undefined, undefined), cwd: start.cwd, ...(start.resume === undefined ? {} : { resume: start.resume }) })
    const send = chat.send.bind(chat)
    chat.send = (text, images) => {
      o.handing?.()
      return send(text, images)
    }
    return chat
  }
  const log = (): { m: string; p: { prompt: { type: string; text?: string }[]; _meta?: unknown } }[] =>
    existsSync(join(dir, 'calls.log')) ? readFileSync(join(dir, 'calls.log'), 'utf8').trim().split('\n').map(l => JSON.parse(l) as ReturnType<typeof log>[number]) : []
  const words = (method: string): string[] => log().filter(l => l.m === method).map(l => l.p.prompt.flatMap(b => b.text ?? []).join(''))
  const rows = (): string[] => c.all().filter(el => el.classes.has('lgc-queue-text')).map(el => el.textContent)
  const buttons = (label: string): El[] => c.all().filter(el => el.tag === 'button' && el.own === label && !hidden(el) && !el.disabled)
  const key = (): void => {
    for (const f of c.box().heard.get('keydown') ?? []) f({ key: 'Enter', shiftKey: false, isComposing: false, preventDefault: () => undefined })
  }
  return {
    ...c,
    dir,
    log,
    rows,
    buttons,
    key,
    enter(text: string): void {
      c.box().value = text
      key()
    },
    press(label: string, nth = 0): void {
      const button = buttons(label).at(nth)
      assert.ok(button !== undefined, `there is a button ${label}`)
      for (const f of button.heard.get('click') ?? []) f({})
    },
    held: (): string => c.all().find(el => el.classes.has('lgc-queue-why'))?.textContent ?? '',
    prompts: (): string[] => words('session/prompt'),
    steered: (): string[] => words('_session/steering'),
    release: (name: string): void => writeFileSync(join(dir, `go-${name}`), ''),
    // Sends a message whose turn stays open, and waits until the agent has it.
    async running(text: string): Promise<void> {
      const before = words('session/prompt').length
      c.box().value = text
      key()
      await until('the turn to begin', () => words('session/prompt').length > before && c.conv.info().state === 'working')
    },
  }
}

test('queue: messages typed while a turn runs go one at a time, in order, and Enter twice adds nothing', async t => {
  const q = queueChat(t)
  // Twice on a chat that is idle: the first press sends, the second finds nothing new in the box.
  q.enter('wait 1')
  q.key()
  await until('the turn', () => q.prompts().length === 1)
  q.enter('two')
  q.key()
  q.enter('three')
  assert.deepEqual(q.rows(), ['two', 'three'])
  assert.equal(q.box().value, '')
  assert.equal(q.conv.info().queued, 2)
  await pause(200)
  assert.deepEqual(q.prompts(), ['wait 1'])
  q.release('1')
  await until('the queue to go', () => q.prompts().length === 3)
  await pause(200)
  assert.deepEqual([q.prompts(), q.rows(), q.conv.info().queued], [['wait 1', 'two', 'three'], [], undefined])
})

test('queue: a queued message edited in place goes with the new words, and waits while it is edited', async t => {
  const q = queueChat(t)
  await q.running('wait 1')
  q.enter('two')
  q.press('Edit')
  q.release('1')
  await until('the turn to end', () => q.conv.info().state === 'idle')
  await pause(200)
  assert.deepEqual([q.prompts(), q.held()], [['wait 1'], 'Waiting for your edit.'])
  const editor = q.all().find(el => el.attrs.get('aria-label') === 'Edit the queued message')
  assert.ok(editor !== undefined)
  assert.equal(editor.value, 'two')
  editor.value = 'two, better'
  q.press('Save')
  await until('the edited message', () => q.prompts().length === 2)
  assert.deepEqual(q.prompts(), ['wait 1', 'two, better'])
})

test('queue: after Stop or a failed turn nothing goes until Send queue is pressed', async t => {
  const q = queueChat(t)
  await q.running('wait 1')
  q.enter('boom')
  q.enter('three')
  q.press('Stop')
  await until('the stop', () => q.conv.info().state === 'idle')
  await pause(200)
  assert.deepEqual([q.prompts(), q.held()], [['wait 1'], 'Held. You pressed Stop.'])
  // A new message typed while the queue waits goes now, and the queue stays held.
  q.enter('now')
  await until('the new message', () => q.prompts().length === 2)
  await until('its turn to end', () => q.conv.info().state === 'idle')
  assert.deepEqual([q.prompts(), q.rows()], [['wait 1', 'now'], ['boom', 'three']])
  assert.ok(q.says('The queued messages stay held'))
  q.press('Send queue')
  await until('the failure', () => q.held() === 'Held. The turn failed.')
  await pause(200)
  assert.deepEqual([q.prompts(), q.rows()], [['wait 1', 'now', 'boom'], ['three']])
})

test('queue: a turn that ends without saying how holds the queue', async t => {
  const q = queueChat(t)
  await q.running('wait 1')
  q.enter('no reason')
  q.enter('three')
  q.release('1')
  await until('the hold', () => q.held() === 'Held. The agent did not say how the turn ended.')
  await pause(200)
  assert.deepEqual([q.prompts(), q.rows()], [['wait 1', 'no reason'], ['three']])
})

test('queue: a message refused for the account limit goes back to the front, and Continue sends it first', async t => {
  const q = queueChat(t)
  await q.running('wait 1')
  q.enter('limit me')
  q.enter('after')
  q.release('1')
  await until('the limit', () => q.held() === 'Held. The account limit is reached.')
  await pause(200)
  assert.deepEqual([q.prompts(), q.rows()], [['wait 1', 'limit me'], ['limit me', 'after']])
  q.press('Claude Code (API key) (today $0)')
  await until('the refused message', () => q.prompts().length === 3)
  await until('its turn to end', () => q.conv.info().state === 'idle')
  await pause(200)
  // It goes with the other pool; the one after it waits for Send queue.
  assert.deepEqual([q.prompts()[2]?.endsWith('limit me'), q.rows(), q.page()], [true, ['after'], 'claude-code api'])
  assert.ok(q.held().startsWith('Held.'))
})

test('queue: a switch to the API key holds what waits', async t => {
  const q = queueChat(t)
  await q.running('wait 1')
  q.enter('two')
  q.press('Edit')
  q.release('1')
  await until('the turn to end', () => q.conv.info().state === 'idle')
  await q.click('API')
  await until('the switch', () => q.conv.info().pool === 'api' && q.conv.info().state === 'idle')
  assert.equal(q.page(), 'claude-code api')
  q.press('Save')
  await pause(300)
  assert.deepEqual([q.prompts(), q.held(), q.rows()], [['wait 1'], 'Held. This chat is now paid with the API key.', ['two']])
  q.press('Send queue')
  await until('the queued message', () => q.prompts().length === 2)
  assert.ok(q.prompts()[1]?.endsWith('two'))
})

test('queue: after a reload the queue comes back with its session, held, without what looks like a secret', async t => {
  const store = { queues: {} as SavedQueues }
  const room = queueRoom(t)
  const q = queueChat(t, { store, room })
  await q.running('wait 1')
  // Made at run time, so no key-shaped string stands in the file.
  const secret = `key AKIA${'Q'.repeat(16)}`
  q.enter('two')
  q.enter(secret)
  assert.ok(q.says('It looks like it holds a secret: not saved'))
  q.press('Stop')
  await until('the stop', () => q.conv.info().state === 'idle')
  const session = q.conv.info().sessionId ?? ''
  assert.deepEqual(kept(store.queues, session)?.items, [{ text: 'two' }])
  assert.doesNotMatch(JSON.stringify(store.queues), /AKIA/)
  q.conv.dispose()
  const again = queueChat(t, { store, room })
  await again.open({ resume: session })
  assert.deepEqual([again.rows(), again.held()], [['two'], 'Held. These waited when the chat was closed.'])
  await pause(200)
  assert.equal(again.prompts().length, 1)
  again.press('Send queue')
  await until('the saved message', () => again.prompts().length === 2)
  assert.equal(again.prompts()[1], 'two')
  await until('the queue to be written out', () => kept(store.queues, session) === undefined)
})

test('queue: on disk a message is on its way before it is handed over, and one read back so waits for the owner', async t => {
  const store = { queues: {} as SavedQueues }
  const room = queueRoom(t)
  const written: unknown[] = []
  const q = queueChat(t, { store, room, handing: () => written.push(Object.values(store.queues)[0]?.items) })
  await q.running('wait 1')
  const session = q.conv.info().sessionId ?? ''
  q.enter('two')
  q.release('1')
  await until('the queued message', () => q.prompts().length === 2 && q.conv.info().state === 'idle')
  assert.deepEqual([written.at(-1), kept(store.queues, session)], [[{ text: 'two', going: true }], undefined])
  q.conv.dispose()
  // What a stop between the two writes leaves behind.
  store.queues = { [session]: { at: 1, items: [{ text: 'two', going: true }, { text: 'three' }] } }
  const again = queueChat(t, { store, room })
  await again.open({ resume: session })
  again.press('Send queue')
  await until('the warning', () => again.held() === 'Held. The first message may have been sent already: use Send now or Remove on it.')
  await pause(200)
  assert.equal(again.prompts().length, 2)
  assert.ok(again.says('It may have been sent already'))
  again.press('Remove')
  again.press('Send queue')
  await until('the next one', () => again.prompts().length === 3)
  assert.equal(again.prompts()[2], 'three')
})

test('queue: Send now puts a message into the running turn, and it stays queued when the agent does not take it', async t => {
  const q = queueChat(t, { steer: true })
  await q.running('wait 1')
  q.enter('into the turn')
  q.enter('later')
  q.press('Send now')
  await until('the steering', () => q.steered().length === 1 && q.rows().length === 1)
  assert.deepEqual(q.log().find(l => l.m === '_session/steering')?.p._meta, { steering: { idleBehavior: 'promptRequired' } })
  assert.deepEqual([q.steered(), q.rows(), q.says('Sent into the running turn')], [['into the turn'], ['later'], true])
  q.enter('refuse this')
  q.press('Send now', 1)
  await until('the refusal', () => q.says('Not sent into the running turn'))
  assert.deepEqual([q.rows(), q.held()], [['later', 'refuse this'], ''])
  q.enter('odd one')
  q.press('Send now', 2)
  await until('the unknown answer', () => q.held().startsWith('Held.'))
  assert.deepEqual([q.rows(), q.held()], [['later', 'refuse this', 'odd one'], 'Held. It is not known whether the message reached the agent.'])
  assert.equal(q.prompts().length, 1)
  // It may have been read, so Send queue does not send it a second time.
  q.press('Remove', 0)
  q.press('Remove', 0)
  q.press('Send queue')
  q.release('1')
  await until('the warning', () => q.held() === 'Held. The first message may have been sent already: use Send now or Remove on it.')
  await pause(200)
  assert.deepEqual([q.prompts().length, q.rows()], [1, ['odd one']])
})

test('queue: closing names only what would be lost of a queue, and the question fits it', async t => {
  const q = queueChat(t)
  await q.running('wait 1')
  q.enter('two')
  assert.deepEqual(q.conv.closing(), [])
  q.enter(`key AKIA${'Q'.repeat(16)}`)
  const lost = '1 queued message that looks like it holds a secret would be lost: not saved.'
  assert.deepEqual(q.conv.closing(), [lost])
  await q.conv.startWith({})
  assert.deepEqual([q.s.asked.at(-1)?.yes, q.s.asked.at(-1)?.lines.at(-1)], ['Open anyway', lost])
})

test('queue: an agent with no steering offers no Send now while a turn runs', async t => {
  const q = queueChat(t)
  await q.running('wait 1')
  q.enter('two')
  assert.equal(q.buttons('Send now').length, 0)
  assert.equal(q.buttons('Edit').length, 1)
  q.release('1')
  await until('the queued message', () => q.prompts().length === 2)
})

test('queue: what lean-gate tells goes ahead of the queue; after Stop it is held with it, and only what is told after that goes', async t => {
  const q = queueChat(t)
  await q.running('wait 1')
  q.enter('mine')
  await q.conv.tell('The request was approved and ran.')
  assert.deepEqual(q.rows(), ['The request was approved and ran.', 'mine'])
  q.release('1')
  await until('both', () => q.prompts().length === 3)
  assert.deepEqual(q.prompts(), ['wait 1', 'The request was approved and ran.', 'mine'])
  assert.ok(q.says('From lean-gate'))
  await until('idle', () => q.conv.info().state === 'idle')
  await q.running('wait 2')
  q.enter('held one')
  await q.conv.tell('Told before Stop.')
  q.press('Stop')
  await until('the stop', () => q.conv.info().state === 'idle')
  await pause(200)
  assert.deepEqual([q.prompts().length, q.rows(), q.held()], [4, ['Told before Stop.', 'held one'], 'Held. You pressed Stop.'])
  // The owner answers a request now: that press is fresh, so its answer goes and the older one stays.
  await q.conv.tell('Told while held.')
  await until('the told message', () => q.prompts().length === 5)
  await pause(200)
  assert.deepEqual([q.prompts()[4], q.rows(), q.held()], ['Told while held.', ['Told before Stop.', 'held one'], 'Held. You pressed Stop.'])
  // Told in a turn that is stopped while the queue is held already: held too.
  await q.running('wait 3')
  await q.conv.tell('Told in the next turn.')
  q.press('Stop')
  await until('the second stop', () => q.conv.info().state === 'idle')
  await pause(200)
  assert.deepEqual([q.prompts().length, q.rows()], [6, ['Told before Stop.', 'Told in the next turn.', 'held one']])
  q.press('Send queue')
  await until('the queue', () => q.prompts().length === 9)
  assert.deepEqual(q.prompts().slice(6), ['Told before Stop.', 'Told in the next turn.', 'held one'])
})

test('queue: what lean-gate tells starts no session after the agent stopped, and does not go to the API key by itself', async t => {
  const q = queueChat(t, { steer: true })
  await q.running('wait 1')
  await q.conv.tell('Told before it stopped.')
  q.enter('die')
  q.press('Send now', 1)
  await until('the end of the program', () => q.conv.info().state === 'ended')
  await assert.rejects(q.conv.tell('Told after it stopped.'))
  await pause(300)
  assert.deepEqual([q.s.starts.length, q.prompts(), q.rows()], [1, ['wait 1'], ['Told before it stopped.', 'die']])
  const paid = queueChat(t)
  await paid.send('one')
  await until('the turn to end', () => paid.prompts().length === 1 && paid.conv.info().state === 'idle')
  let yes = (): void => undefined
  paid.s.hold = new Promise<void>(resolve => (yes = resolve))
  await paid.click('API')
  await paid.conv.tell('Told while the owner is asked about paying.')
  yes()
  await until('the switch', () => paid.conv.info().pool === 'api' && paid.conv.info().state === 'idle')
  await pause(300)
  assert.deepEqual([paid.prompts(), paid.held()], [['one'], 'Held. This chat is now paid with the API key.'])
})

test('a picture pasted before the chat has started goes with the message sent right after it, and one that fails keeps the message', async t => {
  const make = globalThis.createEl
  const canvas = { getContext: () => ({ fillRect: () => undefined, drawImage: () => undefined }), toDataURL: () => 'data:image/png;base64,QUJD' }
  Object.assign(globalThis, {
    createEl: (tag: string, o?: Opts) => (tag === 'canvas' ? canvas : new El(tag, o)),
    createImageBitmap: async (f: { bad?: boolean }) => {
      await pause(50)
      if (f.bad === true) throw new Error('not a picture')
      return { width: 1, height: 1, close: () => undefined }
    },
  })
  t.after(() => Object.assign(globalThis, { createEl: make }))
  const q = queueChat(t)
  const paste = (bad: boolean): void => {
    for (const f of q.box().heard.get('paste') ?? []) f({ clipboardData: { files: [{ type: 'image/png', size: 10, bad }] }, preventDefault: () => undefined })
  }
  paste(true)
  q.enter('look')
  await until('the reason', () => q.says('not a picture'))
  await pause(100)
  assert.deepEqual([q.prompts(), q.box().value], [[], 'look'])
  paste(false)
  paste(false)
  q.key()
  q.key()
  await until('the message', () => q.prompts().length === 1)
  await until('its turn to end', () => q.conv.info().state === 'idle')
  await pause(100)
  assert.deepEqual(q.log().map(l => l.p.prompt.map(b => b.type)), [['image', 'image', 'text']])
  assert.equal(q.box().value, '')
})

test('a resumed session draws the answer of a request as words of lean-gate, not of the owner', async t => {
  const c = setup(t, 'account', true)
  await c.send('one')
  c.s.heard?.({ kind: 'text', id: 'u1', role: 'user', text: 'lean-gate: the owner approved your request "Push" (2026-12-24-101500-push). It ran.' })
  assert.equal(c.count('From lean-gate'), 1)
  c.s.heard?.({ kind: 'text', id: 'u2', role: 'user', text: 'the owner approved your request' })
  assert.equal(c.count('From lean-gate'), 1)
})

test('Play: a click of the pointer on a page that has just scrolled by itself runs nothing, a key and a page that stands still do', async () => {
  let moved = Date.now()
  const app = { get workspace() { throw new Error('no terminal here') } }
  const root = new El('div')
  const blocks = new CodeBlocks(app as unknown as App, root as unknown as HTMLElement, () => tmpdir(), () => moved)
  blocks.draw(root as unknown as HTMLElement, { lang: process.platform === 'win32' ? 'cmd' : 'bash', s: 'git status' })
  const play = root.all().find(el => el.tag === 'button' && el.attrs.get('aria-label')?.startsWith('Run in a') === true)
  const note = (): string => root.all().find(el => el.tag === 'div' && el.classes.has('lgc-code-note'))?.own ?? ''
  const click = (e: { isTrusted: boolean; detail: number }): void => {
    for (const f of play?.heard.get('click') ?? []) f(e)
  }
  click({ isTrusted: false, detail: 0 })
  assert.equal(note(), '')
  click({ isTrusted: true, detail: 1 })
  assert.match(note(), /^Nothing was run: /)
  click({ isTrusted: true, detail: 0 })
  assert.equal(note(), 'Opening a terminal tab...')
  await until('the end of the try', () => note() !== 'Opening a terminal tab...')
  moved = 0
  click({ isTrusted: true, detail: 1 })
  assert.equal(note(), 'Opening a terminal tab...')
  await until('the end of the try', () => note() !== 'Opening a terminal tab...')
})

test('queue: Ask about this note while busy keeps the note and the selection as they were', async t => {
  const q = queueChat(t)
  await q.running('wait 1')
  await q.conv.askAbout('notes/a.md', 'picked words')
  q.enter('what is this')
  assert.deepEqual(q.rows(), ['what is this'])
  q.release('1')
  await until('the question', () => q.prompts().length === 2)
  assert.equal(q.prompts()[1], 'Open note: notes/a.md\nSelected text:\n> picked words\n\nwhat is this')
  // The next message is an ordinary one: the note went with the queued question.
  await until('idle', () => q.conv.info().state === 'idle')
  q.enter('plain')
  await until('the plain message', () => q.prompts().length === 3)
  assert.equal(q.prompts()[2], 'plain')
})
