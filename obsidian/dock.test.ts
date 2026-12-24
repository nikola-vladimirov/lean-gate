import { expect, test } from 'claude-code/testing'

import { askOf } from './chat-map'
import type { ChatInfo } from './chat-types'
import { askedParts, askedWords, countWords, keptLine, waitBar } from './dock'

const chat = (key: string, state: ChatInfo['state'], waitingSince?: number, lastActivity = 0): ChatInfo => ({ key, title: key, agentId: 'agent', pool: 'account', cwd: 'C:/work', state, lastActivity, ...(waitingSince === undefined ? {} : { waitingSince }) })
const name = (c: ChatInfo): string => `Chat ${c.key}`

test('G9: the count is said only when more than one card waits', () => {
  expect(countWords(0)).toBe('')
  expect(countWords(1)).toBe('')
  expect(countWords(3)).toBe('3 waiting for you, oldest first')
})

test('G9: what was asked is one line, without the empty parts, and a long one is cut with "..."', () => {
  expect(askedWords('Run this command?', 'npm test\n  && npm run build', '')).toBe('Run this command? npm test && npm run build')
  const long = askedWords('Run this command?', 'x'.repeat(500))
  expect(long).toHaveLength(200)
  expect(long.endsWith('...')).toBe(true)
})

test('G9: the line that stays says what was asked and what became of it, on one line', () => {
  expect(keptLine('Run this command? npm test', 'You chose: Allow')).toBe('Run this command? npm test · You chose: Allow')
  expect(keptLine('Which color?', 'You answered:\nColor: Red\nSize: big,\ttall')).toBe('Which color? · You answered: Color: Red; Size: big, tall')
  expect(keptLine('Let this chat use example.com?', 'Stopped.')).toBe('Let this chat use example.com? · Stopped.')
  // Nothing said (a card closed by hand): it was answered all the same.
  expect(keptLine('A request', '')).toBe('A request · Answered.')
})

test('G9: a command too long for its title is shown once and whole, a short one with its description', () => {
  const command = `git log --oneline ${'--author=someone '.repeat(30)}--all`
  const ask = (rawInput: object, content: object[] = []) => askOf({ options: [{ optionId: 'yes', name: 'Yes', kind: 'allow_once' }], toolCall: { toolCallId: 't', kind: 'execute', title: command, rawInput, content } })
  const long = ask({ command }, [{ type: 'content', content: { type: 'text', text: 'Looks at the history' } }])
  expect(long.title.endsWith('...')).toBe(true)
  const shown = askedParts(long.toolKind, long.title, long.detail)
  expect(shown.what).toBe(`${command}\n\nLooks at the history`)
  expect(shown.more).toBeUndefined()
  expect(askedParts('execute', 'npm test', 'Runs the tests')).toEqual({ what: 'npm test', more: 'Runs the tests' })
  expect(askedParts('execute', 'npm test', 'npm test')).toEqual({ what: 'npm test', more: undefined })
  // A title that only looks cut is left as it is.
  expect(askedParts('execute', 'wait...', 'Waits a bit')).toEqual({ what: 'wait...', more: 'Waits a bit' })
})

test('G9: the pane names no chat when only the one on screen, or none, needs the owner', () => {
  expect(waitBar([chat('a', 'working'), chat('b', 'idle')], 'a', name)).toBeUndefined()
  expect(waitBar([chat('a', 'needs-you', 1)], 'a', name)).toBeUndefined()
})

test('G9: one other chat is named; with more it says how many and goes to the one waiting longest', () => {
  expect(waitBar([chat('a', 'needs-you', 5), chat('b', 'working')], 'b', name)).toEqual({ key: 'a', words: 'Chat a needs you', label: 'Chat a needs you. Go to it.' })
  const open = [chat('a', 'needs-you', 30), chat('b', 'needs-you', 10), chat('c', 'needs-you', 20), chat('d', 'needs-you', 1)]
  // The one on screen does not count, though it has waited longest.
  expect(waitBar(open, 'd', name)).toEqual({ key: 'b', words: '3 chats need you', label: '3 chats need you. Go to the one that has waited longest, Chat b.' })
  // With no chat on screen (the list is out) every waiting chat counts.
  expect(waitBar(open, undefined, name)?.key).toBe('d')
  // A chat without a time of its own waits since it last did anything.
  expect(waitBar([chat('a', 'needs-you', 30), chat('b', 'needs-you', undefined, 10)], undefined, name)?.key).toBe('b')
})
