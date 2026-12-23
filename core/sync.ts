// Settings repo (D9): the pure parts of `lean-gate sync`. Git and file work live in sync-cli.mjs.

type Json = Record<string, unknown>

// The only keys of the global file that leave the machine; anything else (opencode_go, approved models) stays local.
export const SYNCED_KEYS: readonly string[] = [
  'modes', 'default_mode', 'folder_modes', 'routing', 'agent_caps', 'rules', 'custom_rules', 'trackers', 'person',
  'review_mode', 'release_commands', 'workflow', 'folder_workflows', 'max_agents', 'mode', 'quiet', 'reminders', 'scope', 'state_file',
  'phpcs_standard', 'helpers', 'ponytail', 'grill', 'auto_memory', 'auto_lessons', 'context_limit',
  'delegate_after_lead_calls', 'demo_pattern',
]

const isObject = (value: unknown): value is Json => typeof value === 'object' && value !== null && !Array.isArray(value)
const has = (object: Json, key: string): boolean => Object.prototype.hasOwnProperty.call(object, key)
const sortedKeys = [...SYNCED_KEYS].sort()

// fromEntries, so a hostile "__proto__" key stays plain data.
function sortDeep(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortDeep)
  if (!isObject(value)) return value
  return Object.fromEntries(Object.keys(value).sort().map(key => [key, sortDeep(value[key])]))
}
const canon = (value: unknown): string | undefined => JSON.stringify(sortDeep(value))

export function pickSynced(settings: Json): Json {
  const picked: Json = {}
  for (const key of sortedKeys) if (has(settings, key)) picked[key] = settings[key]
  return picked
}

export const settingsText = (picked: Json): string => `${JSON.stringify(sortDeep(picked), null, 2)}\n`

// The synced keys of a settings.json text, or undefined when it is not a JSON object.
export function parseSettings(text: string): Json | undefined {
  try {
    const value: unknown = JSON.parse(text)
    return isObject(value) ? pickSynced(value) : undefined
  } catch {
    return undefined
  }
}

// Remote keys replace local ones; a key the remote lacks and every non-synced key stay as they are.
export function mergeSynced(local: Json, remote: Json): { merged: Json; changed: string[] } {
  const merged: Json = { ...local }
  const changed: string[] = []
  for (const key of sortedKeys) {
    if (!has(remote, key) || canon(local[key]) === canon(remote[key])) continue
    merged[key] = remote[key]
    changed.push(key)
  }
  return { merged, changed }
}

export function diffKeys(a: Json, b: Json): string[] {
  return sortedKeys.filter(key => canon(a[key]) !== canon(b[key]))
}

// What turns the files in `current` into `wanted`: paths to write (new or different) and paths to remove.
export function fileChanges(current: Record<string, string>, wanted: Record<string, string>): { write: string[]; remove: string[] } {
  const paths = (files: Record<string, string>) => Object.keys(files).sort()
  return {
    write: paths(wanted).filter(rel => !Object.prototype.hasOwnProperty.call(current, rel) || current[rel] !== wanted[rel]),
    remove: paths(current).filter(rel => !Object.prototype.hasOwnProperty.call(wanted, rel)),
  }
}

// A rule file path inside lean-gate/rules: relative, forward slashes, no dot segments, only markdown.
export function safeRulePath(rel: string): boolean {
  if (rel.length > 200 || !rel.endsWith('.md') || /[\\:*?"<>|]/.test(rel)) return false
  if ([...rel].some(char => char.charCodeAt(0) < 32)) return false
  const parts = rel.split('/')
  const last = parts[parts.length - 1] ?? ''
  return last.length > 3 && parts.every(part => part !== '' && part !== '.' && part !== '..')
}

export type RemoteKind = 'https' | 'ssh' | 'scp'

// A git URL we agree to clone. A local folder is the caller's check, since it needs the disk.
export function remoteKind(url: string): RemoteKind | undefined {
  if (/^https:\/\/([^\s/@]+@)?[A-Za-z0-9][A-Za-z0-9.-]*(:\d+)?\/\S+$/.test(url)) return 'https'
  if (/^ssh:\/\/([\w.-]+@)?[A-Za-z0-9][A-Za-z0-9.-]*(:\d+)?\/\S+$/.test(url)) return 'ssh'
  if (/^[A-Za-z0-9_][\w.-]*@[A-Za-z0-9][A-Za-z0-9.-]*:\S+$/.test(url)) return 'scp'
  return undefined
}

// Drops user:token@ from URLs before anything is printed.
export const maskUrl = (text: string): string => text.replace(/(\w+:\/\/)[^\s/@]+@/g, '$1')

// The one line worth showing from git's stderr.
export function gitErrorLine(stderr: string): string {
  const lines = stderr.split(/\r?\n/).map(line => line.trim()).filter(line => line !== '')
  const line = lines.find(candidate => /^(fatal|error):/.test(candidate)) ?? lines[lines.length - 1] ?? 'git failed'
  return maskUrl(line)
}
