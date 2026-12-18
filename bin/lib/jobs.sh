# Jobs as folders (4.0 P4, D8, D9, D31): a delegated job is docs/jobs/YYYY-MM-DD-short-name/ with CONTEXT.md (the contract), output/
# and check.md. Run checks the contract, sends the helper only the files its Inputs list names, and waits for a verdict. Sourced by
# bin/lean-gate. A <job> is the folder name, or the name after the date (fix-login) when only one job has it.
#   lean-gate job new <short-name> [--kind read|code|review]   a new job folder from the nearest _templates/brief/CONTEXT.md
#   lean-gate job list                                          <folder name>  status  kind  inputs:N  outputs:N  check:pass|fail|none
#   lean-gate job run <job> [model]                             exit 3: the check failed or no helper answered; 4: a verdict is owed first
#   lean-gate job stage <NN or name> [model]                    a job for one stage of stages/NN_name/ (D48), run like job run; an accepted answer is handed on
#   lean-gate job verdict <job> accepted|fixed|redone [why]     writes check.md and the status; the board card gets the same verdict
#   lean-gate job check <job>                                   the first line of check.md, or none
#   lean-gate job archive [--days 30] [--apply]                 accepted jobs older than N days move to archive/jobs/ (D31); a dry run without --apply
# The node core does the checks and the files (core/jobs-cli.mjs, core/jobs.ts); this file runs the delegate and the board around it.

# The plugin folder comes from this file's own place, not from $0, so it holds whatever folder the command runs in.
job_node() {
  local root; root="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
  command -v node >/dev/null 2>&1 && [ -f "$root/core/dist/jobs.js" ] || { echo "lean-gate: job: node and the built core are needed" >&2; return 1; }
  node "$root/core/cli.mjs" job "$@"
}

# The delegate runs in the project root, where @file paths are read from and the board is found. A model is a model id.
# The job is named once, by the folder the check found, so a name another job takes meanwhile cannot move the later steps.
job_run() {
  local id="${1:-}" model="${2:-}" spec brief out kind top res rc card
  { [ $# -ge 1 ] && [ $# -le 2 ]; } || die "job run: give <job> [model]"
  if [ -n "$model" ] && ! valid_prefer_id "$model"; then die "job run: $model is not a model id (runner/model, as ollama/qwen3:8b)"; fi
  # A failed check exits 3 with its reason already printed, and nothing is sent.
  spec=$(job_node brief "$id") || return $?
  IFS=$'\t' read -r brief out kind <<< "$spec"
  { [ -f "$brief" ] && [ -n "$out" ] && [ -n "$kind" ]; } || { echo "lean-gate: job run: the check gave no brief" >&2; return 1; }
  id=$(basename "$(dirname "$brief")")
  top=$(git rev-parse --show-toplevel 2>/dev/null || pwd)
  res=$(cd "$top" && cmd_delegate run "$brief" "$out" "$kind" ${model:+"$model"}); rc=$?
  [ -z "$res" ] || printf '%s\n' "$res"
  if [ "$rc" -ne 0 ]; then
    # The empty file this run reserved goes; an output with text in it stays.
    case "$out" in */docs/jobs/[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]-*/output/answer*.md) [ -f "$out" ] && ! grep -q '[^[:space:]]' "$out" && rm -f -- "$out" ;; esac
    job_node set "$id" status=draft > /dev/null
    return "$rc"
  fi
  card=$(printf '%s\n' "$res" | sed -n 's/^card \(D[0-9][0-9]*\):.*/\1/p' | tail -n 1)
  job_node set "$id" status=waiting ${card:+card="$card"} > /dev/null || { echo "lean-gate: job run: the answer is in $out, but the job's status was not saved" >&2; return 1; }
  # The card names its job, so the board reads as a list of jobs.
  [ -z "$card" ] || (cd "$top" && board_append note "$card" "job docs/jobs/$id") || true
  echo "job $id: the answer is in $out; judge it with lean-gate job verdict $id accepted|fixed|redone [why]"
}

# A stage (stages/NN_name/) as a job: the node side checks the stage and makes the job (exit 3 and nothing made when the stage cannot
# run), then it runs like any job. The model is checked first, so a bad one leaves no job behind.
job_stage() {
  local stage="${1:-}" model="${2:-}" made
  { [ $# -ge 1 ] && [ $# -le 2 ]; } || die "job stage: give <NN or name> [model]"
  if [ -n "$model" ] && ! valid_prefer_id "$model"; then die "job stage: $model is not a model id (runner/model, as ollama/qwen3:8b)"; fi
  made=$(job_node stage "$stage") || return $?
  job_run "$made" ${model:+"$model"}
}

# The board first: it can refuse (only the lead writes verdicts, the card must have a run), and then the job stays as it was.
job_verdict() {
  local id="${1:-}" word="${2:-}" why top found card
  [ $# -ge 2 ] || die "job verdict: give <job> accepted|fixed|redone [why]"
  shift 2; why="$*"
  # The check prints the job's folder name and its card, tab-separated; the name is used from here on.
  found=$(job_node verdict --check "$id" "$word" ${why:+"$why"}) || return $?
  IFS=$'\t' read -r id card <<< "$found"
  if [ -n "$card" ]; then
    top=$(git rev-parse --show-toplevel 2>/dev/null || pwd)
    (cd "$top" && cmd_board verdict "$card" "$word" ${why:+"$why"}) || {
      echo "lean-gate: job verdict: the board did not take it, so the job is unchanged (to judge it without the card: lean-gate job set $id card=)" >&2
      return 1
    }
  fi
  job_node verdict "$id" "$word" ${why:+"$why"}
}

cmd_job() {
  local sub="${1:-}"
  [ $# -gt 0 ] && shift
  case "$sub" in
    new|list|check|archive) job_node "$sub" "$@" ;;
    set) job_node set "$@" ;;
    run) job_run "$@" ;;
    stage) job_stage "$@" ;;
    verdict) job_verdict "$@" ;;
    *) die "job: 'new <short-name> [--kind read|code|review]', 'list', 'run <job> [model]', 'stage <NN or name> [model]', 'verdict <job> accepted|fixed|redone [why]', 'check <job>' or 'archive [--days 30] [--apply]'" ;;
  esac
}
