// 4.0 P8: `lean-gate stats [days]`, ported from bin/lib/stats.sh. Rule hits per rule and per project from the violation log,
// the same lines as the bash version (checked against it on the real log, 2026-12-17; only the log path is shown in Windows form).
import { Buffer } from 'node:buffer'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { homedir } from 'node:os'

const die = message => {
  console.error(`lean-gate: ${message}`)
  process.exit(1)
}

// sort -k1,1nr -k2: count down, then the name byte by byte.
const byCount = (a, b) => b.count - a.count || Buffer.from(a.name).compare(Buffer.from(b.name))

export async function runStats(args) {
  const daysArg = args[0] ?? '7'
  if (!/^\d+$/.test(daysArg)) die('stats: days must be a whole number')
  const days = Number(daysArg)
  const log = process.env.LEAN_VIOLATIONS || join(process.env.CLAUDE_CONFIG_DIR || join(homedir(), '.claude'), 'lean-violations.tsv')
  let text
  try {
    text = readFileSync(log, 'utf8')
  } catch {
    console.log(`no rule hits logged yet (${log})`)
    return
  }
  // The log's ISO times compare as text, as in the bash version.
  const since = new Date(Date.now() - days * 86400000).toISOString().slice(0, 19)
  const rules = new Map()
  const acts = new Map()
  const projects = new Map()
  let total = 0
  for (const line of text.split('\n')) {
    const f = line.split('\t')
    if (f.length < 4 || f[0] < since) continue
    total++
    // Old rows count under the rule's new name: lean-project-first is now lean-gate-first.
    const rule = f[2] === 'lean-project-first' ? 'lean-gate-first' : f[2]
    rules.set(rule, (rules.get(rule) ?? 0) + 1)
    acts.set(`${rule}\0${f[3]}`, (acts.get(`${rule}\0${f[3]}`) ?? 0) + 1)
    projects.set(f[1], (projects.get(f[1]) ?? 0) + 1)
  }
  console.log(`rule hits in the last ${days} days: ${total} (${log} keeps the last 2000)`)
  if (total === 0) return
  console.log('by rule:')
  for (const { name, count } of [...rules].map(([name, count]) => ({ name, count })).sort(byCount)) {
    const parts = ['block', 'warn', 'allow-once'].flatMap(a => (acts.has(`${name}\0${a}`) ? [`${acts.get(`${name}\0${a}`)} ${a}`] : []))
    console.log(`  ${String(count).padStart(5)}  ${name}  (${parts.join(', ')})`)
  }
  console.log('by project:')
  for (const { name, count } of [...projects].map(([name, count]) => ({ name, count })).sort(byCount)) console.log(`  ${String(count).padStart(5)}  ${name}`)
}
