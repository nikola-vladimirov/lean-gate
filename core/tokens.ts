// Tokens (D28 to D30, D33, D36, D37): the session-start budget, the delegation ledger, the
// CLAUDE.md and GEMINI.md pointer and the MCP start check. Pure: the CLI, the gate and the hooks pass text in.

import { MD_END, MD_START } from './migrate.js'

// The usual estimate: about four characters a token.
export const estimateTokens = (chars: number) => Math.ceil(Math.max(0, chars) / 4)

// D28: everything session start prints, lean-gate's text and the ponytail hook together.
export const START_BUDGET = 1500

export type StartParts = { hook: number; card: number; ponytail: number }
export function startReport(p: StartParts): { tokens: number; over: boolean; lines: string[] } {
  const t = { hook: estimateTokens(p.hook), card: estimateTokens(p.card), ponytail: estimateTokens(p.ponytail) }
  const tokens = t.hook + t.card + t.ponytail
  const over = tokens > START_BUDGET
  return {
    tokens,
    over,
    lines: [
      `session start: about ${tokens} tokens (budget ${START_BUDGET}): hook ${t.hook}, routing card ${t.card}, ponytail ${t.ponytail}`,
      ...(over ? ['  over budget: shorten the hook text or the card, or move detail into a file they name'] : []),
    ],
  }
}

// ---- The ledger (D29): one row per delegated run. Claude would have read the files and written the answer itself, so a
// run's in plus out tokens are the tokens kept out of Claude's context.

export type LedgerRow = { date: string; project: string; kind: string; model: string; inTok: number; outTok: number }
const clean = (s: string) => s.replace(/[\t\r\n]+/g, ' ').trim()

export const ledgerLine = (r: LedgerRow) => [r.date, r.project, r.kind, r.model, String(r.inTok), String(r.outTok)].map(clean).join('\t')

export function parseLedger(text: string): LedgerRow[] {
  const out: LedgerRow[] = []
  for (const line of text.replace(/\r/g, '').split('\n')) {
    const [date, project, kind, model, i, o] = line.split('\t')
    if (date === undefined || !/^\d{4}-\d{2}-\d{2}/.test(date) || model === undefined || !/^\d+$/.test(i ?? '') || !/^\d+$/.test(o ?? '')) continue
    out.push({ date, project: project ?? '', kind: kind ?? '', model, inTok: Number(i), outTok: Number(o) })
  }
  return out
}

export type LedgerSum = { key: string; runs: number; inTok: number; outTok: number }

// Totals per model and kind of work, most tokens first; rows before `since` (YYYY-MM-DD) and of other projects are left out.
export function ledgerSummary(rows: LedgerRow[], since = '', project = ''): { total: LedgerSum; by: LedgerSum[] } {
  const by = new Map<string, LedgerSum>()
  const total: LedgerSum = { key: 'total', runs: 0, inTok: 0, outTok: 0 }
  for (const r of rows) {
    if (r.date.slice(0, 10) < since || (project !== '' && r.project !== project)) continue
    const key = `${r.model} ${r.kind}`
    const s = by.get(key) ?? { key, runs: 0, inTok: 0, outTok: 0 }
    for (const x of [s, total]) {
      x.runs++
      x.inTok += r.inTok
      x.outTok += r.outTok
    }
    by.set(key, s)
  }
  return { total, by: [...by.values()].sort((a, b) => b.inTok + b.outTok - (a.inTok + a.outTok) || a.key.localeCompare(b.key)) }
}

export const ledgerText = (s: LedgerSum) => `${s.key}: ${s.runs} run(s), about ${s.inTok} tokens in and ${s.outTok} out kept out of Claude`

// D36: what a fresh chat really costs is the context of its first reply (system prompt, tools, skills, instructions, hooks),
// read from the transcript; the hook text above is only lean-gate's own share of it.
export const FRESH_TARGET = 10000
export function firstContext(jsonl: string): number | undefined {
  for (const line of jsonl.split('\n')) {
    if (!line.includes('"usage"')) continue
    try {
      const row = JSON.parse(line) as { type?: string; message?: { usage?: Record<string, unknown> } }
      const u = row.type === 'assistant' ? row.message?.usage : undefined
      if (u === undefined) continue
      const n = (k: string) => (typeof u[k] === 'number' ? (u[k] as number) : 0)
      const sum = n('input_tokens') + n('cache_creation_input_tokens') + n('cache_read_input_tokens')
      if (sum > 0) return sum
    } catch {
      // A line cut by the read limit is not JSON; the next one may be.
    }
  }
  return undefined
}
// The folder Claude Code keeps a project's transcripts in: every character but a letter or digit becomes '-'.
export const transcriptSlug = (cwd: string) => cwd.replace(/[\\/]+$/, '').replace(/[^A-Za-z0-9]/g, '-')
export function median(ns: number[]): number | undefined {
  if (ns.length === 0) return undefined
  const s = [...ns].sort((a, b) => a - b)
  const m = Math.floor(s.length / 2)
  return s.length % 2 === 1 ? s[m] : Math.round(((s[m - 1] ?? 0) + (s[m] ?? 0)) / 2)
}

// The status line the panel shows: the fresh-chat size against its target, and what delegation kept out of Claude.
export function statusLine(fresh: number | undefined, total: LedgerSum, days: number, newest?: number): string {
  const last = newest === undefined || newest === fresh ? '' : `, newest ${newest}`
  const start = fresh === undefined ? 'fresh chat not measured yet' : `fresh chat about ${fresh} tokens${last} (target ${FRESH_TARGET})`
  return `tokens: ${start}; delegated ${total.runs} run(s) in ${days} days, about ${total.inTok + total.outTok} tokens kept out of Claude`
}


// D30, D65 C3: CLAUDE.md (and GEMINI.md) import AGENTS.md through one line between lean-gate's markers. A file that already
// imports it is left alone, and nothing outside the markers changes.
export const AGENTS_IMPORT = '@AGENTS.md'
export function agentsPointer(text: string): string {
  if (text.replace(/\r/g, '').split('\n').some(l => l.trim() === AGENTS_IMPORT)) return text
  const block = `${MD_START}\n${AGENTS_IMPORT}\n${MD_END}\n`
  return text.trim() === '' ? block : `${text.replace(/\s*$/, '')}\n\n${block}`
}

// ---- MCP servers at start (D33): each one loads its tools in every session; unpinned packages download at every start.

export type McpServer = { name: string; scope: string; command: string; args: string[] }

// Servers from an mcpServers object (~/.claude.json, its per-project entry, or a project's .mcp.json). Names and commands
// only: env and headers can hold secrets and are never read.
export function mcpServers(obj: unknown, scope: string): McpServer[] {
  if (obj === null || typeof obj !== 'object') return []
  return Object.entries(obj as Record<string, unknown>).map(([name, v]) => {
    const s = (v ?? {}) as Record<string, unknown>
    const args = Array.isArray(s.args) ? s.args.map(String) : []
    return { name, scope, command: typeof s.command === 'string' ? s.command : typeof s.url === 'string' ? 'url' : '', args }
  })
}

// The package an npx, bunx, pnpm dlx or uvx command fetches, when it is unpinned (no version, or @latest), else undefined.
export function unpinned(s: McpServer): string | undefined {
  const prog = (s.command.split(/[\\/]/).pop() ?? '').replace(/\.(cmd|exe)$/i, '').toLowerCase()
  const words = prog === 'cmd' ? s.args.slice(s.args.findIndex(a => /^\/c$/i.test(a)) + 1) : [s.command, ...s.args]
  const runner = (words[0] ?? '').split(/[\\/]/).pop()?.replace(/\.(cmd|exe)$/i, '').toLowerCase() ?? ''
  let rest = words.slice(1)
  if (runner === 'pnpm' || runner === 'bun') {
    if (rest[0] !== 'dlx' && rest[0] !== 'x') return undefined
    rest = rest.slice(1)
  } else if (!['npx', 'bunx', 'uvx'].includes(runner)) return undefined
  const pkg = rest.find(a => !a.startsWith('-'))
  if (pkg === undefined) return undefined
  const version = runner === 'uvx' ? /==|@/.exec(pkg.replace(/^@/, '')) : /@[^@/]+$/.exec(pkg.replace(/^@[^/]+\//, 'x/'))
  if (version === null) return pkg
  return /@latest$/i.test(pkg) ? pkg : undefined
}

// D29 read cache: a short fingerprint of a file's text (FNV-1a and the length), so the gate can tell an unchanged file.
export function textHash(text: string): string {
  let h = 0x811c9dc5
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i)
    h = Math.imul(h, 0x01000193) >>> 0
  }
  return `${text.length}:${h.toString(16)}`
}
