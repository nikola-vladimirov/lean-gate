// Tests of the settings writes against edits made elsewhere at the same time (settings-io.ts), over a vault held in memory. It
// reads Obsidian's names, so it runs under plain node (`npm test` in obsidian/, through io-check.mjs). Not a *.test.ts.
import assert from 'node:assert/strict'
import test from 'node:test'
import type { App } from 'obsidian'

import type LeanGatePlugin from './main'
import { load, save, writeText } from './settings-io'

// No settings of this computer are read.
process.env.CLAUDE_CONFIG_DIR = 'Z:/not/there'

const LEAN = '_lean'
const GENERAL = `${LEAN}/general.md`
const front = (line: string): string => `---\n${line}\n---\n`
const flows = (...names: string[]): string => front(`folder_workflows: ${JSON.stringify(names.map(n => ({ path: n, workflow: `${n} text` })))}`)

// Obsidian's adapter while it does not know the files yet. `elsewhere` runs once, when a write has waited for its turn.
function vault(files: Record<string, string>) {
  const disk = new Map(Object.entries(files))
  let elsewhere: (() => void) | undefined
  const turn = (): void => {
    const now = elsewhere
    elsewhere = undefined
    now?.()
  }
  const adapter = {
    exists: async (path: string) => disk.has(path) || [...disk.keys()].some(p => p.startsWith(`${path}/`)),
    read: async (path: string) => disk.get(path),
    mkdir: async () => undefined,
    write: async (path: string, text: string) => {
      turn()
      disk.set(path, text)
    },
    process: async (path: string, edit: (text: string) => string) => {
      turn()
      disk.set(path, edit(disk.get(path) ?? ''))
    },
  }
  const app = { vault: { adapter, getAbstractFileByPath: () => null } } as unknown as App
  return { disk, app, plugin: { app, vaultPath: () => undefined } as unknown as LeanGatePlugin, meanwhile: (f: () => void) => (elsewhere = f) }
}
const paths = async (plugin: LeanGatePlugin): Promise<unknown[]> => ((await load(plugin)).values.effective.folder_workflows as { path: string }[]).map(w => w.path)

test('a list saved here keeps the entry another program added while the save waited', async () => {
  const v = vault({ [GENERAL]: flows('a', 'b') })
  v.meanwhile(() => v.disk.set(GENERAL, flows('a', 'b', 'c')))
  await save(v.plugin, now => ({ folder_workflows: (now.effective.folder_workflows as { path: string }[]).filter(w => w.path !== 'a') }))
  assert.deepEqual(await paths(v.plugin), ['b', 'c'])
})

test('a file that never stops changing is said, not written over', async () => {
  const v = vault({ [GENERAL]: flows('a') })
  let n = 0
  const again = (): void => {
    v.disk.set(GENERAL, flows('a', `x${++n}`))
    v.meanwhile(again)
  }
  v.meanwhile(again)
  await assert.rejects(save(v.plugin, { folder_workflows: [] }), /keeps changing on disk/)
  assert.deepEqual(await paths(v.plugin), ['a', `x${n}`])
})

test('a file Obsidian does not know yet is edited as it is when its turn comes, and a missing one is made', async () => {
  const v = vault({ 'RULES.md': 'old' })
  v.meanwhile(() => v.disk.set('RULES.md', 'new'))
  await writeText(v.app, 'RULES.md', text => `${text}!`)
  assert.equal(v.disk.get('RULES.md'), 'new!')
  await writeText(v.app, 'x/y.md', text => `${text}`)
  assert.equal(v.disk.get('x/y.md'), 'undefined')
})
