// Tests of run.ts: they start real processes and a real server on this PC. `claude plugin test .` lets a test file import nothing but
// its own files, so these run under plain node instead (`npm test` in obsidian/, through io-check.mjs). Not a *.test.ts on purpose.
/* eslint-disable security/detect-non-literal-fs-filename -- the Health tests write and read only inside the scratch folder they make */
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { createServer, type Server } from 'node:http'
import { homedir, tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import test from 'node:test'

import { LIST_HEALTH, fixShown, healthFixArgs, launchFor, resolveWhere, slash } from './lean'
import { parseHealth, type HealthReport } from './parse'
import { isFile, probe, readHead, run, shown } from './run'

// The command is node, found on the PATH. The tests run in obsidian/, where npm starts them.
const node = (script: string) => ({ file: 'node', args: ['-e', script] })
const here = process.cwd().replace(/\\/g, '/')

test('run gives what the command printed, and its exit code; a no from the command is not a failure to run it', async () => {
  const ok = await run(node('console.log("hi"); console.error("careful")'), here, 20000)
  assert.deepEqual({ ok: ok.ok, code: ok.code, out: ok.out, err: ok.err, problem: ok.problem }, { ok: true, code: 0, out: 'hi\n', err: 'careful\n', problem: undefined })
  const no = await run(node('console.error("lean-gate: no such job"); process.exit(3)'), here, 20000)
  assert.deepEqual({ ok: no.ok, code: no.code, err: no.err, problem: no.problem }, { ok: false, code: 3, err: 'lean-gate: no such job\n', problem: undefined })
  assert.equal(shown(no), 'lean-gate: no such job')
  assert.equal(shown(ok), 'hi\ncareful')
})

test('run tells what it starts not to look for programs in the folder it works in', { skip: process.platform !== 'win32' && 'Windows only' }, async () => {
  const before = process.env.NoDefaultCurrentDirectoryInExePath
  delete process.env.NoDefaultCurrentDirectoryInExePath
  try {
    assert.equal((await run(node('console.log(process.env.NoDefaultCurrentDirectoryInExePath)'), here, 20000)).out, '1\n')
  } finally {
    if (before !== undefined) process.env.NoDefaultCurrentDirectoryInExePath = before
  }
})

test('run starts the command in the folder it is given and with nothing to type into it', async () => {
  const cwd = await run(node('console.log(process.cwd())'), here, 20000)
  assert.equal(cwd.out.trim().replace(/\\/g, '/').toLowerCase(), here.toLowerCase())
  // A command that waits for input ends when its input does, and does not hang until the timeout.
  const stdin = await run(node('process.stdin.resume(); process.stdin.on("end", () => console.log("input closed"))'), here, 20000)
  assert.equal(stdin.out, 'input closed\n')
})

test('run says in a sentence when the program is missing, takes too long or prints too much', async () => {
  const missing = await run({ file: 'lean-gate-no-such-program', args: [] }, here, 20000)
  assert.equal(missing.ok, false)
  assert.match(missing.problem ?? '', /was not found/)
  const slow = await run(node('setTimeout(() => {}, 60000)'), here, 400)
  assert.equal(slow.ok, false)
  assert.match(slow.problem ?? '', /took longer than 0 seconds/)
  const loud = await run(node('process.stdout.write("x".repeat(2 * 1024 * 1024))'), here, 20000)
  assert.equal(loud.ok, false)
  assert.match(loud.problem ?? '', /more than 1 MB/)
  // A command that did not end on its own has no exit code to read.
  assert.deepEqual([missing.code, slow.code, loud.code], [undefined, undefined, undefined])
  assert.match(shown(missing), /was not found/)
  assert.equal(shown({ ok: false, out: '', err: '' }), 'It stopped without saying why.')
  assert.equal(shown({ ok: true, out: '', err: '' }), 'Done.')
  assert.equal(shown({ ok: true, out: 'y'.repeat(2000), err: '' }).length, 1500)
})

test('isFile is true for a file and not for a folder or a missing path; readHead reads only the start of a file', async () => {
  const manifest = `${here}/manifest.json`
  assert.equal(isFile(manifest), true)
  assert.equal(isFile(here), false)
  assert.equal(isFile(`${here}/no-such-file`), false)
  assert.equal(await readHead(manifest, 5), '{\n  "')
  assert.equal((await readHead(manifest, 64)).length, 64)
  await assert.rejects(readHead(`${here}/no-such-file`, 8), /ENOENT/)
})

// A server on this PC that answers every request with `status` after `delayMs`. unref, so a test that fails never keeps this
// process alive.
function serve(status: number, delayMs = 0): Promise<{ server: Server; url: string }> {
  return new Promise(resolve => {
    const server = createServer((_req, res) => {
      setTimeout(() => {
        res.statusCode = status
        res.end('answer')
      }, delayMs).unref()
    })
    server.listen(0, '127.0.0.1', () => {
      server.unref()
      const address = server.address()
      resolve({ server, url: `http://127.0.0.1:${typeof address === 'object' && address !== null ? address.port : 0}/v1/models` })
    })
  })
}

test('probe says a server on this PC is up when it answers with anything, and not when it stays silent', async () => {
  const refused = await serve(401)
  const fine = await serve(200)
  const slow = await serve(200, 1500)
  try {
    assert.equal(await probe(refused.url, 3000), 401)
    assert.equal(await probe(fine.url, 3000), 200)
    assert.equal(await probe(slow.url, 200), undefined)
  } finally {
    for (const { server } of [refused, fine, slow]) server.close()
  }
})

test('probe never asks an address that is not on this PC, and says nothing for a port nobody listens on', async () => {
  const gone = await serve(200)
  gone.server.close()
  // Nothing listens there any more.
  assert.equal(await probe(gone.url, 1000), undefined)
  // An address that is not on this PC is not asked at all, so each of these answers at once.
  for (const url of ['http://example.com/', 'http://localhost.example.com:1/', 'http://127.0.0.1@example.com/', 'not a url']) {
    assert.equal(await probe(url, 1000), undefined)
  }
})

// ---- Health: the real bin/lean-gate of this repository, against a scratch Claude home. HOME, USERPROFILE and CLAUDE_CONFIG_DIR name a
// folder this test makes, so the real one is never read or written; the one `health fix` here is for a Fix that is the owner's, which
// only prints. Each test proves the scratch home is the one lean-gate reads (readsScratch) before it asks for anything more.

const where = resolveWhere({ leanGate: slash(resolve(here, '..', 'bin', 'lean-gate')), bash: '' }, { platform: process.platform, env: process.env, home: homedir(), isFile })
if ('problem' in where) throw new Error(where.problem)
const lean = (args: string[], cwd: string) => run(launchFor(where.where, args), cwd, 120_000)

test('Git Bash gets every argument as it is, and runs nothing in it', { skip: process.platform !== 'win32' && 'Git Bash on Windows only' }, async () => {
  const root = mkdtempSync(join(tmpdir(), 'lean-gate-args-'))
  try {
    // the script lies in a folder with a quote in its name, and the folder it runs in holds files a pattern would match
    const home = join(root, "O'Neil")
    const work = join(root, 'work')
    mkdirSync(home)
    mkdirSync(work)
    writeFileSync(join(home, 'args.sh'), 'printf \'%s\\0\' "$@"\n')
    for (const f of ['a.md', 'b.md']) writeFileSync(join(work, f), 'from a file')
    const args = [
      "C:/Users/O'Neil/x", "it's", 'say "hi"', '"', "'", '*.md', '*', '?.md', '[ab].md', '{a,b}', '@a.md', '~', '~/x', 'C:\\dir\\', 'two words\\', 'x\\"y', '\\\\server\\share', 'a\\\\\\b', '\\\\"', '',
      'line one\nline two', '100%', '%PATH%', '$HOME', '${HOME}', '$(touch ran)', '`touch ran`', '; touch ran', '& touch ran', '| touch ran', '> ran', '!!', '#x', '--reason=a b', 'Дневник é 日本', ' ',
    ]
    // Git's own bash.exe starts the other one, which the owner may have named in the settings
    for (const bash of [where.where.bash, where.where.bash.replace('/Git/bin/', '/Git/usr/bin/')]) {
      const r = await run(launchFor({ script: slash(join(home, 'args.sh')), bash }, args), work, 20_000)
      assert.equal(r.err, '')
      assert.deepEqual(r.out.split('\0').slice(0, -1), args)
    }
    assert.deepEqual(readdirSync(work), ['a.md', 'b.md'])
    // the limits hold for it too, with the words they had
    writeFileSync(join(home, 'slow.sh'), 'echo begun; sleep 4; touch late\n')
    const begun = Date.now()
    const slow = await run(launchFor({ script: slash(join(home, 'slow.sh')), bash: where.where.bash }, []), work, 1500)
    assert.deepEqual({ ok: slow.ok, code: slow.code, out: slow.out, problem: slow.problem }, { ok: false, code: undefined, out: 'begun\n', problem: 'It took longer than 2 seconds and was stopped.' })
    assert.ok(Date.now() - begun < 10_000)
    // and stopped means the script itself, not only the bash.exe that starts it
    await new Promise(done => setTimeout(done, 5000))
    assert.equal(existsSync(join(work, 'late')), false)
    writeFileSync(join(home, 'loud.sh'), 'head -c 2000000 /dev/zero | tr "\\0" x; sleep 30\n')
    const loud = await run(launchFor({ script: slash(join(home, 'loud.sh')), bash: where.where.bash }, []), work, 20_000)
    assert.deepEqual({ ok: loud.ok, code: loud.code, size: loud.out.length, problem: loud.problem }, { ok: false, code: undefined, size: 1024 * 1024, problem: 'It printed more than 1 MB, so it was stopped.' })
    const no = await run(launchFor({ script: 'gone.sh', bash: where.where.bash }, []), work, 20_000)
    assert.deepEqual({ ok: no.ok, code: no.code, problem: no.problem }, { ok: false, code: 127, problem: undefined })
  } finally {
    // a stopped script's own children can hold the folder a moment longer
    rmSync(root, { recursive: true, force: true, maxRetries: 20, retryDelay: 200 })
  }
})

// The day n days ago, as the record of the WordPress standards writes it (local calendar days).
function day(ago: number): string {
  const d = new Date()
  d.setDate(d.getDate() - ago)
  const p = (n: number): string => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

// Runs fn with these environment variables set, which the commands it starts inherit, and puts the old values back.
async function withEnv(vars: Record<string, string>, fn: () => Promise<void>): Promise<void> {
  const before = { ...process.env }
  Object.assign(process.env, vars)
  try {
    await fn()
  } finally {
    for (const name of Object.keys(vars)) Reflect.deleteProperty(process.env, name)
    Object.assign(process.env, before)
  }
}

// A fake home with one issue the P7 selftest knows (a WordPress skill folder in the skills folder: `skills-everywhere`), and a
// record of the WordPress standards that was updated `age` days ago. fn runs with the variables set for the commands it starts.
async function inScratchHome(age: number, fn: (s: { root: string; home: string }) => Promise<void>): Promise<void> {
  const root = slash(mkdtempSync(join(tmpdir(), 'lean-gate-health-')))
  const home = `${root}/home`
  try {
    mkdirSync(`${home}/.claude/skills/wp-rest-api`, { recursive: true })
    writeFileSync(`${home}/.claude/skills/wp-rest-api/SKILL.md`, 'skill\n')
    writeFileSync(`${root}/standards.json`, `${JSON.stringify({ updated: day(age), tools: {} })}\n`)
    await withEnv({ HOME: home, USERPROFILE: home, CLAUDE_CONFIG_DIR: `${home}/.claude`, LEAN_WP_STANDARDS: `${root}/standards.json` }, () => fn({ root, home }))
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
}
// Whether lean-gate read the scratch Claude folder and not the real one: the Fix it names for the skill folder parks it under the
// scratch home, which only CLAUDE_CONFIG_DIR can have told it.
const readsScratch = (report: HealthReport | undefined, home: string): boolean =>
  report?.findings.some(f => f.id === 'skills-everywhere' && f.fix.kind === 'run' && f.fix.does.toLowerCase().includes(`${home.toLowerCase()}/.claude/skills-off/`)) === true

test('health --json from the real lean-gate is read by the plugin: its ids, its Fix, and the arguments each id gets', async () => {
  await inScratchHome(0, async ({ root, home }) => {
    const r = await lean(LIST_HEALTH, root)
    assert.equal(r.ok, true, shown(r))
    assert.equal(r.code, 0)
    const report = parseHealth(r.out)
    assert.ok(report !== undefined, `not read: ${shown(r)}`)
    assert.ok(readsScratch(report, home), `lean-gate is not reading the scratch home ${home}: ${shown(r)}`)
    // One issue in the home, a fresh record of the standards: one finding.
    assert.deepEqual(report.findings.map(f => f.id), ['skills-everywhere'])
    assert.equal(report.skipped, 0)
    const [found] = report.findings
    assert.match(found?.title ?? '', /^1 WordPress skill is listed at the start of every session/)
    assert.equal(found?.fix.kind, 'run')
    assert.match(found?.fix.kind === 'run' ? found.fix.does : '', /^Parks them in .*skills-off\//)
    assert.deepEqual(healthFixArgs(found?.id ?? ''), ['health', 'fix', 'skills-everywhere'])
    // The listing changed nothing.
    assert.equal(existsSync(`${home}/.claude/skills/wp-rest-api/SKILL.md`), true)
    assert.deepEqual(readdirSync(`${home}/.claude`), ['skills'])
  })
})

test('health fix of the WordPress standards finding is the owner\'s: exit 3 with the command to run in a terminal, and nothing changes', async () => {
  await inScratchHome(40, async ({ root, home }) => {
    const listed = await lean(LIST_HEALTH, root)
    const report = parseHealth(listed.out)
    assert.ok(readsScratch(report, home), `lean-gate is not reading the scratch home ${home}: ${shown(listed)}`)
    const stale = report?.findings.find(f => f.id === 'wp-standards-stale')
    assert.equal(stale?.title, 'WordPress standards last updated 40 days ago')
    assert.equal(stale?.fix.kind === 'owner' ? stale.fix.command : '', 'lean-gate standards update')

    const fix = await lean(healthFixArgs('wp-standards-stale'), root)
    assert.deepEqual({ ok: fix.ok, code: fix.code, problem: fix.problem }, { ok: false, code: 3, problem: undefined })
    assert.deepEqual(fixShown(fix), { how: 'yours', headline: 'Not run. Run this yourself in a terminal:', command: 'lean-gate standards update' })
    assert.match(shown(fix), /^Not run: WordPress standards last updated 40 days ago\nThis one is yours to run, because .*:\n {2}lean-gate standards update$/)
    // Nothing was run: the skill folder is where it was, and lean-gate made no backup, parked set or lock in the Claude folder.
    assert.equal(existsSync(`${home}/.claude/skills/wp-rest-api/SKILL.md`), true)
    assert.deepEqual(readdirSync(`${home}/.claude`), ['skills'])
  })
})

test('health fix of an id that is not listed any more (the list is old) exits 2 and says so', async () => {
  await inScratchHome(0, async ({ root, home }) => {
    assert.ok(readsScratch(parseHealth((await lean(LIST_HEALTH, root)).out), home), `lean-gate is not reading the scratch home ${home}`)
    const gone = await lean(healthFixArgs('no-such-finding'), root)
    assert.deepEqual({ ok: gone.ok, code: gone.code }, { ok: false, code: 2 })
    assert.match(gone.err, /^lean-gate health: no finding named "no-such-finding" right now\. Findings: skills-everywhere/)
    assert.equal(fixShown(gone).how, 'unknown')
    assert.equal(existsSync(`${home}/.claude/skills/wp-rest-api/SKILL.md`), true)
    assert.deepEqual(readdirSync(`${home}/.claude`), ['skills'])
  })
})

// bin/lean-gate with no node on the PATH "fails open": exit 0, nothing on stdout, a note on stderr. Nothing of lean-gate runs, so it is
// the listing that is asked. Git Bash is the only bash the plugin starts on Windows; elsewhere a PATH without node has no coreutils either.
test('with no node on the PATH lean-gate exits 0 with only a note: no list is read from it, and it does not read as a Fix that was done', { skip: process.platform !== 'win32' && 'Git Bash on Windows only' }, async () => {
  await withEnv({ PATH: `${process.env.SystemRoot ?? 'C:\\Windows'}\\System32` }, async () => {
    const r = await lean(LIST_HEALTH, here)
    assert.deepEqual({ ok: r.ok, code: r.code, out: r.out, problem: r.problem }, { ok: true, code: 0, out: '', problem: undefined })
    assert.match(r.err, /^lean-gate: node not found, lean-gate health --json skipped \(fail open\)/)
    assert.equal(parseHealth(r.out), undefined)
    assert.deepEqual(fixShown(r), { how: 'stopped', headline: 'The Fix printed nothing, so it did not run. It says:' })
  })
})
