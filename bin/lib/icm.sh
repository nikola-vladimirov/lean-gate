# ICM workspace checks from the vendored icm-architect scripts (MIT, standard-library Python 3). Sourced by bin/lean-gate.
#   lean-gate icm links [root]     every relative link and input path that does not resolve; exit 1 if any (part of the walk test)
#   lean-gate icm index <folder>   write _index.md in the folder
#   lean-gate icm viz [root]       draw the workspace as one interactive graph
# 4.0 P8: runs in Node (core/icm-cli.mjs).
cmd_icm() { cmd_core icm "$@"; }
