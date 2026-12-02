import * as fs from 'node:fs'
import * as path from 'node:path'
import * as os from 'node:os'
import * as T from './dist/tokens.js'

const slash = p => p.replace(/\\/g, '/')
const join = (...parts) => slash(path.join(...parts))
const read = file => {
  try {
    return fs.readFileSync(file, 'utf8')
  } catch {
    return undefined
  }
}

function readJson(file) {
  try {
    const value = JSON.parse(read(file) ?? '')
    return value !== null && typeof value === 'object' ? value : {}
  } catch {
    return {}
  }
}

function localDate(time) {
  const date = new Date(time)
  const pad = n => String(n).padStart(2, '0')
  return `${String(date.getFullYear()).padStart(4, '0')}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

function localMinute(time) {
  const date = new Date(time)
  const pad = n => String(n).padStart(2, '0')
  return `${localDate(time)} ${pad(date.getHours())}:${pad(date.getMinutes())}`
}

function appendLines(file, lines) {
  if (lines.length === 0) return
  fs.mkdirSync(slash(path.dirname(file)), { recursive: true })
  const previous = read(file)
  const prefix = previous !== undefined && previous.length > 0 && !previous.endsWith('\n') ? '\n' : ''
  fs.appendFileSync(file, `${prefix}${lines.join('\n')}\n`, 'utf8')
}

const valueOptions = {
  report: ['ledger', 'hook', 'card', 'ponytail', 'days', 'project', 'claude-json', 'mcp-json', 'cwd'],
  add: ['ledger', 'project', 'kind', 'model', 'in', 'out'],
  ledger: ['ledger', 'n'],
}
const numberOptions = ['hook', 'card', 'ponytail', 'days', 'in', 'out', 'n']

function parseArgs(args) {
  const command = args[0]
  if (!['report', 'add', 'ledger'].includes(command)) return undefined
  const options = {}
  for (let i = 1; i < args.length; i++) {
    const arg = args[i]
    if (command === 'report' && arg === '--line') {
      options.line = true
      continue
    }
    const name = arg.startsWith('--') ? arg.slice(2) : ''
    if (!valueOptions[command].includes(name)) return undefined
    if (i + 1 >= args.length || args[i + 1].startsWith('--')) return undefined
    options[name] = args[++i]
  }
  const required = command === 'add' ? ['ledger', 'project', 'kind', 'model', 'in', 'out'] : ['ledger']
  if (required.some(name => options[name] === undefined)) return undefined
  for (const name of numberOptions) {
    if (options[name] === undefined) continue
    const value = Number(options[name])
    if (!/^\d+$/.test(options[name]) || !Number.isInteger(value) || value < 0) return undefined
    options[name] = value
  }
  return { command, options }
}

const canonicalCwd = value => slash(value).replace(/\/$/, '').toLowerCase()

function report(options) {
  const days = options.days ?? 30
  const cutoff = new Date()
  cutoff.setDate(cutoff.getDate() - days)
  const rows = T.parseLedger(read(slash(options.ledger)) ?? '')
  const { total, by } = T.ledgerSummary(rows, localDate(cutoff), options.project ?? '')
  const start = options.hook === undefined
    ? undefined
    : T.startReport({ hook: options.hook, card: options.card ?? 0, ponytail: options.ponytail ?? 0 })

  if (options.line) {
    console.log(T.statusLine(start?.tokens, total, days))
    return
  }
  if (start !== undefined) {
    for (const line of start.lines) console.log(line)
  }
  if (by.length === 0) {
    console.log(`delegated in the last ${days} days: no runs`)
  } else {
    console.log(`delegated in the last ${days} days: ${T.ledgerText(total)}`)
    for (const summary of by) console.log(`  ${T.ledgerText(summary)}`)
  }

  const cwd = options.cwd === undefined ? slash(process.cwd()) : slash(options.cwd)
  const claudeFile = options['claude-json'] === undefined
    ? join(slash(os.homedir()), '.claude.json')
    : slash(options['claude-json'])
  const mcpFile = options['mcp-json'] === undefined
    ? join(cwd, '.mcp.json')
    : slash(options['mcp-json'])
  const claudeJson = readJson(claudeFile)
  const mcpJson = readJson(mcpFile)
  const entry = Object.entries(claudeJson.projects ?? {})
    .find(([key]) => canonicalCwd(key) === canonicalCwd(cwd))?.[1]
  const servers = [
    ...T.mcpServers(claudeJson.mcpServers, 'user'),
    ...T.mcpServers(entry?.mcpServers, 'local'),
    ...T.mcpServers(mcpJson.mcpServers, 'project'),
  ]

  if (servers.length === 0) {
    console.log('mcp: no servers load at start here')
    return
  }
  console.log(`mcp: ${servers.length} server(s) load at every start here: ${servers.map(s => `${s.name} (${s.scope})`).join(', ')}`)
  for (const server of servers) {
    const pkg = T.unpinned(server)
    if (pkg !== undefined) console.log(`  unpinned: ${server.name} runs ${pkg} at every start; pin a version (D33)`)
  }
  console.log("  park the ones this folder's tasks do not need: move them to the project that uses them, or switch them on per task")
}

function add(options) {
  const row = {
    date: localMinute(Date.now()),
    project: options.project,
    kind: options.kind,
    model: options.model,
    inTok: options.in,
    outTok: options.out,
  }
  appendLines(slash(options.ledger), [T.ledgerLine(row)])
}

function showLedger(options) {
  const n = options.n ?? 20
  const rows = T.parseLedger(read(slash(options.ledger)) ?? '')
  const selected = n === 0 ? [] : rows.slice(-n)
  if (selected.length === 0) {
    console.log('ledger: no runs yet')
    return
  }
  for (const row of selected) {
    console.log(`${row.date}  ${row.project}  ${row.kind}  ${row.model}  in ${row.inTok}  out ${row.outTok}`)
  }
}

export async function runTokens(args) {
  const parsed = parseArgs(args)
  if (parsed === undefined) {
    console.error('usage: lean-gate tokens [report|ledger]')
    process.exitCode = 2
    return
  }
  if (parsed.command === 'report') {
    report(parsed.options)
  } else if (parsed.command === 'add') {
    add(parsed.options)
  } else {
    showLedger(parsed.options)
  }
}
