import { expect, test } from 'claude-code/testing'

import { isPlaceholder as coreIsPlaceholder, placeholderTitle as coreTitle } from '../core/placeholders'
import {
  DEFAULT_SETTINGS,
  carefulWord,
  checkWord,
  describeHelper,
  filterMatchers,
  findBash,
  inFolder,
  indexVault,
  isExcluded,
  isLocalUrl,
  isModelId,
  isPlaceholder,
  jobOf,
  kindWord,
  launchFor,
  mapLimit,
  onPath,
  oneLine,
  placeholderTitle,
  plural,
  probeFor,
  projectStatusArgs,
  readSettings,
  resolveWhere,
  runArgs,
  signInFor,
  statusWord,
  verdictArgs,
  type Machine,
} from './lean'

const JOB = '2026-12-17-fix-login'

test('P5: a verdict is built only for a real job folder and a word lean-gate knows; Fix and Redo need a reason', () => {
  expect(verdictArgs(JOB, 'accepted')).toEqual(['job', 'verdict', JOB, 'accepted'])
  expect(verdictArgs(JOB, 'fixed', '  moved the check\n into  the file ')).toEqual(['job', 'verdict', JOB, 'fixed', 'moved the check into the file'])
  expect(verdictArgs(JOB, 'accepted', 'looks right')).toEqual(['job', 'verdict', JOB, 'accepted', 'looks right'])
  expect(() => verdictArgs(JOB, 'fixed', 'short')).toThrow('at least 8 characters')
  expect(() => verdictArgs(JOB, 'redone')).toThrow('Say why')
  expect(() => verdictArgs(JOB, 'maybe')).toThrow('Accept, Fix or Redo')
  // A name taken from a note can never become an option, reach another folder or name a part of a job.
  for (const bad of ['--output=x', '-rf', '../x', '2026-12-17-', '2026-12-17-Fix', 'fix-login', 'a b', '']) {
    expect(() => verdictArgs(bad, 'accepted')).toThrow('not a job folder name')
  }
})

test('P5: a run takes a helper id in tool/model form, or none', () => {
  expect(runArgs(JOB)).toEqual(['job', 'run', JOB])
  expect(runArgs(JOB, 'ollama/deepseek-v4.1-flash:cloud')).toEqual(['job', 'run', JOB, 'ollama/deepseek-v4.1-flash:cloud'])
  expect(runArgs(JOB, 'claude@ollama/qwen3:8b')).toEqual(['job', 'run', JOB, 'claude@ollama/qwen3:8b'])
  for (const bad of ['--help', 'ollama', 'ollama/', '/x', 'Ollama/x', 'a@b@c/x', 'ollama/x y', 'ollama/x;rm', 'ollama/$(x)']) {
    expect(() => runArgs(JOB, bad)).toThrow('not a helper id')
    expect(isModelId(bad)).toBe(false)
  }
  expect(() => runArgs('--version', 'ollama/x')).toThrow('not a job folder name')
})

test('P5: the project status command gets a full folder path after --path, never a relative one', () => {
  expect(projectStatusArgs('E:/Claude Sessions TEST/arthdecor')).toEqual(['project', 'status', '--path', 'E:/Claude Sessions TEST/arthdecor'])
  expect(projectStatusArgs('/home/me/p')).toEqual(['project', 'status', '--path', '/home/me/p'])
  for (const bad of ['--path', 'arthdecor', '..\\x', '']) expect(() => projectStatusArgs(bad)).toThrow('not a full folder path')
})

test('P5: oneLine keeps a reason on one line without control characters', () => {
  expect(oneLine('a\r\n\tb\u0000c  d')).toBe('a b c d')
  expect(oneLine('x'.repeat(600)).length).toBe(500)
})

test('P5: saved plugin data may hold two short paths and nothing else', () => {
  expect(readSettings(undefined)).toEqual(DEFAULT_SETTINGS)
  expect(readSettings(null)).toEqual(DEFAULT_SETTINGS)
  expect(readSettings([1])).toEqual(DEFAULT_SETTINGS)
  expect(readSettings({ leanGate: ' E:/x/bin/lean-gate ', bash: 'C:/Git/bin/bash.exe', apiKey: 'secret' })).toEqual({ leanGate: 'E:/x/bin/lean-gate', bash: 'C:/Git/bin/bash.exe' })
  expect(readSettings({ leanGate: 5, bash: 'x'.repeat(501) })).toEqual(DEFAULT_SETTINGS)
})

const SCRIPT = 'C:/Users/me/.claude/plugins/marketplaces/lean-gate/bin/lean-gate'
const GITBASH = 'C:/Program Files/Git/bin/bash.exe'
const machine = (files: string[], over: Partial<Machine> = {}): Machine => ({
  platform: 'win32',
  env: { ProgramFiles: 'C:\\Program Files' },
  home: 'C:\\Users\\me',
  isFile: p => files.includes(p),
  ...over,
})

test('P5: on Windows lean-gate runs through Git Bash: the setting first, then the copy Claude Code keeps, with forward slashes', () => {
  expect(resolveWhere(DEFAULT_SETTINGS, machine([SCRIPT, GITBASH]))).toEqual({ where: { script: SCRIPT, bash: GITBASH } })
  // The owner's path, as a file or as the lean-gate folder, written with backslashes.
  expect(resolveWhere({ leanGate: 'E:\\work\\lean-gate\\bin\\lean-gate', bash: '' }, machine(['E:/work/lean-gate/bin/lean-gate', GITBASH]))).toEqual({ where: { script: 'E:/work/lean-gate/bin/lean-gate', bash: GITBASH } })
  expect(resolveWhere({ leanGate: 'E:/work/lean-gate', bash: '' }, machine(['E:/work/lean-gate/bin/lean-gate', GITBASH]))).toEqual({ where: { script: 'E:/work/lean-gate/bin/lean-gate', bash: GITBASH } })
  // CLAUDE_CONFIG_DIR moves the usual place.
  expect(resolveWhere(DEFAULT_SETTINGS, machine(['D:/cfg/plugins/marketplaces/lean-gate/bin/lean-gate', GITBASH], { env: { CLAUDE_CONFIG_DIR: 'D:\\cfg' } }))).toEqual({ where: { script: 'D:/cfg/plugins/marketplaces/lean-gate/bin/lean-gate', bash: GITBASH } })
})

test('P5: what cannot be started is said in a sentence that names the setting', () => {
  const none = resolveWhere(DEFAULT_SETTINGS, machine([GITBASH]))
  expect('problem' in none && none.problem).toContain('bin/lean-gate')
  const wrong = resolveWhere({ leanGate: 'E:/nope/bin/lean-gate', bash: '' }, machine([GITBASH]))
  expect('problem' in wrong && wrong.problem).toContain('E:/nope/bin/lean-gate')
  const noBash = resolveWhere(DEFAULT_SETTINGS, machine([SCRIPT]))
  expect('problem' in noBash && noBash.problem).toContain('Git Bash was not found')
  // A bare name cannot be started on Windows (a .cmd file needs a shell); elsewhere the system finds it.
  const bareWin = resolveWhere({ leanGate: 'lean-gate', bash: '' }, machine([GITBASH]))
  expect('problem' in bareWin && bareWin.problem).toContain('cannot be started on Windows')
  expect(resolveWhere({ leanGate: 'lean-gate', bash: '' }, machine([], { platform: 'linux' }))).toEqual({ where: { script: 'lean-gate', bash: '' } })
})

test('P5: Git Bash is looked for in its usual places and the Linux subsystem bash is never used', () => {
  const wsl = 'C:/Windows/System32/bash.exe'
  expect(findBash('', machine([wsl]))).toBeUndefined()
  expect(findBash('', machine([wsl, GITBASH]))).toBe(GITBASH)
  expect(findBash('', machine(['D:/Git/bin/bash.exe', GITBASH], { env: { CLAUDE_CODE_GIT_BASH_PATH: 'D:\\Git\\bin\\bash.exe' } }))).toBe('D:/Git/bin/bash.exe')
  expect(findBash('', machine(['C:/Users/me/AppData/Local/Programs/Git/bin/bash.exe'], { env: { LOCALAPPDATA: 'C:\\Users\\me\\AppData\\Local' } }))).toBe('C:/Users/me/AppData/Local/Programs/Git/bin/bash.exe')
  // The owner's own setting wins, and is refused when there is no such file.
  expect(findBash('E:\\tools\\bash.exe', machine(['E:/tools/bash.exe', GITBASH]))).toBe('E:/tools/bash.exe')
  expect(findBash('E:/tools/bash.exe', machine([GITBASH]))).toBeUndefined()
  expect(findBash('', machine([], { platform: 'darwin' }))).toBe('bash')
})

test('P5: a launch is the program and its arguments, the script first when bash runs it', () => {
  expect(launchFor({ script: SCRIPT, bash: GITBASH }, ['job', 'list'])).toEqual({ file: GITBASH, args: [SCRIPT, 'job', 'list'] })
  expect(launchFor({ script: 'lean-gate', bash: '' }, ['job', 'list'])).toEqual({ file: 'lean-gate', args: ['job', 'list'] })
})

test('P5: onPath finds a program the way the system does, adding .exe and the like on Windows', () => {
  const files = ['C:/Users/me/.local/bin/claude.exe', '/home/me/bin/claude']
  const isFile = (p: string): boolean => files.includes(p)
  expect(onPath('claude', { PATH: 'C:\\Windows;C:\\Users\\me\\.local\\bin\\', PATHEXT: '.COM;.EXE;.CMD' }, 'win32', isFile)).toBe('C:/Users/me/.local/bin/claude.exe')
  expect(onPath('claude', { PATH: '/usr/bin:/home/me/bin' }, 'linux', isFile)).toBe('/home/me/bin/claude')
  expect(onPath('codex', { PATH: '/usr/bin:/home/me/bin' }, 'linux', isFile)).toBeUndefined()
  expect(onPath('claude', {}, 'linux', isFile)).toBeUndefined()
})

test('P5: plain words: how careful, the state of a job and the kind of work; an unknown word keeps its own text', () => {
  expect(['Lean', 'Balanced', 'Quality', 'Local'].map(carefulWord)).toEqual(['Quick', 'Normal', 'Careful', 'Private'])
  expect(carefulWord('Mine')).toBe('Mine')
  expect(carefulWord('constructor')).toBe('constructor')
  expect(['draft', 'running', 'waiting', 'accepted', 'fixed', 'redone', 'failed'].map(statusWord)).toEqual(['Not run yet', 'Running', 'Waiting for you', 'Accepted', 'Fixed by hand', 'Sent back to redo', 'Failed its check'])
  expect(statusWord('toString')).toBe('toString')
  expect(['read', 'code', 'review', 'write'].map(kindWord)).toEqual(['Reading', 'Coding', 'Reviewing', 'write'])
})

test('P5: the check of a job in words, a path inside a vault folder, and a helper in a sentence', () => {
  expect(['pass', 'none', '', 'fail', 'fail: input missing: a.md', 'odd'].map(checkWord)).toEqual(['passed', 'none yet', 'none yet', 'failed', 'failed: input missing: a.md', 'odd'])
  expect(inFolder('', 'docs/BOARD.md')).toBe('docs/BOARD.md')
  expect(inFolder('Groundhogg/x', 'docs/BOARD.md')).toBe('Groundhogg/x/docs/BOARD.md')
  const base = { source: 'built in', detail: '' }
  expect(describeHelper({ ...base, name: 'claude', kind: 'claude' })).toBe('Claude Code on your Claude login')
  expect(describeHelper({ ...base, name: 'claude@ollama', kind: 'claude', url: 'http://localhost:11434', local: true })).toBe('Claude Code on the server at http://localhost:11434 (its models run on this PC)')
  expect(describeHelper({ ...base, name: 'omniroute', kind: 'http', url: 'http://localhost:20128/v1', local: false })).toBe('A server at http://localhost:20128/v1 (its models do not run on this PC)')
  expect(describeHelper({ ...base, name: 'ollama', kind: 'cli', program: 'ollama' })).toBe('Runs the program ollama')
  expect(describeHelper({ ...base, name: 'opencode', kind: 'cli', program: '{opencode_cli}' })).toBe('Runs the program the last scan found')
  expect([0, 1, 2, '1', '?'].map(n => plural(n, 'file'))).toEqual(['0 files', '1 file', '2 files', '1 file', '? files'])
})

test('P5: how each helper signs in: its own login, or a key named by an environment variable; a key is named, never kept', () => {
  expect(signInFor({ name: 'claude', kind: 'claude' })).toMatchObject({ how: 'login', command: 'claude' })
  expect(signInFor({ name: 'ollama', kind: 'cli' })).toMatchObject({ how: 'login', command: 'ollama signin' })
  expect(signInFor({ name: 'codex', kind: 'cli' })).toMatchObject({ how: 'login', command: 'codex login' })
  expect(signInFor({ name: 'gemini', kind: 'cli' })).toMatchObject({ how: 'login', command: 'gemini' })
  expect(signInFor({ name: 'claude@ollama', kind: 'claude' })).toMatchObject({ how: 'login', command: 'ollama signin' })
  expect(signInFor({ name: 'lmstudio', kind: 'http' }).how).toBe('none')
  const omni = signInFor({ name: 'omniroute', kind: 'http', keyEnv: 'OMNIROUTE_API_KEY' })
  expect(omni).toMatchObject({ how: 'key', keyEnv: 'OMNIROUTE_API_KEY' })
  expect(omni.command).toBeUndefined()
  expect(omni.text).toContain('never in the vault')
  // The key variable wins over a built-in login, and an unknown helper is not given a command to run.
  expect(signInFor({ name: 'claude@omniroute', kind: 'claude', keyEnv: 'OMNIROUTE_API_KEY' }).how).toBe('key')
  expect(signInFor({ name: 'mine', kind: 'cli' }).command).toBeUndefined()
  expect(signInFor({ name: 'mine', kind: 'http' }).how).toBe('none')
})

test('P5: a server is asked only on this PC, and a program is looked for by name', () => {
  expect(probeFor({ name: 'lmstudio', kind: 'http', source: 'built in', detail: '', url: 'http://localhost:1234/v1', local: true })).toEqual({ url: 'http://localhost:1234/v1/models' })
  expect(probeFor({ name: 'claude@ollama', kind: 'claude', source: 'built in', detail: '', url: 'http://localhost:11434', local: true })).toEqual({ url: 'http://localhost:11434' })
  expect(probeFor({ name: 'claude', kind: 'claude', source: 'built in', detail: '' })).toEqual({ program: 'claude' })
  expect(probeFor({ name: 'ollama', kind: 'cli', source: 'built in', detail: '', program: 'ollama' })).toEqual({ program: 'ollama' })
  expect(probeFor({ name: 'opencode', kind: 'cli', source: 'built in', detail: '', program: '{opencode_cli}' })).toEqual({ own: 'opencode' })
  for (const url of ['https://llm.example.com/v1', 'http://localhost.evil.com:1234/v1', 'http://127.0.0.1@evil.com/v1', 'ftp://localhost/', 'not a url']) {
    expect(probeFor({ name: 'far', kind: 'http', source: 'runners.json', detail: '', url })).toHaveProperty('skip')
    expect(isLocalUrl(url)).toBe(false)
  }
  expect(isLocalUrl('http://[::1]:8080/')).toBe(true)
  expect(isLocalUrl('https://127.0.0.1/')).toBe(true)
})

const FILTERS = ['vendor/', 'node_modules/', '.worktrees/', '*-reference/', 'backups/', 'archive/']

test('P5: Excluded files entries match from the start of a folder or file name; a /regular expression/ entry is never read', () => {
  const m = filterMatchers(FILTERS)
  expect(m.length).toBe(6)
  for (const hit of ['vendor/x.md', 'a/vendor/x.md', 'a/node_modules/p/README.md', 'wp-reference/x.md', 'a/b-reference/c.md', 'notes/archive/old.md']) expect(isExcluded(hit, m)).toBe(true)
  for (const miss of ['novendor/x.md', 'a/archived/x.md', 'a/reference/x.md', 'a/b-reference.md', 'arthdecor/AGENTS.md']) expect(isExcluded(miss, m)).toBe(false)
  // A regular expression, a pattern with two stars, an empty entry and an over-long one are skipped, not built into anything.
  expect(filterMatchers(['/old.*/', '*a*b', '', '  ', 'x'.repeat(121)])).toEqual([])
  expect(isExcluded('old/x.md', filterMatchers(['/old.*/']))).toBe(false)
  expect(filterMatchers(Array.from({ length: 500 }, (_, i) => `f${i}/`)).length).toBe(200)
})

test('P5: jobOf names the job and project of a job CONTEXT.md and of nothing else', () => {
  expect(jobOf(`arthdecor/docs/jobs/${JOB}/CONTEXT.md`)).toEqual({ project: 'arthdecor', name: JOB })
  expect(jobOf(`Groundhogg/groundhogg-custom/docs/jobs/${JOB}/CONTEXT.md`)).toEqual({ project: 'Groundhogg/groundhogg-custom', name: JOB })
  expect(jobOf(`docs/jobs/${JOB}/CONTEXT.md`)).toEqual({ project: '', name: JOB })
  for (const no of [`docs/jobs/${JOB}/check.md`, 'docs/jobs/fix-login/CONTEXT.md', `docs/jobs/${JOB}/output/CONTEXT.md`, `x/jobs/${JOB}/CONTEXT.md`, `docs/jobs/${JOB}/CONTEXT.md.bak`, 'stages/01_a/CONTEXT.md', 'CONTEXT.md']) {
    expect(jobOf(no)).toBeUndefined()
  }
})

test('P5: one pass over the vault finds the projects, the projects with jobs and the projects with a board', () => {
  const paths = [
    'AGENTS.md',
    'arthdecor/AGENTS.md',
    'Groundhogg/AGENTS.md',
    'Groundhogg/groundhogg-custom/AGENTS.md',
    'Groundhogg/groundhogg-custom/sub/deeper/AGENTS.md',
    '_templates/new-project/AGENTS.md',
    '.hidden/AGENTS.md',
    'vendor/pkg/AGENTS.md',
    `arthdecor/docs/jobs/${JOB}/CONTEXT.md`,
    `arthdecor/docs/jobs/${JOB}/check.md`,
    `docs/jobs/2026-12-18-x/CONTEXT.md`,
    'arthdecor/docs/BOARD.md',
    'arthdecor/docs/jobs/not-a-job/CONTEXT.md',
    'stages/01_a/CONTEXT.md',
    `vendor/p/docs/jobs/${JOB}/CONTEXT.md`,
  ]
  expect(indexVault(paths, filterMatchers(FILTERS))).toEqual({
    projects: ['arthdecor', 'Groundhogg', 'Groundhogg/groundhogg-custom'],
    jobProjects: ['', 'arthdecor'],
    boardProjects: ['arthdecor'],
  })
  expect(indexVault([], [])).toEqual({ projects: [], jobProjects: [], boardProjects: [] })
})

test('D45: a note is a placeholder only when its first line is the needs-input mark; the plugin and core/placeholders.ts agree', () => {
  const bom = String.fromCharCode(0xfeff)
  const yes = ['<!-- needs-input -->\nFill in the price list.', '<!-- needs-input -->', '<!-- needs-input -->   \r\nbody', `${bom}<!-- needs-input -->\n`, `${bom}   <!-- NEEDS-INPUT -->\r\nbody`]
  const no = ['', '# Title\n<!-- needs-input -->', '---\nstatus: x\n---\n<!-- needs-input -->', '<!-- needs-input --> and more', '<!-- needs-input -->x', 'text <!-- needs-input -->', '<!--needs-input-->']
  for (const text of yes) {
    expect(isPlaceholder(text)).toBe(true)
    expect(coreIsPlaceholder(text)).toBe(true)
  }
  for (const text of no) {
    expect(isPlaceholder(text)).toBe(false)
    expect(coreIsPlaceholder(text)).toBe(false)
  }
})

test('D45: a placeholder is named by its first heading after the mark, else by its file name', () => {
  expect(placeholderTitle('Shop/price-list.md', '<!-- needs-input -->\n# Price list\nbody')).toBe('Price list')
  expect(placeholderTitle('Shop\\logo.md', '<!-- needs-input -->\nbody')).toBe('logo')
  const same: [string, string][] = [
    ['a/b.md', '<!-- needs-input -->\n# Price list\nbody'],
    ['a\\c.md', '<!-- needs-input -->\nbody'],
    ['x/o.markdown', '<!-- needs-input -->\n#notheading'],
    ['a/d.md', '<!-- needs-input -->\n#\n# \n#  Real title  \r\nbody'],
    ['e.md', ''],
  ]
  for (const [path, text] of same) expect(placeholderTitle(path, text)).toBe(coreTitle(path, text))
})

test('P5: mapLimit keeps the order of the answers and never runs more than the limit at once', async () => {
  let live = 0
  let most = 0
  const answers = await mapLimit([30, 5, 20, 1, 10, 3, 15], 3, async n => {
    live++
    most = Math.max(most, live)
    await new Promise(resolve => setTimeout(resolve, n))
    live--
    return n * 2
  })
  expect(answers).toEqual([60, 10, 40, 2, 20, 6, 30])
  expect(most).toBe(3)
  expect(await mapLimit([], 4, async (n: number) => n)).toEqual([])
  expect(await mapLimit([1, 2], 8, async n => n + 1)).toEqual([2, 3])
})
