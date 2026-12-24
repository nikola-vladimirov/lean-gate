// Long runs for the chat (builders, dev servers, watchers): a tab of the Terminal plugin when it is on, else a process in the
// background. Either way the output can be read. A tab's program ends when the owner closes the tab; a background run when it ends by
// itself, when the owner stops them or when the plugin goes. A tab is never run a second time (after a restart it says so).
// The Terminal plugin has no public API (probe Q3): a failure here is a plain message.
import { execFile, spawn, type ChildProcess } from 'child_process'
import { randomBytes } from 'crypto'
import { existsSync } from 'fs'
import { stat, unlink, writeFile } from 'fs/promises'
import { tmpdir } from 'os'
import { join, normalize } from 'path'
import type { App, WorkspaceLeaf } from 'obsidian'
import { ALWAYS_STRIP, PROVIDER_KEYS } from './agents'
import type { Shell } from './code-block'

export interface RunInfo { id: string; title: string; command: string; cwd: string; where: 'tab' | 'background'; state: 'running' | 'done' | 'closed'; exit?: number | string; pid?: number }
export interface TerminalTools {
  run(key: string, o: { command: string; cwd: string; title: string }): Promise<RunInfo>
  read(key: string, id: string, lines: number): Promise<{ info: RunInfo; text: string } | undefined>
  list(key: string): RunInfo[]
  stopBackground(): number   // the owner's stop, and when the plugin goes: ends every background run; how many it ended
}
// What the list of running things needs besides (running.ts).
export interface RunControls {
  stop(key: string, id: string): boolean   // the owner's stop of one background run; false when it is not one that runs
  reveal(key: string, id: string): Promise<void>   // the owner looks at a run's tab
  onChange(listener: () => void): () => void   // a run started or ended
}

const VIEW = 'terminal:terminal'
const START_MS = 20_000
const MAX_RUNNING = 10
const MAX_KEPT = 200_000
const MAX_READ = 30_000
const MAX_ECHO = 300
// Windows' own programs by full path: by name alone, one of that name in the run's folder would start instead.
const SYSTEM32 = `${process.env.SystemRoot ?? 'C:\\Windows'}\\System32`
// An agent's run never gets the API key variables, so nothing it starts can spend the owner's money by accident.
const KEYS = [...new Set([...ALWAYS_STRIP, ...PROVIDER_KEYS])]
const GONE = 'This tab ran its command already. It is not run again.'

const POWERSHELL = `${SYSTEM32}\\WindowsPowerShell\\v1.0\\powershell.exe`
// PowerShell ends a single-quoted string at any of these quotes; doubled, each stands for itself.
const psQuote = (s: string): string => `'${s.replace(/['‘’‚‛]/g, '$&$&')}'`

// The shell's program and arguments: PowerShell on Windows, bash elsewhere. ticket: a file the script must find and removes, so the
// same tab cannot run its command again. echo and as: what the PowerShell script shows before it runs, and as which shell.
export function shellLaunch(platform: string, command: string, o: { ticket?: string; interactive?: boolean; echo?: string; as?: string } = {}): { executable: string; args: string[] } {
  if (platform === 'win32') {
    const q = psQuote
    const echo = o.echo ?? command
    const prompt = o.as === undefined ? "'PS ' + (Get-Location).Path + '> '" : `(Get-Location).Path + ' (${o.as})> '`
    const script = [
      ...(o.ticket === undefined ? [] : [`if (-not (Test-Path -LiteralPath ${q(o.ticket)})) { Write-Host '${GONE}'; return }`, `Remove-Item -LiteralPath ${q(o.ticket)} -Force`]),
      `foreach ($name in ${KEYS.map(q).join(', ')}) { Remove-Item -LiteralPath "Env:$name" -ErrorAction SilentlyContinue }`,
      "$ProgressPreference = 'SilentlyContinue'",
      '[Console]::OutputEncoding = [System.Text.Encoding]::UTF8',
      // Cut, as Windows takes a command line of 32,767 characters at most and the tab's script is encoded.
      `Write-Host (${prompt} + ${q(echo.length > MAX_ECHO ? `${echo.slice(0, MAX_ECHO)} ...` : echo)})`,
      command,
      '',
      '$ok = $?; if (-not $ok) { if ($LASTEXITCODE) { exit $LASTEXITCODE }; exit 1 }',
    ].join('\n')
    // A tab gets the script encoded, so no quoting rule on the way can change it. Without a console PowerShell writes an
    // encoded script's warnings and errors as XML, so a background run gets it as text: one argument, quoted by node.
    const body = o.interactive ? ['-EncodedCommand', Buffer.from(script, 'utf16le').toString('base64')] : ['-Command', script]
    return { executable: POWERSHELL, args: ['-NoLogo', '-NoProfile', ...(o.interactive ? [] : ['-NonInteractive']), '-OutputFormat', 'Text', ...body] }
  }
  const q = (s: string): string => `'${s.replace(/'/g, `'\\''`)}'`
  const script = [
    ...(o.ticket === undefined ? [] : [`[ -e ${q(o.ticket)} ] || { echo '${GONE}'; exit 0; }`, `rm -f -- ${q(o.ticket)}`]),
    `unset ${KEYS.join(' ')}`,
    `printf '$ %s\\n' ${q(command)}`,
    command,
  ].join('\n')
  return { executable: existsSync('/bin/bash') ? '/bin/bash' : '/bin/sh', args: ['-c', script] }
}

// A code block the owner runs: the same ticket, no API keys and the command shown first, as for an agent's run. The block is a file, never
// part of a command line: the Terminal plugin refuses line breaks there and, on Windows, lines over 8,191 characters. On Windows
// PowerShell hosts the other shells. It reads PowerShell's own block as a script block (a .ps1 file would need the execution policy
// changed). cmd reads a `cmd` block as typed lines: as a batch file, `%i` fails and a line starting another batch file (npm) ends the run.
export function blockLaunch(platform: string, o: { shell: Shell; program: string; command: string; file: string; ticket: string }): { executable: string; args: string[] } {
  const powershell = o.shell === 'powershell' || o.shell === 'pwsh'
  if (platform !== 'win32' && !powershell) return { ...shellLaunch(platform, o.command, { ticket: o.ticket }), executable: o.program }
  const file = psQuote(o.file)
  const program = psQuote(o.program)
  const remove = `Remove-Item -LiteralPath ${file} -Force -ErrorAction SilentlyContinue`
  // What cmd reads (the file, in UTF-8) is decoded with the console's code page.
  const utf8 = o.shell === 'cmd' || o.shell === 'batch' ? ['& "$env:SystemRoot\\System32\\chcp.com" 65001 > $null'] : []
  const start =
    o.shell === 'cmd'
      ? `$lgCode = (Start-Process -FilePath ${program} -ArgumentList '/d' -RedirectStandardInput ${file} -NoNewWindow -Wait -PassThru).ExitCode`
      : `& ${program} ${o.shell === 'batch' ? '/d /c ' : ''}${file}; $lgCode = $LASTEXITCODE`
  const script = powershell
    ? [
        `$lgSource = [IO.File]::ReadAllText(${file}) + "\`n\`n\`$lgOk = \`$?"`,
        remove,
        'try { $lgBlock = [ScriptBlock]::Create($lgSource) } catch { Write-Host $_.Exception.InnerException.Message; exit 1 }',
        '$lgOk = $true',
        '. $lgBlock',
        'if (-not $lgOk) { if ($LASTEXITCODE) { exit $LASTEXITCODE }; exit 1 }',
      ]
    : [...utf8, '$lgCode = 1', `try { ${start} } finally { ${remove} }`, 'exit $lgCode']
  const launch = shellLaunch('win32', script.join('\n'), { ticket: o.ticket, interactive: true, echo: o.command, ...(powershell ? {} : { as: o.shell }) })
  return { executable: powershell ? o.program : launch.executable, args: launch.args }
}

// Text without colour codes; a line redrawn with carriage returns keeps what it shows last.
export function plain(text: string): string {
  // eslint-disable-next-line no-control-regex -- terminal codes start with the escape character
  const codes = /\u001b\[[0-?]*[ -/]*[@-~]|\u001b\][^\u0007\u001b]*(?:\u0007|\u001b\\)|\u001b[@-_]/g
  return text
    .replace(codes, '')
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map(line => line.split('\r').filter(part => part !== '').at(-1) ?? '')
    .join('\n')
}

export const lastLines = (text: string, lines: number): string => text.replace(/\s+$/, '').split('\n').slice(-lines).join('\n').slice(-MAX_READ)

interface Screen { length: number; getLine(i: number): { isWrapped: boolean; translateToString(trimRight: boolean): string } | undefined }

// What an xterm buffer shows, wrapped lines joined back into one.
export function screenText(buffer: Screen): string {
  const lines: string[] = []
  for (let i = 0; i < buffer.length; i++) {
    const line = buffer.getLine(i)
    if (line === undefined) continue
    const text = line.translateToString(true)
    lines.push(line.isWrapped && lines.length > 0 ? `${lines.pop()}${text}` : text)
  }
  return lines.join('\n').replace(/\n+$/, '')
}

interface Emulator { terminal: { buffer: { active: Screen } }; pseudoterminal: Promise<{ onExit: Promise<number | string> }> }
interface TerminalView { emulator?: Emulator | null }
interface Internal { plugins?: { plugins?: Record<string, unknown> }; viewRegistry?: { viewByType?: Record<string, unknown> } }

interface Run {
  key: string
  info: RunInfo
  output(): string
  leaf?: WorkspaceLeaf
  child?: ChildProcess
  stopped?: boolean // the owner stopped it, so how it ended is not a failure
}

const said = (error: unknown): string => (error instanceof Error ? error.message : 'unknown error')
const sleep = (ms: number): Promise<void> => new Promise(done => window.setTimeout(done, ms))

const hasPlugin = (app: App): boolean => {
  const a = app as unknown as Internal
  return a.plugins?.plugins?.terminal !== undefined && VIEW in (a.viewRegistry?.viewByType ?? {})
}

// A new Terminal tab running this program, brought to the front (a tab never shown never starts its program), once it has started.
async function openTab(app: App, o: { executable: string; args: string[]; cwd: string; title: string }): Promise<{ leaf: WorkspaceLeaf; emulator: Emulator }> {
  let leaf: WorkspaceLeaf | undefined
  try {
    const profile = {
      type: 'integrated', name: o.title, executable: o.executable, args: o.args, platforms: { [process.platform]: true },
      pythonExecutable: process.platform === 'win32' ? '' : 'python3', win32Backend: 'conpty', restoreHistory: false,
      followTheme: true, successExitCodes: ['0'], terminalOptions: { documentOverride: null, scrollback: 10_000 },
    }
    leaf = app.workspace.getLeaf('tab')
    const view = { cwd: o.cwd, focus: false, profile, profileSourceId: null, serial: null, userTitle: o.title }
    await leaf.setViewState({ type: VIEW, active: false, state: { [VIEW]: view } })
    await app.workspace.revealLeaf(leaf)
    const made = leaf.view as unknown as TerminalView
    if (leaf.view.getViewType() !== VIEW || !('emulator' in made)) throw new Error('the Terminal plugin changed and its tabs cannot be read')
    const end = Date.now() + START_MS
    while (!made.emulator && Date.now() < end) await sleep(200)
    if (!made.emulator) throw new Error('its program did not start in time')
    return { leaf, emulator: made.emulator }
  } catch (error) {
    leaf?.detach()
    throw new Error(`The Terminal tab did not start: ${said(error)}.`, { cause: error })
  }
}

// What a block's file is written as: batch files and cmd's typed lines need Windows line ends.
const EXT: Record<Shell, string> = { bash: 'sh', zsh: 'sh', powershell: 'ps1', pwsh: 'ps1', cmd: 'cmd', batch: 'cmd' }
const asFile = (shell: Shell, command: string): string => (shell === 'cmd' || shell === 'batch' ? `${command.replace(/\n/g, '\r\n')}\r\n` : `${command}\n`)

// What an agent's run in a tab starts. Without a working Python the Terminal plugin opens a Windows tab on ConHost, and refuses there
// a command line over 8,191 characters, its own part included: a longer one reads the command from a file (text), as a block is read.
const CONHOST_ROOM = 7_000
export function tabLaunch(platform: string, command: string, o: { ticket: string; file: string }): { executable: string; args: string[]; text?: string } {
  const direct = shellLaunch(platform, command, { ticket: o.ticket, interactive: true })
  if (platform !== 'win32' || [direct.executable, ...direct.args].join(' ').length <= CONHOST_ROOM) return direct
  return { ...blockLaunch(platform, { shell: 'powershell', program: POWERSHELL, command, ...o }), text: asFile('powershell', command) }
}

// The Play button of a code block (G13): the click was the owner's yes, so there is no card, and it runs only in a tab they see. The run
// is not one of the chat's: read_terminal never gives its output to the agent.
export async function runBlock(app: App, o: { shell: Shell; program: string; command: string; cwd: string }): Promise<void> {
  if (!hasPlugin(app)) throw new Error('The Terminal plugin is off, so nothing was run. Turn it on in Settings, Community plugins, or copy the block.')
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- security-ok: only asked whether it is a folder
  if ((await stat(o.cwd).catch(() => undefined))?.isDirectory() !== true) throw new Error("The chat's folder is not there, so nothing was run.")
  const stem = join(tmpdir(), `lean-gate-block-${randomBytes(12).toString('hex')}`)
  const ticket = `${stem}.ticket`
  const file = `${stem}.${EXT[o.shell]}`
  /* eslint-disable security/detect-non-literal-fs-filename -- security-ok: new random names in the temp folder */
  await writeFile(ticket, '', { flag: 'wx' })
  await writeFile(file, asFile(o.shell, o.command), { flag: 'wx', mode: 0o600 })
  const drop = async (): Promise<void> => void (await Promise.all([ticket, file].map(f => unlink(f).catch(() => undefined))))
  /* eslint-enable security/detect-non-literal-fs-filename */
  try {
    const { executable, args } = blockLaunch(process.platform, { ...o, file, ticket })
    const title = o.command.trim().split('\n')[0]?.replace(/\s+/g, ' ').slice(0, 60) || 'code block'
    const { emulator } = await openTab(app, { executable: normalize(executable), args, cwd: o.cwd, title })
    // The script removes both itself; this is for a tab closed before it got there.
    void Promise.resolve(emulator.pseudoterminal)
      .then(pty => pty.onExit)
      .then(drop, drop)
  } catch (error) {
    await drop()
    throw error
  }
}

export function createTerminalTools(app: App): TerminalTools & RunControls {
  const runs = new Map<string, Run>()
  let count = 0
  const listeners = new Set<() => void>()
  const changed = (): void => {
    for (const listener of [...listeners]) listener()
  }
  // Obsidian quitting does not end a child process by itself on Windows.
  const quit = (): void => void stopBackground()
  const stopRun = (run: Run): boolean => {
    if (run.child === undefined || !kill(run.child)) return false
    run.stopped = true
    return true
  }
  const stopBackground = (): number => {
    window.removeEventListener('beforeunload', quit)
    return [...runs.values()].filter(stopRun).length
  }

  const state = (run: Run): RunInfo => {
    if (run.leaf !== undefined && !app.workspace.getLeavesOfType(VIEW).includes(run.leaf)) return { ...run.info, state: 'closed' }
    return { ...run.info }
  }

  const ended = (run: Run, exit: number | string): void => {
    run.info.state = 'done'
    run.info.exit = run.stopped === true ? 'stopped' : exit
    changed()
  }

  async function inTab(run: Run): Promise<void> {
    const ticket = join(tmpdir(), `lean-gate-run-${randomBytes(12).toString('hex')}`)
    const file = `${ticket}.ps1`
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- security-ok: a new random name in the temp folder
    await writeFile(ticket, '', { flag: 'wx' })
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- security-ok: the file made above and the one beside it
    const drop = async (): Promise<void> => void (await Promise.all([ticket, file].map(f => unlink(f).catch(() => undefined))))
    try {
      const { executable, args, text } = tabLaunch(process.platform, run.info.command, { ticket, file })
      // eslint-disable-next-line security/detect-non-literal-fs-filename -- security-ok: beside the file made above
      if (text !== undefined) await writeFile(file, text, { flag: 'wx', mode: 0o600 })
      const { leaf, emulator } = await openTab(app, { executable, args, cwd: run.info.cwd, title: run.info.title })
      run.leaf = leaf
      const terminal = emulator.terminal
      let last = ''
      run.output = () => {
        try {
          last = screenText(terminal.buffer.active)
        } catch {
          // A closed tab's screen may be gone: what was seen last is given.
        }
        return last
      }
      void Promise.resolve(emulator.pseudoterminal)
        .then(pty => pty.onExit)
        .then(
          code => {
            run.output()
            ended(run, code)
            // For a tab closed before its script removed them: a command stays in the temp folder no longer than its run.
            void drop()
          },
          (error: unknown) => {
            ended(run, `did not start: ${said(error)}`)
            void drop()
          },
        )
    } catch (error) {
      await drop()
      throw error
    }
  }

  function inBackground(run: Run): void {
    const { executable, args } = shellLaunch(process.platform, run.info.command)
    let out = ''
    const keep = (chunk: string): void => {
      out = (out + chunk).slice(-MAX_KEPT)
    }
    // security-ok: a fixed shell; the command is what the chat asked to run, which is what this tool is for
    const child = spawn(executable, args, { cwd: run.info.cwd, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true, detached: process.platform !== 'win32' })
    child.stdout?.setEncoding('utf8').on('data', keep)
    child.stderr?.setEncoding('utf8').on('data', keep)
    child.on('error', error => {
      keep(`\n${error.message}`)
      ended(run, 'did not start')
    })
    child.on('exit', (code, signal) => ended(run, code ?? signal ?? 'unknown'))
    run.child = child
    run.info.pid = child.pid
    window.addEventListener('beforeunload', quit)
    run.output = () => plain(out)
  }

  function kill(child: ChildProcess): boolean {
    if (child.pid === undefined || child.exitCode !== null || child.signalCode !== null) return false
    // The whole tree: a dev server's own children would go on otherwise.
    if (process.platform === 'win32') execFile(`${SYSTEM32}\\taskkill.exe`, ['/PID', String(child.pid), '/T', '/F'], () => undefined)
    else {
      try {
        process.kill(-child.pid, 'SIGTERM')
      } catch {
        child.kill()
      }
    }
    return true
  }

  return {
    async run(key, o) {
      if (o.command.includes('\0')) throw new Error('The command holds a zero byte.')
      const going = [...runs.values()].filter(r => r.key === key && state(r).state === 'running').length
      if (going >= MAX_RUNNING) throw new Error(`This chat already has ${MAX_RUNNING} runs going. Close a tab or wait for one to end.`)
      const id = `run-${++count}`
      const run: Run = { key, info: { id, title: o.title, command: o.command, cwd: o.cwd, where: hasPlugin(app) ? 'tab' : 'background', state: 'running' }, output: () => '' }
      if (run.info.where === 'tab') await inTab(run)
      else inBackground(run)
      runs.set(id, run)
      changed()
      return state(run)
    },

    async read(key, id, lines) {
      const run = runs.get(id)
      if (run === undefined || run.key !== key) return undefined
      return { info: state(run), text: lastLines(run.output(), lines) }
    },

    list: key => [...runs.values()].filter(r => r.key === key).map(state),

    stopBackground,

    stop(key, id) {
      const run = runs.get(id)
      return run !== undefined && run.key === key && stopRun(run)
    },

    async reveal(key, id) {
      const run = runs.get(id)
      if (run?.key === key && run.leaf !== undefined) await app.workspace.revealLeaf(run.leaf)
    },

    onChange(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
  }
}
