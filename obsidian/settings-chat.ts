// The chat's settings (agents, keys, daily limits, the note timer). Kept in the plugin's data.json, not in the vault; every change is
// in memory at once, where the host reads it, and written a moment later. API keys go to Obsidian's secret storage only.
import { statSync } from 'fs'
import { Notice, Setting, type ButtonComponent, type DropdownComponent, type TextComponent } from 'obsidian'
import { APP_RECORDS_DEFAULT } from './app-records'
import type { ChatAgent } from './chat-types'
import type { HomeView, Part } from './home'
import { actions, button, failed, muted, plain, section } from './home-ui'
import { ask, defaultClaudeExe } from './host'
import { capOf, configOf, configWords, withCap, withoutConfig } from './host-parts'
import { isFile, run } from './run'
import { row } from './settings-parts'
import { folderNames, skipSays } from './skip'

// What Import said last, shown under its button.
let imported = ''

// Each control keeps its focus over a redraw by its key.
const keyed = <T extends TextComponent | DropdownComponent | ButtonComponent>(c: T, key: string): T => {
  const el = 'inputEl' in c ? c.inputEl : 'selectEl' in c ? c.selectEl : c.buttonEl
  el.dataset.key = key
  return c
}

const versions = new Map<string, string>()

// The program the Claude Code chat runs, picked as the host picks it (host.ts exe), and its version.
async function claudeUsed(given: string, cwd: string): Promise<string> {
  const path = given === '' ? defaultClaudeExe() : given
  if (!isFile(path)) return `No claude.exe at ${path}, so the chat adapter runs its own Claude Code.`
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- security-ok: the program the owner's settings name
  const key = `${path} ${statSync(path).mtimeMs}`
  let version = versions.get(key)
  if (version === undefined) {
    const r = await run({ file: path, args: ['--version'] }, cwd, 15_000)
    version = /\d+\.\d+\.\d+/.exec(r.ok ? r.out : '')?.[0] ?? ''
    if (version !== '') versions.set(key, version)
  }
  return version === '' ? `The chat runs ${path}; it did not say its version.` : `The chat runs ${path}, version ${version}.`
}

function chat(into: HTMLElement, view: HomeView): void {
  const { plugin } = view
  const { chatSettings: s, chatHost: host } = plugin
  const save = (): void => plugin.persist()

  muted(into, "A chat agent is a program that runs on this computer when a chat starts. These are kept by the plugin, not in the vault; API keys in Obsidian's secret storage.")
  row(into, 'Chat agent to start with').addDropdown(drop => {
    keyed(drop, 'chat:default')
    for (const a of host.agents()) drop.addOption(a.id, a.name)
    drop.setValue(host.defaultAgentId()).onChange(value => {
      s.defaultAgent = value
      save()
    })
  })
  row(into, 'Pay with', "Account is the chat agent's own sign-in. API key is the key set below, paid per use.").addDropdown(drop =>
    keyed(drop, 'chat:pool')
      .addOption('account', 'Account')
      .addOption('api', 'API key')
      .setValue(s.defaultPool)
      .onChange(value => {
        s.defaultPool = value === 'api' ? 'api' : 'account'
        save()
      }),
  )
  row(into, 'Send the open note after (seconds)', 'When a note has stayed open this long and the chat is waiting, its path is sent to the chat. 0 means never.').addText(text => {
    keyed(text, 'chat:note-delay')
    text.inputEl.type = 'number'
    text.inputEl.min = '0'
    text.setValue(String(s.noteDelaySec)).onChange(value => {
      const seconds = Number(value)
      if (value.trim() === '' || !Number.isFinite(seconds) || seconds < 0) return
      s.noteDelaySec = Math.min(3600, seconds)
      host.setNoteDelay(s.noteDelaySec)
      save()
    })
  })
  row(into, 'Claude app sessions folder', 'Read only. Where the Claude desktop app keeps its session records, so those sessions are in the list too. Empty leaves them out.').addText(text =>
    keyed(text, 'chat:records')
      .setPlaceholder(APP_RECORDS_DEFAULT)
      .setValue(s.appRecordsDir)
      .onChange(value => {
        s.appRecordsDir = value.trim()
        save()
      }),
  )
  const exe = row(into, 'Path to claude.exe', 'The native claude.exe the Claude Code chat runs. Empty looks for it on the PATH, then in .local/bin.')
  const used = exe.descEl.createDiv()
  const say = (): void => void claudeUsed(s.claudeExe.trim(), plugin.abs('')).then(text => used.setText(text))
  say()
  exe.addText(text =>
    keyed(text, 'chat:claude-exe')
      .setPlaceholder(defaultClaudeExe())
      .setValue(s.claudeExe)
      .onChange(value => {
        s.claudeExe = value.trim()
        save()
        say()
      }),
  )

  const agents = section(into, 'chat-agents', 'Chat agents', false)
  row(agents, 'Import from Agent Client', "Copies the command, arguments and on/off switch of each agent from the Agent Client plugin's settings in this vault. Its keys and environment are not copied.").addButton(b =>
    keyed(b, 'chat:import')
      .setButtonText('Import')
      .onClick(async () => {
        try {
          imported = await host.importFromAgentClient()
          new Notice(imported)
        } catch (error) {
          imported = plain(error)
        }
        view.refresh('chat', 0)
      }),
  )
  if (imported !== '') agents.createDiv({ cls: 'lg-muted', text: imported, attr: { role: 'status' } })
  for (const agent of s.chatAgents) agentRows(agents, view, agent)
  obsidianRows(into, view)
  // Obsidian does not tie a row's name to its control: a screen reader would meet a field without a name.
  for (const el of Array.from(into.querySelectorAll('.setting-item :is(input, select):not([aria-label])')))
    el.setAttribute('aria-label', el.closest('.setting-item')?.querySelector('.setting-item-name')?.textContent ?? '')
}

// Obsidian loads notes only (E17): kept in data.json and read at each start of Obsidian.
function obsidianRows(into: HTMLElement, view: HomeView): void {
  const { plugin } = view
  const s = plugin.skipSettings
  const redraw = (): void => view.refresh('chat', 0)

  new Setting(into).setName('Obsidian').setHeading()
  row(into, 'Load notes only', 'Obsidian does not load code and program files, only notes, canvases, bases, pictures, PDF, sound and video. The files stay on disk and agents still see them. Leave it off if a sync plugin works in this vault.').addToggle(toggle => {
    toggle.toggleEl.dataset.key = 'obsidian:skip'
    toggle.toggleEl.setAttribute('aria-label', 'Load notes only')
    toggle.setValue(s.skipCode).onChange(on => {
      s.skipCode = on
      plugin.persist()
      redraw()
    })
  })
  row(into, 'Folders not entered', 'While only notes are loaded, folders of these names are left out too. Separate the names with commas.').addText(text => {
    keyed(text, 'obsidian:folders')
      .setValue(s.skipFolders.join(', '))
      .onChange(value => {
        s.skipFolders = folderNames(value.split(','))
        plugin.persist()
      })
    // What follows from the names is said once the field is left, so the typing is not redrawn under the cursor.
    text.inputEl.addEventListener('change', redraw)
  })
  const said = skipSays(plugin.skip, s)
  if (said.text === '') return
  muted(into, said.text)
  if (!said.reload) return
  button(actions(into), 'Reload Obsidian', () => reload(plugin), { key: 'obsidian:reload' })
}

// Saves what is waiting, then reloads Obsidian, for what counts only from a start.
export async function reload(plugin: HomeView['plugin']): Promise<void> {
  await plugin.flush()
  ;(plugin.app as unknown as { commands: { executeCommandById(id: string): void } }).commands.executeCommandById('app:reload')
}

// One chat agent: its switch, and, while it is on, its command, arguments, pools, daily API limit and API key.
function agentRows(into: HTMLElement, view: HomeView, a: ChatAgent): void {
  const { plugin } = view
  const { chatSettings: s, chatHost: host } = plugin
  const save = (): void => plugin.persist()
  const redraw = (): void => view.refresh('chat', 0)
  const key = `agent:${a.id}`

  row(into, a.name, a.enabled ? `Runs ${[a.command, ...a.args].join(' ')}` : 'Switched off.')
    .setClass('lg-agent')
    .addToggle(toggle => {
      toggle.toggleEl.dataset.key = `${key}:on`
      toggle.toggleEl.setAttribute('aria-label', `${a.name} on`)
      toggle.setValue(a.enabled).onChange(on => {
        a.enabled = on
        save()
        redraw()
      })
    })
  if (!a.enabled) return
  row(into, `${a.name}: command`).addText(text =>
    keyed(text, `${key}:command`)
      .setValue(a.command)
      .onChange(value => {
        a.command = value.trim()
        save()
      }),
  )
  // shortcut: the arguments are split at spaces, so one that holds a space cannot be written here; edit data.json for that.
  row(into, `${a.name}: arguments`, 'Separated by spaces.').addText(text =>
    keyed(text, `${key}:args`)
      .setValue(a.args.join(' '))
      .onChange(value => {
        a.args = value.split(/\s+/).filter(x => x !== '')
        save()
      }),
  )
  // The model, the effort and the speed are picked in the chat header; the pick is kept for this agent, and a new chat starts with it.
  const kept = configOf(s.chatConfig, a.id)
  const none = Object.keys(kept).length === 0
  row(into, `${a.name}: remembered model and settings`, none ? 'Nothing yet. Pick a model in the chat header, and the next new chat starts with it.' : `New chats start with: ${configWords(kept)}. A session you resume keeps its own.`).addButton(b =>
    keyed(b, `${key}:forget`)
      .setButtonText('Forget')
      .setDisabled(none)
      .onClick(() => {
        s.chatConfig = withoutConfig(s.chatConfig, a.id)
        save()
        redraw()
      }),
  )
  // An agent without a key variable has no API pool to offer.
  if (a.keyVars.length === 0) return
  row(into, `${a.name}: pays with`, `The API key is given to the agent as ${a.keyVars[0] ?? 'its key variable'}, and only on the API key pool.`).addDropdown(drop =>
    keyed(drop, `${key}:pools`)
      .addOption('account', 'Account only')
      .addOption('api', 'API key only')
      .addOption('both', 'Account and API key')
      .setValue(a.pools.length > 1 ? 'both' : (a.pools[0] ?? 'account'))
      .onChange(value => {
        a.pools = value === 'both' ? ['account', 'api'] : value === 'api' ? ['api'] : ['account']
        save()
        redraw()
      }),
  )
  if (!a.pools.includes('api')) return
  row(into, `${a.name}: daily API limit (USD)`, 'Past this much spent today, every API turn is refused (yours and the note context) until tomorrow or until you raise it. A turn already running is not cut off: its price is known only when it ends, so one long turn can go past the limit. It counts dollars, so an agent that reports no price never reaches it. Empty means no limit.').addText(text => {
    keyed(text, `${key}:cap`)
    text.inputEl.type = 'number'
    text.inputEl.min = '0'
    const cap = capOf(s.capUsd, a.id)
    text
      .setPlaceholder('No limit')
      .setValue(cap === undefined ? '' : String(cap))
      .onChange(value => {
        const usd = Number(value)
        // Only an empty field means no limit: a 0, or what is no number, must not take the limit away.
        const none = value.trim() === '' && !text.inputEl.validity.badInput
        const bad = !none && !(Number.isFinite(usd) && usd > 0)
        failed(text.inputEl, bad ? 'Not kept: a limit is an amount above 0. An empty field means no limit.' : '')
        if (bad) return
        s.capUsd = withCap(s.capUsd, a.id, none ? 0 : usd)
        save()
      })
  })
  const store = host.hasSecretStore()
  // Only whether there is a key is shown, never the key.
  const state = (): string => (!store ? 'This version of Obsidian has no secret storage (it needs 1.11.4 or later), so a key cannot be set.' : host.hasKey(a.id) ? 'key set' : 'no key')
  const line = row(into, `${a.name}: API key`, state())
  line.addButton(b =>
    keyed(b, `${key}:key`)
      .setButtonText('Set API key')
      .setDisabled(!store)
      .onClick(async () => {
        const value = await ask(plugin.app, {
          title: `API key for ${a.name}`,
          lines: ["The key is kept in Obsidian's secret storage, not in the vault, and is shown nowhere. Save the field empty to remove the key."],
          input: { label: 'API key', value: '', secret: true },
          yes: 'Save',
        })
        if (value === undefined) return
        try {
          host.setKey(a.id, value)
          line.setDesc(state())
        } catch (error) {
          new Notice(plain(error))
        }
      }),
  )
}

export const CHAT_SETTINGS_PART: Part = { key: 'chat', title: 'Chat and Obsidian', draw: chat }
