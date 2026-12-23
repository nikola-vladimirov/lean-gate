// lean-gate core: the host-neutral rule model (3.0, D15 to D18, D49, D61 to D63). No host, engine or node calls: callers pass
// file text in through `RuleIO`. The Claude Code adapter (hooks/gate.ts, hooks/register.tsx) imports this file; the CLI and the
// git hooks run its compiled copy in core/dist (`lean-gate core build` refreshes it).
import { insecureLine } from './release.js'
import { agentsType, LEAN_DIR } from './vault.js'

export type Level = 'off' | 'warn' | 'block'
export const LEVELS: Level[] = ['off', 'warn', 'block']
// 4.0 D11: the words the owner reads for the three levels; the files keep off, warn and block.
export const LEVEL_WORD: Record<Level, string> = { off: 'Off', warn: 'Remind me', block: 'Stop me' }
export const isLevel = (v: unknown): v is Level => v === 'off' || v === 'warn' || v === 'block'
const rank = (l: Level | undefined) => LEVELS.indexOf(l ?? 'off')
export const maxLevel = (a: Level, b: Level): Level => (rank(a) >= rank(b) ? a : b)

export const RULES = [
  'agent-needs-model-effort',
  'no-haiku-coding',
  'free-opencode-only',
  'state-file-fresh',
  'tests-before-done',
  'delegate-more',
  'no-em-dashes',
  'lean-gate-first',
  'ponytail-active',
  'wp-skills-for-wp-code',
  'no-demo-files-public',
  'review-edited-files-only',
  'max-agents',
  'docs-before-builder',
  'changelog-before-tag',
  'push-after-tag',
  'distinctive-session-names',
  'phpcs-before-done',
  'wporg-audit-before-release',
  'tracker-card-first',
  'tracker-git-codes',
  'tracker-sync-after-push',
  'tracker-brief',
  'no-secrets-outward',
  'opencode-routed-work',
  'lead-only',
  'verdict-before-next',
  'output-limiter',
  'read-cache',
  'repeat-to-script',
  'no-typographic-symbols',
  'no-ai-phrases',
  'copy-needs-source',
  'no-open-items',
  'no-unverified-claims',
  'insecure-code',
  'lockfile-with-manifest',
  'fast-checks-before-done',
  'owner-only',
] as const
export type Rule = (typeof RULES)[number]

// Rules that are gone: an old name in a config or a rule file is ignored without a word.
export const RETIRED_RULES = ['release-needs-review']

// The level each built-in rule has before any config file or rule layer speaks (the mode levels' defaults).
export const DEFAULT_LEVELS: Record<string, Level> = {
  'no-em-dashes': 'warn',
  'lean-gate-first': 'block',
  'ponytail-active': 'warn',
  'wp-skills-for-wp-code': 'warn',
  'no-demo-files-public': 'warn',
  'review-edited-files-only': 'warn',
  'agent-needs-model-effort': 'block',
  'no-haiku-coding': 'block',
  'free-opencode-only': 'block',
  'state-file-fresh': 'warn',
  'tests-before-done': 'warn',
  'delegate-more': 'warn',
  'max-agents': 'warn',
  'docs-before-builder': 'warn',
  'changelog-before-tag': 'warn',
  'push-after-tag': 'warn',
  'distinctive-session-names': 'block',
  'phpcs-before-done': 'warn',
  'wporg-audit-before-release': 'warn',
  'tracker-card-first': 'warn',
  'tracker-git-codes': 'warn',
  'tracker-sync-after-push': 'warn',
  'tracker-brief': 'warn',
  'no-secrets-outward': 'block',
  'opencode-routed-work': 'block',
  'lead-only': 'block',
  'verdict-before-next': 'block',
  'output-limiter': 'warn',
  'read-cache': 'warn',
  'repeat-to-script': 'warn',
  'no-typographic-symbols': 'warn',
  'no-ai-phrases': 'warn',
  'copy-needs-source': 'warn',
  'no-open-items': 'warn',
  'no-unverified-claims': 'warn',
  'insecure-code': 'warn',
  'lockfile-with-manifest': 'warn',
  'fast-checks-before-done': 'warn',
  'owner-only': 'block',
}

// The master switch over a rule's own level: off wins, warn turns every block into a warning (D63: off always works).
export function effectiveLevel(mode: Level, own: Level | undefined): Level {
  if (mode === 'off' || own === undefined || own === 'off') return 'off'
  return mode === 'warn' ? 'warn' : own
}

// D62 for a repo's own config file: it may raise a level, never lower it. Returns the levels and the rules it tried to lower.
export function tightenOnly(base: Record<string, Level>, wanted: Record<string, Level>): { levels: Record<string, Level>; ignored: string[] } {
  const levels = { ...base }
  const ignored: string[] = []
  for (const [k, v] of Object.entries(wanted)) {
    if (rank(v) > rank(levels[k])) levels[k] = v
    else if (rank(v) < rank(levels[k])) ignored.push(k)
  }
  return { levels, ignored }
}

// ---- Rule files (layers and packs)

// hard: the plugin's own hard rules; global: the vault's RULES.md (and ~/.claude/lean-gate/rules/*.md until migrated); group: a RULES.md in a parent folder;
// pack: a pack the project lists; repo: the project's AGENTS.md lines above the generated block.
export type LayerKind = 'hard' | 'global' | 'group' | 'pack' | 'repo'
// `phrase`: the line is a banned phrase (D59) for that language (`any` when none is given), not a rule to follow.
export type RuleLine = { text: string; gate?: string; level?: Level; hard: boolean; phrase?: string }
export type Layer = { name: string; kind: LayerKind; shareable: boolean; rules: RuleLine[]; packs: string[] }

export const BLOCK_START = '<!-- lean-gate rules: start -->'
export const BLOCK_END = '<!-- lean-gate rules: end -->'
const SHAREABLE = /<!--\s*lean-gate:\s*shareable\s*-->/i
const TAG = /\[(hard|gate:\s*([a-z0-9][a-z0-9-]{0,60})\s*(?:,\s*(off|warn|block))?)\]/gi
const PACKS = /^[-*]?\s*lean-gate packs:\s*(.+)$/i
const PHRASE = /\[phrase(?:\s*:\s*([a-z]{2,3}))?\]/i
export const PACK_NAME = /^[a-z0-9][a-z0-9-]{0,40}$/

// The file text without the generated block, so compiled lines are never read back as sources.
export function withoutBlock(text: string): string {
  const s = text.indexOf(BLOCK_START)
  const e = text.indexOf(BLOCK_END)
  return s >= 0 && e > s ? text.slice(0, s) + text.slice(e + BLOCK_END.length) : text
}

// One rule per top-level list line (`- ` or `* `), outside fenced code. Tags anywhere on the line: `[hard]` and
// `[gate: <id>, <level>]` (D18); the rest is the rule's text. A file is private unless it holds `<!-- lean-gate: shareable -->` (D61).
export function parseLayer(text: string, name: string, kind: LayerKind): Layer {
  const body = withoutBlock(text.replace(/\r/g, ''))
  const rules: RuleLine[] = []
  const packs: string[] = []
  let fenced = false
  for (const raw of body.split('\n')) {
    if (/^\s*(```|~~~)/.test(raw)) fenced = !fenced
    if (fenced) continue
    const p = PACKS.exec(raw.trim())
    if (p) {
      for (const n of (p[1] ?? '').split(/[,\s]+/)) if (PACK_NAME.test(n.toLowerCase()) && !packs.includes(n.toLowerCase())) packs.push(n.toLowerCase())
      continue
    }
    const m = /^[-*]\s+(.+)$/.exec(raw)
    if (!m) continue
    let gate: string | undefined
    let level: Level | undefined
    let hard = false
    const ph = PHRASE.exec(m[1] ?? '')
    const phrase = ph === null ? undefined : (ph[1] ?? 'any').toLowerCase()
    const textPart = (m[1] ?? '').replace(PHRASE, '').replace(TAG, (_all, inner: string, id?: string, lv?: string) => {
      if (inner.toLowerCase() === 'hard') hard = true
      else if (id !== undefined) {
        gate = id.toLowerCase()
        level = isLevel(lv?.toLowerCase()) ? (lv.toLowerCase() as Level) : undefined
      }
      return ''
    }).replace(/\s+/g, ' ').trim()
    if (textPart === '' && gate === undefined) continue
    rules.push({ text: textPart, gate, level, hard, ...(phrase === undefined ? {} : { phrase }) })
  }
  return { name, kind, shareable: SHAREABLE.test(text), rules, packs }
}

// E6: the vault's RULES.md, split at its headings. Lines under `## For <type>` count only for a project of that type
// (agentsType); the part ends at the next `#` or `##` heading outside a fence. Everything else is common.
export function ruleSections(text: string): { common: string; types: Record<string, string> } {
  const common: string[] = []
  const types: Record<string, string[]> = {}
  let into = common
  let fenced = false
  for (const line of text.replace(/\r/g, '').split('\n')) {
    if (/^\s*(```|~~~)/.test(line)) fenced = !fenced
    const heading = fenced ? null : /^#{1,2}\s+(.+)$/.exec(line)
    if (heading !== null) {
      const type = /^For\s+([a-z][a-z0-9-]{0,40})\s*#*\s*$/i.exec(heading[1] ?? '')?.[1]?.toLowerCase()
      into = type === undefined ? common : (types[type] ??= [])
    }
    into.push(line)
  }
  return { common: common.join('\n'), types: Object.fromEntries(Object.entries(types).map(([k, v]) => [k, v.join('\n')])) }
}

// ---- Precedence (D17, D62)

export type Ignored = { gate: string; layer: string; level: Level; why: string }
export type Resolved = { levels: Record<string, Level>; hardFloor: Record<string, Level>; ignored: Ignored[]; unknown: { gate: string; layer: string }[] }

// Hard rules may come from the plugin, the owner's layers and packs (packs ship with the plugin or sit in ~/.claude, never in a
// repo). A repo's `[hard]` counts as a plain raise, so a cloned repo cannot pin a rule the owner could not lower.
const trustedHard = (k: LayerKind) => k !== 'repo'

// One order for every source, highest first: hard rules, the owner's own levels, global, group folders, packs, repo additions,
// mode levels (D62). `base` is the mode levels (the settings files). Packs and the repo may only raise; group folders (outer to
// inner, so the more specific one wins, D17) and then the global layer may also lower; `own` (the owner's levels in `_lean/` and
// lean-gate.json) wins over every layer, so Stop me or off there counts whatever a pack says, and only what the project's
// .lean-gate.json raised (`raised`) still holds; a hard rule is a floor nothing lowers. `layers` come in any order; gate ids
// that `known` rejects are listed, never applied.
export function resolveLevels(base: Record<string, Level>, layers: Layer[], known: (id: string) => boolean, own: Record<string, unknown> = {}, raised: Record<string, unknown> = {}): Resolved {
  const levels: Record<string, Level> = { ...base }
  const hardFloor: Record<string, Level> = {}
  const ignored: Ignored[] = []
  const unknown: { gate: string; layer: string }[] = []
  const tagged = (kinds: LayerKind[]) => layers.filter(l => kinds.includes(l.kind)).flatMap(l => l.rules.filter(r => r.gate !== undefined).map(r => ({ r, l })))
  for (const { r, l } of tagged(['hard', 'global', 'group', 'pack', 'repo'])) {
    if (!known(r.gate as string)) {
      if (!RETIRED_RULES.includes(r.gate as string)) unknown.push({ gate: r.gate as string, layer: l.name })
    }
    else if ((r.hard || l.kind === 'hard') && trustedHard(l.kind)) hardFloor[r.gate as string] = maxLevel(hardFloor[r.gate as string] ?? 'off', r.level ?? 'block')
  }
  const apply = (kinds: LayerKind[], mayLower: boolean) => {
    for (const { r, l } of tagged(kinds)) {
      const g = r.gate as string
      if (r.level === undefined || !known(g)) continue
      if (rank(r.level) >= rank(levels[g]) || mayLower) levels[g] = r.level
      else ignored.push({ gate: g, layer: l.name, level: r.level, why: `a ${l.kind} may only raise a rule` })
    }
  }
  apply(['repo'], false)
  apply(['pack'], false)
  apply(['group'], true)
  apply(['global'], true)
  for (const [g, v] of Object.entries(own)) if (g in levels && isLevel(v)) levels[g] = maxLevel(v, isLevel(raised[g]) ? raised[g] : 'off')
  for (const [g, floor] of Object.entries(hardFloor)) {
    if (rank(levels[g]) < rank(floor)) {
      for (const l of layers) for (const r of l.rules) if (r.gate === g && r.level !== undefined && rank(r.level) < rank(floor)) ignored.push({ gate: g, layer: l.name, level: r.level, why: 'a hard rule cannot be lowered' })
      levels[g] = floor
    }
  }
  return { levels, hardFloor, ignored, unknown }
}

// ---- Where the layers live and how they load (one place for the adapter and the CLI)

export type RuleIO = { read(path: string): Promise<string | undefined>; list(dir: string): Promise<string[]> }
// vault: the folder holding the workspace's `_lean/` (4.0 P1), when there is one.
export type Where = { project: string; claudeDir: string; pluginRoot: string; vault?: string }
const slash = (p: string) => p.replace(/\\/g, '/').replace(/\/+$/, '')

// The strict parents of a folder, outermost first (`E:/a/b` gives `E:`, `E:/a`).
export function parents(dir: string): string[] {
  const parts = slash(dir).split('/')
  const out: string[] = []
  for (let i = 1; i < parts.length; i++) out.push(parts.slice(0, i).join('/') || '/')
  return out.filter(p => p !== '')
}

// Every layer for a project, in precedence-neutral order (hard, global, groups outer to inner, packs, repo). A pack the project
// names is read from ~/.claude/lean-gate/rules/packs first, then the plugin's packs folder; an unknown pack is reported.
export async function loadLayers(io: RuleIO, w: Where): Promise<{ layers: Layer[]; missingPacks: string[] }> {
  const project = slash(w.project)
  const rulesDir = `${slash(w.claudeDir)}/lean-gate/rules`
  const layers: Layer[] = []
  const add = async (path: string, name: string, kind: LayerKind) => {
    const t = await io.read(path)
    if (t !== undefined) layers.push(parseLayer(t, name, kind))
  }
  await add(`${slash(w.pluginRoot)}/rules/hard.md`, 'hard', 'hard')
  const agents = await io.read(`${project}/AGENTS.md`)
  // E6: <vault>/RULES.md is the global layer. The older homes below are read too until the migration has moved them into it.
  const vaultRules = w.vault === undefined ? undefined : `${slash(w.vault)}/RULES.md`
  // D33: `_lean/rules/global.md`, then `_lean/rules/<type>.md` for the project's type, replace ~/.claude/lean-gate/rules/ when
  // the vault has a global.md; otherwise the old folder is read as before (D3).
  const leanRules = w.vault === undefined ? undefined : `${slash(w.vault)}/${LEAN_DIR}/rules`
  if (leanRules !== undefined && (await io.list(leanRules)).includes('global.md')) {
    await add(`${leanRules}/global.md`, '_lean:rules/global.md', 'global')
    const type = agentsType(agents)
    if (type !== undefined && type !== 'global') await add(`${leanRules}/${type}.md`, `_lean:rules/${type}.md`, 'global')
  } else for (const f of (await io.list(rulesDir)).filter(n => /\.md$/i.test(n)).sort()) await add(`${rulesDir}/${f}`, `global:${f}`, 'global')
  // A parent inside the project's own git repo (a session opened in a package of a monorepo) is that repo's file, so it may only
  // raise (D62); only folders outside the repo are the owner's group folders.
  const all = [...parents(project), project]
  let top: string | undefined
  for (let i = all.length - 1; i >= 0 && top === undefined; i--) if ((await io.list(all[i] as string)).includes('.git')) top = all[i]
  for (const p of parents(project)) {
    const inRepo = top !== undefined && (p === top || p.startsWith(`${top}/`))
    if (`${p}/RULES.md` !== vaultRules) await add(`${p}/RULES.md`, `${inRepo ? 'repo' : 'group'}:${p}/RULES.md`, inRepo ? 'repo' : 'group')
    await add(`${p}/docs/RULES.md`, `${inRepo ? 'repo' : 'group'}:${p}/docs/RULES.md`, inRepo ? 'repo' : 'group')
  }
  // The vault's RULES.md, last of the global layers, so it wins over what is not migrated yet.
  const vaultText = vaultRules === undefined ? undefined : await io.read(vaultRules)
  if (vaultText !== undefined) {
    const { common, types } = ruleSections(vaultText)
    const type = agentsType(agents)
    const shareable = SHAREABLE.test(vaultText)
    layers.push({ ...parseLayer(common, 'RULES.md', 'global'), shareable })
    if (type !== undefined && types[type] !== undefined) layers.push({ ...parseLayer(types[type], `RULES.md: For ${type}`, 'global'), shareable })
  }
  const repo = agents === undefined ? undefined : parseLayer(agents, 'repo:AGENTS.md', 'repo')
  const missingPacks: string[] = []
  // D59: the text pack loads for every project, so every layer can add to its phrases; a listed `text` is not read twice.
  for (const n of ['text', ...(repo?.packs ?? []).filter(p => p !== 'text')]) {
    const own = await io.read(`${rulesDir}/packs/${n}.md`)
    const shipped = own ?? (await io.read(`${slash(w.pluginRoot)}/packs/${n}.md`))
    if (shipped === undefined) {
      if (n !== 'text' || repo?.packs.includes('text')) missingPacks.push(n)
    } else layers.push(parseLayer(shipped, `pack:${n}`, 'pack'))
  }
  if (repo !== undefined) layers.push(repo)
  return { layers, missingPacks }
}

// D59: every banned phrase the layers name, any language.
export const layerPhrases = (layers: Layer[]) => [...new Set(layers.flatMap(l => l.rules.filter(r => r.phrase !== undefined).map(r => r.text)))]

// ---- The generated block in AGENTS.md (D16, D61)

const norm = (t: string) => t.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()

// Hard rules first, then the rest in layer order; one line each with its source. The repo's own lines stay above the block, so
// they are not repeated. `shareableOnly` (a public repo) leaves out every private layer.
export function compileBlock(layers: Layer[], levels: Record<string, Level>, shareableOnly: boolean): string {
  const seen = new Set<string>()
  const hard: string[] = []
  const rest: string[] = []
  const phrases = new Map<string, string[]>()
  for (const l of layers) {
    if (l.kind === 'repo' || (shareableOnly && !l.shareable)) continue
    for (const r of l.rules) {
      if (r.phrase !== undefined) {
        const list = phrases.get(r.phrase) ?? []
        if (!list.includes(r.text)) list.push(r.text)
        phrases.set(r.phrase, list)
        continue
      }
      const key = r.gate ?? norm(r.text)
      if (seen.has(key)) continue
      seen.add(key)
      const isHard = (r.hard || l.kind === 'hard') && trustedHard(l.kind)
      const tag = r.gate === undefined ? '' : ` [gate: ${r.gate}, ${levels[r.gate] ?? r.level ?? 'off'}]`
      ;(isHard ? hard : rest).push(`- ${r.text}${isHard ? ' [hard]' : ''}${tag} (from: ${l.name})`)
    }
  }
  return [
    BLOCK_START,
    '## Rules',
    '',
    'Generated by lean-gate from the rule layers: edit the sources, then run `lean-gate rules build`. No project can loosen a [hard] rule; a line with a gate tag is enforced at that level.',
    '',
    ...hard,
    ...rest,
    ...[...phrases].map(([lang, list]) => `- Never write these phrases${lang === 'any' ? '' : ` (${lang})`}: ${list.join('; ')} [gate: no-ai-phrases, ${levels['no-ai-phrases'] ?? 'off'}]`),
    '',
    ...WORKFLOW_CARD,
    '',
    ...CHEAP_CARD,
    BLOCK_END,
  ].join('\n')
}

// D31: the board and lesson formats, so a model without lean-gate can append the same lines lean-gate reads (core/board.ts).
// Plain labelled lines, not bullets: the block's bullets are its rules.
export const WORKFLOW_CARD = [
  '## Board and lessons',
  '',
  'Board: append one line to `docs/BOARD.md` of the main checkout: `- YYYY-MM-DD HH:MM | <who> | <verb> | <card> | <text>`. Verbs: add (a title), move (todo, doing, blocked or done), note, run, verdict.',
  'Delegated runs: each gets a card `D<n>` with a `run` line. The lead judges it with a `verdict` line: accepted, fixed or redone, and fixed or redone say why. Only the lead writes verdicts. No commit, next delegation or done report while a run has no verdict.',
  'Lessons: `- YYYY-MM-DD | <project> | <kind>/<model> | <what to do differently>` under `## Entries` in the lessons file (`lean-gate lessons` names it). The same lesson twice becomes a local rule.',
]

// D28, D29, D33 to D37 for models without lean-gate (D30): the cheapest way to work, after the board and lesson formats.

export const CHEAP_CARD = [
  '## Cheapest way to work',
  '',
  'From cheapest to dearest, take the first that does the job:',
  '1. Know, do not look: the state file, this rules block and the code map answer most questions. A file read this session and unchanged since is not read again.',
  '2. Find before reading: grep for the symbol, then read only that range. Never a whole file over about 300 lines.',
  '3. Delegate by path: reading, sweeps, fixtures and doc drafts go to the approved outside model with a brief that names files; its answer is capped and starts with a summary.',
  '4. One script, one call: a multi-step job (SSH, WP-CLI, a build) is one script that prints a summary; full output goes to a file read by range. A sequence run a third time becomes a script in `tools/`.',
  '5. Limit every output: head or tail, `--fields`, a count format, or a file.',
  '6. Cheapest channel per job: WP-CLI over SSH with `--fields` for site reads, MCP or abilities for builder writes, raw file edits last. MCP servers are on only for the task that needs them, with pinned versions.',
  '7. Claude agents last: a subagent only for work an outside model cannot do well (design, security, review), with the routed model and effort.',
  '8. Fresh session at the limit: update the state file, then start a new session from a 120-word brief.',
]

// The file with its block replaced, or the block appended when there is none. Nothing outside the markers changes.
export function applyBlock(text: string, block: string): string {
  const s = text.indexOf(BLOCK_START)
  const e = text.indexOf(BLOCK_END)
  if (s >= 0 && e > s) return text.slice(0, s) + block + text.slice(e + BLOCK_END.length)
  return text === '' ? `${block}\n` : `${text.replace(/\n*$/, '\n\n')}${block}\n`
}

// ---- Changed-line checks and waivers (D50, D63)

export type AddedLine = { file: string; line: number; text: string }

// Added lines of a unified diff (any context size), with the new file's line numbers. Deleted files add nothing.
export function addedLines(diff: string): AddedLine[] {
  const out: AddedLine[] = []
  let file = ''
  let n = 0
  // The lines of the current hunk still to come: inside one, a line that starts with +++ is an added line, not a file name (a
  // message about it must never show it).
  let olds = 0
  let news = 0
  for (const raw of diff.replace(/\r/g, '').split('\n')) {
    if (olds <= 0 && news <= 0) {
      if (raw.startsWith('+++ ')) {
        const p = raw.slice(4).trim()
        file = p === '/dev/null' ? '' : p.replace(/^b\//, '')
        continue
      }
      const h = /^@@ -\d+(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/.exec(raw)
      if (h) {
        olds = Number(h[1] ?? 1)
        n = Number(h[2])
        news = Number(h[3] ?? 1)
        continue
      }
    }
    if (raw.startsWith('+')) {
      if (file !== '') out.push({ file, line: n++, text: raw.slice(1) })
      news--
    } else if (raw.startsWith('-')) olds--
    else if (raw.startsWith(' ')) {
      n++
      olds--
      news--
    }
  }
  return out
}

// An inline waiver passes one line for one rule: `lean-gate: allow <rule> <reason>`, the reason at least 8 characters.
const WAIVER = /lean-gate:\s*allow\s+([a-z0-9-]+)\s+(\S.{7,}?)\s*(?:\*\/|-->|$)/i
// The regex runs from the marker on, at most 500 characters: on a whole long line its lazy tail is quadratic.
const waiverMatch = (text: string) => {
  const at = text.toLowerCase().indexOf('lean-gate:')
  return at < 0 ? null : WAIVER.exec(text.slice(at, at + 500))
}
export function waiverFor(text: string, rule: string): string | undefined {
  const m = waiverMatch(text)
  return m && m[1]?.toLowerCase() === rule ? (m[2] ?? '').trim() : undefined
}

// no-secrets-outward: key-shaped strings, each with a name the message can use instead of the secret itself.
// A hardcoded value counts only when it mixes lower case, upper case and digits (an option name or nonce action does not), and a
// PEM header only with key data after it (code that builds a PEM does not), on the next line or after a \n in a JSON string. The
// lookaheads stop at 200 characters: on one long word full of `token=` they would take minutes, and a hook that waits lets the call pass.
const anyCase = (s: string) => s.replace(/[a-z]/g, c => `[${c}${c.toUpperCase()}]`)
const SECRETS: [string, RegExp][] = [
  ['a Stripe live key', /\b(sk|rk)_live_[A-Za-z0-9]{16,}/g],
  ['a webhook secret', /whsec_[A-Za-z0-9]{16,}/g],
  ['a private key', /-----BEGIN [A-Z ]{0,20}PRIVATE KEY-----(?:\s|\\[rn])*[A-Za-z0-9+/]{40}/g],
  ['a GitHub token', /gh[pousr]_[A-Za-z0-9]{30,}/g],
  ['a GitHub token', /github_pat_[A-Za-z0-9_]{30,}/g],
  ['an AWS key', /AKIA[0-9A-Z]{16}/g],
  ['a Slack token', /xox[baprs]-[A-Za-z0-9-]{10,}/g],
  ['an Anthropic key', /sk-ant-[A-Za-z0-9_-]{20,}/g],
  ['a GitLab token', /glpat-[A-Za-z0-9_-]{20,}/g],
  ['an OpenAI key', /\bsk-(proj|svcacct|admin)-[A-Za-z0-9_-]{20,}/g],
  ['a Google API key', /\bAIza[0-9A-Za-z_-]{35}\b/g],
  ['an npm token', /\bnpm_[A-Za-z0-9]{36}\b/g],
  ['a bearer token', /\bBearer\s+(?=[A-Za-z0-9._~+/-]*\d)(?=[A-Za-z0-9._~+/-]*[A-Za-z])[A-Za-z0-9._~+/-]{24,}=*/g],
  // Unquoted: API_KEY=..., password: ... (YAML, .env). The same mixed-case-and-digit test keeps option names and words out.
  ['a hardcoded secret', new RegExp(`${anyCase('(api[_-]?key|secret|token|password|passwd)')}["']?\\s*[:=]\\s*(?=[^\\s"']{0,200}[a-z])(?=[^\\s"']{0,200}[A-Z])(?=[^\\s"']{0,200}\\d)[A-Za-z0-9_\\-+/=]{20,}`, 'g')],
  ['a hardcoded secret', new RegExp(`${anyCase('(api[_-]?key|secret|token|password)')}["']?\\s*[:=]\\s*["'](?=[^"']{0,200}[a-z])(?=[^"']{0,200}[A-Z])(?=[^"']{0,200}\\d)[A-Za-z0-9_-]{20,}["']`, 'g')],
]
const PLACEHOLDER = /example|xxxx|dummy|fake|0000/i
// The name of the first real key-shaped string in the text, never the string: a placeholder (EXAMPLE, xxxx, dummy, ...) passes.
export function secretKind(text: string): string | undefined {
  for (const [kind, re] of SECRETS) for (const m of text.matchAll(re)) if (!PLACEHOLDER.test(m[0])) return kind
  return undefined
}

// The rules a single added line can be checked against; each answers what it found, never the matched text.
export const LINE_CHECKS: Record<string, (text: string, file: string) => string | undefined> = {
  'no-secrets-outward': text => secretKind(text),
  'no-em-dashes': text => (text.includes(String.fromCharCode(0x2014)) ? 'an em dash' : undefined),
  // D43: request input reaching eval, a shell, SQL or the page; a pack sets the level (wordpress: block).
  'insecure-code': (text, file) => insecureLine(text, file),
}

export type Finding = { rule: string; level: Level; file: string; line: number; detail: string; waiver?: string }

// Every line check whose rule is on, over the changed lines only. A waived line is returned apart, for the release review.
export function checkLines(lines: AddedLine[], levels: Record<string, Level>, mode: Level): { findings: Finding[]; waived: Finding[] } {
  const findings: Finding[] = []
  const waived: Finding[] = []
  for (const [rule, check] of Object.entries(LINE_CHECKS)) {
    const level = effectiveLevel(mode, levels[rule])
    if (level === 'off') continue
    for (const [i, l] of lines.entries()) {
      // A key's body stands under its header line, so the header is read with the line after it.
      const next = lines[i + 1]
      const text = /PRIVATE KEY-----\s*$/.test(l.text) && next?.file === l.file ? `${l.text}\n${next.text}` : l.text
      const detail = check(text, l.file)
      if (detail === undefined) continue
      const w = waiverFor(l.text, rule)
      ;(w === undefined ? findings : waived).push({ rule, level, file: l.file, line: l.line, detail, ...(w === undefined ? {} : { waiver: w }) })
    }
  }
  return { findings, waived }
}

// Every waiver in the added lines, whatever rule it names: the release review lists them all (D63).
export function waivers(lines: AddedLine[]): { file: string; line: number; rule: string; reason: string }[] {
  return lines.flatMap(l => {
    const m = waiverMatch(l.text)
    return m ? [{ file: l.file, line: l.line, rule: (m[1] ?? '').toLowerCase(), reason: (m[2] ?? '').trim() }] : []
  })
}
