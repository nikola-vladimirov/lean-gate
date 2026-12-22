---
name: ponytail-debt
description: List the shortcuts taken on purpose in the code (comments marked shortcut, and older ones marked ponytail) with their limits and when to come back. Changes nothing. Use for "what did we put off", "list the shortcuts" or a list of technical debt.
argument-hint: "[folder]"
---
# Shortcuts on record

Find every comment that starts with `shortcut:` or `ponytail:`, in the folder that was named or the whole repo: a text search such as `git grep -nE "(shortcut|ponytail):"`, or your editor's search. Skip third-party, built and archived folders.

For each one give the place (`file:line`), the limit it accepts and what should make us come back. Flag a comment with no such trigger: it will be forgotten. Check whether a trigger has already happened (more data, more users, a new need) and put those first.

Report one short table. Change nothing.
