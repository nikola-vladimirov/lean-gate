/* global app, setTimeout */
// Q3: can a plugin open a tab of the Terminal plugin with its own command and folder, and read what it prints?
//   node probe/obs.mjs eval E 9403 @probe/q3-terminal.js      (the Terminal plugin installed and on)
await (async () => {
  const sleep = ms => new Promise(r => setTimeout(r, ms))
  const type = 'terminal:terminal'
  const cwd = app.vault.adapter.getBasePath()
  app.workspace.getLeavesOfType(type).forEach(l => l.detach())
  const front = app.workspace.getLeaf(false)
  await front.openFile(app.vault.getFiles()[0])
  const profile = {
    type: 'integrated',
    name: 'probe',
    executable: 'powershell.exe',
    args: ['-NoProfile', '-NoLogo', '-Command', "Write-Output ('cwd ' + (Get-Location).Path); 1..3 | ForEach-Object { Write-Output ('line ' + $_); Start-Sleep -Milliseconds 700 }; exit 3"],
    platforms: { win32: true },
    pythonExecutable: '',
    win32Backend: 'conpty',
    restoreHistory: false,
  }
  const open = async active => {
    const leaf = app.workspace.getLeaf('tab')
    app.workspace.setActiveLeaf(front)
    await leaf.setViewState({ type, active, state: { [type]: { cwd, focus: false, profile, profileSourceId: null, serial: null, userTitle: 'probe ' + (active ? 'shown' : 'behind') } } })
    return leaf
  }
  const read = leaf => {
    const term = leaf.view.emulator?.terminal
    if (!term) return undefined
    const b = term.buffer.active
    const lines = []
    for (let i = 0; i < b.length; i++) lines.push(b.getLine(i)?.translateToString(true) ?? '')
    return lines.join('\n').replace(/\n+$/, '')
  }
  const out = {}
  for (const [name, active] of [['behind', false], ['shown', true]]) {
    const leaf = await open(active)
    if (active) await app.workspace.revealLeaf(leaf)
    else await app.workspace.revealLeaf(front)
    let emulator
    for (let i = 0; i < 40 && !(emulator = leaf.view.emulator); i++) await sleep(250)
    out[name] = { viewType: leaf.view.getViewType(), emulator: !!emulator, visible: leaf.view.containerEl.isShown() }
    if (!emulator) continue
    const pty = await emulator.pseudoterminal
    out[name].ptyKeys = Object.keys(pty)
    out[name].exit = await Promise.race([pty.onExit, sleep(20000).then(() => 'no exit in 20 s')]).catch(e => 'error ' + e.message)
    await sleep(500)
    out[name].text = read(leaf)
    out[name].tabStillOpen = app.workspace.getLeavesOfType(type).includes(leaf)
    out[name].title = leaf.view.getDisplayText()
  }
  return out
})()
