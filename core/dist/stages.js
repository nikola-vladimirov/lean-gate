// 4.0 D48 and D50: a project's stages hand on through folders, and shared data reaches a job only when the project lists it.
// Pure: the CLI reads the folders and files. Paths come from project files, so they are untrusted and checked here.
import { readFront } from './vault.js';
export const STAGE_DIR = /^(\d{2})_([a-z0-9][a-z0-9-]{0,40})$/;
// The stage folders among `names`, by number; a second folder with the same number is left out.
export function listStages(names) {
    const seen = new Set();
    const out = [];
    for (const dir of names) {
        const m = STAGE_DIR.exec(dir);
        if (m === null || m[1] === undefined || m[2] === undefined)
            continue;
        const n = Number(m[1]);
        if (seen.has(n))
            continue;
        seen.add(n);
        out.push({ dir, n, name: m[2] });
    }
    return out.sort((a, b) => a.n - b.n);
}
function pathProblem(path) {
    if (path === '')
        return 'empty path';
    if (path.length > 300)
        return `${path}: path too long`;
    if (/^[A-Za-z]:[\\/]/.test(path) || path.startsWith('/') || path.startsWith('\\'))
        return `${path}: absolute path`;
    if (path.replace(/\\/g, '/').split('/').includes('..'))
        return `${path}: parent segment`;
    return undefined;
}
// A stage's CONTEXT.md: the backticked path in each list item under `## Reads` and `## Hands on`; refused paths become problems.
export function stageContract(text) {
    const reads = [];
    const handsOn = [];
    const problems = [];
    let section;
    for (const rawLine of text.split(/\r?\n/)) {
        const heading = /^##\s+(.*?)\s*$/.exec(rawLine);
        if (heading !== null) {
            const name = (heading[1] ?? '').trim().toLowerCase();
            section = name === 'reads' ? 'reads' : name === 'hands on' ? 'handsOn' : undefined;
            continue;
        }
        if (section === undefined)
            continue;
        const line = rawLine.trimStart();
        if (!/^[-*+]\s+/.test(line))
            continue;
        const code = /`([^`]*)`/.exec(line);
        if (code === null)
            continue;
        const path = code[1] ?? '';
        const problem = pathProblem(path);
        if (problem !== undefined)
            problems.push(problem);
        else if (section === 'reads')
            reads.push(path);
        else
            handsOn.push(path);
    }
    return { reads, handsOn, problems };
}
export function nextStage(stages, current) {
    let best;
    for (const stage of stages)
        if (stage.n > current && (best === undefined || stage.n < best))
            best = stage.n;
    return best;
}
const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const isLeap = (y) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
// The next run folder for a day: <date>-01, else one past the highest <date>-NN already there.
export function nextRunFolder(existing, date) {
    const m = DATE_RE.exec(date);
    if (m === null)
        throw new Error(`bad date: ${date}`);
    const [year, month, day] = [Number(m[1]), Number(m[2]), Number(m[3])];
    const days = [31, isLeap(year) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
    if (month < 1 || month > 12 || day < 1 || day > (days[month - 1] ?? 0))
        throw new Error(`bad date: ${date}`);
    // date is digits and dashes only (checked above), so it is safe inside the pattern
    const pattern = new RegExp(`^${date}-(\\d{2})$`); // security-ok: date matched DATE_RE
    let highest = 0;
    for (const folder of existing) {
        const fm = pattern.exec(folder);
        if (fm?.[1] !== undefined)
            highest = Math.max(highest, Number(fm[1]));
    }
    return `${date}-${String(highest + 1).padStart(2, '0')}`;
}
const SHARED_NAME = /^[a-z0-9][a-z0-9-]{0,40}$/;
function sharedNames(value) {
    const out = [];
    const push = (raw) => {
        const name = raw.trim().replace(/^(["'])(.*)\1$/, '$2');
        if (SHARED_NAME.test(name) && !out.includes(name))
            out.push(name);
    };
    if (Array.isArray(value)) {
        for (const item of value)
            if (typeof item === 'string')
                push(item);
        return out;
    }
    if (typeof value !== 'string')
        return out;
    const trimmed = value.trim();
    if (trimmed.startsWith('[') && trimmed.endsWith(']'))
        for (const part of trimmed.slice(1, -1).split(','))
            push(part);
    else
        push(trimmed);
    return out;
}
// The shared folders a project may read: `shared:` in AGENTS.md's leading frontmatter, as [a, b] or a dash list.
export function sharedListed(agentsMd) {
    return sharedNames(readFront(agentsMd).front.shared);
}
// False only for shared data the project did not list (or a path into _lean/shared/ that is not inside one named folder).
// Case is ignored, since Windows paths are: _LEAN/Shared/x is the same folder.
export function sharedAllowed(path, listed) {
    const norm = path.replace(/\\/g, '/').replace(/^\.\//, '');
    if (!norm.toLowerCase().startsWith('_lean/shared/'))
        return true;
    if (norm.split('/').includes('..'))
        return false;
    const rest = norm.slice('_lean/shared/'.length);
    const slash = rest.indexOf('/');
    if (slash <= 0 || slash === rest.length - 1)
        return false;
    return listed.includes(rest.slice(0, slash).toLowerCase());
}
