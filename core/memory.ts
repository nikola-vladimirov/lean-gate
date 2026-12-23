// Memory in three homes (D26) and layered memory (D27). Pure: the CLI and session hooks share these answers.
// Homes: the state file (where we are), the PLAN decisions (what and why), the LESSONS local rules (how to work).
// Inboxes: lean-gate memory notes (notes.md), session drafts and Claude's own memory; merged into the homes, then archived.

import { migrateMemory, type MemoryInput, type MemoryResult } from './migrate.js'
import type { Layer } from './rules.js'

// ---- The session-end merge of lean-gate notes: the migration's sorting (D54), into stable sections.

export const DECISIONS_HEADING = '## Decisions from lean-gate memory'
export const STATE_HEADING = '## Latest lean-gate memory state'

// The text with `heading`'s section given these lines: appended to its body, or its body replaced; a new section at the end
// when the heading is not there. A section runs to the next heading of the same or a higher level. A CRLF file stays one.
export function upsertSection(text: string, heading: string, lines: string[], mode: 'append' | 'replace'): string {
  const all = text.replace(/\r/g, '').split('\n')
  const own = (out: string) => (text.includes('\r\n') ? out.replaceAll('\n', '\r\n') : out)
  const start = all.findIndex(l => l.trim() === heading)
  if (start < 0) return own(`${all.join('\n').replace(/\s*$/, '')}\n\n${heading}\n\n${lines.join('\n')}\n`)
  const level = /^#+/.exec(heading)?.[0].length ?? 2
  let end = all.length
  for (let i = start + 1; i < all.length; i++) {
    const h = /^(#+)\s/.exec(all[i] ?? '')
    if (h && (h[1] ?? '').length <= level) { end = i; break }
  }
  const body = all.slice(start + 1, end)
  while (body.length > 0 && (body[body.length - 1] ?? '').trim() === '') body.pop()
  const kept = mode === 'append' ? body : []
  const next = [...kept.length === 0 ? [''] : kept, ...lines, ...(end < all.length ? [''] : [])]
  return own([...all.slice(0, start + 1), ...next, ...all.slice(end)].join('\n').replace(/\n*$/, '\n'))
}

// D26 at session end: decision notes join the plan's decision section, the newest state note replaces the state section, and
// the moved notes go to the archive; notes and links stay in the inbox. No single target file: those notes stay (as in D54).
export function mergeNotes(m: MemoryInput, date: string): MemoryResult {
  const r = migrateMemory(m, date, 'merged')
  if (r.plan !== undefined && m.planText !== undefined) r.plan = { file: r.plan.file, text: upsertSection(m.planText, DECISIONS_HEADING, r.toPlan.map(n => `- ${n.date}: ${n.text}`), 'append') }
  if (r.state !== undefined && r.toState !== undefined && m.stateText !== undefined) r.state = { file: r.state.file, text: upsertSection(m.stateText, STATE_HEADING, [`- ${r.toState.date}: ${r.toState.text}`], 'replace') }
  return r
}

// ---- The other inboxes: session drafts and Claude's own memory, merged by the model (they need judgment), then archived.

export type InboxFile = { name: string; text: string; mtime: number }
export type InboxItem = { source: 'draft' | 'claude'; ref: string; mtime: number; type: string; text: string }

// A session draft of this project (its `Project: <folder name>` line) not yet folded in: newer than the state file. Older ones
// were merged by the session that updated the state file, so they are archived.
// The names session-end.sh gives drafts (date, then the session id). The drafts folder can be an Obsidian folder with the
// owner's own notes, so only these are ever listed or archived.
export const isDraftName = (name: string) => /^\d{4}-\d{2}-\d{2}-[A-Za-z0-9-]+\.md$/.test(name)

export function draftItems(files: InboxFile[], project: string, stateTime: number): { open: InboxItem[]; merged: string[] } {
  const open: InboxItem[] = []
  const merged: string[] = []
  for (const f of files) {
    if (!isDraftName(f.name)) continue
    const p = /^Project:\s*(.+)$/m.exec(f.text.replace(/\r/g, ''))?.[1]?.trim()
    if (p === undefined || p.toLowerCase() !== project.toLowerCase()) continue
    if (f.mtime <= stateTime) merged.push(f.name)
    else open.push({ source: 'draft', ref: f.name, mtime: f.mtime, type: 'draft', text: firstLine(f.text.replace(/^# .*\n+(Project:.*\n+)?/, '')) })
  }
  return { open, merged }
}

const firstLine = (s: string) => (s.replace(/\r/g, '').split('\n').find(l => l.trim() !== '') ?? '').trim().slice(0, 160)

// The memory type in a Claude memory file's frontmatter (`type:` at the top level or under `metadata:`), else ''.
export function memoryType(text: string): string {
  const fm = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text)?.[1]
  return (fm === undefined ? undefined : /^\s*type:\s*([A-Za-z-]+)/m.exec(fm)?.[1]?.toLowerCase()) ?? ''
}
const description = (text: string) => /^---\r?\n[\s\S]*?^description:\s*(.+)$/m.exec(text)?.[1]?.trim() ?? firstLine(text.replace(/^---[\s\S]*?---/, ''))

// Claude's project notes newer than the state file wait to be folded into it. Feedback notes stay where they are: since D56 they
// are each workspace rule's why. User and reference notes are not part of the three homes. MEMORY.md is the index.
export function claudeItems(files: InboxFile[], stateTime: number): InboxItem[] {
  return files
    .filter(f => /\.md$/i.test(f.name) && f.name !== 'MEMORY.md' && f.mtime > stateTime && memoryType(f.text) === 'project')
    .map(f => ({ source: 'claude' as const, ref: f.name, mtime: f.mtime, type: 'project', text: description(f.text) }))
}

// The one session-start line: what waits outside the homes, or nothing.
export function inboxLine(notesWaiting: number, items: InboxItem[], stateFile: string | undefined): string {
  const drafts = items.filter(i => i.source === 'draft').length
  const claude = items.filter(i => i.source === 'claude').length
  const parts = [
    notesWaiting > 0 ? `${notesWaiting} lean-gate note(s) with no single plan or state file` : '',
    drafts > 0 ? `${drafts} session draft(s) newer than the state file` : '',
    claude > 0 ? `${claude} Claude project note(s) newer than the state file` : '',
  ].filter(Boolean)
  if (parts.length === 0) return ''
  return `lean-gate memory inbox: ${parts.join(', ')}. Fold what still matters into ${stateFile ?? 'the state file'}, then lean-gate memory done <ref> (lean-gate memory inbox lists them).`
}

// ---- Layered memory (D27): a fact for every project under a group folder lives at that group, one for every project using a
// pack in that pack's notes. Replaces `memory link`.

export type MemoryLayer = { key: string; kind: 'group' | 'pack'; name: string; folder?: string }
export const memoryKey = (s: string) => s.toLowerCase().replace(/[^a-z0-9._-]/g, '-').replace(/^[-.]+/, '').replace(/-+$/, '')

// The memory layers of a project from its rule layers: group folders outer to inner, then its packs. Keys are store folders.
export function memoryLayers(layers: Layer[]): MemoryLayer[] {
  const out: MemoryLayer[] = []
  for (const l of layers) {
    let m: MemoryLayer | undefined
    if (l.kind === 'group') {
      const folder = l.name.replace(/^group:/, '').replace(/\/(docs\/)?RULES\.md$/, '')
      const base = folder.split('/').filter(Boolean).at(-1) ?? folder
      // shortcut: keyed by the folder's own name, so two group folders with one name share notes; key by path if that happens
      m = { key: `group-${memoryKey(base)}`, kind: 'group', name: base, folder }
    } else if (l.kind === 'pack') {
      const name = l.name.replace(/^pack:/, '')
      m = { key: `pack-${memoryKey(name)}`, kind: 'pack', name }
    }
    if (m !== undefined && !out.some(x => x.key === m.key)) out.push(m)
  }
  return out
}

// `--layer group`, `--layer group:<name>` or `--layer pack:<name>`: the layer a note is for. `group` alone is the nearest group.
export function pickLayer(layers: MemoryLayer[], spec: string): MemoryLayer | string {
  const [kind, name] = spec.split(':', 2)
  if (kind === 'group' && (name === undefined || name === '')) {
    const g = layers.filter(l => l.kind === 'group').at(-1)
    return g ?? 'this folder is under no group folder (a parent with RULES.md or docs/RULES.md)'
  }
  if ((kind === 'group' || kind === 'pack') && name !== undefined) {
    const hit = layers.find(l => l.kind === kind && l.name.toLowerCase() === name.toLowerCase())
    return hit ?? `no ${kind} ${name} for this folder (lean-gate memory layers)`
  }
  return 'the layer is group, group:<name> or pack:<name>'
}
