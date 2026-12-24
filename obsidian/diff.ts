// A line diff of one changed file for the diff view: added and removed lines, unchanged lines folded away, big files capped. Pure, so the
// tests run it; chat-cards.ts draws it.

export const MAX_CHANGE_CHARS = 500_000 // a side longer than this is not compared (the engine cuts a longer side just past it)
const MAX_LINES = 20_000
const MAX_EDITS = 2_000 // the most added and removed lines looked for; past that the changed middle is shown as old then new
const CONTEXT = 3
export const MAX_SHOWN = 400 // lines drawn, counting the folded ones only when they are unfolded
const MAX_LINE = 400

export type DiffRow = { t: 'add' | 'del' | 'ctx'; s: string } | { t: 'fold'; rows: string[] }

export interface Diff {
  rows: DiffRow[]
  added: number
  removed: number
  more: number // lines left out after MAX_SHOWN
  tooBig: boolean
  cut: boolean // the rows do not hold all of the change: too big, more lines than are drawn, or a line shortened
}

const linesOf = (text: string): string[] => {
  const out = text.split(/\r\n?|\n/)
  if (out.at(-1) === '') out.pop()
  return out
}

type Op = { t: 'add' | 'del' | 'ctx'; s: string }

// Myers' greedy shortest edit script; undefined when it takes more than MAX_EDITS added and removed lines.
function myers(a: readonly string[], b: readonly string[]): Op[] | undefined {
  const max = Math.min(a.length + b.length, MAX_EDITS)
  const at = max + 1
  const v = new Int32Array(2 * max + 3)
  const trace: Int32Array[] = []
  const x0 = (w: Int32Array, k: number, d: number): boolean => k === -d || (k !== d && (w[at + k - 1] ?? 0) < (w[at + k + 1] ?? 0))
  for (let d = 0; d <= max; d++) {
    // only the slice the walk back reads is kept: -d..d, plus one on each side
    trace.push(v.slice(at - d - 1, at + d + 2))
    for (let k = -d; k <= d; k += 2) {
      let x = x0(v, k, d) ? (v[at + k + 1] ?? 0) : (v[at + k - 1] ?? 0) + 1
      let y = x - k
      while (x < a.length && y < b.length && a[x] === b[y]) {
        x++
        y++
      }
      v[at + k] = x
      if (x >= a.length && y >= b.length) return walkBack(trace, a, b)
    }
  }
  return undefined
}

function walkBack(trace: readonly Int32Array[], a: readonly string[], b: readonly string[]): Op[] {
  const out: Op[] = []
  let x = a.length
  let y = b.length
  for (let d = trace.length - 1; d > 0; d--) {
    const w = trace[d]
    if (w === undefined) break
    const get = (k: number): number => w[k + d + 1] ?? 0
    const k = x - y
    const down = k === -d || (k !== d && get(k - 1) < get(k + 1))
    const prevK = down ? k + 1 : k - 1
    const prevX = get(prevK)
    const prevY = prevX - prevK
    while (x > prevX && y > prevY) {
      out.push({ t: 'ctx', s: a[x - 1] ?? '' })
      x--
      y--
    }
    if (down) out.push({ t: 'add', s: b[--y] ?? '' })
    else out.push({ t: 'del', s: a[--x] ?? '' })
  }
  while (x > 0 && y > 0) {
    out.push({ t: 'ctx', s: a[--x] ?? '' })
    y--
  }
  return out.reverse()
}

function ops(a: readonly string[], b: readonly string[]): Op[] {
  let head = 0
  while (head < a.length && head < b.length && a[head] === b[head]) head++
  let tail = 0
  while (tail < a.length - head && tail < b.length - head && a[a.length - 1 - tail] === b[b.length - 1 - tail]) tail++
  const oldMid = a.slice(head, a.length - tail)
  const newMid = b.slice(head, b.length - tail)
  const mid = myers(oldMid, newMid) ?? [...oldMid.map((s): Op => ({ t: 'del', s })), ...newMid.map((s): Op => ({ t: 'add', s }))]
  const same = (s: string): Op => ({ t: 'ctx', s })
  return [...a.slice(0, head).map(same), ...mid, ...a.slice(a.length - tail).map(same)]
}

const long = (s: string): boolean => s.length > MAX_LINE
const short = (s: string): string => (long(s) ? `${s.slice(0, MAX_LINE - 3)}...` : s)

// Runs of unchanged lines more than CONTEXT away from a change are folded (a run of one is not worth a fold).
function folded(all: readonly Op[]): DiffRow[] {
  const keep = new Array<boolean>(all.length).fill(false)
  all.forEach((o, i) => {
    if (o.t === 'ctx') return
    for (let k = Math.max(0, i - CONTEXT); k <= Math.min(all.length - 1, i + CONTEXT); k++) keep[k] = true
  })
  const rows: DiffRow[] = []
  let run: string[] = []
  const flush = (): void => {
    if (run.length === 1) rows.push({ t: 'ctx', s: run[0] ?? '' })
    else if (run.length > 1) rows.push({ t: 'fold', rows: run })
    run = []
  }
  all.forEach((o, i) => {
    if (keep[i] === true) {
      flush()
      rows.push({ t: o.t, s: short(o.s) })
    } else run.push(short(o.s))
  })
  flush()
  return rows
}

export function lineDiff(before: string | undefined, after: string): Diff {
  const empty = { rows: [], added: 0, removed: 0, more: 0, tooBig: true, cut: true }
  if ((before?.length ?? 0) > MAX_CHANGE_CHARS || after.length > MAX_CHANGE_CHARS) return empty
  const a = linesOf(before ?? '')
  const b = linesOf(after)
  if (a.length > MAX_LINES || b.length > MAX_LINES) return empty
  const all = ops(a, b)
  const rows = folded(all)
  let shown = 0
  let cut = rows.length
  for (let i = 0; i < rows.length; i++) {
    if (rows[i]?.t === 'fold') continue
    if (shown === MAX_SHOWN) {
      cut = i
      break
    }
    shown++
  }
  const more = rows.slice(cut).reduce((n, r) => n + (r.t === 'fold' ? r.rows.length : 1), 0)
  return { rows: rows.slice(0, cut), added: all.filter(o => o.t === 'add').length, removed: all.filter(o => o.t === 'del').length, more, tooBig: false, cut: more > 0 || a.some(long) || b.some(long) }
}

// How big one side of a change is, in words. A side longer than the limit arrives cut just past it, so no more than that is known.
export function sizeOf(text: string): string {
  const count = (n: number, what: string): string => `${n.toLocaleString('en-US')} ${what}${n === 1 ? '' : 's'}`
  if (text.length > MAX_CHANGE_CHARS) return `over ${count(MAX_CHANGE_CHARS, 'character')}`
  return `${count(linesOf(text).length, 'line')}, ${count(text.length, 'character')}`
}
