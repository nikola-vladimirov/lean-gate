// What the top of Home says when something is set so that lean-gate works badly (G1, G12): a big vault loads everything, or
// Obsidian's Web viewer is off. Nothing is drawn when both are right, and each goes once it is put right.
import { Notice, type EventRef } from 'obsidian'
import type { HomeView, Part } from './home'
import { actions, button, muted } from './home-ui'
import { reload } from './settings-chat'
import { MANY_FILES, countLeftOut, skipSays } from './skip'

// Parts of Obsidian that are not public: each is looked for before it is used.
interface Insides {
  internalPlugins?: { getEnabledPluginById?(id: string): unknown; on?(name: 'change', callback: () => void): EventRef }
  setting?: { open?(): void; openTabById?(id: string): unknown }
}

const inside = (view: HomeView): Insides => view.app as unknown as Insides
const box = (into: HTMLElement): HTMLElement => into.createDiv({ cls: 'lg-notice', attr: { role: 'status', 'aria-live': 'polite' } })

// "Load notes only" is off (or waits for the next start) and there are very many files it would leave out.
function vault(into: HTMLElement, view: HomeView): void {
  const { plugin } = view
  const s = plugin.skipSettings
  const said = skipSays(plugin.skip, s)
  if (s.skipCode && !said.reload) return
  // What Obsidian holds in memory already: the disk is not looked at.
  const paths = view.app.vault.getFiles().map(f => f.path)
  const left = countLeftOut(paths, s.skipFolders)
  if (left < MANY_FILES) return
  const at = box(into)
  if (s.skipCode) {
    at.createDiv({ text: `"Load notes only" is on. ${said.text}` })
    button(actions(at), 'Reload Obsidian', () => reload(plugin), { key: 'notices:reload' })
    return
  }
  at.createDiv({ text: `Obsidian loads all ${paths.length.toLocaleString()} files of this vault at every start, so it starts slowly.` })
  muted(at, `"Load notes only" would leave ${left.toLocaleString()} of them out: code and program files, and folders such as node_modules. They stay on disk and agents still see them. Leave it off if a sync plugin works in this vault.`)
  button(
    actions(at),
    'Turn on Load notes only',
    () => {
      s.skipCode = true
      plugin.persist()
      view.state.focus = 'notices:reload'
      view.refresh('notices', 0)
    },
    { key: 'notices:skip', primary: true },
  )
}

function viewer(into: HTMLElement, view: HomeView): void {
  const { internalPlugins, setting } = inside(view)
  // Where Obsidian cannot be asked, nothing is claimed.
  if (typeof internalPlugins?.getEnabledPluginById !== 'function' || internalPlugins.getEnabledPluginById('webviewer')) return
  const at = box(into)
  at.createDiv({ text: "Obsidian's Web viewer is off, so chats cannot use the browser." })
  const byHand = "Turn on Web viewer in Obsidian's Settings, under Core plugins."
  if (typeof setting?.open !== 'function' || typeof setting.openTabById !== 'function') {
    muted(at, byHand)
    return
  }
  button(
    actions(at),
    'Open Core plugins',
    () => {
      try {
        setting.open?.()
        setting.openTabById?.('plugins')
      } catch {
        new Notice(byHand)
      }
    },
    { key: 'notices:viewer' },
  )
}

// A core plugin switched on or off (in the settings window, over this pane) is seen at once.
const followed = new WeakSet<HomeView>()
function follow(view: HomeView): void {
  const { internalPlugins } = inside(view)
  if (followed.has(view) || typeof internalPlugins?.on !== 'function') return
  followed.add(view)
  view.registerEvent(internalPlugins.on('change', () => view.refresh('notices', 0)))
}

function draw(into: HTMLElement, view: HomeView): void {
  follow(view)
  vault(into, view)
  viewer(into, view)
}

export const NOTICES_PART: Part = { key: 'notices', draw, loading: '' }
