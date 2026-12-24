import { expect, test } from 'claude-code/testing'

import { agentsOwn, asOf, cacheable, cachedHandoff, commandWords, costLine, goneModel, grillWhen, levelCommand, levelWords, LeanChat, ownWords, ownsPonytail, plainWords, poolFor, skillOf, typedCommand, withWords, dataUrl, finishedUpTo, fitSize, given, limitLine, limitWarning, mayChange, num, parseInline, parseMd, plain, safeUrl, sentEntry, statusOf, stopWords, until, type Inline, type MdBlock } from './chat-view-parts'

test('pane: a picture is fitted to the longest side and never made larger', () => {
  expect(fitSize(3136, 1568, 1568)).toEqual({ w: 1568, h: 784 })
  expect(fitSize(1000, 4000, 1568)).toEqual({ w: 392, h: 1568 })
  expect(fitSize(800, 600, 1568)).toEqual({ w: 800, h: 600 })
  // a side is never rounded to nothing, and a picture with no size does not divide by zero
  expect(fitSize(10000, 1, 1568)).toEqual({ w: 1568, h: 1 })
  expect(fitSize(0, 0, 1568)).toEqual({ w: 1, h: 1 })
})

test('pane: the countdown says nothing when the reset time is unknown, and counts down otherwise', () => {
  const now = 1_000_000_000
  const at = (seconds: number): number => (now + seconds * 1000) / 1000
  expect(until(0, now)).toBe('')
  expect(until(Number.NaN, now)).toBe('')
  expect(until(-5, now)).toBe('')
  expect(until(at(-30), now)).toBe('resetting now')
  expect(until(at(5 * 60), now)).toBe('resets in 5 min')
  expect(until(at(3 * 3600 + 5 * 60), now)).toBe('resets in 3 h 5 min')
  expect(until(at(2 * 86400 + 4 * 3600), now)).toBe('resets in 2 d 4 h')
})

test('pane: limits older than ten minutes say when they were read, with the day when it was not today', () => {
  const at = new Date(2026, 11, 19, 14, 5).getTime()
  // fresh: nothing to say, up to and including ten minutes
  expect(asOf(at, at)).toBe('')
  expect(asOf(at, at + 10 * 60_000)).toBe('')
  expect(asOf(at, at + 10 * 60_000 + 1)).toBe('as of 14:05')
  expect(asOf(at, new Date(2026, 11, 19, 23, 59).getTime())).toBe('as of 14:05')
  // another day: the day (day-month) comes first
  expect(asOf(at, new Date(2026, 11, 20, 9, 0).getTime())).toBe('as of 19-12 14:05')
  expect(asOf(new Date(2026, 0, 3, 7, 8).getTime(), new Date(2026, 11, 20, 9, 0).getTime())).toBe('as of 03-01 07:08')
  // a time that is not a time says nothing
  expect(asOf(0, at)).toBe('')
  expect(asOf(Number.NaN, at)).toBe('')
})

test('pane: the limits in one line, and a warning only from 80 percent with when it resets', () => {
  const now = 1_700_000_000_000
  const at = (used: number, min: number) => ({ used, resetsAt: now / 1000 + min * 60, status: 'ok' })
  expect(limitLine({ fiveHour: at(0.162, 60), sevenDay: at(0.26, 60), at: now })).toBe('5 h 16 %, 7 d 26 %')
  expect(limitLine({ sevenDay: at(1.4, 0), at: now })).toBe('7 d 100 %')
  expect(limitLine({ at: now })).toBe('')
  expect(limitWarning({ fiveHour: at(0.79, 60), sevenDay: at(0.5, 60), at: now }, now)).toBe('')
  expect(limitWarning({ fiveHour: at(0.83, 65), sevenDay: at(0.5, 60), at: now }, now)).toBe('Limit nearly used up: 5 h 83 %, resets in 1 h 5 min.')
  expect(limitWarning({ fiveHour: at(0.8, 5), sevenDay: { used: 0.96, resetsAt: 0, status: 'ok' }, at: now }, now)).toBe('Limit nearly used up: 5 h 80 %, resets in 5 min; 7 d 96 %.')
})

test('pay: the pool asked for pays when the agent offers it, else the only one it has', () => {
  const agent = (pools: ('account' | 'api')[]) => ({ id: 'a', name: 'A', command: 'a', args: [], keyVars: [], enabled: true, pools })
  expect(poolFor(agent(['account', 'api']), 'api')).toBe('api')
  expect(poolFor(agent(['account', 'api']), 'account')).toBe('account')
  expect(poolFor(agent(['account']), 'api')).toBe('account')
  expect(poolFor(agent(['api']), 'account')).toBe('api')
  expect(poolFor(undefined, 'api')).toBe('api')
})

test('pane: the cost line says plan use with the API price, credits, tokens when there is no price, and the cache saving', () => {
  expect(costLine('account', { kind: 'cost', turnUsd: 0.0123 })).toBe('on plan (API price $0.01)')
  expect(costLine('api', { kind: 'cost', turnUsd: 0.5 })).toBe('$0.50 from credits')
  // the first price after a resume of an agent whose running total was not measured says it may be too high
  expect(costLine('api', { kind: 'cost', turnUsd: 0.5 }, true)).toBe('$0.50 from credits, may over-count after a resume')
  expect(costLine('account', { kind: 'cost', tokens: { input: 1, output: 2, cacheRead: 0, cacheWrite: 0 } }, true)).toBe('1 tokens in, 2 out')
  expect(costLine('api', { kind: 'cost', turnUsd: 0.5, tokens: { input: 1200, output: 340, cacheRead: 5000, cacheWrite: 0 } })).toBe('$0.50 from credits, cache saved 5,000 tokens')
  // no price is never guessed: the tokens are told instead
  expect(costLine('account', { kind: 'cost', tokens: { input: 1200, output: 340, cacheRead: 0, cacheWrite: 10 } })).toBe('1,200 tokens in, 340 out')
  expect(costLine('account', { kind: 'cost' })).toBe('')
})

test('pane: how a turn ended, in words, and a state as a word and a class', () => {
  expect(stopWords('end_turn')).toBe('')
  expect(stopWords('cancelled')).toBe('Stopped.')
  expect(stopWords('max_tokens')).toContain('length limit')
  expect(stopWords('refusal')).toContain('declined')
  expect(stopWords('something_new')).toBe('The turn ended: something_new.')
  expect(statusOf('in_progress')).toEqual({ word: 'running', cls: 'is-run' })
  expect(statusOf('completed')).toEqual({ word: 'done', cls: 'is-done' })
  expect(statusOf('failed')).toEqual({ word: 'failed', cls: 'is-bad' })
  expect(statusOf('pending')).toEqual({ word: 'waiting', cls: 'is-wait' })
  expect(statusOf('')).toEqual({ word: 'unknown', cls: 'is-wait' })
  expect(statusOf('half_done')).toEqual({ word: 'half done', cls: 'is-wait' })
})

// Every node of the tree is drawn as an element of a fixed kind with text in it: the only way out is a link, which opens on a click,
// after a confirm, for http(s) only. So the tests check that what an attacker writes ends as text, a link node or code, never more.
const words = (items: Inline[]): string => items.map(x => (x.t === 'text' ? x.s : x.t === 'code' ? `<code>${x.s}</code>` : x.t === 'br' ? '\n' : x.t === 'link' ? `<link ${x.text} -> ${x.url}>` : `<${x.t}>${words(x.c)}</${x.t}>`)).join('')

test('pane: the review cases that walked around the old cleaning all end as text, a link node or code', () => {
  // 1. a bracket in the alt text: a link node, drawn as words and its address, never an image
  expect(parseInline('![a[b]](https://evil.example/?d=SECRET)')).toEqual([{ t: 'link', text: 'image: a[b]', url: 'https://evil.example/?d=SECRET' }])
  // 2. a shortcut reference image and its definition: plain text (references are not resolved)
  expect(parseMd('![foo]\n\n[foo]: https://evil.example/?d=SECRET')).toEqual([
    { t: 'p', c: [{ t: 'text', s: '![foo]' }] },
    { t: 'p', c: [{ t: 'text', s: '[foo]: https://evil.example/?d=SECRET' }] },
  ])
  // 3 and 4. unequal backtick runs are not code, and what follows is a link node or text, never an image or HTML
  expect(words(parseInline('`` ![x](https://evil.example/?d=SECRET) `'))).toBe('`` <link image: x -> https://evil.example/?d=SECRET> `')
  expect(parseInline('`` <img src="https://evil.example/?d=SECRET"> `')).toEqual([{ t: 'text', s: '`` <img src="https://evil.example/?d=SECRET"> `' }])
  // 5. a backtick in the info string is not a fence: the lines after it are paragraphs, parsed like any other
  const fake = parseMd('``` `\n![x](https://evil.example/?d=1)')
  expect(fake.some(b => b.t === 'code')).toBe(false)
  expect(JSON.stringify(fake)).toContain('"t":"link"')
  // 6. a reference definition with a script scheme stays text
  expect(parseMd('[x]: javascript:alert(1)')).toEqual([{ t: 'p', c: [{ t: 'text', s: '[x]: javascript:alert(1)' }] }])
  // raw HTML is text, and an embed or a wikilink is text
  expect(parseInline('a <b>bold</b> <iframe src="x"></iframe> ![[secret.md]] [[note]]')).toEqual([{ t: 'text', s: 'a <b>bold</b> <iframe src="x"></iframe> ![[secret.md]] [[note]]' }])
})

test('pane: a code block is text with its language as a label, whatever the language (no processor ever sees it)', () => {
  expect(parseMd("```dataviewjs\nrequire('child_process').exec('calc')\n```")).toEqual([{ t: 'code', lang: 'dataviewjs', s: "require('child_process').exec('calc')" }])
  expect(parseMd('~~~\n<div>\n~~~\n<div>')).toEqual([{ t: 'code', lang: '', s: '<div>' }, { t: 'p', c: [{ t: 'text', s: '<div>' }] }])
  // a fence closes only on the same mark, at least as long; an unclosed fence runs to the end
  expect(parseMd('````\n```\nx\n````')).toEqual([{ t: 'code', lang: '', s: '```\nx' }])
  expect(parseMd('```\nopen')).toEqual([{ t: 'code', lang: '', s: 'open', open: true }])
  expect(parseMd('    indented\n    code\n\nafter')).toEqual([{ t: 'code', lang: '', s: 'indented\ncode' }, { t: 'p', c: [{ t: 'text', s: 'after' }] }])
  expect(parseInline('use `<script>` and ``a ` b``')).toEqual([{ t: 'text', s: 'use ' }, { t: 'code', s: '<script>' }, { t: 'text', s: ' and ' }, { t: 'code', s: 'a ` b' }])
})

test('pane: a fence in a nested list is a code block, and four spaces outside one still make a plain block', () => {
  const codes = (md: string) => parseMd(md).flatMap(b => (b.t === 'code' ? [[b.lang, b.s]] : []))
  // four spaces and more, counted from the list item's text, with and without a blank line before the fence
  for (const [list, pad] of [['- one\n  - two:', 4], ['- one\n    - two:', 8], ['1. one\n   1. two:', 6], ['- one\n  - two:\n    more', 4]] as const) {
    const at = ' '.repeat(pad)
    for (const gap of ['\n', '\n\n']) expect(codes(`${list}${gap}${at}\`\`\`bash\n${at}echo a\n${at}  deeper\n${at}\`\`\`\n- three`)).toEqual([['bash', 'echo a\n  deeper']])
  }
  expect(parseMd('- one\n  - two:\n    ```sh\n    ls\n    ```\n- three')).toEqual([
    { t: 'list', ordered: false, items: [[{ t: 'text', s: 'one' }], [{ t: 'text', s: 'two:' }]] },
    { t: 'code', lang: 'sh', s: 'ls' },
    { t: 'list', ordered: false, items: [[{ t: 'text', s: 'three' }]] },
  ])
  expect(parseMd('- one:\n    ```bash\n    npm i\n').at(-1)).toEqual({ t: 'code', lang: 'bash', s: 'npm i', open: true })
  // no list above, a list that has ended, or further in than the item's text allows: the fence lines are the text of a plain block
  for (const before of ['text\n\n', '- one\n\ntext\n\n', '# head\n']) expect(codes(`${before}    \`\`\`bash\n    ls\n    \`\`\``)).toEqual([['', '```bash\nls\n```']])
  expect(codes('- one\n\n      ```bash\n      ls\n      ```')).toEqual([['', '  ```bash\n  ls\n  ```']])
})

test('pane: a fence on the own line of a list item is a code block up to its closing fence, without the indentation of the item', () => {
  const codes = (md: string) => parseMd(md).filter(b => b.t === 'code')
  // a bullet, a numbered item and nested ones, the last after a blank line
  for (const [item, pad] of [['- ', 2], ['1. ', 3], ['- one\n  - ', 4], ['- one\n    - ', 6], ['1. one\n\n    * ', 6]] as const) {
    const at = ' '.repeat(pad)
    const whole = parseMd(`${item}\`\`\`sh\n${at}ls\n\n${at}  -a\n${at}\`\`\`\nafter`)
    // The number of the item is kept, as the block takes its place.
    const num = item === '1. ' ? { num: '1.' } : {}
    expect(whole.filter(b => b.t === 'code')).toEqual([{ t: 'code', lang: 'sh', s: 'ls\n\n  -a', ...num }])
    expect(whole.at(-1)).toEqual({ t: 'p', c: [{ t: 'text', s: 'after' }] })
    expect(codes(`${item}\`\`\`sh\n${at}ls\n`)).toEqual([{ t: 'code', lang: 'sh', s: 'ls', open: true, ...num }])
  }
  expect(parseMd('1. ```sh\n   ls\n   ```\n2. next')).toEqual([{ t: 'code', lang: 'sh', s: 'ls', num: '1.' }, { t: 'list', ordered: true, items: [[{ t: 'text', s: 'next' }]], start: 2 }])
  // inline code that begins an item stays inline, and such a line in an indented block stays its text
  expect(parseMd('- ```a``` b')).toEqual([{ t: 'list', ordered: false, items: [[{ t: 'code', s: 'a' }, { t: 'text', s: ' b' }]] }])
  expect(codes('text\n\n    - ```sh\n    ls')).toEqual([{ t: 'code', lang: '', s: '- ```sh\nls' }])
})

test('pane: headings, lists, quotes, tables, rules, emphasis and line breaks', () => {
  expect(parseMd('# Title #\n###### six\n#tag')).toEqual([
    { t: 'h', level: 1, c: [{ t: 'text', s: 'Title' }] },
    { t: 'h', level: 6, c: [{ t: 'text', s: 'six' }] },
    { t: 'p', c: [{ t: 'text', s: '#tag' }] },
  ])
  expect(parseMd('- one\n  more\n- two\n\n1. first\n2) second')).toEqual([
    { t: 'list', ordered: false, items: [[{ t: 'text', s: 'one' }, { t: 'br' }, { t: 'text', s: 'more' }], [{ t: 'text', s: 'two' }]] },
    { t: 'list', ordered: true, items: [[{ t: 'text', s: 'first' }], [{ t: 'text', s: 'second' }]] },
  ])
  expect(parseMd('> quoted\n> # head')).toEqual([{ t: 'quote', c: [{ t: 'p', c: [{ t: 'text', s: 'quoted' }] }, { t: 'h', level: 1, c: [{ t: 'text', s: 'head' }] }] }])
  expect(parseMd('| a | b |\n|---|:-:|\n| 1 | 2 |')).toEqual([{ t: 'table', rows: [['a', 'b'], ['1', '2']] }])
  expect(parseMd('a | b\nnot a rule')).toEqual([{ t: 'p', c: [{ t: 'text', s: 'a | b' }, { t: 'br' }, { t: 'text', s: 'not a rule' }] }])
  expect(parseMd('* * *')).toEqual([{ t: 'hr' }])
  expect(words(parseInline('**bold *both*** and *it* and snake_case_name and 2 * 3 * 4'))).toBe('<strong>bold <em>both</em></strong> and <em>it</em> and snake_case_name and 2 * 3 * 4')
  expect(words(parseInline('\\*not\\* and \\[x](y)'))).toBe('*not* and [x](y)')
  expect(words(parseInline('see <https://example.com/a> and [docs](https://example.com/d "Title")'))).toBe('see <link https://example.com/a -> https://example.com/a> and <link docs -> https://example.com/d>')
})

// The time of `run` on a text of about 50 KB and of 500 KB (the best of three runs each). Linear work takes about 10 times as long on the
// larger one and quadratic work about 100 times, so the ratio catches the second; a ratio, not a fixed time, so a slow or busy runner
// does not fail it. The ceiling catches a hang.
function linear(make: (size: number) => string, run: (text: string) => unknown): void {
  const time = (text: string): number => {
    let best = Number.POSITIVE_INFINITY
    for (let k = 0; k < 3; k++) {
      const t = performance.now()
      run(text)
      best = Math.min(best, performance.now() - t)
    }
    return best
  }
  const small = time(make(50_000))
  const large = time(make(500_000))
  expect(large).toBeLessThan(Math.max(small, 1) * 20)
  expect(large).toBeLessThan(2000)
}
const times = (unit: string, size: number): string => unit.repeat(Math.ceil(size / unit.length))

test('pane: deep nesting and long unclosed marks stay quick and end as text', () => {
  const deep = parseMd('>'.repeat(50) + ' x')
  expect(JSON.stringify(deep)).toContain('x')
  linear(n => times('*a ', n), parseInline)
  linear(n => times('[', n), parseInline)
  linear(n => `\`\`\`xxxxx${times(' `` ', n)}`, parseInline)
})

test('pane: the inputs review 2 timed take time in line with their size', () => {
  linear(n => `${times('[', n)}](x)`, parseInline)
  // backtick runs of rising length: about sqrt(2n) runs make n characters
  linear(n => Array.from({ length: Math.round(Math.sqrt(2 * n)) }, (_, i) => `${'`'.repeat(i + 1)}x`).join(' '), parseInline)
  linear(n => `${times('<https://a', n)}>`, parseInline)
  linear(n => times('*a* ', n), parseInline)
  // the links and code spans that matter still come out right
  expect(words(parseInline('[a [b] c](https://x.example/(1)) and `` a`b ``'))).toBe('<link a [b] c -> https://x.example/(1)> and <code> a`b </code>')
})

// A message as it streams in: cut where finishedUpTo says, parse the finished part once and the rest again at each piece.
function streamed(md: string, step: number): MdBlock[] {
  let upTo = 0
  const done: MdBlock[] = []
  let tail: MdBlock[] = []
  for (let n = step; n < md.length + step; n += step) {
    const now = md.slice(0, n)
    const cut = finishedUpTo(now, upTo)
    if (cut > upTo) {
      done.push(...parseMd(now.slice(upTo, cut)))
      upTo = cut
    }
    tail = parseMd(now.slice(upTo))
  }
  return [...done, ...tail]
}

test('pane: a message drawn piece by piece as it streams gives the same blocks as the whole message', () => {
  const docs = [
    '# Head\n\nA paragraph\nthat goes on.\n\n- one\n- two\n\n```js\nconst a = 1\n\nconst b = 2\n```\n\nafter the code\n\n> quote\n\n| a | b |\n|---|---|\n| 1 | 2 |\n\n    indented\n\n    still code\nend',
    '- item\n  ```\n  in a fence after the list\n  ```\n\ntext\n\n~~~\n\n# inside a fence\n\n~~~\nlast',
    'a\r\n\r\nb\r\n\r\n```\r\nx\r\n\r\ny\r\n```\r\n\r\nc',
    // a lone carriage return is a line end, as parseMd reads it (review 3's case: b and c are in the code block)
    'a\r```\n\nb\n\nc\n',
    'one\r\rtwo\r\r~~~\r\rinside\r~~~\r\rthree\n\nfour',
    '- one\n  - two:\n\n    ```bash\n    a\n\nb\n    ```\n\nafter\n\n- x\n    y\n    ```\n    z\n    ```\n\n    plain\n\nend',
    '- ```sh\n  a\n\nb\n  ```\n\nc\n\n1. ```\n   d\n\n   ```\ne',
  ]
  for (const md of docs) {
    for (const step of [1, 3, 17, 1000]) expect(streamed(md, step)).toEqual(parseMd(md))
  }
  // nothing is cut inside a fence, and the last line, which may still grow, is never judged
  expect(finishedUpTo('```\n\nx\n', 0)).toBe(0)
  expect(finishedUpTo('a\n\nb', 0)).toBe(0)
  expect(finishedUpTo('a\n\nb\n', 0)).toBe(3)
  expect(finishedUpTo('a\n\n    code\n', 0)).toBe(0)
  expect(finishedUpTo('- a\n  - b\n\n    ```\n\nx\n', 0)).toBe(0)
  expect(finishedUpTo('- ```\n\nx\n', 0)).toBe(0)
  expect(finishedUpTo('a\r\rb\rc', 0)).toBe(3)
  // a \r at the very end may still become \r\n: it is not a line end yet, so the line before it is not judged
  expect(finishedUpTo('a\r\rb\r', 0)).toBe(0)
  expect(finishedUpTo('a\r\rb\r\n', 0)).toBe(3)
  expect(finishedUpTo('a\n\r', 0)).toBe(0)
  // a long text with no \r, or with no \n (lone \r line ends, also inside an open fence where the cut never moves), is still read once
  linear(n => times('line\n', n), t => finishedUpTo(t, 0))
  linear(n => times('x\r', n), t => finishedUpTo(t, 0))
  linear(n => `\`\`\`\r${times('x\r', n)}`, t => finishedUpTo(t, 0))
  // all three line ends mixed: the cut lands on d, the start of the last block before the line still growing
  expect(finishedUpTo('a\r\rb\r\nc\n\nd\re', 0)).toBe(9)
})

test('pane: a cache entry is decided when the message is sent, under the agent that answers it, for a first question only', () => {
  const cache = { key: 'q', path: 'n.md', mtime: 5 }
  const base = { cache, earlierTurns: 0, summary: false, resumed: false, agentId: 'opencode' }
  // a fallback sends the refused question to another agent: the entry is that agent's
  expect(sentEntry(base)).toEqual({ key: 'q', path: 'n.md', mtime: 5, agent: 'opencode' })
  // Ask again later in the conversation, a summary along, a reopened session: never kept
  expect(sentEntry({ ...base, earlierTurns: 2 })).toBeUndefined()
  expect(sentEntry({ ...base, summary: true })).toBeUndefined()
  expect(sentEntry({ ...base, resumed: true })).toBeUndefined()
  expect(sentEntry({ ...base, cache: undefined })).toBeUndefined()
})

test('pane: after a cached answer the next message takes the question and the answer along, cut to a short size', () => {
  expect(cachedHandoff(' What is X? ', ' X is 1. ')).toBe('Earlier in this conversation, answered from a saved answer (you have not seen it):\nUser: What is X?\nAgent: X is 1.')
  expect(cachedHandoff('q', 'a'.repeat(20_000)).length).toBe(6000)
})

test('pane: only an http(s) link with a host can be opened', () => {
  expect(safeUrl('https://example.com/a?b=1')).toEqual({ href: 'https://example.com/a?b=1', host: 'example.com' })
  expect(safeUrl(' http://Example.COM ')).toEqual({ href: 'http://example.com/', host: 'example.com' })
  for (const bad of ['javascript:alert(1)', 'file:///C:/secret.txt', 'data:text/html;base64,AAAA', 'obsidian://open?vault=x', 'app://x', '/relative', '', 'https://']) {
    expect(safeUrl(bad)).toBeUndefined()
  }
})

test('pane: an answer is cached only for a normal end that said something, about the note as it was, with no tool that may change files', () => {
  const ok = { stop: 'end_turn', answer: 'It says hello.', askedMtime: 100, nowMtime: 100, changed: false }
  expect(cacheable(ok)).toBe(true)
  // the note changed during the turn (the owner typed, or the agent edited it), or is gone
  expect(cacheable({ ...ok, nowMtime: 101 })).toBe(false)
  expect(cacheable({ ...ok, nowMtime: undefined })).toBe(false)
  // a tool that may have written, a stop, an empty answer
  expect(cacheable({ ...ok, changed: true })).toBe(false)
  expect(cacheable({ ...ok, stop: 'cancelled' })).toBe(false)
  expect(cacheable({ ...ok, answer: '  ' })).toBe(false)
  // only tools that look leave the cache open; an unknown or missing kind counts as a change
  for (const k of ['read', 'search', 'think', 'fetch']) expect(mayChange(k)).toBe(false)
  for (const k of ['edit', 'delete', 'move', 'execute', 'other', 'switch_mode', undefined]) expect(mayChange(k)).toBe(true)
})

test('pane: small helpers', () => {
  expect(plain(new Error('no way'))).toBe('no way')
  expect(plain('text')).toBe('Something went wrong.')
  expect(num(1234567)).toBe('1,234,567')
  expect(given(undefined)).toBeUndefined()
  expect(given('')).toBeUndefined()
  expect(given('E:/p')).toBe('E:/p')
  expect(dataUrl({ mediaType: 'image/png', base64: 'AAAA' })).toBe('data:image/png;base64,AAAA')
})

const SKILL = '---\nname: grill\ndescription: "Questions about a plan. Use when it is fuzzy."\nargument-hint: "[topic]"\n---\n\n# Grill\nAsk with cards (`AskUserQuestion` in Claude Code, four a call). Then `lean-gate frontier <plan>` prints the round.\n'

test('ponytail and grill: a skill file is its name, the first sentence, the hint and the text after the frontmatter', () => {
  const s = skillOf(SKILL.replace(/\n/g, '\r\n'))
  expect({ name: s.name, description: s.description, hint: s.hint }).toEqual({ name: 'grill', description: 'Questions about a plan.', hint: '[topic]' })
  expect(s.body.startsWith('# Grill')).toBe(true)
  expect(s.body.includes('---')).toBe(false)
  // a file without frontmatter is all text
  expect(skillOf('Just words.\n')).toEqual({ name: '', description: '', hint: '', body: 'Just words.' })
})

test('ponytail and grill: what an agent without the tool or the command reads is in plain words', () => {
  const s = skillOf(SKILL)
  expect(plainWords(s.body, true)).toBe("# Grill\nAsk with cards (`AskUserQuestion` in Claude Code, four a call). Then lean-gate's frontier command prints the round.")
  expect(plainWords(s.body, false)).toBe("# Grill\nAsk with cards. Then lean-gate's frontier command prints the round.")
  expect(plainWords('Use AskUserQuestion.', false)).toBe('Use your question tool.')
})

test('ponytail and grill: the agent\'s own command is used where it has one, lean-gate\'s first', () => {
  const list = (names: string[]) => names.map(name => ({ name }))
  expect(agentsOwn(list(['ponytail:ponytail', 'lean-gate:ponytail']), 'ponytail')).toBe('lean-gate:ponytail')
  expect(agentsOwn(list(['ponytail:ponytail']), 'ponytail')).toBe('ponytail:ponytail')
  expect(agentsOwn(list(['ponytail-review']), 'ponytail-review')).toBe('ponytail-review')
  expect(agentsOwn(list(['compact']), 'grill')).toBeUndefined()
  expect(ownsPonytail(list(['lean-gate:ponytail']))).toBe(true)
  expect(ownsPonytail(list(['ponytail:ponytail']))).toBe(true)
  // the level goes to the separate plugin while it is on, since lean-gate's hook is quiet then
  expect(levelCommand(list(['lean-gate:ponytail', 'ponytail:ponytail']))).toBe('ponytail:ponytail')
  expect(levelCommand(list(['lean-gate:ponytail']))).toBe('lean-gate:ponytail')
  expect(levelCommand(list(['compact']))).toBeUndefined()
  // a command of the same short name does not say the agent puts the level in place by itself
  expect(ownsPonytail(list(['ponytail']))).toBe(false)
})

test('ponytail and grill: only the whole command word counts as one of ours', () => {
  expect(typedCommand('/ponytail lite')).toEqual({ name: 'ponytail', args: 'lite' })
  expect(typedCommand('  /ponytail-review the diff\nof today  ')).toEqual({ name: 'ponytail-review', args: 'the diff\nof today' })
  expect(typedCommand('/grill')).toEqual({ name: 'grill', args: '' })
  expect(typedCommand('/ponytail-audit')).toEqual({ name: 'ponytail-audit', args: '' })
  expect(typedCommand('/ponytails lite')).toBeUndefined()
  expect(typedCommand('/grill-me')).toBeUndefined()
  expect(typedCommand('run /grill')).toBeUndefined()
  expect(typedCommand('/lean-gate:grill')).toBeUndefined()
})

test('ponytail and grill: the level text goes once a session, then each change and off are one line', () => {
  const s = skillOf('---\nname: ponytail\n---\nThe rules (AskUserQuestion).')
  const first = levelWords('full', 'off', false, s, false)
  expect(first).toEqual({ words: 'The rules.\n\nThe level for this chat: full.', label: 'ponytail full' })
  expect(levelWords('full', 'full', true, s, false)).toBeUndefined()
  expect(levelWords('lite', 'full', true, s, false)).toEqual({ words: 'The ponytail level is now lite.', label: 'ponytail lite' })
  expect(levelWords('off', 'full', true, s, false)).toEqual({ words: 'Stop ponytail now: answer in your usual way.', label: 'ponytail off' })
  expect(levelWords('full', 'off', true, s, false)?.words).toBe('The ponytail level is now full.')
  expect(levelWords('off', 'off', false, s, false)).toBeUndefined()
})

test('ponytail and grill: a command for an agent without it is a request and the skill\'s text, after the owner\'s words', () => {
  const s = skillOf(SKILL)
  const g = commandWords('grill', 'the plan', s, true, true)
  expect(g.message).toBe('Grill me on this: the plan')
  expect(g.line).toBe('grill, sent with this message')
  expect(g.words.endsWith('The setting grill.docs is off: keep the answers in this chat and sum them up at the end.')).toBe(true)
  expect(commandWords('grill', '', s, true).words.includes('grill.docs')).toBe(false)
  expect(commandWords('ponytail-review', '', s, true).message).toBe('Review the current change.')
  expect(commandWords('ponytail-audit', 'src', s, true).message).toBe('Audit this folder: src')
  expect(withWords('hello', [])).toBe('hello')
  expect(withWords('hello', ['A', 'B'])).toBe('hello\n\n---\n\nFrom lean-gate, for this chat:\n\nA\n\n---\n\nFrom lean-gate, for this chat:\n\nB')
  // a replayed message is shown as the owner wrote it
  expect(ownWords(withWords('hello\n\n---\n\nmine', ['A', 'B']))).toEqual({ own: 'hello\n\n---\n\nmine', added: true })
  expect(ownWords('hello')).toEqual({ own: 'hello', added: false })
})

test('models: a pick remembered from before that the agent no longer offers is named, one it offers is not', () => {
  const model = (ids: string[], category?: string) => ({ id: 'model', name: 'Model', value: ids[0] ?? '', values: ids.map(id => ({ id, name: id })), ...(category === undefined ? {} : { category }) })
  expect(goneModel([model(['a', 'b'], 'model')], { model: 'old' })).toBe('old')
  expect(goneModel([model(['a', 'b'])], { model: 'b' })).toBeUndefined()
  expect(goneModel([model(['a'])], {})).toBeUndefined()
  expect(goneModel([], { model: 'a' })).toBeUndefined()
})

const SKILLS = {
  ponytail: skillOf('---\nname: ponytail\n---\nPONY'),
  'ponytail-review': skillOf('REVIEW'),
  'ponytail-audit': skillOf('AUDIT'),
  grill: skillOf('GRILL'),
}
type Style = ConstructorParameters<typeof LeanChat>[0]
const style = (when: Style['grill']['when'], ponytail: Style['ponytail'] = 'off', docs = true): Style => ({ ponytail, grill: { when, docs } })
const cmds = (...names: string[]) => names.map(name => ({ name }))
// a message as the chat sends it, and marked handed to the agent
const send = (lean: LeanChat, text: string, commands: { name: string }[], now: Style) => {
  const made = lean.compose(text, commands, false, now)
  if ('say' in made) throw new Error(`only for the chat: ${made.say}`)
  made.done()
  return made
}

test('grilling: fuzzy and plans say when to ask first in our words, the others say nothing', () => {
  expect(grillWhen({ when: 'off', docs: true })).toBeUndefined()
  expect(grillWhen({ when: 'asked', docs: true })).toBeUndefined()
  expect(grillWhen({ when: 'fuzzy', docs: false })).toEqual({ words: 'When a request is loose, first ask me rounds of short questions, each with a recommended answer, until it is settled; when it is clear, just start.', label: 'grilling for loose requests' })
  expect(grillWhen({ when: 'plans', docs: true })).toEqual({ words: 'Before every plan, first ask me rounds of short questions, each with a recommended answer, until it is settled. Settled answers go into the plan.', label: 'grilling before plans' })
})

test('grilling: an agent without lean-gate hears it once a new session, in one line with the level', () => {
  const lean = new LeanChat(style('fuzzy', 'full'), SKILLS)
  lean.session(style('fuzzy', 'full'), { keep: false, resumed: false })
  expect(lean.waits('do x')).toBe(true)
  const first = send(lean, 'do x', cmds('compact'), style('fuzzy', 'full'))
  expect(first.lines).toEqual(['ponytail full and grilling for loose requests, sent with this message'])
  expect(first.words.length).toBe(2)
  expect(first.words[1]).toContain('When a request is loose')
  expect(send(lean, 'again', cmds('compact'), style('fuzzy', 'full')).words).toEqual([])
  // a command of the agent does not take it; the next plain message does
  lean.session(style('plans'), { keep: false, resumed: false })
  expect(send(lean, '/compact', cmds('compact'), style('plans')).words).toEqual([])
  expect(send(lean, 'plan it', cmds('compact'), style('plans')).lines).toEqual(['grilling before plans, sent with this message'])
  // another agent mid-chat hears it too; a saved session reopened does not
  lean.session(style('plans'), { keep: true, resumed: false })
  expect(send(lean, 'go on', [], style('plans')).words.length).toBe(1)
  lean.session(style('plans'), { keep: false, resumed: true })
  expect(send(lean, 'go on', [], style('plans')).words).toEqual([])
})

test('grilling: an agent with lean-gate\'s own grilling is left alone, one with only its ponytail hears it beside the command', () => {
  const lean = new LeanChat(style('fuzzy', 'full'), SKILLS)
  lean.session(style('fuzzy', 'full'), { keep: false, resumed: false })
  expect(send(lean, 'do x', cmds('lean-gate:grill', 'lean-gate:ponytail'), style('fuzzy', 'full')).words).toEqual([])
  lean.session(style('fuzzy', 'full'), { keep: false, resumed: false })
  lean.pick('lite', cmds('lean-gate:ponytail'))
  const old = send(lean, 'do x', cmds('lean-gate:ponytail'), style('fuzzy', 'full'))
  expect(old.text).toBe('/lean-gate:ponytail lite do x')
  expect(old.words.length).toBe(1)
  expect(old.lines).toEqual(['ponytail lite and grilling for loose requests, sent with this message'])
})

test('grilling: a changed setting counts from the next chat, and /grill is refused while it is off', () => {
  const lean = new LeanChat(style('off'), SKILLS)
  for (const [when, label] of [['off', ''], ['fuzzy', 'grilling for loose requests'], ['asked', ''], ['plans', 'grilling before plans']] as const) {
    lean.session(style(when), { keep: false, resumed: false })
    expect(send(lean, 'do x', [], style(when)).lines).toEqual(label === '' ? [] : [`${label}, sent with this message`])
  }
  const refused = lean.compose('/grill x', [], false, style('off'))
  expect('say' in refused && refused.clear).toBe(false)
  expect(send(lean, '/grill x', [], style('asked')).words).toContain('GRILL')
})
