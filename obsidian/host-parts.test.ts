import { expect, test } from 'claude-code/testing'

import { PRESETS } from './agents'
import type { Chat, ChatAgent, ChatEvent } from './chat-types'
import { ANSWER_CHARS, CONFIG_VALUE_CHARS, KEY_CHARS, MAX_AGENTS, MAX_OWN, MAX_UNSENT, capOf, configOf, configWords, endedNote, gated, keyId, mergeImported, nextPreferred, noted, noteSent, noteUnsent, poolName, prefKey, readChat, readLimits, sideRequest, withCap, withConfig, withinFolder, withoutConfig } from './host-parts'

const NOTHING = readChat(undefined, 'D:/records')
const two = (n: number): string => String(n).padStart(2, '0')
// The local calendar day n days ago, as the ledger writes it.
const day = (ago: number): string => {
  const d = new Date()
  d.setDate(d.getDate() - ago)
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`
}

test('host: nothing saved, or a data.json of an older version, gives the defaults', () => {
  expect(NOTHING.settings.chatAgents.map(a => a.id)).toEqual(PRESETS.map(a => a.id))
  expect(NOTHING.settings).toMatchObject({ defaultAgent: 'claude-code', defaultPool: 'account', limitFallback: 'ask', capUsd: {}, noteDelaySec: 15, appRecordsDir: 'D:/records', claudeExe: '', chatConfig: {}, openCodeModelTold: false })
  // the OpenCode notice is shown once: whether it was is kept
  expect(readChat({ openCodeModelTold: true }, 'D:/records').settings.openCodeModelTold).toBe(true)
  expect(readChat({ openCodeModelTold: 'yes' }, 'D:/records').settings.openCodeModelTold).toBe(false)
  expect(NOTHING.data).toEqual({ ledger: { days: {}, sessions: {}, firstApiAsked: [] }, answers: { entries: {} }, ownSessions: [], unsent: [] })
  expect(readChat(null, 'D:/records')).toEqual(NOTHING)
  expect(readChat('text', 'D:/records')).toEqual(NOTHING)
  // the file of the version before the chat: the two lean-gate paths and nothing else
  expect(readChat({ leanGate: 'E:/lg', bash: 'C:/bash.exe' }, 'D:/records')).toEqual(NOTHING)
  // the presets of one read are not the presets of the next: a change to one never reaches the table
  NOTHING.settings.chatAgents[0]?.args.push('x')
  expect(PRESETS[0]?.args).toEqual([])
})

test('host: what was saved is read back as it was', () => {
  const saved = {
    chatAgents: [
      { id: 'claude-code', name: 'Claude Code', command: 'C:/tools/agent.cmd', args: ['--a', 'b'], keyVars: ['ANTHROPIC_API_KEY'], enabled: true, pools: ['account', 'api'] },
      { id: 'mine', name: 'Mine', command: 'mine-acp', args: [], keyVars: [], enabled: false, pools: ['account'] },
    ],
    defaultAgent: 'mine',
    defaultPool: 'api',
    capUsd: { 'claude-code': 5 },
    noteDelaySec: 30,
    appRecordsDir: 'E:/app',
    claudeExe: 'E:/bin/claude.exe',
    chatConfig: { 'claude-code': { model: 'sonnet', thought_level: 'high' }, mine: { model: 'm-1' } },
    openCodeModelTold: true,
  }
  expect(readChat(saved, 'D:/records').settings).toEqual({ ...saved, limitFallback: 'ask' })
})

test('host: a damaged agent is dropped, a repeated id is read once, and no valid agent gives the presets', () => {
  const list = [
    { id: 'ok', name: 'OK', command: 'ok-acp' },
    'not an object',
    { id: '', command: 'x' },
    { id: '   ', command: 'x' },
    { id: 'a|b', command: 'x' },
    { id: 'line\nbreak', command: 'x' },
    { id: '__proto__', command: 'x' },
    { id: 'x'.repeat(65), command: 'x' },
    { id: 'no-command', command: '   ' },
    { id: 'bad-args', command: 'x', args: [1] },
    { id: 'bad-var', command: 'x', keyVars: ['has space'] },
    { id: 'ok', command: 'second one' },
  ]
  const out = readChat({ chatAgents: list }, 'x').settings.chatAgents
  expect(out).toEqual([{ id: 'ok', name: 'OK', command: 'ok-acp', args: [], keyVars: [], enabled: false, pools: ['account'] }])
  // an id is kept as it was given (an import may say "My Agent"), so it is still there after a restart
  expect(readChat({ chatAgents: [{ id: 'My Agent', command: 'x' }] }, 'x').settings.chatAgents.map(a => a.id)).toEqual(['My Agent'])
  expect(readChat({ chatAgents: [] }, 'x').settings.chatAgents.length).toBe(PRESETS.length)
  expect(readChat({ chatAgents: [{ id: 'only-bad', command: 5 }] }, 'x').settings.chatAgents.length).toBe(PRESETS.length)
  expect(readChat({ chatAgents: 'junk' }, 'x').settings.chatAgents.length).toBe(PRESETS.length)
  const many = Array.from({ length: MAX_AGENTS + 30 }, (_, i) => ({ id: `a${i}`, command: 'x' }))
  expect(readChat({ chatAgents: many }, 'x').settings.chatAgents.length).toBe(MAX_AGENTS)
})

test('host: a field a preset agent lacks comes from the preset, and the API pool needs a key variable', () => {
  const out = readChat({ chatAgents: [{ id: 'claude-code', command: 'my-acp' }] }, 'x').settings.chatAgents
  expect(out).toEqual([{ id: 'claude-code', name: 'Claude Code', command: 'my-acp', args: [], keyVars: ['ANTHROPIC_API_KEY'], enabled: true, pools: ['account', 'api'] }])
  expect(readChat({ chatAgents: [{ id: 'mine', command: 'm', pools: ['api', 'account'] }] }, 'x').settings.chatAgents[0]?.pools).toEqual(['account'])
  expect(readChat({ chatAgents: [{ id: 'mine', command: 'm', keyVars: ['MINE_KEY'], pools: ['api'] }] }, 'x').settings.chatAgents[0]?.pools).toEqual(['api'])
  expect(readChat({ chatAgents: [{ id: 'mine', command: 'm', pools: ['other'] }] }, 'x').settings.chatAgents[0]?.pools).toEqual(['account'])
})

test('host: the default pool, the delay, the paths and the caps are checked', () => {
  expect(readChat({ defaultPool: 'api' }, 'x').settings.defaultPool).toBe('api')
  expect(readChat({ defaultPool: 'other' }, 'x').settings.defaultPool).toBe('account')
  expect(readChat({ noteDelaySec: 0 }, 'x').settings.noteDelaySec).toBe(0)
  expect(readChat({ noteDelaySec: -4 }, 'x').settings.noteDelaySec).toBe(0)
  expect(readChat({ noteDelaySec: 99999 }, 'x').settings.noteDelaySec).toBe(3600)
  expect(readChat({ noteDelaySec: '30' }, 'x').settings.noteDelaySec).toBe(15)
  expect(readChat({ noteDelaySec: Number.NaN }, 'x').settings.noteDelaySec).toBe(15)
  // the folder the owner emptied stays empty; only a missing one takes the default
  expect(readChat({}, 'D').settings.appRecordsDir).toBe('D')
  expect(readChat({ appRecordsDir: '' }, 'D').settings.appRecordsDir).toBe('')
  expect(readChat({ appRecordsDir: '  E:/x  ' }, 'D').settings.appRecordsDir).toBe('E:/x')
  expect(readChat({ appRecordsDir: 5 }, 'D').settings.appRecordsDir).toBe('D')
  expect(readChat({ claudeExe: ' E:/c.exe ' }, 'D').settings.claudeExe).toBe('E:/c.exe')
  // a cap is a positive number for an agent id (one with a space included, as an imported agent may have); a key that could reach the
  // prototype or that the ledger cannot keep is not one
  const caps: unknown = JSON.parse('{"claude-code":5,"__proto__":3,"My Agent":2,"a|b":2,"mine":0,"other":-1,"text":"4"}')
  expect(readChat({ capUsd: caps }, 'x').settings.capUsd).toEqual({ 'claude-code': 5, 'My Agent': 2 })
})

test('host: the ledger keeps well-formed days and numbers, and only the last 60 days', () => {
  const ledger = {
    days: {
      [day(0)]: { 'claude-code|api': 1.5, 'x|api': -1, 'y|api': 'z' },
      [day(59)]: { 'a|api': 2 },
      [day(61)]: { 'a|api': 9 },
      'not a day': { 'a|api': 1 },
      [day(1)]: 'text',
    },
    sessions: { s1: 3, s2: -2, s3: 'x' },
    firstApiAsked: ['s1', 5],
  }
  expect(readChat({ ledger }, 'x').data.ledger).toEqual({ days: { [day(0)]: { 'claude-code|api': 1.5 }, [day(59)]: { 'a|api': 2 } }, sessions: { s1: 3 }, firstApiAsked: [] })
  expect(readChat({ ledger: { firstApiAsked: ['s1', 's2'] } }, 'x').data.ledger.firstApiAsked).toEqual(['s1', 's2'])
  expect(readChat({ ledger: 'junk' }, 'x').data.ledger).toEqual(NOTHING.data.ledger)
})

test('host: the last limits are kept when they are well formed, not from the future and with a bar, and nothing else is', () => {
  const now = Date.now()
  const at = now - 3_600_000
  const five = { used: 0.42, resetsAt: 1_800_000_000, status: 'allowed' }
  const seven = { used: 1, resetsAt: 0, status: 'rejected' }
  const good = { fiveHour: five, sevenDay: seven, at, agent: 'claude-code' }
  expect(readLimits(good, now)).toEqual(good)
  // saved with the rest, read back with the rest; with nothing saved the key is not there at all
  expect(readChat({ limits: good }, 'x').data.limits).toEqual(good)
  expect('limits' in NOTHING.data).toBe(false)
  // one bar is enough, a bar that is not one is left out, and a field that is not known is dropped
  expect(readLimits({ sevenDay: seven, at, extra: 'x', __proto__: { y: 1 } }, now)).toEqual({ sevenDay: seven, at })
  expect(readLimits({ fiveHour: five, sevenDay: 'junk', at }, now)).toEqual({ fiveHour: five, at })
  // a bar is held to what it can mean: used is 0 to 1 (more is a full bar, less is no bar), the status is a short text, the reset time is
  // seconds from 0 (0 is unknown), and one in milliseconds by mistake is no bar
  expect(readLimits({ fiveHour: { ...five, used: 7, status: 'x'.repeat(41) }, at }, now)?.fiveHour).toEqual({ used: 1, resetsAt: five.resetsAt, status: '' })
  expect(readLimits({ fiveHour: { ...five, used: -0.1 }, at }, now)).toBeUndefined()
  expect(readLimits({ fiveHour: { ...five, resetsAt: -1 }, at }, now)).toBeUndefined()
  expect(readLimits({ fiveHour: { ...five, resetsAt: now }, at }, now)).toBeUndefined()
  expect(readLimits({ fiveHour: { ...five, used: '0.5' }, at }, now)).toBeUndefined()
  expect(readLimits({ fiveHour: { ...five, status: 5 }, at }, now)?.fiveHour?.status).toBe('')
  // no bar, no time, a time that is not positive or is in the future (a few minutes of clock difference are allowed), not an object
  expect(readLimits({ at }, now)).toBeUndefined()
  expect(readLimits({ fiveHour: five }, now)).toBeUndefined()
  expect(readLimits({ fiveHour: five, at: 0 }, now)).toBeUndefined()
  expect(readLimits({ fiveHour: five, at: now + 299_000 }, now)?.at).toBe(now + 299_000)
  expect(readLimits({ fiveHour: five, at: now + 301_000 }, now)).toBeUndefined()
  for (const junk of [null, undefined, 'text', 5, [good]]) expect(readLimits(junk, now)).toBeUndefined()
  // the agent is kept only as a good agent id
  expect(readLimits({ ...good, agent: 'a|b' }, now)?.agent).toBeUndefined()
  expect(readLimits({ ...good, agent: 5 }, now)?.agent).toBeUndefined()
  expect(readLimits({ ...good, agent: 'My Agent' }, now)?.agent).toBe('My Agent')
  expect(readChat({ limits: 'junk' }, 'x').data).toEqual(NOTHING.data)
})

test('host: a kept answer needs text and a time and fits the bounds', () => {
  const entries = {
    k1: { answer: 'a', at: 5 },
    k2: { answer: 'b'.repeat(ANSWER_CHARS + 1), at: 5 },
    k3: { answer: 'c' },
    k4: 'x',
    k5: { answer: 'd', at: 'x' },
    [`k${'k'.repeat(KEY_CHARS)}`]: { answer: 'e', at: 1 },
  }
  expect(readChat({ answers: { entries } }, 'x').data.answers).toEqual({ entries: { k1: { answer: 'a', at: 5 } } })
  expect(readChat({ answers: 'junk' }, 'x').data.answers).toEqual({ entries: {} })
})

test('host: a saved session needs its fields, is read once, and the newest 1000 are kept', () => {
  const own = [
    { id: 's1', agent: 'claude-code', title: 'T', cwd: 'E:/p', created: 1, lastActivity: 2, archived: true },
    { id: 's1', agent: 'other', title: 'repeat', cwd: '', created: 1, lastActivity: 1 },
    { id: 's2', agent: 'claude-code', title: 'no times', cwd: 'E:/p' },
    { id: '', agent: 'a', title: 't', cwd: 'c', created: 1, lastActivity: 1 },
    'junk',
    { id: 's3', agent: 'opencode', title: '', cwd: '', created: 3, lastActivity: 4 },
  ]
  expect(readChat({ ownSessions: own }, 'x').data.ownSessions).toEqual([
    { id: 's1', agent: 'claude-code', title: 'T', cwd: 'E:/p', created: 1, lastActivity: 2, archived: true },
    { id: 's3', agent: 'opencode', title: '', cwd: '', created: 3, lastActivity: 4, archived: false },
  ])
  const long = Array.from({ length: MAX_OWN + 25 }, (_, i) => ({ id: `s${i}`, agent: 'a', title: 't', cwd: 'c', created: i, lastActivity: i }))
  const kept = readChat({ ownSessions: long }, 'x').data.ownSessions
  expect(kept.length).toBe(MAX_OWN)
  expect(kept[0]?.id).toBe('s25')
})

test('host: a cap is read by the agent id and changed without touching the others', () => {
  expect(capOf({ a: 5 }, 'a')).toBe(5)
  expect(capOf({ a: 5 }, 'b')).toBeUndefined()
  expect(capOf({}, '__proto__')).toBeUndefined()
  const caps = { a: 5, b: 2 }
  expect(withCap(caps, 'a', 7)).toEqual({ a: 7, b: 2 })
  expect(withCap(caps, 'a', 0)).toEqual({ b: 2 })
  expect(withCap(caps, 'c', 1)).toEqual({ a: 5, b: 2, c: 1 })
  expect(caps).toEqual({ a: 5, b: 2 })
})

test('host: what is remembered for each agent is read back, and only well-formed values are kept', () => {
  const kept = { 'claude-code': { model: 'sonnet', thought_level: 'high' }, opencode: { model: 'big-pickle' } }
  expect(readChat({ chatConfig: kept }, 'x').settings.chatConfig).toEqual(kept)
  // a data.json from before this was kept has none
  expect(readChat({ chatAgents: [] }, 'x').settings.chatConfig).toEqual({})
  expect(readChat({ chatConfig: 'junk' }, 'x').settings.chatConfig).toEqual({})
  // an agent id as for a cap; a key and a value of one short line each; nothing that could reach the prototype
  const damaged: unknown = JSON.parse(
    `{"My Agent":{"model":"m1"},"a|b":{"model":"m2"},"__proto__":{"model":"m3"},"blank":{},"text":"model","list":["model"],"mixed":{"model":"ok","speed":5,"effort":"","":"x","__proto__":"y","long":"${'v'.repeat(CONFIG_VALUE_CHARS + 1)}","line":"a\\nb","thought_level":"low"}}`,
  )
  expect(readChat({ chatConfig: damaged }, 'x').settings.chatConfig).toEqual({ 'My Agent': { model: 'm1' }, mixed: { model: 'ok', thought_level: 'low' } })
  // only the model, the effort and the speed are kept: a mode or any other setting saved by hand is dropped
  const other = readChat({ chatConfig: { a: { model: 'm', mode: 'bypassPermissions', approval_policy: 'never', speed: 'fast', k0: 'v0' } } }, 'x').settings.chatConfig.a
  expect(other).toEqual({ model: 'm', speed: 'fast' })
  // no more agents than the agent list may hold
  const agents = Object.fromEntries(Array.from({ length: MAX_AGENTS + 5 }, (_, i) => [`agent-${i}`, { model: 'm' }]))
  expect(Object.keys(readChat({ chatConfig: agents }, 'x').settings.chatConfig).length).toBe(MAX_AGENTS)
})

test('host: a remembered setting is set and replaced without touching the others or what came in, and only the three kept keys', () => {
  const one = withConfig({}, 'claude-code', 'model', 'sonnet')
  expect(one).toEqual({ 'claude-code': { model: 'sonnet' } })
  const two = withConfig(one, 'claude-code', 'thought_level', 'high')
  expect(two).toEqual({ 'claude-code': { model: 'sonnet', thought_level: 'high' } })
  expect(one).toEqual({ 'claude-code': { model: 'sonnet' } })
  // a replaced value is the newest of the agent's; another agent has its own
  expect(Object.keys(configOf(withConfig(two, 'claude-code', 'model', 'opus'), 'claude-code'))).toEqual(['thought_level', 'model'])
  expect(withConfig(two, 'opencode', 'model', 'free')).toEqual({ 'claude-code': { model: 'sonnet', thought_level: 'high' }, opencode: { model: 'free' } })
  // nothing changes: the same object comes back, so the host does not save
  expect(withConfig(two, 'claude-code', 'model', 'sonnet')).toBe(two)
  const refused: [string, string, string][] = [
    ['a|b', 'model', 'x'],
    ['__proto__', 'model', 'x'],
    ['a', '', 'x'],
    ['a', '__proto__', 'x'],
    ['a', 'model', ''],
    ['a', 'model', 'v'.repeat(CONFIG_VALUE_CHARS + 1)],
    ['a', 'model', 'two\nlines'],
    ['a', 'mode', 'bypassPermissions'],
    ['a', 'approval_policy', 'never'],
    ['a', 'effort', 'high'],
  ]
  for (const [id, key, value] of refused) expect(withConfig(two, id, key, value)).toBe(two)
})

test('host: only the model, the effort and the speed are remembered: by category, or by id when there is no category', () => {
  expect(prefKey({ id: 'x', category: 'model' })).toBe('model')
  expect(prefKey({ id: 'effort', category: 'thought_level' })).toBe('thought_level')
  expect(prefKey({ id: 'speed' })).toBe('speed')
  expect(prefKey({ id: 'model' })).toBe('model')
  // a mode, an approval setting, an option an agent names its own way: never
  expect(prefKey({ id: 'mode', category: 'mode' })).toBeUndefined()
  expect(prefKey({ id: 'mode' })).toBeUndefined()
  expect(prefKey({ id: 'approval_policy' })).toBeUndefined()
  expect(prefKey({ id: 'model', category: 'something_else' })).toBeUndefined()
})

test('host: a new session takes the remembered settings one at a time, walking the list again after each, so a setting a new model brings is set too', () => {
  const select = (id: string, category: string | undefined, current: string, values: string[]) => ({ id, name: id, ...(category === undefined ? {} : { category }), current, values: values.map(v => ({ id: v, name: v })) })
  const wanted = { model: 'opus', thought_level: 'high', speed: 'fast' }
  const done = new Set<string>()
  // the agent's default model has no effort setting
  let options = [select('model', 'model', 'small', ['small', 'opus']), select('mode', 'mode', 'default', ['default', 'bypassPermissions'])]
  expect(nextPreferred(options, done, wanted)).toEqual({ id: 'model', value: 'opus' })
  // the agent answers with a list that now has an effort setting
  options = [select('model', 'model', 'opus', ['small', 'opus']), select('effort', 'thought_level', 'low', ['low', 'high']), select('mode', 'mode', 'default', ['default', 'bypassPermissions'])]
  expect(nextPreferred(options, done, wanted)).toEqual({ id: 'effort', value: 'high' })
  // nothing more: the mode is never set, a speed it does not offer is skipped, and nothing is set twice
  expect(nextPreferred(options, done, wanted)).toBeUndefined()
  // a value already in place, or one the option does not offer, is not set
  expect(nextPreferred([select('model', 'model', 'opus', ['opus'])], new Set(), wanted)).toBeUndefined()
  expect(nextPreferred([select('model', 'model', 'small', ['small'])], new Set(), wanted)).toBeUndefined()
})

test('host: what an agent remembers is handed out as a copy, forgotten one by one or all at once, and put in words', () => {
  const config = { a: { model: 'm1', thought_level: 'high' }, b: { speed: 'fast' } }
  expect(configOf(config, 'a')).toEqual({ model: 'm1', thought_level: 'high' })
  configOf(config, 'a').model = 'changed'
  expect(config.a.model).toBe('m1')
  expect(configOf(config, 'none')).toEqual({})
  expect(configOf({}, '__proto__')).toEqual({})
  expect(withoutConfig(config, 'a', 'model')).toEqual({ a: { thought_level: 'high' }, b: { speed: 'fast' } })
  expect(withoutConfig(config, 'a')).toEqual({ b: { speed: 'fast' } })
  // the last one of an agent leaves no empty entry; a name that is not there changes nothing
  expect(withoutConfig(config, 'b', 'speed')).toEqual({ a: { model: 'm1', thought_level: 'high' } })
  expect(withoutConfig(config, 'a', 'unknown')).toEqual(config)
  expect(withoutConfig(config, 'none')).toEqual(config)
  expect(config).toEqual({ a: { model: 'm1', thought_level: 'high' }, b: { speed: 'fast' } })
  // the model first, then the rest as they were set, with the underscores of an id taken out
  expect(configWords({})).toBe('')
  expect(configWords({ thought_level: 'high', model: 'opus' })).toBe('model opus, thought level high')
  expect(configWords({ speed: 'fast' })).toBe('speed fast')
})

test('host: importing from Agent Client updates the agents this plugin knows under another id, and adds the others', () => {
  const ours = readChat(undefined, 'x').settings.chatAgents
  const theirs = (id: string, over: Partial<ChatAgent> = {}): ChatAgent => ({ id, name: id, command: `C:/their/${id}`, args: ['acp'], keyVars: [], enabled: false, pools: ['account'], ...over })
  const merged = mergeImported(ours, [theirs('claude-code-acp', { name: 'Claude Code ACP', args: ['--x'] }), theirs('opencode', { enabled: true }), theirs('bob-acp')])
  expect(merged.length).toBe(ours.length + 1)
  // a known agent takes the command, arguments and switch, and keeps its own name, key variables and pools
  expect(merged.find(a => a.id === 'claude-code')).toEqual({ id: 'claude-code', name: 'Claude Code', command: 'C:/their/claude-code-acp', args: ['--x'], keyVars: ['ANTHROPIC_API_KEY'], enabled: false, pools: ['account', 'api'] })
  expect(merged.find(a => a.id === 'claude-code-acp')).toBeUndefined()
  expect(merged.find(a => a.id === 'opencode')?.enabled).toBe(true)
  expect(merged.find(a => a.id === 'bob-acp')).toEqual(theirs('bob-acp'))
  // the list that came in is not changed
  expect(ours.find(a => a.id === 'claude-code')?.command).toBe('claude-agent-acp')
  // every id Agent Client uses for an agent here is mapped
  for (const id of ['claude-code-acp', 'codex-acp', 'gemini-cli', 'kiro-cli', 'hermes-agent', 'pi-acp', 'grok-build']) {
    expect(mergeImported(ours, [theirs(id)]).length).toBe(ours.length)
  }
  // an imported agent is checked by the rules data.json is read back with: one they would drop at the next start is skipped now, and
  // one they keep (an id with a space) is added as it is
  const kept = mergeImported(ours, [theirs('My Agent'), theirs('bad|id'), theirs('long-args', { args: ['x'.repeat(501)] }), theirs('no-cmd', { command: '  ' })])
  expect(kept.map(a => a.id)).toEqual([...ours.map(a => a.id), 'My Agent'])
  // the list stays within its bound
  const full = Array.from({ length: MAX_AGENTS }, (_, i) => theirs(`full-${i}`))
  expect(mergeImported(full, [theirs('one-more')]).length).toBe(MAX_AGENTS)
})

test('host: a secret is named by a safe id, and a pool by its words', () => {
  // a preset's id is used as it is, so keys saved before stay found
  for (const p of PRESETS) expect(keyId(p.id)).toBe(`lean-gate-key-${p.id}`)
  expect(keyId('My_Agent.1')).toBe('lean-gate-key-x--4d795f4167656e742e31')
  // every id has a secret of its own: ids that differ only by case or by a dot and a dash never share one
  const ids = ['my-agent', 'my.agent', 'My-Agent', 'my--agent', 'codex', 'Codex', 'x--6d79', '-a', 'a-']
  const secretIds = ids.map(keyId)
  expect(new Set(secretIds).size).toBe(ids.length)
  for (const s of secretIds) expect(/^[a-z0-9-]+$/.test(s)).toBe(true)
  expect(poolName('api')).toBe('API key')
  expect(poolName('account')).toBe('account')
})

test('host: every turn of a gated chat passes the check first, and a refused turn never reaches the agent', async () => {
  const sent: string[] = []
  let asked = 0
  const inner: Chat = {
    sessionId: 's1',
    caps: { images: true, load: true, list: false, subagents: false, quota: false },
    send: async text => {
      sent.push(text)
    },
    answer: () => undefined,
    setMode: async () => undefined,
    setConfig: async () => undefined,
    refreshQuota: async () => {
      asked++
    },
    stop: async () => undefined,
    close: () => undefined,
    on: () => () => undefined,
  }
  let capReached = false
  const chat = gated(inner, () => {
    if (capReached) throw new Error('The daily API limit is reached.')
  })
  expect(chat.sessionId).toBe('s1')
  expect(chat.caps.images).toBe(true)
  await chat.send('first')
  // the cap is crossed: the pane's message and the note timer's are both refused, whoever sends
  capReached = true
  let refused = ''
  await chat.send('Open note: x').catch((e: unknown) => {
    refused = e instanceof Error ? e.message : ''
  })
  expect(refused).toBe('The daily API limit is reached.')
  expect(sent).toEqual(['first'])
  capReached = false
  await chat.send('again')
  expect(sent).toEqual(['first', 'again'])
  // asking for the limits is not a turn: it goes through whatever the cap says
  capReached = true
  await chat.refreshQuota()
  expect(asked).toBe(1)
})

test('unsent sessions: kept once, newest MAX_UNSENT, dropped at their first turn, read back from data.json', () => {
  const u: string[] = []
  noteUnsent(u, 'opencode', 's1')
  noteUnsent(u, 'opencode', 's1')
  noteUnsent(u, 'opencode', '')
  noteUnsent(u, 'claude-code', 'c1')
  expect(u).toEqual(['s1'])
  expect(noteSent(u, 's2')).toBe(false)
  expect(noteSent(u, 's1')).toBe(true)
  expect(u).toEqual([])
  for (let i = 0; i < MAX_UNSENT + 3; i++) noteUnsent(u, 'opencode', `s${i}`)
  expect(u.length).toBe(MAX_UNSENT)
  expect(u[0]).toBe('s3')
  expect(readChat({ unsent: ['a', '', 'b'] }, 'x').data.unsent).toEqual(['a', 'b'])
  expect(readChat({ unsent: 'junk' }, 'x').data.unsent).toEqual([])
  expect(readChat({ unsent: ['a', 5] }, 'x').data.unsent).toEqual([])
})

test('host: what a chat was not told goes in front of its next prompt, and stays when the send is refused', async () => {
  const sent: string[] = []
  let fail = false
  const inner: Chat = {
    sessionId: 's1',
    caps: { images: true, load: true, list: false, subagents: false, quota: false },
    send: async text => {
      if (fail) throw new Error('A turn is already running. Stop it first.')
      sent.push(text)
    },
    answer: () => undefined,
    answerQuestion: () => undefined,
    setMode: async () => undefined,
    setConfig: async () => undefined,
    refreshQuota: async () => undefined,
    stop: async () => undefined,
    close: () => undefined,
    on: () => () => undefined,
  }
  let waiting = ['note one', 'note two']
  const chat = noted(inner, () => waiting.splice(0), lines => { waiting = [...lines, ...waiting] })
  fail = true
  let refused = ''
  await chat.send('hello').catch((e: unknown) => { refused = e instanceof Error ? e.message : '' })
  expect(refused).toBe('A turn is already running. Stop it first.')
  expect(waiting).toEqual(['note one', 'note two'])
  fail = false
  await chat.send('hello')
  await chat.send('again')
  expect(sent).toEqual(['note one\nnote two\n\nhello', 'again'])
})

test('host: what a chat was not told is kept for the next prompt when the turn fails, whichever way', async () => {
  for (const [end, kept] of [
    [{ kind: 'error', message: 'overloaded' }, true],
    [{ kind: 'limit-hit', message: 'The limit is reached.' }, true],
    [{ kind: 'exit', code: 1, stderr: '' }, true],
    [{ kind: 'done', stop: 'end_turn' }, false],
  ] as [ChatEvent, boolean][]) {
    const heard = new Set<(e: ChatEvent) => void>()
    const inner = {
      send: async () => {
        for (const f of heard) f(end)
      },
      on: (f: (e: ChatEvent) => void) => {
        heard.add(f)
        return () => heard.delete(f)
      },
    } as unknown as Chat
    let waiting = ['note one']
    await noted(inner, () => waiting.splice(0), lines => { waiting = [...lines, ...waiting] }).send('hello')
    expect(waiting).toEqual(kept ? ['note one'] : [])
    expect(heard.size).toBe(0)
  }
})

test('host: a side session needs a title and a prompt, and its title is one short line', () => {
  expect(sideRequest({ title: ' Fix\n the tests ', prompt: 'do it' })).toEqual({ title: 'Fix the tests', prompt: 'do it' })
  expect(sideRequest({ title: 't', prompt: 'p', cwd: '  ' })).toEqual({ title: 't', prompt: 'p' })
  expect(sideRequest({ title: 't', prompt: 'p', cwd: 'E:/x' })).toEqual({ title: 't', prompt: 'p', cwd: 'E:/x' })
  for (const bad of [{ prompt: 'p' }, { title: ' ', prompt: 'p' }, { title: 't', prompt: ' ' }, { title: 't', prompt: 5 }, { title: 't', prompt: 'x'.repeat(50_001) }, { title: 't', prompt: 'p', cwd: 7 }]) {
    let refused = false
    try {
      sideRequest(bad)
    } catch {
      refused = true
    }
    expect(refused).toBe(true)
  }
  expect(endedNote('Fix the tests', 'k2')).toBe('The side session "Fix the tests" ended its first turn. read_session with key k2 gives its answer.')
})

test('host: a side folder is the asking chat\'s folder or below it, never beside it', () => {
  expect(withinFolder('E:\\work\\app', 'E:\\work\\app', true)).toBe(true)
  expect(withinFolder('E:\\work\\app', 'e:/work/app/sub/', true)).toBe(true)
  expect(withinFolder('E:\\work\\app', 'E:\\work\\app2', true)).toBe(false)
  expect(withinFolder('E:\\work\\app', 'E:\\work', true)).toBe(false)
  expect(withinFolder('C:\\', 'C:\\Users', true)).toBe(true)
  expect(withinFolder('/', '/tmp', false)).toBe(true)
  expect(withinFolder('/a/B', '/a/b/c', false)).toBe(false)
})
