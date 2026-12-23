/* eslint-disable security/detect-non-literal-fs-filename -- the only paths are the owner's CLAUDE_CONFIG_DIR files and the clone under it, checked by safeRulePath and staysInClone */
/* eslint-disable security/detect-object-injection -- keys are rule paths that safeRulePath accepted */
import * as fs from 'node:fs'
import * as path from 'node:path'
import * as os from 'node:os'
import { spawnSync } from 'node:child_process'
import * as S from './dist/sync.js'
import { secretKind } from './dist/rules.js'
import { globalWithLean, leanFor } from './vault-cli.mjs'
import { isCredentials, replaceFile } from './shell-helpers.mjs'

const slash = p => p.replace(/\\/g, '/')
const join = (...parts) => slash(path.join(...parts))
const lf = text => text.replace(/\r\n/g, '\n')
const isObject = value => typeof value === 'object' && value !== null && !Array.isArray(value)
const read = file => {
  try {
    return fs.readFileSync(file, 'utf8')
  } catch {
    return undefined
  }
}
const isDir = file => {
  try {
    return fs.statSync(file).isDirectory()
  } catch {
    return false
  }
}

const pad = n => String(n).padStart(2, '0')
const localDate = now => `${String(now.getFullYear()).padStart(4, '0')}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
const timestamp = now => `${localDate(now).replace(/-/g, '')}-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`

function writeAtomic(file, text) {
  fs.mkdirSync(slash(path.dirname(file)), { recursive: true })
  replaceFile(file, text)
}

function loadGlobal(file) {
  const raw = read(file)
  // One that is there but cannot be read (another program holds it) is bad, never empty: a write would lose it.
  if (raw === undefined) return { settings: {}, exists: false, bad: fs.existsSync(file) }
  try {
    const value = JSON.parse(raw)
    if (isObject(value)) return { settings: value, exists: true, bad: false }
  } catch {
    // reported as bad below
  }
  return { settings: {}, exists: true, bad: true }
}

// Rule files as { 'packs/x.md': text }; symlinks are skipped, line endings are LF so Windows checkouts compare equal.
function readRules(dir) {
  const files = {}
  const walk = (folder, prefix) => {
    let entries
    try {
      entries = fs.readdirSync(folder, { withFileTypes: true })
    } catch {
      return
    }
    for (const entry of entries) {
      const rel = `${prefix}${entry.name}`
      if (entry.isDirectory()) {
        if (!isCredentials(entry.name)) walk(join(folder, entry.name), `${rel}/`)
      } else if (entry.isFile() && S.safeRulePath(rel)) {
        const text = read(join(folder, entry.name))
        if (text !== undefined) files[rel] = lf(text)
      }
    }
  }
  walk(dir, '')
  return files
}

function git(args, timeout = 60000) {
  const env = { ...process.env, GIT_TERMINAL_PROMPT: '0' }
  if (!env.GIT_SSH_COMMAND) env.GIT_SSH_COMMAND = 'ssh -o BatchMode=yes'
  const run = spawnSync('git', args, { env, encoding: 'utf8', timeout, windowsHide: true, maxBuffer: 256 * 1024 * 1024 })
  if (run.error) return { ok: false, out: '', err: run.error.code === 'ETIMEDOUT' ? 'timed out' : run.error.message }
  return { ok: run.status === 0, out: (run.stdout ?? '').trim(), err: S.gitErrorLine(run.stderr ?? '') }
}

const gitIn = (paths, args, timeout) => git(['-C', paths.clone, ...args], timeout)
const isClone = paths => fs.existsSync(join(paths.clone, '.git'))

// A commit needs an identity; borrow a neutral one only when the owner has none.
function identity(paths) {
  return gitIn(paths, ['config', 'user.email']).out === '' ? ['-c', 'user.name=lean-gate', '-c', 'user.email=lean-gate@localhost'] : []
}

function unpushed(paths) {
  const upstream = gitIn(paths, ['rev-list', '--count', '@{u}..HEAD'])
  const run = upstream.ok ? upstream : gitIn(paths, ['rev-list', '--count', 'HEAD'])
  return run.ok ? Number(run.out) : 0
}

function fail(message) {
  console.error(message)
  process.exitCode = 1
}

// A path in the clone may be written or removed only when no link on the way leads out of the clone: a settings repo could
// carry `rules` or a folder under it as a symlink to anywhere.
function staysInClone(paths, file) {
  const root = fs.realpathSync(paths.clone)
  let dir = path.dirname(file)
  while (!fs.existsSync(dir) && path.dirname(dir) !== dir) dir = path.dirname(dir)
  const real = slash(fs.realpathSync(dir))
  const rootSlash = slash(root)
  if (real !== rootSlash && !real.startsWith(`${rootSlash}/`)) return false
  try {
    return !fs.lstatSync(file).isSymbolicLink()
  } catch {
    return true
  }
}

// The first file (settings.json or a rule) that holds a key-shaped secret, and its kind; nothing is published while one does.
function secretIn(text, files) {
  for (const [name, content] of [['settings.json', text], ...Object.entries(files).map(([rel, body]) => [`rules/${rel}`, body])]) {
    const kind = secretKind(content)
    if (kind !== undefined) return { name, kind }
  }
  return undefined
}

// Writes the local synced keys and rule files into the clone (a mirror: files the owner removed are removed there too).
function exportToClone(paths, text, files) {
  const rulesDir = join(paths.clone, 'rules')
  if (fs.existsSync(rulesDir) && fs.lstatSync(rulesDir).isSymbolicLink()) throw new Error('rules in the clone is a symlink; refusing to write through it')
  const settingsFile = join(paths.clone, 'settings.json')
  if (!staysInClone(paths, settingsFile)) throw new Error('settings.json in the clone leads outside it; refusing')
  writeAtomic(settingsFile, text)
  const { write, remove } = S.fileChanges(readRules(rulesDir), files)
  for (const rel of [...write, ...remove]) if (!staysInClone(paths, join(rulesDir, rel))) throw new Error(`rules/${rel} in the clone leads outside it; refusing`)
  for (const rel of write) writeAtomic(join(rulesDir, rel), files[rel])
  for (const rel of remove) fs.rmSync(join(rulesDir, rel), { force: true })
}

// Every secret in the commits a push would send (the added lines since the upstream, or the whole history without one).
function secretInOutgoing(paths) {
  const upstream = gitIn(paths, ['rev-parse', '--verify', '--quiet', '@{u}'])
  const range = upstream.ok ? ['@{u}..HEAD'] : ['HEAD']
  const log = gitIn(paths, ['log', '-p', '--format=', '--no-color', ...range])
  // A log that cannot be read is no proof there is no key in it; an empty clone (no commit yet) has none.
  if (!log.ok) return gitIn(paths, ['rev-parse', '--verify', '--quiet', 'HEAD']).ok ? 'something that could not be checked' : undefined
  const added = log.out.split('\n').filter(l => l.startsWith('+') && !l.startsWith('+++')).join('\n')
  return secretKind(added)
}

function commitClone(paths, message) {
  const added = gitIn(paths, ['add', '-A'])
  if (!added.ok) return added
  if (gitIn(paths, ['status', '--porcelain']).out === '') return { ok: true, out: '', err: '' }
  return gitIn(paths, [...identity(paths), 'commit', '--quiet', '-m', message])
}

// The settings in effect here (`_lean/` first, then lean-gate.json): what the owner has, wherever it is kept (5.0 E7).
const effective = settings => globalWithLean(settings, process.cwd())

// Merges the clone's synced keys into the global file and copies its rule files in; backups first, nothing deleted. What the
// vault holds is not written: a key `_lean/` sets counts there, and rule files moved into its RULES.md do not come back.
function applyClone(paths) {
  const cloneText = read(join(paths.clone, 'settings.json'))
  const remote = cloneText === undefined ? undefined : S.parseSettings(cloneText)
  if (cloneText !== undefined && remote === undefined) return { error: 'settings.json in the clone is not a JSON object' }
  const { vault, lean } = leanFor(process.cwd())
  const stamp = timestamp(new Date())
  let keys = 0
  let held = []
  if (remote !== undefined) {
    const global = loadGlobal(paths.globalFile)
    if (global.bad) return { error: 'lean-gate.json is not a JSON object; fix it by hand first' }
    held = S.diffKeys(lean, remote).filter(k => k in lean && k in remote)
    const { merged, changed } = S.mergeSynced(global.settings, Object.fromEntries(Object.entries(remote).filter(([k]) => !(k in lean))))
    if (changed.length > 0) {
      if (global.exists) {
        fs.mkdirSync(paths.backups, { recursive: true })
        fs.copyFileSync(paths.globalFile, join(paths.backups, `lean-gate.json.${stamp}`))
      }
      writeAtomic(paths.globalFile, `${JSON.stringify(merged, null, 2)}\n`)
    }
    keys = changed.length
  }
  const local = readRules(paths.rules)
  const cloneRules = readRules(join(paths.clone, 'rules'))
  const moved = Object.keys(local).length === 0 && vault !== undefined && fs.existsSync(`${vault}/RULES.md`)
  const { write } = moved ? { write: [] } : S.fileChanges(local, cloneRules)
  for (const rel of write) {
    const target = join(paths.rules, rel)
    if (Object.prototype.hasOwnProperty.call(local, rel)) {
      const saved = join(paths.backups, `rules-${stamp}`, rel)
      fs.mkdirSync(slash(path.dirname(saved)), { recursive: true })
      fs.copyFileSync(target, saved)
    }
    writeAtomic(target, cloneRules[rel])
  }
  const notes = [
    ...(held.length > 0 ? [`sync: set in _lean/ here, so the repo's values are not applied: ${held.join(', ')}`] : []),
    ...(moved && Object.keys(cloneRules).length > 0 ? [`sync: the rules are in ${vault}/RULES.md here, so the repo's rule files are not applied`] : []),
  ]
  return { keys, files: write.length, notes }
}

const summary = result => [`sync: pulled, ${result.keys} key(s) and ${result.files} rule file(s) changed`, ...result.notes].join('\n')

function init(paths, url) {
  if (fs.existsSync(paths.clone)) return fail(`sync: already set up (${paths.clone}); remove that folder to start over`)
  let source = url
  if (S.remoteKind(url) === undefined) {
    if (url.startsWith('-') || !isDir(path.resolve(url))) {
      return fail('sync: the url must be https://..., ssh://..., git@host:path or an existing local folder')
    }
    source = slash(path.resolve(url))
  }
  // Before the clone: one that is made and not applied would look applied to the next pull.
  if (loadGlobal(paths.globalFile).bad) return fail('sync: lean-gate.json is not a JSON object; fix it by hand first')
  fs.mkdirSync(slash(path.dirname(paths.clone)), { recursive: true })
  const cloned = git(['clone', '--quiet', '-c', 'core.autocrlf=false', '--', source, paths.clone])
  if (!cloned.ok) return fail(`sync: clone failed (${cloned.err})`)

  if (!fs.existsSync(join(paths.clone, 'settings.json'))) {
    const global = loadGlobal(paths.globalFile)
    if (global.bad) return fail('sync: lean-gate.json is not a JSON object; fix it by hand first')
    const text = S.settingsText(S.pickSynced(effective(global.settings)))
    const files = readRules(paths.rules)
    // A secret committed now would stay in history and leave with a later push, even after it is removed.
    const leak = secretIn(text, files)
    if (leak !== undefined) return fail(`sync: set up, nothing committed: ${leak.name} holds ${leak.kind}; remove it, then run lean-gate sync push`)
    try {
      exportToClone(paths, text, files)
    } catch (error) {
      return fail(`sync: ${error.message}`)
    }
    const committed = commitClone(paths, 'lean-gate settings')
    if (!committed.ok) return fail(`sync: commit failed (${committed.err})`)
    console.log('sync: set up; your settings and rules are committed in the clone, not published')
    console.log('outward: ask the owner, then run lean-gate sync push --yes to publish them')
    return
  }
  const result = applyClone(paths)
  if (result.error !== undefined) return fail(`sync: ${result.error}`)
  console.log(`sync: set up from ${S.maskUrl(source)}`)
  console.log(summary(result))
}

// Runs at session start: it prints at most one line and never fails the session.
function pull(paths, quiet) {
  if (!isClone(paths)) return
  const before = gitIn(paths, ['rev-parse', 'HEAD']).out
  const run = gitIn(paths, ['pull', '--ff-only', '--quiet'], 10000)
  const moved = gitIn(paths, ['rev-parse', 'HEAD']).out !== before
  // Cut off when the new commits were in already: they are applied all the same, the next pull would find nothing new.
  if (!run.ok && !moved) {
    console.log(`sync: pull failed (${run.err})`)
    return
  }
  // Applying only when the clone moved keeps a local change that is not pushed yet.
  if (moved) {
    let result
    try {
      result = applyClone(paths)
    } catch (error) {
      result = { error: error.message }
    }
    if (result.error !== undefined) {
      // Back to the commit from before the pull, so the next pull tries again instead of finding nothing new.
      gitIn(paths, ['reset', '--quiet', '--keep', before])
      console.log(`sync: ${result.error}`)
      return
    }
    if (result.keys + result.files + result.notes.length > 0) {
      console.log(summary(result))
      return
    }
  }
  if (!quiet) console.log('sync: up to date')
}

function push(paths, yes) {
  if (!isClone(paths)) return fail('sync: not set up; run lean-gate sync init <url>')
  const global = loadGlobal(paths.globalFile)
  if (global.bad) return fail('sync: lean-gate.json is not a JSON object; fix it by hand first')
  const text = S.settingsText(S.pickSynced(effective(global.settings)))
  const files = readRules(paths.rules)

  const leak = secretIn(text, files)
  if (leak !== undefined) return fail(`sync: refused, ${leak.name} holds ${leak.kind}; remove it, then run sync push again`)
  const pending = secretInOutgoing(paths)
  if (pending !== undefined) return fail(`sync: refused, a commit not published yet holds ${pending}; rewrite the clone's history (or remove ${paths.clone} and run sync init again) before pushing`)

  // A push on top of a stale clone would be refused by git and leave the clone diverged, so check first.
  const fetched = gitIn(paths, ['fetch', '--quiet'], 15000)
  if (!fetched.ok) {
    if (yes) return fail(`sync: fetch failed (${fetched.err})`)
    console.log(`sync: fetch failed (${fetched.err}); the remote was not checked`)
  }
  const behind = gitIn(paths, ['rev-list', '--count', 'HEAD..@{u}'])
  if (behind.ok && Number(behind.out) > 0) return fail('sync: the remote has newer settings; run lean-gate sync pull first')

  const list = []
  if (lf(read(join(paths.clone, 'settings.json')) ?? '') !== text) list.push('settings.json')
  const changes = S.fileChanges(readRules(join(paths.clone, 'rules')), files)
  for (const rel of changes.write) list.push(`rules/${rel}`)
  for (const rel of changes.remove) list.push(`rules/${rel} (removed)`)
  const ahead = unpushed(paths)
  if (list.length === 0 && ahead === 0) {
    console.log('sync: nothing to push')
    return
  }
  for (const line of list) console.log(`  ${line}`)
  if (ahead > 0) console.log(`  ${ahead} commit(s) in the clone not published yet`)
  if (!yes) {
    console.log('outward: ask the owner, then run lean-gate sync push --yes')
    return
  }

  if (list.length > 0) {
    try {
      exportToClone(paths, text, files)
    } catch (error) {
      return fail(`sync: ${error.message}`)
    }
    const committed = commitClone(paths, `lean-gate settings ${localDate(new Date())}`)
    if (!committed.ok) return fail(`sync: commit failed (${committed.err})`)
  }
  const pushed = gitIn(paths, ['push', '--quiet', '-u', 'origin', 'HEAD'])
  if (!pushed.ok) return fail(`sync: push failed (${pushed.err})`)
  console.log('sync: pushed')
}

function status(paths, fetch) {
  if (!isClone(paths)) {
    console.log('sync: not set up; run lean-gate sync init <url>')
    return
  }
  if (fetch) {
    const run = gitIn(paths, ['fetch', '--quiet'], 15000)
    if (!run.ok) console.log(`sync: fetch failed (${run.err})`)
  }
  console.log(`remote: ${S.maskUrl(gitIn(paths, ['remote', 'get-url', 'origin']).out)}`)
  console.log(`branch: ${gitIn(paths, ['rev-parse', '--abbrev-ref', 'HEAD']).out || 'none yet'}`)
  const counts = gitIn(paths, ['rev-list', '--left-right', '--count', 'HEAD...@{u}'])
  const [ahead, behind] = counts.out.split(/\s+/)
  console.log(counts.ok ? `ahead ${ahead}, behind ${behind}${fetch ? '' : ' (as of the last fetch)'}` : 'ahead and behind: no upstream yet')

  const global = loadGlobal(paths.globalFile)
  if (global.bad) return fail('sync: lean-gate.json is not a JSON object; fix it by hand first')
  const cloneText = read(join(paths.clone, 'settings.json'))
  const remote = cloneText === undefined ? {} : S.parseSettings(cloneText) ?? {}
  const keys = S.diffKeys(S.pickSynced(effective(global.settings)), remote)
  console.log(keys.length === 0 ? 'keys: in sync' : `keys differing: ${keys.join(', ')}`)
  const changes = S.fileChanges(readRules(join(paths.clone, 'rules')), readRules(paths.rules))
  const files = [...changes.write.map(rel => `rules/${rel}`), ...changes.remove.map(rel => `rules/${rel} (clone only)`)]
  console.log(files.length === 0 ? 'rule files: in sync' : `rule files differing: ${files.join(', ')}`)
}

function usage() {
  for (const line of [
    'lean-gate sync init <url>',
    'lean-gate sync pull [--quiet]',
    'lean-gate sync push [--yes]',
    'lean-gate sync status [--fetch]',
  ]) console.error(line)
  process.exitCode = 2
}

export async function runSync(args) {
  const home = slash(os.homedir())
  const claudeDir = slash(process.env.CLAUDE_CONFIG_DIR || path.join(home, '.claude'))
  const paths = {
    globalFile: join(claudeDir, 'lean-gate.json'),
    backups: join(claudeDir, 'lean-gate', 'backups'),
    rules: join(claudeDir, 'lean-gate', 'rules'),
    clone: join(claudeDir, 'lean-gate', 'settings-repo'),
  }
  const [command, ...rest] = args
  const only = flag => rest.length === 0 || (rest.length === 1 && rest[0] === flag)
  if (command === 'init' && rest.length === 1) return init(paths, rest[0])
  if (command === 'pull' && only('--quiet')) return pull(paths, rest.length === 1)
  if (command === 'push' && only('--yes')) return push(paths, rest.length === 1)
  if (command === 'status' && only('--fetch')) return status(paths, rest.length === 1)
  usage()
}
