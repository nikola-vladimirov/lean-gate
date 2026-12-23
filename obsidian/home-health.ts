// The Health tab: what lean-gate found in the Claude folder, each with a Fix button, and what the last Fix said.
import type { FixResult } from './main'
import type { HomeView, Part } from './home'
import { actions, button, copy, item, list, muted } from './home-ui'
import { clip, oneLine, plural } from './lean'
import { shown } from './run'

const CHECKING = 'Checking your Claude folder with lean-gate health. It can take a while.'

// What the last Fix said. The command, when the Fix is the owner's, is in a box that can be selected and has a Copy button; it is
// never run from here. The printed words are under it, as text.
function fixResult(view: HomeView, parent: HTMLElement, last: FixResult): void {
  const { command, headline, how } = last.shown
  const box = parent.createDiv({ cls: 'lg-card', attr: { role: how === 'done' || how === 'yours' ? 'status' : 'alert' } })
  box.createDiv({ cls: 'lg-strong', text: last.title })
  box.createDiv({ text: headline })
  if (command !== undefined) {
    const field = box.createEl('textarea', { cls: 'lg-code', text: command, attr: { 'aria-label': 'The command to run in a terminal', 'data-key': 'fix-command', rows: Math.min(8, Math.ceil(command.length / 40)) } })
    field.readOnly = true
  }
  box.createEl('pre', { cls: 'lg-code', text: last.text, attr: { tabindex: 0, 'data-key': 'fix-output', 'aria-label': 'What the Fix printed' } })
  const row = actions(box)
  if (command !== undefined) button(row, 'Copy', () => copy(command), { key: 'fix-copy', primary: true, about: 'the command' })
  button(
    row,
    'Dismiss',
    () => {
      view.plugin.fixed = undefined
      box.remove()
    },
    { key: 'fix-dismiss' },
  )
}

async function health(into: HTMLElement, view: HomeView): Promise<void> {
  const { plugin } = view
  const problem = plugin.problem()
  if (problem !== undefined) {
    muted(into, problem)
    return
  }
  if (plugin.fixed !== undefined) fixResult(view, into, plugin.fixed)
  const { report, result } = await plugin.health()
  if (report === undefined) {
    muted(into, result.ok ? `lean-gate answered, but not in a form this plugin reads. Is lean-gate up to date? ${clip(oneLine(shown(result)), 200)}` : shown(result))
    const said = muted(into, '')
    button(
      actions(into),
      'Try again',
      async () => {
        said.setText(CHECKING)
        await view.again('health')
      },
      { key: 'health:again', primary: true },
    )
    return
  }
  if (report.findings.length === 0 && report.skipped === 0) muted(into, 'Nothing to fix.')
  if (report.findings.length > 0) {
    muted(into, 'What lean-gate found in your Claude folder. A Fix makes a backup first, then says what it did and how to undo it. A Fix that is yours to run shows you the command to run in a terminal.')
    const items = list(into)
    for (const finding of report.findings) {
      const li = item(items)
      li.createDiv({ cls: 'lg-strong', text: finding.title })
      for (const line of finding.lines) muted(li, line)
      button(actions(li), 'Fix', () => plugin.fixFinding(finding), { key: `health:${finding.id}`, about: clip(finding.title, 80) })
    }
    if (report.backups !== '') muted(into, `Backups and zips go to ${report.backups}.`)
  }
  if (report.skipped > 0) muted(into, `${plural(report.skipped, 'finding')} left out: lean-gate described ${report.skipped === 1 ? 'it' : 'them'} in a way this plugin does not read. In a terminal: lean-gate health.`)
}

export const HEALTH_PARTS: Part[] = [{ key: 'health', draw: health, loading: CHECKING }]
