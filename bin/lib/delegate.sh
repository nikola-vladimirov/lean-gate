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
# Send the brief to one runner with one model. Returns non-zero when it fails, so the caller can try the next one.
run_on() {
  local runner="$1" brief="$2" out="$3" model="$4" cli auto
  case "$runner" in
    opencode)
      cli=$(runner_cli)
      auto=""; runner_auto && auto="--auto"   # off unless the global opencode_auto is true: without it the agent asks first
      "$cli" run --model "$model" $auto --format json --file "$brief" "Do the task in the attached brief. Reply with the result only." 2>/dev/null \
        | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{let o="";for(const l of s.split("\n")){try{const e=JSON.parse(l);if(e.type==="text")o+=e.part.text}catch(_){}}process.stdout.write(o+"\n")})' > "$out" || return 1 ;;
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
      # A tier (free or go) is the gate's routing speaking: it uses OpenCode whatever this project chose.
      { [ $# -ge 2 ] && [ $# -le 4 ]; } || die "delegate run: give <brief file> <output file> [free|go] [model]"
      [ -f "$1" ] || die "delegate run: no brief at $1"
      case "${3:-}" in
        '') chain=$(delegate_chain); models=$(tier_model '') ;;
        free) chain=opencode; models=$(tier_model free) ;;
        go) [ -n "$(go_model)" ] || die "delegate run: OpenCode Go is off (turn it on in the panel, Workflow and limits, or use free)"
            # Go has 5-hour, weekly and monthly limits: a failed Go run tries the free model before handing the work back.
            chain=opencode; models="$(go_model) $(tier_model free)" ;;
        *) die "delegate run: the tier is free or go" ;;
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
          if run_on "$r" "$1" "$2" "$m"; then
            echo "delegated to $r ($m): $(tok "$2") tokens in $2. Verify it before using it."; return 0
          fi
          echo "lean-gate: $r ($m) gave no answer, trying the next one" >&2
        done
      done
      [ -n "$chain" ] && echo "lean-gate: no delegation runner is up: do the work here" >&2 \
        || echo "lean-gate: delegation is off for this project: do the work here" >&2
      return 3 ;;
    *) die "delegate: 'config', 'set <key> <value>', 'check', 'pick' or 'run <brief> <output> [free|go] [model]'" ;;
  esac
}
