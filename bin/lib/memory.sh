# Project memory: what happened in a project, kept small and linked to other projects, so a project last touched a year ago
# comes back for one line at session start and a few notes on demand. Sourced by bin/lean-gate.
#   lean-gate memory add "<text>" [--tag decision|state|link|note] [--project P]
#   lean-gate memory list [--project P]       numbered notes
#   lean-gate memory recall [--project P]     the notes, plus the newest three of each linked project (capped)
#   lean-gate memory forget <n> [--project P] move note n to notes-archive.md (never deleted)
#   lean-gate memory link|unlink <other> [--project P]
#   lean-gate memory index [--project P]      the one-line summary the session start prints; nothing when there is no memory
#   lean-gate memory projects                 every project with notes and its note count
#   lean-gate memory add "<text>" --layer group|group:<name>|pack:<name>   a note for every project under that layer (D27)
#   lean-gate memory layers                   this folder's memory layers (group folders, then packs)
#   lean-gate memory merge [--apply]          the inbox into the three homes: plan decisions, the state file (D26)
#   lean-gate memory inbox | done <file>      what waits for the model (newer drafts, Claude project notes) | archive one
# Store: $LEAN_MEMORY, else the vault's _lean/notes/ (4.0 D36), else ~/.claude/lean-gate/memory/<project>/{notes.md,notes-archive.md,links}.
# The project is the git top-level folder's name (else the working folder's), lowercased; --project overrides it.
# 4.0 P8: the command runs in Node (core/memory-cli.mjs, the pure parts in core/memcmd.ts). core_text, not cmd_core: the text of a note
# may start with a slash, which Git Bash would turn into a Windows path on its way to Node.
cmd_memory() { core_text memory-cmd "$@"; }
