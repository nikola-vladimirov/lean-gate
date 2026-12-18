// lean-gate map: the outline of one file, "start-end  signature", nested by heading level or indentation. Ported from the awk in
// bin/lean-gate map_file (4.0 P8); the same rules, so the same lines.
import { asciiLower, cutBytes, records, stripCr } from './shellbits.js';
// shortcut: the method pattern (the one with [^;]* inside) is not tried on an indented line over 10000 characters, where awk
// tried it; the backtracking regex could stall there. A minified bundle starts at column 0 and never reaches it.
const MAX_METHOD_LINE = 10000;
const indent = (s) => {
    let width = 0;
    for (const c of s) {
        if (c === ' ')
            width++;
        else if (c === '\t')
            width += 4;
        else
            break;
    }
    return width;
};
// The line without its leading blanks and its trailing blanks and braces, cut to 110 bytes (done by hand: a regex on a
// five-megabyte minified line is slow).
function signature(line) {
    let from = 0;
    while (from < line.length && (line[from] === ' ' || line[from] === '\t'))
        from++;
    let to = line.length;
    while (to > from && (line[to - 1] === ' ' || line[to - 1] === '\t' || line[to - 1] === '{'))
        to--;
    return cutBytes(line.slice(from, to), 110);
}
const when = (test) => line => (test(line) ? indent(line) : undefined);
const JS = /^(js|jsx|ts|tsx|mjs|cjs|vue|svelte)$/;
const JVM = /^(java|kt|kts|cs|swift|scala|dart)$/;
const SHELL = /^(sh|bash|zsh)$/;
// The line that opens a symbol in this language: its level (the indent) or undefined. Markdown is handled apart (it has fences).
function opener(ext) {
    if (ext === 'php') {
        return when(l => /^[ \t]*((abstract|final|readonly)[ \t]+)*(class|interface|trait|enum)[ \t]+[A-Za-z_]/.test(l) || /^[ \t]*((public|protected|private|static|abstract|final)[ \t]+)*function[ \t]+&?[A-Za-z_]/.test(l));
    }
    if (JS.test(ext)) {
        return when(l => /^[ \t]*(export[ \t]+)?(default[ \t]+)?(abstract[ \t]+)?(class|interface)[ \t]+[A-Za-z_$]/.test(l) ||
            /^[ \t]*(export[ \t]+)?(default[ \t]+)?(async[ \t]+)?function[ \t*]/.test(l) ||
            /^[ \t]*(export[ \t]+)?(const|let|var)[ \t]+[A-Za-z_$][A-Za-z0-9_$]*[ \t]*=[ \t]*(async[ \t]+)?(function|\([^)]*\)[ \t]*=>|[A-Za-z_$][A-Za-z0-9_$]*[ \t]*=>)/.test(l) ||
            (l.length <= MAX_METHOD_LINE && /^[ \t]+((public|private|protected|static|async|get|set|readonly)[ \t]+)*[A-Za-z_$#][A-Za-z0-9_$]*[ \t]*\([^;]*\)[ \t]*(:[^{;]*)?\{[ \t]*$/.test(l) && !/^[ \t]*(if|for|while|switch|catch|return|else|do|with)[ \t(]/.test(l)));
    }
    if (ext === 'py')
        return when(l => /^[ \t]*(async[ \t]+)?def[ \t]+/.test(l) || /^[ \t]*class[ \t]+[A-Za-z_]/.test(l));
    if (ext === 'go')
        return l => (/^func[ \t]/.test(l) || /^type[ \t]+[A-Za-z_][A-Za-z0-9_]*[ \t]+(struct|interface)/.test(l) ? 0 : undefined);
    if (ext === 'rb')
        return when(l => /^[ \t]*(def|class|module)[ \t]/.test(l));
    if (ext === 'rs')
        return when(l => /^[ \t]*(pub(\([^)]*\))?[ \t]+)?(async[ \t]+)?(unsafe[ \t]+)?(fn|struct|enum|trait|impl|mod)[ \t<]/.test(l));
    if (JVM.test(ext)) {
        return when(l => /^[ \t]*((public|private|protected|internal|static|final|abstract|override|open|sealed|data|partial|async|virtual)[ \t]+)*(class|interface|enum|record|struct|object|fun|func|protocol|extension)[ \t]/.test(l) ||
            (/^[ \t]*(public|private|protected|internal)[ \t]+[^=;(]*\(/.test(l) && !/;[ \t]*$/.test(l)));
    }
    if (SHELL.test(ext))
        return when(l => /^[ \t]*(function[ \t]+)?[A-Za-z_][A-Za-z0-9_]*[ \t]*\(\)[ \t]*\{?/.test(l));
    return undefined;
}
function symbols(lines, ext) {
    if (ext === 'md' || ext === 'markdown') {
        let fence = false;
        const found = [];
        lines.forEach((line, i) => {
            if (/^```/.test(line))
                fence = !fence;
            const heading = /^(#+) /.exec(line);
            if (!fence && heading?.[1] !== undefined)
                found.push({ level: heading[1].length, line: i + 1, sig: signature(line) });
        });
        return found;
    }
    const opens = opener(ext);
    if (opens === undefined)
        return undefined;
    const found = [];
    lines.forEach((line, i) => {
        const level = opens(line);
        if (level !== undefined)
            found.push({ level, line: i + 1, sig: signature(line) });
    });
    return found;
}
// The file extension that picks the rules: after the last dot, lower case; with no dot, from the #! line.
export function extOf(base, firstLine) {
    if (base.includes('.'))
        return asciiLower(base.slice(base.lastIndexOf('.') + 1));
    const shebang = (word) => firstLine.startsWith('#!') && firstLine.includes(word, 2);
    if (shebang('python'))
        return 'py';
    if (shebang('node'))
        return 'js';
    if (shebang('ruby'))
        return 'rb';
    if (shebang('php'))
        return 'php';
    if (shebang('sh'))
        return 'sh';
    return 'none';
}
// The lines map prints under the "N lines" header.
export function outline(text, ext) {
    const lines = records(text).map(stripCr);
    const syms = symbols(lines, ext);
    if (syms === undefined) {
        return lines.length > 0 ? [`(no outline for .${ext} files: use grep -n to find the lines, then read a range)`] : ['(no headings or symbols found)'];
    }
    const rows = [];
    const open = [];
    syms.forEach((sym, k) => {
        let end = lines.length;
        for (let j = k + 1; j < syms.length; j++) {
            const other = syms[j];
            if (other !== undefined && other.level <= sym.level) {
                end = other.line - 1;
                break;
            }
        }
        while (open.length > 0 && (open[open.length - 1]?.level ?? 0) >= sym.level)
            open.pop();
        rows.push(`${String(sym.line).padStart(6)}-${String(end).padEnd(6)} ${'  '.repeat(open.length)}${sym.sig}`);
        open.push(sym);
    });
    return rows.length > 0 ? rows : ['(no headings or symbols found)'];
}
