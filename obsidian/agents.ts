/* eslint-disable security/detect-object-injection -- security-ok: the keys are environment variable names copied from one plain object to another; a string assigned under __proto__ changes nothing */
import type { ChatAgent, Pool } from './chat-types'

// The nine ACP agents the chat pane can offer. The first two are on by default; the rest wait for the owner.
export const PRESETS: ChatAgent[] = [
  { id: 'claude-code', name: 'Claude Code', command: 'claude-agent-acp', args: [], keyVars: ['ANTHROPIC_API_KEY'], enabled: true, pools: ['account', 'api'] },
  { id: 'opencode', name: 'OpenCode', command: 'opencode', args: ['acp'], keyVars: [], enabled: true, pools: ['account'] },
  { id: 'codex', name: 'Codex', command: 'codex-acp', args: [], keyVars: ['OPENAI_API_KEY', 'CODEX_API_KEY'], enabled: false, pools: ['account', 'api'] },
  { id: 'gemini', name: 'Gemini', command: 'gemini', args: ['--experimental-acp'], keyVars: ['GEMINI_API_KEY', 'GOOGLE_API_KEY'], enabled: false, pools: ['account', 'api'] },
  { id: 'mistral-vibe', name: 'Mistral Vibe', command: 'vibe-acp', args: [], keyVars: ['MISTRAL_API_KEY'], enabled: false, pools: ['account', 'api'] },
  { id: 'kiro', name: 'Kiro', command: 'kiro-cli', args: ['acp'], keyVars: [], enabled: false, pools: ['account'] },
  { id: 'hermes', name: 'Hermes', command: 'hermes', args: ['acp'], keyVars: [], enabled: false, pools: ['account'] },
  { id: 'pi', name: 'Pi', command: 'pi-acp', args: [], keyVars: [], enabled: false, pools: ['account'] },
  { id: 'grok', name: 'Grok', command: 'grok', args: ['agent', 'stdio'], keyVars: ['XAI_API_KEY'], enabled: false, pools: ['account', 'api'] },
]

// A variable an account chat must never inherit, or it could pay the owner's account by accident.
export const ALWAYS_STRIP = ['ANTHROPIC_AUTH_TOKEN']

// Common provider key variables. Many agents (OpenCode among them) pick a provider from whichever key is in the environment, so an
// account chat goes without every one of these, whatever agent it runs.
export const PROVIDER_KEYS = [
  'ANTHROPIC_API_KEY',
  'ANTHROPIC_AUTH_TOKEN',
  'OPENAI_API_KEY',
  'CODEX_API_KEY',
  'GEMINI_API_KEY',
  'GOOGLE_API_KEY',
  'MISTRAL_API_KEY',
  'XAI_API_KEY',
  'OPENROUTER_API_KEY',
  'DEEPSEEK_API_KEY',
  'GROQ_API_KEY',
]

// Every key variable an account chat goes without: the list above and the key variables of every agent known (the presets and the
// owner's own).
export const accountStrip = (agents: readonly ChatAgent[]): string[] => [...new Set([...PROVIDER_KEYS, ...[...PRESETS, ...agents].flatMap(a => a.keyVars)])]

// Copy only what Agent Client writes that is safe to keep; env and apiKeySecretId are never copied.
function copyAgent(raw: unknown): ChatAgent | undefined {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return undefined
  const o = raw as Record<string, unknown>
  const id = typeof o.id === 'string' && o.id.trim() !== '' ? o.id : undefined
  if (id === undefined) return undefined
  const command = typeof o.command === 'string' && o.command.trim() !== '' ? o.command : undefined
  if (command === undefined) return undefined
  const args: string[] = []
  const rawArgs: unknown = o.args
  if (rawArgs !== undefined) {
    if (!Array.isArray(rawArgs)) return undefined
    for (const item of rawArgs as unknown[]) {
      if (typeof item !== 'string') return undefined
      args.push(item)
    }
  }
  const preset = PRESETS.find(p => p.id === id)
  const name = typeof o.displayName === 'string' && o.displayName.trim() !== '' ? o.displayName : id
  const keyVars: string[] = preset === undefined ? [] : preset.keyVars.slice()
  const pools: Pool[] = preset === undefined ? ['account'] : preset.pools.slice()
  return { id, name, command, args, keyVars, enabled: typeof o.enabled === 'boolean' ? o.enabled : true, pools }
}

export function importAgentClient(data: unknown): ChatAgent[] {
  if (typeof data !== 'object' || data === null || Array.isArray(data)) return []
  const o = data as Record<string, unknown>
  const out: ChatAgent[] = []
  const preset = o.presetAgents
  if (typeof preset === 'object' && preset !== null && !Array.isArray(preset)) {
    for (const raw of Object.values(preset as Record<string, unknown>)) {
      const agent = copyAgent(raw)
      if (agent !== undefined) out.push(agent)
    }
  }
  const custom = o.customAgents
  if (Array.isArray(custom)) {
    for (const raw of custom as unknown[]) {
      const agent = copyAgent(raw)
      if (agent !== undefined) out.push(agent)
    }
  }
  return out
}

// The whole environment of a chat agent's program. known: every agent in the settings, whose key variables an account chat also goes
// without. claudeExe is set only for claude-code, and only when the caller found the file.
export function envFor(
  base: Record<string, string | undefined>,
  agent: ChatAgent,
  pool: Pool,
  apiKey: string | undefined,
  claudeExe: string | undefined,
  platform: string = process.platform,
  known: readonly ChatAgent[] = [],
): Record<string, string> {
  const win = platform === 'win32'
  const env: Record<string, string> = {}
  for (const [name, value] of Object.entries(base)) {
    if (value !== undefined) env[name] = value
  }
  const drop = (name: string): void => {
    if (!win) {
      delete env[name]
      return
    }
    const lower = name.toLowerCase()
    for (const key of Object.keys(env)) {
      if (key.toLowerCase() === lower) delete env[key]
    }
  }
  const put = (name: string, value: string): void => {
    if (win) {
      const lower = name.toLowerCase()
      for (const key of Object.keys(env)) {
        if (key.toLowerCase() === lower && key !== name) delete env[key]
      }
    }
    env[name] = value
  }
  const claude = agent.id === 'claude-code'
  if (pool === 'account') {
    for (const name of accountStrip([...known, agent])) drop(name)
  } else {
    const target = agent.keyVars[0]
    if (apiKey === undefined || apiKey.trim() === '' || target === undefined) throw new Error(`no API key for ${agent.name}`)
    // Every other known key goes (a token in the OS must not override the chosen key, and an agent that picks its provider from the
    // environment must not find another provider's key); the key is set last, so it stays even when its own variable is one of them.
    for (const name of accountStrip([...known, agent])) drop(name)
    for (const name of ALWAYS_STRIP) drop(name)
    put(target, apiKey)
  }
  if (claude && claudeExe !== undefined && claudeExe !== '') put('CLAUDE_CODE_EXECUTABLE', claudeExe)
  return env
}

export function keysInEnv(
  base: Record<string, string | undefined>,
  agents: ChatAgent[],
  platform: string = process.platform,
): string[] {
  const lower = platform === 'win32' ? new Map(Object.entries(base).map(([k, v]) => [k.toLowerCase(), v])) : undefined
  const names = new Set<string>()
  for (const name of accountStrip(agents)) {
    const value = lower === undefined ? base[name] : lower.get(name.toLowerCase())
    if (value !== undefined && value !== '') names.add(name)
  }
  return [...names]
}
