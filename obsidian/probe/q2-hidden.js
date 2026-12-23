/* global app, setTimeout */
// Q2, the tab not on screen: what still works when the web viewer tab is behind another tab, or was never shown.
//   node probe/obs.mjs eval E 9403 @probe/q2-hidden.js      (testsite.mjs on port 8765)
await (async () => {
  const sleep = ms => new Promise(r => setTimeout(r, ms))
  const within = (ms, p) => Promise.race([p, sleep(ms).then(() => 'no answer in ' + ms + ' ms')]).catch(e => 'error: ' + e.message)
  const ready = el => { try { return el.getURL().startsWith('http') && !el.isLoading() } catch { return false } }
  // The note's tab stays in front; only web viewer tabs are closed.
  const front = app.workspace.getLeaf(false)
  await front.openFile(app.vault.getFiles()[0])
  app.workspace.getLeavesOfType('webviewer').forEach(l => l.detach())
  await sleep(300)
  const leaf = app.workspace.getLeaf('tab')
  app.workspace.setActiveLeaf(front)
  await leaf.setViewState({ type: 'webviewer', active: false, state: { url: 'http://127.0.0.1:8765/', navigate: true } })
  let view
  for (let i = 0; i < 40; i++) {
    view = leaf.view.containerEl.querySelector('webview')
    if (view && ready(view)) break
    await sleep(250)
  }
  const out = { neverShown: { webview: !!view, ready: !!view && ready(view), visible: leaf.view.containerEl.isShown() } }
  if (view && ready(view)) {
    out.neverShown.text = await within(3000, view.executeJavaScript('document.body.innerText.slice(0, 20)'))
    out.neverShown.shot = await within(3000, view.capturePage().then(i => ({ empty: i.isEmpty(), size: i.getSize() })))
  }
  // Shown once, then behind another tab.
  await app.workspace.revealLeaf(leaf)
  await sleep(800)
  view = leaf.view.containerEl.querySelector('webview')
  for (let i = 0; i < 40 && !ready(view); i++) await sleep(250)
  await app.workspace.revealLeaf(front)
  await sleep(500)
  out.behind = { visible: leaf.view.containerEl.isShown(), text: await within(3000, view.executeJavaScript('document.body.innerText.slice(0, 20)')) }
  out.behind.shot = await within(3000, view.capturePage().then(i => ({ empty: i.isEmpty(), size: i.getSize() })))
  out.behind.insert = await within(3000, view.executeJavaScript('(() => { const el = document.getElementById("note"); el.focus(); return { ok: document.execCommand("insertText", false, "hidden"), value: el.value } })()'))
  out.behind.click = await within(3000, view.executeJavaScript('(() => { document.getElementById("count").click(); return document.getElementById("count").textContent })()', true))
  await app.workspace.revealLeaf(leaf)
  await sleep(300)
  out.revealed = await within(3000, view.capturePage().then(i => ({ empty: i.isEmpty(), size: i.getSize(), resized: i.resize({ width: 400 }).getSize(), jpeg: i.toJPEG(70).length, png: i.toPNG().length })))
  return out
})()
