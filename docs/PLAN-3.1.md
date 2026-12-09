# lean-gate 3.1: simpler panel, Codex, WordPress standards, project memory

Grilled with the owner on 2026-12-09. Builds on 3.0.2 (committed on `hub` as `1368d35`: panel on attach, folder-aware facts, `folder_workflows`).

## Goal

The owner works across many projects and folders. lean-gate should apply the right standards for the folder in hand (WordPress, server work, linters, review), keep those standards current, keep each project's memory and settings in one place, and show all of it in a panel that is small enough to use daily.

## Decisions

### Panel

- **D1.** Three tabs instead of four. **Now**: next action, tests, review, context, mode and Refresh (at most 6 items). **Codex**: one card per kind of work. **Settings**: mode, routing, limits and rule levels, folded. Memory, lessons, board and stats go to one Project fold under Settings. Anything not used weekly leaves Now and Codex.
- **D2.** Refresh re-reads every folder fact, the project line included (closes HANDOFF Next item 0).
- **D3.** Rule presets ("Solo fast", "Client WordPress", "Public plugin release") replace the 40+ toggles on the main view. Single rule levels go under Advanced.

### Codex cards (each: applies here?, what it checks and when, tools installed, Run now)

- **D4. WordPress card.** Guide WORDPRESS.md plus the `wp-*` skill to load per file kind. On edit: `php -l`. Before done: WPCS on changed files and a browser check on the project's test site, restored after. Before release: Plugin Check, `audit wporg` for wp.org builds, HPOS and i18n checks for WooCommerce.
- **D5. Scope (owner).** All WordPress code gets security, WPCS, i18n and the handbook. The WordPress.org directory rules (no locked features, no outside updates, readme) apply only to wp.org builds.
- **D6. Security (owner).** Block before done: WPCS security sniffs (escaping, sanitizing, nonces, prepared SQL) must pass on changed files. `wp-security-review` must have run when a changed file is risky code (owner): it touches `$_GET`, `$_POST`, `$_REQUEST`, `$wpdb`, REST routes, AJAX handlers, file or upload code, options saved from forms, shortcodes or block render output. Detected by the gate.
- **D7. Checkers (owner).** Official tools first: WPCS (WordPress-Extra plus security), PHPCompatibility, PHPStan with WordPress stubs, Plugin Check (`wp plugin check`). The own `wporg.sh` audit stays only for what those miss (G5 trials, G8 updates, readme).
- **D8. Tool setup (owner).** `lean-gate setup` installs WPCS, PHPCompatibility and PHPStan machine-wide through Composer.
- **D9. Laragon (owner).** `tokenforge.test` is the primary test target. When a check needs a different setup (another WordPress or PHP version, WooCommerce, multisite), lean-gate may create a new Laragon site for it and keeps it for later tests on that setup (no deleting). Each site's setup is recorded so it is reused.
- **D10. Rollout (owner).** Each project gets a baseline of today's findings (PHPCS and PHPStan); only findings in new or changed lines block. Old findings show in the card as debt.
- **D11. Server card.** Hosts per project marked staging or live; dry run first; backup before any database change or search-replace; live only after the owner's OK; output limiter on; a short runbook per project (logs, restart, restore).
- **D12. Linters and quality card.** Tools detected from the repo's own files (PHPCS, PHPStan, ESLint, tsc, Stylelint, ShellCheck, `composer validate`, Prettier), run as a ladder: fast on edit (syntax and lint on changed files), full before done (tests plus PHPStan or tsc), deep before release (review). Shows missing, failing or passing, with Install for missing tools.
- **D13. Review card.** One table instead of scattered rules. Defaults: typo or docs, none; normal change, one reviewer before merge (`ponytail-review`); security, payments or authentication, Opus plus `wp-security-review` for WordPress; release, full `review-scope`. Each row also sets the reviewer model and where the verdict is recorded.

### Keeping the WordPress standards current

- **D14. Manual update with a nudge (owner).** No scheduled job. Session start in a WordPress folder nudges once the suite is older than 30 days ("WP standards last updated N days ago: press Update standards"), and the pill shows it as the next action. Never outside WordPress work.
- **D15. Sources (owner, all four).** Plugin Developer Handbook, Plugin Directory detailed guidelines and Common APIs security pages; WPCS, Plugin Check and phpstan-wordpress release notes; make.wordpress.org/core dev notes and the WooCommerce developer blog; Patchstack, Wordfence and WPScan write-ups.
- **D16. Update flow (owner).** Update standards: Claude reads the sources since the last update date, writes the changes (guide lines, checks, tool versions) on a branch in lean-gate with a what-changed list, runs the selftest, and asks the owner before merging and releasing. The suite records its update date and source versions.

### Project memory and settings

- **D17. Memory key (owner).** Notes belong to the registered project that holds the folder, so worktrees, subfolders and branches share one memory. A folder outside every project falls back to its git repo's main checkout.
- **D18. Old split notes (owner).** A merge with a dry run first: worktree names (`hungry-bassi-145068`, `goofy-payne-3e8f1a`, `gracious-vaughan-47fdf1`) and subfolder names (`docs`, `release-0250`, `nashenski-tools`) go into their project; the owner approves; old files are archived; undo kept.
- **D19. Bloat (owner).** Past 40 live notes per project, session start nudges a consolidate step (still-true facts fold into the state file or decisions, the rest go to the archive). Lessons the same at 60 lines (now 102).
- **D20. One project entry (owner).** Each project in `lean-projects.json` holds its mode, workflow, test site, Codex settings and tracker. It replaces `folder_modes`, `folder_workflows` (3.0.2) and tracker `paths`; a migration converts them with a dry run. Owner-only, so a cloned repo cannot set it; the panel edits it. CLAUDE.md keeps code-level rules only.

### Verification

- **D21. Done means checked (owner).** Before Claude says done, it questions it: re-check this turn's evidence (tests run, output read, diff seen, live check) for its own work and for every agent's report, and say what was not checked. The gate: `no-unverified-claims` also fires when a reply relays an agent's "done" with no check of its result this turn.

## Bugs to fix first (found 2026-12-09)

- B1. `claude plugin test` (and likely `npm test`, `composer test`, `pnpm test`) is not seen as a test command, so `tests-before-done` nags after tests ran.
- B2. `owner-only` refuses a read-only `node -e` of `lean-gate.json`.
- B3. `folder_modes` maps `kristian-zhelyazkov-site` to a mode named Lean that does not exist; check that the panel names this.
- B4. In a child folder of a registered workspace, Unregister removes the whole parent entry (HANDOFF Next item 0).
- B5. 125 tsc errors in `mod.test.tsx` (the `config()` helper type, Agent `effort`) hide real ones.
- B6. lean-gate adds about 6 prompt sections every session; merge them into one short block.
- B9. (3.0.2 review, low) `isTestCommand` resolves a variable to its first assignment, even one inside quoted text: use the last assignment before the segment, outside quotes.
- B10. (3.0.2 review, low) the newest-plan pick sorts whole paths: sort on the file name and accept only `PLAN-<n.n>.md`.
- B2 was dropped in review: a `node` one-liner naming an owner file stays refused (a deny-list of write calls was bypassed four ways).
- B8. The selftest flags `core/dist` as stale only when an exported function name is missing, so a changed constant (the `SYNCED_KEYS` list in 3.0.2) slipped through. Compare a fresh build with the committed one.
- B7. `lean-gate memory add --tag decision` points to the oldest plan file (`docs/PLAN-2.0.md` here) instead of the newest; pick the newest `PLAN*.md` (or the project entry's plan, D20).

## Noise and trust (from `lean-gate stats 30`, 2026-12-09)

2009 rule hits in 30 days; about 1800 were warnings. A warning that fires on most edits teaches Claude to skip warnings, real ones included.

- **D22. Fix the noisiest rule.** `tracker-card-first` fired 1046 times (52% of all hits), all warnings: it misses a card that was already claimed, or fires on every edit after the first. Find the cause; until then it warns once per session.
- **D23. Noisy rules surface.** A rule with more than 100 warnings in 30 days shows on the Now tab as "noisy: fix or turn off", with both buttons. Every warning fires at most once per session per file.
- **D24. Precision of the prose rules.** `no-unverified-claims` fired 151 times; at least one hit this session was a tool description, not a claim. It judges only the final reply's own done statements ("done", "fixed", "works", "passes"), and D21 adds relayed agent claims.
- **D25. Keep the full log.** The hit log keeps only 2000 rows and was full, so 30-day stats are already cut. Rotate by month into archive files instead.
- **D26. Hook cost.** The gate runs on every tool call (config, layers, git). Not measured yet: add a timing line to `lean-gate stats` (median and slowest hook) and act if the median passes 100 ms.

## Release hygiene

- **D27. Live check in the real app.** The HANDOFF still says the 3.0.1 pill was never seen in the desktop app. Each release that changes the panel gets one live check (open a session, see pill and panel, switch sessions) before it is called done.
- **D28. No release backlog.** 3.0.1 was never tagged and 3.0.2 is unpushed. One `lean-gate release` run does version, changelog check, fast-forward, tag, push (after the owner's OK) and plugin update, so releases do not pile up.

## Tokens

Every turn resends the whole conversation, so the size of the conversation times the number of turns is the bill. A fresh chat starts at 80.6k to 87.6k tokens (first reply of the last five sessions in lean-project and Nashenski, read from the transcripts on 2026-12-09). The 1058 that `lean-gate tokens --line` printed is only lean-gate's own session-start text, a small part of it. Delegation kept about 522k tokens out of Claude in 30 days (15 runs).

### Where the 80k comes from (2026-12-09)

- Instruction files: about 3.2k (workspace CLAUDE.md 2.0k, its imported rules 0.7k, workspace MEMORY.md 0.4k, global CLAUDE.md 0.1k).
- Skill listing: about 4.5k for user and plugin skills (15 `wp-*` skills about 2.4k, ui-ux-pro-max 8 skills about 1k, ponytail listed twice: its own plugin and lean-gate's copy), plus the claude.ai skills (docx, pptx, xlsx, pdf and others).
- Hook output: about 2k (ponytail rules, lean-gate card and map, memory lines).
- The rest, about 70k: Claude Code's own instructions and the built-in tool definitions, plus what the desktop app adds: the built-in Browser (about 20 tools), the artifacts server (42 tools), Claude Docs (8 tools and its instructions), the "Summary and next steps" tools and guide, session and Remote Control guidance. Not under lean-gate's control and not measurable per part from here; the per-switch savings below are measured by D36 before and after.

### A fresh chat under 10k

- **D36. Measure the real number.** (Built 2026-12-09.) `lean-gate tokens` and the Now tab report the fresh-chat size (first reply's context, median of this folder's last five sessions) against a 10k target, and keep lean-gate's own start text as a separate line. Every change below is judged by this number.
- **D37. `lean-gate start` (the under-10k path).** (Built 2026-12-09. Measured first reply in lean-project: desktop app 81474; six tools 13788; four tools 11771; also no output style and no ponytail text 10554; shipped command 10584; the same outside the workspace 4984. Default tools are now Bash, Read, Edit, Write; `--with search` adds Grep and Glob.) Starts Claude Code in a terminal with: `--system-prompt-file` (a generated prompt of at most about 1.5k tokens: the standing rules, this project's state file and next step, the done check), `--tools Bash,Read,Edit,Write,Grep,Glob`, `--strict-mcp-config` (no MCP servers), `--disable-slash-commands` (no skill listing). Add-ons only on request: `--with browser`, `--with wp` (WordPress skills), `--with agents`. Target under 10k; checked by D36 on the first real run. `--bare` is not used: it needs an API key, not the owner's subscription login.
- **D38. Desktop app diet (owner's switches, measured by D36).** First and biggest, for the app and `start` alike: the workspace CLAUDE.md chain costs about 5.5k of the 10.5k `start` session (measured 2026-12-09); Done 2026-12-09 on the owner's yes: the workspace CLAUDE.md is 1138 characters (was 7950), the map moved word for word to Dashboard.md ("Workspace map"), backups in `archive/workspace-CLAUDE-2026-12-09-before-slim.md` and `archive/Dashboard-2026-12-09-before-map.md`. `lean-gate start` measured 7327 after it. Browser tools off unless a task needs them; Claude Docs connector off; "Summary and next steps" off; claude.ai skills off unless needed; ui-ux-pro-max on only in design projects; the `wp-*` skills moved from the user scope to the WordPress projects' own `.claude/skills`; one ponytail, not two; the workspace CLAUDE.md cut to about 400 tokens (the project table moves to Dashboard.md). The app cannot reach 10k, but every switch here shrinks every one of its sessions.
- **D39. Per-project profiles.** The project entry (D20) names what the project needs (browser, WordPress skills, design skills, agents), so `lean-gate start` and the diet list follow the folder instead of loading everything everywhere.

- **D29. Earlier fresh sessions.** `context_limit` is 500000 in the owner's global file, so the "start a fresh session" nudge comes late. Default 200000, with the handoff written at 150000, and the nudge names the state file and next step so the new session starts from those alone.
- **D30. Fewer round trips from blocks.** 176 blocks in 30 days; each costs a refused call plus a retry. A block message says the exact fix in one line, and rules that can check before the call is written (session titles, em dashes in Write text) say so in the session prompt, so the first try passes.
- **D31. Warnings cost context.** About 1800 warnings in 30 days, each added to the conversation. With D23 (once per session per file) and D22 (the noisy tracker rule), most of that text goes away.
- **D32. One short prompt block.** The 6 lean-gate prompt sections (mode, precedence, runner, memory, lessons, workflow) merge into one block of at most about 120 words, sent once per session (B6).
- **D33. Delegate the reading.** Big reads (a whole plugin, a long log, a handbook page) go to the outside reader through `delegate run` by default, with a 30-line answer limit; `read-cache` and `output-limiter` stay. The Now tab shows tokens kept out per week, so the owner sees it working.
- **D34. Effort by default.** The lead runs at the mode's effort; max effort only for planning and security review. Mine mode's `opus:max` lead and the global `plan: opus:max` are checked against real need before 3.1 ships.
- **D35. Prompt caching friendly.** The session prompt block changes only when the folder or mode changes, never per turn, so cached tokens stay cached.

## Open, with defaults

- PHPStan level for WordPress projects: default level 6 with a baseline (D10).
- Which Laragon sites exist and their setups: read from Laragon at setup time, not asked.
- Whether the Server card's host list starts empty or is filled from each project's HANDOFF: default, filled by a dry run the owner approves.

## Build order

0. Tokens first (owner, 2026-12-09): D36 measure, D37 `lean-gate start`, then the D38 list.
1. Bugs B1 to B7, release 3.0.2 with them or as 3.0.3.
2. Project entry and memory key (D17, D18, D20), with the migration's dry run and undo.
3. Panel tabs and Codex frame (D1 to D3), cards reading the project entry.
4. WordPress card, tools and Laragon (D4 to D10), then Update standards (D14 to D16).
5. Server, linters and review cards (D11 to D13); D19 nudges; D21 gate change; noise fixes D22 to D26 (D22 and D25 can go into step 1).
6. Full review, docs (MANUAL with every step), live check in the app (D27), release 3.1.0 with one release run (D28).
