import { expect, test } from 'claude-code/testing'

import { addAliases, addProjectRow, folderCell, parseProjects, registry, sameRegistry, setStatus } from './projectsmd'

const VAULT = 'E:/Claude Sessions'
const DOC = [
  '# PROJECTS',
  '',
  'Notes | not a table',
  '',
  '| Project | Folder | Status | Start file |',
  '|---|---|---|---|',
  '| Workspace (rules, map) | root | active | `RULES.md` |',
  '| TokenForge old (retired 13-11, history) | `TokenForge/tokenforge/` | retired | x |',
  '| Nashenski Engine | `Nashenski/Nashenski Engine/` | active | x |',
  '| lean-project (lean-gate plugin source) | lean-project | parked | x |',
  '| Outside | `D:/work/site` | active | x |',
  '| Root folders and repos | `\\` | active | x |',
  '',
  '| Name | Folder |',
  '|---|---|',
  '| second table | `zzz/` |',
  '',
].join('\n')
const ROOT = { name: 'Claude Sessions', path: VAULT, aliases: ['Workspace', 'Root folders and repos'] }
const ENGINE = { name: 'Nashenski Engine', path: `${VAULT}/Nashenski/Nashenski Engine`, aliases: ['Nashenski Engine'] }

test('the first table with a Folder column is the registry; retired rows are left out, a folder listed twice is one project', () => {
  expect(parseProjects(DOC, VAULT)).toEqual([
    ROOT,
    ENGINE,
    { name: 'lean-project', path: `${VAULT}/lean-project`, aliases: ['lean-project'] },
    { name: 'site', path: 'D:/work/site', aliases: ['Outside'] },
  ])
  expect(parseProjects('# no table\n', VAULT)).toEqual([])
  const own = [
    { name: 'tokenforge', path: `${VAULT}/TokenForge/tokenforge`, aliases: [] },
    { name: 'engine', path: `${VAULT}/Nashenski/Nashenski Engine`, aliases: [] },
    { name: 'Notes', path: `${VAULT}/Notes`, aliases: [] },
  ]
  expect(registry(DOC, VAULT, own).map(p => p.name)).toEqual(['Claude Sessions', 'Nashenski Engine', 'lean-project', 'site', 'Notes'])
  expect(registry(undefined, VAULT, own)).toEqual(own)
})

test('a new row goes after the last one, the rest of the file stays; a file with no table gets one', () => {
  expect(folderCell(VAULT, VAULT)).toBe('root')
  expect(folderCell('D:\\x', VAULT)).toBe('`D:/x`')
  expect(addProjectRow(DOC, { name: 'New | one', folder: folderCell(`${VAULT}/new`, VAULT), status: 'active' })).toBe(DOC.replace('| `\\` | active | x |\n', '| `\\` | active | x |\n| New \\| one | `new/` | active |  |\n'))
  const made = addProjectRow('', { name: 'New', folder: 'new/', status: 'active' })
  expect(made).toBe('# PROJECTS\n\n| Project | Folder | Status |\n|---|---|---|\n| New | `new/` | active |\n')
  expect(parseProjects(made, VAULT)).toEqual([{ name: 'new', path: `${VAULT}/new`, aliases: ['New'] }])
})

test('aliases are added to a row, with an Aliases column when the table has none', () => {
  const path = `${VAULT}/Nashenski/Nashenski Engine`
  const out = addAliases(DOC, VAULT, path, ['nashenski-engine', 'engine', 'Nashenski Engine'])
  expect(out).toContain('| Project | Folder | Status | Start file | Aliases |\n|---|---|---|---|---|\n| Workspace (rules, map) | root | active | `RULES.md` | |\n')
  expect(out).toContain('| Nashenski Engine | `Nashenski/Nashenski Engine/` | active | x | nashenski-engine, engine |\n')
  expect(parseProjects(out, VAULT)[1]).toEqual({ ...ENGINE, aliases: ['Nashenski Engine', 'nashenski-engine', 'engine'] })
  expect(addAliases(out, VAULT, path, ['engine'])).toBe(out)
  expect(addAliases(out, VAULT, VAULT, ['hub'])).toContain('| `RULES.md` | hub |')
  expect(addAliases(DOC, VAULT, `${VAULT}/nowhere`, ['x'])).toBe(DOC)
})

test('a status is set on every row of a folder, and retiring takes it out of the registry', () => {
  const retired = setStatus(DOC, VAULT, VAULT, 'retired 22-12-2026')
  expect(retired).toBe(DOC.replace('| root | active |', '| root | retired 22-12-2026 |').replace('| `\\` | active |', '| `\\` | retired 22-12-2026 |'))
  expect(parseProjects(retired, VAULT).map(p => p.name)).not.toContain('Claude Sessions')
  const bare = '| Project | Folder |\n|---|---|\n| a | `a/` |\n'
  expect(setStatus(bare, VAULT, `${VAULT}/a`, 'active')).toBe('| Project | Folder | Status |\n|---|---|---|\n| a | `a/` | active |\n')
  expect(setStatus(DOC, VAULT, `${VAULT}/nowhere`, 'retired')).toBe(DOC)
})

test('sameRegistry: words around the registry may change; names, folders, aliases and retiring may not', () => {
  expect(sameRegistry(DOC, DOC.replace('| `RULES.md` |', '| `OTHER.md` |').replace('# PROJECTS', '# Projects').replace('parked', 'active'), VAULT)).toBe(true)
  expect(sameRegistry(DOC, DOC.replace('lean-project | parked', 'lean-project | retired'), VAULT)).toBe(false)
  expect(sameRegistry(DOC, DOC.replace('| Outside |', '| Elsewhere |'), VAULT)).toBe(false)
  expect(sameRegistry(DOC, DOC.replace('`D:/work/site`', '`D:/work/other`'), VAULT)).toBe(false)
  expect(sameRegistry(DOC, addProjectRow(DOC, { name: 'n', folder: 'n/', status: 'retired' }), VAULT)).toBe(false)
})
