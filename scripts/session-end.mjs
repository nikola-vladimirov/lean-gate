// SessionEnd hook (4.0 P8, from session-end.sh): write the handoff draft of a real session (two or more user messages) to a dated file
// for review, then merge this project's lean-gate memory notes into their homes (D26). No model call. Write-once: an existing draft
// is never overwritten. The folder is the plugin setting session_drafts_dir (for example a folder in an Obsidian vault), or the
// plugin data folder when unset. Both steps run this plugin's own commands in a process of their own, never a shell.
import { spawnSync } from 'node:child_process'
import { mkdirSync, statSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { gateOn, hook, leanSettings, ownerVal, readInput, sessionOf, str } from './gate-on.mjs'
import { userMessages } from './transcript.mjs'

const root = dirname(dirname(fileURLToPath(import.meta.url)))
const stat = file => {
  try {
    return statSync(file)
  } catch {
    return undefined
  }
}

// The plugin's CLI in a process of its own, in the session's folder. Its output is the caller's to use or drop.
const cli = (args, cwd, timeout, stdio) =>
  spawnSync(process.execPath, [`${root}/core/cli.mjs`, ...args], { cwd, encoding: 'utf8', stdio, timeout, shell: false, windowsHide: true, maxBuffer: 16 * 1024 * 1024 })

hook(() => {
  const input = readInput()
  const transcript = str(input?.transcript_path)
  const session = sessionOf(input?.session_id)
  const cwd = str(input?.cwd)
  if (cwd === '' || !stat(cwd)?.isDirectory()) return

  try {
    if (gateOn('session_drafts') && stat(transcript)?.isFile()) {
      const dir = process.env.CLAUDE_PLUGIN_OPTION_SESSION_DRAFTS_DIR || `${process.env.CLAUDE_PLUGIN_DATA || `${process.env.TMPDIR || tmpdir()}/lean-gate`}/sessions`
      const date = new Date()
      const pad = n => String(n).padStart(2, '0')
      const day = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
      const id = session.slice(0, 8)
      const out = `${dir}/${day}-${id}.md`
      if (userMessages(transcript, 2) >= 2 && stat(out) === undefined) {
        mkdirSync(dir, { recursive: true })
        const draft = (cli(['handoff'], cwd, 3000, ['ignore', 'pipe', 'ignore']).stdout ?? '').replace(/\n+$/, '')
        const project = cwd.replace(/[\\/]+$/, '').split(/[\\/]/).pop() || '/'
        // wx: made only if it is still not there, so two sessions ending together cannot both write it.
        writeFileSync(out, `# Session draft ${day} ${id}\nProject: ${project}\n\n${draft}\n`, { flag: 'wx' })
      }
    }
  } catch {
    // A draft that cannot be written (a folder that is not there, a draft made a moment ago) is no reason to skip the merge.
  }

  // D26: decision and state notes go to the project's plan and state files, drafts the state file already covers are archived.
  // Quiet and fail-open: the next session reads the result in those files.
  const config = `${process.env.CLAUDE_CONFIG_DIR || `${process.env.HOME || homedir()}/.claude`}/lean-gate.json`
  if (ownerVal('mode', leanSettings(cwd), config) !== 'off') cli(['memory-cmd', 'merge', '--apply', '--quiet'], cwd, 5000, 'ignore')
})
