// Runs a vendored hook (node) when lean-gate allows it (4.0 P8, from run-vendor.sh): `run-vendor.mjs <helper> <file under
// vendor/>`. stdin passes through. When the standalone plugin of the same name is still enabled, this stays quiet so nothing
// runs twice.
import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { gateOn, hook } from './gate-on.mjs'

hook(() => {
  const [helper = '', rel = ''] = process.argv.slice(2)
  if (!/^[a-z0-9-]+$/.test(helper) || rel === '' || !gateOn(helper)) return
  let settings = ''
  try {
    settings = readFileSync(`${process.env.HOME || homedir()}/.claude/settings.json`, 'utf8').replace(/\n/g, '')
  } catch {
    settings = ''
  }
  if (new RegExp(`"${helper}@[a-z-]*"\\s*:\\s*true`).test(settings)) return
  const root = process.env.CLAUDE_PLUGIN_ROOT || `${dirname(fileURLToPath(import.meta.url))}/..`
  const vendor = resolve(root, 'vendor')
  const script = resolve(vendor, rel)
  if (!script.startsWith(vendor + sep)) return
  const child = spawnSync(process.execPath, [script], { stdio: 'inherit', shell: false, timeout: 15000 })
  if (child.error === undefined) process.exitCode = child.status ?? 0
})
