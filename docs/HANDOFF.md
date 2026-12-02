# lean-gate hub: handoff

Updated 2026-12-02. `2.0.0` released (tag `v2.0.0` on `main` and `hub`, GitHub release page, full review recorded at v2.0.0, installed as lean-gate@lean-gate 2.0.0; see "2.0.0" below). Repo `nikola-vladimirov/lean-gate` (renamed from lean-project 2026-11-08). The local folder stays `E:\Claude Sessions\lean-project` (sessions and memory are keyed by it). Work continues on `hub`; release by fast-forwarding `main`.

Guides: `docs/HUB.md` (start here), `docs/MANUAL.md` (every button, rule, setting and command; update it with every feature or fix, `lean-gate selftest` checks it), `skills/lean-gate/STRUCTURE.md` (project layout), `CHANGELOG.md` (every version), `docs/PLAN-2.0.md` (the 2.0 spec), `docs/PLAN-3.0.md` (the 3.0 plan), `docs/GLOSSARY.md` (terms).

History (verbatim in `docs/HANDOFF-ARCHIVE.md`): the rename and betas, **1.0.0** full review and release, **1.0.1** macOS CI and the migration race, **1.1.0** WordPress.org review safeguards (`audit wporg`). **1.1.1**: end-of-turn misses reach Claude via `scripts/pending-note.sh`, clearer release-block message.

Release steps: commit on `hub`, `git fetch . hub:main` (fast-forward, no branch switch: other sessions share the folder), Reviewed mark, tag, `lean-gate review-scope --full-done` only after a full review, push `main`, `hub` and the tag (needs the user's OK), `gh release create` with the CHANGELOG entry, `claude plugin marketplace update lean-gate` and `claude plugin update lean-gate`.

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

## Next

1. Build 3.0 in a fresh session, step 1 of "Build order" in `docs/PLAN-3.0.md`. Each step ends green and as a public pre-release `3.0.0-beta.N` from a `beta` branch (D55); every push, tag and release needs the owner's yes.
2. Still unchecked from 2.0: a Nashenski session gets the tracker note at session start.

## Commands

`claude plugin test .` (in Git Bash: `/c/Users/bebog/.local/bin/claude.exe`) · `npx --yes -p typescript@5 tsc --noEmit -p .` (41 old errors in `mod.test.tsx` about the Agent effort type) · `bash bin/lean-gate selftest </dev/null` · `claude plugin validate .`
