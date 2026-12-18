import { expect, test } from 'claude-code/testing'

import { ALWAYS_STRIP, PRESETS, PROVIDER_KEYS, accountStrip, envFor, importAgentClient, keysInEnv } from './agents'
import type { ChatAgent } from './chat-types'

const agent = (over: Partial<ChatAgent> = {}): ChatAgent => ({
  id: 'demo',
  name: 'Demo',
  command: 'demo-acp',
  args: [],
  keyVars: ['DEMO_API_KEY', 'DEMO_TOKEN'],
  enabled: true,
  pools: ['account', 'api'],
  ...over,
})

test('PRESETS names the nine agents, enables only claude-code and opencode, and keeps the contract key variables', () => {
  expect(PRESETS.map(a => a.id)).toEqual(['claude-code', 'opencode', 'codex', 'gemini', 'mistral-vibe', 'kiro', 'hermes', 'pi', 'grok'])
  expect(PRESETS.filter(a => a.enabled).map(a => a.id)).toEqual(['claude-code', 'opencode'])
  expect(PRESETS.find(a => a.id === 'claude-code')).toMatchObject({ command: 'claude-agent-acp', keyVars: ['ANTHROPIC_API_KEY'], pools: ['account', 'api'] })
  expect(PRESETS.find(a => a.id === 'mistral-vibe')).toMatchObject({ command: 'vibe-acp', args: [], keyVars: ['MISTRAL_API_KEY'] })
  expect(PRESETS.find(a => a.id === 'grok')).toMatchObject({ args: ['agent', 'stdio'], keyVars: ['XAI_API_KEY'] })
})

test('envFor account strips every key variable and the auth token, keeps the rest, drops undefined and never mutates the base', () => {
  const base: Record<string, string | undefined> = { DEMO_API_KEY: 'k1', DEMO_TOKEN: 'k2', ANTHROPIC_AUTH_TOKEN: 'token', PATH: 'C:/bin', EMPTY: undefined }
  const before = JSON.stringify(base)
  expect(envFor(base, agent(), 'account', undefined, undefined, 'linux')).toEqual({ PATH: 'C:/bin' })
  expect(JSON.stringify(base)).toBe(before)
})

test('envFor account removes ANTHROPIC_API_KEY for claude-code even when keyVars no longer lists it', () => {
  const edited = agent({ id: 'claude-code', keyVars: [] })
  expect(envFor({ ANTHROPIC_API_KEY: 'secret', ANTHROPIC_AUTH_TOKEN: 'token', PATH: 'p' }, edited, 'account', undefined, undefined, 'linux')).toEqual({ PATH: 'p' })
})

test('envFor account strips every known key variable for every agent, also one whose own list is empty (OpenCode)', () => {
  const opencode = PRESETS.find(a => a.id === 'opencode')
  if (opencode === undefined) throw new Error('no opencode preset')
  const keys = Object.fromEntries(PROVIDER_KEYS.map(k => [k, 'secret']))
  expect(envFor({ ...keys, MISTRAL_API_KEY: 'm', PATH: 'p' }, opencode, 'account', undefined, undefined, 'linux')).toEqual({ PATH: 'p' })
  // on Windows whatever the case of the name
  expect(envFor({ openai_api_key: 'x', Groq_Api_Key: 'y', Path: 'C:/bin' }, opencode, 'account', undefined, undefined, 'win32')).toEqual({ Path: 'C:/bin' })
  // a second Claude Code entry under another id loses ANTHROPIC_API_KEY too: the rule is on the variable, not the id
  expect(envFor({ ANTHROPIC_API_KEY: 'k', PATH: 'p' }, agent({ id: 'claude-code-2', keyVars: [] }), 'account', undefined, undefined, 'linux')).toEqual({ PATH: 'p' })
  // the key variables of the owner's own agents are stripped for every account chat
  const mine = agent({ id: 'mine', keyVars: ['MINE_KEY'] })
  expect(envFor({ MINE_KEY: 'k', PATH: 'p' }, opencode, 'account', undefined, undefined, 'linux', [mine])).toEqual({ PATH: 'p' })
  // the API pool goes without every other provider's key too, so the agent can only use the one chosen
  expect(envFor({ OPENAI_API_KEY: 'o', anthropic_api_key: 'a', MINE_KEY: 'm', PATH: 'p' }, agent(), 'api', 'k', undefined, 'win32', [mine])).toEqual({ DEMO_API_KEY: 'k', PATH: 'p' })
  const openaiOnly = agent({ id: 'opencode-api', keyVars: ['OPENAI_API_KEY'] })
  expect(envFor({ OPENAI_API_KEY: 'os', ANTHROPIC_API_KEY: 'a', GROQ_API_KEY: 'g', PATH: 'p' }, openaiOnly, 'api', 'chosen', undefined, 'linux')).toEqual({ OPENAI_API_KEY: 'chosen', PATH: 'p' })
  expect(accountStrip([mine])).toContain('MINE_KEY')
  for (const k of ['ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'OPENAI_API_KEY', 'CODEX_API_KEY', 'GEMINI_API_KEY', 'GOOGLE_API_KEY', 'MISTRAL_API_KEY', 'XAI_API_KEY', 'OPENROUTER_API_KEY', 'DEEPSEEK_API_KEY', 'GROQ_API_KEY']) {
    expect(accountStrip([])).toContain(k)
  }
})

test('envFor on win32 strips a key variable whatever its case', () => {
  const claude = agent({ id: 'claude-code', keyVars: ['ANTHROPIC_API_KEY'] })
  const base = { anthropic_api_key: 'secret', anthropic_auth_token: 'token', Path: 'C:/bin' }
  expect(envFor(base, claude, 'account', undefined, undefined, 'win32')).toEqual({ Path: 'C:/bin' })
})

test('envFor api sets the first key variable, removes the others and the auth token, and fails closed without a key', () => {
  const base = { DEMO_API_KEY: 'old', DEMO_TOKEN: 'token', PATH: 'p' }
  expect(envFor(base, agent(), 'api', 'new-key', undefined, 'linux')).toEqual({ DEMO_API_KEY: 'new-key', PATH: 'p' })
  // a token in the OS cannot override the chosen key, whatever the case of its name on win32
  expect(envFor({ ...base, ANTHROPIC_AUTH_TOKEN: 'os-token' }, agent(), 'api', 'new-key', undefined, 'linux')).toEqual({ DEMO_API_KEY: 'new-key', PATH: 'p' })
  expect(envFor({ anthropic_auth_token: 'os-token', Path: 'C:/bin' }, agent(), 'api', 'new-key', undefined, 'win32')).toEqual({ DEMO_API_KEY: 'new-key', Path: 'C:/bin' })
  // the key stays even when its own variable is one the account pool strips
  expect(envFor({ ANTHROPIC_AUTH_TOKEN: 'os-token' }, agent({ keyVars: ['ANTHROPIC_AUTH_TOKEN'] }), 'api', 'new-key', undefined, 'linux')).toEqual({ ANTHROPIC_AUTH_TOKEN: 'new-key' })
  expect(() => envFor(base, agent(), 'api', '', undefined, 'linux')).toThrow('no API key for Demo')
  expect(() => envFor(base, agent(), 'api', undefined, undefined, 'linux')).toThrow('no API key for Demo')
  expect(() => envFor(base, agent({ keyVars: [] }), 'api', 'new-key', undefined, 'linux')).toThrow('no API key for Demo')
})

test('envFor sets CLAUDE_CODE_EXECUTABLE only for claude-code and only when given', () => {
  const claude = agent({ id: 'claude-code', keyVars: ['ANTHROPIC_API_KEY'] })
  expect(envFor({}, claude, 'account', undefined, 'C:/claude.exe', 'linux')).toEqual({ CLAUDE_CODE_EXECUTABLE: 'C:/claude.exe' })
  expect(envFor({}, claude, 'api', 'key', 'C:/claude.exe', 'linux')).toEqual({ ANTHROPIC_API_KEY: 'key', CLAUDE_CODE_EXECUTABLE: 'C:/claude.exe' })
  expect(envFor({}, agent(), 'account', undefined, 'C:/claude.exe', 'linux')).toEqual({})
  expect(envFor({}, claude, 'account', undefined, '', 'linux')).toEqual({})
  expect(envFor({}, claude, 'account', undefined, undefined, 'linux')).toEqual({})
})

test('keysInEnv returns names only, ignores empty values, and matches the name case on win32', () => {
  const base = { ANTHROPIC_API_KEY: 'x', OPENAI_API_KEY: '', GEMINI_API_KEY: undefined, PATH: 'p' }
  expect(keysInEnv(base, PRESETS, 'linux')).toEqual(['ANTHROPIC_API_KEY'])
  expect(keysInEnv({ anthropic_api_key: 'x' }, PRESETS, 'win32')).toEqual(['ANTHROPIC_API_KEY'])
  // the platform is always given here: a test file runs where there is no `process` to default to
  expect(keysInEnv({}, PRESETS, 'linux')).toEqual([])
  // the notice names every variable an account chat goes without, not only the agents' own
  expect(keysInEnv({ OPENROUTER_API_KEY: 'x', MINE_KEY: 'y' }, [agent({ keyVars: ['MINE_KEY'] })], 'linux').sort()).toEqual(['MINE_KEY', 'OPENROUTER_API_KEY'])
  const json = JSON.stringify(keysInEnv({ ANTHROPIC_API_KEY: 'secret-value' }, PRESETS, 'linux'))
  expect(json.includes('secret-value')).toBe(false)
})

test('importAgentClient copies no secret and only the public fields', () => {
  const out = importAgentClient({
    presetAgents: {
      'claude-code-acp': {
        id: 'claude-code-acp',
        displayName: 'Claude Code ACP',
        command: 'claude-agent-acp',
        args: [],
        env: { X: 'secret' },
        apiKeySecretId: 'k',
        enabled: true,
      },
    },
  })
  expect(out).toEqual([{ id: 'claude-code-acp', name: 'Claude Code ACP', command: 'claude-agent-acp', args: [], keyVars: [], enabled: true, pools: ['account'] }])
  const json = JSON.stringify(out)
  expect(json.includes('secret')).toBe(false)
  expect(json.includes('apiKeySecretId')).toBe(false)
})

test('importAgentClient takes keyVars and pools from the matching preset', () => {
  const out = importAgentClient({ customAgents: [{ id: 'claude-code', displayName: 'Mine', command: 'x', args: ['a'], enabled: false }] })
  expect(out).toHaveLength(1)
  expect(out[0]).toMatchObject({ id: 'claude-code', name: 'Mine', command: 'x', args: ['a'], keyVars: ['ANTHROPIC_API_KEY'], enabled: false, pools: ['account', 'api'] })
})

test('importAgentClient skips malformed entries and junk at the top', () => {
  const data = {
    presetAgents: {
      a: null,
      b: { id: 'b', command: 5 },
      c: { id: 'c', command: '' },
      d: { id: 'd', command: 'ok', args: 'nope' },
      e: { id: 'e', command: 'ok', args: ['x', 2] },
      f: { command: 'ok' },
      g: { id: '', command: 'ok' },
      good: { id: 'good', displayName: 'Good', command: 'good-acp', args: [], enabled: true },
    },
    customAgents: [{ id: 'custom', command: 'custom-acp', args: ['--x'] }],
  }
  const out = importAgentClient(data)
  expect(out.map(a => a.id)).toEqual(['good', 'custom'])
  expect(out[1]).toMatchObject({ name: 'custom', enabled: true, args: ['--x'], keyVars: [], pools: ['account'] })
  expect(importAgentClient(undefined)).toEqual([])
  expect(importAgentClient(null)).toEqual([])
  expect(importAgentClient([])).toEqual([])
  expect(importAgentClient({ presetAgents: 5, customAgents: 'x' })).toEqual([])
})

test('ALWAYS_STRIP names the account token that account chats must not inherit', () => {
  expect(ALWAYS_STRIP).toEqual(['ANTHROPIC_AUTH_TOKEN'])
})
