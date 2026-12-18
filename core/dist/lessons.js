// lean-gate lesson and lessons: the lessons file, "- <date> | <project> | <mode> | <text>" lines under "## Entries" and the rules
// a second sighting promotes under "## Local rules". Ported from the awk in bin/lean-gate (4.0 P8). Every rewrite keeps the line
// end each line had; only the lines it adds take the file's own.
import { asciiLower, joinRecs, records, splitRecs, stripCr } from './shellbits.js';
export const HEADER = ['# Lessons', '', '## Local rules', '', '## Entries', ''];
export const MAX_LINES = 60;
// Two lessons are the same when they differ in case, punctuation or spacing only.
export const lessonKey = (s) => asciiLower(s).replace(/[^a-z0-9]+/g, ' ').replace(/^ /, '').replace(/ $/, '');
// The text of an entry line, without "- <date> | <project> | <mode> | ".
const bodyOf = (line) => line.replace(/^- [^|]*\| [^|]*\| [^|]*\| /, '');
const isEntry = (line) => /^- [0-9]/.test(line);
// What the file keeps in a line that goes into the text: no line ends, no trailing spaces; null when nothing is left.
export function cleanText(s) {
    const text = s.replace(/[\r\n]/g, ' ').replace(/ +$/, '');
    return text === '' ? null : text;
}
// A project or mode goes between two | signs, so none may carry one (or a line end).
export const cleanField = (s) => s.replace(/[|\r\n]/g, '');
export function parseLessonArgs(args) {
    const parsed = { text: '', mode: '-', project: '-' };
    for (let i = 0; i < args.length;) {
        const arg = args[i] ?? '';
        if (arg === '--mode') {
            parsed.mode = args[i + 1] ?? '';
            i += 2;
        }
        else if (arg === '--project') {
            parsed.project = args[i + 1] ?? '';
            i += 2;
        }
        else {
            parsed.text = parsed.text === '' ? arg : `${parsed.text} ${arg}`;
            i++;
        }
    }
    return parsed;
}
// Each line with the heading it sits under.
function sections(lines) {
    let sec = '';
    return lines.map((line, index) => {
        if (/^## /.test(line))
            sec = line;
        return { line, sec, index };
    });
}
export const countEntries = (text, key) => sections(records(text).map(stripCr)).filter(s => s.sec === '## Entries' && isEntry(s.line) && lessonKey(bodyOf(s.line)) === key).length;
export const hasRule = (text, key) => sections(records(text).map(stripCr)).some(s => s.sec === '## Local rules' && /^- /.test(s.line) && lessonKey(s.line) === key);
export const entryLine = (date, project, mode, text) => `- ${date} | ${project} | ${mode} | ${text}`;
// Every entry with this key goes to the archive as it was; the rule goes in once, right under "## Local rules".
export function promote(text, key, rule, eol) {
    const recs = splitRecs(text);
    const have = sections(recs.map(r => r.body)).some(s => s.sec === '## Local rules' && /^- /.test(s.line) && lessonKey(s.line) === key);
    const kept = [];
    const archived = [];
    let sec = '';
    let added = false;
    for (const rec of recs) {
        if (/^## /.test(rec.body))
            sec = rec.body;
        if (sec === '## Entries' && isEntry(rec.body) && lessonKey(bodyOf(rec.body)) === key) {
            archived.push(rec.body);
            continue;
        }
        kept.push(rec);
        if (/^## Local rules/.test(rec.body) && !have && !added) {
            kept.push({ body: rule, eol: '' });
            added = true;
        }
    }
    return { text: joinRecs(kept, eol), archived };
}
// Every entry with this key goes to the archive, marked superseded. Nothing is deleted.
export function drop(text, key, eol) {
    const kept = [];
    const archived = [];
    let sec = '';
    for (const rec of splitRecs(text)) {
        if (/^## /.test(rec.body))
            sec = rec.body;
        if (sec === '## Entries' && isEntry(rec.body) && lessonKey(bodyOf(rec.body)) === key)
            archived.push(`${rec.body} (superseded)`);
        else
            kept.push(rec);
    }
    return { text: joinRecs(kept, eol), archived };
}
// Entries older than the cutoff date (YYYY-MM-DD) that no local rule covers yet, then the count.
export function review(text, cutoff) {
    const covered = new Set();
    const out = [];
    sections(records(text).map(stripCr)).forEach(({ line, sec, index }) => {
        if (sec === '## Local rules' && /^- /.test(line))
            covered.add(lessonKey(line));
        if (sec === '## Entries' && isEntry(line) && line.slice(2, 12) < cutoff && !covered.has(lessonKey(bodyOf(line))))
            out.push(`L${index + 1}: ${line}`);
    });
    return [...out, `${out.length} unpromoted lesson(s) older than ${cutoff}`];
}
// The "## Local rules" section as it stands, and the count of entries.
export function rulesView(text) {
    const lines = sections(records(text).map(stripCr));
    return {
        rules: lines.filter(s => s.sec === '## Local rules').map(s => s.line),
        entries: lines.filter(s => s.sec === '## Entries' && isEntry(s.line)).length,
    };
}
