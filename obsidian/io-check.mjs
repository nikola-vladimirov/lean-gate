// `npm test`: runs the *.io.ts tests under plain node. run.io.ts starts real processes and a server on this PC, chat.io.ts starts a
// chat agent of its own and the real ones (one short turn each), tools.io.ts tries the chat's tool server, and pay.io.ts which pool pays
// for a chat; settings.io.ts tries the settings writes, data-disk.io.ts the plugin's own file, and request.io.ts lean-gate requests in a chat. A test file of `claude plugin test .` is not allowed to import what they need, so they are bundled here and each runs in a
// child node. All of them run (one that is not written yet is said and skipped), and the exit code is 1 when any one failed.
import { spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import esbuild from 'esbuild'

// pay.io.ts drives a chat page and the host, which import Obsidian's names; only a window that opens is used in the test.
const obsidian = {
  name: 'obsidian',
  setup(build) {
    build.onResolve({ filter: /^obsidian$/ }, () => ({ path: 'obsidian', namespace: 'stub' }))
    build.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({ contents: ['FileSystemAdapter', 'ItemView', 'MarkdownView', 'Menu', 'Notice', 'TFile'].map(n => `export class ${n} {}\n`).join('') + 'export class Modal { open() { globalThis.lgWindow = this } }\nexport const setIcon = () => undefined' }))
  },
}

let failed = false
for (const file of ['settings.io.ts', 'data-disk.io.ts', 'run.io.ts', 'chat.io.ts', 'tools.io.ts', 'pay.io.ts', 'request.io.ts']) {
  if (!existsSync(file)) {
    console.log(`\n# ${file}: not there yet, skipped`)
    continue
  }
  console.log(`\n# ${file}`)
  const out = await esbuild.build({ entryPoints: [file], bundle: true, platform: 'node', format: 'esm', write: false, logLevel: 'error', loader: { '.md': 'text' }, plugins: [obsidian] })
  // security-ok: node, with the bundle on its standard input; nothing here comes from outside
  const child = spawnSync(process.execPath, ['--input-type=module', '-'], { input: out.outputFiles[0]?.text ?? '', stdio: ['pipe', 'inherit', 'inherit'] })
  if (child.status !== 0) failed = true
}
console.log(failed ? '\nio-check: FAILED' : '\nio-check: all io tests passed')
process.exitCode = failed ? 1 : 0
