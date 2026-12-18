# The lean-gate manual

Contents table below: open only the section you need.

<!-- toc -->
- 164-181: The words used here (4.0)
- 182-196: How to keep this manual current
- 197-231: Install, update and the old names
- 232-599: The panel
  - 236-243: Back to the Claude app only
  - 244-247: What the panel was
  - 248-256: The pill above the prompt
  - 257-269: Opening, closing, folding
  - 270-283: Explain
  - 284-304: The top row
  - 305-322: Project
  - 323-334: Tracker
  - 335-346: Rules
  - 347-370: Rule builder
  - 371-388: Who does what
  - 389-402: Workflow and limits
  - 403-424: Settings
  - 425-436: Built-in helpers
  - 437-450: Project memory
  - 451-461: Board
  - 462-474: Lessons and local rules
  - 475-483: Review
  - 484-494: Ponytail
  - 495-512: WordPress checks
  - 513-529: Skill sets
  - 530-540: Rule stats (7 days)
  - 541-549: Recent violations
  - 550-599: Tabs (3.0)
- 600-695: Rules
  - 683-695: Custom rules
- 696-769: Rule layers and git hooks
  - 700-707: Rule files
  - 708-716: Where layers live
  - 717-730: Precedence
  - 731-738: The generated block in `AGENTS.md`
  - 739-746: Changed-line checks and waivers
  - 747-756: Git hooks
  - 757-769: CLI commands
- 770-801: Settings in the vault (`_lean/`, 4.0)
  - 792-801: `lean-gate move-to-vault`
- 802-842: Migrating from 2.x
  - 806-811: Dry run, apply and undo
  - 812-821: Standing rules
  - 822-832: Memory notes
  - 833-842: Backups
- 843-920: How careful, and the lead session
  - 847-861: Presets and your own settings
  - 862-887: How careful a folder is
  - 888-893: How the setting applies
  - 894-897: The lead session
  - 898-908: Outside delegation scope in practice
  - 909-920: Commands
- 921-1037: Machine scan and delegation
  - 925-930: The catalog
  - 931-940: Bands and pay-per-token
  - 941-950: Ranking, proposal and approval
  - 951-958: The approved list and try-outs
  - 959-964: Toolchains and versions
  - 965-984: Sandboxed runs
  - 985-1007: Commands
  - 1008-1037: Helpers: adapters as data (4.0)
- 1038-1104: Delegation cards, accept, fix or redo, and lessons
  - 1040-1047: Board format and 3.0 verbs
  - 1048-1061: Cards for delegated runs
  - 1062-1071: Accept, fix or redo
  - 1072-1079: Waiting for accept, fix or redo
  - 1080-1089: Lessons and model demotion
  - 1090-1093: Workflow card in `AGENTS.md`
  - 1094-1104: Commands
- 1105-1150: Jobs as folders (4.0)
- 1151-1227: The Obsidian plugin (4.0)
  - 1155-1158: Install and build
  - 1159-1168: Settings
  - 1169-1172: How the command is started
  - 1173-1187: The panes
  - 1188-1191: Providers: up, and how it signs in
  - 1192-1207: Health: the Fix button
  - 1208-1211: Commands
  - 1212-1219: What it reads, and how much
  - 1220-1227: Not built yet (P5 as built)
- 1228-1330: Chat in Obsidian (4.0)
  - 1232-1237: What it needs
  - 1238-1252: Chat agents and pools
  - 1253-1260: API keys and the daily limit
  - 1261-1266: Price lines and limit bars
  - 1267-1273: Saving tokens
  - 1274-1281: The open note
  - 1282-1288: The Sessions pane
  - 1289-1298: In the chat itself
  - 1299-1312: Commands and settings
  - 1313-1316: One rules file for the other agents
  - 1317-1320: Health checks the adapter
  - 1321-1326: What it does not do
  - 1327-1330: Where its data is, and how it is tested
- 1331-1392: Memory: three homes and layers
  - 1333-1346: Homes and inboxes
  - 1347-1366: Merging at session end and session start
  - 1367-1376: Layered memory
  - 1377-1392: Commands
- 1393-1440: Tokens: session start, ledger and limits
  - 1395-1400: What a fresh chat really costs
  - 1401-1408: Session-start budget and the start card
  - 1409-1416: The ledger and capped delegation output
  - 1417-1424: Token-saving rules
  - 1425-1430: AGENTS.md and MCP servers at start
  - 1431-1440: Commands
- 1441-1475: Text rules and end-of-turn rules
  - 1443-1448: The text rules and banned phrases
  - 1449-1456: Write-time prose rules
  - 1457-1463: End-of-turn reply checks
  - 1464-1475: Rule levels
- 1476-1592: Releases
  - 1478-1496: Recipes in `AGENTS.md`
  - 1497-1520: The step library
  - 1521-1536: The walk
  - 1537-1553: Reviews and findings
  - 1554-1567: Audits and checks
  - 1568-1577: Release rules
  - 1578-1592: Commands
- 1593-1655: Settings repo, setup and other apps
  - 1597-1606: The settings repo (D9)
  - 1607-1626: First-run setup and tracker presets (D13)
  - 1627-1630: Other agent apps (D49)
  - 1631-1640: Settings views (D51)
  - 1641-1655: Commands
- 1656-1688: Project setup and the mandatory gate
  - 1660-1672: Detect first (D14)
  - 1673-1676: The mandatory gate (D8, D65 G4)
  - 1677-1688: Commands
- 1689-1728: Project templates (4.0)
- 1729-1768: The project card (4.0)
  - 1744-1747: Waiting on you (D45)
  - 1748-1753: Setup questions (D46)
  - 1754-1757: Two-read check (D47)
  - 1758-1761: Shared folders on the card (D50)
  - 1762-1768: Skill links and guards by type (D15, D16)
- 1769-1821: Health and housekeeping (4.0)
  - 1791-1797: Every Fix
  - 1798-1805: Archives (D18)
  - 1806-1809: The PATH and the launchers (D19)
  - 1810-1813: Housekeeping (D18, Q6)
  - 1814-1821: Commands
- 1822-1885: WordPress standards updates (4.0)
  - 1826-1843: The record
  - 1844-1852: Where it shows
  - 1853-1862: The nudge at session start (D14)
  - 1863-1877: The update (D15, D16)
  - 1878-1885: Commands
- 1886-2004: Configuration
  - 1943-1981: Trackers
  - 1982-2004: Files
- 2005-2055: CLI reference
- 2056-2084: Hooks and helpers
- 2085-2114: Skills and vendored tools
<!-- /toc -->

This is the one place that documents every function of lean-gate: the panel, the rules, the settings, the command line, the hooks and the bundled tools. Version 2.1.0. Short pages for special topics: [HUB.md](HUB.md) (the hub, project registry and layout), [../README.md](../README.md) (features, delegation, install).

## The words used here (4.0)

lean-gate 4.0 says things in plain words (D11 of `docs/PLAN-4.0.md`). Its messages, the prompt block and this manual use the plain word in the first column. The command line, the files and the code keep their older names in the last column, so a command or a setting is always found by its own name.

| Plain word | What it means | Its name in commands and files |
| --- | --- | --- |
| How careful | How much lean-gate checks in a folder, and how much work may go outside Claude. Shown as Quick, Normal, Careful or Private. | `mode`: `lean-gate mode ...`, the presets `Lean`, `Balanced`, `Quality` and `Local` (in the same order), and the keys `modes`, `default_mode` and `folder_modes` |
| Who does what | The model and effort for each kind of work, and how many agents of each kind may run. | `routing` and `agent_caps` |
| Helper | An AI tool plus a model that takes work from Claude. | `runner`: `lean-gate runner ...`, `runners.json` |
| Band | Where a model sits on price: local, free, subscription or paid. | `tier`: the values `local`, `free`, `subscription` and `pay` |
| Accept, fix or redo | What you decide about the answer of a delegated job. | `verdict`: `accepted`, `fixed`, `redone`, `lean-gate board verdict` |
| Skill set | Skills and plugins that stay off until a task needs them. | `pack`: `lean-gate pack ...` |
| Rule set | A named set of rules a project can add, such as the text rules or the WordPress rules. | `pack`: the files `packs/<name>.md`, the `lean-gate packs:` line |
| The approved list | The models a delegated run may use. A model gets on it when you approve it. | `allowlist`: `approved` in `machine.json`, `lean-gate scan approve` |
| Try-out | One test run a model must pass before it gets real work. | `trial`: `lean-gate delegate trial` |
| Off, Remind me, Stop me | The three levels of a guardrail. | `off`, `warn` and `block` |
| Adding a project | Telling lean-gate that a folder is a project, and how careful to be in it. | `register`: `lean-gate project setup --yes`, `lean-projects.json` |

## How to keep this manual current

Every feature or fix updates this file in the same commit. The self-test enforces the minimum:

- `bash bin/lean-gate selftest` fails with `docs/MANUAL.md does not name: ...` when a rule id (`RULES` in `hooks/gate.ts`), a config key (the `Config` type), a CLI command (the dispatch in `bin/lean-gate`) or a panel button (the `EXPLAIN` keys in `hooks/text.ts`) is not written in backticks here.
- It also fails when a panel button (`gb('key', ...)` in `hooks/register.tsx`) has no Explain line in `hooks/text.ts`.

Rules for editing it:

1. Name each thing where it is explained, in backticks: `max-agents`, `quiet`, `memory`, `set-reset`. A bare list of names does not count as documentation.
2. A new button needs three things: the button, its line in `EXPLAIN`, and a row in the matching section below.
3. A new rule needs a row under [Rules](#rules-1) with its default level and what it checks. A new config key needs a row under [Configuration](#configuration).
4. Run `bash bin/lean-gate toc docs/MANUAL.md` to refresh the contents table after adding headings.
5. No em dashes anywhere in this file (the `no-em-dashes` rule refuses them in commit messages and written files).

## Install, update and the old names

Install in Claude Code:

```
/plugin marketplace add nikola-vladimirov/lean-gate
/plugin install lean-gate@lean-gate
```

Update with `claude plugin update lean-gate`, then restart. It needs bash (built in on macOS and Linux, Git Bash on Windows). Delegation also needs `node` and at least one helper, an AI tool on the machine such as Ollama or Claude Code (see [Helpers: adapters as data](#helpers-adapters-as-data-40); OpenCode runs are suspended in 4.0). PHPCS needs PHP and Composer. `lean-gate icm` needs Python 3.

**The old names.** lean-project is the old name of lean-gate. The 1.x releases copied the old files to the new names at the first session and kept the `lean-project` command as an alias. Version 2.0.0 does neither: there is no `lean-project` command, and `lean-project.json`, `.lean-project.json`, the old `lean-project-*` data folder and the rule id `lean-project-first` are no longer read (the Settings section names an old rule id as unknown). If you come straight from lean-project, copy the old files once by hand and keep the old ones until you are sure:

| Old | New |
| --- | --- |
| `~/.claude/lean-project.json` | `~/.claude/lean-gate.json` |
| `~/.claude/lean-project/memory` | `~/.claude/lean-gate/memory` |
| Old plugin data folder (lessons, archive, last full review, session drafts, setup marks) | The `lean-gate-*` data folder |
| `<project>/.lean-project.json` | `<project>/.lean-gate.json` |
| Rule `lean-project-first` | Rule `lean-gate-first` |

Two per-project files keep their old names for good: the delegation file `.lean-project` and the setup mark `.lean-project-setup`. `lean-gate stats` still counts old `lean-project-first` rows of the hit log as `lean-gate-first`.

**Hub first-run.** The hub carries its own ponytail and performance audit. While the standalone plugins are still enabled, the hub stays quiet about them so nothing loads twice. Press `pt-retire` (Switch off standalone plugins) or run `lean-gate vendor retire` once, then restart. Then open the panel and set the master level (`mode`) to Stop me (`block`) for enforcement, or leave it on Remind me (`warn`) to try it first.

**Plugin options** (shown by `/config`):

| Option | Default | What it does |
| --- | --- | --- |
| Context limit | 300,000 tokens | When the fresh-session reminder first speaks up. The `context_limit` in the lean-gate config beats it. |
| Remind again every | 50,000 tokens | How often the reminder repeats after that. |
| Always back up docs before editing | off | On: copy every doc to a dated backup folder before lean-gate edits it. Off: back up only when the project is not under version control. |
| Backup folder | `backups` | Where backups go, relative to the project folder. |
| Session draft folder | empty | Where end-of-session handoff drafts go (for example a folder in an Obsidian vault). Empty: the plugin data folder. |

## The panel

**Retired in 4.0 (D43).** The pill and the docked panel no longer show: lean-gate 4.0 is run from Obsidian and the files in `_lean/`. The code stays in the plugin and is still type-checked and tested, and everything that is not drawn keeps running: the gate's rules, project detection, and the session-start, prompt and end-of-turn hooks. The rest of this section describes the panel for anyone who brings it back.

### Back to the Claude app only

1. Open `~/.claude/lean-gate.json` (create it with `{}` if it is missing).
2. Add `"panel": true` and save.
3. Start a new session. The pill shows above the prompt again, `/lean-gate` opens the panel, and `panel_start` decides how it opens at session start.

To retire it again, set `"panel": false` or remove the key. The three places in `hooks/register.tsx` that read the switch carry a comment naming 4.0 D43: the session start (the `/lean-gate` command and opening the pane), the attach (reopening a waiting pane) and the pill (`AbovePrompt`).

### What the panel was

The panel is the control surface. A floating pill above the prompt shows the essentials and the one next action; the full panel sits in a docked pane beside the chat, shows how the session is going, and lets you change every setting with a button press. Everything it does is also stored in plain JSON (see [Configuration](#configuration)).

### The pill above the prompt

A rounded row floats above the chat box in every session (since 3.0.1). It shows `lean-gate` and how careful it is in this folder, `next:` the one thing waiting, the tests result, `reviewed` once the release review is done, the count of rule hits, the context use, and `mode problem: ...` in red when the folder points at a How careful setting that does not exist or one that is broken. Its border is green when nothing waits and orange when something does. It steps aside while a question card holds the space above the prompt; other mods' rows draw below it.

Its buttons:

- The next action, one at a time, in this order: `pill-migrate` (Migrate 2.x settings, opens the Status tab, where Migration report shows what would change and Migrate then appears; a machine that never ran 2.x has nothing to migrate), `pill-setup` (Run machine setup, runs `lean-gate setup --yes`), `pill-register` (Register folder, which adds the folder as a project and opens the panel on the Project tab), `pill-state` (Update state, asks Claude), `pill-tests` (Run tests, asks Claude), `pill-review` (Review due, opens the panel on the Status tab). Migrate and setup are the owner's presses (D65 G4): they run the command and toast its result line, one run at a time, and Claude may not run them. With `mode` off the pill shows no action; outside a project folder it shows only the machine steps.
- `open-panel` (Panel, or Hide panel while it is open) opens or closes the docked panel.

### Opening, closing, folding

- The docked panel opens at session start only when the Settings button `set-panel` says so (default since 3.0.1: closed, so the pill is the only thing shown). The pill's Panel button or `/lean-gate` opens it.
- The desktop app and phones attach to a session after it starts, and again when you switch back to it. On each attach the panel opens again (unless `panel_start` is closed) and the pill and panel redraw with the folder's facts read fresh.
- The pill and panel follow the session's folder. After `/cd`, a worktree move or the app's directory change, and on each attach, lean-gate reads the folder's facts again (project, review state, memory, board, lessons, stats, tools). A test result or review state from the old folder is cleared.
- `hide` (Close lean-gate panel, the last button) closes it; the pill stays.
- `details` shows the sections below the top row; the button then reads Compact, and pressing it hides them again.
- Each section title (▾ open, ▸ closed) is a button that folds it. Folds are remembered for the session only.
- A button that steps through choices (a level, a model, an effort, a cap) moves to the next choice on each press and writes the config file at once.
- Buttons are drawn with chrome. The main action of a row is primary (filled): for example `proj-add`, `rb-add`, `mem-remember`, `set-target`, `audit-run`.
- Colour: each section title has its own accent bar, and the title takes that colour under the pointer (a button takes no colour at rest). Rule groups have their own colours too. Colours are theme keys (`SECTION_COLOR`, `GROUP_COLOR`, `LEVEL_COLOR`, `MODEL_COLOR` in `hooks/text.ts`), so both light and dark themes read them.
- Info icons: in the desktop app (and the editor and mobile app) a small i after the rule group titles, the Who does what rows and the Rule builder card shows help on hover (`GROUP_HELP`, `ROUTING_HELP`). The terminal draws no icons; Explain covers it there.

### Explain

`explain` (Explain, then Hide help) puts a one-line explanation beside every button, and stacks the top row one item per line with a legend. The lines come from `EXPLAIN` in `hooks/text.ts`; the legend from `TOP_LEGEND`. The same text is expanded in the tables below. The legend says (these are the panel's own words, kept exactly as it draws them):

| Top row item | Legend |
| --- | --- |
| ● and the level | The master mode (off, warn, block). |
| lead / sub | Reads the main session made itself, and subagents it started. Orange: many reads in a row with no edit. |
| used / limit and the bar | Context used against the context limit, with a ten-cell bar. Orange from 70 percent, red from 90. |
| ✓ age or ⚠ stale | When the state file was last touched. Stale: code changed after it, or it is over an hour old. |
| tests | The result of the last test command (pass, fail, none). |
| review due or reviewed | Whether code changed since the last review mark. |
| ⚠ n | Rule hits (warnings and blocks) recorded; the list is under Recent violations. |

### The top row

| Key | Label | What it does |
| --- | --- | --- |
| `mode` | The level next to a dot: off, warn or block | The master level. At off nothing is checked. At Remind me (`warn`) every rule only reminds. At Stop me (`block`) each rule uses its own level. Press to cycle. Always saved to the global file. |
| `route` | route main | Model for this task only: main (no instruction), haiku, sonnet, opus, fable, free (a free OpenCode model) or go (OpenCode Go, offered only while it is on). Anything but main adds a "Who does what for this task" line (for example `opus:xhigh`) to the session prompt; free and go name the band `lean-gate delegate run` uses and tell Claude not to start an agent. Session only, not saved. |
| `route-effort` | The effort, beside route | Shown for a real model (not main, free or go). Cycles low, medium, high, xhigh, max. |
| `setup` | Set up project | Shown while the folder is not added as a project. Adopts the folder if it looks like a project, starts a new one if it does not. |
| `new` | New session | Shown from 80 percent of the context limit. Asks Claude to update the state file, then to tell you to start a fresh session. |
| `state` | Update state | Shown when the state file is stale. Asks Claude to bring HANDOFF or STATE up to date. |
| `tests` | Run tests | Shown unless the last run passed. Asks Claude to run the project's tests. |
| `review` | Review | Shown while a review is due. Toasts the first lines of the `review-scope` report: the code changed since the last release tag. |
| `reviewed` | Reviewed | Shown while a review is due. Marks the current commit reviewed, so a release tag passes `release-needs-review`. |
| `details` | Details or Compact | Shows or hides the sections below. |
| `explain` | Explain or Hide help | Shows or hides the explanation lines. |
| `hide` | Close lean-gate panel | Closes the panel. |

The counters `lead 6 / sub 0` and the meter `250k/300k` with its bar have no button. The state, tests, review and `⚠` items are coloured pills: green fine, orange needs attention, red failed; dim when there is nothing yet. The state item reads `state -` before any code or state edit is seen. The violations item `⚠ 4` counts hits; the log keeps the latest 50 for the panel and 2000 lines on disk (enough for a week of `lean-gate stats`).

Example: `mode` on Remind me, `route` on opus with `route-effort` xhigh. The next prompt carries "Who does what for this task: opus:xhigh". Closing the session forgets it.

### Project

Detection and setup for the folder you are in. The registry is `~/.claude/lean-projects.json` (name, path, aliases). The line under the title says whether the folder is added as a project, looks like a project that is not added yet (it has `AGENTS.md`, `CLAUDE.md`, `.git`, a README or a package file), or is neither.

| Key | Label | What it does |
| --- | --- | --- |
| `proj-add` | Register this folder | Runs `lean-gate project setup --yes` here (the detect-first setup, see [Project setup and the mandatory gate](#project-setup-and-the-mandatory-gate)): the registry entry, the folder's How careful setting, the `lean-gate packs:` line of rule sets and the marker. Without the CLI it adds the folder to the registry only. Shown while the folder is not a project yet, and as Register this folder on its own in a subfolder of a project that is already added (the line then says `inside <project>`); the parent entry stays. Your press is the owner's yes. |
| `proj-remove` | Unregister | Removes this folder's own registry entry, never a parent's. Shown only while this folder itself is added as a project. |
| `proj-all` | Register folders here | Adds every child folder as a project (the first 60, not hidden, not `*-reference`, `archive` or `backups`) that holds `.git`, `AGENTS.md`, `CLAUDE.md`, `package.json` or `composer.json`. |
| `proj-start` | Start project | Asks Claude to start a new project here: `lean-gate project detect --json`, only its open questions as cards, the setup command for you to run (`STARTUP.md`), then the `AGENTS.md` layout of `STRUCTURE.md`. |
| `proj-adopt` | Adopt this folder | Asks Claude to adopt this folder: the same detect-first setup, then an audit and a migration map. Nothing changes before your approval. Existing `CLAUDE.md` and state file stay. |
| `proj-walk` | Walk test | Asks Claude to orient from the files alone and report the next step and the status. |
| `proj-attach` | Attach name | Appears when a prompt names another project you have added. Reads that project's entry and state file into this chat, without editing there. |
| `proj-switch` | Switch folder | Moves this session to the mentioned project's folder (the `change_directory` tool). |
| `proj-ignore` | Ignore | Dismisses the project mention. |

A name or alias must be four letters or more to count as a mention, and nothing happens without your press. Example: in a chat started in a scratch folder, type "fix the Nashenski checkout". A line appears with Attach, Switch folder and Ignore.

### Tracker

A tracker is a card board (Planka first) that decides what the work is: Claude starts a card, claims it, works on a branch named for it, and syncs the docs back. This section shows only while the session folder is inside a tracker from the global config (`trackers`, see [Configuration](#configuration)); elsewhere it is not drawn. The first line reads `<name>: start <age> ago this session`, or `start not run this session` while no successful command matching the tracker's `start_match` has run. The second reads `cards seen this session:` and the card codes (the tracker's `code` pattern) named in shell commands, up to 12, or `none`. Each button asks Claude, like `mem-recall`; nothing runs without it.

| Key | Label | What it does |
| --- | --- | --- |
| `tr-start` | Start | Asks Claude to run the tracker's `start` command for this folder and say in a few lines which cards are yours and what is next. Primary (filled) until a start has run. |
| `tr-cards` | My cards | Asks Claude to list your cards in this tracker: code, title and list. |
| `tr-review` | To In Review | Asks Claude to move the card you are working on to In Review with a short comment of what was done (`lean-gate board export` can draft it). It asks which card when that is not clear. |

At session start in a tracker folder (with the master level `mode` not off) Claude is told, through the pending note on the first prompt, "this folder is in the <name> tracker: run <start> first and work from its cards, instead of reading the index and state file." The [Tracker rules](#rules-1) check the rest. Example: in the Nashenski hub, press `tr-start` so Claude runs `node planka/planka.mjs start <product>`; once a card is also created or moved to In Progress, edits stop drawing the `tracker-card-first` reminder.

### Rules

Each rule row starts with a dot in its level colour: grey Off, orange Remind me, red Stop me.

Rules check what Claude does and either remind or refuse. See [Rules](#rules-1) below for what each checks. The panel lists them in groups, each row a level button, the rule name and a dim one-line meaning (`RULE_INFO`).

| Key | Label | What it does |
| --- | --- | --- |
| `rule` | The level: off, warn or block | One button per rule (and per rule of yours). Press to cycle Off, Remind me, Stop me. Your press ranks above rule sets and group files, so it can lower a rule the text rules raised; a project's raise and a hard floor still hold. |

The master level caps these. Example: to keep agents strict but let a missed state-file update only remind you, set `agent-needs-model-effort` to Stop me, leave `state-file-fresh` on Remind me, then set the master level (`mode`) to Stop me.

### Rule builder

Make your own rule without typing a regular expression. The panel has buttons, not text fields; anything beyond the presets goes through `rb-ask` or straight into `custom_rules`.

| Key | Label | What it does |
| --- | --- | --- |
| `rb-pattern` | pattern: name (tools) | Steps through the ready-made patterns below. The draft sits in a bordered card; its regular expression is on the info icon (app) or under the buttons while Explain is on (terminal). |
| `rb-level` | level: warn | The level the new rule gets. It steps Off, Remind me, Stop me (so it can also land on Off). |
| `rb-add` | Add rule | Adds the chosen pattern to `custom_rules` in the global file, as `custom-<pattern id>` (`-2`, `-3` for repeats). It appears in the Rules list under Your rules. |
| `rb-del` | Remove id | One button per rule of yours. Deletes it and its level entry. |
| `rb-ask` | Ask Claude to write a custom rule | Claude asks what it should catch, then writes an entry to `custom_rules`. |

| Pattern | Tools | Message |
| --- | --- | --- |
| force push | Bash | no force push |
| rm -rf | Bash | recursive force delete |
| sudo | Bash | no sudo |
| new dependency | Bash | adding a dependency: is it needed? |
| hardcoded secret | Edit, Write | looks like a hardcoded secret |
| debug leftover | Edit, Write | debug output left in code |
| TODO left | Edit, Write | unfinished marker written |

Example: choose force push, level Stop me, Add rule. From then on a `git push --force` is refused. See [Custom rules](#custom-rules) for the entry format and limits.

### Who does what

Tells Claude which model and effort to use for each kind of work, and how many agents of each kind may run in a turn (the panel titles this section `Model routing`). Five sections: Reading and writing (text, images), Coding, Complex coding, Review, Planning (config keys `read`, `code`, `complex`, `review`, `plan` under `routing` and `agent_caps`). Folded, each row still shows its choice beside the title, for example `opus:high, 3 at once`, in the colour of its model (haiku green, sonnet blue, opus purple, fable orange, free and go grey). Each section is a fold with three buttons:

| Key | Label | What it does |
| --- | --- | --- |
| `rt-model` | model: sonnet | Model for this kind of work: haiku, sonnet, opus, fable or free, and go while OpenCode Go is on. Haiku is not offered for the two coding sections. Agents of that kind must use it. Free and go are not Claude agents: the session prompt tells Claude to send that work through `lean-gate delegate run` instead (see `opencode-routed-work`). One button per section (`rt-code-model` and so on). |
| `rt-effort` | effort: high | Effort: low, medium, high, xhigh or max. Not shown for free or go. |
| `rt-cap` | agents at once: no limit | How many agents with this model and effort may run in one turn: no limit, 1, 2, 3, 4 or 6. |

Defaults: Reading and writing `sonnet:medium`, Coding `sonnet:high`, Complex coding, Review and Planning `opus:high`, no caps. The `agent-needs-model-effort` rule refuses agents without a model and an effort, and its message lists this table. The session prompt also carries the table, with a line saying the Who does what list outranks any guide that names a model.

How the cap works: an agent counts toward every section whose model and effort match the agent's. With the defaults, an `opus:high` agent counts toward Complex coding, Review and Planning together. An agent that would go over a cap is refused (when `max-agents` is on Stop me) and does not count. Counts reset on each new prompt.

Example: set Coding to sonnet, high, 3 agents. Claude may run three `sonnet:high` agents at once; a fourth is refused until the next prompt.

Giving a section to `free` or `go`: the session prompt gets one line per such section: the work goes to OpenCode Go (your subscription) or the free OpenCode models, Claude writes a brief file and runs `lean-gate delegate run <brief> <output> go` (or `free`), verifies the output, and does not start a Claude agent for that work; security, architecture and the final check stay on Claude. When OpenCode Go is on but no section is given to a helper, the prompt says bulk reading, sweeps, fixtures and lint loops may go to `lean-gate delegate run <brief> <output> go` before a Claude agent. The `opencode-routed-work` rule enforces this.

### Workflow and limits

| Key | Label | What it does |
| --- | --- | --- |
| `wf-agents` | max agents per turn | The overall limit on subagents in one turn: no limit, 2, 3, 4, 6 or 8 (`max_agents`). |
| `wf-delegate` | delegate after N reads | Reads in a row the main session may do before `delegate-more` steps in: 4, 6, 8, 12 or 16 (`delegate_after_lead_calls`). |
| `wf-go` | OpenCode Go: off | OpenCode Go, your subscription (`opencode_go`). The label reads `OpenCode Go: off` or `OpenCode Go: <model>`. A press switches between off and `opencode-go/glm-5.3`. On lets the `go` value in Who does what, `delegate run ... go` and `opencode-go/` models through. For another Go model, edit `opencode_go` in the global file (list them with `opencode models`). Always saved to the global file; a project file cannot set it, because it spends your subscription. |
| `wf-context` | context limit | The size the context meter counts against: 200k, 300k, 500k or 1M (`context_limit`). The context nudge hook uses the same value. |
| `wf-edit` | Edit workflow text | Asks Claude to write the workflow note (`workflow`): up to 600 characters added to the session prompt every session. You cannot type in the panel. Claude cannot be forced to follow it; the enforced parts are the rules and the Who does what list. |

Example workflow text: `Reading and research go to haiku subagents. Code goes to sonnet:high, at most 3 agents. Plan first, then build, then test, then review with opus.` Only the global config can set the workflow text, because a project file can arrive with a cloned repo.

The plain `workflow` key applies in every folder. For text that belongs to one project, use `folder_workflows` in the global file: a list of `{ "path": "<folder>", "workflow": "<text>" }`. The longest `path` that is the session's folder or holds it wins (matched case-insensitively, on folder boundaries), else the plain `workflow`. Example: `"folder_workflows": [{ "path": "E:/Claude Sessions/Nashenski", "workflow": "Planka cards first, browser check on nash.wini.app" }]` keeps that text out of every other folder. The Workflow section shows the text for the session's folder.

### Settings

Presses save to the global file, or to this project's `.lean-gate.json` while the switch says so. The `mode`, `workflow`, `custom_rules` and `demo_pattern` always go global (so do `person` and `trackers`, which have no button). The labels show the merged value (global plus project).

A line in warning colour under the title, `unknown or retired config names, ignored: <names>`, names what the gate skips in either file: a rule id that is neither built in nor one of your custom rules (a typo, or the old `lean-project-first`) and the retired key `pr_repos`. Session start shows the same list once as a toast, `lean-gate: unknown or retired config names, ignored: <names>`. Nothing is rewritten; delete the names by hand.

| Key | Label | What it does |
| --- | --- | --- |
| `set-target` | saving to: global or this project | Where presses save. Applies to the rule levels, Who does what, caps, limits, helpers, automatic switches, PHPCS standard, `reminders`, `scope`, `quiet` and `panel_start`. The state file below always saves in the project file. |
| `set-rem` | state reminder, test reminder, PHPCS reminder: once or every turn | One button per end-of-turn rule (`state-file-fresh`, `tests-before-done`, `phpcs-before-done`), stored in `reminders`. Once: one reminder a session until a turn fixes it. Every turn: a reminder each turn. |
| `set-scope` | rules judge: projects only or everywhere | `scope`. Projects only: the session rules (`lean-gate-first`, `state-file-fresh`, `tests-before-done`, `phpcs-before-done`) skip folders that are not projects, such as a scratch chat. Everywhere: scratch chats too. |
| `set-quiet` | quiet warnings: on or off | `quiet`. On: Remind me hits are counted and listed under Recent violations without a pop-up. Stop me hits still show. |
| `set-panel` | panel at start: closed | `panel_start`. How the docked panel opens at session start: details, compact or closed (the default; the pill above the prompt always shows). |
| `set-statefile` | state file: HANDOFF or STATE | `state_file`. Steps: any file named HANDOFF or STATE, `docs/PLAN.md`, `AGENTS.md`. The gate watches this file for `state-file-fresh` and the stale marker. Saved in this project's file. |
| `set-demo` | public push blocks: folders and files | `demo_pattern`. Two presets: folders and files (demo folders, also zip, sql, log and env files), or folders only (demo, example, sample, screenshot, scratch, backup and fixture folders). Shows "custom pattern" when you set another by hand. Global only. |
| `set-reset` | Reset to defaults | Copies the global file to `lean-gate.json.reset-bak`, then writes `{}` so every value is its default. A second press (the file is already empty) keeps the backup, and an unreadable file is not reset. Project files, memory and lessons are untouched. |
| `set-undo` | Undo reset | Shown while `lean-gate.json.reset-bak` exists. Puts the saved settings back. |
| `set-export` | Export | Writes your global settings to `lean-gate-settings.json` in the current folder. |
| `set-import` | Import | Shown while `lean-gate-settings.json` exists in the current folder. Replaces the global settings with it; the old file is saved as `lean-gate.json.import-bak` (not when it is empty or the same as the import, so a second press keeps the real backup). A file that is not a JSON object is refused and nothing changes. |

Example: move your setup to a second machine. Press `set-export` on the first, copy `lean-gate-settings.json` into any folder on the second, open the panel there and press `set-import`.

### Built-in helpers

Small shell scripts that run on their own. Each is one button (on or off) and obeys the master level: with `mode` off, none run. They are stored under `helpers` in the config. Details of each: [Hooks and helpers](#hooks-and-helpers).

| Key | Label | What it does |
| --- | --- | --- |
| `hk-startup_notes` | startup notes | The standing rules printed at session start. |
| `hk-context_nudge` | context nudge | The reminder to start a new session past the context limit. |
| `hk-guard_hints` | doc and test hints | Hints to check docs against code and tests against the test rules. |
| `hk-session_drafts` | session drafts | A handoff draft saved when a session ends. |
| `hk-ponytail` | ponytail hooks | Ponytail's hooks: its rules at session start, for subagents and on `/ponytail`. Same switch as the Ponytail section. |

### Project memory

Short dated notes kept per project, so a new session knows what was decided. Notes live in `~/.claude/lean-gate/memory/<project>/`. In 4.0 (D36), once `lean-gate move-to-vault --apply` has copied them, they live in the vault at `_lean/notes/<project>/` (`notes.md`, `notes-archive.md`, `links`, and `_layers/` for shared notes): inside the vault lean-gate reads and writes there (`lean-gate memory add` is the one lean-gate command that writes into `_lean/`; the `owner-only` rule stops any other edit of it by hand, D28), outside it the old folder is still used, and `LEAN_MEMORY` still overrides both. A `_lean/` inside a git repo is not the vault (D22), so notes never go into a repo. The line shown is the index: note count, newest note and linked projects.

| Key | Label | What it does |
| --- | --- | --- |
| `mem-remember` | Remember | Asks Claude to add a note for what was decided or done in this session. |
| `mem-recall` | Recall | Asks Claude to read the notes and say where the project stands. |
| `mem-forget` | Forget last | Archives the newest note to `notes-archive.md` (never deleted). |
| `mem-auto` | automatic: on or off | `auto_memory`. On: the session prompt tells Claude to record decisions, milestones and facts the next session needs by itself. This works by instruction, so it depends on Claude following it. |
| `mem-link` | link to, then a project name | Shown when other projects have notes. Links this project to that one, so recall also reads its newest notes. One button per project. |

Example note: `lean-gate memory add "Chose per-section agent caps over one global cap" --tag decision`. See the `memory` command for the full set.

### Board

The shared task board is how parallel agents and sessions talk to each other. Agents cannot see each other, so the board is one append-only file (`BOARD.md` in the project's docs folder) read and written through the `board` command. The panel only reads it: cards are created by the lead when work is delegated, so it says "not read yet" or "no board here yet" until a project has one.

| Key | Label | What it does |
| --- | --- | --- |
| `board-refresh` | Refresh | Reads the shared task board again. |
| `board-ask` | Ask Claude to check it | Asks Claude which cards are blocked and what each needs. |

The board is the main checkout's `docs/BOARD.md`, so every worktree of a repo reads and writes the same one (`LEAN_BOARD` points elsewhere). When every card is done, or the file passes 60 lines, the board view ends with an archive hint: `lean-gate board archive` appends it to `BOARD-ARCHIVE.md` and removes it, and `lean-gate board export` prints a card summary for a tracker comment (see the CLI reference). See `skills/lean-gate/BUILD.md`, "Board", for how agents use it.

### Lessons and local rules

A lesson is a note about what to do differently. The first sighting is logged. When the same lesson is recorded a second time it becomes a line under "Local rules" at the top of the lessons file, which every session reads first. Local rules outrank the defaults.

| Key | Label | What it does |
| --- | --- | --- |
| `les-refresh` | Refresh | Reads the lessons file again (what `lean-gate lessons` prints). |
| `les-add` | Add lesson | Asks Claude to record one with `lean-gate lesson`; it asks what it should say. |
| `les-review` | Review old | Asks Claude to go through unpromoted lessons older than 14 days and rewrite each into a rule or drop it. Dropped lessons move to an archive. |
| `les-auto` | automatic: on or off | `auto_lessons`. On: Claude records a lesson by itself when you correct it or it repeats a mistake. |

Example: `lean-gate lesson "Run the tests before saying done"`. Recording the same text again promotes it to a local rule.

### Review

Code, performance and security reviews are a release gate, not a step on every task. The `review-scope` command lists the code changed since the last release tag and says whether a full review is due. The review mark is kept outside the repo (`~/.claude/lean-review/`) and is tied to that commit, so later code changes make a review due again and `release-needs-review` refuses a tag.

| Key | Label | What it does |
| --- | --- | --- |
| `a-reviewed` | Reviewed | Marks the current commit reviewed. Shown here while no review is due (the top row has its own `reviewed`). |
| `rv` | Reviewed name | In a folder that is not a repo but holds repos, one button per repo that is due. Marks that repo reviewed. |

### Ponytail

Ponytail (the lazy senior dev rules, MIT) is vendored and part of the hub. Its hooks load the rules at session start, for subagents and on `/ponytail` commands. The line under the title shows its version.

| Key | Label | What it does |
| --- | --- | --- |
| `pt-mode` | mode: off, lite, full or ultra | Ponytail level. Cycles by writing `~/.claude/.ponytail-active`. The `ponytail-active` rule reads the same file. |
| `hk-ponytail` | hooks: on or off | Switches its three hooks (`helpers.ponytail`). Same switch as under Built-in helpers. |
| `pt-update` | Update | Runs `lean-gate vendor update ponytail`: fetches the latest release into `vendor/ponytail`. Review the diff and commit it. |
| `pt-retire` | Switch off standalone plugins | Appears while the separate ponytail or wp-woo-performance-audit plugins are still enabled. Switches them off (next session). |

### WordPress checks

The audit and PHPCS check the PHP files changed since the last tag (PHPCS also the uncommitted ones). The status line under the title says what is missing and the command to fix it. Results show as a toast with the last output line.

| Key | Label | What it does |
| --- | --- | --- |
| `audit-run` | Performance audit | Runs `lean-gate audit perf`: the performance and HPOS scan from the vendored wp-woo-performance-audit skill. |
| `phpcs-run` | Run PHPCS | Runs `lean-gate phpcs` with the WordPress standard. Needs PHP and Composer. |
| `phpcs-fix` | Fix with PHPCBF | Runs `lean-gate phpcs fix`: lets PHPCBF fix what it can. |
| `phpcs-std` | standard: WordPress | `phpcs_standard`. Cycles WordPress, WordPress-Extra, WordPress-Core, WordPress-Docs. |
| `phpcs-status` | Refresh | Reads the PHPCS and vendored-tool status again. |

The tool buttons here and in Ponytail (`audit-run`, `phpcs-run`, `phpcs-fix`, `pt-update`) wait up to three minutes and toast the last line of output; no answer toasts "timed out or failed to start", never "done".

The `phpcs-before-done` rule (Remind me only) logs a reminder at the end of a turn that edited WordPress PHP without running PHPCS. PHP that is not WordPress (a Laravel app, a PHP library) is not judged. WordPress PHP is a file under `wp-content/`, an edit with WordPress calls in it (`add_action`, `wp_*`, `esc_*`, `WC_*`, a plugin header), or any PHP once a WordPress skill is loaded in the session.

`lean-gate audit wporg [plugin dir or release zip]` runs the checks the WordPress.org plugin review team applies: one or more per detailed guideline (G1 GPL licenses, including bundled Composer libraries; G3 and G15 Stable tag, Version, version constant and changelog entry; G4 obfuscation and minified JS without source; G5 licence and trial gates; G6 and G7 every outside host named in `== External services ==`, telemetry; G8 update checkers, CDN assets, admin iframes; G9 crypto mining and legal-compliance promises; G10 credit links; G11 notices with no dismissal; G12 tags and affiliate links; G13 bundled copies of core libraries; G16 placeholders; G17 trademark slugs and names) and the review emails common issues (inline `<script>`/`<style>`, unsanitized nonces, whole request arrays, `json_decode` on request data, file writes outside uploads, code editors and CSS compilers, HEREDOC, short tags, unescaped gettext, raw cURL, global PHP settings, reserved prefixes, changing other plugins, missing `ABSPATH` guards, dev and hidden files, bundled translations, readme fields and size, zip over 10 MB, outdated Composer libraries when Composer and a lock file are there). A zip is unpacked to a temp folder first (refused over 100 MB unpacked, removed on every exit; a Finder `__MACOSX` folder is skipped, a `.git` inside the zip is reported); give the zip for exact package results. Everything that ships is scanned, `build/` and `dist/` too; `vendor/` is judged by its files, licenses and versions. Composer (`outdated`) runs only on a plugin folder with a `composer.lock`, never on a zip, and always with `--no-plugins`. Read-only and heuristic. The guideline-to-check table is in `skills/lean-gate/WORDPRESS.md`, section 7; every handbook rule with its source is in `skills/lean-gate/reference/wp-plugin-handbook.md`. The `wporg-audit-before-release` rule asks for it before a release.

### Skill sets

A skill set is a group of skills and plugins that stay off until a task needs them (the panel titles this section `Packs`, and the command is `lean-gate pack`). Every skill or plugin loaded at startup costs tokens in every session, so the rarely used ones are parked. The line under the buttons is the output of `lean-gate pack status`.

| Key | Label | What it does |
| --- | --- | --- |
| `pack-on` | wp on, bricks on, ui-ux on | Brings the skill set back (next session). Keys are `wp-on`, `bricks-on`, `ui-ux-on`. |
| `pack-off` | wp off, bricks off, ui-ux off | Parks the skill set so it costs nothing at startup (next session). Keys are `wp-off`, `bricks-off`, `ui-ux-off`. |

| Skill set | What it holds |
| --- | --- |
| `wp` | The WordPress `wp-*` skills. |
| `bricks` | The Bricks and BricksExtras skills. |
| `ui-ux` | The UI/UX plugin (`ui-ux-pro-max@ui-ux-pro-max-skill`). |

Nothing is deleted: skill folders move between `~/.claude/skills` and `~/.claude/skills-off`, and a plugin skill set flips its switch in `settings.json`. Example: before a WordPress task, press `wp on`, then start a new session.

### Rule stats (7 days)

The output of `lean-gate stats 7`, read when the details open: the total, then the five rules with the most hits as bars (red for Stop me hits, orange for Remind me hits, scaled to the noisiest), then the five project folders with the most hits. Use it to find the rule that reminds most and is never acted on.

| Key | Label | What it does |
| --- | --- | --- |
| `stats-off` | Turn off rule (n hits) | Sets the noisiest rule of the last 7 days that is still on to off, saved where presses save (global or this project, see Settings). Retired and already-off rules are skipped, so the next press offers the next one. Its level button under Rules turns it back on. |
| `stats-refresh` | Refresh | Reads the stats again. |

Example: `tests-before-done` shows 40 reminders in a week on scratch work; press Turn off, or set the target to this project first to turn it off here only.

### Recent violations

The last five rule hits, newest first, each as Stop me or Remind me, the rule and a short detail. The two buttons act on the rule of the newest hit and each override is spent after one hit.

| Key | Label | What it does |
| --- | --- | --- |
| `once-allow` | Allow once: rule | Lets the next hit of this rule through, even a Stop me. Spent on the first hit that would really have stopped the call. |
| `once-block` | Block once: rule | Refuses the next hit of this rule, even a Remind me. Not available for the rules that only remind (a toast says so). |

### Tabs (3.0)

In 3.0 the panel model (`core/tabs.ts`) organizes every view (the Claude Code panel, and from build step 10 the terminal and web settings views) into a top row and four tabs: `Status` (the default tab), `Work`, `Project` and `Rules`. The `Advanced` switch is off by default (`Simple` view) and hides advanced items until turned on.

Since build step 11 (D1, D2) the panel draws them. The top row stays as it was; with `Details` open a tab bar follows it: `tab-status`, `tab-work`, `tab-project` and `tab-rules` (the open tab is the primary button) and the `advanced` switch (`Advanced: off` or `Advanced: on`). Each section below shows only on its tab, and an advanced one only with Advanced on. The open tab and the switch are kept in the panel state for the session. Three sections are new:

- **Status** (Status tab): `next:` the one next action (run the machine setup, add this folder as a project with a How careful setting, update the state file, run the tests, review before the release, or nothing waiting), then the state file age, tests and review, the setup (machine setup done or not, whether the folder is added and how careful it is), and a notice while 2.x settings are not migrated. Buttons for the owner's one-time steps show while they wait: `migrate-report` (Migration report, runs `lean-gate migrate`, writes nothing), `migrate-apply` (Migrate 2.x settings, shown once a report has run this session; the report lines show above it; runs `lean-gate migrate --apply` after a backup) and `setup-run` (Run machine setup, runs `lean-gate setup --yes`). Each toasts its result line. The desktop app runs no `!` lines from the chat box, so these presses (or a terminal) are how the owner runs them.
- **How careful in this folder** (Work tab, drawn by the panel as `Mode for this folder`): which How careful setting applies and why (`lean-gate mode show` says the same), and the commands for presets, outside delegation and the approved list.
- **Rule layers and the AGENTS.md block** (Rules tab): `lean-gate rules show` and `lean-gate rules build`.

| Location | Item (`id`) | Label | View | 2.x section (`was`) |
| --- | --- | --- | --- | --- |
| Top row | `mode` | Mode | Simple | The top row |
| Top row | `context` | Context meter | Simple | The top row |
| Top row | `advanced` | Advanced | Simple | |
| Top row | `hide` | Hide | Simple | The top row |
| `Status` | `state-age` | State file age | Simple | Project |
| `Status` | `tests` | Tests | Simple | Review |
| `Status` | `review-due` | Review due or reviewed | Simple | Review |
| `Status` | `setup-needed` | Setup needed | Simple | Project |
| `Status` | `next-action` | Next action | Simple | |
| `Status` | `migration` | Migration to 3.0 | Simple | |
| `Work` | `mode-presets` | Mode presets | Simple | |
| `Work` | `delegation` | Outside delegation | Simple | |
| `Work` | `models` | Approved model per kind of work | Simple | |
| `Work` | `opencode-go` | OpenCode Go | Simple | Workflow and limits |
| `Work` | `agents` | Agents per turn | Simple | Workflow and limits |
| `Work` | `routing` | Effort and caps per section | Advanced | Model routing |
| `Work` | `delegate-after` | Delegate after reads | Advanced | Workflow and limits |
| `Work` | `context-limit` | Context limit | Advanced | Workflow and limits |
| `Work` | `helpers` | Built-in helpers | Advanced | Built-in helpers |
| `Work` | `ponytail` | Ponytail | Advanced | Ponytail |
| `Work` | `settings` | Settings (save target, reset, export and import, settings repo) | Advanced | Settings |
| `Project` | `registry` | Registry and setup | Simple | Project |
| `Project` | `memory` | Memory | Simple | Project memory |
| `Project` | `lessons` | Lessons | Simple | Lessons and local rules |
| `Project` | `board` | Board | Simple | Board |
| `Project` | `tracker` | Tracker | Simple | Tracker |
| `Project` | `review-scope` | Review scope | Simple | Review |
| `Project` | `walk-test` | Walk test | Advanced | Project |
| `Project` | `memory-import` | Memory import | Advanced | Project memory |
| `Rules` | `rule-levels` | Rules by group | Simple | Rules |
| `Rules` | `rule-layers` | Rule layers and the `AGENTS.md` block | Simple | |
| `Rules` | `stats` | Rule stats | Simple | Rule stats (7 days) |
| `Rules` | `violations` | Recent violations | Simple | Recent violations |
| `Rules` | `rule-builder` | Rule builder | Advanced | Rule builder |
| `Rules` | `custom-rules` | Custom rules | Advanced | Rules |
| `Rules` | `packs` | Packs | Advanced | Packs |
| `Rules` | `wordpress` | WordPress checks | Advanced | WordPress checks |

## Rules

Plain words (4.0 D11): the three levels are shown as **Off**, **Remind me** (`warn` in the files) and **Stop me** (`block` in the files). The other plain words (How careful, Who does what, helper, band, accept, fix or redo, skill set, the approved list, try-out and adding a project) are listed under [The words used here](#the-words-used-here-40). Command names stay as they are. The selftest runs `core/words-check.mjs`, which fails on an old term in the gate's messages, the turn-end notes, the toasts, the prompt block or the session-start lines (the retired panel and tracker cards are left out).

Each rule has a level: Stop me (`block`: the tool call is refused and Claude sees the message; it must fix the problem and try again), Remind me (`warn`: the call goes through; the hit is logged, shown as a toast once per rule and turn, and counted in `⚠`), or Off. The master `mode` caps them: at off nothing is checked, at Remind me every rule only reminds, at Stop me a rule uses its own level. Rules that only remind are judged after the work, at the end of a turn: `state-file-fresh`, `tests-before-done`, `phpcs-before-done`, `push-after-tag` and `tracker-sync-after-push`. They cannot stop a call, and `once-block` does nothing for them.

Each hit is written to `~/.claude/lean-violations.tsv` (time, folder, rule, action, detail). The `quiet` setting hides the pop-up, never the log.

Shells: Bash and PowerShell are both checked as shell commands by every rule (PowerShell backtick escapes are read as plain characters, a backtick at a line end as a space).

Project-only judging: `lean-gate-first`, `state-file-fresh`, `tests-before-done` and `phpcs-before-done` judge project folders only. A project is a folder you have added, or a folder with `AGENTS.md`, `CLAUDE.md`, `.git`, `README.md`, `package.json` or `composer.json`. A scratch chat folder is skipped unless `scope` is everywhere. The tracker rules are different: they judge only folders a tracker covers (see Tracker rules below), whatever `scope` says.

Once per session: `state-file-fresh`, `tests-before-done` and `phpcs-before-done` remind once, then stay quiet until a turn fixes the problem (touches the state file, runs tests, runs PHPCS), which re-arms them. `/clear` re-arms them too. Set `reminders` to every turn to remind each turn. They fire only for a turn that edited code files (`.php .js .jsx .ts .tsx .py .sh .css .scss`).

They run after the turn, so they cannot stop a tool call. Each miss (and `push-after-tag` and `tracker-sync-after-push`) is logged, shown as a toast and saved for Claude: the next prompt hands it over as context (`pending-note.sh`), once. At Stop me the note tells Claude to fix it before it reports the work done; the panel row says so.

**Agents and models**

| Rule | Default | What it checks |
| --- | --- | --- |
| `agent-needs-model-effort` | Stop me | Every Agent call sets both a model and an effort. The message lists the Who does what table. |
| `no-haiku-coding` | Stop me | A Haiku agent is refused unless its model and effort exactly match a non-coding section of Who does what and no coding section. With the defaults, give Reading and writing `haiku:low` to allow it there. Off, with the other model rules, in a session on another backend (see below). |
| `free-opencode-only` | Stop me | OpenCode runs use a free model, or Go when it is on. A Bash command that runs `opencode`, `opencode-ai` or `opencode-cli` (the desktop app's command) must name a model (from `-m` or `--model`) whose name ends in `-free`, or starts with `opencode-go/` while `opencode_go` is set (`wf-go`); `run` with no model counts as a problem. Paid Zen models such as `opencode/claude-...` stay refused. The refusal adds "or an opencode-go/ model" while Go is on. `--help`, `models`, `auth` and a bare `opencode` are not checked. |
| `opencode-routed-work` | Stop me | Work given to OpenCode goes through `lean-gate delegate`, not a Claude agent. It acts only when Who does what gives work to OpenCode. While any section is `free` or `go`, an Agent call whose model and effort match no Claude section is refused (so reading work given to Go cannot quietly run on a Sonnet agent); an agent that matches a Claude section passes. While the per-task `route` is `free` or `go`, every Agent call from the main session is refused. The refusal tells Claude to use `lean-gate delegate run <brief> <output> <tier>`. |
| `lead-only` | Stop me | An Agent call whose model and effort equal the lead's (`lead`, set by the folder's How careful setting, D53) is refused, so the lead session is the only one at that level. With no How careful setting or an empty `lead`, the rule does nothing. See [How careful, and the lead session](#how-careful-and-the-lead-session). |
| `verdict-before-next` | Stop me | While the board has a delegated run card with no accept, fix or redo yet (a `run` line and no `verdict` line), a `git commit` or a `lean-gate delegate run` is refused, and at the end of the turn Claude is told to give the accept, fix or redo before reporting the work done. `lean-gate board verdict` itself always passes. A run card older than 24 hours (by its `run` line's time) no longer holds anything: it was left by an earlier session, so the gate logs a reminder naming it ("older than 24 h, not held") and lets the call through. See [Delegation cards, accept, fix or redo, and lessons](#delegation-cards-accept-fix-or-redo-and-lessons). |
| `output-limiter` | Remind me | A shell command that prints a lot (ssh with a remote command, `wp` list or query commands, `curl` to the screen, `journalctl`, container logs, `cat` of a `.log` file, a test run) with no limiter: head, tail, grep, wc, jq, awk, `--fields`, a count format, or a redirect to a file. Never denies. See [Tokens: session start, ledger and limits](#tokens-session-start-ledger-and-limits). |
| `read-cache` | Remind me | The lead reads a file again (same offset, limit and pages) while its text is unchanged since this session read it. Starts empty after a compaction. Never denies. |
| `repeat-to-script` | Remind me | The same command of two or more steps runs a third time in a session: make it a script in `tools/` that prints a one-line summary. Never denies. |
| `no-typographic-symbols` | Remind me (the text rules make it Stop me) | Typographic or decorative symbols in the prose a call writes or sends: other dashes, curly quotes, the ellipsis character, bullets, arrows, check marks, stars, trademark signs, emoji. Code files, code spans, blockquotes and URLs are left alone; the final reply is flagged at turn end. See [Text rules and end-of-turn rules](#text-rules-and-end-of-turn-rules). |
| `no-ai-phrases` | Remind me (the text rules make it Stop me) | A banned phrase from the text rules or any layer's `[phrase]` lines, matched whole in prose a call writes or sends, and flagged in the final reply. |
| `copy-needs-source` | Remind me (the text rules make it Stop me) | A user-facing prose file (readme, changelog, FAQ, guide, site copy) written before any source was read this session (a Grep, Glob, WebFetch or WebSearch, or a Read of a file that is not user-facing). |
| `no-open-items` | Remind me | The final reply lists still-open, optional, later or next-step items under a label, and does not end by asking. Flagged for the next prompt. |
| `no-unverified-claims` | Remind me | 4.0 (D12, D21): judged on what ran, never on the reply's words. A subagent (`Agent`, `Task`) or a delegated run (`lean-gate delegate run`) reported back this turn and nothing checked its result after it: no test command, no lint or syntax check, no live check (curl, wget, http, ssh, wp, a browser or preview tool), no `Read`, `Grep` or `Glob`, no `git diff` or `git show`. Flagged for the next prompt. |
| `insecure-code` | Remind me (the WordPress rule set makes it Stop me, hard) | Request input reaching eval, a shell command, SQL without prepare, or echoed with no escaping or sanitizing function, in what an edit writes and in a commit's added lines (D43). See [Releases](#releases). |
| `lockfile-with-manifest` | Remind me | A staged `package.json` or `composer.json` whose folder has a lockfile, with no lockfile staged beside it (D44); on `git commit` and in the pre-commit hook. |
| `fast-checks-before-done` | Remind me | Code edited this turn and no lint, syntax or static check ran (`lean-gate checks fast`, php -l, phpcs, eslint, tsc, bash -n, shellcheck and the like); flagged once at the end of the turn (D42). |
| `delegate-more` | Remind me | The main session's reads (Read, Grep, Glob; Bash is not counted) in a row. At the limit (`wf-delegate`) it reminds with "consider a subagent". At Stop me, the next read after the limit is refused with "delegate bulk reading to a subagent"; while Reading and writing is given to `free` or `go`, the message points at `lean-gate delegate run <brief> <output> <tier>` instead of a subagent. Edit, Write, an Agent call, a new prompt and a Bash or PowerShell command that runs `lean-gate delegate run` reset the count. Reads of private instruction files are never counted, because they hold hosts, IPs and private rules that must not leave the PC: any `CLAUDE.md`, `CLAUDE.local.md` or `AGENTS.md`, `~/.claude/lean-gate/rules/` and `~/.claude/lean-gate/memory/`, and the memory notes in `~/.claude/projects/<folder>/memory/` (the Read path, or the Grep or Glob `path`, or an absolute Glob pattern; a path with a `..` segment always counts). |
| `max-agents` | Remind me | The overall limit on Agent calls per turn (`wf-agents`) and the per-section caps (`rt-cap`). A refused agent does not count. |
| `review-edited-files-only` | Remind me | An Agent whose task says review or audit must scope it: name `review-scope`, "edited files", "changed files", `git diff`, or a code file. |
| `distinctive-session-names` | Stop me | A new session (`start_session` or `hand_off_to_session`) needs a title that starts with `HH:MM DD-MM-YYYY` (or `YYYY-MM-DD HH:MM`), then what it is about. A card code after the date is fine (`09:30 26-11-2026 EN8 Fibank`). A proposal card the person accepts keeps its own title. |

**Every session**

| Rule | Default | What it checks |
| --- | --- | --- |
| `lean-gate-first` | Stop me | D8, the mandatory gate: in a folder the rules judge (a project folder, or any folder with `scope` everywhere), no Write, Edit, MultiEdit, NotebookEdit, Agent or delegated run (`lean-gate delegate run`, `opencode run`) until the lean-gate skill is loaded and the folder is added as a project with a How careful setting (in `lean-projects.json`; the setting comes from the git remote, the path or `default_mode`). Reads and other commands stay allowed so Claude can orient, and edits of Claude's own files (under the Claude folder or a temp folder) pass. Until the machine setup is done (`~/.claude/lean-gate/setup-done`, written by `lean-gate setup --yes`) it only reminds (D65 G4). The skill counts as loaded from the session-start marker `[lean-gate skill loaded at session start]` (as hook context or a user row of the transcript) or a Skill call earlier in the transcript, so a plugin update or resume does not ask again; a compaction runs session start again. The old skill name lean-project no longer counts. |
| `owner-only` | Stop me | D65 G4: what only the owner decides is refused to Claude: `lean-gate project setup ... --yes`, `lean-gate setup ... --yes`, `lean-gate mode use` and `mode forget`, `lean-gate mode edit` and `mode reset`, `lean-gate scan approve`, `revoke`, `demote` and `tools confirm`, `lean-gate settings set` and `settings --web`, `lean-gate migrate --apply` and `--undo`, `lean-gate move-to-vault --apply` and `--undo`, `lean-gate health fix` and `health housekeeping` (4.0: they archive and remove files under the Claude folder; the `health` listing passes), `lean-gate project links --apply` (4.0: it changes which skills every session in the project loads; the dry run passes), any edit, copy or move into a `_lean/` folder (4.0 D28; reading it passes; the Windows names of the folder count too: a trailing dot or space as in `_lean.`, a stream suffix as in `_lean::$INDEX_ALLOCATION`, and the drive-relative `C:_lean`; a bare name counts after a `cd`: a shell command that runs inside `_lean/`, after a `cd`, `pushd`, `Set-Location` or `cd /d` in the same command, or in a session whose folder the engine reports as inside it, is refused unless it only reads, so `cd _lean && cp a careful.md` and `cd _lean && echo x > careful.md` are stopped and `cd _lean && cat careful.md` passes; there only the readers named below and git's read-only subcommands pass, a redirect is judged where it lands (`cat a > careful.md` is refused, `cat a > ../copy.md` passes), and a `sed`, or a git option that writes or runs a command, counts as a write), any edit or removal of `lean-projects.json`, `lean-gate.json`, `machine.json`, or the `setup-done` and `migrated-3.0` marks (also by a shell write or redirect, with a file number, `&>`, `>&` or `>|` as well as `>`; Windows aliases such as a trailing dot or `::$DATA` count; a name counts wherever a `cd` led), however the program is spelled (quoted, a path, `.cmd`, upper case, `bash <path>/lean-gate` (or `sh`, `zsh`, `dash`), or `node .../core/cli.mjs`, with any options before the script: `node --stack-size 2000 core/cli.mjs ...`, `node -r ./a.js core/cli.mjs ...`, `bash -o pipefail bin/lean-gate ...`; another program's `cli.mjs` is not lean-gate). The command is read, not its text: a commit message or heredoc that only mentions these passes. The dry runs, `--help` and read-only forms pass. Reading one of these files in a shell passes: `cat`, `head`, `tail`, `grep`, `rg`, `jq`, `findstr`, `Get-Content`, `Select-String` and a `sed` that uses only read-only options (`-n`, `-E`, `-r`, `-s`, `-u`, `-z` and their long names, `-e` and `--expression`; for example `sed -n '1,40p' ~/.claude/lean-gate.json`). Any other `sed` option is refused, since GNU sed takes abbreviations such as `--i` for `--in-place` and BSD sed edits in place with `-I`. A `sed` script that names one of these files (its `w` command writes) or can run a shell command (the `e` command, or the `e` flag of `s`) is refused too. `git` passes only for subcommands that do not change files in the work tree (`status`, `log`, `show`, `diff`, `grep`, `ls-files`, `ls-tree`, `rev-parse`, `blame`, `cat-file`, `shortlog`, `describe`, `rev-list`, `whatchanged`, `add`, `commit`, `check-ignore`, `check-attr`, `hash-object`, and `stash show` and `stash list`); any other git subcommand that names one of these files is refused (for example `git -C ~/.claude checkout lean-gate.json`, `git restore`, or a pathspec such as `":(literal)lean-gate.json"`). One of those subcommands is refused too when the command names one of these files and uses an option that writes or runs a command (`--output`, `-O` and `--open-files-in-pager` of `git grep`, `--ext-diff`, `--config-env`), a `-c` value that names the file, or a `GIT_...=` variable. A file name glued to an option (`--output=lean-gate.json`, `-Path:lean-gate.json`, `-olean-gate.json`) counts for every program. Not caught: a `git` call that names no file, such as `git checkout .` run inside `~/.claude`, a glob pathspec (`'*.json'`), attribute-driven filters, which need a `.gitattributes` written first, a node option whose value is itself named `core/cli.mjs`, put ahead of the real script, a folder spelled by a glob or a variable (`_le*`, `$DIR`), which is never expanded, and a `cd` made by an earlier call that the engine does not report as the session's folder. A `node` one-liner that names one of these files is refused even when it only reads: no pattern can tell every write apart. Use the Read tool to read them. The owner presses the panel button (Register on the Project tab; Migration report, Migrate 2.x settings and Run machine setup on the Status tab) or runs the command in a terminal. |
| `ponytail-active` | Remind me | Ponytail is on (not `off` in `~/.claude/.ponytail-active`) before code is edited. |
| `state-file-fresh` | Remind me only | The state file is touched in a turn that edited code. Project folders only, once per session. |
| `tests-before-done` | Remind me only | A test command ran in a turn that edited code. A test command is a test runner (phpunit, pytest, vitest, jest, pest, mocha, ava), `bun`, `deno`, `go`, `cargo`, `dotnet` or `make test`, `npm`, `pnpm`, `yarn` or `composer test`, `node --test`, `php artisan test`, `claude plugin test` (also when the program is a variable set earlier in the command, as in `C=/x/claude.exe; "$C" plugin test .`; the last assignment before the call counts, and text inside quotes never does), or an interpreter running a script in a `tests/` folder or named test, check or harness. Lint and typecheck are not tests. The result also feeds the top row `tests` item. |
| `no-em-dashes` | Remind me | No em dash in text written with Edit, Write, MultiEdit or NotebookEdit, in a `git commit` or `gh` post command, or in an outward MCP post. |
| `no-secrets-outward` | Stop me | No key-shaped string in the text of an Edit, Write, MultiEdit or NotebookEdit, in an outward MCP post (send, post, create, comment, reply and the like), in any shell command's text (commit messages, `gh` bodies, tracker comments, `curl` data) or, at `git commit`, in the staged added lines (`git diff --cached -U0`, capped at 2 MB; with `-a` or a `git add` in the same command the unstaged changes are read too). Kinds: Stripe live key, webhook secret, private key, GitHub token, AWS key, Slack token, Anthropic key, GitLab token, OpenAI key (`sk-proj-`, `sk-svcacct-`, `sk-admin-`), Google API key (`AIza`), npm token, `Bearer` token, an unquoted `API_KEY=`, `password:` and similar of 20 or more mixed characters, and a hardcoded secret (`api_key`, `secret`, `token` or `password` set to a quoted string of 20 or more characters with a lower-case letter, an upper-case letter and a digit, so option names and nonce actions pass), and a private key only with its key body after the header. A placeholder passes (`example`, `xxxx`, `dummy`, `fake` or `0000`, in any case). The message names the kind and where it was found, never the secret, and says to read it from an environment variable or a file outside the repo, or to write a placeholder. |

**Releases and git**

| Rule | Default | What it checks |
| --- | --- | --- |
| `release-needs-review` | Stop me | A release action is refused while a review is due. Release actions: `git tag <name>` (not list, delete or verify), a `git push` that sends tags (`--tags`, `--follow-tags`, `--mirror`, `refs/tags/...`, or a version-shaped name such as `v1.2.0` that the repo has as a tag: a branch called `1.x` or `v2` is not a release), `gh release create`, `upload`, `edit` or `delete`, the `zip.php` build script, and the release walk itself (`lean-gate release <target>`, which tags and pushes; its `plan`, `findings` and other helpers are not release actions). If the repo is unknown the block asks for `git -C <dir>` or `cd <dir> &&` in the same command (with the master level at Remind me it allows and logs it). If git does not answer it fails open with a reminder. The refusal tells Claude not to retry or reword the command, but to run `review-scope`, review and audit the listed files, report, and ask the person to press Reviewed (only the person can). After Reviewed, committing the reviewed code together with non-code files (the changelog a tag asks for, notes) keeps the review clear: only code has to match. |
| `changelog-before-tag` | Remind me | Before a tag, a release or `zip.php`: a changelog, changes, history or readme file changed since the last tag. |
| `push-after-tag` | Remind me only | A tag made in a turn is also pushed (with tags) in that turn. A tag and its push in one command (`git tag v1 && git push origin v1`) count as pushed. |
| `no-demo-files-public` | Remind me | A `git push` to a public repo (needs the `gh` CLI to learn visibility; silent without it) does not carry paths that match `demo_pattern`: demo, example, sample, screenshot, scratch, backup or fixture folders, or zip, sql, log or env files. The first five are listed. |

**Tracker rules**

These apply only in folders a tracker covers (the `trackers` key in the global file, see [Configuration](#configuration)); the panel lists them as their own group, Tracker rules. A folder is in a tracker when its path equals one of the tracker's `paths` or lies under it (matched on folder boundaries, case-insensitive). Edit rules use the file's path, git rules the repo the command runs in (found through `-C` or `cd x &&`, else the session folder), and session start and Agent calls the session folder. A pattern the tracker leaves empty skips its half of the check.

| Rule | Default | What it checks |
| --- | --- | --- |
| `tracker-card-first` | Remind me | An Edit or Write in a tracker folder, by the lead or a subagent, to a path that does not match the tracker's `docs` pattern, before a successful shell command matching `start_match` and one matching `claim_match` ran in this session. The message says to run the tracker's start, create the card or move it to In Progress, then edit. Each file is logged once a session (it fired on every edit before, 1046 of 2009 hits in 30 days). |
| `tracker-git-codes` | Remind me | A `git commit` in a tracker repo. A docs-only commit passes: the staged files all match `docs` (with `-a`, or a `git add` earlier in the same command, the tracked modified files count too; an empty list is not docs-only). Otherwise the branch must match `branch`: on main the message says "card work goes on <person>/<CODE>-<slug>", elsewhere "branch X is not <person>/<CODE>-<slug>". The subject (`-m`, `--message`, `-am`, `-mX`) must start with a match of `code`, or the message says "the commit subject does not start with a card code". A `$(cat <<EOF` message uses its first body line, and a PowerShell here-string works. `-F`, `-C`, `-c` and no `-m` skip the subject check. This rule replaces `one-pr-per-fix`. |
| `tracker-sync-after-push` | Remind me only | A turn pushed to a tracker repo after the session edited a path matching `mirrored` (the docs the tracker mirrors), and no command matching `sync_match` ran after that push. `git push && <sync>` in one command counts; a sync before the push does not; a sync after a push settles the earlier edits. Handed to Claude through the pending note, like `push-after-tag`. |
| `tracker-brief` | Remind me | An Agent call from a tracker session folder carries a card code (`code`) and `AGENT_NAME`, and an `AGENT_MODEL=` or `AGENT_EFFORT=` in the prompt equals the call's own model and effort. The message names the miss: "no card code", "no AGENT_NAME", "AGENT_MODEL=x but the call uses y" (the same for `AGENT_EFFORT`). |

**WordPress and docs**

| Rule | Default | What it checks |
| --- | --- | --- |
| `wp-skills-for-wp-code` | Remind me | A wp-*, wordpress or woocommerce skill is loaded before WordPress code is edited. WordPress code is a PHP file under `wp-content/`, or PHP text that uses `add_action`, `add_filter`, `wp_*`, `esc_html`, `ABSPATH`, `WC_*`, `woocommerce_*` or a `Plugin Name:` header. An edit of plain lines with none of those words passes. A load earlier in the transcript counts. |
| `docs-before-builder` | Remind me | The official docs were read before Bricks or WordPress code is edited. Reading docs means a web fetch or search, a Read of a docs, documentation or reference folder or `WORDPRESS.md`, or loading a wp or Bricks skill. |
| `phpcs-before-done` | Remind me only | PHPCS ran in a turn that edited WordPress PHP (other PHP is not judged; see WordPress checks). PHPCS means `phpcs`, `phpcbf`, a composer lint script or `lean-gate phpcs`. Project folders only, once per session. |
| `wporg-audit-before-release` | Remind me | Before a zip (`zip.php`), tag, `gh release create` or `upload`, or `svn commit` of a WordPress.org plugin (a `readme.txt` with a `Stable tag:` in the release folder; for SVN, the session folder or its `trunk/`), a finished `lean-gate audit wporg` ran in the session after the last code edit, or runs in the same command. Finished means its `WPORG AUDIT:` summary line is in the output, so a run that died behind a pipe does not count. An `svn commit` also needs a message that says what changed: not empty, not one word, not a stock phrase such as "update", "cleanup" or "minor changes" (guideline 14); a message from a file (`-F`) is not judged. One hit per command. It can be raised to Stop me. |

### Custom rules

Your own rules sit in `custom_rules` (global file only) and appear under Your rules with a level button like the built-in ones. Each entry:

```json
{ "id": "no-force-push", "tool": "Bash", "match": "\\bgit\\s+push\\b[^|;&]*--force", "message": "no force push", "level": "block" }
```

- `id`: 1 to 40 letters, digits, `_` or `-`; not a built-in rule id.
- `tool`: the tool names to watch, `"Bash"`, `"Edit|Write"`, or `"*"` for all. `"Bash"` also covers PowerShell.
- `match`: a case-insensitive regular expression over the call's text (the command for Bash, the new text for Edit or Write, the description and prompt for Agent, else the input as JSON). At most 300 characters. Patterns that could hang the client (nested quantifiers, backreferences, three or more unbounded `.*` or `.+`) are refused. Only the first 4000 characters of the text are tested.
- `message`: shown when the rule stops a call (up to 200 characters). `level`: `warn` (Remind me, the default) or `block` (Stop me).

## Rule layers and git hooks

Since 3.0 the rule model is host-neutral (`core/rules.ts`, compiled to `core/dist/rules.js`). The panel gate in Claude Code, the CLI commands `rules`, `hooks` and `core`, and the git hooks all use it. In Claude Code the gate applies the layers after the config files on every check (read again at most every 30 seconds).

### Rule files

Rule files are markdown. Each rule is a top-level list line (`- ` or `* `); lines inside fenced code blocks are ignored.

A line can hold `[hard]` and `[gate: <id>, <level>]` tags anywhere on the line (`<level>` is `off`, `warn` or `block`, optional). An untagged line is plain guidance for the compiled block. A rule file is private by default. Add `<!-- lean-gate: shareable -->` to let it appear in public repositories.

A project's `AGENTS.md` can request rule sets with a `lean-gate packs: a, b` line (with or without a leading `-` or `*`).

### Where layers live

The rule core reads five layer kinds for a project:
- Hard rules: `rules/hard.md` inside the plugin folder.
- Global rules: `~/.claude/lean-gate/rules/*.md` (sorted by file name).
- Group folders: `RULES.md` and `docs/RULES.md` in any strict parent folder of the project, outermost first.
- Rule sets: for each one named in `AGENTS.md`, `~/.claude/lean-gate/rules/packs/<name>.md` first, else `packs/<name>.md` in the plugin folder. The `text` rule set loads for every project, listed or not (see [Text rules and end-of-turn rules](#text-rules-and-end-of-turn-rules)).
- Repo additions: list lines in the project's `AGENTS.md` outside the generated block.

### Precedence

Every source resolves in one order, highest first:
1. Hard rules (`rules/hard.md`, plus `[hard]` tags in global, group or rule-set layers)
2. Global layers (`~/.claude/lean-gate/rules/*.md`)
3. Group folders (`RULES.md` or `docs/RULES.md` in parent folders; the inner folder wins over an outer one)
4. Rule sets (`lean-gate packs: ...`)
5. Repo additions (`AGENTS.md` lines outside the generated block)
6. The levels you set (the panel, `~/.claude/lean-gate.json` and `.lean-gate.json`)

Global and group layers can both raise and lower a rule's level. Rule sets and the repo may only raise a level. A `RULES.md` in a parent folder that is still inside the project's git repo (a session opened in a package of a cloned monorepo) loads as a repo layer, so it may only raise. The owner's own levels (the panel, the global file) apply last, above rule sets and groups, kept at least at a project raise and a hard floor. A `[hard]` tag in a repo's `AGENTS.md` counts as a plain raise only, never a hard floor, so a cloned repo cannot pin a rule you cannot lower. The same holds for `_lean/` (4.0 D22: lean files never go inside a code repo): lean-gate reads a `_lean/` folder as yours only when neither its folder nor any folder above it holds `.git` (a folder, or a file, which is how a worktree or a submodule marks itself). A repo's own `_lean/`, at its top or in a subfolder, is skipped and the search goes on upward, so the workspace's `_lean/` above a repo still counts, and a workspace folder that is itself a git repo has no `_lean/` that counts. A cloned public repo cannot turn the gate off with a `_lean/guardrails.md` of its own (this covers the settings, `_lean/rules/`, the memory notes in `_lean/notes/` and the `_templates/` folder, whose templates and brief template are read the same way; `lean-gate move-to-vault` already refused to write into a git work tree). A `_lean/` that arrives without a `.git`, such as an unzipped download placed in the workspace, still counts. A project's `.lean-gate.json` may only tighten its limits (`max_agents`, `agent_caps`, `delegate_after_lead_calls`: a lower number wins, and 0, no limit, never beats a set limit), its `quiet` and any `go` value in Who does what are ignored, and it may only raise rule levels too (before 3.0 it could lower them; now a lowering is ignored and named in `lean-gate rules show`). Hard rules set a floor that no layer can lower.

The master `mode` still applies on top of the resolved level: `off` always turns every rule off, and `warn` (Remind me) turns every `block` (Stop me) into `warn`.

### The generated block in `AGENTS.md`

`lean-gate rules build` writes the compiled rules into `AGENTS.md` between `<!-- lean-gate rules: start -->` and `<!-- lean-gate rules: end -->`. If `AGENTS.md` has no markers yet, the block is appended. Nothing outside the markers changes, and the repo's own lines stay above the block without being repeated inside it.

Inside the block, hard rules come first, then the remaining rules in layer order, deduplicated by gate id or normalized text. Each rule sits on one line with its resolved `[hard]` and `[gate: <id>, <level>]` tags and `(from: <layer>)`.

Public repositories get shareable layers only (layers with `<!-- lean-gate: shareable -->`). A repo with no git remote gets all layers; otherwise `lean-gate rules build` checks `gh repo view` and keeps private layers only when the repo is confirmed private (`lean-gate rules check` stays offline: it accepts the all-layers block only while the private confirmation that `rules build` recorded in the git folder still holds for the same remotes, so adding a remote makes the block stale again).

### Changed-line checks and waivers

Git hooks check added lines in unified diffs against two line rules:
- `no-secrets-outward`: detects live keys and tokens (Stripe live keys, webhook secrets, PEM private keys with key data, GitHub, GitLab, AWS, Slack, Anthropic, OpenAI, Google API and npm tokens, Bearer tokens, and mixed-case hardcoded secrets, quoted or not) without printing the secret text. Placeholders matching `example`, `xxxx`, `dummy`, `fake` or `0000` pass.
- `no-em-dashes`: flags any added line containing an em dash (U+2014).

An inline comment `lean-gate: allow <rule> <reason>` waives one line for one rule. The reason must be at least 8 characters long. Waived lines pass the hook and are listed at release by `lean-gate rules waivers`.

### Git hooks

`lean-gate hooks install` installs `pre-commit` and `pre-push` in the folder returned by `git rev-parse --git-path hooks`. This follows `core.hooksPath`, so tools like husky work automatically. If a non-lean-gate hook is already there, `hooks install` renames it to `pre-commit.lean-gate-chained` or `pre-push.lean-gate-chained` and runs it before checking the changed lines.

`lean-gate hooks uninstall` removes the managed hooks and puts a `.lean-gate-chained` hook back under its own name (only when no other hook has taken that name since). `lean-gate hooks status` reports whether each hook is ours, ours with a chained hook, another hook or none.

`pre-commit` checks the staged lines; `pre-push` checks the lines of the commits being pushed (for a new branch, those on no remote yet). A finding at Stop me (`block`) refuses the commit or push; one at Remind me (`warn`) is printed. If `core.hooksPath` points to a tracked folder, the hooks are written there; a tool that regenerates that folder (`husky install`) replaces them, so run `lean-gate hooks install` again.

If `node`, `core/cli.mjs` or `core/dist/rules.js` cannot be found, or a check fails unexpectedly, the git hook prints a message to stderr and exits 0 (fail open).

### CLI commands

| Command | What it does |
| --- | --- |
| `lean-gate rules show` | Prints the active `mode`, each loaded layer (`private` or `shareable` and rule count), non-default resolved rule levels (with `[hard]`), ignored lowerings from `.lean-gate.json` or layers, unknown gate ids and missing rule sets. |
| `lean-gate rules build [--dry-run]` | Compiles the layers and updates the generated rules block in `AGENTS.md` (or prints the block without writing when `--dry-run` is passed). |
| `lean-gate rules check [--quiet]` | Checks offline whether the generated block in `AGENTS.md` matches the current layers; exits 1 if out of date, or 0 when current or when no markers exist. |
| `lean-gate rules waivers [base]` | Lists every inline `lean-gate: allow <rule> <reason>` waiver added between `base` (default: the latest tag, or the empty tree; a tag is turned into its commit id first, and a base that starts with `-` is refused) and `HEAD` as `<file>:<line> <rule>: <reason>`. |
| `lean-gate hooks install` | Installs managed `pre-commit` and `pre-push` hooks in the repo's hooks path (honoring `core.hooksPath`) and chains any existing hook as `<name>.lean-gate-chained`. |
| `lean-gate hooks uninstall` | Removes the lean-gate `pre-commit` and `pre-push` hooks and restores any chained `.lean-gate-chained` hooks. |
| `lean-gate hooks status` | Prints the state of `pre-commit` and `pre-push`: `ours`, `ours, chaining <name>.lean-gate-chained`, `other hook (not ours)` or `none`. |
| `lean-gate core build` | Recompiles `core/rules.ts` into `core/dist/rules.js` with `tsc` (via `npx`) for the CLI and git hooks. |

## Settings in the vault (`_lean/`, 4.0)

From 4.0 the settings live as Markdown files in a `_lean/` folder at the root of the workspace (the Obsidian vault), so Obsidian shows them and its Properties view edits them. lean-gate finds `_lean/` by looking in the session's folder and then in each parent folder; the nearest one counts, except that a `_lean/` inside a git repo is skipped (D22, see [Precedence](#precedence)).

| File | What it holds (the lean-gate.json keys) |
|---|---|
| `_lean/careful.md` | How careful: `modes`, `default_mode`, `folder_modes` |
| `_lean/who-does-what.md` | Who does what: `routing`, `agent_caps`, `max_agents`, `delegate_after_lead_calls` |
| `_lean/guardrails.md` | Guardrails: `mode`, `rules`, `reminders`, `custom_rules`, `scope`, `quiet` |
| `_lean/rules/global.md` | The standing rules (was `~/.claude/lean-gate/rules/workspace.md`) |
| `_lean/rules/<type>.md` | Rules for one project type, read for a project whose `AGENTS.md` frontmatter says `type: <type>` |

How the values are written: each file starts with frontmatter. A map of plain values is one line per entry (`rules.tests-before-done: warn`, `routing.review: opus:high`), so each can be edited on its own; a list or a nested object (`folder_modes`, `modes`, `custom_rules`) is one JSON line. Obsidian's block lists (`key:` then `  - item`) read as lists too. Not read: nested block mappings, which Obsidian writes only if an object is rebuilt by hand.

How they are read (D3):

- A key a `_lean/` file sets wins whole over `~/.claude/lean-gate.json`; every other key comes from lean-gate.json as before. Keys that name programs or run things unattended (`trackers`, `release_commands`, `opencode_go`, `opencode_cli`, `opencode_auto`) and the machine choices stay in lean-gate.json only (D2).
- The gate, `lean-gate rules`, `lean-gate mode show`, `mode scope` and `mode list`, `lean-gate project detect` and `status`, and `lean-gate settings` and `settings get` read `_lean/` first.
- When `_lean/rules/global.md` exists, it and the type file replace `~/.claude/lean-gate/rules/*.md`; otherwise the old folder is read.
- A command that would change a key `_lean/` holds (`lean-gate mode use`, `forget`, `edit`, `reset`, `lean-gate settings set`, `lean-gate setup --yes`, `lean-gate project setup --yes`) refuses and names the file: `<key> lives in <workspace>/_lean/<file> now: the owner edits it there (lean-gate.json is not changed)`.
- `_lean/` is the owner's (D28): the `owner-only` rule stops Claude from editing, copying or moving anything into it by hand (the Write, Edit, MultiEdit and NotebookEdit tools and shell commands that name it). One lean-gate command writes there by design (D36): `lean-gate memory add` puts notes in `_lean/notes/<project>/`, since the gate judges the command, not what lean-gate does inside it; the owner can read, edit and delete those notes.

### `lean-gate move-to-vault`

| Command | What it does |
|---|---|
| `lean-gate move-to-vault [--path <workspace>]` | Dry run: lists each `_lean/` file it would write and where from, and the keys that stay in lean-gate.json. Writes nothing. |
| `lean-gate move-to-vault [--path <workspace>] --apply` | Copies the settings and the standing rules into `<workspace>/_lean/`. The originals stay where they are. It records a manifest and a copy of any `_lean/` file it replaces in `~/.claude/lean-gate/backups/move-to-vault-<date>/`. The owner runs it. |
| `lean-gate move-to-vault [--path <workspace>] --undo` | Puts the workspace back as it was before the last `--apply` there, byte for byte: replaced files get their old bytes back; a `_lean/` folder the apply created is moved into the backup folder (`undone/`), never deleted. The owner runs it. |

`--path` defaults to the current folder. A workspace inside a git work tree is refused: lean files never go inside a code repo (D22).

## Migrating from 2.x

`lean-gate migrate` converts a 2.x workspace and project memory notes to the 3.0 layout. Run `lean-gate migrate [--apply | --undo] [--workspace <dir>]`. Until it runs, session start prints one line saying the 2.x settings are not migrated yet (the report writes nothing; convert only on the owner's yes). Without `--workspace <dir>`, the command starts from the git root of the current directory (or the current directory) and walks up to find the workspace `CLAUDE.md`.

### Dry run, apply and undo

- `lean-gate migrate` (no flag): prints a dry-run report of what becomes what, each file to write and each archive to append. Nothing is written. If `~/.claude/lean-gate/migrated-3.0` already exists, it prints the active backup stamp and tells you how to undo. On a fresh machine (no global file and no 2.x memory) `lean-gate setup --yes` writes that marker, so session start never asks for a migration there.
- `lean-gate migrate --apply`: backs up every affected file first, writes the converted files (via `<path>.lean-gate-tmp` and rename) and appends the archives, then writes the marker `~/.claude/lean-gate/migrated-3.0` with the backup stamp. It refuses if the marker already exists.
- `lean-gate migrate --undo`: restores from the newest backup folder in `~/.claude/lean-gate/migrate-backup/` that holds `manifest.json`. Backed-up files are copied back; a file edited after the migration is first copied to `<backup folder>/undo-replaced/<n>`, so those edits are not lost. Files that the migration created did not exist before and are moved into `<backup folder>/created/<n>`, never deleted. The marker `~/.claude/lean-gate/migrated-3.0` is moved into `<backup folder>/migrated-3.0` and `manifest.json` is renamed to `manifest-undone.json` so a later undo picks an older backup.

### Standing rules

The migration looks for the outermost `CLAUDE.md` above the project (or in `--workspace <dir>`) that contains a `## Standing rules` section without `<!-- lean-gate: start -->`.

- Its top-level bullets (`-` or `*`) are written to `~/.claude/lean-gate/rules/workspace.md`. That file is private and never reaches a public repo.
- Where a bullet matches a known gate rule, a `[gate: <id>]` tag without a level is added at the end of the line so the panel's current rule levels do not change on migration. Bullets with no match stay guidance.
- In `CLAUDE.md`, the section body is replaced by a pointer and an `@~/.claude/lean-gate/rules/workspace.md` import wrapped between `<!-- lean-gate: start -->` and `<!-- lean-gate: end -->`.
- Any other non-empty lines in the section (indented lines or prose) are not moved; they are kept only in the backup and their count is named in the report.
- An existing `~/.claude/lean-gate/rules/workspace.md` is never overwritten; the report notes that it exists and leaves the section for you to move by hand.

### Memory notes

For each project in `~/.claude/lean-gate/memory/<key>/notes.md` (with folder paths taken from `~/.claude/lean-projects.json`):

- `[decision]` notes are appended to the project's plan file under `## Decisions from lean-gate memory (migrated <date>)`. The target is `docs/PLAN.md` or `PLAN.md` if present (in that order), or else the only file whose name holds PLAN as a word (`Nashenski-PLAN.md`, never `explanation.md`; archives never count).
- Only the newest `[state]` note (by date) is appended to the project's state file under `## Last lean-gate memory state (migrated <date>)`. The target is `docs/HANDOFF.md`, `HANDOFF.md`, `docs/STATE.md` or `STATE.md` if present (in that order), or else the only file whose name holds HANDOFF or STATE as a word (never `ESTATE.md`; archives never count).
- Every moved `[decision]` note and all `[state]` notes (newest and older) are removed from `notes.md` and appended to `~/.claude/lean-gate/memory/<key>/notes-archive.md` with `(migrated <date>)` at the end of each line.
- Other notes and links stay in `notes.md` (the inbox).
- If a project has no folder in the project list, no single target file (none found, or several non-preferred candidates) or a target file that could not be read, those decision or state notes stay in `notes.md` instead of being archived unwritten.
- Linked projects are named in the report with a hint that shared facts belong in a common parent folder's `RULES.md` or a rule set; the links are kept.

### Backups

Before `--apply` changes anything, it creates `~/.claude/lean-gate/migrate-backup/<stamp>/` (`YYYYMMDD-HHMMSS` in local time) and copies:

- Every file to be written or appended, into `files/<n>` (recorded in `manifest.json`, with `null` for files the migration creates).
- Extra copies into `extra/` when they exist: `~/.claude/lean-gate.json`, `~/.claude/lean-projects.json`, and `LESSONS.md` and `LESSONS-ARCHIVE.md` from `~/.claude/plugins/data/lean-gate-lean-gate` (or `CLAUDE_PLUGIN_DATA`).
- The full `~/.claude/lean-gate/memory` tree (or `LEAN_MEMORY`) into `memory-tree/`.

Each copy is verified byte-for-byte against the original and `manifest.json` is written before any target file is touched. If any copy or byte check fails, the migration stops and changes nothing.

## How careful, and the lead session

How careful a folder is comes from a named preset (`mode` in the files and on the command line). The preset sets who does each of the five kinds of work (`read`, `code`, `complex`, `review`, `plan`), the outside delegation scope (`on`, `read`, `local`, `off`), agent caps per kind (`caps`), rule levels (`rules`), one-line prompt hints per kind (`hints`), and the lead session's model and effort (`lead`). `read` covers reading and writing text and images; `complex` covers hard coding.

### Presets and your own settings

`lean-gate` ships four presets, shown as Quick, Normal, Careful and Private:

| How careful | `scope` | `read` | `code` | `complex` | `review` | `plan` | `lead` |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `Lean` (Quick) | `on` | `outside` | `outside` | `opus:high` | `opus:high` | `opus:high` | `opus:xhigh` |
| `Balanced` (Normal) | `read` | `outside` | `sonnet:high` | `opus:high` | `opus:high` | `opus:high` | `opus:xhigh` |
| `Quality` (Careful) | `off` | `sonnet:medium` | `sonnet:high` | `opus:xhigh` | `opus:xhigh` | `opus:max` | `opus:max` |
| `Local` (Private) | `local` | `outside` | `outside` | `opus:high` | `opus:high` | `opus:high` | `opus:xhigh` |

The value `outside` sends that kind of work to the best approved outside model, run with `lean-gate delegate run <brief> <output> <kind>`. Only `read`, `code` and `review` can use `outside`; `complex` and `plan` never go outside and stay with the main model. `Lean` and `Local` add a `code` hint so Claude checks every outside or local answer before using it. `Quality` adds a `plan` hint noting that planning stays with the lead.

Every preset is editable with `lean-gate mode edit`. You can also make your own How careful settings under `modes` in `~/.claude/lean-gate.json` (a name starts with a letter and has up to 31 letters, digits, `_` or `-`). Your own setting starts from the gate's default Who does what (`read` at `sonnet:medium`, `code` at `sonnet:high`, `complex`, `review` and `plan` at `opus:high`), `scope` set to `off`, `0` for all `caps`, an empty `lead`, and no `hints` or `rules`. `lean-gate mode reset <name>` removes your edits from a preset or deletes a setting of your own (if it is not in use). When a setting is built, invalid values are dropped and named as problems. If a kind is set to `outside` but that kind never goes outside, or the setting's `scope` does not allow it (`off`, or `read` for kinds other than `read`), it falls back to the preset's own choice that is not `outside`, or else to the gate's base Who does what, and reports a problem.

### How careful a folder is

Which How careful setting a folder gets lives only in the global file `~/.claude/lean-gate.json` under `modes`, `default_mode` and `folder_modes`, so a cloned repo cannot pick a spending setting for itself. For a folder, `lean-gate` checks:

1. The git remote in `folder_modes`, reading `.git/config` directly (including through a worktree's `.git` file and `commondir`). It uses the `origin` remote or the first remote found. Any URL spelling of the same remote matches (`https://`, `ssh://`, `git@host:owner/repo`, with or without `.git`, a user or a port all normalize to `host/owner/repo`).
2. The longest matching `path` prefix in `folder_modes` (compared case-insensitively).
3. `default_mode` in `~/.claude/lean-gate.json`.

If no row matches and `default_mode` is unset, the folder has no How careful setting and the 2.x Who does what from the global file applies. A row naming a setting that does not exist is reported as a problem and the next source is tried.

Folders are mapped by the person, through setup, the panel or `lean-gate mode use`; Claude asks before mapping one. Every command that writes the global file first copies it to `~/.claude/lean-gate/backups/lean-gate.json.<date-time>` (a second write in the same second gets a `-n` suffix, so no backup is overwritten) and refuses to touch a file that is not a JSON object.

```json
{
  "default_mode": "Balanced",
  "folder_modes": [
    { "remote": "git@github.com:acme/app.git", "mode": "Lean" },
    { "path": "/Users/ada/work/secret", "mode": "Local" }
  ],
  "modes": {
    "Balanced": { "routing": { "review": "outside" }, "scope": "on" },
    "Audit": { "scope": "read", "lead": "opus:xhigh", "routing": { "read": "outside" }, "caps": { "code": 2 } }
  }
}
```

### How the setting applies

When a folder gets a How careful setting, the gate merges that setting's Who does what, agent caps, rule levels and `lead` after the global `~/.claude/lean-gate.json` file and before the project's `.lean-gate.json`. A project file may still raise rules and tune Who does what, but it cannot set `lead`, `modes`, `default_mode` or `folder_modes`. While a setting is in force, the panel's `Model routing` section says so and points at `lean-gate mode edit`, since the setting's Who does what wins over the global `routing`.

The session prompt states how careful the folder is and why (`How careful: <name> (<why>); work may go to helpers outside Claude: <scope>.`, where `<why>` is `chosen by git remote`, `chosen by folder` or `the default: this folder has no setting of its own`). It then prints the lead line (when `lead` is not empty), one `<role>: <hint>` line for each configured hint, and any problem as `How careful problem (tell the person): <problem>.` A value of `outside` adds a line telling Claude to write a brief that names each file on an `@file` line and run `lean-gate delegate run <brief> <output> <kind>`, and the `opencode-routed-work` rule refuses a Claude agent for that work. Since 3.0.2 all of these lines, the Who does what table, the memory and lesson lines and the workflow text come as one short block (`lean-gate`), the same every turn while the folder and its setting stay, so it stays cached; a per-task `route` is a separate line (`Who does what for this task: ...`).

### The lead session

The session you work in is the lead session. It decides, delegates, writes briefs and checks every answer. When a How careful setting sets `lead` to a `model:effort` (such as `opus:xhigh` or `opus:max`; the effort is required), the `lead-only` rule (Stop me) refuses any `Agent` call whose model and effort equal the lead's, compared without case, so the lead is the only session at that level. It is checked before the other agent rules, so its message names the setting. The lead's model and effort for each kind of work are defaults, not caps: the lead may pick another level for one agent and says why in the brief. Setting `lead` to `""` turns this off. When a setting's `plan` value equals its `lead` (as in `Quality`, where both are `opus:max`), planning cannot be spawned as a subagent at that level and stays with the lead.

### Outside delegation scope in practice

`lean-gate delegate run <brief> <output> <kind>` reads how careful the current folder is before running an outside model:

- `off` refuses every run, bands included, and exits with code `3`.
- `read` allows only the `read` kind and refuses `code` and `review`; the `free` and `go` bands still run.
- `local` uses only local models (`lean-gate scan chain <kind> --local`), refuses a named model that is not local, and refuses the `free` and `go` bands.
- `on` allows all approved outside models and kinds (`read`, `code`, `review`).

When a folder has no How careful setting, or node or the built core is missing, outside delegation works as in 2.x (scope `on`).

### Commands

| Command | Effect |
| --- | --- |
| `lean-gate mode` or `lean-gate mode show [folder]` | Show how careful the folder is (the active setting), how it was chosen, git remote, scope, lead, who does what, caps, hints and any problems. |
| `lean-gate mode scope [folder]` | Print only the folder's outside delegation scope (`on`, `read`, `local`, `off`, or `on` when there is no How careful setting). |
| `lean-gate mode list` | List every preset and each valid setting of your own with its kind (`preset`, `preset, edited`, `own`), scope, lead, the five Who does what values and the `[default]` marker. |
| `lean-gate mode use <name> --default \| --here \| --path <folder> \| --remote [<url>]` | Set `default_mode` or map the current folder, a path or a git remote to `<name>` in `folder_modes`. |
| `lean-gate mode forget --default \| --here \| --path <folder> \| --remote [<url>]` | Remove `default_mode` or the matching path or remote entry from `folder_modes`. |
| `lean-gate mode edit <name> <key>=<value>...` | Edit a preset, or make or change a setting of your own (`scope=`, `lead=`, `<role>=`, `cap.<role>=`, `hint.<role>=`, `rule.<id>=`). |
| `lean-gate mode reset <name>` | Restore an edited preset to its shipped values or delete an unused setting of your own from `modes`. |

## Machine scan and delegation

`lean-gate scan` finds the AI tools and toolchains installed on this machine, scores their models and writes the result to `~/.claude/lean-gate/machine.json`. That file is local to this machine and is never synced. When you run `lean-gate scan` again, it updates the found tools, models, signature and proposal while keeping your existing approved list (`approved`), `prefer` picks, try-out results (`trials`) and `confirmedTools`. If the set of found tools or models changed since the last scan, the signature changes and `lean-gate scan` announces that you should look at the proposal again.

### The catalog

AI tools and toolchains live together in one list in `catalog/catalog.json`. Each entry is a JSON object with `name`, `kind` (such as `provider`, `language`, `package-manager`, `server`, `container`, `editor` or `cli`), `commands`, `folders` (`~` expands to your home directory and `*` matches within one path segment), `version` (the arguments passed to read a version string) and optional `drivable` and `note` fields.

You can add your own entries by placing JSON files in `~/.claude/lean-gate/tools/`. An entry with the same `name` as a shipped entry replaces the shipped one. Some tools are detected for awareness even when they cannot run headless tasks: `antigravity` has `drivable: false`, so the scan reports it as `(found, not drivable)` and never delegates work to it.

### Bands and pay-per-token

Every discovered model sits in one of four bands, from cheapest to most expensive: `local`, `free`, `subscription` and `pay`. Models in the `pay` band are pay-per-token (or have an unknown way of signing in) and are never delegated to. Sign-in files are inspected only for how they sign in, and their contents are never printed.

The band of each tool's models is decided as follows:
- `lmstudio` and `ollama`: always `local`. LM Studio models come from `lms ls --json`, Ollama models from `ollama list`. LM Studio has no one-shot prompt command yet, so its models are listed but skipped when a run tries them.
- `opencode`: models come from `opencode models`. Services listed in `disabled_providers` in `~/.config/opencode/opencode.json` are left out. Models matching `opencode/*-free` are `free`. Models under `opencode-go/*` are `subscription` when the `opencode_go` key is active, and `pay` otherwise. Services configured in `~/.config/opencode/opencode.json` with a local base URL (such as a local Ollama or LM Studio server) are `local`. All other OpenCode models are `pay`.
- `gemini`: reads `~/.gemini/settings.json`. The `oauth-personal` sign-in is `free`; an API key or an unknown sign-in is `pay`.
- `codex`: reads `~/.codex/auth.json`. A `chatgpt` sign-in is `subscription`; an API key or unknown auth is `pay`.

### Ranking, proposal and approval

Models are ranked separately for three kinds of work: `read`, `code` and `review`. Ranking sorts usable models by band first (`local`, then `free`, then `subscription`), then by their score in `catalog/skills.json`, and then by model ID. In `catalog/skills.json`, each row has a `match` glob (`*` matches any characters) and scores for `read`, `code` and `review`. The first matching row wins (defaulting to `5` if a field is omitted). Any model in the `pay` band or with a score under `3` for that kind of work is left out.

From those rankings, `lean-gate scan` builds a `proposal` naming the top model for `read`, `code` and `review`. The owner approves models once per machine:
- `lean-gate scan approve --proposal` approves every model in the proposal and sets `prefer` to match the proposal.
- `lean-gate scan approve <id>...` adds one or more found, non-pay models to the `approved` list.
- `lean-gate scan approve --for <read|code|review> <id>` approves `<id>` and sets it as the preferred model (`prefer`) for that kind of work.
- `lean-gate scan revoke <id>` removes `<id>` from `approved` and clears it from any `prefer` slot.

### The approved list and try-outs

The approved list is the only list of models a delegated run may use (`allowlist` in the older wording). It is in force as soon as `~/.claude/lean-gate/machine.json` exists: from then on every delegated run, with a kind of work or with the `free` or `go` band, uses only a model that was found by the last scan, is not in the `pay` band, is approved and passed its try-out. A model that fails a check is skipped with the reason on stderr. Before the first scan, `delegate run` with a kind of work exits `3`, and the `free` and `go` bands work as in 2.x. A malformed `machine.json` counts as empty, so nothing is approved. `lean-gate scan approved <id>` exits `0` only for an approved model.

Run `lean-gate delegate trial <model>` to try out an approved model (it refuses one that is not approved). The try-out sends a short brief asking for one line of JSON with three machine-checked keys (`sum` equal to `395` for `17 * 23 + 4`, `word` equal to `"etag"` for `gate` backwards, and `list` equal to `[1,2,3]`) and records `pass` or `fail` with the date in `~/.claude/lean-gate/machine.json`.

When work is delegated for `read`, `code` or `review`, `lean-gate delegate run <brief> <output> <read|code|review>` builds the fallback chain: the `prefer` model for that kind of work first (if runnable), followed by the remaining runnable models in rank order. A model named after the kind (`delegate run <brief> <output> code <model>`) is tried first when it can run. OpenCode models run through the OpenCode CLI, `gemini/default` through `gemini -p`, `codex/default` through `codex exec --sandbox read-only`, and Ollama models through `ollama run` with the copied files pasted after the brief. If every model in the chain fails or none is runnable, the command exits with code `3` so the main model does the work itself.

### Toolchains and versions

Tools found by the scan that are not AI tools (such as `php`, `node`, `python`, `composer`, `npm`, `mysql`, `git`, `gh` and `wp-cli`) are not added to the session `PATH` automatically. Confirm the ones you want with `lean-gate scan tools confirm <name>...` or `lean-gate scan tools confirm all`. The session-start hook calls `lean-gate scan env`, which prints an `export PATH="..."` line containing the de-duplicated POSIX directories of your `confirmedTools` so every session shell can run them.

When a project installs or tests against multiple versions of `php` or `node`, `lean-gate scan versions [project dir]` reads the minimum required version from `composer.json` (`require.php`), `package.json` (`engines.node`), `.nvmrc`, `.tool-versions` and the `Requires PHP:` header in the project's top-level `*.php` files. Among the installed binaries found by the scan, it picks the lowest version that satisfies the minimum requirement to run tests (`tests`), and the newest installed version to run static tools (`tools`).

### Sandboxed runs

Every delegated run, try-outs included, gets its own temporary folder, and the model is started there. `delegate run` calls `lean-gate scan sandbox <brief file> <project dir> <sandbox dir>`, which creates a fresh sandbox directory, copies the brief into it as `brief.md` and scans the brief for `@file <path>` lines (each relative to the project directory). Each allowed file is copied to the same relative path inside the sandbox so the outside model works on copies. A brief must name every file the model needs with an `@file` line: nothing else is copied. Secret files are refused under every Windows alias (a trailing dot or space, `::$DATA`, a short 8.3 name, checked on the real name), and so are `.git/`, `.ssh/`, `.htpasswd`, `.docker/config.json` and `.mcp.json`. The folder is removed after the run.

The brief file goes through the same checks as an `@file` path (4.0 review fix), by its real place, so a link cannot hide where it leads: it must lie inside the project (a job's `docs/jobs/<job>/.brief.md` does), or be a scratch brief inside the system temp folder (`TMPDIR`, else the system's) or below `<drive>:/Claude Sessions/.claude-tmp/`, where the lead writes the briefs it sends out; and it is never a secret file, wherever it lies (`.env`, a key, `id_rsa`, anything in `.git/` or `.ssh/`). Otherwise the sandbox is not made: `refused (the brief is a secret file, or lies outside the project and the temp folders): <path>` on stderr, `delegate run` says `no sandbox ... do the work here` and exits `3`, and no helper starts. The brief is found as `delegate run` is given it: an absolute path as it stands, a relative one from the folder the command runs in.

The sandbox keeps the project out of the model's working folder; it is not an operating system jail, so a model whose own tools read absolute paths is held back only by its CLI's permissions: a claude helper has Claude Code's own working-folder limit (nothing is pre-approved outside its folder, and a settings key refuses reads there even where your own permission rules would allow them; see Claude Code as a helper), and OpenCode asks first unless `opencode_auto` is true.

Any path that tries to leave the project (using `..` segments, resolving outside the project root, or a link whose real target is outside it or secret) or matches the secret deny list is refused and skipped, with `refused (secret or outside the project): <path>` on stderr. The one exception, since 4.0 (D50), is shared data: a path `_lean/shared/<folder>/<file>` is read from the vault root (the nearest folder above the project, or the project itself, holding `_lean/`) when the project is registered and its `AGENTS.md` lists `<folder>` under `shared:`, after the same deny list and a real-place check inside `_lean/shared/<a listed folder>/`; an unlisted folder prints `refused (shared data this project does not list, or no _lean folder above it): <path>`. A project counts as registered only when its folder is an exact entry of `lean-projects.json` (the case and the slashes do not matter; a folder inside a registered one is not registered), because `AGENTS.md` is a file of the project and a cloned repo could list the owner's shared folders in its own; for any other project every shared path prints `refused (shared data needs a registered project): <path>`. A path that reaches shared data in the project another way (a link, a Windows spelling of the same folder) must pass the same list. See [Jobs as folders](#jobs-as-folders-40). The refused secret patterns are:
- `.env` and `.env.*` files
- `wp-config.php`
- Any file whose name contains `ACCESS`
- Key, certificate and keystore files ending in `.pem`, `.key`, `.p12`, `.pfx`, `.kdbx`, `.keystore` or `.jks`
- SSH keys named `id_rsa`, `id_dsa`, `id_ecdsa` or `id_ed25519` (and their `.pub` files)
- Files named `credentials`, `secret` or `secrets` (with any letter extension or none)
- `.git-credentials`, `.npmrc`, `.pypirc` and `.netrc`
- `auth.json` and `lean-gate.json`

**Starting a helper (4.0 P8 batch 5).** The delegate starts a helper with `spawn` and the argument list `lean-gate runner spec` gives, in the sandbox folder, with `shell: false`, so no shell reads the brief, a model id or a file name. The program is a full path, or a bare name found in the PATH folders only: never in the sandbox, which Windows would look in first and which holds copies of project files; a relative path is no program. On Windows only a real program starts (`.exe` or `.com`): a helper that is a `.cmd` or `.bat` file or a script needs a shell, so lean-gate says `cannot start <name>` and goes on to the next model (the shell version ran the extensionless script npm leaves beside a `.cmd`). The helper's stdin is `/dev/null` (`file` adapters), `brief.md` (`stdin`) or the brief followed by every copied file under a `--- file: <path> ---` line, in byte order (`inline`). Its exit code does not count, as before: an answer is a byte in the answer file that is not white space. The answer file is emptied before the helper starts (an `out-file` adapter, which writes the answer file itself as Codex does, finds it as it was); when it cannot be written, the helper is not started, since its answer would be lost. A helper that runs 30 minutes is stopped and counts as no answer (the claude and http helpers stop themselves at 15 and 10 minutes). Afterwards the sandbox folder is removed. Only a folder named `lean-gate-run.<six characters>` or `lean-gate-trial.<six characters>` directly in the temp folder (`TMPDIR`, else the system's) is ever removed, and a folder of that kind older than an hour, left by a run that was stopped, goes with the next run; a link there is never followed.

### Commands

| Command | Description |
| --- | --- |
| `lean-gate scan` | Scan for AI tools, models and other tools, update `~/.claude/lean-gate/machine.json` and print the report and proposal. |
| `lean-gate scan status` | Print the last scan report, `prefer` picks and `confirmedTools` from `~/.claude/lean-gate/machine.json` without scanning. |
| `lean-gate scan approve --proposal` | Approve every model in the current proposal and set `prefer` for `read`, `code` and `review` to match. |
| `lean-gate scan approve <id>...` | Add one or more found, non-pay models to the `approved` list. |
| `lean-gate scan approve --for <read\|code\|review> <id>` | Approve `<id>` and set it as the preferred model (`prefer`) for that kind of work. |
| `lean-gate scan approved <id>` | Exit `0` when `<id>` is approved, else `1`. |
| `lean-gate scan revoke <id>` | Remove `<id>` from `approved` and clear it from any `prefer` slot. |
| `lean-gate scan tools confirm <name>... \| all` | Confirm found tools that are not AI tools (or `all` of them) so `scan env` adds their folders to `PATH`. |
| `lean-gate scan model <id>` | Print the model's tool and band (tab-separated) for a found model, or exit `1` if missing or pay-per-token. |
| `lean-gate scan can-run <id>` | Print the model's tool and exit `0` if it is runnable, or print the reason on stderr and exit `4`. |
| `lean-gate scan chain <read\|code\|review>` | Print runnable models for that kind of work as the tool and the model id (tab-separated), preferred first, then by rank. |
| `lean-gate scan trial-brief` | Print the one-line-JSON try-out prompt sent to verify a model. |
| `lean-gate scan trial-record <id> <answer file>` | Check `<answer file>` against the try-out answers, record `pass` (exit `0`) or `fail` (exit `5`) in `machine.json`. |
| `lean-gate scan sandbox <brief file> <project dir> <sandbox dir>` | Copy `<brief file>` as `brief.md` and every allowed `@file <path>` into `<sandbox dir>`, refusing secrets and outside paths. The brief is judged the same way: inside the project, or a scratch brief in the temp folder or `<drive>:/Claude Sessions/.claude-tmp/`, and never a secret. |
| `lean-gate scan env` | Print `export PATH="...:$PATH"` with POSIX directories for all `confirmedTools` for the session-start hook. |
| `lean-gate scan versions [project dir]` | Print the required minimum and picked `tests` (lowest matching) and `tools` (newest) binary paths for `php` and `node`. |
| `lean-gate delegate trial <model>` | Run the machine-checked JSON try-out against `<model>` and record `pass` or `fail` in `~/.claude/lean-gate/machine.json`. |
| `lean-gate delegate run <brief> <output> <read\|code\|review> [model]` | Run `<brief>` in a sandbox through the runnable chain (the named model, the preferred one, then by rank), or exit `3` so the main model does the work. |

### Helpers: adapters as data (4.0)

A helper is a tool plus a model. How lean-gate drives each tool is data (HD1), not code: `lean-gate runner list` shows the adapters. Built in: `opencode` (`run --model <model> --format json --file brief.md`, with `--auto` only when the global `opencode_auto` is true), `gemini` (`-p`, the brief on stdin), `codex` (`exec --sandbox read-only`, the answer written to the output file) and `ollama` (`run <model>`, with the brief and then every copied file pasted into the prompt, since it has no file tools). These are the same command lines 3.0.4 ran.

The owner can add or replace an adapter in `~/.claude/lean-gate/runners.json` (read from the global folder only, never from a project, so a cloned repo cannot name a program). Each entry is named in lower case and has:

| Field | Meaning |
|---|---|
| `command` | the program: a name on the PATH or a full path; `{opencode_cli}` is the global or scanned OpenCode |
| `run` | the arguments as a list of one-line strings, never a shell string; placeholders `{model}`, `{model_bare}` (without its `tool/` prefix), `{out}` and `{auto}` |
| `input` | `file` (the brief is `brief.md` in the job folder), `stdin` (piped in) or `inline` (the brief and the copied files piped in) |
| `output` | `text` (what it prints is the answer), `opencode-json` (OpenCode's JSON events) or `out-file` (it writes `{out}` itself) |

**Claude Code on another backend (4.0 D51).** When Claude Code itself runs on a model outside Claude (for example `ollama launch claude`, or `ANTHROPIC_BASE_URL` pointing at a proxy), the gate notices it from `ANTHROPIC_BASE_URL` (any host other than `anthropic.com`) or from a model id that names no Claude model. In such a session the Claude-only rules are off: `no-haiku-coding`, `agent-needs-model-effort`, `lead-only`, the per-kind agent caps and the handing of work to helpers, and the prompt block says to do the work in the session instead of the Who does what list. Every other rule (tests, reviews, owner-only files, no deleting, the total agent cap) stays on.

An `http` helper (HD3) drives any OpenAI-compatible server: `{"type": "http", "url": "http://localhost:1234/v1", "key_env": "MY_KEY", "local": true}`. lean-gate sends the brief and the copied files as one message to `<url>/chat/completions` and writes the reply as the answer (`lean-gate runner http <name> <model>`, which reads the prompt from stdin). The key, when the server needs one, comes from the environment variable `key_env` names, never from the file; with it unset the run stops and says so. Built in: `lmstudio` (`http://localhost:1234/v1`, local; LM Studio's app must be open) and `omniroute` (`http://localhost:20128/v1`, key from `OMNIROUTE_API_KEY`, not local). `lean-gate scan` lists each http helper's models from `GET <url>/models` as `<helper>/<model>` (the key goes to the process that makes the request in its environment, never on its command line, which every process list shows); a helper counts as local only when `local` is true and its URL is `localhost`, `127.0.0.1` or `[::1]`, so the `local` scope never admits a remote server, and a helper that is not local is pay-per-token until the owner approves its models.

**Claude Code as a helper (HP3).** A `claude` helper runs Claude Code itself headless in the job folder (`lean-gate runner claude <helper> <model> <kind>`, which reads the brief on stdin). Ids: `claude/<model>` runs on your own Claude login; `claude@<profile>/<model>` runs Claude Code on another server. Built-in profiles: `claude@ollama` (`http://localhost:11434`, local for a model on this machine, not for an Ollama `...cloud` model) and `claude@omniroute` (`http://localhost:20128`, key from `OMNIROUTE_API_KEY`, not local). Your own profiles go in `runners.json` as `"claude@<name>": {"type": "claude", "base_url": "http://...", "key_env": "MY_KEY"}` (or `"token"` for a key that is no secret, as Ollama's; `"local": true` only for a localhost server). Every claude run is read-only, whatever the kind of work: only Read, Grep and Glob; Edit, Write, Bash, PowerShell, the web tools and Agent are switched off, so a helper starts no agent and no session (D52) and cannot write anywhere (checked 2026-12-17: with edits allowed, a headless run changed a file outside its folder, so edits are never allowed). It reads only inside its own folder (4.0 review fix): nothing is passed to `--allowedTools`, because a bare `Read` there pre-approves every path on the disk and so removes Claude Code's own working-folder limit (a Read, Grep or Glob inside the folder needs no approval, and one outside is refused, since a headless run cannot be asked), and the settings the run is given carry `permissions.blockReadsOutsideWorkingDirectories`, which keeps that refusal even where your own permission rules would allow a read elsewhere (Claude Code 2.1.257 or later; folders you list in `additionalDirectories` in your own settings count as working folders for it). Code comes back as text, as from every helper. lean-gate's own hooks, ponytail, MCP servers and slash commands are off inside it, and no session is saved. A profile also runs with `--bare` (no hooks, plugins or CLAUDE.md) and points every model alias at the one model, and a run on your login drops any `ANTHROPIC_BASE_URL` or model override it inherited, so a parent session on another backend never redirects it. `lean-gate scan` lists `claude/haiku`, `claude/sonnet` and `claude/opus` (`pay` band: never picked by the chain on its own, only when named and approved) and `claude@ollama/<model>` for each Ollama model (local, or free for a cloud model). On Windows the helper runs `claude.exe` (the native install).

**OpenCode runs are suspended (4.0 D53).** Tested 2026-12-17 with OpenCode 2.6.1:
- a delegated `opencode run` ran a shell command, wrote files and started a subagent;
- a deny-all permission set passed through `OPENCODE_CONFIG_CONTENT` changed nothing (the run attaches to the desktop app's server);
- the `plan` agent refused the writes but still started the subagent.

So the chain skips OpenCode, and a `free`, `go` or default run that only OpenCode could serve stops with `lean-gate: OpenCode runs are suspended (4.0 D53: ...)` and exit 3. The same DeepSeek models still run through `ollama/...` (no tools at all) or `claude@ollama/...` (read-only). To allow OpenCode anyway, the owner sets `"opencode_unconfined": true` in `~/.claude/lean-gate.json`; runs then use OpenCode's `plan` agent.

**The project file says whether (HD5).** `.lean-project` takes `delegate=on|off` and optional `prefer.read=`, `prefer.code=` and `prefer.review=`, each a comma-separated list of at most 5 model ids (`runner/model` or `runner@profile/model`, for example `prefer.code=claude@ollama/qwen3:8b,ollama/qwen3:8b`). Old files keep working: `runner=opencode` reads as `delegate=on`, `runner=none` as `delegate=off`, and `delegate=` wins when both are there. A kind run (`read`, `code`, `review`) in a folder set to off stops with `lean-gate: delegation is off for this project (.lean-project): do the work here` (exit 3); a folder with no choice still runs the machine chain, as in 3.0. The order of models tried is: the model named for the run, then the project's `prefer.<kind>` list, then the machine chain; each must be approved, tried out and, in a local-only folder, local. An id that is not a model id, or one past the fifth, is named on stderr and skipped; `delegate set prefer.<kind> <ids>` refuses the whole value then. `delegate set delegate on|off` saves the choice, and `delegate set runner <value>` still works and says how 4.0 reads it. `delegate config` adds `delegation: on|off (from delegate=... | runner=... | no choice)` and the prefer lines.

An entry missing a field, or with a line break in a value, is skipped and named (`runners.json: <name> skipped ...`); a file that is not a JSON object leaves only the built-in adapters. The run itself keeps the 3.0 sandbox, the approved list and the try-out (see above). Probed on 2026-12-17 (`docs/PLAN-4.0.md`, "HP0 results"): Claude Code and an Ollama-backed Claude Code run headless; LM Studio needs its app open; omniroute needs its key; Antigravity and Hermes have no headless mode here; ACP does not keep the file limits.

## Delegation cards, accept, fix or redo, and lessons

### Board format and 3.0 verbs

The shared task board lives at `$LEAN_BOARD`, or `docs/BOARD.md` in the main checkout (shared by every worktree of a repo), or `docs/BOARD.md` in the current folder. It is an append-only markdown log. Each entry is one line with five fields separated by ` | `:

`- YYYY-MM-DD HH:MM | <who> | <verb> | <card> | <text>`

The 2.x verbs are `add`, `move` and `note`. Version 3.0 adds `run` (a delegated run) and `verdict`. Because the file is plain text, any model can append a line by hand, and `lean-gate` reads the same file. `lean-gate board` shows `run` and `verdict` lines alongside the notes.

### Cards for delegated runs

Every `lean-gate delegate run` that gets an answer creates its own card `D<n>`, numbered one above the highest `D` card on the board. It appends three lines for that card:

- `add` with the title `<kind or tier> run: <brief file name>`
- `move` to `doing`
- `run` with the run facts: `model <id>; kind <kind or tier>; brief <path>; output <path>; files <the @file paths or none>; tokens <n>`

A run that gets no answer (every model failed, exit 3) makes no card and records no lesson.

Two runs that end together take their card numbers one after the other (4.0 review fix): the number and the three lines are written while holding a lock file beside the board (`<board>.lock`, made with an exclusive open). A second run waits for it, a few milliseconds as a rule; a lock a minute old was left by a run that died and is taken over; where the board's folder takes no new file, the card is written without a lock, as it was before, and a line says so.

The card goes on the board of the folder `delegate run` starts in. Start it in the project, or set `LEAN_BOARD`, so the card lands where the gate looks. Cards and the accept, fix or redo need node (they read the board through the core, the same way the gate does); without node, `delegate run` makes no card and `board verdict` stops.

### Accept, fix or redo

Every run card needs an accept, fix or redo (its `verdict` is `accepted`, `fixed` or `redone`). Record it with:

`lean-gate board verdict <card> accepted|fixed|redone [why]`

The card must have a `run` line. The command appends `verdict | <card> | <verdict>: <why>` and moves the card to `done`. An `accepted` answer needs no reason. A `fixed` or `redone` answer requires a `why` of 8 or more characters, because that reason becomes a lesson.

Only the lead records an accept, fix or redo. If `LEAN_AS` is set to anything other than `lead`, `lean-gate board verdict` refuses.

### Waiting for accept, fix or redo

Open run cards (cards with a `run` line and no `verdict` line yet) hold the next step until the lead judges the work:

- `lean-gate delegate run` refuses to start (exit 4, naming the open cards) while any run card younger than 24 hours has no accept, fix or redo; older ones are named on stderr of `node core/cli.mjs board open` and do not hold it. Runs started together in one batch are fine, because cards are written when each run ends.
- The `verdict-before-next` rule (default Stop me) in the Claude Code gate stops `git commit` and `lean-gate delegate run` while the board has an open run card. At the end of a turn with an open card, it tells Claude to record the accept, fix or redo before reporting the work done.
- A run card whose `run` line is older than 24 hours (`STALE_RUN_HOURS` in `core/board.ts`) expires: it was left by an earlier session, so it holds nothing and is only noted (a reminder in the log and one toast). It can still be accepted, fixed or redone with `lean-gate board verdict`. A time that cannot be read counts as fresh.

### Lessons and model demotion

When you record a `fixed` or `redone` answer, its `why` is written under `## Entries` in the lessons file (`lean-gate lessons` prints its path) in this format:

`- YYYY-MM-DD | <project> | <kind>/<model> | <why>`

This is the same entry written by `lean-gate lesson "<why>" --project <project> --mode <kind>/<model>`.

When the same `why` is recorded a second time, it is promoted to "Local rules" at the top of the lessons file, and the run's model is automatically demoted for that kind of work (`lean-gate scan demote <kind> <model>`). Automatic demotion applies to the `read`, `code` and `review` kinds once the machine has been scanned. A demoted model runs last in its kind's fallback chain, even if preferred, and is not proposed while another model qualifies. Run `lean-gate scan status` to see active demotions, and `lean-gate scan demote <kind> <model> --undo` to lift one.

### Workflow card in `AGENTS.md`

The rules block generated by `lean-gate rules build` for `AGENTS.md` ends with a "Board and lessons" card. It lists the five-field board line format with its verbs and the accept, fix or redo lines, the four-field lesson line format, and the rule that only the lead records an accept, fix or redo, so models running without `lean-gate` can follow the same workflow by editing `docs/BOARD.md` and the lessons file directly.

### Commands

| Command | What it does |
| --- | --- |
| `lean-gate delegate run <brief> <output> <kind\|tier> [model]` | Runs a delegated task and logs a `D<n>` card when it gets an answer; exits 4 if an earlier run card has no accept, fix or redo yet, or 3 if every model fails. |
| `lean-gate board verdict <card> accepted\|fixed\|redone [why]` | Appends the accept, fix or redo for `<card>`, moves it to `done`, and logs a lesson when `fixed` or `redone` (requires an 8+ character `why`; lead only). |
| `lean-gate lesson "<text>" [--project <p>] [--mode <kind>/<model>]` | Records a lesson line; a second sighting promotes `<text>` to a local rule. |
| `lean-gate scan demote <kind> <model> [--undo]` | Demotes `<model>` to the end of `<kind>`'s chain, or lifts the demotion with `--undo`. |
| `lean-gate scan status` | Shows scan results and any demoted models per kind. |
| `lean-gate rules build` | Builds the rules block (including the board and lessons card) for `AGENTS.md`. |

## Jobs as folders (4.0)

A delegated job is a folder, so the owner can see what was asked, what the helper was given, what came back and whether it passed. It lives in the project at `docs/jobs/YYYY-MM-DD-short-name/`, named for the day it was made (D31), for example `docs/jobs/2026-12-17-fix-login/` (the project is the git top level, else the current folder):

| File | What it is |
| --- | --- |
| `CONTEXT.md` | The contract: frontmatter and four sections. |
| `output/` | What the helper answered: `answer.md`, and `answer-2.md` beside it after a redo. |
| `check.md` | First line `pass` or `fail: <why>`, then one `verdict:` line for each accept, fix or redo. |
| `.brief.md` | What was sent: the contract and one `@file` line per input. Written again at each run. |
| `check-1.md`, `check-2.md` | The check of an earlier run, kept when a new run starts. |

**The contract.** `lean-gate job new <short-name> [--kind read|code|review]` copies the nearest `_templates/brief/CONTEXT.md` (the project folder first, then each folder above it, but only a folder outside every git repo: a `_templates/` whose folder, or a folder above it, holds `.git` came with a clone and is never used, D22, so the workspace's above the repo counts and the repo's own does not; a built-in copy when there is none), fills `brief`, `project`, `kind` and `status: draft`, makes `output/` and prints the folder. The folder is the local date of that day, a dash and the short name; when that name is taken it becomes `2026-12-17-fix-login-2`, then `-3`, up to `-99` (the folder is claimed with a plain `mkdir`, so two jobs made at once never share a name, and a date in the name keeps parallel sessions and worktrees apart). A short name is lower-case letters, digits and dashes, 41 characters at most. A `<job>` on the command line is the whole folder name, or the name after the date (`fix-login`, or `fix-login-2` for the second of a day) when only one job has it; a name that two or more jobs have is refused with them listed, and a part of a name (`login`) is never taken for a job. The frontmatter keys are `brief`, `project`, `worker` (free text), `kind` (`read`, `code` or `review`, default `code`: the kind of work the delegate runs), `status` (`draft`, `running`, `waiting`, `accepted`, `fixed`, `redone` or `failed`), `card` (the board card of the last run) and `why` (the reason of the last accept, fix or redo). The sections are `## Inputs`, `## Process`, `## Outputs` and `## Check`, each once.

**The desk (D9).** `## Inputs` is the list of what the helper may read, and nothing else reaches it. Each list item holds one backticked path, after an optional label that starts with `Working` or `Reference` and ends with a colon: ``- Working (this job): `docs/a.md` ``. The path is relative to the project, or absolute but inside it. These are refused: a `..` segment, a path outside the project, a colon, the names `.env`, `*.pem`, `*.key`, `id_rsa*` and `credentials*`, anything the sandbox refuses (see [Sandboxed runs](#sandboxed-runs)), a path still written as the template's `<exact path>`, and a list item that is not one backticked path (so "do not read `x`" can never put x on the desk). A list inside a code fence or an HTML comment, or under another heading, is not read. At most 50 files; each must be a plain file with something in it whose real place, through any link, is still inside the project. A line anywhere in the contract that starts with `@file` is refused, because the sandbox copies every such line. The one path that is not read from the project is shared data, next.

**Shared data (D50).** `_lean/shared/<name>/` in the vault (the nearest folder above the project, or the project itself, that holds `_lean/`) keeps files more than one project reads: price lists, brand, client facts. A project names the folders it uses in the leading frontmatter of its own `AGENTS.md`, as `shared: [alpha, beta]` or a dash list (a folder name is lower-case letters, digits and dashes). An Inputs item such as ``- `_lean/shared/alpha/prices.md` `` is then read from the vault root, and goes on the desk only when `alpha` is listed (the case of the name does not matter) and the project is registered: its folder is an exact entry of `lean-projects.json` (`lean-gate project setup` makes it; a folder inside a registered one is not registered). The list is a file of the project, so without that a cloned repo could list the owner's folders in its own `AGENTS.md`; an unregistered project gets no shared data, and the run fails with `fail: _lean/shared/alpha/prices.md is shared data and shared data needs a registered project (lean-gate project setup)` in `check.md`. The file is judged by its real place, so a link inside `alpha` cannot lead into an unlisted folder or out of `_lean/shared/`. A path into an unlisted folder, or one that names only a folder, fails the run with the reason in `check.md` (`fail: _lean/shared/beta/costs.md is shared data and AGENTS.md does not list beta under shared:`). An absolute path and a `..` stay refused. The sandbox (`scan sandbox`, which `delegate run` uses) decides this for itself, whoever wrote the brief: it copies a `_lean/shared/` file, keeping that path inside the sandbox, only from a listed folder, after the deny list and the real-place check; and it refuses a path that reaches shared data another way (a link, a spelling Windows reads as the same folder), also when the project is the vault itself. Every other `@file` is checked as it was: a brief still cannot name a file outside the project.

**Stages (D48).** A project with `stages/NN_name/CONTEXT.md` folders (two digits, an underscore, a lower-case name) runs one stage at a time as a job: `lean-gate job stage <NN or name> [model]`. A stage is named by its number (`1` or `01`), its name (`alpha`) or its folder (`01_alpha`); a name two stages share is refused with both listed. The stage's `CONTEXT.md` says what it reads and what it hands on, and may say `kind: read`, `code` or `review` in its frontmatter (default `code`):

```
## Reads
- `docs/a.md`
- Reference: `_lean/shared/alpha/prices.md`

## Hands on
- `answer.md`
```

The Reads are read like an Inputs list (one backticked path per item, relative to the project, or shared data) and must also pass the stage's own check: no absolute path, no `..`, none empty or over 300 characters. `job stage` makes the job `<date>-stage-NN-name` whose Inputs are the stage's own `CONTEXT.md` (so the helper has its instructions), its Reads and, from the second stage on, every file of the newest run folder of the stage before (`stages/<before>/outputs/<date>-NN/`; the stage before is the one with the next lower number). The job's frontmatter says `stage: NN_name`. Nothing is made, and the command exits 3 with every reason, when the stage file is missing or has a refused Read, when the stage before has no accepted answer yet, or when something on the desk fails (a missing, empty or refused file, an unlisted shared folder); an unknown stage exits 1. Otherwise the job runs like `job run`, with the same exit codes. `job verdict <job> accepted` then copies the job's newest answer to a new run folder, `stages/NN_name/outputs/<date>-01/answer.md` (`-02` and on for the same day; the folder is claimed with `mkdir`), and prints `handed on: <path>`; when the stage folder is gone the accept is refused first, before the board hears of it. A `fixed` or `redone` answer hands nothing on: the file here is the helper's own, not what you mended.

**Run.** `lean-gate job run <job> [model]`:
1. It checks the contract and every input. Any problem writes `fail: <why>` as the first line of `check.md`, sets `status: failed`, prints the reason and exits 3, and nothing is sent. A job that is `waiting` for your accept, fix or redo exits 4.
2. It writes `.brief.md` (the contract, then `@file <path>` for each input and nothing else), takes the next output name by creating the empty file (`answer.md`, then `answer-2.md`), keeps an earlier `check.md` as `check-1.md` (so a new run starts with no check) and sets `status: running`.
3. It runs `lean-gate delegate run <job>/.brief.md <job>/output/answer.md <kind> [model]` from the project root. Everything the delegate does stays: the machine scan, approved and tried-out models, how careful the folder is, `.lean-project`, the sandbox, the board card. When the helper answers, the job is `waiting` and `card` holds the new card (`D<n>`). When it does not (exit 3, or 4 for an open card of another run), the job is a `draft` again, the empty output is removed and the delegate's exit code is returned.

A redo with another helper is another `job run` with a model id: its answer is `answer-2.md` beside the first.

**Accept, fix or redo.** `lean-gate job verdict <job> accepted|fixed|redone [why]` (`fixed` and `redone` need a why of 8 or more characters). It writes `check.md`: a first line that is `pass` or `fail:` stays (with what follows it); otherwise the first line is `pass`, or `fail: <why>` for `redone`. Then it adds `verdict: <word> <YYYY-MM-DD>[: why]`. The frontmatter gets `status` and `why`. When the job has a `card`, the board takes the accept, fix or redo first (`lean-gate board verdict <card> <word> [why]`, lead only; `fixed` and `redone` also become lessons) and the job changes only if the board took it, so the two agree. A job that failed its check ("a fail stops it"), one that is running and one with no output are refused.

**Other commands.** `lean-gate job list` prints one line per job, oldest first, `<folder name>  status  kind  inputs:N  outputs:N  check:pass|fail|none` (an output counts when it holds something; the check is read from the first line of `check.md`; a job folder with no readable contract shows `?` for status, kind and inputs). `lean-gate job check <job>` prints that first line, or `none`. `job brief` and `job set` are the two steps `job run` uses; `job set <job> status=<s> card=<D<n>> why=<text>` is also the way out when a job is stuck as `running` or holds a card that is not on this board (`card=` empties it). A run that is stopped by Ctrl+C leaves the job `running`; running it again is allowed.

The shared folders a project lists show on its card (`lean-gate project status`, see [The project card](#the-project-card-40)); the list itself is still written in `AGENTS.md` by hand.

**Archive (D31).** `lean-gate job archive [--days 30] [--apply]` moves the accepted jobs that are older than N days (default 30) from `docs/jobs/` to `archive/jobs/` in the project, under the same folder name. A job's age is read from the date in its folder name, in days, so a job exactly 30 days old stays and one 31 days old goes; only a job whose `CONTEXT.md` says `status: accepted` moves. Failed, draft, waiting, running, fixed and redone jobs stay however old they are, and so does a folder that is not named like a job, has no readable `CONTEXT.md` or is a link. Without `--apply` it is a dry run: it names each job and where it would go and changes nothing. A name already taken in `archive/jobs/` gets `-2` (then `-3` and on), and names the new place in its output. The move is one rename of the folder, never a copy and a delete: a folder that cannot be renamed (a program holds it open, or the archive is on another disk) stays where it is, is named with the reason, and the command exits 1 after the rest have moved. `archive` and `archive/jobs` must be plain folders; a link there is refused. `--days` takes a whole number.

## The Obsidian plugin (4.0)

The vault is the control room. The plugin in `obsidian/` is a desktop-only Obsidian community plugin with six panes for lean-gate itself: Projects, Now, Running, Inspector, Providers and Health. The chat and the session list are two more panes, described under [Chat in Obsidian](#chat-in-obsidian-40). The six panes change nothing by themselves. Every pane runs the `lean-gate` command and shows what it printed, and the choices that are the owner's (Accept, Fix, Redo and Run, and a Health Fix after a window asks) are buttons the owner presses. It never edits lean-gate's own settings files (`lean-gate.json`, `lean-projects.json`, `machine.json`, `runners.json` and `_lean/`) and the six panes keep no key and no password. What they save is two paths (see Settings below), in `<vault>/.obsidian/plugins/lean-gate/data.json`; the chat keeps its own settings and data in the same file, and its API keys in Obsidian's secret storage, never in the vault. It needs a lean-gate that has the `job` commands and `health --json` (4.0): an older copy answers with its help text, which the panes show under Could not look at (the Health pane shows it as its answer).

### Install and build

Copy `obsidian/main.js`, `obsidian/manifest.json` and `obsidian/styles.css` into `<vault>/.obsidian/plugins/lean-gate/`, then switch lean-gate on under Settings, Community plugins. `main.js` is built from `obsidian/main.ts` (esbuild, as in Obsidian's sample plugin, not minified) and kept in the repo the way `core/dist` is, so using the plugin needs no build. To change it, run these in `obsidian/`: `npm install` once, then `npm run build` (type check, then the bundle), `npm run lint` (ESLint with the security rules) and `npm test` (`run.io.ts`: the tests of `obsidian/run.ts`, which start real processes and a server, and the Health tests, which run the real `bin/lean-gate` against a scratch Claude home; `chat.io.ts`: the chat engine, with a small agent made for the test and one short real chat each with Claude Code and OpenCode, see [Chat in Obsidian](#chat-in-obsidian-40); all of them run under plain node). `npm install` also brings the protocol library of the chat (`@agentclientprotocol/sdk` and `zod`), which `main.js` carries inside it. The tests of the parts that need no Obsidian are the `obsidian/*.test.ts` files, run by `claude plugin test .` with the rest. The root `tsconfig.json` only reads `hooks/`, `types/` and `tests/`, so `obsidian/` is outside the root type check and has its own.

### Settings

Under Settings, lean-gate:

| Setting | What it is |
|---|---|
| Where lean-gate is | The lean-gate file `bin/lean-gate`, or the lean-gate folder that holds it. Empty means the copy Claude Code keeps at `<.claude folder>/plugins/marketplaces/lean-gate/bin/lean-gate` (`CLAUDE_CONFIG_DIR` moves the `.claude` folder). |
| Git Bash | The `bash.exe` that runs it on Windows. Empty means Git for Windows in its usual places (`CLAUDE_CODE_GIT_BASH_PATH` first). The Linux subsystem's `bash.exe` in System32 is never used: it sees other paths. |
| Check now | Runs `lean-gate runner list` and says how many helpers answered. Nothing is changed. |

### How the command is started

`lean-gate` is a bash script, so the plugin starts Git Bash with the script as its first argument and the command's own arguments after it, through Node's `execFile`: a program and a list, never a shell string and never a `.cmd` file (Node refuses those). The folder it runs in is the project's folder in the vault, so `lean-gate` finds that project's `docs/jobs/` and board. Every name that goes into the list is checked first: a job is a folder named like `2026-12-17-fix-login`, a helper is `tool/model` or `tool@profile/model`, a project is a full folder path, a Health finding is an id like `skills-everywhere` (lower-case letters, digits and dashes, as `core/health.ts` makes them). A name that starts with a dash, holds a space or a `..` is refused with a sentence, so a note can never become an option. What a command prints is read up to 1 MB. `job run` and a Health Fix may take 30 minutes and everything else one minute (the Health listing of a scratch Claude folder of 50,000 files took 0.9 seconds), then it is stopped, and nothing is ever typed into the command. The exit code is kept (the Health pane tells the answers of a Fix apart by it); a command that could not start or was stopped has none.

### The panes

Each pane has a Refresh button and a line for messages that a screen reader announces. Buttons are dimmed while they work, so a second press does nothing, and every pane draws again when a button here has finished.

| Pane | What it shows | What it runs |
|---|---|---|
| Projects | Each registered project (`lean-projects.json`) whose folder is in the open vault, and each folder of the vault that holds an `AGENTS.md` note, up to two folders deep (a folder whose name starts with `_` or `.` is not scanned for `AGENTS.md`; the vault's Excluded files are left out either way). The vault itself and projects outside it are not listed. With a lean-gate older than `lean-gate project list`, only the `AGENTS.md` folders are listed. For each: how careful lean-gate is there (Quick, Normal, Careful or Private for the presets `Lean`, `Balanced`, `Quality` and `Local`; a setting of your own keeps its name) and whether lean-gate knows the folder. A name opens its `AGENTS.md` when it has one. | `lean-gate project list` once, then `lean-gate project status --path <folder>`, four at a time, filling in as they answer. |
| Now | Jobs waiting for your answer, each with Open, Accept, Fix and Redo; jobs that failed their check (Open only: mend them, then run them again from the Inspector); and the notes whose first line is `<!-- needs-input -->` (D45), each named by its first heading, else its file name. Fix and Redo ask why in a window, 8 characters or more, since the reason becomes a lesson. | `lean-gate job list` in each project that has `docs/jobs/`; `lean-gate job verdict <job> accepted\|fixed\|redone [why]`. |
| Running | Jobs running now, and for each project with a `docs/BOARD.md` its recent delegated runs, newest first: card, helper, kind of work, brief, files read, tokens, and whether it was accepted, fixed or redone, or "Waiting for you". | `lean-gate job list`, `lean-gate board export`. |
| Inspector | For the open note, when it is a job's `CONTEXT.md`: its state, kind of work, check line, last reason, the files its Inputs list names (a blank still written as `<exact path>` is flagged), a helper picker with the approved helpers, Run this job, and Accept, Fix and Redo while the job waits. It follows the open note and draws again when a note of the job is saved. | `lean-gate scan status` (the picker), `lean-gate job run <job> [helper]`, the accept, fix or redo command. |
| Providers | Each helper from `lean-gate runner list`, in a sentence, with whether it is up and how it signs in. | `lean-gate runner list`, `lean-gate scan status`; a server on this PC gets one request. |
| Health | What `lean-gate health` found in the Claude folder (D17), each with its title, its lines and a Fix button; "Nothing to fix." when the list is empty. | `lean-gate health --json`; `lean-gate health fix <id>`, after a window says yes. |

Reading the Inputs list in the Inspector is only for showing it: `lean-gate` checks it strictly when the job runs, and a file that is not on the list is never sent. The Run button is dimmed while the job waits for your answer (the command refuses a run then). The helper picker lists only helpers that are approved; one that is approved but not tried out, or whose try-out failed, says so. Approving and trying out stay in the terminal (`lean-gate scan approve <helper>`, `lean-gate delegate trial <helper>`): they are the owner's.

### Providers: up, and how it signs in

A helper that is a server (LM Studio, omniroute, Claude Code on a profile) is asked with one request, and only when its address is `localhost`, `127.0.0.1` or `[::1]`: any answer, even a refusal, means it is running. A server anywhere else says "Not checked", and nothing is sent to it. A helper that is a program is looked for on the PATH, or, for OpenCode, in the last scan. The plugin never runs a login, never reads the value of a key and never writes one. Each helper shows its way in: its own tool's login, with the command to copy (`claude`, `ollama signin`, `codex login`, `gemini`, `opencode auth login`), or an API key held in an environment variable named in the helper's entry (for example `OMNIROUTE_API_KEY`), with whether Obsidian can see that variable. Set a variable in Windows and restart Obsidian to make it visible.

### Health: the Fix button

The pane runs `lean-gate health --json` in the vault folder and lists each finding in the order lean-gate gives: its title, its lines and a Fix button (the finding's title names the button for a screen reader). Refresh reads the list again. Under the list the pane says where backups and zips go (`<workspace>/backups` when the vault, or a folder above it, holds `_lean/`, else `~/.claude/lean-gate/backups`, see [Health and housekeeping](#health-and-housekeeping-40)). A finding whose id is not one `core/health.ts` makes, or whose Fix is not one of the three kinds (`run`, `owner`, `hand`), is left out and counted ("N findings left out"), never shown with a button. If lean-gate does not answer in that form (an older copy, a command that stopped), the pane shows what it said.

**Fix.** The button first opens a window that shows the finding, what the Fix will do (the finding's `fix` text) and that a backup is made first. The focus is on Cancel, so a stray Enter starts nothing; closing the window is a no. A Fix of kind `owner` or `hand` is never run by Health, so for those the window says that, that nothing is changed, and that a Fix Health does run makes a backup first. On Yes the plugin runs `lean-gate health fix <id>` once and puts its answer at the top of the pane, under a headline chosen by the exit code (the list under it is read again, whatever the answer):

| Exit | Headline | What follows |
|---|---|---|
| 0 | Done. | What the Fix printed: what it did, the backup, how to undo it. An exit 0 that printed nothing is not Done: lean-gate exits 0 without running when it finds no `node` (a note on stderr), and the pane then says the Fix printed nothing, so it did not run. |
| 1 | The Fix was refused or did not finish. | The message (a count that differs, a `settings.json` that is not JSON, another Fix running). Read it before trying again: a Fix that moves several files can stop part of the way. |
| 2 | lean-gate does not list this finding now. | The message. The list was old, or another Fix dealt with it. |
| 3 | Not run. Run this yourself in a terminal: | The command Health printed, in a box that can be selected, with a Copy button, and under it what Health said. A Fix that needs a choice, or would write one of the owner's files, prints no command: the pane says Health does not do it and shows what Health printed. |
| none, or any other | The Fix could not run, or was stopped. / The Fix stopped with exit code N. | Why: not found, longer than 30 minutes, more than 1 MB printed. |

Exit 3 is final: the plugin does not try again and does not run the command in any other way; the owner copies it into a terminal. `wp-standards-stale` always ends here, because its Fix is the owner's: its button shows `lean-gate standards update` (see [WordPress standards updates](#wordpress-standards-updates-40)). The command is read from what the Fix printed (the line under `This one is yours to run`), at most 2,000 characters, and is shown and copied, never run. The answer stays until Dismiss (or the next Fix) and is not lost when the list is read again. Only one Fix runs at a time; a second press says so and opens no window (lean-gate keeps a lock of its own as well). `lean-gate health housekeeping` has no button: it stays a terminal or scheduler command.

### Commands

In the command palette: Open Projects, Open Now, Open Running, Open Inspector, Open Providers, Open Health, and Run this job, which runs the job whose `CONTEXT.md` is open, with the helper picked in the Inspector (or the usual order). The ribbon icon opens Now. The chat adds the commands New chat, Open sessions and Ask about this note, and a second ribbon icon, for the chat (see [Chat in Obsidian](#chat-in-obsidian-40)).

### What it reads, and how much

- The vault's note list, from Obsidian, and `<vault>/.obsidian/app.json` for the Excluded files: plain names and paths with at most one `*` (such as `*-reference/`) are used; an entry written as a regular expression is ignored.
- Placeholders: the first 64 bytes of each note, at most 20,000 notes, 32 at a time, then the first 2 KB of each note that has the mark, for its title (at most 200 are listed). The mark is read as `core/placeholders.ts` reads it (a byte order mark, spaces and the case of the mark do not matter); `lean.test.ts` checks the two agree. Notes under `_templates/` are skipped: a template is copied and then filled in.
- A job's `CONTEXT.md` and `check.md`, only for the open job in the Inspector.
- Health: what `lean-gate health --json` prints (read as JSON, at most 500 findings, 20 lines of 500 characters for each, longer text cut) and, after a Fix, what it printed (the first 1,500 characters are shown). Nothing else of the Claude folder is read by the plugin.
- Everything from a note or from the command is shown as text, never as HTML.

### Not built yet (P5 as built)

- The typed commands `/job`, `/pass`, `/fail`, `/redo`, `/fresh` and `/health` in the chat (D6; the chat itself is built, see [Chat in Obsidian](#chat-in-obsidian-40)); sending permission requests into Now and the one-click approval of a Stop me action (D29, D30).
- The Running tree of a Claude Code session with its subagents (D5), and the usage bar (D38). Running shows jobs and board runs only; the chat pane has its own subagent cards and limit bars.
- The Rules and Skills panes (D34, D35), the project card forms and Rename, Move and Retire (D23, D24), and writing the Excluded files list (D25).
- A project folder that sits inside a bigger git repository: `lean-gate` looks for `docs/jobs/` at the repository's top, not in the folder, so the panes may show other jobs than the ones in the folder (shortcut noted in the code of `jobs()`).

## Chat in Obsidian (4.0)

The plugin has two more panes, Chat and Sessions, so that Obsidian can be used in place of the Claude desktop app on the computer. The chat is Claude Code itself: the plugin starts the `claude-agent-acp` adapter, which runs the installed native `claude.exe`, so a chat has the same login, skills, hooks, MCP servers, memory and lean-gate gate as a session in a terminal. It talks to the adapter in the Agent Client Protocol (ACP), the protocol the Agent Client plugin uses, so any other ACP agent (OpenCode, Codex, Gemini CLI and the others on Agent Client's list) can be switched on and chosen for a chat. Agent Client stays installed and is not changed; it is read once, when you press Import. The phone stays on the Claude app. The chat needs Obsidian 1.11.4 or later, because it keeps API keys in Obsidian's secret storage.

### What it needs

- The adapter on the PATH: `npm install -g @agentclientprotocol/claude-agent-acp`. Health says when it is older than the version the chat was built against (see below).
- The native `claude.exe`: found on the PATH, else in `~/.local/bin`. The setting Path to claude.exe overrides that. The adapter is told this path only when the file is there; otherwise it finds its own (for example a `claude` installed with npm).
- For OpenCode, `opencode` on the PATH (it is started as `opencode acp`). Another agent works the same way once its command is set.

### Chat agents and pools

The settings list nine chat agents. Claude Code and OpenCode are on; Codex, Gemini, Mistral Vibe, Kiro, Hermes, Pi and Grok are off until you switch them on. Each has a command, arguments (separated by spaces) and a switch. A chat starts the agent's command with an argument list, never through a shell, and ends it when the chat is closed; unloading the plugin ends them all.

Each chat is paid from one pool, and the header always says which one the next turn uses:

| Pool | What pays | Which agents have it |
|---|---|---|
| Account | The agent's own sign-in: the Claude plan, or OpenCode's own providers. | Every chat agent. |
| API key | The key set in the settings, paid per use from your credits. | Agents that read a key variable: Claude Code (`ANTHROPIC_API_KEY`), Codex, Gemini, Mistral Vibe and Grok each have their own. |

Nothing is paid by accident. An Account chat starts the agent, whichever it is, without any of the common provider key variables (`ANTHROPIC_API_KEY`, `ANTHROPIC_AUTH_TOKEN`, `OPENAI_API_KEY`, `CODEX_API_KEY`, `GEMINI_API_KEY`, `GOOGLE_API_KEY`, `MISTRAL_API_KEY`, `XAI_API_KEY`, `OPENROUTER_API_KEY`, `DEEPSEEK_API_KEY`, `GROQ_API_KEY`) and without the key variables of every agent in the settings, so a key set in Windows can never take over silently, also for an agent such as OpenCode that picks a provider from whatever key it finds. Each agent's own saved login (OpenCode's `auth.json`, for example) is left as it is. An API chat takes all of those out as well and sets only the agent's own key variable to the key you chose, so neither a token in Windows nor another provider's key can take its place. When Obsidian starts and one of those variables is set in Windows, a notice names them (names only, never values) and says that Account chats start without them. Switching the agent or the pool in the header starts a new session, and the conversation so far goes along as a short summary built from the text on the screen, with no model call.

**Import from Agent Client** copies the command, arguments and on/off switch of each of its agents. It never copies its keys or its environment. An agent that Agent Client knows under another id (for example `claude-code-acp`) updates the matching agent here, which keeps its name, key variables and pools; the others are added under their own id (an id such as `My Agent` is kept as it is, and is still there after Obsidian restarts). An agent whose id, command or arguments the settings cannot keep (an id over 64 characters or with a `|`, a command over 500 characters, more than 50 arguments or one over 500 characters) is skipped, and the message says how many were. Every agent id has a secret of its own: ids that differ only in case or punctuation never share a key.

### API keys and the daily limit

Under each agent that has an API pool, Set API key opens a window with a hidden field and puts the key in Obsidian's secret storage under `lean-gate-key-<agent>`. It is never written to `data.json`, never shown (the setting only says "key set" or "no key"), never logged and never put in a brief. Saving the field empty removes the key. Where Obsidian is older than 1.11.4 there is no secret storage, and the API pool is off and says why.

- **The first API chat.** Starting a chat on the API pool asks once: "Pay with the API key for ..." with what that key has cost today. A session you already said yes to does not ask again when it is resumed.
- **The daily limit.** Each agent can have a limit in USD for the API pool. Past it, every API turn is refused with a message until tomorrow or until you raise the limit, whoever sends it: your message, the open note timer, or going on after a limit. A turn already running is not cut off, because its price is known only when it ends, so one long turn can go past the limit. Account turns have no limit here.
- **When an account limit is reached.** The turn is not lost. The pane says so and lists where to go on: every enabled agent and pool that is not at its own limit or its daily limit, each with what it has cost today. The same agent resumes its session on the other pool; another agent gets the conversation as a short summary. The refused message is sent again there.

### Price lines and limit bars

Every turn shows its price under the answer: an Account turn as "on plan (API price $0.15)", an API turn as "$0.15 from credits". An agent that reports no price shows its tokens only; a price is never guessed. Each program an agent runs is counted from its own start, also for a session it resumes, so the first turn of a reopened session (from the list, or on the other pool after a limit) is counted in full, never as the difference to an older total. That the running total starts again with each program is measured for Claude Code only (0.148 USD after the first program, 0.0088 after the first turn of the next); for every other agent it is assumed. An agent whose total carries on across a resume is then counted too high for that first turn (it may hold the cost of the earlier programs too, which can use up the daily limit early), so its price line says "may over-count after a resume". When a running total goes down inside one program, the new total counts in full and the turns after it count from there. The header shows the session's total, and the Sessions pane shows today's total for each agent and pool. The totals are kept per day and agent in `data.json` for 60 days, and the daily limit counts them.

Where the agent reports its plan limits (Claude Code through the adapter does), two bars show the 5-hour and the 7-day window with a countdown to each reset, in the chat and in the Sessions pane. A reset time the agent did not give shows no countdown. The last limits an Account chat reported are kept in `data.json` with the time they were read, so the bars are there at once when Obsidian starts and are replaced as soon as fresh ones arrive (asked for right after a chat starts, then pushed by the agent after its turns). Once they are over 10 minutes old the bars say when they were read ("as of 14:05", and the day too when it was not today). They are the plan's limits: the chat shows them for the agent that reported them, only on the Account pool. An API chat shows what the key has cost today instead. A report with no bar in it leaves the last one as it was.

### Saving tokens

- **Resume, do not restart.** A session picked from the list is reopened with the agent's own load or resume, so its own prompt cache is the one in use. The adapter compacts a long idle chat shortly before its one-hour prompt cache runs out, so the next message writes a short summary instead of the whole context; the plugin starts no turn of its own to keep a cache warm.
- **A summary on a switch.** Changing the agent or the pool, or going on after a limit, sends a short summary of the conversation with the next message (at most 6,000 characters), built here with no model call.
- **Cached answers.** An answer to "Ask about this note" is kept and shown again, marked "cached answer" with an Ask again button, only when it is the exact same question (and selection) to the same chat agent about the same note, the note has not been saved since the question was asked, and the answer is under 24 hours old. Only the first question of a conversation is kept or answered from the cache, decided when it is sent, under the agent that answers it (after a limit, the agent you went on with; a reopened session or a message with a summary along is never kept): a follow-up means something only after what was said before it, so it always goes to the agent. After a cached answer the next message takes the question and the cached answer along, because the agent never saw them. An answer is not kept when the note changed while the agent answered, or when the agent used any tool that can change a file (only reading, searching, thinking and fetching leave the answer keepable). At most 200 are kept, under 1 MB in all in `data.json`; when it is full the oldest go first. A note outside the vault, a question over 2,000 characters and an answer over 20,000 characters are not kept.
- **Cache savings** show on the price line ("cache saved 5,000 tokens") when the agent reports them.

### The open note

Nothing about the open note is sent unless you ask, or the timer below says so.

- **Ask about this note** is a button in the chat pane, a command, an editor menu item and a file menu item. From the pane it sends the open note's path and the text selected in it, with the question you typed. From the command or a menu the pane is shown, and the note and the selection go with the next question you type. The agent gets the full path on disk, so a chat started in a folder below the vault's top can still open the note.
- **The timer** (Send the open note after (seconds), 15 by default, 0 means never): when a note has stayed open that long and a chat is open and waiting for you, its path is sent on its own as a short message that asks for no answer. The same note is not sent twice in a row, a note you already asked about counts as sent, switching notes starts the wait again, and nothing is sent while a turn is running.
- **Where a chat starts.** In the nearest folder above the open note that holds an `AGENTS.md` or a `CLAUDE.md` (the vault's own top counts). If there is none, a window asks for a folder. A folder that does not exist is refused with a sentence.

### The Sessions pane

One list of sessions: those of every enabled agent that can list its own (asked at most once a minute, because each ask starts the agent for a second or two), those this plugin started, and those of the Claude desktop app. The newest activity is first, grouped by folder, and archived ones are hidden behind Show archived. A click resumes the session in the chat. The title of a new session is the time, the date and the first words of the first message, as `HH:MM DD-MM-YYYY Topic`.

- **The app's sessions are read only.** The plugin reads the app's own records, from the folder in the setting Claude app sessions folder (on Windows `%LOCALAPPDATA%\Claude-Data\...\claude-code-sessions`), for their titles and folders. It never writes, renames or locks a file there, and a record it cannot read is skipped. A session the app used less than 2 minutes ago asks first, because resuming a session that is open in the app can break its history.
- **Your own sessions** (the ones this plugin started) can be renamed and archived; that is kept in `data.json`. Any other session (the app's, or one an agent lists that was started elsewhere) has no menu. The app's records are read again at most once a minute, so Show archived and Refresh stay quick.

### In the chat itself

**The session starts when the pane opens.** A chat starts its agent as soon as the pane is open, and again right after you switch the agent or the pool and after New chat, so the model and effort pickers, the slash commands and the limit bars are there before your first message. At open it does so only on the Account pool and only when the folder is known without asking (an `AGENTS.md` or `CLAUDE.md` at the vault's top or above the open note); otherwise no window comes up by itself, and your first message starts the chat. Starting a session costs no tokens, and it appears in the session list only once you send a first message, so an empty chat never clutters it. The empty chat says "Ask anything." If the start fails, the reason shows under the header with a Retry button; you can still type, a message typed while the chat starts waits for it, and one sent after a failure starts it again first. A message typed while a switch is starting is not sent when that switch fails: it stays in the box, and the old chat never gets it.

The agent's own permission options show as buttons, and Stop cancels the turn. Working and Stop follow the turn as the agent reports it, also for the turn the open note timer sends; text the agent writes with no turn running is shown and never locks the message box. Opening another session or a new chat while a turn runs asks first. A mode picker appears when the agent has modes (such as plan), and the agent's slash commands are offered while you type `/`. A picture pasted or dropped on the pane is sent to agents that take pictures, scaled to 1,568 pixels on the long side; a note dragged from the file list goes in as its path only. A Claude Code subagent shows as a card with its steps, under the tool call that started it.

**Model and settings.** When the agent offers settings for a session, the header has one dropdown for each, the model first: Claude Code offers the model, the effort (thought level) and the speed, and another agent may offer the model only. A dropdown is dimmed while a turn runs, and a change applies to the session you are in; a message sent right after a change waits for the agent to take it. The dropdown shows what the agent says it put in place, which can differ from what you picked. Only the model, the effort and the speed are remembered for that agent (never a mode or an approval setting, so a choice that skips questions cannot come back by itself), and a new chat starts with them where the agent still offers them, also a setting that only a remembered model brings; a session you resume keeps its own. OpenCode keeps the model picked here as its own default for new sessions everywhere (its terminal and its app too, measured): its list holds paid models as well, so picking one makes it OpenCode's default until another is picked. The first time you change an OpenCode chat's model a notice says so, once. The price line and the Next turn line name the model in use. Under each agent, Settings has a row for what is remembered, with a Forget button, so a new chat starts with the agent's own choices again.

Text from the agent is drawn by the pane itself, a finished block once and only the block still growing again while the answer streams in, never as HTML and never through Obsidian's own Markdown renderer (whose code block processors, such as Dataview's JavaScript queries, would run what an agent wrote). Paragraphs, headings, lists, quotes, bold, italic, code and rules look as usual; a code block is plain text with its language as a label; a table is plain text rows. A picture, HTML, an embed (`![[...]]`) or a wikilink stays text and is never loaded. A link shows its words and its address, and opens only when you click it, only for an `http` or `https` address, after a window that names the site.

The agent's file requests stay inside the chat's folder, and never reach a `.obsidian` folder or the vault's settings folder, even when the chat's folder is the vault: Obsidian's settings and every plugin's code live there. Both the path as written and its real path (a link or junction followed) are checked, without case and without the dots and spaces Windows drops from the end of a name, and on Windows a name that can be the short 8.3 name of `.obsidian`, the vault's settings folder or this plugin's folder (such as `OBSIDI~1` or `LEAN-G~1`) is refused. Any other name with a `~` and a digit, such as a vault called `Notes~2024`, is an ordinary name. A program is never looked up in a relative PATH folder (such as `.`, or `\tools`, which is relative to a drive), which could be the chat's own folder.

### Commands and settings

Commands: New chat, Open sessions, and Ask about this note (also in the editor and file menus). The ribbon icon opens the chat, and starts a new one when none is open.

| Setting | What it is |
|---|---|
| Chat agent to start with | The agent a new chat uses. |
| Pay with | The pool a new chat starts on: Account or API key. |
| Send the open note after (seconds) | The timer above. |
| Claude app sessions folder | Where the app's session records are read from. Empty leaves them out. |
| Path to claude.exe | The native program the Claude Code chat runs. Empty looks on the PATH, then in `.local/bin`. |
| Import from Agent Client | Copies the command, arguments and switch of its agents. |
| For each agent | The switch; Command; Arguments; Pays with (Account only, API key only, or both, for an agent that has a key variable); Remembered model and settings (with Forget); Daily API limit (USD); Set API key. |

### One rules file for the other agents

Claude Code reads every `CLAUDE.md` from the chat's folder up to the drive root. OpenCode, Codex and Gemini do not, so `lean-gate setup rule-pointers <workspace rules file> [--yes]` adds one line to each one's own global rules file (`~/.config/opencode/AGENTS.md`, `~/.codex/AGENTS.md` and `~/.gemini/GEMINI.md`) that says to follow the workspace rules in that file. Without `--yes` it only says what it would do. With it, an existing file is first copied to `<file>.lean-gate-<time>.bak`, the line is added only when it is missing (a later run updates the path in the same line, which carries the mark `<!-- lean-gate: workspace rules -->`), and an agent that is not installed (its folder is missing) is skipped. A rules file that does not exist, or a path with a line break or `-->` in it, is refused before anything is written (exit 1). A global rules file that cannot be read is named and skipped, and the other agents still get their line (exit 1 at the end).

### Health checks the adapter

`lean-gate health` shows the finding `chat-adapter-old` when the globally installed `claude-agent-acp` is older than the version the chat was built against (0.118.1), with the command `npm install -g @agentclientprotocol/claude-agent-acp@latest` for you to run. It reads the version from npm's global folder (no network, and npm is not run) and never updates anything. An adapter that is not installed there gives no finding.

### What it does not do

- **No Remote Control.** A chat started in Obsidian does not show on the phone: Claude Code started this way ignores Remote Control. Sessions started in the Claude app keep working on the phone as before.
- **The Claude app does not list Obsidian sessions.** It lists only the sessions it holds a record for, and there is no way to add one from outside. The plugin never writes into the app's folder.
- No browser or terminal of its own (use Obsidian's web viewer and the terminal plugin), no Obsidian mobile, and no change to Agent Client.

### Where its data is, and how it is tested

`data.json` holds the two paths, the chat's settings, the cost ledger (60 days), the kept answers, the sessions this plugin started and the last limits read. It never holds a key. `npm test` in `obsidian/` also runs `chat.io.ts`: it starts a small agent made for the test and checks what the engine tells its listeners, reads a scratch folder of app records, checks that a fresh Claude Code session reports its settings and its limits before any message (no tokens), and then does one short real turn with Claude Code on the account pool (with a small picture; it costs a little of the plan, about 0.15 USD at API prices) and one with OpenCode. An agent that is not installed is skipped with a line that says SKIP. The parts that need no Obsidian (`host-parts.ts`, `chat-view-parts.ts`, `chat-map.ts`, `sessions.ts`, `ledger.ts`, `answer-cache.ts`, `handoff.ts`, `agents.ts` and `note-context.ts`) are tested by `claude plugin test .`.

## Memory: three homes and layers

### Homes and inboxes

Memory has three homes and three inboxes. The state file and the plan live in the repo; the lessons file lives in the plugin data folder (`lean-gate lessons` names it), and fixed or redone answers add to it (see [Delegation cards, accept, fix or redo, and lessons](#delegation-cards-accept-fix-or-redo-and-lessons)).

The three homes hold settled facts:
- The state file records where the project is.
- The plan file holds decisions (what and why).
- The lessons file holds local rules (how to work).

The three inboxes collect notes during work before they are folded into the homes and archived:
- Lean-gate memory notes live in `~/.claude/lean-gate/memory/<project>/notes.md`.
- Session drafts live in the drafts folder (the plugin setting `session_drafts_dir`, or `sessions/` in the plugin data folder) and match the project by their `Project: <folder name>` line. Only dated draft names (`YYYY-MM-DD-...md`) are listed, read or archived, so your own notes in that folder are left alone.
- Claude's own memory lives in `~/.claude/projects/<folder>/memory/`, indexed by `MEMORY.md`.

### Merging at session end and session start

At session end, `lean-gate memory merge --apply --quiet` runs in the session folder after the session draft is written (unless the gate's `mode` is `off`). It needs node; without it nothing merges and nothing is lost.

It merges what needs no judgment:
- `decision` notes append to `## Decisions from lean-gate memory` in the project's single plan file.
- The newest `state` note replaces the body of `## Latest lean-gate memory state` in the single state file.
- Moved lean-gate notes go to `notes-archive.md` marked `(merged <date>)`.
- `note` and `link` notes stay in `notes.md`. If there is no single plan or state file (none, or several candidates), `decision` and `state` notes stay too.
- Project session drafts not newer than the state file were already folded in by the session that updated the state file, so they move to `archive/` in the drafts folder.

Items that need judgment wait for the model:
- Session drafts newer than the state file.
- Claude memory notes with frontmatter `type: project` newer than the state file.
- Lean-gate notes waiting for a single plan or state file.

When anything waits, session start prints one `lean-gate memory inbox:` line naming the counts. It asks the model to fold what still matters into the state file, then archive each item with `lean-gate memory done <ref>`. `lean-gate memory inbox` lists waiting items.

Claude `feedback` notes are never moved or archived by `memory done`: each one is the "why" behind a workspace rule. `user` and `reference` notes are outside the three homes.

### Layered memory

Facts shared across projects live in layers instead of per-project links. A project's layers come from its rule layers: group folders above it (those with `RULES.md` or `docs/RULES.md`, outer to inner), then the rule sets listed in its `AGENTS.md`.

Add a shared note with `lean-gate memory add "<text>" --layer group|group:<name>|pack:<name> [--tag ...]`. Passing `--layer group` picks the nearest group folder. Layer notes live in `~/.claude/lean-gate/memory/_layers/<key>/notes.md`, where `<key>` is `group-<name>` or `pack-<name>`.

`lean-gate memory index` (the session-start index line) appends `layers: <name> (<n>), ...` for layers with notes. `lean-gate memory recall` shows the project's own notes, then the newest three notes from each of its layers, then notes from linked projects.

Layered memory replaces `lean-gate memory link` and `lean-gate memory unlink`. Both commands still work and print that layers replace links.

### Commands

| Command | What it does |
| --- | --- |
| `lean-gate memory add "<text>" [--tag <tag>] [--layer <layer>]` | Adds a dated note to this project, or to `group`, `group:<name>` or `pack:<name>`. |
| `lean-gate memory recall` | Reads this project's notes, the newest three per layer, and linked projects. |
| `lean-gate memory index` | Prints the one-line session-start summary of counts, layers and links. |
| `lean-gate memory list` | Lists this project's notes in `notes.md`. |
| `lean-gate memory forget <n>` | Moves note `n` (the number `memory list` shows) to `notes-archive.md` (never deleted). |
| `lean-gate memory projects` | Lists projects that have lean-gate memory notes. |
| `lean-gate memory layers` | Lists the group and rule-set memory layers for the current folder. |
| `lean-gate memory merge [--apply]` | Shows what session-end merge would move; `--apply` writes the files. |
| `lean-gate memory inbox` | Lists waiting drafts, Claude `project` notes and unmerged lean-gate notes. |
| `lean-gate memory done <file>` | Archives a folded draft to `archive/` or a Claude `project` note to `memory/archive/` (and its `MEMORY.md` line to `archive/MEMORY-archive.md`). Refuses `feedback` notes. |
| `lean-gate memory link <project>` / `unlink <project>` | Links or unlinks another project's notes (2.x; prints that layers replace links). |

## Tokens: session start, ledger and limits

### What a fresh chat really costs

A fresh chat's cost is the context of its first reply: Claude Code's own instructions, every tool definition, the skill listing, instruction files and hook output. `lean-gate tokens` reads it from this folder's newest transcripts (`~/.claude/projects/<folder>/`, the first 1 MB of each of the last five) and prints the median against a target of 10000 tokens; `--line` (the panel's line) shows the same number. In the desktop app this is about 80k tokens; lean-gate's own session-start text (below) is about 1.4k of it.

`lean-gate start [--with agents|wp|search]... [--dry-run]` starts Claude Code in the terminal for a chat well under that. It writes a short system prompt for the folder to `~/.claude/lean-gate/start/<folder>.md` (about 150 tokens: the folder, the state file to read first, how to read, the done check, what to ask before) and runs `claude --system-prompt-file <it> --strict-mcp-config --disable-slash-commands --disallowedTools EndConversation --settings <default output style, standalone ponytail plugin off> --tools Bash,Read,Edit,Write`: Claude Code's default instructions are replaced, no MCP servers load, no skills are listed, and ponytail's rules come as one line of the prompt. CLAUDE.md files and lean-gate's hooks still load. `--with agents` adds the Agent tool, `--with wp` lists the skills again (WordPress skills), `--with search` adds Grep and Glob, `--dry-run` prints the prompt size and the command without running it. It finds `claude` on the PATH, else the desktop app's copy, else `LEAN_CLAUDE`. After the first reply, `lean-gate tokens` shows what the chat started at. `--bare` is not used: it accepts only an API key, not a subscription login. Measured on 2026-12-09 in lean-project (first reply): the desktop app 81474; six tools 13788; four tools 11771; also without the output style and ponytail text 10554 (what `start` runs, 10584 with its prompt); the same outside the workspace, without the workspace CLAUDE.md chain, 4984. So the CLAUDE.md files are the largest part left.

### Session-start budget and the start card

Everything printed at session start has a budget of 1500 tokens (`characters / 4`, rounded up): lean-gate's hook text, the start card (the reports call it the `routing card`), and the ponytail hook together. If the total exceeds 1500 tokens, `lean-gate tokens` prints an over-budget line asking to shorten the hook text or the card, or move detail into a file they name.

In project folders, the hook prints a short start card (`lean-gate routing card` in its output) under `[lean-gate skill loaded at session start]` instead of the full skill. That marker still satisfies the `lean-gate-first` rule. The card states the goal, how to pick models (the gate's Who does what list outranks `ROUTING.md`), `STARTUP.md` for new or adopted projects, `WORDPRESS.md` for WordPress code, the cheapest-first order, tests on every change, reviews as a release gate, and precedence. `SKILL.md` and its guides are read only when a task needs them.

The hook writes the printed character count to `start-chars` in the plugin data folder. Run `lean-gate tokens` to measure session start live in the current folder (ponytail runs with a scratch home so nothing real changes). On this repo it measures about 1360 tokens (280 of hook text, 260 of start card, 820 of ponytail), down from about 2860 when the whole skill printed.

### The ledger and capped delegation output

Every `lean-gate delegate run` that gets an answer appends a tab-separated row to `ledger.tsv` in the plugin data folder: date and time, project (the git top folder name), kind of work (`read`, `code`, `review`, or the band), model, tokens in (the brief and copied files the model read, at `characters / 4`), and tokens out (the answer).

Because Claude would otherwise read those files and write that answer itself, tokens in plus tokens out is what the run "kept out of Claude" and its context.

To keep answers small, `lean-gate delegate run` adds one instruction line to the sandboxed copy of the brief: start with a summary of at most three lines, then the result, keeping the whole reply under 800 words unless the brief asks for more.

### Token-saving rules

Three rules guard against wasted context. All three default to Remind me (`warn`), can be set to Off, Remind me or Stop me like any rule, and never deny a call, even at Stop me (a hit shows a toast and writes a log row).

- `read-cache`: trips when the lead reads a file again with the same `offset`, `limit` and `pages` while its text fingerprint (length and FNV-1a hash) is unchanged in this session. Any edit or external change makes it a new read. After compaction (when the session-start marker returns), the cache resets because earlier reads left the context. Satisfy it by reusing what is already in context or reading only changed files or slices.
- `output-limiter`: trips on shell commands that can flood context without a limiter: `ssh` with a remote command, `wp` list/query/search/export/search-replace/get-all commands, `curl` printing to stdout (without `-o`, `-O`, `-I`, `--output` or `--head`), `journalctl` without `-n`, `docker`/`podman`/`kubectl logs` without `--tail`, `cat` on a `.log` file, or test runs. Satisfy it by placing a limiter anywhere in the command text (even inside `ssh` quotes): `head`, `tail`, `grep`, `rg`, `wc`, `jq`, `awk`, `cut`, `less`, `more`, `--fields`, `--format=count`, `--format=ids`, `--porcelain`, or a file redirect (`>` or `>>`; `2>` and `>&` do not count). Example: `wp post list --format=count` or `docker logs app --tail 50 | grep ERROR`.
- `repeat-to-script`: trips when the same command of two or more steps (ignoring spacing) runs a third time in one session. Satisfy it by turning the sequence into a project script in `tools/` that prints a one-line summary.

### AGENTS.md and MCP servers at start

`lean-gate rules build` writes a "Cheapest way to work" card (eight steps, from cheapest to dearest) into the generated block in `AGENTS.md`, after the board and lessons formats. It also ensures `CLAUDE.md` imports `AGENTS.md` by adding `@AGENTS.md` between `<!-- lean-gate: start -->` and `<!-- lean-gate: end -->` at the end of the file (creating `CLAUDE.md` with only that block if missing, or leaving it alone if `@AGENTS.md` is already present). `GEMINI.md` gets the same block only when the file already exists.

Each MCP server loads its tools at every session start. `lean-gate tokens` lists the servers configured for the current folder across `user` scope (`mcpServers` in `~/.claude.json`), `local` scope (that file's entry for the current folder), and `project` scope (`.mcp.json`). It prints only names, scopes and package names, never `env` values or `headers`. Any server started via `npx`, `bunx`, `pnpm dlx`, `bun x` or `uvx` without a version (or with `@latest`) is flagged as unpinned because it downloads on every start. Pin a version on unpinned packages, and park servers a folder's tasks do not need by moving them to the project that uses them or enabling them per task.

### Commands

| Command | What it does |
| --- | --- |
| `lean-gate tokens [--days <n>] [--project <name>]` | Measures session start live against the 1500-token budget, totals tokens kept out of Claude over the last 30 days (or `<n>` days) in total and by model and kind, and checks startup MCP servers. Same as `lean-gate tokens report`. |
| `lean-gate tokens report [--days <n>] [--project <name>]` | Explicit form of `lean-gate tokens`. |
| `lean-gate tokens --line` | Prints one status line for the panel: the fresh-chat size (median first-reply context of this folder's last five transcripts, target 10000) and the 30-day delegation total. |
| `lean-gate start [--with agents] [--with wp] [--with search] [--dry-run]` | Starts Claude Code in this terminal with a short generated system prompt, four tools, no MCP servers and no skill listing (see What a fresh chat really costs). |
| `lean-gate tokens ledger [--n <n>]` | Prints the last `<n>` rows of `ledger.tsv` (default 20). |

## Text rules and end-of-turn rules

### The text rules and banned phrases

The text rules (the file `packs/text.md` in the plugin) load for every project automatically. They need not be listed in `AGENTS.md`, and listing `text` in a project's `lean-gate packs:` line does not load them twice. A copy at `~/.claude/lean-gate/rules/packs/text.md` replaces the shipped file. The set holds six rules (raising `no-em-dashes` and the three write-time rules to Stop me, while keeping the two end-of-turn rules at Remind me), a short style card (short sentences, plain words, no filler openers or closers, one idea per paragraph, lists only for real lists), and a list of English and Bulgarian banned phrases.

Any layer (global rules in `~/.claude/lean-gate/rules/`, a group `RULES.md`, a rule set, or a repo's `AGENTS.md` lines) can add a banned phrase with a list line tagged `[phrase]` (any language) or `[phrase: <code>]` with a two or three letter language code, such as `- leverage synergies [phrase: en]`. Phrase lines are not rules. When `lean-gate rules build` runs, it folds them into the generated `AGENTS.md` block as one line per language: `Never write these phrases (<lang>): a; b; c [gate: no-ai-phrases, <level>]`.

### Write-time prose rules

The write-time rules check new text written to a prose file (`.md`, `.mdx`, `.markdown`, `.txt`, `.rst`, or a file named `readme`) via `Write`, `Edit` or `MultiEdit`. They also check `git commit` messages, `gh pr`, `gh issue` and `gh release` commands (title, body and notes), and any MCP tool whose name says it sends, posts, comments, replies, messages, publishes or creates an issue, pull request, page, comment or post. Code files are never checked. Inside checked text, fenced code, inline code, blockquote lines and URLs are left alone.

- `no-typographic-symbols`: trips on other dashes (en dash, figure dash, horizontal bar; the em dash has its own `no-em-dashes` rule), curly quotes (single, double and low quotes), the ellipsis character, bullets, arrows, check marks and crosses, stars and sparkles, trademark, registered and copyright signs, and emoji. Letters in any language, hyphens, plain quotes and math are left alone. Satisfy it by writing plain ASCII punctuation and naming symbols in words.
- `no-ai-phrases`: trips on any phrase from `packs/text.md` or any layer's `[phrase]` additions. Matching is whole-phrase (never inside a longer word), ignores case and extra spacing, and reads a curly apostrophe as a straight one. Satisfy it by rewriting the sentence in plain words without the banned phrase.
- `copy-needs-source`: trips when writing a user-facing prose file before any source was read in the current session. User-facing files are prose files whose name starts with `readme`, `changelog`, `faq`, `guide`, `manual` or `help`, or any prose file under a folder named `site`, `copy`, `content`, `pages`, `blog`, `marketing`, `landing`, `guides` or `help` (internal notes like state, plan, handoff, board or lessons are left alone). Satisfy it by first running `Grep`, `Glob`, `WebFetch` or `WebSearch`, or calling `Read` on a file that is not itself user-facing, and checking every feature claim against the code.

### End-of-turn reply checks

At the end of each turn, the final chat reply is checked too. Em dashes, typographic symbols and banned phrases in the reply are flagged, never denied. Flags reach Claude with its next prompt as a pending note, and each is a log row. The person gets one toast for the whole turn, only when a reminder fired (4.0 D13): `lean-gate: one reminder for Claude: <rule>` or `lean-gate: <n> reminders for Claude: <rule>, <rule>`. Two end-of-turn rules are about the reply (ignoring fenced code, inline code, blockquotes and URLs):

- `no-open-items`: trips when the reply has a heading, a bold label or a line ending in a colon that names `still open`, `open items`, `left to do`, `remaining`, `not done`, `not yet done`, `optional`, `later`, `next steps`, `follow-ups`, `todo`, `to do` or `nice to have`, followed by a list item. A reply whose last non-empty lines end with a question mark passes because it is asking the user. Satisfy it by finishing the items before replying, or ending the reply by asking about them.
- `no-unverified-claims` (4.0 D12, D21): no longer reads the reply's words, so "it works", "working" or "confirmed" after a real test is never flagged. It trips when a subagent or a delegated run reported back in the turn and nothing after it checked the result: a test command, a lint or syntax check, a live check (`curl`, `wget`, `http`, `ssh` or `wp`, a browser or preview tool), a `Read`, `Grep` or `Glob`, or `git diff` or `git show`. Satisfy it by checking the result before replying, or by saying it was not checked. A turn that edits code and runs no test is still caught by `tests-before-done`. Replayed on the 34 flags of 2026-12-17 from the transcripts: 25 no longer fire; the 9 left are turns that ended right after an agent's report with nothing after it.

### Rule levels

All five rules default to Remind me (`warn`) in the rule model. The text rules raise the three write-time rules (along with `no-em-dashes`) to Stop me (`block`). A repo may raise a rule, never lower it. The master `mode` still applies: at `warn` every rule only reminds, and at `off` nothing is checked.

| Rule | When checked | Default level | Level in `packs/text.md` |
| --- | --- | --- | --- |
| `no-typographic-symbols` | Write time and end-of-turn reply | `warn` | `block` |
| `no-ai-phrases` | Write time and end-of-turn reply | `warn` | `block` |
| `copy-needs-source` | Write time on user-facing prose files | `warn` | `block` |
| `no-open-items` | End-of-turn reply | `warn` | `warn` |
| `no-unverified-claims` | End-of-turn reply | `warn` | `warn` |

## Releases

### Recipes in `AGENTS.md`

A project lists its releases in a `## Release` section of `AGENTS.md`. The section may sit inside a code fence. Each line is one of two kinds.

- `target <name>: <step>, <step>, ... (staging: <step>, ...)` names a target and its steps. The `(staging: ...)` list is optional.
- `requires: <project> <op> <version>` states a dependency. The op is `>=`, `>`, `=`, `<=` or `<`. A leading `v` on the version is fine.

A `requires` line before any target applies to every target. After a target it applies to that target only. Step names are case-insensitive, and a space or underscore reads as a hyphen, so `audit security` is `audit-security`. Steps come from the library only. A step with no built-in command takes its command from `release_commands.<step>` in `~/.claude/lean-gate.json`, never from the repo. The command runs with `LG_VERSION` and `LG_TARGET` set.

```markdown
## Release

requires: core >= 3.0

target plugin: bump, changelog, checks, review, audit-deps, tag, push, github-release (staging: build-zip, playground-test)
```

Requirements look the project up in `~/.claude/lean-projects.json` by name or alias. The version comes from its version files, else its newest git tag. An unmet or unknown requirement stops the release.

### The step library

| Step | What it checks | Side | Command |
| --- | --- | --- | --- |
| `bump` | every version file names the release version, newer than the base tag | local | built-in |
| `changelog` | `CHANGELOG.md` or `readme.txt` has a heading for the version | local | built-in |
| `checks` | `lean-gate checks deep` on files changed since the base | local | built-in |
| `review` | changed code is reviewed and the findings file has nothing that stops the release | local | built-in |
| `audit-security` | the security scan of the changed PHP and JS is clean or recorded | local | built-in |
| `audit-perf` | the performance scan of the changed PHP and JS is clean or recorded | local | built-in |
| `audit-deps` | no known high or critical vulnerability in the dependencies | local | built-in |
| `audit-wporg` | the plugin passes the WordPress.org checks (optional) | local | built-in |
| `audit-a11y` | the accessibility checks pass (optional) | local | `release_commands.audit-a11y` |
| `build-zip` | the zip is built and holds no dev files | local | `release_commands.build-zip` |
| `playground-test` | the build installs and runs on a test site | local | `release_commands.playground-test` |
| `tag` | the tag `v<version>` points at HEAD | local | built-in |
| `push` | the remote has the branch and the tag | outward | built-in |
| `github-release` | a GitHub release carries the changelog section | outward | built-in |
| `svn-deploy` | the SVN trunk and tag hold the release | outward | `release_commands.svn-deploy` |
| `deploy` | the server runs the release | outward | `release_commands.deploy` |
| `npm-publish` | npm has the version | outward | `release_commands.npm-publish` |
| `plugin-update` | the update channel offers the version | outward | `release_commands.plugin-update` |
| `tracker-move` | the release cards are moved to done | outward | `release_commands.tracker-move` |

### The walk

`lean-gate release [<target>] [--version <v>] [--go <step>] [--with a11y,wporg] [--ack <step>]` runs a release.

1. It prints the plan and checks the requirements.
2. It takes the version from `--version`, else from the version files.
3. It runs each step in order.

The order is the recipe's steps. The staging steps run right before the first production outward step. The release base is the newest tag other than this release's own, so a rerun after the tag step still reviews everything since the previous release.

A target whose name says `staging`, `stage`, `test`, `dev`, `preview`, `qa` or `sandbox` is a staging target. Its steps do not ask, except the built-in `push` and `github-release`, which reach the real remote and always ask. An outward step that ran is recorded in `release-steps.tsv` in the git folder and skipped on a later `--go`, so the walk can reach the next one. The version must look like a version (`1.2.3`, `v1.2.3-beta.1`), never a path.

Before every production outward step (`push`, `github-release`, `svn-deploy`, `deploy`, `npm-publish`, `plugin-update`, `tracker-move`) the walk stops. It prints what the step will do and the command to run after the owner's yes: `lean-gate release <target> --version <v> --go <step>`. `--go` lets that one step run. The walk stops again before the next.

`--with wporg` or `--with audit-wporg` adds an optional audit. The owner is asked before the audits start. `--ack <step>` accepts the recorded findings of `audit-security` or `audit-perf`.

### Reviews and findings

`review_mode` in `~/.claude/lean-gate.json` picks who reviews.

| `review_mode` value | Who reviews |
| --- | --- |
| `main+second` (default) | the main model reviews every changed file, a second approved model reviews the security-sensitive ones, the main model verifies |
| `main` | the main model reviews every changed file |
| `outside-first` | an approved outside model first, the main model verifies |
| `two-outside` | two approved outside models, the main model verifies |

Security-sensitive files are named like auth, login, password, token, payment, checkout, order, upload, sql, query, ajax, rest, api, nonce, permission, admin, session, cookie or webhook.

The findings file is a markdown table `| severity | file:line | test | status | note |`. Severity is `critical`, `important` or `minor`. Status is `open`, `fixed` or `skipped`. A private repo, or one with no remote, keeps it at `docs/reviews/<version>.md`. A public repo, or one whose privacy is unknown, keeps it at `~/.claude/lean-gate/reviews/<project>/<version>.md`, never in the repo. The `review` step creates the file when there is none and stops so the review can happen.

These stop the release: an open critical or important finding; a skipped finding with no reason in the note; a fixed finding with no failing test named and no note starting `untestable:`; an unknown severity or status. A fixed finding must name the test that failed before the fix, or state why it cannot be tested.

### Audits and checks

`audit-security` and `audit-perf` run only when the project lists the `wordpress` rule set. They scan the PHP and JS changed since the base. Findings stop the walk until each is recorded in the findings file and the walk is rerun with `--ack <step>`. `audit-wporg` and `audit-a11y` are optional and run only when named with `--with`.

`audit-deps` runs `npm audit --json` when there is a `package.json`, and `composer audit --format=json --locked` when there is a `composer.json`. A known high or critical vulnerability stops the release. The repo may be a clone, and `release deps` runs without asking, so:

- npm and Composer are found in the PATH folders only. A program in the repo (its own `npm.cmd`, `npm.bat`, `cmd.exe`) or in the current folder never starts. On Windows `npm.cmd` is started through `cmd.exe /d /s /c` with its full path quoted, and what it starts is looked for in the PATH only.
- `git` is started by its full path too (found in the PATH folders only) by `release deps` and the other helper commands, and by `checks`, so a `git.exe` in the folder they run from never starts. The release walk's own `git` and `gh` calls, which the owner approves step by step, still use bare names.
- Composer runs with `--no-plugins --no-scripts`, so the repo's own plugins and scripts never run. On Windows its launcher is a `.bat`, so `composer.phar` beside it runs through `php`, as `audit wporg` does.
- Each audit is stopped after two minutes. A stopped audit fails the step (`deps: the npm audit ran longer than 120 seconds and was stopped`): it cannot vouch for the dependencies.
- A tool that is not found is named in one line (`deps: npm not found in the PATH, its audit did not run`, and likewise for Composer), not skipped silently. That line does not stop the release by itself.

`lean-gate checks fast|deep [files...]` checks the files changed since HEAD plus the untracked ones by default. Fast runs `php -l` and `bash -n` per file, `eslint`, `shellcheck`, and with the rule sets `phpcs` (wordpress) and `pint` (laravel). Deep adds `phpstan` (wordpress or laravel rule set) and `tsc --noEmit`. Tools are looked up in `vendor/bin`, `node_modules/.bin`, then the PATH; `php`, `bash` and `shellcheck` come from the PATH only, so a repo cannot ship its own. Run from a subfolder, file names are found from the current folder first and must lie inside the repo. A missing tool is named with the number of files it did not check.

### Release rules

| Rule | Level | What it checks |
| --- | --- | --- |
| `insecure-code` | Remind me; Stop me with the wordpress rule set | request input reaching eval, a shell command, SQL without prepare, or an echo without escaping; also `eval` on `req.query`, `req.body` or `req.params` in JS |
| `lockfile-with-manifest` | Remind me | a staged `package.json` or `composer.json` whose folder has a lockfile in the repo, with no lockfile staged beside it |
| `fast-checks-before-done` | Remind me | code edited this turn and no lint, syntax or static check ran; flagged once at the end of the turn |

`insecure-code` is checked on what an edit writes and on the added lines of a commit by the git hook. `lockfile-with-manifest` is checked on `git commit` in Claude Code and by the pre-commit hook.

### Commands

| Command | What it does |
| --- | --- |
| `lean-gate release [<target>]` | walks the release |
| `lean-gate release plan [<target>] [--with ...]` | prints the plan |
| `lean-gate release targets` | lists the targets |
| `lean-gate release requires <target>` | checks the requirements |
| `lean-gate release version [--want <v>]` | prints the release version |
| `lean-gate release changelog <version> [--notes]` | prints the changelog section |
| `lean-gate release findings <version> [--init] [--public 1\|0]` | shows or creates the findings file |
| `lean-gate release deps` | runs the dependency audit |
| `lean-gate release review-plan [--files <file>] [--outside a,b] [--mode <mode>]` | prints the review plan |
| `lean-gate checks fast\|deep [files...]` | runs the checks |

## Settings repo, setup and other apps

Build step 10 (D9, D13, D49, D51): your settings follow you to other machines through a private git repo, a new machine gets a first-run setup, and other agent apps get a report of what holds for them.

### The settings repo (D9)

`lean-gate sync init <url>` clones your own private repo (you create it; `https://...`, `ssh://...`, `git@host:path` or a local folder) into `~/.claude/lean-gate/settings-repo`. It holds `settings.json` (the synced keys only, sorted) and `rules/` (a copy of your rule files, `~/.claude/lean-gate/rules/**/*.md`, rule sets included). An empty repo gets your current settings committed in the clone, not pushed, unless one of them holds a secret: then nothing is committed and it says which file. A repo that already has settings is applied as `pull` applies it.

Synced keys: `modes`, `default_mode`, `folder_modes`, `routing`, `agent_caps`, `rules`, `custom_rules`, `trackers`, `person`, `review_mode`, `release_commands`, `workflow`, `max_agents`, `mode`, `quiet`, `reminders`, `scope`, `state_file`, `phpcs_standard`, `helpers`, `auto_memory`, `auto_lessons`, `panel_start`, `context_limit`, `delegate_after_lead_calls` and `demo_pattern`. Never synced: every other key (`opencode_go` is a machine choice), `machine.json` and the approved models, memory, lessons, backups and logs. Trackers and `release_commands` hold commands that lean-gate runs, so keep the repo private and yours alone.

- **Pull.** Session start runs `lean-gate sync pull --quiet` when the clone exists (not on resume or compact): `git pull --ff-only` with a 10 second cap and no password prompt. It never stops the session: a failure prints one line (`sync: pull failed (...)`) and the session goes on. Only when the pull brought new commits does it apply them: the synced keys merge into the global file (other keys untouched, a backup in `~/.claude/lean-gate/backups/` first), and rule files are copied in (a local file that differs is backed up to `backups/rules-<timestamp>/` first; a local file the repo lacks is never deleted). It prints `sync: pulled, <n> key(s) and <m> rule file(s) changed`; with `--quiet` it prints only on a change or a failure.
- **Push.** Outward, so it asks first: `lean-gate sync push` lists what would change and ends with `outward: ask the owner, then run lean-gate sync push --yes`. It refuses when any file it would publish holds a key-shaped secret (`sync: refused, <file> holds <kind>`; the secret is never printed), when a commit not published yet holds one (removing the file later does not take it out of history), when a path in the clone leads outside it (a symlinked `rules` folder or file), and when the remote has newer commits (`run lean-gate sync pull first`). `--yes` mirrors the settings and rules into the clone (a rule file you removed is removed there too, but never deleted on other machines), commits `lean-gate settings <date>` and pushes, including the commit `init` left. Nothing changed: `sync: nothing to push`.
- **Status.** `lean-gate sync status [--fetch]`: the remote (credentials masked), the branch, ahead and behind, and which synced keys and rule files differ between this machine and the clone.

### First-run setup and tracker presets (D13)

Session start on a machine with no global file and no setup mark prints `lean-gate: first run on this machine. lean-gate setup shows the setup ...`. `lean-gate setup [--mode <name>] [--tracker none|planka|github|linear] [--path <folder>]... [--yes]` prints what it will do; `--yes` does it (the owner runs it: Claude may not, see `owner-only`):

1. sets `default_mode` (default `Balanced`, shown as Normal; any preset or your own How careful setting, case-insensitive) when the global file has none (an existing one stays, with a note),
2. adds the tracker preset for the folders (`--path`, repeatable, else the current folder) unless a tracker of that name exists,
3. runs the machine scan (see [Machine scan and delegation](#machine-scan-and-delegation)), so you approve models after,
4. writes `~/.claude/lean-gate/setup-done` with the date. A failed scan leaves the mark unwritten and exits 1.

The global file is written after a backup, through a temp file and a rename. An unknown How careful setting, tracker or flag prints the usage and exits 2. `lean-gate setup status` lists what is done: the setup mark, the default How careful setting, trackers, the machine scan and the approved list, each with the command that does it.

| Preset | Start command | Claims | Card code |
| --- | --- | --- | --- |
| `none` | adds no tracker | | |
| `github` | `gh issue list --assignee @me --state open` | `gh issue create`, `gh issue develop`, `gh issue edit ... --add-assignee` | `GH-12` or `#12` |
| `linear` | `linear issue list` (the `linear` CLI) | `linear issue start`, `create`, `update ... --state` | `TEAM-123`: narrow it to your team keys |
| `planka` | `node planka/planka.mjs start <project>` (a template: edit `start`, `sync` and `code` to your scripts) | `planka.mjs create`, `move ... In Progress` | `AB12` |

Every preset uses the branch pattern `<anything>/<code>-` and treats `.md` files as docs; the command patterns match only at the start of a command (after `;`, `&` or `|`), so `echo gh issue list` does not count. See [Trackers](#trackers) for the fields.

### Other agent apps (D49)

lean-gate is a neutral core (the rule files, the generated block in `AGENTS.md`, the CLI and the git hooks) with thin adapters per app. Until an adapter is proven (Phase 0), Claude Code is the only app with full enforcement (the plugin hooks and the panel); Codex, OpenCode, Gemini CLI and Antigravity get the instructions in `AGENTS.md` (and the `@AGENTS.md` import in `GEMINI.md`) plus the git hooks. `lean-gate adapters [--json]` reports, read-only, for each app: whether its command is found (on the PATH; Claude Code also when run from one of its shells), and for the current git repo whether the `AGENTS.md` rules block, the `@AGENTS.md` import in `CLAUDE.md` and `GEMINI.md` and lean-gate's git hooks are there, then the enforcement level and the commands that fill a gap (`lean-gate rules build`, `lean-gate hooks install`). Antigravity is found by its `antigravity` command only.

### Settings views (D51)

The same four tabs as the panel (Status, Work, Project, Rules, from `core/tabs.ts`), outside Claude Code. Every view writes the same global file, after a backup in `~/.claude/lean-gate/backups/`, through a temp file and a rename.

- **Terminal.** `lean-gate settings [--tab status|work|project|rules] [--advanced]` prints the top row and the tabs with each setting's current value and its allowed values; Simple hides the advanced items, `--advanced` shows them. In a real terminal (stdin and stdout both a TTY) it opens a numbered menu instead: pick a tab, an item and a value, confirm, and it writes; `q` quits. From the Bash tool or a script it only prints.
- **Scripts.** `lean-gate settings get <key>` prints the value in effect; `lean-gate settings set <key> <value>` checks it and prints `settings: <key> = <value> (backup <path>)` (or `(unchanged)`, with no write). A bad value or an unknown key is refused with the allowed values, exit 1.
- **Web.** `lean-gate settings --web [--port <n>]` serves a page on 127.0.0.1 only (a random port by default) and prints its link once: `http://127.0.0.1:<port>/?token=<token>`. The token is 32 random bytes and the only way in: the page needs it in the link, every API call in the `X-Lean-Token` header (compared in constant time). A Host other than `127.0.0.1:<port>` or `localhost:<port>` is refused (DNS rebinding), a change must be JSON from the page's own origin (at most 16 KB), and the page loads nothing from outside (a strict Content-Security-Policy, no caching). It stops on Ctrl+C or after 30 minutes idle.

The fields: `mode` (the master level: `off`, `warn` for Remind me, `block` for Stop me), `default_mode` (a preset or your own How careful setting, empty for none), `opencode_go` (an `opencode-go/<model>`, empty for off), `max_agents` (0 to 100), `delegate_after_lead_calls` (1 to 1000), `context_limit` (1000 to 10,000,000), `helpers.startup_notes`, `helpers.context_nudge`, `helpers.guard_hints`, `helpers.session_drafts`, `helpers.ponytail`, `panel` (retired pill and panel, see [Back to the Claude app only](#back-to-the-claude-app-only)), `panel_start`, `scope`, `quiet`, `auto_memory`, `auto_lessons`, `review_mode`, and `rules.<id>` (`off`, `warn`, `block`) and `reminders.<id>` (once, every) for a known or custom rule id. Every other item shows a line naming the command that manages it (`lean-gate board`, `lean-gate memory list`, `lean-gate scan status` and so on).

### Commands

| Command | What it does |
| --- | --- |
| `lean-gate sync init <url>` | clones your settings repo; an empty one gets your settings committed locally |
| `lean-gate sync pull [--quiet]` | fast-forwards and applies new settings (session start runs it) |
| `lean-gate sync push [--yes]` | lists what would be published; `--yes` commits and pushes after the owner's yes |
| `lean-gate sync status [--fetch]` | remote, ahead and behind, differing keys and rule files |
| `lean-gate setup [--mode <name>] [--tracker <preset>] [--path <folder>] [--yes]` | the first-run setup (dry run without `--yes`) |
| `lean-gate setup status` | what the setup has done and what is left |
| `lean-gate adapters [--json]` | what each agent app gets in this repo |
| `lean-gate settings [--tab <tab>] [--advanced]` | the four tabs with current values; a menu in a real terminal |
| `lean-gate settings get <key>`, `settings set <key> <value>` | reads or writes one setting, after a backup |
| `lean-gate settings --web [--port <n>]` | the settings page on 127.0.0.1 with a token |

## Project setup and the mandatory gate

Build step 11 (D8, D14): a folder is set up in one detect-first run, and nothing is edited, delegated or handed to an agent until it is.

### Detect first (D14)

`lean-gate project detect [--json] [--path <folder>]` reads the folder and writes nothing. It finds the type (`wordpress-plugin`, `wordpress-theme`, `wordpress-site`, `laravel-app`, `node-app`, `static-site` or `other`), the stack, the name (plugin or package name, else the folder name), new or adopted, the git remote (normalised; whether it is public is never guessed), the distribution (`wporg` from a `readme.txt` Stable tag, `npm` from a public `package.json`, `private` or `unknown`), the tracker whose paths cover it, whether it is added as a project, the How careful setting that would apply and why, the suggested rule sets (only rule sets that exist) and the `.lean-project-setup` marker, each with its evidence. Then it lists only the questions it could not answer, at most five, each with a recommended answer first (`--json` gives them in the shape of question cards). How careful to be is always confirmed.

`lean-gate project setup [--path <folder>] [--mode <name>] [--packs a,b|none] [--name <n>] [--yes]` prints the plan and the exact `--yes` command, then `registration is the owner's: run it yourself or press Register in the panel`. With `--yes` it writes, keeping everything that is there:

1. the registry entry in `~/.claude/lean-projects.json` (never twice for one folder),
2. a `folder_modes` row in the global file, by git remote when the folder has its own `.git` and a remote, else by path; none when the chosen How careful setting already applies,
3. the `lean-gate packs:` line in `AGENTS.md`, outside the generated block (merged with a `lean-gate packs:` line that is there; `AGENTS.md` is created with just that line when missing),
4. `.lean-project-setup` with the date and new or adopted.

The global file and the registry are backed up to `~/.claude/lean-gate/backups/` first and written through a temp file and a rename. A rerun prints `nothing to change: this folder is set up`. `lean-gate project status [--path <folder>]` shows whether the folder is added as a project, how careful it is and where that comes from, the rule sets and the marker. A folder counts as added only when the registry has an entry for that exact folder; a folder inside an added one shows `registered: no; inside <name> (<path>): register this folder on its own with lean-gate project setup`, and `--json` carries that parent as `inside`. Answers setup does not write (who it is for, what done means, the hosts) belong in the project's `docs/PLAN.md` as decision rows; `STARTUP.md` says how to ask them.

### The mandatory gate (D8, D65 G4)

The `lean-gate-first` rule (Stop me by default) holds every edit, agent and delegated run in a folder the rules judge until the skill is loaded and the folder is added as a project with a How careful setting; reads stay allowed. It only reminds until the machine setup mark exists, so a new user is never locked out before `lean-gate setup`. The `owner-only` rule keeps adding projects, choosing How careful, the machine setup and the approving of models with the owner: Claude may run the dry runs and show the command, the owner runs it or presses `Register this folder` in the panel. See [Rules](#rules-1).

### Commands

| Command | What it does |
| --- | --- |
| `lean-gate project detect [--json] [--path <folder>]` | what the folder is and the questions left (read-only) |
| `lean-gate project setup [--mode <name>] [--packs a,b\|none] [--name <n>] [--path <folder>] [--yes]` | the plan; `--yes` (the owner) adds the folder as a project with its How careful setting, rule sets and marker |
| `lean-gate project status [--path <folder>]` (also `lean-gate status`) | the card: whether it is added, how careful it is, the rule sets and the marker, then type, template, skills, shared folders, setup questions and what waits on you (see [The project card](#the-project-card-40)) |
| `lean-gate project check [--path <folder>]` | the two-read check (read-only; exit 1 when it fails) |
| `lean-gate project questions [--path <folder>]` | writes or refreshes `setup/questions.md` |
| `lean-gate project answer <id> <answer> [--path <folder>]` | ticks a question in `setup/questions.md` and records the answer |
| `lean-gate project list` | the registered projects as one JSON list of `{ "name", "path" }`, paths with forward slashes (read-only; exit 1 when `lean-projects.json` is not a JSON list). The Obsidian Projects pane reads it |
| `lean-gate project links [--path <folder>] [--apply]` | the skill set of the project's type linked in, and the guards shown (a dry run without `--apply`) |

## Project templates (4.0)

A template is a folder `_templates/<type>/` that holds an ICM project to copy (D49): an `AGENTS.md` that says where to look, a `CONTEXT.md` or stage folders, the docs. Its `TEMPLATE.md` says which template and which version it is:

```
---
type: wordpress-plugin
version: 1.0
---
```

`type` is the folder's own name (lower-case letters, digits and dashes, 41 characters at most) and `version` is `major.minor`. `TEMPLATE.md` describes the template and is never copied into a project. Templates are looked for in the vault's `_templates/` (the folder that holds `_lean/`, else the nearest `_templates/` above where you are, or above the project for `new` and `upgrade`), then where the command runs, then in the plugin's own `_templates/`; a vault template hides a plugin one of the same name. Only a `_templates/` outside every git repo counts (D22, the rule `_lean/` follows, see [Precedence](#precedence)): one whose folder, or any folder above it, holds `.git` (a folder, or a file, as a worktree has) came with a clone, so `list` does not show it, `new` and `upgrade` do not use it, and the search goes on upward to the workspace's. A workspace folder that is itself a git repo has no `_templates/` that counts. The plugin's own `_templates/` is not under this rule. The plugin ships none yet.

**List.** `lean-gate template list [--path <folder>]` prints each template with its version, and a folder that is not a template with the reason (`it has no TEMPLATE.md`, a folder name that is not lower-case letters, digits and dashes).

**New.** `lean-gate template new <type> <folder>` copies the template into a new or empty folder (its parent must exist). It fills nothing: a placeholder (a file whose first line is `<!-- needs-input -->`, see [Waiting on you](#waiting-on-you-d45)) stays a placeholder. It writes `template: <type>@<version>` into the frontmatter of the project's `AGENTS.md` (every other byte stays) and `setup/template.json`, one fingerprint per file as the template gave it. It refuses a folder that is not empty, an unknown template, and a template it cannot use: no `TEMPLATE.md` or `AGENTS.md`, more than 500 files or a file over 1 MB, folders more than 8 deep, or a name Windows cannot hold (a colon, a trailing dot, a device name such as `con`). Links inside a template are named and not copied, and `.git`, `node_modules` and any `_lean` folder are left out.

**Upgrade.** `lean-gate template upgrade [--path <folder>]` is a dry run. It compares the project with the newer version of its template and prints four lists:

| List | Meaning |
| --- | --- |
| `add` | in the new version and not in the project |
| `update` | the owner never changed it and the template did: the new version replaces it |
| `conflict` | both changed it: left alone (the new version is in the template folder, to merge by hand) |
| `keep` | the same in both, the owner's alone, or dropped from the new version: left alone. Nothing is ever removed |

What "never changed" means is read from `setup/template.json`, the only place the old version survives: it holds the fingerprint of every file at the version the project has. A fingerprint ignores line endings (a checkout that turned LF into CRLF is no change), and `AGENTS.md` is read without its `template:` line. A project with no `setup/template.json` (made by hand, or before it existed) only gets the files it lacks, and the dry run says so. A file that is a link, or sits under a folder that is a link, is listed as `blocked` and left alone: nothing is written through a link. Only the template's own paths are looked at, so the owner's other files are not listed. It is refused, with the reason, when `AGENTS.md` has no `template:` line, when the template is not found, and when the project is at a newer version than the template; at the same version it says `up to date`.

`--apply` first copies every file it will change (the updated ones, `AGENTS.md` and `setup/template.json`) into `backups/template-<date>-<time>/files/`, in the vault's `backups/` when the vault is a folder above the project, else in a `backups/` beside the project (never inside it), and writes `undo.json` there. Then it adds and updates the files, replaces `setup/template.json` and, last, stamps the new version into `AGENTS.md` (the stamp is the one change to a file in conflict or kept). Every check that can refuse runs before the first write, a file that changes while it runs stops it, and a run that stopped before the stamp is simply run again. It ends with the command that undoes it. `--undo` puts every backed-up file back, and moves what the upgrade added into `<backup>/undone/` (nothing is deleted), so the project is as it was, byte for byte; the record becomes `undo.undone.json`. When a file the upgrade wrote has been edited since, nothing is undone and the file is named: put it back by hand (the backup holds the old one), then run `--undo` again.

| Command | What it does |
| --- | --- |
| `lean-gate template list [--path <folder>]` | the templates found, with their versions |
| `lean-gate template new <type> <folder>` | a new project from a template |
| `lean-gate template upgrade [--path <folder>]` | the dry run: add, update, conflict and keep |
| `lean-gate template upgrade [--path <folder>] --apply` | back up, add and update, stamp the version; prints the undo command |
| `lean-gate template upgrade [--path <folder>] --undo` | restore the last upgrade from its backup |

Whether the owner should be the only one to run `--apply` and `--undo` is not decided: the `owner-only` rule does not list them (D49 says the owner decides per project).

## The project card (4.0)

`lean-gate project status [--path <folder>]` (also `lean-gate status`) is the card of a project. After the `registered:`, `mode:`, `packs:` and `marker:` lines of [Detect first](#detect-first-d14) it adds:

| Line | What it says |
| --- | --- |
| `type:` | what detection found, with its evidence |
| `template:` | the template `AGENTS.md` names, its version, and whether the template has a newer one (only when `AGENTS.md` has a `template:` line) |
| `skills:` | the skill set of this kind of project and whether it is linked here (see [Skill links and guards by type](#skill-links-and-guards-by-type-d15-d16)) |
| `shared:` | the folders `AGENTS.md` lists under `shared:` (D50), each with whether the vault's `_lean/shared/` has it |
| `setup questions:` | open and answered counts, when `setup/questions.md` exists |
| `waiting on you:` | the placeholder files (D45) |

The Obsidian plugin reads only the `registered:` and `mode:` lines; the rest are for people and agents.

### Waiting on you (D45)

A Markdown file whose first line is `<!-- needs-input -->` (a byte order mark, spaces, capitals and CRLF do not matter; the same rule as `core/placeholders.ts`) is a placeholder the owner still has to fill. `waiting on you:` lists each one by its first heading after the mark, else by its file name, in path order, at most 200. Only `.md` files are looked at, only their first 2 KB are read, at most 2000 files and 6 folders down (shallow files first); `node_modules`, `.git`, `vendor`, `_lean` and `_templates` are never entered, and a link is never followed. When a limit stops the look the card says so. The owner fills a placeholder by writing the text and deleting the mark line.

### Setup questions (D46)

`lean-gate project questions` writes `setup/questions.md` in the project: one line per question detection asks, open ones as `- [ ] <id>: <question> Options: <recommended>; <others>`. Run again it adds only the questions that are missing and changes nothing else, so lines the owner or the ICM architect wrote stay as they are. `lean-gate project answer <id> <answer>` ticks the line and writes ` Answer: <answer>` on it (replacing an older answer; one line of 1 to 200 characters; the `mode` answer must be one of the known How careful settings, and is written with its proper capitals); the file is made first when there is none. The file's frontmatter `status` is `open` while a box is empty and `done` after. The owner can also tick a box in Obsidian and write the answer after `Answer:`.

Setup resumes from the file: `project detect` leaves an answered question out and prints `answered in setup/questions.md: ...` (`--json` leaves it out of `questions` and carries the answers as `answered`), and `project setup` uses the `mode` answer in place of `--mode` (`--mode` still wins) and says so, and says how many questions are still open. An answer is written only in `setup/questions.md` (never through a link, never outside the project's own `setup/` folder): nothing in `lean-gate.json`, `lean-projects.json` or `_lean/` changes until the owner runs `project setup --yes`.

### Two-read check (D47)

`lean-gate project check [--path <folder>]` says whether a fresh helper finds where to start in two reads: the entry file (`CLAUDE.md`, else `AGENTS.md`; a `CLAUDE.md` with an `@AGENTS.md` line counts together with `AGENTS.md`, as one read) names `CONTEXT.md` or a stage folder (`stages/NN_name/`), and that file names something to read next. A name counts when it is a relative path in backticks or a Markdown link; a command in backticks (`npm test`) is not a path. It prints `two-read check: pass (CLAUDE.md, then CONTEXT.md)` or `two-read check: fail: <what is missing>` with what was read so far, and exits 1 on a fail. It writes nothing. `project setup` adds the same answer as a note when the folder has an entry file.

### Shared folders on the card (D50)

`shared:` reads the list in the leading frontmatter of the project's `AGENTS.md` (`shared: [alpha, beta]` or a dash list) and checks each folder against `<vault>/_lean/shared/<name>/`, where the vault is the nearest folder above that holds `_lean/`. It prints `in the vault`, `missing from the vault` or, with no vault above, `cannot check`. A missing folder is for the owner to make: `_lean/` is the owner's. The list counts only for a registered project (the project's folder is an exact entry of `lean-projects.json`): for one that is not, the card still shows the list and adds `not used: shared data needs a registered project (lean-gate project setup)`, because no job and no sandbox reads shared data for it.

### Skill links and guards by type (D15, D16)

`lean-gate project links [--path <folder>] [--apply]` wires a project for its type. Without `--apply` it only prints.

- **Skills (D15).** A WordPress project (`wordpress-plugin`, `wordpress-theme` or `wordpress-site`) uses the `wp` set, parked in `~/.claude/skills-off/wp/` (the folder `LEAN_SKILLS_OFF` names, as for `lean-gate pack`; park the set first with `lean-gate pack off wp` or Health's `skills-everywhere` Fix). `--apply` makes `<project>/.claude/skills` a link to it (a directory junction on Windows, which needs no rights; a symbolic link elsewhere) and adds `/.claude/skills`, anchored at the repository top with the project's path below it, to the repository's `info/exclude`, so git does not list the link. A worktree shares that file, but needs the command run in it, since git does not carry an ignored folder into a new worktree. No other kind of project is linked, and a link found in one is reported and left. A `.claude/skills` that is already a link to the parked set is left (`already links`), and so is one that is a link elsewhere, a real folder or a file. Nothing is written through a link, a `.claude` that is a link is refused, and nothing is ever removed.
- **Guards (D16).** It reads the hooks of `~/.claude/settings.json` and of the project's `.claude/settings.local.json` and sorts the edit guards (the hooks `health` calls `guards-everywhere`: on Edit or Write, naming a Laravel, `phpcs`, `node-guard`, `php-guard`, `wp-guard` or `wordpress-guard` script) by the project types they are for. A guard for this type that still sits in the global hooks is shown with the settings entry to put in the project's `settings.local.json`; one for another type is named; one already in the project's file is `attached here`. The guards are only shown: a hook in a settings file is the owner's to move, so this never writes a settings file.

## Health and housekeeping (4.0)

`lean-gate health` looks at the Claude folder (`~/.claude`, or the folder `CLAUDE_CONFIG_DIR` names), the settings in it and the launchers in `~/.local/bin`, and lists what is worth fixing in plain words (D17 to D19). It writes nothing. Each finding has an id and, where Health can do the work, one command: `lean-gate health fix <id>`. Fixes and `health housekeeping` are the owner's to run: the `owner-only` rule stops Claude from running them, since they remove files under the Claude folder. A Fix backs up what it changes before it changes it, says what it did, and says how to undo it. A Fix that would change one of the owner's files (`lean-gate.json`, `lean-projects.json`, `machine.json`, anything under `_lean/`) is printed for the owner and never run; a Fix that needs a choice is printed with its steps.

| Finding id | What it looks for | What its Fix does |
| --- | --- | --- |
| `duplicate-tools` | `ponytail@ponytail` or `wp-woo-performance-audit@wp-woo-performance-audit` switched on in `settings.json` while `lean-gate@lean-gate` is on: lean-gate carries its own copy of both, so a session loads them twice | Switches the standalone ones off in `settings.json`, after a copy of the file. Next session. |
| `skills-everywhere` | `wp-*`, `bricks-*` or `bricksextras-*` skill folders in `~/.claude/skills/`: every session lists them, in every project | Parks them in `~/.claude/skills-off/wp/` or `bricks/`, as `lean-gate pack off` does; `lean-gate pack on wp` brings them back. |
| `guards-everywhere` | A hook in the global `settings.json` that runs on `Edit` or `Write` and names a Laravel, Node or PHPCS guard (D16): every project pays for it | None: it is your choice which projects keep it. Health prints the steps (move the entry into that project's `.claude/settings.local.json`). |
| `path-local-bin` | `~/.local/bin` holds launchers, or Health wants to put one there, and the folder is not on the PATH | Yours: a PowerShell command (a profile line outside Windows) that adds the folder to your user PATH. It writes the old user PATH to `health-<date>/user-path.txt` first. Open a new terminal afterwards. |
| `launcher-<tool>` | A launcher in `~/.local/bin` (see below) whose program no longer exists, such as an `opencode` launcher left pointing at a moved `opencode-cli.exe` | Points it at the one program of that name found near the old place, in the machine scan's paths or on the PATH. Several found, none found, or a path with unusual characters: printed for you instead. |
| `path-<tool>` | The machine scan found an AI tool or CLI tool (`machine.json`), the tool is there, none of its commands (from `catalog/catalog.json`) is on the PATH, and `~/.local/bin` has no launcher for it | Makes a launcher named after its last command in `~/.local/bin` (a shell one, and a `.cmd` on Windows). |
| `moved-<tool>` | The machine scan recorded a path for a tool that no longer exists, for example after an app update moved it | Yours: `lean-gate scan` (it writes `machine.json`). |
| `old-transcripts` | Chat logs (`projects/<project>/<session>.jsonl` and the folder of that name beside it) not touched for 30 days | An archive, below. |
| `removed-worktrees` | Chat folders of worktrees that no longer exist: the name says worktree, the folder the chats ran in (read from the newest transcript) is gone while its drive is still there, and nothing was touched for a day | An archive. |
| `old-snapshots` | Undo snapshots (`file-history/<session>/`) not touched for 14 days | An archive. |
| `old-plugin-versions` | `plugins/cache/<marketplace>/<plugin>/<version>` folders that `installed_plugins.json` no longer names, of a plugin that is installed, quiet for two days | An archive. |
| `old-claude-copy` | A copy of the Claude folder beside it, such as `~/.claude.old-20261214-1151` | An archive of everything in it that an archive may hold. |
| `loose-backups` | `*.bak`, `*.bak-*` files older than 14 days at the top of the Claude folder and of `plugins/` | Moves them to `~/.claude/backups/config/` and writes a list of what moved. |
| `wp-standards-stale` | The WordPress standards were last updated more than 30 days ago (see [WordPress standards updates](#wordpress-standards-updates-40)). Title: `WordPress standards last updated N days ago` | Yours: `lean-gate standards update`, which only writes the brief for the update. `health fix wp-standards-stale` prints it and does not run it. |
| `wp-standards-missing`, `wp-standards-unreadable` | The record of that day is not there, or cannot be used (not JSON, no real date, a date in the future). Nothing can say how old the standards are | None: update or reinstall the plugin, or restore the file from git. |

### Every Fix

- **Backs up first.** A changed file is copied to `<backups>/health-<date>/` before it changes (`settings.json.<time>`, `launchers/<name>.<time>`); a Fix that only moves files (`skills-everywhere`, `loose-backups`) and one that only makes new files (`path-<tool>`) writes a list of what it did there instead (`skills-parked-<time>.json`, `config-backups-moved-<time>.json`, `launchers-<tool>-<time>.json`). It then prints what it did, the backup and how to undo it (copy the backup back, `lean-gate pack on wp`, move the listed files back, or unzip).
- **Where `<backups>` is.** `<workspace>/backups` when the folder is known: `--workspace <folder>`, else the current folder or the nearest one above it that holds `_lean/`. Without one it is `~/.claude/lean-gate/backups`, and the listing says so.
- **One at a time.** A lock file in `~/.claude/lean-gate/` stops a second Fix while one runs (a lock older than six hours is taken over). A Fix is safe to run twice: the second finds nothing left.
- **The owner's files are never written.** Every Fix declares the files it writes, and one that names an owner-only file is not run: the command for you to run is printed instead (exit 3).

### Archives (D18)

An archive Fix zips the files to `<backups>/claude-home-cleanup-<date>/<id>-<time>.zip`, reads the zip's own file list back, and compares its count with the files it meant to archive. Only a zip that holds exactly as many files is accepted; a list of what is in it (`<id>-<time>.files.txt`) is written next; then, and only then, each original is removed, after checking that it still has the size and time it had when it was listed (a file that changed, or is in use, stays). Empty folders left behind go; folders that still hold something stay. A zip that holds a different number refuses the removal and is kept as `<id>-<time>.failed.zip` for a look.

Never part of an archive, and so never removed: memory folders (any folder named `memory`), the owner's files by name (`lean-gate.json`, `lean-projects.json`, `machine.json`, `setup-done`, `migrated-3.0`, anything under `_lean/`), sign-in files (`.credentials*`), links and junctions, and names the zip's list file cannot carry (not plain ASCII, or starting with `-` or `@`). The Fix reports how many it left. To restore, unzip with the command the Fix prints (`tar -xf <zip> -C <folder>`).

The zip is written by `bsdtar` (`tar.exe` in Windows 10 and later, `tar` on macOS, `bsdtar` elsewhere); GNU `tar` cannot write one. Without it the Fix stops before anything is removed.

### The PATH and the launchers (D19)

A launcher is a one-line file in `~/.local/bin` that runs a program that is not on the PATH: `#!/bin/sh` and `exec "<program>" "$@"`, or `"<program>" %*` in a `.cmd` or `.bat`. Health rewrites or makes only launchers like that: a file with anything else in it (a second command, a pipe, an option, a long script, a binary) is left alone. A program path goes into a launcher only if it is plain ASCII with none of `"`, `$`, a backtick, `%`, `&`, `;`, `|`, `<`, `>`, `!`, `^`, `*`, `?` (a path that is not is printed for you). A rewritten launcher keeps its other bytes, its line endings and the style of its path (`/c/x`, `C:/x` or `C:\x`). Launchers Health makes carry the line `lean-gate launcher`. Changing the user PATH itself is always the owner's command.

### Housekeeping (D18, Q6)

`lean-gate health housekeeping` runs the four archive Fixes of D18 (`old-transcripts`, `removed-worktrees`, `old-snapshots`, `old-plugin-versions`) in one go. It is off until the owner adds `"housekeeping": "monthly"` (or `true`) to `~/.claude/lean-gate.json`; then it runs once in 30 days (the last run is `~/.claude/lean-gate/housekeeping-last`) and says "not due" in between. A refused archive is named, the others still run, and the last-run mark is not written, so it tries again next time. The stale copy of the Claude folder is not part of it. lean-gate does not set up the schedule; run the command from the scheduler you use (on Windows, for example, Task Scheduler monthly with `bash <plugin folder>/bin/lean-gate health housekeeping`).

### Commands

| Command | What it does |
| --- | --- |
| `lean-gate health [--workspace <folder>] [--json]` | The findings, read-only. `--json` prints `{ date, backups, workspace, findings: [{ id, title, lines, fix }] }`, where `fix` is `{ kind: "run", does }`, `{ kind: "owner", command, why }` or `{ kind: "hand", steps }`. |
| `lean-gate health fix <id> [--workspace <folder>]` | Runs one Fix. Exit 0 done or nothing left to do; 1 refused or failed (a count that differs, a `settings.json` that is not JSON); 2 unknown id or wrong arguments; 3 not run because the Fix is the owner's or needs a choice. |
| `lean-gate health housekeeping [--workspace <folder>]` | The monthly archive run, when switched on. |

## WordPress standards updates (4.0)

The WordPress standards are the guide (`skills/lean-gate/WORDPRESS.md`), the reference files under `skills/lean-gate/reference/` and the checks that apply them (`lean-gate audit security`, `audit perf`, `audit wporg` and `phpcs`). WordPress, its tools and the security reports keep moving, so the plugin records the day the standards were last brought up to date and says so once that is more than 30 days ago (3.1 D14 to D16, placed in 4.0 by D44 as a Health finding). Nothing updates on a schedule: the update is started by hand, and the guide changes only after the owner approves it.

### The record

`skills/lean-gate/reference/wp-standards.json` holds the day of the last update and the version of each tool read then:

```json
{
  "updated": "2026-11-11",
  "tools": { "wpcs": null, "plugin-check": null, "phpstan-wordpress": null }
}
```

| Field | Meaning |
| --- | --- |
| `updated` | The day, `YYYY-MM-DD`. Its first value, 2026-11-11, is the date of the last commit that changed the guide or its reference files (69e84b0), not counting this record and the note about it in `skills/lean-gate/reference/README.md`. An update sets it to the day the owner said yes to the merge. |
| `tools` | The release of WPCS (`wpcs`), Plugin Check (`plugin-check`) and phpstan-wordpress (`phpstan-wordpress`) whose notes were read at that update. `null` is "none recorded yet": the guide names no version, so the first update fills them in. A value that is not a plain version (letters, digits, `.`, `+`, `_` and `-`, up to 40 characters) shows as not recorded. |

The age is the number of calendar days from `updated` to today, in local time. 30 days is fresh and 31 is stale. A date that is no real date (`2026-02-30`), a date more than a day ahead, a file that is not a JSON object, a link, or a file over 20,000 bytes makes the record unreadable, never fresh. `LEAN_WP_STANDARDS` names another file in place of the plugin's own; the selftest points it at scratch ones, so the real date never decides a result.

### Where it shows

| Where | What it says | When |
| --- | --- | --- |
| `lean-gate health` | Finding `wp-standards-stale`: `WordPress standards last updated N days ago`, the day of that update, and the fix line `lean-gate standards update` | Over 30 days. Never when the date is fresh or the file is missing. `health --json` carries it like the other findings, with `fix` as `{ "kind": "owner", "command": "lean-gate standards update", "why": ... }`. |
| `lean-gate health` | `wp-standards-missing`, or `wp-standards-unreadable` with the reason | The record is not there, or cannot be used. Nothing can say how old the standards are, so this is its own finding. |
| Session start | `lean-gate: WordPress standards last updated N days ago: run lean-gate standards update` | See the next section. |
| `lean-gate standards status` | The day, the age, whether an update is due and the tool versions | Any time. Exit 1 when the record is missing or unreadable. |

### The nudge at session start (D14)

`scripts/session-start.mjs` adds the one line above when all of these hold, and never otherwise:

- The standards are over 30 days old, counted from the date in the record alone. The hook reads that one file and counts the days itself (`standardsAge` in `scripts/session-start.mjs`), so while the standards are fresh, or the record is missing, it runs no `lean-gate` command and makes no network call and no git call.
- The folder is a WordPress folder by the project card's own detection (`wordpress-plugin`, `wordpress-theme` or `wordpress-site`, see [The project card](#the-project-card-40)). Only a stale record runs `lean-gate standards nudge` (in the hook's own process, about 20 ms), which asks that detection. A folder that only the old shell guess in the same hook calls WordPress (a `composer.json` that mentions the word) but the card does not gets no line.
- It is a new conversation. The line is not printed on `resume` or `compact`, because that conversation saw it when it began; it is printed on `startup`, `clear` and any other start. It is one line per start.

The hook's switch `startup_notes` (under `helpers`, see [Configuration](#configuration)) turns it off with the rest of the start notes.

### The update (D15, D16)

`lean-gate standards update` never fetches, never edits the guide and never commits. Reading web pages and editing the guide are the lead session's work, so the command only writes the brief for it:

- **In the lean-gate repo** (the folder's git top level has `.claude-plugin/plugin.json` named `lean-gate` and `skills/lean-gate/`): it runs `lean-gate job new wp-standards`, so a folder `docs/jobs/<date>-wp-standards/` (`-2`, `-3` when the name is taken) is made as for every job, and writes the brief into its `CONTEXT.md` as the contract. `worker:` says it is by hand and not for `lean-gate job run`; the status stays `draft`. The date comes from that repo's own record.
- **Anywhere else** (a bare folder, another repo): the same brief is printed, with a line saying that no job was made.
- **No usable record**: it says so and stops (exit 1). A fresh record does not stop it: an early update is allowed.

The brief names:

- the date to read since (`updated`);
- the four groups of sources of D15, each with its addresses: handbooks and guidelines (the Plugin Developer Handbook, the Plugin Directory detailed guidelines, the Common APIs security pages); tool release notes (WPCS, Plugin Check, phpstan-wordpress); platform news (the make.wordpress.org/core dev notes, the WooCommerce developer blog); security write-ups (Patchstack, Wordfence, WPScan);
- the files an update may change: the record, the guide, the handbook rules, the directory guidelines, the PHPStan guide and the WooCommerce guard (copied from other repos, so updated by copying the newer file, as `skills/lean-gate/reference/README.md` says), that README, and the checks in `core/audit-cli.mjs`, `core/wporg-cli.mjs` and `core/phpcs-cli.mjs`;
- the rules: work on a branch (for example `wp-standards-<date>`), never on `main`; write each rule in our own words with its source address; write a what-changed list (each change with its file, source, the date of the source and why, then the sources that needed no change); run the selftest; ask the owner before merging and again before releasing; after the yes, set `updated` and each tool's version in the record.

### Commands

| Command | What it does |
| --- | --- |
| `lean-gate standards status` | The day of the last update, its age, whether an update is due, the tool versions and where the record is. Exit 1 when the record is missing or unreadable. |
| `lean-gate standards update` | Writes the brief for an update: a job in the lean-gate repo, else printed (see above). Changes no guide. Exit 1 when there is no usable record, or the job could not be made (the brief is printed then). |
| `lean-gate standards nudge` | What session start runs once the record is stale: prints the nudge line when this folder is a WordPress folder, else nothing. Always exit 0. |

## Configuration

Order: defaults, then the global file, then the project file. `rules`, `routing`, `agent_caps`, `helpers` and `reminders` merge per key. A wrong-typed value is ignored. A project's `.lean-gate.json` may arrive with a cloned repo, so it cannot set `mode`, `workflow`, `custom_rules`, `demo_pattern`, `person`, `trackers` or `opencode_go`; those come from the global file only (a tracker's start and sync text reaches the session prompt, which a cloned repo must not control, and `opencode_go` spends your subscription). Since 3.0 it may only raise a rule's level, never lower it (D62): a lowering is ignored, and never silently: session start shows a toast naming those rules, the top row shows `project lowering ignored n`, and the Project section lists them. A level `set-target` saves to the project file therefore only counts when it is higher than the global one; lower a rule in the global file or the panel's global target. The rule layers (see [Rule layers and git hooks](#rule-layers-and-git-hooks)) apply after both files.

| Key | Meaning | Default | Allowed | Where | Example |
| --- | --- | --- | --- | --- | --- |
| `mode` | Master level | `warn` | `off`, `warn` (Remind me), `block` (Stop me) | Global | `"mode": "block"` |
| `rules` | Level of each rule or custom rule | See the Rules tables | `off`, `warn` or `block` per rule id | Both | `"rules": {"max-agents": "block"}` |
| `custom_rules` | Your own rules | none | List of entries, see Custom rules | Global | see above |
| `routing` | Who does what: the model and effort per kind of work | read `sonnet:medium`, code `sonnet:high`, complex, review and plan `opus:high` | `model:effort` text, `free`, `go`, or `outside` (from a How careful setting: the best approved outside model) (the panel offers go only while `opencode_go` is set; with Go off a `go` value acts as `free`) | Both | `"routing": {"code": "sonnet:high"}` |
| `agent_caps` | Most agents per kind in one turn | 0 (no limit) for each | Whole number, 0 or more | Both | `"agent_caps": {"code": 3}` |
| `modes` | Your edits to the presets and your own How careful settings, by name | none | An object per setting: `scope`, `lead`, `routing`, `caps`, `hints`, `rules` (see [How careful, and the lead session](#how-careful-and-the-lead-session)) | Global | `"modes": {"Lean": {"lead": "opus:max"}}` |
| `default_mode` | How careful for a folder no `folder_modes` row matches | none (no setting: the 2.x Who does what applies) | A preset name, or the name of a setting of your own | Global | `"default_mode": "Balanced"` |
| `folder_modes` | How careful per git remote or folder; remote first, then the longest path | none | A list of `{"remote": <url>, "mode": <name>}` or `{"path": <folder>, "mode": <name>}` | Global | `"folder_modes": [{"path": "E:/work", "mode": "Lean"}]` |
| `lead` | The lead session's `model:effort` (rule `lead-only`) | empty | Set by the folder's How careful setting; a project file cannot set it | How careful | from `modes.<name>.lead` |
| `mode_name` | The name of the folder's How careful setting, for the panel and messages | empty | Set by the gate after it picks the setting, never read from a file | None | shown as `mode <name> sets this routing` |
| `max_agents` | Most Agent calls in one turn | 0 (no limit) | Whole number, 0 or more | Both | `"max_agents": 6` |
| `delegate_after_lead_calls` | Reads in a row before `delegate-more` acts | 8 | Positive number | Both | `"delegate_after_lead_calls": 12` |
| `context_limit` | Tokens the context meter and nudge count against | 300000 | Positive number | Both | `"context_limit": 500000` |
| `workflow` | Note added to the session prompt | empty | Text, cut at 600 characters | Global | `"workflow": "Plan, build, test."` |
| `person` | Your name in card branches: fills `{person}` in a tracker's `branch` | empty | 1 to 40 letters, digits, `.`, `_` or `-` | Global | `"person": "nick"` |
| `trackers` | Card trackers and the folders they cover, for the Tracker rules and panel section | none | Up to 20 entries, see Trackers | Global | see Trackers |
| `opencode_go` | The OpenCode Go model, your subscription; empty keeps Go off. The panel switch is `wf-go` | empty (off) | Empty text, or `opencode-go/<model>` (1 to 60 letters, digits, `.`, `_` or `-` after the slash) | Global | `"opencode_go": "opencode-go/glm-5.3"` |
| `release_commands` | Commands for release steps with no built-in command (`svn-deploy`, `deploy`, `build-zip`, ...) or your own step names; never read from a repo (D20) | none | An object of step name to a shell command; it runs with `LG_VERSION` and `LG_TARGET` set | Global | `"release_commands": {"deploy": "rsync -a dist/ host:/srv/app"}` |
| `review_mode` | Who reviews a release (D45; see [Releases](#releases)) | `main+second` | `main+second`, `main`, `outside-first`, `two-outside` | Global | `"review_mode": "outside-first"` |
| `auto_memory` | Claude records project memory by itself | false | true or false | Both | `"auto_memory": true` |
| `auto_lessons` | Claude records lessons by itself | false | true or false | Both | `"auto_lessons": true` |
| `phpcs_standard` | The PHPCS standard | `WordPress` | A standard name, 3 to 30 letters or `-` | Both | `"phpcs_standard": "WordPress-Extra"` |
| `helpers` | The shell helper switches | all on | `startup_notes`, `context_nudge`, `guard_hints`, `session_drafts`, `ponytail`: true or false | Both | `"helpers": {"context_nudge": false}` |
| `state_file` | The state file the gate watches | empty (any HANDOFF or STATE .md) | A path suffix such as `docs/PLAN.md` | Project (the panel saves it there) | `"state_file": "AGENTS.md"` |
| `demo_pattern` | Regular expression of paths a public repo must not receive | `(^\|/)(demos?\|examples?\|samples?\|screenshots?\|scratch\|backups?\|fixtures)/\|\.(zip\|sql\|log\|env)$` | A valid regular expression | Global | `"demo_pattern": "(^\|/)demo/"` |
| `reminders` | How end-of-turn reminders repeat | none (every rule: once) | per rule id: once or every | Both | `"reminders": {"tests-before-done": "every"}` |
| `scope` | Which folders session rules judge | `projects` | projects or everywhere | Both | `"scope": "everywhere"` |
| `quiet` | Remind me hits without a pop-up | false | true or false | Both | `"quiet": true` |
| `panel_start` | How the panel opens at session start | `closed` | details, compact or closed | Both | `"panel_start": "closed"` |
| `panel` | Claude app pill and panel (retired in 4.0, D43) | false | true or false | Both | `"panel": true` |

Everything the panel does maps to one of these keys, so a hand-edited file and the buttons never disagree. The panel writes the file with the rest of your keys kept. A file that is unreadable or not a JSON object is never overwritten (a toast says so).

A complete example:

```json
{
  "mode": "block",
  "rules": { "tests-before-done": "warn", "max-agents": "block" },
  "routing": { "code": "sonnet:high", "complex": "opus:high", "read": "haiku:low" },
  "agent_caps": { "code": 3, "complex": 2 },
  "max_agents": 6,
  "delegate_after_lead_calls": 8,
  "context_limit": 300000,
  "auto_memory": true,
  "reminders": { "tests-before-done": "every" },
  "scope": "projects",
  "panel_start": "details"
}
```

### Trackers

`person` and `trackers` live in the global file only. A project's `.lean-gate.json` drops both, because the `start` and `sync` text of a tracker reaches the session prompt. Each entry of `trackers` has these fields (all text unless noted; the patterns are case-insensitive regular expressions):

| Field | Meaning |
| --- | --- |
| `name` | The tracker's name, shown in the panel and in messages (up to 60 characters). |
| `paths` | A list of folders (up to 20). A folder is in the tracker when its path equals one of them or is under it, matched on folder boundaries and case-insensitively. |
| `start` | Hint text: the command that starts a session on the cards. Shown in messages and the session-start note. |
| `sync` | Hint text: the command that mirrors the docs to the tracker. |
| `start_match` | Pattern for the shell command that counts as the start (`tracker-card-first`). |
| `claim_match` | Pattern for the shell command that counts as claiming a card: creating one or moving one to In Progress (`tracker-card-first`). |
| `code` | Pattern for a card code, for example `EN\d+` (`tracker-git-codes`, `tracker-brief`, the panel's card list). |
| `branch` | Pattern for a card branch. `{person}` is filled from `person` and `{code}` from `code`. |
| `docs` | Pattern for paths that are docs, so editing or committing only those needs no card. |
| `mirrored` | Pattern for the docs the tracker mirrors (`tracker-sync-after-push`). |
| `sync_match` | Pattern for the shell command that counts as a sync (`tracker-sync-after-push`). |

A pattern left out skips its half of a check. A pattern that is not a valid regular expression drops the whole tracker, and a `branch` that needs `{person}` or `{code}` while that value is not set is left out. At most 20 trackers count. The Nashenski hub's, with Planka:

```json
"person": "nick",
"trackers": [{
  "name": "Nashenski Planka",
  "paths": ["E:/Claude Sessions/Nashenski", "E:/Claude Sessions/NashenskiBiznes"],
  "start": "node planka/planka.mjs start <commerce|pro|engine|biznes>",
  "start_match": "planka\\.mjs[\"']?\\s+start\\b",
  "claim_match": "planka\\.mjs[\"']?\\s+(create\\b|move\\s+\\S+\\s+[\"']?In Progress)",
  "code": "(CM|PR|EN|BZ)\\d+",
  "branch": "^{person}/{code}-",
  "docs": "\\.md$",
  "mirrored": "(^|/)(docs/[^/]+\\.md|CLAUDE\\.md|[^/]*-(INDEX|HANDOFF|PLAN|RULES)\\.md)$",
  "sync": "node planka/sync.mjs <project>",
  "sync_match": "planka/sync\\.mjs"
}]
```

With it, an edit under those folders before `planka.mjs start` and a card claim gives a reminder, a commit on `nick/EN8-fibank` with the subject `EN8 add the Fibank courier` passes, and a push of mirrored docs asks for `node planka/sync.mjs` afterwards.

### Files

| File | Holds |
| --- | --- |
| `~/.claude/lean-gate.json` | Everything you set in the panel. The panel writes it; you can edit it by hand. (`CLAUDE_CONFIG_DIR` replaces `~/.claude` for the panel.) |
| `~/.claude/lean-gate.json.reset-bak` | The global file as it was before the last `set-reset`. |
| `~/.claude/lean-gate.json.import-bak` | The global file as it was before the last `set-import`. |
| `lean-gate-settings.json` | In the current folder: the file `set-export` writes and `set-import` reads. |
| `<project>/.lean-gate.json` | Per-project tuning. It cannot set `mode`, `workflow`, `custom_rules`, `demo_pattern`, `person` or `trackers`. |
| `~/.claude/lean-violations.tsv` | The rule hit log: time, folder, rule, action (`block` for Stop me, `warn` for Remind me, or `allow-once`), detail. Trimmed to its last 2000 lines at session start. `lean-gate stats` and the Rule stats section read it. |
| `~/.claude/lean-projects.json` | The project registry: name, path, aliases. |
| `~/.claude/lean-review/` | The review marks, one small file per repo, kept outside the repo so they never ship in a zip. |
| `~/.claude/lean-gate/memory/<project>/` | Project memory: `notes.md`, `notes-archive.md`, `links`. The `LEAN_MEMORY` variable moves the root. |
| `~/.claude/lean-gate/housekeeping-last`, `health.lock` | `lean-gate health housekeeping`: the date of its last run, and the lock that keeps two Fixes from running at once. |
| `<workspace>/backups/health-<date>/`, `claude-home-cleanup-<date>/` | What `lean-gate health fix` leaves: copies of changed files and lists of moves (`health-`), the zips and the lists of what is in them (`claude-home-cleanup-`). Without a workspace they are under `~/.claude/lean-gate/backups/`. |
| `~/.claude/.ponytail-active` | Ponytail's level: off, lite, full or ultra. |
| Plugin data folder (`~/.claude/plugins/data/lean-gate-*`) | `LESSONS.md` and `LESSONS-ARCHIVE.md`, the session drafts in `sessions/`, `last-full-review` (one line per repository), `gain.tsv`, and the marks the hooks keep (`nudge-*`, `guard-*`, `setup-nag-*`). Session start deletes the `guard-docs-*`, `guard-test-*` and `nudge-*` marks older than 7 days (`setup-nag-*` stays: it counts setup reminders per project) and moves session drafts older than 30 days to `sessions/archive/`. Survives plugin updates. Never leaves your machine. |
| `<project>/.lean-project` | The delegation choice, `key=value` lines (see the `delegate` command): `delegate=on\|off` and `prefer.read\|code\|review=<ids>` (4.0), or the old `runner=`. An `opencode_model` value must look like `opencode/<name>` or `opencode-go/<name>`; anything else is ignored and the default is used. |
| `<project>/.lean-project-setup` | A date and "new" or "adopted": proof the setup cards were run. The session-start hook reminds in up to three sessions until it exists. |
| `<project>/setup/questions.md`, `<project>/setup/template.json` | 4.0: the open and answered setup questions (`lean-gate project questions`, `answer`), and the fingerprint of every file the project's template gave it (`lean-gate template new`, `upgrade`). Both are the project's own: no command writes them anywhere else. |
| `<workspace>/backups/template-<date>-<time>/` | What `lean-gate template upgrade --apply` leaves: `files/` (every file it changed, as it was), `undo.json`, and after `--undo` the added files in `undone/`. In the vault's `backups/` when the vault is above the project, else a `backups/` beside the project. |
| `<project>/docs/BOARD.md` | The shared board. In a git repo it is the main checkout's `docs/BOARD.md`, so every worktree shares one; `LEAN_BOARD` overrides the path. `board archive` appends it to `BOARD-ARCHIVE.md` beside it. |

## CLI reference

The `lean-gate` command is on Claude's PATH while the plugin is enabled. You can run it too: `bash <plugin folder>/bin/lean-gate`. Since 4.0 the commands run in Node, and so do all six hooks. Git Bash is still needed for `bin/lean-gate` itself, for `lean-gate audit perf` (the vendored `scan.sh`) and for custom release steps (`release_commands`). With no or an unknown command it prints its usage. Details for Claude: `skills/lean-gate/TOOLS.md`.

| Command | Forms | What it does |
| --- | --- | --- |
| `map` | `map <file>`, `map <dir> [min]`, `map predict <file>` | Outline with line ranges (markdown headings; classes and functions in code). For a folder: files of `min` lines or more (default 300), largest first. `predict`: files that changed in the same commits as the file over the last 10 commits, with their maps. Example: `lean-gate map src/big.php`. 4.0: `map` runs in Node (no Git Bash needed) and prints what the shell version printed, on every file of this repository and a sample of 2,700 files of the workspace. A `min` that is not a whole number is refused with a sentence (the shell version printed an error per file), and a signature is cut at 110 bytes without leaving half of a character (awk left it). A file over 64 MB gets `(file too large to outline)`. |
| `toc` | `toc <file>... [--force]` | Build or refresh the contents table between `<!-- toc -->` markers. Files under 80 lines are skipped unless `--force`. Example: `lean-gate toc docs/MANUAL.md`. 4.0: runs in Node. The file is replaced through a temp file beside it, keeping the line end each line had (a CRLF doc stays CRLF; the shell version made it LF), and is left alone when the table would not change. The file is handled as bytes, so a line that is not UTF-8 comes back as it was. The tables it makes are the shell version's, checked on 1,033 markdown files. |
| `cost` | `cost [dir]` | Tokens auto-loaded every session, the startup baseline from recent sessions, every doc with flags (`NEEDS TOC`, `STALE TOC`, `STATE FILE OVER 60 LINES`), and lines duplicated across files. The session-start hook is measured without the start card it prints in project folders (`cost` calls it the `routing card`); the card gets its own line. The whole start (with ponytail) is budgeted in `lean-gate tokens`. 4.0: runs in Node. Paths come out as `E:/...` (the shell version showed Git Bash's `/e/...`). The hook is measured by running `scripts/session-start.mjs` when there is one, else `scripts/session-start.sh` through bash; with neither it says `SESSION-START HOOK: not measured`. The duplicate lines are the same set the shell version found, listed in the order they were first seen, 10 at most, with the count of all (awk printed them in its own hash order, which changes between awks). A line counts from 50 bytes, as before. |
| `ignore` | `ignore [dir] [--apply]` | Proposes `.ignore` lines for a workspace folder (default `.`), which ripgrep reads, so Grep and Glob skip those paths and the session stops paying for them. Adds `/<Name>/` for a child folder over 5000 files that is not an added project and holds none; `!/<Name>/` for a child folder that is a git repo of its own (a `.git` folder, not a worktree's `.git` file) that the folder's `.gitignore` hides (a whitelist hub repo), so its code is searchable again; and always `backups/`, `archive/`, `releases/` and `*.zip`. A dry run prints `ignore: dry run; lean-gate ignore --apply appends these lines to <dir>/.ignore:` and the lines; `--apply` appends only the lines the file lacks (`ignore: appended to <file>:`), and a second run says `ignore: <file> already has every line`. A folder that does not exist: `lean-gate: ignore: <dir> is not a folder`. Real cases: a workspace folder of about 250k third-party files, and a hub whose whitelist `.gitignore` hid every product repo from Grep. Example: `lean-gate ignore "E:/Claude Sessions" --apply`. 4.0: runs in Node. The folder prints as `E:/...`; ripgrep is still asked to count (stopped at 5001 files) and a ripgrep that fails or is missing is replaced by a count of its own that skips the same folders. `--apply` appends in one write with the file's own line ends (a CRLF `.ignore` stays CRLF), after a line end if the last line had none. |
| `selftest` | `selftest` | Checks the tool on this machine, including that this manual names every rule, config key, command and panel button. |
| `sessions` | `sessions [n] [--here]` | The newest session drafts: date, project, path. `--here` keeps this project's only. Newest by the date in the draft's name; one pass over all drafts, so it stays fast as they pile up. 4.0: runs in Node; only the first 64 KB of a draft is read (its `Project:` line is at the top), and the path shows as `C:/Users/...`. |
| `review-scope` | `review-scope [--full-done]` | The code changed since the last release tag, and whether a full review is due (a new major version, or 5 or more minor releases since the last full one); after the "Full review due" line, `Cards in this release: CM2 EN8 EN10` lists the card codes (two to four capitals and a number) that start commit subjects since the last tag, sorted by prefix then number, and nothing when there are none. `--full-done` records one. Pre-release tags (`v1.0.0-beta.2`) sort before their release, and the record lives in the plugin data folder, also when run from the Bash tool or the panel. Needs a release tag. 4.0: runs in Node (git is the one program it starts, with an argument list). `--full-done` replaces the record through a temp file and reads it again if another run changed it meanwhile. |
| `board` | `board`, `board <id>`, `board add <id> <title>`, `board move <id> todo, doing, blocked or done [why]`, `board note <id> <text>`, `board files <id> <paths>`, `board verdict <card> accepted, fixed or redone [why]` (the lead's accept, fix or redo on a delegated run, see [Delegation cards, accept, fix or redo, and lessons](#delegation-cards-accept-fix-or-redo-and-lessons)), `board archive [--force]`, `board export [ids]` | The shared task board. No argument: columns and the latest notes, and an archive hint when every card is done or the board passes 60 lines (`Archive hint: every card is done. Run lean-gate board archive ...`). With an id: that card's history. `add` makes a card, `move` changes its status (a reason after blocked shows on the card), `note` posts a one-line fact, `files` records the files a card changes (paths with spaces work); `move ... done` runs `check gate` on them. A repeat of the same writer's newest line for that card (same verb, same text) is skipped, so a retry does not post twice; a status that comes back (doing, blocked, doing) is written. `archive` appends the board verbatim to `BOARD-ARCHIVE.md` beside it (`# Board archive` on creation, each board under `## Archived YYYY-MM-DD HH:MM`) and removes `BOARD.md`; it is refused while a card is doing or blocked (it lists them, then says to finish them or archive anyway with `--force`). `export` prints markdown for a tracker card comment and writes nothing: one `- **<id>** <title>: <status> (<owner>): <why>` line per card (every card when no id is given) and one `  - <who>: <note>` line per note; an unknown id prints `no card <id>` on stderr and exits 1. The board file is `LEAN_BOARD` when set, else `docs/BOARD.md` of the main checkout (the parent of `git rev-parse --git-common-dir`), so every worktree shares one board; a submodule or bare repo uses its own top level, and outside git it is `docs/BOARD.md` here. That path applies to `board`, `check gate` and `handoff`. `LEAN_AS` is the writer's name (default `lead`). 4.0: the board runs in Node (no Git Bash needed). A line is written with one append, so two writers at once never lose or cut a line, and the first writer to make a new board makes its header. `archive` writes `# Board archive` when it makes `BOARD-ARCHIVE.md` (the shell version never did, though this manual said it did). A `verdict` that records a lesson exits 0 (the shell version exited 1 when the same why was a second sighting and the machine had no scan file). `board`, `board <id>` and `board export` print what they printed before. |
| `check` | `check gate <id> [files...]` | Run the done gate by hand: `php -l` and, when installed, `phpcs` with the `phpcs_standard` setting (or the project's `phpcs.xml`). PHP and PHPCS are found as `lean-gate phpcs` finds them (Laragon, the global Composer bin, `./vendor/bin`). A failure sends the card back to todo with the output on the card. 4.0: runs in Node, with no shell (on Windows Composer's `phpcs` script runs as `php <script>`). The tool output has no carriage returns, a file named like an option is passed as `./name`, and a card id with a space or a `|` is refused (the shell version wrote it into the board). |
| `handoff` | `handoff [docs/PLAN.md]` | Prints a draft of the state file: branch, next open tasks (the first three `- [ ]` lines of the plan), cards in flight, sorted. Writes nothing. 4.0: runs in Node. |
| `audit` | `audit waste [dir] [--apply]`, `audit security [dir or files...]`, `audit perf [dir or files...]`, `audit wporg [dir or zip]` | `waste`: comment blocks of 8 or more lines (never a block that starts on line 1 or 2: a file header, which some scripts print as their usage), debug `error_log()` calls and repeated hooks; dry run unless `--apply`, which moves comment blocks verbatim into `docs/ARCHIVE.md` (git repos only). `security`: read-only scan of PHP and JS for WordPress anti-patterns (unescaped output, SQL without `prepare`, missing nonce or capability checks). `perf`: performance and HPOS scan of WordPress and WooCommerce code. Pass the files `review-scope` lists at release. | `wporg`: the WordPress.org review checks on a plugin folder or its release zip (see WordPress checks). 4.0: all four run in Node (`core/audit-cli.mjs`, `core/wporg-cli.mjs`) and print what the shell versions printed, much faster; `perf` still runs the vendored `scan.sh`, through the bash that Git for Windows brings. The `waste` header names the folder in Windows form (`E:/...`), and `wporg` reads a zip's size from its own directory, so the 100 MB cap holds without `unzip`, and counts a short description in characters, not bytes. Review fix: `waste --apply` rewrites only the files `git ls-files` lists, since a change to any other cannot be reverted (the blocks of an untracked file are still listed, and one line names the files left alone: `Not moved, git does not track these files so it could not revert them: ...`; `git add` them first to move theirs), and it keeps every byte it does not move, also in a file that is not UTF-8 (it is read and written as bytes, and the archive holds each block's own bytes). When git cannot list its files nothing is changed.
| `frontier` | `frontier [docs/PLAN.md]` | The decisions to ask now (status open, every prerequisite decided) and what waits on them. 4.0: runs in Node; checked against the shell version on 300 random plan tables. |
| `lesson` | `lesson "<text>" [--mode M] [--project P]` | Records a lesson. The second sighting of the same text becomes a line under "Local rules" and its entries move to `LESSONS-ARCHIVE.md`. 4.0: runs in Node. The entry is one append; a promotion adds the entries to the archive first and then replaces the file through a temp file, so a stop in between leaves an entry in both places and never in neither. The line ends of the file stay (a CRLF file stays CRLF). A text that is empty after its line ends are taken out is refused, and a `|` in `--project` or `--mode` is dropped, so it cannot split the line. Git Bash no longer turns a text that starts with `/` into a Windows path. |
| `lessons` | `lessons`, `lessons review [days]`, `lessons drop "<text>"`, `lessons export <file> [--force]` | No argument: the local rules and where the lessons file is. `review`: unpromoted lessons older than `days` (default 14), a whole number. `drop`: move the entries with that text to the archive, marked superseded (never deleted). `export`: write the lessons as a markdown note with frontmatter, for example into a vault; an existing note is kept without `--force`. 4.0: runs in Node, checked against the shell version on 12 random runs of 60 commands (same output, same lessons file, same archive). A lessons file with CRLF line ends is read like any other (the shell version listed no rules and no entries for it), and an `export` into a folder that is not there fails (the shell version said `exported`). |
| `delegate` | `delegate config`, `delegate set <key> <value>`, `delegate check`, `delegate pick`, `delegate run <brief> <output> [read\|code\|review\|free\|go] [model]`, `delegate trial <model>` | Sends bulk work to the helper this project chose. The choices of the `runner` key are `none` (Claude does the work) and `opencode` (free OpenCode models, or OpenCode Go while `opencode_go` is set); the llama, ollama, unsloth, aider and goose helpers and their keys were removed in 2.0, and a `.lean-project` that still names one prints `lean-gate: runner <name> in .lean-project was removed in 2.0; falling back (runners now: none, opencode)` and falls back. `config` shows the choice, or says `no delegation choice for this project: ask the user (none or opencode), then 'lean-gate delegate set runner <value>'`, then a line `OpenCode Go: <model or off> (global; the panel's Workflow and limits switches it)`. `set` saves a key in `.lean-project`: `runner` (none or opencode), `fallback` (opencode or none, default opencode) and `opencode_model` (an `opencode/*-free` model, or an `opencode-go/*` model while Go is on; otherwise it says `delegate set: OpenCode Go is off ...`); another value or key is refused. The program that runs and whether it may act without asking are global only, since a repo's `.lean-project` could otherwise name its own program: `opencode_cli` (a path) and `opencode_auto` (true lets OpenCode act without asking; off by default) live in `~/.claude/lean-gate.json`, and `set` refuses both. Those keys in a `.lean-project` are ignored. `check` says whether the helper is up, or `<runner> is not available: delegation falls back in order (<chain or none>)`. `pick` prints the helper in use now (first one up in the fallback order, else none). `run` writes the answer to a file and prints `delegated to opencode (<model>): N tokens in <out>. Verify it before using it.`; exit status 3 means no helper is up, so Claude does the work. The optional band (`free` or `go`) forces OpenCode whatever the project's `.lean-project` says (this is the gate's Who does what speaking). `go` needs `opencode_go` set, else it stops with `delegate run: OpenCode Go is off (turn it on in the panel, Workflow and limits, or use free)`; a go run tries the Go model first, then the free model (Go has 5-hour, weekly and monthly limits), then exits 3. `free` uses the project's `opencode_model` if it is an `opencode/*-free` model, else the default `opencode/deepseek-v4.1-flash-free`. A model after the band is tried first for that run only, then the band's own models: it must belong to the band (`go`: an `opencode-go/` model, `free`: an `opencode/*-free` model), else the run stops with `delegate run: the model must belong to the tier ...`. The 3.0 build uses it to pick `opencode-go/kimi-k3.1-pro` for bulk code and `opencode-go/gemini-4-argon` for reading while `opencode_go` names another default. With no band the project's helper chain applies as before, and its `opencode_model` may be an `opencode-go/` model only while Go is on (otherwise the free default is used). The OpenCode CLI is found in the desktop app folder, then as `opencode` on the PATH (macOS, Linux, npm installs). Since 3.0 every run is sandboxed: the brief and the files it names with `@file <path>` lines are copied into a temporary folder and the model starts there (secret files and paths outside the project are refused). A kind of work (`read`, `code`, `review`) runs the machine's chain for it, and once `~/.claude/lean-gate/machine.json` exists every run, bands included, uses only approved models that passed a `delegate trial` try-out (see [Machine scan and delegation](#machine-scan-and-delegation)). Examples: `lean-gate delegate run brief.md answer.md`, `lean-gate delegate run brief.md answer.md go`, `lean-gate delegate run brief.md answer.md code`. 4.0 (P8 batch 5): runs in Node, with no shell and no Git Bash (`core/delegate-cli.mjs`, the rules in `core/delegate.ts`); with no node it says `node not found, so no outside delegation: do the work here` and exits 3. It prints what the shell version printed on every path tried against it (no `.lean-project`, off in each spelling, prefer lists, the chains for read, code and review, a suspended OpenCode, every scope, the bands, an open card, a refused sandbox path, a try-out, and a job's whole life), except: paths print as `E:/...`, and a card's `files` list keeps a path that starts with `/` (Git Bash rewrote it); `set` keeps the file's other lines as they were (a CRLF file stays CRLF) and writes the new line on a line of its own (the shell glued it to a last line that had no line end), and refuses a value with a line break (it would have written a second line into the file); a `prefer.<kind>` line keeps its last entry when the file has no line end after it (the shell dropped it); an `opencode_model` is one word; `opencode_cli`, `opencode_auto`, `opencode_go` and `opencode_unconfined` are read from the top level of the global file as a JSON object, and only as the right kind of value (`true` is the boolean, not the word); a `.lean-project` that is a link, a folder or over 64 KB is not read and counts as `delegate=off` (a cloned repo could point it at a secret); a helper is not started when its answer file cannot be written, and one that runs 30 minutes is stopped and counts as no answer. See [Sandboxed runs](#sandboxed-runs) for how a helper is started. |
| `pack` | `pack status`, `pack on <name>`, `pack off <name>` | Skill sets and plugins that stay off until needed (names: bricks, wp, ui-ux). Takes effect in the next session. |
| `vendor` | `vendor status`, `vendor update ponytail`, `vendor update icm`, `vendor retire` | `status`: vendored versions and which standalone plugins are still enabled. `update`: fetch the latest ponytail (needs `gh`) or icm-architect into `vendor/`; review the diff, run the tests, commit. `retire`: switch off the standalone plugins the hub contains (the old `settings.json` is kept as `settings.json.bak`; a later run keeps the first backup). |
| `phpcs` | `phpcs status`, `phpcs [files...]`, `phpcs fix [files...]` | PHP_CodeSniffer with the WordPress standard. `status`: version and whether the standard is installed. Without files: PHP changed since the last tag plus uncommitted ones. `fix` uses PHPCBF. Finds Laragon PHP and a global Composer install when they are not on the PATH. It reads `phpcs_standard` from `.lean-gate.json` in the current folder, then the global file. 4.0: runs in Node; on Windows Composer's `phpcs` script is started through `php`, never a shell, and the exit code is phpcs's own (1 or 2 for findings; 3.0 gave 123). |
| `icm` | `icm links [root]`, `icm index <folder>`, `icm viz [root]` | The ICM checks on a hub project (needs Python 3). `links`: every relative link and input path that does not resolve; exit 1 if any. `index`: write `_index.md` in the folder. `viz`: draw the workspace as one interactive graph. |
| `memory` | `memory add "<text>" [--tag decision, state, link or note] [--project P]`, `memory list`, `memory recall`, `memory forget <n>`, `memory link <other>`, `memory unlink <other>` (layers replace links), `memory index`, `memory add ... --layer group|group:<name>|pack:<name>`, `memory layers`, `memory merge [--apply]`, `memory inbox [--line]`, `memory done <file>` (see [Memory: three homes and layers](#memory-three-homes-and-layers)), `memory projects` | Per-project memory. `add` writes a dated note; with `--tag decision`, when the git top (else this folder) has `docs/PLAN.md`, a `*PLAN*.md` at the top or a `docs/*PLAN*.md`, it also prints (for `docs/PLAN.md`, else the newest versioned plan named `PLAN-<n.n>.md`, compared by file name, so `PLAN-4.0.md` at the top beats `docs/PLAN-3.1.md` and `PLAN-runners.md` never counts) `Also record it in <file>'s decision log: the repo is the source of truth.` `list` numbers the notes. `recall` prints the notes plus the newest three of each linked project. `forget` moves note n to `notes-archive.md`. `link` and `unlink` tie projects together (both need notes). `index` is the one line session start prints. `projects` lists every project with its note count. The project is the git top-level folder name, lowercased. 4.0: runs in Node (`core/memory-cli.mjs`, no Git Bash needed) and prints what the shell version printed, checked on 152 cases (every subcommand, 16 odd project names, a vault, the default store). The lookup is as it was (D36): `LEAN_MEMORY`, then the nearest `_lean/notes/` above the folder, then `~/.claude/lean-gate/memory`. Differences: `recall` exits 0 (the shell version exited 1 whenever the project had no `links` file); a note added to a `notes.md` that has no final line end starts on its own line (the shell version glued it to the last note); a hand-edited `links` line that is not a project key (`../x`) is skipped; a number too big for `forget` says `no note N` without bash's own error line in front. |
| `gain` | `gain [dir]` | Appends one line per run to `gain.tsv` in the plugin data folder: date, project, auto-loaded tokens, session-start hook tokens (without the skill block it loads), change since the last run for that project. Run it before and after a change to the guides. 4.0: runs in Node (`core/gain-cli.mjs`) and prints what the shell version printed; the file shows as `C:/...`. It measures the session-start hook by running it, so it needs `scripts/session-start.mjs` or a bash to run `session-start.sh`, and says so when it has neither (it then writes nothing). |
| `rules` | `rules show`, `rules build [--dry-run]`, `rules check [--quiet]`, `rules waivers [base]` | The rule layers (see [Rule layers and git hooks](#rule-layers-and-git-hooks)): what loads and how it resolves, the generated block in `AGENTS.md` (with the board, lesson and cheapest-way-to-work cards; `build` also adds the `@AGENTS.md` import to `CLAUDE.md`, and to `GEMINI.md` when it exists), whether that block is stale (exit 1), and the waivers since a tag. Needs node; without it the command says so and exits 0. |
| `hooks` | `hooks install`, `hooks uninstall`, `hooks status` | The git `pre-commit` and `pre-push` hooks that check the changed lines, chaining any hook already there. |
| `migrate` | `migrate`, `migrate --apply`, `migrate --undo`, `--workspace <dir>` | The 2.x to 3.0 migration (see [Migrating from 2.x](#migrating-from-2x)): a dry-run report, then the conversion after a verified backup, and the undo. Needs node. |
| `runner` | `runner list`, `runner spec <name> <model> <out> <opencode-cli> [auto]` | 4.0 P3: the helper adapters (see [Helpers: adapters as data](#helpers-adapters-as-data-40)). `list` shows each one and where it comes from; `spec` is what `delegate run` uses to build a run. Needs node. |
| `job` | `job new <short-name> [--kind read\|code\|review]`, `job list`, `job run <job> [model]`, `job stage <NN or name> [model]`, `job verdict <job> accepted\|fixed\|redone [why]`, `job check <job>`, `job archive [--days 30] [--apply]` | 4.0: a delegated job as a folder, `docs/jobs/YYYY-MM-DD-short-name/` (a `<job>` is that folder name, or the name after the date when only one job has it), with its contract (`CONTEXT.md`), `output/` and `check.md` (see [Jobs as folders](#jobs-as-folders-40)). `new` makes the folder from the template; `list` shows each job's status, kind, input and output counts and check; `run` checks the contract, sends the helper only the files its Inputs list names (through `delegate run`) and leaves the job waiting for your accept, fix or redo (exit 3: the check failed or no helper answered; 4: an accept, fix or redo is owed first); `stage` makes that job for one stage of `stages/NN_name/` (its Reads, and the newest run of the stage before) and runs it, and an accepted job hands its answer on to the stage's `outputs/` (D48); `verdict` writes `check.md`, the status and the accept, fix or redo on the board card; `check` prints the first line of `check.md`. An Inputs path under `_lean/shared/` is read from the vault, and only for a folder the project's `AGENTS.md` lists under `shared:` (D50). `archive` moves the accepted jobs older than N days (default 30) to `archive/jobs/` by one rename, a dry run unless `--apply` (D31; failed, open, waiting and running jobs stay). Needs node. 4.0 (P8 batch 5): `run`, `stage` and `verdict` run in Node too (`core/jobs-cli.mjs` calls the delegate and the board itself), with the shell version's output and exit codes on a job's whole life (a stand-in helper, a redo, an accept, fix or redo with and without a why, two stages and a hand-on). An unknown or missing subcommand prints the list of subcommands and exits 1. |
| `move-to-vault` | `move-to-vault [--path <workspace>]`, `--apply`, `--undo` | 4.0: copy the settings and standing rules into `<workspace>/_lean/`, keeping the originals, and the byte-for-byte undo (see [Settings in the vault](#settings-in-the-vault-_lean-40)). The owner runs `--apply` and `--undo`. Needs node. |
| `mode` | `mode [show [folder]]`, `mode scope [folder]`, `mode list`, `mode use <name> --default\|--here\|--path <folder>\|--remote [<url>]`, `mode forget ...`, `mode edit <name> <key>=<value>...`, `mode reset <name>` | How careful a folder is (see [How careful, and the lead session](#how-careful-and-the-lead-session)): which setting applies and why, the presets and your own settings, assigning folders and remotes, editing. Writes only `~/.claude/lean-gate.json`, after a backup. |
| `scan` | `scan`, `scan status`, `scan approve --proposal\|<id>...\|--for <kind> <id>`, `scan approved <id>`, `scan revoke <id>`, `scan demote <kind> <id> [--undo]`, `scan tools confirm <name>...\|all`, `scan model <id>`, `scan can-run <id>`, `scan chain <kind>`, `scan trial-brief`, `scan trial-record <id> <answer>`, `scan sandbox <brief> <project> <dir>`, `scan env`, `scan versions [dir]` | The machine scan (see [Machine scan and delegation](#machine-scan-and-delegation)): finds AI tools, models and toolchains from `catalog/catalog.json`, writes `~/.claude/lean-gate/machine.json`, and keeps the approved list, preferences, try-outs and confirmed tools. |
| `tokens` | `tokens [report] [--days <n>] [--project <name>]`, `tokens --line`, `tokens ledger [--n <n>]` | Token savings (see [Tokens: session start, ledger and limits](#tokens-session-start-ledger-and-limits)): the session-start size against its 1500-token budget, what delegated runs kept out of Claude (the ledger in the plugin data folder), and the MCP servers that load at start with unpinned ones flagged. `--line` is the panel's status line. Needs node. 4.0: runs in Node (`core/tokens-cli.mjs`); the ponytail hook is measured through `scripts/run-vendor.mjs` in a scratch home, and `--line` measures nothing but the transcripts and the ledger. The numbers and the lines are the shell version's (checked on 20 cases). When the session-start hook cannot be run (no `session-start.mjs` and no bash) the report says `not measured` for lean-gate's own part. |
| `start` | `start [--with agents] [--with wp] [--with search] [--dry-run]` | A terminal Claude Code session with a short generated system prompt, four tools, no MCP servers and no skill listing (see [Tokens: session start, ledger and limits](#tokens-session-start-ledger-and-limits)). Needs `claude` on the PATH, the desktop app, or `LEAN_CLAUDE`. 4.0: runs in Node (`core/start-cli.mjs`). The prompt is the shell version's, byte for byte, in a git folder; `--dry-run` prints the command quoted as bash would (`printf %q`), with the program and prompt paths as `C:/...`. `claude` is found as a program (`claude.exe`) on the PATH, else the desktop app's copy; a `.cmd` shim is not started (set `LEAN_CLAUDE` to the program itself). |
| `release` | `release [<target>] [--version <v>] [--go <step>] [--with a11y,wporg] [--ack <step>]`, `release plan [<target>]`, `release targets`, `release requires <target>`, `release version [--want <v>]`, `release changelog <version> [--notes]`, `release findings <version> [--init] [--public 1\|0]`, `release deps`, `release review-plan` | Walks the target's recipe from `AGENTS.md` (see [Releases](#releases)): local and staging steps run, it stops before each production outward step until `--go <step>` after the owner's yes. Needs node. 4.0: the walk and `checks` run in Node (`core/release-cli.mjs`). A step that asks the owner runs only when `--go` names exactly that step; the walk never runs an outward step on its own. A custom step (`release_commands.<step>` in the global file) is run through bash, so it needs one (Git for Windows brings it), and so does the vendored `audit-perf` scan; no other step does. `LEAN_GH` names the GitHub CLI program, as `LEAN_CLAUDE` does for `start` (used to test the walk with a stand-in). Checked against the shell version on 13 scenarios (the plan, every step, a push to a local bare repo, a GitHub release to a stand-in, refusals, reruns after a yes): the same lines and the same files left behind. Differences: files with a letter beyond ASCII in their name are in the changed list (git quoted them and the shell dropped them), a `lean-gate packs:` line in an `AGENTS.md` with CRLF line ends is read (the shell never saw the rule set, so the audits were skipped), a version file with a space in its name no longer breaks the version, `--version` with no value says so, and the record of an outward step that ran is kept under the folder as `E:/...` (a record written in Git Bash's `/e/...` form still counts). Review fix: the helper commands (`release deps` among them) and `checks` start `git` by its full path from the PATH folders only, and `release deps` finds npm and Composer there too, so a repo's own `git.exe`, `npm.cmd`, `npm.bat` or `cmd.exe` never starts (a Windows `.cmd` goes through `cmd.exe /d /s /c` with its full path quoted, started from `ComSpec`, and `NoDefaultCurrentDirectoryInExePath=1` is set for it), runs Composer with `--no-plugins --no-scripts` (on Windows `composer.phar` through `php`, so Composer is found there now), stops an audit after two minutes (the step fails), and names a tool it cannot find in one line; `checks` starts its `.cmd` tools from `ComSpec` too. |
| `checks` | `checks fast\|deep [--packs a,b] [files...]` | Lint, syntax and static checks per file type and rule set (D41, D42), with the tools found in `vendor/bin`, `node_modules/.bin` or the PATH; a missing tool is named. Exit 1 when a check fails. |
| `sync` | `sync init <url>`, `sync pull [--quiet]`, `sync push [--yes]`, `sync status [--fetch]` | The settings repo (see [Settings repo, setup and other apps](#settings-repo-setup-and-other-apps)): your synced keys and rule files in a private git repo. `pull` never fails the session; `push` asks first and refuses secrets. Needs node and git. |
| `setup` | `setup [--mode <name>] [--tracker none\|planka\|github\|linear] [--path <folder>]... [--yes]`, `setup status` | The first-run setup: the default How careful setting, a tracker preset, the machine scan and the `setup-done` mark. A dry run without `--yes`. |
| `settings` | `settings [--tab status\|work\|project\|rules] [--advanced]`, `settings get <key>`, `settings set <key> <value>`, `settings --web [--port <n>]` | The settings views (D51, see [Settings repo, setup and other apps](#settings-repo-setup-and-other-apps)): the four tabs in a terminal (a menu on a TTY) or a local web page with a token; all write the global file after a backup. |
| `project` | `project detect [--json] [--path <folder>]`, `project setup [--mode <name>] [--packs a,b\|none] [--name <n>] [--path <folder>] [--yes]`, `project status [--path <folder>]`, `project check [--path <folder>]`, `project questions [--path <folder>]`, `project answer <id> <answer> [--path <folder>]`, `project links [--path <folder>] [--apply]` | The detect-first project setup (D14, see [Project setup and the mandatory gate](#project-setup-and-the-mandatory-gate)): what the folder is, the few questions left, and the setup the owner runs with `--yes`. 4.0 (see [The project card](#the-project-card-40)): `status` is the card (type, template, skills, shared folders, setup questions, placeholders waiting on you); `check` the two-read check (exit 1 on a fail); `questions` and `answer` keep the open questions in `setup/questions.md`; `links` links the skill set of the project's type and shows its guards. Needs node. |
| `status` | `status [--path <folder>]` | 4.0: the same as `project status`, the project card with the files waiting on you (D45). Needs node. |
| `template` | `template list [--path <folder>]`, `template new <type> <folder>`, `template upgrade [--path <folder>] [--apply \| --undo]` | 4.0 (D49, see [Project templates](#project-templates-40)): the templates in the vault's `_templates/` and the plugin's, a new project from one, and the upgrade to a newer version of its template: a dry run, then `--apply` with a backup in `backups/template-<date>-<time>/`, or `--undo` for a byte-for-byte restore. Never removes a file and never touches a file both changed. Needs node. |
| `adapters` | `adapters [--json]` | Read-only: which agent apps are found and what holds for each in this repo (rules block, `@AGENTS.md` import, git hooks), with the commands that fill a gap. |
| `health` | `health [--workspace <folder>] [--json]`, `health fix <id>`, `health housekeeping` | 4.0: what to look at in the Claude folder, its settings and the launchers in `~/.local/bin`, in plain words (see [Health and housekeeping](#health-and-housekeeping-40)). The listing is read-only. A Fix backs up first, prints what it did, and never writes an owner-only file (it prints the command for the owner instead); archives are zipped, counted and only then removed, and memory folders are never touched. `housekeeping` is the monthly archive run, off until `"housekeeping": "monthly"` is in `lean-gate.json`. Needs node, and `bsdtar` for archives. |
| `standards` | `standards status`, `standards update`, `standards nudge` | 4.0 (3.1 D14 to D16, see [WordPress standards updates](#wordpress-standards-updates-40)): when the WordPress standards were last updated (`skills/lean-gate/reference/wp-standards.json`), how old that is and the tool versions recorded then (`status`); the brief for an update, as a job in the lean-gate repo or printed elsewhere, which never fetches, edits a guide or commits (`update`); and the one line session start prints in a WordPress folder once the standards are over 30 days old (`nudge`). Health lists the same age as `wp-standards-stale`. Needs node. |
| `core` | `core build` | Recompiles `core/rules.ts` to `core/dist/rules.js` (needs npx). `selftest` builds a fresh copy into a temporary folder and fails when any compiled file differs from it (a changed constant included); with no TypeScript compiler available offline it falls back to checking that every exported function is there. |
| `stats` | `stats [days]` | Rule hits from `~/.claude/lean-violations.tsv` over the last `days` (default 7): the total, then hits per rule (split by `block` for Stop me, `warn` for Remind me and `allow-once`) and per project folder, most first. The old rule id `lean-project-first` counts as `lean-gate-first`; retired rules still show. `LEAN_VIOLATIONS` points it at another log. Example: `lean-gate stats 30`. |

## Hooks and helpers

lean-gate has two kinds of hooks: the panel module (`hooks/register.tsx`, which runs inside the app and enforces the rules) and the shell scripts in `scripts/` (listed in `hooks/hooks.json`). The shell helpers each ask `gate_on <name>` first: the global `mode` off stops all of them; otherwise the project file beats the global one; an unset helper is on.

**Panel module (rules and prompt):**

| When | What runs |
| --- | --- |
| Before every tool call | All the rules above, in order: counters, em dashes, session names, code-edit rules, custom rules, agent rules, Bash rules (public push, tracker git, secrets, OpenCode, changelog, release), then `delegate-more`. The tracker rules and `no-secrets-outward` run here too. A rule's own failure never breaks the call. |
| After a tool call | Records tags and pushes, test and PHPCS runs, state-file and code edits (these feed the top row and the end-of-turn rules). |
| New prompt | Resets the per-turn counts (reads in a row, agents). Looks for another project you have added that is named in the prompt. |
| Prompt composed | Adds to the session prompt: a precedence line with the Who does what table (it outranks the guides), the automatic memory and lessons notes, the `workflow` text, and the `route` line. |
| End of a turn | Judges `push-after-tag`, `state-file-fresh`, `tests-before-done`, `phpcs-before-done`, then refreshes the review state. |
| Session start | With `panel` on (off since 4.0), adds the `/lean-gate` command and opens the panel as `panel_start` says. Always: trims the log, reads release state, memory, board, lessons, tools and the project, and toasts the unknown or retired config names. In a tracker folder (with the master level `mode` not off) it hands Claude the tracker note through the pending note on the first prompt, because session start cannot add context itself. |
| Session end with `/clear` | Resets the counters, the loaded-skill flags, once-overrides and the once-per-session reminders. |

**Shell hooks:** (4.0: `session-start`, `context-check`, `pending-note`, `guard-hint`, `run-vendor` and `session-end` all run as Node scripts, `scripts/*.mjs`, so none needs Git Bash; the `.sh` versions are kept beside them. A hook's own error never blocks Claude Code: it exits quietly.)

| Hook | Script | Helper switch | What it does |
| --- | --- | --- | --- |
| SessionStart | `session-start.mjs` | `startup_notes` | Prints the standing rules, first line: `lean-gate (always on): read the index and state file first (in a tracker folder, run its start command instead); ...`. Reads the `source` (startup, resume, clear or compact) from the first line of its input and waits for it at most 2 seconds, so a terminal or an input left open never holds it. Housekeeping: deletes the `guard-docs-*`, `guard-test-*` and `nudge-*` marks in the plugin data folder older than 7 days (8 whole days, as `find -mtime +7` counted; `setup-nag-*` stays, it counts setup reminders per project, under the names the shell hook gave them) and moves session drafts older than 30 days (31 whole days) to `<drafts>/archive/`, never over a file already there. In a project folder (`AGENTS.md`, `CLAUDE.md`, `.git`, `README.md`, `package.json` or `composer.json` present, the folder added as a project, or `scope` set to everywhere) it also loads the lean-gate skill itself: the marker `[lean-gate skill loaded at session start]`, `Base directory for this skill: <plugin root>/skills/lean-gate`, then a short card headed `lean-gate routing card` (D28: the goal, how to pick models, which guide covers which work, the cheapest-first order and precedence) instead of the whole `SKILL.md`, which is read when a task needs a guide. It records the size of what it printed (in bytes) in `start-chars` in the plugin data folder for `lean-gate tokens --line`. It does not on resume, because the transcript already holds it. The whole output stays under the 10,000-character cap of the hooks (the selftest checks it). In a WordPress project (a `Plugin Name:` PHP file, a `Theme Name:` stylesheet, `wp-config.php` or composer naming WordPress) it points to `WORDPRESS.md`; for WooCommerce, to the Woo guard. When the WordPress standards were last updated more than 30 days ago it adds one line in a WordPress folder, by the project card's own detection, on `startup` and `clear` only (see [WordPress standards updates](#wordpress-standards-updates-40)). With a `.lean-project` file it prints which helper delegation uses right now. When the settings repo is set up it runs `lean-gate sync pull --quiet` (not on resume or compact), and on a machine with no global file and no setup mark it points at `lean-gate setup`. It also prints the project's newest session draft path, the memory index line, and, for up to three sessions per project, a setup line when `.lean-project` or `.lean-project-setup` is missing. It runs the lean-gate commands it shows (delegation, newest draft, memory, inbox, the standards nudge, `scan env`) inside its own process, so a start takes about a quarter of a second where the shell hook took 1.2; `sync pull` and `rules check` get a process of their own, stopped in time (8 seconds in all) for the other lines to print. |
| UserPromptSubmit | `context-check.mjs` | `context_nudge` | Silent below the context limit (`context_limit` from the project or global file, else the plugin option). Past it, once per step (default every 50k tokens) it tells Claude to finish the step, update the state file and offer a new session with a brief of at most 120 words. |
| UserPromptSubmit | `pending-note.mjs` | none (a rule at off writes no note) | Hands Claude the end-of-turn misses the panel saved last turn (`~/.claude/lean-gate/pending/<session>.txt`), then deletes the file. Notes older than seven days are removed. |
| PostToolUse (Write, Edit, MultiEdit) | `guard-hint.mjs` | `guard_hints` | When Claude edits a doc or a test file, points it once per session at the matching guard (`docs-guard.md` or `test-guard.md`) to check the doc against code, or the tests against the test rules. |
| SessionEnd | `session-end.mjs` | `session_drafts` | For a real session (two or more user messages, a tool's reply is none) writes a handoff draft to a dated file (the `session_drafts_dir` option or the plugin data folder). Never overwrites (the file is made only if it is not there), no model call. Then, unless the gate's `mode` is `off`, merges this project's memory notes (`memory merge --apply --quiet` in the session's folder, see [Memory: three homes and layers](#memory-three-homes-and-layers)). It runs `lean-gate handoff` and the merge in processes of their own, never through a shell. |
| SessionStart, UserPromptSubmit, SubagentStart | `run-vendor.mjs` | `ponytail` | Runs the vendored ponytail hooks (activate, mode tracker, subagent). Stays quiet when the standalone plugin of the same name is still enabled, so nothing runs twice. |

The panel starts after the shell hooks and does not wait for them.

## Skills and vendored tools

**The lean-gate skill** (`skills/lean-gate/`) is always on. `SKILL.md` picks the kind of task and names the one guide to read; Claude reads only that guide.

| Guide | Used for |
| --- | --- |
| `STARTUP.md` | The detect-first setup for a new or adopted project (D14), mandatory first: `lean-gate project detect`, only the open questions, then the owner runs the setup. |
| `STRUCTURE.md` | The project layout with `AGENTS.md` as the entry, adopting rules and the walk test. |
| `NEW-PROJECT.md` | Planning a new project, or reconstructing a plan for one already under way. |
| `GRILL.md` | Interviewing a loose idea or a fuzzy change in rounds until every decision is settled. |
| `DOCS.md` | Organising, auditing and trimming docs, `CLAUDE.md`, memory and handoffs (the cost model is here). |
| `BUILD.md` | Building from the plan phase by phase: who does what, the shared board, phase gates. |
| `CLIENT-SITE.md` | Working on a live client website: approvals, drafts, backups, CDN, tokens. |
| `SITE-COPY.md` | Writing website text: product pages, guides, blog, FAQ. |
| `WORDPRESS.md` | WordPress, WooCommerce, Bricks and block-editor code: reading the docs, changelogs, best practices, the security checklist and fixes. |
| `ROUTING.md` | Which model and which tool for each part of a task. The Who does what list outranks it. |
| `TOOLS.md` | The commands, paths and settings, trackers, session hygiene and lesson recording. |
| `ARCHIVE.md` | Text replaced during audits, kept verbatim. |
| `builder/` | The Bricks and BricksExtras skills, read through `builder/INDEX.md`, only the one the task needs. |
| `reverse/` | The reverse-engineering guide; its MCP stays parked until switched on per folder. |
| `reference/` | Adopted guides read on demand: WordPress.org plugin guidelines, PHPStan, docs-guard, test-guard, woo-guard. |
| `templates/` | The files a new project is built from (index, plan, state file, stage contract). |

**Ponytail** (vendored, MIT, `vendor/ponytail`): the lazy senior dev rules, switched from the Ponytail section. Skills: `ponytail` (the lazy-dev rules themselves), `ponytail-review` (review a change), `ponytail-audit` (audit a whole repo), `ponytail-debt` (list every `shortcut:` comment), `ponytail-gain` (measured savings) and `ponytail-help` (quick reference). Update it with `pt-update` or `lean-gate vendor update ponytail`.

**wp-woo-performance-audit** (vendored, `vendor/wp-audit`): audits a WordPress or WooCommerce site or code for performance, HPOS compatibility and layout risk. Run it from the panel (`audit-run`) or `lean-gate audit perf`. At release the scope is the files `review-scope` lists.

**icm-architect** (vendored, MIT, `vendor/icm`): designs a process or body of knowledge into an ICM workspace (folder structure as agent architecture), or restructures a folder into one. The `lean-gate icm` command runs its link, index and graph checks. Update it with `lean-gate vendor update icm`.

**Skill sets:** the WordPress `wp-*` skills, the Bricks skills and the ui-ux plugin are kept off until needed (see Skill sets above and the `pack` command). `lean-gate vendor status` shows the vendored versions.
