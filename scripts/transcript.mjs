// The user messages of a session transcript (4.0 P8, for session-end.mjs): a JSONL file, one record a line. A user message is a line
// that holds "type":"user" and no tool_result, which is how a tool's reply is recorded. Counting stops at `need`, so a long
// transcript is read only as far as it must be; it is read in blocks and no line is held whole: a marker cut by the end of a block
// is found from the tail of the one before.
import { Buffer } from 'node:buffer'
import { closeSync, openSync, readSync } from 'node:fs'

const USER = Buffer.from('"type":"user"')
const RESULT = Buffer.from('tool_result')

export function userMessages(file, need, block = 1 << 20) {
  const fd = openSync(file, 'r')
  try {
    const bytes = Buffer.allocUnsafe(block)
    let count = 0
    let user = false
    let result = false
    let tail = Buffer.alloc(0)
    for (let got = readSync(fd, bytes, 0, block, null); got > 0; got = readSync(fd, bytes, 0, block, null)) {
      const chunk = Buffer.concat([tail, bytes.subarray(0, got)])
      for (let start = 0; ; ) {
        const end = chunk.indexOf(10, start)
        const part = chunk.subarray(start, end < 0 ? chunk.length : end)
        user = user || part.includes(USER)
        result = result || part.includes(RESULT)
        if (end < 0) {
          tail = part.subarray(Math.max(0, part.length - USER.length + 1))
          break
        }
        if (user && !result && ++count >= need) return count
        user = false
        result = false
        start = end + 1
      }
    }
    return count + (user && !result ? 1 : 0)
  } finally {
    closeSync(fd)
  }
}
