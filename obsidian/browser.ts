// The chat's browser: Obsidian's own web viewer, one tab per chat. It is not a public API, so every failure here is a plain message.
// The page is read, clicked and typed into from an isolated world (the page's own scripts cannot reach it), through the main process.
// Clicks are page events, not real mouse input: real input would move the owner's keyboard into the page (probe Q2).
import type { App, WorkspaceLeaf } from 'obsidian'

export interface PageState { url: string; title: string }
export interface PageItem { ref: number; kind: string; label: string }
export interface PageRead extends PageState { text: string; items: PageItem[]; more: boolean }
export interface Shot { url: string; data: string; mimeType: string; width: number; height: number }
export interface ClickTarget { ref?: number; x?: number; y?: number }   // x and y in the pixels of the last screenshot
export interface TypeInput { text: string; ref?: number; submit?: boolean }
export interface BrowserTools {
  open(key: string, url: string): Promise<PageState>
  state(key: string): Promise<PageState | undefined>   // the chat's page now; undefined when it has none
  read(key: string): Promise<PageRead>
  screenshot(key: string): Promise<Shot>
  click(key: string, target: ClickTarget, host: string): Promise<{ newTab: boolean }>   // host: the site allowed; refused on another
  type(key: string, input: TypeInput, host: string): Promise<void>
  forget(key: string): void
}

const VIEW = 'webviewer'
const WORLD = 1007   // any world but the page's (0) and Electron's own (999)
const LOAD_MS = 20_000
const SCRIPT_MS = 10_000
const MAX_TEXT = 20_000
const MAX_ITEMS = 150
const MAX_WIDTH = 1280

export interface Field { tag: string; type: string; autocomplete: string; words: string; masked: string }

// ---- These four run inside the page (stringified), so they use nothing but their arguments and the page's own globals.

// Why a focused field may not be typed into: passwords, one-time codes and payment details are the owner's to type.
export function fieldRefusal(f: Field): string | undefined {
  const secret = "Passwords, one-time codes and payment details are the owner's to type. Nothing was typed."
  if (f.type === 'password' || (f.masked !== '' && f.masked !== 'none')) return secret
  const plain = ['text', 'search', 'email', 'url', 'tel', 'number', 'date', 'datetime-local', 'month', 'week', 'time']
  if (f.tag === 'input' && !plain.includes(f.type)) return `That is a ${f.type} control, not a text field. Click it instead.`
  if (f.autocomplete.toLowerCase().split(/\s+/).some(t => t.startsWith('cc-') || t === 'current-password' || t === 'new-password' || t === 'one-time-code')) return secret
  const words = f.words.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[^\p{L}\p{N}]+/gu, ' ').toLowerCase()
  // eslint-disable-next-line security/detect-unsafe-regex -- security-ok: fixed words with no repeated groups, so no runaway backtracking
  const english = /\b(pass(word|wd|code| ?phrase)?|passwd|pwd|otp|totp|mfa|2fa|two factor|one time (code|password|pin)|(verification|security|auth|sms|login|access) code|pin( ?code| ?number)?|cvv2?|cvc2?|csc|card ?(number|num|no|nr)|cc ?(number|num|no)|credit ?card|debit ?card|card holder|iban|bic|swift|account ?(number|num|no)|routing|sort ?code|expiry|expiration)\b/
  return english.test(words) || /парол|пин ?код|(кредитна|дебитна|банкова) карта|номер на карта/.test(words) ? secret : undefined
}

function readPage(max: { text: number; items: number }): PageRead {
  const clean = (s: string | null | undefined): string => (s ?? '').replace(/\s+/g, ' ').trim().slice(0, 80)
  for (const el of Array.from(document.querySelectorAll('[data-lg-ref]'))) el.removeAttribute('data-lg-ref')
  const items: PageItem[] = []
  let more = false
  const things = 'a[href],button,input:not([type=hidden]),textarea,select,summary,[contenteditable=""],[contenteditable=true],[role=button],[role=link],[role=tab],[role=menuitem],[role=option],[role=checkbox],[role=switch],[onclick]'
  for (const el of Array.from(document.querySelectorAll<HTMLElement>(things))) {
    const box = el.getBoundingClientRect()
    if (box.width === 0 || box.height === 0 || getComputedStyle(el).visibility === 'hidden') continue
    if (items.length >= max.items) {
      more = true
      break
    }
    const field = el as HTMLInputElement
    const tag = el.localName
    const button = tag === 'input' && (field.type === 'button' || field.type === 'submit' || field.type === 'reset')
    const kind = tag === 'a' ? 'link' : button ? 'button' : tag === 'input' ? `${field.type} field` : tag === 'textarea' ? 'text box' : tag === 'select' ? 'list' : (el.getAttribute('role') ?? tag)
    const labels = Array.from(field.labels ?? [], l => l.textContent ?? '').join(' ')
    // A field's value is never listed: it can be what the owner typed.
    const own = button ? field.value : tag === 'input' || tag === 'textarea' || tag === 'select' ? '' : el.innerText
    const label = clean(el.getAttribute('aria-label') || labels || own || el.getAttribute('placeholder') || el.getAttribute('title') || el.getAttribute('name') || el.querySelector('img')?.alt)
    el.setAttribute('data-lg-ref', String(items.length + 1))
    items.push({ ref: items.length + 1, kind, label })
  }
  let text = (document.body?.innerText ?? '').replace(/\n{3,}/g, '\n\n').trim()
  if (text.length > max.text) text = `${text.slice(0, max.text)}\n(cut: the page holds more text)`
  return { url: location.href, title: clean(document.title), text, items, more }
}

function clickOnPage(o: { ref: number; x: number; y: number; host: string }): { problem?: string } {
  if (location.host !== o.host) return { problem: 'The page moved to another site. Nothing was clicked.' }
  let el: Element | null
  let x = o.x
  let y = o.y
  if (o.ref > 0) {
    el = document.querySelector(`[data-lg-ref="${o.ref}"]`)
    if (el === null) return { problem: `There is no element ${o.ref} on the page now. Call browser_read again.` }
    el.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' })
    const r = el.getBoundingClientRect()
    if (r.width === 0 || r.height === 0) return { problem: `Element ${o.ref} is not visible.` }
    x = r.left + r.width / 2
    y = r.top + r.height / 2
  } else {
    el = document.elementFromPoint(x, y)
    for (let depth = 0; el !== null && depth < 20; depth++) {
      if (el.localName === 'iframe' || el.localName === 'frame') {
        const inner: Document | null = (el as HTMLIFrameElement).contentDocument
        if (inner === null) return { problem: 'That point is in a frame from another site; it cannot be clicked from here.' }
        const r = el.getBoundingClientRect()
        x -= r.left + el.clientLeft
        y -= r.top + el.clientTop
        el = inner.elementFromPoint(x, y)
      } else {
        const deeper: Element | null = el.shadowRoot?.elementFromPoint(x, y) ?? null
        if (deeper === null || deeper === el) break
        el = deeper
      }
    }
    if (el === null) return { problem: 'There is nothing at that point of the page.' }
  }
  const doc = el.ownerDocument
  const view = doc.defaultView ?? window
  const at = { bubbles: true, cancelable: true, composed: true, view, button: 0, clientX: x, clientY: y }
  el.dispatchEvent(new view.PointerEvent('pointerdown', at))
  // A mouse press moves the page's focus, unless the page says no.
  if (el.dispatchEvent(new view.MouseEvent('mousedown', at))) {
    const target = el.closest<HTMLElement>('input,textarea,select,button,a[href],[tabindex],[contenteditable]')
    if (target !== null) target.focus()
    else (doc.activeElement as HTMLElement | null)?.blur?.()
  }
  el.dispatchEvent(new view.PointerEvent('pointerup', at))
  el.dispatchEvent(new view.MouseEvent('mouseup', at))
  el.dispatchEvent(new view.MouseEvent('click', at))
  return {}
}

// Enter as the page hears it. A real key reaches the web viewer only while the Obsidian window has the keyboard, so the
// page gets the same events, and where Enter would send a form, the form is sent the way the browser sends it. Runs in the page.
// shortcut: these events are not "trusted", so a page that answers only a real key press ignores them; use real input then.
export function pressEnter(field: Element, view: Window & typeof globalThis): void {
  const init = { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true, cancelable: true, composed: true }
  const press = (type: string): boolean => field.dispatchEvent(new view.KeyboardEvent(type, init))
  const form = field.localName === 'input' ? (field as HTMLInputElement).form : null
  if (press('keydown') && press('keypress') && form !== null) {
    const button = Array.from(form.elements).find(e => (e as HTMLButtonElement).type === 'submit') as HTMLButtonElement | undefined
    if (button === undefined) form.requestSubmit()
    else button.click()
  }
  press('keyup')
}

// Looks at the field the keys would really go to and writes into it in one go, so nothing can move the focus in between.
function typeInto(refusal: (f: Field) => string | undefined, enter: typeof pressEnter, o: { text: string; ref: number; host: string; submit: boolean }): { problem?: string } {
  const no = (problem: string): { problem: string } => ({ problem })
  if (location.host !== o.host) return no('The page moved to another site. Nothing was typed.')
  if (o.ref > 0) {
    const wanted = document.querySelector<HTMLElement>(`[data-lg-ref="${o.ref}"]`)
    if (wanted === null) return no(`There is no element ${o.ref} on the page now. Call browser_read again.`)
    wanted.focus()
    if (document.activeElement !== wanted) return no(`Element ${o.ref} cannot be typed into.`)
  }
  // Through frames and open shadow roots. A frame that cannot be looked into is refused.
  let doc = document
  let el = doc.activeElement
  for (let depth = 0; el !== null && depth < 20; depth++) {
    if (el.localName === 'iframe' || el.localName === 'frame') {
      const inner: Document | null = (el as HTMLIFrameElement).contentDocument
      if (inner === null) return no('The focused field is in a frame from another site, which cannot be checked. Nothing was typed.')
      doc = inner
      el = doc.activeElement
    } else if (el.shadowRoot !== null && el.shadowRoot.activeElement !== null) el = el.shadowRoot.activeElement
    else break
  }
  const f = el as HTMLInputElement | null
  if (f === null || (f.localName !== 'input' && f.localName !== 'textarea' && !f.isContentEditable)) {
    return no('No text field is focused (or it sits in a closed part of the page that cannot be checked). Click the field first, or give its number.')
  }
  const tag = f.localName
  const view = doc.defaultView ?? window
  const labelledBy = (f.getAttribute('aria-labelledby') ?? '').split(/\s+/).map(id => doc.getElementById(id)?.textContent ?? '')
  const words = [f.getAttribute('name'), f.id, ...Array.from(f.labels ?? [], l => l.textContent), ...labelledBy, f.getAttribute('aria-label'), f.getAttribute('placeholder'), f.getAttribute('title')].filter(Boolean).join(' ')
  const masked = view.getComputedStyle(f).getPropertyValue('-webkit-text-security')
  const why = refusal({ tag, type: tag === 'input' ? f.type : '', autocomplete: f.getAttribute('autocomplete') ?? '', words, masked })
  if (why !== undefined) return no(why)
  if (f.readOnly === true || f.disabled === true) return no('That field cannot be changed.')
  // In place of what the field holds, as typing over a selection does.
  if (tag === 'input' || tag === 'textarea') f.select()
  else {
    const range = doc.createRange()
    range.selectNodeContents(f)
    view.getSelection()?.removeAllRanges()
    view.getSelection()?.addRange(range)
  }
  if (o.text === '') doc.execCommand('delete')
  else if (!doc.execCommand('insertText', false, o.text)) return no('The page did not take the text.')
  if (o.submit) enter(f, view)
  return {}
}

// ---- The web viewer

interface Webview extends HTMLElement {
  getURL(): string
  getTitle(): string
  isLoading(): boolean
  loadURL(url: string): Promise<void>
  getWebContentsId(): number
  capturePage(): Promise<Picture>
}
interface Picture {
  isEmpty(): boolean
  getSize(): { width: number; height: number }
  resize(o: { width: number; quality: string }): Picture
  toDataURL(): string
}
interface Guest { executeJavaScriptInIsolatedWorld(world: number, scripts: { code: string }[]): Promise<unknown> }
interface Electron { remote?: { webContents?: { fromId(id: number): Guest | undefined } } }
interface Internal { internalPlugins?: { getEnabledPluginById?(id: string): unknown } }

const sleep = (ms: number): Promise<void> => new Promise(done => window.setTimeout(done, ms))

function limit<T>(ms: number, work: Promise<T>, why: string): Promise<T> {
  return new Promise((ok, no) => {
    const timer = window.setTimeout(() => no(new Error(why)), ms)
    work.then(
      value => {
        window.clearTimeout(timer)
        ok(value)
      },
      (error: unknown) => {
        window.clearTimeout(timer)
        no(error instanceof Error ? error : new Error(String(error)))
      },
    )
  })
}

function guest(view: Webview): Guest {
  // Obsidian's desktop window reaches the main process through electron's remote.
  const electron = (window as unknown as { require?(name: string): Electron }).require?.('electron')
  const found = electron?.remote?.webContents?.fromId(view.getWebContentsId())
  if (found === undefined) throw new Error('This Obsidian does not let a plugin look inside the web viewer.')
  return found
}

async function look<T>(view: Webview, code: string): Promise<T> {
  try {
    return (await limit(SCRIPT_MS, guest(view).executeJavaScriptInIsolatedWorld(WORLD, [{ code }]), 'the page is not answering (a dialog may be open on it)')) as T
  } catch (error) {
    throw new Error(`The page could not be reached: ${error instanceof Error ? error.message.slice(0, 200) : 'unknown error'}`, { cause: error })
  }
}

const loading = (view: Webview): boolean => {
  try {
    return view.isLoading()
  } catch {
    return false
  }
}

// A page that paints no background is transparent in its picture (the viewer draws white behind it), and JPEG would turn that
// black: it is drawn onto white first.
async function onWhite(picture: Picture, size: { width: number; height: number }): Promise<string> {
  const image = new Image()
  image.src = picture.toDataURL()
  await image.decode()
  const canvas = document.createElement('canvas')
  canvas.width = size.width
  canvas.height = size.height
  const paint = canvas.getContext('2d')
  if (paint === null) throw new Error('The picture could not be drawn.')
  paint.fillStyle = 'white'
  paint.fillRect(0, 0, size.width, size.height)
  paint.drawImage(image, 0, 0, size.width, size.height)
  return canvas.toDataURL('image/jpeg', 0.8).replace(/^[^,]*,/, '')
}

// After a click or Enter: a page it opens is waited for.
async function settle(view: Webview): Promise<void> {
  await sleep(300)
  for (let i = 0; i < 100 && loading(view); i++) await sleep(100)
}

export function createBrowserTools(app: App): BrowserTools {
  const tabs = new Map<string, WorkspaceLeaf>()
  const scales = new Map<string, number>()   // screenshot pixels to page pixels, per chat

  const mine = (key: string): WorkspaceLeaf | undefined => {
    const leaf = tabs.get(key)
    if (leaf === undefined || app.workspace.getLeavesOfType(VIEW).includes(leaf)) return leaf
    tabs.delete(key)   // the owner closed it
    return undefined
  }
  const open = (key: string): WorkspaceLeaf => {
    const leaf = mine(key)
    if (leaf === undefined) throw new Error('This chat has no page open. Use browser_open first.')
    return leaf
  }

  // The tab's page once it is there and loaded; a page that goes on loading is taken as it is after a while. fresh: a tab just
  // opened, whose blank first page is not the answer.
  async function page(leaf: WorkspaceLeaf, fresh = false): Promise<Webview> {
    const end = Date.now() + LOAD_MS
    for (;;) {
      const view = leaf.view.containerEl.querySelector('webview') as Webview | null
      try {
        if (view !== null) {
          const url = view.getURL()
          const blank = url === '' || url === 'about:blank'
          if (!(fresh && blank) && (!view.isLoading() || (!blank && Date.now() > end))) return view
        }
      } catch {
        // Before the element is attached and ready, every method of it throws.
      }
      if (Date.now() > end) throw new Error('The web viewer did not load the page in time.')
      await sleep(150)
    }
  }

  // The tab in front and drawn: a picture of a hidden one never comes.
  async function front(leaf: WorkspaceLeaf): Promise<void> {
    await app.workspace.revealLeaf(leaf)
    await sleep(200)
  }

  return {
    async open(key, url) {
      let leaf = mine(key)
      if (leaf === undefined) {
        if (!(app as unknown as Internal).internalPlugins?.getEnabledPluginById?.(VIEW)) {
          throw new Error("Obsidian's Web viewer is off. The owner can turn it on in Settings, Core plugins.")
        }
        leaf = app.workspace.getLeaf('tab')
        await leaf.setViewState({ type: VIEW, active: false, state: { url, navigate: true } })
        tabs.set(key, leaf)
        await front(leaf)
      } else {
        await front(leaf)
        const view = await page(leaf)
        await Promise.race([view.loadURL(url), sleep(LOAD_MS)]).catch((error: unknown) => {
          const message = error instanceof Error ? error.message : String(error)
          // A page that sends the browser on aborts the first load: the address it went to is looked at next.
          if (!message.includes('ERR_ABORTED')) throw new Error(`The page did not load: ${message.slice(0, 200)}`)
        })
      }
      const view = await page(leaf, true)
      return { url: view.getURL(), title: view.getTitle() }
    },

    async state(key) {
      const leaf = mine(key)
      if (leaf === undefined) return undefined
      const view = await page(leaf)
      return { url: view.getURL(), title: view.getTitle() }
    },

    async read(key) {
      const view = await page(open(key))
      return look<PageRead>(view, `(${readPage.toString()})(${JSON.stringify({ text: MAX_TEXT, items: MAX_ITEMS })})`)
    },

    async screenshot(key) {
      const leaf = open(key)
      await front(leaf)
      const view = await page(leaf)
      const wide = await look<number>(view, 'window.innerWidth')
      const full = await limit(SCRIPT_MS, view.capturePage(), 'No picture came. Is the Obsidian window minimised?')
      if (full.isEmpty()) throw new Error('The web viewer gave an empty picture. Is the Obsidian window minimised?')
      const small = full.resize({ width: Math.min(wide, MAX_WIDTH), quality: 'good' })
      const size = small.getSize()
      scales.set(key, wide / size.width)
      return { url: view.getURL(), data: await onWhite(small, size), mimeType: 'image/jpeg', width: size.width, height: size.height }
    },

    async click(key, target, host) {
      const view = await page(open(key))
      const scale = scales.get(key) ?? 1
      const at = { ref: target.ref ?? 0, x: (target.x ?? 0) * scale, y: (target.y ?? 0) * scale, host }
      const tabsBefore = app.workspace.getLeavesOfType(VIEW).length
      const out = await look<{ problem?: string }>(view, `(${clickOnPage.toString()})(${JSON.stringify(at)})`)
      if (out.problem !== undefined) throw new Error(out.problem)
      await settle(view)
      return { newTab: app.workspace.getLeavesOfType(VIEW).length > tabsBefore }
    },

    async type(key, input, host) {
      const view = await page(open(key))
      const args = JSON.stringify({ text: input.text, ref: input.ref ?? 0, host, submit: input.submit === true })
      const out = await look<{ problem?: string }>(view, `(${typeInto.toString()})(${fieldRefusal.toString()}, ${pressEnter.toString()}, ${args})`)
      if (out.problem !== undefined) throw new Error(out.problem)
      if (input.submit === true) await settle(view)
    },

    forget(key) {
      tabs.delete(key)
      scales.delete(key)
    },
  }
}
