// 4.0 P1 (D1, D3), 5.0 (E7): the `_lean/` folder, where the owner's one may be, and its settings by key. Pure: vault-cli.mjs and
// the readers do the file work. The file format and its schema are in leanfile.ts.
// Keys that name programs or switch on unattended runs (release_commands, opencode_*) stay global only (D2).

import { homeOf, LEAN_FILES, readFront, readLeanFile, writeFront } from './leanfile.js'

export { LEAN_FILES, readFront, writeFront }
export const LEAN_DIR = '_lean'
export const leanHome = homeOf

// ---- Settings of `_lean/`.

// Every setting the `_lean/` files hold that passes its check, by top-level key. files: text by file name; missing ones left out.
export const leanSettings = (files: Partial<Record<string, string>>): Record<string, unknown> =>
  Object.assign({}, ...Object.entries(files).map(([name, text]) => (text === undefined ? {} : readLeanFile(name, text).values))) as Record<string, unknown>

// The global settings as lean-gate reads them: a key `_lean/` sets wins whole, the rest comes from lean-gate.json.
export const withLean = (global: Record<string, unknown>, lean: Record<string, unknown>): Record<string, unknown> => ({ ...global, ...lean })

// The folders that may hold the workspace's `_lean/`, nearest first: the folder itself, then each parent.
export function vaultCandidates(dir: string): string[] {
  const parts = dir.replace(/\\/g, '/').replace(/\/+$/, '').split('/')
  const out: string[] = []
  for (let i = parts.length; i >= 1; i--) {
    const p = parts.slice(0, i).join('/')
    if (p !== '') out.push(p)
  }
  return out
}

// 4.0 D22: lean files never live inside a code repo, so a `_lean/` that arrives with a clone is the repo's own, never the owner's (a
// public repo could switch the gate off with one). A folder is inside a repo when it or a folder above it holds `.git`, a folder or a
// file (how a worktree and a submodule mark themselves). exists: a sync check of a path.
// shortcut: lexical, so a link from outside into a repo's subfolder is not seen; upgrade by resolving the real path first.
export const inRepo = (folder: string, exists: (path: string) => boolean): boolean => vaultCandidates(folder).some(c => exists(`${c}/.git`))

// The folders from `dir` up that are not inside a repo, nearest first: the only places the owner's own folders (`_lean/`, `_templates/`)
// can be. What sits in a folder that holds .git, or below one, came with a clone and is the repo's own (D22).
export const outsideRepos = (dir: string, exists: (path: string) => boolean): string[] => vaultCandidates(dir).filter(c => !inRepo(c, exists))

// The nearest folder holding the owner's `_lean/` for `dir` (the folder itself, then each parent): a `_lean/` inside a repo is
// skipped and the walk goes on up. The one rule for the gate (hooks/register.tsx) and the commands (core/vault-cli.mjs).
export const ownerVault = (dir: string, exists: (path: string) => boolean): string | undefined =>
  outsideRepos(dir, exists).find(c => exists(`${c}/${LEAN_DIR}`))

// 5.0: the owner's vault for a folder: the `_lean/` found upwards (ownerVault), else the one the global lean-gate.json names as
// "vault" (a worktree or another folder outside the vault). The named one counts only when it is absolute, holds `_lean/` and is
// not inside a repo (D22). Only the global file may name it, never a project's. The one rule for the gate and the commands.
export function vaultFor(found: string | undefined, pointer: unknown, exists: (path: string) => boolean): string | undefined {
  if (found !== undefined || typeof pointer !== 'string') return found
  const vault = pointer.replace(/\\/g, '/').replace(/\/+$/, '')
  return /^([A-Za-z]:)?(\/|$)/.test(vault) && vault !== '' && exists(`${vault}/${LEAN_DIR}`) && !inRepo(vault, exists) ? vault : undefined
}

// The project's type from its AGENTS.md frontmatter (`type: wordpress-plugin`), for the type rule layer `_lean/rules/<type>.md`.
export function agentsType(agents: string | undefined): string | undefined {
  const t = readFront(agents ?? '').front.type
  return typeof t === 'string' && /^[a-z][a-z0-9-]{0,40}$/.test(t) ? t : undefined
}
