// lean-gate cost: what a session pays before it does any work. The pure parts of bin/lean-gate cmd_cost (4.0 P8): the line of one
// doc, the lines two files share, the skill listing, the context of a first reply, and whether docs/ would ship. The files, the
// folders and the hook are the CLI's.
import { asciiLower, byteCompare, byteLength, cutBytes, newlines, records, stripCr } from './shellbits.js'
import { NOTE, TOC_MIN, tocIsStale } from './toc.js'

export const HANDOFF_MAX = 60

// One line of the DOCS list: tokens (bytes / 4), lines, "toc" when it has a table, the path, and what is wrong with it.
export function docRow(rel: string, text: string, bytes: number, lines = newlines(text)): string {
  const hasTable = text.split('\n').some(line => line.startsWith('<!-- toc -->'))
  const flags: string[] = []
  if (hasTable) {
    if (tocIsStale(text)) flags.push('STALE TOC')
  } else if (lines >= TOC_MIN && !text.split('\n').some(line => /^## *contents/i.test(line))) {
    flags.push('NEEDS TOC')
  }
  const name = asciiLower(rel.replace(/.*\//, ''))
  if (!name.includes('archive') && (name.includes('handoff') || name.includes('state')) && lines > HANDOFF_MAX) flags.push(`STATE FILE OVER ${HANDOFF_MAX} LINES`)
  const tokens = Math.floor(bytes / 4)
  return `  ${String(tokens).padStart(6)} ${String(lines).padStart(5)} lines  ${hasTable ? 'toc' : '   '}  ${rel}${flags.length > 0 ? `  <- ${flags.join(', ')}` : ''}`
}

// The same sentence in two files is paid twice and drifts apart. A line counts from 50 bytes, with its leading list and heading
// marks and its case ignored. The lines come out in the order they were first seen; awk printed them in its own hash order.
export function duplicateLines(files: { path: string; text: string }[], listed = 10): string[] {
  const note = asciiLower(NOTE)
  const where = new Map<string, string[]>()
  const pairs = new Set<string>()
  for (const file of files) {
    for (const raw of records(file.text)) {
      const key = asciiLower(stripCr(raw).replace(/^[ \t>#*|0-9.-]+/, ''))
      if (byteLength(key) < 50 || key === note) continue
      const row = `${file.path}\t${key}`
      if (pairs.has(row)) continue
      pairs.add(row)
      // awk split the row on tabs and keyed on the second field only
      const field = row.split('\t')[1] ?? ''
      const paths = where.get(field)
      if (paths === undefined) where.set(field, [file.path])
      else paths.push(file.path)
    }
  }
  const shared = [...where].filter(([, paths]) => paths.length > 1)
  const out = ['', `DUPLICATE LINES across files (keep one home, point to it): ${shared.length}`]
  for (const [key, paths] of shared.slice(0, listed)) out.push(`  "${cutBytes(key, 90)}"`, `    in ${paths.join(', ')}`)
  return out
}

// The bytes of the lines of a SKILL.md front matter that every session loads: name, description and when_to_use.
export function skillBytes(text: string): number {
  let marks = 0
  let bytes = 0
  for (const line of records(text)) {
    if (line.startsWith('---')) marks++
    else if (marks === 1 && /^(name|description|when_to_use):/.test(line)) bytes += byteLength(line) + 1
  }
  return bytes
}

// The skill listing by the first word of the folder name (bricks-*, wp-*), biggest first, as `sort -rn` puts them.
export function skillGroups(skills: { folder: string; bytes: number }[]): string[] {
  const groups = new Map<string, { count: number; bytes: number }>()
  for (const skill of skills) {
    const group = skill.folder.replace(/-.*/, '')
    const now = groups.get(group) ?? { count: 0, bytes: 0 }
    groups.set(group, { count: now.count + 1, bytes: now.bytes + skill.bytes })
  }
  const rows = [...groups].map(([group, g]) => ({ tokens: Math.trunc(g.bytes / 4), line: `  ${String(Math.trunc(g.bytes / 4)).padStart(6)}  ${String(g.count).padStart(3)} skills  ${group}-*` }))
  return rows.sort((a, b) => b.tokens - a.tokens || byteCompare(b.line, a.line)).map(row => row.line)
}

// The context of a session's first reply, from the first transcript line that mentions usage: the first value of each of the
// three counters.
export function firstContext(line: string): number {
  const seen = new Set<string>()
  let sum = 0
  for (const found of line.matchAll(/"(input_tokens|cache_creation_input_tokens|cache_read_input_tokens)":([0-9]*)/g)) {
    if (found[1] === undefined || seen.has(found[1])) continue
    seen.add(found[1])
    sum += Number(found[2] ?? '') || 0
  }
  return sum
}

// What docsMayShip reads from the folder; every part is undefined when the folder has no such file.
export type ShipFiles = { gitattributes?: string; npmignore?: string; packageJson?: string; style?: string; phpPlugin?: string }

// Why a project folder would ship its docs/ in a build, or '' when the build leaves them out (or nothing says it ships).
export function docsMayShip(f: ShipFiles): string {
  if (f.gitattributes?.split('\n').some(line => /docs.*export-ignore/.test(line))) return ''
  if (f.npmignore?.split('\n').some(line => /^\/?docs\/?$/.test(line))) return ''
  if (f.packageJson !== undefined && f.packageJson.includes('"files"') && !f.packageJson.includes('"docs')) return ''
  if (f.phpPlugin !== undefined) return `a WordPress plugin (${f.phpPlugin})`
  if (f.style?.includes('Theme Name:')) return 'a WordPress theme'
  if (f.packageJson !== undefined && !/"private": *true/.test(f.packageJson)) return 'an npm package (package.json is not private)'
  return ''
}
