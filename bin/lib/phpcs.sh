# PHP_CodeSniffer with the WordPress standard (WPCS). Sourced by bin/lean-gate.
#   lean-gate phpcs status        is phpcs installed, which version, is the standard there
#   lean-gate phpcs [files...]    lint the PHP files given, or the PHP files changed since the last tag plus uncommitted ones
#   lean-gate phpcs fix [files]   the same with phpcbf (fixes what it can)
# The standard is "phpcs_standard" in the project's .lean-gate.json, else _lean/general.md, else ~/.claude/lean-gate.json
# (default WordPress; WordPress-Extra, WordPress-Core and WordPress-Docs also exist).
# 4.0 P8: the command runs in Node (core/phpcs-cli.mjs), and so does `lean-gate check gate` (core/check-cli.mjs), which found the
# tools through the shell helpers that used to be here; both now share the finders in core/phpcs-cli.mjs.
cmd_phpcs() { cmd_core phpcs "$@"; }
