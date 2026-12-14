// lean-gate board helpers for bin/lean-gate (D24, D25): the bash board command writes the lines, these read them with the
// same model the Claude Code gate uses (core/board.ts). Internal: called as `node core/cli.mjs board <cmd> <board file> ...`.
import { readFileSync } from 'node:fs';
import * as B from './dist/board.js';

const lines = file => {
  try {
    return B.parseBoard(readFileSync(file, 'utf8'));
  } catch {
    return [];
  }
};

export async function runBoard(args) {
  const [cmd, file, ...rest] = args;
  if (cmd === 'open' && file !== undefined) {
    const { open, stale } = B.splitOpenRuns(lines(file), Date.now());
    for (const r of open) process.stdout.write(`${r.id}\t${r.run.model}\t${r.run.kind}\n`);
    if (stale.length > 0) process.stderr.write(`lean-gate: run card(s) ${stale.map(r => r.id).join(' ')} are older than 24 h with no verdict; not held (give it with lean-gate board verdict <card> accepted|fixed|redone [why])\n`);
    return;
  }
  if (cmd === 'next-id' && file !== undefined) {
    process.stdout.write(`${B.nextRunId(lines(file))}\n`);
    return;
  }
  if (cmd === 'run-of' && file !== undefined && rest.length === 1) {
    const r = B.runOf(lines(file), rest[0]);
    if (r === undefined) { process.exitCode = 1; return; }
    process.stdout.write(`${r.kind}\t${r.model}\n`);
    return;
  }
  // check-verdict takes no board file: <verdict> [why...]
  if (cmd === 'check-verdict' && file !== undefined) {
    const why = B.checkVerdict(file, rest.join(' '));
    if (why !== undefined) { process.stderr.write(`${why}\n`); process.exitCode = 1; }
    return;
  }
  // run-text <model> <kind> <brief> <output> <tokens> [file...]: the run line's text, so the format lives in core/board.ts only.
  if (cmd === 'run-text' && rest.length >= 4) {
    const [kind, brief, output, tokens, ...files] = rest;
    process.stdout.write(`${B.runText({ model: file, kind, brief, output, files, tokens })}\n`);
    return;
  }
  process.stderr.write('usage: node core/cli.mjs board open|next-id <file> | run-of <file> <card> | check-verdict <verdict> [why]\n');
  process.exitCode = 2;
}
