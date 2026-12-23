// The few things the pane does with the machine: run the lean-gate command, ask a server on this PC, read the start of a file, look
// for a file. No obsidian import, so the tests run them for real. The command is always a program and an argument list, never a
// shell string.
import { execFile } from 'child_process'
import { statSync } from 'fs'
import { open } from 'fs/promises'
import { request as httpRequest } from 'http'
import { request as httpsRequest } from 'https'
import { clip, isLocalUrl, plural, type Launch } from './lean'

export interface Result {
  // The command ran and said yes (exit 0).
  ok: boolean
  // The exit code, when the command ran and ended on its own; none when it could not start or was stopped.
  code?: number
  out: string
  err: string
  // Why it could not run at all, in plain words: not found, timed out, too much output. Empty when it ran and said no.
  problem?: string
}

const MAX_OUT = 1024 * 1024

function problemOf(error: { code?: string | number | null; killed?: boolean }, file: string, timeoutMs: number): string | undefined {
  // A number is the exit code: the command ran and said no, and its own words are in err.
  if (typeof error.code === 'number') return undefined
  if (error.killed === true) return `It took longer than ${timeoutMs < 60000 ? plural(Math.round(timeoutMs / 1000), 'second') : plural(Math.round(timeoutMs / 60000), 'minute')} and was stopped.`
  if (error.code === 'ENOENT') return `${file} was not found.`
  if (error.code === 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER') return 'It printed more than 1 MB, so it was stopped.'
  return `${file} could not be started (${error.code ?? 'error'}).`
}

export function run(launch: Launch, cwd: string, timeoutMs: number): Promise<Result> {
  return new Promise(resolve => {
    try {
      // security-ok: a program and an argument array, no shell; the arguments are checked in lean.ts before they get here
      const child = execFile(launch.file, launch.args, { cwd, timeout: timeoutMs, maxBuffer: MAX_OUT, windowsHide: true, encoding: 'utf8' }, (error, out, err) => {
        resolve(error === null ? { ok: true, code: 0, out, err } : { ok: false, ...(typeof error.code === 'number' ? { code: error.code } : {}), out, err, problem: problemOf(error, launch.file, timeoutMs) })
      })
      // Nothing is typed into it: a command that asks a question ends, it does not wait.
      child.stdin?.end()
    } catch {
      // The system refuses some programs before they start, as a .cmd file.
      resolve({ ok: false, out: '', err: '', problem: `${launch.file} could not be started.` })
    }
  })
}

// What a Result says, for a notice (cut at max characters): the command's own words, or why it could not run.
export function shown(r: Result, max = 1500): string {
  const text = [r.out, r.err].map(s => s.trim()).filter(s => s !== '').join('\n')
  return clip(r.problem ?? (text === '' ? (r.ok ? 'Done.' : 'It stopped without saying why.') : text), max)
}

// Shows a file in the system's file manager; nothing is run.
export function showInFolder(path: string): void {
  const electron = (window as unknown as { require?: (id: string) => unknown }).require?.('electron') as { shell?: { showItemInFolder?: (p: string) => void } } | undefined
  if (electron?.shell?.showItemInFolder === undefined) throw new Error('This version of Obsidian cannot show files outside the vault.')
  electron.shell.showItemInFolder(path)
}

export function isFile(path: string): boolean {
  try {
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- security-ok: only asks whether the path is a file; nothing is read
    return statSync(path, { throwIfNoEntry: false })?.isFile() === true
  } catch {
    return false
  }
}

// The start of a file, as text. Only the first `bytes` are read, whatever the file's size.
export async function readHead(file: string, bytes: number): Promise<string> {
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- security-ok: the path is a note of this vault, from Obsidian's own file list
  const handle = await open(file, 'r')
  try {
    const buffer = Buffer.alloc(bytes)
    const { bytesRead } = await handle.read(buffer, 0, bytes, 0)
    return buffer.toString('utf8', 0, bytesRead)
  } finally {
    await handle.close()
  }
}

// The status code a server on this PC answers a plain GET with, or undefined when it does not answer in time. Any answer, even
// a refusal, means the server is up. An address that is not on this PC is never asked.
export function probe(url: string, timeoutMs: number): Promise<number | undefined> {
  return new Promise(resolve => {
    if (!isLocalUrl(url)) {
      resolve(undefined)
      return
    }
    try {
      const send = url.startsWith('https:') ? httpsRequest : httpRequest
      const req = send(url, { method: 'GET', timeout: timeoutMs, agent: false }, res => {
        resolve(res.statusCode)
        res.destroy()
      })
      req.on('timeout', () => req.destroy())
      req.on('error', () => resolve(undefined))
      req.end()
    } catch {
      resolve(undefined)
    }
  })
}
