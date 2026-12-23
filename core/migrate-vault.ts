// 5.0 F2 (E6, E7): moving into the vault, worked out without touching a file: lean-gate.json's keys into the `_lean/` settings
// files, old rule files into RULES.md, lean-projects.json into PROJECTS.md, and the vault named in lean-gate.json. Pure:
// vault-cli.mjs reads the files and prints the plan; applyVault and undoVault write through the small interface they are given.
/* eslint-disable security/detect-object-injection -- security-ok: names of the settings files, rule ids and keys of the owner's own files */

import { DOTTED, LEAN_FILES, editFront, emptyLeanFile, readFront, readLean } from './leanfile.js'
import { registryList } from './project.js'
import { addAliases, addProjectRow, folderCell, projectRows, registry, type Project } from './projectsmd.js'
import { DEFAULT_LEVELS, LEVEL_WORD, RETIRED_RULES, parseLayer, ruleSections, secretKind } from './rules.js'
import { LEAN_DIR } from './vault.js'

// The rules that stop by default (contract section 6). Stop me on any other rule becomes Remind me in the move.
export const HARD_STOPS: readonly string[] = Object.entries(DEFAULT_LEVELS).filter(([, level]) => level === 'block').map(([id]) => id)
// Settings of the retired view in the Claude app: nothing reads them.
const DROPPED_KEYS = ['panel', 'panel_start']
// The files a vault with no settings file gets from the move (browser.md is made when a site is first allowed).
const STARTERS = ['careful.md', 'who-does-what.md', 'guardrails.md', 'general.md']

export type Sources = {
  vault: string // the folder that gets _lean/, RULES.md and PROJECTS.md
  claudeDir: string
  json?: string // lean-gate.json
  projectsJson?: string // lean-projects.json
  leanThere: boolean // _lean/ is there already
  lean: Record<string, string> // the _lean/ settings files there are, by name
  leanRules: Record<string, string> // _lean/rules/*.md
  globalRules: Record<string, string> // lean-gate/rules/*.md of the Claude folder
  rulesLeft: string[] // the other files under lean-gate/rules, which stay there
  rules?: string // RULES.md
  projects?: string // PROJECTS.md
  memoryDir: string
  notes: Record<string, string> // the files of memoryDir that are not in _lean/notes yet, by path
  missing: (path: string) => boolean // a project folder that is gone
}

// before undefined: a new file. after undefined: the file is moved into the backup. from: a copy of that file.
export type Change = { path: string; before?: string; after?: string; from?: string }
export type Plan = { error?: string; changes: Change[]; words: string[]; before: Project[]; after: Project[] }

type Obj = Record<string, unknown>
type Say = (line: string) => void
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v)
const parseObject = (text: string): Obj | undefined => {
  try {
    const v: unknown = JSON.parse(text.replace(/^\uFEFF/, ''))
    return isObj(v) ? v : undefined
  } catch {
    return undefined
  }
}

// lean-projects.json's usable entries, as the gate reads them.
function entries(text: string | undefined): Project[] | undefined {
  return registryList(text)?.flatMap(o => (isObj(o) && typeof o.name === 'string' && typeof o.path === 'string' && o.name !== '' && o.path !== ''
    ? [{ name: o.name, path: o.path.replace(/\\/g, '/').replace(/(.)\/+$/, '$1'), aliases: Array.isArray(o.aliases) ? o.aliases.filter((a): a is string => typeof a === 'string') : [] }]
    : []))
}

// ---- Settings

// A rules map with Stop me on other rules than the hard stops turned to Remind me and rules that are gone left out; undefined
// when nothing changes.
function calmed(rules: Obj, where: string, say: Say): Obj | undefined {
  let changed = false
  const out: [string, unknown][] = []
  for (const [id, level] of Object.entries(rules)) {
    if (RETIRED_RULES.includes(id)) {
      say(`the rule ${id} is gone: its setting ${where} is dropped`)
      changed = true
    } else if (level === 'block' && !HARD_STOPS.includes(id)) {
      say(`rule ${id} ${where}: ${LEVEL_WORD.block} becomes ${LEVEL_WORD.warn}`)
      out.push([id, 'warn'])
      changed = true
    } else out.push([id, level])
  }
  return changed ? Object.fromEntries(out) : undefined
}

// The levels in the settings files: the rules of guardrails.md and those of the modes in careful.md.
function calmFile(name: string, text: string, say: Say): string {
  const front = readFront(text).front
  if (name === 'guardrails.md') {
    const flat = Object.entries(front).filter(([k]) => k.startsWith('rules.')).map(([k, v]): [string, unknown] => [k.slice(6), v])
    const next = calmed({ ...(isObj(front.rules) ? front.rules : {}), ...Object.fromEntries(flat) }, 'in _lean/guardrails.md', say)
    for (const r of Array.isArray(front.custom_rules) ? front.custom_rules : []) if (isObj(r) && r.level === 'block') say(`your own rule ${String(r.id)} stays at ${LEVEL_WORD.block}`)
    return next === undefined ? text : editFront(text, { rules: next })
  }
  if (name !== 'careful.md' || !isObj(front.modes)) return text
  let changed = false
  const modes = Object.entries(front.modes).map(([mode, def]): [string, unknown] => {
    const next = isObj(def) && isObj(def.rules) ? calmed(def.rules, `of the mode ${mode}`, say) : undefined
    if (next === undefined) return [mode, def]
    changed = true
    return [mode, { ...(def as Obj), rules: next }]
  })
  return changed ? editFront(text, { modes: Object.fromEntries(modes) }) : text
}

// 5.0 E15: helpers.ponytail is ponytail.level now. An old false becomes off unless a level is set, and the old key goes. A map
// that general.md sets wins whole over lean-gate.json's, so that is the one read.
function newPonytail(json: Obj, general: string | undefined, say: Say): { json: Obj; general: string | undefined } {
  const front = general === undefined ? {} : readFront(general).front
  const helpers = isObj(json.helpers) ? json.helpers : {}
  const mdHelpers = isObj(front.helpers) ? front.helpers : {}
  const inJson = 'ponytail' in helpers
  const inMd = 'helpers.ponytail' in front || 'ponytail' in mdHelpers
  if (!inJson && !inMd) return { json, general }
  const value = (map: string, name: string): unknown => {
    const mine = front[map]
    if (mine === undefined && !Object.keys(front).some(f => f.startsWith(`${map}.`))) {
      const theirs = json[map]
      return isObj(theirs) ? theirs[name] : undefined
    }
    return front[`${map}.${name}`] ?? (isObj(mine) ? mine[name] : undefined)
  }
  let text = general
  let next = json
  const off = value('helpers', 'ponytail') === false && (value('ponytail', 'level') ?? '') === ''
  if (off) text = editFront(text ?? emptyLeanFile('general.md'), { 'ponytail.level': 'off' })
  say(off ? 'helpers.ponytail: false becomes ponytail.level: off' : 'the old key helpers.ponytail is dropped: ponytail.level holds the level now (full unless set)')
  if (inMd && text !== undefined) {
    if ('helpers.ponytail' in front) text = editFront(text, { 'helpers.ponytail': undefined })
    if ('ponytail' in mdHelpers) text = editFront(text, { helpers: Object.fromEntries(Object.entries(mdHelpers).filter(([k]) => k !== 'ponytail')) })
  }
  if (inJson) {
    const rest = Object.fromEntries(Object.entries(helpers).filter(([k]) => k !== 'ponytail'))
    next = { ...json, helpers: rest }
    if (Object.keys(rest).length === 0) delete next.helpers
  }
  // A ponytail map without a level in lean-gate.json would write over the off.
  if (off && next.ponytail !== undefined) {
    next = { ...next }
    delete next.ponytail
  }
  return { json: next, general: text }
}

function moveSettings(json: Obj, lean: Record<string, string>, say: Say): { json: Obj; lean: Record<string, string> } {
  const old = newPonytail(json, lean['general.md'], say)
  const kept: Obj = { ...old.json }
  const texts: Record<string, string> = { ...lean, ...(old.general === undefined ? {} : { 'general.md': old.general }) }
  for (const key of DROPPED_KEYS) {
    if (!(key in kept)) continue
    delete kept[key]
    say('old window settings are dropped from lean-gate.json: nothing reads them any more')
  }
  for (const [name, file] of Object.entries(LEAN_FILES)) {
    // What the md set before this move: its maps win whole, the old helpers.ponytail included.
    const front = lean[name] === undefined ? {} : readFront(lean[name]).front
    const adds: Obj = {}
    for (const key of file.keys) {
      if (!(key in kept)) continue
      const value = kept[key]
      delete kept[key]
      if (Object.keys(front).some(f => f === key || f.startsWith(`${key}.`))) say(`${key}: _lean/${name} already sets it, so the copy in lean-gate.json goes`)
      else if (DOTTED.has(key) && isObj(value)) for (const [sub, v] of Object.entries(value)) adds[`${key}.${sub}`] = v
      else adds[key] = value
      // An empty value is not set, in the old file and in the new one.
      if (value === '' || (isObj(value) && Object.keys(value).length === 0)) say(`${key} is empty in lean-gate.json, which means not set: it stays so`)
    }
    if (Object.keys(adds).length > 0) texts[name] = editFront(texts[name] ?? emptyLeanFile(name), adds)
  }
  for (const [name, text] of Object.entries(texts)) texts[name] = calmFile(name, text, say)
  return { json: kept, lean: texts }
}

// ---- Rules

// The rule lines of a file: list lines at the start of a line, outside fenced code.
function ruleLines(text: string): string[] {
  let fenced = false
  return text.replace(/\r/g, '').split('\n').filter(line => {
    if (/^\s*(```|~~~)/.test(line)) fenced = !fenced
    return !fenced && /^[-*]\s+\S/.test(line)
  })
}
const sameRule = (line: string): string => JSON.stringify(parseLayer(line, 'x', 'global').rules[0] ?? line.trim())

// Stop me in a rule's tag, for a rule that is not a hard stop, becomes Remind me. Fenced code is left alone.
function calmTags(text: string, where: string, say: Say): string {
  let fenced = false
  return text.split(/(?<=\n)/).map(line => {
    if (/^\s*(```|~~~)/.test(line)) fenced = !fenced
    if (fenced) return line
    return line.replace(/\[gate:\s*([a-z0-9][a-z0-9-]{0,60})\s*,\s*block\s*\]/gi, (all, id: string) => {
      if (HARD_STOPS.includes(id.toLowerCase()) || RETIRED_RULES.includes(id.toLowerCase())) return all
      say(`rule ${id} ${where}: ${LEVEL_WORD.block} becomes ${LEVEL_WORD.warn}`)
      return `[gate: ${id}, warn]`
    })
  }).join('')
}

// A heading and its lines at the end of RULES.md.
function atEnd(text: string, block: string[], eol: string): string {
  const base = text === '' ? `# Rules${eol}` : text.endsWith('\n') ? text : `${text}${eol}`
  return `${base}${eol}${block.join(eol)}${eol}`
}

// Lines at the end of the `## For <type>` part, which is made when the file has none.
function underType(text: string, type: string, lines: string[], eol: string): string {
  const parts = text.split(/(?<=\n)/)
  let fenced = false
  let start = -1
  let end = parts.length
  for (let i = 0; i < parts.length; i++) {
    const line = (parts[i] ?? '').replace(/\r?\n$/, '')
    if (/^\s*(```|~~~)/.test(line)) fenced = !fenced
    const heading = fenced ? null : /^#{1,2}\s+(.+)$/.exec(line)
    if (heading === null) continue
    if (start >= 0) {
      end = i
      break
    }
    if ((heading[1] ?? '').replace(/[\s#]+$/, '').replace(/\s+/g, ' ').toLowerCase() === `for ${type}`) start = i
  }
  if (start < 0) return atEnd(text, [`## For ${type}`, '', ...lines], eol)
  while (end > start + 1 && (parts[end - 1] ?? '').trim() === '') end--
  const last = parts[end - 1] ?? ''
  if (!last.endsWith('\n')) parts[end - 1] = `${last}${eol}`
  parts.splice(end, 0, ...lines.map(l => `${l}${eol}`))
  return parts.join('')
}

// The type a `_lean/rules/` file is for; global.md and other names count for every project.
const typeOfFile = (name: string): string | undefined => (name.toLowerCase() === 'global.md' ? undefined : /^([a-z][a-z0-9-]{0,40})\.md$/i.exec(name)?.[1]?.toLowerCase())

// RULES.md with the lines it lacks from the old rule files, which then move into the backup.
function moveRules(s: Sources, say: Say): { rules: string | undefined; moved: Change[] } {
  const files = [
    ...Object.entries(s.globalRules).map(([n, text]) => ({ path: `${s.claudeDir}/lean-gate/rules/${n}`, type: undefined as string | undefined, text })),
    ...Object.entries(s.leanRules).map(([n, text]) => ({ path: `${s.vault}/${LEAN_DIR}/rules/${n}`, type: typeOfFile(n), text })),
  ].sort((a, b) => Number(a.type !== undefined) - Number(b.type !== undefined))
  const old = s.rules === undefined ? undefined : calmTags(s.rules, 'in RULES.md', say)
  const { common, types } = ruleSections(old ?? '')
  const have = new Set(ruleLines(common).map(sameRule))
  const haveType: Record<string, Set<string>> = {}
  const addCommon: string[] = []
  const addType: Record<string, string[]> = {}
  for (const f of files) {
    const lines = ruleLines(f.text)
    if (lines.length === 0) say(`${f.path} holds no rule line: nothing of it goes into RULES.md`)
    for (const raw of lines) {
      const line = calmTags(raw, `from ${f.path}`, say)
      const seen = f.type === undefined ? have : (haveType[f.type] ??= new Set([...have, ...ruleLines(types[f.type] ?? '').map(sameRule)]))
      if (seen.has(sameRule(line))) continue
      seen.add(sameRule(line))
      if (f.type === undefined) addCommon.push(line)
      else (addType[f.type] ??= []).push(line)
    }
  }
  let rules = old
  const eol = (old ?? '').includes('\r\n') ? '\r\n' : '\n'
  for (const [type, lines] of Object.entries(addType)) rules = underType(rules ?? '', type, lines, eol)
  if (addCommon.length > 0) rules = atEnd(rules ?? '', ['## Moved from lean-gate', '', ...addCommon], eol)
  // A link to the old rules folder (a vault shortcut, say) shows nothing once its rule files are gone. Own packs are rule files.
  const left = s.rulesLeft
  if (Object.keys(s.globalRules).length > 0 && !left.some(f => /\.md$/i.test(f))) {
    say(`${s.claudeDir}/lean-gate/rules holds no rule file after the move: a link to that folder will point to ${left.length === 0 ? 'an empty folder' : `a folder without rules (${left.length} other files stay)`}`)
  }
  return { rules, moved: files.map(f => ({ path: f.path, before: f.text })) }
}

// ---- Projects

// PROJECTS.md with a row for each registered folder that has none, and the old names kept as aliases.
function moveProjects(s: Sources, own: readonly Project[], say: Say): string | undefined {
  let text = s.projects
  for (const p of own) {
    const rows = projectRows(text ?? '', s.vault).filter(r => r.path.toLowerCase() === p.path.toLowerCase())
    if (rows.length > 0 && rows.every(r => /^(retired|archived)/i.test(r.status))) continue
    if (rows.length === 0) {
      const gone = s.missing(p.path)
      if (gone) say(`${p.path} is registered but the folder is gone: its row says "missing folder" (delete the row if you do not need it)`)
      text = addProjectRow(text ?? '', { name: p.name, folder: folderCell(p.path, s.vault), status: gone ? 'missing folder' : 'active' })
    }
    text = addAliases(text ?? '', s.vault, p.path, [p.name, ...p.aliases])
  }
  return text
}

// ---- The plan

export function planVault(s: Sources): Plan {
  const fail = (error: string): Plan => ({ error, changes: [], words: [], before: [], after: [] })
  const json = parseObject(s.json ?? '{}')
  if (json === undefined) return fail('lean-gate.json is not a JSON object: fix it by hand first')
  const own = entries(s.projectsJson)
  if (own === undefined) return fail('lean-projects.json is not a JSON list: fix it by hand first')
  const words: string[] = []
  const say: Say = line => void (words.includes(line) || words.push(line))
  let settings: { json: Obj; lean: Record<string, string> }
  try {
    settings = moveSettings(json, s.lean, say)
  } catch (error) {
    return fail(`a file in _lean/ has a broken settings block, fix it by hand first: ${(error as Error).message}`)
  }
  const { rules, moved } = moveRules(s, say)
  const projects = moveProjects(s, own, say)
  // Registered today: the folders lean-projects.json holds. After the move: the rows of PROJECTS.md.
  const before = [...new Map(own.map(p => [p.path.toLowerCase(), p])).values()]
  const after = registry(projects, s.vault, [])
  const holds = (list: readonly Project[], p: Project) => list.some(x => x.path.toLowerCase() === p.path.toLowerCase())
  for (const p of before) if (!holds(after, p)) say(`${p.name} (${p.path}) is no longer registered: its row in PROJECTS.md says retired`)
  if (s.projectsJson !== undefined) for (const p of after) if (!holds(before, p)) say(`${p.name} (${p.path}) is registered from now on, because PROJECTS.md lists it: lean-gate's session rules apply to work in it`)

  const writes: Change[] = []
  const write = (path: string, was: string | undefined, now: string | undefined) => {
    if (now !== undefined && now !== was) writes.push({ path, ...(was === undefined ? {} : { before: was }), after: now })
  }
  for (const [name, text] of Object.entries(settings.lean)) write(`${s.vault}/${LEAN_DIR}/${name}`, s.lean[name], text)
  write(`${s.vault}/RULES.md`, s.rules, rules)
  write(`${s.vault}/PROJECTS.md`, s.projects, projects)
  for (const [rel, text] of Object.entries(s.notes)) writes.push({ path: `${s.vault}/${LEAN_DIR}/notes/${rel}`, after: text, from: `${s.memoryDir}/${rel}` })
  // A vault with no settings file gets the starter files, which set nothing: without _lean/ the moved PROJECTS.md and RULES.md
  // would not be read, and Settings could not write.
  if (Object.keys(s.lean).length === 0) {
    if (writes.length === 0 && moved.length === 0 && s.projectsJson === undefined) say('starts settings in this vault: nothing needs moving, so _lean/ gets four settings files that set nothing yet')
    for (const name of STARTERS) if (settings.lean[name] === undefined) writes.push({ path: `${s.vault}/${LEAN_DIR}/${name}`, after: emptyLeanFile(name) })
  }
  // The vault is named only when it will hold _lean/, else the pointer would not count.
  const lean = s.leanThere || writes.some(c => c.path.startsWith(`${s.vault}/${LEAN_DIR}/`))
  if (lean && settings.json.vault !== s.vault) {
    settings.json.vault = s.vault
    say(`lean-gate.json names this vault${typeof json.vault === 'string' ? ` instead of ${json.vault}` : ''}, so folders outside it (worktrees, say) find its settings, requests and notes`)
  }
  if (JSON.stringify(settings.json) !== JSON.stringify(json)) writes.push({ path: `${s.claudeDir}/lean-gate.json`, ...(s.json === undefined ? {} : { before: s.json }), after: `${JSON.stringify(settings.json, null, 2)}\n` })
  const stays = Object.keys(settings.json).filter(k => k !== 'vault')
  if (stays.length > 0) say(`stays in lean-gate.json: ${stays.join(', ')}`)
  for (const p of readLean(settings.lean, {}).problems) say(`lean-gate will report ${LEAN_DIR}/${p.file} line ${p.line}: ${p.message}`)
  const moves = [...moved, ...(s.projectsJson === undefined ? [] : [{ path: `${s.claudeDir}/lean-projects.json`, before: s.projectsJson }])]
  return { changes: [...writes, ...moves], words, before, after }
}

// ---- The plan in words

// The lines taken out (-) and put in (+), by the longest run of lines both texts share.
function diff(before: string, after: string): string[] {
  const lines = (t: string) => (t === '' ? [] : t.replace(/\r/g, '').replace(/\n$/, '').split('\n'))
  const a = lines(before)
  const b = lines(after)
  const common = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0))
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) (common[i] as number[])[j] = a[i] === b[j] ? 1 + (common[i + 1]?.[j + 1] ?? 0) : Math.max(common[i + 1]?.[j] ?? 0, common[i]?.[j + 1] ?? 0)
  }
  const out: string[] = []
  let i = 0
  let j = 0
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && a[i] === b[j]) {
      i++
      j++
    } else if (i < a.length && (j >= b.length || (common[i + 1]?.[j] ?? 0) >= (common[i]?.[j + 1] ?? 0))) out.push(`- ${a[i++]}`)
    else out.push(`+ ${b[j++]}`)
  }
  return out
}

const shown = (line: string): string => (secretKind(line) === undefined ? line : `${line.slice(0, 1)} (a line that looks like it holds a secret is not shown)`)

// What a change takes out, to show: lean-gate.json without the old window settings, which the words name in one line.
function shownBefore(c: Change): string {
  const was = c.path.endsWith('/lean-gate.json') && c.before !== undefined ? parseObject(c.before) : undefined
  if (was === undefined || !DROPPED_KEYS.some(k => k in was)) return c.before ?? ''
  return JSON.stringify(Object.fromEntries(Object.entries(was).filter(([k]) => !DROPPED_KEYS.includes(k))), null, 2)
}

// Every file the plan writes or moves, and every line it takes out or puts in, then the changes in plain words.
export function planLines(plan: Plan): string[] {
  const out: string[] = []
  for (const c of plan.changes) {
    if (c.after === undefined) out.push(`${c.path}: moved into the backup`)
    else if (c.from !== undefined) out.push(`${c.path}: a copy of ${c.from}`)
    else out.push(`${c.path}: ${c.before === undefined ? 'a new file' : 'changed'}`, ...diff(shownBefore(c), c.after).map(l => `  ${shown(l)}`))
  }
  if (plan.words.length > 0) out.push('', 'what changes, in plain words:', ...plan.words.map(w => `  ${shown(w)}`))
  out.push('', `registered projects: ${plan.before.length} now, ${plan.after.length} after the move`)
  return out
}

// ---- Reading, doing and undoing

// The files the move reads and writes. files: every file under a folder, as paths from it ([] when there is none). write leaves
// the old file or the new one, never half; copy and move keep every byte; nothing is removed but an empty folder the move made.
export type Io = {
  read(path: string): string | undefined
  files(dir: string): string[]
  isDir(path: string): boolean
  write(path: string, text: string): void
  copy(from: string, to: string): void
  move(from: string, to: string): void
  removeEmptyDir(path: string): void
}

// memoryDir: where the memory command keeps notes when no vault has them (~/.claude/lean-gate/memory by default).
export function readSources(io: Io, vault: string, claudeDir: string, memoryDir = `${claudeDir}/lean-gate/memory`): Sources {
  const lean = `${vault}/${LEAN_DIR}`
  // Every *.md right in a folder, by name.
  const markdown = (dir: string) => Object.fromEntries(io.files(dir).filter(n => !n.includes('/') && /\.md$/i.test(n)).sort().flatMap(n => {
    const text = io.read(`${dir}/${n}`)
    return text === undefined ? [] : [[n, text]]
  }))
  const some = (key: keyof Sources, path: string) => {
    const text = io.read(path)
    return text === undefined ? {} : { [key]: text }
  }
  const rulesDir = `${claudeDir}/lean-gate/rules`
  const globalRules = markdown(rulesDir)
  return {
    vault,
    claudeDir,
    memoryDir,
    rulesLeft: io.files(rulesDir).filter(n => !(n in globalRules)),
    ...some('json', `${claudeDir}/lean-gate.json`),
    ...some('projectsJson', `${claudeDir}/lean-projects.json`),
    leanThere: io.isDir(lean),
    lean: Object.fromEntries(Object.keys(LEAN_FILES).flatMap(n => {
      const text = io.read(`${lean}/${n}`)
      return text === undefined ? [] : [[n, text]]
    })),
    leanRules: markdown(`${lean}/rules`),
    globalRules,
    ...some('rules', `${vault}/RULES.md`),
    ...some('projects', `${vault}/PROJECTS.md`),
    // Only the notes _lean/notes lacks: a note changed there is never replaced by the older one.
    notes: Object.fromEntries(io.files(memoryDir).sort().filter(n => io.read(`${lean}/notes/${n}`) === undefined).map(n => [n, io.read(`${memoryDir}/${n}`) ?? ''])),
    missing: path => !io.isDir(path),
  }
}
export type Manifest = { vault: string; made: string[]; files: { path: string; saved: string | null }[] }

const parent = (p: string): string => p.slice(0, Math.max(p.lastIndexOf('/'), 0))

// Backs every file up in dir, lists them in a manifest, then does the changes in the plan's order.
export function applyVault(io: Io, vault: string, dir: string, changes: readonly Change[]): void {
  const made = new Set<string>()
  for (const c of changes) if (c.after !== undefined) for (let d = parent(c.path); d !== '' && !io.isDir(d); d = parent(d)) made.add(d)
  const files = changes.map((c, i) => ({ path: c.path, saved: c.before === undefined ? null : `${dir}/before/${i}` }))
  for (const f of files) if (f.saved !== null) io.copy(f.path, f.saved)
  // The list first, so a write that fails half way can still be undone.
  io.write(`${dir}/manifest.json`, `${JSON.stringify({ vault, made: [...made], files } satisfies Manifest, null, 2)}\n`)
  changes.forEach((c, i) => {
    if (c.after === undefined) io.move(c.path, `${dir}/moved/${i}`)
    else if (c.from !== undefined) io.copy(c.from, c.path)
    else io.write(c.path, c.after)
  })
}

// Puts every file back as it was, newest change first; what is there now is kept in the backup first.
export function undoVault(io: Io, dir: string): Manifest {
  const manifest = JSON.parse(io.read(`${dir}/manifest.json`) ?? 'null') as Manifest
  for (let i = manifest.files.length - 1; i >= 0; i--) {
    const { path, saved } = manifest.files[i] as Manifest['files'][number]
    const now = io.read(path)
    if (saved === null) {
      if (now !== undefined) io.move(path, `${dir}/undone/${i}`)
    } else if (now !== io.read(saved)) {
      if (now !== undefined) io.copy(path, `${dir}/undone/${i}`)
      io.copy(saved, path)
    }
  }
  for (const d of [...manifest.made].sort((a, b) => b.length - a.length)) io.removeEmptyDir(d)
  io.move(`${dir}/manifest.json`, `${dir}/manifest.undone.json`)
  return manifest
}
