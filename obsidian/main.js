/* Built from main.ts by esbuild: run npm run build in obsidian/. Do not edit by hand. */
"use strict";
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __typeError = (msg) => {
  throw TypeError(msg);
};
var __defNormalProp = (obj, key, value) => key in obj ? __defProp(obj, key, { enumerable: true, configurable: true, writable: true, value }) : obj[key] = value;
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
var __publicField = (obj, key, value) => __defNormalProp(obj, typeof key !== "symbol" ? key + "" : key, value);
var __accessCheck = (obj, member, msg) => member.has(obj) || __typeError("Cannot " + msg);
var __privateGet = (obj, member, getter) => (__accessCheck(obj, member, "read from private field"), getter ? getter.call(obj) : member.get(obj));
var __privateAdd = (obj, member, value) => member.has(obj) ? __typeError("Cannot add the same private member more than once") : member instanceof WeakSet ? member.add(obj) : member.set(obj, value);
var __privateSet = (obj, member, value, setter) => (__accessCheck(obj, member, "write to private field"), setter ? setter.call(obj, value) : member.set(obj, value), value);
var __privateMethod = (obj, member, method) => (__accessCheck(obj, member, "access private method"), method);

// main.ts
var main_exports = {};
__export(main_exports, {
  default: () => LeanGatePlugin
});
module.exports = __toCommonJS(main_exports);
var import_obsidian5 = require("obsidian");
var import_os3 = require("os");

// agents.ts
var PRESETS = [
  { id: "claude-code", name: "Claude Code", command: "claude-agent-acp", args: [], keyVars: ["ANTHROPIC_API_KEY"], enabled: true, pools: ["account", "api"] },
  { id: "opencode", name: "OpenCode", command: "opencode", args: ["acp"], keyVars: [], enabled: true, pools: ["account"] },
  { id: "codex", name: "Codex", command: "codex-acp", args: [], keyVars: ["OPENAI_API_KEY", "CODEX_API_KEY"], enabled: false, pools: ["account", "api"] },
  { id: "gemini", name: "Gemini", command: "gemini", args: ["--experimental-acp"], keyVars: ["GEMINI_API_KEY", "GOOGLE_API_KEY"], enabled: false, pools: ["account", "api"] },
  { id: "mistral-vibe", name: "Mistral Vibe", command: "vibe-acp", args: [], keyVars: ["MISTRAL_API_KEY"], enabled: false, pools: ["account", "api"] },
  { id: "kiro", name: "Kiro", command: "kiro-cli", args: ["acp"], keyVars: [], enabled: false, pools: ["account"] },
  { id: "hermes", name: "Hermes", command: "hermes", args: ["acp"], keyVars: [], enabled: false, pools: ["account"] },
  { id: "pi", name: "Pi", command: "pi-acp", args: [], keyVars: [], enabled: false, pools: ["account"] },
  { id: "grok", name: "Grok", command: "grok", args: ["agent", "stdio"], keyVars: ["XAI_API_KEY"], enabled: false, pools: ["account", "api"] }
];
var ALWAYS_STRIP = ["ANTHROPIC_AUTH_TOKEN"];
var PROVIDER_KEYS = [
  "ANTHROPIC_API_KEY",
  "ANTHROPIC_AUTH_TOKEN",
  "OPENAI_API_KEY",
  "CODEX_API_KEY",
  "GEMINI_API_KEY",
  "GOOGLE_API_KEY",
  "MISTRAL_API_KEY",
  "XAI_API_KEY",
  "OPENROUTER_API_KEY",
  "DEEPSEEK_API_KEY",
  "GROQ_API_KEY"
];
var accountStrip = (agents) => [.../* @__PURE__ */ new Set([...PROVIDER_KEYS, ...[...PRESETS, ...agents].flatMap((a) => a.keyVars)])];
function copyAgent(raw) {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return void 0;
  const o = raw;
  const id = typeof o.id === "string" && o.id.trim() !== "" ? o.id : void 0;
  if (id === void 0) return void 0;
  const command = typeof o.command === "string" && o.command.trim() !== "" ? o.command : void 0;
  if (command === void 0) return void 0;
  const args = [];
  const rawArgs = o.args;
  if (rawArgs !== void 0) {
    if (!Array.isArray(rawArgs)) return void 0;
    for (const item of rawArgs) {
      if (typeof item !== "string") return void 0;
      args.push(item);
    }
  }
  const preset = PRESETS.find((p) => p.id === id);
  const name = typeof o.displayName === "string" && o.displayName.trim() !== "" ? o.displayName : id;
  const keyVars = preset === void 0 ? [] : preset.keyVars.slice();
  const pools = preset === void 0 ? ["account"] : preset.pools.slice();
  return { id, name, command, args, keyVars, enabled: typeof o.enabled === "boolean" ? o.enabled : true, pools };
}
function importAgentClient(data) {
  if (typeof data !== "object" || data === null || Array.isArray(data)) return [];
  const o = data;
  const out = [];
  const preset = o.presetAgents;
  if (typeof preset === "object" && preset !== null && !Array.isArray(preset)) {
    for (const raw of Object.values(preset)) {
      const agent = copyAgent(raw);
      if (agent !== void 0) out.push(agent);
    }
  }
  const custom = o.customAgents;
  if (Array.isArray(custom)) {
    for (const raw of custom) {
      const agent = copyAgent(raw);
      if (agent !== void 0) out.push(agent);
    }
  }
  return out;
}
function envFor(base, agent, pool, apiKey, claudeExe, platform = process.platform, known = []) {
  const win = platform === "win32";
  const env = {};
  for (const [name, value] of Object.entries(base)) {
    if (value !== void 0) env[name] = value;
  }
  const drop = (name) => {
    if (!win) {
      delete env[name];
      return;
    }
    const lower = name.toLowerCase();
    for (const key of Object.keys(env)) {
      if (key.toLowerCase() === lower) delete env[key];
    }
  };
  const put = (name, value) => {
    if (win) {
      const lower = name.toLowerCase();
      for (const key of Object.keys(env)) {
        if (key.toLowerCase() === lower && key !== name) delete env[key];
      }
    }
    env[name] = value;
  };
  const claude = agent.id === "claude-code";
  if (pool === "account") {
    for (const name of accountStrip([...known, agent])) drop(name);
  } else {
    const target = agent.keyVars[0];
    if (apiKey === void 0 || apiKey.trim() === "" || target === void 0) throw new Error(`no API key for ${agent.name}`);
    for (const name of accountStrip([...known, agent])) drop(name);
    for (const name of ALWAYS_STRIP) drop(name);
    put(target, apiKey);
  }
  if (claude && claudeExe !== void 0 && claudeExe !== "") put("CLAUDE_CODE_EXECUTABLE", claudeExe);
  return env;
}
function keysInEnv(base, agents, platform = process.platform) {
  const lower = platform === "win32" ? new Map(Object.entries(base).map(([k, v]) => [k.toLowerCase(), v])) : void 0;
  const names = /* @__PURE__ */ new Set();
  for (const name of accountStrip(agents)) {
    const value = lower === void 0 ? base[name] : lower.get(name.toLowerCase());
    if (value !== void 0 && value !== "") names.add(name);
  }
  return [...names];
}

// app-records.ts
var import_promises = require("fs/promises");
var import_path = require("path");

// sessions.ts
var RECENT_MS = 12e4;
var isObject = (v) => typeof v === "object" && v !== null && !Array.isArray(v);
function parseAppRecord(data) {
  if (!isObject(data) || typeof data.cliSessionId !== "string") return void 0;
  const out = { cliSessionId: data.cliSessionId, archived: data.isArchived === true };
  if (typeof data.title === "string") out.title = data.title;
  if (typeof data.cwd === "string") out.cwd = data.cwd;
  if (typeof data.model === "string") out.model = data.model;
  if (typeof data.lastActivityAt === "number" && Number.isFinite(data.lastActivityAt)) out.lastActivity = data.lastActivityAt;
  return out;
}
function mergeSessions(acp, app, own2, live, now) {
  const acpById = /* @__PURE__ */ new Map();
  for (const row2 of acp) {
    const before = acpById.get(row2.id);
    if (before === void 0 || row2.lastActivity > before.lastActivity) acpById.set(row2.id, row2);
  }
  const appById = /* @__PURE__ */ new Map();
  for (const row2 of app) {
    const before = appById.get(row2.cliSessionId);
    if (before === void 0 || (row2.lastActivity ?? 0) > (before.lastActivity ?? 0)) appById.set(row2.cliSessionId, row2);
  }
  const ownById = /* @__PURE__ */ new Map();
  for (const row2 of own2) {
    const before = ownById.get(row2.id);
    if (before === void 0 || row2.lastActivity > before.lastActivity) ownById.set(row2.id, row2);
  }
  const ids = /* @__PURE__ */ new Set([...acpById.keys(), ...appById.keys(), ...ownById.keys()]);
  const rows = [];
  for (const id of ids) {
    const a = acpById.get(id);
    const p = appById.get(id);
    const o = ownById.get(id);
    const lastActivity = Math.max(a?.lastActivity ?? 0, p?.lastActivity ?? 0, o?.lastActivity ?? 0);
    const appRecent = p?.lastActivity !== void 0 && now - p.lastActivity < RECENT_MS;
    rows.push({
      id,
      agent: a?.agent ?? o?.agent ?? "claude-code",
      title: o?.title || p?.title || a?.title || "",
      cwd: o?.cwd || p?.cwd || a?.cwd || "",
      lastActivity,
      fromApp: p !== void 0 || (a?.fromApp ?? false),
      archived: (o?.archived ?? false) || (p?.archived ?? false) || (a?.archived ?? false),
      live: live.has(id) || (a?.live ?? false),
      recentInApp: appRecent,
      own: o !== void 0
    });
  }
  rows.sort((x, y) => y.lastActivity - x.lastActivity);
  return rows;
}
var two = (n) => n < 10 ? `0${n}` : String(n);
function sessionTitle(now, firstMessage) {
  const prefix = `${two(now.getHours())}:${two(now.getMinutes())} ${two(now.getDate())}-${two(now.getMonth() + 1)}-${now.getFullYear()} `;
  const words2 = firstMessage.replace(/\s+/g, " ").trim().split(" ").filter(Boolean);
  const topic = words2.slice(0, 6).join(" ") || "Chat";
  return `${prefix}${topic.slice(0, Math.max(0, 60 - prefix.length))}`;
}
function folderName(cwd) {
  if (cwd === "") return "this vault";
  return cwd.split(/[\\/]/).filter(Boolean).at(-1) ?? cwd;
}
function relativeTime(ms, now) {
  const diff = now - ms;
  if (diff < 6e4) return "just now";
  const minutes = Math.floor(diff / 6e4);
  if (minutes < 60) return `${minutes} min ago`;
  const date3 = new Date(ms);
  const nowDate = new Date(now);
  const time3 = `${two(date3.getHours())}:${two(date3.getMinutes())}`;
  const sameDay = date3.getFullYear() === nowDate.getFullYear() && date3.getMonth() === nowDate.getMonth() && date3.getDate() === nowDate.getDate();
  if (sameDay) return time3;
  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  const isYesterday = date3.getFullYear() === yesterday.getFullYear() && date3.getMonth() === yesterday.getMonth() && date3.getDate() === yesterday.getDate();
  if (isYesterday) return `yesterday ${time3}`;
  return `${two(date3.getDate())}-${two(date3.getMonth() + 1)}-${date3.getFullYear()} ${time3}`;
}

// app-records.ts
var MAX_FILE = 1024 * 1024;
var localAppData = process.env.LOCALAPPDATA;
var APP_RECORDS_DEFAULT = localAppData ? `${localAppData.replace(/\\+$/, "")}\\Claude-Data\\claude_pzs8sxrjxfjjc\\claude-code-sessions` : "";
async function listDir(path) {
  try {
    return await (0, import_promises.readdir)(path, { withFileTypes: true });
  } catch {
    return [];
  }
}
async function readAppRecords(dir) {
  if (dir === "") return { records: [], skipped: 0 };
  const records = [];
  let skipped = 0;
  for (const account of await listDir(dir)) {
    if (!account.isDirectory()) continue;
    for (const org of await listDir((0, import_path.join)(dir, account.name))) {
      if (!org.isDirectory()) continue;
      const folder = (0, import_path.join)(dir, account.name, org.name);
      for (const file of await listDir(folder)) {
        if (!file.isFile() || !/^local_.*\.json$/.test(file.name)) continue;
        const path = (0, import_path.join)(folder, file.name);
        try {
          const info = await (0, import_promises.stat)(path);
          if (info.size > MAX_FILE) {
            skipped++;
            continue;
          }
          const parsed = parseAppRecord(JSON.parse(await (0, import_promises.readFile)(path, "utf8")));
          if (parsed === void 0) {
            skipped++;
            continue;
          }
          records.push(parsed);
        } catch {
          skipped++;
        }
      }
    }
  }
  return { records, skipped };
}

// chat.ts
var import_child_process2 = require("child_process");
var import_promises3 = require("fs/promises");
var import_os = require("os");
var import_path2 = require("path");
var import_stream2 = require("stream");

// node_modules/@agentclientprotocol/sdk/dist/core/jsonrpc.js
var CANCEL_REQUEST_METHOD = "$/cancel_request";
function treatSessionNotFoundAsSuccess(method, response, success) {
  if (method !== "session/close" && method !== "session/delete") {
    return response;
  }
  return response.catch((error2) => {
    if (error2 instanceof RequestError && error2.code === -32002) {
      return success();
    }
    throw error2;
  });
}
function isRequestMessage(value) {
  return isJsonRpcEnvelope(value) && "id" in value && typeof value["method"] === "string" && isJsonRpcId(value["id"]);
}
function isResponseMessage(value) {
  if (!isJsonRpcEnvelope(value) || "method" in value) {
    return false;
  }
  if (!("id" in value) || !isJsonRpcId(value["id"])) {
    return false;
  }
  const hasResult = Object.hasOwn(value, "result");
  const hasError = Object.hasOwn(value, "error");
  if (hasResult === hasError) {
    return false;
  }
  return !hasError || isErrorResponse(value["error"]);
}
function isNotificationMessage(value) {
  return isJsonRpcEnvelope(value) && !("id" in value) && typeof value["method"] === "string";
}
function isRecord(value) {
  return typeof value === "object" && value !== null;
}
function isJsonRpcEnvelope(value) {
  return isRecord(value) && value["jsonrpc"] === "2.0";
}
function isJsonRpcId(value) {
  return value === null || typeof value === "string" || typeof value === "number" && Number.isFinite(value);
}
function isResponseShapedMessage(value) {
  return isRecord(value) && !("method" in value) && ("id" in value || "result" in value || "error" in value);
}
function cancelRequestId(params) {
  if (!isRecord(params) || !isJsonRpcId(params["requestId"])) {
    return void 0;
  }
  return params["requestId"];
}
function isErrorResponse(value) {
  return isRecord(value) && typeof value["code"] === "number" && Number.isInteger(value["code"]) && typeof value["message"] === "string";
}
var Handled = {
  /**
   * Marks a message as handled.
   */
  yes() {
    return { handled: true };
  },
  /**
   * Leaves a message unhandled so later handlers can process it.
   */
  no(message, retry = false) {
    return { handled: false, message, retry };
  }
};
var taskChannel;
var tasksAwaited = [];
function openTaskChannel() {
  const { port1: receiver, port2: sender } = new MessageChannel();
  const channel = { sender, receiver };
  receiver.onmessage = () => {
    tasksAwaited.shift()?.();
    if (tasksAwaited.length > 0) {
      return;
    }
    if (channel.receiver.unref) {
      channel.receiver.unref();
    } else {
      channel.receiver.close();
      taskChannel = void 0;
    }
  };
  return channel;
}
function nextTask() {
  return new Promise((resolve2) => {
    if (typeof MessageChannel !== "function") {
      if (typeof setImmediate === "function") {
        setImmediate(resolve2);
      } else {
        setTimeout(resolve2, 0);
      }
      return;
    }
    taskChannel ?? (taskChannel = openTaskChannel());
    if (tasksAwaited.push(resolve2) === 1) {
      taskChannel.receiver.ref?.();
    }
    taskChannel.sender.postMessage(void 0);
  });
}
function rejectedPromise(error2) {
  const promise = Promise.reject(error2);
  promise.catch(() => {
  });
  return promise;
}
function errorDetails(error2) {
  if (error2 instanceof Error) {
    return error2.message;
  }
  if (typeof error2 === "object" && error2 != null && "message" in error2 && typeof error2.message === "string") {
    return error2.message;
  }
  return void 0;
}
function isZodError(error2) {
  return typeof error2 === "object" && error2 !== null && "name" in error2 && error2.name === "ZodError" && "issues" in error2 && Array.isArray(error2.issues) && "format" in error2 && typeof error2.format === "function";
}
function describeInvalidMessage(message) {
  if (Array.isArray(message)) {
    return { type: "array" };
  }
  if (isRecord(message)) {
    return { type: "object", keys: Object.keys(message) };
  }
  return { type: message === null ? "null" : typeof message };
}
function errorToResult(error2) {
  if (error2 instanceof RequestError) {
    return error2.toResult();
  }
  if (isZodError(error2)) {
    return RequestError.invalidParams(error2.format()).toResult();
  }
  const details = errorDetails(error2);
  try {
    return RequestError.internalError(details ? JSON.parse(details) : {}).toResult();
  } catch {
    return RequestError.internalError({ details }).toResult();
  }
}
function requestCancelledError(reason) {
  if (reason instanceof RequestError && reason.code === -32800) {
    return reason;
  }
  return RequestError.requestCancelled(reason);
}
function errorToRequestResult(error2, signal) {
  const requestCancelled = abortErrorToRequestCancelled(error2, signal);
  return requestCancelled ? requestCancelled.toResult() : errorToResult(error2);
}
function abortErrorToRequestCancelled(error2, signal) {
  if (!signal.aborted || !isAbortError(error2)) {
    return void 0;
  }
  return requestCancelledError(signal.reason);
}
function isAbortError(error2) {
  if (typeof error2 !== "object" || error2 === null) {
    return false;
  }
  const maybeAbortError = error2;
  return maybeAbortError.name === "AbortError" || maybeAbortError.code === "ABORT_ERR";
}
var RequestResponder = class {
  constructor(id, sendResult, signal = new AbortController().signal, finishRequest) {
    __publicField(this, "id");
    __publicField(this, "sendResult");
    __publicField(this, "signal");
    __publicField(this, "finishRequest");
    __publicField(this, "didRespond", false);
    this.id = id;
    this.sendResult = sendResult;
    this.signal = signal;
    this.finishRequest = finishRequest;
  }
  /**
   * Whether this request has already received a response.
   */
  get responded() {
    return this.didRespond;
  }
  /**
   * Sends a successful JSON-RPC response.
   */
  respond(response) {
    return this.respondWithResult({ result: response ?? null });
  }
  /**
   * Sends an error JSON-RPC response.
   */
  respondWithError(error2) {
    const errorResponse = error2 instanceof RequestError ? error2.toErrorResponse() : error2;
    return this.respondWithResult({ error: errorResponse });
  }
  /**
   * Sends a complete JSON-RPC result payload.
   */
  respondWithResult(result) {
    if (this.didRespond) {
      return rejectedPromise(new Error("JSON-RPC request already responded"));
    }
    this.didRespond = true;
    return this.sendResult(result).finally(() => {
      this.finishRequest?.();
    });
  }
};
var nullIdResponders = /* @__PURE__ */ new WeakSet();
var HandlerRegistration = class {
  constructor(disposeHandler) {
    __publicField(this, "disposeHandler");
    __publicField(this, "active", true);
    this.disposeHandler = disposeHandler;
  }
  /**
   * Unregisters the associated handler.
   */
  dispose() {
    if (!this.active) {
      return;
    }
    this.active = false;
    this.disposeHandler();
  }
  /**
   * Supports explicit resource management with `using`.
   */
  [Symbol.dispose]() {
    this.dispose();
  }
  /**
   * Returns this registration for call sites that intentionally keep it active.
   */
  runIndefinitely() {
    return this;
  }
};
var ConnectionContext = class {
  constructor(connection) {
    __publicField(this, "connection");
    this.connection = connection;
  }
  /**
   * Sends a request over the connection.
   */
  sendRequest(method, params, mapResponse, options) {
    return this.connection.sendRequest(method, params, mapResponse, options);
  }
  /**
   * Sends a notification over the connection.
   */
  sendNotification(method, params) {
    return this.connection.sendNotification(method, params);
  }
  /**
   * Sends a protocol-level request cancellation notification.
   */
  sendCancelRequest(requestId) {
    return this.connection.sendCancelRequest(requestId);
  }
  /**
   * Registers a handler that can be disposed independently.
   */
  addDynamicHandler(handler) {
    return this.connection.addDynamicHandler(handler);
  }
  /**
   * AbortSignal that aborts when the connection closes.
   *
   * Unless `close()` closed the connection, notifications received before it
   * closed can still reach their handlers after the signal aborts.
   */
  get signal() {
    return this.connection.signal;
  }
  /**
   * Promise that resolves when the connection closes.
   *
   * Unless `close()` closed the connection, notifications received before it
   * closed can still reach their handlers after this resolves.
   */
  get closed() {
    return this.connection.closed;
  }
};
var Connection = class {
  constructor(requestHandlerOrStream, notificationHandlerOrHandlers, streamOrOptions, options) {
    __publicField(this, "pendingResponses", /* @__PURE__ */ new Map());
    __publicField(this, "incomingRequests", /* @__PURE__ */ new Map());
    __publicField(this, "nextRequestId", 0);
    __publicField(this, "staticHandlers", []);
    __publicField(this, "dynamicHandlers", /* @__PURE__ */ new Set());
    __publicField(this, "fallbackHandlers", []);
    __publicField(this, "stream");
    __publicField(this, "writeQueue", Promise.resolve());
    __publicField(this, "abortController", new AbortController());
    __publicField(this, "closedPromise");
    __publicField(this, "retryQueue", []);
    __publicField(this, "context", new ConnectionContext(this));
    __publicField(this, "receiveReader");
    // Whether `close()` closed the connection. Otherwise the peer ended its
    // stream, or reading or writing failed, and the notifications received
    // before then are still dispatched: the peer sent them before it went away.
    __publicField(this, "closedLocally", false);
    if (typeof requestHandlerOrStream === "function") {
      const requestHandler = requestHandlerOrStream;
      const notificationHandler = notificationHandlerOrHandlers;
      const stream2 = streamOrOptions;
      this.initialize(stream2, [
        ...options?.handlers ?? [],
        this.legacyHandler(requestHandler, notificationHandler)
      ], options);
      return;
    }
    const stream = requestHandlerOrStream;
    const handlers = notificationHandlerOrHandlers;
    const connectionOptions = streamOrOptions;
    this.initialize(stream, [...connectionOptions?.handlers ?? [], ...handlers], connectionOptions);
  }
  /**
   * Creates a builder for configuring a handler-based connection.
   */
  static builder() {
    return new ConnectionBuilder();
  }
  /**
   * Runs an operation while the connection is open, then closes the connection.
   *
   * If the stream closes before `op` settles, the returned promise rejects with
   * the connection close reason.
   */
  runUntil(op) {
    let opSettled = false;
    const opPromise = Promise.resolve().then(() => op(this.context)).finally(() => {
      opSettled = true;
    });
    const closedPromise = this.closed.then(() => {
      if (opSettled) {
        return new Promise(() => {
        });
      }
      throw this.closedReason();
    });
    return Promise.race([opPromise, closedPromise]).finally(() => {
      opSettled = true;
      this.close();
    });
  }
  /**
   * Adds a handler after the connection has started.
   *
   * Any messages queued with `Handled.no(message, true)` are retried after the
   * handler is added.
   */
  addDynamicHandler(handler) {
    this.dynamicHandlers.add(handler);
    if (this.retryQueue.length > 0) {
      for (const message of this.retryQueue.splice(0)) {
        void this.processIncomingMessage(message).catch((error2) => this.shutdown(error2));
      }
    }
    return new HandlerRegistration(() => {
      this.dynamicHandlers.delete(handler);
    });
  }
  /**
   * AbortSignal that aborts when the connection closes.
   *
   * Unless `close()` closed the connection, notifications received before it
   * closed can still reach their handlers after the signal aborts.
   */
  get signal() {
    return this.abortController.signal;
  }
  /**
   * Promise that resolves when the connection closes.
   *
   * Unless `close()` closed the connection, notifications received before it
   * closed can still reach their handlers after this resolves.
   */
  get closed() {
    return this.closedPromise;
  }
  /** @internal */
  getContext() {
    return this.context;
  }
  /**
   * Sends a JSON-RPC request.
   *
   * `mapResponse` can convert the raw result before the returned promise
   * resolves.
   */
  sendRequest(method, params, mapResponse, options = {}) {
    if (this.abortController.signal.aborted) {
      return rejectedPromise(this.closedReason());
    }
    const request = this.prepareRequest(method, params, mapResponse, options);
    const requestSent = this.sendMessage(request.message);
    void requestSent.catch(() => {
    });
    if (options.cancellationSignal?.aborted) {
      request.cancel();
    }
    return request.response;
  }
  /**
   * Sends a protocol-level request cancellation notification.
   */
  sendCancelRequest(requestId) {
    return this.sendNotification(CANCEL_REQUEST_METHOD, { requestId });
  }
  /**
   * Sends a JSON-RPC notification.
   */
  sendNotification(method, params) {
    if (this.abortController.signal.aborted) {
      return rejectedPromise(this.closedReason());
    }
    return this.sendMessage({ jsonrpc: "2.0", method, params });
  }
  prepareRequest(method, params, mapResponse, options = {}) {
    const id = this.nextRequestId++;
    let cancel = () => {
    };
    const response = new Promise((resolve2, reject) => {
      const pendingResponse = {
        resolve: (value) => {
          try {
            resolve2(mapResponse ? mapResponse(value) : value);
          } catch (error2) {
            reject(error2);
          }
        },
        reject
      };
      cancel = () => {
        if (pendingResponse.cancellationSent) {
          return;
        }
        pendingResponse.cancellationSent = true;
        pendingResponse.cleanup?.();
        void this.sendCancelRequest(id).catch(() => {
        });
        if (options.stopWaitingOnCancel) {
          pendingResponse.abandoned = true;
          reject(requestCancelledError(options.cancellationSignal?.reason));
        }
      };
      options.cancellationSignal?.addEventListener("abort", cancel, {
        once: true
      });
      pendingResponse.cleanup = () => {
        options.cancellationSignal?.removeEventListener("abort", cancel);
      };
      this.pendingResponses.set(id, pendingResponse);
    });
    response.catch(() => {
    });
    return {
      message: { jsonrpc: "2.0", id, method, params },
      response,
      cancel: () => cancel()
    };
  }
  /**
   * Closes the connection and rejects pending requests. Messages received but
   * not yet dispatched are dropped. Does nothing once the connection is closed.
   */
  close(error2) {
    if (this.abortController.signal.aborted) {
      return;
    }
    this.closedLocally = true;
    this.shutdown(error2);
  }
  /**
   * Closes the connection because its peer closed, as when the peer ends its
   * stream: notifications already received are still dispatched.
   *
   * @internal
   */
  closeFromPeer(error2) {
    this.shutdown(error2);
  }
  shutdown(error2) {
    if (this.abortController.signal.aborted) {
      return;
    }
    const closeError = error2 ?? new Error("ACP connection closed");
    this.abortController.abort(closeError);
    for (const pendingResponse of this.pendingResponses.values()) {
      pendingResponse.cleanup?.();
      pendingResponse.reject(closeError);
    }
    this.pendingResponses.clear();
    for (const controller of this.incomingRequests.values()) {
      controller.abort(closeError);
    }
    this.incomingRequests.clear();
    void this.receiveReader?.cancel(closeError).catch(() => {
    });
  }
  initialize(stream, handlers, options) {
    this.stream = stream;
    this.staticHandlers = handlers;
    this.fallbackHandlers = [...options?.fallbackHandlers ?? []];
    this.closedPromise = new Promise((resolve2) => {
      this.abortController.signal.addEventListener("abort", () => resolve2());
    });
    void nextTask();
    void this.receive();
  }
  legacyHandler(requestHandler, notificationHandler) {
    return {
      handleMessage: async (message, cx) => {
        if (message.kind === "request") {
          const result = await requestHandler(message.method, message.params, cx);
          await message.responder.respond(result);
        } else {
          await notificationHandler(message.method, message.params, cx);
        }
        return Handled.yes();
      }
    };
  }
  async receive() {
    let closeError = void 0;
    try {
      const reader = this.stream.readable.getReader();
      this.receiveReader = reader;
      try {
        while (!this.abortController.signal.aborted) {
          const { value: message, done } = await reader.read();
          if (this.abortController.signal.aborted) {
            break;
          }
          if (done) {
            break;
          }
          this.receiveUnvalidatedMessage(message);
          await nextTask();
        }
      } finally {
        if (this.receiveReader === reader) {
          this.receiveReader = void 0;
        }
        reader.releaseLock();
      }
    } catch (error2) {
      closeError = error2;
    } finally {
      this.shutdown(closeError);
    }
  }
  receiveUnvalidatedMessage(message) {
    if (Array.isArray(message)) {
      void this.sendMessage(protocolErrorResponse(RequestError.invalidRequest(void 0, "JSON-RPC batches are not supported"))).catch(() => {
      });
      return;
    }
    if (!isRequestMessage(message) && !isNotificationMessage(message) && !isResponseShapedMessage(message)) {
      void this.sendMessage(protocolErrorResponse(RequestError.invalidRequest(message))).catch(() => {
      });
      return;
    }
    this.receiveMessage(message);
  }
  receiveMessage(message) {
    if (this.abortController.signal.aborted) {
      return Promise.resolve();
    }
    if (!isRecord(message)) {
      console.error("Invalid message", describeInvalidMessage(message));
      return Promise.resolve();
    }
    if ("method" in message) {
      if (!("id" in message)) {
        this.handleProtocolNotification(message);
      }
      return this.processIncomingMessage(this.toIncomingMessage(message)).catch((error2) => this.shutdown(error2));
    } else if ("id" in message) {
      this.handleResponse(message);
    } else {
      console.error("Invalid message", describeInvalidMessage(message));
    }
    return Promise.resolve();
  }
  // Once the connection is closed, a request can no longer be answered, so
  // only notifications are still dispatched, unless `close()` closed it.
  dispatchStopped(message) {
    return this.abortController.signal.aborted && (this.closedLocally || message.kind === "request");
  }
  async processIncomingMessage(message) {
    if (this.dispatchStopped(message)) {
      return;
    }
    let current = message;
    let retry = false;
    try {
      for (const handler of [
        ...this.staticHandlers,
        ...this.dynamicHandlers.values(),
        ...this.fallbackHandlers
      ]) {
        if (this.dispatchStopped(current)) {
          return;
        }
        const result = await handler.handleMessage(current, this.context) ?? {
          handled: true
        };
        if (result.handled) {
          return;
        }
        current = result.message ?? current;
        retry = retry || Boolean(result.retry);
      }
      if (retry) {
        this.retryQueue.push(current);
      } else if (current.kind === "request") {
        await current.responder.respondWithError(RequestError.methodNotFound(current.method));
      }
    } catch (error2) {
      if (this.dispatchStopped(current)) {
        return;
      }
      if (current.kind === "request" && !current.responder.responded) {
        await current.responder.respondWithResult(errorToRequestResult(error2, current.responder.signal));
      } else {
        const response = errorToResult(error2);
        if ("error" in response) {
          console.error("Error handling notification", {
            method: message.method,
            code: response.error.code,
            message: response.error.message
          });
        }
      }
    }
  }
  toIncomingMessage(message) {
    if ("id" in message) {
      const abortController = new AbortController();
      this.incomingRequests.set(message.id, abortController);
      const finishRequest = () => {
        if (this.incomingRequests.get(message.id) === abortController) {
          this.incomingRequests.delete(message.id);
        }
      };
      const responder = new RequestResponder(message.id, (result) => {
        const response = {
          jsonrpc: "2.0",
          id: nullIdResponders.has(responder) ? null : message.id,
          ...result
        };
        return this.sendMessage(response);
      }, abortController.signal, finishRequest);
      return {
        kind: "request",
        method: message.method,
        params: message.params,
        raw: message,
        signal: abortController.signal,
        responder
      };
    }
    return {
      kind: "notification",
      method: message.method,
      params: message.params,
      raw: message
    };
  }
  handleResponse(response) {
    const pendingResponse = this.pendingResponses.get(response.id);
    if (pendingResponse) {
      this.pendingResponses.delete(response.id);
      pendingResponse.cleanup?.();
      if (pendingResponse.abandoned) {
        return;
      }
      if (!isResponseMessage(response)) {
        pendingResponse.reject(RequestError.invalidRequest(response));
      } else if ("result" in response) {
        pendingResponse.resolve(response.result);
      } else {
        const { code, message, data } = response.error;
        pendingResponse.reject(new RequestError(code, message, data));
      }
    } else {
      console.error("Got response to unknown request", response.id);
    }
  }
  handleProtocolNotification(message) {
    if (message.method !== CANCEL_REQUEST_METHOD) {
      return;
    }
    const requestId = cancelRequestId(message.params);
    if (requestId === void 0) {
      return;
    }
    const controller = this.incomingRequests.get(requestId);
    if (!controller || controller.signal.aborted) {
      return;
    }
    controller.abort(RequestError.requestCancelled({ requestId }));
  }
  closedReason() {
    return this.abortController.signal.reason ?? new Error("ACP connection closed");
  }
  async sendMessage(message) {
    if (this.abortController.signal.aborted) {
      return rejectedPromise(this.closedReason());
    }
    this.writeQueue = this.writeQueue.then(async () => {
      if (this.abortController.signal.aborted) {
        throw this.closedReason();
      }
      const writer = this.stream.writable.getWriter();
      try {
        await writer.write(message);
      } finally {
        writer.releaseLock();
      }
    }).catch((error2) => {
      this.shutdown(error2);
      throw error2;
    });
    return this.writeQueue;
  }
};
var ConnectionBuilder = class {
  constructor() {
    __publicField(this, "handlers", []);
    __publicField(this, "fallbackHandlers", []);
    __publicField(this, "connectionName");
  }
  /**
   * Sets a diagnostic name used by handlers created from this builder.
   */
  name(name) {
    this.connectionName = name;
    return this;
  }
  /**
   * Adds a raw JSON-RPC handler to the handler chain.
   */
  withHandler(handler) {
    this.handlers.push(handler);
    return this;
  }
  /**
   * Adds a fallback after static and dynamic handlers. Each connection snapshots
   * this registration alongside the builder's other handlers.
   */
  withFallbackHandler(handler) {
    this.fallbackHandlers.push(handler);
    return this;
  }
  /**
   * Adds a handler that can inspect every incoming request or notification.
   *
   * Observer callbacks that return void pass the message through to later
   * handlers. Return `Handled.yes()` to stop dispatch explicitly.
   */
  onReceiveMessage(handler) {
    return this.withHandler({
      handleMessage: async (message, cx) => await handler(message, cx) ?? Handled.no(message),
      describe: () => this.connectionName ?? "onReceiveMessage"
    });
  }
  /**
   * Adds a typed request handler for one method.
   */
  onReceiveRequest(method, parse2, handler) {
    return this.withHandler({
      handleMessage: async (message, cx) => {
        if (message.kind !== "request" || message.method !== method) {
          return Handled.no(message);
        }
        const request = parse2(message.params);
        return await handler(request, message.responder, cx) ?? Handled.yes();
      },
      describe: () => `${this.connectionName ?? "request"}:${method}`
    });
  }
  /**
   * Adds a typed notification handler for one method.
   */
  onReceiveNotification(method, parse2, handler) {
    return this.withHandler({
      handleMessage: async (message, cx) => {
        if (message.kind !== "notification" || message.method !== method) {
          return Handled.no(message);
        }
        const notification = parse2(message.params);
        return await handler(notification, cx) ?? Handled.yes();
      },
      describe: () => `${this.connectionName ?? "notification"}:${method}`
    });
  }
  /**
   * Connects the configured handlers to a stream.
   */
  connect(stream, options) {
    return new Connection(stream, this.handlers, {
      ...options,
      fallbackHandlers: [
        ...options?.fallbackHandlers ?? [],
        ...this.fallbackHandlers
      ]
    });
  }
  /**
   * Connects to a stream for the lifetime of `op`, then closes the connection.
   */
  connectWith(stream, op, options) {
    return this.connect(stream, options).runUntil(op);
  }
};
var RequestError = class _RequestError extends Error {
  constructor(code, message, data) {
    super(message);
    __publicField(this, "code");
    /**
     * Additional JSON-RPC error data.
     */
    __publicField(this, "data");
    this.code = code;
    this.name = "RequestError";
    this.data = data;
  }
  /**
   * Invalid JSON was received by the server. An error occurred on the server while parsing the JSON text.
   */
  static parseError(data, additionalMessage) {
    return new _RequestError(-32700, `Parse error${additionalMessage ? `: ${additionalMessage}` : ""}`, data);
  }
  /**
   * The JSON sent is not a valid Request object.
   */
  static invalidRequest(data, additionalMessage) {
    return new _RequestError(-32600, `Invalid request${additionalMessage ? `: ${additionalMessage}` : ""}`, data);
  }
  /**
   * The method does not exist / is not available.
   */
  static methodNotFound(method) {
    return new _RequestError(-32601, `"Method not found": ${method}`, {
      method
    });
  }
  /**
   * Invalid method parameter(s).
   */
  static invalidParams(data, additionalMessage) {
    return new _RequestError(-32602, `Invalid params${additionalMessage ? `: ${additionalMessage}` : ""}`, data);
  }
  /**
   * Internal JSON-RPC error.
   */
  static internalError(data, additionalMessage) {
    return new _RequestError(-32603, `Internal error${additionalMessage ? `: ${additionalMessage}` : ""}`, data);
  }
  /**
   * Execution of the request was aborted.
   */
  static requestCancelled(data, additionalMessage) {
    return new _RequestError(-32800, `Request cancelled${additionalMessage ? `: ${additionalMessage}` : ""}`, data);
  }
  /**
   * Authentication required.
   */
  static authRequired(data, additionalMessage) {
    return new _RequestError(-32e3, `Authentication required${additionalMessage ? `: ${additionalMessage}` : ""}`, data);
  }
  /**
   * A referenced resource, such as a session or file, does not exist.
   *
   * For an unknown or inactive session, prefer
   * {@link RequestError.sessionNotFound}, which sets `data.sessionId` as the
   * protocol expects.
   */
  static resourceNotFound(uri) {
    return new _RequestError(-32002, `Resource not found${uri ? `: ${uri}` : ""}`, uri && { uri });
  }
  /**
   * The session named by a session-scoped request does not exist or is not
   * active on this connection.
   *
   * Produces a `-32002` (Resource not found) error with `data.sessionId` set
   * to the requested session ID.
   */
  static sessionNotFound(sessionId) {
    return new _RequestError(-32002, "Resource not found", {
      sessionId
    });
  }
  /**
   * No supported protocol version is at or below the requested version.
   *
   * Produces a `-32022` error whose data lists the `requested` version and the
   * `supported` versions.
   */
  static unsupportedProtocolVersion(requested, supported) {
    return new _RequestError(-32022, "Unsupported protocol version", {
      requested,
      supported: [...supported]
    });
  }
  /**
   * Converts this error to a JSON-RPC result object.
   */
  toResult() {
    return {
      error: {
        code: this.code,
        message: this.message,
        data: this.data
      }
    };
  }
  /**
   * Converts this error to a JSON-RPC error response payload.
   */
  toErrorResponse() {
    return {
      code: this.code,
      message: this.message,
      data: this.data
    };
  }
};
function protocolErrorResponse(error2) {
  return {
    jsonrpc: "2.0",
    id: null,
    error: error2.toErrorResponse()
  };
}

// node_modules/@agentclientprotocol/sdk/dist/core/stream-limits.js
var DEFAULT_MAX_MESSAGE_BYTES = 32 * 1024 * 1024;
var MessageTooLargeError = class extends Error {
  constructor(maxMessageBytes) {
    super(`Incoming ACP data exceeds the configured ${maxMessageBytes} byte limit`);
    __publicField(this, "maxMessageBytes");
    this.maxMessageBytes = maxMessageBytes;
    this.name = "MessageTooLargeError";
  }
};
function resolveMaxMessageBytes(value) {
  const maxMessageBytes = value ?? DEFAULT_MAX_MESSAGE_BYTES;
  if (!Number.isSafeInteger(maxMessageBytes) || maxMessageBytes <= 0) {
    throw new RangeError("maxMessageBytes must be a positive safe integer");
  }
  return maxMessageBytes;
}
var _buffer, _length, _maxMessageBytes, _MessageBuffer_instances, checkAppend_fn;
var MessageBuffer = class {
  constructor(maxMessageBytes) {
    __privateAdd(this, _MessageBuffer_instances);
    __privateAdd(this, _buffer, new Uint8Array(0));
    __privateAdd(this, _length, 0);
    __privateAdd(this, _maxMessageBytes);
    __privateSet(this, _maxMessageBytes, resolveMaxMessageBytes(maxMessageBytes));
  }
  get byteLength() {
    return __privateGet(this, _length);
  }
  get lastByte() {
    return __privateGet(this, _buffer)[__privateGet(this, _length) - 1];
  }
  append(bytes2) {
    __privateMethod(this, _MessageBuffer_instances, checkAppend_fn).call(this, bytes2.byteLength);
    const length = __privateGet(this, _length) + bytes2.byteLength;
    if (length > __privateGet(this, _buffer).byteLength) {
      const capacity = Math.min(__privateGet(this, _maxMessageBytes), Math.max(length, __privateGet(this, _buffer).byteLength * 2, 1024));
      const buffer = new Uint8Array(capacity);
      buffer.set(__privateGet(this, _buffer).subarray(0, __privateGet(this, _length)));
      __privateSet(this, _buffer, buffer);
    }
    __privateGet(this, _buffer).set(bytes2, __privateGet(this, _length));
    __privateSet(this, _length, length);
  }
  take() {
    const bytes2 = __privateGet(this, _buffer).subarray(0, __privateGet(this, _length));
    this.clear();
    return bytes2;
  }
  clear() {
    __privateSet(this, _buffer, new Uint8Array(0));
    __privateSet(this, _length, 0);
  }
};
_buffer = new WeakMap();
_length = new WeakMap();
_maxMessageBytes = new WeakMap();
_MessageBuffer_instances = new WeakSet();
checkAppend_fn = function(byteLength) {
  if (byteLength > __privateGet(this, _maxMessageBytes) - __privateGet(this, _length)) {
    this.clear();
    throw new MessageTooLargeError(__privateGet(this, _maxMessageBytes));
  }
};

// node_modules/@agentclientprotocol/sdk/dist/core/line-buffer.js
var newline = 10;
var carriageReturn = 13;
var _pending, _maxMessageBytes2, _splitOnCarriageReturn, _afterCarriageReturn, _LineBuffer_instances, takeLine_fn, checkLine_fn;
var LineBuffer = class {
  constructor(maxMessageBytes, { splitOnCarriageReturn = false } = {}) {
    __privateAdd(this, _LineBuffer_instances);
    /** Bytes of the current (incomplete) line, carried across chunks. */
    __privateAdd(this, _pending);
    __privateAdd(this, _maxMessageBytes2);
    __privateAdd(this, _splitOnCarriageReturn);
    /** Whether the last line ended at a CR whose LF may start the next chunk. */
    __privateAdd(this, _afterCarriageReturn, false);
    __privateSet(this, _maxMessageBytes2, resolveMaxMessageBytes(maxMessageBytes));
    __privateSet(this, _pending, new MessageBuffer(Math.min(Number.MAX_SAFE_INTEGER, __privateGet(this, _maxMessageBytes2) + 1)));
    __privateSet(this, _splitOnCarriageReturn, splitOnCarriageReturn);
  }
  /**
   * Consumes a chunk, yielding each complete line without its line ending.
   */
  *push(chunk2) {
    let start = 0;
    if (__privateGet(this, _afterCarriageReturn) && chunk2.byteLength > 0) {
      __privateSet(this, _afterCarriageReturn, false);
      if (chunk2[0] === newline) {
        start = 1;
      }
    }
    let newlineIndex = chunk2.indexOf(newline, start);
    let carriageReturnIndex = __privateGet(this, _splitOnCarriageReturn) ? chunk2.indexOf(carriageReturn, start) : -1;
    while (newlineIndex !== -1 || carriageReturnIndex !== -1) {
      if (carriageReturnIndex === -1 || newlineIndex !== -1 && newlineIndex < carriageReturnIndex) {
        yield __privateMethod(this, _LineBuffer_instances, takeLine_fn).call(this, chunk2.subarray(start, newlineIndex));
        start = newlineIndex + 1;
        newlineIndex = chunk2.indexOf(newline, start);
      } else {
        yield __privateMethod(this, _LineBuffer_instances, takeLine_fn).call(this, chunk2.subarray(start, carriageReturnIndex));
        start = carriageReturnIndex + 1;
        if (start === chunk2.byteLength) {
          __privateSet(this, _afterCarriageReturn, true);
        } else if (chunk2[start] === newline) {
          start++;
          newlineIndex = chunk2.indexOf(newline, start);
        }
        carriageReturnIndex = chunk2.indexOf(carriageReturn, start);
      }
    }
    if (start < chunk2.byteLength) {
      const tail = chunk2.subarray(start);
      __privateMethod(this, _LineBuffer_instances, checkLine_fn).call(this, tail);
      __privateGet(this, _pending).append(tail);
    }
  }
  /**
   * Returns the trailing unterminated line and resets the buffer, or
   * undefined if no bytes are buffered.
   */
  flush() {
    __privateSet(this, _afterCarriageReturn, false);
    if (__privateGet(this, _pending).byteLength === 0) {
      return void 0;
    }
    return stripCarriageReturn(__privateGet(this, _pending).take());
  }
  clear() {
    __privateSet(this, _afterCarriageReturn, false);
    __privateGet(this, _pending).clear();
  }
};
_pending = new WeakMap();
_maxMessageBytes2 = new WeakMap();
_splitOnCarriageReturn = new WeakMap();
_afterCarriageReturn = new WeakMap();
_LineBuffer_instances = new WeakSet();
takeLine_fn = function(tail) {
  __privateMethod(this, _LineBuffer_instances, checkLine_fn).call(this, tail);
  if (__privateGet(this, _pending).byteLength === 0) {
    return stripCarriageReturn(tail);
  }
  __privateGet(this, _pending).append(tail);
  return stripCarriageReturn(__privateGet(this, _pending).take());
};
checkLine_fn = function(tail) {
  const lastByte = tail.byteLength > 0 ? tail[tail.byteLength - 1] : __privateGet(this, _pending).lastByte;
  const byteLength = __privateGet(this, _pending).byteLength + tail.byteLength - (lastByte === carriageReturn ? 1 : 0);
  if (byteLength > __privateGet(this, _maxMessageBytes2)) {
    this.clear();
    throw new MessageTooLargeError(__privateGet(this, _maxMessageBytes2));
  }
};
function stripCarriageReturn(line2) {
  return line2[line2.byteLength - 1] === carriageReturn ? line2.subarray(0, -1) : line2;
}

// node_modules/@agentclientprotocol/sdk/dist/core/stream.js
function failureAfterQueued() {
  let waiting;
  return {
    fail(controller, error2) {
      if (waiting) {
        return;
      }
      if ((controller.desiredSize ?? 1) > 0) {
        controller.error(error2);
      } else {
        waiting = { error: error2 };
      }
    },
    pull(controller) {
      if (waiting) {
        controller.error(waiting.error);
      }
    }
  };
}
function ndJsonStream(output, input, options = {}) {
  const maxMessageBytes = resolveMaxMessageBytes(options.maxMessageBytes);
  const textEncoder = new TextEncoder();
  const textDecoder = new TextDecoder();
  let cancelled = false;
  let inputReader;
  let outputWrite = Promise.resolve();
  const failure2 = failureAfterQueued();
  const writeJson = (message) => {
    const content = JSON.stringify(message) + "\n";
    const write = outputWrite.then(async () => {
      const writer = output.getWriter();
      try {
        await writer.write(textEncoder.encode(content));
      } finally {
        writer.releaseLock();
      }
    });
    outputWrite = write.catch(() => {
    });
    return write;
  };
  const readable = new ReadableStream({
    async start(controller) {
      const lines2 = new LineBuffer(maxMessageBytes);
      const enqueueLine = async (lineBytes) => {
        const trimmedLine = textDecoder.decode(lineBytes).trim();
        if (!trimmedLine) {
          return;
        }
        let message;
        try {
          message = JSON.parse(trimmedLine);
        } catch {
          await writeJson(protocolErrorResponse(RequestError.parseError()));
          return;
        }
        if (Array.isArray(message)) {
          await writeJson(protocolErrorResponse(RequestError.invalidRequest(void 0, "JSON-RPC batches are not supported")));
        } else if (isRecord(message)) {
          controller.enqueue(message);
        } else {
          await writeJson(protocolErrorResponse(RequestError.invalidRequest(message)));
        }
      };
      const reader = input.getReader();
      inputReader = reader;
      try {
        while (true) {
          const { value, done } = await reader.read();
          if (cancelled) {
            return;
          }
          if (done) {
            break;
          }
          if (!value) {
            continue;
          }
          for (const line2 of lines2.push(value)) {
            await enqueueLine(line2);
            if (cancelled) {
              return;
            }
          }
        }
        if (cancelled) {
          return;
        }
        const lastLine = lines2.flush();
        if (lastLine) {
          await enqueueLine(lastLine);
        }
      } catch (err) {
        if (cancelled) {
          return;
        }
        failure2.fail(controller, err);
        void reader.cancel(err).catch(() => {
        });
        return;
      } finally {
        lines2.clear();
        if (inputReader === reader) {
          inputReader = void 0;
        }
        reader.releaseLock();
      }
      if (cancelled) {
        return;
      }
      controller.close();
    },
    pull(controller) {
      failure2.pull(controller);
    },
    cancel(reason) {
      cancelled = true;
      return inputReader?.cancel(reason);
    }
  });
  const writable = new WritableStream({
    write(message) {
      return writeJson(message);
    }
  });
  return { readable, writable };
}

// node_modules/@agentclientprotocol/sdk/dist/v1/unstable/schema/index.js
var AGENT_METHODS = {
  initialize: "initialize",
  authenticate: "authenticate",
  providers_list: "providers/list",
  providers_set: "providers/set",
  providers_disable: "providers/disable",
  session_new: "session/new",
  session_load: "session/load",
  session_set_mode: "session/set_mode",
  session_set_config_option: "session/set_config_option",
  session_prompt: "session/prompt",
  session_cancel: "session/cancel",
  mcp_message: "mcp/message",
  session_list: "session/list",
  session_delete: "session/delete",
  session_fork: "session/fork",
  session_rewind: "session/rewind",
  session_archive: "session/archive",
  session_unarchive: "session/unarchive",
  session_status: "session/status",
  session_options: "session/options",
  session_set_title: "session/set_title",
  session_resume: "session/resume",
  session_close: "session/close",
  logout: "logout",
  auth_status: "auth/status",
  quota_status: "quota/status"
};
var CLIENT_METHODS = {
  session_request_permission: "session/request_permission",
  session_update: "session/update",
  fs_write_text_file: "fs/write_text_file",
  fs_read_text_file: "fs/read_text_file",
  terminal_create: "terminal/create",
  terminal_output: "terminal/output",
  terminal_release: "terminal/release",
  terminal_wait_for_exit: "terminal/wait_for_exit",
  terminal_kill: "terminal/kill",
  mcp_message: "mcp/message",
  elicitation_create: "elicitation/create",
  elicitation_complete: "elicitation/complete",
  auth_status_update: "auth/status_update",
  quota_status_update: "quota/status_update"
};
var PROTOCOL_METHODS = {
  cancel_request: "$/cancel_request"
};
var PROTOCOL_VERSION = 1;

// node_modules/zod/v4/core/util.js
var util_exports = {};
__export(util_exports, {
  BIGINT_FORMAT_RANGES: () => BIGINT_FORMAT_RANGES,
  CONSTANT_CATCH: () => CONSTANT_CATCH,
  Class: () => Class,
  NUMBER_FORMAT_RANGES: () => NUMBER_FORMAT_RANGES,
  aborted: () => aborted,
  allowsEval: () => allowsEval,
  assert: () => assert,
  assertEqual: () => assertEqual,
  assertIs: () => assertIs,
  assertNever: () => assertNever,
  assertNotEqual: () => assertNotEqual,
  assignProp: () => assignProp,
  attachSchema: () => attachSchema,
  base64ToUint8Array: () => base64ToUint8Array,
  base64urlToUint8Array: () => base64urlToUint8Array,
  cached: () => cached,
  captureStackTrace: () => captureStackTrace,
  cleanEnum: () => cleanEnum,
  cleanRegex: () => cleanRegex,
  clone: () => clone,
  cloneDef: () => cloneDef,
  codePointLength: () => codePointLength,
  constantCatch: () => constantCatch,
  createTransparentProxy: () => createTransparentProxy,
  defineLazy: () => defineLazy,
  defineLazyInternal: () => defineLazyInternal,
  derived: () => derived,
  esc: () => esc,
  escapeRegex: () => escapeRegex,
  explicitlyAborted: () => explicitlyAborted,
  extend: () => extend,
  finalizeIssue: () => finalizeIssue,
  floatSafeRemainder: () => floatSafeRemainder,
  getElementAtPath: () => getElementAtPath,
  getEnumValues: () => getEnumValues,
  getLengthableOrigin: () => getLengthableOrigin,
  getParsedType: () => getParsedType,
  getSizableOrigin: () => getSizableOrigin,
  hexToUint8Array: () => hexToUint8Array,
  hide: () => hide,
  installLazyProp: () => installLazyProp,
  isObject: () => isObject2,
  isPlainObject: () => isPlainObject,
  issue: () => issue,
  joinValues: () => joinValues,
  jsonStringifyReplacer: () => jsonStringifyReplacer,
  members: () => members,
  merge: () => merge,
  mergeDefs: () => mergeDefs,
  normalizeParams: () => normalizeParams,
  nullish: () => nullish,
  numKeys: () => numKeys,
  objectClone: () => objectClone,
  omit: () => omit,
  optionalKeys: () => optionalKeys,
  own: () => own,
  parsedType: () => parsedType,
  partial: () => partial,
  pick: () => pick,
  prefixIssues: () => prefixIssues,
  primitiveTypes: () => primitiveTypes,
  promiseAllObject: () => promiseAllObject,
  propertyKeyTypes: () => propertyKeyTypes,
  randomString: () => randomString,
  rawShape: () => rawShape,
  required: () => required,
  safeExtend: () => safeExtend,
  shallowClone: () => shallowClone,
  sizeCaps: () => sizeCaps,
  slugify: () => slugify,
  stringifyPrimitive: () => stringifyPrimitive,
  toZod: () => toZod,
  uint8ArrayToBase64: () => uint8ArrayToBase64,
  uint8ArrayToBase64url: () => uint8ArrayToBase64url,
  uint8ArrayToHex: () => uint8ArrayToHex,
  unwrapMessage: () => unwrapMessage
});
function assertEqual(val) {
  return val;
}
function assertNotEqual(val) {
  return val;
}
function toZod() {
  return (schema) => schema;
}
function assertIs(_arg) {
}
function assertNever(_x) {
  throw new Error("Unexpected value in exhaustive check");
}
function assert(_) {
}
function getEnumValues(entries) {
  const numericValues = Object.values(entries).filter((v) => typeof v === "number");
  const values = Object.entries(entries).filter(([k, _]) => numericValues.indexOf(+k) === -1).map(([_, v]) => v);
  return values;
}
function joinValues(array2, separator = "|") {
  return array2.map((val) => stringifyPrimitive(val)).join(separator);
}
function jsonStringifyReplacer(_, value) {
  if (typeof value === "bigint")
    return value.toString();
  return value;
}
var Cached = class {
  constructor(getter) {
    this._getter = getter;
    this._value = void 0;
  }
  get value() {
    const getter = this._getter;
    if (getter !== void 0) {
      this._value = getter();
      this._getter = void 0;
    }
    return this._value;
  }
};
function cached(getter) {
  return new Cached(getter);
}
function nullish(input) {
  return input === null || input === void 0;
}
function cleanRegex(source) {
  const start = source.startsWith("^") ? 1 : 0;
  const end = source.endsWith("$") ? source.length - 1 : source.length;
  return source.slice(start, end);
}
function floatSafeRemainder(val, step) {
  const ratio = val / step;
  const roundedRatio = Math.round(ratio);
  const tolerance = 4 * Number.EPSILON * Math.max(Math.abs(ratio), 1);
  if (Math.abs(ratio - roundedRatio) < tolerance)
    return 0;
  return ratio - roundedRatio;
}
var EVALUATING = /* @__PURE__ */ Symbol("evaluating");
function defineLazy(object2, key, getter) {
  let value = void 0;
  Object.defineProperty(object2, key, {
    get() {
      if (value === EVALUATING) {
        return void 0;
      }
      if (value === void 0) {
        value = EVALUATING;
        value = getter();
      }
      return value;
    },
    set(v) {
      Object.defineProperty(object2, key, {
        value: v
        // configurable: true,
      });
    },
    configurable: true
  });
}
function objectClone(obj) {
  return Object.create(Object.getPrototypeOf(obj), Object.getOwnPropertyDescriptors(obj));
}
function assignProp(target, prop, value) {
  Object.defineProperty(target, prop, {
    value,
    writable: true,
    enumerable: true,
    configurable: true
  });
}
function rawShape(def) {
  const desc = Object.getOwnPropertyDescriptor(def, "shape");
  return desc?.get ? desc.get.raw : desc?.value;
}
function sourceShape(schema) {
  return rawShape(schema._zod.def) ?? schema._zod.def.shape;
}
function deferProp(target, key, getter) {
  Object.defineProperty(target, key, {
    get() {
      const value = getter();
      assignProp(this, key, value);
      return value;
    },
    enumerable: true,
    configurable: true
  });
}
function putProp(target, key, value) {
  if (key in target)
    assignProp(target, key, value);
  else
    target[key] = value;
}
function mirrorShape(target, source, keys, wrap) {
  const raw = sourceShape(source);
  for (const key of keys) {
    const desc = Object.getOwnPropertyDescriptor(raw, key);
    if (!desc.enumerable)
      continue;
    if (desc.get) {
      deferProp(target, key, () => {
        const value = source._zod.def.shape[key];
        return wrap ? wrap(value, key) : value;
      });
    } else
      putProp(target, key, wrap ? wrap(desc.value, key) : desc.value);
  }
}
function mirrorProps(target, source) {
  for (const key of Reflect.ownKeys(source)) {
    const desc = Object.getOwnPropertyDescriptor(source, key);
    if (!desc.enumerable)
      continue;
    if (desc.get)
      deferProp(target, key, () => source[key]);
    else
      putProp(target, key, desc.value);
  }
}
function mergeDefs(...defs) {
  const mergedDescriptors = {};
  for (const def of defs) {
    const descriptors = Object.getOwnPropertyDescriptors(def);
    Object.assign(mergedDescriptors, descriptors);
  }
  return Object.defineProperties({}, mergedDescriptors);
}
function cloneDef(schema) {
  return mergeDefs(schema._zod.def);
}
function getElementAtPath(obj, path) {
  if (!path)
    return obj;
  return path.reduce((acc, key) => acc?.[key], obj);
}
function promiseAllObject(promisesObj) {
  const keys = Object.keys(promisesObj);
  const promises = keys.map((key) => promisesObj[key]);
  return Promise.all(promises).then((results) => {
    const resolvedObj = {};
    for (let i = 0; i < keys.length; i++) {
      resolvedObj[keys[i]] = results[i];
    }
    return resolvedObj;
  });
}
function randomString(length = 10) {
  const chars = "abcdefghijklmnopqrstuvwxyz";
  let str3 = "";
  for (let i = 0; i < length; i++) {
    str3 += chars[Math.floor(Math.random() * chars.length)];
  }
  return str3;
}
function esc(str3) {
  return JSON.stringify(str3);
}
function slugify(input) {
  return input.toLowerCase().trim().replace(/[^\w\s-]/g, "").replace(/[\s_-]+/g, "-").replace(/^-+|-+$/g, "");
}
var captureStackTrace = "captureStackTrace" in Error ? Error.captureStackTrace : (..._args) => {
};
function isObject2(data) {
  return typeof data === "object" && data !== null && !Array.isArray(data);
}
var allowsEval = /* @__PURE__ */ cached(() => {
  if (globalConfig.jitless) {
    return false;
  }
  if (typeof navigator !== "undefined" && navigator?.userAgent?.includes("Cloudflare")) {
    return false;
  }
  try {
    const F = Function;
    new F("");
    return true;
  } catch (_) {
    return false;
  }
});
function isPlainObject(o) {
  if (isObject2(o) === false)
    return false;
  const ctor = o.constructor;
  if (ctor === void 0)
    return true;
  if (typeof ctor !== "function")
    return true;
  const prot = ctor.prototype;
  if (isObject2(prot) === false)
    return false;
  if (Object.prototype.hasOwnProperty.call(prot, "isPrototypeOf") === false) {
    return false;
  }
  return true;
}
function shallowClone(o) {
  if (isPlainObject(o))
    return { ...o };
  if (Array.isArray(o))
    return [...o];
  if (o instanceof Map)
    return new Map(o);
  if (o instanceof Set)
    return new Set(o);
  return o;
}
function numKeys(data) {
  let keyCount = 0;
  for (const key in data) {
    if (Object.prototype.hasOwnProperty.call(data, key)) {
      keyCount++;
    }
  }
  return keyCount;
}
var getParsedType = (data) => {
  const t = typeof data;
  switch (t) {
    case "undefined":
      return "undefined";
    case "string":
      return "string";
    case "number":
      return Number.isNaN(data) ? "nan" : "number";
    case "boolean":
      return "boolean";
    case "function":
      return "function";
    case "bigint":
      return "bigint";
    case "symbol":
      return "symbol";
    case "object":
      if (Array.isArray(data)) {
        return "array";
      }
      if (data === null) {
        return "null";
      }
      if (data.then && typeof data.then === "function" && data.catch && typeof data.catch === "function") {
        return "promise";
      }
      if (typeof Map !== "undefined" && data instanceof Map) {
        return "map";
      }
      if (typeof Set !== "undefined" && data instanceof Set) {
        return "set";
      }
      if (typeof Date !== "undefined" && data instanceof Date) {
        return "date";
      }
      if (typeof File !== "undefined" && data instanceof File) {
        return "file";
      }
      return "object";
    default:
      throw new Error(`Unknown data type: ${t}`);
  }
};
var propertyKeyTypes = /* @__PURE__ */ new Set(["string", "number", "symbol"]);
var primitiveTypes = /* @__PURE__ */ new Set([
  "string",
  "number",
  "bigint",
  "boolean",
  "symbol",
  "undefined"
]);
function escapeRegex(str3) {
  return str3.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
function clone(inst, def, params) {
  const cl = new inst._zod.constr(def ?? inst._zod.def);
  if (!def || params?.parent)
    cl._zod.parent = inst;
  return cl;
}
function normalizeParams(_params) {
  const params = _params;
  if (!params)
    return {};
  if (typeof params === "string")
    return { error: () => params };
  if (params?.message !== void 0) {
    if (params?.error !== void 0)
      throw new Error("Cannot specify both `message` and `error` params");
    params.error = params.message;
  }
  delete params.message;
  if (typeof params.error === "string")
    return { ...params, error: () => params.error };
  return params;
}
function createTransparentProxy(getter) {
  let target;
  return new Proxy({}, {
    get(_, prop, receiver) {
      target ?? (target = getter());
      return Reflect.get(target, prop, receiver);
    },
    set(_, prop, value, receiver) {
      target ?? (target = getter());
      return Reflect.set(target, prop, value, receiver);
    },
    has(_, prop) {
      target ?? (target = getter());
      return Reflect.has(target, prop);
    },
    deleteProperty(_, prop) {
      target ?? (target = getter());
      return Reflect.deleteProperty(target, prop);
    },
    ownKeys(_) {
      target ?? (target = getter());
      return Reflect.ownKeys(target);
    },
    getOwnPropertyDescriptor(_, prop) {
      target ?? (target = getter());
      return Reflect.getOwnPropertyDescriptor(target, prop);
    },
    defineProperty(_, prop, descriptor) {
      target ?? (target = getter());
      return Reflect.defineProperty(target, prop, descriptor);
    }
  });
}
function stringifyPrimitive(value) {
  if (typeof value === "bigint")
    return value.toString() + "n";
  if (typeof value === "string")
    return `"${value}"`;
  return `${value}`;
}
function optionalKeys(shape) {
  return Object.keys(shape).filter((k) => {
    return shape[k]._zod.optin !== void 0 && shape[k]._zod.optout === "optional";
  });
}
var NUMBER_FORMAT_RANGES = /* @__PURE__ */ (() => ({
  safeint: [Number.MIN_SAFE_INTEGER, Number.MAX_SAFE_INTEGER],
  int32: [-2147483648, 2147483647],
  uint32: [0, 4294967295],
  float32: [-34028234663852886e22, 34028234663852886e22],
  float64: [-Number.MAX_VALUE, Number.MAX_VALUE]
}))();
var BIGINT_FORMAT_RANGES = {
  int64: [/* @__PURE__ */ BigInt("-9223372036854775808"), /* @__PURE__ */ BigInt("9223372036854775807")],
  uint64: [/* @__PURE__ */ BigInt(0), /* @__PURE__ */ BigInt("18446744073709551615")]
};
function pick(schema, mask) {
  const currDef = schema._zod.def;
  const checks = currDef.checks;
  const hasChecks = checks && checks.length > 0;
  if (hasChecks) {
    throw new Error(".pick() cannot be used on object schemas containing refinements");
  }
  const newShape = {};
  mirrorShape(newShape, schema, maskedKeys(schema, mask));
  return clone(schema, mergeDefs(currDef, { shape: newShape, checks: [] }));
}
function maskedKeys(schema, mask) {
  const raw = sourceShape(schema);
  const keys = [];
  for (const key of Reflect.ownKeys(mask)) {
    if (!Object.getOwnPropertyDescriptor(raw, key)?.enumerable) {
      throw new Error(`Unrecognized key: "${String(key)}"`);
    }
    if (mask[key])
      keys.push(key);
  }
  return keys;
}
function omit(schema, mask) {
  const currDef = schema._zod.def;
  const checks = currDef.checks;
  const hasChecks = checks && checks.length > 0;
  if (hasChecks) {
    throw new Error(".omit() cannot be used on object schemas containing refinements");
  }
  const omitted = new Set(maskedKeys(schema, mask));
  const newShape = {};
  mirrorShape(newShape, schema, Reflect.ownKeys(sourceShape(schema)).filter((key) => !omitted.has(key)));
  return clone(schema, mergeDefs(currDef, { shape: newShape, checks: [] }));
}
function extend(schema, shape) {
  if (!isPlainObject(shape)) {
    throw new Error("Invalid input to extend: expected a plain object");
  }
  const checks = schema._zod.def.checks;
  const hasChecks = checks && checks.length > 0;
  if (hasChecks) {
    const existingShape = sourceShape(schema);
    for (const key of Reflect.ownKeys(shape)) {
      if (Object.getOwnPropertyDescriptor(existingShape, key) !== void 0) {
        throw new Error("Cannot overwrite keys on object schemas containing refinements. Use `.safeExtend()` instead.");
      }
    }
  }
  return clone(schema, mergeDefs(schema._zod.def, { shape: extended(schema, shape) }));
}
function extended(schema, shape) {
  const newShape = {};
  mirrorShape(newShape, schema, Reflect.ownKeys(sourceShape(schema)));
  mirrorProps(newShape, shape);
  return newShape;
}
function safeExtend(schema, shape) {
  if (!isPlainObject(shape)) {
    throw new Error("Invalid input to safeExtend: expected a plain object");
  }
  return clone(schema, mergeDefs(schema._zod.def, { shape: extended(schema, shape) }));
}
function merge(a, b) {
  if (!b?._zod?.def) {
    throw new Error("Invalid input to merge: expected an object schema. To merge a plain shape, use `.extend()`.");
  }
  if (a._zod.def.checks?.length) {
    throw new Error(".merge() cannot be used on object schemas containing refinements. Use .safeExtend() instead.");
  }
  const newShape = {};
  mirrorShape(newShape, a, Reflect.ownKeys(sourceShape(a)));
  mirrorShape(newShape, b, Reflect.ownKeys(sourceShape(b)));
  const def = mergeDefs(a._zod.def, {
    shape: newShape,
    get catchall() {
      return b._zod.def.catchall;
    },
    checks: b._zod.def.checks ?? []
  });
  return clone(a, def);
}
function partial(Class2, schema, mask, name = "partial") {
  const currDef = schema._zod.def;
  const checks = currDef.checks;
  const hasChecks = checks && checks.length > 0;
  if (hasChecks) {
    throw new Error(`.${name}() cannot be used on object schemas containing refinements`);
  }
  const selected = mask ? new Set(maskedKeys(schema, mask)) : void 0;
  const newShape = {};
  mirrorShape(newShape, schema, Reflect.ownKeys(sourceShape(schema)), Class2 && ((value, key) => selected && !selected.has(key) ? value : new Class2({ type: "optional", innerType: value })));
  return clone(schema, mergeDefs(schema._zod.def, { shape: newShape, checks: [] }));
}
function required(Class2, schema, mask) {
  const selected = mask ? new Set(maskedKeys(schema, mask)) : void 0;
  const newShape = {};
  mirrorShape(newShape, schema, Reflect.ownKeys(sourceShape(schema)), (value, key) => (
    // overwrite with non-optional
    selected && !selected.has(key) ? value : new Class2({ type: "nonoptional", innerType: value })
  ));
  return clone(schema, mergeDefs(schema._zod.def, { shape: newShape }));
}
function aborted(x, startIndex = 0) {
  if (x.aborted === true)
    return true;
  for (let i = startIndex; i < x.issues.length; i++) {
    if (x.issues[i]?.continue !== true) {
      return true;
    }
  }
  return false;
}
function explicitlyAborted(x, startIndex = 0) {
  if (x.aborted === true)
    return true;
  for (let i = startIndex; i < x.issues.length; i++) {
    if (x.issues[i]?.continue === false) {
      return true;
    }
  }
  return false;
}
function prefixIssues(path, issues) {
  return issues.map((iss) => {
    var _a3;
    (_a3 = iss).path ?? (_a3.path = []);
    iss.path.unshift(path);
    return iss;
  });
}
function unwrapMessage(message) {
  return typeof message === "string" ? message : message?.message;
}
function sizeCaps(defChecks) {
  const caps = [];
  for (const ch of defChecks ?? []) {
    const d = ch._zod.def;
    if (!/_(length|size)$|_equals$/.test(d.check))
      break;
    const max = d.maximum ?? d.length ?? d.size;
    if (max >= 0)
      caps.push([max, ch]);
  }
  return caps;
}
function attachSchema(issues, start, inst) {
  var _a3;
  for (let i = start; i < issues.length; i++) {
    (_a3 = issues[i]).schema ?? (_a3.schema = inst);
  }
}
function finalizeIssue(iss, ctx, config2) {
  var _a3;
  const traits = iss.inst?._zod?.traits;
  if (traits?.has("$ZodType")) {
    if (traits.has("$ZodCheck"))
      (_a3 = iss).schema ?? (_a3.schema = iss.inst);
    else
      iss.schema = iss.inst;
  }
  const schemaError = iss.schema !== iss.inst ? iss.schema?._zod.def?.error : void 0;
  const message = iss.message ? iss.message : unwrapMessage(iss.inst?._zod.def?.error?.(iss)) ?? unwrapMessage(schemaError?.(iss)) ?? unwrapMessage(ctx?.error?.(iss)) ?? unwrapMessage(config2.customError?.(iss)) ?? unwrapMessage(config2.localeError?.(iss)) ?? "Invalid input";
  const full = {};
  for (const k of Object.keys(iss)) {
    if (k === "inst" || k === "schema" || k === "continue" || k === "input" || k === "__proto__")
      continue;
    full[k] = iss[k];
  }
  full.path ?? (full.path = []);
  full.message = message;
  if (ctx?.reportInput) {
    full.input = iss.input;
  }
  return full;
}
function getSizableOrigin(input) {
  if (input instanceof Set)
    return "set";
  if (input instanceof Map)
    return "map";
  if (input instanceof File)
    return "file";
  return "unknown";
}
var highSurrogate = /[\uD800-\uDBFF]/;
function codePointLength(str3) {
  const units = str3.length;
  if (!highSurrogate.test(str3))
    return units;
  let count2 = units;
  for (let i = 0; i < units - 1; i++) {
    if ((str3.charCodeAt(i) & 64512) === 55296 && (str3.charCodeAt(i + 1) & 64512) === 56320) {
      count2--;
      i++;
    }
  }
  return count2;
}
function getLengthableOrigin(input) {
  if (Array.isArray(input))
    return "array";
  if (typeof input === "string")
    return "string";
  return "unknown";
}
function parsedType(data) {
  const t = typeof data;
  switch (t) {
    case "number": {
      return Number.isNaN(data) ? "nan" : "number";
    }
    case "object": {
      if (data === null) {
        return "null";
      }
      if (Array.isArray(data)) {
        return "array";
      }
      const obj = data;
      if (obj && Object.getPrototypeOf(obj) !== Object.prototype && "constructor" in obj && obj.constructor) {
        return obj.constructor.name;
      }
    }
  }
  return t;
}
function issue(...args) {
  const [iss, input, inst] = args;
  if (typeof iss === "string") {
    return {
      message: iss,
      code: "custom",
      input,
      inst
    };
  }
  return { ...iss };
}
function cleanEnum(obj) {
  return Object.entries(obj).filter(([k, _]) => {
    return Number.isNaN(Number.parseInt(k, 10));
  }).map((el) => el[1]);
}
function base64ToUint8Array(base642) {
  const binaryString = atob(base642);
  const bytes2 = new Uint8Array(binaryString.length);
  for (let i = 0; i < binaryString.length; i++) {
    bytes2[i] = binaryString.charCodeAt(i);
  }
  return bytes2;
}
function uint8ArrayToBase64(bytes2) {
  let binaryString = "";
  for (let i = 0; i < bytes2.length; i++) {
    binaryString += String.fromCharCode(bytes2[i]);
  }
  return btoa(binaryString);
}
function base64urlToUint8Array(base64url2) {
  const base642 = base64url2.replace(/-/g, "+").replace(/_/g, "/");
  const padding = "=".repeat((4 - base642.length % 4) % 4);
  return base64ToUint8Array(base642 + padding);
}
function uint8ArrayToBase64url(bytes2) {
  return uint8ArrayToBase64(bytes2).replace(/\+/g, "-").replace(/\//g, "_").replace(/=/g, "");
}
function hexToUint8Array(hex) {
  const cleanHex = hex.replace(/^0x/, "");
  if (cleanHex.length % 2 !== 0) {
    throw new Error("Invalid hex string length");
  }
  const bytes2 = new Uint8Array(cleanHex.length / 2);
  for (let i = 0; i < cleanHex.length; i += 2) {
    bytes2[i / 2] = Number.parseInt(cleanHex.slice(i, i + 2), 16);
  }
  return bytes2;
}
function uint8ArrayToHex(bytes2) {
  return Array.from(bytes2).map((b) => b.toString(16).padStart(2, "0")).join("");
}
var Class = class {
  constructor(..._args) {
  }
};
function members(proto, table) {
  for (const key in table) {
    const desc = Object.getOwnPropertyDescriptor(table, key);
    if (desc.get)
      Object.defineProperty(proto, key, { ...desc, enumerable: false });
    else
      defineBound(proto, key, desc.value);
  }
}
function own(inst, key, value, enumerable = true) {
  Object.defineProperty(inst, key, { configurable: true, writable: true, enumerable, value });
  return value;
}
function hide(inst, key, value) {
  return own(inst, key, value, false);
}
// @__NO_SIDE_EFFECTS__
function derived(computes, table) {
  for (const key in computes) {
    const compute = computes[key];
    Object.defineProperty(table, key, {
      configurable: true,
      enumerable: true,
      get() {
        return own(this, key, compute(this));
      },
      set(value) {
        own(this, key, value);
      }
    });
  }
  return table;
}
function defineBound(proto, key, fn) {
  Object.defineProperty(proto, key, {
    configurable: true,
    get() {
      return this == null ? fn : own(this, key, fn.bind(this));
    },
    set(value) {
      own(this, key, value);
    }
  });
}
function claim(inst, sentinel) {
  const proto = Object.getPrototypeOf(inst);
  return sentinel in proto ? void 0 : proto;
}
var installing;
var broke = false;
var breaker = {
  configurable: true,
  get() {
    broke = true;
    return void 0;
  }
};
function defineLazyInternal(inst, key, compute) {
  const proto = Object.getPrototypeOf(inst._zod);
  if (key in proto && installing !== inst._zod) {
    installing = void 0;
    return;
  }
  installing = inst._zod;
  Object.defineProperty(proto, key, {
    configurable: true,
    get() {
      Object.defineProperty(this, key, breaker);
      const outer = broke;
      broke = false;
      try {
        const value = compute(this);
        if (broke)
          delete this[key];
        else
          Object.defineProperty(this, key, { configurable: true, writable: true, value });
        broke = broke || outer;
        return value;
      } catch (err) {
        delete this[key];
        broke = broke || outer;
        throw err;
      }
    },
    set(value) {
      Object.defineProperty(this, key, { configurable: true, writable: true, value });
    }
  });
}
function installLazyProp(inst, key, make, enumerable) {
  const proto = claim(inst, key);
  if (!proto)
    return;
  Object.defineProperty(proto, key, {
    configurable: true,
    get() {
      const desc = { configurable: true, writable: true, enumerable, value: void 0 };
      Object.defineProperty(this, key, desc);
      desc.value = make(this);
      Object.defineProperty(this, key, desc);
      return desc.value;
    },
    set(value) {
      Object.defineProperty(this, key, { configurable: true, writable: true, enumerable, value });
    }
  });
}
var CONSTANT_CATCH = "~constantCatch";
function constantCatch(value) {
  const fn = () => value;
  fn[CONSTANT_CATCH] = true;
  return fn;
}

// node_modules/zod/v4/core/core.js
var _a;
var NEVER = /* @__PURE__ */ Object.freeze({
  status: "aborted"
});
var _zodDesc = { value: void 0, enumerable: false };
var _E = "captureStackTrace" in Error ? Error : null;
function newError(Definition) {
  const E = _E;
  if (E) {
    const saved = E.stackTraceLimit;
    if (typeof saved === "number") {
      try {
        E.stackTraceLimit = 0;
      } catch {
        _E = null;
        return new Definition();
      }
      try {
        return new Definition();
      } finally {
        E.stackTraceLimit = saved;
      }
    }
  }
  return new Definition();
}
// @__NO_SIDE_EFFECTS__
function $constructor(name, initializer3, proto, params) {
  const zodProto = {};
  function Internals(def) {
    this.def = def;
    this.constr = _;
    this.traits = /* @__PURE__ */ new Set();
  }
  Internals.prototype = zodProto;
  const protoMembers = proto;
  const initialized = protoMembers && /* @__PURE__ */ new WeakSet();
  function init(inst, def) {
    if (!inst._zod) {
      _zodDesc.value = new Internals(def);
      try {
        Object.defineProperty(inst, "_zod", _zodDesc);
      } finally {
        _zodDesc.value = void 0;
      }
    } else if (inst._zod.traits.has(name)) {
      return;
    }
    inst._zod.traits.add(name);
    initializer3(inst, def);
    if (initialized) {
      const own2 = Object.getPrototypeOf(inst);
      const ctorProto = inst._zod.constr.prototype;
      let up = own2;
      while (up && up !== ctorProto)
        up = Object.getPrototypeOf(up);
      const target = up ?? own2;
      if (!initialized.has(target)) {
        initialized.add(target);
        members(target, protoMembers);
      }
    }
    const proto2 = _.prototype;
    for (const k in proto2) {
      if (!Object.prototype.hasOwnProperty.call(proto2, k))
        continue;
      if (!(k in inst)) {
        inst[k] = proto2[k].bind(inst);
      }
    }
  }
  const Parent = params?.Parent ?? Object;
  class Definition extends Parent {
  }
  Object.defineProperty(Definition, "name", { value: name });
  function _(def) {
    const inst = params?.Parent ? newError(Definition) : this;
    init(inst, def);
    const deferred = inst._zod.deferred;
    if (deferred) {
      for (const fn of deferred) {
        fn();
      }
      inst._zod.deferred = void 0;
    }
    const pp = globalThis.__zod_globalConfig?.postProcessor;
    if (pp)
      pp(inst);
    return inst;
  }
  Object.defineProperty(_, "init", { value: init });
  Object.defineProperty(_, Symbol.hasInstance, {
    value: (inst) => {
      if (params?.Parent && inst instanceof params.Parent)
        return true;
      return inst?._zod?.traits?.has(name);
    }
  });
  Object.defineProperty(_, "name", { value: name });
  return _;
}
var $ZodAsyncError = class extends Error {
  constructor() {
    super(`Encountered Promise during synchronous parse. Use .parseAsync() instead.`);
  }
};
var $ZodEncodeError = class extends Error {
  constructor(name) {
    super(`Encountered unidirectional transform during encode: ${name}`);
    this.name = "ZodEncodeError";
  }
};
(_a = globalThis).__zod_globalConfig ?? (_a.__zod_globalConfig = {});
var globalConfig = globalThis.__zod_globalConfig;
function config(newConfig) {
  if (newConfig)
    Object.assign(globalConfig, newConfig);
  return globalConfig;
}

// node_modules/zod/v4/core/errors.js
function _getMessage() {
  const internals = this._zod;
  internals.message ?? (internals.message = JSON.stringify(internals.def, jsonStringifyReplacer, 2));
  return internals.message;
}
function _setMessage(value) {
  this._zod.message = value;
}
var _messageDesc = {
  get: _getMessage,
  set: _setMessage,
  enumerable: true,
  configurable: true
};
var _issuesDesc = { value: void 0, enumerable: false };
var _installedToString = /* @__PURE__ */ new WeakSet([Object.prototype, Error.prototype]);
var initializer = (inst, def) => {
  inst.name = "$ZodError";
  _issuesDesc.value = def;
  Object.defineProperty(inst, "issues", _issuesDesc);
  _issuesDesc.value = void 0;
  Object.defineProperty(inst, "message", _messageDesc);
  const proto = Object.getPrototypeOf(inst);
  if (!_installedToString.has(proto)) {
    _installedToString.add(proto);
    Object.defineProperty(proto, "toString", {
      configurable: true,
      enumerable: false,
      get() {
        const value = () => this.message;
        Object.defineProperty(this, "toString", { value, configurable: true, writable: true });
        return value;
      },
      set(value) {
        Object.defineProperty(this, "toString", { value, configurable: true, writable: true });
      }
    });
  }
};
var $ZodError = $constructor("$ZodError", initializer);
var $ZodRealError = $constructor("$ZodError", initializer, void 0, {
  Parent: Error
});
function node(obj, key, make) {
  if (!Object.prototype.hasOwnProperty.call(obj, key)) {
    if (key === "__proto__") {
      Object.defineProperty(obj, key, { value: make(), writable: true, enumerable: true, configurable: true });
    } else {
      obj[key] = make();
    }
  }
  return obj[key];
}
function flattenError(error2, mapper = (issue2) => issue2.message) {
  const fieldErrors = {};
  const formErrors = [];
  for (const sub of error2.issues) {
    if (sub.path.length > 0) {
      node(fieldErrors, sub.path[0], () => []).push(mapper(sub));
    } else {
      formErrors.push(mapper(sub));
    }
  }
  return { formErrors, fieldErrors };
}
function formatError(error2, mapper = (issue2) => issue2.message) {
  const fieldErrors = { _errors: [] };
  const processError = (error3, path = []) => {
    for (const issue2 of error3.issues) {
      if (issue2.code === "invalid_union" && issue2.errors.length) {
        issue2.errors.map((issues) => processError({ issues }, [...path, ...issue2.path]));
      } else if (issue2.code === "invalid_key") {
        processError({ issues: issue2.issues }, [...path, ...issue2.path]);
      } else if (issue2.code === "invalid_element") {
        processError({ issues: issue2.issues }, [...path, ...issue2.path]);
      } else {
        const fullpath = [...path, ...issue2.path];
        if (fullpath.length === 0) {
          fieldErrors._errors.push(mapper(issue2));
        } else {
          let curr = fieldErrors;
          let i = 0;
          while (i < fullpath.length) {
            const el = fullpath[i];
            const terminal = i === fullpath.length - 1;
            if (el === "_errors") {
              if (terminal)
                curr._errors.push(mapper(issue2));
              i++;
              continue;
            }
            if (!Object.prototype.hasOwnProperty.call(curr, el)) {
              Object.defineProperty(curr, el, {
                value: { _errors: [] },
                enumerable: true,
                writable: true,
                configurable: true
              });
            }
            const node2 = curr[el];
            if (terminal) {
              node2._errors.push(mapper(issue2));
            }
            curr = node2;
            i++;
          }
        }
      }
    }
  };
  processError(error2);
  return fieldErrors;
}

// node_modules/zod/v4/core/parse.js
function finalizeParams(callee, params) {
  return { callee: params?.callee ?? callee, Err: params?.Err };
}
var _parse = (_Err) => {
  const fn = (schema, value, _ctx, _params) => {
    const ctx = _ctx ? { ..._ctx, async: false } : { async: false };
    const result = schema._zod.run({ value, issues: [] }, ctx);
    if (result instanceof Promise) {
      throw new $ZodAsyncError();
    }
    if (result.issues.length) {
      const e = new (_params?.Err ?? _Err)(result.issues.map((iss) => finalizeIssue(iss, ctx, config())));
      captureStackTrace(e, _params?.callee ?? fn);
      throw e;
    }
    return result.value;
  };
  return fn;
};
var _parseAsync = (_Err) => {
  const fn = async (schema, value, _ctx, params) => {
    const ctx = _ctx ? { ..._ctx, async: true } : { async: true };
    let result = schema._zod.run({ value, issues: [] }, ctx);
    if (result instanceof Promise)
      result = await result;
    if (result.issues.length) {
      const e = new (params?.Err ?? _Err)(result.issues.map((iss) => finalizeIssue(iss, ctx, config())));
      captureStackTrace(e, params?.callee ?? fn);
      throw e;
    }
    return result.value;
  };
  return fn;
};
var _safeParse = (_Err) => (schema, value, _ctx) => {
  const ctx = _ctx ? { ..._ctx, async: false } : { async: false };
  const result = schema._zod.run({ value, issues: [] }, ctx);
  if (result instanceof Promise) {
    throw new $ZodAsyncError();
  }
  return result.issues.length ? failure(_Err, result.issues, ctx) : { success: true, data: result.value };
};
function failure(Err, issues, ctx) {
  let error2;
  return {
    success: false,
    get error() {
      if (!error2) {
        error2 = new Err(issues.map((iss) => finalizeIssue(iss, ctx, config())));
        issues = void 0;
        ctx = void 0;
      }
      return error2;
    },
    set error(e) {
      error2 = e;
      issues = void 0;
      ctx = void 0;
    }
  };
}
var _safeParseAsync = (_Err) => async (schema, value, _ctx) => {
  const ctx = _ctx ? { ..._ctx, async: true } : { async: true };
  let result = schema._zod.run({ value, issues: [] }, ctx);
  if (result instanceof Promise)
    result = await result;
  return result.issues.length ? failure(_Err, result.issues, ctx) : { success: true, data: result.value };
};
var COMPILE_INVALID = /* @__PURE__ */ Symbol.for("zod.compile.invalid");
var COMPILE_FALLBACK = /* @__PURE__ */ Symbol.for("zod.compile.fallback");
var validate = ((schema, value, _ctx) => {
  const validator = schema._zod.bag.validator;
  if (validator !== void 0) {
    if (validator(value) !== COMPILE_INVALID)
      return true;
    if (validator.definite === true && _ctx === void 0)
      return false;
  }
  return validateFallback(schema, value, _ctx);
});
function validateFallback(schema, value, _ctx) {
  const ctx = _ctx ? { ..._ctx, async: false, abortEarly: true } : { async: false, abortEarly: true };
  const fallbackRun = schema._zod.bag.fallbackRun;
  let result;
  if (fallbackRun) {
    ctx[COMPILE_FALLBACK] = true;
    result = fallbackRun({ value, issues: [] }, ctx);
  } else {
    result = schema._zod.run({ value, issues: [] }, ctx);
  }
  if (result instanceof Promise) {
    throw new $ZodAsyncError();
  }
  return result.issues.length === 0;
}
var validateAsync = async (schema, value, _ctx) => {
  const ctx = _ctx ? { ..._ctx, async: true, abortEarly: true } : { async: true, abortEarly: true };
  let result = schema._zod.run({ value, issues: [] }, ctx);
  if (result instanceof Promise)
    result = await result;
  return result.issues.length === 0;
};
var _encode = (_Err) => {
  const parse2 = _parse(_Err);
  const fn = (schema, value, _ctx, _params) => {
    const ctx = _ctx ? { ..._ctx, direction: "backward" } : { direction: "backward" };
    return parse2(schema, value, ctx, finalizeParams(fn, _params));
  };
  return fn;
};
var _decode = (_Err) => {
  const parse2 = _parse(_Err);
  const fn = (schema, value, _ctx, _params) => {
    return parse2(schema, value, _ctx, finalizeParams(fn, _params));
  };
  return fn;
};
var _encodeAsync = (_Err) => {
  const parseAsync2 = _parseAsync(_Err);
  const fn = async (schema, value, _ctx, _params) => {
    const ctx = _ctx ? { ..._ctx, direction: "backward" } : { direction: "backward" };
    return await parseAsync2(schema, value, ctx, finalizeParams(fn, _params));
  };
  return fn;
};
var _decodeAsync = (_Err) => {
  const parseAsync2 = _parseAsync(_Err);
  const fn = async (schema, value, _ctx, _params) => {
    return await parseAsync2(schema, value, _ctx, finalizeParams(fn, _params));
  };
  return fn;
};
var _safeEncode = (_Err) => (schema, value, _ctx) => {
  const ctx = _ctx ? { ..._ctx, direction: "backward" } : { direction: "backward" };
  return _safeParse(_Err)(schema, value, ctx);
};
var _safeDecode = (_Err) => (schema, value, _ctx) => {
  return _safeParse(_Err)(schema, value, _ctx);
};
var _safeEncodeAsync = (_Err) => async (schema, value, _ctx) => {
  const ctx = _ctx ? { ..._ctx, direction: "backward" } : { direction: "backward" };
  return _safeParseAsync(_Err)(schema, value, ctx);
};
var _safeDecodeAsync = (_Err) => async (schema, value, _ctx) => {
  return _safeParseAsync(_Err)(schema, value, _ctx);
};

// node_modules/zod/v4/core/regexes.js
var cuid = /^[cC][0-9a-z]{6,}$/;
var cuid2 = /^[0-9a-z]+$/;
var ulid = /^[0-7][0-9A-HJKMNP-TV-Za-hjkmnp-tv-z]{25}$/;
var xid = /^[0-9a-vA-V]{20}$/;
var ksuid = /^[A-Za-z0-9]{27}$/;
var nanoid = /^[a-zA-Z0-9_-]{21}$/;
function nanoidOfLength(length) {
  return new RegExp(`^[a-zA-Z0-9_-]{${length}}$`);
}
var duration = /^P(?:(\d+W)|(?!.*W)(?=\d|T\d)(\d+Y)?(\d+M)?(\d+D)?(T(?=\d)(\d+H)?(\d+M)?(\d+([.,]\d+)?S)?)?)$/;
var guid = /^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})$/;
var uuid = (version2) => {
  if (!version2)
    return /^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$/;
  return new RegExp(`^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-${version2}[0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12})$`);
};
var email = /^(?:[A-Za-z0-9_'+\-]+\.)*[A-Za-z0-9_'+\-]*[A-Za-z0-9_+-]@(?:[A-Za-z0-9][A-Za-z0-9\-]*\.)+[A-Za-z]{2,}$/;
var _emoji = `^(?=[\\s\\S]*[\\p{Extended_Pictographic}\\p{Regional_Indicator}\\u20E3])[\\p{Extended_Pictographic}\\p{Emoji_Component}]+$`;
function emoji() {
  return new RegExp(_emoji, "u");
}
var ipv4 = /^(?:(?:25[0-5]|2[0-4][0-9]|1[0-9][0-9]|[1-9][0-9]|[0-9])\.){3}(?:25[0-5]|2[0-4][0-9]|1[0-9][0-9]|[1-9][0-9]|[0-9])$/;
var ipv6 = /^(([0-9a-fA-F]{1,4}:){7}[0-9a-fA-F]{1,4}|([0-9a-fA-F]{1,4}:){1,7}:|([0-9a-fA-F]{1,4}:){1,6}:[0-9a-fA-F]{1,4}|([0-9a-fA-F]{1,4}:){1,5}(:[0-9a-fA-F]{1,4}){1,2}|([0-9a-fA-F]{1,4}:){1,4}(:[0-9a-fA-F]{1,4}){1,3}|([0-9a-fA-F]{1,4}:){1,3}(:[0-9a-fA-F]{1,4}){1,4}|([0-9a-fA-F]{1,4}:){1,2}(:[0-9a-fA-F]{1,4}){1,5}|[0-9a-fA-F]{1,4}:((:[0-9a-fA-F]{1,4}){1,6})|:((:[0-9a-fA-F]{1,4}){1,7}|:))$/;
var cidrv4 = /^((25[0-5]|2[0-4][0-9]|1[0-9][0-9]|[1-9][0-9]|[0-9])\.){3}(25[0-5]|2[0-4][0-9]|1[0-9][0-9]|[1-9][0-9]|[0-9])\/([0-9]|[1-2][0-9]|3[0-2])$/;
var cidrv6 = /^(([0-9a-fA-F]{1,4}:){7}[0-9a-fA-F]{1,4}|([0-9a-fA-F]{1,4}:){1,7}:|([0-9a-fA-F]{1,4}:){1,6}:[0-9a-fA-F]{1,4}|([0-9a-fA-F]{1,4}:){1,5}(:[0-9a-fA-F]{1,4}){1,2}|([0-9a-fA-F]{1,4}:){1,4}(:[0-9a-fA-F]{1,4}){1,3}|([0-9a-fA-F]{1,4}:){1,3}(:[0-9a-fA-F]{1,4}){1,4}|([0-9a-fA-F]{1,4}:){1,2}(:[0-9a-fA-F]{1,4}){1,5}|[0-9a-fA-F]{1,4}:((:[0-9a-fA-F]{1,4}){1,6})|:((:[0-9a-fA-F]{1,4}){1,7}|:))\/(12[0-8]|1[01][0-9]|[1-9]?[0-9])$/;
var base64 = /^$|^(?:[0-9a-zA-Z+/]{4})*(?:(?:[0-9a-zA-Z+/]{2}==)|(?:[0-9a-zA-Z+/]{3}=))?$/;
var base64url = /^(?:[A-Za-z0-9_-]{4})*(?:[A-Za-z0-9_-]{2,3})?$/;
var httpProtocol = /^https?$/;
var e164 = /^\+[1-9]\d{6,14}$/;
var dateSource = `(?:(?:\\d\\d[2468][048]|\\d\\d[13579][26]|\\d\\d0[48]|[02468][048]00|[13579][26]00)-02-29|\\d{4}-(?:(?:0[13578]|1[02])-(?:0[1-9]|[12]\\d|3[01])|(?:0[469]|11)-(?:0[1-9]|[12]\\d|30)|(?:02)-(?:0[1-9]|1\\d|2[0-8])))`;
function anchor(source) {
  return new RegExp(`^${source}$`);
}
var date = /* @__PURE__ */ anchor(dateSource);
function timeSource(args) {
  const hhmm = `(?:[01]\\d|2[0-3]):[0-5]\\d`;
  const regex = typeof args.precision === "number" ? args.precision === -1 ? `${hhmm}` : args.precision === 0 ? `${hhmm}:[0-5]\\d` : `${hhmm}:[0-5]\\d\\.\\d{${args.precision}}` : args.seconds ? `${hhmm}:[0-5]\\d(?:\\.\\d+)?` : `${hhmm}(?::[0-5]\\d(?:\\.\\d+)?)?`;
  return regex;
}
function time(args) {
  return new RegExp(`^${timeSource(args)}$`);
}
function datetime(args) {
  const opts = ["Z"];
  if (args.offset)
    opts.push(`([+-](?:[01]\\d|2[0-3]):[0-5]\\d)`);
  const qualified = `${timeSource({ precision: args.precision, seconds: true })}(?:${opts.join("|")})`;
  const timeRegex = args.local ? `${qualified}|${timeSource({ precision: args.precision })}` : qualified;
  return new RegExp(`^${dateSource}T(?:${timeRegex})$`);
}
var anyString = /^[\s\S]{0,}$/;
var integer = /^-?\d+$/;
var number = /^-?\d+(?:\.\d+)?$/;
var boolean = /^(?:true|false)$/i;
var _null = /^null$/i;
var lowercase = /^[^A-Z]*$/;
var uppercase = /^[^a-z]*$/;

// node_modules/zod/v4/core/checks.js
var $ZodCheck = /* @__PURE__ */ $constructor("$ZodCheck", (inst, def) => {
  var _a3;
  inst._zod ?? (inst._zod = {});
  inst._zod.def = def;
  (_a3 = inst._zod).onattach ?? (_a3.onattach = []);
});
var _whenHasLength = (payload) => {
  const val = payload.value;
  return !nullish(val) && val.length !== void 0;
};
var numericOriginMap = {
  number: "number",
  bigint: "bigint",
  object: "date"
};
var $ZodCheckLessThan = /* @__PURE__ */ $constructor("$ZodCheckLessThan", (inst, def) => {
  $ZodCheck.init(inst, def);
  const origin = numericOriginMap[typeof def.value];
  inst._zod.check = (payload) => {
    if (def.inclusive ? payload.value <= def.value : payload.value < def.value) {
      return;
    }
    payload.issues.push({
      origin: numericOriginMap[typeof payload.value] ?? origin,
      code: "too_big",
      maximum: typeof def.value === "object" ? def.value.getTime() : def.value,
      input: payload.value,
      inclusive: def.inclusive,
      inst,
      continue: !def.abort
    });
  };
});
var $ZodCheckGreaterThan = /* @__PURE__ */ $constructor("$ZodCheckGreaterThan", (inst, def) => {
  $ZodCheck.init(inst, def);
  const origin = numericOriginMap[typeof def.value];
  inst._zod.check = (payload) => {
    if (def.inclusive ? payload.value >= def.value : payload.value > def.value) {
      return;
    }
    payload.issues.push({
      origin: numericOriginMap[typeof payload.value] ?? origin,
      code: "too_small",
      minimum: typeof def.value === "object" ? def.value.getTime() : def.value,
      input: payload.value,
      inclusive: def.inclusive,
      inst,
      continue: !def.abort
    });
  };
});
var $ZodCheckMultipleOf = /* @__PURE__ */ $constructor("$ZodCheckMultipleOf", (inst, def) => {
  $ZodCheck.init(inst, def);
  inst._zod.check = (payload) => {
    if (typeof payload.value !== typeof def.value)
      throw new Error("Cannot mix number and bigint in multiple_of check.");
    const isMultiple = typeof payload.value === "bigint" ? (
      // `value % 0n` throws, and nothing is a multiple of zero — the number branch already fails this way via NaN
      def.value !== BigInt(0) && payload.value % def.value === BigInt(0)
    ) : floatSafeRemainder(payload.value, def.value) === 0;
    if (isMultiple)
      return;
    payload.issues.push({
      origin: typeof payload.value,
      code: "not_multiple_of",
      divisor: def.value,
      input: payload.value,
      inst,
      continue: !def.abort
    });
  };
});
var $ZodCheckNumberFormat = /* @__PURE__ */ $constructor("$ZodCheckNumberFormat", (inst, def) => {
  $ZodCheck.init(inst, def);
  def.format = def.format || "float64";
  const isInt = def.format?.includes("int");
  const origin = isInt ? "int" : "number";
  const [minimum, maximum] = NUMBER_FORMAT_RANGES[def.format];
  inst._zod.check = (payload) => {
    const input = payload.value;
    if (isInt) {
      if (!Number.isInteger(input)) {
        payload.issues.push({
          expected: origin,
          format: def.format,
          code: "invalid_type",
          continue: false,
          input,
          inst
        });
        return;
      }
      if (!Number.isSafeInteger(input)) {
        if (input > 0) {
          payload.issues.push({
            input,
            code: "too_big",
            maximum: Number.MAX_SAFE_INTEGER,
            note: "Integers must be within the safe integer range.",
            inst,
            origin,
            inclusive: true,
            continue: !def.abort
          });
        } else {
          payload.issues.push({
            input,
            code: "too_small",
            minimum: Number.MIN_SAFE_INTEGER,
            note: "Integers must be within the safe integer range.",
            inst,
            origin,
            inclusive: true,
            continue: !def.abort
          });
        }
        return;
      }
    }
    if (input < minimum) {
      payload.issues.push({
        origin: "number",
        input,
        code: "too_small",
        minimum,
        inclusive: true,
        inst,
        continue: !def.abort
      });
    }
    if (input > maximum) {
      payload.issues.push({
        origin: "number",
        input,
        code: "too_big",
        maximum,
        inclusive: true,
        inst,
        continue: !def.abort
      });
    }
  };
});
var $ZodCheckMaxLength = /* @__PURE__ */ $constructor("$ZodCheckMaxLength", (inst, def) => {
  var _a3;
  $ZodCheck.init(inst, def);
  (_a3 = inst._zod.def).when ?? (_a3.when = _whenHasLength);
  inst._zod.check = (payload) => {
    const input = payload.value;
    const units = input.length;
    const length = typeof input === "string" && units > def.maximum ? codePointLength(input) : units;
    if (length <= def.maximum)
      return;
    const origin = getLengthableOrigin(input);
    payload.issues.push({
      origin,
      code: "too_big",
      maximum: def.maximum,
      inclusive: true,
      input,
      inst,
      continue: !def.abort
    });
  };
});
var $ZodCheckMinLength = /* @__PURE__ */ $constructor("$ZodCheckMinLength", (inst, def) => {
  var _a3;
  $ZodCheck.init(inst, def);
  (_a3 = inst._zod.def).when ?? (_a3.when = _whenHasLength);
  inst._zod.check = (payload) => {
    const input = payload.value;
    const units = input.length;
    const length = typeof input === "string" && units >= def.minimum && units < def.minimum * 2 ? codePointLength(input) : units;
    if (length >= def.minimum)
      return;
    const origin = getLengthableOrigin(input);
    payload.issues.push({
      origin,
      code: "too_small",
      minimum: def.minimum,
      inclusive: true,
      input,
      inst,
      continue: !def.abort
    });
  };
});
var $ZodCheckLengthEquals = /* @__PURE__ */ $constructor("$ZodCheckLengthEquals", (inst, def) => {
  var _a3;
  $ZodCheck.init(inst, def);
  (_a3 = inst._zod.def).when ?? (_a3.when = _whenHasLength);
  inst._zod.check = (payload) => {
    const input = payload.value;
    const units = input.length;
    const length = typeof input === "string" && units >= def.length && units <= def.length * 2 ? codePointLength(input) : units;
    if (length === def.length)
      return;
    const origin = getLengthableOrigin(input);
    const tooBig = length > def.length;
    payload.issues.push({
      origin,
      ...tooBig ? { code: "too_big", maximum: def.length } : { code: "too_small", minimum: def.length },
      inclusive: true,
      exact: true,
      input: payload.value,
      inst,
      continue: !def.abort
    });
  };
});
var $ZodCheckStringFormat = /* @__PURE__ */ $constructor("$ZodCheckStringFormat", (inst, def) => {
  var _a3, _b;
  $ZodCheck.init(inst, def);
  if (def.pattern)
    (_a3 = inst._zod).check ?? (_a3.check = (payload) => {
      def.pattern.lastIndex = 0;
      if (def.pattern.test(payload.value))
        return;
      payload.issues.push({
        origin: "string",
        code: "invalid_format",
        format: def.format,
        input: payload.value,
        ...def.pattern ? { pattern: def.pattern.toString() } : {},
        inst,
        continue: !def.abort
      });
    });
  else
    (_b = inst._zod).check ?? (_b.check = () => {
    });
});
var $ZodCheckRegex = /* @__PURE__ */ $constructor("$ZodCheckRegex", (inst, def) => {
  $ZodCheckStringFormat.init(inst, def);
  inst._zod.check = (payload) => {
    def.pattern.lastIndex = 0;
    if (def.pattern.test(payload.value))
      return;
    payload.issues.push({
      origin: "string",
      code: "invalid_format",
      format: "regex",
      input: payload.value,
      pattern: def.pattern.toString(),
      inst,
      continue: !def.abort
    });
  };
});
var $ZodCheckLowerCase = /* @__PURE__ */ $constructor("$ZodCheckLowerCase", (inst, def) => {
  def.pattern ?? (def.pattern = lowercase);
  $ZodCheckStringFormat.init(inst, def);
});
var $ZodCheckUpperCase = /* @__PURE__ */ $constructor("$ZodCheckUpperCase", (inst, def) => {
  def.pattern ?? (def.pattern = uppercase);
  $ZodCheckStringFormat.init(inst, def);
});
var $ZodCheckIncludes = /* @__PURE__ */ $constructor("$ZodCheckIncludes", (inst, def) => {
  $ZodCheck.init(inst, def);
  const escapedRegex = escapeRegex(def.includes);
  const pattern = new RegExp(typeof def.position === "number" ? `^.{${def.position},}${escapedRegex}` : escapedRegex);
  def.pattern = pattern;
  inst._zod.check = (payload) => {
    if (payload.value.includes(def.includes, def.position))
      return;
    payload.issues.push({
      origin: "string",
      code: "invalid_format",
      format: "includes",
      includes: def.includes,
      input: payload.value,
      inst,
      continue: !def.abort
    });
  };
});
var $ZodCheckStartsWith = /* @__PURE__ */ $constructor("$ZodCheckStartsWith", (inst, def) => {
  $ZodCheck.init(inst, def);
  const pattern = new RegExp(`^${escapeRegex(def.prefix)}.*`);
  def.pattern ?? (def.pattern = pattern);
  inst._zod.check = (payload) => {
    if (payload.value.startsWith(def.prefix))
      return;
    payload.issues.push({
      origin: "string",
      code: "invalid_format",
      format: "starts_with",
      prefix: def.prefix,
      input: payload.value,
      inst,
      continue: !def.abort
    });
  };
});
var $ZodCheckEndsWith = /* @__PURE__ */ $constructor("$ZodCheckEndsWith", (inst, def) => {
  $ZodCheck.init(inst, def);
  const pattern = new RegExp(`.*${escapeRegex(def.suffix)}$`);
  def.pattern ?? (def.pattern = pattern);
  inst._zod.check = (payload) => {
    if (payload.value.endsWith(def.suffix))
      return;
    payload.issues.push({
      origin: "string",
      code: "invalid_format",
      format: "ends_with",
      suffix: def.suffix,
      input: payload.value,
      inst,
      continue: !def.abort
    });
  };
});
var $ZodCheckOverwrite = /* @__PURE__ */ $constructor("$ZodCheckOverwrite", (inst, def) => {
  $ZodCheck.init(inst, def);
  inst._zod.check = (payload) => {
    payload.value = def.tx(payload.value);
  };
});

// node_modules/zod/v4/core/doc.js
var Doc = class {
  constructor(args = [], closed = {}) {
    this.content = [];
    this.indent = 0;
    this.args = args;
    this.closed = closed;
  }
  // the compiler catches a child's throw and keeps writing into this doc, so the indent has to unwind with it
  indented(fn) {
    this.indent += 1;
    try {
      fn(this);
    } finally {
      this.indent -= 1;
    }
  }
  write(arg) {
    if (typeof arg === "function") {
      arg(this, { execution: "sync" });
      arg(this, { execution: "async" });
      return;
    }
    const content = arg;
    const lines2 = content.split("\n").filter((x) => x);
    const minIndent = Math.min(...lines2.map((x) => x.length - x.trimStart().length));
    const dedented = lines2.map((x) => x.slice(minIndent)).map((x) => " ".repeat(this.indent * 2) + x);
    for (const line2 of dedented) {
      this.content.push(line2);
    }
  }
  compile() {
    const F = Function;
    const content = this?.content ?? [``];
    const factory = new F(...Object.keys(this.closed), `return function (${this.args.join(", ")}) {
${content.join("\n")}
};`);
    return factory(...Object.values(this.closed));
  }
};

// node_modules/zod/v4/core/versions.js
var version = {
  major: 4,
  minor: 6,
  patch: 7
};

// node_modules/zod/v4/core/schemas.js
var $ZodType = /* @__PURE__ */ $constructor("$ZodType", (inst, def) => {
  var _a3;
  inst ?? (inst = {});
  inst._zod.def = def;
  inst._zod.bag = inst._zod.bag || {};
  inst._zod.version = version;
  const defChecks = inst._zod.def.checks;
  const checks = inst._zod.traits.has("$ZodCheck") ? [inst, ...defChecks ?? []] : defChecks?.length ? [...defChecks] : [];
  for (const ch of checks) {
    for (const fn of ch._zod.onattach) {
      fn(inst);
    }
  }
  if (checks.length === 0) {
    (_a3 = inst._zod).deferred ?? (_a3.deferred = []);
    inst._zod.deferred?.push(() => {
      inst._zod.run = inst._zod.parse;
    });
  } else {
    const runChecks = (payload, checks2, ctx) => {
      if (payload.memo)
        return payload;
      let isAborted = aborted(payload);
      let asyncResult;
      for (const ch of checks2) {
        if (ch._zod.def.when) {
          if (explicitlyAborted(payload))
            continue;
          const shouldRun = ch._zod.def.when(payload);
          if (!shouldRun)
            continue;
        } else if (isAborted) {
          continue;
        }
        const currLen = payload.issues.length;
        const _ = ch._zod.check(payload);
        if (_ instanceof Promise && ctx?.async === false) {
          throw new $ZodAsyncError();
        }
        if (asyncResult || _ instanceof Promise) {
          asyncResult = (asyncResult ?? Promise.resolve()).then(async () => {
            await _;
            const nextLen = payload.issues.length;
            if (nextLen === currLen)
              return;
            attachSchema(payload.issues, currLen, inst);
            if (!isAborted)
              isAborted = aborted(payload, currLen);
          });
        } else {
          const nextLen = payload.issues.length;
          if (nextLen === currLen)
            continue;
          attachSchema(payload.issues, currLen, inst);
          if (!isAborted)
            isAborted = aborted(payload, currLen);
        }
      }
      if (asyncResult) {
        return asyncResult.then(() => {
          return payload;
        });
      }
      return payload;
    };
    const handleCanaryResult = (canary, payload, ctx) => {
      if (aborted(canary)) {
        canary.aborted = true;
        return canary;
      }
      const checkResult = runChecks(payload, checks, ctx);
      if (checkResult instanceof Promise) {
        if (ctx.async === false)
          throw new $ZodAsyncError();
        return checkResult.then((checkResult2) => inst._zod.parse(checkResult2, ctx));
      }
      return inst._zod.parse(checkResult, ctx);
    };
    inst._zod.run = (payload, ctx) => {
      if (ctx.skipChecks) {
        return inst._zod.parse(payload, ctx);
      }
      if (ctx.direction === "backward") {
        const canary = inst._zod.parse({ value: payload.value, issues: [] }, { ...ctx, skipChecks: true });
        if (canary instanceof Promise) {
          return canary.then((canary2) => {
            return handleCanaryResult(canary2, payload, ctx);
          });
        }
        return handleCanaryResult(canary, payload, ctx);
      }
      const result = inst._zod.parse(payload, ctx);
      if (result instanceof Promise) {
        if (ctx.async === false)
          throw new $ZodAsyncError();
        return result.then((result2) => runChecks(result2, checks, ctx));
      }
      return runChecks(result, checks, ctx);
    };
  }
}, {
  // Wrappers extend this by installing a richer factory over it; reading it eagerly would defeat the laziness.
  get "~standard"() {
    return hide(this, "~standard", standardProps(this));
  },
  set "~standard"(value) {
    own(this, "~standard", value);
  }
});
var toStandardResult = (r, ctx) => r.issues.length ? { issues: r.issues.map((iss) => finalizeIssue(iss, ctx, config())) } : { value: r.value };
async function validateAsync2(inst, value) {
  const ctx = { async: true };
  return toStandardResult(await inst._zod.run({ value, issues: [] }, ctx), ctx);
}
function standardProps(inst) {
  return {
    validate: (value) => {
      const ctx = { async: false };
      try {
        const r = inst._zod.run({ value, issues: [] }, ctx);
        if (!(r instanceof Promise))
          return toStandardResult(r, ctx);
      } catch (_) {
      }
      return validateAsync2(inst, value);
    },
    vendor: "zod",
    version: 1
  };
}
var $ZodString = /* @__PURE__ */ $constructor("$ZodString", (inst, def) => {
  $ZodType.init(inst, def);
  inst._zod.pattern = def.pattern ?? anyString;
  inst._zod.parse = (payload, _) => {
    if (def.coerce)
      try {
        payload.value = String(payload.value);
      } catch (_2) {
      }
    if (typeof payload.value === "string")
      return payload;
    payload.issues.push({
      expected: "string",
      code: "invalid_type",
      input: payload.value,
      inst
    });
    return payload;
  };
});
var $ZodStringFormat = /* @__PURE__ */ $constructor("$ZodStringFormat", (inst, def) => {
  $ZodCheckStringFormat.init(inst, def);
  $ZodString.init(inst, def);
});
var $ZodGUID = /* @__PURE__ */ $constructor("$ZodGUID", (inst, def) => {
  def.pattern ?? (def.pattern = guid);
  $ZodStringFormat.init(inst, def);
});
var $ZodUUID = /* @__PURE__ */ $constructor("$ZodUUID", (inst, def) => {
  if (def.version) {
    const versionMap = {
      v1: 1,
      v2: 2,
      v3: 3,
      v4: 4,
      v5: 5,
      v6: 6,
      v7: 7,
      v8: 8
    };
    const v = versionMap[def.version];
    if (v === void 0)
      throw new Error(`Invalid UUID version: "${def.version}"`);
    def.pattern ?? (def.pattern = uuid(v));
  } else
    def.pattern ?? (def.pattern = uuid());
  $ZodStringFormat.init(inst, def);
});
var $ZodEmail = /* @__PURE__ */ $constructor("$ZodEmail", (inst, def) => {
  def.pattern ?? (def.pattern = email);
  $ZodStringFormat.init(inst, def);
});
var URL_BAD_FORMAT = 1;
var URL_UNPARSEABLE = 2;
function canParseURL(input) {
  try {
    if (typeof URL !== "undefined" && typeof URL.canParse === "function")
      return URL.canParse(input);
    new URL(input);
    return true;
  } catch {
    return false;
  }
}
function validateURL(trimmed, def) {
  if (!("normalize" in def) && !("hostname" in def) && !("protocol" in def)) {
    return canParseURL(trimmed) || URL_UNPARSEABLE;
  }
  return parseURLObject(trimmed, def);
}
function parseURLObject(trimmed, def) {
  if (!def.normalize && def.protocol?.source === httpProtocol.source && !/^https?:\/\//i.test(trimmed)) {
    return URL_BAD_FORMAT;
  }
  try {
    if (typeof URL !== "undefined") {
      const URLStatic = URL;
      if (typeof URLStatic.parse === "function")
        return URLStatic.parse(trimmed) ?? URL_UNPARSEABLE;
    }
    return new URL(trimmed);
  } catch {
    return URL_UNPARSEABLE;
  }
}
var asciiTabOrNewline = /[\t\n\r]/g;
function stripTabAndNewline(value) {
  return value.replace(asciiTabOrNewline, "");
}
function urlHostnameOk(url2, hostname) {
  hostname.lastIndex = 0;
  return hostname.test(url2.hostname);
}
function urlProtocolOk(url2, protocol) {
  protocol.lastIndex = 0;
  return protocol.test(url2.protocol.endsWith(":") ? url2.protocol.slice(0, -1) : url2.protocol);
}
var $ZodURL = /* @__PURE__ */ $constructor("$ZodURL", (inst, def) => {
  $ZodStringFormat.init(inst, def);
  inst._zod.check = (payload) => {
    try {
      const trimmed = payload.value.trim();
      const url2 = validateURL(trimmed, def);
      if (url2 === URL_BAD_FORMAT) {
        payload.issues.push({
          code: "invalid_format",
          format: "url",
          note: "Invalid URL format",
          input: payload.value,
          inst,
          continue: !def.abort
        });
        return;
      }
      if (url2 === URL_UNPARSEABLE) {
        payload.issues.push({
          code: "invalid_format",
          format: "url",
          input: payload.value,
          inst,
          continue: !def.abort
        });
        return;
      }
      if (url2 === true) {
        payload.value = stripTabAndNewline(trimmed);
        return;
      }
      if (def.hostname && !urlHostnameOk(url2, def.hostname)) {
        payload.issues.push({
          code: "invalid_format",
          format: "url",
          note: "Invalid hostname",
          pattern: def.hostname.source,
          input: payload.value,
          inst,
          continue: !def.abort
        });
      }
      if (def.protocol && !urlProtocolOk(url2, def.protocol)) {
        payload.issues.push({
          code: "invalid_format",
          format: "url",
          note: "Invalid protocol",
          pattern: def.protocol.source,
          input: payload.value,
          inst,
          continue: !def.abort
        });
      }
      payload.value = def.normalize ? url2.href : stripTabAndNewline(trimmed);
      return;
    } catch (_) {
      payload.issues.push({
        code: "invalid_format",
        format: "url",
        input: payload.value,
        inst,
        continue: !def.abort
      });
    }
  };
});
var $ZodEmoji = /* @__PURE__ */ $constructor("$ZodEmoji", (inst, def) => {
  def.pattern ?? (def.pattern = emoji());
  $ZodStringFormat.init(inst, def);
});
var $ZodNanoID = /* @__PURE__ */ $constructor("$ZodNanoID", (inst, def) => {
  if (def.length !== void 0 && (!Number.isInteger(def.length) || def.length < 1))
    throw new Error(`Invalid nanoid length: ${def.length}`);
  def.pattern ?? (def.pattern = def.length === void 0 ? nanoid : nanoidOfLength(def.length));
  $ZodStringFormat.init(inst, def);
});
var $ZodCUID = /* @__PURE__ */ $constructor("$ZodCUID", (inst, def) => {
  def.pattern ?? (def.pattern = cuid);
  $ZodStringFormat.init(inst, def);
});
var $ZodCUID2 = /* @__PURE__ */ $constructor("$ZodCUID2", (inst, def) => {
  def.pattern ?? (def.pattern = cuid2);
  $ZodStringFormat.init(inst, def);
});
var $ZodULID = /* @__PURE__ */ $constructor("$ZodULID", (inst, def) => {
  def.pattern ?? (def.pattern = ulid);
  $ZodStringFormat.init(inst, def);
});
var $ZodXID = /* @__PURE__ */ $constructor("$ZodXID", (inst, def) => {
  def.pattern ?? (def.pattern = xid);
  $ZodStringFormat.init(inst, def);
});
var $ZodKSUID = /* @__PURE__ */ $constructor("$ZodKSUID", (inst, def) => {
  def.pattern ?? (def.pattern = ksuid);
  $ZodStringFormat.init(inst, def);
});
var $ZodISODateTime = /* @__PURE__ */ $constructor("$ZodISODateTime", (inst, def) => {
  def.pattern ?? (def.pattern = datetime(def));
  $ZodStringFormat.init(inst, def);
});
var $ZodISODate = /* @__PURE__ */ $constructor("$ZodISODate", (inst, def) => {
  def.pattern ?? (def.pattern = date);
  $ZodStringFormat.init(inst, def);
});
var $ZodISOTime = /* @__PURE__ */ $constructor("$ZodISOTime", (inst, def) => {
  def.pattern ?? (def.pattern = time(def));
  $ZodStringFormat.init(inst, def);
});
var $ZodISODuration = /* @__PURE__ */ $constructor("$ZodISODuration", (inst, def) => {
  def.pattern ?? (def.pattern = duration);
  $ZodStringFormat.init(inst, def);
});
var $ZodIPv4 = /* @__PURE__ */ $constructor("$ZodIPv4", (inst, def) => {
  def.pattern ?? (def.pattern = ipv4);
  $ZodStringFormat.init(inst, def);
});
var ipv6Alphabet = /^[0-9a-fA-F:.]+$/;
function isValidIPv6(value) {
  if (!ipv6Alphabet.test(value))
    return false;
  return canParseURL(`http://[${value}]`);
}
var $ZodIPv6 = /* @__PURE__ */ $constructor("$ZodIPv6", (inst, def) => {
  def.pattern ?? (def.pattern = ipv6);
  $ZodStringFormat.init(inst, def);
  inst._zod.check = (payload) => {
    if (!isValidIPv6(payload.value)) {
      payload.issues.push({
        code: "invalid_format",
        format: "ipv6",
        input: payload.value,
        inst,
        continue: !def.abort
      });
    }
  };
});
var $ZodCIDRv4 = /* @__PURE__ */ $constructor("$ZodCIDRv4", (inst, def) => {
  def.pattern ?? (def.pattern = cidrv4);
  $ZodStringFormat.init(inst, def);
});
function isValidCIDRv6(value) {
  const parts = value.split("/");
  if (parts.length !== 2)
    return false;
  const [address, prefix] = parts;
  if (!prefix)
    return false;
  const prefixNum = Number(prefix);
  if (`${prefixNum}` !== prefix)
    return false;
  if (prefixNum < 0 || prefixNum > 128)
    return false;
  return isValidIPv6(address);
}
var $ZodCIDRv6 = /* @__PURE__ */ $constructor("$ZodCIDRv6", (inst, def) => {
  def.pattern ?? (def.pattern = cidrv6);
  $ZodStringFormat.init(inst, def);
  inst._zod.check = (payload) => {
    if (!isValidCIDRv6(payload.value)) {
      payload.issues.push({
        code: "invalid_format",
        format: "cidrv6",
        input: payload.value,
        inst,
        continue: !def.abort
      });
    }
  };
});
function isValidBase64(data) {
  if (data === "")
    return true;
  if (/\s/.test(data))
    return false;
  if (data.length % 4 !== 0)
    return false;
  try {
    atob(data);
    return true;
  } catch {
    return false;
  }
}
var base64Charset = /^[0-9a-zA-Z+/]*={0,2}$/;
var $ZodBase64 = /* @__PURE__ */ $constructor("$ZodBase64", (inst, def) => {
  def.pattern ?? (def.pattern = base64Charset);
  $ZodStringFormat.init(inst, def);
  inst._zod.check = (payload) => {
    if (isValidBase64(payload.value))
      return;
    payload.issues.push({
      code: "invalid_format",
      format: "base64",
      input: payload.value,
      inst,
      continue: !def.abort
    });
  };
});
var base64urlCharset = /^[A-Za-z0-9_-]*$/;
function isValidBase64URL(data) {
  if (!base64urlCharset.test(data))
    return false;
  const base642 = data.replace(/[-_]/g, (c) => c === "-" ? "+" : "/");
  const padded = base642.padEnd(Math.ceil(base642.length / 4) * 4, "=");
  return isValidBase64(padded);
}
var $ZodBase64URL = /* @__PURE__ */ $constructor("$ZodBase64URL", (inst, def) => {
  def.pattern ?? (def.pattern = base64urlCharset);
  $ZodStringFormat.init(inst, def);
  inst._zod.check = (payload) => {
    if (isValidBase64URL(payload.value))
      return;
    payload.issues.push({
      code: "invalid_format",
      format: "base64url",
      input: payload.value,
      inst,
      continue: !def.abort
    });
  };
});
var $ZodE164 = /* @__PURE__ */ $constructor("$ZodE164", (inst, def) => {
  def.pattern ?? (def.pattern = e164);
  $ZodStringFormat.init(inst, def);
});
function isValidJWT(token, algorithm = null) {
  try {
    const tokensParts = token.split(".");
    if (tokensParts.length !== 3)
      return false;
    const [header] = tokensParts;
    if (!header)
      return false;
    const parsedHeader = JSON.parse(atob(header));
    if ("typ" in parsedHeader && parsedHeader?.typ !== "JWT")
      return false;
    if (!parsedHeader.alg)
      return false;
    if (algorithm && (!("alg" in parsedHeader) || parsedHeader.alg !== algorithm))
      return false;
    return true;
  } catch {
    return false;
  }
}
var $ZodJWT = /* @__PURE__ */ $constructor("$ZodJWT", (inst, def) => {
  $ZodStringFormat.init(inst, def);
  inst._zod.check = (payload) => {
    if (isValidJWT(payload.value, def.alg))
      return;
    payload.issues.push({
      code: "invalid_format",
      format: "jwt",
      input: payload.value,
      inst,
      continue: !def.abort
    });
  };
});
var $ZodNumber = /* @__PURE__ */ $constructor("$ZodNumber", (inst, def) => {
  $ZodType.init(inst, def);
  inst._zod.pattern = number;
  inst._zod.parse = (payload, _ctx) => {
    if (def.coerce)
      try {
        payload.value = Number(payload.value);
      } catch (_) {
      }
    const input = payload.value;
    if (typeof input === "number" && !Number.isNaN(input) && Number.isFinite(input)) {
      return payload;
    }
    const received = typeof input === "number" ? Number.isNaN(input) ? "NaN" : !Number.isFinite(input) ? String(input) : void 0 : void 0;
    payload.issues.push({
      expected: "number",
      code: "invalid_type",
      input,
      inst,
      ...received ? { received } : {}
    });
    return payload;
  };
});
var $ZodNumberFormat = /* @__PURE__ */ $constructor("$ZodNumberFormat", (inst, def) => {
  $ZodCheckNumberFormat.init(inst, def);
  $ZodNumber.init(inst, def);
});
var $ZodBoolean = /* @__PURE__ */ $constructor("$ZodBoolean", (inst, def) => {
  $ZodType.init(inst, def);
  inst._zod.pattern = boolean;
  inst._zod.parse = (payload, _ctx) => {
    if (def.coerce)
      try {
        payload.value = Boolean(payload.value);
      } catch (_) {
      }
    const input = payload.value;
    if (typeof input === "boolean")
      return payload;
    payload.issues.push({
      expected: "boolean",
      code: "invalid_type",
      input,
      inst
    });
    return payload;
  };
});
var $ZodNull = /* @__PURE__ */ $constructor("$ZodNull", (inst, def) => {
  $ZodType.init(inst, def);
  inst._zod.pattern = _null;
  inst._zod.values = /* @__PURE__ */ new Set([null]);
  inst._zod.parse = (payload, _ctx) => {
    const input = payload.value;
    if (input === null)
      return payload;
    payload.issues.push({
      expected: "null",
      code: "invalid_type",
      input,
      inst
    });
    return payload;
  };
});
var $ZodUnknown = /* @__PURE__ */ $constructor("$ZodUnknown", (inst, def) => {
  $ZodType.init(inst, def);
  inst._zod.parse = (payload) => payload;
});
var $ZodNever = /* @__PURE__ */ $constructor("$ZodNever", (inst, def) => {
  $ZodType.init(inst, def);
  inst._zod.parse = (payload, _ctx) => {
    payload.issues.push({
      expected: "never",
      code: "invalid_type",
      input: payload.value,
      inst
    });
    return payload;
  };
});
function capSize(inst, size) {
  const caps = sizeCaps(inst._zod.def.checks);
  if (!caps.length)
    return;
  const cap = Math.min(...caps.map((c) => c[0]));
  const parse2 = inst._zod.parse;
  inst._zod.parse = (payload, ctx) => {
    const n = size(payload.value);
    if (n > cap && !ctx?.skipChecks && ctx?.direction !== "backward") {
      for (const [max, ch] of sizeCaps(inst._zod.def.checks)) {
        if (n > max && ch._zod.def.when(payload)) {
          const start = payload.issues.length;
          ch._zod.check(payload);
          payload.issues[start].continue = false;
          attachSchema(payload.issues, start, inst);
          return payload;
        }
      }
    }
    return parse2(payload, ctx);
  };
}
var arraySize = (input) => Array.isArray(input) ? input.length : -1;
function handleArrayResult(result, final, index) {
  if (result.issues.length) {
    final.issues.push(...prefixIssues(index, result.issues));
  }
  final.value[index] = result.value;
}
var $ZodArray = /* @__PURE__ */ $constructor("$ZodArray", (inst, def) => {
  $ZodType.init(inst, def);
  const memo2 = globalConfig.memoizer;
  memo2?.attach(inst);
  inst._zod.parse = (payload, ctx) => {
    const input = payload.value;
    if (!Array.isArray(input)) {
      payload.issues.push({
        expected: "array",
        code: "invalid_type",
        input,
        inst
      });
      return payload;
    }
    payload.value = memo2 ? memo2.alloc(inst, payload, Array(input.length), ctx) : Array(input.length);
    const proms = [];
    const abortEarly = ctx?.abortEarly;
    for (let i = 0; i < input.length; i++) {
      const item = input[i];
      const result = def.element._zod.run({
        value: item,
        issues: []
      }, ctx);
      if (result instanceof Promise) {
        proms.push(result.then((result2) => handleArrayResult(result2, payload, i)));
      } else {
        handleArrayResult(result, payload, i);
        if (abortEarly && result.issues.length !== 0 && aborted(result))
          break;
      }
    }
    if (proms.length) {
      return Promise.all(proms).then(() => payload);
    }
    return payload;
  };
  capSize(inst, arraySize);
});
function handlePropertyResult(result, final, key, input, optin, optout) {
  const isPresent = key in input;
  const isOptionalOut = optout === "optional";
  if (!isPresent && isOptionalOut && optin === "optional") {
    return;
  }
  if (result.issues.length) {
    if (optin !== void 0 && isOptionalOut && !isPresent) {
      return;
    }
    final.issues.push(...prefixIssues(key, result.issues));
  }
  if (!isPresent && optin === void 0) {
    if (!result.issues.length) {
      final.issues.push({
        code: "invalid_type",
        expected: "nonoptional",
        input: void 0,
        path: [key]
      });
    }
    return;
  }
  if (result.value === void 0) {
    if (isPresent || optin === "defaulted" && !isOptionalOut) {
      final.value[key] = void 0;
    }
  } else {
    final.value[key] = result.value;
  }
}
var NO_SYMBOL_KEYS = [];
function normalizeDef(def) {
  const keys = Object.keys(def.shape);
  const ownSymbols = Object.getOwnPropertySymbols(def.shape);
  const symbolKeys = ownSymbols.length ? ownSymbols : NO_SYMBOL_KEYS;
  const allKeys = symbolKeys.length ? [...keys, ...symbolKeys] : keys;
  for (const k of allKeys) {
    if (!def.shape?.[k]?._zod?.traits?.has("$ZodType")) {
      throw new Error(`Invalid element at key "${String(k)}": expected a Zod schema`);
    }
  }
  const okeys = optionalKeys(def.shape);
  return {
    ...def,
    allKeys,
    symbolKeys,
    // string-only: handleCatchall matches it against `for...in`, which never yields a symbol
    keySet: new Set(keys),
    numKeys: keys.length,
    optionalKeys: new Set(okeys)
  };
}
function handleCatchall(proms, input, payload, ctx, def, inst, abortEarly) {
  const unrecognized = [];
  const keySet = def.keySet;
  const _catchall = def.catchall._zod;
  const t = _catchall.def.type;
  const optin = _catchall.optin;
  const optout = _catchall.optout;
  let seen = 0;
  for (const key in input) {
    if (abortEarly && payload.issues.length !== seen) {
      if (aborted(payload, seen))
        break;
      seen = payload.issues.length;
    }
    if (keySet.has(key))
      continue;
    if (key === "__proto__") {
      if (t === "never")
        unrecognized.push(key);
      continue;
    }
    if (t === "never") {
      unrecognized.push(key);
      continue;
    }
    const r = _catchall.run({ value: input[key], issues: [] }, ctx);
    if (r instanceof Promise) {
      proms.push(r.then((r2) => handlePropertyResult(r2, payload, key, input, optin, optout)));
    } else {
      handlePropertyResult(r, payload, key, input, optin, optout);
    }
  }
  if (unrecognized.length) {
    payload.issues.push({
      code: "unrecognized_keys",
      keys: unrecognized,
      input,
      inst,
      // Describes the shape of the input, not the validity of the parsed value, so it never aborts. The parse still fails; the schema's own checks just get to run first, and an enclosing intersection can reconcile the key against a sibling operand.
      continue: true
    });
  }
  if (!proms.length)
    return payload;
  return Promise.all(proms).then(() => {
    return payload;
  });
}
var $ZodObject = /* @__PURE__ */ $constructor("$ZodObject", (inst, def) => {
  $ZodType.init(inst, def);
  const desc = Object.getOwnPropertyDescriptor(def, "shape");
  const sh = desc?.get ? desc.get.raw : def.shape ?? {};
  if (sh) {
    const get = () => {
      const newSh = { ...sh };
      Object.defineProperty(def, "shape", { value: newSh });
      get.raw = newSh;
      return newSh;
    };
    get.raw = sh;
    Object.defineProperty(def, "shape", { get });
  }
  const _normalized = cached(() => normalizeDef(def));
  defineLazyInternal(inst, "propValues", (zod) => {
    const shape = zod.def.shape;
    const propValues = {};
    for (const key in shape) {
      const field = shape[key]._zod;
      if (field.values) {
        if (!Object.prototype.hasOwnProperty.call(propValues, key)) {
          assignProp(propValues, key, /* @__PURE__ */ new Set());
        }
        for (const v of field.values)
          propValues[key].add(v);
        if (field.optin !== void 0)
          propValues[key].add(void 0);
      }
    }
    return propValues;
  });
  const isObject4 = isObject2;
  const catchall = def.catchall;
  let value;
  const memo2 = globalConfig.memoizer;
  memo2?.attach(inst);
  inst._zod.parse = (payload, ctx) => {
    value ?? (value = _normalized.value);
    const input = payload.value;
    if (!isObject4(input)) {
      payload.issues.push({
        expected: "object",
        code: "invalid_type",
        input,
        inst
      });
      return payload;
    }
    payload.value = memo2 ? memo2.alloc(inst, payload, {}, ctx) : {};
    const proms = [];
    const shape = value.shape;
    const abortEarly = ctx?.abortEarly;
    let seen = payload.issues.length;
    for (const key of value.allKeys) {
      if (abortEarly && payload.issues.length !== seen) {
        if (aborted(payload, seen))
          break;
        seen = payload.issues.length;
      }
      if (key === "__proto__")
        continue;
      const el = shape[key];
      const optin = el._zod.optin;
      const optout = el._zod.optout;
      const r = el._zod.run({ value: input[key], issues: [] }, ctx);
      if (r instanceof Promise) {
        proms.push(r.then((r2) => handlePropertyResult(r2, payload, key, input, optin, optout)));
      } else {
        handlePropertyResult(r, payload, key, input, optin, optout);
      }
    }
    if (!catchall) {
      return proms.length ? Promise.all(proms).then(() => payload) : payload;
    }
    return handleCatchall(proms, input, payload, ctx, _normalized.value, inst, abortEarly === true);
  };
});
var $ZodObjectJIT = /* @__PURE__ */ $constructor("$ZodObjectJIT", (inst, def) => {
  $ZodObject.init(inst, def);
  const superParse = inst._zod.parse;
  const _normalized = cached(() => normalizeDef(def));
  const memo2 = globalConfig.memoizer;
  const generateFastpass = (shape) => {
    const normalized = _normalized.value;
    const syms = normalized.symbolKeys;
    const doc = new Doc(["payload", "ctx"], { shape, inst, memo: memo2, syms });
    const parseStr = (k) => `shape[${k}]._zod.run({ value: input[${k}], issues: [] }, ctx)`;
    const prefixStr = (id, k) => `
          let ${id}_ab = false;
          for (let i = 0; i < ${id}.issues.length; i++) {
            const iss = ${id}.issues[i];
            iss.path = iss.path ? [${k}, ...iss.path] : [${k}];
            payload.issues.push(iss);
            if (iss.continue !== true) ${id}_ab = true;
          }
          if (${id}_ab && ctx && ctx.abortEarly) {
            payload.value = newResult;
            return payload;
          }`;
    doc.write(`const input = payload.value;`);
    const ids = /* @__PURE__ */ Object.create(null);
    let counter = 0;
    for (const key of normalized.allKeys) {
      ids[key] = `key_${counter++}`;
    }
    doc.write(memo2 ? `const newResult = memo.alloc(inst, payload, {}, ctx);` : `const newResult = {};`);
    for (const key of normalized.allKeys) {
      if (key === "__proto__")
        continue;
      const id = ids[key];
      const k = typeof key === "symbol" ? `syms[${syms.indexOf(key)}]` : esc(key);
      const isPresent = `${k} in input`;
      const schema = shape[key];
      const optin = schema?._zod?.optin;
      const isOptionalIn = optin !== void 0;
      const isOptionalOut = schema?._zod?.optout === "optional";
      doc.write(`const ${id} = ${parseStr(k)};`);
      if (isOptionalIn && isOptionalOut) {
        const assign = optin === "optional" ? `${id}_present` : `${id}.value !== undefined || ${id}_present`;
        doc.write(`
        const ${id}_present = ${isPresent};
        if (!${id}.issues.length || ${id}_present) {
          if (${id}.issues.length) {${prefixStr(id, k)}
          }

          if (${assign}) {
            newResult[${k}] = ${id}.value;
          }
        }

      `);
      } else if (!isOptionalIn) {
        doc.write(`
        const ${id}_present = ${isPresent};
        if (${id}.issues.length) {${prefixStr(id, k)}
        }
        if (!${id}_present && !${id}.issues.length) {
          payload.issues.push({
            code: "invalid_type",
            expected: "nonoptional",
            input: undefined,
            path: [${k}]
          });
          if (ctx && ctx.abortEarly) {
            payload.value = newResult;
            return payload;
          }
        }

        if (${id}_present) {
          newResult[${k}] = ${id}.value;
        }

      `);
      } else {
        doc.write(`
        if (${id}.issues.length) {${prefixStr(id, k)}
        }
      `);
        if (optin === "defaulted") {
          doc.write(`newResult[${k}] = ${id}.value;`);
        } else {
          doc.write(`
        if (${id}.value !== undefined || ${isPresent}) {
          newResult[${k}] = ${id}.value;
        }
      `);
        }
      }
    }
    doc.write(`payload.value = newResult;`);
    doc.write(`return payload;`);
    return doc.compile();
  };
  let fastpass;
  const isObject4 = isObject2;
  const jit = !globalConfig.jitless;
  const allowsEval2 = allowsEval;
  const fastEnabled = jit && allowsEval2.value;
  const catchall = def.catchall;
  let value;
  inst._zod.parse = (payload, ctx) => {
    value ?? (value = _normalized.value);
    const input = payload.value;
    if (!isObject4(input)) {
      payload.issues.push({
        expected: "object",
        code: "invalid_type",
        input,
        inst
      });
      return payload;
    }
    if (jit && fastEnabled && ctx?.async === false && ctx.jitless !== true) {
      if (!fastpass)
        fastpass = generateFastpass(def.shape);
      payload = fastpass(payload, ctx);
      if (!catchall)
        return payload;
      return handleCatchall([], input, payload, ctx, value, inst, ctx?.abortEarly === true);
    }
    return superParse(payload, ctx);
  };
});
function handleUnionResults(results, final, inst, ctx) {
  for (const result of results) {
    if (result.issues.length === 0) {
      final.value = result.value;
      return final;
    }
  }
  const nonaborted = results.filter((r) => !aborted(r));
  if (nonaborted.length === 1) {
    final.value = nonaborted[0].value;
    return nonaborted[0];
  }
  final.issues.push({
    code: "invalid_union",
    input: final.value,
    inst,
    errors: results.map((result) => result.issues.map((iss) => finalizeIssue(iss, ctx, config())))
  });
  return final;
}
var $ZodUnion = /* @__PURE__ */ $constructor("$ZodUnion", (inst, def) => {
  $ZodType.init(inst, def);
  defineLazyInternal(inst, "optin", (zod) => zod.def.options.some((o) => o._zod.optin === "defaulted") ? "defaulted" : zod.def.options.some((o) => o._zod.optin !== void 0) ? "optional" : void 0);
  defineLazyInternal(inst, "optout", (zod) => zod.def.options.some((o) => o._zod.optout === "optional") ? "optional" : void 0);
  defineLazyInternal(inst, "values", (zod) => {
    if (zod.def.options.every((o) => o._zod.values)) {
      return new Set(zod.def.options.flatMap((option) => Array.from(option._zod.values)));
    }
    return void 0;
  });
  defineLazyInternal(inst, "pattern", (zod) => {
    if (zod.def.options.every((o) => o._zod.pattern)) {
      const patterns = zod.def.options.map((o) => o._zod.pattern);
      return new RegExp(`^(${patterns.map((p) => cleanRegex(p.source)).join("|")})$`);
    }
    return void 0;
  });
  const first = def.options.length === 1 ? def.options[0]._zod.run : null;
  inst._zod.parse = (payload, ctx) => {
    if (first) {
      return first(payload, ctx);
    }
    let async = false;
    const results = [];
    for (const option of def.options) {
      const result = option._zod.run({
        value: payload.value,
        issues: []
      }, ctx);
      if (result instanceof Promise) {
        results.push(result);
        async = true;
      } else {
        if (result.issues.length === 0)
          return result;
        results.push(result);
      }
    }
    if (!async)
      return handleUnionResults(results, payload, inst, ctx);
    return Promise.all(results).then((results2) => {
      return handleUnionResults(results2, payload, inst, ctx);
    });
  };
});
var $ZodIntersection = /* @__PURE__ */ $constructor("$ZodIntersection", (inst, def) => {
  $ZodType.init(inst, def);
  inst._zod.parse = (payload, ctx) => {
    const input = payload.value;
    const left = def.left._zod.run({ value: input, issues: [] }, ctx);
    const right = def.right._zod.run({ value: input, issues: [] }, ctx);
    const async = left instanceof Promise || right instanceof Promise;
    if (async) {
      return Promise.all([left, right]).then(([left2, right2]) => {
        return handleIntersectionResults(payload, left2, right2);
      });
    }
    return handleIntersectionResults(payload, left, right);
  };
});
function mergeValues(a, b) {
  if (a === b) {
    return { valid: true, data: a };
  }
  if (a instanceof Date && b instanceof Date && +a === +b) {
    return { valid: true, data: a };
  }
  if (isPlainObject(a) && isPlainObject(b)) {
    const bKeys = Object.keys(b);
    const sharedKeys = Object.keys(a).filter((key) => bKeys.indexOf(key) !== -1);
    const newObj = { ...a, ...b };
    if (Object.prototype.hasOwnProperty.call(newObj, "__proto__"))
      delete newObj.__proto__;
    for (const key of sharedKeys) {
      if (key === "__proto__")
        continue;
      const sharedValue = mergeValues(a[key], b[key]);
      if (!sharedValue.valid) {
        return {
          valid: false,
          mergeErrorPath: [key, ...sharedValue.mergeErrorPath]
        };
      }
      newObj[key] = sharedValue.data;
    }
    return { valid: true, data: newObj };
  }
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) {
      return { valid: false, mergeErrorPath: [] };
    }
    const newArray = [];
    for (let index = 0; index < a.length; index++) {
      const itemA = a[index];
      const itemB = b[index];
      const sharedValue = mergeValues(itemA, itemB);
      if (!sharedValue.valid) {
        return {
          valid: false,
          mergeErrorPath: [index, ...sharedValue.mergeErrorPath]
        };
      }
      newArray.push(sharedValue.data);
    }
    return { valid: true, data: newArray };
  }
  return { valid: false, mergeErrorPath: [] };
}
function handleIntersectionResults(result, left, right) {
  const unrecKeys = /* @__PURE__ */ new Map();
  let unrecIssue;
  const keyIssues = /* @__PURE__ */ new Map();
  const collect = (iss, side) => {
    let keys;
    if (iss.code === "unrecognized_keys" && !iss.path?.length) {
      unrecIssue ?? (unrecIssue = iss);
      keys = iss.keys;
    } else if (iss.code === "invalid_key" && iss.origin === "record" && iss.path?.length === 1) {
      const k = String(iss.path[0]);
      if (!keyIssues.has(k))
        keyIssues.set(k, iss);
      keys = [k];
    } else {
      return false;
    }
    for (const k of keys) {
      if (!unrecKeys.has(k))
        unrecKeys.set(k, {});
      unrecKeys.get(k)[side] = true;
    }
    return true;
  };
  for (const iss of left.issues) {
    if (!collect(iss, "l"))
      result.issues.push(iss);
  }
  for (const iss of right.issues) {
    if (!collect(iss, "r"))
      result.issues.push(iss);
  }
  const bothKeys = [...unrecKeys].filter(([, f]) => f.l && f.r).map(([k]) => k);
  if (bothKeys.length) {
    const aggregated = unrecIssue ? bothKeys.filter((k) => unrecIssue.keys.includes(k)) : [];
    if (aggregated.length)
      result.issues.push({ ...unrecIssue, keys: aggregated });
    for (const k of bothKeys) {
      if (!aggregated.includes(k) && keyIssues.has(k))
        result.issues.push(keyIssues.get(k));
    }
  }
  const merged = mergeValues(left.value, right.value);
  if (!merged.valid) {
    if (aborted(result))
      return result;
    throw new Error(`Unmergable intersection. Error path: ${JSON.stringify(merged.mergeErrorPath)}`);
  }
  result.value = merged.data;
  return result;
}
var $ZodRecord = /* @__PURE__ */ $constructor("$ZodRecord", (inst, def) => {
  $ZodType.init(inst, def);
  const memo2 = globalConfig.memoizer;
  memo2?.attach(inst);
  inst._zod.parse = (payload, ctx) => {
    const input = payload.value;
    if (!isPlainObject(input)) {
      payload.issues.push({
        expected: "record",
        code: "invalid_type",
        input,
        inst
      });
      return payload;
    }
    const proms = [];
    const values = def.keyType._zod.values;
    if (values && !def.partial) {
      payload.value = memo2 ? memo2.alloc(inst, payload, {}, ctx) : {};
      const recordKeys = /* @__PURE__ */ new Set();
      for (const key of values) {
        if (typeof key === "string" || typeof key === "number" || typeof key === "symbol") {
          recordKeys.add(typeof key === "number" ? key.toString() : key);
          if (key === "__proto__")
            continue;
          const keyResult = def.keyType._zod.run({ value: key, issues: [] }, ctx);
          if (keyResult instanceof Promise) {
            throw new Error("Async schemas not supported in object keys currently");
          }
          if (keyResult.issues.length) {
            payload.issues.push({
              code: "invalid_key",
              origin: "record",
              issues: keyResult.issues.map((iss) => finalizeIssue(iss, ctx, config())),
              input: key,
              path: [key],
              inst
            });
            continue;
          }
          const outKey = keyResult.value;
          if (outKey === "__proto__")
            continue;
          const result = def.valueType._zod.run({ value: input[key], issues: [] }, ctx);
          if (result instanceof Promise) {
            proms.push(result.then((result2) => {
              if (result2.issues.length) {
                payload.issues.push(...prefixIssues(key, result2.issues));
              }
              payload.value[outKey] = result2.value;
            }));
          } else {
            if (result.issues.length) {
              payload.issues.push(...prefixIssues(key, result.issues));
            }
            payload.value[outKey] = result.value;
          }
        }
      }
      let unrecognized;
      for (const key in input) {
        if (!recordKeys.has(key)) {
          if (def.mode === "loose") {
            if (key === "__proto__")
              continue;
            payload.value[key] = input[key];
          } else {
            unrecognized = unrecognized ?? [];
            unrecognized.push(key);
          }
        }
      }
      if (unrecognized && unrecognized.length > 0) {
        payload.issues.push({
          code: "unrecognized_keys",
          input,
          inst,
          keys: unrecognized,
          continue: true
        });
      }
    } else {
      payload.value = memo2 ? memo2.alloc(inst, payload, {}, ctx) : {};
      let unrecognized;
      for (const key of Reflect.ownKeys(input)) {
        if (key === "__proto__")
          continue;
        if (!Object.prototype.propertyIsEnumerable.call(input, key))
          continue;
        let keyResult = def.keyType._zod.run({ value: key, issues: [] }, ctx);
        if (keyResult instanceof Promise) {
          throw new Error("Async schemas not supported in object keys currently");
        }
        const checkNumericKey = typeof key === "string" && number.test(key) && keyResult.issues.length;
        if (checkNumericKey) {
          const retryResult = def.keyType._zod.run({ value: Number(key), issues: [] }, ctx);
          if (retryResult instanceof Promise) {
            throw new Error("Async schemas not supported in object keys currently");
          }
          if (retryResult.issues.length === 0) {
            keyResult = retryResult;
          }
        }
        if (keyResult.issues.length) {
          if (def.mode === "loose") {
            payload.value[key] = input[key];
          } else if (values) {
            unrecognized = unrecognized ?? [];
            unrecognized.push(key);
          } else {
            payload.issues.push({
              code: "invalid_key",
              origin: "record",
              issues: keyResult.issues.map((iss) => finalizeIssue(iss, ctx, config())),
              input: key,
              path: [key],
              inst
            });
          }
          continue;
        }
        const outKey = keyResult.value;
        if (outKey === "__proto__")
          continue;
        const result = def.valueType._zod.run({ value: input[key], issues: [] }, ctx);
        if (result instanceof Promise) {
          proms.push(result.then((result2) => {
            if (result2.issues.length) {
              payload.issues.push(...prefixIssues(key, result2.issues));
            }
            payload.value[outKey] = result2.value;
          }));
        } else {
          if (result.issues.length) {
            payload.issues.push(...prefixIssues(key, result.issues));
          }
          payload.value[outKey] = result.value;
        }
      }
      if (unrecognized && unrecognized.length > 0) {
        payload.issues.push({
          code: "unrecognized_keys",
          input,
          inst,
          keys: unrecognized,
          continue: true
        });
      }
    }
    if (proms.length) {
      return Promise.all(proms).then(() => payload);
    }
    return payload;
  };
});
var $ZodEnum = /* @__PURE__ */ $constructor("$ZodEnum", (inst, def) => {
  $ZodType.init(inst, def);
  const values = getEnumValues(def.entries);
  const valuesSet = new Set(values);
  inst._zod.values = valuesSet;
  defineLazyInternal(inst, "pattern", (zod) => {
    const patternValues = getEnumValues(zod.def.entries).filter((k) => propertyKeyTypes.has(typeof k));
    return new RegExp(patternValues.length ? `^(${patternValues.map((o) => escapeRegex(o.toString())).join("|")})$` : "^[^\\s\\S]$");
  });
  inst._zod.parse = (payload, _ctx) => {
    const input = payload.value;
    if (valuesSet.has(input)) {
      return payload;
    }
    payload.issues.push({
      code: "invalid_value",
      values,
      input,
      inst
    });
    return payload;
  };
});
var $ZodLiteral = /* @__PURE__ */ $constructor("$ZodLiteral", (inst, def) => {
  $ZodType.init(inst, def);
  const values = new Set(def.values);
  inst._zod.values = values;
  defineLazyInternal(inst, "pattern", (zod) => {
    const vals = zod.def.values;
    return new RegExp(vals.length ? `^(${vals.map((o) => typeof o === "string" ? escapeRegex(o) : o ? escapeRegex(o.toString()) : String(o)).join("|")})$` : "^[^\\s\\S]$");
  });
  inst._zod.parse = (payload, _ctx) => {
    const input = payload.value;
    if (values.has(input)) {
      return payload;
    }
    payload.issues.push({
      code: "invalid_value",
      values: def.values,
      input,
      inst
    });
    return payload;
  };
});
var $ZodTransform = /* @__PURE__ */ $constructor("$ZodTransform", (inst, def) => {
  $ZodType.init(inst, def);
  inst._zod.optin = "optional";
  globalConfig.memoizer?.guard(inst);
  inst._zod.parse = (payload, ctx) => {
    if (ctx.direction === "backward") {
      throw new $ZodEncodeError(inst.constructor.name);
    }
    const _out = def.transform(payload.value, payload);
    if (ctx.async) {
      const output = _out instanceof Promise ? _out : Promise.resolve(_out);
      return output.then((output2) => {
        payload.value = output2;
        return payload;
      });
    }
    if (_out instanceof Promise) {
      throw new $ZodAsyncError();
    }
    payload.value = _out;
    return payload;
  };
});
function handleOptionalResult(payload, result) {
  payload.value = result.issues.length ? void 0 : result.value;
  return payload;
}
var $ZodOptional = /* @__PURE__ */ $constructor("$ZodOptional", (inst, def) => {
  $ZodType.init(inst, def);
  defineLazyInternal(inst, "optin", (zod) => zod.def.innerType._zod.optin === "defaulted" ? "defaulted" : "optional");
  inst._zod.optout = "optional";
  defineLazyInternal(inst, "values", (zod) => {
    const values = zod.def.innerType._zod.values;
    return values ? /* @__PURE__ */ new Set([...values, void 0]) : void 0;
  });
  defineLazyInternal(inst, "pattern", (zod) => {
    const pattern = zod.def.innerType._zod.pattern;
    return pattern ? new RegExp(`^(${cleanRegex(pattern.source)})?$`) : void 0;
  });
  inst._zod.parse = (payload, ctx) => {
    if (payload.value === void 0) {
      if (def.innerType._zod.optin !== "defaulted")
        return payload;
      const result = def.innerType._zod.run({ value: payload.value, issues: [] }, ctx);
      if (result instanceof Promise)
        return result.then((result2) => handleOptionalResult(payload, result2));
      return handleOptionalResult(payload, result);
    }
    return def.innerType._zod.run(payload, ctx);
  };
});
var $ZodExactOptional = /* @__PURE__ */ $constructor("$ZodExactOptional", (inst, def) => {
  $ZodOptional.init(inst, def);
  defineLazyInternal(inst, "values", (zod) => zod.def.innerType._zod.values);
  defineLazyInternal(inst, "pattern", (zod) => zod.def.innerType._zod.pattern);
  inst._zod.parse = (payload, ctx) => {
    return def.innerType._zod.run(payload, ctx);
  };
});
var $ZodNullable = /* @__PURE__ */ $constructor("$ZodNullable", (inst, def) => {
  $ZodType.init(inst, def);
  defineLazyInternal(inst, "optin", (zod) => zod.def.innerType._zod.optin);
  defineLazyInternal(inst, "optout", (zod) => zod.def.innerType._zod.optout);
  defineLazyInternal(inst, "pattern", (zod) => {
    const pattern = zod.def.innerType._zod.pattern;
    return pattern ? new RegExp(`^(${cleanRegex(pattern.source)}|null)$`) : void 0;
  });
  defineLazyInternal(inst, "values", (zod) => {
    return zod.def.innerType._zod.values ? /* @__PURE__ */ new Set([...zod.def.innerType._zod.values, null]) : void 0;
  });
  inst._zod.parse = (payload, ctx) => {
    if (payload.value === null)
      return payload;
    return def.innerType._zod.run(payload, ctx);
  };
});
var $ZodDefault = /* @__PURE__ */ $constructor("$ZodDefault", (inst, def) => {
  $ZodType.init(inst, def);
  inst._zod.optin = "defaulted";
  defineLazyInternal(inst, "values", (zod) => zod.def.innerType._zod.values);
  inst._zod.parse = (payload, ctx) => {
    if (ctx.direction === "backward") {
      return def.innerType._zod.run(payload, ctx);
    }
    if (payload.value === void 0) {
      payload.value = def.defaultValue;
      return payload;
    }
    const result = def.innerType._zod.run(payload, ctx);
    if (result instanceof Promise) {
      return result.then((result2) => handleDefaultResult(result2, def));
    }
    return handleDefaultResult(result, def);
  };
});
function handleDefaultResult(payload, def) {
  if (payload.value === void 0) {
    payload.value = def.defaultValue;
  }
  return payload;
}
var $ZodPrefault = /* @__PURE__ */ $constructor("$ZodPrefault", (inst, def) => {
  $ZodType.init(inst, def);
  inst._zod.optin = "defaulted";
  defineLazyInternal(inst, "values", (zod) => zod.def.innerType._zod.values);
  inst._zod.parse = (payload, ctx) => {
    if (ctx.direction === "backward") {
      return def.innerType._zod.run(payload, ctx);
    }
    if (payload.value === void 0) {
      payload.value = def.defaultValue;
    }
    return def.innerType._zod.run(payload, ctx);
  };
});
var $ZodNonOptional = /* @__PURE__ */ $constructor("$ZodNonOptional", (inst, def) => {
  $ZodType.init(inst, def);
  defineLazyInternal(inst, "values", (zod) => {
    const v = zod.def.innerType._zod.values;
    return v ? new Set([...v].filter((x) => x !== void 0)) : void 0;
  });
  inst._zod.parse = (payload, ctx) => {
    const result = def.innerType._zod.run(payload, ctx);
    if (result instanceof Promise) {
      return result.then((result2) => handleNonOptionalResult(result2, inst));
    }
    return handleNonOptionalResult(result, inst);
  };
});
function handleNonOptionalResult(payload, inst) {
  if (!payload.issues.length && payload.value === void 0) {
    payload.issues.push({
      code: "invalid_type",
      expected: "nonoptional",
      input: payload.value,
      inst
    });
  }
  return payload;
}
function handleCatchResult(payload, result, def, ctx) {
  if (!result.issues.length) {
    payload.value = result.value;
    if (result.memo)
      payload.memo = true;
    return payload;
  }
  payload.value = def.catchValue({
    ...result,
    value: payload.value,
    error: {
      issues: result.issues.map((iss) => finalizeIssue(iss, ctx, config()))
    },
    input: payload.value
  });
  return payload;
}
var $ZodCatch = /* @__PURE__ */ $constructor("$ZodCatch", (inst, def) => {
  $ZodType.init(inst, def);
  defineLazyInternal(inst, "optin", (zod) => zod.def.innerType._zod.optin === "defaulted" ? "defaulted" : "optional");
  defineLazyInternal(inst, "optout", (zod) => zod.def.innerType._zod.optout);
  defineLazyInternal(inst, "values", (zod) => zod.def.innerType._zod.values);
  inst._zod.parse = (payload, ctx) => {
    if (ctx.direction === "backward") {
      return def.innerType._zod.run(payload, ctx);
    }
    const result = def.innerType._zod.run({ value: payload.value, issues: [] }, ctx);
    if (result instanceof Promise) {
      return result.then((result2) => handleCatchResult(payload, result2, def, ctx));
    }
    return handleCatchResult(payload, result, def, ctx);
  };
});
var $ZodPipe = /* @__PURE__ */ $constructor("$ZodPipe", (inst, def) => {
  $ZodType.init(inst, def);
  defineLazyInternal(inst, "values", (zod) => zod.def.in._zod.values);
  defineLazyInternal(inst, "optin", (zod) => zod.def.in._zod.optin);
  defineLazyInternal(inst, "optout", (zod) => zod.def.out._zod.optout);
  defineLazyInternal(inst, "propValues", (zod) => zod.def.in._zod.propValues);
  inst._zod.parse = (payload, ctx) => {
    if (ctx.direction === "backward") {
      const right = def.out._zod.run(payload, ctx);
      if (right instanceof Promise) {
        return right.then((right2) => handlePipeResult(right2, def.in, ctx));
      }
      return handlePipeResult(right, def.in, ctx);
    }
    const left = def.in._zod.run(payload, ctx);
    if (left instanceof Promise) {
      return left.then((left2) => handlePipeResult(left2, def.out, ctx));
    }
    return handlePipeResult(left, def.out, ctx);
  };
});
function handlePipeResult(left, next, ctx) {
  if (left.issues.some((iss) => iss.code !== "unrecognized_keys")) {
    left.aborted = true;
    return left;
  }
  return next._zod.run({ value: left.value, issues: left.issues }, ctx);
}
var $ZodPreprocess = /* @__PURE__ */ $constructor("$ZodPreprocess", (inst, def) => {
  $ZodPipe.init(inst, def);
});
var $ZodReadonly = /* @__PURE__ */ $constructor("$ZodReadonly", (inst, def) => {
  $ZodType.init(inst, def);
  defineLazyInternal(inst, "propValues", (zod) => zod.def.innerType._zod.propValues);
  defineLazyInternal(inst, "values", (zod) => zod.def.innerType._zod.values);
  defineLazyInternal(inst, "optin", (zod) => zod.def.innerType?._zod?.optin);
  defineLazyInternal(inst, "optout", (zod) => zod.def.innerType?._zod?.optout);
  inst._zod.parse = (payload, ctx) => {
    if (ctx.direction === "backward") {
      return def.innerType._zod.run(payload, ctx);
    }
    const result = def.innerType._zod.run(payload, ctx);
    if (result instanceof Promise) {
      return result.then(handleReadonlyResult);
    }
    return handleReadonlyResult(result);
  };
});
function handleReadonlyResult(payload) {
  if (!payload.memo)
    payload.value = Object.freeze(payload.value);
  return payload;
}
var $ZodCustom = /* @__PURE__ */ $constructor("$ZodCustom", (inst, def) => {
  $ZodCheck.init(inst, def);
  $ZodType.init(inst, def);
  inst._zod.parse = (payload, _) => {
    return payload;
  };
  inst._zod.check = (payload) => {
    const input = payload.value;
    const r = def.fn(input);
    if (r instanceof Promise) {
      return r.then((r2) => handleRefineResult(r2, payload, input, inst));
    }
    handleRefineResult(r, payload, input, inst);
    return;
  };
});
function handleRefineResult(result, payload, input, inst) {
  if (!result) {
    const _iss = {
      code: "custom",
      input,
      inst,
      // incorporates params.error into issue reporting
      path: [...inst._zod.def.path ?? []],
      // incorporates params.error into issue reporting
      continue: !inst._zod.def.abort
      // params: inst._zod.def.params,
    };
    if (inst._zod.def.params)
      _iss.params = inst._zod.def.params;
    payload.issues.push(issue(_iss));
  }
}

// node_modules/zod/v4/core/memoizer.js
var $ZodCyclicError = class extends Error {
  constructor() {
    super(`Cannot parse a reference cycle that closes through a transform`);
    this.name = "ZodCyclicError";
  }
};
var STATE = "~memo";
var NO_ISSUES = [];
function isRef(value) {
  return value !== null && typeof value === "object";
}
function cloneIssues(issues) {
  return issues.map((iss) => iss.path ? { ...iss, path: iss.path.slice() } : { ...iss });
}
var recursive = /* @__PURE__ */ new WeakMap();
var NONE = 0;
var ASSUMED = 1;
var PROVEN = 2;
function isRecursive(inst, stack, resolve2) {
  const cached2 = recursive.get(inst);
  if (cached2 !== void 0)
    return cached2 ? PROVEN : NONE;
  if (stack.has(inst))
    return PROVEN;
  stack.add(inst);
  let result = NONE;
  const check = (child) => {
    if (result !== PROVEN && child?._zod) {
      const answer = isRecursive(child, stack, resolve2);
      if (answer > result)
        result = answer;
    }
  };
  const shape = (sh, spread) => {
    let answer = NONE;
    for (const key of Reflect.ownKeys(sh)) {
      const desc = Object.getOwnPropertyDescriptor(sh, key);
      if (spread && !desc.enumerable)
        continue;
      const child = desc.get ? ASSUMED : desc.value?._zod ? isRecursive(desc.value, stack, resolve2) : NONE;
      if (child > answer)
        answer = child;
    }
    return answer;
  };
  const merge2 = (answer) => {
    if (answer > result)
      result = answer;
  };
  const def = inst._zod.def;
  const kind = def.type;
  switch (kind) {
    case "object": {
      const raw = rawShape(def);
      merge2(raw ? shape(raw, true) : ASSUMED);
      check(def.catchall);
      break;
    }
    case "array":
      check(def.element);
      break;
    case "tuple":
      for (const el of def.items)
        check(el);
      check(def.rest);
      break;
    case "record":
    case "map":
      check(def.keyType);
      check(def.valueType);
      break;
    case "set":
      check(def.valueType);
      break;
    case "union":
      for (const el of def.options)
        check(el);
      break;
    case "intersection":
      check(def.left);
      check(def.right);
      break;
    case "optional":
    case "nullable":
    case "default":
    case "prefault":
    case "catch":
    case "readonly":
    case "nonoptional":
    case "promise":
    case "success":
      check(def.innerType);
      break;
    case "pipe":
      check(def.in);
      check(def.out);
      break;
    case "function":
      check(def.input);
      check(def.output);
      break;
    // `$ZodLazy` caches its inner on the def, so a resolved edge is followed exactly
    case "lazy": {
      const inner = def._cachedInner ?? (resolve2 ? inst._zod.innerType : void 0);
      merge2(inner ? isRecursive(inner, stack, false) : ASSUMED);
      break;
    }
    // a leaf by choice: `parts` are regex fragments, not data positions
    case "template_literal":
    // leaves
    case "string":
    case "number":
    case "int":
    case "boolean":
    case "bigint":
    case "symbol":
    case "undefined":
    case "null":
    case "void":
    case "never":
    case "any":
    case "unknown":
    case "date":
    case "nan":
    case "enum":
    case "literal":
    case "file":
    case "transform":
    case "custom":
      break;
    default: {
      kind;
      for (const key in def) {
        const desc = Object.getOwnPropertyDescriptor(def, key);
        if (!desc || desc.get)
          continue;
        const value = desc.value;
        if (!value || typeof value !== "object")
          continue;
        if (value._zod)
          check(value);
        else if (Array.isArray(value))
          for (const el of value)
            check(el);
      }
    }
  }
  stack.delete(inst);
  return settle(inst, result);
}
function settle(inst, answer) {
  if (answer !== ASSUMED)
    recursive.set(inst, answer === PROVEN);
  return answer;
}
function bucketFor(state, inst) {
  let bucket = state.buckets.get(inst);
  if (!bucket) {
    bucket = /* @__PURE__ */ new WeakMap();
    state.buckets.set(inst, bucket);
  }
  return bucket;
}
var handoff;
var open = [];
var memo = {
  alloc(_inst, payload, empty) {
    const bucket = handoff;
    if (!bucket)
      return empty;
    handoff = void 0;
    const entry = { value: empty, issues: null };
    bucket.set(payload.value, entry);
    open.push(entry);
    return empty;
  },
  guard(inst) {
    var _a3;
    (_a3 = inst._zod).deferred ?? (_a3.deferred = []);
    inst._zod.deferred.push(() => {
      const base = inst._zod.parse;
      const wrapped = (payload, ctx) => {
        if (ctx.direction !== "backward" && isBackEdge(ctx, payload.value))
          throw new $ZodCyclicError();
        return base(payload, ctx);
      };
      inst._zod.parse = wrapped;
      if (inst._zod.run === base)
        inst._zod.run = wrapped;
    });
  },
  attach(inst) {
    var _a3;
    let isRecursiveInst;
    let rechecked = false;
    let lastCtx;
    let lastBucket;
    (_a3 = inst._zod).deferred ?? (_a3.deferred = []);
    inst._zod.deferred.push(() => {
      const base = inst._zod.parse;
      const wrapped = (payload, ctx) => {
        if (isRecursiveInst === void 0) {
          const walked = isRecursive(inst, /* @__PURE__ */ new Set(), false);
          if (walked === NONE) {
            inst._zod.parse = base;
            if (inst._zod.run === wrapped)
              inst._zod.run = base;
            return base(payload, ctx);
          }
          if (walked === PROVEN || rechecked)
            isRecursiveInst = true;
          else
            rechecked = true;
        }
        const input = payload.value;
        if (!isRef(input))
          return base(payload, ctx);
        let state = ctx[STATE];
        if (!state) {
          state = { buckets: /* @__PURE__ */ new WeakMap(), backEdges: void 0 };
          ctx[STATE] = state;
        }
        let bucket;
        if (lastCtx === ctx) {
          bucket = lastBucket;
        } else {
          bucket = bucketFor(state, inst);
          lastCtx = ctx;
          lastBucket = bucket;
        }
        const hit = bucket.get(input);
        if (hit) {
          payload.value = hit.value;
          if (hit.issues) {
            if (hit.issues.length)
              payload.issues.push(...cloneIssues(hit.issues));
          } else {
            payload.memo = true;
            state.backEdges ?? (state.backEdges = /* @__PURE__ */ new WeakSet());
            state.backEdges.add(hit.value);
          }
          return payload;
        }
        handoff = bucket;
        const depth = open.length;
        const result = base(payload, ctx);
        handoff = void 0;
        const entry = open.length > depth ? open.pop() : void 0;
        if (result instanceof Promise) {
          return result.then((r) => {
            if (entry)
              entry.issues = r.issues.length ? cloneIssues(r.issues) : NO_ISSUES;
            return r;
          });
        }
        if (entry)
          entry.issues = result.issues.length ? cloneIssues(result.issues) : NO_ISSUES;
        return result;
      };
      inst._zod.parse = wrapped;
      if (inst._zod.run === base)
        inst._zod.run = wrapped;
    });
  }
};
function memoizer() {
  return memo;
}
function isBackEdge(ctx, value) {
  const backEdges = ctx[STATE]?.backEdges;
  return backEdges !== void 0 && isRef(value) && backEdges.has(value);
}

// node_modules/zod/v4/locales/en.js
var error = () => {
  const Sizable = {
    string: { unit: "characters", verb: "to have" },
    file: { unit: "bytes", verb: "to have" },
    array: { unit: "items", verb: "to have" },
    set: { unit: "items", verb: "to have" },
    map: { unit: "entries", verb: "to have" }
  };
  function getSizing(origin) {
    return Sizable[origin] ?? null;
  }
  const FormatDictionary = {
    regex: "input",
    email: "email address",
    url: "URL",
    emoji: "emoji",
    uuid: "UUID",
    uuidv4: "UUIDv4",
    uuidv6: "UUIDv6",
    nanoid: "nanoid",
    guid: "GUID",
    cuid: "cuid",
    cuid2: "cuid2",
    ulid: "ULID",
    xid: "XID",
    ksuid: "KSUID",
    datetime: "ISO datetime",
    date: "ISO date",
    time: "ISO time",
    duration: "ISO duration",
    ipv4: "IPv4 address",
    ipv6: "IPv6 address",
    mac: "MAC address",
    cidrv4: "IPv4 range",
    cidrv6: "IPv6 range",
    base64: "base64-encoded string",
    base64url: "base64url-encoded string",
    json_string: "JSON string",
    e164: "E.164 number",
    currency_code: "currency code",
    credit_card: "credit card number",
    iban: "IBAN",
    jwt: "JWT",
    template_literal: "input"
  };
  const TypeDictionary = {
    // Compatibility: "nan" -> "NaN" for display
    nan: "NaN"
    // All other type names omitted - they fall back to raw values via ?? operator
  };
  function getTypeName(type, input) {
    if (type === "number" && typeof input === "number" && !Number.isFinite(input)) {
      return String(input);
    }
    return TypeDictionary[type] ?? type;
  }
  return (issue2) => {
    switch (issue2.code) {
      case "invalid_type": {
        const expected = getTypeName(issue2.expected);
        const receivedType = parsedType(issue2.input);
        const received = getTypeName(receivedType, issue2.input);
        return `Invalid input: expected ${expected}, received ${received}`;
      }
      case "invalid_value":
        if (issue2.values.length === 1)
          return `Invalid input: expected ${stringifyPrimitive(issue2.values[0])}`;
        return `Invalid option: expected one of ${joinValues(issue2.values, "|")}`;
      case "too_big": {
        const adj = issue2.exact ? "exactly " : issue2.inclusive ? "<=" : "<";
        const sizing = getSizing(issue2.origin);
        if (sizing)
          return `Too big: expected ${issue2.origin ?? "value"} to have ${adj}${issue2.maximum.toString()} ${sizing.unit ?? "elements"}`;
        return `Too big: expected ${issue2.origin ?? "value"} to be ${adj}${issue2.maximum.toString()}`;
      }
      case "too_small": {
        const adj = issue2.exact ? "exactly " : issue2.inclusive ? ">=" : ">";
        const sizing = getSizing(issue2.origin);
        if (sizing) {
          return `Too small: expected ${issue2.origin} to have ${adj}${issue2.minimum.toString()} ${sizing.unit}`;
        }
        return `Too small: expected ${issue2.origin} to be ${adj}${issue2.minimum.toString()}`;
      }
      case "invalid_format": {
        const _issue = issue2;
        if (_issue.format === "starts_with") {
          return `Invalid string: must start with "${_issue.prefix}"`;
        }
        if (_issue.format === "ends_with")
          return `Invalid string: must end with "${_issue.suffix}"`;
        if (_issue.format === "includes")
          return `Invalid string: must include "${_issue.includes}"`;
        if (_issue.format === "regex")
          return `Invalid string: must match pattern ${_issue.pattern}`;
        return `Invalid ${FormatDictionary[_issue.format] ?? issue2.format}`;
      }
      case "not_multiple_of":
        return `Invalid number: must be a multiple of ${issue2.divisor}`;
      case "unrecognized_keys":
        return `Unrecognized key${issue2.keys.length > 1 ? "s" : ""}: ${joinValues(issue2.keys, ", ")}`;
      case "invalid_key":
        return `Invalid key in ${issue2.origin}`;
      case "invalid_union":
        if (issue2.options && Array.isArray(issue2.options) && issue2.options.length > 0) {
          const opts = issue2.options.map((o) => `'${o}'`).join(" | ");
          return `Invalid discriminator value. Expected ${opts}`;
        }
        if (issue2.inclusive === false) {
          return "Invalid input: more than one option matched";
        }
        return "Invalid input";
      case "invalid_element":
        return `Invalid value in ${issue2.origin}`;
      default:
        return `Invalid input`;
    }
  };
};
function en_default() {
  return {
    localeError: error()
  };
}

// node_modules/zod/v4/core/registries.js
var _a2;
var $ZodRegistry = class {
  constructor() {
    this._map = /* @__PURE__ */ new WeakMap();
    this._idmap = /* @__PURE__ */ new Map();
  }
  add(schema, ..._meta) {
    const meta2 = _meta[0];
    this._map.set(schema, meta2);
    if (meta2 && typeof meta2 === "object" && "id" in meta2) {
      this._idmap.set(meta2.id, schema);
    }
    return this;
  }
  clear() {
    this._map = /* @__PURE__ */ new WeakMap();
    this._idmap = /* @__PURE__ */ new Map();
    return this;
  }
  remove(schema) {
    const meta2 = this._map.get(schema);
    if (meta2 && typeof meta2 === "object" && "id" in meta2) {
      this._idmap.delete(meta2.id);
    }
    this._map.delete(schema);
    return this;
  }
  get(schema) {
    const p = schema._zod.parent;
    if (p) {
      const pm = { ...this.get(p) ?? {} };
      delete pm.id;
      const f = { ...pm, ...this._map.get(schema) };
      return Object.keys(f).length ? f : void 0;
    }
    return this._map.get(schema);
  }
  has(schema) {
    return this._map.has(schema);
  }
};
function registry() {
  return new $ZodRegistry();
}
(_a2 = globalThis).__zod_globalRegistry ?? (_a2.__zod_globalRegistry = registry());
var globalRegistry = globalThis.__zod_globalRegistry;

// node_modules/zod/v4/core/api.js
function snapshotChecks(def) {
  if (def.checks)
    def.checks = [...def.checks];
  return def;
}
// @__NO_SIDE_EFFECTS__
function _string(Class2, params) {
  return new Class2(snapshotChecks({ type: "string", ...normalizeParams(params) }));
}
// @__NO_SIDE_EFFECTS__
function _email(Class2, params) {
  return new Class2({
    type: "string",
    format: "email",
    check: "string_format",
    abort: false,
    ...normalizeParams(params)
  });
}
// @__NO_SIDE_EFFECTS__
function _guid(Class2, params) {
  return new Class2({
    type: "string",
    format: "guid",
    check: "string_format",
    abort: false,
    ...normalizeParams(params)
  });
}
// @__NO_SIDE_EFFECTS__
function _uuid(Class2, params) {
  return new Class2({
    type: "string",
    format: "uuid",
    check: "string_format",
    abort: false,
    ...normalizeParams(params)
  });
}
// @__NO_SIDE_EFFECTS__
function _uuidv4(Class2, params) {
  return new Class2({
    type: "string",
    format: "uuid",
    check: "string_format",
    abort: false,
    version: "v4",
    ...normalizeParams(params)
  });
}
// @__NO_SIDE_EFFECTS__
function _uuidv6(Class2, params) {
  return new Class2({
    type: "string",
    format: "uuid",
    check: "string_format",
    abort: false,
    version: "v6",
    ...normalizeParams(params)
  });
}
// @__NO_SIDE_EFFECTS__
function _uuidv7(Class2, params) {
  return new Class2({
    type: "string",
    format: "uuid",
    check: "string_format",
    abort: false,
    version: "v7",
    ...normalizeParams(params)
  });
}
// @__NO_SIDE_EFFECTS__
function _url(Class2, params) {
  return new Class2({
    type: "string",
    format: "url",
    check: "string_format",
    abort: false,
    ...normalizeParams(params)
  });
}
// @__NO_SIDE_EFFECTS__
function _emoji2(Class2, params) {
  return new Class2({
    type: "string",
    format: "emoji",
    check: "string_format",
    abort: false,
    ...normalizeParams(params)
  });
}
// @__NO_SIDE_EFFECTS__
function _nanoid(Class2, params) {
  return new Class2({
    type: "string",
    format: "nanoid",
    check: "string_format",
    abort: false,
    ...normalizeParams(params)
  });
}
// @__NO_SIDE_EFFECTS__
function _cuid(Class2, params) {
  return new Class2({
    type: "string",
    format: "cuid",
    check: "string_format",
    abort: false,
    ...normalizeParams(params)
  });
}
// @__NO_SIDE_EFFECTS__
function _cuid2(Class2, params) {
  return new Class2({
    type: "string",
    format: "cuid2",
    check: "string_format",
    abort: false,
    ...normalizeParams(params)
  });
}
// @__NO_SIDE_EFFECTS__
function _ulid(Class2, params) {
  return new Class2({
    type: "string",
    format: "ulid",
    check: "string_format",
    abort: false,
    ...normalizeParams(params)
  });
}
// @__NO_SIDE_EFFECTS__
function _xid(Class2, params) {
  return new Class2({
    type: "string",
    format: "xid",
    check: "string_format",
    abort: false,
    ...normalizeParams(params)
  });
}
// @__NO_SIDE_EFFECTS__
function _ksuid(Class2, params) {
  return new Class2({
    type: "string",
    format: "ksuid",
    check: "string_format",
    abort: false,
    ...normalizeParams(params)
  });
}
// @__NO_SIDE_EFFECTS__
function _ipv4(Class2, params) {
  return new Class2({
    type: "string",
    format: "ipv4",
    check: "string_format",
    abort: false,
    ...normalizeParams(params)
  });
}
// @__NO_SIDE_EFFECTS__
function _ipv6(Class2, params) {
  return new Class2({
    type: "string",
    format: "ipv6",
    check: "string_format",
    abort: false,
    ...normalizeParams(params)
  });
}
// @__NO_SIDE_EFFECTS__
function _cidrv4(Class2, params) {
  return new Class2({
    type: "string",
    format: "cidrv4",
    check: "string_format",
    abort: false,
    ...normalizeParams(params)
  });
}
// @__NO_SIDE_EFFECTS__
function _cidrv6(Class2, params) {
  return new Class2({
    type: "string",
    format: "cidrv6",
    check: "string_format",
    abort: false,
    ...normalizeParams(params)
  });
}
// @__NO_SIDE_EFFECTS__
function _base64(Class2, params) {
  return new Class2({
    type: "string",
    format: "base64",
    check: "string_format",
    abort: false,
    ...normalizeParams(params)
  });
}
// @__NO_SIDE_EFFECTS__
function _base64url(Class2, params) {
  return new Class2({
    type: "string",
    format: "base64url",
    check: "string_format",
    abort: false,
    ...normalizeParams(params)
  });
}
// @__NO_SIDE_EFFECTS__
function _e164(Class2, params) {
  return new Class2({
    type: "string",
    format: "e164",
    check: "string_format",
    abort: false,
    ...normalizeParams(params)
  });
}
// @__NO_SIDE_EFFECTS__
function _jwt(Class2, params) {
  return new Class2({
    type: "string",
    format: "jwt",
    check: "string_format",
    abort: false,
    ...normalizeParams(params)
  });
}
// @__NO_SIDE_EFFECTS__
function _isoDateTime(Class2, params) {
  return new Class2({
    type: "string",
    format: "datetime",
    check: "string_format",
    offset: false,
    local: false,
    precision: null,
    ...normalizeParams(params)
  });
}
// @__NO_SIDE_EFFECTS__
function _isoDate(Class2, params) {
  return new Class2({
    type: "string",
    format: "date",
    check: "string_format",
    ...normalizeParams(params)
  });
}
// @__NO_SIDE_EFFECTS__
function _isoTime(Class2, params) {
  return new Class2({
    type: "string",
    format: "time",
    check: "string_format",
    precision: null,
    ...normalizeParams(params)
  });
}
// @__NO_SIDE_EFFECTS__
function _isoDuration(Class2, params) {
  return new Class2({
    type: "string",
    format: "duration",
    check: "string_format",
    ...normalizeParams(params)
  });
}
// @__NO_SIDE_EFFECTS__
function _number(Class2, params) {
  return new Class2(snapshotChecks({ type: "number", checks: [], ...normalizeParams(params) }));
}
// @__NO_SIDE_EFFECTS__
function _int(Class2, params) {
  return new Class2({
    type: "number",
    check: "number_format",
    abort: false,
    format: "safeint",
    ...normalizeParams(params)
  });
}
// @__NO_SIDE_EFFECTS__
function _boolean(Class2, params) {
  return new Class2({
    type: "boolean",
    ...normalizeParams(params)
  });
}
// @__NO_SIDE_EFFECTS__
function _null2(Class2, params) {
  return new Class2({
    type: "null",
    ...normalizeParams(params)
  });
}
// @__NO_SIDE_EFFECTS__
function _unknown(Class2) {
  return new Class2({
    type: "unknown"
  });
}
// @__NO_SIDE_EFFECTS__
function _never(Class2, params) {
  return new Class2({
    type: "never",
    ...normalizeParams(params)
  });
}
// @__NO_SIDE_EFFECTS__
function _lt(value, params) {
  return new $ZodCheckLessThan({
    check: "less_than",
    ...normalizeParams(params),
    value,
    inclusive: false
  });
}
// @__NO_SIDE_EFFECTS__
function _lte(value, params) {
  return new $ZodCheckLessThan({
    check: "less_than",
    ...normalizeParams(params),
    value,
    inclusive: true
  });
}
// @__NO_SIDE_EFFECTS__
function _gt(value, params) {
  return new $ZodCheckGreaterThan({
    check: "greater_than",
    ...normalizeParams(params),
    value,
    inclusive: false
  });
}
// @__NO_SIDE_EFFECTS__
function _gte(value, params) {
  return new $ZodCheckGreaterThan({
    check: "greater_than",
    ...normalizeParams(params),
    value,
    inclusive: true
  });
}
// @__NO_SIDE_EFFECTS__
function _multipleOf(value, params) {
  return new $ZodCheckMultipleOf({
    check: "multiple_of",
    ...normalizeParams(params),
    value
  });
}
// @__NO_SIDE_EFFECTS__
function _maxLength(maximum, params) {
  const ch = new $ZodCheckMaxLength({
    check: "max_length",
    ...normalizeParams(params),
    maximum
  });
  return ch;
}
// @__NO_SIDE_EFFECTS__
function _minLength(minimum, params) {
  return new $ZodCheckMinLength({
    check: "min_length",
    ...normalizeParams(params),
    minimum
  });
}
// @__NO_SIDE_EFFECTS__
function _length2(length, params) {
  return new $ZodCheckLengthEquals({
    check: "length_equals",
    ...normalizeParams(params),
    length
  });
}
// @__NO_SIDE_EFFECTS__
function _regex(pattern, params) {
  return new $ZodCheckRegex({
    check: "string_format",
    format: "regex",
    ...normalizeParams(params),
    pattern
  });
}
// @__NO_SIDE_EFFECTS__
function _lowercase(params) {
  return new $ZodCheckLowerCase({
    check: "string_format",
    format: "lowercase",
    ...normalizeParams(params)
  });
}
// @__NO_SIDE_EFFECTS__
function _uppercase(params) {
  return new $ZodCheckUpperCase({
    check: "string_format",
    format: "uppercase",
    ...normalizeParams(params)
  });
}
// @__NO_SIDE_EFFECTS__
function _includes(includes, params) {
  return new $ZodCheckIncludes({
    check: "string_format",
    format: "includes",
    ...normalizeParams(params),
    includes
  });
}
// @__NO_SIDE_EFFECTS__
function _startsWith(prefix, params) {
  return new $ZodCheckStartsWith({
    check: "string_format",
    format: "starts_with",
    ...normalizeParams(params),
    prefix
  });
}
// @__NO_SIDE_EFFECTS__
function _endsWith(suffix, params) {
  return new $ZodCheckEndsWith({
    check: "string_format",
    format: "ends_with",
    ...normalizeParams(params),
    suffix
  });
}
// @__NO_SIDE_EFFECTS__
function _overwrite(tx) {
  return new $ZodCheckOverwrite({
    check: "overwrite",
    tx
  });
}
// @__NO_SIDE_EFFECTS__
function _normalize(form) {
  return /* @__PURE__ */ _overwrite((input) => input.normalize(form));
}
// @__NO_SIDE_EFFECTS__
function _trim() {
  return /* @__PURE__ */ _overwrite((input) => input.trim());
}
// @__NO_SIDE_EFFECTS__
function _toLowerCase() {
  return /* @__PURE__ */ _overwrite((input) => input.toLowerCase());
}
// @__NO_SIDE_EFFECTS__
function _toUpperCase() {
  return /* @__PURE__ */ _overwrite((input) => input.toUpperCase());
}
// @__NO_SIDE_EFFECTS__
function _slugify() {
  return /* @__PURE__ */ _overwrite((input) => slugify(input));
}
// @__NO_SIDE_EFFECTS__
function _array(Class2, element, params) {
  return new Class2({
    type: "array",
    element,
    // get element() {
    //   return element;
    // },
    ...normalizeParams(params)
  });
}
// @__NO_SIDE_EFFECTS__
function _refine(Class2, fn, _params) {
  const schema = new Class2({
    type: "custom",
    check: "custom",
    fn,
    ...normalizeParams(_params)
  });
  return schema;
}
// @__NO_SIDE_EFFECTS__
function _superRefine(fn, params) {
  const ch = /* @__PURE__ */ _check((payload) => {
    payload.addIssue = (issue2) => {
      if (typeof issue2 === "string") {
        payload.issues.push(issue(issue2, payload.value, ch._zod.def));
      } else {
        const _issue = issue2;
        if (_issue.fatal)
          _issue.continue = false;
        _issue.code ?? (_issue.code = "custom");
        if (!("input" in _issue))
          _issue.input = payload.value;
        _issue.inst ?? (_issue.inst = ch);
        _issue.continue ?? (_issue.continue = !ch._zod.def.abort);
        payload.issues.push(issue(_issue));
      }
    };
    return fn(payload.value, payload);
  }, params);
  return ch;
}
// @__NO_SIDE_EFFECTS__
function _check(fn, params) {
  const ch = new $ZodCheck({
    check: "custom",
    ...normalizeParams(params)
  });
  ch._zod.check = fn;
  return ch;
}

// node_modules/zod/v4/core/to-json-schema.js
function assignProps(target, ...sources) {
  for (const source of sources) {
    for (const key of Reflect.ownKeys(source)) {
      if (Object.prototype.propertyIsEnumerable.call(source, key)) {
        assignProp(target, key, source[key]);
      }
    }
  }
  return target;
}
function initializeContext(params) {
  let target = params?.target ?? "draft-2020-12";
  if (target === "draft-4")
    target = "draft-04";
  if (target === "draft-7")
    target = "draft-07";
  return {
    processors: params.processors ?? {},
    metadataRegistry: params?.metadata ?? globalRegistry,
    target,
    unrepresentable: params?.unrepresentable ?? "throw",
    override: params?.override ?? (() => {
    }),
    io: params?.io ?? "output",
    counter: 0,
    seen: /* @__PURE__ */ new Map(),
    sharedDefsExtractedFor: void 0,
    sharedEmitDoneFor: void 0,
    cycles: params?.cycles ?? "ref",
    reused: params?.reused ?? "inline",
    intersections: [],
    deferred: [],
    external: params?.external ?? void 0
  };
}
function handleUnrepresentable(schema, ctx, json, params, message) {
  const result = typeof ctx.unrepresentable === "function" ? ctx.unrepresentable({ zodSchema: schema, path: params.path, message }) : ctx.unrepresentable;
  if (result === "any")
    return false;
  if (result === void 0 || result === "throw")
    throw new Error(message);
  Object.assign(json, result);
  return true;
}
function processSchema(schema, ctx, _params = { path: [], schemaPath: [] }) {
  var _a3;
  const def = schema._zod.def;
  const seen = ctx.seen.get(schema);
  if (seen) {
    seen.count++;
    const isCycle = _params.schemaPath.includes(schema);
    if (isCycle) {
      seen.cycle = _params.path;
    }
    return seen.schema;
  }
  const result = { schema: {}, count: 1, cycle: void 0, path: _params.path };
  ctx.seen.set(schema, result);
  ctx.sharedDefsExtractedFor = void 0;
  ctx.sharedEmitDoneFor = void 0;
  const overrideSchema = schema._zod.toJSONSchema?.();
  if (overrideSchema) {
    result.schema = overrideSchema;
  } else {
    const params = {
      ..._params,
      schemaPath: [..._params.schemaPath, schema],
      path: _params.path
    };
    if (schema._zod.processJSONSchema) {
      schema._zod.processJSONSchema(ctx, result.schema, params);
    } else {
      const _json = result.schema;
      const processor = ctx.processors[def.type];
      if (!processor) {
        throw new Error(`[toJSONSchema]: Non-representable type encountered: ${def.type}`);
      }
      processor(schema, ctx, _json, params);
    }
    const parent = schema._zod.parent;
    if (parent) {
      if (!result.ref)
        result.ref = parent;
      processSchema(parent, ctx, params);
      ctx.seen.get(parent).isParent = true;
    }
  }
  const meta2 = ctx.metadataRegistry.get(schema);
  if (meta2)
    assignProps(result.schema, meta2);
  if (ctx.io === "input" && isTransforming(schema)) {
    delete result.schema.examples;
    delete result.schema.default;
  }
  if (ctx.io === "input" && "_prefault" in result.schema)
    (_a3 = result.schema).default ?? (_a3.default = result.schema._prefault);
  delete result.schema._prefault;
  const _result = ctx.seen.get(schema);
  return _result.schema;
}
function encodeJSONPointerSegment(segment) {
  return segment.replace(/~/g, "~0").replace(/\//g, "~1");
}
function extractDefs(ctx, schema) {
  const root = ctx.seen.get(schema);
  if (!root)
    throw new Error("Unprocessed schema. This is a bug in Zod.");
  if (ctx.external && ctx.sharedDefsExtractedFor === ctx.external)
    return;
  const idToSchema = /* @__PURE__ */ new Map();
  for (const entry of ctx.seen.entries()) {
    const id = ctx.metadataRegistry.get(entry[0])?.id;
    if (id) {
      const existing = idToSchema.get(id);
      if (existing && existing !== entry[0]) {
        throw new Error(`Duplicate schema id "${id}" detected during JSON Schema conversion. Two different schemas cannot share the same id when converted together.`);
      }
      idToSchema.set(id, entry[0]);
    }
  }
  const makeURI = (entry) => {
    const defsSegment = ctx.target === "draft-2020-12" ? "$defs" : "definitions";
    if (ctx.external) {
      const externalId = ctx.external.registry.get(entry[0])?.id;
      const uriGenerator = ctx.external.uri ?? ((id2) => id2);
      if (externalId) {
        return { ref: uriGenerator(externalId) };
      }
      const id = entry[1].defId ?? entry[1].schema.id ?? `schema${ctx.counter++}`;
      entry[1].defId = id;
      return { defId: id, ref: `${uriGenerator("__shared")}#/${defsSegment}/${encodeJSONPointerSegment(id)}` };
    }
    const uriPrefix = `#`;
    const defUriPrefix = `${uriPrefix}/${defsSegment}/`;
    if (entry[1] === root && !entry[1].schema.id) {
      return { ref: uriPrefix };
    }
    const defId = entry[1].schema.id ?? `__schema${ctx.counter++}`;
    return { defId, ref: defUriPrefix + encodeJSONPointerSegment(defId) };
  };
  const extractToDef = (entry) => {
    if (entry[1].schema.$ref) {
      return;
    }
    const seen = entry[1];
    const { ref, defId } = makeURI(entry);
    seen.def = { ...seen.schema };
    if (defId)
      seen.defId = defId;
    const schema2 = seen.schema;
    for (const key in schema2) {
      delete schema2[key];
    }
    schema2.$ref = ref;
  };
  if (ctx.cycles === "throw") {
    for (const entry of ctx.seen.entries()) {
      const seen = entry[1];
      if (seen.cycle) {
        throw new Error(`Cycle detected: #/${seen.cycle?.join("/")}/<root>

Set the \`cycles\` parameter to \`"ref"\` to resolve cyclical schemas with defs.`);
      }
    }
  }
  for (const entry of ctx.seen.entries()) {
    const seen = entry[1];
    if (schema === entry[0]) {
      extractToDef(entry);
      continue;
    }
    if (ctx.external) {
      const ext = ctx.external.registry.get(entry[0])?.id;
      if (schema !== entry[0] && ext) {
        extractToDef(entry);
        continue;
      }
    }
    const id = ctx.metadataRegistry.get(entry[0])?.id;
    if (id) {
      extractToDef(entry);
      continue;
    }
    if (seen.cycle) {
      extractToDef(entry);
      continue;
    }
    if (seen.count > 1) {
      if (ctx.reused === "ref") {
        extractToDef(entry);
      }
    }
  }
  if (ctx.external)
    ctx.sharedDefsExtractedFor = ctx.external;
}
function compactTypeUnion(schema) {
  const options = schema.anyOf;
  if (!Array.isArray(options) || options.length === 0 || schema.type !== void 0)
    return;
  const types = [];
  for (const option of options) {
    if (!option || typeof option !== "object")
      return;
    compactTypeUnion(option);
    const keys = Object.keys(option);
    if (keys.length !== 1 || keys[0] !== "type")
      return;
    const type = option.type;
    for (const member of Array.isArray(type) ? type : [type]) {
      if (typeof member !== "string")
        return;
      if (!types.includes(member))
        types.push(member);
    }
  }
  delete schema.anyOf;
  schema.type = types.length === 1 ? types[0] : types;
}
var FOLDABLE_KEYS = /* @__PURE__ */ new Set(["type", "properties", "required", "additionalProperties"]);
var UNION_KEYS = ["oneOf", "anyOf"];
function undeclaredConstraint(member) {
  const extra = member.additionalProperties;
  if (extra === void 0 || extra === false || typeof extra !== "object" || extra === null)
    return null;
  return Object.keys(extra).length ? extra : null;
}
function foldObjects(members2) {
  const objects = [];
  for (const member of members2) {
    if (typeof member !== "object" || member.type !== "object")
      return null;
    for (const key in member) {
      if (!FOLDABLE_KEYS.has(key))
        return null;
    }
    objects.push(member);
  }
  const properties = {};
  const required2 = /* @__PURE__ */ new Set();
  for (const object2 of objects) {
    for (const key in object2.properties) {
      if (Object.prototype.hasOwnProperty.call(properties, key))
        continue;
      const parts = [];
      for (const other of objects) {
        const part = other.properties?.[key] ?? undeclaredConstraint(other);
        if (part === null || part === void 0)
          continue;
        if (!parts.some((seen) => JSON.stringify(seen) === JSON.stringify(part)))
          parts.push(part);
      }
      const merged = parts.length === 1 ? parts[0] : foldObjects(parts) ?? { allOf: parts };
      assignProp(properties, key, merged);
    }
    for (const key of object2.required ?? [])
      required2.add(key);
  }
  const folded2 = { type: "object", properties };
  if (required2.size)
    folded2.required = [...required2];
  if (objects.every((object2) => object2.additionalProperties === false)) {
    folded2.additionalProperties = false;
  } else {
    const constraints = [];
    for (const object2 of objects) {
      const constraint = undeclaredConstraint(object2);
      if (constraint && !constraints.some((seen) => JSON.stringify(seen) === JSON.stringify(constraint)))
        constraints.push(constraint);
    }
    if (constraints.length === 1)
      folded2.additionalProperties = constraints[0];
    else if (constraints.length > 1)
      folded2.additionalProperties = { allOf: constraints };
  }
  return folded2;
}
function foldIntersection(json) {
  const allOf = json.allOf;
  if (!Array.isArray(allOf) || allOf.length < 2)
    return;
  for (const key of FOLDABLE_KEYS)
    if (key in json)
      return;
  const unions = allOf.filter((m) => UNION_KEYS.some((k) => Array.isArray(m[k])));
  let folded2 = null;
  if (!unions.length) {
    folded2 = foldObjects(allOf);
  } else {
    const union2 = unions[0];
    const keyword = UNION_KEYS.find((k) => Array.isArray(union2[k]));
    if (Object.keys(union2).length !== 1)
      return;
    const rest = allOf.filter((m) => m !== union2);
    const branches = union2[keyword].map((branch) => foldObjects([...rest, branch]));
    if (branches.some((b) => !b))
      return;
    folded2 = { [keyword]: branches };
  }
  if (!folded2)
    return;
  delete json.allOf;
  assignProps(json, folded2);
}
function finalize(ctx, schema) {
  const root = ctx.seen.get(schema);
  if (!root)
    throw new Error("Unprocessed schema. This is a bug in Zod.");
  const flattenRef = (zodSchema) => {
    const seen = ctx.seen.get(zodSchema);
    if (seen.ref === null)
      return;
    const schema2 = seen.def ?? seen.schema;
    const _cached = { ...schema2 };
    const ref = seen.ref;
    seen.ref = null;
    if (ref) {
      flattenRef(ref);
      const refSeen = ctx.seen.get(ref);
      const refSchema = refSeen.schema;
      if (refSchema.$ref && (ctx.target === "draft-07" || ctx.target === "draft-04" || ctx.target === "openapi-3.0")) {
        schema2.allOf = schema2.allOf ?? [];
        schema2.allOf.push(refSchema);
      } else {
        assignProps(schema2, refSchema);
      }
      assignProps(schema2, _cached);
      const isParentRef = zodSchema._zod.parent === ref;
      if (isParentRef) {
        for (const key in schema2) {
          if (key === "$ref" || key === "allOf")
            continue;
          if (!(key in _cached)) {
            delete schema2[key];
          }
        }
      }
      if (refSchema.$ref && refSeen.def) {
        for (const key in schema2) {
          if (key === "$ref" || key === "allOf")
            continue;
          if (key in refSeen.def && JSON.stringify(schema2[key]) === JSON.stringify(refSeen.def[key])) {
            delete schema2[key];
          }
        }
      }
    }
    const parent = zodSchema._zod.parent;
    if (parent && parent !== ref) {
      flattenRef(parent);
      const parentSeen = ctx.seen.get(parent);
      if (parentSeen?.schema.$ref) {
        schema2.$ref = parentSeen.schema.$ref;
        if (parentSeen.def) {
          for (const key in schema2) {
            if (key === "$ref" || key === "allOf")
              continue;
            if (key in parentSeen.def && JSON.stringify(schema2[key]) === JSON.stringify(parentSeen.def[key])) {
              delete schema2[key];
            }
          }
        }
      }
    }
    ctx.override({
      zodSchema,
      jsonSchema: schema2,
      path: seen.path ?? []
    });
  };
  if (!ctx.external || ctx.sharedEmitDoneFor !== ctx.external) {
    for (const entry of [...ctx.seen.entries()].reverse()) {
      flattenRef(entry[0]);
    }
    if (ctx.target !== "openapi-3.0") {
      for (const entry of ctx.seen.entries()) {
        compactTypeUnion(entry[1].def ?? entry[1].schema);
      }
    }
    for (const rewrite of ctx.deferred)
      rewrite();
    if (ctx.intersections.length) {
      const carriers = /* @__PURE__ */ new Map();
      for (const seen of ctx.seen.values()) {
        for (const json of [seen.schema, seen.def]) {
          const allOf = json?.allOf;
          if (!Array.isArray(allOf))
            continue;
          const existing = carriers.get(allOf);
          if (existing)
            existing.push(json);
          else
            carriers.set(allOf, [json]);
        }
      }
      for (const allOf of ctx.intersections) {
        for (const json of carriers.get(allOf) ?? [])
          foldIntersection(json);
      }
    }
  }
  const result = {};
  if (ctx.target === "draft-2020-12") {
    result.$schema = "https://json-schema.org/draft/2020-12/schema";
  } else if (ctx.target === "draft-07") {
    result.$schema = "http://json-schema.org/draft-07/schema#";
  } else if (ctx.target === "draft-04") {
    result.$schema = "http://json-schema.org/draft-04/schema#";
  } else if (ctx.target === "openapi-3.0") {
  } else {
  }
  if (ctx.external?.uri) {
    const id = ctx.external.registry.get(schema)?.id;
    if (!id)
      throw new Error("Schema is missing an `id` property");
    result.$id = ctx.external.uri(id);
  }
  assignProps(result, root.defId ? root.schema : root.def ?? root.schema);
  const rootMetaId = ctx.metadataRegistry.get(schema)?.id;
  if (rootMetaId !== void 0 && result.id === rootMetaId)
    delete result.id;
  const defs = ctx.external?.defs ?? {};
  if (!ctx.external || ctx.sharedEmitDoneFor !== ctx.external) {
    for (const entry of ctx.seen.entries()) {
      const seen = entry[1];
      if (seen.def && seen.defId) {
        if (seen.def.id === seen.defId)
          delete seen.def.id;
        assignProp(defs, seen.defId, seen.def);
      }
    }
  }
  if (ctx.external)
    ctx.sharedEmitDoneFor = ctx.external;
  if (ctx.external) {
  } else {
    if (Object.keys(defs).length > 0) {
      if (ctx.target === "draft-2020-12") {
        result.$defs = defs;
      } else {
        result.definitions = defs;
      }
    }
  }
  try {
    const finalized = JSON.parse(JSON.stringify(result));
    Object.defineProperty(finalized, "~standard", {
      value: {
        ...schema["~standard"],
        jsonSchema: {
          input: createStandardJSONSchemaMethod(schema, "input", ctx.processors),
          output: createStandardJSONSchemaMethod(schema, "output", ctx.processors)
        }
      },
      enumerable: false,
      writable: false
    });
    return finalized;
  } catch (_err) {
    throw new Error("Error converting schema to JSON.");
  }
}
function isTransforming(_schema, _ctx) {
  const ctx = _ctx ?? { seen: /* @__PURE__ */ new Set() };
  if (ctx.seen.has(_schema))
    return false;
  ctx.seen.add(_schema);
  const def = _schema._zod.def;
  if (def.type === "transform")
    return true;
  if (def.type === "array")
    return isTransforming(def.element, ctx);
  if (def.type === "set")
    return isTransforming(def.valueType, ctx);
  if (def.type === "lazy")
    return isTransforming(def.getter(), ctx);
  if (def.type === "promise" || def.type === "optional" || def.type === "nonoptional" || def.type === "nullable" || def.type === "readonly" || def.type === "default" || def.type === "prefault" || def.type === "catch") {
    return isTransforming(def.innerType, ctx);
  }
  if (def.type === "intersection") {
    return isTransforming(def.left, ctx) || isTransforming(def.right, ctx);
  }
  if (def.type === "record" || def.type === "map") {
    return isTransforming(def.keyType, ctx) || isTransforming(def.valueType, ctx);
  }
  if (def.type === "pipe") {
    if (_schema._zod.traits.has("$ZodCodec"))
      return true;
    return isTransforming(def.in, ctx) || isTransforming(def.out, ctx);
  }
  if (def.type === "object") {
    for (const key in def.shape) {
      if (isTransforming(def.shape[key], ctx))
        return true;
    }
    return false;
  }
  if (def.type === "union") {
    for (const option of def.options) {
      if (isTransforming(option, ctx))
        return true;
    }
    return false;
  }
  if (def.type === "tuple") {
    for (const item of def.items) {
      if (isTransforming(item, ctx))
        return true;
    }
    if (def.rest && isTransforming(def.rest, ctx))
      return true;
    return false;
  }
  return false;
}
var createToJSONSchemaMethod = (schema, processors = {}) => (params) => {
  const ctx = initializeContext({ ...params, processors });
  processSchema(schema, ctx);
  extractDefs(ctx, schema);
  return finalize(ctx, schema);
};
var createStandardJSONSchemaMethod = (schema, io, processors = {}) => (params) => {
  const { libraryOptions, target } = params ?? {};
  const ctx = initializeContext({ ...libraryOptions ?? {}, target, io, processors });
  processSchema(schema, ctx);
  extractDefs(ctx, schema);
  return finalize(ctx, schema);
};

// node_modules/zod/v4/core/json-schema-processors.js
var narrowMin = (agg, key, value) => {
  if (agg[key] === void 0 || value > agg[key])
    agg[key] = value;
};
var narrowMax = (agg, key, value) => {
  if (agg[key] === void 0 || value < agg[key])
    agg[key] = value;
};
var narrowBoth = (agg, value) => {
  narrowMin(agg, "minimum", value);
  narrowMax(agg, "maximum", value);
};
var addDivisor = (agg, value) => {
  agg.multipleOf ?? (agg.multipleOf = []);
  if (!agg.multipleOf.includes(value))
    agg.multipleOf.push(value);
};
var addPattern = (agg, pattern) => {
  agg.patterns ?? (agg.patterns = /* @__PURE__ */ new Set());
  agg.patterns.add(pattern);
};
var intersectMime = (agg, mime) => {
  agg.mime = agg.mime ? agg.mime.filter((m) => mime.includes(m)) : [...mime];
};
var setFormat = (agg, format) => {
  agg.format = format;
  if (format.includes("int"))
    agg.isInt = true;
};
var minContributor = (agg, def) => narrowMin(agg, "minimum", def.minimum);
var maxContributor = (agg, def) => narrowMax(agg, "maximum", def.maximum);
var formatContributor = (ranges) => (agg, def) => {
  setFormat(agg, def.format);
  const [minimum, maximum] = ranges[def.format];
  narrowMin(agg, "minimum", minimum);
  narrowMax(agg, "maximum", maximum);
};
var contributors = {
  greater_than: (agg, def) => narrowMin(agg, def.inclusive ? "minimum" : "exclusiveMinimum", def.value),
  less_than: (agg, def) => narrowMax(agg, def.inclusive ? "maximum" : "exclusiveMaximum", def.value),
  multiple_of: (agg, def) => addDivisor(agg, def.value),
  number_format: formatContributor(NUMBER_FORMAT_RANGES),
  bigint_format: formatContributor(BIGINT_FORMAT_RANGES),
  min_length: minContributor,
  max_length: maxContributor,
  length_equals: (agg, def) => narrowBoth(agg, def.length),
  min_size: minContributor,
  max_size: maxContributor,
  size_equals: (agg, def) => narrowBoth(agg, def.size),
  string_format: (agg, def) => {
    setFormat(agg, def.format);
    if (def.pattern)
      addPattern(agg, def.pattern);
    if (def.format === "base64" || def.format === "base64url")
      agg.contentEncoding = def.format;
    if (def.local || def.precision === -1)
      agg.laxFormat = true;
  },
  mime_type: (agg, def) => intersectMime(agg, def.mime)
};
function aggregateChecks(schema) {
  const agg = {};
  const def = schema._zod.def;
  const list3 = schema._zod.traits.has("$ZodCheck") ? [schema, ...def.checks ?? []] : def.checks ?? [];
  for (const ch of list3)
    contributors[ch._zod.def.check]?.(agg, ch._zod.def);
  const bag = schema._zod.bag;
  if (bag.minimum !== void 0)
    narrowMin(agg, "minimum", bag.minimum);
  if (bag.exclusiveMinimum !== void 0)
    narrowMin(agg, "exclusiveMinimum", bag.exclusiveMinimum);
  if (bag.maximum !== void 0)
    narrowMax(agg, "maximum", bag.maximum);
  if (bag.exclusiveMaximum !== void 0)
    narrowMax(agg, "exclusiveMaximum", bag.exclusiveMaximum);
  if (bag.multipleOf !== void 0)
    addDivisor(agg, bag.multipleOf);
  if (bag.format !== void 0) {
    agg.format ?? (agg.format = bag.format);
    if (bag.format.includes("int"))
      agg.isInt = true;
  }
  if (bag.mime)
    intersectMime(agg, bag.mime);
  for (const pattern of bag.patterns ?? [])
    addPattern(agg, pattern);
  return agg;
}
var formatMap = {
  guid: "uuid",
  url: "uri",
  datetime: "date-time",
  json_string: "json-string",
  regex: ""
  // do not set
};
var exactPatterns = /* @__PURE__ */ new Map([
  [base64Charset, base64],
  [base64urlCharset, base64url]
]);
var exactPattern = (p) => exactPatterns.get(p) ?? p;
var stringProcessor = (schema, ctx, _json, _params) => {
  const json = _json;
  json.type = "string";
  const { minimum, maximum, format, patterns, contentEncoding, laxFormat } = aggregateChecks(schema);
  if (typeof minimum === "number")
    json.minLength = minimum;
  if (typeof maximum === "number")
    json.maxLength = maximum;
  if (format) {
    json.format = formatMap[format] ?? format;
    if (json.format === "")
      delete json.format;
    if (format === "time" || laxFormat) {
      delete json.format;
    }
  }
  if (contentEncoding)
    json.contentEncoding = contentEncoding;
  if (patterns && patterns.size > 0) {
    const patternList = [...patterns].map(exactPattern);
    if (patternList.length === 1)
      json.pattern = patternList[0].source;
    else if (patternList.length > 1) {
      json.allOf = [
        ...patternList.map((regex) => ({
          ...ctx.target === "draft-07" || ctx.target === "draft-04" || ctx.target === "openapi-3.0" ? { type: "string" } : {},
          pattern: regex.source
        }))
      ];
    }
  }
};
var numberProcessor = (schema, ctx, _json, params) => {
  const json = _json;
  const { minimum, maximum, multipleOf, exclusiveMaximum, exclusiveMinimum, isInt } = aggregateChecks(schema);
  json.type = isInt ? "integer" : "number";
  const exMin = typeof exclusiveMinimum === "number" && exclusiveMinimum >= (minimum ?? Number.NEGATIVE_INFINITY);
  const exMax = typeof exclusiveMaximum === "number" && exclusiveMaximum <= (maximum ?? Number.POSITIVE_INFINITY);
  const legacy = ctx.target === "draft-04" || ctx.target === "openapi-3.0";
  if (exMin) {
    if (legacy) {
      json.minimum = exclusiveMinimum;
      json.exclusiveMinimum = true;
    } else {
      json.exclusiveMinimum = exclusiveMinimum;
    }
  } else if (typeof minimum === "number") {
    json.minimum = minimum;
  }
  if (exMax) {
    if (legacy) {
      json.maximum = exclusiveMaximum;
      json.exclusiveMaximum = true;
    } else {
      json.exclusiveMaximum = exclusiveMaximum;
    }
  } else if (typeof maximum === "number") {
    json.maximum = maximum;
  }
  if (multipleOf) {
    const divisors = /* @__PURE__ */ new Set();
    for (const divisor of multipleOf) {
      if (Number.isFinite(divisor) && divisor !== 0)
        divisors.add(Math.abs(divisor));
      else
        handleUnrepresentable(schema, ctx, json, params, `A multipleOf divisor of ${divisor} cannot be represented in JSON Schema`);
    }
    const [first, ...rest] = divisors;
    if (first !== void 0)
      json.multipleOf = first;
    if (rest.length)
      json.allOf = [...json.allOf ?? [], ...rest.map((m) => ({ multipleOf: m }))];
  }
};
var booleanProcessor = (_schema, _ctx, json, _params) => {
  json.type = "boolean";
};
var nullProcessor = (_schema, ctx, json, _params) => {
  if (ctx.target === "openapi-3.0") {
    json.type = "string";
    json.nullable = true;
    json.enum = [null];
  } else {
    json.type = "null";
  }
};
var neverProcessor = (_schema, _ctx, json, _params) => {
  json.not = {};
};
var unknownProcessor = (_schema, _ctx, _json, _params) => {
};
var enumProcessor = (schema, _ctx, json, _params) => {
  const def = schema._zod.def;
  const values = getEnumValues(def.entries);
  if (values.length === 0) {
    json.not = {};
    return;
  }
  if (values.every((v) => typeof v === "number"))
    json.type = "number";
  if (values.every((v) => typeof v === "string"))
    json.type = "string";
  json.enum = values;
};
var literalProcessor = (schema, ctx, json, params) => {
  const def = schema._zod.def;
  if (def.values.length === 0) {
    json.not = {};
    return;
  }
  const vals = [];
  for (const val of def.values) {
    if (val === void 0) {
      if (handleUnrepresentable(schema, ctx, json, params, "Literal `undefined` cannot be represented in JSON Schema"))
        return;
    } else if (typeof val === "bigint") {
      if (handleUnrepresentable(schema, ctx, json, params, "BigInt literals cannot be represented in JSON Schema"))
        return;
      vals.push(Number(val));
    } else {
      vals.push(val);
    }
  }
  if (vals.length === 0) {
  } else if (vals.length === 1) {
    const val = vals[0];
    json.type = val === null ? "null" : typeof val;
    if (ctx.target === "draft-04" || ctx.target === "openapi-3.0") {
      json.enum = [val];
    } else {
      json.const = val;
    }
  } else {
    if (vals.every((v) => typeof v === "number"))
      json.type = "number";
    if (vals.every((v) => typeof v === "string"))
      json.type = "string";
    if (vals.every((v) => typeof v === "boolean"))
      json.type = "boolean";
    if (vals.every((v) => v === null))
      json.type = "null";
    json.enum = vals;
  }
};
var customProcessor = (schema, ctx, json, params) => {
  handleUnrepresentable(schema, ctx, json, params, "Custom types cannot be represented in JSON Schema");
};
var transformProcessor = (schema, ctx, json, params) => {
  handleUnrepresentable(schema, ctx, json, params, "Transforms cannot be represented in JSON Schema");
};
var arrayProcessor = (schema, ctx, _json, params) => {
  const json = _json;
  const def = schema._zod.def;
  const { minimum, maximum } = aggregateChecks(schema);
  if (typeof minimum === "number")
    json.minItems = minimum;
  if (typeof maximum === "number")
    json.maxItems = maximum;
  json.type = "array";
  json.items = processSchema(def.element, ctx, {
    ...params,
    path: [...params.path, "items"]
  });
};
function inputOptin(schema) {
  const def = schema._zod.def;
  if (def.type === "pipe" && def.in._zod.traits.has("$ZodTransform")) {
    return inputOptin(def.out);
  }
  if (def.type === "catch") {
    return inputOptin(def.innerType);
  }
  return schema._zod.optin;
}
var objectProcessor = (schema, ctx, _json, params) => {
  const json = _json;
  const def = schema._zod.def;
  const shape = def.shape;
  const symbolKeys = Object.getOwnPropertySymbols(shape);
  if (symbolKeys.length && handleUnrepresentable(schema, ctx, json, params, "Symbol keys cannot be represented in JSON Schema")) {
    return;
  }
  json.type = "object";
  json.properties = {};
  for (const key in shape) {
    assignProp(json.properties, key, processSchema(shape[key], ctx, {
      ...params,
      path: [...params.path, "properties", key]
    }));
  }
  const requiredKeys = [];
  for (const key of Object.keys(shape)) {
    const field = def.shape[key];
    if (ctx.io === "input" ? inputOptin(field) === void 0 : field._zod.optout === void 0) {
      requiredKeys.push(key);
    }
  }
  if (requiredKeys.length > 0) {
    json.required = requiredKeys;
  }
  if (def.catchall?._zod.def.type === "never") {
    json.additionalProperties = false;
  } else if (!def.catchall) {
    if (ctx.io === "output")
      json.additionalProperties = false;
  } else if (def.catchall) {
    json.additionalProperties = processSchema(def.catchall, ctx, {
      ...params,
      path: [...params.path, "additionalProperties"]
    });
  }
};
var unionProcessor = (schema, ctx, json, params) => {
  const def = schema._zod.def;
  const isExclusive = def.inclusive === false;
  const options = def.options.map((x, i) => processSchema(x, ctx, {
    ...params,
    path: [...params.path, isExclusive ? "oneOf" : "anyOf", i]
  }));
  if (isExclusive) {
    json.oneOf = options;
  } else {
    json.anyOf = options;
  }
};
var intersectionProcessor = (schema, ctx, json, params) => {
  const def = schema._zod.def;
  const a = processSchema(def.left, ctx, {
    ...params,
    path: [...params.path, "allOf", 0]
  });
  const b = processSchema(def.right, ctx, {
    ...params,
    path: [...params.path, "allOf", 1]
  });
  const isSimpleIntersection = (val) => "allOf" in val && Object.keys(val).length === 1;
  const allOf = [
    ...isSimpleIntersection(a) ? a.allOf : [a],
    ...isSimpleIntersection(b) ? b.allOf : [b]
  ];
  json.allOf = allOf;
  ctx.intersections.push(allOf);
};
function stringifyKeyNames(bySchema, json, visited) {
  if (json.$ref) {
    if (visited.has(json))
      return json;
    visited.add(json);
    const def = bySchema.get(json)?.def;
    if (!def)
      return json;
    const inlined = stringifyKeyNames(bySchema, def, visited);
    return inlined === def ? json : inlined;
  }
  for (const keyword of ["anyOf", "oneOf"]) {
    const branches = json[keyword];
    if (!Array.isArray(branches))
      continue;
    const mapped = branches.map((branch) => stringifyKeyNames(bySchema, branch, visited));
    if (mapped.some((branch, i) => branch !== branches[i]))
      json = { ...json, [keyword]: mapped };
  }
  const types = Array.isArray(json.type) ? json.type : [json.type];
  const numericType = !types.includes("string") && types.some((t) => t === "number" || t === "integer");
  const values = json.enum ?? (json.const !== void 0 ? [json.const] : void 0);
  if (!numericType && !values?.some((v) => typeof v === "number"))
    return json;
  const { minimum, maximum, exclusiveMinimum, exclusiveMaximum, multipleOf, format, id, ...rest } = json;
  if (rest.enum)
    rest.enum = rest.enum.map((v) => typeof v === "number" ? String(v) : v);
  else if (typeof rest.const === "number")
    rest.const = String(rest.const);
  if (!numericType)
    return rest;
  rest.type = "string";
  if (!values)
    rest.pattern = (types.includes("number") ? number : integer).source;
  return rest;
}
var pendingRecords = /* @__PURE__ */ new WeakMap();
function rewriteKeyNames(ctx) {
  const bySchema = /* @__PURE__ */ new Map();
  for (const entry of ctx.seen.values()) {
    if (entry.def && !bySchema.has(entry.schema))
      bySchema.set(entry.schema, entry);
  }
  const rewrites = /* @__PURE__ */ new Map();
  for (const record2 of pendingRecords.get(ctx) ?? []) {
    const seen = ctx.seen.get(record2);
    const names = (seen?.def ?? seen?.schema)?.propertyNames;
    if (!names || names === true || rewrites.has(names))
      continue;
    const rewritten = stringifyKeyNames(bySchema, names, /* @__PURE__ */ new Set());
    if (rewritten !== names)
      rewrites.set(names, rewritten);
  }
  if (!rewrites.size)
    return;
  for (const entry of ctx.seen.values()) {
    for (const carrier of [entry.schema, entry.def]) {
      const rewritten = carrier && rewrites.get(carrier.propertyNames);
      if (rewritten)
        carrier.propertyNames = rewritten;
    }
  }
}
var recordProcessor = (schema, ctx, _json, params) => {
  const json = _json;
  const def = schema._zod.def;
  json.type = "object";
  const keyType = def.keyType;
  const patterns = aggregateChecks(keyType).patterns;
  if (def.mode === "loose" && patterns && patterns.size > 0) {
    const valueSchema = processSchema(def.valueType, ctx, {
      ...params,
      path: [...params.path, "patternProperties", "*"]
    });
    json.patternProperties = {};
    for (const pattern of patterns) {
      assignProp(json.patternProperties, exactPattern(pattern).source, valueSchema);
    }
  } else {
    if (ctx.target === "draft-07" || ctx.target === "draft-2020-12") {
      json.propertyNames = processSchema(def.keyType, ctx, {
        ...params,
        path: [...params.path, "propertyNames"]
      });
      let pending = pendingRecords.get(ctx);
      if (!pending) {
        pending = [];
        pendingRecords.set(ctx, pending);
        ctx.deferred.push(() => rewriteKeyNames(ctx));
      }
      pending.push(schema);
    }
    json.additionalProperties = processSchema(def.valueType, ctx, {
      ...params,
      path: [...params.path, "additionalProperties"]
    });
  }
  const keyValues = keyType._zod.values;
  const omittableOnInput = ctx.io === "input" && inputOptin(def.valueType) !== void 0;
  if (keyValues && !def.partial && !omittableOnInput) {
    const validKeyValues = [...keyValues].filter((v) => typeof v === "string" || typeof v === "number");
    if (validKeyValues.length > 0) {
      json.required = validKeyValues.map(String);
    }
  }
};
var nullableProcessor = (schema, ctx, json, params) => {
  const def = schema._zod.def;
  const inner = processSchema(def.innerType, ctx, params);
  const seen = ctx.seen.get(schema);
  if (ctx.target === "openapi-3.0") {
    seen.ref = def.innerType;
    json.nullable = true;
  } else {
    json.anyOf = [inner, { type: "null" }];
  }
};
var nonoptionalProcessor = (schema, ctx, _json, params) => {
  const def = schema._zod.def;
  processSchema(def.innerType, ctx, params);
  const seen = ctx.seen.get(schema);
  seen.ref = def.innerType;
};
var UNREPRESENTABLE_DEFAULT = /* @__PURE__ */ Symbol();
function serializeDefaultValue(value, schema, ctx, json, params) {
  let unrepresentable = false;
  const serialized = JSON.stringify(value, (_, val) => {
    if (typeof val !== "bigint")
      return val;
    unrepresentable = true;
    return null;
  });
  if (!unrepresentable)
    return JSON.parse(serialized);
  handleUnrepresentable(schema, ctx, json, params, "BigInt defaults cannot be represented in JSON Schema");
  return UNREPRESENTABLE_DEFAULT;
}
var defaultProcessor = (schema, ctx, json, params) => {
  const def = schema._zod.def;
  processSchema(def.innerType, ctx, params);
  const seen = ctx.seen.get(schema);
  seen.ref = def.innerType;
  const value = serializeDefaultValue(def.defaultValue, schema, ctx, json, params);
  if (value !== UNREPRESENTABLE_DEFAULT)
    json.default = value;
};
var prefaultProcessor = (schema, ctx, json, params) => {
  const def = schema._zod.def;
  processSchema(def.innerType, ctx, params);
  const seen = ctx.seen.get(schema);
  seen.ref = def.innerType;
  if (ctx.io !== "input")
    return;
  const value = serializeDefaultValue(def.defaultValue, schema, ctx, json, params);
  if (value !== UNREPRESENTABLE_DEFAULT)
    json._prefault = value;
};
var catchProcessor = (schema, ctx, json, params) => {
  const def = schema._zod.def;
  processSchema(def.innerType, ctx, params);
  const seen = ctx.seen.get(schema);
  seen.ref = def.innerType;
  let catchValue;
  try {
    catchValue = def.catchValue(void 0);
  } catch {
    handleUnrepresentable(schema, ctx, json, params, "Dynamic catch values are not supported in JSON Schema");
    return;
  }
  json.default = catchValue;
};
var pipeProcessor = (schema, ctx, _json, params) => {
  const def = schema._zod.def;
  const inIsTransform = def.in._zod.traits.has("$ZodTransform");
  const innerType = ctx.io === "input" ? inIsTransform ? def.out : def.in : def.out;
  processSchema(innerType, ctx, params);
  const seen = ctx.seen.get(schema);
  seen.ref = innerType;
};
var readonlyProcessor = (schema, ctx, json, params) => {
  const def = schema._zod.def;
  processSchema(def.innerType, ctx, params);
  const seen = ctx.seen.get(schema);
  seen.ref = def.innerType;
  json.readOnly = true;
};
var optionalProcessor = (schema, ctx, _json, params) => {
  const def = schema._zod.def;
  processSchema(def.innerType, ctx, params);
  const seen = ctx.seen.get(schema);
  seen.ref = def.innerType;
};

// node_modules/zod/v4/classic/errors.js
var _installedErrorProtos = /* @__PURE__ */ new WeakSet([Object.prototype, Error.prototype]);
function _lazyMethod(proto, key, make) {
  Object.defineProperty(proto, key, {
    configurable: true,
    enumerable: false,
    get() {
      const value = make(this);
      Object.defineProperty(this, key, { value, configurable: true, writable: true });
      return value;
    },
    set(value) {
      Object.defineProperty(this, key, { value, configurable: true, writable: true });
    }
  });
}
var initializer2 = (inst, issues) => {
  $ZodError.init(inst, issues);
  inst.name = "ZodError";
  const proto = Object.getPrototypeOf(inst);
  if (_installedErrorProtos.has(proto))
    return;
  _installedErrorProtos.add(proto);
  _lazyMethod(proto, "format", (self) => (mapper) => formatError(self, mapper));
  _lazyMethod(proto, "flatten", (self) => (mapper) => flattenError(self, mapper));
  _lazyMethod(proto, "addIssue", (self) => (issue2) => {
    self.issues.push(issue2);
    self.message = JSON.stringify(self.issues, jsonStringifyReplacer, 2);
  });
  _lazyMethod(proto, "addIssues", (self) => (issues2) => {
    self.issues.push(...issues2);
    self.message = JSON.stringify(self.issues, jsonStringifyReplacer, 2);
  });
  Object.defineProperty(proto, "isEmpty", {
    configurable: true,
    enumerable: false,
    get() {
      return this.issues.length === 0;
    }
  });
};
var ZodRealError = /* @__PURE__ */ $constructor("ZodError", initializer2, void 0, {
  Parent: Error
});

// node_modules/zod/v4/classic/parse.js
var parse = /* @__PURE__ */ _parse(ZodRealError);
var parseAsync = /* @__PURE__ */ _parseAsync(ZodRealError);
var safeParse = /* @__PURE__ */ _safeParse(ZodRealError);
var safeParseAsync = /* @__PURE__ */ _safeParseAsync(ZodRealError);
var encode = /* @__PURE__ */ _encode(ZodRealError);
var decode = /* @__PURE__ */ _decode(ZodRealError);
var encodeAsync = /* @__PURE__ */ _encodeAsync(ZodRealError);
var decodeAsync = /* @__PURE__ */ _decodeAsync(ZodRealError);
var safeEncode = /* @__PURE__ */ _safeEncode(ZodRealError);
var safeDecode = /* @__PURE__ */ _safeDecode(ZodRealError);
var safeEncodeAsync = /* @__PURE__ */ _safeEncodeAsync(ZodRealError);
var safeDecodeAsync = /* @__PURE__ */ _safeDecodeAsync(ZodRealError);

// node_modules/zod/v4/classic/schemas.js
function _ensureDefaultLocale() {
  if (!globalConfig.localeError)
    config(en_default());
}
function _ensureDefaultMemoizer() {
  if (!globalConfig.memoizer)
    config({ memoizer: memoizer() });
}
var ZodType = /* @__PURE__ */ $constructor("ZodType", (inst, def) => {
  _ensureDefaultLocale();
  $ZodType.init(inst, def);
  inst.def = def;
  inst.type = def.type;
  return inst;
}, {
  check(...chks) {
    const def = this.def;
    return this.clone(util_exports.mergeDefs(def, {
      checks: [
        ...def.checks ?? [],
        ...chks.map((ch) => typeof ch === "function" ? { _zod: { check: ch, def: { check: "custom" }, onattach: [] } } : ch)
      ]
    }), { parent: true });
  },
  with(...chks) {
    return this.check(...chks);
  },
  clone(def, params) {
    return clone(this, def, params);
  },
  brand() {
    return this;
  },
  register(reg, meta2) {
    reg.add(this, meta2);
    return this;
  },
  refine(check, params) {
    return this.check(refine(check, params));
  },
  superRefine(refinement, params) {
    return this.check(superRefine(refinement, params));
  },
  overwrite(fn) {
    return this.check(_overwrite(fn));
  },
  optional() {
    return optional(this);
  },
  exactOptional() {
    return exactOptional(this);
  },
  nullable() {
    return nullable(this);
  },
  nullish() {
    return optional(nullable(this));
  },
  nonoptional(params) {
    return nonoptional(this, params);
  },
  array() {
    return array(this);
  },
  or(arg) {
    return union([this, arg]);
  },
  and(arg) {
    return intersection(this, arg);
  },
  transform(tx) {
    return pipe(this, transform(tx));
  },
  default(d) {
    return _default(this, d);
  },
  prefault(d) {
    return prefault(this, d);
  },
  catch(params) {
    return _catch(this, params);
  },
  pipe(target) {
    return pipe(this, target);
  },
  readonly() {
    return readonly(this);
  },
  describe(description) {
    const cl = this.clone();
    globalRegistry.add(cl, { description });
    return cl;
  },
  meta(...args) {
    if (args.length === 0)
      return globalRegistry.get(this);
    const cl = this.clone();
    globalRegistry.add(cl, args[0]);
    return cl;
  },
  isOptional() {
    return this.safeParse(void 0).success;
  },
  isNullable() {
    return this.safeParse(null).success;
  },
  apply(fn, ...args) {
    return args.length === 0 ? fn(this) : fn(this, ...args);
  },
  // Overrides core's `~standard` to add `jsonSchema`. Must stay a prototype entry: redefining it per instance demotes instances to dictionary mode.
  get "~standard"() {
    return util_exports.hide(this, "~standard", {
      ...standardProps(this),
      jsonSchema: {
        input: createStandardJSONSchemaMethod(this, "input"),
        output: createStandardJSONSchemaMethod(this, "output")
      }
    });
  },
  set "~standard"(value) {
    util_exports.own(this, "~standard", value);
  },
  parse: function _parse2(data, params) {
    return parse(this, data, params, { callee: _parse2 });
  },
  parseAsync: async function _parseAsync2(data, params) {
    return await parseAsync(this, data, params, { callee: _parseAsync2 });
  },
  safeParse(data, params) {
    return safeParse(this, data, params);
  },
  async safeParseAsync(data, params) {
    return safeParseAsync(this, data, params);
  },
  // `spa` is an alias: same function object as `safeParseAsync`, as before.
  get spa() {
    return this?.safeParseAsync;
  },
  set spa(value) {
    util_exports.own(this, "spa", value);
  },
  validate(data, params) {
    return validate(this, data, params);
  },
  validateAsync(data, params) {
    return validateAsync(this, data, params);
  },
  encode: function _encode2(data, params) {
    return encode(this, data, params, { callee: _encode2 });
  },
  decode: function _decode2(data, params) {
    return decode(this, data, params, { callee: _decode2 });
  },
  encodeAsync: async function _encodeAsync2(data, params) {
    return await encodeAsync(this, data, params, { callee: _encodeAsync2 });
  },
  decodeAsync: async function _decodeAsync2(data, params) {
    return await decodeAsync(this, data, params, { callee: _decodeAsync2 });
  },
  safeEncode(data, params) {
    return safeEncode(this, data, params);
  },
  safeDecode(data, params) {
    return safeDecode(this, data, params);
  },
  async safeEncodeAsync(data, params) {
    return safeEncodeAsync(this, data, params);
  },
  async safeDecodeAsync(data, params) {
    return safeDecodeAsync(this, data, params);
  },
  toJSONSchema(params) {
    return createToJSONSchemaMethod(this, {})(params);
  },
  // Reads through to the registry on every access, so it must not cache.
  get description() {
    return globalRegistry.get(this)?.description;
  },
  // No setter: `schema._def = x` throws, as it did when `_def` was a non-writable own property.
  get _def() {
    return this._zod.def;
  }
});
var _ZodString = /* @__PURE__ */ $constructor(
  "_ZodString",
  (inst, def) => {
    $ZodString.init(inst, def);
    ZodType.init(inst, def);
    inst._zod.processJSONSchema = (ctx, json, params) => stringProcessor(inst, ctx, json, params);
  },
  /* @__PURE__ */ util_exports.derived({
    format: (inst) => aggregateChecks(inst).format ?? null,
    minLength: (inst) => aggregateChecks(inst).minimum ?? null,
    maxLength: (inst) => aggregateChecks(inst).maximum ?? null
  }, {
    regex(...args) {
      return this.check(_regex(...args));
    },
    includes(...args) {
      return this.check(_includes(...args));
    },
    startsWith(...args) {
      return this.check(_startsWith(...args));
    },
    endsWith(...args) {
      return this.check(_endsWith(...args));
    },
    min(...args) {
      return this.check(_minLength(...args));
    },
    max(...args) {
      return this.check(_maxLength(...args));
    },
    length(...args) {
      return this.check(_length2(...args));
    },
    nonempty(...args) {
      return this.check(_minLength(1, ...args));
    },
    lowercase(params) {
      return this.check(_lowercase(params));
    },
    uppercase(params) {
      return this.check(_uppercase(params));
    },
    trim() {
      return this.check(_trim());
    },
    normalize(...args) {
      return this.check(_normalize(...args));
    },
    toLowerCase() {
      return this.check(_toLowerCase());
    },
    toUpperCase() {
      return this.check(_toUpperCase());
    },
    slugify() {
      return this.check(_slugify());
    }
  })
);
var ZodString = /* @__PURE__ */ $constructor("ZodString", (inst, def) => {
  $ZodString.init(inst, def);
  _ZodString.init(inst, def);
}, {
  email(params) {
    return this.check(_email(ZodEmail, params));
  },
  url(params) {
    return this.check(_url(ZodURL, params));
  },
  jwt(params) {
    return this.check(_jwt(ZodJWT, params));
  },
  emoji(params) {
    return this.check(_emoji2(ZodEmoji, params));
  },
  guid(params) {
    return this.check(_guid(ZodGUID, params));
  },
  uuid(params) {
    return this.check(_uuid(ZodUUID, params));
  },
  uuidv4(params) {
    return this.check(_uuidv4(ZodUUID, params));
  },
  uuidv6(params) {
    return this.check(_uuidv6(ZodUUID, params));
  },
  uuidv7(params) {
    return this.check(_uuidv7(ZodUUID, params));
  },
  nanoid(params) {
    return this.check(_nanoid(ZodNanoID, params));
  },
  cuid(params) {
    return this.check(_cuid(ZodCUID, params));
  },
  cuid2(params) {
    return this.check(_cuid2(ZodCUID2, params));
  },
  ulid(params) {
    return this.check(_ulid(ZodULID, params));
  },
  base64(params) {
    return this.check(_base64(ZodBase64, params));
  },
  base64url(params) {
    return this.check(_base64url(ZodBase64URL, params));
  },
  xid(params) {
    return this.check(_xid(ZodXID, params));
  },
  ksuid(params) {
    return this.check(_ksuid(ZodKSUID, params));
  },
  ipv4(params) {
    return this.check(_ipv4(ZodIPv4, params));
  },
  ipv6(params) {
    return this.check(_ipv6(ZodIPv6, params));
  },
  cidrv4(params) {
    return this.check(_cidrv4(ZodCIDRv4, params));
  },
  cidrv6(params) {
    return this.check(_cidrv6(ZodCIDRv6, params));
  },
  e164(params) {
    return this.check(_e164(ZodE164, params));
  },
  datetime(params) {
    return this.check(_isoDateTime(ZodISODateTime, params));
  },
  date(params) {
    return this.check(_isoDate(ZodISODate, params));
  },
  time(params) {
    return this.check(_isoTime(ZodISOTime, params));
  },
  duration(params) {
    return this.check(_isoDuration(ZodISODuration, params));
  }
});
function string2(params) {
  return _string(ZodString, params);
}
var ZodStringFormat = /* @__PURE__ */ $constructor("ZodStringFormat", (inst, def) => {
  $ZodStringFormat.init(inst, def);
  _ZodString.init(inst, def);
});
var ZodISODateTime = /* @__PURE__ */ $constructor("ZodISODateTime", (inst, def) => {
  $ZodISODateTime.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodISODate = /* @__PURE__ */ $constructor("ZodISODate", (inst, def) => {
  $ZodISODate.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodISOTime = /* @__PURE__ */ $constructor("ZodISOTime", (inst, def) => {
  $ZodISOTime.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodISODuration = /* @__PURE__ */ $constructor("ZodISODuration", (inst, def) => {
  $ZodISODuration.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodEmail = /* @__PURE__ */ $constructor("ZodEmail", (inst, def) => {
  $ZodEmail.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodGUID = /* @__PURE__ */ $constructor("ZodGUID", (inst, def) => {
  $ZodGUID.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodUUID = /* @__PURE__ */ $constructor("ZodUUID", (inst, def) => {
  $ZodUUID.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodURL = /* @__PURE__ */ $constructor("ZodURL", (inst, def) => {
  $ZodURL.init(inst, def);
  ZodStringFormat.init(inst, def);
});
function url(params) {
  return _url(ZodURL, params);
}
var ZodEmoji = /* @__PURE__ */ $constructor("ZodEmoji", (inst, def) => {
  $ZodEmoji.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodNanoID = /* @__PURE__ */ $constructor("ZodNanoID", (inst, def) => {
  $ZodNanoID.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodCUID = /* @__PURE__ */ $constructor("ZodCUID", (inst, def) => {
  $ZodCUID.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodCUID2 = /* @__PURE__ */ $constructor("ZodCUID2", (inst, def) => {
  $ZodCUID2.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodULID = /* @__PURE__ */ $constructor("ZodULID", (inst, def) => {
  $ZodULID.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodXID = /* @__PURE__ */ $constructor("ZodXID", (inst, def) => {
  $ZodXID.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodKSUID = /* @__PURE__ */ $constructor("ZodKSUID", (inst, def) => {
  $ZodKSUID.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodIPv4 = /* @__PURE__ */ $constructor("ZodIPv4", (inst, def) => {
  $ZodIPv4.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodIPv6 = /* @__PURE__ */ $constructor("ZodIPv6", (inst, def) => {
  $ZodIPv6.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodCIDRv4 = /* @__PURE__ */ $constructor("ZodCIDRv4", (inst, def) => {
  $ZodCIDRv4.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodCIDRv6 = /* @__PURE__ */ $constructor("ZodCIDRv6", (inst, def) => {
  $ZodCIDRv6.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodBase64 = /* @__PURE__ */ $constructor("ZodBase64", (inst, def) => {
  $ZodBase64.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodBase64URL = /* @__PURE__ */ $constructor("ZodBase64URL", (inst, def) => {
  $ZodBase64URL.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodE164 = /* @__PURE__ */ $constructor("ZodE164", (inst, def) => {
  $ZodE164.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodJWT = /* @__PURE__ */ $constructor("ZodJWT", (inst, def) => {
  $ZodJWT.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodNumber = /* @__PURE__ */ $constructor(
  "ZodNumber",
  (inst, def) => {
    $ZodNumber.init(inst, def);
    ZodType.init(inst, def);
    inst._zod.processJSONSchema = (ctx, json, params) => numberProcessor(inst, ctx, json, params);
    inst.isFinite = true;
  },
  /* @__PURE__ */ util_exports.derived({
    minValue: (inst) => {
      const { minimum, exclusiveMinimum } = aggregateChecks(inst);
      return Math.max(minimum ?? Number.NEGATIVE_INFINITY, exclusiveMinimum ?? Number.NEGATIVE_INFINITY);
    },
    maxValue: (inst) => {
      const { maximum, exclusiveMaximum } = aggregateChecks(inst);
      return Math.min(maximum ?? Number.POSITIVE_INFINITY, exclusiveMaximum ?? Number.POSITIVE_INFINITY);
    },
    isInt: (inst) => {
      const { isInt, multipleOf } = aggregateChecks(inst);
      return !!isInt || !!multipleOf?.some(Number.isSafeInteger);
    },
    format: (inst) => aggregateChecks(inst).format ?? null
  }, {
    gt(value, params) {
      return this.check(_gt(value, params));
    },
    gte(value, params) {
      return this.check(_gte(value, params));
    },
    min(value, params) {
      return this.check(_gte(value, params));
    },
    lt(value, params) {
      return this.check(_lt(value, params));
    },
    lte(value, params) {
      return this.check(_lte(value, params));
    },
    max(value, params) {
      return this.check(_lte(value, params));
    },
    int(params) {
      return this.check(int(params));
    },
    safe(params) {
      return this.check(int(params));
    },
    positive(params) {
      return this.check(_gt(0, params));
    },
    nonnegative(params) {
      return this.check(_gte(0, params));
    },
    negative(params) {
      return this.check(_lt(0, params));
    },
    nonpositive(params) {
      return this.check(_lte(0, params));
    },
    multipleOf(value, params) {
      return this.check(_multipleOf(value, params));
    },
    step(value, params) {
      return this.check(_multipleOf(value, params));
    },
    finite() {
      return this;
    }
  })
);
function number2(params) {
  return _number(ZodNumber, params);
}
var ZodNumberFormat = /* @__PURE__ */ $constructor("ZodNumberFormat", (inst, def) => {
  $ZodNumberFormat.init(inst, def);
  ZodNumber.init(inst, def);
});
function int(params) {
  return _int(ZodNumberFormat, params);
}
var ZodBoolean = /* @__PURE__ */ $constructor("ZodBoolean", (inst, def) => {
  $ZodBoolean.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json, params) => booleanProcessor(inst, ctx, json, params);
});
function boolean2(params) {
  return _boolean(ZodBoolean, params);
}
var ZodNull = /* @__PURE__ */ $constructor("ZodNull", (inst, def) => {
  $ZodNull.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json, params) => nullProcessor(inst, ctx, json, params);
});
function _null3(params) {
  return _null2(ZodNull, params);
}
var ZodUnknown = /* @__PURE__ */ $constructor("ZodUnknown", (inst, def) => {
  $ZodUnknown.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json, params) => unknownProcessor(inst, ctx, json, params);
});
function unknown() {
  return _unknown(ZodUnknown);
}
var ZodNever = /* @__PURE__ */ $constructor("ZodNever", (inst, def) => {
  $ZodNever.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json, params) => neverProcessor(inst, ctx, json, params);
});
function never(params) {
  return _never(ZodNever, params);
}
var ZodArray = /* @__PURE__ */ $constructor("ZodArray", (inst, def) => {
  _ensureDefaultMemoizer();
  $ZodArray.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json, params) => arrayProcessor(inst, ctx, json, params);
  inst.element = def.element;
}, {
  min(n, params) {
    return this.check(_minLength(n, params));
  },
  nonempty(params) {
    return this.check(_minLength(1, params));
  },
  max(n, params) {
    return this.check(_maxLength(n, params));
  },
  length(n, params) {
    return this.check(_length2(n, params));
  },
  unwrap() {
    return this.element;
  }
});
function array(element, params) {
  return _array(ZodArray, element, params);
}
var ZodObject = /* @__PURE__ */ $constructor("ZodObject", (inst, def) => {
  _ensureDefaultMemoizer();
  $ZodObjectJIT.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json, params) => objectProcessor(inst, ctx, json, params);
  util_exports.installLazyProp(inst, "shape", (self) => self._zod.def.shape, false);
}, {
  keyof() {
    return _enum(Object.keys(this._zod.def.shape));
  },
  catchall(catchall) {
    return this.clone(util_exports.mergeDefs(this._zod.def, { catchall }));
  },
  passthrough() {
    return this.clone(util_exports.mergeDefs(this._zod.def, { catchall: unknown() }));
  },
  loose() {
    return this.clone(util_exports.mergeDefs(this._zod.def, { catchall: unknown() }));
  },
  strict() {
    return this.clone(util_exports.mergeDefs(this._zod.def, { catchall: never() }));
  },
  strip() {
    return this.clone(util_exports.mergeDefs(this._zod.def, { catchall: void 0 }));
  },
  extend(incoming) {
    return util_exports.extend(this, incoming);
  },
  safeExtend(incoming) {
    return util_exports.safeExtend(this, incoming);
  },
  merge(other) {
    return util_exports.merge(this, other);
  },
  pick(mask) {
    return util_exports.pick(this, mask);
  },
  omit(mask) {
    return util_exports.omit(this, mask);
  },
  partial(...args) {
    return util_exports.partial(ZodOptional, this, args[0]);
  },
  exactPartial(...args) {
    return util_exports.partial(ZodExactOptional, this, args[0], "exactPartial");
  },
  required(...args) {
    return util_exports.required(ZodNonOptional, this, args[0]);
  }
});
function object(shape, params) {
  const def = {
    type: "object",
    shape: shape ?? {},
    ...util_exports.normalizeParams(params)
  };
  return new ZodObject(def);
}
function looseObject(shape, params) {
  return new ZodObject({
    type: "object",
    shape,
    catchall: unknown(),
    ...util_exports.normalizeParams(params)
  });
}
var ZodUnion = /* @__PURE__ */ $constructor("ZodUnion", (inst, def) => {
  $ZodUnion.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json, params) => unionProcessor(inst, ctx, json, params);
  inst.options = def.options;
});
function union(options, params) {
  return new ZodUnion({
    type: "union",
    options,
    ...util_exports.normalizeParams(params)
  });
}
var ZodIntersection = /* @__PURE__ */ $constructor("ZodIntersection", (inst, def) => {
  $ZodIntersection.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json, params) => intersectionProcessor(inst, ctx, json, params);
});
function intersection(left, right) {
  return new ZodIntersection({
    type: "intersection",
    left,
    right
  });
}
var ZodRecord = /* @__PURE__ */ $constructor("ZodRecord", (inst, def) => {
  _ensureDefaultMemoizer();
  $ZodRecord.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json, params) => recordProcessor(inst, ctx, json, params);
  inst.keyType = def.keyType;
  inst.valueType = def.valueType;
});
function record(keyType, valueType, params) {
  if (!valueType || !valueType._zod) {
    return new ZodRecord({
      type: "record",
      keyType: string2(),
      valueType: keyType,
      ...util_exports.normalizeParams(valueType)
    });
  }
  return new ZodRecord({
    type: "record",
    keyType,
    valueType,
    ...util_exports.normalizeParams(params)
  });
}
var ZodEnum = /* @__PURE__ */ $constructor("ZodEnum", (inst, def) => {
  $ZodEnum.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json, params) => enumProcessor(inst, ctx, json, params);
  inst.enum = def.entries;
  inst.options = [...inst._zod.values];
  const keys = new Set(Object.keys(def.entries));
  inst.extract = (values, params) => {
    const newEntries = {};
    for (const value of values) {
      if (keys.has(value)) {
        newEntries[value] = def.entries[value];
      } else
        throw new Error(`Key ${value} not found in enum`);
    }
    return new ZodEnum({
      ...def,
      checks: [],
      ...util_exports.normalizeParams(params),
      entries: newEntries
    });
  };
  inst.exclude = (values, params) => {
    const newEntries = { ...def.entries };
    for (const value of values) {
      if (keys.has(value)) {
        delete newEntries[value];
      } else
        throw new Error(`Key ${value} not found in enum`);
    }
    return new ZodEnum({
      ...def,
      checks: [],
      ...util_exports.normalizeParams(params),
      entries: newEntries
    });
  };
});
function _enum(values, params) {
  const entries = Array.isArray(values) ? Object.fromEntries(values.map((v) => [v, v])) : values;
  return new ZodEnum({
    type: "enum",
    entries,
    ...util_exports.normalizeParams(params)
  });
}
var ZodLiteral = /* @__PURE__ */ $constructor("ZodLiteral", (inst, def) => {
  $ZodLiteral.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json, params) => literalProcessor(inst, ctx, json, params);
  inst.values = new Set(def.values);
  Object.defineProperty(inst, "value", {
    get() {
      if (def.values.length > 1) {
        throw new Error("This schema contains multiple valid literal values. Use `.values` instead.");
      }
      return def.values[0];
    }
  });
});
function literal(value, params) {
  return new ZodLiteral({
    type: "literal",
    values: Array.isArray(value) ? value : [value],
    ...util_exports.normalizeParams(params)
  });
}
var ZodTransform = /* @__PURE__ */ $constructor("ZodTransform", (inst, def) => {
  _ensureDefaultMemoizer();
  $ZodTransform.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json, params) => transformProcessor(inst, ctx, json, params);
  inst._zod.parse = (payload, _ctx) => {
    if (_ctx.direction === "backward") {
      throw new $ZodEncodeError(inst.constructor.name);
    }
    payload.addIssue = (issue2) => {
      if (typeof issue2 === "string") {
        payload.issues.push(util_exports.issue(issue2, payload.value, def));
      } else {
        const _issue = issue2;
        if (_issue.fatal)
          _issue.continue = false;
        _issue.code ?? (_issue.code = "custom");
        if (!("input" in _issue))
          _issue.input = payload.value;
        _issue.inst ?? (_issue.inst = inst);
        payload.issues.push(util_exports.issue(_issue));
      }
    };
    const output = def.transform(payload.value, payload);
    if (output instanceof Promise) {
      return output.then((output2) => {
        payload.value = output2;
        return payload;
      });
    }
    payload.value = output;
    return payload;
  };
});
function transform(fn) {
  return new ZodTransform({
    type: "transform",
    transform: fn
  });
}
var ZodOptional = /* @__PURE__ */ $constructor("ZodOptional", (inst, def) => {
  $ZodOptional.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json, params) => optionalProcessor(inst, ctx, json, params);
  inst.unwrap = () => inst._zod.def.innerType;
});
function optional(innerType) {
  return new ZodOptional({
    type: "optional",
    innerType
  });
}
var ZodExactOptional = /* @__PURE__ */ $constructor("ZodExactOptional", (inst, def) => {
  $ZodExactOptional.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json, params) => optionalProcessor(inst, ctx, json, params);
  inst.unwrap = () => inst._zod.def.innerType;
});
function exactOptional(innerType) {
  return new ZodExactOptional({
    type: "optional",
    innerType
  });
}
var ZodNullable = /* @__PURE__ */ $constructor("ZodNullable", (inst, def) => {
  $ZodNullable.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json, params) => nullableProcessor(inst, ctx, json, params);
  inst.unwrap = () => inst._zod.def.innerType;
});
function nullable(innerType) {
  return new ZodNullable({
    type: "nullable",
    innerType
  });
}
var ZodDefault = /* @__PURE__ */ $constructor("ZodDefault", (inst, def) => {
  $ZodDefault.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json, params) => defaultProcessor(inst, ctx, json, params);
  inst.unwrap = () => inst._zod.def.innerType;
  inst.removeDefault = inst.unwrap;
});
function _default(innerType, defaultValue) {
  return new ZodDefault({
    type: "default",
    innerType,
    get defaultValue() {
      return typeof defaultValue === "function" ? defaultValue() : util_exports.shallowClone(defaultValue);
    }
  });
}
var ZodPrefault = /* @__PURE__ */ $constructor("ZodPrefault", (inst, def) => {
  $ZodPrefault.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json, params) => prefaultProcessor(inst, ctx, json, params);
  inst.unwrap = () => inst._zod.def.innerType;
});
function prefault(innerType, defaultValue) {
  return new ZodPrefault({
    type: "prefault",
    innerType,
    get defaultValue() {
      return typeof defaultValue === "function" ? defaultValue() : util_exports.shallowClone(defaultValue);
    }
  });
}
var ZodNonOptional = /* @__PURE__ */ $constructor("ZodNonOptional", (inst, def) => {
  $ZodNonOptional.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json, params) => nonoptionalProcessor(inst, ctx, json, params);
  inst.unwrap = () => inst._zod.def.innerType;
});
function nonoptional(innerType, params) {
  return new ZodNonOptional({
    type: "nonoptional",
    innerType,
    ...util_exports.normalizeParams(params)
  });
}
var ZodCatch = /* @__PURE__ */ $constructor("ZodCatch", (inst, def) => {
  $ZodCatch.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json, params) => catchProcessor(inst, ctx, json, params);
  inst.unwrap = () => inst._zod.def.innerType;
  inst.removeCatch = inst.unwrap;
});
function _catch(innerType, catchValue) {
  return new ZodCatch({
    type: "catch",
    innerType,
    catchValue: typeof catchValue === "function" ? catchValue : util_exports.constantCatch(catchValue)
  });
}
var ZodPipe = /* @__PURE__ */ $constructor("ZodPipe", (inst, def) => {
  $ZodPipe.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json, params) => pipeProcessor(inst, ctx, json, params);
  inst.in = def.in;
  inst.out = def.out;
});
function pipe(in_, out) {
  return new ZodPipe({
    type: "pipe",
    in: in_,
    out
    // ...util.normalizeParams(params),
  });
}
var ZodPreprocess = /* @__PURE__ */ $constructor("ZodPreprocess", (inst, def) => {
  ZodPipe.init(inst, def);
  $ZodPreprocess.init(inst, def);
});
var ZodReadonly = /* @__PURE__ */ $constructor("ZodReadonly", (inst, def) => {
  $ZodReadonly.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json, params) => readonlyProcessor(inst, ctx, json, params);
  inst.unwrap = () => inst._zod.def.innerType;
});
function readonly(innerType) {
  return new ZodReadonly({
    type: "readonly",
    innerType
  });
}
var ZodCustom = /* @__PURE__ */ $constructor("ZodCustom", (inst, def) => {
  $ZodCustom.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json, params) => customProcessor(inst, ctx, json, params);
});
function refine(fn, _params = {}) {
  return _refine(ZodCustom, fn, _params);
}
function superRefine(fn, params) {
  return _superRefine(fn, params);
}
function preprocess(fn, schema) {
  return new ZodPreprocess({
    type: "pipe",
    in: transform(fn),
    out: schema
  });
}

// node_modules/zod/v4/classic/iso.js
var iso_exports = {};
__export(iso_exports, {
  ZodISODate: () => ZodISODate,
  ZodISODateTime: () => ZodISODateTime,
  ZodISODuration: () => ZodISODuration,
  ZodISOTime: () => ZodISOTime,
  date: () => date2,
  datetime: () => datetime2,
  duration: () => duration2,
  time: () => time2
});
function datetime2(params) {
  return _isoDateTime(ZodISODateTime, params);
}
function date2(params) {
  return _isoDate(ZodISODate, params);
}
function time2(params) {
  return _isoTime(ZodISOTime, params);
}
function duration2(params) {
  return _isoDuration(ZodISODuration, params);
}

// node_modules/@agentclientprotocol/sdk/dist/core/schema-deserialize.js
var skippedItem = /* @__PURE__ */ Symbol("skippedItem");
function parseNested(schema, value, context) {
  const result = schema["~standard"].validate(value);
  if (result instanceof Promise) {
    result.catch(() => {
    });
    return schema.parse(value);
  }
  if (!result.issues)
    return result.value;
  for (const issue2 of result.issues) {
    context.addIssue({ ...issue2, input: value });
  }
  return NEVER;
}
function defaultOnError(schema, fallback) {
  return schema.catch(fallback);
}
function requiredDefaultOnError(schema, fallback) {
  const schemaWithCatch = schema.catch(fallback);
  return unknown().transform((value, context) => {
    if (value !== void 0)
      return schemaWithCatch.parse(value);
    context.addIssue({
      code: "custom",
      message: "Required value is missing"
    });
    return NEVER;
  });
}
function stringTag(value, key) {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    return void 0;
  }
  const tag = value[key];
  return typeof tag === "string" ? tag : void 0;
}
function excludeKnownTags(schema, key, knownTags) {
  return schema.superRefine((value, context) => {
    const tag = stringTag(value, key);
    if (tag !== void 0 && knownTags.includes(tag)) {
      context.addIssue({
        code: "custom",
        path: [key],
        message: `${key} ${JSON.stringify(tag)} is reserved by a known variant, but the value does not match that variant's schema`
      });
    }
  });
}
function literalTag(option, key) {
  if (option instanceof ZodIntersection) {
    return literalTag(option.def.left, key) ?? literalTag(option.def.right, key);
  }
  if (option instanceof ZodObject) {
    const field = option.shape[key];
    if (field instanceof ZodLiteral)
      return field.value;
  }
  return void 0;
}
function selectOptionsByTag(schema, key) {
  if (!(schema instanceof ZodUnion))
    return () => schema;
  const { options } = schema;
  const tags = options.map((option) => literalTag(option, key));
  const optionsFor = (tag) => union(options.filter((_, index) => tags[index] === void 0 || tags[index] === tag));
  const byTag = /* @__PURE__ */ new Map();
  for (const tag of tags) {
    if (tag !== void 0)
      byTag.set(tag, optionsFor(tag));
  }
  const untagged = optionsFor(void 0);
  return (tag) => tag === void 0 ? schema : byTag.get(tag) ?? untagged;
}
function preserveCustomPayload(schema, key, knownTags) {
  const selectOptions = selectOptionsByTag(schema, key);
  return unknown().transform((value, context) => {
    const tag = stringTag(value, key);
    const parsed = parseNested(selectOptions(tag), value, context);
    if (parsed === NEVER)
      return NEVER;
    const output = parsed;
    if (tag !== void 0 && !knownTags.includes(tag)) {
      const raw = value;
      for (const [property, rawValue] of Object.entries(raw)) {
        if (property === "__proto__")
          continue;
        if (!Object.hasOwn(output, property))
          output[property] = rawValue;
      }
    }
    return output;
  });
}
function defaultOnErrorOptionalStringTag(schema, key) {
  return preprocess((value) => {
    if (value === null || typeof value !== "object" || Array.isArray(value)) {
      return value;
    }
    const record2 = value;
    const tag = record2[key];
    if (tag === void 0 || tag === null || typeof tag === "string") {
      return value;
    }
    const normalized = { ...record2 };
    delete normalized[key];
    return normalized;
  }, schema);
}
function vecSkipError(itemSchema) {
  return array(itemSchema.catch(skippedItem)).transform((items) => items.filter((item) => item !== skippedItem));
}
function defaultOnNull(schema, empty) {
  return preprocess((value) => value === null ? empty() : value, schema);
}
function wideInt() {
  return number2().refine(Number.isInteger, {
    error: "Invalid input: expected int, received number"
  });
}
function untaggedFallback(schema, key, rule) {
  return unknown().transform((value, context) => {
    if (value !== null && typeof value === "object" && !Array.isArray(value)) {
      const tag = value[key];
      const rejected = "reserved" in rule ? typeof tag === "string" && rule.reserved.includes(tag) : tag !== void 0 && !(typeof tag === "string" && rule.allowed.includes(tag));
      if (rejected) {
        context.addIssue({
          code: "custom",
          path: [key],
          message: "reserved" in rule ? `${key} ${JSON.stringify(tag)} is reserved by another variant, but the value does not match that variant's schema` : `${key} ${JSON.stringify(tag)} does not select this variant: omit it or use one of ${JSON.stringify(rule.allowed)}`
        });
        return NEVER;
      }
    }
    return parseNested(schema, value, context);
  });
}
function requireCompanionKey(schema, key, companion) {
  return schema.superRefine((value, context) => {
    if (stringTag(value, key) === void 0)
      return;
    if (stringTag(value, companion) !== void 0)
      return;
    context.addIssue({
      code: "custom",
      path: [companion],
      message: `\`${companion}\` is required when \`${key}\` is present`
    });
  });
}

// node_modules/@agentclientprotocol/sdk/dist/v1/unstable/schema/zod.gen.js
var zRequestId = union([wideInt(), string2()]).nullable();
var zSessionId = string2();
var zWriteTextFileRequest = object({
  sessionId: zSessionId,
  path: string2(),
  content: string2(),
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zReadTextFileRequest = object({
  sessionId: zSessionId,
  path: string2(),
  line: int().gte(0).max(4294967295, {
    error: "Invalid value: Expected uint32 to be <= 4294967295"
  }).nullish(),
  limit: int().gte(0).max(4294967295, {
    error: "Invalid value: Expected uint32 to be <= 4294967295"
  }).nullish(),
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zToolCallId = string2();
var zToolKind = union([
  literal("read"),
  literal("edit"),
  literal("delete"),
  literal("move"),
  literal("search"),
  literal("execute"),
  literal("think"),
  literal("fetch"),
  literal("switch_mode"),
  literal("other")
]);
var zToolCallStatus = union([
  literal("pending"),
  literal("in_progress"),
  literal("completed"),
  literal("failed")
]);
var zRole = union([literal("assistant"), literal("user")]);
var zAnnotations = object({
  audience: defaultOnError(vecSkipError(zRole).nullish(), () => void 0),
  lastModified: defaultOnError(string2().nullish(), () => void 0),
  priority: defaultOnError(number2().nullish(), () => void 0),
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zTextContent = object({
  annotations: defaultOnError(zAnnotations.nullish(), () => void 0),
  text: string2(),
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zImageContent = object({
  annotations: defaultOnError(zAnnotations.nullish(), () => void 0),
  data: string2(),
  mimeType: string2(),
  uri: defaultOnError(string2().nullish(), () => void 0),
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zAudioContent = object({
  annotations: defaultOnError(zAnnotations.nullish(), () => void 0),
  data: string2(),
  mimeType: string2(),
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zResourceLink = object({
  annotations: defaultOnError(zAnnotations.nullish(), () => void 0),
  description: defaultOnError(string2().nullish(), () => void 0),
  mimeType: defaultOnError(string2().nullish(), () => void 0),
  name: string2(),
  size: defaultOnError(wideInt().nullish(), () => void 0),
  title: defaultOnError(string2().nullish(), () => void 0),
  uri: string2(),
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zTextResourceContents = object({
  mimeType: defaultOnError(string2().nullish(), () => void 0),
  text: string2(),
  uri: string2(),
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zBlobResourceContents = object({
  blob: string2(),
  mimeType: defaultOnError(string2().nullish(), () => void 0),
  uri: string2(),
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zEmbeddedResourceResource = union([
  zTextResourceContents,
  zBlobResourceContents
]);
var zEmbeddedResource = object({
  annotations: defaultOnError(zAnnotations.nullish(), () => void 0),
  resource: zEmbeddedResourceResource,
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zContentBlock = union([
  zTextContent.and(object({
    type: literal("text")
  })),
  zImageContent.and(object({
    type: literal("image")
  })),
  zAudioContent.and(object({
    type: literal("audio")
  })),
  zResourceLink.and(object({
    type: literal("resource_link")
  })),
  zEmbeddedResource.and(object({
    type: literal("resource")
  }))
]);
var zContent = object({
  content: zContentBlock,
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zDiff = object({
  path: string2(),
  oldText: defaultOnError(string2().nullish(), () => void 0),
  newText: string2(),
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zTerminalId = string2();
var zTerminal = object({
  terminalId: zTerminalId,
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zSessionReference = object({
  sessionId: zSessionId,
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zToolCallContent = union([
  zContent.and(object({
    type: literal("content")
  })),
  zDiff.and(object({
    type: literal("diff")
  })),
  zTerminal.and(object({
    type: literal("terminal")
  })),
  zSessionReference.and(object({
    type: literal("session")
  }))
]);
var zToolCallLocation = object({
  path: string2(),
  line: defaultOnError(int().gte(0).max(4294967295, {
    error: "Invalid value: Expected uint32 to be <= 4294967295"
  }).nullish(), () => void 0),
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zToolCallUpdate = object({
  toolCallId: zToolCallId,
  kind: defaultOnError(zToolKind.nullish(), () => void 0),
  status: defaultOnError(zToolCallStatus.nullish(), () => void 0),
  title: defaultOnError(string2().nullish(), () => void 0),
  name: defaultOnError(string2().nullish(), () => void 0),
  content: defaultOnError(vecSkipError(zToolCallContent).nullish(), () => void 0),
  locations: defaultOnError(vecSkipError(zToolCallLocation).nullish(), () => void 0),
  rawInput: defaultOnError(unknown().optional(), () => void 0),
  rawOutput: defaultOnError(unknown().optional(), () => void 0),
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zPermissionOptionId = string2();
var zPermissionOptionKind = union([
  literal("allow_once"),
  literal("allow_always"),
  literal("reject_once"),
  literal("reject_always")
]);
var zPermissionOption = object({
  optionId: zPermissionOptionId,
  name: string2(),
  kind: zPermissionOptionKind,
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zRequestPermissionRequest = object({
  sessionId: zSessionId,
  toolCall: zToolCallUpdate,
  options: array(zPermissionOption),
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zEnvVariable = object({
  name: string2(),
  value: string2(),
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zCreateTerminalRequest = object({
  sessionId: zSessionId,
  command: string2(),
  args: defaultOnNull(array(string2()), () => []).optional(),
  env: defaultOnNull(array(zEnvVariable), () => []).optional(),
  cwd: string2().nullish(),
  outputByteLimit: wideInt().gte(0).nullish(),
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zTerminalOutputRequest = object({
  sessionId: zSessionId,
  terminalId: zTerminalId,
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zReleaseTerminalRequest = object({
  sessionId: zSessionId,
  terminalId: zTerminalId,
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zWaitForTerminalExitRequest = object({
  sessionId: zSessionId,
  terminalId: zTerminalId,
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zKillTerminalRequest = object({
  sessionId: zSessionId,
  terminalId: zTerminalId,
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zElicitationSessionScope = object({
  sessionId: zSessionId,
  toolCallId: defaultOnError(zToolCallId.nullish(), () => void 0)
});
var zElicitationRequestScope = object({
  requestId: zRequestId
});
var zElicitationSchemaType = literal("object");
var zStringFormat = union([
  literal("email"),
  literal("uri"),
  literal("date"),
  literal("date-time")
]);
var zEnumOption = object({
  const: string2(),
  title: string2(),
  description: defaultOnError(string2().nullish(), () => void 0),
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zStringPropertySchema = object({
  title: defaultOnError(string2().nullish(), () => void 0),
  description: defaultOnError(string2().nullish(), () => void 0),
  minLength: int().gte(0).max(4294967295, {
    error: "Invalid value: Expected uint32 to be <= 4294967295"
  }).nullish(),
  maxLength: int().gte(0).max(4294967295, {
    error: "Invalid value: Expected uint32 to be <= 4294967295"
  }).nullish(),
  pattern: string2().nullish(),
  format: zStringFormat.nullish(),
  default: defaultOnError(string2().nullish(), () => void 0),
  enum: array(string2()).nullish(),
  oneOf: array(zEnumOption).nullish(),
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zNumberPropertySchema = object({
  title: defaultOnError(string2().nullish(), () => void 0),
  description: defaultOnError(string2().nullish(), () => void 0),
  minimum: number2().nullish(),
  maximum: number2().nullish(),
  default: defaultOnError(number2().nullish(), () => void 0),
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zIntegerPropertySchema = object({
  title: defaultOnError(string2().nullish(), () => void 0),
  description: defaultOnError(string2().nullish(), () => void 0),
  minimum: wideInt().nullish(),
  maximum: wideInt().nullish(),
  default: defaultOnError(wideInt().nullish(), () => void 0),
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zBooleanPropertySchema = object({
  title: defaultOnError(string2().nullish(), () => void 0),
  description: defaultOnError(string2().nullish(), () => void 0),
  default: defaultOnError(boolean2().nullish(), () => void 0),
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zStringMultiSelectItems = object({
  enum: array(string2()),
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zTitledMultiSelectItems = object({
  anyOf: array(zEnumOption),
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zMultiSelectItems = preserveCustomPayload(union([
  zStringMultiSelectItems.and(object({
    type: literal("string")
  })),
  excludeKnownTags(object({
    type: string2()
  }), "type", ["string"]),
  zTitledMultiSelectItems
]), "type", ["string"]);
var zMultiSelectPropertySchema = object({
  title: defaultOnError(string2().nullish(), () => void 0),
  description: defaultOnError(string2().nullish(), () => void 0),
  minItems: wideInt().gte(0).nullish(),
  maxItems: wideInt().gte(0).nullish(),
  items: zMultiSelectItems,
  default: defaultOnError(vecSkipError(string2()).nullish(), () => void 0),
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zElicitationPropertySchema = preserveCustomPayload(union([
  zStringPropertySchema.and(object({
    type: literal("string")
  })),
  zNumberPropertySchema.and(object({
    type: literal("number")
  })),
  zIntegerPropertySchema.and(object({
    type: literal("integer")
  })),
  zBooleanPropertySchema.and(object({
    type: literal("boolean")
  })),
  zMultiSelectPropertySchema.and(object({
    type: literal("array")
  })),
  excludeKnownTags(object({
    type: string2()
  }), "type", ["array", "boolean", "integer", "number", "string"])
]), "type", ["array", "boolean", "integer", "number", "string"]);
var zElicitationSchema = object({
  type: defaultOnError(zElicitationSchemaType.optional().default("object"), () => "object"),
  title: defaultOnError(string2().nullish(), () => void 0),
  properties: record(string2(), zElicitationPropertySchema).optional().default({}),
  required: array(string2()).nullish(),
  description: defaultOnError(string2().nullish(), () => void 0),
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zElicitationFormMode = intersection(union([zElicitationSessionScope, zElicitationRequestScope]), object({
  requestedSchema: zElicitationSchema
}));
var zElicitationId = string2();
var zElicitationUrlMode = intersection(union([zElicitationSessionScope, zElicitationRequestScope]), object({
  elicitationId: zElicitationId,
  url: url()
}));
var zCreateElicitationRequest = preserveCustomPayload(intersection(union([
  zElicitationFormMode.and(object({
    mode: literal("form")
  })),
  zElicitationUrlMode.and(object({
    mode: literal("url")
  })),
  excludeKnownTags(intersection(union([zElicitationSessionScope, zElicitationRequestScope]), object({
    mode: string2()
  })), "mode", ["form", "url"])
]), object({
  message: string2(),
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
})), "mode", ["form", "url"]);
var zMcpServerAcpId = string2();
var zMcpRequestId = string2();
var zMessageMcpRequest = requireCompanionKey(object({
  serverId: zMcpServerAcpId,
  requestId: zMcpRequestId,
  method: string2(),
  params: record(string2(), unknown()).nullish(),
  sessionId: zSessionId.nullish(),
  toolCallId: defaultOnError(zToolCallId.nullish(), () => void 0),
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
}), "toolCallId", "sessionId");
var zExtRequest = unknown();
var zAgentRequest = object({
  id: zRequestId,
  method: string2(),
  params: union([
    zWriteTextFileRequest,
    zReadTextFileRequest,
    zRequestPermissionRequest,
    zCreateTerminalRequest,
    zTerminalOutputRequest,
    zReleaseTerminalRequest,
    zWaitForTerminalExitRequest,
    zKillTerminalRequest,
    zCreateElicitationRequest,
    zMessageMcpRequest,
    zExtRequest
  ]).nullish()
});
var zProtocolVersion = int().gte(0).lte(65535);
var zPromptCapabilities = object({
  image: defaultOnError(boolean2().optional().default(false), () => false),
  audio: defaultOnError(boolean2().optional().default(false), () => false),
  embeddedContext: defaultOnError(boolean2().optional().default(false), () => false),
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zMcpCapabilities = object({
  http: defaultOnError(boolean2().optional().default(false), () => false),
  sse: defaultOnError(boolean2().optional().default(false), () => false),
  acp: defaultOnError(boolean2().optional().default(false), () => false),
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zSessionListCapabilities = object({
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zSessionDeleteCapabilities = object({
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zSessionAdditionalDirectoriesCapabilities = object({
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zSessionSystemPromptOverrideCapabilities = object({
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zSessionSystemPromptModeCapabilities = object({
  override: defaultOnError(zSessionSystemPromptOverrideCapabilities.nullish(), () => void 0),
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zSessionSystemPromptCapabilities = object({
  mode: defaultOnError(zSessionSystemPromptModeCapabilities.nullish(), () => void 0),
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zSessionForkCapabilities = object({
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zSessionArchiveCapabilities = object({
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zSessionStatusCapabilities = object({
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zSessionOptionsCapabilities = object({
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zSessionTitleCapabilities = object({
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zSessionResumeCapabilities = object({
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zSessionCloseCapabilities = object({
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zSessionCapabilities = object({
  list: defaultOnError(zSessionListCapabilities.nullish(), () => void 0),
  delete: defaultOnError(zSessionDeleteCapabilities.nullish(), () => void 0),
  additionalDirectories: defaultOnError(zSessionAdditionalDirectoriesCapabilities.nullish(), () => void 0),
  systemPrompt: defaultOnError(zSessionSystemPromptCapabilities.nullish(), () => void 0),
  fork: defaultOnError(zSessionForkCapabilities.nullish(), () => void 0),
  archive: defaultOnError(zSessionArchiveCapabilities.nullish(), () => void 0),
  status: defaultOnError(zSessionStatusCapabilities.nullish(), () => void 0),
  options: defaultOnError(zSessionOptionsCapabilities.nullish(), () => void 0),
  title: defaultOnError(zSessionTitleCapabilities.nullish(), () => void 0),
  resume: defaultOnError(zSessionResumeCapabilities.nullish(), () => void 0),
  close: defaultOnError(zSessionCloseCapabilities.nullish(), () => void 0),
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zAuthStatusCapabilities = object({
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zLogoutCapabilities = object({
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zAgentAuthCapabilities = object({
  status: defaultOnError(zAuthStatusCapabilities.nullish(), () => void 0),
  logout: defaultOnError(zLogoutCapabilities.nullish(), () => void 0),
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zProvidersCapabilities = object({
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zQuotaCapabilities = object({
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zAgentCapabilities = object({
  loadSession: defaultOnError(boolean2().optional().default(false), () => false),
  promptCapabilities: defaultOnError(zPromptCapabilities.optional().default({
    image: false,
    audio: false,
    embeddedContext: false
  }), () => ({
    image: false,
    audio: false,
    embeddedContext: false
  })),
  mcpCapabilities: defaultOnError(zMcpCapabilities.optional().default({
    http: false,
    sse: false,
    acp: false
  }), () => ({
    http: false,
    sse: false,
    acp: false
  })),
  sessionCapabilities: defaultOnError(zSessionCapabilities.optional().default({}), () => ({})),
  auth: defaultOnError(zAgentAuthCapabilities.optional().default({}), () => ({})),
  providers: defaultOnError(zProvidersCapabilities.nullish(), () => void 0),
  quota: defaultOnError(zQuotaCapabilities.nullish(), () => void 0),
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zAuthMethodId = string2();
var zAuthMethodTerminal = object({
  id: zAuthMethodId,
  name: string2(),
  description: defaultOnError(string2().nullish(), () => void 0),
  args: defaultOnNull(array(string2()), () => []).optional(),
  env: defaultOnNull(record(string2(), string2()), () => ({})).optional(),
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zAuthMethodAgent = object({
  id: zAuthMethodId,
  name: string2(),
  description: defaultOnError(string2().nullish(), () => void 0),
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zAuthMethod = union([
  zAuthMethodTerminal.and(object({
    type: literal("terminal")
  })),
  zAuthMethodAgent
]);
var zImplementation = object({
  name: string2(),
  title: defaultOnError(string2().nullish(), () => void 0),
  version: string2(),
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zInitializeResponse = object({
  protocolVersion: zProtocolVersion,
  agentCapabilities: defaultOnError(zAgentCapabilities.optional().default({
    loadSession: false,
    promptCapabilities: {
      image: false,
      audio: false,
      embeddedContext: false
    },
    mcpCapabilities: {
      http: false,
      sse: false,
      acp: false
    },
    sessionCapabilities: {},
    auth: {}
  }), () => ({
    loadSession: false,
    promptCapabilities: {
      image: false,
      audio: false,
      embeddedContext: false
    },
    mcpCapabilities: {
      http: false,
      sse: false,
      acp: false
    },
    sessionCapabilities: {},
    auth: {}
  })),
  authMethods: defaultOnError(vecSkipError(zAuthMethod).optional().default([]), () => []),
  agentInfo: defaultOnError(zImplementation.nullish(), () => void 0),
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zAuthenticateResponse = object({
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zProviderId = string2();
var zLlmProtocol = union([
  literal("anthropic"),
  literal("openai"),
  literal("azure"),
  literal("vertex"),
  literal("bedrock"),
  string2()
]);
var zProviderCurrentConfig = object({
  apiType: zLlmProtocol,
  baseUrl: string2(),
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zProviderInfo = object({
  providerId: zProviderId,
  supported: requiredDefaultOnError(vecSkipError(zLlmProtocol), () => []),
  required: boolean2(),
  current: zProviderCurrentConfig.nullish(),
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zListProvidersResponse = object({
  providers: array(zProviderInfo),
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zSetProviderResponse = object({
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zDisableProviderResponse = object({
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zLogoutResponse = object({
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zAuthState = union([
  literal("authenticated"),
  literal("unauthenticated"),
  literal("not_required"),
  literal("unknown"),
  string2()
]);
var zAuthAccount = object({
  label: string2(),
  description: defaultOnError(string2().nullish(), () => void 0),
  active: defaultOnError(boolean2().nullish(), () => void 0),
  name: defaultOnError(string2().nullish(), () => void 0),
  email: defaultOnError(string2().nullish(), () => void 0),
  organization: defaultOnError(string2().nullish(), () => void 0),
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zAuthStatusResponse = object({
  state: zAuthState,
  accounts: defaultOnError(vecSkipError(zAuthAccount).optional(), () => []),
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zQuotaPoolId = string2();
var zQuotaPoolState = union([
  literal("available"),
  literal("exhausted"),
  literal("unavailable"),
  string2()
]);
var zQuotaMeterId = string2();
var zQuotaMeterStatus = union([
  literal("ok"),
  literal("warning"),
  literal("exceeded"),
  string2()
]);
var zQuotaMeter = object({
  meterId: zQuotaMeterId,
  label: defaultOnError(string2().nullish(), () => void 0),
  usedPercent: defaultOnError(number2().nullish(), () => void 0),
  used: defaultOnError(number2().nullish(), () => void 0),
  limit: defaultOnError(number2().nullish(), () => void 0),
  remaining: defaultOnError(number2().nullish(), () => void 0),
  unit: defaultOnError(string2().nullish(), () => void 0),
  window: defaultOnError(string2().nullish(), () => void 0),
  resetsAt: defaultOnError(iso_exports.datetime({ offset: true }).nullish(), () => void 0),
  status: defaultOnError(zQuotaMeterStatus.nullish(), () => void 0),
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zQuotaPool = object({
  poolId: zQuotaPoolId,
  label: defaultOnError(string2().nullish(), () => void 0),
  description: defaultOnError(string2().nullish(), () => void 0),
  url: defaultOnError(url().nullish(), () => void 0),
  state: defaultOnError(zQuotaPoolState.nullish(), () => void 0),
  meters: requiredDefaultOnError(vecSkipError(zQuotaMeter), () => []),
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zQuotaStatusResponse = object({
  pools: requiredDefaultOnError(vecSkipError(zQuotaPool), () => []),
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zSessionModeId = string2();
var zSessionMode = object({
  id: zSessionModeId,
  name: string2(),
  description: defaultOnError(string2().nullish(), () => void 0),
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zSessionModeState = object({
  currentModeId: zSessionModeId,
  availableModes: requiredDefaultOnError(vecSkipError(zSessionMode), () => []),
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zSessionConfigId = string2();
var zSessionConfigOptionCategory = union([
  literal("mode"),
  literal("model"),
  literal("model_config"),
  literal("speed"),
  literal("thought_level"),
  string2()
]);
var zSessionConfigValueId = string2();
var zSessionConfigSelectOption = object({
  value: zSessionConfigValueId,
  name: string2(),
  description: defaultOnError(string2().nullish(), () => void 0),
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zSessionConfigGroupId = string2();
var zSessionConfigSelectGroup = object({
  group: zSessionConfigGroupId,
  name: string2(),
  options: requiredDefaultOnError(vecSkipError(zSessionConfigSelectOption), () => []),
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zSessionConfigSelectOptions = union([
  array(zSessionConfigSelectOption),
  array(zSessionConfigSelectGroup)
]);
var zSessionConfigSelect = object({
  currentValue: zSessionConfigValueId,
  options: zSessionConfigSelectOptions
});
var zSessionConfigBoolean = object({
  currentValue: boolean2()
});
var zSessionConfigOption = intersection(union([
  zSessionConfigSelect.and(object({
    type: literal("select")
  })),
  zSessionConfigBoolean.and(object({
    type: literal("boolean")
  }))
]), object({
  id: zSessionConfigId,
  name: string2(),
  description: defaultOnError(string2().nullish(), () => void 0),
  category: defaultOnError(zSessionConfigOptionCategory.nullish(), () => void 0),
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
}));
var zNewSessionResponse = object({
  sessionId: zSessionId,
  modes: defaultOnError(zSessionModeState.nullish(), () => void 0),
  configOptions: defaultOnError(vecSkipError(zSessionConfigOption).nullish(), () => void 0),
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zLoadSessionResponse = object({
  modes: defaultOnError(zSessionModeState.nullish(), () => void 0),
  configOptions: defaultOnError(vecSkipError(zSessionConfigOption).nullish(), () => void 0),
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zSessionInfo = object({
  sessionId: zSessionId,
  cwd: string2(),
  additionalDirectories: defaultOnError(vecSkipError(string2()).optional(), () => []),
  title: defaultOnError(string2().nullish(), () => void 0),
  updatedAt: defaultOnError(string2().nullish(), () => void 0),
  archived: defaultOnError(boolean2().nullish(), () => void 0),
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zListSessionsResponse = object({
  sessions: requiredDefaultOnError(vecSkipError(zSessionInfo), () => []),
  nextCursor: defaultOnError(string2().nullish(), () => void 0),
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zDeleteSessionResponse = object({
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zForkSessionResponse = object({
  sessionId: zSessionId,
  modes: defaultOnError(zSessionModeState.nullish(), () => void 0),
  configOptions: defaultOnError(vecSkipError(zSessionConfigOption).nullish(), () => void 0),
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zRewindSessionResponse = object({
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zArchiveSessionResponse = object({
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zUnarchiveSessionResponse = object({
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zSessionStatus = union([
  literal("open"),
  literal("saved"),
  string2()
]);
var zSessionStatusResponse = object({
  status: zSessionStatus,
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zSessionOptionsResponse = object({
  modes: defaultOnError(zSessionModeState.nullish(), () => void 0),
  configOptions: defaultOnError(vecSkipError(zSessionConfigOption).nullish(), () => void 0),
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zSetSessionTitleResponse = object({
  title: string2(),
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zResumeSessionResponse = object({
  modes: defaultOnError(zSessionModeState.nullish(), () => void 0),
  configOptions: defaultOnError(vecSkipError(zSessionConfigOption).nullish(), () => void 0),
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zCloseSessionResponse = object({
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zSetSessionModeResponse = object({
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zSetSessionConfigOptionResponse = object({
  configOptions: requiredDefaultOnError(vecSkipError(zSessionConfigOption), () => []),
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zStopReason = union([
  literal("end_turn"),
  literal("max_tokens"),
  literal("max_turn_requests"),
  literal("refusal"),
  literal("cancelled")
]);
var zUsage = object({
  totalTokens: wideInt().gte(0),
  inputTokens: wideInt().gte(0),
  outputTokens: wideInt().gte(0),
  thoughtTokens: defaultOnError(wideInt().gte(0).nullish(), () => void 0),
  cachedReadTokens: defaultOnError(wideInt().gte(0).nullish(), () => void 0),
  cachedWriteTokens: defaultOnError(wideInt().gte(0).nullish(), () => void 0),
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zPromptResponse = object({
  stopReason: zStopReason,
  usage: defaultOnError(zUsage.nullish(), () => void 0),
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zExtResponse = unknown();
var zErrorCode = union([
  literal(-32700),
  literal(-32600),
  literal(-32601),
  literal(-32602),
  literal(-32603),
  literal(-32800),
  literal(-32e3),
  literal(-32002),
  literal(-32003),
  literal(-32004),
  int().min(-2147483648, {
    error: "Invalid value: Expected int32 to be >= -2147483648"
  }).max(2147483647, {
    error: "Invalid value: Expected int32 to be <= 2147483647"
  })
]);
var zError = object({
  code: zErrorCode,
  message: string2(),
  data: defaultOnError(unknown().optional(), () => void 0)
});
var zAgentResponse = union([
  object({
    id: zRequestId,
    result: union([
      zInitializeResponse,
      zAuthenticateResponse,
      zListProvidersResponse,
      zSetProviderResponse,
      zDisableProviderResponse,
      zLogoutResponse,
      zAuthStatusResponse,
      zQuotaStatusResponse,
      zNewSessionResponse,
      zLoadSessionResponse,
      zListSessionsResponse,
      zDeleteSessionResponse,
      zForkSessionResponse,
      zRewindSessionResponse,
      zArchiveSessionResponse,
      zUnarchiveSessionResponse,
      zSessionStatusResponse,
      zSessionOptionsResponse,
      zSetSessionTitleResponse,
      zResumeSessionResponse,
      zCloseSessionResponse,
      zSetSessionModeResponse,
      zSetSessionConfigOptionResponse,
      zPromptResponse,
      zExtResponse
    ])
  }),
  object({
    id: zRequestId,
    error: zError
  })
]);
var zMessageId = string2();
var zContentChunk = object({
  content: zContentBlock,
  messageId: defaultOnError(zMessageId.nullish(), () => void 0),
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zToolCall = object({
  toolCallId: zToolCallId,
  title: string2(),
  name: defaultOnError(string2().nullish(), () => void 0),
  kind: defaultOnError(zToolKind.optional(), () => void 0),
  status: defaultOnError(zToolCallStatus.optional(), () => void 0),
  content: defaultOnError(vecSkipError(zToolCallContent).optional(), () => []),
  locations: defaultOnError(vecSkipError(zToolCallLocation).optional(), () => []),
  rawInput: defaultOnError(unknown().optional(), () => void 0),
  rawOutput: defaultOnError(unknown().optional(), () => void 0),
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zPlanEntryPriority = union([
  literal("high"),
  literal("medium"),
  literal("low")
]);
var zPlanEntryStatus = union([
  literal("pending"),
  literal("in_progress"),
  literal("completed")
]);
var zPlanEntry = object({
  content: string2(),
  priority: zPlanEntryPriority,
  status: zPlanEntryStatus,
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zPlan = object({
  entries: requiredDefaultOnError(vecSkipError(zPlanEntry), () => []),
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zPlanId = string2();
var zPlanItems = object({
  planId: zPlanId,
  entries: requiredDefaultOnError(vecSkipError(zPlanEntry), () => []),
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zPlanMarkdown = object({
  planId: zPlanId,
  content: string2(),
  path: defaultOnError(string2().nullish(), () => void 0),
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zPlanUpdateContent = union([
  zPlanItems.and(object({
    type: literal("items")
  })),
  zPlanMarkdown.and(object({
    type: literal("markdown")
  }))
]);
var zPlanUpdate = object({
  plan: zPlanUpdateContent,
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zPlanRemoved = object({
  planId: zPlanId,
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zUnstructuredCommandInput = object({
  hint: string2(),
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zAvailableCommandInput = zUnstructuredCommandInput;
var zAvailableCommand = object({
  name: string2(),
  description: string2(),
  input: defaultOnError(zAvailableCommandInput.nullish(), () => void 0),
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zAvailableCommandsUpdate = object({
  availableCommands: requiredDefaultOnError(vecSkipError(zAvailableCommand), () => []),
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zCurrentModeUpdate = object({
  currentModeId: zSessionModeId,
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zConfigOptionUpdate = object({
  configOptions: requiredDefaultOnError(vecSkipError(zSessionConfigOption), () => []),
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zSessionInfoUpdate = object({
  title: defaultOnError(string2().nullish(), () => void 0),
  updatedAt: defaultOnError(string2().nullish(), () => void 0),
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zCost = object({
  amount: number2(),
  currency: string2(),
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zUsageUpdate = object({
  used: wideInt().gte(0),
  size: wideInt().gte(0),
  cost: defaultOnError(zCost.nullish(), () => void 0),
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zNoticeSeverity = union([
  literal("info"),
  literal("warning"),
  literal("error"),
  string2()
]);
var zNotice = object({
  severity: zNoticeSeverity,
  title: string2().min(1),
  description: defaultOnError(string2().nullish(), () => void 0),
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zCompactionId = string2();
var zCompactionStatus = union([
  literal("in_progress"),
  literal("completed"),
  literal("failed"),
  literal("cancelled"),
  string2()
]);
var zCompactionUpdate = object({
  compactionId: zCompactionId,
  status: zCompactionStatus,
  summary: defaultOnError(vecSkipError(zContentBlock).nullish(), () => void 0),
  error: defaultOnError(string2().nullish(), () => void 0),
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zCompactionSummaryChunk = object({
  compactionId: zCompactionId,
  content: zContentBlock,
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zPromptSuggestion = object({
  prompt: array(zContentBlock).min(1),
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zPromptSuggestionsUpdate = object({
  suggestions: vecSkipError(zPromptSuggestion),
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zCursorId = string2();
var zCursorForkCapabilities = object({
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zCursorRewindCapabilities = object({
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zCursorCapabilities = object({
  fork: defaultOnError(zCursorForkCapabilities.nullish(), () => void 0),
  rewind: defaultOnError(zCursorRewindCapabilities.nullish(), () => void 0),
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zCursorAnchorPosition = union([
  literal("before"),
  literal("after"),
  string2()
]);
var zCursorMessageAnchor = object({
  messageId: zMessageId,
  position: zCursorAnchorPosition,
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zCursorToolCallAnchor = object({
  toolCallId: zToolCallId,
  position: zCursorAnchorPosition,
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zCursorCompactionAnchor = object({
  compactionId: zCompactionId,
  position: zCursorAnchorPosition,
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zCursorAnchor = preserveCustomPayload(union([
  zCursorMessageAnchor.and(object({
    type: literal("user_message")
  })),
  zCursorMessageAnchor.and(object({
    type: literal("agent_message")
  })),
  zCursorMessageAnchor.and(object({
    type: literal("agent_thought")
  })),
  zCursorMessageAnchor.and(object({
    type: literal("session_message")
  })),
  zCursorToolCallAnchor.and(object({
    type: literal("tool_call")
  })),
  zCursorCompactionAnchor.and(object({
    type: literal("compaction")
  })),
  excludeKnownTags(object({
    type: string2()
  }), "type", [
    "agent_message",
    "agent_thought",
    "compaction",
    "session_message",
    "tool_call",
    "user_message"
  ])
]), "type", [
  "agent_message",
  "agent_thought",
  "compaction",
  "session_message",
  "tool_call",
  "user_message"
]);
var zCursorUpdate = object({
  cursorId: zCursorId,
  capabilities: defaultOnError(zCursorCapabilities.nullish(), () => void 0),
  anchor: zCursorAnchor.nullish(),
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zSessionRewound = object({
  cursorId: zCursorId,
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zSessionCancelCapabilities = object({
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zSubagentSessionCapabilities = object({
  cancel: defaultOnError(zSessionCancelCapabilities.nullish(), () => void 0),
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zRunningStateUpdate = object({
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zErrorStopReason = object({
  error: defaultOnError(zError.nullish(), () => void 0)
});
var zIdleStateUpdate = defaultOnErrorOptionalStringTag(preserveCustomPayload(intersection(union([
  object({
    stopReason: literal("end_turn")
  }),
  object({
    stopReason: literal("max_tokens")
  }),
  object({
    stopReason: literal("max_turn_requests")
  }),
  object({
    stopReason: literal("refusal")
  }),
  object({
    stopReason: literal("cancelled")
  }),
  zErrorStopReason.and(object({
    stopReason: literal("error")
  })),
  excludeKnownTags(object({
    stopReason: string2()
  }), "stopReason", [
    "cancelled",
    "end_turn",
    "error",
    "max_tokens",
    "max_turn_requests",
    "refusal"
  ]),
  object({
    stopReason: _null3().optional()
  })
]), object({
  usage: defaultOnError(zUsage.nullish(), () => void 0),
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0),
  stopReason: defaultOnError(string2().nullish(), () => void 0)
})), "stopReason", [
  "cancelled",
  "end_turn",
  "error",
  "max_tokens",
  "max_turn_requests",
  "refusal"
]), "stopReason");
var zRequiresActionStateUpdate = object({
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zUnknownStateUpdate = object({
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zStateUpdate = preserveCustomPayload(union([
  zRunningStateUpdate.and(object({
    state: literal("running")
  })),
  zIdleStateUpdate.and(object({
    state: literal("idle")
  })),
  zRequiresActionStateUpdate.and(object({
    state: literal("requires_action")
  })),
  zUnknownStateUpdate.and(object({
    state: literal("unknown")
  })),
  excludeKnownTags(object({
    state: string2()
  }), "state", ["idle", "requires_action", "running", "unknown"])
]), "state", ["idle", "requires_action", "running", "unknown"]);
var zSubagentUpdate = object({
  sessionId: zSessionId,
  title: defaultOnError(string2().nullish(), () => void 0),
  description: defaultOnError(string2().nullish(), () => void 0),
  capabilities: defaultOnError(zSubagentSessionCapabilities.nullish(), () => void 0),
  state: defaultOnError(zStateUpdate.nullish(), () => void 0),
  cwd: string2().nullish(),
  additionalDirectories: array(string2()).nullish(),
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zSessionMessage = object({
  messageId: zMessageId,
  senderSessionId: defaultOnError(zSessionId.nullish(), () => void 0),
  recipientSessionId: defaultOnError(zSessionId.nullish(), () => void 0),
  senderMessageId: defaultOnError(zMessageId.nullish(), () => void 0),
  recipientMessageId: defaultOnError(zMessageId.nullish(), () => void 0),
  content: defaultOnError(vecSkipError(zContentBlock).nullish(), () => void 0),
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zSessionMessageChunk = object({
  messageId: zMessageId,
  content: zContentBlock,
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zSessionUpdate = union([
  zContentChunk.and(object({
    sessionUpdate: literal("user_message_chunk")
  })),
  zContentChunk.and(object({
    sessionUpdate: literal("agent_message_chunk")
  })),
  zContentChunk.and(object({
    sessionUpdate: literal("agent_thought_chunk")
  })),
  zToolCall.and(object({
    sessionUpdate: literal("tool_call")
  })),
  zToolCallUpdate.and(object({
    sessionUpdate: literal("tool_call_update")
  })),
  zPlan.and(object({
    sessionUpdate: literal("plan")
  })),
  zPlanUpdate.and(object({
    sessionUpdate: literal("plan_update")
  })),
  zPlanRemoved.and(object({
    sessionUpdate: literal("plan_removed")
  })),
  zAvailableCommandsUpdate.and(object({
    sessionUpdate: literal("available_commands_update")
  })),
  zCurrentModeUpdate.and(object({
    sessionUpdate: literal("current_mode_update")
  })),
  zConfigOptionUpdate.and(object({
    sessionUpdate: literal("config_option_update")
  })),
  zSessionInfoUpdate.and(object({
    sessionUpdate: literal("session_info_update")
  })),
  zUsageUpdate.and(object({
    sessionUpdate: literal("usage_update")
  })),
  zNotice.and(object({
    sessionUpdate: literal("notice")
  })),
  zCompactionUpdate.and(object({
    sessionUpdate: literal("compaction_update")
  })),
  zCompactionSummaryChunk.and(object({
    sessionUpdate: literal("compaction_summary_chunk")
  })),
  zPromptSuggestionsUpdate.and(object({
    sessionUpdate: literal("prompt_suggestions_update")
  })),
  zCursorUpdate.and(object({
    sessionUpdate: literal("cursor_update")
  })),
  zSessionRewound.and(object({
    sessionUpdate: literal("session_rewound")
  })),
  zSubagentUpdate.and(object({
    sessionUpdate: literal("subagent_update")
  })),
  zSessionMessage.and(object({
    sessionUpdate: literal("session_message")
  })),
  zSessionMessageChunk.and(object({
    sessionUpdate: literal("session_message_chunk")
  }))
]);
var zSessionNotification = object({
  sessionId: zSessionId,
  update: zSessionUpdate,
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zCompleteElicitationNotification = object({
  elicitationId: zElicitationId,
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zAuthStatusUpdateNotification = object({
  state: zAuthState,
  accounts: defaultOnError(vecSkipError(zAuthAccount).optional(), () => []),
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zQuotaStatusUpdateNotification = object({
  pools: requiredDefaultOnError(vecSkipError(zQuotaPool), () => []),
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zExtNotification = unknown();
var zAgentNotification = object({
  method: string2(),
  params: union([
    zSessionNotification,
    zCompleteElicitationNotification,
    zAuthStatusUpdateNotification,
    zQuotaStatusUpdateNotification,
    zExtNotification
  ]).nullish()
});
var zFileSystemCapabilities = object({
  readTextFile: defaultOnError(boolean2().optional().default(false), () => false),
  writeTextFile: defaultOnError(boolean2().optional().default(false), () => false),
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zCompactionCapabilities = record(string2(), unknown());
var zBooleanConfigOptionCapabilities = object({
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zSessionConfigOptionsCapabilities = object({
  boolean: defaultOnError(zBooleanConfigOptionCapabilities.nullish(), () => void 0),
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zNoticeCapabilities = record(string2(), unknown());
var zPromptSuggestionsImageCapabilities = object({
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zPromptSuggestionsAudioCapabilities = object({
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zPromptSuggestionsEmbeddedContextCapabilities = object({
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zPromptSuggestionsCapabilities = object({
  image: defaultOnError(zPromptSuggestionsImageCapabilities.nullish(), () => void 0),
  audio: defaultOnError(zPromptSuggestionsAudioCapabilities.nullish(), () => void 0),
  embeddedContext: defaultOnError(zPromptSuggestionsEmbeddedContextCapabilities.nullish(), () => void 0),
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zSessionCursorsCapabilities = record(string2(), unknown());
var zSessionRewindCapabilities = record(string2(), unknown());
var zClientSessionCapabilities = object({
  compaction: defaultOnError(zCompactionCapabilities.nullish(), () => void 0),
  configOptions: defaultOnError(zSessionConfigOptionsCapabilities.nullish(), () => void 0),
  notices: defaultOnError(zNoticeCapabilities.nullish(), () => void 0),
  promptSuggestions: defaultOnError(zPromptSuggestionsCapabilities.nullish(), () => void 0),
  cursors: defaultOnError(zSessionCursorsCapabilities.nullish(), () => void 0),
  rewind: defaultOnError(zSessionRewindCapabilities.nullish(), () => void 0),
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zSubagentCapabilities = object({
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zPlanCapabilities = object({
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zAuthCapabilities = object({
  terminal: defaultOnError(boolean2().optional().default(false), () => false),
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zElicitationFormCapabilities = object({
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zElicitationUrlCapabilities = object({
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zElicitationCapabilities = object({
  form: defaultOnError(zElicitationFormCapabilities.nullish(), () => void 0),
  url: defaultOnError(zElicitationUrlCapabilities.nullish(), () => void 0),
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zClientCapabilities = object({
  fs: defaultOnError(zFileSystemCapabilities.optional().default({ readTextFile: false, writeTextFile: false }), () => ({ readTextFile: false, writeTextFile: false })),
  terminal: defaultOnError(boolean2().optional().default(false), () => false),
  session: defaultOnError(zClientSessionCapabilities.nullish(), () => void 0),
  subagents: defaultOnError(zSubagentCapabilities.nullish(), () => void 0),
  plan: defaultOnError(zPlanCapabilities.nullish(), () => void 0),
  auth: defaultOnError(zAuthCapabilities.optional().default({ terminal: false }), () => ({ terminal: false })),
  elicitation: defaultOnError(zElicitationCapabilities.nullish(), () => void 0),
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zInitializeRequest = object({
  protocolVersion: zProtocolVersion,
  clientCapabilities: defaultOnError(zClientCapabilities.optional().default({
    fs: { readTextFile: false, writeTextFile: false },
    terminal: false,
    auth: { terminal: false }
  }), () => ({
    fs: { readTextFile: false, writeTextFile: false },
    terminal: false,
    auth: { terminal: false }
  })),
  clientInfo: defaultOnError(zImplementation.nullish(), () => void 0),
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zAuthenticateRequest = object({
  methodId: zAuthMethodId,
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zListProvidersRequest = object({
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zSetProviderRequest = object({
  providerId: zProviderId,
  apiType: zLlmProtocol,
  baseUrl: string2(),
  headers: record(string2(), string2()).optional(),
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zDisableProviderRequest = object({
  providerId: zProviderId,
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zLogoutRequest = object({
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zAuthStatusRequest = object({
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zQuotaStatusRequest = object({
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zHttpHeader = object({
  name: string2(),
  value: string2(),
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zMcpServerHttp = object({
  name: string2(),
  url: string2(),
  headers: defaultOnNull(array(zHttpHeader), () => []),
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zMcpServerSse = object({
  name: string2(),
  url: string2(),
  headers: defaultOnNull(array(zHttpHeader), () => []),
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zMcpServerAcp = object({
  name: string2(),
  serverId: zMcpServerAcpId,
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zMcpServerStdio = object({
  name: string2(),
  command: string2(),
  args: defaultOnNull(array(string2()), () => []),
  env: defaultOnNull(array(zEnvVariable), () => []),
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zMcpServer = union([
  zMcpServerHttp.and(object({
    type: literal("http")
  })),
  zMcpServerSse.and(object({
    type: literal("sse")
  })),
  zMcpServerAcp.and(object({
    type: literal("acp")
  })),
  untaggedFallback(zMcpServerStdio, "type", { allowed: ["stdio"] })
]);
var zSystemPromptMode = union([
  literal("append"),
  literal("override"),
  string2()
]);
var zSystemPrompt = object({
  mode: zSystemPromptMode,
  content: array(zContentBlock),
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zInitialSessionConfigOption = intersection(union([
  object({
    type: literal("boolean"),
    value: boolean2()
  }),
  untaggedFallback(object({
    value: zSessionConfigValueId
  }), "type", { reserved: ["boolean"] })
]), object({
  configId: zSessionConfigId,
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
}));
var zNewSessionRequest = object({
  cwd: string2(),
  additionalDirectories: defaultOnNull(array(string2()), () => []).optional(),
  mcpServers: defaultOnNull(array(zMcpServer), () => []),
  systemPrompt: zSystemPrompt.nullish(),
  configOptions: defaultOnNull(array(zInitialSessionConfigOption), () => []).optional(),
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zLoadSessionRequest = object({
  mcpServers: defaultOnNull(array(zMcpServer), () => []),
  cwd: string2(),
  additionalDirectories: defaultOnNull(array(string2()), () => []).optional(),
  sessionId: zSessionId,
  systemPrompt: zSystemPrompt.nullish(),
  configOptions: defaultOnNull(array(zInitialSessionConfigOption), () => []).optional(),
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zSessionArchiveFilter = union([
  literal("exclude"),
  literal("include"),
  literal("only"),
  string2()
]);
var zListSessionsRequest = object({
  cwd: string2().nullish(),
  cursor: string2().nullish(),
  archived: zSessionArchiveFilter.nullish(),
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zDeleteSessionRequest = object({
  sessionId: zSessionId,
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zForkSessionRequest = object({
  sessionId: zSessionId,
  cursorId: zCursorId.nullish(),
  cwd: string2(),
  additionalDirectories: defaultOnNull(array(string2()), () => []).optional(),
  mcpServers: defaultOnNull(array(zMcpServer), () => []).optional(),
  systemPrompt: zSystemPrompt.nullish(),
  configOptions: defaultOnNull(array(zInitialSessionConfigOption), () => []).optional(),
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zRewindSessionRequest = object({
  sessionId: zSessionId,
  cursorId: zCursorId,
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zArchiveSessionRequest = object({
  sessionId: zSessionId,
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zUnarchiveSessionRequest = object({
  sessionId: zSessionId,
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zSessionStatusRequest = object({
  sessionId: zSessionId,
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zSessionOptionsRequest = object({
  cwd: string2(),
  additionalDirectories: defaultOnNull(array(string2()), () => []).optional(),
  sessionId: zSessionId.nullish(),
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zSetSessionTitleRequest = object({
  sessionId: zSessionId,
  title: string2(),
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zResumeSessionRequest = object({
  sessionId: zSessionId,
  cwd: string2(),
  additionalDirectories: defaultOnNull(array(string2()), () => []).optional(),
  mcpServers: defaultOnNull(array(zMcpServer), () => []).optional(),
  systemPrompt: zSystemPrompt.nullish(),
  configOptions: defaultOnNull(array(zInitialSessionConfigOption), () => []).optional(),
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zCloseSessionRequest = object({
  sessionId: zSessionId,
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zSetSessionModeRequest = object({
  sessionId: zSessionId,
  modeId: zSessionModeId,
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zSetSessionConfigOptionRequest = intersection(union([
  object({
    type: literal("boolean"),
    value: boolean2()
  }),
  untaggedFallback(object({
    value: zSessionConfigValueId
  }), "type", { reserved: ["boolean"] })
]), object({
  sessionId: zSessionId,
  configId: zSessionConfigId,
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
}));
var zPromptRequest = object({
  sessionId: zSessionId,
  prompt: array(zContentBlock),
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zClientRequest = object({
  id: zRequestId,
  method: string2(),
  params: union([
    zInitializeRequest,
    zAuthenticateRequest,
    zListProvidersRequest,
    zSetProviderRequest,
    zDisableProviderRequest,
    zLogoutRequest,
    zAuthStatusRequest,
    zQuotaStatusRequest,
    zNewSessionRequest,
    zLoadSessionRequest,
    zListSessionsRequest,
    zDeleteSessionRequest,
    zForkSessionRequest,
    zRewindSessionRequest,
    zArchiveSessionRequest,
    zUnarchiveSessionRequest,
    zSessionStatusRequest,
    zSessionOptionsRequest,
    zSetSessionTitleRequest,
    zResumeSessionRequest,
    zCloseSessionRequest,
    zSetSessionModeRequest,
    zSetSessionConfigOptionRequest,
    zPromptRequest,
    zExtRequest
  ]).nullish()
});
var zWriteTextFileResponse = object({
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zReadTextFileResponse = object({
  content: string2(),
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zSelectedPermissionOutcome = object({
  optionId: zPermissionOptionId,
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zRequestPermissionOutcome = union([
  object({
    outcome: literal("cancelled")
  }),
  zSelectedPermissionOutcome.and(object({
    outcome: literal("selected")
  }))
]);
var zRequestPermissionResponse = object({
  outcome: zRequestPermissionOutcome,
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zCreateTerminalResponse = object({
  terminalId: zTerminalId,
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zTerminalExitStatus = object({
  exitCode: defaultOnError(int().gte(0).max(4294967295, {
    error: "Invalid value: Expected uint32 to be <= 4294967295"
  }).nullish(), () => void 0),
  signal: defaultOnError(string2().nullish(), () => void 0),
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zTerminalOutputResponse = object({
  output: string2(),
  truncated: boolean2(),
  exitStatus: defaultOnError(zTerminalExitStatus.nullish(), () => void 0),
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zReleaseTerminalResponse = object({
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zWaitForTerminalExitResponse = object({
  exitCode: defaultOnError(int().gte(0).max(4294967295, {
    error: "Invalid value: Expected uint32 to be <= 4294967295"
  }).nullish(), () => void 0),
  signal: defaultOnError(string2().nullish(), () => void 0),
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zKillTerminalResponse = object({
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zElicitationContentValue = union([
  string2(),
  wideInt(),
  number2(),
  boolean2(),
  array(string2())
]);
var zElicitationAcceptAction = object({
  content: record(string2(), zElicitationContentValue).nullish()
});
var zCreateElicitationResponse = preserveCustomPayload(intersection(union([
  zElicitationAcceptAction.and(object({
    action: literal("accept")
  })),
  object({
    action: literal("decline")
  }),
  object({
    action: literal("cancel")
  }),
  excludeKnownTags(object({
    action: string2()
  }), "action", ["accept", "cancel", "decline"])
]), object({
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
})), "action", ["accept", "cancel", "decline"]);
var zMcpError = looseObject({
  code: int().min(-2147483648, {
    error: "Invalid value: Expected int32 to be >= -2147483648"
  }).max(2147483647, {
    error: "Invalid value: Expected int32 to be <= 2147483647"
  }),
  message: string2(),
  data: unknown().optional()
});
var zMessageMcpResponse = union([
  object({
    result: unknown(),
    _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
  }),
  object({
    error: zMcpError,
    _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
  })
]);
var zClientResponse = union([
  object({
    id: zRequestId,
    result: union([
      zWriteTextFileResponse,
      zReadTextFileResponse,
      zRequestPermissionResponse,
      zCreateTerminalResponse,
      zTerminalOutputResponse,
      zReleaseTerminalResponse,
      zWaitForTerminalExitResponse,
      zKillTerminalResponse,
      zCreateElicitationResponse,
      zMessageMcpResponse,
      zExtResponse
    ])
  }),
  object({
    id: zRequestId,
    error: zError
  })
]);
var zCancelNotification = object({
  sessionId: zSessionId,
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zMessageMcpNotification = object({
  serverId: zMcpServerAcpId,
  requestId: zMcpRequestId,
  method: string2(),
  params: record(string2(), unknown()).nullish(),
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zClientNotification = object({
  method: string2(),
  params: union([zCancelNotification, zMessageMcpNotification, zExtNotification]).nullish()
});
var zCancelRequestNotification = object({
  requestId: zRequestId,
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zInitializeProxyRequest = zInitializeRequest;
var zProxySuccessorRequest = object({
  method: string2(),
  params: unknown().optional(),
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zProxyRequest = object({
  id: zRequestId,
  method: string2(),
  params: union([zInitializeProxyRequest, zProxySuccessorRequest]).nullish()
});
var zInitializeProxyResponse = zInitializeResponse;
var zProxySuccessorResponse = unknown();
var zProxyResponse = union([
  object({
    id: zRequestId,
    result: union([zInitializeProxyResponse, zProxySuccessorResponse])
  }),
  object({
    id: zRequestId,
    error: zError
  })
]);
var zProxySuccessorNotification = object({
  method: string2(),
  params: unknown().optional(),
  _meta: defaultOnError(record(string2(), unknown()).nullish(), () => void 0)
});
var zProxyNotification = object({
  method: string2(),
  params: zProxySuccessorNotification.nullish()
});

// node_modules/@agentclientprotocol/sdk/dist/core/app-handlers.js
function parseParams(parser, params) {
  if (!parser) {
    return params;
  }
  if (typeof parser === "function") {
    return parser(params);
  }
  return parser.parse(params);
}
function sharedParamsParser(parser) {
  const results = /* @__PURE__ */ new WeakMap();
  return {
    /** Parses the params and shares the result with `parse`. */
    parseAndShare(params) {
      const result = parser.parse(params);
      results.set(params, result);
      return result;
    },
    /**
     * Returns the result shared for the params, or parses them when there is
     * none.
     */
    parse(params) {
      return results.get(params) ?? parser.parse(params);
    }
  };
}
function registerAppRequest(builder, spec, context, handler, serializeResponse, lifecycle) {
  const handle = async (params, responder, cx, method) => {
    try {
      const response = await handler(context(params, cx, responder.signal, responder.id, method));
      const sentResponse = serializeResponse ? serializeResponse(response) : response;
      lifecycle?.beforeResponse(params, sentResponse, cx);
      await responder.respond(sentResponse);
    } catch (error2) {
      lifecycle?.onError(cx, error2);
      throw error2;
    }
  };
  if (spec.method === "*") {
    builder.withFallbackHandler({
      handleMessage: async (message, cx) => {
        if (message.kind !== "request")
          return Handled.no(message);
        await handle(message.params, message.responder, cx, message.method);
        return Handled.yes();
      }
    });
  } else {
    builder.onReceiveRequest(spec.method, (params) => parseParams(spec.params, params), (params, responder, cx) => handle(params, responder, cx, spec.method));
  }
}
function registerAppNotification(builder, spec, context, handler) {
  if (spec.method === "*") {
    builder.withFallbackHandler({
      handleMessage: async (message, cx) => {
        if (message.kind !== "notification")
          return Handled.no(message);
        await handler(context(message.params, cx, cx.signal, message.method));
        return Handled.yes();
      }
    });
  } else {
    builder.onReceiveNotification(spec.method, (params) => parseParams(spec.params, params), (params, cx) => handler(context(params, cx, cx.signal, spec.method)));
  }
}

// node_modules/@agentclientprotocol/sdk/dist/core/connection-access.js
var connectionContextOf = /* @__PURE__ */ Symbol("connectionContextOf");

// node_modules/@agentclientprotocol/sdk/dist/v1/bindings.js
var initializedConnections = /* @__PURE__ */ new WeakSet();
function agentInitializationGate(enabled) {
  return {
    handleMessage(message, cx) {
      if (message.kind !== "request" || !enabled() || initializedConnections.has(cx)) {
        return Handled.no(message);
      }
      if (message.method !== AGENT_METHODS.initialize) {
        return message.responder.respondWithError(RequestError.invalidRequest(void 0, `ACP connection must be initialized before '${message.method}'`)).then(() => Handled.yes());
      }
      const { responder } = message;
      return Handled.no({
        ...message,
        responder: new RequestResponder(responder.id, (result) => {
          if ("result" in result) {
            initializedConnections.add(cx);
          }
          return responder.respondWithResult(result);
        }, responder.signal)
      });
    },
    describe: () => "agent-initialization"
  };
}
function emptyObjectResponse(response) {
  return response ?? {};
}
function isStream(value) {
  return typeof value === "object" && value !== null && "readable" in value && "writable" in value;
}
function memoryStreamPair() {
  const leftToRight = new TransformStream();
  const rightToLeft = new TransformStream();
  return [
    {
      readable: rightToLeft.readable,
      writable: leftToRight.writable
    },
    {
      readable: leftToRight.readable,
      writable: rightToLeft.writable
    }
  ];
}
var startActiveSession = /* @__PURE__ */ Symbol("startActiveSession");
var AcpContext = class {
  /** @internal */
  constructor(cx, currentRequestId) {
    __publicField(this, "cx");
    __publicField(this, "currentRequestId");
    this.cx = cx;
    this.currentRequestId = currentRequestId;
  }
  /**
   * JSON-RPC id of the request currently being handled.
   *
   * This is `undefined` for notification handlers and for contexts created
   * outside an inbound request, such as `connect(...)` and `connectWith(...)`.
   */
  get requestId() {
    return this.currentRequestId;
  }
  /** @internal */
  get connectionContext() {
    return this.cx;
  }
  /** @hidden SDK helpers use this to identify the connection. */
  [connectionContextOf]() {
    return this.cx;
  }
  /** @internal */
  sendRequest(method, params, mapResponse, options) {
    return this.cx.sendRequest(method, params, mapResponse, options);
  }
  /** @internal */
  sendNotification(method, params) {
    return this.cx.sendNotification(method, params);
  }
  /** @internal */
  addDynamicHandler(handler) {
    return this.cx.addDynamicHandler(handler);
  }
};
var AgentContext = class _AgentContext extends AcpContext {
  constructor(cx, requestId) {
    super(cx, requestId);
  }
  /** @internal */
  static create(cx, requestId) {
    return new _AgentContext(cx, requestId);
  }
  /**
   * Executes a command in a new client terminal.
   *
   * Returns a handle for reading output, waiting for exit, killing the command,
   * and releasing the terminal. Check the client's terminal capability first.
   * Use `await using` or call `release()` when finished.
   */
  async createTerminal(params, options) {
    const response = await this.request(CLIENT_METHODS.terminal_create, params, options);
    return TerminalHandle.create(response.terminalId, params.sessionId, this.connectionContext);
  }
  request(method, params, options) {
    const spec = clientRequestSpecsByMethod[method];
    return this.sendRequest(method, params, spec?.mapResponse, options);
  }
  notify(method, params) {
    return this.sendNotification(method, params);
  }
};
var ClientContext = class _ClientContext extends AcpContext {
  constructor(cx, requestId) {
    super(cx, requestId);
  }
  /** @internal */
  static create(cx, requestId) {
    return new _ClientContext(cx, requestId);
  }
  /** @internal */
  [startActiveSession](params, options) {
    return this.sendRequest(AGENT_METHODS.session_new, params, (response) => this.attachSession(response), options);
  }
  buildSession(cwdOrRequest) {
    if (typeof cwdOrRequest === "string") {
      return SessionBuilder.create(this, {
        cwd: cwdOrRequest,
        mcpServers: []
      });
    }
    return SessionBuilder.create(this, cwdOrRequest);
  }
  /**
   * Builds active-session helpers around a `session/new` response.
   */
  attachSession(response) {
    const updates = new AsyncQueue();
    const closeSignal = this.connectionContext.signal;
    const failUpdatesOnClose = () => {
      updates.fail(closeSignal.reason ?? new Error("ACP connection closed"));
    };
    if (closeSignal.aborted) {
      failUpdatesOnClose();
    } else {
      closeSignal.addEventListener("abort", failUpdatesOnClose);
    }
    const sessionRegistration = sessionUpdateRouter(this.connectionContext).attach(response, updates);
    const closeRegistration = new HandlerRegistration(() => {
      closeSignal.removeEventListener("abort", failUpdatesOnClose);
    });
    return ActiveSession.create(this, response, updates, [
      sessionRegistration,
      closeRegistration
    ]);
  }
  request(method, params, options) {
    const spec = agentRequestSpecsByMethod[method];
    return treatSessionNotFoundAsSuccess(method, this.sendRequest(method, params, spec?.mapResponse, options), () => spec?.mapResponse ? spec.mapResponse({}) : {});
  }
  notify(method, params) {
    return this.sendNotification(method, params);
  }
};
var AcpConnectionHandle = class {
  constructor(connection) {
    __publicField(this, "connection");
    this.connection = connection;
  }
  get signal() {
    return this.connection.signal;
  }
  get closed() {
    return this.connection.closed;
  }
  close(error2) {
    this.connection.close(error2);
  }
};
var AgentConnectionHandle = class extends AcpConnectionHandle {
  constructor(connection, connectHandlers = []) {
    super(connection);
    __publicField(this, "connectHandlers");
    __publicField(this, "client");
    __publicField(this, "didStartConnectHandlers", false);
    this.connectHandlers = connectHandlers;
    this.client = AgentContext.create(connection.getContext());
  }
  /** @internal */
  startConnectHandlers() {
    if (this.didStartConnectHandlers) {
      return;
    }
    this.didStartConnectHandlers = true;
    runConnectHandlers(this, this.connectHandlers);
  }
};
var ClientConnectionHandle = class extends AcpConnectionHandle {
  constructor(connection, connectHandlers = []) {
    super(connection);
    __publicField(this, "connectHandlers");
    __publicField(this, "agent");
    __publicField(this, "didStartConnectHandlers", false);
    this.connectHandlers = connectHandlers;
    this.agent = ClientContext.create(connection.getContext());
  }
  /** @internal */
  startConnectHandlers() {
    if (this.didStartConnectHandlers) {
      return;
    }
    this.didStartConnectHandlers = true;
    runConnectHandlers(this, this.connectHandlers);
  }
};
function agentConnection(connection, connectHandlers = []) {
  return new AgentConnectionHandle(connection, connectHandlers);
}
function clientConnection(connection, connectHandlers = []) {
  return new ClientConnectionHandle(connection, connectHandlers);
}
var AsyncQueue = class {
  constructor() {
    __publicField(this, "values", []);
    __publicField(this, "waiters", []);
    __publicField(this, "failed", false);
    __publicField(this, "failure");
  }
  enqueue(value) {
    if (this.failed) {
      return;
    }
    const waiter = this.waiters.shift();
    if (waiter) {
      waiter.resolve(value);
    } else {
      this.values.push({ kind: "value", value });
    }
  }
  reject(error2) {
    if (this.failed) {
      return;
    }
    if (this.waiters.length > 0) {
      for (const waiter of this.waiters.splice(0)) {
        waiter.reject(error2);
      }
      return;
    }
    this.values.push({ kind: "error", error: error2 });
  }
  clearErrors() {
    this.values = this.values.filter((entry) => entry.kind === "value");
  }
  fail(error2) {
    if (this.failed) {
      return;
    }
    this.failed = true;
    this.failure = error2;
    for (const waiter of this.waiters.splice(0)) {
      waiter.reject(error2);
    }
  }
  next() {
    if (this.values.length > 0) {
      const entry = this.values.shift();
      if (entry.kind === "error") {
        return Promise.reject(entry.error);
      }
      return Promise.resolve(entry.value);
    }
    if (this.failed) {
      return Promise.reject(this.failure);
    }
    return new Promise((resolve2, reject) => {
      this.waiters.push({ resolve: resolve2, reject });
    });
  }
};
function cloneNewSessionRequest(request) {
  return {
    ...request,
    additionalDirectories: request.additionalDirectories ? [...request.additionalDirectories] : void 0,
    mcpServers: [...request.mcpServers]
  };
}
var SessionBuilder = class _SessionBuilder {
  constructor(cx, request) {
    __publicField(this, "cx");
    __publicField(this, "request");
    this.cx = cx;
    this.request = cloneNewSessionRequest(request);
  }
  /** @internal */
  static create(cx, request) {
    return new _SessionBuilder(cx, request);
  }
  /**
   * Returns the `session/new` request that will be sent.
   *
   * The returned object is a defensive copy, so mutating it does not change the
   * builder.
   */
  toRequest() {
    return cloneNewSessionRequest(this.request);
  }
  /**
   * Replaces the additional workspace roots for this session.
   *
   * `additionalDirectories` expand the session's file-system scope without
   * changing `cwd`. Each path should be absolute.
   */
  withAdditionalDirectories(additionalDirectories) {
    this.request = {
      ...this.request,
      additionalDirectories: [...additionalDirectories]
    };
    return this;
  }
  /**
   * Adds one MCP server to the `session/new` request.
   */
  withMcpServer(mcpServer) {
    this.request = {
      ...this.request,
      mcpServers: [...this.request.mcpServers, mcpServer]
    };
    return this;
  }
  /**
   * Starts the session and returns an `ActiveSession` for prompting and reading
   * updates.
   *
   * Call `dispose()` on the returned session when you no longer need update
   * routing, or use `withSession(...)` to scope disposal automatically.
   */
  async start(options) {
    return this.cx[startActiveSession](this.toRequest(), options);
  }
  /**
   * Starts the session, runs `op`, and disposes the active-session update
   * routing when `op` finishes or throws.
   */
  async withSession(op) {
    const session = await this.start();
    try {
      return await op(session);
    } finally {
      session.dispose();
    }
  }
};
var ActiveSession = class _ActiveSession {
  constructor(cx, sessionResponse, updates, registrations) {
    __publicField(this, "cx");
    __publicField(this, "sessionResponse");
    __publicField(this, "updates");
    __publicField(this, "registrations");
    this.cx = cx;
    this.sessionResponse = sessionResponse;
    this.updates = updates;
    this.registrations = registrations;
  }
  /** @internal */
  static create(cx, sessionResponse, updates, registrations) {
    return new _ActiveSession(cx, sessionResponse, updates, registrations);
  }
  /**
   * Session ID returned by `session/new`.
   */
  get sessionId() {
    return this.sessionResponse.sessionId;
  }
  /**
   * Mode state returned when the session was created, if the agent provided it.
   */
  get modes() {
    return this.sessionResponse.modes;
  }
  /**
   * Metadata returned when the session was created.
   */
  get meta() {
    return this.sessionResponse._meta;
  }
  /**
   * Full response returned by `session/new`.
   */
  get newSessionResponse() {
    return this.sessionResponse;
  }
  /**
   * Sends a prompt to this session.
   *
   * Strings are converted to one text content block. A single content block is
   * wrapped in an array. The returned promise resolves with the final
   * `PromptResponse`, and the same completion is also queued as a `stop`
   * message for `nextUpdate()`.
   */
  prompt(prompt, options) {
    this.updates.clearErrors();
    const response = this.cx.request(AGENT_METHODS.session_prompt, {
      sessionId: this.sessionId,
      prompt: this.promptBlocks(prompt)
    }, options);
    void response.then((value) => {
      this.updates.enqueue({
        kind: "stop",
        response: value,
        stopReason: value.stopReason
      });
    }, (error2) => {
      this.updates.reject(error2);
    });
    return response;
  }
  /**
   * Reads the next update or stop message for this session.
   */
  nextUpdate() {
    return this.updates.next();
  }
  /**
   * Reads text chunks until the current prompt turn stops.
   *
   * Only `agent_message_chunk` updates with text content are appended. Other
   * update types are ignored by this helper; use `nextUpdate()` when you need
   * tool calls, plans, or the final `PromptResponse`.
   */
  async readText() {
    let output = "";
    for (; ; ) {
      const message = await this.nextUpdate();
      if (message.kind === "stop") {
        return output;
      }
      const { update } = message;
      if (update.sessionUpdate === "agent_message_chunk" && update.content.type === "text") {
        output += update.content.text;
      }
    }
  }
  /**
   * Stops routing updates to this active-session helper.
   *
   * This does not close the ACP session on the agent. Use `ClientContext`
   * session lifecycle methods when the protocol session itself should be closed
   * or deleted.
   */
  dispose() {
    for (const registration of this.registrations.splice(0)) {
      registration.dispose();
    }
    this.updates.fail(new Error("Active session disposed"));
  }
  /**
   * Supports explicit resource management with `using`.
   */
  [Symbol.dispose]() {
    this.dispose();
  }
  promptBlocks(prompt) {
    if (typeof prompt === "string") {
      return [{ type: "text", text: prompt }];
    }
    if (Array.isArray(prompt)) {
      return prompt;
    }
    return [prompt];
  }
};
function requestSpec(method, params, mapResponse) {
  return {
    method,
    // Match Rust's empty-payload handling without bypassing required fields.
    params: (value) => parseParams(params, value ?? {}),
    mapResponse
  };
}
function notificationSpec(method, params) {
  return { method, params };
}
function specsByMethod(specs) {
  const byMethod = {};
  for (const spec of Object.values(specs)) {
    byMethod[spec.method] = spec;
  }
  return byMethod;
}
var agentRequestSpecs = {
  initialize: requestSpec(AGENT_METHODS.initialize, zInitializeRequest),
  newSession: requestSpec(AGENT_METHODS.session_new, zNewSessionRequest),
  loadSession: requestSpec(AGENT_METHODS.session_load, zLoadSessionRequest, emptyObjectResponse),
  unstable_forkSession: requestSpec(AGENT_METHODS.session_fork, zForkSessionRequest),
  unstable_rewindSession: requestSpec(AGENT_METHODS.session_rewind, zRewindSessionRequest, emptyObjectResponse),
  listSessions: requestSpec(AGENT_METHODS.session_list, zListSessionsRequest),
  deleteSession: requestSpec(AGENT_METHODS.session_delete, zDeleteSessionRequest, emptyObjectResponse),
  unstable_archiveSession: requestSpec(AGENT_METHODS.session_archive, zArchiveSessionRequest, emptyObjectResponse),
  unstable_unarchiveSession: requestSpec(AGENT_METHODS.session_unarchive, zUnarchiveSessionRequest, emptyObjectResponse),
  unstable_sessionStatus: requestSpec(AGENT_METHODS.session_status, zSessionStatusRequest),
  unstable_sessionOptions: requestSpec(AGENT_METHODS.session_options, zSessionOptionsRequest),
  setSessionTitle: requestSpec(AGENT_METHODS.session_set_title, zSetSessionTitleRequest),
  resumeSession: requestSpec(AGENT_METHODS.session_resume, zResumeSessionRequest),
  closeSession: requestSpec(AGENT_METHODS.session_close, zCloseSessionRequest, emptyObjectResponse),
  setSessionMode: requestSpec(AGENT_METHODS.session_set_mode, zSetSessionModeRequest, emptyObjectResponse),
  setSessionConfigOption: requestSpec(AGENT_METHODS.session_set_config_option, zSetSessionConfigOptionRequest),
  authenticate: requestSpec(AGENT_METHODS.authenticate, zAuthenticateRequest, emptyObjectResponse),
  unstable_listProviders: requestSpec(AGENT_METHODS.providers_list, zListProvidersRequest),
  unstable_setProvider: requestSpec(AGENT_METHODS.providers_set, zSetProviderRequest, emptyObjectResponse),
  unstable_disableProvider: requestSpec(AGENT_METHODS.providers_disable, zDisableProviderRequest, emptyObjectResponse),
  logout: requestSpec(AGENT_METHODS.logout, zLogoutRequest, emptyObjectResponse),
  authStatus: requestSpec(AGENT_METHODS.auth_status, zAuthStatusRequest, (response) => zAuthStatusResponse.parse(response)),
  unstable_quotaStatus: requestSpec(AGENT_METHODS.quota_status, zQuotaStatusRequest, (response) => zQuotaStatusResponse.parse(response)),
  prompt: requestSpec(AGENT_METHODS.session_prompt, zPromptRequest)
};
var agentNotificationSpecs = {
  cancel: notificationSpec(AGENT_METHODS.session_cancel, zCancelNotification),
  unstable_messageMcp: notificationSpec(AGENT_METHODS.mcp_message, zMessageMcpNotification)
};
var clientRequestSpecs = {
  requestPermission: requestSpec(CLIENT_METHODS.session_request_permission, zRequestPermissionRequest),
  writeTextFile: requestSpec(CLIENT_METHODS.fs_write_text_file, zWriteTextFileRequest, emptyObjectResponse),
  readTextFile: requestSpec(CLIENT_METHODS.fs_read_text_file, zReadTextFileRequest),
  createTerminal: requestSpec(CLIENT_METHODS.terminal_create, zCreateTerminalRequest),
  terminalOutput: requestSpec(CLIENT_METHODS.terminal_output, zTerminalOutputRequest),
  releaseTerminal: requestSpec(CLIENT_METHODS.terminal_release, zReleaseTerminalRequest, emptyObjectResponse),
  waitForTerminalExit: requestSpec(CLIENT_METHODS.terminal_wait_for_exit, zWaitForTerminalExitRequest),
  killTerminal: requestSpec(CLIENT_METHODS.terminal_kill, zKillTerminalRequest, emptyObjectResponse),
  createElicitation: requestSpec(CLIENT_METHODS.elicitation_create, zCreateElicitationRequest),
  unstable_messageMcp: requestSpec(CLIENT_METHODS.mcp_message, zMessageMcpRequest)
};
var sessionUpdateParser = sharedParamsParser(zSessionNotification);
var clientNotificationSpecs = {
  sessionUpdate: notificationSpec(CLIENT_METHODS.session_update, sessionUpdateParser),
  completeElicitation: notificationSpec(CLIENT_METHODS.elicitation_complete, zCompleteElicitationNotification),
  authStatusUpdate: notificationSpec(CLIENT_METHODS.auth_status_update, zAuthStatusUpdateNotification),
  unstable_quotaStatusUpdate: notificationSpec(CLIENT_METHODS.quota_status_update, zQuotaStatusUpdateNotification)
};
var agentRequestSpecsByMethod = specsByMethod(agentRequestSpecs);
var agentNotificationSpecsByMethod = specsByMethod(agentNotificationSpecs);
var clientRequestSpecsByMethod = specsByMethod(clientRequestSpecs);
var clientNotificationSpecsByMethod = specsByMethod(clientNotificationSpecs);
function agentRequestContext(params, client2, signal, requestId, method) {
  return {
    method,
    params,
    requestId,
    signal,
    client: client2
  };
}
function agentNotificationContext(params, client2, signal, method) {
  return {
    method,
    params,
    signal,
    client: client2
  };
}
function clientRequestContext(params, agent, signal, requestId, method) {
  return {
    method,
    params,
    requestId,
    signal,
    agent
  };
}
function clientNotificationContext(params, agent, signal, method) {
  return {
    method,
    params,
    signal,
    agent
  };
}
var SessionUpdateRouter = class {
  constructor() {
    __publicField(this, "activeSessions", /* @__PURE__ */ new Map());
  }
  handleMessage(message) {
    if (message.kind !== "notification" || message.method !== CLIENT_METHODS.session_update) {
      return Handled.no(message);
    }
    const notification = sessionUpdateParser.parseAndShare(message.params);
    const update = {
      kind: "session_update",
      notification,
      update: notification.update
    };
    const activeSessions = this.activeSessions.get(notification.sessionId);
    if (activeSessions && activeSessions.size > 0) {
      for (const session of activeSessions) {
        session.enqueue(update);
      }
    }
    return Handled.no(message);
  }
  attach(response, updates) {
    const sessions = this.activeSessions.get(response.sessionId) ?? /* @__PURE__ */ new Set();
    sessions.add(updates);
    this.activeSessions.set(response.sessionId, sessions);
    return new HandlerRegistration(() => {
      sessions.delete(updates);
      if (sessions.size === 0) {
        this.activeSessions.delete(response.sessionId);
      }
    });
  }
};
var sessionUpdateRouters = /* @__PURE__ */ new WeakMap();
function sessionUpdateRouter(cx) {
  let router = sessionUpdateRouters.get(cx);
  if (!router) {
    router = new SessionUpdateRouter();
    sessionUpdateRouters.set(cx, router);
  }
  return router;
}
function runConnectHandlers(connection, handlers) {
  for (const handler of handlers) {
    let result;
    try {
      result = handler(connection);
    } catch (error2) {
      connection.close(error2);
      throw error2;
    }
    void Promise.resolve(result).catch((error2) => {
      connection.close(error2);
    });
  }
}
var appBuilder = /* @__PURE__ */ Symbol("appBuilder");
var runAgentConnectHandlers = /* @__PURE__ */ Symbol("runAgentConnectHandlers");
var runClientConnectHandlers = /* @__PURE__ */ Symbol("runClientConnectHandlers");
var AgentApp = class {
  constructor(options = {}) {
    __publicField(this, "builder", Connection.builder());
    __publicField(this, "connectHandlers", []);
    __publicField(this, "fallbackKinds", /* @__PURE__ */ new Set());
    __publicField(this, "hasInitializeHandler", false);
    this.builder.withHandler(agentInitializationGate(() => this.hasInitializeHandler));
    if (options.name) {
      this.builder.name(options.name);
    }
  }
  /** @internal */
  [appBuilder]() {
    return this.builder;
  }
  /** @internal */
  [runAgentConnectHandlers](connection) {
    runConnectHandlers(connection, this.connectHandlers);
  }
  connect(target, options = {}) {
    return this.connectConnection(target, options).connection;
  }
  /**
   * Connects this agent app to a stream or client app for the lifetime of `op`.
   *
   * The callback receives an `AgentContext` for calling client-side methods.
   * When `op` resolves or rejects, the connection is closed.
   */
  connectWith(target, op) {
    const { rawConnection, connection } = this.connectConnection(target);
    return rawConnection.runUntil(() => op(connection.client));
  }
  /**
   * Registers a handler that runs when this agent app opens a connection.
   *
   * Use this for connection-scoped work that needs to call client-side ACP
   * methods outside an inbound request handler, or to set up per-connection
   * state that the request handlers use.
   *
   * Handlers are called synchronously in registration order and are not
   * awaited. A handler that throws or rejects closes the connection. When they
   * are called depends on who opens the connection:
   *
   * - `connect(...)` and `connectWith(...)` call them before the connection
   *   handles its first inbound message, and so does the experimental
   *   `AgentProtocolRouter`'s `connect(...)` when it routes to this app. Only
   *   the work a handler does before its first `await` is guaranteed to come
   *   first.
   * - The experimental `AcpServer` calls them after the client has completed
   *   `initialize`, so messages they send cannot replace the initialize
   *   response. Request handlers, including `initialize`, can run before them.
   */
  onConnect(handler) {
    this.connectHandlers.push(handler);
    return this;
  }
  onRequest(method, handlerOrParams, handler) {
    if (method === "*") {
      if (handler)
        throw new Error("Wildcard handlers receive raw params; omit the parser.");
      if (this.fallbackKinds.has("request"))
        throw new Error("A request fallback is already registered.");
      this.fallbackKinds.add("request");
      return this.request({ method }, handlerOrParams);
    }
    if (handler) {
      return this.request({ method, params: handlerOrParams }, handler);
    }
    const spec = agentRequestSpecsByMethod[method];
    if (!spec) {
      throw new Error(`Unknown ACP request method '${method}'. Pass a params parser for custom methods.`);
    }
    if (method === AGENT_METHODS.initialize) {
      this.hasInitializeHandler = true;
    }
    return this.request(spec, handlerOrParams);
  }
  onNotification(method, handlerOrParams, handler) {
    if (method === "*") {
      if (handler)
        throw new Error("Wildcard handlers receive raw params; omit the parser.");
      if (this.fallbackKinds.has("notification"))
        throw new Error("A notification fallback is already registered.");
      this.fallbackKinds.add("notification");
      return this.notification({ method }, handlerOrParams);
    }
    if (handler) {
      return this.notification({ method, params: handlerOrParams }, handler);
    }
    const spec = agentNotificationSpecsByMethod[method];
    if (!spec) {
      throw new Error(`Unknown ACP notification method '${method}'. Pass a params parser for custom methods.`);
    }
    return this.notification(spec, handlerOrParams);
  }
  request(spec, handler) {
    registerAppRequest(this.builder, spec, (params, cx, signal, requestId, method) => agentRequestContext(params, AgentContext.create(cx, requestId), signal, requestId, method), handler, spec.mapResponse);
    return this;
  }
  notification(spec, handler) {
    registerAppNotification(this.builder, spec, (params, cx, signal, method) => agentNotificationContext(params, AgentContext.create(cx), signal, method), handler);
    return this;
  }
  connectConnection(target, options = {}) {
    if (isStream(target)) {
      const state2 = this.openStreamConnection(target);
      if (!options.deferConnectHandlers) {
        this[runAgentConnectHandlers](state2.connection);
      }
      return state2;
    }
    const [thisStream, peerStream] = memoryStreamPair();
    const peerRawConnection = target[appBuilder]().connect(peerStream);
    const peerConnection = clientConnection(peerRawConnection);
    const state = this.openStreamConnection(thisStream);
    void state.rawConnection.closed.then(() => peerRawConnection.closeFromPeer());
    void peerRawConnection.closed.then(() => state.rawConnection.closeFromPeer());
    try {
      target[runClientConnectHandlers](peerConnection);
      this[runAgentConnectHandlers](state.connection);
    } catch (error2) {
      peerConnection.close(error2);
      state.connection.close(error2);
      throw error2;
    }
    return state;
  }
  openStreamConnection(stream) {
    const rawConnection = this.builder.connect(stream);
    return {
      rawConnection,
      connection: agentConnection(rawConnection, this.connectHandlers)
    };
  }
};
function client(options) {
  return new ClientApp(options);
}
var ClientApp = class {
  constructor(options = {}) {
    __publicField(this, "builder", Connection.builder());
    __publicField(this, "connectHandlers", []);
    __publicField(this, "fallbackKinds", /* @__PURE__ */ new Set());
    if (options.name) {
      this.builder.name(options.name);
    }
    this.builder.withHandler({
      handleMessage: (message, cx) => sessionUpdateRouter(cx).handleMessage(message),
      describe: () => "client-session-update-router"
    });
  }
  /** @internal */
  [appBuilder]() {
    return this.builder;
  }
  /** @internal */
  [runClientConnectHandlers](connection) {
    runConnectHandlers(connection, this.connectHandlers);
  }
  connect(target) {
    return this.connectConnection(target).connection;
  }
  /**
   * Connects this client app to a stream or agent app for the lifetime of `op`.
   *
   * The callback receives a `ClientContext` for calling agent-side methods.
   * When `op` resolves or rejects, the connection is closed.
   */
  connectWith(target, op) {
    const { rawConnection, connection } = this.connectConnection(target);
    return rawConnection.runUntil(() => op(connection.agent));
  }
  /**
   * Registers a handler that runs when this client app opens a connection.
   *
   * Use this for connection-scoped work that needs to call agent-side ACP
   * methods outside an inbound request handler.
   */
  onConnect(handler) {
    this.connectHandlers.push(handler);
    return this;
  }
  onRequest(method, handlerOrParams, handler) {
    if (method === "*") {
      if (handler)
        throw new Error("Wildcard handlers receive raw params; omit the parser.");
      if (this.fallbackKinds.has("request"))
        throw new Error("A request fallback is already registered.");
      this.fallbackKinds.add("request");
      return this.request({ method }, handlerOrParams);
    }
    if (handler) {
      return this.request({ method, params: handlerOrParams }, handler);
    }
    const spec = clientRequestSpecsByMethod[method];
    if (!spec) {
      throw new Error(`Unknown ACP request method '${method}'. Pass a params parser for custom methods.`);
    }
    return this.request(spec, handlerOrParams);
  }
  onNotification(method, handlerOrParams, handler) {
    if (method === "*") {
      if (handler)
        throw new Error("Wildcard handlers receive raw params; omit the parser.");
      if (this.fallbackKinds.has("notification"))
        throw new Error("A notification fallback is already registered.");
      this.fallbackKinds.add("notification");
      return this.notification({ method }, handlerOrParams);
    }
    if (handler) {
      return this.notification({ method, params: handlerOrParams }, handler);
    }
    const spec = clientNotificationSpecsByMethod[method];
    if (!spec) {
      throw new Error(`Unknown ACP notification method '${method}'. Pass a params parser for custom methods.`);
    }
    return this.notification(spec, handlerOrParams);
  }
  request(spec, handler) {
    registerAppRequest(this.builder, spec, (params, cx, signal, requestId, method) => clientRequestContext(params, ClientContext.create(cx, requestId), signal, requestId, method), handler, spec.mapResponse);
    return this;
  }
  notification(spec, handler) {
    registerAppNotification(this.builder, spec, (params, cx, signal, method) => clientNotificationContext(params, ClientContext.create(cx), signal, method), handler);
    return this;
  }
  connectConnection(target) {
    if (isStream(target)) {
      const state2 = this.openStreamConnection(target);
      this[runClientConnectHandlers](state2.connection);
      return state2;
    }
    const [thisStream, peerStream] = memoryStreamPair();
    const peerRawConnection = target[appBuilder]().connect(peerStream);
    const peerConnection = agentConnection(peerRawConnection);
    const state = this.openStreamConnection(thisStream);
    void state.rawConnection.closed.then(() => peerRawConnection.closeFromPeer());
    void peerRawConnection.closed.then(() => state.rawConnection.closeFromPeer());
    try {
      target[runAgentConnectHandlers](peerConnection);
      this[runClientConnectHandlers](state.connection);
    } catch (error2) {
      peerConnection.close(error2);
      state.connection.close(error2);
      throw error2;
    }
    return state;
  }
  openStreamConnection(stream) {
    const rawConnection = this.builder.connect(stream);
    return {
      rawConnection,
      connection: clientConnection(rawConnection, this.connectHandlers)
    };
  }
};
var TerminalHandle = class _TerminalHandle {
  constructor(id, sessionId, conn) {
    /**
     * Terminal identifier returned by `terminal/create`.
     */
    __publicField(this, "id");
    __publicField(this, "sessionId");
    __publicField(this, "connection");
    this.id = id;
    this.sessionId = sessionId;
    this.connection = conn;
  }
  /** @internal */
  static create(id, sessionId, conn) {
    return new _TerminalHandle(id, sessionId, conn);
  }
  /**
   * Gets the current terminal output without waiting for the command to exit.
   */
  currentOutput() {
    return this.connection.sendRequest(CLIENT_METHODS.terminal_output, {
      sessionId: this.sessionId,
      terminalId: this.id
    });
  }
  /**
   * Waits for the terminal command to complete and returns its exit status.
   */
  waitForExit() {
    return this.connection.sendRequest(CLIENT_METHODS.terminal_wait_for_exit, {
      sessionId: this.sessionId,
      terminalId: this.id
    });
  }
  /**
   * Kills the terminal command without releasing the terminal.
   *
   * The terminal remains valid after killing, allowing you to:
   * - Get the final output with `currentOutput()`
   * - Check the exit status
   * - Release the terminal when done
   *
   * Useful for implementing timeouts or cancellation.
   */
  kill() {
    return this.connection.sendRequest(CLIENT_METHODS.terminal_kill, {
      sessionId: this.sessionId,
      terminalId: this.id
    }, emptyObjectResponse);
  }
  /**
   * Releases the terminal and frees all associated resources.
   *
   * If the command is still running, it will be killed.
   * After release, the terminal ID becomes invalid and cannot be used
   * with other terminal methods.
   *
   * Tool calls that already reference this terminal will continue to
   * display its output.
   *
   * **Important:** Always call this method when done with the terminal.
   */
  release() {
    return this.connection.sendRequest(CLIENT_METHODS.terminal_release, {
      sessionId: this.sessionId,
      terminalId: this.id
    }, emptyObjectResponse);
  }
  /**
   * Releases the terminal when used with `await using`.
   */
  async [Symbol.asyncDispose]() {
    await this.release();
  }
};

// node_modules/@agentclientprotocol/sdk/dist/v1/methods.js
var methods = {
  agent: {
    initialize: AGENT_METHODS.initialize,
    authenticate: AGENT_METHODS.authenticate,
    logout: AGENT_METHODS.logout,
    auth: {
      status: AGENT_METHODS.auth_status
    },
    quota: {
      status: AGENT_METHODS.quota_status
    },
    providers: {
      list: AGENT_METHODS.providers_list,
      set: AGENT_METHODS.providers_set,
      disable: AGENT_METHODS.providers_disable
    },
    session: {
      new: AGENT_METHODS.session_new,
      load: AGENT_METHODS.session_load,
      list: AGENT_METHODS.session_list,
      delete: AGENT_METHODS.session_delete,
      fork: AGENT_METHODS.session_fork,
      rewind: AGENT_METHODS.session_rewind,
      archive: AGENT_METHODS.session_archive,
      unarchive: AGENT_METHODS.session_unarchive,
      status: AGENT_METHODS.session_status,
      options: AGENT_METHODS.session_options,
      setTitle: AGENT_METHODS.session_set_title,
      resume: AGENT_METHODS.session_resume,
      close: AGENT_METHODS.session_close,
      setMode: AGENT_METHODS.session_set_mode,
      setConfigOption: AGENT_METHODS.session_set_config_option,
      prompt: AGENT_METHODS.session_prompt,
      cancel: AGENT_METHODS.session_cancel
    },
    mcp: {
      message: AGENT_METHODS.mcp_message
    }
  },
  client: {
    session: {
      requestPermission: CLIENT_METHODS.session_request_permission,
      update: CLIENT_METHODS.session_update
    },
    fs: {
      writeTextFile: CLIENT_METHODS.fs_write_text_file,
      readTextFile: CLIENT_METHODS.fs_read_text_file
    },
    terminal: {
      create: CLIENT_METHODS.terminal_create,
      output: CLIENT_METHODS.terminal_output,
      release: CLIENT_METHODS.terminal_release,
      waitForExit: CLIENT_METHODS.terminal_wait_for_exit,
      kill: CLIENT_METHODS.terminal_kill
    },
    mcp: {
      message: CLIENT_METHODS.mcp_message
    },
    elicitation: {
      create: CLIENT_METHODS.elicitation_create,
      complete: CLIENT_METHODS.elicitation_complete
    },
    auth: {
      statusUpdate: CLIENT_METHODS.auth_status_update
    },
    quota: {
      statusUpdate: CLIENT_METHODS.quota_status_update
    }
  },
  protocol: {
    cancelRequest: PROTOCOL_METHODS.cancel_request
  }
};

// node_modules/@agentclientprotocol/sdk/dist/v1/acp.js
function ndJsonStream2(output, input, options) {
  return ndJsonStream(output, input, options);
}

// chat-map.ts
var isObj = (v) => typeof v === "object" && v !== null && !Array.isArray(v);
var rec = (v) => isObj(v) ? v : {};
var str = (v) => typeof v === "string" ? v : void 0;
var num = (v) => typeof v === "number" && Number.isFinite(v) ? v : void 0;
var list = (v) => Array.isArray(v) ? v : [];
var clip = (s, max) => s.length > max ? `${s.slice(0, max - 3)}...` : s;
var plain = (s) => Array.from(s, (c) => c.charCodeAt(0) < 32 ? " " : c).join("").replace(/\s+/g, " ").trim();
var micro = (usd) => Math.round(usd * 1e6) / 1e6;
var MAX_TRACKED = 2e3;
var MAX_DETAIL = 4e3;
var DIFF_LINES = 20;
var MAX_COMMANDS = 500;
var MAX_OPTIONS = 12;
var MAX_ROWS = 500;
function resumeHow(init) {
  const a = rec(rec(init).agentCapabilities);
  if (a.loadSession === true) return "load";
  return isObj(rec(a.sessionCapabilities).resume) ? "resume" : void 0;
}
function capsOf(init) {
  const a = rec(rec(init).agentCapabilities);
  const sessions = rec(a.sessionCapabilities);
  return {
    images: rec(a.promptCapabilities).image === true,
    load: resumeHow(init) !== void 0,
    list: isObj(sessions.list),
    // An agent that has subagent sessions says so in its session capabilities, or (claude-agent-acp) in what its session reads offer.
    subagents: isObj(sessions.subagents) || isObj(rec(rec(rec(init)._meta).sessionRead).subagents),
    quota: isObj(a.quota)
  };
}
function modesOf(response) {
  const m = rec(rec(response).modes);
  const mode = str(m.currentModeId);
  if (mode === void 0) return void 0;
  return { mode, modes: list(m.availableModes).flatMap((x) => str(rec(x).id) ?? []) };
}
var newState = () => ({
  root: "",
  seq: 0,
  open: "",
  openId: "",
  tools: /* @__PURE__ */ new Map(),
  kids: /* @__PURE__ */ new Map(),
  modes: [],
  config: [],
  turn: false,
  replay: false,
  cost: { kids: /* @__PURE__ */ new Map(), moved: false }
});
function remember(m, key, value) {
  if (!m.has(key) && m.size >= MAX_TRACKED) {
    const oldest = m.keys().next().value;
    if (oldest !== void 0) m.delete(oldest);
  }
  m.set(key, value);
}
var textOf = (content) => {
  const c = rec(content);
  return c.type === "text" ? str(c.text) ?? "" : "";
};
function chunk(s, u, role, child) {
  const text = textOf(u.content);
  if (text === "" || role === "user" && s.turn && !s.replay && child === void 0) return [];
  const given2 = str(u.messageId);
  const scope = `${child ?? "root"}:${role}`;
  const key = given2 === void 0 ? scope : `${scope}:${given2}`;
  if (given2 !== void 0) s.openId = key;
  else if (s.open !== key) s.openId = `${scope}:m${++s.seq}`;
  s.open = key;
  return [{ kind: "text", id: s.openId, ...child === void 0 ? {} : { child }, role, text }];
}
var marked = (mark, text) => text.split("\n").slice(0, DIFF_LINES).map((l) => `${mark} ${l}`).join("\n");
function diffText(d) {
  const before = str(d.oldText) ?? "";
  return [str(d.path) ?? "", ...before === "" ? [] : [marked("-", before)], marked("+", str(d.newText) ?? "")].join("\n");
}
function toolDetail(u) {
  const parts = [];
  for (const item of list(u.content)) {
    const c = rec(item);
    if (c.type === "content") {
      const t = textOf(c.content);
      if (t !== "") parts.push(t);
    } else if (c.type === "diff") {
      parts.push(diffText(c));
    }
  }
  return parts.length === 0 ? void 0 : clip(parts.join("\n"), MAX_DETAIL);
}
var childEvent = (id, k) => ({
  kind: "child",
  id,
  ...k.parentTool === void 0 ? {} : { parentTool: k.parentTool },
  name: k.name,
  state: k.state
});
function adopt(s, kid, parentTool) {
  const k = s.kids.get(kid);
  if (k === void 0 || k.parentTool !== void 0) return [];
  k.parentTool = parentTool;
  return [childEvent(kid, k)];
}
function tool(s, u, child) {
  const id = str(u.toolCallId);
  if (id === void 0 || id === "") return [];
  s.open = "";
  const before = s.tools.get(id);
  const title = str(u.title) ?? before?.title ?? str(u.name) ?? "Tool";
  const status = str(u.status) ?? before?.status ?? "pending";
  const detail = toolDetail(u) ?? before?.detail;
  const toolKind = str(u.kind) ?? before?.toolKind;
  remember(s.tools, id, { title, status, detail, toolKind });
  const events = [
    { kind: "tool", id, ...child === void 0 ? {} : { child }, title, status, ...detail === void 0 ? {} : { detail }, ...toolKind === void 0 ? {} : { toolKind } }
  ];
  for (const item of list(u.content)) {
    const ref = rec(item);
    const kid = ref.type === "session" ? str(ref.sessionId) : void 0;
    if (kid !== void 0) events.push(...adopt(s, kid, id));
  }
  return events;
}
function childState(v) {
  const o = rec(v);
  const state = str(o.state);
  if (state === void 0) return void 0;
  if (state === "requires_action") return "waiting";
  if (state !== "idle") return state;
  const why = str(o.stopReason);
  return why === "cancelled" ? "stopped" : why === "error" || why === "refusal" ? "failed" : "done";
}
function subagent(s, u) {
  const id = str(u.sessionId);
  if (id === void 0 || id === "") return [];
  const before = s.kids.get(id);
  const k = {
    name: clip(str(u.title) ?? before?.name ?? str(u.description) ?? id.slice(0, 8), 80),
    state: childState(u.state) ?? before?.state ?? "running",
    parentTool: before?.parentTool
  };
  remember(s.kids, id, k);
  return [childEvent(id, k)];
}
function sessionMessage(s, sid, u) {
  const to = str(u.recipientSessionId);
  const mid = str(u.messageId);
  if (s.root !== "" && sid !== s.root) {
    const text = list(u.content).map(textOf).join("");
    if (text === "") return [];
    return [{ kind: "text", id: `${sid}:msg:${mid ?? ++s.seq}`, child: sid, role: to === sid ? "user" : "agent", text }];
  }
  return to !== void 0 && to !== sid && mid !== void 0 ? adopt(s, to, mid) : [];
}
function commands(u) {
  const out = [];
  for (const item of list(u.availableCommands).slice(0, MAX_COMMANDS)) {
    const c = rec(item);
    const name = str(c.name);
    if (name === void 0 || name === "") continue;
    const hint = str(rec(c.input).hint);
    out.push({ name, description: clip(str(c.description) ?? "", 300), ...hint === void 0 ? {} : { hint } });
  }
  return [{ kind: "commands", commands: out }];
}
var MODEL_OPTION = "__model";
var MAX_SETTINGS = 20;
var MAX_CHOICES = 500;
var isModel = (o) => o.category === "model" || o.id === "model";
function choices(options) {
  const out = [];
  const seen = /* @__PURE__ */ new Set();
  const add = (v) => {
    const o = rec(v);
    const id = str(o.value);
    if (id === void 0 || id === "" || seen.has(id) || out.length >= MAX_CHOICES) return;
    seen.add(id);
    const description = clip(plain(str(o.description) ?? ""), 300);
    out.push({ id, name: clip(plain(str(o.name) ?? ""), 120) || id, ...description === "" ? {} : { description } });
  };
  for (const item of list(options)) {
    const inner = rec(item).options;
    if (Array.isArray(inner)) inner.forEach((v) => add(v));
    else add(item);
  }
  return out;
}
function selectOf(v) {
  const o = rec(v);
  const id = str(o.id);
  const current = str(o.currentValue);
  if (id === void 0 || id === "" || current === void 0 || o.type !== void 0 && o.type !== "select") return void 0;
  const values = choices(o.options);
  if (values.length === 0) return void 0;
  if (current !== "" && !values.some((x) => x.id === current)) values.unshift({ id: current, name: clip(plain(current), 120) });
  const category = str(o.category);
  return { id, name: clip(plain(str(o.name) ?? ""), 80) || id, ...category === void 0 || category === "" ? {} : { category }, current, values };
}
function configOf(options) {
  const out = [];
  for (const item of list(options)) {
    const o = selectOf(item);
    if (o !== void 0 && out.length < MAX_SETTINGS && !out.some((x) => x.id === o.id)) out.push(o);
  }
  return out;
}
function settingsOf(answer) {
  const a = rec(answer);
  const options = configOf(a.configOptions);
  if (options.some(isModel)) return options;
  const models = rec(a.models);
  const old = selectOf({
    id: MODEL_OPTION,
    name: "Model",
    category: "model",
    currentValue: models.currentModelId,
    options: list(models.availableModels).map((m) => ({ value: rec(m).modelId, name: rec(m).name, description: rec(m).description }))
  });
  return old === void 0 ? options : [old, ...options];
}
function setting(s, next) {
  const kept = next.some(isModel) ? [] : s.config.filter((o) => o.id === MODEL_OPTION);
  s.config = [...kept, ...next];
  return [{ kind: "config", options: [...s.config] }];
}
function startConfig(s, answer) {
  s.config = settingsOf(answer);
  return s.config.length === 0 ? [] : [{ kind: "config", options: [...s.config] }];
}
function changeOf(s, optionId, value) {
  const option = s.config.find((o) => o.id === optionId);
  if (option === void 0) return { problem: `${clip(plain(optionId), 40)} is not a setting of this chat agent.` };
  if (!option.values.some((v) => v.id === value)) return { problem: `${clip(plain(value), 60)} is not a choice of ${option.name}.` };
  return { route: optionId === MODEL_OPTION ? "model" : "config" };
}
function changed(s, answer, optionId, value) {
  const next = configOf(rec(answer).configOptions);
  if (next.length > 0) return setting(s, next);
  s.config = s.config.map((o) => o.id === optionId ? { ...o, current: value } : o);
  return [{ kind: "config", options: [...s.config] }];
}
function spentSince(before, total) {
  return before !== void 0 && total >= before ? micro(total - before) : total;
}
function usage(s, u, sid) {
  const cost = rec(u.cost);
  const amount = num(cost.amount);
  if (amount === void 0 || amount < 0 || cost.currency !== "USD") return [];
  const c = s.cost;
  const total = micro(amount);
  const root = s.root === "" || sid === "" || sid === s.root;
  const before = root ? c.base : c.kids.get(sid);
  const spent = spentSince(before, total);
  if (root) {
    c.base = total;
    c.last = total;
  } else remember(c.kids, sid, total);
  if (s.replay) return [];
  if (s.turn) {
    c.turn = micro((c.turn ?? 0) + spent);
    c.moved = true;
    return [];
  }
  return [{ kind: "cost", turnUsd: spent, ...c.last === void 0 ? {} : { sessionUsd: c.last } }];
}
function mapUpdate(s, params) {
  const n = rec(params);
  const sid = str(n.sessionId) ?? "";
  const u = rec(n.update);
  const kind = str(u.sessionUpdate);
  const child = s.root !== "" && sid !== "" && sid !== s.root ? sid : void 0;
  const intro = child !== void 0 && kind !== "subagent_update" && !s.kids.has(child) ? subagent(s, { sessionId: child }) : [];
  return [...intro, ...byKind(s, kind, u, sid, child)];
}
function byKind(s, kind, u, sid, child) {
  switch (kind) {
    case "agent_message_chunk":
      return chunk(s, u, "agent", child);
    case "agent_thought_chunk":
      return chunk(s, u, "thought", child);
    case "user_message_chunk":
      return chunk(s, u, "user", child);
    case "tool_call":
    case "tool_call_update":
      return tool(s, u, child);
    case "available_commands_update":
      return commands(u);
    case "current_mode_update": {
      const mode = str(u.currentModeId);
      return mode === void 0 ? [] : [{ kind: "mode", mode, modes: [...s.modes] }];
    }
    case "config_option_update":
      return child === void 0 && Array.isArray(u.configOptions) ? setting(s, configOf(u.configOptions)) : [];
    case "usage_update":
      return usage(s, u, sid);
    case "subagent_update":
      return subagent(s, u);
    case "session_message":
      return sessionMessage(s, sid, u);
    default:
      return [];
  }
}
function turnStart(s) {
  s.turn = true;
  s.open = "";
  s.cost.turn = void 0;
  s.cost.moved = false;
}
var count = (v) => Math.max(0, Math.round(num(v) ?? 0));
function tokensOf(u) {
  const r = rec(u);
  if (num(r.inputTokens) === void 0 && num(r.outputTokens) === void 0) return void 0;
  return { input: count(r.inputTokens), output: count(r.outputTokens), cacheRead: count(r.cachedReadTokens), cacheWrite: count(r.cachedWriteTokens) };
}
function costEvent(s, tokens) {
  const { turn: turnUsd, moved } = s.cost;
  s.cost.turn = void 0;
  s.cost.moved = false;
  if (turnUsd === void 0 && tokens === void 0 && !moved) return [];
  return [{ kind: "cost", ...turnUsd === void 0 ? {} : { turnUsd }, ...s.cost.last === void 0 ? {} : { sessionUsd: s.cost.last }, ...tokens === void 0 ? {} : { tokens } }];
}
function turnDone(s, response) {
  s.turn = false;
  s.open = "";
  const r = rec(response);
  return [...costEvent(s, tokensOf(r.usage)), { kind: "done", stop: str(r.stopReason) ?? "end_turn" }];
}
function turnFailed(s, error2) {
  s.turn = false;
  s.open = "";
  const spent = costEvent(s, void 0);
  if (rec(error2).code === -32800) return [...spent, { kind: "done", stop: "cancelled" }];
  const limit = limitRefusal(error2);
  return [...spent, limit === void 0 ? { kind: "error", message: errorText(error2) } : { kind: "limit-hit", message: limit }];
}
var LIMIT_TEXT = /\b(?:quota exceeded|usage limit|limit reached|out of (?:credits|usage)|credit balance is too low)\b/i;
function when(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return clip(plain(iso), 40);
  const two3 = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${two3(d.getMonth() + 1)}-${two3(d.getDate())} ${two3(d.getHours())}:${two3(d.getMinutes())}`;
}
function limitRefusal(error2) {
  const e = rec(error2);
  const data = rec(e.data);
  const message = clip(plain(str(e.message) ?? ""), 300);
  const rejected = data.errorKind === "rate_limit" && rec(data.rateLimit).status === "rejected";
  if (e.code !== -32003 && !rejected && !LIMIT_TEXT.test(message)) return void 0;
  const resets = str(data.resetsAt);
  const said = message === "" ? "The account limit is reached" : message.replace(/\.+$/, "");
  return `${said}.${resets === void 0 ? "" : ` Resets ${when(resets)}.`}`;
}
function errorText(error2) {
  const e = rec(error2);
  const base = plain(str(e.message) ?? "");
  const d = rec(e.data);
  const more = plain(str(d.details) ?? str(d.message) ?? str(d.error) ?? "");
  const text = more !== "" && !base.includes(more) ? base === "" ? more : `${base}: ${more}` : base;
  return clip(text === "" ? "The agent reported an error." : text, 600);
}
function startProblem(name, error2, stderr) {
  const code = rec(error2).code;
  if (code === -32800) return `${name} did not answer in time.`;
  if (code === -32e3) return `${name} needs you to sign in first. Sign in with its own login, then start the chat again.`;
  const said = plain(stderr).slice(-400);
  return `${name} could not start: ${errorText(error2)}${said === "" ? "" : ` (${said})`}`;
}
function limitOf(m) {
  const percent = num(m.usedPercent);
  const used = num(m.used);
  const cap = num(m.limit);
  const status = str(m.status) ?? "ok";
  const fraction = percent !== void 0 ? percent / 100 : used !== void 0 && cap !== void 0 && cap > 0 ? used / cap : status === "exceeded" ? 1 : void 0;
  if (fraction === void 0) return void 0;
  const at = Date.parse(str(m.resetsAt) ?? "");
  return { used: Math.min(1, Math.max(0, fraction)), resetsAt: Number.isNaN(at) ? 0 : Math.floor(at / 1e3), status };
}
function limitsOf(payload, now) {
  const pools = list(rec(payload).pools).map(rec);
  const plan = pools.find((p) => p.poolId === "plan");
  const others = pools.filter((p) => p !== plan && !/^(?:extra_usage|seven_day_)/.test(str(p.poolId) ?? ""));
  const find = (meterId, window2) => {
    for (const m of list(plan?.meters).map(rec)) {
      const hit = m.meterId === meterId ? limitOf(m) : void 0;
      if (hit !== void 0) return hit;
    }
    for (const pool of others) {
      for (const m of list(pool.meters).map(rec)) {
        const hit = m.meterId === meterId || m.window === window2 ? limitOf(m) : void 0;
        if (hit !== void 0) return hit;
      }
    }
    return void 0;
  };
  const fiveHour = find("five_hour", "PT5H");
  const sevenDay = find("seven_day", "P7D");
  return { ...fiveHour === void 0 ? {} : { fiveHour }, ...sevenDay === void 0 ? {} : { sevenDay }, at: now };
}
function askOf(params) {
  const p = rec(params);
  const options = [];
  for (const item of list(p.options).slice(0, MAX_OPTIONS)) {
    const o = rec(item);
    const id = str(o.optionId);
    if (id !== void 0 && id !== "") options.push({ id, name: clip(plain(str(o.name) ?? id), 120), kind: str(o.kind) ?? "allow_once" });
  }
  return { title: clip(plain(str(rec(p.toolCall).title) ?? "Permission needed"), 300), options };
}
var IMAGE_TYPES = /* @__PURE__ */ new Set(["image/png", "image/jpeg", "image/gif", "image/webp"]);
var MAX_IMAGES = 8;
var MAX_IMAGE_CHARS = 14e6;
var BASE64 = /^[A-Za-z0-9+/]+={0,2}$/;
function promptOf(text, images, takesImages) {
  if (images.length > 0 && !takesImages) return { problem: "This chat agent does not take images." };
  if (images.length > MAX_IMAGES) return { problem: `At most ${MAX_IMAGES} images can go with one message.` };
  const blocks = [];
  for (const image of images) {
    if (!IMAGE_TYPES.has(image.mediaType)) return { problem: `${clip(plain(image.mediaType), 40)} is not a picture type that can be sent (png, jpeg, gif or webp).` };
    const data = image.base64;
    if (data.length === 0 || data.length > MAX_IMAGE_CHARS || data.length % 4 !== 0 || !BASE64.test(data.slice(0, 1024))) {
      return { problem: "An image is empty, too large, or not plain base64." };
    }
    blocks.push({ type: "image", data, mimeType: image.mediaType });
  }
  if (text.trim() !== "") blocks.push({ type: "text", text });
  return blocks.length === 0 ? { problem: "There is nothing to send." } : { blocks };
}
function rowsOf(agent, response, live) {
  const rows = [];
  for (const item of list(rec(response).sessions).slice(0, MAX_ROWS)) {
    const s = rec(item);
    const id = str(s.sessionId);
    if (id === void 0 || id === "") continue;
    const at = Date.parse(str(s.updatedAt) ?? "");
    rows.push({
      id,
      agent,
      title: clip(plain(str(s.title) ?? ""), 200),
      cwd: str(s.cwd) ?? "",
      lastActivity: Number.isNaN(at) ? 0 : at,
      fromApp: false,
      archived: s.archived === true,
      live: live.has(id),
      recentInApp: false,
      own: false
    });
  }
  return rows;
}
var slash = (p) => p.replace(/\\/g, "/");
function normalize(p) {
  const parts = slash(p).split("/");
  const out = [];
  for (const part of parts.slice(1)) {
    if (part === "" || part === ".") continue;
    if (part === "..") out.pop();
    else out.push(part);
  }
  return [parts[0] ?? "", ...out].join("/");
}
function insideRoot(root, target, win) {
  if (!/^(?:[A-Za-z]:[\\/]|[\\/])/.test(target)) return void 0;
  const fold = (p) => win ? p.toLowerCase() : p;
  const r = fold(normalize(root)).replace(/\/+$/, "");
  const t = normalize(target);
  const f = fold(t);
  return f === r || f.startsWith(`${r}/`) ? t : void 0;
}
var shortOf = (part, head) => {
  const m = /^\.?([^~]{1,9})~\d+$/.exec(part);
  const stem = m?.[1] ?? "";
  return stem.startsWith(head) && stem.length - head.length <= 4;
};
var folded = (p) => slash(p).split("/").map((part) => part.replace(/[. ]+$/, "").toLowerCase()).filter((part) => part !== "");
function writeBlocked(target, noWrite, win) {
  const parts = folded(target);
  if (parts.includes(".obsidian")) return true;
  if (win) {
    const barred = [".obsidian", ...noWrite.map((d) => folded(d).at(-1) ?? "")].map((n) => n.replace(/^[. ]+/, "").slice(0, 5)).filter((n) => n !== "");
    if (parts.some((p) => barred.some((b) => shortOf(p, b)))) return true;
  }
  return noWrite.some((dir) => {
    const d = folded(dir);
    return d.length > 0 && d.length <= parts.length && d.every((x, i) => x === parts.at(i));
  });
}
var KNOWN = [".exe", ".com", ".cmd", ".bat"];
var SCRIPTS = [".js", ".mjs", ".cjs"];
var dirOf = (p) => p.slice(0, Math.max(0, p.lastIndexOf("/")));
var extOf = (p) => /\.[A-Za-z0-9]{1,4}$/.exec(p.slice(p.lastIndexOf("/") + 1))?.[0]?.toLowerCase() ?? "";
var envOf = (env, name) => Object.entries(env).find(([k]) => k.toUpperCase() === name)?.[1];
var dirsOf = (env) => (envOf(env, "PATH") ?? "").split(";").map((d) => slash(d.trim().replace(/^"|"$/g, "")).replace(/\/+$/, "")).filter((d) => /^(?:[A-Za-z]:(?:\/|$)|\/\/[^/])/.test(d));
function runnable(env) {
  const given2 = (envOf(env, "PATHEXT") ?? "").toLowerCase().split(";").filter((e) => KNOWN.includes(e));
  return given2.length > 0 ? given2 : [".exe", ".cmd", ".bat"];
}
function which(name, dirs, exts, isFile2) {
  const names = KNOWN.includes(extOf(name)) ? [name] : exts.map((e) => `${name}${e}`);
  for (const dir of dirs) {
    for (const n of names) {
      const file = `${dir}/${n}`;
      if (isFile2(file)) return file;
    }
  }
  return void 0;
}
var SHIM_NODE = /"%_prog%"\s+"%dp0%[\\/]([^"%\r\n]+)"\s+%\*\s*$/im;
var SHIM_NODE_OLD = /(?:"%~dp0[\\/]node\.exe"|\bnode)\s+"%~dp0[\\/]([^"%\r\n]+)"\s+%\*\s*$/im;
var SHIM_EXE_HERE = /^"%dp0%[\\/]([^"%\r\n]+\.exe)"\s+%\*\s*$/im;
var SHIM_EXE_FULL = /^"([A-Za-z]:[\\/][^"%\r\n]+\.exe)"\s+%\*\s*$/im;
function parseShim(text, dir) {
  const head = text.slice(0, 65536);
  const full = SHIM_EXE_FULL.exec(head)?.[1];
  if (full !== void 0) return { exe: normalize(full) };
  const here = SHIM_EXE_HERE.exec(head)?.[1];
  if (here !== void 0) return { exe: normalize(`${slash(dir)}/${slash(here)}`) };
  const script = SHIM_NODE.exec(head)?.[1] ?? SHIM_NODE_OLD.exec(head)?.[1];
  return script === void 0 ? void 0 : { script: normalize(`${slash(dir)}/${slash(script)}`) };
}
async function launchFor(command, args, host) {
  const name = command.trim();
  if (name === "" || /["\0\r\n]/.test(name)) return { problem: "The chat agent has no usable command." };
  if (args.some((a) => typeof a !== "string" || a.includes("\0"))) return { problem: "An argument of the chat agent cannot be passed." };
  const given2 = slash(name);
  const hasDir = given2.includes("/");
  if (hasDir && !/^(?:[A-Za-z]:\/|\/)/.test(given2)) return { problem: `${clip(name, 80)} is a relative path. Use a command name or a full path.` };
  if (host.platform !== "win32") return { file: name, args: [...args] };
  const dirs = hasDir ? [dirOf(given2)] : dirsOf(host.env);
  const target = which(hasDir ? given2.slice(given2.lastIndexOf("/") + 1) : given2, dirs, runnable(host.env), host.isFile);
  if (target === void 0) return { problem: `${clip(name, 80)} was not found. Install it, or give the full path to its .exe in the chat agent's settings.` };
  const ext = extOf(target);
  if (ext === ".exe" || ext === ".com") return { file: target, args: [...args] };
  const shim = parseShim(await host.head(target) ?? "", dirOf(target));
  if (shim === void 0) return { problem: `${clip(target, 120)} is a batch file that cannot be started safely. Give the full path to the program's .exe instead.` };
  if ("exe" in shim) {
    return host.isFile(shim.exe) ? { file: shim.exe, args: [...args] } : { problem: `${clip(target, 120)} starts ${clip(shim.exe, 120)}, which was not found.` };
  }
  if (!SCRIPTS.includes(extOf(shim.script)) || !host.isFile(shim.script)) return { problem: `${clip(target, 120)} starts ${clip(shim.script, 120)}, which was not found.` };
  const beside = `${dirOf(target)}/node.exe`;
  const node2 = host.isFile(beside) ? beside : which("node", dirsOf(host.env), [".exe"], host.isFile);
  if (node2 === void 0) return { problem: "Node.js was not found. Install it, or give the full path to the chat agent's own .exe." };
  return { file: node2, args: [shim.script, ...args] };
}

// run.ts
var import_child_process = require("child_process");
var import_fs = require("fs");
var import_promises2 = require("fs/promises");
var import_http = require("http");
var import_https = require("https");

// parse.ts
var MAX_ROWS2 = 500;
var MAX_TEXT = 2e5;
var lines = (text) => text.replace(/\r/g, "").split("\n");
var clip2 = (s, max) => s.length > max ? `${s.slice(0, max - 3)}...` : s;
var BOM = String.fromCharCode(65279);
var noBom = (s) => s.startsWith(BOM) ? s.slice(1) : s;
var JOB_LINE = /^(\d{4}-\d{2}-\d{2}-[a-z0-9][a-z0-9-]{0,43})\s+(\S+)\s+(\S+)\s+inputs:(\S+)\s+outputs:(\S+)\s+check:(\S+)\s*$/;
function parseJobList(text) {
  const rows = [];
  for (const line2 of lines(text)) {
    const m = JOB_LINE.exec(line2);
    if (m === null || rows.length >= MAX_ROWS2) continue;
    const [, name = "", status = "", kind = "", inputs = "", outputs = "", check = ""] = m;
    rows.push({ name, status, kind, inputs, outputs, check });
  }
  return rows;
}
var HELPER_LINE = /^([a-z][a-z0-9@-]{0,62}): (.+), (built in|runners\.json)$/;
function server(s) {
  const url2 = /^(https?:\/\/[^\s,]+)/.exec(s)?.[1];
  const local = /, (local|not local)$/.exec(s)?.[1];
  if (url2 === void 0 || local === void 0) return void 0;
  return { url: url2, keyEnv: /\(key from ([A-Z_][A-Z0-9_]{0,60})\)/.exec(s)?.[1], local: local === "local" };
}
function parseRunnerList(text) {
  const out = [];
  for (const line2 of lines(text)) {
    const m = HELPER_LINE.exec(line2);
    if (m === null || out.length >= MAX_ROWS2) continue;
    const [, name = "", what = "", source = ""] = m;
    const onClaude = /^Claude Code on (.+)$/.exec(what)?.[1];
    const found = server(onClaude ?? what);
    if (onClaude !== void 0) out.push({ name, kind: "claude", source, detail: clip2(what, 200), ...found });
    else if (found !== void 0) out.push({ name, kind: "http", source, detail: clip2(what, 200), ...found });
    else out.push({ name, kind: "cli", source, detail: clip2(what, 200), program: what.split(" ")[0] ?? "" });
  }
  return out;
}
var MODEL_LINE = /^(local|free|subscription|pay) (\S+)( approved)?(?: trial (pass|fail))?$/;
var TOOL_LINE = /^([a-z][a-z0-9._-]*) (\S*) ((?:[A-Za-z]:[\\/]|\/|~).*)$/;
function parseScanStatus(text) {
  const models = /* @__PURE__ */ new Map();
  const tools = [];
  let scanned = false;
  for (const line2 of lines(text)) {
    if (line2.startsWith("models: ")) {
      scanned = true;
      continue;
    }
    if (!scanned) {
      const t = TOOL_LINE.exec(line2);
      if (t !== null && tools.length < MAX_ROWS2) tools.push({ name: t[1] ?? "", version: t[2] ?? "" });
      continue;
    }
    const m = MODEL_LINE.exec(line2);
    if (m === null || models.size >= MAX_ROWS2) continue;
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
  for (const line2 of lines(text)) {
    if (line2.startsWith("registered: ")) {
      out.registered = line2.startsWith("registered: yes");
      const inside2 = /; inside (\S+)/.exec(line2)?.[1];
      if (inside2 !== void 0) out.inside = inside2;
    } else if (line2.startsWith("mode: ")) {
      const rest = line2.slice("mode: ".length);
      const name = rest.split(" ")[0] ?? "";
      if (name !== "" && name !== "none") out.mode = name;
      const why = /\((.*)\)/.exec(rest)?.[1];
      if (out.mode !== void 0 && why !== void 0) out.modeWhy = clip2(why, 120);
    }
  }
  return out;
}
var CARD = /^- \*\*([A-Za-z0-9._-]{1,40})\*\* /;
var SUB = /^\s+- [^:]*: (run|verdict): (.*)$/;
function parseBoardExport(text, limit = 20) {
  const cards = [];
  let current;
  for (const line2 of lines(text)) {
    const card = CARD.exec(line2);
    if (card !== null) {
      current = { id: card[1] ?? "", model: "", kind: "", brief: "", files: 0, tokens: "", verdict: "", why: "" };
      cards.push(current);
      continue;
    }
    const sub = SUB.exec(line2);
    if (current === void 0 || sub === null) continue;
    const body = sub[2] ?? "";
    if (sub[1] === "verdict") {
      const colon = body.indexOf(":");
      current.verdict = clip2((colon < 0 ? body : body.slice(0, colon)).trim(), 20);
      current.why = clip2(colon < 0 ? "" : body.slice(colon + 1).trim(), 200);
      continue;
    }
    const facts = /* @__PURE__ */ new Map();
    for (const part of body.split("; ")) {
      const space = part.indexOf(" ");
      if (space > 0) facts.set(part.slice(0, space), part.slice(space + 1).trim());
    }
    const files = facts.get("files") ?? "";
    current.model = clip2(facts.get("model") ?? "", 120);
    current.kind = clip2(facts.get("kind") ?? "", 20);
    current.brief = clip2(facts.get("brief") ?? "", 300);
    current.files = files === "" || files === "none" ? 0 : files.split(", ").length;
    current.tokens = clip2(facts.get("tokens") ?? "", 20);
  }
  return cards.filter((c) => c.model !== "").reverse().slice(0, limit);
}
var unquote = (s) => clip2(s.trim().replace(/^(["'])(.*)\1$/, "$2"), 200);
function parseContract(text) {
  const body = noBom(text.slice(0, MAX_TEXT).replace(/\r/g, ""));
  const front = /^---\n([\s\S]*?)\n---(?:\n|$)/.exec(body);
  const fields = /* @__PURE__ */ new Map();
  for (const line2 of (front?.[1] ?? "").split("\n")) {
    const m = /^([A-Za-z_][\w-]*):[ \t]*(.*)$/.exec(line2);
    if (m !== null) fields.set(m[1] ?? "", unquote(m[2] ?? ""));
  }
  const rest = (front === null ? body : body.slice(front[0].length)).replace(/<!--[\s\S]*?-->/g, "");
  const inputs = [];
  let fence = "";
  let inInputs = false;
  for (const line2 of rest.split("\n")) {
    if (line2.length > 2e3) continue;
    const f = /^\s*(```+|~~~+)/.exec(line2)?.[1];
    if (f !== void 0) {
      fence = fence === "" ? f.charAt(0) : fence === f.charAt(0) ? "" : fence;
      continue;
    }
    if (fence !== "") continue;
    const heading2 = /^(#{1,6})\s+(.*)$/.exec(line2);
    if (heading2 !== null) {
      const level = (heading2[1] ?? "").length;
      if (level <= 2) inInputs = level === 2 && (heading2[2] ?? "").trim().toLowerCase() === "inputs";
      continue;
    }
    if (!inInputs) continue;
    const item = /^\s*(?:[-*+]|\d{1,3}[.)])\s+(\S.*)$/.exec(line2)?.[1];
    const path = item === void 0 ? void 0 : /`([^`]+)`/.exec(item)?.[1];
    if (path !== void 0 && inputs.length < 50) inputs.push(clip2(path.trim(), 300));
  }
  const get = (key) => fields.get(key) ?? "";
  return { status: get("status") || "draft", kind: get("kind") || "code", worker: get("worker"), card: get("card"), why: get("why"), inputs };
}
function checkLine(text) {
  return clip2(noBom(text ?? "").split(/\r?\n/, 1)[0]?.trim() ?? "", 200);
}
var FINDING_ID = /^[a-z0-9][a-z0-9-]{0,79}$/;
var MAX_LINES = 20;
var isObject3 = (v) => typeof v === "object" && v !== null && !Array.isArray(v);
var words = (v, max) => typeof v === "string" ? clip2(v, max) : void 0;
function healthFix(v) {
  if (!isObject3(v)) return void 0;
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
  if (!isObject3(v)) return void 0;
  const { id, title, lines: lines2, fix } = v;
  const how = healthFix(fix);
  if (typeof id !== "string" || !FINDING_ID.test(id) || typeof title !== "string" || title === "" || !Array.isArray(lines2) || how === void 0) return void 0;
  return { id, title: clip2(title, 300), lines: lines2.filter((l) => typeof l === "string").slice(0, MAX_LINES).map((l) => clip2(l, 500)), fix: how };
}
function parseHealth(text) {
  let json;
  try {
    json = JSON.parse(noBom(text));
  } catch {
    return void 0;
  }
  if (!isObject3(json) || !Array.isArray(json.findings)) return void 0;
  const findings = [];
  let skipped = 0;
  for (const item of json.findings) {
    const one = healthFinding(item);
    if (one === void 0 || findings.length >= MAX_ROWS2) skipped++;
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
  const tool2 = id.slice(0, slashAt).split("@");
  return tool2.length <= 2 && tool2.every((part) => TOOL_NAME.test(part)) && MODEL_NAME.test(id.slice(slashAt + 1));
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
var slash2 = (p) => p.replace(/\\/g, "/");
var launchFor2 = (w, args) => w.bash === "" ? { file: w.script, args } : { file: w.bash, args: [w.script, ...args] };
function gitBashes(env) {
  const roots = [env.ProgramFiles, env["ProgramFiles(x86)"], env.LOCALAPPDATA === void 0 ? void 0 : `${env.LOCALAPPDATA}/Programs`, "C:/Program Files"];
  return [env.CLAUDE_CODE_GIT_BASH_PATH, ...roots.map((r) => r === void 0 || r === "" ? void 0 : `${r}/Git/bin/bash.exe`)].flatMap((p) => p === void 0 || p === "" ? [] : [slash2(p)]);
}
function findBash(setting2, m) {
  const given2 = slash2(setting2.trim());
  if (given2 !== "") return m.isFile(given2) ? given2 : void 0;
  if (m.platform !== "win32") return "bash";
  return gitBashes(m.env).find((p) => m.isFile(p));
}
var WHERE_SETTING = "Open Settings, then lean-gate, and give the path to the lean-gate file (bin/lean-gate).";
function resolveWhere(s, m) {
  const given2 = slash2(s.leanGate.trim());
  if (given2 !== "" && !given2.includes("/")) {
    return m.platform === "win32" ? { problem: `${given2} cannot be started on Windows by its name. ${WHERE_SETTING}` } : { where: { script: given2, bash: "" } };
  }
  const claude = slash2(m.env.CLAUDE_CONFIG_DIR || `${m.home}/.claude`);
  const script = (given2 === "" ? [`${claude}/plugins/marketplaces/lean-gate/bin/lean-gate`] : [given2, `${given2}/bin/lean-gate`]).find((p) => m.isFile(p));
  if (script === void 0) {
    return { problem: given2 === "" ? `lean-gate was not found where Claude Code keeps it. ${WHERE_SETTING}` : `There is no lean-gate file at ${given2}. ${WHERE_SETTING}` };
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
      const file = `${slash2(dir).replace(/\/+$/, "")}/${name}${ext}`;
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
function isLocalUrl(url2) {
  try {
    const u = new URL(url2);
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
  const norm = (p) => slash2(p).toLowerCase().replace(/\/+$/, "");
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
  for (const line2 of noBom(head).split(/\r?\n/).slice(1)) {
    const title = /^#\s/.test(line2) ? line2.slice(1).trim() : "";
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
var clip3 = (s, max) => s.length > max ? `${s.slice(0, max - 3)}...` : s;

// run.ts
var MAX_OUT = 1024 * 1024;
function problemOf(error2, file, timeoutMs) {
  if (typeof error2.code === "number") return void 0;
  if (error2.killed === true) return `It took longer than ${timeoutMs < 6e4 ? `${Math.round(timeoutMs / 1e3)} seconds` : `${Math.round(timeoutMs / 6e4)} minutes`} and was stopped.`;
  if (error2.code === "ENOENT") return `${file} was not found.`;
  if (error2.code === "ERR_CHILD_PROCESS_STDIO_MAXBUFFER") return "It printed more than 1 MB, so it was stopped.";
  return `${file} could not be started (${error2.code ?? "error"}).`;
}
function run(launch2, cwd, timeoutMs) {
  return new Promise((resolve2) => {
    try {
      const child = (0, import_child_process.execFile)(launch2.file, launch2.args, { cwd, timeout: timeoutMs, maxBuffer: MAX_OUT, windowsHide: true, encoding: "utf8" }, (error2, out, err) => {
        resolve2(error2 === null ? { ok: true, code: 0, out, err } : { ok: false, ...typeof error2.code === "number" ? { code: error2.code } : {}, out, err, problem: problemOf(error2, launch2.file, timeoutMs) });
      });
      child.stdin?.end();
    } catch {
      resolve2({ ok: false, out: "", err: "", problem: `${launch2.file} could not be started.` });
    }
  });
}
function shown(r) {
  const text = [r.out, r.err].map((s) => s.trim()).filter((s) => s !== "").join("\n");
  return clip3(r.problem ?? (text === "" ? r.ok ? "Done." : "It stopped without saying why." : text), 1500);
}
function isFile(path) {
  try {
    return (0, import_fs.statSync)(path, { throwIfNoEntry: false })?.isFile() === true;
  } catch {
    return false;
  }
}
async function readHead(file, bytes2) {
  const handle = await (0, import_promises2.open)(file, "r");
  try {
    const buffer = Buffer.alloc(bytes2);
    const { bytesRead } = await handle.read(buffer, 0, bytes2, 0);
    return buffer.toString("utf8", 0, bytesRead);
  } finally {
    await handle.close();
  }
}
function probe(url2, timeoutMs) {
  return new Promise((resolve2) => {
    if (!isLocalUrl(url2)) {
      resolve2(void 0);
      return;
    }
    try {
      const send = url2.startsWith("https:") ? import_https.request : import_http.request;
      const req = send(url2, { method: "GET", timeout: timeoutMs, agent: false }, (res) => {
        resolve2(res.statusCode);
        res.destroy();
      });
      req.on("timeout", () => req.destroy());
      req.on("error", () => resolve2(void 0));
      req.end();
    } catch {
      resolve2(void 0);
    }
  });
}

// chat.ts
var WIN = process.platform === "win32";
var WAIT = { init: 3e4, open: 9e4, replay: 6e5, quota: 8e3, list: 2e4, config: 3e4 };
var MAX_STDERR = 4096;
var MAX_HELD = 2e4;
var DROP_HELD = 2e3;
var MAX_FILE2 = 5 * 1024 * 1024;
var MAX_PAGES = 20;
var MAX_LISTED = 2e3;
var CLOSE_GRACE_MS = 1500;
var CLIENT = { fs: { readTextFile: true, writeTextFile: true }, subagents: {} };
var NO_CAPS = { images: false, load: false, list: false, subagents: false, quota: false };
var CANCELLED = { outcome: { outcome: "cancelled" } };
var noop = () => void 0;
var within = (ms) => ({ cancellationSignal: AbortSignal.timeout(ms), stopWaitingOnCancel: true });
function killTree(child) {
  const pid = child.pid;
  if (pid === void 0 || child.exitCode !== null || child.signalCode !== null) return;
  if (!WIN) {
    child.kill("SIGKILL");
    return;
  }
  (0, import_child_process2.execFile)((0, import_path2.join)(process.env.SystemRoot ?? "C:\\Windows", "System32", "taskkill.exe"), ["/PID", String(pid), "/T", "/F"], { windowsHide: true }, (error2) => {
    if (error2 !== null) child.kill();
  });
}
async function launch(agent, env) {
  const plan = await launchFor(agent.command, agent.args, { platform: process.platform, env, isFile, head: (p) => readHead(p, 65536).catch(() => void 0) });
  if ("problem" in plan) throw new Error(plan.problem);
  return plan;
}
async function checkFolder(cwd) {
  if (!(0, import_path2.isAbsolute)(cwd)) throw new Error(`${cwd} is not a full folder path.`);
  const info = await (0, import_promises3.stat)(cwd).catch(() => void 0);
  if (info === void 0 || !info.isDirectory()) throw new Error(`The folder ${cwd} does not exist.`);
}
function startProcess(plan, env, cwd, app, onEnd) {
  const child = (0, import_child_process2.spawn)(plan.file, plan.args, { cwd, env, stdio: ["pipe", "pipe", "pipe"], shell: false, windowsHide: true });
  const { stdin, stdout, stderr } = child;
  if (!stdin || !stdout || !stderr) {
    child.kill();
    throw new Error("The program started without its pipes.");
  }
  const pipes = [stdin, stdout, stderr];
  for (const pipe2 of pipes) pipe2.on("error", noop);
  let tail = "";
  stderr.setEncoding("utf8");
  stderr.on("data", (d) => {
    tail = (tail + d).slice(-MAX_STDERR);
  });
  let ended = false;
  const end = (code) => {
    if (ended) return;
    ended = true;
    onEnd(code);
  };
  child.once("error", (e) => {
    tail = `${tail}
${e.message}`.slice(-MAX_STDERR);
    end(null);
  });
  child.once("close", (code) => end(code));
  child.once("exit", (code) => {
    setTimeout(() => end(code), 300);
  });
  const conn = app.connect(ndJsonStream2(import_stream2.Writable.toWeb(stdin), import_stream2.Readable.toWeb(stdout)));
  return { child, conn, stderr: () => tail };
}
async function firstExisting(path) {
  let probe2 = path;
  for (let i = 0; i < 64; i++) {
    if (await (0, import_promises3.lstat)(probe2).then(() => true, () => false)) return probe2;
    const up = (0, import_path2.dirname)(probe2);
    if (up === probe2) break;
    probe2 = up;
  }
  return probe2;
}
async function inside(root, file) {
  const here = insideRoot(root, file, WIN);
  if (here === void 0) throw new RequestError(-32602, `${file.slice(0, 120)} is not under the chat's folder.`);
  const existing = await firstExisting(here);
  const real = await (0, import_promises3.realpath)(existing);
  if (insideRoot(await (0, import_promises3.realpath)(root), real, WIN) === void 0) throw new RequestError(-32602, `${file.slice(0, 120)} leads out of the chat's folder.`);
  return { here, real: `${real}${here.slice(existing.length)}` };
}
async function readInside(root, p) {
  const file = (await inside(root, p.path)).here;
  const info = await (0, import_promises3.stat)(file);
  if (!info.isFile() || info.size > MAX_FILE2) throw new RequestError(-32602, "That is not a file this chat can read (not a file, or over 5 MB).");
  const text = await (0, import_promises3.readFile)(file, "utf8");
  if (p.line == null && p.limit == null) return text;
  const from = Math.max(0, (p.line ?? 1) - 1);
  return text.split("\n").slice(from, p.limit == null ? void 0 : from + p.limit).join("\n");
}
async function writeInside(root, p, noWrite) {
  if (p.content.length > MAX_FILE2) throw new RequestError(-32602, "The file is too large to write from here (over 5 MB).");
  const { here: file, real } = await inside(root, p.path);
  const barred = [...noWrite, ...await Promise.all(noWrite.map((d) => (0, import_promises3.realpath)(d).catch(() => d)))];
  if (writeBlocked(file, barred, WIN) || writeBlocked(real, barred, WIN)) throw new RequestError(-32602, `${p.path.slice(0, 120)} is in Obsidian's settings folder, which this chat may not change.`);
  await (0, import_promises3.mkdir)((0, import_path2.dirname)(file), { recursive: true });
  await (0, import_promises3.writeFile)(file, p.content, "utf8");
}
var AcpChat = class _AcpChat {
  constructor(o, live) {
    this.sessionId = "";
    this.caps = NO_CAPS;
    this.listeners = /* @__PURE__ */ new Set();
    // What the agent says before the first message (the start, the modes, the replay of a saved session) is kept, and every listener that
    // attaches is given it in order, so the host and the pane both see the start. It is dropped when the first message goes.
    this.held = [];
    // The start and the latest mode, commands and settings are kept apart from `held`, so a long replay that fills it never pushes them out.
    this.pinned = /* @__PURE__ */ new Map();
    this.busy = false;
    this.closed = false;
    this.exited = false;
    this.asks = /* @__PURE__ */ new Map();
    this.askSeq = 0;
    this.o = o;
    this.live = live;
    this.agentId = o.agent.id;
    this.map = newState();
  }
  static async open(o, live) {
    const chat = new _AcpChat(o, live);
    try {
      await chat.init();
    } catch (error2) {
      const said = chat.proc?.stderr() ?? "";
      chat.kill();
      throw new Error(startProblem(o.agent.name, error2, said), { cause: error2 });
    }
    return chat;
  }
  get agent() {
    if (this.proc === void 0) throw new Error("The chat agent is not running.");
    return this.proc.conn.agent;
  }
  async init() {
    const { o } = this;
    await checkFolder(o.cwd);
    const plan = await launch(o.agent, o.env);
    this.proc = startProcess(plan, o.env, o.cwd, this.app(), (code) => this.onEnd(code));
    this.live.add(this);
    const init = await this.agent.request(methods.agent.initialize, { protocolVersion: PROTOCOL_VERSION, clientCapabilities: CLIENT }, within(WAIT.init));
    if (init.protocolVersion !== PROTOCOL_VERSION) throw new Error(`it speaks ACP version ${String(init.protocolVersion)}, and this plugin speaks ${PROTOCOL_VERSION}`);
    this.caps = capsOf(init);
    if (o.resume === void 0) await this.fresh();
    else await this.reopen(resumeHow(init), o.resume);
  }
  async fresh() {
    const made = await this.agent.request(methods.agent.session.new, { cwd: this.o.cwd, mcpServers: [] }, within(WAIT.open));
    if (typeof made.sessionId !== "string" || made.sessionId === "") throw new Error("it did not give a session id");
    this.sessionId = made.sessionId;
    this.map.root = made.sessionId;
    this.emit(this.started());
    this.emitModes(made);
    this.emitSettings(made);
  }
  // A saved session: `started` goes first, so the pane is ready for the replay of the conversation that follows.
  async reopen(how, id) {
    if (how === void 0) throw new Error("it cannot reopen a saved chat");
    this.sessionId = id;
    this.map.root = id;
    this.emit(this.started());
    this.map.replay = true;
    try {
      const reply = how === "load" ? await this.agent.request(methods.agent.session.load, { sessionId: id, cwd: this.o.cwd, mcpServers: [] }, within(WAIT.replay)) : await this.agent.request(methods.agent.session.resume, { sessionId: id, cwd: this.o.cwd, mcpServers: [] }, within(WAIT.open));
      this.emitModes(reply);
      this.emitSettings(reply);
    } finally {
      this.map.replay = false;
    }
  }
  // What the agent may ask of this side. A quota report or an update the library cannot read is left out, never fatal.
  app() {
    return client({ name: "lean-gate" }).onNotification(methods.client.session.update, (ctx) => this.onUpdate(ctx.params)).onNotification(methods.client.quota.statusUpdate, (ctx) => this.emit({ kind: "limits", limits: limitsOf(ctx.params, Date.now()) })).onRequest(methods.client.session.requestPermission, (ctx) => this.ask(ctx.params, ctx.signal)).onRequest(methods.client.fs.readTextFile, async (ctx) => ({ content: await readInside(this.o.cwd, ctx.params) })).onRequest(methods.client.fs.writeTextFile, async (ctx) => {
      await writeInside(this.o.cwd, ctx.params, this.o.noWrite ?? []);
      return {};
    });
  }
  onUpdate(params) {
    for (const e of mapUpdate(this.map, params)) this.emit(e);
  }
  started() {
    return { kind: "started", sessionId: this.sessionId, agent: this.o.agent.id, pool: this.o.pool, caps: this.caps };
  }
  emitModes(response) {
    const m = modesOf(response);
    if (m === void 0) return;
    this.map.modes = m.modes;
    this.emit({ kind: "mode", mode: m.mode, modes: [...m.modes] });
  }
  // The settings the session offers (model, effort, ...), from the answer to session/new, load or resume.
  emitSettings(answer) {
    for (const e of startConfig(this.map, answer)) this.emit(e);
  }
  // The bars: asked by the pane right after the chat opens (refreshQuota) and by the engine after a refusal; the agent pushes the rest.
  async refreshLimits() {
    if (!this.caps.quota) return;
    try {
      const status = await this.agent.request(methods.agent.quota.status, {}, within(WAIT.quota));
      this.emit({ kind: "limits", limits: limitsOf(status, Date.now()) });
    } catch {
    }
  }
  // ---- Events
  emit(e) {
    if (this.held !== void 0) this.hold(this.held, e);
    for (const listener of [...this.listeners]) this.deliver(listener, e);
  }
  deliver(listener, e) {
    try {
      listener(e);
    } catch (error2) {
      console.error("[lean-gate] a chat listener failed:", error2 instanceof Error ? error2.message : "unknown error");
    }
  }
  // Chunks of one message that are kept are joined, so a long replay is a few events, not thousands.
  hold(held, e) {
    if (e.kind === "started" || e.kind === "mode" || e.kind === "commands" || e.kind === "config") {
      this.pinned.set(e.kind, e);
      return;
    }
    const last = held.at(-1);
    if (last?.kind === "text" && e.kind === "text" && last.id === e.id && last.role === e.role && last.child === e.child) {
      held[held.length - 1] = { ...last, text: last.text + e.text };
      return;
    }
    if (held.length >= MAX_HELD) held.splice(0, DROP_HELD);
    held.push(e);
  }
  on(listener) {
    this.listeners.add(listener);
    if (this.held !== void 0) {
      for (const e of [...this.pinned.values(), ...this.held]) this.deliver(listener, e);
    }
    return () => {
      this.listeners.delete(listener);
    };
  }
  // ---- What the pane does
  // Every turn begins with `busy` true and ends in exactly one of `done`, `limit-hit` or `error` (a program that ended says so with `exit`
  // instead), then `busy` false; the returned promise settles after that. It rejects only for a misuse: a chat that has ended, a turn
  // already running, a bad picture (and then no `busy` is sent).
  async send(text, images = []) {
    if (this.closed || this.exited) throw new Error("This chat has ended.");
    if (this.busy) throw new Error("A turn is already running. Stop it first.");
    const built = promptOf(text, images, this.caps.images);
    if ("problem" in built) throw new Error(built.problem);
    this.held = void 0;
    this.pinned.clear();
    this.busy = true;
    this.emit({ kind: "busy", busy: true });
    turnStart(this.map);
    try {
      const response = await this.agent.request(methods.agent.session.prompt, { sessionId: this.sessionId, prompt: built.blocks });
      for (const e of turnDone(this.map, response)) this.emit(e);
    } catch (error2) {
      const events = turnFailed(this.map, error2);
      if (!this.exited && !this.closed) for (const e of events) this.emit(e);
      if (events.some((e) => e.kind === "limit-hit")) void this.refreshLimits();
    } finally {
      this.busy = false;
      this.emit({ kind: "busy", busy: false });
    }
  }
  answer(askId, optionId) {
    const ask2 = this.asks.get(askId);
    if (ask2 === void 0) return;
    this.asks.delete(askId);
    ask2.resolve(optionId !== void 0 && ask2.ids.has(optionId) ? { outcome: { outcome: "selected", optionId } } : CANCELLED);
  }
  ask(params, signal) {
    const { title, options } = askOf(params);
    if (options.length === 0 || this.closed || this.exited) return Promise.resolve(CANCELLED);
    const id = `ask-${++this.askSeq}`;
    return new Promise((resolve2) => {
      this.asks.set(id, { ids: new Set(options.map((o) => o.id)), resolve: resolve2 });
      signal.addEventListener("abort", () => this.answer(id, void 0), { once: true });
      this.emit({ kind: "ask", id, title, options });
    });
  }
  cancelAsks() {
    for (const id of [...this.asks.keys()]) this.answer(id, void 0);
  }
  // Asks the agent for its limits now (`quota/status`, which the adapter answers after reading the account's usage): they come to every
  // listener as a `limits` event. Never fails: a chat that has ended, an agent with no limits and an answer that does not come do nothing.
  async refreshQuota() {
    if (this.closed || this.exited) return;
    await this.refreshLimits();
  }
  async setMode(mode) {
    if (this.map.modes.length > 0 && !this.map.modes.includes(mode)) throw new Error(`${mode} is not a mode of this chat agent.`);
    await this.agent.request(methods.agent.session.setMode, { sessionId: this.sessionId, modeId: mode });
    this.emit({ kind: "mode", mode, modes: [...this.map.modes] });
  }
  // Changes a setting of the session (the model, the effort, ...) between turns. An option or value the agent did not offer is refused
  // here, and what the agent refuses says why. Every listener is then told the settings as they are now.
  async setConfig(optionId, value) {
    if (this.closed || this.exited) throw new Error("This chat has ended.");
    if (this.busy) throw new Error("A turn is running. Change this setting when it has ended, or stop it first.");
    const change = changeOf(this.map, optionId, value);
    if ("problem" in change) throw new Error(change.problem);
    try {
      const answer = change.route === "model" ? await this.agent.request("session/set_model", { sessionId: this.sessionId, modelId: value }, within(WAIT.config)) : await this.agent.request(methods.agent.session.setConfigOption, { sessionId: this.sessionId, configId: optionId, value }, within(WAIT.config));
      for (const e of changed(this.map, answer, optionId, value)) this.emit(e);
    } catch (error2) {
      throw new Error(errorText(error2), { cause: error2 });
    }
  }
  async stop() {
    this.cancelAsks();
    if (this.closed || this.exited) return;
    await this.agent.notify(methods.agent.session.cancel, { sessionId: this.sessionId });
  }
  // Ending the agent's input is how it is told to finish: it then ends what it started. A program that has not ended soon after is killed.
  close() {
    if (this.closed) return;
    this.closed = true;
    this.cancelAsks();
    const proc = this.proc;
    if (proc === void 0 || this.exited) return;
    proc.conn.close();
    proc.child.stdin?.end();
    this.killTimer = setTimeout(() => killTree(proc.child), CLOSE_GRACE_MS);
  }
  // At once, with no grace: for a failed start and for the plugin unloading.
  kill() {
    this.closed = true;
    this.live.delete(this);
    this.cancelAsks();
    if (this.killTimer !== void 0) clearTimeout(this.killTimer);
    this.proc?.conn.close();
    if (this.proc !== void 0) killTree(this.proc.child);
  }
  onEnd(code) {
    if (this.exited) return;
    this.exited = true;
    if (this.killTimer !== void 0) clearTimeout(this.killTimer);
    this.cancelAsks();
    this.proc?.conn.close();
    this.live.delete(this);
    this.emit({ kind: "exit", code, stderr: this.proc?.stderr() ?? "" });
  }
};
async function listSessions(agent, env, cwd, live, listing) {
  let proc;
  try {
    const runIn = cwd ?? (0, import_os.homedir)();
    await checkFolder(runIn);
    proc = startProcess(await launch(agent, env), env, runIn, client({ name: "lean-gate" }), noop);
    listing.add(proc);
    const peer = proc.conn.agent;
    const init = await peer.request(methods.agent.initialize, { protocolVersion: PROTOCOL_VERSION, clientCapabilities: CLIENT }, within(WAIT.init));
    if (!capsOf(init).list) return [];
    const mine = new Set([...live].filter((c) => c.agentId === agent.id && c.sessionId !== "").map((c) => c.sessionId));
    const rows = [];
    let cursor;
    for (let page = 0; page < MAX_PAGES; page++) {
      const reply = await peer.request(methods.agent.session.list, { cwd, cursor }, within(WAIT.list));
      rows.push(...rowsOf(agent.id, reply, mine));
      cursor = typeof reply.nextCursor === "string" && reply.nextCursor !== "" ? reply.nextCursor : void 0;
      if (cursor === void 0 || rows.length >= MAX_LISTED) break;
    }
    return rows;
  } catch (error2) {
    throw new Error(startProblem(agent.name, error2, proc?.stderr() ?? ""), { cause: error2 });
  } finally {
    if (proc !== void 0) {
      listing.delete(proc);
      proc.conn.close();
      killTree(proc.child);
    }
  }
}
function createEngine() {
  const live = /* @__PURE__ */ new Set();
  const listing = /* @__PURE__ */ new Set();
  return {
    start: (o) => AcpChat.open(o, live),
    list: (agent, env, cwd) => listSessions(agent, env, cwd, live, listing),
    stopAll: () => {
      for (const chat of [...live]) chat.kill();
      for (const proc of [...listing]) killTree(proc.child);
    }
  };
}

// chat-view.ts
var import_obsidian = require("obsidian");

// ledger.ts
var pad = (n) => String(n).padStart(2, "0");
var dayKey = (now) => `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
var bump = (record2, key, by) => {
  const before = Object.prototype.hasOwnProperty.call(record2, key) ? record2[key] ?? 0 : 0;
  Object.defineProperty(record2, key, { value: before + by, writable: true, enumerable: true, configurable: true });
};
function addCost(d, sessionId, agentId, pool, usd, now) {
  if (!Number.isFinite(usd) || usd < 0) return;
  const day = dayKey(now);
  const key = `${agentId}|${pool}`;
  let bucket = d.days[day];
  if (bucket === void 0) {
    bucket = {};
    d.days[day] = bucket;
  }
  bump(bucket, key, usd);
  bump(d.sessions, sessionId, usd);
}
function todayUsd(d, agentId, pool, now) {
  const bucket = d.days[dayKey(now)];
  if (bucket === void 0) return 0;
  const key = `${agentId}|${pool}`;
  return Object.prototype.hasOwnProperty.call(bucket, key) ? bucket[key] ?? 0 : 0;
}
function sessionUsd(d, sessionId) {
  return Object.prototype.hasOwnProperty.call(d.sessions, sessionId) ? d.sessions[sessionId] ?? 0 : 0;
}
function capReached(d, agentId, capUsd, now) {
  if (capUsd === void 0 || capUsd === 0) return false;
  return todayUsd(d, agentId, "api", now) >= capUsd;
}
function prune(d, now, keepDays) {
  if (!Number.isFinite(keepDays) || keepDays < 1) {
    d.days = {};
    return;
  }
  const keep = Math.floor(keepDays);
  const cutoff = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (keep - 1));
  const min = dayKey(cutoff);
  for (const day of Object.keys(d.days)) {
    if (day < min) delete d.days[day];
  }
}
var money = (usd) => {
  if (!Number.isFinite(usd) || usd <= 0) return "$0";
  if (usd < 0.01) return "<$0.01";
  const cents = Math.round(usd * 100);
  return `$${(cents / 100).toFixed(2)}`;
};

// chat-view-parts.ts
var plain2 = (error2) => error2 instanceof Error ? error2.message : "Something went wrong.";
var num2 = (n) => n.toLocaleString("en-US");
var given = (s) => s === void 0 || s === "" ? void 0 : s;
var dataUrl = (a) => `data:${a.mediaType};base64,${a.base64}`;
function fitSize(width, height, max) {
  const k = Math.min(1, max / Math.max(width, height, 1));
  return { w: Math.max(1, Math.round(width * k)), h: Math.max(1, Math.round(height * k)) };
}
function until(resetsAt, now) {
  if (!Number.isFinite(resetsAt) || resetsAt <= 0) return "";
  const min = Math.floor((resetsAt * 1e3 - now) / 6e4);
  if (min <= 0) return "resetting now";
  if (min < 60) return `resets in ${min} min`;
  const h = Math.floor(min / 60);
  return h < 24 ? `resets in ${h} h ${min % 60} min` : `resets in ${Math.floor(h / 24)} d ${h % 24} h`;
}
var LIMITS_STALE_MS = 10 * 6e4;
var two2 = (n) => String(n).padStart(2, "0");
function asOf(at, now) {
  if (!Number.isFinite(at) || at <= 0 || now - at <= LIMITS_STALE_MS) return "";
  const read = new Date(at);
  const today = new Date(now);
  const sameDay = read.getFullYear() === today.getFullYear() && read.getMonth() === today.getMonth() && read.getDate() === today.getDate();
  return `as of ${sameDay ? "" : `${two2(read.getDate())}-${two2(read.getMonth() + 1)} `}${two2(read.getHours())}:${two2(read.getMinutes())}`;
}
function costLine(pool, c, maybeHigh = false) {
  const parts = [];
  if (c.turnUsd !== void 0) parts.push(pool === "api" ? `${money(c.turnUsd)} from credits` : `on plan (API price ${money(c.turnUsd)})`);
  else if (c.tokens !== void 0) parts.push(`${num2(c.tokens.input)} tokens in, ${num2(c.tokens.output)} out`);
  if (c.turnUsd !== void 0 && maybeHigh) parts.push("may over-count after a resume");
  if (c.tokens !== void 0 && c.tokens.cacheRead > 0) parts.push(`cache saved ${num2(c.tokens.cacheRead)} tokens`);
  return parts.join(", ");
}
function stopWords(stop) {
  switch (stop) {
    case "end_turn":
      return "";
    case "cancelled":
      return "Stopped.";
    case "max_tokens":
      return "Stopped: the answer reached its length limit.";
    case "max_turn_requests":
      return "Stopped: the agent reached its limit of steps for one turn.";
    case "refusal":
      return "The agent declined to continue.";
    default:
      return `The turn ended: ${stop}.`;
  }
}
function statusOf(status) {
  switch (status) {
    case "pending":
    case "waiting":
      return { word: "waiting", cls: "is-wait" };
    case "in_progress":
    case "running":
      return { word: "running", cls: "is-run" };
    case "completed":
    case "done":
      return { word: "done", cls: "is-done" };
    case "failed":
    case "error":
      return { word: "failed", cls: "is-bad" };
    default:
      return { word: status === "" ? "unknown" : clip3(status.replace(/_/g, " "), 24), cls: "is-wait" };
  }
}
function cacheable(o) {
  return o.stop === "end_turn" && o.answer.trim() !== "" && !o.changed && o.nowMtime === o.askedMtime;
}
function sentEntry(o) {
  return o.cache !== void 0 && o.earlierTurns === 0 && !o.summary && !o.resumed ? { ...o.cache, agent: o.agentId } : void 0;
}
var cachedHandoff = (question, answer, max = 6e3) => clip3(`Earlier in this conversation, answered from a saved answer (you have not seen it):
User: ${question.trim()}
Agent: ${answer.trim()}`, max);
var LOOKS = /* @__PURE__ */ new Set(["read", "search", "think", "fetch"]);
var mayChange = (toolKind) => toolKind === void 0 || !LOOKS.has(toolKind);
function safeUrl(url2) {
  try {
    const u = new URL(url2.trim());
    return (u.protocol === "http:" || u.protocol === "https:") && u.hostname !== "" ? { href: u.href, host: u.hostname } : void 0;
  } catch {
    return void 0;
  }
}
var MAX_DEPTH = 8;
var SCAN = 2e3;
var MAX_TICKS = 16;
var AUTOLINK = /<(https?:\/\/[^\s<>]{1,2000})>/y;
var FENCE = /^ {0,3}(`{3,}|~{3,})(.*)$/;
var ITEM = /^ {0,3}([-*+]|\d{1,9}[.)])[ \t]+(.*)$/;
var QUOTE = /^ {0,3}> ?(.*)$/;
var INDENTED = /^(?: {4}|\t)/;
function headingOf(line2) {
  const m = /^ {0,3}(#{1,6})(?=[ \t]|$)/.exec(line2);
  if (m === null) return void 0;
  const text = line2.slice(m[0].length).trim();
  return { level: (m[1] ?? "#").length, text: /^#+$/.test(text) ? "" : text.replace(/[ \t]+#+$/, "") };
}
var isRule = (line2) => {
  const t = line2.replace(/[ \t]/g, "");
  return /^ {0,3}\S/.test(line2) && t.length >= 3 && /^(?:-+|\*+|_+)$/.test(t);
};
function fenceOpen(line2) {
  const m = FENCE.exec(line2);
  if (m === null) return void 0;
  const mark = m[1] ?? "";
  const info = (m[2] ?? "").trim();
  if (mark.startsWith("`") && info.includes("`")) return void 0;
  return { mark, lang: info.split(/\s+/)[0] ?? "" };
}
var fenceCloses = (line2, mark) => {
  const m = /^ {0,3}(`{3,}|~{3,})[ \t]*$/.exec(line2);
  return m !== null && (m[1] ?? "").charAt(0) === mark.charAt(0) && (m[1] ?? "").length >= mark.length;
};
var startsBlock = (line2) => fenceOpen(line2) !== void 0 || headingOf(line2) !== void 0 || isRule(line2) || ITEM.test(line2) || QUOTE.test(line2);
var cells = (row2) => row2.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((c) => c.trim());
var isTableRule = (line2) => /^[ \t|:-]+$/.test(line2) && line2.includes("-") && cells(line2).every((c) => /^:?-+:?$/.test(c));
function parseMd(md, depth = 0) {
  const lines2 = md.replace(/\r\n?/g, "\n").split("\n");
  const out = [];
  let i = 0;
  while (i < lines2.length) {
    const line2 = lines2.at(i) ?? "";
    if (line2.trim() === "") {
      i++;
      continue;
    }
    const fence = fenceOpen(line2);
    if (fence !== void 0) {
      const body = [];
      i++;
      while (i < lines2.length && !fenceCloses(lines2.at(i) ?? "", fence.mark)) body.push(lines2.at(i++) ?? "");
      i++;
      out.push({ t: "code", lang: fence.lang, s: body.join("\n") });
      continue;
    }
    if (INDENTED.test(line2)) {
      const body = [];
      while (i < lines2.length && (INDENTED.test(lines2.at(i) ?? "") || (lines2.at(i) ?? "").trim() === "")) body.push((lines2.at(i++) ?? "").replace(INDENTED, ""));
      while (body.length > 0 && (body.at(-1) ?? "").trim() === "") body.pop();
      out.push({ t: "code", lang: "", s: body.join("\n") });
      continue;
    }
    const heading2 = headingOf(line2);
    if (heading2 !== void 0) {
      out.push({ t: "h", level: heading2.level, c: parseInline(heading2.text, depth) });
      i++;
      continue;
    }
    if (isRule(line2)) {
      out.push({ t: "hr" });
      i++;
      continue;
    }
    if (QUOTE.test(line2)) {
      const body = [];
      while (i < lines2.length && QUOTE.test(lines2.at(i) ?? "")) body.push(QUOTE.exec(lines2.at(i++) ?? "")?.[1] ?? "");
      out.push(depth >= MAX_DEPTH ? { t: "p", c: [{ t: "text", s: body.join("\n") }] } : { t: "quote", c: parseMd(body.join("\n"), depth + 1) });
      continue;
    }
    const item = ITEM.exec(line2);
    if (item !== null) {
      const ordered = /\d/.test(item[1] ?? "");
      const items = [];
      while (i < lines2.length) {
        const l = lines2.at(i) ?? "";
        const m = ITEM.exec(l);
        const last = items.at(-1);
        if (m !== null && /\d/.test(m[1] ?? "") === ordered) items.push([m[2] ?? ""]);
        else if (m === null && l.trim() !== "" && last !== void 0 && fenceOpen(l) === void 0 && (/^\s/.test(l) || !startsBlock(l))) last.push(l.trim());
        else break;
        i++;
      }
      out.push({ t: "list", ordered, items: items.map((parts) => parseInline(parts.join("\n"), depth)) });
      continue;
    }
    if (line2.includes("|") && isTableRule(lines2.at(i + 1) ?? "")) {
      const rows = [cells(line2)];
      i += 2;
      while (i < lines2.length && (lines2.at(i) ?? "").includes("|") && (lines2.at(i) ?? "").trim() !== "" && fenceOpen(lines2.at(i) ?? "") === void 0) rows.push(cells(lines2.at(i++) ?? ""));
      out.push({ t: "table", rows });
      continue;
    }
    const para = [line2.trim()];
    i++;
    while (i < lines2.length && (lines2.at(i) ?? "").trim() !== "" && !startsBlock(lines2.at(i) ?? "")) para.push((lines2.at(i++) ?? "").trim());
    out.push({ t: "p", c: parseInline(para.join("\n"), depth) });
  }
  return out;
}
function finishedUpTo(md, from) {
  let fence = "";
  let blank = false;
  let cut = from;
  let at = from;
  let cr = -2;
  let lf = -2;
  while (at < md.length) {
    if (lf !== -1 && lf < at) lf = md.indexOf("\n", at);
    if (cr !== -1 && cr < at) cr = md.indexOf("\r", at);
    const nl = cr >= 0 && (lf < 0 || cr < lf) && cr + 1 < md.length ? cr : lf;
    if (nl < 0) break;
    const line2 = md.slice(at, nl);
    if (fence !== "") {
      if (fenceCloses(line2, fence)) fence = "";
    } else {
      if (blank && /^\S/.test(line2)) cut = at;
      fence = fenceOpen(line2)?.mark ?? "";
    }
    blank = fence === "" && line2.trim() === "";
    at = md.charAt(nl) === "\r" && md.charAt(nl + 1) === "\n" ? nl + 2 : nl + 1;
  }
  return cut;
}
function pairsOf(s, a, b) {
  const pairs = /* @__PURE__ */ new Map();
  const open3 = [];
  for (let k = 0; k < s.length; k++) {
    const ch = s.charAt(k);
    if (ch === "\\") k++;
    else if (ch === a) open3.push(k);
    else if (ch === b) {
      const from = open3.pop();
      if (from !== void 0 && k - from <= SCAN) pairs.set(from, k);
    }
  }
  return pairs;
}
function linkAt(s, at, brackets, parens) {
  const close = brackets.get(at) ?? -1;
  if (close < 0 || s.charAt(close + 1) !== "(") return void 0;
  const end = parens.get(close + 1) ?? -1;
  if (end < 0) return void 0;
  const inner = s.slice(close + 2, end).trim();
  const url2 = (/^<([^>]*)>/.exec(inner)?.[1] ?? inner.split(/\s+/)[0] ?? "").trim();
  return { text: s.slice(at + 1, close), url: url2, end: end + 1 };
}
var PUNCT = /[!-/:-@[-`{-~]/;
function parseInline(s, depth = 0) {
  const out = [];
  let buf = "";
  const flush = () => {
    if (buf !== "") out.push({ t: "text", s: buf });
    buf = "";
  };
  const next = /* @__PURE__ */ new Map();
  const find = (mark, from) => {
    const known = next.get(mark);
    if (known !== void 0 && (known < 0 || known >= from)) return known;
    const at = s.indexOf(mark, from);
    next.set(mark, at);
    return at;
  };
  let links;
  let i = 0;
  while (i < s.length) {
    const ch = s.charAt(i);
    if (ch === "\\" && PUNCT.test(s.charAt(i + 1))) {
      buf += s.charAt(i + 1);
      i += 2;
      continue;
    }
    if (ch === "\n") {
      flush();
      out.push({ t: "br" });
      i++;
      continue;
    }
    if (ch === "`") {
      let n = 1;
      while (s.charAt(i + n) === "`") n++;
      const run2 = "`".repeat(n);
      let at = n > MAX_TICKS ? -1 : find(run2, i + n);
      while (at >= 0 && (s.charAt(at + n) === "`" || s.charAt(at - 1) === "`")) at = find(run2, at + n);
      if (at < 0) {
        buf += run2;
        i += n;
        continue;
      }
      flush();
      out.push({ t: "code", s: s.slice(i + n, at).replace(/\n/g, " ") });
      i = at + n;
      continue;
    }
    if (ch === "<") {
      AUTOLINK.lastIndex = i;
      const auto = AUTOLINK.exec(s);
      if (auto !== null) {
        flush();
        out.push({ t: "link", text: auto[1] ?? "", url: auto[1] ?? "" });
        i += auto[0].length;
        continue;
      }
    }
    if ((ch === "[" || ch === "!" && s.charAt(i + 1) === "[") && find("](", i) >= 0) {
      const image = ch === "!";
      links ?? (links = { brackets: pairsOf(s, "[", "]"), parens: pairsOf(s, "(", ")") });
      const link2 = linkAt(s, image ? i + 1 : i, links.brackets, links.parens);
      if (link2 !== void 0) {
        flush();
        out.push({ t: "link", text: image ? `image: ${link2.text}` : link2.text, url: link2.url });
        i = link2.end;
        continue;
      }
    }
    if ((ch === "*" || ch === "_") && depth < MAX_DEPTH) {
      const strong = s.charAt(i + 1) === ch;
      const mark = strong ? ch + ch : ch;
      const wordy = ch === "_" && /\w/.test(s.charAt(i - 1));
      let at = wordy || /\s/.test(s.charAt(i + mark.length)) ? -1 : find(mark, i + mark.length);
      if (strong && at >= 0 && s.charAt(at + 2) === ch) at++;
      if (at > i + mark.length) {
        flush();
        out.push({ t: strong ? "strong" : "em", c: parseInline(s.slice(i + mark.length, at), depth + 1) });
        i = at + mark.length;
        continue;
      }
    }
    buf += ch;
    i++;
  }
  flush();
  return out;
}

// answer-cache.ts
var cacheKey = (question, notePath, noteMtime, agentId) => JSON.stringify([question.trim(), notePath, noteMtime, agentId]);
var DAY_MS = 24 * 60 * 60 * 1e3;
var MAX_ENTRIES = 200;
var MAX_CACHE_BYTES = 1e6;
var bytes = (s) => new TextEncoder().encode(s).length;
function fitCache(d) {
  const rows = Object.entries(d.entries).map(([k, v]) => ({ k, at: v.at, size: bytes(JSON.stringify(k)) + bytes(JSON.stringify(v)) + 2 }));
  let total = rows.reduce((sum, r) => sum + r.size, 2);
  let count2 = rows.length;
  if (count2 <= MAX_ENTRIES && total <= MAX_CACHE_BYTES) return;
  rows.sort((a, b) => a.at - b.at);
  for (const r of rows) {
    if (count2 <= MAX_ENTRIES && total <= MAX_CACHE_BYTES) break;
    delete d.entries[r.k];
    total -= r.size;
    count2--;
  }
}
function getAnswer(d, key, now) {
  const e = d.entries[key];
  if (e === void 0) return void 0;
  if (now - e.at >= DAY_MS) return void 0;
  return e.answer;
}
function putAnswer(d, key, answer, now) {
  d.entries[key] = { answer, at: now };
  fitCache(d);
}

// host-parts.ts
var LEDGER_DAYS = 60;
var QUESTION_CHARS = 2e3;
var ANSWER_CHARS = 2e4;
var KEY_CHARS = 8e3;
var MAX_AGENTS = 50;
var MAX_DAYS = 400;
var MAX_SESSIONS = 5e3;
var MAX_ASKED = 500;
var MAX_ENTRIES2 = 200;
var MAX_OWN = 1e3;
var PREF_KEYS = ["model", "thought_level", "speed"];
var CONFIG_VALUE_CHARS = 200;
var prefKey = (o) => o.category !== void 0 ? PREF_KEYS.find((k) => k === o.category) : PREF_KEYS.find((k) => k === o.id);
function nextPreferred(options, done, wanted) {
  for (const o of options) {
    if (done.has(o.id)) continue;
    done.add(o.id);
    const key = prefKey(o);
    const value = key === void 0 ? void 0 : Object.entries(wanted).find(([k]) => k === key)?.[1];
    if (value !== void 0 && value !== o.current && o.values.some((v) => v.id === value)) return { id: o.id, value };
  }
  return void 0;
}
var MAX_UNSENT = 500;
function noteUnsent(unsent, id) {
  if (id === "" || unsent.includes(id)) return;
  unsent.push(id);
  if (unsent.length > MAX_UNSENT) unsent.splice(0, unsent.length - MAX_UNSENT);
}
function noteSent(unsent, id) {
  const at = unsent.indexOf(id);
  if (at < 0) return false;
  unsent.splice(at, 1);
  return true;
}
var isObj2 = (v) => typeof v === "object" && v !== null && !Array.isArray(v);
var str2 = (v, max) => typeof v === "string" && v.length <= max ? v : void 0;
var num3 = (v) => typeof v === "number" && Number.isFinite(v) ? v : void 0;
var strings = (v, items, max) => Array.isArray(v) && v.length <= items && v.every((x) => typeof x === "string" && x.length <= max) ? v : void 0;
var sums = (v, max) => Object.fromEntries(isObj2(v) ? Object.entries(v).flatMap(([k, n]) => k.length <= 100 && typeof n === "number" && Number.isFinite(n) && n >= 0 ? [[k, n]] : []).slice(-max) : []);
var POOLS = ["account", "api"];
var NOT_IDS = /* @__PURE__ */ new Set(["__proto__", "constructor", "prototype"]);
var goodId = (id) => id.length <= 64 && id.trim() !== "" && !id.includes("|") && !NOT_IDS.has(id) && !Array.from(id).some((c) => c.charCodeAt(0) < 32);
var VAR = /^[A-Za-z_][A-Za-z0-9_]{0,63}$/;
var DAY = /^\d{4}-\d{2}-\d{2}$/;
var copyAgent2 = (a) => ({ ...a, args: [...a.args], keyVars: [...a.keyVars], pools: [...a.pools] });
function readAgent(v) {
  if (!isObj2(v)) return void 0;
  const id = str2(v.id, 64);
  const command = str2(v.command, 500)?.trim();
  if (id === void 0 || !goodId(id) || command === void 0 || command === "") return void 0;
  const preset = PRESETS.find((p) => p.id === id);
  const args = v.args === void 0 ? preset?.args ?? [] : strings(v.args, 50, 500);
  const keyVars = v.keyVars === void 0 ? preset?.keyVars ?? [] : strings(v.keyVars, 8, 64);
  if (args === void 0 || keyVars === void 0 || !keyVars.every((k) => VAR.test(k))) return void 0;
  const given2 = Array.isArray(v.pools) ? v.pools : preset?.pools ?? [];
  const pools = POOLS.filter((p) => given2.includes(p) && (p === "account" || keyVars.length > 0));
  const name = str2(v.name, 80)?.trim();
  return {
    id,
    name: name === void 0 || name === "" ? preset?.name ?? id : name,
    command,
    args: [...args],
    keyVars: [...keyVars],
    enabled: typeof v.enabled === "boolean" ? v.enabled : preset?.enabled ?? false,
    pools: pools.length > 0 ? pools : ["account"]
  };
}
function readAgents(v) {
  const out = [];
  for (const item of Array.isArray(v) ? v.slice(0, MAX_AGENTS) : []) {
    const agent = readAgent(item);
    if (agent !== void 0 && !out.some((a) => a.id === agent.id)) out.push(agent);
  }
  return out.length > 0 ? out : PRESETS.map(copyAgent2);
}
function readCaps(v) {
  return Object.fromEntries(isObj2(v) ? Object.entries(v).flatMap(([id, n]) => goodId(id) && typeof n === "number" && Number.isFinite(n) && n > 0 ? [[id, n]] : []) : []);
}
var plainText = (s) => !Array.from(s).some((c) => c.charCodeAt(0) < 32);
var goodKey = (k) => PREF_KEYS.includes(k);
var goodValue = (x) => x !== "" && x.length <= CONFIG_VALUE_CHARS && plainText(x);
var readValues = (v) => Object.fromEntries(isObj2(v) ? Object.entries(v).flatMap(([k, x]) => goodKey(k) && typeof x === "string" && goodValue(x) ? [[k, x]] : []) : []);
function readConfig(v) {
  const rows = [];
  for (const [id, values] of isObj2(v) ? Object.entries(v) : []) {
    const kept = readValues(values);
    if (goodId(id) && Object.keys(kept).length > 0) rows.push([id, kept]);
  }
  return Object.fromEntries(rows.slice(0, MAX_AGENTS));
}
function readLedger(v) {
  const o = isObj2(v) ? v : {};
  const days = isObj2(o.days) ? Object.entries(o.days).filter(([day, b]) => DAY.test(day) && isObj2(b)).slice(-MAX_DAYS) : [];
  return {
    days: Object.fromEntries(days.map(([day, b]) => [day, sums(b, 100)])),
    sessions: sums(o.sessions, MAX_SESSIONS),
    firstApiAsked: strings(o.firstApiAsked, MAX_ASKED, 200) ?? []
  };
}
function readAnswers(v) {
  const rows = [];
  for (const [key, e] of Object.entries(isObj2(v) && isObj2(v.entries) ? v.entries : {})) {
    const at = isObj2(e) ? num3(e.at) : void 0;
    if (isObj2(e) && typeof e.answer === "string" && e.answer.length <= ANSWER_CHARS && at !== void 0 && key.length <= KEY_CHARS) rows.push([key, { answer: e.answer, at }]);
  }
  const answers = { entries: Object.fromEntries(rows.slice(-MAX_ENTRIES2)) };
  fitCache(answers);
  return answers;
}
function readLimit(v) {
  if (!isObj2(v)) return void 0;
  const used = num3(v.used);
  const resetsAt = num3(v.resetsAt);
  if (used === void 0 || used < 0 || resetsAt === void 0 || resetsAt < 0 || resetsAt > 1e11) return void 0;
  return { used: Math.min(1, used), resetsAt, status: str2(v.status, 40) ?? "" };
}
function readLimits(v, now) {
  if (!isObj2(v)) return void 0;
  const at = num3(v.at);
  const fiveHour = readLimit(v.fiveHour);
  const sevenDay = readLimit(v.sevenDay);
  if (at === void 0 || at <= 0 || at > now + 3e5 || fiveHour === void 0 && sevenDay === void 0) return void 0;
  const agent = str2(v.agent, 64);
  return { ...fiveHour === void 0 ? {} : { fiveHour }, ...sevenDay === void 0 ? {} : { sevenDay }, at, ...agent !== void 0 && goodId(agent) ? { agent } : {} };
}
function readOwn(v) {
  const out = [];
  const seen = /* @__PURE__ */ new Set();
  for (const s of Array.isArray(v) ? v : []) {
    if (!isObj2(s)) continue;
    const id = str2(s.id, 200);
    const agent = str2(s.agent, 64);
    const title = str2(s.title, 300);
    const cwd = str2(s.cwd, 1e3);
    const created = num3(s.created);
    const lastActivity = num3(s.lastActivity);
    if (id === void 0 || id === "" || seen.has(id) || agent === void 0 || title === void 0 || cwd === void 0 || created === void 0 || lastActivity === void 0) continue;
    seen.add(id);
    out.push({ id, agent, title, cwd, created, lastActivity, archived: s.archived === true });
  }
  return out.slice(-MAX_OWN);
}
function readChat(raw, appRecordsDefault) {
  const o = isObj2(raw) ? raw : {};
  const ledger = readLedger(o.ledger);
  prune(ledger, /* @__PURE__ */ new Date(), LEDGER_DAYS);
  const delay = num3(o.noteDelaySec);
  const limits = readLimits(o.limits, Date.now());
  return {
    settings: {
      chatAgents: readAgents(o.chatAgents),
      defaultAgent: str2(o.defaultAgent, 64) ?? "claude-code",
      defaultPool: o.defaultPool === "api" ? "api" : "account",
      limitFallback: "ask",
      capUsd: readCaps(o.capUsd),
      noteDelaySec: delay === void 0 ? 15 : Math.min(3600, Math.max(0, delay)),
      appRecordsDir: str2(o.appRecordsDir, 500)?.trim() ?? appRecordsDefault,
      claudeExe: str2(o.claudeExe, 500)?.trim() ?? "",
      chatConfig: readConfig(o.chatConfig),
      openCodeModelTold: o.openCodeModelTold === true
    },
    data: {
      ledger,
      answers: readAnswers(o.answers),
      ownSessions: readOwn(o.ownSessions),
      ...limits === void 0 ? {} : { limits },
      unsent: (strings(o.unsent, MAX_UNSENT * 2, 200) ?? []).filter((id) => id !== "").slice(-MAX_UNSENT)
    }
  };
}
var capOf = (caps, agentId) => Object.entries(caps).find(([id]) => id === agentId)?.[1];
var withCap = (caps, agentId, usd) => ({
  ...Object.fromEntries(Object.entries(caps).filter(([id]) => id !== agentId)),
  ...usd > 0 ? { [agentId]: usd } : {}
});
var configOf2 = (config2, agentId) => ({ ...Object.entries(config2).find(([id]) => id === agentId)?.[1] });
function withConfig(config2, agentId, key, value) {
  if (!goodId(agentId) || !goodKey(key) || !goodValue(value)) return config2;
  const mine = Object.entries(configOf2(config2, agentId));
  if (mine.some(([k, v]) => k === key && v === value)) return config2;
  const set = [key, value];
  const next = Object.fromEntries([...mine.filter(([k]) => k !== key), set]);
  return { ...Object.fromEntries(Object.entries(config2).filter(([id]) => id !== agentId)), [agentId]: next };
}
function withoutConfig(config2, agentId, key) {
  const rest = Object.entries(config2).filter(([id]) => id !== agentId);
  const left = Object.entries(configOf2(config2, agentId)).filter(([k]) => key !== void 0 && k !== key);
  const mine = left.length > 0 ? [[agentId, Object.fromEntries(left)]] : [];
  return Object.fromEntries([...rest, ...mine]);
}
function configWords(values) {
  const rows = Object.entries(values);
  return [...rows.filter(([k]) => k === "model"), ...rows.filter(([k]) => k !== "model")].map(([k, v]) => `${k.replace(/_/g, " ")} ${v}`).join(", ");
}
var AGENT_CLIENT_IDS = /* @__PURE__ */ new Map([
  ["claude-code-acp", "claude-code"],
  ["codex-acp", "codex"],
  ["gemini-cli", "gemini"],
  ["kiro-cli", "kiro"],
  ["hermes-agent", "hermes"],
  ["pi-acp", "pi"],
  ["grok-build", "grok"]
]);
var importedAs = (imp) => readAgent({ ...imp, id: AGENT_CLIENT_IDS.get(imp.id) ?? imp.id });
function mergeImported(current, imported) {
  const out = current.map(copyAgent2);
  for (const raw of imported) {
    const imp = importedAs(raw);
    if (imp === void 0) continue;
    const id = imp.id;
    const known = out.find((a) => a.id === id);
    if (known !== void 0) {
      known.command = imp.command;
      known.args = [...imp.args];
      known.enabled = imp.enabled;
    } else if (out.length < MAX_AGENTS) out.push(copyAgent2(imp));
  }
  return out;
}
var keyId = (agentId) => /^[a-z0-9-]+$/.test(agentId) && !agentId.startsWith("-") && !agentId.endsWith("-") && !agentId.includes("--") ? `lean-gate-key-${agentId}` : `lean-gate-key-x--${Array.from(new TextEncoder().encode(agentId), (b) => b.toString(16).padStart(2, "0")).join("")}`;
function gated(chat, check) {
  return {
    get sessionId() {
      return chat.sessionId;
    },
    get caps() {
      return chat.caps;
    },
    send: async (text, images) => {
      check();
      await chat.send(text, images);
    },
    answer: (askId, optionId) => chat.answer(askId, optionId),
    setMode: (mode) => chat.setMode(mode),
    setConfig: (optionId, value) => chat.setConfig(optionId, value),
    refreshQuota: () => chat.refreshQuota(),
    stop: () => chat.stop(),
    close: () => chat.close(),
    on: (listener) => chat.on(listener)
  };
}
var poolName = (pool) => pool === "api" ? "API key" : "account";

// chat-view.ts
var CHAT_VIEW = "lean-gate-chat";
var MAX_SIDE = 1568;
var MAX_IMAGES2 = 6;
var MAX_IMAGE_BYTES = 20 * 1024 * 1024;
var MAX_B64 = 5e6;
var MAX_SELECTION = 2e4;
var MAX_DETAIL2 = 4e3;
var PAINT_MS = 120;
var TICK_MS = 3e4;
var APPLY_MS = 5e3;
var WARM_MS = 400;
var BUSY_WORDS = "Wait for the answer, or press Stop.";
var STARTING_WORDS = "The chat is starting, one moment.";
var HEADINGS = ["h1", "h2", "h3", "h4", "h5", "h6"];
var CONFIG_ORDER = ["model", "thought_level", "speed"];
async function shrink(file) {
  if (!/^image\/(png|jpeg|gif|webp|bmp)$/.test(file.type)) throw new Error("Only PNG, JPEG, GIF, WebP and BMP images can be attached.");
  if (file.size > MAX_IMAGE_BYTES) throw new Error("That image is over 20 MB.");
  const bitmap = await createImageBitmap(file);
  try {
    const { w, h } = fitSize(bitmap.width, bitmap.height, MAX_SIDE);
    const canvas = createEl("canvas");
    canvas.width = w;
    canvas.height = h;
    const g = canvas.getContext("2d");
    if (g === null) throw new Error("Could not read that image.");
    g.fillStyle = "#ffffff";
    g.fillRect(0, 0, w, h);
    g.drawImage(bitmap, 0, 0, w, h);
    let type = file.type === "image/png" ? "image/png" : "image/jpeg";
    let url2 = canvas.toDataURL(type, 0.85);
    if (url2.length > MAX_B64 && type === "image/png") {
      type = "image/jpeg";
      url2 = canvas.toDataURL(type, 0.85);
    }
    if (url2.length > MAX_B64) throw new Error("That image is too large, even shrunk.");
    return { mediaType: type, base64: url2.slice(url2.indexOf(",") + 1) };
  } finally {
    bitmap.close();
  }
}
var ChatView = class extends import_obsidian.ItemView {
  constructor(leaf, host) {
    super(leaf);
    this.release = () => void 0;
    this.closed = false;
    this.gen = 0;
    this.agentId = "";
    this.pool = "account";
    this.cwd = "";
    this.sessionId = "";
    // busy: a turn runs, as the engine says ('busy' events), whoever sent it. sending: the pane is sending a message of its own.
    this.busy = false;
    this.sending = false;
    // A tool call of the running turn may have changed a file, so its answer is not kept in the answer cache.
    this.changed = false;
    // How many turns have begun in this pane (busy true from the engine), so deliver can tell whether its prompt was taken.
    this.begun = 0;
    this.starting = false;
    // The start in progress, true when it worked (never fails: what went wrong is shown and kept in `again`), so a message typed meanwhile
    // waits for it.
    this.starts = Promise.resolve(true);
    this.idle = false;
    this.resumed = false;
    // A price came in this program (the first one after a resume may over-count, costLine).
    this.priced = false;
    this.turns = [];
    this.turnStart = 0;
    this.answer = "";
    this.lastId = "";
    this.commands = [];
    this.mode = "";
    this.modes = [];
    // The settings the agent offers for this session (model, effort, speed, ...), as it last said them; applying: what the owner chose
    // before is being put in place for a new session.
    this.config = [];
    this.applying = Promise.resolve();
    this.counts = [];
    this.images = [];
    // What is drawn.
    this.agentSel = createEl("select");
    this.poolEl = createDiv();
    this.modeSel = createEl("select");
    this.configEl = createDiv();
    this.costHead = createDiv();
    this.workEl = createDiv();
    this.stopBtn = createEl("button");
    this.infoEl = createDiv();
    this.limitsEl = createDiv();
    this.noteEl = createDiv();
    this.retryEl = createDiv();
    this.list = createDiv();
    this.emptyEl = createDiv();
    this.thumbsEl = createDiv();
    this.cmdEl = createDiv();
    this.input = createEl("textarea");
    this.sendBtn = createEl("button");
    this.stick = true;
    this.pinning = false;
    this.entries = /* @__PURE__ */ new Map();
    this.tools = /* @__PURE__ */ new Map();
    this.cards = /* @__PURE__ */ new Map();
    this.openAsks = /* @__PURE__ */ new Set();
    this.host = host;
    this.ready = new Promise((resolve2) => {
      this.release = resolve2;
    });
  }
  // A constant, not a field: Obsidian calls getViewType() inside ItemView's constructor, before fields are set.
  getViewType() {
    return CHAT_VIEW;
  }
  getDisplayText() {
    return "Chat";
  }
  getIcon() {
    return "messages-square";
  }
  async onOpen() {
    const root = this.contentEl;
    root.empty();
    root.addClass("lgc-chat");
    this.buildHead(root);
    this.limitsEl = root.createDiv({ cls: "lgc-limits-wrap" });
    this.noteEl = root.createDiv({ cls: "lean-gate-note", attr: { role: "status", "aria-live": "polite" } });
    this.retryEl = root.createDiv({ cls: "lgc-chat-retry" });
    this.list = root.createDiv({ cls: "lgc-chat-list", attr: { role: "log", "aria-live": "polite", "aria-label": "Conversation", tabindex: 0 } });
    this.list.addEventListener("scroll", () => {
      this.stick = this.list.scrollHeight - this.list.scrollTop - this.list.clientHeight < 48;
    });
    this.showEmpty();
    this.buildComposer(root);
    this.wireDrops(root);
    const agents = this.enabled();
    const first = agents.find((a) => a.id === this.host.defaultAgentId()) ?? agents[0];
    this.agentId = first?.id ?? "";
    this.pool = first === void 0 ? "account" : this.poolFor(first, void 0);
    this.limits = this.host.limits();
    this.offLimits = this.host.onLimits((l) => this.setLimits(l));
    this.registerInterval(window.setInterval(() => this.tick(), TICK_MS));
    this.drawLimits();
    this.drawBusy();
    this.drawMode();
    if (agents.length === 0) this.say("No chat agent is enabled. Turn one on in the lean-gate settings.", true);
    else this.warmTimer = window.setTimeout(() => this.warm(), WARM_MS);
    this.release();
  }
  async onClose() {
    this.closed = true;
    window.clearTimeout(this.warmTimer);
    this.gen++;
    this.off?.();
    this.offLimits?.();
    this.chat?.close();
    this.chat = void 0;
    this.report();
    for (const en of this.entries.values()) window.clearTimeout(en.timer);
    this.contentEl.empty();
  }
  // ---- What the plugin calls
  // Starts a session now (a new chat, or a session picked from the list). A failure is told in the pane, not thrown.
  async startWith(o) {
    await this.ready;
    window.clearTimeout(this.warmTimer);
    if (this.busy || this.sending) {
      const go = await this.host.confirm({ title: "Stop the running turn?", lines: ["The agent is still working. Opening another chat ends this turn and clears the conversation on screen."], yes: "Stop and open" });
      if (!go) return;
    }
    try {
      await this.begin(o, false);
      this.input.focus();
    } catch (error2) {
      this.say(plain2(error2), true);
    }
  }
  // The session starts as soon as the pane is open, so the model and effort pickers and the limit bars are there before the first
  // message (starting a session costs no tokens, and it reaches the session list only with the first message). A pane the plugin opens
  // for a chat of its own is told what to start within a moment (startWith) and does not start this one. Only when no window would ask
  // anything (the folder is known without asking, and the pool is Account, which needs no yes): otherwise the first message starts it.
  // With keep: the page is empty anyway, and a note "Ask about this note" set meanwhile stays for the question typed next.
  warm() {
    this.warmTimer = void 0;
    if (this.closed || this.chat !== void 0 || this.starting || this.pool !== "account") return;
    const cwd = given(this.cwd) ?? given(this.host.projectFolder(this.host.noteOpen()));
    if (cwd === void 0) return;
    this.run(() => this.begin({ cwd }, true));
  }
  // "Ask about this note" from the plugin's command and menus: the note, and the text selected in it, go with the question typed next.
  async askAbout(path, selection = "") {
    await this.ready;
    this.aim = { path, selection };
    this.say(`${selection === "" ? "This note goes" : "This note and the selected text go"} with your next question. Type it, then press Enter.`);
    this.input.focus();
  }
  // Tells the plugin when a chat is open and waiting for the owner, which is when the note timer may speak.
  report() {
    const idle = this.chat !== void 0 && !this.busy && !this.sending && !this.starting && !this.closed;
    if (idle === this.idle) return;
    this.idle = idle;
    this.host.setChatReady(idle);
  }
  // ---- The header: chat agent, pool, mode, cost, Stop; then the limits and the line that says what the next turn costs
  buildHead(root) {
    const head = root.createDiv({ cls: "lgc-chat-head" });
    this.agentSel = head.createEl("select", { cls: "dropdown", attr: { "aria-label": "Chat agent" } });
    this.agentSel.addEventListener("change", () => this.run(() => this.switchTo({ agentId: this.agentSel.value })));
    this.poolEl = head.createDiv({ cls: "lgc-chat-pools", attr: { role: "group", "aria-label": "Paid from" } });
    this.modeSel = head.createEl("select", { cls: "dropdown", attr: { "aria-label": "Mode" } });
    this.modeSel.addEventListener("change", () => this.run(() => this.setMode(this.modeSel.value)));
    this.configEl = head.createDiv({ cls: "lgc-chat-config" });
    head.createDiv({ cls: "lgc-chat-grow" });
    this.workEl = head.createSpan({ cls: "lean-gate-muted" });
    this.costHead = head.createSpan({ cls: "lean-gate-muted" });
    this.stopBtn = this.btn(head, "Stop", () => this.stop());
    this.infoEl = root.createDiv({ cls: "lean-gate-muted lgc-chat-info" });
  }
  enabled() {
    return this.host.agents().filter((a) => a.enabled);
  }
  agentFor(id) {
    const agents = this.enabled();
    const found = agents.find((a) => a.id === (id ?? this.agentId));
    if (found !== void 0) return found;
    if (id !== void 0) throw new Error(`The chat agent "${id}" is not enabled.`);
    const first = agents[0];
    if (first === void 0) throw new Error("No chat agent is enabled. Turn one on in the lean-gate settings.");
    return first;
  }
  // The pool asked for when the agent offers it, else the plan (Account) so nothing is paid by accident, else the one it offers.
  poolFor(agent, want) {
    if (want !== void 0 && agent.pools.includes(want)) return want;
    return agent.pools.includes("account") ? "account" : agent.pools[0] ?? "account";
  }
  syncHead() {
    const agents = this.enabled();
    const agent = agents.find((a) => a.id === this.agentId);
    const lock = this.busy || this.sending || this.starting;
    this.agentSel.empty();
    for (const a of agents) this.agentSel.createEl("option", { text: a.name, value: a.id });
    this.agentSel.value = this.agentId;
    this.agentSel.disabled = lock || agents.length === 0;
    const pools = agent?.pools ?? [];
    this.poolEl.empty();
    this.poolEl.toggleClass("lgc-chat-off", pools.length < 2);
    const api = pools.includes("api") ? this.host.apiAllowed(this.agentId) : { ok: true };
    for (const p of pools) {
      const b = this.poolEl.createEl("button", { text: p === "api" ? "API" : "Account", cls: "lgc-chat-pool", attr: { "aria-pressed": String(this.pool === p) } });
      if (p === "api" && !api.ok) {
        b.setAttribute("aria-disabled", "true");
        b.title = api.why ?? "API turns are not allowed right now.";
      }
      b.disabled = lock;
      b.addEventListener("click", () => this.run(() => this.pick(p)));
    }
    this.drawConfig(lock);
    this.infoEl.empty();
    const model = this.modelName();
    this.infoEl.createDiv({ text: `Next turn: ${this.pool === "api" ? "API (from credits)" : "Account (on plan)"}${model === "" ? "" : `, model ${model}`}` });
    if (this.cwd !== "") this.infoEl.createDiv({ text: `Folder: ${folderName(this.cwd)}`, attr: { title: this.cwd } });
    if (pools.includes("api") && !api.ok) this.infoEl.createDiv({ text: `API is off: ${api.why ?? "not allowed right now"}` });
  }
  drawBusy() {
    this.stopBtn.disabled = !this.busy;
    this.sendBtn.disabled = this.busy || this.sending;
    this.list.setAttribute("aria-busy", String(this.busy));
    this.workEl.setText(this.starting ? "Starting..." : this.busy ? "Working..." : "");
    this.syncHead();
    this.report();
  }
  setBusy(busy) {
    this.busy = busy;
    this.drawBusy();
  }
  drawMode() {
    this.modeSel.empty();
    this.modeSel.toggleClass("lgc-chat-off", this.modes.length < 2);
    for (const m of this.modes) this.modeSel.createEl("option", { text: m, value: m });
    this.modeSel.value = this.mode;
  }
  drawCost() {
    const usd = this.sessionId === "" ? 0 : this.host.sessionUsd(this.sessionId);
    const model = this.modelName();
    this.costHead.setText(usd > 0 ? `Session ${money(usd)} ${this.pool === "api" ? "from credits" : "on plan"}${model === "" ? "" : `, ${model}`}` : "");
  }
  // ---- The settings the agent offers (model, effort, speed, ...)
  // The model in use, in the agent's own words ('' when it offers no model setting).
  modelName() {
    const o = this.config.find((x) => x.category === "model");
    return o === void 0 ? "" : clip3(oneLine(o.values.find((v) => v.id === o.current)?.name ?? o.current), 40);
  }
  // All the settings, in the order the owner looks for them: model, effort, speed, then the rest as the agent gave them.
  orderedConfig() {
    const rank = (o) => {
      const at = CONFIG_ORDER.indexOf(o.category ?? "");
      return at < 0 ? CONFIG_ORDER.length : at;
    };
    return [...this.config].sort((a, b) => rank(a) - rank(b));
  }
  // One small dropdown for each setting, with its name in front; disabled while a turn runs. A mode setting is left to the mode
  // dropdown while that one is drawn, so the mode is never there twice.
  drawConfig(lock) {
    const fresh = createDiv();
    for (const o of this.orderedConfig()) {
      if (o.category === "mode" && this.modes.length >= 2) continue;
      const label = fresh.createEl("label", { cls: "lgc-chat-cfg" });
      label.createSpan({ cls: "lgc-chat-cfg-name", text: clip3(oneLine(o.name), 24) });
      const sel = label.createEl("select", { cls: "dropdown" });
      if (!o.values.some((v) => v.id === o.current)) sel.createEl("option", { text: clip3(oneLine(o.current), 60), value: o.current });
      for (const v of o.values) {
        sel.createEl("option", { text: clip3(oneLine(v.name), 60), value: v.id, ...v.description === void 0 ? {} : { title: clip3(oneLine(v.description), 200) } });
      }
      sel.value = o.current;
      sel.disabled = lock;
      sel.addEventListener("change", () => this.run(() => this.setConfig(o, sel.value)));
    }
    this.configEl.replaceChildren(...Array.from(fresh.childNodes));
  }
  // The owner picked a value: the agent takes it, then it is remembered for this agent (only the model, the effort and the speed:
  // prefKey). The change joins `applying`, so the next message waits for it. What the agent put in place comes in its config event.
  async setConfig(o, value) {
    const chat = this.chat;
    if (chat === void 0) return;
    const change = this.applying.then(() => chat.setConfig(o.id, value));
    this.applying = change.catch(() => void 0);
    try {
      await change;
    } catch (error2) {
      this.syncHead();
      throw error2;
    }
    const key = prefKey(o);
    if (key !== void 0) this.host.rememberConfig(this.agentId, key, this.config.find((x) => x.id === o.id)?.current ?? value);
    this.syncHead();
    this.drawCost();
    this.input.focus();
  }
  // A new session starts with what the owner chose before for this agent (model, effort, speed), as far as the agent offers it: a value
  // it does not offer, or will not take, is skipped without a word and the session goes on with its own. One at a time, in order, and
  // the list walked again after each change (nextPreferred), because a new model can bring settings and values it did not have. The
  // first message waits for this (deliver).
  async applyPreferred(chat) {
    const wanted = this.host.preferredConfig(this.agentId);
    const done = /* @__PURE__ */ new Set();
    for (; ; ) {
      if (this.chat !== chat || this.busy) return;
      const next = nextPreferred(this.orderedConfig(), done, wanted);
      if (next === void 0) return;
      try {
        await chat.setConfig(next.id, next.value);
        this.syncHead();
      } catch {
      }
    }
  }
  // Limits come from the host (the last ones it kept, then each fresh report) and from this chat's own events. A report with no bar in
  // it leaves the last one as it was.
  setLimits(l) {
    if (l.fiveHour === void 0 && l.sevenDay === void 0) return;
    if (this.limits !== void 0 && l.at < this.limits.at) return;
    this.limits = l;
    this.drawLimits();
  }
  // An Account chat shows the bars of the agent that reported them (they are the plan's limits, so a chat of an agent that reports none
  // has no bars), and says when they were read once that is over ten minutes ago. An API chat shows what the key has cost today instead.
  // The bars use the same markup as the sessions pane, so one set of rules in styles.css serves both.
  drawLimits() {
    const fresh = createDiv();
    this.counts = [];
    this.asOfEl = void 0;
    const l = this.limits;
    if (this.pool === "api") {
      fresh.createDiv({ cls: "lean-gate-muted", text: `Spent with the API key today: ${money(this.host.todayUsd(this.agentId, "api"))}.` });
    } else if (l !== void 0 && (l.agent === void 0 || l.agent === this.agentId)) {
      const box = fresh.createDiv({ cls: "lgc-limits" });
      this.bar(box, "5-hour", l.fiveHour);
      this.bar(box, "7-day", l.sevenDay);
      this.asOfEl = fresh.createDiv({ cls: "lean-gate-muted lgc-limits-asof", text: asOf(l.at, Date.now()) });
    }
    this.limitsEl.replaceChildren(...Array.from(fresh.childNodes));
  }
  bar(box, label, limit) {
    if (limit === void 0) return;
    const used = Number.isFinite(limit.used) ? Math.min(1, Math.max(0, limit.used)) : 0;
    const pct = Math.round(used * 100);
    const row2 = box.createDiv({ cls: "lgc-limit" });
    const head = row2.createDiv({ cls: "lgc-limit-head" });
    head.createSpan({ text: label });
    head.createSpan({ cls: "lgc-limit-pct", text: `${pct}%` });
    const track = row2.createDiv({ cls: "lgc-limit-bar" });
    const fill = track.createDiv({
      cls: used >= 0.95 ? "lgc-limit-fill is-full" : used >= 0.8 ? "lgc-limit-fill is-warn" : "lgc-limit-fill",
      attr: { role: "progressbar", "aria-label": `${label} limit used`, "aria-valuenow": pct, "aria-valuemin": 0, "aria-valuemax": 100 }
    });
    fill.style.width = `${pct}%`;
    const text = until(limit.resetsAt, Date.now());
    if (text === "") return;
    this.counts.push({ el: row2.createDiv({ cls: "lgc-limit-reset", text }), resetsAt: limit.resetsAt });
  }
  tick() {
    const now = Date.now();
    for (const c of this.counts) c.el.setText(until(c.resetsAt, now));
    if (this.asOfEl !== void 0 && this.limits !== void 0) this.asOfEl.setText(asOf(this.limits.at, now));
  }
  // ---- Starting, switching and ending a session
  // A session with the chat agent and pool asked for. The old one stays until the new one is up; a failure leaves it alone.
  // keep: the conversation on screen goes on (a switch), else the page starts empty (a new chat, or one picked from the list).
  // The start in progress is kept in `starts`, which a message typed meanwhile waits for.
  begin(o, keep) {
    const work = this.startSession(o, keep);
    this.starts = work.then(
      () => true,
      () => false
    );
    return work;
  }
  // Not named open: Obsidian calls a view's open(containerEl) to attach it and run onOpen, so a method of that name here replaces it.
  async startSession(o, keep) {
    const agent = this.agentFor(o.agentId);
    const pool = this.poolFor(agent, keep ? o.pool ?? this.pool : o.pool);
    const gen = ++this.gen;
    this.starting = true;
    this.drawBusy();
    try {
      const cwd = given(o.cwd) ?? given(this.cwd) ?? given(this.host.projectFolder(this.host.noteOpen())) ?? given(await this.host.pickFolder());
      if (cwd === void 0) throw new Error("Pick a folder for the chat to work in.");
      const chat = await this.host.start({ agentId: agent.id, pool, cwd, resume: o.resume });
      if (gen !== this.gen) {
        chat.close();
        return;
      }
      this.install(chat, agent, pool, cwd, keep, o.resume !== void 0);
    } catch (error2) {
      if (gen === this.gen && this.chat === void 0) this.failed(o, keep, error2);
      throw error2;
    } finally {
      if (gen === this.gen) {
        this.starting = false;
        this.drawBusy();
      }
    }
  }
  failed(o, keep, error2) {
    this.again = { o, keep };
    this.say(plain2(error2), true);
    this.retryEl.empty();
    this.btn(this.retryEl, "Retry", () => this.retry());
  }
  // The same start again. The button goes while it tries, and comes back with the reason if it fails again.
  async retry() {
    const again = this.again;
    this.retryEl.empty();
    await this.begin(again?.o ?? {}, again?.keep ?? true);
    this.input.focus();
  }
  install(chat, agent, pool, cwd, keep, resumed) {
    const had = this.turns.length > 0;
    this.off?.();
    this.chat?.close();
    this.closeAsks("Cancelled.");
    this.chat = chat;
    this.agentId = agent.id;
    this.pool = pool;
    this.cwd = cwd;
    this.sessionId = chat.sessionId;
    this.resumed = resumed;
    this.priced = false;
    this.saved = void 0;
    this.again = void 0;
    this.retryEl.empty();
    if (!keep) this.aim = void 0;
    this.mode = "";
    this.modes = [];
    this.config = [];
    this.commands = [];
    this.lastId = "";
    for (const en of this.entries.values()) window.clearTimeout(en.timer);
    this.entries.clear();
    this.tools.clear();
    this.cards.clear();
    this.turnEl = void 0;
    this.costRow = void 0;
    if (keep) {
      this.handoff = had ? this.host.handoff(this.turns) : void 0;
      if (had) {
        this.note(`New session with ${agent.name} (${pool === "api" ? "API" : "Account"}). The conversation so far goes along as a short summary with your next message.`);
      }
    } else {
      this.list.empty();
      this.showEmpty();
      this.turns = [];
      this.handoff = void 0;
      this.pending = void 0;
      this.refused = void 0;
      this.last = void 0;
    }
    this.busy = false;
    this.say("");
    this.off = chat.on((e) => {
      if (chat === this.chat) this.handle(e);
    });
    this.applying = resumed ? Promise.resolve() : this.applyPreferred(chat).catch(() => void 0);
    if (pool === "account" && chat.caps.quota) void chat.refreshQuota().catch(() => void 0);
    this.drawBusy();
    this.drawMode();
    this.drawCost();
    this.drawLimits();
    this.suggest();
  }
  // The header's agent or pool changed: a new session, and the conversation so far goes along as a summary.
  async switchTo(o) {
    if (this.busy || this.sending) {
      this.say("Wait for the answer, or press Stop, before switching.");
      this.syncHead();
      return;
    }
    try {
      await this.begin(o, true);
      this.input.focus();
    } finally {
      this.syncHead();
    }
  }
  async pick(p) {
    if (p === this.pool) return;
    if (p === "api") {
      const a = this.host.apiAllowed(this.agentId);
      if (!a.ok) {
        this.say(a.why ?? "API turns are not allowed right now.", true);
        return;
      }
    }
    await this.switchTo({ pool: p });
  }
  // The chat for a message: the one being started is waited for, and a start that failed is tried again as it was asked.
  // A start that was under way and failed (a switch to another agent or pool) stops the message: it never falls back on the chat that
  // was there, which runs on the agent or pool the owner just left. The typed text stays in the box and the reason on the status line.
  async ensure() {
    const waiting = this.starting;
    if (!await this.starts && waiting) return void 0;
    if (this.chat === void 0) await this.begin(this.again?.o ?? {}, this.again?.keep ?? true);
    return this.chat;
  }
  async setMode(mode) {
    if (this.chat === void 0) return;
    try {
      await this.chat.setMode(mode);
    } catch (error2) {
      this.drawMode();
      throw error2;
    }
  }
  async stop() {
    if (this.chat === void 0 || !this.busy) return;
    await this.chat.stop();
    this.input.focus();
  }
  // ---- What the agent says
  handle(e) {
    switch (e.kind) {
      case "busy":
        this.turnState(e.busy);
        break;
      case "started":
        this.sessionId = e.sessionId;
        this.drawCost();
        break;
      case "text":
        this.text(e);
        break;
      case "tool":
        this.tool(e);
        break;
      case "child":
        this.child(e);
        break;
      case "ask":
        this.askBox(e);
        break;
      case "commands":
        this.commands = e.commands;
        this.suggest();
        break;
      case "mode":
        this.mode = e.mode;
        this.modes = e.modes;
        this.drawMode();
        this.syncHead();
        break;
      case "config":
        this.config = e.options;
        this.syncHead();
        this.drawCost();
        break;
      case "limits":
        if (this.pool === "account") this.setLimits({ ...e.limits, agent: this.agentId });
        break;
      case "cost":
        this.cost(e);
        break;
      case "done":
        this.finish(e.stop);
        break;
      case "limit-hit":
        this.limitHit(e.message);
        break;
      case "error":
        this.ended();
        this.note(e.message, true);
        break;
      case "exit":
        this.exited(e);
        break;
    }
  }
  // The engine says when a turn begins and ends. A turn the pane did not send (the plugin's note context) gets its own block, and Stop
  // works for it at once. Text that comes with no turn running is drawn and never locks the composer.
  turnState(busy) {
    if (busy) {
      this.begun++;
      if (!this.sending) this.turnEl = void 0;
      this.changed = false;
    }
    this.setBusy(busy);
  }
  newTurn() {
    this.emptyEl.remove();
    this.costRow = void 0;
    this.turnEl = this.list.createDiv({ cls: "lgc-chat-turn" });
    return this.turnEl;
  }
  turnBox() {
    return this.turnEl ?? this.newTurn();
  }
  text(e) {
    if (e.role === "user" && e.child === void 0) {
      this.userText(e);
      return;
    }
    let en = this.entries.get(e.id);
    if (en === void 0) {
      en = this.entry(e);
      this.entries.set(e.id, en);
    }
    en.raw += e.text;
    if (en.md) this.schedule(en);
    else en.el.setText(en.raw);
    if (e.child !== void 0) this.card(e.child).last.setText(clip3(oneLine(en.raw.trimEnd().split("\n").at(-1) ?? ""), 100));
    else if (e.role === "agent") {
      const fresh = e.id !== this.lastId;
      this.lastId = e.id;
      this.remember(e.text, fresh);
      this.answer += (fresh && this.answer !== "" ? "\n\n" : "") + e.text;
    }
    this.pin();
  }
  entry(e) {
    const md = e.child === void 0 && e.role === "agent";
    let el;
    if (e.child !== void 0) el = this.card(e.child).steps.createDiv({ cls: e.role === "thought" ? "lgc-chat-step is-thought" : "lgc-chat-step" });
    else if (e.role === "thought") {
      const d = this.turnBox().createEl("details", { cls: "lgc-chat-thought" });
      d.createEl("summary", { text: "Thinking" });
      el = d.createDiv({ cls: "lgc-chat-step is-thought" });
    } else el = this.turnBox().createDiv({ cls: "lgc-chat-agent markdown-rendered" });
    return { el, raw: "", md, timer: void 0, upTo: 0, tail: [] };
  }
  // The owner's own message is drawn when it is sent; this is only what a resumed session replays.
  userText(e) {
    let en = this.entries.get(e.id);
    if (en === void 0) {
      en = { el: this.newTurn().createDiv({ cls: "lgc-chat-user" }), raw: "", md: false, timer: void 0, upTo: 0, tail: [] };
      this.entries.set(e.id, en);
      this.turns.push({ role: "user", text: "" });
    }
    en.raw += e.text;
    en.el.setText(en.raw);
    const last = this.turns.at(-1);
    if (last !== void 0) last.text += e.text;
    this.lastId = "";
    this.pin();
  }
  remember(text, fresh) {
    const last = this.turns.at(-1);
    if (last?.role === "agent") last.text += (fresh ? "\n\n" : "") + text;
    else this.turns.push({ role: "agent", text });
  }
  // Markdown is drawn at most every PAINT_MS while text streams in, into a page that is not shown yet, then swapped in.
  schedule(en) {
    if (en.timer !== void 0) return;
    en.timer = window.setTimeout(() => {
      en.timer = void 0;
      this.paint(en);
    }, PAINT_MS);
  }
  // Blocks that are finished are parsed and drawn once; only the block still growing is parsed and drawn again.
  paint(en) {
    if (this.closed) return;
    for (const n of en.tail) n.remove();
    const cut = finishedUpTo(en.raw, en.upTo);
    if (cut > en.upTo) {
      const done = createDiv();
      this.drawBlocks(done, parseMd(en.raw.slice(en.upTo, cut)));
      en.el.append(...Array.from(done.childNodes));
      en.upTo = cut;
    }
    const tail = createDiv();
    this.drawBlocks(tail, parseMd(en.raw.slice(en.upTo)));
    en.tail = Array.from(tail.childNodes);
    en.el.append(...en.tail);
    this.pin();
  }
  // The tree of parseMd, drawn with elements and text nodes only.
  drawBlocks(parent, blocks) {
    for (const b of blocks) {
      switch (b.t) {
        case "p":
          this.drawInline(parent.createEl("p"), b.c);
          break;
        case "h":
          this.drawInline(parent.createEl(HEADINGS[Math.min(6, Math.max(1, b.level)) - 1] ?? "h6"), b.c);
          break;
        case "code": {
          const pre = parent.createEl("pre", { cls: "lgc-md-code" });
          if (b.lang !== "") pre.createDiv({ cls: "lgc-md-lang", text: b.lang });
          pre.createEl("code", { text: b.s });
          break;
        }
        case "list": {
          const list3 = parent.createEl(b.ordered ? "ol" : "ul");
          for (const item of b.items) this.drawInline(list3.createEl("li"), item);
          break;
        }
        case "quote":
          this.drawBlocks(parent.createEl("blockquote"), b.c);
          break;
        case "table": {
          const box = parent.createDiv({ cls: "lgc-md-table" });
          for (const row2 of b.rows) box.createDiv({ text: row2.join("  |  ") });
          break;
        }
        case "hr":
          parent.createEl("hr");
          break;
      }
    }
  }
  drawInline(parent, items) {
    for (const x of items) {
      switch (x.t) {
        case "text":
          parent.appendText(x.s);
          break;
        case "code":
          parent.createEl("code", { text: x.s });
          break;
        case "br":
          parent.createEl("br");
          break;
        case "strong":
        case "em":
          this.drawInline(parent.createEl(x.t), x.c);
          break;
        case "link":
          this.link(parent, x.text, x.url);
          break;
      }
    }
  }
  // A link is its words and its address. Only an http(s) address can be opened, by a click, after the owner confirmed its host.
  link(parent, text, url2) {
    const safe = safeUrl(url2);
    if (safe === void 0) {
      parent.appendText(url2 === "" || url2 === text ? text : `${text} (${url2})`);
      return;
    }
    const b = parent.createEl("button", { cls: "lgc-md-link", text: text === "" ? safe.host : text, attr: { title: `Open ${safe.href}` } });
    b.addEventListener("click", () => this.run(() => this.host.openLink(safe.href)));
    if (text !== url2) parent.createSpan({ cls: "lean-gate-muted", text: ` (${url2})` });
  }
  flushAll() {
    for (const en of this.entries.values()) {
      if (en.timer === void 0) continue;
      window.clearTimeout(en.timer);
      en.timer = void 0;
      this.paint(en);
    }
  }
  tool(e) {
    const key = `${e.child ?? ""}|${e.id}`;
    let row2 = this.tools.get(key);
    if (row2 === void 0) {
      const wrap = (e.child === void 0 ? this.turnBox() : this.card(e.child).steps).createDiv({ cls: "lgc-chat-tool" });
      const box = wrap.createEl("details");
      const sum = box.createEl("summary");
      row2 = {
        id: e.id,
        status: sum.createSpan({ cls: "lgc-chat-status" }),
        title: sum.createSpan({ cls: "lgc-chat-tool-title" }),
        detail: box.createEl("pre", { cls: "lgc-chat-detail" }),
        kids: wrap.createDiv({ cls: "lgc-chat-kids" })
      };
      this.tools.set(key, row2);
    }
    const s = statusOf(e.status);
    row2.status.setText(s.word);
    row2.status.className = `lgc-chat-status ${s.cls}`;
    row2.title.setText(clip3(oneLine(e.title), 200));
    if (e.detail !== void 0) row2.detail.setText(clip3(e.detail, MAX_DETAIL2));
    if (mayChange(e.toolKind)) this.changed = true;
    if (e.child !== void 0) this.card(e.child).last.setText(clip3(oneLine(e.title), 100));
    this.pin();
  }
  // A subagent's card. Its steps are the events that carry its id; it sits under the tool call that started it.
  card(id) {
    const had = this.cards.get(id);
    if (had !== void 0) return had;
    const el = this.turnBox().createDiv({ cls: "lgc-chat-child" });
    const head = el.createDiv({ cls: "lgc-chat-child-head" });
    const c = {
      el,
      name: head.createSpan({ cls: "lgc-chat-child-name", text: "Subagent" }),
      state: head.createSpan({ cls: "lgc-chat-status" }),
      last: el.createDiv({ cls: "lean-gate-muted lgc-chat-child-last" }),
      steps: createDiv({ cls: "lgc-chat-steps" })
    };
    const box = el.createEl("details");
    box.createEl("summary", { text: "Steps" });
    box.appendChild(c.steps);
    this.cards.set(id, c);
    return c;
  }
  child(e) {
    const c = this.card(e.id);
    c.name.setText(clip3(oneLine(e.name), 80));
    const s = statusOf(e.state);
    c.state.setText(s.word);
    c.state.className = `lgc-chat-status ${s.cls}`;
    const parent = e.parentTool === void 0 ? void 0 : Array.from(this.tools.values()).find((t) => t.id === e.parentTool);
    if (parent !== void 0) parent.kids.appendChild(c.el);
    this.pin();
  }
  // The agent asks (a permission): its own options are the buttons. Focus is not taken: the owner may be typing.
  askBox(e) {
    const chat = this.chat;
    if (chat === void 0) return;
    const box = this.turnBox().createDiv({ cls: "lgc-chat-ask", attr: { role: "group", "aria-label": "The agent asks" } });
    box.createDiv({ cls: "lgc-chat-ask-title", text: e.title });
    const actions = box.createDiv({ cls: "lean-gate-actions" });
    const settle2 = (said) => {
      this.openAsks.delete(settle2);
      actions.remove();
      box.createDiv({ cls: "lean-gate-muted", text: said });
    };
    this.openAsks.add(settle2);
    for (const o of e.options) {
      const b = actions.createEl("button", { text: o.name });
      if (o.kind.startsWith("reject")) b.addClass("mod-warning");
      else if (o.kind === "allow_once") b.addClass("mod-cta");
      b.addEventListener("click", () => {
        settle2(`You chose: ${o.name}`);
        chat.answer(e.id, o.id);
        this.input.focus();
      });
    }
    const no = actions.createEl("button", { text: "Cancel" });
    no.addEventListener("click", () => {
      settle2("Cancelled.");
      chat.answer(e.id, void 0);
      this.input.focus();
    });
    this.pin();
  }
  closeAsks(said) {
    for (const settle2 of Array.from(this.openAsks)) settle2(said);
  }
  cost(e) {
    const line2 = costLine(this.pool, e, this.resumed && !this.priced && this.agentId !== "claude-code");
    if (e.turnUsd !== void 0) this.priced = true;
    if (line2 !== "") {
      const model = this.modelName();
      this.costRow ?? (this.costRow = this.turnBox().createDiv({ cls: "lean-gate-muted lgc-chat-cost" }));
      this.costRow.setText(model === "" ? line2 : `${line2}, ${model}`);
    }
    this.drawCost();
    if (this.pool === "api") this.drawLimits();
    this.pin();
  }
  // Every way a turn ends: what is still being drawn is finished, open questions are withdrawn, and the next cost line is a new one.
  ended() {
    this.flushAll();
    this.closeAsks("Cancelled.");
    this.costRow = void 0;
    this.setBusy(false);
  }
  finish(stop) {
    this.ended();
    const words2 = stopWords(stop);
    if (words2 !== "") this.note(words2);
    const p = this.pending;
    if (p !== void 0 && cacheable({ stop, answer: this.answer, askedMtime: p.mtime, nowMtime: this.host.noteMtime(p.path), changed: this.changed })) {
      this.host.saveAnswer(p.key, p.path, p.mtime, p.agent, this.answer.trim());
    }
    this.pending = void 0;
    if (this.saved !== void 0) {
      this.saved.lastActivity = Date.now();
      this.host.saveSession({ ...this.saved });
    }
  }
  // The turn was refused for an account limit: nothing is lost. The owner picks where to go on, and the refused message is sent there.
  limitHit(message) {
    this.ended();
    this.pending = void 0;
    this.turns.splice(this.turnStart);
    this.refused = this.last;
    const box = this.turnBox().createDiv({ cls: "lgc-chat-limit-hit", attr: { role: "alert" } });
    box.createDiv({ text: message });
    const options = this.host.fallbacks(this.agentId, this.pool);
    if (options.length === 0) {
      box.createDiv({ cls: "lean-gate-muted", text: "No other chat agent or pool is free right now. Try again after the limit resets." });
      this.pin();
      return;
    }
    box.createDiv({ cls: "lean-gate-muted", text: "Continue with:" });
    const actions = box.createDiv({ cls: "lean-gate-actions" });
    const all = [];
    for (const f of options) {
      all.push(
        this.btn(actions, `${f.label} (today ${money(f.todayUsd)})`, async () => {
          for (const b of all) b.disabled = true;
          try {
            await this.continueWith(f);
            actions.remove();
            box.createDiv({ cls: "lean-gate-muted", text: `Went on with ${f.label}.` });
          } catch (error2) {
            for (const b of all) b.disabled = false;
            throw error2;
          }
        })
      );
    }
    this.pin();
  }
  // The same agent resumes its session (the other pool pays); another agent gets a summary. Either way the refused message goes again.
  async continueWith(f) {
    const refused = this.refused;
    const same = f.agentId === this.agentId && this.chat?.caps.load === true;
    await this.begin(same ? { agentId: f.agentId, pool: f.pool, resume: this.sessionId } : { agentId: f.agentId, pool: f.pool }, !same);
    this.refused = void 0;
    if (refused !== void 0) await this.deliver(refused, { composer: false, echo: same });
  }
  exited(e) {
    const chat = this.chat;
    this.off?.();
    this.off = void 0;
    this.chat = void 0;
    chat?.close();
    this.ended();
    const why = e.code === null ? "it was stopped" : `exit code ${e.code}`;
    this.note(`The chat agent stopped (${why}). Send a message to start a new session; the conversation goes along as a short summary.`, true);
    const tail = e.stderr.trim();
    if (tail !== "") {
      const d = this.list.createEl("details", { cls: "lgc-chat-system" });
      d.createEl("summary", { text: "What it printed" });
      d.createEl("pre", { cls: "lgc-chat-detail", text: clip3(tail, 1500) });
    }
  }
  // ---- Sending
  // True once the prompt was handed to the agent (its turn began), whatever happens to the turn after; false when it never went.
  async deliver(m, o) {
    if (this.busy || this.sending) {
      this.say(BUSY_WORDS);
      return false;
    }
    let handed = false;
    this.sending = true;
    this.drawBusy();
    let held;
    let pushed = false;
    const draft = this.input.value;
    try {
      const chat = await this.ensure();
      if (chat === void 0) return false;
      await Promise.race([this.applying, new Promise((done) => window.setTimeout(done, APPLY_MS))]);
      const api = this.pool === "api" ? this.host.apiAllowed(this.agentId) : { ok: true, why: void 0 };
      if (!api.ok) throw new Error(api.why ?? "API turns are not allowed right now.");
      if (m.images.length > 0 && !chat.caps.images) throw new Error(`${this.agentName()} does not take images. Remove them and send again.`);
      held = this.handoff;
      const prompt = held === void 0 ? m.text : `${held}

${m.text}`;
      this.handoff = void 0;
      this.last = m;
      this.answer = "";
      this.pending = sentEntry({ cache: m.cache, earlierTurns: this.turns.length, summary: held !== void 0, resumed: this.resumed, agentId: this.agentId });
      this.turnStart = this.turns.length;
      this.turns.push({ role: "user", text: m.shown });
      pushed = true;
      if (o.composer) {
        this.input.value = "";
        this.images = [];
        this.drawThumbs();
        this.suggest();
      }
      if (o.echo) this.userBubble(m);
      this.save(chat, m);
      if (m.note !== void 0 && this.aim?.path === m.note) this.aim = void 0;
      this.say("");
      this.input.focus();
      const begun = this.begun;
      const sending = chat.send(prompt, m.images.length > 0 ? m.images : void 0);
      handed = this.begun > begun;
      await sending;
    } catch (error2) {
      if (held !== void 0 && this.handoff === void 0) this.handoff = held;
      if (pushed) this.turns.splice(this.turnStart);
      if (o.composer && this.input.value === "") {
        this.input.value = draft;
        this.images = m.images;
        this.drawThumbs();
      }
      this.say(plain2(error2), true);
    } finally {
      this.sending = false;
      this.drawBusy();
    }
    return handed;
  }
  // A new session is saved with its title at the first message; every turn that ends moves its last activity. A session picked from
  // the list keeps the title it has.
  save(chat, m) {
    if (this.saved !== void 0 || this.resumed) return;
    const now = Date.now();
    this.saved = { id: chat.sessionId, agent: this.agentId, title: sessionTitle(new Date(now), m.shown), cwd: this.cwd, created: now, lastActivity: now };
    this.host.saveSession({ ...this.saved });
  }
  userBubble(m) {
    const bubble = this.newTurn().createDiv({ cls: "lgc-chat-user" });
    bubble.createDiv({ text: m.shown });
    if (m.note !== void 0) bubble.createDiv({ cls: "lean-gate-muted", text: `About note: ${m.note}` });
    if (m.images.length > 0) {
      const row2 = bubble.createDiv({ cls: "lgc-chat-thumbs" });
      m.images.forEach((a, i) => row2.createEl("img", { cls: "lgc-chat-thumb", attr: { src: dataUrl(a), alt: `Attached image ${i + 1}` } }));
    }
    this.pin(true);
  }
  agentName() {
    return this.enabled().find((a) => a.id === this.agentId)?.name ?? "This chat agent";
  }
  async submit() {
    if (this.aim !== void 0) {
      await this.askNote();
      return;
    }
    const typed = this.input.value.trim();
    if (typed === "" && this.images.length === 0) return;
    const text = typed === "" ? "See the attached image." : typed;
    await this.deliver({ text, shown: text, images: this.images.slice() }, { composer: true, echo: true });
  }
  // "Ask about this note": the open note's path and the selection, with the question typed. An answer already kept is shown first.
  async askNote() {
    if (this.busy || this.sending || this.starting) {
      this.say(this.starting ? STARTING_WORDS : BUSY_WORDS);
      return;
    }
    const aim = this.aim;
    const path = aim?.path ?? this.host.noteOpen();
    if (path === void 0) {
      this.say("Open a note first, then ask about it.");
      return;
    }
    const question = this.input.value.trim();
    if (question === "") {
      this.say("Type your question first, then press Ask about this note.");
      this.input.focus();
      return;
    }
    let sel = aim === void 0 ? this.selection(path) : aim.selection;
    if (sel.length > MAX_SELECTION) {
      sel = sel.slice(0, MAX_SELECTION);
      this.say(`Only the first ${num2(MAX_SELECTION)} characters of the selection are sent.`);
    }
    const quoted = sel === "" ? [] : ["Selected text:", ...sel.split("\n").map((l) => `> ${l}`)];
    const msg = { text: [`Open note: ${this.absolute(path)}`, ...quoted, "", question].join("\n"), shown: question, images: this.images.slice(), note: path };
    this.host.noteAsked(path);
    const mtime = this.host.noteMtime(path);
    const first = this.turns.length === 0 && this.handoff === void 0 && !this.resumed;
    if (first && msg.images.length === 0 && mtime !== void 0) {
      msg.cache = { key: sel === "" ? question : `${question}
[selected text]
${sel}`, path, mtime };
      const hit = this.host.cachedAnswer(msg.cache.key, path, mtime, this.agentId);
      if (hit !== void 0) {
        this.cached(msg, hit);
        return;
      }
    }
    await this.deliver(msg, { composer: true, echo: true });
  }
  // A file of the vault as a path on disk.
  absolute(path) {
    const adapter = this.app.vault.adapter;
    return adapter instanceof import_obsidian.FileSystemAdapter ? adapter.getFullPath(path) : path;
  }
  // The selection in an open editor of that note, if any (the chat itself has the focus, so the active view is no help).
  selection(path) {
    let found = "";
    this.app.workspace.iterateAllLeaves((leaf) => {
      const v = leaf.view;
      if (found === "" && v instanceof import_obsidian.MarkdownView && v.file?.path === path && v.getMode() === "source") found = v.editor.getSelection();
    });
    return found;
  }
  cached(m, answer) {
    if (m.note !== void 0 && this.aim?.path === m.note) this.aim = void 0;
    this.userBubble(m);
    this.turns.push({ role: "user", text: m.shown }, { role: "agent", text: answer });
    const context = cachedHandoff(m.text, answer);
    this.handoff = context;
    const box = this.turnBox().createDiv({ cls: "lgc-chat-cached" });
    const head = box.createDiv({ cls: "lgc-chat-cached-head" });
    head.createSpan({ cls: "lgc-chat-tag", text: "cached answer" });
    this.btn(head, "Ask again", async () => {
      const pair = this.turns.slice(-2);
      const drop = this.handoff === context && !this.busy && !this.sending && !this.starting;
      if (drop) {
        this.handoff = void 0;
        this.turns.splice(-2, 2);
      }
      const went = await this.deliver(m, { composer: false, echo: true });
      if (drop && !went && box.isConnected) {
        this.turns.push(...pair);
        this.handoff ?? (this.handoff = context);
      }
    });
    const body = box.createDiv({ cls: "lgc-chat-agent markdown-rendered" });
    this.paint({ el: body, raw: answer, md: true, timer: void 0, upTo: 0, tail: [] });
    this.input.value = "";
    this.suggest();
    this.input.focus();
  }
  // ---- The input: text, slash commands, pictures
  buildComposer(root) {
    const box = root.createDiv({ cls: "lgc-chat-compose" });
    this.thumbsEl = box.createDiv({ cls: "lgc-chat-thumbs" });
    this.cmdEl = box.createDiv({ cls: "lgc-chat-cmds", attr: { role: "group", "aria-label": "Command suggestions" } });
    this.cmdEl.addEventListener("keydown", (e) => this.cmdKey(e));
    this.input = box.createEl("textarea", {
      cls: "lgc-chat-input",
      placeholder: "Message. Enter sends, Shift+Enter adds a line.",
      attr: { rows: 3, "aria-label": "Message" }
    });
    this.input.addEventListener("keydown", (e) => this.key(e));
    this.input.addEventListener("input", () => this.suggest());
    this.input.addEventListener("paste", (e) => {
      const files = Array.from(e.clipboardData?.files ?? []).filter((f) => f.type.startsWith("image/"));
      if (files.length === 0) return;
      e.preventDefault();
      this.run(() => this.attach(files));
    });
    const actions = box.createDiv({ cls: "lean-gate-actions" });
    this.sendBtn = this.btn(actions, "Send", () => this.submit(), "mod-cta");
    this.btn(actions, "Ask about this note", () => this.askNote());
  }
  key(e) {
    if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
      e.preventDefault();
      this.run(() => this.submit());
      return;
    }
    const first = this.cmdEl.firstElementChild;
    if ((e.key === "ArrowDown" || e.key === "ArrowUp") && first instanceof HTMLElement) {
      e.preventDefault();
      first.focus();
    }
  }
  // Arrows move through the suggestions, Escape goes back to the input; Enter and Space press the focused one (they are buttons).
  cmdKey(e) {
    const now = document.activeElement;
    if (e.key === "Escape") {
      e.preventDefault();
      this.input.focus();
    } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const next = e.key === "ArrowDown" ? now?.nextElementSibling : now?.previousElementSibling;
      if (next instanceof HTMLElement) next.focus();
      else if (e.key === "ArrowUp") this.input.focus();
    }
  }
  // Slash commands the agent offers, while the first word is being typed.
  suggest() {
    this.cmdEl.empty();
    const typing = /^\/(\S*)$/.exec(this.input.value);
    if (typing === null) return;
    const word = (typing[1] ?? "").toLowerCase();
    for (const c of this.commands.filter((x) => x.name.toLowerCase().startsWith(word)).slice(0, 8)) {
      const b = this.cmdEl.createEl("button", { cls: "lgc-chat-cmd" });
      b.createSpan({ cls: "lgc-chat-cmd-name", text: `/${c.name}` });
      b.createSpan({ cls: "lean-gate-muted", text: [c.hint, c.description].filter(Boolean).join(" ") });
      b.addEventListener("click", () => {
        this.input.value = `/${c.name} `;
        this.suggest();
        this.input.focus();
      });
    }
  }
  async attach(files) {
    const chat = await this.ensure();
    if (chat === void 0) return;
    if (!chat.caps.images) {
      this.say(`${this.agentName()} does not take images.`);
      return;
    }
    try {
      for (const f of files) {
        if (this.images.length >= MAX_IMAGES2) {
          this.say(`At most ${MAX_IMAGES2} images go with one message.`);
          break;
        }
        this.images.push(await shrink(f));
      }
    } finally {
      this.drawThumbs();
    }
  }
  drawThumbs() {
    this.thumbsEl.empty();
    this.images.forEach((a, i) => {
      const box = this.thumbsEl.createDiv({ cls: "lgc-chat-thumb-box" });
      box.createEl("img", { cls: "lgc-chat-thumb", attr: { src: dataUrl(a), alt: `Attached image ${i + 1}` } });
      const x = box.createEl("button", { cls: "lgc-chat-thumb-x", attr: { "aria-label": `Remove image ${i + 1}` } });
      (0, import_obsidian.setIcon)(x, "x");
      x.addEventListener("click", () => {
        this.images.splice(i, 1);
        this.drawThumbs();
        this.input.focus();
      });
    });
  }
  // Pictures from outside Obsidian are attached; a file dragged from Obsidian's file list goes in as its path only.
  wireDrops(root) {
    const wants = (e) => (e.dataTransfer?.types.includes("Files") ?? false) || this.dragged().length > 0;
    root.addEventListener("dragover", (e) => {
      if (!wants(e)) return;
      e.preventDefault();
      e.stopPropagation();
      root.addClass("is-drop");
    });
    root.addEventListener("dragleave", (e) => {
      if (!(e.relatedTarget instanceof Node) || !root.contains(e.relatedTarget)) root.removeClass("is-drop");
    });
    root.addEventListener("drop", (e) => {
      root.removeClass("is-drop");
      const outside = Array.from(e.dataTransfer?.files ?? []);
      const pictures = outside.filter((f) => f.type.startsWith("image/"));
      const vault = this.dragged();
      if (pictures.length === 0 && vault.length === 0 && outside.length === 0) return;
      e.preventDefault();
      e.stopPropagation();
      if (pictures.length > 0) this.run(() => this.attach(pictures));
      else if (vault.length > 0) this.insert(vault.map((f) => this.absolute(f.path)).join("\n"));
      else this.say("Only pictures can be attached. Drag a note from the file list to send its path.");
    });
  }
  // What is being dragged from Obsidian's file list is kept inside the app and is not in the typings, so it is read with care.
  dragged() {
    const held = this.app.dragManager?.draggable;
    if (typeof held !== "object" || held === null) return [];
    const { type, file, files } = held;
    const list3 = type === "file" ? [file] : type === "files" && Array.isArray(files) ? files : [];
    return list3.filter((f) => f instanceof import_obsidian.TFile);
  }
  insert(text) {
    this.input.setRangeText(text, this.input.selectionStart, this.input.selectionEnd, "end");
    this.input.focus();
    this.suggest();
  }
  // ---- Small helpers
  // A button that starts async work: a failure is shown on the status line, never lost.
  btn(parent, label, click, cls) {
    const b = parent.createEl("button", { text: label });
    if (cls !== void 0) b.addClass(cls);
    b.addEventListener("click", () => this.run(click));
    return b;
  }
  run(work) {
    void (async () => {
      try {
        await work();
      } catch (error2) {
        this.say(plain2(error2), true);
      }
    })();
  }
  // The line under the header: read out when it changes; an error is red and also says so in words.
  say(text, bad = false) {
    this.noteEl.setText(text);
    this.noteEl.toggleClass("is-error", bad);
  }
  // A line in the conversation itself (a new session, a stop, an error), which stays.
  note(text, bad = false) {
    this.list.createDiv({ cls: bad ? "lean-gate-muted lgc-chat-system is-error" : "lean-gate-muted lgc-chat-system", text });
    this.pin();
  }
  showEmpty() {
    this.emptyEl = this.list.createDiv({ cls: "lean-gate-muted lgc-chat-empty", text: "Ask anything." });
  }
  // Follows the newest text, unless the owner has scrolled up to read.
  pin(force = false) {
    if (force) this.stick = true;
    if (this.pinning) return;
    this.pinning = true;
    window.requestAnimationFrame(() => {
      this.pinning = false;
      if (this.stick) this.list.scrollTop = this.list.scrollHeight;
    });
  }
};

// host.ts
var import_obsidian2 = require("obsidian");
var import_fs2 = require("fs");
var import_os2 = require("os");
var import_path3 = require("path");

// handoff.ts
var HEADER = "Continuing a conversation from another agent.";
var line = (t) => `${t.role === "user" ? "User" : "Agent"}: ${t.text.trim()}`;
function handoffText(turns, maxChars) {
  const lines2 = [HEADER];
  const goalIdx = turns.findIndex((t) => t.role === "user");
  if (goalIdx !== -1) {
    const goal = turns.at(goalIdx);
    if (goal !== void 0) lines2.push(line(goal));
  }
  let charCount = lines2.reduce((s, l) => s + l.length, 0);
  let lineCount = lines2.length;
  const recent = [];
  for (let i = turns.length - 1; i >= 0; i--) {
    if (i === goalIdx) continue;
    const t = turns.at(i);
    if (t === void 0) continue;
    const ln = line(t);
    const nextLen = charCount + ln.length + lineCount;
    if (nextLen > maxChars) break;
    recent.unshift(ln);
    charCount += ln.length;
    lineCount += 1;
  }
  return [...lines2, ...recent].join("\n");
}

// note-context.ts
var realTimers = {
  set: (f, ms) => setTimeout(f, ms),
  clear: (h) => clearTimeout(h)
};
var NoteTimer = class {
  constructor(delayMs, send, timers = realTimers) {
    this.timer = void 0;
    this.openPath = void 0;
    this.lastSent = void 0;
    this.ready = false;
    this.pending = void 0;
    this.delayMs = delayMs;
    this.send = send;
    this.timers = timers;
  }
  setDelay(ms) {
    this.delayMs = ms;
    this.cancel();
    this.pending = void 0;
    this.schedule();
  }
  opened(path) {
    if (path === this.openPath) {
      if (this.timer === void 0 && this.pending === void 0) this.schedule();
      return;
    }
    this.cancel();
    this.pending = void 0;
    if (path !== void 0) this.lastSent = void 0;
    this.openPath = path;
    this.schedule();
  }
  asked(path) {
    this.lastSent = path;
    if (this.pending === path) this.pending = void 0;
    if (this.openPath === path) this.cancel();
  }
  setReady(ready) {
    this.ready = ready;
    if (ready && this.pending !== void 0) {
      const path = this.pending;
      this.pending = void 0;
      this.send(path);
      this.lastSent = path;
    }
  }
  dispose() {
    this.cancel();
    this.pending = void 0;
  }
  cancel() {
    if (this.timer !== void 0) {
      this.timers.clear(this.timer);
      this.timer = void 0;
    }
  }
  schedule() {
    const path = this.openPath;
    if (path === void 0 || path === this.lastSent || this.delayMs <= 0) return;
    this.timer = this.timers.set(() => {
      this.timer = void 0;
      if (this.openPath !== path || path === this.lastSent) return;
      if (this.ready) {
        this.send(path);
        this.lastSent = path;
      } else {
        this.pending = path;
      }
    }, this.delayMs);
  }
};

// host.ts
var HANDOFF_CHARS = 6e3;
var TITLE_CHARS = 200;
var MAX_IMPORT = 1e6;
var LIST_KEEP_MS = 6e4;
var LIST_WAIT_MS = 2e4;
var RECORDS_KEEP_MS = 6e4;
function isDir(path) {
  try {
    return (0, import_fs2.statSync)(path, { throwIfNoEntry: false })?.isDirectory() === true;
  } catch {
    return false;
  }
}
var defaultClaudeExe = () => {
  const name = process.platform === "win32" ? "claude.exe" : "claude";
  return (0, import_path3.normalize)(onPath(name, process.env, process.platform, isFile) ?? (0, import_path3.join)((0, import_os2.homedir)(), ".local", "bin", name));
};
var within2 = (ms, work, fallback) => new Promise((done) => {
  const timer = window.setTimeout(() => done(fallback), ms);
  const settle2 = (value) => {
    window.clearTimeout(timer);
    done(value);
  };
  void work.then(settle2, () => settle2(fallback));
});
var AskModal = class extends import_obsidian2.Modal {
  constructor(app, spec, done) {
    super(app);
    this.spec = spec;
    this.done = done;
    this.answered = false;
  }
  onOpen() {
    const { contentEl, spec } = this;
    contentEl.createEl("h3", { text: spec.title });
    for (const line2 of spec.lines) contentEl.createEl("p", { text: line2 });
    let field;
    if (spec.input !== void 0) {
      contentEl.createEl("label", { text: spec.input.label, attr: { for: "lean-gate-ask" } });
      field = contentEl.createEl("input", { cls: "lean-gate-why", attr: { id: "lean-gate-ask", type: spec.input.secret === true ? "password" : "text", autocomplete: "off", spellcheck: "false" } });
      field.value = spec.input.value;
    }
    const hint = contentEl.createDiv({ cls: "lean-gate-note is-error", attr: { role: "alert" } });
    const submit = () => {
      const value = field?.value ?? "";
      const bad = spec.check?.(value);
      if (bad !== void 0) {
        hint.setText(bad);
        return;
      }
      this.answered = true;
      this.done(value);
      this.close();
    };
    field?.addEventListener("keydown", (e) => {
      if (e.key === "Enter") submit();
    });
    const actions = contentEl.createDiv({ cls: "lean-gate-actions" });
    actions.createEl("button", { text: spec.yes, cls: "mod-cta" }).addEventListener("click", submit);
    const cancel = actions.createEl("button", { text: "Cancel" });
    cancel.addEventListener("click", () => this.close());
    if (field === void 0) cancel.focus();
    else field.focus();
  }
  onClose() {
    this.contentEl.empty();
    if (!this.answered) this.done(void 0);
  }
};
var ask = (app, spec) => new Promise((done) => new AskModal(app, spec, done).open());
var Host = class {
  constructor(b) {
    this.b = b;
    // Chats started here and not ended yet, the newest last.
    this.chats = [];
    this.limitListeners = /* @__PURE__ */ new Set();
    this.listed = /* @__PURE__ */ new Map();
    this.timer = new NoteTimer(b.chatSettings.noteDelaySec * 1e3, (path) => this.noteContext(path));
  }
  get s() {
    return this.b.chatSettings;
  }
  get d() {
    return this.b.chatData;
  }
  // ---- Chat agents
  find(id) {
    return this.s.chatAgents.find((a) => a.id === id);
  }
  agents() {
    return this.s.chatAgents.filter((a) => a.enabled);
  }
  defaultAgentId() {
    const on = this.agents();
    return on.find((a) => a.id === this.s.defaultAgent)?.id ?? on[0]?.id ?? this.s.defaultAgent;
  }
  defaultPoolOf(agent) {
    const want = this.s.defaultPool;
    if (agent === void 0 || agent.pools.includes(want)) return want;
    return agent.pools[0] ?? "account";
  }
  // What the owner picked in a chat for this agent (the model, the effort, the speed), as the value's id under the setting's category (or
  // its id): the pane applies what the agent offers to a new session.
  preferredConfig(agentId) {
    return configOf2(this.s.chatConfig, agentId);
  }
  // A pick the owner made in a chat, kept for the next new chat of that agent. Only an agent in the settings is remembered.
  rememberConfig(agentId, key, value) {
    if (this.find(agentId) === void 0) return;
    if (agentId === "opencode" && key === "model" && !this.s.openCodeModelTold) {
      new import_obsidian2.Notice("OpenCode keeps this model as its default for new sessions everywhere (the terminal and its app too), not only in this chat.", 15e3);
      this.s.openCodeModelTold = true;
      this.b.persist();
    }
    const next = withConfig(this.s.chatConfig, agentId, key, value);
    if (next === this.s.chatConfig) return;
    this.s.chatConfig = next;
    this.b.persist();
  }
  // The claude.exe the adapter is told to use, only when that file is there: otherwise the adapter finds its own.
  exe() {
    const given2 = this.s.claudeExe.trim();
    const path = given2 === "" ? defaultClaudeExe() : given2;
    return isFile(path) ? path : void 0;
  }
  // ---- The API key: Obsidian's secret storage, never data.json and never shown
  secrets() {
    const store = this.b.app.secretStorage;
    return store !== void 0 && typeof store.getSecret === "function" && typeof store.setSecret === "function" ? store : void 0;
  }
  keyOf(agentId) {
    try {
      const value = this.secrets()?.getSecret(keyId(agentId));
      return typeof value === "string" && value.trim() !== "" ? value : void 0;
    } catch {
      return void 0;
    }
  }
  hasSecretStore() {
    return this.secrets() !== void 0;
  }
  hasKey(agentId) {
    return this.keyOf(agentId) !== void 0;
  }
  // An empty key takes the key out.
  setKey(agentId, value) {
    const store = this.secrets();
    if (store === void 0) throw new Error("This version of Obsidian has no secret storage. Update Obsidian to 1.11.4 or later.");
    store.setSecret(keyId(agentId), value.trim());
  }
  apiAllowed(agentId) {
    const agent = this.find(agentId);
    if (agent === void 0) return { ok: false, why: "That chat agent is not in the lean-gate settings." };
    if (!agent.pools.includes("api")) return { ok: false, why: `${agent.name} does not use an API key.` };
    if (this.secrets() === void 0) return { ok: false, why: "This version of Obsidian has no secret storage, so the API key cannot be used. Update Obsidian to 1.11.4 or later, then add the key in the lean-gate settings." };
    if (this.keyOf(agentId) === void 0) return { ok: false, why: `There is no API key for ${agent.name}. Add the key in the lean-gate settings.` };
    const cap = capOf(this.s.capUsd, agentId);
    if (capReached(this.d.ledger, agentId, cap, /* @__PURE__ */ new Date())) return { ok: false, why: `${agent.name} has reached its daily API limit of ${money(cap ?? 0)}. Raise the limit in the lean-gate settings, or wait for tomorrow.` };
    return { ok: true };
  }
  mustAllowApi(agentId) {
    const allowed = this.apiAllowed(agentId);
    if (!allowed.ok) throw new Error(allowed.why ?? "The API key cannot be used.");
  }
  // The first API turn of a session asks once, with what the key has cost today. A session that was asked before (it is resumed) does
  // not ask again. The pane does not ask: this is the only place.
  async confirmApi(agent, resume) {
    if (resume !== void 0 && this.d.ledger.firstApiAsked.includes(resume)) return true;
    const cap = capOf(this.s.capUsd, agent.id);
    const spent = `Spent with this key today: ${money(this.todayUsd(agent.id, "api"))}${cap === void 0 ? "" : ` of ${money(cap)}`}.`;
    const yes = await ask(this.b.app, { title: `Pay with the API key for ${agent.name}?`, lines: ["This chat is paid from your API credits, not from your plan.", spent], yes: "Use the API key" });
    return yes !== void 0;
  }
  // Kept in data.json (the newest 500), so a session picked from the list days later is not asked about again.
  rememberApi(sessionId) {
    const asked = this.d.ledger.firstApiAsked;
    if (!asked.includes(sessionId)) asked.push(sessionId);
    if (asked.length > MAX_ASKED) asked.splice(0, asked.length - MAX_ASKED);
    this.b.persist();
  }
  // ---- Starting a chat
  async start(o) {
    const agent = this.find(o.agentId);
    if (agent === void 0) throw new Error("That chat agent is not in the lean-gate settings.");
    if (!agent.enabled) throw new Error(`${agent.name} is switched off. Switch it on in the lean-gate settings.`);
    if (agent.command.trim() === "") throw new Error(`${agent.name} has no command. Give it in the lean-gate settings.`);
    if (!agent.pools.includes(o.pool)) throw new Error(`${agent.name} does not offer the ${poolName(o.pool)} pool.`);
    if (!isDir(o.cwd)) throw new Error(o.cwd === "" ? "No folder was given for the chat." : `The folder ${o.cwd} does not exist.`);
    let key;
    if (o.pool === "api") {
      this.mustAllowApi(agent.id);
      if (!await this.confirmApi(agent, o.resume)) throw new Error("Cancelled. The API key was not used.");
      this.mustAllowApi(agent.id);
      key = this.keyOf(agent.id);
    }
    const env = envFor(process.env, agent, o.pool, key, this.exe(), process.platform, this.s.chatAgents);
    const vault = this.b.vaultPath();
    const raw = await this.b.chatEngine.start({
      agent,
      pool: o.pool,
      env,
      cwd: o.cwd,
      resume: o.resume,
      // The config folder holds every plugin; this plugin's own folder is named too, so its short 8.3 name is refused as well.
      noWrite: vault === void 0 ? [] : [(0, import_path3.join)(vault, this.b.app.vault.configDir), (0, import_path3.join)(vault, this.b.app.vault.configDir, "plugins", "lean-gate")]
    });
    const chat = o.pool === "api" ? gated(raw, () => this.mustAllowApi(agent.id)) : raw;
    this.track(chat, agent, o.pool);
    if (o.resume === void 0) {
      noteUnsent(this.d.unsent, chat.sessionId);
      this.b.persist();
    }
    if (o.pool === "api") this.rememberApi(chat.sessionId);
    return chat;
  }
  // The host listens first (the engine hands what it held back to every listener): cost goes to the ledger, limits to the shared
  // limits (only an Account chat's: they are the plan's limits), and a chat whose program ended is no longer live.
  track(chat, agent, pool) {
    this.chats.push(chat);
    chat.on((e) => {
      if (e.kind === "cost") this.record(chat.sessionId, agent.id, pool, e);
      else if (e.kind === "limits" && pool === "account") this.setLimits(e.limits, agent.id);
      else if (e.kind === "exit") this.drop(chat);
      else if (e.kind === "busy" && e.busy && noteSent(this.d.unsent, chat.sessionId)) this.b.persist();
    });
  }
  drop(chat) {
    const at = this.chats.indexOf(chat);
    if (at >= 0) this.chats.splice(at, 1);
  }
  active() {
    return this.chats.at(-1);
  }
  // ---- Cost
  // A turn's own cost is added to the day and the session (each program of a resumed session counts from its own start, chat-map.ts).
  // The host is the only one that records: the panes read the totals back.
  record(sessionId, agentId, pool, cost) {
    if (cost.turnUsd === void 0) return;
    addCost(this.d.ledger, sessionId, agentId, pool, cost.turnUsd, /* @__PURE__ */ new Date());
    this.b.persist();
  }
  todayUsd(agentId, pool) {
    return todayUsd(this.d.ledger, agentId, pool, /* @__PURE__ */ new Date());
  }
  sessionUsd(sessionId) {
    return sessionUsd(this.d.ledger, sessionId);
  }
  // The shared limits come from the chat agent that reported them last; its account is out of room while one of its bars is full.
  // A reset time of 0 is unknown, and the bar then counts as still full.
  accountFull(agentId) {
    const l = this.d.limits;
    if (l === void 0 || agentId !== l.agent) return false;
    return [l.fiveHour, l.sevenDay].some((x) => x !== void 0 && x.used >= 1 && (x.resetsAt === 0 || x.resetsAt * 1e3 > Date.now()));
  }
  fallbacks(exceptAgentId, exceptPool) {
    const out = [];
    for (const agent of this.agents()) {
      for (const pool of agent.pools) {
        if (agent.id === exceptAgentId && pool === exceptPool) continue;
        if (pool === "api" ? !this.apiAllowed(agent.id).ok : this.accountFull(agent.id)) continue;
        out.push({ agentId: agent.id, pool, label: `${agent.name} (${poolName(pool)})`, todayUsd: this.todayUsd(agent.id, pool) });
      }
    }
    return out;
  }
  // ---- The answer cache: a note of this vault only, keyed by its saved time when the question was asked, so an edit makes it a miss
  noteMtime(notePath) {
    const file = this.b.app.vault.getAbstractFileByPath(notePath);
    return file instanceof import_obsidian2.TFile ? file.stat.mtime : void 0;
  }
  cachedAnswer(question, notePath, mtime, agentId) {
    if (question.length > QUESTION_CHARS) return void 0;
    return getAnswer(this.d.answers, cacheKey(question, notePath, mtime, agentId), Date.now());
  }
  // mtime is the note's saved time when the question was asked; the pane saves only when it is still that (chat-view-parts cacheable).
  saveAnswer(question, notePath, mtime, agentId, answer) {
    if (question.length > QUESTION_CHARS || answer.length > ANSWER_CHARS) return;
    putAnswer(this.d.answers, cacheKey(question, notePath, mtime, agentId), answer, Date.now());
    this.b.persist();
  }
  async confirm(o) {
    return await ask(this.b.app, o) !== void 0;
  }
  // A link from agent text: only http(s), and only after the owner saw its host and said yes.
  async openLink(url2) {
    const safe = safeUrl(url2);
    if (safe === void 0) throw new Error("Only web links (http or https) can be opened from the chat.");
    if (await this.confirm({ title: `Open a link to ${safe.host}?`, lines: [safe.href], yes: "Open link" })) window.open(safe.href, "_blank", "noopener,noreferrer");
  }
  handoff(turns) {
    return handoffText(turns, HANDOFF_CHARS);
  }
  // ---- Where a chat starts
  // The nearest folder above the note (the vault's own top included) that holds an AGENTS.md or a CLAUDE.md, as a path on disk. With no
  // note open only the vault's top is looked at, so a chat that starts when the pane opens does not have to ask.
  projectFolder(notePath) {
    const base = this.b.vaultPath();
    if (base === void 0) return void 0;
    const folders = notePath === void 0 ? [] : notePath.split("/").slice(0, -1);
    for (let n = folders.length; n >= 0; n--) {
      const dir = folders.slice(0, n).join("/");
      if (["AGENTS.md", "CLAUDE.md"].some((f) => this.b.app.vault.getAbstractFileByPath(inFolder(dir, f)) instanceof import_obsidian2.TFile)) return (0, import_path3.join)(base, dir);
    }
    return void 0;
  }
  async pickFolder() {
    const typed = await ask(this.b.app, {
      title: "Which folder should the chat work in?",
      lines: ["The chat agent starts in this folder and can read and change the files in it."],
      input: { label: "Folder", value: this.b.vaultPath() ?? "" },
      yes: "Start here",
      check: (value) => (0, import_path3.isAbsolute)(value.trim()) && isDir(value.trim()) ? void 0 : "That is not a folder on this computer. Give its full path."
    });
    return typed === void 0 ? void 0 : (0, import_path3.resolve)(typed.trim());
  }
  noteOpen() {
    return this.b.app.workspace.getActiveFile()?.path;
  }
  // The note's place on disk, which a chat started in a folder below the vault's top can still open.
  absolute(notePath) {
    const base = this.b.vaultPath();
    return base === void 0 ? notePath : (0, import_path3.join)(base, notePath);
  }
  // ---- Limits
  // The last limits an Account chat agent reported, kept in data.json with the time they were read and the agent that said them, so the
  // bars are there at once when Obsidian starts (the panes mark their age).
  limits() {
    return this.d.limits;
  }
  onLimits(cb) {
    this.limitListeners.add(cb);
    return () => this.limitListeners.delete(cb);
  }
  setLimits(l, agentId) {
    if (l.fiveHour === void 0 && l.sevenDay === void 0) return;
    const kept = { ...l, agent: agentId };
    this.d.limits = kept;
    this.b.persist();
    for (const cb of [...this.limitListeners]) {
      try {
        cb(kept);
      } catch {
      }
    }
  }
  // ---- Sessions: the ones this plugin started (kept in data.json), the chat agents' own lists and the desktop app's records
  saveSession(row2) {
    const own2 = this.d.ownSessions;
    const known = own2.find((s) => s.id === row2.id);
    if (known !== void 0) known.lastActivity = Math.max(known.lastActivity, row2.lastActivity);
    else own2.push({ id: row2.id, agent: row2.agent, title: oneLine(row2.title, TITLE_CHARS) || "Chat", cwd: row2.cwd, created: row2.created, lastActivity: row2.lastActivity, archived: false });
    if (own2.length > MAX_OWN) {
      own2.sort((x, y) => x.lastActivity - y.lastActivity);
      own2.splice(0, own2.length - MAX_OWN);
    }
    this.b.persist();
  }
  renameSession(id, title) {
    const session = this.d.ownSessions.find((s) => s.id === id);
    const clean = oneLine(title, TITLE_CHARS);
    if (session === void 0 || clean === "") return;
    session.title = clean;
    this.b.persist();
  }
  archiveSession(id) {
    const session = this.d.ownSessions.find((s) => s.id === id);
    if (session === void 0) return;
    session.archived = true;
    this.b.persist();
  }
  // One agent's own list. An agent that cannot start, or does not answer in time, gives no rows and is asked again next time; a list that
  // came is kept, without its live marks (the host knows which chats are live, and those change faster than the list is asked for).
  async listFor(agent) {
    const hit = this.listed.get(agent.id);
    if (hit !== void 0 && Date.now() - hit.at < LIST_KEEP_MS) return hit.rows;
    const env = envFor(process.env, agent, "account", void 0, this.exe(), process.platform, this.s.chatAgents);
    const answer = await within2(LIST_WAIT_MS, this.b.chatEngine.list(agent, env), void 0);
    if (answer === void 0) return [];
    const rows = answer.map((r) => ({ ...r, live: false }));
    this.listed.set(agent.id, { at: Date.now(), rows });
    return rows;
  }
  async appRecords() {
    const dir = this.s.appRecordsDir;
    if (dir === "") return [];
    const hit = this.records;
    if (hit !== void 0 && hit.dir === dir && Date.now() - hit.at < RECORDS_KEEP_MS) return hit.rows;
    const rows = (await readAppRecords(dir).catch(() => ({ records: [], skipped: 0 }))).records;
    this.records = { dir, at: Date.now(), rows };
    return rows;
  }
  async sessions() {
    const [lists, app] = await Promise.all([Promise.all(this.agents().map((a) => this.listFor(a).catch(() => []))), this.appRecords()]);
    const on = new Set(this.agents().map((a) => a.id));
    const live = new Set(this.chats.map((c) => c.sessionId));
    const unsent = new Set(this.d.unsent);
    const listed = lists.flat().filter((r) => !unsent.has(r.id));
    return mergeSessions(listed, app, this.d.ownSessions, live, Date.now()).filter((r) => on.has(r.agent));
  }
  // ---- Panes
  // Shows the chat pane (a new one in the right sidebar when there is none) and starts a chat in it.
  async openChat(o) {
    const view = await this.pane();
    const agentId = o.agentId ?? this.defaultAgentId();
    await view.startWith({
      agentId,
      pool: o.pool ?? this.defaultPoolOf(this.find(agentId)),
      ...o.cwd !== void 0 && o.cwd !== "" ? { cwd: o.cwd } : {},
      ...o.resume !== void 0 ? { resume: o.resume } : {}
    });
  }
  // The chat pane, shown, and ready to be used.
  async pane() {
    const leaf = await this.b.reveal(CHAT_VIEW);
    await leaf.loadIfDeferred?.();
    if (!(leaf.view instanceof ChatView)) throw new Error("The chat pane did not open.");
    return leaf.view;
  }
  // ---- The open note (not in ChatHost: main.ts tells the host which note is open)
  noteOpened(path) {
    this.timer.opened(path);
  }
  setNoteDelay(seconds) {
    this.timer.setDelay(seconds * 1e3);
  }
  // The pane says when a chat is open and waiting for the owner, which is when the note timer may speak.
  setChatReady(ready) {
    this.timer.setReady(ready);
  }
  // The pane says it sent the open note's path itself, so the wait does not send it a second time.
  noteAsked(path) {
    this.timer.asked(path);
  }
  // The timer's message: the note's place on disk, to the newest chat, with a reminder that keeps the answer short.
  noteContext(path) {
    const chat = this.active();
    if (chat !== void 0) void chat.send(`Open note: ${this.absolute(path)} (context only, no reply needed)`).catch(() => void 0);
  }
  // "Ask about this note" from the command and the menus: the pane is shown and takes the note and the selected text along with the
  // question the owner types next.
  async askAbout(path, selection) {
    const view = await this.pane();
    await view.askAbout(path, selection);
  }
  // ---- Settings the tab asks for
  // Copies what Agent Client keeps of its agents (never its keys or environment). Says in a sentence what happened.
  async importFromAgentClient() {
    let raw;
    try {
      const text = await this.b.app.vault.adapter.read(`${this.b.app.vault.configDir}/plugins/agent-client/data.json`);
      if (text.length > MAX_IMPORT) return "Agent Client's settings file is too big to read.";
      raw = JSON.parse(text);
    } catch {
      return "Agent Client's settings were not found in this vault.";
    }
    const found = importAgentClient(raw);
    if (found.length === 0) return "Agent Client has no agents to copy.";
    const usable = found.filter((a) => importedAs(a) !== void 0).length;
    this.s.chatAgents = mergeImported(this.s.chatAgents, found);
    this.b.persist();
    const skipped = found.length - usable;
    return `Copied ${usable} agents from Agent Client${skipped === 0 ? "" : `; skipped ${skipped} with an id, command or arguments this plugin cannot keep`}. Its keys and environment were not copied.`;
  }
  dispose() {
    this.timer.dispose();
    this.limitListeners.clear();
    this.chats.length = 0;
  }
};

// sessions-view.ts
var import_obsidian3 = require("obsidian");
var SESSIONS_VIEW = "lean-gate-sessions";
var plain3 = (error2) => error2 instanceof Error ? error2.message : "Something went wrong.";
function action(parent, label, click, primary = false) {
  const b = parent.createEl("button", { text: label, ...primary ? { cls: "mod-cta" } : {} });
  b.addEventListener("click", () => {
    if (b.disabled) return;
    b.disabled = true;
    void (async () => {
      try {
        await click();
      } catch (error2) {
        new import_obsidian3.Notice(plain3(error2));
      } finally {
        b.disabled = false;
      }
    })();
  });
  return b;
}
var ConfirmModal = class extends import_obsidian3.Modal {
  constructor(app, done) {
    super(app);
    this.done = done;
    this.answered = false;
  }
  onOpen() {
    const { contentEl } = this;
    contentEl.createEl("h3", { text: "Resume this session?" });
    contentEl.createEl("p", { text: "This session was active in the Claude app under 2 minutes ago. Resuming it here while it is open there can break its history. Resume anyway?" });
    const actions = contentEl.createDiv({ cls: "lgc-modal-actions" });
    const yes = actions.createEl("button", { text: "Resume", cls: "mod-cta" });
    yes.addEventListener("click", () => {
      this.answered = true;
      this.done(true);
      this.close();
    });
    const no = actions.createEl("button", { text: "Cancel" });
    no.addEventListener("click", () => this.close());
    no.focus();
  }
  onClose() {
    this.contentEl.empty();
    if (!this.answered) this.done(false);
  }
};
var RenameModal = class extends import_obsidian3.Modal {
  constructor(app, current, done) {
    super(app);
    this.current = current;
    this.done = done;
    this.answered = false;
  }
  onOpen() {
    const { contentEl } = this;
    contentEl.createEl("h3", { text: "Rename session" });
    contentEl.createEl("label", { text: "Title", attr: { for: "lgc-rename-title" } });
    const input = contentEl.createEl("input", { type: "text", value: this.current, attr: { id: "lgc-rename-title" } });
    const actions = contentEl.createDiv({ cls: "lgc-modal-actions" });
    const save = actions.createEl("button", { text: "Save", cls: "mod-cta" });
    save.addEventListener("click", () => {
      const title = input.value.trim();
      if (title === "") return;
      this.answered = true;
      this.done(title);
      this.close();
    });
    const cancel = actions.createEl("button", { text: "Cancel" });
    cancel.addEventListener("click", () => this.close());
    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter") save.click();
    });
    input.focus();
    input.select();
  }
  onClose() {
    this.contentEl.empty();
    if (!this.answered) this.done(void 0);
  }
};
var SessionsView = class extends import_obsidian3.ItemView {
  constructor(leaf, host) {
    super(leaf);
    this.turn = 0;
    this.showArchived = false;
    this.countdowns = [];
    this.note = createDiv();
    this.limitsEl = createDiv();
    this.body = createDiv();
    this.host = host;
  }
  getViewType() {
    return SESSIONS_VIEW;
  }
  getDisplayText() {
    return "Sessions";
  }
  getIcon() {
    return "message-square";
  }
  async onOpen() {
    const root = this.contentEl;
    root.empty();
    root.addClass("lgc-sessions-pane");
    const head = root.createDiv({ cls: "lgc-head" });
    head.createEl("h4", { text: "Sessions" });
    const actions = head.createDiv({ cls: "lgc-head-actions" });
    action(actions, "New chat", () => this.host.openChat({}), true);
    action(actions, "Refresh", () => this.refresh());
    this.note = root.createDiv({ cls: "lgc-note", attr: { role: "status", "aria-live": "polite" } });
    this.limitsEl = root.createDiv({ cls: "lgc-limits-wrap" });
    this.body = root.createDiv({ cls: "lgc-body" });
    this.offLimits = this.host.onLimits((l) => {
      this.limits = l;
      this.renderLimits();
    });
    this.interval = window.setInterval(() => this.tick(), 3e4);
    await this.refresh();
  }
  async onClose() {
    this.offLimits?.();
    if (this.interval !== void 0) window.clearInterval(this.interval);
    this.turn++;
  }
  async refresh() {
    this.limits = this.host.limits();
    this.renderLimits();
    const turn = ++this.turn;
    const fresh = createDiv();
    this.say("Loading...");
    try {
      await this.draw(fresh);
      if (turn !== this.turn) return;
      this.body.replaceChildren(...Array.from(fresh.childNodes));
      this.say("");
    } catch (error2) {
      if (turn === this.turn) this.say(plain3(error2), true);
    }
  }
  async draw(into) {
    const today = into.createDiv({ cls: "lgc-today" });
    this.drawToday(today);
    const list3 = into.createDiv({ cls: "lgc-list" });
    await this.drawList(list3);
  }
  drawToday(parent) {
    const rows = [];
    for (const agent of this.host.agents()) {
      for (const pool of agent.pools) {
        const usd = this.host.todayUsd(agent.id, pool);
        if (usd > 0) {
          rows.push(`${agent.name} (${pool === "api" ? "API" : "Account"}): ${money(usd)}`);
        }
      }
    }
    if (rows.length === 0) return;
    parent.createEl("h5", { text: "Today" });
    const list3 = parent.createEl("ul", { cls: "lgc-today-list" });
    for (const text of rows) {
      list3.createEl("li", { text });
    }
  }
  async drawList(parent) {
    let rows;
    try {
      rows = await this.host.sessions();
    } catch (error2) {
      parent.createEl("p", { text: plain3(error2) });
      return;
    }
    const toggle = parent.createDiv({ cls: "lgc-archived-toggle" });
    const label = toggle.createEl("label");
    const checkbox = label.createEl("input", { type: "checkbox" });
    checkbox.checked = this.showArchived;
    checkbox.addEventListener("change", () => {
      this.showArchived = checkbox.checked;
      void this.refresh();
    });
    label.createSpan({ text: "Show archived" });
    const visible = rows.filter((r) => this.showArchived || !r.archived);
    if (visible.length === 0) {
      parent.createEl("p", { text: "No sessions." });
      return;
    }
    const names = new Map(this.host.agents().map((a) => [a.id, a.name]));
    const groups = /* @__PURE__ */ new Map();
    for (const row2 of visible) {
      const group = groups.get(row2.cwd);
      if (group === void 0) groups.set(row2.cwd, [row2]);
      else group.push(row2);
    }
    const sorted = Array.from(groups.entries()).sort((a, b) => {
      const aMax = Math.max(...a[1].map((r) => r.lastActivity));
      const bMax = Math.max(...b[1].map((r) => r.lastActivity));
      return bMax - aMax;
    });
    for (const [cwd, group] of sorted) {
      group.sort((a, b) => b.lastActivity - a.lastActivity);
      const section = parent.createDiv({ cls: "lgc-group" });
      const heading2 = section.createEl("h5", { cls: "lgc-group-heading", text: folderName(cwd) });
      heading2.title = cwd;
      const ul = section.createEl("ul", { cls: "lgc-session-list" });
      for (const row2 of group) {
        this.drawRow(ul, row2, names);
      }
    }
  }
  drawRow(ul, row2, names) {
    const li = ul.createEl("li", { cls: "lgc-session" });
    const main = li.createEl("button", { cls: "lgc-session-button" });
    main.addEventListener("click", () => {
      void this.resumeRow(row2);
    });
    main.createDiv({ cls: "lgc-session-title", text: row2.title });
    const meta2 = main.createDiv({ cls: "lgc-session-meta" });
    meta2.createSpan({ cls: "lgc-session-agent", text: names.get(row2.agent) ?? row2.agent });
    meta2.createSpan({ cls: "lgc-session-time", text: relativeTime(row2.lastActivity, Date.now()) });
    if (row2.live) {
      const dot = meta2.createSpan({ cls: "lgc-live-dot", attr: { "aria-label": "live" } });
      dot.title = "live";
    }
    if (row2.fromApp) {
      meta2.createSpan({ cls: "lgc-app-tag", text: "app" });
    }
    if (row2.own) {
      const menuBtn = li.createEl("button", { cls: "lgc-session-menu", attr: { "aria-label": "Session menu" } });
      menuBtn.setText("...");
      menuBtn.addEventListener("click", () => {
        this.showMenu(row2, menuBtn);
      });
    }
  }
  showMenu(row2, button2) {
    const menu = new import_obsidian3.Menu();
    menu.addItem((item) => item.setTitle("Rename").onClick(() => {
      this.rename(row2);
    }));
    menu.addItem((item) => item.setTitle("Archive").onClick(() => {
      this.host.archiveSession(row2.id);
      void this.refresh();
    }));
    const rect = button2.getBoundingClientRect();
    menu.showAtPosition({ x: rect.left, y: rect.bottom });
  }
  rename(row2) {
    new RenameModal(this.app, row2.title, (title) => {
      if (title !== void 0 && title !== "") {
        this.host.renameSession(row2.id, title);
        void this.refresh();
      }
    }).open();
  }
  // Not named open: Obsidian calls a view's open(containerEl) to attach it and run onOpen.
  async resumeRow(row2) {
    if (row2.recentInApp) {
      const yes = await new Promise((resolve2) => {
        new ConfirmModal(this.app, resolve2).open();
      });
      if (!yes) return;
    }
    try {
      await this.host.openChat({ agentId: row2.agent, cwd: row2.cwd, resume: row2.id });
    } catch (error2) {
      new import_obsidian3.Notice(plain3(error2));
    }
  }
  renderLimits() {
    const fresh = createDiv();
    const countdowns = [];
    const limits = this.limits;
    this.asOfEl = void 0;
    if (limits !== void 0 && (limits.fiveHour !== void 0 || limits.sevenDay !== void 0)) {
      const bar = fresh.createDiv({ cls: "lgc-limits" });
      this.drawLimits(bar, limits, countdowns);
      this.asOfEl = fresh.createDiv({ cls: "lean-gate-muted lgc-limits-asof", text: asOf(limits.at, Date.now()) });
    }
    this.limitsEl.replaceChildren(...Array.from(fresh.childNodes));
    this.countdowns = countdowns;
  }
  drawLimits(parent, limits, countdowns) {
    const add = (label, limit) => {
      if (limit === void 0) return;
      const row2 = parent.createDiv({ cls: "lgc-limit" });
      const head = row2.createDiv({ cls: "lgc-limit-head" });
      head.createSpan({ text: label });
      const pct = Math.round(limit.used * 100);
      head.createSpan({ cls: "lgc-limit-pct", text: `${pct}%` });
      const bar = row2.createDiv({ cls: "lgc-limit-bar" });
      const fill = bar.createDiv({ cls: "lgc-limit-fill" });
      fill.style.width = `${Math.min(100, Math.max(0, limit.used * 100))}%`;
      fill.setAttribute("role", "progressbar");
      fill.setAttribute("aria-valuenow", String(pct));
      fill.setAttribute("aria-valuemin", "0");
      fill.setAttribute("aria-valuemax", "100");
      const text = until(limit.resetsAt, Date.now());
      if (text === "") return;
      countdowns.push({ el: row2.createDiv({ cls: "lgc-limit-reset", text }), resetsAt: limit.resetsAt });
    };
    add("5-hour", limits.fiveHour);
    add("7-day", limits.sevenDay);
  }
  tick() {
    const now = Date.now();
    for (const c of this.countdowns) {
      c.el.setText(until(c.resetsAt, now));
    }
    if (this.asOfEl !== void 0 && this.limits !== void 0) this.asOfEl.setText(asOf(this.limits.at, now));
  }
  say(text, bad = false) {
    this.note.setText(text);
    this.note.toggleClass("is-error", bad);
  }
};

// views.ts
var import_obsidian4 = require("obsidian");
var INFO = {
  projects: { id: "projects", name: "Projects", type: "lean-gate-projects", icon: "folder" },
  now: { id: "now", name: "Now", type: "lean-gate-now", icon: "inbox" },
  running: { id: "running", name: "Running", type: "lean-gate-running", icon: "play" },
  inspector: { id: "inspector", name: "Inspector", type: "lean-gate-inspector", icon: "search" },
  providers: { id: "providers", name: "Providers", type: "lean-gate-providers", icon: "plug" },
  health: { id: "health", name: "Health", type: "lean-gate-health", icon: "heart-pulse" }
};
var NOW = INFO.now.type;
var plain4 = (error2) => error2 instanceof Error ? error2.message : "Something went wrong.";
function button(parent, label, click, primary = false, about = "") {
  const b = parent.createEl("button", { text: label, ...primary ? { cls: "mod-cta" } : {} });
  if (about !== "") b.setAttribute("aria-label", `${label} ${about}`);
  b.addEventListener("click", () => {
    if (b.disabled) return;
    b.disabled = true;
    void (async () => {
      try {
        await click();
      } catch (error2) {
        new import_obsidian4.Notice(plain4(error2));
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
var list2 = (parent) => parent.createEl("ul", { cls: "lean-gate-list" });
var row = (parent) => parent.createEl("li", { cls: "lean-gate-row" });
var folderName2 = (project) => project === "" ? "this vault" : project;
async function copy(text) {
  try {
    await navigator.clipboard.writeText(text);
    new import_obsidian4.Notice(`Copied: ${clip3(text, 80)}`);
  } catch {
    new import_obsidian4.Notice("Could not copy. Select the command and copy it by hand.");
  }
}
var WhyModal = class extends import_obsidian4.Modal {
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
var askWhy = (app, question) => new Promise((resolve2) => new WhyModal(app, question, resolve2).open());
var FixModal = class extends import_obsidian4.Modal {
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
    for (const line2 of fixPlan(this.finding.fix)) contentEl.createEl("p", { text: line2 });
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
var askFix = (app, finding) => new Promise((resolve2) => new FixModal(app, finding, resolve2).open());
var Pane = class extends import_obsidian4.ItemView {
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
    } catch (error2) {
      if (turn === this.turn) this.say(plain4(error2), true);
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
    const items = list2(into);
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
      } catch (error2) {
        info.setText(plain4(error2));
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
  top.createSpan({ cls: "lean-gate-muted", text: folderName2(project) });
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
      const items = list2(into);
      for (const item of waiting) jobRow(this.plugin, items, item, true);
    }
    if (failed.length > 0) {
      heading(into, "Jobs that failed their check");
      muted(into, "A failed job stops. Mend what its check.md says, then run it again from the Inspector.");
      const items = list2(into);
      for (const item of failed) jobRow(this.plugin, items, item, false);
    }
    heading(into, "Files waiting for you to fill in");
    if (holes.items.length === 0) muted(into, "No file is waiting for your input.");
    else {
      muted(into, "Each starts with <!-- needs-input -->. Fill it in, then delete that first line.");
      const items = list2(into);
      for (const { path, title } of holes.items) {
        const li = row(items);
        link(li, title, () => this.plugin.openNote(path));
        muted(li, path);
      }
    }
    muted(into, `Looked through ${holes.scanned} notes${holes.capped ? " (only the first ones: there are more)" : ""}.`);
    if (jobs.problems.length > 0) {
      heading(into, "Could not look at");
      const items = list2(into);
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
      const items = list2(into);
      for (const item of running) jobRow(this.plugin, items, item, false);
    }
    heading(into, "Recent runs");
    if (boards.length === 0) muted(into, "No run on any board yet.");
    for (const { project, runs } of boards) {
      into.createEl("h6", { text: folderName2(project) });
      const items = list2(into);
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
    const line2 = checkLine(check);
    heading(into, job.name);
    const facts = into.createEl("dl", { cls: "lean-gate-facts" });
    const fact = (name, value) => {
      facts.createEl("dt", { text: name });
      facts.createEl("dd", { text: value });
    };
    fact("State", statusWord(c.status));
    fact("Kind of work", kindWord(c.kind));
    if (c.worker !== "" && !/^<.*>$/.test(c.worker)) fact("Helper noted in the job", c.worker);
    fact("Check", line2 === "" ? "none yet" : line2);
    if (c.why !== "") fact("Last reason given", c.why);
    muted(into, folderName2(job.project));
    heading(into, "What the helper may read");
    if (c.inputs.length === 0) muted(into, "The Inputs list names no file, so nothing would be sent.");
    else {
      muted(into, "Only these files are sent. Edit the Inputs list in this note to change what the helper reads.");
      const items = list2(into);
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
    const items = list2(into);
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
      } catch (error2) {
        status.setText(plain4(error2));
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
      into.createEl("p", { text: result.ok ? `lean-gate answered, but not in a form this plugin reads. Is lean-gate up to date? ${clip3(oneLine(shown(result)), 200)}` : shown(result) });
      return;
    }
    if (report.findings.length === 0 && report.skipped === 0) muted(into, "Nothing to fix.");
    if (report.findings.length > 0) {
      muted(into, "What lean-gate found in your Claude folder. A Fix makes a backup first, then says what it did and how to undo it. A Fix that is yours to run shows you the command to run in a terminal.");
      const items = list2(into);
      for (const finding of report.findings) {
        const li = row(items);
        li.createDiv({ cls: "lean-gate-title", text: finding.title });
        for (const line2 of finding.lines) muted(li, line2);
        button(li.createDiv({ cls: "lean-gate-actions" }), "Fix", () => this.plugin.fixFinding(finding), false, clip3(finding.title, 80));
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
var SAVE_MS = 600;
var LeanGatePlugin = class extends import_obsidian5.Plugin {
  constructor() {
    super(...arguments);
    this.options = { ...DEFAULT_SETTINGS };
    // The helper picked in the Inspector for the next run; empty is the usual order.
    this.model = "";
    // The chat: its settings and its saved data share data.json with the two paths above. The host reads them from here at every use, and
    // onload replaces them with what was saved; they are declared before the host that is built from them.
    this.chatSettings = readChat(void 0, APP_RECORDS_DEFAULT).settings;
    this.chatData = readChat(void 0, APP_RECORDS_DEFAULT).data;
    this.chatEngine = createEngine();
    this.chatHost = new Host(this);
    this.busy = /* @__PURE__ */ new Set();
    this.listeners = /* @__PURE__ */ new Set();
    this.writes = Promise.resolve();
  }
  async onload() {
    const saved = await this.loadData();
    this.options = readSettings(saved);
    const chat = readChat(saved, APP_RECORDS_DEFAULT);
    this.chatSettings = chat.settings;
    this.chatData = chat.data;
    for (const pane of PANES) {
      this.registerView(pane.type, (leaf) => pane.make(leaf, this));
      this.addCommand({ id: `open-${pane.id}`, name: `Open ${pane.name}`, callback: () => void this.reveal(pane.type) });
    }
    this.addCommand({ id: "run-this-job", name: "Run this job", callback: () => void this.runOpenJob() });
    this.addRibbonIcon("inbox", "lean-gate: what waits on you", () => void this.reveal(NOW));
    this.addSettingTab(new LeanGateSettings(this.app, this));
    try {
      this.startChat();
    } catch (error2) {
      new import_obsidian5.Notice(`The lean-gate chat could not start: ${error2 instanceof Error ? error2.message : "something went wrong."}`);
    }
  }
  // The chat's two panes, its commands and menus, and the wait before the open note's path is said to an idle chat.
  startChat() {
    const { workspace } = this.app;
    this.chatHost.setNoteDelay(this.chatSettings.noteDelaySec);
    this.registerView(CHAT_VIEW, (leaf) => new ChatView(leaf, this.chatHost));
    this.registerView(SESSIONS_VIEW, (leaf) => new SessionsView(leaf, this.chatHost));
    this.addCommand({ id: "new-chat", name: "New chat", callback: () => this.tell(this.chatHost.openChat({})) });
    this.addCommand({ id: "open-sessions", name: "Open sessions", callback: () => void this.reveal(SESSIONS_VIEW) });
    this.addCommand({
      id: "ask-about-note",
      name: "Ask about this note",
      checkCallback: (checking) => {
        const file = workspace.getActiveFile();
        if (file === null) return false;
        if (!checking) this.askAbout(file.path, workspace.getActiveViewOfType(import_obsidian5.MarkdownView)?.editor.getSelection() ?? "");
        return true;
      }
    });
    this.addRibbonIcon("message-square", "lean-gate: chat", () => this.tell(this.showChat()));
    this.registerEvent(
      workspace.on("editor-menu", (menu, editor, info) => {
        const path = info.file?.path;
        if (path === void 0) return;
        menu.addItem((item) => item.setTitle("Ask about this note").setIcon("message-square").onClick(() => this.askAbout(path, editor.getSelection())));
      })
    );
    this.registerEvent(
      workspace.on("file-menu", (menu, file) => {
        if (!(file instanceof import_obsidian5.TFile) || file.extension !== "md") return;
        menu.addItem((item) => item.setTitle("Ask about this note").setIcon("message-square").onClick(() => this.askAbout(file.path, "")));
      })
    );
    const follow = () => {
      const path = workspace.getActiveFile()?.path;
      if (path === this.seen) return;
      this.seen = path;
      this.chatHost.noteOpened(path);
    };
    this.registerEvent(workspace.on("file-open", follow));
    this.registerEvent(workspace.on("active-leaf-change", follow));
    workspace.onLayoutReady(() => {
      follow();
      const names = keysInEnv(process.env, this.chatSettings.chatAgents);
      if (names.length > 0) {
        new import_obsidian5.Notice(
          `API key variables found in your environment: ${names.join(", ")}. Account chats start without them and without the other common provider key variables; each agent's own saved login is left as it is.`,
          15e3
        );
      }
    });
  }
  // The chat pane when there is one (and its chat goes on), else a new chat in a new pane.
  async showChat() {
    if (this.app.workspace.getLeavesOfType(CHAT_VIEW).length > 0) await this.reveal(CHAT_VIEW);
    else await this.chatHost.openChat({});
  }
  // A command that fails says so in a notice, never in silence.
  tell(work) {
    void work.catch((error2) => new import_obsidian5.Notice(error2 instanceof Error ? error2.message : "Something went wrong."));
  }
  // "Ask about this note": the chat pane is shown, and the note and the selected text go with the question typed there. A note picked in
  // the file list is opened first, so it is also the one the pane calls the open note.
  askAbout(path, selection) {
    this.tell(
      (async () => {
        if (this.app.workspace.getActiveFile()?.path !== path) await this.openNote(path);
        await this.chatHost.askAbout(path, selection);
      })()
    );
  }
  // data.json holds the two paths, the chat's settings and its saved data, side by side. The write comes a moment after the last
  // change, one at a time, each of what is held when its turn comes; unloading writes at once.
  persist() {
    window.clearTimeout(this.saving);
    this.saving = window.setTimeout(() => void this.flush(), SAVE_MS);
  }
  flush() {
    window.clearTimeout(this.saving);
    this.saving = void 0;
    this.writes = this.writes.then(() => this.saveData({ ...this.options, ...this.chatSettings, ledger: this.chatData.ledger, answers: this.chatData.answers, ownSessions: this.chatData.ownSessions, limits: this.chatData.limits, unsent: this.chatData.unsent })).catch(() => {
      new import_obsidian5.Notice("lean-gate could not save its settings.");
    });
    return this.writes;
  }
  // Called at every keystroke of a path; the data is written a moment later and the open panes draw again once typing has stopped,
  // not for every letter.
  async saveSettings() {
    this.persist();
    window.clearTimeout(this.later);
    this.later = window.setTimeout(() => this.changed(), 800);
  }
  onunload() {
    window.clearTimeout(this.later);
    this.chatHost.dispose();
    this.chatEngine.stopAll();
    void this.flush();
  }
  // ---- Where things are
  adapter() {
    const a = this.app.vault.adapter;
    return a instanceof import_obsidian5.FileSystemAdapter ? a : void 0;
  }
  // The vault's folder on disk, when the vault is one.
  vaultPath() {
    return this.adapter()?.getBasePath();
  }
  // A folder of the vault as a full path ('' is the vault itself).
  abs(project) {
    const base = this.adapter()?.getBasePath() ?? "";
    return slash2(project === "" ? base : `${base}/${project}`);
  }
  where() {
    return resolveWhere(this.options, { platform: process.platform, env: process.env, home: (0, import_os3.homedir)(), isFile });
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
    return run(launchFor2(w.where, args), this.abs(project), timeoutMs);
  }
  // ---- What the vault holds
  async excludedFiles() {
    try {
      const raw = JSON.parse(await this.app.vault.adapter.read(`${this.app.vault.configDir}/app.json`));
      const list3 = typeof raw === "object" && raw !== null ? raw.userIgnoreFilters : void 0;
      return Array.isArray(list3) ? list3.filter((x) => typeof x === "string") : [];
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
    const folders = this.app.vault.getAllLoadedFiles().flatMap((f) => f instanceof import_obsidian5.TFolder ? [f.path] : []);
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
    return f instanceof import_obsidian5.TFile ? this.app.vault.cachedRead(f) : void 0;
  }
  hasNote(path) {
    return this.app.vault.getAbstractFileByPath(path) instanceof import_obsidian5.TFile;
  }
  async openNote(path) {
    const f = this.app.vault.getAbstractFileByPath(path);
    if (f instanceof import_obsidian5.TFile) await this.app.workspace.getLeaf(false).openFile(f);
    else new import_obsidian5.Notice(`${path} is not in this vault.`);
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
      else problems.push(`${project === "" ? "this vault" : project}: ${clip3(oneLine(shown(r)), 200)}`);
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
      new import_obsidian5.Notice(`${label} is already being worked on.`);
      return;
    }
    this.busy.add(key);
    try {
      await work();
    } catch (error2) {
      new import_obsidian5.Notice(error2 instanceof Error ? error2.message : "Something went wrong.");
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
      new import_obsidian5.Notice(shown(r), 8e3);
    });
  }
  async runJob(project, name) {
    await this.working(`run:${inFolder(project, name)}`, name, async () => {
      const args = runArgs(name, this.model);
      new import_obsidian5.Notice(`Running ${name} with ${this.model === "" ? "the usual order of helpers" : this.model}. This can take a few minutes.`);
      const r = await this.cli(args, project, RUN_MS);
      new import_obsidian5.Notice(shown(r), 12e3);
    });
  }
  // The Fix button of the Health pane. A window says what the Fix will do and that a backup is made first; on yes `health fix <id>` runs
  // once and its answer is kept for the pane. An exit 3 means the Fix is the owner's (or needs a choice): lean-gate printed the
  // command, the pane shows it to copy, and nothing here runs it or tries again.
  async fixFinding(finding) {
    if (this.isBusy(FIX_KEY)) {
      new import_obsidian5.Notice("A Fix is already being worked on.");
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
      new import_obsidian5.Notice("Open a job's CONTEXT.md note first. A job is a folder named by its date inside docs/jobs/.");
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
    return leaf;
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
var LeanGateSettings = class extends import_obsidian5.PluginSettingTab {
  constructor(app, plugin) {
    super(app, plugin);
    this.plugin = plugin;
    // What the last import said. Kept here because pressing the button draws the page again.
    this.imported = "";
  }
  display() {
    const { containerEl } = this;
    containerEl.empty();
    new import_obsidian5.Setting(containerEl).setName("Where lean-gate is").setDesc("The lean-gate file, bin/lean-gate, inside the lean-gate folder. Leave this empty to use the copy Claude Code keeps in your .claude folder.").addText(
      (text) => text.setPlaceholder("E:/tools/lean-gate/bin/lean-gate").setValue(this.plugin.options.leanGate).onChange(async (value) => {
        this.plugin.options.leanGate = value.trim();
        await this.plugin.saveSettings();
      })
    );
    new import_obsidian5.Setting(containerEl).setName("Git Bash").setDesc("The bash.exe that runs lean-gate on Windows. Leave this empty to look for Git for Windows in its usual places.").addText(
      (text) => text.setPlaceholder("C:/Program Files/Git/bin/bash.exe").setValue(this.plugin.options.bash).onChange(async (value) => {
        this.plugin.options.bash = value.trim();
        await this.plugin.saveSettings();
      })
    );
    const answer = containerEl.createDiv({ cls: "lean-gate-note", attr: { role: "status", "aria-live": "polite" } });
    new import_obsidian5.Setting(containerEl).setName("Check").setDesc("Asks lean-gate which helpers it knows. Nothing is changed.").addButton(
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
    this.chatSection();
  }
  // The chat's settings. A change is kept at once in memory (the host reads it from there) and written to data.json a moment later.
  chatSection() {
    const { containerEl } = this;
    const { chatSettings: s, chatHost: host } = this.plugin;
    const save = () => this.plugin.persist();
    new import_obsidian5.Setting(containerEl).setName("Chat").setHeading();
    containerEl.createEl("p", { cls: "lean-gate-muted", text: "A chat agent is a program that runs on this computer when a chat starts. API keys are kept in Obsidian's secret storage, never in the vault." });
    new import_obsidian5.Setting(containerEl).setName("Chat agent to start with").addDropdown((drop) => {
      for (const a of host.agents()) drop.addOption(a.id, a.name);
      drop.setValue(host.defaultAgentId()).onChange((value) => {
        s.defaultAgent = value;
        save();
      });
    });
    new import_obsidian5.Setting(containerEl).setName("Pay with").setDesc("Account is the chat agent's own sign-in. API key is the key set below, paid per use.").addDropdown(
      (drop) => drop.addOption("account", "Account").addOption("api", "API key").setValue(s.defaultPool).onChange((value) => {
        s.defaultPool = value === "api" ? "api" : "account";
        save();
      })
    );
    new import_obsidian5.Setting(containerEl).setName("Send the open note after (seconds)").setDesc("When a note has stayed open this long and the chat is waiting, its path is sent to the chat. 0 means never.").addText((text) => {
      text.inputEl.type = "number";
      text.inputEl.min = "0";
      text.setValue(String(s.noteDelaySec)).onChange((value) => {
        const seconds = Number(value);
        if (value.trim() === "" || !Number.isFinite(seconds) || seconds < 0) return;
        s.noteDelaySec = Math.min(3600, seconds);
        host.setNoteDelay(s.noteDelaySec);
        save();
      });
    });
    new import_obsidian5.Setting(containerEl).setName("Claude app sessions folder").setDesc("Read only. Where the Claude desktop app keeps its session records, so those sessions are in the list too. Empty leaves them out.").addText(
      (text) => text.setPlaceholder(APP_RECORDS_DEFAULT).setValue(s.appRecordsDir).onChange((value) => {
        s.appRecordsDir = value.trim();
        save();
      })
    );
    new import_obsidian5.Setting(containerEl).setName("Path to claude.exe").setDesc("The native claude.exe the Claude Code chat runs. Empty looks for it on the PATH, then in .local/bin.").addText(
      (text) => text.setPlaceholder(defaultClaudeExe()).setValue(s.claudeExe).onChange((value) => {
        s.claudeExe = value.trim();
        save();
      })
    );
    new import_obsidian5.Setting(containerEl).setName("Chat agents").setHeading();
    new import_obsidian5.Setting(containerEl).setName("Import from Agent Client").setDesc("Copies the command, arguments and on/off switch of each agent from the Agent Client plugin's settings in this vault. Its keys and environment are not copied.").addButton(
      (button2) => button2.setButtonText("Import").onClick(async () => {
        this.imported = await host.importFromAgentClient();
        new import_obsidian5.Notice(this.imported);
        this.display();
      })
    );
    containerEl.createDiv({ cls: "lean-gate-note", text: this.imported, attr: { role: "status", "aria-live": "polite" } });
    for (const agent of s.chatAgents) this.agentRows(agent);
  }
  // One chat agent: its switch, and, while it is on, its command, arguments, pools, daily API limit and API key.
  agentRows(a) {
    const { containerEl } = this;
    const { chatSettings: s, chatHost: host } = this.plugin;
    const save = () => this.plugin.persist();
    new import_obsidian5.Setting(containerEl).setName(a.name).setDesc(a.enabled ? `Runs ${[a.command, ...a.args].join(" ")}` : "Switched off.").addToggle(
      (toggle) => toggle.setValue(a.enabled).onChange((on) => {
        a.enabled = on;
        save();
        this.display();
      })
    );
    if (!a.enabled) return;
    new import_obsidian5.Setting(containerEl).setName(`${a.name}: command`).addText(
      (text) => text.setValue(a.command).onChange((value) => {
        a.command = value.trim();
        save();
      })
    );
    new import_obsidian5.Setting(containerEl).setName(`${a.name}: arguments`).setDesc("Separated by spaces.").addText(
      (text) => text.setValue(a.args.join(" ")).onChange((value) => {
        a.args = value.split(/\s+/).filter((x) => x !== "");
        save();
      })
    );
    const kept = configOf2(s.chatConfig, a.id);
    const none = Object.keys(kept).length === 0;
    new import_obsidian5.Setting(containerEl).setName(`${a.name}: remembered model and settings`).setDesc(none ? "Nothing yet. Pick a model in the chat header, and the next new chat starts with it." : `New chats start with: ${configWords(kept)}. A session you resume keeps its own.`).addButton(
      (button2) => button2.setButtonText("Forget").setDisabled(none).onClick(() => {
        s.chatConfig = withoutConfig(s.chatConfig, a.id);
        save();
        this.display();
      })
    );
    if (a.keyVars.length === 0) return;
    new import_obsidian5.Setting(containerEl).setName(`${a.name}: pays with`).setDesc(`The API key is given to the agent as ${a.keyVars[0] ?? "its key variable"}, and only on the API key pool.`).addDropdown(
      (drop) => drop.addOption("account", "Account only").addOption("api", "API key only").addOption("both", "Account and API key").setValue(a.pools.length > 1 ? "both" : a.pools[0] ?? "account").onChange((value) => {
        a.pools = value === "both" ? ["account", "api"] : value === "api" ? ["api"] : ["account"];
        save();
        this.display();
      })
    );
    if (!a.pools.includes("api")) return;
    new import_obsidian5.Setting(containerEl).setName(`${a.name}: daily API limit (USD)`).setDesc("Past this much spent today, every API turn is refused (yours and the note context) until tomorrow or until you raise it. A turn already running is not cut off: its price is known only when it ends, so one long turn can go past the limit. Empty means no limit.").addText((text) => {
      text.inputEl.type = "number";
      text.inputEl.min = "0";
      const cap = capOf(s.capUsd, a.id);
      text.setPlaceholder("No limit").setValue(cap === void 0 ? "" : String(cap)).onChange((value) => {
        const usd = Number(value);
        s.capUsd = withCap(s.capUsd, a.id, value.trim() !== "" && Number.isFinite(usd) && usd > 0 ? usd : 0);
        save();
      });
    });
    const store = host.hasSecretStore();
    const state = () => !store ? "This version of Obsidian has no secret storage (it needs 1.11.4 or later), so a key cannot be set." : host.hasKey(a.id) ? "key set" : "no key";
    const key = new import_obsidian5.Setting(containerEl).setName(`${a.name}: API key`).setDesc(state());
    key.addButton(
      (button2) => button2.setButtonText("Set API key").setDisabled(!store).onClick(async () => {
        const value = await ask(this.app, {
          title: `API key for ${a.name}`,
          lines: ["The key is kept in Obsidian's secret storage, not in the vault, and is shown nowhere. Save the field empty to remove the key."],
          input: { label: "API key", value: "", secret: true },
          yes: "Save"
        });
        if (value === void 0) return;
        try {
          host.setKey(a.id, value);
          key.setDesc(state());
        } catch (error2) {
          new import_obsidian5.Notice(error2 instanceof Error ? error2.message : "The key could not be saved.");
        }
      })
    );
  }
};
