// Pure helpers for `lean-gate start`, `gain` and `tokens` (4.0 P8, ported from bin/lean-gate): the short system prompt, the tools,
// bash's printf %q for the dry run, the state file to name, and the gain table. The files and the program are the CLI's
// (core/start-cli.mjs, gain-cli.mjs, tokens-cli.mjs).
import { awkNum, byteCompare, records } from './shellbits.js'

const encoder = new TextEncoder()

// bash printf %q: a backslash before every character the shell reads as its own; $'...' when a control character is in the word.
const isControl = (ch: string): boolean => {
  const code = ch.codePointAt(0) ?? 0
  return code < 32 || code === 127
}
const CONTROL_NAMES = new Map([[7, 'a'], [8, 'b'], [9, 't'], [10, 'n'], [11, 'v'], [12, 'f'], [13, 'r'], [27, 'E']])

export function shQuote(word: string): string {
  if (word === '') return "''"
  if ([...word].some(isControl)) {
    let out = ''
    for (const ch of word) {
      const code = ch.codePointAt(0) ?? 0
      if (ch === "'" || ch === '\\') out += `\\${ch}`
      else if (isControl(ch)) out += `\\${CONTROL_NAMES.get(code) ?? code.toString(8).padStart(3, '0')}`
      else out += ch
    }
    return `$'${out}'`
  }
  let out = word.replace(/[ !"$&'()*,;<>?[\\\]^`{|}]/g, '\\$&')
  if (out.startsWith('#') || out.startsWith('~')) out = `\\${out}`
  return out.replace(/([:=])~/g, '$1\\~')
}

export const START_SETTINGS = '{"outputStyle":"default","enabledPlugins":{"ponytail@ponytail":false}}'

// The tools and whether slash commands stay off, from the --with words (a word counts when it stands alone in the joined list).
export function startTools(withs: string[]): { tools: string; noSlash: boolean } {
  const joined = ` ${withs.map(word => ` ${word}`).join('')} `
  const has = (word: string): boolean => joined.includes(` ${word} `)
  return { tools: `Bash,Read,Edit,Write${has('search') ? ',Grep,Glob' : ''}${has('agents') ? ',Agent' : ''}`, noSlash: !has('wp') }
}

// The state file the prompt names: the first that is there, in this order; a name ending in -HANDOFF.md (by byte order) last.
export function stateFile(has: (name: string) => boolean, topNames: string[]): string | undefined {
  const dated = topNames.filter(name => name.endsWith('-HANDOFF.md') && !name.startsWith('.')).sort(byteCompare)[0]
  return ['docs/HANDOFF.md', 'docs/STATE.md', 'HANDOFF.md', 'STATE.md', ...(dated === undefined ? [] : [dated])].find(has)
}

// The prompt file's name: the folder with every other byte a hyphen (the shell's sed did it per byte).
export function promptName(top: string): string {
  let out = ''
  for (const byte of encoder.encode(top)) {
    const ok = (byte >= 0x30 && byte <= 0x39) || (byte >= 0x41 && byte <= 0x5a) || (byte >= 0x61 && byte <= 0x7a)
    out += ok ? String.fromCharCode(byte) : '-'
  }
  return `${out}.md`
}

export function startPrompt(top: string, tools: string, state: string | undefined): string {
  return [
    `You are Claude Code, a coding agent for the owner, working in ${top}. Tools: ${tools.replace(/,/g, ', ')}.`,
    state === undefined ? 'This folder has no state file: ask what the task is.' : `Start by reading the Next section of ${top}/${state}, then only what the task needs.`,
    'Read with grep and line ranges, not whole files. Keep replies short and plain; no em dashes.',
    'Make the smallest complete change: reuse what exists, add nothing unasked, never cut validation, security or error handling.',
    "Before saying done, question it: re-check this turn's evidence (tests run, output read, diff seen) and say what was not checked.",
    'Ask before commit, push, delete, publish or any change outside this folder. No attribution lines in commits.',
  ].map(line => `${line}\n`).join('')
}

export function startArgs(promptFile: string, tools: string, noSlash: boolean): string[] {
  return ['--system-prompt-file', promptFile, '--strict-mcp-config', ...(noSlash ? ['--disable-slash-commands'] : []), '--disallowedTools', 'EndConversation', '--settings', START_SETTINGS, '--tools', tools]
}

// What --dry-run prints: the prompt's size, and the command as the shell would have it typed (a space after every word).
export const dryRunLines = (promptFile: string, promptBytes: number, program: string, args: string[]): string[] => [
  `prompt: ${promptFile} (about ${Math.floor(promptBytes / 4)} tokens)`,
  [program, ...args].map(word => `${shQuote(word)} `).join(''),
]

// `lean-gate tokens`: the first word picks the form; options alone are the report's; any other word is refused.
export function tokensForm(args: string[]): { form: 'report' | 'line' | 'ledger' | 'bad'; rest: string[] } {
  const first = args[0] ?? 'report'
  if (first === '--line') return { form: 'line', rest: args.slice(1) }
  if (first === 'report' || first === 'ledger') return { form: first, rest: args.slice(1) }
  return first.startsWith('-') ? { form: 'report', rest: args } : { form: 'bad', rest: args.slice(1) }
}

// The gain table, as awk printed it: every row of the log with the change of its project's tokens since the project's row before.
// A field the line lacks is empty and a number is read as awk reads one.
export function gainRows(log: string): string[] {
  const previous = new Map<string, number>()
  return records(log).map(line => {
    const [date = '', project = '', auto = '', hook = ''] = line.split('\t')
    const now = awkNum(auto)
    const change = previous.has(project) ? now - (previous.get(project) ?? 0) : 0
    previous.set(project, now)
    return `${date}\t${project}\t${auto}\t${hook}\t${change < 0 ? '-' : '+'}${Math.abs(Math.trunc(change))}`
  })
}
