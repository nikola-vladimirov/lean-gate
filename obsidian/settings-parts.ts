// What the parts of the Settings tab share: the settings when they can be changed, and one row per setting.
/* eslint-disable security/detect-object-injection -- security-ok: keys are role, rule, level and settings names from fixed lists, or array indexes */
import { Notice, Setting } from 'obsidian'
import { actions, button, errorLine, failed, muted, plain } from './home-ui'
import type { Values } from './settings-model'
import type { HomeView, Part } from './home'
import { load, type Loaded } from './settings-io'

// The settings, or nothing while there is no _lean folder to change (the Setup part says why).
export async function editable(view: HomeView): Promise<Loaded | undefined> {
  const loaded = await load(view.plugin)
  return loaded.hasSettings && !loaded.inRepo ? loaded : undefined
}

export const row = (parent: HTMLElement, name: string, desc?: string): Setting => {
  const s = new Setting(parent).setName(name)
  if (desc !== undefined && desc !== '') s.setDesc(desc)
  return s
}

export function toggle(parent: HTMLElement, o: { key: string; value: boolean; label: string; change: (value: boolean) => Promise<void> }): void {
  const box = parent.createEl('input', { type: 'checkbox', attr: { 'data-key': o.key, 'aria-label': o.label } })
  box.checked = o.value
  box.addEventListener('change', () => {
    box.disabled = true
    failed(box, '')
    void o
      .change(box.checked)
      .catch(error => {
        box.checked = !box.checked
        failed(box, plain(error))
        new Notice(plain(error))
      })
      .finally(() => {
        box.disabled = false
      })
  })
}

// Says where a value comes from while the vault does not set it itself.
export function fromJson(parent: HTMLElement, values: Values, key: string): void {
  const top = key.split('.')[0] ?? key
  if (values.lean[top] === undefined && values.json[top] !== undefined) muted(parent, 'This comes from lean-gate.json; a value set here goes before it.')
}

// Fields and a button that adds them as one entry. A returned sentence says why it was not taken; the typed text then stays.
export function addRow(parent: HTMLElement, o: { key: string; fields: { label: string; placeholder: string }[]; add: (values: string[]) => Promise<string | undefined> }): void {
  const box = parent.createDiv({ cls: 'lg-add' })
  const inputs = o.fields.map((f, i) => {
    const el = box.createEl('input', { type: 'text', attr: { 'data-key': `${o.key}:${i}`, 'aria-label': f.label, placeholder: f.placeholder, spellcheck: 'false', autocomplete: 'off' } })
    el.addEventListener('input', () => {
      el.dataset.dirty = '1'
    })
    return el
  })
  const submit = async (): Promise<void> => {
    box.querySelector('.lg-error')?.remove()
    let problem: string | undefined
    try {
      problem = await o.add(inputs.map(el => el.value.trim()))
    } catch (error) {
      problem = plain(error)
    }
    if (problem !== undefined) {
      errorLine(box, problem)
      return
    }
    for (const el of inputs) {
      el.value = ''
      delete el.dataset.dirty
    }
  }
  for (const el of inputs)
    el.addEventListener('keydown', e => {
      if (e.key === 'Enter') void submit()
    })
  button(actions(box), 'Add', submit, { key: `${o.key}:add`, about: o.fields[0]?.label })
}

// A whole number at least min, or a sentence saying what is wrong.
export function whole(text: string, min: number): number | string {
  const n = Number(text.trim())
  return /^\d+$/.test(text.trim()) && Number.isSafeInteger(n) && n >= min ? n : `A whole number, at least ${min}.`
}

// The parts of Settings redraw on the settings files and the two vault files.
export const watchSettings = (path: string): boolean => (path.startsWith('_lean/') && !path.startsWith('_lean/requests')) || path === 'RULES.md' || path === 'PROJECTS.md'

export const settingsPart = (key: string, title: string, draw: Part['draw'], watch: Part['watch'] = watchSettings): Part => ({ key, title, draw, watch })
