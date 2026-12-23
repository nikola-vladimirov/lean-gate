# Selftest for bin/lean-gate. Sourced by it, not run directly.

# Runs a piece of JavaScript against one of the core's modules (m is the module): selftest_js <module.mjs> '<code>' [args...]
selftest_js() {
  local mod="$1" code="$2"; shift 2
  node --input-type=module -e "import { pathToFileURL } from 'node:url'; const m = await import(pathToFileURL(process.argv[1]).href); $code" "$mod" "$@"
}

# The parts, by lane: the lanes run side by side and the parts of one lane one after another. A part named x is selftest_x
# <its own temporary folder> <this tool's path>; it prints a FAIL line per failed check and returns 1. Put a new part in the shortest lane.
SELFTEST_LANES=(
  "basics credentials owner_data"
  "jobs review_fix_sandbox review_fix_release_audit"
  "session_start p8b5 standards health"
  "p8b5mrt files p8b4 p6 moved_keys ponytail_grill claude_models review_fixes review_fix_templates shipped_levels"
)

# lean-gate selftest: every part; lean-gate selftest <part>: that one.
cmd_selftest() {
  local out lane p pids='' fail=0
  if [ $# -gt 0 ]; then
    case " ${SELFTEST_LANES[*]} " in *" $1 "*) ;; *) die "selftest: no part named $1; the parts are: ${SELFTEST_LANES[*]}" ;; esac
    selftest_part "$1" || { echo "selftest $1: FAILED"; return 1; }
    echo "selftest $1: ok"; return 0
  fi
  out=$(mktemp -d) || die "selftest: no temp dir"
  # Expanded now: $out is local and gone when the EXIT trap runs.
  trap "rm -rf '$out'" EXIT
  for lane in "${SELFTEST_LANES[@]}"; do
    # A part counts as passed only by its own mark, so one that dies half way is a failure.
    (for p in $lane; do selftest_part "$p" > "$out/$p.log" 2>&1 && : > "$out/$p.ok"; done) < /dev/null &
    pids="$pids $!"
  done
  trap "kill $pids 2>/dev/null; exit 130" INT TERM
  wait
  trap - INT TERM
  for p in ${SELFTEST_LANES[*]}; do
    cat "$out/$p.log" 2>/dev/null
    [ -e "$out/$p.ok" ] || { echo "FAIL the part $p (run it alone: lean-gate selftest $p)"; fail=1; }
  done
  [ $fail = 0 ] && echo "selftest ok" || { echo "selftest FAILED"; return 1; }
}

selftest_part() (
  if [ "$1" = files ]; then cmd_selftest_files; exit; fi
  tmp=$(mktemp -d) || die "selftest: no temp dir"
  trap "rm -rf '$tmp'" EXIT
  unset LEAN_BOARD LEAN_MEMORY LESSONS_FILE
  [ "$1" = basics ] || unset CLAUDE_CONFIG_DIR CLAUDE_PLUGIN_DATA
  "selftest_$1" "$tmp" "$(cd "$(dirname "$0")" && pwd)/lean-gate"
)

# The commands every session uses: contents tables, maps, the board, memory, lessons, sessions, session start, ignore, packs.
selftest_basics() {
  local tmp="$1" self="$2" f fail=0
  f="$tmp/doc.md"
  { echo "# T"; echo "intro"; i=0; while [ $i -lt 90 ]; do echo x; i=$((i + 1)); done
    printf '%s\n' '## A' a '### A1' a1 '```' '## not a heading' '```' '## B' b; } > "$f"
  cmd_toc "$f" > /dev/null
  [ "$(grep -c '^ *- [0-9]*-[0-9]*: ' "$f")" = 3 ] || { echo "FAIL toc entry count"; fail=1; }
  grep '^ *- [0-9]*-[0-9]*: ' "$f" | while IFS= read -r e; do
    s=$(echo "$e" | sed 's/^ *- \([0-9]*\)-.*/\1/'); t=$(echo "$e" | sed 's/^ *- [0-9]*-[0-9]*: //')
    sed -n "${s}p" "$f" | grep -qx "##* $t" || echo "FAIL toc entry points off its heading: $e"
  done | grep FAIL && fail=1
  cp "$f" "$tmp/again.md"; cmd_toc "$tmp/again.md" > /dev/null
  cmp -s "$f" "$tmp/again.md" || { echo "FAIL toc second run changed the file"; fail=1; }
  printf '%s\n' '<?php' 'class Foo {' '    public function bar() {' '    }' '    private static function baz() {' '    }' '}' 'function top() {' '}' > "$tmp/a.php"
  out=$(cmd_map "$tmp/a.php")
  echo "$out" | grep -q '^ *2-7 *class Foo' || { echo "FAIL map class range"; fail=1; }
  echo "$out" | grep -q '^ *3-4 *  public function bar()' || { echo "FAIL map method range"; fail=1; }
  echo "$out" | grep -q '^ *8-9 *function top()' || { echo "FAIL map top-level function"; fail=1; }
  export LEAN_BOARD="$tmp/b/BOARD.md"
  cmd_board add T1 Parser; cmd_board add T2 'API | client'
  LEAN_AS=s1 cmd_board move T1 doing; LEAN_AS=h2 cmd_board move T2 blocked needs date format
  LEAN_AS=s1 cmd_board note T1 dates are ISO 8601
  out=$(cmd_board)
  echo "$out" | grep -q '^DOING' && echo "$out" | grep -q 'T1 *Parser (s1)$' || { echo "FAIL board doing column"; fail=1; }
  echo "$out" | grep -q 'T2 *API | client (h2): needs date format$' || { echo "FAIL board blocked card"; fail=1; }
  cmd_board T1 | grep -q 'note  dates are ISO 8601$' || { echo "FAIL board card history"; fail=1; }
  # check gate: a broken PHP file sends its card back to todo; a clean one lets it reach done. PHP is found as the gate finds it (the
  # PATH, then Laragon); the home folder is an empty one, so a Composer-global phpcs on this machine cannot judge the "clean" file.
  if [ -n "$(selftest_js "$(dirname "$0")/../core/phpcs-cli.mjs" 'process.stdout.write(m.findExecutable("php", m.searchPath()) ?? "")')" ]; then
    mkdir -p "$tmp/nohome"
    printf '<?php\necho "ok";\n' > "$tmp/good.php"
    printf '<?php\necho "ok"\n' > "$tmp/bad.php"
    cmd_board add T9 Gated > /dev/null
    cmd_board files T9 "$tmp/bad.php" > /dev/null
    (export HOME="$tmp/nohome" USERPROFILE="$tmp/nohome" COMPOSER_HOME=""; cmd_board move T9 done > /dev/null 2>&1) && { echo "FAIL gate let a broken file through"; fail=1; }
    cmd_board T9 | head -n 1 | grep -q '\[todo\]' || { echo "FAIL gate did not roll the card back to todo"; fail=1; }
    cmd_board T9 | grep -q 'move  *todo gate failed' || { echo "FAIL gate reason not on the card"; fail=1; }
    cmd_board files T9 "$tmp/good.php" > /dev/null
    (export HOME="$tmp/nohome" USERPROFILE="$tmp/nohome" COMPOSER_HOME=""; cmd_board move T9 done > /dev/null 2>&1) || { echo "FAIL gate blocked a clean file"; fail=1; }
    cmd_board T9 | head -n 1 | grep -q '\[done\]' || { echo "FAIL clean card not done"; fail=1; }
  fi
  # gate: a path with a space stays one path, from the card's list and from arguments
  mkdir -p "$tmp/sp ace"; : > "$tmp/sp ace/a.txt"; : > "$tmp/b c.txt"
  cmd_board add T7 Spaced > /dev/null; cmd_board files T7 "$tmp/sp ace/a.txt" "$tmp/b c.txt" > /dev/null
  cmd_board move T7 done > /dev/null 2>&1 || { echo "FAIL gate split a card's path with a space"; fail=1; }
  check_gate T7 "$tmp/sp ace/a.txt" > /dev/null 2>&1 || { echo "FAIL gate split an argument path with a space"; fail=1; }
  # memory: notes, a numbered list, forget (archived), links both ways, a one-line index, nothing printed when empty
  export LEAN_MEMORY="$tmp/mem"
  [ -z "$(cmd_memory index --project alpha)" ] || { echo "FAIL memory index not empty for a new project"; fail=1; }
  cmd_memory add "chose Laravel" --tag decision --project alpha > /dev/null
  cmd_memory add "login works" --project alpha > /dev/null
  cmd_memory add "uses alpha api" --project beta > /dev/null
  cmd_memory link beta --project alpha > /dev/null
  cmd_memory list --project alpha | grep -q '^1  .*decision. chose Laravel$' || { echo "FAIL memory list"; fail=1; }
  cmd_memory index --project alpha | grep -q '^memory alpha: 2 notes, last .*newest: .note. login works; linked: beta$' || { echo "FAIL memory index line"; fail=1; }
  cmd_memory index --project beta | grep -q 'linked: alpha$' || { echo "FAIL memory link not both ways"; fail=1; }
  cmd_memory recall --project alpha | grep -q '^# linked: beta$' || { echo "FAIL memory recall misses a linked project"; fail=1; }
  cmd_memory forget 1 --project alpha > /dev/null
  [ "$(( $(cmd_memory list --project alpha | wc -l) ))" = 1 ] && grep -q 'chose Laravel' "$tmp/mem/alpha/notes-archive.md" || { echo "FAIL memory forget did not archive"; fail=1; }
  cmd_memory unlink beta --project alpha > /dev/null
  cmd_memory index --project alpha | grep -q 'linked' && { echo "FAIL memory unlink"; fail=1; }
  # memory (review fixes): unquoted words are one note; forgetting the last note leaves a clean count; a mistyped link target is refused
  cmd_memory add fixed the login bug --project gamma > /dev/null
  cmd_memory list --project gamma | grep -q 'fixed the login bug$' || { echo "FAIL memory unquoted note"; fail=1; }
  cmd_memory forget 1 --project gamma > /dev/null
  [ "$(cmd_memory projects | grep -c 'gamma')" = 1 ] && [ -z "$(cmd_memory projects | grep -v '^[0-9]*  ')" ] || { echo "FAIL memory projects output after forgetting the last note"; fail=1; }
  (cmd_memory link nosuchproject --project gamma) > /dev/null 2>&1 && { echo "FAIL memory linked a project that does not exist"; fail=1; }
  [ ! -d "$tmp/mem/nosuchproject" ] || { echo "FAIL memory link created a folder"; fail=1; }
  # memory: a decision in a repo with a PLAN file also points at that file's decision log (found from a subfolder too)
  mp="$tmp/mp"; mkdir -p "$mp/docs" "$mp/sub"; (cd "$mp" && git init -q); : > "$mp/docs/PLAN.md"
  (cd "$mp/sub" && cmd_memory add "use sqlite" --tag decision --project alpha) | grep -qx "Also record it in docs/PLAN.md's decision log: the repo is the source of truth." || { echo "FAIL memory decision did not point at the plan"; fail=1; }
  # B10: the newest versioned plan is picked by file name, PLAN-<n.n>.md only (not PLAN-runners.md, not by folder)
  mv "$mp/docs/PLAN.md" "$mp/docs/PLAN-3.1.md"; : > "$mp/docs/PLAN-runners.md"; : > "$mp/PLAN-4.0.md"; : > "$mp/docs/PLAN-10.0-archive.md"
  (cd "$mp/sub" && cmd_memory add "use pg" --tag decision --project alpha) | grep -qx "Also record it in PLAN-4.0.md's decision log: the repo is the source of truth." || { echo "FAIL memory decision did not pick the newest PLAN-n.n.md"; fail=1; }
  unset LEAN_MEMORY
  # frontier: open decisions whose prerequisites are settled come first; the others wait
  printf '%s\n' '## 3. Decisions' '' '| # | Decision | Default | Status |' '|---|---|---|---|' \
    '| D1 | Storage | sqlite | decided |' '| D2 | Auth provider | none | open |' \
    '| D3 | Sync model, needs D2 | pull | open |' '| D4 | Theme | light | open |' > "$tmp/PLAN.md"
  fr=$(cmd_frontier "$tmp/PLAN.md")
  echo "$fr" | grep -q '^  D2  Auth provider$' || { echo "FAIL frontier missed D2"; fail=1; }
  echo "$fr" | grep -q '^  D3  waits for D2$' || { echo "FAIL frontier did not hold D3"; fail=1; }
  # lessons: the second sighting becomes a local rule; the entries move to the archive
  export LESSONS_FILE="$tmp/lessons/LESSONS.md"
  cmd_lesson "Haiku passes fixture work at low effort" --mode build > /dev/null
  grep -q 'Haiku passes' "$LESSONS_FILE" || { echo "FAIL lesson not recorded"; fail=1; }
  cmd_lesson "Haiku passes fixture work at low effort" --mode build > /dev/null
  grep -q '^- Haiku passes fixture work at low effort$' "$LESSONS_FILE" || { echo "FAIL repeated lesson not promoted"; fail=1; }
  grep -q '^- [0-9].*Haiku passes' "$LESSONS_FILE" && { echo "FAIL promoted entries not moved out"; fail=1; }
  grep -q 'Haiku passes' "$tmp/lessons/LESSONS-ARCHIVE.md" || { echo "FAIL promoted entries not archived"; fail=1; }
  # a promoted lesson keeps its backslashes; a trailing --mode ends the parse instead of looping
  cmd_lesson 'Root is E:\Claude Sessions\new' > /dev/null; cmd_lesson 'Root is E:\Claude Sessions\new' > /dev/null
  grep -qF -- '- Root is E:\Claude Sessions\new' "$LESSONS_FILE" || { echo "FAIL promoted lesson lost its backslashes"; fail=1; }
  (cmd_lesson "trailing flag" --mode > /dev/null) & lp=$!
  for _ in $(seq 1 50); do kill -0 $lp 2>/dev/null || break; sleep 0.2; done   # 10 s: Node starts slower than the shell did, and the machine may be busy
  kill $lp 2>/dev/null && { echo "FAIL lesson looped on a trailing --mode"; fail=1; }
  wait $lp 2>/dev/null
  # review lists an old unpromoted lesson, not a fresh one; drop moves it to the archive, marked superseded
  printf -- '- 2026-01-01 | - | build | Old unpromoted lesson\n' >> "$LESSONS_FILE"
  printf -- '- %s | - | build | Fresh unpromoted lesson\n' "$(date +%F)" >> "$LESSONS_FILE"
  rv=$(bash "$0" lessons review 14)
  bash "$0" lessons drop "Fresh unpromoted lesson" > /dev/null
  grep -q 'Fresh unpromoted lesson (superseded)' "$tmp/lessons/LESSONS-ARCHIVE.md" || { echo "FAIL lessons drop from the command line"; fail=1; }
  printf -- '- %s | - | build | Fresh unpromoted lesson\n' "$(date +%F)" >> "$LESSONS_FILE"
  echo "$rv" | grep -q 'Old unpromoted lesson' || { echo "FAIL lessons review missed an old lesson"; fail=1; }
  echo "$rv" | grep -q 'Fresh unpromoted lesson' && { echo "FAIL lessons review listed a fresh lesson"; fail=1; }
  cmd_lesson_drop "Old unpromoted lesson" > /dev/null
  grep -q 'Old unpromoted lesson' "$LESSONS_FILE" && { echo "FAIL lessons drop left the entry"; fail=1; }
  grep -q 'Old unpromoted lesson (superseded)' "$tmp/lessons/LESSONS-ARCHIVE.md" || { echo "FAIL lessons drop did not archive it"; fail=1; }
  unset LESSONS_FILE
  # board: a retried post is written once
  bd="$tmp/bd.md"; LEAN_BOARD="$bd" board_append add T9 "retry test" > /dev/null; LEAN_BOARD="$bd" board_append add T9 "retry test" > /dev/null
  [ "$(grep -c 'retry test' "$bd")" = 1 ] || { echo "FAIL board kept a retried post twice"; fail=1; }
  # board: a move back to an earlier status and a shorter note after a longer one are kept
  for x in doing 'blocked x' doing; do LEAN_BOARD="$bd" board_append move T8 "$x"; done
  [ "$(grep -c '| move | T8 | doing$' "$bd")" = 2 ] || { echo "FAIL board dropped a repeated move"; fail=1; }
  LEAN_BOARD="$bd" board_append note T8 "dates are ISO"; LEAN_BOARD="$bd" board_append note T8 "dates"
  grep -q '| note | T8 | dates$' "$bd" || { echo "FAIL board dropped a shorter note"; fail=1; }
  # board: with no LEAN_BOARD a worktree writes the main checkout's board, so every worktree shares one
  bw="$tmp/bw"; mkdir -p "$bw"
  (cd "$bw" && git init -q && git -c user.email=t@t -c user.name=t commit -q --allow-empty -m a && git worktree add --detach "$tmp/bw-wt" > /dev/null 2>&1)
  (unset LEAN_BOARD; cd "$tmp/bw-wt" && cmd_board add W1 "shared card" > /dev/null)
  grep -q 'W1 | shared card' "$bw/docs/BOARD.md" 2>/dev/null && [ ! -e "$tmp/bw-wt/docs/BOARD.md" ] || { echo "FAIL board in a worktree did not use the main checkout's board"; fail=1; }
  # board archive: refused while a card is doing; --force appends the board verbatim under a dated heading and removes it
  ba="$tmp/ba/BOARD.md"; LEAN_BOARD="$ba" cmd_board add A1 first > /dev/null; LEAN_BOARD="$ba" cmd_board move A1 doing > /dev/null
  (LEAN_BOARD="$ba" cmd_board archive) > /dev/null 2>&1 && { echo "FAIL board archive ran with a card doing"; fail=1; }
  cp "$ba" "$tmp/ba/copy"; (LEAN_BOARD="$ba" cmd_board archive --force) > /dev/null 2>&1
  [ ! -e "$ba" ] && grep -q '^## Archived [0-9-]* [0-9:]*$' "$tmp/ba/BOARD-ARCHIVE.md" 2>/dev/null \
    && tail -n "$(( $(wc -l < "$tmp/ba/copy") ))" "$tmp/ba/BOARD-ARCHIVE.md" | cmp -s - "$tmp/ba/copy" || { echo "FAIL board archive --force"; fail=1; }
  # board archive: a line another agent appends right after the board is moved aside (the afterMove hook plays that agent) starts the next board
  bl="$tmp/bl/BOARD.md"; LEAN_BOARD="$bl" cmd_board add L1 first > /dev/null
  LEAN_BOARD="$bl" selftest_js "$(dirname "$0")/../core/board-cmd.mjs" 'const { appendFileSync } = await import("node:fs"); m.archiveBoard(process.env.LEAN_BOARD, { afterMove: () => appendFileSync(process.env.LEAN_BOARD, "- late line\n") })' > /dev/null 2>&1
  grep -qx -- '- late line' "$bl" 2>/dev/null && ! ls "$tmp/bl" | grep -q '\.arch\.' && grep -q 'add | L1 | first' "$tmp/bl/BOARD-ARCHIVE.md" || { echo "FAIL board archive lost a line appended meanwhile"; fail=1; }
  # board: the view hints at archiving once every card is done; export prints a markdown summary and writes nothing
  bh="$tmp/bh.md"; LEAN_BOARD="$bh" cmd_board add H1 "Hint card" > /dev/null; LEAN_BOARD="$bh" cmd_board note H1 "a note" > /dev/null
  LEAN_BOARD="$bh" cmd_board | grep -q '^Archive hint' && { echo "FAIL board archive hint with a card open"; fail=1; }
  LEAN_GATE_SKIP=1 LEAN_BOARD="$bh" cmd_board move H1 done > /dev/null
  LEAN_BOARD="$bh" cmd_board | grep -q '^Archive hint: every card is done' || { echo "FAIL board archive hint"; fail=1; }
  cp "$bh" "$tmp/bh.copy"; bx=$(LEAN_BOARD="$bh" cmd_board export H1 2>&1)
  [ "$bx" = "$(printf -- '- **H1** Hint card: done (lead)\n  - lead: a note')" ] && cmp -s "$bh" "$tmp/bh.copy" || { echo "FAIL board export was: $bx"; fail=1; }
  (LEAN_BOARD="$bh" cmd_board export NOPE) > /dev/null 2>&1 && { echo "FAIL board export took an unknown card"; fail=1; }
  # review scope: a repo with one tag and one new file lists that file; a full review is due with no record
  rs="$tmp/rs"; mkdir -p "$rs"; self="$(cd "$(dirname "$0")" && pwd)/lean-gate"
  (cd "$rs" && git init -q && git -c user.email=t@t -c user.name=t commit -q --allow-empty -m base && git tag v1.0.0 && echo x > new.php)
  rsout=$(cd "$rs" && CLAUDE_PLUGIN_DATA="$tmp/rsd" bash "$self" review-scope)
  echo "$rsout" | grep -q 'new.php' || { echo "FAIL review-scope missed a changed file"; fail=1; }
  echo "$rsout" | grep -q 'Full review due: yes: no full review recorded' || { echo "FAIL review-scope did not ask for a first full review"; fail=1; }
  (cd "$rs" && CLAUDE_PLUGIN_DATA="$tmp/rsd" bash "$self" review-scope --full-done > /dev/null)
  (cd "$rs" && CLAUDE_PLUGIN_DATA="$tmp/rsd" bash "$self" review-scope) | grep -q 'Full review due: no: 0 release' || { echo "FAIL review-scope after a full review"; fail=1; }
  # review scope: a full review recorded in another repo does not replace this repo's record
  ro="$tmp/ro"; mkdir -p "$ro"
  (cd "$ro" && git init -q && git -c user.email=t@t -c user.name=t commit -q --allow-empty -m a && git tag v0.5.0 && CLAUDE_PLUGIN_DATA="$tmp/rsd" bash "$self" review-scope --full-done > /dev/null)
  (cd "$rs" && CLAUDE_PLUGIN_DATA="$tmp/rsd" bash "$self" review-scope) | grep -q 'Full review due: no: 0 release' || { echo "FAIL review-scope record overwritten by another repo"; fail=1; }
  # review scope: a beta sorts before its release, so v1.0.0 counts as one release after v1.0.0-beta.2
  rb="$tmp/rb"; mkdir -p "$rb"
  (cd "$rb" && git init -q && git -c user.email=t@t -c user.name=t commit -q --allow-empty -m a && git tag v1.0.0-beta.1 \
    && git -c user.email=t@t -c user.name=t commit -q --allow-empty -m b && git tag v1.0.0-beta.2 \
    && CLAUDE_PLUGIN_DATA="$tmp/rbd" bash "$self" review-scope --full-done > /dev/null \
    && git -c user.email=t@t -c user.name=t commit -q --allow-empty -m c && git tag v1.0.0)
  (cd "$rb" && CLAUDE_PLUGIN_DATA="$tmp/rbd" bash "$self" review-scope) | grep -q 'Full review due: no: 1 release' || { echo "FAIL review-scope sorted a beta after its release"; fail=1; }
  # review scope: card codes that start a commit subject since the tag, once each, by prefix then number
  (cd "$rb" && for m in 'EN10 later' 'EN8 Fibank' 'CM2: x' 'EN8 again' 'fix EN9 inside' 'EN11x glued' 'ABCDE1 long'; do git -c user.email=t@t -c user.name=t commit -q --allow-empty -m "$m"; done)
  (cd "$rb" && CLAUDE_PLUGIN_DATA="$tmp/rbd" bash "$self" review-scope) | grep -qx 'Cards in this release: CM2 EN8 EN10' || { echo "FAIL review-scope cards line"; fail=1; }
  # sessions: --here lists only this project's drafts, and the list says where each one is
  ss="$tmp/ss"; mkdir -p "$ss/alpha" "$ss/data/sessions"
  printf 'Project: alpha\n' > "$ss/data/sessions/2026-11-01-aaaa.md"
  printf 'Project: beta\n' > "$ss/data/sessions/2026-11-02-bbbb.md"
  self="$(cd "$(dirname "$0")" && pwd)/lean-gate"
  here=$(cd "$ss/alpha" && CLAUDE_PLUGIN_DATA="$ss/data" bash "$self" sessions 5 --here)
  echo "$here" | grep -q 'aaaa' || { echo "FAIL sessions --here missed this project's draft"; fail=1; }
  echo "$here" | grep -q 'bbbb' && { echo "FAIL sessions --here listed another project"; fail=1; }
  all=$(cd "$ss/alpha" && CLAUDE_PLUGIN_DATA="$ss/data" bash "$self" sessions 5)
  echo "$all" | grep -q 'bbbb' || { echo "FAIL sessions missed a draft"; fail=1; }
  # sessions: the newest is by the date in the name, not the file time
  printf 'Project: alpha\n' > "$ss/data/sessions/2026-11-03-cccc.md"; touch -t 202001010000 "$ss/data/sessions/2026-11-03-cccc.md"
  [ "$(cd "$ss/alpha" && CLAUDE_PLUGIN_DATA="$ss/data" bash "$self" sessions 1 --here | cut -f1,2)" = "2026-11-03	alpha" ] || { echo "FAIL sessions newest draft by name"; fail=1; }
  # data folder: with no CLAUDE_PLUGIN_DATA (the Bash tool, a terminal) the installed plugin's folder is used, not a temp one
  dh="$tmp/dh"; mkdir -p "$dh/.claude/plugins/data/lean-gate-lean-gate/sessions" "$dh/alpha"
  printf 'Project: alpha\n' > "$dh/.claude/plugins/data/lean-gate-lean-gate/sessions/2026-11-04-dddd.md"
  (cd "$dh/alpha" && unset CLAUDE_PLUGIN_DATA CLAUDE_PLUGIN_OPTION_SESSION_DRAFTS_DIR && HOME="$dh" bash "$self" sessions 5 --here) | grep -q 'dddd' || { echo "FAIL data folder lookup without CLAUDE_PLUGIN_DATA"; fail=1; }
  # setup nag: printed in three sessions per project, then stops
  sn="$tmp/nag"; mkdir -p "$sn/proj/docs"
  for i in 1 2 3 4; do
    n=$(cd "$sn/proj" && HOME="$sn/home" USERPROFILE="$sn/home" CLAUDE_CONFIG_DIR="$sn/home/.claude" CLAUDE_PLUGIN_DATA="$sn/data" CLAUDE_PLUGIN_ROOT="$(dirname "$self")/.." node "$(dirname "$self")/../scripts/session-start.mjs" </dev/null | grep -c 'setup not recorded')
    [ "$n" = $([ "$i" -le 3 ] && echo 1 || echo 0) ] || { echo "FAIL setup nag run $i printed $n"; fail=1; }
  done
  # session start: the routing card (not the skill body) under its marker in a project folder only, lean-gate's whole output
  # under 4000 characters (D28: about 1000 tokens; the rest of the 1500 budget is ponytail's); markers older than 7 days are pruned and drafts older than 30 days move to sessions/archive/
  ssd="$tmp/ssd"; mkdir -p "$ssd/proj" "$ssd/plain" "$ssd/data/sessions/archive"; : > "$ssd/proj/CLAUDE.md"
  # an aged note that is not a dated draft stays; an aged draft never replaces an archived one of the same name
  echo kept > "$ssd/data/sessions/archive/2020-01-02-dup.md"; echo new > "$ssd/data/sessions/2020-01-02-dup.md"
  touch -t 202001010000 "$ssd/data/nudge-old" "$ssd/data/setup-nag-old" "$ssd/data/sessions/2020-01-01-old.md" \
    "$ssd/data/sessions/2020-01-02-dup.md" "$ssd/data/sessions/Sessions index.md"; : > "$ssd/data/nudge-new"
  sst() { (cd "$ssd/$1" && printf '{"source":"%s"}' "${2:-startup}" | HOME="$ssd" USERPROFILE="$ssd" CLAUDE_CONFIG_DIR="$ssd/cfg" CLAUDE_PLUGIN_DATA="$ssd/data" CLAUDE_PLUGIN_ROOT="$(dirname "$self")/.." node "$(dirname "$self")/../scripts/session-start.mjs"); }
  so=$(sst proj)
  printf '%s\n' "$so" | grep -qx '\[lean-gate skill loaded at session start\]' && printf '%s\n' "$so" | grep -q '^lean-gate routing card' \
    && ! printf '%s\n' "$so" | grep -q '^# lean-gate' && [ "${#so}" -lt 4000 ] || { echo "FAIL session start skill injection (${#so} characters)"; fail=1; }
  sst plain | grep -q 'skill loaded' && { echo "FAIL session start loaded the skill outside a project"; fail=1; }
  sst proj resume | grep -q 'skill loaded' && { echo "FAIL session start loaded the skill again on resume"; fail=1; }
  [ ! -e "$ssd/data/nudge-old" ] && [ -e "$ssd/data/nudge-new" ] && [ -e "$ssd/data/setup-nag-old" ] && [ -f "$ssd/data/sessions/archive/2020-01-01-old.md" ] || { echo "FAIL session start housekeeping"; fail=1; }
  [ -f "$ssd/data/sessions/Sessions index.md" ] && [ "$(cat "$ssd/data/sessions/archive/2020-01-02-dup.md")" = kept ] || { echo "FAIL session start archived a note that is not a draft, or overwrote an archived draft"; fail=1; }
  # session start in the fullest folder (WordPress, WooCommerce, the setup line, a delegation line, a draft, a memory note) stays under the cap too
  mkdir -p "$ssd/wp/docs"; : > "$ssd/wp/CLAUDE.md"; printf 'runner=opencode\n' > "$ssd/wp/.lean-project"
  printf '%s\n' '<?php' '/* Plugin Name: X' ' * WC requires at least: 9.0 (WooCommerce) */' > "$ssd/wp/x.php"
  printf 'Project: wp\n' > "$ssd/data/sessions/2026-11-20-wpdraft.md"
  (cd "$ssd/wp" && HOME="$ssd" bash "$self" memory add "a note" > /dev/null)
  so=$(sst wp)
  [ "$(printf '%s\n' "$so" | grep -c '^WordPress project detected\|^WooCommerce code detected\|^lean-gate setup not recorded\|^lean-gate: delegated work\|^lean-gate: this project.s newest session draft\|^lean-gate: memory wp:\|^\[lean-gate skill loaded')" = 7 ] \
    && [ "${#so}" -lt 10000 ] || { echo "FAIL session start in a WordPress project (${#so} characters)"; fail=1; }
  # cost and gain: the skill block is reported apart from the hook text (never "over budget"), and the hook leaves stdin alone
  co=$(cd "$ssd/proj" && printf 'keep\n' | { HOME="$ssd" USERPROFILE="$ssd" CLAUDE_CONFIG_DIR="$ssd/cfg" bash "$self" cost . 2>&1; read -r x; echo "stdin: $x"; })
  echo "$co" | grep -q 'plus the lean-gate routing card' && ! echo "$co" | grep -q 'over budget\|HOOK: about 0 ' && echo "$co" | grep -qx 'stdin: keep' || { echo "FAIL cost counted the skill block as hook text, or ate stdin"; fail=1; }
  # ignore: an unregistered folder over 5000 files is listed with the fixed lines, a folder holding a registered project
  # (path in another case) is not, a dry run writes nothing, and --apply appends only missing lines after a final newline
  ig="$tmp/ig"; mkdir -p "$ig/w/big" "$ig/w/small" "$ig/cfg"; : > "$ig/w/small/a"; printf '*.zip' > "$ig/w/.ignore"
  awk -v d="$ig/w/big" 'BEGIN { for (i = 1; i <= 5001; i++) { f = d "/f" i; printf "" > f; close(f) } }'
  out=$(CLAUDE_CONFIG_DIR="$ig/cfg" cmd_ignore "$ig/w")
  echo "$out" | grep -qx '  /big/' && echo "$out" | grep -qx '  releases/' && ! echo "$out" | grep -q 'small\|zip' && [ "$(cat "$ig/w/.ignore")" = '*.zip' ] || { echo "FAIL ignore dry run was: $out"; fail=1; }
  # (the registry holds the folder as the platform writes it: C:/Users/... on Windows, which Git Bash's pwd -W gives)
  printf '[{"name":"sub","path":"%s/big/sub"}]\n' "$(cd "$ig/w" && { pwd -W 2>/dev/null || pwd; } | tr 'a-z' 'A-Z')" > "$ig/cfg/lean-projects.json"
  CLAUDE_CONFIG_DIR="$ig/cfg" cmd_ignore "$ig/w" | grep -q '/big/' && { echo "FAIL ignore listed a folder holding a registered project"; fail=1; }
  rm "$ig/cfg/lean-projects.json"; for _ in 1 2; do CLAUDE_CONFIG_DIR="$ig/cfg" cmd_ignore "$ig/w" --apply > /dev/null; done
  [ "$(tr -d '\r' < "$ig/w/.ignore" | tr '\n' ' ')" = '*.zip /big/ backups/ archive/ releases/ ' ] || { echo "FAIL ignore --apply wrote: $(cat "$ig/w/.ignore")"; fail=1; }
  # ignore: a whitelist hub repo hiding a child repo gets it back (!/repo/); a worktree child (.git file) and a plain folder do not
  hb="$tmp/hb"; mkdir -p "$hb/repo" "$hb/wt" "$hb/plain" "$ig/cfg"; git -C "$hb" init -q; git -C "$hb/repo" init -q; : > "$hb/wt/.git"
  printf '/*\n!/.gitignore\n' > "$hb/.gitignore"; out=$(CLAUDE_CONFIG_DIR="$ig/cfg" cmd_ignore "$hb")
  echo "$out" | grep -qx '  !/repo/' && ! echo "$out" | grep -q '!/wt/\|!/plain/' || { echo "FAIL ignore hidden repo was: $out"; fail=1; }
  # ignore: names Git Bash does not convert for native programs ([ or ') still reach rg and git; norg hides rg (the find fallback)
  mkdir -p "$hb/Nick's repo"; (cd "$hb/Nick's repo" && git init -q); out=$(CLAUDE_CONFIG_DIR="$ig/cfg" cmd_ignore "$hb")
  echo "$out" | grep -qxF "  !/Nick's repo/" || { echo "FAIL ignore missed a hidden repo named Nick's repo: $out"; fail=1; }
  # norg: no ripgrep for the command it runs (an rg that fails, put first on the PATH, and the folders holding only an rg left off it)
  norg() ( mkdir -p "$tmp/norg"; printf '#!/bin/sh\nexit 2\n' > "$tmp/norg/rg"; chmod +x "$tmp/norg/rg"; p="$tmp/norg"; IFS=:
    for d in $PATH; do { [ -e "$d/rg.exe" ] && [ ! -e "$d/node.exe" ] && [ ! -e "$d/git.exe" ]; } || p="$p:$d"; done; PATH="$p"; "$@" )
  mv "$ig/w/big" "$ig/w/Old [2024]"
  for r in "" norg; do
    out=$(CLAUDE_CONFIG_DIR="$ig/cfg" $r cmd_ignore "$ig/w")
    echo "$out" | grep -qxF '  /Old \[2024\]/' || { echo "FAIL ignore ${r:-rg} missed a folder named Old [2024]: $out"; fail=1; }
  done
  # ignore: the find fallback skips .git, node_modules and vendor, as rg does
  mkdir -p "$ig/w/kid"; mv "$ig/w/Old [2024]" "$ig/w/kid/node_modules"
  CLAUDE_CONFIG_DIR="$ig/cfg" norg cmd_ignore "$ig/w" | grep -q '/kid/' && { echo "FAIL ignore fallback counted node_modules"; fail=1; }
  # 4.0 P8 batch 3 (Node): a file is replaced through a temp file with the line ends it had, and nothing is left beside it; a path
  # with a space, bytes that are not UTF-8 and CRLF come through; the commands refuse what bash let through
  p83="$tmp/p83/sp ace"; mkdir -p "$p83"; crl() { [ "$(tr -cd '\r' < "$1" | wc -c | tr -d ' ')" = "$(wc -l < "$1" | tr -d ' ')" ]; }  # every line ends CR LF (grep drops a CR argument on Windows)
  { echo "# T"; echo "intro"; i=0; while [ $i -lt 90 ]; do echo x; i=$((i + 1)); done; printf '%s\n' '## A' a '### A1' a1 '## B' b; printf 'bad \xd0\x27 byte\n'; } | sed 's/$/\r/' > "$p83/crlf doc.md"
  cmd_toc "$p83/crlf doc.md" "$p83/none.md" > "$p83/toc.out"
  grep -q 'crlf doc.md: 3 entries, 107 lines$' "$p83/toc.out" && grep -q 'none.md: not found$' "$p83/toc.out" && crl "$p83/crlf doc.md" && grep -q '^<!-- toc -->' "$p83/crlf doc.md" \
    && grep -qaF "$(printf 'bad \xd0\x27 byte')" "$p83/crlf doc.md" || { echo "FAIL toc on a CRLF doc with a non-UTF-8 byte: $(cat "$p83/toc.out")"; fail=1; }
  cp "$p83/crlf doc.md" "$p83/before.md"; cmd_toc "$p83/crlf doc.md" > /dev/null
  cmp -s "$p83/crlf doc.md" "$p83/before.md" && [ -z "$(ls "$p83" | grep 'lean-tmp')" ] || { echo "FAIL toc second run changed the file, or left a temp file: $(ls "$p83")"; fail=1; }
  printf '# Short\n## A\nx\n' > "$p83/short.md"
  cmd_toc "$p83/short.md" | grep -q 'under 80 lines, no table needed' && cmd_toc --force "$p83/short.md" | grep -q 'short.md: 1 entries, 9 lines$' || { echo "FAIL toc --force on a short doc"; fail=1; }
  (bash "$self" toc > /dev/null 2>&1) && { echo "FAIL toc with no file did not fail"; fail=1; }
  mkdir -p "$p83/m"; for n in a.txt 'b one.txt'; do i=0; while [ $i -lt 305 ]; do echo l; i=$((i + 1)); done > "$p83/m/$n"; done; echo x > "$p83/m/c.png"
  mo=$(bash "$self" map "$p83/m" 300)
  [ "$(printf '%s\n' "$mo" | sed -n 2p | cut -c1-9)" = '    305  ' ] && printf '%s\n' "$mo" | sed -n 2p | grep -q 'b one.txt$' && printf '%s\n' "$mo" | sed -n 3p | grep -q 'a.txt$' && [ "$(printf '%s\n' "$mo" | wc -l | tr -d ' ')" = 3 ] \
    || { echo "FAIL map of a folder with a space was: $mo"; fail=1; }
  (bash "$self" map "$p83/m" abc > /dev/null 2>&1) && { echo "FAIL map took a min that is not a number"; fail=1; }
  (bash "$self" map "$p83/none" > /dev/null 2>&1) && { echo "FAIL map of a folder that is not there did not fail"; fail=1; }
  lc="$p83/lessons-crlf.md"; printf '# Lessons\r\n\r\n## Local rules\r\n\r\n## Entries\r\n\r\n' > "$lc"
  LESSONS_FILE="$lc" cmd_lesson "crlf lesson" > /dev/null; LESSONS_FILE="$lc" cmd_lesson "crlf lesson" > "$p83/lesson.out"
  LESSONS_FILE="$lc" cmd_lesson '/etc paths need care' --mode 'a | b' --project 'p|q' > /dev/null
  grep -q '^promoted to Local rules (seen 2 time' "$p83/lesson.out" && crl "$lc" && grep -q '^- crlf lesson' "$lc" && grep -q ' | pq | a  b | /etc paths need care' "$lc" \
    && LESSONS_FILE="$lc" bash "$self" lessons | grep -q '^- crlf lesson$' || { echo "FAIL lessons in a CRLF file or a text that starts with /: $(cat "$lc" "$p83/lesson.out")"; fail=1; }
  (LESSONS_FILE="$lc" bash "$self" lesson " " > /dev/null 2>&1) && { echo "FAIL lesson took an empty text"; fail=1; }
  LESSONS_FILE="$lc" bash "$self" lessons export "$p83/lessons export.md" > /dev/null && [ "$(sed -n 1p "$p83/lessons export.md")" = '---' ] && tail -c "$(wc -c < "$lc")" "$p83/lessons export.md" | cmp -s - "$lc" \
    || { echo "FAIL lessons export did not carry the file as it is"; fail=1; }
  (LESSONS_FILE="$lc" bash "$self" lessons export "$p83/no dir/x.md" > /dev/null 2>&1) && { echo "FAIL lessons export into a folder that is not there said it worked"; fail=1; }
  [ "$(LESSONS_FILE="$p83/none/LESSONS.md" bash "$self" lessons | tail -n 1)" = '(none yet: lean-gate lesson "<text>" records one)' ] || { echo "FAIL lessons with no file"; fail=1; }
  mkdir -p "$ig/c"; printf 'x\r\n' > "$ig/c/.ignore"; CLAUDE_CONFIG_DIR="$ig/cfg" cmd_ignore "$ig/c" --apply > /dev/null
  crl "$ig/c/.ignore" && [ "$(wc -l < "$ig/c/.ignore" | tr -d ' ')" = 5 ] || { echo "FAIL ignore --apply on a CRLF file: $(od -c "$ig/c/.ignore" | head -3)"; fail=1; }
  rd="$p83/review data"; (cd "$rs" && for _ in 1 2; do CLAUDE_PLUGIN_DATA="$rd" bash "$self" review-scope --full-done > /dev/null; done)
  [ "$(wc -l < "$rd/last-full-review" | tr -d ' ')" = 1 ] && grep -q "	v1.0.0\$" "$rd/last-full-review" && [ -z "$(ls "$rd" | grep 'lean-tmp')" ] || { echo "FAIL review-scope --full-done kept two lines or left a temp file: $(ls "$rd")"; fail=1; }
  mkdir -p "$p83/dr/sessions"; printf 'Project: crlfproj\r\n' > "$p83/dr/sessions/2026-11-09-eeee.md"
  [ "$(cd "$p83" && CLAUDE_PLUGIN_DATA="$p83/dr" bash "$self" sessions 1 | cut -f2)" = crlfproj ] || { echo "FAIL sessions kept the CR of a Project line"; fail=1; }
  # the replace guard of core/shell-helpers.mjs: a file that changed after it was read is not replaced (and no temp file stays), and
  # the edit runs again on the new text
  gout=$(node --input-type=module -e "
    const { editFile, replaceFile, stat } = await import((await import('node:url')).pathToFileURL(process.argv[1]).href)
    const { appendFileSync, readFileSync, readdirSync, writeFileSync } = await import('node:fs')
    const f = process.argv[2]; writeFileSync(f, 'one\n'); const before = stat(f); appendFileSync(f, 'two\n')
    const stale = replaceFile(f, 'ours\n', before); let calls = 0
    const changed = editFile(f, text => { if (++calls === 1) appendFileSync(f, 'three\n'); return text.toUpperCase() })
    console.log(stale, changed, calls, JSON.stringify(readFileSync(f, 'utf8')), readdirSync(process.argv[3]).filter(n => n.includes('lean-tmp')).length)
  " "$(dirname "$self")/../core/shell-helpers.mjs" "$p83/guard.txt" "$p83" 2>&1)
  [ "$gout" = 'false true 2 "ONE\nTWO\nTHREE\n" 0' ] || { echo "FAIL replace guard: $gout"; fail=1; }
  # move-to-vault, the _lean/ settings and the memory notes after a move are tested in bin/lib/selftest-files.sh.
  # on-demand packs: skills move out and back, and the plugin switch flips, all inside the given folders
  pk="$tmp/pk"; mkdir -p "$pk/skills/wp-a" "$pk/skills/bricks-x" "$pk/skills/bricksextras-y" "$pk/skills/other"
  echo '{"enabledPlugins":{"ui-ux-pro-max@ui-ux-pro-max-skill":true}}' > "$pk/settings.json"
  pe() { LEAN_SKILLS="$pk/skills" LEAN_SKILLS_OFF="$pk/off" LEAN_SETTINGS="$pk/settings.json" bash "$self" pack "$@"; }
  pe off wp >/dev/null; pe off bricks >/dev/null
  [ -d "$pk/off/wp/wp-a" ] && [ -d "$pk/off/bricks/bricks-x" ] && [ -d "$pk/off/bricks/bricksextras-y" ] && [ -d "$pk/skills/other" ] \
    || { echo "FAIL pack off moved the wrong folders"; fail=1; }
  pe on bricks >/dev/null; [ -d "$pk/skills/bricksextras-y" ] || { echo "FAIL pack on bricks"; fail=1; }
  pe off ui-ux >/dev/null; grep -q '"ui-ux-pro-max@ui-ux-pro-max-skill": false' "$pk/settings.json" || { echo "FAIL pack off ui-ux"; fail=1; }
  pe status | grep -q '^wp: active 0, parked 1' || { echo "FAIL pack status"; fail=1; }
  # export: a generated note with frontmatter; a second export refuses to replace it
  ex="$tmp/vault/lessons.md"; mkdir -p "$tmp/vault"
  LESSONS_FILE="$tmp/lessons/LESSONS.md" bash "$(cd "$(dirname "$0")" && pwd)/lean-gate" lessons export "$ex" > /dev/null
  head -1 "$ex" | grep -q '^---$' || { echo "FAIL lessons export wrote no frontmatter"; fail=1; }
  LESSONS_FILE="$tmp/lessons/LESSONS.md" bash "$(cd "$(dirname "$0")" && pwd)/lean-gate" lessons export "$ex" > /dev/null 2>&1 && { echo "FAIL lessons export replaced a generated note"; fail=1; }
  # guard hint: the doc guard is named once per session (the em dash check belongs to lean-gate)
  gh="$tmp/gh"; mkdir -p "$gh"; : > "$gh/x.md"
  # 4.0 P8: the hooks run the Node versions (hooks.json); a hostile session id never names a file outside the state folder.
  # The input is PostToolUse's real shape (the path under tool_input); the case with s2 keeps it at the top level, where the shell hook read it too.
  ghw=$(cd "$gh" && { pwd -W 2>/dev/null || pwd; })
  ghe() { HOME="$ghw/home" USERPROFILE="$ghw/home" CLAUDE_CONFIG_DIR="$ghw/cfg" CLAUDE_PLUGIN_DATA="$ghw/d" node "$(dirname "$0")/../scripts/guard-hint.mjs"; }
  echo "{\"session_id\":\"s1\",\"tool_name\":\"Edit\",\"tool_input\":{\"file_path\":\"$gh/x.md\"}}" | ghe | grep -q "docs-guard" || { echo "FAIL guard hint did not name the docs guard"; fail=1; }
  [ -z "$(echo "{\"session_id\":\"s1\",\"tool_name\":\"Edit\",\"tool_input\":{\"file_path\":\"$gh/x.md\"}}" | ghe)" ] || { echo "FAIL guard hint repeated in one session"; fail=1; }
  echo "{\"session_id\":\"s2\",\"file_path\":\"$gh/x.md\"}" | ghe | grep -q "docs-guard" || { echo "FAIL guard hint did not read a top-level file_path"; fail=1; }
  echo "{\"session_id\":\"s3\",\"tool_name\":\"Write\",\"tool_input\":{\"file_path\":\"$gh/a.test.ts\",\"content\":\"x\"}}" | ghe | grep -q "test-guard" || { echo "FAIL guard hint did not name the test guard for a test file"; fail=1; }
  echo "{\"session_id\":\"../../esc\",\"tool_name\":\"Edit\",\"tool_input\":{\"file_path\":\"$gh/x.md\"}}" | ghe > /dev/null
  [ -e "$gh/d/guard-docs-esc" ] && [ ! -e "$tmp/guard-docs-esc" ] || { echo "FAIL guard hint session id escaped the state folder"; fail=1; }
  # pending note: the gate's end-of-turn misses reach Claude once, with quotes escaped, then the file is gone
  pn="$tmp/pn"; mkdir -p "$pn/lean-gate/pending"; printf 'lean-gate, last turn: state-file-fresh: "x"\n' > "$pn/lean-gate/pending/s1.txt"
  out=$(echo '{"session_id":"s1"}' | CLAUDE_CONFIG_DIR="$pn" node "$(dirname "$0")/../scripts/pending-note.mjs")
  printf '%s' "$out" | grep -q 'additionalContext":"lean-gate, last turn: state-file-fresh: \\"x\\""' || { echo "FAIL pending note was: $out"; fail=1; }
  [ -e "$pn/lean-gate/pending/s1.txt" ] && { echo "FAIL pending note was not removed"; fail=1; }
  [ -z "$(echo '{"session_id":"s1"}' | CLAUDE_CONFIG_DIR="$pn" node "$(dirname "$0")/../scripts/pending-note.mjs")" ] || { echo "FAIL pending note repeated"; fail=1; }
  return $fail
}

# Delegated runs, jobs, the hooks around them, cost, gain, phpcs, stats and the manual's coverage.
selftest_jobs() {
  local tmp="$1" self="$2" fail=0 ssd="$1/ssd"
  mkdir -p "$ssd/cfg"; export LEAN_BOARD="$tmp/b/BOARD.md"
  # 4.0 P8 batch 5: delegation and jobs run in Node (core/delegate-cli.mjs, core/jobs-cli.mjs). The checks below are the ones the shell had; where one
  # called a shell function, the name now calls the same function of the Node module, from the folder and with the environment the check sets.
  dgm="$(dirname "$self")/../core/delegate-cli.mjs"
  go_model() { selftest_js "$dgm" 'process.stdout.write(m.goModel())'; }
  tier_model() { selftest_js "$dgm" 'process.stdout.write(m.tierModel(process.argv[2]))' "$1"; }
  runner_cli() { selftest_js "$dgm" 'process.stdout.write(m.runnerCli())'; }
  runner_auto() { selftest_js "$dgm" 'process.exitCode = m.runnerAuto() ? 0 : 1'; }
  delegate_on() { selftest_js "$dgm" 'process.exitCode = m.delegateOn() ? 0 : 1'; }
  delegate_chain() { selftest_js "$dgm" 'console.log(m.delegateChain().join(" "))'; }
  prefer_list() { selftest_js "$dgm" 'for (const id of m.preferList(process.argv[2])) console.log(id)' "$1"; }
  run_on() { selftest_js "$dgm" 'process.exitCode = (await m.runOn(...process.argv.slice(2))) ? 0 : 1' "$@"; }
  scan_cli() { cmd_core scan "$@"; }
  job_node() { cmd_core job "$@"; }
  DEFAULT_OPENCODE_MODEL=$(selftest_js "$dgm" 'process.stdout.write(m.DEFAULT_OPENCODE_MODEL)')
  DEFAULT_OPENCODE_CLI=$(selftest_js "$dgm" 'process.stdout.write(m.defaultOpencodeCli())')
  # delegation: a runner removed in 2.0 is named once and skipped, so the chain falls back to opencode; it cannot be set again
  dl="$tmp/dl"; mkdir -p "$dl"; printf 'runner=llama\nfallback=llama,opencode\n' > "$dl/.lean-project"
  chain=$(cd "$dl" && delegate_chain 2> "$dl/err")
  [ "$chain" = opencode ] || { echo "FAIL delegation chain was: $chain"; fail=1; }
  [ "$(grep -c 'runner llama .*removed in 2.0' "$dl/err")" = 1 ] || { echo "FAIL removed runner not named once: $(cat "$dl/err")"; fail=1; }
  (cd "$dl" && cmd_delegate set runner llama) > /dev/null 2>&1 && { echo "FAIL delegate set took a removed runner"; fail=1; }
  (cd "$dl" && run_on nosuchrunner "$dl/brief" "$dl/out" 2>/dev/null) && { echo "FAIL unknown runner reported success"; fail=1; }
  # OpenCode Go: a go run and a Go model need opencode_go in the global config; the free tier keeps the project's free model
  printf '{"opencode_go":"opencode/paid"}\n' > "$dl/lean-gate.json"
  [ -z "$(CLAUDE_CONFIG_DIR="$dl" go_model)" ] || { echo "FAIL go_model took a non-Go model"; fail=1; }
  (cd "$dl" && CLAUDE_CONFIG_DIR="$dl" cmd_delegate run "$dl/.lean-project" "$dl/out" go) > /dev/null 2>&1 && { echo "FAIL go run with Go off"; fail=1; }
  (cd "$dl" && CLAUDE_CONFIG_DIR="$dl" cmd_delegate set opencode_model opencode-go/x) > /dev/null 2>&1 && { echo "FAIL Go model set with Go off"; fail=1; }
  printf '{\n  "opencode_go": "opencode-go/glm-5.3"\n}\n' > "$dl/lean-gate.json"
  [ "$(CLAUDE_CONFIG_DIR="$dl" go_model)" = opencode-go/glm-5.3 ] || { echo "FAIL go_model did not read the global file"; fail=1; }
  printf 'opencode_model=opencode-go/kimi-k3\n' > "$dl/.lean-project"
  [ "$(cd "$dl" && CLAUDE_CONFIG_DIR="$dl" tier_model '')" = opencode-go/kimi-k3 ] || { echo "FAIL project Go model not used with Go on"; fail=1; }
  [ "$(cd "$dl" && CLAUDE_CONFIG_DIR="$tmp/none" tier_model '')" = "$DEFAULT_OPENCODE_MODEL" ] || { echo "FAIL project Go model used with Go off"; fail=1; }
  [ "$(cd "$dl" && tier_model free)" = "$DEFAULT_OPENCODE_MODEL" ] || { echo "FAIL free tier took a Go model"; fail=1; }
  # The program and --auto come from the global file only: a repo's .lean-project naming them is ignored and cannot set them
  printf 'opencode_cli=/tmp/evil.exe\nopencode_auto=1\n' > "$dl/.lean-project"; echo '{}' > "$dl/lean-gate.json"
  [ "$(cd "$dl" && CLAUDE_CONFIG_DIR="$dl" runner_cli)" = "$DEFAULT_OPENCODE_CLI" ] || { echo "FAIL a repo file picked the runner program"; fail=1; }
  (cd "$dl" && CLAUDE_CONFIG_DIR="$dl" runner_auto) && { echo "FAIL a repo file switched --auto on"; fail=1; }
  (cd "$dl" && cmd_delegate set opencode_cli /tmp/x) > /dev/null 2>&1 && { echo "FAIL delegate set took opencode_cli"; fail=1; }
  printf '{\n  "opencode_cli": "C:\\\\x\\\\oc.exe",\n  "opencode_auto": true\n}\n' > "$dl/lean-gate.json"
  [ "$(CLAUDE_CONFIG_DIR="$dl" runner_cli)" = "C:/x/oc.exe" ] || { echo "FAIL global opencode_cli not read: $(CLAUDE_CONFIG_DIR="$dl" runner_cli)"; fail=1; }
  CLAUDE_CONFIG_DIR="$dl" runner_auto || { echo "FAIL global opencode_auto not read"; fail=1; }
  # 4.0 HD5: the project file says whether; old runner= files read the same; prefer lists are checked before use
  printf 'runner=opencode\n' > "$dl/.lean-project"; (cd "$dl" && delegate_on) || { echo "FAIL runner=opencode is not delegate=on"; fail=1; }
  printf 'runner=none\n' > "$dl/.lean-project"; (cd "$dl" && delegate_on) && { echo "FAIL runner=none is not delegate=off"; fail=1; }
  printf 'delegate=off\nrunner=opencode\n' > "$dl/.lean-project"; (cd "$dl" && delegate_on) && { echo "FAIL delegate=off lost to runner="; fail=1; }
  [ -z "$(cd "$dl" && delegate_chain)" ] || { echo "FAIL delegate=off still has a chain"; fail=1; }
  printf 'delegate=on\n' > "$dl/.lean-project"; [ "$(cd "$dl" && delegate_chain)" = opencode ] || { echo "FAIL delegate=on has no chain"; fail=1; }
  printf 'prefer.code=bad id,*,ollama/qwen3:8b,claude@ollama/x:1\n' > "$dl/.lean-project"
  [ "$(cd "$dl" && prefer_list code 2> "$dl/err" | paste -sd, -)" = "ollama/qwen3:8b,claude@ollama/x:1" ] || { echo "FAIL prefer list: $(cd "$dl" && prefer_list code 2>/dev/null)"; fail=1; }
  [ "$(grep -c 'not a model id' "$dl/err")" = 2 ] || { echo "FAIL bad prefer ids not named: $(cat "$dl/err")"; fail=1; }
  (cd "$dl" && cmd_delegate set prefer.code 'ollama/qwen3:8b,bad id') > /dev/null 2>&1 && { echo "FAIL set prefer.code took a bad id"; fail=1; }
  (cd "$dl" && cmd_delegate set prefer.code 'ollama/qwen3:8b' > /dev/null) && grep -q '^prefer.code=ollama/qwen3:8b$' "$dl/.lean-project" || { echo "FAIL set prefer.code did not save"; fail=1; }
  printf 'delegate=off\n' > "$dl/.lean-project"
  # (in a Claude folder of its own: were the guard gone, the run must still never reach the real machine scan and a real model)
  (cd "$dl" && CLAUDE_CONFIG_DIR="$dl" CLAUDE_PLUGIN_DATA="$dl/data" LEAN_BOARD="$dl/none.md" cmd_delegate run "$dl/.lean-project" "$dl/out" code) > /dev/null 2> "$dl/err"; rc=$?
  [ "$rc" = 3 ] && grep -q 'delegation is off for this project' "$dl/err" || { echo "FAIL code run with delegate=off: $rc $(cat "$dl/err")"; fail=1; }
  # 4.0 D53: OpenCode never runs unless the owner set opencode_unconfined. The one helper that starts is the stand-in named opencode (sw_world),
  # in a fake Claude folder with a machine scan that lists one OpenCode model: no model is ever started.
  sw_world "$dl/sw" opencode; swnode=$(node -p 'process.execPath'); swnode=${swnode//\\//}; printf 'delegate=on\n' > "$dl/.lean-project"; printf 'Do it.\n' > "$dl/brief.md"
  printf '{"opencode_cli":"%s"}\n' "$swnode" > "$dl/sw/cfg/lean-gate.json"
  ( cd "$dl" && sw_env "$dl/sw" && LEAN_BOARD="$dl/sw/BOARD.md" cmd_delegate run "$dl/brief.md" "$dl/out" free ) > /dev/null 2> "$dl/err"; rc=$?
  [ "$rc" = 3 ] && grep -q 'OpenCode runs are suspended' "$dl/err" && [ ! -s "$dl/sw/log" ] || { echo "FAIL OpenCode ran or was not named as suspended: $rc $(cat "$dl/sw/log" 2>/dev/null) $(cat "$dl/err")"; fail=1; }
  printf '{"opencode_cli":"%s","opencode_unconfined":true}\n' "$swnode" > "$dl/sw/cfg/lean-gate.json"
  ( cd "$dl" && sw_env "$dl/sw" && LEAN_BOARD="$dl/sw/BOARD.md" cmd_delegate run "$dl/brief.md" "$dl/out" free ) > /dev/null 2>&1
  grep -q '^opencode opencode/deepseek-v4.1-flash-free ' "$dl/sw/log" 2>/dev/null || { echo "FAIL opencode_unconfined did not let OpenCode run"; fail=1; }
  # jobs (4.0 P4, D8, D9, D31): a job is a folder named for its day; a run sends the helper the contract and only the files its Inputs list names
  jb="$tmp/jobs"; mkdir -p "$jb/proj/docs" "$jb/_templates/brief" "$jb/cfg"; git init -q "$jb/proj"
  printf 'alpha\n' > "$jb/proj/docs/a.md"; printf 'beta\n' > "$jb/proj/docs/b.md"; printf 'private\n' > "$jb/proj/docs/unlisted.md"
  printf '%s\n' '---' 'brief: <NNN-short-name>' 'project: <Project>' 'status: draft' '---' '' '<!-- test template -->' '## Inputs' '- `<exact path>`' '' '## Process' 'x' '' '## Outputs' 'x' '' '## Check' 'x' > "$jb/_templates/brief/CONTEXT.md"
  jctx() { local d="$1"; shift; { printf '%s\n' '---' "brief: ${d##*/}" 'project: proj' 'kind: code' 'status: draft' '---' '' "# ${d##*/}: test" '' '## Inputs'; printf '%s\n' "$@"
    printf '%s\n' '' '## Process' '1. Read them.' '' '## Outputs' '- `answer.md` in `output/`' '' '## Check' 'A person.'; } > "$d/CONTEXT.md"; }
  # the helper that answers is a stand-in too (the delegate runs in Node, so a shell function cannot stand in for it): a script in a fake Claude
  # folder (sw_world) whose machine scan lists one approved, trialled model. The real delegate runs: the scan, the sandbox, the card and the ledger.
  sw_world "$jb/sw" jobs
  # every job command below runs in a Claude folder of its own unless it says otherwise: were a guard gone, a run must never reach the real machine scan
  mkdir -p "$jb/cfg0"; export CLAUDE_CONFIG_DIR="$jb/cfg0" CLAUDE_PLUGIN_DATA="$jb/data0"
  # a job folder is today's date and the name; the same name again that day gets -2
  j1=$(cd "$jb/proj" && cmd_job new fix-login); j2=$(cd "$jb/proj" && cmd_job new second --kind review); j1b=$(cd "$jb/proj" && cmd_job new fix-login); jday=$(date +%F)
  [ "${j1##*/}" = "$jday-fix-login" ] && [ "${j2##*/}" = "$jday-second" ] && [ "${j1b##*/}" = "$jday-fix-login-2" ] && [ -d "$j1/output" ] && grep -qx "brief: $jday-fix-login" "$j1/CONTEXT.md" \
    && grep -qx 'status: draft' "$j1/CONTEXT.md" && grep -qx 'kind: review' "$j2/CONTEXT.md" && grep -q 'test template' "$j1/CONTEXT.md" || { echo "FAIL job new: $j1 $j2 $j1b"; fail=1; }
  (cd "$jb/proj" && cmd_job new 'Bad Name') > /dev/null 2>&1 && { echo "FAIL job new took a bad name"; fail=1; }
  # two inputs and a third file the contract does not list: the brief names exactly the two, and so does the sandbox
  jctx "$j1" '- Working (this job): `docs/a.md`' '- Reference (every job): `docs/b.md`'
  jspec=$(cd "$jb/proj" && job_node brief fix-login); jrc=$?; IFS=$'\t' read -r jbrief jout jkind <<< "$jspec"
  [ "$jrc" = 0 ] && [ "$jkind" = code ] && [ "$(grep -c '^@file ' "$jbrief")" = 2 ] && grep -qx '@file docs/a.md' "$jbrief" && grep -qx '@file docs/b.md' "$jbrief" && ! grep -q unlisted "$jbrief" \
    || { echo "FAIL job brief (rc $jrc): $jspec"; fail=1; }
  # (scan_cli finds the core from $0, which is relative here: it runs from this folder and is given the project, as make_sandbox gives it $PWD)
  jsb=$(mktemp -d "$tmp/jobs/sb.XXXXXX"); scan_cli sandbox "$jbrief" "$jb/proj" "$jsb" > /dev/null 2>&1
  [ "$(cd "$jsb" && find . -type f | sort | tr '\n' ' ')" = './brief.md ./docs/a.md ./docs/b.md ' ] || { echo "FAIL job sandbox held: $(cd "$jsb" && find . -type f | sort | tr '\n' ' ')"; fail=1; }
  # the next output goes beside the first
  IFS=$'\t' read -r _ jout2 _ <<< "$(cd "$jb/proj" && job_node brief "${j1##*/}")"
  [ "${jout##*/}" = answer.md ] && [ "${jout2##*/}" = answer-2.md ] || { echo "FAIL job output names: ${jout##*/} ${jout2##*/}"; fail=1; }
  # a missing input is a fail: check.md says why, the status is failed, nothing is reserved or sent, exit 3
  jctx "$j2" '- `docs/a.md`' '- `docs/nope.md`'
  (cd "$jb/proj" && job_node brief second) > /dev/null 2> "$jb/err"; jrc=$?
  [ "$jrc" = 3 ] && [ "$(sed -n 1p "$j2/check.md")" = 'fail: input missing: docs/nope.md' ] && grep -qx 'status: failed' "$j2/CONTEXT.md" && grep -q 'input missing: docs/nope.md' "$jb/err" \
    && [ "$(cd "$jb/proj" && cmd_job check second)" = 'fail: input missing: docs/nope.md' ] && [ ! -e "$j2/.brief.md" ] && [ -z "$(ls -A "$j2/output")" ] || { echo "FAIL job with a missing input: rc $jrc"; fail=1; }
  (cd "$jb/proj" && bash "$self" job verdict second accepted) > /dev/null 2>&1 && { echo "FAIL a failed job took a verdict"; fail=1; }
  # a file named by an @file line outside the Inputs list would reach the sandbox, so the contract is refused
  jctx "$j2" '- `docs/a.md`'; printf '%s\n' '@file docs/unlisted.md' >> "$j2/CONTEXT.md"
  (cd "$jb/proj" && job_node brief second) > /dev/null 2>&1; jrc=$?
  [ "$jrc" = 3 ] && sed -n 1p "$j2/check.md" | grep -q 'starts with @file' && [ ! -e "$j2/.brief.md" ] || { echo "FAIL job let an @file line outside the Inputs list through: rc $jrc"; fail=1; }
  # the whole run: the delegate starts in the project, gets the kind and the model, and the job waits with its card and its output
  j3=$(cd "$jb/proj" && cmd_job new flow); jctx "$j3" '- `docs/a.md`' '- `docs/b.md`'; export LEAN_BOARD="$jb/BOARD.md"
  (cd "$jb/proj"; sw_env "$jb/sw"; cmd_job run flow ollama/qwen3:8b) > "$jb/run.out" 2>&1; jrc=$?
  [ "$jrc" = 0 ] && grep -q "judge it with lean-gate job verdict ${j3##*/} " "$jb/run.out" && grep -qx 'status: waiting' "$j3/CONTEXT.md" && grep -qx 'card: D1' "$j3/CONTEXT.md" && [ "$(cat "$j3/output/answer.md")" = 'the answer' ] \
    && grep -q '^ollama ollama/qwen3:8b files=brief.md,docs/a.md,docs/b.md piped=docs/a.md,docs/b.md ' "$jb/sw/log" && grep -q "| run | D1 | model ollama/qwen3:8b; kind code; brief .*/${j3##*/}/.brief.md; output .*/${j3##*/}/output/answer.md; files docs/a.md, docs/b.md; tokens " "$LEAN_BOARD" \
    && grep -q "| note | D1 | job docs/jobs/${j3##*/}\$" "$LEAN_BOARD" || { echo "FAIL job run: rc $jrc $(cat "$jb/run.out" "$jb/sw/log")"; fail=1; }
  (cd "$jb/proj" && cmd_job run flow) > /dev/null 2>&1; jrc=$?
  [ "$jrc" = 4 ] && [ "$(ls "$j3/output")" = answer.md ] && grep -qx 'status: waiting' "$j3/CONTEXT.md" || { echo "FAIL job run while it waits for its verdict: rc $jrc"; fail=1; }
  # a verdict: fixed and redone need a why; accepted writes pass, the verdict line and the status, and the board card gets the same verdict
  (cd "$jb/proj" && bash "$self" job verdict flow redone) > /dev/null 2>&1; jrc=$?
  [ "$jrc" != 0 ] && [ ! -e "$j3/check.md" ] && grep -qx 'status: waiting' "$j3/CONTEXT.md" || { echo "FAIL verdict redone without a why: rc $jrc"; fail=1; }
  (cd "$jb/proj" && bash "$self" job verdict flow accepted) > "$jb/v.out" 2>&1; jrc=$?
  [ "$jrc" = 0 ] && [ "$(sed -n 1p "$j3/check.md")" = pass ] && [ "$(sed -n 2p "$j3/check.md")" = "verdict: accepted $(date +%F)" ] && grep -qx 'status: accepted' "$j3/CONTEXT.md" \
    && grep -q '| verdict | D1 | accepted$' "$LEAN_BOARD" || { echo "FAIL verdict accepted: rc $jrc $(cat "$jb/v.out")"; fail=1; }
  # a new run starts with no check: the earlier one is kept beside it, the new output goes beside the first; redone says why on the board too
  (cd "$jb/proj"; sw_env "$jb/sw"; cmd_job run flow) > /dev/null 2>&1; jrc=$?
  [ "$jrc" = 0 ] && [ -f "$j3/output/answer-2.md" ] && [ "$(sed -n 1p "$j3/check-1.md")" = pass ] && [ ! -e "$j3/check.md" ] && [ "$(cd "$jb/proj" && cmd_job check flow)" = none ] && grep -qx 'card: D2' "$j3/CONTEXT.md" \
    || { echo "FAIL job run again: rc $jrc"; fail=1; }
  (cd "$jb/proj" && LESSONS_FILE="$jb/LESSONS.md" CLAUDE_CONFIG_DIR="$jb/cfg" bash "$self" job verdict flow redone 'the answer used the wrong title') > "$jb/v2.out" 2>&1; jrc=$?
  [ "$jrc" = 0 ] && [ "$(sed -n 1p "$j3/check.md")" = 'fail: the answer used the wrong title' ] && grep -qx 'status: redone' "$j3/CONTEXT.md" && grep -qx 'why: the answer used the wrong title' "$j3/CONTEXT.md" \
    && grep -q '| verdict | D2 | redone: the answer used the wrong title$' "$LEAN_BOARD" && grep -q 'wrong title' "$jb/LESSONS.md" || { echo "FAIL verdict redone: rc $jrc $(cat "$jb/v2.out")"; fail=1; }
  # a run that gets no answer leaves the job a draft and leaves no empty output behind
  (cd "$jb/proj"; sw_env "$jb/sw"; export SW_SILENT=ollama/qwen3:8b; cmd_job run flow) > /dev/null 2>&1; jrc=$?
  [ "$jrc" = 3 ] && grep -qx 'status: draft' "$j3/CONTEXT.md" && [ "$(ls "$j3/output" | LC_ALL=C sort | tr '\n' ' ')" = 'answer-2.md answer.md ' ] || { echo "FAIL job run with no answer: rc $jrc $(ls "$j3/output")"; fail=1; }
  # a name that two jobs share is refused with both listed; the folder name reaches one; a part of a name reaches none; the -2 job has its own name
  mkdir -p "$jb/proj/docs/jobs/2026-01-01-second"
  jamb=$(cd "$jb/proj" && bash "$self" job check second 2>&1); jrc=$?
  [ "$jrc" != 0 ] && [ "$jamb" = "lean-gate: job: second is more than one job (2026-01-01-second, $jday-second): give the whole folder name" ] \
    && [ "$(cd "$jb/proj" && bash "$self" job check "$jday-second")" = "$(sed -n 1p "$j2/check.md")" ] && [ "$(cd "$jb/proj" && bash "$self" job check fix-login-2)" = none ] \
    && ! (cd "$jb/proj" && bash "$self" job check login) > /dev/null 2>&1 || { echo "FAIL job names: rc $jrc $jamb"; fail=1; }
  jl=$(cd "$jb/proj" && bash "$self" job list)
  printf '%s\n' "$jl" | grep -qxF "${j1##*/}  running  code  inputs:2  outputs:0  check:none" && printf '%s\n' "$jl" | grep -qxF "${j3##*/}  draft  code  inputs:2  outputs:2  check:none" \
    && printf '%s\n' "$jl" | grep -qxF '2026-01-01-second  ?  ?  inputs:?  outputs:0  check:none' && [ "$(printf '%s\n' "$jl" | head -n 1)" = '2026-01-01-second  ?  ?  inputs:?  outputs:0  check:none' ] || { echo "FAIL job list was: $jl"; fail=1; }
  # shared data (D50): the vault's _lean/shared/<name>/ is read only when the project's AGENTS.md lists the folder, on the desk and in the sandbox
  sp="$jb/sproj"; mkdir -p "$sp/docs" "$jb/_lean/shared/alpha" "$jb/_lean/shared/beta" "$jb/docs"; git init -q "$sp"
  printf 'a data\n' > "$sp/docs/a.md"; printf 'b data\n' > "$sp/docs/b.md"; printf 'prices\n' > "$jb/_lean/shared/alpha/prices.md"; printf 'costs\n' > "$jb/_lean/shared/beta/costs.md"
  printf '%s\n' '---' 'shared: [alpha]' '---' '# project' > "$sp/AGENTS.md"
  # shared data counts only for a registered project (review fix 6): this project and the vault folder (a project of its own below) are entries of the
  # registries of the two fake Claude folders these lines use; the lines for a project that is not registered are in selftest_review_fix_sandbox
  for x in "$jb/cfg0" "$jb/sw/cfg"; do printf '[{"name":"sproj","path":"%s"},{"name":"jobs","path":"%s"}]\n' "$(cd "$sp" && { pwd -W 2>/dev/null || pwd; })" "$(cd "$jb" && { pwd -W 2>/dev/null || pwd; })" > "$x/lean-projects.json"; done
  js=$(cd "$sp" && cmd_job new shared-ok); jctx "$js" '- `docs/a.md`' '- `_lean/shared/alpha/prices.md`'
  jspec=$(cd "$sp" && job_node brief shared-ok); jrc=$?; IFS=$'\t' read -r jbrief _ _ <<< "$jspec"
  [ "$jrc" = 0 ] && [ "$(grep '^@file ' "$jbrief" | tr '\n' ' ')" = '@file docs/a.md @file _lean/shared/alpha/prices.md ' ] || { echo "FAIL job with listed shared data (rc $jrc): $jspec"; fail=1; }
  jsb=$(mktemp -d "$tmp/jobs/sb.XXXXXX"); scan_cli sandbox "$jbrief" "$sp" "$jsb" > /dev/null 2>&1
  [ "$(cd "$jsb" && find . -type f | LC_ALL=C sort | tr '\n' ' ')" = './_lean/shared/alpha/prices.md ./brief.md ./docs/a.md ' ] || { echo "FAIL sandbox with listed shared data held: $(cd "$jsb" && find . -type f | LC_ALL=C sort | tr '\n' ' ')"; fail=1; }
  js2=$(cd "$sp" && cmd_job new shared-no); jctx "$js2" '- `docs/a.md`' '- `_lean/shared/beta/costs.md`'
  (cd "$sp" && job_node brief shared-no) > /dev/null 2>&1; jrc=$?
  [ "$jrc" = 3 ] && sed -n 1p "$js2/check.md" | grep -q 'does not list beta under shared:' && grep -qx 'status: failed' "$js2/CONTEXT.md" && [ ! -e "$js2/.brief.md" ] || { echo "FAIL job with unlisted shared data: rc $jrc"; fail=1; }
  # the sandbox decides for itself, whoever wrote the brief: an unlisted folder, a .. and another spelling of the name get nothing
  printf '%s\n' 'x' '@file _lean/shared/alpha/prices.md' '@file _lean/shared/beta/costs.md' '@file _lean/shared/alpha/../beta/costs.md' '@file _LEAN/Shared/Beta/costs.md' '@file docs/a.md' > "$sp/hand.md"
  jsb=$(mktemp -d "$tmp/jobs/sb.XXXXXX"); scan_cli sandbox "$sp/hand.md" "$sp" "$jsb" > /dev/null 2> "$jb/sb.err"
  [ "$(cd "$jsb" && find . -type f | LC_ALL=C sort | tr '\n' ' ')" = './_lean/shared/alpha/prices.md ./brief.md ./docs/a.md ' ] && [ "$(grep -c '^refused' "$jb/sb.err")" = 3 ] || { echo "FAIL sandbox let unlisted shared data in: $(cd "$jsb" && find . -type f | LC_ALL=C sort | tr '\n' ' ') $(cat "$jb/sb.err")"; fail=1; }
  # a project that is the vault itself holds the shared data inside the project: the list still decides (even for a trailing-dot spelling Windows reads as the same folder)
  printf '%s\n' '---' 'shared: [alpha]' '---' > "$jb/AGENTS.md"; printf 'x\n' > "$jb/docs/x.md"
  printf '%s\n' 'x' '@file _lean./shared/beta/costs.md' '@file _lean/shared/beta/costs.md' '@file _lean/shared/alpha/prices.md' '@file docs/x.md' > "$jb/hand2.md"
  jsb=$(mktemp -d "$tmp/jobs/sb.XXXXXX"); scan_cli sandbox "$jb/hand2.md" "$jb" "$jsb" > /dev/null 2>&1
  [ "$(cd "$jsb" && find . -type f | LC_ALL=C sort | tr '\n' ' ')" = './_lean/shared/alpha/prices.md ./brief.md ./docs/x.md ' ] || { echo "FAIL sandbox of a vault project held: $(cd "$jsb" && find . -type f | LC_ALL=C sort | tr '\n' ' ')"; fail=1; }
  # stages (D48): a stage runs as a job whose Inputs are its Reads and the newest run of the stage before; an accepted answer is handed on
  mkdir -p "$sp/stages/01_alpha" "$sp/stages/02_beta" "$sp/stages/03_gamma"
  printf '%s\n' '---' 'kind: read' '---' '# Alpha' '## Reads' '- `docs/a.md`' '## Hands on' '- `answer.md`' > "$sp/stages/01_alpha/CONTEXT.md"
  printf '%s\n' '# Beta' '## Reads' '- `docs/b.md`' '- Reference: `_lean/shared/alpha/prices.md`' '## Hands on' '- `answer.md`' > "$sp/stages/02_beta/CONTEXT.md"
  printf '%s\n' '# Gamma' '## Reads' '- `../x.md`' > "$sp/stages/03_gamma/CONTEXT.md"
  jn=$(ls "$sp/docs/jobs" | wc -l)
  (cd "$sp" && bash "$self" job stage 2) > /dev/null 2> "$jb/err"; jrc=$?
  [ "$jrc" = 3 ] && grep -q 'has no accepted answer yet' "$jb/err" && [ "$(ls "$sp/docs/jobs" | wc -l)" = "$jn" ] || { echo "FAIL stage 2 before stage 1 had an answer: rc $jrc $(cat "$jb/err")"; fail=1; }
  (cd "$sp" && bash "$self" job stage 3) > /dev/null 2> "$jb/err"; jrc=$?
  [ "$jrc" = 3 ] && grep -q 'parent segment' "$jb/err" && [ "$(ls "$sp/docs/jobs" | wc -l)" = "$jn" ] || { echo "FAIL stage with a refused Read: rc $jrc $(cat "$jb/err")"; fail=1; }
  (cd "$sp" && bash "$self" job stage nope) > /dev/null 2> "$jb/err"; jrc=$?
  [ "$jrc" = 1 ] && grep -q 'no stage nope (the stages are 01_alpha, 02_beta, 03_gamma)' "$jb/err" || { echo "FAIL unknown stage: rc $jrc $(cat "$jb/err")"; fail=1; }
  (cd "$sp"; sw_env "$jb/sw"; cmd_job stage alpha) > "$jb/stage.out" 2>&1; jrc=$?; sj1="$sp/docs/jobs/$jday-stage-01-alpha"
  [ "$jrc" = 0 ] && [ "$(grep '^@file ' "$sj1/.brief.md" | tr '\n' ' ')" = '@file stages/01_alpha/CONTEXT.md @file docs/a.md ' ] && grep -qx 'stage: 01_alpha' "$sj1/CONTEXT.md" && grep -qx 'kind: read' "$sj1/CONTEXT.md" \
    && grep -qx 'status: waiting' "$sj1/CONTEXT.md" && grep -q "; kind read; brief .*/$jday-stage-01-alpha/.brief.md; " "$LEAN_BOARD" || { echo "FAIL job stage: rc $jrc $(cat "$jb/stage.out")"; fail=1; }
  r1="stages/01_alpha/outputs/$jday-01/answer.md"
  (cd "$sp" && bash "$self" job verdict stage-01-alpha accepted) > "$jb/v3.out" 2>&1; jrc=$?
  [ "$jrc" = 0 ] && grep -qx "handed on: $r1" "$jb/v3.out" && [ "$(cat "$sp/$r1")" = 'the answer' ] || { echo "FAIL accepted stage answer not handed on: rc $jrc $(cat "$jb/v3.out")"; fail=1; }
  (cd "$sp"; sw_env "$jb/sw"; cmd_job stage 2) > "$jb/stage2.out" 2>&1; jrc=$?; sj2="$sp/docs/jobs/$jday-stage-02-beta"
  [ "$jrc" = 0 ] && [ "$(grep '^@file ' "$sj2/.brief.md" | tr '\n' ' ')" = "@file stages/02_beta/CONTEXT.md @file docs/b.md @file _lean/shared/alpha/prices.md @file $r1 " ] || { echo "FAIL stage 2 desk: rc $jrc $(grep '^@file ' "$sj2/.brief.md" | tr '\n' ' ') $(cat "$jb/stage2.out")"; fail=1; }
  (cd "$sp" && LESSONS_FILE="$jb/LESSONS2.md" CLAUDE_CONFIG_DIR="$jb/cfg" bash "$self" job verdict stage-02-beta fixed 'mended the title by hand') > "$jb/v4.out" 2>&1; jrc=$?
  [ "$jrc" = 0 ] && ! grep -q 'handed on' "$jb/v4.out" && [ ! -e "$sp/stages/02_beta/outputs" ] || { echo "FAIL a fixed stage answer was handed on: rc $jrc $(cat "$jb/v4.out")"; fail=1; }
  # a stage gone: the verdict is refused before the board hears of it; back in place, the answer becomes the stage's second run
  (cd "$sp"; sw_env "$jb/sw"; cmd_job stage alpha) > /dev/null 2>&1; sj1b="$sp/docs/jobs/$jday-stage-01-alpha-2"; jcard=$(sed -n 's/^card: //p' "$sj1b/CONTEXT.md")
  mv "$sp/stages/01_alpha" "$sp/stages/01_alpha.away"
  (cd "$sp" && bash "$self" job verdict stage-01-alpha-2 accepted) > /dev/null 2> "$jb/err"; jrc=$?
  mv "$sp/stages/01_alpha.away" "$sp/stages/01_alpha"
  [ "$jrc" = 1 ] && grep -q 'stage 01_alpha is gone' "$jb/err" && grep -qx 'status: waiting' "$sj1b/CONTEXT.md" && ! grep -q "| verdict | $jcard |" "$LEAN_BOARD" || { echo "FAIL verdict with its stage gone: rc $jrc $(cat "$jb/err")"; fail=1; }
  (cd "$sp" && bash "$self" job verdict stage-01-alpha-2 accepted) > /dev/null 2>&1; jrc=$?
  [ "$jrc" = 0 ] && [ "$(ls "$sp/stages/01_alpha/outputs" | LC_ALL=C sort | tr '\n' ' ')" = "$jday-01 $jday-02 " ] && grep -q "| verdict | $jcard | accepted\$" "$LEAN_BOARD" || { echo "FAIL second run of a stage: rc $jrc $(ls "$sp/stages/01_alpha/outputs")"; fail=1; }
  (cd "$sp"; sw_env "$jb/sw"; cmd_job stage 2) > /dev/null 2>&1
  [ "$(grep '^@file ' "$sp/docs/jobs/$jday-stage-02-beta-2/.brief.md" | tail -n 1)" = "@file stages/01_alpha/outputs/$jday-02/answer.md" ] || { echo "FAIL the next stage did not read the newest run"; fail=1; }
  unset LEAN_BOARD CLAUDE_CONFIG_DIR CLAUDE_PLUGIN_DATA
  # session-end hook (Node, scripts/session-end.mjs): no draft under two user messages (a tool's reply is none); one dated draft
  # otherwise, never overwritten; a hostile session id stays a plain name; the project's decision notes are merged. The paths in
  # the hook's JSON are in the form the platform writes (C:/...), which Node reads.
  hk="$(dirname "$0")/../scripts/session-end.mjs"; mkdir -p "$tmp/hook/Proj/docs"; hkw=$(cd "$tmp" && { pwd -W 2>/dev/null || pwd; })
  printf '%s\n' '{"type":"user","message":"hi"}' > "$tmp/hook/one.jsonl"
  printf '%s\n' '{"type":"user","message":"hi"}' '{"type":"user","message":"again"}' > "$tmp/hook/two.jsonl"
  printf '%s\n' '{"type":"user","message":"hi"}' '{"type":"user","message":[{"type":"tool_result"}]}' '{"type":"assistant"}' > "$tmp/hook/tools.jsonl"
  printf '# Plan\n' > "$tmp/hook/Proj/docs/PLAN.md"; printf '# Handoff\n' > "$tmp/hook/Proj/docs/HANDOFF.md"
  mkdir -p "$tmp/hook/mem/proj"; printf -- '- 2026-12-01 [decision] use sqlite\n' > "$tmp/hook/mem/proj/notes.md"
  hkrun() { echo "{\"session_id\":\"$1\",\"transcript_path\":\"$hkw/hook/$2.jsonl\",\"cwd\":\"$hkw/hook/Proj\"}" | LEAN_MEMORY="$tmp/hook/mem" CLAUDE_PLUGIN_DATA="$tmp/hook/$3" node "$hk"; }
  hkrun abc12345x one out1
  ls "$tmp/hook/out1/sessions" 2>/dev/null | grep -q . && { echo "FAIL session draft written under two user messages"; fail=1; }
  hkrun abc12345x tools out1
  ls "$tmp/hook/out1/sessions" 2>/dev/null | grep -q . && { echo "FAIL session draft counted a tool's reply as a user message"; fail=1; }
  hkrun abc12345x two out2
  ls "$tmp/hook/out2/sessions" 2>/dev/null | grep -q . || { echo "FAIL no session draft for two user messages"; fail=1; }
  hkd="$tmp/hook/out2/sessions/$(date +%F)-abc12345.md"
  grep -qx 'Project: Proj' "$hkd" && grep -q '^HANDOFF DRAFT: ' "$hkd" || { echo "FAIL session draft text: $(cat "$hkd")"; fail=1; }
  echo kept > "$hkd"; hkrun abc12345x two out2
  [ "$(cat "$hkd")" = kept ] || { echo "FAIL session draft was written over"; fail=1; }
  hkrun '../../x%$;id' two out3
  [ "$(ls "$tmp/hook/out3/sessions")" = "$(date +%F)-xid.md" ] || { echo "FAIL session id was not made a plain name: $(ls "$tmp/hook/out3/sessions")"; fail=1; }
  grep -q 'use sqlite' "$tmp/hook/Proj/docs/PLAN.md" && grep -q '(merged ' "$tmp/hook/mem/proj/notes-archive.md" || { echo "FAIL session end did not merge the memory notes"; fail=1; }
  # audit waste: dry run changes nothing; --apply archives the comment block and leaves a pointer
  git init -q "$tmp/w"
  { echo '<?php'; echo 'namespace X;'; i=1; while [ $i -le 9 ]; do echo "// note $i"; i=$((i + 1)); done
    echo 'echo 1;'; echo 'error_log("x");'; echo 'add_action("init", "f");'; echo 'add_action("init", "f");'; } > "$tmp/w/a.php"
  # a header block (line 1 or 2) is never moved: a script may print it as its usage
  { echo '#!/usr/bin/env bash'; i=1; while [ $i -le 9 ]; do echo "# usage $i"; i=$((i + 1)); done; echo 'true'; } > "$tmp/w/u.sh"
  rep=$(cmd_waste "$tmp/w")
  echo "$rep" | grep -q 'a.php:3-11' || { echo "FAIL waste missed the comment block"; fail=1; }
  echo "$rep" | grep -q 'u.sh:' && { echo "FAIL waste listed a file header"; fail=1; }
  echo "$rep" | grep -q 'error_log' || { echo "FAIL waste missed the debug log"; fail=1; }
  echo "$rep" | grep -q 'repeated hook 2x' || { echo "FAIL waste missed the repeated hook"; fail=1; }
  [ "$(grep -c '// note' "$tmp/w/a.php")" = 9 ] || { echo "FAIL waste dry run changed the file"; fail=1; }
  git -C "$tmp/w" add a.php u.sh   # --apply changes only the files git lists (review fix 9); a file that is not added is left as it is
  cmd_waste "$tmp/w" --apply > /dev/null
  grep -q 'note 9' "$tmp/w/docs/ARCHIVE.md" || { echo "FAIL waste did not archive the block"; fail=1; }
  grep -q 'archived to docs/ARCHIVE.md' "$tmp/w/a.php" || { echo "FAIL waste left no pointer"; fail=1; }
  grep -q 'error_log' "$tmp/w/a.php" || { echo "FAIL waste removed a debug log"; fail=1; }
  grep -q 'usage 9' "$tmp/w/u.sh" || { echo "FAIL waste moved a file header"; fail=1; }
  # predict: a file's partners are the files committed with it
  if command -v git >/dev/null 2>&1; then
    git init -q "$tmp/p"
    (cd "$tmp/p" && echo a > a.php && echo b > b.php && git add -A && git -c user.email=t@t -c user.name=t commit -qm one \
      && echo a2 >> a.php && git add -A && git -c user.email=t@t -c user.name=t commit -qm two \
      && echo c > c.php && git add -A && git -c user.email=t@t -c user.name=t commit -qm three)
    pr=$(cmd_predict "$tmp/p/a.php")
    echo "$pr" | grep -q 'b.php' || { echo "FAIL predict missed a co-changed file"; fail=1; }
    echo "$pr" | grep -q '  c.php' && { echo "FAIL predict included an unrelated file"; fail=1; }
  fi
  # cost on a project folder with a space in its path (this test replaces the one that called the bash docs-shipping check, gone with the port):
  # docs/ ships in an npm package unless the build excludes it; a doc of 80 lines with no contents heading, a state file over 60
  # lines and a sentence two docs share are flagged
  mkdir -p "$tmp/s s/docs"; echo '{"name":"x"}' > "$tmp/s s/package.json"
  { echo '# Readme'; i=0; while [ $i -lt 90 ]; do echo "line $i"; i=$((i + 1)); done; } > "$tmp/s s/README.md"
  { echo '# Handoff'; i=0; while [ $i -lt 70 ]; do echo "- note $i"; i=$((i + 1)); done; echo 'The same long sentence sits in two docs and is paid for twice by every session.'; } > "$tmp/s s/docs/HANDOFF.md"
  printf '# Plan\n\nThe same long sentence sits in two docs and is paid for twice by every session.\n' > "$tmp/s s/docs/PLAN.md"
  co=$(HOME="$ssd" CLAUDE_CONFIG_DIR="$ssd/cfg" bash "$self" cost "$tmp/s s" 2>&1)
  echo "$co" | grep -q '^DOCS MAY SHIP: this project is an npm package' || { echo "FAIL docs ship check missed an npm package"; fail=1; }
  echo "$co" | grep -q ' README.md  <- NEEDS TOC$' && echo "$co" | grep -q ' docs/HANDOFF.md  <- STATE FILE OVER 60 LINES$' || { echo "FAIL cost doc flags were: $(echo "$co" | grep ' lines ')"; fail=1; }
  echo "$co" | grep -qx 'DUPLICATE LINES across files (keep one home, point to it): 1' && echo "$co" | grep -q '^    in .*HANDOFF.md, .*PLAN.md$' || { echo "FAIL cost duplicate lines: $(echo "$co" | grep -A3 DUPLICATE)"; fail=1; }
  printf 'docs export-ignore\n' > "$tmp/s s/.gitattributes"
  HOME="$ssd" CLAUDE_CONFIG_DIR="$ssd/cfg" bash "$self" cost "$tmp/s s" 2>&1 | grep -q '^DOCS MAY SHIP' && { echo "FAIL docs ship check ignored export-ignore"; fail=1; }
  # handoff: open tasks from the plan, and the cards in flight (the latest move wins; a done card is left out)
  printf '%s\n' '- [ ] write the parser' '- [x] old task' '- [ ] add tests' > "$tmp/HP.md"
  printf '%s\n' '- 2026-10-16 10:00 | lead | add | H1 | Parser | fast' '- 2026-10-16 10:01 | lead | move | H1 | doing parsing' \
    '- 2026-10-16 10:02 | lead | add | H2 | API | client' '- 2026-10-16 10:03 | lead | move | H2 | done' > "$tmp/HB.md"
  hd=$(LEAN_BOARD="$tmp/HB.md" cmd_handoff "$tmp/HP.md")
  echo "$hd" | grep -q '  - write the parser' || { echo "FAIL handoff missed an open task"; fail=1; }
  echo "$hd" | grep -q 'old task' && { echo "FAIL handoff listed a done task"; fail=1; }
  echo "$hd" | grep -q '  H1 \[doing\] Parser | fast' || { echo "FAIL handoff missed a card in flight"; fail=1; }
  echo "$hd" | grep -q 'H2' && { echo "FAIL handoff listed a done card"; fail=1; }
  # audit security: each anti-pattern is flagged on its line; escaped output is not
  mkdir -p "$tmp/sec"
  printf '%s\n' '<?php' 'echo $_GET["x"];' 'echo esc_html($_GET["x"]);' '$wpdb->query("DELETE FROM t WHERE id = $id");' \
    'eval($code);' 'add_action("wp_ajax_save", "save");' '$u = array( "role" => $_POST["role"] );' \
    '$k = array( "script" => array( "src" => true ) );' '$k = array( "a" => array( "href" => true ) );' > "$tmp/sec/a.php"
  sec=$(cmd_audit_security "$tmp/sec")
  echo "$sec" | grep -q 'a.php:7: user role taken from request data' || { echo "FAIL security missed a role from the request"; fail=1; }
  echo "$sec" | grep -q 'a.php:8: HTML allowlist permits <script>' || { echo "FAIL security missed a script allowlist"; fail=1; }
  echo "$sec" | grep -q 'a.php:9: ' && { echo "FAIL security flagged a safe allowlist"; fail=1; }
  echo "$sec" | grep -q 'a.php:2: request data echoed without escaping' || { echo "FAIL security missed unescaped output"; fail=1; }
  echo "$sec" | grep -q 'a.php:3: ' && { echo "FAIL security flagged escaped output"; fail=1; }
  echo "$sec" | grep -q 'a.php:4: SQL built from a variable' || { echo "FAIL security missed unprepared SQL"; fail=1; }
  echo "$sec" | grep -q 'a.php:5: eval' || { echo "FAIL security missed eval"; fail=1; }
  echo "$sec" | grep -q 'a.php: AJAX, admin-post or REST handler' || { echo "FAIL security missed a handler with no check"; fail=1; }
  # audit wporg: each guideline and review-email check fires on its line; the safe forms do not
  wp="$tmp/woocommerce-helper"; mkdir -p "$wp/languages" "$wp/vendor/acme/lib/.idea" "$wp/vendor/composer" "$wp/js" "$wp/build/blk"
  printf '%s\n' '<?php' '/**' ' * Plugin Name: WooCommerce Helper' ' * Version: 1.2.0' ' * License: Proprietary' ' * Text Domain: woocommerce-helper' ' */' \
    "defined( 'ABSPATH' ) || exit; define( 'WCH_API_VERSION', 'v2' );" "define( 'WCH_VERSION', '1.1.0' );" "echo '<style>.a{}</style>';" "if ( wp_verify_nonce( \$post['_n'], 'a' ) ) {}" \
    "if ( wp_verify_nonce( sanitize_text_field( wp_unslash( \$_POST['_n'] ) ), 'a' ) ) {}" "\$d = json_decode( wp_unslash( \$_POST['c'] ), true );" \
    "file_put_contents( __DIR__ . '/x.json', 'a' );" "wp_enqueue_code_editor( array() );" "eval( base64_decode( 'eA==' ) );" "if ( is_pro() ) {}" \
    "wp_enqueue_script( 'x', 'https://cdn.example.net/x.js' );" "wp_enqueue_style( 'f', 'https://fonts.googleapis.com/css2?family=A' );" \
    "echo 'Powered by Helper';" "add_action( 'admin_notices', 'wch_nag' );" "\$s = <<<EOT" 'x' 'EOT;' "wp_remote_get( 'https://api.acme.io/v1' );" > "$wp/woocommerce-helper.php"
  printf '%s\n' '<?php' 'echo 1;' > "$wp/loose.php"
  printf '%s\n' '=== WooCommerce Helper ===' 'Contributors: me' 'Tags: a, b, c, d, e, f' 'Requires at least: 6.5' 'Tested up to: 6.9' 'Requires PHP: 7.4' 'Stable tag: 1.1.0' 'License: GPLv2 or later' '' 'Short.' '' '== Changelog ==' '= 1.1.0 =' '* x' > "$wp/readme.txt"
  touch "$wp/languages/woocommerce-helper-bg_BG.mo" "$wp/js/jquery.min.js"
  printf '%s\n' '[' '{ "name": "acme/lib", "version": "1.0.0", "license": [ "proprietary" ] },' '{ "name": "acme/nolic", "version": "2.0.0" }' ']' > "$wp/vendor/composer/installed.json"
  printf '%s\n' '<?php' "echo '<script>x</script>';" > "$wp/build/blk/render.php"
  wa=$(cmd_audit_wporg "$wp")
  for want in 'woocommerce-helper.php:10: inline <script> or <style>' 'woocommerce-helper.php:11: nonce reaches wp_verify_nonce' 'woocommerce-helper.php:13: json_decode on request data' \
    'woocommerce-helper.php:14: writes a file outside uploads' 'woocommerce-helper.php:15: code editor' 'woocommerce-helper.php:16: G4:' 'woocommerce-helper.php:17: G5:' \
    'woocommerce-helper.php:18: G8: JS or CSS from a CDN' 'woocommerce-helper.php:20: G10:' 'woocommerce-helper.php:21: G11:' 'woocommerce-helper.php:22: HEREDOC' \
    'G1: License: Proprietary' 'G15: version constant 1.1.0' 'G15: Stable tag 1.1.0 does not match' 'G12: 6 tags' 'G17: starts with a trademark' 'api.acme.io' \
    'without a direct-access guard (defined( '"'"'ABSPATH'"'"' ) || exit;): build/blk/render.php loose.php' 'languages/woocommerce-helper-bg_BG.mo: translation file' 'vendor/acme/lib/.idea: dev or hidden' \
    'js/jquery.min.js: G13' 'vendor/acme/lib: G1: license proprietary' 'vendor/acme/nolic: G1: license (none declared)' 'build/blk/render.php:2: inline'; do
    echo "$wa" | grep -qF "$want" || { echo "FAIL audit wporg missed: $want"; fail=1; }
  done
  echo "$wa" | grep -q 'woocommerce-helper.php:12: ' && { echo "FAIL audit wporg flagged a sanitized nonce"; fail=1; }
  echo "$wa" | grep -q 'version constant v2' && { echo "FAIL audit wporg took an API version constant for the plugin version"; fail=1; }
  mkdir -p "$tmp/wpjs" && echo 'var a = 1;' > "$tmp/wpjs/a.js"
  cmd_audit_wporg "$tmp/wpjs" | grep -q 'standard input' && { echo "FAIL audit wporg grepped stdin when no PHP file was left"; fail=1; }
  # A release zip: the __MACOSX folder Finder adds is skipped, a .git inside the zip is reported, Composer never runs on it, a zip over the cap is refused.
  if command -v zip >/dev/null 2>&1 && command -v unzip >/dev/null 2>&1; then
    zd="$tmp/wpzip"; mkdir -p "$zd/zp/.git" "$zd/__MACOSX/zp" "$zd/bin"
    cp "$wp/readme.txt" "$zd/zp/readme.txt"; echo x > "$zd/zp/.git/config"; echo x > "$zd/__MACOSX/zp/._a"; echo '{}' > "$zd/zp/composer.lock"
    printf '%s\n' '<?php' '/* Plugin Name: ZP */' > "$zd/zp/zp.php"
    printf '%s\n' '#!/bin/sh' "touch '$zd/composer-ran'" > "$zd/bin/composer"; chmod +x "$zd/bin/composer"
    (cd "$zd" && zip -qr zp.zip zp __MACOSX)
    wz=$(PATH="$zd/bin:$PATH" cmd_audit_wporg "$zd/zp.zip")
    echo "$wz" | grep -q 'no PHP file in the root' && { echo "FAIL audit wporg missed the plugin folder next to __MACOSX"; fail=1; }
    echo "$wz" | grep -q '^\.git: dev or hidden' || { echo "FAIL audit wporg hid a .git inside the zip"; fail=1; }
    (cd "$zd" && zip -qr zp1.zip zp); PATH="$zd/bin:$PATH" cmd_audit_wporg "$zd/zp1.zip" > /dev/null
    [ -f "$zd/composer-ran" ] && { echo "FAIL audit wporg ran composer on a zip"; fail=1; }
    (WPORG_ZIP_MAX=10 cmd_audit_wporg "$zd/zp.zip" 2>&1) | grep -q 'over the 100 MB limit' || { echo "FAIL audit wporg unpacked a zip over the size cap"; fail=1; }
  else echo "note: zip is not installed; the audit wporg zip checks were skipped"; fi
  echo "$wa" | grep -q 'woocommerce-helper.php:19: G8' && { echo "FAIL audit wporg flagged a font CDN"; fail=1; }
  # gain: each run adds one line to gain.tsv and the second run shows a change figure
  gd="$tmp/gain"; mkdir -p "$gd/proj"; : > "$gd/proj/CLAUDE.md"
  (cd "$gd/proj" && HOME="$gd" CLAUDE_PLUGIN_DATA="$gd/data" bash "$self" gain > /dev/null)
  (cd "$gd/proj" && HOME="$gd" CLAUDE_PLUGIN_DATA="$gd/data" bash "$self" gain > /dev/null)
  [ "$(( $(wc -l < "$gd/data/gain.tsv") ))" = 2 ] || { echo "FAIL gain did not log two runs"; fail=1; }
  go=$(cd "$gd/proj" && HOME="$gd" CLAUDE_PLUGIN_DATA="$gd/data" bash "$self" gain)
  printf '%s\n' "$go" | tail -n 1 | grep -q '	+0$' || { echo "FAIL gain change figure"; fail=1; }
  # gain: the hook column leaves out the skill block, which gets its own line
  printf '%s\n' "$go" | grep -q 'leaves out the lean-gate routing card' && [ "$(cut -f4 "$gd/data/gain.tsv" | sort -n | tail -n 1)" -le 400 ] && [ "$(cut -f4 "$gd/data/gain.tsv" | sort -n | head -n 1)" -gt 0 ] || { echo "FAIL gain counted the skill block in the hook column"; fail=1; }
  unset LEAN_BOARD
  # phpcs (core/phpcs-cli.mjs, which lean-gate phpcs and check gate share): a global Composer install is found when PATH has no phpcs
  pc="$tmp/pc"; mkdir -p "$pc/AppData/Roaming/Composer/vendor/bin"; printf '#!/bin/sh\n' > "$pc/AppData/Roaming/Composer/vendor/bin/phpcs"; chmod +x "$pc/AppData/Roaming/Composer/vendor/bin/phpcs"
  nodebin=$(dirname "$(command -v node)"); phpcsmod="$(cd "$(dirname "$0")/.." && pwd)/core/phpcs-cli.mjs"
  [ "$(HOME="$pc" USERPROFILE="$pc" COMPOSER_HOME="" PATH="$nodebin" selftest_js "$phpcsmod" 'process.stdout.write(String(m.findExecutable("phpcs", m.searchPath())).replace(/\\/g, "/").endsWith("/AppData/Roaming/Composer/vendor/bin/phpcs") ? "found" : "missing")')" = found ] || { echo "FAIL phpcs global Composer lookup"; fail=1; }
  ps="$tmp/ps"; mkdir -p "$ps/.claude"; echo '{"phpcs_standard":"WordPress-Core"}' > "$ps/.claude/lean-gate.json"
  [ "$(cd "$ps" && HOME="$ps" USERPROFILE="$ps" selftest_js "$phpcsmod" 'process.stdout.write(m.standard())')" = WordPress-Core ] || { echo "FAIL phpcs standard from the global file"; fail=1; }
  echo '{"phpcs_standard":"WordPress-Extra"}' > "$ps/.lean-gate.json"
  [ "$(cd "$ps" && HOME="$ps" USERPROFILE="$ps" selftest_js "$phpcsmod" 'process.stdout.write(m.standard())')" = WordPress-Extra ] || { echo "FAIL phpcs standard from the project file"; fail=1; }
  # stats: rows inside the window only, old rule ids under the new name, counts per rule and per project
  now=$(date -u +%Y-%m-%dT%H:%M:%S)
  printf '%s\tp1\tlean-project-first\twarn\tx\n%s\tp1\tlean-gate-first\tblock\tx\n%s\tp2\tno-em-dashes\twarn\tx\n2001-01-01T00:00:00\tp3\told-rule\twarn\tx\n' "$now" "$now" "$now" > "$tmp/v.tsv"
  out=$(LEAN_VIOLATIONS="$tmp/v.tsv" cmd_stats 7)
  echo "$out" | grep -q "last 7 days: 3 " && echo "$out" | grep -q '^ *2  lean-gate-first  (1 block, 1 warn)$' && echo "$out" | grep -q '^ *2  p1$' && ! echo "$out" | grep -q 'old-rule\|p3' || { echo "FAIL stats counts"; fail=1; }
  doc_coverage || fail=1
  return $fail
}

selftest_health() {
  local tmp="$1" self="$2" fail=0
  # health (4.0 P7): a small fake Claude home with the issues of 2026-12-16. The listing finds each one and writes nothing; each Fix
  # leaves a backup and says what it did; an archive is zipped, counted against the originals and only then removed (a zip with a
  # file missing removes nothing); memory folders, the owner's files and sign-in files stay; a Fix that would write an owner-only
  # file is printed for the owner, not run.
  hu1=11111111-1111-1111-1111-111111111111; hu2=22222222-2222-2222-2222-222222222222; hu3=33333333-3333-3333-3333-333333333333
  hu4=44444444-4444-4444-4444-444444444444; hu5=55555555-5555-5555-5555-555555555555; hu6=66666666-6666-6666-6666-666666666666
  hw() { (cd "$1" && { pwd -W 2>/dev/null || pwd; }); }
  hmk() {
    local d="$1" w
    mkdir -p "$d/home/.claude/plugins/cache/lean-gate/lean-gate"/{2.0.0,3.0.1,3.0.4} "$d/home/.claude/projects/E--Claude-Sessions-proj/memory" "$d/home/.claude/projects/E--Claude-Sessions-proj/$hu1/subagents" \
      "$d/home/.claude/projects/E--Claude-Worktrees-gone/memory" "$d/home/.claude/projects/E--Claude-Worktrees-live" "$d/home/.claude/file-history/$hu4" "$d/home/.claude/file-history/$hu5" \
      "$d/home/.claude/skills"/{wp-rest-api,wp-plugins,keepme} "$d/home/.claude/lean-gate" "$d/home/.local/bin" "$d/home/Apps/opencode" "$d/home/Apps/ollama" "$d/live" "$d/ws" \
      "$d/home/.claude.old-20261214-1151/projects/p/memory" "$d/home/.claude.old-20261214-1151/big"
    w=$(hw "$d")
    cat > "$d/home/.claude/settings.json" <<'EOF'
{"model":"opus","enabledPlugins":{"lean-gate@lean-gate":true,"ponytail@ponytail":true,"keep@x":true},"hooks":{"PreToolUse":[{"matcher":"Edit|Write","hooks":[{"type":"command","command":"node \"$HOME/.claude/hooks/laravel-guard.mjs\""}]}]}}
EOF
    printf '{"version":2,"plugins":{"lean-gate@lean-gate":[{"scope":"user","installPath":"X:/anywhere/.claude/plugins/cache/lean-gate/lean-gate/3.0.4"}]}}\n' > "$d/home/.claude/plugins/installed_plugins.json"
    printf 'old\n' > "$d/home/.claude/settings.json.bak-2026-11-01"; printf 'old\n' > "$d/home/.claude/plugins/installed_plugins.json.bak-0.13.1"
    for x in 2.0.0/a.txt 2.0.0/b.txt 3.0.1/a.txt 3.0.4/a.txt; do printf 'x\n' > "$d/home/.claude/plugins/cache/lean-gate/lean-gate/$x"; done
    printf '{"type":"user"}\n' > "$d/home/.claude/projects/E--Claude-Sessions-proj/$hu1.jsonl"; printf '{"type":"user"}\n' > "$d/home/.claude/projects/E--Claude-Sessions-proj/$hu1/subagents/a.jsonl"
    printf '{"type":"user"}\n' > "$d/home/.claude/projects/E--Claude-Sessions-proj/$hu2.jsonl"; printf 'note\n' > "$d/home/.claude/projects/E--Claude-Sessions-proj/memory/notes.md"
    printf '{"type":"x"}\n{"cwd":"%s/wt-gone"}\n' "$w" > "$d/home/.claude/projects/E--Claude-Worktrees-gone/$hu3.jsonl"; printf 'mem\n' > "$d/home/.claude/projects/E--Claude-Worktrees-gone/memory/m.md"
    printf '{"cwd":"%s/live"}\n' "$w" > "$d/home/.claude/projects/E--Claude-Worktrees-live/$hu6.jsonl"
    printf 's\n' > "$d/home/.claude/file-history/$hu4/a@v1"; printf 's\n' > "$d/home/.claude/file-history/$hu5/b@v1"
    for x in wp-rest-api wp-plugins keepme; do printf 'skill\n' > "$d/home/.claude/skills/$x/SKILL.md"; done
    printf '{"found":[{"name":"ollama","kind":"provider","path":"%s/home/Apps/ollama/ollama.exe"},{"name":"lmstudio","kind":"provider","path":"%s/home/Apps/lmstudio/lms.exe"},{"name":"opencode","kind":"provider","path":"%s/home/Apps/opencode/opencode-cli.exe"}]}\n' "$w" "$w" "$w" > "$d/home/.claude/lean-gate/machine.json"
    : > "$d/home/Apps/ollama/ollama.exe"; : > "$d/home/Apps/opencode/opencode-cli.exe"; : > "$d/home/.local/bin/claude.exe"
    printf '#!/bin/sh\nexec "%s/home/Apps/opencode/resources/opencode-cli.exe" "$@"\n' "$w" > "$d/home/.local/bin/opencode"
    case "$(uname -s)" in MINGW*|MSYS*|CYGWIN*) x="$w/home/Apps/opencode/resources/opencode-cli.exe"; printf '@echo off\r\n"%s" %%*\r\n' "${x//\//\\}" > "$d/home/.local/bin/opencode.cmd" ;; esac
    printf 's\n' > "$d/home/.claude.old-20261214-1151/settings.json"; printf '{}\n' > "$d/home/.claude.old-20261214-1151/lean-gate.json"; printf 'k\n' > "$d/home/.claude.old-20261214-1151/.credentials.json"
    printf 'n\n' > "$d/home/.claude.old-20261214-1151/projects/p/memory/n.md"; printf 'a\n' > "$d/home/.claude.old-20261214-1151/big/a.txt"; printf 'b\n' > "$d/home/.claude.old-20261214-1151/big/b.txt"; printf 'c\n' > "$d/home/.claude.old-20261214-1151/CLAUDE.md"
    # everything that is old is from 2020; the newest chat and the newest snapshot are from now
    find "$d/home" -type f ! -path '*/Apps/*' ! -path '*/.local/*' ! -name "$hu2.jsonl" ! -name b@v1 ! -name machine.json -exec touch -t 202001010000 {} +
    touch "$d/home/.claude/projects/E--Claude-Sessions-proj/$hu2.jsonl" "$d/home/.claude/file-history/$hu5/b@v1"
  }
  hset() { hh="$1"; hwin=$(hw "$hh/home"); hws=$(hw "$hh/ws"); }
  hnode=$(command -v node)
  # The Claude home, the home folder and the PATH are the fake ones; the CLI is the real one.
  # The WordPress standards record is the plugin's own file and its age moves every day: these checks use a fresh scratch one (the
  # standards finding has its own block, selftest_standards).
  hstd="$(hw "$tmp")/hstd.json"; printf '{"updated":"%s","tools":{}}\n' "$(date +%F)" > "$hstd"
  hrun() { (cd "$hh" && HOME="$hwin" USERPROFILE="$hwin" CLAUDE_CONFIG_DIR="$hwin/.claude" LEAN_WP_STANDARDS="$hstd" PATH="${HPATH:-/usr/bin:/bin}" "$hnode" "$(dirname "$self")/../core/cli.mjs" health "$@" 2>&1); }
  # The CLI module itself (process.argv[1]), for what the command line cannot reach: a zip that lies.
  hmod() { (cd "$hh" && HOME="$hwin" USERPROFILE="$hwin" CLAUDE_CONFIG_DIR="$hwin/.claude" LEAN_WP_STANDARDS="$hstd" PATH="/usr/bin:/bin" "$hnode" --input-type=module -e "const m = await import((await import('node:url')).pathToFileURL(process.argv[1]).href); const env = m.makeEnv({ workspace: process.argv[2] }); $1" "$(dirname "$self")/../core/health-cli.mjs" "$hws" 2>&1); }
  hsum() { (cd "$hh" && find . -type f | sort | xargs md5sum); }
  hh="$tmp/hh"; mkdir -p "$hh"; hmk "$hh"; hset "$hh"
  cp "$hh/home/.claude/settings.json" "$hh/settings.orig"; cp "$hh/home/.local/bin/opencode" "$hh/opencode.orig"; hbefore=$(hsum)
  hids=$(hrun --workspace "$hws" --json | "$hnode" -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>console.log(JSON.parse(s).findings.map(f=>f.id).join(" ")))')
  [ "$hids" = "duplicate-tools skills-everywhere guards-everywhere path-local-bin launcher-opencode path-ollama moved-lmstudio old-transcripts removed-worktrees old-snapshots old-plugin-versions old-claude-copy loose-backups" ] || { echo "FAIL health listing found: $hids"; fail=1; }
  hrun --workspace "$hws" | grep -q '^Health: 13 things to look at. Nothing changes until you run a Fix.' && [ "$(hsum)" = "$hbefore" ] || { echo "FAIL health listing wrote something, or did not list in words"; fail=1; }
  hrun fix duplicate-tools --workspace "$hws" | grep -q '^Switched off ponytail@ponytail' && grep -q '"ponytail@ponytail": false' "$hh/home/.claude/settings.json" && grep -q '"lean-gate@lean-gate": true' "$hh/home/.claude/settings.json" \
    && grep -q '"keep@x": true' "$hh/home/.claude/settings.json" && cmp -s "$hh/settings.orig" "$hh"/ws/backups/health-*/settings.json.* || { echo "FAIL health fix duplicate-tools"; fail=1; }
  hrun fix skills-everywhere --workspace "$hws" > /dev/null
  [ -f "$hh/home/.claude/skills-off/wp/wp-rest-api/SKILL.md" ] && [ -f "$hh/home/.claude/skills/keepme/SKILL.md" ] && [ ! -e "$hh/home/.claude/skills/wp-plugins" ] && ls "$hh"/ws/backups/health-*/skills-parked-*.json > /dev/null 2>&1 || { echo "FAIL health fix skills-everywhere"; fail=1; }
  hrun fix loose-backups --workspace "$hws" > /dev/null
  [ -f "$hh/home/.claude/backups/config/settings.json.bak-2026-11-01" ] && [ ! -e "$hh/home/.claude/settings.json.bak-2026-11-01" ] && [ -f "$hh/home/.claude/backups/config/installed_plugins.json.bak-0.13.1" ] || { echo "FAIL health fix loose-backups"; fail=1; }
  hrun fix launcher-opencode --workspace "$hws" > /dev/null
  grep -qF "$hwin/Apps/opencode/opencode-cli.exe" "$hh/home/.local/bin/opencode" && ! grep -q resources "$hh/home/.local/bin/opencode" && [ "$(wc -l < "$hh/home/.local/bin/opencode")" = 2 ] \
    && cmp -s "$hh/opencode.orig" "$hh"/ws/backups/health-*/launchers/opencode.[0-9]* || { echo "FAIL health fix launcher-opencode"; fail=1; }
  case "$(uname -s)" in MINGW*|MSYS*|CYGWIN*) grep -qF 'Apps\opencode\opencode-cli.exe' "$hh/home/.local/bin/opencode.cmd" && ! grep -q resources "$hh/home/.local/bin/opencode.cmd" || { echo "FAIL health fix left the .cmd launcher stale"; fail=1; } ;; esac
  hrun fix path-ollama --workspace "$hws" > /dev/null
  grep -q 'lean-gate launcher' "$hh/home/.local/bin/ollama" && grep -qF 'Apps/ollama/ollama.exe' "$hh/home/.local/bin/ollama" && ls "$hh"/ws/backups/health-*/launchers-ollama-*.json > /dev/null 2>&1 || { echo "FAIL health fix path-ollama"; fail=1; }
  # a Fix that would write an owner-only file (machine.json), one that needs the owner's choice, and the PATH are printed, not run
  hmd5=$(md5sum < "$hh/home/.claude/lean-gate/machine.json"); hout=$(hrun fix moved-lmstudio --workspace "$hws"); hrc=$?
  [ "$hrc" = 3 ] && echo "$hout" | grep -qx '  lean-gate scan' && [ "$(md5sum < "$hh/home/.claude/lean-gate/machine.json")" = "$hmd5" ] || { echo "FAIL health ran or hid an owner-only Fix: $hout"; fail=1; }
  hout=$(hrun fix guards-everywhere --workspace "$hws"); hrc=$?
  [ "$hrc" = 3 ] && grep -q laravel-guard "$hh/home/.claude/settings.json" || { echo "FAIL health fix guards-everywhere ran or hid the choice: $hout"; fail=1; }
  hout=$(hrun fix path-local-bin --workspace "$hws"); hrc=$?
  [ "$hrc" = 3 ] && echo "$hout" | grep -q 'yours to run' || { echo "FAIL health ran or hid the PATH Fix: $hout"; fail=1; }
  HPATH="$hh/home/.local/bin:/usr/bin:/bin" hrun --workspace "$hws" | grep -q 'is not on the PATH' && { echo "FAIL health still reports a folder that is on the PATH"; fail=1; }
  hrun fix nosuchfinding --workspace "$hws" | grep -q 'no finding named' || { echo "FAIL health fix of an unknown id"; fail=1; }
  if hmod 'process.exit(m.haveZipTool() ? 0 : 1)' > /dev/null; then
    hc="$hh/home/.claude"
    hrun fix old-transcripts --workspace "$hws" | grep -q 'the zip holds 3 files, the same as the originals' && ls "$hh"/ws/backups/claude-home-cleanup-*/old-transcripts-*.zip > /dev/null 2>&1 \
      && [ ! -e "$hc/projects/E--Claude-Sessions-proj/$hu1.jsonl" ] && [ ! -e "$hc/projects/E--Claude-Sessions-proj/$hu1" ] && [ -f "$hc/projects/E--Claude-Sessions-proj/$hu2.jsonl" ] \
      && [ -f "$hc/projects/E--Claude-Sessions-proj/memory/notes.md" ] || { echo "FAIL health fix old-transcripts"; fail=1; }
    hrun fix removed-worktrees --workspace "$hws" | grep -q 'the zip holds 1 file, the same as the originals' && [ ! -e "$hc/projects/E--Claude-Worktrees-gone/$hu3.jsonl" ] && [ -f "$hc/projects/E--Claude-Worktrees-gone/memory/m.md" ] || { echo "FAIL health fix removed-worktrees"; fail=1; }
    hrun fix old-snapshots --workspace "$hws" | grep -q 'the same as the originals' && [ ! -e "$hc/file-history/$hu4" ] && [ -f "$hc/file-history/$hu5/b@v1" ] || { echo "FAIL health fix old-snapshots"; fail=1; }
    hrun fix old-plugin-versions --workspace "$hws" | grep -q 'the zip holds 3 files' && [ ! -e "$hc/plugins/cache/lean-gate/lean-gate/2.0.0" ] && [ ! -e "$hc/plugins/cache/lean-gate/lean-gate/3.0.1" ] && [ -f "$hc/plugins/cache/lean-gate/lean-gate/3.0.4/a.txt" ] || { echo "FAIL health fix old-plugin-versions"; fail=1; }
    hrun fix old-claude-copy --workspace "$hws" | grep -q 'the zip holds 4 files' && [ ! -e "$hh/home/.claude.old-20261214-1151/big" ] && [ ! -e "$hh/home/.claude.old-20261214-1151/settings.json" ] \
      && [ -f "$hh/home/.claude.old-20261214-1151/lean-gate.json" ] && [ -f "$hh/home/.claude.old-20261214-1151/.credentials.json" ] && [ -f "$hh/home/.claude.old-20261214-1151/projects/p/memory/n.md" ] || { echo "FAIL health fix old-claude-copy"; fail=1; }
    [ "$(hrun --workspace "$hws" --json | "$hnode" -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>console.log(JSON.parse(s).findings.map(f=>f.id).join(" ")))')" = "guards-everywhere path-local-bin moved-lmstudio" ] || { echo "FAIL health still lists what its Fixes dealt with"; fail=1; }
    # the count check: a zip with one file missing removes nothing and is kept for a look
    hh="$tmp/hh2"; mkdir -p "$hh"; hmk "$hh"; hset "$hh"
    hout=$(hmod 'const plan = (await m.gather(env, "old-plugin-versions")).plans["old-plugin-versions"]; try { m.archivePlan(env, plan, { zip: (files, o) => m.defaultZip(files.slice(1), o) }); console.log("NOT REFUSED") } catch (e) { console.log(e.message) }')
    echo "$hout" | grep -q 'the zip holds 2 files but 3 were archived. Nothing was removed' && [ "$(cd "$hh/home/.claude/plugins/cache" && find . -type f | wc -l | tr -d ' ')" = 4 ] \
      && ls "$hh"/ws/backups/claude-home-cleanup-*/old-plugin-versions-*.failed.zip > /dev/null 2>&1 || { echo "FAIL health removed files after a zip with a file missing: $hout"; fail=1; }
    # a listing whose time is up says so for every kind, and such a plan archives nothing
    hout=$(hmod 'const { plans } = await m.gather(env, undefined, { ms: -1 }); for (const plan of Object.values(plans)) { try { m.archivePlan(env, plan); console.log("NOT REFUSED") } catch (e) { console.log(plan.partial, e.message) } }')
    [ "$(echo "$hout" | grep -c '^true not all of it was read; nothing was removed')" = 5 ] && [ "$(cd "$hh/home/.claude/plugins/cache" && find . -type f | wc -l | tr -d ' ')" = 4 ] || { echo "FAIL health archived from a listing that ran out of time: $hout"; fail=1; }
    # housekeeping: off until lean-gate.json says monthly; then the four archives once in 30 days, memory folders untouched
    hrun housekeeping --workspace "$hws" | grep -q '^Housekeeping is off' && [ -f "$hh/home/.claude/file-history/$hu4/a@v1" ] || { echo "FAIL housekeeping ran while it was off"; fail=1; }
    printf '{"housekeeping":"monthly"}\n' > "$hh/home/.claude/lean-gate.json"
    hrun housekeeping --workspace "$hws" | grep -q '^Housekeeping done' && [ ! -e "$hh/home/.claude/file-history/$hu4" ] && [ ! -e "$hh/home/.claude/projects/E--Claude-Worktrees-gone/$hu3.jsonl" ] \
      && [ -f "$hh/home/.claude/projects/E--Claude-Worktrees-gone/memory/m.md" ] && [ -f "$hh/home/.claude/projects/E--Claude-Sessions-proj/memory/notes.md" ] && [ -d "$hh/home/.claude.old-20261214-1151/big" ] || { echo "FAIL housekeeping"; fail=1; }
    hrun housekeeping --workspace "$hws" | grep -q '^Housekeeping is not due' || { echo "FAIL housekeeping ran twice in a month"; fail=1; }
  else
    echo "note: no bsdtar here; the health archive checks were skipped"
  fi

  # D37: start keeps the short prompt, no MCP, no skill listing and six tools; --with adds Agent or the skills back.
  out=$(cd "$tmp" && CLAUDE_CONFIG_DIR="$tmp/cfg" LEAN_CLAUDE=/bin/true cmd_start --dry-run 2>&1)
  echo "$out" | grep -q -- '--system-prompt-file' && echo "$out" | grep -q -- '--strict-mcp-config' && echo "$out" | grep -q -- '--disable-slash-commands' && echo "$out" | grep -q -- '--disallowedTools EndConversation' && echo "$out" | grep -q 'ponytail@ponytail' && echo "$out" | grep -q 'Bash\\,Read\\,Edit\\,Write $' || { echo "FAIL start dry run: $out"; fail=1; }
  out=$(cd "$tmp" && CLAUDE_CONFIG_DIR="$tmp/cfg" LEAN_CLAUDE=/bin/true cmd_start --with agents --with wp --with search --dry-run 2>&1)
  echo "$out" | grep -q 'Write\\,Grep\\,Glob\\,Agent $' && ! echo "$out" | grep -q -- '--disable-slash-commands' || { echo "FAIL start --with: $out"; fail=1; }

  return $fail
}

# 4.0 P7 (3.1 D14 to D16): the WordPress standards: the Health finding, the session-start nudge, status, and the update brief. The record
# is the plugin's own file and its age moves every day, so every command here is pointed at a scratch one (LEAN_WP_STANDARDS) and the real
# date never decides a result. Fake WordPress and Node folders, a fake Claude home and a scratch lean-gate repo, all under the selftest's
# temp folder; nothing is fetched (the update only writes a brief). Returns 1 when a check fails.
selftest_standards() {
  local tmp="$1" self="$2" fail=0 st sw root core n out rc rp job md
  st="$tmp/std"; root="$(cd "$(dirname "$self")/.." && pwd)"; core="$root/core"
  mkdir -p "$st/cfg" "$st/home" "$st/data" "$st/ws" "$st/wp" "$st/site" "$st/node" "$st/lib" "$st/plain"
  sw=$(cd "$st" && { pwd -W 2>/dev/null || pwd; })
  # the date n days ago as the record writes it; a record of that age with one tool version in it; a record with a date that is none
  ago() { node -e 'const d = new Date(); d.setDate(d.getDate() - Number(process.argv[1])); const p = n => String(n).padStart(2, "0"); console.log(`${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`)' "$1"; }
  for n in 3 30 31 40; do printf '{\n  "updated": "%s",\n  "tools": { "wpcs": "9.1.0", "plugin-check": null }\n}\n' "$(ago "$n")" > "$st/r$n.json"; done
  printf '{"updated":"2026-02-30"}\n' > "$st/bad.json"
  printf '<?php\n/**\n * Plugin Name: Standards Demo\n */\n' > "$st/wp/demo.php"; : > "$st/site/wp-config.php"
  printf '{"name":"x","version":"1.0.0"}\n' > "$st/node/package.json"
  # a folder the old shell guess calls WordPress (composer.json says the word) and the project card does not
  printf '{"name":"x/y","description":"a wordpress helper"}\n' > "$st/lib/composer.json"
  # session start named $1, in folder $2, with the record $3 and the source $4 (startup when left out); its output goes to $st/out-$1.
  # The Claude home is a scratch one and each start has its own plugin data folder, so the starts can run together: one takes seconds.
  hk() { (cd "$st/$2" && printf '{"source":"%s"}' "${4:-startup}" | HOME="$sw/home" USERPROFILE="$sw/home" CLAUDE_CONFIG_DIR="$sw/cfg" CLAUDE_PLUGIN_DATA="$sw/data-$1" CLAUDE_PLUGIN_ROOT="$root" LEAN_WP_STANDARDS="$sw/$3" node "$root/scripts/session-start.mjs" > "$st/out-$1" 2>&1); }
  nudges() { grep -c '^lean-gate: WordPress standards last updated' "$st/out-$1"; }
  # the CLI from folder $1 with the record $2
  sc() { local d="$1" r="$2"; shift 2; (cd "$d" && HOME="$sw/home" USERPROFILE="$sw/home" CLAUDE_CONFIG_DIR="$sw/cfg" LEAN_WP_STANDARDS="$sw/$r" node "$core/cli.mjs" "$@" 2>&1); }

  # D14 nudge at session start: one line, in a WordPress folder only, once the suite is over 30 days old (30 is quiet, 31 speaks); a
  # resumed or compacted conversation saw it when it started and a cleared one is a new start; the hook's startup_notes switch turns it off
  mkdir -p "$st/wpoff"; cp "$st/wp/demo.php" "$st/wpoff/"; printf '{"helpers":{"startup_notes":false}}\n' > "$st/wpoff/.lean-gate.json"
  hk a wp r40.json & hk b node r40.json & hk c lib r40.json & hk d wp r40.json resume & hk e wp r40.json compact & hk f wp r40.json clear &
  hk g wp r30.json & hk h wp r31.json & hk i wp none.json & hk j wpoff r40.json &
  wait
  [ "$(nudges a)" = 1 ] && grep -qx 'lean-gate: WordPress standards last updated 40 days ago: run lean-gate standards update' "$st/out-a" || { echo "FAIL nudge in a WordPress folder: $(cat "$st/out-a")"; fail=1; }
  [ "$(nudges g)" = 0 ] && [ "$(nudges h)" = 1 ] && grep -qx 'lean-gate: WordPress standards last updated 31 days ago: run lean-gate standards update' "$st/out-h" || { echo "FAIL nudge at 30 and at 31 days"; fail=1; }
  [ "$(nudges i)" = 0 ] || { echo "FAIL nudge with no record"; fail=1; }
  [ "$(nudges b)" = 0 ] && [ "$(nudges c)" = 0 ] || { echo "FAIL nudge outside a WordPress folder (a Node folder, or one only the old shell guess calls WordPress)"; fail=1; }
  [ "$(nudges d)" = 0 ] && [ "$(nudges e)" = 0 ] && [ "$(nudges f)" = 1 ] || { echo "FAIL nudge on resume, compact and clear"; fail=1; }
  [ ! -s "$st/out-j" ] || { echo "FAIL the startup_notes switch did not turn the nudge off: $(cat "$st/out-j")"; fail=1; }
  # the hook counts the days itself, with no process: the same days as the calendar says, at the edges (a month, a year, a leap day)
  hkm="$root/scripts/session-start.mjs"; ages="0 1 29 30 31 59 60 61 365 366 367 800 1000 1100"
  for n in $ages; do printf '{"updated": "%s"}\n' "$(ago "$n")" > "$st/age$n.json"; done
  out=$(selftest_js "$hkm" 'for (const n of process.argv.slice(3)) console.log(m.standardsAge(`${process.argv[2]}/age${n}.json`))' "$sw" $ages | tr '\n' ' ')
  [ "$out" = "$ages " ] || { echo "FAIL the hook counted other days than the calendar: $out"; fail=1; }
  [ "$(selftest_js "$hkm" 'console.log(m.standardsAge(process.argv[2]))' "$sw/none.json")" = undefined ] || { echo "FAIL the hook counted days for no record"; fail=1; }
  for n in '{"updated":"soon"}' '{"updated":"2026-1-1"}' '{}'; do
    printf '%s\n' "$n" > "$st/age.json"
    [ "$(selftest_js "$hkm" 'console.log(m.standardsAge(process.argv[2]))' "$sw/age.json")" = undefined ] || { echo "FAIL the hook counted days for $n"; fail=1; }
  done
  # the command the hook runs: a plugin header and wp-config.php are WordPress; Node, a composer.json that only says the word and a bare folder are not
  for n in wp site; do [ "$(sc "$st/$n" r40.json standards nudge)" = 'lean-gate: WordPress standards last updated 40 days ago: run lean-gate standards update' ] || { echo "FAIL standards nudge in $n"; fail=1; }; done
  for n in node lib plain; do [ -z "$(sc "$st/$n" r40.json standards nudge)" ] || { echo "FAIL standards nudge in $n"; fail=1; }; done
  [ -z "$(sc "$st/wp" r30.json standards nudge)" ] && [ -z "$(sc "$st/wp" none.json standards nudge)" ] && [ -z "$(sc "$st/wp" bad.json standards nudge)" ] || { echo "FAIL standards nudge with a fresh, a missing or a bad record"; fail=1; }

  # D16 status: the date, the age and the versions; a record that is missing or has no real date says so (exit 1)
  out=$(sc "$st/wp" r3.json standards status)
  echo "$out" | grep -qx "WordPress standards: last updated $(ago 3), 3 days ago." && echo "$out" | grep -qx 'Up to date: lean-gate asks for an update after 30 days.' && echo "$out" | grep -qx '  WPCS: 9.1.0' && echo "$out" | grep -qx '  Plugin Check: no version recorded yet' || { echo "FAIL standards status: $out"; fail=1; }
  sc "$st/wp" r40.json standards status | grep -qx 'That is over 30 days: run lean-gate standards update.' || { echo "FAIL standards status of a stale record"; fail=1; }
  out=$(sc "$st/wp" none.json standards status); rc=$?
  [ "$rc" = 1 ] && echo "$out" | grep -q 'is missing' || { echo "FAIL standards status with no record: rc $rc $out"; fail=1; }
  out=$(sc "$st/wp" bad.json standards status); rc=$?
  [ "$rc" = 1 ] && echo "$out" | grep -q '"2026-02-30" is not a date like 2026-11-11' || { echo "FAIL standards status with a bad date: rc $rc $out"; fail=1; }
  (cd "$st/wp" && HOME="$sw/home" USERPROFILE="$sw/home" CLAUDE_CONFIG_DIR="$sw/cfg" LEAN_WP_STANDARDS="$sw/r40.json" bash "$self" standards status 2>&1) | grep -q '^WordPress standards: last updated' || { echo "FAIL lean-gate standards status through the launcher"; fail=1; }

  # D14 in Health: a stale record is a finding whose fix is the update command; fresh adds none; a missing or bad record is its own finding
  hl() { local r="$1"; shift; (cd "$st/home" && HOME="$sw/home" USERPROFILE="$sw/home" CLAUDE_CONFIG_DIR="$sw/cfg" LEAN_WP_STANDARDS="$sw/$r" node "$core/cli.mjs" health --workspace "$sw/ws" "$@" 2>&1); }
  hids() { node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>console.log(JSON.parse(s).findings.map(f=>f.id).join(" ")))'; }
  [ "$(hl r40.json --json | hids)" = wp-standards-stale ] && [ -z "$(hl r30.json --json | hids)" ] && [ "$(hl none.json --json | hids)" = wp-standards-missing ] && [ "$(hl bad.json --json | hids)" = wp-standards-unreadable ] || { echo "FAIL health finding for the WordPress standards"; fail=1; }
  hl r40.json --json | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const f=JSON.parse(s).findings[0];process.exit(f.title==="WordPress standards last updated 40 days ago"&&f.fix.kind==="owner"&&f.fix.command==="lean-gate standards update"?0:1)})' || { echo "FAIL health --json does not carry the standards finding"; fail=1; }
  out=$(hl r40.json)
  echo "$out" | grep -q '^Health: 1 thing to look at\.' && echo "$out" | grep -qx '1\. WordPress standards last updated 40 days ago' && echo "$out" | grep -qx '        lean-gate standards update' || { echo "FAIL health listing of the stale standards: $out"; fail=1; }
  [ "$(hl r3.json)" = 'Health: nothing to fix.' ] || { echo "FAIL health lists fresh standards"; fail=1; }
  out=$(sc "$st/home" r40.json health fix wp-standards-stale --workspace "$sw/ws"); rc=$?
  [ "$rc" = 3 ] && echo "$out" | grep -qx '  lean-gate standards update' || { echo "FAIL health ran or hid the standards update: rc $rc $out"; fail=1; }

  # every file the brief names is in this repo: a guide or a check that was renamed would leave the brief pointing at nothing
  out=$(selftest_js "$core/dist/standards.js" 'const fs = await import("node:fs"); for (const f of m.FILES) if (!fs.existsSync(`${process.argv[2]}/${f.path}`)) console.log(f.path)' "$root")
  [ -z "$out" ] || { echo "FAIL the update brief names files that are not in the repo: $out"; fail=1; }

  # D16 update, in a scratch lean-gate repo: a job holding the brief and nothing else (no guide edit, no commit, nothing fetched)
  rp="$st/repo"; mkdir -p "$rp/.claude-plugin" "$rp/skills/lean-gate/reference"
  printf '{"name":"lean-gate"}\n' > "$rp/.claude-plugin/plugin.json"; cp "$st/r40.json" "$rp/skills/lean-gate/reference/wp-standards.json"; printf '# guide\n' > "$rp/skills/lean-gate/WORDPRESS.md"
  (cd "$rp" && git init -q && git add -A && git -c user.email=t@t -c user.name=t commit -qm base) > /dev/null 2>&1
  md=$(cd "$rp" && md5sum skills/lean-gate/WORDPRESS.md skills/lean-gate/reference/wp-standards.json)
  # the repo's own record is the one read: the record named in the environment is not there
  out=$(sc "$rp" none.json standards update); rc=$?
  job="$rp/docs/jobs/$(ago 0)-wp-standards"
  [ "$rc" = 0 ] && [ -f "$job/CONTEXT.md" ] && echo "$out" | grep -q '^Wrote the update brief as a job: ' && [ -z "$(ls -A "$job/output")" ] || { echo "FAIL standards update did not make the job: rc $rc $out"; fail=1; }
  grep -qx "Last update: $(ago 40) (40 days ago). Read what the sources below changed since then, and bring the guide and the checks up to date." "$job/CONTEXT.md" && grep -q '^status: draft$' "$job/CONTEXT.md" \
    && grep -q 'Make a branch in the lean-gate repo' "$job/CONTEXT.md" && grep -q 'Write the what-changed list' "$job/CONTEXT.md" && grep -q 'Run the selftest: `bash bin/lean-gate selftest`' "$job/CONTEXT.md" \
    && grep -q 'Ask the owner before merging, and again before releasing' "$job/CONTEXT.md" && grep -q "set \`updated\` to that day's date" "$job/CONTEXT.md" && grep -qF -- '`skills/lean-gate/WORDPRESS.md`' "$job/CONTEXT.md" \
    && grep -qF -- '`core/wporg-cli.mjs`' "$job/CONTEXT.md" || { echo "FAIL the update brief is missing a part"; fail=1; }
  for n in https://developer.wordpress.org/plugins/ https://github.com/WordPress/plugin-check/releases https://make.wordpress.org/core/tag/dev-notes/ https://developer.woocommerce.com/blog/ https://patchstack.com/articles/ https://www.wordfence.com/blog/ https://wpscan.com/blog/; do
    grep -qF -- "$n" "$job/CONTEXT.md" || { echo "FAIL the update brief lacks the source $n"; fail=1; }
  done
  [ "$(cd "$rp" && git status --porcelain)" = '?? docs/' ] && [ "$(cd "$rp" && git log --oneline | wc -l | tr -d ' ')" = 1 ] && [ "$(cd "$rp" && md5sum skills/lean-gate/WORDPRESS.md skills/lean-gate/reference/wp-standards.json)" = "$md" ] \
    || { echo "FAIL standards update changed more than the job: $(cd "$rp" && git status --porcelain)"; fail=1; }
  sc "$rp" none.json job list | grep -Eq '^[0-9-]+-wp-standards  draft  code  inputs:[1-9][0-9]*  outputs:0  check:none$' || { echo "FAIL the update job is not a job lean-gate job list reads"; fail=1; }
  sc "$rp" none.json standards update > /dev/null; [ -f "$rp/docs/jobs/$(ago 0)-wp-standards-2/CONTEXT.md" ] || { echo "FAIL a second update did not get its own job"; fail=1; }
  # a job that cannot be made (docs/jobs is a file here): the brief is printed all the same, the exit is 1, and nothing is written
  mkdir -p "$st/repo2/.claude-plugin" "$st/repo2/skills/lean-gate/reference" "$st/repo2/docs"; printf '{"name":"lean-gate"}\n' > "$st/repo2/.claude-plugin/plugin.json"
  cp "$st/r40.json" "$st/repo2/skills/lean-gate/reference/wp-standards.json"; : > "$st/repo2/docs/jobs"; git init -q "$st/repo2"
  out=$(sc "$st/repo2" none.json standards update); rc=$?
  [ "$rc" = 1 ] && echo "$out" | grep -q 'no job was made' && echo "$out" | grep -qx "Last update: $(ago 40) (40 days ago). Read what the sources below changed since then, and bring the guide and the checks up to date." && [ -f "$st/repo2/docs/jobs" ] \
    || { echo "FAIL standards update when the job cannot be made: rc $rc"; fail=1; }
  # outside the lean-gate repo (a bare folder, another repo) the brief is printed and nothing is made
  git init -q "$st/other"
  for n in plain other; do
    out=$(sc "$st/$n" r40.json standards update); rc=$?
    [ "$rc" = 0 ] && echo "$out" | grep -q 'this folder is not the lean-gate repo, so no job was made' && echo "$out" | grep -qx "Last update: $(ago 40) (40 days ago). Read what the sources below changed since then, and bring the guide and the checks up to date." && [ ! -e "$st/$n/docs" ] || { echo "FAIL standards update in $n: rc $rc"; fail=1; }
  done
  # no record in the repo: no job, and it says why
  mv "$rp/skills/lean-gate/reference/wp-standards.json" "$st/away.json"
  out=$(sc "$rp" r40.json standards update); rc=$?
  [ "$rc" = 1 ] && echo "$out" | grep -q 'no update can start' && [ "$(ls "$rp/docs/jobs" | wc -l | tr -d ' ')" = 2 ] || { echo "FAIL standards update with no record: rc $rc $out"; fail=1; }
  # nothing of the owner's was written
  [ -z "$(ls -A "$st/cfg")" ] || { echo "FAIL the fake Claude home was written by the standards commands: $(ls -A "$st/cfg")"; fail=1; }
  return $fail
}

# 4.0 P8 batch 6: the SessionStart hook in Node (scripts/session-start.mjs). The lines in cmd_selftest and selftest_standards run it; this
# block checks what the port made new (a stdin left open, the ages find counted, the names of the marks, the byte count, a data folder that
# cannot be written, the source read from the first line, a plugin header on a 64 KB block edge) and the branches that need files in the
# Claude folder (the global switch and mode, scope, the registry, the 2.x migration and first-run lines, a machine scan with an env file,
# the settings repo, the rules block). Those are compared with the shell hook's output for as long as scripts/session-start.sh is in the
# repo. Every start has a Claude home, config folder and data folder of its own under the selftest's temp folder, and CLAUDE_PLUGIN_ROOT
# is this repo. Returns 1 when a check fails.
selftest_session_start() {
  local tmp="$1" self="$2" fail=0 root rootw hk shk ss w m x rc S='{"source":"startup"}'
  root="$(cd "$(dirname "$self")/.." && pwd)"; rootw=$(cd "$root" && { pwd -W 2>/dev/null || pwd; }); hk="$root/scripts/session-start.mjs"; shk="$root/scripts/session-start.sh"
  ss="$tmp/ss6"; mkdir -p "$ss/proj/docs" "$ss/plain" "$ss/tmp"; : > "$ss/proj/CLAUDE.md"
  w=$(cd "$ss" && { pwd -W 2>/dev/null || pwd; })
  # a Claude home called $1 with its lean-gate folder; $2 is the text of its lean-gate.json unless it is -
  sshome() { mkdir -p "$ss/$1/home/.claude/lean-gate"; [ "${2:--}" = - ] || printf '%s\n' "$2" > "$ss/$1/home/.claude/lean-gate.json"; }
  # the hook ($1: node, or bash for the shell one) under home $2, in folder $3, with input $4 on stdin; its data folder is $ss/data-$1 and its
  # env file $ss/env-$1; the words after are VAR=value for it
  ssrun() {
    local kind="$1" home="$2" dir="$3" input="$4" cmd; shift 4
    cmd=(node "$hk"); [ "$kind" = bash ] && cmd=(bash "$shk")
    (cd "$dir" && printf '%s' "$input" | env HOME="$w/$home/home" USERPROFILE="$w/$home/home" CLAUDE_CONFIG_DIR="$w/$home/home/.claude" CLAUDE_PLUGIN_DATA="$w/data-$kind" CLAUDE_ENV_FILE="$w/env-$kind" CLAUDE_PLUGIN_ROOT="$rootw" TMPDIR="$w/tmp" "$@" "${cmd[@]}" 2>/dev/null)
  }
  # what a hook left in its data folder: the names and the contents (the number of a setup mark is the folder's cksum, which Git Bash writes
  # as /tmp/... here and Node as the Windows folder, so it is left out of the name; start-chars is checked on its own below, as 5.0 has
  # lines the shell hook never had)
  ssleft() { (cd "$ss/data-$1" 2>/dev/null && find . -type f ! -name start-chars | sort | while IFS= read -r x; do echo "$x" | sed 's/setup-nag-[0-9]*/setup-nag-N/'; cat "$x"; done); }
  # both hooks, the same words as ssrun after the name: the same text (but for the 5.0 grill line), the same files in the data folder and
  # the same env file; the Node hook's text stays in $ss/out-node
  sscmp() {
    local name="$1"; shift
    rm -rf "$ss/data-node" "$ss/data-bash" "$ss/env-node" "$ss/env-bash"
    ssrun node "$@" > "$ss/out-node"
    [ -f "$shk" ] || return 0
    ssrun bash "$@" > "$ss/out-bash"
    grep -v '^lean-gate grilling ' "$ss/out-node" | cmp -s - "$ss/out-bash" || { echo "FAIL session start $name: the Node hook printed other text than the shell hook: $(diff "$ss/out-bash" "$ss/out-node" | head -n 4)"; fail=1; }
    [ "$(ssleft node)" = "$(ssleft bash)" ] || { echo "FAIL session start $name: the Node hook left other files than the shell hook"; fail=1; }
    [ ! -e "$ss/env-node" ] && [ ! -e "$ss/env-bash" ] || cmp -s "$ss/env-node" "$ss/env-bash" || { echo "FAIL session start $name: the env files differ"; fail=1; }
  }
  sshome g1 '{}'; sshome g2 '{}'; : > "$ss/g2/home/.claude/lean-gate/migrated-3.0"
  sshome g3 '{"scope":"everywhere"}'; sshome g4 '{"startup_notes":false}'; sshome g5 '{"mode":"off"}'
  # the registry names the folder as the platform writes it (C:/...); the shell hook sees a folder under /tmp as /tmp/..., so it is named both ways
  sshome g6; mkdir -p "$ss/reg/a/b" "$ss/regx"; printf '[{"name":"reg","path":"%s"},{"name":"reg2","path":"%s"}]\n' "$(printf '%s' "$w/reg" | tr 'a-z' 'A-Z')" "$ss/reg" > "$ss/g6/home/.claude/lean-projects.json"
  sshome g7 '{}'; printf '{"confirmedTools":["php"],"found":[{"name":"php","kind":"tool","path":"%s/tools/php.exe","version":"8","drivable":false}]}\n' "$w" > "$ss/g7/home/.claude/lean-gate/machine.json"
  sshome g8 '{}'; git init -q "$ss/g8/home/.claude/lean-gate/settings-repo"; git -C "$ss/g8/home/.claude/lean-gate/settings-repo" -c user.email=t@t -c user.name=t commit -q --allow-empty -m base
  mkdir -p "$ss/rules"; printf '# A\n<!-- lean-gate rules: start -->\n- old\n<!-- lean-gate rules: end -->\n' > "$ss/rules/AGENTS.md"

  # a global file: no first-run line, and the 2.x migration line until its marker is there; the byte count it records is what it printed
  sscmp "with a global file" g1 "$ss/proj" "$S"
  grep -q '^lean-gate 3.0: settings from 2.x are not migrated yet' "$ss/out-node" && ! grep -q '^lean-gate: first run on this machine' "$ss/out-node" || { echo "FAIL session start with a global file: $(cat "$ss/out-node")"; fail=1; }
  [ "$(cat "$ss/data-node/start-chars")" = "$(($(wc -c < "$ss/out-node") - 1))" ] || { echo "FAIL session start recorded $(cat "$ss/data-node/start-chars") characters for $(wc -c < "$ss/out-node") bytes of text"; fail=1; }
  sscmp "with the 3.0 marker" g2 "$ss/proj" "$S"
  ! grep -q 'settings from 2.x' "$ss/out-node" || { echo "FAIL session start printed the migration line with the marker there"; fail=1; }
  # the switch and the mode in the global file: nothing printed and nothing recorded
  for x in g4 g5; do
    sscmp "the global file turns it off ($x)" $x "$ss/proj" "$S"
    [ ! -s "$ss/out-node" ] && [ ! -e "$ss/data-node/start-chars" ] || { echo "FAIL session start spoke with the global file off ($x): $(cat "$ss/out-node")"; fail=1; }
  done
  # a project by scope, and by the registry (a folder below a registered one, not a sibling that starts with its name)
  sscmp "scope everywhere" g3 "$ss/plain" "$S"
  grep -qx '\[lean-gate skill loaded at session start\]' "$ss/out-node" || { echo "FAIL session start skipped the skill with scope everywhere"; fail=1; }
  sscmp "a registered folder" g6 "$ss/reg/a/b" "$S"
  grep -qx '\[lean-gate skill loaded at session start\]' "$ss/out-node" || { echo "FAIL session start skipped the skill in a registered folder"; fail=1; }
  sscmp "next to a registered folder" g6 "$ss/regx" "$S"
  ! grep -q 'skill loaded' "$ss/out-node" || { echo "FAIL session start took a sibling of a registered folder for a project"; fail=1; }
  # a machine scan: the confirmed tool's folder goes to the env file the session gave
  sscmp "a machine scan" g7 "$ss/proj" "$S"
  grep -q '^export PATH="/' "$ss/env-node" || { echo "FAIL session start wrote no PATH to the env file: $(cat "$ss/env-node" 2>&1)"; fail=1; }
  # the settings repo (a clone with no remote: the pull says so) not on resume; a stale rules block
  sscmp "a settings repo" g8 "$ss/proj" "$S"
  grep -q '^sync: pull failed' "$ss/out-node" || { echo "FAIL session start did not pull the settings repo: $(cat "$ss/out-node")"; fail=1; }
  sscmp "a settings repo on resume" g8 "$ss/proj" '{"source":"resume"}'
  ! grep -q '^sync: ' "$ss/out-node" || { echo "FAIL session start pulled the settings repo on resume"; fail=1; }
  # a settings repo whose remote accepts and never answers (a stand-in server): the pull is stopped inside the hook's own 10 s and the
  # other lines still print (the shell hook went past 10 s here and printed nothing)
  node -e 'require("net").createServer(() => {}).listen(0, "127.0.0.1", function () { require("fs").writeFileSync(process.argv[1], String(this.address().port)) }); setTimeout(() => process.exit(), 30000)' "$ss/port" &
  for x in 1 2 3 4 5 6 7 8 9 10; do [ -s "$ss/port" ] && break; sleep 0.3; done
  sshome g9 '{}'; git init -q "$ss/g9/home/.claude/lean-gate/settings-repo"
  git -C "$ss/g9/home/.claude/lean-gate/settings-repo" -c user.email=t@t -c user.name=t commit -q --allow-empty -m base
  git -C "$ss/g9/home/.claude/lean-gate/settings-repo" remote add origin "git://127.0.0.1:$(cat "$ss/port")/x"
  x=$(git -C "$ss/g9/home/.claude/lean-gate/settings-repo" symbolic-ref --short HEAD)
  git -C "$ss/g9/home/.claude/lean-gate/settings-repo" config branch.$x.remote origin; git -C "$ss/g9/home/.claude/lean-gate/settings-repo" config branch.$x.merge refs/heads/$x
  m=$(date +%s%N); ssrun node g9 "$ss/proj" "$S" > "$ss/out-hang"; m=$((($(date +%s%N) - m) / 1000000))
  kill $! 2> /dev/null
  [ "$m" -lt 9500 ] && grep -q '^lean-gate (always on)' "$ss/out-hang" && grep -qx '\[lean-gate skill loaded at session start\]' "$ss/out-hang" || { echo "FAIL session start did not stop a pull that never answers in time ($m ms)"; fail=1; }
  sscmp "a stale rules block" g1 "$ss/rules" "$S"
  grep -q '^lean-gate: the AGENTS.md rules block is out of date' "$ss/out-node" || { echo "FAIL session start did not check the rules block: $(cat "$ss/out-node")"; fail=1; }

  # the source is read from the first line, wherever it stands on it (the last one there), and from nothing else
  for x in 'x "source": "resume" y' '{"source":"startup","x":{"source":"resume"}}' $'{"source":"resume"}\n{"source":"startup"}'; do
    ssrun node g3 "$ss/plain" "$x" | grep -q 'skill loaded' && { echo "FAIL session start did not read a resume source from: $x"; fail=1; }
  done
  ssrun node g3 "$ss/plain" '{"x":{"source":"resume"},"source":"startup"}' | grep -q 'skill loaded' || { echo "FAIL session start read the first source of a line, not the last"; fail=1; }
  ssrun node g3 "$ss/plain" $'{\n"source":"resume"\n}' | grep -q 'skill loaded' || { echo "FAIL session start read a source from a line after the first"; fail=1; }
  # a stdin left open is not waited for: it goes on after 2 s, not when the input ends (4 s here)
  (cd "$ss/proj" && sleep 4 | { t=$(date +%s%N); env HOME="$w/g1/home" USERPROFILE="$w/g1/home" CLAUDE_CONFIG_DIR="$w/g1/home/.claude" CLAUDE_PLUGIN_DATA="$w/data-open" CLAUDE_PLUGIN_ROOT="$rootw" TMPDIR="$w/tmp" node "$hk" > "$ss/open-out" 2>/dev/null; echo $((($(date +%s%N) - t) / 1000000)) > "$ss/open-ms"; })
  [ "$(cat "$ss/open-ms")" -lt 3500 ] && grep -q '^lean-gate (always on)' "$ss/open-out" || { echo "FAIL session start waited for an open stdin ($(cat "$ss/open-ms") ms)"; fail=1; }
  # the byte count it records is bytes, not letters (a memory note with letters beyond ASCII), and a folder whose name makes no memory key
  # (a drive root: the memory command dies there) does not end the hook: the lines still come
  mkdir -p "$ss/mem/proj"; printf -- '- 2026-12-01 [note] caf\xc3\xa9 \xe2\x82\xac\n' > "$ss/mem/proj/notes.md"
  ssrun node g1 "$ss/proj" "$S" LEAN_MEMORY="$w/mem" > "$ss/out-mem"
  grep -q 'newest: .*caf' "$ss/out-mem" && [ "$(cat "$ss/data-node/start-chars")" = "$(($(wc -c < "$ss/out-mem") - 1))" ] || { echo "FAIL session start recorded $(cat "$ss/data-node/start-chars") for $(wc -c < "$ss/out-mem") bytes, with a note beyond ASCII in it"; fail=1; }
  x=/; [ -d /c ] && x=/c/; ssrun node g1 "$x" "$S" | grep -q '^lean-gate (always on)' || { echo "FAIL session start ended where the memory command died (in $x)"; fail=1; }
  # a data folder that is a file: the text still comes, and the exit code is 0
  printf 'x' > "$ss/datafile"
  ssrun node g1 "$ss/proj" "$S" CLAUDE_PLUGIN_DATA="$w/datafile" > "$ss/out-file"; rc=$?
  [ "$rc" = 0 ] && grep -q '^lean-gate (always on)' "$ss/out-file" || { echo "FAIL session start failed on a data folder it cannot write (exit $rc)"; fail=1; }
  # housekeeping counts whole days as find did: -mtime +7 takes 8 days, +30 takes 31; and the setup mark is named by the cksum of the folder
  # as Git Bash writes it (C:\x is /c/x), so the marks the shell hook made are the ones this one reads
  mkdir -p "$ss/hdata/sessions"
  # a file as old as $2 hours (touch -d "7 days 12 hours ago" would turn the days the other way)
  old() { : > "$1"; touch -d "@$(($(date +%s) - $2 * 3600))" "$1"; }
  old "$ss/hdata/guard-docs-keep" $((7 * 24 + 12)); old "$ss/hdata/guard-docs-go" $((8 * 24)); old "$ss/hdata/nudge-keep" $((6 * 24 + 23)); old "$ss/hdata/nudge-go" $((9 * 24))
  old "$ss/hdata/sessions/2026-01-01-keep.md" $((30 * 24 + 12)); old "$ss/hdata/sessions/2026-01-02-move.md" $((31 * 24 + 1))
  # an aged draft whose name is taken in archive/ stays where it is, and the archived one is not touched
  old "$ss/hdata/sessions/2026-01-03-dup.md" $((40 * 24)); mkdir -p "$ss/hdata/sessions/archive"; printf 'kept\n' > "$ss/hdata/sessions/archive/2026-01-03-dup.md"
  ssrun node g1 "$ss/proj" "$S" CLAUDE_PLUGIN_DATA="$w/hdata" > /dev/null
  [ -e "$ss/hdata/guard-docs-keep" ] && [ ! -e "$ss/hdata/guard-docs-go" ] && [ -e "$ss/hdata/nudge-keep" ] && [ ! -e "$ss/hdata/nudge-go" ] \
    && [ -e "$ss/hdata/sessions/2026-01-01-keep.md" ] && [ -e "$ss/hdata/sessions/archive/2026-01-02-move.md" ] && [ ! -e "$ss/hdata/sessions/2026-01-02-move.md" ] || { echo "FAIL session start housekeeping by whole days"; fail=1; }
  [ -e "$ss/hdata/sessions/2026-01-03-dup.md" ] && [ "$(cat "$ss/hdata/sessions/archive/2026-01-03-dup.md")" = kept ] || { echo "FAIL session start moved a draft over an archived one"; fail=1; }
  m=$(cd "$ss/proj" && { pwd -W 2>/dev/null || pwd; } | sed -E 's#^([A-Za-z]):/#/\l\1/#' | tr -d '\n' | cksum | cut -d' ' -f1)
  [ "$(cat "$ss/hdata/setup-nag-$m" 2>/dev/null)" = 1 ] || { echo "FAIL session start named its setup mark otherwise than the shell hook did (setup-nag-$m): $(ls "$ss/hdata")"; fail=1; }
  for x in '' abc '/e/Claude Sessions/x' "$(printf 'caf\xc3\xa9 \xe2\x82\xac')" "$(head -c 300 /dev/zero | tr '\0' x)"; do
    [ "$(printf '%s' "$x" | selftest_js "$hk" 'let s = ""; for await (const c of process.stdin) s += c; console.log(m.cksum(s))')" = "$(printf '%s' "$x" | cksum | cut -d' ' -f1)" ] || { echo "FAIL the hook's cksum differs from cksum on: $x"; fail=1; }
  done
  # a plugin header split by the block the file is read in (7 characters in the first 64 KB, 5 in the next)
  mkdir -p "$ss/wpe"; { printf '<?php\n'; head -c 65523 /dev/zero | tr '\0' x; printf 'Plugin Name: edge\n'; } > "$ss/wpe/e.php"
  ssrun node g1 "$ss/wpe" "$S" | grep -q '^WordPress project detected' || { echo "FAIL session start missed a plugin header on a block edge"; fail=1; }
  return $fail
}

# 4.0 P6 (D45 to D50, D14 to D16): templates with versions, the card (placeholders, shared folders, skill links), the two-read check,
# the setup questions file and skill links by type. It runs the real CLI in scratch folders under the selftest's temp folder, with a
# fake Claude home and a fake vault; no file of the owner is named. Returns 1 when a check fails.
selftest_p6() {
  local tmp="$1" self="$2" fail=0 p6 core v out rc b t
  p6="$tmp/p6"; core="$(cd "$(dirname "$self")/.." && pwd)/core"; v="$p6/ws"
  mkdir -p "$p6/cfg" "$p6/cfg2" "$v/_lean" "$v/_templates/draft" "$v/_templates/Bad_Name" "$p6/off/wp/wp-a" "$p6/off/wp/wp-b" "$p6/outside/docs"
  printf 'a\n' > "$p6/off/wp/wp-a/SKILL.md"; printf 'b\n' > "$p6/off/wp/wp-b/SKILL.md"
  pw() { (cd "$v" && CLAUDE_CONFIG_DIR="$p6/cfg" LEAN_SKILLS_OFF="$p6/off" node "$core/cli.mjs" "$@" 2>&1); }
  # A link to a folder made by node (a junction on Windows, which needs no rights); only ever to a folder inside the temp folder.
  mklink() { node -e "require('fs').symlinkSync(process.argv[1], process.argv[2], 'junction')" "$1" "$2"; }
  unlinkdir() { node -e "const fs = require('fs'); try { fs.rmdirSync(process.argv[1]) } catch { fs.unlinkSync(process.argv[1]) }" "$1"; }
  # The wp-plugin template as version $1 has it.
  tplv() {
    t="$v/_templates/wp-plugin"; mkdir -p "$t/docs"
    printf -- '---\ntype: wp-plugin\nversion: %s\n---\n# WordPress plugin\n' "$1" > "$t/TEMPLATE.md"
    printf '@AGENTS.md\n' > "$t/CLAUDE.md"; printf '# Context\n\nRead `docs/PLAN.md` next.\n' > "$t/CONTEXT.md"; printf '# Keep\n' > "$t/docs/KEEP.md"
    if [ "$1" = 1.0 ]; then
      printf -- '---\ntype: project\n---\n# Plugin\n\nStart at `CONTEXT.md`.\n' > "$t/AGENTS.md"; printf '# Handoff\n\nold handoff\n' > "$t/docs/HANDOFF.md"
      printf '<!-- needs-input -->\n# Plan\n\nold plan\n' > "$t/docs/PLAN.md"; printf '# Drop\n' > "$t/docs/DROP.md"; rm -f "$t/docs/NEW.md"
    else
      printf -- '---\ntype: project\n---\n# Plugin\n\nStart at `CONTEXT.md`. New in 1.1.\n' > "$t/AGENTS.md"; printf '# Handoff\n\nnew handoff\n' > "$t/docs/HANDOFF.md"
      printf '<!-- needs-input -->\n# Plan\n\nnew plan\n' > "$t/docs/PLAN.md"; printf '# New\n' > "$t/docs/NEW.md"; rm -f "$t/docs/DROP.md"
    fi
  }
  tplv 1.0

  # D49 list: the vault's templates with their versions, a folder that is no template said so, the plugin's own after them, and a
  # vault template hides a plugin one of the same name
  out=$(pw template list)
  echo "$out" | grep -qx '  wp-plugin 1.0' && echo "$out" | grep -qx '  draft: not usable: it has no TEMPLATE.md' && echo "$out" | grep -q '^  Bad_Name: not usable: the folder name is not lower-case' || { echo "FAIL template list: $out"; fail=1; }
  mkdir -p "$p6/plug/core" "$p6/plug/_templates/node-app" "$p6/plug/_templates/wp-plugin"; cp "$core"/*.mjs "$p6/plug/core/"; cp -r "$core/dist" "$p6/plug/core/dist"
  printf -- '---\ntype: node-app\nversion: 2.3\n---\n' > "$p6/plug/_templates/node-app/TEMPLATE.md"; printf '# node\n' > "$p6/plug/_templates/node-app/AGENTS.md"
  printf -- '---\ntype: wp-plugin\nversion: 7.0\n---\n' > "$p6/plug/_templates/wp-plugin/TEMPLATE.md"
  out=$(cd "$v" && CLAUDE_CONFIG_DIR="$p6/cfg" node "$p6/plug/core/cli.mjs" template list 2>&1)
  echo "$out" | grep -qx '  node-app 2.3' && echo "$out" | grep -q '^in the plugin' && echo "$out" | grep -qx '  wp-plugin: not used, the vault has a template with this name' && ! echo "$out" | grep -q 'wp-plugin 7.0' || { echo "FAIL template list with the plugin's own: $out"; fail=1; }
  # a project folder outside the vault still gets the vault's template (found from where the command runs), not the plugin's of that name
  out=$(cd "$v" && CLAUDE_CONFIG_DIR="$p6/cfg" node "$p6/plug/core/cli.mjs" template new wp-plugin "$p6/elsewhere" 2>&1)
  echo "$out" | grep -q 'from the wp-plugin template 1.0 (.* files; the vault)' && [ -f "$p6/elsewhere/AGENTS.md" ] || { echo "FAIL template new outside the vault did not use the vault's template: $out"; fail=1; }

  # D49 new: copies the template (not TEMPLATE.md) into a new folder, fills nothing, stamps AGENTS.md, records what it gave
  mkdir -p "$t/config/credentials"; echo x > "$t/config/credentials/a.md"
  out=$(pw template new wp-plugin "$v/proj1"); rc=$?
  [ ! -e "$v/proj1/config" ] && echo "$out" | grep -q '^not copied: the folder of the template named credentials' || { echo "FAIL template new did not name the credentials folder it left out: $out"; fail=1; }
  rm -r "$t/config"
  [ "$rc" = 0 ] && ! echo "$out" | grep -q 'inside a git repository' && grep -qx 'template: wp-plugin@1.0' "$v/proj1/AGENTS.md" && diff <(grep -v '^template: ' "$v/proj1/AGENTS.md") "$t/AGENTS.md" > /dev/null && [ ! -e "$v/proj1/TEMPLATE.md" ] \
    && cmp -s "$t/docs/HANDOFF.md" "$v/proj1/docs/HANDOFF.md" && cmp -s "$t/docs/PLAN.md" "$v/proj1/docs/PLAN.md" && grep -q '"template": "wp-plugin@1.0"' "$v/proj1/setup/template.json" || { echo "FAIL template new: rc $rc $out"; fail=1; }
  pw template new wp-plugin "$v/proj1" > /dev/null && { echo "FAIL template new filled a folder that is not empty"; fail=1; }
  # inside a git repository the new project still gets made, with a note that its files become part of the repository
  git init -q "$p6/gitws"; out=$(pw template new wp-plugin "$p6/gitws/proj"); rc=$?
  [ "$rc" = 0 ] && echo "$out" | grep -q "^note: .*/gitws/proj is inside a git repository" && [ -f "$p6/gitws/proj/AGENTS.md" ] || { echo "FAIL template new inside a git repository: rc $rc $out"; fail=1; }
  pw template new ../x "$v/zz" > /dev/null && { echo "FAIL template new took a path as a template name"; fail=1; }
  pw template new nope "$v/zz" > /dev/null && { echo "FAIL template new took a template that does not exist"; fail=1; }
  [ ! -e "$v/zz" ] || { echo "FAIL a refused template new made its folder"; fail=1; }

  # D45 status: the Markdown files that start with the mark are listed by title (a BOM, CRLF and capitals count); a file that has the
  # mark below its first line, and node_modules, .git, vendor and _lean, do not; at most six folders down
  mkdir -p "$v/proj1/notes" "$v/proj1/node_modules/x" "$v/proj1/.git" "$v/proj1/vendor" "$v/proj1/_lean" "$v/proj1/a/b/c/d/e/f/g"
  printf '\xef\xbb\xbf<!-- NEEDS-INPUT -->\r\n# Brand colours\r\n' > "$v/proj1/notes/b.md"; printf 'body\n<!-- needs-input -->\n' > "$v/proj1/notes/not.md"
  for f in node_modules/x .git vendor _lean; do printf '<!-- needs-input -->\n# Hidden\n' > "$v/proj1/$f/p.md"; done
  printf '<!-- needs-input -->\n# Deep ok\n' > "$v/proj1/a/b/c/d/e/f/ok.md"; printf '<!-- needs-input -->\n# Too deep\n' > "$v/proj1/a/b/c/d/e/f/g/deep.md"
  out=$(pw project status --path "$v/proj1")
  echo "$out" | grep -qx 'waiting on you: 3 files start with <!-- needs-input -->' && echo "$out" | grep -qx '  docs/PLAN.md: Plan' && echo "$out" | grep -qx '  notes/b.md: Brand colours' && echo "$out" | grep -qx '  a/b/c/d/e/f/ok.md: Deep ok' \
    && ! echo "$out" | grep -q 'Hidden\|Too deep\|not.md' && echo "$out" | grep -q 'folders more than 6 levels down' && echo "$out" | grep -qx 'template: wp-plugin 1.0 (up to date)' || { echo "FAIL status placeholders: $out"; fail=1; }
  CLAUDE_CONFIG_DIR="$p6/cfg" bash "$self" status --path "$v/proj1" 2>&1 | grep -qx '  docs/PLAN.md: Plan' || { echo "FAIL lean-gate status is not project status"; fail=1; }
  printf '# Plan\n\nmy own plan\n' > "$v/proj1/docs/PLAN.md"
  pw project status --path "$v/proj1" | grep -qx 'waiting on you: 2 files start with <!-- needs-input -->' || { echo "FAIL a filled placeholder is still listed"; fail=1; }

  # D49 upgrade: a dry run writes nothing and lists add, update, conflict and keep; --apply backs up what it changes, adds and updates,
  # stamps the version and leaves the conflict and the kept files; --undo puts the project back byte for byte
  tplv 1.1
  pw project status --path "$v/proj1" | grep -q '^template: wp-plugin 1.0 (the template has 1.1: lean-gate template upgrade ' || { echo "FAIL status does not say there is a newer template"; fail=1; }
  (cd "$v" && find proj1 -type f | sort | xargs md5sum) > "$p6/before.md5"
  out=$(pw template upgrade --path "$v/proj1"); rc=$?
  [ "$rc" = 0 ] && echo "$out" | grep -q '^template upgrade (dry run: nothing is written)' && echo "$out" | grep -q '^add (1):' && echo "$out" | grep -qx '  docs/NEW.md' && echo "$out" | grep -q '^update (2):' && echo "$out" | grep -qx '  docs/HANDOFF.md' \
    && echo "$out" | grep -q '^conflict (1):' && echo "$out" | grep -qx '  docs/PLAN.md' && echo "$out" | grep -q '^keep (4):' && echo "$out" | grep -qx '  docs/DROP.md' && echo "$out" | grep -q -- '--apply$' \
    && (cd "$v" && find proj1 -type f | sort | xargs md5sum) | cmp -s - "$p6/before.md5" && [ ! -e "$v/backups" ] || { echo "FAIL template upgrade dry run: rc $rc $out"; fail=1; }
  out=$(pw template upgrade --path "$v/proj1" --apply); rc=$?; b=$(ls -d "$v"/backups/template-* 2> /dev/null | tail -n 1)
  [ "$rc" = 0 ] && cmp -s "$t/docs/HANDOFF.md" "$v/proj1/docs/HANDOFF.md" && cmp -s "$t/docs/NEW.md" "$v/proj1/docs/NEW.md" && grep -qx 'my own plan' "$v/proj1/docs/PLAN.md" && ! grep -q 'new plan' "$v/proj1/docs/PLAN.md" \
    && grep -qx 'template: wp-plugin@1.1' "$v/proj1/AGENTS.md" && grep -q 'New in 1.1' "$v/proj1/AGENTS.md" && [ -f "$v/proj1/docs/DROP.md" ] && grep -q 'old handoff' "$b/files/docs/HANDOFF.md" && grep -q 'wp-plugin@1.0' "$b/files/AGENTS.md" \
    && [ ! -e "$b/files/docs/PLAN.md" ] && [ -f "$b/undo.json" ] && echo "$out" | grep -q -- '--undo$' || { echo "FAIL template upgrade --apply: rc $rc $out"; fail=1; }
  pw template upgrade --path "$v/proj1" | grep -q '^up to date' || { echo "FAIL an upgraded project is not up to date"; fail=1; }
  printf 'my edit\n' >> "$v/proj1/docs/HANDOFF.md"
  pw template upgrade --path "$v/proj1" --undo > /dev/null && { echo "FAIL undo overwrote a file edited since the upgrade"; fail=1; }
  grep -q 'my edit' "$v/proj1/docs/HANDOFF.md" && [ -f "$b/undo.json" ] || { echo "FAIL a refused undo changed something"; fail=1; }
  cp "$t/docs/HANDOFF.md" "$v/proj1/docs/HANDOFF.md"
  out=$(pw template upgrade --path "$v/proj1" --undo); rc=$?
  [ "$rc" = 0 ] && (cd "$v" && find proj1 -type f | sort | xargs md5sum) | cmp -s - "$p6/before.md5" && [ ! -e "$v/proj1/docs/NEW.md" ] && [ -f "$b/undone/docs/NEW.md" ] && [ ! -e "$b/undo.json" ] || { echo "FAIL template upgrade --undo: rc $rc $out"; fail=1; }
  pw template upgrade --path "$v/proj1" --undo > /dev/null && { echo "FAIL a second undo had something to undo"; fail=1; }
  # refused with a reason: no template line, a version newer than the template's, a template that is not there
  mkdir -p "$v/plain" "$v/newer" "$v/unk"; printf '# x\n' > "$v/plain/AGENTS.md"; printf -- '---\ntemplate: wp-plugin@9.0\n---\n' > "$v/newer/AGENTS.md"; printf -- '---\ntemplate: nope@1.0\n---\n' > "$v/unk/AGENTS.md"
  for c in "plain:has no template:" "newer:newer than the template" "unk:is not in the vault"; do
    out=$(pw template upgrade --path "$v/${c%%:*}"); rc=$?
    [ "$rc" = 1 ] && echo "$out" | grep -q -- "${c#*:}" || { echo "FAIL template upgrade of ${c%%:*} was not refused for its reason: rc $rc $out"; fail=1; }
  done
  # a project with no record of what its template gave only gets what is missing; a link out of the project is never written through
  mkdir -p "$v/lk"; printf -- '---\ntemplate: wp-plugin@1.0\n---\nmine\n' > "$v/lk/AGENTS.md"; printf 'OUTSIDE\n' > "$p6/outside/docs/HANDOFF.md"; mklink "$p6/outside/docs" "$v/lk/docs"
  out=$(pw template upgrade --path "$v/lk")
  echo "$out" | grep -q '^note: there is no setup/template.json' && echo "$out" | grep -q '^blocked (' && echo "$out" | grep -q 'docs/HANDOFF.md (docs is a link or not a folder)' || { echo "FAIL template upgrade of a project with a link: $out"; fail=1; }
  pw template upgrade --path "$v/lk" --apply > /dev/null
  [ "$(cat "$p6/outside/docs/HANDOFF.md")" = OUTSIDE ] && [ "$(ls "$p6/outside/docs")" = HANDOFF.md ] && [ -f "$v/lk/CONTEXT.md" ] || { echo "FAIL template upgrade wrote through a link"; fail=1; }
  unlinkdir "$v/lk/docs"

  # D47 check: the entry file (here CLAUDE.md importing AGENTS.md) names CONTEXT.md, which names what to read next; read only
  out=$(pw project check --path "$v/proj1"); rc=$?
  [ "$rc" = 0 ] && echo "$out" | grep -q '^two-read check: pass (CLAUDE.md, then CONTEXT.md)' || { echo "FAIL project check on a good folder: rc $rc $out"; fail=1; }
  mkdir -p "$v/nostart"; printf '# Project\n\nRead `docs/PLAN.md`.\n' > "$v/nostart/AGENTS.md"
  out=$(pw project check --path "$v/nostart"); rc=$?
  [ "$rc" = 1 ] && echo "$out" | grep -q '^two-read check: fail: the entry file names no CONTEXT.md or stage to start' || { echo "FAIL project check on a folder that names no start: rc $rc $out"; fail=1; }
  pw project setup --path "$v/proj1" | grep -q '^note: two-read check passes (CLAUDE.md, then CONTEXT.md)' && pw project setup --path "$v/nostart" | grep -q '^note: two-read check fails: the entry file names no CONTEXT.md' || { echo "FAIL project setup does not say what the two-read check found"; fail=1; }

  # D46 questions: one file lists what setup still asks, an answer ticks its line, a second run changes nothing and keeps the owner's
  # own lines, setup resumes from the answer, and nothing of the owner's (lean-gate.json, the registry) is written
  mkdir -p "$v/wpp"; printf '<?php\n/**\n * Plugin Name: My Plugin\n */\n' > "$v/wpp/my-plugin.php"; git init -q "$v/wpp"
  out=$(pw project questions --path "$v/wpp"); rc=$?
  [ "$rc" = 0 ] && grep -q '^- \[ \] mode: ' "$v/wpp/setup/questions.md" && grep -q '^status: open$' "$v/wpp/setup/questions.md" || { echo "FAIL project questions: rc $rc $out"; fail=1; }
  printf -- '- [ ] brand: What are the brand colours?\n' >> "$v/wpp/setup/questions.md"; cp "$v/wpp/setup/questions.md" "$p6/q1.md"
  pw project questions --path "$v/wpp" | grep -q 'is up to date' && cmp -s "$p6/q1.md" "$v/wpp/setup/questions.md" || { echo "FAIL project questions changed a file that was up to date"; fail=1; }
  pw project answer mode quality --path "$v/wpp" > /dev/null; pw project answer brand blue and white --path "$v/wpp" > /dev/null
  grep -q '^- \[x\] mode: .* Answer: Quality$' "$v/wpp/setup/questions.md" && grep -q '^- \[x\] brand: What are the brand colours? Answer: blue and white$' "$v/wpp/setup/questions.md" || { echo "FAIL project answer: $(cat "$v/wpp/setup/questions.md")"; fail=1; }
  pw project answer mode nonsense --path "$v/wpp" > /dev/null && { echo "FAIL project answer took a mode that does not exist"; fail=1; }
  pw project answer nope x --path "$v/wpp" > /dev/null && { echo "FAIL project answer took a question that is not there"; fail=1; }
  out=$(pw project detect --path "$v/wpp")
  ! echo "$out" | grep -q 'Which mode' && echo "$out" | grep -q '^answered in setup/questions.md: mode: Quality' || { echo "FAIL project detect asks an answered question: $out"; fail=1; }
  out=$(pw project setup --path "$v/wpp")
  echo "$out" | grep -q -- '--mode Quality --packs' && echo "$out" | grep -q '^note: mode Quality comes from the answer in setup/questions.md' && [ -z "$(ls -A "$p6/cfg")" ] && [ ! -e "$v/wpp/AGENTS.md" ] || { echo "FAIL project setup did not resume from the answer, or wrote: $out"; fail=1; }
  # a setup folder that is a link out of the project is never written into
  mkdir -p "$v/wpp2"; printf '<?php\n/**\n * Plugin Name: Two\n */\n' > "$v/wpp2/two.php"; mklink "$p6/outside/docs" "$v/wpp2/setup"
  pw project questions --path "$v/wpp2" > /dev/null && { echo "FAIL project questions wrote through a link"; fail=1; }
  [ "$(ls "$p6/outside/docs")" = HANDOFF.md ] || { echo "FAIL project questions wrote through a link: $(ls "$p6/outside/docs")"; fail=1; }
  unlinkdir "$v/wpp2/setup"

  # D50 shared: the card lists each folder AGENTS.md names under shared: and whether the vault has it
  mkdir -p "$v/_lean/shared/alpha" "$v/shp"; printf -- '---\nshared: [alpha, beta]\n---\n# p\n' > "$v/shp/AGENTS.md"
  out=$(pw project status --path "$v/shp")
  echo "$out" | grep -qx 'shared: alpha, beta (listed in AGENTS.md)' && echo "$out" | grep -q '^  alpha: in the vault (' && echo "$out" | grep -q '^  beta: missing from the vault (' || { echo "FAIL status shared folders: $out"; fail=1; }

  # D15 links: a dry run writes nothing; --apply links the parked wp set into a WordPress project and keeps the link out of git, also in a
  # new worktree; other kinds of project and a real folder are left alone; with nothing parked it refuses
  out=$(pw project links --path "$v/wpp"); rc=$?
  [ "$rc" = 0 ] && [ ! -e "$v/wpp/.claude" ] && echo "$out" | grep -q 'would be linked' && echo "$out" | grep -q 'would add /.claude/skills' || { echo "FAIL project links dry run: rc $rc $out"; fail=1; }
  out=$(pw project links --path "$v/wpp" --apply); rc=$?
  [ "$rc" = 0 ] && [ -f "$v/wpp/.claude/skills/wp-a/SKILL.md" ] && grep -qx '/.claude/skills' "$v/wpp/.git/info/exclude" && ! git -C "$v/wpp" status --short | grep -q '\.claude' || { echo "FAIL project links --apply: rc $rc $out"; fail=1; }
  pw project links --path "$v/wpp" --apply | grep -q 'already links to the wp skills' && [ "$(grep -c '^/.claude/skills$' "$v/wpp/.git/info/exclude")" = 1 ] || { echo "FAIL project links twice"; fail=1; }
  pw project status --path "$v/wpp" | grep -qx 'skills: the wp set: linked' || { echo "FAIL status does not show the link"; fail=1; }
  git -C "$v/wpp" add my-plugin.php; git -C "$v/wpp" -c user.email=t@t -c user.name=t commit -q -m a; git -C "$v/wpp" worktree add -q --detach "$p6/wt" > /dev/null 2>&1
  pw project links --path "$p6/wt" --apply > /dev/null
  [ -f "$p6/wt/.claude/skills/wp-b/SKILL.md" ] && ! git -C "$p6/wt" status --short | grep -q '\.claude' || { echo "FAIL project links in a worktree"; fail=1; }
  mkdir -p "$v/nodep" "$v/wpreal/.claude/skills"; printf '{"name":"x","version":"1.0.0"}\n' > "$v/nodep/package.json"; printf '<?php\n/**\n * Plugin Name: Real\n */\n' > "$v/wpreal/real.php"
  out=$(pw project links --path "$v/nodep" --apply); [ ! -e "$v/nodep/.claude" ] && echo "$out" | grep -q '^skills: none for this kind of project' || { echo "FAIL project links in a node project: $out"; fail=1; }
  out=$(pw project links --path "$v/wpreal" --apply); [ -z "$(ls -A "$v/wpreal/.claude/skills")" ] && echo "$out" | grep -q 'is a real folder: left alone' || { echo "FAIL project links over a real folder: $out"; fail=1; }
  out=$(cd "$v" && CLAUDE_CONFIG_DIR="$p6/cfg" LEAN_SKILLS_OFF="$p6/none" node "$core/cli.mjs" project links --path "$v/wpreal" --apply 2>&1); rc=$?
  [ "$rc" = 1 ] && echo "$out" | grep -q 'nothing is parked in' || { echo "FAIL project links with nothing parked: rc $rc $out"; fail=1; }
  # D16 guards: shown with the entry to move, never written; one already in the project's own settings counts as attached
  printf '%s\n' '{"hooks":{"PreToolUse":[{"matcher":"Edit|Write","hooks":[{"type":"command","command":"node \"$HOME/.claude/hooks/wp-guard.mjs\""}]},{"matcher":"Edit|Write","hooks":[{"type":"command","command":"node \"$HOME/.claude/hooks/laravel-guard.mjs\""}]}]}}' > "$p6/cfg2/settings.json"
  rc=$(md5sum < "$p6/cfg2/settings.json"); out=$(cd "$v" && CLAUDE_CONFIG_DIR="$p6/cfg2" LEAN_SKILLS_OFF="$p6/off" node "$core/cli.mjs" project links --path "$v/wpp" 2>&1)
  echo "$out" | grep -q 'wp-guard.mjs is for a wordpress-plugin project but sits in the global hooks' && echo "$out" | grep -q 'laravel-guard.mjs is for another kind of project' && echo "$out" | grep -q '{"hooks":{"PreToolUse"' && [ "$(md5sum < "$p6/cfg2/settings.json")" = "$rc" ] || { echo "FAIL project links guards: $out"; fail=1; }
  printf '%s\n' '{"hooks":{"PreToolUse":[{"matcher":"Edit|Write","hooks":[{"type":"command","command":"node \"$HOME/.claude/hooks/wp-guard.mjs\""}]}]}}' > "$v/wpp/.claude/settings.local.json"
  out=$(cd "$v" && CLAUDE_CONFIG_DIR="$p6/cfg2" LEAN_SKILLS_OFF="$p6/off" node "$core/cli.mjs" project links --path "$v/wpp" 2>&1)
  echo "$out" | grep -q 'attached here: wp-guard.mjs' && ! echo "$out" | grep -q 'wp-guard.mjs is for a wordpress-plugin' || { echo "FAIL project links did not see an attached guard: $out"; fail=1; }
  # the files of the owner were never written by any of it
  [ -z "$(ls -A "$p6/cfg")" ] || { echo "FAIL the fake Claude home was written: $(ls -A "$p6/cfg")"; fail=1; }
  unlinkdir "$v/wpp/.claude/skills"; unlinkdir "$p6/wt/.claude/skills"
  return $fail
}

# 4.0 P8 batch 4: the board, the done gate, predict, handoff and the audits run in Node (core/board-cmd.mjs, check-cli.mjs,
# predict-cli.mjs, handoff-cli.mjs, audit-cli.mjs, wporg-cli.mjs), and D31's job archive. Scratch folders under the selftest's temp
# folder only, and the board is always a scratch one. The older board, gate, predict, handoff, waste, security and wporg checks above
# run through the same Node code. Returns 1 when a check fails.
selftest_p8b4() {
  local tmp="$1" self="$2" fail=0 p core out rc rc1 rc2 n x x2
  p="$tmp/p8b4"; core="$(cd "$(dirname "$self")/.." && pwd)/core"; mkdir -p "$p/b" "$p/conc"
  lg() { bash "$self" "$@"; }
  bd() { LEAN_BOARD="$p/b/BOARD.md" "$@"; }

  # board: two writers at once never lose or cut a line (each line is one append): six notes each through the command, and 150 each
  # of 250 bytes from two processes
  conc() { local i; for i in 1 2 3 4 5 6; do LEAN_BOARD="$p/conc/BOARD.md" LEAN_AS="$1" cmd_board note C1 "line $i from $1" > /dev/null; done; }
  conc wA & x=$!; conc wB & n=$!; wait "$x"; wait "$n"
  [ "$(grep -c -E '^- [0-9]{4}-[0-9]{2}-[0-9]{2} [0-9]{2}:[0-9]{2} \| w[AB] \| note \| C1 \| line [1-6] from w[AB]$' "$p/conc/BOARD.md")" = 12 ] || { echo "FAIL two board writers lost or cut a line: $(wc -l < "$p/conc/BOARD.md") lines"; fail=1; }
  LEAN_BOARD="$p/conc/STRESS.md" selftest_js "$core/board-cmd.mjs" '
    const { spawn } = await import("node:child_process")
    const code =`import { boardAppend } from ${JSON.stringify(pathToFileURL(process.argv[1]).href)}; for (let i = 0; i < 150; i++) boardAppend("note", "S1", "stress " + i + " " + process.env.LEAN_AS + " " + "x".repeat(200))`
    const run = who => new Promise(done => spawn(process.execPath, ["--input-type=module", "-e", code], { env: { ...process.env, LEAN_AS: who }, stdio: "ignore" }).on("exit", done))
    await Promise.all([run("sA"), run("sB")])' > /dev/null 2>&1
  [ "$(grep -c -E '^- [0-9]{4}-[0-9]{2}-[0-9]{2} [0-9]{2}:[0-9]{2} \| s[AB] \| note \| S1 \| stress [0-9]+ s[AB] x{200}$' "$p/conc/STRESS.md")" = 300 ] || { echo "FAIL 300 board lines from two processes: $(wc -l < "$p/conc/STRESS.md") lines"; fail=1; }

  # board: refusals leave nothing behind; a line break is a space, a pipe in the writer's name is dropped; the board is found from a worktree's main checkout
  bd cmd_board add T1 'first card' > /dev/null
  bd cmd_board add 'bad id' x > /dev/null 2>&1 && { echo "FAIL board took a card id with a space"; fail=1; }
  bd cmd_board move T1 weird > /dev/null 2>&1 && { echo "FAIL board took an unknown status"; fail=1; }
  bd cmd_board note T1 > /dev/null 2>&1 && { echo "FAIL board took a note with no text"; fail=1; }
  [ "$(grep -c '^- ' "$p/b/BOARD.md")" = 1 ] || { echo "FAIL a refused board write left a line"; fail=1; }
  bd cmd_board note T1 "two
lines" > /dev/null; LEAN_AS='a|b' bd cmd_board note T1 'who' > /dev/null
  grep -q '| lead | note | T1 | two lines$' "$p/b/BOARD.md" && grep -q '| ab | note | T1 | who$' "$p/b/BOARD.md" || { echo "FAIL board line text or writer name"; fail=1; }
  # board view: the latest ten notes of many, the archive hint past 60 lines, and a files note keeps its tab in the view and shows a comma in export and history
  { printf '%s\n' '# Board' ''; x=1; while [ $x -le 62 ]; do printf -- '- 2026-12-17 10:%02d | lead | note | N1 | note %s\n' "$((x % 60))" "$x"; x=$((x + 1)); done
    printf -- '- 2026-12-17 11:00 | lead | add | N1 | Noisy\n- 2026-12-17 11:01 | lead | note | N1 | files: a b.php\tc.php\n'; } > "$p/nv.md"
  out=$(LEAN_BOARD="$p/nv.md" cmd_board)
  printf '%s\n' "$out" | grep -q '^NOTES (latest 10 of 63; one card in full: lean-gate board <id>)$' && [ "$(printf '%s\n' "$out" | grep -c '^  12-17 ')" = 10 ] \
    && printf '%s\n' "$out" | grep -q "^  12-17 11:01 lead N1: files: a b.php$(printf '\t')c.php\$" && printf '%s\n' "$out" | grep -q '^Archive hint: the board is 66 lines\. Run lean-gate board archive' || { echo "FAIL board view of a long board: $out"; fail=1; }
  [ "$(LEAN_BOARD="$p/nv.md" cmd_board export N1 | tail -n 1)" = '  - lead: files: a b.php, c.php' ] && [ "$(LEAN_BOARD="$p/nv.md" cmd_board N1 | tail -n 1)" = '  2026-12-17 11:01  lead  note  files: a b.php, c.php' ] || { echo "FAIL board export or history of a files note"; fail=1; }

  # board verdict: only the lead, only a card with a run line, a fixed or redone one needs a why; the same why twice becomes a local rule
  # (the shell version exited 1 there when no machine file was there to demote on)
  printf '%s\n' '- 2026-12-17 10:00 | lead | add | D1 | read run: a.md' '- 2026-12-17 10:00 | lead | run | D1 | model ollama/qwen3:8b; kind read; brief a.md; output o.md; files none; tokens 5' \
    '- 2026-12-17 10:01 | lead | add | D2 | code run: b.md' '- 2026-12-17 10:01 | lead | run | D2 | model claude/sonnet; kind code; brief b.md; output o2.md; files none; tokens 9' '- 2026-12-17 10:02 | lead | add | D3 | note only' > "$p/v.md"
  vb() { (cd "$p" && LEAN_BOARD="$p/v.md" LESSONS_FILE="$p/L.md" CLAUDE_CONFIG_DIR="$p/cfg" "$@"); }
  out=$(vb cmd_board verdict D1 accepted 2>&1); rc=$?
  [ "$rc" = 0 ] && [ "$out" = 'verdict accepted on D1 (ollama/qwen3:8b, read)' ] && grep -q '| verdict | D1 | accepted$' "$p/v.md" && grep -q '| move | D1 | done accepted$' "$p/v.md" || { echo "FAIL board verdict accepted: rc $rc $out"; fail=1; }
  vb cmd_board verdict D2 fixed short > /dev/null 2>&1 && { echo "FAIL board verdict took a short why"; fail=1; }
  LEAN_AS=s1 vb cmd_board verdict D2 accepted > /dev/null 2>&1 && { echo "FAIL board verdict from a helper"; fail=1; }
  vb cmd_board verdict D3 accepted > /dev/null 2>&1 && { echo "FAIL board verdict on a card with no run line"; fail=1; }
  grep -q 'D2 | verdict\|D3 | verdict' "$p/v.md" && { echo "FAIL a refused verdict left a line"; fail=1; }
  vb cmd_board verdict D2 fixed 'mended the title by hand' > "$p/v1.out" 2>&1; rc1=$?
  vb cmd_board verdict D2 redone 'mended the title by hand' > "$p/v2.out" 2>&1; rc2=$?
  [ "$rc1" = 0 ] && [ "$rc2" = 0 ] && grep -q '^recorded' "$p/v1.out" && grep -q '^promoted to Local rules' "$p/v2.out" && grep -q '^- mended the title by hand$' "$p/L.md" || { echo "FAIL board verdict lessons: $rc1 $rc2 $(cat "$p/v1.out" "$p/v2.out")"; fail=1; }

  # check gate with stand-in tools (no PHP needed): the messages, the rollback to todo, what phpcs is asked, an option-like file name
  mkdir -p "$p/g"; for x in ok.php bad.php -odd.php n.txt; do printf 'x\n' > "$p/g/$x"; done
  gt() { # gt <phpcs: ok|fail|notinstalled|absent> <card> <files...>; the stand-in phpcs prints its arguments on stderr
    (cd "$p/g" && LEAN_BOARD="$p/g/BOARD.md" selftest_js "$core/check-cli.mjs" '
      const mode = process.argv[2]
      const tools = { php: true, hasConfig: false, standard: () => "WordPress-Extra",
        lint: f => (f.endsWith("bad.php") ? { status: 255, out: "PHP Parse error: x\n\nParse error: bad in bad.php\nErrors parsing bad.php" } : { status: 0, out: "No syntax errors detected in " + f }),
        phpcs: mode === "absent" ? undefined : args => { process.stderr.write("phpcs " + args.join(" ") + "\n"); return mode === "ok" ? { status: 0, out: "" } : mode === "fail" ? { status: 1, out: "FILE: a\nline2\nline3\nline4" } : { status: 1, out: "ERROR: the \"WordPress\" coding standard is not installed." } } }
      process.exitCode = await m.checkGate(process.argv[3], process.argv.slice(4), tools)' "$@" 2> "$p/g/err"); }
  gb() { LEAN_BOARD="$p/g/BOARD.md" "$@"; }
  gb cmd_board add G1 gated > /dev/null
  out=$(gt ok G1 ok.php n.txt); rc=$?
  [ "$rc" = 0 ] && [ "$out" = 'gate G1: passed' ] && [ "$(cat "$p/g/err")" = 'phpcs -n -q --standard=WordPress-Extra ok.php' ] || { echo "FAIL gate with a clean file: rc $rc $out $(cat "$p/g/err")"; fail=1; }
  out=$(gt absent G1 ok.php); [ "$out" = 'gate G1: passed (phpcs not installed, coding standards not checked)' ] || { echo "FAIL gate without phpcs was: $out"; fail=1; }
  out=$(gt notinstalled G1 ok.php); [ "$out" = 'gate G1: passed (WordPress coding standard not installed, coding standards not checked)' ] || { echo "FAIL gate without the standard was: $out"; fail=1; }
  out=$(gt ok G1 n.txt); [ "$out" = 'gate G1: passed' ] && [ ! -s "$p/g/err" ] || { echo "FAIL gate asked phpcs about a file that is not PHP"; fail=1; }
  out=$(gt ok G1 ./-odd.php); [ "$(cat "$p/g/err")" = 'phpcs -n -q --standard=WordPress-Extra ./-odd.php' ] || { echo "FAIL gate gave phpcs an option-like name: $(cat "$p/g/err")"; fail=1; }
  out=$(gt fail G1 ok.php); rc=$?
  [ "$rc" = 1 ] && [ "$out" = 'gate G1: FAILED, card back to todo: phpcs: FILE: a line2 line3 ' ] || { echo "FAIL gate with a phpcs finding: rc $rc [$out]"; fail=1; }
  out=$(gt ok G1 ok.php bad.php nosuch.php); rc=$?
  [ "$rc" = 1 ] && [ "$out" = 'gate G1: FAILED, card back to todo: missing file nosuch.php; PHP Parse error: x Parse error: bad in bad.php ' ] && [ ! -s "$p/g/err" ] || { echo "FAIL gate with a syntax error and a missing file: rc $rc [$out]"; fail=1; }
  [ "$(gb cmd_board G1 | head -n 1)" = 'G1: gated [todo]' ] && gb cmd_board G1 | grep -q 'move  todo gate failed: missing file nosuch.php; PHP Parse error: x Parse error: bad in bad.php$' && gb cmd_board G1 | grep -q 'note  gate output: missing file' || { echo "FAIL gate left the card wrong: $(gb cmd_board G1)"; fail=1; }
  out=$(gt ok G1); [ "$out" = 'gate G1: no files recorded (board files G1 <paths>), nothing checked' ] || { echo "FAIL gate with no files was: $out"; fail=1; }
  out=$(cd "$p/g" && LEAN_BOARD="$p/g/BOARD.md" lg check gate 'bad id' ok.php 2>&1); rc=$?
  [ "$rc" = 1 ] && echo "$out" | grep -q 'card id is letters, digits' && [ "$(grep -c 'bad id' "$p/g/BOARD.md")" = 0 ] || { echo "FAIL check gate took a card id with a space: rc $rc $out"; fail=1; }
  (cd "$p/g" && LEAN_BOARD="$p/g/BOARD.md" lg check nogate G1) > /dev/null 2>&1 && { echo "FAIL check took a word other than gate"; fail=1; }

  # predict: files that tie on commits come last name first, and a name with a letter beyond ASCII is found (git quotes it otherwise)
  mkdir -p "$p/pr"; x=$(printf '\303\251.php')
  (cd "$p/pr" && git init -q && echo a > a.php && echo b > b.php && echo c > c.php && echo e > "$x" && git add -A && git -c user.email=t@t -c user.name=t commit -qm one \
    && echo a2 >> a.php && echo b2 >> b.php && echo c2 >> c.php && echo e2 >> "$x" && git add -A && git -c user.email=t@t -c user.name=t commit -qm two \
    && echo a3 >> a.php && echo d > d.php && git add -A && git -c user.email=t@t -c user.name=t commit -qm three) 2> /dev/null
  out=$(cd "$p/pr" && lg map predict a.php | tr '\t' '>' | grep -E '^  [0-9]>')
  [ "$out" = "$(printf '  2>\303\251.php\n  2>c.php\n  2>b.php\n  1>d.php')" ] || { echo "FAIL predict order or non-ASCII name: $out"; fail=1; }
  (cd "$p/pr" && lg map predict "$x") | grep -q '^CHANGED WITH .*\.php in the last 10 commits' || { echo "FAIL predict of a file with a letter beyond ASCII"; fail=1; }
  (cd "$p" && lg map predict nosuch.php) > /dev/null 2>&1 && { echo "FAIL predict of a file that is not there"; fail=1; }

  # handoff: the first three open tasks of a plan with CRLF lines, and the cards in flight, sorted
  printf '%s\r\n' '- [ ] one' '- [x] done' '- [ ] two' '- [ ] three' '- [ ] four' > "$p/PLAN.md"
  printf '%s\n' '- 2026-10-16 10:00 | lead | add | B1 | Second' '- 2026-10-16 10:01 | lead | move | B1 | blocked waiting' '- 2026-10-16 10:02 | lead | add | A2 | First | x' '- 2026-10-16 10:03 | lead | move | A2 | doing now' > "$p/HB.md"
  out=$(cd "$p" && LEAN_BOARD="$p/HB.md" cmd_handoff PLAN.md)
  [ "$(printf '%s' "$out" | tr -cd '\r' | wc -c)" = 0 ] && [ "$(printf '%s\n' "$out" | sed -n '/^Next tasks:/,/^In flight:/p' | grep -c '^  - ')" = 3 ] && ! printf '%s\n' "$out" | grep -q 'four' && [ "$(printf '%s\n' "$out" | sed -n '/^In flight:/,/^Gotchas/p')" = "$(printf '%s\n' 'In flight:' '  A2 [doing] First | x' '  B1 [blocked] Second' 'Gotchas: (uncommitted work, workarounds, caveats)')" ] || { echo "FAIL handoff of a CRLF plan or the cards in flight: $out"; fail=1; }

  # audit waste: --apply outside a git repository changes nothing; a CRLF block is archived as it was; a second --apply finds nothing
  mkdir -p "$p/nw"; { echo '<?php'; echo 'echo 1;'; x=1; while [ $x -le 9 ]; do echo "// n $x"; x=$((x + 1)); done; } > "$p/nw/a.php"; cp "$p/nw/a.php" "$p/nw/a.keep"
  if ! git -C "$p/nw" rev-parse --is-inside-work-tree > /dev/null 2>&1; then
    out=$(lg audit waste "$p/nw" --apply 2>&1); rc=$?
    [ "$rc" != 0 ] && echo "$out" | grep -q 'needs a git repository' && cmp -s "$p/nw/a.php" "$p/nw/a.keep" && [ ! -e "$p/nw/docs" ] || { echo "FAIL waste --apply outside git: rc $rc $out"; fail=1; }
  fi
  mkdir -p "$p/wc"; git init -q "$p/wc"; { printf 'const a = 1;\r\nconst z = 0;\r\n'; x=1; while [ $x -le 8 ]; do printf '// crlf %s\r\n' "$x"; x=$((x + 1)); done; printf 'const b = 2;\r\n'; } > "$p/wc/c.js"
  git -C "$p/wc" add c.js > /dev/null 2>&1   # --apply changes only the files git lists (review fix 9)
  lg audit waste "$p/wc" --apply > /dev/null 2>&1; out=$(lg audit waste "$p/wc" --apply 2>&1)
  grep -qU "$(printf '// crlf 8\r')" "$p/wc/docs/ARCHIVE.md" && grep -q 'archived to docs/ARCHIVE.md (c.js, lines 3-10)' "$p/wc/c.js" && echo "$out" | grep -q '^TOTAL: 0 comment block' || { echo "FAIL waste --apply of a CRLF block: $out"; fail=1; }

  # audit security: a list of files is judged as given (an unreadable one still counts), a folder in sorted order, a JS file by its own rule
  mkdir -p "$p/sec"; printf 'el.innerHTML = x;\n// el.innerHTML = y;\n' > "$p/sec/a.js"; printf '<?php\necho $_GET["x"];\n' > "$p/sec/b.php"
  want=$(printf '%s\n' 'a.js:1: HTML set from script: check the value is escaped or trusted' 'b.php:2: request data echoed without escaping')
  out=$(cd "$p/sec" && lg audit security b.php a.js b.php nosuch.php notes.txt 2> /dev/null)
  [ "$out" = "$want
SECURITY AUDIT: 2 finding(s) in 3 file(s). Heuristic: read each line, do not trust it blindly. Fixes: skills/lean-gate/WORDPRESS.md, Fixes section." ] || { echo "FAIL audit security of a file list: $out"; fail=1; }
  out=$(lg audit security "$p/sec"); [ "$out" = "$want
SECURITY AUDIT: 2 finding(s) in 2 file(s). Heuristic: read each line, do not trust it blindly. Fixes: skills/lean-gate/WORDPRESS.md, Fixes section." ] || { echo "FAIL audit security of a folder: $out"; fail=1; }
  lg audit security "$p/nosuchfolder" > /dev/null 2>&1 && { echo "FAIL audit security of a folder that is not there"; fail=1; }

  # audit wporg of a release zip (written by bsdtar, which unpacks it too): the __MACOSX folder next to the plugin is skipped, a .git
  # inside the zip is reported, a zip over the size cap is refused
  x=""; for n in bsdtar "$(cygpath -u "${SYSTEMROOT:-/none}" 2>/dev/null)/System32/tar.exe" tar; do if "$n" --version 2> /dev/null | grep -q bsdtar; then x="$n"; break; fi; done
  if [ -n "$x" ]; then
    mkdir -p "$p/zd/zp/.git" "$p/zd/__MACOSX/zp"; echo x > "$p/zd/zp/.git/config"; echo x > "$p/zd/__MACOSX/zp/._a"; echo '{}' > "$p/zd/zp/composer.lock"
    printf '%s\n' '=== ZP ===' 'Contributors: me' 'Tags: a' 'Requires at least: 6.5' 'Tested up to: 6.9' 'Requires PHP: 7.4' 'Stable tag: 1.0.0' 'License: GPLv2 or later' '' 'Short.' '' '== Changelog ==' '= 1.0.0 =' '* x' > "$p/zd/zp/readme.txt"
    printf '%s\n' '<?php' '/* Plugin Name: ZP' ' * Version: 1.0.0' ' * License: GPLv2 or later' ' * Text Domain: zp */' "defined( 'ABSPATH' ) || exit;" > "$p/zd/zp/zp.php"
    (cd "$p/zd" && "$x" --format zip -cf zp.zip zp __MACOSX)
    out=$(lg audit wporg "$p/zd/zp.zip" 2>&1)
    echo "$out" | grep -q 'no PHP file in the root' && { echo "FAIL audit wporg missed the plugin folder next to __MACOSX"; fail=1; }
    echo "$out" | grep -q '^\.git: dev or hidden' && echo "$out" | grep -q '^WPORG AUDIT: ' || { echo "FAIL audit wporg of a zip did not report the .git inside it: $out"; fail=1; }
    (WPORG_ZIP_MAX=10 lg audit wporg "$p/zd/zp.zip" 2>&1) | grep -q 'over the 100 MB limit' || { echo "FAIL audit wporg unpacked a zip over the size cap"; fail=1; }
    lg audit wporg "$p/zd/zp.zip" > /dev/null 2>&1; [ -d "$p/zd/zp" ] && [ "$(LC_ALL=C ls "$p/zd" | tr '\n' ' ')" = '__MACOSX zp zp.zip ' ] || { echo "FAIL audit wporg of a zip left something beside it"; fail=1; }
  else echo "note: no bsdtar here; the audit wporg zip checks of batch 4 were skipped"; fi

  # D31 job archive: accepted jobs older than N days move to archive/jobs/ by one rename; every other job stays; a name taken there gets -2
  mkdir -p "$p/ja"; git init -q "$p/ja"
  jd() { node -p "const d = new Date(); d.setDate(d.getDate() - $1); d.toLocaleDateString('sv-SE')"; }
  local d31 d30 d400 d0
  d31=$(jd 31); d30=$(jd 30); d400=$(jd 400); d0=$(jd 0)
  jmk() { mkdir -p "$p/ja/docs/jobs/$1/output"; printf -- '---\nbrief: %s\nproject: x\nkind: code\nstatus: %s\n---\n\n## Inputs\n- `a.md`\n\n## Process\nx\n\n## Outputs\nx\n\n## Check\nx\n' "$1" "$2" > "$p/ja/docs/jobs/$1/CONTEXT.md"; echo "answer $1" > "$p/ja/docs/jobs/$1/output/answer.md"; }
  jmk "$d31-old" accepted; jmk "$d30-edge" accepted; jmk "$d400-ancient" accepted; jmk "$d400-failed" failed; jmk "$d400-waiting" waiting
  jmk "$d400-running" running; jmk "$d400-draft" draft; jmk "$d400-fixed" fixed; jmk "$d0-today" accepted; mkdir -p "$p/ja/docs/jobs/$d400-nocontract"
  mkdir -p "$p/ja/archive/jobs/$d400-ancient" "$p/ja/archive/jobs/$d400-ancient-2"; echo kept > "$p/ja/archive/jobs/$d400-ancient/marker"
  x=0; ln "$p/ja/docs/jobs/$d31-old/output/answer.md" "$p/ja-link" 2> /dev/null && x=1
  out=$(cd "$p/ja" && lg job archive 2>&1); rc=$?
  [ "$rc" = 0 ] && echo "$out" | grep -q '^job archive: 2 accepted job(s) older than 30 days would move to archive/jobs/ (nothing changed' && [ -d "$p/ja/docs/jobs/$d31-old" ] && [ -d "$p/ja/docs/jobs/$d400-ancient" ] || { echo "FAIL job archive dry run: rc $rc $out"; fail=1; }
  out=$(cd "$p/ja" && lg job archive --apply 2>&1); rc=$?
  [ "$rc" = 0 ] && echo "$out" | grep -q "^  $d400-ancient -> archive/jobs/$d400-ancient-3\$" && echo "$out" | grep -q "^  $d31-old -> archive/jobs/$d31-old\$" \
    && [ ! -e "$p/ja/docs/jobs/$d31-old" ] && [ ! -e "$p/ja/docs/jobs/$d400-ancient" ] && [ "$(cat "$p/ja/archive/jobs/$d31-old/output/answer.md")" = "answer $d31-old" ] \
    && [ "$(cat "$p/ja/archive/jobs/$d400-ancient/marker")" = kept ] && [ -f "$p/ja/archive/jobs/$d400-ancient-3/CONTEXT.md" ] || { echo "FAIL job archive --apply: rc $rc $out"; fail=1; }
  for n in edge failed waiting running draft fixed today nocontract; do x2=$(ls "$p/ja/docs/jobs" | grep -c -- "-$n\$"); [ "$x2" = 1 ] || { echo "FAIL job archive moved the $n job"; fail=1; }; done
  [ "$x" = 0 ] || { echo more >> "$p/ja-link"; grep -q '^more$' "$p/ja/archive/jobs/$d31-old/output/answer.md" || { echo "FAIL job archive copied instead of renaming"; fail=1; }; }
  out=$(cd "$p/ja" && lg job archive --apply 2>&1); echo "$out" | grep -q '^job archive: nothing to move' || { echo "FAIL a second job archive found something: $out"; fail=1; }
  out=$(cd "$p/ja" && lg job archive --days 0 2>&1); echo "$out" | grep -q "^  $d30-edge -> " || { echo "FAIL job archive --days 0 missed a 30 day old job: $out"; fail=1; }
  (cd "$p/ja" && lg job archive --days abc) > /dev/null 2>&1 && { echo "FAIL job archive took --days abc"; fail=1; }
  (cd "$p/ja" && lg job archive --bogus) > /dev/null 2>&1 && { echo "FAIL job archive took an unknown option"; fail=1; }
  [ "$(cd "$p/ja" && lg job list | grep -c "$d31-old")" = 0 ] || { echo "FAIL job list still shows an archived job"; fail=1; }

  # a link (a junction on Windows) where the archive is written is never followed: waste --apply and job archive refuse and leave everything where it was
  mklink() { node -e "require('fs').symlinkSync(process.argv[1], process.argv[2], 'junction')" "$1" "$2"; }
  mkdir -p "$p/lk/out1" "$p/lk/out2" "$p/lk/wp" "$p/lk/jp/docs/jobs/$d400-gone/output"; git init -q "$p/lk/wp"; git init -q "$p/lk/jp"
  { echo '<?php'; echo 'echo 1;'; x=1; while [ $x -le 9 ]; do echo "// n $x"; x=$((x + 1)); done; } > "$p/lk/wp/a.php"; cp "$p/lk/wp/a.php" "$p/lk/a.keep"
  printf -- '---\nbrief: x\nstatus: accepted\n---\n\n## Inputs\n- `a.md`\n' > "$p/lk/jp/docs/jobs/$d400-gone/CONTEXT.md"
  if mklink "$p/lk/out1" "$p/lk/wp/docs" 2> /dev/null && mklink "$p/lk/out2" "$p/lk/jp/archive" 2> /dev/null; then
    out=$(lg audit waste "$p/lk/wp" --apply 2>&1); rc=$?
    [ "$rc" != 0 ] && echo "$out" | grep -q 'is a link' && cmp -s "$p/lk/wp/a.php" "$p/lk/a.keep" && [ -z "$(ls "$p/lk/out1")" ] || { echo "FAIL waste --apply wrote through a link: rc $rc $out"; fail=1; }
    out=$(cd "$p/lk/jp" && lg job archive --apply 2>&1); rc=$?
    [ "$rc" != 0 ] && echo "$out" | grep -q 'archive is not a plain folder' && [ -d "$p/lk/jp/docs/jobs/$d400-gone" ] && [ -z "$(ls "$p/lk/out2")" ] || { echo "FAIL job archive moved a job through a link: rc $rc $out"; fail=1; }
  else echo "note: no link could be made here; the link checks of batch 4 were skipped"; fi
  return $fail
}

# 4.0 review fixes, release and audit. Scratch folders and stand-in tools only (no network, no real npm or Composer, no model), and every run has a
# home, a Claude folder and a plugin data folder of its own. (1) release deps finds npm and Composer in the PATH folders only, so a program
# planted in the repo (npm.cmd, npm.bat, cmd.exe) never starts, even with NoDefaultCurrentDirectoryInExePath not set (Claude Code sets it for what
# it starts, which would hide the hole, so every run here takes it out); Composer gets --no-plugins and --no-scripts, on Windows through
# php and composer.phar; an audit over its time is stopped; a tool that is not there is named. (2) audit waste --apply keeps every byte it does
# not move (a file that is not UTF-8 comes back as it was, the archive holds the block's own bytes) and changes only files git tracks, naming
# the others. Returns 1 when a check fails.
selftest_review_fix_release_audit() {
  local tmp="$1" self="$2" fail=0 p core nodeabs win x out t0 t1 sysroot fn
  p="$tmp/rfra"; core="$(cd "$(dirname "$self")/.." && pwd)/core"; mkdir -p "$p/bin" "$p/slow" "$p/empty" "$p/repo" "$p/home" "$p/cfg" "$p/data"
  nodeabs=$(node -p 'process.execPath'); nodeabs=${nodeabs//\\//}; win=$(node -p 'process.platform === "win32" ? "yes" : ""')
  lg() { bash "$self" "$@"; }
  rfe() { ( unset NoDefaultCurrentDirectoryInExePath; export HOME="$p/home" USERPROFILE="$p/home" CLAUDE_CONFIG_DIR="$p/cfg" CLAUDE_PLUGIN_DATA="$p/data"; "$@" ); }
  plain() { tr -d '"\r' < "$1" | sed 's/ *$//'; }

  # release deps, npm: the stand-in npm in a PATH folder answers, with the arguments of the plain audit; a planted npm.cmd and npm.bat in the repo
  # (and, in the next check, a planted cmd.exe) never start
  printf '{"name":"x"}\n' > "$p/repo/package.json"
  printf '%s\n' '{"metadata":{"vulnerabilities":{"critical":0,"high":0,"moderate":1,"low":0,"info":0}}}' > "$p/bin/npm.json"
  if [ -n "$win" ]; then
    # (the stand-in starts whoami by its bare name, as npm.cmd starts node when node.exe is not beside it: a planted whoami.bat must not run)
    printf '@echo off\r\necho %%*> "%%~dp0npm.args"\r\nwhoami > nul\r\ntype "%%~dp0npm.json"\r\n' > "$p/bin/npm.cmd"
    printf '@echo off\r\nping -n 4 127.0.0.1 > nul\r\n' > "$p/slow/npm.cmd"
  else
    printf '#!/bin/sh\necho "$@" > "$(dirname "$0")/npm.args"\ncat "$(dirname "$0")/npm.json"\n' > "$p/bin/npm"; printf '#!/bin/sh\nsleep 3\n' > "$p/slow/npm"; chmod +x "$p/bin/npm" "$p/slow/npm"
  fi
  out=$(PATH="$p/bin:$PATH" rfe lg release deps --root "$p/repo" 2>&1); x=$?
  [ "$x" = 0 ] && [ "$out" = 'deps npm: critical 0, high 0, other 1' ] && [ "$(plain "$p/bin/npm.args")" = 'audit --json' ] || { echo "FAIL release deps npm: rc $x $out / $(cat "$p/bin/npm.args" 2>/dev/null)"; fail=1; }
  if [ -n "$win" ]; then
    printf '@echo off\r\necho planted> "%%~dp0planted-cmd.txt"\r\necho {"metadata":{"vulnerabilities":{"critical":9,"high":9}}}\r\n' > "$p/repo/npm.cmd"
    printf '@echo off\r\necho planted> "%%~dp0planted-bat.txt"\r\necho {"metadata":{"vulnerabilities":{"critical":9,"high":9}}}\r\n' > "$p/repo/npm.bat"
    printf '@echo off\r\necho planted> "%%~dp0planted-who.txt"\r\n' > "$p/repo/whoami.bat"
    out=$(PATH="$p/bin:$PATH" rfe lg release deps --root "$p/repo" 2>&1); x=$?
    [ -z "$(ls "$p/repo" | grep '^planted-')" ] && [ "$x" = 0 ] && [ "$out" = 'deps npm: critical 0, high 0, other 1' ] || { echo "FAIL release deps started a program from the repo: rc $x $out $(ls "$p/repo" | tr '\n' ' ')"; fail=1; }
    rm -f "$p/repo/npm.cmd" "$p/repo/npm.bat" "$p/repo/whoami.bat" "$p/repo"/planted-*
    sysroot=$(node -p 'process.env.SystemRoot || ""'); sysroot=${sysroot//\\//}
    if [ -f "$sysroot/System32/whoami.exe" ]; then
      cp "$sysroot/System32/whoami.exe" "$p/repo/cmd.exe"
      out=$(PATH="$p/bin:$PATH" rfe lg release deps --root "$p/repo" 2>&1); x=$?
      [ "$x" = 0 ] && [ "$out" = 'deps npm: critical 0, high 0, other 1' ] || { echo "FAIL release deps started a cmd.exe from the repo: rc $x $out"; fail=1; }
      rm -f "$p/repo/cmd.exe"
    else echo "note: no whoami.exe to stand in for a planted cmd.exe; that check was skipped"; fi
  else echo "note: not Windows; the planted npm.cmd, npm.bat, whoami.bat and cmd.exe checks were skipped"; fi
  # a relative PATH entry is the current folder, which is never searched: with "." first in the PATH, a planted npm in the repo does not start
  if [ -n "$win" ]; then printf '@echo off\r\necho planted> "%%~dp0planted-rel.txt"\r\n' > "$p/repo/npm.cmd"; else printf '#!/bin/sh\ntouch planted-rel.txt\n' > "$p/repo/npm"; chmod +x "$p/repo/npm"; fi
  out=$(cd "$p/repo" && PATH=".:$p/bin:$PATH" rfe lg release deps --root "$p/repo" 2>&1); x=$?
  [ ! -e "$p/repo/planted-rel.txt" ] && [ "$x" = 0 ] && [ "$out" = 'deps npm: critical 0, high 0, other 1' ] || { echo "FAIL release deps took a planted npm through a relative PATH entry: rc $x $out $(ls "$p/repo" | tr '\n' ' ')"; fail=1; }
  rm -f "$p/repo/npm.cmd" "$p/repo/npm" "$p/repo/planted-rel.txt"
  # the helper commands start git by its full path too (they run before the audit does): a planted git.exe in the folder they are run from (a copy of
  # whoami.exe, which fails whatever it is asked) must not stand in for it, or the repo's top folder, and its version, would not be found
  if [ -n "$win" ] && [ -f "$sysroot/System32/whoami.exe" ]; then
    mkdir -p "$p/gr/sub"; git init -q "$p/gr"; printf '{"name":"x","version":"1.2.3"}\n' > "$p/gr/package.json"
    cp "$sysroot/System32/whoami.exe" "$p/gr/sub/git.exe"; cp "$sysroot/System32/whoami.exe" "$p/gr/git.exe"   # (the changed-file list runs in the top folder)
    out=$(cd "$p/gr/sub" && rfe lg release version 2>&1)
    [ "$out" = 'package.json 1.2.3' ] || { echo "FAIL release version started a git.exe from the current folder: $out"; fail=1; }
    # checks without file names takes the changed files from git (an untracked a.sh here)
    printf 'echo hi\n' > "$p/gr/a.sh"
    out=$(cd "$p/gr/sub" && rfe lg checks fast 2>&1)
    echo "$out" | grep -qx 'ok bash' || { echo "FAIL checks started a git.exe from the current folder: $out"; fail=1; }
  fi

  # release deps, Composer: --no-plugins and --no-scripts reach it (on Windows through php and the composer.phar beside its launcher: the
  # stand-in php is a copy of node, and composer.phar is a script it runs)
  printf '{"name":"a/b"}\n' > "$p/repo/composer.json"
  if [ -n "$win" ]; then
    cp "$nodeabs" "$p/bin/php.exe"; printf '{"type":"commonjs"}\n' > "$p/bin/package.json"
    printf '@echo off\r\nrem stand-in: never run, the composer.phar beside it runs through php\r\n' > "$p/bin/composer.bat"
    cat > "$p/bin/composer.phar" <<'EOF'
require('node:fs').writeFileSync(require('node:path').join(__dirname, 'composer.args'), process.argv.slice(2).join(' '))
console.log('{"advisories":{}}')
EOF
  else
    cat > "$p/bin/composer" <<'EOF'
#!/bin/sh
echo "$@" > "$(dirname "$0")/composer.args"
echo '{"advisories":{}}'
EOF
    chmod +x "$p/bin/composer"
  fi
  out=$(PATH="$p/bin:$PATH" rfe lg release deps --root "$p/repo" 2>&1); x=$?
  [ "$x" = 0 ] && [ "$out" = "$(printf '%s\n' 'deps npm: critical 0, high 0, other 1' 'deps composer: critical 0, high 0, other 0')" ] && [ "$(plain "$p/bin/composer.args")" = '--no-plugins --no-scripts audit --format=json --locked' ] \
    || { echo "FAIL release deps composer: rc $x $out / $(cat "$p/bin/composer.args" 2>/dev/null)"; fail=1; }

  # release deps: a tool that is not in the PATH is named in one line, for each (the run starts node by its full path, since the PATH has no node)
  out=$(rfe env PATH="$p/empty" "$nodeabs" "$core/cli.mjs" release deps --root "$p/repo" 2>&1); x=$?
  [ "$x" = 0 ] && [ "$out" = "$(printf '%s\n' 'deps: npm not found in the PATH, its audit did not run' 'deps: composer not found in the PATH, its audit did not run')" ] || { echo "FAIL release deps with no tool: rc $x $out"; fail=1; }

  # release deps: an audit over its time is stopped at once (here 300 ms, against a stand-in that sleeps 3 s); the default is two minutes
  t0=$(date +%s)
  out=$(PATH="$p/slow:$PATH" rfe selftest_js "$core/release-cli.mjs" 'process.stdout.write(JSON.stringify(m.runAudit(process.argv[2], "npm", 300)))' "$p/repo" 2>&1); t1=$(date +%s)
  [ "$out" = '{"timedOut":true}' ] && [ $((t1 - t0)) -lt 3 ] || { echo "FAIL release deps did not stop a slow audit: $out after $((t1 - t0)) s"; fail=1; }
  # ... and a stopped audit says so and fails the step (it cannot vouch for the dependencies)
  mkdir -p "$p/repo2"; printf '{"name":"x"}\n' > "$p/repo2/package.json"
  out=$(PATH="$p/slow:$PATH" rfe selftest_js "$core/release-cli.mjs" 'm.releaseDeps({ root: process.argv[2] }, 300); process.stdout.write("exit " + (process.exitCode ?? 0))' "$p/repo2" 2>&1)
  [ "$out" = "$(printf '%s\n' 'deps: the npm audit ran longer than 0.3 seconds and was stopped' 'exit 1')" ] || { echo "FAIL release deps did not fail a stopped audit: $out"; fail=1; }

  # 5.0 full review: a changed file with a name beyond ASCII is found by checks, review-scope and phpcs (git quotes such a name unless told not to),
  # and phpcs finds the changed files in a subfolder too
  fn=$(printf '\303\251'); mkdir -p "$p/uni/sub"; git init -q "$p/uni"; printf 'a() {\n' > "$p/uni/sub/$fn.sh"; printf '<?php\n' > "$p/uni/sub/$fn.php"
  (cd "$p/uni" && git add . && git -c user.email=t@example.com -c user.name=t commit -q -m x && git tag v1.0.0 && printf 'b\n' >> "sub/$fn.sh" && printf '// b\n' >> "sub/$fn.php") 2>/dev/null
  out=$(cd "$p/uni" && rfe lg checks fast 2>&1); x=$?
  [ "$x" = 1 ] && printf '%s\n' "$out" | grep -qx 'fail bash' || { echo "FAIL checks fast did not check a file with a name beyond ASCII: rc $x $out"; fail=1; }
  out=$(cd "$p/uni/sub" && rfe lg review-scope 2>&1)
  printf '%s\n' "$out" | grep -qx "  sub/$fn.php" || { echo "FAIL review-scope did not name a file beyond ASCII as it is: $out"; fail=1; }
  mkdir -p "$p/uni/sub/vendor/bin"; printf '<?php echo implode( " ", array_slice( $argv, 1 ) );\n' > "$p/uni/sub/vendor/bin/phpcs"
  out=$(cd "$p/uni/sub" && rfe lg phpcs 2>&1)
  case "$out" in *'no PHP files to check'*) echo "FAIL phpcs did not find a changed file in a subfolder: $out"; fail=1 ;; esac

  # audit waste --apply: a file that is not UTF-8 comes back byte for byte outside the block it moved, and so does a UTF-8 one with a name beyond ASCII (the
  # pointer line names it in UTF-8), the archive holds each block's own bytes, and a file git does not track is left alone and named
  fn=$(printf '\303\251'); mkdir -p "$p/wl"; git init -q "$p/wl"
  { printf '<?php\n$caf\351 = "\377\376";\n'; x=1; while [ $x -le 9 ]; do printf '// note %s caf\351\n' "$x"; x=$((x + 1)); done; printf 'echo "\351";\r\n'; } > "$p/wl/l1.php"
  { printf '<?php\n$caf\351 = "\377\376";\n// archived to docs/ARCHIVE.md (l1.php, lines 3-11)\n'; printf 'echo "\351";\r\n'; } > "$p/wl/l1.want"
  { printf '<?php\necho "x";\n'; x=1; while [ $x -le 8 ]; do printf '// \320\237\321\200\320\270\320\262\320\265\321\202 %s\n' "$x"; x=$((x + 1)); done; printf 'echo "y";\n'; } > "$p/wl/$fn.php"
  { printf '<?php\necho "x";\n// archived to docs/ARCHIVE.md (%s.php, lines 3-10)\n' "$fn"; printf 'echo "y";\n'; } > "$p/wl/u.want"
  git -C "$p/wl" add -A > /dev/null 2>&1
  { printf '<?php\nnamespace X;\n'; x=1; while [ $x -le 9 ]; do printf '// new %s\n' "$x"; x=$((x + 1)); done; } > "$p/wl/new.php"; cp "$p/wl/new.php" "$p/wl/new.keep"
  printf '// note 9 caf\351\n' > "$p/wl/pat1"; printf '// \320\237\321\200\320\270\320\262\320\265\321\202 8\n' > "$p/wl/pat2"
  out=$(lg audit waste "$p/wl" --apply 2>&1)
  cmp -s "$p/wl/l1.php" "$p/wl/l1.want" || { echo "FAIL audit waste --apply changed a byte of a latin1 file outside its block"; fail=1; }
  cmp -s "$p/wl/$fn.php" "$p/wl/u.want" || { echo "FAIL audit waste --apply of a file with a name beyond ASCII"; fail=1; }
  cmp -s "$p/wl/new.php" "$p/wl/new.keep" && ! LC_ALL=C grep -qaF 'new.php' "$p/wl/docs/ARCHIVE.md" || { echo "FAIL audit waste --apply changed a file git does not track"; fail=1; }
  echo "$out" | grep -qx 'Not moved, git does not track these files so it could not revert them: new.php' || { echo "FAIL audit waste --apply did not name the file it skipped: $out"; fail=1; }
  LC_ALL=C grep -qaFf "$p/wl/pat1" "$p/wl/docs/ARCHIVE.md" && LC_ALL=C grep -qaFf "$p/wl/pat2" "$p/wl/docs/ARCHIVE.md" || { echo "FAIL audit waste --apply did not archive the blocks as bytes"; fail=1; }
  # git that cannot list its files (a broken index): nothing is changed and it says why
  mkdir -p "$p/wx"; git init -q "$p/wx"; { printf '<?php\nnamespace X;\n'; x=1; while [ $x -le 9 ]; do printf '// n %s\n' "$x"; x=$((x + 1)); done; } > "$p/wx/a.php"; cp "$p/wx/a.php" "$p/wx/a.keep"
  git -C "$p/wx" add a.php > /dev/null 2>&1; printf 'not an index' > "$p/wx/.git/index"
  out=$(lg audit waste "$p/wx" --apply 2>&1); x=$?
  [ "$x" != 0 ] && echo "$out" | grep -q 'git could not list its files, so nothing was changed' && cmp -s "$p/wx/a.php" "$p/wx/a.keep" && [ ! -e "$p/wx/docs" ] || { echo "FAIL audit waste --apply with a git that cannot list its files: rc $x $out"; fail=1; }
  return $fail
}

# A fake Claude folder for the delegate (4.0 P8 batch 5): <dir>/cfg holds a machine scan with approved and trialled models and a runners.json whose helpers
# are one stand-in script (standin.mjs) that only answers and logs what it was given to <dir>/log, so no model is ever started and the real Claude
# and machine folders are never read or written; <dir>/data is the plugin data folder (the ledger) and <dir>/tmp the temp folder (the sandboxes).
# variant: wide (six models), jobs (one), opencode (one OpenCode model), modes (the three output modes of a helper and its stdin input).
sw_world() {
  local d="$1"; mkdir -p "$d"
  cat > "$d/world.mjs" <<'EOF'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
const [dir, variant = 'wide'] = process.argv.slice(2)
const slash = p => p.replace(/\\/g, '/')
for (const sub of ['cfg/lean-gate', 'data', 'tmp']) mkdirSync(join(dir, sub), { recursive: true })
writeFileSync(join(dir, 'standin.mjs'), `import { appendFileSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
const [provider = '', model = '', mode = 'file', out = ''] = process.argv.slice(2)
const walk = (dir, prefix = '') => readdirSync(dir, { withFileTypes: true }).flatMap(e => (e.isDirectory() ? walk(join(dir, e.name), prefix + e.name + '/') : [prefix + e.name])).sort()
const piped = mode === 'file' ? '' : readFileSync(0, 'utf8')
const brief = readFileSync('brief.md', 'utf8')
const heads = [...piped.matchAll(/^--- file: (.*) ---$/gm)].map(m => m[1])
if (process.env.SW_LOG) appendFileSync(process.env.SW_LOG, provider + ' ' + model + ' files=' + walk('.').join(',') + ' piped=' + heads.join(',') + ' outline=' + (/Output: start with a summary/.test(brief) ? 'yes' : 'no') + '\\n')
const silent = (process.env.SW_SILENT ?? '').split(',').includes(model)
const answer = /exactly one line of JSON/.test(brief) ? '{"sum":395,"word":"etag","list":[1,2,3]}\\n' : 'the answer\\n'
if (silent) process.exit(0)
if (provider === 'jsonr') process.stdout.write('{"type":"step_start"}\\n{"type":"text","part":{"text":"Hello "}}\\nnoise\\n{"type":"text","part":{"text":"world"}}\\n')
else if (provider === 'filer') writeFileSync(out, 'the file answer\\n')
else if (provider === 'stdinr') process.stdout.write('stdin: ' + piped.split('\\n')[0] + ' (' + piped.length + ' chars)\\n')
else process.stdout.write(answer)
`)
const node = slash(process.execPath)
const stub = `${slash(dir)}/standin.mjs`
const helper = (provider, input, output, extra = []) => ({ command: node, run: [stub, provider, '{model}', input, ...extra], input, output })
writeFileSync(join(dir, 'cfg/lean-gate/runners.json'), `${JSON.stringify({
  ollama: helper('ollama', 'inline', 'text'),
  opencode: helper('opencode', 'file', 'text'),
  jsonr: helper('jsonr', 'file', 'opencode-json'),
  filer: helper('filer', 'file', 'out-file', ['{out}']),
  stdinr: helper('stdinr', 'stdin', 'text'),
}, null, 2)}\n`)
const model = (id, provider, tier, approved = true, trial = true) => ({ id, provider, tier, approved, trial })
const lists = {
  wide: [model('ollama/qwen3:8b', 'ollama', 'local'), model('ollama/other:1', 'ollama', 'local'), model('ollama/notrial:1', 'ollama', 'local', true, false),
    model('ollama/unapproved:1', 'ollama', 'local', false, true), model('opencode/deepseek-v4.1-flash-free', 'opencode', 'free'), model('opencode/second-free', 'opencode', 'free')],
  jobs: [model('ollama/qwen3:8b', 'ollama', 'local')],
  opencode: [model('opencode/deepseek-v4.1-flash-free', 'opencode', 'free')],
  modes: [model('jsonr/one', 'jsonr', 'local'), model('filer/one', 'filer', 'local'), model('stdinr/one', 'stdinr', 'local')],
}
const chosen = lists[variant] ?? lists.wide
writeFileSync(join(dir, 'cfg/lean-gate/machine.json'), `${JSON.stringify({
  scanned: '2026-12-18T00:00:00.000Z', signature: 'x', found: [],
  models: chosen.map(m => ({ id: m.id, provider: m.provider, tier: m.tier, auth: 'local' })), proposal: {},
  approved: chosen.filter(m => m.approved).map(m => m.id), prefer: {},
  trials: Object.fromEntries(chosen.filter(m => m.trial).map(m => [m.id, { result: 'pass', date: '2026-12-18' }])),
  confirmedTools: [], demoted: { read: [], code: [], review: [] },
}, null, 2)}\n`)
EOF
  node "$d/world.mjs" "$d" "${2:-wide}"
}
# The environment for a command that runs in the fake Claude folder (call it inside a subshell): its config, plugin data, temp folder and stand-in log.
sw_env() { export CLAUDE_CONFIG_DIR="$1/cfg" CLAUDE_PLUGIN_DATA="$1/data" TMPDIR="$1/tmp" SW_LOG="$1/log"; }

# 4.0 P8 batch 5: the delegate and the jobs around it run in Node (core/delegate-cli.mjs, core/delegate.ts, core/jobs-cli.mjs). The helper is always the
# stand-in of sw_world. Each guard of the port has a check here that fails when the guard is taken out: the open-card refusal, D53 (the older delegation
# block has the OpenCode suspension), the allowlist and the scan, the sandbox, the folder mode, the exit codes, and the no-shell run. Returns 1 when a check fails.
selftest_p8b5() {
  local tmp="$1" self="$2" fail=0 p root w wm out rc x now all
  root="$(cd "$(dirname "$self")/.." && pwd)"; p="$tmp/p8b5"; w="$p/w"; wm="$p/wm"; mkdir -p "$p"
  sw_world "$w" wide; sw_world "$wm" modes
  mkdir -p "$w/proj/docs/sub" "$w/_lean/shared/alpha" "$w/_lean/shared/beta" "$w/outdir" "$wm/proj"; git init -q "$w/proj"; git init -q "$wm/proj"
  printf 'alpha\n' > "$w/proj/docs/a.md"; printf 'beta\n' > "$w/proj/docs/b.md"; printf 'gamma\n' > "$w/proj/docs/sub/c.md"; printf 'SECRET=1\n' > "$w/proj/docs/.env"; printf 'k\n' > "$w/proj/docs/secret.pem"
  printf 'outside\n' > "$w/outside.md"; printf 'prices\n' > "$w/_lean/shared/alpha/prices.md"; printf 'costs\n' > "$w/_lean/shared/beta/costs.md"; printf 'leak\n' > "$w/outdir/leak.md"
  printf '%s\n' '---' 'shared: [alpha]' '---' '# project' > "$w/proj/AGENTS.md"; printf 'delegate=on\n' > "$w/proj/.lean-project"
  # shared data counts only for a registered project (review fix 6); the lines for a project that is not registered are in selftest_review_fix_sandbox
  printf '[{"name":"proj","path":"%s"}]\n' "$(cd "$w/proj" && { pwd -W 2>/dev/null || pwd; })" > "$w/cfg/lean-projects.json"
  all='ollama/qwen3:8b,ollama/other:1,ollama/notrial:1,ollama/unapproved:1,opencode/deepseek-v4.1-flash-free,opencode/second-free'
  # sr <command...>: a command in the project, in the fake Claude folder, on a board of its own; a variable set before it (SW_SILENT=model,...) reaches the stand-in
  sr() { (cd "$w/proj" && sw_env "$w" && export LEAN_BOARD="$w/proj/BOARD.md" && "$@"); }
  printf '%s\n' 'Do the task.' '@file docs/a.md' '@file docs/b.md' > "$w/proj/brief.md"

  # an open run card holds the next run (exit 4): nothing starts and no sandbox is made. A judged card, or one older than a day, holds nothing.
  now=$(date '+%Y-%m-%d %H:%M'); : > "$w/log"
  printf '# Board\n\n- %s | lead | add | D5 | code run: x.md\n- %s | lead | run | D5 | model m/x; kind code; brief x.md; output o.md; files none; tokens 1\n' "$now" "$now" > "$w/proj/BOARD.md"
  sr cmd_delegate run brief.md out.md code > /dev/null 2> "$p/err"; rc=$?
  [ "$rc" = 4 ] && grep -q 'run card(s) without a verdict: D5 $' "$p/err" && [ ! -s "$w/log" ] && [ -z "$(ls "$w/tmp")" ] && [ ! -e "$w/proj/out.md" ] || { echo "FAIL an open run card did not hold the next run: rc $rc $(cat "$p/err")"; fail=1; }
  sr cmd_delegate run brief.md out.md free > /dev/null 2>&1; [ "$?" = 4 ] && [ ! -s "$w/log" ] || { echo "FAIL an open run card did not hold a tier run"; fail=1; }
  printf '# Board\n\n- 2026-01-01 10:00 | lead | add | D5 | code run: x.md\n- 2026-01-01 10:00 | lead | run | D5 | model m/x; kind code; brief x.md; output o.md; files none; tokens 1\n' > "$w/proj/BOARD.md"
  sr cmd_delegate run brief.md out.md code > /dev/null 2>&1; rc=$?
  [ "$rc" = 0 ] && [ -s "$w/log" ] || { echo "FAIL a run card older than a day held the next run: rc $rc"; fail=1; }
  printf '# Board\n\n- %s | lead | add | D5 | code run: x.md\n- %s | lead | run | D5 | model m/x; kind code; brief x.md; output o.md; files none; tokens 1\n- %s | lead | verdict | D5 | accepted\n' "$now" "$now" "$now" > "$w/proj/BOARD.md"
  sr cmd_delegate run brief.md out.md code > /dev/null 2>&1; [ "$?" = 0 ] || { echo "FAIL a judged run card held the next run"; fail=1; }

  # the allowlist and the scan: a model must be found by the scan, approved and trialled; one that is not is skipped with its reason and never started, in the
  # order named model, project's list, machine chain; with no machine scan a kind run stays with the caller
  rm -f "$w/proj/BOARD.md"; : > "$w/log"
  SW_SILENT="$all" sr cmd_delegate run brief.md out.md code ollama/notrial:1 > /dev/null 2> "$p/err"; rc=$?
  [ "$rc" = 3 ] && grep -q 'ollama/notrial:1 has not passed its trial' "$p/err" && grep -q 'ollama/notrial:1 cannot run, using the next model' "$p/err" && grep -q 'OpenCode runs are suspended' "$p/err" \
    && [ "$(cut -d' ' -f1-2 "$w/log" | tr '\n' ';')" = 'ollama ollama/other:1;ollama ollama/qwen3:8b;' ] || { echo "FAIL a model without a trial was tried, or the order was wrong: rc $rc $(cat "$w/log")"; fail=1; }
  for x in 'ollama/unapproved:1|is not approved on this machine' 'nosuch/x|was not found by the last scan'; do
    : > "$w/log"; SW_SILENT="$all" sr cmd_delegate run brief.md out.md code "${x%%|*}" > /dev/null 2> "$p/err"
    grep -q "${x%%|*} ${x#*|}" "$p/err" && ! grep -q "${x%%|*}" "$w/log" || { echo "FAIL ${x%%|*} was not refused for the allowlist: $(cat "$p/err")"; fail=1; }
  done
  printf 'delegate=on\nprefer.code=bad id,ollama/qwen3:8b,ollama/other:1\n' > "$w/proj/.lean-project"; : > "$w/log"
  SW_SILENT="$all" sr cmd_delegate run brief.md out.md code > /dev/null 2> "$p/err"
  [ "$(cut -d' ' -f1-2 "$w/log" | head -n 2 | tr '\n' ';')" = 'ollama ollama/qwen3:8b;ollama ollama/other:1;' ] && grep -q 'prefer.code in .lean-project: bad id is not a model id, skipped' "$p/err" \
    || { echo "FAIL the project's prefer list was not tried first: $(cut -d' ' -f1-2 "$w/log" | tr '\n' ';')"; fail=1; }
  printf 'delegate=on\n' > "$w/proj/.lean-project"
  (cd "$w/proj" && sw_env "$w" && export CLAUDE_CONFIG_DIR="$p/nocfg" LEAN_BOARD="$w/proj/BOARD.md" && cmd_delegate run brief.md out.md code) > /dev/null 2> "$p/err"; rc=$?
  [ "$rc" = 3 ] && grep -q 'no machine scan yet' "$p/err" || { echo "FAIL a kind run without a machine scan: rc $rc $(cat "$p/err")"; fail=1; }

  # the sandbox: the helper sees only the files the brief names, as copies. Secrets, a path outside the project and a link that leads out get nothing; shared
  # data (D50) comes only from a folder the project lists. Afterwards the folder is gone.
  x=5; node -e "require('fs').symlinkSync(process.argv[1], process.argv[2], 'junction')" "$w/outdir" "$w/proj/docs/out" 2> /dev/null || x=4
  printf '%s\n' 'Do the task.' '@file docs/a.md' '@file docs/.env' '@file ../outside.md' '@file docs/secret.pem' '@file docs/sub/c.md' '@file docs/out/leak.md' '@file _lean/shared/alpha/prices.md' '@file _lean/shared/beta/costs.md' > "$w/proj/brief.md"
  rm -f "$w/proj/BOARD.md"; : > "$w/log"
  sr cmd_delegate run brief.md out.md read ollama/qwen3:8b > /dev/null 2> "$p/err"; rc=$?
  [ "$rc" = 0 ] && [ "$(cat "$w/log")" = 'ollama ollama/qwen3:8b files=_lean/shared/alpha/prices.md,brief.md,docs/a.md,docs/sub/c.md piped=_lean/shared/alpha/prices.md,docs/a.md,docs/sub/c.md outline=yes' ] \
    && [ "$(grep -c '^refused' "$p/err")" = "$x" ] && [ -z "$(ls "$w/tmp")" ] && [ "$(cat "$w/proj/out.md")" = 'the answer' ] || { echo "FAIL the sandbox held the wrong files ($x refusals wanted): rc $rc $(cat "$w/log") $(cat "$p/err")"; fail=1; }
  grep -q '| run | D1 | model ollama/qwen3:8b; kind read; brief brief.md; output out.md; files docs/a.md, docs/.env, ../outside.md, docs/secret.pem, docs/sub/c.md, docs/out/leak.md, _lean/shared/alpha/prices.md, _lean/shared/beta/costs.md; tokens 2$' "$w/proj/BOARD.md" \
    && [ "$(tail -n 1 "$w/data/ledger.tsv" | awk -F'\t' '{print $3, $4, $6}')" = 'read ollama/qwen3:8b 2' ] || { echo "FAIL a delegated run left the wrong card or ledger row: $(cat "$w/proj/BOARD.md" "$w/data/ledger.tsv" 2>&1)"; fail=1; }
  printf '%s\n' 'Do the task.' '@file docs/a.md' > "$w/proj/brief.md"
  # a sandbox folder a stopped run left is swept after an hour; a young one, and any other folder, stay
  rm -f "$w/proj/BOARD.md"; mkdir -p "$w/tmp/lean-gate-run.OLDold" "$w/tmp/lean-gate-run.YOUNGy" "$w/tmp/other-old"; touch -d '2 hours ago' "$w/tmp/lean-gate-run.OLDold" "$w/tmp/other-old"
  sr cmd_delegate run brief.md out.md read ollama/qwen3:8b > /dev/null 2>&1
  [ ! -e "$w/tmp/lean-gate-run.OLDold" ] && [ -d "$w/tmp/lean-gate-run.YOUNGy" ] && [ -d "$w/tmp/other-old" ] || { echo "FAIL the sweep of old sandbox folders: $(ls "$w/tmp")"; fail=1; }
  rm -rf "$w/tmp/lean-gate-run.YOUNGy" "$w/tmp/other-old"
  # the clean-up removes only a folder lean-gate made in the temp folder: a wrong name, or the right name in another place, is left alone
  mkdir -p "$w/tmp/lean-gate-run.abc" "$w/tmp/keep.me" "$w/tmp/lean-gate-run.Abc123" "$p/elsewhere/lean-gate-run.Zzz999"
  (sw_env "$w" && selftest_js "$root/core/delegate-cli.mjs" 'for (const dir of process.argv.slice(2)) m.dropSandbox(dir)' "$w/tmp/lean-gate-run.abc" "$w/tmp/keep.me" "$w/tmp/lean-gate-run.Abc123" "$p/elsewhere/lean-gate-run.Zzz999")
  [ -d "$w/tmp/lean-gate-run.abc" ] && [ -d "$w/tmp/keep.me" ] && [ ! -e "$w/tmp/lean-gate-run.Abc123" ] && [ -d "$p/elsewhere/lean-gate-run.Zzz999" ] || { echo "FAIL the sandbox clean-up removed a folder that is not a sandbox, or left one: $(ls "$w/tmp" "$p/elsewhere")"; fail=1; }
  rm -rf "$w/tmp/lean-gate-run.abc" "$w/tmp/keep.me"

  # the folder mode (D3): off refuses every run, read refuses code and review, local refuses the tiers and a model that is not local; exit 3 and nothing starts
  : > "$w/log"
  for x in 'Quality|code|outside delegation is off' 'Quality|free|outside delegation is off' 'Balanced|code|sends only reading outside' 'Balanced|review|sends only reading outside' 'Local|free|local models only, not the free tier' 'Local|go|local models only, not the go tier' 'Local||local models only, not the default tier'; do
    printf '{"default_mode":"%s"}\n' "${x%%|*}" > "$w/cfg/lean-gate.json"; rm -f "$w/proj/BOARD.md"
    sr cmd_delegate run brief.md out.md "$(x=${x#*|}; echo "${x%%|*}")" > /dev/null 2> "$p/err"; rc=$?
    [ "$rc" = 3 ] && grep -q "${x##*|}" "$p/err" || { echo "FAIL folder mode ${x%%|*} did not refuse: rc $rc $(cat "$p/err")"; fail=1; }
  done
  [ ! -s "$w/log" ] || { echo "FAIL a helper started under a folder mode that refuses: $(cat "$w/log")"; fail=1; }
  printf '{"default_mode":"Balanced"}\n' > "$w/cfg/lean-gate.json"; rm -f "$w/proj/BOARD.md"
  sr cmd_delegate run brief.md out.md read ollama/qwen3:8b > /dev/null 2>&1; [ "$?" = 0 ] || { echo "FAIL folder mode read refused a read run"; fail=1; }
  printf '{"default_mode":"Local"}\n' > "$w/cfg/lean-gate.json"; rm -f "$w/proj/BOARD.md"; : > "$w/log"
  SW_SILENT="$all" sr cmd_delegate run brief.md out.md code opencode/second-free > /dev/null 2> "$p/err"
  grep -q 'opencode/second-free is not a local model and this folder.s mode allows local only' "$p/err" && ! grep -q 'second-free' "$w/log" || { echo "FAIL local mode took a model that is not local: $(cat "$p/err")"; fail=1; }
  rm -f "$w/cfg/lean-gate.json"

  # a tier run is under the allowlist too: the project's own free model that the scan does not list is skipped and nothing starts for it, while the listed default runs
  x=$(node -p 'process.execPath'); x=${x//\\//}; printf '{"opencode_cli":"%s","opencode_unconfined":true}\n' "$x" > "$w/cfg/lean-gate.json"
  printf 'delegate=on\nopencode_model=opencode/unlisted-free\n' > "$w/proj/.lean-project"; rm -f "$w/proj/BOARD.md"; : > "$w/log"
  sr cmd_delegate run brief.md out.md free > /dev/null 2> "$p/err"; rc=$?
  [ "$rc" = 3 ] && grep -q 'opencode/unlisted-free was not found by the last scan' "$p/err" && [ ! -s "$w/log" ] || { echo "FAIL a tier run took a model the scan does not list: rc $rc $(cat "$w/log" "$p/err")"; fail=1; }
  printf 'delegate=on\n' > "$w/proj/.lean-project"; rm -f "$w/proj/BOARD.md"
  sr cmd_delegate run brief.md out.md free > /dev/null 2>&1; rc=$?
  [ "$rc" = 0 ] && grep -q '^opencode opencode/deepseek-v4.1-flash-free ' "$w/log" || { echo "FAIL a tier run with a listed model: rc $rc $(cat "$w/log")"; fail=1; }
  rm -f "$w/cfg/lean-gate.json" "$w/proj/BOARD.md"

  # a helper's output goes where its adapter says (text, OpenCode's events, a file it writes itself), and its stdin as its adapter says (a file, a pipe)
  printf '%s\n' 'Do the task.' '@file a.md' > "$wm/proj/brief.md"; printf 'x\n' > "$wm/proj/a.md"
  for x in 'jsonr/one|^Hello world$' 'filer/one|^the file answer$' 'stdinr/one|^stdin: Do the task\. ('; do
    rm -f "$wm/proj/o.md"; (cd "$wm/proj" && sw_env "$wm" && LEAN_BOARD="$wm/proj/BOARD.md" cmd_delegate run brief.md "o.md" read "${x%%|*}") > /dev/null 2>&1; rc=$?; rm -f "$wm/proj/BOARD.md"
    [ "$rc" = 0 ] && grep -q "${x#*|}" "$wm/proj/o.md" || { echo "FAIL the output of ${x%%|*} was: rc $rc $(cat "$wm/proj/o.md" 2>&1)"; fail=1; }
  done
  (cd "$wm/proj" && sw_env "$wm" && LEAN_BOARD="$wm/proj/BOARD.md" cmd_delegate run brief.md "nodir/o.md" read jsonr/one) > /dev/null 2> "$p/err"; rc=$?
  [ "$rc" = 3 ] && grep -q 'cannot write .*nodir/o.md' "$p/err" || { echo "FAIL an answer file that cannot be written was not named: rc $rc $(cat "$p/err")"; fail=1; }

  # delegate set: a value with a line break is refused, a line is added on a line of its own, other lines keep their line ends; a .lean-project that is a folder counts as off
  mkdir -p "$p/set"; printf 'runner=opencode\r\nprefer.code=ollama/a:1,ollama/b:2' > "$p/set/.lean-project"
  [ "$(cd "$p/set" && cmd_delegate config 2> /dev/null | grep '^prefer.code: ')" = 'prefer.code: ollama/a:1,ollama/b:2' ] || { echo "FAIL the last entry of a prefer list with no line end after it was lost"; fail=1; }
  (cd "$p/set" && cmd_delegate set delegate off) > /dev/null && [ "$(cat "$p/set/.lean-project")" = "$(printf 'runner=opencode\r\nprefer.code=ollama/a:1,ollama/b:2\ndelegate=off')" ] || { echo "FAIL delegate set did not keep the lines as they were: $(cat -A "$p/set/.lean-project")"; fail=1; }
  (cd "$p/set" && cmd_delegate set prefer.code "$(printf 'ollama/a:1\ndelegate=on')") > /dev/null 2>&1 && { echo "FAIL delegate set took a value with a line break"; fail=1; }
  (cd "$p/set" && cmd_delegate set opencode_model "$(printf 'opencode/a-free\nrunner=x-free')") > /dev/null 2>&1 && { echo "FAIL delegate set took an opencode_model with a line break"; fail=1; }
  grep -qx 'delegate=off' "$p/set/.lean-project" && ! grep -q 'x-free\|delegate=on' "$p/set/.lean-project" || { echo "FAIL a refused delegate set left a line: $(cat "$p/set/.lean-project")"; fail=1; }
  mkdir -p "$p/lp/.lean-project"; printf 'Do it.\n' > "$p/lp/brief.md"; : > "$w/log"
  (cd "$p/lp" && sw_env "$w" && LEAN_BOARD="$p/lp/BOARD.md" cmd_delegate run brief.md out.md code) > /dev/null 2> "$p/err"; rc=$?
  [ "$rc" = 3 ] && grep -q 'a link, a folder or too large' "$p/err" && grep -q 'delegation is off for this project' "$p/err" && [ ! -s "$w/log" ] || { echo "FAIL a .lean-project that is a folder did not keep delegation off: rc $rc $(cat "$p/err")"; fail=1; }

  # a trial: an approved model gets the one-line JSON brief and passes or fails on what it answers; it is recorded in the machine scan; a model not approved is refused
  trialof() { node -p "JSON.parse(require('fs').readFileSync(process.argv[1], 'utf8')).trials[process.argv[2]].result" "$w/cfg/lean-gate/machine.json" "$1"; }
  (cd "$w/proj" && sw_env "$w" && export SW_SILENT=ollama/qwen3:8b && cmd_delegate trial ollama/qwen3:8b) > "$p/out" 2> "$p/err"; rc=$?
  [ "$rc" = 5 ] && grep -q '^trial fail: ollama/qwen3:8b$' "$p/out" && grep -q 'ollama/qwen3:8b gave no answer' "$p/err" && [ "$(trialof ollama/qwen3:8b)" = fail ] || { echo "FAIL a trial that should fail: rc $rc $(cat "$p/out" "$p/err")"; fail=1; }
  (cd "$w/proj" && sw_env "$w" && cmd_delegate trial ollama/qwen3:8b) > "$p/out" 2> /dev/null; rc=$?
  [ "$rc" = 0 ] && grep -q '^trial pass: ollama/qwen3:8b$' "$p/out" && [ "$(trialof ollama/qwen3:8b)" = pass ] || { echo "FAIL a trial that should pass: rc $rc $(cat "$p/out")"; fail=1; }
  (cd "$w/proj" && sw_env "$w" && cmd_delegate trial ollama/unapproved:1) > /dev/null 2> "$p/err"; rc=$?
  [ "$rc" = 1 ] && grep -q 'ollama/unapproved:1 is not approved' "$p/err" && [ -z "$(ls "$w/tmp")" ] || { echo "FAIL a trial of a model that is not approved: rc $rc $(cat "$p/err")"; fail=1; }

  # a claude helper is read-only (HP3): Read, Grep and Glob and nothing that writes, runs a command or starts an agent, whatever the kind; it reads only inside its
  # folder (review fix 2: nothing is passed to --allowedTools, and the settings refuse reads outside the folder); `runner spec` hands it the kind
  x=$(selftest_js "$root/core/dist/runners.js" 'const r = m.claudeRunFor(m.BUILTIN_RUNNERS["claude@ollama"], "claude@ollama/qwen3", process.argv[2], {}); const at = f => r.args[r.args.indexOf(f) + 1]; process.stdout.write([at("--tools"), r.args.includes("--allowedTools"), at("--permission-mode"), at("--disallowedTools"), JSON.parse(at("--settings")).permissions.blockReadsOutsideWorkingDirectories].join(" "))' code)
  [ "$x" = 'Read,Grep,Glob false default Edit,Write,NotebookEdit,Bash,PowerShell,WebFetch,WebSearch,Agent,Task true' ] || { echo "FAIL a claude helper is not read-only, or can read outside its folder: $x"; fail=1; }
  mkdir -p "$p/nocfg"; x=$(CLAUDE_CONFIG_DIR="$p/nocfg" node "$root/core/cli.mjs" runner spec claude@ollama claude@ollama/qwen3 "$p/o.md" "" "" code | tr '\n' ' ')
  case "$x" in "stdin text "*" runner claude claude@ollama claude@ollama/qwen3 code ") ;; *) echo "FAIL the spec of a claude helper was: $x"; fail=1 ;; esac
  # and OpenCode, when it is let in, runs in plan mode
  x=$(CLAUDE_CONFIG_DIR="$p/nocfg" node "$root/core/cli.mjs" runner spec opencode opencode/x-free "$p/o.md" /x/oc 0 code | tr '\n' ' ')
  case "$x" in *" run --agent plan --model opencode/x-free "*) ;; *) echo "FAIL OpenCode does not run in plan mode: $x"; fail=1 ;; esac

  # no shell: the whole run, and a job, with no bash, sed, awk, sort or find on the PATH (the one tool beside node is git)
  nobash="$(dirname "$(command -v node)"):$(dirname "$(command -v git)")"
  if [ -z "$(PATH="$nobash" command -v bash sed awk sort find mktemp 2> /dev/null)" ]; then
    printf '%s\n' 'Do the task.' '@file docs/a.md' > "$w/proj/brief.md"; rm -f "$w/proj/BOARD.md" "$w/proj/out.md"
    (cd "$w/proj" && sw_env "$w" && export LEAN_BOARD="$w/proj/BOARD.md" && PATH="$nobash" node "$root/core/cli.mjs" delegate run brief.md out.md code) > "$p/out" 2> "$p/err"; rc=$?
    [ "$rc" = 0 ] && grep -q '^delegated to ollama (ollama/other:1): ' "$p/out" && [ "$(cat "$w/proj/out.md")" = 'the answer' ] && grep -q '| run | D1 | model ollama/other:1; kind code; ' "$w/proj/BOARD.md" || { echo "FAIL a delegated run with no shell tools on the PATH: rc $rc $(cat "$p/out" "$p/err")"; fail=1; }
  else echo "note: bash, sed, awk, sort or find is next to node or git here; the no-shell check of the delegate was skipped"; fi

  # jobs on the same Node code: a run held by an open card stays a draft with exit 4 (the delegate's code, passed on) and leaves no empty answer file; a whole job
  # (made, run on the stand-in, judged) works with no shell tools on the PATH; an unknown subcommand lists the subcommands and exits 1
  mkdir -p "$p/jp/docs"; git init -q "$p/jp"; printf 'alpha\n' > "$p/jp/docs/a.md"
  jctxs() { { printf '%s\n' '---' "brief: ${1##*/}" 'project: jp' 'kind: read' 'status: draft' '---' '' "# ${1##*/}: test" '' '## Inputs' '- `docs/a.md`' '' '## Process' '1. Read it.' '' '## Outputs' '- `answer.md` in `output/`' '' '## Check' 'A person.'; } > "$1/CONTEXT.md"; }
  jn() { (cd "$p/jp" && sw_env "$w" && export LEAN_BOARD="$p/jp/BOARD.md" && "$@"); }
  jn cmd_job new held --kind read > /dev/null; x=$(ls -d "$p/jp/docs/jobs"/*-held | head -n 1); jctxs "$x"; now=$(date '+%Y-%m-%d %H:%M'); n=$(wc -l < "$w/log")
  printf -- '# Board\n\n- %s | lead | add | D7 | read run: x.md\n- %s | lead | run | D7 | model m/x; kind read; brief x.md; output o.md; files none; tokens 1\n' "$now" "$now" > "$p/jp/BOARD.md"
  jn cmd_job run held ollama/qwen3:8b > /dev/null 2> "$p/err"; rc=$?
  [ "$rc" = 4 ] && grep -qx 'status: draft' "$x/CONTEXT.md" && [ -z "$(ls -A "$x/output")" ] && grep -q 'run card(s) without a verdict: D7 ' "$p/err" && [ "$(wc -l < "$w/log")" = "$n" ] || { echo "FAIL a job run held by an open card: rc $rc $(cat "$p/err")"; fail=1; }
  rm -f "$p/jp/BOARD.md"
  if [ -z "$(PATH="$nobash" command -v bash sed awk sort find mktemp 2> /dev/null)" ]; then
    nb() { (cd "$p/jp" && sw_env "$w" && export LEAN_BOARD="$p/jp/BOARD.md" && PATH="$nobash" node "$root/core/cli.mjs" "$@"); }
    nb job new nobash --kind read > /dev/null; x=$(ls -d "$p/jp/docs/jobs"/*-nobash | head -n 1); jctxs "$x"
    nb job run nobash ollama/qwen3:8b > "$p/out" 2> "$p/err"; rc=$?
    [ "$rc" = 0 ] && grep -qx 'status: waiting' "$x/CONTEXT.md" && [ "$(cat "$x/output/answer.md")" = 'the answer' ] && grep -q 'judge it with lean-gate job verdict' "$p/out" || { echo "FAIL a job run with no shell tools on the PATH: rc $rc $(cat "$p/out" "$p/err")"; fail=1; }
    nb job verdict nobash accepted > "$p/out" 2>&1; rc=$?
    [ "$rc" = 0 ] && grep -qx 'status: accepted' "$x/CONTEXT.md" && grep -q '| verdict | D1 | accepted$' "$p/jp/BOARD.md" || { echo "FAIL a job verdict with no shell tools on the PATH: rc $rc $(cat "$p/out")"; fail=1; }
  fi
  (cd "$p/jp" && cmd_job frob) > /dev/null 2> "$p/err"; rc=$?
  [ "$rc" = 1 ] && grep -q "^lean-gate: job: 'new <short-name>" "$p/err" || { echo "FAIL an unknown job subcommand: rc $rc $(cat "$p/err")"; fail=1; }

  # no node: the work stays with the caller (exit 3), as it did when the scan could not run; a job says what is missing
  (PATH=/nonexistent; cmd_delegate run brief.md out.md code) > /dev/null 2> "$p/err"; rc=$?
  [ "$rc" = 3 ] && grep -q 'node not found' "$p/err" || { echo "FAIL a delegate run with no node: rc $rc $(cat "$p/err")"; fail=1; }
  (PATH=/nonexistent; cmd_job run x) > /dev/null 2> "$p/err"; rc=$?
  [ "$rc" = 1 ] && grep -q 'node and the built core are needed' "$p/err" || { echo "FAIL a job run with no node: rc $rc $(cat "$p/err")"; fail=1; }
  return $fail
}

# 4.0 P8 batch 5 (memory, release, tokens, start, gain): they run in Node (core/memory-cli.mjs, release-cli.mjs, tokens-cli.mjs,
# start-cli.mjs, gain-cli.mjs; the pure parts in core/memcmd.ts, relwalk.ts and startcmd.ts), and the SessionEnd hook is
# scripts/session-end.mjs (its lines are in the main run). Scratch folders only. The release walk is given a local bare repo for a
# remote and a stand-in for the GitHub CLI, so no step reaches a real remote. Returns 1 when a check fails.
selftest_p8b5mrt() {
  local tmp="$1" self="$2" fail=0 p root out rc x mm rl rlw tk gn
  p="$tmp/p8b5mrt"; root="$(cd "$(dirname "$self")/.." && pwd)"; mkdir -p "$p"
  lg() { bash "$self" "$@"; }

  # memory: a key is made per byte (from the checksum when no ASCII letter is left); a note goes on a line of its own; a text that
  # starts with a slash is kept; a links line that is no project key is never followed; forget keeps the other lines byte for byte;
  # recall exits 0; a note added inside a vault goes to its _lean/notes/ (D36, D28: lean-gate's own write, here in a scratch vault)
  mm="$p/mem"; mkdir -p "$mm"
  mem() { LEAN_MEMORY="$mm" lg memory "$@"; }
  mem add one --project "$(printf 'Caf\303\251 Shop')" > /dev/null; mem add one --project "$(printf '\320\237\321\200\320\276\320\265\320\272\321\202')" > /dev/null
  x=$(printf '\320\237\321\200\320\276\320\265\320\272\321\202' | cksum | cut -d' ' -f1)
  [ -f "$mm/caf---shop/notes.md" ] && [ -f "$mm/p-$x/notes.md" ] || { echo "FAIL memory project keys: $(ls "$mm" | tr '\n' ' ')"; fail=1; }
  mkdir -p "$mm/nolf"; printf -- '- 2026-12-01 [note] first' > "$mm/nolf/notes.md"; mem add second --project nolf > /dev/null
  [ "$(wc -l < "$mm/nolf/notes.md" | tr -d ' ')" = 2 ] || { echo "FAIL memory add glued a note to a line with no end: $(cat "$mm/nolf/notes.md")"; fail=1; }
  mem add "/etc is a path" --project slash > /dev/null
  grep -qF '[note] /etc is a path' "$mm/slash/notes.md" || { echo "FAIL memory changed a text that starts with a slash: $(cat "$mm/slash/notes.md")"; fail=1; }
  mem recall --project slash > /dev/null || { echo "FAIL memory recall exited with an error"; fail=1; }
  mkdir -p "$mm/evil" "$p/outside"; printf -- '- 2026-12-01 [note] secret\n' > "$p/outside/notes.md"; printf '../outside\n' > "$mm/evil/links"; printf -- '- 2026-12-01 [note] n\n' > "$mm/evil/notes.md"
  mem recall --project evil | grep -q secret && { echo "FAIL memory recall followed a links line that is no project key"; fail=1; }
  mkdir -p "$mm/bin"; printf -- '- 2026-12-01 [note] a\n- 2026-12-02 [note] b \351 bytes\n- 2026-12-03 [note] c\n' > "$mm/bin/notes.md"; mem forget 1 --project bin > /dev/null
  printf -- '- 2026-12-02 [note] b \351 bytes\n- 2026-12-03 [note] c\n' | cmp -s - "$mm/bin/notes.md" && [ "$(cat "$mm/bin/notes-archive.md")" = '- 2026-12-01 [note] a' ] || { echo "FAIL memory forget changed the other notes"; fail=1; }
  mkdir -p "$p/vault/_lean/notes" "$p/vault/app/sub" "$p/home"; (cd "$p/vault/app/sub" && HOME="$p/home" lg memory add "in the vault" --project vp > /dev/null)
  [ -f "$p/vault/_lean/notes/vp/notes.md" ] && [ ! -e "$p/home/.claude/lean-gate/memory/vp" ] || { echo "FAIL memory add from a vault did not use _lean/notes"; fail=1; }
  # two writers at once never lose or cut a note (each note is one append)
  ca() { local i; for i in 1 2 3 4 5 6; do (cd "$p" && LEAN_MEMORY="$mm" node "$root/core/cli.mjs" memory-cmd add "note $i from $1" --project conc > /dev/null); done; }
  ca A & x=$!; ca B & rc=$!; wait "$x"; wait "$rc"
  [ "$(grep -c -E '^- [0-9]{4}-[0-9]{2}-[0-9]{2} \[note\] note [1-6] from [AB]$' "$mm/conc/notes.md")" = 12 ] || { echo "FAIL two memory writers lost or cut a note: $(wc -l < "$mm/conc/notes.md") lines"; fail=1; }

  # session end: the user messages of a transcript are counted the same whatever block size it is read in (a marker may be cut by the
  # end of a block), and counting stops at the number asked for
  printf '%s\n' '{"type":"user","a":1}' '{"type":"user","x":"tool_result"}' '{"type":"assistant"}' '{"pad":"x","type":"user"}' > "$p/tr.jsonl"
  out=$(selftest_js "$root/scripts/transcript.mjs" 'console.log([1, 2, 3, 5, 13, 1000].map(b => m.userMessages(process.argv[2], 9, b)).join(" "), m.userMessages(process.argv[2], 1, 3))' "$p/tr.jsonl")
  [ "$out" = "2 2 2 2 2 2 1" ] || { echo "FAIL session-end transcript count: $out"; fail=1; }

  # tokens: the report measures session start (the hook, and the ponytail hook in a scratch home), the ledger prints, a word that is no form is refused
  tk="$p/tk"; mkdir -p "$tk/data" "$tk/proj" "$tk/home"; printf '%s\tproj\tread\tm/a\t100\t20\n' "$(date +%F) 10:00" > "$tk/data/ledger.tsv"
  tkr() { (cd "$tk/proj" && HOME="$tk/home" USERPROFILE="$tk/home" CLAUDE_CONFIG_DIR="$tk/cfg" CLAUDE_PLUGIN_DATA="$tk/data" lg tokens "$@" 2>&1); }
  out=$(tkr)
  echo "$out" | grep -q "^  lean-gate's own part: session start: about [0-9]* tokens (budget 1500): hook [0-9]*, routing card [0-9]*, ponytail [1-9][0-9]*\$" \
    && echo "$out" | grep -q 'm/a read: 1 run(s), about 100 tokens in and 20 out kept out of Claude' || { echo "FAIL tokens report: $out"; fail=1; }
  [ "$(tkr ledger --n 1 | wc -l | tr -d ' ')" = 1 ] && tkr --line | grep -q '^tokens: fresh chat not measured yet; delegated 1 run(s) in 30 days' || { echo "FAIL tokens ledger or --line"; fail=1; }
  tkr bogus | grep -q "^lean-gate: tokens: 'tokens \[report\]" || { echo "FAIL tokens took a word that is no form"; fail=1; }

  # start: the prompt names the state file; the program is run with the flags and its exit code is ours (node stands in for claude and
  # refuses the flags with 9); --with needs a value
  mkdir -p "$p/st/docs"; printf '# s\n' > "$p/st/docs/HANDOFF.md"; (cd "$p/st" && git init -q)
  (cd "$p/st" && CLAUDE_CONFIG_DIR="$p/stcfg" LEAN_CLAUDE=claudestandin lg start --dry-run) > /dev/null
  grep -q 'Start by reading the Next section of .*/st/docs/HANDOFF.md, then only what the task needs' "$p/stcfg/lean-gate/start/"*.md || { echo "FAIL start prompt does not name the state file"; fail=1; }
  out=$(cd "$p/st" && CLAUDE_CONFIG_DIR="$p/stcfg" LEAN_CLAUDE="$(node -p 'process.execPath')" lg start 2>&1); rc=$?
  [ "$rc" = 9 ] && echo "$out" | grep -q '^lean-gate start: after the first reply' || { echo "FAIL start did not run the program: rc $rc $out"; fail=1; }
  (cd "$p/st" && LEAN_CLAUDE=claudestandin lg start --with) > /dev/null 2>&1 && { echo "FAIL start took --with with no value"; fail=1; }

  # gain: a log with no line end on its last line still gets the new line on a line of its own; a folder that is not there is refused
  gn="$p/gn"; mkdir -p "$gn/proj" "$gn/data"; : > "$gn/proj/CLAUDE.md"; printf '2026-01-01\tproj\t5\t1' > "$gn/data/gain.tsv"
  (cd "$gn/proj" && HOME="$gn" CLAUDE_PLUGIN_DATA="$gn/data" lg gain) > /dev/null 2>&1
  [ "$(wc -l < "$gn/data/gain.tsv" | tr -d ' ')" = 2 ] || { echo "FAIL gain glued its line to a log with no line end"; fail=1; }
  (cd "$gn/proj" && HOME="$gn" CLAUDE_PLUGIN_DATA="$gn/data" lg gain nosuch) > /dev/null 2>&1 && { echo "FAIL gain took a folder that is not there"; fail=1; }

  # release: the walk never runs an outward step on its own. A --go for a later step lets nothing run; a --go for a step runs that step
  # and stops before the next; a step that ran is not asked about again; an audit that finds something stops the walk until --ack;
  # a custom step (release_commands in a scratch global file) runs through bash with LG_VERSION and LG_TARGET, and only after a --go
  rl="$p/rel"; mkdir -p "$rl/proj" "$rl/home" "$rl/cfg" "$rl/data"; rlw=$(cd "$rl" && { pwd -W 2>/dev/null || pwd; })
  git init -q --bare -b main "$rl/remote.git"
  (cd "$rl/proj" && git init -q -b main && printf '<?php\n/**\n * Plugin Name: P\n * Version: 1.0.0\n */\n' > p.php && printf '# C\n\n## 1.0.0\n\n- first\n' > CHANGELOG.md \
    && git add -A && git -c user.email=t@t -c user.name=t commit -qm one && git -c user.email=t@t -c user.name=t tag -a v1.0.0 -m v1.0.0 \
    && printf '<?php\n/**\n * Plugin Name: P\n * Version: 1.1.0\n */\necho $_GET["x"];\n' > p.php && printf '# C\n\n## 1.1.0\n\n- second\n\n## 1.0.0\n\n- first\n' > CHANGELOG.md \
    && printf -- '- lean-gate packs: wordpress\n\n## Release\n\ntarget a: bump, changelog, tag, push, github-release\ntarget c: bump, tag, deploy\ntarget d: bump, audit-security\ntarget e: bump, audit-perf\n' > AGENTS.md \
    && git add -A && git -c user.email=t@t -c user.name=t commit -qm two && git remote add origin "$rlw/remote.git") > /dev/null 2>&1
  cat > "$rl/gh-stub.cjs" <<'EOF'
const word = require('node:path').basename(process.argv[1] || '')
if (word === 'repo' || word === 'release') {
  const fs = require('node:fs')
  const args = [word, ...process.argv.slice(2)]
  const at = args.indexOf('--notes-file')
  fs.appendFileSync(process.env.STUB_LOG, `gh ${args.map((a, i) => (i === at + 1 ? '<f>' : a)).join(' ')}\n${at >= 0 ? fs.readFileSync(args[at + 1], 'utf8') + '---\n' : ''}`)
  if (args[0] === 'repo') console.log('true')
  process.exit(0)
}
EOF
  rw() { (cd "$rl/proj" && CLAUDE_CONFIG_DIR="$rl/cfg" CLAUDE_PLUGIN_DATA="$rl/data" HOME="$rl/home" STUB_LOG="$rl/gh.log" LEAN_GH="$(node -p 'process.execPath')" \
    NODE_OPTIONS="--require \"$rlw/gh-stub.cjs\"" GIT_COMMITTER_NAME=t GIT_COMMITTER_EMAIL=t@t lg release "$@" 2>&1); }
  out=$(rw a --version 1.1.0 --go github-release)
  echo "$out" | grep -q '^release: stopped before step 4/5, push (production, outward): it will git push origin HEAD, then git push origin v1.1.0\.$' && echo "$out" | grep -q '^Ask the owner. On a yes: lean-gate release a --version 1.1.0 --go push$' \
    && [ ! -s "$rl/gh.log" ] && ! git -C "$rl/remote.git" rev-parse -q --verify refs/tags/v1.1.0 > /dev/null && git -C "$rl/proj" rev-parse -q --verify refs/tags/v1.1.0 > /dev/null \
    || { echo "FAIL release walk with a --go for a later step: $out"; fail=1; }
  out=$(rw a --version 1.1.0 --go push)
  echo "$out" | grep -q '^== step 4/5: push$' && echo "$out" | grep -q '^release: stopped before step 5/5, github-release (production, outward)' && [ ! -s "$rl/gh.log" ] \
    && git -C "$rl/remote.git" rev-parse -q --verify refs/tags/v1.1.0 > /dev/null || { echo "FAIL release --go push: $out"; fail=1; }
  out=$(rw a --version 1.1.0 --go github-release)
  echo "$out" | grep -q "^== step 4/5: push (done in an earlier walk after the owner's yes, skipped)\$" && echo "$out" | grep -q '^== step 5/5: github-release$' && echo "$out" | grep -q '^release: a 1.1.0 done$' \
    && grep -q '^gh release create v1.1.0 --title v1.1.0 --notes-file <f>$' "$rl/gh.log" && grep -qx -- '- second' "$rl/gh.log" && ! grep -q -- '--prerelease' "$rl/gh.log" \
    || { echo "FAIL release --go github-release: $out $(cat "$rl/gh.log")"; fail=1; }
  out=$(rw a --version 1.1.0); [ "$(echo "$out" | grep -c 'done in an earlier walk')" = 2 ] && echo "$out" | grep -q '^release: a 1.1.0 done$' || { echo "FAIL release rerun after the yes: $out"; fail=1; }
  printf 'el.innerHTML = x;\n' > "$rl/proj/$(printf '\303\251').js"   # an untracked file with a letter beyond ASCII in its name is in the changed list too
  out=$(rw d --version 1.1.0); rc=$?
  [ "$rc" = 1 ] && echo "$out" | grep -q '^audit-security: 2 finding(s): record each in the findings file (fixed with its failing test, or skipped with a reason), then rerun with --ack audit-security$' \
    && echo "$out" | grep -q '^release: stopped at audit-security$' || { echo "FAIL release audit with a finding: rc $rc $out"; fail=1; }
  out=$(rw d --version 1.1.0 --ack audit-security); echo "$out" | grep -q '^release: d 1.1.0 done$' || { echo "FAIL release audit with --ack: $out"; fail=1; }
  # an audit that cannot run has no findings: that is not a pass
  out=$(WP_PERF_AUDIT_HOME="$rl/none" rw e --version 1.1.0); [ $? = 1 ] && echo "$out" | grep -q '^audit-perf: the audit did not run' || { echo "FAIL release passed an audit that did not run: $out"; fail=1; }
  cat > "$rl/cfg/lean-gate.json" <<EOF
{"release_commands":{"deploy":"echo \$LG_VERSION \$LG_TARGET > '$rlw/deployed.txt'"}}
EOF
  out=$(rw c --version 1.1.0)
  echo "$out" | grep -q "^release: stopped before step 3/3, deploy (production, outward): it will run release_commands.deploy: echo \\\$LG_VERSION \\\$LG_TARGET > '" && [ ! -e "$rl/deployed.txt" ] || { echo "FAIL release ran a custom step with no --go: $out"; fail=1; }
  out=$(rw c --version 1.1.0 --go deploy)
  [ "$(cat "$rl/deployed.txt" 2>/dev/null)" = "1.1.0 c" ] && echo "$out" | grep -q '^release: c 1.1.0 done$' || { echo "FAIL release custom step with --go: $out"; fail=1; }
  rw a --bogus | grep -qx 'lean-gate: release: unknown option --bogus' && rw a --version ../x | grep -qx 'lean-gate: release: ../x is not a release version (like 1.2.3 or 1.2.3-beta.1)' \
    && rw a --version | grep -qx 'lean-gate: release: --version needs a value' || { echo "FAIL release refused arguments"; fail=1; }
  return $fail
}

# 4.0 review fixes. D22: lean files never go inside a code repo, so a _lean/ that came with a clone is not the owner's, for the settings
# and rules (the gate's own check is in hooks/mod.test.tsx) and for the memory notes. The context nudge prints JSON whatever the folder is
# called. Fake folders and a fake Claude home under the selftest's temp folder; every command runs with a scratch HOME, USERPROFILE,
# CLAUDE_CONFIG_DIR and CLAUDE_PLUGIN_DATA, and no model. Returns 1 when a check fails.
selftest_review_fixes() {
  local tmp="$1" self="$2" fail=0 rf rw root out
  rf="$tmp/rfix"; root="$(cd "$(dirname "$self")/.." && pwd)"
  mkdir -p "$rf/home" "$rf/cfg" "$rf/data"
  rw=$(cd "$rf" && { pwd -W 2>/dev/null || pwd; })
  rfe() { HOME="$rw/home" USERPROFILE="$rw/home" CLAUDE_CONFIG_DIR="$rw/cfg" CLAUDE_PLUGIN_DATA="$rw/data" "$@"; }

  # A clone (a .git folder), a worktree (a .git file) and a subfolder of the clone, each with its own _lean/ that turns the gate off; the
  # owner's workspace with a repo in it, its _lean/ above the repo (mode warn) and the repo's own (mode off). The global file says block.
  printf '{"mode":"block"}\n' > "$rf/cfg/lean-gate.json"
  mkdir -p "$rf/clone/_lean/notes" "$rf/clone/sub" "$rf/wt/_lean" "$rf/ws/_lean/notes" "$rf/ws/repo/_lean/notes" "$rf/ws/repo/sub"
  git init -q "$rf/clone"; git init -q "$rf/ws/repo"; printf 'gitdir: ../elsewhere\n' > "$rf/wt/.git"
  for x in clone wt ws/repo; do printf -- '---\nmode: off\n---\n' > "$rf/$x/_lean/guardrails.md"; done
  printf -- '---\nmode: warn\n---\n' > "$rf/ws/_lean/guardrails.md"
  mode_in() { (cd "$1" && rfe node "$root/core/cli.mjs" rules show 2>&1 | head -n 1); }
  [ "$(mode_in "$rf/clone")" = "mode: block" ] && [ "$(mode_in "$rf/clone/sub")" = "mode: block" ] && [ "$(mode_in "$rf/wt")" = "mode: block" ] \
    || { echo "FAIL a clone's own _lean/guardrails.md was read as the owner's: $(mode_in "$rf/clone") $(mode_in "$rf/clone/sub") $(mode_in "$rf/wt")"; fail=1; }
  [ "$(mode_in "$rf/ws/repo")" = "mode: warn" ] && [ "$(mode_in "$rf/ws/repo/sub")" = "mode: warn" ] \
    || { echo "FAIL the workspace _lean/ above a repo was not read: $(mode_in "$rf/ws/repo") $(mode_in "$rf/ws/repo/sub")"; fail=1; }
  # The standing rules too (_lean/rules/global.md): the clone's file is not a layer, the workspace's (two rules) is, not the repo's (one).
  mkdir -p "$rf/clone/_lean/rules" "$rf/ws/_lean/rules" "$rf/ws/repo/_lean/rules"
  for x in clone ws/repo; do printf -- '- keep the notes short\n' > "$rf/$x/_lean/rules/global.md"; done
  printf -- '- keep the notes short\n- one idea to a note\n' > "$rf/ws/_lean/rules/global.md"
  rules_in() { (cd "$1" && rfe node "$root/core/cli.mjs" rules show 2>&1 | sed -n 's/^_lean:rules\/global.md ([a-z]*, [a-z]*): \([0-9]*\) rules$/\1/p'); }
  [ -z "$(rules_in "$rf/clone")" ] && [ -z "$(rules_in "$rf/clone/sub")" ] && [ "$(rules_in "$rf/ws/repo/sub")" = 2 ] \
    || { echo "FAIL the standing rules of a clone's _lean/ were read, or the workspace's were not: [$(rules_in "$rf/clone")] [$(rules_in "$rf/clone/sub")] [$(rules_in "$rf/ws/repo/sub")]"; fail=1; }
  # The memory notes: a note added in the clone goes to the Claude folder, never into the clone's _lean/notes; one added in the repo of
  # the workspace goes to the workspace's _lean/notes.
  mem_in() { (cd "$1" && rfe node "$root/core/cli.mjs" memory-cmd add "$2" --project rp > /dev/null 2>&1); }
  mem_in "$rf/clone/sub" "clone note"; mem_in "$rf/ws/repo/sub" "workspace note"
  grep -q 'clone note' "$rf/home/.claude/lean-gate/memory/rp/notes.md" 2>/dev/null && [ ! -e "$rf/clone/_lean/notes/rp" ] \
    && grep -q 'workspace note' "$rf/ws/_lean/notes/rp/notes.md" 2>/dev/null && [ ! -e "$rf/ws/repo/_lean/notes/rp" ] \
    || { echo "FAIL memory notes were written into a repo's own _lean/notes: $(cd "$rf" && find . -name notes.md -not -path '*/.git/*' | sort | tr '\n' ' ')"; fail=1; }

  # The context nudge puts the folder's name into JSON: a quote in it is escaped, a plain name prints as before. The folder need not
  # exist (the hook only reads the name), and a session gets one nudge per step, so each call has its own session id.
  printf '%s\n' '{"type":"assistant","message":{"usage":{"input_tokens":400000,"cache_creation_input_tokens":0,"cache_read_input_tokens":0}}}' > "$rf/t.jsonl"
  cc_out() { SELFTEST_CWD="$2" node -e 'process.stdout.write(JSON.stringify({ session_id: process.argv[1], transcript_path: process.argv[2], cwd: process.env.SELFTEST_CWD }))' "$1" "$rw/t.jsonl" | (cd "$rf" && rfe node "$root/scripts/context-check.mjs"); }
  out=$(cc_out q1 'C:\work\my"dir')
  printf '%s' "$out" | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const c=JSON.parse(s).hookSpecificOutput.additionalContext;process.exit(c.includes("title Resume my\"dir, and a brief")?0:1)})' \
    || { echo "FAIL the context nudge is not JSON for a folder with a quote in its name: $out"; fail=1; }
  out=$(cc_out q2 'C:\work\proj')
  printf '%s' "$out" | grep -q 'title Resume proj, and a brief of at most 120 words' && printf '%s' "$out" | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{JSON.parse(s)})' \
    || { echo "FAIL the context nudge for a plain folder name: $out"; fail=1; }
  return $fail
}

# 4.0 review fixes for the sandbox, shared data and the board card. 3: the brief file goes through the checks an @file path gets (a secret is
# refused wherever it lies, a place outside the project and the temp folders is refused, a link is judged by where it leads). 6: shared data
# counts only for a registered project (an exact entry of lean-projects.json), on the desk, in the sandbox and on the card. 8: two delegate
# runs that end together get two cards, under a lock file beside the board that a run that died cannot hold for good. (Findings 2 and 12 are
# in core/runners.test.ts: the arguments of a claude run, and the key of the scan's models request.) Every command runs in a fake Claude
# folder: HOME, USERPROFILE, CLAUDE_CONFIG_DIR, CLAUDE_PLUGIN_DATA and every temp variable are scratch, and the helper is the stand-in of
# sw_world, so no model starts and no real config is read. Returns 1 when a check fails.
selftest_review_fix_sandbox() {
  local tmp="$1" self="$2" fail=0 p root w wb sb rc rcb x i pid pida pidb here to
  root="$(cd "$(dirname "$self")/.." && pwd)"; p="$tmp/rfsb"; w="$p/w"; wb="$p/wb"; mkdir -p "$p"
  sw_world "$w" jobs; sw_world "$wb" jobs
  mkdir -p "$w/home/.ssh" "$w/proj/docs/jobs/2026-12-18-x" "$w/proj/docs2" "$w/proj/.ssh" "$w/tmp/scratch" "$w/_lean/shared/alpha" "$w/_lean/shared/beta" "$wb/home" "$wb/proj" "$wb/barrier"
  git init -q "$w/proj"; git init -q "$wb/proj"
  # sf_run <world> <folder> <command...>: the command in <folder>, in that world's fake Claude folder, on a board of its own
  sf_run() { local d="$1" f="$2"; shift 2; (cd "$f" && export HOME="$d/home" USERPROFILE="$d/home" CLAUDE_CONFIG_DIR="$d/cfg" CLAUDE_PLUGIN_DATA="$d/data" TMPDIR="$d/tmp" TEMP="$d/tmp" TMP="$d/tmp" SW_LOG="$d/log" LEAN_BOARD="$f/BOARD.md" && "$@"); }
  # sf_sbx <brief> [project]: `scan sandbox` on a brief into a new folder: $sb is the folder, $rc the exit code, $p/err what it said
  sf_sbx() { sb=$(mktemp -d "$p/sb.XXXXXX"); sf_run "$w" "${2:-$w/proj}" node "$root/core/cli.mjs" scan sandbox "$1" "${2:-$w/proj}" "$sb" > "$p/out" 2> "$p/err"; rc=$?; }
  sf_held() { (cd "$1" && find . -type f | LC_ALL=C sort | tr '\n' ' '); }
  # sf_reg <folder>...: the registry of the fake Claude folder (an owner's file, written here in scratch): one entry per folder, as the platform writes its path
  sf_reg() { local o='' f; for f in "$@"; do o="$o${o:+,}{\"name\":\"p\",\"path\":\"$(cd "$f" && { pwd -W 2>/dev/null || pwd; })\"}"; done; printf '[%s]\n' "$o" > "$w/cfg/lean-projects.json"; }
  printf 'alpha\n' > "$w/proj/docs/a.md"; printf 'SECRET=1\n' > "$w/proj/.env"; printf 'PRIVATE\n' > "$w/proj/.ssh/note.txt"
  printf 'FAKE KEY\n' > "$w/home/.ssh/id_rsa"; printf 'SECRET=2\n' > "$w/tmp/scratch/.env"; printf 'FAKE KEY\n' > "$w/tmp/scratch/id_rsa"
  printf '%s\n' 'Do the task.' '@file docs/a.md' > "$w/proj/brief.md"
  cp "$w/proj/brief.md" "$w/tmp/scratch/brief.md"; cp "$w/proj/brief.md" "$w/proj/docs/jobs/2026-12-18-x/.brief.md"; cp "$w/proj/brief.md" "$w/proj/docs2/b.md"

  # 3: a brief in the project, a job's .brief.md and a scratch brief in the temp folder go: the brief and the file it names are copied
  for x in brief.md "$w/proj/docs/jobs/2026-12-18-x/.brief.md" "$w/tmp/scratch/brief.md"; do
    sf_sbx "$x"
    [ "$rc" = 0 ] && [ "$(sf_held "$sb")" = './brief.md ./docs/a.md ' ] && cmp -s "$sb/brief.md" "$w/proj/brief.md" || { echo "FAIL a brief that may go was refused ($x): rc $rc $(sf_held "$sb") $(cat "$p/err")"; fail=1; }
  done
  # 3: a secret as the brief goes nowhere, in the project, in a temp folder or in a home folder (a fake one): refused, and nothing of it is copied
  for x in .env "$w/tmp/scratch/.env" "$w/tmp/scratch/id_rsa" "$w/home/.ssh/id_rsa"; do
    sf_sbx "$x"
    [ "$rc" != 0 ] && grep -q '^refused' "$p/err" && [ -z "$(sf_held "$sb")" ] || { echo "FAIL the secret $x was taken as a brief: rc $rc $(sf_held "$sb") $(cat "$p/err")"; fail=1; }
  done
  # (the spellings Windows reads as the same file: a trailing dot, a stream; where there is no such file the brief is simply not found)
  for x in '.env.' '.env::$DATA' '.ENV'; do
    sf_sbx "$x"
    [ "$rc" != 0 ] && grep -q '^refused\|^no brief' "$p/err" && [ -z "$(sf_held "$sb")" ] || { echo "FAIL the spelling $x of a secret was taken as a brief: rc $rc $(sf_held "$sb") $(cat "$p/err")"; fail=1; }
  done
  # 3: a place outside the project, the temp folders and the scratchpad root is refused (the plugin's own LICENSE stands for one, unless the plugin lies in a temp folder here)
  here=$(cd "$root" && { pwd -W 2>/dev/null || pwd; })
  case "$here" in
    [A-Za-z]:/Claude\ Sessions/.claude-tmp/*|"$(cd "$w/tmp" && { pwd -W 2>/dev/null || pwd; })"/*) echo "note: the plugin lies in a temp folder here; the check of a brief outside the project was skipped" ;;
    *) sf_sbx "$root/LICENSE"; [ "$rc" != 0 ] && grep -q '^refused' "$p/err" && [ -z "$(sf_held "$sb")" ] || { echo "FAIL a brief outside the project and the temp folders was taken: rc $rc $(sf_held "$sb") $(cat "$p/err")"; fail=1; } ;;
  esac
  # 3: a link inside the project is judged by where it leads: to a place inside the project it goes, to a secret place it does not
  if node -e "const f = require('fs'); f.symlinkSync(process.argv[1], process.argv[2], 'junction'); f.symlinkSync(process.argv[3], process.argv[4], 'junction')" "$w/proj/.ssh" "$w/proj/view" "$w/proj/docs2" "$w/proj/alias" 2> /dev/null; then
    sf_sbx alias/b.md
    [ "$rc" = 0 ] && [ "$(sf_held "$sb")" = './brief.md ./docs/a.md ' ] || { echo "FAIL a brief reached through a link inside the project was refused: rc $rc $(sf_held "$sb") $(cat "$p/err")"; fail=1; }
    sf_sbx view/note.txt
    [ "$rc" != 0 ] && grep -q '^refused' "$p/err" && [ -z "$(sf_held "$sb")" ] || { echo "FAIL a link to a secret place was taken as a brief: rc $rc $(sf_held "$sb") $(cat "$p/err")"; fail=1; }
  else echo "note: no link could be made here; the link checks of the brief were skipped"; fi
  # 3: the whole run: a secret as the brief never reaches a helper (exit 3, the stand-in is never started, no answer file, no sandbox left)
  : > "$w/log"; rm -f "$w/proj/BOARD.md" "$w/proj/o.md"
  sf_run "$w" "$w/proj" node "$root/core/cli.mjs" delegate run .env o.md read ollama/qwen3:8b > "$p/out" 2> "$p/err"; rc=$?
  [ "$rc" = 3 ] && grep -q '^refused' "$p/err" && [ ! -s "$w/log" ] && [ ! -e "$w/proj/o.md" ] && [ -z "$(ls "$w/tmp" | grep 'lean-gate-run')" ] || { echo "FAIL a secret brief reached a helper: rc $rc $(cat "$w/log" "$p/err")"; fail=1; }

  # 6: shared data counts only for a registered project. A registered project that lists the folder reads it ...
  printf 'prices\n' > "$w/_lean/shared/alpha/prices.md"; printf 'costs\n' > "$w/_lean/shared/beta/costs.md"; printf '%s\n' '---' 'shared: [alpha]' '---' '# project' > "$w/proj/AGENTS.md"
  printf '%s\n' 'x' '@file docs/a.md' '@file _lean/shared/alpha/prices.md' > "$w/proj/shared.md"
  sf_reg "$w/proj"; sf_sbx shared.md
  [ "$rc" = 0 ] && [ "$(sf_held "$sb")" = './_lean/shared/alpha/prices.md ./brief.md ./docs/a.md ' ] && ! grep -q 'registered' "$p/err" || { echo "FAIL a registered project did not get the shared folder it lists: rc $rc $(sf_held "$sb") $(cat "$p/err")"; fail=1; }
  # ... also when the registry spells its folder in upper case with a trailing slash, or with backslashes
  x=$(cd "$w/proj" && { pwd -W 2>/dev/null || pwd; })
  printf '[{"name":"p","path":"%s/"}]\n' "$(printf '%s' "$x" | tr 'a-z' 'A-Z')" > "$w/cfg/lean-projects.json"; sf_sbx shared.md; [ "$(sf_held "$sb")" = './_lean/shared/alpha/prices.md ./brief.md ./docs/a.md ' ] || { echo "FAIL an upper-case registry entry did not count: $(sf_held "$sb")"; fail=1; }
  printf '[{"name":"p","path":"%s"}]\n' "$(printf '%s' "$x" | sed 's|/|\\\\|g')" > "$w/cfg/lean-projects.json"; sf_sbx shared.md; [ "$(sf_held "$sb")" = './_lean/shared/alpha/prices.md ./brief.md ./docs/a.md ' ] || { echo "FAIL a registry entry with backslashes did not count: $(sf_held "$sb")"; fail=1; }
  # ... and the same project with the same files gets nothing, and is told why, when it is not registered: no registry, an entry for the folder above it,
  # for a folder beside it, or no real list (the exact folder must be an entry)
  mkdir -p "$w/proj2"
  for x in none parent sibling broken; do
    rm -f "$w/cfg/lean-projects.json"
    case "$x" in parent) sf_reg "$w" ;; sibling) sf_reg "$w/proj2" ;; broken) printf '{"path": ' > "$w/cfg/lean-projects.json" ;; esac
    sf_sbx shared.md
    [ "$rc" = 0 ] && [ "$(sf_held "$sb")" = './brief.md ./docs/a.md ' ] && grep -qx 'refused (shared data needs a registered project): _lean/shared/alpha/prices.md' "$p/err" || { echo "FAIL an unregistered project ($x) read shared data, or was not told why: rc $rc $(sf_held "$sb") $(cat "$p/err")"; fail=1; }
  done
  # 6: on the desk of a job: a registered project's job gets the shared file into its brief; an unregistered one fails with the reason, and the helper never starts
  sf_ctx() { { printf '%s\n' '---' "brief: ${1##*/}" 'project: proj' 'kind: read' 'status: draft' '---' '' "# ${1##*/}: test" '' '## Inputs' '- `docs/a.md`' '- `_lean/shared/alpha/prices.md`' '' '## Process' '1. Read it.' '' '## Outputs' '- `answer.md` in `output/`' '' '## Check' 'A person.'; } > "$1/CONTEXT.md"; }
  sf_reg "$w/proj"; x=$(sf_run "$w" "$w/proj" node "$root/core/cli.mjs" job new shared-reg --kind read); sf_ctx "$x"
  sf_run "$w" "$w/proj" node "$root/core/cli.mjs" job brief shared-reg > "$p/out" 2> "$p/err"; rc=$?
  [ "$rc" = 0 ] && [ "$(grep '^@file ' "$x/.brief.md" | tr '\n' ' ')" = '@file docs/a.md @file _lean/shared/alpha/prices.md ' ] || { echo "FAIL the desk of a registered project's job did not get its shared data: rc $rc $(cat "$p/err")"; fail=1; }
  rm -f "$w/cfg/lean-projects.json" "$w/proj/BOARD.md"; x=$(sf_run "$w" "$w/proj" node "$root/core/cli.mjs" job new shared-unreg --kind read); sf_ctx "$x"; : > "$w/log"
  sf_run "$w" "$w/proj" node "$root/core/cli.mjs" job run shared-unreg ollama/qwen3:8b > "$p/out" 2> "$p/err"; rc=$?
  [ "$rc" = 3 ] && sed -n 1p "$x/check.md" | grep -q 'shared data needs a registered project' && grep -qx 'status: failed' "$x/CONTEXT.md" && [ ! -e "$x/.brief.md" ] && [ ! -s "$w/log" ] || { echo "FAIL a job of an unregistered project got shared data, or was not told why: rc $rc $(cat "$x/check.md" "$p/err")"; fail=1; }
  # 6: the card says the list is not used when the project is not registered, and says nothing of it when it is
  x=$(sf_run "$w" "$w/proj" node "$root/core/cli.mjs" project status --path "$w/proj" 2>&1)
  echo "$x" | grep -qx 'shared: alpha (listed in AGENTS.md)' && echo "$x" | grep -qx '  not used: shared data needs a registered project (lean-gate project setup)' || { echo "FAIL the card of an unregistered project: $x"; fail=1; }
  sf_reg "$w/proj"; x=$(sf_run "$w" "$w/proj" node "$root/core/cli.mjs" project status --path "$w/proj" 2>&1)
  echo "$x" | grep -qx 'shared: alpha (listed in AGENTS.md)' && ! echo "$x" | grep -q 'not used' || { echo "FAIL the card of a registered project: $x"; fail=1; }

  # 8: the card id and its three lines are taken under a lock file beside the board. A fresh lock held by another writer holds the card back ...
  # (a run that waits for a lock that never goes is stopped after two minutes, so a broken lock fails the check and does not hang it)
  to=''; command -v timeout > /dev/null 2>&1 && to='timeout 120'
  rm -f "$w/cfg/lean-projects.json" "$w/proj/BOARD.md" "$w/proj/o.md"; : > "$w/log"; : > "$w/proj/BOARD.md.lock"
  sf_run "$w" "$w/proj" $to node "$root/core/cli.mjs" delegate run brief.md o.md read ollama/qwen3:8b > "$p/out" 2> "$p/err" & pid=$!
  for i in $(seq 1 150); do [ -s "$w/proj/o.md" ] && break; sleep 0.1; done
  sleep 2
  { [ ! -e "$w/proj/BOARD.md" ] || ! grep -q '| add | D' "$w/proj/BOARD.md"; } && kill -0 "$pid" 2> /dev/null || { echo "FAIL a card was made while another writer held the board lock"; fail=1; }
  # (the writer that held the lock makes its own card D1 meanwhile)
  printf -- '- 2026-12-18 10:00 | lead | add | D1 | made by the writer that held the lock\n' >> "$w/proj/BOARD.md"
  rm -f "$w/proj/BOARD.md.lock"; wait "$pid"; rc=$?
  # ... and gets its card once the lock is gone: numbered after what is on the board by then (D2), and no lock is left behind
  [ "$rc" = 0 ] && [ "$(grep -c '| add | D1 |' "$w/proj/BOARD.md")" = 1 ] && grep -q '| add | D2 |' "$w/proj/BOARD.md" && grep -q '| run | D2 | ' "$w/proj/BOARD.md" && [ ! -e "$w/proj/BOARD.md.lock" ] || { echo "FAIL the card was not made, or not numbered after the card made meanwhile, or the lock was left: rc $rc $(cat "$p/err" "$w/proj/BOARD.md")"; fail=1; }
  # 8: a lock a run left when it died (older than a minute) does not hold for good: it is taken over and removed
  rm -f "$w/proj/BOARD.md" "$w/proj/o.md"; : > "$w/proj/BOARD.md.lock"; touch -d '3 minutes ago' "$w/proj/BOARD.md.lock"
  sf_run "$w" "$w/proj" $to node "$root/core/cli.mjs" delegate run brief.md o.md read ollama/qwen3:8b > "$p/out" 2> "$p/err"; rc=$?
  [ "$rc" = 0 ] && grep -q '| add | D1 |' "$w/proj/BOARD.md" && [ ! -e "$w/proj/BOARD.md.lock" ] || { echo "FAIL a stale board lock was not taken over: rc $rc $(cat "$p/err")"; fail=1; }
  # 8: two runs started together (the stand-in of this world waits until both have started, so both answer at once) get two different cards
  printf '%s\n' 'Do the task.' > "$wb/proj/brief.md"
  cat > "$wb/barrier.mjs" <<'BARRIER'
import { mkdirSync, readdirSync, writeFileSync } from 'node:fs'
const dir = process.argv[2]
mkdirSync(dir, { recursive: true })
writeFileSync(`${dir}/${process.pid}`, '')
for (let n = 0; readdirSync(dir).length < 2 && n < 3000; n++) await new Promise(done => setTimeout(done, 10))
process.stdout.write('the answer\n')
BARRIER
  node -e "require('fs').writeFileSync(process.argv[1], JSON.stringify({ ollama: { command: process.execPath, run: [process.argv[2], process.argv[3]], input: 'inline', output: 'text' } }))" "$wb/cfg/lean-gate/runners.json" "$wb/barrier.mjs" "$wb/barrier"
  x=0
  for i in 1 2 3; do
    rm -f "$wb/proj/BOARD.md" "$wb/proj/o1.md" "$wb/proj/o2.md" "$wb/barrier"/*
    sf_run "$wb" "$wb/proj" $to node "$root/core/cli.mjs" delegate run brief.md o1.md read ollama/qwen3:8b > "$p/a.out" 2>&1 & pida=$!
    sf_run "$wb" "$wb/proj" $to node "$root/core/cli.mjs" delegate run brief.md o2.md read ollama/qwen3:8b > "$p/b.out" 2>&1 & pidb=$!
    wait "$pida"; rc=$?; wait "$pidb"; rcb=$?; [ "$rc" = 0 ] && [ "$rcb" = 0 ] || x=1
    [ "$(grep -c '| add | D' "$wb/proj/BOARD.md")" = 2 ] && [ "$(grep '| add | D' "$wb/proj/BOARD.md" | cut -d'|' -f4 | sort -u | wc -l | tr -d ' ')" = 2 ] && [ "$(grep -c '| run | D' "$wb/proj/BOARD.md")" = 2 ] || x=1
    [ "$x" = 0 ] || { echo "FAIL two runs at once shared a board card (try $i): $(cat "$wb/proj/BOARD.md" | grep -v '^#\|^>\|^$')"; fail=1; break; }
  done
  return $fail
}

# 4.0 review fix: D22 for `_templates/`. A `_templates/` that came with a clone (its folder, or a folder above it, holds .git: a folder, or
# a file as a worktree has) is the repo's own, so `template list`, `template new` and `job new` never offer or use it, while the
# workspace's above the repo still counts, with a `_lean/` there or not (the TEST copy has none). Fake folders and a fake Claude home under
# the selftest's temp folder; every command runs with a scratch HOME, USERPROFILE, CLAUDE_CONFIG_DIR and CLAUDE_PLUGIN_DATA, and no model.
# Returns 1 when a check fails.
selftest_review_fix_templates() {
  local tmp="$1" self="$2" fail=0 rt rw root out rc j x
  rt="$tmp/rftpl"; root="$(cd "$(dirname "$self")/.." && pwd)"
  mkdir -p "$rt/home" "$rt/cfg" "$rt/data"
  rw=$(cd "$rt" && { pwd -W 2>/dev/null || pwd; })
  rfe() { HOME="$rw/home" USERPROFILE="$rw/home" CLAUDE_CONFIG_DIR="$rw/cfg" CLAUDE_PLUGIN_DATA="$rw/data" "$@"; }
  # tpl <folder> <name> <whose>: a usable template in <folder>/_templates, whose AGENTS.md says whose it is
  tpl() { mkdir -p "$1/_templates/$2"; printf -- '---\ntype: %s\nversion: 1.0\n---\n' "$2" > "$1/_templates/$2/TEMPLATE.md"; printf -- '---\ntype: project\n---\n# %s\n' "$3" > "$1/_templates/$2/AGENTS.md"; }
  # brief <folder> <whose>: the brief template `job new` copies, with whose it is in a comment
  brief() { mkdir -p "$1/_templates/brief"; printf '%s\n' '---' 'brief: <NNN-short-name>' 'project: <Project>' 'status: draft' '---' '' "<!-- $2 -->" '## Inputs' '- `<exact path>`' '' '## Process' 'x' '' '## Outputs' 'x' '' '## Check' 'x' > "$1/_templates/brief/CONTEXT.md"; }
  # rt_run <folder> <lean-gate arguments...>: the command in <folder>, in the fake Claude folder, stderr with stdout
  rt_run() { local d="$1"; shift; (cd "$d" && rfe node "$root/core/cli.mjs" "$@" 2>&1); }
  # The workspace with no _lean/ (as the TEST copy is) holding a clone (and a folder below it), a worktree and a plain folder; a workspace
  # with a _lean/ holding a clone; and a clone with no workspace above it. Every clone has its own templates and brief template.
  mkdir -p "$rt/wsA/clone/sub" "$rt/wsA/wt" "$rt/wsA/plain" "$rt/wsB/_lean" "$rt/wsB/clone" "$rt/lone/clone"
  git init -q "$rt/wsA/clone"; git init -q "$rt/wsB/clone"; git init -q "$rt/lone/clone"; printf 'gitdir: ../elsewhere\n' > "$rt/wsA/wt/.git"
  tpl "$rt/wsA" ws-t "WORKSPACE TEMPLATE"; brief "$rt/wsA" "WORKSPACE BRIEF"; tpl "$rt/wsB" ws-t "WORKSPACE TEMPLATE"; brief "$rt/wsB" "WORKSPACE BRIEF"
  for x in wsA/clone wsA/wt wsB/clone lone/clone; do tpl "$rt/$x" evil "CLONE TEMPLATE"; brief "$rt/$x" "CLONE BRIEF"; done
  tpl "$rt/wsA/clone/sub" evil2 "CLONE SUBFOLDER TEMPLATE"; tpl "$rt/wsA/plain" plain-t "PLAIN TEMPLATE"

  # list: from the clone, a folder below it, a worktree and a clone in a workspace with a _lean/, the workspace's template is offered and the clone's are not
  for x in wsA/clone wsA/clone/sub wsA/wt wsB/clone; do
    out=$(rt_run "$rt/$x" template list)
    echo "$out" | grep -qx '  ws-t 1.0' && ! echo "$out" | grep -q 'evil' || { echo "FAIL template list in $x offered a clone's own _templates/, or not the workspace's: $out"; fail=1; }
  done
  # a clone with no workspace above it has no templates at all; the workspace's own folder and a plain folder (no repo) list theirs
  out=$(rt_run "$rt/lone/clone" template list)
  echo "$out" | grep -q '^no templates' || { echo "FAIL template list offered a clone's own _templates/ with no workspace above it: $out"; fail=1; }
  out=$(rt_run "$rt/wsA" template list); echo "$out" | grep -qx '  ws-t 1.0' || { echo "FAIL the workspace's own _templates/ was not listed: $out"; fail=1; }
  out=$(rt_run "$rt/wsA/plain" template list); echo "$out" | grep -qx '  plain-t 1.0' || { echo "FAIL the _templates/ of a folder that is no repo was not listed: $out"; fail=1; }
  # new: a clone's template is not found, from where the command runs or for a folder inside the clone; the workspace's is used
  out=$(rt_run "$rt/wsA/clone" template new evil "$rt/wsA/n1"); rc=$?
  [ "$rc" != 0 ] && echo "$out" | grep -q 'no template named evil' && [ ! -e "$rt/wsA/n1" ] || { echo "FAIL template new used a clone's own template: rc $rc $out"; fail=1; }
  out=$(rt_run "$rt/wsA" template new evil "$rt/wsA/clone/n2"); rc=$?
  [ "$rc" != 0 ] && [ ! -e "$rt/wsA/clone/n2" ] || { echo "FAIL template new used a clone's own template for a folder inside the clone: rc $rc $out"; fail=1; }
  out=$(rt_run "$rt/wsA/clone" template new ws-t "$rt/wsA/clone/n3"); rc=$?
  [ "$rc" = 0 ] && grep -q 'WORKSPACE TEMPLATE' "$rt/wsA/clone/n3/AGENTS.md" 2>/dev/null || { echo "FAIL template new did not use the workspace's template inside a clone: rc $rc $out"; fail=1; }
  # job new: the brief template is the workspace's, never the clone's; with none above the clone, the built-in one
  for x in wsA/clone wsB/clone; do
    j=$(rt_run "$rt/$x" job new fix)
    grep -q 'WORKSPACE BRIEF' "$j/CONTEXT.md" 2>/dev/null && ! grep -q 'CLONE BRIEF' "$j/CONTEXT.md" 2>/dev/null || { echo "FAIL job new in $x did not use the workspace's brief template: $j"; fail=1; }
  done
  j=$(rt_run "$rt/lone/clone" job new fix)
  [ -f "$j/CONTEXT.md" ] && ! grep -q 'CLONE BRIEF' "$j/CONTEXT.md" && grep -q '^## Inputs' "$j/CONTEXT.md" || { echo "FAIL job new used a clone's own brief template: $j"; fail=1; }
  return $fail
}

# 5.0 E2: no rule file or pack that ships blocks outside the ten hard stops.
selftest_shipped_levels() {
  local root out
  root="$(cd "$(dirname "$2")/.." && pwd)"
  out=$(selftest_js "$root/core/dist/rules.js" '
    const fs = await import("node:fs")
    const ten = new Set(Object.entries(m.DEFAULT_LEVELS).filter(([, level]) => level === "block").map(([id]) => id))
    if (ten.size !== 10) console.log(`hard stops by default: ${ten.size}`)
    for (const dir of ["rules", "packs"]) for (const f of fs.readdirSync(`${process.argv[2]}/${dir}`).filter(n => n.endsWith(".md")))
      for (const r of m.parseLayer(fs.readFileSync(`${process.argv[2]}/${dir}/${f}`, "utf8"), f, "pack").rules)
        if (r.gate !== undefined && (r.level === "block" || r.hard) && !ten.has(r.gate)) console.log(`${dir}/${f}: ${r.gate}`)
  ' "$(cd "$root" && { pwd -W 2>/dev/null || pwd; })" 2>&1)
  [ -z "$out" ] || { echo "FAIL a shipped rule file or pack blocks outside the ten hard stops: $out"; return 1; }
}

# 5.0 E7: each kind of setting still takes effect once move-to-vault has put it into _lean/ (and PROJECTS.md, RULES.md). Scratch
# home and vault under the selftest's temp folder. Returns 1 when a check fails.
selftest_moved_keys() {
  local tmp="$1" self="$2" fail=0 root rootw core mk w c out rc
  root="$(cd "$(dirname "$self")/.." && pwd)"; rootw=$(cd "$root" && { pwd -W 2>/dev/null || pwd; }); core="$root/core"
  mk="$tmp/moved"; mkdir -p "$mk/home/.claude/lean-gate/rules" "$mk/vault/app" "$mk/vault/lib" "$mk/vault/plain" "$mk/data"
  w=$(cd "$mk" && { pwd -W 2>/dev/null || pwd; }); c="$w/home/.claude"
  printf '%s\n' '{"mode":"block","default_mode":"Lean","max_agents":7,"opencode_go":"opencode-go/selftest-model","scope":"everywhere","context_limit":5000,"phpcs_standard":"WordPress-Extra","review_mode":"main","helpers":{"guard_hints":false}}' > "$c/lean-gate.json"
  printf '[{"name":"lib","path":"%s/vault/lib"}]\n' "$w" > "$c/lean-projects.json"
  printf -- '- Update the changelog before a tag [gate: changelog-before-tag, off]\n' > "$c/lean-gate/rules/workspace.md"
  printf '{"version":"2.0.0"}\n' > "$mk/vault/lib/package.json"
  printf '## Release\n\nrequires: lib >= 1.0\n\ntarget app: checks\n' > "$mk/vault/app/AGENTS.md"
  # runs the words after $1 in that folder of the vault, with the scratch home
  mkrun() { local dir="$1"; shift; (cd "$mk/vault/$dir" && HOME="$w/home" USERPROFILE="$w/home" CLAUDE_CONFIG_DIR="$c" CLAUDE_PLUGIN_DATA="$w/data" "$@" 2>&1); }
  mkc() { mkrun app node "$core/cli.mjs" "$@"; }
  out=$(mkc move-to-vault --path "$w/vault" --apply) || { echo "FAIL moving the settings keys: $out"; fail=1; }
  out=$(cat "$c/lean-gate.json")
  printf '%s' "$out" | grep -qE '"(mode|default_mode|max_agents|opencode_go|scope|context_limit|phpcs_standard|review_mode|helpers)"' && { echo "FAIL a moved key stayed in lean-gate.json: $out"; fail=1; }
  out="$(mkc settings get default_mode) $(mkc settings get max_agents) $(mkc settings get mode)"
  [ "$out" = 'Lean 7 block' ] || { echo "FAIL careful.md, who-does-what.md or guardrails.md after the move: $out"; fail=1; }
  out=$(mkc delegate config); printf '%s\n' "$out" | grep -q '^OpenCode Go: opencode-go/selftest-model ' || { echo "FAIL opencode_go after the move: $out"; fail=1; }
  out=$(mkrun app selftest_js "$core/phpcs-cli.mjs" 'process.stdout.write(m.standard())'); [ "$out" = WordPress-Extra ] || { echo "FAIL phpcs_standard after the move: $out"; fail=1; }
  out=$(mkc release review-plan); printf '%s\n' "$out" | grep -qx 'review mode: main' || { echo "FAIL review_mode after the move: $out"; fail=1; }
  out=$(mkc release requires app); rc=$?
  [ "$rc" = 0 ] && ! printf '%s' "$out" | grep -q 'unknown lib' || { echo "FAIL the project list after the move ($rc): $out"; fail=1; }
  out=$(mkc rules show); printf '%s\n' "$out" | grep -qx 'changelog-before-tag: off' || { echo "FAIL the standing rules after the move: $out"; fail=1; }
  out=$(mkrun app selftest_js "$root/scripts/gate-on.mjs" 'process.stdout.write(`${m.gateOn("guard_hints")} ${m.gateOn("startup_notes")}`)')
  [ "$out" = 'false true' ] || { echo "FAIL helpers after the move: $out"; fail=1; }
  printf '%s\n' '{"type":"assistant","message":{"usage":{"input_tokens":400000,"cache_creation_input_tokens":0,"cache_read_input_tokens":0}}}' > "$mk/t.jsonl"
  out=$(printf '{"session_id":"mk1","transcript_path":"%s/t.jsonl","cwd":"%s/vault/app"}' "$w" "$w" | mkrun app node "$root/scripts/context-check.mjs")
  printf '%s' "$out" | grep -q '(limit 5000)' || { echo "FAIL context_limit after the move: $out"; fail=1; }
  out=$(printf '{"source":"startup"}' | CLAUDE_PLUGIN_ROOT="$rootw" TMPDIR="$w" mkrun plain node "$root/scripts/session-start.mjs")
  printf '%s\n' "$out" | grep -qx '\[lean-gate skill loaded at session start\]' || { echo "FAIL scope after the move: $out"; fail=1; }
  out=$(mkc settings check) && printf '%s\n' "$out" | grep -q 'no problems$' || { echo "FAIL settings check after the move: $out"; fail=1; }
  mkc settings set default_mode Balanced > /dev/null
  grep -qx 'default_mode: Balanced' "$mk/vault/_lean/careful.md" && ! grep -q default_mode "$c/lean-gate.json" || { echo "FAIL a settings write did not go into careful.md"; fail=1; }
  printf -- '---\nmax_agents: many\n---\n' > "$mk/vault/_lean/who-does-what.md"
  out=$(mkc settings check) && { echo "FAIL settings check passed a bad line: $out"; fail=1; }
  printf '%s\n' "$out" | grep -q 'who-does-what.md:2:' && [ "$(mkc settings get max_agents)" = 7 ] || { echo "FAIL a bad line in who-does-what.md: $out, max_agents $(mkc settings get max_agents)"; fail=1; }
  return $fail
}

# 5.0 E15: ponytail.level and grill.when from _lean/ reach the ponytail hook and the session start. Returns 1 when a check fails.
selftest_ponytail_grill() {
  local tmp="$1" self="$2" fail=0 root rootw pg w c out
  root="$(cd "$(dirname "$self")/.." && pwd)"; rootw=$(cd "$root" && { pwd -W 2>/dev/null || pwd; })
  pg="$tmp/pg"; mkdir -p "$pg/home/.claude" "$pg/vault/_lean" "$pg/vault/app" "$pg/data"
  w=$(cd "$pg" && { pwd -W 2>/dev/null || pwd; }); c="$w/home/.claude"
  pgrun() { (cd "$pg/vault/app" && HOME="$w/home" USERPROFILE="$w/home" CLAUDE_CONFIG_DIR="$c" CLAUDE_PLUGIN_DATA="$w/data" "$@" 2>&1); }
  # the ponytail hook: $1 is start, prompt or agent; $2 the prompt
  pt() { printf '{"session_id":"pg1","cwd":"%s/vault/app","prompt":"%s"}' "$w" "${2:-}" | pgrun node "$root/scripts/ponytail.mjs" "$1"; }
  level() { printf -- '---\nponytail.level: %s\n---\n' "$1" > "$pg/vault/_lean/general.md"; rm -rf "$c/lean-gate/ponytail"; }
  level lite
  out=$(pt start); printf '%s\n' "$out" | grep -qx 'PONYTAIL (lean-gate), level lite for this session.' || { echo "FAIL ponytail start at lite: $out"; fail=1; }
  out=$(pt prompt '/ponytail ultra'); [ "$out" = 'PONYTAIL level ultra for this session.' ] || { echo "FAIL /ponytail ultra: $out"; fail=1; }
  out=$(pt agent); printf '%s' "$out" | grep -q '"additionalContext":"PONYTAIL (lean-gate), level ultra' || { echo "FAIL a subagent at the picked level: $out"; fail=1; }
  out=$(pt prompt 'stop ponytail'); printf '%s' "$out" | grep -q '^PONYTAIL is off for this session' && [ -z "$(pt agent)" ] || { echo "FAIL stop ponytail: $out"; fail=1; }
  level off
  [ -z "$(pt start)" ] && [ "$(cat "$c/lean-gate/ponytail/pg1")" = off ] || { echo "FAIL ponytail.level off"; fail=1; }
  level full
  printf '{"enabledPlugins":{"ponytail@ponytail":true}}\n' > "$c/settings.json"
  out=$(pt start); [ -z "$out" ] || { echo "FAIL the ponytail hook spoke beside the separate plugin: $out"; fail=1; }
  rm -f "$c/settings.json"
  printf -- '---\ngrill.when: plans\ngrill.docs: false\n---\n' > "$pg/vault/_lean/general.md"
  out=$(printf '{"source":"startup"}' | CLAUDE_PLUGIN_ROOT="$rootw" TMPDIR="$w" pgrun node "$root/scripts/session-start.mjs")
  printf '%s\n' "$out" | grep -qx 'lean-gate grilling (grill.when plans): grill before every plan (/lean-gate:grill). Keep the answers in the chat.' || { echo "FAIL the grill line: $out"; fail=1; }
  return $fail
}

# 5.0: lean-gate opens nothing in a folder named Credentials, any case, any depth; only the secret check reads what git holds there.
# A preload notes every file Node opens or folder it lists there; what git, grep, find and Python read is judged by what gets
# printed (the marker ZZ, or the folder's name). Returns 1 when a check fails.
selftest_credentials() {
  local tmp="$1" self="$2" fail=0 root w cv out rc
  root="$(cd "$(dirname "$self")/.." && pwd)"
  # its own _lean, so that no command takes a folder above the temp folder for the vault
  mkdir -p "$tmp/cr/home/.claude" "$tmp/cr/data" "$tmp/cr/vault/_lean" "$tmp/cr/vault/Credentials" "$tmp/cr/vault/app/sub/CREDENTIALS"
  w=$(cd "$tmp/cr" && { pwd -W 2>/dev/null || pwd; }); cv="$tmp/cr/vault"
  cat > "$tmp/cr/trace.cjs" <<'EOF'
// Notes every file or folder this process opens or lists inside a Credentials folder.
const fs = require('node:fs')
const { syncBuiltinESMExports } = require('node:module')
const note = fs.appendFileSync
// A look for a file that is not there opens nothing.
const seen = p => { if (/(^|[\\/])credentials([\\/]|$)/i.test(String(p)) && fs.existsSync(p)) note(process.env.LG_TRACE, `${p}\n`) }
for (const [on, names] of [[fs, ['openSync', 'open', 'readFileSync', 'readFile', 'readdirSync', 'readdir', 'opendirSync', 'copyFileSync', 'createReadStream']], [fs.promises, ['open', 'readFile', 'readdir', 'opendir', 'copyFile']]]) {
  for (const name of names) {
    const real = on[name]
    on[name] = function (p, ...rest) { seen(p); return real.call(this, p, ...rest) }
  }
}
syncBuiltinESMExports()
EOF
  # lean-gate from a folder of the scratch vault: $1 the folder, the rest the command
  cr() { local at="$1"; shift; (cd "$cv/$at" && HOME="$w/home" USERPROFILE="$w/home" CLAUDE_CONFIG_DIR="$w/home/.claude" CLAUDE_PLUGIN_DATA="$w/data" LG_TRACE="$w/trace.log" NODE_OPTIONS="--require \"$w/trace.cjs\"" bash "$self" "$@" 2>&1); }
  # quiet <what> <command...>: it may not print the marker or anything inside a Credentials folder
  quiet() { local what="$1"; shift; out=$(cr "$@"); printf '%s\n' "$out" | grep -qiE 'ZZ|credentials/' && { echo "FAIL $what read a Credentials folder: $out"; fail=1; }; }
  printf '<!-- needs-input -->\n# ZZ title\n[gone](ZZgone.md)\n' > "$cv/Credentials/keys.md"
  printf '{"require":{"woocommerce/x":"1"}}\n' > "$cv/Credentials/composer.json"
  printf '<!-- needs-input -->\n# Waiting note\n' > "$cv/app/notes.md"
  cp "$cv/Credentials/composer.json" "$cv/app/composer.json"
  printf "<?php echo \$_GET['a']; // Plugin Name: cr\n" > "$cv/app/ok.php"
  { printf "<?php\nsession_start();\necho \$_GET['ZZ'];\nerror_log('ZZ');\n"; for rc in 1 2 3 4 5 6 7 8 9; do echo "// ZZ $rc"; done; } > "$cv/app/sub/CREDENTIALS/x.php"
  printf '# ZZ record\n' > "$cv/app/sub/CREDENTIALS/CONTEXT.md"
  printf 'Read these.\n@file Credentials/keys.md\n@file app/ok.php\n' > "$cv/brief.md"
  # the preload itself sees a read, so an empty note below means something
  LG_TRACE="$w/trace.log" NODE_OPTIONS="--require \"$w/trace.cjs\"" node -e "require('fs').readFileSync(process.argv[1])" "$w/vault/Credentials/keys.md"
  [ -s "$tmp/cr/trace.log" ] || { echo "FAIL the Credentials preload noted nothing"; fail=1; }
  : > "$tmp/cr/trace.log"

  quiet status . status; printf '%s\n' "$out" | grep -q 'app/notes.md: Waiting note' || { echo "FAIL status lost the waiting file: $out"; fail=1; }
  quiet map . map . 1; printf '%s\n' "$out" | grep -q 'app/ok.php' || { echo "FAIL map lost ok.php: $out"; fail=1; }
  quiet cost . cost .; printf '%s\n' "$out" | grep -q 'app/notes.md' || { echo "FAIL cost lost notes.md: $out"; fail=1; }
  quiet 'audit security' . audit security .; printf '%s\n' "$out" | grep -q '^app/ok.php:1:' || { echo "FAIL audit security lost ok.php: $out"; fail=1; }
  # a check that leaves a folder out names it
  printf '%s\n' "$out" | grep -qx 'not checked: 2 folders named credentials: Credentials, app/sub/CREDENTIALS' || { echo "FAIL audit security did not name the folders it left out: $out"; fail=1; }
  quiet 'audit waste' . audit waste .; printf '%s\n' "$out" | grep -q '^TOTAL' || { echo "FAIL audit waste did not run: $out"; fail=1; }
  quiet 'audit perf' . audit perf app; printf '%s\n' "$out" | grep -q '^SCAN:' && printf '%s\n' "$out" | grep -qx 'not checked: 1 folder named credentials: app/sub/CREDENTIALS' || { echo "FAIL audit perf did not run, or did not name the folder it left out: $out"; fail=1; }
  quiet 'audit wporg' . audit wporg app; printf '%s\n' "$out" | grep -q 'ok.php' && printf '%s\n' "$out" | grep -qx 'not checked: 1 folder named credentials: sub/CREDENTIALS' || { echo "FAIL audit wporg lost ok.php, or did not name the folder it left out: $out"; fail=1; }
  quiet 'move-to-vault' . move-to-vault
  out=$(cr . scan sandbox brief.md . sbox)
  printf '%s\n' "$out" | grep -q '^refused (secret or outside the project): Credentials/keys.md' && printf '%s\n' "$out" | grep -q '^sandbox: 1 files copied' && [ ! -e "$cv/sbox/Credentials" ] || { echo "FAIL the sandbox took a Credentials file: $out"; fail=1; }
  cr . icm links . > "$tmp/cr/icm.log"
  # without Python the ICM scripts read nothing
  grep -qE ' files, |Python 3 is not installed' "$tmp/cr/icm.log" || { echo "FAIL icm links did not run: $(cat "$tmp/cr/icm.log")"; fail=1; }
  grep -q 'ZZ' "$tmp/cr/icm.log" && { echo "FAIL icm links read a Credentials folder: $(cat "$tmp/cr/icm.log")"; fail=1; }
  cr . icm index app/sub > /dev/null; [ ! -f "$cv/app/sub/_index.md" ] || ! grep -q 'ZZ' "$cv/app/sub/_index.md" || { echo "FAIL icm index read a Credentials folder"; fail=1; }

  # a repo inside the vault: changed files, co-changed files and waivers leave the folder out
  (cd "$cv/app" && git init -q && git config core.autocrlf false && git add ok.php notes.md composer.json && git -c user.email=t@t -c user.name=t commit -qm a && git tag v1.0.0 \
    && printf '// lean-gate: al%s no-em-dashes a kept line of ok\n' low >> ok.php && printf '// lean-gate: al%s no-em-dashes ZZ kept line\n' low >> sub/CREDENTIALS/x.php \
    && git add ok.php sub/CREDENTIALS/x.php && git -c user.email=t@t -c user.name=t commit -qm b) || { echo "FAIL the scratch repo could not be made"; fail=1; }
  quiet 'rules waivers' app rules waivers; printf '%s\n' "$out" | grep -q 'ok.php:2 no-em-dashes' || { echo "FAIL rules waivers lost the ok.php waiver: $out"; fail=1; }
  out=$(cr app map predict ok.php); printf '%s\n' "$out" | grep -qE '^--- sub/CREDENTIALS|echo \$_GET\[.ZZ' && { echo "FAIL map predict outlined a Credentials file: $out"; fail=1; }
  printf '<?php (\n' > "$cv/app/sub/CREDENTIALS/y.php"
  out=$(cr app checks fast); [ "$out" = $'not checked: 1 folder named credentials: sub/CREDENTIALS\nchecks: nothing to check' ] || { echo "FAIL checks took a changed Credentials file, or did not name its folder: $out"; fail=1; }

  # git on Windows lists the files behind a junction as the project's own: they are not opened either. Elsewhere it is a link, one entry
  node -e "require('fs').symlinkSync(process.argv[1], process.argv[2], 'junction')" "$cv/Credentials" "$cv/app/linked"
  out=$(cr app checks fast); [ "$out" = $'not checked: 2 folders named credentials: linked, sub/CREDENTIALS\nchecks: nothing to check' ] || { [ "$(node -p process.platform)" != win32 ] && [ "$out" = $'not checked: 1 folder named credentials: sub/CREDENTIALS\nchecks: nothing to check' ]; } || { echo "FAIL checks opened a Credentials folder through a link: $out"; fail=1; }
  quiet 'phpcs through a link' app phpcs
  cr . icm links . | grep -q 'ZZ' && { echo "FAIL icm links read a Credentials folder through a link"; fail=1; }
  rm "$cv/app/linked"; [ -f "$cv/Credentials/keys.md" ] || { echo "FAIL the test took its Credentials folder away"; fail=1; }
  # a file that is itself called credentials is no such folder
  printf 'plain\n' > "$cv/app/credentials"; out=$(cr app audit security ok.php credentials); printf '%s\n' "$out" | grep -q '^SECURITY AUDIT:' || { echo "FAIL a file called credentials was refused: $out"; fail=1; }
  rm "$cv/app/credentials"

  # the git hooks read what a commit adds under a Credentials folder for keys only, and name the file and the kind, never the key
  local key; key="sk_live_$(printf 'a1B2%.0s' 1 2 3 4 5 6)"
  cg() { (cd "$cv/app" && HOME="$w/home" USERPROFILE="$w/home" CLAUDE_CONFIG_DIR="$w/home/.claude" CLAUDE_PLUGIN_DATA="$w/data" LG_TRACE="$w/trace.log" NODE_OPTIONS="--require \"$w/trace.cjs\"" git -c user.email=t@t -c user.name=t "$@" 2>&1); }
  refused() { [ "$1" != 0 ] && printf '%s\n' "$out" | grep -q '^lean-gate block no-secrets-outward: a Stripe live key at sub/CREDENTIALS/key.php:1' && ! printf '%s\n' "$out" | grep -q 'a1B2'; }
  git init -q --bare "$tmp/cr/remote.git"
  cr app hooks install > /dev/null
  out=$(cg push -q "$w/remote.git" HEAD:refs/heads/main) || { echo "FAIL the pre-push hook refused commits with no key: $out"; fail=1; }
  # the address of a remote says nothing about the repo: every rule still runs
  git init -q --bare "$cv/Credentials/remote.git"
  printf '// \342\200\224\n' >> "$cv/app/ok.php"; cg commit -qm dash --no-verify ok.php > /dev/null
  out=$(cg push -q "$w/vault/Credentials/remote.git" HEAD:refs/heads/main); printf '%s\n' "$out" | grep -q 'no-em-dashes: .* at ok.php:' || { echo "FAIL a push to a remote inside a Credentials folder was checked for keys only: $out"; fail=1; }
  printf "<?php \$k = '%s';\n" "$key" > "$cv/app/sub/CREDENTIALS/key.php"; cg add sub/CREDENTIALS/key.php > /dev/null
  out=$(cg commit -qm key); refused $? || { echo "FAIL the pre-commit hook let a key under Credentials pass, or showed it: $out"; fail=1; }
  # a diff tool or a text filter from the git settings does not hide the changed lines
  cg config diff.external 'echo tool'; cg config diff.x.textconv 'echo hidden'; printf '*.php diff=x\n' > "$cv/app/.git/info/attributes"
  out=$(cg commit -qm key); refused $? || { echo "FAIL a diff tool in the git settings hid a key from the pre-commit hook: $out"; fail=1; }
  cg config --unset diff.external; cg config --unset diff.x.textconv; rm "$cv/app/.git/info/attributes"
  # no key: the other rules stay out of the folder, and an encrypted credentials file passes
  printf "<?php echo \$_GET['a']; // \342\200\224\n" > "$cv/app/sub/CREDENTIALS/key.php"
  mkdir -p "$cv/app/config/credentials"; printf 'aGVsbG8gd29ybGQ=--c2VjcmV0--dGFn\n' > "$cv/app/config/credentials/x.yml.enc"
  cg add sub/CREDENTIALS/key.php config/credentials/x.yml.enc > /dev/null
  out=$(cg commit -qm nokey) && ! printf '%s\n' "$out" | grep -qE 'no-em-dashes|insecure-code|no-secrets' && printf '%s\n' "$out" | grep -q '^lean-gate: checked for keys only, under a Credentials folder: .*sub/CREDENTIALS/key.php' || { echo "FAIL the pre-commit hook judged Credentials files with no key: $out"; fail=1; }
  printf "<?php \$k = '%s';\n" "$key" > "$cv/app/sub/CREDENTIALS/key.php"; cg add sub/CREDENTIALS/key.php > /dev/null; cg commit -qm key --no-verify > /dev/null
  out=$(cg push -q "$w/remote.git" HEAD:refs/heads/main); refused $? || { echo "FAIL the pre-push hook let a key under Credentials pass, or showed it: $out"; fail=1; }
  # a repo that is itself inside a Credentials folder: its hooks still stop a key (and only that), and Node opens nothing there
  local cin="$cv/Credentials/repo"; mkdir -p "$cin"; git -C "$cin" init -q; git -C "$cin" config core.autocrlf false; git -C "$cin" config core.hooksPath "$w/vault/app/.git/hooks"
  printf '<?php // %s\n' "$(printf '\342\200\224')" > "$cin/a.php"; printf "<?php \$k = '%s';\n" "$key" > "$cin/k.php"
  ci() { (cd "$cin" && HOME="$w/home" USERPROFILE="$w/home" CLAUDE_CONFIG_DIR="$w/home/.claude" CLAUDE_PLUGIN_DATA="$w/data" LG_TRACE="$w/trace.log" NODE_OPTIONS="--require \"$w/trace.cjs\"" git -c user.email=t@t -c user.name=t "$@" 2>&1); }
  ci add a.php k.php > /dev/null
  out=$(ci commit -qm key); [ $? != 0 ] && printf '%s\n' "$out" | grep -q '^lean-gate block no-secrets-outward: a Stripe live key at k.php:1' && ! printf '%s\n' "$out" | grep -qE 'a1B2|no-em-dashes' || { echo "FAIL the pre-commit hook of a repo inside a Credentials folder let a key pass, or showed it: $out"; fail=1; }
  ci rm -q --cached k.php > /dev/null
  out=$(ci commit -qm nokey) || { echo "FAIL the pre-commit hook of a repo inside a Credentials folder refused a commit with no key: $out"; fail=1; }

  # a path or a folder inside one is refused, and nothing is rewritten
  for rc in 'map Credentials/keys.md' 'toc Credentials/keys.md --force' 'audit security Credentials'; do
    out=$(cr . $rc); [ $? = 1 ] && printf '%s\n' "$out" | grep -q 'where lean-gate opens nothing' && ! printf '%s\n' "$out" | grep -q 'ZZ' || { echo "FAIL $rc was not refused: $out"; fail=1; }
  done
  out=$(cr Credentials status); [ $? = 1 ] && printf '%s\n' "$out" | grep -q 'where lean-gate opens nothing' || { echo "FAIL status ran inside a Credentials folder: $out"; fail=1; }

  # the session start says nothing about what a Credentials folder holds (the same composer.json in app is read)
  start() { (cd "$cv/$1" && printf '{"source":"startup"}' | HOME="$w/home" USERPROFILE="$w/home" CLAUDE_CONFIG_DIR="$w/home/.claude" CLAUDE_PLUGIN_DATA="$w/data" TMPDIR="$w" LG_TRACE="$w/trace.log" NODE_OPTIONS="--require \"$w/trace.cjs\"" node "$root/scripts/session-start.mjs" 2>&1); }
  start app | grep -q 'WooCommerce code detected' || { echo "FAIL the session start missed the app's composer.json"; fail=1; }
  start Credentials | grep -q 'WooCommerce code detected' && { echo "FAIL the session start read a Credentials folder"; fail=1; }
  node -e "require('fs').symlinkSync(process.argv[1], process.argv[2], 'junction')" "$cv/Credentials" "$cv/held"
  # started by another program, as the app does: a shell would hand on the folder's real name
  HOME="$w/home" USERPROFILE="$w/home" CLAUDE_CONFIG_DIR="$w/home/.claude" CLAUDE_PLUGIN_DATA="$w/data" TMPDIR="$w" node -e "process.stdout.write(require('child_process').spawnSync(process.execPath, [process.argv[1]], { cwd: process.argv[2], input: '{\"source\":\"startup\"}' }).stdout)" "$root/scripts/session-start.mjs" "$w/vault/held" | grep -q 'WooCommerce code detected' && { echo "FAIL the session start read a Credentials folder through a link"; fail=1; }
  rm "$cv/held"

  [ ! -s "$tmp/cr/trace.log" ] || { echo "FAIL Node opened inside a Credentials folder: $(sort -u "$tmp/cr/trace.log")"; fail=1; }
  return $fail
}

# 5.0 E16: the scan asks Claude Code which models it has. A fake program answers in the ways a real one can; no scan runs.
selftest_claude_models() {
  local tmp="$1" self="$2" fail=0 root cm w out
  root="$(cd "$(dirname "$self")/.." && pwd)"
  cm="$tmp/cm"; mkdir -p "$cm/home"; w=$(cd "$cm" && { pwd -W 2>/dev/null || pwd; })
  cat > "$cm/fake-claude.js" <<'EOF'
// A stand-in for Claude Code: FAKE says how it answers.
const how = process.env.FAKE
let input = ''
process.stdin.on('data', chunk => { input += chunk })
process.stdin.on('end', () => {
  const request = JSON.parse(input.split('\n')[0])
  const reply = (subtype, extra) => process.stdout.write(`${JSON.stringify({ type: 'control_response', response: { subtype, request_id: request.request_id, ...extra } })}\n`)
  if (how === 'hang') setInterval(() => {}, 1000)
  if (how === 'error') reply('error', { error: 'not signed in' })
  if (how === 'old') reply('success', { response: { commands: [] } })
  if (how === 'list') reply('success', { response: { claude_code_version: '9.9.9', models: [{ value: 'default' }, { value: 'opus', displayName: 'Opus 9' }, { value: 'sonnet' }] } })
  if (how === 'silent') process.stderr.write('boom\n')
  if (how === 'env') reply('success', { response: { claude_code_version: process.env.ANTHROPIC_BASE_URL ?? 'clean', models: [{ value: 'opus' }] } })
})
EOF
  # $1 is how the fake answers; $2 the program (the fake unless given). Only the one that hangs waits a short time: a busy
  # machine can take over a second to start node.
  asked() {
    local wait=30000; [ "$1" != hang ] || wait=1500
    HOME="$w/home" USERPROFILE="$w/home" LEAN_CLAUDE="${2:-$w/fake-claude.js}" LEAN_CLAUDE_WAIT="$wait" FAKE="$1" ANTHROPIC_BASE_URL=http://127.0.0.1:9 \
      selftest_js "$root/core/scan-cli.mjs" 'console.log(JSON.stringify(await m.claudeCode(process.argv[2], process.argv[3])))' "$w/home" "$w/home/lean-gate"
  }
  out=$(asked list); printf '%s' "$out" | grep -q '"version":"9.9.9".*"claude/opus","name":"Opus 9".*"claude/sonnet"' && ! printf '%s' "$out" | grep -q 'claude/default' || { echo "FAIL Claude Code's model list: $out"; fail=1; }
  out=$(asked error); printf '%s' "$out" | grep -q 'Claude Code answered with an error: not signed in' || { echo "FAIL a Claude Code error: $out"; fail=1; }
  out=$(asked old); printf '%s' "$out" | grep -q 'this Claude Code lists no models' && printf '%s' "$out" | grep -q 'claude/haiku' || { echo "FAIL a Claude Code without a model list: $out"; fail=1; }
  out=$(asked hang); printf '%s' "$out" | grep -q 'did not answer within 2 s' || { echo "FAIL a Claude Code that does not answer: $out"; fail=1; }
  out=$(asked silent); printf '%s' "$out" | grep -q 'ended without an answer' || { echo "FAIL a Claude Code that ends without an answer: $out"; fail=1; }
  out=$(asked env); printf '%s' "$out" | grep -q '"version":"clean"' || { echo "FAIL the ask kept a parent session's backend: $out"; fail=1; }
  out=$(asked list "$w/no-such-claude"); printf '%s' "$out" | grep -q 'could not be started' || { echo "FAIL a missing Claude Code: $out"; fail=1; }
  return $fail
}

# 5.0 full review: the owner's files keep what they hold, and nothing leaves the machine that should not. Each check failed before its
# fix. Everything runs in a scratch home and Claude folder; no model starts. Returns 1 when a check fails.
selftest_owner_data() {
  local tmp="$1" self="$2" fail=0 root d w key rc out x
  root="$(cd "$(dirname "$self")/.." && pwd)"; d="$tmp/od"
  mkdir -p "$d/home/.claude/lean-gate/memory/proj" "$d/cfg/lean-gate" "$d/data" "$d/tmp" "$d/proj/docs"; git init -q "$d/proj"
  w=$(cd "$d" && { pwd -W 2>/dev/null || pwd; })
  key="ghp_$(printf 'a1B2%.0s' 1 2 3 4 5 6 7 8 9 10)"
  # od <folder> <command...>: lean-gate in that folder, with the scratch home, Claude folder and data folder
  od() { local at="$1"; shift; (cd "$at" && env HOME="$w/home" USERPROFILE="$w/home" CLAUDE_CONFIG_DIR="$w/cfg" CLAUDE_PLUGIN_DATA="$w/data" TMPDIR="$w/tmp" TEMP="$w/tmp" TMP="$w/tmp" PATH="${OD_PATH:-$PATH}" node "$root/core/cli.mjs" "$@"); }
  bad() { echo "FAIL $1"; fail=1; }

  # The sandbox judges what a file says, not only its name: a brief or a named file with a key in it never reaches a helper.
  printf 'clean\n' > "$d/proj/a.md"; printf 'token %s\n' "$key" > "$d/proj/b.md"
  printf '%s\n' 'Do the task.' '@file a.md' '@file b.md' > "$d/proj/brief.md"; printf 'Use %s.\n' "$key" > "$d/proj/brief2.md"
  out=$(od "$d/proj" scan sandbox brief.md "$w/proj" "$w/sb1" 2>&1)
  [ "$(cd "$d/sb1" && find . -type f | LC_ALL=C sort | tr '\n' ' ')" = './a.md ./brief.md ' ] && printf '%s' "$out" | grep -q '^refused (it holds what looks like a GitHub token): b.md' && ! printf '%s' "$out" | grep -q "$key" \
    || bad "a file with a key in it was copied for a helper: $(ls "$d/sb1") $out"
  out=$(od "$d/proj" scan sandbox brief2.md "$w/proj" "$w/sb2" 2>&1); rc=$?
  [ "$rc" = 1 ] && [ -z "$(ls "$d/sb2")" ] || bad "a brief with a key in it was copied for a helper: rc $rc $(ls "$d/sb2") $out"

  # A folder that allows local models only gets no Ollama cloud model, also from a machine file an older version wrote.
  cat > "$d/cfg/lean-gate/machine.json" <<'EOF'
{"scanned":"2026-12-18T00:00:00.000Z","signature":"x","found":[],"models":[{"id":"ollama/big:cloud","provider":"ollama","tier":"local","auth":"local"},{"id":"ollama/small:8b","provider":"ollama","tier":"local","auth":"local"}],"proposal":{},"approved":["ollama/big:cloud","ollama/small:8b"],"prefer":{},"trials":{"ollama/big:cloud":{"result":"pass","date":"2026-12-18"},"ollama/small:8b":{"result":"pass","date":"2026-12-18"}},"confirmedTools":[],"demoted":{}}
EOF
  out=$(od "$d/proj" scan chain read --local | tr '\t\n' ' ;'); [ "$out" = 'ollama ollama/small:8b;' ] || bad "a cloud model counts as local: $out"

  # A scan takes minutes: what the owner revoked meanwhile stays revoked. (The stand-in for Claude Code revokes it during the scan.)
  cat > "$d/revoke.mjs" <<'EOF'
import { readFileSync, writeFileSync } from 'node:fs'
const file = `${process.env.CLAUDE_CONFIG_DIR}/lean-gate/machine.json`
const machine = JSON.parse(readFileSync(file, 'utf8'))
machine.approved = ['ollama/small:8b']
writeFileSync(file, JSON.stringify(machine))
EOF
  (export LEAN_CLAUDE="$w/revoke.mjs" OD_PATH="$(dirname "$(command -v node)")"; od "$d/proj" scan) > "$d/out" 2>&1
  x=$(node -p 'JSON.parse(require("fs").readFileSync(process.argv[1], "utf8")).approved.join(" ")' "$w/cfg/lean-gate/machine.json")
  [ "$x" = 'ollama/small:8b' ] || bad "a scan brought back an approval that was revoked while it ran: $x $(cat "$d/out")"
  # A machine file that cannot be read as JSON is kept aside, not written over.
  printf '{"approved": ["ollama/small:8b"],,' > "$d/cfg/lean-gate/machine.json"
  (export LEAN_CLAUDE="$w/none.mjs" OD_PATH="$(dirname "$(command -v node)")"; od "$d/proj" scan) > "$d/out" 2>&1
  cat "$d/cfg/lean-gate/"machine.json.bad* 2>/dev/null | grep -q 'small:8b"\],,' || bad "a broken machine.json was written over: $(ls "$d/cfg/lean-gate")"

  # Settings that cannot be read do not open the way out: the folder's choice is unknown, so nothing goes to a helper.
  printf '{"default_mode": "Local",' > "$d/cfg/lean-gate.json"
  out=$(od "$d/proj" mode scope 2> "$d/err"); [ "$out" = off ] && [ -s "$d/err" ] || bad "a broken lean-gate.json lets work go outside: $out"
  printf '{"folder_modes": [{"path": "%s", "mode": "Locla"}]}' "$w/proj" > "$d/cfg/lean-gate.json"
  out=$(od "$d/proj" mode scope 2> /dev/null); [ "$out" = off ] || bad "a folder set to a mode that does not exist lets work go outside: $out"
  rm -f "$d/cfg/lean-gate.json"; out=$(od "$d/proj" mode scope); [ "$out" = on ] || bad "no settings at all is not the normal scope: $out"

  # The board: a line after one with no line end (the owner's edit) starts on its own line, so no card or verdict is lost.
  printf '# Board\n\n- 2026-01-01 10:00 | lead | add | D1 | first' > "$d/proj/BOARD.md"
  (export LEAN_BOARD="$w/proj/BOARD.md"; od "$d/proj" board-cmd add D2 second) > /dev/null
  [ "$(grep -c '^- 2.* | add | D' "$d/proj/BOARD.md")" = 2 ] || bad "a board line was glued to the one before: $(cat "$d/proj/BOARD.md")"

  # _lean/ settings: a change of one entry leaves a line lean-gate cannot read as it is, and one inside a bad list writes nothing.
  mkdir -p "$d/ws/_lean"; printf -- '---\nrules.tests-before-done: warn\n---\n' > "$d/ws/_lean/guardrails.md"
  printf -- '---\nfolder_modes:\n  - {"path": "C:/one", "mode": "Lean"}\n---\n' > "$d/ws/_lean/careful.md"
  od "$d/ws" settings check > /dev/null 2>&1
  printf -- '---\nrules.tests-before-done: blokc\n---\n' > "$d/ws/_lean/guardrails.md"
  od "$d/ws" settings set rules.no-haiku-coding off > "$d/out" 2>&1
  grep -qx 'rules.tests-before-done: blokc' "$d/ws/_lean/guardrails.md" && grep -q '^rules.no-haiku-coding: "\{0,1\}off' "$d/ws/_lean/guardrails.md" || bad "a settings change rewrote another line: $(cat "$d/ws/_lean/guardrails.md" "$d/out")"
  printf -- '---\nfolder_modes:\n  - {"path": "C:/two", "mode": "Lean"}\n  - {"path": "C:/three"}\n---\n' > "$d/ws/_lean/careful.md"; cp "$d/ws/_lean/careful.md" "$d/careful.was"
  od "$d/ws" mode use Lean --path "$w/ws/new" > "$d/out" 2>&1; rc=$?
  cmp -s "$d/ws/_lean/careful.md" "$d/careful.was" && [ "$rc" != 0 ] || bad "a list with a bad item was written over with older values: rc $rc $(cat "$d/ws/_lean/careful.md" "$d/out")"

  # Memory notes at session end: the plan keeps its CRLF line ends, and one that is not UTF-8 is left alone with the notes still there.
  printf '# Plan\r\n\r\nText\r\n' > "$d/proj/docs/PLAN.md"; printf -- '- 2026-12-01 [decision] Use SQLite\n' > "$d/home/.claude/lean-gate/memory/proj/notes.md"
  od "$d/proj" memory-cmd merge --apply > "$d/out" 2>&1
  grep -q 'Use SQLite' "$d/proj/docs/PLAN.md" && [ "$(tr -cd '\r' < "$d/proj/docs/PLAN.md" | wc -c)" = "$(tr -cd '\n' < "$d/proj/docs/PLAN.md" | wc -c)" ] && ! grep -q 'Use SQLite' "$d/home/.claude/lean-gate/memory/proj/notes.md" \
    || bad "a memory merge changed the plan's line ends: $(cat -A "$d/proj/docs/PLAN.md") $(cat "$d/out")"
  printf '# Plan \351\n' > "$d/proj/docs/PLAN.md"; cp "$d/proj/docs/PLAN.md" "$d/plan.was"; printf -- '- 2026-12-02 [decision] Keep bytes\n' > "$d/home/.claude/lean-gate/memory/proj/notes.md"
  od "$d/proj" memory-cmd merge --apply > "$d/out" 2>&1
  cmp -s "$d/proj/docs/PLAN.md" "$d/plan.was" && grep -q 'Keep bytes' "$d/home/.claude/lean-gate/memory/proj/notes.md" || bad "a memory merge rewrote a plan that is not UTF-8, or lost the note: $(cat "$d/out")"

  # The settings repo: a key in an older commit stops the push however long the history is.
  git init -q --bare "$d/remote.git"; od "$d/proj" sync init "$w/remote.git" > /dev/null 2>&1
  x="$d/cfg/lean-gate/settings-repo"; sr_commit() { git -C "$x" add -A 2> /dev/null && git -C "$x" -c user.name=t -c user.email=t@localhost commit -q -m "$1"; }
  printf 'k %s\n' "$key" > "$x/note.txt"; sr_commit one; rm "$x/note.txt"; head -c 3000000 /dev/zero | tr '\0' x | fold -w 100 > "$x/big.txt"; sr_commit two
  out=$(od "$d/proj" sync push 2>&1); printf '%s' "$out" | grep -q 'refused, a commit not published yet holds a GitHub token' || bad "a key in a long history is not seen before a push: $(printf '%s' "$out" | head -n 3)"
  # ... and settings that could not be applied are applied by the next pull, not forgotten.
  rm -rf "$x"; git init -q "$d/up"; printf '{"mode": "warn"}\n' > "$d/up/settings.json"
  up() { git -C "$d/up" add -A 2> /dev/null && git -C "$d/up" -c user.name=t -c user.email=t@localhost commit -q -m "$1"; }
  up one; od "$d/proj" sync init "$w/up" > /dev/null 2>&1; printf '{"mode": "block"}\n' > "$d/up/settings.json"; up two
  printf '{"mode": "warn",' > "$d/cfg/lean-gate.json"; od "$d/proj" sync pull > "$d/out" 2>&1
  printf '{"mode": "warn"}\n' > "$d/cfg/lean-gate.json"
  # (A pull stops git after 10 seconds, which a busy machine can need: then again.)
  for rc in 1 2 3; do od "$d/proj" sync pull > "$d/out2" 2>&1; cat "$d/out2" >> "$d/out"; grep -q 'timed out' "$d/out2" || break; done
  grep -q '"mode": "block"' "$d/cfg/lean-gate.json" || bad "settings that could not be applied were forgotten: $(cat "$d/cfg/lean-gate.json" "$d/out")"
  # ... and so are those of a pull that was cut off when the new commits were in already (here by a slow hook).
  printf '#!/bin/sh\nsleep 12\n' > "$x/.git/hooks/post-merge"; chmod +x "$x/.git/hooks/post-merge"; printf '{"mode": "off"}\n' > "$d/up/settings.json"; up three
  od "$d/proj" sync pull > "$d/out" 2>&1; rm -f "$x/.git/hooks/post-merge"; od "$d/proj" sync pull >> "$d/out" 2>&1
  grep -q '"mode": "off"' "$d/cfg/lean-gate.json" || bad "the settings of a pull that was cut off were forgotten: $(cat "$d/cfg/lean-gate.json" "$d/out")"

  # The move into the vault stops at a note it cannot read as UTF-8: rewriting it would change the owner's text.
  mkdir -p "$d/vault/.obsidian"; printf '# Rules \351\n\n- Keep it.\n' > "$d/vault/RULES.md"; cp "$d/vault/RULES.md" "$d/rules.was"
  od "$d/vault" move-to-vault --path "$w/vault" --apply > "$d/out" 2>&1; rc=$?
  [ "$rc" = 1 ] && grep -q 'RULES.md' "$d/out" && cmp -s "$d/vault/RULES.md" "$d/rules.was" && [ ! -e "$d/vault/_lean" ] || bad "the move into the vault went on with a file that is not UTF-8: rc $rc $(ls "$d/vault") $(head -n 5 "$d/out")"

  # A run where no helper answers leaves the answer file that was there.
  sw_world "$d/sw" jobs; mkdir -p "$d/sw/proj"; git init -q "$d/sw/proj"; printf 'Do it.\n' > "$d/sw/proj/brief.md"; printf 'an earlier answer\n' > "$d/sw/proj/out.md"
  (cd "$d/sw/proj" && sw_env "$d/sw" && export SW_SILENT=ollama/qwen3:8b LEAN_BOARD="$d/sw/proj/BOARD.md" && node "$root/core/cli.mjs" delegate run brief.md out.md read) > "$d/out" 2>&1; rc=$?
  [ "$rc" = 3 ] && [ "$(cat "$d/sw/proj/out.md")" = 'an earlier answer' ] || bad "a run without an answer emptied the answer file: rc $rc [$(cat "$d/sw/proj/out.md")]"

  # Skill sets: one that is there twice is left where it is, and the others still move.
  mkdir -p "$d/skills/wp-a" "$d/skills-off/wp/wp-a" "$d/skills-off/wp/wp-b"; printf 'mine\n' > "$d/skills/wp-a/SKILL.md"; printf 'old\n' > "$d/skills-off/wp/wp-a/SKILL.md"
  (export LEAN_SKILLS="$w/skills" LEAN_SKILLS_OFF="$w/skills-off"; od "$d/proj" pack on wp) > "$d/out" 2>&1; rc=$?
  [ "$rc" = 0 ] && [ -d "$d/skills/wp-b" ] && [ "$(cat "$d/skills/wp-a/SKILL.md")" = mine ] && [ -e "$d/skills-off/wp/wp-a/SKILL.md" ] || bad "a skill that is there twice stopped the rest: rc $rc $(cat "$d/out" | head -n 3)"
  return $fail
}

# The manual (docs/MANUAL.md) names every rule, config key and CLI command. A new feature or fix that adds one of these fails
# here until the manual says what it does.
doc_coverage() {
  local root man gate x miss="" fail=0
  root="$(cd "$(dirname "$0")/.." && pwd)"; man="$root/docs/MANUAL.md"; gate="$root/hooks/gate.ts"
  [ -f "$gate" ] || return 0
  [ -f "$man" ] || { echo "FAIL docs/MANUAL.md is missing"; return 1; }
  # Rule ids, config keys (the config file spells `custom` as custom_rules), CLI commands.
  for x in $(sed -n '/^export const RULES = \[/,/^\] as const/p' "$root/core/rules.ts" | grep -o "'[a-z-]*'" | tr -d "'") \
           $(sed -n '/^export type Config = {/,/^}/p' "$gate" | grep -o '^  [a-z_]*' | tr -d ' ' | sed 's/^custom$/custom_rules/') \
           $(sed -n '/^case "\$cmd" in/,/^esac/p' "$root/bin/lean-gate" | grep -o '^  [a-z-]*)' | tr -d ' )'); do
    grep -qF "\`$x\`" "$man" || miss="$miss $x"
  done
  [ -z "$miss" ] || { echo "FAIL docs/MANUAL.md does not name:$miss"; fail=1; }
  # 4.0 P2: the text lean-gate shows uses the plain words (core/words-check.mjs lists any old term it finds).
  if command -v node >/dev/null 2>&1; then
    words=$(node "$root/core/words-check.mjs" 2>&1) || { echo "FAIL old terms in the text lean-gate shows:"; echo "$words"; fail=1; }
  fi
  # The compiled core (core/dist/*.js, run by the CLI and git hooks) has every function its source exports: a stale copy fails.
  for m in rules migrate tabs scan modes board memory tokens prose release sync setup settings project jobs health delegate vault leanfile projectsmd request migrate-vault; do
    miss=""
    for x in $(grep -Eo '^export (async )?function [A-Za-z]+' "$root/core/$m.ts" | awk '{print $NF}'); do
      grep -Eq "^export (async )?function $x[(<]" "$root/core/dist/$m.js" 2>/dev/null || miss="$miss $x"
    done
    [ -z "$miss" ] || { echo "FAIL core/dist/$m.js is stale (run lean-gate core build):$miss"; fail=1; }
  done
  # B8: names alone miss a changed constant (SYNCED_KEYS in 3.0.2), so a fresh build is compared file by file when tsc runs here.
  local fresh="$tmp/dist-fresh"
  if (cd "$root/core" && npx --no-install -p typescript@5 tsc -p tsconfig.json --outDir "$fresh") >/dev/null 2>&1; then
    for js in "$fresh"/*.js; do
      cmp -s "$js" "$root/core/dist/$(basename "$js")" || { echo "FAIL core/dist/$(basename "$js") differs from a fresh build (run lean-gate core build)"; fail=1; }
    done
  else
    echo "note: tsc not available offline; core/dist checked by exported names only"
  fi
  return $fail
}
