// The messages a chat holds until it can send them (plan G3 to G6). Pure: no DOM, no Obsidian and no engine, so the tests run it. Nothing
// here sends: the chat asks what may go, tries it and says how it went. Anything not clearly fine holds the queue, as each message is a
// paid turn that starts without a fresh look by the owner. What is read back from data.json is checked as if anyone had written it.
import { secretKind } from '../core/rules'
import type { Attachment } from './chat-types'

export const MAX_QUEUED = 20 // of the owner's own messages in one chat
export const MAX_QUEUE_TEXT = 100_000
// Pictures of one chat's queue that are written to disk (about 3 MB, data.json is rewritten on every save); past that they are not kept.
export const SAVED_PICTURE_CHARS = 4_000_000
export const MAX_SAVED_QUEUES = 10 // the chats whose queue is kept on disk, the newest
const MAX_PICTURES = 6
const MAX_PICTURE_CHARS = 5_000_000
const MAX_NOTE_CHARS = 1000
const MAX_SESSION_CHARS = 200
const PICTURE = /^image\/(png|jpeg|gif|webp)$/
const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/
const PICTURE_ONLY = 'See the attached image.'

export interface Queued {
  id: string
  text: string // the owner's words, which Edit changes
  context?: string // what goes before them: the open note and the text selected in it (Ask about this note)
  note?: string // that note's path in the vault
  images: Attachment[]
  told?: boolean // lean-gate's own words (tell): ahead of the owner's, drawn as such, never saved
  tried?: boolean // words of lean-gate's that did not go once: they wait like the rest
  lost?: number // pictures that were not kept over a reload
  unsure?: boolean // it was on its way when Obsidian stopped or the agent did not answer, so it may have been sent: only the owner's Send now sends it again
}
export type NewQueued = Pick<Queued, 'text' | 'context' | 'note' | 'images'>
// The message being sent. steer: it is being put into a running turn, so it cannot be taken back any more.
export interface Out { id: string; steer: boolean }

// going: written before the message is handed to the agent, so that a saved one read back is not sent by itself a second time.
export interface SavedItem { text: string; context?: string; note?: string; images?: Attachment[]; lost?: number; going?: boolean }
export interface SavedQueue { at: number; items: SavedItem[] }
export type SavedQueues = Record<string, SavedQueue> // by the agent's session id

export class Queue {
  items: Queued[] = []
  held: string | undefined // why nothing goes out by itself
  editing: string | undefined
  out: Out | undefined
  private seq = 0

  get(id: string): Queued | undefined {
    return this.items.find(i => i.id === id)
  }

  // Why the message was not taken, or nothing when it was.
  add(m: NewQueued): string | undefined {
    if (this.items.filter(i => i.told !== true).length >= MAX_QUEUED) return `The queue is full (${MAX_QUEUED}). Send or remove one first.`
    if (m.text.length + (m.context?.length ?? 0) > MAX_QUEUE_TEXT) return 'That message is too long to queue.'
    this.items.push({ ...m, images: m.images.slice(), id: this.id() })
    return undefined
  }

  // lean-gate's own words go ahead of the owner's: after the one on its way and after its earlier ones.
  tell(text: string): void {
    const at = this.items.findIndex(i => i.told !== true && i.id !== this.out?.id)
    this.items.splice(at < 0 ? this.items.length : at, 0, { id: this.id(), text, images: [], told: true })
  }

  // What may go now: nothing while a message is on its way; lean-gate's words even when the queue is held, once; else the first, unless
  // the queue is held, that message is being edited, or it may have been sent already.
  next(): Queued | undefined {
    if (this.out !== undefined) return undefined
    const told = this.items.find(i => i.told === true && i.tried !== true)
    if (told !== undefined) return told
    const first = this.items[0]
    return this.held === undefined && first !== undefined && first.id !== this.editing && first.unsure !== true ? first : undefined
  }

  // It is being sent now. Undefined when it cannot be: another is on its way, it is being edited, or it is gone.
  take(id: string, steer = false): Queued | undefined {
    const item = this.get(id)
    if (item === undefined || this.out !== undefined || this.editing === id) return undefined
    this.out = { id, steer }
    return item
  }

  // It was not sent and nothing is wrong (taken back, or the turn had ended). first: it goes next.
  back(id: string, first = false): void {
    if (this.out?.id === id) this.out = undefined
    const item = this.get(id)
    if (!first || item === undefined) return
    this.items = this.items.filter(i => i !== item)
    const at = this.items.findIndex(i => i.told !== true)
    this.items.splice(at < 0 ? this.items.length : at, 0, item)
  }

  // The agent refused it after all (an account limit): back to the front, so the ones after it do not overtake it. The caller holds.
  putBack(item: Queued): void {
    if (item.told === true) item.tried = true
    this.items = [item, ...this.items.filter(i => i.id !== item.id)]
    if (this.out?.id === item.id) this.out = undefined
  }

  // It did not go: it stays, and nothing more goes without the owner.
  failed(id: string, why: string): void {
    this.back(id)
    const item = this.get(id)
    if (item?.told === true) item.tried = true
    this.hold(why)
  }

  // Gone: the agent took it, or the owner removed it.
  remove(id: string): void {
    this.items = this.items.filter(i => i.id !== id)
    if (this.out?.id === id) this.out = undefined
    if (this.editing === id) this.editing = undefined
    if (this.items.length === 0) this.held = undefined
  }

  startEdit(id: string): boolean {
    if (this.get(id) === undefined || (this.out?.id === id && this.out.steer)) return false
    this.editing = id
    return true
  }

  // Why the new words were not taken (the editor stays), or nothing when they were.
  saveEdit(text: string): string | undefined {
    const item = this.editing === undefined ? undefined : this.get(this.editing)
    const words = text.trim()
    if (item !== undefined) {
      if (words === '' && item.images.length === 0) return 'A queued message cannot be empty. Remove it instead.'
      if (words.length + (item.context?.length ?? 0) > MAX_QUEUE_TEXT) return 'That message is too long to queue.'
      item.text = words === '' ? PICTURE_ONLY : words
    }
    this.editing = undefined
    return undefined
  }

  endEdit(): void {
    this.editing = undefined
  }

  // The first reason stays.
  hold(why: string): void {
    if (this.items.length > 0) this.held ??= why
  }

  // lean-gate's words wait like the rest from now on: the agent program ended, or the API key pays for what goes out.
  calm(): void {
    for (const i of this.items) if (i.told === true) i.tried = true
  }

  release(): void {
    this.held = undefined
    for (const i of this.items) delete i.tried
  }

  clear(): void {
    this.items = []
    this.held = undefined
    this.editing = undefined
    this.out = undefined
  }

  // The queue saved with a session that is opened again goes in front of anything typed meanwhile, and is held: nobody has looked at it
  // since.
  restore(saved: SavedQueue, why: string): void {
    this.items = [...saved.items.map(({ going, ...s }) => ({ ...s, ...(going === true ? { unsure: true } : {}), id: this.id(), images: s.images?.slice() ?? [] })), ...this.items]
    this.hold(why)
  }

  private id(): string {
    return `q${++this.seq}`
  }
}

// ---- What is written to disk: none of lean-gate's words, nothing that looks like it holds a secret, and pictures up to a size

export interface Keeping { item: Queued; secret: boolean; images: Attachment[]; dropped: number }

export function keeping(items: readonly Queued[]): Keeping[] {
  let room = SAVED_PICTURE_CHARS
  return items.map(item => {
    const secret = secretKind(item.text) !== undefined || (item.context !== undefined && secretKind(item.context) !== undefined)
    const images: Attachment[] = []
    for (const a of secret || item.told === true ? [] : item.images) {
      if (a.base64.length > room) continue
      room -= a.base64.length
      images.push(a)
    }
    return { item, secret, images, dropped: item.images.length - images.length }
  })
}

// out: the message on its way.
export function toSaved(items: readonly Queued[], at: number, out?: string): SavedQueue | undefined {
  const kept = keeping(items).flatMap(({ item, secret, images, dropped }): SavedItem[] => {
    if (secret || item.told === true) return []
    const lost = (item.lost ?? 0) + dropped
    const { text, context, note } = item
    const going = item.id === out || item.unsure === true
    return [{ text, ...(context === undefined ? {} : { context }), ...(note === undefined ? {} : { note }), ...(images.length === 0 ? {} : { images }), ...(lost === 0 ? {} : { lost }), ...(going ? { going } : {}) }]
  })
  return kept.length === 0 ? undefined : { at, items: kept }
}

const count = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`

// What closing the chat would lose of its queue, one line each and never a message's words. saved: the queue is written with a session
// that can be opened again.
export function queueLosses(items: readonly Queued[], saved: boolean): string[] {
  if (items.length === 0) return []
  if (!saved) return [`${count(items.length, 'queued message', 'queued messages')} would be lost: this chat has no saved session yet.`]
  const kept = keeping(items)
  const told = items.filter(i => i.told === true).length
  const secrets = kept.filter(k => k.secret && k.item.told !== true).length
  const pictures = kept.reduce((sum, k) => sum + (k.secret || k.item.told === true ? 0 : k.dropped), 0)
  return [
    ...(told === 0 ? [] : [`${count(told, 'message', 'messages')} from lean-gate, not sent yet, would be lost.`]),
    ...(secrets === 0 ? [] : [`${count(secrets, 'queued message that looks like it holds a secret', 'queued messages that look like they hold a secret')} would be lost: not saved.`]),
    ...(pictures === 0 ? [] : [`${count(pictures, 'picture', 'pictures')} of queued messages would be lost: too large to keep.`]),
  ]
}

// ---- Reading data.json

type Obj = Record<string, unknown>
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v)
const str = (v: unknown, max: number): string | undefined => (typeof v === 'string' && v.length <= max ? v : undefined)

function readPicture(v: unknown): Attachment | undefined {
  if (!isObj(v)) return undefined
  const mediaType = str(v.mediaType, 40)
  const base64 = str(v.base64, MAX_PICTURE_CHARS)
  return mediaType !== undefined && PICTURE.test(mediaType) && base64 !== undefined && BASE64.test(base64) ? { mediaType, base64 } : undefined
}

// A message whose words or note lines do not fit is left out whole: half of it would ask something else.
function readItem(v: unknown): SavedItem | undefined {
  if (!isObj(v)) return undefined
  const text = str(v.text, MAX_QUEUE_TEXT)
  const context = str(v.context, MAX_QUEUE_TEXT)
  if (text === undefined || text.trim() === '' || (v.context !== undefined && context === undefined)) return undefined
  const note = str(v.note, MAX_NOTE_CHARS)
  const pictures: unknown[] = Array.isArray(v.images) ? v.images.slice(0, MAX_PICTURES) : []
  const images = pictures.flatMap(x => readPicture(x) ?? [])
  const gone = typeof v.lost === 'number' && Number.isInteger(v.lost) && v.lost > 0 ? v.lost : 0
  const lost = Math.min(MAX_PICTURES, gone + pictures.length - images.length)
  // Anything that is there counts: when in doubt it waits for the owner.
  const going = v.going !== undefined && v.going !== false
  return { text, ...(context === undefined ? {} : { context }), ...(note === undefined ? {} : { note }), ...(images.length === 0 ? {} : { images }), ...(lost === 0 ? {} : { lost }), ...(going ? { going } : {}) }
}

const newest = (rows: [string, SavedQueue][]): [string, SavedQueue][] => rows.sort((a, b) => b[1].at - a[1].at).slice(0, MAX_SAVED_QUEUES)

export function readQueues(v: unknown): SavedQueues {
  const rows: [string, SavedQueue][] = []
  for (const [id, q] of isObj(v) ? Object.entries(v) : []) {
    if (id === '' || id.length > MAX_SESSION_CHARS || !isObj(q) || !Array.isArray(q.items)) continue
    const items = q.items.slice(0, MAX_QUEUED).flatMap(x => readItem(x) ?? [])
    if (items.length > 0) rows.push([id, { at: typeof q.at === 'number' && Number.isFinite(q.at) ? q.at : 0, items }])
  }
  return Object.fromEntries(newest(rows))
}

// The saved queues with one chat's changed (none: taken out); the same object when nothing changes, so nothing is written for it.
export function withQueue(all: SavedQueues, sessionId: string, queue: SavedQueue | undefined): SavedQueues {
  const rows = Object.entries(all)
  const rest = rows.filter(([id]) => id !== sessionId)
  if (queue === undefined) return rest.length === rows.length ? all : Object.fromEntries(rest)
  return Object.fromEntries(newest([...rest, [sessionId, queue]]))
}
