---
name: ponytail-review
description: Review one change (a diff, commit, branch or pull request) for wrong results, safety, load, speed, missing tests and needless code, reading the code around it. Reports in plain words and changes nothing. Use for "review this", "code review" or "is this too much".
argument-hint: "[what to review]"
---
# Review a change

Review the change that was named. With none named, take the uncommitted changes, else the last commit. Read the callers and the code it touches, not only the changed lines. Change nothing.

Look for, in this order:

1. Wrong results: logic, edge cases, what happens when a step fails.
2. Safety: input checks, permissions, secrets, injection, data that could be lost or shown.
3. Load: many users, large data, a slow or missing service, two writers at once.
4. Speed: queries inside loops, work done twice, waiting that blocks.
5. Tests: risky paths that no test runs.
6. Size: code that could go, be reused from elsewhere or be replaced by what the platform does.

Check each finding in the code before you report it: a guess is not a finding. For each one give the place (`file:line`), what goes wrong and when, in words a busy person can follow, and the smallest fix. Worst first.

End with a verdict (ship it, or what must change first) and say what you did not read.
