// Buttons that answer, run or approve are pressed only once their row has stood still on screen, in a window that is in front: a click or
// Enter meant for what stood there before answers nothing (G9, G11). The one guard of the dock's cards and of Home's requests. No obsidian
// here, so `claude plugin test .` runs its pure part.
export const ARM_MS = 1000
const LOOK_MS = 200

export interface Stand {
  at: string // where the row stands and what its card says, '' while it is hidden or covered
  since: number
}

// Anything new (hidden, moved, grown, other words) starts the time again.
export const stand = (was: Stand | undefined, at: string, now: number): Stand => (was !== undefined && at !== '' && was.at === at ? was : { at, since: now })
export const settled = (s: Stand, now: number): boolean => s.at !== '' && now - s.since >= ARM_MS

// rows: the selector of the rows of buttons below root; card: the one a row belongs to. Returns what takes the guard off.
export function armRows(root: HTMLElement, rows: string, card: string): () => void {
  const stands = new WeakMap<Element, Stand>()
  const look = (row: HTMLElement): boolean => {
    const box = row.getBoundingClientRect()
    const doc = row.ownerDocument
    // Topmost where it is: not in a chat behind, under a window, or scrolled out of sight. Nor in a window that is not in front.
    const hit = box.width > 0 && box.height > 0 && doc.hasFocus() ? doc.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2) : null
    const at = hit !== null && row.contains(hit) ? `${[box.x, box.y, box.width, box.height].map(Math.round).join(' ')}\n${row.closest(card)?.textContent ?? ''}` : ''
    const now = Date.now()
    const s = stand(stands.get(row), at, now)
    stands.set(row, s)
    const ready = settled(s, now)
    for (const b of Array.from(row.querySelectorAll<HTMLElement>('button'))) b.toggleClass('lean-gate-arming', !ready)
    return ready
  }
  const off = new AbortController()
  // Before the button's own listener, so a card needs none of its own.
  root.addEventListener(
    'click',
    e => {
      const row = (e.target as HTMLElement).closest('button')?.closest<HTMLElement>(rows)
      // Only a real click or key of the owner.
      if (row === null || row === undefined || (e.isTrusted && look(row))) return
      e.preventDefault()
      e.stopPropagation()
    },
    { capture: true, signal: off.signal },
  )
  const timer = window.setInterval(() => {
    for (const row of Array.from(root.querySelectorAll<HTMLElement>(rows))) look(row)
  }, LOOK_MS)
  return () => {
    off.abort()
    window.clearInterval(timer)
  }
}
