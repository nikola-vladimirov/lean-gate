// 5.0 F2 (E6): PROJECTS.md at the vault root is the project registry. Pure (no node, no obsidian): the gate, the command line and
// the Obsidian plugin import it. The first table with a Folder column counts; every other byte of the file stays as it is.
/* eslint-disable security/detect-object-injection -- security-ok: indexes into the file's own lines and cells */

import { joinPath } from './modes.js'

export type Project = { name: string; path: string; aliases: string[] }
export type ProjectRow = Project & { status: string }

type Table = { head: string[]; header: number; end: number; lines: string[] } // rows are lines header+2 up to end

const slash = (p: string): string => p.replace(/\\/g, '/').replace(/\/+$/, '')
const bare = (line: string): string => line.replace(/\r?\n$/, '')
const cells = (line: string): string[] => bare(line).trim().replace(/^\|/, '').replace(/(?<!\\)\|$/, '').split(/(?<!\\)\|/).map(c => c.trim().replace(/\\\|/g, '|'))
// A cell's words: link and emphasis marks gone.
// eslint-disable-next-line security/detect-unsafe-regex -- security-ok: one cell of the owner's own file, no nested repeats
const words = (cell: string): string => cell.replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, '$1').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/[*`]/g, '').trim()
const retired = (status: string): boolean => /^(retired|archived)/i.test(status)

function table(text: string): Table | undefined {
  const lines = text.split(/(?<=\n)/)
  let fenced = false
  for (let i = 0; i + 1 < lines.length; i++) {
    const line = bare(lines[i] ?? '')
    if (/^\s*(```|~~~)/.test(line)) fenced = !fenced
    const under = (lines[i + 1] ?? '').trim()
    if (fenced || !line.includes('|') || !/^[\s|:-]*-[\s|:-]*$/.test(under) || !under.includes('|')) continue
    const head = cells(line).map(c => words(c).toLowerCase())
    if (!head.includes('folder')) continue
    let end = i + 2
    while ((lines[end] ?? '').trim().startsWith('|')) end++
    return { head, header: i, end, lines }
  }
  return undefined
}

// The folder a cell names: in backticks or plain; `root` or `.` is the vault; else relative to the vault, or absolute.
function folderOf(cell: string, vault: string): string | undefined {
  const raw = (/`([^`]+)`/.exec(cell)?.[1] ?? cell.replace(/[*<>]/g, '')).trim()
  if (raw === '' || /^(-|none)$/i.test(raw)) return undefined
  return /^(root|\.\/?|\\|\/)$/i.test(raw) ? slash(vault) : slash(joinPath(slash(vault), raw))
}

// Every row with a folder, retired ones too, as the registry entry it would be.
export function projectRows(text: string, vault: string): ProjectRow[] {
  const t = table(text)
  if (t === undefined) return []
  const at = (name: string): number => t.head.indexOf(name)
  return t.lines.slice(t.header + 2, t.end).flatMap(line => {
    const row = cells(line)
    const path = folderOf(row[at('folder')] ?? '', vault)
    if (path === undefined) return []
    const title = words(row[at('project')] ?? '').replace(/\s*\([^()]*\)$/, '')
    const aliases = [title, ...words(row[at('aliases')] ?? '').split(',')].map(a => a.trim()).filter(a => a !== '')
    return [{ name: path.split('/').pop() ?? path, path, aliases: [...new Set(aliases)], status: words(row[at('status')] ?? '') }]
  })
}

// The registered projects: one per folder (two rows of one folder share their aliases), retired and archived rows left out.
export function parseProjects(text: string, vault: string): Project[] {
  const out = new Map<string, Project>()
  for (const r of projectRows(text, vault)) {
    if (retired(r.status)) continue
    const key = r.path.toLowerCase()
    const seen = out.get(key)
    if (seen === undefined) out.set(key, { name: r.name, path: r.path, aliases: r.aliases })
    else seen.aliases = [...new Set([...seen.aliases, ...r.aliases])]
  }
  return [...out.values()]
}

// The whole registry: the rows of PROJECTS.md, plus the own entries (lean-projects.json) whose folder has no row at all.
export function registry(text: string | undefined, vault: string, own: readonly Project[]): Project[] {
  if (text === undefined) return [...own]
  const listed = new Set(projectRows(text, vault).map(r => r.path.toLowerCase()))
  return [...parseProjects(text, vault), ...own.filter(p => !listed.has(slash(p.path).toLowerCase()))]
}

// True when both texts register the same projects: names, folders, aliases and which rows are retired.
export function sameRegistry(before: string, after: string, vault: string): boolean {
  const mark = (text: string): string =>
    JSON.stringify(projectRows(text, vault).map(r => [r.path.toLowerCase(), retired(r.status), [...r.aliases].map(a => a.toLowerCase()).sort()].join('|')).sort())
  return mark(before) === mark(after)
}

// The Folder cell for a path: `root` for the vault, else relative to it when inside.
export function folderCell(path: string, vault: string): string {
  const p = slash(path)
  const v = slash(vault)
  if (p.toLowerCase() === v.toLowerCase()) return 'root'
  return `\`${p.toLowerCase().startsWith(`${v.toLowerCase()}/`) ? `${p.slice(v.length + 1)}/` : p}\``
}

const escaped = (v: string): string => v.replace(/[\r\n]+/g, ' ').replace(/\|/g, '\\|')

// A new row after the last one (a new table at the end when there is none). folder: a Folder cell (folderCell) or a path.
export function addProjectRow(text: string, row: { name: string; folder: string; status: string; aliases?: string[] }): string {
  const eol = text.includes('\r\n') ? '\r\n' : '\n'
  const folder = row.folder === 'root' || row.folder.includes('`') ? row.folder : `\`${row.folder}\``
  const known: Record<string, string> = { project: row.name, folder, status: row.status, aliases: (row.aliases ?? []).join(', ') }
  const t = table(text)
  const start = text === '' ? `# PROJECTS${eol}` : text.endsWith('\n') ? text : `${text}${eol}`
  if (t === undefined) return `${start}${eol}| Project | Folder | Status |${eol}|---|---|---|${eol}| ${['project', 'folder', 'status'].map(k => escaped(known[k] ?? '')).join(' | ')} |${eol}`
  const lines = [...t.lines]
  const last = lines[t.end - 1] ?? ''
  if (!last.endsWith('\n')) lines[t.end - 1] = `${last}${eol}`
  lines.splice(t.end, 0, `| ${t.head.map(h => escaped(known[h] ?? '')).join(' | ')} |${eol}`)
  return lines.join('')
}

// A cell more at the end of a table line.
function extend(line: string, cell: string): string {
  const text = bare(line)
  const trimmed = text.trimEnd()
  return `${trimmed.endsWith('|') ? trimmed : `${trimmed} |`}${cell}|${line.slice(text.length)}`
}

// The table lines that name a folder.
const rowsAt = (t: Table, vault: string, path: string): number[] => t.lines.flatMap((l, i) =>
  i >= t.header + 2 && i < t.end && folderOf(cells(l)[t.head.indexOf('folder')] ?? '', vault)?.toLowerCase() === slash(path).toLowerCase() ? [i] : [])

// Sets one cell of the line `at`, adding the column (headed `title`) when the table has none.
function setCell(t: Table, at: number, name: string, title: string, next: (old: string) => string): string {
  const lines = [...t.lines]
  let column = t.head.indexOf(name)
  if (column < 0) {
    column = t.head.length
    lines[t.header] = extend(lines[t.header] ?? '', ` ${title} `)
    lines[t.header + 1] = extend(lines[t.header + 1] ?? '', '---')
    for (let i = t.header + 2; i < t.end; i++) lines[i] = extend(lines[i] ?? '', ' ')
  }
  const line = lines[at] ?? ''
  const parts = bare(line).split(/(?<!\\)\|/)
  const index = column + (bare(line).trimStart().startsWith('|') ? 1 : 0)
  while (parts.length <= index + 1) parts.splice(parts.length - 1, 0, ' ')
  parts[index] = ` ${escaped(next(words(parts[index] ?? '')))} `
  lines[at] = `${parts.join('|')}${line.slice(bare(line).length)}`
  return lines.join('')
}

// Adds aliases to the row of a folder, and an Aliases column when the table has none. Aliases the row already gives are left.
export function addAliases(text: string, vault: string, path: string, aliases: readonly string[]): string {
  const t = table(text)
  const at = t === undefined ? undefined : rowsAt(t, vault, path)[0]
  if (t === undefined || at === undefined) return text
  const given = projectRows([t.lines[t.header], t.lines[t.header + 1], t.lines[at]].join(''), vault)[0]
  const have = new Set([given?.name ?? '', ...(given?.aliases ?? [])].map(a => a.toLowerCase()))
  const extra = aliases.filter(a => a.trim() !== '' && !have.has(a.toLowerCase()))
  return extra.length === 0 ? text : setCell(t, at, 'aliases', 'Aliases', old => [...old.split(',').map(a => a.trim()).filter(Boolean), ...extra].join(', '))
}

// Sets the Status of every row of a folder (a retired one is not registered), adding the column when the table has none.
export function setStatus(text: string, vault: string, path: string, status: string): string {
  const t = table(text)
  if (t === undefined) return text
  return rowsAt(t, vault, path).reduce((out, at) => {
    const now = table(out)
    return now === undefined ? out : setCell(now, at, 'status', 'Status', () => status)
  }, text)
}
