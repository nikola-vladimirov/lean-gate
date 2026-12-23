import { expect, test } from 'claude-code/testing'

import { describeStep, doneLine, findingCount, firstLine, lastLines, msysForm, outsideList, packsOf, planRow, versionProblem, walkAction } from './relwalk'

test('P8 release: a version is digits first and letters, digits, dots, plus and minus only, never a path or two dots', () => {
  expect(versionProblem('1.2.3')).toBeUndefined()
  expect(versionProblem('1.2.3-beta.1+build5')).toBeUndefined()
  for (const bad of ['v1.2.3', '../x', '1.2/3', '1..2', '1.2 3', '-1', '1.2.3;rm', '1\\2', '']) expect(versionProblem(bad)).toBe(`release: ${bad} is not a release version (like 1.2.3 or 1.2.3-beta.1)`)
})

test('P8 release: a step that asks the owner runs only when --go names it, a done one is passed over, the rest run', () => {
  expect(walkAction(false, '', 'bump', false)).toBe('run')
  expect(walkAction(false, 'push', 'bump', true)).toBe('run')
  expect(walkAction(true, '', 'push', false)).toBe('stop')
  expect(walkAction(true, 'github-release', 'push', false)).toBe('stop')
  expect(walkAction(true, 'push', 'push', false)).toBe('run')
  expect(walkAction(true, 'push', 'push', true)).toBe('run')
  expect(walkAction(true, '', 'push', true)).toBe('skip')
  expect(walkAction(true, 'deploy', 'push', true)).toBe('skip')
  expect(walkAction(true, 'Push', 'push', false)).toBe('stop')
  expect(walkAction(true, 'push ', 'push', false)).toBe('stop')
})

test('P8 release: a plan row is read as the shell read it, tabs running together', () => {
  expect(planRow('push\t1\t1\t0\tbuiltin')).toEqual({ step: 'push', asks: true, staging: false })
  expect(planRow('build-zip\t0\t0\t1\tglobal')).toEqual({ step: 'build-zip', asks: false, staging: true })
  expect(planRow('\t\tdeploy\t\t1\t1\t0\tglobal')).toEqual({ step: 'deploy', asks: true, staging: false })
  expect(planRow('')).toEqual({ step: '', asks: false, staging: false })
})

test('P8 release: an outward step says what it will do before the owner is asked', () => {
  expect(describeStep('push', '1.2.3', undefined)).toBe('git push origin HEAD, then git push origin v1.2.3')
  expect(describeStep('github-release', '1.2.3', undefined)).toBe('gh release create v1.2.3 --title v1.2.3 with the changelog section as notes')
  expect(describeStep('github-release', '1.2.3-beta.1', undefined)).toBe('gh release create v1.2.3-beta.1 --title v1.2.3-beta.1 with the changelog section as notes, marked pre-release')
  expect(describeStep('deploy', '1.2.3', 'rsync -a . host:/x')).toBe('run release_commands.deploy: rsync -a . host:/x')
  expect(describeStep('deploy', '1.2.3', undefined)).toBe('run release_commands.deploy: <none set>')
  expect(describeStep('deploy', '1.2.3', '')).toBe('run release_commands.deploy: <none set>')
})

test('P8 release: the packs are the lean-gate packs lines of AGENTS.md, split at commas and spaces, lower case, CR or not', () => {
  expect(packsOf('# x\n- lean-gate packs: WordPress, Text\n')).toEqual(['wordpress', 'text'])
  expect(packsOf('lean-gate packs:wordpress\r\nlean-gate packs: a  b,,c\n')).toEqual(['wordpress', 'a', 'b', 'c'])
  expect(packsOf('* lean-gate packs: x\n  lean-gate packs: y\n')).toEqual(['x', 'y'])
  expect(packsOf('Lean-Gate Packs: nope\nsee lean-gate packs: nope\n- lean-gate pack: nope\n')).toEqual([])
  expect(packsOf('')).toEqual([])
})

test('P8 release: findings are the lines that start with file:line:, and the output is shown by its last lines', () => {
  expect(findingCount('a.php:3: bad\nSECURITY AUDIT: 1 finding(s) in 1 file(s).\nb.js:10: also\nnot a: 5: no')).toBe(2)
  expect(findingCount('')).toBe(0)
  // A finding about a whole file has no line number, and a file name can hold a space: the closing counts say how many there are.
  expect(findingCount('api.php: REST handler with no capability or nonce check in this file\nmy file.php:3: bad\nSECURITY AUDIT: 2 finding(s) in 2 file(s).')).toBe(2)
  expect(findingCount('a.php: CRITICAL webhook-unverified: no signature check\nSCAN: 1 critical, 0 warning, 0 info in 1 file(s).\nSCAN: 0 critical, 0 warning, 0 info in 9 file(s).')).toBe(1)
  expect(lastLines('a\nb\nc', 2)).toBe('b\nc\n')
  expect(lastLines('', 30)).toBe('\n')
  expect(lastLines('x', 30)).toBe('x\n')
})

test('P8 release: the outside models are the chain lines joined by commas, and the head of a text is its first line', () => {
  expect(outsideList('ollama\tqwen\nopencode\tx\n')).toBe('ollama\tqwen,opencode\tx')
  expect(outsideList('')).toBe('')
  expect(firstLine('a\nb\n')).toBe('a\n')
  expect(firstLine('only')).toBe('only')
  expect(firstLine('')).toBe('')
})

test('P8 release: a done step is recorded as folder, target, version and step, and an old record is found in Git Bash form', () => {
  expect(doneLine('E:/x', 'plugin', '1.0.0', 'push')).toBe('E:/x\tplugin\t1.0.0\tpush')
  expect(msysForm('E:/Claude Sessions/x')).toBe('/e/Claude Sessions/x')
  expect(msysForm('c:/')).toBe('/c/')
  expect(msysForm('/already/posix')).toBe('/already/posix')
})
