// RULES.md and PROJECTS.md, shown and edited here. What is typed stays until it is saved or discarded; a file that changed on
// disk meanwhile is said so before anything is written over it.
import { Notice } from 'obsidian'
import type { HomeView, Part } from './home'
import { actions, button, errorLine, muted, section } from './home-ui'
import { readText, writeText } from './settings-io'

const FILES: [path: string, about: string][] = [
  ['RULES.md', 'Your rules for every project. A tag such as [gate: tests-before-done, warn] sets a guardrail; "## For <type>" holds the rules of one project type.'],
  ['PROJECTS.md', 'Your projects. The first table with a Folder column lists them.'],
]

async function fileBox(into: HTMLElement, view: HomeView, path: string, about: string): Promise<void> {
  const { plugin, state } = view
  const disk = await readText(plugin.app, path)
  const body = section(into, `file:${path}`, path, false)
  muted(body, about)
  if (disk === undefined) {
    muted(body, `This vault has no ${path} yet.`)
    return
  }
  const draft = state.drafts.get(path)
  const field = body.createEl('textarea', { cls: 'lg-area lg-code-area', attr: { rows: 14, spellcheck: 'false', 'data-key': `file:${path}:text`, 'aria-label': path } })
  field.value = draft?.text ?? disk
  if (draft !== undefined && draft.base !== disk) errorLine(body, `${path} changed on disk since you started. Save writes your text over it; Discard shows the new text.`)
  const row = actions(body)
  const save = button(
    row,
    'Save',
    async () => {
      const mine = state.drafts.get(path)
      if (mine === undefined) return
      await writeText(plugin.app, path, current => {
        if (current !== disk && current !== mine.base) throw new Error(`${path} changed on disk. Look at the new text first.`)
        // A textarea gives back lone line feeds; a file with carriage returns keeps them.
        return mine.base.includes('\r\n') ? mine.text.replace(/\r?\n/g, '\r\n') : mine.text
      })
      state.drafts.delete(path)
      new Notice(`Saved ${path}.`)
      view.refresh('files', 0)
    },
    { key: `file:${path}:save`, primary: true, about: path },
  )
  const discard = button(
    row,
    'Discard',
    () => {
      state.drafts.delete(path)
      view.refresh('files', 0)
    },
    { key: `file:${path}:discard`, about: `changes to ${path}` },
  )
  button(row, 'Open', () => plugin.openNote(path), { key: `file:${path}:open`, about: path })
  save.disabled = discard.disabled = draft === undefined
  field.addEventListener('input', () => {
    const base = state.drafts.get(path)?.base ?? disk
    if (field.value === base.replace(/\r\n/g, '\n')) state.drafts.delete(path)
    else state.drafts.set(path, { base, text: field.value })
    save.disabled = discard.disabled = !state.drafts.has(path)
  })
}

async function files(into: HTMLElement, view: HomeView): Promise<void> {
  for (const [path, about] of FILES) await fileBox(into, view, path, about)
}

export const FILES_PART: Part = { key: 'files', title: 'Rules and projects', draw: files, watch: p => p === 'RULES.md' || p === 'PROJECTS.md' }
