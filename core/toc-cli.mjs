// 4.0 P8: `lean-gate toc <file>... [--force]`, ported from bin/lean-gate (cmd_toc, toc_render). Builds or refreshes the
// "<!-- toc -->" contents table of markdown docs. The file is replaced through a temp file beside it, with the line ends it had,
// and left alone when the table would not change. It is read as bytes, so text that is not UTF-8 (a doc has such a line) comes
// back as it was.
import { newlines } from './dist/shellbits.js'
import { renderToc, tocEntries, TOC_MIN } from './dist/toc.js'
import { die, editFile, isFile, printLines, stat } from './shell-helpers.mjs'

// shortcut: a doc over 64 MB is not read into memory; no contents table is for a file that size.
const MAX_BYTES = 64 * 1024 * 1024

export async function runToc(args) {
  if (args.length === 0) die('toc: give one or more .md files')
  const force = args.includes('--force')
  const said = []
  for (const file of args.filter(arg => arg !== '--force')) {
    if (!isFile(file)) {
      said.push(`${file}: not found`)
      continue
    }
    if ((stat(file)?.size ?? 0) > MAX_BYTES) {
      said.push(`${file}: over 64 MB, skipped`)
      continue
    }
    let result
    try {
      editFile(
        file,
        text => {
          result = renderToc(text, force)
          return result.rc === 0 ? result.text : undefined
        },
        true,
      )
    } catch (error) {
      said.push(`${file}: cannot be written (${error.message})`)
      process.exitCode = 1
      continue
    }
    if (result?.rc === 0) said.push(`${file}: ${tocEntries(result.text)} entries, ${newlines(result.text)} lines`)
    else if (result?.rc === 3) said.push(`${file}: under ${TOC_MIN} lines, no table needed (--force to add one)`)
    else said.push(`${file}: no ## headings, skipped`)
  }
  printLines(said)
}
