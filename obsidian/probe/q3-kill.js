/* global app, require, setTimeout, Buffer */
/* eslint-disable @typescript-eslint/no-require-imports -- the Obsidian window has require, and this runs there */
// Q3, the end of a run: an encoded command (no quoting to get wrong), the process keeps running behind another tab, and closing the tab
// ends it, its own child processes included. Scrollback: how many of 3000 lines can still be read.
//   node probe/obs.mjs eval E 9403 @probe/q3-kill.js
await (async () => {
  const sleep = ms => new Promise(r => setTimeout(r, ms))
  const type = 'terminal:terminal'
  const { execFileSync } = require('child_process')
  const alive = pid => execFileSync('tasklist', ['/FI', 'PID eq ' + pid, '/NH']).toString().includes(String(pid))
  app.workspace.getLeavesOfType(type).forEach(l => l.detach())
  const front = app.workspace.getLeaf(false)
  const script = "Write-Output ('shell ' + $PID); $c = Start-Process -PassThru -NoNewWindow powershell -ArgumentList '-NoProfile','-Command','Start-Sleep 60'; Write-Output ('child ' + $c.Id); 1..3000 | ForEach-Object { 'row ' + $_ }; Start-Sleep 60"
  const profile = { type: 'integrated', name: 'probe', executable: 'powershell.exe', args: ['-NoLogo', '-NoProfile', '-EncodedCommand', Buffer.from(script, 'utf16le').toString('base64')], platforms: { win32: true }, pythonExecutable: '', win32Backend: 'conpty', restoreHistory: false, terminalOptions: { documentOverride: null, scrollback: 10000 } }
  const leaf = app.workspace.getLeaf('tab')
  const t0 = Date.now()
  await leaf.setViewState({ type, active: false, state: { [type]: { cwd: app.vault.adapter.getBasePath(), focus: false, profile, profileSourceId: null, serial: null, userTitle: 'probe kill' } } })
  await app.workspace.revealLeaf(leaf)
  let emulator
  for (let i = 0; i < 80 && !(emulator = leaf.view.emulator); i++) await sleep(250)
  const out = { emulatorAfterMs: Date.now() - t0, emulator: !!emulator }
  if (!emulator) return out
  await app.workspace.revealLeaf(front)
  const term = emulator.terminal
  const read = () => { const b = term.buffer.active; const l = []; for (let i = 0; i < b.length; i++) l.push(b.getLine(i).translateToString(true)); return l.join('\n').replace(/\n+$/, '') }
  for (let i = 0; i < 60 && !read().includes('row 3000'); i++) await sleep(250)
  const text = read()
  const lines = text.split('\n')
  out.behind = { visible: leaf.view.containerEl.isShown(), lines: lines.length, first: lines.slice(0, 3), last: lines.at(-1) }
  const shell = Number(/shell (\d+)/.exec(text)?.[1])
  const child = Number(/child (\d+)/.exec(text)?.[1])
  out.before = { shell: alive(shell), child: alive(child), options: term.options.scrollback }
  leaf.detach()
  await sleep(3000)
  out.afterClose = { shell: alive(shell), child: alive(child), textStillReadable: read().includes('row 3000') }
  return out
})()
