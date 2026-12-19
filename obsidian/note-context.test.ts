import { expect, test } from 'claude-code/testing'

import { NoteTimer } from './note-context'

interface Fake {
  timers: { set: (f: () => void, ms: number) => unknown; clear: (h: unknown) => void }
  calls: { f: () => void; id: number; ms: number }[]
  fire: () => void
}

function fake(): Fake {
  const calls: { f: () => void; id: number; ms: number }[] = []
  let nextId = 1
  const timers = {
    set: (f: () => void, ms: number): unknown => {
      const id = nextId++
      calls.push({ f, id, ms })
      return id
    },
    clear: (h: unknown): void => {
      const i = calls.findIndex(c => Object.is(c.id, h))
      if (i >= 0) calls.splice(i, 1)
    },
  }
  return { timers, calls, fire: () => { calls.splice(0).forEach(c => c.f()) } }
}

test('D5: fires once after the delay, while the chat is ready', () => {
  const f = fake()
  const sent: string[] = []
  const t = new NoteTimer(15000, p => sent.push(p), f.timers)
  t.setReady(true)
  t.opened('a.md')
  expect(f.calls.map(c => c.ms)).toEqual([15000])
  expect(sent).toEqual([])
  f.fire()
  expect(sent).toEqual(['a.md'])
  expect(f.calls).toEqual([])
})

test('D5: not sent while the chat is busy when the timer fires', () => {
  const f = fake()
  const sent: string[] = []
  const t = new NoteTimer(15000, p => sent.push(p), f.timers)
  t.setReady(true)
  t.opened('a.md')
  t.setReady(false)
  f.fire()
  expect(sent).toEqual([])
})

test('D5: sent as soon as the chat is ready again after a busy fire', () => {
  const f = fake()
  const sent: string[] = []
  const t = new NoteTimer(15000, p => sent.push(p), f.timers)
  t.setReady(true)
  t.opened('a.md')
  t.setReady(false)
  f.fire()
  expect(sent).toEqual([])
  t.setReady(true)
  expect(sent).toEqual(['a.md'])
})

test('D5: switching notes before the delay cancels the first note', () => {
  const f = fake()
  const sent: string[] = []
  const t = new NoteTimer(15000, p => sent.push(p), f.timers)
  t.setReady(true)
  t.opened('a.md')
  t.opened('b.md')
  expect(f.calls.map(c => c.ms)).toEqual([15000])
  f.fire()
  expect(sent).toEqual(['b.md'])
})

test('D5: the same note is not sent twice in a row', () => {
  const f = fake()
  const sent: string[] = []
  const t = new NoteTimer(15000, p => sent.push(p), f.timers)
  t.setReady(true)
  t.opened('a.md')
  f.fire()
  expect(sent).toEqual(['a.md'])
  t.opened('a.md')
  f.fire()
  expect(sent).toEqual(['a.md'])
})

test('D5: asked() counts as sent and cancels the timer for the open note', () => {
  const f = fake()
  const sent: string[] = []
  const t = new NoteTimer(15000, p => sent.push(p), f.timers)
  t.setReady(true)
  t.opened('a.md')
  t.asked('a.md')
  expect(f.calls).toEqual([])
  f.fire()
  expect(sent).toEqual([])
})

test('D5: delay 0 never fires', () => {
  const f = fake()
  const sent: string[] = []
  const t = new NoteTimer(0, p => sent.push(p), f.timers)
  t.setReady(true)
  t.opened('a.md')
  expect(f.calls).toEqual([])
  f.fire()
  expect(sent).toEqual([])
})

test('D5: setDelay while waiting cancels the old timer and uses the new delay', () => {
  const f = fake()
  const sent: string[] = []
  const t = new NoteTimer(15000, p => sent.push(p), f.timers)
  t.setReady(true)
  t.opened('a.md')
  expect(f.calls.map(c => c.ms)).toEqual([15000])
  t.setDelay(5000)
  expect(f.calls.map(c => c.ms)).toEqual([5000])
  f.fire()
  expect(sent).toEqual(['a.md'])
})

test('D5: an undefined path (no note) cancels the wait', () => {
  const f = fake()
  const sent: string[] = []
  const t = new NoteTimer(15000, p => sent.push(p), f.timers)
  t.setReady(true)
  t.opened('a.md')
  t.opened(undefined)
  expect(f.calls).toEqual([])
  f.fire()
  expect(sent).toEqual([])
})

test('D5: dispose() clears the timer and any deferred send', () => {
  const f = fake()
  const sent: string[] = []
  const t = new NoteTimer(15000, p => sent.push(p), f.timers)
  t.setReady(true)
  t.opened('a.md')
  t.setReady(false)
  f.fire()
  t.dispose()
  t.setReady(true)
  expect(sent).toEqual([])
})
