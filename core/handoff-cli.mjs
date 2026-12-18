// 4.0 P8 batch 4: `lean-gate handoff [docs/PLAN.md]`, ported from bin/lean-gate (cmd_handoff). A draft of the state file: the branch,
// the next open tasks of the plan and the board cards in flight. It prints and writes nothing.
import { readFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { boardFile, boardFlight } from './board-cmd.mjs'

export function runHandoff(args) {
  const plan = args[0] ?? 'docs/PLAN.md'
  // `git ... || echo`: whatever git printed, then the fallback line when it failed (an empty repository prints HEAD and fails).
  const head = spawnSync('git', ['rev-parse', '--abbrev-ref', 'HEAD'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 15000, windowsHide: true })
  const branch = `${head.stdout ?? ''}${head.error || head.status !== 0 ? '(not a git repository)\n' : ''}`.replace(/\n+$/, '')
  let next = []
  try {
    // A CRLF plan gives its tasks without the CR (grep on Windows read it that way).
    next = readFileSync(plan, 'utf8').split('\n').map(l => l.replace(/\r$/, '')).filter(l => l.startsWith('- [ ]')).slice(0, 3).map(l => l.replace(/^- \[ \] /, '  - '))
  } catch {
    // no plan file: the list says so
  }
  const flight = boardFlight(boardFile())
  console.log([
    'HANDOFF DRAFT: review it, add your gotchas, paste it into the state file (20 lines or fewer)',
    `Branch: ${branch}`,
    'Next tasks:',
    next.length > 0 ? next.join('\n') : `  (none: no open '- [ ]' task in ${plan})`,
    'In flight:',
    flight.length > 0 ? flight.join('\n') : '  (none)',
    'Gotchas: (uncommitted work, workarounds, caveats)',
  ].join('\n'))
}
