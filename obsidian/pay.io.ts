// Which pool pays for a chat, and which one its page shows (run by io-check.mjs under plain node, no browser and no agent): a real
// Conversation on a page that keeps only elements, words and clicks, with a host that notes every start and every message.
import assert from 'node:assert/strict'
import test from 'node:test'
import type { App } from 'obsidian'

import type { Chat, ChatAgent, ChatEvent, ChatHost, Pool } from './chat-types'
import { Conversation } from './conversation'
import { Host, type HostBacking } from './host'
import { readChat } from './host-parts'
import { addCost } from './ledger'
import { Running } from './running'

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
// that asks about paying.
function setup(t: { after(f: () => void): void }, setting: Pool, key: boolean) {
  const s = { setting, key, yes: true, agents: [agentOf('claude-code', 'Claude Code', ['account', 'api']), agentOf('opencode', 'OpenCode', ['account'])], went: [] as string[], starts: [] as string[], limit: false, usd: undefined as number | undefined, hold: Promise.resolve(), heard: undefined as ((e: ChatEvent) => void) | undefined, answered: [] as unknown[] }
  const host = {
    agents: () => s.agents,
    defaultAgentId: () => 'claude-code',
    defaultPool: () => s.setting,
    apiAllowed: () => (s.key ? { ok: true } : { ok: false, why: NO_KEY }),
    async start(o: { agentId: string; pool: Pool; resume?: string }): Promise<Chat> {
      await s.hold
      if (o.pool === 'api' && !s.key) throw new Error(NO_KEY)
      if (o.pool === 'api' && !s.yes) throw new Error('Cancelled. The API key was not used.')
      s.starts.push(`${o.agentId} ${o.pool}${o.resume === undefined ? '' : ` ${o.resume}`}`)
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
    workStyle: () => ({ ponytail: { level: 'off', where: [] }, grill: { when: 'off' } }),
    limits: () => undefined,
    onLimits: () => () => undefined,
    projectFolder: () => 'C:/work',
    noteOpen: () => undefined,
    confirm: () => Promise.resolve(true),
    todayUsd: () => 0,
    sessionUsd: () => 0,
    preferredConfig: () => ({}),
    saveSession: () => undefined,
    releaseTools: () => undefined,
    handoff: () => 'summary',
    running: new Running({ chats: () => [], show: () => Promise.resolve() }),
  }
  const root = new El('div')
  const conv = new Conversation({} as App, host as unknown as ChatHost, root as unknown as HTMLElement, 'k')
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
