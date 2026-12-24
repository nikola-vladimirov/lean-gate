import { expect, test } from 'claude-code/testing'

import { PLACE } from './place'

test('place: a chat is told in under 1,200 characters where it runs and when each tool is right', () => {
  expect(PLACE.length).toBeLessThan(1200)
  for (const word of ['Obsidian app', 'vault', 'desktop', 'by default', 'test site', 'preview', 'built-in tools', 'untrusted', 'visible terminal tab', 'Web viewer is off', 'Core plugins', 'once']) {
    expect(PLACE).toContain(word)
  }
  expect(/[\u2013\u2014]/.test(PLACE)).toBe(false)
})
