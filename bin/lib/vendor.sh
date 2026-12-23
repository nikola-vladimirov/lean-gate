# Vendored tools and the standalone plugins they replace. Sourced by bin/lean-gate.
#   lean-gate vendor status            versions of the vendored tools and which standalone plugins are still enabled
#   lean-gate vendor update icm        fetch the latest from its repo into vendor/ (review the diff, then commit)
#   lean-gate vendor retire            switch off the standalone plugins the hub contains (next session)

vendor_root() { cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd; }

cmd_vendor() {
  local root; root=$(vendor_root)
  case "${1:-status}" in
    status)
      local n v
      for n in wp-audit icm; do
        v=$(cut -d' ' -f1 "$root/vendor/$n/VERSION" 2>/dev/null)
        echo "$n: ${v:-not vendored}"
      done
      local s="${LEAN_SETTINGS:-$HOME/.claude/settings.json}"
      # Ponytail is lean-gate's own now; its hook stays quiet while the separate plugin is on.
      grep -q '"ponytail@ponytail": true' "$s" 2>/dev/null && echo "standalone still on: ponytail@ponytail (ponytail.level counts once lean-gate vendor retire switches it off)"
      grep -q '"wp-woo-performance-audit@wp-woo-performance-audit": true' "$s" 2>/dev/null && echo "standalone still on: wp-woo-performance-audit@wp-woo-performance-audit"
      return 0 ;;
    update)
      if [ "${2:-}" = icm ]; then
        local t2; t2=$(mktemp -d)
        git clone -q --depth 1 https://github.com/RinDig/icm-architect.git "$t2/icm" || { rm -rf "$t2"; die "vendor update: clone failed"; }
        local x; for x in SKILL.md references assets scripts; do rm -rf "$root/vendor/icm/skills/icm-architect/$x"; cp -r "$t2/icm/$x" "$root/vendor/icm/skills/icm-architect/"; done
        cp "$t2/icm/LICENSE" "$root/vendor/icm/LICENSE"; echo "$(git -C "$t2/icm" rev-parse --short HEAD) https://github.com/RinDig/icm-architect" > "$root/vendor/icm/VERSION"
        rm -rf "$t2"; echo "icm-architect updated: review with git diff, run the tests, then commit"; return 0
      fi
      die "vendor update: icm" ;;
    retire)
      local s="${LEAN_SETTINGS:-$HOME/.claude/settings.json}"
      [ -f "$s" ] || die "vendor retire: no settings file"
      # Keep the first backup: a second run would back up the already retired file
      [ -e "$s.bak" ] || cp "$s" "$s.bak"
      node -e '
        const fs = require("fs"), f = process.argv[1], j = JSON.parse(fs.readFileSync(f, "utf8"));
        j.enabledPlugins = j.enabledPlugins || {};
        for (const k of ["ponytail@ponytail", "wp-woo-performance-audit@wp-woo-performance-audit"]) if (k in j.enabledPlugins) j.enabledPlugins[k] = false;
        fs.writeFileSync(f, JSON.stringify(j, null, 2) + "\n");
      ' "$s" && echo "standalone ponytail and wp-woo-performance-audit switched off (next session; the old file is kept as settings.json.bak)"
      return 0 ;;
    *) die "vendor: status | update icm | retire" ;;
  esac
}
