// Tests of the plugin's own file writes (data-disk.ts) on a real disk, with a disk that refuses where Windows would. Runs under plain
// node (`npm test` in obsidian/, through io-check.mjs). Not a *.test.ts.
/* eslint-disable security/detect-non-literal-fs-filename -- the tests write and read only inside the scratch folders they make */
import assert from 'node:assert/strict'
import { chmodSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import * as fs from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'

import { WAITS, inTurn, keepAside, replaceFile, settled, type Disk } from './data-disk'

const refused = (code: string): Error => Object.assign(new Error(code), { code })
const disk = (over: Partial<Disk> = {}): Disk => ({ open: fs.open, readFile: fs.readFile, rename: fs.rename, unlink: fs.unlink, ...over })

// A folder with a data.json in it, gone after the test.
function folder(text = 'old'): { dir: string; data: string; read: (name?: string) => string; names: () => string[] } {
  const dir = mkdtempSync(join(tmpdir(), 'lean-gate-data-'))
  const data = join(dir, 'data.json')
  writeFileSync(data, text)
  test.after(() => rmSync(dir, { recursive: true, force: true }))
  return { dir, data, read: (name = 'data.json') => readFileSync(join(dir, name), 'utf8'), names: () => readdirSync(dir).sort() }
}

test('a save replaces the file whole and leaves nothing beside it', async () => {
  const f = folder()
  await replaceFile(f.data, 'new {"a":"ä"}')
  assert.equal(f.read(), 'new {"a":"ä"}')
  assert.deepEqual(f.names(), ['data.json'])
  // also when there was no file, and over what a killed Obsidian left
  writeFileSync(join(f.dir, 'data.good.json.tmp'), 'left over')
  await replaceFile(join(f.dir, 'data.good.json'), 'copy')
  assert.equal(f.read('data.good.json'), 'copy')
  assert.deepEqual(f.names(), ['data.good.json', 'data.json'])
})

test('a rename refused because the file is held is tried again, then works', async () => {
  const f = folder()
  let tries = 0
  await replaceFile(f.data, 'new', { disk: disk({ rename: async (from, to) => { if (++tries < 3) throw refused('EPERM'); await fs.rename(from, to) } }) })
  assert.equal(tries, 3)
  assert.equal(f.read(), 'new')
  assert.deepEqual(f.names(), ['data.json'])
})

test('a file held for good: the old one stays whole, nothing is left, and the save fails', async () => {
  for (const code of ['EPERM', 'EACCES', 'EBUSY']) {
    const f = folder()
    let tries = 0
    await assert.rejects(replaceFile(f.data, 'new', { disk: disk({ rename: async () => { tries++; throw refused(code) } }) }), { code })
    assert.equal(tries, WAITS.length + 1)
    assert.equal(f.read(), 'old')
    assert.deepEqual(f.names(), ['data.json'])
  }
})

test('a write that fails half way (a full disk) leaves the old file and nothing else', async () => {
  const f = folder()
  const open = (async (path: string, flags: string) => {
    const file = await fs.open(path, flags)
    file.writeFile = async () => {
      await file.write('ha')
      throw refused('ENOSPC')
    }
    return file
  }) as Disk['open']
  await assert.rejects(replaceFile(f.data, 'new', { disk: disk({ open }) }), /ENOSPC/)
  assert.equal(f.read(), 'old')
  assert.deepEqual(f.names(), ['data.json'])
})

test('the second copy is written without waiting for the disk, the file itself is not', async () => {
  const f = folder()
  let flushed = 0
  const open = (async (path: string, flags: string) => {
    const file = await fs.open(path, flags)
    const sync = file.sync.bind(file)
    file.sync = async () => {
      flushed++
      await sync()
    }
    return file
  }) as Disk['open']
  await replaceFile(f.data, 'copy', { flush: false, disk: disk({ open }) })
  assert.equal(flushed, 0)
  await replaceFile(f.data, 'new', { disk: disk({ open }) })
  assert.equal(flushed, 1)
  assert.equal(f.read(), 'new')
})

test('another refusal of the rename is not waited for', async () => {
  const f = folder()
  let tries = 0
  await assert.rejects(replaceFile(f.data, 'new', { disk: disk({ rename: async () => { tries++; throw refused('EXDEV') } }) }), /EXDEV/)
  assert.equal(tries, 1)
  assert.deepEqual(f.names(), ['data.json'])
})

test('a data.json Windows marks read-only refuses the rename for real', { skip: process.platform !== 'win32' }, async () => {
  const f = folder()
  chmodSync(f.data, 0o444)
  try {
    await assert.rejects(replaceFile(f.data, 'new'), /EPERM|EACCES/)
    assert.equal(f.read(), 'old')
    assert.deepEqual(f.names(), ['data.json'])
  } finally {
    chmodSync(f.data, 0o666)
  }
})

test('a file that was not read is kept aside once for the same content, an empty one never', async () => {
  const f = folder('{"half":')
  const kept = (await keepAside(f.data)) ?? ''
  assert.match(kept, /data\.unread-[0-9a-f]{12}\.json$/)
  assert.equal(await keepAside(f.data), kept)
  assert.equal(f.names().length, 2)
  assert.equal(readFileSync(kept, 'utf8'), '{"half":')
  // the bytes as they are, not as text reads them
  writeFileSync(f.data, Buffer.from([0x7b, 0xff, 0xfe]))
  const bytes = (await keepAside(f.data)) ?? ''
  assert.notEqual(bytes, kept)
  assert.deepEqual([...readFileSync(bytes)], [0x7b, 0xff, 0xfe])
  for (const empty of ['', '\0\0\0']) {
    writeFileSync(f.data, empty)
    assert.equal(await keepAside(f.data), undefined)
  }
  assert.equal(f.names().length, 3)
  assert.equal(await keepAside(join(f.dir, 'not-there.json')), undefined)
  // what cannot be read, or kept, is said: nothing may write over it then
  await assert.rejects(keepAside(f.data, disk({ readFile: (async () => { throw refused('EPERM') }) as Disk['readFile'] })), /EPERM/)
  writeFileSync(f.data, 'broken')
  await assert.rejects(keepAside(f.data, disk({ rename: async () => { throw refused('EACCES') } })), /EACCES/)
  assert.equal(f.names().length, 3)
})

test('saves go one at a time in the order asked, and one that fails does not stop the next', async () => {
  const order: string[] = []
  const slow = inTurn(async () => {
    await new Promise(done => setTimeout(done, 30))
    order.push('first')
  })
  const failing = inTurn(async () => {
    order.push('second')
    throw refused('ENOSPC')
  })
  const last = inTurn(async () => {
    order.push('third')
  })
  await assert.rejects(failing, /ENOSPC/)
  await settled()
  await Promise.all([slow, last])
  assert.deepEqual(order, ['first', 'second', 'third'])
})
