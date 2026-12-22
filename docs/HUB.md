# The hub

One plugin with a gate at its center. The token-saving guides (the lean-gate skill), ponytail, the WordPress performance audit, PHPCS and the ICM project structure are modules the gate switches and obeys; where two parts disagree, the gate wins.

In Claude it is hooks and commands only. Everything you set lives in Obsidian: the settings files in your vault's `_lean/` folder and the requests Claude files for you, both shown by the lean-gate Obsidian plugin. Without Obsidian you edit the same files and use the `lean-gate` commands. The [manual](MANUAL.md) has every rule, setting and command.

Contents: [What is in it](#what-is-in-it), [First day](#first-day), [Projects](#projects), [Keeping vendored tools current](#keeping-vendored-tools-current), [Examples](#examples).

## What is in it

| Module | What it does | Where it lives | Set with |
| --- | --- | --- | --- |
| Gate | Rules that remind, and hard stops that refuse (secrets, paid or weak models, owner-only choices, the work order) | `hooks/`, `core/` | `_lean/guardrails.md`, `careful.md`, `who-does-what.md` |
| Tracker | Card rules for folders a tracker covers | `hooks/` | `trackers` and `person` in `_lean/general.md` |
| Guides | Docs, state files, file maps, memory, board, lessons, packs | `skills/lean-gate`, `bin/` | `lean-gate memory`, `board`, `lessons`, `pack` |
| Projects | Registry, detection, start, adopt, walk test | `PROJECTS.md` in the vault, `~/.claude/lean-projects.json` | `lean-gate project` |
| ICM | The folder-as-architecture method and its link, index and graph checks (vendored `RinDig/icm-architect`, MIT) | `vendor/icm` | `lean-gate icm`, the `icm-architect` skill |
| Ponytail and grilling | The smallest complete change, and rounds of questions for a loose request (lean-gate's own; the ideas of two MIT projects, notices in `LICENSE`) | `skills/ponytail`, `skills/grill`, `scripts/ponytail.mjs` | `ponytail.level`, `grill.when` in `_lean/general.md` |
| WordPress checks | Performance and HPOS audit (`wp-woo-performance-audit`) and PHPCS with the WordPress standard | `vendor/wp-audit`, `bin/lib/phpcs.sh` | `lean-gate audit perf`, `lean-gate phpcs` |
| Helpers | Startup notes, context nudge, doc and test hints, session drafts | `scripts/` | `helpers.*` in `_lean/general.md` |

## First day

1. Install or update the plugin (`claude plugin update lean-gate`), then restart.
2. If the standalone ponytail or audit plugins are still on, run `lean-gate vendor retire` once and restart; until then the hub stays quiet about them.
3. `lean-gate setup` shows the first setup without writing; `--yes` does it. The hard stops refuse from the start and every other rule only reminds.
4. Move the settings into your vault: `lean-gate move-to-vault` shows what it would do, `--apply` does it. See [Settings in the vault](MANUAL.md#settings-in-the-vault-_lean-40).

## Projects

- In a folder, Claude runs `lean-gate project detect`, asks only its open questions and shows the `lean-gate project setup` command. Adding the folder is yours: Claude files it as a request, and you approve it in Obsidian or run it in a terminal.
- Starting a project scaffolds the smallest layout that carries it. Adopting one shows a migration map first; nothing is renamed, moved or deleted until you approve it.
- Both end with the walk test, and `lean-gate icm links` checks that every link resolves. The layout and the steps are in [STRUCTURE.md](../skills/lean-gate/STRUCTURE.md) and [STARTUP.md](../skills/lean-gate/STARTUP.md).

## Keeping vendored tools current

`lean-gate vendor status` shows the vendored versions; `lean-gate vendor update icm` fetches its latest release into `vendor/`. Then review `git diff`, run the tests (`claude plugin test .`, `bash bin/lean-gate selftest`), commit and release. Ponytail and grilling are lean-gate's own, changed here.

## Examples

- **A chat about another project:** ask "check the Nashenski checkout" from any folder.
- **A project you have been working on for months:** ask Claude to adopt the folder. Read the migration map and approve what you want; the rest stays as it is.
- **Before a release of a WordPress plugin:** run `lean-gate audit perf` and `lean-gate phpcs`, go through the files `lean-gate review-scope` lists, update the changelog, then tag and push.
