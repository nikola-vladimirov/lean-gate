// 4.0 P8: `lean-gate sessions [n] [--here]`, ported from bin/lean-gate (cmd_sessions). The newest session drafts, one per line:
// date, project, path (tab-separated), newest first by the date in the name; --here keeps this folder's project only. The session-start
// hook runs it on every start, so a draft is read only as far as its "Project:" line.
import { Buffer } from 'node:buffer'
import { closeSync, openSync, readdirSync, readSync } from 'node:fs'
import { basename } from 'node:path'
import { newestDrafts, projectOf } from './dist/sessions.js'
import { byteCompare, printLines, sessionsDir } from './shell-helpers.mjs'

// shortcut: the first 64 KB of a draft; its Project line is at the top, so more is never read. undefined when it cannot be read.
function projectOfFile(file) {
  let fd
  try {
    fd = openSync(file, 'r')
  } catch {
    return undefined
  }
  try {
    const block = Buffer.alloc(65536)
    return projectOf(block.toString('utf8', 0, readSync(fd, block, 0, block.length, 0)).split('\n'))
  } catch {
    return undefined
  } finally {
    closeSync(fd)
  }
}

export async function runSessions(args) {
  let count = '10'
  let here = false
  for (const arg of args) {
    if (arg === '--here') here = true
    else count = arg
  }
  const dir = sessionsDir()
  let names
  try {
    names = readdirSync(dir).filter(name => name.endsWith('.md') && !name.startsWith('.')).sort(byteCompare)
  } catch {
    names = []
  }
  const rows = newestDrafts(names.map(name => `${dir}/${name}`), count, here, basename(process.cwd()), projectOfFile)
  if (rows.length > 0) printLines(rows)
  else if (!here) printLines([`(no session drafts yet in ${dir})`])
}
