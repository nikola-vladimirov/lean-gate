import { expect, test } from 'claude-code/testing'

import {
  ACP_TESTED,
  AGE_DAYS,
  DAY,
  archiveCheck,
  archiveSkip,
  cwdOf,
  dirOnPath,
  duplicateTools,
  findings,
  flavorOf,
  fmtBytes,
  globalGuards,
  hookRefs,
  inFlavor,
  isOlder,
  isOwnerFile,
  looseBackup,
  oldPluginVersion,
  olderVersion,
  parseShim,
  pathCommand,
  pickTarget,
  removedWorktree,
  render,
  retarget,
  safeTarget,
  shimText,
  staleCopy,
  versionKey,
  zipEnd,
  zipFiles,
  type Facts,
} from './health'
import { standing } from './standards'

const NOW = Date.UTC(2026, 11, 17)

// ---- A zip built by hand: central directory entries, then the end records.
const u16 = (n: number) => [n & 0xff, (n >> 8) & 0xff]
const u32 = (n: number) => [n & 0xff, (n >>> 8) & 0xff, (n >>> 16) & 0xff, (n >>> 24) & 0xff]
const u64 = (n: number) => [...u32(n % 2 ** 32), ...u32(Math.floor(n / 2 ** 32))]
const entry = (name: string, extra = 0, comment = 0) => [
  ...u32(0x02014b50), ...new Array<number>(24).fill(0),
  ...u16(name.length), ...u16(extra), ...u16(comment), ...new Array<number>(12).fill(0),
  ...[...name].map(c => c.charCodeAt(0)), ...new Array<number>(extra).fill(1), ...new Array<number>(comment).fill(2),
]
const eocd = (entries: number, size: number, offset: number, comment = 0) => [
  ...u32(0x06054b50), 0, 0, 0, 0, ...u16(entries), ...u16(entries), ...u32(size), ...u32(offset), ...u16(comment), ...new Array<number>(comment).fill(7),
]
const cdOf = (names: string[]) => names.flatMap(n => entry(n))

test('P7: a zip read back counts files, not folders, and follows a comment and ZIP64', () => {
  const cd = cdOf(['a/one.txt', 'a/', 'a/b/two.txt'])
  expect(zipFiles(Uint8Array.from(cd))).toEqual({ files: 2, entries: 3 })
  // extra and comment bytes inside an entry are skipped
  expect(zipFiles(Uint8Array.from([...entry('x.txt', 5, 3), ...entry('y/')]))).toEqual({ files: 1, entries: 2 })
  const data = new Array<number>(100).fill(9)
  const plain = Uint8Array.from([...data, ...cd, ...eocd(3, cd.length, 100)])
  expect(zipEnd(plain)).toEqual({ entries: 3, cdSize: cd.length, cdOffset: 100 })
  // a comment after the end record, with an end-record signature inside it, is not taken for the end
  const end = eocd(3, cd.length, 100, 30)
  end.splice(22, 4, 0x50, 0x4b, 0x05, 0x06)
  expect(zipEnd(Uint8Array.from([...data, ...cd, ...end]))).toEqual({ entries: 3, cdSize: cd.length, cdOffset: 100 })
  // ZIP64: the end record says 0xFFFF; the real count is in the ZIP64 record before its locator
  const rec = [...u32(0x06064b50), ...u64(44), 45, 0, 45, 0, ...u32(0), ...u32(0), ...u64(70000), ...u64(70000), ...u64(cd.length), ...u64(100)]
  const loc = [...u32(0x07064b50), ...u32(0), ...u64(100 + cd.length), ...u32(1)]
  const big = Uint8Array.from([...data, ...cd, ...rec, ...loc, ...eocd(0xffff, cd.length, 100)])
  expect(zipEnd(big)).toEqual({ entries: 70000, cdSize: cd.length, cdOffset: 100 })
  // exactly 65535 entries and no locator is a real count
  expect(zipEnd(Uint8Array.from([...data, ...cd, ...eocd(0xffff, cd.length, 100)]))?.entries).toBe(0xffff)
})

test('P7: a zip that is cut, padded or not a zip is not read (the removal then never happens)', () => {
  expect(zipEnd(Uint8Array.from([1, 2, 3]))).toBeUndefined()
  expect(zipEnd(Uint8Array.from(new Array<number>(80).fill(0)))).toBeUndefined()
  const cd = cdOf(['a.txt'])
  expect(zipFiles(Uint8Array.from([...cd, 0, 0, 0]))).toBeUndefined()
  expect(zipFiles(Uint8Array.from(cd.slice(0, cd.length - 2)))).toBeUndefined()
  expect(zipFiles(Uint8Array.from([1, 2, 3, 4]))).toBeUndefined()
  // a ZIP64 end record that is promised but missing
  const loc = [...u32(0x07064b50), ...u32(0), ...u64(0), ...u32(1)]
  expect(zipEnd(Uint8Array.from([...cd, ...loc, ...eocd(0xffff, cd.length, 0)]))).toBeUndefined()
})

test('P7: the count check refuses a zip that holds a different number of files', () => {
  expect(archiveCheck(3, { files: 3, entries: 4 }, 500).ok).toBe(true)
  const fewer = archiveCheck(3, { files: 2, entries: 2 }, 500)
  expect(fewer.ok).toBe(false)
  expect(fewer.why).toContain('2 files but 3')
  expect(archiveCheck(3, { files: 4, entries: 4 }, 500).ok).toBe(false)
  expect(archiveCheck(3, undefined, 500).ok).toBe(false)
  expect(archiveCheck(3, { files: 3, entries: 3 }, 0).ok).toBe(false)
  expect(archiveCheck(0, { files: 0, entries: 0 }, 22).ok).toBe(false)
})

test('P7: memory folders, the owner files, sign-in files and names a list file cannot carry stay out of an archive', () => {
  expect(archiveSkip('projects/p/memory/notes.md')).toBe('memory')
  expect(archiveSkip('lean-gate/Memory/a.md')).toBe('memory')
  expect(archiveSkip('.claude.old/lean-gate.json')).toBe('owner')
  expect(archiveSkip('x/_lean/careful.md')).toBe('owner')
  expect(archiveSkip('x/MACHINE.JSON')).toBe('owner')
  expect(archiveSkip('x/.credentials.json')).toBe('sign-in')
  expect(archiveSkip('.claude.old/Credentials/a.txt')).toBe('sign-in')
  expect(archiveSkip('x/my-credentials/a.txt')).toBeUndefined()
  expect(archiveSkip('-rf')).toBe('name')
  expect(archiveSkip('@other.tar')).toBe('name')
  expect(archiveSkip('p/\u0431.txt')).toBe('name')
  expect(archiveSkip('p/a\nb')).toBe('name')
  expect(archiveSkip('projects/p/3f2a.jsonl')).toBeUndefined()
  expect(archiveSkip('file-history/s/abc@v1')).toBeUndefined()
})

test('P7: the owner-only list is the gate\'s: by name anywhere, and anything under _lean', () => {
  for (const p of ['C:/h/.claude/lean-gate.json', 'lean-projects.json', 'a/lean-good.json', 'a/machine.json', 'x/setup-done', 'migrated-3.0', 'E:/ws/_lean/health.md', 'a\\_LEAN\\b', 'lean-gate.json.', 'lean-gate.json::$DATA']) expect(isOwnerFile(p)).toBe(true)
  for (const p of ['C:/h/.claude/settings.json', 'lean-gate.json.bak-2026', 'x/lean-lean/a.md', 'machine.json.txt']) expect(isOwnerFile(p)).toBe(false)
})

test('P7: age, removed worktrees and old plugin versions follow D18', () => {
  expect(AGE_DAYS.transcripts).toBe(30)
  expect(AGE_DAYS.snapshots).toBe(14)
  expect(isOlder(NOW - 31 * DAY, NOW, 30)).toBe(true)
  expect(isOlder(NOW - 30 * DAY, NOW, 30)).toBe(false)
  const wt = { slug: 'E--Claude-Worktrees-p-x', cwd: 'E:\\Claude Worktrees\\p\\x', cwdExists: false, rootExists: true, newestMs: NOW - 5 * DAY, nowMs: NOW }
  expect(removedWorktree(wt)).toBe(true)
  expect(removedWorktree({ ...wt, cwdExists: true })).toBe(false)
  // an unplugged drive is not a removed worktree
  expect(removedWorktree({ ...wt, rootExists: false })).toBe(false)
  expect(removedWorktree({ ...wt, cwd: undefined })).toBe(false)
  expect(removedWorktree({ ...wt, slug: 'E--Claude-Sessions-proj' })).toBe(false)
  expect(removedWorktree({ ...wt, newestMs: NOW - 3600_000 })).toBe(false)
  const head = '{"type":"x"}\n{"cwd":"E:\\\\Claude Worktrees\\\\p\\\\x","a":1}\n'
  expect(cwdOf(head)).toBe('E:\\Claude Worktrees\\p\\x')
  expect(cwdOf('{"type":"mode"}')).toBeUndefined()
  expect(cwdOf('{"cwd":"\\u00"}')).toBeUndefined()

  const installed = ['C:\\Users\\a\\.claude\\plugins\\cache\\lean-gate\\lean-gate\\3.0.4', 'C:\\Users\\a\\.claude\\plugins\\cache\\ponytail\\ponytail\\5.3.2']
  const dir = (v: string, p = 'lean-gate') => `E:/other/home/plugins/cache/${p}/${p}/${v}`
  expect(versionKey(installed[0] ?? '')).toBe('lean-gate/lean-gate/3.0.4')
  expect(oldPluginVersion(dir('3.0.1'), installed, NOW - 40 * DAY, NOW)).toBe(true)
  expect(oldPluginVersion(dir('3.0.4'), installed, NOW - 40 * DAY, NOW)).toBe(false)
  expect(oldPluginVersion(dir('3.0.5'), installed, NOW - 3600_000, NOW)).toBe(false)
  // a plugin with no installed version at all is not "old versions of an installed plugin"
  expect(oldPluginVersion(dir('1.0.0', 'gone'), installed, NOW - 40 * DAY, NOW)).toBe(false)
})

test('P7: loose config backups and a stale copy of the Claude folder are found by name', () => {
  for (const n of ['settings.json.bak-2026-12-17-cleanup', 'installed_plugins.json.bak-0.13.1', 'claude.json.bak', 'a.BAK', 'x.json.bak.1']) expect(looseBackup(n)).toBe(true)
  for (const n of ['settings.json', 'backup.md', 'a.bakery', 'bak']) expect(looseBackup(n)).toBe(false)
  for (const n of ['.claude.old-20261214-1151', '.claude.bak', '.claude-backup', '.Claude_copy-2']) expect(staleCopy(n, '.claude')).toBe(true)
  for (const n of ['.claude', '.claude.json', '.claudette', '.claude.older', '.claude.copy2']) expect(staleCopy(n, '.claude')).toBe(false)
  expect(staleCopy('cfg.old', 'cfg')).toBe(true)
})

test('P7: settings: ponytail twice, hooks of any shape, guards that belong to one kind of project', () => {
  expect(duplicateTools({ 'lean-gate@lean-gate': true, 'ponytail@ponytail': true })).toEqual(['ponytail@ponytail'])
  expect(duplicateTools({ 'lean-gate@lean-gate': true, 'ponytail@ponytail': false })).toEqual([])
  // without lean-gate, the standalone copy is the only copy
  expect(duplicateTools({ 'ponytail@ponytail': true })).toEqual([])
  expect(duplicateTools({ 'lean-gate@lean-gate': true, 'ponytail@ponytail': 'true' })).toEqual([])
  const hooks = {
    PreToolUse: [
      { matcher: 'Edit|Write|MultiEdit', hooks: [{ type: 'command', command: 'node "$HOME/.claude/hooks/laravel-guard.mjs"' }] },
      { matcher: 'Bash', hooks: [{ type: 'command', command: 'node "$HOME/.claude/hooks/laravel-guard.mjs"' }, { type: 'command' }] },
    ],
    Stop: 'nonsense',
    PostToolUse: [null, { matcher: 'Write', hooks: 'no' }, { hooks: [{ command: 'echo hi' }] }],
  }
  const refs = hookRefs(hooks)
  expect(refs.length).toBe(3)
  expect(globalGuards(refs)).toEqual(['laravel-guard.mjs'])
  expect(hookRefs(undefined)).toEqual([])
  expect(hookRefs([1])).toEqual([])
  expect(globalGuards([{ event: 'PreToolUse', matcher: 'Edit|Write', command: 'node builder-standards-gate.mjs' }])).toEqual([])
})

test('P7: a launcher is a simple one-line exec; anything that does more is not ours to rewrite', () => {
  const sh = '#!/bin/sh\nexec "/c/Users/me/AppData/Local/Programs/ai.opencode.desktop/resources/opencode-cli.exe" "$@"\n'
  expect(parseShim(sh, '')).toEqual({ form: 'sh', target: '/c/Users/me/AppData/Local/Programs/ai.opencode.desktop/resources/opencode-cli.exe', own: false })
  expect(parseShim('#!/usr/bin/env bash\n# lean-gate launcher\nexec /opt/x/tool "$@"', '.sh')).toEqual({ form: 'sh', target: '/opt/x/tool', own: true })
  const cmd = '@echo off\r\n"C:\\Users\\me\\AppData\\Local\\Programs\\ai.opencode.desktop\\resources\\opencode-cli.exe" %*\r\n'
  expect(parseShim(cmd, '.cmd')?.target).toBe('C:\\Users\\me\\AppData\\Local\\Programs\\ai.opencode.desktop\\resources\\opencode-cli.exe')
  expect(parseShim(shimText('cmd', 'C:\\x\\y.exe'), '.cmd')).toEqual({ form: 'cmd', target: 'C:\\x\\y.exe', own: true })
  expect(parseShim(shimText('sh', '/c/x/y.exe'), '')).toEqual({ form: 'sh', target: '/c/x/y.exe', own: true })
  // not simple: a second command, a pipe in a wrapper, a binary, a long file, the wrong form for the extension
  expect(parseShim('#!/bin/sh\ncd /tmp\nexec "/x/y" "$@"\n', '')).toBeUndefined()
  expect(parseShim('#!/bin/sh\nexec "/x/y" "$@" | tee log\n', '')).toBeUndefined()
  expect(parseShim('#!/bin/sh\nexec "/x/y" --flag "$@"\n', '')).toBeUndefined()
  expect(parseShim('exec "/x/y" "$@"\n', '')).toBeUndefined()
  expect(parseShim('MZ\u0090\u0000\u0003', '')).toBeUndefined()
  expect(parseShim(`#!/bin/sh\nexec "/x/y" "$@"\n${'# pad\n'.repeat(300)}`, '')).toBeUndefined()
  expect(parseShim('@echo off\r\ncd C:\\x\r\n"C:\\x\\y.exe" %*\r\n', '.cmd')).toBeUndefined()
  expect(parseShim(sh, '.cmd')).toBeUndefined()
  expect(parseShim(sh, '.ps1')).toBeUndefined()
})

test('P7: a corrected launcher keeps every other byte, and a program path is never put into quotes unchecked', () => {
  const cmd = '@echo off\r\n"C:\\a\\old.exe" %*\r\n'
  const shim = parseShim(cmd, '.cmd')
  expect(shim).toBeDefined()
  if (shim === undefined) return
  expect(retarget(cmd, shim, 'C:\\b\\new.exe')).toBe('@echo off\r\n"C:\\b\\new.exe" %*\r\n')
  for (const ok of ['C:/Program Files (x86)/a/b.exe', '/c/Users/me/AppData/Local/x/y.exe', 'C:\\Users\\me\\a b\\c.exe']) expect(safeTarget(ok)).toBe(true)
  for (const bad of ['', 'C:/a"b', 'C:/$(rm -rf x)/y.exe', 'C:/a`b`', 'C:/%PATH%/x.exe', 'C:/a;b', 'C:/a&b', 'C:/a\nb', 'C:/\u0431/x.exe', `C:/${'a'.repeat(400)}`]) expect(safeTarget(bad)).toBe(false)
})

test('P7: the path of a program keeps its style: /c/x, C:/x and C:\\x', () => {
  expect(flavorOf('/c/Users/me/x.exe')).toBe('msys')
  expect(flavorOf('C:/Users/me/x.exe')).toBe('drive')
  expect(flavorOf('C:\\Users\\me\\x.exe')).toBe('win')
  const p = 'C:/Users/me/AppData/x.exe'
  expect(inFlavor(p, 'msys', true)).toBe('/c/Users/me/AppData/x.exe')
  expect(inFlavor(p, 'win', true)).toBe('C:\\Users\\me\\AppData\\x.exe')
  expect(inFlavor('/c/Users/me/x.exe', 'drive', true)).toBe('C:/Users/me/x.exe')
  expect(inFlavor('/c/Users/me/x.exe', 'win', true)).toBe('C:\\Users\\me\\x.exe')
  expect(inFlavor('/c/dir/x', 'win', false)).toBe('/c/dir/x')
  expect(pickTarget(['C:/a/x.exe'], true)).toEqual({ target: 'C:/a/x.exe', many: ['C:/a/x.exe'] })
  // the same program spelled two ways is one candidate; two programs are the owner's choice
  expect(pickTarget(['C:/a/x.exe', '/c/A/x.exe'], true).target).toBeDefined()
  expect(pickTarget(['C:/a/x.exe', 'C:/b/x.exe'], true).target).toBeUndefined()
  expect(pickTarget([], true)).toEqual({ many: [] })
  expect(pickTarget(['/a/x', '/A/x'], false).target).toBeUndefined()
})

test('P7: the PATH check ignores slash style, case and trailing slashes on Windows; the owner\'s command saves the old value', () => {
  const dirs = ['C:\\Windows\\System32', '/c/Users/Me/.local/bin/', 'C:\\Program Files\\nodejs']
  expect(dirOnPath('C:/Users/me/.local/bin', dirs, true)).toBe(true)
  expect(dirOnPath('C:/Users/me/.local/bin2', dirs, true)).toBe(false)
  expect(dirOnPath('/home/Me/bin', ['/home/me/bin'], false)).toBe(false)
  const cmd = pathCommand("C:/Users/o'brien/.local/bin", 'E:/ws/backups/health-2026-12-17/user-path.txt', true)
  expect(cmd).toContain("[IO.File]::WriteAllText('E:\\ws\\backups\\health-2026-12-17\\user-path.txt', $p)")
  expect(cmd).toContain("'C:\\Users\\o''brien\\.local\\bin'")
  // The backup's folder is made first, an earlier save stays, and with nothing saved the PATH does not change.
  expect(cmd).toContain("if (-not [IO.File]::Exists('E:\\ws\\backups\\health-2026-12-17\\user-path.txt')) { [IO.File]::WriteAllText(")
  expect(cmd).toContain("if ([IO.File]::Exists('E:\\ws\\backups\\health-2026-12-17\\user-path.txt')) { [Environment]::SetEnvironmentVariable(")
  expect(cmd).toContain("CreateDirectory('E:\\ws\\backups\\health-2026-12-17')")
  expect(cmd.indexOf('CreateDirectory')).toBeLessThan(cmd.indexOf('WriteAllText'))
  expect(cmd.indexOf('WriteAllText')).toBeLessThan(cmd.indexOf('SetEnvironmentVariable'))
  expect(pathCommand('/home/me/.local/bin', '/x', false)).toContain('export PATH="/home/me/.local/bin:$PATH"')
  expect(pathCommand('/home/m"e/.local/bin', '/x', false)).not.toContain('export')
})

const CLEAN: Facts = {
  win: true,
  claudeDir: 'C:/h/.claude',
  backups: 'E:/ws/backups',
  date: '2026-12-17',
  localBin: { dir: 'C:/h/.local/bin', names: [], onPath: true },
  enabledPlugins: {},
  hooks: [],
  skills: [],
  loose: [],
  storage: {},
  staleLaunchers: [],
  strayTools: [],
  movedTools: [],
  standards: standing('{"updated":"2026-12-10","tools":{}}', '2026-12-17'),
}
const SUMMARY = { files: 12, bytes: 3 * 1024 * 1024, groups: 2, examples: ['a'], left: 0 }
// The Claude home of 2026-12-16: every issue that was fixed by hand the next day.
const OLD_HOME: Facts = {
  ...CLEAN,
  localBin: { dir: 'C:/h/.local/bin', names: ['claude.exe'], onPath: false },
  enabledPlugins: { 'lean-gate@lean-gate': true, 'ponytail@ponytail': true },
  hooks: [{ event: 'PreToolUse', matcher: 'Edit|Write', command: 'node "$HOME/.claude/hooks/laravel-guard.mjs"' }],
  skills: ['wp-block-themes', 'wp-rest-api', 'nash-wini-mcp', 'bricks-core'],
  loose: ['settings.json.bak-2026-12-01', 'lean-gate.json.bak-before-go'],
  storage: {
    'old-transcripts': SUMMARY,
    'removed-worktrees': { ...SUMMARY, examples: ['E--Claude-Worktrees-x'] },
    'old-snapshots': SUMMARY,
    'old-plugin-versions': { ...SUMMARY, examples: ['lean-gate 2.0.0', 'lean-gate 3.0.1'], left: 2 },
    'old-claude-copy': { ...SUMMARY, examples: ['.claude.old-20261214-1151'], left: 4 },
  },
  strayTools: [{ name: 'opencode', path: 'C:/o/cli/2.5.1/opencode-cli.exe', command: 'opencode' }],
  movedTools: [{ name: 'lmstudio', path: 'C:/lm/lms.exe' }],
  staleLaunchers: [{ name: 'opencode', files: ['C:/h/.local/bin/opencode', 'C:/h/.local/bin/opencode.cmd'], target: 'C:/o/resources/opencode-cli.exe', candidates: ['C:/o/opencode-cli.exe'] }],
}

test('P7: a clean home has no findings', () => {
  expect(findings(CLEAN)).toEqual([])
  expect(render([], CLEAN, true)).toEqual(['Health: nothing to fix.'])
})

test('P7: Health on the 2026-12-16 home finds every issue that was fixed by hand on 2026-12-17', () => {
  expect(findings(OLD_HOME).map(f => f.id)).toEqual([
    'duplicate-tools', 'skills-everywhere', 'guards-everywhere', 'path-local-bin', 'launcher-opencode', 'path-opencode', 'moved-lmstudio',
    'old-transcripts', 'removed-worktrees', 'old-snapshots', 'old-plugin-versions', 'old-claude-copy', 'loose-backups',
  ])
  const by = Object.fromEntries(findings(OLD_HOME).map(f => [f.id, f]))
  expect(by['skills-everywhere']?.title).toContain('WordPress: 2, Bricks: 1')
  expect(by['old-plugin-versions']?.lines.join(' ')).toContain('Left in place: 2 files')
  expect(by['old-claude-copy']?.title).toContain('.claude.old-20261214-1151')
})

test('P7: a size that was not read in time says "at least", and nothing counted yet is never shown as nothing', () => {
  const part = { ...SUMMARY, partial: true }
  const none = { files: 0, bytes: 0, groups: 0, examples: [], left: 0, partial: true }
  const got = findings({ ...CLEAN, storage: { 'old-transcripts': part, 'old-snapshots': none, 'old-claude-copy': { ...none, examples: ['.claude.old-x'] } } })
  expect(got.map(f => f.title)).toEqual([
    'Old chat logs: at least 12 files (3 MB) not touched for 30 days',
    'Old undo snapshots: not read in full in the time Health has',
    'A copy of the Claude folder (.claude.old-x): not read in full in the time Health has',
  ])
  expect(got.every(f => f.lines.join(' ').includes('Not all of it was read in time.'))).toBe(true)
  expect(findings({ ...CLEAN, storage: { 'old-snapshots': { ...none, partial: false } } })).toEqual([])
})

test('P7: every Fix that Health runs leaves a backup place and never writes an owner-only file; the owner\'s are printed', () => {
  for (const f of findings(OLD_HOME)) {
    if (f.fix.kind === 'run') {
      expect(f.writes.some(isOwnerFile)).toBe(false)
      expect(f.fix.does.length).toBeGreaterThan(20)
    }
  }
  const by = Object.fromEntries(findings(OLD_HOME).map(f => [f.id, f]))
  // moving the scan's record is machine.json: yours to run, printed, not run
  expect(by['moved-lmstudio']?.fix).toEqual({ kind: 'owner', command: 'lean-gate scan', why: 'it writes machine.json, which is yours' })
  expect(by['moved-lmstudio']?.writes.some(isOwnerFile)).toBe(true)
  // the PATH is the owner's too, and the command saves the old value into the backups folder first
  const path = by['path-local-bin']?.fix
  expect(path?.kind).toBe('owner')
  expect(path?.kind === 'owner' ? path.command : '').toContain('E:\\ws\\backups\\health-2026-12-17\\user-path.txt')
  // a guard needs a choice that Health does not make
  expect(by['guards-everywhere']?.fix.kind).toBe('hand')
  expect(by['duplicate-tools']?.writes).toEqual(['C:/h/.claude/settings.json'])
  expect(by['old-transcripts']?.fix).toMatchObject({ kind: 'run' })
  const zips = by['old-transcripts']?.fix
  expect(zips?.kind === 'run' ? zips.does : '').toContain('E:/ws/backups/claude-home-cleanup-2026-12-17/')
})

test('P7: a stale launcher is rewritten only when one program of that name was found and its path is safe', () => {
  const one = findings(OLD_HOME).find(f => f.id === 'launcher-opencode')
  expect(one?.fix.kind).toBe('run')
  expect(one?.writes).toEqual(['C:/h/.local/bin/opencode', 'C:/h/.local/bin/opencode.cmd'])
  const l = OLD_HOME.staleLaunchers[0]
  if (l === undefined) return
  const two = findings({ ...OLD_HOME, staleLaunchers: [{ ...l, candidates: ['C:/a/opencode-cli.exe', 'C:/b/opencode-cli.exe'] }] }).find(f => f.id === 'launcher-opencode')
  expect(two?.fix.kind).toBe('hand')
  expect(two?.writes).toEqual([])
  expect(two?.lines.join(' ')).toContain('Several programs')
  const none = findings({ ...OLD_HOME, staleLaunchers: [{ ...l, candidates: [] }] }).find(f => f.id === 'launcher-opencode')
  expect(none?.fix.kind).toBe('hand')
  const odd = findings({ ...OLD_HOME, staleLaunchers: [{ ...l, candidates: ['C:/a/$(x)/opencode-cli.exe'] }] }).find(f => f.id === 'launcher-opencode')
  expect(odd?.fix.kind).toBe('hand')
  expect(odd?.fix.kind === 'hand' ? odd.fix.steps : '').toContain('unusual characters')
})

test('P7: the PATH finding waits until something needs the folder, and goes once it is on the PATH', () => {
  expect(findings({ ...CLEAN, localBin: { dir: 'C:/h/.local/bin', names: [], onPath: false } })).toEqual([])
  expect(findings({ ...CLEAN, localBin: { dir: 'C:/h/.local/bin', names: ['a'], onPath: false } }).map(f => f.id)).toEqual(['path-local-bin'])
  expect(findings({ ...OLD_HOME, localBin: { dir: 'C:/h/.local/bin', names: ['claude.exe'], onPath: true } }).some(f => f.id === 'path-local-bin')).toBe(false)
})

test('P7: what the owner reads is plain: a Fix command per finding, no em dashes, sizes in words', () => {
  const text = render(findings(OLD_HOME), OLD_HOME, true).join('\n')
  for (const f of findings(OLD_HOME)) {
    if (f.fix.kind === 'run') expect(text).toContain(`lean-gate health fix ${f.id}`)
  }
  expect(text).toContain('Health: 13 things to look at. Nothing changes until you run a Fix.')
  expect(text).toContain('Fix (yours to run, it writes machine.json, which is yours):')
  expect(text).toContain('Fix: yours to choose.')
  expect(text).toContain('3 MB')
  expect(text).not.toContain('\u2014')
  expect(text).not.toContain('\u2013')
  expect(render(findings(OLD_HOME), OLD_HOME, false).join('\n')).toContain('no workspace found')
  expect(fmtBytes(0)).toBe('0 B')
  expect(fmtBytes(1536)).toBe('1.5 KB')
  expect(fmtBytes(9.3 * 1024 ** 3)).toBe('9.3 GB')
})

// ---- 3.1 D14 to D16: the WordPress standards finding

const TODAY = '2026-12-18'
const ago = (n: number): string => new Date(Date.UTC(2026, 11, 18 - n)).toISOString().slice(0, 10)
const withStandards = (text: string | undefined): Facts => ({ ...CLEAN, date: TODAY, standards: standing(text, TODAY) })
const ids = (f: Facts): string[] => findings(f).map(x => x.id)
// An em dash and an en dash, by code, so this file holds neither.
const DASHES = [String.fromCharCode(0x2014), String.fromCharCode(0x2013)]

test('D14: Health lists the WordPress standards only when they are over 30 days old (29, 30 and 31 days)', () => {
  for (const n of [0, 29, 30]) expect(ids(withStandards(`{"updated":"${ago(n)}"}`))).toEqual([])
  expect(ids(withStandards(`{"updated":"${ago(31)}"}`))).toEqual(['wp-standards-stale'])
  expect(ids(withStandards(`{"updated":"${ago(400)}"}`))).toEqual(['wp-standards-stale'])
})

test('D14: the stale finding says how many days in plain words, and its fix is the update command, which Health never runs itself', () => {
  const f = findings(withStandards(`{"updated":"${ago(37)}"}`))[0]
  expect(f?.id).toBe('wp-standards-stale')
  expect(f?.title).toBe('WordPress standards last updated 37 days ago')
  expect(f?.lines.join(' ')).toContain('2026-11-11')
  expect(f?.lines.join(' ')).toContain('after 30 days')
  expect(f?.fix).toEqual({ kind: 'owner', command: 'lean-gate standards update', why: 'it starts the update: it only writes a brief, and the guide changes only after you approve the merge' })
  // it writes no file of its own, so the owner-only net never has to refuse it
  expect(f?.writes).toEqual([])
  const text = render(findings(withStandards(`{"updated":"${ago(37)}"}`)), CLEAN, true).join('\n')
  expect(text).toContain('Health: 1 thing to look at. Nothing changes until you run a Fix.')
  expect(text).toContain('1. WordPress standards last updated 37 days ago')
  expect(text).toContain('Fix (yours to run, it starts the update: it only writes a brief, and the guide changes only after you approve the merge):')
  expect(text).toContain('        lean-gate standards update')
  for (const d of DASHES) expect(text).not.toContain(d)
})

test('D14: a missing record and a record that cannot be used are their own findings, not a stale one', () => {
  const missing = findings(withStandards(undefined))
  expect(missing.map(x => x.id)).toEqual(['wp-standards-missing'])
  expect(missing[0]?.title).toBe('The record of when the WordPress standards were updated is missing')
  expect(missing[0]?.lines).toEqual(['skills/lean-gate/reference/wp-standards.json is missing, so nothing can say how old the standards are.'])
  expect(missing[0]?.fix.kind).toBe('hand')
  expect(missing[0]?.writes).toEqual([])
  for (const bad of ['not json', '{}', '{"updated":"2026-02-30"}', `{"updated":"${ago(-5)}"}`]) {
    const [f] = findings(withStandards(bad))
    expect(f?.id).toBe('wp-standards-unreadable')
    expect(f?.title).toBe('The record of when the WordPress standards were updated cannot be used')
    expect(f?.lines.join(' ')).toContain('cannot be used: ')
    expect(f?.fix.kind).toBe('hand')
  }
})

test('D14: the standards finding sits after the PATH findings and before the archives, and joins the others in --json form', () => {
  const stale = standing(`{"updated":"${ago(37)}"}`, TODAY)
  expect(ids({ ...OLD_HOME, standards: stale })).toEqual([
    'duplicate-tools', 'skills-everywhere', 'guards-everywhere', 'path-local-bin', 'launcher-opencode', 'path-opencode', 'moved-lmstudio',
    'wp-standards-stale',
    'old-transcripts', 'removed-worktrees', 'old-snapshots', 'old-plugin-versions', 'old-claude-copy', 'loose-backups',
  ])
  // what --json prints for a finding: id, title, lines and fix
  const [f] = findings(withStandards(`{"updated":"${ago(37)}"}`))
  expect(JSON.parse(JSON.stringify({ id: f?.id, title: f?.title, lines: f?.lines, fix: f?.fix }))).toMatchObject({ id: 'wp-standards-stale', fix: { kind: 'owner', command: 'lean-gate standards update' } })
})

// ---- D8: the Claude chat adapter's version

test('D8: olderVersion compares dot parts as numbers, ignores a pre-release suffix, and never calls a version Health cannot read older', () => {
  expect(ACP_TESTED).toBe('0.118.1')
  expect(olderVersion('0.117.9', '0.118.1')).toBe(true)
  expect(olderVersion('0.118.1', '0.118.1')).toBe(false)
  expect(olderVersion('1.0.0', '0.118.1')).toBe(false)
  expect(olderVersion('0.118.1-beta.2', '0.118.1')).toBe(false)
  expect(olderVersion('garbage', '0.118.1')).toBe(false)
  // the other side being malformed is also not older, and a shorter version counts as zeros in the missing places
  expect(olderVersion('0.118.1', 'garbage')).toBe(false)
  expect(olderVersion('0.118', '0.118.1')).toBe(true)
  expect(olderVersion('0.118.1', '0.118')).toBe(false)
  // dot parts compare as numbers, not as text: 9 is older than 118, not newer
  expect(olderVersion('0.9.0', '0.118.1')).toBe(true)
  expect(olderVersion('0.119.0', '0.118.1')).toBe(false)
})

test('D8: Health warns only when the chat adapter is installed and older, and its fix is the npm update command the owner runs', () => {
  const old = findings({ ...CLEAN, acpVersion: '0.117.9' })
  expect(old.map(f => f.id)).toEqual(['chat-adapter-old'])
  const f = old[0]
  if (f === undefined) return
  expect(f.title).toContain('0.117.9')
  expect(f.title).toContain(ACP_TESTED)
  expect(f.lines.join(' ')).toContain('The Obsidian chat may miss agent cards, limits or session lists')
  expect(f.fix).toEqual({ kind: 'owner', command: 'npm install -g @agentclientprotocol/claude-agent-acp@latest', why: 'it installs a global npm package' })
  // no auto-fix: it is the owner's to run, and it writes no file of its own
  expect(f.writes).toEqual([])
  const text = render(old, CLEAN, true).join('\n')
  expect(text).toContain('Fix (yours to run, it installs a global npm package):')
  expect(text).toContain('npm install -g @agentclientprotocol/claude-agent-acp@latest')
  for (const d of DASHES) expect(text).not.toContain(d)
  // equal, newer, not installed (null), not checked (undefined) and unreadable versions all give no finding
  expect(findings({ ...CLEAN, acpVersion: '0.118.1' })).toEqual([])
  expect(findings({ ...CLEAN, acpVersion: '0.119.0' })).toEqual([])
  expect(findings({ ...CLEAN, acpVersion: null })).toEqual([])
  expect(findings(CLEAN)).toEqual([])
  expect(findings({ ...CLEAN, acpVersion: 'garbage' })).toEqual([])
})
