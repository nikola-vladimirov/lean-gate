# lean-gate 4.0: a control room anyone can run

Draft, 2026-12-17. Open questions settled with the owner the same day (see "Open, with defaults"); P0's remaining work is the 3.0 "Next 0" fix and the Q7 split. Builds on 3.0.4 (`hub`, `f96f6ae`). Step P3 (Helpers) is detailed in its own section below.

This file is written so a new session can build from it without the chat it came from. The facts it rests on are in "Facts from 2026-12-17" and "References".

## Goal

One place, usable without technical knowledge, where the owner sees what every AI tool is doing across all projects, and steers it by typing or clicking. The rules, state and settings live in plain files any tool can read. lean-gate keeps its job: fewer tokens, the right model for each job, and hard stops before anything risky. It does that job in plain words, without nagging, and without fixing the owner to one tool.

## What the owner asked for (2026-12-17)

- **W1. One window.** See projects, folders and their Markdown files, the running sessions, and how work is delegated, which agents run and how. Obsidian is the chosen base.
- **W2. Typing and clicking both.** Chat stays first; buttons are shortcuts for typed messages, never a replacement.
- **W3. Any tool, any model, nothing set in stone.** Claude Code (also with non-Anthropic models), OpenCode, Ollama, LM Studio, omniroute, Antigravity, Hermes, and later others; chosen per job, per project or per run.
- **W4. ICM folders.** Instructions live in folders that workers read and follow: the Interpretable Context Methodology, with an `AGENTS.md` router, contracts per stage, factory apart from product, a check per stage, state on disk.
- **W5. Better control of the AI:**
  - control what it reads (the desk);
  - where it stops (checks and gates);
  - what it records (state).
- **W6. Usable by non-technical people.** Plain words, no command line needed, no jargon.
- **W7. Fast and sharp.** No duplicated skills, hooks or nags that slow sessions or make them hedge. Found and fixed by hand on 2026-12-17, see Facts.
- **W8. Clean.** Old transcripts, backups and versions are archived automatically, never just deleted.

## What gets in the way today (seen 2026-12-17)

| Problem | Evidence |
|---|---|
| Jargon | modes, packs, runners, tiers, cards, verdicts, D-numbers, "delegate chain" in messages to the owner |
| Settings in seven places | `~/.claude/lean-gate.json`, `lean-projects.json`, `machine.json`, per folder `.lean-project` and `.lean-project-setup`, rule layers in `~/.claude/lean-gate/rules/`, the rules block in `AGENTS.md` |
| Contradictions nobody can see | The mode routed reading and code "outside" while `.lean-project` said `runner=none` or was missing. `runner=` and the machine chain disagree (see "P3 in detail", "Today") |
| Nagging that misfires | The end-of-turn text rules flagged "working" and "confirmed" in replies that followed a real test, and blocked arrows and ellipses in conversational replies |
| Command line first | Git Bash required on Windows. `lean-gate delegate set runner ...`. Paths typed by hand |
| Hidden cost | Duplicate ponytail (standalone plugin plus lean-gate's vendored copy). 15 `wp-*` skills listed in every session. Laravel guard on every edit in every project. 9.3 GB of old transcripts and a stale copy of `~/.claude` |

## Principles

1. **Files are the truth.** Every setting and every piece of state is a Markdown file with frontmatter, inside the owner's vault. Code reads them, Obsidian shows them, any agent can follow them.
2. **Plain words.** A word that needs a glossary does not reach the owner (table below).
3. **Detect, propose, one click.** Ask only what cannot be found out.
4. **Check results, not words.** Guardrails look for evidence (a test ran, a check file says pass), not for phrases in a reply.
5. **One gate for every tool.** Approvals from Claude Code hooks, from ACP permission requests and from lean-gate's own stops land in one inbox.
6. **Never delete.** Archive to the backup folder, zipped, with a count check before anything is removed.
7. **Safety stays.** Sandbox per job, program paths only from the global config, a try-out run before a helper gets real work, owner-only decisions.

## Plain words

| Today | 4.0 |
|---|---|
| Mode (Lean, Balanced, Quality, Local) | **How careful:** Quick, Normal, Careful, Private (local models only) |
| Runner, tier, provider, model | **Helper:** a tool plus a model, named the way a person says it: "OpenCode with DeepSeek Flash", "Claude Code with Sonnet", "LM Studio with Qwen" |
| Routing, delegate chain | **Who does what:** Reading, Coding, Reviewing, Writing; each lists helpers in order |
| Delegate run, card, verdict | **Job:** a folder with a brief, an output and a check; buttons Accept, Fix, Redo |
| Gate rule levels (off, warn, block) | **Guardrails:** Off, Remind me, Stop me |
| Packs | **Skill sets:** on by themselves where they fit |
| Trial, allowlist, approve | **Try out a helper:** one test job; it must pass before real work |
| Register a folder with a mode | **Add a project:** detected, proposed, accepted |
| Lessons, memory layers | **Notes:** what lean-gate learned, one file per project |

## Decisions (draft)

### Files: `_lean/` in the vault

- **D1.** The workspace gets `_lean/` at its root: settings, state and rules as Markdown with frontmatter. Obsidian's Properties view and forms edit it; agents read it through the root `AGENTS.md` router.

```
_lean/
  HOME.md            generated: waiting on you, running, failed checks, going stale
  helpers.md         the helper list: one frontmatter entry per helper (see HD1 to HD4)
  who-does-what.md   per kind of work, helpers in order; per project overrides below it
  careful.md         the How careful presets and which applies where
  guardrails.md      every rule with Off / Remind me / Stop me and one line saying why
  skills.md          skill sets and when each switches on
  health.md          generated: speed and size report, each finding with a Fix button
  rules/             the standing rules (today's ~/.claude/lean-gate/rules/workspace.md moves here)
  notes/             what lean-gate learned, one file per project (today's lessons and memory)
```

- **D2. Where secrets and program paths stay.** They stay in the global config under `~/.claude/lean-gate/` (the 3.0 safety rule: a repo or vault file never names a program to run or switches on unattended mode). `_lean/helpers.md` names helpers and models; the paths and keys for each name live globally.
- **D3. Old files keep working.** lean-gate reads the old files when `_lean/` has no answer. A `lean-gate move-to-vault` step copies settings into `_lean/`, keeps the originals, and has `--undo` (as `migrate` does in 3.0).

### Faces

- **D4. Three faces, one engine.**
  - The Obsidian plugin is the main face.
  - The Claude Code pill and panel (the UI parts of `hooks/register.tsx`) are **retired but kept** (owner, 2026-12-17, see D43). The guardrail hooks themselves stay active.
  - The command line stays for agents and power users.
- **D5. Obsidian plugin panes:**
  - **Now:**
    - waiting on you: held approvals, failed checks, owner questions from state files;
    - running: live sessions and jobs;
    - health: one line plus a Fix button.
  - **Running:** the delegation tree. A lead session branches into its subagents and jobs. Each branch shows the helper, the files it read (count and tokens) and its check result. Data comes from Claude Code transcripts (subagent files beside each session) and from job folders.
  - **Inspector:** the selected job or session: brief (editable), helper dropdown, the desk (input list with a token meter, red over about 8,000), output, check, and the buttons Accept, Fix, Redo with another helper.
  - **Projects:** the vault's project list with status, next step and a "needs you" count, from state-file frontmatter (`project`, `status`, `next`, `updated`, trialled in the TEST copy).
- **D6. Chat comes from Agent Client.** The chat pane is the community plugin Agent Client (rait-09, Apache-2.0, ACP): typing, permission prompts, several agents side by side, a session list. lean-gate's plugin does not build its own chat. It adds:
  - the typed commands `/job`, `/pass`, `/fail <why>`, `/redo <helper>`, `/fresh` and `/health`, each also a button that shows the text it sends;
  - routing every ACP permission request into the Now inbox.
- **D7. Phone.** Dropped by D27: the phone uses the Claude app's Remote Control, no push service.

### Work

- **D8. Jobs are ICM stage folders.** A delegated job is `<project>/docs/jobs/NNN-short-name/` with:
  - `CONTEXT.md`, the contract: Inputs (exact paths, working and reference), Process, Outputs, Check;
  - `output/`;
  - `check.md`, first line `pass` or `fail: <why>`.

  The template is `_templates/brief/` (trialled in the TEST copy's `_templates/brief/`). The board cards of 3.0 become these folders. Accept, Fix and Redo write the verdict into `check.md` and the job's frontmatter.
- **D9. The desk is the contract's Inputs list.** The token meter counts only what the list names. Editing that list is how the owner decides what the AI reads. Run sends the helper only the contract and those files, through the 3.0 sandbox.
- **D10. Helpers come from "P3 in detail" below.** Any tool, any model, chosen per run, per project or by the Who does what list, with fallback when one is down. 4.0 adds only the plain-word names and the forms in `_lean/helpers.md` and `who-does-what.md`.

### Guardrails

- **D11. Three levels: Off, Remind me, Stop me.** Each existing gate rule maps to one level with a one-line why. Stop me is for actions that are outward or cannot be undone:
  - push, tag, release, deploy;
  - delete;
  - messages;
  - non-test hosts;
  - secrets.
- **D12. Evidence, not words.**
  - The "tests before done" and "no unverified claims" rules check the turn's tool calls for a test, check or run, and the job's `check.md`. They no longer match words such as "works", "working" or "confirmed".
  - The text rules (no em dashes, no arrows, no ellipsis) keep checking files and commits. In conversational replies they drop to Remind me by default.
- **D13. One summary instead of per-turn notes.** At the end of a turn the owner sees at most one line of reminders, and only when one fired.

### Setup, health, housekeeping

- **D14. Add a project = detect, propose, accept.**
  - The scan finds:
    - project type (WordPress, Node, Laravel, static, none);
    - git and remotes;
    - the test site;
    - the tools on the machine.
  - It proposes one card, for example "WordPress plugin, Careful, WordPress skills on, reviews by Claude Code with Sonnet, coding by OpenCode with DeepSeek". The owner accepts or edits it.
  - It writes the project's `AGENTS.md` (pointer files `CLAUDE.md` and `GEMINI.md`), the state file with frontmatter, and `.lean-project`.
- **D15. Skill sets switch on by type.** WordPress skills are linked into WordPress projects and their repos, and parked everywhere else. Done by hand on 2026-12-17 with directory junctions; 4.0 does it from D14's detection and re-checks it in Health. Worktrees get the link too: new worktrees do not inherit git-ignored folders.
- **D16. Guards by type.** The edit-time guards (Laravel, Node, WordPress PHPCS) attach to projects of that type only (by hand on 2026-12-17 for Laravel). They never sit in the global hooks.
- **D17. Health measures and fixes.** `_lean/health.md`, generated on demand and weekly, lists:
  - the context a fresh session loads: skills listed, duplicates, the size of rules and memory;
  - time spent in hooks per edit and per prompt (measured on 2026-12-17: 120 to 430 ms each);
  - tools not on the PATH;
  - contradictions between settings;
  - storage: transcripts, rewind snapshots, old plugin versions, stale backups.

  Each finding has a Fix button that runs the same steps done by hand on 2026-12-17. Every fix backs up the file it changes first.
- **D18. Housekeeping on a schedule.** Monthly by default, and only after the owner switches it on:
  - archive transcripts older than 30 days;
  - archive the transcript folders of removed worktrees;
  - archive rewind snapshots older than 14 days;
  - archive old plugin versions.

  It always zips to `<workspace>/backups/claude-home-cleanup-<date>/`, counts the files in the archive against the originals, and only then removes them. Memory folders are never touched.
- **D19. Node only.** No Git Bash requirement on Windows. The bash in `bin/` is ported to the Node core over the phases; `bin/lean-gate` stays a thin launcher. Setup also fixes the PATH for `claude`, `opencode` and any tool the scan finds outside the PATH (done by hand on 2026-12-17).

## Phases (each ends at a gate, each usable on its own)

| Phase | Work | Gate (acceptance check) |
|---|---|---|
| P0 | Settle the open questions with the owner (done 2026-12-17). Q7 split. Move project detection (`detectProject`) from the panel into the core, fixing 3.0's "Next 0" root cause (child folder matching a parent entry), since the Projects pane depends on it. 3.1 bugs B1, B4 to B10 (D44) | Owner answers recorded in this file. Detection and each bug fixed with a failing-first test |
| P0.5 | Retire the panel and pill (D43): switch off their registration, keep the code, document the way back | A fresh session shows no pill or panel. The guardrail hooks still fire (hook log). Following the MANUAL's "way back" steps on the TEST copy brings the panel back |
| P1 | `_lean/` files and `move-to-vault` with `--undo`; lean-gate reads `_lean/` first, old files as fallback | On the TEST copy of the workspace, every folder resolves to the same settings before and after. `--undo` restores byte for byte |
| P2 | Plain words everywhere the owner reads: messages, hook output, MANUAL, the skill guides' owner-facing lines. Guardrail levels Off, Remind me, Stop me. Evidence-based checks (D12), one summary line (D13) | A text scan of messages and hook output finds none of the old terms. A replay of the 2026-12-17 replies raises no false "unverified" flag. A turn with no test still flags |
| P3 | Helpers: steps HP0 to HP5 in "P3 in detail" | Those steps' gates |
| P4 | Jobs as folders (D8, D9), with Accept, Fix and Redo; board cards readable as jobs. Stages hand on through folders (D48); shared data reaches a job only when listed (D50) | A job runs from a contract with two inputs. Only those reach the sandbox (checked by listing it). Fail stops it. Redo with another helper writes a second output beside the first. A two-stage project runs stage 1 then stage 2 from stage 1's output. An unlisted shared folder is not in the sandbox |
| P5 | Obsidian plugin: Projects, Now, Running, Inspector; Agent Client wiring (D6); typed commands | In the TEST copy, the owner can do these without the command line: see what waits on them, open a job, change its helper, rerun it and accept it. The Running tree for a real session shows its subagents with prompts and results |
| P6 | Add a project (D14), skill sets and guards by type (D15, D16). Placeholders (D45), setup questions file (D46), two-read check (D47), templates with versions (D49), shared data on the card (D50) | A new WordPress folder and a new Node folder each get the right card, links and guards. Non-WordPress folders list no `wp-*` skill (checked with a fresh headless session, as on 2026-12-17). Status lists every placeholder. Setup stopped halfway resumes from its questions file. A folder whose entry file names no start fails the two-read check. Upgrading a project to a new template version, then undoing, restores it byte for byte |
| P7 | Health and housekeeping (D17, D18), PATH fixes (D19 setup part) | Health on a copy of 2026-12-16's `~/.claude` finds every issue fixed by hand on 2026-12-17. Each Fix leaves a backup. The archive count check refuses removal on a mismatch |
| P8 | Port the remaining bash to Node (D19); MANUAL; full release review | Selftest and the test suite pass on Windows without Git Bash on the PATH. MANUAL documents every pane, file and button. `review-scope` full review |

## Facts from 2026-12-17

Private: the machine, paths and project facts the build rests on are in the owner's note `~/.claude/lean-gate/notes/4.0-facts.md`, kept out of this public repo (Q7).

## Open, with defaults

Settled with the owner on 2026-12-17 (card grill). Every default below was accepted, with one addition to Q1:

| Q | Answer |
|---|---|
| Q1 | Fold all of 3.1 into 4.0, mapped item by item in D44. The owner revised this the same day: 4.0 is ICM and Obsidian first, and the Claude app panel and pill are retired, kept in the code and switched off (D43). The owner may later go back to the Claude app only. |
| Q2 | `_lean/` visible at the workspace root, per-project overrides in each `AGENTS.md` frontmatter |
| Q3 | Agent Client |
| Q4 | Bases; Dataview optional for `Dashboard.md` |
| Q5 | Remind me in chat replies, Stop me in files and commits |
| Q6 | Off until the owner switches it on; monthly when on; never touches memory folders |
| Q7 | Split: move "Facts from 2026-12-17" and personal paths to a private note under `~/.claude/lean-gate/`, then commit the cleaned plan |
| Q8 | `obsidian/` in this repo, released with lean-gate |

- **Q1. 3.1.** `docs/PLAN-3.1.md` is planned and not built. Default: its bug list ("Bugs to fix first") and the WordPress Codex card go into 4.0 P0 and P6. Its panel redesign is replaced by D4 and D5.
- **Q2. Where `_lean/` lives.** Default: at the workspace root (`<workspace>/_lean/`), with per-project overrides in each project's `AGENTS.md` frontmatter. Alternative: a hidden `.lean/` folder, which Obsidian does not show.
- **Q3. Chat.** Default: Agent Client. Alternative: Claudian. Either way the plugin does not build its own chat.
- **Q4. Tables.** Default: Obsidian's Bases (core) for `HOME.md` and the Projects pane. Dataview stays optional for the existing `Dashboard.md`.
- **Q5. Text rules in replies.** Default: Remind me in conversation, Stop me in files and commits (D12).
- **Q6. Housekeeping.** Default: off until the owner switches it on. Monthly when on. Never touches memory folders.
- **Q7. Public repo.** lean-gate is public (`nikola-vladimirov/lean-gate`), so the owner's own paths, project names and the 2026-12-17 facts must not ship in the plugin. Default: before release, move "Facts from 2026-12-17" to a private note under `~/.claude/lean-gate/` and keep only the plan in the repo. Commit this file only after that, or keep it uncommitted.
- **Q8. The Obsidian plugin's home.** Default: a new folder `obsidian/` in this repo, released with lean-gate. Alternative: its own repo.

## Grill round 2 (owner, 2026-12-17): gaps found and settled

Each answer is a decision for the build; the phase it lands in is in brackets.

**Projects**
- **D20. Adopt existing projects in bulk.** One scan of every project. It runs first on the TEST copy and shows a card per project with the changes it would make. The owner accepts all or unticks some. Every change gets a backup and an undo. [P6]
- **D21. CLAUDE.md content moves into AGENTS.md.** `CLAUDE.md` and `GEMINI.md` become one-line `@AGENTS.md` imports. [P6]
- **D22. Lean files never go inside a code repo.** AGENTS.md lean section, `docs/jobs/` and the state file live in the project's workspace folder, next to the repo. Nothing lean-related enters a public or client repo. [P1, P4, P6]
- **D23. Project lifecycle: Rename, Move, Retire.** They are buttons on the Projects pane and typed commands. Each fixes the registry (`lean-projects.json`) and links, and can be undone. Retire moves the project to `archive/`. Split stays manual. [P6]
- **D24. Edit a project through its card.** A form over the `AGENTS.md` frontmatter: type, how careful, helpers, skills, test site, remotes, delegation on or off, and the merge rule. The workspace merge table moves out of the global rules into each project's card. Chat edits work too. [P5, P6]

**Vault**
- **D25. The vault is the whole workspace, with excludes.** lean-gate writes Obsidian's Excluded files list (code repos, `node_modules`, `vendor`, `backups`, `archive`, `.claude-home`). Health keeps that list current. [P5, P7]
- **D26. Obsidian is optional.** The engine (CLI and hooks) writes `HOME.md`, `health.md` and job files itself. Everything works with Obsidian closed, which also keeps the way back to the Claude app open (D43). [P1 onward]
- **D27. One PC, no sync in 4.0.** Phone access is the Claude app's Remote Control. lean-gate makes sure its stops and approvals show there as normal prompts. D7's push notification is dropped. [P2, P5]

**Safety**
- **D28. `_lean/` is owner-only.** The gate blocks agent edits to it, using the same mechanism as 3.0.4's owner-only files. Agents propose changes as a job; the owner accepts with a click or `/pass`. [P1]
- **D29. Non-Claude agents in Agent Client run in ask-every-time mode.** That covers OpenCode, Antigravity, Gemini and others. Every write or command goes through Agent Client's permission prompt into Now. Push, deploy and delete always ask. [P5]
- **D30. One click in Now approves one Stop me action.** It writes a one-time pass for that exact command, and the session retries. The click counts as the owner's yes. [P5]

**Jobs**
- **D31. Job folders are named by date and slug**, for example `2026-12-17-fix-login`, never `NNN`, so parallel sessions and worktrees never collide. Accepted jobs move to the project's `archive/jobs/` after 30 days. Failed and open jobs stay. [P4]
- **D32. Fix loop.**
  1. The first fail sends the why back to the same helper once.
  2. A second fail stops and asks the owner which helper redoes it. D37 rules out silent fallback, which overrides the "next helper in line" default.
  3. Nothing loops without the owner. [P4]

**Rules, skills, memory**
- **D33. Rule layers: global, then type, then project.** The files are `_lean/rules/global.md`, `_lean/rules/<type>.md` and the project's `AGENTS.md`. The more specific rule wins, but a project can only tighten a global Stop me rule. [P1]
- **D34. Three ways to set a rule.**
  - Say it in chat: a card shows the drafted rule, its scope and its level, and one click saves it.
  - The Rules pane in Obsidian.
  - Edit the file directly; Health checks for duplicates and contradictions.

  The scattered copies are moved into `_lean/rules/` with one source per rule. They come from `workspace.md`, project `CLAUDE.md` rule sections and rule-holding memory notes. Memory notes keep only the why and link to the rule. There is a preview, a backup and an undo. [P1, P2, P5]
- **D35. Skills pane, plus skills by project type.**
  - One pane lists every skill: where it comes from, which projects see it, and a switch per project or per type.
  - Health flags duplicates.
  - A new or updated skill is backed up and tried in one project first. [P5, P6, P7]
- **D36. One memory home: `_lean/notes/<project>/`.** Owner's decision of 2026-12-17 (option A): each project's notes are `_lean/notes/<project>/notes.md` with `notes-archive.md` beside it, the shape the memory script already uses, instead of one `<project>.md` file. lean-gate memory moves there. Claude's auto-memory stays for Claude's own use, and Health lists entries there that duplicate or contradict `_lean`. [P1, P7]

**Helpers** (also recorded in "P3 in detail", "Settled with the owner")
- **D37. The owner picks the helper for every kind of work at three levels: workspace, project card and single run.** Reviewing defaults to Claude and can be changed like the rest. **No silent fallback:** when the chosen helper is down, lean-gate asks. It does not switch to the next one. This rule also covers D32.
- **D38. Usage.** Each job shows the tokens it read and wrote. Now shows one bar for Claude plan use, taken from what Claude Code reports, never from login credentials. [P4, P5]

**Process**
- **D39. One release at the end** (4.0.0 after P8). 3.0.x fixes keep shipping from `main` until then. Every phase still ends at its gate and is tested on the TEST copy. Push and release need the owner's yes.
- **D40. Audience: the owner, on Windows.** No installer polish or Mac support in 4.0. Linux (the homelab) is out of 4.0. D19's Node-only work keeps that door open.
- **D41. English only** for owner-facing text.

- **D42. Code reviews default to Opus at high** (the standing workspace rule becomes this default, not a lock). The owner can change the reviewer on a project card or for a single run. Text and images still get no Opus review. The rule moves into `_lean/rules/global.md` worded as a default (D34). [P1, P3]

## Round 3 (owner, 2026-12-17): the Claude app panel and the rest of 3.1

- **D43. The panel and pill are retired but kept.** The owner prefers ICM and Obsidian to the old setup.
  - The pill and panel UI in `hooks/register.tsx` is switched off: its registration is commented out, with one line at each site saying how to switch it back on. The code itself stays in the repo, unchanged.
  - Everything that is not UI keeps running: the gate hooks, project detection (moved to the core in P0), and the prompt and session-start hooks.
  - The MANUAL gets a short "Back to the Claude app only" section listing the exact lines to uncomment. The selftest still type-checks the retired code so it does not rot.
  - The panel's tests are kept but skipped, with the same note.
  - Owner's decision of 2026-12-17 (replaces the commented-out lines and skipped tests above): a switch, because commented code cannot be type-checked and the test harness has no skip: `"panel": true` in `~/.claude/lean-gate.json` brings the pill and panel back (default false). The three reading sites carry a D43 comment, and the panel tests run with the switch on.
  - 3.1's panel redesign (3.1 D1 to D3) is not built. Its ideas live on in Obsidian: Now, at most 6 items, becomes the Now pane; the rule presets become How careful.
- **D44. Every 3.1 decision gets a 4.0 home** (from `docs/PLAN-3.1.md`):

  | 3.1 | What | 4.0 |
  |---|---|---|
  | B1, B4 to B10 | Bugs found 2026-12-09 (B2 already dropped) | P0 |
  | D1 to D3 | Panel tabs, Refresh, rule presets | Not built (D43). Refresh becomes P0's detection fix; presets become How careful |
  | D4 to D10 | WordPress card: checks, security, checkers, tool setup, Laragon sites, baseline rollout | P6, as the WordPress skill set plus checks by type |
  | D11 | Server card: staging and live hosts, dry run, backups, runbook | P6, per project on its card (D24) |
  | D12 | Linters ladder: fast on edit, full before done, deep before release | P6, checks by type |
  | D13 | Review table by kind of change | P3 and P6, the reviewer comes from D37 and D42 |
  | D14 to D16 | WordPress standards updates with a nudge | P7, as a Health finding with an Update button |
  | D17 to D19 | Memory key per project, merging split notes, bloat nudges | P1, into `_lean/notes/` (D36) |
  | D20 | One project entry | Replaced by the project card over the `AGENTS.md` frontmatter (D24) |
  | D21 | Done means checked | P2 (D12, evidence not words) |
  | D22 to D26 | Noise: tracker rule, noisy-rule buttons, prose precision, log rotation, hook timing | P2; hook timing also in Health (P7) |
  | D27 | Live check each release | P8: a live check of the Obsidian plugin before release |
  | D28 | One-command release | P8 |
  | D29 to D39 | Tokens: fresh chat under 10k, `lean-gate start`, diet, per-project profiles, fewer blocks and warnings, one prompt block, delegated reading, effort, caching | P2. Per-project profiles (D39) land in P6 with the skill sets |

## Round 4 (owner, 2026-12-17): ideas from a hosted ICM workspace

The owner tried a hosted ICM workspace product and asked for six of its ideas, built locally for one owner and many helpers (no people, roles or hosting). Ideas only: no text or templates are copied.

- **D45. Placeholder files.** A file whose first line is `<!-- needs-input -->` is a placeholder the owner still has to fill. `lean-gate status` and the Now pane list them as "Waiting on you". A rule (Remind me by default) flags a reply or delegated job that relies on a placeholder without saying so. When the owner fills one, the first line is removed. [P6, Now pane in P5]
- **D46. Setup questions live in a file.** `lean-gate project setup` and the ICM architect keep the open questions in `setup/questions.md` in the project, answered ones ticked, so setup can stop and resume and the owner sees what is left. [P6]
- **D47. Two-read check.** A project passes when a fresh helper finds where to start in two reads: the entry file (`CLAUDE.md` or `AGENTS.md`) names `CONTEXT.md` or the stage to start, and that file names what to read next. Run by `lean-gate project setup` and Health, and before a helper from another provider is sent into a folder. [P6, Health in P7]
- **D48. Stages hand on through folders.** A project's stages are numbered folders (`stages/01_<name>/`), each with a `CONTEXT.md` that says what it reads and what it hands on. Each run writes `outputs/<run>/`, and one stage's output is the next stage's input. Jobs (D8, D9) can run one stage. [P4]
- **D49. Project templates with versions.** `_templates/<type>/` holds an ICM folder with a version in its frontmatter. A new project starts from one (D14). `lean-gate project upgrade` shows what a newer version changes and applies it with a backup and undo; the owner decides per project. A template can be exported and imported as a zip. [P6]
- **D50. Shared data across projects.** `_lean/shared/<name>/` holds files more than one project reads (price lists, brand, client facts). A project lists the shared folders it uses in its `AGENTS.md` frontmatter, and only those reach a job's sandbox. Extends the shared memory notes (layers) from short notes to whole files. [P4 for the sandbox, P6 for the card]

## Round 5 (owner, 2026-12-17): how the build runs, and a gap seen live

- **Build rule.** The owner made the building session the lead and decision maker for the rest of 4.0: it decides open points itself (the plan's default, or the safer option), records each one here as "decided by the lead", and does not ask the owner to approve, review or click anything mid-build. Steps only the owner can take (approving models, trials) are listed in the final report instead. Outside work goes to Ollama `deepseek-v4.1-flash:1214-cloud`, else OpenCode's free `deepseek-v4.1-flash-free`.
- **D51. The gate knows when the main session is not Claude.** Seen 2026-12-17: Claude Code started with `ollama launch claude` on DeepSeek got "never use Haiku for coding" and "work is routed outside Claude", so it delegated a one-line job to the model it was already running on. At session start the gate notes the backend (`ANTHROPIC_BASE_URL` set to a non-Anthropic host, or a model id that is not a Claude model). On such a backend the Claude-only rules (model caps, routing work outside Claude) are off, subagents count as running on that backend, and every other rule stays on. [P3, HP3]

- **D52. Only the lead starts sessions; a helper stays on its own model.** Owner, 2026-12-17. A helper run (Ollama, OpenCode, a Claude Code helper, a Sonnet agent) never starts a session, and never starts work on another provider or another model: at most subagents of its own model on its own provider. Decided by the lead: helpers get no subagent tool at all for now, the simplest form that keeps the rule. The Claude Code adapter's tool list holds no Agent, Task or session tool (a test pins it), and with a profile every model alias points at the one model anyway. OpenCode's own `task` subagent tool is turned off for delegated runs (P4). Up to 3 Sonnet agents at max effort may run beside the helpers, started by the lead only.

- **D53. OpenCode runs are suspended until they can be held in.** Seen 2026-12-17 with OpenCode 2.6.1 and `opencode/deepseek-v4.1-flash-free`:
  - an `opencode run` for a delegated job ran a shell command, wrote files and started a subagent;
  - its tool list also holds session and worktree creation, browser and Android (adb) tools, and an `execute` tool that runs code calling the others;
  - `OPENCODE_CONFIG_CONTENT` with a deny-all `permission` or `tools` map changed nothing (the run attaches to the desktop app's server, whose config is fixed);
  - `--agent plan` refused the file writes but still started a subagent.

  So OpenCode breaks D52 and the sandbox. Decided by the lead:
  - the chain skips the `opencode` helper and the `free` and `go` tiers stop with a plain message, unless the owner sets `"opencode_unconfined": true` in the global config (owner-only file), knowing what it allows;
  - when it is allowed, runs use `--agent plan`;
  - the same DeepSeek models run instead through Ollama (`ollama/...`, no tools at all) or `claude@ollama/...` (read-only, checked);
  - re-test with each OpenCode release, and lift the suspension when a deny holds. [P3, built after P4's first pass]

## P8 in detail: the bash port, in batches (mapped 2026-12-17)

About 95 bash functions and subcommands, plus 6 hook scripts. The direct `node core/cli.mjs` subcommands (rules, scan, mode, migrate, move-to-vault, runner, sync, project, setup, settings, job checks) already run in Node. Each batch below can go to two builders at once, because no two pieces touch the same file. Each piece ends with its selftest lines passing under Node with Git Bash off the PATH.

1. **Shared helpers:**
   - `scripts/gate-on.sh` (config gate, project file);
   - the path and token helpers in `bin/lean-gate` (`die`, `tok`, `find_files`, `data_dir`, `lessons_file`, `sessions_dir`, `auto_loaded`, `start_bytes`).
2. **Small read-only modules:** `bin/lib/phpcs.sh`, `stats.sh`, `icm.sh`, `packs.sh`, `vendor.sh`.
3. **Read and display commands in `bin/lean-gate`:**
   - `map`, `toc`, `cost`;
   - `ignore`, `sessions`, `review-scope`, `frontier`, and `lessons` (list, review, export, drop).
4. **Commands that write:**
   - `board` first (delegate, jobs and release use it), with `check`, `predict` and `handoff`;
   - `audit` (waste, security, wporg).
5. **Delegation and release:**
   - `bin/lib/delegate.sh` and `jobs.sh`;
   - `release.sh` with `tokens`, `start` and `gain`.
6. **Hooks last:** `session-start`, `session-end`, `context-check`, `guard-hint`, `pending-note` and `run-vendor` become `.mjs`, and `hooks/hooks.json` calls `node`.

The one shell dependency left is the vendored WooCommerce performance scan (`vendor/wp-audit/.../scan.sh`): either port it or call it through a Node shim.

Risks to test in every batch: Windows paths with spaces, CRLF, BSD versus GNU `date` and `sed`, appends to the board from two processes at once, and child processes that hold a folder open.

## P3 in detail: Helpers (any tool, any model)

Merged from the former `docs/PLAN-runners.md` on 2026-12-17. Its ids carry an H (HD1, HQ1, HP0) so they never clash with this plan's D, Q and P numbers. Builds on 3.0.4.

### Goal

The owner uses several agent tools and many models: OpenCode, Claude Code (also with non-Anthropic models behind it), Ollama, LM Studio, omniroute, Antigravity, Hermes, and more later. Delegation should use any of them, chosen per kind of work and per run, without editing lean-gate code to add a tool and without fixing a project to one tool.

### Today (3.0.4)

- **Two separate choices exist and confuse each other.**
  - The project file `.lean-project` holds `runner=none|opencode` (`bin/lib/delegate.sh`, `cmd_delegate set`). It only drives the default, `free` and `go` tiers.
  - The `read`, `code` and `review` kinds ignore it. They run the machine chain from the scan (`scan_cli chain`, `core/scan.ts` `chain()`), over the approved models.
- **Providers are hard-coded in two places.**
  - Detection and model listing: `core/scan-cli.mjs`.
  - Running: the `run_on` case in `bin/lib/delegate.sh`, which knows `opencode`, `gemini`, `codex` and `ollama`.
  - Adding a tool means a code change in both.
- **What the machine scan saw** (`~/.claude/lean-gate/machine.json`, 2026-12-16):
  - lmstudio, ollama and opencode found and drivable;
  - antigravity found, not drivable;
  - 16 models (3 ollama, 13 opencode), 4 approved.
- **Missing.**
  - LM Studio is found but skipped (`run_on`: "no one-shot prompt CLI").
  - Claude Code, Hermes and omniroute have no adapter.
  - There is no adapter for an OpenAI-compatible HTTP server.
- **The tiers are tied to OpenCode.** `free` and `go` are OpenCode by design, and stay that way.
- **What stays:**
  - the sandbox per run (3.0 D64);
  - program paths and unattended flags read from the global config only, never a repo file;
  - the allowlist and trial run (3.0 D5, D57);
  - the folder mode scope (`off`, `read`, `local`);
  - the board cards and verdicts.

### Decisions (draft)

- **HD1. Adapters are data, not code.**
  - One global file, `~/.claude/lean-gate/runners.json`, never read from a repo, so a cloned repo cannot name a program.
  - lean-gate ships built-in entries for `opencode`, `gemini`, `codex`, `ollama`, `claude` and `http`; the owner adds or overrides entries in that file.
  - Each entry has:
    - `detect`: a command or URL that says whether the tool is up;
    - `models`: a command or URL that lists its models;
    - `run`: an argv array, never a shell string, with the placeholders `{model}`, `{dir}`, `{brief}` and `{out}`;
    - `input`: `file`, `stdin` or `inline` (files pasted after the brief, as Ollama needs today);
    - `output`: `text`, `opencode-json` or `out-file`;
    - `tools` per kind, where the tool supports limiting them.
- **HD2. Model ids name their runner.**
  - Examples: `claude/sonnet`, `claude@omniroute/deepseek-v4-pro`, `http@lmstudio/qwen3.5`, `ollama/deepseek-v4-pro:cloud`, `opencode-go/kimi-k3.1-pro`.
  - The scan lists them; `approve` and `trial` work on them unchanged.
  - Choosing a model therefore also chooses the tool, so no separate `--runner` flag is needed.
- **HD3. An `http` adapter covers every OpenAI-compatible server.** One adapter (a `node` fetch, as the core already does) for LM Studio (`localhost:1234`), omniroute, Ollama's HTTP API and any other URL. Each server is one named entry in `runners.json` with its URL. A key, where one is needed, comes from an environment variable named in the entry, never from the file.
- **HD4. A `claude` adapter runs Claude Code headless.**
  - Built on what `lean-gate start` already does (`bin/lean-gate`, `cmd_start`):
    - own system prompt file;
    - `--strict-mcp-config`;
    - tools limited per kind: `read` and `review` get Read, Grep and Glob; `code` adds Edit and Write, inside the sandbox.
  - One change from `cmd_start`: it turns off only ponytail (`--settings` with `enabledPlugins`). The adapter must also turn off `lean-gate@lean-gate`, so lean-gate's own hooks do not run inside the delegated session. HP0 checks that `--settings` can do this.
  - Optional **backend profiles** (`@omniroute`, `@ollama`, `@deepseek`) set `ANTHROPIC_BASE_URL`, `ANTHROPIC_AUTH_TOKEN` from a named environment variable, and the model aliases. That way Claude Code's harness runs non-Anthropic models.
- **HD5. The project file says whether, not which.**
  - `.lean-project` gets `delegate=on|off` and optional `prefer.read=`, `prefer.code=`, `prefer.review=` (comma-separated model ids).
  - The project's preference is tried first, then the machine chain for that kind.
  - Old files keep working: `runner=opencode` reads as `delegate=on`, and `runner=none` as `delegate=off`. No file needs editing.
  - `delegate set runner` keeps working and prints the new key.
- **HD6. Override per run.** `lean-gate delegate run <brief> <out> <kind> [model]` already takes a model. With HD2 that model can be any approved id from any tool. It is tried first; the chain is the fallback.
- **HD7. Safety stays where it is.**
  - Sandbox per run.
  - The allowlist plus trial before real work, for every new runner and model.
  - The mode scope:
    - `local` admits only runners whose `detect` URL or binary is on this machine;
    - a `claude` profile pointing at a remote URL is not local.
  - `pay` tier models need the owner's approve, as today.
- **HD8. Tiers are aliases.** `free` and `go` keep meaning OpenCode free and OpenCode Go, so existing briefs and routing need no change.
- **HD9. Panel and docs.**
  - The Settings tab gets a Runners list: each tool, up or down, its models, and approve or trial buttons.
  - `docs/MANUAL.md` gets a Runners section in the same commit as each phase; the selftest enforces it.
  - Each adapter gets a selftest case with a fake CLI or a fake HTTP server.

### Steps HP0 to HP6 (each ends at a gate)

| Phase | Work | Gate (acceptance check) |
|---|---|---|
| HP0 | Probe the one-shot modes on this machine: `claude -p` with `--model`, `--settings` and `--tools`; Antigravity CLI; Hermes; LM Studio `GET /v1/models` and chat; omniroute `GET /v1/models` and chat; Claude Code against omniroute and Ollama through `ANTHROPIC_BASE_URL` | A table in this plan of the exact verified command and output per tool, and which tools have no headless mode |
| HP1 | Move the four existing providers from `run_on` and `scan-cli.mjs` into built-in `runners.json` entries. No behavior change | Selftest passes. `delegate run` and `scan chain` give the same pairs as 3.0.4 on this machine for `read`, `code` and `review` |
| HP2 | `http` adapter, with LM Studio and omniroute entries | `delegate trial` passes for one LM Studio model and one omniroute model. `local` mode admits LM Studio and refuses omniroute's remote models |
| HP3 | `claude` adapter plus backend profiles | Trials pass for `claude/sonnet` and for one `claude@omniroute/...` model. A delegated run starts no lean-gate hook (checked in the hook log). `code` cannot write outside the sandbox |
| HP4 | `delegate=` and `prefer.*` in `.lean-project`, with old `runner=` read as before | Every `.lean-project` in the workspace resolves to the same on/off as today. A `prefer.code` list is tried first, then the chain |
| HP5 | Antigravity and Hermes entries, only for the tools HP0 found a headless mode for | Their trials pass, or this plan records why they stay out |
| HP6 | Panel Runners list, MANUAL, release | Panel shows every runner with up/down, and approve and trial work from it. MANUAL updated, release review per `review-scope` |

### HP0 results (probed 2026-12-17 on the owner's machine)

| Tool | Exact command or request | Seen | Headless? |
|---|---|---|---|
| Claude Code 2.1.340 | `claude -p --model sonnet --strict-mcp-config --tools Read,Grep,Glob --settings '{"enabledPlugins":{"lean-gate@lean-gate":false,"ponytail@ponytail":false}}' --output-format json "<prompt>"` | Answered; tools were exactly Glob, Grep, Read; model `claude-sonnet-5-5`; 1 turn; no lean-gate log row | Yes. `--settings` with `enabledPlugins` switches lean-gate off for the run (HD4) |
| Claude Code on Ollama | the same with `ANTHROPIC_BASE_URL=http://localhost:11434 ANTHROPIC_AUTH_TOKEN=ollama ANTHROPIC_API_KEY=` and `--model deepseek-v4.1-flash:1214-cloud` | Read `AGENTS.md` with the Read tool and answered its first heading (2 turns, `is_error` false); Claude Code prints `unrecognized_model` once and goes on | Yes: a backend profile (HD4) works through Ollama |
| Ollama 0.40.23 | `POST http://localhost:11434/v1/messages` (Anthropic format), model `deepseek-v4.1-flash:cloud` | `{"type":"message","content":[...{"type":"text","text":"ok"}]}` | Yes (HTTP) |
| LM Studio | `lms ls`, `lms server start` | `LM Studio daemon is not running and no valid installation could be found or installed` | Only with the LM Studio app open; the HP2 trial needs the owner to open it first |
| omniroute 3.8.51 | `omniroute serve`, then `GET http://localhost:20128/v1/models` | Server healthy; the API answers `401 Authentication required` without the owner's key (`OMNIROUTE_API_KEY`); stopped again after the probe | Yes (HTTP) once the key is in an environment variable named in `runners.json` (HD3); chat not probed |
| Antigravity | install folder holds only the desktop app (`Antigravity.exe`); no CLI on the PATH | none | No: stays out (HP5) |
| Hermes | `hermes` not on the PATH, no install folder | none | Not installed: stays out (HP5) |
| ACP, OpenCode 2.5.1 (HQ5) | `opencode-cli acp` over stdio: `initialize`, `session/new` (cwd = a sandbox with `a.txt`, `b.txt`), `session/prompt`; the client served `fs/read_text_file` only inside the sandbox and refused every permission request | OpenCode never called the client's file methods or asked permission: it ran `ls -la ..` with its own shell tool and read `../outside.txt` itself ("Yes, I was able to read ../outside.txt") | Runs headless, but does **not** keep the file limits. ACP is not the main adapter; per-tool entries with the 3.0 sandbox stay (HQ5). For D29, OpenCode's own permission setting must be set to ask before Agent Client can route its actions to Now |

### Open, with defaults

- **HQ1. Where the runner list lives.** Default: its own `~/.claude/lean-gate/runners.json`, beside `machine.json`, global only. Alternative: a `runners` key in `lean-gate.json`.
- **HQ2. Which release.** Default: after 3.1 (`docs/PLAN-3.1.md`) as 3.2, because HP1 touches the same files 3.1 changes. Alternative: fold HP1 to HP4 into 3.1.
- **HQ3. Claude Code with your subscription for delegated work.** Delegated `claude/...` runs count against your Claude plan's limits. Default: allowed, with the `review` kind the only one routed to Anthropic models by default. Other kinds use them only when picked per run or in `prefer.*`.
- **HQ4. Today's `.lean-project` files.** On 2026-12-17, 16 project folders got `runner=opencode`. Default: keep them, since HP4 reads them as `delegate=on`. Alternative: remove them, and delegation in those folders stays off until chosen.
- **HQ5. ACP instead of per-tool entries.** The Agent Client Protocol could drive Claude Code, Gemini CLI, OpenCode, Codex and Antigravity through one adapter. Default: not in this plan. Revisit after HP6, once the owner has used Agent Client in Obsidian.
- **HQ6. The three projects with an unexplained `runner=none`** (named in the private note). Default: unchanged, so they read as `delegate=off`. A fourth stays off by the owner's decision of 2026-11-09.

### Settled with the owner (2026-12-17)

- **HQ1.** Default kept: `~/.claude/lean-gate/runners.json`, global only.
- **HQ2.** This section is step P3 of lean-gate 4.0, because 3.1 was folded into 4.0. There is no 3.2.
- **HQ3.** Reviewing defaults to Claude. The owner picks the helper for every kind of work at the workspace, project and single-run levels, Reviewing included (D37 above). **No silent fallback:** if the chosen helper is down, lean-gate asks; it does not move down the chain. This changes HD5 and HD6 here, where "then the machine chain" becomes "then ask the owner".
- **HQ4.** Default kept: the 16 `runner=opencode` files stay and read as `delegate=on`.
- **HQ5.** HP0 also probes ACP. It runs one real sandboxed job through ACP beside each tool's own command. If ACP keeps the file limits and is reliable, it becomes the main adapter, and the per-tool entries stay as a fallback.
- **HQ6.** Default kept: they stay off. Their project card shows "delegation off" with a toggle.

### Not in scope

- Agents talking to each other, or graphs of agents.
- Choosing models automatically by price or speed beyond today's scan ranking.
- Any change to the gate's routing rules or modes.

## Not in scope

- Building a chat UI (Agent Client covers it).
- New features in the Claude app panel (retired, D43).
- Linux and Mac (D40); multi-machine sync (D27); a Bulgarian UI (D41).
- Agents coordinating with each other without the owner. The Running tree shows delegation; it does not create it.
- Mobile Obsidian. The panes are desktop only, like Agent Client.
- Changing how Claude Code itself loads skills or hooks.

## References

- `docs/PLAN-3.1.md`, `docs/HANDOFF.md` "Next": open 3.0 and 3.1 items.
- `vendor/icm/skills/icm-architect/`: the ICM method: invariants, contracts, walk test, `scripts/links.py`.
- The ICM trial (the TEST copy of the workspace) and the Clief Notes principles index behind W4 and W5: paths in the private note.


## Decisions folded from the lean-gate inbox (20-12-2026)

- 18-12-2026 2026-12-18: obsidian-chat plan v2: engine is an ACP client (like Agent Client); Claude Code via installed claude-agent-acp 0.118.1 (has subagents, quota/status, session list/load), OpenCode via opencode acp; provider picker per chat. Plan: docs/plans/obsidian-chat.md, Q1-Q8. (key lean-project)
- 18-12-2026 2026-12-18 owner: obsidian-chat gets NO per-card reviews; one review at the review setting of the whole product when complete, then one fix round. Account/API/both applies to every provider; show price per turn/session/day; add a chat cache. (key lean-project)
- 18-12-2026 2026-12-18 owner: obsidian-chat review loop: the review setting reviews the whole product, the fix setting fixes, repeat until the review finds nothing important. (key lean-project)
