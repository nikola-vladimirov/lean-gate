import { expect, test } from 'claude-code/testing'

import { mapUpdate, newState, taskOf, workOf, type MapState } from './chat-map'
import type { ChatEvent, ChatInfo } from './chat-types'
import { samples } from './probe/running-samples'
import { ChatWork, Running, canStop, headline, howToStop, isOutputFile, stateWords } from './running'
import type { RunInfo } from './terminal'

// The engine as chat.ts runs it, fed with what the real adapter sent.
const engine = (root: string): MapState => Object.assign(newState(), { root })
type Sample = { sdk: unknown } | { update: unknown }
const play = (s: MapState, messages: readonly Sample[]): ChatEvent[] =>
  messages.flatMap(m => ('sdk' in m ? taskOf(s, m.sdk) : [...mapUpdate(s, m.update), ...workOf(s, m.update)]))
const feed = (work: ChatWork, events: ChatEvent[], now: number): void => {
  for (const e of events) if (e.kind === 'work') work.fact(e, now)
}
// Up to the first end: two commands and two agents run, and the agents run a command of their own inside their turn.
const firstEnd = samples.main.findIndex(m => 'sdk' in m && m.sdk?.message.subtype === 'task_updated')
const started = samples.main.slice(0, firstEnd)
const ends = samples.main.slice(firstEnd)

const listed = (work: ChatWork, now: number) => work.strip(now).map(i => [i.kind, i.title, i.state])
const byTitle = (work: ChatWork, now: number) => Object.fromEntries(work.strip(now).map(i => [i.title, i.state]))

const run = (over: Partial<RunInfo>): RunInfo => ({ id: 'run-1', title: 'npm run dev', command: 'npm run dev', cwd: 'C:/x', where: 'background', state: 'running', ...over })
const chat = (key: string, over: Partial<ChatInfo> = {}): ChatInfo => ({ key, title: key, agentId: 'claude-code', pool: 'account', cwd: 'C:/x', state: 'idle', lastActivity: 0, ...over })

test('G7: background commands and agents are listed while they run; a command inside a turn is not; each ends as the adapter said', () => {
  const s = engine('session-1')
  const work = new ChatWork()
  feed(work, play(s, started), 1000)
  expect(listed(work, 2000)).toEqual([
    ['process', 'node wait.mjs 25 0 bgok', 'running'],
    ['process', 'node wait.mjs 8 1 bgfail', 'running'],
    ['agent', 'slow reply', 'running'],
    ['agent', 'stop me', 'running'],
  ])
  expect([...s.working].sort()).toEqual(['task-1', 'task-2', 'task-3', 'task-4'])
  const [ok, , agent] = work.strip(2000)
  expect(ok).toMatchObject({ output: 'C:\\tmp\\tasks\\task-1.output', started: 1000 })
  expect(agent).toMatchObject({ card: 'task-3', cancel: 'task-3' })
  expect(work.strip(2000).map(canStop)).toEqual([false, false, true, true])
  expect(howToStop(ok!)).toBe('To stop it, ask the agent in this chat, or close the chat.')

  feed(work, play(s, ends), 3000)
  expect(byTitle(work, 3000)).toEqual({ 'node wait.mjs 25 0 bgok': 'done', 'node wait.mjs 8 1 bgfail': 'failed', 'slow reply': 'done', 'stop me': 'stopped' })
  expect(s.working.size).toBe(0)
})

test('G8: a good one leaves the strip after a minute, a failed one stays until dismissed, and Home keeps today\'s', () => {
  const work = new ChatWork()
  feed(work, play(engine('session-1'), samples.main), 3000)
  expect(work.strip(3000 + 59_000).length).toBe(4)
  const after = work.strip(3000 + 61_000)
  expect(after.map(i => [i.title, i.state])).toEqual([['node wait.mjs 8 1 bgfail', 'failed']])
  work.dismiss(after[0]!.id)
  expect(work.strip(3000 + 61_000)).toEqual([])
  expect(work.today(3000 + 61_000).length).toBe(4)
  expect(work.today(3000 + 48 * 3_600_000)).toEqual([])
})

test('G7: the same one told twice is listed once; a resumed agent runs anew; the first end counts, but a failure after done does', () => {
  const work = new ChatWork()
  const s = engine('session-1')
  feed(work, play(s, started), 1000)
  feed(work, play(s, started), 5000)
  expect(work.strip(5000).map(i => i.started)).toEqual([1000, 1000, 1000, 1000])
  work.fact({ id: 'task-3', state: 'stopped' }, 6000)
  work.fact({ id: 'task-3', state: 'done' }, 7000)
  expect(work.strip(7000).find(i => i.id === 'task-3')).toMatchObject({ state: 'stopped', ended: 6000 })
  work.fact({ id: 'task-3', what: 'agent', state: 'running' }, 9000)
  expect(work.strip(9000).find(i => i.id === 'task-3')).toMatchObject({ state: 'running', started: 9000 })
  work.fact({ id: 'task-4', state: 'done' }, 9000)
  work.fact({ id: 'task-4', state: 'failed' }, 9100)
  expect(work.strip(9100).find(i => i.id === 'task-4')?.state).toBe('failed')
})

test('G7: a command that runs inside the turn is listed only once it goes to the background', () => {
  const work = new ChatWork()
  work.fact({ id: 'x', what: 'process', title: 'npm test', state: 'running', background: false }, 1)
  expect(work.strip(1)).toEqual([])
  expect(work.closing()).toEqual([])
  work.fact({ id: 'x', background: true }, 2)
  expect(listed(work, 2)).toEqual([['process', 'npm test', 'running']])
})

test('G7: the program ends: what it ran is ended, not running for ever; a cut off one stays and says it may still run', () => {
  const crashed = new ChatWork()
  feed(crashed, play(engine('session-1'), started), 1000)
  crashed.end(true, 5000)
  expect(crashed.strip(10 * 60_000).map(i => [i.state, stateWords(i)])).toEqual(Array(4).fill(['stopped', 'cut off, may still be running']))
  expect(crashed.closing()).toEqual([])
  const closed = new ChatWork()
  feed(closed, play(engine('session-1'), started), 1000)
  closed.end(false, 5000)
  expect(closed.strip(5000).map(stateWords)).toEqual(Array(4).fill('stopped'))
  expect(closed.strip(5000 + 61_000)).toEqual([])
})

test('G7: a saved session replayed shows nothing running: not its agents, not the task it left unfinished', () => {
  const s = engine('session-1')
  s.replay = true
  const replayed = play(s, samples.agents.replayed)
  expect(replayed.filter(e => e.kind === 'work')).toEqual([])
  expect(play(s, started).filter(e => e.kind === 'work')).toEqual([])
  s.replay = false
  const work = new ChatWork()
  feed(work, play(s, samples.agents.after), 1)
  feed(work, play(engine('session-3'), samples.unfinished.after), 1)
  expect(work.today(1)).toEqual([])
})

// Built here, not recorded: the tool call whose id the task names comes before it, titled with the command.
test('G7: a background command is named by its command, hidden characters shown; its description only when the call was not seen', () => {
  const s = engine('session-1')
  mapUpdate(s, { sessionId: 'session-1', update: { sessionUpdate: 'tool_call', toolCallId: 'c1', title: 'npm run dev\u202e --port 3000', kind: 'execute', status: 'pending' } })
  const work = new ChatWork()
  const task = (task_id: string, tool_use_id: string) => ({ sessionId: 'session-1', message: { type: 'system', subtype: 'task_started', task_id, tool_use_id, description: 'Start the dev server', task_type: 'local_bash', is_backgrounded: true } })
  feed(work, [...taskOf(s, task('a', 'c1')), ...taskOf(s, task('b', 'unseen'))], 1)
  expect(work.strip(1).map(i => i.title)).toEqual(['npm run dev\\u{202e} --port 3000', 'Start the dev server'])
})

test('G7: a task message of another session, or one that is not a task, is left out', () => {
  expect(play(engine('someone-else'), started).filter(e => e.kind === 'work' && e.what === 'process')).toEqual([])
  expect(taskOf(engine('session-1'), { sessionId: 'session-1', message: { type: 'system', subtype: 'task_started', task_id: '../x', task_type: 'local_bash' } })).toEqual([])
  expect(taskOf(engine('session-1'), { sessionId: 'session-1', message: { type: 'system', subtype: 'task_started', task_id: 'a', skip_transcript: true } })).toEqual([])
  expect(taskOf(engine('session-1'), 'junk')).toEqual([])
})

test('G7: the agent stopping its own command when asked ends it as stopped', () => {
  const work = new ChatWork()
  feed(work, play(engine('session-2'), samples.askedToStop), 1)
  expect(listed(work, 1)).toEqual([['process', 'node wait.mjs 90 0 askstop', 'stopped']])
})

test('G7: a terminal run is a background process of its chat: it ends by its exit, a stop or its closed tab', () => {
  const work = new ChatWork()
  work.runs([run({}), run({ id: 'run-2', title: 'watch', where: 'tab' })], 1)
  const [mine, tab] = work.strip(1)
  expect([mine!.kind, canStop(mine!), canStop(tab!)]).toEqual(['process', true, false])
  expect(howToStop(tab!)).toBe('To stop it, close its terminal tab.')
  work.runs([run({ state: 'done', exit: 1 }), run({ id: 'run-2', title: 'watch', where: 'tab', state: 'closed' })], 2)
  expect(byTitle(work, 2)).toEqual({ 'npm run dev': 'failed', watch: 'stopped' })
  const other = new ChatWork()
  other.runs([run({}), run({ id: 'run-2', title: 'b' })], 1)
  other.runs([run({ state: 'done', exit: 0 }), run({ id: 'run-2', title: 'b', state: 'done', exit: 'stopped' })], 2)
  expect(byTitle(other, 2)).toEqual({ 'npm run dev': 'done', b: 'stopped' })
})

test('G7: a side session runs while its chat works, waits when it needs the owner, and ends done, failed or closed', () => {
  const work = new ChatWork()
  const side = (state: ChatInfo['state'], over: Partial<ChatInfo> = {}) => chat('s1', { title: 'Look it up', parent: 'main', state, ...over })
  work.sides([side('new')], 1)
  expect(work.strip(1)).toEqual([])
  work.sides([side('working')], 2)
  work.sides([side('needs-you')], 3)
  expect(listed(work, 3)).toEqual([['side', 'Look it up', 'waiting']])
  work.sides([side('idle')], 4)
  work.sides([side('ended')], 5)
  expect(listed(work, 5)).toEqual([['side', 'Look it up', 'done']])
  work.sides([side('working')], 6)
  work.sides([side('idle', { failed: true })], 7)
  expect(listed(work, 7)).toEqual([['side', 'Look it up', 'failed']])
  work.sides([side('working')], 8)
  work.sides([side('ended')], 9)
  expect(listed(work, 9)).toEqual([['side', 'Look it up', 'failed']])
  work.sides([side('working')], 10)
  work.sides([], 11)
  expect(listed(work, 11)).toEqual([['side', 'Look it up', 'stopped']])
})

test('G7: closing a chat names only its program\'s own work, never a terminal run or a side session', () => {
  const work = new ChatWork()
  feed(work, play(engine('session-1'), started), 1)
  work.runs([run({})], 1)
  work.sides([chat('s1', { parent: 'main', state: 'working' })], 1)
  expect(work.closing()).toEqual(['Background process: node wait.mjs 25 0 bgok', 'Background process: node wait.mjs 8 1 bgfail', 'Agent: slow reply', 'Agent: stop me'])
})

test('G7: the closed strip says how many run and the first of them, else what failed', () => {
  const work = new ChatWork()
  work.fact({ id: 'a', what: 'process', title: 'npm run dev', state: 'running', background: true }, 0)
  work.fact({ id: 'b', what: 'agent', title: 'review', state: 'running' }, 1000)
  expect(headline(work.strip(180_000), 180_000)).toEqual({ count: '2 running: ', title: 'npm run dev', time: '3 min' })
  work.fact({ id: 'a', state: 'done' }, 180_000)
  work.fact({ id: 'b', state: 'failed' }, 181_000)
  expect(headline(work.strip(181_000), 181_000)).toEqual({ count: '1 failed: ', title: 'review', time: '3 min' })
  expect(headline([], 0)).toEqual({ count: '', title: '', time: '' })
})

test('G7: only a task\'s own output file is read', () => {
  expect(isOutputFile('C:\\tmp\\claude\\s\\tasks\\abc.output', 'abc')).toBe(true)
  expect(isOutputFile('/tmp/claude/s/tasks/abc.output', 'abc')).toBe(true)
  for (const path of ['C:\\tmp\\tasks\\other.output', 'tasks/abc.output', 'C:\\tmp\\tasks\\..\\abc.output', 'C:\\Credentials\\tasks\\abc.output', '\\\\host\\share\\tasks\\abc.output', '//host/share/tasks/abc.output']) {
    expect(isOutputFile(path, 'abc')).toBe(false)
  }
})

test('G7: the store follows a chat\'s program to its end, stops one thing only, and lists every chat for Home', async () => {
  let chats: ChatInfo[] = [chat('main', { title: 'Main chat' })]
  let now = 1000
  const shown: string[] = []
  const stopped: string[] = []
  let runs: RunInfo[] = []
  const running = new Running({ chats: () => chats, show: async key => void shown.push(key) }, () => now)
  running.useTerminal({
    list: key => (key === 'main' ? runs : []),
    read: async () => ({ info: run({}), text: 'listening' }),
    stop: (_key, id) => stopped.push(id) > 0,
    reveal: async () => undefined,
    onChange: () => () => undefined,
  })
  let listener: (e: ChatEvent) => void = () => undefined
  running.attach('main', { openAgent: card => void shown.push(`card ${card}`), stopAgent: async session => void stopped.push(session) })
  running.follow('main', { on: l => ((listener = l), () => undefined) })
  let heard = 0
  running.onChange(() => heard++)

  listener({ kind: 'work', id: 'task-9', what: 'agent', title: 'review', state: 'running', card: 'task-9', cancel: 'task-9' })
  runs = [run({})]
  chats = [...chats, chat('side', { title: 'Side', parent: 'main', state: 'working' })]
  running.changed()
  expect(running.strip('main').map(i => i.kind)).toEqual(['agent', 'side', 'process'])
  expect(running.closing('main')).toEqual(['Agent: review'])
  expect(heard > 0).toBe(true)

  const [agent, side, process] = running.strip('main')
  await running.stop('main', agent!)
  await running.stop('main', process!)
  expect(stopped).toEqual(['task-9', 'run-1'])
  await running.open('main', agent!)
  await running.open('main', side!)
  expect(shown).toEqual(['card task-9', 'side'])
  expect(await running.runOutput('main', 'run-1')).toBe('listening')

  now = 2000
  listener({ kind: 'work-end', cut: false })
  // A late word of the program that ended brings nothing back to life.
  listener({ kind: 'work', id: 'task-9', what: 'agent', state: 'running' })
  expect(running.closing('main')).toEqual([])
  expect(running.home().map(r => [r.chat, r.item.title, r.item.state, r.open])).toEqual([
    ['Main chat', 'Side', 'running', true],
    ['Main chat', 'npm run dev', 'running', true],
    ['Main chat', 'review', 'stopped', true],
  ])

  // The chat closed: what it finished stays for Home, under its name.
  chats = []
  running.detach('main')
  expect(running.home().map(r => [r.chat, r.item.title, r.item.state, r.open])).toEqual([
    ['Main chat', 'npm run dev', 'running', false],
    ['Main chat', 'review', 'stopped', false],
    ['Main chat', 'Side', 'stopped', false],
  ])
})
