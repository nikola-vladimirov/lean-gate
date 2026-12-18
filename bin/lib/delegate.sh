# Delegation: send a brief to the helper this project (or the machine's chain) picks and write the answer to a file. Sourced by bin/lean-gate.
#   lean-gate delegate config | set <key> <value> | check | pick | run <brief> <output> [read|code|review|free|go] [model] | trial <model>
# The choice lives in <project>/.lean-project (its old name, kept) as key=value lines. Every run, trials included, is sandboxed: the brief and the
# files it names copied into a folder of its own. Exit 3 means the work stays with the caller (refused, or no helper answered), 4 that a run card
# still waits for its verdict.
# 4.0 P8 batch 5: runs in Node (core/delegate-cli.mjs, the pure rules in core/delegate.ts); no shell or Git Bash is started. Without node the
# work stays with the caller (exit 3), as it did when the scan could not run.
cmd_delegate() {
  command -v node >/dev/null 2>&1 || { echo "lean-gate: node not found, so no outside delegation: do the work here" >&2; return 3; }
  cmd_core delegate "$@"
}
