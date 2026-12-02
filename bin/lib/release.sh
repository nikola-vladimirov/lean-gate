# Releases (D19 to D23, D41 to D48). Sourced by bin/lean-gate.
#   lean-gate release [<target>] [--version <v>] [--go <step>] [--with a11y,wporg] [--ack <step>]
#   lean-gate release plan|targets|requires|version|changelog|findings|deps|review-plan ...   (core/release-cli.mjs)
#   lean-gate checks fast|deep [files...]
# The walk prints the plan, checks the requirements and the version, then runs each step in order. Local and staging steps
# run; it stops before every production outward step and says what it will do (D22): run it again with --go <step> after
# the owner's yes. Every step is a check or is safe to repeat, so a rerun walks the done steps again quickly.

rel_node() { node "$(cd "$(dirname "$0")/.." && pwd)/core/cli.mjs" "$@"; }

# Exit 0 when version $1 is newer than $2 (semver order, as core/release.ts compares).
rel_newer() {
  node --input-type=module -e 'const [a, b, root] = process.argv.slice(1); const { pathToFileURL } = await import("node:url"); const R = await import(pathToFileURL(root + "/core/dist/release.js").href); process.exit(R.compareVersions(a, b) > 0 ? 0 : 1)' \
    "$1" "$2" "$(cd "$(dirname "$0")/.." && { pwd -W 2>/dev/null || pwd; })"
}

# Public or private decides where the findings file lives (D61): no remote counts as private, an unknown answer as public.
rel_public() {
  local p
  [ -n "$(git remote 2>/dev/null)" ] || { echo 0; return; }
  p=$(gh repo view --json isPrivate -q .isPrivate 2>/dev/null)
  [ "$p" = true ] && echo 0 || echo 1
}

# The release's base: the newest tag that is not this release's own (a rerun after the tag step must not review nothing).
rel_last() { git describe --tags --abbrev=0 --exclude "v$1" HEAD 2>/dev/null; }
# That tag as a commit id: a cloned repo's tag named like an option (--output=<path>) must never reach git diff as one.
rel_base() { local t; t=$(rel_last "$1") || return 1; git rev-parse --verify -q "refs/tags/$t^{commit}"; }

# The files changed since the base (the review-scope list), one per line, without the findings files; nothing before a tag.
rel_changed() {
  local base
  base=$(rel_base "$1") || return 0
  { git diff --name-only "$base" --; git ls-files --others --exclude-standard; } | sort -u | grep -v '^docs/reviews/' | while IFS= read -r f; do [ -f "$f" ] && printf '%s\n' "$f"; done
}

# Outward steps that ran, one "folder, target, version, step" line each (D22): a rerun with --go for a later step walks past
# them instead of stopping before them again.
rel_done_file() { printf '%s/release-steps.tsv\n' "$(data_dir)"; }
rel_done() { [ -f "$(rel_done_file)" ] && grep -qxF "$(printf '%s\t%s\t%s\t%s' "$@")" "$(rel_done_file)"; }
rel_mark_done() { mkdir -p "$(dirname "$(rel_done_file)")" && printf '%s\t%s\t%s\t%s\n' "$@" >> "$(rel_done_file)"; }

rel_packs() { sed -n 's/^[-*]\{0,1\}[[:space:]]*lean-gate packs:[[:space:]]*//p' AGENTS.md 2>/dev/null | tr ',' ' ' | tr -s ' ' '\n' | tr 'A-Z' 'a-z'; }

# A custom step's command from the global file (D20); empty when none.
rel_custom() { node -e 'try{const j=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8"));const c=(j.release_commands||{})[process.argv[2]];if(typeof c==="string")process.stdout.write(c)}catch(e){}' "${CLAUDE_CONFIG_DIR:-$HOME/.claude}/lean-gate.json" "$1"; }

# What an outward step will do, shown before the owner is asked (D22).
rel_describe() {
  local step="$1" v="$2" cmd
  case "$step" in
    push) echo "git push origin HEAD, then git push origin v$v" ;;
    github-release) echo "gh release create v$v --title v$v with the changelog section as notes$(case "$v" in *-*) echo ', marked pre-release' ;; esac)" ;;
    *) cmd=$(rel_custom "$step"); echo "run release_commands.$step: ${cmd:-<none set>}" ;;
  esac
}

# Runs one step; non-zero stops the walk.
rel_step() {
  local step="$1" v="$2" target="$3" ack="$4" files pub out cmd n
  case "$step" in
    bump)
      rel_node release version --want "$v" || { echo "bump: every version file must name $v"; return 1; }
      last=$(rel_last "$v")
      # The base leaves out this release's own tag, so a rerun after the tag step compares with the previous release.
      if [ -n "$last" ] && ! rel_newer "$v" "${last#v}"; then
        echo "bump: $v is not newer than the last tag $last"; return 1
      fi ;;
    changelog) rel_node release changelog "$v" ;;
    checks)
      files=$(rel_changed "$v")
      [ -n "$files" ] || { echo "checks: no files changed since the last tag"; return 0; }
      # shellcheck disable=SC2086
      printf '%s\n' "$files" | tr '\n' '\0' | xargs -0 node "$(cd "$(dirname "$0")/.." && pwd)/core/cli.mjs" checks deep ;;
    review)
      cmd_review_scope 2>/dev/null | head -n 1
      echo "Changed since $(rel_last "$v"): $(rel_changed "$v" | grep -c .) file(s)"
      files=$(mktemp); rel_changed "$v" > "$files"
      rel_node release review-plan --files "$files" --outside "$(node "$(cd "$(dirname "$0")/.." && pwd)/core/cli.mjs" scan chain review 2>/dev/null | tr '\n' ',' | sed 's/,$//')"
      rm -f "$files"
      pub=$(rel_public)
      out=$(rel_node release findings "$v" --public "$pub" 2>&1); n=$?
      if printf '%s\n' "$out" | grep -q '^findings: no file'; then
        rel_node release findings "$v" --init --public "$pub"
        echo "review: review the changed files as planned above, record each finding in that file (fixed with its failing test, or skipped with a reason), then run the release again"
        return 1
      fi
      printf '%s\n' "$out"; return $n ;;
    audit-security|audit-perf)
      rel_packs | grep -qx wordpress || { echo "$step: skipped, no matching pack (D48: this scan is the wordpress pack's)"; return 0; }
      files=$(rel_changed "$v" | grep -E '\.(php|js)$')
      [ -n "$files" ] || { echo "$step: no PHP or JS changed since the last tag"; return 0; }
      # shellcheck disable=SC2086
      out=$(printf '%s\n' "$files" | tr '\n' '\0' | xargs -0 bash "$0" audit "${step#audit-}" 2>&1)
      printf '%s\n' "$out" | tail -n 30
      n=$(printf '%s\n' "$out" | grep -cE '^[^ ]+:[0-9]+:')
      if [ "$n" -gt 0 ] && [ "$ack" != "$step" ]; then
        echo "$step: $n finding(s): record each in the findings file (fixed with its failing test, or skipped with a reason), then rerun with --ack $step"
        return 1
      fi ;;
    audit-deps) rel_node release deps ;;
    audit-wporg) bash "$0" audit wporg . ;;
    tag)
      if git rev-parse -q --verify "refs/tags/v$v" > /dev/null; then
        [ "$(git rev-parse "v$v^{commit}")" = "$(git rev-parse HEAD)" ] || { echo "tag: v$v exists on another commit"; return 1; }
        echo "tag: v$v already on HEAD"
      else git tag -a "v$v" -m "v$v" && echo "tag: v$v made"; fi ;;
    push) git push origin HEAD && git push origin "v$v" ;;
    github-release)
      out=$(mktemp); rel_node release changelog "$v" --notes > "$out" || { rm -f "$out"; return 1; }
      case "$v" in *-*) gh release create "v$v" --title "v$v" --notes-file "$out" --prerelease ;; *) gh release create "v$v" --title "v$v" --notes-file "$out" ;; esac
      n=$?; rm -f "$out"; return $n ;;
    *)
      cmd=$(rel_custom "$step")
      [ -n "$cmd" ] || { echo "$step: no command: add release_commands.$step to ~/.claude/lean-gate.json"; return 1; }
      LG_VERSION="$v" LG_TARGET="$target" bash -c "$cmd" ;;
  esac
}

cmd_release() {
  case "${1:-}" in plan|targets|requires|version|changelog|findings|deps|review-plan) rel_node release "$@"; return ;; esac
  command -v node > /dev/null 2>&1 || die "release: node is needed"
  local target="" v="" go="" with="" ack="" rows i=0 total step outward asks staging cmd here
  while [ $# -gt 0 ]; do
    case "$1" in
      --version) v="${2#v}"; shift ;;
      --go) go="$2"; shift ;;
      --with) with="$2"; shift ;;
      --ack) ack="$2"; shift ;;
      -*) die "release: unknown option $1" ;;
      *) target="$1" ;;
    esac
    shift
  done
  cd "$(git rev-parse --show-toplevel 2>/dev/null || pwd)" || return 1
  rel_node release plan $target ${with:+--with "$with"} || return 1
  [ -n "$target" ] || target=$(rel_node release targets | head -n 1)
  rows=$(rel_node release plan "$target" --tsv ${with:+--with "$with"}) || return 1
  rel_node release requires "$target" || { echo "release: stopped, a required project version is not met (D21)"; return 1; }
  # The release version: --version, else the one every version file names (the bump step checks they agree).
  [ -n "$v" ] || v=$(rel_node release version | awk 'NR == 1 { print $2 }')
  [ -n "$v" ] || die "release: no version (give --version <v>)"
  # The version can come from the repo's files and names the tag and the findings file: a version, never a path.
  case "$v" in [0-9]*) ;; *) die "release: $v is not a release version (like 1.2.3 or 1.2.3-beta.1)" ;; esac
  case "$v" in *[!0-9A-Za-z.+-]*|*..*) die "release: $v is not a release version (like 1.2.3 or 1.2.3-beta.1)" ;; esac
  here=$(pwd)
  total=$(printf '%s\n' "$rows" | grep -c .)
  while IFS='	' read -r step outward asks staging cmd; do
    [ -n "$step" ] || continue
    i=$((i + 1))
    if [ "$asks" = 1 ] && [ "$go" != "$step" ] && rel_done "$here" "$target" "$v" "$step"; then
      echo "== step $i/$total: $step (done in an earlier walk after the owner's yes, skipped)"
      continue
    fi
    if [ "$asks" = 1 ] && [ "$go" != "$step" ]; then
      echo "release: stopped before step $i/$total, $step (production, outward): it will $(rel_describe "$step" "$v")."
      echo "Ask the owner. On a yes: lean-gate release $target --version $v --go $step"
      return 0
    fi
    echo "== step $i/$total: $step$([ "$staging" = 1 ] && echo ' (staging)')"
    rel_step "$step" "$v" "$target" "$ack" || { echo "release: stopped at $step"; return 1; }
    [ "$asks" = 1 ] && rel_mark_done "$here" "$target" "$v" "$step"
    [ "$go" = "$step" ] && go=""
  done <<EOF
$rows
EOF
  echo "release: $target $v done"
}

cmd_checks() {
  command -v node > /dev/null 2>&1 || { echo "lean-gate: node not found, checks skipped" >&2; return 0; }
  node "$(cd "$(dirname "$0")/.." && pwd)/core/cli.mjs" checks "$@"
}
