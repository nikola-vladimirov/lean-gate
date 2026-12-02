<!-- lean-gate: shareable -->
# Pack: text

The text pack (D59, D60). It loads for every project. Any layer (global, group, pack or repo) adds banned phrases with a line tagged `[phrase]` or `[phrase: <language code>]`; a copy of this file in `~/.claude/lean-gate/rules/packs/text.md` replaces it.

## Rules

- No em dashes in files, commit messages, PR and release bodies or posts; use a colon, a comma or parentheses [gate: no-em-dashes, block]
- No typographic or decorative symbols in prose: other dashes, curly quotes, the ellipsis character, bullets, arrows, check marks, stars, emoji, trademark signs. Letters in any language, code, paths, math and quotes are left alone [gate: no-typographic-symbols, block]
- No banned AI phrases (the list below and any layer's additions) [gate: no-ai-phrases, block]
- User-facing text (a readme, changelog, FAQ, guide or site copy) starts from a source read this session, and every feature claim is checked against the code first [gate: copy-needs-source, block]
- A report ends with nothing left open: finish the open, optional, later or next-step items, or ask about them [gate: no-open-items, warn]
- Say tested, verified or works only after a test or a live check this turn [gate: no-unverified-claims, warn]

## Style card

- Short sentences and plain words; name the thing instead of "this" or "it" when the reader could lose track
- No filler openers (praise of the question, "certainly") or closers (hoping it helps, offering more help)
- One idea per paragraph; lists only for real lists

## Banned phrases

- delve into [phrase: en]
- it's worth noting [phrase: en]
- it is important to note [phrase: en]
- in today's fast-paced world [phrase: en]
- in the ever-evolving [phrase: en]
- navigate the complexities [phrase: en]
- a testament to [phrase: en]
- unlock the power [phrase: en]
- unleash the power [phrase: en]
- harness the power [phrase: en]
- game-changer [phrase: en]
- elevate your [phrase: en]
- take it to the next level [phrase: en]
- look no further [phrase: en]
- rich tapestry [phrase: en]
- embark on a journey [phrase: en]
- plays a crucial role [phrase: en]
- I hope this helps [phrase: en]
- в днешния забързан свят [phrase: bg]
- не е тайна, че [phrase: bg]
- нека се потопим [phrase: bg]
- отключете потенциала [phrase: bg]
- струва си да се отбележи [phrase: bg]
- играе ключова роля [phrase: bg]
- на следващо ниво [phrase: bg]
