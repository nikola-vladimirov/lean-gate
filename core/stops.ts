// lean-gate core: every message a rule shows, to Claude or to the owner (E3). Each one says what Claude can do itself, or how to
// file a request for the owner; none waits for a tap in an app. core/stops.test.ts reads them all. Pure text builders only.

// What only the owner decides goes into a request, and the work goes on (E4).
const FILE_IT = 'File it with: lean-gate request add "<title>" --why "<why>" -- <lean-gate, git or gh command> (leave the -- part out when no command does it), then go on with other work'

// The message of a refused call, by rule; `owner` and `answer` are the two forms of owner-only.
export const STOPS = {
  'no-em-dashes': () => 'lean-gate: no em dashes; use a colon, a comma or parentheses',
  'no-typographic-symbols': (found: string, where: string) => `lean-gate: no typographic or decorative symbols in prose (${found} in ${where}); use plain punctuation and words`,
  'no-ai-phrases': (found: string, where: string) => `lean-gate: banned phrase(s) "${found}" in ${where}; say it plainly`,
  'copy-needs-source': () => 'lean-gate: user-facing text starts from a source: read the code, docs or brief it describes first (Read, Grep or WebFetch), and check each feature claim against the code',
  'insecure-code': (found: string, file: string) => `lean-gate: ${found} in ${file}: sanitize and validate the input, prepare the SQL, escape the output, never eval or shell it`,
  'lockfile-with-manifest': (manifests: string) => `lean-gate: ${manifests} is staged without its lockfile: stage the lockfile too (npm install or composer update writes it)`,
  'no-secrets-outward': (kind: string, where: string) => `lean-gate: ${kind} in ${where}: keep secrets out of files, commands and commits; read it from an environment variable or a file outside the repo, or write a placeholder`,
  'distinctive-session-names': () => 'lean-gate: name the session distinctively: start the title with the date and time (HH:MM DD-MM-YYYY, or YYYY-MM-DD HH:MM), then what it is about',
  'owner-only': (what: string) => `lean-gate: ${what} is the owner's choice. ${FILE_IT}`,
  // request approve and decline: a request cannot ask for its own answer.
  'owner-only-answer': () => 'lean-gate: only the owner answers a request, in Obsidian or in a terminal. Go on with other work; the answer reaches this session when it is given',
  'lean-gate-first': (missing: string) => `lean-gate: first ${missing}. Reads stay allowed; lean-gate project detect shows what setup would record`,
  'ponytail-active': () => 'lean-gate: ponytail is off, and only the person can turn it on (/ponytail full in the chat). File it with: lean-gate request add "Turn ponytail on", then go on with other work',
  'wp-skills-for-wp-code': () => 'lean-gate: load the matching wp-* skills before editing WordPress code',
  'docs-before-builder': () => 'lean-gate: read the official docs for the part you are changing first (only that part), and note the page',
  'tracker-card-first': (start: string) => `lean-gate: start the card first: run ${start}, create the card or move it to In Progress, then edit`,
  custom: (message: string) => `lean-gate: ${message.replace(/\.\s*$/, '')}. Do it another way, or ask the owner with lean-gate request add, then go on with other work`,
  'max-agents': (limit: string) => `lean-gate: at most ${limit} subagents per turn for this project; fold the work into fewer agents`,
  'max-agents-section': (limit: string, level: string) => `lean-gate: at most ${limit} ${level} agents per turn; fold the work into fewer agents`,
  'review-edited-files-only': () => 'lean-gate: scope the review to the edited files (list them or run lean-gate review-scope)',
  'tracker-brief': () => "lean-gate: brief the agent for its card: put the card code and AGENT_NAME in the prompt, and keep any AGENT_MODEL= or AGENT_EFFORT= equal to the call's model and effort",
  'agent-needs-model-effort': (table: string) => `lean-gate: set model and effort on every subagent (who does what: ${table})`,
  'no-haiku-coding': () => 'lean-gate: never use Haiku for coding, pick sonnet or opus',
  'opencode-routed-work': (kinds: string, helpers: string) => `lean-gate: ${kinds} work goes to a helper outside Claude, so a Claude agent must use the model and effort of work Claude does here. For ${helpers}`,
  'lead-only': (lead: string, careful: string) => `lean-gate: ${lead} is the lead session's level (how careful: ${careful}): only this session runs at it. Give the agent the model and effort of its kind of work, or do the work here`,
  'verdict-before-next': (ids: string) => `lean-gate: accept, fix or redo the delegated job ${ids} first: lean-gate board verdict <id> accepted|fixed|redone [why] (fixed and redone say why; it becomes a lesson)`,
  'no-demo-files-public': () => 'lean-gate: this push sends demo or scratch files to a public repo; keep it to changelog, readme and descriptions',
  'tracker-git-codes': (tracker: string, problems: string) => `lean-gate: ${tracker} card work: ${problems}. Commit on the card's branch with its code first in the subject; a docs-only commit needs neither`,
  'free-opencode-only': (also: string) => `lean-gate: OpenCode runs must name a free model (the name ends in -free)${also}`,
  'changelog-before-tag': () => 'lean-gate: write the changelog (and readme if behaviour changed) before tagging',
  'wporg-audit-before-release': (why: string) => `lean-gate: ${why}`,
  'delegate-more': (to: string) => `lean-gate: delegate bulk reading to ${to}, then continue`,
}

// The end-of-turn reminders, which reach Claude with its next prompt.
export const REMINDERS = {
  'push-after-tag': () => 'a tag was made this turn and nothing was pushed',
  'verdict-before-next': (ids: string) => `the delegated job(s) ${ids} still wait to be accepted, fixed or redone: lean-gate board verdict <id> accepted|fixed|redone [why], before you report the work done`,
  'tracker-sync-after-push': (tracker: string, sync: string) => `pushed to a ${tracker} repo after editing mirrored docs, and ${sync} did not run after the push`,
  'state-file-fresh': (files: string) => `${files} code file(s) edited, no state file touched`,
  'tests-before-done': (files: string) => `${files} code file(s) edited, no test command ran`,
  'phpcs-before-done': () => 'PHP files edited, PHPCS did not run',
  'fast-checks-before-done': (files: string) => `${files} code file(s) edited, no lint or syntax check ran (lean-gate checks fast)`,
  'no-em-dashes': () => 'the last reply has em dashes',
  'no-typographic-symbols': (found: string) => `the last reply has ${found}`,
  'no-ai-phrases': (found: string) => `the last reply says "${found}"`,
  'no-open-items': (items: string) => `the last reply lists "${items}": finish those items, or ask about them instead of listing them`,
  'no-unverified-claims': () => 'a subagent or delegated run reported back this turn and nothing checked its result after it (a test, a check, a live run, a read or a diff): check it, or say it was not checked',
}

// The notes and pop-ups around them: the last-turn note, the session-start tracker note and what the owner sees.
export const NOTES = {
  // Added to a reminder whose rule is set to Stop me.
  stop: () => ' (set to Stop me: fix this before you report the work done)',
  lastTurn: (notes: string) => `lean-gate, last turn: ${notes}.`,
  tracker: (name: string, start: string) => `lean-gate, session start: this folder is in the ${name} tracker: run ${start} first and work from its cards, instead of reading the index and state file.`,
  trip: (rule: string, detail: string) => `lean-gate: ${rule}: ${detail}`,
  reminded: (count: string, rules: string) => `lean-gate: ${count} for Claude: ${rules}`,
  lowered: (rules: string) => `lean-gate: this project's .lean-gate.json asks to turn down (ignored, a repo may only raise a rule): ${rules}`,
  unknown: (names: string) => `lean-gate: unknown or retired config names, ignored: ${names}`,
}

// The two parts of what lean-gate-first can still miss.
export const FIRST = {
  skill: () => 'load the lean-gate skill',
  register: () => 'file the folder setup for the owner: lean-gate request add "Add this folder as a project" -- lean-gate project setup --yes (with the same options as the dry run), then go on with other work',
}
