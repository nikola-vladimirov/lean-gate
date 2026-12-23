// UserPromptSubmit hook (4.0 P8, from context-check.sh): once the conversation's context passes the limit, nudge the user
// and Claude to update the state file and start a fresh session. Silent below the limit; then once per step.
// Context size = input + cache tokens of the latest main-thread reply in the transcript.
import { Buffer } from 'node:buffer'
import { closeSync, mkdirSync, openSync, readdirSync, readFileSync, readSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename } from 'node:path'
import { esc, gateOn, globalFile, hook, leanSettings, projectFile, readInput, sessionOf, str } from './gate-on.mjs'

const WEEK = 7 * 24 * 3600 * 1000
const TAIL_BYTES = 4 * 1024 * 1024

// The last 300 lines of the transcript, read from its end only.
function tailLines(file) {
  const st = statSync(file)
  if (!st.isFile()) return []
  const size = Math.min(st.size, TAIL_BYTES)
  const buf = Buffer.alloc(size)
  const fd = openSync(file, 'r')
  try {
    readSync(fd, buf, 0, size, st.size - size)
  } finally {
    closeSync(fd)
  }
  return buf.toString('utf8').split('\n').filter(l => l !== '').slice(-300)
}

const num = (line, key) => Number(new RegExp(`"${key}":(\\d+)`).exec(line)?.[1] ?? 0)
const limitIn = file => {
  try {
    return /"context_limit"\s*:\s*(\d*)/.exec(readFileSync(file, 'utf8'))?.[1] ?? ''
  } catch {
    return ''
  }
}

hook(() => {
  if (!gateOn('context_nudge')) return
  const input = readInput()
  const transcript = str(input?.transcript_path).replace(/\\/g, '/')
  const session = sessionOf(input?.session_id)
  if (transcript === '' || session === '') return
  const usage = tailLines(transcript).filter(l => l.includes('"usage"') && !l.includes('"isSidechain":true')).at(-1) ?? ''
  const ctx = num(usage, 'input_tokens') + num(usage, 'cache_creation_input_tokens') + num(usage, 'cache_read_input_tokens')
  const cwd = str(input?.cwd).replace(/\\/g, '/')
  // The project's own limit, then the owner's (`_lean/`, else lean-gate.json).
  const limit = limitIn(projectFile(cwd)) || String(leanSettings(cwd).context_limit ?? '') || limitIn(globalFile()) || process.env.CLAUDE_PLUGIN_OPTION_CONTEXT_LIMIT || '300000'
  const step = process.env.CLAUDE_PLUGIN_OPTION_REMIND_EVERY || '50000'
  if (!/^\d+$/.test(limit) || !/^\d+$/.test(step) || ctx < Number(limit) || Number(step) <= 0) return
  const state = process.env.CLAUDE_PLUGIN_DATA || `${process.env.TMPDIR || tmpdir()}/lean-gate`
  mkdirSync(state, { recursive: true })
  for (const name of readdirSync(state)) {
    if (name.startsWith('nudge-') && Date.now() - statSync(`${state}/${name}`).mtimeMs > WEEK) rmSync(`${state}/${name}`, { force: true })
  }
  const bucket = Math.floor((ctx - Number(limit)) / Number(step))
  let last
  try {
    last = Number(readFileSync(`${state}/nudge-${session}`, 'utf8').trim())
  } catch {
    last = -1
  }
  if (!(bucket > last)) return
  writeFileSync(`${state}/nudge-${session}`, `${bucket}\n`)
  const k = Math.floor(ctx / 1000)
  // Claude opens the dialog with start_session (offer card); the brief stays short so the fresh session reads only the
  // index and state file, not the whole project again.
  process.stdout.write(`{"systemMessage":"lean-gate: this conversation is about ${k}k tokens, and every turn re-sends all of it. Finish the current step, update the state file, then offer a new session.","hookSpecificOutput":{"hookEventName":"UserPromptSubmit","additionalContext":"lean-gate: context is about ${k}k tokens (limit ${limit}). Finish the step in hand and update the project state file (Now, In progress, Next) so a fresh session can resume from it alone. Then call mcp__ccd_session__start_session with initiation own_initiative, context fresh, title Resume ${esc(basename(cwd))}, and a brief of at most 120 words that names only: the project index file, the state file, the next step from the state file, and the rule that the new session reads those two files first, uses lean-gate map for any code and does not reread files they do not name. Do not begin a new large task in this session."}}\n`)
})
