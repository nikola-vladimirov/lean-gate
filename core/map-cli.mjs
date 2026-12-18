// 4.0 P8: `lean-gate map <file>` and `lean-gate map <dir> [min_lines]`, ported from bin/lean-gate (cmd_map, map_file). A file gets
// its outline with line ranges; a folder gets the files of min_lines or more, biggest first. (`map predict` is its own command.)
import { readFileSync } from 'node:fs'
import { extOf, outline } from './dist/outline.js'
import { byteCompare, countNewlines, die, findFiles, isDir, isFile, printLines, stat } from './shell-helpers.mjs'

// Files that are not text a person reads: the folder listing skips them (a shell glob on the whole path, as before).
const BINARY = /\.(?:png|jpg|jpeg|gif|webp|ico|zip|gz|pdf|ttf|mo|lock|map|svg)$|\.woff|\.min\.(?:js|css)$/
// shortcut: a file over 64 MB is not outlined (awk streamed it); raise it when one is wanted.
const MAX_BYTES = 64 * 1024 * 1024

// The outline lines of one file, as map prints them under its "N lines" header.
export function outlineOf(file) {
  if ((stat(file)?.size ?? 0) > MAX_BYTES) return ['(file too large to outline)']
  const text = readFileSync(file, 'utf8')
  return outline(text, extOf(file.split(/[\\/]/).pop() ?? file, text.split('\n', 1)[0] ?? ''))
}

export async function runMap(args) {
  const target = args[0] || '.'
  const min = args[1] || '300'
  if (isFile(target)) {
    printLines([`${target}: ${countNewlines(target) ?? 0} lines`, ...outlineOf(target)])
    return
  }
  if (!isDir(target)) die(`map: ${target} not found`)
  if (!/^\d+$/.test(min)) die(`map: min_lines must be a whole number, not ${min}`)
  const rows = []
  for (const file of findFiles(target)) {
    if (BINARY.test(file)) continue
    const lines = countNewlines(file) ?? 0
    if (lines >= Number(min)) rows.push({ lines, line: `${String(lines).padStart(7)}  ${file}` })
  }
  // sort -rn: most lines first; the same count by the whole line, backwards.
  rows.sort((a, b) => b.lines - a.lines || byteCompare(b.line, a.line))
  printLines([`Files of ${min}+ lines under ${target} (map one before reading it):`, ...rows.map(row => row.line)])
}
