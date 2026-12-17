import { expect, test } from 'claude-code/testing'

import {
  archiveCheckName,
  checkShortName,
  checkText,
  failLine,
  fillTemplate,
  findJob,
  findStage,
  inputItems,
  inputPaths,
  isDate,
  isSharedPath,
  isStatus,
  jobFolderName,
  jobNames,
  listedPaths,
  newestOutput,
  newestRun,
  nextOutputName,
  oneLine,
  parseCheck,
  parseContract,
  pathRefusal,
  previousStage,
  sectionItems,
  setFrontmatter,
  settingProblem,
  sharedProblem,
  stageJobName,
  stageJobText,
  stageKind,
  TEMPLATE,
} from './jobs'
import { listStages } from './stages'
import { readFront } from './vault'

const BOM = String.fromCharCode(0xfeff)
const FILLED = fillTemplate(TEMPLATE, { id: '2026-12-17-fix-login', project: 'Shop', kind: 'code' })
// A contract whose Inputs section holds `inputs`.
const contractWith = (inputs: string) => `---\nkind: code\n---\n\n## Inputs\n${inputs}\n\n## Process\n1. x\n\n## Outputs\n- y\n\n## Check\nz\n`

test('D31: a short name is lower-case letters, digits and dashes; a date must exist on the calendar', () => {
  for (const ok of ['a', 'fix-login', '0-9', 'a'.repeat(41)]) expect(checkShortName(ok)).toBeUndefined()
  for (const bad of ['', 'Fix', '-x', 'a b', 'a_b', 'a'.repeat(42), 'x\n', 'é', '../x']) expect(checkShortName(bad)).toContain('job name')

  for (const ok of ['2026-12-17', '2024-02-29', '2000-02-29', '2026-01-31', '9999-12-31']) expect(isDate(ok)).toBe(true)
  for (const bad of ['', '2026-1-1', '20261217', '2026-13-01', '2026-02-30', '2026-00-10', '2026-12-00', '2025-02-29', '1900-02-29', '2026-12-17x', ' 2026-12-17', '2026-12-17\n', '0001-01-01', 'abcd-ef-gh'])
    expect(isDate(bad)).toBe(false)
})

test('D31: a job folder is YYYY-MM-DD-name, and -2, -3 when that name is taken', () => {
  const day = '2026-12-17'
  expect(jobFolderName([], day, 'fix-login')).toBe('2026-12-17-fix-login')
  expect(jobFolderName(['2026-12-17-fix-login'], day, 'fix-login')).toBe('2026-12-17-fix-login-2')
  expect(jobFolderName(['2026-12-17-fix-login', '2026-12-17-fix-login-2'], day, 'fix-login')).toBe('2026-12-17-fix-login-3')
  // Another day, another name and a name that only starts the same do not count.
  expect(jobFolderName(['2026-12-16-fix-login', '2026-12-17-fix-login-x', '2026-12-17-fix', 'fix-login'], day, 'fix-login')).toBe('2026-12-17-fix-login')
  // Names compare without case, as on Windows, and an entry that is no job still holds its name.
  expect(jobFolderName(['2026-12-17-FIX-LOGIN', 'README.md'], day, 'fix-login')).toBe('2026-12-17-fix-login-2')
  expect(jobFolderName(['2026-12-17-notes'], day, 'notes')).toBe('2026-12-17-notes-2')
  // The first free one is taken, so a gap is filled.
  expect(jobFolderName(['2026-12-17-a', '2026-12-17-a-3'], day, 'a')).toBe('2026-12-17-a-2')
  expect(jobFolderName([], '2024-02-29', 'a')).toBe('2024-02-29-a')
  // A date or a name that is no good, and a name already taken 99 times that day, give nothing.
  for (const bad of ['', '2026-1-1', '20261217', '2026-13-01', '2026-02-30', '2025-02-29', '2026-12-17x', '0001-01-01']) expect(jobFolderName([], bad, 'a')).toBeUndefined()
  for (const bad of ['', 'Bad Name', '-a', '../a', 'a'.repeat(42)]) expect(jobFolderName([], day, bad)).toBeUndefined()
  const taken = ['2026-12-17-a', ...Array.from({ length: 97 }, (_, i) => `2026-12-17-a-${i + 2}`)]
  expect(jobFolderName(taken, day, 'a')).toBe('2026-12-17-a-99')
  expect(jobFolderName([...taken, '2026-12-17-a-99'], day, 'a')).toBeUndefined()
  // Every name it makes is a job folder, the longest one too (a 41 character name and -99).
  const long = 'a'.repeat(41)
  const longest = jobFolderName([`2026-12-17-${long}`, ...Array.from({ length: 97 }, (_, i) => `2026-12-17-${long}-${i + 2}`)], day, long)
  expect(longest).toBe(`2026-12-17-${long}-99`)
  expect(jobNames([longest ?? ''])).toEqual([longest])
  expect(jobNames([`2026-12-17-${'a'.repeat(45)}`])).toEqual([])
})

test('D31: job folders are the YYYY-MM-DD-name ones, oldest first', () => {
  const names = ['2026-12-18-b', 'README.md', '2026-12-17-a-99', '001-old', '2026-12-17_a', '2026-12-17-A', '2026-12-17-', '2026-12-17-a', '2026-12-17', '26-12-17-a']
  expect(jobNames(names)).toEqual(['2026-12-17-a', '2026-12-17-a-99', '2026-12-18-b'])
})

test('D31: a job is found by its folder name, or by its name after the date when only one job has it', () => {
  const names = ['2026-12-16-fix-login', '2026-12-17-docs', '2026-12-17-fix-login-2', '2026-12-18-docs', '2026-12-18-notes', 'README.md', '001-old']
  expect(findJob(names, '2026-12-17-docs')).toEqual({ name: '2026-12-17-docs' })
  expect(findJob(names, 'notes')).toEqual({ name: '2026-12-18-notes' })
  // The second job of a day carries its -2: fix-login is the first one only, fix-login-2 the second.
  expect(findJob(names, 'fix-login')).toEqual({ name: '2026-12-16-fix-login' })
  expect(findJob(names, 'fix-login-2')).toEqual({ name: '2026-12-17-fix-login-2' })
  // Two jobs with one name are refused and listed.
  const two = findJob(names, 'docs')
  expect(two.name).toBeUndefined()
  expect(two.problem).toBe('docs is more than one job (2026-12-17-docs, 2026-12-18-docs): give the whole folder name')
  // A part of a name is not a name, so a wrong word never reaches another job.
  for (const part of ['login', 'fix', 'fix-log', '12-17-docs', '2026-12-17', '2026', 'old', '001-old', 'missing']) expect(findJob(names, part).problem).toBe(`no job ${part}`)
  for (const bad of ['', 'Docs', '../docs', 'docs/x', 'docs\\x', '.', 'a b', '2026-12-17-docs/..', 'x'.repeat(62)]) expect(findJob(names, bad).problem).toContain('is not a job')
  // A folder name wins over a name after the date that is spelled the same.
  expect(findJob(['2026-12-17-x', '2026-12-18-2026-12-17-x'], '2026-12-17-x')).toEqual({ name: '2026-12-17-x' })
  expect(findJob(['2026-12-18-2026-12-17-x'], '2026-12-17-x')).toEqual({ name: '2026-12-18-2026-12-17-x' })
})

test('P4: a redo writes a second output beside the first: answer.md, answer-2.md, answer-3.md', () => {
  expect(nextOutputName([])).toBe('answer.md')
  expect(nextOutputName(['.gitkeep'])).toBe('answer.md')
  expect(nextOutputName(['answer.md'])).toBe('answer-2.md')
  expect(nextOutputName(['answer.md', 'answer-2.md'])).toBe('answer-3.md')
  expect(nextOutputName(['ANSWER.MD'])).toBe('answer-2.md')
  expect(nextOutputName(['answer.md', 'answer-3.md'])).toBe('answer-2.md')
  expect(archiveCheckName(['check.md'])).toBe('check-1.md')
  expect(archiveCheckName(['check.md', 'check-1.md'])).toBe('check-2.md')
})

test('P4: the built-in template fills in and reads as a valid contract, with Unix or Windows line ends', () => {
  expect(FILLED).toContain('brief: 2026-12-17-fix-login\nproject: Shop\nworker: <tool')
  expect(FILLED).toContain('# 2026-12-17-fix-login: <one job, one line>')
  expect(FILLED).not.toContain('<NNN-short-name>')
  // A template that says <YYYY-MM-DD-short-name> fills in the same way.
  const dated = fillTemplate(TEMPLATE.replaceAll('<NNN-short-name>', '<YYYY-MM-DD-short-name>'), { id: '2026-12-17-fix-login', project: 'Shop', kind: 'code' })
  expect(dated).toBe(FILLED)
  const { contract, problems } = parseContract(FILLED)
  expect(problems).toEqual([])
  expect(contract).toEqual({
    brief: '2026-12-17-fix-login',
    project: 'Shop',
    worker: '<tool and model, e.g. claude-code sonnet, opencode deepseek-v4-pro>',
    kind: 'code',
    status: 'draft',
    card: '',
    why: '',
    stage: '',
  })
  expect(parseContract(FILLED.replace(/\n/g, '\r\n')).problems).toEqual([])
  expect(inputItems(FILLED.replace(/\n/g, '\r\n'))).toEqual(inputItems(FILLED))
  expect(inputItems(FILLED)).toHaveLength(2)
})

test('P4: a contract with a bad kind, status or card, a missing or repeated section, or an @file line is named, not run', () => {
  const problemsOf = (edit: (t: string) => string) => parseContract(edit(FILLED)).problems
  expect(problemsOf(t => t.replace('kind: code', 'kind: write'))).toEqual(['kind is read, code or review, not "write"'])
  expect(problemsOf(t => t.replace('status: draft', 'status: done'))[0]).toContain('status is draft, running')
  expect(problemsOf(t => setFrontmatter(t, { card: 'D12' }))).toEqual([])
  expect(problemsOf(t => setFrontmatter(t, { card: 'D1; rm' }))[0]).toContain('card is a board card like D12')
  expect(problemsOf(t => t.replace('## Process', '## Steps'))).toEqual(['no "## Process" section'])
  expect(problemsOf(t => `${t}\n## Inputs\n- \`x\`\n`)).toEqual(['"## Inputs" appears more than once'])
  // The sandbox copies any line that starts with @file, so one outside the list would put a file on the desk.
  expect(problemsOf(t => `${t}\n@file docs/c.md\n`)).toEqual(['a line starts with @file: name a file under "## Inputs" instead'])
  expect(problemsOf(t => `${t}\n   @FILE .env\n`)[0]).toContain('starts with @file')
  // The sandbox drops every \r before it reads the lines, so a line that starts with one still starts with @file.
  expect(problemsOf(t => t.replace('Do NOT load', '\r@file a.md\nDo NOT load'))[0]).toContain('starts with @file')
  expect(problemsOf(t => t.replace(/^---[\s\S]*?\n---\n/, ''))[0]).toContain('no frontmatter')
  expect(parseContract('---\nbrief: x\n---\n# no sections').problems).toHaveLength(4)
  expect(parseContract(`${FILLED}${'x'.repeat(200_001)}`).problems).toEqual(['CONTEXT.md is over 200000 characters'])
  // A kind or status that is missing takes its default; one that is wrong is undefined.
  expect(parseContract(contractWith('- `a.md`').replace('kind: code', 'x: 1')).contract).toMatchObject({ kind: 'code', status: 'draft' })
  expect(parseContract(FILLED.replace('kind: code', 'kind: nope')).contract.kind).toBeUndefined()
  // A block list where a word belongs is a problem, not a default.
  expect(parseContract(FILLED.replace('kind: code', 'kind:\n  - read')).problems).toEqual(['kind is read, code or review, not "(a list)"'])
})

test('P4: Inputs paths come from the list items: one backticked path, after an optional Working or Reference label', () => {
  const items = [
    '- Working (this job): `docs/a.md`',
    '- Reference (every job): `docs\\b.md`',
    '- Working: `./src//c.ts`',
    '- `d.md`',
    '* `e.md`',
    '1. `f.md`',
    '10) `g.md`',
    '- Reference: `docs/a.md`',
    '',
    'Do NOT load: anything not listed above.',
  ].join('\n')
  expect(inputPaths(contractWith(items), 'E:/w/proj')).toEqual({ paths: ['docs/a.md', 'docs/b.md', 'src/c.ts', 'd.md', 'e.md', 'f.md', 'g.md'], refused: [] })

  // An absolute path must lie inside the project; a drive letter compares without case.
  const abs = inputPaths(contractWith(['- `E:\\w\\proj\\docs\\a.md`', '- `e:/W/Proj/docs/b.md`', '- `/home/me/proj/c.md`'].join('\n')), 'E:/w/proj/')
  expect(abs.paths).toEqual(['docs/a.md', 'docs/b.md'])
  expect(abs.refused).toEqual(['Inputs: /home/me/proj/c.md is outside the project'])
  expect(inputPaths(contractWith('- `/home/me/proj/docs/a.md`'), '/home/me/proj')).toEqual({ paths: ['docs/a.md'], refused: [] })
})

test('P4: Inputs refuses what is not one plain path inside the project: "..", outside, secrets, links, prose', () => {
  const cases: [string, string][] = [
    ['- `../secrets.md`', '".."'],
    ['- `docs/../../x.md`', '".."'],
    ['- `E:/w/proj/../other/x.md`', '".."'],
    ['- `E:/other/x.md`', 'outside the project'],
    ['- `/etc/passwd`', 'outside the project'],
    ['- `.env`', 'secret-looking'],
    ['- `app/.env.local`', 'secret-looking'],
    ['- `.env.`', 'secret-looking'],
    ['- `keys/server.pem`', 'secret-looking'],
    ['- `a/b.KEY`', 'secret-looking'],
    ['- `home/id_rsa.pub`', 'secret-looking'],
    ['- `config/credentials.json`', 'secret-looking'],
    ['- `wp-config.php`', 'sandbox refuses'],
    ['- `.git/config`', 'sandbox refuses'],
    ['- `docs/a.md:stream`', 'colon'],
    ['- `https://x.example/a`', 'colon'],
    ['- `<exact path>`', 'placeholder'],
    ['- `.`', 'names no file'],
    ['- Do not read `x.md`', 'not one backticked path'],
    ['- `a.md` and `b.md`', 'not one backticked path'],
    ['- docs/a.md', 'not one backticked path'],
    ['- Working: `a.md` (the draft)', 'not one backticked path'],
    ['- Source: `a.md`', 'not one backticked path'],
  ]
  for (const [item, part] of cases) {
    const got = inputPaths(contractWith(item), 'E:/w/proj')
    expect(got.paths).toEqual([])
    expect(got.refused).toHaveLength(1)
    expect(got.refused[0]).toContain(part)
  }
  expect(pathRefusal('docs/a.md')).toBeUndefined()
  expect(pathRefusal('docs/.ENV')).toContain('secret')
  expect(pathRefusal('x/../y')).toContain('".."')

  const many = inputPaths(contractWith(Array.from({ length: 51 }, (_, i) => `- \`f${i}.md\``).join('\n')), '/p')
  expect(many.paths).toHaveLength(51)
  expect(many.refused).toEqual(['Inputs: 51 files; the most is 50'])
})

test('P4: an input in a code fence or an HTML comment is hidden, so it is never taken; a list under another heading is not the desk', () => {
  const t = contractWith(['- `a.md`', '```', '- `fenced.md`', '```', '<!-- - `commented.md` -->', '<!--', '- `multi.md`', '-->', '- `b.md`'].join('\n'))
  expect(inputPaths(t, '/p').paths).toEqual(['a.md', 'b.md'])
  expect(inputItems(t)).toEqual(['`a.md`', '`b.md`'])
  expect(inputPaths(`${contractWith('- `a.md`')}\n## Notes\n- \`n.md\`\n`, '/p').paths).toEqual(['a.md'])
  expect(inputPaths(contractWith('- `a.md`\n### More\n- `m.md`'), '/p').paths).toEqual(['a.md', 'm.md'])
  // A hidden section name is hidden too.
  expect(parseContract(FILLED.replace('## Check', '<!-- ## Check -->')).problems).toEqual(['no "## Check" section'])
})

test('P4: hostile lines do not make the parsers slow', () => {
  const start = Date.now()
  inputPaths(contractWith(`- Working${':'.repeat(50_000)}`), '/p')
  inputPaths(contractWith(`- ${' '.repeat(50_000)}x`), '/p')
  inputPaths(contractWith(`- ${'`'.repeat(50_000)}`), '/p')
  inputPaths(contractWith('<!--'.repeat(50_000)), '/p')
  parseContract(`---\n${'a: b\n'.repeat(20_000)}---\n${'#'.repeat(50_000)}`)
  expect(Date.now() - start).toBeLessThan(3000)
})

test('P4: setFrontmatter changes the keys it is given and nothing else, byte for byte', () => {
  const text = '---\nbrief: 2026-12-17-a\nstatus: draft\nwhy: old\n---\n\n# Body\n\nkeep: this\n'
  expect(setFrontmatter(text, { status: 'waiting', card: 'D3' })).toBe('---\nbrief: 2026-12-17-a\nstatus: waiting\nwhy: old\ncard: D3\n---\n\n# Body\n\nkeep: this\n')
  expect(setFrontmatter(text, { status: 'draft' })).toBe(text)
  expect(setFrontmatter(text, {})).toBe(text)

  const crlf = `${BOM}---\r\nbrief: 2026-12-17-a\r\nstatus: draft\r\n---\r\nbody\r\n`
  expect(setFrontmatter(crlf, { status: 'waiting', card: 'D3' })).toBe(`${BOM}---\r\nbrief: 2026-12-17-a\r\nstatus: waiting\r\ncard: D3\r\n---\r\nbody\r\n`)
  expect(setFrontmatter('# Title\n', { status: 'draft' })).toBe('---\nstatus: draft\n---\n# Title\n')

  // An old block list under the key goes with its value; a repeated key is written once.
  expect(setFrontmatter('---\nwhy:\n  - a\n  - b\nstatus: draft\n---\nx\n', { why: 'now' })).toBe('---\nwhy: now\nstatus: draft\n---\nx\n')
  expect(setFrontmatter('---\nwhy:\n- a\n- b\nstatus: draft\n---\nx\n', { why: 'now' })).toBe('---\nwhy: now\nstatus: draft\n---\nx\n')
  expect(setFrontmatter('---\nstatus: a\nbrief: b\nstatus: c\n---\n', { status: 'draft' })).toBe('---\nstatus: draft\nbrief: b\n---\n')
  // A longer key that starts like the given one is another key.
  expect(setFrontmatter('---\nstatus2: x\n---\n', { status: 'draft' })).toBe('---\nstatus2: x\nstatus: draft\n---\n')
  expect(() => setFrontmatter('---\na: b\n---\n', { 'bad key': 'x' })).toThrow()
})

test('P4: a value read back from the frontmatter is the value written, whatever it holds', () => {
  for (const v of ['wrong title: missing', 'a "quoted" word', '  lead', '- dash', 'x\ny', 'D12', '12', 'true', 'Нашенски', '#tag', 'a # b', "it's", '', 'a\\b']) {
    const got = readFront(setFrontmatter('---\nbrief: x\n---\n', { why: v })).front.why
    expect(got === null ? '' : got).toBe(v)
  }
})

test('P4: check.md reads pass or fail from its first line only', () => {
  expect(parseCheck(undefined)).toEqual({ result: 'none', line: '' })
  expect(parseCheck('pass\nmore')).toEqual({ result: 'pass', line: 'pass' })
  expect(parseCheck(' PASS \r\n')).toEqual({ result: 'pass', line: 'PASS' })
  expect(parseCheck('fail: input missing: a.md\nverdict: x').result).toBe('fail')
  expect(parseCheck('fail').result).toBe('fail')
  expect(parseCheck(`${BOM}pass`).result).toBe('pass')
  for (const t of ['', '\npass', 'pass with notes', 'passed', 'failed: x', 'looks fine', 'fail-ish']) expect(parseCheck(t).result).toBe('none')
})

test('P4: failLine puts the problems on one line and cuts it', () => {
  expect(failLine(['input missing: a.md', 'input is empty: b.md'])).toBe('fail: input missing: a.md; input is empty: b.md')
  expect(failLine(['same', 'same', 'other'])).toBe('fail: same; other')
  expect(failLine(['x'.repeat(400)])).toHaveLength(300)
  expect(oneLine('  a\n\nb \t c  ')).toBe('a b c')
  expect(oneLine('x'.repeat(600))).toHaveLength(500)
})

test('P4: a verdict adds its line to check.md; the first line stays, or is pass (fail: why for a redo)', () => {
  const day = '2026-12-17'
  expect(checkText(undefined, 'accepted', '', day)).toBe('pass\nverdict: accepted 2026-12-17\n')
  expect(checkText(undefined, 'fixed', 'title was wrong', day)).toBe('pass\nverdict: fixed 2026-12-17: title was wrong\n')
  expect(checkText(undefined, 'redone', 'wrong title\nformat', day)).toBe('fail: wrong title format\nverdict: redone 2026-12-17: wrong title format\n')
  // A first line that is a result stays, with what follows it, and the verdict goes last.
  expect(checkText('fail: tests red\ndetails\n', 'fixed', 'fixed by hand', day)).toBe('fail: tests red\ndetails\nverdict: fixed 2026-12-17: fixed by hand\n')
  expect(checkText('pass\n', 'redone', 'still wrong', day)).toBe('pass\nverdict: redone 2026-12-17: still wrong\n')
  // A first line that is no result is not kept as one, but what was written is kept under the new first line.
  expect(checkText('looks fine to me\n', 'accepted', '', day)).toBe('pass\nlooks fine to me\nverdict: accepted 2026-12-17\n')
  // A second verdict goes under the first.
  const first = checkText(undefined, 'accepted', '', day)
  expect(checkText(first, 'redone', 'found a typo later', '2026-12-18')).toBe('pass\nverdict: accepted 2026-12-17\nverdict: redone 2026-12-18: found a typo later\n')
})

test('P4: job set takes only status, card and why, each checked', () => {
  expect(settingProblem('status', 'waiting')).toBeUndefined()
  expect(settingProblem('status', 'done')).toContain('status is draft')
  expect(settingProblem('card', 'D12')).toBeUndefined()
  expect(settingProblem('card', '')).toBeUndefined()
  expect(settingProblem('card', 'D12; rm -rf')).toContain('card is a board card')
  expect(settingProblem('why', 'anything: at all')).toBeUndefined()
  for (const key of ['kind', 'brief', '__proto__', 'project']) expect(settingProblem(key, 'x')).toContain('cannot be set here')
  expect(['draft', 'running', 'waiting', 'accepted', 'fixed', 'redone', 'failed'].every(isStatus)).toBe(true)
  for (const v of ['Waiting', 'done', '', 3, undefined]) expect(isStatus(v)).toBe(false)
})

test('D50: a path into _lean/shared/ passes only when its folder is listed; other paths are not this check\'s business', () => {
  for (const shared of ['_lean/shared/a/b.md', './_lean/shared/a/b.md', '_LEAN\\Shared\\a\\b.md']) expect(isSharedPath(shared)).toBe(true)
  for (const plain of ['docs/a.md', 'docs/_lean/shared/a/b.md', '_lean/shared', '_lean/sharedx/a.md', '_lean/notes/a.md', 'lean/shared/a.md']) expect(isSharedPath(plain)).toBe(false)

  expect(sharedProblem('docs/a.md', [])).toBeUndefined()
  expect(sharedProblem('_lean/shared/alpha/b.md', ['alpha'])).toBeUndefined()
  expect(sharedProblem('_LEAN/Shared/Alpha/dir/b.md', ['alpha'])).toBeUndefined()
  expect(sharedProblem('_lean/shared/beta/b.md', ['alpha'])).toBe('_lean/shared/beta/b.md is shared data and AGENTS.md does not list beta under shared:')
  expect(sharedProblem('_lean/shared/Beta/b.md', [])).toBe('_lean/shared/Beta/b.md is shared data and AGENTS.md does not list beta under shared:')
  expect(sharedProblem('./_lean/shared/beta/b.md', ['alpha'])).toContain('does not list beta')
  expect(sharedProblem('_lean/shared/alpha', ['alpha'])).toBe('_lean/shared/alpha is not a file inside one shared folder')
  expect(sharedProblem('_lean/shared/alpha/', ['alpha'])).toContain('not a file inside one shared folder')
  expect(sharedProblem('_lean/shared/alpha/../beta/b.md', ['alpha'])).toContain('not a file inside one shared folder')
})

test('D48: a list under any heading is read as strictly as Inputs; its refusals name the heading', () => {
  const text = '---\nkind: read\n---\n# Alpha\n## Reads\n- `docs/a.md`\n- Working: `b.md`\n- Do not read `c.md`\n- `../d.md`\n- `.env`\n```\n- `fenced.md`\n```\n## Hands on\n- `e.md`\n'
  expect(sectionItems(text, 'reads')).toEqual(['`docs/a.md`', 'Working: `b.md`', 'Do not read `c.md`', '`../d.md`', '`.env`'])
  const got = listedPaths(text, 'reads', '/p')
  expect(got.paths).toEqual(['docs/a.md', 'b.md'])
  expect(got.refused).toHaveLength(3)
  expect(got.refused[0]).toBe('Reads: "Do not read `c.md`" is not one backticked path (write - `docs/file.md` or - Working: `docs/file.md`)')
  expect(got.refused[1]).toBe('Reads: ../d.md has a ".." in it')
  expect(got.refused[2]).toBe('Reads: .env is refused: a secret-looking file name')
  expect(listedPaths(text, 'hands on', '/p')).toEqual({ paths: ['e.md'], refused: [] })
  expect(listedPaths(text, 'missing', '/p')).toEqual({ paths: [], refused: [] })
  // inputPaths is the same read of the Inputs list
  expect(inputPaths(contractWith('- `a.md`'), '/p')).toEqual(listedPaths(contractWith('- `a.md`'), 'inputs', '/p'))
})

test('D48: a stage is found by its number, its name or its folder; two with one name are refused; the one before is the next lower number', () => {
  const stages = listStages(['02_beta', '01_alpha', '04_beta', '03_gamma', 'notes'])
  expect(findStage(stages, '1').stage?.dir).toBe('01_alpha')
  expect(findStage(stages, '01').stage?.dir).toBe('01_alpha')
  expect(findStage(stages, ' 3 ').stage?.dir).toBe('03_gamma')
  expect(findStage(stages, 'alpha').stage?.dir).toBe('01_alpha')
  expect(findStage(stages, '03_gamma').stage?.dir).toBe('03_gamma')
  expect(findStage(stages, 'beta').problem).toBe('beta is more than one stage (02_beta, 04_beta): give its number')
  expect(findStage(stages, '4').stage?.dir).toBe('04_beta')
  expect(findStage(stages, 'nope').problem).toBe('no stage nope (the stages are 01_alpha, 02_beta, 03_gamma, 04_beta)')
  for (const none of ['5', '00', '', 'alp', '1_alpha']) expect(findStage(stages, none).stage).toBeUndefined()
  expect(findStage([], '1').problem).toContain('a stage is stages/01_name/CONTEXT.md')

  expect(previousStage(stages, 1)).toBeUndefined()
  expect(previousStage(stages, 2)?.dir).toBe('01_alpha')
  expect(previousStage(stages, 4)?.dir).toBe('03_gamma')
  expect(previousStage(listStages(['01_a', '05_e']), 5)?.dir).toBe('01_a')
})

test('D48: the job for a stage is named for it, and the newest run and answer are found by name', () => {
  expect(stageJobName('01_alpha')).toBe('stage-01-alpha')
  expect(stageJobName('12_x-y')).toBe('stage-12-x-y')
  expect(stageJobName('01_' + 'a'.repeat(40))).toBe('stage-01-' + 'a'.repeat(32))
  expect(stageJobName('01_' + 'a'.repeat(31) + '-bbbbbbbbb')).toBe('stage-01-' + 'a'.repeat(31))
  for (const bad of ['alpha', '1_alpha', '01-alpha', '01_Alpha', '../01_a', '01_']) expect(stageJobName(bad)).toBeUndefined()
  expect(jobFolderName([], '2026-12-17', stageJobName('01_' + 'a'.repeat(40)) ?? '')).toBeDefined()

  expect(newestRun([])).toBeUndefined()
  expect(newestRun(['2026-12-17-01', '2026-12-17-02', '2026-12-16-09', 'notes', '2026-12-17-1', '2026-12-17-003'])).toBe('2026-12-17-02')
  expect(newestRun(['2026-12-18-01', '2026-12-17-02'])).toBe('2026-12-18-01')

  expect(newestOutput([])).toBeUndefined()
  expect(newestOutput(['notes.md', '.gitkeep'])).toBeUndefined()
  expect(newestOutput(['answer.md'])).toBe('answer.md')
  expect(newestOutput(['answer.md', 'answer-2.md', 'answer-10.md', 'answer-3.md'])).toBe('answer-10.md')
  expect(newestOutput(['answer-2.md', 'answer.md', 'other.md'])).toBe('answer-2.md')
  expect(newestOutput(['Answer-2.MD', 'answer.md'])).toBe('Answer-2.MD')

  expect(stageKind('---\nkind: review\n---\n## Reads\n')).toBe('review')
  expect(stageKind('## Reads\n- `a.md`\n')).toBe('code')
  expect(stageKind('---\nkind:\n---\n')).toBe('code')
  expect(stageKind('---\nkind: write\n---\n')).toBeUndefined()
  expect(stageKind('---\nkind:\n  - read\n---\n')).toBeUndefined()
})

test('D48: the contract of a stage job is valid, lists the stage file, its Reads and the stage before, and names its stage', () => {
  const f = { id: '2026-12-17-stage-02-beta', project: 'Shop', kind: 'read' as const, stage: '02_beta', reads: ['docs/b.md', '_lean/shared/alpha/p.md'], previous: ['stages/01_alpha/outputs/2026-12-17-01/answer.md'] }
  const text = stageJobText(f)
  const { contract, problems } = parseContract(text)
  expect(problems).toEqual([])
  expect(contract).toMatchObject({ brief: '2026-12-17-stage-02-beta', project: 'Shop', worker: 'stage 02_beta', kind: 'read', status: 'draft', stage: '02_beta', card: '', why: '' })
  expect(inputPaths(text, '/p')).toEqual({ paths: ['stages/02_beta/CONTEXT.md', 'docs/b.md', '_lean/shared/alpha/p.md', 'stages/01_alpha/outputs/2026-12-17-01/answer.md'], refused: [] })
  expect(text).toContain('## Process')
  expect(text).toContain('Do what `stages/02_beta/CONTEXT.md` asks')
  // the first stage has nothing before it, and a Read that names the stage file twice is one input
  expect(inputPaths(stageJobText({ ...f, reads: ['stages/02_beta/CONTEXT.md'], previous: [] }), '/p').paths).toEqual(['stages/02_beta/CONTEXT.md'])
  // what is put in backticks cannot break out of them
  expect(() => stageJobText({ ...f, reads: ['a`b.md'] })).toThrow()
  expect(() => stageJobText({ ...f, previous: ['a\nb.md'] })).toThrow()
  // a job that names a stage folder that does not exist as one is refused, so a verdict never writes outside stages/
  for (const bad of ['../x', 'alpha', '01_', '1_a', '01_a/../..', '01_A']) expect(parseContract(setFrontmatter(text, { stage: bad })).problems[0]).toContain('stage is a stage folder like 01_alpha')
  expect(parseContract(setFrontmatter(text, { stage: '' })).problems).toEqual([])
})
