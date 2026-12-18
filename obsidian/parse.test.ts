import { expect, test } from 'claude-code/testing'

import { checkLine, noBom, parseBoardExport, parseContract, parseHealth, parseJobList, parseProjectStatus, parseRunnerList, parseScanStatus } from './parse'

test('P5: job list lines become rows; the empty message, junk and a name that is not a job folder are skipped', () => {
  const text = [
    '2026-12-16-read-docs  accepted  read  inputs:2  outputs:1  check:pass',
    '2026-12-17-fix-login  waiting  code  inputs:3  outputs:2  check:none',
    '2026-12-17-fix-login-2  failed  code  inputs:1  outputs:0  check:fail',
    '2026-12-18-broken  ?  ?  inputs:?  outputs:0  check:none',
    '(no jobs yet: lean-gate job new <short-name>)',
    'lean-gate: job: something went wrong',
    '001-old-name  draft  code  inputs:1  outputs:0  check:none',
    '',
  ].join('\r\n')
  expect(parseJobList(text)).toEqual([
    { name: '2026-12-16-read-docs', status: 'accepted', kind: 'read', inputs: '2', outputs: '1', check: 'pass' },
    { name: '2026-12-17-fix-login', status: 'waiting', kind: 'code', inputs: '3', outputs: '2', check: 'none' },
    { name: '2026-12-17-fix-login-2', status: 'failed', kind: 'code', inputs: '1', outputs: '0', check: 'fail' },
    { name: '2026-12-18-broken', status: '?', kind: '?', inputs: '?', outputs: '0', check: 'none' },
  ])
  expect(parseJobList('(no jobs yet: lean-gate job new <short-name>)\n')).toEqual([])
  expect(parseJobList('')).toEqual([])
})

// The lines `lean-gate runner list` printed on 2026-12-17, with two entries of the owner's runners.json added.
const RUNNERS = [
  'opencode: {opencode_cli} run --agent plan --model {model} {auto} --format json --file brief.md Do the task in the attached brief. Reply with the result only. (input file, output opencode-json), built in',
  'gemini: gemini -p Do the task in the brief above. The files it names are in this folder. Reply with the result only. (input stdin, output text), built in',
  'codex: codex exec --sandbox read-only --skip-git-repo-check --output-last-message {out} - (input stdin, output out-file), built in',
  'ollama: ollama run {model_bare} (input inline, output text), built in',
  'lmstudio: http://localhost:1234/v1, local, built in',
  'omniroute: http://localhost:20128/v1 (key from OMNIROUTE_API_KEY), not local, built in',
  'claude: Claude Code on your Claude login, built in',
  'claude@ollama: Claude Code on http://localhost:11434, local, built in',
  'claude@omniroute: Claude Code on http://localhost:20128 (key from OMNIROUTE_API_KEY), not local, built in',
  'mine: http://127.0.0.1:8080/v1, local, runners.json',
  'tool: C:/tools/x.exe --flag (input stdin, output text), runners.json',
]

test('P5: the helper list is read line by line: command-line helpers, servers with their key variable, and Claude Code on a login or a server', () => {
  const helpers = parseRunnerList(RUNNERS.join('\n'))
  expect(helpers.map(h => `${h.name}:${h.kind}`)).toEqual([
    'opencode:cli', 'gemini:cli', 'codex:cli', 'ollama:cli', 'lmstudio:http', 'omniroute:http', 'claude:claude', 'claude@ollama:claude', 'claude@omniroute:claude', 'mine:http', 'tool:cli',
  ])
  const by = (name: string) => helpers.find(h => h.name === name)
  expect(by('opencode')).toMatchObject({ program: '{opencode_cli}', source: 'built in' })
  expect(by('ollama')).toMatchObject({ program: 'ollama' })
  expect(by('lmstudio')).toMatchObject({ url: 'http://localhost:1234/v1', local: true })
  expect(by('lmstudio')?.keyEnv).toBeUndefined()
  expect(by('omniroute')).toMatchObject({ url: 'http://localhost:20128/v1', keyEnv: 'OMNIROUTE_API_KEY', local: false })
  expect(by('claude')?.url).toBeUndefined()
  expect(by('claude@ollama')).toMatchObject({ url: 'http://localhost:11434', local: true })
  expect(by('claude@omniroute')).toMatchObject({ url: 'http://localhost:20128', keyEnv: 'OMNIROUTE_API_KEY', local: false })
  expect(by('mine')).toMatchObject({ source: 'runners.json', url: 'http://127.0.0.1:8080/v1', local: true })
  expect(by('tool')).toMatchObject({ program: 'C:/tools/x.exe', source: 'runners.json' })
  // A line that is not a helper, and a message from the command, never make a row.
  expect(parseRunnerList('lean-gate: runners.json: x skipped (needs command)\nnot a helper line\nBad Name: x, built in')).toEqual([])
})

// The start of what `lean-gate scan status` printed on 2026-12-17, with the paths made up.
const SCAN = [
  'lmstudio  C:/Users/me/.lmstudio/bin/lms.exe',
  'ollama 0.40.22 C:/Users/me/AppData/Local/Programs/Ollama/ollama.exe',
  'opencode 2.5.1 C:/Users/me/AppData/Roaming/opencode/cli/2.5.1/opencode-cli.exe',
  'antigravity  C:/Users/me/AppData/Local/Programs/antigravity (found, not drivable)',
  'models: 7 usable',
  'local ollama/deepseek-v4.1-flash:cloud approved trial pass',
  'local ollama/ergo:cloud trial pass',
  'local ollama/deepseek-v4-pro:cloud approved trial pass',
  'local ollama/deepseek-v4-pro:cloud approved trial pass',
  'free opencode/iceman-free',
  'subscription opencode-go/kimi-k3.1-pro approved trial fail',
  'proposal: read ollama/ergo:cloud, code none, review none',
  'not approved yet: ollama/ergo:cloud, opencode/iceman-free; approve with lean-gate scan approve --proposal',
  'prefer: read none, code none, review none',
  'confirmed tools: none',
].join('\n')

test('P5: the scan report gives the tools it found and each model with whether it is approved and tried out; a repeated model is one', () => {
  const r = parseScanStatus(SCAN)
  expect(r.scanned).toBe(true)
  expect(r.tools).toEqual([
    { name: 'lmstudio', version: '' },
    { name: 'ollama', version: '0.40.22' },
    { name: 'opencode', version: '2.5.1' },
    { name: 'antigravity', version: '' },
  ])
  expect(r.models).toEqual([
    { id: 'ollama/deepseek-v4.1-flash:cloud', tier: 'local', approved: true, trial: 'pass' },
    { id: 'ollama/ergo:cloud', tier: 'local', approved: false, trial: 'pass' },
    { id: 'ollama/deepseek-v4-pro:cloud', tier: 'local', approved: true, trial: 'pass' },
    { id: 'opencode/iceman-free', tier: 'free', approved: false, trial: 'none' },
    { id: 'opencode-go/kimi-k3.1-pro', tier: 'subscription', approved: true, trial: 'fail' },
  ])
})

test('P5: before any scan there are no tools and no models, and a message from the command is not a tool', () => {
  expect(parseScanStatus('no scan yet: run lean-gate scan\n')).toEqual({ scanned: false, models: [], tools: [] })
  expect(parseScanStatus('')).toEqual({ scanned: false, models: [], tools: [] })
  expect(parseScanStatus('models: 0 usable\n')).toEqual({ scanned: true, models: [], tools: [] })
})

test('P5: project status gives whether lean-gate knows the folder and how careful it is', () => {
  expect(parseProjectStatus('folder: C:/vault/shop\nregistered: no\nmode: Lean (the default mode)\npacks: none\nmarker: none')).toEqual({ registered: false, mode: 'Lean', modeWhy: 'the default mode' })
  expect(parseProjectStatus('folder: C:/vault/shop\nregistered: yes, as shop (C:/vault/shop)\nmode: Mine (folder)\n')).toEqual({ registered: true, mode: 'Mine', modeWhy: 'folder' })
  expect(parseProjectStatus('registered: no; inside vault (C:/vault): register this folder on its own with lean-gate project setup\nmode: Quality')).toEqual({ registered: false, inside: 'vault', mode: 'Quality' })
  expect(parseProjectStatus('registered: no\nmode: none (nothing maps this folder, and there is no default mode)')).toEqual({ registered: false })
  expect(parseProjectStatus('lean-gate project: C:/x is not a folder')).toEqual({ registered: false })
})

const BOARD = [
  '- **T1** build the thing: todo (lead)',
  '  - lead: first thought',
  '- **D1** read run: .brief.md: done (lead): accepted',
  '  - lead: run: model ollama/deepseek-v4.1-flash:cloud; kind read; brief docs/jobs/2026-12-17-fix-login/.brief.md; output docs/jobs/2026-12-17-fix-login/output/answer.md; files docs/a.md, docs/b.md; tokens 1234',
  '  - lead: verdict: accepted',
  '  - lead: job docs/jobs/2026-12-17-fix-login',
  '- **D2** code run: two.md: done (lead): fixed',
  '  - lead: run: model claude@ollama/qwen3:8b; kind code; brief briefs/two.md; output briefs/two.out.md; files none; tokens 99',
  '  - lead: verdict: fixed: the helper forgot the test; added by hand',
  '- **D3** code run: three.md: doing (lead): awaiting a verdict',
  '  - lead: run: model ollama/x:cloud; kind code; brief briefs/three.md; output briefs/three.out.md; files a.ts; tokens 5',
].join('\n')

test('P5: the board export gives the delegated runs, newest first, with the helper, the brief and the verdict; a plain task is not a run', () => {
  const runs = parseBoardExport(BOARD)
  expect(runs.map(r => r.id)).toEqual(['D3', 'D2', 'D1'])
  expect(runs[2]).toEqual({
    id: 'D1',
    model: 'ollama/deepseek-v4.1-flash:cloud',
    kind: 'read',
    brief: 'docs/jobs/2026-12-17-fix-login/.brief.md',
    files: 2,
    tokens: '1234',
    verdict: 'accepted',
    why: '',
  })
  expect(runs[1]).toMatchObject({ model: 'claude@ollama/qwen3:8b', files: 0, verdict: 'fixed', why: 'the helper forgot the test; added by hand' })
  // No verdict yet: the run is waiting for one.
  expect(runs[0]).toMatchObject({ id: 'D3', verdict: '', files: 1 })
  expect(parseBoardExport(BOARD, 2).map(r => r.id)).toEqual(['D3', 'D2'])
  expect(parseBoardExport('')).toEqual([])
  expect(parseBoardExport('lean-gate: board: docs/BOARD.md not found (set LEAN_BOARD, or add a card first)')).toEqual([])
})

const CONTEXT = [
  '---',
  'brief: 2026-12-17-fix-login',
  'project: shop',
  'worker: "claude-code sonnet"',
  'kind: code',
  'status: waiting',
  'card: D12',
  'why: ',
  '---',
  '',
  '# 2026-12-17-fix-login: fix the login form',
  '',
  '## Inputs',
  '- Working (this job): `docs/login.md`',
  '- Reference (every job): `docs/rules.md`',
  '- `<exact path>`',
  '- do not read `secret.md`',
  '<!--',
  '- `hidden-in-a-comment.md`',
  '-->',
  '```',
  '- `inside-a-fence.md`',
  '```',
  '',
  '## Process',
  '- `not-an-input.md`',
  '',
  '## Outputs',
  '- `answer.md` in `output/`',
].join('\n')

test('P5: the Inspector reads the frontmatter and the Inputs list of a contract, and not what is hidden in a comment or a fence', () => {
  expect(parseContract(CONTEXT)).toEqual({
    status: 'waiting',
    kind: 'code',
    worker: 'claude-code sonnet',
    card: 'D12',
    why: '',
    // A line that is not one backticked path still shows its first backticked part; lean-gate refuses it when the job runs.
    inputs: ['docs/login.md', 'docs/rules.md', '<exact path>', 'secret.md'],
  })
  expect(parseContract('no frontmatter\n## Inputs\n- `a.md`')).toMatchObject({ status: 'draft', kind: 'code', inputs: ['a.md'] })
  expect(parseContract('')).toEqual({ status: 'draft', kind: 'code', worker: '', card: '', why: '', inputs: [] })
  expect(parseContract(`${String.fromCharCode(0xfeff)}---\nstatus: failed\n---\n## Inputs\n`)).toMatchObject({ status: 'failed', inputs: [] })
  // Only 50 inputs are read, and a huge line is skipped.
  const many = ['## Inputs', ...Array.from({ length: 80 }, (_, i) => `- \`f${i}.md\``), `- \`${'x'.repeat(3000)}\``].join('\n')
  expect(parseContract(many).inputs.length).toBe(50)
})

test('P5: the check line is the first line of check.md, or nothing', () => {
  expect(checkLine('pass\nverdict: accepted 2026-12-17')).toBe('pass')
  expect(checkLine('fail: input missing: docs/a.md\r\n')).toBe('fail: input missing: docs/a.md')
  expect(checkLine(undefined)).toBe('')
  expect(checkLine('')).toBe('')
  expect(checkLine('x'.repeat(500)).length).toBe(200)
  expect(noBom(`${String.fromCharCode(0xfeff)}pass`)).toBe('pass')
})

// What `lean-gate health --json` prints (core/health-cli.mjs): one finding of each kind of Fix, with the words of core/health.ts and
// the paths made up. run.io.ts reads the real command's answer with the same parser.
const FIXES = {
  run: {
    id: 'skills-everywhere',
    title: '2 WordPress skills are listed at the start of every session, in every project',
    lines: ['A session pays for each listed skill, in projects that never use it.'],
    fix: { kind: 'run', does: 'Parks them in C:/Users/me/.claude/skills-off/ (the same as lean-gate pack off wp). lean-gate pack on <name> brings a set back; nothing is deleted.' },
  },
  hand: {
    id: 'guards-everywhere',
    title: 'Code guards run on every edit in every project: laravel-guard.mjs',
    lines: ["They are hooks in C:/Users/me/.claude/settings.json. A guard for one kind of project belongs in that project's own .claude/settings.local.json, so other projects do not pay for it."],
    fix: { kind: 'hand', steps: "Move the hook entry into the .claude/settings.local.json of each project that needs it, then take it out of C:/Users/me/.claude/settings.json. Health does not edit your hooks for you." },
  },
  owner: {
    id: 'wp-standards-stale',
    title: 'WordPress standards last updated 40 days ago',
    lines: ['The guide and its checks were last brought up to date on 2026-11-08; lean-gate asks for an update after 30 days.', 'The update is read and written by the lead session, on a branch; nothing changes until you approve the merge.'],
    fix: { kind: 'owner', command: 'lean-gate standards update', why: 'it starts the update: it only writes a brief, and the guide changes only after you approve the merge' },
  },
}
const health = (findings: unknown[]): string => JSON.stringify({ date: '2026-12-18', backups: 'C:/Users/me/.claude/lean-gate/backups', workspace: null, findings }, null, 2)

test('P7: the health list gives each finding with its Fix, the three kinds of Fix kept apart', () => {
  const report = parseHealth(health([FIXES.run, FIXES.hand, FIXES.owner]))
  expect(report?.backups).toBe('C:/Users/me/.claude/lean-gate/backups')
  expect(report?.skipped).toBe(0)
  expect(report?.findings).toEqual([FIXES.run, FIXES.hand, FIXES.owner])
  // A byte order mark and Windows line ends do not matter.
  expect(parseHealth(`${String.fromCharCode(0xfeff)}${health([FIXES.owner]).replace(/\n/g, '\r\n')}`)?.findings.map(f => f.id)).toEqual(['wp-standards-stale'])
  // A finding with no lines (a loose backup has none) still has its Fix.
  expect(parseHealth(health([{ ...FIXES.run, id: 'loose-backups', lines: [] }]))?.findings[0]?.lines).toEqual([])
})

test('P7: an empty list is an empty report; text that is not that JSON is not read at all', () => {
  expect(parseHealth(health([]))).toEqual({ backups: 'C:/Users/me/.claude/lean-gate/backups', findings: [], skipped: 0 })
  expect(parseHealth('{"findings": []}')).toEqual({ backups: '', findings: [], skipped: 0 })
  // Broken JSON, the plain-words listing, an older lean-gate's help text and JSON of another shape: undefined, never an empty list.
  for (const text of ['', '{"findings": [{"id": "a"', 'Health: nothing to fix.', 'lean-gate: health: something went wrong', 'lean-gate health [--workspace <folder>] [--json]', 'null', '[]', '"findings"', '{"date": "2026-12-18"}', '{"findings": "none"}', '{"findings": {"id": "a"}}']) {
    expect(parseHealth(text)).toBeUndefined()
  }
})

test('P7: an id that health.ts never makes is left out and counted, so it can never reach a command line; so is a finding that does not fit', () => {
  const bad = ['--help', '-rf', '--workspace', '../x', 'a b', 'a;rm', '$(x)', 'Upper', 'a_b', 'a.b', '-a', '', ' ', 'x'.repeat(81), 'aä']
  const items = [...bad.map(id => ({ ...FIXES.run, id })), { ...FIXES.run, id: 5 }, { ...FIXES.run, id: undefined }, FIXES.owner]
  const report = parseHealth(health(items))
  expect(report?.findings.map(f => f.id)).toEqual(['wp-standards-stale'])
  expect(report?.skipped).toBe(items.length - 1)
  // The longest and the shortest id that fit, with a dash and a digit inside.
  expect(parseHealth(health([{ ...FIXES.run, id: 'x'.repeat(80) }, { ...FIXES.run, id: '0' }, { ...FIXES.run, id: 'path-a-1' }]))?.findings.length).toBe(3)
  // Not a finding: no title, no lines list, a Fix of a kind that is not known, a Fix with a field missing, or not an object at all.
  const odd = [
    { ...FIXES.run, title: '' },
    { ...FIXES.run, title: 7 },
    { ...FIXES.run, lines: 'one line' },
    { ...FIXES.run, fix: undefined },
    { ...FIXES.run, fix: { kind: 'shell', command: 'rm -rf /' } },
    { ...FIXES.run, fix: { kind: 'run' } },
    { ...FIXES.run, fix: { kind: 'owner', command: 'lean-gate scan' } },
    { ...FIXES.run, fix: { kind: 'owner', why: 'it is yours' } },
    { ...FIXES.run, fix: { kind: 'hand' } },
    { ...FIXES.run, fix: 'run' },
    null,
    'skills-everywhere',
    [],
  ]
  expect(parseHealth(health([...odd, FIXES.hand]))).toMatchObject({ skipped: odd.length, findings: [{ id: 'guards-everywhere' }] })
})

test('P7: long words are cut, a finding has at most 20 lines, a line that is not text is dropped, and at most 500 findings are read', () => {
  const long = parseHealth(health([{ ...FIXES.run, title: 't'.repeat(400), lines: [...Array.from({ length: 30 }, (_, i) => `line ${i}`), 5, null, 'x'.repeat(900)] }]))?.findings[0]
  expect(long?.title.length).toBe(300)
  expect(long?.lines.length).toBe(20)
  expect(long?.lines[0]).toBe('line 0')
  const lines = parseHealth(health([{ ...FIXES.run, lines: ['a', 5, null, { x: 1 }, 'x'.repeat(900), 'b'] }]))?.findings[0]?.lines
  expect(lines?.map(l => l.length)).toEqual([1, 500, 1])
  const many = parseHealth(health(Array.from({ length: 520 }, (_, i) => ({ ...FIXES.run, id: `f-${i}` }))))
  expect(many?.findings.length).toBe(500)
  expect(many?.skipped).toBe(20)
})
