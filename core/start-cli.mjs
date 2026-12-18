// 4.0 P8: `lean-gate start [--with agents|wp|search]... [--dry-run]`, ported from bin/lean-gate (cmd_start). D37: a fresh chat under
// 10k tokens. Claude Code in this terminal with a short generated system prompt in place of the default one, four built-in tools, no
// MCP servers, no skill listing, the default output style and no standalone ponytail plugin (its rules go into the prompt in one
// line). --with adds a part back: agents (the Agent tool), wp (skills), search (Grep and Glob). Measured 2026-12-09 (first reply,
// lean-project): 13788 with six tools, 11771 with four, 10554 also without the style and ponytail text, 4984 outside the workspace
// CLAUDE.md.
import { spawnSync } from 'node:child_process'
import { Buffer } from 'node:buffer'
import { mkdirSync, readdirSync, writeFileSync } from 'node:fs'
import { delimiter } from 'node:path'
import { dryRunLines, promptName, startArgs, startPrompt, startTools, stateFile } from './dist/startcmd.js'
import { byteCompare, claudeDir, die, git, isFile, printLines, slash, stat } from './shell-helpers.mjs'

const namesIn = folder => {
  try {
    return readdirSync(folder)
  } catch {
    return []
  }
}

// command -v claude: the first program of that name on the PATH. shortcut: a .cmd or .bat shim is not started here (Node cannot
// start one without a shell, and the settings argument holds quotes); set LEAN_CLAUDE to the program itself.
function onPath(name) {
  const extensions = process.platform === 'win32' ? ['.exe', '.com'] : ['']
  for (const folder of (process.env.PATH ?? '').split(delimiter).map(entry => entry.replace(/^"|"$/g, '')).filter(Boolean)) {
    for (const extension of extensions) {
      const file = `${slash(folder)}/${name}${extension}`
      if (isFile(file)) return file
    }
  }
  return undefined
}

// The desktop app's own copy, when no claude is on the PATH: the newest of Claude-Data/*/claude-code/*/*/claude.exe.
function desktopCopy() {
  const base = process.env.LOCALAPPDATA ? `${slash(process.env.LOCALAPPDATA)}/Claude-Data` : undefined
  if (base === undefined) return undefined
  const found = []
  for (const id of namesIn(base)) {
    for (const version of namesIn(`${base}/${id}/claude-code`)) {
      for (const build of namesIn(`${base}/${id}/claude-code/${version}`)) {
        const file = `${base}/${id}/claude-code/${version}/${build}/claude.exe`
        if (isFile(file)) found.push({ file, time: stat(file)?.mtimeMs ?? 0 })
      }
    }
  }
  return found.sort((a, b) => b.time - a.time || byteCompare(a.file, b.file))[0]?.file
}

export async function runStart(args) {
  const withs = []
  let dry = false
  for (let i = 0; i < args.length; ) {
    if (args[i] === '--with') {
      if (i + 1 >= args.length) die('start: --with needs agents, wp or search')
      withs.push(args[i + 1] ?? '')
      i += 2
    } else if (args[i] === '--dry-run') {
      dry = true
      i++
    } else {
      die('start: lean-gate start [--with agents|wp|search]... [--dry-run]')
    }
  }
  const program = process.env.LEAN_CLAUDE || onPath('claude') || desktopCopy()
  if (!program) die('start: claude not found; put it on the PATH or set LEAN_CLAUDE to its path')
  const cwd = slash(process.cwd())
  const found = git(['rev-parse', '--show-toplevel'], cwd)
  const printed = found.status === 0 ? found.stdout.replace(/\n+$/, '') : ''
  const top = printed === '' ? cwd : slash(printed)
  const state = stateFile(name => isFile(`${top}/${name}`), namesIn(top))
  const { tools, noSlash } = startTools(withs)
  const dir = `${claudeDir()}/lean-gate/start`
  mkdirSync(dir, { recursive: true })
  const file = `${dir}/${promptName(top)}`
  const text = startPrompt(top, tools, state)
  writeFileSync(file, text)
  const argv = startArgs(file, tools, noSlash)
  if (dry) {
    printLines(dryRunLines(file, Buffer.byteLength(text), program, argv))
    return
  }
  console.log('lean-gate start: after the first reply, lean-gate tokens shows what this chat started at (target 10000)')
  // No timeout: this is the person's own chat, and it ends when they end it. A Ctrl+C reaches the program too (it shares the console):
  // this process stays until it is gone, as the shell's exec did by being replaced.
  process.on('SIGINT', () => {})
  const run = spawnSync(program, argv, { stdio: 'inherit', shell: false })
  if (run.error) die(`start: cannot start ${program}: ${run.error.message}`)
  process.exitCode = run.status ?? 1
}
