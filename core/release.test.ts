import { expect, test } from 'claude-code/testing'

import {
  bumpMismatches,
  changelogSection,
  checksFor,
  compareVersions,
  COMPOSER_AUDIT,
  composerAuditCounts,
  findingProblems,
  findingsPath,
  findingsTemplate,
  insecureLine,
  isSecuritySensitive,
  isStagingTarget,
  launch,
  manifestsWithoutLock,
  NPM_AUDIT,
  npmAuditCounts,
  parseFindings,
  parseRecipes,
  planRows,
  reviewPlan,
  satisfies,
  stepName,
  versionsIn,
} from './release'

test('stepName and parseRecipes read release targets requirements and errors', () => {
  expect(stepName(' Audit_Security ')).toBe('audit-security')
  expect(parseRecipes([
    '# Project',
    'target production: push',
  ].join('\n'))).toEqual({ targets: [], errors: [] })

  expect(parseRecipes([
    '```md',
    '## Release',
    'target preview: audit security (staging: playground-test)',
    '```',
  ].join('\n'))).toEqual({
    targets: [
      {
        name: 'preview',
        steps: ['audit-security'],
        staging: ['playground-test'],
        requires: [],
      },
    ],
    errors: [],
  })

  const parsed = parseRecipes([
    '# Project',
    '## Release',
    'requires: Lean-Gate >= v1.2.3',
    'target production: audit security, push (staging: playground-test)',
    'requires: WordPress = v6.8',
    'target staging: bump, custom-check',
    '## Notes',
    'target ignored: push',
  ].join('\n'), ['custom-check'])

  expect(parsed).toEqual({
    targets: [
      {
        name: 'production',
        steps: ['audit-security', 'push'],
        staging: ['playground-test'],
        requires: [
          { project: 'lean-gate', op: '>=', version: '1.2.3' },
          { project: 'wordpress', op: '=', version: '6.8' },
        ],
      },
      {
        name: 'staging',
        steps: ['bump', 'custom-check'],
        staging: [],
        requires: [
          { project: 'lean-gate', op: '>=', version: '1.2.3' },
        ],
      },
    ],
    errors: [],
  })

  const invalid = parseRecipes([
    '## Release',
    'target production: unknown-step',
    'target production: audit_security',
  ].join('\n'))

  expect(invalid.errors).toEqual([
    'target production: unknown step unknown-step (D20: steps come from the library, custom commands from release_commands in the global file)',
    'target production is named twice',
  ])
})

test('isStagingTarget recognizes nonproduction target names', () => {
  for (const name of ['staging', 'wp-test', 'dev', 'preview.site']) {
    expect(isStagingTarget(name)).toBe(true)
  }
  for (const name of ['production', 'github', 'latest']) {
    expect(isStagingTarget(name)).toBe(false)
  }
})

test('planRows orders staging approvals optional audits and commands', () => {
  const target = (name: string, steps: string[], staging: string[] = []) => ({
    name,
    steps,
    staging,
    requires: [],
  })

  const outward = planRows(target(
    'production',
    ['bump', 'push', 'github-release'],
    ['playground-test'],
  ))
  expect(outward.map(row => row.step)).toEqual([
    'bump',
    'playground-test',
    'push',
    'github-release',
  ])
  expect(outward.map(row => row.asks)).toEqual([false, false, true, true])

  const noOutward = planRows(target(
    'production',
    ['bump', 'tag'],
    ['playground-test'],
  ))
  expect(noOutward.map(row => row.step)).toEqual(['bump', 'tag', 'playground-test'])

  // The built-in push and GitHub release reach the real remote, so they ask even on a staging target; the owner's own deploy
  // command for a staging target does not.
  const staging = planRows(target('staging', ['bump', 'push', 'github-release']))
  expect(staging.map(row => row.asks)).toEqual([false, true, true])
  expect(planRows(target('staging', ['deploy']), ['deploy']).map(row => row.asks)).toEqual([false])
  expect(staging.map(row => row.staging)).toEqual([true, true, true])

  const optional = target('production', ['audit-wporg', 'audit-a11y', 'push'])
  expect(planRows(optional).map(row => row.step)).toEqual(['push'])
  expect(planRows(optional, [], ['audit-wporg']).map(row => row.step)).toEqual([
    'audit-wporg',
    'push',
  ])
  expect(planRows(optional, [], ['wporg']).map(row => row.step)).toEqual([
    'audit-wporg',
    'push',
  ])

  const commands = planRows(
    target('production', ['bump', 'custom-check', 'svn-deploy']),
    ['custom-check'],
  )
  expect(commands.map(row => row.command)).toEqual(['builtin', 'global', 'missing'])
})

test('compareVersions and satisfies follow semver and every operator', () => {
  expect(compareVersions('1.2.10', '1.2.9')).toBe(1)
  expect(compareVersions('v1.2.3', '1.2.3')).toBe(0)
  expect(compareVersions('1.0', '1.0.0')).toBe(0)
  expect(compareVersions('1.0.0-beta', '1.0.0')).toBe(-1)
  expect(compareVersions('1.0.0-beta.2', '1.0.0-beta.10')).toBe(-1)

  const requirement = (op: string, version: string) => ({
    project: 'demo',
    op,
    version,
  })
  expect(satisfies('1.2.3', requirement('>=', '1.2.3'))).toBe(true)
  expect(satisfies('1.2.4', requirement('>', '1.2.3'))).toBe(true)
  expect(satisfies('1.2.3', requirement('<=', '1.2.3'))).toBe(true)
  expect(satisfies('1.2.2', requirement('<', '1.2.3'))).toBe(true)
  expect(satisfies('v1.2.3', requirement('=', '1.2.3'))).toBe(true)
})

test('versionsIn and bumpMismatches read supported version files', () => {
  const found = versionsIn([
    {
      file: 'plugin.json',
      text: [
        '{',
        '  "name": "demo",',
        '  "version": "v1.2.3"',
        '}',
      ].join('\n'),
    },
    {
      file: 'package.json',
      text: [
        '{',
        '  "version": "2.0.0"',
        '}',
      ].join('\n'),
    },
    {
      file: 'composer.json',
      text: [
        '{',
        '  "version": "1.2.4"',
        '}',
      ].join('\n'),
    },
    {
      file: 'plugin.php',
      text: [
        '<?php',
        '/**',
        ' * Plugin Name: Demo',
        ' * Version: 1.2.3',
        ' */',
      ].join('\n'),
    },
    {
      file: 'style.css',
      text: [
        '/*',
        ' * Theme Name: Demo',
        ' * Version: 3.0.0',
        ' */',
      ].join('\n'),
    },
    {
      file: 'readme.txt',
      text: [
        '=== Demo ===',
        'Stable tag: 1.2.3',
      ].join('\n'),
    },
    { file: 'broken.json', text: '{' },
    {
      file: 'no-version.php',
      text: [
        '<?php',
        '// Nothing to read.',
      ].join('\n'),
    },
  ])

  expect(found).toEqual([
    { file: 'plugin.json', version: '1.2.3' },
    { file: 'package.json', version: '2.0.0' },
    { file: 'composer.json', version: '1.2.4' },
    { file: 'plugin.php', version: '1.2.3' },
    { file: 'style.css', version: '3.0.0' },
    { file: 'readme.txt', version: '1.2.3' },
  ])
  expect(bumpMismatches(found, '1.2.3')).toEqual([
    { file: 'package.json', version: '2.0.0' },
    { file: 'composer.json', version: '1.2.4' },
    { file: 'style.css', version: '3.0.0' },
  ])
})

test('changelogSection extracts only the requested version body', () => {
  const plain = [
    '# Changelog',
    '## 1.2.3',
    '',
    'Plain body.',
    '### Detail',
    'Still in the section.',
    '## 1.2.4',
    'Next body.',
  ].join('\n')
  expect(changelogSection(plain, '1.2.3')).toBe([
    'Plain body.',
    '### Detail',
    'Still in the section.',
  ].join('\n'))

  const dated = [
    '## [1.2.3] - 2026-01-01',
    'Dated body.',
    '## [1.2.4] - 2026-01-02',
    'Next body.',
  ].join('\n')
  expect(changelogSection(dated, '1.2.3')).toBe('Dated body.')

  const readme = [
    '= 1.2.3 =',
    'Readme body.',
    '= 1.2.4 =',
    'Next body.',
  ].join('\n')
  expect(changelogSection(readme, '1.2.3')).toBe('Readme body.')

  const nearMatches = [
    '## 1.2.30',
    'Wrong body.',
    '## 11.2.3',
    'Also wrong.',
  ].join('\n')
  expect(changelogSection(nearMatches, '1.2.3')).toBeUndefined()
  expect(changelogSection('## 1.2.4', '9.9.9')).toBeUndefined()
})

test('findingsPath findingsTemplate and parseFindings handle review tables', () => {
  expect(findingsPath(true, '/repo', '/data', 'demo', 'v1.2.3')).toBe(
    '/data/reviews/demo/1.2.3.md',
  )
  expect(findingsPath(false, '/repo', '/data', 'demo', 'v1.2.3')).toBe(
    '/repo/docs/reviews/1.2.3.md',
  )
  expect(parseFindings(findingsTemplate('demo', 'v1.2.3'))).toEqual([])

  const rows = parseFindings([
    '| severity | file:line | test | status | note |',
    '| --- | --- | --- | --- | --- |',
    '|  CRITICAL  |  plugin.php:8  |  security unit test  |  OPEN  |  Needs a fix  |',
  ].join('\n'))
  expect(rows).toEqual([
    {
      severity: 'critical',
      where: 'plugin.php:8',
      test: 'security unit test',
      status: 'open',
      note: 'Needs a fix',
    },
  ])
})

test('findingProblems enforces finding severity status and resolution', () => {
  const rows = [
    { severity: 'important', where: 'important.php:1', test: '', status: 'open', note: '' },
    { severity: 'critical', where: 'critical.php:2', test: '', status: 'open', note: '' },
    { severity: 'minor', where: 'minor.php:3', test: '', status: 'open', note: '' },
    { severity: 'minor', where: 'skipped-empty.php:4', test: '', status: 'skipped', note: '' },
    { severity: 'minor', where: 'skipped-reason.php:5', test: '', status: 'skipped', note: 'Not applicable' },
    { severity: 'minor', where: 'fixed-tested.php:6', test: 'regression test', status: 'fixed', note: '' },
    { severity: 'minor', where: 'fixed-untestable.php:7', test: '', status: 'fixed', note: 'untestable: generated file' },
    { severity: 'minor', where: 'fixed-empty.php:8', test: '', status: 'fixed', note: '' },
    { severity: 'blocker', where: 'severity.php:9', test: '', status: 'open', note: '' },
    { severity: 'minor', where: 'status.php:10', test: '', status: 'pending', note: '' },
  ]

  expect(findingProblems(rows)).toEqual([
    'important.php:1: open important finding',
    'critical.php:2: open critical finding',
    'skipped-empty.php:4: skipped with no reason',
    'fixed-empty.php:8: fixed with no failing test named (D47) and no "untestable:" reason',
    'severity.php:9: severity is critical, important or minor, not "blocker"',
    'status.php:10: status is open, fixed or skipped, not "pending"',
  ])
})

test('npmAuditCounts and composerAuditCounts read both audit formats', () => {
  expect(npmAuditCounts(JSON.stringify({
    metadata: {
      vulnerabilities: { critical: 1, high: 2, moderate: 3, low: 4, info: 5 },
    },
  }))).toEqual({ critical: 1, high: 2, other: 12 })

  expect(npmAuditCounts(JSON.stringify({
    advisories: {
      a: { severity: 'critical' },
      b: { severity: 'high' },
      c: { severity: 'moderate' },
      d: { severity: 'low' },
    },
  }))).toEqual({ critical: 1, high: 1, other: 2 })
  expect(npmAuditCounts('{bad json')).toBeUndefined()
  // npm says so in JSON when it could not audit (no lockfile, no network): that is no clean audit.
  expect(npmAuditCounts(JSON.stringify({ error: { code: 'ENOLOCK', summary: 'This command requires an existing lockfile.' } }))).toBeUndefined()
  expect(composerAuditCounts('{}')).toBeUndefined()

  expect(composerAuditCounts(JSON.stringify({
    advisories: {
      'vendor/a': [{ severity: 'critical' }, {}],
      'vendor/b': [{ severity: 'high' }, { severity: 'moderate' }],
    },
  }))).toEqual({ critical: 1, high: 2, other: 1 })
  expect(composerAuditCounts(JSON.stringify({ advisories: [] }))).toEqual({
    critical: 0,
    high: 0,
    other: 0,
  })
  expect(composerAuditCounts('{bad json')).toBeUndefined()
})

test('review fix 4: the Composer audit never loads the repo\'s plugins or scripts, and the npm audit is the plain one', () => {
  // Composer reads global options before the command name; a repo's own plugin or script would run with any other form.
  expect(COMPOSER_AUDIT).toEqual(['--no-plugins', '--no-scripts', 'audit', '--format=json', '--locked'])
  expect(NPM_AUDIT).toEqual(['audit', '--json'])
})

test('review fix 4: launch starts a .cmd or .bat through cmd.exe on Windows, quoted once more and verbatim, and anything else as it is', () => {
  const npm = 'C:\\Program Files\\nodejs\\npm.cmd'
  const comspec = 'C:\\WINDOWS\\system32\\cmd.exe'
  expect(launch(npm, NPM_AUDIT, true, comspec)).toEqual({
    command: comspec,
    args: ['/d', '/s', '/c', '""C:\\Program Files\\nodejs\\npm.cmd" "audit" "--json""'],
    verbatim: true,
  })
  // upper case and .bat count too; with no ComSpec the program is cmd.exe
  expect(launch('D:\\t\\NPM.BAT', ['x'], true, undefined)).toEqual({ command: 'cmd.exe', args: ['/d', '/s', '/c', '""D:\\t\\NPM.BAT" "x""'], verbatim: true })
  expect(launch('D:\\t\\npm.cmd', ['x'], true, '')).toMatchObject({ command: 'cmd.exe' })
  // a quote inside a value is dropped, so a value cannot close the quoting and add a command
  expect(launch('D:\\t\\a.cmd', ['p" & calc & "q'], true, comspec).args[3]).toBe('""D:\\t\\a.cmd" "p & calc & q""')
  // an .exe on Windows, and every program elsewhere (even one named .cmd), is started as it is
  expect(launch('C:\\php\\php.exe', ['a b', 'c'], true, comspec)).toEqual({ command: 'C:\\php\\php.exe', args: ['a b', 'c'], verbatim: false })
  expect(launch('/usr/bin/npm.cmd', ['audit'], false, comspec)).toEqual({ command: '/usr/bin/npm.cmd', args: ['audit'], verbatim: false })
})

test('manifestsWithoutLock pairs staged manifests with repository lockfiles', () => {
  const rootLock = (path: string) => path === 'package-lock.json'
  expect(manifestsWithoutLock(['package.json'], rootLock)).toEqual(['package.json'])
  expect(manifestsWithoutLock(['package.json', 'package-lock.json'], rootLock)).toEqual([])
  expect(manifestsWithoutLock(['package.json'], () => false)).toEqual([])

  const checked: string[] = []
  const nested = manifestsWithoutLock(['app/composer.json'], path => {
    checked.push(path)
    return path === 'app/composer.lock'
  })
  expect(nested).toEqual(['app/composer.json'])
  expect(checked).toEqual(['app/composer.lock'])
})

test('checksFor selects and groups commands by depth pack and tool', () => {
  const fast = checksFor(
    ['a.php', 'b.php', 'a.js', 'b.ts', 'one.sh', 'two.sh'],
    'fast',
    [],
  )
  expect(fast.map(run => run.tool)).toEqual(['php', 'eslint', 'bash', 'shellcheck'])
  expect(fast.find(run => run.tool === 'php')).toEqual({
    tool: 'php',
    argv: [
      ['php', '-l', 'a.php'],
      ['php', '-l', 'b.php'],
    ],
  })
  expect(fast.find(run => run.tool === 'bash')).toEqual({
    tool: 'bash',
    argv: [
      ['bash', '-n', 'one.sh'],
      ['bash', '-n', 'two.sh'],
    ],
  })
  expect(fast.find(run => run.tool === 'eslint')).toEqual({
    tool: 'eslint',
    argv: [['eslint', 'a.js', 'b.ts']],
  })

  expect(checksFor(['a.php'], 'fast', []).some(run => run.tool === 'phpcs')).toBe(false)
  expect(checksFor(['a.php'], 'fast', ['wordpress']).find(run => run.tool === 'phpcs')).toEqual({
    tool: 'phpcs',
    argv: [['phpcs', '-q', '--report=summary', 'a.php']],
  })

  const deep = checksFor(
    ['a.php', 'b.php', 'index.ts'],
    'deep',
    ['wordpress', 'laravel'],
  )
  expect(deep.filter(run => run.tool === 'phpstan')).toEqual([
    {
      tool: 'phpstan',
      argv: [['phpstan', 'analyse', '--no-progress', 'a.php', 'b.php']],
    },
  ])
  expect(deep.find(run => run.tool === 'tsc')).toEqual({
    tool: 'tsc',
    argv: [['tsc', '--noEmit']],
  })
})

test('insecureLine flags request input in dangerous PHP and JavaScript lines', () => {
  expect(insecureLine('eval($_GET["code"]);', 'demo.php')).toBe('eval on request input')
  expect(insecureLine('shell_exec($_GET["cmd"]);', 'demo.php')).toBe(
    'a shell command on request input',
  )
  expect(insecureLine('echo `$_GET[cmd]`;', 'demo.php')).toBe(
    'a shell command on request input',
  )

  expect(insecureLine(
    '$wpdb->get_results("SELECT * FROM items WHERE id = " . $_POST["id"]);',
    'demo.php',
  )).toBe('SQL with request input and no prepare')
  expect(insecureLine(
    '$wpdb->get_results($wpdb->prepare("SELECT * FROM items WHERE id = %d", $_POST["id"]));',
    'demo.php',
  )).toBeUndefined()

  expect(insecureLine("echo $_GET['x'];", 'demo.php')).toBe(
    'request input echoed unescaped',
  )
  expect(insecureLine("echo esc_html($_GET['x']);", 'demo.php')).toBeUndefined()
  expect(insecureLine('eval($value);', 'demo.php')).toBeUndefined()
  expect(insecureLine('eval(req.query.x);', 'demo.js')).toBe('eval on request input')
  expect(insecureLine('eval(req.query.x);', 'README.md')).toBeUndefined()
})

test('reviewPlan and isSecuritySensitive assign all review modes', () => {
  expect(isSecuritySensitive('src/auth.ts')).toBe(true)
  expect(isSecuritySensitive('src/view.ts')).toBe(false)

  const plain = ['src/view.ts', 'src/helper.ts']
  const sensitive = [
    'auth.ts',
    'login.ts',
    'password.ts',
    'token.ts',
    'secret.ts',
    'crypto.ts',
    'payment.ts',
    'checkout.ts',
    'order.ts',
  ]
  const outside = ['outside/a', 'outside/b']

  expect(reviewPlan('main+second', sensitive, [])).toEqual([
    'the main model reviews all 9 changed file(s)',
    'no approved outside model, so the main model again reviews the 9 security-sensitive file(s): auth.ts, login.ts, password.ts, token.ts, secret.ts, crypto.ts, payment.ts, checkout.ts, ...',
    'the main model verifies the second model findings before they go in the findings file',
  ])
  expect(reviewPlan('main+second', sensitive, outside)).toEqual([
    'the main model reviews all 9 changed file(s)',
    'outside/a reviews the 9 security-sensitive file(s): auth.ts, login.ts, password.ts, token.ts, secret.ts, crypto.ts, payment.ts, checkout.ts, ...',
    'the main model verifies the second model findings before they go in the findings file',
  ])
  expect(reviewPlan('main+second', plain, outside)).toEqual([
    'the main model reviews all 2 changed file(s)',
    'no security-sensitive files, so no second review',
  ])

  expect(reviewPlan('main', plain, [])).toEqual([
    'the main model reviews all 2 changed file(s)',
  ])
  expect(reviewPlan('main', plain, outside)).toEqual([
    'the main model reviews all 2 changed file(s)',
  ])

  expect(reviewPlan('outside-first', plain, [])).toEqual([
    'an approved outside model (none approved: the main model alone) reviews all 2 file(s) first',
    'the main model verifies each finding before it goes in the findings file',
  ])
  expect(reviewPlan('outside-first', plain, outside)).toEqual([
    'outside/a reviews all 2 file(s) first',
    'the main model verifies each finding before it goes in the findings file',
  ])

  expect(reviewPlan('two-outside', plain, [])).toEqual([
    'no approved outside model and no second approved model each review all 2 file(s)',
    'the main model verifies each finding before it goes in the findings file',
  ])
  expect(reviewPlan('two-outside', plain, outside)).toEqual([
    'outside/a and outside/b each review all 2 file(s)',
    'the main model verifies each finding before it goes in the findings file',
  ])
})
