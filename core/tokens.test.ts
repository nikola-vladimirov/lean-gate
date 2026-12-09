import { expect, test } from 'claude-code/testing'

import { MD_END, MD_START } from './migrate'
import {
  AGENTS_IMPORT,
  agentsPointer,
  estimateTokens,
  ledgerLine,
  ledgerSummary,
  ledgerText,
  mcpServers,
  parseLedger,
  startReport,
  statusLine,
  firstContext,
  transcriptSlug,
  median,
  textHash,
  unpinned,
} from './tokens'

test('estimateTokens rounds positive characters up and clamps negatives', () => {
  expect(estimateTokens(0)).toBe(0)
  expect(estimateTokens(1)).toBe(1)
  expect(estimateTokens(4)).toBe(1)
  expect(estimateTokens(5)).toBe(2)
  expect(estimateTokens(-5)).toBe(0)
})

test('startReport reports exact budget lines below and above the budget', () => {
  expect(startReport({ hook: 0, card: 4, ponytail: 5 })).toEqual({
    tokens: 3,
    over: false,
    lines: [
      'session start: about 3 tokens (budget 1500): hook 0, routing card 1, ponytail 2',
    ],
  })

  expect(startReport({ hook: 4000, card: 2000, ponytail: 4 })).toEqual({
    tokens: 1501,
    over: true,
    lines: [
      'session start: about 1501 tokens (budget 1500): hook 1000, routing card 500, ponytail 1',
      '  over budget: shorten the hook text or the card, or move detail into a file they name',
    ],
  })
})

test('ledgerLine and parseLedger round trip clean rows and skip bad lines', () => {
  const row = {
    date: '2026-12-02',
    project: 'alpha',
    kind: 'code',
    model: 'model/a',
    inTok: 12,
    outTok: 34,
  }

  expect(ledgerLine(row)).toBe('2026-12-02\talpha\tcode\tmodel/a\t12\t34')
  expect(parseLedger(ledgerLine(row))).toEqual([row])
  expect(ledgerLine({ ...row, project: '  one\ttwo\r\nthree  ' })).toBe(
    '2026-12-02\tone two three\tcode\tmodel/a\t12\t34',
  )

  const text = [
    'date\tproject\tkind\tmodel\tin\tout',
    'bad-date\talpha\tcode\tmodel/a\t1\t2',
    '2026-12-02\talpha\tcode\tmodel/a\tno\t2',
    '',
    ledgerLine(row),
  ].join('\r\n')

  expect(parseLedger(text)).toEqual([row])
})

test('ledgerSummary totals sorts and filters rows', () => {
  const rows = [
    { date: '2026-12-01', project: 'alpha', kind: 'code', model: 'z', inTok: 2, outTok: 3 },
    { date: '2026-12-02', project: 'alpha', kind: 'review', model: 'a', inTok: 4, outTok: 1 },
    { date: '2026-12-03', project: 'beta', kind: 'code', model: 'm', inTok: 10, outTok: 0 },
    { date: '2026-12-02', project: 'alpha', kind: 'code', model: 'm', inTok: 1, outTok: 2 },
  ]

  expect(ledgerSummary(rows)).toEqual({
    total: { key: 'total', runs: 4, inTok: 17, outTok: 6 },
    by: [
      { key: 'm code', runs: 2, inTok: 11, outTok: 2 },
      { key: 'a review', runs: 1, inTok: 4, outTok: 1 },
      { key: 'z code', runs: 1, inTok: 2, outTok: 3 },
    ],
  })

  expect(ledgerSummary(rows, '2026-12-02')).toEqual({
    total: { key: 'total', runs: 3, inTok: 15, outTok: 3 },
    by: [
      { key: 'm code', runs: 2, inTok: 11, outTok: 2 },
      { key: 'a review', runs: 1, inTok: 4, outTok: 1 },
    ],
  })

  expect(ledgerSummary(rows, '', 'alpha')).toEqual({
    total: { key: 'total', runs: 3, inTok: 7, outTok: 6 },
    by: [
      { key: 'a review', runs: 1, inTok: 4, outTok: 1 },
      { key: 'z code', runs: 1, inTok: 2, outTok: 3 },
      { key: 'm code', runs: 1, inTok: 1, outTok: 2 },
    ],
  })
})

test('ledgerText and statusLine format exact text with and without a start figure', () => {
  const total = { key: 'total', runs: 3, inTok: 15, outTok: 3 }

  expect(ledgerText({ key: 'm code', runs: 2, inTok: 11, outTok: 2 })).toBe(
    'm code: 2 run(s), about 11 tokens in and 2 out kept out of Claude',
  )
  expect(statusLine(81474, total, 7)).toBe(
    'tokens: fresh chat about 81474 tokens (target 10000); delegated 3 run(s) in 7 days, about 18 tokens kept out of Claude',
  )
  expect(statusLine(81474, total, 7, 10554)).toBe(
    'tokens: fresh chat about 81474 tokens, newest 10554 (target 10000); delegated 3 run(s) in 7 days, about 18 tokens kept out of Claude',
  )
  expect(statusLine(undefined, total, 7)).toBe(
    'tokens: fresh chat not measured yet; delegated 3 run(s) in 7 days, about 18 tokens kept out of Claude',
  )
})

test('firstContext sums the first assistant reply usage; transcriptSlug and median', () => {
  const rows = [
    '{"type":"user","message":{"content":"hi"}}',
    '{"type":"assistant","message":{"usage":{"input_tokens":5,"cache_creation_input_tokens":80000,"cache_read_input_tokens":1469}}}',
    '{"type":"assistant","message":{"usage":{"input_tokens":9,"cache_read_input_tokens":99999}}}',
  ]
  expect(firstContext(rows.join('\n'))).toBe(81474)
  // A cut line and a usage-less row are skipped; no assistant usage at all is undefined.
  expect(firstContext(`{"type":"assistant","message":{"usage":{"input_t\n${rows[1]}`)).toBe(81474)
  expect(firstContext(rows[0] ?? '')).toBeUndefined()
  expect(transcriptSlug('E:\\Claude Sessions\\lean-project\\')).toBe('E--Claude-Sessions-lean-project')
  expect(median([87553, 80609, 85470])).toBe(85470)
  expect(median([1, 4])).toBe(3)
  expect(median([])).toBeUndefined()
})

test('agentsPointer adds preserves and detects the import block', () => {
  const block = `${MD_START}\n${AGENTS_IMPORT}\n${MD_END}\n`
  const original = '# Title\n\nkeep  this line\nlast line'

  expect(agentsPointer('')).toBe(block)
  expect(agentsPointer('  \n')).toBe(block)

  const once = agentsPointer(original)
  expect(once).toBe(`${original}\n\n${block}`)
  expect(agentsPointer(once)).toBe(once)

  for (const text of [
    '# Title\n  @AGENTS.md  \n',
    '# Title\r\n\t@AGENTS.md \r\n',
  ]) {
    expect(agentsPointer(text)).toBe(text)
  }
})

test('mcpServers extracts only public command fields', () => {
  expect(mcpServers(undefined, 'user')).toEqual([])
  expect(mcpServers(null, 'user')).toEqual([])
  expect(mcpServers('not an object', 'user')).toEqual([])

  const servers = mcpServers({
    local: {
      command: 'npx',
      args: ['-y', 'pkg', 7],
      env: { SECRET: 'hidden' },
    },
    remote: {
      url: 'https://example.test/mcp',
      headers: { Authorization: 'hidden' },
    },
  }, 'project')

  expect(servers).toEqual([
    { name: 'local', scope: 'project', command: 'npx', args: ['-y', 'pkg', '7'] },
    { name: 'remote', scope: 'project', command: 'url', args: [] },
  ])
  expect(Object.keys(servers[0] ?? {})).toEqual(['name', 'scope', 'command', 'args'])
})

test('unpinned identifies packages fetched without a pinned version', () => {
  const server = (command: string, args: string[]) => ({
    name: 'test',
    scope: 'user',
    command,
    args,
  })

  expect(unpinned(server('npx', ['pkg']))).toBe('pkg')
  expect(unpinned(server('npx', ['-y', 'pkg']))).toBe('pkg')
  expect(unpinned(server('npx', ['pkg@latest']))).toBe('pkg@latest')
  expect(unpinned(server('npx', ['pkg@1.2.3']))).toBeUndefined()
  expect(unpinned(server('npx', ['@scope/pkg']))).toBe('@scope/pkg')
  expect(unpinned(server('npx', ['@scope/pkg@1.2.3']))).toBeUndefined()
  expect(unpinned(server('cmd', ['/c', 'npx', 'pkg']))).toBe('pkg')
  expect(unpinned(server('pnpm', ['dlx', 'pkg']))).toBe('pkg')
  expect(unpinned(server('bunx', ['pkg@1.0.0']))).toBeUndefined()
  expect(unpinned(server('uvx', ['pkg']))).toBe('pkg')
  expect(unpinned(server('uvx', ['pkg==1.2']))).toBeUndefined()
  expect(unpinned(server('node', ['server.js']))).toBeUndefined()
})

test('textHash is stable sensitive and prefixed with text length', () => {
  const hash = textHash('hello')

  expect(textHash('hello')).toBe(hash)
  expect(textHash('hellp') === hash).toBe(false)
  // Order matters: a sum or a plain xor of the characters would miss a swap.
  expect(textHash('ab') === textHash('ba')).toBe(false)
  expect(hash.startsWith('5:')).toBe(true)
})
