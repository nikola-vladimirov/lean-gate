// `npm test`: runs the *.io.ts tests under plain node. run.io.ts starts real processes and a server on this PC, chat.io.ts starts a
// chat agent of its own and the real ones (one short turn each), and tools.io.ts tries the chat's tool server, which a test file of
// `claude plugin test .` is not allowed to import, so they are bundled here and each runs in a child node. All of them run (one that is
// not written yet is said and skipped), and the exit code is 1 when any one failed.
import { spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import esbuild from 'esbuild'

let failed = false
for (const file of ['run.io.ts', 'chat.io.ts', 'tools.io.ts']) {
  if (!existsSync(file)) {
    console.log(`\n# ${file}: not there yet, skipped`)
    continue
  }
  console.log(`\n# ${file}`)
  const out = await esbuild.build({ entryPoints: [file], bundle: true, platform: 'node', format: 'esm', write: false, logLevel: 'error' })
  // security-ok: node, with the bundle on its standard input; nothing here comes from outside
  const child = spawnSync(process.execPath, ['--input-type=module', '-'], { input: out.outputFiles[0]?.text ?? '', stdio: ['pipe', 'inherit', 'inherit'] })
  if (child.status !== 0) failed = true
}
console.log(failed ? '\nio-check: FAILED' : '\nio-check: all io tests passed')
process.exitCode = failed ? 1 : 0
