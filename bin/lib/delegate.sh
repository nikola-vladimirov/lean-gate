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
# 4.0 D53: an OpenCode run cannot be held in (seen 2026-12-17: it ran shell commands, wrote files and started a subagent whatever
# lean-gate asked), so OpenCode runs only when the owner sets "opencode_unconfined": true in the global file. Global only.
opencode_unconfined() {
  local g="${CLAUDE_CONFIG_DIR:-$HOME/.claude}/lean-gate.json"
  [ -f "$g" ] && tr -d '\n' < "$g" | grep -q -E '"opencode_unconfined"[[:space:]]*:[[:space:]]*true'
}
OPENCODE_SUSPENDED='lean-gate: OpenCode runs are suspended (4.0 D53: an OpenCode run can run shell commands, write files and start subagents whatever lean-gate asks). Use a kind run (read, code or review) with an ollama/ or claude@ollama/ model, or the owner sets "opencode_unconfined": true in ~/.claude/lean-gate.json'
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
# 4.0 HD5: the project file says whether, not which. delegate=on|off wins; without it the old runner= decides (none or no
# file: off; any other runner: on), so no existing file needs editing.
delegate_on() {
  local r
  case "$(cfg_get delegate)" in
    on) return 0 ;;
    '') r=$(cfg_get runner); [ -n "$r" ] && [ "$r" != none ] ;;
    *) return 1 ;;
  esac
}
# A preferred model id: runner[@profile]/model. The repo file is untrusted, so only ids of this shape reach the scan.
PREFER_ID='^[a-z][a-z0-9-]{0,30}(@[a-z][a-z0-9-]{0,30})?/[A-Za-z0-9_.:@/-]{1,120}$'
valid_prefer_id() { printf %s "$1" | grep -Eq "$PREFER_ID"; }
# The project's prefer.<kind> ids, one per line: at most 5 valid ones; the rest are named on stderr and dropped.
prefer_list() {
  local id n=0
  # One id per line, never word-split: a value like * must not expand to file names.
  while IFS= read -r id; do
    [ -n "$id" ] || continue
    if ! valid_prefer_id "$id"; then echo "lean-gate: prefer.$1 in $DELEGATE_CFG: $id is not a model id, skipped" >&2
    elif [ "$n" -ge 5 ]; then echo "lean-gate: prefer.$1 in $DELEGATE_CFG: more than 5 models, $id skipped" >&2
    else n=$((n + 1)); echo "$id"; fi
  done < <(cfg_get "prefer.$1" | tr ',' '\n')
}
# Runners to try in order: the chosen one, then the fallbacks (default opencode), no repeats.
# Empty when the project does not delegate, so the work stays with Claude. A removed runner is named on stderr and skipped.
delegate_chain() {
  local first fb r seen="" out=""
  delegate_on || return 0
  first=$(cfg_get runner); fb=$(cfg_get fallback); fb=${fb:-opencode}
  # delegate=on with no runner (or runner=none overridden): OpenCode, the one CLI runner the tiers use.
  { [ -n "$first" ] && [ "$first" != none ]; } || { echo opencode; return 0; }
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
  local provider="$1" dir="$2" out="$3" model="$4" kind="${5:-read}" auto="" spec input output prog
  local -a a args
  runner_auto && auto=1   # off unless the global opencode_auto is true: without it the agent asks first
  # 4.0 HD1: the adapter is data (core/runners.ts, plus ~/.claude/lean-gate/runners.json); bash only runs what it says.
  # The kind picks a claude helper's tools (code may edit inside the sandbox).
  spec=$(node "$(dirname "$0")/../core/cli.mjs" runner spec "$provider" "${model:-none}" "$out" "$(runner_cli)" "$auto" "$kind" 2>/dev/null) || return 1
  mapfile -t a <<< "$spec"
  input=${a[0]}; output=${a[1]}; prog=${a[2]}; args=("${a[@]:3}")
  [ -f "$prog" ] || command -v "$prog" >/dev/null 2>&1 || return 1
  ( cd "$dir" || exit 1
    case "$input" in
      file) "$prog" "${args[@]}" < /dev/null ;;
      stdin) "$prog" "${args[@]}" < brief.md ;;
      # A tool with no file tools gets the copied files in the prompt after the brief.
      inline) { cat brief.md; find . -type f ! -name brief.md | sort | while IFS= read -r f; do printf '\n--- file: %s ---\n' "${f#./}"; cat "$f"; done; } | "$prog" "${args[@]}" ;;
    esac 2>/dev/null
  ) | case "$output" in
    opencode-json) node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{let o="";for(const l of s.split("\n")){try{const e=JSON.parse(l);if(e.type==="text")o+=e.part.text}catch(_){}}process.stdout.write(o+"\n")})' > "$out" ;;
    out-file) cat > /dev/null ;;
    *) cat > "$out" ;;
  esac || return 1
  # A failed runner still leaves a newline in the file, so look for real text
  grep -q '[^[:space:]]' "$out" 2>/dev/null
}

cmd_delegate() {
  local sub="${1:-}" runner chain r models m
  [ $# -gt 0 ] && shift
  case "$sub" in
    config)
      if [ -f "$DELEGATE_CFG" ]; then cat "$DELEGATE_CFG"; delegate_chain > /dev/null
      else echo "no delegation choice for this project: ask the user (on or off), then 'lean-gate delegate set delegate <on|off>'"; fi
      local src; src=$(cfg_get delegate); if [ -n "$src" ]; then src="delegate=$src"; elif [ -n "$(cfg_get runner)" ]; then src="runner=$(cfg_get runner)"; else src="no choice"; fi
      if delegate_on; then echo "delegation: on (from $src)"; else echo "delegation: off (from $src)"; fi
      for m in read code review; do [ -n "$(cfg_get "prefer.$m")" ] && echo "prefer.$m: $(prefer_list "$m" 2>/dev/null | paste -sd, -)"; done
      m=$(go_model); echo "OpenCode Go: ${m:-off} (global; the panel's Workflow and limits switches it)" ;;
    set)
      [ $# -eq 2 ] || die "delegate set: give <key> <value>"
      case "$1" in
        runner) case "$2" in none|opencode) ;; *) die "delegate set: runner is none or opencode" ;; esac ;;
        fallback) case "$2" in none|opencode) ;; *) die "delegate set: fallback is opencode or none" ;; esac ;;
        delegate) case "$2" in on|off) ;; *) die "delegate set: delegate is on or off" ;; esac ;;
        prefer.read|prefer.code|prefer.review)
          printf '%s\n' "$2" | tr ',' '\n' | grep -Evq "$PREFER_ID" && die "delegate set: $1 holds something that is not a model id (runner/model, as ollama/qwen3:8b), or an empty entry"
          [ "$(printf '%s\n' "$2" | tr ',' '\n' | grep -c .)" -le 5 ] || die "delegate set: $1 takes at most 5 models" ;;
        opencode_cli|opencode_auto) die "delegate set: $1 is global only (a repo file could name its own program): set \"$1\" in ~/.claude/lean-gate.json" ;;
        opencode_model) case "$2" in
            opencode/*-free) ;;
            opencode-go/*) [ -n "$(go_model)" ] || die "delegate set: OpenCode Go is off (turn it on in the panel, Workflow and limits)" ;;
            *) die "delegate set: opencode_model must be an opencode/*-free model, or opencode-go/* while Go is on" ;;
          esac ;;
        *) die "delegate set: unknown key $1 (delegate, prefer.read, prefer.code, prefer.review, runner, fallback, opencode_model)" ;;
      esac
      # A temp file, not sed -i: BSD sed reads the next argument as a backup suffix
      touch "$DELEGATE_CFG"; sed "/^$1=/d" "$DELEGATE_CFG" > "$DELEGATE_CFG.tmp" && mv "$DELEGATE_CFG.tmp" "$DELEGATE_CFG"; echo "$1=$2" >> "$DELEGATE_CFG"
      echo "saved $1=$2 in $DELEGATE_CFG"
      if [ "$1" = runner ]; then if [ "$2" = none ]; then echo "4.0 reads runner=none as delegate=off"; else echo "4.0 reads runner=$2 as delegate=on"; fi; fi ;;
    check)
      runner=$(cfg_get runner); { [ -n "$runner" ] && [ "$runner" != none ]; } || runner=opencode; chain=$(delegate_chain)
      if ! delegate_on; then echo "delegation off: do the work here"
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
      local out pairs="" p prov dir scope open suspended=""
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
          # HD5: the project file says whether. An explicit delegate=off (or the old runner=none) keeps the work here; a folder
          # with no choice runs the machine chain, as in 3.0.
          if [ -n "$(cfg_get delegate)$(cfg_get runner)" ] && ! delegate_on; then
            echo "lean-gate: delegation is off for this project ($DELEGATE_CFG): do the work here" >&2; return 3
          fi
          [ -f "$(machine_file)" ] || { echo "lean-gate: no machine scan yet (lean-gate scan, then the owner approves): do the work here" >&2; return 3; }
          # The model named for this run first, then the project's prefer.<kind> list, then the machine chain; each must be
          # able to run here (approved, trialled) and, in a local-only folder, be local.
          for m in ${4:+"$4"} $(prefer_list "$3"); do
            case "$pairs" in *"	$m"|*"	$m
"*) continue ;; esac
            prov=$(scan_cli can-run "$m") || { echo "lean-gate: $m cannot run, using the next model" >&2; continue; }
            if [ "$scope" = local ] && [ "$(scan_cli model "$m" | cut -f2)" != local ]; then
              echo "lean-gate: $m is not a local model and this folder's mode allows local only, using the next model" >&2; continue
            fi
            pairs="${pairs:+$pairs
}$prov	$m"
          done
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
          if [ "$prov" = opencode ] && ! opencode_unconfined; then suspended=1; continue; fi
          if run_on "$prov" "$dir" "$out" "$m" "${3:-read}"; then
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
      [ -n "$suspended" ] && echo "$OPENCODE_SUSPENDED" >&2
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
