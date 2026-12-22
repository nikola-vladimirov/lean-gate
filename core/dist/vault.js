// 4.0 P1 (D1, D3), 5.0 (E7): the `_lean/` folder, where the owner's one may be, and its settings by key. Pure: vault-cli.mjs and
// the readers do the file work. The file format and its schema are in leanfile.ts.
// Keys that name programs or switch on unattended runs (release_commands, opencode_*) stay global only (D2).
import { DOTTED, homeOf, LEAN_FILES, readFront, readLeanFile, writeFront } from './leanfile.js';
export { LEAN_FILES, readFront, writeFront };
export const LEAN_DIR = '_lean';
export const LEAN_KEYS = Object.values(LEAN_FILES).flatMap(f => f.keys);
export const leanHome = homeOf;
const isObj = (v) => typeof v === 'object' && v !== null && !Array.isArray(v);
// ---- Settings in and out of `_lean/`.
// Every setting the `_lean/` files hold that passes its check, by top-level key. files: text by file name; missing ones left out.
export const leanSettings = (files) => Object.assign({}, ...Object.entries(files).map(([name, text]) => (text === undefined ? {} : readLeanFile(name, text).values)));
// The global settings as lean-gate reads them: a key `_lean/` sets wins whole, the rest comes from lean-gate.json.
export const withLean = (global, lean) => ({ ...global, ...lean });
// The `_lean/` files for a lean-gate.json object: only the keys it sets, each file with a plain-words body.
export function toLean(global) {
    const out = {};
    for (const [name, f] of Object.entries(LEAN_FILES)) {
        const front = [];
        for (const [k, v] of Object.entries(global)) {
            if (!f.keys.includes(k))
                continue;
            if (DOTTED.has(k) && isObj(v))
                for (const [sub, x] of Object.entries(v))
                    front.push([`${k}.${sub}`, x]);
            else
                front.push([k, v]);
        }
        if (front.length === 0)
            continue;
        // eslint-disable-next-line security/detect-object-injection -- security-ok: name is a LEAN_FILES key
        out[name] = `${writeFront(Object.fromEntries(front))}\n# ${f.title}\n\n${f.about}\n\nlean-gate reads these values before ~/.claude/lean-gate.json. Only the owner edits this file (agents are stopped); Obsidian's Properties view edits the values above.\n`;
    }
    return out;
}
// The folders that may hold the workspace's `_lean/`, nearest first: the folder itself, then each parent.
export function vaultCandidates(dir) {
    const parts = dir.replace(/\\/g, '/').replace(/\/+$/, '').split('/');
    const out = [];
    for (let i = parts.length; i >= 1; i--) {
        const p = parts.slice(0, i).join('/');
        if (p !== '')
            out.push(p);
    }
    return out;
}
// 4.0 D22: lean files never live inside a code repo, so a `_lean/` that arrives with a clone is the repo's own, never the owner's (a
// public repo could switch the gate off with one). A folder is inside a repo when it or a folder above it holds `.git`, a folder or a
// file (how a worktree and a submodule mark themselves). exists: a sync check of a path.
// shortcut: lexical, so a link from outside into a repo's subfolder is not seen; upgrade by resolving the real path first.
export const inRepo = (folder, exists) => vaultCandidates(folder).some(c => exists(`${c}/.git`));
// The folders from `dir` up that are not inside a repo, nearest first: the only places the owner's own folders (`_lean/`, `_templates/`)
// can be. What sits in a folder that holds .git, or below one, came with a clone and is the repo's own (D22).
export const outsideRepos = (dir, exists) => vaultCandidates(dir).filter(c => !inRepo(c, exists));
// The nearest folder holding the owner's `_lean/` for `dir` (the folder itself, then each parent): a `_lean/` inside a repo is
// skipped and the walk goes on up. The one rule for the gate (hooks/register.tsx) and the commands (core/vault-cli.mjs).
export const ownerVault = (dir, exists) => outsideRepos(dir, exists).find(c => exists(`${c}/${LEAN_DIR}`));
// 5.0: the owner's vault for a folder: the `_lean/` found upwards (ownerVault), else the one the global lean-gate.json names as
// "vault" (a worktree or another folder outside the vault). The named one counts only when it is absolute, holds `_lean/` and is
// not inside a repo (D22). Only the global file may name it, never a project's. The one rule for the gate and the commands.
export function vaultFor(found, pointer, exists) {
    if (found !== undefined || typeof pointer !== 'string')
        return found;
    const vault = pointer.replace(/\\/g, '/').replace(/\/+$/, '');
    return /^([A-Za-z]:)?(\/|$)/.test(vault) && vault !== '' && exists(`${vault}/${LEAN_DIR}`) && !inRepo(vault, exists) ? vault : undefined;
}
// The project's type from its AGENTS.md frontmatter (`type: wordpress-plugin`), for the type rule layer `_lean/rules/<type>.md`.
export function agentsType(agents) {
    const t = readFront(agents ?? '').front.type;
    return typeof t === 'string' && /^[a-z][a-z0-9-]{0,40}$/.test(t) ? t : undefined;
}
