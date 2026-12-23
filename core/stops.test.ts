import { expect, test } from 'claude-code/testing'

import { FIRST, NOTES, REMINDERS, STOPS } from './stops'

type Builder = (...args: string[]) => string
const every = (): [string, string][] =>
  Object.entries({ ...STOPS, ...prefixed('reminder', REMINDERS), ...prefixed('note', NOTES), ...prefixed('first', FIRST) }).map(([name, build]) => [name, (build as Builder)('AAA', 'BBB', 'CCC')])
const prefixed = (p: string, o: Record<string, unknown>) => Object.fromEntries(Object.entries(o).map(([k, v]) => [`${p}:${k}`, v]))

// E3: nothing waits for a tap in the Claude app, so no message may send anyone to one.
test('no stop, reminder or note says press, panel or button', () => {
  const all = every()
  expect(all.length).toBeGreaterThan(40)
  // Whole words: the "press" in WordPress is no press.
  for (const [name, text] of all) expect(`${name}: ${text}`).not.toMatch(/\b(press(es|ed|ing)?|panels?|buttons?)\b/i)
})

test('the hard stops (contract section 6) each have a message, and what only the owner decides is filed as a request', () => {
  const hard = ['no-secrets-outward', 'no-haiku-coding', 'free-opencode-only', 'owner-only', 'verdict-before-next', 'lean-gate-first', 'distinctive-session-names', 'agent-needs-model-effort', 'opencode-routed-work', 'lead-only']
  for (const rule of hard) expect(Object.keys(STOPS)).toContain(rule)
  expect(STOPS['owner-only']('changing settings')).toContain('lean-gate request add')
  expect(STOPS['owner-only']('changing settings')).toContain('then go on with other work')
  expect(FIRST.register()).toContain('lean-gate request add')
})
