import { expect, test } from 'claude-code/testing'

import {
  MODEL_OPTION,
  askOf,
  capsOf,
  changeOf,
  changed,
  claudeCodeOf,
  configOf,
  contentOf,
  errorText,
  insideRoot,
  launchFor,
  limitRefusal,
  limitsOf,
  mapUpdate,
  mcpOf,
  modesOf,
  newState,
  normalize,
  parseShim,
  promptOf,
  questionOf,
  resumeHow,
  rowsOf,
  settingsOf,
  spentSince,
  startConfig,
  startProblem,
  steeredAs,
  tokensOf,
  turnDone,
  turnFailed,
  turnStart,
  visible,
  writeBlocked,
  type LaunchHost,
  type MapState,
} from './chat-map'
import type { ChatEvent } from './chat-types'
import { samples } from './probe/ask-samples'

// The shapes below follow what claude-agent-acp 0.118.1 sends (read from its code) and what the protocol library types; the 5.0 cards'
// tests use messages captured from it (probe/ask-samples.ts).
const note = (sessionId: string, update: Record<string, unknown>) => ({ sessionId, update })
const say = (text: string, extra: Record<string, unknown> = {}) => ({ sessionUpdate: 'agent_message_chunk', content: { type: 'text', text }, ...extra })
const fresh = (): MapState => {
  const s = newState()
  s.root = 'root'
  return s
}
const cost = (amount: number, currency = 'USD') => note('root', { sessionUpdate: 'usage_update', used: 1000, size: 200000, cost: { amount, currency } })

// ---- What an agent can do

const FULL_INIT = {
  protocolVersion: 1,
  agentCapabilities: {
    loadSession: true,
    promptCapabilities: { image: true, embeddedContext: true },
    quota: {},
    sessionCapabilities: { list: {}, resume: {}, close: {}, title: {} },
  },
  _meta: { sessionRead: { supported: true, subagents: {}, filters: { subagents: {} } }, steering: { supported: true } },
}
const NOTHING = { images: false, load: false, list: false, subagents: false, quota: false, steering: false }

test('steering: only the two answers the adapter gives are taken at their word', () => {
  expect(steeredAs({ outcome: 'injected' })).toBe('injected')
  expect(steeredAs({ outcome: 'promptRequired', reason: 'noRunningTurn' })).toBe('idle')
  expect(steeredAs({ outcome: 'startedNewTurn' })).toBe('unknown')
  expect(steeredAs(null)).toBe('unknown')
})

test('S1: what an agent can do is read from its initialize answer; an agent that offers nothing gets nothing', () => {
  expect(capsOf(FULL_INIT)).toEqual({ images: true, load: true, list: true, subagents: true, quota: true, steering: true })
  expect(capsOf({ protocolVersion: 1 })).toEqual(NOTHING)
  expect(capsOf('junk')).toEqual(NOTHING)
  expect(capsOf(null)).toEqual(NOTHING)
  // null means not offered, and resume alone is enough to reopen a session
  expect(capsOf({ agentCapabilities: { quota: null, sessionCapabilities: { list: null, resume: {} } } })).toEqual({ ...NOTHING, load: true })
  expect(capsOf({ agentCapabilities: { sessionCapabilities: { subagents: {} } } })).toEqual({ ...NOTHING, subagents: true })
  expect(resumeHow(FULL_INIT)).toBe('load')
  expect(resumeHow({ agentCapabilities: { sessionCapabilities: { resume: {} } } })).toBe('resume')
  expect(resumeHow({})).toBeUndefined()
})

test('S1: the modes of a session come from the answer to session/new, and a mode change keeps the list', () => {
  const answer = { sessionId: 's', modes: { currentModeId: 'default', availableModes: [{ id: 'default', name: 'Default' }, { id: 'plan', name: 'Plan' }, { name: 'no id' }] } }
  expect(modesOf(answer)).toEqual({ mode: 'default', modes: ['default', 'plan'] })
  expect(modesOf({ sessionId: 's' })).toBeUndefined()
  expect(modesOf(null)).toBeUndefined()
  const s = fresh()
  s.modes = ['default', 'plan']
  expect(mapUpdate(s, note('root', { sessionUpdate: 'current_mode_update', currentModeId: 'plan' }))).toEqual([{ kind: 'mode', mode: 'plan', modes: ['default', 'plan'] }])
  expect(mapUpdate(s, note('root', { sessionUpdate: 'current_mode_update' }))).toEqual([])
})

test('S1: slash commands become a list; a command without a name is skipped and a hint is kept', () => {
  const s = fresh()
  const update = {
    sessionUpdate: 'available_commands_update',
    availableCommands: [{ name: 'compact', description: 'Compact the chat', input: { hint: 'what to keep' } }, { name: 'init', description: 'Set up CLAUDE.md' }, { name: '', description: 'nameless' }, 'junk'],
  }
  expect(mapUpdate(s, note('root', update))).toEqual([
    { kind: 'commands', commands: [{ name: 'compact', description: 'Compact the chat', hint: 'what to keep' }, { name: 'init', description: 'Set up CLAUDE.md' }] },
  ])
})

// ---- Settings of the session (model, effort, speed, mode)

// What claude-agent-acp 0.118.1 and OpenCode 2.6.3 answered to session/new on this PC (2026-12-19), with neutral names for the models.
// Both send every setting as a select option; the boolean form only goes to a client that asks for it.
const CLAUDE_SETTINGS = [
  {
    id: 'model',
    name: 'Model',
    description: 'AI model to use',
    category: 'model',
    type: 'select',
    currentValue: 'big',
    options: [
      { value: 'default', name: 'Default (recommended)', description: 'Big 5' },
      { value: 'big', name: 'Big 5', description: 'For complex work' },
      { value: 'small', name: 'Small 5', description: 'Most efficient for simpler tasks' },
    ],
  },
  {
    id: 'effort',
    name: 'Effort',
    description: 'Available effort levels for this model',
    category: 'thought_level',
    type: 'select',
    currentValue: 'medium',
    options: [{ value: 'default', name: 'Default' }, { value: 'low', name: 'Low' }, { value: 'medium', name: 'Medium' }, { value: 'high', name: 'High' }],
  },
  { id: 'fast', name: 'Fast mode', category: 'speed', type: 'select', currentValue: 'off', options: [{ value: 'off', name: 'Off' }, { value: 'on', name: 'On' }] },
  { id: 'ultracode', name: 'Ultracode', category: 'model_config', type: 'select', currentValue: 'off', options: [{ value: 'on', name: 'On' }, { value: 'off', name: 'Off' }] },
  {
    id: 'mode',
    name: 'Mode',
    category: 'mode',
    type: 'select',
    currentValue: 'auto',
    options: [{ value: 'default', name: 'Manual', description: 'Always ask before making changes' }, { value: 'auto', name: 'Auto', description: 'The agent decides what to allow' }],
  },
]
const OPENCODE_SETTINGS = [
  {
    id: 'model',
    name: 'Model',
    category: 'model',
    type: 'select',
    currentValue: 'maker-cloud/small-1',
    options: [{ value: 'maker/big-1:latest', name: 'Maker / Big 1' }, { value: 'maker-cloud/small-1', name: 'Maker Cloud / Small 1' }],
  },
  { id: 'effort', name: 'Effort', category: 'thought_level', type: 'select', currentValue: 'default', options: [{ value: 'low', name: 'low' }, { value: 'high', name: 'high' }, { value: 'default', name: 'default' }] },
  { id: 'mode', name: 'Session Mode', category: 'mode', type: 'select', currentValue: 'build', options: [{ value: 'build', name: 'Build', description: 'The default agent.' }, { value: 'plan', name: 'Plan' }] },
]
const OLD_MODELS = { currentModelId: 'm1', availableModels: [{ modelId: 'm1', name: 'M one' }, { modelId: 'm2', name: 'M two', description: 'the second' }, { name: 'no id' }] }
// The ids of the settings in each config event, one text per event.
const ids = (events: ChatEvent[]): string[] => events.flatMap(e => (e.kind === 'config' ? [e.options.map(o => o.id).join(',')] : []))

test('S1: the settings of a session are its select options, in the agent\'s order, with the choices as the agent named them', () => {
  const found = settingsOf({ sessionId: 's', configOptions: CLAUDE_SETTINGS })
  expect(found.map(o => [o.id, o.category, o.current, o.values.length])).toEqual([
    ['model', 'model', 'big', 3],
    ['effort', 'thought_level', 'medium', 4],
    ['fast', 'speed', 'off', 2],
    ['ultracode', 'model_config', 'off', 2],
    ['mode', 'mode', 'auto', 2],
  ])
  expect(found[0]).toEqual({
    id: 'model',
    name: 'Model',
    category: 'model',
    current: 'big',
    values: [
      { id: 'default', name: 'Default (recommended)', description: 'Big 5' },
      { id: 'big', name: 'Big 5', description: 'For complex work' },
      { id: 'small', name: 'Small 5', description: 'Most efficient for simpler tasks' },
    ],
  })
  // A choice the agent gave no description for has none.
  expect(found[1]?.values[0]).toEqual({ id: 'default', name: 'Default' })
  expect(found[4]?.values[0]).toEqual({ id: 'default', name: 'Manual', description: 'Always ask before making changes' })
})

test('S1: an agent whose model ids hold slashes and colons, and whose mode is only a setting, is read the same way', () => {
  const found = settingsOf({ sessionId: 's', configOptions: OPENCODE_SETTINGS })
  expect(found.map(o => [o.id, o.category, o.name, o.current])).toEqual([
    ['model', 'model', 'Model', 'maker-cloud/small-1'],
    ['effort', 'thought_level', 'Effort', 'default'],
    ['mode', 'mode', 'Session Mode', 'build'],
  ])
  expect(found[0]?.values).toEqual([{ id: 'maker/big-1:latest', name: 'Maker / Big 1' }, { id: 'maker-cloud/small-1', name: 'Maker Cloud / Small 1' }])
})

test('S1: a boolean option, an option with nothing to choose and a repeated id are left out, a group is flattened, and a value counts once', () => {
  const options = [
    { id: 'think', name: 'Think', type: 'boolean', currentValue: true },
    { id: 'empty', name: 'Empty', type: 'select', currentValue: 'a', options: [] },
    { id: 'nocurrent', name: 'No current', type: 'select', options: [{ value: 'a', name: 'A' }] },
    {
      id: 'grouped',
      name: 'Grouped',
      type: 'select',
      category: 'model',
      currentValue: 'b',
      options: [
        { group: 'one', name: 'One', options: [{ value: 'a', name: 'A' }, { value: 'b', name: 'B' }] },
        { group: 'two', name: 'Two', options: [{ value: 'b', name: 'B again' }, { value: 'c', name: 'C' }] },
      ],
    },
    { id: 'grouped', name: 'Same id again', type: 'select', currentValue: 'a', options: [{ value: 'a', name: 'A' }] },
    { id: 'plain', currentValue: 'x', options: [{ value: 'x' }] },
    'junk',
    null,
    { id: '', currentValue: 'a', options: [{ value: 'a' }] },
  ]
  expect(configOf(options)).toEqual([
    { id: 'grouped', name: 'Grouped', category: 'model', current: 'b', values: [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }, { id: 'c', name: 'C' }] },
    { id: 'plain', name: 'plain', current: 'x', values: [{ id: 'x', name: 'x' }] },
  ])
  expect(configOf('junk')).toEqual([])
  expect(configOf(undefined)).toEqual([])
})

test('S1: a value the agent runs but does not list is shown as the current choice, and names are one short line', () => {
  const found = configOf([{ id: 'model', type: 'select', category: 'model', currentValue: 'old', options: [{ value: 'new', name: 'New\nname', description: 'two\nlines' }] }])
  expect(found[0]?.current).toBe('old')
  expect(found[0]?.values).toEqual([{ id: 'old', name: 'old' }, { id: 'new', name: 'New name', description: 'two lines' }])
})

test('S1: a very long list of models is cut at 500 choices, and a long list of options at 20', () => {
  const many = Array.from({ length: 800 }, (_, i) => ({ value: `m${i}`, name: `Model ${i}` }))
  expect(configOf([{ id: 'model', type: 'select', currentValue: 'm0', options: many }])[0]?.values.length).toBe(500)
  const options = Array.from({ length: 30 }, (_, i) => ({ id: `o${i}`, type: 'select', currentValue: 'a', options: [{ value: 'a' }] }))
  expect(configOf(options).length).toBe(20)
})

test('S1: the older models field becomes one model option, in front, unless the answer has a model option of its own', () => {
  expect(settingsOf({ sessionId: 's', models: OLD_MODELS })).toEqual([
    { id: MODEL_OPTION, name: 'Model', category: 'model', current: 'm1', values: [{ id: 'm1', name: 'M one' }, { id: 'm2', name: 'M two', description: 'the second' }] },
  ])
  const mode = { id: 'mode', name: 'Mode', category: 'mode', type: 'select', currentValue: 'a', options: [{ value: 'a', name: 'A' }] }
  expect(settingsOf({ models: OLD_MODELS, configOptions: [mode] }).map(o => o.id)).toEqual([MODEL_OPTION, 'mode'])
  expect(settingsOf({ models: OLD_MODELS, configOptions: CLAUDE_SETTINGS }).map(o => o.id)).toEqual(['model', 'effort', 'fast', 'ultracode', 'mode'])
  // No current model, no models, or nothing at all: nothing to choose.
  expect(settingsOf({ models: { availableModels: [{ modelId: 'x' }] } })).toEqual([])
  expect(settingsOf({ models: { currentModelId: 'x', availableModels: [] } })).toEqual([])
  expect(settingsOf({ sessionId: 's' })).toEqual([])
  expect(settingsOf(null)).toEqual([])
})

test('S1: the settings at the start are one event, none when the agent offers none, and they are kept as the state', () => {
  const s = fresh()
  expect(startConfig(s, { sessionId: 's' })).toEqual([])
  const events = startConfig(s, { sessionId: 's', configOptions: CLAUDE_SETTINGS })
  expect(events.length).toBe(1)
  expect(events[0]?.kind).toBe('config')
  expect(ids(events)).toEqual(['model,effort,fast,ultracode,mode'])
  expect(s.config.map(o => o.id)).toEqual(['model', 'effort', 'fast', 'ultracode', 'mode'])
})

test('S1: a config_option_update is the whole list; a model without effort levels takes that option away', () => {
  const s = fresh()
  startConfig(s, { configOptions: CLAUDE_SETTINGS })
  const next = CLAUDE_SETTINGS.filter(o => o.id !== 'effort').map(o => (o.id === 'model' ? { ...o, currentValue: 'small' } : o))
  const events = mapUpdate(s, note('root', { sessionUpdate: 'config_option_update', configOptions: next }))
  expect(ids(events)).toEqual(['model,fast,ultracode,mode'])
  expect(s.config.map(o => [o.id, o.current])).toEqual([['model', 'small'], ['fast', 'off'], ['ultracode', 'off'], ['mode', 'auto']])
})

test('S1: a subagent\'s own settings and an update with no list change nothing', () => {
  const s = fresh()
  startConfig(s, { configOptions: CLAUDE_SETTINGS })
  const fromChild = mapUpdate(s, note('kid1', { sessionUpdate: 'config_option_update', configOptions: [CLAUDE_SETTINGS[2]] }))
  expect(fromChild.filter(e => e.kind === 'config')).toEqual([])
  expect(mapUpdate(s, note('root', { sessionUpdate: 'config_option_update' }))).toEqual([])
  expect(mapUpdate(s, note('root', { sessionUpdate: 'config_option_update', configOptions: 'junk' }))).toEqual([])
  expect(s.config.map(o => o.id)).toEqual(['model', 'effort', 'fast', 'ultracode', 'mode'])
})

test('S1: the option made from the older models field stays through an update that has no model, and goes when the update has one', () => {
  const s = fresh()
  const mode = { id: 'mode', name: 'Mode', category: 'mode', type: 'select', currentValue: 'a', options: [{ value: 'a', name: 'A' }, { value: 'b', name: 'B' }] }
  startConfig(s, { models: OLD_MODELS, configOptions: [mode] })
  expect(ids(mapUpdate(s, note('root', { sessionUpdate: 'config_option_update', configOptions: [{ ...mode, currentValue: 'b' }] })))).toEqual([`${MODEL_OPTION},mode`])
  expect(ids(mapUpdate(s, note('root', { sessionUpdate: 'config_option_update', configOptions: [CLAUDE_SETTINGS[0], mode] })))).toEqual(['model,mode'])
})

test('S1: a change is allowed only for an option the agent offered and a value it listed; the older models field has its own request', () => {
  const s = fresh()
  startConfig(s, { configOptions: CLAUDE_SETTINGS })
  expect(changeOf(s, 'model', 'small')).toEqual({ route: 'config' })
  expect(changeOf(s, 'effort', 'high')).toEqual({ route: 'config' })
  expect(changeOf(s, 'nope', 'x')).toEqual({ problem: 'nope is not a setting of this chat agent.' })
  expect(changeOf(s, 'model', 'huge')).toEqual({ problem: 'huge is not a choice of Model.' })
  // A value of another option is not a value of this one.
  expect(changeOf(s, 'fast', 'high')).toEqual({ problem: 'high is not a choice of Fast mode.' })
  expect(changeOf(s, 'a\nb', 'x')).toEqual({ problem: 'a b is not a setting of this chat agent.' })
  expect(changeOf(fresh(), 'model', 'm1')).toEqual({ problem: 'model is not a setting of this chat agent.' })
  const old = fresh()
  startConfig(old, { models: OLD_MODELS })
  expect(changeOf(old, MODEL_OPTION, 'm2')).toEqual({ route: 'model' })
  expect(changeOf(old, MODEL_OPTION, 'm9')).toEqual({ problem: 'm9 is not a choice of Model.' })
})

test('S1: after a change the list the agent answered with is the truth; without a list the old one gets the new value', () => {
  const s = fresh()
  startConfig(s, { configOptions: CLAUDE_SETTINGS })
  const answer = { configOptions: CLAUDE_SETTINGS.filter(o => o.id !== 'effort').map(o => (o.id === 'model' ? { ...o, currentValue: 'small' } : o)) }
  expect(ids(changed(s, answer, 'model', 'small'))).toEqual(['model,fast,ultracode,mode'])
  expect(s.config.find(o => o.id === 'model')?.current).toBe('small')
  // An answer with no list, or an empty one, only changes the value that was asked for.
  const t = fresh()
  startConfig(t, { configOptions: CLAUDE_SETTINGS })
  expect(ids(changed(t, {}, 'effort', 'high'))).toEqual(['model,effort,fast,ultracode,mode'])
  expect(t.config.map(o => [o.id, o.current])).toEqual([['model', 'big'], ['effort', 'high'], ['fast', 'off'], ['ultracode', 'off'], ['mode', 'auto']])
  changed(t, { configOptions: [] }, 'fast', 'on')
  expect(t.config.find(o => o.id === 'fast')?.current).toBe('on')
  expect(t.config.length).toBe(5)
  const old = fresh()
  startConfig(old, { models: OLD_MODELS })
  changed(old, {}, MODEL_OPTION, 'm2')
  expect(old.config.map(o => [o.id, o.current])).toEqual([[MODEL_OPTION, 'm2']])
})

// ---- Text

test('S1: chunks of one message share an id, a given message id wins, and thoughts and subagents keep their own', () => {
  const s = fresh()
  expect(mapUpdate(s, note('root', say('Hel')))).toEqual([{ kind: 'text', id: 'root:agent:m1', role: 'agent', text: 'Hel' }])
  expect(mapUpdate(s, note('root', say('lo')))).toEqual([{ kind: 'text', id: 'root:agent:m1', role: 'agent', text: 'lo' }])
  // A thought in between is a message of its own, and the text after it is a new message.
  expect(mapUpdate(s, note('root', { sessionUpdate: 'agent_thought_chunk', content: { type: 'text', text: 'hmm' } }))).toEqual([
    { kind: 'text', id: 'root:thought:m2', role: 'thought', text: 'hmm' },
  ])
  expect(mapUpdate(s, note('root', say('again')))).toEqual([{ kind: 'text', id: 'root:agent:m3', role: 'agent', text: 'again' }])
  // A message id from the agent is used as it is, with the role in front, since a thought and an answer can share one id.
  expect(mapUpdate(s, note('root', say('x', { messageId: 'msg_1' })))).toEqual([{ kind: 'text', id: 'root:agent:msg_1', role: 'agent', text: 'x' }])
  expect(mapUpdate(s, note('root', say('y', { messageId: 'msg_1' })))).toEqual([{ kind: 'text', id: 'root:agent:msg_1', role: 'agent', text: 'y' }])
  // A tool call ends the message.
  mapUpdate(s, note('root', { sessionUpdate: 'tool_call', toolCallId: 't', title: 'Read', status: 'pending' }))
  expect(mapUpdate(s, note('root', say('after')))).toEqual([{ kind: 'text', id: 'root:agent:m4', role: 'agent', text: 'after' }])
  // Nothing to show, or something this pane does not show.
  expect(mapUpdate(s, note('root', say('')))).toEqual([])
  expect(mapUpdate(s, note('root', { sessionUpdate: 'agent_message_chunk', content: { type: 'image', data: 'AAAA', mimeType: 'image/png' } }))).toEqual([])
  expect(mapUpdate(s, note('root', { sessionUpdate: 'plan_update', entries: [] }))).toEqual([])
  expect(mapUpdate(s, note('root', { sessionUpdate: 'something_new' }))).toEqual([])
  expect(mapUpdate(s, { sessionId: 'root' })).toEqual([])
  expect(mapUpdate(s, 'junk')).toEqual([])
})

test('S1: what the owner typed is not shown twice during a live turn, but a replayed conversation shows both sides', () => {
  const s = fresh()
  const user = note('root', { sessionUpdate: 'user_message_chunk', content: { type: 'text', text: 'hello' }, messageId: 'u1' })
  s.replay = true
  expect(mapUpdate(s, user)).toEqual([{ kind: 'text', id: 'root:user:u1', role: 'user', text: 'hello' }])
  s.replay = false
  turnStart(s)
  expect(mapUpdate(s, user)).toEqual([])
  turnDone(s, { stopReason: 'end_turn' })
  expect(mapUpdate(s, user)).toEqual([{ kind: 'text', id: 'root:user:u1', role: 'user', text: 'hello' }])
})

// ---- Tools

test('S1: a tool call and its updates are one row that keeps its title; text and edits become its detail', () => {
  const s = fresh()
  expect(mapUpdate(s, note('root', { sessionUpdate: 'tool_call', toolCallId: 't1', title: 'Read src/a.ts', kind: 'read', status: 'pending' }))).toEqual([
    { kind: 'tool', id: 't1', title: 'Read src/a.ts', status: 'pending', toolKind: 'read' },
  ])
  const done = { sessionUpdate: 'tool_call_update', toolCallId: 't1', status: 'completed', title: null, content: [{ type: 'content', content: { type: 'text', text: 'line one' } }] }
  // the kind the call was announced with stays (the pane keeps an answer only when every call only looked)
  expect(mapUpdate(s, note('root', done))).toEqual([{ kind: 'tool', id: 't1', title: 'Read src/a.ts', status: 'completed', detail: 'line one', toolKind: 'read' }])
  // A later update without content keeps what was shown.
  expect(mapUpdate(s, note('root', { sessionUpdate: 'tool_call_update', toolCallId: 't1', status: 'failed' }))).toEqual([
    { kind: 'tool', id: 't1', title: 'Read src/a.ts', status: 'failed', detail: 'line one', toolKind: 'read' },
  ])
  // An edit carries its files for the diff view; a new file has nothing before, and a later update without a diff keeps them.
  const edit = { sessionUpdate: 'tool_call', toolCallId: 't2', title: 'Edit a.ts', status: 'in_progress', content: [{ type: 'diff', path: '/p/a.ts', oldText: 'a\nb', newText: 'a\nc' }, { type: 'diff', path: '/p/new.ts', oldText: null, newText: 'x' }, { type: 'diff' }] }
  const changes = [{ path: '/p/a.ts', before: 'a\nb', after: 'a\nc' }, { path: '/p/new.ts', after: 'x' }]
  expect(mapUpdate(s, note('root', edit))).toEqual([{ kind: 'tool', id: 't2', title: 'Edit a.ts', status: 'in_progress', changes }])
  expect(mapUpdate(s, note('root', { sessionUpdate: 'tool_call_update', toolCallId: 't2', status: 'completed', content: [{ type: 'content', content: { type: 'text', text: '```console\nok\n```' } }] }))).toEqual([
    { kind: 'tool', id: 't2', title: 'Edit a.ts', status: 'completed', detail: 'ok', changes },
  ])
  // A file too big to compare is cut just past the diff's limit, so the diff says it is too big.
  const huge = mapUpdate(s, note('root', { sessionUpdate: 'tool_call', toolCallId: 't3', content: [{ type: 'diff', path: '/p/big', newText: 'y'.repeat(600_000) }] }))[0]
  expect(huge?.kind === 'tool' ? huge.changes?.[0]?.after.length : -1).toBe(500_001)
  // An update of a call that was never announced still shows; a call without an id does not.
  expect(mapUpdate(s, note('root', { sessionUpdate: 'tool_call_update', toolCallId: 't9', status: 'completed' }))).toEqual([{ kind: 'tool', id: 't9', title: 'Tool', status: 'completed' }])
  expect(mapUpdate(s, note('root', { sessionUpdate: 'tool_call', title: 'no id' }))).toEqual([])
  // A long output is cut.
  const big = mapUpdate(s, note('root', { sessionUpdate: 'tool_call_update', toolCallId: 't1', content: [{ type: 'content', content: { type: 'text', text: 'x'.repeat(9000) } }] }))
  const row = big[0]
  expect(row?.kind === 'tool' ? row.detail?.length : -1).toBe(4000)
})

// ---- Subagents

const ANNOUNCE = { sessionUpdate: 'subagent_update', sessionId: 'kid1', title: 'Explore', description: 'Find the login code', capabilities: { cancel: {} }, state: { state: 'running' } }
const SENT = { sessionUpdate: 'session_message', messageId: 'toolu_9', senderSessionId: 'root', recipientSessionId: 'kid1', content: [{ type: 'text', text: 'Find the login code' }] }

test('S1: a subagent gets a card from its announcement, under the call that started it, and its words and tools carry its id', () => {
  const s = fresh()
  expect(mapUpdate(s, note('root', ANNOUNCE))).toEqual([{ kind: 'child', id: 'kid1', name: 'Explore', state: 'running' }])
  // The parent's view of the message that started it names the call (its id is the message id): the card goes under that call.
  expect(mapUpdate(s, note('root', SENT))).toEqual([{ kind: 'child', id: 'kid1', parentTool: 'toolu_9', name: 'Explore', state: 'running' }])
  // The subagent's own view of that message is its first line.
  expect(mapUpdate(s, note('kid1', { ...SENT, senderMessageId: 'toolu_9' }))).toEqual([
    { kind: 'text', id: 'kid1:msg:toolu_9', child: 'kid1', role: 'user', text: 'Find the login code' },
  ])
  expect(mapUpdate(s, note('kid1', say('Looking')))).toEqual([{ kind: 'text', id: 'kid1:agent:m1', child: 'kid1', role: 'agent', text: 'Looking' }])
  expect(mapUpdate(s, note('kid1', { sessionUpdate: 'tool_call', toolCallId: 'c1', title: 'Grep login', status: 'in_progress' }))).toEqual([
    { kind: 'tool', id: 'c1', child: 'kid1', title: 'Grep login', status: 'in_progress' },
  ])
})

test('S1: a subagent update that leaves a field out keeps its name and the call it belongs under', () => {
  const s = fresh()
  mapUpdate(s, note('root', ANNOUNCE))
  mapUpdate(s, note('root', SENT))
  const patch = { sessionUpdate: 'subagent_update', sessionId: 'kid1', description: 'other words', state: { state: 'idle', stopReason: 'end_turn' } }
  expect(mapUpdate(s, note('root', patch))).toEqual([{ kind: 'child', id: 'kid1', parentTool: 'toolu_9', name: 'Explore', state: 'done' }])
})

test('S1: a subagent state is shown in plain words', () => {
  const words: [Record<string, unknown>, string][] = [
    [{ state: 'running' }, 'running'],
    [{ state: 'idle', stopReason: 'end_turn' }, 'done'],
    [{ state: 'idle', stopReason: 'max_tokens' }, 'done'],
    [{ state: 'idle', stopReason: 'cancelled' }, 'stopped'],
    [{ state: 'idle', stopReason: 'error' }, 'failed'],
    [{ state: 'idle', stopReason: 'refusal' }, 'failed'],
    [{ state: 'requires_action' }, 'waiting'],
    [{ state: 'unknown' }, 'unknown'],
  ]
  for (const [state, word] of words) {
    expect(mapUpdate(fresh(), note('root', { sessionUpdate: 'subagent_update', sessionId: 'k', state }))).toEqual([{ kind: 'child', id: 'k', name: 'k', state: word }])
  }
})

test('S1: a subagent that was never announced still gets its card before its first words', () => {
  const events = mapUpdate(fresh(), note('ghost-session-1', say('hi')))
  expect(events[0]).toEqual({ kind: 'child', id: 'ghost-session-1', name: 'ghost-se', state: 'running' })
  expect(events[1]).toMatchObject({ kind: 'text', child: 'ghost-session-1', role: 'agent', text: 'hi' })
})

test('S1: a tool call that names a subagent session puts the card under it, once', () => {
  const s = fresh()
  mapUpdate(s, note('root', { sessionUpdate: 'subagent_update', sessionId: 'kid2' }))
  const wait = { sessionUpdate: 'tool_call', toolCallId: 't5', title: 'Wait for agent', status: 'in_progress', content: [{ type: 'session', sessionId: 'kid2' }] }
  expect(mapUpdate(s, note('root', wait))).toEqual([
    { kind: 'tool', id: 't5', title: 'Wait for agent', status: 'in_progress' },
    { kind: 'child', id: 'kid2', parentTool: 't5', name: 'kid2', state: 'running' },
  ])
  // A later call that only talks to it does not take it over.
  expect(mapUpdate(s, note('root', { ...wait, toolCallId: 't6' })).length).toBe(1)
})

// ---- Quota

const at = (iso: string): number => Math.floor(Date.parse(iso) / 1000)

test('S1: the quota snapshot becomes the 5-hour and 7-day bars; per-model and extra-usage pools are not the account windows', () => {
  const snapshot = {
    pools: [
      {
        poolId: 'plan',
        label: 'Plan usage',
        state: 'available',
        meters: [
          { meterId: 'five_hour', label: '5-hour limit', usedPercent: 12.5, window: 'PT5H', resetsAt: '2026-12-18T20:00:00.000Z', status: 'ok' },
          { meterId: 'seven_day', label: 'Weekly limit', usedPercent: 40, window: 'P7D', resetsAt: '2026-12-22T09:00:00.000Z', status: 'warning' },
          { meterId: 'seven_day_overage_included', usedPercent: 99, window: 'P7D' },
        ],
      },
      { poolId: 'seven_day_big', label: 'Big model weekly', meters: [{ meterId: 'seven_day', usedPercent: 90, window: 'P7D' }] },
      { poolId: 'extra_usage', label: 'Extra usage', state: 'available', meters: [{ meterId: 'monthly_cap', usedPercent: 10 }] },
    ],
  }
  expect(limitsOf(snapshot, 1000)).toEqual({
    fiveHour: { used: 0.125, resetsAt: at('2026-12-18T20:00:00.000Z'), status: 'ok' },
    sevenDay: { used: 0.4, resetsAt: at('2026-12-22T09:00:00.000Z'), status: 'warning' },
    at: 1000,
  })
  // A window that rejected the request with no percentage is full.
  const full = { pools: [{ poolId: 'plan', meters: [{ meterId: 'five_hour', status: 'exceeded', resetsAt: '2026-12-18T20:00:00.000Z' }] }] }
  expect(limitsOf(full, 5)).toEqual({ fiveHour: { used: 1, resetsAt: at('2026-12-18T20:00:00.000Z'), status: 'exceeded' }, at: 5 })
  // Only a per-model pool, a meter without a number, or junk: no bars.
  expect(limitsOf({ pools: [{ poolId: 'seven_day_big', meters: [{ meterId: 'seven_day', usedPercent: 90 }] }] }, 5)).toEqual({ at: 5 })
  expect(limitsOf({ pools: [{ poolId: 'plan', meters: [{ meterId: 'five_hour' }] }] }, 5)).toEqual({ at: 5 })
  expect(limitsOf('junk', 5)).toEqual({ at: 5 })
  expect(limitsOf({ pools: [] }, 5)).toEqual({ at: 5 })
})

test('S1: another agent is read by the window each meter covers; a number over the limit stops at full', () => {
  const other = {
    pools: [
      {
        poolId: 'usage',
        meters: [
          { meterId: 'session', window: 'PT5H', usedPercent: 150 },
          { meterId: 'week', window: 'P7D', used: 30, limit: 120, resetsAt: 'not a date' },
        ],
      },
    ],
  }
  expect(limitsOf(other, 7)).toEqual({ fiveHour: { used: 1, resetsAt: 0, status: 'ok' }, sevenDay: { used: 0.25, resetsAt: 0, status: 'ok' }, at: 7 })
})

// ---- Cost

test('S1: a turn gets its price from the running total, and its tokens, in one cost event before done', () => {
  const s = fresh()
  turnStart(s)
  expect(mapUpdate(s, cost(0.0123))).toEqual([])
  const usage = { inputTokens: 10, outputTokens: 5, cachedReadTokens: 100, cachedWriteTokens: 7, totalTokens: 122 }
  expect(turnDone(s, { stopReason: 'end_turn', usage })).toEqual([
    { kind: 'cost', turnUsd: 0.0123, sessionUsd: 0.0123, tokens: { input: 10, output: 5, cacheRead: 100, cacheWrite: 7 } },
    { kind: 'done', stop: 'end_turn' },
  ])
  // The next turn is the difference of two totals.
  turnStart(s)
  mapUpdate(s, cost(0.03))
  expect(turnDone(s, { stopReason: 'max_tokens' })).toEqual([{ kind: 'cost', turnUsd: 0.0177, sessionUsd: 0.03 }, { kind: 'done', stop: 'max_tokens' }])
  // A turn that reports nothing is only done, and not taken for one that ended well: the queue is held after it.
  turnStart(s)
  expect(turnDone(s, {})).toEqual([{ kind: 'done', stop: 'unknown' }])
  expect(turnDone(s, { stopReason: 'cancelled' })).toEqual([{ kind: 'done', stop: 'cancelled' }])
})

test('G13: characters that are drawn as nothing are written out, and what is only unusual is not', () => {
  for (const c of [0x34f, 0x17b4, 0x180b, 0x180f, 0x200b, 0x206a, 0xfe00, 0xfff0, 0xe0100]) expect(visible(`a${String.fromCodePoint(c)}b`)).toBe(`a\\u{${c.toString(16)}}b`)
  for (const s of ['наздраве', 'e\u0301', '\u2764\ufe0f', 'a\u00a0b', '日本']) expect(visible(s)).toBe(s)
})

test('S1: work the agent does on its own outside a turn is priced when it arrives', () => {
  const s = fresh()
  expect(mapUpdate(s, cost(0.5))).toEqual([{ kind: 'cost', turnUsd: 0.5, sessionUsd: 0.5 }])
  expect(mapUpdate(s, cost(0.7))).toEqual([{ kind: 'cost', turnUsd: 0.2, sessionUsd: 0.7 }])
  // A total that fell back means the count started over: the new total is what was spent since.
  expect(mapUpdate(s, cost(0.1))).toEqual([{ kind: 'cost', turnUsd: 0.1, sessionUsd: 0.1 }])
})

test('S1: each program counts from its own start: a replayed history is not spending, and a resumed program charges its whole first total', () => {
  // The agent replays the cost of the old conversation: it is the starting point, not spending.
  const replayed = newState()
  replayed.root = 'root'
  replayed.replay = true
  expect(mapUpdate(replayed, cost(5.0))).toEqual([])
  replayed.replay = false
  turnStart(replayed)
  mapUpdate(replayed, cost(5.2))
  expect(turnDone(replayed, { stopReason: 'end_turn' })).toEqual([{ kind: 'cost', turnUsd: 0.2, sessionUsd: 5.2 }, { kind: 'done', stop: 'end_turn' }])
  // claude-agent-acp's total starts again in each program: a session resumed for one question at a time is charged the whole first
  // total of every program, never only what one program's turn grew over the last (review 2 finding 1: 0.30, then 0.32 recorded 0.02)
  const recorded: number[] = []
  for (const first of [0.3, 0.32]) {
    const resumed = newState()
    resumed.root = 'root'
    turnStart(resumed)
    mapUpdate(resumed, cost(first))
    const end = turnDone(resumed, { stopReason: 'end_turn' })[0]
    recorded.push(end?.kind === 'cost' ? (end.turnUsd ?? -1) : -1)
  }
  expect(recorded).toEqual([0.3, 0.32])
})

test('S1: within one program a smaller total is a new counter: counted in full, and the base of the reports after it', () => {
  const s = fresh()
  turnStart(s)
  mapUpdate(s, cost(1.0))
  expect(turnDone(s, { stopReason: 'end_turn' })[0]).toEqual({ kind: 'cost', turnUsd: 1.0, sessionUsd: 1.0 })
  // the counter went back: the whole small total is counted, and the new counter is the base from here
  turnStart(s)
  mapUpdate(s, cost(0.2))
  expect(turnDone(s, { stopReason: 'end_turn' })[0]).toEqual({ kind: 'cost', turnUsd: 0.2, sessionUsd: 0.2 })
  expect(s.cost.base).toBe(0.2)
  turnStart(s)
  mapUpdate(s, cost(1.1))
  expect(turnDone(s, { stopReason: 'end_turn' })[0]).toEqual({ kind: 'cost', turnUsd: 0.9, sessionUsd: 1.1 })
  // review 3's case: after a restart, 0.10, 0.20, 0.30 is 0.30 spent, not 0.60
  const r = fresh()
  mapUpdate(r, cost(1.0))
  const spent = [0.1, 0.2, 0.3].map(t => mapUpdate(r, cost(t)).find(e => e.kind === 'cost'))
  expect(spent.map(e => (e?.kind === 'cost' ? e.turnUsd : -1))).toEqual([0.1, 0.1, 0.1])
})

test('S1: what a running total spent: the difference, or the whole total with no total before or after a restart', () => {
  expect(spentSince(1, 1.25)).toBe(0.25)
  expect(spentSince(1, 1)).toBe(0)
  expect(spentSince(1, 0.3)).toBe(0.3)
  expect(spentSince(undefined, 0.7)).toBe(0.7)
})

test('S1: a subagent\'s cost outside a turn is priced, and the session total it carries stays the chat\'s own', () => {
  const s = fresh()
  mapUpdate(s, cost(1.0))
  const costs = (events: ReturnType<typeof mapUpdate>) => events.filter(e => e.kind === 'cost')
  expect(costs(mapUpdate(s, note('kid1', { sessionUpdate: 'usage_update', cost: { amount: 0.1, currency: 'USD' } })))).toEqual([{ kind: 'cost', turnUsd: 0.1, sessionUsd: 1.0 }])
  // a subagent that reports before the chat ever did carries no session total
  const quiet = fresh()
  expect(costs(mapUpdate(quiet, note('kid1', { sessionUpdate: 'usage_update', cost: { amount: 0.1, currency: 'USD' } })))).toEqual([{ kind: 'cost', turnUsd: 0.1 }])
  expect(quiet.cost.base).toBeUndefined()
})

test('S1: each session that reports a cost is compared with its own last total, so a subagent never skews the chat\'s count', () => {
  const s = fresh()
  turnStart(s)
  mapUpdate(s, cost(1.0))
  // a subagent's own counter: its first total is what it spent
  mapUpdate(s, note('kid1', { sessionUpdate: 'usage_update', cost: { amount: 0.1, currency: 'USD' } }))
  // the chat's total moved by 0.20 since its own last report (before, the subagent's 0.10 was taken as the chat's base)
  mapUpdate(s, cost(1.2))
  mapUpdate(s, note('kid1', { sessionUpdate: 'usage_update', cost: { amount: 0.15, currency: 'USD' } }))
  expect(turnDone(s, { stopReason: 'end_turn' })).toEqual([{ kind: 'cost', turnUsd: 1.35, sessionUsd: 1.2 }, { kind: 'done', stop: 'end_turn' }])
})

test('S1: only dollars are priced; another unit, a negative or a missing amount says nothing', () => {
  const s = fresh()
  expect(mapUpdate(s, cost(3, 'credits'))).toEqual([])
  expect(mapUpdate(s, cost(-1))).toEqual([])
  expect(mapUpdate(s, note('root', { sessionUpdate: 'usage_update', used: 1, size: 2 }))).toEqual([])
  expect(mapUpdate(s, note('root', { sessionUpdate: 'usage_update', cost: { amount: 'a lot', currency: 'USD' } }))).toEqual([])
  // None of it counted: the first real total is the whole price.
  expect(mapUpdate(s, cost(0.25))).toEqual([{ kind: 'cost', turnUsd: 0.25, sessionUsd: 0.25 }])
})

test('S1: tokens are counts that cannot be negative or fractional; an agent that reports none gets none', () => {
  expect(tokensOf({ inputTokens: 3, outputTokens: 4 })).toEqual({ input: 3, output: 4, cacheRead: 0, cacheWrite: 0 })
  expect(tokensOf({ inputTokens: -5, outputTokens: 2.4, cachedReadTokens: 'x' })).toEqual({ input: 0, output: 2, cacheRead: 0, cacheWrite: 0 })
  expect(tokensOf({})).toBeUndefined()
  expect(tokensOf(null)).toBeUndefined()
  const s = fresh()
  turnStart(s)
  expect(turnDone(s, { stopReason: 'end_turn', usage: { inputTokens: 1, outputTokens: 2 } })).toEqual([
    { kind: 'cost', tokens: { input: 1, output: 2, cacheRead: 0, cacheWrite: 0 } },
    { kind: 'done', stop: 'end_turn' },
  ])
})

// ---- Errors and limits

const QUOTA_ERROR = {
  code: -32003,
  message: 'Quota exceeded',
  data: { poolId: 'plan', meterId: 'five_hour', resetsAt: '2026-12-19T00:00:00.000Z', errorKind: 'rate_limit', rateLimit: { status: 'rejected' } },
}

test('S1: a refusal for the account limit is told from other errors, by its code, its window or its words', () => {
  expect(/^Quota exceeded\. Resets \d{4}-\d{2}-\d{2} \d{2}:\d{2}\.$/.test(limitRefusal(QUOTA_ERROR) ?? '')).toBe(true)
  expect(limitRefusal({ code: -32003, message: 'Quota exceeded' })).toBe('Quota exceeded.')
  expect(limitRefusal({ code: -32603, message: 'Internal error', data: { errorKind: 'rate_limit', rateLimit: { status: 'rejected' } } })).toBe('Internal error.')
  expect(limitRefusal({ code: -32603, message: 'You have reached your usage limit for today' })).toBe('You have reached your usage limit for today.')
  expect(limitRefusal({ code: -32003 })).toBe('The account limit is reached.')
  // A burst limit of the API, a plain failure and junk are not a used-up account.
  expect(limitRefusal({ code: -32603, message: 'Internal error', data: { errorKind: 'rate_limit', rateLimit: { status: 'allowed_warning' } } })).toBeUndefined()
  expect(limitRefusal({ code: -32603, message: 'Something broke' })).toBeUndefined()
  expect(limitRefusal(new Error('boom'))).toBeUndefined()
  expect(limitRefusal('junk')).toBeUndefined()
  expect(limitRefusal(undefined)).toBeUndefined()
})

test('S1: a failed turn ends in limit-hit, an error, or a normal stop, and still reports what it spent', () => {
  const s = fresh()
  turnStart(s)
  expect(turnFailed(s, QUOTA_ERROR)[0]).toMatchObject({ kind: 'limit-hit' })
  expect(s.turn).toBe(false)
  turnStart(s)
  expect(turnFailed(s, { code: -32800, message: 'Request cancelled' })).toEqual([{ kind: 'done', stop: 'cancelled' }])
  turnStart(s)
  expect(turnFailed(s, { code: -32603, message: 'Internal error', data: { details: 'disk full' } })).toEqual([{ kind: 'error', message: 'Internal error: disk full' }])
  turnStart(s)
  mapUpdate(s, cost(0.01))
  expect(turnFailed(s, new Error('boom'))).toEqual([{ kind: 'cost', turnUsd: 0.01, sessionUsd: 0.01 }, { kind: 'error', message: 'boom' }])
  turnStart(s)
  expect(turnFailed(s, 'junk')).toEqual([{ kind: 'error', message: 'The agent reported an error.' }])
})

test('S1: error text uses the agent\'s own words from data, once, on one line, and is cut', () => {
  expect(errorText({ message: 'Internal error', data: { details: 'disk full' } })).toBe('Internal error: disk full')
  expect(errorText({ message: 'disk full', data: { details: 'disk full' } })).toBe('disk full')
  expect(errorText({ data: { message: 'only data' } })).toBe('only data')
  expect(errorText({ message: 'two\nlines' })).toBe('two lines')
  expect(errorText({ message: 'x'.repeat(2000) }).length).toBe(600)
})

test('S1: why a chat agent could not start is said in a sentence', () => {
  expect(startProblem('Chat Agent', { code: -32800 }, '')).toBe('Chat Agent did not answer in time.')
  expect(startProblem('Chat Agent', { code: -32000, message: 'Authentication required' }, '').includes('sign in')).toBe(true)
  expect(startProblem('OpenCode', new Error('opencode was not found.'), 'spawn x ENOENT\n')).toBe('OpenCode could not start: opencode was not found. (spawn x ENOENT)')
  expect(startProblem('OpenCode', new Error('no way'), '')).toBe('OpenCode could not start: no way')
})

// ---- Asking, sending, listing

test('S1: a permission request becomes a question with the options the agent gave, kept as they came', () => {
  const request = {
    sessionId: 'root',
    toolCall: { toolCallId: 't1', title: 'Run: git status\n' },
    options: [{ optionId: 'allow', name: 'Allow once', kind: 'allow_once' }, { optionId: 'no', name: 'Reject', kind: 'reject_once' }, { name: 'no id' }, { optionId: '' }, 'junk'],
  }
  expect(askOf(request)).toEqual({
    title: 'Run: git status',
    options: [{ id: 'allow', name: 'Allow once', kind: 'allow_once' }, { id: 'no', name: 'Reject', kind: 'reject_once' }],
  })
  expect(askOf({})).toEqual({ title: 'Permission needed', options: [] })
  // A command the title does not show in full is given with what it says about itself; a call with only input shows the input.
  const long = `echo ${'a'.repeat(400)}`
  expect(askOf({ toolCall: { toolCallId: 't2', title: long, kind: 'execute', rawInput: { command: long }, content: [{ type: 'content', content: { type: 'text', text: 'Say it' } }] } }).detail).toBe(`${long}\n\nSay it`)
  // however long it is: its end is never left out
  const script = `cat > a.txt <<X\n${'b'.repeat(9000)}\nX\nrm -r c`
  expect(askOf({ toolCall: { title: 'Write a.txt', kind: 'execute', rawInput: { command: script } } }).detail).toBe(script)
  expect(askOf({ toolCall: { title: 'obsidian - open', rawInput: { url: 'https://example.test/' } } }).detail).toBe('{\n  "url": "https://example.test/"\n}')
})

// ---- The real adapter's messages (probe/ask.mjs): questions, the edit permission, subagents, commands and the task list

test('5.0 F4: the captured question form becomes a card, and its answers go back as the adapter took them', () => {
  const asked = questionOf(samples.elicitation)
  if (asked === undefined) throw new Error('not a form')
  expect(asked.message).toBe('Please answer the following questions.')
  expect(asked.fields.map(f => [f.key, f.title, f.description, f.type, f.required, f.other, f.options.map(o => o.value)])).toEqual([
    ['question_0', 'Color', 'Which color?', 'choice', false, true, ['Red', 'Blue']],
    ['question_1', 'Extras', 'Which extras?', 'choices', false, true, ['Tagline', 'Border']],
  ])
  expect(contentOf(asked, { question_0: 'Blue', question_1: ['Tagline', 'Border', 'a short slogan'] })).toEqual(samples.answer.content)
  // One's own answer instead of an option goes into the companion field.
  expect(contentOf(asked, { question_0: 'green' })).toEqual({ question_0_custom: 'green' })
})

test('5.0 F4: other forms keep what can be drawn; a URL form and a broken one are refused', () => {
  const form = {
    mode: 'form',
    message: 'Set up',
    requestedSchema: {
      type: 'object',
      required: ['name'],
      // A key named `__proto__` (a computed name makes it a field, as JSON would) is left out.
      properties: { name: { type: 'string' }, ok: { type: 'boolean', title: 'Use it?' }, port: { type: 'integer' }, kind: { type: 'string', enum: ['a', 'b'] }, odd: { type: 'object' }, ['__proto__']: { type: 'string' } },
    },
  }
  const asked = questionOf(form)
  if (asked === undefined) throw new Error('not a form')
  expect(asked.fields.map(f => [f.key, f.title, f.type, f.required, f.other])).toEqual([
    ['name', 'name', 'text', true, false],
    ['ok', 'Use it?', 'yesno', false, false],
    ['port', 'port', 'text', false, false],
    ['kind', 'kind', 'choice', false, false],
  ])
  expect(contentOf(asked, { name: 'x', ok: false, port: '8080', kind: 'b', extra: 'no' })).toEqual({ name: 'x', ok: false, port: 8080, kind: 'b' })
  expect(contentOf(asked, { port: 'not a number', kind: 'c' })).toEqual({})
  expect(questionOf({ mode: 'url', url: 'https://example.test/' })).toBe(undefined)
  expect(questionOf({})).toBe(undefined)
})

test('5.0 F4: the captured edit, subagent and command become rows, a diff and an ask that shows it', () => {
  const s = newState()
  s.root = 'session-1'
  const events = samples.updates.flatMap(u => mapUpdate(s, u))
  const tools = events.flatMap(e => (e.kind === 'tool' ? [e] : []))
  const edit = tools.filter(e => e.id === 'call-2').at(-1)
  expect(edit?.title).toBe('Edit note.txt')
  expect(edit?.changes).toEqual([{ path: 'C:\\work\\demo\\note.txt', before: 'hello world\nsecond line', after: 'goodbye world\nsecond line' }])
  const bash = tools.filter(e => e.title === 'echo done').at(-1)
  expect([bash?.toolKind, bash?.status, bash?.detail]).toEqual(['execute', 'completed', 'done'])
  // The subagent has one card (then moved under its call) that ends done, its prompt and its answer as its own text.
  expect(events.flatMap(e => (e.kind === 'child' ? [[e.id, e.parentTool, e.state]] : []))).toEqual([
    ['subagent-1', undefined, 'running'],
    ['subagent-1', expect.any(String), 'running'],
    ['subagent-1', expect.any(String), 'done'],
  ])
  expect(events.flatMap(e => (e.kind === 'text' && e.child !== undefined ? [e.role] : []))).toEqual(['user', 'agent'])
  // A permission request after the call was announced shows the diff it carries.
  const ask = askOf(samples.permission, s)
  expect([ask.title, ask.toolKind, ask.detail, ask.changes, ask.options.map(o => o.kind)]).toEqual([
    'Edit note.txt',
    'edit',
    undefined,
    [{ path: 'C:\\work\\demo\\note.txt', before: 'hello', after: 'goodbye' }],
    ['allow_once', 'reject_once'],
  ])
})

test('5.0 F4: each plan update is the whole task list; a subagent keeps its own', () => {
  const s = newState()
  s.root = 'session-2'
  const plans = samples.plan.flatMap(u => mapUpdate(s, u))
  expect(plans.at(-1)).toEqual({ kind: 'plan', entries: [{ text: 'Read', status: 'completed' }, { text: 'Report', status: 'pending' }] })
  expect(mapUpdate(s, note('kid9', { sessionUpdate: 'plan', entries: [{ content: 'Mine', status: 'pending' }] })).some(e => e.kind === 'plan')).toBe(false)
  expect(mapUpdate(s, note('session-2', { sessionUpdate: 'plan', entries: [{ content: '', status: 'x' }, { content: 'a', status: 'odd' }, 7] }))).toEqual([{ kind: 'plan', entries: [{ text: 'a', status: 'pending' }] }])
})

test('5.0 E9: tool servers go only to an agent that takes HTTP ones, with their headers as a list', () => {
  const spec = [{ name: 'obsidian', url: 'http://127.0.0.1:4000/mcp', headers: { Authorization: 'Bearer t' } }]
  expect(mcpOf({ agentCapabilities: { mcpCapabilities: { http: true } } }, spec)).toEqual([{ type: 'http', name: 'obsidian', url: 'http://127.0.0.1:4000/mcp', headers: [{ name: 'Authorization', value: 'Bearer t' }] }])
  expect(mcpOf({ agentCapabilities: {} }, spec)).toEqual([])
  expect(mcpOf({ agentCapabilities: { mcpCapabilities: { http: true } } }, undefined)).toEqual([])
})

const problemOf = (r: { problem: string } | { blocks: unknown[] }): string => ('problem' in r ? r.problem : '')

const PNG = { mediaType: 'image/png', base64: 'AAAA' }

test('S1: a prompt puts the pictures before the text, and a picture alone needs no text block', () => {
  expect(promptOf('hi', [], false)).toEqual({ blocks: [{ type: 'text', text: 'hi' }] })
  expect(promptOf('what is this', [PNG], true)).toEqual({ blocks: [{ type: 'image', data: 'AAAA', mimeType: 'image/png' }, { type: 'text', text: 'what is this' }] })
  expect(promptOf('  ', [PNG], true)).toEqual({ blocks: [{ type: 'image', data: 'AAAA', mimeType: 'image/png' }] })
})

test('S1: a prompt is refused when the agent takes no images, the picture is not a picture or not plain base64, or there is nothing to send', () => {
  const bad = (base64: string) => promptOf('x', [{ mediaType: 'image/png', base64 }], true)
  expect(problemOf(promptOf('x', [PNG], false)).includes('does not take images')).toBe(true)
  expect(problemOf(promptOf('x', [{ mediaType: 'image/svg+xml', base64: 'AAAA' }], true)).includes('not a picture type')).toBe(true)
  // A wrong length, a character outside the alphabet, a data address, nothing at all, or far too much.
  for (const base64 of ['AAA', 'AA=A', 'data:image/png;base64,AAAA', '', 'A'.repeat(14_000_004)]) expect(problemOf(bad(base64)).includes('base64')).toBe(true)
  expect(problemOf(promptOf('x', Array.from({ length: 9 }, () => PNG), true)).includes('At most 8')).toBe(true)
  expect(problemOf(promptOf('', [], true)).includes('nothing to send')).toBe(true)
})

test('S1: the sessions an agent lists become rows; a row without an id is skipped and a title is one line', () => {
  const answer = {
    sessions: [
      { sessionId: 's1', cwd: 'E:\\proj', title: 'Fix login\n now', updatedAt: '2026-12-18T10:00:00.000Z' },
      { sessionId: 's2', cwd: 'E:\\proj', archived: true },
      { cwd: 'x' },
      'junk',
      { sessionId: '' },
    ],
    nextCursor: 'offset:50',
  }
  expect(rowsOf('agent-a', answer, new Set(['s2']))).toEqual([
    { id: 's1', agent: 'agent-a', title: 'Fix login now', cwd: 'E:\\proj', lastActivity: Date.parse('2026-12-18T10:00:00.000Z'), fromApp: false, archived: false, live: false, recentInApp: false, own: false },
    { id: 's2', agent: 'agent-a', title: '', cwd: 'E:\\proj', lastActivity: 0, fromApp: false, archived: true, live: true, recentInApp: false, own: false },
  ])
  expect(rowsOf('x', 'junk', new Set())).toEqual([])
})

// ---- Paths

test('S1: normalize resolves . and .. and never goes above the root', () => {
  expect(normalize('C:\\a\\b\\..\\c\\.\\d')).toBe('C:/a/c/d')
  expect(normalize('C:/../..')).toBe('C:')
  expect(normalize('/a//b/')).toBe('/a/b')
  expect(normalize('/a/../../b')).toBe('/b')
})

test('S1: a file is allowed only under the chat folder, by its real path, and on Windows whatever the case', () => {
  const root = 'E:/Work Files/proj'
  expect(insideRoot(root, 'E:\\Work Files\\proj\\docs\\a.md', true)).toBe('E:/Work Files/proj/docs/a.md')
  expect(insideRoot(root, root, true)).toBe(root)
  expect(insideRoot(root, 'E:/Work Files/proj/../other/a.md', true)).toBeUndefined()
  expect(insideRoot(root, 'E:/Work Files/proj/../../a.md', true)).toBeUndefined()
  // A folder that only starts with the same letters is another folder.
  expect(insideRoot(root, 'E:/Work Files/proj-evil/a.md', true)).toBeUndefined()
  expect(insideRoot(root, 'e:/work files/PROJ/a.md', true)).toBe('e:/work files/PROJ/a.md')
  expect(insideRoot(root, 'D:/Work Files/proj/a.md', true)).toBeUndefined()
  // Only a full path counts: a relative one, a drive-relative one, an empty one.
  expect(insideRoot(root, 'docs/a.md', true)).toBeUndefined()
  expect(insideRoot(root, 'E:a.md', true)).toBeUndefined()
  expect(insideRoot(root, '', true)).toBeUndefined()
  expect(insideRoot('E:/p/', 'E:/p/a.md', true)).toBe('E:/p/a.md')
  expect(insideRoot('E:/', 'E:/a.md', true)).toBe('E:/a.md')
  // Elsewhere the case of a name matters.
  expect(insideRoot('/home/u/proj', '/home/u/proj/sub/../a.md', false)).toBe('/home/u/proj/a.md')
  expect(insideRoot('/home/u/proj', '/home/u/Proj/a.md', false)).toBeUndefined()
  expect(insideRoot('/home/u/proj', '/home/u/proj2/a.md', false)).toBeUndefined()
})

// ---- Starting a program

const NPM = 'C:/Users/me/AppData/Roaming/npm'
const npmShim = (script: string): string =>
  [
    '@ECHO off',
    'GOTO start',
    ':find_dp0',
    'SET dp0=%~dp0',
    'EXIT /b',
    ':start',
    'SETLOCAL',
    'CALL :find_dp0',
    '',
    'IF EXIST "%dp0%\\node.exe" (',
    '  SET "_prog=%dp0%\\node.exe"',
    ') ELSE (',
    '  SET "_prog=node"',
    '  SET PATHEXT=%PATHEXT:;.JS;=;%',
    ')',
    '',
    `endLocal & goto #_undefined_# 2>NUL || title %COMSPEC% & "%_prog%"  "%dp0%\\${script}" %*`,
  ].join('\r\n')
const ACP_SCRIPT = 'node_modules\\@agentclientprotocol\\claude-agent-acp\\dist\\index.js'
const FORWARDER = '@echo off\r\n"C:\\Users\\me\\AppData\\Local\\Programs\\ai.opencode.desktop\\opencode-cli.exe" %*\r\n'

test('S1: the program an npm .cmd starts is read from it, in the three plain forms, and nothing else is read', () => {
  expect(parseShim(npmShim(ACP_SCRIPT), NPM)).toEqual({ script: `${NPM}/node_modules/@agentclientprotocol/claude-agent-acp/dist/index.js` })
  expect(parseShim(FORWARDER, 'C:/Users/me/.local/bin')).toEqual({ exe: 'C:/Users/me/AppData/Local/Programs/ai.opencode.desktop/opencode-cli.exe' })
  // The older npm form, with two lines that start the same script.
  const old = '@IF EXIST "%~dp0\\node.exe" (\r\n  "%~dp0\\node.exe"  "%~dp0\\node_modules\\old\\bin\\old.js" %*\r\n) ELSE (\r\n  @SETLOCAL\r\n  node  "%~dp0\\node_modules\\old\\bin\\old.js" %*\r\n)'
  expect(parseShim(old, NPM)).toEqual({ script: `${NPM}/node_modules/old/bin/old.js` })
  // A program inside the .cmd's own folder tree, and a script above it (pnpm keeps its packages beside the folder).
  expect(parseShim('@echo off\r\n"%dp0%\\node_modules\\pnpm\\pnpm.exe"   %*', NPM)).toEqual({ exe: `${NPM}/node_modules/pnpm/pnpm.exe` })
  expect(parseShim('"%_prog%"  "%dp0%\\..\\global\\5\\node_modules\\x\\bin.js" %*', 'C:/Users/me/AppData/Local/pnpm')).toEqual({ script: 'C:/Users/me/AppData/Local/global/5/node_modules/x/bin.js' })
  // Anything else: another command, a variable inside the path, a flag before the script.
  expect(parseShim('@echo off\r\ncall other.bat %*\r\n', NPM)).toBeUndefined()
  expect(parseShim('"%_prog%" "%dp0%\\a%b%\\x.js" %*', NPM)).toBeUndefined()
  expect(parseShim('"%_prog%" --inspect "%dp0%\\x.js" %*', NPM)).toBeUndefined()
  expect(parseShim('"C:\\tool.exe" --flag %*', NPM)).toBeUndefined()
  expect(parseShim('', NPM)).toBeUndefined()
})

const world = (): Map<string, string> =>
  new Map(
    Object.entries({
      [`${NPM}/claude-agent-acp`]: '#!/bin/sh\nexec node "$basedir/node_modules/@agentclientprotocol/claude-agent-acp/dist/index.js" "$@"\n',
      [`${NPM}/claude-agent-acp.cmd`]: npmShim(ACP_SCRIPT),
      [`${NPM}/node_modules/@agentclientprotocol/claude-agent-acp/dist/index.js`]: '',
      'C:/Program Files/nodejs/node.exe': '',
      'C:/Users/me/.local/bin/opencode': '#!/bin/sh\nexec "/c/Users/me/AppData/Local/Programs/ai.opencode.desktop/opencode-cli.exe" "$@"\n',
      'C:/Users/me/.local/bin/opencode.cmd': FORWARDER,
      'C:/Users/me/AppData/Local/Programs/ai.opencode.desktop/opencode-cli.exe': '',
      'C:/tools/plain.exe': '',
      'C:/tools/odd.cmd': '@echo off\r\ncall other.bat %*\r\n',
    }),
  )
const PATH = 'C:\\Windows\\System32;C:\\Users\\me\\AppData\\Roaming\\npm;"C:\\Program Files\\nodejs";C:\\Users\\me\\.local\\bin;C:\\tools\\'
const winHost = (files: Map<string, string>, env: Record<string, string> = { Path: PATH, PATHEXT: '.COM;.EXE;.BAT;.CMD;.VBS;.JS' }): LaunchHost => ({
  platform: 'win32',
  env,
  isFile: p => files.has(p),
  head: async p => files.get(p),
})
const ACP_JS = `${NPM}/node_modules/@agentclientprotocol/claude-agent-acp/dist/index.js`
const OPENCODE_EXE = 'C:/Users/me/AppData/Local/Programs/ai.opencode.desktop/opencode-cli.exe'
const problemText = (r: { file: string; args: string[] } | { problem: string }): string => ('problem' in r ? r.problem : '')

test('S1: on Windows a bare npm command is started as node on its script, never as the sh script and never through a shell', async () => {
  const files = world()
  expect(await launchFor('claude-agent-acp', [], winHost(files))).toEqual({ file: 'C:/Program Files/nodejs/node.exe', args: [ACP_JS] })
  expect(await launchFor('claude-agent-acp', ['--flag', 'two words'], winHost(files))).toEqual({ file: 'C:/Program Files/nodejs/node.exe', args: [ACP_JS, '--flag', 'two words'] })
  // The names of the PATH variables may be written in any case, and without PATHEXT the usual extensions are tried.
  expect(await launchFor('claude-agent-acp', [], winHost(files, { PATH }))).toEqual({ file: 'C:/Program Files/nodejs/node.exe', args: [ACP_JS] })
  // As the .cmd does: the node.exe next to it comes first.
  files.set(`${NPM}/node.exe`, '')
  expect(await launchFor('claude-agent-acp', [], winHost(files))).toEqual({ file: `${NPM}/node.exe`, args: [ACP_JS] })
})

test('S1: on Windows a .cmd that only forwards to a program starts that program; a full path without its extension works too', async () => {
  const files = world()
  expect(await launchFor('opencode', ['acp'], winHost(files))).toEqual({ file: OPENCODE_EXE, args: ['acp'] })
  expect(await launchFor('C:\\Users\\me\\.local\\bin\\opencode', ['acp'], winHost(files))).toEqual({ file: OPENCODE_EXE, args: ['acp'] })
  expect(await launchFor('C:/Users/me/.local/bin/opencode.cmd', [], winHost(files))).toEqual({ file: OPENCODE_EXE, args: [] })
  expect(await launchFor('plain', ['x'], winHost(files))).toEqual({ file: 'C:/tools/plain.exe', args: ['x'] })
  expect(await launchFor('plain.exe', [], winHost(files))).toEqual({ file: 'C:/tools/plain.exe', args: [] })
})

test('S1: on Windows what cannot be started safely is refused with the way out', async () => {
  const files = world()
  const host = winHost(files)
  expect(problemText(await launchFor('nothere', [], host)).includes('was not found')).toBe(true)
  expect(problemText(await launchFor('odd', [], host)).includes('cannot be started safely')).toBe(true)
  for (const relative of ['./x', 'sub\\x.exe', '../x']) expect(problemText(await launchFor(relative, [], host)).includes('relative path')).toBe(true)
  for (const bad of ['', '   ', 'a"b', 'a\nb', 'a\0b']) expect(problemText(await launchFor(bad, [], host)).includes('no usable command')).toBe(true)
  expect(problemText(await launchFor('plain', ['a\0b'], host)).includes('cannot be passed')).toBe(true)
  files.delete(ACP_JS)
  expect(problemText(await launchFor('claude-agent-acp', [], host)).includes('was not found')).toBe(true)
  files.set(ACP_JS, '')
  files.delete('C:/Program Files/nodejs/node.exe')
  expect(problemText(await launchFor('claude-agent-acp', [], host)).includes('Node.js was not found')).toBe(true)
  files.delete(OPENCODE_EXE)
  expect(problemText(await launchFor('opencode', [], host)).includes('was not found')).toBe(true)
})

test('S1: on Windows a relative PATH entry is never searched, so nothing is started from the chat\'s own folder', async () => {
  const files = world()
  files.set('./sneaky.exe', '')
  files.set('bin/sneaky.exe', '')
  const env = { Path: `.;bin;${PATH}`, PATHEXT: '.EXE' }
  expect(problemText(await launchFor('sneaky', [], winHost(files, env))).includes('was not found')).toBe(true)
  files.set('C:/tools/sneaky.exe', '')
  expect(await launchFor('sneaky', [], winHost(files, env))).toEqual({ file: 'C:/tools/sneaky.exe', args: [] })
  // a drive's top folder is a full path
  files.set('D:/root.exe', '')
  expect(await launchFor('root', [], winHost(files, { Path: 'D:\\', PATHEXT: '.EXE' }))).toEqual({ file: 'D:/root.exe', args: [] })
  // an entry that starts with one slash is relative to a drive: never searched; a share (two slashes) is a full path
  files.set('/tools/drive.exe', '')
  expect(problemText(await launchFor('drive', [], winHost(files, { Path: '\\tools;/tools', PATHEXT: '.EXE' }))).includes('was not found')).toBe(true)
  files.set('//server/share/net.exe', '')
  expect(await launchFor('net', [], winHost(files, { Path: '\\\\server\\share', PATHEXT: '.EXE' }))).toEqual({ file: '//server/share/net.exe', args: [] })
})

test('S1: an agent may not write in a .obsidian folder or under a folder it is barred from, even inside its own folder', () => {
  const vaultConfig = 'E:/Vault/.config'
  expect(writeBlocked('E:/Vault/.obsidian/plugins/lean-gate/data.json', [], true)).toBe(true)
  expect(writeBlocked('E:/Vault/sub/.Obsidian/x.json', [], true)).toBe(true)
  expect(writeBlocked('E:/Vault/.config/plugins/x/main.js', [vaultConfig], false)).toBe(true)
  expect(writeBlocked('e:/vault/.CONFIG/app.json', [vaultConfig], true)).toBe(true)
  expect(writeBlocked('E:/Vault/notes/a.md', [vaultConfig], true)).toBe(false)
  expect(writeBlocked('E:/Vault/.configs/a.md', [vaultConfig], true)).toBe(false)
  expect(writeBlocked('E:/Vault/obsidian-notes/a.md', [''], true)).toBe(false)
  // the names Windows reads as the same folder: trailing dots and spaces, any case, a short 8.3 name
  expect(writeBlocked('E:/Vault/.obsidian./plugins/x/data.json', [], true)).toBe(true)
  expect(writeBlocked('E:/Vault/.obsidian . /a', [], true)).toBe(true)
  expect(writeBlocked('E:/Vault/.config../a', [vaultConfig], true)).toBe(true)
  // and the folder's own data stream, which also makes a folder that is not there yet
  expect(writeBlocked('E:/Vault/.obsidian::$INDEX_ALLOCATION/a.json', [], true)).toBe(true)
  expect(writeBlocked('E:/Vault/_lean:$I30:$INDEX_ALLOCATION/browser.md', ['E:/Vault/_lean'], true)).toBe(true)
  expect(writeBlocked('E:/Vault/OBSIDI~1/a.json', [], true)).toBe(true)
  expect(writeBlocked('E:/Vault/obsidi~12/a.json', [], true)).toBe(true)
  expect(writeBlocked('E:/Vault/notes/a~b.md', [], true)).toBe(false)
  // only a short name a barred folder can have is refused: a vault, a folder or a file with a ~ and a digit is an ordinary name
  for (const ok of ['D:/Notes~2024/a.md', 'E:/Work/client~2/x.md', 'E:/Vault/notes/draft~1.md', 'E:/Vault/obsidian-notes~1/a.md', 'E:/Vault/PROGRA~1/a.md']) {
    expect(writeBlocked(ok, [vaultConfig], true)).toBe(false)
  }
  // the short names of the barred folders themselves: the config folder and the plugin's own folder
  const plugin = 'E:/Vault/.config/plugins/lean-gate'
  expect(writeBlocked('E:/Vault/CONFIG~1/app.json', [vaultConfig, plugin], true)).toBe(true)
  expect(writeBlocked('E:/Other/LEAN-G~1/main.js', [vaultConfig, plugin], true)).toBe(true)
  expect(writeBlocked('E:/Other/LEAN-G~1/main.js', [vaultConfig, plugin], false)).toBe(false)
  // elsewhere too, case and trailing dots are refused (too much is the safe side); a ~ with a digit is an ordinary name there
  expect(writeBlocked('/vault/.Obsidian./a', [], false)).toBe(true)
  expect(writeBlocked('/vault/notes/v~1.md', [], false)).toBe(false)
})

test('S1: elsewhere a program is started by its name or full path, still without a shell', async () => {
  const host: LaunchHost = { ...winHost(world()), platform: 'linux' }
  expect(await launchFor('opencode', ['acp'], host)).toEqual({ file: 'opencode', args: ['acp'] })
  expect(await launchFor(' /usr/bin/agent ', [], host)).toEqual({ file: '/usr/bin/agent', args: [] })
  expect(problemText(await launchFor('./agent', [], host)).includes('relative path')).toBe(true)
  expect(problemText(await launchFor('a"b', [], host)).includes('no usable command')).toBe(true)
})

test('agent version: taken from the start-of-session message only, and only when it looks like one', () => {
  const init = (v: unknown, subtype = 'init', type = 'system'): unknown => ({ sessionId: 's', message: { type, subtype, claude_code_version: v, cwd: 'x' } })
  expect(claudeCodeOf(init('2.1.301'))).toBe('2.1.301')
  expect(claudeCodeOf(init('2.2.0-beta.1'))).toBe('2.2.0-beta.1')
  expect(claudeCodeOf(init('2.1.301', 'status'))).toBeUndefined()
  expect(claudeCodeOf(init('2.1.301', 'init', 'assistant'))).toBeUndefined()
  expect(claudeCodeOf(init('<img src=x>'))).toBeUndefined()
  expect(claudeCodeOf(init(2))).toBeUndefined()
  expect(claudeCodeOf(init(''))).toBeUndefined()
  expect(claudeCodeOf(undefined)).toBeUndefined()
})

test('ask: a command shows the characters that could make it look different from what runs', () => {
  const ask = (command: string, title = 'Bash'): string[] => {
    const a = askOf({ options: [], toolCall: { toolCallId: 'x', title, kind: 'execute', rawInput: { command } } })
    return [a.title, a.detail ?? '']
  }
  expect(ask('echo a\u202eb\u200b\r\n\tdone')).toEqual(['Bash', 'echo a\\u{202e}b\\u{200b}\n\tdone'])
  expect(ask('rm \u2066x', 'rm \u2066x')).toEqual(['rm \\u{2066}x', ''])
  // words that are no command stay as they are
  expect(askOf({ options: [], toolCall: { toolCallId: 'x', title: 'Edit a\u200db.md', kind: 'edit' } }).title).toBe('Edit a\u200db.md')
})
