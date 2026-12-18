// 4.0 D49: project templates with versions. A template is `_templates/<type>/` with `TEMPLATE.md` (frontmatter `type`,
// `version: <major.minor>`); a project made from it records `template: <type>@<version>` in its AGENTS.md. Pure: this only
// plans an upgrade; the CLI shows the plan, backs up, applies and can undo. The owner decides per project.
import { setFrontmatter } from './jobs.js'
import { readFront } from './vault.js'

export function parseVersion(s: string): [number, number] | undefined {
  const m = /^(\d{1,6})\.(\d{1,6})$/.exec(s)
  return m === null ? undefined : [Number(m[1]), Number(m[2])]
}

export function compareVersions(a: string, b: string): number {
  const pa = parseVersion(a)
  const pb = parseVersion(b)
  if (pa === undefined || pb === undefined) throw new Error('bad version')
  if (pa[0] !== pb[0]) return pa[0] < pb[0] ? -1 : 1
  if (pa[1] !== pb[1]) return pa[1] < pb[1] ? -1 : 1
  return 0
}

export const TYPE = /^[a-z0-9][a-z0-9-]{0,40}$/

export function templateOf(agentsMd: string): { type: string; version: string } | undefined {
  const raw = readFront(agentsMd).front.template
  if (typeof raw !== 'string') return undefined
  const at = raw.lastIndexOf('@')
  const type = raw.slice(0, at)
  const version = raw.slice(at + 1)
  return at > 0 && TYPE.test(type) && parseVersion(version) !== undefined ? { type, version } : undefined
}

// A path an upgrade never touches: absolute, `..`, a NUL, or lean-gate's own `_lean/` (any case, as on Windows).
function unsafePath(p: string): boolean {
  const n = p.replace(/\\/g, '/')
  if (n.includes('\0') || n.startsWith('/') || /^[A-Za-z]:/.test(n)) return true
  const segments = n.split('/')
  return segments.includes('..') || (segments[0] ?? '').toLowerCase() === '_lean'
}

const has = (o: Record<string, string>, k: string) => Object.hasOwn(o, k)

// What moving a project from one template version to the next would do. Nothing is ever removed: a file the new version
// dropped is kept. update: the owner never changed it and the template did; conflict: both changed it.
export function upgradePlan(project: Record<string, string>, oldTpl: Record<string, string>, newTpl: Record<string, string>): { add: string[]; update: string[]; keep: string[]; conflict: string[] } {
  const plan = { add: [] as string[], update: [] as string[], keep: [] as string[], conflict: [] as string[] }
  const all = new Set([...Object.keys(project), ...Object.keys(newTpl)].filter(p => !unsafePath(p) && p.replace(/\\/g, '/') !== 'TEMPLATE.md'))
  for (const p of all) {
    const inProject = has(project, p)
    if (!inProject) {
      plan.add.push(p)
      continue
    }
    if (!has(newTpl, p) || !has(oldTpl, p) || newTpl[p] === oldTpl[p] || project[p] === newTpl[p]) plan.keep.push(p)
    else if (project[p] === oldTpl[p]) plan.update.push(p)
    else plan.conflict.push(p)
  }
  for (const list of Object.values(plan)) list.sort()
  return plan
}

// AGENTS.md with `template: <type>@<version>`, every other byte kept.
export function stampTemplate(agentsMd: string, type: string, version: string): string {
  if (!TYPE.test(type) || parseVersion(version) === undefined) throw new Error('bad template type or version')
  return setFrontmatter(agentsMd, { template: `${type}@${version}` })
}
