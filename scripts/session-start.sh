#!/usr/bin/env bash
# SessionStart: lean-gate is always on. Prints the standing rules for every session, the WordPress
. "$(dirname "$0")/gate-on.sh"; gate_on startup_notes || exit 0
# pointer when the working folder is a WordPress project, and a setup line once per project (marked in the data folder).
root=${CLAUDE_PLUGIN_ROOT:-$(cd "$(dirname "$0")/.." && pwd)}
# startup, resume, clear or compact; a resumed transcript already holds the skill text.
# read -t: the hook input is one JSON line, and a stdin left open (a terminal, a test) must never hang the hook.
hook_in=""; [ -t 0 ] || IFS= read -r -t 2 hook_in 2>/dev/null
src=$(printf '%s' "$hook_in" | sed -n 's/.*"source"[[:space:]]*:[[:space:]]*"\([a-z]*\)".*/\1/p')
# Housekeeping: per-session markers older than 7 days go (setup-nag-* counts per project, so it stays), drafts older than 30 days move to sessions/archive/.
# Only dated draft names move, never over an archived one: the drafts folder can be an Obsidian folder with other notes.
state=${CLAUDE_PLUGIN_DATA:-${TMPDIR:-/tmp}/lean-gate}
find "$state" -maxdepth 1 -type f \( -name 'guard-docs-*' -o -name 'guard-test-*' -o -name 'nudge-*' \) -mtime +7 -exec rm -f {} + 2>/dev/null
drafts=${CLAUDE_PLUGIN_OPTION_SESSION_DRAFTS_DIR:-$state/sessions}
[ -d "$drafts" ] && find "$drafts" -maxdepth 1 -type f -name '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]-*.md' -mtime +30 -exec sh -c 'mkdir -p "$0" && mv -n "$@" "$0"' "$drafts/archive" {} + 2>/dev/null
# D14: days since the WordPress standards were last updated, in wp_age, from the date in wp-standards.json alone: no git, no network
# and no process (the shell reads the file and counts the days itself). Empty when there is no file or no date shaped YYYY-MM-DD.
# The rule is STALE_DAYS (30) of core/standards.ts: a nudge is for more than that. LEAN_WP_STANDARDS names another file (tests).
wp_age=""
# <year> <month> <day>: days since 1970-01-01 of a calendar date, in CIVIL (days_from_civil, shell integer arithmetic)
civil_days() {
  local y=$((10#$1)) m=$((10#$2)) d=$((10#$3)) era yoe doy
  [ "$m" -le 2 ] && y=$((y - 1))
  era=$((y / 400)); yoe=$((y - era * 400))
  doy=$(( (153 * (m > 2 ? m - 3 : m + 9) + 2) / 5 + d - 1 ))
  CIVIL=$((era * 146097 + yoe * 365 + yoe / 4 - yoe / 100 + doy - 719468))
}
wp_standards_age() {
  local file=${LEAN_WP_STANDARDS:-$root/skills/lean-gate/reference/wp-standards.json} text="" today was
  local rec='"updated"[[:space:]]*:[[:space:]]*"([0-9]{4})-([0-9]{2})-([0-9]{2})"' day='^([0-9]{4})-([0-9]{2})-([0-9]{2})$'
  [ -f "$file" ] || return 0
  IFS= read -r -d '' -n 4096 text < "$file"
  [[ $text =~ $rec ]] || return 0
  civil_days "${BASH_REMATCH[1]}" "${BASH_REMATCH[2]}" "${BASH_REMATCH[3]}"; was=$CIVIL
  printf -v today '%(%Y-%m-%d)T' -1 2>/dev/null || today=$(date +%F)
  [[ $today =~ $day ]] || return 0
  civil_days "${BASH_REMATCH[1]}" "${BASH_REMATCH[2]}" "${BASH_REMATCH[3]}"
  wp_age=$((CIVIL - was))
}
# D28: everything below goes through main, so its size is recorded for lean-gate tokens and the panel.
main() {
cat <<'EOF'
lean-gate (always on): read the index and state file first (in a tracker folder, run its start command instead); `lean-gate map` before big files; keep the state file current; reviews are a release gate (`lean-gate review-scope`); WordPress, WooCommerce, Bricks and block-editor code follows WORDPRESS.md.
EOF

wp=""
grep -qs 'Plugin Name:' ./*.php && wp=1
grep -qs 'Theme Name:' style.css && wp=1
[ -f wp-config.php ] || [ -f wp-config-sample.php ] && wp=1
grep -qs 'wordpress\|woocommerce' composer.json && wp=1
if [ -n "$wp" ]; then
  echo "WordPress project detected. Before changing code, read $root/skills/lean-gate/WORDPRESS.md: how to read the docs, check changelogs, best practices, and the security checklist and fixes."
  echo "For WordPress.org submission, read $root/skills/lean-gate/reference/wordpress-agent-skills/wp-plugin-directory-guidelines.md. For static analysis, read reference/wordpress-agent-skills/wp-phpstan.md. Read only the one the task needs."
fi
woo=""
grep -qs 'WooCommerce' ./*.php && woo=1
grep -qs 'woocommerce' composer.json && woo=1
if [ -n "$woo" ]; then
  echo "WooCommerce code detected. For order, product, checkout or payment code, read $root/skills/lean-gate/reference/guard-skills/woo-guard.md first."
fi
# D14: one line when the WordPress standards are over 30 days old, in a WordPress folder only. The age is counted above from the date
# in the record (no process); only a stale suite starts node, which says WordPress by the project card's own detection, so the line
# never shows outside such a folder. Not on resume or compact: that conversation saw it when it started.
if [ "$src" != resume ] && [ "$src" != compact ]; then
  wp_standards_age
  if [ -n "$wp_age" ] && [ "$wp_age" -gt 30 ] && command -v node >/dev/null 2>&1; then node "$root/core/cli.mjs" standards nudge 2>/dev/null; fi
fi
# A chosen delegation runner that is down falls back on its own: show what work will use right now.
if [ -f .lean-project ]; then
  now=$("$root/bin/lean-gate" delegate pick 2>/dev/null)
  echo "lean-gate: delegated work goes to ${now:-none} right now (none means Claude does it here)."
fi
# Continuity: one line naming this project's newest session draft (the path only, not its text).
latest=$(bash "$root/bin/lean-gate" sessions 1 --here 2>/dev/null | cut -f3)
[ -n "$latest" ] && echo "lean-gate: this project's newest session draft is $latest. Read it only if the task continues that work."
# Memory: one line (counts, newest note, linked projects); the notes themselves load only on `lean-gate memory recall`.
mem=$(bash "$root/bin/lean-gate" memory index 2>/dev/null)
[ -n "$mem" ] && echo "lean-gate: $mem. Run lean-gate memory recall when the task touches past work."
# D26: what waits outside the three homes (newer session drafts, Claude project notes, notes with no single target file).
inbox=$(bash "$root/bin/lean-gate" memory inbox --line 2>/dev/null)
[ -n "$inbox" ] && echo "$inbox"
# Migration (D52): 2.x files and no 3.0 marker get one line; the report and the conversion wait for the owner.
lg="${CLAUDE_CONFIG_DIR:-$HOME/.claude}/lean-gate"
if [ ! -f "$lg/migrated-3.0" ] && { [ -d "${LEAN_MEMORY:-$HOME/.claude/lean-gate/memory}" ] || [ -f "${CLAUDE_CONFIG_DIR:-$HOME/.claude}/lean-gate.json" ]; }; then
  echo "lean-gate 3.0: settings from 2.x are not migrated yet. Run lean-gate migrate for the report (it writes nothing); the owner converts them with Migrate 2.x settings in the panel (Status tab) or lean-gate migrate --apply in a terminal."
fi
# D13: a machine with no global file and no setup mark gets one line pointing at the first-run setup.
if [ ! -f "$lg/setup-done" ] && [ ! -f "${CLAUDE_CONFIG_DIR:-$HOME/.claude}/lean-gate.json" ]; then
  echo "lean-gate: first run on this machine. lean-gate setup shows the setup (how careful, the task tracker, the tools on this machine); --yes does it."
fi
# D9: the settings repo, when set up, fast-forwards at startup (10 s cap, never blocks; prints only on a change or failure).
if [ "$src" != resume ] && [ "$src" != compact ] && [ -d "$lg/settings-repo/.git" ] && command -v node >/dev/null 2>&1; then
  node "$root/core/cli.mjs" sync pull --quiet 2>/dev/null
fi
# Toolchains (D12): tools the owner confirmed after a machine scan join the PATH of this session's shell.
if [ -n "${CLAUDE_ENV_FILE:-}" ] && [ -f "$lg/machine.json" ] && command -v node >/dev/null 2>&1; then
  node "$root/core/cli.mjs" scan env 2>/dev/null >> "$CLAUDE_ENV_FILE"
fi
# Rule layers (D16): a project whose AGENTS.md holds the generated rules block hears when a source changed since the last build.
if [ -f AGENTS.md ] && grep -q 'lean-gate rules: start' AGENTS.md 2>/dev/null && command -v node >/dev/null 2>&1; then
  node "$root/core/cli.mjs" rules check --quiet 2>/dev/null
fi
# Setup: a project with docs or git but no recorded setup, or no delegation choice, gets one line. It is printed in
# up to three sessions per project (a count in the mark file in the plugin data folder), then stops.
needs_setup=""
if [ ! -f .lean-project ] && { [ -f CLAUDE.md ] || [ -d docs ] || [ -f README.md ]; }; then needs_setup=1; fi
if [ ! -f .lean-project-setup ] && { [ -d docs ] || [ -d .git ]; }; then needs_setup=1; fi
mark="$state/setup-nag-$(printf '%s' "$PWD" | cksum | cut -d' ' -f1)"
shown=$(cat "$mark" 2>/dev/null); shown=${shown:-0}
if [ -n "$needs_setup" ] && [ "$shown" -lt 3 ]; then
  echo "lean-gate setup not recorded here: before any plan or code change, run lean-gate project detect and follow $root/skills/lean-gate/STARTUP.md (ask only its open questions; the owner runs the setup), and ask once whether helpers outside Claude may take work here (lean-gate delegate set runner <value>)."
  mkdir -p "$(dirname "$mark")" 2>/dev/null && echo $((shown + 1)) > "$mark" 2>/dev/null
fi
# The lean-gate skill itself in project folders (inProject in hooks/register.tsx), so no session edits code before it;
# the gate's lean-gate-first rule counts the marker line as a load.
proj=""
for m in AGENTS.md CLAUDE.md .git README.md package.json composer.json; do [ -e "$m" ] && proj=1; done
[ "$(gate_val "${CLAUDE_CONFIG_DIR:-$HOME/.claude}/lean-gate.json" scope)" = '"everywhere"' ] && proj=1
[ -n "$proj" ] || { here=$(pwd | gate_norm); gate_projects | awk -v h="$here" '$0 != "" && (h == $0 || index(h, $0 "/") == 1) { f = 1 } END { exit !f }' && proj=1; }
# D28: a short routing card, not the whole skill; SKILL.md and its guides load when a task needs them.
if [ -n "$proj" ] && [ "$src" != resume ] && [ -f "$root/skills/lean-gate/SKILL.md" ]; then
  echo "[lean-gate skill loaded at session start]"
  echo "Base directory for this skill: $root/skills/lean-gate"
  cat <<'EOF'
lean-gate routing card (counts as the skill loaded; read SKILL.md there only when a task needs a guide, then only the one guide its table names):
- Goal: the fewest tokens to get oriented and get the work done, without losing information.
- Before a task: pick the model and tool for each part (the gate's routing outranks ROUTING.md). A new or adopted project runs STARTUP.md first. WordPress, WooCommerce, Bricks and block-editor code follows WORDPRESS.md.
- Cheapest first: know (state file, rules block, map), grep then read a range, delegate by path (lean-gate delegate run), one script per multi-step job, limit every output, Claude agents last, a fresh session at the limit.
- Tests run on every change; reviews are a release gate (lean-gate review-scope). Record lessons with lean-gate lesson.
- The gate and the user's own rules outrank the guides. Never delete (archive). Confirm anything outward-facing.
EOF
fi
}
out=$(main)
[ -n "$out" ] && printf '%s\n' "$out"
mkdir -p "$state" 2>/dev/null && printf '%s\n' "${#out}" > "$state/start-chars" 2>/dev/null
exit 0
