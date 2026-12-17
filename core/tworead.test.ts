import { expect, test } from 'claude-code/testing'

import { linksIn, twoReadCheck } from './tworead'

test('D47: linksIn keeps relative paths once, strips anchors, drops URLs, absolute paths, .. and code that is no path', () => {
  const text = ['`CONTEXT.md#part`', '[stage](stages/01_alpha/)', '[again](CONTEXT.md)', '[url](https://example.com/a)', '[mail](mailto:a@example.com)',
    '[anchor](#top)', '[abs](/abs)', '[win](C:\\abs)', '[parent](../bad.md)', '[parent2](a/../bad.md)', '`npm test`', '`lean-gate job run x`'].join('\n')
  expect(linksIn(text)).toEqual(['CONTEXT.md', 'stages/01_alpha/'])
})

test('D47: twoReadCheck passes from CLAUDE.md, from AGENTS.md, and through a stage folder', () => {
  expect(twoReadCheck({ 'CLAUDE.md': 'Start at `CONTEXT.md`.', 'CONTEXT.md': 'Read `data/input.md` next.' })).toEqual({ pass: true, steps: ['CLAUDE.md', 'CONTEXT.md'] })
  expect(twoReadCheck({ 'AGENTS.md': 'Read `CONTEXT.md`.', 'CONTEXT.md': 'Read `other.md`.' })).toEqual({ pass: true, steps: ['AGENTS.md', 'CONTEXT.md'] })
  expect(twoReadCheck({ 'CLAUDE.md': 'See [bad](../bad.md) then [stage](stages/02_beta/).', 'stages/02_beta/CONTEXT.md': 'Read `data/input.md`.' })).toEqual({ pass: true, steps: ['CLAUDE.md', 'stages/02_beta/CONTEXT.md'] })
})

test('D47: twoReadCheck names each problem', () => {
  expect(twoReadCheck({})).toEqual({ pass: false, steps: [], problem: 'no CLAUDE.md or AGENTS.md' })
  expect(twoReadCheck({ 'CLAUDE.md': 'Read `other.md` only.' }).problem).toBe('the entry file names no CONTEXT.md or stage to start')
  expect(twoReadCheck({ 'CLAUDE.md': 'Start `stages/01_alpha/`.' }).problem).toBe('stages/01_alpha/CONTEXT.md is named but missing')
  expect(twoReadCheck({ 'CLAUDE.md': 'Start `CONTEXT.md`.', 'CONTEXT.md': '# Title\nRun `npm test`, nothing else.' })).toEqual({ pass: false, steps: ['CLAUDE.md', 'CONTEXT.md'], problem: 'CONTEXT.md names nothing to read next' })
})
