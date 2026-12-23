// A test plugin of its own for live checks of the tools: the real server, web viewer and terminal tools, with the allowed sites
// kept in memory, so a test writes into no settings folder. Build into a scratch folder, add a manifest (id lg-tools-test) and
// install in a scratch vault only:
//   npx esbuild probe/live-entry.ts --bundle --platform=node --format=cjs --external:obsidian --external:electron --outfile=<folder>/main.js
// A test reads window.__lgTest (the cards asked for, the answer to give, the site list's text) and window.__lg.spec (the server).
import { FileSystemAdapter, Plugin } from 'obsidian'

import { createBrowserTools } from '../browser'
import type { ConfirmSpec, SideSessions } from '../chat-types'
import { SiteList } from '../sites'
import { createTerminalTools } from '../terminal'
import { createToolServer } from '../tools-server'

interface Harness { asks: ConfirmSpec[]; answer: boolean; saved: () => string | undefined }

export default class ToolsTest extends Plugin {
  override async onload(): Promise<void> {
    let saved: string | undefined
    const sites = new SiteList({
      read: async () => saved,
      write: async text => {
        saved = text
      },
    })
    const test: Harness = { asks: [], answer: false, saved: () => saved }
    const none = async (): Promise<never> => {
      throw new Error('Side sessions are not part of this test.')
    }
    const sessions: SideSessions = { propose: none, start: none, list: () => [], read: () => undefined }
    const server = createToolServer({
      app: this.app,
      sites,
      browser: createBrowserTools(this.app),
      terminal: createTerminalTools(this.app),
      sessions,
      confirm: async (_key, spec) => {
        test.asks.push(spec)
        return test.answer
      },
    })
    const adapter = this.app.vault.adapter
    if (!(adapter instanceof FileSystemAdapter)) return
    const spec = await server.register('live', adapter.getBasePath())
    Object.assign(window, { __lgTest: test, __lg: { spec } })
    this.register(() => void server.stop())
  }
}
