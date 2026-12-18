// lean-gate ignore: the .ignore lines (ripgrep reads them, so Grep and Glob skip those paths) for big folders that are not
// registered projects, plus backups, archives, releases and zips. Ported from bin/lean-gate cmd_ignore (4.0 P8). The counting
// of files and the git calls are the CLI's.
import { asciiLower, escapeGlob, gateNorm } from './shellbits.js'

export const BIG = 5000 // a folder with more files than this goes in
export const FIXED = ['backups/', 'archive/', 'releases/', '*.zip']

// The child folders to count: not backups, archive or releases (they have lines of their own), and not a registered project or a
// folder holding one. dir and the registry are compared through gateNorm, lower case, as the registry writes them.
export function countable(kids: string[], dir: string, registered: string[]): string[] {
  const base = gateNorm(dir)
  return kids.filter(kid => {
    if (/^(backups|archive|releases)$/.test(kid)) return false
    const path = `${base}/${asciiLower(kid)}`
    return !registered.some(r => r === path || r.startsWith(`${path}/`))
  })
}

// "/name/" as a .ignore line: a folder at the top, with the characters a glob reads as its own escaped.
export const bigLine = (name: string): string => `/${escapeGlob(name)}/`
// "!/name/": a repo of its own that the folder's .gitignore hides, put back.
export const hiddenRepoLine = (name: string): string => `!/${escapeGlob(name)}/`

// What the file lacks: the wanted lines in order, once each, minus the lines it has (its CRs ignored).
export function missing(wanted: string[], existing: string): string[] {
  const have = new Set(existing.replace(/\r/g, '').replace(/\n+$/, '').split('\n'))
  return wanted.filter(line => {
    if (have.has(line)) return false
    have.add(line)
    return true
  })
}
