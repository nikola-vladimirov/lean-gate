// The queue above the input (plan G3, G4): each waiting message with its words, Edit in place, Remove and Send now, and the line that says
// the queue is held. Only drawing and the owner's clicks and keys: what may go is queue.ts, the sending conversation.ts. All text is set
// as text, never as HTML.
import { dataUrl } from './chat-view-parts'
import { keeping, type Keeping, type Out, type Queued } from './queue'

export interface QueueActions {
  edit(id: string): boolean // false: that one cannot be edited now
  save(text: string): boolean // false: the words were refused (said on the status line) and the editor stays
  cancel(): void
  remove(id: string): void
  sendNow(id: string): void
  release(): void // Send queue: a held queue goes on
  leave(): void // the focus has nowhere left in the queue: back to the input
}

export interface QueueShown {
  items: readonly Queued[]
  held: string | undefined
  editing: string | undefined
  out: Out | undefined
  sendNow: boolean // whether Send now can be used now
  unsaved: boolean // there is no saved session to keep the queue with yet
}

type Act = 'more' | 'edit' | 'remove' | 'send'

interface Row {
  el: HTMLElement
  from: HTMLElement
  text: HTMLElement
  context: HTMLElement
  slot: HTMLElement // the editor, while the message is edited
  thumbs: HTMLElement
  note: HTMLElement
  buttons: Record<Act, HTMLButtonElement>
  editor: { input: HTMLTextAreaElement; save: HTMLButtonElement; cancel: HTMLButtonElement } | undefined
  open: boolean
  pictures: number // how many thumbnails are drawn
}

interface Parts {
  el: HTMLElement
  title: HTMLElement
  why: HTMLElement
  release: HTMLButtonElement
  unsaved: HTMLElement
  list: HTMLElement
}

const LONG_CHARS = 140
const LONG_LINES = 3

const things = (n: number, one: string): string => `${n} ${n === 1 ? one : `${one}s`}`

export class QueueView {
  private parts: Parts | undefined
  private readonly rows = new Map<string, Row>()
  private readonly hidden = new WeakSet<Element>()
  private last: QueueShown | undefined

  constructor(private readonly box: HTMLElement, private readonly on: QueueActions) {}

  // With nothing queued the slot is left empty, so it takes no room.
  draw(s: QueueShown): void {
    this.last = s
    const doc = this.box.ownerDocument
    const focused = this.controls().find(c => c === doc.activeElement)
    if (s.items.length === 0) {
      this.parts?.el.remove()
      this.parts = undefined
      this.rows.clear()
    } else this.paint(s, this.parts ?? this.build())
    // The control that had the focus went: the focus goes to the input, never nowhere.
    if (focused !== undefined && (!this.controls().includes(focused) || this.hidden.has(focused) || focused.disabled)) this.on.leave()
  }

  private controls(): (HTMLButtonElement | HTMLTextAreaElement)[] {
    const rows = Array.from(this.rows.values()).flatMap(r => [...Object.values(r.buttons), ...(r.editor === undefined ? [] : [r.editor.input, r.editor.save, r.editor.cancel])])
    return this.parts === undefined ? rows : [this.parts.release, ...rows]
  }

  private build(): Parts {
    const el = this.box.createEl('section', { cls: 'lgc-queue', attr: { 'aria-label': 'Queued messages' } })
    const head = el.createDiv({ cls: 'lgc-queue-head' })
    const title = head.createSpan({ cls: 'lgc-queue-title' })
    const why = head.createSpan({ cls: 'lgc-queue-why', attr: { role: 'status' } })
    // In a row of buttons of its own, so the guard holds it like the rows' buttons (arm.ts).
    const release = head.createDiv({ cls: 'lean-gate-actions' }).createEl('button', { cls: 'lgc-queue-release', text: 'Send queue', attr: { type: 'button' } })
    release.addEventListener('click', () => {
      this.on.release()
      this.on.leave()
    })
    const unsaved = el.createDiv({ cls: 'lean-gate-muted' })
    const list = el.createEl('ol', { cls: 'lgc-queue-list' })
    this.parts = { el, title, why, release, unsaved, list }
    return this.parts
  }

  private paint(s: QueueShown, p: Parts): void {
    p.title.setText(`Queued (${s.items.length})`)
    const waits = s.editing !== undefined && s.items[0]?.id === s.editing
    p.why.setText(s.held !== undefined ? `Held. ${s.held}` : waits ? 'Waiting for your edit.' : '')
    this.visible(p.release, s.held !== undefined)
    p.unsaved.setText(s.unsaved ? 'Not saved yet: a reload would lose these.' : '')
    for (const [id, row] of this.rows) {
      if (s.items.some(i => i.id === id)) continue
      row.el.remove()
      this.rows.delete(id)
    }
    keeping(s.items).forEach((k, at) => {
      const row = this.rows.get(k.item.id) ?? this.row(p.list, k.item.id)
      const there = Array.from(p.list.children).at(at)
      if (there !== row.el) p.list.insertBefore(row.el, there ?? null)
      this.update(row, s, k)
    })
  }

  private row(list: HTMLElement, id: string): Row {
    const el = list.createEl('li', { cls: 'lgc-queue-item' })
    const from = el.createDiv({ cls: 'lean-gate-muted' })
    const text = el.createDiv({ cls: 'lgc-queue-text' })
    const context = el.createEl('pre', { cls: 'lgc-chat-detail' })
    const slot = el.createDiv()
    const thumbs = el.createDiv({ cls: 'lgc-chat-thumbs' })
    const note = el.createDiv({ cls: 'lean-gate-muted' })
    const actions = el.createDiv({ cls: 'lean-gate-actions' })
    const button = (label: string, click: () => void): HTMLButtonElement => {
      const b = actions.createEl('button', { text: label, attr: { type: 'button' } })
      b.addEventListener('click', click)
      return b
    }
    const row: Row = {
      el,
      from,
      text,
      context,
      slot,
      thumbs,
      note,
      editor: undefined,
      open: false,
      pictures: 0,
      buttons: {
        more: button('Show all', () => {
          row.open = !row.open
          if (this.last !== undefined) this.draw(this.last)
        }),
        edit: button('Edit', () => this.edit(id)),
        remove: button('Remove', () => this.remove(id)),
        send: button('Send now', () => {
          this.on.sendNow(id)
          this.on.leave()
        }),
      },
    }
    this.rows.set(id, row)
    return row
  }

  private update(row: Row, s: QueueShown, k: Keeping): void {
    const { item } = k
    const editing = s.editing === item.id
    const going = s.out?.id === item.id
    const steering = going && s.out?.steer === true
    const long = item.text.length > LONG_CHARS || item.text.split('\n').length > LONG_LINES || item.context !== undefined
    row.el.toggleClass('is-open', row.open)
    row.from.setText(item.told === true ? 'From lean-gate' : '')
    if (row.text.textContent !== item.text) row.text.setText(item.text)
    this.visible(row.text, !editing)
    row.context.setText(row.open && !editing ? (item.context ?? '') : '')
    this.editor(row, item, editing)
    if (row.pictures !== item.images.length) {
      row.pictures = item.images.length
      row.thumbs.empty()
      item.images.forEach((a, i) => row.thumbs.createEl('img', { cls: 'lgc-chat-thumb', attr: { src: dataUrl(a), alt: `Attached image ${i + 1}` } }))
    }
    const saved = !k.secret && item.told !== true
    row.note.setText(
      [
        going ? 'Sending...' : '',
        item.unsure === true && !going ? 'It may have been sent already: check the chat. Send now sends it again, Remove drops it.' : '',
        item.note === undefined ? '' : `About note: ${item.note}.`,
        k.secret && item.told !== true ? 'It looks like it holds a secret: not saved, so a restart would lose it.' : '',
        item.told === true ? 'Not saved: a restart would lose it.' : '',
        saved && k.dropped > 0 ? `${things(k.dropped, 'picture')} too large to keep over a restart.` : '',
        item.lost === undefined ? '' : `${things(item.lost, 'picture')} not kept over the restart.`,
      ]
        .filter(Boolean)
        .join(' '),
    )
    const { more, edit, remove, send } = row.buttons
    more.setText(row.open ? 'Show less' : 'Show all')
    more.setAttribute('aria-expanded', String(row.open))
    this.visible(more, long && !editing)
    // One editor at a time, so words typed into another are never thrown away. lean-gate's words are not the owner's to change.
    this.visible(edit, s.editing === undefined && item.told !== true)
    this.visible(send, !editing && s.sendNow)
    edit.disabled = steering
    remove.disabled = steering
    send.disabled = s.out !== undefined
  }

  private editor(row: Row, item: Queued, editing: boolean): void {
    if (!editing) {
      if (row.editor === undefined) return
      row.slot.empty()
      row.editor = undefined
      return
    }
    if (row.editor !== undefined) return
    const input = row.slot.createEl('textarea', { cls: 'lgc-queue-edit', attr: { rows: 3, 'aria-label': 'Edit the queued message' } })
    input.value = item.text
    input.addEventListener('keydown', e => {
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        this.cancel(item.id)
      } else if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
        e.preventDefault()
        this.save(item.id, input.value)
      }
    })
    const actions = row.slot.createDiv({ cls: 'lean-gate-actions' })
    const save = actions.createEl('button', { text: 'Save', cls: 'mod-cta', attr: { type: 'button' } })
    save.addEventListener('click', () => this.save(item.id, input.value))
    const cancel = actions.createEl('button', { text: 'Cancel', attr: { type: 'button' } })
    cancel.addEventListener('click', () => this.cancel(item.id))
    row.editor = { input, save, cancel }
  }

  private edit(id: string): void {
    if (this.on.edit(id)) this.rows.get(id)?.editor?.input.focus()
  }

  private save(id: string, text: string): void {
    if (this.on.save(text)) this.focus(id, 'edit')
  }

  private cancel(id: string): void {
    this.on.cancel()
    this.focus(id, 'edit')
  }

  // The row after the removed one takes the focus, else the one before it.
  private remove(id: string): void {
    const ids = this.last?.items.map(i => i.id) ?? []
    const at = ids.indexOf(id)
    const near = ids[at + 1] ?? ids[at - 1]
    this.on.remove(id)
    this.focus(near, 'remove')
  }

  private focus(id: string | undefined, act: Act): void {
    // eslint-disable-next-line security/detect-object-injection -- security-ok: act is one of the four button names of a row
    const b = id === undefined ? undefined : this.rows.get(id)?.buttons[act]
    if (b === undefined || b.disabled || this.hidden.has(b)) this.on.leave()
    else b.focus()
  }

  private visible(el: HTMLElement, on: boolean): void {
    el.toggleClass('lgc-chat-off', !on)
    if (on) this.hidden.delete(el)
    else this.hidden.add(el)
  }
}
