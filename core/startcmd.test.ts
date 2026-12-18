import { expect, test } from 'claude-code/testing'

import { dryRunLines, gainRows, promptName, shQuote, startArgs, startPrompt, startTools, stateFile, tokensForm } from './startcmd'

test('P8 start: shQuote is bash printf %q (what the shell reads as its own gets a backslash, a control character gets $\'...\')', () => {
  expect(shQuote('a b')).toBe('a\\ b')
  expect(shQuote('Bash,Read,Edit,Write')).toBe('Bash\\,Read\\,Edit\\,Write')
  expect(shQuote('{"a":1}')).toBe('\\{\\"a\\":1\\}')
  expect(shQuote('C:/Users/x y/z')).toBe('C:/Users/x\\ y/z')
  expect(shQuote("it's")).toBe("it\\'s")
  expect(shQuote('a(b)*?[c]!$`\\|;&<>^')).toBe('a\\(b\\)\\*\\?\\[c\\]\\!\\$\\`\\\\\\|\\;\\&\\<\\>\\^')
  expect(shQuote('')).toBe("''")
  expect(shQuote('-x=y@z%w+v.u_t')).toBe('-x=y@z%w+v.u_t')
  expect(shQuote('\u00e9')).toBe('\u00e9')
})

test('P8 start: a tilde or a hash is quoted only where the shell would read it, a control character in $\'...\' form', () => {
  expect(shQuote('a~b#c')).toBe('a~b#c')
  expect(shQuote('~x')).toBe('\\~x')
  expect(shQuote('#x')).toBe('\\#x')
  expect(shQuote('a:~b')).toBe('a:\\~b')
  expect(shQuote('a=~b')).toBe('a=\\~b')
  expect(shQuote('x\ny')).toBe("$'x\\ny'")
  expect(shQuote('a\tb')).toBe("$'a\\tb'")
  expect(shQuote('\u0001')).toBe("$'\\001'")
  expect(shQuote("a'b\n")).toBe("$'a\\'b\\n'")
})

test('P8 start: the tools and the slash commands follow --with, a word counts when it stands alone', () => {
  expect(startTools([])).toEqual({ tools: 'Bash,Read,Edit,Write', noSlash: true })
  expect(startTools(['search', 'agents', 'wp'])).toEqual({ tools: 'Bash,Read,Edit,Write,Grep,Glob,Agent', noSlash: false })
  expect(startTools(['agents wp'])).toEqual({ tools: 'Bash,Read,Edit,Write,Agent', noSlash: false })
  expect(startTools(['searching', 'bogus'])).toEqual({ tools: 'Bash,Read,Edit,Write', noSlash: true })
})

test('P8 start: the state file is the first of the usual names, else the first one ending in -HANDOFF.md by byte order', () => {
  const has = (names: string[]) => (name: string) => names.includes(name)
  expect(stateFile(has(['STATE.md', 'docs/STATE.md']), [])).toBe('docs/STATE.md')
  expect(stateFile(has(['HANDOFF.md', 'docs/HANDOFF.md']), [])).toBe('docs/HANDOFF.md')
  expect(stateFile(has(['b-HANDOFF.md', 'a-HANDOFF.md']), ['b-HANDOFF.md', 'a-HANDOFF.md', '.c-HANDOFF.md'])).toBe('a-HANDOFF.md')
  expect(stateFile(has(['b-HANDOFF.md']), ['a-HANDOFF.md', 'b-HANDOFF.md'])).toBeUndefined()
  expect(stateFile(has([]), [])).toBeUndefined()
})

test('P8 start: the prompt names the folder, the tools and the state file; its file is named for the folder', () => {
  const text = startPrompt('E:/x y', 'Bash,Read', 'docs/HANDOFF.md')
  expect(text.split('\n')).toHaveLength(7)
  expect(text.startsWith('You are Claude Code, a coding agent for the owner, working in E:/x y. Tools: Bash, Read.\nStart by reading the Next section of E:/x y/docs/HANDOFF.md, then only what the task needs.\n')).toBe(true)
  expect(startPrompt('/a', 'Bash', undefined).split('\n')[1]).toBe('This folder has no state file: ask what the task is.')
  expect(promptName('E:/Claude Sessions/x')).toBe('E--Claude-Sessions-x.md')
  expect(promptName('caf\u00e9')).toBe('caf--.md')
})

test('P8 start: the dry run prints the size and the command with a space after every word', () => {
  const args = startArgs('/p/f.md', 'Bash,Read', true)
  expect(args).toEqual(['--system-prompt-file', '/p/f.md', '--strict-mcp-config', '--disable-slash-commands', '--disallowedTools', 'EndConversation', '--settings', '{"outputStyle":"default","enabledPlugins":{"ponytail@ponytail":false}}', '--tools', 'Bash,Read'])
  expect(startArgs('/p/f.md', 'Bash', false)).not.toContain('--disable-slash-commands')
  const lines = dryRunLines('/p/f.md', 603, 'C:/bin/claude.exe', startArgs('/p/f.md', 'Bash,Read', false))
  expect(lines[0]).toBe('prompt: /p/f.md (about 150 tokens)')
  expect(lines[1]?.startsWith('C:/bin/claude.exe --system-prompt-file /p/f.md --strict-mcp-config --disallowedTools EndConversation --settings \\{')).toBe(true)
  expect(lines[1]?.endsWith('--tools Bash\\,Read ')).toBe(true)
})

test('P8 tokens: the first word picks the form, options alone are the report, any other word is refused', () => {
  expect(tokensForm([])).toEqual({ form: 'report', rest: [] })
  expect(tokensForm(['report', '--days', '7'])).toEqual({ form: 'report', rest: ['--days', '7'] })
  expect(tokensForm(['--days', '7'])).toEqual({ form: 'report', rest: ['--days', '7'] })
  expect(tokensForm(['--line', '--days', '7'])).toEqual({ form: 'line', rest: ['--days', '7'] })
  expect(tokensForm(['ledger', '--n', '5'])).toEqual({ form: 'ledger', rest: ['--n', '5'] })
  expect(tokensForm(['bogus', 'x'])).toEqual({ form: 'bad', rest: ['x'] })
})

test('P8 gain: each row shows the change since the project row before it, and a short or odd line is read as awk read it', () => {
  const log = ['2026-12-01\tp\t100\t20', '2026-12-02\tq\t50\t20', '2026-12-03\tp\t90\t21', '2026-12-04\tp\t90\t21'].join('\n')
  expect(gainRows(`${log}\n`)).toEqual([
    '2026-12-01\tp\t100\t20\t+0',
    '2026-12-02\tq\t50\t20\t+0',
    '2026-12-03\tp\t90\t21\t-10',
    '2026-12-04\tp\t90\t21\t+0',
  ])
  expect(gainRows('')).toEqual([])
  expect(gainRows('x\n\n2026\tp\t5abc\t1')).toEqual(['x\t\t\t\t+0', '\t\t\t\t+0', '2026\tp\t5abc\t1\t+0'])
})
