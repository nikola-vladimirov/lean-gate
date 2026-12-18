# Reference skills (adopted, on demand)

These files are not installed skills. Nothing loads them at session start, so they cost no tokens until a task reads one. Read only the file the task needs.

| File | Use it for | Source |
|---|---|---|
| wordpress-agent-skills/wp-plugin-directory-guidelines.md | Checking a plugin against the WordPress.org rules (GPL, naming, upsells, Plugin Check) | WordPress/agent-skills, GPL-2.0-or-later |
| wp-plugin-handbook.md | Every rule from the 102 Plugin Handbook pages (basics, security, hooks, settings, REST, i18n, privacy, readme.txt, SVN, the 18 guidelines, the review team's common issues), with machine-checkable patterns | developer.wordpress.org, distilled 2026-11-11, pages changed since then re-read 2026-12-18 (rules in our own words, sources per section) |
| wordpress-agent-skills/wp-phpstan.md | Setting up and fixing PHPStan in a WordPress project | WordPress/agent-skills, GPL-2.0-or-later |
| guard-skills/docs-guard.md | Checking docs against the code they describe | amElnagdy/guard-skills, MIT |
| guard-skills/test-guard.md | Reviewing tests for bloat and weak assertions | amElnagdy/guard-skills, MIT |
| guard-skills/woo-guard.md | WooCommerce code review (HPOS, payments, checkout) | amElnagdy/guard-skills, MIT |

Copied unchanged. Each source's LICENSE is in its folder. Upstream updates are not tracked; re-copy from the source repo to update.

`wp-standards.json` is not a reference to read. It records the day the WordPress standards (WORDPRESS.md, the files above and the checks) were last updated and the tool versions read then. `lean-gate standards status` shows it, Health and the session-start nudge read it, and `lean-gate standards update` writes the brief for the next update.
