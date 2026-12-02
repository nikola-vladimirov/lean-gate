// lean-gate core: the 3.0 panel's tab model (D1, D2), as data. Every view (the Claude Code panel, `lean-gate settings` in a
// terminal, the web page) shows these tabs and items; later build steps add items here, and step 11 draws them.

export type TabId = 'status' | 'work' | 'project' | 'rules'
// `advanced`: shown only with the Advanced switch on. `was`: the 2.x panel section the item comes from ('' = new in 3.0).
export type TabItem = { id: string; label: string; advanced: boolean; was: string }
export type Tab = { id: TabId; title: string; items: TabItem[] }

export const DEFAULT_TAB: TabId = 'status'
export const DEFAULT_ADVANCED = false
// The top row shows on every tab.
export const TOP_ROW: TabItem[] = [
  { id: 'mode', label: 'Mode', advanced: false, was: 'The top row' },
  { id: 'context', label: 'Context meter', advanced: false, was: 'The top row' },
  { id: 'advanced', label: 'Advanced', advanced: false, was: '' },
  { id: 'hide', label: 'Hide', advanced: false, was: 'The top row' },
]

const item = (id: string, label: string, was: string, advanced = false): TabItem => ({ id, label, advanced, was })

export const TABS: Tab[] = [
  {
    id: 'status',
    title: 'Status',
    items: [
      item('state-age', 'State file age', 'Project'),
      item('tests', 'Tests', 'Review'),
      item('review-due', 'Review due or reviewed', 'Review'),
      item('setup-needed', 'Setup needed', 'Project'),
      item('next-action', 'Next action', ''),
      item('migration', 'Migration to 3.0', ''),
    ],
  },
  {
    id: 'work',
    title: 'Work',
    items: [
      item('mode-presets', 'Mode presets', ''),
      item('delegation', 'Outside delegation', ''),
      item('models', 'Approved model per kind of work', ''),
      item('opencode-go', 'OpenCode Go', 'Workflow and limits'),
      item('agents', 'Agents per turn', 'Workflow and limits'),
      item('routing', 'Effort and caps per section', 'Model routing', true),
      item('delegate-after', 'Delegate after reads', 'Workflow and limits', true),
      item('context-limit', 'Context limit', 'Workflow and limits', true),
      item('helpers', 'Built-in helpers', 'Built-in helpers', true),
      item('ponytail', 'Ponytail', 'Ponytail', true),
      item('settings', 'Settings (save target, reset, export and import, settings repo)', 'Settings', true),
    ],
  },
  {
    id: 'project',
    title: 'Project',
    items: [
      item('registry', 'Registry and setup', 'Project'),
      item('memory', 'Memory', 'Project memory'),
      item('lessons', 'Lessons', 'Lessons and local rules'),
      item('board', 'Board', 'Board'),
      item('tracker', 'Tracker', 'Tracker'),
      item('review-scope', 'Review scope', 'Review'),
      item('walk-test', 'Walk test', 'Project', true),
      item('memory-import', 'Memory import', 'Project memory', true),
    ],
  },
  {
    id: 'rules',
    title: 'Rules',
    items: [
      item('rule-levels', 'Rules by group', 'Rules'),
      item('rule-layers', 'Rule layers and the AGENTS.md block', ''),
      item('stats', 'Rule stats', 'Rule stats (7 days)'),
      item('violations', 'Recent violations', 'Recent violations'),
      item('rule-builder', 'Rule builder', 'Rule builder', true),
      item('custom-rules', 'Custom rules', 'Rules', true),
      item('packs', 'Packs', 'Packs', true),
      item('wordpress', 'WordPress checks', 'WordPress checks', true),
    ],
  },
]

// The items a tab shows: Simple hides the advanced ones (D1).
export function visibleItems(tab: TabId, advanced: boolean): TabItem[] {
  return (TABS.find(t => t.id === tab)?.items ?? []).filter(i => advanced || !i.advanced)
}

// Where a 2.x panel section went: the tab and item ids that now hold it.
export function sectionHome(was: string): { tab: TabId; item: string }[] {
  return TABS.flatMap(t => t.items.filter(i => i.was === was).map(i => ({ tab: t.id, item: i.id })))
}
