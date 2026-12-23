// The sites the chat's browser may use without asking: the `sites` list in <vault>/_lean/browser.md. A yes from the owner is written
// there. Only http and https have a site. `example.com` covers its subdomains; localhost, 127.0.0.1 and [::1] may name a port.
import type { App } from 'obsidian'
import { editFront, emptyLeanFile, readLeanFile } from '../core/leanfile'

const FILE = 'browser.md'
const DIR = '_lean'
const LOCAL = new Set(['localhost', '127.0.0.1', '[::1]'])

// port: always given for this PC's own addresses, else only when the address names one.
export interface Site { host: string; port: string }
export interface SiteIo { read(): Promise<string | undefined>; write(text: string): Promise<void> }

// Which site an address belongs to; undefined for anything else (file:, data:, a name or password inside the address).
export function siteOf(address: string): Site | undefined {
  let url: URL
  try {
    url = new URL(address)
  } catch {
    return undefined
  }
  if ((url.protocol !== 'http:' && url.protocol !== 'https:') || url.username !== '' || url.password !== '') return undefined
  const host = url.hostname.toLowerCase().replace(/\.$/, '')
  if (host === '') return undefined
  // Every port of this PC is another program, the usual one too: a yes to one is no yes to all.
  return { host, port: url.port === '' && LOCAL.has(host) ? (url.protocol === 'http:' ? '80' : '443') : url.port }
}

// The line a yes writes: the exact host, with its port when it is one of this PC's own addresses.
export const entryFor = (site: Site): string => (LOCAL.has(site.host) && site.port !== '' ? `${site.host}:${site.port}` : site.host)

export function covers(entry: string, site: Site): boolean {
  // eslint-disable-next-line security/detect-unsafe-regex -- security-ok: one optional port group, nothing repeated
  const m = /^(\[[^\]]*\]|[^:[\]]+)(?::(\d{1,5}))?$/.exec(entry.trim().toLowerCase())
  if (m === null) return false
  const host = (m[1] ?? '').replace(/\.$/, '')
  if (m[2] !== undefined && m[2] !== site.port) return false
  if (host === site.host) return true
  // Only a name with a dot covers subdomains, and an IP address never does.
  return host.includes('.') && !/^[\d.]+$/.test(host) && site.host.endsWith(`.${host}`)
}

const listOf = (values: Record<string, unknown>): string[] => (Array.isArray(values.sites) ? values.sites.filter((s): s is string => typeof s === 'string') : [])

export class SiteList {
  // Two yeses at once are written one after the other, so neither is lost.
  private writing: Promise<unknown> = Promise.resolve()

  constructor(private readonly io: SiteIo) {}

  async allowed(url: string): Promise<boolean> {
    const site = siteOf(url)
    if (site === undefined) return false
    const text = await this.io.read()
    return text !== undefined && listOf(readLeanFile(FILE, text).values).some(e => covers(e, site))
  }

  allow(url: string): Promise<void> {
    const work = this.writing.then(() => this.add(url))
    this.writing = work.catch(() => undefined)
    return work
  }

  private async add(url: string): Promise<void> {
    const site = siteOf(url)
    if (site === undefined) throw new Error('That address has no site.')
    const text = (await this.io.read()) ?? emptyLeanFile(FILE)
    const read = readLeanFile(FILE, text)
    // A list with a mistake in it would be overwritten by the new one, and the owner's entries lost.
    const bad = read.problems.find(p => p.key === 'sites' || p.key === '')
    if (bad !== undefined) throw new Error(`${DIR}/${FILE} has a mistake on line ${bad.line}; fix it, and the site can be saved there.`)
    const list = listOf(read.values)
    if (list.some(e => covers(e, site))) return
    const entry = entryFor(site)
    const next = editFront(text, { sites: [...list, entry] })
    // A name the file does not take (one word, or [::1]) would sit there as a mistake.
    if (!listOf(readLeanFile(FILE, next).values).includes(entry)) throw new Error(`${entry} cannot be saved in ${DIR}/${FILE}.`)
    await this.io.write(next)
  }
}

// The file in this Obsidian vault. inRepo: the vault is inside a git repository, so its _lean/ came with a clone and does not count: every
// site is asked about, and a yes holds for the chat only.
export function vaultSiteIo(app: App, inRepo: () => boolean): SiteIo {
  const path = `${DIR}/${FILE}`
  const { adapter } = app.vault
  return {
    read: async () => (!inRepo() && (await adapter.exists(path)) ? adapter.read(path) : undefined),
    write: async text => {
      if (inRepo()) throw new Error('This vault is inside a git repository.')
      if (!(await adapter.exists(DIR))) await adapter.mkdir(DIR)
      await adapter.write(path, text)
    },
  }
}
