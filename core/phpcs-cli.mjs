// 4.0 P8: `lean-gate phpcs [status|fix] [files]`, ported from bin/lib/phpcs.sh. PHP_CodeSniffer with the standard from
// .lean-gate.json here, then the owner's (`_lean/`, else lean-gate.json; default WordPress), on the files given or the PHP files changed since
// the last tag plus untracked ones. On Windows Composer's phpcs is a PHP script (and a .bat around it) that cannot start
// without a shell, so it runs as `php <script>`; a shell is never used. Exit code: phpcs's own (bash gave xargs' 123).
import { Buffer } from 'node:buffer'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { delimiter, join } from 'node:path'
import { homedir } from 'node:os'
import { spawnSync } from 'node:child_process'
import { claudeDir, credentialsFolderOf, notChecked } from './shell-helpers.mjs'
import { globalWithLean } from './vault-cli.mjs'

const INSTALL = 'composer require --dev wp-coding-standards/wpcs dealerdirect/phpcodesniffer-composer-installer'
const cwd = process.cwd()

const stat = p => {
  try {
    return statSync(p)
  } catch {
    return undefined
  }
}
export const isFile = p => stat(p)?.isFile() === true
const isDir = p => stat(p)?.isDirectory() === true

export function findExecutable(name, pathEnv) {
  const exts = process.platform === 'win32' ? (process.env.PATHEXT ?? '.COM;.EXE;.BAT;.CMD').split(';').map(e => e.toLowerCase()) : []
  for (const dir of pathEnv.split(delimiter).filter(Boolean)) {
    for (const candidate of [name, ...exts.map(e => `${name}${e}`)].map(n => join(dir, n))) if (isFile(candidate)) return candidate
  }
  return undefined
}

function spawn(command, args, pathEnv, capture) {
  try {
    return spawnSync(command, args, {
      cwd,
      env: { ...process.env, PATH: pathEnv },
      stdio: capture ? ['ignore', 'pipe', 'ignore'] : 'inherit',
      encoding: capture ? 'utf8' : undefined,
      shell: false,
      windowsHide: true,
      timeout: capture ? 30000 : 600000,
      maxBuffer: 64 * 1024 * 1024,
    })
  } catch (error) {
    return { error }
  }
}
const output = (command, args, pathEnv) => {
  const r = spawn(command, args, pathEnv, true)
  return r.error || r.status !== 0 ? undefined : (r.stdout ?? '')
}

// Laragon's newest PHP when php is not on the PATH, then Composer's global bin when phpcs is not.
export function searchPath() {
  let pathEnv = process.env.PATH ?? ''
  if (process.platform === 'win32' && findExecutable('php', pathEnv) === undefined) {
    const base = join(process.env.SystemDrive || 'C:', 'laragon', 'bin', 'php')
    let versions
    try {
      versions = readdirSync(base, { withFileTypes: true }).filter(e => e.isDirectory()).map(e => e.name)
    } catch {
      versions = []
    }
    const newest = versions.sort((a, b) => a.localeCompare(b, undefined, { numeric: true })).at(-1)
    if (newest !== undefined) pathEnv = `${join(base, newest)}${delimiter}${pathEnv}`
  }
  if (findExecutable('phpcs', pathEnv) !== undefined) return pathEnv
  const home = homedir()
  const bin = [process.env.COMPOSER_HOME, join(home, 'AppData', 'Roaming', 'Composer'), join(home, '.config', 'composer'), join(home, '.composer')]
    .filter(Boolean).map(b => join(b, 'vendor', 'bin')).find(isDir)
  return bin === undefined ? pathEnv : `${pathEnv}${delimiter}${bin}`
}

// How to start the tool: itself when native, else `php <script>` (a .bat or .cmd maps to the script beside it).
export function launcher(name, pathEnv) {
  const local = join(cwd, 'vendor', 'bin', name)
  const found = isFile(local) ? local : findExecutable(name, pathEnv)
  if (found === undefined) return undefined
  if (process.platform !== 'win32' || /\.(?:exe|com)$/i.test(found)) return { command: found, args: [] }
  const script = found.replace(/\.(?:bat|cmd)$/i, '')
  const php = findExecutable('php', pathEnv)
  return php !== undefined && isFile(script) ? { command: php, args: [script] } : undefined
}

// The project's own standard, else the owner's (`_lean/`, else lean-gate.json), else WordPress.
export function standard() {
  const named = file => {
    try {
      return /"phpcs_standard"\s*:\s*"([A-Za-z-]*)"/.exec(readFileSync(file, 'utf8').replace(/\n/g, ''))?.[1]
    } catch {
      return undefined
    }
  }
  return named(join(cwd, '.lean-gate.json')) || globalWithLean({ phpcs_standard: named(`${claudeDir()}/lean-gate.json`) }, cwd).phpcs_standard || 'WordPress'
}

function changedFiles(pathEnv) {
  // Names as they are on disk (a letter beyond ASCII comes quoted otherwise) and from this folder, also in a subfolder of the repo.
  const git = args => output('git', ['-c', 'core.quotepath=off', ...args], pathEnv)
  // The tag as a commit id: a cloned repo's tag named like an option must never reach git diff as one.
  const name = git(['describe', '--tags', '--abbrev=0'])?.trim().split(/\r?\n/)[0]
  const tag = name ? git(['rev-parse', '--verify', '-q', `refs/tags/${name}^{commit}`])?.trim() : undefined
  const diff = (tag ? git(['diff', '--name-only', '--relative', tag, '--', '*.php']) : undefined) ?? git(['diff', '--name-only', '--relative', 'HEAD', '--', '*.php']) ?? ''
  const untracked = git(['ls-files', '-o', '--exclude-standard', '--', '*.php']) ?? ''
  const files = new Set(`${diff}\n${untracked}`.split(/\r?\n/).filter(f => f !== '' && !/(^|\/)(vendor|node_modules)\//.test(f) && isFile(join(cwd, f))))
  return [...files].sort((a, b) => Buffer.from(a).compare(Buffer.from(b)))
}

export async function runPhpcs(args) {
  const rest = [...args]
  const action = rest[0] === 'status' || rest[0] === 'fix' ? rest.shift() : 'run'
  if (rest[0] === 'run' && action === 'run') rest.shift()
  const pathEnv = searchPath()
  const std = standard()
  if (action === 'status') {
    const tool = launcher('phpcs', pathEnv)
    if (tool === undefined) {
      console.log(`phpcs: not installed (needs PHP and Composer: ${INSTALL})`)
      return
    }
    const version = (output(tool.command, [...tool.args, '--version'], pathEnv) ?? '').split(/\r?\n/)[0]
    const has = (output(tool.command, [...tool.args, '-i'], pathEnv) ?? '').includes(std)
    console.log(`phpcs: ${version}, standard ${std}${has ? '' : ` (not installed: ${INSTALL})`}`)
    return
  }
  const tool = launcher(action === 'fix' ? 'phpcbf' : 'phpcs', pathEnv)
  if (tool === undefined) {
    console.error(`lean-gate: ${action === 'fix' ? 'phpcs fix: phpcbf is not installed' : 'phpcs: not installed'} (lean-gate phpcs status)`)
    process.exit(1)
  }
  const found = rest.length > 0 ? rest : changedFiles(pathEnv)
  const held = found.map(f => credentialsFolderOf(f))
  const left = notChecked(held)
  if (left !== '') console.log(left)
  const files = found.filter((_, i) => held[i] === undefined)
  if (files.length === 0) {
    console.log('phpcs: no PHP files to check')
    return
  }
  // A file name that starts with '-' would reach phpcs as an option (--report-file= writes anywhere).
  const run = spawn(tool.command, [...tool.args, `--standard=${std}`, '--report=summary', ...files.map(f => (f.startsWith('-') ? `./${f}` : f))], pathEnv, false)
  if (run.error) {
    console.error(`lean-gate: phpcs: ${run.error.message}`)
    process.exit(1)
  }
  process.exitCode = run.status ?? 1
}
