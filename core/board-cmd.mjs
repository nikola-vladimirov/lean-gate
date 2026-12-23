// 4.0 P8 batch 4: `lean-gate board ...`, ported from bin/lean-gate (cmd_board, board_file, board_flight, board_append, card_files).
// The board is one append-only markdown log that the lead and its helpers share (D24, D25); the line format and the pure model are
// core/board.ts (dist/board.js). Every write is ONE appendFileSync of a whole line, so two processes appending at once never
// interleave or lose a line; a new board's header is made with an exclusive open for the same reason. The command is dispatched as
// `board-cmd`; `board file` and `board append` (core/board-cli.mjs) are the two helpers bin/lean-gate still hands to bash code.
import { Buffer } from 'node:buffer'
import { appendFileSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { basename, dirname, join, resolve } from 'node:path'
import { execFileSync, spawnSync } from 'node:child_process'
import { homedir } from 'node:os'
import { fileURLToPath } from 'node:url'
import * as B from './dist/board.js'

const pluginRoot = dirname(dirname(fileURLToPath(import.meta.url)))
const slash = p => p.replace(/\\/g, '/')
const pad = n => String(n).padStart(2, '0')
const stamp = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
const ID = /^[A-Za-z0-9._-]+$/
const STATUSES = ['todo', 'doing', 'blocked', 'done']
const HEADER = '# Board\n\n> Shared by the lead and its subagents. Append-only: write with `lean-gate board add|move|note|files`, read with `lean-gate board [id]`.\n\n'

// A refusal: what bash did with die. runBoardCmd prints it as `lean-gate: <message>` and exits 1.
export class Refusal extends Error {}

const git = (args, cwd) => {
  try {
    return execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 15000, windowsHide: true })
  } catch {
    return undefined
  }
}
const read = file => {
  try {
    return readFileSync(file, 'utf8')
  } catch {
    return undefined
  }
}
// Bytewise, as `sort` does in the C locale.
const byBytes = (a, b) => Buffer.from(a).compare(Buffer.from(b))
// The writer's name: LEAN_AS, with the characters a line cannot hold taken out.
const whoAmI = () => (process.env.LEAN_AS || 'lead').replace(/[|\r\n]/g, '')
// A text as one line: each CR and LF is a space, trailing spaces go (tr '\r\n' '  ' | sed 's/ *$//').
const oneLine = text => text.replace(/[\r\n]/g, ' ').replace(/ +$/, '')

// The board file: $LEAN_BOARD, else docs/BOARD.md of the main checkout, so every worktree of a repo shares one; a submodule or a
// bare repo uses its own top level, and outside git it is docs/BOARD.md here.
export function boardFile(cwd = process.cwd()) {
  if (process.env.LEAN_BOARD) return process.env.LEAN_BOARD
  const common = git(['rev-parse', '--git-common-dir'], cwd)?.trim()
  const dir = common ? slash(resolve(cwd, common)) : ''
  if (dir === '' || !existsSync(dir)) return 'docs/BOARD.md'
  if (dir.endsWith('/.git')) return `${dir.slice(0, -5)}/docs/BOARD.md`
  return `${slash(git(['rev-parse', '--show-toplevel'], cwd)?.trim() || '.')}/docs/BOARD.md`
}

// The last `n` lines of a file, as `tail -n` gives them (a missing final newline still ends a line).
function lastLines(file, n) {
  const lines = (read(file) ?? '').split('\n')
  if (lines[lines.length - 1] === '') lines.pop()
  return lines.slice(-n)
}

// Appends one board line: board_append <verb> <id> <text>. Creates the board on first use. A retry (this writer's newest line for
// this card, among the last 20, has the same verb and text) is skipped. Returns whether a line was written.
export function boardAppend(verb, id, text, file = boardFile()) {
  const who = whoAmI()
  const body = oneLine(text)
  if (!existsSync(file)) {
    try {
      mkdirSync(dirname(file), { recursive: true })
      // append and exclusive: a writer that made the board a moment earlier keeps its line, whatever order the two headers and lines land in
      writeFileSync(file, HEADER, { flag: 'ax' })
    } catch (error) {
      // another writer made the board between the check and here: its header stands
      if (error.code !== 'EEXIST') throw new Refusal(`board: cannot create ${file}`)
    }
  }
  let last
  for (const raw of lastLines(file, 20)) {
    const line = raw.replace(/\r$/, '')
    const f = line.split(' | ')
    if (/^- [0-9]/.test(line) && f[1] === who && f[3] === id) last = line.replace(/^- [^|]* \| /, '')
  }
  if (last === `${who} | ${verb} | ${id} | ${body}`) return false
  // A board whose last line has no line end (the owner's edit) gets one first, or this line would be part of that one and be lost.
  const before = read(file) ?? ''
  appendFileSync(file, `${before === '' || before.endsWith('\n') ? '' : '\n'}- ${stamp(new Date())} | ${who} | ${verb} | ${id} | ${body}\n`)
  return true
}

// The newest "files:" note of a card (written by: board files <id> <paths>), tab-separated; empty when there is none. Like the
// awk it replaces, it reads only the first field of the note.
export function cardFiles(id, file = boardFile()) {
  let found = ''
  for (const raw of (read(file) ?? '').split('\n')) {
    const f = raw.replace(/\r$/, '').split(' | ')
    if (/^- [0-9]/.test(raw) && f.length >= 5 && f[3] === id && (f[4] ?? '').startsWith('files: ')) found = (f[4] ?? '').slice(7)
  }
  return found
}

// Cards in flight (doing or blocked), sorted, one per line: "  <id> [<status>] <title>". Nothing when there is no board.
export function boardFlight(file) {
  const status = new Map()
  const title = new Map()
  for (const raw of (read(file) ?? '').split('\n')) {
    const line = raw.replace(/\r$/, '')
    const f = line.split(' | ')
    if (!/^- [0-9]/.test(line) || f.length < 5) continue
    const id = f[3] ?? ''
    if (f[2] === 'add') {
      title.set(id, f.slice(4).join(' | '))
      if (!status.has(id)) status.set(id, 'todo')
    }
    if (f[2] === 'move') status.set(id, (f[4] ?? '').replace(/ .*/, ''))
  }
  return [...status].filter(([, s]) => s === 'doing' || s === 'blocked').map(([id, s]) => `  ${id} [${s}] ${title.get(id) ?? ''}`).sort(byBytes)
}

// ---- Reading: the board folded into cards

// Cards in the order they first appear, with the last status, title, owner and why; notes, runs and verdicts become the card's notes.
export function foldBoard(text) {
  const raw = text.split('\n')
  if (raw[raw.length - 1] === '') raw.pop()
  const fold = { lines: raw.length, order: [], status: new Map(), title: new Map(), owner: new Map(), why: new Map(), cardNotes: new Map(), notes: [], events: [] }
  for (const r of raw) {
    const line = r.replace(/\r$/, '')
    const f = line.split(' | ')
    if (!/^- [0-9]/.test(line) || f.length < 5) continue
    const t = (f[0] ?? '').slice(2)
    const [w = '', v = '', id = ''] = [f[1], f[2], f[3]]
    let x = f.slice(4).join(' | ')
    if (!fold.status.has(id)) {
      fold.order.push(id)
      fold.status.set(id, 'todo')
    }
    if (v === 'add') fold.title.set(id, x)
    else if (v === 'move') {
      fold.status.set(id, x.replace(/ .*/, ''))
      fold.owner.set(id, w)
      fold.why.set(id, /^[^ ]+ /.test(x) ? x.replace(/^[^ ]+ /, '') : '')
    } else if (v === 'note' || v === 'run' || v === 'verdict') {
      if (v !== 'note') x = `${v}: ${x}`
      fold.notes.push(`${t.slice(5)} ${w} ${id}: ${x}`)
      x = x.replace(/\t/g, ', ')
      fold.cardNotes.set(id, [...(fold.cardNotes.get(id) ?? []), `${w}: ${x}`])
    }
    fold.events.push({ id, line: `  ${t}  ${w}  ${v}  ${x}` })
  }
  return fold
}

const cardLine = (fold, id) => `${fold.title.get(id) ?? ''}: ${fold.status.get(id)}${fold.owner.get(id) ? ` (${fold.owner.get(id)})` : ''}${fold.why.get(id) ? `: ${fold.why.get(id)}` : ''}`

// `lean-gate board`: the columns, the latest ten notes and the archive hint.
export function boardView(fold) {
  const out = []
  let doneShown = 0
  for (const column of ['doing', 'blocked', 'todo', 'done']) {
    let shown = 0
    for (const id of fold.order) {
      if (fold.status.get(id) !== column) continue
      if (shown++ === 0) out.push(column.toUpperCase())
      const owner = fold.owner.get(id)
      const why = fold.why.get(id)
      out.push(`  ${id.padEnd(8)} ${fold.title.get(id) ?? ''}${owner ? ` (${owner})` : ''}${why ? `: ${why}` : ''}`)
    }
    if (column === 'done') doneShown = shown
  }
  const n = fold.notes.length
  if (n > 0) {
    out.push(`NOTES (latest ${Math.min(n, 10)} of ${n}; one card in full: lean-gate board <id>)`)
    for (const note of fold.notes.slice(-10)) out.push(`  ${note}`)
  }
  const allDone = fold.order.length > 0 && doneShown === fold.order.length
  if (fold.lines > 60 || allDone) out.push(`Archive hint: ${allDone ? 'every card is done' : `the board is ${fold.lines} lines`}. Run lean-gate board archive (it appends this board to BOARD-ARCHIVE.md and removes it).`)
  return out
}

// `lean-gate board <id>`: one card's history, or undefined when the board has no such card.
export function cardHistory(fold, id) {
  const events = fold.events.filter(e => e.id === id)
  if (events.length === 0) return undefined
  return [`${id}: ${fold.title.get(id) ?? ''} [${fold.status.get(id)}]`, ...events.map(e => e.line)]
}

// `lean-gate board export [ids]`: markdown for a tracker comment; every card when no id is given. Unknown ids come back in `missing`.
export function boardExport(fold, ids) {
  const out = []
  const missing = []
  for (const id of ids.length > 0 ? ids : fold.order) {
    if (!fold.status.has(id)) {
      missing.push(id)
      continue
    }
    out.push(`- **${id}** ${cardLine(fold, id)}`)
    for (const note of fold.cardNotes.get(id) ?? []) out.push(`  - ${note}`)
  }
  return { out, missing }
}

// ---- Archiving

// Moves the board aside, appends it under a dated heading to BOARD-ARCHIVE.md beside it, and drops it. A line another agent appends
// meanwhile starts the next board instead of being lost. `afterMove` is for the test that plays that other agent.
export function archiveBoard(file, { force = false, afterMove } = {}) {
  if (!existsSync(file)) throw new Refusal(`board archive: ${file} not found`)
  const flight = boardFlight(file)
  if (flight.length > 0 && !force) {
    console.error(flight.join('\n'))
    throw new Refusal('board archive: the cards above are doing or blocked; finish them first, or archive anyway with --force')
  }
  const arch = join(dirname(file), 'BOARD-ARCHIVE.md')
  const aside = `${file}.arch.${process.pid}`
  try {
    renameSync(file, aside)
  } catch {
    throw new Refusal(`board archive: cannot move ${file} aside`)
  }
  if (afterMove) afterMove()
  try {
    const head = `${existsSync(arch) ? '' : '# Board archive\n'}\n## Archived ${stamp(new Date())}\n\n`
    appendFileSync(arch, Buffer.concat([Buffer.from(head), readFileSync(aside)]))
  } catch {
    // Put it back, with any lines appended meanwhile after it
    try {
      if (existsSync(file)) appendFileSync(aside, readFileSync(file))
      renameSync(aside, file)
    } catch {
      throw new Refusal(`board archive: cannot write ${slash(arch)}, and the board could not be put back: it is in ${slash(aside)}`)
    }
    throw new Refusal(`board archive: cannot write ${slash(arch)}; the board is left in place`)
  }
  rmSync(aside, { force: true })
  console.log(`board archived to ${slash(arch)}; the next card starts a fresh board`)
}

// ---- Verdicts

// The lesson a fixed or redone verdict records, and what `lean-gate lesson` printed (its first words say whether it became a rule).
function recordLesson(why, project, mode) {
  const run = spawnSync(process.execPath, [join(pluginRoot, 'core', 'cli.mjs'), 'lesson', why, '--project', project, '--mode', mode], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], shell: false, windowsHide: true, timeout: 120000 })
  if (run.stderr) process.stderr.write(run.stderr)
  return (run.stdout ?? '').replace(/\n+$/, '')
}

function verdict(args, file, who) {
  const [id = '', word = '', ...rest] = args
  if (!ID.test(id)) throw new Refusal('board verdict: card id is letters, digits, . _ - (like D3)')
  if (who !== 'lead') throw new Refusal(`board verdict: only the lead writes verdicts (LEAN_AS is ${who})`)
  const why = oneLine(rest.map(w => `${w} `).join(''))
  const bad = B.checkVerdict(word, why)
  if (bad !== undefined) {
    console.error(bad)
    process.exitCode = 1
    return
  }
  const run = B.runOf(B.parseBoard(read(file) ?? ''), id)
  if (run === undefined) throw new Refusal(`board verdict: ${id} has no run line (verdicts are for delegated runs)`)
  boardAppend('verdict', id, `${word}${why ? `: ${why}` : ''}`, file)
  boardAppend('move', id, `done ${word}`, file)
  console.log(`verdict ${word} on ${id} (${run.model}, ${run.kind})`)
  if (word === 'accepted') return
  const project = basename(git(['rev-parse', '--show-toplevel'])?.trim() || process.cwd())
  const out = recordLesson(why, project, `${run.kind}/${run.model}`)
  console.log(out)
  // The same why a second time: a local rule, and this model runs last for this kind of work (D25 feeds D5).
  const machine = join(process.env.CLAUDE_CONFIG_DIR || join(homedir(), '.claude'), 'lean-gate', 'machine.json')
  if (out.startsWith('promoted') && ['read', 'code', 'review'].includes(run.kind) && existsSync(machine)) {
    spawnSync(process.execPath, [join(pluginRoot, 'core', 'cli.mjs'), 'scan', 'demote', run.kind, run.model], { stdio: 'inherit', shell: false, windowsHide: true, timeout: 60000 })
  }
}

// ---- The command

async function write(verb, args, file) {
  const id = args[0] ?? ''
  if (!ID.test(id)) throw new Refusal(`board ${verb}: card id is letters, digits, . _ - (like T3)`)
  const words = args.slice(1)
  if (verb === 'move') {
    if (!STATUSES.includes(words[0] ?? '')) throw new Refusal('board move: status is todo, doing, blocked or done')
    if (words[0] === 'done' && !process.env.LEAN_GATE_SKIP) {
      const { checkGate } = await import('./check-cli.mjs')
      if ((await checkGate(id, [])) !== 0) {
        process.exitCode = 1
        return
      }
    }
  }
  if (words.length === 0) throw new Refusal(`board ${verb}: give the text`)
  // A file path may hold a space, so the paths of `files` are tab-separated.
  boardAppend(verb === 'files' ? 'note' : verb, id, verb === 'files' ? `files: ${words.join('\t')}` : words.map(w => `${w} `).join(''), file)
}

function view(verb, rest, file) {
  const text = read(file)
  if (text === undefined) throw new Refusal(`board: ${file} not found (set LEAN_BOARD, or add a card first)`)
  const fold = foldBoard(text)
  if (verb === 'export') {
    const { out, missing } = boardExport(fold, rest.join(' ').split(/[ \t\n]+/).filter(Boolean))
    for (const id of missing) console.error(`no card ${id}`)
    if (out.length > 0) console.log(out.join('\n'))
    if (missing.length > 0) process.exitCode = 1
    return
  }
  if (verb !== '') {
    const history = cardHistory(fold, verb)
    if (history === undefined) {
      console.log(`no card ${verb}`)
      process.exitCode = 1
      return
    }
    console.log(history.join('\n'))
    return
  }
  const out = boardView(fold)
  if (out.length > 0) console.log(out.join('\n'))
}

export async function runBoardCmd(args) {
  const [verb = '', ...rest] = args
  try {
    const file = boardFile()
    if (verb === 'add' || verb === 'move' || verb === 'note' || verb === 'files') await write(verb, rest, file)
    else if (verb === 'verdict') verdict(rest, file, whoAmI())
    else if (verb === 'archive') archiveBoard(file, { force: rest[0] === '--force' })
    else view(verb, rest, file)
  } catch (error) {
    if (!(error instanceof Refusal)) throw error
    console.error(`lean-gate: ${error.message}`)
    process.exitCode = 1
  }
}
