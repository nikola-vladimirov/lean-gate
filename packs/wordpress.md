<!-- lean-gate: shareable -->
# Pack: wordpress

- Load the matching wp-* skills before changing WordPress, WooCommerce, Bricks or block-editor code [gate: wp-skills-for-wp-code, warn]
- Read the current docs before builder code [gate: docs-before-builder, warn]
- Run PHPCS on the edited PHP files before reporting done [gate: phpcs-before-done, warn]
- Escape output, sanitize input, check nonces and capabilities, and prepare every SQL query
- Never pass request input to eval, a shell command or SQL without prepare, and never echo it unescaped [hard] [gate: insecure-code, block]
