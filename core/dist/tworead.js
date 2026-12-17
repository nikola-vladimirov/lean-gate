// 4.0 D47: the two-read check. A fresh helper must find where to start in two reads: the entry file (CLAUDE.md, else
// AGENTS.md) names CONTEXT.md or a stage folder, and that file names something to read next. Pure: `files` maps
// project-relative paths to text.
// A relative, path-shaped link: no spaces, no scheme, no absolute start, no `..`.
const PATHLIKE = /^[\w.@/\\-]+$/;
// Relative paths named in backticks or markdown links, anchors stripped, in order, once each.
export function linksIn(text) {
    const out = [];
    const links = /`([^`\n]*)`|\[[^\]\n]*\]\(([^)\s]+)\)/g;
    let m;
    while ((m = links.exec(text)) !== null) {
        let path = (m[1] ?? m[2] ?? '').trim();
        if (/^(https?|mailto):/i.test(path))
            continue;
        path = path.split('#')[0] ?? '';
        if (path === '' || !PATHLIKE.test(path) || /^[A-Za-z]:/.test(path) || /^[/\\]/.test(path))
            continue;
        if (path.replace(/\\/g, '/').split('/').includes('..'))
            continue;
        if (!out.includes(path))
            out.push(path);
    }
    return out;
}
const STAGE_LINK = /^(stages\/\d{2}_[a-z0-9-]+)(?:\/(?:CONTEXT\.md)?)?$/;
export function twoReadCheck(files) {
    const has = (path) => Object.hasOwn(files, path);
    const entry = has('CLAUDE.md') ? 'CLAUDE.md' : has('AGENTS.md') ? 'AGENTS.md' : undefined;
    if (entry === undefined)
        return { pass: false, steps: [], problem: 'no CLAUDE.md or AGENTS.md' };
    let target;
    for (const link of linksIn(files[entry] ?? '')) {
        const stage = STAGE_LINK.exec(link);
        if (link === 'CONTEXT.md' || stage !== null) {
            target = stage === null ? link : `${stage[1] ?? ''}/CONTEXT.md`;
            break;
        }
    }
    if (target === undefined)
        return { pass: false, steps: [entry], problem: 'the entry file names no CONTEXT.md or stage to start' };
    if (!has(target))
        return { pass: false, steps: [entry], problem: `${target} is named but missing` };
    if (linksIn(files[target] ?? '').length === 0)
        return { pass: false, steps: [entry, target], problem: `${target} names nothing to read next` };
    return { pass: true, steps: [entry, target] };
}
