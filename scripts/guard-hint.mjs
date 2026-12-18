// PostToolUse on Write/Edit (4.0 P8, from guard-hint.sh): when Claude edits a doc or a test file, point it at the matching
// guard, once per session. Silent otherwise, and for the reference copies.
import { existsSync, mkdirSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { esc, gateOn, hook, readInput, sessionOf, str } from './gate-on.mjs'

const WEEK = 7 * 24 * 3600 * 1000
const TEST = /(test_[^/]*\.py|_test\.go|test\.php|\.test\.tsx?|\.test\.js|\.spec\.[jt]s)$|\/(tests|__tests__|spec)\//

hook(() => {
  if (!gateOn('guard_hints')) return
  const input = readInput()
  // PostToolUse carries the path in tool_input (Write, Edit, MultiEdit); the shell hook found the key anywhere, so a top-level one still counts.
  const f = str(input?.tool_input?.file_path ?? input?.file_path).replace(/\\/g, '/').toLowerCase()
  const session = sessionOf(input?.session_id)
  if (f === '' || session === '' || f.includes('/reference/')) return
  const kind = f.endsWith('.md') ? 'docs' : TEST.test(f) ? 'test' : ''
  if (kind === '') return
  const state = process.env.CLAUDE_PLUGIN_DATA || `${process.env.TMPDIR || tmpdir()}/lean-gate`
  mkdirSync(state, { recursive: true })
  for (const name of readdirSync(state)) {
    if (name.startsWith('guard-') && Date.now() - statSync(`${state}/${name}`).mtimeMs > WEEK) rmSync(`${state}/${name}`, { force: true })
  }
  const marker = `${state}/guard-${kind}-${session}`
  if (existsSync(marker)) return
  writeFileSync(marker, '')
  const ref = `${process.env.CLAUDE_PLUGIN_ROOT || `${dirname(fileURLToPath(import.meta.url))}/..`}/skills/lean-gate/reference/guard-skills`
  const msg = kind === 'docs'
    ? `lean-gate: you are editing docs. Before you finish, check every function, flag, endpoint and config key they name against the code. Read only ${ref}/docs-guard.md for the method.`
    : `lean-gate: you are editing tests. Before you finish, check them against the test rules. Read only ${ref}/test-guard.md for the method.`
  process.stdout.write(`{"hookSpecificOutput":{"hookEventName":"PostToolUse","additionalContext":"${esc(msg)}"}}\n`)
})
