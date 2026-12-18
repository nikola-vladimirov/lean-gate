// 4.0 P1 (D1, D3): settings as Markdown files with frontmatter in the workspace's `_lean/` folder. Pure: vault-cli.mjs and the
// readers do the file work. `_lean/` answers first, key by key; lean-gate.json answers the keys `_lean/` does not set.
// Keys that name programs or switch on unattended runs (trackers, release_commands, opencode_*) stay global only (D2).

export const LEAN_DIR = '_lean'

// Which file holds which top-level lean-gate.json key. Maps of plain values are written one dotted line per entry
// (`rules.tests-before-done: warn`) so Obsidian's Properties view edits them; lists and nested objects are one JSON line.
export const LEAN_FILES: Record<string, { keys: string[]; title: string; about: string }> = {
  'careful.md': {
    keys: ['modes', 'default_mode', 'folder_modes'],
    title: 'How careful',
    about: 'The How careful presets (modes) and which one applies where: default_mode for every folder, folder_modes per folder or git remote.',
  },
  'who-does-what.md': {
    keys: ['routing', 'agent_caps', 'max_agents', 'delegate_after_lead_calls'],
    title: 'Who does what',
    about: 'Per kind of work (routing.read, routing.code, routing.review and the rest), the model and effort that does it, and how many helpers may run at once.',
  },
  'guardrails.md': {
    keys: ['mode', 'rules', 'reminders', 'custom_rules', 'scope', 'quiet'],
    title: 'Guardrails',
    about: 'Every rule and its level: off, warn (Remind me) or block (Stop me). mode is the level for the whole gate.',
  },
}
export const LEAN_KEYS = Object.values(LEAN_FILES).flatMap(f => f.keys)
// The maps written as one dotted line per entry.
const DOTTED = new Set(['rules', 'reminders', 'routing', 'agent_caps'])

export const leanHome = (key: string): string | undefined => Object.entries(LEAN_FILES).find(([, f]) => f.keys.includes(key))?.[0]

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

// ---- Frontmatter: the YAML subset lean-gate writes, plus Obsidian's block lists (`key:` then `  - item` lines).
// shortcut: no nested block mappings, anchors or multi-line strings; a value Obsidian rewrites into one reads as text
const NUM = /^-?\d+(\.\d+)?$/
function scalar(raw: string): unknown {
  const v = raw.trim()
  if (v === '') return ''
  if (/^[[{"]/.test(v)) {
    try {
      return JSON.parse(v)
    } catch {
      return v
    }
  }
  if (v.startsWith("'") && v.endsWith("'") && v.length >= 2) return v.slice(1, -1).replace(/''/g, "'")
  if (v === 'true' || v === 'false') return v === 'true'
  if (v === 'null' || v === '~') return null
  if (NUM.test(v)) return Number(v)
  return v
}

// The frontmatter of a Markdown file as an object ({} when there is none), and the body after it.
export function readFront(text: string): { front: Record<string, unknown>; body: string } {
  const src = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text
  const m = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(src)
  if (m === null) return { front: {}, body: src }
  const front: Record<string, unknown> = {}
  let list: unknown[] | undefined
  for (const line of (m[1] ?? '').split(/\r?\n/)) {
    if (line.trim() === '' || line.trimStart().startsWith('#')) continue
    const item = /^\s*-\s+(.*)$/.exec(line)
    if (item !== null && list !== undefined) {
      list.push(scalar(item[1] ?? ''))
      continue
    }
    // A key may hold colons (`agent_caps.sonnet:high`): it ends at the first colon followed by a space or the line end.
    const kv = /^([^\s#-].*?):(?:\s+(.*))?$/.exec(line)
    if (kv === null) continue
    const rawKey = (kv[1] ?? '').trim()
    const key = /^".*"$/.test(rawKey) ? String(scalar(rawKey)) : rawKey
    const value = kv[2] ?? ''
    if (value.trim() === '') {
      list = []
      front[key] = list
    } else {
      list = undefined
      front[key] = scalar(value)
    }
  }
  // A key with no value and no items is empty, not an empty list.
  for (const [k, v] of Object.entries(front)) if (Array.isArray(v) && v.length === 0) front[k] = null
  return { front, body: src.slice(m[0].length) }
}

const PLAIN = /^[A-Za-z0-9_./@+-][A-Za-z0-9_./@+: -]*$/
function show(v: unknown): string {
  if (typeof v === 'string') return PLAIN.test(v) && !/[: ]$/.test(v) && !v.includes(': ') && scalar(v) === v ? v : JSON.stringify(v)
  if (typeof v === 'number' || typeof v === 'boolean' || v === null) return String(v)
  return JSON.stringify(v)
}

// Frontmatter text for an object, in its key order.
export const writeFront = (front: Record<string, unknown>): string => `---\n${Object.entries(front).map(([k, v]) => `${k}: ${show(v)}`).join('\n')}\n---\n`

// ---- Settings in and out of `_lean/`.

// The keys one `_lean/` file sets: dotted lines rebuilt into their map; keys the file does not own are ignored.
function fileSettings(name: string, text: string | undefined): Record<string, unknown> {
  const own = LEAN_FILES[name]
  if (own === undefined || text === undefined) return {}
  const out: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(readFront(text).front)) {
    const dot = k.indexOf('.')
    const top = dot < 0 ? k : k.slice(0, dot)
    if (!own.keys.includes(top)) continue
    if (dot < 0) out[k] = v
    else if (DOTTED.has(top)) {
      const map = isObj(out[top]) ? out[top] : {}
      map[k.slice(dot + 1)] = v
      out[top] = map
    }
  }
  return out
}

// Every setting the `_lean/` files hold, by top-level key. files: text by file name (careful.md and the rest); missing ones left out.
export const leanSettings = (files: Partial<Record<string, string>>): Record<string, unknown> =>
  Object.assign({}, ...Object.keys(LEAN_FILES).map(n => fileSettings(n, files[n]))) as Record<string, unknown>

// The global settings as lean-gate reads them: a key `_lean/` sets wins whole, the rest comes from lean-gate.json.
export const withLean = (global: Record<string, unknown>, lean: Record<string, unknown>): Record<string, unknown> => ({ ...global, ...lean })

// The `_lean/` files for a lean-gate.json object: only the keys it sets, each file with a plain-words body.
export function toLean(global: Record<string, unknown>): Record<string, string> {
  const out: Record<string, string> = {}
  for (const [name, f] of Object.entries(LEAN_FILES)) {
    const front: Record<string, unknown> = {}
    for (const k of f.keys) {
      if (!(k in global)) continue
      const v = global[k]
      if (DOTTED.has(k) && isObj(v)) for (const [sub, x] of Object.entries(v)) front[`${k}.${sub}`] = x
      else front[k] = v
    }
    if (Object.keys(front).length === 0) continue
    out[name] = `${writeFront(front)}\n# ${f.title}\n\n${f.about}\n\nlean-gate reads these values before ~/.claude/lean-gate.json. Only the owner edits this file (agents are stopped); Obsidian's Properties view edits the values above.\n`
  }
  return out
}

// The folders that may hold the workspace's `_lean/`, nearest first: the folder itself, then each parent.
export function vaultCandidates(dir: string): string[] {
  const parts = dir.replace(/\\/g, '/').replace(/\/+$/, '').split('/')
  const out: string[] = []
  for (let i = parts.length; i >= 1; i--) {
    const p = parts.slice(0, i).join('/')
    if (p !== '') out.push(p)
  }
  return out
}

// 4.0 D22: lean files never live inside a code repo, so a `_lean/` that arrives with a clone is the repo's own, never the owner's (a
// public repo could switch the gate off with one). A folder is inside a repo when it or a folder above it holds `.git`, a folder or a
// file (how a worktree and a submodule mark themselves). exists: a sync check of a path.
// shortcut: lexical, so a link from outside into a repo's subfolder is not seen; upgrade by resolving the real path first.
export const inRepo = (folder: string, exists: (path: string) => boolean): boolean => vaultCandidates(folder).some(c => exists(`${c}/.git`))

// The folders from `dir` up that are not inside a repo, nearest first: the only places the owner's own folders (`_lean/`, `_templates/`)
// can be. What sits in a folder that holds .git, or below one, came with a clone and is the repo's own (D22).
export const outsideRepos = (dir: string, exists: (path: string) => boolean): string[] => vaultCandidates(dir).filter(c => !inRepo(c, exists))

// The nearest folder holding the owner's `_lean/` for `dir` (the folder itself, then each parent): a `_lean/` inside a repo is
// skipped and the walk goes on up. The one rule for the gate (hooks/register.tsx) and the commands (core/vault-cli.mjs).
export const ownerVault = (dir: string, exists: (path: string) => boolean): string | undefined =>
  outsideRepos(dir, exists).find(c => exists(`${c}/${LEAN_DIR}`))

// The project's type from its AGENTS.md frontmatter (`type: wordpress-plugin`), for the type rule layer `_lean/rules/<type>.md`.
export function agentsType(agents: string | undefined): string | undefined {
  const t = readFront(agents ?? '').front.type
  return typeof t === 'string' && /^[a-z][a-z0-9-]{0,40}$/.test(t) ? t : undefined
}
