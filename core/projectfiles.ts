// 4.0 P6 (D45 to D50): the pure parts of the files a project keeps for lean-gate: a template's tree and its manifest, the setup
// questions file, the card's shared and guard lines, and skill links by type. templates-cli.mjs and project-cli.mjs do the file
// work; this takes text, names and lists, so the tests need no folder.
import { globalGuards, type HookRef } from './health.js'
import { setFrontmatter } from './jobs.js'
import type { Question } from './project.js'
import { TYPE, parseVersion } from './templates.js'
import { writeFront } from './vault.js'

const hasControl = (s: string): boolean => [...s].some(c => c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127)
const oneLine = (s: string): string => s.replace(/\s+/g, ' ').trim()
const byName = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0)

// ---- Paths inside a tree

// Names Windows treats as devices, in any case and with any extension (`con.md` is `con`).
const DEVICE = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i
const isDevice = (segment: string): boolean => DEVICE.test(segment.split('.')[0] ?? '')

// A path that may be written inside a project: relative, forward slashes, no `..`, no drive or stream colon, no characters Windows
// refuses, and no name Windows reads as another one (a trailing dot or space, a device name). Fail closed: a name outside this is
// refused, not escaped.
export function safeRel(p: string): boolean {
  if (p === '' || p.length > 300 || hasControl(p) || /[\\:*?"<>|]/.test(p) || p.startsWith('/')) return false
  return p.split('/').every(s => s !== '' && s !== '.' && s !== '..' && s !== '__proto__' && !/[. ]$/.test(s) && !isDevice(s))
}

export type Entry = { name: string; kind: 'file' | 'dir' | 'other' }
export type Walk = { files: string[]; others: string[]; truncated: boolean; deeper: boolean }

// A bounded walk, shallow files first (one folder level at a time, names in code-unit order, so the answer never depends on the
// disk): at most maxFiles files, and folders at most maxDepth levels below the root (the root is level 0). `list` gives a folder's
// entries ('' is the root); a link or anything that is not a file or folder is `other` and is only named, never entered. A folder
// whose name skipDir refuses is not entered. truncated: the file limit was reached. deeper: a folder below the depth limit was left.
export function walkBounded(list: (dir: string) => Entry[], o: { maxFiles: number; maxDepth: number; skipDir: (name: string) => boolean }): Walk {
  const out: Walk = { files: [], others: [], truncated: false, deeper: false }
  let level = ['']
  for (let depth = 0; level.length > 0; depth++) {
    const next: string[] = []
    for (const dir of level) {
      for (const e of [...list(dir)].sort((a, b) => byName(a.name, b.name))) {
        const rel = dir === '' ? e.name : `${dir}/${e.name}`
        if (e.kind === 'other') out.others.push(rel)
        else if (e.kind === 'dir') {
          if (o.skipDir(e.name)) continue
          if (depth >= o.maxDepth) out.deeper = true
          else next.push(rel)
        } else if (out.files.length >= o.maxFiles) {
          out.truncated = true
          return out
        } else out.files.push(rel)
      }
    }
    level = next
  }
  return out
}

// ---- Templates (D49)

// One `key: value` of the leading frontmatter, read as text: `version: 1.0` must stay `1.0` (readFront would make it a number).
function rawFront(text: string, key: string): string | undefined {
  const src = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text
  const m = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(src)
  if (m === null) return undefined
  for (const line of (m[1] ?? '').split(/\r?\n/)) {
    const kv = /^([A-Za-z0-9_-]+):[ \t]*(.*?)[ \t]*$/.exec(line)
    if (kv?.[1] === key) return (kv[2] ?? '').replace(/^(["'])(.*)\1$/, '$2')
  }
  return undefined
}

// A template's TEMPLATE.md: `type` (the folder's own name) and `version` (major.minor), or why it is not usable.
export function templateMeta(text: string, folder: string): { type: string; version: string } | { problem: string } {
  const type = rawFront(text, 'type')
  const version = rawFront(text, 'version')
  if (type === undefined || version === undefined) return { problem: 'TEMPLATE.md needs type and version in its frontmatter' }
  if (!TYPE.test(type)) return { problem: `type ${type} is not lower-case letters, digits and dashes` }
  if (type !== folder) return { problem: `TEMPLATE.md says type ${type}, but the folder is ${folder}` }
  if (parseVersion(version) === undefined) return { problem: `version is major.minor, like 1.0 (found ${version})` }
  return { type, version }
}

export const MANIFEST = 'setup/template.json'
const HASH = /^[0-9a-f]{64}$/

// What a project got from its template: one fingerprint per file, as the template had it at that version. The next upgrade tells
// "the owner never changed this file" from it, since the old template's files are not kept anywhere else.
export function renderManifest(type: string, version: string, files: Record<string, string>): string {
  const sorted = Object.fromEntries(Object.entries(files).sort(([a], [b]) => byName(a, b)))
  return `${JSON.stringify({ template: `${type}@${version}`, files: sorted }, null, 2)}\n`
}

export function parseManifest(text: string | undefined): { type: string; version: string; files: Record<string, string> } | { problem: string } {
  if (text === undefined) return { problem: `no ${MANIFEST}` }
  let v: unknown
  try {
    v = JSON.parse(text)
  } catch {
    return { problem: `${MANIFEST} is not JSON` }
  }
  const bad = { problem: `${MANIFEST} is not what lean-gate writes` }
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return bad
  const { template, files } = v as Record<string, unknown>
  if (typeof template !== 'string' || typeof files !== 'object' || files === null || Array.isArray(files)) return bad
  const at = template.lastIndexOf('@')
  const type = template.slice(0, at)
  const version = template.slice(at + 1)
  const entries = Object.entries(files)
  if (at <= 0 || !TYPE.test(type) || parseVersion(version) === undefined || entries.length > 2000) return bad
  if (!entries.every(([rel, hash]) => safeRel(rel) && typeof hash === 'string' && HASH.test(hash))) return bad
  return { type, version, files: Object.fromEntries(entries as [string, string][]) }
}

// ---- Setup questions (D46): setup/questions.md, open ones `- [ ]`, answered ones ticked with `Answer: <text>`

export const QUESTIONS = 'setup/questions.md'
export type Item = { id: string; done: boolean; text: string; answer?: string }

const ITEM = /^([ \t]*)- \[([ xX])\] ([a-z][a-z0-9-]{0,30}): ?(.*?)\r?$/
const ANSWER = ' Answer: '
const INTRO = 'What setup still needs from you. Answer one with `lean-gate project answer <id> <answer>`, or write the answer after `Answer:` and tick the box. An answered question stays here, ticked.'

export function parseQuestions(text: string): Item[] {
  const out: Item[] = []
  for (const line of text.split('\n')) {
    const m = ITEM.exec(line)
    const id = m?.[3]
    if (m === null || id === undefined || out.some(i => i.id === id)) continue
    const body = m[4] ?? ''
    const at = body.lastIndexOf(ANSWER)
    out.push({ id, done: m[2] !== ' ', text: at < 0 ? body : body.slice(0, at), ...(at < 0 ? {} : { answer: body.slice(at + ANSWER.length) }) })
  }
  return out
}

// What was answered, by question id: the ticked items that carry an answer.
export const answersOf = (items: Item[]): Record<string, string> =>
  Object.fromEntries(items.filter(i => i.done && (i.answer ?? '').trim() !== '').map(i => [i.id, (i.answer ?? '').trim()]))

export const questionLine = (q: Question): string =>
  `- [ ] ${q.id}: ${oneLine(q.question)} Options: ${q.options.map((o, i) => `${oneLine(o.label)}${i === 0 ? ' (recommended)' : ''}`).join('; ')}`

// The frontmatter status follows the boxes (only in a file that already has one, so a hand-written file is not given a block).
function withStatus(text: string): string {
  if (rawFront(text, 'status') === undefined) return text
  return setFrontmatter(text, { status: parseQuestions(text).some(i => !i.done) ? 'open' : 'done' })
}

// The file with every question detection asks added: a new file when there is none, else the missing ones go at the end and every
// other byte stays (the ICM architect and the owner add questions of their own, and answers are never touched).
export function syncQuestions(existing: string | undefined, qs: Question[], project: string): string {
  if (existing === undefined) {
    const status = qs.length > 0 ? 'open' : 'done'
    return `${writeFront({ project: oneLine(project), status })}\n# Setup questions\n\n${INTRO}\n\n${qs.map(questionLine).join('\n')}${qs.length > 0 ? '\n' : ''}`
  }
  const have = new Set(parseQuestions(existing).map(i => i.id))
  const missing = qs.filter(q => !have.has(q.id))
  if (missing.length === 0) return existing
  const eol = existing.includes('\r\n') ? '\r\n' : '\n'
  const head = existing.endsWith('\n') || existing === '' ? existing : existing + eol
  return withStatus(`${head}${missing.map(q => questionLine(q) + eol).join('')}`)
}

// Ticks a question and records the answer on its line, replacing an earlier answer. Why not, in words, when it cannot.
export function answerQuestion(text: string, id: string, answer: string): { text: string } | { problem: string } {
  const a = answer.trim()
  if (a === '' || a.length > 200 || hasControl(a) || a.includes(ANSWER)) return { problem: 'an answer is one line of 1 to 200 characters' }
  const lines = text.split('\n')
  const k = lines.findIndex(l => ITEM.exec(l)?.[3] === id)
  const line = k < 0 ? undefined : lines.at(k)
  const m = line === undefined ? null : ITEM.exec(line)
  if (line === undefined || m === null) {
    const ids = parseQuestions(text).map(i => i.id)
    return { problem: `no question named ${id} (the questions are ${ids.length > 0 ? ids.join(', ') : 'none'})` }
  }
  const body = m[4] ?? ''
  const at = body.lastIndexOf(ANSWER)
  const next = `${m[1] ?? ''}- [x] ${id}: ${(at < 0 ? body : body.slice(0, at)).trimEnd()}${ANSWER}${a}${line.endsWith('\r') ? '\r' : ''}`
  return { text: withStatus(lines.map((l, i) => (i === k ? next : l)).join('\n')) }
}

// ---- The project card

// D50: the shared folders AGENTS.md lists, and whether each one exists in the vault's _lean/shared/. `vault` is the folder that
// holds _lean/ (undefined when none is found above the project).
export function sharedLines(listed: string[], vault: string | undefined, exists: (name: string) => boolean): string[] {
  if (listed.length === 0) return ['shared: none']
  const dir = (n: string) => `${vault ?? ''}/_lean/shared/${n}`
  return [
    `shared: ${listed.join(', ')} (listed in AGENTS.md)`,
    ...listed.map(n => (vault === undefined ? `  ${n}: cannot check (no _lean/ folder above this one)` : exists(n) ? `  ${n}: in the vault (${dir(n)})` : `  ${n}: missing from the vault (${dir(n)} does not exist)`)),
  ]
}

// D16: which project types an edit guard (a hook that checks code on every edit) is for. Not a guard: [].
const WORDPRESS = ['wordpress-plugin', 'wordpress-theme', 'wordpress-site']
export function guardTypes(command: string): string[] {
  const c = command.toLowerCase()
  if (c.includes('laravel')) return ['laravel-app']
  if (c.includes('node-guard')) return ['node-app']
  return /phpcs|php-guard|wp-guard|wordpress-guard/.test(c) ? WORDPRESS : []
}

// For a project of `type`: the guards already in its own settings.local.json (attached), the ones for its type that still sit in the
// global hooks (move: they run in every project), and the global ones for another type (elsewhere).
export function guardsFor(type: string, global: HookRef[], local: HookRef[]): { attached: HookRef[]; move: HookRef[]; elsewhere: HookRef[] } {
  const guard = (r: HookRef) => globalGuards([r]).length > 0
  const mine = (r: HookRef) => guardTypes(r.command).includes(type)
  return {
    attached: local.filter(r => guard(r) && mine(r)),
    move: global.filter(r => guard(r) && mine(r) && !local.some(l => l.command === r.command)),
    elsewhere: global.filter(r => guard(r) && !mine(r)),
  }
}

// The hooks entry for one guard, as it goes in a settings file.
export const hookJson = (r: HookRef): string => JSON.stringify({ hooks: { [r.event]: [{ matcher: r.matcher, hooks: [{ type: 'command', command: r.command }] }] } })

// ---- Skill links (D15)

// The skill set a project type uses, when it has one. Everything else lists no skill of a set.
export const skillSet = (type: string): 'wp' | undefined => (type.startsWith('wordpress') ? 'wp' : undefined)

// What stands at <project>/.claude/skills: nothing, a link to the parked set, a link elsewhere, a real folder or a file.
export function linkState(found: { kind: 'none' | 'link' | 'dir' | 'file'; same?: boolean }): 'missing' | 'linked' | 'other-link' | 'folder' | 'file' {
  if (found.kind === 'none') return 'missing'
  if (found.kind === 'link') return found.same === true ? 'linked' : 'other-link'
  return found.kind === 'dir' ? 'folder' : 'file'
}

// The line that keeps <project>/.claude/skills out of git, from the project's path below the repository top ('' for the top). A path
// with a character a gitignore pattern would read as a pattern gets none (undefined): that one is for the owner to write.
export function excludeLine(below: string): string | undefined {
  if (below !== '' && !/^[\p{L}\p{N}_./ -]+$/u.test(below)) return undefined
  return `/${below === '' ? '' : `${below.replace(/^\/+|\/+$/g, '')}/`}.claude/skills`
}

// The exclude file with `line` added, or undefined when it is already there. Every other byte stays.
export function withExclude(text: string | undefined, line: string): string | undefined {
  const old = text ?? ''
  if (old.split(/\r?\n/).some(l => l.trim() === line)) return undefined
  const eol = old.includes('\r\n') ? '\r\n' : '\n'
  return `${old}${old === '' || old.endsWith('\n') ? '' : eol}${line}${eol}`
}
