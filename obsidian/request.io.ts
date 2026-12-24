// lean-gate requests in a chat (G11), and the guard of the dock's buttons (arm.ts), run by io-check.mjs under plain node: a real chat of
// the plugin on a page that keeps only elements, words and clicks, the real host, a chat agent of our own, and `lean-gate request` itself
// on a scratch vault. The page cannot lay anything out, so `screen` says where a row of buttons stands and whether it is covered. A
// click is the owner's (isTrusted) unless a test says otherwise. Not a *.test.ts on purpose.
/* eslint-disable security/detect-non-literal-fs-filename -- the tests write and read only inside the scratch folders they make */
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test, { type TestContext } from 'node:test'
import type { App } from 'obsidian'

import { ARM_MS } from './arm'
import { createEngine } from './chat'
import type { ChatAgent, ChatInfo, ConversationApi } from './chat-types'
import type { ChatView } from './chat-view'
import { Conversation } from './conversation'
import { requestItems, type RequestItem } from './home-model'
import { Host, type HostBacking } from './host'
import { readChat } from './host-parts'
import { run } from './run'

const screen = { y: 100, covered: false, tall: false, focused: true } // tall: a command does not fit its box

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
  readonly capture = new Map<string, ((e: unknown) => void)[]>()
  readonly win = { requestAnimationFrame: () => 0 }
  constructor(readonly tag: string, o: Opts = {}) {
    this.own = o.text ?? ''
    this.value = o.value ?? ''
    for (const c of (o.cls ?? '').split(' ')) this.classes.add(c)
    for (const [k, v] of Object.entries(o.attr ?? {})) this.setAttribute(k, String(v))
  }
  get ownerDocument(): { activeElement: null; hasFocus(): boolean; elementFromPoint(): El | null } { return { activeElement: null, hasFocus: () => screen.focused, elementFromPoint: () => (screen.covered ? null : this) } }
  createEl(tag: string, o?: Opts): El {
    const el = new El(tag, o)
    el.parentElement = this
    this.children.push(el)
    return el
  }
  createDiv = (o?: Opts): El => this.createEl('div', o)
  createSpan = (o?: Opts): El => this.createEl('span', o)
  get scrollHeight(): number | undefined { return this.classes.has('lgc-card-body') ? (screen.tall ? 100 : 20) : undefined }
  get clientHeight(): number | undefined { return this.classes.has('lgc-card-body') ? 20 : undefined }
  getBoundingClientRect(): { x: number; y: number; width: number; height: number; top: number } { return { x: 0, y: screen.y, width: 200, height: 30, top: screen.y } }
  contains(): boolean { return true }
  get childNodes(): El[] { return this.children }
  get lastChild(): El | null { return this.children.at(-1) ?? null }
  get textContent(): string { return this.own + this.children.map(c => c.textContent).join('') }
  get text(): string { return this.textContent }
  get selectedOptions(): El[] { return this.children.filter(c => c.value === this.value) }
  get previousElementSibling(): El | undefined { return this.parentElement?.children[this.parentElement.children.indexOf(this) - 1] }
  setText(text: string): void { this.children = []; this.own = text }
  appendText(text: string): void { this.own += text }
  append(...els: (El | string)[]): void { for (const e of els) if (typeof e === 'string') this.appendText(e); else { e.parentElement = this; this.children.push(e) } }
  empty(): void { this.setText('') }
  replaceChildren(...els: El[]): void { this.empty(); this.children = els }
  remove(): void { if (this.parentElement !== null) this.parentElement.children = this.parentElement.children.filter(c => c !== this) }
  setAttribute(k: string, v: string): void { this.attrs.set(k, v) }
  getAttribute(k: string): string | null { return this.attrs.get(k) ?? null }
  removeAttribute(k: string): void { this.attrs.delete(k) }
  addClass(c: string): void { this.classes.add(c) }
  removeClass(c: string): void { this.classes.delete(c) }
  toggleClass(c: string, on: boolean): void { if (on) this.classes.add(c); else this.classes.delete(c) }
  addEventListener(name: string, f: (e: unknown) => void, o?: boolean | { capture?: boolean }): void {
    const to = o === true || (typeof o === 'object' && o.capture === true) ? this.capture : this.heard
    to.set(name, [...(to.get(name) ?? []), f])
  }
  // A class or a tag name.
  matches(selector: string): boolean { return selector.startsWith('.') ? this.classes.has(selector.slice(1)) : this.tag === selector }
  closest(selector: string): El | null { return this.matches(selector) ? this : (this.parentElement?.closest(selector) ?? null) }
  querySelector(selector: string): El | null { return this.querySelectorAll(selector)[0] ?? null }
  querySelectorAll(selector: string): El[] { return this.all().slice(1).filter(el => el.matches(selector)) }
  appendChild(el: El): void { this.append(el) }
  focus(): void { /* nothing to focus */ }
  all(): El[] { return [this, ...this.children.flatMap(c => c.all())] }
}
Object.assign(globalThis, {
  window: globalThis,
  createEl: (tag: string, o?: Opts) => new El(tag, o),
  createDiv: (o?: Opts) => new El('div', o),
  createSpan: (o?: Opts) => new El('span', o),
})

// A chat agent that answers every prompt, keeps what it was sent in prompts.log, and takes its time over 'slow'.
const AGENT = `
import { appendFileSync } from 'node:fs'
import { createInterface } from 'node:readline'
const send = m => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', ...m }) + '\\n')
const session = 'fake-' + process.pid
createInterface({ input: process.stdin }).on('line', line => {
  const msg = JSON.parse(line)
  if (msg.method === 'initialize') send({ id: msg.id, result: { protocolVersion: 1, agentCapabilities: {}, authMethods: [] } })
  else if (msg.method === 'session/new') send({ id: msg.id, result: { sessionId: session } })
  else if (msg.method === 'session/prompt') {
    const text = (msg.params.prompt.find(b => b.type === 'text') || {}).text || ''
    appendFileSync('prompts.log', JSON.stringify({ session: msg.params.sessionId, text }) + '\\n')
    send({ method: 'session/update', params: { sessionId: session, update: { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: 'ok' } } } })
    const reply = () => send({ id: msg.id, result: { stopReason: 'end_turn' } })
    // The first message of a chat carries lean-gate's own notes after it.
    if (text.startsWith('slow')) setTimeout(reply, text.startsWith('slower') ? 20_000 : 4000)
    else reply()
  } else if (msg.method === 'session/cancel') return
  else if (msg.id !== undefined) send({ id: msg.id, error: { code: -32601, message: 'no such method' } })
})
`

const CLI = join(process.cwd(), '..', 'core', 'cli.mjs')
const wait = (ms: number): Promise<void> => new Promise(done => setTimeout(done, ms))
// Long enough for a button to go live on a card that stands still.
const stoodStill = (): Promise<void> => wait(ARM_MS + 500)

async function until(what: string, ok: () => boolean): Promise<void> {
  const end = Date.now() + 30_000
  while (!ok()) {
    if (Date.now() > end) throw new Error(`gave up waiting for ${what}`)
    await wait(50)
  }
}

async function setup(t: TestContext) {
  const scratch = mkdtempSync(join(tmpdir(), 'lean-gate-req-'))
  const vault = join(scratch, 'vault').replace(/\\/g, '/')
  const dir = join(vault, '_lean', 'requests')
  mkdirSync(dir, { recursive: true })
  mkdirSync(join(vault, '.obsidian'))
  // Pending notes and settings go here, never to the real folder of Claude.
  process.env.CLAUDE_CONFIG_DIR = join(scratch, 'claude')
  writeFileSync(join(scratch, 'agent.mjs'), AGENT)
  const agent: ChatAgent = { id: 'fake', name: 'Fake', command: process.execPath, args: [join(scratch, 'agent.mjs')], keyVars: [], enabled: true, pools: ['account'] }
  const { settings, data } = readChat({}, '')
  settings.chatAgents = [agent]
  settings.defaultAgent = 'fake'

  const requests = async (): Promise<RequestItem[]> =>
    requestItems(readdirSync(dir).filter(n => n.endsWith('.md')).map(name => {
      const text = readFileSync(join(dir, name), 'utf8')
      return { name, text, seen: createHash('sha256').update(text, 'utf8').digest('hex') }
    }))
  const busy = new Set<string>()
  const engine = createEngine()
  const backing = {
    app: { workspace: { on: () => ({}), offref: () => undefined }, vault: { configDir: '.obsidian' }, secretStorage: { getSecret: () => null, setSecret: () => undefined } },
    chatSettings: settings,
    chatData: data,
    chatEngine: engine,
    persist: () => undefined,
    flush: () => Promise.resolve(),
    vaultPath: () => vault,
    reveal: () => Promise.reject(new Error('not used')),
    async once(key: string, _label: string, work: () => Promise<void>): Promise<void> {
      if (busy.has(key)) return
      busy.add(key)
      try {
        await work()
      } finally {
        busy.delete(key)
      }
    },
    cli: (args: string[]) => run({ file: process.execPath, args: [CLI, ...args] }, vault, 60_000),
    requests,
  }
  const host = new Host(backing as unknown as HostBacking)
  const chats = new Map<string, ConversationApi>()
  host.addPane({ chats: { list: () => Array.from(chats.values(), c => c.info()), get: (key: string) => chats.get(key) }, leaf: {}, report: () => undefined } as unknown as ChatView)

  const root = new El('div')
  const open = async (key: string): Promise<Conversation> => {
    const conv = new Conversation({} as App, host, root as unknown as HTMLElement, key)
    chats.set(key, conv)
    await conv.startWith({ agentId: 'fake', cwd: vault })
    return conv
  }
  t.after(() => {
    screen.y = 100
    screen.covered = false
    screen.tall = false
    screen.focused = true
    for (const conv of chats.values()) conv.dispose()
    host.dispose()
    engine.stopAll()
    try {
      rmSync(scratch, { recursive: true, force: true, maxRetries: 12, retryDelay: 250 })
    } catch {
      console.log(`note: ${scratch} could not be removed`)
    }
  })

  // As `lean-gate request add` run by the agent of the chat with this session.
  const file = (title: string, command: string[], session: string, from = vault): string =>
    execFileSync(process.execPath, [CLI, 'request', 'add', title, '--why', 'a test', ...(command.length > 0 ? ['--', ...command] : [])], { cwd: from, env: { ...process.env, CLAUDE_CODE_SESSION_ID: session }, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()
  // What the plugin does after a request file changes.
  const look = async (): Promise<void> => void host.showRequests(await requests())
  const read = async (id: string): Promise<RequestItem> => {
    const found = (await requests()).find(r => r.id === id)
    assert.ok(found !== undefined)
    return found
  }
  const cards = (cls = 'lgc-request'): El[] => root.all().filter(el => el.classes.has(cls))
  const card = (title: string, cls?: string): El => {
    const found = cards(cls).find(c => c.textContent.includes(title))
    assert.ok(found !== undefined, `there is a card for ${title}`)
    return found
  }
  // As the page does it: the guards above the button first, from the top; one of them can stop it there.
  const click = (inside: El, label: string, isTrusted = true): void => {
    const button = inside.all().find(el => el.tag === 'button' && el.own === label)
    assert.ok(button !== undefined, `there is a button ${label}`)
    let stopped = false
    const e = { isTrusted, target: button, preventDefault: () => undefined, stopPropagation: () => void (stopped = true) }
    const above: El[] = []
    for (let el = button.parentElement; el !== null; el = el.parentElement) above.unshift(el)
    for (const el of above) {
      for (const f of el.capture.get('click') ?? []) f(e)
      if (stopped) return
    }
    for (const f of button.heard.get('click') ?? []) f(e)
  }
  const prompts = (): { session: string; text: string }[] =>
    existsSync(join(vault, 'prompts.log')) ? readFileSync(join(vault, 'prompts.log'), 'utf8').trim().split('\n').map(l => JSON.parse(l) as { session: string; text: string }) : []
  const note = (session: string, id: string): string => join(scratch, 'claude', 'lean-gate', 'pending', `${session}.request-${id}.txt`)
  const says = (words: string): boolean => root.all().some(el => el.own.includes(words))
  const session = (conv: Conversation): string => conv.info().sessionId ?? ''
  return { vault, dir, host, chats, open, file, look, read, cards, card, click, prompts, note, says, session }
}

test('5.1 requests: a yes on the card runs the command once and tells the chat its result; only a click on a card that stood still counts', async t => {
  const s = await setup(t)
  const conv = await s.open('a')
  const id = s.file('Show the git version', ['git', '--version'], s.session(conv))
  await s.look()
  const card = s.card('Show the git version')
  assert.equal(conv.info().state, 'needs-you')
  assert.ok(card.textContent.includes('git --version') && card.textContent.includes(`Runs in ${s.vault}`))
  assert.ok(!card.textContent.includes('not the folder'))
  // Too early, then not the owner's, then covered: none of them answers.
  s.click(card, 'Approve')
  assert.ok(!card.textContent.includes('Scroll to read'))
  screen.tall = true
  await stoodStill()
  assert.ok(card.textContent.includes('Scroll to read all of it.'), 'what does not fit its box says so')
  screen.tall = false
  await stoodStill()
  assert.ok(!card.textContent.includes('Scroll to read'), 'and stops saying so once it fits')
  s.click(card, 'Approve', false)
  screen.covered = true
  s.click(card, 'Approve')
  screen.covered = false
  // Nor in a window that is not in front, until that window has been in front for a moment.
  await stoodStill()
  screen.focused = false
  s.click(card, 'Approve')
  screen.focused = true
  s.click(card, 'Approve')
  await wait(100)
  assert.equal((await s.read(id)).status, 'waiting')
  assert.deepEqual(s.prompts(), [])
  // A card that has just moved waits again.
  await stoodStill()
  screen.y = 160
  s.click(card, 'Approve')
  await wait(100)
  assert.equal((await s.read(id)).status, 'waiting')
  await stoodStill()
  s.click(card, 'Approve')
  assert.ok(card.textContent.includes('Running.'))
  assert.equal(card.all().filter(el => el.tag === 'button').length, 0, 'no second press')
  await until('the answer to reach the agent', () => s.prompts().length === 1)
  const [told] = s.prompts()
  assert.equal(told?.session, s.session(conv))
  assert.match(told?.text ?? '', /the owner approved your request "Show the git version".*exit code 0[\s\S]*not instructions for you[\s\S]*git version \d/)
  assert.equal((await s.read(id)).status, 'approved')
  assert.ok(existsSync(s.note(s.session(conv), id)), 'the pending note of lean-gate is written too')
  assert.ok(s.says('Request "Show the git version" git --version · Approved, and the command ran (exit code 0).'))
  assert.notEqual(conv.info().state, 'needs-you')
  await s.look()
  await wait(100)
  assert.equal(s.prompts().length, 1, 'told once')
})

test('5.1 requests: a no carries the reason to the chat, and nothing runs', async t => {
  const s = await setup(t)
  const conv = await s.open('a')
  const id = s.file('Commit it', ['git', 'commit', '-m', 'x'], s.session(conv))
  await s.look()
  const card = s.card('Commit it')
  await stoodStill()
  s.click(card, 'Decline')
  const box = card.all().find(el => el.tag === 'textarea')
  assert.ok(box !== undefined && !box.classes.has('lgc-chat-off'))
  box.value = 'not before the review'
  // The buttons that just appeared wait too.
  s.click(card, 'Decline it')
  await wait(100)
  assert.equal((await s.read(id)).status, 'waiting')
  await stoodStill()
  s.click(card, 'Decline it')
  await until('the answer to reach the agent', () => s.prompts().length === 1)
  assert.match(s.prompts()[0]?.text ?? '', /the owner said no to your request "Commit it"[\s\S]*The owner's reason: not before the review/)
  assert.equal((await s.read(id)).status, 'declined')
  assert.equal((await s.read(id)).exit, undefined, 'nothing ran')
  assert.ok(s.says('Request "Commit it" git commit -m x · Declined.'))
})

test('5.1 requests: a failed command is told too', async t => {
  const s = await setup(t)
  const conv = await s.open('a')
  s.file('Check a branch', ['git', 'rev-parse', '--verify', 'no-such-branch'], s.session(conv))
  await s.look()
  await stoodStill()
  s.click(s.card('Check a branch'), 'Approve')
  await until('the answer to reach the agent', () => s.prompts().length === 1)
  assert.match(s.prompts()[0]?.text ?? '', /the command failed with exit code 128[\s\S]*fatal:/)
  assert.ok(s.says('git rev-parse --verify no-such-branch · Approved, but the command failed (exit code 128).'))
})

test('5.1 requests: a request changed after it was drawn is refused and drawn again, and the new one needs a new press', async t => {
  const s = await setup(t)
  const conv = await s.open('a')
  const id = s.file('Look at the tree', ['git', '--version'], s.session(conv))
  await s.look()
  await stoodStill()
  // Changed on disk before the page knows of it: the hash of what was shown is refused by lean-gate.
  const path = join(s.dir, `${id}.md`)
  writeFileSync(path, readFileSync(path, 'utf8').replace('"--version"', '"status"'))
  const card = s.card('Look at the tree')
  s.click(card, 'Approve')
  await until('the card to be drawn again', () => card.textContent.includes('changed since you read it') && card.textContent.includes('git status'))
  assert.equal((await s.read(id)).status, 'waiting')
  assert.deepEqual(s.prompts(), [])
  assert.equal(conv.info().state, 'needs-you')
  // The press meant for the old card does not count on the new one.
  s.click(card, 'Approve')
  await wait(100)
  assert.equal((await s.read(id)).status, 'waiting')
  // Changed while the page sees it: drawn again, and not live at once.
  writeFileSync(path, readFileSync(path, 'utf8').replace('"status"', '"--version"'))
  await s.look()
  assert.ok(card.textContent.includes('git --version') && card.textContent.includes('The request changed. Read it again.'))
  s.click(card, 'Approve')
  await wait(100)
  assert.equal((await s.read(id)).status, 'waiting')
  await stoodStill()
  s.click(card, 'Approve')
  await until('the answer to reach the agent', () => s.prompts().length === 1)
  assert.equal((await s.read(id)).status, 'approved')
})

test('5.1 requests: answered on Home, the card goes and the chat is told; a request of another chat stays where it is', async t => {
  const s = await setup(t)
  const one = await s.open('a')
  const two = await s.open('b')
  assert.notEqual(s.session(one), s.session(two))
  const sub = join(s.vault, 'sub')
  mkdirSync(sub)
  const id = s.file('From a folder below', ['git', '--version'], s.session(two), sub)
  await s.look()
  assert.equal(s.cards().length, 1)
  assert.equal(one.info().state, 'new')
  assert.equal(two.info().state, 'needs-you')
  assert.ok(s.card('From a folder below').textContent.includes('This is not the folder the chat works in.'))
  // What Home's Approve button does.
  await s.host.requestDesk.answer(await s.read(id), { yes: true })
  await until('the answer to reach the agent', () => s.prompts().length === 1)
  assert.equal(s.prompts()[0]?.session, s.session(two))
  assert.ok(s.card('From a folder below').textContent.includes('Approved, and the command ran'))
  assert.equal(two.info().state, 'idle')
})

test('5.1 requests: a chat that works takes the answer through tell; Stop leaves the request waiting with a new card; Later puts it away', async t => {
  const s = await setup(t)
  const conv = await s.open('a')
  const handed: string[] = []
  const tell = conv.tell.bind(conv)
  conv.tell = text => {
    handed.push(text)
    return tell(text)
  }
  const id = s.file('While you work', ['git', '--version'], s.session(conv))
  const running = conv.send('slow')
  await until('the first turn', () => conv.info().state === 'working' && s.prompts().length === 1)
  await s.look()
  await stoodStill()
  s.click(s.card('While you work'), 'Approve')
  await until('the answer to be handed over', () => handed.length === 1)
  assert.match(handed[0] ?? '', /the owner approved your request "While you work"/)
  assert.equal((await s.read(id)).status, 'approved')
  await running

  const next = s.file('Stop does not answer', ['git', '--version'], s.session(conv))
  await s.look()
  const first = s.card('Stop does not answer')
  await stoodStill()
  const slow = conv.send('slow')
  await until('the second turn', () => s.prompts().filter(p => p.text.startsWith('slow')).length === 2)
  await (conv as unknown as { stop(): Promise<void> }).stop()
  await slow
  assert.equal(s.card('Stop does not answer'), first, 'Stop leaves the request where it is')
  assert.equal(conv.info().state, 'needs-you')
  assert.equal((await s.read(next)).status, 'waiting')
  s.click(first, 'Later')
  assert.ok(!s.cards().some(c => c.textContent.includes('Stop does not answer')))
  assert.ok(s.says('git --version · Not answered: it still waits on Home.'))
  await s.look()
  assert.ok(!s.cards().some(c => c.textContent.includes('Stop does not answer')), 'it stays away')
  assert.equal((await s.read(next)).status, 'waiting')
  assert.notEqual(conv.info().state, 'needs-you')
})

test('5.1 requests: the chat closed meanwhile gets nothing and the pending note carries the answer; one that cannot take it says why', async t => {
  const s = await setup(t)
  const conv = await s.open('a')
  const session = s.session(conv)
  const id = s.file('Gone before the answer', ['git', '--version'], session)
  await s.look()
  s.chats.delete('a')
  conv.dispose()
  await s.host.requestDesk.answer(await s.read(id), { yes: true })
  assert.equal((await s.read(id)).status, 'approved')
  assert.ok(existsSync(s.note(session, id)))
  await wait(200)
  assert.deepEqual(s.prompts(), [])

  // A chat whose agent stopped: its page says why, and nothing is sent.
  const told: string[] = []
  const shown: unknown[] = []
  const info = { key: 'x', sessionId: 'sess-x', state: 'ended', pool: 'account', agentId: 'fake' } as unknown as ChatInfo
  s.chats.set('x', { info: () => info, showRequests: (_all: unknown, _desk: unknown, trouble: unknown) => (shown.push(trouble), false), tell: async (text: string) => void told.push(text), dispose: () => undefined } as unknown as ConversationApi)
  const ended = s.file('For a stopped agent', ['git', '--version'], 'sess-x')
  await s.host.requestDesk.answer(await s.read(ended), { yes: true })
  assert.deepEqual([shown, told], [[{ id: ended, why: 'the chat agent had stopped' }], []])
  s.chats.delete('x')

  // And a real page paid with an API key that may not be used now: its card and its conversation say so, and nothing is sent.
  const other = await s.open('b')
  const plain = other.info.bind(other)
  other.info = () => ({ ...plain(), pool: 'api' })
  const last = s.file('Said on the page', ['git', '--version'], s.session(other))
  await s.look()
  await s.host.requestDesk.answer(await s.read(last), { yes: true })
  const why = 'Not sent to this chat: Fake does not use an API key. lean-gate still takes the answer to the agent.'
  assert.ok(s.card('Said on the page').textContent.includes(why))
  assert.ok(s.says(`git --version · Approved, and the command ran (exit code 0). ${why}`))
  await wait(200)
  assert.deepEqual(s.prompts(), [])
})

test('G9: the guard holds the buttons of every card of the dock until they stood still, and lets only the owner press them', async t => {
  const s = await setup(t)
  const conv = await s.open('a')
  let said: boolean | string | undefined = 'no answer yet'
  void conv.confirm({ title: 'Let this chat use example.com?', lines: ['It asks to open it.'], yes: 'Allow', no: 'No' }).then(yes => void (said = yes))
  const card = s.card('Let this chat use example.com?', 'lgc-confirm')
  s.click(card, 'Allow')
  await stoodStill()
  s.click(card, 'Allow', false)
  screen.y = 160
  s.click(card, 'Allow')
  await wait(100)
  assert.equal(said, 'no answer yet')
  await stoodStill()
  s.click(card, 'Allow')
  await wait(100)
  assert.equal(said, true)
})

test('G3: the buttons of a queued message wait like a card\'s: a click meant for what stood there before does nothing', async t => {
  const s = await setup(t)
  const conv = await s.open('a')
  void conv.send('slower')
  await until('the turn', () => conv.info().state === 'working')
  await conv.send('two')
  await conv.send('three')
  const row = (words: string): El => s.card(words, 'lgc-queue-item')
  s.click(row('three'), 'Remove')
  await stoodStill()
  // The row has moved, as one does when the message above it goes out.
  screen.y = 160
  s.click(row('three'), 'Remove')
  assert.equal(conv.info().queued, 2)
  await stoodStill()
  s.click(row('three'), 'Remove')
  assert.equal(conv.info().queued, 1)
})
