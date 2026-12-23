---
name: ponytail-audit
description: Audit a whole repository for bugs, security holes, what fails under load, risky code with no test, slow paths, and what to delete, merge or split. One ranked report in plain words; changes nothing. Use for "audit this code", "review the whole project" or "what can go".
argument-hint: "[folder]"
---
# Audit a repository

Audit the whole code base, or the folder that was named. Change nothing.

1. Learn the shape first: where it starts, the main folders, the biggest files, what the tests cover. Skip third-party, built and archived folders.
2. Read where harm is likely: input from outside, permissions, data writes, money, code that much else depends on.
3. Look for wrong results, safety, load, speed, missing tests, and code that can go, be merged or be split.

Prove each finding in the code before it goes in. Report them ranked, worst first: the place, what goes wrong and the smallest fix. Then list what could be removed and about how many lines that saves. End with what you did not look at.

In a big repository, helpers (other agents, or a second pass) can each take one folder with the same list.
