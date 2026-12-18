// 4.0 P8: `lean-gate lesson "<text>" [--project P] [--mode M]` and `lean-gate lessons [review [days] | drop "<text>" | export <file>]`,
// ported from bin/lean-gate (cmd_lesson and the lessons functions). The lessons file lives in the plugin data folder (LESSONS_FILE
// overrides it). A second sighting of a lesson becomes a local rule; entries are moved to LESSONS-ARCHIVE.md, never deleted. The
// file is rewritten through a temp file beside it, keeping the line ends it had.
import { Buffer } from 'node:buffer'
import { readFileSync } from 'node:fs'
import { dirname } from 'node:path'
import * as L from './dist/lessons.js'
import { appendLines, createIfMissing, die, eolOf, isFile, lessonsFile, localDate, newlines, printLines, readStrict, readText, replaceFile, stat } from './shell-helpers.mjs'

const EMPTY = '(none yet: lean-gate lesson "<text>" records one)'
const archive = file => `${dirname(file)}/LESSONS-ARCHIVE.md`

// change(text) gives { text, archived } or undefined for no change. The archived lines are added to the archive before the file
// is replaced, so a stop in between leaves an entry in both places and never in neither. A file another program changed in the
// meantime is read again.
function rewrite(file, change) {
  for (let attempt = 0; attempt < 5; attempt++) {
    const before = stat(file) ?? null
    const moved = change(readStrict(file))
    if (moved === undefined) return undefined
    appendLines(archive(file), moved.archived)
    if (replaceFile(file, moved.text, before)) return moved
  }
  throw new Error(`${file} keeps changing, try again`)
}

export async function runLesson(args) {
  const { text: raw, mode, project } = L.parseLessonArgs(args)
  const text = L.cleanText(raw)
  if (text === null) die('lesson: give the text, e.g. lean-gate lesson "Haiku passes fixture work at low effort" --mode build')
  const file = lessonsFile()
  createIfMissing(file, L.HEADER.map(line => `${line}\n`).join(''))
  const key = L.lessonKey(text)
  const before = readText(file) ?? ''
  const seen = L.countEntries(before, key) + 1
  const ruled = L.hasRule(before, key)
  appendLines(file, [L.entryLine(localDate(), L.cleanField(project), L.cleanField(mode), text)])
  const out = []
  if (seen >= 2 || ruled) {
    rewrite(file, current => L.promote(current, key, `- ${text}`, eolOf(current)))
    out.push(`promoted to Local rules (seen ${seen} time(s)): ${text}`)
  } else {
    out.push(`recorded (seen ${seen} time; a second sighting makes it a local rule)`)
  }
  const lines = newlines(readText(file) ?? '')
  if (lines > L.MAX_LINES) out.push(`lessons file is ${lines} lines: keep it under ${L.MAX_LINES} by promoting or archiving older entries`)
  printLines(out)
}

export async function runLessons(args) {
  const [sub, ...rest] = args
  const file = lessonsFile()
  if (sub === 'review') return review(file, rest[0] || '14')
  if (sub === 'drop') return dropLessons(file, rest)
  if (sub === 'export') return exportLessons(file, rest)
  if (!isFile(file)) return printLines([`LESSONS: ${file}`, EMPTY])
  const text = readText(file) ?? ''
  const view = L.rulesView(text)
  return printLines([`LESSONS: ${file}`, ...view.rules, `entries: ${view.entries}, file: ${newlines(text)} lines`])
}

function review(file, days) {
  if (!isFile(file)) return printLines([EMPTY])
  if (!/^\d+$/.test(days)) die('lessons review: days must be a number, e.g. lessons review 30')
  const date = new Date()
  date.setDate(date.getDate() - Number(days))
  return printLines(L.review(readText(file) ?? '', Number.isNaN(date.getTime()) ? '' : localDate(date.getTime())))
}

function dropLessons(file, words) {
  const text = L.cleanText(words.join(' '))
  if (text === null) die('lessons drop: give the text, e.g. lean-gate lessons drop "Old rule"')
  if (!isFile(file)) die('lessons drop: no lessons file yet')
  const key = L.lessonKey(text)
  const moved = rewrite(file, current => {
    const found = L.drop(current, key, eolOf(current))
    return found.archived.length > 0 ? found : undefined
  })
  if (moved === undefined) return printLines([`no entry with that text in ${file}`])
  const n = moved.archived.length
  return printLines([`dropped ${n} entr${n === 1 ? 'y' : 'ies'} as superseded (kept in ${archive(file)})`])
}

// A generated note: front matter, then the lessons file as it is. An existing note is replaced only with --force.
function exportLessons(file, rest) {
  const out = rest[0] ?? ''
  if (out === '') die('lessons export: give a file, e.g. lean-gate lessons export "<vault>/lean-gate lessons.md"')
  if (rest[1] !== '--force' && stat(out) !== undefined) die(`lessons export: ${out} exists; pass --force to replace this generated note`)
  if (!isFile(file)) die('lessons export: no lessons file yet')
  const head = Buffer.from(`---\ntitle: lean-gate lessons\ntype: generated\nupdated: ${localDate()}\n---\n\n`)
  try {
    replaceFile(out, Buffer.concat([head, readFileSync(file)]), undefined)
  } catch (error) {
    die(`lessons export: cannot write ${out} (${error.message})`)
  }
  return printLines([`exported to ${out}`])
}
