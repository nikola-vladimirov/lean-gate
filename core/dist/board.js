// The board as plain markdown (D24, D25, D31): one append-only log any model can write a line to. Pure: the CLI, the delegation
// script and the Claude Code gate share these answers.
// Line: `- YYYY-MM-DD HH:MM | <who> | <verb> | <card> | <text>`. Verbs: add, move, note, run (a delegated run), verdict.
import { joinPath } from './modes.js';
import { parents } from './rules.js';
export const VERBS = ['add', 'move', 'note', 'run', 'verdict'];
export const VERDICTS = ['accepted', 'fixed', 'redone'];
export const isVerdict = (v) => typeof v === 'string' && VERDICTS.includes(v);
// A fixed or redone verdict says why in at least this many characters (D25); the why becomes a lesson.
export const MIN_WHY = 8;
export function parseBoard(text) {
    const out = [];
    for (const raw of text.replace(/\r/g, '').split('\n')) {
        if (!/^- \d/.test(raw))
            continue;
        const f = raw.slice(2).split(' | ');
        if (f.length < 5)
            continue;
        const [at = '', who = '', verb = '', id = ''] = f;
        out.push({ at, who, verb, id, text: f.slice(4).join(' | ') });
    }
    return out;
}
// One board line, with the separators and line breaks a writer could smuggle in taken out of each field.
export function boardLine(at, who, verb, id, text) {
    const clean = (s) => s.replace(/[\r\n]+/g, ' ').trim();
    return `- ${clean(at)} | ${clean(who).replace(/\|/g, '')} | ${verb} | ${id} | ${clean(text)}`;
}
export function runText(r) {
    return `model ${r.model}; kind ${r.kind}; brief ${r.brief}; output ${r.output}; files ${r.files.join(', ') || 'none'}; tokens ${r.tokens}`;
}
export function parseRun(text) {
    const get = (k) => new RegExp(`(?:^|; )${k} ([^;]*)`).exec(text)?.[1]?.trim() ?? '';
    const files = get('files');
    return { model: get('model'), kind: get('kind'), brief: get('brief'), output: get('output'), files: files === '' || files === 'none' ? [] : files.split(', '), tokens: get('tokens') };
}
// D24: delegated runs whose card has no verdict yet; the gate holds the next delegation, a commit and a done report on them.
export function openRuns(lines) {
    const open = new Map();
    for (const l of lines) {
        if (l.verb === 'run')
            open.set(l.id, { run: parseRun(l.text), at: l.at });
        else if (l.verb === 'verdict' && isVerdict(l.text.split(/[:\s]/)[0]))
            open.delete(l.id);
    }
    return [...open].map(([id, r]) => ({ id, run: r.run, at: r.at }));
}
// A run line older than this was left by an earlier session: the gate notes it instead of holding the next commit or run.
export const STALE_RUN_HOURS = 24;
// Board times are local `YYYY-MM-DD HH:MM`; an unreadable one counts as fresh, so its card still holds.
export function runAgeHours(at, now) {
    const m = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2})/.exec(at);
    if (m === null)
        return 0;
    const t = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5])).getTime();
    return (now - t) / 3600000;
}
export function splitOpenRuns(lines, now) {
    const open = [];
    const stale = [];
    for (const r of openRuns(lines)) {
        if (runAgeHours(r.at, now) > STALE_RUN_HOURS)
            stale.push(r);
        else
            open.push(r);
    }
    return { open, stale };
}
// The run facts of one card (the newest run line), for the verdict's lesson.
export const runOf = (lines, id) => {
    const l = [...lines].reverse().find(x => x.id === id && x.verb === 'run');
    return l === undefined ? undefined : parseRun(l.text);
};
// The next free run card id: D<n> above every D card on the board.
export function nextRunId(lines) {
    let max = 0;
    for (const l of lines) {
        const m = /^D(\d+)$/.exec(l.id);
        if (m)
            max = Math.max(max, Number(m[1]));
    }
    return `D${max + 1}`;
}
// A verdict and its why, checked: fixed and redone need a reason a lesson can carry.
export function checkVerdict(verdict, why) {
    if (!isVerdict(verdict))
        return 'the verdict is accepted, fixed or redone';
    if (verdict !== 'accepted' && why.trim().length < MIN_WHY)
        return `a ${verdict} verdict needs a reason of ${MIN_WHY} or more characters; it becomes a lesson`;
    return undefined;
}
// The board file the bash CLI uses (board_file): $LEAN_BOARD, else docs/BOARD.md of the main checkout, so every worktree of a
// repo shares one; outside git, docs/BOARD.md in the folder itself.
export async function findBoard(read, isDir, dir, env) {
    if (env !== undefined && env !== '')
        return env.replace(/\\/g, '/');
    const here = dir.replace(/\\/g, '/').replace(/\/+$/, '');
    for (const d of [here, ...parents(here).reverse()]) {
        if (await isDir(`${d}/.git`))
            return `${d}/docs/BOARD.md`;
        const pointer = await read(`${d}/.git`);
        const gitdir = pointer === undefined ? undefined : /^gitdir:\s*(.+)$/m.exec(pointer)?.[1];
        if (gitdir === undefined)
            continue;
        const g = joinPath(d, gitdir);
        const common = await read(`${g}/commondir`);
        const main = common === undefined ? undefined : joinPath(g, common);
        // A worktree's common dir is the main checkout's .git; a submodule has no commondir and keeps its own folder.
        return main !== undefined && /\/\.git$/.test(main) ? `${main.replace(/\/\.git$/, '')}/docs/BOARD.md` : `${d}/docs/BOARD.md`;
    }
    return `${here}/docs/BOARD.md`;
}
