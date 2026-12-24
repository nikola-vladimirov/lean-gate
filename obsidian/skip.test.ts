/* eslint-disable security/detect-object-injection -- the keys are the made-up paths of the tree below */
import { expect, test } from 'claude-code/testing'

import { bootSkip, countLeftOut, folderNames, forgetLeftOut, hook, readSkip, skipSays, startSkip, syncConnected, unseen, type Insides, type Skip, type Sure } from './skip'

const TREE: Record<string, 'dir' | 'file'> = {
  'note.md': 'file',
  'Photo.PNG': 'file',
  'board.canvas': 'file',
  'code.php': 'file',
  LICENSE: 'file',
  'data.json': 'file',
  'my.plugin': 'dir',
  'my.plugin/readme.md': 'file',
  'my.plugin/index.ts': 'file',
  Node_Modules: 'dir',
  'Node_Modules/pkg.md': 'file',
  src: 'dir',
  'src/vendor': 'dir',
  'src/vendor/a.md': 'file',
  'src/b.md': 'file',
}

// Obsidian's adapter, as far as the listing goes: what it was told about is in `files`.
class Adapter {
  files: Record<string, unknown> = {}
  fsPromises = {
    stat: async (path: string): Promise<{ isDirectory(): boolean }> => {
      const kind = TREE[path]
      if (kind === undefined) throw new Error('ENOENT')
      return { isDirectory: () => kind === 'dir' }
    },
    readdir: async (path: string): Promise<{ name: string; isDirectory(): boolean }[]> => {
      if (path === 'locked') throw Object.assign(new Error('no'), { code: 'EPERM' })
      if (TREE[path] !== 'dir') throw Object.assign(new Error('no'), { code: TREE[path] === undefined ? 'ENOENT' : 'ENOTDIR' })
      const names = Object.keys(TREE).filter(p => p.startsWith(`${path}/`) && !p.slice(path.length + 1).includes('/'))
      return [...names, `${path}/.git`].map(p => ({ name: p.slice(path.length + 1), isDirectory: () => TREE[p] === 'dir' }))
    },
  }
  gone: string[] = []
  async trashSystem(path: string): Promise<boolean> {
    this.gone.push(`system ${path}`)
    return true
  }
  async trashLocal(path: string): Promise<void> {
    this.gone.push(`local ${path}`)
  }
  async rmdir(path: string, recursive: boolean): Promise<void> {
    this.gone.push(`rm ${path} ${recursive}`)
  }
  getFullPath(path: string): string {
    return path
  }
  getFullRealPath(path: string): string {
    return path
  }
  async reconcileFileInternal(_real: string, path: string): Promise<void> {
    this.files[path] = {}
  }
  // As Obsidian: a folder it does not know is taken up before what is in it.
  async reconcileInternalFile(path: string): Promise<void> {
    const parts = path.split('/')
    for (let i = 1; i <= parts.length; i++) {
      const at = parts.slice(0, i).join('/')
      if (!(at in this.files)) await this.reconcileFileInternal(at, at)
    }
  }
  // As Obsidian lists: a folder is entered only when it was taken.
  async list(): Promise<string[]> {
    for (const path of Object.keys(TREE)) {
      const parent = path.slice(0, path.lastIndexOf('/'))
      if (!path.includes('/') || parent in this.files) await this.reconcileFileInternal(path, path)
    }
    return Object.keys(this.files).sort()
  }
}

const ON = readSkip({ skipCode: true })
const insides = (adapter: unknown, sync: object = { setup: () => undefined }): Insides => ({ vault: { adapter }, workspace: { layoutReady: false }, internalPlugins: { getPluginById: () => ({ instance: sync }) } })
const no: Sure = async () => false
const boot = (adapter: unknown, used = ON, connected: () => Promise<boolean> = async () => false, sync?: object, said: string[] = [], sure = no): Skip =>
  startSkip(insides(adapter, sync), used, connected, text => said.push(text), sure, undefined, 50)
const ALL = Object.keys(TREE).sort()

test('E17: code files and the named folders are left out, whatever their case; a dotted folder is entered', async () => {
  const adapter = new Adapter()
  const skip = boot(adapter)
  expect(await adapter.list()).toEqual(['Photo.PNG', 'board.canvas', 'my.plugin', 'my.plugin/readme.md', 'note.md', 'src', 'src/b.md'])
  expect([skip.state, skip.left]).toEqual(['on', 6])
  // a change of a file left out already is no new one
  await adapter.reconcileFileInternal('code.php', 'code.php')
  expect(skip.left).toBe(6)
})

test('E17: a folder with files Obsidian does not show is deleted only after a yes that names them, by any way out', async () => {
  const adapter = new Adapter()
  const asked: Parameters<Sure>[0][] = []
  let yes = false
  const skip = boot(adapter, ON, undefined, undefined, [], async o => {
    asked.push(o)
    return yes
  })
  await adapter.list()
  for (const remove of [() => adapter.trashSystem('src'), () => adapter.trashLocal('src'), () => adapter.rmdir('src', true)]) await expect(remove()).rejects.toThrow('src was not deleted')
  expect(adapter.gone).toEqual([])
  expect(asked[0]).toEqual({ folder: 'src', files: ['src/vendor/a.md'], forGood: false })
  expect(asked[2]?.forGood).toBe(true)
  yes = true
  await adapter.trashLocal('src')
  expect(adapter.gone).toEqual(['local src'])
  // nothing hidden, a note, nothing there, or a folder that must be empty to go: Obsidian's own question is enough
  asked.length = 0
  adapter.files['src/vendor/a.md'] = {}
  for (const path of ['src', 'note.md', 'not-there']) await adapter.trashSystem(path)
  await adapter.rmdir('my.plugin', false)
  expect(asked).toEqual([])
  skip.stop()
  yes = false
  await adapter.rmdir('my.plugin', true)
  expect(adapter.gone.at(-1)).toBe('rm my.plugin true')
})

test('E17: a new file gets a name that is free on disk too, not only in Obsidian', () => {
  const adapter = Object.assign(new Adapter(), { fs: { existsSync: (path: string) => path === 'data 1.json' || path in TREE } })
  const app = insides(adapter)
  const vault = Object.assign(app.vault, { getAvailablePath: (name: string, extension?: string) => (extension === undefined ? name : `${name}.${extension}`) })
  const skip = startSkip(app, ON, async () => false, () => undefined, no, undefined, 50)
  expect([vault.getAvailablePath('data', 'json'), vault.getAvailablePath('new', 'json'), vault.getAvailablePath('src')]).toEqual(['data 2.json', 'new.json', 'src 1'])
  skip.stop()
  expect(vault.getAvailablePath('data', 'json')).toBe('data.json')
})

test('E17: what cannot be read counts as not shown, and the look stops at the most asked for', async () => {
  const adapter = new Adapter() as unknown as Parameters<typeof unseen>[0]
  expect(await unseen(adapter, 'locked', 10)).toEqual(['locked'])
  expect((await unseen(adapter, 'my.plugin', 10)).sort()).toEqual(['my.plugin/index.ts', 'my.plugin/readme.md'])
  expect((await unseen(adapter, 'my.plugin', 1)).length).toBe(1)
})

test('E17: what Obsidian writes itself is loaded, and what it knows already stays followed', async () => {
  const adapter = new Adapter()
  boot(adapter)
  await adapter.reconcileInternalFile('data.json')
  adapter.files['code.php'] = 'known'
  await adapter.reconcileFileInternal('code.php', 'code.php')
  expect(Object.keys(adapter.files).sort()).toEqual(['code.php', 'data.json'])
  expect(adapter.files['code.php']).toEqual({})
})

test('E17: what Obsidian writes into a named folder is loaded, with the folders on the way', async () => {
  const adapter = new Adapter()
  boot(adapter)
  await adapter.reconcileInternalFile('src/vendor/a.md')
  expect(Object.keys(adapter.files).sort()).toEqual(['src', 'src/vendor', 'src/vendor/a.md'])
  await adapter.reconcileFileInternal('Node_Modules/pkg.md', 'Node_Modules/pkg.md')
  expect(Object.keys(adapter.files)).not.toContain('Node_Modules/pkg.md')
})

test('E17: a step of ours that fails leaves the path to Obsidian', async () => {
  const adapter = new Adapter()
  boot(adapter)
  await adapter.reconcileFileInternal('gone.php', 'gone.php')
  expect(Object.keys(adapter.files)).toEqual(['gone.php'])
})

test('E17: stopping puts the functions back, and a second load does not wrap twice', async () => {
  const adapter = new Adapter()
  const first = boot(adapter)
  const wrapped = adapter.reconcileFileInternal
  const second = boot(adapter)
  expect(adapter.reconcileFileInternal).toBe(wrapped)
  first.stop()
  expect(Object.hasOwn(adapter, 'reconcileFileInternal')).toBe(true)
  second.stop()
  expect(Object.hasOwn(adapter, 'reconcileFileInternal')).toBe(false)
  expect(Object.hasOwn(adapter, 'reconcileInternalFile')).toBe(false)
  expect(await adapter.list()).toEqual(ALL)
})

test('E17: a wrap another plugin put on top is left alone', async () => {
  const adapter = new Adapter()
  const skip = boot(adapter)
  const ours = adapter.reconcileFileInternal
  let seen = 0
  const theirs = async function (this: Adapter, real: string, path: string): Promise<void> {
    seen++
    await ours.call(this, real, path)
  }
  adapter.reconcileFileInternal = theirs
  skip.stop()
  expect(adapter.reconcileFileInternal).toBe(theirs)
  expect(await adapter.list()).toEqual(ALL)
  expect(seen).toBe(ALL.length)
})

test('E17: with a remote vault connected, or Sync not answering, everything is loaded', async () => {
  for (const [connected, state] of [
    [async (): Promise<boolean> => true, 'sync'],
    [async (): Promise<boolean> => Promise.reject(new Error('no')), 'unknown'],
    [(): Promise<boolean> => new Promise(() => undefined), 'unknown'],
  ] as const) {
    const adapter = new Adapter()
    const skip = boot(adapter, ON, connected)
    expect(await adapter.list()).toEqual(ALL)
    expect(skip.state).toBe(state)
  }
})

test('E17: connecting Sync waits while files are left out', async () => {
  const calls: string[] = []
  const said: string[] = []
  const sync = { setup: async (id: string): Promise<void> => void calls.push(id) }
  const skip = boot(new Adapter(), ON, async () => false, sync, said)
  await expect(sync.setup('a')).rejects.toThrow('Load notes only')
  expect([calls.length, said.length]).toEqual([0, 1])
  skip.stop()
  await sync.setup('b')
  expect(calls).toEqual(['b'])
})

test('E17: off wraps nothing, and an Obsidian built another way is left as it is', () => {
  const adapter = new Adapter()
  expect(boot(adapter, readSkip({})).state).toBe('off')
  expect(Object.hasOwn(adapter, 'reconcileFileInternal')).toBe(false)
  expect(boot({ files: {} }).state).toBe('unsupported')
  // without a way to hold Sync back, nothing is left out
  expect(boot(adapter, ON, undefined, {}).state).toBe('unsupported')
  expect(Object.hasOwn(adapter, 'reconcileFileInternal')).toBe(false)
})

test('E17: the settings take only folder names, and default to off', () => {
  expect(readSkip(undefined)).toEqual({ skipCode: false, skipFolders: ['node_modules', 'vendor'] })
  expect(readSkip({ skipCode: 'yes', skipFolders: [' dist ', 'a/b', '', 4, 'dist'] })).toEqual({ skipCode: false, skipFolders: ['dist'] })
  expect(folderNames('node_modules, vendor,'.split(','))).toEqual(['node_modules', 'vendor'])
})

test('E17: a wrap on a method of the object itself is put back as it was', () => {
  const own = (): string => 'own'
  const target = { say: own }
  const stop = hook(target, 'say', next => `around ${String(next())}`)
  expect(target.say()).toBe('around own')
  stop()
  expect(target.say).toBe(own)
})

test('E17: Settings says when it counts and why nothing is left out', () => {
  const skip = { state: 'on' as const, used: ON, late: false, left: 7 }
  expect(skipSays(skip, ON)).toEqual({ text: '7 files and folders have been left out since this start.', reload: false })
  expect(skipSays(skip, readSkip({ skipCode: false }))).toEqual({ text: 'Takes effect at the next start.', reload: true })
  expect(skipSays(skip, { skipCode: true, skipFolders: ['dist'] }).reload).toBe(true)
  expect(skipSays({ ...skip, late: true }, ON).reload).toBe(true)
  expect(skipSays({ ...skip, state: 'sync' }, ON).text).toContain('Obsidian Sync')
  expect(skipSays({ state: 'off', used: readSkip({}), late: true, left: 0 }, readSkip({})).text).toBe('')
})

const request = <T,>(result: T): IDBRequest<T> => {
  const r = { result } as unknown as IDBRequest<T> & { onsuccess?: () => void }
  void Promise.resolve().then(() => r.onsuccess?.())
  return r
}

test('E17: the cache of Obsidian forgets what will be left out before it is read, not when Sync is connected or all is listed', async () => {
  const asked: string[] = []
  const paths = ['a.md', 'b.ts', 'x/node_modules/r.md', 'docs/LICENSE', 'p.PDF']
  const forget = async (leftOutFile: (path: string) => boolean): Promise<void> => void asked.push(paths.filter(leftOutFile).join(' '))
  await startSkip(insides(new Adapter()), ON, async () => false, () => undefined, no, forget, 50).ready
  expect(asked).toEqual(['b.ts x/node_modules/r.md docs/LICENSE'])
  await startSkip(insides(new Adapter()), ON, async () => true, () => undefined, no, forget, 50).ready
  await startSkip(insides(new Adapter()), readSkip({}), async () => false, () => undefined, no, forget, 50).ready
  await startSkip({ ...insides(new Adapter()), workspace: { layoutReady: true } }, ON, async () => false, () => undefined, no, forget, 50).ready
  expect(asked.length).toBe(1)
})

test('E17: a few cache entries go one by one, many take the whole cache with them, and a cache that is not there is not made', async () => {
  const gone: unknown[] = []
  const dropped: string[] = []
  let opened = 0
  let closed = 0
  const store = { getAllKeys: () => request(['a.md', 'b.ts', 'c/d.js', 'f.md']), delete: (key: unknown) => void gone.push(key) }
  const idb = (name: string): IDBFactory =>
    ({
      databases: async () => [{ name }],
      open: () => {
        opened++
        return request({ objectStoreNames: { contains: () => true }, transaction: () => ({ objectStore: () => store }), close: () => void closed++ })
      },
      deleteDatabase: (db: string) => {
        dropped.push(db)
        return request(undefined)
      },
    }) as unknown as IDBFactory
  const code = (path: string): boolean => !path.endsWith('.md')
  await forgetLeftOut('x', idb('y-cache'), code)
  expect(opened).toBe(0)
  await forgetLeftOut('x', idb('x-cache'), code)
  expect([gone, dropped]).toEqual([['b.ts', 'c/d.js'], []])
  await forgetLeftOut('x', idb('x-cache'), code, 1)
  expect([gone.length, dropped, closed]).toEqual([2, ['x-cache'], 2])
})

test('E17: a remote vault is read from the own database of Sync, which is not made when missing', async () => {
  let opened = 0
  const idb = (names: string[], data: unknown): IDBFactory =>
    ({
      databases: async () => names.map(name => ({ name })),
      open: () => {
        opened++
        return request({ objectStoreNames: { contains: () => true }, transaction: () => ({ objectStore: () => ({ get: () => request(data) }) }), close: () => undefined })
      },
    }) as unknown as IDBFactory
  expect(await syncConnected('x', idb(['y-sync'], { vaultId: 'v' }))).toBe(false)
  expect(opened).toBe(0)
  expect(await syncConnected('x', idb(['x-sync'], { vaultId: 'v' }))).toBe(true)
  expect(await syncConnected('x', idb(['x-sync'], { vaultId: null }))).toBe(false)
  expect(await syncConnected('x', idb(['x-sync'], undefined))).toBe(false)
})

test('E17: a change inside a named folder does not take the queue; what is known, written by Obsidian, hidden or not left out does', async () => {
  const looked: string[] = []
  const made = (): Adapter =>
    Object.assign(new Adapter(), {
      async reconcileFile(_real: string, path: string): Promise<void> {
        looked.push(path)
      },
      async reconcileInternalFile(this: { reconcileFile(real: string, path: string): Promise<void> }, path: string): Promise<void> {
        await this.reconcileFile(path, path)
      },
    })
  const change = (a: Adapter, path: string): Promise<void> => (a as unknown as { reconcileFile(real: string, path: string, now: boolean): Promise<void> }).reconcileFile(path, path, false)
  const adapter = made()
  const skip = boot(adapter)
  adapter.files['src/vendor/known.md'] = {}
  const paths = ['src/vendor/a.md', 'Node_Modules/x/y.js', 'src/vendor/known.md', '.obsidian/plugins/x/node_modules/y.js', 'Node_Modules', 'src/b.md', 'code.php']
  for (const path of paths) await change(adapter, path)
  expect(looked).toEqual(paths.slice(2))
  looked.length = 0
  await adapter.reconcileInternalFile('src/vendor/a.md')
  expect(looked).toEqual(['src/vendor/a.md'])
  skip.stop()
  await change(adapter, 'Node_Modules/x/y.js')
  expect(looked.length).toBe(2)
  // With Sync connected nothing is left out.
  const synced = made()
  boot(synced, ON, async () => true)
  await change(synced, 'Node_Modules/x/y.js')
  expect(looked.length).toBe(3)
})

test('G1: the first look of a start goes by the good copy when data.json is empty, half written or gone', () => {
  const on = '{"skipCode":true}'
  const off = '{"skipCode":false}'
  const used = (data: string | undefined, copy: string | undefined): boolean => {
    const files = new Map([['V/p/data.json', data], ['V/p/data.good.json', copy]])
    const read = (path: string): string => {
      const text = files.get(path)
      if (text === undefined) throw Object.assign(new Error('gone'), { code: 'ENOENT' })
      return text
    }
    const skip = bootSkip(insides(Object.assign(new Adapter(), { getBasePath: () => 'V' })), 'p', read, () => undefined, no)
    skip.stop()
    return skip.used.skipCode
  }
  expect([used(on, undefined), used(on, off), used(off, on)]).toEqual([true, true, false])
  for (const bad of ['', '{"skipCode":tr', '[]', undefined]) expect([used(bad, on), used(bad, off), used(bad, undefined), used(bad, '')]).toEqual([true, false, false, false])
})

test('G1: the files "Load notes only" would leave out are counted by name', () => {
  const paths = ['a.md', 'b/c.PNG', 'x.php', 'LICENSE', 'node_modules/p/readme.md', 'Vendor/x.pdf', 'src/vendor.md']
  expect(countLeftOut(paths, ['node_modules', 'vendor'])).toBe(4)
  expect(countLeftOut(paths, [])).toBe(2)
  expect(countLeftOut([], ['vendor'])).toBe(0)
})
