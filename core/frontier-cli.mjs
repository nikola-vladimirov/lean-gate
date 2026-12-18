// 4.0 P8: `lean-gate frontier [docs/PLAN.md]`, ported from bin/lean-gate (cmd_frontier). The decisions of a plan's table to ask
// now (open, every prerequisite decided) and what waits on them.
import { frontier } from './dist/frontier.js'
import { die, isFile, printLines, readText } from './shell-helpers.mjs'

export async function runFrontier(args) {
  const file = args[0] || 'docs/PLAN.md'
  if (!isFile(file)) die(`frontier: ${file} not found (give the plan path)`)
  printLines(frontier(readText(file) ?? ''))
}
