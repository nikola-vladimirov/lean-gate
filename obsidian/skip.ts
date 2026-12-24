// Obsidian loads notes only (E17): while it lists the vault, code and program files and some folders are left out, so it starts
// fast. Nothing on disk is touched and agents still see every file. The functions wrapped here are internal to Obsidian: when
// they are not there, or a step of ours fails, Obsidian does as it always does.
/* eslint-disable security/detect-object-injection -- security-ok: the keys are the fixed method names wrapped here */
import { DATA_NAME, GOOD_NAME, foundBy, startFrom, type Found } from './data-file'

export const SKIP_FOLDERS = ['node_modules', 'vendor']
// What Obsidian shows itself: notes, canvases, bases, pictures, PDF, sound and video. Every other file counts as code.
const KEPT = /\.(md|canvas|base|pdf|png|jpe?g|gif|bmp|svg|webp|avif|mp3|wav|m4a|ogg|flac|3gp|webm|mp4|mkv|mov|ogv)$/i
// Sync is asked once at each start; a vault whose Sync has not answered by then is loaded whole.
const SYNC_WAIT_MS = 5000
// Obsidian is never held up longer than this for its cache.
const FORGET_WAIT_MS = 10_000
// Up to this many left-out files are taken out of the cache one by one.
const FEW = 1000
const SYNC_FIRST = 'lean-gate leaves code files out of Obsidian, and Sync would take them as deleted. Turn "Load notes only" off in lean-gate, reload Obsidian, then connect Sync.'

export interface SkipSettings {
  skipCode: boolean
  skipFolders: string[]
}

// Folder names, not paths.
export const folderNames = (list: readonly unknown[]): string[] =>
  [...new Set(list.flatMap(n => (typeof n === 'string' ? [n.trim()] : [])).filter(n => n !== '' && n.length <= 100 && !/[\\/]/.test(n)))].slice(0, 50)

export function readSkip(data: unknown): SkipSettings {
  const o = typeof data === 'object' && data !== null ? (data as Record<string, unknown>) : {}
  return { skipCode: o.skipCode === true, skipFolders: folderNames(Array.isArray(o.skipFolders) ? o.skipFolders : SKIP_FOLDERS) }
}

// on: code is left out. sync: a remote vault is connected. unknown: Sync could not be asked. unsupported: this Obsidian is built another way.
export type SkipState = 'off' | 'on' | 'sync' | 'unknown' | 'unsupported'

export interface Skip {
  state: SkipState
  // The settings this start was made with: a change after it counts from the next one.
  used: SkipSettings
  // Set after Obsidian had listed the vault (the plugin was switched on while it ran).
  late: boolean
  // The files and folders left out since the wrap was set.
  left: number
  // Ends once Obsidian's cache has been told to forget what is left out: onload waits for it.
  ready: Promise<void>
  stop(): void
}

export const NO_SKIP: Skip = { state: 'off', used: readSkip(undefined), late: false, left: 0, ready: Promise.resolve(), stop: () => undefined }

// The parts of Obsidian used here.
export interface Insides {
  vault: { adapter: unknown }
  workspace: { layoutReady: boolean }
  appId?: unknown
  internalPlugins?: { getPluginById?(id: string): { instance?: object | null } | null | undefined }
}

interface Listing {
  files: Record<string, unknown>
  fs?: { existsSync(path: string): boolean }
  fsPromises: {
    stat(path: string): Promise<{ isDirectory(): boolean }>
    readdir(path: string, o: { withFileTypes: true }): Promise<{ name: string; isDirectory(): boolean }[]>
  }
  getFullPath(path: string): string
  getFullRealPath(path: string): string
  reconcileFileInternal(realPath: string, path: string): Promise<unknown>
  reconcileInternalFile(path: string): Promise<unknown>
}

// The ways Obsidian takes a folder away, and whether it can be got back.
const REMOVALS = ['trashSystem', 'trashLocal', 'rmdir']

// Everything used below is there: without the removals or `setup` of Sync, what is left out could not be looked after.
const canList = (a: Partial<Listing>): a is Listing =>
  [...REMOVALS, 'reconcileFileInternal', 'reconcileInternalFile', 'getFullPath', 'getFullRealPath'].every(name => typeof (a as Record<string, unknown>)[name] === 'function') &&
  typeof a.fsPromises?.stat === 'function' &&
  typeof a.fsPromises.readdir === 'function' &&
  typeof a.files === 'object'

type Method = (...args: unknown[]) => unknown
type Around = (next: Method, args: unknown[], self: unknown) => unknown
interface Slot {
  ours: Method
  original: Method
  own: boolean
  around?: Around | undefined
}

// Puts ours around a method, once, however often the plugin loads. Stopping takes it off only while nobody has wrapped it
// again; otherwise it stays in the chain and passes everything on.
export function hook(target: object, name: string, around: Around): () => void {
  const o = target as Record<string | symbol, unknown>
  const key = Symbol.for(`lean-gate.hook.${name}`)
  let slot = o[key] as Slot | undefined
  if (slot === undefined) {
    const made: Slot = {
      original: o[name] as Method,
      own: Object.hasOwn(o, name),
      ours: function (this: unknown, ...args: unknown[]) {
        const next: Method = (...a) => made.original.apply(this, a)
        return made.around === undefined ? next(...args) : made.around(next, args, this)
      },
    }
    o[key] = slot = made
  }
  if (o[name] === slot.original) o[name] = slot.ours
  slot.around = around
  const mine = slot
  return () => {
    // A later load has taken it over.
    if (mine.around !== around) return
    mine.around = undefined
    if (o[name] !== mine.ours) return
    if (mine.own) o[name] = mine.original
    else delete o[name]
    delete o[key]
  }
}

// What the path alone says: true is left out (in a named folder), false is kept (something Obsidian shows), and undefined is a
// file to leave out, or a folder, which only the disk can tell.
function byName(path: string, folders: ReadonlySet<string>): boolean | undefined {
  const parts = path.toLowerCase().split('/')
  const name = parts.pop() ?? ''
  if (parts.some(p => folders.has(p))) return true
  return KEPT.test(name) ? false : undefined
}

// From this many files that "Load notes only" would leave out, Home says so: Obsidian lists every one of them at each start.
export const MANY_FILES = 20_000

// How many of these paths it would leave out. Folders and what Obsidian writes itself do not come into it.
export function countLeftOut(paths: Iterable<string>, skipFolders: readonly string[]): number {
  const folders = new Set(skipFolders.map(f => f.toLowerCase()))
  let n = 0
  for (const path of paths) if (byName(path, folders) !== false) n++
  return n
}

// What Obsidian knows already it goes on following, and what it writes itself (with the folders on the way) it looks for
// afterwards, even inside a named folder.
const followed = (a: Pick<Listing, 'files'>, path: string, written: ReadonlySet<string>): boolean =>
  Object.hasOwn(a.files, path) || [...written].some(w => w === path || w.startsWith(`${path}/`))

// Whether Obsidian is not told about this file or folder.
async function leftOut(a: Listing, real: string, path: string, folders: ReadonlySet<string>, written: ReadonlySet<string>): Promise<boolean> {
  if (followed(a, path, written)) return false
  const known = byName(path, folders)
  if (known !== undefined) return known
  // A folder is entered whatever its name looks like (a dot in it, no extension), unless it is one of the named ones.
  const at = await a.fsPromises.stat(a.getFullRealPath(real))
  return !at.isDirectory() || folders.has(path.slice(path.lastIndexOf('/') + 1).toLowerCase())
}

// The files on disk in a folder that Obsidian does not know, up to `most` of them. Names with a dot in front are left out by Obsidian
// itself. What cannot be read counts too: nobody can say that it is empty.
export async function unseen(a: Listing, folder: string, most: number): Promise<string[]> {
  const out: string[] = []
  const folders = [folder]
  for (let at = folders.pop(); at !== undefined && out.length < most; at = folders.pop()) {
    const inside = await a.fsPromises.readdir(a.getFullPath(at), { withFileTypes: true }).catch((error: unknown) => (['ENOENT', 'ENOTDIR'].includes(String((error as { code?: unknown }).code)) ? [] : undefined))
    if (inside === undefined) out.push(at)
    for (const e of inside ?? []) {
      // The name as Obsidian writes it.
      const path = `${at}/${e.name.replace(/[\u00a0\u202f]/g, ' ').normalize('NFC')}`
      if (e.name.startsWith('.')) continue
      if (e.isDirectory()) folders.push(path)
      else if (!Object.hasOwn(a.files, path)) out.push(path)
    }
  }
  return out.slice(0, most)
}

const done = <T>(r: IDBRequest<T>): Promise<T> =>
  new Promise((ok, no) => {
    r.onsuccess = () => ok(r.result)
    r.onerror = () => no(r.error ?? new Error('IndexedDB failed'))
  })

// Sync keeps a connected remote vault in a database of its own and reads it only after the vault is listed. A database that is
// not there is not made.
export async function syncConnected(appId: string, idb: IDBFactory): Promise<boolean> {
  const name = `${appId}-sync`
  if (!(await idb.databases()).some(d => d.name === name)) return false
  const db = await done(idb.open(name))
  try {
    if (!db.objectStoreNames.contains('data')) return false
    const data = (await done(db.transaction('data').objectStore('data').get('data'))) as { vaultId?: unknown } | undefined
    return Boolean(data?.vaultId)
  } finally {
    db.close()
  }
}

// Obsidian keeps what it knows of each file in a cache, and forgets a file it no longer lists by looking through all the others:
// with code left out for the first time that is tens of minutes of a frozen window. So the cache is rid of them first; Obsidian
// reads it after the plugins have loaded. A few go one by one. For many, deleting takes minutes too, so the whole cache is
// dropped: Obsidian makes a new one from the notes while it is in use, as after "Rebuild vault cache".
export async function forgetLeftOut(appId: string, idb: IDBFactory, leftOutFile: (path: string) => boolean, few = FEW): Promise<void> {
  const name = `${appId}-cache`
  if (!(await idb.databases()).some(d => d.name === name)) return
  const db = await done(idb.open(name))
  db.onversionchange = () => db.close()
  const store = (mode?: IDBTransactionMode): IDBObjectStore => db.transaction('file', mode).objectStore('file')
  const keys = db.objectStoreNames.contains('file') ? await done(store().getAllKeys()) : []
  const gone = keys.filter(key => leftOutFile(String(key)))
  if (gone.length > few) {
    db.close()
    await done(idb.deleteDatabase(name))
    return
  }
  if (gone.length > 0) {
    const writing = store('readwrite')
    for (const key of gone) writing.delete(key)
  }
  // Closing waits for the deletes.
  db.close()
}

const within = <T>(p: Promise<T>, ms: number, late: T): Promise<T> =>
  new Promise(ok => {
    const timer = setTimeout(() => ok(late), ms)
    void p.then(value => {
      clearTimeout(timer)
      ok(value)
    })
  })

// Asks the owner before a folder goes with files in it that Obsidian does not show. forGood: it does not go to a trash.
export type Sure = (o: { folder: string; files: string[]; forGood: boolean }) => Promise<boolean>
// How many of them are looked up for the question.
export const MOST_UNSEEN = 1000

export function startSkip(
  app: Insides,
  used: SkipSettings,
  connected: () => Promise<boolean>,
  notice: (text: string) => void,
  sure: Sure,
  forget: (leftOutFile: (path: string) => boolean) => Promise<void> = () => Promise.resolve(),
  wait = SYNC_WAIT_MS,
): Skip {
  const adapter = app.vault.adapter as Partial<Listing>
  const skip: Skip = { ...NO_SKIP, used, late: app.workspace.layoutReady }
  if (!used.skipCode) return skip
  const sync = app.internalPlugins?.getPluginById?.('sync')?.instance as { setup?: unknown } | null | undefined
  if (!canList(adapter) || typeof sync?.setup !== 'function') {
    skip.state = 'unsupported'
    return skip
  }
  skip.state = 'on'
  // The answer comes after the wrap is set; each listed path waits for it.
  const asked = connected().then(
    yes => (yes ? ('sync' as const) : ('on' as const)),
    () => 'unknown' as const,
  )
  const allowed = within<SkipState>(asked, wait, 'unknown').then(state => (skip.state = state) === 'on')
  const folders = new Set(used.skipFolders.map(f => f.toLowerCase()))
  // The cache holds files only, so their names say which of them will not be listed.
  const cleared = allowed.then(on => (on && !skip.late ? forget(path => byName(path, folders) !== false) : undefined))
  skip.ready = within(cleared.catch(() => undefined), FORGET_WAIT_MS, undefined)
  // Paths Obsidian writes itself (a new file, an attachment): they are loaded as always.
  const written = new Set<string>()
  const seen = new Set<string>()
  const { vault } = app
  const stops = [
    // A free name is free on disk too: Obsidian writes over nothing, but an attachment named as a left-out file would be lost
    // without a word.
    ...(typeof (vault as { getAvailablePath?: unknown }).getAvailablePath !== 'function'
      ? []
      : [
          hook(vault, 'getAvailablePath', (next, [name, extension]) => {
            let path = String(next(name, extension))
            for (let n = 1; skip.state === 'on' && n < 1000 && adapter.fs?.existsSync(adapter.getFullPath(path)) === true; n++) path = String(next(`${String(name)} ${n}`, extension))
            return path
          }),
        ]),
    // A folder can look empty, or hold only a note, and still have code in it: Obsidian's own question does not say so.
    ...REMOVALS.map(name =>
      hook(adapter, name, async (next, args) => {
        const [folder, recursive] = args as [string, unknown]
        const forGood = name === 'rmdir'
        if (skip.state === 'on' && !(forGood && recursive !== true)) {
          const files = await unseen(adapter, folder, MOST_UNSEEN)
          if (files.length > 0 && !(await sure({ folder, files, forGood }))) throw new Error(`${folder} was not deleted.`)
        }
        return next(...args)
      }),
    ),
    hook(adapter, 'reconcileInternalFile', async (next, args) => {
      const path = String(args[0])
      written.add(path)
      try {
        return await next(...args)
      } finally {
        written.delete(path)
      }
    }),
    // A change on disk inside a named folder: for a folder it does not know, Obsidian lists every folder above it, for each file,
    // in the one queue its own saves wait in. An npm install would hold it up for minutes. Names with a dot in front (its own
    // settings folder) stay its business.
    ...(typeof (adapter as { reconcileFile?: unknown }).reconcileFile !== 'function'
      ? []
      : [
          hook(adapter, 'reconcileFile', async (next, args) => {
            const path = String(args[1])
            if (!/(^|\/)\./.test(path) && byName(path, folders) === true && !followed(adapter, path, written) && (await allowed)) return
            return next(...args)
          }),
        ]),
    hook(adapter, 'reconcileFileInternal', async (next, args, self) => {
      const [real, path] = args as [string, string]
      try {
        if ((await allowed) && (await leftOut(self as Listing, real, path, folders, written))) {
          skip.left = seen.add(path).size
          return
        }
      } catch {
        // Ours failed: Obsidian does as it would.
      }
      return next(...args)
    }),
    // Connected while files are left out, Sync would take them as deleted: it waits for a start that loads everything.
    hook(sync, 'setup', (next, args) => {
      if (skip.state !== 'on') return next(...args)
      notice(SYNC_FIRST)
      return Promise.reject(new Error(SYNC_FIRST))
    }),
  ]
  skip.stop = () => {
    for (const stop of stops) stop()
  }
  return skip
}

// The settings as data.json has them, read at once (read is a synchronous file read): Obsidian lists the vault as soon as the
// plugins have loaded.
export function bootSkip(app: Insides, dir: string | undefined, read: (path: string) => string, notice: (text: string) => void, sure: Sure): Skip {
  const base = (app.vault.adapter as { getBasePath?(): string }).getBasePath?.()
  let used = readSkip(undefined)
  if (base !== undefined && dir !== undefined) {
    // data.json, else its good copy (G1); neither: off, as at a first start.
    const at = (name: string): Found => foundBy(() => read(`${base}/${dir}/${name}`))
    const file = at(DATA_NAME)
    used = readSkip(startFrom(file, file.state === 'good' ? undefined : at(GOOD_NAME)).data)
  }
  const { appId } = app
  const connected = (): Promise<boolean> => (typeof appId === 'string' ? syncConnected(appId, indexedDB) : Promise.reject(new Error('no app id')))
  const forget = (leftOutFile: (path: string) => boolean): Promise<void> => (typeof appId === 'string' ? forgetLeftOut(appId, indexedDB, leftOutFile) : Promise.resolve())
  return startSkip(app, used, connected, notice, sure, forget)
}

// What Settings says under the switch: that it counts from the next start (with a button to reload), or what it did now.
export function skipSays(skip: Pick<Skip, 'state' | 'used' | 'late' | 'left'>, now: SkipSettings): { text: string; reload: boolean } {
  const changed = now.skipCode !== skip.used.skipCode || (now.skipCode && now.skipFolders.join('/') !== skip.used.skipFolders.join('/'))
  if (changed || (skip.late && skip.state === 'on')) return { text: 'Takes effect at the next start.', reload: true }
  const said: Record<SkipState, string> = {
    off: '',
    on: `${skip.left} files and folders have been left out since this start.`,
    sync: 'Obsidian Sync has a remote vault connected, so everything is loaded: a file left out would look deleted to it.',
    unknown: 'Obsidian Sync could not be asked, so everything is loaded.',
    unsupported: 'This does not work with this version of Obsidian, so everything is loaded.',
  }
  return { text: said[skip.state], reload: false }
}
