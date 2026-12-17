// 4.0 P8: `lean-gate icm links|index|viz`, ported from bin/lib/icm.sh. Runs the vendored icm-architect scripts
// (standard-library Python 3) in isolated mode with the arguments as given.
import { spawnSync } from 'node:child_process'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const scripts = join(dirname(dirname(fileURLToPath(import.meta.url))), 'vendor', 'icm', 'skills', 'icm-architect', 'scripts')

const die = message => {
  console.error(`lean-gate: ${message}`)
  process.exit(1)
}

export async function runIcm(args) {
  const [what, ...rest] = args
  if (!['links', 'index', 'viz'].includes(what)) die('icm: links | index <folder> | viz [root]')
  const py = ['python3', 'python', 'py'].find(c => spawnSync(c, ['-c', 'import sys'], { stdio: 'ignore', shell: false, timeout: 30000 }).status === 0)
  if (py === undefined) die('icm: Python 3 is not installed')
  const run = spawnSync(py, ['-I', join(scripts, `${what}.py`), ...rest], { stdio: 'inherit', shell: false, timeout: 600000 })
  if (run.error) die(`icm: ${run.error.message}`)
  process.exitCode = run.status ?? 1
}
