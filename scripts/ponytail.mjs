// lean-gate's own ponytail hook (5.0 E15): `ponytail.mjs start` (SessionStart), `prompt` (UserPromptSubmit) and `agent`
// (SubagentStart). A session's level is the one picked in it (`/ponytail lite`, "stop ponytail"), else the setting
// ponytail.level; it is kept per session in <claude>/lean-gate/ponytail/<session>, which the gate's ponytail-active reminder
// reads. Quiet while the separate ponytail plugin is on, so nothing runs twice. The rules are skills/ponytail/SKILL.md.
import { mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync, writeSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { ponytailLevel, ponytailPick, ponytailPlugin, ponytailState } from '../core/dist/settings.js'
import { gateVal, hook, ownerSettings, projectFile, readInput, sessionOf, str } from './gate-on.mjs'

const MONTH = 30 * 24 * 3600 * 1000

const read = file => {
  try {
    return readFileSync(file, 'utf8')
  } catch {
    return undefined
  }
}

// The skill's text without its frontmatter.
const rules = () => (read(`${dirname(fileURLToPath(import.meta.url))}/../skills/ponytail/SKILL.md`) ?? '').replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/, '').trim()
const text = level => `PONYTAIL (lean-gate), level ${level} for this session.\n${rules()}`

hook(() => {
  const event = process.argv[2]
  const input = readInput()
  const session = sessionOf(input?.session_id)
  const cwd = str(input?.cwd) || process.cwd()
  const claude = process.env.CLAUDE_CONFIG_DIR || `${process.env.HOME || homedir()}/.claude`
  if (session === '' || ponytailPlugin(read(`${claude}/settings.json`))) return
  const settings = ownerSettings(claude, cwd)
  if (settings.mode === 'off') return
  const own = gateVal(projectFile(cwd), 'ponytail')
  const start = ponytailLevel(settings, own === '' ? {} : { ponytail: own === 'true' })
  const dir = `${claude}/lean-gate/ponytail`
  const state = ponytailState(read(`${dir}/${session}`))
  const save = value => {
    mkdirSync(dir, { recursive: true })
    writeFileSync(`${dir}/${session}`, `${value}\n`)
  }
  // The level now: a level picked in the session wins; else the setting.
  const now = state?.picked ? state.level : start
  if (event === 'start') {
    save(state?.picked ? `pick:${now}` : now)
    for (const name of readdirSync(dir)) {
      if (Date.now() - statSync(`${dir}/${name}`).mtimeMs > MONTH) rmSync(`${dir}/${name}`, { force: true })
    }
    if (now !== 'off') writeSync(1, `${text(now)}\n`)
  } else if (event === 'prompt') {
    const picked = ponytailPick(str(input?.prompt), now, start)
    if (picked === undefined) return
    save(`pick:${picked}`)
    // Turned on from off, the rules may not be in the conversation yet.
    writeSync(1, picked === 'off' ? 'PONYTAIL is off for this session; only the person turns it on again (/ponytail full).\n' : `${now === 'off' ? text(picked) : `PONYTAIL level ${picked} for this session.`}\n`)
  } else if (event === 'agent' && now !== 'off') {
    writeSync(1, `${JSON.stringify({ hookSpecificOutput: { hookEventName: 'SubagentStart', additionalContext: text(now) } })}\n`)
  }
})
