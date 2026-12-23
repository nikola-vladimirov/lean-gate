// 4.0 P8: `lean-gate ignore [dir] [--apply]`, ported from bin/lean-gate (cmd_ignore). The .ignore lines (ripgrep reads them, so Grep
// and Glob skip those paths) for child folders that are not registered projects and hold over 5000 files, repos the folder's
// .gitignore hides, and the fixed lines. A dry run unless --apply, which appends only the lines the file lacks.
import { spawn, spawnSync } from 'node:child_process'
import { readdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { clearTimeout, setTimeout } from 'node:timers'
import { BIG, bigLine, countable, FIXED, hiddenRepoLine, missing } from './dist/ignore.js'
import { appendLines, byteCompare, die, findFiles, isCredentials, isDir, printLines, readText, registeredProjects, slash } from './shell-helpers.mjs'

// How many files ripgrep would search in a folder, counted up to limit and then stopped (a 250,000 file folder costs no more
// than a small one). undefined when there is no ripgrep, and the caller counts with find_files instead.
function countWithRg(cwd, limit) {
  return new Promise(done => {
    const child = spawn('rg', ['--files'], { cwd, stdio: ['ignore', 'pipe', 'ignore'], shell: false, windowsHide: true })
    // Not spawn's own timeout: that timer outlives a program that never started, and keeps the command waiting for it.
    const timer = setTimeout(() => child.kill(), 120000)
    let count = 0
    let finished = false
    const finish = value => {
      clearTimeout(timer)
      if (!finished) done(value)
      finished = true
    }
    child.on('error', () => finish(undefined))
    child.stdout.on('data', block => {
      for (const byte of block) if (byte === 10) count++
      if (count >= limit) {
        child.kill()
        finish(count)
      }
    })
    // rg ends 0 with files and 1 with none; 2 is an error (a bad config), and a stop by signal is the timeout: count with find instead.
    child.on('close', (code, signal) => finish(signal === null && code !== null && code <= 1 ? count : undefined))
  })
}

const fileCount = async (folder, limit) => (await countWithRg(folder, limit)) ?? findFiles(folder, () => true, limit, false).length

// A repo of its own (a .git folder; a worktree's .git file does not count) that the folder's .gitignore hides.
const hiddenRepo = (dir, kid) => isDir(`${dir}/${kid}/.git`) && spawnSync('git', ['check-ignore', '-q', '--', `${kid}/`], { cwd: dir, stdio: 'ignore', shell: false, windowsHide: true, timeout: 30000 }).status === 0

export async function runIgnore(args) {
  let dir = '.'
  let apply = false
  for (const arg of args) {
    if (arg === '--apply') apply = true
    else dir = arg
  }
  if (!isDir(dir)) die(`ignore: ${dir} is not a folder`)
  dir = slash(resolve(dir))
  const file = `${dir}/.ignore`
  const kids = readdirSync(dir)
    .filter(name => !name.startsWith('.') && isDir(`${dir}/${name}`))
    .sort(byteCompare)
  const wanted = []
  for (const kid of countable(kids.filter(name => !isCredentials(name)), dir, registeredProjects())) {
    if ((await fileCount(`${dir}/${kid}`, BIG + 1)) > BIG) wanted.push(bigLine(kid))
  }
  for (const kid of kids) if (hiddenRepo(dir, kid)) wanted.push(hiddenRepoLine(kid))
  const add = missing([...wanted, ...FIXED], readText(file) ?? '')
  if (add.length === 0) {
    printLines([`ignore: ${file} already has every line`])
    return
  }
  if (!apply) {
    printLines([`ignore: dry run; lean-gate ignore --apply appends these lines to ${file}:`, ...add.map(line => `  ${line}`)])
    return
  }
  try {
    appendLines(file, add)
  } catch {
    die(`ignore: cannot write ${file}`)
  }
  printLines([`ignore: appended to ${file}:`, ...add.map(line => `  ${line}`)])
}
