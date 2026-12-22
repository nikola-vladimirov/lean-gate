/* global process, console, Buffer, setTimeout, clearTimeout, fetch, WebSocket */
// Drives a real Obsidian of its own for tests: its own data folder, its own small vault, its own debugging port, so the owner's
// Obsidian and vault are never touched. Kept from 5.0 card F0.
//   node probe/obs.mjs start <name> <port>        new scratch vault (kept when it exists), starts Obsidian, turns community plugins on
//   node probe/obs.mjs install <name> <port> <dir> [id]   copies main.js, manifest.json and styles.css from <dir>, enables, reloads
//   node probe/obs.mjs eval <name> <port> <js or @file>   runs it in the window (await allowed) and prints the value
//   node probe/obs.mjs shot <name> <port> <file.png>
//   node probe/obs.mjs stop <name> <port>
import { execFileSync, spawn } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'

const [cmd, name = 'main', port = '9333', arg = '', id = 'lean-gate'] = process.argv.slice(2)
const EXE = process.env.OBSIDIAN_EXE ?? 'C:/Program Files/Obsidian/Obsidian.exe'
const ROOT = resolve(process.env.LEAN_OBS_DIR ?? 'E:/Claude Sessions/.claude-tmp/obs', name)
const vault = join(ROOT, 'vault')
const data = join(ROOT, 'data')
const conf = join(vault, '.obsidian')
const VAULT_ID = 'aaaaaaaaaaaaaaaa'
const sleep = ms => new Promise(r => setTimeout(r, ms))

async function page() {
  const all = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()
  const p = all.find(x => x.type === 'page' && x.url.startsWith('app://obsidian.md'))
  if (p === undefined) throw new Error('no Obsidian window')
  return p.webSocketDebuggerUrl
}
async function call(method, params = {}) {
  const ws = new WebSocket(await page())
  await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = () => no(new Error('no connection')) })
  try {
    return await new Promise((ok, no) => {
      const stop = setTimeout(() => no(new Error(`${method}: no answer in 60 s`)), 60_000)
      ws.onmessage = m => {
        const r = JSON.parse(m.data)
        if (r.id !== 1) return
        clearTimeout(stop)
        if (r.error) no(new Error(r.error.message))
        else ok(r.result)
      }
      ws.send(JSON.stringify({ id: 1, method, params }))
    })
  } finally {
    ws.close()
  }
}
async function evaluate(js) {
  const r = await call('Runtime.evaluate', { expression: js, awaitPromise: true, returnByValue: true, replMode: true, userGesture: true })
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text)
  return r.result.value
}
async function ready() {
  for (let i = 0; i < 240; i++) {
    if (await evaluate('typeof app === "object" && app.workspace?.layoutReady === true').catch(() => false)) return
    await sleep(250)
  }
  throw new Error('Obsidian did not get ready in 60 s')
}

if (cmd === 'start') {
  mkdirSync(join(conf, 'plugins'), { recursive: true })
  mkdirSync(data, { recursive: true })
  if (!existsSync(join(vault, 'Note.md'))) writeFileSync(join(vault, 'Note.md'), '# Note\n\nA test note.\n')
  writeFileSync(join(data, 'obsidian.json'), JSON.stringify({ vaults: { [VAULT_ID]: { path: vault, ts: Date.now(), open: true } }, updateDisabled: true }))
  // The newest Obsidian this PC has downloaded, so the test runs the version the owner runs.
  const own = join(process.env.APPDATA ?? join(homedir(), 'AppData/Roaming'), 'obsidian')
  for (const f of existsSync(own) ? readdirSync(own).filter(f => /^obsidian-[\d.]+\.asar$/.test(f)) : []) if (!existsSync(join(data, f))) copyFileSync(join(own, f), join(data, f))
  const child = spawn(EXE, [`--user-data-dir=${data}`, `--remote-debugging-port=${port}`], { detached: true, stdio: 'ignore' })
  child.unref()
  writeFileSync(join(ROOT, 'pid'), String(child.pid))
  await sleep(1500)
  await ready()
  await evaluate(`localStorage.setItem("enable-plugin-" + app.appId, "true"); app.plugins.setEnable(true)`)
  // Off the visible screen, so nobody takes a test window for their own Obsidian. Screenshots over the port still work.
  await evaluate(`(() => { const w = window.electronWindow; w.unmaximize(); w.setPosition(-4000, 0); w.setSkipTaskbar(true) })()`)
  console.log(`vault ${vault}`)
} else if (cmd === 'install') {
  const to = join(conf, 'plugins', id)
  mkdirSync(to, { recursive: true })
  for (const f of ['main.js', 'manifest.json', 'styles.css']) if (existsSync(join(arg, f))) copyFileSync(join(arg, f), join(to, f))
  await evaluate(`(async () => { await app.plugins.loadManifests(); await app.plugins.disablePlugin(${JSON.stringify(id)}); await app.plugins.enablePluginAndSave(${JSON.stringify(id)}) })()`)
  console.log(await evaluate(`Object.keys(app.plugins.plugins).join(", ")`))
} else if (cmd === 'eval') {
  console.log(JSON.stringify(await evaluate(arg.startsWith('@') ? readFileSync(arg.slice(1), 'utf8') : arg), null, 2))
} else if (cmd === 'shot') {
  writeFileSync(arg, Buffer.from((await call('Page.captureScreenshot', { format: 'png' })).data, 'base64'))
  console.log(arg)
} else if (cmd === 'stop') {
  // Only the process this script started, with its children.
  execFileSync('taskkill', ['/PID', readFileSync(join(ROOT, 'pid'), 'utf8').trim(), '/T', '/F'], { stdio: 'inherit' })
} else {
  console.error('start | install | eval | shot | stop')
  process.exitCode = 2
}
