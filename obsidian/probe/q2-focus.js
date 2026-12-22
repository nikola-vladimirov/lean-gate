/* global app, require, setTimeout, document */
/* eslint-disable @typescript-eslint/no-require-imports -- the Obsidian window has require, and this runs there */
// Q2, the owner's keyboard: do real clicks and an Enter reach the page while the focus stays in another pane, and does a click take it?
//   node probe/obs.mjs eval E 9403 @probe/q2-focus.js      (testsite.mjs on port 8765)
await (async () => {
  const sleep = ms => new Promise(r => setTimeout(r, ms))
  if (!app.internalPlugins.plugins.webviewer.enabled) await app.internalPlugins.plugins.webviewer.enable(true)
  let leaf = app.workspace.getLeavesOfType('webviewer')[0]
  if (!leaf) {
    leaf = app.workspace.getLeaf('tab')
    await leaf.setViewState({ type: 'webviewer', active: false, state: { url: 'http://127.0.0.1:8765/', navigate: true } })
  }
  await app.workspace.revealLeaf(leaf)
  await sleep(1500)
  const view = leaf.view.containerEl.querySelector('webview')
  await view.loadURL('http://127.0.0.1:8765/')
  const wc = require('electron').remote.webContents.fromId(view.getWebContentsId())
  const iso = code => wc.executeJavaScriptInIsolatedWorld(1007, [{ code }])
  const box = document.body.createEl('input', { type: 'text' })
  box.focus()
  const at = await iso(`(() => { const r = document.getElementById('count').getBoundingClientRect(); return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) } })()`)
  for (const type of ['mouseDown', 'mouseUp']) view.sendInputEvent({ type, x: at.x, y: at.y, button: 'left', clickCount: 1 })
  await sleep(500)
  const out = { clicked: await iso(`document.getElementById('count').textContent`), hostFocusAfterClick: document.activeElement === box ? 'kept' : document.activeElement.tagName }
  box.focus()
  await iso(`(() => { const el = document.getElementById('name'); el.focus(); document.execCommand('insertText', false, 'Bo') })()`)
  for (const type of ['keyDown', 'char', 'keyUp']) view.sendInputEvent({ type, keyCode: type === 'char' ? '\r' : 'Return' })
  await sleep(500)
  out.enterWithoutFocus = await iso(`document.getElementById('out').textContent`)
  out.hostFocusAfterEnter = document.activeElement === box ? 'kept' : document.activeElement.tagName
  // The same click as page events from the isolated world: the focus should stay where it is.
  box.focus()
  out.pageClick = await iso(`(() => { const el = document.getElementById('count'); const o = { bubbles: true, cancelable: true, composed: true, view: window, button: 0 }; el.dispatchEvent(new PointerEvent('pointerdown', o)); el.dispatchEvent(new MouseEvent('mousedown', o)); el.focus(); el.dispatchEvent(new PointerEvent('pointerup', o)); el.dispatchEvent(new MouseEvent('mouseup', o)); el.click(); return el.textContent })()`)
  await sleep(300)
  out.hostFocusAfterPageClick = document.activeElement === box ? 'kept' : document.activeElement.tagName
  out.zoom = view.getZoomFactor()
  out.inner = await iso('window.innerWidth')
  out.shot = (await view.capturePage()).getSize()
  box.remove()
  return out
})()
