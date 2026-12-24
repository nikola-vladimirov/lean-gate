/* global process, console, setTimeout */
// How late is a card seen (G10)? Starts an Obsidian of its own (probe/obs.mjs) with a built plugin, a stand-in chat agent
// (probe/g10-agent.mjs) and a long chat, then asks while text streams, and prints the numbers probe/g10-page.js took.
//   node probe/g10.mjs <folder with main.js, manifest.json, styles.css> [history] [asks] [--keep]
// It writes the plugin and its settings into that scratch vault's plugin folder. Run from obsidian/, with the Obsidian lock taken.
// LEAN_OBS_DIR moves the scratch vault; --keep leaves Obsidian running.
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const root = resolve(process.env.LEAN_OBS_DIR ?? 'E:/Claude Sessions/.claude-tmp/obs')
const NAME = 'dock'
const PORT = '9503'
const keep = process.argv.includes('--keep')
const [build, history = '300', asks = '8'] = process.argv.slice(2).filter(a => a !== '--keep')
if (build === undefined || !existsSync(join(build, 'main.js'))) throw new Error('give the folder with the built main.js')

const obs = (cmd, ...args) => execFileSync(process.execPath, [join(here, 'obs.mjs'), cmd, NAME, PORT, ...args], { env: { ...process.env, LEAN_OBS_DIR: root }, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] })
let n = 0
const run = js => {
  const file = join(root, `g10-eval-${++n}.js`)
  writeFileSync(file, js)
  return JSON.parse(obs('eval', `@${file}`))
}
const sleep = ms => new Promise(r => setTimeout(r, ms))
async function until(what, js, ms) {
  const end = Date.now() + ms
  while (run(js) !== true) {
    if (Date.now() > end) throw new Error(`gave up waiting for ${what}`)
    await sleep(1000)
  }
}

mkdirSync(root, { recursive: true })
console.log(obs('start').trim())
try {
  // obs.mjs keeps the window off the screen, where Chromium stops drawing it: frames must go on, or nothing can be timed.
  run(`window.electronWindow.webContents.setBackgroundThrottling(false); window.electronWindow.setSize(1440, 900); 'unthrottled'`)
  const plugin = join(root, NAME, 'vault', '.obsidian', 'plugins', 'lean-gate')
  mkdirSync(plugin, { recursive: true })
  const agent = { id: 'fake', name: 'Fake', command: process.execPath, args: [join(here, 'g10-agent.mjs')], keyVars: [], enabled: true, pools: ['account'] }
  writeFileSync(join(plugin, 'data.json'), JSON.stringify({ chatAgents: [agent], defaultAgent: 'fake' }, null, 2))
  console.log(obs('install', resolve(build)).trim())
  console.log(run(readFileSync(join(here, 'g10-page.js'), 'utf8')))
  run(`await app.plugins.plugins['lean-gate'].chatHost.openChat({ agentId: 'fake', cwd: app.vault.adapter.getBasePath() }); 'opened'`)
  await until('the chat to start', `__g10.conv().info().sessionId !== undefined`, 30_000)
  console.log('visibility', run('__g10.watch()'))
  const t = Date.now()
  run(`__g10.done = false; __g10.conv().send('history ${Number(history)}').then(() => (__g10.done = true)); 'started'`)
  await until('the long chat', '__g10.done', 300_000)
  await sleep(1500)
  console.log(`long chat in ${Date.now() - t} ms:`, run(`({ rows: __g10.view().contentEl.querySelectorAll('.lgc-chat-tool').length, messages: __g10.view().contentEl.querySelectorAll('.lgc-chat-agent').length, nodes: __g10.view().contentEl.querySelectorAll('*').length })`))
  for (const what of ['stream', 'confirm']) {
    run('__g10.reset()')
    run(`__g10.done = false; __g10.conv().send('${what} ${Number(asks)}').then(() => (__g10.done = true)); 'started'`)
    await until(`the ${what} turn`, '__g10.done', 600_000)
    await sleep(500)
    console.log(what, JSON.stringify(run('__g10.result()')))
  }
} finally {
  if (!keep) obs('stop')
}
