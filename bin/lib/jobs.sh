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
# 4.0 P8 batch 5: all of it runs in Node (core/jobs-cli.mjs, core/jobs.ts); run, stage and verdict call the delegate (core/delegate-cli.mjs)
# and the board (core/board-cmd.mjs) from there.
cmd_job() {
  command -v node >/dev/null 2>&1 || { echo "lean-gate: job: node and the built core are needed" >&2; return 1; }
  cmd_core job "$@"
}
