import type { EngineInterface, Register, SessionMessage, ToolCallInput } from 'claude-code'

import {
  ANSWERING,
  CODE_EDITED,
  GATED_TOOLS,
  isDelegation,
  ownerOnly,
  docFolders,
  readFolders,
  PY_MODULE_FILE,
  PY_PACKAGE,
  vaultDoc,
  vaultDocChange,
  editedText,
  judgedInput,
  shellCwd,
  ROUTING_KEYS,
  parseRegistry,
  projectAt,
  sectionsFor,
  changelogMissing,
  isBuilderCode,
  readsDocs,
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
  inCredentials,
  norm,
  secretInDiff,
  projectLayer,
  tightenOnly,
  loweredRules,
  opencodeProblem,
  isRunner,
  runnerSections,
  parseJson,
  parseStrict,
  releaseAction,
  readsPrivateInstructions,
  resolveDir,
} from './gate'
import type { Config, GitCall, Release, RoutingKey } from './gate'
import { layerPhrases, LEVEL_WORD, loadLayers, resolveLevels } from '../core/rules'
import type { Layer } from '../core/rules'
import { ponytailLevel, ponytailPlugin, ponytailState } from '../core/settings'
import { findRemote, modeLayer, modeText, resolveMode, OUTSIDE, OUTSIDE_KIND } from '../core/modes'
import type { ModeChoice } from '../core/modes'
import { inRepo, LEAN_DIR, ownerVault, vaultCandidates, vaultFor, withLean } from '../core/vault'
import { LEAN_FILES, readLean } from '../core/leanfile'
import { registry } from '../core/projectsmd'
import { findBoard, parseBoard, splitOpenRuns, STALE_RUN_HOURS } from '../core/board'
import { textHash } from '../core/tokens'
import { insecureLine, manifestsWithoutLock } from '../core/release'
import { isUserFacing, openItemsIn, phrasesIn, proseOnly, symbolsIn } from '../core/prose'
import { FIRST, NOTES, REMINDERS, STOPS } from '../core/stops'

const asObj = (v: unknown): Record<string, unknown> => (typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : {})

// What Claude is told to do with work routed to OpenCode: a brief file through the runner, never a Claude agent.
const runnerText = (r: string, k?: RoutingKey) => r === OUTSIDE
  ? `the best approved outside model: write a brief file that names each file it needs on an @file line, run lean-gate delegate run <brief> <output> ${(k && OUTSIDE_KIND[k]) ?? 'read'}, then verify the output before using it; do not start a Claude agent for that work`
  : `OpenCode ${r === 'go' ? 'Go (your subscription)' : 'free models'}: write a brief file and run lean-gate delegate run <brief> <output> ${r}, then verify the output before using it; do not start a Claude agent for that work`
// D22: per-edit rules whose warning is logged once a session per file.
const LOG_ONCE = new Set(['tracker-card-first'])
// Rule 8 counts reading tools only: Bash is neither counted nor ever denied.
const DELEGATE = new Set(['Read', 'Grep', 'Glob'])
const TOOL_MS = 3000
const LOG_LINES = 2000
const PROJECT_MARKERS = ['AGENTS.md', 'CLAUDE.md', '.git', 'README.md', 'package.json', 'composer.json']

const cut = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}\u2026` : s)
const base = (path: string) => norm(path).replace(/\/+$/, '').split('/').pop() ?? path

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
  // Skills loaded this session (kept across turns).
  leanLoaded: boolean
  // The machine setup mark (D65 G4), once seen; the gate blocks only after it.
  setupDone?: boolean
  wpSkill: boolean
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
  // Tracker facts by tracker name: when its start ran and whether a card was claimed (this session), the mirrored docs edited
  // since the last sync that followed a push, the pushes this turn not yet followed by a sync, and the trackers a past turn
  // pushed to without a sync (a sync in any later turn settles them).
  started: Map<string, number>
  claimed: Set<string>
  mirrored: Set<string>
  trPushed: Set<string>
  unsynced: Set<string>
  // D29 read cache (path, offset and limit to the text's fingerprint) and D37 repeated command sequences, this session.
  reads: Map<string, string>
  seqs: Map<string, number>
  // The lead's reading calls in a row (delegate-more).
  run: number
  chain: Promise<void>
}

// One queue for every note and log write.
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

// Which of the `_lean/` and `.git` paths from a folder up exist. The vault rules are sync, so the engine is asked about every
// path they may look at, all at once, before they run.
async function vaultMarks($: EngineInterface, dir: string): Promise<(path: string) => boolean> {
  const found = new Set<string>()
  await Promise.all(
    vaultCandidates(dir)
      .flatMap(c => [`${c}/${LEAN_DIR}`, `${c}/.git`])
      .map(async p => {
        if (await $.fs.exists(p).catch(() => false)) found.add(p)
      })
  )
  return p => found.has(p)
}

// 4.0 P1, D22, 5.0: the owner's vault for a folder: the nearest `_lean/` from it up (a `_lean/` inside a repo came with a clone
// and is skipped), else the "vault" the global lean-gate.json names (core/vault.ts vaultFor). Not cached, so a new one counts at once.
async function vaultAt($: EngineInterface, dir: string): Promise<string | undefined> {
  const found = ownerVault(dir, await vaultMarks($, dir))
  if (found !== undefined) return found
  const pointer = parseJson((await readText($, `${await claudeDir($)}/lean-gate.json`)) ?? '').vault
  if (typeof pointer !== 'string') return undefined
  return vaultFor(undefined, pointer, await vaultMarks($, pointer.replace(/\\/g, '/').replace(/\/+$/, '')))
}
const vaultOf = async ($: EngineInterface) => vaultAt($, norm(await $.session.cwd()))

// The `_lean/` settings. A bad line keeps its key's last good value (E7), kept in lean-gate/lean-good.json and written only when
// it changes.
async function leanValues($: EngineInterface, claude: string, vault: string): Promise<Record<string, unknown>> {
  // A file that is there but cannot be read counts as a broken one (a frontmatter with no end), so its last good values stay.
  const text = (r: Read) => (r.kind === 'ok' ? r.text : r.kind === 'error' ? '---' : undefined)
  const files = Object.fromEntries(await Promise.all(Object.keys(LEAN_FILES).map(async n => [n, text(await readFile($, `${vault}/${LEAN_DIR}/${n}`))] as const)))
  const file = `${claude}/lean-gate/lean-good.json`
  const kept = await readFile($, file)
  const all = kept.kind === 'ok' ? parseStrict(kept.text) : {}
  const before = asObj(all?.[vault])
  const { settings, good } = readLean(files, before)
  // Not over a file that could not be read or parsed: that would drop the values it keeps for every vault.
  if (kept.kind !== 'error' && all !== undefined && JSON.stringify(good) !== JSON.stringify(before)) await $.fs.write(file, `${JSON.stringify({ ...all, [vault]: good }, null, 2)}\n`).catch(() => undefined)
  return settings
}

// The global settings (`_lean/` first, then lean-gate.json) and the session project's file as JSON objects; a missing or bad
// file reads as {} (defaults).
const layers = async ($: EngineInterface) => {
  const text = async (path: string) => readText($, path).then(t => t ?? '')
  const vault = await vaultOf($)
  const claude = await claudeDir($)
  const global = parseJson(await text(`${claude}/lean-gate.json`))
  return {
    global: vault === undefined ? global : withLean(global, await leanValues($, claude, vault)),
    project: parseJson(await text(`${norm(await $.session.cwd())}/.lean-gate.json`)),
  }
}

// 5.0 E15: code is about to be edited without ponytail although the owner's level is not off. scripts/ponytail.mjs writes the
// session's level at its start, so no state file means its rules never reached this session; while the separate plugin is
// on, that plugin's own flag says it.
async function ponytailMissing($: EngineInterface): Promise<boolean> {
  const claude = await claudeDir($)
  const { global, project } = await layers($)
  if (ponytailLevel(global, project) === 'off') return false
  if (ponytailPlugin(await readText($, `${claude}/settings.json`))) return ((await readText($, `${claude}/.ponytail-active`))?.trim() ?? 'off') === 'off'
  const session = String(await $.session.id()).replace(/[^A-Za-z0-9-]/g, '')
  return ponytailState(await readText($, `${claude}/lean-gate/ponytail/${session}`)) === undefined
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
  // The owner's own levels (`_lean/`, the global file) win over every layer, packs included; a project's raise still holds.
  c.rules = resolveLevels(c.rules, await ruleLayers($).catch(() => []), id => id in c.rules, asObj(global.rules), asObj(projectLayer(project).rules)).levels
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
// diff tool or text filter, no colour, whatever the repo or user config says.
const git = ($: EngineInterface, dir: string, ms: number, args: string[]) =>
  $.process.run(['git', '-c', 'core.quotepath=off', ...(args[0] === 'diff' ? ['diff', '--no-ext-diff', '--no-textconv', '--no-color', ...args.slice(1)] : args)], { cwd: dir, timeoutMs: ms }).catch(() => undefined)

// Files a key is not looked for in, and that a read would only spend time on.
const NOT_TEXT = /\.(pdf|png|jpe?g|gif|webp|bmp|ico|zip|gz|7z)$/i
// The first key in a file a `git add` of this same command stages and git does not know yet: it has no diff, so it is read here.
// A file under a Credentials folder is read by git, as its commit is. shortcut: the first 300 files of an add, none over 2 MB.
async function newFileSecret($: EngineInterface, adds: GitCall[]): Promise<{ kind: string; file: string } | undefined> {
  for (const g of adds) {
    if (g.rest.some(v => v === '-u' || v === '--update')) continue
    const paths = g.rest.filter(v => !v.startsWith('-'))
    const forced = g.rest.some(v => v === '--force' || /^-[a-zA-Z]*f/.test(v))
    const listed = await git($, g.dir, TOOL_MS, ['ls-files', '--others', ...(forced ? [] : ['--exclude-standard']), '--', ...(paths.length > 0 ? paths : [':/'])])
    const files = (listed?.exitCode === 0 ? listed.stdout.split(/\r?\n/) : []).filter(n => n !== '' && !NOT_TEXT.test(n)).slice(0, 300)
    const found = await Promise.all(files.map(async file => {
      const path = resolveDir(g.dir, file)
      if (inCredentials(path)) return secretInDiff((await git($, g.dir, TOOL_MS, ['diff', '--no-index', '-U0', '--', '/dev/null', file]))?.stdout ?? '')?.kind
      const size = (await $.fs.stat(path).catch(() => undefined))?.size ?? 0
      return size > 2_000_000 ? undefined : secretKind((await readText($, path)) ?? '')
    }))
    const k = found.findIndex(kind => kind !== undefined)
    if (k >= 0) return { kind: found[k] as string, file: files[k] as string }
  }
  return undefined
}

// The projects lean-gate knows: the rows of the vault's PROJECTS.md, plus the lean-projects.json entries with no row (E6).
async function loadRegistry($: EngineInterface) {
  const vault = await vaultOf($)
  const own = parseRegistry(await readText($, `${await claudeDir($)}/lean-projects.json`))
  return vault === undefined ? own : registry(await readText($, `${vault}/PROJECTS.md`), vault, own)
}

// The Obsidian terminal is read as the shell it is on this machine.
const judged = async ($: EngineInterface, tool: string, e: ToolCallInput) => judgedInput(tool, e as unknown as Record<string, unknown>, (await $.env.get('OS')) === 'Windows_NT')

// E5: a python script is proven to only read while its folder holds no module an import would run; a folder that cannot be
// listed counts as holding one, unless it is not there: no script runs in it.
async function holdsModule($: EngineInterface, dir: string): Promise<boolean> {
  const list = await $.fs.list(dir).catch(() => undefined)
  if (list === undefined) return await $.fs.exists(dir).catch(() => true)
  for (const f of list) {
    if (PY_MODULE_FILE.test(f.name)) return true
    // Not only `dir`: a link to a folder is a package too.
    if (f.kind !== 'file' && PY_PACKAGE.test(f.name) && (await $.fs.list(`${dir}/${f.name}`).catch(() => undefined))?.some(x => /^__init__\./.test(x.name)) !== false) return true
  }
  return false
}

// D65 G4, E4, E6: what only the owner decides, when this call would do it. The vault's PROJECTS.md and RULES.md are the owner's
// only where a write changes the project list or a rule's gate tag or level.
async function ownerChange($: EngineInterface, tool: string, input: Record<string, unknown>, cwd: string): Promise<string | undefined> {
  const userHome = (await home($)) ?? ''
  const cmd = shellCommand(tool, input)
  const claude = `${await claudeDir($)}/`.toLowerCase()
  // Where a rule file may lower a rule: the vault, a group folder (outside any repo) and the global rule files.
  const mayLower = async (dir: string) => `${dir}/`.toLowerCase().startsWith(claude) || !inRepo(dir, await vaultMarks($, dir))
  const vaults: string[] = []
  const groups: string[] = []
  if (cmd !== undefined)
    for (const d of docFolders(cmd, cwd, userHome)) {
      if ((await vaultAt($, d)) === d) vaults.push(d)
      if (await mayLower(d)) groups.push(d)
    }
  const planted: string[] = []
  for (const d of (tool === 'Bash' && cmd !== undefined ? readFolders(cmd, cwd, userHome) : undefined) ?? []) if (await holdsModule($, d)) planted.push(d)
  const change = ownerOnly(tool, input, cwd, vaults, userHome, groups, planted)
  if (change !== undefined || !['Write', 'Edit', 'MultiEdit'].includes(tool)) return change
  const path = resolveDir(cwd, String(input.file_path ?? ''), userHome)
  const d = vaultDoc(path)
  if (d === undefined || !(d.doc === 'RULES.md' ? await mayLower(d.dir) : (await vaultAt($, d.dir)) === d.dir)) return undefined
  const r = await readFile($, path)
  // A document that cannot be read is judged as changed: the gate cannot tell what the write does.
  if (r.kind === 'error') return `a change to ${d.doc}`
  const before = r.kind === 'ok' ? r.text : ''
  return vaultDocChange(d.doc, before, editedText(tool, input, before), d.dir)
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
async function wporgCheck($: EngineInterface, mem: Mem, cfg: Config, cmd: string, cwd: string, rel: Release | undefined): Promise<string | undefined> {
  const svn = svnCommit(cmd)
  if (svn === undefined && (rel === undefined || !/^(zip\.php|git tag|gh release (create|upload))/.test(rel.what))) return undefined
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
  return trip($, mem, cfg, 'wporg-audit-before-release', detail, STOPS['wporg-audit-before-release'](why))
}

// Records a violation and returns the deny text when the rule blocks. Warn: allow and toast once per turn.
async function trip($: EngineInterface, mem: Mem, cfg: Config, rule: string, detail: string, message: string, canBlock = true, toast = true): Promise<string | undefined> {
  const level = effective(cfg, rule)
  if (level === 'off') return undefined
  const action = level === 'block' && canBlock ? 'block' : 'warn'
  // D22: a per-edit rule's warning for the same file is logged once a session (1046 of 2009 hits in 30 days were repeats).
  // Turn-end reminders keep their own once or every setting, and blocks are always logged.
  const seen = `${rule}\t${detail}`
  if (action === 'warn' && LOG_ONCE.has(rule)) {
    if (mem.logged.has(seen)) return undefined
    mem.logged.add(seen)
  }
  const row = [new Date(await $.clock.now()).toISOString(), base(await $.session.cwd()), rule, action, detail].map(s => s.replace(/[\t\r\n]+/g, ' ')).join('\t')
  await logRow($, mem, row)
  if (action === 'block') return message
  // Quiet warnings (Settings): logged, no pop-up.
  if (toast && !cfg.quiet && !mem.warned.has(rule)) {
    mem.warned.add(rule)
    $.ui.toast(NOTES.trip(rule, cut(detail, 60)))
  }
  return undefined
}

// A push of a version-shaped name is a release only when the repo has that tag: a branch called 1.x or v2 is not.
// Git not answering counts as no tag (fails open).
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
    }
  }

  // Skills loaded stay true for the whole session.
  const rec = await judged($, tool, e)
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
  // A shell call's command, and the folder it runs in (a terminal tool may name its own).
  const cmdText = shellCommand(tool, rec)
  const cwd = shellCwd(tool, rec, norm(await $.session.cwd()))

  if (hasEmDash(tool, rec)) {
    const deny = await trip($, mem, cfg, 'no-em-dashes', `em dash in ${cmdText !== undefined ? 'a commit message' : base(String(rec.file_path ?? tool))}`, STOPS['no-em-dashes']())
    if (deny !== undefined) return deny
  }

  // The text pack (D59) on prose a call writes or sends: a block stops it, a warning is logged.
  const prose = proseTarget(tool, rec)
  if (prose !== undefined && prose.text !== '') {
    const sym = symbolsIn(prose.text)
    if (sym.length > 0) {
      const deny = await trip($, mem, cfg, 'no-typographic-symbols', `${sym.join(', ')} in ${prose.where}`, STOPS['no-typographic-symbols'](sym.join(', '), prose.where))
      if (deny !== undefined) return deny
    }
    if (effective(cfg, 'no-ai-phrases') !== 'off') {
      const hits = phrasesIn(prose.text, layerPhrases(await ruleLayers($).catch(() => [])))
      if (hits.length > 0) {
        const deny = await trip($, mem, cfg, 'no-ai-phrases', `"${hits.slice(0, 3).join('", "')}" in ${prose.where}`, STOPS['no-ai-phrases'](hits.join('", "'), prose.where))
        if (deny !== undefined) return deny
      }
    }
  }
  if ((tool === 'Write' || tool === 'Edit' || tool === 'MultiEdit') && !mem.sourceRead && isUserFacing(norm(String(rec.file_path ?? '')))) {
    const deny = await trip($, mem, cfg, 'copy-needs-source', `${base(String(rec.file_path))} written before any source was read`, STOPS['copy-needs-source']())
    if (deny !== undefined) return deny
  }

  // D43: request input reaching eval, a shell, SQL or the page, in the code an edit writes (the git hook checks commits).
  if ((tool === 'Write' || tool === 'Edit' || tool === 'MultiEdit') && effective(cfg, 'insecure-code') !== 'off') {
    const path = norm(String(rec.file_path ?? ''))
    const hit = (outwardText(tool, rec) ?? '').split('\n').map(l => insecureLine(l, path)).find(d => d !== undefined)
    if (hit !== undefined) {
      const deny = await trip($, mem, cfg, 'insecure-code', `${hit} in ${base(path)}`, STOPS['insecure-code'](hit, base(path)))
      if (deny !== undefined) return deny
    }
  }

  // D44: a commit with a changed manifest and no lockfile beside it, when that folder has one.
  if (cmdText !== undefined && isGitCommit(cmdText) && effective(cfg, 'lockfile-with-manifest') !== 'off') {
    const top = (await git($, cwd, TOOL_MS, ['rev-parse', '--show-toplevel']))?.stdout?.trim()
    const staged = (await git($, cwd, TOOL_MS, ['diff', '--cached', '--name-only']))?.stdout ?? ''
    if (top) {
      const names = staged.split('\n').map(s => s.trim()).filter(Boolean)
      const present = new Set<string>()
      for (const n of names.filter(x => /(^|\/)(package|composer)\.json$/.test(x))) for (const l of ['package-lock.json', 'pnpm-lock.yaml', 'yarn.lock', 'bun.lockb', 'bun.lock', 'composer.lock']) {
        const p = `${n.replace(/[^/]*$/, '')}${l}`
        if (await $.fs.exists(`${norm(top)}/${p}`).catch(() => false)) present.add(p)
      }
      const lone = manifestsWithoutLock(names, p => present.has(p))
      if (lone.length > 0) {
        const deny = await trip($, mem, cfg, 'lockfile-with-manifest', `${lone.join(', ')} staged without its lockfile`, STOPS['lockfile-with-manifest'](lone.join(', ')))
        if (deny !== undefined) return deny
      }
    }
  }

  // Tokens (D29, D36, D37): warnings only, for the lead's own calls.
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
  if (isLead && tool === 'Read' && typeof rec.file_path === 'string' && !inCredentials(rec.file_path) && !NOT_TEXT.test(rec.file_path) && effective(cfg, 'read-cache') !== 'off') {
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
    const isShell = cmdText !== undefined
    let kind = secretKind(outward)
    let where = isShell ? 'a shell command' : base(String(rec.file_path ?? tool))
    // With -a or a `git add` in the same command (which has not run yet), the unstaged tracked changes are read as well, and so are
    // the new files that such a `git add` stages. A commit that names paths takes the unstaged changes of those paths only.
    const calls = isShell && kind === undefined ? gitCalls(outward, cwd, (await home($)) ?? '') : []
    const adds = calls.filter(g => g.sub === 'add' || g.sub === 'stage')
    const fresh = calls.some(g => g.sub === 'commit') ? await newFileSecret($, adds) : undefined
    if (fresh !== undefined) {
      kind = fresh.kind
      where = `a new file this commit stages (${fresh.file})`
    }
    for (const g of kind === undefined ? calls : []) {
      if (g.sub !== 'commit') continue
      const { all, paths } = commitArgs(g.rest)
      for (const args of [['diff', '--cached', '-U0'], ...(adds.length > 0 || all ? [['diff', '-U0']] : paths.length > 0 ? [['diff', '-U0', '--', ...paths]] : [])]) {
        const diff = await git($, g.dir, TOOL_MS, args)
        const hit = secretInDiff(diff?.stdout ?? '')
        if (hit !== undefined) {
          kind = hit.kind
          where = `${args.includes('--cached') ? 'the staged changes' : 'the changes this commit stages'} (${hit.file})`
          break
        }
      }
      if (kind !== undefined) break
    }
    if (kind !== undefined) {
      const deny = await trip($, mem, cfg, 'no-secrets-outward', `${kind} in ${where}`, STOPS['no-secrets-outward'](kind, where))
      if (deny !== undefined) return deny
    }
  }

  // A new session must be findable later: its title starts with the date and time. A card the user accepts (proposal_id) keeps its own title.
  if ((tool === 'mcp__ccd_session__start_session' || tool === 'mcp__ccd_session__hand_off_to_session') && rec.proposal_id === undefined && !/^(\d{4}-\d{2}-\d{2} \d{2}:\d{2}|\d{2}:\d{2} \d{2}-\d{2}-\d{4}) \S/.test(String(rec.title ?? ''))) {
    const deny = await trip($, mem, cfg, 'distinctive-session-names', 'sub-session title lacks a date and time', STOPS['distinctive-session-names']())
    if (deny !== undefined) return deny
  }

  // D65 G4, E4: registering folders, mapping modes, the machine setup, model approvals, answering a request and the owner's files
  // are the owner's, whoever calls.
  const owner = await ownerChange($, tool, rec, cwd)
  if (owner !== undefined) {
    const deny = await trip($, mem, cfg, 'owner-only', `${owner} by Claude`, owner === ANSWERING ? STOPS['owner-only-answer']() : STOPS['owner-only'](owner))
    if (deny !== undefined) return deny
  }

  // D8: in a folder the rules judge, no edit, agent or delegation until the skill is loaded and the folder is registered with a
  // mode. Edits of Claude's own files (memory, plans, the scratchpad) stay free. G4: it only warns until the machine setup is done.
  const gated = GATED_TOOLS.has(tool) || isDelegation(cmdText ?? '')
  const editPath = norm(String(rec.file_path ?? rec.notebook_path ?? ''))
  if (isLead && gated && effective(cfg, 'lean-gate-first') !== 'off' && !(editPath !== '' && (await ownFile($, editPath))) && (await inProject($))) {
    const missing: string[] = []
    if (!mem.leanLoaded && !(mem.leanLoaded = await skillInTranscript($, isLeanSkill, LEAN_MARKER))) missing.push(FIRST.skill())
    if (!(await registeredHere($, cfg))) missing.push(FIRST.register())
    if (missing.length > 0) {
      const what = editPath !== '' ? base(editPath) : tool === 'Agent' || tool === 'Task' ? 'an agent' : 'a delegated run'
      const deny = await trip($, mem, cfg, 'lean-gate-first', `${what} before: ${missing.join('; ')}`, STOPS['lean-gate-first'](missing.join(', then ')), await setupDone($, mem))
      if (deny !== undefined) return deny
    }
  }

  if (isLead && (tool === 'Edit' || tool === 'Write')) {
    const path = norm(String(rec.file_path ?? ''))
    if (CODE_EDITED.test(path) && effective(cfg, 'ponytail-active') !== 'off' && (await ponytailMissing($))) {
      const deny = await trip($, mem, cfg, 'ponytail-active', `ponytail is off: ${base(path)}`, STOPS['ponytail-active']())
      if (deny !== undefined) return deny
    }
    if (!mem.wpSkill && isWpCode(path, callText(tool, rec)) && !(mem.wpSkill = await skillInTranscript($, isWpSkill))) {
      const deny = await trip($, mem, cfg, 'wp-skills-for-wp-code', `WordPress code edited with no wp-* skill: ${base(path)}`, STOPS['wp-skills-for-wp-code']())
      if (deny !== undefined) return deny
    }
    if (!mem.docsRead && !mem.wpSkill && isBuilderCode(path, callText(tool, rec))) {
      const deny = await trip($, mem, cfg, 'docs-before-builder', `builder or WordPress code edited before reading its docs: ${base(path)}`, STOPS['docs-before-builder']())
      if (deny !== undefined) return deny
    }
  }

  // Card work starts on the tracker: any code edit in a tracker folder but a docs file, by the lead or a subagent.
  if ((tool === 'Edit' || tool === 'Write' || tool === 'MultiEdit') && effective(cfg, 'tracker-card-first') !== 'off') {
    const path = norm(String(rec.file_path ?? ''))
    const tr = trackerAt(cfg, path)
    const missing = tr === undefined || !CODE_EDITED.test(path) || trackerRe(tr.docs)?.test(path) === true ? [] : [tr.start_match !== '' && !mem.started.has(tr.name) ? 'start' : '', tr.claim_match !== '' && !mem.claimed.has(tr.name) ? 'card claim' : ''].filter(Boolean)
    if (tr !== undefined && missing.length > 0) {
      const deny = await trip($, mem, cfg, 'tracker-card-first', `${path} edited before the ${tr.name} ${missing.join(' and ')}`, STOPS['tracker-card-first'](tr.start || 'the tracker start'))
      if (deny !== undefined) return deny
    }
  }

  for (const r of cfg.custom) {
    if (!customHit(r, tool, rec)) continue
    const deny = await trip($, mem, cfg, r.id, r.message || `matched ${r.match}`, STOPS.custom(r.message || `custom rule ${r.id}`))
    if (deny !== undefined) return deny
  }

  if (e.tool === 'Agent') {
    // 4.0 D51: on another backend every subagent runs on that backend too, so the Claude-only model rules are off.
    const claude = !(await otherBackend($))
    if (isLead && cfg.max_agents > 0 && mem.agents > cfg.max_agents) {
      const deny = await trip($, mem, cfg, 'max-agents', `${mem.agents} subagents this turn, the limit is ${cfg.max_agents}`, STOPS['max-agents'](String(cfg.max_agents)))
      if (deny !== undefined) return deny
    }
    if (isLead && claude) {
      // Count and check in one step, with nothing awaited between, so parallel agents are each counted.
      const hit = sectionsFor(cfg.routing, rec)
      for (const k of hit) mem.agentsBy[k] = (mem.agentsBy[k] ?? 0) + 1
      mem.counted.set(e.tool_use_id, hit)
      const over = hit.find(k => cfg.agent_caps[k] > 0 && (mem.agentsBy[k] ?? 0) > cfg.agent_caps[k])
      if (over !== undefined) {
        const deny = await trip($, mem, cfg, 'max-agents', `${mem.agentsBy[over]} ${cfg.routing[over]} agents this turn, the limit is ${cfg.agent_caps[over]}`, STOPS['max-agents-section'](String(cfg.agent_caps[over]), cfg.routing[over]))
        if (deny !== undefined) return deny
      }
    }
    if (reviewUnscoped(rec)) {
      const deny = await trip($, mem, cfg, 'review-edited-files-only', cut(String(rec.description ?? 'review agent'), 60), STOPS['review-edited-files-only']())
      if (deny !== undefined) return deny
    }
    const tr = effective(cfg, 'tracker-brief') === 'off' ? undefined : trackerAt(cfg, await $.session.cwd())
    const brief = tr === undefined ? [] : briefProblems(tr, rec)
    if (brief.length > 0) {
      const deny = await trip($, mem, cfg, 'tracker-brief', brief.join('; '), STOPS['tracker-brief']())
      if (deny !== undefined) return deny
    }
    const runners = runnerSections(cfg.routing)
    const msg = {
      'agent-needs-model-effort': STOPS['agent-needs-model-effort'](ROUTING_KEYS.map(k => `${k}=${cfg.routing[k]}`).join(', ')),
      'no-haiku-coding': STOPS['no-haiku-coding'](),
      'opencode-routed-work': STOPS['opencode-routed-work'](runners.join(', '), runners.map(k => `${k} work: ${runnerText(cfg.routing[k], k)}`).join('; ')),
      'lead-only': STOPS['lead-only'](cfg.lead, cfg.mode_name),
    } as const
    for (const p of claude ? agentProblems(e, cfg.routing, cfg.lead) : []) {
      const deny = await trip($, mem, cfg, p.rule, p.detail, msg[p.rule as keyof typeof msg])
      if (deny !== undefined) return deny
    }
  }

  if (cmdText !== undefined) {
    if (effective(cfg, 'verdict-before-next') !== 'off' && (isGitCommit(cmdText) || isDelegation(cmdText))) {
      const { open, stale } = await openCards($).catch(() => ({ open: [] as string[], stale: [] as string[] }))
      // every commit would otherwise log a violation for the same old card
      const staleNote = `older than ${STALE_RUN_HOURS} h, not held: ${stale.join(', ')}`
      if (stale.length > 0 && !mem.logged.has(`verdict-before-next\t${staleNote}`)) {
        mem.logged.add(`verdict-before-next\t${staleNote}`)
        await trip($, mem, cfg, 'verdict-before-next', staleNote, '', false)
      }
      if (open.length > 0) {
        const deny = await trip($, mem, cfg, 'verdict-before-next', `no result given on ${open.join(', ')}`, STOPS['verdict-before-next'](open.join(', ')))
        if (deny !== undefined) return deny
      }
    }
    if (effective(cfg, 'no-demo-files-public') !== 'off' && isGitPush(cmdText)) {
      const files = await publicDemoFiles($, cwd, cfg.demo_pattern)
      if (files.length > 0) {
        const deny = await trip($, mem, cfg, 'no-demo-files-public', `public repo would get: ${cut(files.join(', '), 100)}`, STOPS['no-demo-files-public']())
        if (deny !== undefined) return deny
      }
    }
    if (effective(cfg, 'tracker-git-codes') !== 'off' && cfg.trackers.length > 0) {
      const calls = gitCalls(cmdText, cwd, (await home($)) ?? '')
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
        const s = (subject === '' ? heredocSubject(cmdText) : subject)?.slice(0, MATCH_CHARS)
        // A subject the shell builds from a variable ($MSG) is not known here, so it is not judged.
        if (tr.code !== '' && s !== undefined && s !== '' && !s.startsWith('$') && !new RegExp(`^(?:${tr.code})`, 'i').test(s)) problems.push('the commit subject does not start with a card code')
        if (problems.length === 0) continue
        const deny = await trip($, mem, cfg, 'tracker-git-codes', `${tr.name}: ${problems.join('; ')}`, STOPS['tracker-git-codes'](tr.name, problems.join('; ')))
        if (deny !== undefined) return deny
      }
    }
    const oc = opencodeProblem(cmdText, cfg.opencode_go !== '')
    if (oc !== undefined) {
      const deny = await trip($, mem, cfg, 'free-opencode-only', oc, STOPS['free-opencode-only'](cfg.opencode_go === '' ? '' : ' or an opencode-go/ model'))
      if (deny !== undefined) return deny
    }
    const relAny = await tagExists($, releaseAction(cmdText, cwd, (await home($)) ?? ''))
    if (relAny !== undefined && effective(cfg, 'changelog-before-tag') !== 'off' && !relAny.what.startsWith('git push') && (await changelogUnchanged($, relAny.dir))) {
      const deny = await trip($, mem, cfg, 'changelog-before-tag', `${relAny.what} with no changelog or readme change since the last tag`, STOPS['changelog-before-tag']())
      if (deny !== undefined) return deny
    }
    if (effective(cfg, 'wporg-audit-before-release') !== 'off') {
      const deny = await wporgCheck($, mem, cfg, cmdText, cwd, relAny)
      if (deny !== undefined) return deny
    }
  }

  if (isLead && counted) {
    const limit = cfg.delegate_after_lead_calls
    if (before >= limit && effective(cfg, 'delegate-more') === 'block') {
      const deny = await trip($, mem, cfg, 'delegate-more', `${before} reads since the last prompt, edit or agent call`, STOPS['delegate-more'](isRunner(cfg.routing.read) ? runnerText(cfg.routing.read) : `a subagent (${cfg.routing.read})`))
      if (deny !== undefined) return deny
    } else if (before + 1 === limit) await trip($, mem, cfg, 'delegate-more', `${limit} reads in a row, consider a subagent`, '', false)
  }

  if (isLead && tool === 'Agent') mem.run = 0
  return undefined
}

// After the tool ran: what the turn-end rules need to know.
async function after($: EngineInterface, mem: Mem, e: ToolCallInput, ran: { deny?: string; isError?: true }) {
  if (ran.deny !== undefined) return
  const tool = String(e.tool)
  const rec = await judged($, tool, e)
  const cmd = shellCommand(tool, rec)
  if (cmd !== undefined && !ran.isError) {
    const cwd = shellCwd(tool, rec, norm(await $.session.cwd()))
    // Every action counts: `git tag v1 && git push origin v1` is a tag and its push.
    for (const found of releaseActions(cmd, cwd, (await home($)) ?? '')) {
      const rel = await tagExists($, found)
      if (rel?.what.startsWith('git tag')) mem.tagged = true
      // Only a push that sends tags publishes the release; a plain push leaves the tag local.
      if (rel?.what === 'git push of tags') mem.pushed = true
    }
    const cfg = await loadConfig($)
    if (cfg.trackers.length > 0) {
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
    }
  }
  if (cmd !== undefined && isCheckCommand(cmd)) mem.checked = true
  if (cmd !== undefined && isTestCommand(cmd)) mem.tested = true
  if (cmd !== undefined && isPhpcsCommand(cmd)) mem.phpcs = true
  if (cmd !== undefined && isWporgAuditCommand(cmd) && !ran.isError) {
    // Only a finished scan counts: its summary line is in the output (a pipe can hide a failed run's exit status).
    const out = (ran as { result?: { stdout?: unknown } }).result?.stdout
    if (typeof out !== 'string' || /WPORG AUDIT: \d+ finding/.test(out)) mem.wporg = true
  }
  // 4.0 D12, D21: a helper's result counts as checked once a test, check, live run, read or diff follows it; words never count.
  if (!ran.isError && (tool === 'Agent' || tool === 'Task' || (cmd !== undefined && isDelegation(cmd)))) mem.unchecked = true
  else if (['Read', 'Grep', 'Glob'].includes(tool) || /Browser|claude-in-chrome|preview_/i.test(tool)) mem.unchecked = false
  else if (cmd !== undefined && (isTestCommand(cmd) || isCheckCommand(cmd) || /(^|[\s;&|(])(curl|wget|http|ssh|wp)\s|\bgit\s+(diff|show)\b/.test(cmd))) mem.unchecked = false
  if ((tool === 'Edit' || tool === 'Write' || tool === 'MultiEdit') && !ran.isError) {
    const path = norm(String(rec.file_path ?? ''))
    const cfg = await loadConfig($)
    const tr = trackerAt(cfg, path)
    if (tr !== undefined && trackerRe(tr.mirrored)?.test(path)) mem.mirrored.add(tr.name)
    if (isStateFile(path, cfg.state_file)) mem.stateTouched = true
    else if (CODE_EDITED.test(path)) {
      mem.edited.add(path)
      // Code changed after the audit: the release needs a fresh one.
      mem.wporg = false
      // PHPCS is for WordPress code only: a WordPress PHP edit, or any PHP once the WordPress skills are loaded.
      if (/\.php$/i.test(path) && (mem.wpSkill || isWpCode(path, callText(tool, rec)))) mem.php++
    }
  }
}

export const register: Register = on => {
  const mem: Mem = { edited: new Set(), stateTouched: false, tested: false, phpcs: false, php: 0, warned: new Set(), logged: new Set(), nagged: new Set(), leanLoaded: false, wpSkill: false, docsRead: false, sourceRead: false, live: false, checked: false, unchecked: false, agents: 0, agentsBy: {}, counted: new Map(), tagged: false, pushed: false, wporg: false, started: new Map(), claimed: new Set(), mirrored: new Set(), trPushed: new Set(), unsynced: new Set(), reads: new Map(), seqs: new Map(), run: 0, chain: Promise.resolve() }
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
          notes.push(`${rule}: ${detail}${level === 'block' ? NOTES.stop() : ''}`)
        }
        if (unpushed) await miss('push-after-tag', REMINDERS['push-after-tag']())
        if (effective(cfg, 'verdict-before-next') !== 'off') {
          const { open } = await openCards($).catch(() => ({ open: [] as string[], stale: [] as string[] }))
          if (open.length > 0) await miss('verdict-before-next', REMINDERS['verdict-before-next'](open.join(', ')))
        }
        for (const name of unsynced) await miss('tracker-sync-after-push', REMINDERS['tracker-sync-after-push'](name, cfg.trackers.find(t => t.name === name)?.sync || 'the tracker sync'))
        // Warned once, then quiet until a turn fixes it (touches the state file, runs tests or PHPCS), which re-arms it.
        // A folder that is not a project (a scratch chat) has no state file or tests to keep, so it is never judged.
        const project = n > 0 && (await inProject($))
        const nag = async (rule: string, broken: boolean, fixed: boolean, detail: string) => {
          if (fixed) mem.nagged.delete(rule)
          // A reminder set to "every" warns every turn instead.
          const every = cfg.reminders[rule] === 'every'
          if (!broken || !project || (!every && mem.nagged.has(rule))) return
          if (!every) mem.nagged.add(rule)
          await miss(rule, detail)
        }
        await nag('state-file-fresh', !stateTouched, stateTouched, REMINDERS['state-file-fresh'](String(n)))
        await nag('tests-before-done', !tested, tested, REMINDERS['tests-before-done'](String(n)))
        await nag('phpcs-before-done', php && !phpcsRan, phpcsRan, REMINDERS['phpcs-before-done']())
        await nag('fast-checks-before-done', !checked, checked, REMINDERS['fast-checks-before-done'](String(n)))
        // The final reply (D59 chat flags, D60): flagged for the next turn, never denied.
        if (answer.trim() !== '') {
          if (proseOnly(answer).includes(String.fromCharCode(0x2014))) await miss('no-em-dashes', REMINDERS['no-em-dashes']())
          const sym = symbolsIn(answer)
          if (sym.length > 0) await miss('no-typographic-symbols', REMINDERS['no-typographic-symbols'](sym.join(', ')))
          if (effective(cfg, 'no-ai-phrases') !== 'off') {
            const hits = phrasesIn(answer, layerPhrases(await ruleLayers($).catch(() => [])))
            if (hits.length > 0) await miss('no-ai-phrases', REMINDERS['no-ai-phrases'](hits.slice(0, 3).join('", "')))
          }
          const open = openItemsIn(answer)
          if (open !== undefined) await miss('no-open-items', REMINDERS['no-open-items'](open))
        }
        // D12, D21: judged on what ran, not on the reply's words.
        if (unchecked) await miss('no-unverified-claims', REMINDERS['no-unverified-claims']())
        if (notes.length > 0) await pendingNote($, mem, NOTES.lastTurn(notes.join('; '))).catch(() => undefined)
        if (fired.length > 0 && !cfg.quiet) $.ui.toast(NOTES.reminded(fired.length === 1 ? 'one reminder' : `${fired.length} reminders`, fired.join(', ')))
      })().catch(() => undefined)
    }
    return result
  }).catch(($, e, next) => next(e))

  on('session.end', async ($, e, next) => {
    if (e.reason === 'clear') {
      mem.run = 0
      mem.leanLoaded = mem.wpSkill = mem.docsRead = mem.wporg = mem.sourceRead = mem.live = mem.checked = false
      mem.seqs.clear()
      mem.reads.clear()
      mem.nagged.clear()
      mem.logged.clear()
      mem.started.clear()
      mem.claimed.clear()
      mem.mirrored.clear()
      mem.unsynced.clear()
    }
    return next(e)
  }).catch(($, e, next) => next(e))

  on('session.start', async ($, e, next) => {
    const result = await next(e)
    // Notes and log housekeeping run after the session has started, not in front of it.
    void (async () => {
      // In a tracker folder the cards say what to do: Claude is told to start there (the session-start hook cannot reach the prompt
      // from here, so it goes through the pending note the next prompt hands over). Written first, so nothing can delay it.
      const cfg = await loadConfig($)
      const tr = cfg.mode === 'off' ? undefined : trackerAt(cfg, await $.session.cwd())
      if (tr !== undefined && tr.start !== '') await pendingNote($, mem, NOTES.tracker(tr.name, tr.start)).catch(() => undefined)
      await trimLog($, mem)
      const lowered = await projectLowers($)
      if (lowered.length > 0) $.ui.toast(NOTES.lowered(cut(lowered.join(', '), 100)))
      const unknown = await unknownConfig($)
      if (unknown.length > 0) $.ui.toast(NOTES.unknown(cut(unknown.join(', '), 120)))
    })().catch(() => undefined)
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

  on('prompt.compose', async ($, e, next) => {
    const result = await next(e)
    const { workflow, auto_memory, auto_lessons, mode, routing, agent_caps, opencode_go } = await loadConfig($)
    const sections = [...result.sections]
    // B6, D32: one short block, the same every turn while the folder and mode stay (so it stays cached).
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
    return sections.length === result.sections.length ? result : { sections }
  }).catch(($, e, next) => next(e))
}