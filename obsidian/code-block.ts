// What Play on a code block of an answer does (G13), without Obsidian or node: the shell the block's language names, what would run
// (a console block: what follows its `$ ` prompts, and only when that is certain) and where that shell is on this PC.
import { HIDDEN, visible } from './chat-map'
import { findBash, onPath, slash, type Machine } from './lean'

export type Shell = 'bash' | 'zsh' | 'powershell' | 'pwsh' | 'cmd' | 'batch'

// `sh` runs in bash. A `bat` block is a batch file; a `cmd` block is lines as typed at the prompt, where `%i` and npm's shim work.
const SHELLS = new Map<string, Shell>([
  ['bash', 'bash'], ['sh', 'bash'], ['shell', 'bash'], ['console', 'bash'], ['terminal', 'bash'], ['zsh', 'zsh'],
  ['powershell', 'powershell'], ['ps1', 'powershell'], ['pwsh', 'pwsh'], ['cmd', 'cmd'], ['bat', 'batch'],
])
const TRANSCRIPTS = new Set(['console', 'terminal'])

export const shellOf = (lang: string): Shell | undefined => SHELLS.get(lang.toLowerCase())

// picked: only some lines of the block run, so they are shown. why: Play does not run it; shown: the text with its hidden characters.
export type Play = { run: string; picked: boolean } | { why: string; shown?: string }

const HIDDEN_WHY = 'Not run: this block holds hidden or direction-changing characters, so it may not run what it shows. With them written out:'
const UNSURE = 'Play is off: it is not certain which lines here are commands. Copy the ones you need.'

// A Windows console's prompts (PS C:\x> and C:\x>): run whole, the > after them would write files.
// eslint-disable-next-line security/detect-unsafe-regex -- security-ok: one repetition per part, read once from each line's start
const WINDOWS_PROMPT = /^(?:PS(?: (?:[A-Za-z]:|\/)[^>\n]*)?>|[A-Za-z]:\\(?:[^<>|"\n]*[^ <>|"\n])?>)/m
// Prompts of other shells, which are not picked apart here.
const OTHER_PROMPT = /^[\u276f\u279c%] /m
const PROMPT = /^\$(?: |$)/
// A command that goes on on the next line, which a transcript does not mark for sure.
const INCOMPLETE = /(?:\||&&|[({]|(?:^|\s)(?:do|then|else|in))\s*$/

// Whether every quote of a shell command is closed; a # after a space, outside quotes, starts a comment.
function quotesClosed(s: string): boolean {
  let quote = ''
  for (let i = 0; i < s.length; i++) {
    const c = s.charAt(i)
    if (c === '\\' && quote !== "'") i++
    else if (quote !== '') {
      if (c === quote) quote = ''
    } else if (c === '"' || c === "'") quote = c
    else if (c === '#' && (i === 0 || /\s/.test(s.charAt(i - 1)))) {
      const end = s.indexOf('\n', i)
      if (end < 0) break
      i = end
    }
  }
  return quote === ''
}

// An odd number of backslashes at the end joins the next line. Counted, not matched: a long run of them would stall a pattern.
function continued(command: string): boolean {
  let n = 0
  while (command.charAt(command.length - 1 - n) === '\\') n++
  return n % 2 === 1
}

// The commands of a transcript: what follows each `$ `, a command ending in a backslash with its next line. undefined: not certain.
function promptCommands(lines: string[]): string | undefined {
  const commands: string[] = []
  for (let i = 0; i < lines.length; i++) {
    const line = lines.at(i) ?? ''
    if (!PROMPT.test(line)) continue
    let command = line.slice(2)
    while (continued(command)) {
      const next = lines.at(++i)
      // A line starting with > is a redirect or the shell's own continuation mark: which one is not known.
      if (next === undefined || next.startsWith('>') || PROMPT.test(next)) return undefined
      command += `\n${next}`
    }
    if (command.includes('<<') || INCOMPLETE.test(command) || !quotesClosed(command)) return undefined
    if (command.trim() !== '') commands.push(command)
  }
  return commands.length === 0 ? undefined : commands.join('\n')
}

// undefined: not a shell block, so there is no Play and nothing to say.
export function playOf(lang: string, text: string): Play | undefined {
  const shell = shellOf(lang)
  if (shell === undefined || text.trim() === '') return undefined
  if (HIDDEN.test(text)) return { why: HIDDEN_WHY, shown: visible(text) }
  if (WINDOWS_PROMPT.test(text)) return { why: UNSURE }
  const lines = text.split('\n')
  // The first line that says something. A > there is a prompt of another kind: run whole, it would write a file.
  const first = lines.find(l => l.trim() !== '' && !l.startsWith('#'))
  if (first?.startsWith('> ') === true) return { why: UNSURE }
  if (shell !== 'bash' && shell !== 'zsh') return { run: text, picked: false }
  if (OTHER_PROMPT.test(text)) return { why: UNSURE }
  // In a script a `$ ` is a prompt only when the block is a transcript.
  const starts = first !== undefined && PROMPT.test(first)
  const transcript = TRANSCRIPTS.has(lang.toLowerCase())
  if (transcript ? !lines.some(l => PROMPT.test(l)) : !starts) {
    // A console block without prompts may be output alone; a line starting with > (npm prints them) would then empty a file.
    return transcript && lines.some(l => l.startsWith('>')) ? { why: UNSURE } : { run: text, picked: false }
  }
  // Output cannot come before the first command.
  const run = starts ? promptCommands(lines) : undefined
  return run === undefined ? { why: UNSURE } : { run, picked: true }
}

const absolute = (path: string | undefined): string | undefined => (path !== undefined && /^(?:[A-Za-z]:)?\//.test(path) ? path : undefined)

// Where the shell is on this PC; undefined: not there. On Windows bash is Git's: System32's bash.exe is the Linux subsystem's.
export function programOf(shell: Shell, m: Machine): string | undefined {
  const win = m.platform === 'win32'
  // A relative entry of PATH would be looked up in the chat's folder, so only full paths count.
  const onIt = (name: string): string | undefined => absolute(onPath(name, m.env, m.platform, m.isFile))
  const first = (...paths: (string | undefined)[]): string | undefined => paths.find(p => p !== undefined && m.isFile(p))
  const system = `${slash(m.env.SystemRoot ?? 'C:/Windows')}/System32`
  switch (shell) {
    case 'bash': {
      if (!win) return first('/bin/bash', onIt('bash'))
      // Git in a folder of its own choosing: its git.exe is on PATH, and bash.exe is beside it.
      const git = onIt('git')?.replace(/\/(?:cmd|bin|mingw64\/bin)\/git(?:\.exe)?$/i, '')
      return absolute(findBash('', m)) ?? first(git === undefined ? undefined : `${git}/bin/bash.exe`)
    }
    case 'zsh':
      return win ? first(onIt('zsh')) : first('/bin/zsh', onIt('zsh'))
    case 'powershell':
      return win ? first(`${system}/WindowsPowerShell/v1.0/powershell.exe`) : first(onIt('pwsh'))
    case 'pwsh':
      return first(onIt('pwsh'), win ? `${slash(m.env.ProgramFiles ?? 'C:/Program Files')}/PowerShell/7/pwsh.exe` : '/usr/local/bin/pwsh')
    case 'cmd':
    case 'batch':
      return win ? first(`${system}/cmd.exe`) : undefined
  }
}
