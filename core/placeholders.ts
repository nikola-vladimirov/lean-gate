// 4.0 D45: a placeholder file is one whose first line is the needs-input mark; the owner still has to fill it. Pure.
export const PLACEHOLDER_MARK = '<!-- needs-input -->'

const withoutBom = (text: string) => (text.charCodeAt(0) === 0xfeff ? text.slice(1) : text)

export function isPlaceholder(text: string): boolean {
  return (withoutBom(text).split(/\r?\n/)[0] ?? '').trim().toLowerCase() === PLACEHOLDER_MARK
}

// What the Now pane and `lean-gate status` call it: the first heading after the mark, else the file name without .md.
export function placeholderTitle(path: string, text: string): string {
  const lines = withoutBom(text).split(/\r?\n/)
  for (const line of lines.slice(1)) {
    const m = /^#\s+(.*?)\s*$/.exec(line)
    if (m?.[1] !== undefined && m[1] !== '') return m[1]
  }
  const name = path.split(/[\\/]/).pop() ?? ''
  return name.endsWith('.md') ? name.slice(0, -3) : name
}

// The text once the owner has filled it: the mark line (and a BOM) gone, every other byte kept.
export function fillPlaceholder(text: string): string {
  if (!isPlaceholder(text)) return text
  const s = withoutBom(text)
  const nl = /\r?\n/.exec(s)
  return nl === null ? '' : s.slice(nl.index + nl[0].length)
}
