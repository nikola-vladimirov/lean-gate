// 4.0 P2 gate, run by the selftest: the text lean-gate shows (the gate's messages, turn-end notes, toasts, the prompt block and
// session-start lines) uses the plain words, not the old ones. Command names (`lean-gate mode ...`), file names and the retired
// panel are not text. Tracker cards are the tracker's own word and stay. Prints each hit; exit 1 when there is one.
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const OLD = /\b(modes?|runners?|tiers?|providers?|routing|delegate chain|verdicts?|packs?|trials?|allowlist|register(s|ed)? (this|a) folder)\b|\bset to (warn|block)\b/i
const FILES = ['hooks/gate.ts', 'hooks/register.tsx', 'scripts/session-start.sh', 'scripts/session-end.sh', 'scripts/context-check.sh', 'scripts/guard-hint.sh', 'scripts/pending-note.sh', 'scripts/context-check.mjs', 'scripts/guard-hint.mjs', 'scripts/pending-note.mjs', 'scripts/gate-on.mjs', 'scripts/session-start.mjs']

// The line with every `${...}` taken out, braces counted, so the quotes inside an expression never start a string.
function noExpressions(line) {
  let out = ''
  for (let i = 0; i < line.length; i++) {
    if (line[i] === '$' && line[i + 1] === '{') {
      let depth = 0
      for (; i < line.length; i++) {
        if (line[i] === '{') depth++
        else if (line[i] === '}' && --depth === 0) break
      }
      out += ' '
    } else out += line[i]
  }
  return out
}

export function shown(file, text) {
  const cut = text.indexOf('// retired UI (4.0 D43)')
  const body = cut >= 0 ? text.slice(0, cut) : text
  const out = []
  for (const line of body.split('\n')) {
    if (/^\s*(\/\/|#|\*)/.test(line)) continue
    for (const m of noExpressions(line).matchAll(/(['"`])((?:\\.|(?!\1).){12,})\1/g)) {
      // Code between two strings (`') c.routing[k] = '`) is not text.
      if (/=>|[={}[\]]| \? /.test(m[2])) continue
      const s = m[2]
        .replace(/lean-gate(\.cmd)? [a-z-]+( [a-z-]+){0,2}/g, ' ')
        .replace(/`[^`]*`/g, ' ')
        .replace(/[\w.-]+\.(json|md|ts|sh)\b/g, ' ')
      // Words, not code: at least three words and no regex shape.
      if (s.trim().split(/\s+/).length < 3 || /^[\^(\\[]/.test(m[2].trim())) continue
      if (OLD.test(s)) out.push(`${file}: ${m[2].slice(0, 120)}`)
    }
  }
  return out
}

const hits = FILES.flatMap(f => shown(f, readFileSync(join(root, f), 'utf8')))
for (const h of hits) console.log(h)
if (hits.length > 0) process.exitCode = 1
