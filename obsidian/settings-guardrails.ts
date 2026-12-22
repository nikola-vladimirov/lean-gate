// Every guardrail with Off, Remind or Stop, what it does, and what else decides it: RULES.md, the default How careful setting and
// the setting for the whole.
/* eslint-disable security/detect-object-injection -- security-ok: keys are role, rule, level and settings names from fixed lists, or array indexes */
import { LEVELS, type Level } from '../core/rules'
import { resolveMode, type Mode } from '../core/modes'
import type { HomeView, Part } from './home'
import { chip, muted, section, select } from './home-ui'
import { carefulWord } from './lean'
import { save, writeText } from './settings-io'
import { retag, ruleState, type RuleState, type Values } from './settings-model'
import { editable, row, settingsPart, toggle } from './settings-parts'
import { HARD_STOPS, REMINDER_RULES, REMIND_ONLY, RULE_LINES, groupsOf } from './settings-rules'

const WORDS: Record<Level, string> = { off: 'Off', warn: 'Remind', block: 'Stop' }
const rank = (l: Level): number => LEVELS.indexOf(l)

// Hides the rules the search does not match, and the groups left empty; a group with a match is opened.
export function filterRules(root: Element, query: string): void {
  const words = query.toLowerCase().split(/\s+/).filter(w => w !== '')
  let shown = 0
  for (const group of Array.from(root.querySelectorAll<HTMLElement>('.lg-group'))) {
    let any = false
    for (const rule of Array.from(group.querySelectorAll<HTMLElement>('.lg-rule'))) {
      const hit = words.every(w => (rule.dataset.search ?? '').includes(w))
      rule.hidden = !hit
      any ||= hit
    }
    const details = group.closest('details')
    if (details === null) continue
    details.hidden = !any
    if (any) shown++
    if (any && words.length > 0) details.open = true
  }
  const none = root.querySelector<HTMLElement>('.lg-none')
  if (none !== null) none.hidden = shown > 0
}

function rule(parent: HTMLElement, view: HomeView, state: RuleState, def: Mode | undefined, id: string, line: string): void {
  const box = parent.createDiv({ cls: 'lg-rule', attr: { 'data-search': `${id} ${line}`.toLowerCase() } })
  const s = row(box, id, line)
  if (HARD_STOPS.has(id)) chip(s.nameEl, 'Hard stop', 'bad')
  const level = state.levels[id] ?? 'off'
  const pin = state.pins.get(id)
  const floor: Level = pin?.hard === true ? (pin.level ?? 'block') : 'off'
  const levels = LEVELS.filter(l => !REMIND_ONLY.has(id) || l !== 'block' || level === 'block')
  const el = select(s.controlEl, {
    key: `rule:${id}`,
    value: level,
    label: `${id}: what happens`,
    choices: levels.map(l => ({ value: l, label: WORDS[l] })),
    change: async value => {
      await save(view.plugin, { [`rules.${id}`]: value })
      // A level written in RULES.md wins over the settings, so it changes with them.
      if (pin?.level !== undefined) await writeText(view.plugin.app, 'RULES.md', text => retag(text ?? '', id, value as Level))
    },
  })
  for (const option of Array.from(el.options)) option.disabled = rank(option.value as Level) < rank(floor)
  if (REMINDER_RULES.has(id))
    select(s.controlEl, {
      key: `reminder:${id}`,
      value: state.config.reminders[id] ?? 'once',
      label: `${id}: how often it reminds`,
      choices: [
        { value: 'once', label: 'Once a session' },
        { value: 'every', label: 'Every turn' },
      ],
      change: value => save(view.plugin, { [`reminders.${id}`]: value }),
    })
  const note = (text: string): HTMLElement => muted(s.descEl, text)
  if (pin?.hard === true) note(`RULES.md marks it [hard]: it cannot go below ${WORDS[floor]}.`)
  else if (pin?.level !== undefined) note('RULES.md sets it; a change here changes that line too.')
  const own = def?.rules[id]
  if (def !== undefined && own !== undefined) note(`The default How careful setting (${carefulWord(def.name)}) sets it to ${WORDS[own]} where it applies.`)
  if (REMIND_ONLY.has(id) && level === 'block') note('This one is checked after the turn, so Stop does nothing here.')
}

const defaultMode = (values: Values): Mode | undefined => resolveMode(values.effective, { dir: '' }).mode

async function guardrails(into: HTMLElement, view: HomeView): Promise<void> {
  const loaded = await editable(view)
  if (loaded === undefined) return
  const state = ruleState(loaded.values, loaded.rules)
  const { config } = state
  select(row(into, 'Guardrails as a whole', 'Whether anything may stop Claude.').controlEl, {
    key: 'mode',
    value: config.mode,
    label: 'Guardrails as a whole',
    choices: [
      { value: 'block', label: 'Stop as set below' },
      { value: 'warn', label: 'Only remind, never stop' },
      { value: 'off', label: 'All off' },
    ],
    change: value => save(view.plugin, { mode: value }),
  })
  if (config.mode === 'warn') muted(into, 'Nothing is stopped now: every Stop below only reminds.')
  if (config.mode === 'off') muted(into, 'All guardrails are off now.')
  select(row(into, 'Where they apply').controlEl, {
    key: 'scope',
    value: config.scope,
    label: 'Where the guardrails apply',
    choices: [
      { value: 'projects', label: 'Registered projects' },
      { value: 'everywhere', label: 'Every folder' },
    ],
    change: value => save(view.plugin, { scope: value }),
  })
  toggle(row(into, 'Quiet', 'Reminders are counted, without a pop-up.').controlEl, {
    key: 'quiet',
    value: config.quiet,
    label: 'Quiet',
    change: value => save(view.plugin, { quiet: value }),
  })

  const search = into.createEl('input', { type: 'search', cls: 'lg-search', attr: { 'data-key': 'rule-search', placeholder: 'Search guardrails', 'aria-label': 'Search guardrails' } })
  search.value = view.state.query
  search.addEventListener('input', () => {
    view.state.query = search.value
    filterRules(search.parentElement ?? into, search.value)
  })
  const def = defaultMode(loaded.values)
  const custom = new Map(config.custom.map(c => [c.id, c]))
  for (const [title, ids] of groupsOf([...custom.keys()])) {
    const group = section(into, `group:${title}`, `${title} (${ids.length})`, false).createDiv({ cls: 'lg-group' })
    for (const id of ids) {
      const own = custom.get(id)
      rule(group, view, state, def, id, own === undefined ? (RULE_LINES[id] ?? '') : `${own.message} (your own rule, on ${own.tool})`)
    }
  }
  into.createDiv({ cls: 'lg-muted lg-none', text: 'No guardrail matches the search.' })
  filterRules(into, view.state.query)
}

export const GUARDRAILS_PART: Part = settingsPart('guardrails', 'Guardrails', guardrails)
