import { expect, test } from 'claude-code/testing'

import type { MemoryLayer } from './memory'
import { cksum, countNotes, indexLine, linkNames, listLines, memArgs, memCut, memKey, noteLine, noteText, pickLayer, planFile, projectRows, relink, restOf, tailLines } from './memcmd'

const bytes = (text: string) => new TextEncoder().encode(text)

test('P8 memory: cksum is the POSIX one (known values from the cksum program)', () => {
  expect(cksum(bytes(''))).toBe(4294967295)
  expect(cksum(bytes('abc'))).toBe(1219131554)
  expect(cksum(bytes('Проект'))).toBe(2981797664)
})

test('P8 memory: a project key is ASCII lower case with one hyphen per other byte, trimmed at both ends', () => {
  expect(memKey('Lean-Project')).toBe('lean-project')
  expect(memKey('My App_2.0')).toBe('my-app_2.0')
  expect(memKey('..hidden--')).toBe('hidden')
  expect(memKey('-.x')).toBe('x')
  expect(memKey('Café Shop')).toBe('caf---shop')
  expect(memKey('a/b')).toBe('a-b')
})

test('P8 memory: a name with no ASCII letter left is keyed by its checksum, an empty name has no key', () => {
  expect(memKey('Проект')).toBe('p-2981797664')
  expect(memKey('..')).toBe(`p-${cksum(bytes('..'))}`)
  expect(memKey('')).toBe('')
})

test('P8 memory: --project, --layer and --tag are taken out, a missing value is empty, the rest is joined by line breaks', () => {
  expect(memArgs(['fixed', '--tag', 'state', 'the', 'bug', '--project', 'Alpha'])).toEqual({ project: 'Alpha', tag: 'state', layer: '', words: 'fixed\nthe\nbug' })
  expect(memArgs(['x', '--project'])).toEqual({ project: '', tag: 'note', layer: '', words: 'x' })
  expect(memArgs(['--layer', 'pack:wp', '--bogus'])).toEqual({ project: '', tag: 'note', layer: 'pack:wp', words: '--bogus' })
  expect(memArgs(['', 'a'])).toEqual({ project: '', tag: 'note', layer: '', words: 'a' })
  expect(memArgs(['a', '', 'b']).words).toBe('a\n\nb')
})

test('P8 memory: the note is the words joined by spaces with the trailing spaces gone, as a dated line', () => {
  expect(noteText('fixed\nthe login bug \n')).toBe('fixed the login bug')
  expect(noteText('a\n\nb')).toBe('a  b')
  expect(noteText('')).toBe('')
  expect(noteLine('2026-12-18', 'decision', 'chose Laravel')).toBe('- 2026-12-18 [decision] chose Laravel\n')
  expect(restOf('--apply\n\n--quiet')).toEqual(['--apply', '--quiet'])
  expect(restOf('')).toEqual([])
})

test('P8 memory: only lines that start with "- " are notes, numbered by their own line', () => {
  const text = '# title\n- 2026-12-01 [note] one\n\n- 2026-12-02 [note] two'
  expect(countNotes(text)).toBe(2)
  expect(listLines(text)).toEqual(['2  2026-12-01 [note] one', '4  2026-12-02 [note] two'])
  expect(countNotes('')).toBe(0)
  expect(listLines('no notes here\n')).toEqual([])
})

test('P8 memory: tail keeps the last lines and the absence of a final line end', () => {
  expect(tailLines('a\nb\nc\n', 2)).toBe('b\nc\n')
  expect(tailLines('a\nb\nc', 2)).toBe('b\nc')
  expect(tailLines('a\n', 5)).toBe('a\n')
  expect(tailLines('', 3)).toBe('')
})

test('P8 memory: a note over 90 bytes is cut at 89 and an ellipsis, never in the middle of a character', () => {
  expect(memCut('x'.repeat(90), 90)).toBe('x'.repeat(90))
  expect(memCut('x'.repeat(91), 90)).toBe(`${'x'.repeat(89)}…`)
  const cyrillic = 'ж'.repeat(60)
  expect(memCut(cyrillic, 90)).toBe(`${'ж'.repeat(44)}…`)
})

test('P8 memory: the index line has the count, the newest note, the layers and the links, and nothing for an empty memory', () => {
  const notes = '- 2026-12-01 [decision] chose Laravel\n- 2026-12-02 [note] login works\n'
  expect(indexLine('alpha', notes, '', '')).toBe('memory alpha: 2 notes, last 2026-12-02; newest: [note] login works')
  expect(indexLine('alpha', notes, 'wp (1), group (2)', 'beta\ngamma\n')).toBe('memory alpha: 2 notes, last 2026-12-02; newest: [note] login works; layers: wp (1), group (2); linked: beta, gamma')
  expect(indexLine('alpha', '', '', 'beta\n')).toBe('memory alpha: 0 notes; linked: beta')
  expect(indexLine('alpha', '', 'wp (1)', '')).toBe('memory alpha: 0 notes; layers: wp (1)')
  expect(indexLine('alpha', '', '', '')).toBeUndefined()
  expect(indexLine('alpha', 'oddline', '', 'x\n')).toBe('memory alpha: 0 notes; linked: x')
})

test('P8 memory: a last line that is no note still gives its second word, or itself when it has no space', () => {
  expect(indexLine('a', '- 2026-12-01 [note] x\nstray', '', '')).toBe('memory a: 1 notes, last stray; newest: stray')
})

test('P8 memory: links are the complete lines that are keys; link and unlink rewrite the list', () => {
  expect(linkNames('beta\ngamma\n')).toEqual(['beta', 'gamma'])
  expect(linkNames('beta\ngamma')).toEqual(['beta'])
  expect(linkNames('../etc\n..\n.\na/b\nok\n')).toEqual(['ok'])
  expect(relink('beta\ngamma\n', 'beta', true)).toBe('gamma\nbeta\n')
  expect(relink('beta\ngamma\n', 'beta', false)).toBe('gamma\n')
  expect(relink('', 'beta', true)).toBe('beta\n')
  expect(relink('beta', 'gamma', true)).toBe('beta\ngamma\n')
})

test('P8 memory: projects are most notes first, equal counts last name first', () => {
  const rows = [{ name: 'a', count: 1 }, { name: 'c', count: 10 }, { name: 'b', count: 1 }, { name: 'd', count: 2 }]
  expect(projectRows(rows)).toEqual(['10  c', '2  d', '1  b', '1  a'])
  expect(projectRows([])).toEqual([])
})

test('P8 memory: the decision log is docs/PLAN.md, else the newest PLAN-<n.n>.md by name, else none', () => {
  expect(planFile(true, ['PLAN-9.9.md'], ['PLAN-9.9.md'])).toBe('docs/PLAN.md')
  expect(planFile(false, ['PLAN-3.1.md', 'PLAN-runners.md', 'PLAN-10.0-archive.md'], ['PLAN-4.0.md'])).toBe('PLAN-4.0.md')
  expect(planFile(false, ['PLAN-4.9.md', 'PLAN-4.10.md'], [])).toBe('docs/PLAN-4.10.md')
  expect(planFile(false, ['PLAN-4.0.md'], ['PLAN-4.0.md'])).toBe('docs/PLAN-4.0.md')
  expect(planFile(false, ['PLAN-3.1.md'], ['PLAN-10.0.md'])).toBe('PLAN-10.0.md')
  expect(planFile(false, ['notes.md'], ['PLAN.md'])).toBe('')
})

const layers: MemoryLayer[] = [
  { key: 'group-outer', kind: 'group', name: 'Outer' },
  { key: 'group-inner', kind: 'group', name: 'Inner' },
  { key: 'pack-wordpress', kind: 'pack', name: 'wordpress' },
]

test('P8 memory: --layer group is the nearest group, a name is found by its lower case, and the refusals say why', () => {
  expect(pickLayer(layers, 'group').layer?.key).toBe('group-inner')
  expect(pickLayer(layers, 'group:').layer?.key).toBe('group-inner')
  expect(pickLayer(layers, 'group:outer').layer?.key).toBe('group-outer')
  expect(pickLayer(layers, 'pack:WordPress').layer?.key).toBe('pack-wordpress')
  expect(pickLayer([], 'group').error).toBe('this folder is under no group folder (a parent with RULES.md or docs/RULES.md)')
  expect(pickLayer(layers, 'pack').error).toBe('give the pack name: pack:<name>')
  expect(pickLayer(layers, 'pack:').error).toBe('give the pack name: pack:<name>')
  expect(pickLayer(layers, 'pack:bricks').error).toBe('no pack bricks for this folder (lean-gate memory layers)')
  expect(pickLayer(layers, 'team:x').error).toBe('the layer is group, group:<name> or pack:<name>')
})
