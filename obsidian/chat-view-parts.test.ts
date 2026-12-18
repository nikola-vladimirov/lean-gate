import { expect, test } from 'claude-code/testing'

import { costLine, dataUrl, defang, fitSize, given, num, plain, statusOf, stopWords, until } from './chat-view-parts'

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

test('pane: the cost line says plan use with the API price, credits, tokens when there is no price, and the cache saving', () => {
  expect(costLine('account', { kind: 'cost', turnUsd: 0.0123 })).toBe('on plan (API price $0.01)')
  expect(costLine('api', { kind: 'cost', turnUsd: 0.5 })).toBe('$0.50 from credits')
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

test('pane: agent text is made safe to draw: images become links, script links are blocked, HTML is shown as text', () => {
  expect(defang('see ![a chart](https://example.com/c.png) here')).toBe('see [image: a chart](https://example.com/c.png) here')
  expect(defang('![x][ref]')).toBe('[image: x][ref]')
  expect(defang('[click](javascript:alert(1))')).toBe('[click](#blocked:alert(1))')
  expect(defang('[click]( <data:text/html;base64,AAAA>)')).toContain('#blocked:')
  expect(defang('[file](file:///C:/secret.txt)')).toBe('[file](#blocked:///C:/secret.txt)')
  expect(defang('a <b>bold</b> and <img src="x"> and 1 < 2')).toBe('a &lt;b>bold&lt;/b> and &lt;img src="x"> and 1 < 2')
  // code is left alone, fenced or inline
  expect(defang('use `<script>` here')).toBe('use `<script>` here')
  expect(defang('```html\n<img src="x">\n![i](x)\n```\nafter <b>')).toBe('```html\n<img src="x">\n![i](x)\n```\nafter &lt;b>')
  expect(defang('~~~\n<div>\n~~~\n<div>')).toBe('~~~\n<div>\n~~~\n&lt;div>')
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
