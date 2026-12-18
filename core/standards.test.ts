import { expect, test } from 'claude-code/testing'

import { TEMPLATE, fillTemplate, listedPaths, parseContract, setFrontmatter } from './jobs'
import {
  FILES,
  MAX_RECORD,
  RECORD,
  SOURCES,
  STALE_DAYS,
  TOOLS,
  WORKER,
  ageDays,
  ageWords,
  briefBody,
  contractText,
  dayNumber,
  isStandardsJob,
  nudgeLine,
  problemText,
  standing,
  statusLines,
  type Standing,
} from './standards'

const TODAY = '2026-12-18'
// The date n days before TODAY, as the record writes it.
const ago = (n: number): string => new Date(Date.UTC(2026, 11, 18 - n)).toISOString().slice(0, 10)
const record = (updated: unknown, tools: unknown = { wpcs: null, 'plugin-check': null, 'phpstan-wordpress': null }): string => JSON.stringify({ updated, tools })

test('D14: the age rule: 30 days is fresh, 31 is stale (29, 30 and 31)', () => {
  expect(STALE_DAYS).toBe(30)
  for (const [n, state] of [[0, 'fresh'], [1, 'fresh'], [29, 'fresh'], [30, 'fresh'], [31, 'stale'], [37, 'stale'], [400, 'stale']] as const) {
    const s = standing(record(ago(n)), TODAY)
    expect(s).toMatchObject({ state, updated: ago(n), age: n })
  }
})

test('D14: no file is missing, and a record that cannot be used is unreadable, never fresh and never stale', () => {
  expect(standing(undefined, TODAY)).toEqual({ state: 'missing' })
  const bad: [string, string][] = [
    ['', 'it is not JSON'],
    ['not json', 'it is not JSON'],
    ['[]', 'it is not a JSON object'],
    ['null', 'it is not a JSON object'],
    ['"2026-11-11"', 'it is not a JSON object'],
    ['{}', 'it has no "updated" date (YYYY-MM-DD)'],
    [JSON.stringify({ updated: 20261111 }), 'it has no "updated" date (YYYY-MM-DD)'],
    [record('2026-02-30'), '"2026-02-30" is not a date like 2026-11-11'],
    [record('2026-13-01'), '"2026-13-01" is not a date like 2026-11-11'],
    [record('11/11/2026'), '"11/11/2026" is not a date like 2026-11-11'],
    [record('2026-11-11T10:00'), '"2026-11-11T10:00" is not a date like 2026-11-11'],
    [record(''), '"" is not a date like 2026-11-11'],
    [record('0099-01-01'), '"0099-01-01" is not a date like 2026-11-11'],
    [record(ago(-2)), `its date ${ago(-2)} is in the future`],
    [record('2999-01-01'), 'its date 2999-01-01 is in the future'],
  ]
  for (const [text, why] of bad) expect(standing(text, TODAY)).toEqual({ state: 'unreadable', why })
  // one day ahead is a time zone, not a mistake
  expect(standing(record(ago(-1)), TODAY)).toMatchObject({ state: 'fresh', age: -1 })
  // a record that starts with a byte order mark still reads
  expect(standing(`\ufeff${record(ago(5))}`, TODAY)).toMatchObject({ state: 'fresh', age: 5 })
  // a date in the text is cut before it is shown, and shown as a quoted string (no line break reaches a terminal)
  const long = standing(record(`2026-11-11\n${'x'.repeat(100)}`), TODAY)
  expect(long.state === 'unreadable' ? long.why : '').toBe('"2026-11-11\\nxxxxxxxxx" is not a date like 2026-11-11')
})

test('D14: calendar days, not hours: month ends, a leap day and a bad date', () => {
  expect(dayNumber('1970-01-01')).toBe(0)
  expect(ageDays('2026-11-11', '2026-12-18')).toBe(37)
  expect(ageDays('2026-12-31', '2027-01-01')).toBe(1)
  expect(ageDays('2024-02-28', '2024-03-01')).toBe(2)
  expect(ageDays('2025-02-28', '2025-03-01')).toBe(1)
  expect(ageDays('2026-12-18', '2026-12-18')).toBe(0)
  expect(ageDays('2026-12-19', '2026-12-18')).toBe(-1)
  expect(ageDays('2024-02-30', '2024-03-01')).toBeUndefined()
  expect(ageDays('2024-02-29', '2024-03-01')).toBe(1)
  expect(ageDays('x', '2024-03-01')).toBeUndefined()
  expect(ageDays('2024-03-01', 'x')).toBeUndefined()
  expect(dayNumber('2026-1-1')).toBeUndefined()
  expect(dayNumber(' 2026-01-01')).toBeUndefined()
  expect(dayNumber('2026-00-10')).toBeUndefined()
})

test('D16: the tool versions come from the record: null is not recorded, a plain version shows, anything else is dropped', () => {
  const versions = (s: Standing) => (s.state === 'fresh' || s.state === 'stale' ? s.tools.map(t => `${t.id}=${t.version ?? '-'}`) : [])
  expect(TOOLS.map(t => t.id)).toEqual(['wpcs', 'plugin-check', 'phpstan-wordpress'])
  expect(versions(standing(record(ago(3)), TODAY))).toEqual(['wpcs=-', 'plugin-check=-', 'phpstan-wordpress=-'])
  expect(versions(standing(record(ago(3), { wpcs: '3.2.0', 'plugin-check': '1.9.0-beta.1', 'phpstan-wordpress': 'v2' }), TODAY))).toEqual(['wpcs=3.2.0', 'plugin-check=1.9.0-beta.1', 'phpstan-wordpress=v2'])
  expect(versions(standing(record(ago(3), { wpcs: 3, 'plugin-check': 'a b', 'phpstan-wordpress': '1.0\nrm -rf' }), TODAY))).toEqual(['wpcs=-', 'plugin-check=-', 'phpstan-wordpress=-'])
  expect(versions(standing(record(ago(3), { wpcs: 'x'.repeat(41) }), TODAY))[0]).toBe('wpcs=-')
  expect(versions(standing(record(ago(3), 'nope'), TODAY))).toEqual(['wpcs=-', 'plugin-check=-', 'phpstan-wordpress=-'])
  expect(versions(standing(record(ago(3), ['3.2.0']), TODAY))[0]).toBe('wpcs=-')
  expect(versions(standing(JSON.stringify({ updated: ago(3) }), TODAY))).toEqual(['wpcs=-', 'plugin-check=-', 'phpstan-wordpress=-'])
  // a key that is not a tool is never read
  expect(versions(standing('{"updated":"' + ago(3) + '","tools":{"__proto__":"9","other":"9"}}', TODAY))).toEqual(['wpcs=-', 'plugin-check=-', 'phpstan-wordpress=-'])
})

test('D14: the words: the nudge line is the one the owner chose, the status says the date, the age and the versions', () => {
  expect(nudgeLine(37)).toBe('lean-gate: WordPress standards last updated 37 days ago: run lean-gate standards update')
  expect([ageWords(0), ageWords(1), ageWords(2), ageWords(-1)]).toEqual(['today', '1 day ago', '2 days ago', 'today'])
  const stale = statusLines(standing(record(ago(37), { wpcs: '3.2.0' }), TODAY), 'C:/p/wp-standards.json')
  expect(stale).toEqual([
    'WordPress standards: last updated 2026-11-11, 37 days ago.',
    'That is over 30 days: run lean-gate standards update.',
    'Tool versions read at that update:',
    '  WPCS: 3.2.0',
    '  Plugin Check: no version recorded yet',
    '  phpstan-wordpress: no version recorded yet',
    'Record: C:/p/wp-standards.json',
  ])
  expect(statusLines(standing(record(ago(0)), TODAY), 'f')[0]).toBe('WordPress standards: last updated 2026-12-18, today.')
  expect(statusLines(standing(record(ago(30)), TODAY), 'f')[1]).toBe('Up to date: lean-gate asks for an update after 30 days.')
  expect(statusLines({ state: 'missing' }, 'f.json')).toEqual(['WordPress standards: no record of the last update. f.json is missing.', 'lean-gate health says what to do.'])
  expect(statusLines({ state: 'unreadable', why: 'it is not JSON' }, 'f.json')[0]).toBe('WordPress standards: no record of the last update. f.json cannot be used: it is not JSON.')
  expect(problemText({ state: 'missing' }, 'f.json')).toBe('f.json is missing')
  expect(RECORD).toBe('skills/lean-gate/reference/wp-standards.json')
  expect(MAX_RECORD).toBeGreaterThan(1000)
  const all = [nudgeLine(40), ...stale, ...statusLines({ state: 'missing' }, 'f')].join('\n')
  expect(all).not.toContain('\u2014')
  expect(all).not.toContain('\u2013')
})

const facts = (updated: string, tools = standing(record(updated), TODAY)) => ({ title: '2026-12-18-wp-standards: bring the WordPress standards up to date', updated, age: ageDays(updated, TODAY) ?? 0, today: TODAY, tools: tools.state === 'fresh' || tools.state === 'stale' ? tools.tools : [] })

test('D15, D16: the brief names the date to read from, the four source groups with their addresses, the files and the rules', () => {
  const text = briefBody(facts('2026-11-11'))
  expect(text).toContain('Last update: 2026-11-11 (37 days ago).')
  expect(text).toContain('Read all four groups of sources for what changed since 2026-11-11.')
  expect(SOURCES.map(g => g.group)).toEqual(['Handbooks and guidelines', 'Tool release notes', 'Platform news', 'Security write-ups'])
  for (const g of SOURCES) {
    expect(text).toContain(g.group)
    for (const l of g.links) {
      expect(l.url.startsWith('https://')).toBe(true)
      expect(text).toContain(`${l.name} (${l.url})`)
    }
  }
  for (const url of [
    'https://developer.wordpress.org/plugins/', 'https://developer.wordpress.org/plugins/wordpress-org/detailed-plugin-guidelines/', 'https://developer.wordpress.org/apis/security/',
    'https://github.com/WordPress/WordPress-Coding-Standards/releases', 'https://github.com/WordPress/plugin-check/releases', 'https://github.com/szepeviktor/phpstan-wordpress/releases',
    'https://make.wordpress.org/core/tag/dev-notes/', 'https://developer.woocommerce.com/blog/', 'https://patchstack.com/articles/', 'https://www.wordfence.com/blog/', 'https://wpscan.com/blog/',
  ]) expect(text).toContain(url)
  for (const f of FILES) expect(text).toContain(`\`${f.path}\``)
  // the rules the owner set
  expect(text).toContain('Make a branch in the lean-gate repo, for example `wp-standards-2026-12-18`')
  expect(text).toContain('Never on `main`.')
  expect(text).toContain('Write the what-changed list in `output/what-changed.md`')
  expect(text).toContain('Run the selftest: `bash bin/lean-gate selftest`.')
  expect(text).toContain('Ask the owner before merging, and again before releasing. Do not merge, push, tag or release without a clear yes to each.')
  expect(text).toContain(`in \`${RECORD}\`, set \`updated\` to that day's date`)
  expect(text).toContain('it fetched nothing, edited no guide and made no commit.')
  // no version recorded yet, then the ones that are
  expect(text).toContain('(none is recorded yet)')
  const recorded = briefBody(facts('2026-11-11', standing(record(ago(37), { wpcs: '3.2.0', 'plugin-check': '1.9.0' }), TODAY)))
  expect(recorded).toContain('(recorded now: WPCS 3.2.0, Plugin Check 1.9.0)')
  expect(`${text}${recorded}`).not.toContain('\u2014')
  expect(`${text}${recorded}`).not.toContain('\u2013')
  expect(text.endsWith('\n')).toBe(true)
})

test('D16: the brief is a sound job contract: four sections once each, every file listed is a usable input, no line the sandbox would copy', () => {
  const text = `---\nbrief: 2026-12-18-wp-standards\nproject: lean-gate\nworker: x\nkind: code\nstatus: draft\n---\n\n${briefBody(facts('2026-11-11'))}`
  const parsed = parseContract(text)
  expect(parsed.problems).toEqual([])
  expect(parsed.contract.status).toBe('draft')
  const inputs = listedPaths(text, 'inputs', 'E:/p/lean-gate')
  expect(inputs.refused).toEqual([])
  expect(inputs.paths).toEqual(FILES.map(f => f.path))
  expect(text.split('\n').some(l => /^\s*@file/i.test(l))).toBe(false)
  // the files an update may change: the record, the guide, its references and the checks
  expect(FILES[0]?.path).toBe(RECORD)
  expect(FILES.some(f => f.path === 'skills/lean-gate/WORDPRESS.md')).toBe(true)
  expect(FILES.filter(f => f.path.startsWith('core/')).length).toBeGreaterThan(1)
  expect(new Set(FILES.map(f => f.path)).size).toBe(FILES.length)
})

test('D16: only a new wp-standards job under docs/jobs is written into (the name is checked before any write)', () => {
  for (const ok of ['2026-12-18-wp-standards', '2026-12-18-wp-standards-2', '2026-12-18-wp-standards-9', '2026-12-18-wp-standards-10', '2026-12-18-wp-standards-99']) expect(isStandardsJob(ok)).toBe(true)
  const no = [
    '', '..', 'wp-standards', '2026-12-18-other', '2026-12-18-wp-standardsx', '2026-12-18-wp-standards-', '2026-12-18-wp-standards-0', '2026-12-18-wp-standards-1',
    '2026-12-18-wp-standards-100', '2026-12-18-wp-standards-x', '2026-12-18-wp-standards-2-3', '../2026-12-18-wp-standards', '2026-12-18-wp-standards/x', '2026-12-18-wp-standards/../x',
    '2026-12-18-wp-standards\n', 'C:/x/2026-12-18-wp-standards', '2026-12-18-WP-standards',
  ]
  for (const bad of no) expect(isStandardsJob(bad)).toBe(false)
})

test('D16: the contract keeps the frontmatter job new made, sets the worker, keeps the file\'s line ends, and is a sound contract', () => {
  const created = fillTemplate(TEMPLATE, { id: '2026-12-18-wp-standards', project: 'lean-gate', kind: 'code' })
  const body = briefBody(facts('2026-11-11'))
  const text = contractText(created, body, setFrontmatter) ?? ''
  expect(text.startsWith('---\nbrief: 2026-12-18-wp-standards\nproject: lean-gate\n')).toBe(true)
  expect(text.endsWith(`\n\n${body}`)).toBe(true)
  const parsed = parseContract(text)
  expect(parsed.problems).toEqual([])
  expect(parsed.contract).toMatchObject({ brief: '2026-12-18-wp-standards', project: 'lean-gate', kind: 'code', status: 'draft', worker: WORKER })
  // the template's own body is gone: no placeholder section is left
  expect(text).not.toContain('<one job, one line>')
  expect(text.split('## Inputs').length).toBe(2)
  // a template with Windows line ends gets a brief with Windows line ends, and a byte order mark is dropped
  const crlf = contractText(created.replace(/\n/g, '\r\n'), body, setFrontmatter) ?? ''
  expect(crlf.length).toBeGreaterThan(body.length)
  expect(crlf.replace(/\r\n/g, '').includes('\n')).toBe(false)
  expect(parseContract(crlf).problems).toEqual([])
  const bom = contractText(`\ufeff${created}`, body, setFrontmatter) ?? ''
  expect(bom.charCodeAt(0)).toBe(0x2d)
  expect(parseContract(bom).problems).toEqual([])
  // a file that setFront leaves without a frontmatter block gives nothing to write
  expect(contractText('# no frontmatter\n', body, t => t)).toBeUndefined()
})
