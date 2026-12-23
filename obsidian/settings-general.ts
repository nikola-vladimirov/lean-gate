// The values of general.md (how Claude works first), and the sites Claude may open in the Obsidian browser (browser.md).
/* eslint-disable security/detect-object-injection -- security-ok: keys are role, rule, level and settings names from fixed lists, or array indexes */
import { mergeConfig, HELPERS, type HelperKey } from '../hooks/gate'
import { GRILL_WHEN, PONYTAIL_LEVELS, workStyle, type WorkStyle } from '../core/leanfile'
import { REVIEW_MODES, type ReviewMode } from '../core/release'
import type { HomeView, Part } from './home'
import { area, button, errorLine, input, item, list, muted, select } from './home-ui'
import { save, separatePonytail } from './settings-io'
import { siteHost, type Values } from './settings-model'
import { addRow, editable, fromJson, row, settingsPart, toggle, whole } from './settings-parts'

// helpers.ponytail is now ponytail.level, above.
type Helper = Exclude<HelperKey, 'ponytail'>
const HELPER_LIST = HELPERS.filter((h): h is Helper => (h as string) !== 'ponytail')
const HELPER_WORDS: Record<Helper, [string, string]> = {
  startup_notes: ['Startup notes', 'At session start, lean-gate says where the project stands.'],
  context_nudge: ['Context nudge', 'Says when a session has grown large.'],
  guard_hints: ['Doc and test hints', 'Hints about docs and tests while working.'],
  session_drafts: ['Session drafts', 'Keeps a draft of what a session did.'],
}
const REVIEW_WORDS: Record<ReviewMode, string> = {
  'main+second': 'Claude, and a second model on sensitive files',
  main: 'Claude alone',
  'outside-first': 'An outside model first, then Claude checks',
  'two-outside': 'Two outside models, then Claude checks',
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const listOf = (v: unknown): unknown[] => (Array.isArray(v) ? v : [])

async function general(into: HTMLElement, view: HomeView): Promise<void> {
  const loaded = await editable(view)
  if (loaded === undefined) return
  const { values } = loaded
  const { plugin } = view
  const config = mergeConfig(values.effective)
  const set = (key: string, value: unknown): Promise<void> => save(plugin, { [key]: value })

  into.createEl('h4', { text: 'Helpers' })
  for (const h of HELPER_LIST) {
    const [name, desc] = HELPER_WORDS[h]
    toggle(row(into, name, desc).controlEl, { key: `helpers.${h}`, value: config.helpers[h], label: name, change: v => set(`helpers.${h}`, v) })
  }
  fromJson(into, values, 'helpers')

  into.createEl('h4', { text: 'Memory and limits' })
  const flag = (key: 'auto_memory' | 'auto_lessons', name: string): void => {
    const s = row(into, name)
    toggle(s.controlEl, { key, value: config[key], label: name, change: v => set(key, v) })
    fromJson(s.infoEl, values, key)
  }
  flag('auto_memory', 'Claude records project memory by itself')
  flag('auto_lessons', 'Claude records lessons by itself')

  const text = (o: { key: string; name: string; desc: string; value: string; placeholder?: string; number?: number }): void => {
    const s = row(into, o.name, o.desc)
    input(s.controlEl, {
      key: o.key,
      value: o.value,
      label: o.name,
      placeholder: o.placeholder,
      type: o.number === undefined ? 'text' : 'number',
      min: o.number,
      commit: value => {
        if (o.number === undefined) return set(o.key, value)
        const n = whole(value, o.number)
        return typeof n === 'string' ? n : set(o.key, n)
      },
    })
    fromJson(s.infoEl, values, o.key)
  }
  text({ key: 'context_limit', name: 'Context limit in tokens', desc: 'A session past this is reminded to start a new one.', value: String(config.context_limit), number: 1000 })
  text({ key: 'phpcs_standard', name: 'PHPCS standard', desc: 'The rules PHP code is checked against.', value: config.phpcs_standard, placeholder: 'WordPress' })
  text({ key: 'state_file', name: 'State file', desc: 'Empty means any HANDOFF or STATE file.', value: config.state_file, placeholder: 'docs/HANDOFF.md' })
  text({ key: 'demo_pattern', name: 'Files that stay private', desc: 'A pattern for files a push to a public repository must not carry.', value: config.demo_pattern })
  text({ key: 'person', name: 'Your name on tracker cards', desc: 'Letters, digits, dots and dashes.', value: config.person })

  const review = row(into, 'Who reviews a release')
  const mode = (REVIEW_MODES as readonly string[]).includes(String(values.effective.review_mode)) ? String(values.effective.review_mode) : REVIEW_MODES[0]
  select(review.controlEl, {
    key: 'review_mode',
    value: mode,
    label: 'Who reviews a release',
    choices: REVIEW_MODES.map(m => ({ value: m, label: REVIEW_WORDS[m] })),
    change: v => set('review_mode', v),
  })
  fromJson(review.infoEl, values, 'review_mode')

  into.createEl('h4', { text: 'Workflow' })
  muted(into, "Added to every session's start, up to 600 characters.")
  area(into, {
    key: 'workflow',
    value: config.workflow,
    label: 'Workflow',
    rows: 4,
    commit: v => (v.length > 600 ? 'At most 600 characters.' : set('workflow', v)),
  })
  fromJson(into, values, 'workflow')
  workflows(into, view, values)

  into.createEl('h4', { text: 'Trackers' })
  muted(into, 'Task trackers as JSON: a list, each with a name and the folders (paths) it covers. See the lean-gate manual.')
  area(into, {
    key: 'trackers',
    value: values.effective.trackers === undefined ? '' : JSON.stringify(values.effective.trackers, null, 2),
    label: 'Trackers, as JSON',
    rows: 8,
    cls: 'lg-area lg-code-area',
    commit: v => {
      let parsed: unknown
      try {
        parsed = v.trim() === '' ? [] : JSON.parse(v)
      } catch (error) {
        return `Not valid JSON: ${error instanceof Error ? error.message : 'check it'}.`
      }
      return Array.isArray(parsed) ? set('trackers', parsed) : 'A list, in square brackets.'
    },
  })
  fromJson(into, values, 'trackers')
}

// The workflow text of one folder and below.
function workflows(into: HTMLElement, view: HomeView, values: Values): void {
  const { plugin } = view
  const rows = listOf(values.effective.folder_workflows).filter(isRecord)
  muted(into, 'A folder can have its own workflow text:')
  const items = list(into)
  rows.forEach(r => {
    const li = item(items)
    const path = String(r.path ?? '')
    li.createDiv({ cls: 'lg-strong', text: path })
    const change = (workflow: string | undefined): Promise<void> =>
      save(plugin, v => {
        const all = listOf(v.effective.folder_workflows).filter(isRecord)
        return { folder_workflows: workflow === undefined ? all.filter(x => String(x.path ?? '') !== path) : all.map(x => (String(x.path ?? '') === path ? { ...x, workflow } : x)) }
      })
    // Keyed by the folder: typed text must not move to another folder's field when the list changes under it.
    area(li, { key: `workflow:${path}`, value: String(r.workflow ?? ''), label: `Workflow for ${path}`, rows: 2, commit: v => (v.length > 600 ? 'At most 600 characters.' : change(v)) })
    button(li, 'Remove', () => change(undefined), { key: `workflow:${path}:remove`, about: path })
  })
  addRow(into, {
    key: 'add-workflow',
    fields: [
      { label: 'Folder', placeholder: 'Folder path' },
      { label: 'Workflow for it', placeholder: 'Workflow text' },
    ],
    add: async ([path = '', workflow = '']) => {
      if (path === '' || workflow === '') return 'A folder and a text.'
      if (workflow.length > 600) return 'At most 600 characters.'
      await save(plugin, v => ({ folder_workflows: [...listOf(v.effective.folder_workflows).filter(isRecord).filter(x => x.path !== path), { path, workflow }] }))
      return undefined
    },
  })
  fromJson(into, values, 'folder_workflows')
}

// ---- How Claude works (E15): how short it builds, and when it asks first

const LEVEL_WORDS: Record<WorkStyle['ponytail'], string> = { off: 'Off', lite: 'Lite: names a simpler way', full: 'Full: the smallest change', ultra: 'Ultra: questions the request' }
const WHEN_WORDS: Record<WorkStyle['grill']['when'], string> = { off: 'Never', asked: 'Only when I ask', fuzzy: 'Also for a loose request', plans: 'Before every plan' }

async function howClaudeWorks(into: HTMLElement, view: HomeView): Promise<void> {
  const loaded = await editable(view)
  if (loaded === undefined) return
  const { values } = loaded
  const { plugin } = view
  const style = workStyle(values.effective)
  const set = (key: string, value: unknown): Promise<void> => save(plugin, { [key]: value })

  const level = row(into, 'Ponytail', 'How small Claude keeps a change. New sessions and chats start here; /ponytail changes one session.')
  select(level.controlEl, { key: 'ponytail.level', value: style.ponytail, label: 'Ponytail level', choices: PONYTAIL_LEVELS.map(v => ({ value: v, label: LEVEL_WORDS[v] })), change: v => set('ponytail.level', v) })
  fromJson(level.infoEl, values, 'ponytail')
  const when = row(into, 'Grilling', 'When Claude asks rounds of questions, each with a suggested answer, before it builds.')
  select(when.controlEl, { key: 'grill.when', value: style.grill.when, label: 'When Claude grills', choices: GRILL_WHEN.map(v => ({ value: v, label: WHEN_WORDS[v] })), change: v => set('grill.when', v) })
  fromJson(when.infoEl, values, 'grill')
  toggle(row(into, 'Grilling writes down the answers', 'Settled answers go into the plan and the glossary.').controlEl, {
    key: 'grill.docs',
    value: style.grill.docs,
    label: 'Grilling writes down the answers',
    change: v => set('grill.docs', v),
  })
  if (await separatePonytail()) muted(into, "The ponytail plugin of its own is still switched on in Claude, so lean-gate's stays quiet. In a terminal: lean-gate vendor retire.")
}

// ---- Sites (browser.md)

const sitesOf = (values: Values): string[] => listOf(values.effective.sites).filter((s): s is string => typeof s === 'string')

async function browser(into: HTMLElement, view: HomeView): Promise<void> {
  const loaded = await editable(view)
  if (loaded === undefined) return
  const { plugin } = view
  muted(into, 'Claude may open these in the Obsidian browser without asking first. A site also covers its subdomains; localhost and 127.0.0.1 may carry a port.')
  const sites = sitesOf(loaded.values)
  if (sites.length === 0) muted(into, 'None yet: Claude asks before it opens a site.')
  const items = list(into)
  for (const site of sites) {
    const li = item(items)
    li.addClass('lg-inline')
    li.createSpan({ text: site })
    button(li, 'Remove', () => save(plugin, v => ({ sites: sitesOf(v).filter(s => s !== site) })), { key: `site:${site}`, about: site })
  }
  addRow(into, {
    key: 'add-site',
    fields: [{ label: 'Site', placeholder: 'example.com' }],
    add: async ([text = '']) => {
      const host = siteHost(text)
      if (host === undefined) return 'A host name such as example.com, or localhost:8080.'
      await save(plugin, v => ({ sites: [...new Set([...sitesOf(v), host])] }))
      return undefined
    },
  })
  if (loaded.values.problems.some(p => p.file === 'browser.md')) errorLine(into, 'browser.md has a mistake: see Mistakes at the top.')
}

export const HOW_PART: Part = settingsPart('how', 'How Claude works', howClaudeWorks)
export const GENERAL_PART: Part = settingsPart('general', 'General', general)
export const BROWSER_PART: Part = settingsPart('browser', 'Browser sites', browser)
