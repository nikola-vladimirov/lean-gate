import { expect, test } from 'claude-code/testing'

import { parseMd, type MdBlock } from './chat-view-parts'
import { playOf, programOf, shellOf } from './code-block'

const code = (md: string): Extract<MdBlock, { t: 'code' }>[] => parseMd(md).filter(b => b.t === 'code')
const why = (lang: string, text: string): string => {
  const plan = playOf(lang, text)
  return plan === undefined || !('why' in plan) ? '' : plan.why
}

test('code: only a shell language gets Play, each in its own shell', () => {
  expect(['bash', 'sh', 'shell', 'console', 'terminal', 'Bash'].map(shellOf)).toEqual(['bash', 'bash', 'bash', 'bash', 'bash', 'bash'])
  expect(['zsh', 'powershell', 'PowerShell', 'ps1', 'pwsh', 'cmd', 'bat'].map(shellOf)).toEqual(['zsh', 'powershell', 'powershell', 'powershell', 'pwsh', 'cmd', 'batch'])
  for (const lang of ['', 'js', 'text', 'python', 'sh-session', 'constructor', '__proto__', 'toString']) expect(shellOf(lang)).toBe(undefined)
  expect(playOf('js', 'rm -rf /')).toBe(undefined)
  expect(playOf('bash', ' \n ')).toBe(undefined)
})

test('code: a script runs as it is, every line, quote and backslash of it', () => {
  const script = 'set -e\n  cd "a b" && echo \'c\\d\'\ncat <<EOF\n$ not a prompt\nEOF\n> empty-this-file'
  expect(playOf('bash', script)).toEqual({ run: script, picked: false })
  const ps = "$ErrorActionPreference = 'Stop'\n$x = \"C:\\tools\"\nC:\\tools\\a.exe > out.txt\nGet-ChildItem |\n% { $_.Name }"
  expect(playOf('powershell', ps)).toEqual({ run: ps, picked: false })
  expect(playOf('console', 'npm install\nnpm run build')).toEqual({ run: 'npm install\nnpm run build', picked: false })
})

test('code: a console block runs only what follows its prompts', () => {
  expect(playOf('console', '$ npm test\n\n> lean-gate@5.0.1 test\n> node io-check.mjs\nok\n$ git status  # see what changed\nclean')).toEqual({ run: 'npm test\ngit status  # see what changed', picked: true })
  expect(playOf('terminal', '# install\n$ docker run \\\n    --rm \\\n    image\ndone')).toEqual({ run: 'docker run \\\n    --rm \\\n    image', picked: true })
  // a bash block that is a transcript is read the same way, and its output is left out
  expect(playOf('bash', '$ ls\nrm.txt\n$ pwd')).toEqual({ run: 'ls\npwd', picked: true })
  expect(playOf('shell', "$ npm test # don't stop")).toEqual({ run: "npm test # don't stop", picked: true })
})

test('code: where it is not certain which lines are commands there is no Play', () => {
  const unsure = [
    '$ cat <<EOF\nhi\nEOF',
    '$ echo "a\nb"',
    '$ ls |\nsort',
    '$ for f in *; do\necho $f\ndone',
    '$ git add . &&\ngit commit',
    '$ echo x \\\n> y',
    '$ echo x \\',
    'output first\n$ ls',
    '$ \n$',
    'added 1 package\n> pkg@1.0.0 build',
    'user@host:~$ make\n% make',
  ]
  for (const text of unsure) expect(why('console', text)).toContain('not certain')
  // prompts of a Windows console: run whole, their > would write files
  for (const text of ['PS C:\\Users\\me> dir', 'PS> dir', 'C:\\Users\\me>dir', 'C:\\>ver']) {
    for (const lang of ['console', 'powershell', 'cmd']) expect(why(lang, text)).toContain('not certain')
  }
  // a > as the prompt, in any shell; further down it is a script's own line
  for (const lang of ['bash', 'zsh', 'cmd', 'bat', 'powershell']) expect(why(lang, '# install\n> npm install')).toContain('not certain')
  expect(playOf('bash', 'cat <<EOF\n> quoted\nEOF')).toEqual({ run: 'cat <<EOF\n> quoted\nEOF', picked: false })
})

test('code: hidden and direction-changing characters are written out and nothing runs', () => {
  for (const c of ['\u202e', '\u2066', '\u200b', '\ufeff', '\u001b', '\u0000', '\u00ad', '\u3164', '\u{e0041}']) {
    const plan = playOf('bash', `echo a${c}b`)
    expect(plan !== undefined && 'why' in plan && plan.why.includes('hidden')).toBe(true)
    expect(plan !== undefined && 'why' in plan ? plan.shown : '').toBe(`echo a\\u{${c.codePointAt(0)?.toString(16)}}b`)
  }
  // in a console block's output too
  expect(why('console', '$ ls\n\u001b[32mok\u001b[0m')).toContain('hidden')
  expect(playOf('sh', 'a\tb\nc')).toEqual({ run: 'a\tb\nc', picked: false })
})

test('code: the block is exactly the text to copy, without the indentation of its fence or an added line end', () => {
  const block = '1. Run this:\n\n   ```bash\n   echo "a\\\\b" \'c\'\n     two more spaces  \n\ttab\n   ```\n'
  expect(code(block)).toEqual([{ t: 'code', lang: 'bash', s: 'echo "a\\\\b" \'c\'\n  two more spaces  \n\ttab' }])
  expect(code('```sh\r\nx\r\ny\r\n```\r\n')).toEqual([{ t: 'code', lang: 'sh', s: 'x\ny' }])
  expect(code('```\n  kept\n```')[0]?.s).toBe('  kept')
  expect(code('~~~bat\n@echo off\n~~~')[0]?.s).toBe('@echo off')
})

test('code: a block is open until its closing fence has come, so half a command has no Play', () => {
  const whole = '```bash\nrm -r build\n```\n'
  const openness = Array.from({ length: whole.length }, (_, n) => code(whole.slice(0, n + 1))[0]?.open ?? (code(whole.slice(0, n + 1)).length === 0 ? 'no block' : 'closed'))
  expect(openness.indexOf('closed')).toBe('```bash\nrm -r build\n```'.length - 1)
  expect(openness.slice(openness.indexOf(true), openness.indexOf('closed')).every(o => o === true)).toBe(true)
  // still streaming: the text's last line end is not a line of the code yet
  expect(code('```bash\nnpm i\n')[0]).toEqual({ t: 'code', lang: 'bash', s: 'npm i', open: true })
  // two backticks do not close it, and a longer fence holds a shorter one
  expect(code('```sh\nx\n``')[0]?.open).toBe(true)
  expect(code('````sh\n```\nx\n```\n````')[0]).toEqual({ t: 'code', lang: 'sh', s: '```\nx\n```' })
})

test('code: the shell is the one the block names, found on this PC, and never the Linux subsystem', () => {
  const on = (platform: string, files: string[], env: Record<string, string> = {}) => ({ platform, env, home: '', isFile: (p: string) => files.includes(p) })
  const git = 'C:/Program Files/Git/bin/bash.exe'
  const win = { SystemRoot: 'C:\\Windows', ProgramFiles: 'C:\\Program Files', PATH: '.;C:\\Windows\\System32' }
  const system = 'C:/Windows/System32'
  const files = [git, `${system}/bash.exe`, `${system}/cmd.exe`, `${system}/WindowsPowerShell/v1.0/powershell.exe`]
  expect(programOf('bash', on('win32', files, win))).toBe(git)
  expect(programOf('bash', on('win32', [`${system}/bash.exe`], win))).toBe(undefined)
  expect(programOf('powershell', on('win32', files, win))).toBe(`${system}/WindowsPowerShell/v1.0/powershell.exe`)
  expect(programOf('cmd', on('win32', files, win))).toBe(`${system}/cmd.exe`)
  expect(programOf('batch', on('win32', files, win))).toBe(`${system}/cmd.exe`)
  expect(programOf('zsh', on('win32', files, win))).toBe(undefined)
  expect(programOf('pwsh', on('win32', files, win))).toBe(undefined)
  expect(programOf('pwsh', on('win32', ['C:/Program Files/PowerShell/7/pwsh.exe'], win))).toBe('C:/Program Files/PowerShell/7/pwsh.exe')
  // Git in a folder of its own: found by its git.exe on PATH, never by a relative entry
  const own = { ...win, PATH: 'D:\\tools\\Git\\cmd' }
  expect(programOf('bash', on('win32', ['D:/tools/Git/cmd/git.exe', 'D:/tools/Git/bin/bash.exe'], own))).toBe('D:/tools/Git/bin/bash.exe')
  expect(programOf('pwsh', on('win32', ['./pwsh.exe'], win))).toBe(undefined)
  expect(programOf('bash', on('linux', ['/bin/bash']))).toBe('/bin/bash')
  expect(programOf('zsh', on('linux', ['/bin/bash']))).toBe(undefined)
  expect(programOf('powershell', on('linux', ['/opt/pwsh/pwsh'], { PATH: '/opt/pwsh' }))).toBe('/opt/pwsh/pwsh')
  expect(programOf('cmd', on('linux', ['/bin/bash']))).toBe(undefined)
})
