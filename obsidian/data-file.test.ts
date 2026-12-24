import { expect, test } from 'claude-code/testing'

import { found, foundBy, notRead, startFrom, startSays, type Found } from './data-file'

const refused = (code: string): Error => Object.assign(new Error(code), { code })
const good = found('{"skipCode":true}')

test('G1: a read is good only when it is a JSON object', () => {
  expect(good).toEqual({ state: 'good', data: { skipCode: true }, text: '{"skipCode":true}' })
  expect(found('\uFEFF{"a":1}').state).toBe('good')
  expect(found('{}').state).toBe('good')
  // nothing at all, also as a crash leaves it: the right length, all zeros
  for (const text of ['', '  \r\n ', '\0\0\0\0', '\uFEFF']) expect(found(text)).toEqual({ state: 'empty' })
  // half written, or not an object
  for (const text of ['{"skipCode":true,"ledger":{', 'not json', '[]', '[{"skipCode":true}]', '7', '"x"', 'null', 'true']) expect(found(text)).toEqual({ state: 'broken' })
})

test('G1: a file that is not there is missing, one that cannot be opened is not', () => {
  expect(notRead(refused('ENOENT'))).toEqual({ state: 'missing' })
  for (const error of [refused('EPERM'), refused('EBUSY'), new Error('no'), undefined]) expect(notRead(error)).toEqual({ state: 'unreadable' })
  expect(foundBy(() => '{"a":1}').state).toBe('good')
  expect(foundBy(() => { throw refused('ENOENT') })).toEqual({ state: 'missing' })
})

test('G1: data.json when it is good, else the good copy, else the usual settings', () => {
  const copy = found('{"skipCode":false,"from":"copy"}')
  expect(startFrom(good, copy)).toEqual({ data: { skipCode: true }, from: 'file' })
  expect(startFrom(good, undefined)).toEqual({ data: { skipCode: true }, from: 'file' })
  const bad: Found[] = [{ state: 'missing' }, { state: 'empty' }, { state: 'broken' }, { state: 'unreadable' }]
  for (const file of bad) {
    expect(startFrom(file, copy)).toEqual({ data: { skipCode: false, from: 'copy' }, from: 'copy' })
    // no copy, or a copy no better than the file
    for (const other of [undefined, ...bad]) expect(startFrom(file, other)).toEqual({ from: 'none' })
  }
})

test('G1: a good data.json and a first start say nothing', () => {
  expect(startSays('good', 'file')).toBeUndefined()
  expect(startSays('missing', 'none')).toBeUndefined()
})

test('G1: every other start says what it went by, when the copy is from, and where the old file is', () => {
  const copied = startSays('empty', 'copy', { saved: '14:10' }) ?? ''
  expect(copied).toBe("lean-gate could not read its settings file (data.json): it is empty. It started from the last good copy, saved 14:10. Anything changed after that, such as what the chats spent today, may be missing.")
  expect(startSays('broken', 'copy', { kept: 'p/data.unread-ab.json' })).toContain('it is damaged. It started from the last good copy.')
  expect(startSays('broken', 'copy', { kept: 'p/data.unread-ab.json' })).toContain('The old file is kept as p/data.unread-ab.json.')
  expect(startSays('broken', 'none', { kept: 'p/x.json' })).toBe('lean-gate could not read its settings file (data.json): it is damaged. There is no good copy, so it started with the usual settings. The old file is kept as p/x.json.')
  // a file that could not be kept aside yet, or opened, is left alone until it can
  for (const state of ['broken', 'unreadable'] as const) expect(startSays(state, 'none')).toContain('not written over until a copy of it is kept')
  // an empty file holds nothing to keep
  expect(startSays('empty', 'none')).toBe('lean-gate could not read its settings file (data.json): it is empty. There is no good copy, so it started with the usual settings.')
  // deleted on purpose: what to delete as well is said
  expect(startSays('missing', 'copy', { saved: 'x' })).toContain('delete data.json and data.good.json')
})
