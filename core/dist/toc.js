// lean-gate toc: a "<!-- toc -->" contents table inside a markdown doc, one line per ## and ### heading with its line range.
// Ported from the awk in bin/lean-gate toc_render (4.0 P8). Lines the table does not touch keep their own line ends.
import { eolOf, joinRecs, records, splitRecs } from './shellbits.js';
export const TOC_MIN = 80; // below this many lines a table costs more than it saves
export const NOTE = 'Contents table below: open only the section you need.';
const OPEN = '<!-- toc -->';
const CLOSE = '<!-- /toc -->';
// eol forces one line end on every line (the stale check compares with the file's CRs taken out); by default each line keeps its own.
export function renderToc(text, force, eol) {
    const end = eol ?? eolOf(text);
    let recs = splitRecs(text).map((rec) => ({ body: rec.body, eol: eol === undefined ? rec.eol : '' }));
    let open = -1;
    let close = -1;
    recs.forEach((rec, i) => {
        if (rec.body === OPEN && open < 0)
            open = i;
        else if (rec.body === CLOSE && open >= 0 && close < 0)
            close = i;
    });
    if (open < 0 || close < 0) {
        if (!force && recs.length < TOC_MIN)
            return { rc: 3 };
        let fence = false;
        const at = recs.findIndex(rec => {
            if (/^```/.test(rec.body))
                fence = !fence;
            return !fence && /^## /.test(rec.body);
        });
        if (at < 0)
            return { rc: 4 };
        const line = (body) => ({ body, eol: '' });
        recs = [...recs.slice(0, at), line(NOTE), line(''), line(OPEN), line(CLOSE), line(''), ...recs.slice(at)];
        open = at + 2;
        close = at + 3;
    }
    // The body is everything after the old table; its headings are numbered as they will be once the new table is in.
    let fence = false;
    const heads = [];
    for (let i = close; i < recs.length; i++) {
        const body = recs[i]?.body ?? '';
        if (/^```/.test(body))
            fence = !fence;
        const found = /^(###?) /.exec(body);
        if (!fence && found?.[1] !== undefined)
            heads.push({ level: found[1].length, pos: i, title: body.replace(/^#+ /, '') });
    }
    const shift = open + heads.length + 1 - close;
    const total = recs.length + shift;
    const table = heads.map((head, k) => {
        let last = total;
        for (let j = k + 1; j < heads.length; j++) {
            const other = heads[j];
            if (other !== undefined && other.level <= head.level) {
                last = other.pos + shift;
                break;
            }
        }
        return { body: `${head.level === 3 ? '  ' : ''}- ${head.pos + 1 + shift}-${last}: ${head.title}`, eol: '' };
    });
    return { rc: 0, text: joinRecs([...recs.slice(0, open + 1), ...table, ...recs.slice(close)], end) };
}
// The entries grep -c finds in the finished doc: every line that looks like one, in the table or not.
export const tocEntries = (text) => records(text).filter(line => /^ *- [0-9]*-[0-9]*: /.test(line)).length;
// STALE TOC: the table is not what a fresh one would be (a LF text is compared with the file's CRs all taken out).
export function tocIsStale(text) {
    const fresh = renderToc(text, false, '\n');
    return fresh.rc !== 0 || fresh.text !== text.replace(/\r/g, '');
}
