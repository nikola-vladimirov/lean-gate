// UserPromptSubmit hook (4.0 P8, from pending-note.sh): hand Claude the end-of-turn misses the gate saved last turn (state
// file, tests, PHPCS, push after tag). Those rules run after the turn, so they cannot deny; without this only the person saw
// a toast. Read once. No switch of its own: the gate writes a note only for a rule at warn or block.
import { readdirSync, readFileSync, rmSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { esc, hook, readInput, sessionOf } from './gate-on.mjs'

const WEEK = 7 * 24 * 3600 * 1000

hook(() => {
  const session = sessionOf(readInput()?.session_id)
  if (session === '') return
  const dir = `${process.env.CLAUDE_CONFIG_DIR || `${process.env.HOME || homedir()}/.claude`}/lean-gate/pending`
  try {
    for (const name of readdirSync(dir)) {
      if (name.endsWith('.txt') && Date.now() - statSync(`${dir}/${name}`).mtimeMs > WEEK) rmSync(`${dir}/${name}`, { force: true })
    }
  } catch {
    // no pending folder yet
  }
  const file = `${dir}/${session}.txt`
  let st
  try {
    st = statSync(file)
  } catch {
    return
  }
  if (!st.isFile() || st.size === 0) return
  // head -c 2000, then control bytes dropped (tr -d '\000-\037').
  // eslint-disable-next-line no-control-regex -- the control bytes are what this removes
  const msg = readFileSync(file).subarray(0, 2000).toString('utf8').replace(/[\x00-\x1f]/g, '')
  rmSync(file, { force: true })
  process.stdout.write(`{"hookSpecificOutput":{"hookEventName":"UserPromptSubmit","additionalContext":"${esc(msg)}"}}\n`)
})
