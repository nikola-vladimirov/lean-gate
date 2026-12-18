import { expect, test } from 'claude-code/testing'
import { handoffText } from './handoff'

const HEADER = 'Continuing a conversation from another agent.'

test('D3: an empty turns list gives just the header line', () => {
  expect(handoffText([], 1000)).toBe(HEADER)
})

test('D3: the first user turn is kept as the goal', () => {
  const out = handoffText(
    [
      { role: 'agent', text: 'hello' },
      { role: 'user', text: 'build X' },
      { role: 'agent', text: 'built' },
    ],
    1000,
  )
  expect(out.split('\n')[0]).toBe(HEADER)
  expect(out.includes('User: build X')).toBe(true)
})

test('D3: turn text is trimmed in each line', () => {
  const out = handoffText([{ role: 'user', text: '  build X  ' }], 1000)
  expect(out).toBe(`${HEADER}\nUser: build X`)
})

test('D3: newest turns are kept whole and the output stays within maxChars', () => {
  const out = handoffText(
    [
      { role: 'user', text: 'goal' },
      { role: 'agent', text: 'x'.repeat(100) },
      { role: 'user', text: 'y'.repeat(100) },
      { role: 'agent', text: 'newest' },
    ],
    100,
  )
  expect(out.length <= 100).toBe(true)
  expect(out.includes('User: goal')).toBe(true)
  expect(out.includes('Agent: newest')).toBe(true)
  expect(out.includes('x'.repeat(100))).toBe(false)
  expect(out.includes('y'.repeat(100))).toBe(false)
})

test('D3: an older turn that does not fit is dropped whole, never cut', () => {
  const big = 'z'.repeat(200)
  const out = handoffText(
    [
      { role: 'user', text: 'goal' },
      { role: 'agent', text: big },
      { role: 'user', text: 'short' },
    ],
    100,
  )
  expect(out.includes(big)).toBe(false)
  expect(out.includes('z')).toBe(false)
  expect(out.includes('User: short')).toBe(true)
  expect(out.includes('User: goal')).toBe(true)
})
