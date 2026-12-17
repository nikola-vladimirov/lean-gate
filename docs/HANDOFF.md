# lean-gate hub: handoff

Updated 2026-12-02 (3.0.0 released with tag `v3.0.0`; 3.0.1 pushed to `main` and `hub` and installed here, not tagged yet; see below). `2.0.0` released (tag `v2.0.0` on `main` and `hub`, GitHub release page, full review recorded at v2.0.0, installed as lean-gate@lean-gate 2.0.0; see "2.0.0" below). Repo `nikola-vladimirov/lean-gate` (renamed from lean-project 2026-11-08). The local folder stays `E:\Claude Sessions\lean-project` (sessions and memory are keyed by it). Work continues on `hub`; release by fast-forwarding `main`.

Guides: `docs/HUB.md` (start here), `docs/MANUAL.md` (every button, rule, setting and command; update it with every feature or fix, `lean-gate selftest` checks it), `skills/lean-gate/STRUCTURE.md` (project layout), `CHANGELOG.md` (every version), `docs/PLAN-2.0.md` (the 2.0 spec), `docs/PLAN-3.0.md` (the 3.0 plan), `docs/GLOSSARY.md` (terms).

History (verbatim in `docs/HANDOFF-ARCHIVE.md`): the rename and betas, **1.0.0** full review and release, **1.0.1** macOS CI and the migration race, **1.1.0** WordPress.org review safeguards (`audit wporg`). **1.1.1**: end-of-turn misses reach Claude via `scripts/pending-note.sh`, clearer release-block message.

Release steps: commit on `hub`, `git fetch . hub:main` (fast-forward, no branch switch: other sessions share the folder), Reviewed mark, tag, `lean-gate review-scope --full-done` only after a full review, push `main`, `hub` and the tag (needs the user's OK), `gh release create` with the CHANGELOG entry, `claude plugin marketplace update lean-gate` and `claude plugin update lean-gate`.

Contents table below: open only the section you need.

<!-- toc -->
- 39-49: 2.0.0: trackers, removals, local fixes (2026-11-26)
- 50-59: 2.1.0: OpenCode Go and the S1 fix (2026-12-02, committed on `hub`, not released)
- 60-63: 3.0.0: the plan (grilled 2026-12-02)
- 64-72: 3.0.0-beta.1: build step 1, the rule core (2026-12-02, released as v3.0.0)
- 73-80: 3.0.0-beta.2: build step 2, migration and tabs (2026-12-02, released as v3.0.0)
- 81-89: 3.0.0-beta.3: build step 3, machine scan, allowlist, sandbox (2026-12-02, released as v3.0.0)
- 90-97: 3.0.0-beta.4: build step 4, modes and the lead (2026-12-02, released as v3.0.0)
- 98-106: 3.0.0-beta.5: build step 5, cards, verdicts, lessons (2026-12-02, released as v3.0.0)
- 107-114: 3.0.0-beta.6: build step 6, memory homes and layers (2026-12-02, released as v3.0.0)
- 115-125: 3.0.0-beta.7: build step 7, tokens (2026-12-02, released as v3.0.0)
- 126-135: 3.0.0-beta.8: build step 8, text pack and end-of-turn rules (2026-12-02, released as v3.0.0)
- 136-146: 3.0.0-beta.9: build step 9, releases (2026-12-02, released as v3.0.0)
- 147-156: 3.0.0-beta.10: build step 10, settings repo, setup, views, adapters (2026-12-02, released as v3.0.0)
- 157-165: 3.0.0-beta.11: build step 11, detect-first setup, mandatory gate, 4-tab panel (2026-12-02, released as v3.0.0)
- 166-172: 3.0.0: build step 12, docs, full review (2026-12-02, released as v3.0.0)
- 173-180: 3.0.1: the pill and owner buttons (2026-12-02, pushed to `main` and `hub` as `40682b5`, installed here; tag and release wait for Reviewed)
- 181-192: 3.0.2: surfaces in the desktop app, folder-aware facts and workflow (2026-12-09, released: tag `v3.0.2` on `55aa7cb`, `main` and `hub` pushed, GitHub release, installed here)
- 193-202: 3.0.3: gate friction fixes (2026-12-14, released: tag `v3.0.3` on `4a6bbcd`, `main` and `hub` pushed, GitHub release, installed here)
- 203-207: 3.0.4: owner-only git (2026-12-14, released: tag `v3.0.4` on `d32272b`, `main` and `hub` pushed, GitHub release, installed here)
- 208-217: Next
- 218-221: Commands
- 222-225: Last lean-gate memory state (migrated 2026-12-02)
- 226-228: Latest lean-gate memory state
<!-- /toc -->

## 2.0.0: trackers, removals, local fixes (2026-11-26)

Asked for by the user: make lean-gate fit the Nashenski hub's Planka workflow, remove what is dead, improve local work. Spec and decisions: `docs/PLAN-2.0.md`. Built by two Opus coding agents (hooks; CLI and scripts) in parallel, docs by Sonnet, checked here.
- **Trackers** (global-only `person` and `trackers` keys, so a cloned repo cannot inject prompt text): rules `tracker-card-first`, `tracker-git-codes` (replaces `one-pr-per-fix` and `pr_repos`), `tracker-sync-after-push`, `tracker-brief`, all warn; a Tracker panel section; a session-start note to run the tracker's `start` instead of reading the index and state file. The user's global config has the Nashenski Planka entry (backup `~/.claude/lean-gate.json.bak-before-2.0.0`).
- **`no-secrets-outward`** (block): replaces the user's `secrets-in-files` custom rule once 2.0 is installed (remove that custom rule then).
- **Removed:** the rename shims (`bin/lean-project`, old config names, `gate_migrate`, `RENAMED_RULES`), the llama, ollama, unsloth, aider and goose runners.
- **Local:** session start loads SKILL.md itself (the `lean-gate-first` block fired 72 times in 30 days), prunes old markers, archives drafts; `lean-gate ignore` (workspace `.ignore` hides `Software Stuff/`, 250k third-party files; `Nashenski/.ignore` puts back the product repos the hub's whitelist `.gitignore` hid from Grep); `board archive` and `export`, one board per repo across worktrees; `review-scope` lists card codes; unknown config names are named.
- Done outside the repo: memory consolidated (8 notes archived), boards archived (Nashenski Commerce and TokenForge locally; Pro committed `70972a1` on its `main`, not pushed), hub `docs/RULES.md` line about the checks committed `c49c393` on nashenski-hub `main`, not pushed (then `node planka/sync.mjs` for each project). Boards left: Groundhogg, Shop and temu have open cards; `nashenski-pro-wt-bridge` holds its branch's copy.
- Full review (two Opus reviewers, the whole hooks and shell code): hooks 12 findings (high: git commands inside `{ }`, `then` or `do` were invisible to every git rule, PowerShell `if ($?) { ... }` included; also a repo's `routing` value could inject prompt text, a pre-2.0 bug), CLI 8 findings (draft archiving could move non-draft notes, `board archive` could lose a line). All fixed with failing-first tests by two Opus agents; checked here. Left on purpose: the before-call code-edit checks ignore MultiEdit (pre-2.0; Claude Code no longer has that tool).
- Checks: 107 tests, selftest ok, validate, tsc (37 old `mod.test.tsx` errors only), repo scan for key-shaped strings 0 hits. Not run on macOS or Linux (CI does that on push).

## 2.1.0: OpenCode Go and the S1 fix (2026-12-02, committed on `hub`, not released)

Commits `4276397` (Go, the 3.0 plan and glossary) and `d50e690` (S1). Not released on its own: it is the base for 3.0.
- Global-only config key `opencode_go` (`""` or `opencode-go/<model>`; a project file drops it) and panel button `wf-go`. Routing value `go` beside `free`, offered only while Go is on; `go` with Go off acts as `free`.
- Rule `opencode-routed-work` (block): with a section or the per-task route on `free` or `go`, Agent calls that match no Claude section (or any, for the per-task route) are refused; the prompt says to use `lean-gate delegate run <brief> <output> <tier>`. `free-opencode-only` lets `opencode-go/` through while Go is on and now checks `opencode-cli`.
- `delegate run` takes a tier; go tries the Go model, then free, then exit 3. The CLI falls back to `opencode` on the PATH.
- S1 (security, found by the plan review): `opencode_cli` and `opencode_auto` came from the repo's `.lean-project`; now global only.
- The owner's global config now has `"opencode_go": "opencode-go/glm-5.3"` (backup `~/.claude/lean-gate.json.bak-before-go-2026-12-02`). The installed plugin is still 2.0.0, which ignores the key.
- Checks: 110 tests, selftest ok, validate; tsc only the old `mod.test.tsx` Agent-effort errors (41 now, 4 from the new panel test).

## 3.0.0: the plan (grilled 2026-12-02)

`docs/PLAN-3.0.md` holds 65 decisions, all decided, and the build order; terms in `docs/GLOSSARY.md`. Prep done: model trial (D58 picks: kimi-k3.1-pro bulk code, gemini-4-argon reading and docs, gpt-6-luna second opinion, deepseek-v4.1-flash-free fallback), local Phase 0, an Opus plan review folded in as D61 to D65, migration grilled (D52 to D56), text rules (D59, D60), lessons trimmed to 50 lines (49 entries to `LESSONS-ARCHIVE.md`, backups `*.bak-2026-12-02` in the plugin data folder).

## 3.0.0-beta.1: build step 1, the rule core (2026-12-02, released as v3.0.0)

- `core/rules.ts` (pure, host-neutral), compiled by `lean-gate core build` to `core/dist/rules.js` (committed; `selftest` catches a stale copy). `core/cli.mjs` (node CLI: `rules show|build|check|waivers`, `hook pre-commit|pre-push`, `hooks install|uninstall|status`), dispatched from `bin/lean-gate` (`rules`, `hooks`, `core`). `core/package.json` + `eslint.config.js` exist because the owner's node guard hook demands ESLint for a Node folder (`core/node_modules/` ignored).
- `hooks/gate.ts` now imports `RULES`, `LEVELS`, `DEFAULT_LEVELS`, `secretKind` and the master switch from the core; `register.tsx` `loadConfig` applies tighten-only (D62) and the rule layers (cached 30 s). Three `mod.test.tsx` tests were changed on purpose: a project file can no longer lower a rule.
- Shipped data: `rules/hard.md`, `packs/wordpress.md`, `packs/public-repo.md`. Group layers are any parent `RULES.md` or `docs/RULES.md` (so `Nashenski/docs/RULES.md` applies to its products; it has no shareable marker, so it stays out of public repos).
- Delegated (D58 models, scratch folders, briefs path-only): D1 cli.mjs on kimi-k3.1-pro (fixed: 4 bugs, 2 from the brief), D2 core tests on kimi (accepted, 11 tests, mutation caught), D3 manual draft on gemini-4-argon (fixed: wording). Board `docs/BOARD.md` (git-ignored here per D61). `delegate run` got an optional model argument for this.
- Left for later steps: the panel's per-project save of a lower level now has no effect (fix with modes keyed by folder, step 4); pack security rules and more line checks (step 9); `@AGENTS.md` index line (step 7); the board's plain-file protocol and lessons format (step 5).
- Checks: 121 tests, selftest ok, validate ok, tsc only the 41 old `mod.test.tsx` errors, ESLint on `core/cli.mjs` clean (warnings only), e2e of the git hooks in a scratch repo (block, waiver, chaining, uninstall, pre-push, node missing, dist missing).

## 3.0.0-beta.2: build step 2, migration and tabs (2026-12-02, released as v3.0.0)

- `core/migrate.ts` (pure plan: standing rules to the workspace layer, memory notes to plan and state files, name matching by word) and `core/migrate-cli.mjs` (gather, report, backup, apply, undo), dispatched as `lean-gate migrate`. `core/tabs.ts` holds the 4-tab model as data.
- Owner's real dry run (read-only, 2026-12-02): 14 standing rules from `E:/Claude Sessions/CLAUDE.md` (9 tagged), 16 files written and 5 archives for arthdecor, groundhogg-custom, lean-project (state only), Nashenski Engine and nashenski-pro; nashenski, tokenforge and lean-project keep their decisions because they have several plan files. Report saved in the session notes folder as `migrate-dry-run-2026-12-02.txt`. **Not applied**: `lean-gate migrate --apply` waits for the owner's yes.
- Delegated: D4 migrate-cli on kimi (fixed: loose name match, undo kept later edits), D5 tests on kimi (accepted, mutation caught), D6 manual on gemini-4-argon (fixed). Board in `docs/BOARD.md` (git-ignored).
- On Windows the CLI's home is `os.homedir()` (USERPROFILE), memory.sh uses `$HOME`; they agree on this machine. Tests of the CLI must set both, plus `LEAN_MEMORY`.
- Checks: 130 tests, selftest ok, validate ok, ESLint 0 errors on core, e2e migrate in a fake home (apply, refuse a second apply, undo byte for byte, second undo is a no-op).

## 3.0.0-beta.3: build step 3, machine scan, allowlist, sandbox (2026-12-02, released as v3.0.0)

- `core/scan.ts` (pure: tiers, ranking, proposal, machine file, allowlist `canRun`, `chain`, versions, deny list, trial check), `core/scan-cli.mjs` (finding, model listing, machine.json, sandbox, env, versions; dispatched as `lean-gate scan`), `catalog/catalog.json` and `catalog/skills.json`. `bin/lib/delegate.sh`: kinds, allowlist filter, sandbox, `delegate trial`, adapters (opencode, gemini, codex, ollama). Session start exports confirmed tools' PATH through `CLAUDE_ENV_FILE`.
- Real scan of this machine (into a scratch config dir, so the real `~/.claude/lean-gate/machine.json` is **not written**); report in the session notes folder as `machine-scan-2026-12-02.txt`: 24 tools found (6 PHP 8.0 to 8.5, 2 node, 3 python, Laragon, VSCodium, git, gh; Antigravity found, not drivable; LM Studio found with no models), 40 usable models (2 local through OpenCode's ollama providers, 29 Go, 9 free), 37 pay left out. The proposal picks the local `ollama/gemma4-uncensored:latest` for all three kinds, because tier comes first (D5) and unknown models score 5/4/3; Ollama was deleted from this machine, so those two OpenCode providers would fail their trial. The owner should approve with `--for` (kimi-k3.1-pro for code, gemini-4-argon for read, gpt-6-luna for review) or drop the ollama providers from OpenCode.
- Once `machine.json` exists, `delegate run ... go` stops using a model the owner has not approved and trialed; the 3.0 build's own delegations then need `scan approve` plus `delegate trial` for kimi-k3.1-pro and gemini-4-argon. Briefs now list files with `@file` lines.
- Delegated: D7 scan-cli on kimi (fixed: symlinks out of the sandbox, a missing brief passed silently, cmd.exe quoting for `.cmd` paths with spaces, `approved` added), D8 tests on kimi (accepted, two mutations caught), D9 manual on gemini-4-argon (fixed: an invented `lms server status` check, an overclaimed sandbox).
- Not verified: the gemini, codex and ollama adapters (no gemini or codex CLI here, Ollama deleted); symlink refusal (Git Bash makes copies, not links). Verified e2e with a fake OpenCode CLI: no scan exits 3, a failing preferred model falls over, secrets and outside paths refused, unapproved and untrialed models skipped, a trial passes and unlocks the model, sandboxes removed.
- Checks: 140 tests, selftest ok, validate ok, ESLint 0 errors on core.

## 3.0.0-beta.4: build step 4, modes and the lead (2026-12-02, released as v3.0.0)

- `core/modes.ts` (presets, `buildMode`, remote normalising and `.git/config` reading, `resolveMode`, `modeLayer`, `modeText`), `core/mode-cli.mjs` (`lean-gate mode`). Gate: `lead` and `mode_name` in Config (global or mode only), rule `lead-only` checked first, the `outside` route as a runner value, mode lines in the session prompt, the panel's Model routing note. `delegate.sh` follows the folder's scope.
- The owner's mode **Mine** (D53) is saved in `~/.claude/lean-gate.json` under `modes` (backup in `~/.claude/lean-gate/backups/`), scope on, lead opus:max, 2 agents per kind, the code and review picks as hints. No folder uses it yet and `default_mode` is unset: mapping folders is the owner's (D65 G4). Inert under the installed 2.0 gate.
- Delegated: D10 mode-cli on kimi (fixed: a lead without an effort passed but the gate drops it), D11 tests on kimi (accepted, 42 tests, two mutations caught), D12 manual on gemini-4-argon (fixed: a raw regex in prose; added the tiers under each scope, backups, the lead's defaults-not-caps).
- Found: on Windows real OpenCode runs left the sandbox folder busy for a moment (`rm: Device or resource busy`); removal is quiet now with an hourly sweep. Three empty `/tmp/lean-gate-run.*` folders from this build remain until the next run sweeps them.
- Checks: 184 tests, selftest ok, validate ok, ESLint 0 errors on core; e2e of `lean-gate mode` and the scope in a scratch config dir.

## 3.0.0-beta.5: build step 5, cards, verdicts, lessons (2026-12-02, released as v3.0.0)

- `core/board.ts` (board lines, run facts, open runs, next card id, verdict check, `findBoard` like `board_file`), `core/board-cli.mjs` (helpers the bash CLI calls). Kept the 2.x board line format (`- date time | who | verb | card | text`) and added the verbs `run` and `verdict`, instead of the plan's proposed field order, so the existing CLI, panel and tests keep working (D31 only fixes "plain markdown with an append format").
- `delegate run` makes the card and refuses while one is open (exit 4); `board verdict` records it, writes the lesson (`--mode <kind>/<model>`) and demotes on promotion (`scan demote`, new `demoted` in machine.json, `propose` and `chain` put demoted models last). Gate rule `verdict-before-next` (block) with `isGitCommit`; the AGENTS.md block ends with the "Board and lessons" card (`WORKFLOW_CARD` in `core/rules.ts`), so every existing generated block reads as stale until `lean-gate rules build`.
- For this build's own delegations: run them from the scratch folder with `LEAN_BOARD` set to this repo's `docs/BOARD.md`, so the cards land on the real board, and give each a verdict with `lean-gate board verdict`.
- Delegated: D14 tests on kimi (accepted, 10 tests), D15 manual on gemini-4-argon (accepted with two notes added: which board, node needed).
- A patch slip fixed before commit: a JavaScript `replace` turned bash `$'	'` into spliced text in `bin/lean-gate`; restored from HEAD and reapplied with a function replacer (lesson recorded).
- Checks: 194 tests, selftest ok, validate ok, ESLint 0 errors on core; e2e in scratch: card, refusal, short reason, subagent verdict refused, lesson, second sighting promoted and demoted, chain reordered, a non-run card refused.

## 3.0.0-beta.6: build step 6, memory homes and layers (2026-12-02, released as v3.0.0)

- `core/memory.ts` (`upsertSection`, `mergeNotes` on the migration's sorting with stable sections, `draftItems`, `claudeItems`, `inboxLine`, `memoryLayers`, `pickLayer`), `core/memory-cli.mjs` (merge, inbox, done, layers). `bin/lib/memory.sh`: `--layer`, layer notes in recall and index, the link notice, pass-through to node. Session end runs `memory merge --apply --quiet`; session start prints `memory inbox --line`. `migrateMemory` takes a verb (migrated or merged).
- D26 and D56 meet on Claude's feedback notes: D26 archives inboxes after merging, D56 keeps feedback notes as each rule's why. Built: feedback notes are never moved (`memory done` refuses them); Claude project notes and newer drafts wait for the model (judgment), then `memory done` archives them. lean-gate notes merge automatically.
- Layer notes live in `~/.claude/lean-gate/memory/_layers/<group-name|pack-name>/`, keyed by the group folder's own name (shortcut noted in code: two group folders with one name would share notes).
- Delegated: D16 memory-cli on kimi (fixed: an empty notes.md and memory folder created when only drafts were archived, the index rewritten with nothing moved, a hand-rolled URL parse that ESLint rejected), D17 tests on kimi (accepted, 23 tests, two mutations caught), D18 manual on gemini-4-argon (fixed: the lessons file is not in the repo, `memory forget` takes a number). The three runs made their own run cards on the scratch boards, so the card code worked in real use.
- Checks: 217 tests, selftest ok, validate ok, ESLint 0 errors on core; e2e in scratch: dry run, apply, stable sections on a second merge from the session-end hook, inbox line and list, done refusing feedback and archiving a project note with its index line, layers, recall, index.

## 3.0.0-beta.7: build step 7, tokens (2026-12-02, released as v3.0.0)

- `core/tokens.ts` (`estimateTokens`, `START_BUDGET` 1500, `startReport`, the ledger `ledgerLine`/`parseLedger`/`ledgerSummary`/`statusLine`, `agentsPointer`, `mcpServers`, `unpinned`, `textHash`), `core/tokens-cli.mjs` (report, add, ledger). `lean-gate tokens` in `bin/lean-gate` measures start live (ponytail with a scratch home); `tokens --line` feeds the panel's tool lines.
- Session start prints a routing card under the old marker instead of `SKILL.md`: about 1360 tokens with ponytail (was about 2860). It records `start-chars` in the plugin data folder. Selftest now caps lean-gate's start output at 4000 characters.
- Gate (`hooks/gate.ts` `needsLimiter`, `sequenceKey`; `hooks/register.tsx`): `output-limiter`, `read-cache` (text fingerprint per path, offset, limit and pages; cleared when the marker comes back after a compaction), `repeat-to-script` (third run in a session). All warn and never deny (`trip` with canBlock false), so a warning is a toast and a log row, not a model message.
- `rules build` adds the cheapest-way-to-work card (`CHEAP_CARD` in `core/rules.ts`, kept there to avoid a rules, tokens, migrate import cycle) and the `@AGENTS.md` import in `CLAUDE.md` (created when missing) and an existing `GEMINI.md`.
- `delegate run` appends the summary-first output line to the sandboxed brief and a ledger row per answered run. Shortcut noted in code: the ledger project is the folder the run starts in, so scratch-folder runs show the scratch name.
- Already in place from 2.x, so not rebuilt: the automatic handoff at the context limit (`scripts/context-check.sh`, 120-word `start_session` brief, state file first). MCP parking stays advisory: `lean-gate tokens` lists start-loading servers and unpinned packages; nothing edits `~/.claude.json`.
- Delegated: D19 tokens-cli on kimi (accepted), D20 tests on kimi (fixed: a hash without its multiply and a blank pointer file survived mutation), D21 manual on gemini-4-argon (fixed: it claimed commands are printed and that the rules may deny at block). D21 was the first run with the output line and the ledger: it answered summary first and logged 4549 in, 1483 out.
- Checks: 229 tests, selftest ok, validate ok, ESLint 0 errors; e2e in scratch for the CLI (report, line, add, ledger, bad numbers, a secret in env never printed) and `lean-gate tokens` on this repo.

## 3.0.0-beta.8: build step 8, text pack and end-of-turn rules (2026-12-02, released as v3.0.0)

- `core/prose.ts` (`proseOnly`, `symbolsIn`, `phrasesIn`, `isProseFile`, `isUserFacing`, `openItemsIn`, `unverifiedClaimIn`); `packs/text.md` (six gated rules, the style card, English and Bulgarian phrases). `core/rules.ts`: `[phrase]` and `[phrase: xx]` tags (`RuleLine.phrase`), `layerPhrases`, the text pack loaded for every project (not reported missing when not shipped and not listed), phrase lines grouped per language in the block.
- Gate: `proseTarget` in `hooks/gate.ts` (prose files, git commits, gh pr/issue/release, outward MCP tools by name); `hooks/register.tsx` checks symbols, phrases and `copy-needs-source` (any Grep, Glob, WebFetch, WebSearch, or a Read of a non-user-facing file is a source) before the call, and the final reply at `turn.complete` (em dashes, symbols, phrases, `no-open-items`, `no-unverified-claims`; a live check is curl, wget, http, ssh, wp or a browser or preview tool this turn).
- Levels: the five rules default to warn; the text pack raises the four write-time ones (with `no-em-dashes`) to block, as D59 says. Projects with a generated AGENTS.md block will hear at session start that it is stale until `lean-gate rules build` runs (the pack adds lines).
- Shortcuts noted in code: a claim's negation is read from the three words before it; outward MCP tools are recognised by name only.
- Delegated: D22 manual on gemini-4-argon (fixed: it put the feature-claims check in the style card), D23 prose tests on kimi (fixed: the leading word boundary of `phrasesIn` was untested). The card numbers crossed because gemini answered first.
- Lessons: the backslash lesson (seen three times) became a local rule; the lessons file is back under 60 lines.
- Checks: 238 tests, selftest ok, validate ok, ESLint 0 errors.

## 3.0.0-beta.9: build step 9, releases (2026-12-02, released as v3.0.0)

- `core/release.ts`: the step library (`STEPS`), `parseRecipes` (a `## Release` section, `target` and `requires` lines), `isStagingTarget`, `planRows` (staging steps before the first outward step, optional audits only with `with`), `compareVersions`, `satisfies`, `versionsIn`, `bumpMismatches`, `changelogSection`, the findings file (`findingsPath`, `findingsTemplate`, `parseFindings`, `findingProblems`), `npmAuditCounts`, `composerAuditCounts`, `manifestsWithoutLock`, `CHECKS` and `checksFor`, `insecureLine`, review modes and `reviewPlan`. `core/release-cli.mjs` (release plan, targets, requires, version, changelog, findings, deps, review-plan; checks). `bin/lib/release.sh`: the walk (`lean-gate release`) and `lean-gate checks`.
- The walk stops before each production outward step and prints the `--go <step>` command for after the owner's yes (D22). The release base is the newest tag other than this release's own (`git describe --exclude`), found in e2e: without it a rerun after the tag step reviewed nothing.
- Rules: `insecure-code` (a `LINE_CHECKS` entry, so the pre-commit hook checks commits; the gate checks edits; the wordpress pack raises it to block as a hard rule), `lockfile-with-manifest` (gate on git commit, pre-commit hook), `fast-checks-before-done` (turn-end nag; `isCheckCommand` in `hooks/gate.ts`).
- Global keys `release_commands` and `review_mode` are read by the CLI only (the gate ignores unknown top-level keys).
- Shortcuts noted in code or here: audit findings are acknowledged with `--ack <step>` after they are recorded (the walk does not match each finding to a row); the security and performance scans run only with the wordpress pack (they are WordPress scans).
- Delegated: D24 release-cli on kimi (fixed: an unused initial value failed ESLint; a missing composer was read as unreadable output instead of not found), D25 release tests on kimi (accepted: 13 tests, 13 of 13 mutants caught), D26 manual on `opencode/deepseek-v4.1-flash-free` (accepted; two table pipes escaped). The OpenCode Go 5-hour limit was reached during this step (gemini refused even a one-line probe), so D26 went to a free model.
- Mistake: `bin/lean-gate` was edited while D25 ran; bash read the shifted file after the run and printed a syntax error at the end (the answer and card were already written). Lesson recorded.
- Checks: 252 tests, selftest ok, validate ok, ESLint 0 errors; e2e in scratch: plan, requirements, a walk that stops at the review, creates the findings file, blocks on an open important finding, passes a fixed one, stops at an audit finding until `--ack`, tags once, stops before the push, and stops when the push fails.

## 3.0.0-beta.10: build step 10, settings repo, setup, views, adapters (2026-12-02, released as v3.0.0)

- Built by three Sonnet xhigh agents (owner's choice for this step), one lane each with disjoint files; the lead wired dispatch, session start, the selftest drift list and the docs, and verified each lane (code read, own e2e in temp `CLAUDE_CONFIG_DIR`s).
- `core/sync.ts` and `core/sync-cli.mjs` (D9): `sync init|pull|push|status`; clone in `~/.claude/lean-gate/settings-repo` (`settings.json` plus `rules/`). Deliberate choices: pull applies only when HEAD moved (keeps unpushed local edits), push fetches first and refuses a stale clone, push mirrors rule removals into the clone but pull never deletes, `core.autocrlf=false`. Session start runs `sync pull --quiet` when the clone exists (not on resume or compact).
- `core/setup.ts` and `core/setup-cli.mjs` (D13, D49): `setup`, `setup status`, `adapters`; tracker presets none, github, linear, planka (anchored command patterns). Session start points at `lean-gate setup` on a machine with no global file and no `setup-done`. The lead added the `CLAUDECODE` check so Claude Code counts as found when claude is not on the PATH.
- `core/settings.ts` and `core/settings-cli.mjs` (D51): terminal view and menu, `get` and `set`, and `--web` (127.0.0.1, 32-byte token, Host, Origin and JSON checks, CSP, 30 minute idle stop). Lead e2e: no token, a wrong token, a rebinding Host, a cross-origin POST and a POST without the header token all refused; a good POST written.
- Fix: the hardcoded-secret pattern now catches a quoted JSON key (`"token": "..."`), found while checking `sync push`.
- Not wired yet: the gate's "warns until setup" (D65 G4) can read `setup-done`; `setup` does not register `folder_modes`. Both belong to step 11 (detect-first setup, D14). Not checked: the 30 minute idle stop and the TTY menu by hand (the agent drove it with a faked TTY).
- Checks: 293 tests, selftest ok, validate ok, ESLint 0 errors.

## 3.0.0-beta.11: build step 11, detect-first setup, mandatory gate, 4-tab panel (2026-12-02, released as v3.0.0)

- `core/project.ts` and `core/project-cli.mjs` (D14), built by one Opus xhigh agent (routing: code opus:xhigh) and verified by the lead (code read, own e2e on a fake WordPress.org plugin with a remote): `detect`, `questions`, `setupPlan`, `withPacks`. No `laravel` pack exists yet, so none is suggested for Laravel apps; a packs line inside a code fence would be the one merged into (marked shortcut).
- Gate (lead): `GATED_TOOLS`, `isDelegation` and `ownerOnly` in `hooks/gate.ts`; in `hooks/register.tsx` the `owner-only` check and the D8 block (`registeredHere`: registry hit and `cfg.mode_name`; `ownFile`: the Claude folder and TEMP, TMP, TMPDIR; `setupDone`: the mark, cached once seen). `lean-gate-first` default raised to block. Six mutants caught.
- Panel (lead): band `tab` and `advanced`; `SECTION_ITEM` maps sections to tab items; `section()` hides what the open tab and switch do not show; tab bar after the top row; Status, Mode and Rule layers sections; Register runs `lean-gate project setup --yes` and falls back to the registry only. Tests: `tabbed()` in `hooks/mod.test.tsx` lets the older panel tests find a button on any tab; a direct tab test; the test `config()` helper turns `lean-gate-first` off unless a test names it. Two mutants caught.
- Docs: `STARTUP.md` starts with detect first (the question lists kept as what detection cannot know); SKILL, NEW-PROJECT and STRUCTURE point at it; session start names `lean-gate project detect`.
- Note for this machine: `setup-done` does not exist here yet, so the gate only warns; once the owner runs `lean-gate setup --yes`, unregistered folders block edits.
- Checks: 305 tests, selftest ok, validate ok, ESLint 0 errors.

## 3.0.0: build step 12, docs, full review (2026-12-02, released as v3.0.0)

- Full review (D45, main plus second): reviewer 1 (Opus xhigh) on the CLIs and shell, reviewer 2 (Opus xhigh) on the rule logic and gate, second opinion `opencode/deepseek-v4.1-flash-free` on `sync-cli.mjs` (Go was over its limit). 36 findings, all fixed; table in `~/.claude/lean-gate/reviews/lean-project/3.0.0.md` (public repo, D61). Reviewer 1 fixed its own findings in the CLIs and shell; the lead fixed the gate, rules, release and sync ones.
- Lead fixes: C1 repo-kind parent layers (and the hook's folder list keeps `.git`), C2 and I2 `ownerOnly` on the tokenizer with `OWNER_FILES`, C3 the walk as a release action and `REAL_REMOTE`, I1 owner levels after packs, I3 dot segments in `ownFile`, I4 and I5 em dash and secret coverage, I6 bounded regexes, I7 `/clear`, minors. Each has a test that failed when the fix was reverted (mutation checked).
- Docs: README "New in 3.0" and "Upgrading from 2.x", HUB tabs, MANUAL rows for every behavior change, CHANGELOG 3.0.0, GLOSSARY "Owner's choice", `plugin.json` 3.0.0.
- Checks: 312 tests, selftest ok, validate ok.

## 3.0.1: the pill and owner buttons (2026-12-02, pushed to `main` and `hub` as `40682b5`, installed here; tag and release wait for Reviewed)

- The 3.0.0 migration could not be run by the owner from the desktop app: `!` lines in the chat box do not run, `owner-only` refuses Claude, and the panel had no button. 3.0.1 adds Migrate 2.x settings, Run machine setup and Migration report (Status tab and pill), module-level `ownerRun` and `statusFacts` in `hooks/register.tsx`.
- The pill (owner asked for "a floating pill above the chatbox"): the `AbovePrompt` hook draws one rounded row; `panel_start` defaults to `closed`. Engine note: `$` may not be passed into an object's method (`OBJ.fn($)` fails the module load); plain functions are fine.
- Tooling note: never put text with `$` patterns through `String.replace` with a string replacement (`$`, then a backtick, inserts the text before the match); insert by index or use a replacer function.
- Review: one Opus xhigh reviewer on the diff; 3 important and 5 minor findings, all fixed (findings in the plugin data folder, `reviews/lean-project/3.0.1.md`).
- Checks: 315 tests, selftest ok, validate ok.

## 3.0.2: surfaces in the desktop app, folder-aware facts and workflow (2026-12-09, released: tag `v3.0.2` on `55aa7cb`, `main` and `hub` pushed, GitHub release, installed here)

- Owner: "no session surfaces; it does not check what folder you're in when switching between chats and sessions". Causes found: (1) the panel opened at `session.start`, before the desktop app attached, and was never opened again; the engine raises `session.attach` on attach (and on switching back), now handled. (2) The band's folder facts were read only at session start; `refreshFolder` (band field `dir`) reads them again on attach and on `classic.CwdChanged`, and clears tests and review state from the old folder. A refresh started from a `ui.render` never runs (its `$` ends with the draw), so renders do not trigger it. (3) The global `workflow` text (the Nashenski and TokenForge workflow) reached every folder; new global key `folder_workflows` (longest path wins, else `workflow`), resolved in `loadConfig`.
- Tests: app 2.1.337's stand-ins are stricter; three old tests had passed only by accident (a duplicate `stdout` key in the world object, now `shellOut`; `ui.open` stand-ins must answer `{ value }`; a `session.start` with no `cwd`). Two new mod tests and one gate test; the folder reset was mutation-checked.
- Checks: 318 tests, selftest ok, validate ok; tsc errors are only in `mod.test.tsx` and of the old kinds (125 now under the 2.1.337 types).
- Owner step: move the Nashenski/TokenForge text from `workflow` into `folder_workflows` entries in `~/.claude/lean-gate.json` (the gate keeps that file the owner's).
- Same day, also in 3.0.2: the 3.1 plan (`docs/PLAN-3.1.md`, D1 to D39, B1 to B8, grilled with the owner); D36 (`lean-gate tokens` reports the real fresh-chat size: about 83k here, not the 1.4k of lean-gate's own text) and D37 (`lean-gate start`, a terminal session with a 146-token prompt, six tools, no MCP, no skill listing). D37's flags parse in the CLI; its real start size is not measured yet. The installed 3.0.1 has no `start`: until 3.0.2 is installed, run the repo copy (`bin/lean-gate start`). The desktop app's own `claude.exe` is the one it finds; it may ask for `/login` the first time.
- Measured later the same day (first reply, lean-project): desktop app 81474, `lean-gate start` 10584 after cutting to four tools, no `EndConversation`, default style and ponytail as one prompt line, then 7327 after the owner approved slimming the workspace CLAUDE.md (map moved to Dashboard.md, backups in `archive/`). Not yet measured: a new desktop chat after the slim.
- Fixes B1, B3, B4, B6, B7, B8 and D22 from the 3.1 plan went into 3.0.2 (B2 dropped in review). Release review: one Opus reviewer on 40682b5..HEAD (7 findings: 1 medium, fixed by dropping B2; 4 low fixed; 2 low moved to the plan as B9, B10). `lean-gate audit perf` clean; `audit security` covers WordPress PHP only (0 files here). Released after the owner pressed Reviewed (the release gate had blocked `git tag`, as designed).
- Owner machine changes 2026-12-09 (owner's yes): `~/.claude/settings.json` denies PowerShell, Workflow, ScheduleWakeup, `mcp__claude-artifacts` and `mcp__visualize`, and turns ui-ux-pro-max off (backup `settings.json.bak-2026-12-09-diet`); terminal start 50142 to 42305. The WordPress pack stays on: skills in a parent folder do not reach a nested git repo (tested), so per-project WordPress skills wait for D39.
- Checks: 321 tests, selftest ok, validate ok.

## 3.0.3: gate friction fixes (2026-12-14, released: tag `v3.0.3` on `4a6bbcd`, `main` and `hub` pushed, GitHub release, installed here)

- Asked for after the owner's instructions audit (`General/docs/instructions-audit-2026-12-14.md`): three rules blocked the lead for stale or harmless reasons.
- `verdict-before-next`: a run card older than 24 h (`STALE_RUN_HOURS`, `splitOpenRuns` in `core/board.ts`) no longer holds a commit, a delegated run or a done report; the gate logs a warning naming it. `board open` (used by `delegate run`) skips it too.
- `owner-only`: `sed` without `-i`, `--in-place` or `-f`, and with no script naming an owner file, passes (`sedFiles` in `hooks/gate.ts`); `findstr` and `Select-String` are readers.
- `delegate-more`: reads of `CLAUDE.md`, `CLAUDE.local.md`, `AGENTS.md`, `~/.claude/lean-gate/rules|memory/` and `~/.claude/projects/*/memory/` are not counted (`readsPrivateInstructions`).
- Built by kimi-k3.1-pro through `delegate run` (card D28: two new mod tests had the wrong test signature, fixed here). Checks: 326 tests, a mutation of each fix fails its new test, selftest ok, validate ok, tsc 129 errors, all in `mod.test.tsx` and of the old kinds.
- Release review (one reviewer on 55aa7cb..7477837, plus a finding from the lead session): the first sed exemption let `--i`, `-l 5`, `-e'w ...'`, `--exp=`, `-nf`, `-I` and the `e` command write the guarded file; now an allowlist of read-only options, and scripts with `e` count as writes (card D29, deepseek-v4-pro). Also fixed: a `..` path no longer counts as private, and the stale-card warning is logged once a session. Mutation-checked: each guard removed fails its test.
- Released 14-12-2026 after the owner's yes and the Reviewed press. The `git` follow-up runs in its own session (`11:10 14-12-2026 lean-gate git owner-file writes`).

## 3.0.4: owner-only git (2026-12-14, released: tag `v3.0.4` on `d32272b`, `main` and `hub` pushed, GitHub release, installed here)

- Built after 3.0.3 was already tagged, so it ships as 3.0.4 (cards D30, D31, D32, deepseek-v4-pro): `git` left `READERS`; only `GIT_READERS` subcommands (work tree untouched, via `gitSub`) pass, and not with a writing or command-running option (`--output`, `grep -O`, `--ext-diff`, `--config-env`, a `-c` value or `GIT_*=` naming the file); other git calls naming an owner file are refused; pathspec magic is stripped in `ownerFile`; `--opt=`, `-Opt:` and glued short option values count for every program. Reviewed by one Opus reviewer (high: grep -O, diff.external, GIT_EXTERNAL_DIFF; medium: pathspec magic, --attr-source; a regression on `git commit -m` mentioning the file), all fixed with failing-first tests. Not caught: a git call that names no file (`git checkout .` inside `~/.claude`), glob pathspecs, attribute filters. One `stats counts` selftest failure on a first run did not repeat.
- Released 2026-12-14 after the owner pressed Reviewed: tag `v3.0.4`, `main` and `hub` pushed, GitHub release, `claude plugin update lean-gate` 3.0.3 to 3.0.4 (a restart applies it).

## 4.0 build (branch `claude/lean-4-0-bff8e5`, from 2026-12-17)

Phase gates, in order. Commands: `claude plugin test .`, `bash bin/lean-gate selftest </dev/null`, `npx --yes -p typescript@5 tsc --noEmit -p .` (needs the git-ignored root `tsconfig.json` and `.claude-plugin/types/`, copied from the main checkout).

- **P0 passed.** Detection in the core: `detect` reports `registered` only for an exact registry entry and `inside` for a parent entry, and `project status` says `registered: no; inside <name> (<path>): register this folder on its own` (HANDOFF Next 0's root cause). 3.1 bugs: B1, B3, B4, B6, B7, B8 were already in 3.0.2; B9 (last assignment before the call, never quoted text), B10 (newest `PLAN-<n.n>.md` by file name) and B5 (130 tsc errors in `mod.test.tsx` to 0; the 6 real ones under them were tests passing `label` and `asUser`, which the harness ignored, so four panel checks matched any button) fixed now. Failing first: with the fixes reverted, the B9 test and the detection test fail and the selftest prints `FAIL memory decision did not pick the newest PLAN-n.n.md`; with them, 329 tests pass, selftest ok, tsc 0.
- **P0.5 passed (with one part not live-checked).** The pill, the `/lean-gate` command and the panel open only with `"panel": true` in `lean-gate.json` (default false); the code is kept, type-checked and tested (the six panel tests run with the switch on; a new test shows nothing drawn or opened by default while the gate still blocks). Live: a headless `claude -p --plugin-dir <worktree>` in the TEST copy, with the installed lean-gate disabled, logged a `lean-gate-first` block in `lean-violations.tsv`; the same run without `--plugin-dir` was not blocked, so the dev copy's hooks fired. Not checked live: that the app shows no pill, and the way back in the app (both need the plugin installed; covered by the harness tests). For P2: the block text still says "Register in the panel".

## Next

- **Start here (2026-12-17): build lean-gate 4.0 from `docs/PLAN-4.0.md`** (Q1 to Q8 settled with the owner 2026-12-17, answers in its "Open, with defaults"; grill rounds 2 and 3 added D20 to D44: panel and pill retired but kept (D43), all of 3.1 mapped (D44); the runners plan is merged in as "P3 in detail"; private facts are in `~/.claude/lean-gate/notes/4.0-facts.md` (Q7 done). P0 left: project detection into the core, then the 3.1 bugs).

0. **IMPORTANT (owner, 2026-12-07): the panel's project line goes stale.** Partly fixed in 3.0.2: switching back to the session (attach) or a directory change now re-runs `detectProject`. Still open: the Refresh button and the "inside <parent>" Unregister case below. `detectProject` in `hooks/register.tsx` runs only at session start and after the panel's own register buttons. After `lean-gate project setup --yes` is run in a terminal, the panel keeps the old answer for the rest of the session. Seen in `E:\Claude Sessions\KristianZhelyazkov`: the CLI said `registered: yes, as kristianzhelyazkov`, but the panel kept showing `registered: Claude Sessions` until a new session. The same gap hid the Register button: a child folder inside a registered workspace matches the parent, so `proj-add` never shows there, and the only button shown is Unregister, which would remove the whole parent workspace. Fix: re-run `detectProject` on Refresh, or when `lean-projects.json` changes; and in a folder that matches only a parent entry, show "inside <parent>: register this folder on its own" in place of Unregister.
1. Done 2026-12-02 21:49 by the owner: `lean-gate migrate --apply` (backup `~/.claude/lean-gate/migrate-backup/20261202-214905`, `--undo` restores) and `lean-gate setup --yes` (`setup-done`, `machine.json`). The standing rules now live in `~/.claude/lean-gate/rules/workspace.md`, imported by `E:\Claude Sessions\CLAUDE.md`; this project's memory keeps 6 notes, 32 old state notes are in `notes-archive.md`; the migration added "Last lean-gate memory state" below. Not yet confirmed: that the 3.0.1 pill draws in the real app.
2. Done 2026-12-02: the Standing rules intro line is back in `E:\Claude Sessions\CLAUDE.md`, verbatim from the migration backup, above the lean-gate markers. Checked the other projects the migration wrote against the backup: arthdecor, groundhogg-custom (its PLAN and HANDOFF are git-ignored) and Nashenski Engine only gained a "from lean-gate memory" section; nothing removed.
3. Release 3.0.1: the owner presses Reviewed in the panel (open it with the pill's Panel button); then tag `v3.0.1` on `40682b5`, push the tag, publish the GitHub release from the CHANGELOG 3.0.1 section, and run `lean-gate review-scope` (no full review due).
4. Owner's choice, still open from 3.0.0: run `lean-gate scan`, then approve models and confirm tools (see beta.3 above); pick where Mine applies (`lean-gate mode use Mine --default`, or per folder). The beta tags and the `beta` branch were never made and are not needed now.
5. Known limits in 3.0.1: the double-press guard (`ownerRunning`) and the pill's `isPlaced` check have no test (the harness cannot overlap runs or place panes); the tracker panel test pins `panel_start: compact`, because it fails with the panel closed at session start (cause not found).
6. Still unchecked from 2.0: a Nashenski session gets the tracker note at session start.

## Commands

`claude plugin test .` (in Git Bash: `/c/Users/bebog/.local/bin/claude.exe`) · `npx --yes -p typescript@5 tsc --noEmit -p .` (41 old errors in `mod.test.tsx` about the Agent effort type) · `bash bin/lean-gate selftest </dev/null` · `claude plugin validate .`

## Last lean-gate memory state (migrated 2026-12-02)

- 2026-12-02: 3.0.0 released 2026-12-02: full review D45 (2 Opus + OpenCode second opinion), 36 findings fixed, findings at ~/.claude/lean-gate/reviews/lean-project/3.0.0.md; beta tags not created; migrate --apply still waits for the owner

## Latest lean-gate memory state

- 2026-12-09: D36 and D37 built 2026-12-09: real fresh-chat size ~83k in the desktop app; lean-gate start not yet measured logged in
