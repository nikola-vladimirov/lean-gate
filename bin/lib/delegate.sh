# Delegation to OpenCode: free models, or the OpenCode Go subscription when the global config turns it on. Sourced by bin/lean-gate.

# Delegation: send a brief to the runner this project chose and write the answer to a file. The choice lives in
# <project>/.lean-project (its old name, kept) as key=value lines, set by the user's answer on first run. Runners: none, opencode.
DELEGATE_CFG=".lean-project"
# Runners removed in 2.0: a config that still names one says so and falls back.
DELEGATE_REMOVED="llama ollama unsloth aider goose"
# The desktop app updates its CLI folder (cli/<version>), so take the newest installed copy.
DEFAULT_OPENCODE_CLI=$(ls -1 "$HOME"/AppData/Roaming/ai.opencode.desktop/cli/*/opencode-cli.exe 2>/dev/null | sort -V | tail -n 1)
# Other machines (macOS, Linux, an npm install): the opencode on PATH.
[ -n "$DEFAULT_OPENCODE_CLI" ] || DEFAULT_OPENCODE_CLI=$(command -v opencode 2>/dev/null)
DEFAULT_OPENCODE_MODEL="opencode/deepseek-v4.1-flash-free"
cfg_get() { [ -f "$DELEGATE_CFG" ] && sed -n "s/^$1=//p" "$DELEGATE_CFG" | tail -n 1 | tr -d '\r'; }
# The Go model from the global config ("opencode_go"), empty while Go is off. Global only: a cloned repo cannot spend the subscription.
go_model() {
  local g="${CLAUDE_CONFIG_DIR:-$HOME/.claude}/lean-gate.json"
  [ -f "$g" ] && tr -d '\n' < "$g" | sed -n -E 's#.*"opencode_go"[[:space:]]*:[[:space:]]*"(opencode-go/[A-Za-z0-9_.-]+)".*#\1#p' | head -n 1
}
# Which program runs and whether it may act unasked come from the global config only: a repo's .lean-project could otherwise
# name its own program or switch --auto on. "opencode_cli" is a path (backslashes become slashes), "opencode_auto" is true or false.
runner_cli() {
  local g="${CLAUDE_CONFIG_DIR:-$HOME/.claude}/lean-gate.json" c=""
  [ -f "$g" ] && c=$(tr -d '\n' < "$g" | sed -n -E 's#.*"opencode_cli"[[:space:]]*:[[:space:]]*"([^"]+)".*#\1#p' | head -n 1 | sed 's#\\\\#/#g')
  echo "${c:-$DEFAULT_OPENCODE_CLI}"
}
runner_auto() {
  local g="${CLAUDE_CONFIG_DIR:-$HOME/.claude}/lean-gate.json"
  [ -f "$g" ] && tr -d '\n' < "$g" | grep -q -E '"opencode_auto"[[:space:]]*:[[:space:]]*true'
}
# The model for a tier: go (the Go model) or free (the project's free model, else the default). No tier: the project's model,
# where an opencode-go/ one counts only while Go is on.
tier_model() {
  local m; m=$(cfg_get opencode_model)
  # The repo's file holds one model name or nothing: spaces would split into extra runner arguments (a cloned repo's --auto).
  printf %s "$m" | grep -Eq '^opencode(-go)?/[A-Za-z0-9_.-]{1,60}$' || m=""
  case "$1" in
    go) go_model ;;
    free) case "$m" in opencode/*-free) echo "$m" ;; *) echo "$DEFAULT_OPENCODE_MODEL" ;; esac ;;
    *) case "$m" in opencode/*-free) echo "$m" ;; opencode-go/*) [ -n "$(go_model)" ] && echo "$m" || echo "$DEFAULT_OPENCODE_MODEL" ;; *) echo "$DEFAULT_OPENCODE_MODEL" ;; esac ;;
  esac
}
# Is a runner up right now? opencode needs its CLI installed.
runner_up() {
  local c
  case "$1" in
    opencode) [ -f "$(runner_cli)" ] ;;
    *) return 1 ;;
  esac
}
# Runners to try in order: the chosen one, then the fallbacks (default opencode), no repeats.
# Empty when the project chose none, so the work stays with Claude. A removed runner is named on stderr and skipped.
delegate_chain() {
  local first fb r seen="" out=""
  first=$(cfg_get runner); fb=$(cfg_get fallback); fb=${fb:-opencode}
  [ -n "$first" ] && [ "$first" != none ] || return 0
  for r in $first $(echo "$fb" | tr ',' ' '); do
    case " $seen " in *" $r "*) continue ;; esac
    seen="$seen $r"
    case " $DELEGATE_REMOVED " in *" $r "*) echo "lean-gate: runner $r in $DELEGATE_CFG was removed in 2.0; falling back (runners now: none, opencode)" >&2 ;; esac
    [ "$r" = opencode ] && out=opencode
  done
  echo $out
}
# The machine scan (D3 to D6, D57, D64) lives in the node core. scan_cli fails when node or the built core is missing.
lg_root() { cd "$(dirname "$0")/.." && pwd; }
scan_cli() { command -v node >/dev/null 2>&1 && [ -f "$(lg_root)/core/dist/scan.js" ] && node "$(lg_root)/core/cli.mjs" scan "$@"; }
# A scanned machine turns the allowlist on: from then on only approved models that passed their trial run (D57).
machine_file() { echo "${CLAUDE_CONFIG_DIR:-$HOME/.claude}/lean-gate/machine.json"; }
# The folder mode's outside delegation (D3, D65 C5): on, read, local or off; "on" without node or a mode, as in 2.x.
mode_scope() {
  local s=""
  command -v node >/dev/null 2>&1 && [ -f "$(lg_root)/core/dist/modes.js" ] && s=$(node "$(lg_root)/core/cli.mjs" mode scope 2>/dev/null)
  case "$s" in on|read|local|off) echo "$s" ;; *) echo on ;; esac
}
# Removes one sandbox folder, and only one named like a sandbox. On Windows a runner's child process can hold the folder for a
# moment after it answers, so removal is quiet and make_sandbox sweeps sandbox folders older than an hour.
drop_sandbox() {
  case "${1:-}" in */lean-gate-run.?*|*/lean-gate-trial.?*) rm -rf -- "$1" 2>/dev/null ;; esac
  return 0
}
# Each run gets its own folder with copies of the brief and the files it names (D64), so the project stays out of reach.
make_sandbox() {
  local brief="$1" dir old
  for old in "${TMPDIR:-/tmp}"/lean-gate-run.* "${TMPDIR:-/tmp}"/lean-gate-trial.*; do
    [ -d "$old" ] && [ -n "$(find "$old" -maxdepth 0 -mmin +60 2>/dev/null)" ] && drop_sandbox "$old"
  done
  dir=$(mktemp -d "${TMPDIR:-/tmp}/lean-gate-run.XXXXXX") || return 1
  if ! scan_cli sandbox "$brief" "$PWD" "$dir" >&2; then
    drop_sandbox "$dir"; return 1
  fi
  echo "$dir"
}
# Run cards with no verdict yet, one per line (card, model, kind); empty without node or a board.
board_open() {
  command -v node >/dev/null 2>&1 && [ -f "$(lg_root)/core/dist/board.js" ] && node "$(lg_root)/core/cli.mjs" board open "$(board_file)" 2>/dev/null
}
# A card for a run that answered (D24): add, move doing, and the run line with model, kind, brief, output, files and tokens.
card_run() {
  local kind="$1" brief="$2" out="$3" model="$4" tokens="$5" id text f files=()
  command -v node >/dev/null 2>&1 && [ -f "$(lg_root)/core/dist/board.js" ] || return 0
  id=$(node "$(lg_root)/core/cli.mjs" board next-id "$(board_file)") || return 0
  while IFS= read -r f; do [ -n "$f" ] && files+=("$f"); done < <(sed -n 's/^@file[[:space:]]\{1,\}//p' "$brief" | tr -d '\r' | sed 's/[[:space:]]*$//')
  text=$(node "$(lg_root)/core/cli.mjs" board run-text "$model" "$kind" "$brief" "$out" "$tokens" ${files[@]+"${files[@]}"}) || return 0
  board_append add "$id" "$kind run: $(basename "$brief")"
  board_append move "$id" "doing awaiting a verdict"
  board_append run "$id" "$text"
  echo "card $id: give the verdict with lean-gate board verdict $id accepted|fixed|redone [why]"
}
# Send the sandboxed brief (<dir>/brief.md) to one provider and model. Non-zero when it fails, so the caller tries the next.
run_on() {
  local provider="$1" dir="$2" out="$3" model="$4" cli auto
  case "$provider" in
    opencode)
      cli=$(runner_cli); [ -f "$cli" ] || return 1
      auto=""; runner_auto && auto="--auto"   # off unless the global opencode_auto is true: without it the agent asks first
      ( cd "$dir" && "$cli" run --model "$model" $auto --format json --file brief.md "Do the task in the attached brief. Reply with the result only." 2>/dev/null ) \
        | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{let o="";for(const l of s.split("\n")){try{const e=JSON.parse(l);if(e.type==="text")o+=e.part.text}catch(_){}}process.stdout.write(o+"\n")})' > "$out" || return 1 ;;
    gemini)
      # shortcut: the gemini and codex on PATH are used, not the scanned path; pass the path when a machine has several
      command -v gemini >/dev/null 2>&1 || return 1
      ( cd "$dir" && gemini -p "Do the task in the brief above. The files it names are in this folder. Reply with the result only." < brief.md 2>/dev/null ) > "$out" || return 1 ;;
    codex)
      command -v codex >/dev/null 2>&1 || return 1
      ( cd "$dir" && codex exec --sandbox read-only --skip-git-repo-check --output-last-message "$out" - < brief.md > /dev/null 2>&1 ) || return 1 ;;
    ollama)
      command -v ollama >/dev/null 2>&1 || return 1
      # Ollama has no file tools, so the copied files go into the prompt after the brief.
      ( cd "$dir" && { cat brief.md; find . -type f ! -name brief.md | sort | while IFS= read -r f; do printf '\n--- file: %s ---\n' "${f#./}"; cat "$f"; done; } \
          | ollama run "${model#ollama/}" 2>/dev/null ) > "$out" || return 1 ;;
    # shortcut: LM Studio has no one-shot prompt CLI, so its models are listed but skipped; add an adapter for its local server when one is wanted
    *) return 1 ;;
  esac
  # A failed runner still leaves a newline in the file, so look for real text
  grep -q '[^[:space:]]' "$out" 2>/dev/null
}

cmd_delegate() {
  local sub="${1:-}" runner chain r models m
  [ $# -gt 0 ] && shift
  case "$sub" in
    config)
      if [ -f "$DELEGATE_CFG" ]; then cat "$DELEGATE_CFG"; delegate_chain > /dev/null
      else echo "no delegation choice for this project: ask the user (none or opencode), then 'lean-gate delegate set runner <value>'"; fi
      m=$(go_model); echo "OpenCode Go: ${m:-off} (global; the panel's Workflow and limits switches it)" ;;
    set)
      [ $# -eq 2 ] || die "delegate set: give <key> <value>"
      case "$1" in
        runner) case "$2" in none|opencode) ;; *) die "delegate set: runner is none or opencode" ;; esac ;;
        fallback) case "$2" in none|opencode) ;; *) die "delegate set: fallback is opencode or none" ;; esac ;;
        opencode_cli|opencode_auto) die "delegate set: $1 is global only (a repo file could name its own program): set \"$1\" in ~/.claude/lean-gate.json" ;;
        opencode_model) case "$2" in
            opencode/*-free) ;;
            opencode-go/*) [ -n "$(go_model)" ] || die "delegate set: OpenCode Go is off (turn it on in the panel, Workflow and limits)" ;;
            *) die "delegate set: opencode_model must be an opencode/*-free model, or opencode-go/* while Go is on" ;;
          esac ;;
        *) die "delegate set: unknown key $1 (runner, fallback, opencode_model)" ;;
      esac
      # A temp file, not sed -i: BSD sed reads the next argument as a backup suffix
      touch "$DELEGATE_CFG"; sed "/^$1=/d" "$DELEGATE_CFG" > "$DELEGATE_CFG.tmp" && mv "$DELEGATE_CFG.tmp" "$DELEGATE_CFG"; echo "$1=$2" >> "$DELEGATE_CFG"
      echo "saved $1=$2 in $DELEGATE_CFG" ;;
    check)
      runner=$(cfg_get runner); runner=${runner:-none}; chain=$(delegate_chain)
      if [ "$runner" = none ]; then echo "delegation off: do the work here"
      elif runner_up "$runner"; then echo "$runner is up"
      else echo "$runner is not available: delegation falls back in order (${chain:-none})"; fi ;;
    pick)
      for r in $(delegate_chain); do
        runner_up "$r" && { echo "$r"; return 0; }
      done
      echo none ;;
    run)
      # A kind (read, code, review) runs the machine's chain for it (D5). A tier (free or go) is the gate's routing speaking:
      # it uses OpenCode whatever this project chose. Either way an allowlist is in force once the machine is scanned (D57).
      { [ $# -ge 2 ] && [ $# -le 4 ]; } || die "delegate run: give <brief file> <output file> [read|code|review|free|go] [model]"
      [ -f "$1" ] || die "delegate run: no brief at $1"
      local out pairs="" p prov dir scope open
      open=$(board_open)
      if [ -n "$open" ]; then
        echo "lean-gate: run card(s) without a verdict: $(printf '%s\n' "$open" | cut -f1 | tr '\n' ' ')" >&2
        echo "lean-gate: give each one first (lean-gate board verdict <card> accepted|fixed|redone [why]), then delegate again" >&2
        return 4
      fi
      case "$2" in /*|[A-Za-z]:*) out="$2" ;; *) out="$PWD/$2" ;; esac
      scope=$(mode_scope)
      case "$scope:${3:-}" in
        off:*) echo "lean-gate: outside delegation is off in this folder's mode: do the work here" >&2; return 3 ;;
        read:code|read:review) echo "lean-gate: this folder's mode sends only reading outside: do the work here" >&2; return 3 ;;
        local:|local:free|local:go) echo "lean-gate: this folder's mode allows local models only, not the ${3:-default} tier: do the work here" >&2; return 3 ;;
      esac
      case "${3:-}" in
        read|code|review)
          [ -f "$(machine_file)" ] || { echo "lean-gate: no machine scan yet (lean-gate scan, then the owner approves): do the work here" >&2; return 3; }
          if [ -n "${4:-}" ]; then
            prov=$(scan_cli can-run "$4") || { echo "lean-gate: $4 cannot run, using the chain" >&2; prov=""; }
            if [ -n "$prov" ] && [ "$scope" = local ] && [ "$(scan_cli model "$4" | cut -f2)" != local ]; then
              echo "lean-gate: $4 is not a local model and this folder's mode allows local only, using the chain" >&2; prov=""
            fi
            [ -n "$prov" ] && pairs="$prov	$4"
          fi
          if [ "$scope" = local ]; then p=$(scan_cli chain "$3" --local); else p=$(scan_cli chain "$3"); fi
          [ -n "$p" ] && pairs="${pairs:+$pairs
}$p"
          chain=opencode ;;
        ''|free|go)
          case "${3:-}" in
            '') chain=$(delegate_chain); models=$(tier_model '') ;;
            free) chain=opencode; models=$(tier_model free) ;;
            go) [ -n "$(go_model)" ] || die "delegate run: OpenCode Go is off (turn it on in the panel, Workflow and limits, or use free)"
                # Go has 5-hour, weekly and monthly limits: a failed Go run tries the free model before handing the work back.
                chain=opencode; models="$(go_model) $(tier_model free)" ;;
          esac
          # A model of that tier for this run only, tried first (D58 picks one per kind of work); the tier's models stay the fallback.
          if [ -n "${4:-}" ]; then
            printf %s "$4" | grep -Eq '^opencode(-go)?/[A-Za-z0-9_.-]{1,60}$' || die "delegate run: bad model name"
            case "${3:-}:$4" in
              go:opencode-go/*|free:opencode/*-free) models="$4 $models" ;;
              *) die "delegate run: the model must belong to the tier (go: opencode-go/..., free: opencode/...-free)" ;;
            esac
          fi
          for r in $chain; do
            runner_up "$r" || { echo "lean-gate: $r is down, trying the next runner" >&2; continue; }
            for m in $models; do
              case "$pairs" in *"	$m"|*"	$m
"*) continue ;; esac
              if [ -f "$(machine_file)" ] && ! scan_cli can-run "$m" > /dev/null; then continue; fi
              pairs="${pairs:+$pairs
}$r	$m"
            done
          done ;;
        *) die "delegate run: the third argument is read, code, review, free or go" ;;
      esac
      if [ -n "$pairs" ]; then
        dir=$(make_sandbox "$1") || { echo "lean-gate: no sandbox (node and the built core are needed): do the work here" >&2; return 3; }
        # D29: the answer starts with a summary and stays short; what the model reads is the in side of the ledger row.
        # shortcut: the ledger project is the folder the run starts in (a scratch folder for path-only briefs); pass the project in when per-project totals matter
        printf '\n%s\n' 'Output: start with a summary of at most three lines, then the result. Keep the whole reply under 800 words unless the brief asks for more.' >> "$dir/brief.md"
        local in_tok; in_tok=$(( $(find "$dir" -type f -exec cat {} + 2>/dev/null | wc -c) / 4 ))
        while IFS='	' read -r prov m; do
          [ -n "$m" ] || continue
          if run_on "$prov" "$dir" "$out" "$m"; then
            drop_sandbox "$dir"; echo "delegated to $prov ($m): $(tok "$out") tokens in $2. Verify it before using it."
            node "$(lg_root)/core/cli.mjs" tokens add --ledger "$(data_dir)/ledger.tsv" --project "$(basename "$(git rev-parse --show-toplevel 2>/dev/null || pwd)")" \
              --kind "${3:-default}" --model "$m" --in "$in_tok" --out "$(tok "$out")" 2>/dev/null || true
            card_run "${3:-default}" "$1" "$2" "$m" "$(tok "$out")"; return 0
          fi
          echo "lean-gate: $prov ($m) gave no answer, trying the next one" >&2
        done <<PAIRS
$pairs
PAIRS
        drop_sandbox "$dir"
      fi
      if [ -z "$chain" ]; then echo "lean-gate: delegation is off for this project: do the work here" >&2
      else echo "lean-gate: no approved model gave an answer: do the work here" >&2; fi
      return 3 ;;
    trial)
      # One small brief a machine can check (D5): an approved model must pass it before it gets real work.
      local prov dir
      [ $# -eq 1 ] || die "delegate trial: give <model>"
      [ -f "$(machine_file)" ] || die "delegate trial: no machine scan yet (lean-gate scan)"
      prov=$(scan_cli model "$1" | cut -f1); [ -n "$prov" ] || die "delegate trial: $1 is not a usable model on this machine"
      scan_cli approved "$1" || die "delegate trial: $1 is not approved (lean-gate scan approve $1)"
      dir=$(mktemp -d "${TMPDIR:-/tmp}/lean-gate-trial.XXXXXX") || die "delegate trial: no temp folder"
      scan_cli trial-brief > "$dir/brief.md"
      run_on "$prov" "$dir" "$dir/answer.md" "$1" || echo "lean-gate: $1 gave no answer" >&2
      [ -f "$dir/answer.md" ] || : > "$dir/answer.md"
      scan_cli trial-record "$1" "$dir/answer.md"; r=$?
      drop_sandbox "$dir"; return $r ;;
    *) die "delegate: 'config', 'set <key> <value>', 'check', 'pick', 'run <brief> <output> [read|code|review|free|go] [model]' or 'trial <model>'" ;;
  esac
}
