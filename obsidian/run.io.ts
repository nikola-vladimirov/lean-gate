// Tests of run.ts: they start real processes and a real server on this PC. `claude plugin test .` lets a test file import nothing but
// its own files, so these run under plain node instead (`npm test` in obsidian/, through io-check.mjs). Not a *.test.ts on purpose.
import assert from 'node:assert/strict'
import { createServer, type Server } from 'node:http'
import test from 'node:test'

import { isFile, probe, readHead, run, shown } from './run'

// The command is node, found on the PATH. The tests run in obsidian/, where npm starts them.
const node = (script: string) => ({ file: 'node', args: ['-e', script] })
const here = process.cwd().replace(/\\/g, '/')

test('run gives what the command printed; a no from the command is not a failure to run it', async () => {
  const ok = await run(node('console.log("hi"); console.error("careful")'), here, 20000)
  assert.deepEqual({ ok: ok.ok, out: ok.out, err: ok.err, problem: ok.problem }, { ok: true, out: 'hi\n', err: 'careful\n', problem: undefined })
  const no = await run(node('console.error("lean-gate: no such job"); process.exit(3)'), here, 20000)
  assert.deepEqual({ ok: no.ok, err: no.err, problem: no.problem }, { ok: false, err: 'lean-gate: no such job\n', problem: undefined })
  assert.equal(shown(no), 'lean-gate: no such job')
  assert.equal(shown(ok), 'hi\ncareful')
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
