# lean-gate 3.0.0: build plan

Grilled 2026-12-02 with the owner. Goal: a simpler panel, delegation to any cheaper tool the machine has (or none), modes that fit any PC, model, app and workspace, and lean-gate as a hard gate before any work. Ships as one release, 3.0.0 (owner's choice over phases), with a full review before the tag. The uncommitted 2.1 OpenCode Go work on `hub` is the base, not released on its own.

## Decisions

| # | Decision | Status |
| --- | --- | --- |
| D1 | Panel has a Simple view (default) and an Advanced switch that shows everything. Built for the owner and public users alike. | decided |
| D2 | Panel is 4 tabs: **Status**, **Work**, **Project**, **Rules**. Status opens by default. Helpers, packs, ponytail, WordPress checks and settings sit under Advanced. | decided |
| D3 | Outside delegation is one switch, off or on. Off: Claude does the work with the routing the panel sets (reading, bulk code, hard code, review, plan). On: lean-gate scans the machine for tools and models and proposes one per kind of work. | decided |
| D4 | On a scan, lean-gate proposes and the owner approves once per machine. A rescan runs when the found tools change. | decided |
| D5 | Ranking: cost tier first (local, free, already-paid subscription, then Claude), then a skill table shipped with the plugin per kind of work. A model new to the machine must pass one small trial brief before it gets real work. | decided |
| D6 | Pay-per-token models are never used for delegation. Allowed: local models, free models, flat-rate subscriptions already paid (OpenCode Go, a Gemini or ChatGPT plan through its CLI). The gate keeps blocking the rest. | decided |
| D7 | Modes: presets in the top row (Lean, Balanced, Quality, Offline), every one editable. Each folder remembers its default mode. | decided |
| D8 | Mandatory gate: in any folder, no edits, agents or delegation until the lean-gate skill is loaded (automatic at session start) and the folder is registered with a mode. Reads stay allowed so Claude can orient. `lean-gate-first` defaults to block. | decided |
| D9 | Settings follow the owner through a private settings repo that lean-gate pulls at session start. Machine facts (tools found, approved models) stay local and are rescanned. Cloud sessions clone the repo. | decided |
| D10 | One release, 3.0.0. | decided |
| D11 | Mode contents (defaults below, Offline renamed Local by D65), the providers list and the tab contents. | decided |
| D12 | Antigravity: used only if it can run a brief headless and return text (Phase 0 check). Phase 0 (2026-12-02): no CLI, only an internal language server, so it is listed as "found, not drivable". | decided |
| D13 | Other users: tracker presets (none, Planka, GitHub Issues, Linear) and a first-run setup that picks a mode and runs the scan. Planka stays a preset, not built in. | decided |
| D14 | Project setup: one run detects type, stack, git remote, tracker and distribution, pre-fills everything, picks a mode and packs, and asks only what it cannot find (about 3 to 5 questions instead of 21). Replaces the STARTUP.md cards. | decided |
| D15 | Rules come in layers: the folder tree (workspace, then group such as Nashenski, then project; each level applies below it) plus packs a project lists (wordpress, wporg, laravel, client-site, public-repo, ...). Setup proposes the packs. | decided |
| D16 | Each project's AGENTS.md gets one generated Rules block compiled from all its layers, a source note per rule, refreshed by lean-gate when a source changes. A lone clone or a cloud session still sees every rule. | decided |
| D17 | Conflicts: the more specific layer wins, except rules marked hard (secrets, no pay-per-token, review before release, backups on live sites), which nothing below can loosen. | decided |
| D18 | A rule line may carry a gate tag, for example `No em dashes in docs or commits [gate: no-em-dashes, block]`. lean-gate enforces tagged lines at that level; untagged lines are guidance. One list, no drift. | decided |
| D19 | Releases are recipes: ordered steps from a shipped library (bump, changelog, scoped review, audits, build zip, tag, push, GitHub release, WordPress.org SVN, SSH or rsync deploy, npm publish, plugin update, tracker card move). Setup proposes one from the type; release packs bring ready ones (wporg-plugin, github-plugin, laravel-app, static-site). `lean-gate release [target]` walks it. | decided |
| D20 | A repo's AGENTS.md names recipe steps from the library only. Custom shell commands for a step live in the global file, so a cloned repo cannot make lean-gate run its own commands. | decided |
| D21 | A project may have several release targets, each with a recipe; a target may require another project's version (Pro needs Commerce >= x.y) and the release stops when it is not met. | decided |
| D22 | Approvals: steps aimed at a staging or test target run without asking; every outward step to production (push, publish, SVN, deploy, plugin update) waits for a yes, with what it will do shown first. | decided |
| D23 | Review cadence unchanged: each release reviews the code changed since the last tag; a full review on each major and every 5 to 10 minor releases. | decided |
| D24 | Delegation on: every delegated run makes its own board card (brief, model, files, tokens). The gate blocks the next delegation, a commit or a done report while a run's card has no verdict (accepted, fixed, redone). | decided |
| D25 | A fixed or redone verdict needs one line on why; it becomes a lesson tagged with the model and kind of work. The same lesson twice becomes a local rule and demotes that model for that kind of work (feeds D5). | decided |
| D26 | Memory has three homes: the state file (where we are), PLAN decisions (what and why), LESSONS local rules (how to work). lean-gate memory notes, Claude's own memory and session drafts are inboxes, merged into the three at session end and then archived. | decided |
| D27 | Cross-project memory follows the rule layers: a fact for every Nashenski product lives at the Nashenski level, one for every WordPress plugin in the wordpress pack's notes. Replaces `memory link`. | decided |
| D28 | Session start has a hard budget of about 1.5k tokens: a short routing card and the compiled rules index. Mode guides, ponytail details and maps load only when a task needs them. Status shows the count. | decided |
| D29 | Token levers: path-only delegation briefs (the outside model reads the files; output capped, summary first), a token ledger (Claude, delegated, saved; per model and kind of work; in Status and the ranking), automatic handoff at the context limit (state file updated, fresh session with a 120-word brief), and a read cache (re-reading a file unchanged since it was read this session warns and points to the map). | decided |
| D30 | Models without lean-gate: AGENTS.md carries the compiled rules and a short workflow card (setup, state file, board and lessons as plain files, release recipe). CLAUDE.md and GEMINI.md are one-line pointers to it. | decided |
| D31 | Board and lessons are plain markdown with an append format written in AGENTS.md, so any model can add lines directly; lean-gate reads and checks the same files. | decided |
| D33 | MCP servers are off until a task needs them: parked by default, switched on for that folder when a task calls for one (the nash-wini-mcp skill pattern). Versions pinned, never `npx ...@latest` at every start. | decided |
| D34 | Live WordPress sites: reads go through one SSH call to WP-CLI with `--fields` and a csv or count format; builder and content writes go through MCP or site abilities (client-site rules); raw file edits last. | decided |
| D35 | SSH work is one script per task: written locally, run on the host in one ssh call, printing a summary only; full output to a file read by range. | decided |
| D36 | Rule `output-limiter` (warn by default): ssh, wp, curl, log, test and MCP-over-curl commands need a limiter (head or tail, `--fields`, a count format, or output to a file). | decided |
| D37 | A command sequence run a third time is proposed as a project script in `tools/` that prints a one-line summary. | decided |
| D38 | Toolchains: the machine scan finds every development tool from a catalog that is data, not code (languages and runtimes, package managers, local servers such as Laragon, XAMPP, Herd, containers such as Docker and Podman, editors such as VS Code and VSCodium, CLIs such as WP-CLI and gh), suggests defaults, and the owner confirms once. lean-gate puts the confirmed tools on every session's shell PATH. A tool not in the catalog is asked once and remembered; users add catalog entries as files. | decided |
| D39 | Versions come from the project (plugin header `Requires PHP`, composer.json, package.json `engines`, `.nvmrc`, `.tool-versions`, and the like for any tool): the lowest supported version runs the tests, the newest installed runs the tools. Status shows them. | decided |
| D40 | Before the build: one identical small brief goes to the strongest models OpenCode offers, Go and Zen alike (Opus 5.5, Gemini 4 Neon, GPT 6.2 as a paid baseline; gemini-4-argon, gpt-6-luna, grok-4.7, kimi-k3.1-pro, qwen4-max, deepseek-v4-pro from Go). Results go to the owner with a pick for bulk code and one for reading and doc drafts. Real delegated work still follows D6 (no pay-per-token). | decided |
| D41 | Quality and security checks come with packs and use the tools the toolchain scan found (wordpress: PHPCS, PHPStan, the security checklist; laravel: Pint, Larastan; js and ts: eslint, tsc; shell: shellcheck; more as packs). A missing tool is named once, never skipped silently. | decided |
| D42 | Fast checks (syntax, lint, format) run on the edited files before done; deep checks (static analysis, security scan, dependency audit, review) run at release on the review-scope list. | decided |
| D43 | Each pack lists its hard security rules (secrets, SQL without prepared statements, unescaped output, missing nonce, capability or auth check, eval or shell on input); they block a commit of the edited files. The rest warn. | decided |
| D44 | Release runs the stack's dependency audit (composer audit, npm audit, ...) and blocks on a known high or critical vulnerability; a manifest change without its lockfile warns at commit. | decided |
| D45 | Review mode is a setting, not a fixed rule. Default: the app's main model reviews and a second model from another family reviews security-sensitive files, the main model verifying its findings. Other choices: main only, outside first then main verifies, two outside then main verifies. The second model comes from the approved list. | decided |
| D46 | Findings go to `docs/reviews/<version>.md` (severity, file:line, verifying test, status). An open important finding blocks the release; a skipped one needs a reason. | decided |
| D47 | A finding is fixed only after a test or repro fails on it; the fix makes it pass. One that cannot be tested gets a written reason. | decided |
| D48 | Release audits: security and dependencies, and performance, run when the project has the matching pack. Accessibility and store compliance (WordPress.org and similar) are optional and asked before the audits start. | decided |
| D49 | lean-gate runs in any agent app (Claude Code, Codex, OpenCode, Antigravity, Gemini CLI, ...): a neutral core (the CLI, rule files, packs, AGENTS.md) plus thin adapters for each app's own hooks. Enforcement is as strong as each app allows. In this plan "Claude" means the app's main model; the Claude Code adapter keeps the panel. | decided |
| D50 | Hard rules also run as git hooks (pre-commit, pre-push), installed by setup, so they hold in any app, a plain terminal, or for a person. | decided |
| D51 | Settings outside Claude Code: `lean-gate settings` opens the same 4 tabs as a terminal menu, `--web` serves them as a local page. All views write the same files. | decided |
| D52 | Migration from 2.x: the first 3.0 run backs up every lean-gate file, shows a dry-run report of what becomes what, and converts on the owner's yes; `lean-gate migrate --undo` restores. | decided |
| D53 | One lead session per task is mandatory: it decides and delegates, runs at the decision level (owner: opus:max) and is the only one at that level (cap 1). Owner's mode "Mine": read sonnet:xhigh; code sonnet:xhigh for one or two files on an existing pattern, opus:high for more files, a new pattern or shared code; complex opus:xhigh; plan opus:xhigh; review sonnet:xhigh with Opus for security files and a second opinion when available; 2 agents each. Effort and the code pick are defaults, not caps: the lead may raise or lower them and says why in the brief. | decided |
| D54 | Old lean-gate memory notes are sorted by tag (decision to PLAN, state to the state file, links to layer links, notes to the inbox); the owner approves the moves in the migration report; originals archived. | decided |
| D55 | Betas ship publicly as GitHub pre-releases from a `beta` branch of the public repo; the marketplace default stays 2.x until 3.0 final; testers opt in with one command in the README and release notes. | decided |
| D56 | The workspace CLAUDE.md standing rules and memory feedback notes become the workspace rule layer, with gate tags where a gate rule exists; CLAUDE.md keeps a pointer, the memory notes stay as each rule's why. | decided |
| D57 | The approved model list is the allowlist: lean-gate never runs a model the owner has not approved, so models disabled in OpenCode are never used. Phase 0 also looks for where the OpenCode app stores its toggles, to read them. | decided |
| D58 | Build models (trial 2026-12-02, one brief, all five that answered were correct): bulk code `opencode-go/kimi-k3.1-pro` (most concise), reading and doc drafts `opencode-go/gemini-4-argon` (fastest), second-opinion review `opencode-go/gpt-6-luna`, fallback `opencode/deepseek-v4.1-flash-free`. `glm-5.3` and `grok-4.7` timed out at 7 minutes, `deepseek-v4-pro` gave no answer, `qwen4-max` ran shell commands on its own and mixed narration into its answer. | decided |
| D59 | Text rules, in a text pack every layer can extend (no-em-dashes is its first rule): no typographic or decorative symbols in prose (dashes, curly quotes, the ellipsis character, bullets, arrows, check marks, stars, emoji, trademark signs; letters in any language, code, paths, math and quotes are left alone); banned AI phrases per language plus a short style card; user-facing text is blocked until a source was read this session and feature claims are checked against code. Blocks in files, commits, PR and release bodies, tracker comments and outward posts; chat replies are flagged at the end of the turn. | decided |
| D60 | End-of-turn rules: no open items (a report listing still open, optional, later or next-step items is flagged until they are done or asked) and no unverified claims (tested, verified or works needs a test or live check this turn). | decided |
| D61 | Each layer and pack is marked private or shareable. Public repos get only shareable rules in AGENTS.md; board, lessons and review findings live outside public repos (plugin data folder or a private hub). Private repos may keep them inside. | decided |
| D62 | A repo may only tighten rules (add or raise), never lower them; lowering happens in the owner's global layers or the panel. One precedence order covers every source: hard rules, then global, group folder, packs, repo additions, mode levels. | decided |
| D63 | Safety valves: hard rules check the changed lines only; an inline waiver with a reason passes one line and is listed in the release review; the off, warn, block master stays in the top row and off always works, even in a folder that is not set up. | decided |
| D64 | Delegated runs are sandboxed: each runs in its own folder or worktree, read-only unless the brief allows edits, with a deny-list for secret files (ACCESS, `.env`, `wp-config.php`, keys). Only the main model writes the board, lessons and verdicts. | decided |
| D65 | Plan review fixes adopted (2026-12-02): AGENTS.md holds hard rules and an index, loaded by an `@AGENTS.md` line inside lean-gate's markers, never rewriting a user's CLAUDE.md (C3); delegation scope is a mode field and Offline is renamed Local (C5); folders map to modes by git remote, then path, with a default mode and a notice (G2); fallback when no model is up goes to the next approved model, then the main model, and a failed verdict never becomes a lesson (G3); folders are registered only through setup or the panel, never by the agent, and the gate warns until setup (G4); versioned binaries are kept by path and Status names the one used (G5); adapters report the auth mode and an unknown one counts as pay-per-token (S2); registration means trust, staging hosts are classed in the global file with production the default, and the web settings view needs a token (S5); dependency audits count shipped dependencies only, with waivers (S6); git hooks chain with existing ones (husky, core.hooksPath); presets name roles, mapped to each app's models. | decided |
| D32 | Size: 3.0 is large. It still ships as one release (D10), built in the order under "Build order", with each step tested and tagged as a public beta before the next. | decided |

## Phase 0 checks (facts, with defaults)

- Antigravity headless: does its install expose a CLI or agent mode that takes a prompt and prints text? Default: not drivable.
- LM Studio: `lms ls` lists downloaded models, `lms server status` says whether its local server (OpenAI-compatible) is up. Default: use it only while the server is up.
- Ollama: only leftover app files on this PC. Default: detect the `ollama` command only, never probe ports unless it is installed.
- OpenCode: `opencode models` lists free and Go models (works today).
- Gemini CLI and Codex CLI: not installed here; detect by command name for other machines.
- Each app's hooks (D49): what Codex, OpenCode (plugins), Gemini CLI (extensions) and Antigravity let a tool check before a command, an edit or an agent call, and whether they show a panel. Default: AGENTS.md, the CLI and git hooks only, until an adapter is proven.
- Which models each app's main model can be (Antigravity offers Claude, Codex does not), so the review mode's defaults fit the app.

## Providers (scan list, proposal)

| Provider | Found by | Tier | Run |
| --- | --- | --- | --- |
| LM Studio | `lms` on PATH or its app folder | local | its local server, a short node client |
| Ollama | `ollama` on PATH | local | `ollama run <model>` |
| OpenCode free | the OpenCode CLI | free | `opencode run -m opencode/*-free` (today's runner) |
| OpenCode Go | the CLI plus `opencode_go` on | subscription | `opencode run -m opencode-go/*` (2.1 code) |
| Gemini CLI | `gemini` on PATH | free or subscription | `gemini -p` |
| Codex CLI | `codex` on PATH | subscription | `codex exec` |
| Antigravity | its app folder | subscription | only if Phase 0 finds a headless mode |

Each provider is a small adapter in `bin/lib/delegate.sh`: found, up, list models, run a brief to a file. The scan writes `~/.claude/lean-gate/machine.json` (local only, never synced).

## Modes (defaults, proposal)

| Mode | Outside delegation | Reading | Bulk code | Hard code | Review | Plan |
| --- | --- | --- | --- | --- | --- | --- |
| Lean | on | best approved outside model | best approved outside model, Claude checks | Claude opus:high | Claude opus:high | Claude opus:high |
| Balanced | on, reading only | best approved outside model | Claude sonnet:high | Claude opus:high | Claude opus:high | Claude opus:high |
| Quality | off | Claude sonnet:medium | Claude sonnet:high | Claude opus:xhigh | Claude opus:xhigh | Claude opus:max |
| Offline | local only | local model | local model, Claude checks | Claude | Claude | Claude |

Agent caps and rule levels stay per mode in Advanced. A folder's default mode lives in the global file (folders map to modes by path), so a cloned repo cannot pick a spending mode.

## Panel (proposal)

- **Top row (every tab):** mode button, context meter, Advanced switch, Hide.
- **Status:** state file age, tests, review due or reviewed, setup needed, the next action as one button (Update state, Run tests, New session, Set up project).
- **Work:** mode presets, outside delegation on or off, the approved model per kind of work with Rescan and Approve, OpenCode Go switch, agents per turn. Advanced adds per-section effort and caps, delegate-after-reads and context limit.
- **Project:** registry and setup, memory, lessons, board, tracker (in a tracker folder), review-scope. Advanced adds the walk test and memory import.
- **Rules:** rules by group with level buttons, stats, recent violations. Advanced adds the rule builder and custom rules.
- **Advanced only:** helpers, packs, ponytail, WordPress checks, settings (save target, reset, export and import, settings repo).

## Settings repo (D9)

- `lean-gate sync init <git url>` (outward: the owner creates the private repo and confirms), `sync pull` at session start (fast-forward only, never blocks the session), `sync push` after a panel change (asks first).
- Synced: modes, folder-to-mode map, routing, rules, trackers, person. Never synced: `machine.json`, approved models, secrets, the violations log.

## Rule layers (D15 to D18, proposal)

- Sources: `~/.claude/lean-gate/rules/` (workspace level and packs, synced by D9), a `RULES.md` in any parent folder (group level, like `Nashenski/docs/RULES.md` today), the project's own lines in its AGENTS.md above the generated block.
- Packs shipped: `wordpress`, `wporg`, `woocommerce`, `bricks`, `laravel`, `client-site`, `public-repo`, `homelab`. Users add their own as markdown files.
- Generated block in AGENTS.md, between `<!-- lean-gate rules: start -->` and `<!-- lean-gate rules: end -->`, one line per rule with `(from: <layer>)`. Hard rules first, marked `[hard]`. lean-gate never edits outside the markers.
- `lean-gate rules build` refreshes the block; session start warns when a source is newer than the block.

## Release recipes (D19 to D22, proposal)

```
## Release
target github: bump, changelog, review, audit security, audit perf, tag, push, github-release, plugin-update
target wporg: bump, changelog, review, audit wporg, build-zip, svn-deploy  (staging: playground-test)
requires: nashenski-commerce >= 2.4
```

- Each step is a library item with a check (what it verifies) and, for outward steps, a production or staging flag. A step needing a command the library does not know (a custom deploy) takes it from the global file by name.
- `lean-gate release` prints the plan first (steps, which ask, which are staging), then runs local steps, then asks per production outward step.

## Plain-file protocol (D24, D25, D30, D31, proposal)

- Board line: `- YYYY-MM-DD HH:MM | <card> | <who> | <status or verdict> | <text>`. Verdicts: accepted, fixed, redone. A delegated run's card id starts with `D`.
- Lesson line: `- YYYY-MM-DD | <kind>/<model> | <what to do differently>`.
- AGENTS.md workflow card (about 25 lines): read the state file first; rules block; how to append to the board and lessons; the release recipe; what needs the owner's yes.

## Cheapest way to work (D28, D29, D33 to D37; becomes part of the AGENTS.md workflow card)

From cheapest to dearest, take the first that does the job:

1. **Know, do not look:** the state file, the rules block and the code map answer most questions. A file read this session and unchanged since is not read again.
2. **Find before reading:** grep for the symbol, then read only that range. Never a whole file over about 300 lines.
3. **Delegate by path:** reading, sweeps, fixtures and doc drafts go to the approved outside model with a brief that names files; its answer is capped and starts with a summary.
4. **One script, one call:** a multi-step job (SSH, WP-CLI, a build) is one script that prints a summary; full output goes to a file read by range. Repeated sequences become project scripts.
5. **Limit every output:** head or tail, `--fields`, a count format, or a file. The `output-limiter` rule checks it.
6. **Cheapest channel per job:** WP-CLI over SSH for site reads, MCP or abilities for builder writes, raw file edits last. MCP servers are on only for the task that needs them.
7. **Claude agents last:** a subagent only for work an outside model cannot do well (design, security, review), with the routed model and effort.
8. **Fresh session at the limit:** the state file is updated and a new session starts from a 120-word brief.

## Toolchains (D38, D39, proposal)

- Catalog entries: `name`, `kind` (language, package manager, server, container, editor, cli), commands to look for, install folders to search (for example `C:/laragon/bin/php/*`, `~/.nvm/versions/node/*`, `/opt/homebrew/bin`), the version command. Shipped for the common tools; users add their own as files in `~/.claude/lean-gate/tools/`.
- Found on this machine (2026-12-02): Laragon with PHP 8.0 to 8.5, Composer and MySQL (none on the shell PATH), Node and npm in Program Files, git, gh, LM Studio's `lms`; Python is only the Windows Store placeholder; WP-CLI, Docker and Podman were not found.
- Confirmed tools go into `machine.json`; a session-start hook adds them to PATH for Bash and PowerShell.

## Build order (D32, decided 2026-12-02 after the plan review)

Each step ends with its tests green and a public beta tag (`3.0.0-beta.N`, D55). Bulk code goes to the D58 models with path-only briefs; the lead keeps the core rule logic, security code and the review.

0. Done 2026-12-02: model trial (D40, D58), local Phase 0 (LM Studio found but its server is down; Antigravity has no CLI, only `language_server.exe`, so it is "found, not drivable"), plan review folded in (D61 to D65), S1 fixed in 2.x (`d50e690`).
1. Core: the rule model in a host-neutral module compiled to JS (rules, layers, packs, private or shareable, precedence D62, hard rules, changed-line checks and waivers D63), used by the Claude Code adapter, the CLI and the git hooks; hooks fail open loudly when node is missing (D15 to D18, D49, D50, D61 to D63).
2. Migration (D52, D54, D56) and the tab model in the core (what each tab shows, D1, D2), so later steps add to it.
3. One machine scan for providers and toolchains from one catalog; approval and the allowlist; sandboxed runs; trials; fallbacks (D3 to D6, D12, D38, D39, D57, D64, building on the 2.1 Go code).
4. Modes keyed by git remote then path, the lead session, Mine (D7, D53, D65).
5. Board cards, verdicts, lessons for delegation; the plain-file protocol (D24, D25, D31).
6. Memory three homes, inbox merge, layered memory (D26, D27).
7. Tokens: start budget, AGENTS.md index with the `@AGENTS.md` line, path-only briefs, ledger, auto handoff, read cache, MCP parking, output limiter, script promotion (D28 to D30, D33 to D37).
8. Text pack and end-of-turn rules (D59, D60).
9. Release recipes, targets, approvals and staging classes; checks per pack, dependency audit, review modes, findings files, failing-test proof, release audits (D19 to D23, D41 to D48).
10. Settings repo, other-user presets, terminal and web settings views (token), adapters for other apps as Phase 0 allows (D9, D13, D49, D51).
11. Detect-first setup and the mandatory gate (D8, D14), then the 4-tab panel in Simple and Advanced (D1, D2): last, so they show what is built.
12. Docs, full review, 3.0.0. Done 2026-12-02 on `hub` (two Opus xhigh reviewers and a free OpenCode second opinion, 36 findings fixed, findings in the plugin data folder); tag and push wait for the owner.

## Done when

Tests for: each provider (found, up, run, fallback, auth mode), the scan, approval and allowlist, sandboxed runs, modes and folder keys, precedence and repo-only-tightens, hard rules on changed lines and waivers, migration and undo, git hooks (chaining, node missing), staging classes and approvals, text rules, the mandatory gate and the off switch, settings sync, the 4 tabs in Simple and Advanced. Selftest, validate, tsc; MANUAL, CHANGELOG, HUB and the guides updated; full review (D45 review mode); then the owner's OK to tag and push 3.0.0.
