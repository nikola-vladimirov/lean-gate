# Releases (D19 to D23, D41 to D48). Sourced by bin/lean-gate.
#   lean-gate release [<target>] [--version <v>] [--go <step>] [--with a11y,wporg] [--ack <step>]
#   lean-gate release plan|targets|requires|version|changelog|findings|deps|review-plan ...
#   lean-gate checks fast|deep [files...]
# The walk prints the plan, checks the requirements and the version, then runs each step in order. Local and staging steps
# run; it stops before every production outward step and says what it will do (D22): run it again with --go <step> after
# the owner's yes. Every step is a check or is safe to repeat, so a rerun walks the done steps again quickly.
# 4.0 P8: the walk, its steps and the checks run in Node (core/release-cli.mjs, the pure rules in core/relwalk.ts).
cmd_release() { cmd_core release "$@"; }
cmd_checks() { cmd_core checks "$@"; }
