# Changelog

## 5.1.0 (unreleased)

The chat in Obsidian no longer makes you wait, and what needs you is where you look.

Added:
- Queue: write while the agent works. Messages wait above the message box and go out one at a time; edit, remove or "Send now" each. Held after Stop, an error, a limit or a restart, until you press "Send queue". The queue stays with its chat when you switch.
- What a chat started (background commands, agents, side sessions) shows above its message box and on Home, Work, also after the turn, with Open and Stop.
- Permission cards, questions and lean-gate requests are pinned above the message box until you answer. A bar says when another chat needs you.
- lean-gate requests show in the chat that filed them. After your answer the chat gets the result and goes on.
- Code blocks: a Copy button, and for shell blocks a Play button that runs them in a Terminal tab in the chat's folder.
- A chat in Obsidian is told where it runs and uses Obsidian's browser by default to look at sites.
- Home says when the vault loads very many files at every start, and when the Web viewer is off, each with a button.

Changed:
- Closing a chat now ends the background commands and agents it started, after asking. Before, commands went on unseen. On macOS and Linux a command may still go on.
- Buttons that approve something take a press only once their card has stood still for a second.
- `owner-only` no longer stops a python command that can only read, and names what it matched. It now stops writes that got through: `sed` with `w`, `dd of=`, output options glued to other flags, code piped into an interpreter, `xargs` and `find -exec`, and scripts that name the vault's `RULES.md` or `PROJECTS.md`.

Fixed:
- The plugin's settings could be lost: an emptied `data.json` was read as a first start and written over with the usual settings, which switched "Load notes only" off and made Obsidian slow to start. Saves are safe now, and the last good copy is used.
- A code block in a nested list, or on its list item's own line, is read as one.
- A long terminal command from an agent runs also where the Terminal plugin has no Python.
- A change too big for the comparison shows its size and text on the permission card.

## 5.0.1 (2026-12-23)

- WordPress standards record set to 2026-12-23 with the tool versions read: WPCS 3.4.1, Plugin Check 2.2.0, phpstan-wordpress 2.0.5. Sources were read again; no rule or check changed, so the update reminder is quiet for 30 days.
- Self-test: the linked-Credentials check expects what git lists outside Windows.
- README: known problems on macOS.

## 5.0.0 (2026-12-23)

Obsidian is now the place to see and steer lean-gate. The window inside Claude is gone; the gate, the hooks and the commands stay.

Changed, please read:
- The lean-gate window, its button and the "Reviewed" check are removed. What the owner decides is asked for as a request, answered in Obsidian or with `lean-gate request approve|decline`.
- Settings live in the vault as notes: `_lean/careful.md`, `who-does-what.md`, `guardrails.md`, `general.md` and `browser.md`; rules in `RULES.md`, projects in `PROJECTS.md`. The old files still work until `lean-gate move-to-vault --apply`. It shows every change first, makes a backup and has `--undo`.
- Only the ten hard stops stop Claude by default; every other rule reminds. The owner's own level always wins, over rule packs and `RULES.md` too. On a new install the hard stops really stop; before, they only warned.
- Reading settings files is free. Writing them, the requests and the installed Obsidian plugin is the owner's, by any tool or shell command. What this cannot stop is listed in the manual.
- Ponytail and grilling are lean-gate's own: new texts, one hook, no copy of another project. `/ponytail-gain` and `/ponytail-help` are gone.

Added:
- One Home pane in Obsidian with Home, Projects, Work, Settings and Health. Home shows requests with Approve and Decline, chats that wait, running jobs and the plan's limits.
- Many chats side by side with a searchable list; question cards, permission cards with the file change, the task list and the steps of agents inside a chat; two panes and chats in their own window.
- Tools for a chat in Obsidian: read, click and type on web pages the owner allows, run a command in the terminal after a yes every time, start and read other chats.
- `/ponytail`, `/ponytail-review`, `/ponytail-audit` and `/grill` in every chat, whichever agent runs. Settings `ponytail.level`, `grill.when` and `grill.docs`.
- Claude's models are asked for, not written down: `lean-gate scan` asks the installed Claude Code. Settings shows what each name stands for now, and the chat's model menu says which Claude Code it comes from.
- "API, paid" beside Send whenever a paid key is in use.
- `lean-gate project list`, `lean-gate request`, `lean-gate settings check`, `lean-gate selftest files`.
- A vault without settings can start them with one button.
- "Load notes only" (Settings, Chat and Obsidian; off by default): Obsidian starts faster because it leaves code files, `node_modules` and `vendor` out. The files stay on disk, and deleting a folder that holds some asks first.

Fixed:
- lean-gate leaves folders named Credentials alone: scans, maps, audits, checks, ICM tools and delegated runs skip them, a check that skips one says so, and a command given a path inside one is refused. Only the commit secret check still reads what a commit adds there, so a key cannot pass.
- `health` answers in seconds on a large Claude folder: it reads several files at once and stops reading after 6 s, saying "at least" (a Fix still reads everything).
- A release no longer passes an audit that could not run.
- Settings kept in `_lean` counted for the gate but not for some commands and hooks (session reminders, OpenCode Go, the PHPCS standard, the review choice).
- A mistake in a settings note no longer switches anything off: the last good values stay, and the file, line and reason are shown.
- Home no longer waits for a command to list the requests.
- A chat in Obsidian follows "Pay with" however it is opened, and never moves to the other pool when there is no key or the question about paying is cancelled. Before, a chat pane opened by itself used the account, and a message after a failed API start could too.
- Helpers outside Claude never get a brief or file with a key in it, and Ollama cloud models no longer count as local.
- Settings that cannot be read, or that name a mode that does not exist, keep work on this machine.
- Settings, memory, sync and vault commands no longer lose or rewrite text they cannot read.
- The rules see through line continuations, escaped quotes, PowerShell quoting, launcher options and piped shells, and judge the Monitor tool.
- Keys in new files, PEM files and behind an external diff tool are stopped at commit.
- A dependency audit that could not run no longer counts as clean, and release audits count every finding.
- `checks`, `phpcs` and `review-scope` handle names that are not plain ASCII; `audit perf` is much faster.
- Chat in Obsidian: a turn cut short still counts toward the daily limit; agents that report no price are named before you pay; a key an agent prints is hidden; hidden characters in a command are shown; a yes to localhost is for one port; long commands work in a Terminal tab; text typed while a chat starts is kept.
- Settings saved in Obsidian no longer undo a change made elsewhere at the same moment.
- Unreadable plugin data is kept, and a failed save is said. Buttons keep the keyboard focus.
- Paths and reasons with quotes, `*` or backslashes reach lean-gate unchanged from Obsidian, and a command that takes too long is really stopped.

## 4.1.0 (2026-12-19)

Added:
- A chat pane in the Obsidian plugin that runs Claude Code, OpenCode or any other agent speaking the Agent Client Protocol (Codex, Gemini CLI and the rest of Agent Client's list), with a chat agent picker per chat.
- Account or API key per chat agent. Account chats start with every known API key variable removed, so a key set in Windows never pays silently. Keys live in Obsidian's secret storage, never in `data.json`. The first API turn of a session asks once.
- Prices: each turn's cost, the session total, today's total per agent and pool, and a daily API spend cap per agent that stops API turns past it.
- Model, effort, speed and mode dropdowns from what each agent offers; model, effort and speed are remembered per agent.
- 5-hour and 7-day limit bars with reset countdowns, shown as soon as the pane opens (last reading marked "as of" when old).
- Subagents as live cards, permission buttons, Stop, slash-command suggestions, pasted or dropped images (scaled down first).
- A session list with Obsidian and Claude desktop app sessions (the app's records are read only), resume, rename and archive for Obsidian sessions.
- Token savers: an answer cache for the first question about an unchanged note (24 hours), a summary hand-off when switching agent, and resuming instead of restarting.
- "Ask about this note" (button, command and right-click menus); otherwise a note's path is sent only after it has been open 15 seconds (setting, or never).
- `lean-gate setup rule-pointers <rules file> [--yes]`: points OpenCode, Codex and Gemini at the workspace rules, with a backup first.
- Health warns when the Claude chat adapter (`claude-agent-acp`) is older than the tested version.


Notes:
- Agent replies are drawn as plain text by the plugin's own renderer (no images, HTML or embeds), so agent text cannot load anything remote.
- A model picked in an OpenCode chat becomes OpenCode's default for new sessions everywhere; the chat says so once.
- Remote Control and the desktop app listing Obsidian sessions are not supported.

## 4.0.0 (2026-12-18)

Added:
- Settings as plain files in a `_lean/` folder of your workspace (guardrails, how careful, rules), read over `lean-gate.json`. A `_lean/` inside a git repo never counts, so a cloned repo cannot change your settings.
- Notes in `_lean/notes/<project>/`.
- Claude Code as a read-only helper (`claude/<model>`, `claude@ollama/<model>`): it may read only its own folder.
- Jobs as dated folders (`docs/jobs/YYYY-MM-DD-name`) with stages, a contract, `job run`, `job stage` and `job archive`.
- Shared data in `_lean/shared/` for registered projects.
- Project templates (`template list`, `new`, `upgrade` with `--apply` and `--undo`), the project card, and `project check`, `questions` and `answer`.
- `lean-gate health`: what is worth fixing in the Claude folder, each finding with its fix (`health fix` and `health housekeeping` are yours to run).
- WordPress standards updates: a dated record, a nudge at session start in WordPress folders when it is over 30 days old, and `lean-gate standards update`.
- An Obsidian plugin (`obsidian/`) with six panes: Projects, Now, Running, Inspector, Providers and Health.

Changed:
- The CLI and all six hooks run in Node; Git Bash is needed only for `bin/lean-gate` itself, `audit perf` and custom release steps. Session start went from about 1.2 s to 0.22 s.
- OpenCode runs are suspended until they can be held to a folder; set `"opencode_unconfined": true` in `~/.claude/lean-gate.json` to allow them.
- The MANUAL uses plain words, with a table mapping them to the names commands still use.

Fixed (from the full review of 4.0):
- The brief file gets the same sandbox checks as the files it names; two runs at once get their own board cards; an http helper's key is no longer on a command line.
- `owner-only` catches `_lean` written with Windows stream names, a `cd` into `_lean`, `node` or `bash` options before the script, and redirects such as `1>` and `&>`.
- On Windows no program is started from the current folder (a planted `git.exe` or `npm.cmd` in a repo); `release deps` finds npm and Composer on the PATH only, with timeouts and `--no-plugins`.
- The guard-hint hook fires again, and `audit waste --apply` keeps file bytes and leaves untracked files alone.

## 3.0.4 (2026-12-14)

Fixed:
- `owner-only` read every `git` call as a read, so `git -C ~/.claude checkout lean-gate.json`, `git restore` and other git writes to the owner files passed. Now only subcommands that do not change work-tree files pass (`status`, `log`, `show`, `diff`, `grep`, `add`, `commit`, `stash show` and the like), and not with an option that writes or runs a command (`--output`, `git grep -O`, `--ext-diff`, `--config-env`, a `-c` value or `GIT_...=` variable naming the file). Any other git subcommand that names an owner file is refused, pathspec magic such as `":(literal)lean-gate.json"` included. An owner file glued to an option (`--output=lean-gate.json`, `-Path:lean-gate.json`, `-olean-gate.json`) now counts for every program.

## 3.0.3 (2026-12-14)

Fixed:
- `verdict-before-next` blocked a new session on a run card another session made four days earlier. A run card older than 24 hours now expires: it no longer holds a commit, a delegated run or a done report, and the gate logs a warning naming it instead, once a session. `lean-gate delegate run` skips it too.
- `owner-only` refused a read-only `sed -n ... ~/.claude/lean-gate.json` as a change to the global settings. A `sed` with only read-only options (`-n`, `-E`, `-r`, `-s`, `-u`, `-z`, `-e` and their long names) now passes, as do `findstr` and `Select-String`. Any other `sed` option, a script that names the file, and a script that can run a shell command (`e`) are still refused.
- `delegate-more` counted reads of private instruction files and pushed the lead to hand them to an outside model. Reads of `CLAUDE.md`, `CLAUDE.local.md`, `AGENTS.md`, `~/.claude/lean-gate/rules/`, `~/.claude/lean-gate/memory/` and the memory notes in `~/.claude/projects/<folder>/memory/` are no longer counted: they hold hosts, IPs and private rules that stay on the PC. A path with a `..` segment is always counted.

## 3.0.2 (2026-12-09)

Added:
- `lean-gate start [--with agents|wp|search] [--dry-run]`: a terminal Claude Code session with a short generated system prompt, four tools, no MCP servers, no skill listing, the default output style and ponytail as one prompt line. Measured: 10584 tokens at the first reply in lean-project, against 81474 in the desktop app; the workspace CLAUDE.md chain is most of what is left.

Fixed:
- `lean-gate tokens` and the panel's line reported only lean-gate's own session-start text (about 1.4k tokens) as "session start". They now show what a fresh chat really starts at: the first reply's context, median of this folder's last five transcripts (about 83k here), against a 10k target.
- `core/dist/sync.js` had not been rebuilt after `folder_workflows` was added; rebuilt. The selftest now compares a fresh build file by file, so a changed constant is caught (it compared exported function names only).
- `tests-before-done` missed a test command whose program was a variable set earlier in the command (`C=/x/claude.exe; "$C" plugin test .`).
- A folder mapped to a mode that does not exist was told to Claude only; the pill now shows `mode problem` in red.
- In a subfolder of a registered project, the panel offered only Unregister, which removed the whole parent entry. It now offers Register this folder on its own and keeps the parent; Unregister removes only the folder's own entry.
- `tracker-card-first` logged a row on every edit (1046 of 2009 hits in 30 days); each file is logged once a session.
- lean-gate's lines in the session prompt come as one short block instead of up to eight sections.
- `lean-gate memory add --tag decision` pointed at the oldest plan file; it names `docs/PLAN.md` or the newest versioned plan.

Review (one Opus reviewer on the whole change, 321 tests and the selftest run by it): a read-only `node` one-liner exemption for `owner-only` was dropped before release (bypassed four ways); also fixed from it: a folder change during a refresh is read again, the panel is reopened on attach only while it waits undrawn (one you closed stays closed), a removed transcript no longer breaks `lean-gate tokens`, and tracker warnings are kept apart by full path.
- The panel and pill now show in the desktop app. They were opened at session start, before the app attached, and never again; lean-gate now answers `session.attach` (also raised when you switch back to a session), opening the panel and redrawing.
- The pill and panel follow the session's folder: a directory change (`/cd`, a worktree move, the app's change) or an attach reads the folder's facts again and clears test and review results from the old folder.
- Workflow text per folder: `folder_workflows` in the global file (longest path wins, else the plain `workflow`). Before this, one global `workflow` reached every folder, so one project's workflow showed up in all the others.
- Tests: three tests broke on app 2.1.337's stricter test stand-ins (a duplicate `stdout` key in the test world, `ui.open` answers, a `session.start` with no folder).

## 3.0.1 (2026-12-02)

Added:
- A floating pill above the prompt: lean-gate and the folder's mode, the one next action as a button, tests, review, warnings and context use, and a Panel button that opens or closes the full panel. It is the default view; the docked panel no longer opens at session start (`panel_start` default `closed`).
- Buttons for the owner's one-time steps, in the pill and on the Status tab: Migrate 2.x settings (`lean-gate migrate --apply`), Run machine setup (`lean-gate setup --yes`) and Migration report (`lean-gate migrate`). The desktop app runs no `!` lines from the chat box, so these presses (or a terminal) are how the owner runs them.

Fixed:
- The `owner-only` refusal, STARTUP.md and session start no longer tell the owner to run commands with `!` in the prompt; they point to the panel buttons or a terminal.
- Migrate shows only after the owner has run Migration report this session, and the report lines show above it; the pill's Migrate opens that Status tab instead of converting in one press.
- A machine that never ran 2.x is not offered a migration (no global file and no 2.x memory), as session start already judged.
- Each owner command runs once at a time, so a double press cannot migrate twice.
- With `mode` off the pill offers no action, and outside a project folder only the machine steps; the pill reads the panel as open only while it is drawn.
- `owner-only` also refuses Claude edits or removal of the `setup-done` and `migrated-3.0` marks.

## 3.0.0 (2026-12-02)

lean-gate 3.0: one rule core for every app, modes per folder, a machine scan with approved models, sandboxed delegation, layered memory, the token budget, release recipes, the settings repo and the 4-tab panel. The betas below list each part; this release adds the full review (D45: two Opus reviewers plus a free OpenCode second opinion) and its fixes. Upgrading from 2.x: `lean-gate migrate` (dry run first), then `lean-gate setup --yes`; see README, "Upgrading from 2.x".

Security fixes from the full review:
- A `RULES.md` in a parent folder inside the project's own repo (a monorepo package) loads as a repo layer, so it can only raise rules, never turn `owner-only` or the mandatory gate off.
- `owner-only` reads the command, not its text: quoted, path, `.cmd`, upper-case and `node cli.mjs` spellings are caught; `settings set`, `settings --web`, `mode edit`, `mode reset`, `migrate --apply` and `--undo` and edits of `lean-gate.json` and `machine.json` are covered; commit messages and heredocs that only mention a command pass.
- The release walk (`lean-gate release <target>`) counts as a release action for `release-needs-review`; `push` and `github-release` ask even on a staging target.
- `no-secrets-outward` reads NotebookEdit and outward MCP posts and knows OpenAI, Google API, npm and Bearer tokens and unquoted `KEY=` or `password:` values; `no-em-dashes` covers MultiEdit, NotebookEdit, `gh` posts and MCP posts.
- The delegation sandbox refuses secret files under Windows aliases (`::$DATA`, trailing dots, 8.3 names) and also `.git/`, `.ssh/`, `.htpasswd`, `.docker/config.json` and `.mcp.json`.
- A tag or base named like an option (`--output=...`) is never passed to `git diff`.
- `sync init` and `sync push` refuse to commit or send a secret, including one in unpublished commits, and refuse a symlinked path out of the clone.
- A `~/.claude/../` path no longer counts as Claude's own file for the mandatory gate.
- A `.lean-project` model value must look like an OpenCode model name.

Other fixes:
- Your panel press ranks above packs, so a rule the text pack raised can be lowered again.
- A project's `.lean-gate.json` may only tighten agent limits; its `quiet` and `go` routes are ignored.
- `/clear` forgets the source read; delegation is recognised in every spelling; loading `lean-gate:ponytail` no longer counts as loading lean-gate; read-only MCP tools no longer run the text rules.
- The release walk records outward steps that ran and moves on to the next; release versions must look like versions.
- `rules check` accepts a private repo's full block while its recorded confirmation holds.
- `checks` works from a subfolder; `php`, `bash` and `shellcheck` come from the PATH only; `.cmd` tools get their arguments verbatim.
- A fresh machine is marked migrated by setup; session end archives only dated drafts; `CLAUDE_CONFIG_DIR` is honored everywhere; backups never overwrite each other in the same second; `machine.json` is written atomically.
- Quadratic regexes on tool input are bounded.

## 3.0.0-beta.11 (2026-12-02)

Build step 11 of `docs/PLAN-3.0.md`: detect-first setup, the mandatory gate and the 4-tab panel. A public beta; the marketplace default stays 2.x.

Added:
- Detect-first project setup (D14): `lean-gate project detect` reads the folder (type, stack, name, remote, tracker, distribution, mode, packs, new or adopted) and asks only what it could not find, at most five questions with a recommended answer each. `lean-gate project setup --yes` registers the folder with its mode (by git remote, else by path), writes the packs line in `AGENTS.md` and the setup marker, after backups and without overwriting. `project status` shows the result. `STARTUP.md` now starts with this run instead of 21 cards.
- The panel's four tabs (D1, D2): Status (opens first, with the next action), Work, Project and Rules, and an Advanced switch that shows the advanced items. New sections: Status, Mode for this folder, Rule layers.
- `owner-only` (block, D65 G4): registering a folder, mapping folders to modes, the machine setup and model approvals are refused to Claude; the dry runs pass and the owner runs the command or presses the panel button.

Changed:
- `lean-gate-first` is the mandatory gate (D8) and defaults to block: in a folder the rules judge, no edit, agent or delegated run until the lean-gate skill is loaded and the folder is registered with a mode. Reads stay allowed, Claude's own files pass, and it only warns until the machine setup is done.
- The panel's Register button runs the detect-first setup; Start project and Adopt this folder ask Claude for it.

## 3.0.0-beta.10 (2026-12-02)

Build step 10 of `docs/PLAN-3.0.md`: settings repo, setup, settings views and other apps. A public beta; the marketplace default stays 2.x.

Added:
- The settings repo (D9): `lean-gate sync init <url>` clones your private repo; session start fast-forwards it (10 second cap, never blocks) and applies new synced keys and rule files after a backup, deleting nothing; `sync push` lists what would be published, refuses secrets and a stale clone, and publishes only with `--yes` after the owner's yes; `sync status` shows what differs. Machine choices (`opencode_go`, approved models, `machine.json`) never sync.
- First-run setup (D13): `lean-gate setup` sets the default mode, adds a tracker preset (`none`, `github`, `linear`, `planka`), runs the machine scan and writes a setup mark; a dry run without `--yes`. Session start on a new machine points at it. `setup status` lists what is left.
- `lean-gate adapters` (D49): which agent apps are found and what each gets in this repo under Phase 0 (Claude Code full; the others the `AGENTS.md` instructions and the git hooks), with the commands that fill a gap.
- Settings views (D51): `lean-gate settings` shows the four tabs with current values (a numbered menu in a real terminal), `settings get` and `settings set` for scripts, and `settings --web` serves the same tabs on 127.0.0.1 behind a random token (Host, Origin and content-type checks, a strict Content-Security-Policy, a 30 minute idle stop). Every view writes the global file after a backup.

Fixed:
- `no-secrets-outward` (and `sync push`) now catch a hardcoded secret under a quoted JSON key (`"token": "..."`).

## 3.0.0-beta.9 (2026-12-02)

Build step 9 of `docs/PLAN-3.0.md`: releases. A public beta; the marketplace default stays 2.x.

Added:
- Release recipes (D19 to D21): a `## Release` section in `AGENTS.md` with `target <name>: <steps> (staging: <steps>)` and `requires: <project> >= <version>` lines. Steps come from a shipped library (bump, changelog, checks, review, the audits, build-zip, playground-test, tag, push, github-release, svn-deploy, deploy, npm-publish, plugin-update, tracker-move); steps with no built-in command take one from `release_commands` in the global file, never from the repo.
- `lean-gate release [<target>]` walks the recipe: plan, requirements, version, then each step. Local and staging steps run; it stops before every production outward step and says what it will do, and `--go <step>` runs it after the owner's yes (D22). Optional audits (WordPress.org, accessibility) run only with `--with` (D48).
- Reviews and findings (D23, D45 to D47): `review_mode` (`main+second` by default, `main`, `outside-first`, `two-outside`) and a findings table per release (`docs/reviews/<version>.md` in a private repo, the plugin data folder for a public one). An open important finding, a skip with no reason or a fix with no failing test stops the release.
- Audits (D44, D48): the security and performance scans for the wordpress pack, `npm audit` and `composer audit` blocking on high or critical.
- `lean-gate checks fast|deep` (D41, D42): php -l, phpcs, pint, eslint, bash -n and shellcheck, plus phpstan and tsc for deep; missing tools are named.
- Rules: `insecure-code` (D43: request input into eval, a shell, unprepared SQL or unescaped output; block in the wordpress pack, also checked by the pre-commit hook), `lockfile-with-manifest` (D44) and `fast-checks-before-done` (D42).

## 3.0.0-beta.8 (2026-12-02)

Build step 8 of `docs/PLAN-3.0.md`: the text pack and end-of-turn rules. A public beta; the marketplace default stays 2.x.

Added:
- The text pack (D59): `packs/text.md` loads for every project, listed or not. It holds the text rules, a short style card and English and Bulgarian banned phrases. Any layer adds a phrase with a list line tagged `[phrase]` or `[phrase: <language>]`; `lean-gate rules build` writes them as one line per language in the AGENTS.md block.
- `no-typographic-symbols`: other dashes, curly quotes, the ellipsis character, bullets, arrows, check marks, stars, trademark signs and emoji in prose. `no-ai-phrases`: a banned phrase, matched whole. Both check prose files written with Write, Edit or MultiEdit, git commits, `gh pr`, `gh issue` and `gh release` commands and outward MCP posts; code files, code spans, blockquotes and URLs are left alone.
- `copy-needs-source`: a readme, changelog, FAQ, guide or site copy written before any source was read this session.
- The final reply of each turn is checked as well (em dashes, symbols, phrases), and two end-of-turn rules join it (D60): `no-open-items` (a report that lists open, optional, later or next-step items without asking) and `no-unverified-claims` (tested, verified or works with no test or live check this turn). Flags reach Claude with its next prompt.

Changed:
- The rule model's default for the five new rules is warn; the text pack raises `no-em-dashes`, `no-typographic-symbols`, `no-ai-phrases` and `copy-needs-source` to block. The master mode still caps them.

## 3.0.0-beta.7 (2026-12-02)

Build step 7 of `docs/PLAN-3.0.md`: tokens. A public beta; the marketplace default stays 2.x.

Added:
- A session-start budget (D28): everything session start prints, ponytail included, has a budget of about 1500 tokens. In project folders the hook prints a short routing card under the old marker instead of the whole lean-gate skill (about 1360 tokens in all here, from about 2860); the skill and its guides load when a task needs them. The hook records its size in `start-chars` in the plugin data folder.
- `lean-gate tokens`: the live session-start size against the budget, what delegated runs kept out of Claude (per model and kind of work, `--days`, `--project`), and the MCP servers that load at start in this folder with unpinned packages flagged (D33; names only, never env values). `tokens --line` is the panel's status line, `tokens ledger` lists the rows.
- The ledger (D29): every `delegate run` that gets an answer adds a row to `ledger.tsv` (date, project, kind, model, tokens in and out). Delegated answers start with a summary of at most three lines and stay under 800 words unless the brief asks for more.
- Three warn rules that never deny: `output-limiter` (D36: ssh, wp, curl, log and test output needs head, tail, `--fields`, a count format or a file), `read-cache` (D29: a file read again unchanged; empty again after a compaction) and `repeat-to-script` (D37: a sequence of two or more steps run a third time).
- AGENTS.md for models without lean-gate (D30, D65 C3): the generated block gains a "Cheapest way to work" card, and `lean-gate rules build` adds one `@AGENTS.md` import between lean-gate markers to `CLAUDE.md` (created when missing) and to `GEMINI.md` when it exists, changing nothing else.

Changed:
- `lean-gate cost` and `lean-gate gain` name the routing card where they named the skill block.

## 3.0.0-beta.6 (2026-12-02)

Build step 6 of `docs/PLAN-3.0.md`: memory in three homes, the inbox merge, layered memory. A public beta; the marketplace default stays 2.x.

Added:
- Three homes, three inboxes (D26): the state file, the plan's decisions and the lessons' local rules are the homes; lean-gate memory notes, session drafts and Claude's own memory are inboxes.
- Session end merges what needs no judgment (`lean-gate memory merge --apply --quiet`): decision notes join `## Decisions from lean-gate memory` in the project's one plan file, the newest state note replaces `## Latest lean-gate memory state` in its one state file, moved notes are archived, and drafts the state file already covers move to the drafts `archive/`. `lean-gate memory merge` alone is a dry run.
- What needs judgment waits (newer session drafts, Claude project notes newer than the state file, notes with no single target): one session-start line, `lean-gate memory inbox` lists them and `lean-gate memory done <file>` archives one after the model folds it in. Claude feedback notes are never moved: since D56 each is a workspace rule's why.
- Layered memory (D27): `lean-gate memory add "<text>" --layer group|group:<name>|pack:<name>` keeps a fact for every project under a group folder or using a pack; `memory recall` and the session-start index show the layers' notes; `memory layers` lists them. `memory link` still works and says layers replace it.

Changed:
- The session-end hook merges memory even when session drafts are off (only the gate's `mode: off` skips it).

## 3.0.0-beta.5 (2026-12-02)

Build step 5 of `docs/PLAN-3.0.md`: board cards, verdicts and lessons for delegation, and the plain-file protocol. A public beta; the marketplace default stays 2.x.

Added:
- A card per delegated run (D24): every `lean-gate delegate run` that gets an answer adds a card `D<n>` with a `run` line (model, kind, brief, output, the `@file` files, tokens). A run with no answer makes no card.
- Verdicts (D24, D25): `lean-gate board verdict <card> accepted|fixed|redone [why]`; fixed and redone need a reason of 8 or more characters; only the lead writes them.
- Nothing moves on without a verdict: `delegate run` refuses (exit 4) while a run card is open, and the rule `verdict-before-next` (block) holds a `git commit` and the next delegation in Claude Code and names open cards at the end of a turn.
- Lessons from verdicts (D25): a fixed or redone reason becomes a lesson tagged `<kind>/<model>`; the same reason twice becomes a local rule and demotes that model for that kind of work (`lean-gate scan demote <kind> <model> [--undo]`): it runs last in its chain and is not proposed while another model qualifies.
- The plain-file protocol (D31): `core/board.ts` reads the board the same way for the CLI and the gate, and the AGENTS.md rules block ends with a "Board and lessons" card (line formats, verbs, verdicts), so a model without lean-gate can append the same lines.

## 3.0.0-beta.4 (2026-12-02)

Build step 4 of `docs/PLAN-3.0.md`: modes keyed by git remote then path, the lead session, Mine. A public beta; the marketplace default stays 2.x.

Added:
- Modes (D7, D11, D65): the presets Lean, Balanced, Quality and Local (Offline renamed), each a route per kind of work, an outside delegation scope (on, read, local, off), agent caps, rule levels, hints and a lead. Every preset is editable and you can make your own (`modes` in the global file); invalid values are dropped and named.
- Which mode a folder uses (D65 G2): its git remote first (any spelling, worktrees included, read from `.git/config` directly), then the longest matching path, then `default_mode`. Only the global file maps folders, so a cloned repo cannot pick a spending mode; with no mapping and no default the 2.x routing applies. The session prompt names the mode and why, and a folder on the default gets that said.
- `lean-gate mode`: `show`, `scope`, `list`, `use`, `forget`, `edit`, `reset`; writes only the global file, after a backup to `~/.claude/lean-gate/backups/`.
- The lead session (D53) and the rule `lead-only` (block): no Agent call may run at the lead's model and effort.
- The `outside` route: that kind of work goes to `lean-gate delegate run <brief> <output> <kind>`, and a Claude agent for it is refused (`opencode-routed-work`).
- `delegate run` follows the folder's scope: off refuses every run, read only the read kind, local only local models (`scan chain <kind> --local`) and no free or go tier.

Changed:
- Sandbox folders are removed quietly and swept after an hour, since on Windows a runner's child process can hold one for a moment after it answers.

## 3.0.0-beta.3 (2026-12-02)

Build step 3 of `docs/PLAN-3.0.md`: one machine scan, the allowlist, sandboxed runs and trials. A public beta; the marketplace default stays 2.x.

Added:
- `lean-gate scan` (D3, D4, D12, D38): finds model providers and toolchains from one catalog that is data (`catalog/catalog.json`; your own entries in `~/.claude/lean-gate/tools/*.json`), lists each provider's models, sorts them into local, free, subscription and pay tiers (D6: pay-per-token is never used; auth files are read for their mode only), and writes `~/.claude/lean-gate/machine.json`. A rescan keeps the approvals, preferences, trials and confirmed tools and says when the found tools changed. Antigravity is listed as found, not drivable (D12).
- Ranking and approval (D5): tier first, then the skill table `catalog/skills.json` (the D58 trial scores); `scan approve --proposal`, `scan approve <id>`, `scan approve --for <kind> <id>`, `scan revoke`.
- The allowlist (D57): once `machine.json` exists, `delegate run` uses only models found by the scan, not pay, approved and past their trial, with tiers too. `delegate trial <model>` runs one small brief a machine checks.
- `delegate run <brief> <output> read|code|review [model]` runs the machine's chain for that kind of work: the named model, the preferred one, the rest by rank, then exit 3. Adapters for OpenCode, the Gemini CLI, the Codex CLI and Ollama; LM Studio models are listed but skipped until it has a one-shot prompt.
- Sandboxed runs (D64): every run starts in its own temporary folder with copies of the brief and the files it names with `@file <path>` lines; secret files, paths outside the project and links whose real target is either are refused.
- Toolchains (D38, D39): `scan tools confirm` puts confirmed tools on every session's shell PATH (session start writes `scan env` to the session's env file); `scan versions` picks the lowest supported install for tests and the newest for tools from the project's requirements.

Changed:
- `delegate run` copies only the files a brief names with `@file` lines; a brief that relied on files in the current folder must list them.
- `selftest` checks every compiled core module, not only `rules.js`.

## 3.0.0-beta.2 (2026-12-02)

Build step 2 of `docs/PLAN-3.0.md`: migration from 2.x and the tab model. A public beta; the marketplace default stays 2.x.

Added:
- `lean-gate migrate` (D52, D54, D56): a dry-run report of what becomes what; `--apply` backs up every touched file, the global config, the registry, the lessons and the whole memory tree (each copy checked byte for byte, the manifest written first), then converts and leaves a marker; `--undo` restores from the newest backup, moves files the migration created into the backup and keeps edits made since in `undo-replaced/`. `--workspace <dir>` names the workspace.
- What it converts: the outermost parent `CLAUDE.md` "## Standing rules" section becomes `~/.claude/lean-gate/rules/workspace.md` (private, gate tags without levels where a bullet names a gate rule) and the section keeps a pointer and an `@` import between lean-gate markers; memory decision notes go to the project's one plan file, the newest state note to its one state file, moved notes to `notes-archive.md`; notes and links stay in the inbox (`notes.md`). A project with no folder, several candidate files or an unreadable one keeps its notes.
- Session start says once per session that the 2.x settings are not migrated yet, until the marker exists.
- The tab model (D1, D2) in `core/tabs.ts`: the top row, Status, Work, Project and Rules, Simple and Advanced, and where each 2.x panel section went. The panel draws it from build step 11.

## 3.0.0-beta.1 (2026-12-02)

Build step 1 of `docs/PLAN-3.0.md`: the host-neutral rule core. A public beta; the marketplace default stays 2.x until 3.0.0.

Added:
- `core/rules.ts`, the rule model with no host calls (D49): rule ids and default levels, the master switch, rule files with `[hard]` and `[gate: <id>, <level>]` tags (D18), private or shareable files (D61), layers (the plugin's `rules/hard.md`, `~/.claude/lean-gate/rules/*.md`, `RULES.md` or `docs/RULES.md` in parent folders, packs a project's AGENTS.md lists with `lean-gate packs: ...`, the project's AGENTS.md lines), one precedence order (D62), hard floors (D17), changed-line checks and inline waivers (D63). Compiled to `core/dist/rules.js` for the CLI and git hooks; `lean-gate core build` refreshes it and `selftest` fails on a stale copy.
- The generated rules block in AGENTS.md (D16): `lean-gate rules build` writes it between `<!-- lean-gate rules: start -->` and `<!-- lean-gate rules: end -->` (public repos get shareable layers only), `rules check` says when it is stale (session start runs it), `rules show` prints what loads and resolves, `rules waivers` lists the waivers since a tag.
- Git hooks (D50): `lean-gate hooks install|uninstall|status` writes `pre-commit` and `pre-push` hooks that check the changed lines for `no-secrets-outward` and `no-em-dashes`, chain any hook already there (also under `core.hooksPath`) and fail open with a message when node or the core is missing.
- Shipped rule files: `rules/hard.md` (secrets, no pay-per-token delegation, review before release, backups on live sites) and the packs `wordpress` and `public-repo`.
- `lean-gate delegate run <brief> <output> <tier> [model]`: a model of that tier is tried first for one run.

Changed:
- A project's `.lean-gate.json` may only raise rule levels (D62); a lowering is ignored and named (toast, `project lowering ignored n`, the Project section). The Claude Code gate applies the rule layers after the config files.
- `no-secrets-outward`, `free-opencode-only` and `release-needs-review` are hard rules: no layer, repo or panel level can lower them below block (the master `mode` still can).
- The board files (`docs/BOARD.md`, `docs/BOARD-ARCHIVE.md`) are git-ignored in this public repo.


## 2.1.0 (2026-12-02)

OpenCode Go support, and forced delegation: work routed to OpenCode now goes through `lean-gate delegate`, not a Claude agent.

Added:
- Global-only config key `opencode_go` (`""` keeps Go off, or an `opencode-go/<model>` id). A project's `.lean-gate.json` drops it, because it spends your subscription. Panel button `wf-go` in Workflow and limits (`OpenCode Go: off` or `OpenCode Go: <model>`): a press switches between off and `opencode-go/glm-5.3`; another Go model is set by editing `opencode_go`.
- Routing value `go`, for a routing section and for the per-task `route` button. It is offered only while Go is on, shows no effort button (like `free`) and is grey like `free`.
- Session prompt lines for routed work: a line per section routed to `free` or `go` (write a brief, run `lean-gate delegate run <brief> <output> <tier>`, verify, start no Claude agent), and, when Go is on but nothing is routed to a runner, a line that bulk reading, sweeps, fixtures and lint loops may go to `go` first. A per-task `route` of `free` or `go` gives the same text.
- Rule `opencode-routed-work` (block, group Agents and models): while a routing section is `free` or `go`, an Agent call that matches no Claude section is refused; while the per-task route is `free` or `go`, every Agent call from the main session is refused. It acts only when OpenCode routing is in use.
- `lean-gate delegate run <brief> <output> [free|go]`: the optional tier forces OpenCode whatever the project's `.lean-project` runner says. A `go` run tries the Go model, then the free model, then exits 3; with Go off it stops and says so. The success line names the model. `delegate set opencode_model` accepts `opencode-go/*` while Go is on, and `delegate config` prints an `OpenCode Go:` line.
- The OpenCode CLI falls back to `opencode` on the PATH when the desktop app folder has none (macOS, Linux, npm installs).
- `delegate-more` points at `lean-gate delegate run ... <tier>` instead of a subagent while Reading and writing is routed to `free` or `go`, and a Bash or PowerShell command that runs `lean-gate delegate run` resets the read count.

Changed:
- Rule `free-opencode-only` lets an `opencode-go/` model through while `opencode_go` is set (paid Zen models still stop), and its refusal then mentions Go.

Fixed:
- `free-opencode-only` did not check `opencode-cli`, the desktop app's command, so a paid model run through it passed.
- Security: `opencode_cli` (the program delegation runs) and `opencode_auto` (`--auto`) were read from the project's `.lean-project`, so a cloned repo could name its own program or let the outside agent act unasked. Both are now read from `~/.claude/lean-gate.json` only; `delegate set` refuses them and a `.lean-project` that has them is ignored.

## 2.0.0 (2026-11-26)

A generic card tracker module (Planka first, for the Nashenski hub), a secrets rule, a shared board, and the removal of everything 1.x kept only for the rename and for runners nobody uses. Breaking, so a new major version.

Breaking (removed):
- Rule `one-pr-per-fix`, config key `pr_repos` and panel button `set-pr` (with its Explain line). `tracker-git-codes` replaces them. `pr_repos` in a file is named as a retired key.
- The rename leftovers: the `lean-project` command (`bin/lean-project`), reading `lean-project.json` and `.lean-project.json`, the copy of old files at the first session (`gate_migrate` in `scripts/gate-on.sh`) and the `lean-project-*` data-folder fallback. The old rule id `lean-project-first` sets nothing and is named as unknown; the old skill name `lean-project` no longer counts as a load. `lean-gate stats` still counts old `lean-project-first` log rows as `lean-gate-first`. The files `.lean-project` (delegation choice) and `.lean-project-setup` keep their names.
- `lean-gate@lean-gate-local` in `lean-gate vendor retire`.
- The delegate runners llama, ollama, unsloth, aider and goose, with `llama_url`, `llama_model`, `ollama_url`, `ollama_model`, `unsloth_url`, `unsloth_model` and `aider_model`. The runners are now `none` and `opencode`; the default `fallback` is `opencode`. A `.lean-project` that names a removed runner says so on stderr and falls back.

Added:
- Trackers. New global-only config keys `person` and `trackers` (up to 20, each with `name`, `paths`, `start`, `sync` and the patterns `start_match`, `claim_match`, `code`, `branch`, `docs`, `mirrored`, `sync_match`); a project's `.lean-gate.json` drops both, because a tracker's text reaches the session prompt. Four rules, all warn, under their own panel group Tracker rules: `tracker-card-first` (start and claim a card before editing outside the docs), `tracker-git-codes` (commits on a `<person>/<CODE>-<slug>` branch with the card code first in the subject; docs-only commits pass), `tracker-sync-after-push` (end of turn: sync after pushing mirrored docs) and `tracker-brief` (an Agent call from a tracker folder names a card code and `AGENT_NAME`, and `AGENT_MODEL` and `AGENT_EFFORT` match the call).
- Panel section Tracker, shown only in a tracker folder: the start age this session, the card codes seen, and the buttons `tr-start`, `tr-cards` and `tr-review`. In a tracker folder session start tells Claude to run the tracker's start instead of reading the index and state file.
- Rule `no-secrets-outward` (block, group Every session): no key-shaped string (Stripe, webhook, private key, GitHub, AWS, Slack, Anthropic, GitLab, hardcoded secret) in Edit, Write or MultiEdit text, in any shell command, or in the lines a `git commit` stages. Placeholders pass; the message names the kind, never the secret.
- `lean-gate ignore [dir] [--apply]`: proposes `.ignore` lines so Grep and Glob skip big unregistered folders, `backups/`, `archive/`, `releases/` and `*.zip`, and put back a repo of its own that a whitelist `.gitignore` hides.
- `lean-gate board archive [--force]` (appends the board to `BOARD-ARCHIVE.md` and removes it; refused while a card is doing or blocked), `lean-gate board export [ids]` (markdown for a tracker card comment; writes nothing), and an archive hint in the board view when every card is done or the file passes 60 lines.
- `review-scope` prints `Cards in this release:` with the card codes that start commit subjects since the last tag. `memory add --tag decision` reminds you to record the decision in the repo's PLAN file too.
- Unknown or retired config names (a rule id that is not built in or custom, and `pr_repos`) are toasted at session start and shown in the Settings section.

Changed:
- The board is the main checkout's `docs/BOARD.md` (found through `git rev-parse --git-common-dir`), so every worktree shares one board; `LEAN_BOARD` still overrides it. This applies to `board`, `check gate` and `handoff`.
- Session start loads the lean-gate skill itself in project folders (marker `[lean-gate skill loaded at session start]`, not on resume), and `lean-gate-first` counts that marker.
- Session start deletes `guard-docs-*`, `guard-test-*` and `nudge-*` marks older than 7 days and moves session drafts older than 30 days to `sessions/archive/`. Its always-on line says to run the start command first in a tracker folder.
- `distinctive-session-names`: a card code after the date (`09:30 26-11-2026 EN8 Fibank`) is fine.
- `delegate` messages: no choice yet asks for `none` or `opencode`; `check` names the fallback order when a runner is not available.
- `isPhpcsCommand` and `audit wporg` detection no longer accept the removed `lean-project` program name.

Fixed:
- Grep and Glob could not see the Nashenski product repos: the hub's whitelist `.gitignore` hid them from ripgrep. `lean-gate ignore` writes `!/<Name>/` lines that put each repo back (and keeps the 250k-file third-party folder out).
- The skill-first interruption, the most frequent one in the rule log, is gone in project folders: session start loads the skill, so `lean-gate-first` finds it before the first edit.
- From the full release review (two Opus reviewers, 20 findings, all fixed with a failing-first test):
  - Git commands inside `{ }`, `then`, `do` or `else` (`npm test; if ($?) { git tag v2.0.0; git push origin v2.0.0 }` in PowerShell, `x && { git tag v1; }` in bash) were invisible to every git rule, `release-needs-review` included.
  - A `routing` value in a repo's `.lean-gate.json` could put any text into the session prompt; values are now a model and an optional effort only.
  - `cd ..` paths and PowerShell `Set-Location`, `sl`, `Push-Location` and `chdir` now resolve to the real repo.
  - Every git call the gate makes uses `core.quotepath=off`, and every diff `--no-ext-diff --no-color`, so a diff tool or colour setting cannot hide changes.
  - `cost` and `gain` count the session-start hook without the skill block it now loads, and no longer read the caller's stdin.
  - Draft archiving moves only dated session drafts and never overwrites one; `board archive` cannot lose a line appended while it runs; `ignore` works without rg and with `'` or `[` in folder names.

## 1.1.1 (2026-11-16)

- End-of-turn rules (`state-file-fresh`, `tests-before-done`, `phpcs-before-done`, `push-after-tag`) now reach Claude: they run after the turn and cannot stop a tool, so before only the person saw a toast. The miss is saved and the new `pending-note.sh` hook hands it to Claude with the next prompt, once. At block, the note says to fix it before reporting the work done; the panel row explains this.
- The `release-needs-review` block now tells Claude what to do (run `review-scope`, review and audit the files, report, ask the person to press Reviewed) and not to retry or reword the command. Before, Claude retried the same tag several times.

## 1.1.0 (2026-11-11)

- `lean-gate audit wporg [dir or zip]`: the WordPress.org plugin review checks, one or more per detailed guideline (G1 to G17) plus the review team common issues (inline scripts and styles, unsanitized nonces and JSON, file writes outside uploads, code editors, undocumented external services, dev and translation files, outdated libraries, readme and zip limits).
- New rule `wporg-audit-before-release` (warn): a zip, tag, GitHub release or SVN commit of a WordPress.org plugin needs a finished `audit wporg` first (after the last code edit, or in the same command); vague SVN commit messages are flagged (guideline 14).
- Hardened by the release review: zips are capped at 100 MB unpacked and always cleaned up, Composer never runs on a zip and never with plugins, `build/` and `dist/` are scanned, `__MACOSX` and a `.git` inside a zip are handled, and the scan no longer holds whole files in memory.
- `reference/wp-plugin-handbook.md`: every rule from the 102 Plugin Handbook pages, with sources; WORDPRESS.md section 7 maps each guideline to its check.
- Fix: `review-scope` kept one full-review record for all projects, so a release in one project could reset another project's count. It now keeps one line per repository (an old one-line file still counts for the repo that has that tag).

## 1.0.1 (2026-11-08)

- The selftest runs on macOS too (CI matrix: Linux and macOS).
- macOS: `bin/lean-gate` parses under the system bash 3.2 (a `case` inside `$(...)` broke it); `pack status` and `cost` no longer show padded counts from BSD `wc`.
- The copy from the old lean-project folders can no longer nest a folder when several hooks start at once (seen on Linux).
- A full review recorded from the Bash tool before 1.0.0 sat in a temp folder; record it again with `lean-gate review-scope --full-done` if review-scope asks for one.

## 1.0.0 (2026-11-08)

First stable release of lean-gate (formerly lean-project): the hub with its rule gate, docked panel, vendored ponytail, performance audit, PHPCS and icm-architect, the rename, noise reduction, the Settings section and full manual, rule stats, and the coloured panel with hover help. Everything listed under the 1.0.0 betas below is in it.

Fixed by the full review:
- PowerShell commands are checked like Bash by every rule (releases, pushes, OpenCode, em dashes in commits, tests, custom Bash rules).
- A push of a branch named like a version (1.x, v2) is no longer taken for a tag push; a tag and its push in one command count as pushed.
- Committing the reviewed code plus a changelog keeps the review clear.
- A project .lean-gate.json that turns rules down is shown at session start and in the panel.
- Settings: a second Reset or Import keeps the real backup; a broken project registry is never rewritten; PR only keeps the global list; quick presses build on each other.
- Panel tool buttons wait up to three minutes and never report "done" on a timeout; Git Bash is also found next to a per-user git; a quote in the plugin path no longer breaks the panel.
- More test runners count (pest, mocha, ava, bun, go, cargo, dotnet, make test); custom rule patterns with many wildcards are refused; here-strings no longer hide commands.
- CLI: session start stays fast with many drafts; board retries no longer drop real moves; card file paths with spaces work; the card gate finds PHPCS like `lean-gate phpcs`; review, draft and gain data live in the plugin data folder, not temp; `delegate run` falls back when a runner returns nothing; `lesson --mode` at the end no longer loops; `audit security` without arguments works; `audit waste --apply` leaves file headers alone; lessons with backslashes keep them; review-scope sorts beta tags before their release; macOS-safe sed and date; the old-name migration resumes after an interruption.


## Earlier versions

Moved verbatim from the README.

- 0.31.4: the Ponytail section is removed from the panel and the full guide is added.
- 0.31.5: the route button picks a model and an effort, like Model routing.
- 0.31.6: lean-gate outranks lean-project (context limit, em dashes and routing text defer to it, a precedence line in the prompt), and the distinctive-session-names rule is built in.
- Hub (unreleased, branch hub): ponytail 5.3.3, the performance audit, PHPCS and icm-architect are vendored and switched from the panel; projects are registered, detected, started and adopted with buttons.
- 1.0.0-beta.2: Renamed to lean-gate (plugin, command, skill, config file, memory folder, rule lean-gate-first); old names still read.
- 1.0.0-beta.3: the copy to the new names runs once when several hooks start together (it nested the memory folder).
- 1.0.0-beta.4: setup-nag counts carry over; `lean-gate phpcs` finds Laragon PHP and a global Composer PHPCS when they are not on PATH.
- 1.0.0-beta.5: the routing-line rule is retired; a skill loaded before a plugin reload still counts; state, test and PHPCS reminders warn once per session; scratch folders are not judged.
- 1.0.0-beta.6: buttons look like buttons, Explain shows what each one does, a Settings section (save to this project, reminder frequency, scope, quiet warnings, panel at start, state file, PR only, public push presets, reset and undo, export and import), and the full manual in docs/MANUAL.md.
- 1.0.0-beta.7: `lean-gate stats` and a Rule stats section with one press to turn the noisiest rule off; the hit log keeps 2000 lines; PHPCS reminders only for WordPress PHP.
- 1.0.0-beta.8: colour (section and group accents, level dots, status pills, a context bar, stats bars), hover info icons in the app, routing choices shown folded, the rule builder as a card.
