// The plugin's own files on disk (G1). A file is replaced whole: written beside it, flushed, then renamed over, so a crash or a quit
// in the middle leaves the old one. Node only; the io test hands in a disk that refuses.
import { createHash } from 'crypto'
import { open, readFile, rename, unlink } from 'fs/promises'
import { found } from './data-file'

const NODE = { open, readFile, rename, unlink }
export type Disk = typeof NODE

// Windows refuses a rename while another program (antivirus, sync) holds the file: it is tried again after these waits, in ms.
export const WAITS = [50, 100, 200, 400]
const HELD = ['EPERM', 'EACCES', 'EBUSY']

const codeOf = (error: unknown): string => String((error as { code?: unknown } | null)?.code)

// flush off: still whole when Obsidian dies, but a power cut can lose it. For a second copy, as the flush is what takes the time.
export async function replaceFile(path: string, data: string | Uint8Array, { flush = true, disk = NODE } = {}): Promise<void> {
  // One fixed name: what a killed Obsidian leaves behind is written over by the next save.
  const temp = `${path}.tmp`
  try {
    const file = await disk.open(temp, 'w')
    try {
      await file.writeFile(data)
      if (flush) await file.sync()
    } finally {
      await file.close()
    }
    for (let tries = 0; ; tries++) {
      try {
        return await disk.rename(temp, path)
      } catch (error) {
        const wait = WAITS.at(tries)
        if (wait === undefined || !HELD.includes(codeOf(error))) throw error
        await new Promise(done => setTimeout(done, wait))
      }
    }
  } catch (error) {
    await disk.unlink(temp).catch(() => undefined)
    throw error
  }
}

// What a file holds that was not read, kept beside it before anything writes over it: once for the same content, nothing for an empty
// file or none. Answers the kept file's path; throws when it cannot be read or kept.
export async function keepAside(path: string, disk: Disk = NODE): Promise<string | undefined> {
  let bytes: Buffer
  try {
    bytes = await disk.readFile(path)
  } catch (error) {
    if (codeOf(error) === 'ENOENT') return undefined
    throw error
  }
  if (found(bytes.toString('utf8')).state === 'empty') return undefined
  const kept = path.replace(/json$/, `unread-${createHash('sha256').update(bytes).digest('hex').slice(0, 12)}.json`)
  await replaceFile(kept, bytes, { disk })
  return kept
}

// One chain of saves for every load of the plugin in this window: a reload or an update starts the new one while the old one may still
// be writing.
const shared = globalThis as { leanGateSaves?: Promise<unknown> }

export const settled = (): Promise<unknown> => shared.leanGateSaves ?? Promise.resolve()

export function inTurn<T>(work: () => Promise<T>): Promise<T> {
  const next = settled().then(work)
  shared.leanGateSaves = next.catch(() => undefined)
  return next
}
