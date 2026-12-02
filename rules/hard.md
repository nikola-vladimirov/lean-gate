<!-- lean-gate: shareable -->
# Hard rules

No layer, pack, repo or panel setting can lower these (D17). The master switch (`mode`) still turns the whole gate off.

- Never put a secret (key, token, password, private key) in a file, commit, message or post [hard] [gate: no-secrets-outward, block]
- Delegate only to local, free or already-paid models, never to pay-per-token ones [hard] [gate: free-opencode-only, block]
- Review the code changed since the last release before tagging it [hard] [gate: release-needs-review, block]
- Back up a live site (database and files) before changing it [hard]
