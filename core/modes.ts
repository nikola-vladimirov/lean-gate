// Modes (D7, D11, D53, D65): named routing presets, every one editable, chosen per folder by git remote, then path, then a
// default. Pure: no host calls, so the Claude Code adapter, the CLI and the delegation script share one answer.
/* eslint-disable security/detect-object-injection -- security-ok: keys are the fixed role names, checked mode names (own keys only) and array indexes */

import type { Level } from './rules.js'

// rules.ts's isLevel and parents, copied: leanfile.ts imports this file, so it must import nothing at run time.
const isLevel = (v: unknown): v is Level => v === 'off' || v === 'warn' || v === 'block'
const parents = (dir: string): string[] => {
  const parts = dir.replace(/\\/g, '/').replace(/\/+$/, '').split('/')
  return parts.slice(1).map((_, i) => parts.slice(0, i + 1).join('/') || '/')
}

// read = reading and writing text and images; complex = hard coding. The same keys as the gate's Model routing sections.
export const ROLES = ['read', 'code', 'complex', 'review', 'plan'] as const
export type Role = (typeof ROLES)[number]

// Outside delegation (D3, D65 C5): on, reading only, local models only, or off.
export const SCOPES = ['on', 'read', 'local', 'off'] as const
export type Scope = (typeof SCOPES)[number]
export const isScope = (v: unknown): v is Scope => typeof v === 'string' && (SCOPES as readonly string[]).includes(v)

// A routing value that sends the role's work to the best approved outside model (`lean-gate delegate run <brief> <out> <kind>`).
export const OUTSIDE = 'outside'
// The kind of work an outside model gets per role; complex code and planning always stay with the main model.
export const OUTSIDE_KIND: Record<Role, 'read' | 'code' | 'review' | undefined> = { read: 'read', code: 'code', complex: undefined, review: 'review', plan: undefined }

export type Mode = {
  name: string
  scope: Scope
  routing: Record<Role, string>
  caps: Record<Role, number>
  // The lead session's model:effort (D53): it decides and delegates, and no agent may run at that level ('' = no lead rule).
  lead: string
  hints: Partial<Record<Role, string>>
  rules: Record<string, Level>
}

// The gate's own defaults (hooks/gate.ts DEFAULTS.routing), the base of a mode that is not a preset.
export const BASE_ROUTING: Record<Role, string> = { read: 'sonnet:medium', code: 'sonnet:high', complex: 'opus:high', review: 'opus:high', plan: 'opus:high' }
const NO_CAPS: Record<Role, number> = { read: 0, code: 0, complex: 0, review: 0, plan: 0 }

const preset = (name: string, scope: Scope, routing: Record<Role, string>, lead: string, hints: Partial<Record<Role, string>> = {}): Mode =>
  ({ name, scope, routing, caps: { ...NO_CAPS }, lead, hints, rules: {} })

// The plan's mode table (D11; Offline is Local since D65). Presets name roles; this adapter maps them to Claude Code's models.
export const PRESETS: Record<string, Mode> = {
  Lean: preset('Lean', 'on', { read: OUTSIDE, code: OUTSIDE, complex: 'opus:high', review: 'opus:high', plan: 'opus:high' }, 'opus:xhigh',
    { code: 'Claude checks every outside answer before it is used.' }),
  Balanced: preset('Balanced', 'read', { read: OUTSIDE, code: 'sonnet:high', complex: 'opus:high', review: 'opus:high', plan: 'opus:high' }, 'opus:xhigh'),
  Quality: preset('Quality', 'off', { read: 'sonnet:medium', code: 'sonnet:high', complex: 'opus:xhigh', review: 'opus:xhigh', plan: 'opus:max' }, 'opus:max',
    { plan: 'Planning runs at the lead level, so it stays with the lead.' }),
  Local: preset('Local', 'local', { read: OUTSIDE, code: OUTSIDE, complex: 'opus:high', review: 'opus:high', plan: 'opus:high' }, 'opus:xhigh',
    { code: 'Claude checks every local answer before it is used.' }),
}

// A model name with an optional effort, the same shape the gate accepts: the value is printed into the session prompt.
// eslint-disable-next-line security/detect-unsafe-regex -- security-ok: bounded quantifiers only
export const ROUTE = /^[\w.-]{1,40}(:[\w-]{1,12})?$/
// The lead always names an effort: the gate compares it with an agent's model:effort (hooks/gate.ts reads it the same way).
export const LEAD = /^[\w.-]{1,40}:[\w-]{1,12}$/
export const MODE_NAME = /^[A-Za-z][\w-]{0,30}$/
const obj = (v: unknown): Record<string, unknown> => (typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : {})

// A preset overlaid with the owner's edits (`modes.<name>` in the global file), or an owner's own mode on the gate defaults.
// Invalid values are dropped and named in `problems` (and in `invalid`); an outside route the scope does not allow falls back to
// the base, named in `problems` only.
export function buildMode(name: string, userModes: unknown): { mode: Mode; problems: string[]; invalid: string[] } | undefined {
  if (!MODE_NAME.test(name)) return undefined
  const user = obj(userModes)
  const own = Object.prototype.hasOwnProperty.call(user, name) ? obj(user[name]) : undefined
  const base = PRESETS[name]
  if (base === undefined && own === undefined) return undefined
  const m: Mode = base === undefined
    ? { name, scope: 'off', routing: { ...BASE_ROUTING }, caps: { ...NO_CAPS }, lead: '', hints: {}, rules: {} }
    : { ...base, routing: { ...base.routing }, caps: { ...base.caps }, hints: { ...base.hints }, rules: {} }
  const problems: string[] = []
  const u = own ?? {}
  if ('scope' in u) {
    if (isScope(u.scope)) m.scope = u.scope
    else problems.push(`${name}: scope is on, read, local or off`)
  }
  if ('lead' in u) {
    if (u.lead === '' || (typeof u.lead === 'string' && LEAD.test(u.lead))) m.lead = u.lead as string
    else problems.push(`${name}: lead is a model:effort`)
  }
  const routing = obj(u.routing), caps = obj(u.caps), hints = obj(u.hints)
  for (const r of ROLES) {
    if (r in routing) {
      const v = routing[r]
      if (typeof v === 'string' && ROUTE.test(v)) m.routing[r] = v
      else problems.push(`${name}: routing.${r} is a model:effort or ${OUTSIDE}`)
    }
    if (r in caps) {
      const v = caps[r]
      if (typeof v === 'number' && Number.isInteger(v) && v >= 0) m.caps[r] = v
      else problems.push(`${name}: caps.${r} is a whole number`)
    }
    // One line each: hints go into the session prompt.
    if (typeof hints[r] === 'string') m.hints[r] = (hints[r] as string).replace(/[\r\n]+/g, ' ').slice(0, 200)
  }
  for (const [k, v] of Object.entries(obj(u.rules))) {
    if (isLevel(v)) m.rules[k] = v
    else problems.push(`${name}: rules.${k} is off, warn or block`)
  }
  const invalid = [...problems]
  for (const r of ROLES) {
    if (m.routing[r] !== OUTSIDE) continue
    const kind = OUTSIDE_KIND[r]
    const why = kind === undefined ? 'never goes outside' : m.scope === 'off' ? 'outside delegation is off' : m.scope === 'read' && kind !== 'read' ? 'outside delegation is for reading only' : ''
    if (why === '') continue
    m.routing[r] = base !== undefined && base.routing[r] !== OUTSIDE ? base.routing[r] : BASE_ROUTING[r]
    problems.push(`${name}: ${r} ${why}, so it uses ${m.routing[r]}`)
  }
  return { mode: m, problems, invalid }
}

// Every mode name the owner can pick: the presets, then their own valid ones.
export const modeNames = (userModes: unknown): string[] =>
  [...new Set([...Object.keys(PRESETS), ...Object.keys(obj(userModes)).filter(n => MODE_NAME.test(n))])]

// ---- Which mode a folder uses (D65 G2): git remote first, then the longest matching path, then the default.

// github.com/owner/repo for every spelling of one remote (https, ssh, scp-like, with or without .git, a port or a user).
export function normRemote(url: string): string {
  let u = url.trim().replace(/\/+$/, '').replace(/\.git$/i, '')
  const scp = /^[\w.-]+@([^:/]+):(?!\/)(.+)$/.exec(u)
  if (scp) u = `${scp[1]}/${scp[2]}`
  else u = u.replace(/^[a-z][a-z0-9+.-]*:\/\//i, '').replace(/^[^@/]+@/, '')
  return u.replace(/^([^/:]+):\d+\//, '$1/').toLowerCase()
}

// The origin remote's url in a git config file, else the first remote's.
export function remoteFromConfig(text: string): string | undefined {
  const urls: Record<string, string> = {}
  let cur: string | undefined
  for (const raw of text.replace(/\r/g, '').split('\n')) {
    const line = raw.trim()
    const sec = /^\[\s*remote\s+"([^"]+)"\s*\]$/.exec(line)
    if (sec) { cur = sec[1]; continue }
    if (line.startsWith('[')) { cur = undefined; continue }
    const kv = /^url\s*=\s*(.+)$/.exec(line)
    if (cur !== undefined && kv && !(cur in urls)) urls[cur] = (kv[1] ?? '').trim()
  }
  return urls.origin ?? Object.values(urls)[0]
}

const slash = (p: string) => p.replace(/\\/g, '/')
// A git path from a .git file or commondir: absolute stays, relative joins the folder it was found in.
export function joinPath(base: string, rel: string): string {
  const r = slash(rel.trim())
  if (/^([A-Za-z]:)?\//.test(r)) return r.replace(/\/+$/, '')
  const out: string[] = []
  for (const part of `${slash(base)}/${r}`.split('/')) {
    if (part === '..') { if (out.length > 1) out.pop() }
    else if (part !== '.' && !(part === '' && out.length > 0)) out.push(part)
  }
  return out.join('/') || '/'
}

// The remote of the repository holding `dir`, reading .git/config directly (also through a worktree's .git file and commondir).
export async function findRemote(read: (p: string) => Promise<string | undefined>, dir: string): Promise<string | undefined> {
  for (const d of [slash(dir).replace(/\/+$/, ''), ...parents(dir).reverse()]) {
    const config = await read(`${d}/.git/config`)
    if (config !== undefined) return remoteFromConfig(config)
    const pointer = await read(`${d}/.git`)
    const gitdir = pointer === undefined ? undefined : /^gitdir:\s*(.+)$/m.exec(pointer)?.[1]
    if (gitdir === undefined) continue
    const g = joinPath(d, gitdir)
    const common = await read(`${g}/commondir`)
    const c = await read(`${common === undefined ? g : joinPath(g, common)}/config`)
    return c === undefined ? undefined : remoteFromConfig(c)
  }
  return undefined
}

export type FolderMode = { remote?: string; path?: string; mode: string }
export type ModeChoice = { mode?: Mode; source: 'remote' | 'path' | 'default' | 'none'; problems: string[] }

export function folderModes(v: unknown): FolderMode[] {
  return (Array.isArray(v) ? v : []).flatMap(x => {
    const o = obj(x)
    if (typeof o.mode !== 'string' || !MODE_NAME.test(o.mode)) return []
    const remote = typeof o.remote === 'string' && o.remote.trim() !== '' ? o.remote : undefined
    const path = typeof o.path === 'string' && o.path.trim() !== '' ? slash(o.path).replace(/\/+$/, '') : undefined
    return remote === undefined && path === undefined ? [] : [{ remote, path, mode: o.mode }]
  })
}

// The global file decides (a cloned repo cannot pick a spending mode). No mapping and no default: no mode, the 2.x routing applies.
export function resolveMode(global: Record<string, unknown>, where: { remote?: string; dir: string }): ModeChoice {
  const rows = folderModes(global.folder_modes)
  const problems: string[] = []
  const pick = (name: string, source: ModeChoice['source']): ModeChoice | undefined => {
    const b = buildMode(name, global.modes)
    if (b === undefined) { problems.push(`mode ${name} (${source}) does not exist`); return undefined }
    return { mode: b.mode, source, problems: [...problems, ...b.problems] }
  }
  if (where.remote !== undefined) {
    const r = normRemote(where.remote)
    const row = rows.find(x => x.remote !== undefined && normRemote(x.remote) === r)
    const hit = row && pick(row.mode, 'remote')
    if (hit) return hit
  }
  // shortcut: paths compare case-insensitively (right on Windows and macOS); a case-sensitive Linux pair of folders would collide
  const d = slash(where.dir).replace(/\/+$/, '').toLowerCase()
  const byPath = rows
    .filter(x => x.path !== undefined && (d === x.path.toLowerCase() || d.startsWith(`${x.path.toLowerCase()}/`)))
    .sort((a, b) => (b.path ?? '').length - (a.path ?? '').length)[0]
  const hit = byPath && pick(byPath.mode, 'path')
  if (hit) return hit
  if (typeof global.default_mode === 'string' && global.default_mode !== '') {
    const def = pick(global.default_mode, 'default')
    if (def) return def
  }
  return { source: 'none', problems }
}

// The mode as a config layer the gate merges after the global file: routing, agent caps, rule levels and the lead.
export const modeLayer = (m: Mode): Record<string, unknown> => ({ routing: { ...m.routing }, agent_caps: { ...m.caps }, rules: { ...m.rules }, lead: m.lead })

// The session prompt lines for a mode: which mode and why, the lead, and the hints.
export function modeText(c: ModeChoice): string[] {
  if (c.mode === undefined) return []
  const m = c.mode
  const why = c.source === 'remote' ? 'chosen by git remote' : c.source === 'path' ? 'chosen by folder' : 'the default: this folder has no setting of its own'
  const out = [`How careful: ${m.name} (${why}); work may go to helpers outside Claude: ${m.scope}.`]
  if (m.lead !== '') out.push(`This session is the lead (${m.lead}): it decides and delegates, writes the briefs and checks every answer; no agent runs at the lead's level.`)
  for (const r of ROLES) if (m.hints[r] !== undefined) out.push(`${r}: ${m.hints[r]}`)
  return out
}
