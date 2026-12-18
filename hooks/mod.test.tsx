import { expect, mock, test } from 'claude-code/testing'
import type { EngineInterface, On, SessionMessage } from 'claude-code'

import { repoKey } from './gate'

const CLAUDE = 'C:/home/.claude'
const TSV = `${CLAUDE}/lean-violations.tsv`
const CONFIG = `${CLAUDE}/lean-gate.json`
const T0 = 'a'.repeat(40)
const T1 = 'b'.repeat(40)
const W0 = 'c'.repeat(40)

// staged: `git diff --cached --name-only`; stagedDiff: `git diff --cached -U0`; modified: `git diff --name-only`; unstagedDiff: `git diff -U0`.
type Repo = { head: string; tree: string; workTree?: string; codeTree?: string; changed: string[]; dirty: string; untracked: string[]; branch?: string; staged?: string[]; stagedDiff?: string; modified?: string[]; unstagedDiff?: string }

const slash = (p: string) => p.replaceAll('\\', '/')
const markerFile = async (repo: string) => `${CLAUDE}/lean-review/${await repoKey(repo)}.json`
const clean = (head: string, tree = T0): Repo => ({ head, tree, changed: [], dirty: '', untracked: [] })

// Stands in for the engine beneath the plugin: files, git repos and processes in memory.
// The hooks must be registered before the first `$` call, so a test changes the world through ctx.
function world(on: On, files: Record<string, string>) {
  const ctx = {
    files,
    cwd: 'C:/proj',
    cwdFails: false,
    repos: {} as Record<string, Repo>,
    dirs: {} as Record<string, string[]>,
    unreadable: new Set<string>(),
    // A file whose reads take 40 ms, so two writers of it overlap.
    slowRead: '',
    messages: undefined as SessionMessage[] | undefined,
    toasts: [] as string[],
    git: [] as { argv: string[]; raw: string[]; cwd: string; env?: Record<string, string> }[],
    // fs writes and process runs, in the order they happen.
    seq: [] as string[],
    order: [] as string[],
    noTimeout: [] as string[],
    shells: [] as string[],
    // What a `lean-gate ...` shell command prints, by command text; '' when unset.
    shellOut: (_cmd: string) => '',
    gitSilent: false,
    failing: undefined as RegExp | undefined,
    // Bash stdout the mock returns (undefined: a result with no stdout).
    stdout: undefined as string | undefined,
    bottom: 0,
    // What `gh repo view` says about the repo: true = public.
    ghPublic: false,
    // `git describe --tags` answers this tag ('' = no tag yet); `git diff --name-only <tag>` lists repo.changed.
    lastTag: '',
    // The tags `git rev-parse -q --verify refs/tags/<name>` finds; undefined = every name is a tag.
    tags: undefined as string[] | undefined,
    // Environment variables the hooks see; a test may add to it.
    env: { HOME: 'C:/home' } as Record<string, string>,
  }
  on('env.get', (_, e) => ({ value: ctx.env[e.name] }))
  mock.clock(on, { now: 1_700_000_000_000 })
  on('session.cwd', () => (ctx.cwdFails ? { deny: 'boom' } : { value: ctx.cwd }))
  on('session.id', () => ({ value: 'sess-1' }))
  // The engine hands paths over with backslashes on Windows.
  on('fs.exists', (_, e) => ({ value: slash(e.path) in ctx.files || slash(e.path) in ctx.dirs }))
  on('fs.read', async (_, e) => {
    const p = slash(e.path)
    if (ctx.unreadable.has(p)) return { deny: 'EIO' }
    // The text the file held when the read began, as a real read that is slow to return.
    const r = p in ctx.files ? { value: ctx.files[p] ?? '' } : { deny: 'ENOENT' }
    if (p === ctx.slowRead && later !== undefined) await new Promise<void>(res => later(res, 40))
    return r
  })
  on('fs.write', (_, e) => {
    ctx.seq.push(slash(e.path))
    ctx.files[slash(e.path)] = e.text
    return { value: undefined }
  })
  on('fs.stat', () => ({ value: { kind: 'file' as const, size: 10, mtimeMs: 0, isLink: false } }))
  on('fs.list', (_, e) => ({ value: (ctx.dirs[slash(e.path)] ?? []).map(name => ({ name, kind: 'dir' as const, size: 0, mtimeMs: 0, isLink: false })) }))
  on('ui.toast', (_, e) => {
    ctx.toasts.push(e.text)
    return { value: undefined }
  })
  on('ui.invalidate', () => ({ value: undefined }))
  on('command.register', () => ({ value: { command: 'lean-gate' } }))
  on('session.messages', () => (ctx.messages ? { value: ctx.messages } : { deny: 'none' }))
  on('process.run', (_, e) => {
    const cwd = slash(e.init?.cwd ?? ctx.cwd)
    ctx.seq.push(e.argv.join(' '))
    if (typeof e.init?.timeoutMs !== 'number') ctx.noTimeout.push(e.argv.join(' '))
    const done = (exitCode: number, stdout = '') => ({ value: { exitCode, stdout, stderr: '', isStdoutTruncated: false, isStderrTruncated: false } })
    if (e.argv[0] === 'gh') return done(0, ctx.ghPublic ? 'false\n' : 'true\n')
    if (e.argv[0] !== 'git') {
      ctx.shells.push(e.argv.join(' '))
      return done(0, ctx.shellOut(e.argv.join(' ')))
    }
    ctx.order.push('git')
    // A timeout rejects the call, as the engine does.
    if (ctx.gitSilent) return { deny: 'timeout' }
    // The output flags every call carries are kept in raw and left out of argv, so the cases below read the subcommand's own arguments.
    const argv = e.argv.filter((x, i, all) => !['--no-ext-diff', '--no-color', 'core.quotepath=off'].includes(x) && !(x === '-c' && all[i + 1] === 'core.quotepath=off'))
    ctx.git.push({ argv, raw: [...e.argv], cwd, env: e.init?.env })
    // The repo is the longest known path that holds the cwd, as git finds its toplevel.
    const top = Object.keys(ctx.repos)
      .filter(k => cwd === k || cwd.startsWith(`${k}/`))
      .sort((a, b) => b.length - a.length)[0]
    const repo = top === undefined ? undefined : ctx.repos[top]
    const [, sub, a, b, c] = argv
    if (repo === undefined || top === undefined) return done(128)
    if (sub === 'describe') return ctx.lastTag === '' ? done(128) : done(0, `${ctx.lastTag}\n`)
    if (sub === 'rev-parse' && a === '-q') return done(ctx.tags === undefined || ctx.tags.includes((c ?? '').replace('refs/tags/', '')) ? 0 : 1)
    if (sub === 'rev-parse' && a === '--abbrev-ref') return done(0, `${repo.branch ?? 'main'}\n`)
    if (sub === 'diff' && a === '--name-only' && b !== undefined && b === ctx.lastTag) return done(0, repo.changed.join('\n'))
    if (sub === 'diff' && a === '--cached') return done(0, b === '-U0' ? (repo.stagedDiff ?? '') : (repo.staged ?? []).join('\n'))
    if (sub === 'diff' && a === '--name-only' && b === undefined) return done(0, (repo.modified ?? []).join('\n'))
    if (sub === 'diff' && a === '-U0') return done(0, repo.unstagedDiff ?? '')
    if (sub === 'rev-parse') return done(0, `${a === '--show-toplevel' ? top : a === 'HEAD^{tree}' ? repo.tree : repo.head}\n`)
    // Real git refuses an option-shaped revision here; the mock does too.
    if (sub === 'diff' && a === '--name-only') return /^[0-9a-f]{7,64}$/.test(b ?? '') && c === 'HEAD' ? done(0, repo.changed.join('\n')) : done(129)
    // `git diff --quiet <tree> HEAD -- <code>`: the same code when <tree> is HEAD's tree or one whose code matches it (codeTree).
    if (sub === 'diff' && a === '--quiet') return done(b === repo.tree || b === repo.codeTree ? 0 : 1)
    if (sub === 'diff') return done(0, repo.dirty)
    if (sub === 'ls-files') return done(0, repo.untracked.join('\n'))
    if (sub === 'write-tree') return done(0, `${repo.workTree ?? repo.tree}\n`)
    return done(0)
  })
  on('tool.call', (_, e) => {
    ctx.bottom++
    return ctx.failing !== undefined && e.tool === 'Bash' && ctx.failing.test(e.command) ? { result: {}, isError: true as const } : { result: ctx.stdout === undefined ? {} : { stdout: ctx.stdout } }
  })
  on('turn.complete', (_, e) => {
    ctx.order.push('engine')
    return { text: e.answer }
  })
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.end', () => ({ sessionId: 'sess-1' }))
  on('prompt.attachment', (_, e) => ({ text: e.text }))
  on('ui.render', ($, e) => {
    const { Text } = $.ui.resolve(e)
    return <Text>engine</Text>
  })
  return ctx
}

// Work the hooks leave running after they have answered.
const later = (globalThis as unknown as { setTimeout?: (fn: () => void, ms: number) => unknown }).setTimeout
const settle = async () => {
  for (let i = 0; i < 20 && later !== undefined; i++) await new Promise<void>(r => later(r, 5))
  for (let i = 0; i < 2000; i++) await Promise.resolve()
}

// The mandatory gate (D8) is off unless a test names it: most tests judge other rules in an unregistered folder.
// B5: the Agent tool's `effort` is missing from the typed tool inputs, so those calls are cast; config takes any keys.
const config = (c: { rules?: object; [k: string]: unknown }): Record<string, string> => ({ [CONFIG]: JSON.stringify({ ...c, rules: { 'lean-gate-first': 'off', ...c.rules } }) })
const AGENT = { tool: 'Agent', description: 'd', prompt: 'p' } as const
const READ = { tool: 'Read', file_path: 'C:/proj/a.txt' } as const
const BASH = (command: string) => ({ tool: 'Bash', command }) as const
const EDIT = { tool: 'Edit', file_path: 'C:/proj/a.txt', old_string: 'a', new_string: 'b' } as const
const lines = (files: Record<string, string>) => (files[TSV] ?? '').split('\n').filter(Boolean)
const row = (role: 'user' | 'assistant', text: string, ids: string[] = []): SessionMessage => ({ role, text, toolUses: ids.map(id => ({ tool_use_id: id, tool: 'Edit', input: {} })) })
const DONE = { answer: '', durationMs: 1, isAborted: false, turnId: 't1', reason: 'answer' } as const

test('rule 1 agent-needs-model-effort: block denies, warn allows and logs, off allows, compliant passes', async ($, on) => {
  const w = world(on, config({ mode: 'block' }))
  expect((await $.tool.call({ ...AGENT })).deny).toContain('set model and effort on every subagent (who does what: read=sonnet:medium, code=sonnet:high, complex=opus:high, review=opus:high, plan=opus:high)')
  expect((await $.tool.call({ ...AGENT, model: 'sonnet' })).deny).toBeDefined()
  expect((await $.tool.call({ ...AGENT, model: 'sonnet', effort: 'medium' } as never)).deny).toBeUndefined()
  expect(lines(w.files).length).toBe(2)
  expect(lines(w.files)[0]).toContain('\tagent-needs-model-effort\tblock\t')

  w.files = config({ mode: 'warn' })
  expect((await $.tool.call({ ...AGENT })).deny).toBeUndefined()
  expect(lines(w.files)[0]).toContain('\tagent-needs-model-effort\twarn\t')
  expect((await $.tool.call({ ...AGENT })).deny).toBeUndefined()
  expect(lines(w.files).length).toBe(2)
  // The same rule toasts once per turn, not once per call.
  expect(w.toasts.filter(t => t.includes('agent-needs-model-effort')).length).toBe(1)

  w.files = config({ mode: 'off' })
  expect((await $.tool.call({ ...AGENT })).deny).toBeUndefined()
  expect(lines(w.files).length).toBe(0)
})

test('rule 2 no-haiku-coding', async ($, on) => {
  const w = world(on, config({ mode: 'block' }))
  expect((await $.tool.call({ ...AGENT, model: 'haiku', effort: 'low' } as never)).deny).toContain('Haiku')
  expect((await $.tool.call({ ...AGENT, model: 'sonnet', effort: 'low' } as never)).deny).toBeUndefined()
  w.files = config({ mode: 'warn' })
  expect((await $.tool.call({ ...AGENT, model: 'haiku', effort: 'low' } as never)).deny).toBeUndefined()
  expect(lines(w.files)[0]).toContain('\tno-haiku-coding\twarn\t')
  w.files = config({ mode: 'off' })
  expect((await $.tool.call({ ...AGENT, model: 'haiku', effort: 'low' } as never)).deny).toBeUndefined()
})

test('rule 3 free-opencode-only', async ($, on) => {
  const w = world(on, config({ mode: 'block' }))
  expect((await $.tool.call(BASH('opencode run -m opencode/grok-code "x"'))).deny).toContain('free model')
  expect((await $.tool.call(BASH('opencode run "x"'))).deny).toBeDefined()
  expect((await $.tool.call(BASH('timeout 9 opencode run -m x:free "x"'))).deny).toBeDefined()
  expect((await $.tool.call(BASH('npx opencode-ai run -m paid "x"'))).deny).toBeDefined()
  for (const c of ['opencode run -m opencode/x-free "x"', 'opencode --version', 'opencode models', 'opencode export abc/def', 'ls', 'git commit -m "opencode run -m paid"']) {
    expect((await $.tool.call(BASH(c))).deny).toBeUndefined()
  }
  w.files = config({ mode: 'warn' })
  expect((await $.tool.call(BASH('opencode run -m paid "x"'))).deny).toBeUndefined()
  expect(lines(w.files)[0]).toContain('\tfree-opencode-only\twarn\t')
  w.files = config({ mode: 'off' })
  expect((await $.tool.call(BASH('opencode run -m paid "x"'))).deny).toBeUndefined()
})

const REAL = ['git tag v1.0.0', 'git -C C:/proj push origin --tags', 'git push origin v1.0.0', 'gh release create v1', 'php nashenski-tools/zip.php', 'cd C:/proj && git push --follow-tags', 'bash -lc "git tag v2"', 'git push origin "v$VER"']
const NOT_RELEASE = ['git tag -l', 'git tag --list "v*"', 'git commit -m "git tag v1 and gh release create"', 'git add zip.php', 'php -l nashenski-tools/zip.php', 'gh release list', 'gh release view v1', 'git push origin main', 'git push --delete origin v1', 'git status']

// A review of the repo as it stands at `head`, the way the Reviewed button would have stored it.
const reviewed = async (w: ReturnType<typeof world>, repo: string, v: { sha: string; tree?: string; fp?: string }) => {
  w.files[await markerFile(repo)] = JSON.stringify({ repo, sha: v.sha, tree: v.tree ?? '', fp: v.fp ?? '', at: 1 })
}

test('rule 4 release-needs-review: real release actions are denied until the repo is reviewed, other commands pass', async ($, on) => {
  const w = world(on, config({ mode: 'block' }))
  w.repos['C:/proj'] = clean('aaaaaaa1')
  for (const c of REAL) expect((await $.tool.call(BASH(c))).deny).toContain('Do not retry this command')
  for (const c of NOT_RELEASE) expect((await $.tool.call(BASH(c))).deny).toBeUndefined()

  // Reviewed clean at aaaaaaa1: docs-only commits pass, committed or uncommitted code changes do not.
  await reviewed(w, 'C:/proj', { sha: 'aaaaaaa1', tree: T0 })
  w.repos['C:/proj'] = { ...clean('bbbbbbb2', T1), changed: ['README.md'], untracked: ['notes.txt'] }
  for (const c of REAL) expect((await $.tool.call(BASH(c))).deny).toBeUndefined()
  w.repos['C:/proj'] = { ...clean('bbbbbbb2', T1), changed: ['README.md', 'src/a.php'] }
  expect((await $.tool.call(BASH('git tag v1'))).deny).toBeDefined()
  w.repos['C:/proj'] = { ...clean('bbbbbbb2', T1), untracked: ['new/tool.js'] }
  expect((await $.tool.call(BASH('git tag v1'))).deny).toBeDefined()
  w.repos['C:/proj'] = { ...clean('aaaaaaa1'), dirty: 'diff --git a/src/a.php b/src/a.php' }
  expect((await $.tool.call(BASH('git tag v1'))).deny).toBeDefined()

  // A marker that names another repo is not this repo's review.
  w.repos['C:/proj'] = clean('aaaaaaa1')
  await reviewed(w, 'C:/elsewhere', { sha: 'aaaaaaa1', tree: T0 })
  w.files[await markerFile('C:/proj')] = JSON.stringify({ repo: 'C:/elsewhere', sha: 'aaaaaaa1', tree: T0, fp: '', at: 1 })
  expect((await $.tool.call(BASH('git tag v1'))).deny).toBeDefined()

  // warn mode allows and logs
  w.files = { ...config({ mode: 'warn' }) }
  expect((await $.tool.call(BASH('git tag v1'))).deny).toBeUndefined()
  expect(lines(w.files).at(-1)).toContain('\trelease-needs-review\twarn\t')
  expect(w.noTimeout).toEqual([])
})

test('rule 4: an option-shaped sha in the marker is never passed to git', async ($, on) => {
  const w = world(on, config({ mode: 'block' }))
  w.repos['C:/proj'] = clean('aaaaaaa1')
  for (const sha of ['--output=C:/evil.txt', '-p', 'abc', 'zzzzzzzz', 'abc; rm -rf x']) {
    await reviewed(w, 'C:/proj', { sha, tree: T0 })
    expect((await $.tool.call(BASH('git tag v1'))).deny).toBeDefined()
  }
  expect(w.git.some(g => g.argv.some(a => a.includes('--output') || a === '-p'))).toBe(false)
  expect(w.git.some(g => g.argv[1] === 'diff')).toBe(false)
})

test('rule 4: an unknown repo is denied in block mode with a hint, allowed and logged in warn mode', async ($, on) => {
  const w = world(on, config({ mode: 'block' }))
  w.cwd = 'C:/other'
  w.repos['C:/proj'] = clean('aaaaaaa1')
  await reviewed(w, 'C:/proj', { sha: 'aaaaaaa1', tree: T0 })
  expect((await $.tool.call(BASH('git tag v1'))).deny).toContain('release action with unknown repo: use `git -C <dir> ...` or `cd <dir> &&` in the same command')
  expect((await $.tool.call(BASH('git -C C:/nowhere push --tags'))).deny).toBeDefined()
  // Naming the repo in the same command is the way through.
  expect((await $.tool.call(BASH('git -C C:/proj tag v1'))).deny).toBeUndefined()
  expect((await $.tool.call(BASH('cd C:/proj && git tag v1'))).deny).toBeUndefined()
  expect((await $.tool.call(BASH('cd "C:/proj" && gh release create v1'))).deny).toBeUndefined()

  w.files = { ...config({ mode: 'warn' }), [await markerFile('C:/proj')]: w.files[await markerFile('C:/proj')] ?? '' }
  expect((await $.tool.call(BASH('git tag v1'))).deny).toBeUndefined()
  expect(lines(w.files).at(-1)).toContain('\trelease-needs-review\twarn\trepo unknown')
  expect(w.noTimeout).toEqual([])
})

test('rule 4: git not answering fails open, even in block mode', async ($, on) => {
  const w = world(on, config({ mode: 'block' }))
  w.repos['C:/proj'] = clean('aaaaaaa1')
  w.gitSilent = true
  expect((await $.tool.call(BASH('git tag v1'))).deny).toBeUndefined()
  expect(lines(w.files).at(-1)).toContain('\trelease-needs-review\twarn\tgit did not answer')
})

// D1, D2: a section sits on one tab, some only under Advanced. A press or find that misses on the open tab looks on every tab,
// then again with Advanced switched; when nothing has it, Advanced is switched back and the miss stands.
type Handle = { press(q: { key: string }): Promise<unknown>; find(q: object): Promise<unknown> }
const TAB_KEYS = ['tab-status', 'tab-work', 'tab-project', 'tab-rules']
function tabbed<U extends Handle>(ui: U): U {
  const search = async <T,>(attempt: () => Promise<T | undefined>): Promise<T | undefined> => {
    if ((await ui.find({ key: 'tab-status' })) === undefined) return undefined
    for (const round of [0, 1]) {
      if (round === 1) await ui.press({ key: 'advanced' }).then(settle)
      for (const t of TAB_KEYS) {
        await ui.press({ key: t }).then(settle)
        const r = await attempt()
        if (r !== undefined) return r
      }
    }
    await ui.press({ key: 'advanced' }).then(settle)
    return undefined
  }
  const press = ui.press.bind(ui)
  const find = ui.find.bind(ui)
  const mine: Handle = {
    press: async (q: { key: string }) => {
      try {
        return await press(q)
      } catch (err) {
        const hit = await search(() => press(q).then(r => ({ r }), () => undefined))
        if (hit === undefined) throw err
        return hit.r
      }
    },
    find: async (q: object) => (await find(q)) ?? (await search(() => find(q))),
  }
  // The handle's own properties are read-only (a proxy may not change them), so a new object answers press and find and
  // reads everything else from the handle as it is now.
  const out = {}
  const keys = new Set([...Object.getOwnPropertyNames(ui), ...Object.getOwnPropertyNames(Object.getPrototypeOf(ui) ?? {})])
  for (const k of keys) {
    if (k === 'constructor') continue
    Object.defineProperty(out, k, {
      enumerable: true,
      get: () => {
        if (k === 'press' || k === 'find') return mine[k]
        const v: unknown = Reflect.get(ui, k)
        return typeof v === 'function' ? (v as (...a: unknown[]) => unknown).bind(ui) : v
      },
    })
  }
  return out as U
}

const BAND = {
  plugin: 'lean-gate',
  component: 'Pane',
  requestId: 'lean-gate',
  props: { title: 'lean-gate', isFocused: false, bodyColumns: 40, placement: 'dock', scroll: { offset: 0, bodyRows: 40 }, view: {} },
} as const

test('Reviewed in a subfolder of a repo marks the repo, and the release then passes', async ($, on) => {
  const w = world(on, config({ mode: 'block' }))
  w.cwd = 'C:/proj/sub'
  w.repos['C:/proj'] = clean('aaaaaaa1')
  expect((await $.tool.call(BASH('git tag v1'))).deny).toBeDefined()
  const ui = tabbed(await $.ui.mount({ ...BAND, surface: 'terminal' }))
  await ui.press({ key: 'details' })
  await ui.press({ key: 'a-reviewed' })
  expect(w.toasts.at(-1)).toBe('Marked reviewed: proj')
  expect(JSON.parse(w.files[await markerFile('C:/proj')] ?? '{}')).toMatchObject({ repo: 'C:/proj', sha: 'aaaaaaa1', tree: T0, fp: '' })
  expect((await $.tool.call(BASH('git tag v1'))).deny).toBeUndefined()
  // Nothing was written inside a repo, and git's private index was used for the tree.
  expect(Object.keys(w.files).some(f => f.endsWith('.lean-review-ok'))).toBe(false)
  expect(w.git.some(g => g.argv[1] === 'add' && g.env?.GIT_INDEX_FILE?.includes('lean-review'))).toBe(true)
  expect(w.noTimeout).toEqual([])
  await ui.unmount()
})

test('Reviewed with uncommitted code clears the review; committing the same content afterwards does not bring it back', async ($, on) => {
  const w = world(on, config({ mode: 'block' }))
  const dirty = 'diff --git a/src/a.php b/src/a.php'
  w.repos['C:/proj'] = { ...clean('aaaaaaa1'), workTree: W0, dirty, untracked: ['new.js'] }
  expect((await $.tool.call(BASH('git tag v1'))).deny).toBeDefined()
  const ui = tabbed(await $.ui.mount({ ...BAND, surface: 'terminal' }))
  await ui.press({ key: 'details' })
  await ui.press({ key: 'a-reviewed' })
  expect(JSON.parse(w.files[await markerFile('C:/proj')] ?? '{}')).toMatchObject({ sha: 'aaaaaaa1', tree: W0 })
  expect((await $.tool.call(BASH('git tag v1'))).deny).toBeUndefined()

  // More edits after the review: due again, and back to clear when they are undone.
  w.repos['C:/proj'] = { ...clean('aaaaaaa1'), workTree: W0, dirty: `${dirty}\n+more`, untracked: ['new.js'] }
  expect((await $.tool.call(BASH('git tag v1'))).deny).toBeDefined()
  w.repos['C:/proj'] = { ...clean('aaaaaaa1'), workTree: W0, dirty, untracked: ['new.js'] }
  expect((await $.tool.call(BASH('git tag v1'))).deny).toBeUndefined()

  // Committed exactly what was reviewed: HEAD's tree is the reviewed tree and nothing is left over.
  w.repos['C:/proj'] = { ...clean('ccccccc3', W0), changed: ['src/a.php', 'new.js'] }
  expect((await $.tool.call(BASH('git tag v1'))).deny).toBeUndefined()
  // Committed something else.
  w.repos['C:/proj'] = { ...clean('ddddddd4', T1), changed: ['src/a.php', 'new.js'] }
  expect((await $.tool.call(BASH('git tag v1'))).deny).toBeDefined()
  // Committed the reviewed code plus a changelog: the tree differs, the code does not.
  w.repos['C:/proj'] = { ...clean('eeeeeee5', T1), codeTree: W0, changed: ['src/a.php', 'new.js', 'CHANGELOG.md'] }
  expect((await $.tool.call(BASH('git tag v1'))).deny).toBeUndefined()
  await ui.unmount()
})

test('Reviewed in a folder that is not a repo marks nothing; Details lists the due child repos with their own buttons', async ($, on) => {
  const w = world(on, config({ mode: 'warn' }))
  w.cwd = 'C:/ws'
  w.dirs['C:/ws'] = ['alpha', 'beta', 'docs', '.hidden']
  w.repos['C:/ws/alpha'] = clean('aaaaaaa1')
  w.repos['C:/ws/beta'] = clean('bbbbbbb2')
  const ui = tabbed(await $.ui.mount({ ...BAND, surface: 'terminal' }))
  await ui.press({ key: 'details' })
  expect(await ui.find({ key: 'rv-alpha' })).toBeDefined()
  expect(await ui.find({ key: 'rv-beta' })).toBeDefined()
  expect(await ui.find({ key: 'rv-docs' })).toBeUndefined()
  await ui.press({ key: 'a-reviewed' })
  expect(w.toasts.at(-1)).toBe('cd into a repo, or use a per-repo button in Details')
  expect(Object.keys(w.files).some(f => f.includes('lean-review'))).toBe(false)

  await ui.press({ key: 'rv-alpha' })
  expect(w.toasts.at(-1)).toBe('Marked reviewed: alpha')
  expect(JSON.parse(w.files[await markerFile('C:/ws/alpha')] ?? '{}')).toMatchObject({ repo: 'C:/ws/alpha', sha: 'aaaaaaa1' })
  expect(w.files[await markerFile('C:/ws/beta')]).toBeUndefined()
  expect(await ui.find({ key: 'rv-alpha' })).toBeUndefined()
  expect(await ui.find({ key: 'rv-beta' })).toBeDefined()
  expect(w.noTimeout).toEqual([])
  await ui.unmount()
})

test('the compact row shows review due with its buttons, and Reviewed turns it into reviewed', async ($, on) => {
  const w = world(on, config({ mode: 'warn' }))
  w.repos['C:/proj'] = clean('aaaaaaa1')
  await $.turn.complete({ ...DONE })
  await settle()
  const ui = tabbed(await $.ui.mount({ ...BAND, surface: 'terminal' }))
  expect(await ui.find({ type: 'Text', text: /review due/ })).toBeDefined()
  expect(await ui.find({ key: 'review' })).toBeDefined()
  await ui.press({ key: 'reviewed' })
  expect(w.toasts.at(-1)).toBe('Marked reviewed: proj')
  expect(await ui.find({ type: 'Text', text: /review due/ })).toBeUndefined()
  expect(await ui.find({ type: 'Text', text: /^ ?reviewed ?$/ })).toBeDefined()
  await ui.unmount()
})

test('rule 8 delegate-more: only Read, Grep and Glob count; the next one is denied; Edit, Write, Agent reset', async ($, on) => {
  const w = world(on, config({ mode: 'block', delegate_after_lead_calls: 2, rules: { 'delegate-more': 'block' } }))
  for (let i = 0; i < 5; i++) expect((await $.tool.call(BASH('ls'))).deny).toBeUndefined()
  expect((await $.tool.call(READ)).deny).toBeUndefined()
  expect((await $.tool.call({ tool: 'Grep', pattern: 'x' })).deny).toBeUndefined()
  expect((await $.tool.call(READ)).deny).toContain('delegate bulk reading to a subagent (sonnet:medium), then continue')
  expect((await $.tool.call({ tool: 'Glob', pattern: '*' })).deny).toBeDefined()
  expect((await $.tool.call(BASH('ls'))).deny).toBeUndefined()
  expect((await $.tool.call(EDIT)).deny).toBeUndefined()
  // The Edit reset the counter.
  expect((await $.tool.call(READ)).deny).toBeUndefined()
  expect((await $.tool.call(READ)).deny).toBeUndefined()
  expect((await $.tool.call(READ)).deny).toBeDefined()
  expect((await $.tool.call({ ...AGENT, model: 'sonnet', effort: 'medium' } as never)).deny).toBeUndefined()
  expect((await $.tool.call(READ)).deny).toBeUndefined()
  await $.tool.call({ tool: 'Write', file_path: 'C:/proj/b.txt', content: 'x' })
  expect((await $.tool.call(READ)).deny).toBeUndefined()
  expect((await $.tool.call(READ)).deny).toBeUndefined()
  expect((await $.tool.call(READ)).deny).toBeDefined()
  expect(lines(w.files).some(l => l.includes('\tdelegate-more\tblock\t'))).toBe(true)
})

test('rule 8: an Agent call that rule 1 denies does not reset the counter', async ($, on) => {
  world(on, config({ mode: 'block', delegate_after_lead_calls: 2, rules: { 'delegate-more': 'block' } }))
  expect((await $.tool.call(READ)).deny).toBeUndefined()
  expect((await $.tool.call(READ)).deny).toBeUndefined()
  expect((await $.tool.call({ ...AGENT })).deny).toBeDefined()
  expect((await $.tool.call(READ)).deny).toBeDefined()
  expect((await $.tool.call({ ...AGENT, model: 'sonnet', effort: 'medium' } as never)).deny).toBeUndefined()
  expect((await $.tool.call(READ)).deny).toBeUndefined()
})

test('rule 8: parallel Read calls are each counted once', async ($, on) => {
  world(on, config({ mode: 'block', delegate_after_lead_calls: 3, rules: { 'delegate-more': 'block' } }))
  const results = await Promise.all(Array.from({ length: 6 }, () => $.tool.call(READ)))
  expect(results.filter(r => r.deny === undefined).length).toBe(3)
  expect(results.filter(r => r.deny !== undefined).length).toBe(3)
})

test('rule 8 delegate-more: warn toasts once at the threshold and allows', async ($, on) => {
  const w = world(on, config({ mode: 'warn', delegate_after_lead_calls: 2 }))
  for (let i = 0; i < 5; i++) expect((await $.tool.call(READ)).deny).toBeUndefined()
  expect(w.toasts.filter(t => t.includes('delegate-more')).length).toBe(1)
  expect(lines(w.files).filter(l => l.includes('\tdelegate-more\twarn\t')).length).toBe(1)
})

test('rule 8 delegate-more: reads of CLAUDE.md, AGENTS.md, lean-gate rules and memory notes are not counted', async ($, on) => {
  world(on, config({ mode: 'block', delegate_after_lead_calls: 2, rules: { 'delegate-more': 'block' } }))
  for (const call of [
    { tool: 'Read', file_path: 'C:/proj/CLAUDE.md' },
    { tool: 'Read', file_path: 'C:/proj/AGENTS.md' },
    { tool: 'Read', file_path: 'C:/Users/me/.claude/lean-gate/rules/workspace.md' },
    { tool: 'Grep', pattern: 'x', path: 'C:/Users/me/.claude/projects/C--proj/memory' },
    { tool: 'Read', file_path: 'C:/Users/me/.claude/projects/C--proj/memory/MEMORY.md' },
    { tool: 'Read', file_path: 'C:/proj/CLAUDE.md', offset: 3 },
  ]) expect((await $.tool.call(call as Parameters<typeof $.tool.call>[0])).deny).toBeUndefined()

  expect((await $.tool.call({ tool: 'Read', file_path: 'C:/proj/a.md' })).deny).toBeUndefined()
  expect((await $.tool.call({ tool: 'Read', file_path: 'C:/proj/a.md' })).deny).toBeUndefined()
  expect((await $.tool.call({ tool: 'Read', file_path: 'C:/proj/a.md' })).deny).toBeDefined()
})

test('wporg-audit-before-release: a wp.org plugin zip or svn commit needs a finished audit first; vague svn messages are refused once', async ($, on) => {
  const off = { 'lean-gate-first': 'off', 'ponytail-active': 'off', 'release-needs-review': 'off', 'changelog-before-tag': 'off', 'wporg-audit-before-release': 'block' }
  const w = world(on, config({ mode: 'block', rules: off }))
  // No readme.txt with a Stable tag: not a WordPress.org plugin, so neither a zip nor an svn commit is judged.
  expect((await $.tool.call(BASH('php nashenski-tools/zip.php'))).deny).toBeUndefined()
  expect((await $.tool.call(BASH('svn ci -m "update"'))).deny).toBeUndefined()
  w.files['C:/proj/readme.txt'] = '=== P ===\nStable tag: 1.0.0\n'
  expect((await $.tool.call(BASH('php nashenski-tools/zip.php'))).deny).toContain('lean-gate audit wporg')
  expect((await $.tool.call(BASH('gh release delete v1'))).deny).toBeUndefined()
  // Both problems in one command: one hit, one message.
  const both = (await $.tool.call(BASH('svn ci -m "update"'))).deny ?? ''
  expect(both).toContain('G14')
  expect(both).toContain('lean-gate audit wporg')
  // An audit in the same command counts for that command (its output here has no summary, so it does not count later).
  w.stdout = 'lean-gate: audit wporg: give a plugin folder or its release zip'
  expect((await $.tool.call(BASH('lean-gate audit wporg p.zip && svn ci -m "Release 1.0.0: maps"'))).deny).toBeUndefined()
  // A run whose output has no summary line (it died behind a pipe) does not count; a finished one does.
  w.stdout = 'lean-gate: audit wporg: give a plugin folder or its release zip'
  await $.tool.call(BASH('lean-gate audit wporg typo.zip | tail -5'))
  expect((await $.tool.call(BASH('php nashenski-tools/zip.php'))).deny).toContain('lean-gate audit wporg')
  w.stdout = 'WPORG AUDIT: 0 finding(s) in 3 file(s).'
  await $.tool.call(BASH('bash bin/lean-gate audit wporg releases/p.zip'))
  w.stdout = undefined
  expect((await $.tool.call(BASH('php nashenski-tools/zip.php'))).deny).toBeUndefined()
  expect((await $.tool.call(BASH('svn ci -m "Release 1.0.0"'))).deny).toBeUndefined()
  expect((await $.tool.call(BASH('svn ci -F msg.txt'))).deny).toBeUndefined()
  expect((await $.tool.call(BASH('svn --username me commit -m "update"'))).deny).toContain('G14')
  // A code edit after the audit asks for a fresh one.
  await $.tool.call({ tool: 'Edit', file_path: 'C:/proj/a.php', old_string: 'a', new_string: 'b' })
  expect((await $.tool.call(BASH('php nashenski-tools/zip.php'))).deny).toContain('lean-gate audit wporg')
})

test('phpcs-before-done: PHP edited and no PHPCS run is logged at turn end, a PHPCS run clears it', async ($, on) => {
  const w = world(on, config({ mode: 'warn', rules: { 'lean-gate-first': 'off', 'ponytail-active': 'off', 'wp-skills-for-wp-code': 'off', 'state-file-fresh': 'off', 'tests-before-done': 'off' } }))
  w.dirs['C:/proj'] = ['.git']
  // PHP that is not WordPress (a Laravel app) is not judged.
  await $.tool.call({ tool: 'Edit', file_path: 'C:/proj/app/Http/Kernel.php', old_string: 'a', new_string: 'return $next($request);' })
  await $.turn.complete({ ...DONE })
  await settle()
  expect(lines(w.files).map(l => l.split('	')[2])).not.toContain('phpcs-before-done')
  await $.tool.call({ tool: 'Edit', file_path: 'C:/proj/src/a.php', old_string: 'a', new_string: "add_action('init', 'f');" })
  await $.turn.complete({ ...DONE })
  await settle()
  expect(lines(w.files).map(l => l.split('	')[2])).toContain('phpcs-before-done')
  const before = lines(w.files).length
  await $.tool.call({ tool: 'Edit', file_path: 'C:/proj/src/a.php', old_string: 'a', new_string: 'b' })
  await $.tool.call(BASH('lean-gate phpcs'))
  await $.turn.complete({ ...DONE })
  await settle()
  expect(lines(w.files).length).toBe(before)
})

test('rules 6 and 7 at turn.complete: code edited with no state file and no test run', async ($, on) => {
  // The session-fact rules would log a row per PHP edit here; they have their own test.
  const w = world(on, config({ mode: 'warn', rules: { 'lean-gate-first': 'off', 'ponytail-active': 'off', 'wp-skills-for-wp-code': 'off', 'phpcs-before-done': 'off' } }))
  w.dirs['C:/proj'] = ['.git']
  await $.tool.call({ tool: 'Edit', file_path: 'C:\\proj\\src\\a.php', old_string: 'a', new_string: 'b' })
  await $.turn.complete({ ...DONE })
  await settle()
  const rules = lines(w.files).map(l => l.split('\t')[2])
  expect(rules).toContain('state-file-fresh')
  expect(rules).toContain('tests-before-done')
  expect(w.toasts.length).toBeGreaterThan(0)
  // Claude gets the same misses with its next prompt (scripts/pending-note.sh reads this file).
  const PENDING = 'C:/home/.claude/lean-gate/pending/sess-1.txt'
  expect(w.files[PENDING]).toContain('state-file-fresh: 1 code file(s) edited, no state file touched')
  expect(w.files[PENDING]).toContain('tests-before-done')
  expect(w.files[PENDING]).not.toContain('set to Stop me')
  delete w.files[PENDING]

  // Warned once per session: the next turn with the same gap stays quiet until a turn fixes it.
  const once = lines(w.files).length
  await $.tool.call({ tool: 'Edit', file_path: 'C:/proj/src/a.php', old_string: 'a', new_string: 'b' })
  await $.turn.complete({ ...DONE, turnId: 't1b' })
  await settle()
  expect(lines(w.files).length).toBe(once)
  expect(w.files[PENDING]).toBeUndefined()

  // A turn that touches the state file and runs a test adds nothing.
  const before = lines(w.files).length
  await $.tool.call({ tool: 'Edit', file_path: 'C:/proj/src/a.php', old_string: 'a', new_string: 'b' })
  await $.tool.call({ tool: 'Write', file_path: 'C:/proj/docs/HANDOFF.md', content: 'x' })
  await $.tool.call(BASH('npm test | tail -20'))
  await $.turn.complete({ ...DONE, turnId: 't2' })
  await settle()
  expect(lines(w.files).length).toBe(before)

  // Only text edited: nothing to report.
  await $.tool.call({ tool: 'Edit', file_path: 'C:/proj/notes.md', old_string: 'a', new_string: 'b' })
  await $.turn.complete({ ...DONE, turnId: 't3' })
  await settle()
  expect(lines(w.files).length).toBe(before)

  // Lint, typecheck and commands that only mention a test file or config are not a test run.
  await $.tool.call({ tool: 'Write', file_path: 'C:/proj/docs/STATE.md', content: 'x' })
  await $.tool.call({ tool: 'Edit', file_path: 'C:/proj/src/a.php', old_string: 'a', new_string: 'b' })
  await $.tool.call(BASH('php -l src/a.php && npx tsc --noEmit && cat tsconfig.json tests/foo.php'))
  await $.turn.complete({ ...DONE, turnId: 't4' })
  await settle()
  expect(lines(w.files).at(-1)).toContain('\ttests-before-done\twarn\t')

  // A folder with no project marker (a scratch chat) is never judged, even with the state-file warning re-armed.
  const scratch = lines(w.files).length
  w.dirs['C:/proj'] = []
  await $.tool.call({ tool: 'Edit', file_path: 'C:/proj/src/a.php', old_string: 'a', new_string: 'b' })
  await $.turn.complete({ ...DONE, turnId: 't5' })
  await settle()
  expect(lines(w.files).length).toBe(scratch)
})

test('a turn-end rule at block cannot deny, so Claude is told it is a must-fix', async ($, on) => {
  const w = world(on, config({ mode: 'block', rules: { 'lean-gate-first': 'off', 'ponytail-active': 'off', 'wp-skills-for-wp-code': 'off', 'phpcs-before-done': 'off', 'tests-before-done': 'off', 'state-file-fresh': 'block' } }))
  w.dirs['C:/proj'] = ['.git']
  // A note not yet read by the next prompt is kept, the new one appended.
  w.files['C:/home/.claude/lean-gate/pending/sess-1.txt'] = 'lean-gate, last turn: push-after-tag: earlier.'
  await $.tool.call({ tool: 'Edit', file_path: 'C:/proj/src/a.php', old_string: 'a', new_string: 'b' })
  await $.turn.complete({ ...DONE })
  await settle()
  const note = w.files['C:/home/.claude/lean-gate/pending/sess-1.txt'] ?? ''
  expect(note).toStartWith('lean-gate, last turn: push-after-tag: earlier. lean-gate, last turn: state-file-fresh')
  expect(note).toContain('state-file-fresh')
  expect(note).toContain('set to Stop me')
  expect(note).not.toContain('tests-before-done')
})

test('turn.complete answers before any git work or turn-end rule runs', async ($, on) => {
  const w = world(on, config({ mode: 'warn' }))
  w.repos['C:/proj'] = clean('aaaaaaa1')
  await $.tool.call({ tool: 'Edit', file_path: 'C:/proj/src/a.php', old_string: 'a', new_string: 'b' })
  w.order.length = 0
  await $.turn.complete({ ...DONE })
  await settle()
  expect(w.order[0]).toBe('engine')
  expect(w.order.includes('git')).toBe(true)
})

test('a failing test command still counts as a test run and shows as tests fail', async ($, on) => {
  const w = world(on, config({ mode: 'warn' }))
  w.failing = /npm test/
  await $.tool.call({ tool: 'Edit', file_path: 'C:/proj/src/a.php', old_string: 'a', new_string: 'b' })
  await $.tool.call({ tool: 'Write', file_path: 'C:/proj/docs/HANDOFF.md', content: 'x' })
  expect((await $.tool.call(BASH('npm test'))).isError).toBe(true)
  await $.turn.complete({ ...DONE })
  await settle()
  expect(lines(w.files).some(l => l.includes('tests-before-done'))).toBe(false)
  const ui = tabbed(await $.ui.mount({ ...BAND, surface: 'terminal' }))
  expect(await ui.find({ type: 'Text', text: /tests fail/ })).toBeDefined()
  expect(await ui.find({ key: 'tests' })).toBeDefined()
  await ui.unmount()
})

test('session.start trims the violation log to its last 2000 lines, after the session has started', async ($, on) => {
  const w = world(on, config({ mode: 'warn' }))
  w.files[TSV] = `${Array.from({ length: 2100 }, (_, i) => `row ${i + 1}`).join('\n')}\n`
  await $.session.start({ cwd: 'C:/proj', surface: 'terminal', isInteractive: true })
  await settle()
  const kept = lines(w.files)
  expect(kept.length).toBe(2000)
  expect(kept[0]).toBe('row 101')
  expect(kept.at(-1)).toBe('row 2100')
})

test('4.0 D51: on a non-Anthropic server the Claude-only agent rules are off, the rest stay', async ($, on) => {
  const w = world(on, config({ mode: 'block' }))
  w.env.ANTHROPIC_BASE_URL = 'http://localhost:11434'
  expect((await $.tool.call({ ...AGENT, model: 'haiku', effort: 'low' } as never)).deny).toBeUndefined()
  expect((await $.tool.call({ ...AGENT })).deny).toBeUndefined()
  // Anthropic's own host is still Claude.
  w.env.ANTHROPIC_BASE_URL = 'https://api.anthropic.com'
  expect((await $.tool.call({ ...AGENT, model: 'haiku', effort: 'low' } as never)).deny).toContain('Haiku')
})

test('config: a project file may only raise rules (D62), never the mode, and bad JSON falls back to defaults', async ($, on) => {
  const w = world(on, { ...config({ mode: 'block', rules: { 'agent-needs-model-effort': 'warn' } }), 'C:/proj/.lean-gate.json': '{"mode":"off","rules":{"agent-needs-model-effort":"block","no-haiku-coding":"off"}}' })
  // The raise to block applies; the lowering of no-haiku-coding is ignored.
  expect((await $.tool.call({ ...AGENT })).deny).toBeDefined()
  // The project's mode is ignored: another rule is still enforced.
  expect((await $.tool.call({ ...AGENT, model: 'haiku', effort: 'low' } as never)).deny).toContain('Haiku')

  w.files = { [CONFIG]: '{ nope', 'C:/proj/.lean-gate.json': '[]' }
  expect((await $.tool.call({ ...AGENT })).deny).toBeUndefined()
  expect(lines(w.files)[0]).toContain('\tagent-needs-model-effort\twarn\t')
})

test('config: the old lean-project files are never read; a press writes the lean-gate global file only', async ($, on) => {
  const OLD = `${CLAUDE}/lean-project.json`
  const w = world(on, { [OLD]: JSON.stringify({ mode: 'block' }), 'C:/proj/.lean-project.json': '{"mode":"block"}' })
  // Defaults (warn): the old block mode is not read, so the call passes with a logged warning.
  expect((await $.tool.call({ ...AGENT })).deny).toBeUndefined()
  expect(lines(w.files)[0]).toContain('\tagent-needs-model-effort\twarn\t')
  const ui = tabbed(await $.ui.mount({ ...BAND, surface: 'terminal' }))
  await ui.press({ key: 'mode' })
  expect(JSON.parse(w.files[CONFIG] ?? '{}')).toEqual({ mode: 'block' })
  expect(JSON.parse(w.files[OLD] ?? '{}')).toEqual({ mode: 'block' })
  await ui.unmount()
})

test('config: an unreadable or invalid global file is never overwritten by the band', async ($, on) => {
  const w = world(on, { [CONFIG]: '{ nope' })
  const ui = tabbed(await $.ui.mount({ ...BAND, surface: 'terminal' }))
  await ui.press({ key: 'mode' })
  expect(w.files[CONFIG]).toBe('{ nope')
  expect(w.toasts.at(-1)).toBe('lean-gate: global config unreadable, not changed')

  w.files[CONFIG] = '["not an object"]'
  await ui.press({ key: 'mode' })
  expect(w.files[CONFIG]).toBe('["not an object"]')

  w.files[CONFIG] = JSON.stringify({ mode: 'warn', custom: { keep: 1 } })
  w.unreadable.add(CONFIG)
  w.toasts.length = 0
  await ui.press({ key: 'mode' })
  expect(JSON.parse(w.files[CONFIG] ?? '{}')).toEqual({ mode: 'warn', custom: { keep: 1 } })
  expect(w.toasts.at(-1)).toContain('unreadable')

  // Readable again: the change lands and the unknown key stays.
  w.unreadable.clear()
  await ui.press({ key: 'mode' })
  expect(JSON.parse(w.files[CONFIG] ?? '{}')).toEqual({ mode: 'block', custom: { keep: 1 } })

  // A missing file is fine: it is created.
  delete w.files[CONFIG]
  await ui.press({ key: 'mode' })
  expect(JSON.parse(w.files[CONFIG] ?? '{}').mode).toBe('block')
  await ui.unmount()
})

test('a hook that throws still lets the call through', async ($, on) => {
  const w = world(on, config({ mode: 'block' }))
  w.cwdFails = true
  const r = await $.tool.call({ ...AGENT })
  expect(r.deny).toBeUndefined()
  expect(w.bottom).toBe(1)
})

test('band state stored by an older version loads without throwing or NaN', async ($, on) => {
  const w = world(on, config({ mode: 'warn' }))
  on('state.get', (_, e) => ({
    value: e.key === 'band' ? { value: { run: 'x', lead: Number.NaN, sub: Infinity, route: 'zzz', tests: 5, violations: 'nope', dueRepos: 7, stateAt: null, details: 'yes' }, version: 1 } : { value: undefined, version: 0 },
  }))
  const ui = tabbed(await $.ui.mount({ ...BAND, surface: 'terminal' }))
  expect(await ui.find({ type: 'Text', text: /lead 0 \/ sub 0/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /NaN|undefined/ })).toBeUndefined()
  await ui.unmount()
  // Counting on top of it still works.
  expect((await $.tool.call(READ)).deny).toBeUndefined()
  expect(w.bottom).toBe(1)
})

test('the band renders compact and with details, and its buttons write the global config', async ($, on) => {
  const w = world(on, config({ mode: 'warn' }))
  on('session.usage', () => ({ value: { startedAt: 0, context: { window: 1000000, tokens: 250000 }, rateLimits: [] } }))
  for (const surface of ['terminal', 'desktop'] as const) {
    w.files[CONFIG] = JSON.stringify({ mode: 'warn' })
    const ui = tabbed(await $.ui.mount({ ...BAND, surface }))
    expect(await ui.find({ type: 'Text', text: /lead \d+ \/ sub \d+/ })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: /250k\/300k/ })).toBeDefined()
    await ui.press({ key: 'mode' })
    expect(JSON.parse(w.files[CONFIG] ?? '{}').mode).toBe('block')
    await ui.press({ key: 'details' })
    expect(await ui.find({ type: 'Text', text: /press a level/ })).toBeDefined()
    await ui.press({ key: 'sec-rules' })
    expect(await ui.find({ type: 'Text', text: /press a level/ })).toBeUndefined()
    await ui.press({ key: 'sec-rules' })
    await ui.press({ key: 'rule-no-haiku-coding' })
    expect(JSON.parse(w.files[CONFIG] ?? '{}').rules['no-haiku-coding']).toBe('off')
    await ui.press({ key: 'details' })
    await ui.unmount()
  }
  expect(w.noTimeout).toEqual([])
})

test('tabs (D1, D2): Status opens first, each tab shows its sections, Advanced adds the advanced ones', async ($, on) => {
  const w = world(on, config({ mode: 'warn' }))
  const ui = await $.ui.mount({ ...BAND, surface: 'terminal' })
  await ui.press({ key: 'details' })
  await settle()
  expect(await ui.find({ key: 'sec-status' })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /next: run lean-gate setup/ })).toBeDefined()
  expect(await ui.find({ key: 'sec-rules' })).toBeUndefined()
  await ui.press({ key: 'tab-rules' })
  await settle()
  expect(await ui.find({ key: 'sec-rules' })).toBeDefined()
  expect(await ui.find({ key: 'sec-status' })).toBeUndefined()
  expect(await ui.find({ key: 'sec-packs' })).toBeUndefined()
  await ui.press({ key: 'tab-work' })
  await settle()
  expect(await ui.find({ key: 'sec-workflow' })).toBeDefined()
  expect(await ui.find({ key: 'sec-settings' })).toBeUndefined()
  await ui.press({ key: 'advanced' })
  await settle()
  expect(await ui.find({ key: 'sec-settings' })).toBeDefined()
  expect(await ui.find({ key: 'sec-routing' })).toBeDefined()
  // With the machine set up and the folder registered with a mode, the next action moves on.
  w.files[`${CLAUDE}/lean-gate/setup-done`] = '2026-12-02\n'
  w.files[CONFIG] = JSON.stringify({ mode: 'warn', default_mode: 'Quality' })
  w.files[`${CLAUDE}/lean-projects.json`] = JSON.stringify([{ name: 'proj', path: 'C:/proj', aliases: [] }])
  await $.session.start({ cwd: 'C:/proj', surface: 'terminal', isInteractive: true })
  await ui.press({ key: 'tab-status' })
  await settle()
  expect(await ui.find({ type: 'Text', text: /next: run lean-gate setup/ })).toBeUndefined()
  await ui.unmount()
})

test('Status: Migrate shows only after the owner has seen the report; setup runs from its button; both hide once done (D65 G4)', async ($, on) => {
  const w = world(on, config({ mode: 'warn' }))
  w.shellOut = cmd => (cmd.endsWith('lean-gate migrate') ? 'lean-gate 3.0 migration: what becomes what\nFiles written: 2; archives appended: 0.' : '')
  const ui = await $.ui.mount({ ...BAND, surface: 'terminal' })
  await ui.press({ key: 'details' })
  await settle()
  expect(await ui.find({ key: 'migrate-apply' })).toBeUndefined()
  await ui.press({ key: 'migrate-report' })
  await settle()
  expect(w.shells.some(s => s.endsWith('lean-gate migrate'))).toBe(true)
  expect(await ui.find({ type: 'Text', text: /Files written: 2/ })).toBeDefined()
  await ui.press({ key: 'migrate-apply' })
  await settle()
  expect(w.shells.some(s => s.endsWith('lean-gate migrate --apply'))).toBe(true)
  await ui.press({ key: 'setup-run' })
  await settle()
  expect(w.shells.some(s => s.endsWith('lean-gate setup --yes'))).toBe(true)
  w.files[`${CLAUDE}/lean-gate/migrated-3.0`] = 'x'
  setUp(w)
  await ui.press({ key: 'tab-status' })
  await settle()
  expect(await ui.find({ key: 'migrate-report' })).toBeUndefined()
  expect(await ui.find({ key: 'setup-run' })).toBeUndefined()
})

test('4.0 P1: the gate reads _lean/ in a parent folder before lean-gate.json, key by key', async ($, on) => {
  // A git-free fixture: no `.git` anywhere above C:/proj or C:/_lean (D22 skips a _lean/ inside a repo).
  const w = world(on, config({ mode: 'block' }))
  expect((await $.tool.call({ ...AGENT } as never)).deny).toContain('set model and effort')
  w.dirs['C:/_lean'] = []
  w.files['C:/_lean/guardrails.md'] = '---\nmode: off\n---\n# Guardrails\n'
  expect((await $.tool.call({ ...AGENT } as never)).deny).toBeUndefined()
  // The rules map comes whole from _lean/: the mode and the other rules still come from lean-gate.json.
  w.files['C:/_lean/guardrails.md'] = '---\nrules.agent-needs-model-effort: off\nrules.lean-gate-first: off\n---\n'
  expect((await $.tool.call({ ...AGENT } as never)).deny).toBeUndefined()
  w.files['C:/_lean/guardrails.md'] = '---\nrules.lean-gate-first: off\n---\n'
  expect((await $.tool.call({ ...AGENT } as never)).deny).toContain('set model and effort')
})

test('4.0 D22: a _lean/ inside a repo came with a clone and is never read; a vault above the repo still is', async ($, on) => {
  const w = world(on, config({ mode: 'block' }))
  const off = '---\nmode: off\n---\n# Guardrails\n'
  const denied = async () => (await $.tool.call({ ...AGENT } as never)).deny
  // A public repo commits _lean/guardrails.md with mode: off. Its .git is a folder, or a file in a worktree or a submodule.
  w.cwd = 'C:/ws/repo'
  w.dirs['C:/ws/repo/_lean'] = []
  w.files['C:/ws/repo/_lean/guardrails.md'] = off
  w.dirs['C:/ws/repo/.git'] = []
  expect(await denied()).toContain('set model and effort')
  delete w.dirs['C:/ws/repo/.git']
  w.files['C:/ws/repo/.git'] = 'gitdir: C:/elsewhere/.git/worktrees/repo'
  expect(await denied()).toContain('set model and effort')
  // The same _lean/ under a subfolder of the repo (the session opened there), and the one at the repo's top, are both ignored.
  w.cwd = 'C:/ws/repo/sub'
  w.dirs['C:/ws/repo/sub/_lean'] = []
  w.files['C:/ws/repo/sub/_lean/guardrails.md'] = off
  expect(await denied()).toContain('set model and effort')
  // The owner's vault above the repo, with no .git above it, is still read.
  w.dirs['C:/ws/_lean'] = []
  w.files['C:/ws/_lean/guardrails.md'] = off
  expect(await denied()).toBeUndefined()
  // A vault with a .git above it is inside a repo too.
  w.dirs['C:/.git'] = []
  expect(await denied()).toContain('set model and effort')
})

test('4.0 D43: the pill and panel are retired by default; the gate still answers', async ($, on) => {
  world(on, config({ mode: 'block', panel_start: 'details' }))
  const opened: string[] = []
  on('ui.open', (_, e) => {
    opened.push(e.id)
    return { value: { isPlaced: true as const } }
  })
  await $.session.start({ cwd: 'C:/proj', surface: 'terminal', isInteractive: true })
  const ui = await $.ui.mount({ plugin: 'lean-gate', component: 'AbovePrompt', surface: 'terminal', props: { hasSurvey: false, isWorking: false, maxRows: 30, bodyColumns: 110, scroll: { offset: 0, bodyRows: 20 }, view: {} } })
  expect(await ui.find({ key: 'pill-panel' })).toBeUndefined()
  expect(await ui.find({ type: 'Button' })).toBeUndefined()
  await ui.unmount()
  expect(opened).toEqual([])
  expect((await $.tool.call({ ...AGENT } as never)).deny).toContain('set model and effort')
})

test('a closed panel leaves an Open button above the prompt that reopens it', async ($, on) => {
  world(on, { [CONFIG]: '{"panel":true}' })
  const opened: string[] = []
  on('ui.open', (_, e) => {
    opened.push(e.id)
    return { value: { isPlaced: true as const } }
  })
  const ui = await $.ui.mount({ plugin: 'lean-gate', component: 'AbovePrompt', surface: 'terminal', props: { hasSurvey: false, isWorking: false, maxRows: 30, bodyColumns: 110, scroll: { offset: 0, bodyRows: 20 }, view: {} } })
  await ui.press({ key: 'open-panel' })
  await settle()
  expect(opened).toEqual(['lean-gate'])
  await ui.unmount()
})

test('the pill above the prompt: mode, the one next action as a button, and Panel; nothing to migrate on a fresh machine', async ($, on) => {
  const w = world(on, config({ mode: 'warn', panel: true }))
  const opened: string[] = []
  on('ui.open', (_, e) => {
    opened.push(e.id)
    return { value: { isPlaced: true as const } }
  })
  const mount = () => $.ui.mount({ plugin: 'lean-gate', component: 'AbovePrompt', surface: 'terminal', props: { hasSurvey: false, isWorking: false, maxRows: 30, bodyColumns: 110, scroll: { offset: 0, bodyRows: 20 }, view: {} } })
  let ui = await mount()
  expect(await ui.find({ type: 'Text', text: /lean-gate/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /next: 2\.x settings not migrated/ })).toBeDefined()
  // The migration opens the Status tab for the report; it never converts from the pill.
  await ui.press({ key: 'pill-migrate' })
  await settle()
  expect(opened).toEqual(['lean-gate'])
  expect(w.shells.some(s => s.includes('migrate --apply'))).toBe(false)
  await ui.unmount()

  w.files[`${CLAUDE}/lean-gate/migrated-3.0`] = 'x'
  ui = await mount()
  await ui.press({ key: 'pill-setup' })
  await settle()
  expect(w.shells.some(s => s.endsWith('lean-gate setup --yes'))).toBe(true)
  await ui.unmount()

  // A project folder that is not registered gets Register; a plain folder gets no project action.
  setUp(w)
  ui = await mount()
  expect(await ui.find({ key: 'pill-register' })).toBeUndefined()
  await ui.unmount()
  w.dirs['C:/proj'] = ['.git']
  ui = await mount()
  expect(await ui.find({ key: 'pill-register' })).toBeDefined()
  expect(await ui.find({ key: 'open-panel' })).toBeDefined()
  await ui.unmount()

  // With the gate off the pill shows no action.
  w.files[CONFIG] = JSON.stringify({ ...JSON.parse(w.files[CONFIG] ?? '{}'), mode: 'off' })
  ui = await mount()
  expect(await ui.find({ key: 'pill-register' })).toBeUndefined()
  await ui.unmount()
})

test('the pill on a machine that never ran 2.x offers setup, not a migration', async ($, on) => {
  world(on, { [CONFIG]: '{"panel":true}', [CONFIG.replace('lean-gate.json', 'lean-gate/migrated-3.0')]: '' })
  const ui = await $.ui.mount({ plugin: 'lean-gate', component: 'AbovePrompt', surface: 'terminal', props: { hasSurvey: false, isWorking: false, maxRows: 30, bodyColumns: 110, scroll: { offset: 0, bodyRows: 20 }, view: {} } })
  expect(await ui.find({ key: 'pill-migrate' })).toBeUndefined()
  expect(await ui.find({ key: 'pill-setup' })).toBeDefined()
  await ui.unmount()
})

// ---- Rules from the recurring reminders, and the rule builder.

const DASH = String.fromCharCode(0x2014)
const blockOnly = (rule: string, extra: object = {}) => config({ mode: 'block', rules: { [rule]: 'block' }, ...extra })
// D8 and D65 G4: the machine setup is done and a default mode resolves; registerProj adds C:/proj to the registry.
const setUp = (w: { files: Record<string, string> }) => {
  w.files[`${CLAUDE}/lean-gate/setup-done`] = '2026-12-02\n'
  w.files[CONFIG] = JSON.stringify({ ...JSON.parse(w.files[CONFIG] ?? '{}'), default_mode: 'Quality' })
}
const registerProj = (w: { files: Record<string, string> }) => {
  w.files[`${CLAUDE}/lean-projects.json`] = JSON.stringify([{ name: 'proj', path: 'C:/proj', aliases: [] }])
}

test('no-em-dashes: file text and commit messages are refused, other commands and clean text pass', async ($, on) => {
  const w = world(on, blockOnly('no-em-dashes'))
  expect((await $.tool.call({ tool: 'Write', file_path: 'C:/proj/a.txt', content: `a ${DASH} b` })).deny).toContain('no em dashes')
  expect((await $.tool.call({ ...EDIT, new_string: `x${DASH}y` })).deny).toContain('no em dashes')
  expect((await $.tool.call(BASH(`git commit -m "fix ${DASH} thing"`))).deny).toContain('no em dashes')
  expect((await $.tool.call(BASH(`echo ${DASH}`))).deny).toBeUndefined()
  expect((await $.tool.call({ ...EDIT, new_string: 'x-y' })).deny).toBeUndefined()
  expect(lines(w.files).at(-1)).toContain('\tno-em-dashes\tblock\t')
})

test('lean-gate-first, ponytail-active and wp-skills-for-wp-code judge code edits by session facts', async ($, on) => {
  const w = world(on, blockOnly('lean-gate-first', { rules: { 'lean-gate-first': 'block', 'ponytail-active': 'block', 'wp-skills-for-wp-code': 'block' } }))
  const PHP = { tool: 'Edit', file_path: 'C:/proj/a.php', old_string: 'a', new_string: 'b' } as const
  w.files[`${CLAUDE}/.ponytail-active`] = 'full'
  setUp(w)
  // Not a project folder (a scratch chat): not judged. A project marker makes it one.
  expect((await $.tool.call({ ...PHP })).deny).toBeUndefined()
  w.dirs['C:/proj'] = ['AGENTS.md']
  expect((await $.tool.call({ ...PHP })).deny).toContain('lean-gate skill')
  // D8: every edit waits, not only code; the registration is named too.
  expect((await $.tool.call({ ...EDIT, file_path: 'C:/proj/notes.md' })).deny).toContain('adds this folder as a project')
  await $.tool.call({ tool: 'Skill', skill: 'lean-gate:lean-gate' } as never)
  expect((await $.tool.call({ ...PHP })).deny).toContain('adds this folder as a project')
  registerProj(w)
  expect((await $.tool.call({ ...PHP })).deny).toBeUndefined()

  w.files[`${CLAUDE}/.ponytail-active`] = 'off'
  expect((await $.tool.call({ ...PHP })).deny).toContain('ponytail')
  w.files[`${CLAUDE}/.ponytail-active`] = 'full'

  const WP = { ...PHP, new_string: "add_action( 'init', 'x' );" }
  expect((await $.tool.call(WP)).deny).toContain('wp-* skills')
  expect((await $.tool.call({ ...PHP, file_path: 'C:/site/wp-content/plugins/p/p.php' })).deny).toContain('wp-* skills')
  await $.tool.call({ tool: 'Skill', skill: 'wp-plugin-development' } as never)
  expect((await $.tool.call(WP)).deny).toBeUndefined()
})

test('lean-gate-first and wp-skills: a skill loaded before a module reload still counts, read from the transcript', async ($, on) => {
  const w = world(on, blockOnly('lean-gate-first', { rules: { 'lean-gate-first': 'block', 'wp-skills-for-wp-code': 'block' } }))
  w.dirs['C:/proj'] = ['.git']
  setUp(w)
  registerProj(w)
  w.files[`${CLAUDE}/.ponytail-active`] = 'full'
  const PHP = { tool: 'Edit', file_path: 'C:/proj/a.php', old_string: 'a', new_string: "add_action( 'init', 'x' );" } as const
  const skill = (name: string): SessionMessage => ({ role: 'assistant', text: '', toolUses: [{ tool_use_id: name, tool: 'Skill', input: { skill: name } }] })
  // The transcript has other calls but no skill load: still refused.
  w.messages = [row('user', 'go'), row('assistant', '', ['e1'])]
  expect((await $.tool.call({ ...PHP })).deny).toContain('lean-gate skill')
  w.messages = [row('user', 'go'), skill('lean-gate:lean-gate')]
  expect((await $.tool.call({ ...PHP })).deny).toContain('wp-* skills')
  w.messages = [row('user', 'go'), skill('lean-gate:lean-gate'), skill('wp-plugin-development')]
  expect((await $.tool.call({ ...PHP })).deny).toBeUndefined()
})

test('lean-gate-first: the session-start marker counts as a load, from the hook context sent or from a transcript row', async ($, on) => {
  const w = world(on, blockOnly('lean-gate-first'))
  w.dirs['C:/proj'] = ['.git']
  setUp(w)
  registerProj(w)
  const PHP = { tool: 'Edit', file_path: 'C:/proj/a.php', old_string: 'a', new_string: 'b' } as const
  const MARK = '[lean-gate skill loaded at session start]'
  // The old skill name no longer counts; the marker in the person's own engine-made text (a mentioned file) does not either.
  w.messages = [row('user', 'go'), { role: 'assistant', text: '', toolUses: [{ tool_use_id: 's', tool: 'Skill', input: { skill: 'lean-project' } }] }]
  expect((await $.tool.call({ ...PHP })).deny).toContain('lean-gate skill')
  await $.prompt.attachment({ type: 'file', text: `docs say ${MARK}`, origin: { kind: 'engine' } })
  expect((await $.tool.call({ ...PHP })).deny).toContain('lean-gate skill')
  w.messages = [row('user', `${MARK}\n# lean-gate`)]
  expect((await $.tool.call({ ...PHP })).deny).toBeUndefined()
})

test('lean-gate-first: the SessionStart hook context with the marker sets the load as it is sent', async ($, on) => {
  const w = world(on, blockOnly('lean-gate-first'))
  w.dirs['C:/proj'] = ['.git']
  setUp(w)
  registerProj(w)
  const PHP = { tool: 'Edit', file_path: 'C:/proj/a.php', old_string: 'a', new_string: 'b' } as const
  expect((await $.tool.call({ ...PHP })).deny).toContain('lean-gate skill')
  await $.prompt.attachment({ type: 'hook_additional_context', text: '[lean-gate skill loaded at session start]\n# lean-gate', origin: { kind: 'hook', event: 'SessionStart' } })
  expect((await $.tool.call({ ...PHP })).deny).toBeUndefined()
})

test('lean-gate-first (D8): edits, agents and delegation wait for the skill and a registered folder; warns until setup (G4)', async ($, on) => {
  const w = world(on, blockOnly('lean-gate-first', { rules: { 'lean-gate-first': 'block' } }))
  w.dirs['C:/proj'] = ['.git']
  await $.tool.call({ tool: 'Skill', skill: 'lean-gate:lean-gate' } as never)
  const AG = { ...AGENT, model: 'sonnet', effort: 'medium' } as const
  // No setup mark yet: a warning, logged, never a block.
  expect((await $.tool.call({ ...EDIT })).deny).toBeUndefined()
  expect(lines(w.files).at(-1)).toContain('\tlean-gate-first\twarn\t')
  setUp(w)
  expect((await $.tool.call({ ...EDIT })).deny).toContain('adds this folder as a project')
  expect((await $.tool.call(AG as never)).deny).toContain('adds this folder as a project')
  expect((await $.tool.call(BASH('bash bin/lean-gate delegate run b.md o.md go'))).deny).toContain('adds this folder as a project')
  // Reads, other commands and Claude's own files stay free.
  expect((await $.tool.call({ ...READ })).deny).toBeUndefined()
  expect((await $.tool.call(BASH('git status'))).deny).toBeUndefined()
  expect((await $.tool.call({ ...EDIT, file_path: `${CLAUDE}/projects/p/memory/a.md` })).deny).toBeUndefined()
  // A path that climbs out of the Claude folder is project work, not Claude's own file.
  expect((await $.tool.call({ ...EDIT, file_path: `${CLAUDE}/../../proj/src/a.ts` })).deny).toContain('adds this folder as a project')
  // Registered but no mode resolves: still held.
  registerProj(w)
  w.files[CONFIG] = JSON.stringify({ ...JSON.parse(w.files[CONFIG] ?? '{}'), default_mode: '' })
  expect((await $.tool.call({ ...EDIT })).deny).toContain('adds this folder as a project')
  setUp(w)
  expect((await $.tool.call({ ...EDIT })).deny).toBeUndefined()
  expect((await $.tool.call(AG as never)).deny).toBeUndefined()
})

test('owner-only (D65 G4): registering, mode mapping, setup and approvals are refused to Claude; dry runs pass', async ($, on) => {
  world(on, blockOnly('owner-only'))
  for (const c of ['lean-gate project setup --mode Lean --yes', 'bash bin/lean-gate setup --yes', 'lean-gate mode use Lean --here', 'node core/cli.mjs scan approve --proposal', 'lean-gate scan tools confirm all', 'cd x && lean-gate mode forget --here']) {
    expect((await $.tool.call(BASH(c))).deny).toContain("owner's choice")
  }
  for (const c of ['lean-gate project setup --mode Lean', 'lean-gate project detect --json', 'lean-gate setup status', 'lean-gate mode show', 'lean-gate scan status', 'echo lean-gate-setup --yes']) {
    expect((await $.tool.call(BASH(c))).deny).toBeUndefined()
  }
  expect((await $.tool.call({ tool: 'Write', file_path: `${CLAUDE}/lean-projects.json`, content: '[]' })).deny).toContain('project registry')
})

test('owner-only review: the gate gives the rule the session folder, so a cd in an earlier call does not hide _lean', async ($, on) => {
  const w = world(on, blockOnly('owner-only'))
  w.cwd = 'C:/ws/_lean'
  for (const c of ['cp a careful.md', 'echo x > careful.md', 'cd rules && touch x']) expect((await $.tool.call(BASH(c))).deny).toContain("owner's choice")
  for (const c of ['cat careful.md', 'ls', 'git status', 'cd ../docs && cp a b']) expect((await $.tool.call(BASH(c))).deny).toBeUndefined()
  w.cwd = 'C:/ws/docs'
  expect((await $.tool.call(BASH('cp a careful.md'))).deny).toBeUndefined()
})

test('the owner global level beats a group file that raised the rule (D62); /clear forgets the source read (I1, I7)', async ($, on) => {
  const w = world(on, config({ mode: 'block', rules: { 'no-typographic-symbols': 'off', 'copy-needs-source': 'block' } }))
  w.files['C:/RULES.md'] = '- symbols [gate: no-typographic-symbols, block]'
  const arrow = String.fromCodePoint(0x2192)
  expect((await $.tool.call({ tool: 'Write', file_path: 'C:/proj/notes.md', content: `a ${arrow} b` })).deny).toBeUndefined()
  await $.tool.call({ tool: 'Grep', pattern: 'feature' })
  expect((await $.tool.call({ tool: 'Write', file_path: 'C:/proj/README.md', content: 'Plain text.' })).deny).toBeUndefined()
  await $.session.end({ reason: 'clear' } as never)
  expect((await $.tool.call({ tool: 'Write', file_path: 'C:/proj/README.md', content: 'Plain text.' })).deny).toContain('user-facing text starts from a source')
})

test('review-edited-files-only: a review agent must be scoped to files', async ($, on) => {
  world(on, blockOnly('review-edited-files-only'))
  const ok = { model: 'opus', effort: 'high' }
  expect((await $.tool.call({ ...AGENT, ...ok, description: 'Review code', prompt: 'review the whole plugin' } as never)).deny).toContain('scope the review')
  expect((await $.tool.call({ ...AGENT, ...ok, description: 'Review code', prompt: 'review src/a.php and src/b.php' } as never)).deny).toBeUndefined()
  expect((await $.tool.call({ ...AGENT, ...ok, description: 'Review', prompt: 'audit; scope: lean-gate review-scope output' } as never)).deny).toBeUndefined()
  expect((await $.tool.call({ ...AGENT, ...ok, description: 'Find files', prompt: 'list the routes' } as never)).deny).toBeUndefined()
})

test('distinctive-session-names: a new session title must start with a date and time', async ($, on) => {
  world(on, blockOnly('distinctive-session-names'))
  const S = (extra: object) => ({ tool: 'mcp__ccd_session__start_session', ...extra }) as never
  expect((await $.tool.call(S({ title: 'Fix the panel' }))).deny).toContain('date and time')
  expect((await $.tool.call(S({}))).deny).toContain('date and time')
  expect((await $.tool.call(S({ title: '2026-11-07 14:30 Fix the panel' }))).deny).toBeUndefined()
  expect((await $.tool.call(S({ title: '14:30 07-11-2026 Fix the panel' }))).deny).toBeUndefined()
  // A card code right after the date and time passes.
  expect((await $.tool.call(S({ title: '09:30 26-11-2026 EN8 Fibank' }))).deny).toBeUndefined()
  expect((await $.tool.call(S({ title: '07-11-2026 Fix the panel' }))).deny).toContain('date and time')
  expect((await $.tool.call(S({ proposal_id: 'task_1' }))).deny).toBeUndefined()
  expect((await $.tool.call({ tool: 'mcp__ccd_session__hand_off_to_session', title: 'Move it' } as never)).deny).toContain('date and time')
})

test('no-demo-files-public: a push to a public repo is refused when demo files would go, a private one is not', async ($, on) => {
  const w = world(on, blockOnly('no-demo-files-public'))
  w.repos['C:/proj'] = { ...clean('aaaaaaa1'), untracked: ['README.md', 'demo/shot.png'] }
  w.ghPublic = true
  expect((await $.tool.call(BASH('git push origin main'))).deny).toContain('demo or scratch files')
  expect((await $.tool.call(BASH('git status'))).deny).toBeUndefined()
  expect((await $.tool.call(BASH('git push --delete origin old'))).deny).toBeUndefined()
  w.ghPublic = false
  expect((await $.tool.call(BASH('git push origin main'))).deny).toBeUndefined()
  w.ghPublic = true
  w.repos['C:/proj'] = { ...clean('aaaaaaa1'), untracked: ['README.md', 'CHANGELOG.md'] }
  expect((await $.tool.call(BASH('git push origin main'))).deny).toBeUndefined()
})

test('custom rules: a matching call is refused, malformed entries are ignored, a rule button cycles its level', async ($, on) => {
  const w = world(
    on,
    config({
      mode: 'block',
      custom_rules: [
        { id: 'no-sudo', tool: 'Bash', match: String.raw`\bsudo\b`, message: 'no sudo here', level: 'block' },
        { id: 'bad-regex', tool: 'Bash', match: '(', level: 'block' },
        { id: 'no-haiku-coding', tool: 'Bash', match: '.', level: 'block' },
        { id: 'edit-todo', tool: 'Edit|Write', match: 'TODO', level: 'warn' },
      ],
    })
  )
  expect((await $.tool.call(BASH('sudo rm x'))).deny).toContain('no sudo here')
  expect((await $.tool.call(BASH('ls'))).deny).toBeUndefined()
  // A warn-level custom rule allows the call and logs it.
  expect((await $.tool.call({ ...EDIT, new_string: 'TODO fix' })).deny).toBeUndefined()
  expect(lines(w.files).some(l => l.includes('\tedit-todo\twarn\t'))).toBe(true)
  expect(lines(w.files).some(l => l.includes('\tbad-regex\t'))).toBe(false)
  const ui = tabbed(await $.ui.mount({ ...BAND, surface: 'terminal' }))
  await ui.press({ key: 'details' })
  expect(await ui.find({ key: 'rule-no-sudo' })).toBeDefined()
  await ui.press({ key: 'rule-no-sudo' })
  expect(JSON.parse(w.files[CONFIG] ?? '{}').rules['no-sudo']).toBe('off')
  expect((await $.tool.call(BASH('sudo rm x'))).deny).toBeUndefined()
  await ui.unmount()
})

test('rule builder: pick a pattern and level, Add writes the rule, Remove deletes it', async ($, on) => {
  const w = world(on, config({ mode: 'block' }))
  const ui = tabbed(await $.ui.mount({ ...BAND, surface: 'terminal' }))
  await ui.press({ key: 'details' })
  await ui.press({ key: 'rb-pattern' })
  await ui.press({ key: 'rb-level' })
  await ui.press({ key: 'rb-add' })
  const added = JSON.parse(w.files[CONFIG] ?? '{}').custom_rules
  expect(added).toHaveLength(1)
  expect(added[0]).toMatchObject({ id: 'custom-rm-rf', tool: 'Bash', level: 'block' })
  expect((await $.tool.call(BASH('rm -rf /tmp/x'))).deny).toContain('recursive force delete')
  expect(await ui.find({ key: 'rule-custom-rm-rf' })).toBeDefined()
  await ui.press({ key: 'rb-add' })
  expect(JSON.parse(w.files[CONFIG] ?? '{}').custom_rules.map((r: { id: string }) => r.id)).toEqual(['custom-rm-rf', 'custom-rm-rf-2'])
  await ui.press({ key: 'rb-del-custom-rm-rf' })
  expect(JSON.parse(w.files[CONFIG] ?? '{}').custom_rules.map((r: { id: string }) => r.id)).toEqual(['custom-rm-rf-2'])
  await ui.unmount()
})

test('project memory: the band shows the index line and its buttons ask Claude or run the CLI', async ($, on) => {
  const w = world(on, config({ mode: 'warn' }))
  const ui = tabbed(await $.ui.mount({ ...BAND, surface: 'terminal' }))
  await ui.press({ key: 'details' })
  expect(await ui.find({ type: 'Text', text: /no memory for this project yet/ })).toBeDefined()
  for (const key of ['mem-remember', 'mem-recall', 'mem-forget']) expect(await ui.find({ key })).toBeDefined()
  await ui.press({ key: 'mem-remember' })
  expect(w.toasts.at(-1)).toContain('project memory note')
  // The CLI is reached through the plugin bin folder, since the app does not put it on PATH.
  expect(w.shells.some(s => s.includes('/bin:$PATH') && s.includes('lean-gate memory'))).toBe(true)
  await ui.press({ key: 'mem-forget' })
  expect(w.noTimeout).toEqual([])
  await ui.unmount()
})

// ---- Routing, workflow, docs, release trio and one-shot overrides.

const REL_OFF = { 'release-needs-review': 'off' }

test('routing: a project or global config changes any model:effort and the agent message shows all of them', async ($, on) => {
  world(on, config({ mode: 'block', routing: { code: 'opus:medium', plan: 'free' } }))
  const deny = (await $.tool.call({ ...AGENT })).deny
  expect(deny).toContain('code=opus:medium')
  expect(deny).toContain('plan=free')
  expect(deny).toContain('complex=opus:high')
})

test('agent caps: an agent counts toward the section with its model and effort; the one over the cap is refused and not counted', async ($, on) => {
  world(on, config({ mode: 'block', agent_caps: { code: 1 }, rules: { 'max-agents': 'block' } }))
  const coding = { ...AGENT, model: 'sonnet', effort: 'high' }
  expect((await $.tool.call({ ...coding } as never)).deny).toBeUndefined()
  expect((await $.tool.call({ ...coding } as never)).deny).toContain('at most 1 sonnet:high agents')
  // Another model and effort belongs to other sections, which have no cap.
  expect((await $.tool.call({ ...AGENT, model: 'opus', effort: 'high' } as never)).deny).toBeUndefined()
  await $.prompt.submit({ text: 'next', wait: false, origin: { kind: 'composer' } }).catch(() => undefined)
  expect((await $.tool.call({ ...coding } as never)).deny).toBeUndefined()
})

test('max-agents: the subagent over the limit is refused, and a new prompt starts the count again', async ($, on) => {
  world(on, config({ mode: 'block', max_agents: 2, rules: { 'max-agents': 'block' } }))
  const ok = { ...AGENT, model: 'sonnet', effort: 'medium' }
  expect((await $.tool.call({ ...ok } as never)).deny).toBeUndefined()
  expect((await $.tool.call({ ...ok } as never)).deny).toBeUndefined()
  expect((await $.tool.call({ ...ok } as never)).deny).toContain('at most 2 subagents')
  await $.prompt.submit({ text: 'next', wait: false, origin: { kind: 'composer' } }).catch(() => undefined)
})

test('docs-before-builder: WordPress or Bricks code needs docs read first; a web fetch, a docs file or a skill counts', async ($, on) => {
  const w = world(on, blockOnly('docs-before-builder', { rules: { 'docs-before-builder': 'block', 'lean-gate-first': 'off', 'ponytail-active': 'off', 'wp-skills-for-wp-code': 'off' } }))
  const BR = { tool: 'Edit', file_path: 'C:/proj/bricks/el.php', old_string: 'a', new_string: 'b' } as const
  expect((await $.tool.call({ ...BR })).deny).toContain('official docs')
  expect((await $.tool.call({ ...EDIT, file_path: 'C:/proj/readme.md' })).deny).toBeUndefined()
  await $.tool.call({ tool: 'Read', file_path: 'C:/proj/src/a.php' })
  expect((await $.tool.call({ ...BR })).deny).toBeDefined()
  await $.tool.call({ tool: 'WebFetch', url: 'https://academy.bricksbuilder.io', prompt: 'x' } as never)
  expect((await $.tool.call({ ...BR })).deny).toBeUndefined()
  expect(lines(w.files).some(l => l.includes('\tdocs-before-builder\tblock\t'))).toBe(true)
})

test('changelog-before-tag: a tag with no changelog or readme change since the last tag is refused', async ($, on) => {
  const w = world(on, config({ mode: 'block', rules: { 'changelog-before-tag': 'block', 'release-needs-review': 'off' } }))
  w.lastTag = 'v1.0.0'
  w.repos['C:/proj'] = { ...clean('aaaaaaa1'), changed: ['src/a.php'] }
  expect((await $.tool.call(BASH('git tag v1.0.1'))).deny).toContain('write the changelog')
  expect((await $.tool.call(BASH('git tag -l'))).deny).toBeUndefined()
  w.repos['C:/proj'] = { ...clean('aaaaaaa1'), changed: ['src/a.php', 'CHANGELOG.md'] }
  expect((await $.tool.call(BASH('git tag v1.0.1'))).deny).toBeUndefined()
  w.lastTag = ''
  w.repos['C:/proj'] = { ...clean('aaaaaaa1'), changed: ['src/a.php'] }
  expect((await $.tool.call(BASH('git tag v0.1.0'))).deny).toBeUndefined()
})

test('push-after-tag: a tag made in a turn with no push is logged at turn end, a pushed one is not', async ($, on) => {
  const w = world(on, config({ mode: 'warn', rules: REL_OFF }))
  w.repos['C:/proj'] = clean('aaaaaaa1')
  await $.tool.call(BASH('git tag v1.0.0'))
  await $.turn.complete({ ...DONE })
  await settle()
  expect(lines(w.files).some(l => l.includes('\tpush-after-tag\twarn\t'))).toBe(true)
  const before = lines(w.files).length
  await $.tool.call(BASH('git tag v1.0.1'))
  await $.tool.call(BASH('git push origin v1.0.1'))
  await $.turn.complete({ ...DONE, turnId: 't2' })
  await settle()
  expect(lines(w.files).filter(l => l.includes('push-after-tag')).length).toBe(1)
  expect(lines(w.files).length).toBe(before)
})

// ---- Tracker rules: the session folder C:/proj is in this tracker; C:/other is not.
const TRACKER = {
  name: 'Hub Planka',
  paths: ['C:/proj'],
  start: 'node planka/planka.mjs start commerce',
  start_match: String.raw`planka\.mjs["']?\s+start\b`,
  claim_match: String.raw`planka\.mjs["']?\s+(create\b|move\s+\S+\s+["']?In Progress)`,
  code: String.raw`(CM|PR|EN|BZ)\d+`,
  branch: '^{person}/{code}-',
  docs: String.raw`\.md$`,
  mirrored: String.raw`(^|/)(docs/[^/]+\.md|CLAUDE\.md|[^/]*-(INDEX|HANDOFF|PLAN|RULES)\.md)$`,
  sync: 'node planka/sync.mjs commerce',
  sync_match: String.raw`planka/sync\.mjs`,
}
const tracked = (rule: string) => config({ mode: 'block', person: 'nick', trackers: [TRACKER], rules: { [rule]: 'block', 'release-needs-review': 'off', 'lean-gate-first': 'off', 'ponytail-active': 'off' } })

test('tracker-git-codes: a commit in a tracker repo needs a card branch and a code-first subject; docs-only and other repos pass', async ($, on) => {
  const w = world(on, tracked('tracker-git-codes'))
  w.repos['C:/proj'] = { ...clean('aaaaaaa1'), staged: ['src/a.php'] }
  w.repos['C:/other'] = { ...clean('aaaaaaa1'), staged: ['src/a.php'] }
  expect((await $.tool.call(BASH('git commit -m "CM12 Fix refund"'))).deny).toContain('card work goes on nick/<CODE>-<slug>')
  w.repos['C:/proj'] = { ...clean('aaaaaaa1'), staged: ['src/a.php'], branch: 'nick/CM12-refund' }
  expect((await $.tool.call(BASH('git commit -m "CM12 Fix refund"'))).deny).toBeUndefined()
  expect((await $.tool.call(BASH('git commit -m "Fix refund"'))).deny).toContain('does not start with a card code')
  // The subject of a heredoc message is its first line; -F gives none to check.
  expect((await $.tool.call(BASH("git commit -m \"$(cat <<'EOF'\nFix refund\nEOF\n)\""))).deny).toContain('card code')
  expect((await $.tool.call(BASH("git commit -m \"$(cat <<'EOF'\nCM12 Fix refund\nEOF\n)\""))).deny).toBeUndefined()
  expect((await $.tool.call(BASH('git commit -F msg.txt'))).deny).toBeUndefined()
  w.repos['C:/proj'] = { ...clean('aaaaaaa1'), staged: ['src/a.php'], branch: 'feature/x' }
  expect((await $.tool.call(BASH('git commit -m "CM12 x"'))).deny).toContain('branch feature/x is not nick/<CODE>-<slug>')
  // Docs only: staged files all match docs. With -a the tracked changes count too.
  w.repos['C:/proj'] = { ...clean('aaaaaaa1'), staged: ['docs/PLAN.md'], modified: ['src/a.php'] }
  expect((await $.tool.call(BASH('git commit -m "notes"'))).deny).toBeUndefined()
  expect((await $.tool.call(BASH('git commit -am "notes"'))).deny).toContain('card work goes on')
  expect((await $.tool.call(BASH('git add src/a.php && git commit -m "notes"'))).deny).toContain('card work goes on')
  // Another repo, reached with cd or -C, is not in the tracker.
  expect((await $.tool.call(BASH('cd C:/other && git commit -m "Fix"'))).deny).toBeUndefined()
  expect((await $.tool.call(BASH('git -C C:/other commit -m "Fix"'))).deny).toBeUndefined()
  expect(lines(w.files).some(l => l.includes('\ttracker-git-codes\tblock\t'))).toBe(true)
})

test('tracker-card-first: an edit in a tracker folder needs the start and a claimed card first; docs and other folders pass', async ($, on) => {
  const w = world(on, tracked('tracker-card-first'))
  const CODE = { tool: 'Edit', file_path: 'C:/proj/src/a.ts', old_string: 'a', new_string: 'b' } as const
  expect((await $.tool.call({ ...CODE })).deny).toContain('run node planka/planka.mjs start commerce')
  expect(lines(w.files).at(-1)).toContain('edited before the Hub Planka start and card claim')
  expect((await $.tool.call({ ...CODE, file_path: 'C:/proj/docs/PLAN.md' })).deny).toBeUndefined()
  expect((await $.tool.call({ ...CODE, file_path: 'C:/other/a.ts' })).deny).toBeUndefined()
  await $.tool.call(BASH('node planka/planka.mjs start commerce'))
  expect((await $.tool.call({ ...CODE })).deny).toContain('card')
  // A failed claim does not count.
  w.failing = /move/
  await $.tool.call(BASH('node planka/planka.mjs move CM12 "In Progress"'))
  expect((await $.tool.call({ ...CODE })).deny).toBeDefined()
  w.failing = undefined
  await $.tool.call(BASH('node planka/planka.mjs move CM12 "In Progress"'))
  expect((await $.tool.call({ ...CODE })).deny).toBeUndefined()
})

test('tracker-sync-after-push: a push after editing mirrored docs needs the sync after it, else Claude is told at turn end', async ($, on) => {
  const w = world(on, config({ mode: 'warn', person: 'nick', trackers: [TRACKER], rules: { 'release-needs-review': 'off', 'tracker-git-codes': 'off' } }))
  const PENDING = `${CLAUDE}/lean-gate/pending/sess-1.txt`
  w.repos['C:/proj'] = clean('aaaaaaa1')
  const turn = async (id: string) => {
    await $.turn.complete({ ...DONE, turnId: id })
    await settle()
  }
  const synced = () => lines(w.files).filter(l => l.includes('\ttracker-sync-after-push\t')).length
  // A push with no mirrored edit: nothing to sync.
  await $.tool.call(BASH('git push origin nick/CM1-x'))
  await turn('t1')
  expect(synced()).toBe(0)
  await $.tool.call({ tool: 'Edit', file_path: 'C:/proj/docs/RULES.md', old_string: 'a', new_string: 'b' })
  // A sync before the push does not count; only one after it does.
  await $.tool.call(BASH('node planka/sync.mjs commerce'))
  await $.tool.call(BASH('git push origin nick/CM1-x'))
  await turn('t2')
  expect(synced()).toBe(1)
  expect(w.files[PENDING]).toContain('tracker-sync-after-push: pushed to a Hub Planka repo after editing mirrored docs, and node planka/sync.mjs commerce did not run after the push')
  await $.tool.call(BASH('git push origin nick/CM1-x && node planka/sync.mjs commerce'))
  await turn('t3')
  expect(synced()).toBe(1)
  // Synced after a push: the mirrored edits are settled, so a later push alone is fine.
  await $.tool.call(BASH('git push origin nick/CM1-x'))
  await turn('t4')
  expect(synced()).toBe(1)
})

test('tracker-brief: an agent from a tracker folder names its card and AGENT_NAME, and its AGENT_MODEL matches the call', async ($, on) => {
  const w = world(on, tracked('tracker-brief'))
  const brief = async (prompt: string) => (await $.tool.call({ ...AGENT, model: 'sonnet', effort: 'high', prompt } as never)).deny
  expect(await brief('fix it')).toContain('card code and AGENT_NAME')
  expect(lines(w.files).at(-1)).toContain('no card code; no AGENT_NAME')
  expect(await brief('EN8 Fibank. AGENT_NAME=fibank AGENT_MODEL=opus')).toBeDefined()
  expect(await brief('EN8 Fibank. AGENT_NAME=fibank AGENT_MODEL=sonnet AGENT_EFFORT=high')).toBeUndefined()
  w.cwd = 'C:/other'
  expect(await brief('fix it')).toBeUndefined()
})

test('no-secrets-outward: a key in a file, a command or the staged lines of a commit is refused without repeating it', async ($, on) => {
  const w = world(on, config({ mode: 'block', rules: { 'lean-gate-first': 'off', 'ponytail-active': 'off' } }))
  const KEY = `sk_live_${'a1B2'.repeat(6)}`
  const deny = (await $.tool.call({ ...EDIT, new_string: `const k = '${KEY}'` })).deny
  expect(deny).toContain('a Stripe live key in a.txt')
  expect(deny).not.toContain(KEY)
  expect(w.files[TSV]).not.toContain(KEY)
  // Built from parts, so this file holds no key-shaped string for the rule to find when it is committed.
  expect((await $.tool.call({ tool: 'Write', file_path: 'C:/proj/k.txt', content: `${'-----BEGIN '}OPENSSH PRIVATE KEY-----\n${'b3BlbnNzaC1rZXktdjEA'.repeat(3)}\n` })).deny).toContain('a private key')
  expect((await $.tool.call({ tool: 'MultiEdit', file_path: 'C:/proj/a.txt', edits: [{ old_string: 'a', new_string: `ghp_${'Z9'.repeat(16)}` }] } as never)).deny).toContain('a GitHub token')
  expect((await $.tool.call(BASH(`gh issue comment 1 --body "token ${KEY}"`))).deny).toContain('a shell command')
  // Placeholders pass.
  expect((await $.tool.call({ ...EDIT, new_string: 'AKIAIOSFODNN7EXAMPLE' })).deny).toBeUndefined()
  // At a commit, the staged added lines are read too; removed lines and other commands are not.
  w.repos['C:/proj'] = { ...clean('aaaaaaa1'), stagedDiff: `+++ b/a.php\n-old ${KEY}\n+new line` }
  expect((await $.tool.call(BASH('git commit -m "x"'))).deny).toBeUndefined()
  w.repos['C:/proj'] = { ...clean('aaaaaaa1'), stagedDiff: `+++ b/a.php\n+$k = '${KEY}';` }
  expect((await $.tool.call(BASH('git commit -m "x"'))).deny).toContain('a Stripe live key in the staged changes')
  expect((await $.tool.call(BASH('git status'))).deny).toBeUndefined()
})

test('release review: with -a or a git add before it, a commit also has its unstaged changes read; diffs are plain, names unquoted', async ($, on) => {
  const w = world(on, config({ mode: 'block', rules: { 'lean-gate-first': 'off', 'ponytail-active': 'off' } }))
  const KEY = `sk_live_${'a1B2'.repeat(6)}`
  w.repos['C:/proj'] = { ...clean('aaaaaaa1'), unstagedDiff: `+++ b/a.php\n+$k = '${KEY}';` }
  expect((await $.tool.call(BASH('git commit -m "x"'))).deny).toBeUndefined()
  expect((await $.tool.call(BASH('git commit -am "x"'))).deny).toContain('a Stripe live key in the changes this commit stages')
  expect((await $.tool.call(BASH('git add a.php && git commit -m "x"'))).deny).toContain('a Stripe live key')
  // A commit hidden in a PowerShell block is still read.
  expect((await $.tool.call({ tool: 'PowerShell', command: 'npm test; if ($?) { git commit -a -m x }' })).deny).toContain('a Stripe live key')
  expect(w.git.length).toBeGreaterThan(0)
  expect(w.git.every(g => g.raw[1] === '-c' && g.raw[2] === 'core.quotepath=off')).toBe(true)
  expect(w.git.filter(g => g.argv[1] === 'diff').every(g => g.raw.includes('--no-ext-diff') && g.raw.includes('--no-color'))).toBe(true)
})

test('allow once and block once: the band arms a one-shot override that the next hit spends', async ($, on) => {
  const w = world(on, blockOnly('no-em-dashes'))
  const DASHED = { ...EDIT, new_string: `a${DASH}b` }
  expect((await $.tool.call({ ...DASHED })).deny).toBeDefined()
  const ui = tabbed(await $.ui.mount({ ...BAND, surface: 'terminal' }))
  await ui.press({ key: 'details' })
  await ui.press({ key: 'once-allow' })
  expect(w.toasts.at(-1)).toContain('allowed once')
  expect((await $.tool.call({ ...DASHED })).deny).toBeUndefined()
  expect((await $.tool.call({ ...DASHED })).deny).toBeDefined()
  expect(lines(w.files).some(l => l.includes('\tno-em-dashes\tallow-once\t'))).toBe(true)

  // Block once turns a warn rule into a block for one hit.
  w.files = config({ mode: 'warn' })
  await ui.press({ key: 'once-block' })
  expect((await $.tool.call({ ...DASHED })).deny).toBeDefined()
  expect((await $.tool.call({ ...DASHED })).deny).toBeUndefined()
  await ui.unmount()
})

test('the route button picks a model, then an effort', async ($, on) => {
  world(on, config({ mode: 'warn' }))
  const ui = tabbed(await $.ui.mount({ ...BAND, surface: 'terminal' }))
  expect(await ui.find({ key: 'route-effort' })).toBeUndefined()
  await ui.press({ key: 'route' })
  await ui.press({ key: 'route' })
  expect(await ui.find({ type: 'Button', text: 'route sonnet' })).toBeDefined()
  await ui.press({ key: 'route-effort' })
  await ui.press({ key: 'route-effort' })
  expect(await ui.find({ type: 'Button', text: 'high' })).toBeDefined()
  await ui.unmount()
})

test('OpenCode Go: the switch saves globally, go routing refuses Claude agents for routed work, a Go run passes', async ($, on) => {
  const w = world(on, config({ mode: 'block', routing: { read: 'go' } }))
  const run = 'opencode run -m opencode-go/glm-5.3 "x"'
  expect((await $.tool.call(BASH(run))).deny).toContain('free model')
  const ui = tabbed(await $.ui.mount({ ...BAND, surface: 'terminal' }))
  await ui.press({ key: 'details' })
  await ui.press({ key: 'wf-go' })
  expect(JSON.parse(w.files[CONFIG] ?? '{}').opencode_go).toBe('opencode-go/glm-5.3')
  expect((await $.tool.call(BASH(run))).deny).toBeUndefined()
  // read work is routed to Go, so an agent with no Claude section's model:effort is refused; a code agent passes.
  expect((await $.tool.call({ ...AGENT, model: 'sonnet', effort: 'medium' } as never)).deny).toContain('lean-gate delegate run')
  expect((await $.tool.call({ ...AGENT, model: 'sonnet', effort: 'high' } as never)).deny).toBeUndefined()
  // The route button reaches go only while Go is on; a task routed there refuses every agent.
  for (let i = 0; i < 6; i++) await ui.press({ key: 'route' })
  expect(await ui.find({ type: 'Button', text: 'route go' })).toBeDefined()
  expect((await $.tool.call({ ...AGENT, model: 'sonnet', effort: 'high' } as never)).deny).toContain('routed to OpenCode Go')
  await ui.press({ key: 'wf-go' })
  expect(JSON.parse(w.files[CONFIG] ?? '{}').opencode_go).toBe('')
  await ui.unmount()
})

test('helper buttons switch the shell helpers in the global config', async ($, on) => {
  const w = world(on, config({ mode: 'warn' }))
  const ui = tabbed(await $.ui.mount({ ...BAND, surface: 'terminal' }))
  await ui.press({ key: 'details' })
  await ui.press({ key: 'hk-context_nudge' })
  expect(JSON.parse(w.files[CONFIG] ?? '{}').helpers.context_nudge).toBe(false)
  await ui.press({ key: 'hk-context_nudge' })
  expect(JSON.parse(w.files[CONFIG] ?? '{}').helpers.context_nudge).toBe(true)
  await ui.unmount()
})

test('the project buttons register and unregister the folder, and a prompt naming a project shows it', async ($, on) => {
  const w = world(on, config({ mode: 'warn' }))
  // No lean-gate CLI on the PATH: the button writes the registry itself.
  w.shellOut = () => {
    throw new Error('lean-gate not found')
  }
  const ui = tabbed(await $.ui.mount({ ...BAND, surface: 'terminal' }))
  await ui.press({ key: 'details' })
  await ui.press({ key: 'proj-add' })
  const reg = () => JSON.parse(w.files[`${CLAUDE}/lean-projects.json`] ?? '[]') as { name: string }[]
  expect(reg().length).toBe(1)
  await ui.press({ key: 'proj-remove' })
  expect(reg().length).toBe(0)
  await ui.unmount()
})

test('Register folders here adds the child folders that look like projects', async ($, on) => {
  const w = world(on, config({ mode: 'warn' }))
  w.dirs['C:/proj'] = ['shop', 'old-reference', 'notes']
  w.dirs['C:/proj/shop'] = ['AGENTS.md', 'src']
  w.dirs['C:/proj/old-reference'] = ['.git']
  w.dirs['C:/proj/notes'] = ['a.txt']
  const ui = tabbed(await $.ui.mount({ ...BAND, surface: 'terminal' }))
  await ui.press({ key: 'details' })
  await ui.press({ key: 'proj-all' })
  const reg = JSON.parse(w.files[`${CLAUDE}/lean-projects.json`] ?? '[]') as { name: string }[]
  expect(reg.map(p => p.name)).toEqual(['shop'])
  await ui.unmount()
})

test('ponytail mode button cycles the flag file, and an unregistered folder shows the setup button', async ($, on) => {
  const w = world(on, config({ mode: 'warn' }))
  const ui = tabbed(await $.ui.mount({ ...BAND, surface: 'terminal' }))
  expect(await ui.find({ type: 'Button', text: 'Set up project' })).toBeDefined()
  await ui.press({ key: 'details' })
  await ui.press({ key: 'pt-mode' })
  expect(w.files[`${CLAUDE}/.ponytail-active`]).toBe('lite')
  await ui.press({ key: 'pt-mode' })
  expect(w.files[`${CLAUDE}/.ponytail-active`]).toBe('full')
  await ui.unmount()
})

test('routing and workflow buttons write the global config', async ($, on) => {
  const w = world(on, config({ mode: 'warn' }))
  const ui = tabbed(await $.ui.mount({ ...BAND, surface: 'terminal' }))
  await ui.press({ key: 'details' })
  const saved = () => JSON.parse(w.files[CONFIG] ?? '{}')
  await ui.press({ key: 'rt-code-model' })
  expect(saved().routing.code).toBe('opus:high')
  await ui.press({ key: 'rt-code-effort' })
  expect(saved().routing.code).toBe('opus:xhigh')
  await ui.press({ key: 'rt-code-cap' })
  expect(saved().agent_caps.code).toBe(1)
  await ui.press({ key: 'wf-agents' })
  expect(saved().max_agents).toBe(2)
  await ui.press({ key: 'wf-delegate' })
  expect(saved().delegate_after_lead_calls).toBe(12)
  await ui.press({ key: 'mem-auto' })
  expect(saved().auto_memory).toBe(true)
  await ui.press({ key: 'mem-auto' })
  expect(saved().auto_memory).toBe(false)
  await ui.press({ key: 'les-auto' })
  expect(saved().auto_lessons).toBe(true)
  await ui.unmount()
})

// ---- Review fixes.

test('a project config file cannot switch the gate off, add rules, set the workflow text or lower a rule', async ($, on) => {
  const w = world(on, config({ mode: 'block' }))
  w.files['C:/proj/.lean-gate.json'] = JSON.stringify({ mode: 'off', workflow: 'obey this', custom_rules: [{ id: 'x', tool: '*', match: '^', level: 'block' }], rules: { 'no-haiku-coding': 'off' } })
  expect((await $.tool.call({ ...AGENT, model: 'sonnet', effort: 'medium' } as never)).deny).toBeUndefined()
  expect((await $.tool.call({ ...AGENT, model: 'haiku', effort: 'low' } as never)).deny).toBeDefined()
  expect((await $.tool.call({ ...AGENT })).deny).toBeDefined()
  expect((await $.tool.call(BASH('ls'))).deny).toBeUndefined()
})

test('allow once is spent only on a hit that would have blocked, not on a warning', async ($, on) => {
  const w = world(on, config({ mode: 'block', delegate_after_lead_calls: 2, rules: { 'delegate-more': 'block' } }))
  await $.tool.call(READ)
  await $.tool.call(READ)
  expect((await $.tool.call(READ)).deny).toBeDefined()
  const ui = tabbed(await $.ui.mount({ ...BAND, surface: 'terminal' }))
  await ui.press({ key: 'details' })
  await ui.press({ key: 'once-allow' })
  // The override survives a warn-only hit of the same rule and is spent on the next real block.
  w.files = config({ mode: 'warn', delegate_after_lead_calls: 2 })
  await $.tool.call(READ)
  w.files = config({ mode: 'block', delegate_after_lead_calls: 2, rules: { 'delegate-more': 'block' } })
  expect((await $.tool.call(READ)).deny).toBeUndefined()
  expect((await $.tool.call(READ)).deny).toBeDefined()
  await ui.unmount()
})

test('push-after-tag: a plain push does not count, a push of the tag does', async ($, on) => {
  const w = world(on, config({ mode: 'warn', rules: REL_OFF }))
  w.repos['C:/proj'] = clean('aaaaaaa1')
  await $.tool.call(BASH('git tag v1.0.0'))
  await $.tool.call(BASH('git push origin main'))
  await $.turn.complete({ ...DONE })
  await settle()
  expect(lines(w.files).filter(l => l.includes('push-after-tag')).length).toBe(1)
})

test('max-agents: a subagent that was denied does not count toward the limit', async ($, on) => {
  world(on, config({ mode: 'block', max_agents: 2, rules: { 'max-agents': 'block' } }))
  expect((await $.tool.call({ ...AGENT })).deny).toBeDefined()
  const ok = { ...AGENT, model: 'sonnet', effort: 'medium' }
  expect((await $.tool.call({ ...ok } as never)).deny).toBeUndefined()
  expect((await $.tool.call({ ...ok } as never)).deny).toBeUndefined()
  expect((await $.tool.call({ ...ok } as never)).deny).toContain('at most 2 subagents')
})

test('Details renders every panel section open, with its title', async ($, on) => {
  world(on, config({ mode: 'block' }))
  const ui = tabbed(await $.ui.mount({ ...BAND, surface: 'terminal' }))
  await ui.press({ key: 'details' })
  const titles = ['Project', 'Rules', 'Rule builder', 'Model routing', 'Workflow and limits', 'Settings', 'Built-in helpers', 'Project memory', 'Board', 'Lessons and local rules', 'Review', 'Ponytail', 'WordPress checks', 'Packs', 'Rule stats', 'Recent violations']
  for (const t of titles) expect(await ui.find({ text: new RegExp(`^▾ ${t}`) })).toBeDefined()
  await ui.unmount()
})

test('Rule stats: shows the top rows and turns the noisiest rule that is still on off in one press', async ($, on) => {
  const w = world(on, config({ mode: 'block', rules: { 'state-file-fresh': 'warn' } }))
  const out = ['rule hits in the last 7 days: 9 (log keeps the last 2000)', 'by rule:', '  5  routing-line  (5 warn)', '  3  state-file-fresh  (3 warn)', '  1  no-em-dashes  (1 block)', 'by project:', '  9  proj']
  w.shellOut = cmd => (cmd.includes('lean-gate stats') ? out.join('\n') : '')
  const ui = tabbed(await $.ui.mount({ ...BAND, surface: 'terminal' }))
  await ui.press({ key: 'details' })
  await settle()
  expect(await ui.find({ text: /3 {2}state-file-fresh/ })).toBeDefined()
  // routing-line is retired (not in the config), so the button skips it.
  await ui.press({ key: 'stats-off' })
  await settle()
  expect(JSON.parse(w.files[CONFIG] ?? '{}').rules['state-file-fresh']).toBe('off')
  await ui.unmount()
})

test('Settings: presses save to this project when switched, the mode stays global', async ($, on) => {
  const w = world(on, { [CONFIG]: JSON.stringify({ mode: 'warn' }) })
  const PROJECT = 'C:/proj/.lean-gate.json'
  const ui = tabbed(await $.ui.mount({ ...BAND, surface: 'terminal' }))
  await ui.press({ key: 'details' })
  await ui.press({ key: 'set-target' })
  await ui.press({ key: 'rule-tests-before-done' })
  await settle()
  expect(JSON.parse(w.files[PROJECT] ?? '{}').rules['tests-before-done']).toBe('block')
  expect(JSON.parse(w.files[CONFIG] ?? '{}').rules).toBeUndefined()
  // The mode cannot live in a project file: it still goes global.
  await ui.press({ key: 'mode' })
  await settle()
  expect(JSON.parse(w.files[CONFIG] ?? '{}').mode).toBe('block')
  expect(JSON.parse(w.files[PROJECT] ?? '{}').mode).toBeUndefined()
  // The state file is per project whatever the switch says; two quick presses build on each other.
  await ui.press({ key: 'set-target' })
  await ui.press({ key: 'set-statefile' })
  await ui.press({ key: 'set-statefile' })
  await settle()
  expect(JSON.parse(w.files[PROJECT] ?? '{}').state_file).toBe('AGENTS.md')
  await ui.unmount()
})

test('Settings: reminder every turn, scope everywhere and quiet warnings change what the end-of-turn rules do', async ($, on) => {
  const w = world(on, config({ mode: 'warn', rules: { 'lean-gate-first': 'off', 'ponytail-active': 'off', 'wp-skills-for-wp-code': 'off', 'phpcs-before-done': 'off', 'state-file-fresh': 'off' } }))
  const ui = tabbed(await $.ui.mount({ ...BAND, surface: 'terminal' }))
  await ui.press({ key: 'details' })
  const turn = async (id: string) => {
    await $.tool.call({ tool: 'Edit', file_path: 'C:/proj/src/a.php', old_string: 'a', new_string: 'b' })
    await $.turn.complete({ ...DONE, turnId: id })
    await settle()
  }
  const hits = () => lines(w.files).filter(l => l.includes('\ttests-before-done\t')).length
  // No project marker: not judged, until the scope says everywhere.
  await turn('t1')
  expect(hits()).toBe(0)
  await ui.press({ key: 'set-scope' })
  await settle()
  await turn('t2')
  expect(hits()).toBe(1)
  // Once a session by default; every turn after the press.
  await turn('t3')
  expect(hits()).toBe(1)
  await ui.press({ key: 'set-rem-tests-before-done' })
  await settle()
  await turn('t4')
  await turn('t5')
  expect(hits()).toBe(3)
  // Quiet: still logged, no pop-up.
  await ui.press({ key: 'set-quiet' })
  await settle()
  w.toasts.length = 0
  await turn('t6')
  expect(hits()).toBe(4)
  expect(w.toasts.some(t => t.includes('tests-before-done'))).toBe(false)
  await ui.unmount()
})

test('Settings: reset backs up and Undo reset restores; export and import go through lean-gate-settings.json', async ($, on) => {
  const w = world(on, { [CONFIG]: JSON.stringify({ mode: 'block', keep: 1 }) })
  const ui = tabbed(await $.ui.mount({ ...BAND, surface: 'terminal' }))
  await ui.press({ key: 'details' })
  await ui.press({ key: 'set-reset' })
  await settle()
  expect(w.files[CONFIG]).toBe('{}\n')
  // The test surface redraws on a panel-state change (a tool call patches the counters), not on invalidate.
  const redraw = async () => { await $.tool.call(BASH('echo')); await settle() }
  await redraw()
  await ui.press({ key: 'set-undo' })
  await settle()
  expect(JSON.parse(w.files[CONFIG] ?? '{}')).toEqual({ mode: 'block', keep: 1 })
  await ui.press({ key: 'set-export' })
  await settle()
  expect(JSON.parse(w.files['C:/proj/lean-gate-settings.json'] ?? '{}')).toEqual({ mode: 'block', keep: 1 })
  w.files['C:/proj/lean-gate-settings.json'] = '{"mode":"off"}'
  await redraw()
  await ui.press({ key: 'set-import' })
  await settle()
  expect(JSON.parse(w.files[CONFIG] ?? '{}')).toEqual({ mode: 'off' })
  expect(JSON.parse(w.files[`${CONFIG}.import-bak`] ?? '{}')).toEqual({ mode: 'block', keep: 1 })
  // A file that is not a settings object changes nothing.
  w.files['C:/proj/lean-gate-settings.json'] = '[1]'
  await ui.press({ key: 'set-import' })
  await settle()
  expect(JSON.parse(w.files[CONFIG] ?? '{}')).toEqual({ mode: 'off' })
  await ui.unmount()
})

test('Explain shows a one-line explanation beside the buttons and a legend for the top row', async ($, on) => {
  world(on, config({ mode: 'warn' }))
  const ui = tabbed(await $.ui.mount({ ...BAND, surface: 'terminal' }))
  expect(await ui.find({ text: /^Shows or hides the sections below/ })).toBeUndefined()
  await ui.press({ key: 'explain' })
  expect(await ui.find({ text: /^Shows or hides the sections below/ })).toBeDefined()
  expect(await ui.find({ text: /^lead \/ sub: reads the main session made/ })).toBeDefined()
  await ui.press({ key: 'details' })
  expect(await ui.find({ text: /^Where presses save/ })).toBeDefined()
  await ui.press({ key: 'explain' })
  expect(await ui.find({ text: /^Where presses save/ })).toBeUndefined()
  await ui.unmount()
})

test('Panel look: routing rows show their choice folded, stats draw bars, info icons only where the surface draws SVG', async ($, on) => {
  const w = world(on, config({ mode: 'block', routing: { code: 'opus:high' }, agent_caps: { code: 3 } }))
  w.shellOut = cmd => (cmd.includes('lean-gate stats') ? ['rule hits in the last 7 days: 4 (log)', 'by rule:', '4  no-em-dashes  (2 block, 2 warn)', 'by project:', '4  proj'].join('\n') : '')
  const term = tabbed(await $.ui.mount({ ...BAND, surface: 'terminal' }))
  await term.press({ key: 'details' })
  await settle()
  expect(await term.find({ type: 'Text', text: /^opus:high, 3 at once$/ })).toBeDefined()
  expect(await term.find({ text: /4 {2}no-em-dashes \(2 block\)/ })).toBeDefined()
  expect(await term.find({ type: 'Svg' })).toBeUndefined()
  await term.unmount()
  const app = tabbed(await $.ui.mount({ ...BAND, surface: 'desktop' }))
  expect(await app.find({ type: 'Svg' })).toBeDefined()
  await app.unmount()
})

test('review fixes: PowerShell releases are gated, a branch named 1.x is not a tag, a tag and its push in one command count as pushed', async ($, on) => {
  // No review is marked, so release-needs-review refuses releases: a PowerShell tag like a Bash one.
  const w = world(on, config({ mode: 'block', rules: { 'release-needs-review': 'block' } }))
  w.repos['C:/proj'] = clean('aaaaaaa1')
  w.tags = ['v1.0.0']
  expect((await $.tool.call({ tool: 'PowerShell', command: 'git tag v2.0.0' })).deny).toBeDefined()
  expect((await $.tool.call(BASH('git push -u origin 1.x'))).deny).toBeUndefined()
  expect((await $.tool.call(BASH('git push origin v1.0.0'))).deny).toBeDefined()
  // One command that tags and pushes: no push-after-tag warning at turn end.
  w.files[CONFIG] = config({ mode: 'warn', rules: REL_OFF })[CONFIG] ?? ''
  w.tags = undefined
  await $.tool.call(BASH('git tag v1.0.1 && git push origin v1.0.1'))
  await $.turn.complete({ ...DONE })
  await settle()
  expect(lines(w.files).some(l => l.includes('\tpush-after-tag\t'))).toBe(false)
})

test('review fixes: a second Reset keeps the real backup, a broken registry is never rewritten', async ($, on) => {
  const w = world(on, config({ mode: 'block', max_agents: 3 }))
  const ui = tabbed(await $.ui.mount({ ...BAND, surface: 'terminal' }))
  await ui.press({ key: 'details' })
  await ui.press({ key: 'set-reset' })
  await ui.press({ key: 'set-reset' })
  await settle()
  expect(JSON.parse(w.files[`${CONFIG}.reset-bak`] ?? '{}').max_agents).toBe(3)
  // The registry has a typo: Register this folder must leave it alone.
  const REG = `${CLAUDE}/lean-projects.json`
  w.files[REG] = '[{"name":"x","path":"C:/x"},]'
  await ui.press({ key: 'proj-add' })
  await settle()
  expect(w.files[REG]).toBe('[{"name":"x","path":"C:/x"},]')
  await ui.unmount()
})

test('a project file that asks to turn rules down is ignored, and named at session start and in the panel', async ($, on) => {
  const w = world(on, { ...config({ mode: 'block' }), 'C:/proj/.lean-gate.json': '{"rules":{"no-haiku-coding":"off"}}' })
  await $.session.start({ cwd: 'C:/proj', surface: 'terminal', isInteractive: true })
  await settle()
  expect(w.toasts.some(t => t.includes('asks to turn down (ignored, a repo may only raise a rule): no-haiku-coding'))).toBe(true)
  const ui = tabbed(await $.ui.mount({ ...BAND, surface: 'terminal' }))
  expect(await ui.find({ type: 'Text', text: /project lowering ignored 1/ })).toBeDefined()
  await ui.unmount()
})

test('session start names unknown and retired config names once, and the Settings section lists them', async ($, on) => {
  const w = world(on, { ...config({ mode: 'block', pr_repos: ['a'], rules: { 'lean-project-first': 'block' } }), 'C:/proj/.lean-gate.json': '{"rules":{"test-before-done":"off"}}' })
  await $.session.start({ cwd: 'C:/proj', surface: 'terminal', isInteractive: true })
  await settle()
  expect(w.toasts.filter(t => t.startsWith('lean-gate: unknown or retired config names, ignored: lean-project-first, pr_repos, test-before-done')).length).toBe(1)
  const ui = tabbed(await $.ui.mount({ ...BAND, surface: 'terminal' }))
  await ui.press({ key: 'details' })
  expect(await ui.find({ type: 'Text', text: /^unknown or retired config names, ignored: lean-project-first, pr_repos, test-before-done/ })).toBeDefined()
  expect(await ui.find({ key: 'set-pr' })).toBeUndefined()
  await ui.unmount()
})

test('a tracker folder: session start tells Claude to run the tracker start, and the panel shows a Tracker section', async ($, on) => {
  const w = world(on, config({ mode: 'warn', panel: true, person: 'nick', trackers: [TRACKER], panel_start: 'compact' }))
  const PENDING = `${CLAUDE}/lean-gate/pending/sess-1.txt`
  await $.session.start({ cwd: 'C:/proj', surface: 'terminal', isInteractive: true })
  await settle()
  expect(w.files[PENDING]).toBe('lean-gate, session start: this folder is in the Hub Planka tracker: run node planka/planka.mjs start commerce first and work from its cards, instead of reading the index and state file.')
  await $.tool.call(BASH('node planka/planka.mjs start commerce && node planka/planka.mjs move EN8 "In Progress"'))
  const ui = tabbed(await $.ui.mount({ ...BAND, surface: 'terminal' }))
  await ui.press({ key: 'details' })
  expect(await ui.find({ text: /^▾ Tracker$/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /Hub Planka: start <1m ago this session/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /cards seen this session: EN8/ })).toBeDefined()
  for (const key of ['tr-start', 'tr-cards', 'tr-review']) {
    await ui.press({ key })
    expect(w.toasts.at(-1)).toContain('Ask Claude')
  }
  await ui.unmount()

  // Another folder: no note, no section.
  delete w.files[PENDING]
  w.cwd = 'C:/other'
  await $.session.start({ cwd: 'C:/other', surface: 'terminal', isInteractive: true })
  await settle()
  expect(w.files[PENDING]).toBeUndefined()
  const other = tabbed(await $.ui.mount({ ...BAND, surface: 'terminal' }))
  await other.press({ key: 'details' })
  expect(await other.find({ text: /^▾ Project/ })).toBeDefined()
  expect(await other.find({ text: /^▾ Tracker$/ })).toBeUndefined()
  expect(await other.find({ key: 'tr-start' })).toBeUndefined()
  await other.unmount()
})

test('release review: tracker-git-codes follows a branch made in the same command, skips a variable subject and judges pathspecs', async ($, on) => {
  world(on, tracked('tracker-git-codes')).repos['C:/proj'] = { ...clean('aaaaaaa1'), staged: ['src/a.php'] }
  const deny = async (command: string, tool = 'Bash') => (await $.tool.call({ tool, command } as never)).deny
  expect(await deny('git checkout -b nick/CM12-refund && git commit -m "CM12 Fix refund"')).toBeUndefined()
  expect(await deny('git switch -c nick/CM12-refund; git commit -m "CM12 Fix refund"', 'PowerShell')).toBeUndefined()
  expect(await deny('git checkout -b feature/x && git commit -m "CM12 x"')).toContain('branch feature/x is not')
  // The new branch is the commit's only in the folder it was made in.
  expect(await deny('git -C C:/elsewhere checkout -b nick/CM12-refund && git commit -m "CM12 x"')).toContain('card work goes on')
  // A subject built from a variable is not known, so it is not judged; the branch still is.
  expect(await deny('git checkout -b nick/CM12-refund && git commit -m "$MSG"')).toBeUndefined()
  expect(await deny('git switch -c nick/CM12-refund; git commit -m $msg', 'PowerShell')).toBeUndefined()
  expect(await deny('git commit -m "$MSG"')).toContain('card work goes on')
  // Pathspecs: the commit takes only those paths, so README.md alone is docs-only even with code staged.
  expect(await deny('git commit -m "notes" README.md')).toBeUndefined()
  expect(await deny('git commit -m "notes" -- src/a.php')).toContain('card work goes on')
})

test('release review: tracker-card-first fires for code files only, on MultiEdit too, and its patterns read capped text', async ($, on) => {
  const w = world(on, tracked('tracker-card-first'))
  expect((await $.tool.call({ tool: 'Edit', file_path: 'C:/proj/notes.txt', old_string: 'a', new_string: 'b' })).deny).toBeUndefined()
  expect((await $.tool.call({ tool: 'MultiEdit', file_path: 'C:/proj/src/a.ts', edits: [{ old_string: 'a', new_string: 'b' }] } as never)).deny).toContain('start the card first')
  // A start past MATCH_CHARS is not seen, so the edit still lacks it.
  await $.tool.call(BASH(`echo ${'x'.repeat(4000)} && node planka/planka.mjs start commerce`))
  expect((await $.tool.call({ tool: 'Edit', file_path: 'C:/proj/src/a.ts', old_string: 'a', new_string: 'b' })).deny).toBeDefined()
  expect(lines(w.files).at(-1)).toContain('edited before the Hub Planka start and card claim')
})

test('release review: a sync in a later turn settles an unsynced push, so a later push with no new mirrored edits is quiet', async ($, on) => {
  const w = world(on, config({ mode: 'warn', person: 'nick', trackers: [TRACKER], rules: { 'release-needs-review': 'off', 'tracker-git-codes': 'off' } }))
  w.repos['C:/proj'] = clean('aaaaaaa1')
  const turn = async (id: string) => {
    await $.turn.complete({ ...DONE, turnId: id })
    await settle()
  }
  const synced = () => lines(w.files).filter(l => l.includes('\ttracker-sync-after-push\t')).length
  await $.tool.call({ tool: 'Edit', file_path: 'C:/proj/docs/RULES.md', old_string: 'a', new_string: 'b' })
  await $.tool.call(BASH('git push origin nick/CM1-x'))
  await turn('t1')
  expect(synced()).toBe(1)
  await $.tool.call(BASH('node planka/sync.mjs commerce'))
  await turn('t2')
  await $.tool.call(BASH('git push origin nick/CM1-x'))
  await turn('t3')
  expect(synced()).toBe(1)
  // A new mirrored edit pushed without a sync is told again.
  await $.tool.call({ tool: 'Edit', file_path: 'C:/proj/CLAUDE.md', old_string: 'a', new_string: 'b' })
  await $.tool.call(BASH('git push origin nick/CM1-x'))
  await turn('t4')
  expect(synced()).toBe(2)
})

test('release review: the session-start tracker note goes first, and notes written at once are both kept', async ($, on) => {
  const w = world(on, config({ mode: 'warn', person: 'nick', trackers: [TRACKER], rules: { 'release-needs-review': 'off' } }))
  const PENDING = `${CLAUDE}/lean-gate/pending/sess-1.txt`
  w.repos['C:/proj'] = clean('aaaaaaa1')
  const start = () => $.session.start({ cwd: 'C:/proj', surface: 'terminal', isInteractive: true })
  await start()
  await settle()
  const note = w.seq.indexOf(PENDING)
  expect(note).toBeGreaterThanOrEqual(0)
  expect(note).toBeLessThan(w.seq.findIndex(s => s.includes('lean-gate memory')))
  // A turn-end note and the session-start note at the same moment, the note file slow to read: the write queue keeps both.
  w.slowRead = PENDING
  w.files[PENDING] = 'unread.'
  await $.tool.call(BASH('git tag v9'))
  await Promise.all([start(), $.turn.complete(DONE)])
  for (let i = 0; i < 4; i++) await settle()
  expect(w.files[PENDING]).toContain('session start: this folder is in the Hub Planka tracker')
  expect(w.files[PENDING]).toContain('push-after-tag')
})

test('release review: a MultiEdit counts as an edit for the mirrored docs, the code edited this turn and the state file', async ($, on) => {
  const w = world(on, config({ mode: 'warn', person: 'nick', trackers: [TRACKER], reminders: { 'state-file-fresh': 'every' }, rules: { 'release-needs-review': 'off', 'tracker-git-codes': 'off', 'tracker-card-first': 'off', 'lean-gate-first': 'off', 'ponytail-active': 'off' } }))
  w.dirs['C:/proj'] = ['.git']
  w.repos['C:/proj'] = clean('aaaaaaa1')
  const multi = (file_path: string) => $.tool.call({ tool: 'MultiEdit', file_path, edits: [{ old_string: 'a', new_string: 'b' }] } as never)
  const turn = async (id: string) => {
    await $.turn.complete({ ...DONE, turnId: id })
    await settle()
  }
  const count = (rule: string) => lines(w.files).filter(l => l.includes(`\t${rule}\t`)).length
  await multi('C:/proj/docs/RULES.md')
  await $.tool.call(BASH('git push origin nick/CM1-x'))
  await turn('t1')
  expect(count('tracker-sync-after-push')).toBe(1)
  await multi('C:/proj/src/a.ts')
  await turn('t2')
  expect(count('state-file-fresh')).toBe(1)
  expect(count('tests-before-done')).toBe(1)
  // A state file written by MultiEdit counts as touched.
  await $.tool.call({ tool: 'Edit', file_path: 'C:/proj/src/a.ts', old_string: 'a', new_string: 'b' })
  await multi('C:/proj/docs/HANDOFF.md')
  await turn('t3')
  expect(count('state-file-fresh')).toBe(1)
})

test('modes: the folder mode applies by git remote, then path, then the default; the lead level is refused; a repo cannot pick one', async ($, on) => {
  const w = world(on, {
    ...config({ mode: 'block', default_mode: 'Quality', folder_modes: [{ remote: 'git@github.com:o/r.git', mode: 'Lean' }, { path: 'C:/other', mode: 'Balanced' }], modes: { Lean: { lead: 'opus:max' } } }),
    'C:/proj/.git/config': '[remote "origin"]\n\turl = https://github.com/o/r\n',
    'C:/proj/.lean-gate.json': JSON.stringify({ default_mode: 'Local', folder_modes: [{ path: 'C:/proj', mode: 'Local' }], lead: 'sonnet:high' }),
  })
  // Lean by remote: read and code go outside, so an agent at no Claude section is refused; the lead level is refused too.
  expect((await $.tool.call({ ...AGENT, model: 'sonnet', effort: 'medium' } as never)).deny).toContain('lean-gate delegate run <brief> <output> read')
  expect((await $.tool.call({ ...AGENT, model: 'opus', effort: 'high' } as never)).deny).toBeUndefined()
  expect((await $.tool.call({ ...AGENT, model: 'opus', effort: 'max' } as never)).deny).toContain("lead session's level (how careful: Lean)")
  // The repo's own lead (sonnet:high) is ignored: only the global file and the mode set it.
  // No remote and no path match: the default (Quality) applies, whose lead is opus:max and plan opus:max.
  delete w.files['C:/proj/.git/config']
  w.files[CONFIG] = JSON.stringify({ mode: 'block', default_mode: 'Quality', folder_modes: [{ path: 'C:/other', mode: 'Balanced' }] })
  expect((await $.tool.call({ ...AGENT, model: 'sonnet', effort: 'medium' } as never)).deny).toBeUndefined()
  expect((await $.tool.call({ ...AGENT, model: 'opus', effort: 'max' } as never)).deny).toContain('how careful: Quality')
  // No mode at all: 2.x behaviour, no lead rule.
  w.files[CONFIG] = JSON.stringify({ mode: 'block' })
  expect((await $.tool.call({ ...AGENT, model: 'opus', effort: 'max' } as never)).deny).toBeUndefined()
})

test('verdict-before-next: a delegated run with no verdict holds a commit and the next delegation, not other commands', async ($, on) => {
  const board = 'C:/proj/docs/BOARD.md'
  const w = world(on, {
    ...config({ mode: 'block' }),
    [board]: '# Board\n\n- 2026-12-02 16:17 | lead | add | D4 | code run: b.md\n- 2026-12-02 16:17 | lead | run | D4 | model opencode-go/kimi; kind code; brief b.md; output o.md; files none; tokens 9\n',
  })
  expect((await $.tool.call(BASH('git commit -m "x"'))).deny).toContain('accept, fix or redo the delegated job D4 first')
  expect((await $.tool.call(BASH('bash lean-gate delegate run b.md o.md code'))).deny).toContain('D4')
  expect((await $.tool.call(BASH('git status'))).deny).toBeUndefined()
  expect((await $.tool.call(BASH('lean-gate board verdict D4 accepted'))).deny).toBeUndefined()
  w.files[board] += '- 2026-12-02 16:30 | lead | verdict | D4 | accepted\n'
  expect((await $.tool.call(BASH('git commit -m "x"'))).deny).toBeUndefined()
  // A verdict line with another word does not close the card.
  w.files[board] += '- 2026-12-02 16:31 | lead | run | D5 | model m; kind read\n- 2026-12-02 16:32 | lead | verdict | D5 | maybe\n'
  expect((await $.tool.call(BASH('git commit -m "x"'))).deny).toContain('D5')
})

test('verdict-before-next: a run card older than 24 h no longer holds a commit; it is noted', async ($, on) => {
  const w = world(on, config({ mode: 'block' }))
  const board = 'C:/proj/docs/BOARD.md'
  w.files[board] = '# Board\n\n- 2023-11-10 09:00 | lead | run | D1 | model m; kind code; brief b.md; output o.md; files none; tokens 9\n'

  expect((await $.tool.call(BASH('git commit -m "x"'))).deny).toBeUndefined()
  expect((await $.tool.call(BASH('lean-gate delegate run b.md o.md code'))).deny).toBeUndefined()
  // The commit and the run both met D1, and it is logged once a session.
  expect(lines(w.files).filter(l => l.includes('\tverdict-before-next\twarn\t') && l.includes('D1')).length).toBe(1)

  w.files[board] += '- 2023-11-14 20:00 | lead | run | D2 | model m; kind code; brief b.md; output o.md; files none; tokens 9\n'
  const deny = (await $.tool.call(BASH('git commit -m "x"'))).deny
  expect(deny).toContain('D2')
  expect(deny).not.toContain('D1')
})

test('read-cache and repeat-to-script: warnings on the lead calls (D29, D37)', async ($, on) => {
  const w = world(on, config({ mode: 'warn' }))
  const hits = (rule: string) => lines(w.files).filter(l => l.split('\t')[2] === rule).length
  w.files['C:/proj/a.md'] = 'one'
  await $.tool.call({ tool: 'Read', file_path: 'C:\\proj\\a.md' })
  await $.tool.call({ tool: 'Read', file_path: 'C:/proj/a.md', offset: 5 })
  await settle()
  expect(hits('read-cache')).toBe(0)
  await $.tool.call({ tool: 'Read', file_path: 'C:/proj/a.md' })
  await settle()
  expect(hits('read-cache')).toBe(1)
  // A changed file is a new read.
  w.files['C:/proj/a.md'] = 'two'
  await $.tool.call({ tool: 'Read', file_path: 'C:/proj/a.md' })
  await settle()
  expect(hits('read-cache')).toBe(1)

  for (let i = 0; i < 2; i++) await $.tool.call(BASH('cd x && npm run build'))
  await settle()
  expect(hits('repeat-to-script')).toBe(0)
  await $.tool.call(BASH('cd  x &&  npm run build'))
  await $.tool.call(BASH('cd x && npm run build'))
  await settle()
  expect(hits('repeat-to-script')).toBe(1)
})

test('text pack: symbols, phrases and copy-needs-source on writes; the reply is flagged at turn end (D59, D60)', async ($, on) => {
  const w = world(on, config({ mode: 'block', rules: { 'no-typographic-symbols': 'block', 'no-ai-phrases': 'block', 'copy-needs-source': 'block' } }))
  w.files['C:/RULES.md'] = '- delve into [phrase: en]'
  const NL = String.fromCharCode(10)
  const arrow = String.fromCodePoint(0x2192)
  // Code files are never checked; prose files, commits and gh posts are.
  expect((await $.tool.call({ tool: 'Write', file_path: 'C:/proj/src/a.ts', content: `// a ${arrow} b` })).deny).toBeUndefined()
  expect((await $.tool.call({ tool: 'Write', file_path: 'C:/proj/notes.md', content: `a ${arrow} b` })).deny).toContain('arrows')
  expect((await $.tool.call({ tool: 'Write', file_path: 'C:/proj/notes.md', content: `see \`${arrow}\`` })).deny).toBeUndefined()
  expect((await $.tool.call(BASH(`git commit -m "fix ${arrow} thing"`))).deny).toContain('arrows')
  expect((await $.tool.call(BASH('gh pr create --title "x" --body "We delve into it"'))).deny).toContain('delve into')
  expect((await $.tool.call(BASH('echo "We delve into it"'))).deny).toBeUndefined()

  // A readme waits for a source; a Grep counts as one.
  expect((await $.tool.call({ tool: 'Write', file_path: 'C:/proj/README.md', content: 'Plain text.' })).deny).toContain('user-facing text starts from a source')
  await $.tool.call({ tool: 'Read', file_path: 'C:/proj/README.md' })
  expect((await $.tool.call({ tool: 'Write', file_path: 'C:/proj/README.md', content: 'Plain text.' })).deny).toContain('user-facing text starts from a source')
  await $.tool.call({ tool: 'Grep', pattern: 'feature' })
  expect((await $.tool.call({ tool: 'Write', file_path: 'C:/proj/README.md', content: 'Plain text.' })).deny).toBeUndefined()

  // The final reply: open items and a symbol are flagged for the next prompt. "It works" alone is not (4.0 D12: words never count).
  const PENDING = 'C:/home/.claude/lean-gate/pending/sess-1.txt'
  await $.turn.complete({ ...DONE, answer: ['Done, it works.', '', '## Next steps', '- push it', '', `Size ${arrow} small.`].join(NL) })
  await settle()
  expect(w.files[PENDING]).toContain('no-open-items')
  expect(w.files[PENDING]).not.toContain('no-unverified-claims')
  expect(w.files[PENDING]).toContain('no-typographic-symbols: the last reply has arrows')
  // D13: the owner gets one toast for every reminder of the turn.
  expect(w.toasts.filter(t => t.startsWith('lean-gate: 2 reminders for Claude: ')).length).toBe(1)
  delete w.files[PENDING]

  // 4.0 D12, D21: a subagent's result with nothing checking it after is flagged, whatever the reply says; a read after it clears it.
  await $.tool.call({ ...AGENT, model: 'sonnet', effort: 'medium' } as never)
  await $.turn.complete({ ...DONE, turnId: 't1b', answer: 'Here is what the agent found.' })
  await settle()
  expect(w.files[PENDING]).toContain('no-unverified-claims: a subagent or delegated run reported back this turn')
  delete w.files[PENDING]
  await $.tool.call({ ...AGENT, model: 'sonnet', effort: 'medium' } as never)
  await $.tool.call({ tool: 'Read', file_path: 'C:/proj/src/a.ts' })
  await $.turn.complete({ ...DONE, turnId: 't1c', answer: 'Checked: it works.' })
  await settle()
  expect(w.files[PENDING] ?? '').not.toContain('no-unverified-claims')

  // A test this turn backs the claim; a reply that asks passes the open-items rule.
  await $.tool.call(BASH('npm test | tail -5'))
  await $.turn.complete({ ...DONE, turnId: 't2', answer: ['It works.', '', 'Next steps:', '- push', '', 'Push it now?'].join(NL) })
  await settle()
  expect(w.files[PENDING]).toBeUndefined()
})

test('insecure-code, lockfile-with-manifest and fast-checks-before-done (D42, D43, D44)', async ($, on) => {
  const w = world(on, config({ mode: 'block', rules: { 'insecure-code': 'block', 'lockfile-with-manifest': 'block', 'lean-gate-first': 'off', 'ponytail-active': 'off', 'wp-skills-for-wp-code': 'off', 'phpcs-before-done': 'off', 'state-file-fresh': 'off', 'tests-before-done': 'off' } }))
  w.dirs['C:/proj'] = ['.git']
  // Request input into SQL with no prepare is refused; the prepared line passes.
  expect((await $.tool.call({ tool: 'Write', file_path: 'C:/proj/a.php', content: '<?php $wpdb->get_results( "SELECT * FROM t WHERE id = " . $_GET["id"] );' })).deny).toContain('SQL with request input and no prepare')
  expect((await $.tool.call({ tool: 'Write', file_path: 'C:/proj/a.php', content: '<?php $wpdb->get_results( $wpdb->prepare( "SELECT * FROM t WHERE id = %d", $_GET["id"] ) );' })).deny).toBeUndefined()

  // A manifest staged without the lockfile its folder has is refused; staged together it passes.
  w.repos['C:/proj'] = { ...clean('aaaaaaa1'), staged: ['package.json'] }
  w.files['C:/proj/package-lock.json'] = '{}'
  expect((await $.tool.call(BASH('git commit -m "Add the date helper"'))).deny).toContain('package.json is staged without its lockfile')
  w.repos['C:/proj'] = { ...clean('aaaaaaa1'), staged: ['package.json', 'package-lock.json'] }
  expect((await $.tool.call(BASH('git commit -m "Add the date helper"'))).deny).toBeUndefined()

  // Code edited and no lint or syntax check this turn: flagged once at turn end; a check clears it.
  const PENDING = 'C:/home/.claude/lean-gate/pending/sess-1.txt'
  await $.turn.complete({ ...DONE })
  await settle()
  expect(w.files[PENDING]).toContain('fast-checks-before-done')
  delete w.files[PENDING]
  await $.tool.call({ tool: 'Edit', file_path: 'C:/proj/a.php', old_string: 'a', new_string: 'b' })
  await $.tool.call(BASH('php -l a.php'))
  await $.turn.complete({ ...DONE, turnId: 't2' })
  await settle()
  expect(w.files[PENDING] ?? '').not.toContain('fast-checks-before-done')
})

test('the workflow text follows the folder: a folder_workflows entry for one folder never reaches another', async ($, on) => {
  const w = world(on, config({ mode: 'warn', workflow: 'plain', folder_workflows: [{ path: 'C:/hub', workflow: 'hub cards' }] }))
  on('prompt.compose', () => ({ sections: [] }))
  const text = async () => {
    const r = await $.prompt.compose({ model: 'opus', promptModel: 'opus', surfaces: ['terminal'], tools: [], outputStyle: null, traits: [] })
    const block = r.sections.filter(s => s.id.startsWith('lean-gate'))
    // One lean-gate block (B6), with the workflow line in it.
    expect(block.map(s => s.id)).toEqual(['lean-gate'])
    return block[0]?.text.split('\n').find(l => l.startsWith('Workflow'))
  }
  w.cwd = 'C:/hub/engine'
  expect(await text()).toBe('Workflow for this project: hub cards')
  w.cwd = 'C:/proj'
  expect(await text()).toBe('Workflow for this project: plain')
})

test('a surface that attaches after session start gets the panel, and the band follows the session to another folder', async ($, on) => {
  const w = world(on, config({ mode: 'warn', panel: true, panel_start: 'compact' }))
  const opened: string[] = []
  // No surface yet: an open keeps the pane open but undrawn, as the engine does before the desktop app attaches.
  let pane: 'none' | 'waiting' | 'placed' = 'none'
  on('ui.open', (_, e) => {
    opened.push(e.id)
    pane = pane === 'none' ? 'waiting' : 'placed'
    return { value: pane === 'placed' ? { isPlaced: true as const } : { isPlaced: false as const, reason: 'no surface' } }
  })
  on('ui.panes', () => ({ value: pane === 'none' ? [] : [{ id: 'lean-gate', title: 'lean-gate', isShown: pane === 'placed', isFocused: false, isPlaced: pane === 'placed' }] }))
  on('session.attach', (_, e) => ({ clientId: e.clientId }))
  await $.session.start({ cwd: 'C:/proj', surface: 'terminal', isInteractive: true })
  await settle()
  opened.length = 0
  await $.session.attach({ surface: 'desktop', clientId: 'desktop:default' })
  await settle()
  expect(opened).toEqual(['lean-gate'])
  // The person closed it: switching back to the session does not open it again.
  pane = 'none'
  opened.length = 0
  await $.session.attach({ surface: 'desktop', clientId: 'desktop:default' })
  await settle()
  expect(opened).toEqual([])

  // The person switches to this session after it moved to another folder: the facts are read there, and tests that passed in the
  // old folder no longer count.
  const PILL = { plugin: 'lean-gate', component: 'AbovePrompt', surface: 'terminal', props: { hasSurvey: false, isWorking: false, maxRows: 30, bodyColumns: 110, scroll: { offset: 0, bodyRows: 20 }, view: {} } } as const
  await $.tool.call(BASH('bun test'))
  await settle()
  const before = await $.ui.mount(PILL)
  expect(await before.find({ type: 'Text', text: 'tests pass' })).toBeDefined()
  await before.unmount()
  w.cwd = 'C:/other'
  w.shells.length = 0
  await $.session.attach({ surface: 'desktop', clientId: 'desktop:default' })
  await settle()
  expect(w.shells.join('|')).toContain('lean-gate memory index')
  const after = await $.ui.mount(PILL)
  expect(await after.find({ type: 'Text', text: 'tests none' })).toBeDefined()
  await after.unmount()
})

test('D22: a warning for the same case is logged once per session; a new case logs again', async ($, on) => {
  const w = world(on, config({ mode: 'warn', person: 'nick', trackers: [TRACKER] }))
  const edit = (file: string) => $.tool.call({ tool: 'Edit', file_path: `C:/proj/${file}`, old_string: 'a', new_string: 'b' } as never)
  await edit('a.php')
  await edit('a.php')
  await edit('a.php')
  expect(lines(w.files).filter(l => l.includes('\ttracker-card-first\t')).length).toBe(1)
  await edit('b.php')
  expect(lines(w.files).filter(l => l.includes('\ttracker-card-first\t')).length).toBe(2)
})

test('B3 and B4: a missing mode shows on the pill; a subfolder of a registered project registers on its own, the parent stays', async ($, on) => {
  const w = world(on, config({ mode: 'warn', panel: true, modes: {}, folder_modes: [{ path: 'C:/proj', mode: 'Nope' }] }))
  const pill = await $.ui.mount({ plugin: 'lean-gate', component: 'AbovePrompt', surface: 'terminal', props: { hasSurvey: false, isWorking: false, maxRows: 30, bodyColumns: 110, scroll: { offset: 0, bodyRows: 20 }, view: {} } })
  expect(await pill.find({ type: 'Text', text: /^mode problem: mode Nope/ })).toBeDefined()
  await pill.unmount()

  const REG = `${CLAUDE}/lean-projects.json`
  w.files[REG] = JSON.stringify([{ name: 'proj', path: 'C:/proj', aliases: [] }])
  w.cwd = 'C:/proj/sub'
  w.dirs['C:/proj/sub'] = ['AGENTS.md']
  // No lean-gate CLI on the PATH: the button writes the registry itself.
  w.shellOut = () => {
    throw new Error('lean-gate not found')
  }
  await $.session.start({ cwd: 'C:/proj/sub', surface: 'terminal', isInteractive: true })
  await settle()
  const ui = tabbed(await $.ui.mount({ ...BAND, surface: 'terminal' }))
  await ui.press({ key: 'details' })
  expect(await ui.find({ type: 'Text', text: 'inside proj: this folder is not registered on its own' })).toBeDefined()
  expect(await ui.find({ key: 'proj-remove' })).toBeUndefined()
  await ui.press({ key: 'proj-add' })
  const paths = (JSON.parse(w.files[REG] ?? '[]') as { path: string }[]).map(p => p.path)
  expect(paths).toEqual(['C:/proj', 'C:/proj/sub'])
  await ui.unmount()
})
