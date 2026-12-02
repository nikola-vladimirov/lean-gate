// Text rules (D59) and end-of-turn rules (D60). Pure: the gate passes the text in. Code, paths and quotes are left alone, and
// letters in any language are never symbols.
// The prose of a text: fenced code, inline code, blockquote lines and URLs are taken out.
export function proseOnly(text) {
    const out = [];
    let fence = '';
    for (const line of text.replace(/\r/g, '').split('\n')) {
        const f = /^\s*(```+|~~~+)/.exec(line)?.[1];
        if (f !== undefined) {
            if (fence === '')
                fence = f[0] ?? '';
            else if (f[0] === fence)
                fence = '';
            continue;
        }
        if (fence !== '' || /^\s*>/.test(line))
            continue;
        out.push(line.replace(/`[^`\n]*`/g, ' ').replace(/\bhttps?:\/\/\S+/g, ' '));
    }
    return out.join('\n');
}
// D59: typographic and decorative symbols, by name. The em dash has its own rule (no-em-dashes).
const SYMBOLS = [
    ['dashes', /[‒–―]/u],
    ['curly quotes', /[‘’‚‛“”„‟]/u],
    ['the ellipsis character', /…/u],
    ['bullets', /[•‣⁃∙▪●◦]/u],
    ['arrows', /[←-⇿➡⟰-⟿⬅-⬇]/u],
    ['check marks', /[✅✓-✘❌❎]/u],
    ['stars', /[★☆✨⭐]/u],
    ['trademark signs', /[©®™]/u],
];
const EMOJI = /\p{Extended_Pictographic}/u;
const NAMED = new RegExp(SYMBOLS.map(([, re]) => re.source).join('|'), 'gu');
export function symbolsIn(text) {
    const p = proseOnly(text);
    const found = SYMBOLS.filter(([, re]) => re.test(p)).map(([name]) => name);
    // Emoji: what is left once the named symbols (some of which are pictographic too) are taken out.
    if (EMOJI.test(p.replace(NAMED, '')))
        found.push('emoji');
    return found;
}
// D59: banned phrases, matched whole (not inside a longer word), case and spacing ignored, curly apostrophes read as straight.
const flat = (s) => s.replace(/[‘’]/g, "'").replace(/\s+/g, ' ').toLowerCase();
const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export function phrasesIn(text, phrases) {
    const p = flat(proseOnly(text));
    const hits = [];
    for (const ph of phrases) {
        const f = flat(ph).trim();
        if (f === '' || hits.includes(f))
            continue;
        if (new RegExp(`(?<![\\p{L}\\p{N}])${escape(f)}(?![\\p{L}\\p{N}])`, 'u').test(p))
            hits.push(f);
    }
    return hits;
}
// D59 copy-needs-source: user-facing text files (a readme, a changelog, an FAQ, a guide, or prose under a site or content
// folder). Internal notes (state, plan, handoff, board, lessons) are not user-facing.
const PROSE_EXT = /\.(md|mdx|markdown|txt|rst)$/i;
export const isProseFile = (path) => PROSE_EXT.test(path) || /(^|\/)readme$/i.test(path);
export function isUserFacing(path) {
    const p = path.replace(/\\/g, '/');
    if (!isProseFile(p))
        return false;
    const name = p.split('/').pop() ?? '';
    if (/^(readme|changelog|faq|guide|manual|help)\b/i.test(name))
        return true;
    return p.split('/').slice(0, -1).some(seg => /^(site|copy|content|pages|blog|marketing|landing|guides|help)$/i.test(seg));
}
// ---- End of turn (D60), on the turn's final reply.
// A reply that lists still-open, optional, later or next-step items: a heading, bold label or line ending in a colon that names
// them, followed by a list item. A reply that ends by asking the user is asking, so it passes. Returns the label.
const OPEN = /\b(still open|open items?|left to do|remaining|not (yet )?done|optional|later|next steps?|follow-?ups?|todo|to do|nice to have)\b/i;
export function openItemsIn(answer) {
    const lines = proseOnly(answer).split('\n');
    const tail = lines.filter(l => l.trim() !== '').slice(-2).join(' ');
    if (/\?\s*\**\s*$/.test(tail))
        return undefined;
    for (let i = 0; i < lines.length; i++) {
        const l = (lines[i] ?? '').trim();
        const label = /^#{1,6}\s/.test(l) || /^\*\*[^*]+\*\*:?$/.test(l) || /:\s*$/.test(l);
        if (!label || !OPEN.test(l))
            continue;
        const next = lines.slice(i + 1).find(x => x.trim() !== '') ?? '';
        if (/^\s*([-*+]|\d+[.)])\s+/.test(next))
            return l.replace(/^#+\s*|\*\*/g, '').replace(/:\s*$/, '').trim().slice(0, 80);
    }
    return undefined;
}
// A reply that says the work was tested, verified or works. Negated claims ("not tested", "could not verify"; "untested" is another word) and
// claims inside code do not count. Returns the claim word.
// shortcut: negation is read from the three words before the claim; a longer sentence ("I have not, in the end, tested") passes
const CLAIM = /\b(tested|verified|works|working|passes|passing|all green|confirmed)\b/gi;
const NEGATION = /\b(not|never|no|without|can't|cannot|couldn't|didn't|wasn't|isn't|aren't|haven't|hasn't)\b|n't\b/i;
export function unverifiedClaimIn(answer) {
    const p = proseOnly(answer).replace(/[‘’]/g, "'");
    for (const m of p.matchAll(CLAIM)) {
        const before = p.slice(Math.max(0, (m.index ?? 0) - 40), m.index).split(/\s+/).slice(-3).join(' ');
        if (NEGATION.test(before))
            continue;
        return m[0].toLowerCase();
    }
    return undefined;
}
