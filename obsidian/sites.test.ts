import { expect, test } from 'claude-code/testing'

import { SiteList, covers, entryFor, siteOf, vaultSiteIo, type Site } from './sites'

const at = (address: string): Site => {
  const site = siteOf(address)
  if (site === undefined) throw new Error(`no site in ${address}`)
  return site
}

function memory(start?: string): { list: SiteList; text: () => string | undefined } {
  let text = start
  return {
    text: () => text,
    list: new SiteList({
      read: async () => text,
      write: async next => {
        text = next
      },
    }),
  }
}

test('sites: only an http or https address without a name or password has a site', () => {
  expect(siteOf('https://Example.COM./a?b')).toEqual({ host: 'example.com', port: '' })
  expect(siteOf('http://localhost:8765/x')).toEqual({ host: 'localhost', port: '8765' })
  for (const bad of ['file:///c:/x', 'data:text/html,hi', 'javascript:alert(1)', 'ftp://example.com', 'https://me@example.com', 'https://:pw@example.com', 'about:blank', 'not an address']) {
    expect(siteOf(bad)).toBeUndefined()
  }
})

test('sites: an entry covers its host and subdomains, an entry with a port only that port', () => {
  expect(covers('example.com', at('https://docs.example.com/'))).toBe(true)
  expect(covers('example.com', at('https://badexample.com/'))).toBe(false)
  expect(covers('example.com', at('https://example.com.evil.org/'))).toBe(false)
  expect(covers('docs.example.com', at('https://example.com/'))).toBe(false)
  expect(covers('localhost:8765', at('http://localhost:8765/'))).toBe(true)
  expect(covers('localhost:8765', at('http://localhost:9000/'))).toBe(false)
  expect(covers('localhost', at('http://localhost:9000/'))).toBe(true)
  expect(covers('localhost', at('http://evil.localhost/'))).toBe(false)
  expect(entryFor(at('http://127.0.0.1:8080/'))).toBe('127.0.0.1:8080')
  expect(entryFor(at('https://example.com:8443/'))).toBe('example.com')
  // a yes to this PC's own web server is no yes to every other port of it
  expect(entryFor(at('http://localhost/'))).toBe('localhost:80')
  expect(entryFor(at('https://127.0.0.1/'))).toBe('127.0.0.1:443')
  expect(covers('localhost:80', at('http://localhost/x'))).toBe(true)
  expect(covers('localhost:80', at('http://localhost:9222/json'))).toBe(false)
  expect(covers('localhost', at('http://localhost/'))).toBe(true)
})

test('sites: a yes is added to browser.md and the owner text stays', async () => {
  const none = memory()
  expect(await none.list.allowed('http://localhost:8765/')).toBe(false)
  await none.list.allow('http://localhost:8765/a')
  expect(none.text()).toContain('sites: ["localhost:8765"]')
  expect(await none.list.allowed('http://localhost:8765/b')).toBe(true)
  // the block list Obsidian's Properties view writes, and a body of the owner's own
  const kept = memory('---\nsites:\n  - example.com\n---\n# Browser\n\nMy own note.\n')
  expect(await kept.list.allowed('https://www.example.com/')).toBe(true)
  await kept.list.allow('https://docs.example.org/')
  expect(kept.text()).toContain('My own note.')
  expect(await kept.list.allowed('https://example.com/')).toBe(true)
  expect(await kept.list.allowed('https://docs.example.org/')).toBe(true)
  const before = kept.text()
  await kept.list.allow('https://api.docs.example.org/')
  expect(kept.text()).toBe(before)
})

test('sites: a file with a mistake is not overwritten, and a name it cannot hold is not written', async () => {
  const broken = memory('---\nsites: nonsense\n---\n')
  await expect(broken.list.allow('https://example.com/')).rejects.toThrow('mistake')
  expect(broken.text()).toBe('---\nsites: nonsense\n---\n')
  const one = memory()
  await expect(one.list.allow('http://intranet/')).rejects.toThrow('cannot be saved')
  expect(one.text()).toBeUndefined()
})

test('sites: the list of a vault inside a git repository does not count, and nothing is written there', async () => {
  const wrote: string[] = []
  const adapter = { exists: async () => true, read: async () => '---\nsites: ["example.com"]\n---\n', write: async (path: string) => void wrote.push(path) }
  const app = { vault: { adapter } } as unknown as Parameters<typeof vaultSiteIo>[0]
  expect(await new SiteList(vaultSiteIo(app, () => false)).allowed('https://example.com/')).toBe(true)
  const cloned = new SiteList(vaultSiteIo(app, () => true))
  expect(await cloned.allowed('https://example.com/')).toBe(false)
  await expect(cloned.allow('https://example.com/')).rejects.toThrow('git repository')
  expect(wrote).toEqual([])
})
