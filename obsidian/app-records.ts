// The Claude app's own session records, read only: one JSON per session at <dir>/<account>/<organisation>/local_<id>.json. They give
// the sessions list the titles and folders of the app's sessions. Nothing here writes, renames or locks a file of the app. This file
// reads the disk, so the tests of what a record means are in sessions.ts and the real read is tried by `npm test` (chat.io.ts).
import { readdir, readFile, stat } from 'fs/promises'
import { join } from 'path'
import type { Dirent } from 'fs'

import { parseAppRecord, type AppRecord } from './sessions'

const MAX_FILE = 1024 * 1024

// Where the app keeps them on Windows; empty when there is no LOCALAPPDATA (then the owner names the folder in the settings).
const localAppData = process.env.LOCALAPPDATA
export const APP_RECORDS_DEFAULT = localAppData
  ? `${localAppData.replace(/\\+$/, '')}\\Claude-Data\\claude_pzs8sxrjxfjjc\\claude-code-sessions`
  : ''

async function listDir(path: string): Promise<Dirent[]> {
  try {
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- security-ok: the folder the owner named in the settings, and the folders found below it; only listed
    return await readdir(path, { withFileTypes: true })
  } catch {
    return []
  }
}

// Every readable record two folders down. A file that is too big, not JSON or not a record is skipped and counted; one bad file never
// stops the rest, and a folder that is not there gives nothing.
export async function readAppRecords(dir: string): Promise<{ records: AppRecord[]; skipped: number }> {
  if (dir === '') return { records: [], skipped: 0 }
  const records: AppRecord[] = []
  let skipped = 0
  for (const account of await listDir(dir)) {
    if (!account.isDirectory()) continue
    for (const org of await listDir(join(dir, account.name))) {
      if (!org.isDirectory()) continue
      const folder = join(dir, account.name, org.name)
      for (const file of await listDir(folder)) {
        if (!file.isFile() || !/^local_.*\.json$/.test(file.name)) continue
        const path = join(folder, file.name)
        try {
          // eslint-disable-next-line security/detect-non-literal-fs-filename -- security-ok: a file found by listing that folder; only its size is asked
          const info = await stat(path)
          if (info.size > MAX_FILE) {
            skipped++
            continue
          }
          // eslint-disable-next-line security/detect-non-literal-fs-filename -- security-ok: the same file, read only
          const parsed = parseAppRecord(JSON.parse(await readFile(path, 'utf8')))
          if (parsed === undefined) {
            skipped++
            continue
          }
          records.push(parsed)
        } catch {
          skipped++
        }
      }
    }
  }
  return { records, skipped }
}
