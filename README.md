# lean-gate

**A rule gate for how Claude works on your projects.** lean-gate is a hard gate before any work: a folder is registered with a mode (Lean, Balanced, Quality, Local or your own; shown as Quick, Normal, Careful and Private) that picks the models per kind of work, a machine scan finds your providers and you approve which models may run, delegated runs are sandboxed, and rule layers (workspace, group, packs, repo) build one rules block that git hooks check again. It warns or blocks on model and effort, agent caps, owner-only choices, secrets, releases and project habits (state file, tests, PHPCS). In the Claude app it is hooks and commands; settings and requests live in your Obsidian vault, handled in its Obsidian plugin. It carries token-saving project guides (plans, docs, file maps, memory, lessons, a shared board for agents), ponytail, the WordPress performance audit, PHPCS with the WordPress standard and the ICM project layout, and it registers, detects, starts and adopts projects.

The full manual, with every button, rule, setting and command: [docs/MANUAL.md](docs/MANUAL.md).

**New in 5.0.** Obsidian is now the place to see and steer lean-gate. The window inside Claude is gone; the gate, the hooks and the commands stay.

- **One Home pane in Obsidian** with Home, Projects, Work, Settings and Health: requests with Approve and Decline, chats that wait, running jobs and your plan's limits.
- **Settings are notes in your vault** (`_lean/`, `RULES.md`, `PROJECTS.md`). `lean-gate move-to-vault` shows the move, `--apply` does it, `--undo` puts it back.
- **Requests instead of the "Reviewed" button.** What only you decide, Claude asks for (`lean-gate request`), and you answer in Obsidian or in a terminal.
- **Chats in Obsidian** with Claude Code, OpenCode and other agents: many side by side, tools for the browser and the terminal that ask first, and "API, paid" beside Send whenever a paid key is in use.
- **Only the ten hard stops stop Claude by default;** every other rule reminds.
- **Load notes only** (off by default): a vault that holds code starts faster, because Obsidian leaves code files, `node_modules` and `vendor` out.

**Upgrading from 4.x:** the old settings files keep working. Update the plugin, copy the new Obsidian files (see [Install](#install)), then run `lean-gate move-to-vault` when you want your settings in the vault. Every change: [CHANGELOG.md](CHANGELOG.md).

**Since 3.0** lean-gate is a hard gate before any work, with modes that fit any machine, app and workspace:

- **Modes** (Lean, Balanced, Quality, Local and your own) pick the models per kind of work; folders map to a mode by git remote, then path, then a default (`lean-gate mode`).
- **A machine scan** finds the providers, models and toolchains you have; you approve which models may run, and delegated runs are sandboxed (`lean-gate scan`).
- **Rule layers** (workspace, group folders, packs, the repo) build one rules block into `AGENTS.md`, checked again by git hooks on the changed lines (`lean-gate rules`, `lean-gate hooks`).
- **Detect-first setup and the mandatory gate.** `lean-gate project detect` asks only what it cannot find; no edit, agent or delegated run happens until the folder is registered with a mode, and registering stays the owner's.
- **Releases** walk a recipe from `AGENTS.md` and stop before every outward step (`lean-gate release`); text rules, token budgets, memory in three homes, and a settings repo that syncs your settings across machines.

**Upgrading from 2.x:** run `lean-gate migrate` for a report (it writes nothing), then `lean-gate migrate --apply` (after a verified backup; `--undo` reverts it), then `lean-gate setup` once per machine. Details: [MANUAL, Migrating from 2.x](docs/MANUAL.md#migrating-from-2x).

**Renamed in 2.0.** lean-project is now lean-gate: there is no `lean-project` command, and the old settings, memory and lesson files are not copied or read. If you come straight from lean-project, copy them by hand (table in the [manual](docs/MANUAL.md#install-update-and-the-old-names)). The per-project files `.lean-project` and `.lean-project-setup` keep their names.

A Claude Code plugin that makes every session cheaper. Claude re-sends the whole conversation on every turn and loads some files into every session, so tokens go to orientation and old context before any work happens. lean-gate keeps that overhead small, and keeps the work organised while it does.

Contents table below: open only the section you need.

<!-- toc -->
- 48-91: Features
- 92-106: Install
- 107-134: Delegating work
- 135-147: Use
- 148-211: Commands
- 212-215: Minimal install (low context)
- 216-227: Settings
- 228-244: What a project gets
- 245-248: Where your data lives
- 249-252: Credits
- 253-255: License
<!-- /toc -->

## Features

**Planning**

- **New projects** start with a short index, a plan whose phases are gates with acceptance checks, and a 20-line state file. Any fresh session can pick the project up for about 1 to 2k tokens.
- **Decision frontier.** `lean-gate frontier` lists the open decisions whose prerequisites are settled, so each grilling round asks exactly those, and shows what waits on them (`needs D<n>` in a decision).
- **Grilling for loose ideas.** A loosely described project is interviewed in rounds: every question that can be asked now, numbered, each with a recommended answer that "yes" accepts. Facts are looked up by a cheap subagent instead of asked; questions only a prototype can answer become prototype tasks. It ends when every decision is settled and you confirm. `grill.when` in `_lean/general.md` says when it starts on its own, and `ponytail.level` how short the code is built.
- **Grilling with docs for fuzzy changes** in an existing project: the same interview, checked against the code. Vague or clashing words are challenged, settled terms go into a glossary the moment they settle, and every decision lands in the plan, with the reasons for the hard-to-reverse ones.
- **Projects already under way** get a plan reconstructed from their code, git tags and docs: released versions become finished phases, current work becomes the open ones, and only real gaps are asked about. Existing file names and doc locations stay, and nothing lands in a folder that ships.

**Reading less**

- **File maps** give an outline with line ranges for large markdown and source files (PHP, JS/TS, Python, Go, Ruby, Rust, Java, Kotlin, C#, Swift, shell), so Claude reads the 40 lines it needs, not 1,000.
- **Predicted reads.** `lean-gate map predict <file>` lists the files that changed in the same commits as a file over the last 10, with their maps, so a change to one is read with its usual partners.
- **Code waste.** `lean-gate audit waste` finds comment blocks, debug logs and repeated hooks; `--apply` moves comment blocks verbatim into `docs/ARCHIVE.md`.
- **Contents tables** inside long docs, with line ranges, refreshed by one command.
- **Shipping check.** `lean-gate cost` warns when a project's `docs/` (and `GLOSSARY.md`) would reach users in a build.
- **Docs audits** measure what a session pays, remove duplicated rules, slim the index and state file, split growing logs, and add contents tables. Nothing is deleted: trimmed text moves to an archive.

**Building**

- **Build mode** works through the plan phase by phase and routes tasks by model and effort: Haiku for bulk reading and fixtures, Sonnet for well-specified code, tests and lint fixes, Opus for review and acceptance, the main session for design. Each task gets a short self-contained brief, the main session verifies every result, and a failing task climbs effort before it climbs models.
- **A shared board** lets parallel subagents and sessions talk while they work: cards move through todo, doing, blocked and done, and agents post one-line facts their siblings need (a contract, a format, a gotcha). It is one append-only file, so parallel writers never overwrite each other, and the lead reads a compact view instead of waiting on replies. Every worktree of a repo shares the main checkout's board. At each phase gate, lasting notes move into the plan and `lean-gate board archive` appends the board to `BOARD-ARCHIVE.md`; `lean-gate board export` prints a card summary for a tracker comment.
- **Phase gates**: acceptance checks ticked by a fresh reviewer, plus security review, code review and tests before a build is final. Reviews are a release gate; the rule is in `skills/lean-gate/SKILL.md`, and `lean-gate review-scope` lists the code changed since the last tag and says when a full review is due.
- **A gate on done.** Moving a card to `done` runs `lean-gate check gate`: PHP syntax and, when installed, WordPress coding standards on the card's files. A failure sends the card back to `todo` with the output on the card.
- **Always on, WordPress aware.** A session-start hook applies the rules to every project. In a WordPress project it points to `skills/lean-gate/WORDPRESS.md`: how to read the docs and check changelogs, best practices for plugins, WooCommerce, Bricks and the block editor, and a security checklist with fixes. `lean-gate audit security` scans the code for the common anti-patterns.
- **Handoff draft.** `lean-gate handoff` drafts the state file from the branch, the next open tasks and the cards in flight, for review before a reset.
- **Builder skills on demand.** The 108 Bricks and BricksExtras skills live inside this one skill, in `builder/`. `builder/INDEX.md` routes a task to the one skill it needs, so nothing loads unless a plan step names a Bricks element, template or query. Their generated JSON schema data stays out of the plugin.
- **Project memory.** `lean-gate memory add "<note>" [--tag decision|state|link|note]` keeps short dated notes per project, `link` ties projects together, and session start prints one line (count, newest note, linked projects). `memory recall` reads the notes and the newest three of each linked project only when you ask; `forget` archives a note, never deletes it. Notes live in `~/.claude/lean-gate/memory/<project>/`.
- **Rule gate.** Hooks enforce rules on tool calls: model and effort on every subagent, no Haiku for coding, free OpenCode models only, state file and tests before done, no em dashes, the lean-gate skill loaded first, WordPress skills and docs read before WordPress or Bricks code, changelog before a tag, a push after a tag, no demo files to public repos, and no keys or tokens in files, commands or commits. Most rules only remind; the hard stops refuse the call, and Claude files a request for what only you may do. Each rule is off, warn or block, and custom rules add your own. You set the model, effort and agents-at-once cap for each kind of work (reading and writing, coding, complex coding, review, planning). Project memory, the shared board, lessons and packs are commands, and project memory and lessons can record automatically. Settings are the Markdown files in your vault's `_lean/` folder, over `~/.claude/lean-gate.json`; a project's `.lean-gate.json` may raise rules and tune routing and limits. Hub guide: [docs/HUB.md](docs/HUB.md); manual: [docs/MANUAL.md](docs/MANUAL.md). Version history: [CHANGELOG.md](CHANGELOG.md).
- **Card trackers.** A tracker in the global config (Planka first) names the folders it covers. There the gate asks for a card started and claimed before edits, commits on a `<person>/<CODE>-<slug>` branch with the card code first in the subject, a sync after pushing mirrored docs, and a card code and `AGENT_NAME` in agent briefs (four warn rules). Tracker config is yours only (the global file or `_lean/general.md`), never a project's. Details: the manual, "Trackers".
- **Skills and plugins on demand (packs).** Skill sets used rarely stay off so they cost no tokens at startup: the Bricks skills, the WordPress `wp-*` skills and the ui-ux plugin. They return when a task needs them. `lean-gate pack status` shows which are on; `lean-gate pack on <bricks|wp|ui-ux>` turns one on, and `off` turns it back off. Changes take effect in the next session.
- **Reverse engineering on demand.** The REA guide lives in `reverse/` and loads only for reverse-engineering tasks. REA's MCP server stays off by default (startup cost) and is switched on per folder.

**Delegation**

- **Send bulk work elsewhere.** Each project chooses where delegated work goes: `none` (everything stays with Claude) or `opencode` (free OpenCode models, or OpenCode Go if you turn it on in the global config). Bulk reading, code sweeps, fixtures and lint loops go there. Security, architecture and review stay with Claude.
- **Asked on the first sessions only.** A project with no recorded setup or delegation choice gets a one-line reminder in up to three sessions, then it stops. The choice is saved in `.lean-project` at the project root, and the setup in `.lean-project-setup`.

**Session hygiene**

- **A fresh-session reminder** (a hook) speaks up once the conversation passes a context limit: update the state file, then Claude offers a new session in a dialog. The brief names only the index, the state file and the next step, so the fresh session does not reread the project.
- **It learns.** Each run records a lesson in your own data folder, including which model passed which kind of task; a lesson seen twice becomes a local rule that outranks the defaults.

## Install

In Claude Code:

```
/plugin marketplace add nikola-vladimirov/lean-gate
/plugin install lean-gate@lean-gate
```

**Obsidian (optional, desktop only, 1.11.4 or later).** Copy `obsidian/main.js`, `obsidian/manifest.json` and `obsidian/styles.css` into `<vault>/.obsidian/plugins/lean-gate/`, then switch lean-gate on under Settings, Community plugins. Use the files of the same release as the Claude plugin, and keep the vault outside any git repository. Details: [the manual](docs/MANUAL.md#install-and-build).

**Known problems on macOS (5.0.0).** The self-test fails there in several parts. In those tests a folder's own mode was not applied, so work could go to outside helpers although the folder should keep it in. Until this is fixed, do not rely on lean-gate to keep work private on a Mac.

Requires bash: built in on macOS and Linux, and Git Bash on Windows (which Claude Code uses there). Everything except delegation needs no other dependencies. Delegation needs `node` and the OpenCode desktop app (its CLI runs the brief).

## Delegating work

1. **Pick the runner for a project.** Answer the question Claude asks at the start of a session, or run it yourself in the project folder:

   ```bash
   lean-gate delegate set runner opencode
   ```

   The other choice is `none`, which keeps everything with Claude. Only free OpenCode models (`opencode/*-free`) are accepted, plus `opencode-go/*` models while you have turned OpenCode Go on (`opencode_go` in `_lean/who-does-what.md` or the global config). The default is `opencode/deepseek-v4.1-flash-free`, and you can change it with `lean-gate delegate set opencode_model <model>`. `opencode_cli` points at the CLI (default: the newest one in the OpenCode desktop app's folder), and `opencode_auto` set to `1` lets OpenCode act without asking (off by default).

2. **Check the runner:**

   ```bash
   lean-gate delegate check
   ```

3. **Run a brief.** Write the task and the material it needs into a file, then send it:

   ```bash
   lean-gate delegate run brief.md answer.md
   ```

   The answer is written to `answer.md`. Read it and verify it before using it. A brief with no context gets a generic answer, so include the excerpt or file the model should work on.

**If the runner is down, the work falls back on its own.** Before each delegated job, `lean-gate delegate run` tries the chosen runner, then the `fallback` runner (`opencode` or `none`, default `opencode`). A runner counts as down when its program is missing. If none is up, the command exits with status 3 and Claude does the work itself. The session start prints which runner is in use right now.

**Removed in 2.0:** the llama, ollama, unsloth, aider and goose runners and their keys (`llama_url`, `llama_model`, `ollama_url`, `ollama_model`, `unsloth_url`, `unsloth_model`, `aider_model`). A `.lean-project` that still names one prints `lean-gate: runner <name> in .lean-project was removed in 2.0; falling back (runners now: none, opencode)` and falls back.

## Use

Ask in plain words, or run the skill directly (`/lean-gate:lean-gate`):

| Say | What happens |
|---|---|
| "Start a new project for ..." | One round of questions (or grilling, if the idea is loose), then the folder, index, plan and state file |
| "Grill me on this idea" / "Help me pin down this feature" | Rounds of questions until every decision is settled; with code present, a glossary and decisions in the plan |
| "Take over this project" / "Give this project a plan" | A plan reconstructed from code, git and docs; questions only about the gaps |
| "Audit the docs in this project for token use" | Measures, trims and reports before and after |
| "Build phase 2 from the plan" | Splits the phase into tasks, routes them across models, coordinates them on the board, checks the gate |
| "Delegate this to a free model" | Writes a brief and runs it through `lean-gate delegate run` on the project's runner |

## Commands

The `lean-gate` command is on Claude's PATH while the plugin is enabled (you can run it too: `bash <plugin folder>/bin/lean-gate`).

| Command | What it does |
|---|---|
| `lean-gate map <file>` | Outline with line ranges: markdown headings, or classes and functions in code |
| `lean-gate map <dir> [min]` | Files of `min`+ lines (default 300), largest first: map those before reading them |
| `lean-gate toc <file>... [--force]` | Build or refresh a contents table between `<!-- toc -->` markers. Files under 80 lines are skipped unless `--force` |
| `lean-gate cost [dir]` | Tokens auto-loaded every session, the startup baseline (first-reply size from recent sessions, skill listing by group), every doc with flags (`NEEDS TOC`, `STALE TOC`, `STATE FILE OVER 60 LINES`), and lines duplicated across files |
| `lean-gate board` | The shared board: cards by column (doing, blocked, todo, done) and the latest 10 notes |
| `lean-gate board <id>` | One card's full history |
| `lean-gate board add <id> <title>` | Add a card (id: letters, digits, `.`, `_`, `-`, like `T3`) |
| `lean-gate board move <id> <status> [why]` | Status is `todo`, `doing`, `blocked` or `done`; a reason after `blocked` shows on the card |
| `lean-gate board note <id> <text>` | Post a one-line fact for the other tasks |
| `lean-gate map predict <file>` | The files that changed with it in the last 10 commits, with their maps |
| `lean-gate board files <id> <paths>` | Record the files a card changes; the gate checks them when it moves to `done` |
| `lean-gate board archive [--force]` | Append the board to `BOARD-ARCHIVE.md` beside it and remove `BOARD.md`. Refused while a card is doing or blocked, unless `--force` |
| `lean-gate board export [ids]` | Markdown summary of the cards (all when no id), for a tracker card comment. Writes nothing |
| `lean-gate check gate <id> [files]` | Run the gate by hand: `php -l` and WordPress coding standards |
| `lean-gate audit waste [dir] [--apply]` | Find comment blocks, debug logs and repeated hooks; `--apply` archives comment blocks |
| `lean-gate frontier [docs/PLAN.md]` | The decisions to ask now, and what waits on them |
| `lean-gate lesson "<text>" [--mode M] [--project P]` | Record a lesson; a second sighting becomes a local rule |
| `lean-gate lessons` | Show the local rules and where the lessons file is |
| `lean-gate lessons review [days]` | Unpromoted lessons older than `days` (default 14): rewrite each into a rule or drop it |
| `lean-gate lessons drop "<text>"` | Move the entries with that text to `LESSONS-ARCHIVE.md`, marked superseded; nothing is deleted |
| `lean-gate lessons export <file> [--force]` | Write the lessons as a markdown note with frontmatter, for example into an Obsidian vault. An existing note is not replaced unless `--force` is given |
| `lean-gate audit security [dir or files...]` | Read-only scan of PHP and JS for WordPress anti-patterns (unescaped output, unprepared SQL, missing nonce or capability checks, dangerous functions). Pass the files `review-scope` lists at release |
| `lean-gate audit perf [dir or files...]` | Read-only performance and HPOS scan of WordPress and WooCommerce code, from the `wp-woo-performance-audit` skill |
| `lean-gate review-scope [--full-done]` | The code changed since the last release tag, and whether a full review is due (a new major version, or 5 or more minor releases since the last full one). `--full-done` records one |
| `lean-gate ignore [dir] [--apply]` | Propose `.ignore` lines so Grep and Glob skip big unregistered folders, `backups/`, `archive/`, `releases/` and `*.zip`, and see a repo that a whitelist `.gitignore` hides. A dry run unless `--apply` |
| `lean-gate sessions [n] [--here]` | The newest session drafts: date, project, path. `--here` keeps this project's only |
| `lean-gate handoff [docs/PLAN.md]` | Draft of the state file: branch, next tasks, cards in flight (prints only) |
| `lean-gate delegate config` | Show the project's delegation choice, or that none is set yet |
| `lean-gate delegate set <key> <value>` | Save a key in `.lean-project`: `runner` (`none`, `opencode`), `fallback` (`opencode` or `none`) and `opencode_model` (a `-free` model, or `opencode-go/*` while Go is on). The program (`opencode_cli`) and `opencode_auto` (`true` lets OpenCode act without asking; off by default) are set only in `~/.claude/lean-gate.json`, so a cloned repo cannot choose them |
| `lean-gate delegate check` | Check whether the chosen runner is up, and which runners would be tried |
| `lean-gate delegate pick` | Print the runner in use right now (the first one up in the fallback order, or `none`) |
| `lean-gate delegate run <brief> <output> [read\|code\|review\|free\|go]` | Send a brief to the runner in a sandbox and write the answer to a file; a kind of work runs the approved chain for it, a tier forces OpenCode free or Go |
| `lean-gate memory add|list|recall|forget|link|unlink|index|projects` | Per-project memory, linked across projects; session start prints only the one-line index |
| `lean-gate pack status` | Show the on-demand skill packs (Bricks, wp) and the ui-ux plugin: active or parked |
| `lean-gate pack on <bricks|wp|ui-ux>` | Bring a pack back, or turn the plugin on. Takes effect in the next session |
| `lean-gate pack off <bricks|wp|ui-ux>` | Park a pack, or turn the plugin off. Takes effect in the next session |
| `lean-gate selftest` | Check the tool on this machine |
| `lean-gate setup [--yes]` | First-run setup on a machine: default mode, a tracker preset, the machine scan (a dry run without `--yes`; the owner runs it) |
| `lean-gate project detect\|setup\|status` | Detect-first project setup: what the folder is, the few questions left, and the registration the owner runs with `--yes` |
| `lean-gate project check\|questions\|answer\|links` and `lean-gate status` | The project card (4.0): files waiting on you, the two-read check, the setup questions file, shared folders, skill links by type |
| `lean-gate template list\|new\|upgrade` | Project templates with versions (4.0): list them, start a project from one, upgrade it with a backup and a byte-for-byte undo |
| `lean-gate mode show\|list\|use\|edit` | The folder's mode and why, the presets and your own modes, folder and remote mappings |
| `lean-gate scan [status\|approve\|...]` | The machine scan: providers, models, toolchains; approving models and confirming tools |
| `lean-gate rules show\|build\|check` and `lean-gate hooks install` | Rule layers, the generated block in `AGENTS.md`, and the git hooks that check changed lines |
| `lean-gate migrate [--apply\|--undo]` | The 2.x to 3.0 migration: report, convert after a backup, undo |
| `lean-gate release [<target>]` and `lean-gate checks fast\|deep` | Walk the release recipe (stops before outward steps); lint, syntax and static checks |
| `lean-gate tokens` | Session-start size against its budget, and what delegated runs kept out of Claude |
| `lean-gate sync init\|pull\|push\|status` | Your settings in a private git repo, pulled at session start, pushed only with `--yes` |
| `lean-gate settings [--web]` | Your settings in a terminal, or as a local page behind a token |
| `lean-gate settings check` | Mistakes in the settings notes, with file, line and reason |
| `lean-gate move-to-vault [--apply\|--undo]` | Move your settings, rules and projects into the vault: a preview, the move after a backup, and undo |
| `lean-gate request add\|list\|approve\|decline` | What only the owner decides: Claude files a request, you answer it here or on Home in Obsidian |
| `lean-gate project list` | Every registered project with its folder and mode |
| `lean-gate health` | What costs tokens or space in your Claude folder, each with a Fix |
| `lean-gate adapters` | What other agent apps (Codex, OpenCode, Gemini CLI, Antigravity) get in this repo |

Board environment variables: `LEAN_BOARD` is the board file (default: `docs/BOARD.md` of the main checkout, so every worktree shares one; outside git, pass an absolute path) and `LEAN_AS` is the writer's name (default `lead`).

## Minimal install (low context)

The skill and the `lean-gate` command work without any hooks. The hooks are the entries in `hooks/hooks.json` (SessionStart, SubagentStart, PostToolUse, UserPromptSubmit, SessionEnd). Without them you lose the standing rules at session start, ponytail, the newest-draft line, the em-dash and guard hints, the context nudge and the session-end draft. Use `lean-gate tokens` to see what the session start costs against its 1500-token budget. To run without hooks, keep a local copy of the plugin and empty the `hooks` object there.

## Settings

`/config` shows four options:

| Option | Default | What it does |
|---|---|---|
| Context limit | 300,000 tokens | When the fresh-session reminder first speaks up |
| Remind again every | 50,000 tokens | How often it repeats after that |
| Always back up docs before editing | off | On: copy every doc to a dated backup folder before lean-gate edits it. Off: back up only when the project is not under version control |
| Backup folder | `backups` | Where backups go, relative to the project folder |
| Session draft folder | (plugin data folder) | Where end-of-session handoff drafts go, for example a folder in your Obsidian vault |

## What a project gets

```
<project>/
├── CLAUDE.md          index: status, folder map, reading rules by task, upkeep, ground rules
├── docs/
│   ├── PLAN.md        goal, assumptions A#, decisions D#, sources, phases with gates, risks R#, decision log
│   ├── HANDOFF.md     state: now, in progress, next
│   ├── GLOSSARY.md    the project's own terms (once grilling settles one)
│   ├── BOARD.md       shared board (during a build phase; BOARD-ARCHIVE.md beside it once archived)
│   └── ARCHIVE.md     replaced text, verbatim (once something is replaced)
├── .lean-project      delegation choice: runner, fallback, opencode_model
└── <code>/
```

Projects already under way keep their own names and doc folder. Docs never go inside a folder that ships.

## Where your data lives

Lessons go to the plugin's data folder (`~/.claude/plugins/data/lean-gate-*/LESSONS.md`), which survives plugin updates. Lessons never leave your machine. With the `none` runner nothing leaves your machine; with `opencode`, the brief goes to the OpenCode service and its free model.

## Credits

Grilling and ponytail are lean-gate's own texts and code; the ideas come from Matt Pocock's [grilling, grill-with-docs and domain-modeling skills](https://github.com/mattpocock/skills) and Dietrich Gebert's [ponytail](https://github.com/DietrichGebert/ponytail) (both MIT; notices in `LICENSE`).

## License

MIT
