# Self-test of the files of 5.0: requests, the `_lean/` settings, the project list and the move into the vault. Sourced by
# bin/lean-gate. Run alone with: lean-gate selftest files
# With a copy of a real vault: lean-gate selftest files --copy <folder holding vault/ and home/.claude/> --from <the real vault>
# Everything runs in temporary folders of its own; a copy that is given is copied again and never written to.

cmd_selftest_files() (
  case "${1:-}" in
    --copy)
      [ "$#" = 4 ] && [ "$3" = --from ] || die "selftest files: --copy <folder> --from <the real vault>"
      selftest_files_copy "$2" "$4" ;;
    '') selftest_files_made ;;
    *) die "selftest files: unknown option $1" ;;
  esac
)

# The commands on made-up files. Every command runs for real, the owner's ones too, against folders of this run alone.
selftest_files_made() {
  local tmp t d fail=0
  tmp=$(mktemp -d) || die "selftest files: no temp dir"
  trap "rm -rf '$tmp'" EXIT
  t=$(cd "$tmp" && { pwd -W 2>/dev/null || pwd; })
  # A run inside a vault would file into it: stop when a folder above holds _lean/.
  d=$t
  while [ "$d" != "$(dirname "$d")" ]; do
    [ ! -d "$d/_lean" ] || die "selftest files: the temporary folder lies inside a vault ($d): set TMPDIR elsewhere"
    d=$(dirname "$d")
  done
  export CLAUDE_PLUGIN_DATA="$t/data" CLAUDE_CODE_SESSION_ID=selftest-session
  unset LEAN_MEMORY LEAN_BOARD
  selftest_files_requests "$t"
  selftest_files_settings "$t"
  selftest_files_levels "$t"
  selftest_files_projects "$t"
  selftest_files_start "$t"
  selftest_files_move "$t"
  [ "$fail" != 0 ] || echo "selftest files: passed"
  return "$fail"
}

# An empty home of its own for one part.
selftest_files_home() {
  export HOME="$1" USERPROFILE="$1" CLAUDE_CONFIG_DIR="$1/.claude"
  mkdir -p "$1/.claude"
}

selftest_files_requests() {
  local v="$1/rv" id h out
  selftest_files_home "$1/rhome"
  mkdir -p "$v/.obsidian" "$v/proj"
  ask() { (cd "$v/proj" && core_text request add "$@" 2>/dev/null); }
  req() { (cd "$v/proj" && core_text request "$@" 2>&1); }
  seen() { req show "$1" | sed -n 's/^hash: //p'; }
  status_of() { sed -n 's/^status: //p' "$v/_lean/requests/$1.md"; }
  answer_of() { cat "$CLAUDE_CONFIG_DIR/lean-gate/pending/selftest-session.request-$1.txt" 2>/dev/null; }
  id=$(ask "Show the version" --why "a check" -- git --version)
  [ "$(status_of "$id")" = waiting ] && grep -q '^session: selftest-session' "$v/_lean/requests/$id.md" \
    || { echo "FAIL request add filed no waiting request: $id"; fail=1; }
  req list | grep -q "^waiting .*$id" || { echo "FAIL request list does not show $id"; fail=1; }
  h=$(seen "$id")
  req approve "$id" --seen 0000 > /dev/null && { echo "FAIL request approve took a wrong hash"; fail=1; }
  echo >> "$v/_lean/requests/$id.md"
  out=$(req approve "$id" --seen "$h") && { echo "FAIL request approve ran a request changed since it was read"; fail=1; }
  echo "$out" | grep -q 'changed since you read it' && [ "$(status_of "$id")" = waiting ] || { echo "FAIL approve of a changed request: $out"; fail=1; }
  out=$(req approve "$id" --seen "$(seen "$id")") || { echo "FAIL request approve: $out"; fail=1; }
  echo "$out" | grep -q '^git version' && [ "$(status_of "$id")" = approved ] && grep -q '^exit: 0' "$v/_lean/requests/$id.md" \
    || { echo "FAIL request approve did not run the command and keep its answer: $out"; fail=1; }
  answer_of "$id" | grep -q 'the owner approved' || { echo "FAIL no answer waits for the session that asked"; fail=1; }
  out=$(req approve "$id" --seen "$(seen "$id")") && { echo "FAIL a second approval ran"; fail=1; }
  echo "$out" | grep -q 'is approved already' || { echo "FAIL a second approval said: $out"; fail=1; }
  id=$(ask "Find a missing branch" -- git rev-parse --verify no-such-branch)
  req approve "$id" --seen "$(seen "$id")" > /dev/null && { echo "FAIL a failing command ended with exit 0"; fail=1; }
  [ "$(status_of "$id")" = failed ] && answer_of "$id" | grep -q 'the command failed' || { echo "FAIL a failing command left $(status_of "$id")"; fail=1; }
  id=$(ask "List the modes" -- lean-gate mode list)
  req approve "$id" --seen "$(seen "$id")" | grep -q '^Balanced ' || { echo "FAIL a lean-gate command of a request did not run"; fail=1; }
  id=$(ask "Read the status" -- git status)
  req decline "$id" --why "not yet" > /dev/null || { echo "FAIL request decline"; fail=1; }
  [ "$(status_of "$id")" = declined ] && grep -qx 'not yet' "$v/_lean/requests/$id.md" && answer_of "$id" | grep -q 'said no' \
    || { echo "FAIL a declined request: $(status_of "$id")"; fail=1; }
  req approve "$id" --seen "$(seen "$id")" > /dev/null && { echo "FAIL a declined request ran"; fail=1; }
  # a run that was cut off stays running: declining it ends it, once its time limit is over
  id=$(ask "Read the log" -- git log)
  sed -i.bak 's/^status: waiting/status: running/' "$v/_lean/requests/$id.md"
  req decline "$id" > /dev/null && { echo "FAIL a request that may still run was ended"; fail=1; }
  touch -t 202001010000 "$v/_lean/requests/$id.md"
  req decline "$id" > /dev/null; [ "$(status_of "$id")" = failed ] && answer_of "$id" | grep -q 'cut off' || { echo "FAIL a request whose run was cut off: $(status_of "$id")"; fail=1; }
  ask "Remove a folder" -- rm -rf x > /dev/null && { echo "FAIL a request for another program was filed"; fail=1; }
  req show ../x > /dev/null && { echo "FAIL request show took a path for an id"; fail=1; }
}

selftest_files_settings() {
  local v="$1/sv" cfg
  selftest_files_home "$1/shome"
  cfg="$CLAUDE_CONFIG_DIR/lean-gate.json"
  printf '{"mode":"block"}\n' > "$cfg"
  mkdir -p "$v/_lean" "$v/work"
  printf -- '---\ndefault_mode: Lean # mine\n---\n# How careful\n\nMy own words.\n' > "$v/_lean/careful.md"
  in_v() { (cd "$v" && cmd_core mode "$@" > /dev/null 2>&1) || { echo "FAIL mode $1 in a vault"; fail=1; }; }
  in_v use Quality --default
  grep -qx 'default_mode: Quality # mine' "$v/_lean/careful.md" && grep -qx 'My own words.' "$v/_lean/careful.md" \
    || { echo "FAIL mode use did not change its line of careful.md only: $(cat "$v/_lean/careful.md")"; fail=1; }
  in_v edit Quality review=outside
  grep -q '"review":"outside"' "$v/_lean/careful.md" || { echo "FAIL mode edit did not reach careful.md"; fail=1; }
  in_v use Balanced --path "$v/work"
  (cd "$v/work" && cmd_core mode show) | grep -q '^mode: Balanced ' || { echo "FAIL a folder's mode in careful.md does not apply"; fail=1; }
  in_v forget --path "$v/work"
  in_v reset Quality
  grep -q 'work' "$v/_lean/careful.md" && { echo "FAIL mode forget left the folder in careful.md"; fail=1; }
  [ "$(cat "$cfg")" = '{"mode":"block"}' ] || { echo "FAIL a mode command wrote lean-gate.json: $(cat "$cfg")"; fail=1; }
  printf -- '---\nmode: warn\n---\n' > "$v/_lean/guardrails.md"
  [ "$(cd "$v/work" && cmd_core rules show 2>&1 | head -n 1)" = "mode: warn" ] || { echo "FAIL guardrails.md was not read"; fail=1; }
  printf -- '---\nmode: loud\n---\n' > "$v/_lean/guardrails.md"
  [ "$(cd "$v/work" && cmd_core rules show 2>&1 | head -n 1)" = "mode: warn" ] || { echo "FAIL a broken line did not keep the last good value"; fail=1; }
  # A lean-good.json that is there but not JSON keeps its bytes: writing over it would drop every vault's last good values.
  printf 'not json\n' > "$CLAUDE_CONFIG_DIR/lean-gate/lean-good.json"
  printf -- '---\nmode: off\n---\n' > "$v/_lean/guardrails.md"
  [ "$(cd "$v/work" && cmd_core rules show 2>&1 | head -n 1)" = "mode: off" ] && [ "$(cat "$CLAUDE_CONFIG_DIR/lean-gate/lean-good.json")" = "not json" ] \
    || { echo "FAIL a lean-good.json that cannot be read was written over"; fail=1; }
}

# The owner's own level of a rule counts over a pack's, in `rules show` and in the git hook. insecure-code and no-em-dashes are
# warn by default; the made-up pack says Stop me for the long dash and Remind me for request input echoed back.
selftest_files_levels() {
  local v="$1/lv" p="$1/lv/app" c out
  selftest_files_home "$1/lhome"
  c=$CLAUDE_CONFIG_DIR
  mkdir -p "$v/_lean" "$p" "$c/lean-gate/rules/packs"
  printf -- '- No long dash [gate: no-em-dashes, block]\n- Escape what comes in [gate: insecure-code, warn]\n' > "$c/lean-gate/rules/packs/strict.md"
  printf 'lean-gate packs: strict\n' > "$p/AGENTS.md"
  printf 'a \xe2\x80\x94 b\n' > "$p/notes.txt"
  printf '<?php echo $_GET["x"];\n' > "$p/page.php"
  (cd "$p" && git init -q && git -c core.autocrlf=false add notes.txt page.php) || { echo "FAIL the levels test could not make a repo"; fail=1; return; }
  shown() { (cd "$p" && cmd_core rules show 2>&1); }
  hook() { (cd "$p" && cmd_core hook pre-commit 2>&1); }
  # With no level of the owner's own, the pack's Stop me is in force (so the next checks can fail).
  out=$(shown); echo "$out" | grep -qx 'no-em-dashes: block' || { echo "FAIL the made-up pack was not read: $out"; fail=1; }
  out=$(hook) && { echo "FAIL the hook passed a line the pack stops: $out"; fail=1; }
  # lean-gate.json: Off beats the pack's Stop me, Stop me beats its Remind me.
  printf '{"rules":{"no-em-dashes":"off","insecure-code":"block"}}\n' > "$c/lean-gate.json"
  out=$(shown)
  echo "$out" | grep -qx 'no-em-dashes: off' && echo "$out" | grep -qx 'insecure-code: block' \
    || { echo "FAIL rules show does not let the owner's levels win: $out"; fail=1; }
  out=$(hook) && { echo "FAIL the hook passed a line the owner's Stop me stops: $out"; fail=1; }
  echo "$out" | grep -q '^lean-gate block insecure-code:' && ! echo "$out" | grep -q 'no-em-dashes' \
    || { echo "FAIL the hook does not use the owner's levels: $out"; fail=1; }
  # _lean: Remind me beats the pack's Stop me.
  printf '{}\n' > "$c/lean-gate.json"
  printf -- '---\nrules.no-em-dashes: warn\n---\n' > "$v/_lean/guardrails.md"
  out=$(shown); echo "$out" | grep -q '^no-em-dashes:' && { echo "FAIL the pack's Stop me beat the owner's Remind me in _lean: $out"; fail=1; }
  out=$(hook) || { echo "FAIL the hook stopped a line the owner set to Remind me: $out"; fail=1; }
  echo "$out" | grep -q '^lean-gate warn no-em-dashes:' || { echo "FAIL the hook does not remind of the long dash: $out"; fail=1; }
}

selftest_files_projects() {
  local v="$1/pv" n="$1/pv/new-site"
  selftest_files_home "$1/phome"
  mkdir -p "$v/_lean" "$n"
  printf '# Projects\n\n| Project | Folder | Status |\n|---|---|---|\n| Shop | `shop/` | active |\n' > "$v/PROJECTS.md"
  listed() { (cd "$v" && cmd_core project list) | grep -q '/pv/new-site"'; }
  (cd "$v" && cmd_core project setup --path "$n" --mode Lean --packs none --yes > /dev/null) || { echo "FAIL project setup"; fail=1; }
  grep -q '| `new-site/` |' "$v/PROJECTS.md" && listed || { echo "FAIL project setup did not add the row: $(cat "$v/PROJECTS.md")"; fail=1; }
  (cd "$v" && cmd_core project unregister --path "$n" --yes > /dev/null) || { echo "FAIL project unregister"; fail=1; }
  grep -q '`new-site/` | retired ' "$v/PROJECTS.md" && ! listed || { echo "FAIL unregister left the folder registered"; fail=1; }
  (cd "$v" && cmd_core project setup --path "$n" --mode Lean --packs none --yes > /dev/null) || { echo "FAIL project setup of a retired folder"; fail=1; }
  [ "$(grep -c 'new-site/' "$v/PROJECTS.md")" = 1 ] && grep -q '| `shop/` | active |' "$v/PROJECTS.md" && listed \
    || { echo "FAIL a retired folder was not taken up again in its row: $(cat "$v/PROJECTS.md")"; fail=1; }
}

# A computer with no lean-gate settings: the move starts the vault, so Settings has its files.
selftest_files_start() {
  local v="$1/fv" h="$1/fhome" c out f
  selftest_files_home "$h"
  c=$CLAUDE_CONFIG_DIR
  mkdir -p "$v/.obsidian"
  out=$(cmd_core move-to-vault --path "$v" 2>&1) || { echo "FAIL the dry run of a start: $out"; fail=1; }
  echo "$out" | grep -q 'starts settings in this vault' && [ ! -e "$v/_lean" ] && [ ! -e "$c/lean-gate.json" ] \
    || { echo "FAIL the dry run of a start: $out"; fail=1; }
  out=$(cmd_core move-to-vault --path "$v" --apply 2>&1) || { echo "FAIL the start: $out"; fail=1; }
  for f in careful who-does-what guardrails general; do
    [ -f "$v/_lean/$f.md" ] || { echo "FAIL the start did not write _lean/$f.md"; fail=1; }
  done
  grep -q '"vault": ".*/fv"' "$c/lean-gate.json" || { echo "FAIL the start did not name the vault"; fail=1; }
  out=$(cd "$v" && cmd_core settings check 2>&1)
  echo "$out" | grep -q 'no problems' || { echo "FAIL settings check after a start: $out"; fail=1; }
  out=$(cmd_core move-to-vault --path "$v" --apply 2>&1)
  echo "$out" | grep -q 'nothing to move' || { echo "FAIL a second start wrote again: $out"; fail=1; }
  out=$(cmd_core move-to-vault --path "$v" --undo 2>&1) || { echo "FAIL undo of a start: $out"; fail=1; }
  [ ! -e "$v/_lean" ] && [ ! -e "$c/lean-gate.json" ] || { echo "FAIL undo of a start left files behind"; fail=1; }
}

# The move: a project whose main name changes, a WordPress plugin with its own rules, memory notes, apply, a second apply, undo
# and a move that stops half way.
selftest_files_move() {
  local v="$1/mv" n="$1/mv/NewName" w="$1/mv/plugin" h="$1/mhome" c out x
  selftest_files_home "$h"
  c=$CLAUDE_CONFIG_DIR
  mkdir -p "$n" "$w" "$v/extra" "$v/retired" "$c/lean-gate/rules"
  printf '# Rules\n\n- Keep notes short\n\n## For wordpress-plugin\n\n- Read the docs first [gate: docs-before-builder, off]\n- Check the standards [gate: phpcs-before-done, block]\n' > "$v/RULES.md"
  printf '# Projects\n\n| Project | Folder | Status |\n|---|---|---|\n| Shop | `NewName/` | active |\n| Plugin | `plugin/` | active |\n| Gone | `retired/` | retired |\n' > "$v/PROJECTS.md"
  printf -- '---\ntype: wordpress-plugin\n---\n# Plugin\n' > "$w/AGENTS.md"
  printf '{"mode":"block","default_mode":"Lean","rules":{"ponytail-active":"block","no-secrets-outward":"block","release-needs-review":"off"},"custom_rules":[{"id":"custom-ftp","tool":"Bash","match":"ftp","message":"no ftp","level":"block"}],"panel":true,"helpers":{"ponytail":false},"release_commands":["release.sh"]}\n' > "$c/lean-gate.json"
  printf '[{"name":"old-name","path":"%s"},{"name":"extra","path":"%s"},{"name":"retired","path":"%s"}]\n' "$n" "$v/extra" "$v/retired" > "$c/lean-projects.json"
  printf -- '- Say what was not checked [gate: no-open-items, block]\n' > "$c/lean-gate/rules/workspace.md"
  (cd "$n" && cmd_memory add "the shop uses stripe" --tag decision > /dev/null 2>&1)
  (cd "$n" && cmd_memory add "a note under the old name" --tag note --project old-name > /dev/null 2>&1)
  notes() {
    (cd "$n" && cmd_memory list 2>&1) | grep -q 'uses stripe' && (cd "$n" && cmd_memory recall 2>&1) | grep -q 'uses stripe' \
      && (cd "$n" && cmd_memory list --project old-name 2>&1) | grep -q 'under the old name'
  }
  level() { (cd "$1" && cmd_core rules show 2>&1) | sed -n "s/^$2: \([a-z]*\).*/\1/p"; }
  notes || { echo "FAIL the memory notes are not found before the move"; fail=1; }
  [ "$(level "$w" phpcs-before-done)" = block ] && [ "$(level "$n" ponytail-active)" = block ] || { echo "FAIL the rules are not read before the move"; fail=1; }
  cp -r "$v" "$1/mv-before"; cp -r "$h" "$1/mhome-before"
  same_home() { diff -r -x backups -x lean-good.json "$h" "$1" > /dev/null; }
  named() { (cd "$n" && cmd_core project list) | grep -q "{\"name\":\"$1\",\"path\":\"[^\"]*/mv/NewName\"}"; }
  named old-name || { echo "FAIL the project is not registered under its old name before the move"; fail=1; }

  out=$(cmd_core move-to-vault --path "$v" 2>&1) || { echo "FAIL the move's dry run: $out"; fail=1; }
  diff -r "$v" "$1/mv-before" > /dev/null && same_home "$1/mhome-before" || { echo "FAIL the dry run wrote"; fail=1; }
  echo "$out" | grep -q 'plugin) is registered from now on, because PROJECTS.md lists it' \
    && echo "$out" | grep -q 'rule phpcs-before-done in RULES.md: Stop me becomes Remind me' || { echo "FAIL the dry run does not name its changes: $out"; fail=1; }
  echo "$out" | grep -q 'old window settings are dropped' && echo "$out" | grep -q 'a link to that folder will point to an empty folder' \
    && ! echo "$out" | grep -q 'panel' || { echo "FAIL the dry run's words for the old settings or the emptied folder: $out"; fail=1; }

  out=$(cmd_core move-to-vault --path "$v" --apply 2>&1) || { echo "FAIL the move: $out"; fail=1; }
  [ ! -e "$c/lean-projects.json" ] && [ ! -e "$c/lean-gate/rules/workspace.md" ] && grep -q '"vault"' "$c/lean-gate.json" \
    || { echo "FAIL the old files are still in place, or the vault is not named"; fail=1; }
  grep -qx '## Moved from lean-gate' "$v/RULES.md" && grep -q 'no-open-items, warn\]' "$v/RULES.md" && grep -q 'phpcs-before-done, warn\]' "$v/RULES.md" \
    || { echo "FAIL RULES.md after the move: $(cat "$v/RULES.md")"; fail=1; }
  grep -q '"id":"custom-ftp".*"level":"block"' "$v/_lean/guardrails.md" || { echo "FAIL a rule of the owner's own lost its level"; fail=1; }
  grep -qx 'ponytail.level: off' "$v/_lean/general.md" && ! grep -q '^helpers' "$v/_lean/general.md" && ! grep -q '"helpers"' "$c/lean-gate.json" \
    || { echo "FAIL helpers.ponytail did not become ponytail.level: $(cat "$v/_lean/general.md" "$c/lean-gate.json")"; fail=1; }
  out=$(cd "$n" && cmd_core project list)
  for x in NewName extra plugin; do
    echo "$out" | grep -q "/mv/$x\"" || { echo "FAIL $x is not registered after the move: $out"; fail=1; }
  done
  echo "$out" | grep -q '/mv/retired"' && { echo "FAIL a retired row is registered"; fail=1; }
  named NewName && grep -q 'old-name' "$v/PROJECTS.md" || { echo "FAIL the main name did not change with the old one kept as an alias: $out"; fail=1; }
  # Per type: the plugin keeps its section's levels, the Shop no longer has them; Stop me on other rules is Remind me.
  [ "$(level "$w" docs-before-builder)" = off ] && [ -z "$(level "$w" phpcs-before-done)" ] && [ -z "$(level "$n" docs-before-builder)" ] \
    && [ -z "$(level "$n" ponytail-active)" ] || { echo "FAIL rule levels after the move: $(cd "$w" && cmd_core rules show 2>&1)"; fail=1; }
  [ -f "$v/_lean/notes/newname/notes.md" ] && notes || { echo "FAIL the memory notes are not found after the move"; fail=1; }

  out=$(cmd_core move-to-vault --path "$v" --apply 2>&1)
  echo "$out" | grep -q 'nothing to move' || { echo "FAIL a second apply moved again: $out"; fail=1; }
  out=$(cmd_core move-to-vault --path "$v" --undo 2>&1) || { echo "FAIL undo: $out"; fail=1; }
  diff -r "$v" "$1/mv-before" > /dev/null && same_home "$1/mhome-before" || { echo "FAIL undo did not give every byte back: $(diff -r "$v" "$1/mv-before"; diff -r -x backups -x lean-good.json "$h" "$1/mhome-before")"; fail=1; }
  notes || { echo "FAIL the memory notes are not found after undo"; fail=1; }

  # A file where the folder of the second notes must go stops the move after its first writes.
  mkdir -p "$v/_lean/notes"; : > "$v/_lean/notes/old-name"
  cp -r "$v" "$1/mv-half"
  out=$(cmd_core move-to-vault --path "$v" --apply 2>&1) && { echo "FAIL a move onto a broken folder passed"; fail=1; }
  echo "$out" | grep -q 'stopped half way' && ! cmp -s "$v/RULES.md" "$1/mv-half/RULES.md" || { echo "FAIL the move did not stop half way: $out"; fail=1; }
  out=$(cmd_core move-to-vault --path "$v" --undo 2>&1) || { echo "FAIL undo of a half move: $out"; fail=1; }
  diff -r "$v" "$1/mv-half" > /dev/null && same_home "$1/mhome-before" || { echo "FAIL undo of a half move left: $(diff -r "$v" "$1/mv-half"; diff -r -x backups -x lean-good.json "$h" "$1/mhome-before")"; fail=1; }
}

# The move on a second copy of a copy of the owner's vault: what is registered, what the settings and rules come to, a second
# apply and the undo, each compared with the state before. Prints the numbers and every difference.
selftest_files_copy() {
  local given from tmp t g
  [ -d "$1/vault" ] && [ -d "$1/home/.claude" ] || die "selftest files: $1 needs vault/ and home/.claude/"
  given=$1 from=$2
  tmp=$(mktemp -d) || die "selftest files: no temp dir"
  trap "rm -rf '$tmp'" EXIT
  t=$(cd "$tmp" && { pwd -W 2>/dev/null || pwd; })
  g=$(cd "$given" && { pwd -W 2>/dev/null || pwd; })
  node --input-type=module - "${LIB%/bin/lib}" "$g" "$from" "$t" <<'JS'
import * as fs from 'node:fs'
import * as path from 'node:path'
import { spawnSync } from 'node:child_process'
import { pathToFileURL } from 'node:url'

const [root, given, from, tmp] = process.argv.slice(2)
const slash = p => p.split('\\').join('/')
const join = (...parts) => slash(path.join(...parts))
const read = p => { try { return fs.readFileSync(p, 'utf8') } catch { return undefined } }
const list = d => { try { return fs.readdirSync(d) } catch { return [] } }
const work = join(tmp, 'work')
const real = slash(from).replace(/\/+$/, '')
// The second copy's vault carries the real one's folder name, so the project at its root keeps its name.
const home = path.basename(real)
const vault = join(work, home)
const claude = join(work, 'home', '.claude')
const probe = join(vault, 'probe-project')
const key = p => slash(p).toLowerCase().replace(/\/+$/, '')
const inside = (p, dir) => key(p) === key(dir) || key(p).startsWith(`${key(dir)}/`)

// ---- The second copy, its paths pointing at itself instead of the real vault.
fs.cpSync(given, work, { recursive: true })
if (home !== 'vault') fs.renameSync(join(work, 'vault'), vault)
const moved = s => (inside(s, real) ? vault + slash(s).slice(real.length) : s)
const deep = v => (typeof v === 'string' ? moved(v) : Array.isArray(v) ? v.map(deep) : v !== null && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, deep(x)])) : v)
const json = text => JSON.parse(text.charCodeAt(0) === 0xfeff ? text.slice(1) : text)
for (const name of ['lean-gate.json', 'lean-projects.json']) {
  const text = read(`${claude}/${name}`)
  if (text === undefined) continue
  const value = deep(json(text))
  if (name === 'lean-gate.json') delete value.vault
  fs.writeFileSync(`${claude}/${name}`, `${JSON.stringify(value, null, 2)}\n`)
}
const table = read(`${vault}/PROJECTS.md`)
if (table !== undefined) fs.writeFileSync(`${vault}/PROJECTS.md`, table.split(`${real}/`).join(`${vault}/`).split(`${real.split('/').join('\\')}\\`).join(`${vault}/`))
// A project folder inside the vault stands in for the real one; nothing is made outside the temporary folder.
for (const e of json(read(`${claude}/lean-projects.json`) ?? '[]')) if (typeof e?.path === 'string' && inside(e.path, vault)) fs.mkdirSync(e.path, { recursive: true })
fs.mkdirSync(probe, { recursive: true })
Object.assign(process.env, { HOME: join(work, 'home'), USERPROFILE: join(work, 'home'), CLAUDE_CONFIG_DIR: claude, CLAUDE_PLUGIN_DATA: join(tmp, 'data'), LEAN_MEMORY: join(tmp, 'mem') })

// ---- What lean-gate makes of the files, with the modules the gate and the commands use.
const load = (...parts) => import(pathToFileURL(join(root, ...parts)).href)
const V = await load('core', 'dist', 'vault.js')
const R = await load('core', 'dist', 'rules.js')
const H = await load('core', 'shell-helpers.mjs')
const { HARD_STOPS } = await load('core', 'dist', 'migrate-vault.js')
const io = { read: async f => read(f), list: async d => list(d) }
const levelsOf = o => Object.fromEntries(Object.entries(o !== null && typeof o === 'object' && !Array.isArray(o) ? o : {}).filter(([, l]) => R.isLevel(l)))
async function measure() {
  const found = H.findVault(probe)
  const global = json(read(`${claude}/lean-gate.json`) ?? '{}')
  const files = Object.fromEntries(Object.keys(V.LEAN_FILES).flatMap(n => { const text = found === undefined ? undefined : read(`${found}/${V.LEAN_DIR}/${n}`); return text === undefined ? [] : [[n, text]] }))
  const settings = V.withLean(global, V.leanSettings(files))
  const mode = R.isLevel(settings.mode) ? settings.mode : 'block'
  const { layers } = await R.loadLayers(io, { project: probe, claudeDir: claude, pluginRoot: root, vault: found })
  const custom = Array.isArray(settings.custom_rules) ? settings.custom_rules : []
  const known = id => R.RULES.includes(id) || custom.some(r => r?.id === id)
  const resolved = R.resolveLevels(R.tightenOnly({ ...R.DEFAULT_LEVELS, ...levelsOf(settings.rules) }, {}).levels, layers, known).levels
  const levels = Object.fromEntries(Object.entries(resolved).map(([id, l]) => [id, R.effectiveLevel(mode, l)]))
  const rules = layers.flatMap(l => l.rules.map(r => `${r.gate ?? '-'} ${r.level ?? '-'}${r.hard ? ' hard' : ''} ${r.text}`)).sort()
  return { found, mode, settings, levels, rules, registry: H.projectRegistry(probe).projects }
}

// Every file and folder under a folder but the move's own backups, with its bytes.
function tree(dir) {
  const out = new Map()
  const walk = rel => {
    for (const e of fs.readdirSync(join(dir, rel), { withFileTypes: true })) {
      const r = rel === '' ? e.name : `${rel}/${e.name}`
      if (r === 'home/.claude/lean-gate/backups') continue
      if (e.isDirectory()) { out.set(`${r}/`, ''); walk(r) } else out.set(r, fs.readFileSync(join(dir, r)).toString('base64'))
    }
  }
  walk('')
  return out
}
const differ = (a, b) => [
  ...[...b.keys()].filter(k => !a.has(k)).map(k => `new ${k}`),
  ...[...a.keys()].filter(k => !b.has(k)).map(k => `gone ${k}`),
  ...[...b.keys()].filter(k => a.has(k) && a.get(k) !== b.get(k)).map(k => `changed ${k}`),
]
const cli = args => spawnSync(process.execPath, [join(root, 'core', 'cli.mjs'), ...args], { cwd: probe, encoding: 'utf8', env: process.env, timeout: 100000 })

let failed = 0
const fail = message => { failed = 1; console.log(`FAIL ${message}`) }
const safe = s => (s === undefined ? '(none)' : R.secretKind(s) === undefined ? s : '(looks like a secret, not shown)')
const show = p => (inside(p, vault) ? `<vault>${slash(p).slice(vault.length)}` : p)

const before = await measure()
if (before.found !== undefined) throw new Error(`the temporary folder lies inside a vault (${before.found})`)
const start = tree(work)
const dry = cli(['move-to-vault', '--path', vault])
if (dry.status !== 0) fail(`dry run: ${dry.stderr || dry.stdout}`)
if (differ(start, tree(work)).length > 0) fail(`the dry run wrote: ${differ(start, tree(work)).join(', ')}`)
const apply = cli(['move-to-vault', '--path', vault, '--apply'])
if (apply.status !== 0) fail(`apply: ${apply.stderr || apply.stdout}`)
const after = await measure()
const written = differ(start, tree(work))
console.log(`apply: ${written.length} files and folders differ from the start`)
for (const line of written) console.log(`  ${line}`)

// What the dry run names as changes.
const said = dry.stdout.split('\n')
const named = pattern => said.flatMap(l => pattern.exec(l)?.[1] ?? [])
const demoted = new Set(named(/^ {2}rule (\S+) .*: Stop me becomes Remind me$/))
const goneRules = new Set(named(/^ {2}the rule (\S+) is gone/))
const dropped = new Set(named(/^ {2}"([a-z_]+)" is dropped/))
const empty = new Set(named(/^ {2}([a-z_]+) is empty in lean-gate\.json/))
const unregistered = named(/^ {2}.* \((.*)\) is no longer registered/).map(key)
const gained = named(/^ {2}.* \((.*)\) is registered from now on/).map(key)
const vaultNamed = said.some(l => l.startsWith('  lean-gate.json names this vault'))

console.log(`registered projects: ${before.registry.length} before, ${after.registry.length} after`)
for (const b of before.registry) {
  const a = after.registry.find(x => key(x.path) === key(b.path))
  if (a === undefined) {
    console.log(`  not registered any more: ${b.name} (${show(b.path)})${unregistered.includes(key(b.path)) ? ' [named]' : ' [NOT NAMED]'}`)
    if (!unregistered.includes(key(b.path))) fail(`${show(b.path)} is lost and the dry run does not say so`)
    continue
  }
  const has = [a.name, ...a.aliases].map(n => n.toLowerCase())
  const lost = [b.name, ...b.aliases].filter(n => !has.includes(n.toLowerCase()))
  if (lost.length > 0) fail(`names of ${show(b.path)} are lost: ${lost.join(', ')}`)
  const had = [b.name, ...b.aliases].map(n => n.toLowerCase())
  const extra = [a.name, ...a.aliases].filter(n => !had.includes(n.toLowerCase()))
  if (a.name !== b.name || extra.length > 0) console.log(`  ${show(b.path)}: name ${b.name}${a.name === b.name ? '' : ` -> ${a.name}`}${extra.length > 0 ? `, also known as ${extra.join(', ')} now` : ''}`)
}
for (const a of after.registry.filter(x => !before.registry.some(b => key(b.path) === key(x.path)))) {
  console.log(`  registered from now on: ${a.name} (${show(a.path)})${gained.includes(key(a.path)) ? ' [named]' : ' [NOT NAMED]'}`)
  if (!gained.includes(key(a.path))) fail(`${show(a.path)} is new and the dry run does not say so`)
}

// Settings, value by value.
const flat = (v, at = '', out = {}) => {
  if (v !== null && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).length > 0) for (const [k, x] of Object.entries(v)) flat(x, at === '' ? k : `${at}.${k}`, out)
  else out[at] = JSON.stringify(v)
  return out
}
const old = flat(before.settings)
const now = flat(after.settings)
const explains = (k, was, is) => {
  const rule = /^(?:modes\.[^.]+\.)?rules\.(.+)$/.exec(k)?.[1]
  if (rule !== undefined && goneRules.has(rule)) return is === undefined
  if (rule !== undefined && demoted.has(rule)) return was === '"block"' && is === '"warn"'
  if (dropped.has(k)) return is === undefined
  if (empty.has(k)) return is === undefined && (was === '""' || was === '{}')
  return k === 'vault' && was === undefined && vaultNamed
}
const changed = [...new Set([...Object.keys(old), ...Object.keys(now)])].sort().filter(k => old[k] !== now[k])
console.log(`effective settings: ${Object.keys(old).length} values before, ${Object.keys(now).length} after, ${changed.length} differ; master level ${before.mode} -> ${after.mode}`)
for (const k of changed) {
  console.log(`  ${k}: ${safe(old[k])} -> ${safe(now[k])}${explains(k, old[k], now[k]) ? ' [named]' : ' [NOT NAMED]'}`)
  if (!explains(k, old[k], now[k])) fail(`${k} changed and the dry run does not say so`)
}

const ids = [...new Set([...Object.keys(before.levels), ...Object.keys(after.levels)])].sort()
const shifted = ids.filter(id => before.levels[id] !== after.levels[id])
console.log(`rule levels in force: ${ids.length} rules, ${shifted.length} differ`)
for (const id of shifted) {
  const ok = goneRules.has(id) ? after.levels[id] === undefined : demoted.has(id) && before.levels[id] === 'block' && after.levels[id] === 'warn'
  console.log(`  ${id}: ${before.levels[id] ?? '(none)'} -> ${after.levels[id] ?? '(none)'}${ok ? ' [named]' : ' [NOT NAMED]'}`)
  if (!ok) fail(`the level of ${id} changed and the dry run does not say so`)
}
// Contract section 6: only the hard stops block unless the owner asks. A layer (a pack, a RULES.md) can still raise a rule.
const still = [...demoted].filter(id => after.levels[id] === 'block').sort()
const others = ids.filter(id => after.levels[id] === 'block' && !HARD_STOPS.includes(id))
console.log(`said to become Remind me but still Stop me in force (a rule layer raises it): ${still.join(', ') || 'none'}`)
console.log(`Stop me in force after the move without being a hard stop: ${others.join(', ') || 'none'}`)

const count = rows => rows.reduce((m, r) => m.set(r, (m.get(r) ?? 0) + 1), new Map())
const only = (a, b) => { const other = count(b); return a.filter(r => { const n = other.get(r) ?? 0; other.set(r, n - 1); return n <= 0 }) }
const lostLines = only(before.rules, after.rules)
const newLines = only(after.rules, before.rules)
console.log(`rule lines in force: ${before.rules.length} before, ${after.rules.length} after, ${lostLines.length} gone, ${newLines.length} new; RULES.md ${start.get(`${home}/RULES.md`) === tree(work).get(`${home}/RULES.md`) ? 'unchanged' : 'changed'}`)
for (const line of lostLines) { console.log(`  gone: ${safe(line)}`); fail('a rule line is gone') }
for (const line of newLines) console.log(`  new: ${safe(line)}`)

const listed = cli(['project', 'list'])
if (listed.status !== 0 || json(listed.stdout).length !== after.registry.length) fail(`project list: ${listed.stderr || listed.stdout.slice(0, 200)}`)

const applied = tree(work)
const again = cli(['move-to-vault', '--path', vault, '--apply'])
const second = differ(applied, tree(work))
console.log(`second apply: ${again.stdout.includes('nothing to move') ? 'nothing to move' : 'MOVED AGAIN'}, ${second.length} differences`)
if (again.status !== 0 || !again.stdout.includes('nothing to move') || second.length > 0) fail(`second apply: ${again.stderr || again.stdout} ${second.join(', ')}`)

const undo = cli(['move-to-vault', '--path', vault, '--undo'])
if (undo.status !== 0) fail(`undo: ${undo.stderr || undo.stdout}`)
const left = differ(start, tree(work))
console.log(`undo: ${start.size} files and folders compared byte for byte, ${left.length} differ`)
for (const line of left) console.log(`  ${line}`)
if (left.length > 0) fail('undo did not give every byte back')
console.log(failed === 0 ? 'selftest files (copy): passed' : 'selftest files (copy): FAILED')
process.exitCode = failed
JS
}
