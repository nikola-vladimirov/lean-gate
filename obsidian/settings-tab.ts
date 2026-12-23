// The Settings tab: mistakes in the files first, the move into the vault while there is no _lean folder, then every setting.
import { Notice, TFile } from 'obsidian'
import { LEAN_DIR } from '../core/vault'
import type { HomeView, Part } from './home'
import { actions, button, item, list, muted } from './home-ui'
import { ask } from './host'
import { shown } from './run'
import { CHAT_SETTINGS_PART } from './settings-chat'
import { FILES_PART } from './settings-files'
import { BROWSER_PART, GENERAL_PART, HOW_PART } from './settings-general'
import { GUARDRAILS_PART } from './settings-guardrails'
import { load } from './settings-io'
import { settingsPart, watchSettings } from './settings-parts'
import { PROJECT_SETTINGS_PART, WHO_PART } from './settings-who'

const MOVE_MS = 120_000

// Opens a settings file with the cursor on the line a mistake is on.
async function openAt(view: HomeView, path: string, line: number): Promise<void> {
  const file = view.app.vault.getAbstractFileByPath(path)
  if (!(file instanceof TFile)) {
    new Notice(`${path} is not in this vault.`)
    return
  }
  // In source mode: the values are frontmatter, which the live preview hides, so the cursor would land below them.
  await view.app.workspace.getLeaf(false).openFile(file, { state: { mode: 'source', source: true }, eState: { line: line - 1 } })
}

async function mistakes(into: HTMLElement, view: HomeView): Promise<void> {
  const { problems } = (await load(view.plugin)).values
  if (problems.length === 0) return
  muted(into, 'lean-gate keeps the last good value until a mistake is fixed.')
  const items = list(into)
  for (const p of problems) {
    const li = item(items)
    li.createDiv({ cls: 'lg-error', text: `${p.file}, line ${p.line}: ${p.message}` })
    button(actions(li), 'Open', () => openAt(view, `${LEAN_DIR}/${p.file}`, p.line), { key: `mistake:${p.file}:${p.line}:${p.key}`, about: `${p.file} at line ${p.line}` })
  }
}

// The two ways into the vault, as words: moving what this computer has set, or starting from nothing when nothing is set
// (the dry run says which, core/migrate-vault.ts).
const MOVE = {
  intro: 'Moving them copies them into _lean/ and keeps the originals; it can be undone. This is what it would do:',
  button: 'Move the settings into this vault',
  ask: { title: 'Move the settings into this vault?', lines: ['Your lean-gate settings are copied into _lean/ in this vault; the originals are kept. lean-gate move-to-vault --undo puts it back.'], yes: 'Move them' },
}
const START = {
  intro: 'Nothing is set on this computer yet. Starting here makes the settings files in _lean/; they set nothing until you change something, and it can be undone. This is what it would do:',
  button: 'Start settings here',
  ask: { title: 'Start settings in this vault?', lines: ['The settings files are made in _lean/ in this vault; they set nothing yet. lean-gate move-to-vault --undo takes them away again.'], yes: 'Start them' },
}

// While there is no _lean folder with settings: what the move there would do, and the owner's button to do it.
async function setup(into: HTMLElement, view: HomeView): Promise<void> {
  const { plugin } = view
  const loaded = await load(plugin)
  if (loaded.inRepo) {
    muted(into, 'This vault is inside a git repository, so lean-gate does not read its _lean folder: a cloned repository must not set your rules. Keep the vault outside a repository to set things here.')
    return
  }
  if (loaded.hasSettings) return
  into.createEl('p', { text: 'This vault has no settings files in _lean/ yet, so there is nothing to change here.' })
  const problem = plugin.problem()
  if (problem !== undefined) {
    muted(into, problem)
    return
  }
  const args = ['move-to-vault', '--path', plugin.abs('')]
  const dry = await plugin.cli(args, '', MOVE_MS)
  if (dry.ok && /^nothing to move/m.test(dry.out)) {
    muted(into, shown(dry))
    return
  }
  const way = dry.ok && dry.out.includes('starts settings in this vault') ? START : MOVE
  muted(into, way.intro)
  // All of it: what the button does must be readable before the press.
  into.createEl('pre', { cls: 'lg-code', text: shown(dry, Infinity), attr: { tabindex: 0, 'data-key': 'move:dry', 'aria-label': 'What it would do' } })
  if (!dry.ok) return
  button(
    actions(into),
    way.button,
    async () => {
      if ((await ask(view.app, way.ask)) === undefined) return
      const done = await plugin.cli([...args, '--apply'], '', MOVE_MS)
      // How it ended: the last line on success (the plan above it is long), else what went wrong.
      new Notice(done.ok ? done.out.trim().split('\n').at(-1) || 'Done.' : (done.problem ?? (done.err.trim() || shown(done))), 15000)
      view.redraw()
    },
    { key: 'move:apply', primary: true },
  )
}

export const SETTINGS_PARTS: Part[] = [
  settingsPart('mistakes', 'Mistakes in the settings files', mistakes),
  settingsPart('setup', 'Settings in this vault', setup, p => watchSettings(p) || p === LEAN_DIR),
  HOW_PART,
  GUARDRAILS_PART,
  WHO_PART,
  PROJECT_SETTINGS_PART,
  GENERAL_PART,
  BROWSER_PART,
  FILES_PART,
  CHAT_SETTINGS_PART,
]
