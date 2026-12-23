// 4.0 P7: Health (D17), housekeeping (D18) and the PATH part of setup (D19). Pure: health-cli.mjs reads the disk and does the
// work; this file decides what is wrong, what to tell the owner, whether a Fix may run, and whether an archive may be removed.
// Memory folders and the owner's own files are never part of an archive (archiveSkip).
/* eslint-disable security/detect-object-injection -- indexes are array positions and keys come from this file's own tables */
import { RECORD, STALE_DAYS, problemText, type Standing } from './standards.js'

export const DAY = 86_400_000
// D18: transcripts 30 days, rewind snapshots 14. The rest are this build's own guards: a stray config backup 14 days; a removed
// worktree's chats and an old plugin version must also have been quiet (1 and 2 days), so a running session or an install in
// flight is never taken.
export const AGE_DAYS = { transcripts: 30, snapshots: 14, backups: 14, worktrees: 1, plugins: 2 }

export type ArchiveKind = 'old-transcripts' | 'removed-worktrees' | 'old-snapshots' | 'old-plugin-versions' | 'old-claude-copy'
export const ARCHIVE_KINDS: ArchiveKind[] = ['old-transcripts', 'removed-worktrees', 'old-snapshots', 'old-plugin-versions', 'old-claude-copy']
// What the monthly housekeeping runs (D18's four); the stale copy of the Claude folder is the owner's call.
export const HOUSEKEEPING_KINDS: ArchiveKind[] = ['old-transcripts', 'removed-worktrees', 'old-snapshots', 'old-plugin-versions']

export type Fix =
  | { kind: 'run'; does: string }
  | { kind: 'owner'; command: string; why: string }
  | { kind: 'hand'; steps: string }
// writes: the files a run-Fix changes, so the CLI can refuse one that touches an owner-only file (isOwnerFile).
export type Finding = { id: string; title: string; lines: string[]; fix: Fix; writes: string[] }

// partial: not all of it was read, so the counts and the size are floors.
export type Summary = { files: number; bytes: number; groups: number; examples: string[]; left: number; partial?: boolean }
export type HookRef = { event: string; matcher: string; command: string }
export type StaleLauncher = { name: string; files: string[]; target: string; candidates: string[] }
export type Facts = {
  win: boolean
  claudeDir: string
  backups: string
  date: string
  localBin: { dir: string; names: string[]; onPath: boolean }
  enabledPlugins: Record<string, unknown>
  hooks: HookRef[]
  skills: string[]
  loose: string[]
  storage: Partial<Record<ArchiveKind, Summary>>
  staleLaunchers: StaleLauncher[]
  strayTools: { name: string; path: string; command: string }[]
  movedTools: { name: string; path: string }[]
  // 3.1 D14 to D16: how old the WordPress standards are (core/standards.ts), as of `date`.
  standards: Standing
  // 4.0 D8: the version of the global Claude chat adapter. undefined: not checked; null: not installed there.
  acpVersion?: string | null
}

// The version of the chat adapter (@agentclientprotocol/claude-agent-acp) the Obsidian chat was built and tried against.
export const ACP_TESTED = '0.118.1'

const norm = (p: string) => p.replace(/\\/g, '/')
export const isOlder = (newestMs: number, nowMs: number, days: number): boolean => nowMs - newestMs > days * DAY

// The numbers of a version such as 0.118.1 (a pre-release suffix like -beta.2 is left off), or undefined when it is not one.
function versionParts(v: string): number[] | undefined {
  const m = /^(\d+(?:\.\d+)*)(?:-[0-9A-Za-z.-]+)?$/.exec(v.trim())
  if (m === null) return undefined
  const parts = (m[1] ?? '').split('.').map(Number)
  return parts.every(Number.isSafeInteger) ? parts : undefined
}

// Whether `have` is an older version than `want`, comparing the dot parts as numbers (a missing part counts as 0). A version Health
// cannot read is never called older, so nothing is said about it.
export function olderVersion(have: string, want: string): boolean {
  const a = versionParts(have)
  const b = versionParts(want)
  if (a === undefined || b === undefined) return false
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const x = a[i] ?? 0
    const y = b[i] ?? 0
    if (x !== y) return x < y
  }
  return false
}

// ---- Who owns what

// Mirrors the gate's owner-only list (hooks/gate.ts OWNER_FILES and the _lean folder): a name alone decides, wherever the file is.
const OWNER_NAMES = ['lean-projects.json', 'lean-gate.json', 'lean-good.json', 'machine.json', 'setup-done', 'migrated-3.0']
export function isOwnerFile(p: string): boolean {
  const parts = norm(p).split('/')
  const name = (parts[parts.length - 1] ?? '').replace(/:.*$/, '').replace(/[. ]+$/, '').toLowerCase()
  return OWNER_NAMES.includes(name) || parts.some(s => s.toLowerCase() === '_lean')
}

export const isMemoryPath = (rel: string): boolean => norm(rel).split('/').some(s => s.toLowerCase() === 'memory')

// Why a file stays out of an archive (and so stays where it is), or undefined. `name`: the list file bsdtar reads cannot carry it
// (non-ASCII, control characters, or a first character bsdtar reads as an option or an archive: - and @).
export function archiveSkip(rel: string): 'memory' | 'owner' | 'sign-in' | 'name' | undefined {
  if (isMemoryPath(rel)) return 'memory'
  if (isOwnerFile(rel)) return 'owner'
  // Nor anything in a folder named Credentials: lean-gate opens nothing there, and a zip would.
  if (/(^|\/)(\.credentials[^/]*$|credentials\/)/i.test(norm(rel))) return 'sign-in'
  if (!/^[\x20-\x7e]+$/.test(rel) || /^[-@]/.test(rel)) return 'name'
  return undefined
}

// ---- Which things are old

// A chat folder belongs to a removed worktree: its name says worktree, the folder its chats ran in is gone while the drive it
// was on is still there (an unplugged drive is not a removed worktree), and nothing has touched it for a day.
export function removedWorktree(a: { slug: string; cwd: string | undefined; cwdExists: boolean; rootExists: boolean; newestMs: number; nowMs: number }): boolean {
  return /worktree/i.test(a.slug) && a.cwd !== undefined && !a.cwdExists && a.rootExists && isOlder(a.newestMs, a.nowMs, AGE_DAYS.worktrees)
}

// The folder a chat ran in: the first "cwd" in the head of a transcript.
export function cwdOf(head: string): string | undefined {
  const m = /"cwd":"((?:[^"\\]|\\.)*)"/.exec(head)
  if (m === null) return undefined
  try {
    const v: unknown = JSON.parse(`"${m[1] ?? ''}"`)
    return typeof v === 'string' && v !== '' ? v : undefined
  } catch {
    return undefined
  }
}

// <marketplace>/<plugin>/<version>, the last three parts of an install path, whatever the drive or the home folder is.
export const versionKey = (p: string): string => norm(p).split('/').filter(Boolean).slice(-3).join('/').toLowerCase()

// A plugin version in the cache that is not installed, of a plugin that is, quiet for two days.
export function oldPluginVersion(dir: string, installed: string[], newestMs: number, nowMs: number): boolean {
  const keys = installed.map(versionKey)
  const key = versionKey(dir)
  const plugin = key.split('/').slice(0, 2).join('/')
  return !keys.includes(key) && keys.some(k => k.startsWith(`${plugin}/`)) && isOlder(newestMs, nowMs, AGE_DAYS.plugins)
}

// settings.json.bak-2026-12-01, installed_plugins.json.bak-0.13.1, claude.json.bak
// eslint-disable-next-line security/detect-unsafe-regex -- anchored at both ends with one optional tail: it cannot backtrack badly
export const looseBackup = (name: string): boolean => /\.bak(?:[-._][^/]*)?$/i.test(name)

// A copy of the Claude folder left beside it: `.claude.old-20261214-1151` next to `.claude`.
export function staleCopy(name: string, claudeBase: string): boolean {
  const escaped = claudeBase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  // eslint-disable-next-line security/detect-non-literal-regexp -- the folder name is escaped above
  return new RegExp(`^${escaped}[._-](old|bak|backup|copy)([._-].*)?$`, 'i').test(name)
}

// ---- Settings

export const OWN_PLUGIN = 'lean-gate@lean-gate'
// Plugins lean-gate has its own of (ponytail, written here; vendor/wp-audit, a copy): on twice when both are enabled.
export const STANDALONE: Record<string, string> = {
  'ponytail@ponytail': 'ponytail',
  'wp-woo-performance-audit@wp-woo-performance-audit': 'the performance audit',
}
export const duplicateTools = (enabled: Record<string, unknown>): string[] =>
  enabled[OWN_PLUGIN] === true ? Object.keys(STANDALONE).filter(k => enabled[k] === true) : []

// The hook commands of a settings.json "hooks" value, whatever its shape.
export function hookRefs(hooks: unknown): HookRef[] {
  const out: HookRef[] = []
  if (hooks === null || typeof hooks !== 'object' || Array.isArray(hooks)) return out
  for (const [event, groups] of Object.entries(hooks)) {
    if (!Array.isArray(groups)) continue
    for (const g of groups) {
      if (g === null || typeof g !== 'object') continue
      const matcher = typeof (g as { matcher?: unknown }).matcher === 'string' ? (g as { matcher: string }).matcher : ''
      const inner = (g as { hooks?: unknown }).hooks
      if (!Array.isArray(inner)) continue
      for (const h of inner) {
        const command = h !== null && typeof h === 'object' ? (h as { command?: unknown }).command : undefined
        if (typeof command === 'string') out.push({ event, matcher, command })
      }
    }
  }
  return out
}

// D16: the guards that belong to one kind of project (Laravel, Node, WordPress code style) and run on every edit.
const GUARD = /laravel|phpcs|node-guard|php-guard|wp-guard|wordpress-guard/i
export function globalGuards(refs: HookRef[]): string[] {
  const names = refs
    .filter(r => /edit|write/i.test(r.matcher) && GUARD.test(r.command))
    .map(r => /[\w.-]+\.(?:mjs|cjs|js|sh|py|php)\b/.exec(r.command)?.[0] ?? r.command.slice(0, 40))
  return [...new Set(names)]
}

// D15: skill sets that are listed in every session when their folders sit in the skills folder (the same sets as lean-gate pack).
export const SKILL_SETS = [
  { id: 'wp', label: 'WordPress', match: (n: string) => /^wp-/.test(n) },
  { id: 'bricks', label: 'Bricks', match: (n: string) => /^(bricks|bricksextras)-/.test(n) },
]

// ---- The launchers in ~/.local/bin (D19)

export type Shim = { form: 'sh' | 'cmd'; target: string; own: boolean }
export const SHIM_MARK = 'lean-gate launcher'

// A simple one-line launcher, or undefined: `exec "<program>" "$@"` under a #! line, or `"<program>" %*` in a .cmd or .bat.
// Anything else (a wrapper that does more, a binary, a long file) is not ours to rewrite.
export function parseShim(text: string, ext: string): Shim | undefined {
  if (text.length > 1024) return undefined
  const lines = text.split(/\r?\n/).map(l => l.trim()).filter(l => l !== '')
  const own = lines.some(l => (/^(#|rem\b|::)/i.test(l)) && l.includes(SHIM_MARK))
  if (ext === '' || ext === '.sh') {
    if (!/^#!\s*(\/bin\/(ba)?sh|\/usr\/bin\/env\s+(ba)?sh)\s*$/.test(lines[0] ?? '')) return undefined
    const body = lines.slice(1).filter(l => !l.startsWith('#'))
    if (body.length !== 1) return undefined
    const m = /^exec\s+(?:"([^"\n]+)"|([^\s"'$`\\]+))\s+"\$@"$/.exec(body[0] ?? '')
    const target = m?.[1] ?? m?.[2]
    return target === undefined ? undefined : { form: 'sh', target, own }
  }
  if (ext === '.cmd' || ext === '.bat') {
    const body = lines.filter(l => !/^@?echo\s+off$/i.test(l) && !/^(rem\b|::)/i.test(l))
    if (body.length !== 1) return undefined
    const m = /^@?"([^"\n]+)"\s+%\*$/.exec(body[0] ?? '')
    return m?.[1] === undefined ? undefined : { form: 'cmd', target: m[1], own }
  }
  return undefined
}

// A program path that may go inside quotes in a launcher: plain ASCII, nothing a shell or cmd.exe would expand.
export const safeTarget = (t: string): boolean => t.length > 0 && t.length < 400 && /^[A-Za-z0-9 _.:/\\()@+,~=-]+$/.test(t)

export type Flavor = 'msys' | 'drive' | 'win'
export const flavorOf = (p: string): Flavor => (/^\/[a-z]\//i.test(p) ? 'msys' : p.includes('\\') ? 'win' : 'drive')
// Any style of a Windows path (/c/x, C:/x, C:\x) as the given one. Off Windows a path is kept as it is.
export function inFlavor(p: string, f: Flavor, win: boolean): string {
  if (!win) return p
  const drive = norm(p).replace(/^\/([a-z])\//i, (_m, d: string) => `${d.toUpperCase()}:/`)
  if (f === 'msys') return drive.replace(/^([A-Za-z]):\//, (_m, d: string) => `/${d.toLowerCase()}/`)
  return f === 'win' ? drive.replace(/\//g, '\\') : drive
}
// The launcher text with its program changed, every other byte as it was (line endings included).
export const retarget = (text: string, shim: Shim, target: string): string => text.split(shim.target).join(target)
export const shimText = (form: 'sh' | 'cmd', target: string): string =>
  form === 'sh'
    ? `#!/bin/sh\n# ${SHIM_MARK}\nexec "${target}" "$@"\n`
    : `@echo off\r\nrem ${SHIM_MARK}\r\n"${target}" %*\r\n`

// One corrected target, or none and the list: two different programs is the owner's choice.
export function pickTarget(found: string[], win: boolean): { target?: string; many: string[] } {
  const seen = new Map<string, string>()
  for (const p of found) seen.set(win ? inFlavor(p, 'drive', win).toLowerCase() : p, p)
  const many = [...seen.values()]
  const only = many.length === 1 ? many[0] : undefined
  return only === undefined ? { many } : { target: only, many }
}

export function normDir(d: string, win: boolean): string {
  let s = norm(d).replace(/\/+$/, '')
  if (!win) return s
  s = s.replace(/^\/([a-z])\//i, (_m, x: string) => `${x}:/`)
  return s.toLowerCase()
}
export const dirOnPath = (dir: string, pathDirs: string[], win: boolean): boolean => pathDirs.some(p => normDir(p, win) === normDir(dir, win))

const psQuote = (s: string) => `'${s.replace(/'/g, "''")}'`
// The owner's command for the user PATH: the old value is saved first. Windows PowerShell; elsewhere a profile line.
export function pathCommand(dir: string, backupFile: string, win: boolean): string {
  if (!win) return safeTarget(dir) ? `echo 'export PATH="${dir}:$PATH"' >> ~/.profile   (then open a new terminal)` : `add ${dir} to your PATH in your shell profile`
  const w = (p: string) => p.replace(/\//g, '\\')
  return [
    `$p = [string][Environment]::GetEnvironmentVariable('Path', 'User')`,
    // PowerShell goes on after an error, so the PATH changes only when the save is there. A second run keeps the first save.
    `[void][IO.Directory]::CreateDirectory(${psQuote(w(backupFile.slice(0, backupFile.lastIndexOf('/'))))})`,
    `if (-not [IO.File]::Exists(${psQuote(w(backupFile))})) { [IO.File]::WriteAllText(${psQuote(w(backupFile))}, $p) }`,
    `if ([IO.File]::Exists(${psQuote(w(backupFile))})) { [Environment]::SetEnvironmentVariable('Path', ($p.TrimEnd(';') + ';' + ${psQuote(w(dir))}), 'User') }`,
  ].join('; ')
}

// ---- Reading a zip back (D18: count the files in the archive against the originals before anything is removed)

export type ZipEnd = { cdOffset: number; cdSize: number; entries: number }
// The end of a zip file (its last bytes): where the central directory is and how many entries it says it has. ZIP64 is followed.
export function zipEnd(tail: Uint8Array): ZipEnd | undefined {
  const dv = new DataView(tail.buffer, tail.byteOffset, tail.byteLength)
  for (let i = tail.length - 22; i >= 0 && i >= tail.length - 22 - 65535; i--) {
    if (dv.getUint32(i, true) !== 0x06054b50) continue
    if (i + 22 + dv.getUint16(i + 20, true) !== tail.length) continue
    const entries = dv.getUint16(i + 10, true)
    const cdSize = dv.getUint32(i + 12, true)
    const cdOffset = dv.getUint32(i + 16, true)
    const saturated = entries === 0xffff || cdSize === 0xffffffff || cdOffset === 0xffffffff
    if (!saturated || i < 20 || dv.getUint32(i - 20, true) !== 0x07064b50) return { cdOffset, cdSize, entries }
    // The ZIP64 record lies before its locator.
    for (let r = i - 20 - 56; r >= 0; r--) {
      if (dv.getUint32(r, true) !== 0x06064b50) continue
      const e = dv.getBigUint64(r + 32, true)
      const s = dv.getBigUint64(r + 40, true)
      const o = dv.getBigUint64(r + 48, true)
      const max = BigInt(Number.MAX_SAFE_INTEGER)
      return e > max || s > max || o > max ? undefined : { entries: Number(e), cdSize: Number(s), cdOffset: Number(o) }
    }
    return undefined
  }
  return undefined
}

// The central directory read through: how many entries are files (a name ending in "/" is a folder). Undefined when it is not
// a clean run of entries ending exactly at its end.
export function zipFiles(cd: Uint8Array): { files: number; entries: number } | undefined {
  const dv = new DataView(cd.buffer, cd.byteOffset, cd.byteLength)
  let pos = 0
  let files = 0
  let entries = 0
  while (pos < cd.length) {
    if (pos + 46 > cd.length || dv.getUint32(pos, true) !== 0x02014b50) return undefined
    const nameLen = dv.getUint16(pos + 28, true)
    const nameEnd = pos + 46 + nameLen
    if (nameEnd > cd.length) return undefined
    if (nameLen === 0 || cd[nameEnd - 1] !== 0x2f) files++
    entries++
    pos = nameEnd + dv.getUint16(pos + 30, true) + dv.getUint16(pos + 32, true)
  }
  return pos === cd.length ? { files, entries } : undefined
}

// The gate before anything is removed: the zip holds exactly as many files as were archived.
export function archiveCheck(expected: number, zip: { files: number; entries: number } | undefined, zipBytes: number): { ok: boolean; why: string } {
  if (expected < 1) return { ok: false, why: 'nothing to archive' }
  if (zip === undefined) return { ok: false, why: 'the zip could not be read back' }
  if (zipBytes < 1) return { ok: false, why: 'the zip is empty' }
  if (zip.files !== expected) return { ok: false, why: `the zip holds ${plural(zip.files, 'file', 'files')} but ${expected} ${expected === 1 ? 'was' : 'were'} archived` }
  return { ok: true, why: `the zip holds ${plural(zip.files, 'file', 'files')}, the same as the originals` }
}

// ---- Findings, in plain words

export function fmtBytes(n: number): string {
  if (n < 1024) return `${n} B`
  const units = ['KB', 'MB', 'GB', 'TB']
  let v = n / 1024
  let u = 0
  while (v >= 1024 && u < units.length - 1) {
    v /= 1024
    u++
  }
  return `${v >= 100 ? Math.round(v) : Math.round(v * 10) / 10} ${units[u]}`
}
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
const few = (items: string[], max = 4) => (items.length <= max ? items.join(', ') : `${items.slice(0, max).join(', ')} and ${items.length - max} more`)

// The listing stops reading after a while (health-cli.mjs): what it had counted by then is a floor, and says so.
const least = (s: Summary, text: string) => (s.partial === true ? `at least ${text}` : text)

const ARCHIVE_TEXT: Record<ArchiveKind, (s: Summary) => { title: string; lines: string[] }> = {
  'old-transcripts': s => ({
    title: `Old chat logs: ${least(s, `${plural(s.files, 'file', 'files')} (${fmtBytes(s.bytes)})`)} not touched for ${AGE_DAYS.transcripts} days`,
    lines: [s.partial === true ? `At least ${plural(s.groups, 'chat', 'chats')}.` : `${plural(s.groups, 'chat', 'chats')} in all.`],
  }),
  'removed-worktrees': s => ({
    title: `Chat logs of ${least(s, plural(s.groups, 'worktree', 'worktrees'))} that no longer exist: ${least(s, `${plural(s.files, 'file', 'files')} (${fmtBytes(s.bytes)})`)}`,
    lines: [`Folders: ${few(s.examples, 3)}.`],
  }),
  'old-snapshots': s => ({
    title: `Undo snapshots older than ${AGE_DAYS.snapshots} days: ${least(s, `${plural(s.files, 'file', 'files')} (${fmtBytes(s.bytes)})`)} from ${plural(s.groups, 'session', 'sessions')}`,
    lines: [],
  }),
  'old-plugin-versions': s => ({
    title: `Old plugin versions that are no longer installed: ${few(s.examples, 5)} (${least(s, fmtBytes(s.bytes))})`,
    lines: [],
  }),
  'old-claude-copy': s => ({
    title: `A copy of the Claude folder sits beside it: ${few(s.examples, 3)} (${least(s, `${plural(s.files, 'file', 'files')}, ${fmtBytes(s.bytes)}`)})`,
    lines: [],
  }),
}

// What a finding is called when the time ran out before anything of its kind was counted.
const ARCHIVE_NAME: Record<ArchiveKind, string> = {
  'old-transcripts': 'Old chat logs',
  'removed-worktrees': 'Chat logs of removed worktrees',
  'old-snapshots': 'Old undo snapshots',
  'old-plugin-versions': 'Old plugin versions',
  'old-claude-copy': 'A copy of the Claude folder',
}

function archiveFinding(f: Facts, kind: ArchiveKind): Finding | undefined {
  const s = f.storage[kind]
  if (s === undefined || (s.files < 1 && s.partial !== true)) return undefined
  const uncounted = { title: `${ARCHIVE_NAME[kind]}${s.examples.length > 0 ? ` (${few(s.examples, 3)})` : ''}: not read in full in the time Health has`, lines: [] }
  const t = s.files < 1 ? uncounted : ARCHIVE_TEXT[kind](s)
  const lines = [...t.lines]
  if (s.partial === true) lines.push('Not all of it was read in time. The Fix reads all of it before it archives anything.')
  if (s.left > 0) lines.push(`Left in place: ${least(s, plural(s.left, 'file', 'files'))} (memory folders, your lean-gate settings files, sign-in files, names a zip list cannot carry).`)
  return {
    id: kind,
    title: t.title,
    lines,
    fix: { kind: 'run', does: `Zips them to ${f.backups}/claude-home-cleanup-${f.date}/, counts the files in the zip against the originals, and only then removes the originals. A count that differs removes nothing. Memory folders are never touched.` },
    writes: [],
  }
}

// Every finding, most useful first: what every session pays for, then the PATH, then storage.
export function findings(f: Facts): Finding[] {
  const out: Finding[] = []
  const settings = `${f.claudeDir}/settings.json`

  const twice = duplicateTools(f.enabledPlugins)
  if (twice.length > 0) {
    out.push({
      id: 'duplicate-tools',
      title: `${twice.map(k => STANDALONE[k] ?? k).join(' and ')} ${twice.length === 1 ? 'is' : 'are'} on twice: as ${twice.length === 1 ? 'its own plugin' : 'their own plugins'} and inside lean-gate`,
      lines: [`Every session loads both copies (${twice.join(', ')}).`],
      fix: { kind: 'run', does: `Switches the standalone ${twice.length === 1 ? 'plugin' : 'plugins'} off in ${settings}, after a backup of that file. Takes effect in the next session.` },
      writes: [settings],
    })
  }

  const sets = SKILL_SETS.map(s => ({ ...s, names: f.skills.filter(s.match) })).filter(s => s.names.length > 0)
  if (sets.length > 0) {
    const total = sets.reduce((n, s) => n + s.names.length, 0)
    const what = sets.length === 1 ? `${total} ${sets[0]?.label ?? ''} ${total === 1 ? 'skill' : 'skills'}` : `${total} skills (${sets.map(s => `${s.label}: ${s.names.length}`).join(', ')})`
    out.push({
      id: 'skills-everywhere',
      title: `${what} ${total === 1 ? 'is' : 'are'} listed at the start of every session, in every project`,
      lines: ['A session pays for each listed skill, in projects that never use it.'],
      fix: { kind: 'run', does: `Parks them in ${f.claudeDir}/skills-off/ (the same as ${sets.map(s => `lean-gate pack off ${s.id}`).join(' and ')}). lean-gate pack on <name> brings a set back; nothing is deleted.` },
      writes: [],
    })
  }

  const guards = globalGuards(f.hooks)
  if (guards.length > 0) {
    out.push({
      id: 'guards-everywhere',
      title: `Code guards run on every edit in every project: ${guards.join(', ')}`,
      lines: [`They are hooks in ${settings}. A guard for one kind of project belongs in that project's own .claude/settings.local.json, so other projects do not pay for it.`],
      fix: { kind: 'hand', steps: `Move the hook entry into the .claude/settings.local.json of each project that needs it, then take it out of ${settings}. Health does not edit your hooks for you.` },
      writes: [],
    })
  }

  const needBin = f.strayTools.length > 0 || f.staleLaunchers.length > 0
  if (!f.localBin.onPath && (f.localBin.names.length > 0 || needBin)) {
    out.push({
      id: 'path-local-bin',
      title: `${f.localBin.dir} is not on the PATH, so a terminal cannot find what is in it`,
      lines: [f.localBin.names.length > 0 ? `It holds: ${few(f.localBin.names, 6)}.` : 'Launchers made by lean-gate go there.', 'A terminal opened after the change sees it.'],
      fix: { kind: 'owner', command: pathCommand(f.localBin.dir, `${f.backups}/health-${f.date}/user-path.txt`, f.win), why: 'it changes your user PATH, which is yours; the command saves the old value first' },
      writes: [],
    })
  }

  for (const l of f.staleLaunchers) {
    const picked = pickTarget(l.candidates, f.win)
    const unsafe = picked.target !== undefined && !safeTarget(picked.target)
    out.push({
      id: `launcher-${slug(l.name)}`,
      title: `The ${l.name} launcher points at a program that moved`,
      lines: [
        `${l.files.map(p => p.split('/').pop()).join(', ')} (in ${f.localBin.dir}) ${l.files.length === 1 ? 'runs' : 'run'} ${l.target}, which is gone.`,
        picked.target !== undefined ? `The program is now at ${picked.target}.` : picked.many.length > 1 ? `Several programs of that name exist: ${few(picked.many, 4)}.` : 'No program of that name was found nearby.',
      ],
      fix: picked.target !== undefined && !unsafe
        ? { kind: 'run', does: `Points the launcher at ${picked.target}. A copy of the old launcher is kept first; every other line stays as it was.` }
        : { kind: 'hand', steps: `Open ${l.files[0] ?? l.name} and put the program's new path in it${unsafe ? ' (the new path has unusual characters, so Health will not write it)' : ''}.` },
      writes: picked.target !== undefined && !unsafe ? l.files : [],
    })
  }

  for (const t of f.strayTools) {
    out.push({
      id: `path-${slug(t.name)}`,
      title: `${t.name} is installed but no ${t.command} command is on the PATH`,
      lines: [`The machine scan found it at ${t.path}.`],
      fix: { kind: 'run', does: `Makes a launcher named ${t.command} in ${f.localBin.dir} that runs it${f.win ? ' (a .cmd file as well as a shell one)' : ''}. A new file, so nothing is replaced.` },
      writes: [`${f.localBin.dir}/${t.command}`],
    })
  }

  for (const t of f.movedTools) {
    out.push({
      id: `moved-${slug(t.name)}`,
      title: `${t.name} is not where the machine scan saw it`,
      lines: [`The scan recorded ${t.path}, which no longer exists (an update may have moved it).`],
      fix: { kind: 'owner', command: 'lean-gate scan', why: 'it writes machine.json, which is yours' },
      writes: [`${f.claudeDir}/lean-gate/machine.json`],
    })
  }

  // D8: the Claude chat adapter is older than the one the Obsidian chat was built against.
  if (typeof f.acpVersion === 'string' && olderVersion(f.acpVersion, ACP_TESTED)) {
    out.push({
      id: 'chat-adapter-old',
      title: `The Claude chat adapter is version ${f.acpVersion}, older than the ${ACP_TESTED} the chat was built against`,
      lines: ['The Obsidian chat may miss agent cards, limits or session lists.'],
      fix: { kind: 'owner', command: 'npm install -g @agentclientprotocol/claude-agent-acp@latest', why: 'it installs a global npm package' },
      writes: [],
    })
  }

  const s = f.standards
  if (s.state === 'stale') {
    out.push({
      id: 'wp-standards-stale',
      title: `WordPress standards last updated ${s.age} days ago`,
      lines: [
        `The guide and its checks were last brought up to date on ${s.updated}; lean-gate asks for an update after ${STALE_DAYS} days.`,
        'The update is read and written by the lead session, on a branch; nothing changes until you approve the merge.',
      ],
      fix: { kind: 'owner', command: 'lean-gate standards update', why: 'it starts the update: it only writes a brief, and the guide changes only after you approve the merge' },
      writes: [],
    })
  } else if (s.state === 'missing' || s.state === 'unreadable') {
    out.push({
      id: s.state === 'missing' ? 'wp-standards-missing' : 'wp-standards-unreadable',
      title: s.state === 'missing' ? 'The record of when the WordPress standards were updated is missing' : 'The record of when the WordPress standards were updated cannot be used',
      lines: [`${problemText(s, RECORD)}, so nothing can say how old the standards are.`],
      fix: { kind: 'hand', steps: `The file ships with lean-gate. Update or reinstall the plugin; in the lean-gate repo, restore ${RECORD} from git, and a new update sets its date again.` },
      writes: [],
    })
  }

  for (const kind of ARCHIVE_KINDS) {
    const a = archiveFinding(f, kind)
    if (a !== undefined) out.push(a)
  }

  if (f.loose.length > 0) {
    out.push({
      id: 'loose-backups',
      title: `${plural(f.loose.length, 'old config backup', 'old config backups')} lie loose in the Claude folder: ${few(f.loose, 3)}`,
      lines: [],
      fix: { kind: 'run', does: `Moves them to ${f.claudeDir}/backups/config/ and writes a list of what moved. Nothing is deleted.` },
      writes: [],
    })
  }
  return out
}

// What the owner reads. `fix` lines say whether Health can run the Fix, or whose it is.
export function render(list: Finding[], f: Pick<Facts, 'backups'>, workspace: boolean): string[] {
  if (list.length === 0) return ['Health: nothing to fix.']
  const out = [`Health: ${plural(list.length, 'thing', 'things')} to look at. Nothing changes until you run a Fix.`, '']
  list.forEach((x, i) => {
    out.push(`${i + 1}. ${x.title}`)
    for (const l of x.lines) out.push(`   ${l}`)
    if (x.fix.kind === 'run') out.push(`   Fix: lean-gate health fix ${x.id}`, `        ${x.fix.does}`)
    else if (x.fix.kind === 'owner') out.push(`   Fix (yours to run, ${x.fix.why}):`, `        ${x.fix.command}`)
    else out.push(`   Fix: yours to choose. ${x.fix.steps}`)
    out.push('')
  })
  out.push(`Backups and zips go to ${f.backups}${workspace ? '' : ' (no workspace found; --workspace <folder> keeps them next to your projects)'}.`)
  return out
}
