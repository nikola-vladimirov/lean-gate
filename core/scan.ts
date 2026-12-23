// lean-gate core: the machine scan's rules (D3 to D6, D12, D38, D39, D57, D64, D65). Pure: core/scan-cli.mjs looks at the
// machine and writes ~/.claude/lean-gate/machine.json (local only, never synced); bin/lib/delegate.sh asks before every run.

import { isCloud } from './runners.js'

// ---- Tiers (D5, D6, S2): cheapest first. `pay` (pay-per-token, or an auth mode nobody could read) is never delegated to.
export type Tier = 'local' | 'free' | 'subscription' | 'pay'
export const TIER_ORDER: Tier[] = ['local', 'free', 'subscription']
export type Kind = 'read' | 'code' | 'review'
export const KINDS: Kind[] = ['read', 'code', 'review']

export type Model = { id: string; provider: string; tier: Tier; auth: string }

// The tier of one model from its provider and the auth mode the scan read. Unknown auth counts as pay-per-token (S2).
// `goOn`: the global opencode_go key is set (the owner pays the Go subscription). `localPrefixes`: OpenCode providers whose
// base URL is on this machine (an Ollama or LM Studio server set up inside OpenCode).
export function tierOf(provider: string, id: string, auth: string, goOn = false, localPrefixes: string[] = []): Tier {
  switch (provider) {
    case 'lmstudio':
      return 'local'
    case 'ollama':
      return isCloud(id) ? 'free' : 'local'
    case 'opencode': {
      const prefix = id.split('/')[0] ?? ''
      if (prefix === 'opencode' && /-free$/.test(id)) return 'free'
      if (prefix === 'opencode-go') return goOn ? 'subscription' : 'pay'
      return localPrefixes.includes(prefix) && !isCloud(id) ? 'local' : 'pay'
    }
    case 'gemini':
      return auth === 'oauth-personal' ? 'free' : 'pay'
    case 'codex':
      return auth === 'chatgpt' ? 'subscription' : 'pay'
    default:
      return 'pay'
  }
}

// ---- Skill table (D5): shipped in catalog/skills.json, one row per model pattern (`*` matches anything), first match wins.
export type SkillRow = { match: string; read?: number; code?: number; review?: number; note?: string }
export const MIN_SCORE = 3
const glob = (p: string) => new RegExp(`^${p.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*')}$`, 'i')
export function skillScore(rows: SkillRow[], id: string, kind: Kind): number {
  const row = rows.find(r => glob(r.match).test(id))
  return row?.[kind] ?? 5
}

// Models for one kind of work, best first: tier, then skill, then name. Pay-per-token and low scores never appear.
export function rank(models: Model[], rows: SkillRow[], kind: Kind): Model[] {
  return models
    .filter(m => m.tier !== 'pay' && skillScore(rows, m.id, kind) >= MIN_SCORE)
    .sort((a, b) => TIER_ORDER.indexOf(a.tier) - TIER_ORDER.indexOf(b.tier) || skillScore(rows, b.id, kind) - skillScore(rows, a.id, kind) || a.id.localeCompare(b.id))
}

// The proposal the owner approves once per machine (D4): the best model per kind of work, or none.
// A demoted model (D25: the same lesson twice for it) is not proposed while another model qualifies.
export function propose(models: Model[], rows: SkillRow[], demoted: Partial<Record<Kind, string[]>> = {}): Record<Kind, string | undefined> {
  const top = (k: Kind) => lastDemoted(rank(models, rows, k).map(x => x.id), demoted[k] ?? [])[0]
  return { read: top('read'), code: top('code'), review: top('review') }
}
// Demoted ids keep their order among themselves, after every other id.
export const lastDemoted = (ids: string[], demoted: string[]) => [...ids.filter(id => !demoted.includes(id)), ...ids.filter(id => demoted.includes(id))]

// ---- The machine file and the allowlist (D57)

export type Trial = { result: 'pass' | 'fail'; date: string }
export type Found = { name: string; kind: string; path: string; version: string; drivable: boolean }
export type Machine = {
  scanned: string
  signature: string
  found: Found[]
  models: Model[]
  proposal: Record<Kind, string | undefined>
  approved: string[]
  // The owner's pick per kind of work (set on approval: the proposal, or a model named with --for <kind>); tried first.
  prefer: Record<Kind, string | undefined>
  trials: Record<string, Trial>
  confirmedTools: string[]
  // D25: models a repeated lesson demoted for one kind of work; they run last in its chain, even when preferred.
  demoted: Record<Kind, string[]>
  // E16: what the installed Claude Code offers; absent when no Claude Code is here.
  claude?: Claude
}

// ---- Claude Code's own models (E16): asked from the program, so no model name or version is written here.

export type ClaudeModel = { id: string; name: string; description: string }
// `problem` is '' when the program listed its models; else why not, and `models` are the family words.
export type Claude = { version: string; path: string; models: ClaudeModel[]; problem: string }
export const CLAUDE_FAMILIES = ['haiku', 'sonnet', 'opus']
export const familyModels = (): ClaudeModel[] => CLAUDE_FAMILIES.map(f => ({ id: `claude/${f}`, name: '', description: '' }))

// eslint-disable-next-line no-control-regex -- the control characters are what this removes
const plain = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/[\x00-\x1f\x7f]/g, ' ').trim().slice(0, max) : '')
const rec = (v: unknown): Record<string, unknown> => (v !== null && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {})

// The words `claude --model` takes, from a list of {value, displayName, description}; 'default' only names one of the others.
export function claudeModelList(list: unknown): ClaudeModel[] {
  const out: ClaudeModel[] = []
  for (const x of Array.isArray(list) ? list.map(rec) : []) {
    const value = typeof x.value === 'string' && /^[\w.[\]-]{1,60}$/.test(x.value) && x.value !== 'default' ? x.value : undefined
    if (value !== undefined && !out.some(m => m.id === `claude/${value}`)) out.push({ id: `claude/${value}`, name: plain(x.displayName, 60), description: plain(x.description, 200) })
  }
  return out
}

// Claude Code's answer to the initialize request `request`, from its stream-json output; undefined while no line holds it.
export function claudeAnswer(output: string, request: string): Omit<Claude, 'path'> | undefined {
  for (const line of output.split('\n')) {
    let message: Record<string, unknown>
    try {
      message = rec(JSON.parse(line))
    } catch {
      continue
    }
    const response = rec(message.response)
    if (message.type !== 'control_response' || response.request_id !== request) continue
    if (response.subtype !== 'success') return { version: '', models: familyModels(), problem: `Claude Code answered with an error: ${plain(response.error, 200) || 'no reason'}` }
    const answer = rec(response.response)
    const version = plain(answer.claude_code_version, 30)
    const models = claudeModelList(answer.models)
    return models.length > 0 ? { version, models, problem: '' } : { version, models: familyModels(), problem: 'this Claude Code lists no models' }
  }
  return undefined
}

// The scan report's line.
export function claudeLine(c: Claude): string {
  if (c.problem !== '') return `claude: ${c.problem}; the family words ${CLAUDE_FAMILIES.join(', ')}`
  const families = c.models.filter(m => /^claude\/[a-z]+$/.test(m.id))
  const named = families.map(m => `${m.id.slice(7)}${m.name === '' ? '' : ` (${m.name})`}`).join(', ')
  const older = c.models.length - families.length
  return `claude: Claude Code ${c.version || '(version unknown)'} lists ${named}${older > 0 ? ` and ${older} more` : ''}`
}

export const emptyMachine = (): Machine => ({ scanned: '', signature: '', found: [], models: [], proposal: { read: undefined, code: undefined, review: undefined }, approved: [], prefer: { read: undefined, code: undefined, review: undefined }, trials: {}, confirmedTools: [], demoted: { read: [], code: [], review: [] } })

// The machine file as read from disk; anything malformed reads as empty, so a broken file approves nothing.
export function parseMachine(text: string | undefined): Machine {
  const m = emptyMachine()
  let o: Record<string, unknown>
  try {
    const v = JSON.parse(text ?? '') as unknown
    if (v === null || typeof v !== 'object' || Array.isArray(v)) return m
    o = v as Record<string, unknown>
  } catch {
    return m
  }
  const strs = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [])
  if (typeof o.scanned === 'string') m.scanned = o.scanned
  if (typeof o.signature === 'string') m.signature = o.signature
  m.approved = strs(o.approved)
  m.confirmedTools = strs(o.confirmedTools)
  if (Array.isArray(o.models)) {
    for (const x of o.models as Record<string, unknown>[]) {
      if (x && typeof x.id === 'string' && typeof x.provider === 'string' && typeof x.auth === 'string' && ['local', 'free', 'subscription', 'pay'].includes(x.tier as string)) m.models.push({ id: x.id, provider: x.provider, tier: x.tier === 'local' && isCloud(x.id) ? 'free' : (x.tier as Tier), auth: x.auth })
    }
  }
  if (Array.isArray(o.found)) {
    for (const x of o.found as Record<string, unknown>[]) {
      if (x && typeof x.name === 'string' && typeof x.path === 'string') m.found.push({ name: x.name, kind: String(x.kind ?? ''), path: x.path, version: String(x.version ?? ''), drivable: x.drivable !== false })
    }
  }
  if (o.trials && typeof o.trials === 'object') {
    for (const [k, v] of Object.entries(o.trials as Record<string, Record<string, unknown>>)) {
      if (v && (v.result === 'pass' || v.result === 'fail') && typeof v.date === 'string') m.trials[k] = { result: v.result, date: v.date }
    }
  }
  const p = (o.proposal ?? {}) as Record<string, unknown>
  for (const k of KINDS) if (typeof p[k] === 'string') m.proposal[k] = p[k] as string
  const pr = (o.prefer ?? {}) as Record<string, unknown>
  for (const k of KINDS) if (typeof pr[k] === 'string') m.prefer[k] = pr[k] as string
  const dm = (o.demoted ?? {}) as Record<string, unknown>
  for (const k of KINDS) m.demoted[k] = strs(dm[k])
  const c = rec(o.claude)
  if (typeof c.path === 'string') {
    const models = (Array.isArray(c.models) ? c.models.map(rec) : []).flatMap(x => (typeof x.id === 'string' ? [{ id: x.id, name: String(x.name ?? ''), description: String(x.description ?? '') }] : []))
    m.claude = { version: String(c.version ?? ''), path: c.path, models, problem: String(c.problem ?? '') }
  }
  return m
}

// D57 and D5: a model runs only when the scan found it, it is not pay-per-token, the owner approved it and it passed its trial.
export function canRun(m: Machine, id: string): { ok: boolean; why?: string } {
  const model = m.models.find(x => x.id === id)
  if (!model) return { ok: false, why: `${id} was not found by the last scan (lean-gate scan)` }
  if (model.tier === 'pay') return { ok: false, why: `${id} is pay-per-token or its auth mode is unknown; it is never delegated to` }
  if (!m.approved.includes(id)) return { ok: false, why: `${id} is not approved on this machine (lean-gate scan approve ${id})` }
  if (m.trials[id]?.result !== 'pass') return { ok: false, why: `${id} has not passed its trial (lean-gate delegate trial ${id})` }
  return { ok: true }
}

// G3: the order a delegated run tries models for one kind of work: every runnable model, best first. The caller adds the main
// model last (exit 3: do the work here).
export function chain(m: Machine, rows: SkillRow[], kind: Kind): string[] {
  const ranked = rank(m.models, rows, kind).map(x => x.id)
  const p = m.prefer[kind]
  return lastDemoted([...new Set([...(p !== undefined ? [p] : []), ...ranked])], m.demoted[kind]).filter(id => canRun(m, id).ok)
}

// D4: what the scan found, as one string; a new signature means the found tools changed and the proposal needs a new look.
export function signature(found: Found[], models: Model[]): string {
  return [...found.map(f => `${f.name}@${f.version}@${f.path}`), ...models.map(x => `${x.id}:${x.tier}`)].sort().join('|')
}

// Models found that the owner has not approved yet (and that could be approved: not pay-per-token).
export const unapproved = (m: Machine) => m.models.filter(x => x.tier !== 'pay' && !m.approved.includes(x.id)).map(x => x.id)

// ---- Toolchain versions (D39): the project says which versions it supports.

export const parts = (v: string) => (v.match(/\d+/g) ?? []).slice(0, 3).map(Number)
export function compareVersions(a: string, b: string): number {
  const x = parts(a)
  const y = parts(b)
  for (let i = 0; i < 3; i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) - (y[i] ?? 0)
  return 0
}

// The lowest version a constraint allows (`>=8.1`, `^8.1`, `~7.4`, `8.1.*`, `7.4`, `>=18 <21`, `8.1 || 8.2`), or undefined.
export function minVersion(constraint: string): string | undefined {
  const found = constraint.split('||').map(c => /(\d+(?:\.\d+){0,2})/.exec(c.trim())?.[1]).filter((v): v is string => v !== undefined)
  return found.sort(compareVersions)[0]
}

// The minimum version of each tool the project names: a plugin header (`Requires PHP:`), composer.json, package.json engines,
// `.nvmrc`, `.tool-versions`. `files` are the file names (or `plugin.php` for a main plugin file) and their text.
export function requiredVersions(files: { name: string; text: string }[]): Record<string, string> {
  const out: Record<string, string> = {}
  const set = (tool: string, c: string | undefined) => {
    const v = c === undefined ? undefined : minVersion(c)
    if (v !== undefined && out[tool] === undefined) out[tool] = v
  }
  for (const f of files) {
    const base = f.name.split('/').pop() ?? ''
    if (base === 'composer.json' || base === 'package.json') {
      let j: Record<string, Record<string, unknown>>
      try {
        j = JSON.parse(f.text) as Record<string, Record<string, unknown>>
      } catch {
        continue
      }
      if (base === 'composer.json') set('php', typeof j.require?.php === 'string' ? (j.require.php as string) : undefined)
      else set('node', typeof j.engines?.node === 'string' ? (j.engines.node as string) : undefined)
    } else if (base === '.nvmrc') set('node', f.text.trim().replace(/^v/, ''))
    else if (base === '.tool-versions') {
      for (const line of f.text.split('\n')) {
        const [tool, version] = line.trim().split(/\s+/)
        if (tool && version) set(tool === 'nodejs' ? 'node' : tool, version)
      }
    } else if (/\.php$/.test(base)) set('php', /^[ \t/*#@]*Requires PHP:\s*(\S+)/im.exec(f.text)?.[1])
  }
  return out
}

// D39 and G5: the lowest installed version that still meets the minimum runs the tests, the newest installed runs the tools.
// Each answer is a path, so Status can name the binary used.
export function pickVersions(min: string | undefined, installed: { version: string; path: string }[]): { tests?: string; tools?: string } {
  const sorted = [...installed].sort((a, b) => compareVersions(a.version, b.version))
  const ok = min === undefined ? sorted : sorted.filter(i => compareVersions(i.version, min) >= 0)
  return { tests: ok[0]?.path, tools: sorted.at(-1)?.path }
}

// ---- Sandboxed runs (D64): files a brief may hand an outside model.

const DENY: RegExp[] = [
  /(^|\/)\.env(\.[^/]*)?$/i,
  /(^|\/)wp-config\.php$/i,
  /(^|\/)[^/]*ACCESS[^/]*$/,
  /\.(pem|key|p12|pfx|kdbx|keystore|jks)$/i,
  /(^|\/)id_(rsa|dsa|ecdsa|ed25519)(\.pub)?$/i,
  /(^|\/)(credentials|secrets?)(\.[a-z]+)?$/i,
  // Anything in a folder named Credentials: the owner's secrets.
  /(^|\/)credentials\//i,
  /(^|\/)\.(git-credentials|npmrc|pypirc|netrc)$/i,
  /(^|\/)auth\.json$/i,
  /(^|\/)lean-gate\.json$/i,
  /(^|\/)\.git(\/|$)/i,
  /(^|\/)\.ssh\//i,
  /(^|\/)\.htpasswd$/i,
  /(^|\/)\.docker\/config\.json$/i,
  /(^|\/)\.mcp\.json$/i,
]
// Paths are checked with forward slashes; dot-only segments (`..`, `.. `, `...`) are refused, so a brief cannot reach above
// its project. Windows reads a colon past the drive as a stream (`wp-config.php::$DATA`) and drops trailing dots and spaces
// from each segment (`wp-config.php.`), so both name the same file: the colon is refused and the trailing ones stripped.
export const denied = (path: string) => {
  const p = path.replace(/\\/g, '/')
  if (p.replace(/^[A-Za-z]:\//, '').includes(':')) return true
  const segments = p.split('/')
  if (segments.some(s => /^[. ]+$/.test(s) && s !== '.')) return true
  const plain = segments.map(s => s.replace(/[. ]+$/, '')).join('/')
  return DENY.some(re => re.test(plain))
}

// Files a brief asks to have copied into its sandbox: one `@file <path>` line each, relative to the project.
export function briefFiles(brief: string): string[] {
  return [...new Set(brief.replace(/\r/g, '').split('\n').flatMap(l => /^@file\s+(\S.*?)\s*$/.exec(l)?.[1] ?? []))]
}

// The Claude scratchpad root, <drive>:/Claude Sessions/.claude-tmp/, where the lead writes the briefs it sends out, outside the project.
const SCRATCH_ROOT = /^[a-z]:\/Claude Sessions\/\.claude-tmp\//i

// The part of a real path (either slash) below that root, or undefined when it is not below it. The caller still runs `denied` on it.
export function scratchBelow(real: string): string | undefined {
  const p = real.replace(/\\/g, '/')
  const root = SCRATCH_ROOT.exec(p)
  return root === null || root[0].length === p.length ? undefined : p.slice(root[0].length)
}

// The part of a real path below a folder (both real paths), or undefined. A folder on a drive compares without case, as Windows does.
function below(root: string, real: string): string | undefined {
  const r = root.replace(/\\/g, '/').replace(/\/+$/, '')
  const p = real.replace(/\\/g, '/')
  const same = /^[a-z]:/i.test(r) ? p.slice(0, r.length).toLowerCase() === r.toLowerCase() : p.startsWith(r)
  return r !== '' && p.length > r.length + 1 && p[r.length] === '/' && same ? p.slice(r.length + 1) : undefined
}

// Where a brief may lie, by its real place: inside the project, inside a temp folder (the lead writes its briefs there), or below the Claude
// scratchpad root. Gives the path below the folder that holds it and whether that folder is the project, or undefined for any other place.
// The caller still refuses a secret, and a path into shared data the project does not list.
export function briefPlace(real: string, project: string, temps: string[]): { place: string; inProject: boolean } | undefined {
  const inside = below(project, real)
  if (inside !== undefined) return { place: inside, inProject: true }
  for (const temp of temps) {
    const place = below(temp, real)
    if (place !== undefined) return { place, inProject: false }
  }
  const place = scratchBelow(real)
  return place === undefined ? undefined : { place, inProject: false }
}

// ---- The trial (D5): one small brief with an answer a machine can check.

export const TRIAL_BRIEF = [
  'Reply with exactly one line of JSON and nothing else, with these three keys:',
  '"sum": the value of 17 * 23 + 4,',
  '"word": the word gate written backwards,',
  '"list": the numbers 3, 1 and 2 sorted from smallest to largest, as a JSON array.',
].join('\n')

export function trialPassed(answer: string): boolean {
  const m = /\{[^{}]*\}/.exec(answer)
  if (!m) return false
  try {
    const j = JSON.parse(m[0]) as Record<string, unknown>
    return j.sum === 395 && j.word === 'etag' && JSON.stringify(j.list) === '[1,2,3]'
  } catch {
    return false
  }
}
