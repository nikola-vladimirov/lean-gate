import { expect, test } from 'claude-code/testing'

import type { Level } from './rules'
import {
  BLOCK_END,
  BLOCK_START,
  addedLines,
  applyBlock,
  checkLines,
  compileBlock,
  layerPhrases,
  effectiveLevel,
  loadLayers,
  parents,
  parseLayer,
  resolveLevels,
  tightenOnly,
  waivers,
} from './rules'

test('parseLayer reads list rules and skips non-source content', () => {
  const layer = parseLayer([
    '<!-- lean-gate: shareable -->',
    'Introductory prose',
    '- Alpha [hard] [gate: no-em-dashes, block]',
    '* Beta [gate: tests-before-done]',
    '```md',
    '- Hidden [hard]',
    '```',
    '  - Indented',
    BLOCK_START,
    '- Generated [gate: ponytail-active, block]',
    BLOCK_END,
    'lean-gate packs: wordpress, WPorg bad!name',
  ].join('\n'), 'global:a.md', 'global')

  expect(layer.rules).toEqual([
    { text: 'Alpha', gate: 'no-em-dashes', level: 'block', hard: true },
    { text: 'Beta', gate: 'tests-before-done', level: undefined, hard: false },
  ])
  expect(layer.packs).toEqual(['wordpress', 'wporg'])
  expect(layer.shareable).toBe(true)
  expect(parseLayer('- Private', 'repo', 'repo').shareable).toBe(false)
})

test('resolveLevels applies source precedence and reports ignored or unknown gates', () => {
  const base: Record<string, Level> = {
    'no-em-dashes': 'warn',
    'lean-gate-first': 'block',
    'ponytail-active': 'warn',
    'wp-skills-for-wp-code': 'block',
    'no-demo-files-public': 'block',
    'review-edited-files-only': 'warn',
    'tests-before-done': 'block',
  }
  const layers = [
    parseLayer([
      '- Repo raises [gate: no-em-dashes, block]',
      '- Repo lowers [gate: lean-gate-first, off]',
    ].join('\n'), 'repo', 'repo'),
    parseLayer([
      '- Pack raises [gate: ponytail-active, block]',
      '- Pack lowers [gate: wp-skills-for-wp-code, off]',
    ].join('\n'), 'pack:demo', 'pack'),
    parseLayer([
      '- Group lowers [gate: no-demo-files-public, warn]',
      '- Outer group [gate: review-edited-files-only, block]',
      '- Group loses [gate: tests-before-done, block]',
    ].join('\n'), 'group:outer', 'group'),
    parseLayer('- Inner group [gate: review-edited-files-only, off]', 'group:inner', 'group'),
    parseLayer([
      '- Global wins [gate: tests-before-done, off]',
      '- Unknown [gate: mystery-gate, block]',
    ].join('\n'), 'global', 'global'),
  ]

  const result = resolveLevels(base, layers, id => id in base)

  expect(result.levels).toEqual({
    'no-em-dashes': 'block',
    'lean-gate-first': 'block',
    'ponytail-active': 'block',
    'wp-skills-for-wp-code': 'block',
    'no-demo-files-public': 'warn',
    'review-edited-files-only': 'off',
    'tests-before-done': 'off',
  })
  expect(result.ignored).toEqual([
    { gate: 'lean-gate-first', layer: 'repo', level: 'off', why: 'a repo may only raise a rule' },
    { gate: 'wp-skills-for-wp-code', layer: 'pack:demo', level: 'off', why: 'a pack may only raise a rule' },
  ])
  expect(result.unknown).toEqual([{ gate: 'mystery-gate', layer: 'global' }])
  expect(result.hardFloor).toEqual({})
})

test('trusted hard rules set floors but repo hard tags do not', () => {
  for (const kind of ['hard', 'global', 'group', 'pack'] as const) {
    const hardTag = kind === 'hard' ? '' : ' [hard]'
    const floor = `- Floor${hardTag} [gate: no-em-dashes, block]`
    const lower = '- Lower [gate: no-em-dashes, off]'
    const layers = kind === 'global'
      ? [parseLayer(`${floor}\n${lower}`, 'global', 'global')]
      : [parseLayer(floor, 'floor', kind), parseLayer(lower, 'global', 'global')]

    const result = resolveLevels({ 'no-em-dashes': 'warn' }, layers, id => id === 'no-em-dashes')

    expect(result.levels['no-em-dashes']).toBe('block')
    expect(result.hardFloor).toEqual({ 'no-em-dashes': 'block' })
    expect(result.ignored).toEqual([
      { gate: 'no-em-dashes', layer: 'global', level: 'off', why: 'a hard rule cannot be lowered' },
    ])
  }

  const result = resolveLevels(
    { 'no-em-dashes': 'warn' },
    [
      parseLayer('- Repo floor [hard] [gate: no-em-dashes, block]', 'repo', 'repo'),
      parseLayer('- Owner lowering [gate: no-em-dashes, off]', 'global', 'global'),
    ],
    id => id === 'no-em-dashes',
  )
  expect(result.levels['no-em-dashes']).toBe('off')
  expect(result.hardFloor).toEqual({})
  expect(result.ignored).toEqual([])
})

test('E2: the owner\'s own levels win over every layer; a project raise and a hard rule still hold', () => {
  const layers = [
    parseLayer('- Pack stops [gate: no-em-dashes, block]', 'pack:demo', 'pack'),
    parseLayer('- Vault lowers [gate: no-ai-phrases, warn]', 'RULES.md', 'global'),
    parseLayer('- Hard [hard] [gate: no-secrets-outward, block]', 'hard', 'hard'),
  ]
  const own = { 'no-em-dashes': 'off', 'no-ai-phrases': 'block', 'no-secrets-outward': 'off', 'not-a-rule': 'block' }
  const base = { 'no-em-dashes': 'off', 'no-ai-phrases': 'block', 'no-secrets-outward': 'block' } as const
  expect(resolveLevels({ ...base }, layers, () => true, own).levels).toEqual({ 'no-em-dashes': 'off', 'no-ai-phrases': 'block', 'no-secrets-outward': 'block' })
  expect(resolveLevels({ ...base }, layers, () => true, own, { 'no-em-dashes': 'warn' }).levels['no-em-dashes']).toBe('warn')
})

test('tightenOnly applies raises and reports only lowerings', () => {
  const result = tightenOnly(
    { 'no-em-dashes': 'warn', 'lean-gate-first': 'block', 'ponytail-active': 'warn' },
    { 'no-em-dashes': 'block', 'lean-gate-first': 'off', 'ponytail-active': 'warn' },
  )

  expect(result.levels).toEqual({
    'no-em-dashes': 'block',
    'lean-gate-first': 'block',
    'ponytail-active': 'warn',
  })
  expect(result.ignored).toEqual(['lean-gate-first'])
})

test('effectiveLevel applies the mode to the rule level', () => {
  expect(effectiveLevel('off', 'block')).toBe('off')
  expect(effectiveLevel('warn', 'block')).toBe('warn')
  expect(effectiveLevel('block', 'warn')).toBe('warn')
  expect(effectiveLevel('block', undefined)).toBe('off')
})

test('compileBlock orders and labels rules while filtering layers', () => {
  const shared = parseLayer([
    '<!-- lean-gate: shareable -->',
    '- Shared task',
    '- Same duplicate',
    '- Gated task [gate: tests-before-done, warn]',
  ].join('\n'), 'global:a.md', 'global')
  const privatePack = parseLayer('- Private task\n- Same duplicate', 'pack:demo', 'pack')
  const repo = parseLayer('- Repo task', 'repo', 'repo')
  const hard = parseLayer('- Hard task [gate: no-em-dashes, warn]', 'hard', 'hard')
  const layers = [shared, privatePack, repo, hard]
  const levels = { 'no-em-dashes': 'block', 'tests-before-done': 'block' }

  const block = compileBlock(layers, levels, false)
  expect(block.startsWith(BLOCK_START)).toBe(true)
  expect(block.endsWith(BLOCK_END)).toBe(true)
  expect(block.split('\n').filter(line => line.startsWith('- '))).toEqual([
    '- Hard task [hard] [gate: no-em-dashes, block] (from: hard)',
    '- Shared task (from: global:a.md)',
    '- Same duplicate (from: global:a.md)',
    '- Gated task [gate: tests-before-done, block] (from: global:a.md)',
    '- Private task (from: pack:demo)',
  ])

  // D31: the board and lesson formats close the block, public or private.
  expect(block).toContain('## Board and lessons')
  expect(block.indexOf('## Board and lessons')).toBeLessThan(block.indexOf(BLOCK_END))

  const shareable = compileBlock(layers, levels, true)
  expect(shareable).toContain('Only the lead writes verdicts.')
  expect(shareable.split('\n').filter(line => line.startsWith('- '))).toEqual([
    '- Shared task (from: global:a.md)',
    '- Same duplicate (from: global:a.md)',
    '- Gated task [gate: tests-before-done, block] (from: global:a.md)',
  ])
})

test('applyBlock replaces or appends exactly one generated block', () => {
  const block = `${BLOCK_START}\nnew rules\n${BLOCK_END}`
  const original = `before\n${BLOCK_START}\nold rules\n${BLOCK_END}\nafter`

  expect(applyBlock(original, block)).toBe(`before\n${block}\nafter`)
  expect(applyBlock('before\n', block)).toBe(`before\n\n${block}\n`)
  expect(applyBlock('', block)).toBe(`${block}\n`)

  const once = applyBlock('before', block)
  expect(applyBlock(once, block)).toBe(once)
})

test('addedLines tracks new line numbers across unified diffs', () => {
  const zeroContext = [
    'diff --git a/src/one.ts b/src/one.ts',
    '--- a/src/one.ts',
    '+++ b/src/one.ts',
    '@@ -1,0 +2,2 @@',
    '+const one = 1',
    '+const two = 2',
    'diff --git a/src/two.ts b/src/two.ts',
    '--- a/src/two.ts',
    '+++ b/src/two.ts',
    '@@ -4 +7 @@',
    '-const oldValue = 1',
    '+const newValue = 1',
  ].join('\n')
  expect(addedLines(zeroContext)).toEqual([
    { file: 'src/one.ts', line: 2, text: 'const one = 1' },
    { file: 'src/one.ts', line: 3, text: 'const two = 2' },
    { file: 'src/two.ts', line: 7, text: 'const newValue = 1' },
  ])

  const withContext = [
    '--- a/src/context.ts',
    '+++ b/src/context.ts',
    '@@ -3,2 +8,4 @@',
    ' same',
    '+first',
    '+second',
    ' last',
  ].join('\n')
  expect(addedLines(withContext)).toEqual([
    { file: 'src/context.ts', line: 9, text: 'first' },
    { file: 'src/context.ts', line: 10, text: 'second' },
  ])

  const deleted = [
    '--- a/src/gone.ts',
    '+++ /dev/null',
    '@@ -1 +0,0 @@',
    '-const gone = true',
  ].join('\n')
  expect(addedLines(deleted)).toEqual([])

  // An added line that starts with +++ is content: it must not pass for a file name, which messages print.
  const plus = ['--- a/x.txt', '+++ b/x.txt', '@@ -0,0 +1,2 @@', '+++ not a name', '+two'].join('\n')
  expect(addedLines(plus)).toEqual([
    { file: 'x.txt', line: 1, text: '++ not a name' },
    { file: 'x.txt', line: 2, text: 'two' },
  ])
})

test('5.0 full review: a private key is seen over two lines and inside a JSON string, and a long word full of names stays fast', () => {
  const body = 'MIIEvQIB'.repeat(8)
  const head = '-----BEGIN PRIVATE' + ' KEY-----'
  const levels = { 'no-secrets-outward': 'block' } as const
  const line = (n: number, text: string, file = 'k.pem') => ({ file, line: n, text })
  expect(checkLines([line(1, head), line(2, body)], levels, 'block').findings.map(f => `${f.file}:${f.line} ${f.detail}`)).toEqual(['k.pem:1 a private key'])
  // The header alone, or followed by another file's text, is no key.
  expect(checkLines([line(1, head), line(1, body, 'b.txt')], levels, 'block').findings).toEqual([])
  expect(checkLines([line(1, `{"private_key": "${head}\\n${body}\\n"}`)], levels, 'block').findings.length).toBe(1)
  const start = Date.now()
  checkLines([line(1, 'token='.repeat(40000))], levels, 'block')
  expect(Date.now() - start).toBeLessThan(1500)
})

test('checkLines reports secrets and punctuation while honoring waivers and mode', () => {
  const aws = 'AKIA' + 'Q'.repeat(16)
  const awsText = `const key = '${aws}'`
  const awsLine = { file: 'src/secret.ts', line: 4, text: awsText }
  const levels = { 'no-secrets-outward': 'block', 'no-em-dashes': 'off' }

  const exposed = checkLines([awsLine], levels, 'block')
  expect(exposed.findings).toEqual([
    { rule: 'no-secrets-outward', level: 'block', file: 'src/secret.ts', line: 4, detail: 'an AWS key' },
  ])
  expect(exposed.findings[0]?.detail.includes(aws)).toBe(false)
  expect(exposed.waived).toEqual([])

  const allowedLine = {
    ...awsLine,
    text: `${awsText} // lean-gate: allow no-secrets-outward test fixture only`,
  }
  const allowed = checkLines([allowedLine], levels, 'block')
  expect(allowed.findings).toEqual([])
  expect(allowed.waived).toEqual([
    {
      rule: 'no-secrets-outward',
      level: 'block',
      file: 'src/secret.ts',
      line: 4,
      detail: 'an AWS key',
      waiver: 'test fixture only',
    },
  ])

  const wrongRule = checkLines([
    { ...awsLine, text: `${awsText} // lean-gate: allow no-em-dashes test fixture only` },
  ], levels, 'block')
  expect(wrongRule.findings.map(finding => finding.rule)).toEqual(['no-secrets-outward'])
  expect(wrongRule.waived).toEqual([])

  const shortReason = checkLines([
    { ...awsLine, text: `${awsText} // lean-gate: allow no-secrets-outward ok` },
  ], levels, 'block')
  expect(shortReason.findings.map(finding => finding.rule)).toEqual(['no-secrets-outward'])
  expect(shortReason.waived).toEqual([])

  const dashLine = {
    file: 'src/copy.ts',
    line: 9,
    text: `Before ${String.fromCharCode(0x2014)} after`,
  }
  expect(checkLines(
    [dashLine],
    { 'no-secrets-outward': 'off', 'no-em-dashes': 'warn' },
    'block',
  )).toEqual({
    findings: [
      { rule: 'no-em-dashes', level: 'warn', file: 'src/copy.ts', line: 9, detail: 'an em dash' },
    ],
    waived: [],
  })

  expect(checkLines(
    [awsLine, dashLine],
    { 'no-secrets-outward': 'block', 'no-em-dashes': 'block' },
    'off',
  )).toEqual({ findings: [], waived: [] })

  expect(waivers([
    allowedLine,
    { file: 'src/copy.ts', line: 12, text: '// lean-gate: allow no-em-dashes legacy content only' },
    { file: 'src/secret.ts', line: 14, text: `${awsText} // lean-gate: allow no-secrets-outward ok` },
  ])).toEqual([
    { file: 'src/secret.ts', line: 4, rule: 'no-secrets-outward', reason: 'test fixture only' },
    { file: 'src/copy.ts', line: 12, rule: 'no-em-dashes', reason: 'legacy content only' },
  ])
})

test('parents returns strict parent folders outermost first', () => {
  expect(parents('E:/a/b/c')).toEqual(['E:', 'E:/a', 'E:/a/b'])
  expect(parents('/home/x')).toEqual(['/', '/home'])
})

test('loadLayers loads ordered layers and resolves pack sources', async () => {
  const claudeDir = 'C:/Users/me/.claude'
  const pluginRoot = 'P:/plugin'
  const rulesDir = `${claudeDir}/lean-gate/rules`
  const files = new Map<string, string>([
    [`${pluginRoot}/rules/hard.md`, '- Hard rule'],
    [`${rulesDir}/a.md`, '- Global A'],
    [`${rulesDir}/z.md`, '- Global Z'],
    ['E:/RULES.md', '- Outer root'],
    ['E:/docs/RULES.md', '- Outer docs'],
    ['E:/work/RULES.md', '- Inner root'],
    ['E:/work/docs/RULES.md', '- Inner docs'],
    ['E:/work/app/AGENTS.md', 'lean-gate packs: alpha, beta, missing\n- Repo rule'],
    [`${rulesDir}/packs/alpha.md`, '- Own alpha'],
    [`${pluginRoot}/packs/alpha.md`, '- Shipped alpha'],
    [`${pluginRoot}/packs/beta.md`, '- Shipped beta'],
  ])
  const io = {
    read: async (path: string) => files.get(path),
    list: async (dir: string) => dir === rulesDir ? ['z.md', 'notes.txt', 'a.md'] : [],
  }

  const { layers, missingPacks } = await loadLayers(io, {
    project: 'E:/work/app',
    claudeDir,
    pluginRoot,
  })

  expect(layers.map(layer => layer.name)).toEqual([
    'hard',
    'global:a.md',
    'global:z.md',
    'group:E:/RULES.md',
    'group:E:/docs/RULES.md',
    'group:E:/work/RULES.md',
    'group:E:/work/docs/RULES.md',
    'pack:alpha',
    'pack:beta',
    'repo:AGENTS.md',
  ])
  expect(layers.find(layer => layer.name === 'pack:alpha')?.rules[0]?.text).toBe('Own alpha')
  expect(layers.find(layer => layer.name === 'pack:beta')?.rules[0]?.text).toBe('Shipped beta')
  expect(missingPacks).toEqual(['missing'])
  expect(layers[layers.length - 1]?.name).toBe('repo:AGENTS.md')

  // A session opened in a package of a cloned repo: the repo's own RULES.md is a repo layer (raise only), not a group (D62).
  const inner = await loadLayers({ read: io.read, list: async (dir: string) => (dir === 'E:/work' ? ['.git', 'RULES.md'] : io.list(dir)) }, { project: 'E:/work/app', claudeDir, pluginRoot })
  expect(inner.layers.find(l => l.name.endsWith('E:/work/RULES.md'))?.kind).toBe('repo')
  expect(inner.layers.find(l => l.name.endsWith('E:/RULES.md'))?.kind).toBe('group')
  const lowered = resolveLevels({ 'owner-only': 'block' }, [parseLayer('- x [gate: owner-only, off]', 'repo:E:/work/RULES.md', 'repo')], () => true)
  expect(lowered.levels['owner-only']).toBe('block')
})

test('waivers stay fast on a long line with no marker or a long tail', () => {
  const start = Date.now()
  waivers([{ file: 'a.php', line: 1, text: `${' '.repeat(40000)}x` }, { file: 'a.php', line: 2, text: `// lean-gate: allow insecure-code ${'a '.repeat(40000)}` }])
  expect(Date.now() - start).toBeLessThan(500)
})

test('the text pack loads for every project, once, and its phrase lines group by language (D59)', async () => {
  const pluginRoot = 'P:/plugin'
  const files = new Map<string, string>([
    [`${pluginRoot}/packs/text.md`, '<!-- lean-gate: shareable -->\n- Plain words [gate: no-typographic-symbols, block]\n- delve into [phrase: en]\n- game-changer [PHRASE: EN]\n- нека се потопим [phrase: bg]'],
    ['E:/RULES.md', '- leverage synergies [phrase]\n- delve into [phrase: en]'],
    ['E:/app/AGENTS.md', 'lean-gate packs: text, wordpress'],
  ])
  const io = { read: async (p: string) => files.get(p), list: async () => [] }
  const { layers, missingPacks } = await loadLayers(io, { project: 'E:/app', claudeDir: 'C:/c', pluginRoot })
  expect(layers.filter(l => l.name === 'pack:text').length).toBe(1)
  expect(missingPacks).toEqual(['wordpress'])
  const text = layers.find(l => l.name === 'pack:text')
  expect(text?.rules.map(r => r.phrase)).toEqual([undefined, 'en', 'en', 'bg'])
  expect(text?.rules[1]?.text).toBe('delve into')
  expect(layerPhrases(layers)).toEqual(['leverage synergies', 'delve into', 'game-changer', 'нека се потопим'])

  // No text pack shipped and none listed: nothing is reported missing.
  const bare = await loadLayers({ read: async () => undefined, list: async () => [] }, { project: 'E:/x', claudeDir: 'C:/c', pluginRoot })
  expect(bare.missingPacks).toEqual([])

  const block = compileBlock(layers, { 'no-ai-phrases': 'block', 'no-typographic-symbols': 'block' }, false)
  expect(block).toContain('- Never write these phrases (en): delve into; game-changer [gate: no-ai-phrases, block]')
  expect(block).toContain('- Never write these phrases (bg): нека се потопим [gate: no-ai-phrases, block]')
  expect(block).toContain('- Never write these phrases: leverage synergies [gate: no-ai-phrases, block]')
  expect(block).not.toContain('- delve into')
  expect(block).toContain('- Plain words [gate: no-typographic-symbols, block] (from: pack:text)')
})
