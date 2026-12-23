/* eslint-disable security/detect-non-literal-fs-filename, security/detect-object-injection -- security-ok: the owner's settings file and its backups; keys are checked names and roles */
/* global structuredClone */
import * as fs from 'node:fs'
import * as path from 'node:path'
import * as os from 'node:os'
import * as M from './dist/modes.js'
import { isLevel } from './dist/rules.js'
import { replaceFile } from './shell-helpers.mjs'
import { globalWithLean, writeSettings } from './vault-cli.mjs'

const slash = p => p.replace(/\\/g, '/')
const join = (...parts) => slash(path.join(...parts))
const read = file => {
  try {
    if (!fs.statSync(file).isFile()) return undefined
    return fs.readFileSync(file, 'utf8')
  } catch {
    return undefined
  }
}
const isObject = value => typeof value === 'object' && value !== null && !Array.isArray(value)
const hasOwn = (object, key) => Object.prototype.hasOwnProperty.call(object, key)
// eslint-disable-next-line security/detect-unsafe-regex -- security-ok: bounded repeats, one optional group
const ROUTE = /^[\w.-]{1,40}(:[\w-]{1,12})?$/
const RULE_ID = /^[a-z][a-z0-9-]{1,40}$/

function timestamp(now) {
  const pad = n => String(n).padStart(2, '0')
  const year = String(now.getFullYear()).padStart(4, '0')
  const month = pad(now.getMonth() + 1)
  const day = pad(now.getDate())
  return `${year}${month}${day}-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`
}

function readGlobal(file) {
  const raw = read(file)
  if (raw === undefined) return {}
  try {
    const value = JSON.parse(raw)
    return isObject(value) ? value : {}
  } catch {
    return {}
  }
}

// The settings as lean-gate reads them here, which a change starts from.
const current = paths => globalWithLean(readGlobal(paths.globalFile), process.cwd())

// 5.0 E7: what `_lean/` holds is written into its md file, the rest into lean-gate.json (backed up first). before: current(paths);
// after: its changed copy.
function writeGlobal(paths, before, after) {
  const raw = read(paths.globalFile)
  const exists = fs.existsSync(paths.globalFile)
  let json = {}
  if (exists) {
    try {
      json = JSON.parse(raw)
    } catch {
      json = undefined
    }
    if (!isObject(json)) {
      console.error('lean-gate.json is not a JSON object; fix it by hand first')
      process.exitCode = 1
      return false
    }
  }
  let done
  try {
    // shortcut: the vault is the one above the current folder, not above a --path folder elsewhere
    done = writeSettings(process.cwd(), json, before, after)
  } catch (error) {
    console.error(`lean-gate mode: ${error.message}`)
    process.exitCode = 1
    return false
  }
  for (const file of done.files) console.log(`written in ${file}`)
  if (JSON.stringify(done.json) === JSON.stringify(json)) return true
  if (exists) {
    fs.mkdirSync(paths.backups, { recursive: true })
    // A second write in the same second gets a -n suffix, so the backup of the first state is never overwritten.
    const base = join(paths.backups, `lean-gate.json.${timestamp(new Date())}`)
    let backup = base
    for (let n = 1; fs.existsSync(backup); n++) backup = `${base}-${n}`
    fs.copyFileSync(paths.globalFile, backup)
  }
  fs.mkdirSync(slash(path.dirname(paths.globalFile)), { recursive: true })
  replaceFile(paths.globalFile, `${JSON.stringify(done.json, null, 2)}\n`)
  return true
}

function usage() {
  const lines = [
    'lean-gate mode [show] [folder]',
    'lean-gate mode scope [folder]',
    'lean-gate mode list',
    'lean-gate mode use <name> (--default | --here | --path <folder> | --remote [<url>])',
    'lean-gate mode forget (--default | --here | --path <folder> | --remote [<url>])',
    'lean-gate mode edit <name> <key>=<value>...',
    'lean-gate mode reset <name>',
  ]
  for (const line of lines) console.error(line)
  process.exitCode = 2
}

const resolveFolder = folder => slash(path.resolve(folder ?? process.cwd()))
const pathKey = folder => slash(folder).replace(/\/+$/, '').toLowerCase()

function parseTarget(args) {
  const flag = args[0]
  if ((flag === '--default' || flag === '--here') && args.length === 1) {
    return flag === '--default' ? { kind: 'default' } : { kind: 'path', path: resolveFolder() }
  }
  if (flag === '--path' && args.length === 2 && !args[1].startsWith('--')) {
    return { kind: 'path', path: resolveFolder(args[1]) }
  }
  if (flag === '--remote' && args.length === 1) return { kind: 'remote' }
  if (flag === '--remote' && args.length === 2 && !args[1].startsWith('--')) {
    return { kind: 'remote', remote: args[1] }
  }
  return undefined
}

function rowMatches(row, target) {
  if (!isObject(row)) return false
  const remoteHit = target.remote !== undefined && typeof row.remote === 'string' && row.remote.trim() !== '' &&
    M.normRemote(row.remote) === M.normRemote(target.remote)
  const pathHit = target.path !== undefined && typeof row.path === 'string' && row.path.trim() !== '' &&
    pathKey(row.path) === pathKey(target.path)
  return remoteHit || pathHit
}

const targetName = target => target.kind === 'default' ? 'default' : target.kind === 'remote' ? target.remote : target.path

async function showMode(paths, folder) {
  const settings = globalWithLean(readGlobal(paths.globalFile), folder)
  const remote = await M.findRemote(read, folder)
  const choice = M.resolveMode(settings, { remote, dir: folder })
  if (choice.mode === undefined) {
    console.log("mode: none (the global file's 2.x routing applies)")
  } else {
    const how = choice.source === 'remote' ? 'git remote' : choice.source === 'path' ? 'folder' : 'default'
    console.log(`mode: ${choice.mode.name} (${how})`)
  }
  console.log(`remote: ${remote === undefined ? 'none' : M.normRemote(remote)}`)
  if (choice.mode !== undefined) {
    const mode = choice.mode
    console.log(`outside delegation: ${mode.scope}`)
    console.log(`lead: ${mode.lead === '' ? 'none' : mode.lead}`)
    for (const role of M.ROLES) {
      const route = mode.routing[role]
      let line = route === M.OUTSIDE
        ? `${role} outside (lean-gate delegate run <brief> <output> ${M.OUTSIDE_KIND[role]})`
        : `${role} ${route}`
      if (mode.caps[role] !== 0) line += ` (max ${mode.caps[role]} agents)`
      if (mode.hints[role] !== undefined) line += `; ${mode.hints[role]}`
      console.log(line)
    }
  }
  for (const problem of choice.problems) console.log(`problem: ${problem}`)
}

// What a folder's work may use outside. When the owner's choice cannot be read (a broken lean-gate.json, a mode that does not exist)
// nothing goes outside: their choice may have been to keep it here.
async function showScope(paths, folder) {
  let whole = !fs.existsSync(paths.globalFile)
  try {
    whole ||= isObject(JSON.parse(read(paths.globalFile) ?? ''))
  } catch {
    // said below
  }
  if (!whole) {
    console.error('lean-gate: lean-gate.json is not a JSON object, so no work goes to helpers outside; fix it by hand first')
    console.log('off')
    return
  }
  const settings = globalWithLean(readGlobal(paths.globalFile), folder)
  const remote = await M.findRemote(read, folder)
  const choice = M.resolveMode(settings, { remote, dir: folder })
  const unknown = choice.mode === undefined && choice.problems.length > 0
  if (unknown) console.error(`lean-gate: ${choice.problems.join('; ')}, so no work goes to helpers outside`)
  console.log(choice.mode?.scope ?? (unknown ? 'off' : 'on'))
}

function listModes(paths) {
  const settings = globalWithLean(readGlobal(paths.globalFile), process.cwd())
  const userModes = isObject(settings.modes) ? settings.modes : {}
  for (const name of M.modeNames(settings.modes)) {
    const built = M.buildMode(name, settings.modes)
    if (built === undefined) continue
    const preset = hasOwn(M.PRESETS, name)
    const kind = preset ? hasOwn(userModes, name) ? 'preset, edited' : 'preset' : 'own'
    const mode = built.mode
    const routes = M.ROLES.map(role => `${role} ${mode.routing[role]}`).join(', ')
    const isDefault = settings.default_mode === name ? ' [default]' : ''
    console.log(`${name} (${kind}): scope ${mode.scope}, lead ${mode.lead || 'none'}, ${routes}${isDefault}`)
  }
}

async function useMode(paths, name, target) {
  const before = current(paths)
  const settings = structuredClone(before)
  if (M.buildMode(name, settings.modes) === undefined) {
    console.error(`no mode named ${name} (lean-gate mode list)`)
    process.exitCode = 1
    return
  }
  if (target.kind === 'remote' && target.remote === undefined) {
    target.remote = await M.findRemote(read, resolveFolder())
    if (target.remote === undefined) {
      console.error('this folder has no git remote; use --here')
      process.exitCode = 1
      return
    }
  }

  if (target.kind === 'default') {
    settings.default_mode = name
  } else {
    const row = target.kind === 'remote'
      ? { remote: target.remote, mode: name }
      : { path: target.path, mode: name }
    const rows = Array.isArray(settings.folder_modes) ? settings.folder_modes : []
    settings.folder_modes = rows
    const index = rows.findIndex(candidate => rowMatches(candidate, target))
    if (index === -1) rows.push(row)
    else rows[index] = row
  }
  if (!writeGlobal(paths, before, settings)) return
  console.log(`${targetName(target)} now uses mode ${name}`)
}

async function forgetMode(paths, target) {
  const before = current(paths)
  const settings = structuredClone(before)
  if (target.kind === 'default') {
    if (!hasOwn(settings, 'default_mode')) {
      console.log('nothing to forget')
      return
    }
    const removed = settings.default_mode
    delete settings.default_mode
    if (!writeGlobal(paths, before, settings)) return
    console.log(`forgot default${typeof removed === 'string' ? ` (mode ${removed})` : ''}`)
    return
  }

  if (target.kind === 'remote' && target.remote === undefined) {
    target.remote = await M.findRemote(read, resolveFolder())
    if (target.remote === undefined) {
      console.log('nothing to forget')
      return
    }
  }
  const rows = Array.isArray(settings.folder_modes) ? settings.folder_modes : []
  const removed = rows.filter(row => rowMatches(row, target))
  if (removed.length === 0) {
    console.log('nothing to forget')
    return
  }
  settings.folder_modes = rows.filter(row => !rowMatches(row, target))
  if (!writeGlobal(paths, before, settings)) return
  for (const row of removed) {
    console.log(`forgot ${targetName(target)}${typeof row.mode === 'string' ? ` (mode ${row.mode})` : ''}`)
  }
}

function checkSetting(pair) {
  const equals = pair.indexOf('=')
  if (equals === -1) return { why: 'expected key=value' }
  const key = pair.slice(0, equals)
  const value = pair.slice(equals + 1)

  if (key === 'scope') {
    if (!M.SCOPES.includes(value)) return { why: 'scope is on, read, local or off' }
    return { setting: { section: 'mode', key, value } }
  }
  if (key === 'lead') {
    if (value !== '' && !M.LEAD.test(value)) return { why: 'lead is a model:effort' }
    return { setting: { section: 'mode', key, value } }
  }
  if (M.ROLES.includes(key)) {
    if (!ROUTE.test(value)) return { why: `${key} is a model:effort or outside` }
    return { setting: { section: 'routing', key, value } }
  }
  if (key.startsWith('cap.')) {
    const role = key.slice(4)
    if (!M.ROLES.includes(role)) return { why: `unknown role ${role}` }
    if (!/^\d+$/.test(value) || Number(value) > 20) return { why: 'expected a whole number from 0 to 20' }
    return { setting: { section: 'caps', key: role, value: Number(value) } }
  }
  if (key.startsWith('hint.')) {
    const role = key.slice(5)
    if (!M.ROLES.includes(role)) return { why: `unknown role ${role}` }
    if (value.length > 200) return { why: 'hint is at most 200 characters' }
    return { setting: { section: 'hints', key: role, value } }
  }
  if (key.startsWith('rule.')) {
    const id = key.slice(5)
    if (!RULE_ID.test(id)) return { why: `bad rule id ${id}` }
    if (!isLevel(value)) return { why: 'expected a rule level' }
    return { setting: { section: 'rules', key: id, value } }
  }
  return { why: `unknown key ${key}` }
}

function applySetting(mode, setting) {
  if (setting.section === 'mode') {
    mode[setting.key] = setting.value
    return
  }
  if (!isObject(mode[setting.section])) mode[setting.section] = {}
  if (setting.section === 'hints' && setting.value === '') delete mode[setting.section][setting.key]
  else mode[setting.section][setting.key] = setting.value
}

function editMode(paths, name, pairs) {
  if (!M.MODE_NAME.test(name)) {
    console.error(`bad mode name ${name}`)
    process.exitCode = 1
    return
  }
  const checked = []
  for (const pair of pairs) {
    const result = checkSetting(pair)
    if (result.why !== undefined) {
      console.error(`bad setting ${pair}: ${result.why}`)
      process.exitCode = 1
      return
    }
    checked.push(result.setting)
  }

  const before = current(paths)
  const settings = structuredClone(before)
  if (!isObject(settings.modes)) settings.modes = {}
  if (!isObject(settings.modes[name])) settings.modes[name] = {}
  const mode = settings.modes[name]
  for (const setting of checked) applySetting(mode, setting)
  const built = M.buildMode(name, settings.modes)
  if (!writeGlobal(paths, before, settings)) return
  console.log(`mode ${name} saved`)
  for (const problem of built?.problems ?? []) console.log(`problem: ${problem}`)
}

function resetMode(paths, name) {
  const before = current(paths)
  const settings = structuredClone(before)
  const used = settings.default_mode === name || M.folderModes(settings.folder_modes).some(row => row.mode === name)
  if (!hasOwn(M.PRESETS, name) && used) {
    console.error(`${name} is still in use; mode use another first`)
    process.exitCode = 1
    return
  }
  if (isObject(settings.modes)) delete settings.modes[name]
  if (!writeGlobal(paths, before, settings)) return
  console.log(`mode ${name} reset`)
}

export async function runMode(args) {
  const home = slash(os.homedir())
  const claudeDir = slash(process.env.CLAUDE_CONFIG_DIR || path.join(home, '.claude'))
  const paths = {
    globalFile: join(claudeDir, 'lean-gate.json'),
    backups: join(claudeDir, 'lean-gate', 'backups'),
  }

  if (args.length === 0) {
    await showMode(paths, resolveFolder())
    return
  }
  const [command, ...rest] = args
  if (command === 'show' && rest.length <= 1) {
    await showMode(paths, resolveFolder(rest[0]))
    return
  }
  if (command === 'scope' && rest.length <= 1) {
    await showScope(paths, resolveFolder(rest[0]))
    return
  }
  if (command === 'list' && rest.length === 0) {
    listModes(paths)
    return
  }
  if (command === 'use' && rest.length >= 2) {
    const target = parseTarget(rest.slice(1))
    if (target !== undefined) {
      await useMode(paths, rest[0], target)
      return
    }
  }
  if (command === 'forget' && rest.length >= 1) {
    const target = parseTarget(rest)
    if (target !== undefined) {
      await forgetMode(paths, target)
      return
    }
  }
  if (command === 'edit' && rest.length >= 2) {
    editMode(paths, rest[0], rest.slice(1))
    return
  }
  if (command === 'reset' && rest.length === 1) {
    resetMode(paths, rest[0])
    return
  }
  usage()
}
