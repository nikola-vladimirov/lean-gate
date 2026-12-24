// Which saved data a start goes by (G1). data.json holds the plugin's settings and the chats' data; data.good.json is the last copy of it
// that was read or written well. Pure: no Obsidian and no disk, so the tests run it; data-disk.ts writes the files.

export const DATA_NAME = 'data.json'
export const GOOD_NAME = 'data.good.json'

// What a read of one of the two found. broken: not JSON, or not an object.
export type Found = { state: 'good'; data: Record<string, unknown>; text: string } | { state: 'missing' | 'empty' | 'broken' | 'unreadable' }

export function found(text: string): Found {
  // A file a crash cut off can be all zeros: there is nothing in it either.
  if (/^[\s\0]*$/.test(text)) return { state: 'empty' }
  try {
    // An editor can put a byte order mark in front of a file that is fine.
    const data: unknown = JSON.parse(text.replace(/^\uFEFF/, ''))
    if (typeof data === 'object' && data !== null && !Array.isArray(data)) return { state: 'good', data: data as Record<string, unknown>, text }
  } catch {
    // not JSON
  }
  return { state: 'broken' }
}

// A read that failed: there is no file, or it cannot be opened.
export const notRead = (error: unknown): Found => ({ state: (error as { code?: unknown } | null)?.code === 'ENOENT' ? 'missing' : 'unreadable' })

export function foundBy(read: () => string): Found {
  try {
    return found(read())
  } catch (error) {
    return notRead(error)
  }
}

export interface Start {
  data?: Record<string, unknown> // none: the usual settings
  from: 'file' | 'copy' | 'none'
  held?: boolean // nothing is written this run: a file that may hold the settings cannot be opened
}

// data.json when it is good, else the good copy. A data.json that is gone counts as lost while the copy is there: removing the plugin
// removes its whole folder, copy and all, and starting over would switch settings off and forget what the chats spent without a word.
export function startFrom(file: Found, copy: Found | undefined): Start {
  if (file.state === 'good') return { data: file.data, from: 'file' }
  if (copy?.state === 'good') return { data: copy.data, from: 'copy' }
  return file.state === 'unreadable' || copy?.state === 'unreadable' ? { from: 'none', held: true } : { from: 'none' }
}

// The one notice of a start that did not go by data.json; nothing for a first start. saved: when the copy was written. kept: where the
// damaged file went.
export function startSays(file: Found['state'], { from, held }: Start, o: { saved?: string | undefined; kept?: string | undefined } = {}): string | undefined {
  if (file === 'good' || (file === 'missing' && from === 'none' && held !== true)) return undefined
  const what =
    file === 'missing'
      ? "lean-gate's settings file (data.json) is missing."
      : `lean-gate could not read its settings file (data.json): ${file === 'empty' ? 'it is empty' : file === 'broken' ? 'it is damaged' : 'it cannot be opened'}.`
  if (held === true) return `${what} So it started with the usual settings and saves nothing, so that the file is not replaced by them. Restart Obsidian to try again.`
  const then =
    from === 'copy'
      ? `It started from the last good copy${o.saved === undefined ? '' : `, saved ${o.saved}`}. Anything changed after that, such as what the chats spent today, may be missing.`
      : 'There is no good copy, so it started with the usual settings.'
  if (file === 'missing') return `${what} ${then} To start over instead, turn lean-gate off, delete data.json and data.good.json in its folder, and turn it on.`
  if (o.kept !== undefined) return `${what} ${then} The old file is kept as ${o.kept}.`
  return `${what} ${then}${file === 'empty' ? '' : ' The old file is not written over until a copy of it is kept.'}`
}
