// Every guardrail in the owner's words: the group it is shown in and one plain line on what it does. A rule core/rules.ts knows
// but this table does not is still listed, under Other, so none is ever hidden.
import { RULES } from '../core/rules'

export const GROUPS: readonly (readonly [title: string, ids: readonly string[]])[] = [
  [
    'Agents and models',
    [
      'agent-needs-model-effort',
      'no-haiku-coding',
      'free-opencode-only',
      'opencode-routed-work',
      'lead-only',
      'verdict-before-next',
      'delegate-more',
      'max-agents',
      'review-edited-files-only',
      'distinctive-session-names',
    ],
  ],
  ['Every session', ['lean-gate-first', 'owner-only', 'ponytail-active', 'state-file-fresh', 'tests-before-done', 'no-em-dashes', 'no-secrets-outward']],
  ['Tokens', ['output-limiter', 'read-cache', 'repeat-to-script']],
  ['Text and reports', ['no-typographic-symbols', 'no-ai-phrases', 'copy-needs-source', 'no-open-items', 'no-unverified-claims']],
  ['Releases and git', ['insecure-code', 'lockfile-with-manifest', 'fast-checks-before-done', 'changelog-before-tag', 'push-after-tag', 'no-demo-files-public']],
  ['Trackers', ['tracker-card-first', 'tracker-git-codes', 'tracker-sync-after-push', 'tracker-brief']],
  ['WordPress and docs', ['wp-skills-for-wp-code', 'docs-before-builder', 'phpcs-before-done', 'wporg-audit-before-release']],
]

export const RULE_LINES: Record<string, string> = {
  'agent-needs-model-effort': 'Every agent Claude starts names its model and effort.',
  'no-haiku-coding': 'The smallest model never writes or changes code.',
  'free-opencode-only': 'OpenCode runs use free models only, or the Go model when you turned it on.',
  'opencode-routed-work': 'Work you routed to OpenCode goes there, not to a Claude agent.',
  'lead-only': 'No agent runs at the model and effort of the lead session.',
  'verdict-before-next': 'A handed-out run gets your verdict before the next run, a commit or a done report.',
  'delegate-more': 'After many reads in a row, Claude hands the work to an agent.',
  'max-agents': 'A limit on agents in one turn (the number is under Who does what).',
  'review-edited-files-only': 'A review looks at changed files only.',
  'distinctive-session-names': 'Session titles start with the date and time.',
  'lean-gate-first': 'No edits, agents or handing out until lean-gate is loaded and the folder is set up.',
  'owner-only': 'Setting up folders, How careful and approving models are yours: Claude files a request.',
  'ponytail-active': 'Ponytail (keep the code small) is on before code is edited; quiet when its level is off.',
  'state-file-fresh': "The project's state file is updated after code changes.",
  'tests-before-done': 'Tests run after code changes, before Claude says done.',
  'no-em-dashes': 'No em dashes in files or commit messages.',
  'no-secrets-outward': 'No keys or tokens in files, commands or commits.',
  'output-limiter': 'Long command output is cut down before Claude reads it.',
  'read-cache': 'A file already read and not changed since is not read again.',
  'repeat-to-script': 'A list of commands run a third time becomes a script in tools/.',
  'no-typographic-symbols': 'No curly quotes, arrows, emoji and the like in text.',
  'no-ai-phrases': 'No worn-out phrases from the text pack and your rule files.',
  'copy-needs-source': 'Text for users waits until a source was read.',
  'no-open-items': 'A report leaves nothing open or for later.',
  'no-unverified-claims': 'Saying tested or works needs a test or check in the same turn.',
  'insecure-code': 'Request input never reaches eval, a shell, SQL or the page without being made safe.',
  'lockfile-with-manifest': 'A changed package.json or composer.json is committed with its lockfile.',
  'fast-checks-before-done': 'Lint and syntax checks run on edited code before done.',
  'changelog-before-tag': 'The changelog or readme changes before a release tag.',
  'push-after-tag': 'A new tag is pushed in the same turn.',
  'no-demo-files-public': 'No demo, backup, log or env files in a push to a public repository.',
  'tracker-card-first': 'In a tracker folder, a card is started and claimed before edits.',
  'tracker-git-codes': 'Card work is committed on a card branch, with the card code first.',
  'tracker-sync-after-push': 'The tracker is synced after its copies of the docs are pushed.',
  'tracker-brief': 'Agent briefs name the card and the agent.',
  'wp-skills-for-wp-code': 'The WordPress skills are loaded before WordPress code is edited.',
  'docs-before-builder': 'The docs are read before WordPress or Bricks code is edited.',
  'phpcs-before-done': 'PHPCS runs after PHP changes.',
  'wporg-audit-before-release': 'A WordPress.org plugin is checked before a release.',
}

// The guardrails that stop by default (the rest remind or are off until you choose).
export const HARD_STOPS: ReadonlySet<string> = new Set([
  'no-secrets-outward',
  'no-haiku-coding',
  'free-opencode-only',
  'owner-only',
  'verdict-before-next',
  'lean-gate-first',
  'distinctive-session-names',
  'agent-needs-model-effort',
  'opencode-routed-work',
  'lead-only',
])

// Checked after a turn, so they cannot stop anything: Off or Remind only.
export const REMIND_ONLY: ReadonlySet<string> = new Set(['state-file-fresh', 'tests-before-done', 'phpcs-before-done', 'push-after-tag', 'tracker-sync-after-push'])

// The reminders that can come once a session or every turn.
export const REMINDER_RULES: ReadonlySet<string> = new Set(['state-file-fresh', 'tests-before-done', 'phpcs-before-done'])

export function groupsOf(custom: readonly string[]): [string, string[]][] {
  const known = new Set<string>(RULES)
  const out: [string, string[]][] = GROUPS.map(([title, ids]) => [title, ids.filter(id => known.has(id))])
  const listed = new Set(GROUPS.flatMap(([, ids]) => ids))
  const other = RULES.filter(id => !listed.has(id))
  if (other.length > 0) out.push(['Other', other])
  if (custom.length > 0) out.push(['Your own rules', [...custom]])
  return out.filter(([, ids]) => ids.length > 0)
}
