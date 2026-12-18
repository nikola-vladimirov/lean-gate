// 4.0 P8: `lean-gate gain [dir]`, ported from bin/lean-gate (cmd_gain). One line per run (date, project, auto-loaded tokens, hook
// tokens) in gain.tsv in the plugin data folder, with the change since the project's last run. Run it before and after a change to
// the guides.
import { mkdirSync } from 'node:fs'
import { basename, resolve } from 'node:path'
import { gainRows } from './dist/startcmd.js'
import { appendLines, autoLoaded, dataDir, die, isDir, localDate, printLines, readText, slash, startBytes, tok } from './shell-helpers.mjs'

export async function runGain(args) {
  const dir = args[0] || '.'
  if (!isDir(dir)) die(`gain: ${dir} is not a folder`)
  const sized = startBytes(dir)
  if (sized === undefined) die('gain: the session-start hook is a shell script and no bash was found to measure it')
  const [hook, card] = sized
  const data = dataDir()
  mkdirSync(data, { recursive: true })
  const log = `${data}/gain.tsv`
  const auto = autoLoaded(dir).reduce((sum, file) => sum + tok(file), 0)
  appendLines(log, [`${localDate()}\t${basename(slash(resolve(dir))) || '/'}\t${auto}\t${Math.floor(hook / 4)}`])
  const out = [`GAIN (tokens; change is against the project's previous run; file: ${log})`]
  if (card !== 0) out.push(`The hook column leaves out the lean-gate routing card printed at session start: about ${Math.floor(card / 4)} tokens.`)
  out.push('date\tproject\tauto_loaded\thook\tchange', ...gainRows(readText(log) ?? '').slice(-10))
  printLines(out)
}
