import { expect, test } from 'claude-code/testing'

import { answered, answerLine, isRequestId, newRequest, parseRequest, requestId, runProblem, running, textProblem, type Request } from './request'

const NOW = new Date('2026-12-22T16:05:00Z')
const ID = '2026-12-22-160500-review-on-another-level'
const RUN = ['lean-gate', 'mode', 'edit', 'Lean', 'review=opus:high']
const FILED = { id: ID, title: 'Review: on another level', why: 'Because.\n\n## Answer\nnot one', run: RUN, from: 'E:/a b/proj', session: 's-1', asked: '2026-12-22T16:05:00Z' }
// A made-up token in two parts, so no key-shaped string stands in this file.
const TOKEN = `ghp_${'a1B2'.repeat(10)}`

test('an id is the UTC time and a slug of the title, and nothing else names a file', () => {
  expect(requestId('Review on another level!', NOW)).toBe(ID)
  expect(requestId('Пусни го', NOW)).toBe('2026-12-22-160500-request')
  expect(isRequestId(requestId('x'.repeat(100), NOW))).toBe(true)
  for (const bad of ['../x', `${ID}/..`, 'x', '']) expect(isRequestId(bad)).toBe(false)
})

test('a request reads back as filed; running and the answer change only what they must', () => {
  const text = newRequest(FILED)
  const r = parseRequest(text) as Request
  expect(r).toEqual({ ...FILED, why: 'Because.\n\n### Answer\nnot one', status: 'waiting', answered: '', exit: undefined, answer: '' })
  expect(running(text)).toBe(text.replace('status: waiting', 'status: running'))
  const failed = answered(running(text), { status: 'failed', answered: '2026-12-22T17:00:00Z', exit: 2, answer: 'line one\n```\nquoted\n```\nboom\n', output: true })
  expect(failed).toContain('\n````text\n')
  expect(parseRequest(failed)).toEqual({ ...r, status: 'failed', answered: '2026-12-22T17:00:00Z', exit: 2, answer: 'line one\n```\nquoted\n```\nboom' })
  expect(answerLine(parseRequest(failed) as Request)).toBe(`lean-gate: the owner approved your request "Review: on another level" (${ID}), but the command failed (exit 2): boom Read it with lean-gate request show ${ID}.`)
  const no = answered(text.replace(/\n/g, '\r\n'), { status: 'declined', answered: '2026-12-22T17:00:00Z', answer: 'Not now.' })
  expect(no.endsWith('\r\n\r\n## Answer\r\n\r\nNot now.\r\n')).toBe(true)
  expect(answerLine(parseRequest(no) as Request)).toBe(`lean-gate: the owner said no to your request "Review: on another level" (${ID}): Not now.`)
  const yes = answered(newRequest({ ...FILED, run: [] }), { status: 'approved', answered: '2026-12-22T17:00:00Z', answer: '' })
  expect(yes).not.toContain('run:')
  expect(yes).not.toContain('\n## Answer')
  expect(answerLine(parseRequest(yes) as Request)).toBe(`lean-gate: the owner approved your request "Review: on another level" (${ID}).`)
  expect(parseRequest(text.replace('status: waiting', 'status: maybe'))).toBeUndefined()
  expect(parseRequest(text.replace(/run: .*/, 'run: git push'))).toBeUndefined()
  expect(parseRequest('# a note\n')).toBeUndefined()
})

test('a command is lean-gate, git or gh, short, plain and with no secret; the words are too', () => {
  for (const run of [[], RUN, ['git', 'push'], ['gh', 'pr', 'merge', '12', '--merge']]) expect(runProblem(run)).toBeUndefined()
  const refused: [string[], string][] = [
    [['rm', '-rf', 'x'], 'lean-gate, git, gh'],
    [['lean-gate', 'request', 'approve', ID], 'lean-gate request'],
    [['git', ...Array<string>(40).fill('a')], '40 arguments'],
    [['git', 'a'.repeat(2000)], '2,000'],
    [['git', 'commit', '-m', 'a\nb'], 'invisible'],
    [['git', 'log', '\u202etxt.exe'], 'invisible'],
    [['gh', 'secret', 'set', 'X', '--body', TOKEN], 'secret'],
  ]
  for (const [run, word] of refused) expect(runProblem(run)).toContain(word)
  // Invisible or blank-looking: soft hyphen, Arabic letter mark, word joiner to U+2065, fillers, braille blank, a tag letter.
  for (const c of [0xad, 0x61c, 0x2060, 0x2062, 0x2065, 0x115f, 0x1160, 0x2800, 0x3164, 0xffa0, 0xe0041]) expect(runProblem(['git', `a${String.fromCodePoint(c)}b`])).toContain('invisible')
  expect(textProblem('Fine', 'one\r\ntwo')).toBeUndefined()
  expect(textProblem('  ', '')).toContain('title')
  expect(textProblem('a'.repeat(201), '')).toContain('200')
  expect(textProblem('a\nb', '')).toContain('control')
  expect(textProblem('a', `use ${TOKEN}`)).toContain('secret')
})
