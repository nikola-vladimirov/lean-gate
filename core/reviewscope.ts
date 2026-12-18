// lean-gate review-scope: the files changed since the last release tag, whether a full review is due, and the card codes the
// commits since the tag name. Ported from bin/lean-gate cmd_review_scope (4.0 P8). The git calls and the file are the CLI's.
import { byteCompare, compareDigits, records } from './shellbits.js'

// Card codes (CM12, EN8) that start a commit subject, once each, sorted by prefix then number. A code glued to more letters or
// digits (EN11x) is not one.
export function cardCodes(subjects: string[]): string {
  const seen = new Set<string>()
  const cards: { prefix: string; digits: string }[] = []
  for (const subject of subjects) {
    const found = /^([A-Z][A-Z][A-Z]?[A-Z]?)([0-9]+)/.exec(subject)
    if (found?.[1] === undefined || found[2] === undefined) continue
    if (/[A-Za-z0-9_]/.test(subject.charAt(found[0].length))) continue
    // sort -u: the first of the codes that are the same number (EN8 and EN08) stays.
    const id = `${found[1]} ${found[2].replace(/^0+(?=\d)/, '')}`
    if (seen.has(id)) continue
    seen.add(id)
    cards.push({ prefix: found[1], digits: found[2] })
  }
  cards.sort((a, b) => byteCompare(a.prefix, b.prefix) || compareDigits(a.digits, b.digits))
  return cards.map(card => `${card.prefix}${card.digits}`).join(' ')
}

// The tag of this repository's last full review. The file has one "<repository top><TAB><tag>" line per repository; a file from
// before 1.1.0 holds one bare tag, used when no line names this repository.
export function fullReviewBase(file: string, top: string): string {
  let named = ''
  let bare = ''
  for (const line of records(file)) {
    const fields = line.split('\t')
    if (fields.length > 1 && fields[0] === top) named = fields[1] ?? ''
    if (line !== '' && fields.length === 1 && bare === '') bare = line
  }
  return named !== '' ? named : bare
}

// The file after "--full-done": the other repositories' lines stay, this one's is replaced.
export function recordFullReview(file: string, top: string, tag: string): string {
  const others = records(file).filter(line => line.split('\t').length > 1 && line.split('\t')[0] !== top)
  return [...others, `${top}\t${tag}`].map(line => `${line}\n`).join('')
}

// Whether a full review is due: a new major version, or 5 releases since the last one. tagsAfter is how many v* tags sort
// after the recorded one.
export function dueLine(base: string, baseExists: boolean, last: string, tagsAfter: number): string {
  if (base === '' || !baseExists) return 'yes: no full review recorded yet'
  if (base.split('.')[0] !== last.split('.')[0]) return `yes: a new major version since ${base}`
  return tagsAfter >= 5 ? `yes: ${tagsAfter} releases since the full review at ${base}` : `no: ${tagsAfter} release(s) since the full review at ${base}`
}

// How many tags come after base in the version-sorted list.
export function tagsAfter(sorted: string[], base: string): number {
  const at = sorted.indexOf(base)
  return at < 0 ? 0 : sorted.length - at - 1
}
