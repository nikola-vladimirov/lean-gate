// lean-gate frontier: the decisions in a plan's table (| D# | decision | default | status |) to ask now, and what waits on them.
// "needs D2" anywhere in a row makes it wait. Ported from the awk in bin/lean-gate cmd_frontier (4.0 P8).
import { asciiLower, records, stripCr } from './shellbits.js';
export function frontier(text) {
    const order = [];
    const status = new Map();
    const title = new Map();
    const need = new Map();
    for (const line of records(text).map(stripCr)) {
        if (!/^\| *D[0-9]+ *\|/.test(line))
            continue;
        const cells = line.split('|');
        const id = (cells[1] ?? '').replace(/ /g, '');
        if (!status.has(id))
            order.push(id);
        status.set(id, asciiLower(cells[cells.length - 2] ?? '').replace(/ /g, ''));
        title.set(id, (cells[2] ?? '').replace(/^ +| +$/g, ''));
        // Every "needs ..." up to the next | names the decisions that must be settled first.
        const wanted = need.get(id) ?? [];
        for (const part of line.matchAll(/needs[^|]*/g))
            wanted.push(...(part[0].match(/D[0-9]+/g) ?? []));
        need.set(id, wanted);
    }
    const isOpen = (id) => (status.get(id) ?? '').startsWith('open');
    const open = order.filter(isOpen);
    const out = [`DECIDED ${order.length - open.length}, OPEN ${open.length}`];
    if (open.length === 0)
        return [...out, 'FRONTIER empty: every decision is settled'];
    out.push('ASK NOW (open, every prerequisite decided):');
    const waiting = [];
    let ready = 0;
    for (const id of open) {
        const blocked = (need.get(id) ?? []).filter(dep => !status.has(dep) || isOpen(dep));
        if (blocked.length === 0) {
            out.push(`  ${id}  ${title.get(id) ?? ''}`);
            ready++;
        }
        else {
            waiting.push(`  ${id}  waits for ${blocked.join(' ')}`);
        }
    }
    if (waiting.length > 0)
        out.push('WAITING:', ...waiting);
    if (ready === 0)
        out.push('STUCK: every open decision waits on another; check the needs references for cycles or unknown IDs');
    return out;
}
