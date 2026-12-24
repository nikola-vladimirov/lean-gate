import { expect, test } from 'claude-code/testing'

import { ARM_MS, settled, stand } from './arm'

test('G9: a button goes live only once its row has stood still on screen; hidden, moved or new words start over', () => {
  const at = '10 20 200 30\nRun this command? git status'
  const first = stand(undefined, at, 0)
  expect(settled(first, ARM_MS - 1)).toBe(false)
  expect(settled(stand(first, at, ARM_MS), ARM_MS)).toBe(true)
  expect(settled(stand(first, '10 60 200 30\nRun this command? git status', ARM_MS), ARM_MS)).toBe(false)
  expect(settled(stand(first, '10 20 200 30\nRun this command? git push', ARM_MS), ARM_MS)).toBe(false)
  expect(settled(stand(first, '', ARM_MS), ARM_MS + 5000)).toBe(false)
})
