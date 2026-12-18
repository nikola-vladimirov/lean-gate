import { expect, test } from 'claude-code/testing'

import { bigLine, countable, FIXED, hiddenRepoLine, missing } from './ignore'

test('P8 ignore: backups, archive and releases have their own lines, so they are not counted', () => {
  expect(countable(['a', 'backups', 'archive', 'releases', 'Releases2', 'b'], 'E:/ws', [])).toEqual(['a', 'Releases2', 'b'])
})

test('P8 ignore: a registered project, or a folder holding one, stays out; the registry and the folder are compared in lower case with forward slashes', () => {
  const registry = ['e:/claude sessions/hub/product', 'e:/claude sessions/tokenforge']
  expect(countable(['Hub', 'TokenForge', 'big', 'hubby'], 'E:\\Claude Sessions', registry)).toEqual(['big', 'hubby'])
  // a trailing slash and a doubled one do not matter; Git Bash's /e/ is e:/
  expect(countable(['Hub'], 'E:/Claude Sessions//', registry)).toEqual([])
  expect(countable(['Hub'], '/e/Claude Sessions/', registry)).toEqual([])
  // the drive root
  expect(countable(['Kid'], 'E:\\', ['e:/kid/proj'])).toEqual([])
})

test('P8 ignore: a name goes in with the characters a glob reads as its own escaped', () => {
  expect(bigLine('big')).toBe('/big/')
  expect(bigLine('Old [2024]')).toBe('/Old \\[2024\\]/')
  expect(bigLine('a*b?c\\d')).toBe('/a\\*b\\?c\\\\d/')
  expect(hiddenRepoLine("Nick's repo")).toBe("!/Nick's repo/")
  expect(FIXED).toEqual(['backups/', 'archive/', 'releases/', '*.zip'])
})

test('P8 ignore: only the lines the file lacks are added, once each, whatever its line ends; a file with no final newline is read whole', () => {
  expect(missing(['/big/', 'backups/', '*.zip', '/big/'], '*.zip')).toEqual(['/big/', 'backups/'])
  expect(missing(['/big/', 'backups/'], '/big/\r\nbackups/\r\n')).toEqual([])
  expect(missing(['backups/'], 'x\n\n\n')).toEqual(['backups/'])
  expect(missing(['backups/'], '')).toEqual(['backups/'])
  // a line with a trailing space is another line
  expect(missing(['backups/'], 'backups/ \n')).toEqual(['backups/'])
})
