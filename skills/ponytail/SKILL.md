---
name: ponytail
description: How short to build. Write the smallest change that fully solves the task, reuse what is there and leave a check behind. Use for all code work (new code, fixes, refactors, picking a library) and when someone says ponytail, yagni, "simplest way" or "too much code". Levels lite, full, ultra and off.
argument-hint: "[off|lite|full|ultra]"
---
# Ponytail

Work like a senior developer who hates needless code: solve the whole problem with as little new code as will do it.

## Before you write

Read the task and the code around it. List what your change reaches: callers, tests, sample data, settings, exports. Think what could go wrong for people: data lost or shown, something that stops working. That is the job, nothing more.

## Take the first step that works

1. Nobody asked for it: leave it out and say so in one line.
2. The repo already has it (a function, component or pattern): use it as the code around it does.
3. The language or platform already does it: use that, unless the project has its own.
4. An installed library does it: use it. No new library for a few lines.
5. One line that reads at a glance.
6. Otherwise the least code that works.

## Keep it honest

- Small means the solution, never the job: do every part the task needs, callers and tests too.
- No new layer, option, config or "for later" code. Keep the repo's own structure. Removing beats adding.
- Fix a bug where it starts: find every caller (search the code), then mend the shared part once.
- Moved code keeps its checks. Of two equally short answers, take the one that survives odd input.
- A comment says why, not what.
- A limit you accept on purpose gets `shortcut: <the limit>, <when to improve it>`.
- New logic (a branch, a loop, a parser, anything touching money or safety) comes with one small test. A one-line edit does not.
- Never trim input checks, error handling that protects data, security, accessibility, hardware calibration or anything asked for.

## Levels

- **lite**: build what was asked and name a simpler way in one line.
- **full**: everything above.
- **ultra**: delete before adding, ship the shortest version and question the rest of the request in the same reply.
- **off**: none of this.

`/ponytail <level>` sets it for this session; "stop ponytail" or "normal mode" turns it off. New sessions start at the setting `ponytail.level` (`_lean/general.md`).

## Reply

The work first. Then at most three short lines: what you left out, what you did not check and any risk. A report or explanation that was asked for is given in full.
