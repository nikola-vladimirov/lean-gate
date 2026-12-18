import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register, RenderChildren, SessionMessage, ToolCallInput } from 'claude-code'

import type { LeanGateBand, LeanGateRoute, LeanGateViolation } from '../types/index'
import {
  CODE_EDITED,
  GATED_TOOLS,
  isDelegation,
  ownerOnly,
  CODE_RELEASE,
  RULES,
  ROUTING_KEYS,
  HELPERS,
  parseRegistry,
  projectAt,
  projectMentioned,
  CODING_SECTIONS,
  sectionsFor,
  changelogMissing,
  isBuilderCode,
  readsDocs,
  SHA,
  agentProblems,
  callText,
  customHit,
  demoPaths,
  effective,
  hasEmDash,
  isGitPush,
  isGitCommit,
  shellCommand,
  releaseActions,
  isLeanSkill,
  LEAN_MARKER,
  trackerAt,
  workflowAt,
  trackerRe,
  briefProblems,
  secretKind,
  outwardText,
  gitCalls,
  commitArgs,
  newBranch,
  MATCH_CHARS,
  heredocSubject,
  unknownNames,
  isStateFile,
  isTestCommand,
  needsLimiter,
  proseTarget,
  sequenceKey,
  isCheckCommand,
  isPhpcsCommand,
  isWporgAuditCommand,
  svnCommit,
  vagueCommitMessage,
  isWpCode,
  isWpSkill,
  reviewUnscoped,
  mergeConfig,
  nextLevel,
  norm,
  projectLayer,
  tightenOnly,
  loweredRules,
  opencodeProblem,
  isRunner,
  runnerSections,
  DEFAULT_GO_MODEL,
  parseJson,
  parseStrict,
  releaseAction,
  sha1Hex,
  repoKey,
  statRules,
  statsView,
} from './gate'
import type { Config, Level, Project, Release, RoutingKey } from './gate'
import { readsPrivateInstructions } from './gate'
import { isLevel, layerPhrases, LEVEL_WORD, loadLayers, maxLevel, resolveLevels } from '../core/rules'
import type { Layer } from '../core/rules'
import { findRemote, modeLayer, modeText, resolveMode, OUTSIDE, OUTSIDE_KIND } from '../core/modes'
import type { ModeChoice } from '../core/modes'
import { LEAN_DIR, LEAN_FILES, leanSettings, ownerVault, vaultCandidates, withLean } from '../core/vault'
import { findBoard, parseBoard, splitOpenRuns, STALE_RUN_HOURS } from '../core/board'
import { textHash } from '../core/tokens'
import { insecureLine, manifestsWithoutLock } from '../core/release'
import { isUserFacing, openItemsIn, phrasesIn, proseOnly, symbolsIn } from '../core/prose'
import { DEFAULT_TAB, TABS, TOP_ROW, visibleItems } from '../core/tabs'
import type { TabId } from '../core/tabs'
import { DEMO_PRESETS, GROUP_COLOR, GROUP_HELP, HELPER_LABEL, LEVEL_COLOR, MODEL_COLOR, PACKS, PRESETS, REMINDER_LABEL, REMINDER_RULES, ROUTING_HELP, ROUTING_LABEL, RULE_GROUPS, RULE_INFO, SECTION_COLOR, STATE_FILES, TOP_LEGEND, explainFor } from './text'

const EMPTY: LeanGateBand = {
  details: false,
  route: 'main',
  run: 0,
  lead: 0,
  sub: 0,
  violations: [],
  stateAt: 0,
  codeAt: 0,
  tests: 'none',
  release: 'unknown',
  packs: '',
  memory: '',
  memoryProjects: [],
  dueRepos: [],
  shut: [],
  board: [],
  lessons: [],
  stats: [],
  ptMode: '',
  tools: [],
  proj: '',
  projNew: false,
  projParent: false,
  projHit: null,
  explain: false,
  tab: 'status',
  advanced: false,
  migrateReport: [],
  target: 'global',
  dir: '',
}
const band = atom({ plugin: 'lean-gate', key: 'band' } as const, EMPTY)
const PANE = 'lean-gate'
const TAB_IDS: string[] = TABS.map(t => t.id)
const asObj = (v: unknown): Record<string, unknown> => (typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : {})
// The panel section each tab item (core/tabs.ts) draws; a section whose id is an item id needs no row here.
const SECTION_ITEM: Record<string, string> = {
  project: 'registry', rules: 'rule-levels', builder: 'rule-builder', workflow: 'agents', review: 'review-scope', wpdev: 'wordpress',
  status: 'state-age', mode: 'mode-presets', layers: 'rule-layers',
}

// The route is "main" (no instruction), "free" or "go" (OpenCode), or "<model>:<effort>", the same choices as Model routing.
const ROUTE_MODELS = ['main', 'haiku', 'sonnet', 'opus', 'fable', 'free', 'go']
const EFFORT_LIST = ['low', 'medium', 'high', 'xhigh', 'max']
const routeOk = (v: unknown): v is LeanGateRoute => typeof v === 'string' && /^(main|free|go|(haiku|sonnet|opus|fable):(low|medium|high|xhigh|max))$/.test(v)
// What Claude is told to do with work routed to OpenCode: a brief file through the runner, never a Claude agent.
const runnerText = (r: string, k?: RoutingKey) => r === OUTSIDE
  ? `the best approved outside model: write a brief file that names each file it needs on an @file line, run lean-gate delegate run <brief> <output> ${(k && OUTSIDE_KIND[k]) ?? 'read'}, then verify the output before using it; do not start a Claude agent for that work`
  : `OpenCode ${r === 'go' ? 'Go (your subscription)' : 'free models'}: write a brief file and run lean-gate delegate run <brief> <output> ${r}, then verify the output before using it; do not start a Claude agent for that work`
const routeText = (r: LeanGateRoute) => (isRunner(r) ? runnerText(r) : r)
// What a routing button steps through; a value typed into the config by hand is kept until the button is pressed.
const MODEL_NAMES = ['haiku', 'sonnet', 'opus', 'fable', 'free', 'go'] as const
// Sends work to a runner: it counts as delegation, so the read run starts over.
const EFFORTS = ['low', 'medium', 'high', 'xhigh', 'max'] as const
const AGENT_LIMITS = [0, 2, 3, 4, 6, 8] as const
const SECTION_CAPS = [0, 1, 2, 3, 4, 6] as const
const DELEGATE_AFTER = [4, 6, 8, 12, 16] as const
const CONTEXT_LIMITS = [200000, 300000, 500000, 1000000] as const
// D22: per-edit rules whose warning is logged once a session per file.
const LOG_ONCE = new Set(['tracker-card-first'])
// Rules that only ever warn (they run after the work), so a block override has nothing to act on.
const WARN_ONLY = new Set(['state-file-fresh', 'tests-before-done', 'phpcs-before-done', 'push-after-tag', 'tracker-sync-after-push'])
// Rule 8 counts reading tools only: Bash is neither counted nor ever denied.
const DELEGATE = new Set(['Read', 'Grep', 'Glob'])
const TOOL_MS = 3000
const OTHER_MS = 5000
const TOOL_RUN_MS = 180000
const GIT_BASH = 'C:/Program Files/Git/bin/bash.exe'
const LOG_LINES = 2000

const cut = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s)
const age = (ms: number) => (ms < 60000 ? '<1m' : ms < 3600000 ? `${Math.floor(ms / 60000)}m` : `${Math.floor(ms / 3600000)}h${Math.floor((ms % 3600000) / 60000)}m`)
const kilo = (n: number) => (n >= 1000 ? `${Math.round(n / 1000)}k` : String(n))
const base = (path: string) => norm(path).replace(/\/+$/, '').split('/').pop() ?? path

// Persisted state from any older version: every field is checked, so nothing throws or turns into NaN.
function sane(raw: unknown): LeanGateBand {
  const r = typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {}
  const num = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) ? v : d)
  const oneOf = <T extends string>(v: unknown, all: readonly T[], d: T): T => (all.includes(v as T) ? (v as T) : d)
  const rows = Array.isArray(r.violations) ? r.violations : []
  const violations = rows
    .filter((v): v is LeanGateViolation => typeof v === 'object' && v !== null && typeof v.rule === 'string' && typeof v.action === 'string' && typeof v.detail === 'string' && Number.isFinite(v.at))
    .slice(-50)
  return {
    details: r.details === true,
    route: routeOk(r.route) ? r.route : 'main',
    run: num(r.run, 0),
    lead: num(r.lead, 0),
    sub: num(r.sub, 0),
    violations,
    stateAt: num(r.stateAt, 0),
    codeAt: num(r.codeAt, 0),
    tests: oneOf(r.tests, ['none', 'pass', 'fail'] as const, 'none'),
    release: oneOf(r.release, ['unknown', 'due', 'ok'] as const, 'unknown'),
    packs: typeof r.packs === 'string' ? r.packs : '',
    memory: typeof r.memory === 'string' ? r.memory : '',
    memoryProjects: Array.isArray(r.memoryProjects) ? r.memoryProjects.filter((n): n is string => typeof n === 'string').slice(0, 12) : [],
    dueRepos: Array.isArray(r.dueRepos) ? r.dueRepos.filter((n): n is string => typeof n === 'string').slice(0, 40) : [],
    shut: Array.isArray(r.shut) ? r.shut.filter((n): n is string => typeof n === 'string').slice(0, 40) : [],
    board: Array.isArray(r.board) ? r.board.filter((n): n is string => typeof n === 'string').slice(0, 16) : [],
    ptMode: typeof r.ptMode === 'string' ? r.ptMode : '',
    tools: Array.isArray(r.tools) ? r.tools.filter((n): n is string => typeof n === 'string').slice(0, 8) : [],
    proj: typeof r.proj === 'string' ? r.proj : '',
    projNew: r.projNew === true,
    projParent: r.projParent === true,
    projHit: typeof (r.projHit as { name?: unknown } | null)?.name === 'string' && typeof (r.projHit as { path?: unknown }).path === 'string' ? (r.projHit as { name: string; path: string }) : null,
    explain: r.explain === true,
    tab: TAB_IDS.includes(r.tab as TabId) ? (r.tab as TabId) : DEFAULT_TAB,
    advanced: r.advanced === true,
    migrateReport: Array.isArray(r.migrateReport) ? r.migrateReport.filter((l): l is string => typeof l === 'string').slice(0, 200) : [],
    target: r.target === 'project' ? 'project' : 'global',
    lessons: Array.isArray(r.lessons) ? r.lessons.filter((n): n is string => typeof n === 'string').slice(0, 12) : [],
    stats: Array.isArray(r.stats) ? r.stats.filter((n): n is string => typeof n === 'string').slice(0, 60) : [],
    dir: typeof r.dir === 'string' ? r.dir : '',
  }
}
const load = async ($: EngineInterface): Promise<LeanGateBand> => sane(await read($, band))

// D65 G4: the owner's presses for the one-time machine steps. The desktop app runs no `!` lines from the chat box, so the panel and
// the pill run them; each toasts its result line. One run at a time per command: a double press must not migrate twice.
const ownerRunning = new Set<string>()
async function ownerRun($: EngineInterface, command: string, ms: number, pick: (out: string[]) => string | undefined): Promise<string[]> {
  if (ownerRunning.has(command)) {
    $.ui.toast(`lean-gate: ${command} is already running`)
    return []
  }
  ownerRunning.add(command)
  try {
    $.ui.toast(`lean-gate: running ${command}`)
    const r = await shell($, norm(await $.session.cwd()), command, ms)
    const out = `${r?.stdout ?? ''}\n${r?.stderr ?? ''}`.trim().split('\n').filter(Boolean)
    const line = r === undefined ? 'lean-gate not found or timed out' : (pick(out) ?? out.at(-1) ?? 'done')
    $.ui.toast(`lean-gate: ${r !== undefined && r.exitCode !== 0 ? 'failed: ' : ''}${cut(line, 120)}`)
    return out
  } finally {
    ownerRunning.delete(command)
    // The markers are files, not state, so the band and the pill are told to draw again.
    $.ui.invalidate('ui.render')
  }
}
async function runMigrateReport($: EngineInterface) {
  const out = await ownerRun($, 'lean-gate migrate', 60000, o => o.find(l => l.startsWith('Files written')))
  // Kept in the band state, so the Status tab redraws with it and Migrate appears.
  if (out.length > 0) await patch($, { migrateReport: out.slice(0, 200) })
}
const runMigrate = ($: EngineInterface) => ownerRun($, 'lean-gate migrate --apply', 120000, out => out.find(l => /^migrated|undo/i.test(l)))
const runSetup = ($: EngineInterface) => ownerRun($, 'lean-gate setup --yes', 180000, out => out.find(l => l === 'setup done'))

// The machine and folder facts the Status tab and the pill share: what waits, and the one next action.
async function statusFacts($: EngineInterface, b: LeanGateBand, cfg: Config) {
  const claude = await claudeDir($)
  const lg = `${claude}/lean-gate`
  const isSetUp = await $.fs.exists(`${lg}/setup-done`).catch(() => false)
  // A machine that never ran 2.x (no global file, no 2.x memory) has nothing to migrate; setup marks it, as session start judges.
  const has2x = (await $.fs.exists(`${claude}/lean-gate.json`).catch(() => false)) || (await $.fs.exists(`${lg}/memory`).catch(() => false))
  const migrated = !has2x || (await $.fs.exists(`${lg}/migrated-3.0`).catch(() => false))
  const registered = b.proj !== '' && cfg.mode_name !== ''
  const now = await $.clock.now()
  const stale = b.codeAt > b.stateAt || (b.stateAt > 0 && now - b.stateAt > 3600000)
  const next = !isSetUp ? 'run lean-gate setup (machine setup, once)'
    : !registered ? 'add this folder as a project (Project tab)'
    : stale ? 'update the state file'
    : b.tests !== 'pass' ? 'run the tests'
    : b.release === 'due' ? 'review before the release'
    : 'nothing waiting'
  return { isSetUp, migrated, registered, stale, next }
}
const patch = ($: EngineInterface, change: Partial<LeanGateBand>) => update($, band, b => ({ ...sane(b), ...change }))

// What the lead session did, kept in module memory and updated before any await, so parallel tool calls cannot lose a count.
type Mem = {
  edited: Set<string>
  stateTouched: boolean
  tested: boolean
  phpcs: boolean
  php: number
  warned: Set<string>
  // D22: warnings already logged this session (rule and detail): a rule that fires on every edit logs each case once.
  logged: Set<string>
  // End-of-turn rules already warned this session, quiet until a turn fixes them.
  nagged: Set<string>
  // Skills loaded this session (kept across turns) and the rule-builder draft the band is editing.
  leanLoaded: boolean
  // The machine setup mark (D65 G4), once seen; the gate blocks only after it.
  setupDone?: boolean
  wpSkill: boolean
  draft: { preset: number; level: Level }
  // Documentation read this session; Agent calls this turn; a tag made and a push done this turn.
  docsRead: boolean
  // D59 a source read this session (copy-needs-source); D60 a live check this turn (no-unverified-claims).
  sourceRead: boolean
  live: boolean
  // D42: a lint, syntax or static check ran this turn (fast-checks-before-done).
  checked: boolean
  // 4.0 D12, D21: a subagent's or delegated run's result came back this turn and no test, check, live run, read or diff followed it.
  unchecked: boolean
  agents: number
  // Agents this turn per routing section, and the sections each call counted toward (so a refused call can be taken back out).
  agentsBy: Record<string, number>
  counted: Map<string, RoutingKey[]>
  tagged: boolean
  pushed: boolean
  // lean-gate audit wporg ran this session (wporg-audit-before-release).
  wporg: boolean
  // Tracker facts by tracker name: when its start ran and whether a card was claimed (this session), the card codes seen, the
  // mirrored docs edited since the last sync that followed a push, the pushes this turn not yet followed by a sync, and the
  // trackers a past turn pushed to without a sync (a sync in any later turn settles them).
  started: Map<string, number>
  claimed: Set<string>
  codes: Set<string>
  mirrored: Set<string>
  trPushed: Set<string>
  unsynced: Set<string>
  // One-shot overrides from the band: the next hit of this rule is allowed (even a block) or blocked (even a warn).
  once: Map<string, 'allow' | 'block'>
  // D29 read cache (path, offset and limit to the text's fingerprint) and D37 repeated command sequences, this session.
  reads: Map<string, string>
  seqs: Map<string, number>
  run: number
  lead: number
  sub: number
  chain: Promise<void>
}

// One queue for every config and log write.
function enqueue<T>(mem: Mem, job: () => Promise<T>): Promise<T> {
  const run = mem.chain.then(job)
  mem.chain = run.then(
    () => undefined,
    () => undefined
  )
  return run
}

// Windows sets USERPROFILE, not HOME.
// 4.0 D51: Claude Code pointed at a non-Anthropic server (ollama launch claude, a proxy) or running a non-Claude model.
const otherBackend = async ($: EngineInterface): Promise<boolean> => {
  const base = (await $.env.get('ANTHROPIC_BASE_URL')) ?? ''
  if (base !== '' && !/^https:\/\/([a-z0-9-]+\.)*anthropic\.com(\/|$)/i.test(base)) return true
  const model = await $.session.model().catch(() => '')
  return model !== '' && !/claude|opus|sonnet|haiku|fable/i.test(model)
}
const home = async ($: EngineInterface) => (await $.env.get('HOME')) ?? (await $.env.get('USERPROFILE'))
const claudeDir = async ($: EngineInterface) => norm((await $.env.get('CLAUDE_CONFIG_DIR')) ?? `${await home($)}/.claude`)

type Read = { kind: 'missing' } | { kind: 'error' } | { kind: 'ok'; text: string }

// A missing file and an unreadable one are different things: only the first is "nothing there".
async function readFile($: EngineInterface, path: string): Promise<Read> {
  try {
    if (!(await $.fs.exists(path))) return { kind: 'missing' }
    const text = await $.fs.read(path)
    return typeof text === 'string' ? { kind: 'ok', text } : { kind: 'error' }
  } catch {
    return { kind: 'error' }
  }
}
const readText = async ($: EngineInterface, path: string) => {
  const r = await readFile($, path)
  return r.kind === 'ok' ? r.text : undefined
}

// 4.0 P1, D22: the nearest folder holding the owner's `_lean/` for the session's folder. A `_lean/` inside a repo came with a clone,
// so core/vault.ts ownerVault skips it. That rule is sync: the engine is asked about every path it may look at, all at once, then the
// rule runs on the answers. Not cached, so an owner's new `_lean/` counts at once.
async function vaultOf($: EngineInterface): Promise<string | undefined> {
  const dir = norm(await $.session.cwd())
  const found = new Set<string>()
  await Promise.all(
    vaultCandidates(dir)
      .flatMap(c => [`${c}/${LEAN_DIR}`, `${c}/.git`])
      .map(async p => {
        if (await $.fs.exists(p).catch(() => false)) found.add(p)
      })
  )
  return ownerVault(dir, p => found.has(p))
}

// The global settings (`_lean/` first, then lean-gate.json) and the session project's file as JSON objects; a missing or bad
// file reads as {} (defaults).
const layers = async ($: EngineInterface) => {
  const text = async (path: string) => readText($, path).then(t => t ?? '')
  const vault = await vaultOf($)
  const files = vault === undefined ? {} : Object.fromEntries(await Promise.all(Object.keys(LEAN_FILES).map(async n => [n, await readText($, `${vault}/${LEAN_DIR}/${n}`)] as const)))
  const global = withLean(parseJson(await text(`${await claudeDir($)}/lean-gate.json`)), leanSettings(files))
  return { global, project: parseJson(await text(`${norm(await $.session.cwd())}/.lean-gate.json`)) }
}

// The rule files (hard, global, group folders, packs, AGENTS.md; core/rules.ts) for this folder, kept 30 s so a burst of tool
// calls reads them once.
let ruleCache: { key: string; at: number; layers: Layer[] } | undefined
async function ruleLayers($: EngineInterface): Promise<Layer[]> {
  const project = norm(await $.session.cwd())
  const pluginRoot = norm($.plugin.root ?? '')
  const key = `${project}|${pluginRoot}`
  if (ruleCache?.key === key && Date.now() - ruleCache.at < 30000) return ruleCache.layers
  const io = {
    read: (p: string) => readText($, p),
    // Files, plus a `.git` folder, which marks the repo top for the repo layer (D62).
    list: async (d: string) => (await $.fs.list(d).catch(() => [])).filter(e => e.kind === 'file' || e.name === '.git').map(e => e.name),
  }
  const { layers: ls } = await loadLayers(io, { project, claudeDir: await claudeDir($), pluginRoot, vault: await vaultOf($) })
  ruleCache = { key, at: Date.now(), layers: ls }
  return ls
}

// The folder's mode (D7, D65): git remote, then path, then the default, all from the global file; kept 30 s like the rule layers.
let modeCache: { key: string; at: number; choice: ModeChoice } | undefined
async function folderMode($: EngineInterface, global: Record<string, unknown>): Promise<ModeChoice> {
  const dir = norm(await $.session.cwd())
  const key = `${dir}|${JSON.stringify([global.modes, global.default_mode, global.folder_modes])}`
  if (modeCache?.key === key && Date.now() - modeCache.at < 30000) return modeCache.choice
  const remote = await findRemote(p => readText($, p), dir).catch(() => undefined)
  const choice = resolveMode(global, { remote, dir })
  modeCache = { key, at: Date.now(), choice }
  return choice
}
const modeLayerOf = (c: ModeChoice) => (c.mode === undefined ? {} : modeLayer(c.mode))

// D24: read this folder's board only for a commit, delegation or done report; runs older than STALE_RUN_HOURS are stale and never held.
async function openCards($: EngineInterface): Promise<{ open: string[]; stale: string[] }> {
  const read = (p: string) => readText($, p)
  const isDir = async (p: string) => (await $.fs.exists(p).catch(() => false)) && (await readFile($, p)).kind !== 'ok'
  const file = await findBoard(read, isDir, norm(await $.session.cwd()), (await $.env.get('LEAN_BOARD')) ?? undefined)
  const text = await read(file)
  if (text === undefined) return { open: [], stale: [] }
  const runs = splitOpenRuns(parseBoard(text), await $.clock.now())
  return { open: runs.open.map(r => r.id), stale: runs.stale.map(r => r.id) }
}

// D62: the project file may only raise rule levels; then the rule layers apply in their precedence order. The folder's mode
// merges after the global file, as the owner's own choice.
async function loadConfig($: EngineInterface): Promise<Config> {
  const { global, project } = await layers($)
  const choice = await folderMode($, global).catch((): ModeChoice => ({ source: 'none', problems: [] }))
  const ml = modeLayerOf(choice)
  const c = mergeConfig(global, ml, projectLayer(project))
  c.mode_name = choice.mode?.name ?? ''
  c.workflow = workflowAt(c, await $.session.cwd())
  const g = mergeConfig(global, ml)
  // A repo's limits may only tighten (0 means no limit, the loosest).
  const tight = (a: number, b: number) => (a === 0 ? b : b === 0 ? a : Math.min(a, b))
  c.max_agents = tight(g.max_agents, c.max_agents)
  for (const k of Object.keys(c.agent_caps) as (keyof typeof c.agent_caps)[]) c.agent_caps[k] = tight(g.agent_caps[k], c.agent_caps[k])
  c.delegate_after_lead_calls = Math.min(g.delegate_after_lead_calls, c.delegate_after_lead_calls)
  c.rules = tightenOnly(g.rules, c.rules).levels
  const r = resolveLevels(c.rules, await ruleLayers($).catch(() => []), id => id in c.rules)
  // D62: the owner's own levels (the panel, the global file) rank above packs, so a press can lower what a pack raised; a project's
  // raise and a hard floor still hold.
  const raised = asObj(projectLayer(project).rules)
  for (const [k, v] of Object.entries(asObj(global.rules))) {
    if (!(k in r.levels) || !isLevel(v)) continue
    r.levels[k] = maxLevel(maxLevel(v, isLevel(raised[k]) ? raised[k] : 'off'), r.hardFloor[k] ?? 'off')
  }
  c.rules = r.levels
  return c
}

// The rules this folder's .lean-gate.json asks to turn down against the global file. A repo may only raise a rule (D62), so the
// lowering is ignored, and named so it is never silent.
async function projectLowers($: EngineInterface): Promise<string[]> {
  const { global, project } = await layers($)
  const ml = modeLayerOf(await folderMode($, global).catch((): ModeChoice => ({ source: 'none', problems: [] })))
  return loweredRules(mergeConfig(global, ml), mergeConfig(global, ml, projectLayer(project)))
}

// Rule ids and retired keys in either file that the gate ignores, so a typo or a 1.x leftover is not silent.
async function unknownConfig($: EngineInterface): Promise<string[]> {
  const { global, project } = await layers($)
  return unknownNames(mergeConfig(global, projectLayer(project)), global, project)
}

// Read-modify-write of one config file, keeping unknown keys. A file that is unreadable or not a JSON object is never written.
// The edit also gets the merged config read inside the queue, so two quick presses build on each other.
type Edit = (json: Record<string, unknown>, now: Config) => void
function editFile($: EngineInterface, mem: Mem, dir: string, name: string, label: string, edit: Edit): Promise<void> {
  return enqueue(mem, async () => {
    const file = `${dir}/${name}`
    const r = await readFile($, file)
    let json: Record<string, unknown> | undefined = {}
    if (r.kind === 'ok' && r.text.trim() !== '') json = parseStrict(r.text)
    if (r.kind === 'error' || json === undefined) return $.ui.toast(`lean-gate: ${label} config unreadable, not changed`)
    edit(json, await loadConfig($))
    await $.fs.write(file, `${JSON.stringify(json, null, 2)}\n`)
    $.ui.invalidate('ui.render')
  }).catch(() => undefined)
}
const editGlobal = async ($: EngineInterface, mem: Mem, edit: Edit) => editFile($, mem, await claudeDir($), 'lean-gate.json', 'global', edit)
const editProject = async ($: EngineInterface, mem: Mem, edit: Edit) => editFile($, mem, norm(await $.session.cwd()), '.lean-gate.json', 'project', edit)
// A panel press saves where the Settings switch points. A project file cannot set these keys (it may arrive with a cloned repo), so they go global.
const GLOBAL_ONLY = /^(mode|workflow|custom_rules|demo_pattern|opencode_go)$/
async function editConfig($: EngineInterface, mem: Mem, key: string, edit: Edit): Promise<void> {
  const { target } = await load($)
  return target === 'project' && !GLOBAL_ONLY.test(key) ? editProject($, mem, edit) : editGlobal($, mem, edit)
}

// The violation log has no append, so each row is read, extended and written inside the queue.
// shortcut: two sessions logging in the same instant can drop a row; use $.fs append if the API gets one.
function logRow($: EngineInterface, mem: Mem, row: string): Promise<void> {
  return enqueue(mem, async () => {
    const file = `${await claudeDir($)}/lean-violations.tsv`
    const r = await readFile($, file)
    if (r.kind !== 'error') await $.fs.write(file, `${r.kind === 'ok' ? r.text : ''}${row}\n`)
  }).catch(() => undefined)
}

function trimLog($: EngineInterface, mem: Mem): Promise<void> {
  return enqueue(mem, async () => {
    const file = `${await claudeDir($)}/lean-violations.tsv`
    const r = await readFile($, file)
    if (r.kind !== 'ok') return
    const lines = r.text.split('\n').filter(l => l !== '')
    if (lines.length > LOG_LINES) await $.fs.write(file, `${lines.slice(-LOG_LINES).join('\n')}\n`)
  }).catch(() => undefined)
}

// File names unquoted (a name with non-ASCII letters reads as itself), and a diff the gate reads is plain git output: no external
// diff tool, no colour, whatever the repo or user config says.
const git = ($: EngineInterface, dir: string, ms: number, args: string[], env?: Record<string, string>) =>
  $.process.run(['git', '-c', 'core.quotepath=off', ...(args[0] === 'diff' ? ['diff', '--no-ext-diff', '--no-color', ...args.slice(1)] : args)], { cwd: dir, timeoutMs: ms, ...(env ? { env } : {}) }).catch(() => undefined)
const CODE_GLOBS = ['*.php', '*.js', '*.jsx', '*.ts', '*.tsx', '*.py', '*.sh']

// Git Bash when it is installed (plain `bash` on Windows may be WSL's), else whatever `bash` is on PATH. Git Bash is found at its
// usual place, else next to the git on PATH (a per-user or scoop install); the answer is kept for the session.
let bashFound: string | undefined
async function bashPath($: EngineInterface): Promise<string> {
  if (bashFound !== undefined) return bashFound
  if (await $.fs.exists(GIT_BASH).catch(() => false)) return (bashFound = GIT_BASH)
  const r = await $.process.run(['git', '--exec-path'], { timeoutMs: TOOL_MS }).catch(() => undefined)
  const top = r?.exitCode === 0 ? norm(r.stdout.trim()).replace(/\/(mingw64|mingw32|clangarm64)\/libexec\/git-core\/?$/, '') : ''
  const guess = top !== '' && top !== norm(r?.stdout.trim() ?? '') ? `${top}/bin/bash.exe` : ''
  return (bashFound = guess !== '' && (await $.fs.exists(guess).catch(() => false)) ? guess : 'bash')
}

// `ms` defaults to the short budget of a status read; the panel's tool buttons pass a longer one.
async function shell($: EngineInterface, cwd: string, command: string, ms = OTHER_MS) {
  const bash = await bashPath($)
  // The app does not put the plugin's bin folder on PATH for its own processes, so `lean-gate` is found through the plugin root.
  // The root goes in through the environment, so a quote in the path cannot break the command.
  const pluginRoot = $.plugin.root
  const root = pluginRoot ? 'export PATH="$(cygpath -u "$LG_ROOT" 2>/dev/null || printf %s "$LG_ROOT")/bin:$PATH"; ' : ''
  return $.process.run([bash, '-c', `${root}${command}`], { cwd, timeoutMs: ms, ...(pluginRoot ? { env: { LG_ROOT: norm(pluginRoot) } } : {}) }).catch(() => undefined)
}

// A fingerprint of the uncommitted code: the diff of tracked code files against HEAD, plus the untracked code files' names and sizes.
// '' = no uncommitted code. undefined = git did not answer.
// shortcut: an untracked file edited without changing its size keeps the same fingerprint; hash its content if that matters.
async function workFp($: EngineInterface, repo: string, ms: number): Promise<string | undefined> {
  const [diff, others] = await Promise.all([git($, repo, ms, ['diff', 'HEAD', '--', ...CODE_GLOBS]), git($, repo, ms, ['ls-files', '--others', '--exclude-standard'])])
  if (diff === undefined || others === undefined) return undefined
  const names = others.stdout
    .split('\n')
    .map(f => f.trim())
    .filter(f => CODE_RELEASE.test(f))
    .sort()
    .slice(0, 200)
  if (diff.stdout.trim() === '' && names.length === 0) return ''
  const sizes = await Promise.all(names.map(async n => (await $.fs.stat(`${repo}/${n}`).catch(() => undefined))?.size ?? 0))
  return sha1Hex(`${diff.stdout}\n${names.map((n, i) => `${n}:${sizes[i]}`).join('\n')}`)
}

// The tree git would commit if everything in the working tree were committed now, built in a private index so the repo's own
// index stays untouched. Empty when git cannot say; the "committed after review" path then never matches.
// shortcut: leaves one small <hash>.index file per reviewed repo in lean-review/.
async function workTree($: EngineInterface, repo: string): Promise<string> {
  const env = { GIT_INDEX_FILE: `${await claudeDir($)}/lean-review/${await repoKey(repo)}.index` }
  let out
  for (const step of [['read-tree', 'HEAD'], ['add', '-A'], ['write-tree']]) {
    out = await git($, repo, OTHER_MS, step, env)
    if (out === undefined || out.exitCode !== 0) return ''
  }
  const tree = out?.stdout.trim() ?? ''
  return /^[0-9a-f]{40,64}$/.test(tree) ? tree : ''
}

type Review = 'ok' | 'due' | 'unknown' | 'silent'

// Rule 4's check. unknown = not a repo; silent = git did not answer in time. Both fail open for the caller.
// Due when code changed between the reviewed commit and HEAD, or the uncommitted code is not what was reviewed. Committing exactly
// what was reviewed (HEAD's tree is the reviewed tree, nothing left uncommitted) is not due.
async function reviewState($: EngineInterface, dir: string, ms: number): Promise<Review> {
  const top = await git($, dir, ms, ['rev-parse', '--show-toplevel'])
  if (top === undefined) return 'silent'
  if (top.exitCode !== 0) return 'unknown'
  const repo = norm(top.stdout.trim())
  const r = await readFile($, `${await claudeDir($)}/lean-review/${await repoKey(repo)}.json`)
  const m = r.kind === 'ok' ? parseJson(r.text) : {}
  // The sha goes to git as an argument: it must be hex, never something shaped like an option.
  if (typeof m.sha !== 'string' || !SHA.test(m.sha) || m.repo !== repo || typeof m.fp !== 'string' || typeof m.tree !== 'string') return 'due'
  const [now, tree, names] = await Promise.all([workFp($, repo, ms), git($, repo, ms, ['rev-parse', 'HEAD^{tree}']), git($, repo, ms, ['diff', '--name-only', m.sha, 'HEAD', '--'])])
  if (now === undefined || tree === undefined || names === undefined) return 'silent'
  const committedCode = names.exitCode !== 0 || names.stdout.split('\n').some(f => CODE_RELEASE.test(f.trim()))
  if (!committedCode && now === m.fp) return 'ok'
  if (now !== '' || !SHA.test(m.tree)) return 'due'
  if (tree.stdout.trim() === m.tree) return 'ok'
  // Committed what was reviewed plus non-code files (the changelog a tag asks for, notes): only the code has to match.
  const same = await git($, repo, ms, ['diff', '--quiet', m.tree, 'HEAD', '--', ...CODE_GLOBS])
  return same === undefined ? 'silent' : same.exitCode === 0 ? 'ok' : 'due'
}

// The immediate child folders of a non-repo cwd that are repos with a review due.
async function dueChildren($: EngineInterface, cwd: string): Promise<string[]> {
  const own = await git($, cwd, OTHER_MS, ['rev-parse', '--show-toplevel'])
  if (own === undefined || own.exitCode === 0) return []
  const dirs = (await $.fs.list(cwd).catch(() => [])).filter(f => f.kind === 'dir' && !f.name.startsWith('.')).slice(0, 40)
  const states = await Promise.all(dirs.map(d => reviewState($, `${cwd}/${d.name}`, OTHER_MS)))
  return dirs.filter((_, i) => states[i] === 'due').map(d => d.name)
}

async function refreshRelease($: EngineInterface) {
  const cwd = norm(await $.session.cwd())
  const state = await reviewState($, cwd, OTHER_MS)
  const details = (await load($)).details
  await patch($, { release: state === 'silent' ? 'unknown' : state, ...(details ? { dueRepos: await dueChildren($, cwd) } : {}) })
}

// Writes the reviewed state for the repo at dir; returns its name, or undefined when dir is not a repo.
async function markRepo($: EngineInterface, dir: string): Promise<string | undefined> {
  const top = await git($, dir, OTHER_MS, ['rev-parse', '--show-toplevel'])
  if (top === undefined || top.exitCode !== 0) return undefined
  const repo = norm(top.stdout.trim())
  const file = `${await claudeDir($)}/lean-review/${await repoKey(repo)}.json`
  // The folder has to exist before git writes its private index there; until the real marker lands this one reads as "due".
  await $.fs.write(file, `${JSON.stringify({ repo })}\n`)
  const [head, fp, tree] = await Promise.all([git($, repo, OTHER_MS, ['rev-parse', 'HEAD']), workFp($, repo, OTHER_MS), workTree($, repo)])
  const sha = head?.stdout.trim() ?? ''
  if (head === undefined || head.exitCode !== 0 || !SHA.test(sha) || fp === undefined) return undefined
  await $.fs.write(file, `${JSON.stringify({ repo, sha, tree, fp, at: await $.clock.now() })}\n`)
  return base(repo)
}

// The Reviewed button marks the cwd repo; in a folder that is not a repo it marks nothing.
async function markReviewed($: EngineInterface, cwd: string): Promise<string> {
  const own = await markRepo($, cwd)
  return own !== undefined ? `Marked reviewed: ${own}` : 'cd into a repo, or use a per-repo button in Details'
}

// Project memory for the cwd: its one-line index and the other projects that have notes (to link to). Both come from the CLI.
async function readMemory($: EngineInterface) {
  const cwd = norm(await $.session.cwd())
  const [index, projects] = await Promise.all([shell($, cwd, 'lean-gate memory index'), shell($, cwd, 'lean-gate memory projects')])
  const names = (projects?.stdout ?? '').split('\n').map(l => l.trim().split(/\s+/)[1]).filter((n): n is string => !!n && /^[a-z0-9._-]+$/.test(n))
  await patch($, { memory: cut((index?.stdout ?? '').trim(), 160), memoryProjects: names.slice(0, 12) })
}

// The shared task board and the lessons, as the CLI prints them: a few trimmed lines each, shown in the details.
const lines = (out: string, n: number) => out.split('\n').map(l => cut(l.trim(), 100)).filter(Boolean).slice(0, n)
async function readBoard($: EngineInterface) {
  const r = await shell($, norm(await $.session.cwd()), 'lean-gate board')
  await patch($, { board: r === undefined || r.exitCode ? ['no board here yet: cards appear when work is delegated'] : lines(r.stdout, 16) })
}
async function readLessons($: EngineInterface) {
  const r = await shell($, norm(await $.session.cwd()), 'lean-gate lessons')
  await patch($, { lessons: lines(r?.stdout ?? '', 12) })
}
async function readStats($: EngineInterface) {
  const r = await shell($, norm(await $.session.cwd()), 'lean-gate stats 7')
  await patch($, { stats: lines(r?.stdout ?? '', 60) })
}

// Project registry (~/.claude/lean-projects.json): which project the folder is, and whether a prompt names another one.
// Ponytail mode (the flag file its hooks keep) and the status lines of the vendored tools and PHPCS.
async function readTools($: EngineInterface) {
  const mode = ((await readText($, `${await claudeDir($)}/.ponytail-active`)) ?? 'off').trim() || 'off'
  const r = await shell($, norm(await $.session.cwd()), 'lean-gate vendor status; lean-gate phpcs status; lean-gate tokens --line')
  await patch($, { ptMode: mode, tools: lines(r?.stdout ?? '', 10) })
}
const loadRegistry = async ($: EngineInterface) => parseRegistry((await readText($, `${await claudeDir($)}/lean-projects.json`)) ?? undefined)
const isJsonList = (text: string) => {
  try {
    return Array.isArray(JSON.parse(text))
  } catch {
    return false
  }
}
// A registry that is unreadable or not a JSON list is never rewritten: a hand edit with a typo must not cost every other project.
function editRegistry($: EngineInterface, mem: Mem, edit: (list: Project[]) => Project[]): Promise<void> {
  return enqueue(mem, async () => {
    const file = `${await claudeDir($)}/lean-projects.json`
    const r = await readFile($, file)
    if (r.kind === 'error' || (r.kind === 'ok' && r.text.trim() !== '' && !isJsonList(r.text))) return $.ui.toast('lean-gate: lean-projects.json is unreadable or not a list, not changed')
    await $.fs.write(file, `${JSON.stringify(edit(parseRegistry(r.kind === 'ok' ? r.text : undefined)), null, 2)}
`)
    $.ui.invalidate('ui.render')
  }).catch(() => undefined)
}
const PROJECT_MARKERS = ['AGENTS.md', 'CLAUDE.md', '.git', 'README.md', 'package.json', 'composer.json']
// Registers every immediate child folder that looks like a project (not archives, backups or reference copies).
async function registerChildren($: EngineInterface, mem: Mem): Promise<number> {
  const cwd = norm(await $.session.cwd())
  const dirs = (await $.fs.list(cwd).catch(() => [])).filter(f => f.kind === 'dir' && !f.name.startsWith('.') && !/(-reference|^archive|^backups?)$/i.test(f.name)).slice(0, 60)
  const found: Project[] = []
  for (const d of dirs) {
    const inside = await $.fs.list(`${cwd}/${d.name}`).catch(() => [])
    if (inside.some(f => PROJECT_MARKERS.filter(m => m !== 'README.md').includes(f.name))) found.push({ name: d.name, path: `${cwd}/${d.name}`, aliases: [] })
  }
  let added = 0
  await editRegistry($, mem, list => {
    const fresh = found.filter(p => !list.some(x => x.path.toLowerCase() === p.path.toLowerCase()))
    added = fresh.length
    return [...list, ...fresh]
  })
  return added
}
async function detectProject($: EngineInterface) {
  const cwd = norm(await $.session.cwd())
  const hit = projectAt(await loadRegistry($), cwd)
  const parent = hit !== undefined && hit.path.toLowerCase() !== cwd.replace(/\/+$/, '').toLowerCase()
  // A subfolder of a registered project that has markers of its own can be registered on its own (B4).
  const marked = hit === undefined || parent ? (await $.fs.list(cwd).catch(() => [])).some(f => PROJECT_MARKERS.includes(f.name)) : false
  await patch($, { proj: hit?.name ?? '', projNew: marked, projParent: parent })
}
// Every fact the band shows about the session's folder, read again for the folder the session is in now. Session start runs it,
// and so does a session that moved (/cd, a worktree, the app's directory change) or a surface that attached. One run at a time.
let refreshing: Promise<void> | undefined
function refreshFolder($: EngineInterface): Promise<void> {
  refreshing ??= (async () => {
    // A move while a run reads is read again for the new folder, so the band never mixes two folders (at most three runs).
    for (let i = 0, dir = ''; i < 3; i++) {
      const now = norm(await $.session.cwd())
      if (now === dir) break
      dir = now
      const b = await load($)
      // Tests and the review state belong to the folder they ran in.
      if (b.dir !== '' && b.dir !== dir) await patch($, { tests: 'none', release: 'unknown', dueRepos: [], projHit: null })
      await patch($, { dir })
      await refreshRelease($)
      await readMemory($)
      await readBoard($)
      await readLessons($)
      await readStats($)
      await readTools($)
      await detectProject($)
    }
    $.ui.invalidate('ui.render')
  })().catch(() => undefined).finally(() => { refreshing = undefined })
  return refreshing
}

// A registered project, or a folder with a project marker. Not one: a scratch chat folder, where session rules do not apply
// (unless the Settings scope says everywhere).
async function inProject($: EngineInterface): Promise<boolean> {
  if ((await loadConfig($)).scope === 'everywhere') return true
  const cwd = norm(await $.session.cwd())
  return projectAt(await loadRegistry($), cwd) !== undefined || (await $.fs.list(cwd).catch(() => [])).some(f => PROJECT_MARKERS.includes(f.name))
}
// D8: registered (the project registry) and a mode resolves for this folder (remote, path or the default mode).
const registeredHere = async ($: EngineInterface, cfg: Config) => cfg.mode_name !== '' && projectAt(await loadRegistry($), norm(await $.session.cwd())) !== undefined
// Claude's own files (memory, plans, settings under the Claude folder) and the temp folders are not project work.
async function ownFile($: EngineInterface, path: string): Promise<boolean> {
  const roots = [await claudeDir($), await $.env.get('TEMP'), await $.env.get('TMP'), await $.env.get('TMPDIR')].filter((r): r is string => typeof r === 'string' && r !== '').map(r => norm(r).replace(/\/+$/, '').toLowerCase())
  // Dot segments resolved first: `~/.claude/../work/a.ts` is not Claude's own file.
  const p = norm(path).split('/').reduce<string[]>((out, s) => (s === '..' ? out.slice(0, -1) : s === '.' ? out : [...out, s]), []).join('/').toLowerCase()
  return roots.some(r => p === r || p.startsWith(`${r}/`))
}
// D65 G4: the machine setup mark; once it is there, the mandatory gate may block.
async function setupDone($: EngineInterface, mem: Mem): Promise<boolean> {
  if (mem.setupDone === true) return true
  mem.setupDone = await $.fs.exists(`${await claudeDir($)}/lean-gate/setup-done`).catch(() => false)
  return mem.setupDone
}

// A skill load is kept in this module's memory, which a reload (plugin update, resume) empties; the transcript still has it,
// as a Skill call or, for lean-gate, the session-start marker in a user row (the prompt.attachment hook catches it as it is sent).
// shortcut: after a compaction the old Skill call may be gone from the transcript, so the rule asks for one more load.
async function skillInTranscript($: EngineInterface, matches: (name: string) => boolean, marker?: string): Promise<boolean> {
  const rows: unknown = await $.session.messages().catch(() => [])
  return Array.isArray(rows) && (rows as SessionMessage[]).some(r => (marker !== undefined && r.role === 'user' && r.text.includes(marker)) || (r.role === 'assistant' && r.toolUses.some(u => u.tool === 'Skill' && matches(String(u.input.skill ?? '')))))
}

// A note Claude reads with its next prompt (scripts/pending-note.sh). Appended inside the write queue, so one still unread when the
// next comes is kept, even when two are written at once.
function pendingNote($: EngineInterface, mem: Mem, text: string): Promise<void> {
  return enqueue(mem, async () => {
    const file = `${await claudeDir($)}/lean-gate/pending/${await $.session.id()}.txt`
    const old = (await readText($, file)) ?? ''
    await $.fs.write(file, `${old}${old === '' ? '' : ' '}${text}`)
  })
}

// no-demo-files-public: demo-like paths in the commits a push would send, only when the repo is public. Any failure reads as "none".
// shortcut: needs the gh CLI to learn visibility; without it the rule stays silent.
async function publicDemoFiles($: EngineInterface, dir: string, pattern: string): Promise<string[]> {
  const vis = await $.process.run(['gh', 'repo', 'view', '--json', 'isPrivate', '-q', '.isPrivate'], { cwd: dir, timeoutMs: TOOL_MS }).catch(() => undefined)
  if (vis === undefined || vis.exitCode !== 0 || vis.stdout.trim() !== 'false') return []
  let names = await git($, dir, TOOL_MS, ['diff', '--name-only', '@{u}..HEAD'])
  // No upstream yet: the whole tree is what the push sends.
  if (names === undefined || names.exitCode !== 0) names = await git($, dir, TOOL_MS, ['ls-files'])
  return names === undefined || names.exitCode !== 0 ? [] : demoPaths(names.stdout.split('\n'), pattern).slice(0, 5)
}

// changelog-before-tag: since the last tag, no changelog or readme file changed (committed or not). No tag yet, or git silent: false.
async function changelogUnchanged($: EngineInterface, dir: string): Promise<boolean> {
  const tag = await git($, dir, TOOL_MS, ['describe', '--tags', '--abbrev=0'])
  const last = tag?.exitCode === 0 ? tag.stdout.trim() : ''
  if (!/^[\w./+-]+$/.test(last)) return false
  const names = await git($, dir, TOOL_MS, ['diff', '--name-only', last])
  return names !== undefined && names.exitCode === 0 && changelogMissing(names.stdout.split('\n').filter(f => f.trim() !== ''))
}

// wporg-audit-before-release, one trip per command: a zip, tag, GitHub release or SVN commit of a WordPress.org plugin
// (readme.txt with a Stable tag) needs lean-gate audit wporg earlier in the session or in the same command, and an SVN
// commit needs a message that says what changed (G14).
// shortcut: an svn commit is judged from the session folder and its trunk/; a cd inside the command is not followed.
async function wporgCheck($: EngineInterface, mem: Mem, cfg: Config, cmd: string, rel: Release | undefined): Promise<string | undefined> {
  const svn = svnCommit(cmd)
  if (svn === undefined && (rel === undefined || !/^(zip\.php|git tag|gh release (create|upload))/.test(rel.what))) return undefined
  const cwd = norm(await $.session.cwd())
  let wporg = false
  for (const d of svn !== undefined ? [cwd, `${cwd}/trunk`] : [rel?.dir ?? cwd]) {
    const r = await readFile($, `${d}/readme.txt`)
    if (r.kind === 'ok' && /^Stable tag:/im.test(r.text)) wporg = true
  }
  if (!wporg) return undefined
  const what = svn !== undefined ? 'svn commit' : (rel?.what ?? '')
  const vague = svn?.message !== undefined && vagueCommitMessage(svn.message)
  const unaudited = !mem.wporg && !isWporgAuditCommand(cmd)
  if (!vague && !unaudited) return undefined
  const detail = [vague ? `${what} message "${cut(svn?.message ?? '', 40)}"` : '', unaudited ? `${what} with no lean-gate audit wporg this session` : ''].filter(Boolean).join('; ')
  const why = [vague ? 'WordPress.org SVN is for releases only (G14): commit a finished version with a message that says what changed' : '', unaudited ? 'run lean-gate audit wporg on the release zip (or the plugin folder) and fix what it finds, then release' : ''].filter(Boolean).join('; ')
  return trip($, mem, cfg, 'wporg-audit-before-release', detail, `lean-gate: ${why}`)
}

// Records a violation and returns the deny text when the rule blocks. Warn: allow and toast once per turn.
async function trip($: EngineInterface, mem: Mem, cfg: Config, rule: string, detail: string, message: string, canBlock = true, toast = true): Promise<string | undefined> {
  const level = effective(cfg, rule)
  if (level === 'off') return undefined
  // A one-shot override is spent on the first hit of its rule; a rule that cannot block ignores "block once" and keeps it.
  // Allow once is spent only on a hit that would really have blocked.
  const once = mem.once.get(rule)
  const allow = once === 'allow' && level === 'block' && canBlock
  const forceBlock = once === 'block' && canBlock
  if (allow || forceBlock) mem.once.delete(rule)
  const action = allow ? 'allow-once' : (level === 'block' || forceBlock) && canBlock ? 'block' : 'warn'
  // D22: a per-edit rule's warning for the same file is logged once a session (1046 of 2009 hits in 30 days were repeats).
  // Turn-end reminders keep their own once or every setting, and blocks are always logged.
  const seen = `${rule}\t${detail}`
  if (action === 'warn' && LOG_ONCE.has(rule)) {
    if (mem.logged.has(seen)) return undefined
    mem.logged.add(seen)
  }
  const v: LeanGateViolation = { at: await $.clock.now(), rule, action, detail: detail.slice(0, 200) }
  await update($, band, b => ({ ...sane(b), violations: [...sane(b).violations, v].slice(-50) }))
  const row = [new Date(v.at).toISOString(), base(await $.session.cwd()), rule, action, detail].map(s => s.replace(/[\t\r\n]+/g, ' ')).join('\t')
  await logRow($, mem, row)
  if (action === 'block') return message
  if (action === 'allow-once') return undefined
  // Quiet warnings (Settings): counted and listed, no pop-up.
  if (toast && !cfg.quiet && !mem.warned.has(rule)) {
    mem.warned.add(rule)
    $.ui.toast(`lean-gate: ${rule}: ${cut(detail, 60)}`)
  }
  return undefined
}

// A push of a version-shaped name is a release only when the repo has that tag: a branch called 1.x or v2 is not.
// Git not answering counts as no tag (fails open, as the review check does).
async function tagExists($: EngineInterface, rel: Release | undefined): Promise<Release | undefined> {
  if (rel?.check === undefined) return rel
  const r = await git($, rel.dir, TOOL_MS, ['rev-parse', '-q', '--verify', `refs/tags/${rel.check}`])
  return r?.exitCode === 0 ? rel : undefined
}

// Before the tool runs: returns a deny text, or undefined to let it through.
async function gate($: EngineInterface, mem: Mem, e: ToolCallInput): Promise<string | undefined> {
  const tool = String(e.tool)
  const isLead = e.agentId === undefined

  // Counters first and synchronously: nothing awaited yet, so parallel calls each get their own count.
  const counted = DELEGATE.has(tool) && !readsPrivateInstructions(tool, e as unknown as Record<string, unknown>)
  let before = 0
  if (isLead) {
    if (tool === 'Edit' || tool === 'Write' || isDelegation(shellCommand(tool, e as unknown as Record<string, unknown>) ?? '')) mem.run = 0
    else if (counted) {
      before = mem.run
      mem.run++
      mem.lead++
    }
    if (tool !== 'Agent') void patch($, { run: mem.run, lead: mem.lead, sub: mem.sub }).catch(() => undefined)
  }

  // Skills loaded stay true for the whole session.
  const rec = e as unknown as Record<string, unknown>
  if (isLead && tool === 'Skill') {
    const name = String(rec.skill ?? '')
    if (isLeanSkill(name)) mem.leanLoaded = true
    if (isWpSkill(name)) mem.wpSkill = true
  }

  if (readsDocs(tool, rec)) mem.docsRead = true
  if (['Grep', 'Glob', 'WebFetch', 'WebSearch'].includes(tool) || (tool === 'Read' && !isUserFacing(norm(String(rec.file_path ?? ''))))) mem.sourceRead = true
  if (/Browser|claude-in-chrome|preview_/i.test(tool) || /(^|[\s;&|(])(curl|wget|http|ssh|wp)\s/.test(shellCommand(tool, rec) ?? '')) mem.live = true
  if (isLead && tool === 'Agent') mem.agents++

  const cfg = await loadConfig($)

  if (hasEmDash(tool, rec)) {
    const deny = await trip($, mem, cfg, 'no-em-dashes', `em dash in ${shellCommand(tool, rec) !== undefined ? 'a commit message' : base(String(rec.file_path ?? tool))}`, 'lean-gate: no em dashes; use a colon, a comma or parentheses')
    if (deny !== undefined) return deny
  }

  // The text pack (D59) on prose a call writes or sends: a block stops it, a warning is logged.
  const prose = proseTarget(tool, rec)
  if (prose !== undefined && prose.text !== '') {
    const sym = symbolsIn(prose.text)
    if (sym.length > 0) {
      const deny = await trip($, mem, cfg, 'no-typographic-symbols', `${sym.join(', ')} in ${prose.where}`, `lean-gate: no typographic or decorative symbols in prose (${sym.join(', ')} in ${prose.where}); use plain punctuation and words`)
      if (deny !== undefined) return deny
    }
    if (effective(cfg, 'no-ai-phrases') !== 'off') {
      const hits = phrasesIn(prose.text, layerPhrases(await ruleLayers($).catch(() => [])))
      if (hits.length > 0) {
        const deny = await trip($, mem, cfg, 'no-ai-phrases', `"${hits.slice(0, 3).join('", "')}" in ${prose.where}`, `lean-gate: banned phrase(s) "${hits.join('", "')}" in ${prose.where}; say it plainly`)
        if (deny !== undefined) return deny
      }
    }
  }
  if ((tool === 'Write' || tool === 'Edit' || tool === 'MultiEdit') && !mem.sourceRead && isUserFacing(norm(String(rec.file_path ?? '')))) {
    const deny = await trip($, mem, cfg, 'copy-needs-source', `${base(String(rec.file_path))} written before any source was read`, 'lean-gate: user-facing text starts from a source: read the code, docs or brief it describes first (Read, Grep or WebFetch), and check each feature claim against the code')
    if (deny !== undefined) return deny
  }

  // D43: request input reaching eval, a shell, SQL or the page, in the code an edit writes (the git hook checks commits).
  if ((tool === 'Write' || tool === 'Edit' || tool === 'MultiEdit') && effective(cfg, 'insecure-code') !== 'off') {
    const path = norm(String(rec.file_path ?? ''))
    const hit = (outwardText(tool, rec) ?? '').split('\n').map(l => insecureLine(l, path)).find(d => d !== undefined)
    if (hit !== undefined) {
      const deny = await trip($, mem, cfg, 'insecure-code', `${hit} in ${base(path)}`, `lean-gate: ${hit} in ${base(path)}: sanitize and validate the input, prepare the SQL, escape the output, never eval or shell it`)
      if (deny !== undefined) return deny
    }
  }

  // D44: a commit with a changed manifest and no lockfile beside it, when that folder has one.
  const commitCmd = shellCommand(tool, rec)
  if (commitCmd !== undefined && isGitCommit(commitCmd) && effective(cfg, 'lockfile-with-manifest') !== 'off') {
    const dir = norm(await $.session.cwd())
    const top = (await git($, dir, TOOL_MS, ['rev-parse', '--show-toplevel']))?.stdout?.trim()
    const staged = (await git($, dir, TOOL_MS, ['diff', '--cached', '--name-only']))?.stdout ?? ''
    if (top) {
      const names = staged.split('\n').map(s => s.trim()).filter(Boolean)
      const present = new Set<string>()
      for (const n of names.filter(x => /(^|\/)(package|composer)\.json$/.test(x))) for (const l of ['package-lock.json', 'pnpm-lock.yaml', 'yarn.lock', 'bun.lockb', 'bun.lock', 'composer.lock']) {
        const p = `${n.replace(/[^/]*$/, '')}${l}`
        if (await $.fs.exists(`${norm(top)}/${p}`).catch(() => false)) present.add(p)
      }
      const lone = manifestsWithoutLock(names, p => present.has(p))
      if (lone.length > 0) {
        const deny = await trip($, mem, cfg, 'lockfile-with-manifest', `${lone.join(', ')} staged without its lockfile`, `lean-gate: ${lone.join(', ')} is staged without its lockfile: stage the lockfile too (npm install or composer update writes it)`)
        if (deny !== undefined) return deny
      }
    }
  }

  // Tokens (D29, D36, D37): warnings only, for the lead's own calls.
  const cmdText = shellCommand(tool, rec)
  if (isLead && cmdText !== undefined) {
    const noisy = needsLimiter(cmdText)
    if (noisy !== undefined) await trip($, mem, cfg, 'output-limiter', `${noisy} with no output limiter`, '', false)
    const seq = sequenceKey(cmdText)
    if (seq !== undefined) {
      const times = (mem.seqs.get(seq) ?? 0) + 1
      if (mem.seqs.size < 500 || mem.seqs.has(seq)) mem.seqs.set(seq, times)
      if (times === 3) await trip($, mem, cfg, 'repeat-to-script', `third run of: ${cut(cmdText.replace(/\s+/g, ' '), 60)}`, '', false)
    }
  }
  // shortcut: the engine has no stat, so the file is read to hash it; images, PDFs and archives are skipped, and files over 2 MB
  // are not judged. Upgrade to size and mtime when the engine offers them.
  if (isLead && tool === 'Read' && typeof rec.file_path === 'string' && !/\.(pdf|png|jpe?g|gif|webp|bmp|ico|zip|gz|7z)$/i.test(rec.file_path) && effective(cfg, 'read-cache') !== 'off') {
    const path = norm(rec.file_path)
    const r = await readFile($, path)
    if (r.kind === 'ok' && r.text.length <= 2_000_000) {
      const key = `${path}|${String(rec.offset ?? '')}|${String(rec.limit ?? '')}|${String(rec.pages ?? '')}`
      const hash = textHash(r.text)
      if (mem.reads.get(key) === hash) await trip($, mem, cfg, 'read-cache', `${base(path)} read again, unchanged since this session read it`, '', false)
      mem.reads.set(key, hash)
    }
  }

  // Key-shaped strings never leave in a file, a command or a commit; the message names the kind, never the secret.
  const outward = outwardText(tool, rec)
  if (outward !== undefined && effective(cfg, 'no-secrets-outward') !== 'off') {
    const isShell = shellCommand(tool, rec) !== undefined
    let kind = secretKind(outward)
    let where = isShell ? 'a shell command' : base(String(rec.file_path ?? tool))
    // With -a or a `git add` in the same command (which has not run yet), the unstaged tracked changes are read as well.
    // shortcut: a new file that such a `git add` would stage is not read; untracked files have no diff.
    const calls = isShell && kind === undefined ? gitCalls(outward, await $.session.cwd(), (await home($)) ?? '') : []
    const adds = calls.some(g => g.sub === 'add')
    for (const g of calls) {
      if (g.sub !== 'commit') continue
      for (const args of [['diff', '--cached', '-U0'], ...(adds || commitArgs(g.rest).all ? [['diff', '-U0']] : [])]) {
        const diff = await git($, g.dir, TOOL_MS, args)
        kind = secretKind((diff?.stdout ?? '').slice(0, 2_000_000).split('\n').filter(l => l.startsWith('+') && !l.startsWith('+++')).join('\n'))
        if (kind !== undefined) {
          where = args.includes('--cached') ? 'the staged changes' : 'the changes this commit stages'
          break
        }
      }
      if (kind !== undefined) break
    }
    if (kind !== undefined) {
      const deny = await trip($, mem, cfg, 'no-secrets-outward', `${kind} in ${where}`, `lean-gate: ${kind} in ${where}: keep secrets out of files, commands and commits; read it from an environment variable or a file outside the repo, or write a placeholder`)
      if (deny !== undefined) return deny
    }
  }

  // A new session must be findable later: its title starts with the date and time. A card the user accepts (proposal_id) keeps its own title.
  if ((tool === 'mcp__ccd_session__start_session' || tool === 'mcp__ccd_session__hand_off_to_session') && rec.proposal_id === undefined && !/^(\d{4}-\d{2}-\d{2} \d{2}:\d{2}|\d{2}:\d{2} \d{2}-\d{2}-\d{4}) \S/.test(String(rec.title ?? ''))) {
    const deny = await trip($, mem, cfg, 'distinctive-session-names', 'sub-session title lacks a date and time', 'lean-gate: name the session distinctively: start the title with the date and time (HH:MM DD-MM-YYYY, or YYYY-MM-DD HH:MM), then what it is about')
    if (deny !== undefined) return deny
  }

  // D65 G4: registering folders, mapping modes, the machine setup and model approvals are the owner's, whoever calls.
  const owner = ownerOnly(tool, rec, cmdText === undefined ? '' : norm(await $.session.cwd()))
  if (owner !== undefined) {
    const deny = await trip($, mem, cfg, 'owner-only', `${owner} by Claude`, `lean-gate: ${owner} is the owner's choice: show the dry run and ask; the owner presses its button in the lean-gate panel (Status tab) or runs the command in a terminal`)
    if (deny !== undefined) return deny
  }

  // D8: in a folder the rules judge, no edit, agent or delegation until the skill is loaded and the folder is registered with a
  // mode. Edits of Claude's own files (memory, plans, the scratchpad) stay free. G4: it only warns until the machine setup is done.
  const gated = GATED_TOOLS.has(tool) || isDelegation(cmdText ?? '')
  const editPath = norm(String(rec.file_path ?? rec.notebook_path ?? ''))
  if (isLead && gated && effective(cfg, 'lean-gate-first') !== 'off' && !(editPath !== '' && (await ownFile($, editPath))) && (await inProject($))) {
    const missing: string[] = []
    if (!mem.leanLoaded && !(mem.leanLoaded = await skillInTranscript($, isLeanSkill, LEAN_MARKER))) missing.push('load the lean-gate skill')
    if (!(await registeredHere($, cfg))) missing.push('the owner adds this folder as a project and picks how careful it is (lean-gate project setup --yes, in a terminal)')
    if (missing.length > 0) {
      const what = editPath !== '' ? base(editPath) : tool === 'Agent' || tool === 'Task' ? 'an agent' : 'a delegated run'
      const deny = await trip($, mem, cfg, 'lean-gate-first', `${what} before: ${missing.join('; ')}`, `lean-gate: first ${missing.join(', then ')}. Reads stay allowed; lean-gate project detect shows what setup would record`, await setupDone($, mem))
      if (deny !== undefined) return deny
    }
  }

  if (isLead && (tool === 'Edit' || tool === 'Write')) {
    const path = norm(String(rec.file_path ?? ''))
    if (CODE_EDITED.test(path) && effective(cfg, 'ponytail-active') !== 'off' && ((await readText($, `${await claudeDir($)}/.ponytail-active`))?.trim() ?? 'off') === 'off') {
      const deny = await trip($, mem, cfg, 'ponytail-active', `ponytail is off: ${base(path)}`, 'lean-gate: turn ponytail on (/ponytail full) before editing code')
      if (deny !== undefined) return deny
    }
    if (!mem.wpSkill && isWpCode(path, callText(tool, rec)) && !(mem.wpSkill = await skillInTranscript($, isWpSkill))) {
      const deny = await trip($, mem, cfg, 'wp-skills-for-wp-code', `WordPress code edited with no wp-* skill: ${base(path)}`, 'lean-gate: load the matching wp-* skills before editing WordPress code')
      if (deny !== undefined) return deny
    }
    if (!mem.docsRead && !mem.wpSkill && isBuilderCode(path, callText(tool, rec))) {
      const deny = await trip($, mem, cfg, 'docs-before-builder', `builder or WordPress code edited before reading its docs: ${base(path)}`, 'lean-gate: read the official docs for the part you are changing first (only that part), and note the page')
      if (deny !== undefined) return deny
    }
  }

  // Card work starts on the tracker: any code edit in a tracker folder but a docs file, by the lead or a subagent.
  if ((tool === 'Edit' || tool === 'Write' || tool === 'MultiEdit') && effective(cfg, 'tracker-card-first') !== 'off') {
    const path = norm(String(rec.file_path ?? ''))
    const tr = trackerAt(cfg, path)
    const missing = tr === undefined || !CODE_EDITED.test(path) || trackerRe(tr.docs)?.test(path) === true ? [] : [tr.start_match !== '' && !mem.started.has(tr.name) ? 'start' : '', tr.claim_match !== '' && !mem.claimed.has(tr.name) ? 'card claim' : ''].filter(Boolean)
    if (tr !== undefined && missing.length > 0) {
      const deny = await trip($, mem, cfg, 'tracker-card-first', `${path} edited before the ${tr.name} ${missing.join(' and ')}`, `lean-gate: start the card first: run ${tr.start || 'the tracker start'}, create the card or move it to In Progress, then edit`)
      if (deny !== undefined) return deny
    }
  }

  for (const r of cfg.custom) {
    if (!customHit(r, tool, rec)) continue
    const deny = await trip($, mem, cfg, r.id, r.message || `matched ${r.match}`, `lean-gate: ${r.message || `custom rule ${r.id}`}`)
    if (deny !== undefined) return deny
  }

  if (e.tool === 'Agent') {
    // 4.0 D51: on another backend every subagent runs on that backend too, so the Claude-only model rules are off.
    const claude = !(await otherBackend($))
    if (isLead && cfg.max_agents > 0 && mem.agents > cfg.max_agents) {
      const deny = await trip($, mem, cfg, 'max-agents', `${mem.agents} subagents this turn, the limit is ${cfg.max_agents}`, `lean-gate: at most ${cfg.max_agents} subagents per turn for this project; fold the work into fewer agents`)
      if (deny !== undefined) return deny
    }
    if (isLead && claude) {
      // Count and check in one step, with nothing awaited between, so parallel agents are each counted.
      const hit = sectionsFor(cfg.routing, rec)
      for (const k of hit) mem.agentsBy[k] = (mem.agentsBy[k] ?? 0) + 1
      mem.counted.set(e.tool_use_id, hit)
      const over = hit.find(k => cfg.agent_caps[k] > 0 && (mem.agentsBy[k] ?? 0) > cfg.agent_caps[k])
      if (over !== undefined) {
        const deny = await trip($, mem, cfg, 'max-agents', `${mem.agentsBy[over]} ${cfg.routing[over]} agents this turn, the limit is ${cfg.agent_caps[over]}`, `lean-gate: at most ${cfg.agent_caps[over]} ${cfg.routing[over]} agents per turn; fold the work into fewer agents`)
        if (deny !== undefined) return deny
      }
    }
    if (reviewUnscoped(rec)) {
      const deny = await trip($, mem, cfg, 'review-edited-files-only', cut(String(rec.description ?? 'review agent'), 60), 'lean-gate: scope the review to the edited files (list them or run lean-gate review-scope)')
      if (deny !== undefined) return deny
    }
    const tr = effective(cfg, 'tracker-brief') === 'off' ? undefined : trackerAt(cfg, await $.session.cwd())
    const brief = tr === undefined ? [] : briefProblems(tr, rec)
    if (brief.length > 0) {
      const deny = await trip($, mem, cfg, 'tracker-brief', brief.join('; '), "lean-gate: brief the agent for its card: put the card code and AGENT_NAME in the prompt, and keep any AGENT_MODEL= or AGENT_EFFORT= equal to the call's model and effort")
      if (deny !== undefined) return deny
    }
    // A task routed to OpenCode (the route button) keeps every agent off Claude.
    if (isLead && claude) {
      const { route } = await load($)
      if (isRunner(route)) {
        const deny = await trip($, mem, cfg, 'opencode-routed-work', `agent during a task routed to ${route}`, `lean-gate: this task is routed to ${runnerText(route)}`)
        if (deny !== undefined) return deny
      }
    }
    const runners = runnerSections(cfg.routing)
    const msg = {
      'agent-needs-model-effort': `lean-gate: set model and effort on every subagent (who does what: ${ROUTING_KEYS.map(k => `${k}=${cfg.routing[k]}`).join(', ')})`,
      'no-haiku-coding': 'lean-gate: never use Haiku for coding, pick sonnet or opus',
      'opencode-routed-work': `lean-gate: ${runners.join(', ')} work goes to a helper outside Claude, so a Claude agent must use the model and effort of work Claude does here. For ${runners.map(k => `${k} work: ${runnerText(cfg.routing[k], k)}`).join('; ')}`,
      'lead-only': `lean-gate: ${cfg.lead} is the lead session's level (how careful: ${cfg.mode_name}): only this session runs at it. Give the agent the model and effort of its kind of work, or do the work here`,
    } as const
    for (const p of claude ? agentProblems(e, cfg.routing, cfg.lead) : []) {
      const deny = await trip($, mem, cfg, p.rule, p.detail, msg[p.rule as keyof typeof msg])
      if (deny !== undefined) return deny
    }
  }

  const cmd = shellCommand(tool, rec)
  if (cmd !== undefined) {
    if (effective(cfg, 'verdict-before-next') !== 'off' && (isGitCommit(cmd) || isDelegation(cmd))) {
      const { open, stale } = await openCards($).catch(() => ({ open: [] as string[], stale: [] as string[] }))
      // every commit would otherwise log a violation for the same old card
      const staleNote = `older than ${STALE_RUN_HOURS} h, not held: ${stale.join(', ')}`
      if (stale.length > 0 && !mem.logged.has(`verdict-before-next\t${staleNote}`)) {
        mem.logged.add(`verdict-before-next\t${staleNote}`)
        await trip($, mem, cfg, 'verdict-before-next', staleNote, '', false)
      }
      if (open.length > 0) {
        const deny = await trip($, mem, cfg, 'verdict-before-next', `no result given on ${open.join(', ')}`, `lean-gate: accept, fix or redo the delegated job ${open.join(', ')} first: lean-gate board verdict <id> accepted|fixed|redone [why] (fixed and redone say why; it becomes a lesson)`)
        if (deny !== undefined) return deny
      }
    }
    if (effective(cfg, 'no-demo-files-public') !== 'off' && isGitPush(cmd)) {
      const files = await publicDemoFiles($, norm(await $.session.cwd()), cfg.demo_pattern)
      if (files.length > 0) {
        const deny = await trip($, mem, cfg, 'no-demo-files-public', `public repo would get: ${cut(files.join(', '), 100)}`, 'lean-gate: this push sends demo or scratch files to a public repo; keep it to changelog, readme and descriptions')
        if (deny !== undefined) return deny
      }
    }
    if (effective(cfg, 'tracker-git-codes') !== 'off' && cfg.trackers.length > 0) {
      const calls = gitCalls(cmd, await $.session.cwd(), (await home($)) ?? '')
      // `git add x && git commit`: the add has not run yet, so the tracked changes count as staged.
      const adds = calls.some(g => g.sub === 'add')
      // `git checkout -b <branch> && git commit`: the commit lands on the new branch, by folder.
      const made = new Map<string, string>()
      for (const g of calls) {
        const nb = newBranch(g)
        if (nb !== undefined) made.set(g.dir, nb)
        const tr = g.sub === 'commit' ? trackerAt(cfg, g.dir) : undefined
        if (tr === undefined) continue
        const { subject, all, paths } = commitArgs(g.rest)
        // A commit with pathspecs takes only those paths; otherwise the staged files (and the tracked changes with -a or an add).
        const lists = paths.length > 0 ? [] : await Promise.all([['diff', '--cached', '--name-only'], ...(all || adds ? [['diff', '--name-only']] : [])].map(args => git($, g.dir, TOOL_MS, args)))
        const files = paths.length > 0 ? paths : lists.flatMap(r => (r?.exitCode === 0 ? r.stdout.split('\n') : [])).map(f => f.trim()).filter(Boolean)
        const docs = trackerRe(tr.docs)
        if (docs !== undefined && files.length > 0 && files.every(f => docs.test(f))) continue
        const problems: string[] = []
        const branch = trackerRe(tr.branch) === undefined ? '' : (made.get(g.dir) ?? (await git($, g.dir, TOOL_MS, ['rev-parse', '--abbrev-ref', 'HEAD']))?.stdout.trim() ?? '')
        const shape = `${cfg.person || '<person>'}/<CODE>-<slug>`
        if (branch !== '' && trackerRe(tr.branch)?.test(branch) === false) problems.push(/^(main|master)$/.test(branch) ? `commit on ${branch}: card work goes on ${shape}` : `branch ${branch} is not ${shape}`)
        const s = (subject === '' ? heredocSubject(cmd) : subject)?.slice(0, MATCH_CHARS)
        // A subject the shell builds from a variable ($MSG) is not known here, so it is not judged.
        if (tr.code !== '' && s !== undefined && s !== '' && !s.startsWith('$') && !new RegExp(`^(?:${tr.code})`, 'i').test(s)) problems.push('the commit subject does not start with a card code')
        if (problems.length === 0) continue
        const deny = await trip($, mem, cfg, 'tracker-git-codes', `${tr.name}: ${problems.join('; ')}`, `lean-gate: ${tr.name} card work: ${problems.join('; ')}. Commit on the card's branch with its code first in the subject; a docs-only commit needs neither`)
        if (deny !== undefined) return deny
      }
    }
    const oc = opencodeProblem(cmd, cfg.opencode_go !== '')
    if (oc !== undefined) {
      const deny = await trip($, mem, cfg, 'free-opencode-only', oc, `lean-gate: OpenCode runs must name a free model (the name ends in -free)${cfg.opencode_go === '' ? '' : ' or an opencode-go/ model'}`)
      if (deny !== undefined) return deny
    }
    const relAny = await tagExists($, releaseAction(cmd, await $.session.cwd(), (await home($)) ?? ''))
    if (relAny !== undefined && effective(cfg, 'changelog-before-tag') !== 'off' && !relAny.what.startsWith('git push') && (await changelogUnchanged($, relAny.dir))) {
      const deny = await trip($, mem, cfg, 'changelog-before-tag', `${relAny.what} with no changelog or readme change since the last tag`, 'lean-gate: write the changelog (and readme if behaviour changed) before tagging')
      if (deny !== undefined) return deny
    }
    if (effective(cfg, 'wporg-audit-before-release') !== 'off') {
      const deny = await wporgCheck($, mem, cfg, cmd, relAny)
      if (deny !== undefined) return deny
    }
    const rel = effective(cfg, 'release-needs-review') === 'off' ? undefined : relAny
    if (rel !== undefined) {
      const state = await reviewState($, rel.dir, TOOL_MS)
      // Warn mode allows an unknown repo and logs it; block mode asks for an explicit directory. Git not answering always fails open.
      if (state === 'unknown') {
        const deny = await trip($, mem, cfg, 'release-needs-review', `repo unknown: ${cut(rel.dir, 60)} (${rel.what})`, 'lean-gate: release action with unknown repo: use `git -C <dir> ...` or `cd <dir> &&` in the same command')
        if (deny !== undefined) return deny
      } else if (state === 'silent') await trip($, mem, cfg, 'release-needs-review', `git did not answer for ${cut(rel.dir, 60)} (${rel.what})`, '', false)
      else if (state === 'due') {
        const deny = await trip($, mem, cfg, 'release-needs-review', `${rel.what} in ${cut(rel.dir, 50)}`, `lean-gate: ${rel.what} is blocked until the code changed since the last release is reviewed. Do not retry this command or reword it. Run lean-gate review-scope in \`${rel.dir}\`, review the files it lists (lean-gate audit security and audit perf on them), report the findings, then ask the person to press Reviewed in the lean-gate panel. Only the person can press it; release after they say it is done.`)
        if (deny !== undefined) return deny
      }
    }
  }

  if (isLead && counted) {
    const limit = cfg.delegate_after_lead_calls
    if (before >= limit && effective(cfg, 'delegate-more') === 'block') {
      const deny = await trip($, mem, cfg, 'delegate-more', `${before} reads since the last prompt, edit or agent call`, isRunner(cfg.routing.read) ? `lean-gate: delegate bulk reading to ${runnerText(cfg.routing.read)}` : `lean-gate: delegate bulk reading to a subagent (${cfg.routing.read}), then continue`)
      if (deny !== undefined) return deny
    } else if (before + 1 === limit) await trip($, mem, cfg, 'delegate-more', `${limit} reads in a row, consider a subagent`, '', false)
  }

  if (isLead && tool === 'Agent') {
    mem.sub++
    mem.run = 0
    void patch($, { run: 0, sub: mem.sub }).catch(() => undefined)
  }
  return undefined
}

// After the tool ran: what the turn-end rules and the band need to know.
async function after($: EngineInterface, mem: Mem, e: ToolCallInput, ran: { deny?: string; isError?: true }) {
  if (ran.deny !== undefined) return
  const cmd = shellCommand(String(e.tool), e as unknown as Record<string, unknown>)
  if (cmd !== undefined && !ran.isError) {
    // Every action counts: `git tag v1 && git push origin v1` is a tag and its push.
    for (const found of releaseActions(cmd, await $.session.cwd(), (await home($)) ?? '')) {
      const rel = await tagExists($, found)
      if (rel?.what.startsWith('git tag')) mem.tagged = true
      // Only a push that sends tags publishes the release; a plain push leaves the tag local.
      if (rel?.what === 'git push of tags') mem.pushed = true
    }
    const cfg = await loadConfig($)
    if (cfg.trackers.length > 0) {
      const cwd = await $.session.cwd()
      const now = await $.clock.now()
      // Pushes first, so `git push && <sync>` in one command counts as a sync after the push.
      for (const g of gitCalls(cmd, cwd, (await home($)) ?? '')) {
        const tr = g.sub === 'push' && !g.rest.some(v => v === '--delete' || v === '-d') ? trackerAt(cfg, g.dir) : undefined
        if (tr !== undefined) mem.trPushed.add(tr.name)
      }
      // The patterns come from the config, so they run on capped text, as custom rules do.
      const text = cmd.slice(0, MATCH_CHARS)
      for (const t of cfg.trackers) {
        if (trackerRe(t.start_match)?.test(text)) mem.started.set(t.name, now)
        if (trackerRe(t.claim_match)?.test(text)) mem.claimed.add(t.name)
        // A sync after a push (this turn's, or an earlier turn's left unsynced) settles it and the mirrored edits it carried.
        if (trackerRe(t.sync_match)?.test(text)) {
          const pushed = mem.trPushed.delete(t.name)
          if (mem.unsynced.delete(t.name) || pushed) mem.mirrored.delete(t.name)
        }
      }
      // Card codes named in commands from a tracker folder, for the panel (whole words, as written).
      const here = trackerAt(cfg, cwd)
      for (const m of here === undefined || here.code === '' ? [] : text.matchAll(new RegExp(`\\b(?:${here.code})\\b`, 'g'))) if (mem.codes.size < 12) mem.codes.add(m[0])
      $.ui.invalidate('ui.render')
    }
  }
  if (cmd !== undefined && isCheckCommand(cmd)) mem.checked = true
  if (cmd !== undefined && isTestCommand(cmd)) {
    mem.tested = true
    await patch($, { tests: ran.isError ? 'fail' : 'pass' })
  }
  if (cmd !== undefined && isPhpcsCommand(cmd)) mem.phpcs = true
  if (cmd !== undefined && isWporgAuditCommand(cmd) && !ran.isError) {
    // Only a finished scan counts: its summary line is in the output (a pipe can hide a failed run's exit status).
    const out = (ran as { result?: { stdout?: unknown } }).result?.stdout
    if (typeof out !== 'string' || /WPORG AUDIT: \d+ finding/.test(out)) mem.wporg = true
  }
  const tool = String(e.tool)
  // 4.0 D12, D21: a helper's result counts as checked once a test, check, live run, read or diff follows it; words never count.
  if (!ran.isError && (tool === 'Agent' || tool === 'Task' || (cmd !== undefined && isDelegation(cmd)))) mem.unchecked = true
  else if (['Read', 'Grep', 'Glob'].includes(tool) || /Browser|claude-in-chrome|preview_/i.test(tool)) mem.unchecked = false
  else if (cmd !== undefined && (isTestCommand(cmd) || isCheckCommand(cmd) || /(^|[\s;&|(])(curl|wget|http|ssh|wp)\s|\bgit\s+(diff|show)\b/.test(cmd))) mem.unchecked = false
  if ((tool === 'Edit' || tool === 'Write' || tool === 'MultiEdit') && !ran.isError) {
    const path = norm(String((e as unknown as Record<string, unknown>).file_path ?? ''))
    const now = await $.clock.now()
    const cfg = await loadConfig($)
    const tr = trackerAt(cfg, path)
    if (tr !== undefined && trackerRe(tr.mirrored)?.test(path)) mem.mirrored.add(tr.name)
    if (isStateFile(path, cfg.state_file)) {
      mem.stateTouched = true
      await patch($, { stateAt: now })
    } else if (CODE_EDITED.test(path)) {
      mem.edited.add(path)
      // Code changed after the audit: the release needs a fresh one.
      mem.wporg = false
      // PHPCS is for WordPress code only: a WordPress PHP edit, or any PHP once the WordPress skills are loaded.
      if (/\.php$/i.test(path) && (mem.wpSkill || isWpCode(path, callText(tool, e as unknown as Record<string, unknown>)))) mem.php++
      await patch($, { codeAt: now })
    }
  }
}

export const register: Register = on => {
  const mem: Mem = { edited: new Set(), stateTouched: false, tested: false, phpcs: false, php: 0, warned: new Set(), logged: new Set(), nagged: new Set(), leanLoaded: false, wpSkill: false, draft: { preset: 0, level: 'warn' }, docsRead: false, sourceRead: false, live: false, checked: false, unchecked: false, agents: 0, agentsBy: {}, counted: new Map(), tagged: false, pushed: false, wporg: false, started: new Map(), claimed: new Set(), codes: new Set(), mirrored: new Set(), trPushed: new Set(), unsynced: new Set(), once: new Map(), reads: new Map(), seqs: new Map(), run: 0, lead: 0, sub: 0, chain: Promise.resolve() }
  const resetTurn = () => {
    mem.edited.clear()
    mem.stateTouched = false
    mem.tested = false
    mem.phpcs = false
    mem.php = 0
    mem.tagged = false
    mem.pushed = false
    mem.trPushed.clear()
    mem.warned.clear()
    mem.live = false
    mem.checked = false
    mem.unchecked = false
  }

  on('tool.call', async ($, e, next) => {
    let deny: string | undefined
    try {
      deny = await gate($, mem, e)
    } catch {
      // A rule's own failure never breaks the call.
    }
    if (deny !== undefined) {
      // A denied subagent never ran, so it does not count toward max_agents.
      if (e.tool === 'Agent' && e.agentId === undefined) {
        mem.agents = Math.max(0, mem.agents - 1)
        for (const k of mem.counted.get(e.tool_use_id) ?? []) mem.agentsBy[k] = Math.max(0, (mem.agentsBy[k] ?? 0) - 1)
      }
      mem.counted.delete(e.tool_use_id)
      return { deny }
    }
    const ran = await next(e)
    await after($, mem, e, ran).catch(() => undefined)
    return ran
  }).catch(($, e, next) => next(e))

  on('prompt.submit', async ($, e, next) => {
    mem.run = 0
    mem.agents = 0
    mem.agentsBy = {}
    mem.counted.clear()
    await patch($, { run: 0 }).catch(() => undefined)
    void (async () => {
      const hit = projectMentioned(await loadRegistry($), String((e as { text?: unknown }).text ?? ''), norm(await $.session.cwd()))
      await patch($, { projHit: hit === undefined ? null : { name: hit.name, path: hit.path } })
    })().catch(() => undefined)
    return next(e)
  }).catch(($, e, next) => next(e))

  // The rules run after the turn has completed for everyone else, never in front of it.
  on('turn.complete', async ($, e, next) => {
    const result = await next(e)
    if (e.agentId === undefined) {
      // The turn's facts are taken now; the checks and the git work run after this hook has answered.
      const n = mem.edited.size
      const stateTouched = mem.stateTouched
      const tested = mem.tested
      const live = mem.live
      const checked = mem.checked
      const unchecked = mem.unchecked
      const answer = typeof e.answer === 'string' ? e.answer : ''
      const php = mem.php > 0
      const phpcsRan = mem.phpcs
      const unpushed = mem.tagged && !mem.pushed
      const unsynced = [...mem.trPushed].filter(n => mem.mirrored.has(n))
      for (const name of unsynced) mem.unsynced.add(name)
      resetTurn()
      void (async () => {
        const cfg = await loadConfig($)
        // These rules run after the turn, so they cannot deny anything; Claude reads them with its next prompt instead
        // (scripts/pending-note.sh), since a toast only reaches the person.
        const notes: string[] = []
        const fired: string[] = []
        // D13: each reminder is logged and told to Claude; the owner gets one toast for all of them, below.
        const miss = async (rule: string, detail: string) => {
          const level = effective(cfg, rule)
          if (level === 'off') return
          await trip($, mem, cfg, rule, detail, '', false, false)
          fired.push(rule)
          notes.push(`${rule}: ${detail}${level === 'block' ? ' (set to Stop me: fix this before you report the work done)' : ''}`)
        }
        if (unpushed) await miss('push-after-tag', 'a tag was made this turn and nothing was pushed')
        if (effective(cfg, 'verdict-before-next') !== 'off') {
          const { open } = await openCards($).catch(() => ({ open: [] as string[], stale: [] as string[] }))
          if (open.length > 0) await miss('verdict-before-next', `the delegated job(s) ${open.join(', ')} still wait to be accepted, fixed or redone: lean-gate board verdict <id> accepted|fixed|redone [why], before you report the work done`)
        }
        for (const name of unsynced) await miss('tracker-sync-after-push', `pushed to a ${name} repo after editing mirrored docs, and ${cfg.trackers.find(t => t.name === name)?.sync || 'the tracker sync'} did not run after the push`)
        // Warned once, then quiet until a turn fixes it (touches the state file, runs tests or PHPCS), which re-arms it.
        // A folder that is not a project (a scratch chat) has no state file or tests to keep, so it is never judged.
        const project = n > 0 && (await inProject($))
        const nag = async (rule: string, broken: boolean, fixed: boolean, detail: string) => {
          if (fixed) mem.nagged.delete(rule)
          // The Settings reminder button can make it warn every turn instead.
          const every = cfg.reminders[rule] === 'every'
          if (!broken || !project || (!every && mem.nagged.has(rule))) return
          if (!every) mem.nagged.add(rule)
          await miss(rule, detail)
        }
        await nag('state-file-fresh', !stateTouched, stateTouched, `${n} code file(s) edited, no state file touched`)
        await nag('tests-before-done', !tested, tested, `${n} code file(s) edited, no test command ran`)
        await nag('phpcs-before-done', php && !phpcsRan, phpcsRan, 'PHP files edited, PHPCS did not run')
        await nag('fast-checks-before-done', !checked, checked, `${n} code file(s) edited, no lint or syntax check ran (lean-gate checks fast)`)
        // The final reply (D59 chat flags, D60): flagged for the next turn, never denied.
        if (answer.trim() !== '') {
          if (proseOnly(answer).includes(String.fromCharCode(0x2014))) await miss('no-em-dashes', 'the last reply has em dashes')
          const sym = symbolsIn(answer)
          if (sym.length > 0) await miss('no-typographic-symbols', `the last reply has ${sym.join(', ')}`)
          if (effective(cfg, 'no-ai-phrases') !== 'off') {
            const hits = phrasesIn(answer, layerPhrases(await ruleLayers($).catch(() => [])))
            if (hits.length > 0) await miss('no-ai-phrases', `the last reply says "${hits.slice(0, 3).join('", "')}"`)
          }
          const open = openItemsIn(answer)
          if (open !== undefined) await miss('no-open-items', `the last reply lists "${open}": finish those items, or ask about them instead of listing them`)
        }
        // D12, D21: judged on what ran, not on the reply's words.
        if (unchecked) await miss('no-unverified-claims', 'a subagent or delegated run reported back this turn and nothing checked its result after it (a test, a check, a live run, a read or a diff): check it, or say it was not checked')
        if (notes.length > 0) await pendingNote($, mem, `lean-gate, last turn: ${notes.join('; ')}.`).catch(() => undefined)
        if (fired.length > 0 && !cfg.quiet) $.ui.toast(`lean-gate: ${fired.length === 1 ? 'one reminder' : `${fired.length} reminders`} for Claude: ${fired.join(', ')}`)
        await refreshRelease($)
      })().catch(() => undefined)
    }
    return result
  }).catch(($, e, next) => next(e))

  on('session.end', async ($, e, next) => {
    if (e.reason === 'clear') {
      mem.run = mem.lead = mem.sub = 0
      mem.leanLoaded = mem.wpSkill = mem.docsRead = mem.wporg = mem.sourceRead = mem.live = mem.checked = false
      mem.seqs.clear()
      mem.reads.clear()
      mem.once.clear()
      mem.nagged.clear()
      mem.logged.clear()
      mem.started.clear()
      mem.claimed.clear()
      mem.codes.clear()
      mem.mirrored.clear()
      mem.unsynced.clear()
      await patch($, { lead: 0, sub: 0, run: 0, violations: [] }).catch(() => undefined)
    }
    return next(e)
  }).catch(($, e, next) => next(e))

  on('session.start', async ($, e, next) => {
    const result = await next(e)
    const { panel_start, panel } = await loadConfig($)
    // 4.0 D43: the pill and panel are retired; this line keeps them off unless lean-gate.json has "panel": true (MANUAL: Back to the Claude app only).
    if (panel) await $.command.register({ name: 'lean-gate', description: 'Open the lean-gate panel' }).catch(() => undefined)
    // Settings: open with details, open compact, or stay closed (the Open button above the prompt still shows).
    if (panel && panel_start !== 'closed') {
      await patch($, { details: panel_start === 'details' }).catch(() => undefined)
      void $.ui.open({ id: PANE, title: 'lean-gate' }).then(() => $.ui.invalidate('ui.render')).catch(() => undefined)
    }
    // Log housekeeping and git work run after the session has started, not in front of it.
    void (async () => {
      // In a tracker folder the cards say what to do: Claude is told to start there (the session-start hook cannot reach the prompt
      // from here, so it goes through the pending note the next prompt hands over). Written first, so the slow reads cannot delay it.
      const cfg = await loadConfig($)
      const tr = cfg.mode === 'off' ? undefined : trackerAt(cfg, await $.session.cwd())
      if (tr !== undefined && tr.start !== '') await pendingNote($, mem, `lean-gate, session start: this folder is in the ${tr.name} tracker: run ${tr.start} first and work from its cards, instead of reading the index and state file.`).catch(() => undefined)
      await trimLog($, mem)
      // The panel can open with its details already showing, so these are read now, not only when Details is pressed.
      await refreshFolder($)
      const lowered = await projectLowers($)
      if (lowered.length > 0) $.ui.toast(`lean-gate: this project's .lean-gate.json asks to turn down (ignored, a repo may only raise a rule): ${cut(lowered.join(', '), 100)}`)
      const unknown = await unknownConfig($)
      if (unknown.length > 0) $.ui.toast(`lean-gate: unknown or retired config names, ignored: ${cut(unknown.join(', '), 120)}`)
    })().catch(() => undefined)
    return result
  }).catch(($, e, next) => next(e))

  // The desktop app and phones attach after session start (and again when the person switches back to a session): an open made
  // before that waits undrawn, so the panel is opened again and both surfaces redraw with the folder's facts read fresh.
  on('session.attach', async ($, e, next) => {
    const result = await next(e)
    void (async () => {
      // Only a pane still open (opened before the surface came, so undrawn) is opened again: one the person closed stays closed.
      const waiting = (await loadConfig($)).panel && (await $.ui.panes().catch(() => [])).some(p => p.id === PANE && !p.isPlaced)
      if (waiting) await $.ui.open({ id: PANE, title: 'lean-gate' }).catch(() => undefined)
      await refreshFolder($)
    })().catch(() => undefined)
    return result
  }).catch(($, e, next) => next(e))

  // /cd, a worktree move or the app's directory change: the band's facts are read again for the new folder.
  on('classic.CwdChanged', async ($, e, next) => {
    const result = await next(e)
    void refreshFolder($)
    return result
  }).catch(($, e, next) => next(e))

  // The session-start hook prints the lean-gate routing card under LEAN_MARKER (again after a compaction): that counts as a load.
  on('prompt.attachment', async ($, e, next) => {
    // The marker also comes back after a compaction: what was read before is gone from the context, so the read cache restarts.
    if (e.agentId === undefined && e.origin.kind !== 'engine' && e.text.includes(LEAN_MARKER)) {
      mem.leanLoaded = true
      mem.reads.clear()
    }
    return next(e)
  }).catch(($, e, next) => next(e))

  on('command.run', { command: 'lean-gate' }, async $ => {
    const r = await $.ui.open({ id: PANE, title: 'lean-gate' })
    $.ui.invalidate('ui.render')
    return { text: r.isPlaced ? 'lean-gate panel opened' : `lean-gate panel not shown: ${r.reason}` }
  })

  on('prompt.compose', async ($, e, next) => {
    const result = await next(e)
    const { route } = await load($)
    const { workflow, auto_memory, auto_lessons, mode, routing, agent_caps, opencode_go } = await loadConfig($)
    const sections = [...result.sections]
    // B6, D32: one short block, the same every turn while the folder and mode stay (so it stays cached); the per-task route apart.
    const out: string[] = []
    if (mode !== 'off') {
      const choice = await folderMode($, (await layers($)).global).catch((): ModeChoice => ({ source: 'none', problems: [] }))
      out.push(...modeText(choice), ...choice.problems.map(p => `How careful problem (tell the person): ${p}.`))
      const table = ROUTING_KEYS.map(k => `${k} ${routing[k]}${agent_caps[k] ? ` (max ${agent_caps[k]})` : ''}`).join('; ')
      if (await otherBackend($)) out.push(`lean-gate is on (guardrails: ${LEVEL_WORD[mode]}). This session runs on a model outside Claude, so do the work here: the Who does what list and lean-gate delegate are for Claude sessions.`)
      else out.push(`lean-gate is on (guardrails: ${LEVEL_WORD[mode]}); its Who does what list outranks any model, effort or agent count in the skill guides: ${table}. Every Agent call names model and effort; a Stop me is a stop.`)
      if (!(await otherBackend($))) for (const k of runnerSections(routing)) out.push(`${k} work goes to ${runnerText(routing[k], k)}; security, architecture and the final check stay on Claude.`)
      if (opencode_go !== '' && runnerSections(routing).length === 0) out.push(`OpenCode Go is on (${opencode_go}): bulk reading, sweeps, fixtures and lint loops may go to lean-gate delegate run <brief> <output> go first.`)
    }
    if (auto_memory) out.push('Record decisions, milestones and facts the next session needs yourself: lean-gate memory add "<one line>" --tag decision|state|link|note.')
    if (auto_lessons) out.push('When corrected or repeating a mistake, record it: lean-gate lesson "<what to do differently>".')
    if (workflow !== '') out.push(`Workflow for this project: ${workflow}`)
    if (out.length > 0) sections.push({ id: 'lean-gate', text: out.join('\n'), scope: 'session' as const })
    if (route !== 'main') sections.push({ id: 'lean-gate:route', text: `Who does what for this task: ${routeText(route)}`, scope: 'session' as const })
    return sections.length === result.sections.length ? result : { sections }
  }).catch(($, e, next) => next(e))

  // retired UI (4.0 D43): from here to the end of the file is the pill and the panel, kept but off (hooks/words.test.ts skips it).
  // The pill (3.0.1): one rounded row floating above the prompt with the mode, the one next action, tests, review, warnings and
  // context, and a button that opens or closes the full panel. It yields to a survey; other mods' rows draw below it.
  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    // 4.0 D43: the pill and panel are retired; this line keeps them off unless lean-gate.json has "panel": true (MANUAL: Back to the Claude app only).
    if (e.props.hasSurvey || !(await loadConfig($)).panel) return next(e)
    // next(e) rejects only when nothing answers beneath (the test harness).
    const below = await next(e).catch(() => undefined)
    const cfg = await loadConfig($)
    const b = await load($)
    const s = await statusFacts($, b, cfg)
    // B3: a folder mapped to a mode that does not exist (or a broken mode) is told to the owner, not only to Claude.
    const modeProblem = cfg.mode === 'off' ? undefined : (await folderMode($, (await layers($)).global).catch((): ModeChoice => ({ source: 'none', problems: [] }))).problems[0]
    const open = (await $.ui.panes().catch(() => [])).some(p => p.id === PANE && p.isPlaced)
    const project = await inProject($)
    const tokens = (await $.session.usage().catch(() => undefined))?.context.tokens
    const pct = tokens === undefined ? undefined : Math.round((tokens / cfg.context_limit) * 100)
    const { Box, Text, Button } = $.ui.resolve(e)
    const chip = (key: string, text: string, color?: string) => <Text key={key} color={color} dimColor={color === undefined}>{text}</Text>
    const openOn = (tab: LeanGateBand['tab']) => async () => {
      await patch($, { tab, details: true })
      await $.ui.open({ id: PANE, title: 'lean-gate' }).catch(() => undefined)
      $.ui.invalidate('ui.render')
    }
    const togglePanel = async () => {
      if (open) await $.ui.close({ id: PANE }).catch(() => undefined)
      else {
        await patch($, { details: true })
        await $.ui.open({ id: PANE, title: 'lean-gate' }).catch(() => undefined)
      }
      $.ui.invalidate('ui.render')
    }
    const ask = (text: string) => async () => { await $.prompt.submit({ text, asUser: true }).catch(() => $.ui.toast(text)) }
    // The one action the pill offers. The migration opens the Status tab, where the report shows before Migrate; setup runs here.
    // With the gate off nothing nags; outside a project folder only the machine steps do.
    const action = cfg.mode === 'off' ? undefined
      : !s.migrated ? { key: 'pill-migrate', label: 'Migrate 2.x settings', run: openOn('status') }
      : !s.isSetUp ? { key: 'pill-setup', label: 'Run machine setup', run: () => runSetup($) }
      : !project ? undefined
      : !s.registered ? { key: 'pill-register', label: 'Register folder', run: openOn('project') }
      : s.stale ? { key: 'pill-state', label: 'Update state', run: ask('Update the project state file (HANDOFF or STATE) with the current progress.') }
      : b.tests !== 'pass' ? { key: 'pill-tests', label: 'Run tests', run: ask("Run the project's tests and report the result.") }
      : b.release === 'due' ? { key: 'pill-review', label: 'Review due', run: openOn('status') }
      : undefined
    const waiting = !s.migrated ? '2.x settings not migrated' : s.next
    const warn = b.violations.length
    const pill = (
      <Box key="lean-gate-pill" flexDirection="row" alignItems="center" gap={1} flexWrap="wrap" borderStyle="round" borderColor={action === undefined ? 'success' : 'warning'} paddingX={1}>
        <Text key="pill-name" bold color={cfg.mode === 'off' ? undefined : 'success'}>{`● lean-gate${cfg.mode_name ? ` · ${cfg.mode_name}` : ''}`}</Text>
        {chip('pill-next', action === undefined ? 'nothing waiting' : `next: ${waiting}`, action === undefined ? 'success' : 'warning')}
        {chip('pill-tests-chip', `tests ${b.tests}`, b.tests === 'pass' ? 'success' : b.tests === 'fail' ? 'error' : undefined)}
        {b.release === 'ok' && chip('pill-reviewed', 'reviewed', 'success')}
        {warn > 0 && chip('pill-warn', `⚠ ${warn}`, 'warning')}
        {modeProblem !== undefined && chip('pill-mode-problem', `mode problem: ${cut(modeProblem, 60)}`, 'error')}
        {pct !== undefined && chip('pill-ctx', `ctx ${pct}%`, pct >= 90 ? 'error' : pct >= 70 ? 'warning' : undefined)}
        {action !== undefined && <Button key={action.key} variant="primary" label={action.label} onPress={() => void action.run()} />}
        <Button key="open-panel" variant="secondary" label={open ? 'Hide panel' : 'Panel'} onPress={() => void togglePanel()} />
      </Box>
    )
    return below === undefined || below === null ? pill : <Box flexDirection="column">{pill}{below}</Box>
  }).catch(($, e, next) => next(e))

  on('ui.close', async ($, e, next) => {
    const result = await next(e)
    if (e.id === PANE) $.ui.invalidate('ui.render')
    return result
  }).catch(($, e, next) => next(e))

  // The band lives in a pane the surface docks beside the transcript, not above the prompt.
  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const b = await load($)
    const cfg = await loadConfig($)
    const lowered = await projectLowers($)
    const unknown = await unknownConfig($)
    const tracker = trackerAt(cfg, await $.session.cwd())
    const now = await $.clock.now()
    const tokens = (await $.session.usage().catch(() => undefined))?.context.tokens
    const els = $.ui.resolve(e)
    const { Box, Text, Button } = els
    // The app surfaces draw SVG (hover tooltips through <title>); the terminal has none and keeps Explain.
    const Svg = 'Svg' in els ? els.Svg : undefined
    const esc = (s: string) => s.replace(/[<>&"]/g, c => `&#${c.charCodeAt(0)};`)
    const info = (help: string | undefined) =>
      Svg === undefined || help === undefined ? null : (
        <Svg
          source={`<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 14 14"><title>${esc(help)}</title><circle cx="7" cy="7" r="6" fill="none" stroke="#8a8a8a"/><text x="7" y="10.5" text-anchor="middle" font-size="9" font-family="sans-serif" fill="#8a8a8a">i</text></svg>`}
          alt={help}
          width={14}
          height={14}
          isInteractive
        />
      )
    // A status item drawn as a coloured pill; no colour draws it dim and plain.
    const pill = (text: string, color: string | undefined) => (color === undefined ? <Text dimColor>{text}</Text> : <Text color={color} inverse>{` ${text} `}</Text>)
    // A labelled rule above our band, with a blank line before it, keeps it visibly apart from ponytail's.
    const stack = (mine: RenderChildren) => <Box flexDirection="column">{mine}</Box>

    // Buttons that need a prompt submit it as the person's own words, else toast it.
    const ask = (text: string, hint = text) => () => void $.prompt.submit({ text, asUser: true }).catch(() => $.ui.toast(hint))
    const newSession = ask('Update the state file with where we are, then tell me to start a fresh session.', 'Ask Claude: update state file, then start a fresh session')
    const updateState = ask('Update the project state file (HANDOFF or STATE) with the current progress.', 'Ask Claude: update the state file')
    const runTests = ask("Run the project's tests and report the result.", 'Ask Claude: run the tests')
    const here = async () => norm(await $.session.cwd())
    const toggle = async () => {
      const opening = !b.details
      await patch($, { details: opening })
      if (opening) {
        await patch($, { packs: cut(((await shell($, await here(), 'lean-gate pack status'))?.stdout ?? '').trim().split('\n').slice(0, 2).join(' | '), 100) })
        await patch($, { dueRepos: await dueChildren($, await here()) })
        await readMemory($)
        await readBoard($)
        await readLessons($)
        await readStats($)
        await readTools($)
      }
    }
    const review = async () => {
      const r = await shell($, await here(), 'lean-gate review-scope')
      $.ui.toast(r === undefined ? 'lean-gate not found' : (r.stdout || r.stderr).trim().split('\n').slice(0, 2).join('\n') || 'review-scope printed nothing')
    }
    const reviewed = async () => {
      $.ui.toast(await markReviewed($, await here()))
      await refreshRelease($)
    }
    const reviewChild = async (name: string) => {
      const cwd = await here()
      $.ui.toast((await markRepo($, `${cwd}/${name}`)) === undefined ? `lean-gate: ${name} is not a repo` : `Marked reviewed: ${name}`)
      await patch($, { dueRepos: await dueChildren($, cwd) })
    }
    const setPack = async (name: string, state: string) => {
      const r = await shell($, await here(), `lean-gate pack ${state} ${name}`)
      $.ui.toast(`${name} ${state}: takes effect next session${r?.exitCode ? ` (${cut((r.stderr || r.stdout).trim(), 60)})` : ''}`)
    }
    const [rModel = 'main', rEffort = 'medium'] = b.route.split(':')
    const setRoute = (m: string, ef: string) => patch($, { route: m === 'main' || isRunner(m) ? m : `${m}:${ef}` })
    const routeModels = cfg.opencode_go === '' ? ROUTE_MODELS.filter(m => m !== 'go') : ROUTE_MODELS
    const cycleRouteModel = () => setRoute(routeModels[(routeModels.indexOf(rModel) + 1) % routeModels.length] ?? 'main', rEffort)
    const cycleRouteEffort = () => setRoute(rModel, EFFORT_LIST[(EFFORT_LIST.indexOf(rEffort) + 1) % EFFORT_LIST.length] ?? 'medium')

    const levelColor = { off: 'inactive', warn: 'warning', block: 'success' } as const
    const stateAge = now - b.stateAt
    const stale = b.codeAt > b.stateAt || (b.stateAt > 0 && stateAge > 3600000)
    const ctxPct = tokens === undefined ? 0 : tokens / cfg.context_limit
    // Buttons are drawn with chrome (a desktop draws native buttons) so they stand apart from status text; the main action of a
    // row is primary. With Explain on, each button sits on its own line with its one-line explanation beside it.
    const gb = (key: string, label: string, onPress: () => unknown, primary = false) => {
      const button = <Button key={key} variant={primary ? 'primary' : 'secondary'} label={label} onPress={() => void onPress()} />
      const line = b.explain ? explainFor(key) : undefined
      return line === undefined ? button : (
        <Box key={`x-${key}`} flexDirection="row" gap={1}>
          {button}
          <Box flexShrink={1}><Text dimColor>{line}</Text></Box>
        </Box>
      )
    }
    // Button rows wrap side by side; with Explain on they stack, one explained button per line.
    const rowDir = b.explain ? ('column' as const) : ('row' as const)
    const dot = <Text dimColor>·</Text>
    // flexShrink 0: a cell wraps as a whole to the next line, never mid-label.
    // The dot trails its cell, so a wrapped line never starts with one.
    const join = (parts: RenderChildren[]) => parts.map((p, i) => <Box key={`cell-${i}`} flexShrink={0} gap={1}>{p}{i < parts.length - 1 ? dot : null}</Box>)

    // A Button here takes a label only: Text beside a string inside one is refused by this build.
    const parts: RenderChildren[] = [
      <Box flexDirection="row" gap={1}>
        <Text color={levelColor[cfg.mode]}>●</Text>
        {gb('mode', cfg.mode, () => editGlobal($, mem, (j, c) => (j.mode = nextLevel(c.mode))))}
      </Box>,
      gb('route', `route ${rModel}`, cycleRouteModel),
    ]
    if (b.proj === '') parts.push(gb('setup', 'Set up project', () => (b.projNew ? adoptProject() : startProject()), true))
    if (rModel !== 'main' && !isRunner(rModel)) parts.push(gb('route-effort', rEffort, cycleRouteEffort))
    parts.push(
      <Text color={b.run >= cfg.delegate_after_lead_calls ? 'warning' : undefined}>
        lead {b.lead} / sub {b.sub}
      </Text>
    )
    if (tokens !== undefined) {
      // A ten-cell bar: orange from 70 percent, red from 90.
      const ctxColor = ctxPct >= 0.9 ? 'error' : ctxPct >= 0.7 ? 'warning' : 'success'
      const cells = Math.max(0, Math.min(10, Math.round(ctxPct * 10)))
      parts.push(
        <Box flexDirection="row" gap={1}>
          <Text color={ctxPct >= 0.9 ? 'error' : ctxPct >= 0.7 ? 'warning' : undefined}>{kilo(tokens)}/{kilo(cfg.context_limit)}</Text>
          <Text>
            <Text color={ctxColor}>{'▰'.repeat(cells)}</Text>
            <Text dimColor>{'▱'.repeat(10 - cells)}</Text>
          </Text>
        </Box>
      )
      if (ctxPct >= 0.8) parts.push(gb('new', 'New session', newSession, true))
    }
    parts.push(b.stateAt === 0 && b.codeAt === 0 ? pill('state -', undefined) : pill(stale ? '⚠ stale' : `✓ ${age(stateAge)}`, stale ? 'warning' : 'success'))
    if (stale) parts.push(gb('state', 'Update state', updateState, true))
    parts.push(pill(`tests ${b.tests}`, b.tests === 'pass' ? 'success' : b.tests === 'fail' ? 'error' : undefined))
    if (b.tests !== 'pass') parts.push(gb('tests', 'Run tests', runTests, true))
    if (b.release === 'due') parts.push(pill('review due', 'warning'), gb('review', 'Review', review), gb('reviewed', 'Reviewed', reviewed, true))
    else if (b.release === 'ok') parts.push(pill('reviewed', 'success'))
    parts.push(pill(`⚠ ${b.violations.length}`, b.violations.length > 0 ? 'warning' : undefined))
    if (lowered.length > 0) parts.push(pill(`project lowering ignored ${lowered.length}`, 'warning'))
    parts.push(gb('details', b.details ? 'Compact' : 'Details', toggle))
    parts.push(gb('explain', b.explain ? 'Hide help' : 'Explain', () => patch($, { explain: !b.explain })))

    // With Explain on, the top row stacks (one item per line) and a legend says what each status item means.
    const compact = b.explain ? (
      <Box flexDirection="column" width={e.props.bodyColumns}>
        {parts.map((p, i) => <Box key={`cell-${i}`}>{p}</Box>)}
        {TOP_LEGEND.map((l, i) => <Text key={`legend-${i}`} dimColor>{l}</Text>)}
      </Box>
    ) : (
      <Box flexDirection="row" alignItems="center" gap={1} flexWrap="wrap" width={e.props.bodyColumns}>
        {join(parts)}
      </Box>
    )
    if (!b.details) return stack(compact)

    const level = (rule: string) => cfg.rules[rule] ?? 'off'
    // A title that folds its body shut or open; the folded ids are kept in the band state.
    const flip = (id: string) => update($, band, x => { const s = sane(x); return { ...s, shut: s.shut.includes(id) ? s.shut.filter(n => n !== id) : [...s.shut, id] } })
    // A Button takes no colour at rest, so a coloured bar leads the title and the title takes the colour on hover.
    // `extra` sits after the title (the current choice of a folded row); `help` is the hover text of the info icon.
    const fold = (id: string, title: string, body: RenderChildren[], o: { color?: string; help?: string; extra?: RenderChildren } = {}) => (
      <Box key={id} flexDirection="column">
        <Box key={`t-${id}`} flexDirection="row" alignItems="center" gap={1}>
          {o.color !== undefined && <Text color={o.color}>▌</Text>}
          <Button key={`sec-${id}`} plain label={`${b.shut.includes(id) ? '▸' : '▾'} ${title}`} hover={o.color === undefined ? undefined : { color: o.color }} onPress={() => void flip(id)} />
          {o.extra}
          {info(o.help)}
        </Box>
        {!b.shut.includes(id) && <Box flexDirection="column" paddingLeft={2}>{body}</Box>}
      </Box>
    )
    // One rule per row: a level dot (grey off, orange warn, red block), the level button, then the name over a dim one-line meaning.
    const ruleRow = (rule: string, info: string) => (
      <Box key={`row-${rule}`} flexDirection="row" gap={1}>
        <Text color={LEVEL_COLOR[level(rule)]}>●</Text>
        <Box width={9} flexShrink={0}>
          <Button key={`rule-${rule}`} variant="secondary" label={level(rule)} onPress={() => void editConfig($, mem, 'rules', (j, c) => (j.rules = { ...(j.rules as object), [rule]: nextLevel(c.rules[rule] ?? 'off') }))} />
        </Box>
        <Box flexDirection="column" flexShrink={1}>
          <Text>{rule}</Text>
          <Text dimColor>{info}</Text>
          {WARN_ONLY.has(rule) ? <Text dimColor>checked after the turn, so it cannot stop a tool: Claude is told with its next prompt, and block makes it a must-fix</Text> : null}
        </Box>
      </Box>
    )
    const grouped = new Set(RULE_GROUPS.flatMap(([, rules]) => rules))
    const groups: [string, RenderChildren[]][] = RULE_GROUPS.map(([title, rules]) => [title, rules.map(r => ruleRow(r, RULE_INFO[r] ?? ''))])
    const loose = RULES.filter(r => !grouped.has(r))
    if (loose.length > 0) groups.push(['Other', loose.map(r => ruleRow(r, ''))])
    if (cfg.custom.length > 0) groups.push(['Your rules', cfg.custom.map(r => ruleRow(r.id, r.message))])
    const ruleRows = groups.map(([title, rows], i) => (
      <Box key={`group-${title}`} flexDirection="column" marginTop={i === 0 ? 0 : 1}>{fold(`rules:${title}`, `${title} (${rows.length})`, rows, { color: GROUP_COLOR[title], help: GROUP_HELP[title] })}</Box>
    ))
    const recent = b.violations.slice(-5).reverse()
    // The noisiest rule over the last 7 days that is still on (retired and switched-off rules read as off).
    const noisy = statRules(b.stats).find(([r]) => level(r) !== 'off')

    // Rule builder: pick a ready-made pattern and a level, then Add. The draft lives in module memory, so a press only redraws.
    const preset = PRESETS[mem.draft.preset] ?? PRESETS[0]
    const redraw = () => $.ui.invalidate('ui.render')
    const customList = (j: Record<string, unknown>) => (Array.isArray(j.custom_rules) ? (j.custom_rules as { id?: unknown }[]) : [])
    // Read the draft at press time: the band may not have redrawn since the last cycle.
    const addRule = () =>
      editGlobal($, mem, j => {
        const p = PRESETS[mem.draft.preset] ?? PRESETS[0]
        const list = customList(j)
        let id = `custom-${p.id}`
        for (let n = 2; list.some(r => r.id === id); n++) id = `custom-${p.id}-${n}`
        j.custom_rules = [...list, { id, tool: p.tool, match: p.match, message: p.message, level: mem.draft.level }]
      })
    const removeRule = (id: string) =>
      editGlobal($, mem, j => {
        j.custom_rules = customList(j).filter(r => r.id !== id)
        const { [id]: _gone, ...rest } = (j.rules ?? {}) as Record<string, unknown>
        j.rules = rest
      })
    const askRule = ask('Add a custom rule to the custom_rules list in ~/.claude/lean-gate.json (fields: id, tool such as Bash or Edit|Write, match as a regex over the command or new file text, message, level warn or block). Ask me what it should catch first.', 'Ask Claude: write a custom lean-gate rule')

    // Project memory: the CLI keeps the notes; the band shows the index line and runs the small actions, then re-reads it.
    const memShell = async (command: string) => {
      const r = await shell($, await here(), command)
      $.ui.toast(cut((r?.stdout || r?.stderr || 'lean-gate not found').trim().split('\n')[0] ?? '', 100))
      await readMemory($)
    }
    // Project buttons: the registry is a file in ~/.claude; start, adopt and the walk test are asks that follow STRUCTURE.md.
    // D14: the owner's press runs the detect-first setup (registry, mode, packs, marker); without the CLI, the registry only.
    const registerHere = async () => {
      const dir = await here()
      const r = await shell($, dir, 'lean-gate project setup --yes')
      if (r === undefined || r.exitCode !== 0) await editRegistry($, mem, list => (list.some(p => p.path.toLowerCase() === dir.toLowerCase()) ? list : [...list, { name: base(dir), path: dir, aliases: [] }]))
      else $.ui.toast(`lean-gate: ${cut(r.stdout.trim().split('\n').pop() ?? 'setup done', 80)}`)
      await detectProject($)
    }
    const migrateReport = () => runMigrateReport($)
    const migrateApply = () => runMigrate($)
    const setupRun = () => runSetup($)
    const unregisterHere = async () => {
      const dir = await here()
      await editRegistry($, mem, list => list.filter(p => p.path.toLowerCase() !== dir.toLowerCase()))
      await detectProject($)
    }
    const registerAll = async () => {
      const n = await registerChildren($, mem)
      $.ui.toast(n > 0 ? `registered ${n} project folder${n === 1 ? '' : 's'}` : 'no new project folders found here')
      await detectProject($)
    }
    const startProject = ask('Start a new project in this folder: run lean-gate project detect --json, ask me only its open questions as cards, then show me the lean-gate project setup command to run (STARTUP.md). Then follow STRUCTURE.md for the stage scaffold with AGENTS.md as the entry.', 'Ask Claude: start a project')
    const adoptProject = ask('Adopt this folder as a hub project: run lean-gate project detect --json, ask me only its open questions as cards and show me the lean-gate project setup command to run (STARTUP.md); then audit it, show me a migration map and wait for my approval before changing anything (STRUCTURE.md, adopting). Keep my existing CLAUDE.md and state file.', 'Ask Claude: adopt this folder')
    const walkTest = ask('Run the walk test on this project (STRUCTURE.md): from the files alone, orient, say what the next step is and report the status. List anything you could not find.', 'Ask Claude: walk test')
    const attachHit = ask(`Read the entry file (AGENTS.md, else CLAUDE.md) and the state file of ${b.projHit?.name ?? 'the project'} at ${b.projHit?.path ?? ''}, and use them for this chat. Do not edit anything there.`, 'Ask Claude: read that project')
    const switchHit = ask(`Change this session\x27s working directory to ${b.projHit?.path ?? ''} with the change_directory tool, then read its entry file and state file.`, 'Ask Claude: switch folder')
    // Ponytail, the performance audit and PHPCS: each button runs the matching lean-gate command and toasts its first line.
    const PT_MODES = ['off', 'lite', 'full', 'ultra']
    const stepPonytail = async () => {
      const cur = ((await readText($, `${await claudeDir($)}/.ponytail-active`)) ?? 'off').trim()
      await $.fs.write(`${await claudeDir($)}/.ponytail-active`, PT_MODES[(PT_MODES.indexOf(cur) + 1) % PT_MODES.length] ?? 'off')
      await readTools($)
    }
    const runTool = (label: string, command: string, andThen?: () => Promise<void>) => async () => {
      // Audits, PHPCS and a vendor update (a download) can take minutes; no answer is a failure, never "done".
      const r = await shell($, await here(), command, TOOL_RUN_MS)
      const text = (r?.stdout || r?.stderr || '').trim().split(/\r?\n/).filter(l => l.trim() !== '')
      $.ui.toast(`${label}: ${cut(text[text.length - 1] ?? (r === undefined ? 'timed out or failed to start' : r.exitCode ? 'failed' : 'done'), 80)}`)
      if (andThen) await andThen()
    }
    const PHPCS_STANDARDS = ['WordPress', 'WordPress-Extra', 'WordPress-Core', 'WordPress-Docs']
    // Settings presses step from the value the panel shows (global and project merged) and save where the Settings switch points.
    const stepStandard = () => editConfig($, mem, 'phpcs_standard', (j, c) => (j.phpcs_standard = cycle(PHPCS_STANDARDS, c.phpcs_standard)))
    const toggleHelper = (key: (typeof HELPERS)[number]) => editConfig($, mem, 'helpers', (j, c) => (j.helpers = { ...(j.helpers as object), [key]: !c.helpers[key] }))
    const toggleAuto = (key: 'auto_memory' | 'auto_lessons') => editConfig($, mem, key, (j, c) => (j[key] = !c[key]))
    const askBoard = ask('Run lean-gate board and tell me in a few lines which cards are blocked or waiting on another card, and what each needs.', 'Ask Claude: check the board')
    const addLesson = ask('Record a lesson with lean-gate lesson "<what to do differently>" for what went wrong or was corrected in this session. Ask me what it should say first.', 'Ask Claude: record a lesson')
    const reviewLessons = ask('Run lean-gate lessons review, then rewrite each old lesson into a rule (record it again) or drop it with lean-gate lessons drop.', 'Ask Claude: review old lessons')
    const remember = ask('Add a project memory note for what we decided or did in this session: lean-gate memory add "<one line>" --tag decision|state|link|note.', 'Ask Claude: add a project memory note')
    const recall = ask('Run lean-gate memory recall and tell me in a few lines where this project stands.', 'Ask Claude: recall project memory')
    // Tracker buttons ask Claude, since the tracker's own commands (start, card moves) are Claude's to run.
    const trName = tracker?.name ?? 'the tracker'
    const trStart = ask(`Run the ${trName} start for this folder (${tracker?.start || 'its start command'}) and tell me in a few lines which cards are mine and what is next.`, 'Ask Claude: start the tracker')
    const trCards = ask(`List my cards in ${trName}${cfg.person ? ` (${cfg.person})` : ''}: code, title and list, in a few lines.`, 'Ask Claude: list my cards')
    const trReview = ask(`Move the card I am working on in ${trName} to In Review with a short comment of what was done (lean-gate board export can draft it). Ask me which card if it is not clear.`, 'Ask Claude: move the card to In Review')
    const trStarted = tracker === undefined ? undefined : mem.started.get(tracker.name)
    const forgetLast = () => memShell(String.raw`n=$(lean-gate memory list | tail -n 1 | cut -d" " -f1); case "$n" in ''|*[!0-9]*) echo "memory: nothing to forget" ;; *) lean-gate memory forget "$n" ;; esac`)

    // Model routing and the workflow limits: each button steps through a short list and writes the global config.
    const cycle = <T,>(list: readonly T[], cur: T): T => list[(list.indexOf(cur) + 1) % list.length] as T
    // Steps one part of a section's model:effort from the value in the file, so two quick presses build on each other.
    const stepRouting = (key: RoutingKey, part: 'model' | 'effort') =>
      editConfig($, mem, 'routing', j => {
        const stored = (j.routing as Record<string, unknown> | undefined)?.[key]
        const [m = 'sonnet', ef = 'medium'] = (typeof stored === 'string' ? stored : cfg.routing[key]).split(':')
        // Haiku is left out of the coding sections: it never writes code.
        // go is offered only while OpenCode Go is on.
        const choices = MODEL_NAMES.filter(n => !(n === 'haiku' && CODING_SECTIONS.includes(key)) && !(n === 'go' && cfg.opencode_go === ''))
        const next = part === 'model' ? cycle(choices, m) : m
        const value = isRunner(next) ? next : `${next}:${part === 'effort' ? cycle(EFFORTS, ef) : ef || 'medium'}`
        j.routing = { ...(j.routing as object), [key]: value }
      })
    // Steps take the config read inside the save queue, so two quick presses build on each other.
    const setMaxAgents = (next: (c: Config) => number) => editConfig($, mem, 'max_agents', (j, c) => (j.max_agents = next(c)))
    const setCap = (key: RoutingKey, next: (c: Config) => number) => editConfig($, mem, 'agent_caps', (j, c) => (j.agent_caps = { ...(j.agent_caps as object), [key]: next(c) }))
    const setNum = (key: string, next: (c: Config) => number) => editConfig($, mem, key, (j, c) => (j[key] = next(c)))
    const editWorkflow = ask('Set the workflow text for this folder in ~/.claude/lean-gate.json: a folder_workflows entry { "path": "<this folder or its parent>", "workflow": "..." } (the plain "workflow" key applies to every folder): a few short lines saying where each kind of work happens, how many agents and at what effort, and the order of steps. Ask me what it should say first.', 'Ask Claude: write the workflow text')
    const lastHit = recent[0]
    const onceRule = lastHit === undefined ? undefined : lastHit.rule
    const setOnce = (kind: 'allow' | 'block') => {
      if (onceRule === undefined) return
      if (kind === 'block' && WARN_ONLY.has(onceRule)) return $.ui.toast(`lean-gate: ${onceRule} can only warn, so Block once does nothing`)
      mem.once.set(onceRule, kind)
      $.ui.toast(`lean-gate: the next ${onceRule} hit is ${kind === 'allow' ? 'allowed' : 'blocked'} once`)
    }

    // Settings. Labels show the merged value; presses save where the switch points (editConfig), except the per-project state
    // file (always this project) and the global-only demo pattern.
    const dir = await claudeDir($)
    const cwd = await here()
    const SETTINGS_FILE = `${cwd}/lean-gate-settings.json`
    const [canUndo, canImport] = await Promise.all([$.fs.exists(`${dir}/lean-gate.json.reset-bak`).catch(() => false), $.fs.exists(SETTINGS_FILE).catch(() => false)])
    const flipTarget = () => patch($, { target: b.target === 'global' ? 'project' : 'global' })
    const stepReminder = (rule: string) => editConfig($, mem, 'reminders', (j, c) => (j.reminders = { ...(j.reminders as object), [rule]: c.reminders[rule] === 'every' ? 'once' : 'every' }))
    const PANEL_STARTS = ['details', 'compact', 'closed'] as const
    const stateFile = cfg.state_file
    const stepStateFile = () => editProject($, mem, (j, c) => (j.state_file = cycle<string>(STATE_FILES, c.state_file)))
    const demoIndex = DEMO_PRESETS.findIndex(p => p.pattern === cfg.demo_pattern)
    const stepDemo = () => editGlobal($, mem, (j, c) => (j.demo_pattern = (DEMO_PRESETS[(DEMO_PRESETS.findIndex(p => p.pattern === c.demo_pattern) + 1) % DEMO_PRESETS.length] ?? DEMO_PRESETS[0]).pattern))
    // Reset keeps one backup (the last reset); Undo reset puts it back. Import backs up first too.
    // A file that is already empty (a second press) or unchanged by the import never replaces the backup, and an unreadable file is
    // left alone, so the backup always holds the user's last real settings.
    const emptySettings = (text: string) => Object.keys(parseStrict(text) ?? { x: 1 }).length === 0
    const resetSettings = () =>
      enqueue(mem, async () => {
        const r = await readFile($, `${dir}/lean-gate.json`)
        if (r.kind === 'error') return $.ui.toast('lean-gate: lean-gate.json is unreadable, not reset')
        if (r.kind === 'ok' && !emptySettings(r.text)) await $.fs.write(`${dir}/lean-gate.json.reset-bak`, r.text)
        await $.fs.write(`${dir}/lean-gate.json`, '{}\n')
        $.ui.toast('lean-gate: settings reset to defaults (Undo reset puts them back)')
        $.ui.invalidate('ui.render')
      }).catch(() => undefined)
    const undoReset = () =>
      enqueue(mem, async () => {
        const r = await readFile($, `${dir}/lean-gate.json.reset-bak`)
        if (r.kind !== 'ok' || parseStrict(r.text) === undefined) return $.ui.toast('lean-gate: no reset to undo')
        await $.fs.write(`${dir}/lean-gate.json`, r.text)
        $.ui.toast('lean-gate: settings from before the reset are back')
        $.ui.invalidate('ui.render')
      }).catch(() => undefined)
    const exportSettings = async () => {
      const r = await readFile($, `${dir}/lean-gate.json`)
      await $.fs.write(SETTINGS_FILE, r.kind === 'ok' ? r.text : '{}\n')
      $.ui.toast(`lean-gate: settings written to ${SETTINGS_FILE}`)
      $.ui.invalidate('ui.render')
    }
    const importSettings = () =>
      enqueue(mem, async () => {
        const r = await readFile($, SETTINGS_FILE)
        if (r.kind !== 'ok' || parseStrict(r.text) === undefined) return $.ui.toast('lean-gate: lean-gate-settings.json here is not a settings object, nothing changed')
        const cur = await readFile($, `${dir}/lean-gate.json`)
        if (cur.kind === 'error') return $.ui.toast('lean-gate: lean-gate.json is unreadable, nothing imported')
        if (cur.kind === 'ok' && cur.text !== r.text && !emptySettings(cur.text)) await $.fs.write(`${dir}/lean-gate.json.import-bak`, cur.text)
        await $.fs.write(`${dir}/lean-gate.json`, r.text)
        $.ui.toast('lean-gate: settings imported (the old ones are in lean-gate.json.import-bak)')
        $.ui.invalidate('ui.render')
      }).catch(() => undefined)

    // A plain Button pads its label by one column, so text lines get the same pad to line up with the buttons.
    const note = (child: RenderChildren) => <Box paddingLeft={1}>{child}</Box>
    // D1, D2: a section shows only on its tab, and an advanced one only with Advanced on.
    const shown = new Set(visibleItems(b.tab, b.advanced).map(i => i.id))
    const section = (id: string, title: string, ...body: RenderChildren[]) =>
      !shown.has(SECTION_ITEM[id] ?? id) ? null : <Box key={id} flexDirection="column" marginTop={1}>{fold(id, title, body, { color: SECTION_COLOR[id] })}</Box>
    // Rule stats: each rule as a bar of ten cells at most, red for its blocks and orange for its warnings, scaled to the noisiest.
    const statRows = statRules(b.stats)
    const top = statRows[0]?.[1] ?? 0
    const statBar = ([rule, hits, blocks]: [string, number, number]) => {
      const n = Math.max(1, Math.round((hits / Math.max(1, top)) * 10))
      const red = Math.min(n, Math.round((blocks / Math.max(1, hits)) * n))
      return note(
        <Text key={`sb-${rule}`} wrap="truncate-end">
          <Text color="error">{'█'.repeat(red)}</Text>
          <Text color="warning">{'█'.repeat(n - red)}</Text>
          {`${' '.repeat(11 - n)}${hits}  ${rule}${blocks > 0 ? ` (${blocks} block)` : ''}`}
        </Text>
      )
    }

    // Status (D2): what waits, and the one next action.
    const { isSetUp, migrated, next } = await statusFacts($, b, cfg)
    const modeLines = shown.has('mode-presets') ? modeText(await folderMode($, (await layers($)).global).catch((): ModeChoice => ({ source: 'none', problems: [] }))) : []
    const tabBar = (
      <Box flexDirection={rowDir} gap={1} flexWrap="wrap" marginTop={1}>
        {TABS.map(t => gb(`tab-${t.id}`, t.title, () => patch($, { tab: t.id }), t.id === b.tab))}
        {gb('advanced', b.advanced ? 'Advanced: on' : 'Advanced: off', () => patch($, { advanced: !b.advanced }))}
      </Box>
    )

    return stack(
      <Box flexDirection="column" width={e.props.bodyColumns}>
        {compact}
        {tabBar}
        {section(
          'status', 'Status',
          note(<Text wrap="truncate-end">{`next: ${next}`}</Text>),
          note(<Text dimColor wrap="truncate-end">{`state file: ${b.stateAt === 0 ? 'not touched this session' : stale ? `stale (${age(stateAge)})` : `fresh (${age(stateAge)})`}`}</Text>),
          note(<Text dimColor wrap="truncate-end">{`tests: ${b.tests}; review: ${b.release === 'due' ? 'due' : b.release === 'ok' ? 'reviewed' : 'unknown'}`}</Text>),
          note(<Text dimColor wrap="truncate-end">{`setup: machine ${isSetUp ? 'done' : 'not done'}; folder ${b.proj === '' ? 'not registered' : `registered as ${b.proj}`}; mode ${cfg.mode_name || 'none'}`}</Text>),
          !migrated && note(<Text color="warning" wrap="wrap">2.x settings not migrated: press Migration report to see what would change (writes nothing); Migrate then converts them after a backup (lean-gate migrate --undo restores)</Text>),
          ...(!migrated ? b.migrateReport.map((l, i) => <Text key={`mr-${i}`} dimColor wrap="wrap">{l}</Text>) : []),
          (!migrated || !isSetUp) && (
            <Box flexDirection={rowDir} gap={1} flexWrap="wrap">
              {!migrated && gb('migrate-report', 'Migration report', migrateReport)}
              {!migrated && b.migrateReport.length > 0 && gb('migrate-apply', 'Migrate 2.x settings', migrateApply, true)}
              {!isSetUp && gb('setup-run', 'Run machine setup', setupRun)}
            </Box>
          )
        )}
        {section(
          'mode', 'Mode for this folder',
          ...modeLines.map(l => note(<Text dimColor wrap="truncate-end">{l}</Text>)),
          note(<Text dimColor wrap="wrap">presets and your own modes: lean-gate mode list; outside delegation: lean-gate mode scope; approved models: lean-gate scan status</Text>)
        )}
        {section(
          'layers', 'Rule layers and the AGENTS.md block',
          note(<Text dimColor wrap="wrap">lean-gate rules show lists the layers and how they resolve; lean-gate rules build writes the block into AGENTS.md</Text>)
        )}
        {section(
          'project', 'Project',
          note(<Text dimColor wrap="truncate-end">{b.proj && b.projParent ? `inside ${b.proj}: this folder is not registered on its own` : b.proj ? `registered: ${b.proj}` : b.projNew ? 'a project folder that is not registered' : 'no project detected in this folder'}</Text>),
          lowered.length > 0 && note(<Text color="warning" wrap="wrap">this folder's .lean-gate.json asks to turn down (ignored, a repo may only raise a rule): {lowered.join(', ')}</Text>),
          <Box flexDirection={rowDir} gap={1} flexWrap="wrap">
            {b.proj === '' || b.projParent ? gb('proj-add', b.projParent ? 'Register this folder on its own' : 'Register this folder', registerHere, true) : gb('proj-remove', 'Unregister', unregisterHere)}
            {gb('proj-all', 'Register folders here', registerAll)}
            {gb('proj-start', 'Start project', startProject)}
            {gb('proj-adopt', 'Adopt this folder', adoptProject)}
            {shown.has('walk-test') && gb('proj-walk', 'Walk test', walkTest)}
          </Box>,
          b.projHit !== null && note(<Text color="warning" wrap="truncate-end">you mentioned {b.projHit.name} ({b.projHit.path})</Text>),
          b.projHit !== null && (
            <Box flexDirection={rowDir} gap={1} flexWrap="wrap">
              {gb('proj-attach', `Attach ${b.projHit.name}`, attachHit)}
              {gb('proj-switch', 'Switch folder', switchHit)}
              {gb('proj-ignore', 'Ignore', () => patch($, { projHit: null }))}
            </Box>
          )
        )}
        {tracker !== undefined &&
          section(
            'tracker', 'Tracker',
            note(<Text dimColor wrap="truncate-end">{`${tracker.name}: start ${trStarted === undefined ? 'not run' : `${age(now - trStarted)} ago`} this session`}</Text>),
            note(<Text dimColor wrap="truncate-end">{`cards seen this session: ${mem.codes.size === 0 ? 'none' : [...mem.codes].join(', ')}`}</Text>),
            <Box flexDirection={rowDir} gap={1} flexWrap="wrap">
              {gb('tr-start', 'Start', trStart, trStarted === undefined)}
              {gb('tr-cards', 'My cards', trCards)}
              {gb('tr-review', 'To In Review', trReview)}
            </Box>
          )}
        {section('rules', 'Rules', note(<Text dimColor>press a level to cycle off, warn, block</Text>), ...ruleRows)}
        {section(
          'builder', 'Rule builder',
          note(<Text dimColor>make your own rule: pick a ready-made pattern and a level, then Add rule. It appears under Your rules.</Text>),
          // One card for the draft rule; the raw pattern is on the info icon (app) or shown with Explain on (terminal).
          <Box borderStyle="round" borderColor={SECTION_COLOR.builder} flexDirection="column" paddingX={1}>
            <Box flexDirection={rowDir} gap={1} flexWrap="wrap" alignItems="center">
              {gb('rb-pattern', `pattern: ${preset.label} (${preset.tool})`, () => { mem.draft.preset = (mem.draft.preset + 1) % PRESETS.length; redraw() })}
              {gb('rb-level', `level: ${mem.draft.level}`, () => { mem.draft.level = mem.draft.level === 'warn' ? 'block' : 'warn'; redraw() })}
              <Text color={LEVEL_COLOR[mem.draft.level]}>●</Text>
              {gb('rb-add', 'Add rule', addRule, true)}
              {info(`${preset.message}. ${preset.tool} calls matching: ${preset.match}`)}
            </Box>
            {b.explain && <Text dimColor wrap="truncate-end">{preset.match}</Text>}
          </Box>,
          cfg.custom.length > 0 && (
            <Box flexDirection={rowDir} gap={1} flexWrap="wrap">
              {cfg.custom.map(r => gb(`rb-del-${r.id}`, `Remove ${r.id}`, () => removeRule(r.id)))}
            </Box>
          ),
          gb('rb-ask', 'Ask Claude to write a custom rule', askRule)
        )}
        {section(
          'routing', 'Model routing',
          note(<Text dimColor>{cfg.mode_name === '' ? 'press a button to step through its choices' : `mode ${cfg.mode_name} sets this routing for this folder; change it with lean-gate mode edit ${cfg.mode_name}`}</Text>),
          ...ROUTING_KEYS.map(k => {
            const [m = 'sonnet', ef = 'medium'] = cfg.routing[k].split(':')
            const cap = cfg.agent_caps[k]
            // Folded, the row still shows its choice: the model in its colour, the effort and the cap.
            const choice = `${isRunner(m) ? m : `${m}:${ef}`}${cap === 0 ? '' : `, ${cap} at once`}`
            return fold(`rt:${k}`, ROUTING_LABEL[k], [
              <Box flexDirection={rowDir} gap={1} flexWrap="wrap">
                {gb(`rt-${k}-model`, `model: ${m}`, () => stepRouting(k, 'model'))}
                {!isRunner(m) && gb(`rt-${k}-effort`, `effort: ${ef}`, () => stepRouting(k, 'effort'))}
                {gb(`rt-${k}-cap`, `agents at once: ${cap === 0 ? 'no limit' : cap}`, () => setCap(k, c => cycle(SECTION_CAPS, c.agent_caps[k])))}
              </Box>,
            ], { color: MODEL_COLOR[m], help: ROUTING_HELP[k], extra: <Text color={MODEL_COLOR[m]}>{choice}</Text> })
          }),
          note(<Text dimColor>Haiku is not offered for coding and is refused there. An agent counts toward every section with its model and effort. A project's own .lean-gate.json overrides these.</Text>)
        )}
        {section(
          'workflow', 'Workflow and limits',
          note(<Text dimColor>agent and read limits, and a note added to every session's prompt (Edit workflow text asks Claude to write it)</Text>),
          <Box flexDirection={rowDir} gap={1} flexWrap="wrap">
            {gb('wf-agents', `max agents per turn: ${cfg.max_agents === 0 ? 'no limit' : cfg.max_agents}`, () => setMaxAgents(c => cycle(AGENT_LIMITS, c.max_agents)))}
            {shown.has('delegate-after') && gb('wf-delegate', `delegate after ${cfg.delegate_after_lead_calls} reads`, () => setNum('delegate_after_lead_calls', c => cycle(DELEGATE_AFTER, c.delegate_after_lead_calls)))}
            {shown.has('context-limit') && gb('wf-context', `context limit ${kilo(cfg.context_limit)}`, () => setNum('context_limit', c => cycle(CONTEXT_LIMITS, c.context_limit)))}
            {gb('wf-go', `OpenCode Go: ${cfg.opencode_go === '' ? 'off' : cfg.opencode_go}`, () => editGlobal($, mem, (j, c) => (j.opencode_go = c.opencode_go === '' ? DEFAULT_GO_MODEL : '')))}
            {gb('wf-edit', 'Edit workflow text', editWorkflow)}
          </Box>,
          note(<Text dimColor wrap="truncate-end">{cfg.workflow === '' ? 'no workflow text set' : cfg.workflow}</Text>)
        )}
        {section(
          'settings', 'Settings',
          note(<Text dimColor>presses save to the global file, or to this project's .lean-gate.json while the switch says so</Text>),
          unknown.length > 0 && note(<Text color="warning" wrap="wrap">{`unknown or retired config names, ignored: ${unknown.join(', ')}`}</Text>),
          <Box flexDirection={rowDir} gap={1} flexWrap="wrap">
            {gb('set-target', `saving to: ${b.target === 'global' ? 'global' : 'this project'}`, flipTarget, true)}
          </Box>,
          <Box flexDirection={rowDir} gap={1} flexWrap="wrap">
            {REMINDER_RULES.map(r => gb(`set-rem-${r}`, `${REMINDER_LABEL[r]}: ${cfg.reminders[r] === 'every' ? 'every turn' : 'once'}`, () => stepReminder(r)))}
          </Box>,
          <Box flexDirection={rowDir} gap={1} flexWrap="wrap">
            {gb('set-scope', `rules judge: ${cfg.scope === 'everywhere' ? 'everywhere' : 'projects only'}`, () => editConfig($, mem, 'scope', (j, c) => (j.scope = c.scope === 'everywhere' ? 'projects' : 'everywhere')))}
            {gb('set-quiet', `quiet warnings: ${cfg.quiet ? 'on' : 'off'}`, () => editConfig($, mem, 'quiet', (j, c) => (j.quiet = !c.quiet)))}
            {gb('set-panel', `panel at start: ${cfg.panel_start}`, () => editConfig($, mem, 'panel_start', (j, c) => (j.panel_start = cycle(PANEL_STARTS, c.panel_start))))}
          </Box>,
          <Box flexDirection={rowDir} gap={1} flexWrap="wrap">
            {gb('set-statefile', `state file: ${stateFile === '' ? 'HANDOFF or STATE' : stateFile}`, stepStateFile)}
            {gb('set-demo', `public push blocks: ${demoIndex < 0 ? 'custom pattern' : DEMO_PRESETS[demoIndex]?.label}`, stepDemo)}
          </Box>,
          <Box flexDirection={rowDir} gap={1} flexWrap="wrap">
            {gb('set-reset', 'Reset to defaults', resetSettings)}
            {canUndo && gb('set-undo', 'Undo reset', undoReset)}
            {gb('set-export', 'Export', exportSettings)}
            {canImport && gb('set-import', 'Import', importSettings)}
          </Box>
        )}
        {section(
          'helpers', 'Built-in helpers',
          note(<Text dimColor>small scripts that run on their own; each is one click</Text>),
          <Box flexDirection={rowDir} gap={1} flexWrap="wrap">
            {HELPERS.map(k => gb(`hk-${k}`, `${HELPER_LABEL[k]}: ${cfg.helpers[k] ? 'on' : 'off'}`, () => toggleHelper(k)))}
          </Box>
        )}
        {section(
          'memory', 'Project memory',
          note(<Text dimColor wrap="truncate-end">{b.memory || 'no memory for this project yet'}</Text>),
          <Box flexDirection={rowDir} gap={1} flexWrap="wrap">
            {gb('mem-remember', 'Remember', remember, true)}
            {gb('mem-recall', 'Recall', recall)}
            {gb('mem-forget', 'Forget last', forgetLast)}
            {gb('mem-auto', `automatic: ${cfg.auto_memory ? 'on' : 'off'}`, () => toggleAuto('auto_memory'))}
          </Box>,
          note(<Text dimColor>automatic: Claude records decisions and milestones by itself</Text>),
          b.memoryProjects.length > 0 && (
            <Box flexDirection={rowDir} gap={1} flexWrap="wrap">
              <Text dimColor>link to</Text>
              {b.memoryProjects.map(n => gb(`mem-link-${n}`, n, () => memShell(`lean-gate memory link ${n}`)))}
            </Box>
          )
        )}
        {section(
          'board', 'Board (how agents talk to each other)',
          ...(b.board.length === 0 ? [note(<Text dimColor>not read yet: press Refresh</Text>)] : b.board.map(l => note(<Text dimColor wrap="truncate-end">{l}</Text>))),
          <Box flexDirection={rowDir} gap={1} flexWrap="wrap">
            {gb('board-refresh', 'Refresh', () => readBoard($))}
            {gb('board-ask', 'Ask Claude to check it', askBoard)}
          </Box>
        )}
        {section(
          'lessons', 'Lessons and local rules',
          ...(b.lessons.length === 0 ? [note(<Text dimColor>not read yet: press Refresh</Text>)] : b.lessons.map(l => note(<Text dimColor wrap="truncate-end">{l}</Text>))),
          <Box flexDirection={rowDir} gap={1} flexWrap="wrap">
            {gb('les-refresh', 'Refresh', () => readLessons($))}
            {gb('les-add', 'Add lesson', addLesson)}
            {gb('les-review', 'Review old', reviewLessons)}
            {gb('les-auto', `automatic: ${cfg.auto_lessons ? 'on' : 'off'}`, () => toggleAuto('auto_lessons'))}
          </Box>,
          note(<Text dimColor>a lesson seen twice becomes a local rule; automatic: Claude records them itself</Text>)
        )}
        {section(
          'review', 'Review',
          note(<Text dimColor>Reviewed marks the current commit as reviewed, so release tags pass the release-needs-review rule</Text>),
          <Box flexDirection={rowDir} gap={1} flexWrap="wrap">
            {b.release !== 'due' && gb('a-reviewed', 'Reviewed', reviewed)}
            {b.dueRepos.map(n => gb(`rv-${n}`, `Reviewed ${n}`, () => reviewChild(n)))}
          </Box>,
          b.release === 'due' && b.dueRepos.length === 0 && note(<Text dimColor>a review is due: use Review and Reviewed in the top row</Text>)
        )}
        {section(
          'ponytail', 'Ponytail',
          note(<Text dimColor wrap="truncate-end">{b.tools.find(l => l.startsWith('ponytail')) ?? 'ponytail: not read yet'}</Text>),
          <Box flexDirection={rowDir} gap={1} flexWrap="wrap">
            {gb('pt-mode', `mode: ${b.ptMode || 'off'}`, stepPonytail)}
            {gb('hk-ponytail', `hooks: ${cfg.helpers.ponytail ? 'on' : 'off'}`, () => toggleHelper('ponytail'))}
            {gb('pt-update', 'Update', runTool('ponytail', 'lean-gate vendor update ponytail', () => readTools($)))}
            {b.tools.some(l => l.startsWith('standalone')) && gb('pt-retire', 'Switch off standalone plugins', runTool('hub', 'lean-gate vendor retire', () => readTools($)))}
          </Box>,
          note(<Text dimColor>mode cycles off, lite, full, ultra (the lazy-senior-dev rules); hooks switches its startup and prompt hooks</Text>)
        )}
        {section(
          'wpdev', 'WordPress checks (performance audit, PHPCS)',
          note(<Text dimColor wrap="truncate-end">{b.tools.find(l => l.startsWith('phpcs')) ?? 'phpcs: not read yet'}</Text>),
          <Box flexDirection={rowDir} gap={1} flexWrap="wrap">
            {gb('audit-run', 'Performance audit', runTool('audit', 'lean-gate audit perf'), true)}
            {gb('phpcs-run', 'Run PHPCS', runTool('phpcs', 'lean-gate phpcs'), true)}
            {gb('phpcs-fix', 'Fix with PHPCBF', runTool('phpcbf', 'lean-gate phpcs fix'))}
            {gb('phpcs-std', `standard: ${cfg.phpcs_standard}`, stepStandard)}
            {gb('phpcs-status', 'Refresh', () => readTools($))}
          </Box>,
          note(<Text dimColor>the audit and PHPCS check the PHP files changed since the last tag; PHPCS needs PHP and Composer on this machine</Text>)
        )}
        {section(
          'packs', 'Packs (apply next session)',
          <Box flexDirection={rowDir} gap={1} flexWrap="wrap">
            {PACKS.flatMap(p => [gb(`${p}-on`, `${p} on`, () => setPack(p, 'on')), gb(`${p}-off`, `${p} off`, () => setPack(p, 'off'))])}
          </Box>,
          b.packs !== '' && note(<Text dimColor wrap="truncate-end">{b.packs}</Text>),
          note(<Text dimColor>Skill sets kept off so they cost no tokens at startup. on brings one back, off parks it. wp = WordPress skills, bricks = Bricks and BricksExtras skills, ui-ux = the UI/UX plugin.</Text>)
        )}
        {section(
          'stats', 'Rule stats (7 days)',
          b.stats.length === 0 ? note(<Text dimColor>no hits logged</Text>) : note(<Text dimColor wrap="truncate-end">{b.stats[0]}</Text>),
          ...statRows.slice(0, 5).map(statBar),
          ...(b.stats.includes('by project:') ? statsView(b.stats.slice(b.stats.indexOf('by project:'))) : []).map(l => note(<Text dimColor={!/^\d/.test(l)} wrap="truncate-end">{l}</Text>)),
          <Box flexDirection={rowDir} gap={1} flexWrap="wrap">
            {noisy !== undefined && gb('stats-off', `Turn off ${noisy[0]} (${noisy[1]} hits)`, () => editConfig($, mem, 'rules', j => (j.rules = { ...(j.rules as object), [noisy[0]]: 'off' })).then(() => readStats($)), true)}
            {gb('stats-refresh', 'Refresh', () => readStats($))}
          </Box>
        )}
        {section(
          'violations', 'Recent violations',
          note(<Text dimColor>newest first. Allow once or Block once overrides the last rule that fired, for one hit only</Text>),
          recent.length === 0 ? note(<Text dimColor>none</Text>) : recent.map(v => note(<Text wrap="truncate-end" color={v.action === 'block' ? 'error' : 'warning'}>{v.action} {v.rule} {cut(v.detail, 60)}</Text>)),
          onceRule !== undefined && (
            <Box flexDirection={rowDir} gap={1} flexWrap="wrap">
              {gb('once-allow', `Allow once: ${onceRule}`, () => setOnce('allow'))}
              {gb('once-block', `Block once: ${onceRule}`, () => setOnce('block'))}
            </Box>
          )
        )}
        <Box marginTop={1}>{gb('hide', 'Close lean-gate panel', () => $.ui.close({ id: PANE }))}</Box>
      </Box>
    )
  }).catch(($, e, next) => next(e))
}
