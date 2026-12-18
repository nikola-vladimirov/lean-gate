// 4.0 P8: `lean-gate cost [dir]`, ported from bin/lean-gate (cmd_cost). What a session pays before it does any work: the files
// Claude Code loads on its own, the session-start hook, the context of recent first replies, the skill listing, every doc with its
// flags (NEEDS TOC, STALE TOC, STATE FILE OVER 60 LINES), the lines two files share, and whether docs/ would ship.
import { Buffer } from 'node:buffer'
import { closeSync, openSync, readdirSync, readSync } from 'node:fs'
import { resolve } from 'node:path'
import { docRow, docsMayShip, duplicateLines, firstContext, skillBytes, skillGroups } from './dist/costs.js'
import { autoLoaded, byteCompare, countNewlines, die, findFiles, homeDir, isDir, isFile, localDate, printLines, readText, realPath, slash, slugOf, startBytes, stat, tok } from './shell-helpers.mjs'

// shortcut: a doc over 32 MB is listed but not read for the table and duplicate checks; no doc is that big.
const MAX_DOC = 32 * 1024 * 1024

const names = folder => {
  try {
    return readdirSync(folder).filter(name => !name.startsWith('.'))
  } catch {
    return []
  }
}

// The first line of a file that holds the text, read a block at a time (a transcript can be hundreds of MB and its first reply is
// near the top); undefined when none does. shortcut: a line over 64 MB is given up on.
function firstLineWith(file, needle) {
  let fd
  try {
    fd = openSync(file, 'r')
  } catch {
    return undefined
  }
  try {
    const block = Buffer.allocUnsafe(65536)
    let pending = ''
    for (let got = readSync(fd, block, 0, block.length, null); got > 0; got = readSync(fd, block, 0, block.length, null)) {
      pending += block.toString('latin1', 0, got)
      for (let end = pending.indexOf('\n'); end >= 0; end = pending.indexOf('\n')) {
        const line = pending.slice(0, end)
        if (line.includes(needle)) return line
        pending = pending.slice(end + 1)
      }
      if (pending.length > 64 * 1024 * 1024) return undefined
    }
    return pending.includes(needle) ? pending : undefined
  } catch {
    return undefined
  } finally {
    closeSync(fd)
  }
}

// ls -t | head: the newest transcripts of the folder, newest first.
function newestTranscripts(folder, count) {
  return names(folder)
    .filter(name => name.endsWith('.jsonl'))
    .map(name => ({ file: `${folder}/${name}`, time: stat(`${folder}/${name}`)?.mtimeMs ?? 0, name }))
    .sort((a, b) => b.time - a.time || byteCompare(a.name, b.name))
    .slice(0, count)
}

const shipFiles = dir => ({
  gitattributes: readText(`${dir}/.gitattributes`),
  npmignore: readText(`${dir}/.npmignore`),
  packageJson: readText(`${dir}/package.json`),
  style: readText(`${dir}/style.css`),
  phpPlugin: names(dir)
    .filter(name => name.endsWith('.php'))
    .sort(byteCompare)
    .find(name => (readText(`${dir}/${name}`) ?? '').includes('Plugin Name:')),
})

export async function runCost(args) {
  const dir = args[0] || '.'
  if (!isDir(dir)) die(`cost: ${dir} is not a folder`)
  const out = ['AUTO-LOADED every session (paid on every turn; ~tokens = bytes/4):']
  const auto = autoLoaded(dir)
  let sum = 0
  for (const file of auto) {
    sum += tok(file)
    out.push(`  ${String(tok(file)).padStart(6)}  ${file}`)
  }
  out.push(`  ${String(sum).padStart(6)}  total`, '')
  // The session-start hook is paid on every session: warn when its own text passes the 400-token budget (bytes / 4).
  // The lean-gate skill block it adds in project folders is the skill itself, so it is shown apart and never over budget.
  const start = startBytes(dir)
  if (start === undefined) {
    out.push('SESSION-START HOOK: not measured (the hook is a shell script and no bash was found to run it)')
  } else {
    const [hook, skill] = start
    out.push(`SESSION-START HOOK: about ${Math.floor(hook / 4)} tokens (${hook} bytes; budget 400 tokens)`)
    if (Math.floor(hook / 4) > 400) out.push('  over budget: shorten the hook text, or move detail into a file the hook names')
    if (skill !== 0) out.push(`  plus the lean-gate routing card: about ${Math.floor(skill / 4)} tokens (${skill} bytes; printed at session start in project folders)`)
  }
  out.push('  The whole session start, ponytail included, has a budget of 1500 tokens (D28): lean-gate tokens')
  // The rest of a session's start, measured from this folder's recent transcripts: context of each session's first reply.
  out.push('STARTUP BASELINE (context of the first reply, last 5 sessions here; the CLAUDE.md chain is a small part):')
  for (const { file, time } of newestTranscripts(`${homeDir()}/.claude/projects/${slugOf(resolve(dir))}`, 5)) {
    const line = firstLineWith(file, '"usage"')
    const context = line === undefined ? 0 : firstContext(line)
    if (context !== 0) out.push(`  ${String(context).padStart(6)}  ${localDate(time)}`)
  }
  out.push('  Skill listing, user scope + this folder (~tokens of name and description; each one loads in every session):')
  const skills = []
  for (const base of [`${homeDir()}/.claude/skills`, `${slash(resolve(dir))}/.claude/skills`]) {
    for (const folder of names(base)) {
      if (isFile(`${base}/${folder}/SKILL.md`)) skills.push({ folder, bytes: skillBytes(readText(`${base}/${folder}/SKILL.md`) ?? '') })
    }
  }
  out.push(...skillGroups(skills))
  out.push('  Cut it: move skills and MCP servers that only one project uses out of user scope (~/.claude/skills, ~/.claude.json) into that project.', '')
  out.push('DOCS (paid when read, then carried for the rest of the session):')
  const docs = findFiles(dir, name => name.endsWith('.md')).sort(byteCompare)
  const prefix = `${dir}/`
  for (const file of docs) {
    const size = stat(file)?.size ?? 0
    const rel = file.startsWith(prefix) ? file.slice(prefix.length) : file
    out.push(size > MAX_DOC ? docRow(rel, '', size, countNewlines(file) ?? 0) : docRow(rel, readText(file) ?? '', size))
  }
  // The same sentence in two files is paid twice and drifts apart. Archives repeat on purpose.
  const shared = [...new Set([...auto, ...docs.map(realPath)])].filter(file => !/archive/i.test(file))
  out.push(...duplicateLines(shared.map(path => ({ path, text: (stat(path)?.size ?? 0) > MAX_DOC ? '' : (readText(path) ?? '') }))))
  if (isDir(`${dir}/docs`)) {
    const why = docsMayShip(shipFiles(dir))
    if (why !== '') out.push('', `DOCS MAY SHIP: this project is ${why}, and docs/ (GLOSSARY.md, PLAN.md, state) would reach users. Exclude docs/ from the build (export-ignore, files or .npmignore), or move the shipped code into a subfolder.`)
  }
  printLines(out)
}
