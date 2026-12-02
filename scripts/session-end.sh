#!/usr/bin/env bash
# SessionEnd hook: write the handoff draft of a real session (two or more user messages) to a dated file for review, then
# merge this project's lean-gate memory notes into their homes (D26).
. "$(dirname "$0")/gate-on.sh"
# No model call. Write-once: an existing draft is never overwritten. The folder is the plugin setting
# session_drafts_dir (for example a folder in an Obsidian vault), or the plugin data folder when unset.
input=$(cat)
field() { printf '%s' "$input" | tr -d '\n' | sed -n "s/.*\"$1\"[[:space:]]*:[[:space:]]*\"\([^\"]*\)\".*/\1/p"; }
transcript=$(field transcript_path | sed 's/\\\\/\//g')
session=$(field session_id | tr -cd 'A-Za-z0-9-')
cwd=$(field cwd | sed 's/\\\\/\//g')
root=$(cd "$(dirname "$0")/.." && pwd)
[ -d "$cwd" ] || exit 0

if gate_on session_drafts && [ -f "$transcript" ]; then
  users=$(grep '"type":"user"' "$transcript" | grep -vc tool_result)
  dir=${CLAUDE_PLUGIN_OPTION_SESSION_DRAFTS_DIR:-}
  [ -n "$dir" ] || dir="${CLAUDE_PLUGIN_DATA:-${TMPDIR:-/tmp}/lean-gate}/sessions"
  out="$dir/$(date +%F)-${session:0:8}.md"
  if [ "$users" -ge 2 ] && mkdir -p "$dir" 2>/dev/null && [ ! -e "$out" ]; then
    draft=$(cd "$cwd" && bash "$root/bin/lean-gate" handoff 2>/dev/null)
    { echo "# Session draft $(date +%F) ${session:0:8}"; echo "Project: $(basename "$cwd")"; echo; echo "$draft"; } > "$out"
  fi
fi

# D26: decision and state notes go to the project's plan and state files, drafts the state file already covers are archived.
# Quiet and fail-open: the next session reads the result in those files.
[ "$(gate_val "${CLAUDE_CONFIG_DIR:-$HOME/.claude}/lean-gate.json" mode)" = '"off"' ] || (cd "$cwd" && bash "$root/bin/lean-gate" memory merge --apply --quiet >/dev/null 2>&1)
exit 0
