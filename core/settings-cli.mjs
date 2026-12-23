// lean-gate settings (D51): the 4 tabs as a printout, a terminal menu, scriptable get and set, and a local web page. All of
// them read and write the global lean-gate.json, so they never disagree.
/* eslint-disable security/detect-non-literal-fs-filename -- the only paths are the user's own CLAUDE_CONFIG_DIR files */
/* eslint-disable security/detect-object-injection -- indexes are tab numbers or keys the field table has validated */
import * as fs from 'node:fs'
import * as http from 'node:http'
import * as os from 'node:os'
import * as path from 'node:path'
import * as readline from 'node:readline'
import { Buffer } from 'node:buffer'
import { randomBytes, timingSafeEqual } from 'node:crypto'
import { clearTimeout, setTimeout } from 'node:timers'
import { URL } from 'node:url'
import * as S from './dist/settings.js'
import { TABS } from './dist/tabs.js'
import { globalWithLean, settingsCheck, writeSettings } from './vault-cli.mjs'

const slash = p => p.replace(/\\/g, '/')
const join = (...parts) => slash(path.join(...parts))
const isObject = value => typeof value === 'object' && value !== null && !Array.isArray(value)
const show = value => (value === undefined ? '(unset)' : value === '' ? '""' : String(value))

function readText(file) {
  try {
    return fs.readFileSync(file, 'utf8')
  } catch {
    return undefined
  }
}

function readGlobal(file) {
  const raw = readText(file)
  if (raw === undefined) return {}
  try {
    const value = JSON.parse(raw)
    return isObject(value) ? value : {}
  } catch {
    return {}
  }
}

function stamp(now) {
  const pad = n => String(n).padStart(2, '0')
  return `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`
}

// Same file, backup and temp-file-then-rename as `lean-gate mode`; a second backup in one second gets a -n suffix.
function writeGlobal(paths, json) {
  let backup
  if (fs.existsSync(paths.globalFile)) {
    let current
    try {
      current = JSON.parse(readText(paths.globalFile) ?? '')
    } catch {
      current = undefined
    }
    if (!isObject(current)) return { ok: false, error: 'lean-gate.json is not a JSON object; fix it by hand first' }
    fs.mkdirSync(paths.backups, { recursive: true })
    const base = join(paths.backups, `lean-gate.json.${stamp(new Date())}`)
    backup = base
    for (let n = 1; fs.existsSync(backup); n++) backup = `${base}-${n}`
    fs.copyFileSync(paths.globalFile, backup)
  }
  fs.mkdirSync(slash(path.dirname(paths.globalFile)), { recursive: true })
  const temporary = `${paths.globalFile}.lean-gate-tmp`
  fs.writeFileSync(temporary, `${JSON.stringify(json, null, 2)}\n`, 'utf8')
  fs.renameSync(temporary, paths.globalFile)
  return { ok: true, backup }
}

// The settings as lean-gate reads them here: `_lean/` first, then lean-gate.json (4.0 P1).
const effective = file => globalWithLean(readGlobal(file), process.cwd())

// Validate, apply and write one key. No change means no write. A key `_lean/` holds goes into its md file (5.0 E7).
function change(paths, key, raw) {
  const json = readGlobal(paths.globalFile)
  // Checked against what is in effect (`_lean/` first): the owner's modes and rules may be there.
  const before = effective(paths.globalFile)
  const checked = S.validate(key, raw, before)
  if (!checked.ok) return checked
  const after = S.apply(before, key, checked.value)
  if (JSON.stringify(after) === JSON.stringify(before)) return { ok: true, value: checked.value, changed: false }
  let done
  try {
    done = writeSettings(process.cwd(), json, before, after)
  } catch (error) {
    return { ok: false, error: error.message }
  }
  if (JSON.stringify(done.json) === JSON.stringify(json)) return { ok: true, value: checked.value, changed: true, files: done.files }
  const written = writeGlobal(paths, done.json)
  if (!written.ok) return written
  return { ok: true, value: checked.value, changed: true, files: done.files, backup: written.backup }
}

const saved = (key, result) => {
  const where = !result.changed ? 'unchanged' : result.files?.length > 0 ? `in ${result.files.join(', ')}` : result.backup === undefined ? 'new file' : `backup ${result.backup}`
  return `settings: ${key} = ${show(result.value)} (${where})`
}

function usage() {
  for (const line of [
    'lean-gate settings [--tab status|work|project|rules] [--advanced]',
    'lean-gate settings get <key>',
    'lean-gate settings set <key> <value>',
    'lean-gate settings check',
    'lean-gate settings --web [--port <n>]',
  ]) console.error(line)
  process.exitCode = 2
}

// ---- Print

function printItem(item) {
  if (item.rows.length === 0) {
    console.log(`  ${item.label}: ${item.line}`)
    return
  }
  console.log(`  ${item.label}`)
  for (const row of item.rows) {
    const tag = row.source === 'default' ? ' (default)' : row.source === 'invalid' ? ` (file has ${row.bad}; the default applies)` : ''
    console.log(`    ${row.key} = ${show(row.value)}${tag}  [${row.allowed}]`)
  }
  if (item.line !== '') console.log(`    more: ${item.line}`)
}

function printView(paths, tabId, advanced) {
  const view = S.view(effective(paths.globalFile), advanced)
  console.log(`lean-gate settings (${paths.globalFile}), ${advanced ? 'Advanced' : 'Simple'} view${advanced ? '' : ': --advanced shows everything'}`)
  console.log('Top row')
  for (const item of view.top) printItem(item)
  for (const tab of view.tabs) {
    if (tabId !== undefined && tab.id !== tabId) continue
    console.log(tab.title)
    for (const item of tab.items) printItem(item)
  }
}

// ---- Terminal menu. `io` is { ask(prompt) -> text or undefined at the end of input, out(line) }.

export async function runMenu(paths, io, start, advanced) {
  const { ask, out } = io
  let tab = start
  let adv = advanced
  for (;;) {
    if (tab === undefined) {
      out(`Settings, ${adv ? 'Advanced' : 'Simple'} view`)
      TABS.forEach((t, i) => out(`  ${i + 1}  ${t.title}`))
      out(`  a  switch to ${adv ? 'Simple' : 'Advanced'}`)
      const answer = ((await ask('tab number, a or q: ')) ?? 'q').trim().toLowerCase()
      if (answer === 'q') return
      if (answer === 'a') adv = !adv
      else if (/^\d+$/.test(answer) && TABS[Number(answer) - 1] !== undefined) tab = TABS[Number(answer) - 1].id
      else out('not a tab')
      continue
    }
    const view = S.view(effective(paths.globalFile), adv)
    const shown = view.tabs.find(t => t.id === tab)
    const rows = []
    out(shown.title)
    for (const item of [...view.top, ...shown.items]) {
      if (item.rows.length === 0) {
        out(`  ${item.label}: ${item.line}`)
        continue
      }
      out(`  ${item.label}`)
      for (const row of item.rows) {
        rows.push(row)
        out(`    [${rows.length}] ${row.key} = ${show(row.value)}  [${row.allowed}]`)
      }
      if (item.line !== '') out(`    more: ${item.line}`)
    }
    const answer = ((await ask('number to change, b for the tabs, q to quit: ')) ?? 'q').trim().toLowerCase()
    if (answer === 'q') return
    if (answer === 'b') {
      tab = undefined
      continue
    }
    const row = /^\d+$/.test(answer) ? rows[Number(answer) - 1] : undefined
    if (row === undefined) {
      out('not a number from the list')
      continue
    }
    const text = row.kind === 'text' ? ' (- for empty)' : ''
    const typed = await ask(`${row.key} [${row.allowed}]${text}, an empty line cancels: `)
    if (typed === undefined) return
    if (typed.trim() === '') continue
    const value = typed.trim() === '-' && row.kind === 'text' ? '' : typed.trim()
    const checked = S.validate(row.key, value, effective(paths.globalFile))
    if (!checked.ok) {
      out(`not saved: ${checked.error}`)
      continue
    }
    const yes = ((await ask(`write ${row.key} = ${show(checked.value)}? (y/N): `)) ?? 'n').trim().toLowerCase()
    if (yes !== 'y') {
      out('not written')
      continue
    }
    const result = change(paths, row.key, value)
    out(result.ok ? saved(row.key, result) : `not saved: ${result.error}`)
  }
}

// Lines through a queue, so piped input and the end of input behave the same as a terminal.
function terminalIo() {
  const rl = readline.createInterface({ input: process.stdin, terminal: false })
  const queue = []
  let waiting
  let closed = false
  rl.on('line', line => {
    if (waiting === undefined) queue.push(line)
    else {
      const resolve = waiting
      waiting = undefined
      resolve(line)
    }
  })
  rl.on('close', () => {
    closed = true
    if (waiting !== undefined) waiting(undefined)
    waiting = undefined
  })
  return {
    ask: prompt => {
      process.stdout.write(prompt)
      if (queue.length > 0) return Promise.resolve(queue.shift())
      return closed ? Promise.resolve(undefined) : new Promise(resolve => { waiting = resolve })
    },
    out: line => console.log(line),
    close: () => rl.close(),
  }
}

// ---- Web page

const CSP = "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"
const IDLE_MS = 30 * 60 * 1000

const PAGE_CSS = `:root { color-scheme: light dark; --bg: #ffffff; --fg: #1b1b1b; --muted: #595959; --line: #cfcfcf; --accent: #0b5cad; }
@media (prefers-color-scheme: dark) { :root { --bg: #16181a; --fg: #e8e8e8; --muted: #a3a3a3; --line: #3b3f43; --accent: #7db8ff; } }
body { margin: 0 auto; padding: 16px; max-width: 52rem; background: var(--bg); color: var(--fg); font: 16px/1.5 system-ui, sans-serif; }
h1 { font-size: 1.4rem; margin: 0 0 8px; }
h2 { font-size: 1.05rem; margin: 20px 0 6px; }
header { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; }
nav { display: flex; flex-wrap: wrap; gap: 8px; margin: 12px 0; }
button.tab { font: inherit; padding: 6px 14px; border: 1px solid var(--line); border-radius: 6px; background: transparent; color: var(--fg); cursor: pointer; }
button.tab.on { border-color: var(--accent); color: var(--accent); font-weight: 600; }
section { border-top: 1px solid var(--line); padding: 4px 0 8px; }
.row { display: grid; grid-template-columns: 1fr; gap: 2px; padding: 6px 0; }
.row label { font-weight: 600; }
.row small, .line, .badge { color: var(--muted); }
select, input[type=text], input[type=number] { font: inherit; padding: 4px 8px; max-width: 100%; box-sizing: border-box; border: 1px solid var(--line); border-radius: 6px; background: var(--bg); color: var(--fg); }
code { font-family: ui-monospace, monospace; }
#msg { min-height: 1.5em; color: var(--accent); }
`

const PAGE_JS = `(function () {
  'use strict'
  var token = new URLSearchParams(location.search).get('token') || ''
  var state = { view: null, tab: 'status', advanced: false }
  var root = document.getElementById('app')
  var msg = document.getElementById('msg')

  function el(tag, text, cls) {
    var e = document.createElement(tag)
    if (text !== undefined) e.textContent = text
    if (cls) e.className = cls
    return e
  }

  function api(method, body) {
    return fetch('/api/settings', {
      method: method,
      headers: { 'X-Lean-Token': token, 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body)
    }).then(function (r) {
      return r.text().then(function (t) {
        var j
        try { j = JSON.parse(t) } catch (e) { j = { error: t } }
        return { ok: r.ok, body: j }
      })
    })
  }

  function save(key, value) {
    msg.textContent = 'Saving ' + key + '...'
    api('POST', { key: key, value: value }).then(function (r) {
      if (r.ok) {
        state.view = r.body.view
        msg.textContent = key + (r.body.changed ? ' saved' : ' unchanged')
      } else {
        msg.textContent = 'Not saved: ' + (r.body.error || 'error')
      }
      render()
    }).catch(function () { msg.textContent = 'Not saved: the server is gone' })
  }

  function control(row) {
    var c
    if (row.choices.length > 0) {
      c = document.createElement('select')
      row.choices.forEach(function (v) {
        var o = document.createElement('option')
        o.value = v
        o.textContent = v
        c.appendChild(o)
      })
    } else {
      c = document.createElement('input')
      c.type = row.kind === 'int' ? 'number' : 'text'
      if (row.kind === 'int') { c.min = row.min; c.max = row.max; c.step = 1 }
    }
    c.value = row.value
    c.addEventListener('change', function () { save(row.key, c.value) })
    return c
  }

  function section(items) {
    items.forEach(function (item) {
      if (item.advanced && !state.advanced) return
      var s = el('section')
      s.appendChild(el('h2', item.label + (item.advanced ? ' (Advanced)' : '')))
      item.rows.forEach(function (row, i) {
        var d = el('div', undefined, 'row')
        var id = 'f-' + item.id + '-' + i
        var l = el('label', row.label)
        l.htmlFor = id
        d.appendChild(l)
        var c = control(row)
        c.id = id
        d.appendChild(c)
        var note = row.key + ', ' + row.allowed
        if (row.source === 'default') note += ', default'
        if (row.source === 'invalid') note += ', the file has ' + row.bad + ' so the default applies'
        d.appendChild(el('small', note))
        s.appendChild(d)
      })
      if (item.line) s.appendChild(el('p', (item.rows.length ? 'More: ' : '') + item.line, 'line'))
      root.appendChild(s)
    })
  }

  function render() {
    root.textContent = ''
    var head = el('header')
    head.appendChild(el('h1', 'lean-gate settings'))
    var sw = el('label')
    var box = document.createElement('input')
    box.type = 'checkbox'
    box.checked = state.advanced
    box.addEventListener('change', function () { state.advanced = box.checked; render() })
    sw.appendChild(box)
    sw.appendChild(document.createTextNode(' Advanced (show everything)'))
    head.appendChild(sw)
    root.appendChild(head)
    var nav = el('nav')
    nav.setAttribute('aria-label', 'Tabs')
    state.view.tabs.forEach(function (t) {
      var b = el('button', t.title, t.id === state.tab ? 'tab on' : 'tab')
      b.type = 'button'
      if (t.id === state.tab) b.setAttribute('aria-current', 'page')
      b.addEventListener('click', function () { state.tab = t.id; render() })
      nav.appendChild(b)
    })
    root.appendChild(nav)
    root.appendChild(el('p', 'Top row, shown on every tab', 'badge'))
    section(state.view.top)
    var tab = state.view.tabs.filter(function (t) { return t.id === state.tab })[0]
    if (tab) section(tab.items)
  }

  api('GET').then(function (r) {
    if (!r.ok) { msg.textContent = 'Cannot load: ' + (r.body.error || 'forbidden'); return }
    state.view = r.body
    render()
  }).catch(function () { msg.textContent = 'Cannot load: the server is gone' })
})()
`

const pageHtml = token => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>lean-gate settings</title>
<link rel="stylesheet" href="/app.css?token=${token}">
</head>
<body>
<main id="app"></main>
<p id="msg" role="status"></p>
<script src="/app.js?token=${token}"></script>
</body>
</html>
`

const send = (res, status, type, body) => {
  res.writeHead(status, {
    'Content-Type': `${type}; charset=utf-8`,
    'Content-Security-Policy': CSP,
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': 'no-store',
    'Referrer-Policy': 'no-referrer',
  })
  res.end(body)
}
const sendJson = (res, status, data) => send(res, status, 'application/json', JSON.stringify(data))

// The body as text, or undefined past the cap (the rest is dropped, never stored).
function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = []
    let size = 0
    req.on('data', chunk => {
      size += chunk.length
      if (size <= S.MAX_BODY) chunks.push(chunk)
    })
    req.on('end', () => resolve(size > S.MAX_BODY ? undefined : Buffer.concat(chunks).toString('utf8')))
    req.on('error', reject)
  })
}

const equal = (a, b) => {
  const x = Buffer.from(a)
  const y = Buffer.from(b)
  return x.length === y.length && timingSafeEqual(x, y)
}

function serve(paths, port) {
  const token = randomBytes(32).toString('hex')
  const ctx = { port: 0, token, equal }
  let idle
  let stop = () => {}
  const touch = () => {
    clearTimeout(idle)
    idle = setTimeout(() => stop('idle for 30 minutes'), IDLE_MS)
  }

  const handle = async (req, res) => {
    const url = new URL(req.url ?? '/', 'http://127.0.0.1')
    const verdict = S.guard({
      method: req.method ?? '',
      path: url.pathname,
      host: req.headers.host,
      origin: req.headers.origin,
      contentType: req.headers['content-type'],
      headerToken: req.headers['x-lean-token'],
      queryToken: url.searchParams.get('token') ?? undefined,
    }, ctx)
    if (!verdict.ok) return send(res, verdict.status, 'text/plain', verdict.why)
    touch()

    if (req.method === 'GET' && url.pathname === '/') return send(res, 200, 'text/html', pageHtml(token))
    if (req.method === 'GET' && url.pathname === '/app.js') return send(res, 200, 'text/javascript', PAGE_JS)
    if (req.method === 'GET' && url.pathname === '/app.css') return send(res, 200, 'text/css', PAGE_CSS)
    if (url.pathname !== '/api/settings') return send(res, 404, 'text/plain', 'not found')

    if (req.method === 'GET') return sendJson(res, 200, S.view(effective(paths.globalFile), true))
    const body = await readBody(req)
    if (body === undefined) return sendJson(res, 413, { error: 'body is over 16 KB' })
    const parsed = S.parseChange(body)
    if (!parsed.ok) return sendJson(res, 400, { error: parsed.error })
    const result = change(paths, parsed.key, parsed.value)
    if (!result.ok) return sendJson(res, 400, { error: result.error })
    return sendJson(res, 200, { changed: result.changed, view: S.view(effective(paths.globalFile), true) })
  }

  const server = http.createServer((req, res) => {
    handle(req, res).catch(() => {
      if (!res.headersSent) send(res, 500, 'text/plain', 'error')
      else res.end()
    })
  })

  return new Promise((resolve, reject) => {
    const onSigint = () => stop('Ctrl+C')
    stop = why => {
      clearTimeout(idle)
      process.off('SIGINT', onSigint)
      server.close(() => {
        console.log(`settings page stopped: ${why}`)
        resolve()
      })
      server.closeAllConnections()
    }
    server.once('error', reject)
    server.listen(port, '127.0.0.1', () => {
      ctx.port = server.address().port
      process.on('SIGINT', onSigint)
      touch()
      console.log(`http://127.0.0.1:${ctx.port}/?token=${token}`)
      console.log('lean-gate settings: this link is the only way in; Ctrl+C stops it, and it stops by itself after 30 minutes idle')
    })
  })
}

// ---- Entry

function parseFlags(args) {
  const options = { tab: undefined, advanced: false, web: false, port: undefined }
  for (let i = 0; i < args.length; i++) {
    const arg = args[i]
    if (arg === '--advanced') options.advanced = true
    else if (arg === '--web') options.web = true
    else if (arg === '--tab' && i + 1 < args.length) options.tab = args[++i]
    else if (arg === '--port' && i + 1 < args.length) options.port = args[++i]
    else return undefined
  }
  if (options.tab !== undefined && !TABS.some(t => t.id === options.tab)) return undefined
  if (options.port !== undefined && (!options.web || !/^\d{1,5}$/.test(options.port) || Number(options.port) > 65535)) return undefined
  if (options.web && (options.tab !== undefined || options.advanced)) return undefined
  return options
}

export async function runSettings(args) {
  const claudeDir = slash(process.env.CLAUDE_CONFIG_DIR || path.join(slash(os.homedir()), '.claude'))
  const paths = { globalFile: join(claudeDir, 'lean-gate.json'), backups: join(claudeDir, 'lean-gate', 'backups') }

  if (args[0] === 'get' && args.length === 2) {
    const row = S.lookup(effective(paths.globalFile), args[1])
    if (row === undefined) {
      console.error(`unknown key ${args[1]} (lean-gate settings lists them)`)
      process.exitCode = 1
      return
    }
    if (row.source === 'invalid') console.error(`settings: ${row.key} in the file is ${row.bad}, so the default applies`)
    console.log(row.value)
    return
  }
  if (args[0] === 'check' && args.length === 1) {
    const { problems, lines } = settingsCheck()
    for (const line of lines) console.log(line)
    if (problems.length > 0) process.exitCode = 1
    return
  }
  if (args[0] === 'set' && args.length === 3) {
    const result = change(paths, args[1], args[2])
    if (result.ok) console.log(saved(args[1], result))
    else {
      console.error(`settings: ${args[1]} not changed: ${result.error}`)
      process.exitCode = 1
    }
    return
  }

  const options = parseFlags(args)
  if (options === undefined) return usage()
  if (options.web) {
    await serve(paths, options.port === undefined ? 0 : Number(options.port))
    return
  }
  if (process.stdin.isTTY && process.stdout.isTTY) {
    const io = terminalIo()
    try {
      await runMenu(paths, io, options.tab, options.advanced)
    } finally {
      io.close()
    }
    return
  }
  printView(paths, options.tab, options.advanced)
}
