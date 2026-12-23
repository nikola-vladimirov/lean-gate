// Reading and writing what the Settings and Projects tabs show: _lean/*.md, RULES.md and PROJECTS.md in the vault (through
// Obsidian, so an open note follows), and lean-gate.json and lean-good.json in the Claude folder (read only).
/* eslint-disable security/detect-object-injection -- security-ok: keys are role, rule, level and settings names from fixed lists, or array indexes */
import { FileSystemAdapter, TFile, type App } from 'obsidian'
import { existsSync, readFileSync } from 'fs'
import { readFile } from 'fs/promises'
import { homedir } from 'os'
import { join } from 'path'
import { LEAN_FILES, editFront, emptyLeanFile, readLeanFile, workStyle, type WorkStyle } from '../core/leanfile'
import { findRemote } from '../core/modes'
import { parseProjects, type Project } from '../core/projectsmd'
import { LEAN_DIR, inRepo } from '../core/vault'
import { isSecretPath } from './lean'
import type LeanGatePlugin from './main'
import { claudeScan, editLeanText, norm, planWrites, readValues, samePath, unwritten, type ClaudeScan, type Values } from './settings-model'

export const claudeDir = (): string => norm(process.env.CLAUDE_CONFIG_DIR || join(homedir(), '.claude'))

// Read with Node where the vault is a folder: Obsidian runs every adapter call one after another, so a read there waits behind
// its listing of the whole vault and everything else queued at a start.
export async function readText(app: App, path: string): Promise<string | undefined> {
  const { adapter } = app.vault
  if (!(adapter instanceof FileSystemAdapter)) return (await adapter.exists(path)) ? adapter.read(path) : undefined
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- security-ok: a settings or note file of this vault
  return readFile(adapter.getFullPath(path), 'utf8').catch((error: unknown) => {
    if ((error as { code?: unknown }).code === 'ENOENT') return undefined
    throw error
  })
}

// Edits one file of the vault; a new one is made, with its folder. One that is there is read and written in one step, also when
// Obsidian does not know it (yet): its queue can be long, and a text read before the wait would undo what was written meanwhile.
export async function writeText(app: App, path: string, edit: (text: string | undefined) => string): Promise<void> {
  const file = app.vault.getAbstractFileByPath(path)
  if (file instanceof TFile) {
    await app.vault.process(file, data => edit(data))
    return
  }
  const { adapter } = app.vault
  if (await adapter.exists(path)) {
    await adapter.process(path, edit)
    return
  }
  const dir = path.slice(0, Math.max(0, path.lastIndexOf('/')))
  if (dir !== '' && !(await adapter.exists(dir))) await adapter.mkdir(dir)
  await adapter.write(path, edit(undefined))
}

const record = (v: unknown): Record<string, unknown> => (typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : {})

function jsonOf(text: string | undefined): Record<string, unknown> {
  try {
    return record(JSON.parse(text ?? '{}'))
  } catch {
    return {}
  }
}

// eslint-disable-next-line security/detect-non-literal-fs-filename -- security-ok: lean-gate's and Claude's own files
const readJson = async (file: string): Promise<Record<string, unknown>> => jsonOf(await readFile(file, 'utf8').catch(() => undefined))

// The last good value of each line of this vault's files that has a mistake now.
const goodFor = (lastGood: Record<string, unknown>, vault: string): Record<string, unknown> => record(Object.entries(lastGood).find(([path]) => samePath(path, vault))?.[1])

export interface Loaded {
  values: Values
  files: Record<string, string | undefined> // the settings files as they were read
  hasSettings: boolean // at least one settings file is in _lean/
  inRepo: boolean // the vault is inside a git repo, so lean-gate does not read its _lean/
  rules: string | undefined
  projects: string | undefined
}

export async function load(plugin: LeanGatePlugin): Promise<Loaded> {
  const { app } = plugin
  const vault = norm(plugin.vaultPath() ?? '')
  const names = Object.keys(LEAN_FILES)
  const [json, lastGood, rules, projects, ...texts] = await Promise.all([
    readJson(`${claudeDir()}/lean-gate.json`),
    readJson(`${claudeDir()}/lean-gate/lean-good.json`),
    readText(app, 'RULES.md'),
    readText(app, 'PROJECTS.md'),
    ...names.map(n => readText(app, `${LEAN_DIR}/${n}`)),
  ])
  const files: Record<string, string | undefined> = Object.fromEntries(names.map((n, i) => [n, texts[i]]))
  return {
    values: readValues({ json, files, good: goodFor(lastGood, vault) }),
    files,
    hasSettings: texts.some(t => t !== undefined),
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- security-ok: looks for a .git above the vault
    inRepo: vault !== '' && inRepo(vault, p => existsSync(p)),
    rules,
    projects,
  }
}

// The ponytail and grill settings for a chat that is starting (ChatHost.workStyle is not async): general.md, else lean-gate.json.
export function workStyleNow(vaultPath: string | undefined): WorkStyle {
  const vault = norm(vaultPath ?? '')
  const read = (file: string): string | undefined => {
    try {
      // eslint-disable-next-line security/detect-non-literal-fs-filename -- security-ok: the vault's own note and lean-gate's files
      return readFileSync(file, 'utf8')
    } catch {
      return undefined
    }
  }
  // A vault inside a git repo is not read (D22), as in load.
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- security-ok: looks for a .git above the vault
  const general = vault === '' || inRepo(vault, p => existsSync(p)) ? undefined : read(`${vault}/${LEAN_DIR}/general.md`)
  const json = jsonOf(read(`${claudeDir()}/lean-gate.json`))
  const good = goodFor(jsonOf(read(`${claudeDir()}/lean-gate/lean-good.json`)), vault)
  return workStyle(readValues({ json, files: { 'general.md': general }, good }).effective)
}

// Whether the ponytail plugin of its own is still on in Claude: lean-gate's stays quiet while it is (lean-gate vendor retire).
export async function separatePonytail(): Promise<boolean> {
  return record((await readJson(`${claudeDir()}/settings.json`)).enabledPlugins)['ponytail@ponytail'] === true
}

// What the last scan of this computer learned about Claude Code.
export async function savedClaudeScan(): Promise<ClaudeScan> {
  return claudeScan(await readJson(`${claudeDir()}/lean-gate/machine.json`))
}

// Why a change may not be written: the value is not one lean-gate takes, or writing it would drop what a mistake in the file hides.
function refusal(file: string, changes: Record<string, unknown>, values: Values): string | undefined {
  for (const key of Object.keys(changes)) {
    const top = key.split('.')[0] ?? key
    const hidden = values.problems.find(p => p.file === file && (p.key === '' || (!key.includes('.') && p.key.split('.')[0] === top)))
    if (hidden !== undefined) return `${file} has a mistake on line ${hidden.line}: fix it first (see Mistakes at the top).`
  }
  return readLeanFile(file, editFront(emptyLeanFile(file), changes)).problems[0]?.message
}

// A file changed between the reading and the writing of a save.
class Changed extends Error {}
const MOST_TRIES = 5

// One write at a time: each change is worked out from the files as they are when its turn comes, and worked out anew when one of
// them was changed elsewhere before the write (a list such as folder_modes is written whole, so it would undo that change).
let queue: Promise<unknown> = Promise.resolve()
export function save(plugin: LeanGatePlugin, change: Record<string, unknown> | ((values: Values) => Record<string, unknown>)): Promise<void> {
  const once = async (): Promise<void> => {
    const { values, files, hasSettings } = await load(plugin)
    if (!hasSettings) throw new Error('There is no _lean folder with settings yet.')
    const changes = typeof change === 'function' ? change(values) : change
    const writes = planWrites(changes, values)
    for (const { file, changes: c } of writes) {
      const no = refusal(file, c, values)
      if (no !== undefined) throw new Error(no)
    }
    for (const { file, changes: c } of writes) {
      const path = `${LEAN_DIR}/${file}`
      await writeText(plugin.app, path, text => {
        if (text !== files[file]) throw new Changed(`${file} keeps changing on disk, so this was not saved. Try again.`)
        return editLeanText(file, text, c)
      })
      // Read back: a write that did not land is said, never silent.
      const lost = unwritten(file, await readText(plugin.app, path), c)
      if (lost !== undefined) throw new Error(`${lost} was not saved to ${file}. Try again.`)
    }
  }
  const run = queue.then(async () => {
    for (let tries = 1; ; tries++) {
      try {
        return await once()
      } catch (error) {
        if (!(error instanceof Changed) || tries >= MOST_TRIES) throw error
      }
    }
  })
  queue = run.catch(() => undefined)
  return run
}

// The registered projects of PROJECTS.md (full paths).
export async function projectsOf(plugin: LeanGatePlugin, text?: string): Promise<Project[]> {
  const vault = norm(plugin.vaultPath() ?? '')
  const source = text ?? (await readText(plugin.app, 'PROJECTS.md'))
  if (source === undefined || vault === '') return []
  return parseProjects(source, vault)
}

// The git remote of a folder, which can decide its How careful setting.
export const remoteOf = (dir: string): Promise<string | undefined> =>
  findRemote(
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- security-ok: git's own files of a registered project
    p => (isSecretPath(p) ? Promise.resolve(undefined) : readFile(p, 'utf8').catch(() => undefined)),
    dir,
  )
