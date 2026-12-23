import * as fs from 'node:fs';
import * as path from 'node:path';
import * as os from 'node:os';
import { execFileSync, spawn } from 'node:child_process';
import { clearTimeout, setTimeout } from 'node:timers';
import { fileURLToPath, URL } from 'node:url';
import * as S from './dist/scan.js';
import * as R from './dist/runners.js';
import * as G from './dist/stages.js';
import { secretKind } from './dist/rules.js';
import { replaceFile } from './shell-helpers.mjs';
import { globalWithLean, sharedFor, sharedReal } from './vault-cli.mjs';

const pluginRoot = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const isWindows = process.platform === 'win32';

const slash = value => value.replace(/\\/g, '/');
const out = line => process.stdout.write(`${line}\n`);
const err = line => process.stderr.write(`${line}\n`);

function exit(code) {
  process.exitCode = code;
  return code;
}

function usage() {
  err('usage: lean-gate scan [status | approve | revoke | approved | demote | tools | model | can-run | chain | trial-brief | trial-record | sandbox | env | versions]');
  return exit(2);
}

function readText(file) {
  try {
    return fs.readFileSync(file, 'utf8');
  } catch {
    return undefined;
  }
}

function readPrefix(file) {
  try {
    return fs.readFileSync(file).subarray(0, 8192).toString('utf8');
  } catch {
    return undefined;
  }
}

function parseJson(text) {
  if (text === undefined) return undefined;
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

const isRecord = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const record = value => (isRecord(value) ? value : {});

function isFile(file) {
  try {
    return fs.statSync(file).isFile();
  } catch {
    return false;
  }
}

function isDirectory(folder) {
  try {
    return fs.statSync(folder).isDirectory();
  } catch {
    return false;
  }
}

function dirNames(folder) {
  try {
    return fs.readdirSync(folder);
  } catch {
    return [];
  }
}

// A program and its arguments as the spawn calls take them; a .cmd or .bat goes through cmd.exe, a script through node.
function launch(command, args) {
  if (/\.[cm]?js$/i.test(command)) return { file: process.execPath, argv: [command, ...args], verbatim: false };
  if (isWindows && /\.(?:cmd|bat)$/i.test(command)) {
    // cmd.exe /s strips one outer pair of quotes, so a path with spaces needs the whole line quoted once more.
    const quote = value => `"${String(value).replace(/"/g, '')}"`;
    return { file: 'cmd.exe', argv: ['/d', '/s', '/c', `"${[command, ...args].map(quote).join(' ')}"`], verbatim: true };
  }
  return { file: command, argv: args, verbatim: false };
}

// `extra` is added to the environment of the child (a key goes there, never on the command line, which every process list shows).
function run(command, args, timeoutMs, extra) {
  try {
    const { file, argv, verbatim } = launch(command, args);
    return execFileSync(file, argv, {
      encoding: 'utf8',
      stdio: 'pipe',
      windowsHide: true,
      windowsVerbatimArguments: verbatim,
      timeout: timeoutMs,
      ...(extra === undefined ? {} : { env: { ...process.env, ...extra } }),
    });
  } catch {
    return undefined;
  }
}

function executable(folder, command) {
  const candidates = isWindows
    ? [`${command}.exe`, `${command}.cmd`, `${command}.bat`, command]
    : [command];
  for (const name of candidates) {
    const file = path.join(folder, name);
    if (isFile(file)) return file;
  }
  return undefined;
}

function pathHits(command) {
  const hits = [];
  const folders = (process.env.PATH || '').split(isWindows ? ';' : ':');
  for (const folder of folders) {
    // Never the folder the command runs in ('.' in the PATH): a program there came with a repo.
    if (!path.isAbsolute(folder)) continue;
    const file = executable(folder, command);
    if (!file) continue;
    if (slash(file).toLowerCase().includes('/windowsapps/')) continue;
    hits.push(file);
  }
  return hits;
}

function expandFolder(pattern, home) {
  let expanded = pattern.startsWith('~') ? home + pattern.slice(1) : pattern;
  expanded = slash(expanded);
  if (!expanded.includes('*')) {
    return isDirectory(expanded) ? [path.normalize(expanded)] : [];
  }

  const root = path.parse(expanded).root;
  const rest = expanded.slice(root.length);
  let folders = [root || '.'];

  for (const segment of rest.split('/').filter(Boolean)) {
    const next = [];
    if (segment.includes('*')) {
      const source = segment
        .replace(/[.+?^${}()|[\]\\]/g, '\\$&')
        .replace(/\*/g, '.*');
      const matcher = new RegExp(`^${source}$`, isWindows ? 'i' : '');
      for (const folder of folders) {
        for (const name of dirNames(folder).sort()) {
          if (!matcher.test(name)) continue;
          const candidate = path.join(folder, name);
          if (isDirectory(candidate)) next.push(candidate);
        }
      }
    } else {
      for (const folder of folders) {
        const candidate = path.join(folder, segment);
        if (isDirectory(candidate)) next.push(candidate);
      }
    }
    folders = next;
    if (folders.length === 0) break;
  }

  return folders;
}

// Claude Code outside the desktop app: the app's folder moves with every update, so its copy is never asked. LEAN_CLAUDE
// names another program, as it does for `lean-gate start`: the environment is the person's, never a repo's.
const desktopCopy = file => /\/claude-code\//i.test(file) && /\/claude(-data)?\//i.test(file);
function claudeProgram(home) {
  if (process.env.LEAN_CLAUDE) return { program: process.env.LEAN_CLAUDE };
  const hits = [...pathHits('claude'), executable(path.join(home, '.local', 'bin'), 'claude')].filter(Boolean).map(slash);
  return { program: hits.find(file => !desktopCopy(file)), desktop: hits.some(desktopCopy) };
}

// The models Claude Code offers (E16): its start answer to an initialize request. No user message is sent, so no tokens are
// used; it runs with no MCP server, no session file and no user settings (so no hooks or plugins), and is ended once answered.
function askClaude(program, cwd) {
  const request = 'lean-gate-scan';
  const wait = Number(process.env.LEAN_CLAUDE_WAIT) || 30000;
  const { file, argv, verbatim } = launch(program, ['-p', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose', '--no-session-persistence', '--strict-mcp-config', '--setting-sources', 'project']);
  // The owner's own login is what is asked about, so a backend a parent session points at is dropped, as a helper run drops it.
  const { env } = R.claudeRunFor(R.BUILTIN_RUNNERS.claude, 'claude/list', 'read', process.env);
  return new Promise(resolve => {
    let output = '';
    let errors = '';
    let done = false;
    const child = spawn(file, argv, { cwd, env, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true, windowsVerbatimArguments: verbatim });
    const end = answer => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      // cmd.exe starts the program as its own child, so on Windows the whole tree is ended.
      if (child.exitCode === null && child.pid !== undefined) {
        if (isWindows) run('taskkill', ['/pid', String(child.pid), '/t', '/f'], 10000);
        else child.kill('SIGKILL');
      }
      resolve(answer);
    };
    const failed = problem => end({ version: '', models: S.familyModels(), problem });
    const timer = setTimeout(() => failed(`Claude Code did not answer within ${Math.round(wait / 1000)} s`), wait);
    child.on('error', error => failed(`Claude Code could not be started: ${error.code ?? error.message}`));
    child.stdout.setEncoding('utf8').on('data', chunk => {
      output += chunk;
      const answer = chunk.includes('\n') ? S.claudeAnswer(output, request) : undefined;
      if (answer !== undefined) end(answer);
    });
    child.stderr.setEncoding('utf8').on('data', chunk => { errors = `${errors}${chunk}`.slice(0, 2000); });
    child.on('close', code => failed(`Claude Code ended without an answer (exit ${code})${errors.trim() === '' ? '' : `: ${errors.trim().split('\n')[0].slice(0, 200)}`}`));
    child.stdin.on('error', () => {});
    child.stdin.end(`${JSON.stringify({ type: 'control_request', request_id: request, request: { subtype: 'initialize' } })}\n`);
  });
}

// What the scan records of Claude Code; undefined when none is here.
export async function claudeCode(home, cwd) {
  const { program, desktop } = claudeProgram(home);
  if (program === undefined) {
    return desktop ? { version: '', path: '', models: S.familyModels(), problem: 'only the desktop app\'s Claude Code is here, which lean-gate does not ask' } : undefined;
  }
  fs.mkdirSync(cwd, { recursive: true }); // security-ok: the lean-gate folder under the person's own Claude folder
  return { path: slash(program), ...await askClaude(program, cwd) };
}

function validEntry(value) {
  return value !== null
    && typeof value === 'object'
    && !Array.isArray(value)
    && typeof value.name === 'string'
    && typeof value.kind === 'string'
    && Array.isArray(value.commands)
    && Array.isArray(value.folders);
}

function loadCatalog(userTools) {
  const shipped = parseJson(readText(path.join(pluginRoot, 'catalog', 'catalog.json')));
  const entries = new Map();
  for (const entry of Array.isArray(shipped) ? shipped : []) {
    if (validEntry(entry)) entries.set(entry.name, entry);
  }

  for (const file of dirNames(userTools).filter(name => /\.json$/i.test(name)).sort()) {
    const value = parseJson(readText(path.join(userTools, file)));
    for (const entry of Array.isArray(value) ? value : [value]) {
      if (validEntry(entry)) entries.set(entry.name, entry);
    }
  }

  return [...entries.values()];
}

function loadSkills() {
  const value = parseJson(readText(path.join(pluginRoot, 'catalog', 'skills.json')));
  return Array.isArray(value)
    ? value.filter(row => row && typeof row.match === 'string')
    : [];
}

function findTools(catalog, home) {
  const found = [];

  for (const entry of catalog) {
    const commands = entry.commands.filter(command => typeof command === 'string');
    const patterns = entry.folders.filter(folder => typeof folder === 'string');
    const folders = patterns.flatMap(pattern => expandFolder(pattern, home));
    const candidates = [];
    const seen = new Set();

    const add = candidate => {
      if (!candidate) return;
      const normalized = slash(path.normalize(candidate));
      const key = isWindows ? normalized.toLowerCase() : normalized;
      if (seen.has(key)) return;
      seen.add(key);
      candidates.push(normalized);
    };

    for (const command of commands) {
      for (const hit of pathHits(command)) add(hit);
    }

    if (commands.length > 0) {
      for (const folder of folders) {
        for (const command of commands) add(executable(folder, command));
      }
    } else {
      for (const folder of folders) add(folder);
    }

    const versionArgs = Array.isArray(entry.version)
      ? entry.version.filter(argument => typeof argument === 'string')
      : [];

    for (const candidate of candidates) {
      let version = '';
      if (versionArgs.length > 0) {
        const output = run(candidate, versionArgs, 10000);
        version = output === undefined ? '' : (/\d+(?:\.\d+)+/.exec(output)?.[0] || '');
      }
      found.push({
        name: entry.name,
        kind: entry.kind,
        path: candidate,
        version,
        drivable: entry.drivable !== false,
      });
    }
  }

  return found;
}

function readOpenCodeConfig(home) {
  const folder = path.join(home, '.config', 'opencode');
  const text = readText(path.join(folder, 'opencode.json'))
    ?? readText(path.join(folder, 'opencode.jsonc'));
  if (text === undefined) return {};

  try {
    const cleaned = text
      .replace(/^[ \t]*\/\/.*$/gm, '')
      .replace(/,(\s*[}\]])/g, '$1');
    return record(JSON.parse(cleaned));
  } catch {
    return {};
  }
}

function openCodeSettings(home) {
  const config = readOpenCodeConfig(home);
  const disabled = new Set(
    Array.isArray(config.disabled_providers)
      ? config.disabled_providers.filter(value => typeof value === 'string')
      : [],
  );
  const localPrefixes = [];

  for (const [prefix, value] of Object.entries(record(config.provider))) {
    const baseURL = record(record(value).options).baseURL;
    if (typeof baseURL !== 'string') continue;
    try {
      const host = new URL(baseURL).hostname.toLowerCase();
      if (['localhost', '127.0.0.1', '[::1]', '::1'].includes(host)) {
        localPrefixes.push(prefix);
      }
    } catch {
      continue;
    }
  }

  return { disabled, localPrefixes };
}

function findModels(found, home, claudeDir, claude) {
  const models = [];
  const providers = new Set();

  const add = (provider, id, auth, goOn = false, localPrefixes = []) => {
    models.push({
      id,
      provider,
      tier: S.tierOf(provider, id, auth, goOn, localPrefixes),
      auth,
    });
  };

  for (const tool of found) {
    if (tool.kind !== 'provider' || !tool.drivable || providers.has(tool.name)) continue;
    providers.add(tool.name);

    if (tool.name === 'lmstudio') {
      const output = run(tool.path, ['ls', '--json'], 30000);
      const value = parseJson(output);
      if (!Array.isArray(value)) continue;
      for (const item of value) {
        if (item === null || typeof item !== 'object') continue;
        const key = typeof item.modelKey === 'string'
          ? item.modelKey
          : typeof item.path === 'string' ? item.path : undefined;
        if (key !== undefined) add('lmstudio', `lmstudio/${key}`, 'local');
      }
    } else if (tool.name === 'ollama') {
      const output = run(tool.path, ['list'], 30000);
      if (output === undefined) continue;
      for (const line of output.replace(/\r/g, '').split('\n').slice(1)) {
        if (!line.trim()) continue;
        const name = line.trim().split(/\s+/)[0];
        if (name) add('ollama', `ollama/${name}`, 'local');
      }
    } else if (tool.name === 'opencode') {
      const output = run(tool.path, ['models'], 90000);
      if (output === undefined) continue;
      const { disabled, localPrefixes } = openCodeSettings(home);
      // The owner's config: opencode_go may be in `_lean/who-does-what.md`.
      const globalConfig = globalWithLean(record(parseJson(readText(path.join(claudeDir, 'lean-gate.json')))), process.cwd());
      const goOn = typeof globalConfig.opencode_go === 'string' && globalConfig.opencode_go.length > 0;

      for (const line of output.replace(/\r/g, '').split('\n')) {
        const id = line.trim();
        if (!id || !/^[\w.-]+\/[\w.:/-]+$/.test(id)) continue;
        if (disabled.has(id.split('/')[0])) continue;
        add('opencode', id, 'opencode', goOn, localPrefixes);
      }
    } else if (tool.name === 'gemini') {
      const settings = record(parseJson(readText(path.join(home, '.gemini', 'settings.json'))));
      const nested = record(record(settings.security).auth).selectedType;
      const auth = typeof nested === 'string'
        ? nested
        : typeof settings.selectedAuthType === 'string' ? settings.selectedAuthType : 'unknown';
      add('gemini', 'gemini/default', auth);
    } else if (tool.name === 'codex') {
      const authFile = record(parseJson(readText(path.join(home, '.codex', 'auth.json'))));
      const hasTokens = authFile.tokens !== null
        && typeof authFile.tokens === 'object'
        && !Array.isArray(authFile.tokens);
      const auth = hasTokens
        ? 'chatgpt'
        : typeof authFile.OPENAI_API_KEY === 'string' && authFile.OPENAI_API_KEY.length > 0
          ? 'api-key'
          : 'unknown';
      add('codex', 'codex/default', auth);
    }
  }

  // 4.0 HP2: each http helper (built in, or the owner's runners.json) that no CLI above listed: its GET <url>/models, ids named
  // <helper>/<model>. Local only when the helper runs here (R.isLocal); the rest is pay-per-token until the owner approves it.
  const { runners } = R.runnersFrom(readText(path.join(claudeDir, 'lean-gate', 'runners.json')));
  for (const [name, r] of Object.entries(runners)) {
    if (r.type !== 'http' || providers.has(name)) continue;
    const call = R.modelsCall(r, process.env);
    if (call === undefined) continue;
    const output = run(process.execPath, call.args, 6000, call.env);
    for (const id of (output ?? '').replace(/\r/g, '').split('\n').map(s => s.trim()).filter(s => /^[\w.:/@-]{1,120}$/.test(s))) {
      const local = R.modelIsLocal(r, id);
      models.push({ id: `${name}/${id}`, provider: name, tier: local ? 'local' : 'pay', auth: local ? 'local' : 'remote' });
    }
  }

  // 4.0 HP3: Claude Code itself as a helper. claude/<alias> runs on the owner's Claude login: pay tier, so the chain never picks
  // it on its own and only an approved, trialled model named for a run reaches it. claude@ollama/<model> runs Claude Code on
  // each model Ollama listed: local for a model on this machine, free for an Ollama cloud model (the owner's Ollama account).
  // shortcut: claude@omniroute and owner profiles are not listed (their model list needs the server up); name them in runners.json and approve by id
  // Only with a program to run: the desktop app's copy gives no path.
  if (claude?.path) {
    for (const { id } of claude.models) models.push({ id, provider: 'claude', tier: 'pay', auth: 'claude-login' });
    const ollama = runners['claude@ollama'];
    for (const m of models.filter(x => x.provider === 'ollama')) {
      const bare = R.bareModel(m.id);
      const local = ollama?.type === 'claude' && R.modelIsLocal(ollama, bare);
      models.push({ id: `claude@ollama/${bare}`, provider: 'claude@ollama', tier: local ? 'local' : 'free', auth: local ? 'local' : 'ollama-account' });
    }
  }

  return models;
}

function saveMachine(file, machine) {
  // One that is there but is no JSON object (or cannot be read) is kept aside first: it may still hold the owner's approvals.
  if (fs.existsSync(file) && !isRecord(parseJson(readText(file)))) fs.copyFileSync(file, `${file}.bad-${Date.now()}`, fs.constants.COPYFILE_EXCL);
  const normalized = {
    ...machine,
    found: machine.found.map(tool => ({ ...tool, path: slash(tool.path) })),
  };
  fs.mkdirSync(path.dirname(file), { recursive: true });
  // A temp file and a rename: a crash mid-write must not lose the approvals and trials.
  replaceFile(file, `${JSON.stringify(normalized, null, 2)}\n`);
}

function proposalLine(machine) {
  const proposal = machine.proposal;
  return `proposal: read ${proposal.read ?? 'none'}, code ${proposal.code ?? 'none'}, review ${proposal.review ?? 'none'}`;
}

function preferLine(machine) {
  const prefer = machine.prefer;
  return `prefer: read ${prefer.read ?? 'none'}, code ${prefer.code ?? 'none'}, review ${prefer.review ?? 'none'}`;
}

function confirmedLine(machine) {
  return `confirmed tools: ${machine.confirmedTools.join(', ') || 'none'}`;
}

function printApproval(machine) {
  out(`approved: ${machine.approved.join(', ') || 'none'}`);
  out(preferLine(machine));
}

function printReport(machine, payLeftOut, changed = false) {
  for (const tool of machine.found) {
    out(`${tool.name} ${tool.version} ${slash(tool.path)}${tool.drivable ? '' : ' (found, not drivable)'}`);
  }

  out(`models: ${machine.models.length} usable${payLeftOut === undefined ? '' : `, ${payLeftOut} pay-per-token left out`}`);
  if (machine.claude !== undefined) out(S.claudeLine(machine.claude));

  for (const model of machine.models) {
    let line = `${model.tier} ${model.id}`;
    if (machine.approved.includes(model.id)) line += ' approved';
    if (machine.trials[model.id]) line += ` trial ${machine.trials[model.id].result}`;
    out(line);
  }

  out(proposalLine(machine));
  for (const kind of S.KINDS) {
    if (machine.demoted[kind].length > 0) out(`demoted for ${kind} (a lesson seen twice): ${machine.demoted[kind].join(', ')}`);
  }

  if (changed) {
    out('the found tools changed since the last scan: look at the proposal again');
  }

  const unapproved = S.unapproved(machine);
  if (unapproved.length > 0) {
    out(`not approved yet: ${unapproved.join(', ')}; approve with lean-gate scan approve --proposal or lean-gate scan approve <model>`);
  }

  const unconfirmed = [...new Set(
    machine.found
      .filter(tool => tool.kind !== 'provider' && !machine.confirmedTools.includes(tool.name))
      .map(tool => tool.name),
  )];
  if (unconfirmed.length > 0) {
    out(`tools not confirmed for the PATH: ${unconfirmed.join(', ')}; lean-gate scan tools confirm <name>... or all`);
  }
}

function localDate() {
  const date = new Date();
  const pad = value => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

// The temp folders a scratch brief may lie in (TMPDIR and the system's), as real paths; one that is not there is left out.
function tempRoots() {
  const roots = [];
  for (const dir of [process.env.TMPDIR, os.tmpdir()]) {
    try {
      if (dir) roots.push(slash(fs.realpathSync.native(path.resolve(dir))));
    } catch {
      // not a folder that holds a brief
    }
  }
  return roots;
}

// 4.0 review fix 3: the brief is copied into the sandbox and sent to the helper, so it is judged as an @file path is, by its real place
// (briefPlace in core/scan.ts): inside the project, or a scratch brief in a temp folder or below the Claude scratchpad root, where the
// lead writes the briefs it sends out; never a secret (the name as given too: Windows spellings of one), nor shared data the project
// does not list. Gives the real file to read; empty when there is no such file; refused when it may not go.
function briefSource(briefFile, realProject, listed) {
  const named = path.resolve(briefFile);
  let real;
  try {
    real = slash(fs.realpathSync.native(named));
  } catch {
    return {};
  }
  const found = S.briefPlace(real, slash(realProject), tempRoots());
  if (found === undefined || S.denied(found.place) || S.denied(path.basename(named)) || (found.inProject && !G.sharedAllowed(found.place, listed))) return { refused: true };
  return { real };
}

// The kind of key a file holds, or undefined. Its bytes are read one by one and the zeros left out, so a UTF-16 file counts too; one that
// cannot be read is not copied either.
function secretIn(file) {
  try {
    return secretKind(fs.readFileSync(file, 'latin1').replaceAll('\0', ''));
  } catch {
    return 'something that cannot be read';
  }
}

function makeSandbox(briefFile, projectDir, sandboxDir) {
  const project = path.resolve(projectDir);
  const sandbox = path.resolve(sandboxDir);
  fs.mkdirSync(sandbox, { recursive: true });

  // The native realpath gives Windows' long names (WP-CON~1.PHP is wp-config.php), so the deny list sees the real name.
  const realPath = fs.realpathSync.native;
  let realProject;
  try {
    realProject = realPath(project);
  } catch {
    err(`no project folder at ${slash(project)}`);
    return exit(1);
  }

  // 4.0 D50: the vault's shared data (_lean/shared/<name>/) is the one thing a brief may name from outside the project, and only a
  // folder the project's AGENTS.md lists under `shared:`, and only for a registered project. Every check below stays as it was;
  // shared data adds its own, and a path that reaches shared data another way (a .. in it, a link) must pass the same list.
  const { vault, listed, registered } = sharedFor(project);

  const source = briefSource(briefFile, realProject, listed);
  if (source.refused) {
    err(`refused (the brief is a secret file, or lies outside the project and the temp folders): ${slash(briefFile)}`);
    return exit(1);
  }
  const brief = source.real === undefined ? undefined : readText(source.real);
  if (brief === undefined) {
    err(`no brief at ${slash(briefFile)}`);
    return exit(1);
  }
  const inBrief = secretIn(source.real);
  if (inBrief !== undefined) {
    err(`refused (it holds what looks like ${inBrief}): ${slash(briefFile)}`);
    return exit(1);
  }
  fs.writeFileSync(path.join(sandbox, 'brief.md'), brief, 'utf8');

  let copied = 0;
  for (const name of S.briefFiles(brief ?? '')) {
    const display = slash(name);
    if (S.denied(name)) {
      err(`refused (secret or outside the project): ${display}`);
      continue;
    }

    if (/^(\.\/)?_lean\/shared\//i.test(slash(name))) {
      const shared = vault === undefined || !G.sharedAllowed(slash(name), listed) ? undefined : path.resolve(vault, slash(name).replace(/^\.\//, ''));
      if (shared === undefined) {
        err(registered ? `refused (shared data this project does not list, or no _lean folder above it): ${display}` : `refused (shared data needs a registered project): ${display}`);
        continue;
      }
      if (!isFile(shared)) {
        out(`missing: ${display}`);
        continue;
      }
      // The real place decides, so a link inside a listed folder cannot lead into an unlisted one or out of _lean/shared/.
      const real = sharedReal(vault, listed, shared);
      if (real.rel === undefined || S.denied(real.rel)) {
        if (real.problem === 'missing') out(`missing: ${display}`);
        else err(`refused (shared data${real.problem === undefined ? '' : `: ${real.problem}`}): ${display}`);
        continue;
      }
      const secret = secretIn(shared);
      if (secret !== undefined) {
        err(`refused (it holds what looks like ${secret}): ${display}`);
        continue;
      }
      const target = path.join(sandbox, real.rel);
      try {
        fs.mkdirSync(path.dirname(target), { recursive: true });
        fs.copyFileSync(shared, target);
        copied += 1;
      } catch {
        continue;
      }
      continue;
    }

    const source = path.resolve(project, name);
    const relative = path.relative(project, source);
    if (relative.startsWith('..') || path.isAbsolute(relative) || !G.sharedAllowed(slash(relative), listed)) {
      err(`refused (secret or outside the project): ${display}`);
      continue;
    }

    if (!isFile(source)) {
      out(`missing: ${display}`);
      continue;
    }
    // A link inside the project could point at a secret elsewhere, so the real target is checked too.
    let real;
    try {
      real = realPath(source);
    } catch {
      out(`missing: ${display}`);
      continue;
    }
    const realRelative = path.relative(realProject, real);
    if (realRelative.startsWith('..') || path.isAbsolute(realRelative) || S.denied(slash(realRelative)) || !G.sharedAllowed(slash(realRelative), listed)) {
      err(`refused (secret or outside the project): ${display}`);
      continue;
    }

    const secret = secretIn(source);
    if (secret !== undefined) {
      err(`refused (it holds what looks like ${secret}): ${display}`);
      continue;
    }

    // The copy keeps the real name, not a short or aliased one.
    const destination = path.join(sandbox, realRelative);
    try {
      fs.mkdirSync(path.dirname(destination), { recursive: true });
      fs.copyFileSync(source, destination);
      copied += 1;
    } catch {
      continue;
    }
  }

  out(`sandbox: ${copied} files copied to ${slash(sandbox)}`);
  return 0;
}

function printEnvironment(machine) {
  const dirs = [];
  const seen = new Set();

  for (const name of machine.confirmedTools) {
    for (const tool of machine.found) {
      if (tool.name !== name) continue;
      const toolPath = slash(tool.path);
      const dir = isDirectory(toolPath) ? toolPath : slash(path.dirname(toolPath));
      const key = isWindows ? dir.toLowerCase() : dir;
      if (seen.has(key)) continue;
      seen.add(key);
      dirs.push(dir);
    }
  }

  if (dirs.length === 0) return;
  const posix = dirs.map(dir => isWindows
    ? dir.replace(/^([A-Za-z]):\//, (_, drive) => `/${drive.toLowerCase()}/`)
    : dir);
  out(`export PATH="${posix.join(':')}:$PATH"`);
}

function printVersions(machine, projectDir) {
  const project = path.resolve(projectDir);
  const names = ['composer.json', 'package.json', '.nvmrc', '.tool-versions'];
  const phpFiles = dirNames(project)
    .filter(name => name.endsWith('.php') && isFile(path.join(project, name)))
    .sort();
  const files = [];

  for (const name of [...names, ...phpFiles]) {
    const text = readPrefix(path.join(project, name));
    if (text !== undefined) files.push({ name, text });
  }

  const required = S.requiredVersions(files);
  for (const tool of ['php', 'node']) {
    const installed = machine.found
      .filter(candidate => candidate.name === tool)
      .map(candidate => ({ version: candidate.version, path: slash(candidate.path) }));
    const picked = S.pickVersions(required[tool], installed);
    out(`${tool}: needs >= ${required[tool] ?? 'any'}; tests ${picked.tests ?? 'none'}, tools ${picked.tools ?? 'none'}`);
  }
}

export async function runScan(args = []) {
  process.exitCode = 0;

  const home = os.homedir();
  const claudeDir = process.env.CLAUDE_CONFIG_DIR || path.join(home, '.claude');
  const leanDir = path.join(claudeDir, 'lean-gate');
  const machineFile = path.join(leanDir, 'machine.json');
  const userTools = path.join(leanDir, 'tools');
  const oldText = readText(machineFile);
  const machine = S.parseMachine(oldText);
  const rows = loadSkills();

  if (args.length === 0) {
    const found = findTools(loadCatalog(userTools), home);
    const claude = await claudeCode(home, leanDir);
    const allModels = findModels(found, home, claudeDir, claude);
    const models = allModels.filter(model => model.tier !== 'pay');
    const payLeftOut = allModels.length - models.length;
    const signature = S.signature(found, models);
    // The scan took a while: what the owner approved, revoked or confirmed meanwhile is read again, and stays.
    const now = S.parseMachine(readText(machineFile));
    const next = {
      ...now,
      scanned: new Date().toISOString(),
      signature,
      found,
      models,
      proposal: S.propose(models, rows, now.demoted),
      claude,
    };

    saveMachine(machineFile, next);
    printReport(next, payLeftOut, machine.signature !== '' && machine.signature !== signature);
    return 0;
  }

  const command = args[0];

  if (command === 'status') {
    if (args.length !== 1) return usage();
    if (oldText === undefined) {
      out('no scan yet: run lean-gate scan');
      return 0;
    }
    printReport(machine);
    out(preferLine(machine));
    out(confirmedLine(machine));
    return 0;
  }

  if (command === 'approve') {
    if (args[1] === '--proposal' && args.length === 2) {
      const proposed = Object.values(machine.proposal).filter(id => id !== undefined);
      const next = {
        ...machine,
        approved: [...new Set([...machine.approved, ...proposed])],
        prefer: { ...machine.proposal },
      };
      saveMachine(machineFile, next);
      printApproval(next);
      return 0;
    }

    if (args[1] === '--for') {
      const kind = args[2];
      const id = args[3];
      if (args.length !== 4 || !S.KINDS.includes(kind)) return usage();
      if (!machine.models.some(model => model.id === id)) {
        out(`not found or pay-per-token: ${id}`);
        return exit(1);
      }
      const next = {
        ...machine,
        approved: [...new Set([...machine.approved, id])],
        prefer: { ...machine.prefer, [kind]: id },
      };
      saveMachine(machineFile, next);
      printApproval(next);
      return 0;
    }

    if (args.length < 2 || args[1].startsWith('--')) return usage();
    const ids = args.slice(1);
    for (const id of ids) {
      if (!machine.models.some(model => model.id === id)) {
        out(`not found or pay-per-token: ${id}`);
        return exit(1);
      }
    }
    const next = { ...machine, approved: [...new Set([...machine.approved, ...ids])] };
    saveMachine(machineFile, next);
    printApproval(next);
    return 0;
  }

  if (command === 'revoke') {
    if (args.length !== 2) return usage();
    const id = args[1];
    const prefer = { ...machine.prefer };
    for (const kind of S.KINDS) {
      if (prefer[kind] === id) prefer[kind] = undefined;
    }
    const next = {
      ...machine,
      approved: machine.approved.filter(approved => approved !== id),
      prefer,
    };
    saveMachine(machineFile, next);
    out(`revoked: ${id}`);
    return 0;
  }

  if (command === 'tools') {
    if (args[1] !== 'confirm' || args.length < 3) return usage();
    const available = [...new Set(
      machine.found.filter(tool => tool.kind !== 'provider').map(tool => tool.name),
    )];
    const requested = args.slice(2);
    const names = requested.length === 1 && requested[0] === 'all' ? available : requested;
    const confirmed = [...machine.confirmedTools];

    for (const name of names) {
      if (!available.includes(name)) {
        out(`not found: ${name}`);
        continue;
      }
      if (!confirmed.includes(name)) confirmed.push(name);
    }

    const next = { ...machine, confirmedTools: confirmed };
    saveMachine(machineFile, next);
    out(confirmedLine(next));
    return 0;
  }

  if (command === 'model') {
    if (args.length !== 2) return usage();
    const id = args[1];
    const model = machine.models.find(candidate => candidate.id === id);
    if (!model) {
      err(`not found or pay-per-token: ${id}`);
      return exit(1);
    }
    out(`${model.provider}\t${model.tier}`);
    return 0;
  }

  // D25: a lesson seen twice for a model demotes it for that kind of work; --undo lifts it.
  if (command === 'demote') {
    const [, kind, id, flag] = args;
    if (!S.KINDS.includes(kind) || typeof id !== 'string' || (flag !== undefined && flag !== '--undo') || args.length > 4) return usage();
    const list = machine.demoted[kind].filter(x => x !== id);
    if (flag === undefined) list.push(id);
    saveMachine(machineFile, { ...machine, demoted: { ...machine.demoted, [kind]: list } });
    out(`${flag === undefined ? 'demoted' : 'no longer demoted'} for ${kind}: ${id}`);
    return 0;
  }

  if (command === 'approved') {
    if (args.length !== 2) return usage();
    return machine.approved.includes(args[1]) ? 0 : exit(1);
  }

  if (command === 'can-run') {
    if (args.length !== 2) return usage();
    const id = args[1];
    const result = S.canRun(machine, id);
    if (!result.ok) {
      err(result.why);
      return exit(4);
    }
    out(machine.models.find(model => model.id === id).provider);
    return 0;
  }

  if (command === 'chain') {
    // --local: the Local mode's scope, local models only.
    const local = args[2] === '--local';
    if (args.length !== (local ? 3 : 2) || !S.KINDS.includes(args[1])) return usage();
    for (const id of S.chain(machine, rows, args[1])) {
      const model = machine.models.find(candidate => candidate.id === id);
      if (model && (!local || model.tier === 'local')) out(`${model.provider}\t${id}`);
    }
    return 0;
  }

  if (command === 'trial-brief') {
    if (args.length !== 1) return usage();
    out(S.TRIAL_BRIEF);
    return 0;
  }

  if (command === 'trial-record') {
    if (args.length !== 3) return usage();
    const id = args[1];
    if (!machine.models.some(model => model.id === id)) {
      err(`not found or pay-per-token: ${id}`);
      return exit(1);
    }
    const answer = readText(args[2]) ?? '';
    const result = S.trialPassed(answer) ? 'pass' : 'fail';
    const next = {
      ...machine,
      trials: {
        ...machine.trials,
        [id]: { result, date: localDate() },
      },
    };
    saveMachine(machineFile, next);
    out(`trial ${result}: ${id}`);
    return result === 'pass' ? 0 : exit(5);
  }

  if (command === 'sandbox') {
    if (args.length !== 4) return usage();
    return makeSandbox(args[1], args[2], args[3]);
  }

  if (command === 'env') {
    if (args.length !== 1) return usage();
    printEnvironment(machine);
    return 0;
  }

  if (command === 'versions') {
    if (args.length > 2) return usage();
    printVersions(machine, args[1] ?? process.cwd());
    return 0;
  }

  return usage();
}
