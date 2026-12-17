// 4.0 P8: `lean-gate pack status|on|off <name>`, ported from bin/lib/packs.sh. A skill set's skills are parked in
// ~/.claude/skills-off/<name>/ and moved back; a plugin skill set flips its enabledPlugins switch. Changes apply next session.
// `pack status` was checked against the bash version on the real folders (2026-12-17).
import { mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { homedir } from 'node:os'

const die = message => {
  console.error(`lean-gate: ${message}`)
  process.exit(1)
}

const dirs = () => ({
  active: process.env.LEAN_SKILLS || join(homedir(), '.claude', 'skills'),
  off: process.env.LEAN_SKILLS_OFF || join(homedir(), '.claude', 'skills-off'),
  settings: process.env.LEAN_SETTINGS || join(homedir(), '.claude', 'settings.json'),
})

// The folder-name globs of each skill set; only these names are ever used as paths.
const PATTERNS = { bricks: [/^bricks-/, /^bricksextras-/], wp: [/^wp-/] }
const PLUGINS = { 'ui-ux': 'ui-ux-pro-max@ui-ux-pro-max-skill' }

const list = dir => {
  try {
    return readdirSync(dir).filter(e => !e.startsWith('.'))
  } catch {
    return []
  }
}
const inSet = (name, entry) => PATTERNS[name].some(re => re.test(entry))

function setPlugin(file, key, on) {
  const json = JSON.parse(readFileSync(file, 'utf8'))
  json.enabledPlugins = json.enabledPlugins || {}
  json.enabledPlugins[key] = on
  writeFileSync(file, `${JSON.stringify(json, null, 2)}\n`, 'utf8')
}

export async function runPack(args) {
  const { active, off, settings } = dirs()
  const [action = 'status', name = ''] = args
  if (action === 'status') {
    for (const set of ['bricks', 'wp']) console.log(`${set}: active ${list(active).filter(e => inSet(set, e)).length}, parked ${list(join(off, set)).length}`)
    let text
    try {
      text = readFileSync(settings, 'utf8')
    } catch {
      text = ''
    }
    console.log(`ui-ux: ${text.includes(`"${PLUGINS['ui-ux']}": true`) ? 'on' : 'off'}`)
    return
  }
  if (action !== 'on' && action !== 'off') die("pack: 'pack status', 'pack on <name>' or 'pack off <name>' (names: bricks, wp, ui-ux)")
  if (Object.hasOwn(PLUGINS, name)) {
    try {
      setPlugin(settings, PLUGINS[name], action === 'on')
    } catch {
      die(`pack: cannot read or write ${settings}`)
    }
    console.log(`${name} ${action} (next session)`)
    return
  }
  if (!Object.hasOwn(PATTERNS, name)) die(`pack: unknown pack '${name}' (bricks, wp, ui-ux)`)
  const parked = join(off, name)
  mkdirSync(parked, { recursive: true })
  if (action === 'on') {
    const items = list(parked)
    if (items.length === 0) {
      console.log(`pack on ${name}: nothing parked`)
      return
    }
    for (const item of items) renameSync(join(parked, item), join(active, item))
    console.log(`${name} on: ${items.length} skills (next session)`)
    return
  }
  const moving = list(active).filter(e => inSet(name, e))
  for (const entry of moving) renameSync(join(active, entry), join(parked, entry))
  console.log(`${name} off: ${moving.length} skills parked (next session)`)
}
