import { expect, test } from 'claude-code/testing'

import { MAX_QUEUED, MAX_QUEUE_TEXT, MAX_SAVED_QUEUES, Queue, SAVED_PICTURE_CHARS, keeping, queueLosses, readQueues, toSaved, withQueue, type NewQueued, type SavedQueues } from './queue'

const msg = (text: string, extra: Partial<NewQueued> = {}): NewQueued => ({ text, images: [], ...extra })
const picture = (size = 8) => ({ mediaType: 'image/png', base64: 'A'.repeat(size) })
// Made at run time, so no key-shaped string stands in the file.
const SECRET = `AKIA${'Q'.repeat(16)}`
const texts = (q: Queue): string[] => q.items.map(i => i.text)
const filled = (...words: string[]): Queue => {
  const q = new Queue()
  for (const w of words) q.add(msg(w))
  return q
}

test('queue: messages keep their order and are sent one at a time', () => {
  const q = filled('one', 'two')
  const first = q.next()
  expect(first?.text).toBe('one')
  expect(q.take(first?.id ?? '')?.text).toBe('one')
  // While one is on its way, nothing else goes, not even another asked for by hand.
  expect(q.next()).toBeUndefined()
  expect(q.take(q.items[1]?.id ?? '')).toBeUndefined()
  q.remove(first?.id ?? '')
  expect(q.next()?.text).toBe('two')
  expect(q.take('gone')).toBeUndefined()
})

test('queue: the queue takes only so many of the owner messages, and none that is too long', () => {
  const q = new Queue()
  for (let i = 0; i < MAX_QUEUED; i++) expect(q.add(msg(`m${i}`))).toBeUndefined()
  expect(q.add(msg('one more'))).toContain('full')
  expect(q.items.length).toBe(MAX_QUEUED)
  // What lean-gate tells is not the owner's and does not count.
  q.tell('told')
  expect(q.items.length).toBe(MAX_QUEUED + 1)
  expect(new Queue().add(msg('x'.repeat(MAX_QUEUE_TEXT + 1)))).toContain('too long')
  expect(new Queue().add(msg('x', { context: 'y'.repeat(MAX_QUEUE_TEXT) }))).toContain('too long')
})

test('queue: a message edited in place keeps its place and does not go meanwhile', () => {
  const q = filled('one', 'two')
  const [a, b] = q.items
  expect(q.startEdit(a?.id ?? '')).toBe(true)
  expect(q.next()).toBeUndefined()
  expect(q.take(a?.id ?? '')).toBeUndefined()
  expect(q.saveEdit('  one again  ')).toBeUndefined()
  expect(texts(q)).toEqual(['one again', 'two'])
  // Editing a later one leaves the first free to go.
  q.startEdit(b?.id ?? '')
  expect(q.next()?.text).toBe('one again')
  expect(q.saveEdit('')).toContain('empty')
  expect(q.editing).toBe(b?.id)
  q.endEdit()
  expect(texts(q)).toEqual(['one again', 'two'])
  // With pictures, no words are the picture question.
  const p = new Queue()
  p.add(msg('look', { images: [picture()] }))
  p.startEdit(p.items[0]?.id ?? '')
  expect(p.saveEdit(' ')).toBeUndefined()
  expect(p.items[0]?.text).toBe('See the attached image.')
  expect(q.startEdit('gone')).toBe(false)
})

test('queue: a message put into a running turn cannot be edited, one on its way can be', () => {
  const q = filled('one')
  const id = q.items[0]?.id ?? ''
  q.take(id, true)
  expect(q.startEdit(id)).toBe(false)
  q.back(id)
  q.take(id)
  expect(q.startEdit(id)).toBe(true)
})

test('queue: hold keeps the first reason and lets nothing go until it is released', () => {
  const q = new Queue()
  q.hold('nothing to hold')
  expect(q.held).toBeUndefined()
  q.add(msg('one'))
  q.hold('first')
  q.hold('second')
  expect(q.held).toBe('first')
  expect(q.next()).toBeUndefined()
  q.release()
  expect(q.next()?.text).toBe('one')
  q.hold('again')
  q.remove(q.items[0]?.id ?? '')
  expect(q.held).toBeUndefined()
})

test('queue: what was not sent goes back where it was, or to the front', () => {
  const q = filled('one', 'two', 'three')
  const third = q.items[2]?.id ?? ''
  q.take(third)
  q.back(third)
  expect(texts(q)).toEqual(['one', 'two', 'three'])
  q.take(third)
  q.back(third, true)
  expect(texts(q)).toEqual(['three', 'one', 'two'])
  // It did not go: it stays and the queue is held with the reason.
  q.take(third)
  q.failed(third, 'The cap is reached.')
  expect([q.out, q.held, q.next()]).toEqual([undefined, 'The cap is reached.', undefined])
})

test('queue: what lean-gate tells goes ahead of the owner, also past a hold, once', () => {
  const q = filled('mine', 'more')
  q.take(q.items[0]?.id ?? '')
  q.tell('first told')
  q.tell('second told')
  // Behind the one on its way, ahead of the rest.
  expect(texts(q)).toEqual(['mine', 'first told', 'second told', 'more'])
  q.remove(q.items[0]?.id ?? '')
  q.hold('You pressed Stop.')
  const told = q.next()
  expect(told?.text).toBe('first told')
  q.take(told?.id ?? '')
  q.failed(told?.id ?? '', 'refused')
  expect(q.next()?.text).toBe('second told')
  q.remove(q.next()?.id ?? '')
  // The one that did not go waits with the rest.
  expect(q.next()).toBeUndefined()
  q.release()
  expect(q.next()?.text).toBe('first told')
})

test('queue: a message refused after all goes back to the front, once', () => {
  const q = filled('one', 'two')
  const one = q.items[0]
  if (one === undefined) throw new Error('no item')
  q.remove(one.id)
  q.putBack(one)
  q.putBack(one)
  expect(texts(q)).toEqual(['one', 'two'])
})

test('queue: nothing that looks like a secret or comes from lean-gate is written, and pictures only up to a size', () => {
  const q = new Queue()
  q.add(msg('plain', { note: 'a.md', context: 'Open note: a.md', images: [picture(100)] }))
  q.add(msg(`the key is ${SECRET}`))
  q.add(msg('selected', { context: SECRET }))
  q.add(msg('big', { images: [picture(SAVED_PICTURE_CHARS - 50), picture(10)] }))
  q.tell('from lean-gate')
  const saved = toSaved(q.items, 7)
  expect(saved?.at).toBe(7)
  expect(saved?.items.map(i => i.text)).toEqual(['plain', 'big'])
  expect(saved?.items[0]).toEqual({ text: 'plain', note: 'a.md', context: 'Open note: a.md', images: [picture(100)] })
  expect(saved?.items[1]?.images).toEqual([picture(10)])
  expect(saved?.items[1]?.lost).toBe(1)
  expect(JSON.stringify(saved)).not.toContain(SECRET)
  expect(keeping(q.items).map(k => k.secret)).toEqual([false, false, true, true, false])
  expect(toSaved([], 1)).toBeUndefined()
})

test('queue: saved data is read as if anyone had written it', () => {
  const many = Array.from({ length: MAX_QUEUED + 5 }, (_, i) => ({ text: `m${i}` }))
  const raw = JSON.parse(`{"__proto__": {"at": 1, "items": [{"text": "p"}]}, "s1": {"at": 2, "items": ${JSON.stringify(many)}}}`) as unknown
  const read = readQueues(raw)
  expect(Object.keys(read).sort()).toEqual(['__proto__', 's1'])
  expect(read.s1?.items.length).toBe(MAX_QUEUED)
  expect(Object.getPrototypeOf(read)).toBe(Object.prototype)
  const junk = readQueues({
    '': { at: 1, items: [{ text: 'x' }] },
    a: 'x',
    b: { at: 1, items: [{ text: '' }, { text: 5 }, { text: 'ok', context: 5 }, null] },
    c: { at: 'soon', items: [{ text: 'kept', note: 7, images: [picture(), { mediaType: 'text/html', base64: 'AAAA' }, { mediaType: 'image/png', base64: '<svg>' }], lost: -3 }] },
  })
  expect(junk).toEqual({ c: { at: 0, items: [{ text: 'kept', images: [picture()], lost: 2 }] } })
  expect(readQueues(null)).toEqual({})
  expect(readQueues([1])).toEqual({})
  const old: SavedQueues = Object.fromEntries(Array.from({ length: MAX_SAVED_QUEUES + 3 }, (_, i) => [`s${i}`, { at: i, items: [{ text: 't' }] }]))
  expect(Object.keys(readQueues(old)).length).toBe(MAX_SAVED_QUEUES)
  expect(readQueues(old).s0).toBeUndefined()
})

test('queue: the saved queues change only when one does, and the newest are kept', () => {
  const all: SavedQueues = { s1: { at: 1, items: [{ text: 'a' }] } }
  expect(withQueue(all, 'other', undefined)).toBe(all)
  expect(withQueue(all, 's1', undefined)).toEqual({})
  expect(withQueue(all, 's2', { at: 2, items: [{ text: 'b' }] })).toEqual({ ...all, s2: { at: 2, items: [{ text: 'b' }] } })
})

test('queue: a saved queue comes back held, in front of what was typed meanwhile', () => {
  const q = filled('typed now')
  q.restore({ at: 1, items: [{ text: 'saved', lost: 1 }] }, 'These waited.')
  expect(texts(q)).toEqual(['saved', 'typed now'])
  expect(q.held).toBe('These waited.')
  expect(new Set(q.items.map(i => i.id)).size).toBe(2)
  expect(q.items[0]?.images).toEqual([])
})

test('queue: a message on its way is written as such, read back unsure, and never goes by itself again', () => {
  const q = filled('one', 'two')
  const first = q.items[0]?.id ?? ''
  q.take(first)
  const saved = toSaved(q.items, 1, q.out?.id)
  expect(saved?.items).toEqual([{ text: 'one', going: true }, { text: 'two' }])
  // Anything that stands there counts as on its way.
  expect(readQueues({ s: { at: 1, items: [{ text: 'x', going: 'yes' }, { text: 'y', going: false }] } }).s?.items).toEqual([{ text: 'x', going: true }, { text: 'y' }])
  const again = new Queue()
  again.restore(readQueues({ s: saved }).s ?? { at: 0, items: [] }, 'These waited.')
  expect(again.items.map(i => i.unsure ?? false)).toEqual([true, false])
  again.release()
  expect(again.next()).toBeUndefined()
  // Written once more it is still marked; Send now may take it, and once it is gone the next one goes.
  expect(toSaved(again.items, 2)?.items[0]).toEqual({ text: 'one', going: true })
  expect(again.take(again.items[0]?.id ?? '')?.text).toBe('one')
  again.remove(again.items[0]?.id ?? '')
  expect(again.next()?.text).toBe('two')
})

test('queue: after calm the words of lean-gate wait for the owner like the rest', () => {
  const q = filled('mine')
  q.tell('told')
  q.calm()
  q.hold('The chat agent stopped.')
  expect(q.next()).toBeUndefined()
  q.release()
  expect(q.next()?.text).toBe('told')
})

test('queue: closing says what would be lost and never the words', () => {
  expect(queueLosses([], false)).toEqual([])
  const q = filled('one', `key ${SECRET}`)
  expect(queueLosses(q.items, false)).toEqual(['2 queued messages would be lost: this chat has no saved session yet.'])
  q.tell('approved')
  q.add(msg('big', { images: [picture(SAVED_PICTURE_CHARS + 4)] }))
  const lines = queueLosses(q.items, true)
  expect(lines.length).toBe(3)
  expect(lines.join(' ')).not.toContain(SECRET)
  expect(lines.join(' ')).not.toContain('approved')
  expect(queueLosses(filled('one').items, true)).toEqual([])
})
