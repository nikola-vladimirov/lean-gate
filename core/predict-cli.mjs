// 4.0 P8 batch 4: `lean-gate map predict <file>`, ported from bin/lean-gate (cmd_predict). The files that changed in the same commits as
// a file over the last 10 commits, each with its outline (the map command's own outline, core/outline.ts).
import { Buffer } from 'node:buffer'
import { readFileSync, realpathSync, statSync } from 'node:fs'
import { basename, dirname, join, relative, resolve } from 'node:path'
import { execFileSync } from 'node:child_process'
import { extOf, outline } from './dist/outline.js'
import { credentialsFolderOf } from './shell-helpers.mjs'

const slash = p => p.replace(/\\/g, '/')
const git = (cwd, args) => {
  try {
    return execFileSync('git', ['-C', cwd, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 64 * 1024 * 1024, timeout: 30000, windowsHide: true })
  } catch {
    return undefined
  }
}
const isFile = p => {
  try {
    return statSync(p).isFile()
  } catch {
    return false
  }
}
// `wc -l`: the newlines in a file.
const newlines = file => readFileSync(file).reduce((n, byte) => n + (byte === 10 ? 1 : 0), 0)
const outlineOf = file => {
  const text = readFileSync(file, 'utf8')
  return outline(text, extOf(basename(file), text.split('\n', 1)[0] ?? ''))
}

// Files committed together with `rel`, over the last 10 commits: "count<TAB>file", the most first, at most 5. Ties go by name,
// last first, as `sort -rn` orders whole lines.
export function coChanged(log, rel) {
  const counts = new Map()
  let files = new Set()
  let has = false
  const flush = () => {
    if (has) for (const f of files) if (f !== rel && f !== '') counts.set(f, (counts.get(f) ?? 0) + 1)
    files = new Set()
    has = false
  }
  for (const line of log.split('\n')) {
    if (line === '@@') flush()
    else if (line.trim() !== '') {
      files.add(line)
      if (line === rel) has = true
    }
  }
  flush()
  return [...counts].map(([file, n]) => `${n}\t${file}`).sort((a, b) => Number.parseInt(b, 10) - Number.parseInt(a, 10) || Buffer.from(b).compare(Buffer.from(a))).slice(0, 5)
}

export function runPredict(args) {
  const target = args[0] ?? ''
  if (!isFile(target)) {
    console.error(`lean-gate: map predict: ${target} not found`)
    process.exitCode = 1
    return
  }
  const out = [`${target}: ${newlines(target)} lines`, ...outlineOf(target)]
  const dir = realpathSync.native(dirname(resolve(target)))
  const abs = join(dir, basename(target))
  const toplevel = git(dir, ['rev-parse', '--show-toplevel'])?.trim()
  if (!toplevel) {
    console.log([...out, '(not in a git repository: no history to predict from)'].join('\n'))
    return
  }
  const top = realpathSync.native(toplevel)
  const rel = slash(relative(top, abs))
  // quotePath off: git prints a name with letters beyond ASCII as written, so it matches the file on disk.
  const co = coChanged(git(top, ['-c', 'core.quotePath=false', 'log', '-n', '10', '--name-only', '--format=tformat:@@']) ?? '', rel)
  if (co.length === 0) {
    console.log([...out, `no other file changed with ${rel} in the last 10 commits`].join('\n'))
    return
  }
  out.push(`CHANGED WITH ${rel} in the last 10 commits (commits, file):`, ...co.map(l => `  ${l}`))
  for (const line of co) {
    const p = line.slice(line.indexOf('\t') + 1)
    const file = join(top, p)
    if (credentialsFolderOf(p, top) !== undefined || !isFile(file)) continue
    out.push('', `--- ${p} (${newlines(file)} lines)`, ...outlineOf(file))
  }
  console.log(out.join('\n'))
}
