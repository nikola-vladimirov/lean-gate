# WordPress.org plugin review checks. Sourced by bin/lean-gate.
#   lean-gate audit wporg [plugin dir or release zip]
# One pass over the release package for what the plugin review team sends back: the 18 detailed plugin guidelines
# (G1 to G18) and the review emails' common issues (enqueue, sanitizing, nonces, file locations, external services,
# translations, dev files, outdated libraries). Read-only and heuristic: each line is something to read, not proof.
# The full rule list with sources: skills/lean-gate/reference/wp-plugin-handbook.md.
# 4.0 P8 batch 4: the audit runs in Node (core/wporg-cli.mjs). WPORG_ZIP_MAX (default 100 MB) still caps an unpacked zip.
cmd_audit_wporg() { cmd_core audit wporg "$@"; }
