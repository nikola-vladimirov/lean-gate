// `npm test`: runs run.io.ts, the tests of run.ts, under plain node. They start real processes and a server on this PC, which a
// test file of `claude plugin test .` is not allowed to import, so they are bundled here and run in a child node.
import { spawnSync } from 'node:child_process'
import esbuild from 'esbuild'

const out = await esbuild.build({ entryPoints: ['run.io.ts'], bundle: true, platform: 'node', format: 'esm', write: false, logLevel: 'error' })
// security-ok: node, with the bundle on its standard input; nothing here comes from outside
const child = spawnSync(process.execPath, ['--input-type=module', '-'], { input: out.outputFiles[0]?.text ?? '', stdio: ['pipe', 'inherit', 'inherit'] })
process.exitCode = child.status ?? 1
