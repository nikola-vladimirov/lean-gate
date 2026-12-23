/* global app, require, setTimeout, document */
/* eslint-disable @typescript-eslint/no-require-imports -- the Obsidian window has require, and this runs there */
// Q2, typing: can one script in an isolated world look at the focused field (frames included) and write into it in the same go?
// Also Enter by real input, and whether bringing the tab to the front takes the keyboard from another pane.
//   node probe/obs.mjs eval E 9403 @probe/q2-type.js      (testsite.mjs on port 8765; a web viewer tab must be open)
await (async () => {
  const sleep = ms => new Promise(r => setTimeout(r, ms))
  const leaf = app.workspace.getLeavesOfType('webviewer')[0]
  const box = document.body.createEl('input', { type: 'text' })
  box.focus()
  await app.workspace.revealLeaf(leaf)
  const out = { focusKept: document.activeElement === box, focused: document.activeElement?.tagName }
  box.remove()
  const view = leaf.view.containerEl.querySelector('webview')
  await view.loadURL('http://127.0.0.1:8765/')
  const wc = require('electron').remote.webContents.fromId(view.getWebContentsId())
  const iso = code => wc.executeJavaScriptInIsolatedWorld(777, [{ code }])
  out.sameFrame = await iso(`(() => {
    const f = document.querySelector('iframe[title="same site frame"]')
    const d = f.contentDocument
    d.getElementById('ft').focus()
    const top = document.activeElement.tagName
    const inner = d.activeElement.tagName + ' ' + d.activeElement.id
    const ok = d.execCommand('insertText', false, 'in a frame')
    return { top, inner, ok, value: d.getElementById('ft').value }
  })()`)
  out.nameField = await iso(`(() => { const el = document.getElementById('name'); el.focus(); return { ok: document.execCommand('insertText', false, 'Ada'), value: el.value, type: el.type, autocomplete: el.getAttribute('autocomplete') } })()`)
  view.focus()
  view.sendInputEvent({ type: 'keyDown', keyCode: 'Return' })
  view.sendInputEvent({ type: 'char', keyCode: '\r' })
  view.sendInputEvent({ type: 'keyUp', keyCode: 'Return' })
  await sleep(500)
  out.enterSubmitted = await iso(`document.getElementById('out').textContent`)
  out.shadow = await iso(`(() => { const h = document.getElementById('host'); return { shadowRoot: h.shadowRoot === null ? 'null' : 'open' } })()`)
  out.pass = await iso(`(() => { const el = document.getElementById('pass'); el.focus(); return document.activeElement.type })()`)
  return out
})()
