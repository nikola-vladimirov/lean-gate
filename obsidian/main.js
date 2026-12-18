/* Built from main.ts by esbuild: run npm run build in obsidian/. Do not edit by hand. */
"use strict";
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// main.ts
var main_exports = {};
__export(main_exports, {
  default: () => LeanGatePlugin
});
module.exports = __toCommonJS(main_exports);
var import_obsidian2 = require("obsidian");
var import_os = require("os");

// parse.ts
var MAX_ROWS = 500;
var MAX_TEXT = 2e5;
var lines = (text) => text.replace(/\r/g, "").split("\n");
var clip = (s, max) => s.length > max ? `${s.slice(0, max - 3)}...` : s;
var BOM = String.fromCharCode(65279);
var noBom = (s) => s.startsWith(BOM) ? s.slice(1) : s;
var JOB_LINE = /^(\d{4}-\d{2}-\d{2}-[a-z0-9][a-z0-9-]{0,43})\s+(\S+)\s+(\S+)\s+inputs:(\S+)\s+outputs:(\S+)\s+check:(\S+)\s*$/;
function parseJobList(text) {
  const rows = [];
  for (const line of lines(text)) {
    const m = JOB_LINE.exec(line);
    if (m === null || rows.length >= MAX_ROWS) continue;
    const [, name = "", status = "", kind = "", inputs = "", outputs = "", check = ""] = m;
    rows.push({ name, status, kind, inputs, outputs, check });
  }
  return rows;
}
var HELPER_LINE = /^([a-z][a-z0-9@-]{0,62}): (.+), (built in|runners\.json)$/;
function server(s) {
  const url = /^(https?:\/\/[^\s,]+)/.exec(s)?.[1];
  const local = /, (local|not local)$/.exec(s)?.[1];
  if (url === void 0 || local === void 0) return void 0;
  return { url, keyEnv: /\(key from ([A-Z_][A-Z0-9_]{0,60})\)/.exec(s)?.[1], local: local === "local" };
}
function parseRunnerList(text) {
  const out = [];
  for (const line of lines(text)) {
    const m = HELPER_LINE.exec(line);
    if (m === null || out.length >= MAX_ROWS) continue;
    const [, name = "", what = "", source = ""] = m;
    const onClaude = /^Claude Code on (.+)$/.exec(what)?.[1];
    const found = server(onClaude ?? what);
    if (onClaude !== void 0) out.push({ name, kind: "claude", source, detail: clip(what, 200), ...found });
    else if (found !== void 0) out.push({ name, kind: "http", source, detail: clip(what, 200), ...found });
    else out.push({ name, kind: "cli", source, detail: clip(what, 200), program: what.split(" ")[0] ?? "" });
  }
  return out;
}
var MODEL_LINE = /^(local|free|subscription|pay) (\S+)( approved)?(?: trial (pass|fail))?$/;
var TOOL_LINE = /^([a-z][a-z0-9._-]*) (\S*) ((?:[A-Za-z]:[\\/]|\/|~).*)$/;
function parseScanStatus(text) {
  const models = /* @__PURE__ */ new Map();
  const tools = [];
  let scanned = false;
  for (const line of lines(text)) {
    if (line.startsWith("models: ")) {
      scanned = true;
      continue;
    }
    if (!scanned) {
      const t = TOOL_LINE.exec(line);
      if (t !== null && tools.length < MAX_ROWS) tools.push({ name: t[1] ?? "", version: t[2] ?? "" });
      continue;
    }
    const m = MODEL_LINE.exec(line);
    if (m === null || models.size >= MAX_ROWS) continue;
    const [, tier = "", id = "", approved, trial] = m;
    const before = models.get(id);
    models.set(id, {
      id,
      tier,
      approved: approved !== void 0 || before?.approved === true,
      trial: trial === "pass" || trial === "fail" ? trial : before?.trial ?? "none"
    });
  }
  return { scanned, models: [...models.values()], tools };
}
function parseProjectStatus(text) {
  const out = { registered: false };
  for (const line of lines(text)) {
    if (line.startsWith("registered: ")) {
      out.registered = line.startsWith("registered: yes");
      const inside = /; inside (\S+)/.exec(line)?.[1];
      if (inside !== void 0) out.inside = inside;
    } else if (line.startsWith("mode: ")) {
      const rest = line.slice("mode: ".length);
      const name = rest.split(" ")[0] ?? "";
      if (name !== "" && name !== "none") out.mode = name;
      const why = /\((.*)\)/.exec(rest)?.[1];
      if (out.mode !== void 0 && why !== void 0) out.modeWhy = clip(why, 120);
    }
  }
  return out;
}
var CARD = /^- \*\*([A-Za-z0-9._-]{1,40})\*\* /;
var SUB = /^\s+- [^:]*: (run|verdict): (.*)$/;
function parseBoardExport(text, limit = 20) {
  const cards = [];
  let current;
  for (const line of lines(text)) {
    const card = CARD.exec(line);
    if (card !== null) {
      current = { id: card[1] ?? "", model: "", kind: "", brief: "", files: 0, tokens: "", verdict: "", why: "" };
      cards.push(current);
      continue;
    }
    const sub = SUB.exec(line);
    if (current === void 0 || sub === null) continue;
    const body = sub[2] ?? "";
    if (sub[1] === "verdict") {
      const colon = body.indexOf(":");
      current.verdict = clip((colon < 0 ? body : body.slice(0, colon)).trim(), 20);
      current.why = clip(colon < 0 ? "" : body.slice(colon + 1).trim(), 200);
      continue;
    }
    const facts = /* @__PURE__ */ new Map();
    for (const part of body.split("; ")) {
      const space = part.indexOf(" ");
      if (space > 0) facts.set(part.slice(0, space), part.slice(space + 1).trim());
    }
    const files = facts.get("files") ?? "";
    current.model = clip(facts.get("model") ?? "", 120);
    current.kind = clip(facts.get("kind") ?? "", 20);
    current.brief = clip(facts.get("brief") ?? "", 300);
    current.files = files === "" || files === "none" ? 0 : files.split(", ").length;
    current.tokens = clip(facts.get("tokens") ?? "", 20);
  }
  return cards.filter((c) => c.model !== "").reverse().slice(0, limit);
}
var unquote = (s) => clip(s.trim().replace(/^(["'])(.*)\1$/, "$2"), 200);
function parseContract(text) {
  const body = noBom(text.slice(0, MAX_TEXT).replace(/\r/g, ""));
  const front = /^---\n([\s\S]*?)\n---(?:\n|$)/.exec(body);
  const fields = /* @__PURE__ */ new Map();
  for (const line of (front?.[1] ?? "").split("\n")) {
    const m = /^([A-Za-z_][\w-]*):[ \t]*(.*)$/.exec(line);
    if (m !== null) fields.set(m[1] ?? "", unquote(m[2] ?? ""));
  }
  const rest = (front === null ? body : body.slice(front[0].length)).replace(/<!--[\s\S]*?-->/g, "");
  const inputs = [];
  let fence = "";
  let inInputs = false;
  for (const line of rest.split("\n")) {
    if (line.length > 2e3) continue;
    const f = /^\s*(```+|~~~+)/.exec(line)?.[1];
    if (f !== void 0) {
      fence = fence === "" ? f.charAt(0) : fence === f.charAt(0) ? "" : fence;
      continue;
    }
    if (fence !== "") continue;
    const heading2 = /^(#{1,6})\s+(.*)$/.exec(line);
    if (heading2 !== null) {
      const level = (heading2[1] ?? "").length;
      if (level <= 2) inInputs = level === 2 && (heading2[2] ?? "").trim().toLowerCase() === "inputs";
      continue;
    }
    if (!inInputs) continue;
    const item = /^\s*(?:[-*+]|\d{1,3}[.)])\s+(\S.*)$/.exec(line)?.[1];
    const path = item === void 0 ? void 0 : /`([^`]+)`/.exec(item)?.[1];
    if (path !== void 0 && inputs.length < 50) inputs.push(clip(path.trim(), 300));
  }
  const get = (key) => fields.get(key) ?? "";
  return { status: get("status") || "draft", kind: get("kind") || "code", worker: get("worker"), card: get("card"), why: get("why"), inputs };
}
function checkLine(text) {
  return clip(noBom(text ?? "").split(/\r?\n/, 1)[0]?.trim() ?? "", 200);
}
var FINDING_ID = /^[a-z0-9][a-z0-9-]{0,79}$/;
var MAX_LINES = 20;
var isObject = (v) => typeof v === "object" && v !== null && !Array.isArray(v);
var words = (v, max) => typeof v === "string" ? clip(v, max) : void 0;
function healthFix(v) {
  if (!isObject(v)) return void 0;
  const { kind, does, command, why, steps } = v;
  if (kind === "run") {
    const d = words(does, 1200);
    return d === void 0 ? void 0 : { kind, does: d };
  }
  if (kind === "owner") {
    const c = words(command, 2e3);
    const w = words(why, 500);
    return c === void 0 || w === void 0 ? void 0 : { kind, command: c, why: w };
  }
  const s = kind === "hand" ? words(steps, 1200) : void 0;
  return s === void 0 ? void 0 : { kind: "hand", steps: s };
}
function healthFinding(v) {
  if (!isObject(v)) return void 0;
  const { id, title, lines: lines2, fix } = v;
  const how = healthFix(fix);
  if (typeof id !== "string" || !FINDING_ID.test(id) || typeof title !== "string" || title === "" || !Array.isArray(lines2) || how === void 0) return void 0;
  return { id, title: clip(title, 300), lines: lines2.filter((l) => typeof l === "string").slice(0, MAX_LINES).map((l) => clip(l, 500)), fix: how };
}
function parseHealth(text) {
  let json;
  try {
    json = JSON.parse(noBom(text));
  } catch {
    return void 0;
  }
  if (!isObject(json) || !Array.isArray(json.findings)) return void 0;
  const findings = [];
  let skipped = 0;
  for (const item of json.findings) {
    const one = healthFinding(item);
    if (one === void 0 || findings.length >= MAX_ROWS) skipped++;
    else findings.push(one);
  }
  return { backups: words(json.backups, 300) ?? "", findings, skipped };
}

// lean.ts
var JOB_NAME = /^\d{4}-\d{2}-\d{2}-[a-z0-9][a-z0-9-]{0,43}$/;
var TOOL_NAME = /^[a-z][a-z0-9-]{0,30}$/;
var MODEL_NAME = /^[A-Za-z0-9_.:@/-]{1,120}$/;
var FINDING_ID2 = /^[a-z0-9][a-z0-9-]{0,79}$/;
function isModelId(id) {
  const slashAt = id.indexOf("/");
  if (slashAt < 1) return false;
  const tool = id.slice(0, slashAt).split("@");
  return tool.length <= 2 && tool.every((part) => TOOL_NAME.test(part)) && MODEL_NAME.test(id.slice(slashAt + 1));
}
var VERDICTS = ["accepted", "fixed", "redone"];
var MIN_WHY = 8;
var MAX_WHY = 500;
function oneLine(s, max = MAX_WHY) {
  const clean = Array.from(s, (c) => c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127 ? " " : c).join("");
  return clean.replace(/\s+/g, " ").trim().slice(0, max);
}
var need = (ok, why) => {
  if (!ok) throw new Error(why);
};
function verdictProblem(word, why) {
  if (!VERDICTS.includes(word)) return "The answer is Accept, Fix or Redo.";
  if (word !== "accepted" && oneLine(why).length < MIN_WHY) return `Say why in at least ${MIN_WHY} characters: it becomes a lesson.`;
  return void 0;
}
var LIST_JOBS = ["job", "list"];
var LIST_HELPERS = ["runner", "list"];
var LIST_MODELS = ["scan", "status"];
var LIST_RUNS = ["board", "export"];
var LIST_HEALTH = ["health", "--json"];
var LIST_PROJECTS = ["project", "list"];
function verdictArgs(job, word, why = "") {
  need(JOB_NAME.test(job), `${oneLine(job, 40)} is not a job folder name.`);
  const bad = verdictProblem(word, why);
  if (bad !== void 0) throw new Error(bad);
  const text = oneLine(why);
  return ["job", "verdict", job, word, ...text === "" ? [] : [text]];
}
function runArgs(job, model = "") {
  need(JOB_NAME.test(job), `${oneLine(job, 40)} is not a job folder name.`);
  need(model === "" || isModelId(model), `${oneLine(model, 40)} is not a helper id (tool/model).`);
  return ["job", "run", job, ...model === "" ? [] : [model]];
}
function projectStatusArgs(dir) {
  need(/^(?:[A-Za-z]:[\\/]|\/)/.test(dir), `${oneLine(dir, 60)} is not a full folder path.`);
  return ["project", "status", "--path", dir];
}
function healthFixArgs(id) {
  need(FINDING_ID2.test(id), `${oneLine(id, 40)} is not a finding id.`);
  return ["health", "fix", id];
}
var DEFAULT_SETTINGS = { leanGate: "", bash: "" };
function readSettings(data) {
  const o = typeof data === "object" && data !== null && !Array.isArray(data) ? data : {};
  const text = (v) => typeof v === "string" && v.length <= 500 ? v.trim() : "";
  return { leanGate: text(o.leanGate), bash: text(o.bash) };
}
var slash = (p) => p.replace(/\\/g, "/");
var launchFor = (w, args) => w.bash === "" ? { file: w.script, args } : { file: w.bash, args: [w.script, ...args] };
function gitBashes(env) {
  const roots = [env.ProgramFiles, env["ProgramFiles(x86)"], env.LOCALAPPDATA === void 0 ? void 0 : `${env.LOCALAPPDATA}/Programs`, "C:/Program Files"];
  return [env.CLAUDE_CODE_GIT_BASH_PATH, ...roots.map((r) => r === void 0 || r === "" ? void 0 : `${r}/Git/bin/bash.exe`)].flatMap((p) => p === void 0 || p === "" ? [] : [slash(p)]);
}
function findBash(setting, m) {
  const given = slash(setting.trim());
  if (given !== "") return m.isFile(given) ? given : void 0;
  if (m.platform !== "win32") return "bash";
  return gitBashes(m.env).find((p) => m.isFile(p));
}
var WHERE_SETTING = "Open Settings, then lean-gate, and give the path to the lean-gate file (bin/lean-gate).";
function resolveWhere(s, m) {
  const given = slash(s.leanGate.trim());
  if (given !== "" && !given.includes("/")) {
    return m.platform === "win32" ? { problem: `${given} cannot be started on Windows by its name. ${WHERE_SETTING}` } : { where: { script: given, bash: "" } };
  }
  const claude = slash(m.env.CLAUDE_CONFIG_DIR || `${m.home}/.claude`);
  const script = (given === "" ? [`${claude}/plugins/marketplaces/lean-gate/bin/lean-gate`] : [given, `${given}/bin/lean-gate`]).find((p) => m.isFile(p));
  if (script === void 0) {
    return { problem: given === "" ? `lean-gate was not found where Claude Code keeps it. ${WHERE_SETTING}` : `There is no lean-gate file at ${given}. ${WHERE_SETTING}` };
  }
  const bash = findBash(s.bash, m);
  if (bash === void 0) return { problem: "Git Bash was not found. Install Git for Windows, or give the path to its bash.exe in Settings, then lean-gate." };
  return { where: { script, bash } };
}
function onPath(name, env, platform, isFile2) {
  const win = platform === "win32";
  const exts = win ? ["", ...(env.PATHEXT ?? ".EXE;.CMD;.BAT").toLowerCase().split(";").filter((e) => e !== "")] : [""];
  for (const dir of (env.PATH ?? env.Path ?? "").split(win ? ";" : ":")) {
    if (dir === "") continue;
    for (const ext of exts) {
      const file = `${slash(dir).replace(/\/+$/, "")}/${name}${ext}`;
      if (isFile2(file)) return file;
    }
  }
  return void 0;
}
var CAREFUL = /* @__PURE__ */ new Map([["Lean", "Quick"], ["Balanced", "Normal"], ["Quality", "Careful"], ["Local", "Private"]]);
var carefulWord = (mode) => CAREFUL.get(mode) ?? mode;
var STATUS = /* @__PURE__ */ new Map([
  ["draft", "Not run yet"],
  ["running", "Running"],
  ["waiting", "Waiting for you"],
  ["accepted", "Accepted"],
  ["fixed", "Fixed by hand"],
  ["redone", "Sent back to redo"],
  ["failed", "Failed its check"]
]);
var statusWord = (s) => STATUS.get(s) ?? s;
var KIND = /* @__PURE__ */ new Map([["read", "Reading"], ["code", "Coding"], ["review", "Reviewing"]]);
var kindWord = (k) => KIND.get(k) ?? k;
var checkWord = (check) => {
  if (check === "pass") return "passed";
  if (check === "none" || check === "") return "none yet";
  return check.startsWith("fail") ? `failed${check.slice(4)}` : check;
};
var inFolder = (folder, rest) => folder === "" ? rest : `${folder}/${rest}`;
function describeHelper(h) {
  const where = h.local === void 0 ? "" : h.local ? " (its models run on this PC)" : " (its models do not run on this PC)";
  if (h.kind === "claude") return h.url === void 0 ? "Claude Code on your Claude login" : `Claude Code on the server at ${h.url}${where}`;
  if (h.kind === "http") return `A server at ${h.url ?? ""}${where}`;
  return h.program === void 0 || h.program.startsWith("{") ? "Runs the program the last scan found" : `Runs the program ${h.program}`;
}
var plural = (n, word) => `${n} ${word}${String(n) === "1" ? "" : "s"}`;
var SIGN_IN = /* @__PURE__ */ new Map([
  ["claude", { how: "login", command: "claude", text: "Uses your Claude login. Run claude once and sign in if it asks." }],
  ["claude@ollama", { how: "login", command: "ollama signin", text: "Runs on the Ollama on this PC. Local models need no sign-in; Ollama's cloud models need ollama signin." }],
  ["ollama", { how: "login", command: "ollama signin", text: "Local models need no sign-in. Ollama's cloud models need ollama signin." }],
  ["codex", { how: "login", command: "codex login", text: "Sign in once with codex login." }],
  ["gemini", { how: "login", command: "gemini", text: "Run gemini once and sign in when it asks." }],
  ["opencode", { how: "login", command: "opencode auth login", text: "Connects the accounts OpenCode uses." }],
  ["lmstudio", { how: "none", text: "No sign-in. Open the LM Studio app and start its local server." }]
]);
function signInFor(h) {
  if (h.keyEnv !== void 0) {
    return { how: "key", keyEnv: h.keyEnv, text: `Needs an API key in the environment variable ${h.keyEnv}. Set it in Windows, never in the vault.` };
  }
  const known = SIGN_IN.get(h.name);
  if (known !== void 0) return known;
  return h.kind === "http" ? { how: "none", text: "No sign-in. The server has to be running." } : { how: "none", text: "Signs in with its own tool: see that tool's help." };
}
function isLocalUrl(url) {
  try {
    const u = new URL(url);
    return (u.protocol === "http:" || u.protocol === "https:") && ["localhost", "127.0.0.1", "[::1]"].includes(u.hostname);
  } catch {
    return false;
  }
}
function probeFor(h) {
  if (h.kind === "cli") {
    return h.program === void 0 || h.program.startsWith("{") ? { own: h.name } : { program: h.program };
  }
  if (h.url === void 0) return { program: "claude" };
  if (!isLocalUrl(h.url)) return { skip: "Not checked: the server is not on this PC." };
  return { url: h.kind === "http" ? `${h.url.replace(/\/+$/, "")}/models` : h.url };
}
function fixPlan(fix) {
  const rule = "(A Fix that Health does run makes a backup first.)";
  if (fix.kind === "run") return [fix.does, "A backup is made first. When it is done it says what it did and how to undo it."];
  if (fix.kind === "owner") return [`This one is yours to run, because ${fix.why}.`, `Health does not run it: it shows you the command (${fix.command}) to run in a terminal. Nothing is changed. ${rule}`];
  return [`This one needs your choice. ${fix.steps}`, `Health does not run it: it shows you the steps. Nothing is changed. ${rule}`];
}
var MAX_COMMAND = 2e3;
function printedCommand(out) {
  const rows = out.replace(/\r/g, "").split("\n");
  const at = rows.findIndex((l) => l.startsWith("This one is yours to run"));
  const next = at < 0 ? "" : rows[at + 1] ?? "";
  const command = /^ {2}\S/.test(next) ? next.trim() : "";
  return command === "" || command.length > MAX_COMMAND ? void 0 : command;
}
function fixShown(r) {
  if (r.problem !== void 0 || r.code === void 0) return { how: "stopped", headline: "The Fix could not run, or was stopped. It says:" };
  if (r.code === 0) return r.out.trim() === "" ? { how: "stopped", headline: "The Fix printed nothing, so it did not run. It says:" } : { how: "done", headline: "Done." };
  if (r.code === 1) return { how: "refused", headline: "The Fix was refused or did not finish. lean-gate says:" };
  if (r.code === 2) return { how: "unknown", headline: "lean-gate does not list this finding now: it may be fixed already. It says:" };
  if (r.code === 3) {
    const command = printedCommand(r.out);
    return command === void 0 ? { how: "yours", headline: "Not run. Health does not do this one for you. It says:" } : { how: "yours", headline: "Not run. Run this yourself in a terminal:", command };
  }
  return { how: "stopped", headline: `The Fix stopped with exit code ${r.code}. It says:` };
}
function filterMatchers(filters) {
  const out = [];
  for (const raw of filters.slice(0, 200)) {
    const f = raw.trim();
    const parts = f.split("*");
    if (f === "" || f.length > 120 || parts.length > 2 || f.length > 1 && f.startsWith("/") && f.endsWith("/")) continue;
    out.push({ head: parts[0] ?? "", tail: parts[1] });
  }
  return out;
}
function isExcluded(path, matchers) {
  const starts = [0];
  for (let i = path.indexOf("/"); i >= 0; i = path.indexOf("/", i + 1)) starts.push(i + 1);
  return matchers.some(
    ({ head, tail }) => starts.some((at) => {
      if (!path.startsWith(head, at)) return false;
      if (tail === void 0) return true;
      const from = at + head.length;
      const found = path.indexOf(tail, from);
      return found >= 0 && !path.slice(from, found).includes("/");
    })
  );
}
var PROJECT_DEPTH = 2;
function jobOf(path) {
  const parts = path.split("/");
  const name = parts.at(-2) ?? "";
  if (parts.at(-1) !== "CONTEXT.md" || parts.at(-3) !== "jobs" || parts.at(-4) !== "docs" || !JOB_NAME.test(name)) return void 0;
  return { project: parts.slice(0, -4).join("/"), name };
}
function indexVault(paths, matchers) {
  const projects = /* @__PURE__ */ new Set();
  const jobs = /* @__PURE__ */ new Set();
  const boards = /* @__PURE__ */ new Set();
  for (const p of paths) {
    if (isExcluded(p, matchers)) continue;
    const parts = p.split("/");
    const file = parts.at(-1);
    const job = file === "CONTEXT.md" ? jobOf(p) : void 0;
    if (job !== void 0) jobs.add(job.project);
    else if (file === "BOARD.md" && parts.at(-2) === "docs") boards.add(parts.slice(0, -2).join("/"));
    else if (file === "AGENTS.md" && parts.length > 1 && parts.length - 1 <= PROJECT_DEPTH) {
      const dir = parts.slice(0, -1);
      if (!dir.some((s) => s.startsWith("_") || s.startsWith("."))) projects.add(dir.join("/"));
    }
  }
  return { projects: byLower(projects), jobProjects: byLower(jobs), boardProjects: byLower(boards) };
}
var byLower = (s) => [...s].sort((a, b) => a.toLowerCase() < b.toLowerCase() ? -1 : a.toLowerCase() > b.toLowerCase() ? 1 : 0);
function vaultProjects(out, base, folders) {
  let raw;
  try {
    raw = JSON.parse(out);
  } catch {
    return void 0;
  }
  if (!Array.isArray(raw)) return void 0;
  const norm = (p) => slash(p).toLowerCase().replace(/\/+$/, "");
  const root = `${norm(base)}/`;
  const known = new Map(folders.map((f) => [norm(f), f]));
  const found = /* @__PURE__ */ new Set();
  for (const e of raw.slice(0, 2e3)) {
    const path = typeof e === "object" && e !== null ? e.path : void 0;
    if (typeof path !== "string" || !norm(path).startsWith(root)) continue;
    const folder = known.get(norm(path).slice(root.length));
    if (folder !== void 0 && folder !== "") found.add(folder);
  }
  return byLower(found);
}
var PLACEHOLDER = "<!-- needs-input -->";
function isPlaceholder(head) {
  const first = noBom(head).split(/\r?\n/, 1)[0] ?? "";
  return first.trim().toLowerCase() === PLACEHOLDER;
}
function placeholderTitle(path, head) {
  for (const line of noBom(head).split(/\r?\n/).slice(1)) {
    const title = /^#\s/.test(line) ? line.slice(1).trim() : "";
    if (title !== "") return title;
  }
  const name = path.split(/[\\/]/).pop() ?? "";
  return name.endsWith(".md") ? name.slice(0, -3) : name;
}
async function mapLimit(items, limit, fn) {
  const queue = items.entries();
  const done = [];
  const worker = async () => {
    for (const [i, item] of queue) done.push([i, await fn(item)]);
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return done.sort((a, b) => a[0] - b[0]).map(([, r]) => r);
}
var clip2 = (s, max) => s.length > max ? `${s.slice(0, max - 3)}...` : s;

// run.ts
var import_child_process = require("child_process");
var import_fs = require("fs");
var import_promises = require("fs/promises");
var import_http = require("http");
var import_https = require("https");
var MAX_OUT = 1024 * 1024;
function problemOf(error, file, timeoutMs) {
  if (typeof error.code === "number") return void 0;
  if (error.killed === true) return `It took longer than ${timeoutMs < 6e4 ? `${Math.round(timeoutMs / 1e3)} seconds` : `${Math.round(timeoutMs / 6e4)} minutes`} and was stopped.`;
  if (error.code === "ENOENT") return `${file} was not found.`;
  if (error.code === "ERR_CHILD_PROCESS_STDIO_MAXBUFFER") return "It printed more than 1 MB, so it was stopped.";
  return `${file} could not be started (${error.code ?? "error"}).`;
}
function run(launch, cwd, timeoutMs) {
  return new Promise((resolve) => {
    try {
      const child = (0, import_child_process.execFile)(launch.file, launch.args, { cwd, timeout: timeoutMs, maxBuffer: MAX_OUT, windowsHide: true, encoding: "utf8" }, (error, out, err) => {
        resolve(error === null ? { ok: true, code: 0, out, err } : { ok: false, ...typeof error.code === "number" ? { code: error.code } : {}, out, err, problem: problemOf(error, launch.file, timeoutMs) });
      });
      child.stdin?.end();
    } catch {
      resolve({ ok: false, out: "", err: "", problem: `${launch.file} could not be started.` });
    }
  });
}
function shown(r) {
  const text = [r.out, r.err].map((s) => s.trim()).filter((s) => s !== "").join("\n");
  return clip2(r.problem ?? (text === "" ? r.ok ? "Done." : "It stopped without saying why." : text), 1500);
}
function isFile(path) {
  try {
    return (0, import_fs.statSync)(path, { throwIfNoEntry: false })?.isFile() === true;
  } catch {
    return false;
  }
}
async function readHead(file, bytes) {
  const handle = await (0, import_promises.open)(file, "r");
  try {
    const buffer = Buffer.alloc(bytes);
    const { bytesRead } = await handle.read(buffer, 0, bytes, 0);
    return buffer.toString("utf8", 0, bytesRead);
  } finally {
    await handle.close();
  }
}
function probe(url, timeoutMs) {
  return new Promise((resolve) => {
    if (!isLocalUrl(url)) {
      resolve(void 0);
      return;
    }
    try {
      const send = url.startsWith("https:") ? import_https.request : import_http.request;
      const req = send(url, { method: "GET", timeout: timeoutMs, agent: false }, (res) => {
        resolve(res.statusCode);
        res.destroy();
      });
      req.on("timeout", () => req.destroy());
      req.on("error", () => resolve(void 0));
      req.end();
    } catch {
      resolve(void 0);
    }
  });
}

// views.ts
var import_obsidian = require("obsidian");
var INFO = {
  projects: { id: "projects", name: "Projects", type: "lean-gate-projects", icon: "folder" },
  now: { id: "now", name: "Now", type: "lean-gate-now", icon: "inbox" },
  running: { id: "running", name: "Running", type: "lean-gate-running", icon: "play" },
  inspector: { id: "inspector", name: "Inspector", type: "lean-gate-inspector", icon: "search" },
  providers: { id: "providers", name: "Providers", type: "lean-gate-providers", icon: "plug" },
  health: { id: "health", name: "Health", type: "lean-gate-health", icon: "heart-pulse" }
};
var NOW = INFO.now.type;
var plain = (error) => error instanceof Error ? error.message : "Something went wrong.";
function button(parent, label, click, primary = false, about = "") {
  const b = parent.createEl("button", { text: label, ...primary ? { cls: "mod-cta" } : {} });
  if (about !== "") b.setAttribute("aria-label", `${label} ${about}`);
  b.addEventListener("click", () => {
    if (b.disabled) return;
    b.disabled = true;
    void (async () => {
      try {
        await click();
      } catch (error) {
        new import_obsidian.Notice(plain(error));
      } finally {
        b.disabled = false;
      }
    })();
  });
  return b;
}
function link(parent, label, click) {
  const b = button(parent, label, click);
  b.addClass("lean-gate-link");
  return b;
}
var heading = (parent, text) => parent.createEl("h5", { text });
var muted = (parent, text) => parent.createDiv({ cls: "lean-gate-muted", text });
var list = (parent) => parent.createEl("ul", { cls: "lean-gate-list" });
var row = (parent) => parent.createEl("li", { cls: "lean-gate-row" });
var folderName = (project) => project === "" ? "this vault" : project;
async function copy(text) {
  try {
    await navigator.clipboard.writeText(text);
    new import_obsidian.Notice(`Copied: ${clip2(text, 80)}`);
  } catch {
    new import_obsidian.Notice("Could not copy. Select the command and copy it by hand.");
  }
}
var WhyModal = class extends import_obsidian.Modal {
  constructor(app, question, done) {
    super(app);
    this.question = question;
    this.done = done;
    this.answered = false;
  }
  onOpen() {
    const { contentEl } = this;
    contentEl.createEl("h3", { text: this.question });
    contentEl.createEl("label", { text: `Why? At least ${MIN_WHY} characters; it is kept as a lesson.`, attr: { for: "lean-gate-why" } });
    const input = contentEl.createEl("textarea", { cls: "lean-gate-why", attr: { id: "lean-gate-why", rows: 4 } });
    const hint = contentEl.createDiv({ cls: "lean-gate-note is-error", attr: { role: "alert" } });
    const submit = () => {
      const bad = verdictProblem("fixed", input.value);
      if (bad !== void 0) {
        hint.setText(bad);
        return;
      }
      this.answered = true;
      this.done(oneLine(input.value));
      this.close();
    };
    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) submit();
    });
    const actions = contentEl.createDiv({ cls: "lean-gate-actions" });
    button(actions, "Save", submit, true);
    button(actions, "Cancel", () => this.close());
    input.focus();
  }
  onClose() {
    this.contentEl.empty();
    if (!this.answered) this.done(void 0);
  }
};
var askWhy = (app, question) => new Promise((resolve) => new WhyModal(app, question, resolve).open());
var FixModal = class extends import_obsidian.Modal {
  constructor(app, finding, done) {
    super(app);
    this.finding = finding;
    this.done = done;
    this.answered = false;
  }
  onOpen() {
    const { contentEl } = this;
    contentEl.createEl("h3", { text: "Run this Fix?" });
    contentEl.createEl("p", { cls: "lean-gate-title", text: this.finding.title });
    for (const line of fixPlan(this.finding.fix)) contentEl.createEl("p", { text: line });
    const actions = contentEl.createDiv({ cls: "lean-gate-actions" });
    button(actions, "Yes, run it", () => {
      this.answered = true;
      this.done(true);
      this.close();
    }, true);
    button(actions, "Cancel", () => this.close()).focus();
  }
  onClose() {
    this.contentEl.empty();
    if (!this.answered) this.done(false);
  }
};
var askFix = (app, finding) => new Promise((resolve) => new FixModal(app, finding, resolve).open());
var Pane = class extends import_obsidian.ItemView {
  constructor(leaf, plugin) {
    super(leaf);
    this.plugin = plugin;
    this.note = createDiv();
    this.body = createDiv();
    this.turn = 0;
  }
  // A pane that follows more than the plugin's own changes (the Inspector follows the open note) adds its listeners here.
  listen() {
  }
  getViewType() {
    return this.info.type;
  }
  getDisplayText() {
    return this.info.name;
  }
  getIcon() {
    return this.info.icon;
  }
  async onOpen() {
    const root = this.contentEl;
    root.empty();
    root.addClass("lean-gate-pane");
    const head = root.createDiv({ cls: "lean-gate-head" });
    head.createEl("h4", { text: this.info.name });
    button(head, "Refresh", () => this.refresh());
    this.note = root.createDiv({ cls: "lean-gate-note", attr: { role: "status", "aria-live": "polite" } });
    this.body = root.createDiv({ cls: "lean-gate-body" });
    this.stop = this.plugin.onChange(() => void this.refresh());
    this.listen();
    await this.refresh();
  }
  async onClose() {
    this.stop?.();
    this.turn++;
  }
  // Draws into a page that is not shown yet, and swaps it in only if no newer refresh has begun meanwhile.
  async refresh() {
    const turn = ++this.turn;
    const fresh = createDiv();
    this.say("Loading...");
    try {
      const problem = this.plugin.problem();
      if (problem === void 0) await this.draw(fresh);
      else fresh.createEl("p", { text: problem });
      if (turn !== this.turn) return;
      this.body.replaceChildren(...Array.from(fresh.childNodes));
      this.say("");
    } catch (error) {
      if (turn === this.turn) this.say(plain(error), true);
    }
  }
  say(text, bad = false) {
    this.note.setText(text);
    this.note.toggleClass("is-error", bad);
  }
};
var ProjectsPane = class extends Pane {
  constructor(leaf, plugin) {
    super(leaf, plugin);
  }
  get info() {
    return INFO.projects;
  }
  async draw(into) {
    const projects = await this.plugin.projects();
    if (projects.length === 0) {
      muted(into, "No project found. A project is a folder added to lean-gate, or a folder with an AGENTS.md note in it.");
      return;
    }
    muted(into, "How careful says how much lean-gate checks the work in a folder.");
    const items = list(into);
    const rows = projects.map((project) => {
      const li = row(items);
      const agents = `${project}/AGENTS.md`;
      if (this.plugin.hasNote(agents)) link(li, project, () => this.plugin.openNote(agents));
      else li.createDiv({ text: project });
      return { project, info: muted(li, "Checking...") };
    });
    void mapLimit(rows, 4, async ({ project, info }) => {
      try {
        const r = await this.plugin.cli(projectStatusArgs(this.plugin.abs(project)), project);
        if (!r.ok) {
          info.setText(shown(r));
          return;
        }
        const s = parseProjectStatus(r.out);
        const careful = s.mode === void 0 ? "How careful: not set." : `How careful: ${carefulWord(s.mode)}.`;
        const known = s.registered ? "lean-gate knows this project." : s.inside === void 0 ? "Not added to lean-gate yet." : `Not added on its own (it is inside ${s.inside}).`;
        info.setText(`${careful} ${known}`);
        if (s.modeWhy !== void 0) info.title = s.modeWhy;
      } catch (error) {
        info.setText(plain(error));
      }
    });
  }
};
function jobRow(plugin, parent, item, judging) {
  const { project, row: job } = item;
  const li = row(parent);
  const top = li.createDiv({ cls: "lean-gate-title" });
  const note = inFolder(project, `docs/jobs/${job.name}/CONTEXT.md`);
  link(top, job.name, () => plugin.openNote(note));
  top.createSpan({ cls: "lean-gate-muted", text: folderName(project) });
  muted(li, `${kindWord(job.kind)}. It may read ${plural(job.inputs, "file")} and has ${plural(job.outputs, "answer")}. Check: ${checkWord(job.check)}.`);
  const actions = li.createDiv({ cls: "lean-gate-actions" });
  button(actions, "Open", () => plugin.openNote(note), false, job.name);
  if (!judging) return;
  button(actions, "Accept", () => plugin.judge(project, job.name, "accepted"), true, job.name);
  button(actions, "Fix", () => plugin.judge(project, job.name, "fixed"), false, job.name);
  button(actions, "Redo", () => plugin.judge(project, job.name, "redone"), false, job.name);
}
var NowPane = class extends Pane {
  constructor(leaf, plugin) {
    super(leaf, plugin);
  }
  get info() {
    return INFO.now;
  }
  async draw(into) {
    const [jobs, holes] = await Promise.all([this.plugin.jobs(), this.plugin.placeholders()]);
    const waiting = jobs.items.filter((i) => i.row.status === "waiting");
    const failed = jobs.items.filter((i) => i.row.status === "failed");
    heading(into, "Jobs waiting for you");
    if (waiting.length === 0) muted(into, "No job is waiting for your answer.");
    else {
      muted(into, "Accept it as it is, Fix it by hand, or Redo it. Fix and Redo ask why.");
      const items = list(into);
      for (const item of waiting) jobRow(this.plugin, items, item, true);
    }
    if (failed.length > 0) {
      heading(into, "Jobs that failed their check");
      muted(into, "A failed job stops. Mend what its check.md says, then run it again from the Inspector.");
      const items = list(into);
      for (const item of failed) jobRow(this.plugin, items, item, false);
    }
    heading(into, "Files waiting for you to fill in");
    if (holes.items.length === 0) muted(into, "No file is waiting for your input.");
    else {
      muted(into, "Each starts with <!-- needs-input -->. Fill it in, then delete that first line.");
      const items = list(into);
      for (const { path, title } of holes.items) {
        const li = row(items);
        link(li, title, () => this.plugin.openNote(path));
        muted(li, path);
      }
    }
    muted(into, `Looked through ${holes.scanned} notes${holes.capped ? " (only the first ones: there are more)" : ""}.`);
    if (jobs.problems.length > 0) {
      heading(into, "Could not look at");
      const items = list(into);
      for (const problem of jobs.problems) row(items).setText(problem);
    }
  }
};
var RunningPane = class extends Pane {
  constructor(leaf, plugin) {
    super(leaf, plugin);
  }
  get info() {
    return INFO.running;
  }
  async draw(into) {
    const [jobs, boards] = await Promise.all([this.plugin.jobs(), this.plugin.runs()]);
    heading(into, "Running now");
    const running = jobs.items.filter((i) => i.row.status === "running");
    if (running.length === 0) muted(into, "No job is running.");
    else {
      const items = list(into);
      for (const item of running) jobRow(this.plugin, items, item, false);
    }
    heading(into, "Recent runs");
    if (boards.length === 0) muted(into, "No run on any board yet.");
    for (const { project, runs } of boards) {
      into.createEl("h6", { text: folderName(project) });
      const items = list(into);
      for (const r of runs) {
        const li = row(items);
        const top = li.createDiv({ cls: "lean-gate-title" });
        top.createSpan({ text: r.id });
        top.createSpan({ text: `Helper: ${r.model}` });
        muted(li, `${kindWord(r.kind)}. Brief: ${r.brief}`);
        muted(li, `${plural(r.files, "file")} read${r.tokens === "" ? "" : `, ${r.tokens} tokens`}. ${r.verdict === "" ? "Waiting for you." : `${statusWord(r.verdict)}${r.why === "" ? "" : `: ${r.why}`}`}`);
      }
    }
  }
};
var InspectorPane = class extends Pane {
  constructor(leaf, plugin) {
    super(leaf, plugin);
    // The note the pane drew for, and the job folder (with its slash) whose files are watched; empty when no job is open.
    this.shown = "";
    this.watched = "";
  }
  get info() {
    return INFO.inspector;
  }
  // Follows the open note, and draws again when a note of the job is saved.
  listen() {
    const { workspace, vault } = this.app;
    const follow = () => {
      if ((workspace.getActiveFile()?.path ?? "") !== this.shown) void this.refresh();
    };
    this.registerEvent(workspace.on("file-open", follow));
    this.registerEvent(workspace.on("active-leaf-change", follow));
    this.registerEvent(
      vault.on("modify", (file) => {
        if (this.watched === "" || !file.path.startsWith(this.watched)) return;
        window.clearTimeout(this.timer);
        this.timer = window.setTimeout(() => void this.refresh(), 600);
      })
    );
  }
  async onClose() {
    window.clearTimeout(this.timer);
    await super.onClose();
  }
  async draw(into) {
    const file = this.app.workspace.getActiveFile();
    const job = file === null ? void 0 : jobOf(file.path);
    this.shown = file?.path ?? "";
    this.watched = job === void 0 ? "" : `${inFolder(job.project, `docs/jobs/${job.name}`)}/`;
    if (file === null || job === void 0) {
      muted(into, "Open a job's CONTEXT.md note to see it here. A job is a folder named by its date inside docs/jobs/.");
      return;
    }
    const dir = inFolder(job.project, `docs/jobs/${job.name}`);
    const [text, check, scan] = await Promise.all([this.app.vault.cachedRead(file), this.plugin.readNote(`${dir}/check.md`), this.plugin.scan()]);
    const c = parseContract(text);
    const line = checkLine(check);
    heading(into, job.name);
    const facts = into.createEl("dl", { cls: "lean-gate-facts" });
    const fact = (name, value) => {
      facts.createEl("dt", { text: name });
      facts.createEl("dd", { text: value });
    };
    fact("State", statusWord(c.status));
    fact("Kind of work", kindWord(c.kind));
    if (c.worker !== "" && !/^<.*>$/.test(c.worker)) fact("Helper noted in the job", c.worker);
    fact("Check", line === "" ? "none yet" : line);
    if (c.why !== "") fact("Last reason given", c.why);
    muted(into, folderName(job.project));
    heading(into, "What the helper may read");
    if (c.inputs.length === 0) muted(into, "The Inputs list names no file, so nothing would be sent.");
    else {
      muted(into, "Only these files are sent. Edit the Inputs list in this note to change what the helper reads.");
      const items = list(into);
      for (const input of c.inputs) {
        const li = row(items);
        const path = inFolder(job.project, input);
        if (this.plugin.hasNote(path)) link(li, input, () => this.plugin.openNote(path));
        else li.createSpan({ text: /^<.*>$/.test(input) ? `${input} (not filled in yet)` : input });
      }
    }
    const key = `run:${inFolder(job.project, job.name)}`;
    const waiting = c.status === "waiting";
    heading(into, "Run it");
    const choose = into.createDiv({ cls: "lean-gate-actions" });
    choose.createEl("label", { text: "Helper", attr: { for: "lean-gate-helper" } });
    const select = choose.createEl("select", { cls: "dropdown", attr: { id: "lean-gate-helper" } });
    select.createEl("option", { text: "The usual order (lean-gate chooses)", value: "" });
    const approved = scan.models.filter((m) => m.approved);
    for (const m of approved) select.createEl("option", { text: modelLabel(m), value: m.id });
    select.value = approved.some((m) => m.id === this.plugin.model) ? this.plugin.model : "";
    select.addEventListener("change", () => {
      this.plugin.model = select.value;
    });
    if (approved.length === 0) muted(into, scan.scanned ? "No helper is approved yet. In a terminal: lean-gate scan approve <helper>." : "lean-gate has not looked for helpers yet. In a terminal: lean-gate scan.");
    const actions = into.createDiv({ cls: "lean-gate-actions" });
    const run2 = button(actions, "Run this job", () => this.plugin.runJob(job.project, job.name), true);
    run2.disabled = waiting || this.plugin.isBusy(key);
    if (waiting) muted(into, "This job is waiting for your answer. Accept, Fix or Redo it before it runs again.");
    if (this.plugin.isBusy(key)) muted(into, "Running now. This can take a few minutes.");
    if (waiting) {
      const judge = into.createDiv({ cls: "lean-gate-actions" });
      button(judge, "Accept", () => this.plugin.judge(job.project, job.name, "accepted"), true);
      button(judge, "Fix", () => this.plugin.judge(job.project, job.name, "fixed"));
      button(judge, "Redo", () => this.plugin.judge(job.project, job.name, "redone"));
    }
  }
};
function modelLabel(m) {
  if (m.trial === "pass") return m.id;
  return `${m.id} (${m.trial === "fail" ? "try-out failed" : "not tried out yet"})`;
}
var ProvidersPane = class extends Pane {
  constructor(leaf, plugin) {
    super(leaf, plugin);
  }
  get info() {
    return INFO.providers;
  }
  async draw(into) {
    const { helpers, result } = await this.plugin.helpers();
    if (helpers.length === 0) {
      into.createEl("p", { text: shown(result) });
      return;
    }
    muted(into, "The helpers lean-gate can send jobs to. lean-gate never signs in for you and never keeps a key: it shows the command to run, or the variable that holds the key.");
    const tools = (await this.plugin.scan()).tools;
    const items = list(into);
    const rows = helpers.map((h) => {
      const li = row(items);
      const top = li.createDiv({ cls: "lean-gate-title" });
      top.createSpan({ text: h.name });
      top.createSpan({ cls: "lean-gate-muted", text: h.source === "built in" ? "built in" : "added by you" });
      muted(li, describeHelper(h));
      const status = muted(li, "Checking...");
      const sign = signInFor(h);
      const how = muted(li, `Sign in: ${sign.text} `);
      const command = sign.command;
      if (command !== void 0) {
        how.createEl("code", { text: command });
        button(how, "Copy", () => copy(command), false, command);
      }
      if (sign.keyEnv !== void 0) {
        muted(li, `${sign.keyEnv} is ${this.plugin.hasKey(sign.keyEnv) ? "set" : "not set (set it in Windows, then restart Obsidian)"}.`);
      }
      return { h, status };
    });
    void mapLimit(rows, 6, async ({ h, status }) => {
      try {
        status.setText(await this.plugin.upText(h, tools));
      } catch (error) {
        status.setText(plain(error));
      }
    });
  }
};
function fixResult(plugin, parent, last) {
  const { command, headline, how } = last.shown;
  const box = parent.createDiv({ cls: "lean-gate-result", attr: { role: how === "done" || how === "yours" ? "status" : "alert" } });
  box.createDiv({ cls: "lean-gate-title", text: last.title });
  box.createDiv({ text: headline });
  if (command !== void 0) {
    const field = box.createEl("textarea", { cls: "lean-gate-command", text: command, attr: { "aria-label": "The command to run in a terminal", rows: Math.min(8, Math.ceil(command.length / 40)) } });
    field.readOnly = true;
  }
  box.createEl("pre", { cls: "lean-gate-output", text: last.text });
  const actions = box.createDiv({ cls: "lean-gate-actions" });
  if (command !== void 0) button(actions, "Copy", () => copy(command), true, "the command");
  button(actions, "Dismiss", () => {
    plugin.fixed = void 0;
    box.remove();
  });
}
var HealthPane = class extends Pane {
  constructor(leaf, plugin) {
    super(leaf, plugin);
  }
  get info() {
    return INFO.health;
  }
  async draw(into) {
    if (this.plugin.fixed !== void 0) fixResult(this.plugin, into, this.plugin.fixed);
    const { report, result } = await this.plugin.health();
    if (report === void 0) {
      into.createEl("p", { text: result.ok ? `lean-gate answered, but not in a form this plugin reads. Is lean-gate up to date? ${clip2(oneLine(shown(result)), 200)}` : shown(result) });
      return;
    }
    if (report.findings.length === 0 && report.skipped === 0) muted(into, "Nothing to fix.");
    if (report.findings.length > 0) {
      muted(into, "What lean-gate found in your Claude folder. A Fix makes a backup first, then says what it did and how to undo it. A Fix that is yours to run shows you the command to run in a terminal.");
      const items = list(into);
      for (const finding of report.findings) {
        const li = row(items);
        li.createDiv({ cls: "lean-gate-title", text: finding.title });
        for (const line of finding.lines) muted(li, line);
        button(li.createDiv({ cls: "lean-gate-actions" }), "Fix", () => this.plugin.fixFinding(finding), false, clip2(finding.title, 80));
      }
      if (report.backups !== "") muted(into, `Backups and zips go to ${report.backups}.`);
    }
    if (report.skipped > 0) muted(into, `${plural(report.skipped, "finding")} left out: lean-gate described ${report.skipped === 1 ? "it" : "them"} in a way this plugin does not read. In a terminal: lean-gate health.`);
  }
};
var PANES = [
  { ...INFO.projects, make: (leaf, plugin) => new ProjectsPane(leaf, plugin) },
  { ...INFO.now, make: (leaf, plugin) => new NowPane(leaf, plugin) },
  { ...INFO.running, make: (leaf, plugin) => new RunningPane(leaf, plugin) },
  { ...INFO.inspector, make: (leaf, plugin) => new InspectorPane(leaf, plugin) },
  { ...INFO.providers, make: (leaf, plugin) => new ProvidersPane(leaf, plugin) },
  { ...INFO.health, make: (leaf, plugin) => new HealthPane(leaf, plugin) }
];

// main.ts
var CLI_MS = 6e4;
var RUN_MS = 30 * 6e4;
var FIX_KEY = "health-fix";
var MAX_SCAN = 2e4;
var MAX_HITS = 200;
var HEAD_BYTES = 64;
var TITLE_BYTES = 2048;
var LeanGatePlugin = class extends import_obsidian2.Plugin {
  constructor() {
    super(...arguments);
    this.options = { ...DEFAULT_SETTINGS };
    // The helper picked in the Inspector for the next run; empty is the usual order.
    this.model = "";
    this.busy = /* @__PURE__ */ new Set();
    this.listeners = /* @__PURE__ */ new Set();
  }
  async onload() {
    this.options = readSettings(await this.loadData());
    for (const pane of PANES) {
      this.registerView(pane.type, (leaf) => pane.make(leaf, this));
      this.addCommand({ id: `open-${pane.id}`, name: `Open ${pane.name}`, callback: () => void this.reveal(pane.type) });
    }
    this.addCommand({ id: "run-this-job", name: "Run this job", callback: () => void this.runOpenJob() });
    this.addRibbonIcon("inbox", "lean-gate: what waits on you", () => void this.reveal(NOW));
    this.addSettingTab(new LeanGateSettings(this.app, this));
  }
  // Saved at every keystroke of a path; the open panes draw again once typing has stopped, not for every letter.
  async saveSettings() {
    await this.saveData(this.options);
    window.clearTimeout(this.later);
    this.later = window.setTimeout(() => this.changed(), 800);
  }
  onunload() {
    window.clearTimeout(this.later);
  }
  // ---- Where things are
  adapter() {
    const a = this.app.vault.adapter;
    return a instanceof import_obsidian2.FileSystemAdapter ? a : void 0;
  }
  // A folder of the vault as a full path ('' is the vault itself).
  abs(project) {
    const base = this.adapter()?.getBasePath() ?? "";
    return slash(project === "" ? base : `${base}/${project}`);
  }
  where() {
    return resolveWhere(this.options, { platform: process.platform, env: process.env, home: (0, import_os.homedir)(), isFile });
  }
  // Why the panes cannot work yet, in a sentence, or nothing.
  problem() {
    if (this.adapter() === void 0) return "lean-gate needs a vault that is a folder on this computer.";
    const w = this.where();
    return "problem" in w ? w.problem : void 0;
  }
  // Runs the lean-gate command in a folder of the vault.
  async cli(args, project, timeoutMs = CLI_MS) {
    const w = this.where();
    if ("problem" in w) return { ok: false, out: "", err: "", problem: w.problem };
    return run(launchFor(w.where, args), this.abs(project), timeoutMs);
  }
  // ---- What the vault holds
  async excludedFiles() {
    try {
      const raw = JSON.parse(await this.app.vault.adapter.read(`${this.app.vault.configDir}/app.json`));
      const list2 = typeof raw === "object" && raw !== null ? raw.userIgnoreFilters : void 0;
      return Array.isArray(list2) ? list2.filter((x) => typeof x === "string") : [];
    } catch {
      return [];
    }
  }
  async index() {
    return indexVault(this.app.vault.getMarkdownFiles().map((f) => f.path), filterMatchers(await this.excludedFiles()));
  }
  // The Projects pane's folders: every registered project inside the vault (`lean-gate project list`) and every folder with an
  // AGENTS.md. An older lean-gate without that command gives the AGENTS.md folders only.
  async projects() {
    const matchers = filterMatchers(await this.excludedFiles());
    const { projects } = indexVault(this.app.vault.getMarkdownFiles().map((f) => f.path), matchers);
    const r = await this.cli(LIST_PROJECTS, "");
    const folders = this.app.vault.getAllLoadedFiles().flatMap((f) => f instanceof import_obsidian2.TFolder ? [f.path] : []);
    const listed = r.ok ? vaultProjects(r.out, this.abs(""), folders) : void 0;
    return listed === void 0 ? projects : byLower(/* @__PURE__ */ new Set([...projects, ...listed.filter((p) => !isExcluded(`${p}/`, matchers))]));
  }
  // The notes whose first line says the owner still has to fill them in (D45). Only the first bytes of each note are read: 64 to
  // see the mark, and 2 KB more of each note that has it, for its title.
  async placeholders() {
    const adapter = this.adapter();
    if (adapter === void 0) return { items: [], scanned: 0, capped: false };
    const matchers = filterMatchers(await this.excludedFiles());
    const all = this.app.vault.getMarkdownFiles().filter((f) => !isExcluded(f.path, matchers) && !f.path.split("/").includes("_templates"));
    const files = all.slice(0, MAX_SCAN);
    const found = await mapLimit(files, 32, async (f) => {
      try {
        return isPlaceholder(await readHead(adapter.getFullPath(f.path), HEAD_BYTES)) ? f.path : "";
      } catch {
        return "";
      }
    });
    const items = await mapLimit(found.filter((p) => p !== "").sort().slice(0, MAX_HITS), 8, async (path) => {
      try {
        return { path, title: placeholderTitle(path, await readHead(adapter.getFullPath(path), TITLE_BYTES)) };
      } catch {
        return { path, title: placeholderTitle(path, "") };
      }
    });
    return { items, scanned: files.length, capped: all.length > files.length };
  }
  async readNote(path) {
    const f = this.app.vault.getAbstractFileByPath(path);
    return f instanceof import_obsidian2.TFile ? this.app.vault.cachedRead(f) : void 0;
  }
  hasNote(path) {
    return this.app.vault.getAbstractFileByPath(path) instanceof import_obsidian2.TFile;
  }
  async openNote(path) {
    const f = this.app.vault.getAbstractFileByPath(path);
    if (f instanceof import_obsidian2.TFile) await this.app.workspace.getLeaf(false).openFile(f);
    else new import_obsidian2.Notice(`${path} is not in this vault.`);
  }
  // ---- What lean-gate says
  // The jobs of every project that has some, one command per project, four at a time.
  // shortcut: a project folder inside a bigger git repository is asked in the folder, but lean-gate looks for docs/jobs/ at the
  // repository's top, so the answer may be that repository's jobs; upgrade when a project card says where its jobs are (P6).
  async jobs() {
    const { jobProjects } = await this.index();
    const lists = await mapLimit(jobProjects, 4, async (project) => ({ project, r: await this.cli(LIST_JOBS, project) }));
    const items = [];
    const problems = [];
    for (const { project, r } of lists) {
      if (r.ok) items.push(...parseJobList(r.out).map((row2) => ({ project, row: row2 })));
      else problems.push(`${project === "" ? "this vault" : project}: ${clip2(oneLine(shown(r)), 200)}`);
    }
    return { items, problems };
  }
  // The recent delegated runs on the board of every project that has one.
  async runs() {
    const { boardProjects } = await this.index();
    const boards = await mapLimit(boardProjects, 4, async (project) => ({ project, runs: parseBoardExport((await this.cli(LIST_RUNS, project)).out) }));
    return boards.filter((b) => b.runs.length > 0);
  }
  async scan() {
    return parseScanStatus((await this.cli(LIST_MODELS, "")).out);
  }
  // What Health found, from `health --json` run in the vault. The report is empty-handed when the command did not answer in that form.
  async health() {
    const result = await this.cli(LIST_HEALTH, "");
    return { report: result.ok ? parseHealth(result.out) : void 0, result };
  }
  async helpers() {
    const result = await this.cli(LIST_HELPERS, "");
    return { helpers: parseRunnerList(result.out), result };
  }
  // Whether a helper is up, in words. A server is asked only on this PC.
  async upText(h, tools) {
    const how = probeFor(h);
    if ("skip" in how) return how.skip;
    if ("url" in how) return await probe(how.url, 2500) === void 0 ? "Not running" : "Running";
    if ("own" in how) {
      const t = tools.find((x) => x.name === how.own);
      return t === void 0 ? "Not found by the last scan" : `Installed${t.version === "" ? "" : ` (version ${t.version})`}`;
    }
    return onPath(how.program, process.env, process.platform, isFile) === void 0 ? "Not installed" : "Installed";
  }
  // Whether an environment variable holds something. Its value is never read out.
  hasKey(name) {
    if (!/^[A-Z_][A-Z0-9_]{0,60}$/.test(name)) return false;
    const value = process.env[name];
    return typeof value === "string" && value !== "";
  }
  // ---- What the owner presses
  isBusy(key) {
    return this.busy.has(key);
  }
  // One job is judged or run at a time: a second press while the first is working does nothing.
  async working(key, label, work) {
    if (this.busy.has(key)) {
      new import_obsidian2.Notice(`${label} is already being worked on.`);
      return;
    }
    this.busy.add(key);
    try {
      await work();
    } catch (error) {
      new import_obsidian2.Notice(error instanceof Error ? error.message : "Something went wrong.");
    } finally {
      this.busy.delete(key);
      this.changed();
    }
  }
  // Accept, Fix or Redo. Fix and Redo ask why first, since the reason becomes a lesson.
  async judge(project, name, word) {
    let why = "";
    if (word !== "accepted") {
      const asked = await askWhy(this.app, word === "fixed" ? `Fix: what did you change in ${name}?` : `Redo: what should be done differently in ${name}?`);
      if (asked === void 0) return;
      why = asked;
    }
    await this.working(`judge:${inFolder(project, name)}`, name, async () => {
      const r = await this.cli(verdictArgs(name, word, why), project);
      new import_obsidian2.Notice(shown(r), 8e3);
    });
  }
  async runJob(project, name) {
    await this.working(`run:${inFolder(project, name)}`, name, async () => {
      const args = runArgs(name, this.model);
      new import_obsidian2.Notice(`Running ${name} with ${this.model === "" ? "the usual order of helpers" : this.model}. This can take a few minutes.`);
      const r = await this.cli(args, project, RUN_MS);
      new import_obsidian2.Notice(shown(r), 12e3);
    });
  }
  // The Fix button of the Health pane. A window says what the Fix will do and that a backup is made first; on yes `health fix <id>` runs
  // once and its answer is kept for the pane. An exit 3 means the Fix is the owner's (or needs a choice): lean-gate printed the
  // command, the pane shows it to copy, and nothing here runs it or tries again.
  async fixFinding(finding) {
    if (this.isBusy(FIX_KEY)) {
      new import_obsidian2.Notice("A Fix is already being worked on.");
      return;
    }
    if (!await askFix(this.app, finding)) return;
    await this.working(FIX_KEY, "A Fix", async () => {
      this.fixed = void 0;
      const r = await this.cli(healthFixArgs(finding.id), "", RUN_MS);
      this.fixed = { title: finding.title, shown: fixShown(r), text: shown(r) };
    });
  }
  // The command "Run this job": the job whose CONTEXT.md is open.
  async runOpenJob() {
    const file = this.app.workspace.getActiveFile();
    const job = file === null ? void 0 : jobOf(file.path);
    if (job === void 0) {
      new import_obsidian2.Notice("Open a job's CONTEXT.md note first. A job is a folder named by its date inside docs/jobs/.");
      return;
    }
    await this.runJob(job.project, job.name);
  }
  // ---- The panes
  async reveal(type) {
    const { workspace } = this.app;
    const leaf = workspace.getLeavesOfType(type)[0] ?? workspace.getRightLeaf(false) ?? workspace.getLeaf(true);
    if (leaf.view.getViewType() !== type) await leaf.setViewState({ type, active: true });
    await workspace.revealLeaf(leaf);
  }
  // Every open pane draws again when something changed.
  onChange(listener) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
  changed() {
    for (const listener of this.listeners) listener();
  }
};
var LeanGateSettings = class extends import_obsidian2.PluginSettingTab {
  constructor(app, plugin) {
    super(app, plugin);
    this.plugin = plugin;
  }
  display() {
    const { containerEl } = this;
    containerEl.empty();
    new import_obsidian2.Setting(containerEl).setName("Where lean-gate is").setDesc("The lean-gate file, bin/lean-gate, inside the lean-gate folder. Leave this empty to use the copy Claude Code keeps in your .claude folder.").addText(
      (text) => text.setPlaceholder("E:/tools/lean-gate/bin/lean-gate").setValue(this.plugin.options.leanGate).onChange(async (value) => {
        this.plugin.options.leanGate = value.trim();
        await this.plugin.saveSettings();
      })
    );
    new import_obsidian2.Setting(containerEl).setName("Git Bash").setDesc("The bash.exe that runs lean-gate on Windows. Leave this empty to look for Git for Windows in its usual places.").addText(
      (text) => text.setPlaceholder("C:/Program Files/Git/bin/bash.exe").setValue(this.plugin.options.bash).onChange(async (value) => {
        this.plugin.options.bash = value.trim();
        await this.plugin.saveSettings();
      })
    );
    const answer = containerEl.createDiv({ cls: "lean-gate-note", attr: { role: "status", "aria-live": "polite" } });
    new import_obsidian2.Setting(containerEl).setName("Check").setDesc("Asks lean-gate which helpers it knows. Nothing is changed.").addButton(
      (button2) => button2.setButtonText("Check now").onClick(async () => {
        const found = this.plugin.problem();
        if (found !== void 0) {
          answer.setText(found);
          return;
        }
        const { helpers, result } = await this.plugin.helpers();
        answer.setText(helpers.length > 0 ? `lean-gate answered: it knows ${helpers.length} helpers.` : shown(result));
      })
    );
    containerEl.createEl("p", { cls: "lean-gate-muted", text: "lean-gate keeps no key and no password in the vault. Where a helper needs one, the Providers pane names the environment variable or the sign-in command." });
  }
};
