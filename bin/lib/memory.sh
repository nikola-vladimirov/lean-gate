# Project memory: what happened in a project, kept small and linked to other projects, so a project last touched a year ago
# comes back for one line at session start and a few notes on demand. Sourced by bin/lean-gate.
#   lean-gate memory add "<text>" [--tag decision|state|link|note] [--project P]
#   lean-gate memory list [--project P]       numbered notes
#   lean-gate memory recall [--project P]     the notes, plus the newest three of each linked project (capped)
#   lean-gate memory forget <n> [--project P] move note n to notes-archive.md (never deleted)
#   lean-gate memory link|unlink <other> [--project P]
#   lean-gate memory index [--project P]      the one-line summary the session start prints; nothing when there is no memory
#   lean-gate memory projects                 every project with notes and its note count
#   lean-gate memory add "<text>" --layer group|group:<name>|pack:<name>   a note for every project under that layer (D27)
#   lean-gate memory layers                   this folder's memory layers (group folders, then packs)
#   lean-gate memory merge [--apply]          the inbox into the three homes: plan decisions, the state file (D26)
#   lean-gate memory inbox | done <file>      what waits for the model (newer drafts, Claude project notes) | archive one
# Store: $LEAN_MEMORY, else the vault's _lean/notes/ (4.0 D36), else ~/.claude/lean-gate/memory/<project>/{notes.md,notes-archive.md,links}.
# The project is the git top-level folder's name (else the working folder's), lowercased; --project overrides it.

# 4.0 D36: the vault's _lean/notes/ (the nearest one above this folder), once move-to-vault has made it; else the old home.
mem_root() {
  [ -n "${LEAN_MEMORY:-}" ] && { echo "$LEAN_MEMORY"; return; }
  local d="$PWD"
  while :; do
    [ -d "$d/_lean/notes" ] && { echo "$d/_lean/notes"; return; }
    [ "$d" = "$(dirname "$d")" ] && break
    d=$(dirname "$d")
  done
  echo "$HOME/.claude/lean-gate/memory"
}

mem_key() { # $1 optional name
  local n="${1:-}"
  if [ -z "$n" ]; then
    n=$(git rev-parse --show-toplevel 2>/dev/null); n=${n:-$PWD}; n=${n##*/}
  fi
  local k; k=$(printf '%s' "$n" | tr 'A-Z' 'a-z' | sed 's/[^a-z0-9._-]/-/g; s/^[-.]*//; s/-*$//')
  # A name with no ASCII letters (Cyrillic, for one) still gets a stable key.
  [ -n "$k" ] || [ -z "$n" ] || k="p-$(printf '%s' "$n" | cksum | cut -d' ' -f1)"
  printf '%s' "$k"
}

# Splits "--project P" and "--tag T" out of the arguments: sets MEM_PROJECT, MEM_TAG and MEM_ARGS (the rest, one per line).
mem_args() {
  MEM_PROJECT=""; MEM_TAG=note; MEM_ARGS=""; MEM_LAYER=""
  while [ $# -gt 0 ]; do
    case "$1" in
      --project) MEM_PROJECT="${2:-}"; shift; [ $# -gt 0 ] && shift ;;
      --layer) MEM_LAYER="${2:-}"; shift; [ $# -gt 0 ] && shift ;;
      --tag) MEM_TAG="${2:-}"; shift; [ $# -gt 0 ] && shift ;;
      *) MEM_ARGS="${MEM_ARGS}${MEM_ARGS:+
}$1"; shift ;;
    esac
  done
}

mem_count() { local n; n=$(grep -c '^- ' "$1/notes.md" 2>/dev/null); echo "${n:-0}"; }

# The node core's memory commands (D26, D27), with this project's paths. Fails when node or the built core is missing.
mem_node() {
  local root top
  root="$(cd "$(dirname "$0")/.." && pwd)"
  command -v node >/dev/null 2>&1 && [ -f "$root/core/dist/memory.js" ] || return 1
  top=$(git rev-parse --show-toplevel 2>/dev/null); top=${top:-$PWD}
  node "$root/core/cli.mjs" memory "$@" --root "$(mem_root)" --key "$key" --dir "$top" --drafts "$(sessions_dir)"
}
# This folder's memory layers (D27), one "key<TAB>kind<TAB>name" per line; nothing without node.
mem_layers() { mem_node layers 2>/dev/null; }
# The layer a --layer spec names (group, group:<name>, pack:<name>): its "key<TAB>kind<TAB>name" line, or a reason on stderr.
mem_pick_layer() {
  local spec="$1" kind name line
  kind=${spec%%:*}; name=""; case "$spec" in *:*) name=${spec#*:} ;; esac
  case "$kind" in group|pack) ;; *) echo "the layer is group, group:<name> or pack:<name>" >&2; return 1 ;; esac
  if [ "$kind" = group ] && [ -z "$name" ]; then
    line=$(mem_layers | awk -F '\t' '$2 == "group"' | tail -n 1)
    [ -n "$line" ] || { echo "this folder is under no group folder (a parent with RULES.md or docs/RULES.md)" >&2; return 1; }
  else
    [ -n "$name" ] || { echo "give the pack name: pack:<name>" >&2; return 1; }
    line=$(mem_layers | LG_K="$kind" LG_N="$name" awk -F '\t' '$2 == ENVIRON["LG_K"] && tolower($3) == tolower(ENVIRON["LG_N"])' | head -n 1)
    [ -n "$line" ] || { echo "no $kind $name for this folder (lean-gate memory layers)" >&2; return 1; }
  fi
  printf '%s\n' "$line"
}
mem_cut() { printf '%s' "$1" | awk -v n="$2" '{ print (length($0) > n ? substr($0, 1, n - 1) "…" : $0) }'; }

cmd_memory() {
  local sub="${1:-}" d key n text tag f
  [ $# -gt 0 ] && shift
  mem_args "$@"; key=$(mem_key "$MEM_PROJECT"); d="$(mem_root)/$key"
  [ -n "$key" ] || die "memory: no project name (use --project)"
  case "$sub" in
    add)
      # Unquoted words are one note: every argument joined with spaces.
      text=$(printf '%s' "$MEM_ARGS" | tr '\n' ' ' | sed 's/ *$//'); tag=$MEM_TAG
      case "$tag" in decision|state|link|note) ;; *) die "memory add: tag is decision, state, link or note" ;; esac
      [ -n "$text" ] || die "memory add: give the note text"
      if [ -n "$MEM_LAYER" ]; then
        # D27: a fact for every project under a group folder, or using a pack, lives at that layer.
        local line lkey
        line=$(mem_pick_layer "$MEM_LAYER") || die "memory add --layer: see above"
        lkey=$(printf '%s' "$line" | cut -f1); d="$(mem_root)/_layers/$lkey"
        mkdir -p "$d" && printf -- '- %s [%s] %s\n' "$(date +%F)" "$tag" "$(printf '%s' "$text" | tr '\n' ' ')" >> "$d/notes.md"
        echo "memory: noted for $(printf '%s' "$line" | cut -f2) $(printf '%s' "$line" | cut -f3) ($(mem_count "$d") notes)"
        return 0
      fi
      mkdir -p "$d" && printf -- '- %s [%s] %s\n' "$(date +%F)" "$tag" "$(printf '%s' "$text" | tr '\n' ' ')" >> "$d/notes.md"
      echo "memory: noted for $key ($(mem_count "$d") notes)"
      # A decision belongs in the repo's PLAN decision log too: memory is a pointer, the repo is the record.
      if [ "$tag" = decision ]; then
        # docs/PLAN.md, else the newest versioned plan (PLAN-4.0.md over PLAN-3.1.md), sorted on the file name, PLAN-<n.n>.md only (B10).
        f=$(cd "$(git rev-parse --show-toplevel 2>/dev/null || pwd)" && { [ -f docs/PLAN.md ] && echo docs/PLAN.md; } || ls docs/PLAN-*.md ./PLAN-*.md 2>/dev/null | sed 's#^\./##' | awk -F/ '$NF ~ /^PLAN-[0-9]+\.[0-9]+\.md$/ { print $NF "\t" $0 }' | sort -V | tail -n 1 | cut -f2)
        [ -z "$f" ] || echo "Also record it in $f's decision log: the repo is the source of truth."
      fi ;;
    list)
      [ -f "$d/notes.md" ] && grep -n '^- ' "$d/notes.md" | sed 's/^\([0-9]*\):- /\1  /' || echo "memory: nothing for $key" ;;
    recall)
      local layers
      layers=$(mem_layers)
      [ -f "$d/notes.md" ] || [ -f "$d/links" ] || [ -n "$(printf '%s\n' "$layers" | while IFS=$'\t' read -r k _ _; do [ -n "$k" ] && [ -f "$(mem_root)/_layers/$k/notes.md" ] && echo y; done)" ] \
        || { echo "memory: nothing for $key"; return 0; }
      echo "# $key"; [ -f "$d/notes.md" ] && tail -n 20 "$d/notes.md"
      printf '%s\n' "$layers" | while IFS=$'\t' read -r k kind name; do
        [ -n "$k" ] && [ -f "$(mem_root)/_layers/$k/notes.md" ] && { echo "# $kind: $name"; tail -n 3 "$(mem_root)/_layers/$k/notes.md"; }
      done
      [ -f "$d/links" ] && while IFS= read -r l; do
        [ -n "$l" ] && [ -f "$(mem_root)/$l/notes.md" ] && { echo "# linked: $l"; tail -n 3 "$(mem_root)/$l/notes.md"; }
      done < "$d/links"
      ;;
    forget)
      n=$(printf '%s' "$MEM_ARGS" | head -n 1)
      case "$n" in ''|*[!0-9]*) die "memory forget: give the note number (memory list)" ;; esac
      [ -f "$d/notes.md" ] && [ "$n" -ge 1 ] && [ "$n" -le "$(wc -l < "$d/notes.md")" ] || die "memory forget: no note $n for $key"
      sed -n "${n}p" "$d/notes.md" >> "$d/notes-archive.md"
      # A temp file, not sed -i: BSD sed reads the next argument as a backup suffix
      sed "${n}d" "$d/notes.md" > "$d/notes.md.tmp" && mv "$d/notes.md.tmp" "$d/notes.md" && echo "memory: note $n moved to notes-archive.md" ;;
    link|unlink)
      echo "lean-gate: layers replace links (D27): lean-gate memory add \"<text>\" --layer group|group:<name>|pack:<name>" >&2
      n=$(mem_key "$(printf '%s' "$MEM_ARGS" | head -n 1)")
      [ -n "$n" ] && [ "$n" != "$key" ] || die "memory $sub: give another project's name"
      # A link needs both projects to exist (a mistyped name must not create a folder).
      [ "$sub" = unlink ] || [ -d "$(mem_root)/$n" ] || die "memory link: no memory for $n (lean-gate memory projects)"
      mkdir -p "$d"
      for pair in "$key:$n" "$n:$key"; do
        f="$(mem_root)/${pair%%:*}/links"; [ -d "$(dirname "$f")" ] || continue
        touch "$f"
        grep -vxF "${pair##*:}" "$f" > "$f.tmp"; mv "$f.tmp" "$f"
        [ "$sub" = link ] && echo "${pair##*:}" >> "$f"
      done
      echo "memory: $key $sub""ed $n" ;;
    index)
      local lay
      n=$(mem_count "$d")
      # Layers with notes, as "name (n)"; only read when the store has any layer notes, so most session starts skip node.
      lay=""
      if [ -d "$(mem_root)/_layers" ]; then
        lay=$(mem_layers | while IFS=$'\t' read -r k kind name; do
          [ -n "$k" ] && [ -f "$(mem_root)/_layers/$k/notes.md" ] && printf '%s (%s), ' "$name" "$(mem_count "$(mem_root)/_layers/$k")"
        done | sed 's/, $//')
      fi
      [ "$n" -gt 0 ] || [ -s "$d/links" ] || [ -n "$lay" ] || return 0
      text="memory $key: $n notes"
      [ "$n" -gt 0 ] && text="$text, last $(tail -n 1 "$d/notes.md" | cut -d' ' -f2); newest: $(mem_cut "$(tail -n 1 "$d/notes.md" | sed 's/^- [0-9-]* //')" 90)"
      [ -n "$lay" ] && text="$text; layers: $lay"
      [ -s "$d/links" ] && text="$text; linked: $(tr '\n' ' ' < "$d/links" | sed 's/ $//; s/ /, /g')"
      echo "$text" ;;
    projects)
      for f in "$(mem_root)"/*/; do [ -d "$f" ] && [ "$(basename "$f")" != _layers ] && echo "$(mem_count "${f%/}")  $(basename "$f")"; done | sort -rn ;;
    merge|inbox|done|layers)
      # D26, D27 in the node core: merge the inbox into the three homes, list or archive what waits, show the layers.
      local rest=()
      while IFS= read -r n; do [ -n "$n" ] && rest+=("$n"); done <<< "$MEM_ARGS"
      mem_node "$sub" ${rest[@]+"${rest[@]}"} || { command -v node >/dev/null 2>&1 || echo "lean-gate: node not found, memory $sub skipped (fail open)" >&2; return 1; } ;;
    *) die "memory: add, list, recall, forget, link, unlink, index, projects, merge, inbox, done or layers" ;;
  esac
}
