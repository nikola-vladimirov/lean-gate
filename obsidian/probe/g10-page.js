/* global app, window, document, performance, requestAnimationFrame, MutationObserver, PerformanceObserver, getComputedStyle, setTimeout */
// Runs inside the probe Obsidian (probe/g10.mjs). Records, for every ask: when the agent sent it, when the engine (chat.ts ask, or the
// host's confirmIn for the tool server's card) received it, and when its card was on screen, a frame after it was drawn. Also whether the
// card can be seen then and a second later, and what each streamed event costs the pane. Cards are answered by the recorder.
;(() => {
  if (window.__g10 !== undefined) return 'already watching'
  const g = (window.__g10 = { asks: [], cards: [], handle: {}, paint: { n: 0, ms: 0, max: 0 }, long: [], frameMax: 0, done: false })
  const plugin = app.plugins.plugins['lean-gate']
  const add = (to, ms) => {
    to.n++
    to.ms += ms
    to.max = Math.max(to.max, ms)
  }
  const engine = plugin.chatEngine
  const start = engine.start
  engine.start = async o => {
    const chat = await start.call(engine, o)
    const proto = Object.getPrototypeOf(chat)
    if (!proto.__g10) {
      proto.__g10 = true
      const ask = proto.ask
      proto.ask = function (params, signal) {
        g.asks.push({ at: Date.now(), sent: params?._meta?.g10Sent })
        return ask.call(this, params, signal)
      }
    }
    return chat
  }
  const host = plugin.chatHost
  const confirmIn = host.confirmIn
  host.confirmIn = function (key, spec) {
    const sent = /g10 (\d+)/.exec(spec.lines.join(' '))
    g.asks.push({ at: Date.now(), sent: sent ? Number(sent[1]) : undefined, tool: true })
    return confirmIn.call(this, key, spec)
  }

  // How much of the element the window and its scroll boxes let through (percent), and whether its main button is what is there.
  // (A card's buttons answer only once they stood still, arm.ts.)
  const seen = el => {
    let { top, bottom } = el.getBoundingClientRect()
    const height = bottom - top
    for (let p = el.parentElement; p; p = p.parentElement) {
      if (getComputedStyle(p).overflowY === 'visible') continue
      const box = p.getBoundingClientRect()
      top = Math.max(top, box.top)
      bottom = Math.min(bottom, box.bottom)
    }
    const button = el.querySelector('button.mod-cta') ?? el.querySelector('button')
    const b = button?.getBoundingClientRect()
    const hit = b !== undefined && b.height > 0 && button.contains(document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2))
    return { share: height > 0 ? Math.round((100 * Math.max(0, bottom - top)) / height) : 0, hit }
  }
  new MutationObserver(records => {
    for (const node of records.flatMap(r => [...r.addedNodes])) {
      if (node.nodeType !== 1) continue
      const card = node.matches('.lgc-card') ? node : node.querySelector('.lgc-card')
      if (card === null) continue
      const at = { found: Date.now() }
      g.cards.push(at)
      requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          at.frame = Date.now()
          at.first = seen(card)
        }),
      )
      setTimeout(() => (at.later = seen(card)), 1000)
      if (g.noClick) continue
      setTimeout(() => {
        const buttons = [...card.querySelectorAll('button')]
        ;(buttons.find(b => b.textContent === 'Yes') ?? buttons.find(b => b.textContent === 'Do not run'))?.click()
      }, 1300)
    }
  }).observe(document.body, { childList: true, subtree: true })
  new PerformanceObserver(list => {
    for (const e of list.getEntries()) g.long.push(Math.round(e.duration))
  }).observe({ entryTypes: ['longtask'] })
  // What a long frame spent its time on: scripts, and style and layout (Chromium's long animation frames).
  g.slow = []
  if (PerformanceObserver.supportedEntryTypes.includes('long-animation-frame')) {
    new PerformanceObserver(list => {
      for (const e of list.getEntries()) {
        if (e.duration < 100) continue
        const styleAndLayout = e.styleAndLayoutStart ? Math.round(e.startTime + e.duration - e.styleAndLayoutStart) : 0
        g.slow.push({ ms: Math.round(e.duration), styleAndLayout, scripts: e.scripts.map(s => `${s.invoker} ${s.sourceFunctionName} ${Math.round(s.duration)}ms (forced layout ${Math.round(s.forcedStyleAndLayoutDuration)}ms)`) })
      }
    }).observe({ type: 'long-animation-frame' })
  }
  let before = performance.now()
  const beat = now => {
    g.frameMax = Math.max(g.frameMax, now - before)
    before = now
    requestAnimationFrame(beat)
  }
  requestAnimationFrame(beat)

  g.view = () => app.workspace.getLeavesOfType('lean-gate-chat')[0].view
  g.conv = () => g.view().chats.currentItem().conv
  g.watch = () => {
    // The cards are answered by the recorder's scripted clicks, which the guard refuses (arm.ts): off for the measure.
    g.conv().disarm()
    const proto = Object.getPrototypeOf(g.conv())
    const handle = proto.handle
    proto.handle = function (e) {
      const t = performance.now()
      try {
        return handle.call(this, e)
      } finally {
        add((g.handle[e.kind] ??= { n: 0, ms: 0, max: 0 }), performance.now() - t)
      }
    }
    const paint = proto.paint
    proto.paint = function (en) {
      const t = performance.now()
      try {
        return paint.call(this, en)
      } finally {
        add(g.paint, performance.now() - t)
      }
    }
    return document.visibilityState
  }
  // Numbers only: what was measured, per ask.
  g.reset = () => {
    g.asks.length = 0
    g.cards.length = 0
    g.long.length = 0
    g.slow.length = 0
    g.handle = {}
    g.paint = { n: 0, ms: 0, max: 0 }
    g.frameMax = 0
    return 'ok'
  }
  g.result = () => {
    const mid = a => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)]
    const stat = a => (a.length === 0 ? null : { n: a.length, median: mid(a), max: Math.max(...a) })
    const rows = g.asks.map((a, i) => ({ sent: a.sent, at: a.at, ...g.cards[i] }))
    const round = o => ({ n: o.n, avgMs: o.n === 0 ? 0 : Math.round((1000 * o.ms) / o.n) / 1000, maxMs: Math.round(10 * o.max) / 10 })
    return {
      visibility: document.visibilityState,
      cards: g.cards.length,
      asks: g.asks.length,
      wayMs: stat(rows.filter(r => r.sent !== undefined).map(r => r.at - r.sent)),
      drawMs: stat(rows.filter(r => r.frame !== undefined).map(r => r.frame - r.at)),
      totalMs: stat(rows.filter(r => r.frame !== undefined && r.sent !== undefined).map(r => r.frame - r.sent)),
      seenFirst: rows.map(r => r.first?.share),
      hitFirst: rows.filter(r => r.first?.hit).length,
      seenAfter1s: rows.map(r => r.later?.share),
      hitAfter1s: rows.filter(r => r.later?.hit).length,
      handle: Object.fromEntries(Object.entries(g.handle).map(([k, v]) => [k, round(v)])),
      paint: round(g.paint),
      longTasks: stat(g.long),
      longestFrameMs: Math.round(g.frameMax),
      slowFrames: g.slow,
    }
  }
  return 'watching'
})()
