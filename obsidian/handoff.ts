import type { Turn } from './chat-types'

const HEADER = 'Continuing a conversation from another agent.'

const line = (t: Turn): string => `${t.role === 'user' ? 'User' : 'Agent'}: ${t.text.trim()}`

// Header, then the goal (first user turn), then the newest turns that fit whole while the whole text stays within maxChars.
export function handoffText(turns: Turn[], maxChars: number): string {
  const lines: string[] = [HEADER]
  const goalIdx = turns.findIndex(t => t.role === 'user')
  if (goalIdx !== -1) {
    const goal = turns.at(goalIdx)
    if (goal !== undefined) lines.push(line(goal))
  }
  // charCount sums the line lengths; a join of n lines adds n - 1 newlines.
  let charCount = lines.reduce((s, l) => s + l.length, 0)
  let lineCount = lines.length
  const recent: string[] = []
  for (let i = turns.length - 1; i >= 0; i--) {
    if (i === goalIdx) continue
    const t = turns.at(i)
    if (t === undefined) continue
    const ln = line(t)
    const nextLen = charCount + ln.length + lineCount
    if (nextLen > maxChars) break
    recent.unshift(ln)
    charCount += ln.length
    lineCount += 1
  }
  return [...lines, ...recent].join('\n')
}
