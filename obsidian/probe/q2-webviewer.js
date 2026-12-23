/* global app, require, setTimeout */
/* eslint-disable @typescript-eslint/no-require-imports -- the Obsidian window has require, and this runs there */
// Q2: can a plugin drive Obsidian's own web viewer? Run it in a test Obsidian with the site of testsite.mjs on port 8765:
//   node probe/obs.mjs eval E 9403 @probe/q2-webviewer.js
await (async () => {
  const core = app.internalPlugins.plugins.webviewer
  if (!core.enabled) await core.enable(true)
  const sleep = ms => new Promise(r => setTimeout(r, ms))
  const leaf = app.workspace.getLeaf('tab')
  await leaf.setViewState({ type: 'webviewer', active: true, state: { url: 'http://127.0.0.1:8765/', navigate: true } })
  // Before dom-ready every method of the element throws, so readiness is asked with a try.
  const ready = el => { try { return el.getURL().startsWith('http') && !el.isLoading() } catch { return false } }
  let view
  for (let i = 0; i < 80; i++) {
    view = leaf.view.containerEl.querySelector('webview')
    if (view && ready(view)) break
    await sleep(250)
  }
  const out = { viewType: leaf.view.getViewType(), element: view?.tagName, methods: ['executeJavaScript', 'capturePage', 'sendInputEvent', 'getURL', 'insertText', 'loadURL', 'getWebContentsId'].filter(m => typeof view?.[m] === 'function') }
  out.url = view.getURL()
  out.text = (await view.executeJavaScript('document.body.innerText')).slice(0, 120)
  const shot = await view.capturePage()
  out.shot = { empty: shot.isEmpty(), size: shot.getSize() }
  // A click by real input events on the button, then its text.
  const box = await view.executeJavaScript('(() => { const r = document.getElementById("count").getBoundingClientRect(); return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) } })()')
  view.focus()
  for (const type of ['mouseDown', 'mouseUp']) view.sendInputEvent({ type, x: box.x, y: box.y, button: 'left', clickCount: 1 })
  await sleep(300)
  out.clickByInput = await view.executeJavaScript('document.getElementById("count").textContent')
  // Typing by real input events into the focused field.
  await view.executeJavaScript('document.getElementById("name").focus()')
  for (const keyCode of 'ab') view.sendInputEvent({ type: 'char', keyCode })
  await sleep(300)
  out.typeByInput = await view.executeJavaScript('document.getElementById("name").value')
  // Typing by the page's own editing command, in the same script that looked at the focused field.
  out.typeByCommand = await view.executeJavaScript('(() => { const el = document.getElementById("note"); el.focus(); const ok = document.execCommand("insertText", false, "from a script"); return { ok, value: el.value, focused: document.activeElement === el } })()')
  // The same through the main process, in an isolated world the page cannot reach.
  const remote = require('electron').remote
  const wc = remote.webContents.fromId(view.getWebContentsId())
  out.isolated = await wc.executeJavaScriptInIsolatedWorld(777, [{ code: '({ url: location.href, active: document.activeElement?.tagName, pageGlobal: typeof window.focusShadow })' }])
  out.closedShadow = await view.executeJavaScript('(() => { window.focusShadow(); return document.activeElement.tagName + " " + (document.activeElement.shadowRoot === null ? "closed" : "open") })()')
  out.crossFrame = await view.executeJavaScript('(() => { const f = document.querySelector("iframe[title=\'other site frame\']"); f.focus(); return { active: document.activeElement.tagName, doc: f.contentDocument === null ? "not inspectable" : "inspectable" } })()')
  // A link that opens a new tab, and a redirect to another host.
  const tabs = () => app.workspace.getLeavesOfType('webviewer').length
  const before = tabs()
  // Obsidian takes target="_blank" off the page's links, and window.open is the other way a page asks for a new tab.
  out.newTabLink = await view.executeJavaScript('(() => { const a = Array.from(document.querySelectorAll("a")).find(a => a.textContent.includes("new tab")); const t = a.target; window.open("/about", "_blank"); return { targetAttribute: t } })()', true)
  await sleep(1500)
  out.newTab = { before, after: tabs(), mine: view.getURL() }
  await view.loadURL('http://127.0.0.1:8765/redirect')
  out.redirect = view.getURL()
  out.disabledIf = typeof app.internalPlugins.getEnabledPluginById === 'function'
  return out
})()
