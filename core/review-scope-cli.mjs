// 4.0 P8: `lean-gate review-scope [--full-done]`, ported from bin/lean-gate (cmd_review_scope). The code changed since the last
// release tag, whether a full review is due (a new major version, or 5 releases since the last full one), and the card codes the
// commits since the tag name. --full-done records the current tag as the last full review, one line per repository.
import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { cardCodes, dueLine, fullReviewBase, recordFullReview, tagsAfter } from './dist/reviewscope.js'
import { byteCompare, dataDir, die, git, printLines, readText, replaceFile, stat } from './shell-helpers.mjs'

const trimmed = text => text.replace(/\n+$/, '')
const linesOf = text => text.split('\n').filter(line => line !== '')

export async function runReviewScope(args) {
  const described = git(['describe', '--tags', '--abbrev=0'])
  if (described.missing) die('review-scope: git was not found')
  const last = trimmed(described.stdout)
  if (described.status !== 0 || last === '') die('review-scope: no release tag yet; give audit security a folder instead')
  // The tag as a commit id for git log and diff: a cloned repo's tag named like an option (--output=<path>) is never one.
  const commit = git(['rev-parse', '--verify', '-q', `refs/tags/${last}^{commit}`])
  if (commit.status !== 0) die(`review-scope: the tag ${last} does not name a commit`)
  const lastc = trimmed(commit.stdout)
  // One line per repository (top folder, tab, tag): one shared line let another project's release overwrite this one's.
  const fullFile = `${dataDir()}/last-full-review`
  const top = trimmed(git(['rev-parse', '--show-toplevel']).stdout)
  if (args[0] === '--full-done') {
    mkdirSync(dirname(fullFile), { recursive: true })
    for (let attempt = 0; attempt < 5; attempt++) {
      const before = stat(fullFile) ?? null
      if (replaceFile(fullFile, recordFullReview(readText(fullFile) ?? '', top, last), before)) break
    }
    printLines([`full review recorded at ${last}`])
    return
  }
  const base = fullReviewBase(readText(fullFile) ?? '', top)
  const exists = base !== '' && git(['rev-parse', '-q', '--verify', `refs/tags/${base}`]).status === 0
  // versionsort.suffix puts v1.0.0-beta.N before v1.0.0
  const sorted = linesOf(git(['-c', 'versionsort.suffix=-', 'tag', '--list', 'v*', '--sort=v:refname']).stdout)
  const out = [`Full review due: ${dueLine(base, exists, last, tagsAfter(sorted, base))}`]
  const cards = cardCodes(linesOf(git(['log', '--format=%s', `${lastc}..HEAD`]).stdout))
  if (cards !== '') out.push(`Cards in this release: ${cards}`)
  out.push(`Changed since ${last}:`)
  const changed = new Set([['diff', '--name-only', lastc, '--'], ['ls-files', '--others', '--exclude-standard']]
    // Every name from the top of the repo and as it is on disk (a letter beyond ASCII comes quoted otherwise).
    .flatMap(list => linesOf(git(['-c', 'core.quotepath=off', ...list], top).stdout)))
  printLines([...out, ...[...changed].sort(byteCompare).map(file => `  ${file}`)])
}
