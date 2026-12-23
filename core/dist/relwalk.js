// Pure helpers for the release walk (4.0 P8, ported from bin/lib/release.sh): when a step runs, waits or is skipped, what an outward
// step says it will do, the version a release may name, the packs a repo lists, the findings of an audit and the record of the
// steps the owner said yes to. The walk itself (git, processes, files) is core/release-cli.mjs.
import { tailLines } from './memcmd.js';
// A release version names a tag and the findings file: a version, never a path.
export function versionProblem(version) {
    const bad = !/^[0-9]/.test(version) || /[^0-9A-Za-z.+-]/.test(version) || version.includes('..');
    return bad ? `release: ${version} is not a release version (like 1.2.3 or 1.2.3-beta.1)` : undefined;
}
// One row of `release plan --tsv`: step, outward, asks, staging, command; tabs in a row run together (read with IFS a tab).
export function planRow(line) {
    const [step = '', , asks = '', staging = ''] = line.replace(/^\t+/, '').split(/\t+/);
    return { step, asks: asks === '1', staging: staging === '1' };
}
// What the walk does with a step: a step that asks the owner runs only when --go names it, and is passed over when an earlier walk
// ran it after that yes; everything else runs.
export function walkAction(asks, go, step, done) {
    if (!asks || go === step)
        return 'run';
    return done ? 'skip' : 'stop';
}
// What an outward step will do, shown before the owner is asked (D22). command is release_commands.<step>, if there is one.
export function describeStep(step, version, command) {
    if (step === 'push')
        return `git push origin HEAD, then git push origin v${version}`;
    if (step === 'github-release')
        return `gh release create v${version} --title v${version} with the changelog section as notes${version.includes('-') ? ', marked pre-release' : ''}`;
    return `run release_commands.${step}: ${command === undefined || command === '' ? '<none set>' : command}`;
}
// The packs a repo lists: every "lean-gate packs: a, b" line of AGENTS.md (a leading - or *), split at commas and spaces, lower case.
export function packsOf(agents) {
    const packs = [];
    for (const line of agents.split('\n')) {
        const found = /^[-*]?[ \t\r\n\f\v]*lean-gate packs:[ \t\r\n\f\v]*(.*)$/.exec(line.replace(/\r$/, ''));
        if (found !== null)
            packs.push(...(found[1] ?? '').split(/[, ]+/).filter(Boolean).map(pack => pack.replace(/[A-Z]+/g, part => part.toLowerCase())));
    }
    return packs;
}
// How many findings an audit printed: the lines that name one ("file:line:") or what its closing count says, whichever is more (a finding
// about a whole file has no line number, and a file name can hold a space). Then the last lines of its output, as the walk shows them.
export function findingCount(out) {
    const lines = out.split('\n');
    let said = 0;
    for (const line of lines) {
        const n = /^SECURITY AUDIT: (\d+) finding|^SCAN: (\d+) critical, (\d+) warning, (\d+) info/.exec(line);
        said += (n ?? []).slice(1).reduce((sum, part) => sum + Number(part ?? 0), 0);
    }
    return Math.max(said, lines.filter(line => /^[^ ]+:[0-9]+:/.test(line)).length);
}
export const lastLines = (out, count) => tailLines(`${out}\n`, count);
// What `scan chain review` printed, as the list the review plan takes: the lines joined by commas, none at the end.
export const outsideList = (chain) => chain.replace(/\n/g, ',').replace(/,$/, '');
// The first line of a text (head -n 1), with its line end when it had one.
export const firstLine = (text) => {
    const end = text.indexOf('\n');
    return end < 0 ? text : text.slice(0, end + 1);
};
// The record of an outward step that ran: folder, target, version, step.
export const doneLine = (folder, target, version, step) => [folder, target, version, step].join('\t');
// A folder as Git Bash spelled it (E:/x as /e/x), for the records an earlier walk made in that form.
export const msysForm = (folder) => folder.replace(/^([A-Za-z]):(\/|$)/, (_, drive, slash) => `/${drive.toLowerCase()}${slash}`);
