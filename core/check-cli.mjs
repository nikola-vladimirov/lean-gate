// 4.0 P8 batch 4: `lean-gate check gate <card id> [files...]`, ported from bin/lean-gate (check_gate). The done gate: `php -l` and
// PHP_CodeSniffer (WordPress standard) on a card's files, or on the files given. A failure moves the card back to todo with the tool
// output on the card and exits 1. PHP and phpcs are found as `lean-gate phpcs` finds them (core/phpcs-cli.mjs), and never through a
// shell: on Windows Composer's phpcs is a PHP script that runs as `php <script>`.
import { closeSync, mkdtempSync, openSync, readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { spawnSync } from 'node:child_process'
import { boardAppend, cardFiles, Refusal } from './board-cmd.mjs'
import { findExecutable, isFile, launcher, searchPath, standard } from './phpcs-cli.mjs'
import { credentialsFolderOf, notChecked } from './shell-helpers.mjs'

const ID = /^[A-Za-z0-9._-]+$/

// Runs a tool with stdout and stderr on one handle, so their lines keep the order they were written in (bash's 2>&1). Never a shell.
function runMerged(command, args, pathEnv, timeout) {
  const dir = mkdtempSync(join(tmpdir(), 'lean-gate-check-'))
  const file = join(dir, 'out.txt')
  const fd = openSync(file, 'w')
  try {
    const run = spawnSync(command, args, { cwd: process.cwd(), env: { ...process.env, PATH: pathEnv }, stdio: ['ignore', fd, fd], shell: false, windowsHide: true, timeout })
    closeSync(fd)
    const text = run.error ? String(run.error.message) : readFileSync(file, 'utf8')
    return { status: run.error ? 1 : (run.status ?? 1), out: text.replace(/\r/g, '').replace(/\n+$/, '') }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

// What is installed here, and how to ask each tool. A test passes its own.
export function realTools() {
  const pathEnv = searchPath()
  const php = findExecutable('php', pathEnv)
  const sniffer = launcher('phpcs', pathEnv)
  return {
    php: php !== undefined,
    lint: file => runMerged(php, ['-l', file], pathEnv, 60000),
    phpcs: sniffer === undefined ? undefined : args => runMerged(sniffer.command, [...sniffer.args, ...args], pathEnv, 600000),
    hasConfig: isFile('phpcs.xml') || isFile('phpcs.xml.dist'),
    standard: standard,
  }
}

// A file named like an option would be one: ./ keeps it a file.
const safe = f => (f.startsWith('-') ? `./${f}` : f)

// The first three lines of a tool's output on one line, as `head -n 3 | tr '\n' ' '` gives them.
const firstThree = (out, skip) => {
  const lines = out === '' ? [] : out.split('\n').filter(l => skip === undefined || !l.startsWith(skip))
  return lines.slice(0, 3).map(l => `${l} `).join('')
}

// phpcs's output cut the same way: the last of three lines has no newline after it unless more follow.
const sniffedThree = out => {
  const lines = out === '' ? [] : out.split('\n')
  return lines.slice(0, 3).join(' ') + (lines.length > 3 ? ' ' : '')
}

// The gate for one card. `given` are the files named on the command line; none means the card's newest "files:" note. Prints what
// the bash gate printed and returns its exit code: 0 passed (or nothing to check), 1 failed (the card is back to todo).
export async function checkGate(id, given, tools = realTools()) {
  if (id === '') throw new Refusal('check gate: give the card id')
  if (!ID.test(id)) throw new Refusal('check gate: card id is letters, digits, . _ - (like T3)')
  // The card's list is tab-separated; a path with a space stays one path. A file in a Credentials folder is not opened.
  const listed = given.length > 0 ? given : cardFiles(id).split('\t').filter(f => f !== '')
  const held = listed.map(f => credentialsFolderOf(f))
  const left = notChecked(held)
  if (left !== '') console.log(left)
  const files = listed.filter((_, i) => held[i] === undefined)
  if (files.length === 0) {
    console.log(`gate ${id}: ${listed.length > 0 ? '' : `no files recorded (board files ${id} <paths>), `}nothing checked`)
    return 0
  }
  let msgs = ''
  let warn = ''
  let failed = false
  const php = []
  for (const f of files) {
    if (!isFile(f)) {
      msgs += ` missing file ${f};`
      failed = true
    } else if (f.endsWith('.php')) php.push(f)
  }
  if (php.length > 0) {
    if (tools.php) {
      for (const f of php) {
        const r = tools.lint(safe(f))
        if (r.status !== 0) {
          msgs += ` ${firstThree(r.out, 'No syntax errors')}`
          failed = true
        }
      }
    } else warn = 'php not installed, syntax not checked'
    if (!failed && tools.phpcs !== undefined) {
      const run = tools.phpcs(['-n', '-q', ...(tools.hasConfig ? [] : [`--standard=${tools.standard()}`]), ...php.map(safe)])
      if (run.status !== 0) {
        if (run.out.includes('not installed')) warn = `${warn === '' ? '' : `${warn}; `}WordPress coding standard not installed, coding standards not checked`
        else {
          msgs += ` phpcs: ${sniffedThree(run.out)}`
          failed = true
        }
      }
    } else if (!failed) warn = `${warn === '' ? '' : `${warn}; `}phpcs not installed, coding standards not checked`
  }
  if (failed) {
    msgs = msgs.replace(/^ */, '').replace(/ +/g, ' ')
    boardAppend('move', id, `todo gate failed: ${Array.from(msgs).slice(0, 200).join('')}`)
    boardAppend('note', id, `gate output: ${msgs}`)
    console.log(`gate ${id}: FAILED, card back to todo: ${msgs}`)
    return 1
  }
  console.log(`gate ${id}: passed${warn === '' ? '' : ` (${warn})`}`)
  return 0
}

export async function runCheck(args) {
  try {
    if (args[0] !== 'gate') throw new Refusal("check: only 'check gate <card id> [files]'")
    process.exitCode = await checkGate(args[1] ?? '', args.slice(2))
  } catch (error) {
    if (!(error instanceof Refusal)) throw error
    console.error(`lean-gate: ${error.message}`)
    process.exitCode = 1
  }
}
