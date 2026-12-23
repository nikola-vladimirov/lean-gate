// 4.0 P8: the Node side of scripts/gate-on.sh, shared by the hook scripts. A hook never blocks Claude Code because of its
// own error: every helper here fails quiet, and each script exits 0 on any problem.
import { readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { globalWithLean, leanFor } from '../core/vault-cli.mjs'

// 4.0 review: the hooks run lean-gate commands in the session's folder, which may be a cloned repo; on Windows a bare program
// name (git) would be looked for there first. Every hook imports this module, so this runs before any child starts.
if (process.platform === 'win32') process.env.NoDefaultCurrentDirectoryInExePath = '1'

const MAX_STDIN = 1024 * 1024

// The last `"key": true|false|"word"` in the file, as gate_val's greedy sed gives it; '' when absent or unreadable.
export function gateVal(file, key) {
  let text
  try {
    text = readFileSync(file, 'utf8')
  } catch {
    return ''
  }
  const all = [...text.replace(/\n/g, '').matchAll(new RegExp(`"${key}"\\s*:\\s*(true|false|"[a-z]*")`, 'g'))]
  return all.at(-1)?.[1] ?? ''
}

export const globalFile = () => `${process.env.HOME || homedir()}/.claude/lean-gate.json`
export const projectFile = dir => `${dir}/.lean-gate.json`

// 5.0 E7: what the owner's `_lean/` files set for `dir`, which counts over lean-gate.json; {} without a vault.
export function leanSettings(dir = process.cwd()) {
  try {
    return leanFor(dir).lean
  } catch {
    return {}
  }
}

// The owner's settings as the gate reads them for `dir`: `_lean/` over <claude>/lean-gate.json.
export function ownerSettings(claude, dir = process.cwd()) {
  let global = {}
  try {
    const v = JSON.parse(readFileSync(`${claude}/lean-gate.json`, 'utf8'))
    if (v !== null && typeof v === 'object' && !Array.isArray(v)) global = v
  } catch {
    // no global file
  }
  try {
    return globalWithLean(global, dir)
  } catch {
    return global
  }
}

// A word or switch set for every project, as the gate reads it: `_lean/` first, then `file`; '' when neither says.
export function ownerVal(key, lean = leanSettings(), file = globalFile()) {
  return lean[key] === undefined ? gateVal(file, key).replace(/"/g, '') : String(lean[key])
}

// gate_on: off when the owner's mode is off; else the project file (the hook's own folder, as $PWD) beats the owner's switch
// (`helpers` in `_lean/`, else lean-gate.json).
export function gateOn(name) {
  const lean = leanSettings()
  if (ownerVal('mode', lean) === 'off') return false
  const v = gateVal(projectFile(process.cwd()), name)
  if (v !== '') return v === 'true'
  return lean.helpers === undefined ? gateVal(globalFile(), name) !== 'false' : lean.helpers[name] !== false
}

// The hook's JSON from stdin; undefined when empty, over 1 MB or not an object.
export function readInput() {
  let raw
  try {
    raw = readFileSync(0, 'utf8')
  } catch {
    return undefined
  }
  if (raw.length > MAX_STDIN) return undefined
  try {
    const v = JSON.parse(raw)
    return v !== null && typeof v === 'object' && !Array.isArray(v) ? v : undefined
  } catch {
    return undefined
  }
}

export const str = v => (typeof v === 'string' ? v : '')
// A session id as a file name part: letters, digits and '-' only, as the bash `tr -cd` keeps.
export const sessionOf = v => str(v).replace(/[^A-Za-z0-9-]/g, '')
// The bash scripts escape only backslash and double quote before printf.
export const esc = s => s.replace(/\\/g, '\\\\').replace(/"/g, '\\"')

// Runs a hook body; any throw ends the hook quietly with exit 0. A body may set process.exitCode.
export function hook(body) {
  try {
    body()
  } catch {
    process.exit(0)
  }
  process.exit(process.exitCode ?? 0)
}
