---
name: grill
description: Settle a loose idea or fuzzy request by asking rounds of questions, each with a recommended answer, until nothing is left to guess. Decisions go into the plan and the project's words into a glossary. Use for "grill me", "ask me first", a vague new project or feature, and before planning when grill.when says so.
argument-hint: "[topic]"
---
# Grill

Turn a loose idea into settled decisions before anything is built. The person decides; you find the facts.

## When

The setting `grill.when` (`_lean/general.md`): `off` (never: if asked, say grilling is off and how to turn it on), `asked` (only when asked), `fuzzy` (default: also for a loose request), `plans` (before every plan).

## Rounds

1. List the open decisions and what each waits on. The **frontier** is every one you can ask now, because what it waits on is settled.
2. Ask the whole frontier at once, as question cards (`AskUserQuestion` in Claude Code, four a call, more calls if needed). Without cards, ask a numbered list in plain text.
3. Give each question two to four answers, your pick first and marked "(Recommended)", so one click or "yes" settles it.
4. Wait for the answers, write them down, find the new frontier and ask the next round. A question that hangs on one still open waits for a later round.

With a plan file, write `needs D<n>` into a decision that waits on another one; `lean-gate frontier <plan>` then prints the round (without lean-gate, work it out from the list).

## Ask well

- Never ask what you can look up (files, tools, docs). Look it up, or let a helper do it, while you ask the rest.
- A fact nobody can confirm yet (how a service behaves, a limit, a format) becomes an early check with a default, not a question.
- A question that needs something to look at (how it should feel, one page or three) becomes a small prototype with a default.
- "I do not know" is an answer: write down a default and keep it open.
- Where code exists, check what the person says against it and name any clash.
- Where a word is vague or used two ways, propose one word and its meaning.
- Test where one thing ends and another begins with a concrete odd case.

## Write it down (`grill.docs`, on by default)

- Each answer goes into the plan as a numbered decision (`D1`, `D2`) marked decided, as soon as there is a plan, so nothing lives only in the chat.
- A choice that is hard to undo and had a real trade-off also gets its reason and the rejected option in the decision log, or the project's ADR folder.
- A project word goes into `GLOSSARY.md` in the docs folder once it is settled: one or two sentences, and the words to avoid. No general programming terms.
- With `grill.docs: false`, keep the answers in the chat and sum them up.

## Done

The frontier is empty. Sum up the decisions in a few lines and build only after the person agrees. Most topics take three to five rounds; if the questions still grow after the fourth, propose splitting the topic and grill the first part.

If you must stop midway, leave the open questions where the next session will find them (the state file's Next).
