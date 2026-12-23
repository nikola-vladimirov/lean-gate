import {
  chmodSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  realpathSync,
  renameSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
import { homedir } from 'node:os';
import { fileURLToPath } from 'node:url';

// lean-gate core CLI: rule layers, the AGENTS.md rules block, waivers and the git hooks (D16, D50, D63). The rule model is
// imported at run time, so a missing core/dist lets a git hook fail open instead of refusing every commit.
let R;

// 4.0 review: on Windows a program started by a bare name (git, rg, tar, cmd.exe) is looked for in the child's working folder
// before the PATH, so a cloned repo holding git.exe would run it. Set before any child starts; every child inherits it, and
// cmd.exe honours it too.
if (process.platform === 'win32') process.env.NoDefaultCurrentDirectoryInExePath = '1';

const EMPTY_TREE = '4b825dc642cb6eb9a060e54bf8d69288fbee4904';
const MANAGED = '# lean-gate managed hook';
// The waiver listing leaves out every Credentials folder, so git never hands their lines over.
const DIFF_PATHS = ['--', '.', ':(exclude,icase,glob)**/credentials/**'];
// Their words are a note, a lesson, a card or a request, not paths.
const TEXT_COMMANDS = ['memory', 'memory-cmd', 'lesson', 'lessons', 'request', 'board', 'board-cmd'];
const slash = value => value.replace(/\\/g, '/');
const pluginRoot = dirname(dirname(fileURLToPath(import.meta.url)));
const claudeDir = process.env.CLAUDE_CONFIG_DIR || join(homedir(), '.claude');

const read = file => {
  try {
    return readFileSync(file, 'utf8');
  } catch {
    return undefined;
  }
};

const list = dir => {
  try {
    return readdirSync(dir);
  } catch {
    return [];
  }
};

const io = {
  read: async file => read(file),
  list: async dir => list(dir),
};

const asObject = text => {
  try {
    const value = JSON.parse(text ?? '');
    return value !== null && typeof value === 'object' && !Array.isArray(value) ? value : {};
  } catch {
    return {};
  }
};

const validRules = value => {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return {};
  return Object.fromEntries(Object.entries(value).filter(([, level]) => R.isLevel(level)));
};

const ours = file => {
  const text = read(file);
  return text !== undefined && (text.split('\n')[1] ?? '').startsWith(MANAGED);
};

// Only pre-push gets its ref lines on stdin; pre-commit keeps the terminal's stdin, so reading it there would hang a commit.
const hookText = name => {
  const push = name === 'pre-push';
  const text = String.raw`#!/bin/sh
# lean-gate managed hook: runs the hook it replaced first, then checks the changed lines (lean-gate hooks uninstall restores it).
d=$(dirname "$0")
` + (push ? String.raw`input=$(cat)
if [ -x "$d/NAME.lean-gate-chained" ]; then printf '%s\n' "$input" | "$d/NAME.lean-gate-chained" "$@" || exit $?; fi
` : String.raw`if [ -x "$d/NAME.lean-gate-chained" ]; then "$d/NAME.lean-gate-chained" "$@" || exit $?; fi
`) + String.raw`command -v node >/dev/null 2>&1 || { echo "lean-gate: node not found, hard-rule checks skipped (fail open)" >&2; exit 0; }
cli='ROOT/core/cli.mjs'
c=$CLAUDE_CONFIG_DIR; [ -n "$c" ] || c="$HOME/.claude"
[ -f "$cli" ] || cli=$(ls -d "$c"/plugins/cache/lean-gate/lean-gate/*/core/cli.mjs 2>/dev/null | sort -V | tail -n 1)
{ [ -n "$cli" ] && [ -f "$cli" ]; } || { echo "lean-gate: core not found, hard-rule checks skipped (fail open)" >&2; exit 0; }
` + (push ? `printf '%s\\n' "$input" | node "$cli" hook NAME "$@"\n` : `node "$cli" hook NAME "$@" </dev/null\n`);
  // NAME first: the plugin root goes in last, so a folder name holding NAME is never rewritten, and single quotes keep a $ or
  // a backtick in it literal.
  return text.replaceAll('NAME', name).replaceAll('ROOT', slash(pluginRoot).replaceAll("'", String.raw`'\''`));
};

// rules build records why it kept the private layers (the repo was confirmed private, with these remotes), so the offline
// rules check compares against the same block instead of calling every private repo stale.
const SCOPE_FILE = 'lean-gate-rules-scope';

async function main() {
  const args = process.argv.slice(2);
  // A folder named Credentials holds the owner's secrets: no command runs inside one or takes a path in one. A git hook there
  // still runs, for the secret check alone (shut): a key may not pass because of the folder it is in.
  const { inCredentials, reachesCredentials } = await import('./shell-helpers.mjs');
  // What git gives a hook (a remote's name and address) says nothing about the repo, so there only the folder counts.
  const held = [process.cwd(), ...(args[0] === 'hook' || TEXT_COMMANDS.includes(args[0]) ? [] : args.slice(1))].find(reachesCredentials);
  const shut = held !== undefined;
  if (shut && args[0] !== 'hook') {
    console.error(`lean-gate: ${slash(held)} is in a Credentials folder, where lean-gate opens nothing`);
    process.exitCode = 1;
    return;
  }
  if (args[0] === 'migrate') {
    const { runMigrate } = await import('./migrate-cli.mjs');
    await runMigrate(args.slice(1));
    return;
  }
  if (args[0] === 'memory') {
    const { runMemory } = await import('./memory-cli.mjs');
    await runMemory(args.slice(1));
    return;
  }
  if (args[0] === 'board') {
    const { runBoard } = await import('./board-cli.mjs');
    await runBoard(args.slice(1));
    return;
  }
  if (args[0] === 'mode') {
    const { runMode } = await import('./mode-cli.mjs');
    await runMode(args.slice(1));
    return;
  }
  if (args[0] === 'request') {
    const { runRequest } = await import('./request-cli.mjs');
    runRequest(args.slice(1));
    return;
  }
  if (args[0] === 'project') {
    const mod = await import('./project-cli.mjs')
    await mod.runProject(args.slice(1))
    return
  }
  if (args[0] === 'sync' || args[0] === 'setup' || args[0] === 'settings' || args[0] === 'adapters') {
    const file = { sync: './sync-cli.mjs', setup: './setup-cli.mjs', adapters: './setup-cli.mjs', settings: './settings-cli.mjs' }[args[0]];
    const mod = await import(file);
    await ({ sync: mod.runSync, setup: mod.runSetup, adapters: mod.runAdapters, settings: mod.runSettings }[args[0]])(args.slice(1));
    return;
  }
  if (args[0] === 'release' || args[0] === 'checks') {
    const { runRelease, runChecks } = await import('./release-cli.mjs');
    await (args[0] === 'release' ? runRelease : runChecks)(args.slice(1));
    return;
  }
  if (args[0] === 'tokens') {
    const { runTokens } = await import('./tokens-cli.mjs');
    await runTokens(args.slice(1));
    return;
  }
  if (args[0] === 'scan') {
    const { runScan } = await import('./scan-cli.mjs');
    await runScan(args.slice(1));
    return;
  }
  if (args[0] === 'runner') {
    const { runRunner } = await import('./runners-cli.mjs');
    await runRunner(args.slice(1));
    return;
  }
  if (args[0] === 'move-to-vault') {
    const { runVault } = await import('./vault-cli.mjs');
    runVault(args.slice(1));
    return;
  }
  if (args[0] === 'job') {
    const { runJob } = await import('./jobs-cli.mjs');
    await runJob(args.slice(1));
    return;
  }
  if (args[0] === 'health') {
    const { runHealth } = await import('./health-cli.mjs');
    await runHealth(args.slice(1));
    return;
  }
  // 4.0 P8 batch 2: ported from bin/lib/{stats,packs,icm,phpcs}.sh; the bash functions now call these.
  const ported = { stats: ['./stats-cli.mjs', 'runStats'], pack: ['./packs-cli.mjs', 'runPack'], icm: ['./icm-cli.mjs', 'runIcm'], phpcs: ['./phpcs-cli.mjs', 'runPhpcs'], map: ['./map-cli.mjs', 'runMap'], toc: ['./toc-cli.mjs', 'runToc'], cost: ['./cost-cli.mjs', 'runCost'], ignore: ['./ignore-cli.mjs', 'runIgnore'], sessions: ['./sessions-cli.mjs', 'runSessions'], 'review-scope': ['./review-scope-cli.mjs', 'runReviewScope'], frontier: ['./frontier-cli.mjs', 'runFrontier'], lesson: ['./lessons-cli.mjs', 'runLesson'], lessons: ['./lessons-cli.mjs', 'runLessons'], template: ['./templates-cli.mjs', 'runTemplate'],'board-cmd': ['./board-cmd.mjs', 'runBoardCmd'], 'memory-cmd': ['./memory-cli.mjs', 'runMemoryCmd'], 'tokens-cmd': ['./tokens-cli.mjs', 'runTokensCmd'], start: ['./start-cli.mjs', 'runStart'], gain: ['./gain-cli.mjs', 'runGain'], check: ['./check-cli.mjs', 'runCheck'], predict: ['./predict-cli.mjs', 'runPredict'], handoff: ['./handoff-cli.mjs', 'runHandoff'], audit: ['./audit-cli.mjs', 'runAudit'], standards: ['./standards-cli.mjs', 'runStandards'], delegate: ['./delegate-cli.mjs', 'runDelegate'] };
  if (Object.hasOwn(ported, args[0] ?? '')) {
    const [file, name] = ported[args[0]];
    await (await import(file))[name](args.slice(1));
    return;
  }
  let project = slash(process.cwd());
  const run = (command, commandArgs, timeout) => {
    try {
      return execFileSync(command, commandArgs, {
        cwd: project,
        encoding: 'utf8',
        stdio: ['pipe', 'pipe', 'pipe'],
        maxBuffer: 64 * 1024 * 1024,
        ...(timeout === undefined ? {} : { timeout }),
      });
    } catch {
      return undefined;
    }
  };

  // The changed lines as git itself prints them: a diff tool or a text filter from someone's git settings would hide them. A diff that
  // cannot be read is said, never taken for an empty one.
  const lineDiff = (...rest) => {
    const text = run('git', ['diff', '--no-ext-diff', '--no-textconv', '-U0', '--no-color', ...rest]);
    if (text === undefined) throw new Error('git diff gave no answer');
    return text;
  };

  const top = run('git', ['rev-parse', '--show-toplevel']);
  if (top !== undefined && top.trim() !== '') project = slash(top.trim());
  const scopePath = () => {
    const found = run('git', ['rev-parse', '--git-path', SCOPE_FILE])?.trim();
    return found ? resolve(project, found) : undefined;
  };
  const remoteList = () => (run('git', ['remote', '-v']) ?? '').replace(/\r/g, '');

  const { globalWithLean, findVault } = await import('./vault-cli.mjs');
  // Where the settings are read from: for a hook in a repo inside a Credentials folder, the folder above it, so nothing inside opens.
  const from = shut ? slash(resolve(`${slash(realpathSync.native(project)).split(/\/credentials(?=\/|$)/i)[0]}/`)) : project;
  const globalConfig = globalWithLean(asObject(read(join(claudeDir, 'lean-gate.json'))), from);
  const projectConfig = asObject(read(join(from, '.lean-gate.json')));
  // 5.0: the master level is block unless the owner sets it; only the hard stops and rules set to Stop me block.
  const mode = R.isLevel(globalConfig.mode) ? globalConfig.mode : 'block';
  const tightened = R.tightenOnly(
    { ...R.DEFAULT_LEVELS, ...validRules(globalConfig.rules) },
    validRules(projectConfig.rules),
  );
  const customRules = Array.isArray(globalConfig.custom_rules) ? globalConfig.custom_rules : [];
  const known = id => R.RULES.includes(id) || customRules.some(rule =>
    rule !== null && typeof rule === 'object' && !Array.isArray(rule) && rule.id === id
  );
  const { layers, missingPacks } = await R.loadLayers(io, { project: from, claudeDir, pluginRoot, vault: findVault(from) });
  // The owner's own levels win over packs and RULES.md, as in the gate; what the project's file raised still holds.
  const resolved = R.resolveLevels(tightened.levels, layers, known, validRules(globalConfig.rules), validRules(projectConfig.rules));
  const agentsPath = join(project, 'AGENTS.md');

  const usage = () => {
    console.error([
      'lean-gate rules show',
      'lean-gate rules build [--dry-run]',
      'lean-gate rules check [--quiet]',
      'lean-gate rules waivers [base]',
      'lean-gate hook pre-commit',
      'lean-gate hook pre-push',
      'lean-gate hooks install',
      'lean-gate hooks uninstall',
      'lean-gate hooks status',
      'lean-gate migrate [--apply | --undo] [--workspace <dir>]',
      'lean-gate mode [show | scope | list | use | forget | edit | reset]',
      'lean-gate scan [status | approve | revoke | tools | versions | env | chain <kind>]',
      'lean-gate job [new <short-name> | list | run <job> [model] | stage <NN or name> [model] | verdict <job> <verdict> [why] | check <job>]',
      'lean-gate health [fix <id> | housekeeping] [--workspace <folder>] [--json]',
    ].join('\n'));
    process.exitCode = 2;
  };

  if (args[0] === 'rules' && args[1] === 'show' && args.length === 2) {
    const output = [`mode: ${mode}`];
    for (const layer of layers) {
      output.push(`${layer.name} (${layer.kind}, ${layer.shareable ? 'shareable' : 'private'}): ${layer.rules.length} rules`);
    }
    for (const [id, level] of Object.entries(resolved.levels)) {
      if (level === R.DEFAULT_LEVELS[id]) continue;
      const hard = Object.prototype.hasOwnProperty.call(resolved.hardFloor, id) ? ' [hard]' : '';
      output.push(`${id}: ${level}${hard}`);
    }
    for (const id of tightened.ignored) {
      output.push(`ignored: ${id} (a project's .lean-gate.json may only raise a rule)`);
    }
    for (const item of resolved.ignored) {
      output.push(`ignored: ${item.gate} ${item.level} from ${item.layer} (${item.why})`);
    }
    for (const item of resolved.unknown) output.push(`unknown gate id: ${item.gate} in ${item.layer}`);
    for (const name of missingPacks) output.push(`missing pack: ${name}`);
    console.log(output.join('\n'));
    return;
  }

  const dryRun = args.length === 3 && args[2] === '--dry-run';
  if (args[0] === 'rules' && args[1] === 'build' && (args.length === 2 || dryRun)) {
    let shareableOnly = true;
    const remotes = run('git', ['remote']);
    if (remotes === undefined || remotes.trim() === '') {
      shareableOnly = false;
      console.log('rules build: all layers (local-only repository, no remote)');
    } else {
      const privacy = run('gh', ['repo', 'view', '--json', 'isPrivate', '-q', '.isPrivate'], 15000)?.trim();
      if (privacy === 'true') {
        shareableOnly = false;
        console.log('rules build: all layers (GitHub repository is private)');
      } else {
        const why = privacy === 'false' ? 'GitHub repository is public' : 'repository privacy is not confirmed';
        console.log(`rules build: shareable layers only (${why})`);
      }
    }
    const block = R.compileBlock(layers, resolved.levels, shareableOnly);
    const old = read(agentsPath) ?? '';
    const next = R.applyBlock(old, block);
    if (dryRun) {
      console.log(block);
      return;
    }
    const scopeFile = scopePath();
    if (scopeFile !== undefined) {
      const kept = shareableOnly || remotes === undefined || remotes.trim() === '' ? 'other' : 'private';
      writeFileSync(scopeFile, `${kept}\n${remoteList()}`, 'utf8'); // security-ok: inside the repo's own git folder
    }
    if (next === old) {
      console.log('AGENTS.md rules block already current');
    } else {
      writeFileSync(agentsPath, next, 'utf8');
      const count = block.split('\n').filter(line => line.startsWith('- ')).length;
      console.log(`AGENTS.md rules block updated (${count} rule lines, ${shareableOnly ? 'shareable layers only' : 'all layers'})`);
    }
    // D30, D65 C3: CLAUDE.md imports AGENTS.md through one marked line (created when missing); GEMINI.md only when it exists.
    const { agentsPointer } = await import('./dist/tokens.js');
    for (const name of ['CLAUDE.md', 'GEMINI.md']) {
      const file = join(project, name);
      const text = read(file);
      if (text === undefined && name === 'GEMINI.md') continue;
      const pointed = agentsPointer(text ?? '');
      if (pointed === (text ?? '') && text !== undefined) continue;
      writeFileSync(file, pointed, 'utf8');
      console.log(`${name}: ${text === undefined ? 'created with' : 'added'} the @AGENTS.md import`);
    }
    return;
  }

  const quiet = args.length === 3 && args[2] === '--quiet';
  if (args[0] === 'rules' && args[1] === 'check' && (args.length === 2 || quiet)) {
    // Offline: a repo with a remote is shareable-only, unless the last build confirmed it private with the same remotes.
    const scopeFile = scopePath();
    const recorded = scopeFile === undefined ? '' : read(scopeFile) ?? '';
    const confirmedPrivate = recorded === `private\n${remoteList()}`;
    const shareableOnly = (run('git', ['remote']) ?? '').trim() !== '' && !confirmedPrivate;
    const block = R.compileBlock(layers, resolved.levels, shareableOnly);
    const old = read(agentsPath);
    if (old === undefined) return;
    const start = old.indexOf(R.BLOCK_START);
    if (start < 0) return;
    const end = old.indexOf(R.BLOCK_END, start + R.BLOCK_START.length);
    if (end < 0) return;
    const current = old.slice(start, end + R.BLOCK_END.length);
    if (current === block) {
      if (!quiet) console.log('rules block current');
      return;
    }
    console.log('lean-gate: the AGENTS.md rules block is out of date; run lean-gate rules build');
    process.exitCode = 1;
    return;
  }

  if (args[0] === 'rules' && args[1] === 'waivers' && (args.length === 2 || args.length === 3)) {
    // The base reaches git diff as a resolved object id only: a cloned repo's tag named --output=<path> must never become
    // an option.
    let label = EMPTY_TREE;
    let base = EMPTY_TREE;
    if (args.length === 3) {
      const given = args[2];
      const id = given.startsWith('-') ? undefined : run('git', ['rev-parse', '--verify', '-q', given])?.trim();
      if (!id) {
        console.error(`lean-gate: rules waivers: ${given} is not a tag, branch or commit here`);
        process.exitCode = 2;
        return;
      }
      label = given;
      base = id;
    } else {
      const tag = run('git', ['describe', '--tags', '--abbrev=0'])?.trim();
      const id = tag ? run('git', ['rev-parse', '--verify', '-q', `refs/tags/${tag}^{commit}`])?.trim() : undefined;
      if (id) {
        label = tag;
        base = id;
      }
    }
    const diff = lineDiff(base, 'HEAD', ...DIFF_PATHS);
    const found = R.waivers(R.addedLines(diff));
    if (found.length === 0) {
      console.log(`no waivers since ${label}`);
      return;
    }
    for (const item of found) console.log(`${item.file}:${item.line} ${item.rule}: ${item.reason}`);
    return;
  }

  if (
    // git passes pre-push the remote name and URL after the hook name.
    args[0] === 'hook' && args.length >= 2 &&
    (args[1] === 'pre-commit' || args[1] === 'pre-push')
  ) {
    let diff;
    if (args[1] === 'pre-commit') {
      diff = lineDiff('--cached');
    } else {
      const input = readFileSync(0, 'utf8');
      const diffs = [];
      for (const line of input.split(/\r?\n/)) {
        const fields = line.trim().split(/\s+/);
        if (fields.length < 4) continue;
        const [, localSha, , remoteSha] = fields;
        if (!/^[0-9a-f]{40,64}$/.test(localSha) || !/^[0-9a-f]{40,64}$/.test(remoteSha)) continue;
        if (/^0+$/.test(localSha)) continue;
        let from = remoteSha;
        // A remote tip this clone never fetched (a force push) cannot be diffed against: check what no remote has instead.
        const known = !/^0+$/.test(remoteSha) && run('git', ['cat-file', '-e', `${remoteSha}^{commit}`]) !== undefined;
        if (!known) {
          const listed = run('git', ['rev-list', localSha, '--not', '--remotes']);
          const commits = (listed ?? '').trim().split(/\s+/).filter(Boolean);
          if (commits.length === 0) continue;
          // rev-list is newest first.
          const oldest = commits[commits.length - 1];
          const parent = `${oldest}^`;
          from = run('git', ['rev-parse', '--verify', '-q', parent]) === undefined ? EMPTY_TREE : parent;
        }
        diffs.push(lineDiff(from, localSha));
      }
      diff = diffs.join('\n');
    }

    // What a commit adds under a Credentials folder is read from git's data by the secret check alone: a key may not pass from there.
    const lines = R.addedLines(diff);
    const secretOnly = { ...resolved.levels, ...Object.fromEntries(Object.keys(R.LINE_CHECKS).filter(rule => rule !== 'no-secrets-outward').map(rule => [rule, 'off'])) };
    const under = l => shut || inCredentials(dirname(l.file));
    const rest = R.checkLines(lines.filter(l => !under(l)), resolved.levels, mode);
    const keys = R.checkLines(lines.filter(under), secretOnly, mode);
    const only = [...new Set(lines.filter(under).map(l => l.file))].sort();
    if (only.length !== 0) console.error(`lean-gate: checked for keys only, under a Credentials folder: ${only.slice(0, 10).join(', ')}${only.length > 10 ? `, and ${only.length - 10} more` : ''}`);
    const findings = [...rest.findings, ...keys.findings];
    for (const finding of findings) {
      console.error(`lean-gate ${finding.level} ${finding.rule}: ${finding.detail} at ${finding.file}:${finding.line}`);
    }
    if (rest.waived.length !== 0) {
      console.error(`lean-gate: ${rest.waived.length} waived line(s), listed at release (lean-gate rules waivers)`);
    }
    // The release list leaves Credentials folders out, so a key waived there is named here.
    for (const w of keys.waived) console.error(`lean-gate: waived ${w.rule} at ${w.file}:${w.line}, under a Credentials folder, so lean-gate rules waivers does not list it`);
    // D44: a staged manifest without its lockfile, when its folder has one.
    const lockLevel = R.effectiveLevel(mode, resolved.levels['lockfile-with-manifest']);
    if (args[1] === 'pre-commit' && lockLevel !== 'off' && !shut) {
      const { manifestsWithoutLock } = await import('./dist/release.js');
      const staged = (run('git', ['diff', '--cached', '--name-only']) ?? '').split(/\r?\n/).filter(f => f !== '' && !inCredentials(dirname(f)));
      const lone = manifestsWithoutLock(staged, p => existsSync(join(project, p)));
      for (const p of lone) console.error(`lean-gate ${lockLevel} lockfile-with-manifest: ${p} is staged without its lockfile`);
      if (lone.length > 0 && lockLevel === 'block') {
        console.error('lean-gate: commit refused. Stage the lockfile too.');
        process.exitCode = 1;
      }
    }
    if (findings.some(finding => finding.level === 'block')) {
      const action = args[1] === 'pre-push' ? 'push' : 'commit';
      console.error(`lean-gate: ${action} refused. Fix the line, or add "lean-gate: allow <rule> <reason>" on it.`);
      process.exitCode = 1;
    }
    return;
  }

  if (
    args[0] === 'hooks' && args.length === 2 &&
    ['install', 'uninstall', 'status'].includes(args[1])
  ) {
    const action = args[1];
    const gitHooks = run('git', ['rev-parse', '--git-path', 'hooks']);
    if (gitHooks === undefined || gitHooks.trim() === '') {
      console.error('lean-gate: not a git repository');
      process.exitCode = 2;
      return;
    }
    const dir = resolve(project, gitHooks.trim());
    mkdirSync(dir, { recursive: true });

    for (const name of ['pre-commit', 'pre-push']) {
      const file = join(dir, name);
      const chained = join(dir, `${name}.lean-gate-chained`);
      const present = existsSync(file);
      const managed = present && ours(file);

      if (action === 'status') {
        if (managed && existsSync(chained)) console.log(`${name}: ours, chaining ${name}.lean-gate-chained`);
        else if (managed) console.log(`${name}: ours`);
        else if (present) console.log(`${name}: other hook (not ours)`);
        else console.log(`${name}: none`);
        continue;
      }

      if (action === 'install') {
        let renamed = false;
        if (present && !managed) {
          if (existsSync(chained)) {
            console.error(`lean-gate: ${name} left unchanged: both ${file} and ${chained} exist`);
            process.exitCode = 2;
            continue;
          }
          renameSync(file, chained);
          renamed = true;
        }
        writeFileSync(file, hookText(name), { encoding: 'utf8', mode: 0o755 });
        chmodSync(file, 0o755);
        if (managed) console.log(`updated ${name}`);
        else console.log(`installed ${name} in ${dir}${renamed ? ' (chained the existing hook)' : ''}`);
        continue;
      }

      if (managed) {
        unlinkSync(file);
        if (existsSync(chained)) {
          renameSync(chained, file);
          console.log(`uninstalled ${name} and restored ${name}.lean-gate-chained`);
        } else {
          console.log(`uninstalled ${name}`);
        }
      } else if (existsSync(chained) && !present) {
        renameSync(chained, file);
        console.log(`restored ${name}.lean-gate-chained`);
      } else if (present) {
        console.log(`left ${name} unchanged (not ours)`);
      } else {
        console.log(`${name}: none`);
      }
    }
    return;
  }

  usage();
}

try {
  R = await import('./dist/rules.js');
  await main();
} catch (error) {
  const message = error instanceof Error ? error.message : String(error);
  if (process.argv[2] === 'hook') {
    console.error(`lean-gate: check failed (${message}), skipped (fail open)`);
    process.exitCode = 0;
  } else {
    console.error(`lean-gate: ${message}`);
    process.exitCode = 2;
  }
}
