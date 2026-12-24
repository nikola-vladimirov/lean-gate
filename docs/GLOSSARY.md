# Glossary

Terms lean-gate uses with a meaning of its own. Grep the term; never load this whole file.

## Rules and setup

**Layer**: one level rules come from: the workspace, a group folder (such as Nashenski), the project, or a pack.
_Avoid_: scope, level (for rules)

**Pack**: a named set of rules, notes and release steps for one kind of project (wordpress, wporg, laravel, client-site). A project lists the packs it uses.
_Avoid_: preset, profile (for rules)

**Hard rule**: a rule no lower layer can loosen (secrets, no pay-per-token, review before release, backups on live sites).

**Mode**: a named setting for how work is routed and delegated (Lean, Balanced, Quality, Local, or your own). A folder gets one by git remote, then path, then the default.

**Lead session**: the session the person works in; it decides and delegates, and no agent runs at its model and effort.
_Avoid_: profile

**Inbox**: where notes wait before they are merged into the three memory homes (state file, PLAN decisions, LESSONS local rules): lean-gate memory notes (`notes.md`), Claude's own memory and session drafts.

**Memory layer**: notes for every project under a group folder, or every project using a pack (D27); replaces project links.

**Recipe**: the ordered release steps of one target in a project's `## Release` section (D19); steps come from the shipped library.

**Findings file**: the table of one release's review findings (D46), in the repo when it is private and in the plugin data folder when it is public.

**Text pack**: the pack every project loads (D59): text rules, a style card and banned phrases that any layer can add to with `[phrase]` lines.

**Routing card**: the few lines session start prints in place of the whole lean-gate skill (D28); the skill and its guides load when a task needs them.

**Tab**: one of the panel's four pages (Status, Work, Project, Rules); Advanced shows the items Simple hides.

## Delegation

**Outside delegation**: sending work to a model that is not Claude (local, free, or a subscription already paid). Off means Claude does it all.

**Ledger**: one row per delegated run (model, kind of work, tokens in and out) in the plugin data folder; in plus out is what the run kept out of Claude (D29).

**Provider**: a tool that runs a brief on an outside model (LM Studio, Ollama, OpenCode, Gemini CLI, Codex CLI).
_Avoid_: runner (kept only in the `.lean-project` file's key)

**Tier**: a cost class: local, free, subscription, Claude. Ranking goes cheapest first.

**Trial**: one small brief a model new to the machine must pass before it gets real work.

**Allowlist**: the models the owner approved after a machine scan; once the machine is scanned, no other model gets delegated work.

**Sandbox**: the temporary folder a delegated run starts in, holding copies of the brief and the files it names, never secret files.

**Verdict**: Claude's judgment on a delegated run: accepted, fixed or redone.

**Settings repo**: the owner's private git repo holding the synced keys of the global file and the rule files, so every machine gets the same settings; machine choices never go in it.

**Registered**: a folder in the project registry with a mode that resolves for it; the mandatory gate holds edits, agents and delegation until then.

**Owner's choice**: what only the person decides and Claude may not run or write (D65 G4): registering folders, mapping modes, machine setup, model approvals and settings changes; the `owner-only` rule refuses them.

**Detect-first setup**: the one run that reads a folder, asks only what it could not find, and (on the owner's yes) registers it with its mode and packs.

**Tracker preset**: a ready tracker entry (GitHub Issues, Linear, Planka) that first-run setup adds to the global file.

## Releases

**Recipe**: the ordered release steps for one target, named from the step library.

**Target**: one place a project ships to (GitHub release, WordPress.org, a server). A project may have several.

**Outward step**: a step that changes something outside the machine (push, publish, SVN, deploy, plugin update). Production outward steps ask first; staging ones do not.

## Apps

**Main model**: the model the agent app itself runs (Claude in Claude Code, GPT in Codex, any in OpenCode). Where this plan says Claude, it means the main model.

**Adapter**: the thin part of lean-gate that plugs into one app's own hooks and UI; the core (CLI, rule files, packs, AGENTS.md) is the same in every app.

**Review mode**: the setting for who reviews at release: main only, main plus a second opinion (default), outside first, or two outside; the main model always verifies.

## Chat in Obsidian

**Chat agent**: a program the Obsidian chat talks to over the Agent Client Protocol (Claude Code through its adapter, OpenCode, Codex, Gemini CLI); picked per chat.
_Avoid_: provider (that is a delegation tool), model, backend

**Pool**: what a chat turn is paid from: Account (the chat agent's own plan and its limits) or API (a key, paid per token from credits).
_Avoid_: billing mode, plan (for the pair)

**Queue**: the messages written in a chat while its agent works; each goes out as its own turn, in order, once the turn before it ends well.
_Avoid_: backlog, pending messages

**Held**: a queue that waits for the owner to press Send, after Stop, a failure, a usage limit or a reload.
_Avoid_: paused, blocked

**Running strip**: the line above a chat's input with the background processes, agents and side sessions that chat started.
_Avoid_: task bar, monitor
