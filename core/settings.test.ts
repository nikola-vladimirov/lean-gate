import { expect, test } from 'claude-code/testing'

import {
  FIELDS,
  LINES,
  apply,
  fieldFor,
  guard,
  hostOk,
  isJson,
  lookup,
  originOk,
  parseChange,
  ponytailLevel,
  ponytailPick,
  ponytailPlugin,
  ponytailState,
  tokenOk,
  validate,
  view,
} from './settings'
import { TABS, TOP_ROW } from './tabs'

const value = (key: string, raw: unknown, json?: Record<string, unknown>) => {
  const checked = validate(key, raw, json)
  return checked.ok ? checked.value : `error: ${checked.error}`
}

test('enum keys take only their allowed values', () => {
  expect(value('mode', 'block')).toBe('block')
  expect(value('mode', 'loud')).toContain('expected one of off, warn, block')
  expect(value('mode', true)).toContain('expected text')
  expect(value('review_mode', 'two-outside')).toBe('two-outside')
  expect(value('review_mode', 'three')).toContain('expected one of')
  expect(value('scope', 'everywhere')).toBe('everywhere')
})

test('boolean keys take true or false, as text or as a boolean', () => {
  expect(value('quiet', 'true')).toBe(true)
  expect(value('quiet', false)).toBe(false)
  expect(value('auto_memory', 'false')).toBe(false)
  expect(value('quiet', 'yes')).toContain('expected true or false')
  expect(value('quiet', 1)).toContain('expected true or false')
  expect(value('helpers.guard_hints', 'false')).toBe(false)
  expect(value('grill.docs', 'false')).toBe(false)
  expect(value('helpers.ponytail', 'true')).toContain('unknown key')
  expect(value('helpers.nothing', 'true')).toContain('unknown key')
  expect(value('ponytail.level', 'ultra')).toBe('ultra')
  expect(value('ponytail.level', 'on')).toContain('expected one of off, lite, full, ultra')
  expect(value('grill.when', 'plans')).toBe('plans')
  expect(value('grill.when', 'always')).toContain('expected one of off, asked, fuzzy, plans')
})

test('integer keys take whole numbers inside their range', () => {
  expect(value('max_agents', '0')).toBe(0)
  expect(value('max_agents', 6)).toBe(6)
  expect(value('max_agents', '101')).toContain('from 0 to 100')
  expect(value('max_agents', '-1')).toContain('from 0 to 100')
  expect(value('max_agents', '2.5')).toContain('whole number')
  expect(value('max_agents', ' 3')).toContain('whole number')
  expect(value('max_agents', 2.5)).toContain('whole number')
  expect(value('delegate_after_lead_calls', '0')).toContain('from 1 to 1000')
  expect(value('context_limit', '500000')).toBe(500000)
  expect(value('context_limit', '999')).toContain('from 1000')
})

test('text keys: Go model pattern, mode names that exist, empty values', () => {
  expect(value('opencode_go', 'opencode-go/glm-5.3')).toBe('opencode-go/glm-5.3')
  expect(value('opencode_go', '')).toBe('')
  expect(value('opencode_go', 'glm-5.3')).toContain('expected opencode-go/<model>')
  expect(value('opencode_go', 'opencode-go/a b')).toContain('expected opencode-go/<model>')
  expect(value('default_mode', 'Balanced')).toBe('Balanced')
  expect(value('default_mode', 'Balanced', { modes: {} })).toBe('Balanced')
  expect(value('default_mode', 'Nowhere', { modes: {} })).toContain('expected a mode name')
  expect(value('default_mode', 'Mine', { modes: { Mine: { scope: 'on' } } })).toBe('Mine')
  expect(value('default_mode', '')).toBe(undefined)
  expect(value('default_mode', '1bad')).toContain('expected a mode name')
})

test('unknown and unsafe keys are refused', () => {
  for (const key of ['nope', 'workflow', 'person', '__proto__', 'constructor', 'helpers', 'rules', 'helpers.__proto__', 'rules.']) {
    expect(value(key, 'x')).toContain('unknown key')
  }
})

test('per-rule keys need a known rule id, or a custom rule in the file', () => {
  expect(value('rules.max-agents', 'block')).toBe('block')
  expect(value('rules.max-agents', 'strict')).toContain('expected one of off, warn, block')
  expect(value('rules.not-a-rule', 'block')).toContain('unknown key')
  expect(value('rules.mine', 'warn')).toContain('unknown key')
  expect(value('rules.mine', 'warn', { custom_rules: [{ id: 'mine' }] })).toBe('warn')
  expect(value('reminders.tests-before-done', 'every')).toBe('every')
  expect(value('reminders.tests-before-done', 'daily')).toContain('expected one of once, every')
  expect(fieldFor('rules.constructor')).toBe(undefined)
})

test('apply sets one key, keeps the rest, never mutates and can unset', () => {
  const json = { mode: 'warn', routing: { code: 'sonnet:high' }, helpers: { context_nudge: false }, default_mode: 'Lean' }
  const frozen = JSON.stringify(json)

  expect(apply(json, 'mode', 'block')).toEqual({ ...json, mode: 'block' })
  expect(apply(json, 'max_agents', 3)).toEqual({ ...json, max_agents: 3 })
  expect(apply(json, 'helpers.guard_hints', false)).toEqual({ ...json, helpers: { context_nudge: false, guard_hints: false } })
  expect(apply(json, 'helpers.context_nudge', true)).toEqual({ ...json, helpers: { context_nudge: true } })
  expect(apply({ rules: { a: 'off' } }, 'rules.max-agents', 'block')).toEqual({ rules: { a: 'off', 'max-agents': 'block' } })
  expect(apply({ helpers: 'wrong' }, 'helpers.guard_hints', false)).toEqual({ helpers: { guard_hints: false } })
  expect(apply({}, 'ponytail.level', 'lite')).toEqual({ ponytail: { level: 'lite' } })
  expect(apply(json, 'default_mode', undefined)).toEqual({ mode: 'warn', routing: { code: 'sonnet:high' }, helpers: { context_nudge: false } })
  expect(JSON.stringify(json)).toBe(frozen)
})

test('the table covers only real tab items, once each, and every item shows something', () => {
  const ids = new Set([...TABS.flatMap(t => t.items.map(i => i.id)), ...TOP_ROW.map(i => i.id)])

  expect(new Set(FIELDS.map(f => f.key)).size).toBe(FIELDS.length)
  for (const f of FIELDS) {
    expect(ids.has(f.item)).toBe(true)
    expect(validate(f.key, String(f.def)).ok || f.kind === 'text').toBe(true)
  }
  for (const id of Object.keys(LINES)) expect(ids.has(id)).toBe(true)
  for (const id of ids) expect(FIELDS.some(f => f.item === id) || (LINES[id] ?? '') !== '').toBe(true)
  expect(ids.has('rule-levels')).toBe(true)
})

test('view follows the tab model: Simple drops advanced items, rows show file, default and invalid values', () => {
  const json = { mode: 'block', max_agents: 'many', helpers: { quiet: 1 }, rules: { 'max-agents': 'block', bogus: 'block' }, default_mode: 'Nowhere' }
  const simple = view(json, false)
  const full = view(json, true)
  const items = (v: typeof simple) => v.tabs.flatMap(t => t.items.map(i => `${t.id}/${i.id}`))

  expect(simple.tabs.map(t => t.id)).toEqual(TABS.map(t => t.id))
  expect(simple.top.map(i => i.id)).toEqual(TOP_ROW.map(i => i.id))
  expect(items(simple)).not.toContain('work/context-limit')
  expect(items(full)).toContain('work/context-limit')
  expect(items(full).length).toBe(TABS.flatMap(t => t.items).length)

  const rows = full.top.concat(full.tabs.flatMap(t => t.items)).flatMap(i => i.rows)
  const row = (key: string) => rows.find(r => r.key === key)
  expect(row('mode')).toMatchObject({ value: 'block', source: 'file' })
  expect(row('max_agents')).toMatchObject({ value: '0', source: 'invalid', bad: '"many"' })
  expect(row('context_limit')).toMatchObject({ value: '300000', source: 'default', min: 1000 })
  expect(row('rules.max-agents')).toMatchObject({ value: 'block', source: 'file' })
  expect(row('rules.bogus')).toBe(undefined)
  expect(row('default_mode')).toMatchObject({ value: '', source: 'invalid', bad: '"Nowhere"' })
})

test('lookup gives the effective value and refuses unknown keys', () => {
  expect(lookup({}, 'scope')).toMatchObject({ value: 'projects', source: 'default' })
  expect(lookup({ scope: 'everywhere' }, 'scope')).toMatchObject({ value: 'everywhere', source: 'file' })
  // The retired panel keys are unknown now: a file that still has them is left as it is.
  expect(lookup({ panel: true }, 'panel')).toBe(undefined)
  expect(lookup({ helpers: { ponytail: false } }, 'ponytail.level')).toMatchObject({ value: 'off', source: 'file' })
  expect(lookup({ helpers: { ponytail: false }, ponytail: { level: 'lite' } }, 'ponytail.level')).toMatchObject({ value: 'lite' })
  expect(lookup({}, 'workflow')).toBe(undefined)
})

test('E15: a session starts at the level set, a project may turn it off or on, and the state file is read strictly', () => {
  expect(ponytailLevel({})).toBe('full')
  expect(ponytailLevel({ ponytail: { level: 'ultra' } })).toBe('ultra')
  expect(ponytailLevel({ ponytail: { level: 'loud' } })).toBe('full')
  expect(ponytailLevel({ helpers: { ponytail: false } })).toBe('off')
  expect(ponytailLevel({ ponytail: { level: 'lite' } }, { ponytail: false })).toBe('off')
  expect(ponytailLevel({ ponytail: { level: 'off' } }, { ponytail: true })).toBe('full')
  expect(ponytailState('pick:lite\n')).toEqual({ level: 'lite', picked: true })
  expect(ponytailState('full\n')).toEqual({ level: 'full', picked: false })
  for (const bad of [undefined, '', 'loud', 'pick:', 'full off']) expect(ponytailState(bad)).toBe(undefined)
  expect(ponytailPlugin('{"enabledPlugins":{"ponytail@ponytail": true}}')).toBe(true)
  for (const off of [undefined, '{"enabledPlugins":{"ponytail@ponytail":false}}', '{"enabledPlugins":{"lean-gate@lean-gate":true}}']) expect(ponytailPlugin(off)).toBe(false)
})

test('E15: what a prompt picks for the session', () => {
  const pick = (prompt: string, now = 'full', start = 'full') => ponytailPick(prompt, now, start)
  expect(pick('/ponytail lite')).toBe('lite')
  expect(pick('/lean-gate:ponytail ultra and go')).toBe('ultra')
  expect(pick('/ponytail off')).toBe('off')
  expect(pick('Stop ponytail.')).toBe('off')
  expect(pick('normal mode')).toBe('off')
  expect(pick('/ponytail', 'off', 'lite')).toBe('lite')
  expect(pick('/ponytail', 'off', 'off')).toBe('full')
  for (const no of ['/ponytail', '/ponytail-review', '/ponytail loud', 'add a normal mode toggle', 'ponytail lite']) expect(pick(no)).toBe(undefined)
})

const same = (a: string, b: string) => a === b
const ctx = { port: 4321, token: 'abc123', equal: same }
const get = (extra = {}) => ({ method: 'GET', path: '/', host: '127.0.0.1:4321', queryToken: 'abc123', ...extra })
const post = (extra = {}) => ({
  method: 'POST', path: '/api/settings', host: '127.0.0.1:4321', headerToken: 'abc123', contentType: 'application/json', ...extra,
})

test('tokenOk needs a non-empty string of the right length that the compare accepts', () => {
  expect(tokenOk('abc123', 'abc123', same)).toBe(true)
  expect(tokenOk('abc123', 'abc124', same)).toBe(false)
  expect(tokenOk('abc123', 'abc12', same)).toBe(false)
  expect(tokenOk('abc123', undefined, same)).toBe(false)
  expect(tokenOk('abc123', ['abc123'], same)).toBe(false)
  expect(tokenOk('', '', same)).toBe(false)
  expect(tokenOk('abc123', 'abc123', () => false)).toBe(false)
})

test('hostOk accepts only the loopback names with the server port (DNS rebinding)', () => {
  expect(hostOk('127.0.0.1:4321', 4321)).toBe(true)
  expect(hostOk('localhost:4321', 4321)).toBe(true)
  expect(hostOk('LOCALHOST:4321', 4321)).toBe(true)
  expect(hostOk('evil.example:4321', 4321)).toBe(false)
  expect(hostOk('127.0.0.1:4322', 4321)).toBe(false)
  expect(hostOk('127.0.0.1', 4321)).toBe(false)
  expect(hostOk('localhost.evil.example:4321', 4321)).toBe(false)
  expect(hostOk(undefined, 4321)).toBe(false)
})

test('originOk and isJson', () => {
  expect(originOk(undefined, '127.0.0.1:4321')).toBe(true)
  expect(originOk('http://127.0.0.1:4321', '127.0.0.1:4321')).toBe(true)
  expect(originOk('http://localhost:4321', '127.0.0.1:4321')).toBe(false)
  expect(originOk('http://evil.example', '127.0.0.1:4321')).toBe(false)
  expect(originOk('null', '127.0.0.1:4321')).toBe(false)
  expect(isJson('application/json')).toBe(true)
  expect(isJson('Application/JSON; charset=utf-8')).toBe(true)
  expect(isJson('text/plain')).toBe(false)
  expect(isJson('application/x-www-form-urlencoded')).toBe(false)
  expect(isJson(undefined)).toBe(false)
})

test('guard: the page needs the query token, the API the header token, a POST also JSON and a same Origin', () => {
  expect(guard(get(), ctx)).toEqual({ ok: true })
  expect(guard(get({ queryToken: undefined }), ctx)).toMatchObject({ ok: false, status: 403 })
  expect(guard(get({ queryToken: 'zzz999' }), ctx)).toMatchObject({ ok: false, status: 403 })
  expect(guard(get({ host: 'evil.example:4321' }), ctx)).toMatchObject({ ok: false, status: 403 })
  expect(guard(get({ method: 'PUT' }), ctx)).toMatchObject({ ok: false, status: 405 })
  expect(guard(get({ method: 'POST', path: '/' }), ctx)).toMatchObject({ ok: false, status: 405 })

  expect(guard(get({ path: '/api/settings', queryToken: undefined, headerToken: 'abc123' }), ctx)).toEqual({ ok: true })
  expect(guard(get({ path: '/api/settings' }), ctx)).toMatchObject({ ok: false, status: 403 })

  expect(guard(post(), ctx)).toEqual({ ok: true })
  expect(guard(post({ origin: 'http://127.0.0.1:4321' }), ctx)).toEqual({ ok: true })
  expect(guard(post({ headerToken: undefined, queryToken: 'abc123' }), ctx)).toMatchObject({ ok: false, status: 403 })
  expect(guard(post({ contentType: 'text/plain' }), ctx)).toMatchObject({ ok: false, status: 415 })
  expect(guard(post({ origin: 'http://evil.example' }), ctx)).toMatchObject({ ok: false, status: 403 })
  expect(guard(post({ host: 'evil.example:4321' }), ctx)).toMatchObject({ ok: false, status: 403 })
})

test('parseChange takes a key and a text, number or boolean value only', () => {
  expect(parseChange('{"key":"mode","value":"block"}')).toEqual({ ok: true, key: 'mode', value: 'block' })
  expect(parseChange('{"key":"quiet","value":true}')).toEqual({ ok: true, key: 'quiet', value: true })
  expect(parseChange('{"key":"max_agents","value":4}')).toEqual({ ok: true, key: 'max_agents', value: 4 })
  expect(parseChange('not json')).toMatchObject({ ok: false })
  expect(parseChange('[]')).toMatchObject({ ok: false })
  expect(parseChange('{"value":"x"}')).toMatchObject({ ok: false })
  expect(parseChange('{"key":"mode","value":{"a":1}}')).toMatchObject({ ok: false })
  expect(parseChange('{"key":"mode"}')).toMatchObject({ ok: false })
})
