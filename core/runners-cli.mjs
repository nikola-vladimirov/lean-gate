// 4.0 P3: `lean-gate runner spec <name> <model> <out> <opencode-cli> [auto]` prints how one delegated run goes, for
// bin/lib/delegate.sh to execute: line 1 the input mode, line 2 the output mode, line 3 the program, then one argument per line.
// `lean-gate runner list` names every helper adapter and where it comes from. The owner's entries come from
// ~/.claude/lean-gate/runners.json only, never from a project folder.
import * as fs from 'node:fs'
import * as path from 'node:path'
import * as os from 'node:os'
import * as R from './dist/runners.js'

const read = p => {
  try {
    return fs.readFileSync(p, 'utf8')
  } catch {
    return undefined
  }
}

export function runRunner(args) {
  const claudeDir = process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude')
  const { runners, problems } = R.runnersFrom(read(path.join(claudeDir, 'lean-gate', 'runners.json')))
  for (const p of problems) console.error(`lean-gate: ${p}`)
  if (args[0] === 'list') {
    for (const [name, r] of Object.entries(runners)) console.log(`${name}: ${r.command} ${r.run.join(' ')} (input ${r.input}, output ${r.output}${name in R.BUILTIN_RUNNERS && R.BUILTIN_RUNNERS[name] === r ? ', built in' : ', runners.json'})`)
    return
  }
  if (args[0] !== 'spec' || args.length < 5) {
    console.error('lean-gate runner spec <name> <model> <out> <opencode-cli> [auto] | lean-gate runner list')
    process.exitCode = 2
    return
  }
  const [, name, model, out, opencodeCli, auto] = args
  const r = Object.hasOwn(runners, name) ? runners[name] : undefined
  if (r === undefined) {
    process.exitCode = 1
    return
  }
  const { program, args: argv } = R.argvFor(r, { model, out, auto: auto === '1', opencodeCli })
  if (program === '' || [program, ...argv].some(a => /[\r\n]/.test(a))) {
    process.exitCode = 1
    return
  }
  process.stdout.write([r.input, r.output, program, ...argv].join('\n') + '\n')
}
