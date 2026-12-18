// lean-gate sessions: the newest session drafts, "<date><TAB><project><TAB><path>", newest first. Ported from bin/lean-gate
// cmd_sessions (4.0 P8). Reading a draft is the CLI's: it hands in what each one names.
import { awkNum, cutBytes, stripCr } from './shellbits.js'

// The project a draft names: what follows "Project: " on its first such line, '' when it has none.
export function projectOf(lines: Iterable<string>): string {
  for (const line of lines) if (line.startsWith('Project: ')) return stripCr(line.slice(9))
  return ''
}

// files sorted by name, oldest first (a draft's name starts with its date). A draft that cannot be read (project undefined) is
// passed over and not counted. count is read as awk reads a number, so "abc" asks for none.
export function newestDrafts(files: string[], count: string, here: boolean, current: string, project: (file: string) => string | undefined): string[] {
  const want = awkNum(count)
  const rows: string[] = []
  for (let i = files.length - 1; i >= 0 && rows.length < want; i--) {
    const file = files[i] ?? ''
    const named = project(file)
    if (named === undefined || (here && named !== current)) continue
    const base = file.replace(/.*\//, '').replace(/\.md$/, '')
    rows.push(`${cutBytes(base, 10)}\t${named}\t${file}`)
  }
  return rows
}
