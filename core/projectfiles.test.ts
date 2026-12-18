import { expect, test } from 'claude-code/testing'

import type { HookRef } from './health'
import type { Question } from './project'
import {
  answerQuestion,
  answersOf,
  excludeLine,
  guardTypes,
  guardsFor,
  hookJson,
  linkState,
  parseManifest,
  parseQuestions,
  questionLine,
  renderManifest,
  safeRel,
  sharedLines,
  skillSet,
  syncQuestions,
  templateMeta,
  walkBounded,
  withExclude,
  type Entry,
} from './projectfiles'

const H = 'a'.repeat(64)

test('D49: safeRel takes plain relative paths and refuses every way a write could leave the folder or reach another name', () => {
  for (const ok of ['AGENTS.md', 'docs/PLAN.md', 'stages/01_alpha/CONTEXT.md', '.gitkeep', 'a b/c.md', 'ünï/ж.md', 'x'.repeat(300)]) expect(safeRel(ok)).toBe(true)
  const bad = ['', '/abs', 'C:/x', '../x', 'a/../b', 'a/./b', 'a//b', 'a/', 'a\\b', 'a:b', 'a/b:stream', 'x\0y', 'x\ny', 'dir./x', 'x ', 'con', 'a/NUL.txt', 'COM1.md', 'lpt9', '__proto__', 'a/__proto__/b', 'a*b', 'a?b', 'a"b', 'a<b', 'a|b', 'x'.repeat(301)]
  for (const p of bad) expect(`${JSON.stringify(p)} ${safeRel(p)}`).toBe(`${JSON.stringify(p)} false`)
  expect(safeRel('console.md')).toBe(true)
})

const tree: Record<string, Entry[]> = {
  '': [
    { name: 'b.md', kind: 'file' },
    { name: 'a.md', kind: 'file' },
    { name: 'node_modules', kind: 'dir' },
    { name: 'docs', kind: 'dir' },
    { name: 'link', kind: 'other' },
  ],
  docs: [{ name: 'x.md', kind: 'file' }, { name: 'deep', kind: 'dir' }],
  'docs/deep': [{ name: 'y.md', kind: 'file' }, { name: 'deeper', kind: 'dir' }],
  'docs/deep/deeper': [{ name: 'z.md', kind: 'file' }],
  node_modules: [{ name: 'n.md', kind: 'file' }],
}
const walk = (maxFiles: number, maxDepth: number) => walkBounded(d => tree[d] ?? [], { maxFiles, maxDepth, skipDir: n => n === 'node_modules' })

test('D45: walkBounded reads shallow files first in name order, skips named folders, names links without entering them', () => {
  expect(walk(100, 10)).toEqual({ files: ['a.md', 'b.md', 'docs/x.md', 'docs/deep/y.md', 'docs/deep/deeper/z.md'], others: ['link'], truncated: false, deeper: false })
})

test('D45: walkBounded stops at the file limit and at the depth limit, and says so', () => {
  expect(walk(3, 10)).toMatchObject({ files: ['a.md', 'b.md', 'docs/x.md'], truncated: true })
  expect(walk(5, 10).truncated).toBe(false)
  const shallow = walk(100, 1)
  expect(shallow.files).toEqual(['a.md', 'b.md', 'docs/x.md'])
  expect(shallow).toMatchObject({ deeper: true, truncated: false })
  expect(walk(100, 0)).toMatchObject({ files: ['a.md', 'b.md'], deeper: true })
  expect(walk(100, 2).files).toEqual(['a.md', 'b.md', 'docs/x.md', 'docs/deep/y.md'])
})

test('D49: templateMeta reads type and version as text, the folder name decides the type', () => {
  expect(templateMeta('---\ntype: wordpress-plugin\nversion: 1.0\n---\n# T', 'wordpress-plugin')).toEqual({ type: 'wordpress-plugin', version: '1.0' })
  expect(templateMeta('---\ntype: "x"\nversion: \'1.10\'\n---\n', 'x')).toEqual({ type: 'x', version: '1.10' })
  expect(templateMeta('\ufeff---\r\ntype: x\r\nversion: 2.3  \r\n---\r\nbody', 'x')).toEqual({ type: 'x', version: '2.3' })
  const problem = (text: string, folder = 'x') => (templateMeta(text, folder) as { problem: string }).problem
  expect(problem('# no frontmatter')).toContain('needs type and version')
  expect(problem('---\ntype: x\n---\n')).toContain('needs type and version')
  expect(problem('---\ntype: y\nversion: 1.0\n---\n')).toBe('TEMPLATE.md says type y, but the folder is x')
  expect(problem('---\ntype: Bad Type\nversion: 1.0\n---\n', 'Bad Type')).toContain('not lower-case')
  for (const v of ['1.2.3', '1', 'v1.0', '', '1.0-beta']) expect(problem(`---\ntype: x\nversion: ${v}\n---\n`)).toContain('major.minor')
})

test('D49: the manifest round trips in a fixed order and refuses anything lean-gate did not write', () => {
  const text = renderManifest('wp-plugin', '1.0', { 'docs/b.md': H, 'AGENTS.md': 'b'.repeat(64) })
  expect(text).toBe(`{\n  "template": "wp-plugin@1.0",\n  "files": {\n    "AGENTS.md": "${'b'.repeat(64)}",\n    "docs/b.md": "${H}"\n  }\n}\n`)
  expect(parseManifest(text)).toEqual({ type: 'wp-plugin', version: '1.0', files: { 'AGENTS.md': 'b'.repeat(64), 'docs/b.md': H } })
  const bad = [
    undefined, 'nope', '[]', 'null', '{}', '{"template":"x@1.0"}', '{"template":"x@1.0","files":[]}', '{"template":"x","files":{}}', '{"template":"@1.0","files":{}}',
    '{"template":"X@1.0","files":{}}', '{"template":"x@1.2.3","files":{}}', `{"template":"x@1.0","files":{"../a":"${H}"}}`, `{"template":"x@1.0","files":{"__proto__":"${H}"}}`,
    '{"template":"x@1.0","files":{"a.md":"short"}}', '{"template":"x@1.0","files":{"a.md":5}}',
  ]
  for (const t of bad) expect(Object.keys(parseManifest(t))).toEqual(['problem'])
  expect(parseManifest('{"template":"x@1.0","files":{}}')).toEqual({ type: 'x', version: '1.0', files: {} })
})

const q = (id: Question['id'], question: string, labels: string[]): Question => ({ id, header: 'H', question, options: labels.map(label => ({ label, description: 'd' })) })
const MODE = q('mode', 'Which mode should X use?', ['Balanced', 'Lean'])
const PUBLIC = q('public', 'Is the repository x public?', ['private', 'public'])
const TYPE = q('type', 'What kind of project is X?', ['other'])

test('D46: a new questions file lists every open question with its options, recommended first', () => {
  expect(questionLine(MODE)).toBe('- [ ] mode: Which mode should X use? Options: Balanced (recommended); Lean')
  const text = syncQuestions(undefined, [MODE, PUBLIC], 'My Plugin')
  expect(text.startsWith('---\nproject: My Plugin\nstatus: open\n---\n')).toBe(true)
  expect(text).toContain('# Setup questions')
  expect(text.endsWith('- [ ] mode: Which mode should X use? Options: Balanced (recommended); Lean\n- [ ] public: Is the repository x public? Options: private (recommended); public\n')).toBe(true)
  expect(parseQuestions(text).map(i => `${i.id}:${i.done}`)).toEqual(['mode:false', 'public:false'])
  expect(syncQuestions(undefined, [], 'p')).toContain('status: done')
})

test('D46: syncing again adds only the missing questions and keeps every other byte, answers and the owner\'s own lines included', () => {
  const first = syncQuestions(undefined, [MODE], 'p')
  expect(syncQuestions(first, [MODE], 'p')).toBe(first)
  const edited = `${first}- [ ] brand: What are the brand colours?\nA note the owner wrote.\n`
  const next = syncQuestions(edited, [MODE, PUBLIC, TYPE], 'p')
  expect(next.startsWith(edited)).toBe(true)
  expect(next.slice(edited.length)).toBe(`${questionLine(PUBLIC)}\n${questionLine(TYPE)}\n`)
  // an answered question is not asked again and keeps its answer
  const answered = answerQuestion(first, 'mode', 'Lean') as { text: string }
  expect(syncQuestions(answered.text, [MODE], 'p')).toBe(answered.text)
  // a file with CRLF lines stays CRLF, and a last line with no line end gets one first
  const crlf = '- [ ] mode: Which? Options: A (recommended)\r\n'
  expect(syncQuestions(crlf, [MODE, PUBLIC], 'p')).toBe(`${crlf}${questionLine(PUBLIC)}\r\n`)
  expect(syncQuestions('- [x] mode: Which? Answer: A', [MODE, PUBLIC], 'p')).toBe(`- [x] mode: Which? Answer: A\n${questionLine(PUBLIC)}\n`)
  // the status follows the boxes
  expect(syncQuestions(answered.text, [MODE, PUBLIC], 'p')).toContain('status: open')
})

test('D46: answering ticks the question, records the answer, replaces an older one and sets the status', () => {
  const text = syncQuestions(undefined, [MODE, PUBLIC], 'p')
  const one = answerQuestion(text, 'mode', '  Balanced ') as { text: string }
  expect(one.text).toContain('- [x] mode: Which mode should X use? Options: Balanced (recommended); Lean Answer: Balanced\n')
  expect(one.text).toContain('status: open')
  const two = answerQuestion(one.text, 'public', 'private') as { text: string }
  expect(two.text).toContain('status: done')
  expect(answersOf(parseQuestions(two.text))).toEqual({ mode: 'Balanced', public: 'private' })
  const redo = answerQuestion(two.text, 'mode', 'Lean') as { text: string }
  expect(redo.text.match(/ Answer: /g)?.length).toBe(2)
  expect(answersOf(parseQuestions(redo.text)).mode).toBe('Lean')
  // only that line changes
  expect(redo.text.split('\n').filter((l, i) => l !== two.text.split('\n')[i])).toHaveLength(1)
  expect((answerQuestion('x: y\r\n- [ ] mode: Which?\r\n', 'mode', 'A') as { text: string }).text).toBe('x: y\r\n- [x] mode: Which? Answer: A\r\n')
})

test('D46: answering refuses an unknown question and an answer that is not one plain line', () => {
  const text = syncQuestions(undefined, [MODE, PUBLIC], 'p')
  expect((answerQuestion(text, 'nope', 'x') as { problem: string }).problem).toBe('no question named nope (the questions are mode, public)')
  expect((answerQuestion('no items here', 'mode', 'x') as { problem: string }).problem).toContain('the questions are none')
  for (const bad of ['', '   ', 'x'.repeat(201), 'two\nlines', 'tab\there', 'x Answer: y']) expect((answerQuestion(text, 'mode', bad) as { problem: string }).problem).toBe('an answer is one line of 1 to 200 characters')
  expect(answerQuestion(text, 'mode', 'x'.repeat(200))).toHaveProperty('text')
})

test('D46: parseQuestions reads the boxes and answers, first of a repeated id, and ignores every other line', () => {
  const items = parseQuestions(['# Title', '', '- [ ] mode: Which? Options: A', '- [X] public: Public? Answer: private', '  - [x] type: Type? Answer: ', '- [ ] mode: again', '- [ ] Bad_Id: no', '- [x] ticked: by hand', '- plain bullet'].join('\n'))
  expect(items).toEqual([
    { id: 'mode', done: false, text: 'Which? Options: A' },
    { id: 'public', done: true, text: 'Public?', answer: 'private' },
    { id: 'type', done: true, text: 'Type?', answer: '' },
    { id: 'ticked', done: true, text: 'by hand' },
  ])
  // a ticked box with no answer text, and an answer on a box nobody ticked, count for nothing
  expect(answersOf([...items, { id: 'open', done: false, text: 't', answer: 'x' }])).toEqual({ public: 'private' })
})

test('D50: the card lists each shared folder and whether the vault has it', () => {
  expect(sharedLines([], 'E:/v', () => true)).toEqual(['shared: none'])
  expect(sharedLines(['alpha', 'beta'], 'E:/v', n => n === 'alpha')).toEqual([
    'shared: alpha, beta (listed in AGENTS.md)',
    '  alpha: in the vault (E:/v/_lean/shared/alpha)',
    '  beta: missing from the vault (E:/v/_lean/shared/beta does not exist)',
  ])
  expect(sharedLines(['alpha'], undefined, () => true)).toEqual(['shared: alpha (listed in AGENTS.md)', '  alpha: cannot check (no _lean/ folder above this one)'])
})

const hook = (command: string, matcher = 'Edit|Write', event = 'PreToolUse'): HookRef => ({ event, matcher, command })
const LARA = hook('node "$HOME/.claude/hooks/laravel-guard.mjs"')
const NODE = hook('node ~/.claude/hooks/node-guard.mjs')
const WPG = hook('node ~/.claude/hooks/wp-guard.mjs')

test('D16: a guard is for the project types its name says; a hook that is no guard is for none', () => {
  expect(guardTypes(LARA.command)).toEqual(['laravel-app'])
  expect(guardTypes(NODE.command)).toEqual(['node-app'])
  expect(guardTypes(WPG.command)).toEqual(['wordpress-plugin', 'wordpress-theme', 'wordpress-site'])
  expect(guardTypes('vendor/bin/phpcs --standard=WordPress')).toEqual(['wordpress-plugin', 'wordpress-theme', 'wordpress-site'])
  expect(guardTypes('echo hello')).toEqual([])
})

test('D16: guardsFor says which guards are attached, which still sit in the global hooks for this type, and which belong elsewhere', () => {
  const global = [LARA, NODE, WPG, hook('echo hi'), hook('node laravel-guard.mjs', 'Read')]
  expect(guardsFor('laravel-app', global, [])).toEqual({ attached: [], move: [LARA], elsewhere: [NODE, WPG] })
  expect(guardsFor('laravel-app', global, [LARA])).toEqual({ attached: [LARA], move: [], elsewhere: [NODE, WPG] })
  expect(guardsFor('node-app', [], [NODE, LARA])).toEqual({ attached: [NODE], move: [], elsewhere: [] })
  expect(guardsFor('wordpress-plugin', global, [])).toEqual({ attached: [], move: [WPG], elsewhere: [LARA, NODE] })
  expect(guardsFor('static-site', global, [])).toEqual({ attached: [], move: [], elsewhere: [LARA, NODE, WPG] })
  expect(hookJson(LARA)).toBe('{"hooks":{"PreToolUse":[{"matcher":"Edit|Write","hooks":[{"type":"command","command":"node \\"$HOME/.claude/hooks/laravel-guard.mjs\\""}]}]}}')
})

test('D15: only WordPress projects use the wp skill set, and a link is judged by what stands at .claude/skills', () => {
  for (const t of ['wordpress-plugin', 'wordpress-theme', 'wordpress-site']) expect(skillSet(t)).toBe('wp')
  for (const t of ['node-app', 'laravel-app', 'static-site', 'other']) expect(skillSet(t)).toBeUndefined()
  expect(linkState({ kind: 'none' })).toBe('missing')
  expect(linkState({ kind: 'link', same: true })).toBe('linked')
  expect(linkState({ kind: 'link', same: false })).toBe('other-link')
  expect(linkState({ kind: 'link' })).toBe('other-link')
  expect(linkState({ kind: 'dir' })).toBe('folder')
  expect(linkState({ kind: 'file' })).toBe('file')
})

test('D15: the git exclude line is anchored at the repository top, and a path a pattern would misread gets none', () => {
  expect(excludeLine('')).toBe('/.claude/skills')
  expect(excludeLine('Nashenski/shop')).toBe('/Nashenski/shop/.claude/skills')
  expect(excludeLine('/a/b/')).toBe('/a/b/.claude/skills')
  expect(excludeLine('my plugin')).toBe('/my plugin/.claude/skills')
  expect(excludeLine('Български/сайт')).toBe('/Български/сайт/.claude/skills')
  for (const bad of ['a[1]', '*x', 'a?b', 'a\\b', '!a', '#a']) expect(excludeLine(bad)).toBeUndefined()
})

test('D15: withExclude adds the line once, keeps every other byte and the line ending', () => {
  const line = '/.claude/skills'
  expect(withExclude(undefined, line)).toBe(`${line}\n`)
  expect(withExclude('# git exclude\n', line)).toBe(`# git exclude\n${line}\n`)
  expect(withExclude('keep', line)).toBe(`keep\n${line}\n`)
  expect(withExclude('a\r\nb\r\n', line)).toBe(`a\r\nb\r\n${line}\r\n`)
  expect(withExclude(`a\n${line}\nb\n`, line)).toBeUndefined()
  expect(withExclude(`a\r\n${line}\r\n`, line)).toBeUndefined()
  expect(withExclude('/.claude/skills-other\n', line)).toBe(`/.claude/skills-other\n${line}\n`)
})
