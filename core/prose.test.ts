import { expect, test } from 'claude-code/testing'

import {
  isProseFile,
  isUserFacing,
  openItemsIn,
  phrasesIn,
  proseOnly,
  symbolsIn,
  unverifiedClaimIn,
} from './prose'

test('proseOnly removes code fences inline code blockquotes and URLs', () => {
  const text = [
    'first',
    'before`hidden`after',
    'https://example.com/docs',
    '> quoted',
    '```ts',
    'hidden backticks',
    '```',
    'second',
    '~~~',
    'hidden tildes',
    '~~~',
    'third',
    '~~~',
    'hidden by an unclosed fence',
  ].join('\r\n')

  expect(proseOnly(text)).toBe([
    'first',
    'before after',
    ' ',
    'second',
    'third',
  ].join('\n'))
})

test('symbolsIn reports named classes and emoji in code order', () => {
  const enDash = String.fromCodePoint(0x2013)
  const curlyQuote = String.fromCodePoint(0x2018)
  const ellipsis = String.fromCodePoint(0x2026)
  const bullet = String.fromCodePoint(0x2022)
  const arrow = String.fromCodePoint(0x2192)
  const check = String.fromCodePoint(0x2713)
  const star = String.fromCodePoint(0x2605)
  const trademark = String.fromCodePoint(0x2122)
  const rocket = String.fromCodePoint(0x1f680)

  const all = [rocket, trademark, star, check, arrow, bullet, ellipsis, curlyQuote, enDash]
  expect(symbolsIn(all.join(' '))).toEqual([
    'dashes',
    'curly quotes',
    'the ellipsis character',
    'bullets',
    'arrows',
    'check marks',
    'stars',
    'trademark signs',
    'emoji',
  ])

  const hidden = [
    '`' + arrow + '`',
    '```',
    rocket,
    '```',
    '> ' + bullet,
  ].join('\n')
  expect(symbolsIn(hidden)).toEqual([])

  for (const text of ['Привет', 'café résumé', 'well-known', '5 - 3 = 2', '"straight quotes"']) {
    expect(symbolsIn(text)).toEqual([])
  }

  const pictographicCheck = String.fromCodePoint(0x2705)
  expect(symbolsIn(pictographicCheck)).toEqual(['check marks'])
})

test('phrasesIn normalizes phrases and respects word and code boundaries', () => {
  expect(phrasesIn('DeLvE\t  inTo\nthis', [' delve into '])).toEqual(['delve into'])

  const apostrophe = String.fromCodePoint(0x2019)
  expect(phrasesIn('it' + apostrophe + 's READY', ["it's ready"])).toEqual(["it's ready"])

  expect(phrasesIn('delve intoxicated', ['delve into'])).toEqual([])
  expect(phrasesIn('undelve into it', ['delve into'])).toEqual([])
  expect(phrasesIn('Проверка завершена', ['проверка'])).toEqual(['проверка'])
  expect(phrasesIn('проверками', ['проверка'])).toEqual([])

  expect(phrasesIn('Alpha', [' ALPHA ', 'alpha', '', '   '])).toEqual(['alpha'])
  expect(phrasesIn('Use `delve into` here', ['delve into'])).toEqual([])
})

test('isProseFile and isUserFacing classify names folders and Windows paths', () => {
  for (const path of ['README', 'README.md', 'CHANGELOG.md', 'FAQ.md', 'GUIDE.md']) {
    expect(isProseFile(path)).toBe(true)
    expect(isUserFacing(path)).toBe(true)
  }

  for (const path of ['site/notes.md', 'content/post.mdx', 'blog/article.rst']) {
    expect(isProseFile(path)).toBe(true)
    expect(isUserFacing(path)).toBe(true)
  }

  for (const path of ['docs/HANDOFF.md', 'docs/PLAN.md']) {
    expect(isProseFile(path)).toBe(true)
    expect(isUserFacing(path)).toBe(false)
  }

  expect(isProseFile('site/code.ts')).toBe(false)
  expect(isUserFacing('site/code.ts')).toBe(false)
  expect(isUserFacing('C:\\work\\blog\\post.md')).toBe(true)
  expect(isUserFacing('C:\\work\\README')).toBe(true)
})

test('openItemsIn returns supported labels only when followed by list items', () => {
  expect(openItemsIn('## Next steps\n- ship it')).toBe('Next steps')
  expect(openItemsIn('**Optional:**\n1. add docs')).toBe('Optional')
  expect(openItemsIn('Still open:\n* fix tests')).toBe('Still open')

  expect(openItemsIn('## Next steps\nJust a paragraph')).toBeUndefined()
  expect(openItemsIn('## Next steps\n- ship\n\nShould I proceed?')).toBeUndefined()
  expect(openItemsIn('```\n## Next steps\n- ship\n```')).toBeUndefined()
})

test('unverifiedClaimIn ignores negated untested and inline code claims', () => {
  expect(unverifiedClaimIn('it works')).toBe('works')
  expect(unverifiedClaimIn('all green')).toBe('all green')
  expect(unverifiedClaimIn('verified')).toBe('verified')

  for (const answer of ['not tested', 'I could not verify', "didn't pass", 'untested']) {
    expect(unverifiedClaimIn(answer)).toBeUndefined()
  }

  expect(unverifiedClaimIn('This `it works` is hidden')).toBeUndefined()
  expect(unverifiedClaimIn('not tested, but verified and all green')).toBe('verified')
})
