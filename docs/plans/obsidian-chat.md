# Claude chat in Obsidian (any chat agent)

Built 2026-12-19 on `nick/obsidian-chat` (reviewed clean in 7 rounds); drafted 2026-12-18, second version. Owner's request: use Obsidian on the desktop in place of the Claude desktop app. The chat must be Claude Code itself (same login, skills, hooks, MCP servers, memory, lean-gate gate), work like the Agent Client plugin so the owner can switch chat agents, and add agent cards, a session list and the usage limits. The phone stays on the Claude app. Grilled with the owner 2026-12-18, rounds 1 to 3 (answers in "Open, with defaults").

Written so a new session can build from it without the chat it came from. Facts it rests on are in "Facts checked 2026-12-18".

## Goal

A chat pane in lean-gate's Obsidian plugin that speaks the Agent Client Protocol (ACP), the protocol the Agent Client plugin uses. Claude Code is the default chat agent, through the official adapter `claude-agent-acp`, which runs the installed `claude.exe`. Any other ACP agent (OpenCode, Codex, Gemini CLI, Kiro, Hermes and the rest of Agent Client's list) is a chat agent the owner can switch to per chat.

Fits PLAN-4.0's "Obsidian first" direction. It does not reverse D43: D43 retired the Claude Code pill and panel inside the Claude app (`hooks/register.tsx`); this adds a face to the Obsidian plugin.

## Decisions (draft)

- **C1. Engine: an ACP client.** Each chat starts its chat agent's command and talks ACP (JSON-RPC over stdin and stdout) with the `@agentclientprotocol/sdk` client library: `initialize`, `session/new`, `session/prompt`, `session/cancel`, `session/load` or `session/resume`, `session/list`, `session/close`. One code path for every chat agent; chat agent extras are read when the agent offers them and ignored when it does not.
- **C2. Chat agents.** A list in the plugin's settings, each with a name, command, arguments, enabled switch and environment variable names (values from the OS environment or Obsidian's secret store, never written in plain text to `data.json`). Seeded with Claude Code (`claude-agent-acp`, `CLAUDE_CODE_EXECUTABLE` set to the native `claude.exe`) and OpenCode (`opencode acp`), the two the owner has enabled in Agent Client, plus Agent Client's other presets switched off. "Import from Agent Client" copies its preset commands and arguments (not its secrets). The chat header has a chat agent picker; changing it starts a new session with that chat agent (an ACP session belongs to one agent).
- **C3. Claude Code is full Claude Code.** Through the adapter: slash commands and skills (`available_commands_update`), modes (default, acceptEdits, auto, plan; `current_mode_update`), model picker where the agent offers config options, MCP servers from the owner's own Claude config, hooks and the lean-gate gate (they run inside `claude.exe`).
- **C4. No Remote Control (owner, 2026-12-18).** Headless Claude Code ignores `--remote-control` and `remoteControlAtStartup` (tested). Obsidian sessions do not reach the phone. Desktop-app sessions keep working on the phone as today.
- **C5. Open note costs nothing by default.** Nothing about the open note is sent unless the owner asks: an "Ask about this note" button, and a setting (off / path only). "Path only" adds `Open note: <path>` (about 15 tokens) to each message; the agent reads the file only if the question needs it. A selection is sent only through the button, as an ACP resource link or text block.
- **C6. Images.** Paste or drop an image into the input: sent as an ACP image content block, only to agents whose `initialize` answer says they take images (the button is greyed out otherwise). Images above about 1568 px on the long side are scaled down in a canvas first. An image dragged from the vault is sent as its path only.
- **C7. Agents as cards.** The Claude adapter announces subagents as child sessions (`subagent_update`, in `acp-subagents.js`) when the client says it supports them in `initialize`. The pane shows one card per child (name, live state, last line, expandable steps), nested under the tool call that started it. Chat agents without subagents simply show none.
- **C8. Permissions and Stop.** `session/request_permission` shows the agent's own options (allow once, allow always, reject) as buttons in the chat. Stop sends `session/cancel`.
- **C9. Limits bar.** The Claude adapter keeps a quota snapshot from Claude Code's `rate_limit_event` and `/usage` data: `quota/status` (asked on open) and `quota/status_update` pushes (in `quota-status.js`). Two bars, 5-hour and 7-day, with a live countdown to each reset, on the chat pane and the session list. No extra tokens. Other chat agents show no bar unless they offer the same.
- **C10. Session list.** One pane listing sessions from every enabled chat agent (`session/list` where the agent supports it), newest activity first, grouped by project folder, with title, chat agent, model, last activity and state. Click to resume (`session/load` or `session/resume`).
  - For Claude Code, the desktop app's sessions appear here too if the adapter's `session/list` returns them (they share `~/.claude/projects/`; B0 checks). Titles from the app's records, read only, never written: `%LOCALAPPDATA%\Claude-Data\claude_pzs8sxrjxfjjc\claude-code-sessions\<account>\<org>\local_<id>.json`, matched by `cliSessionId`. Every field optional; a record that does not parse is skipped and counted; the folder path is a setting with this default.
  - New titles: `HH:MM DD-MM-YYYY Topic` (workspace rule), topic from the first message.
  - Resuming a desktop-app session that is open in the app breaks its transcript: the pane warns when the app record's `lastActivityAt` is under 2 minutes old and asks first.
- **C11. The desktop app does not list Obsidian sessions.** The app lists only sessions it holds its own `local_*.json` record for; there is no import, link handler or API to add one from outside (checked). Writing records into the app's folder is not done (Q3).
- **C12. Browser and terminal** come from Obsidian (its web viewer, the installed `terminal` plugin). Not built here.
- **C13. Processes.** Closing a chat pane ends its agent process; unloading the plugin ends all of them. No orphans.
- **C15. Account, API key, or both, for every chat agent (owner, 2026-12-18).** Each chat agent has up to two ways to pay, chosen per chat:
  - **Account:** the agent's own login (Claude plan, ChatGPT plan for Codex, Google login for Gemini, OpenCode's own model providers). Offered when the agent's `initialize` answer lists an account sign-in in `authMethods`; signing in runs the agent's own login (in the terminal plugin when it needs one), never a password typed into the pane.
  - **API key:** the key variable(s) that chat agent reads (Claude Code `ANTHROPIC_API_KEY`, Codex `OPENAI_API_KEY`, Gemini `GEMINI_API_KEY`, and so on; set per chat agent in settings), value from Obsidian's secret store, never `data.json`, a log or a brief.
  - **Both:** per-chat switch, plus one setting per chat agent, "When the account limit is reached: stop / ask / continue on API" (default from the grill, Q10). Continuing resumes the same session with the key where the agent can (`session/load`), else starts a new one with a short summary.
  - **Guard against paying by accident (the risk found 2026-12-18):** an account chat starts its agent with every key variable of that chat agent, plus `ANTHROPIC_AUTH_TOKEN`, removed from its environment, so a key set in the OS never takes over silently. The chat header always shows the pool the next turn uses (Account / API). The first API turn of each session asks once. An optional daily API spend cap per chat agent (Q11) stops API turns past it until the owner raises it. At startup the plugin warns once if a chat agent's key variable is set in the OS environment.
- **C16. Price (owner, 2026-12-18).** Every turn shows its cost; the chat header shows the session's total; the session list shows today's total per chat agent and pool. Source: the agent's own cost report (Claude Code reports `total_cost_usd` per turn even on the account, as the API-equivalent price; the adapter's usage data carries it; other agents through ACP `usage_update` where they send it). Account turns are labelled "on plan (API price $x)"; API turns "$x from credits". An agent that reports no cost shows tokens only, never a guessed price. Totals are kept in the plugin's data, per day and chat agent, for the spend cap (C15).
- **C17. Chat cache to save tokens (owner, 2026-12-18).** Scope settled in the grill (Q12). Known building blocks: Claude's prompt cache (5-minute or 1-hour lifetime; the adapter's `idle-compaction.js` already reads which one a session got and compacts an idle session before its cache expires), resuming a session instead of starting a new one, and a summary hand-off when switching chat agent.
- **C14. Agent Client stays installed.** Nothing here reads or changes its files beyond the one-time import in C2 (its `data.json` presets, commands and arguments only).

## Facts checked 2026-12-18 (Claude Code 2.1.352, Windows 11)

- Installed: `@agentclientprotocol/claude-agent-acp` 0.118.1 (global npm, `claude-agent-acp` on PATH); OpenCode at `C:\Users\bebog\.local\bin\opencode` (`acp` subcommand). Not installed: `codex-acp`, `gemini`.
- Agent Client 0.13.3 is in the workspace vault (`E:\Claude Sessions\.obsidian\plugins\agent-client`), with Claude Code and OpenCode enabled and 8 more presets off. Its sessions are in its own `sessions/` folder (4 files).
- The adapter's code has: subagent child sessions (`acp-subagents.js`), the quota snapshot (`quota-status.js`), session list, load and resume, slash commands, mode updates, and a check that `CLAUDE_CODE_EXECUTABLE` names a recent native `claude.exe`.
- Headless Claude Code with `--remote-control`, with stream-json input kept open, and with `remoteControlAtStartup: true` in `--settings`: debug log shows `remote=false nonInteractive=true` every time.
- An image sent as a base64 content block to headless Claude Code was answered correctly.
- The desktop app keeps 411 `local_*.json` records; `cliSessionId` points at a transcript in `~/.claude/projects/`. Only 125 of 411 have `recordKind`, so the format changes between versions. No `claude://` handler is registered.

## Shared contract (`obsidian/chat-types.ts`, created by B1, used by B2 and B3)

```ts
export interface ChatAgent { id: string; name: string; command: string; args: string[]; envNames: string[]; enabled: boolean }
export interface Limit { used: number; resetsAt: number; status: string }        // used 0..1, resetsAt unix seconds
export interface Limits { fiveHour?: Limit; sevenDay?: Limit; at: number }
export interface Option { id: string; name: string; kind: string }               // a permission choice, as the agent gave it
export interface Command { name: string; description: string; hint?: string }
export interface Caps { images: boolean; load: boolean; list: boolean; subagents: boolean }
export type ChatEvent =
  | { kind: 'started'; sessionId: string; agent: string; caps: Caps }
  | { kind: 'text'; id: string; child?: string; role: 'agent' | 'user' | 'thought'; text: string }  // child = subagent session id
  | { kind: 'tool'; id: string; child?: string; title: string; status: string; detail?: string }
  | { kind: 'child'; id: string; parentTool?: string; name: string; state: string }
  | { kind: 'ask'; id: string; title: string; options: Option[] }
  | { kind: 'commands'; commands: Command[] }
  | { kind: 'mode'; mode: string; modes: string[] }
  | { kind: 'limits'; limits: Limits }
  | { kind: 'done'; stop: string }
  | { kind: 'error'; message: string }
  | { kind: 'exit'; code: number | null; stderr: string }
export interface Attachment { mediaType: string; base64: string }
export interface Chat {
  send(text: string, images?: Attachment[]): Promise<void>
  answer(askId: string, optionId: string | undefined): void                       // undefined = cancelled
  setMode(mode: string): Promise<void>
  stop(): Promise<void>
  close(): void
  on(listener: (e: ChatEvent) => void): () => void
}
export interface StartOptions { agent: ChatAgent; cwd: string; resume?: string }
export interface SessionRow {
  id: string; agent: string; title: string; cwd: string; lastActivity: number
  fromApp: boolean; archived: boolean; live: boolean
}
```

## Cards (builders: outside, per the gate; each brief attaches `core.md` and `node-typescript.md` from `General/builder-standards/`)

| Card | Files (new unless marked) | Needs | Gate |
|---|---|---|---|
| B0 Probe | `obsidian/probe-acp.mjs` (kept, documented) | nothing | On this PC, against `claude-agent-acp` and `opencode acp`: initialize (prints capabilities), new session, a prompt with an image, a permission request, cancel, `quota/status`, a subagent run (`subagent_update`), `session/list`, and `session/load` of a desktop-app session. Saves the raw JSON-RPC lines as fixtures. Answers Q1, Q2, Q9, and which agents follow the Q14 pointer line, and which report cost (Q9 only once the owner has put an API key in the environment for the probe; the key never goes in the brief) |
| B1 Engine | `chat-types.ts`, `chat.ts` (start the chat agent, ACP client, map to `ChatEvent`, kill on close), `chat-map.ts` (pure: ACP notifications to `ChatEvent`), `chat-map.test.ts`, `chat.io.ts` + `io-check.mjs` (marked: also bundle `chat.io.ts`), `package.json` (marked: add `@agentclientprotocol/sdk`) | B0 | Mapping tests from B0's fixtures pass for both chat agents; `npm test` runs a real Claude Code turn with an image through the adapter and gets `started`, `text`, `limits`, `done` |
| B2 Chat pane | `chat-view.ts`, `styles.css` (marked) | contract only | Chat agent picker, text as Markdown (`MarkdownRenderer`), tools collapsed, subagent cards (C7), permission buttons, Stop, mode switch, slash-command suggestions from `commands`, paste and drop images with downscale (C6), "Ask about this note" (C5), limits bars with countdown (C9). Enter sends, Shift+Enter new line. Lint and type check pass |
| B3 Sessions | `sessions.ts` (merge `session/list` rows with app titles, pure parts tested), `sessions.test.ts`, `sessions-view.ts` | contract only | Tests with sample rows and app records (good, missing fields, broken JSON); pane lists every chat agent's sessions and warns on a recently active app session (C10) |
| B5 Cost, pools and cache | `ledger.ts` (per-turn cost, session and daily totals per chat agent and pool, spend cap check; C15, C16), `answer-cache.ts` (key: question text + note path + note modified time; 24 h; C17), `handoff.ts` (builds the summary prompt for a switch), `ledger.test.ts`, `answer-cache.test.ts` | contract only | Tests: totals and day rollover, hard stop at the cap, cache hit, miss on note change, miss after 24 h; no key or secret ever stored |
| B4 Wiring | `main.ts`, `views.ts` (marked: register the two panes, commands "New chat", "Sessions", ribbon icon), settings (chat agents list with import from Agent Client, default chat agent, default mode, open-note mode, app records folder), the Q14 pointer lines in lean-gate setup (marked; the builder finds the setup code with `lean-gate map`), `docs/MANUAL.md` (marked: a "Chat in Obsidian" section), `docs/HANDOFF.md` (marked) | B1 to B3 | `npm run build`, `npm run lint`, `npm test` and `claude plugin test .` (repo root) pass; in the real Obsidian (TEST vault): Claude Code chat with an image, a subagent card, a permission prompt, Stop, a mode switch, a slash command, switch to OpenCode and chat, resume a desktop-app session, limits bars counting down |

B2, B3 and B5 run at the same time as B1 (they build against the contract). B4 runs after and wires them together.

Builder count for one pass: **6 runs** (B0, then B1 + B2 + B3 + B5 together, then B4), plus one fix round after the Fable review: **7**.

Review (owner, 2026-12-18): no reviews of single cards. One review of the whole product once B4's check passes, by one Fable agent at medium effort: security (starting chat agent commands from settings, keys never in `data.json` or logs, the account-key guard in C15, paths from app records, image sizes), correctness of the ACP mapping, cost and cap arithmetic. Its findings go back to the builders as one fix round, then the lead's check in the real Obsidian again.

Risk of reviewing only at the end, and how it is kept small: each card's gate is mechanical and run by the lead before the next card starts (type check, ESLint with the security rules, the card's tests, the B0 fixtures); B1 to B3 build against the frozen contract above, so a wrong part shows up as a failing type check, not a late surprise; the lead reads every builder reply for the checks `core.md` asks for and sends a card back when one is missing (that is checking, not a review).

## Open, with defaults (for the grill)

| # | Question | Default |
|---|---|---|
| Q1 | Does the adapter send subagents and quota to a client that is not Zed or AIR (`isAirClient`, client capabilities in `initialize`)? | B0 checks which capability flags turn them on and B1 sends those. If quota needs a flag the adapter keeps for its own clients, read `_claude/rateLimit` metadata instead |
| Q2 | Does `session/list` or `session/load` reach sessions started in the desktop app? | B0 checks; if not, the list reads the app records and resumes by `cliSessionId` through `session/load` |
| Q3 | The desktop app listing Obsidian sessions (C11) | Not built. Optional later test, only with the owner's yes: app closed, folder backed up, one record added, check, restore |
| Q4 | Where chats start (cwd) | **Decided (owner, round 2):** the open note's project folder (nearest folder above it with `AGENTS.md` or `CLAUDE.md`), else a folder picker; remembered per chat. Workspace rules for non-Claude chat agents: Q14 |
| Q14 | Workspace rules for non-Claude chat agents | **Decided (owner, round 3):** lean-gate setup adds one pointer line to each chat agent's own global rules file (OpenCode `~/.config/opencode/AGENTS.md`, Codex `~/.codex/AGENTS.md`, Gemini `~/.gemini/GEMINI.md`), with a backup first and only if the line is missing. B0 checks which agents follow it. Claude Code needs nothing: it reads every `CLAUDE.md` from the chat folder up to the drive root |
| Q5 | Open-note setting default (C5) | **Decided (owner, round 1):** a button and a right-click menu item "Ask about this note"; nothing sent meanwhile; once a note has been open 15 seconds without being asked about, its path is sent to the agent on its own as a short context message, only while a chat is open and idle (owner, round 2). The delay is a setting (seconds, or never); switching notes restarts it; the same note is not sent twice in a row |
| Q6 | Archive, star and rename in the session list | **Decided (owner, round 3):** rename and archive for Obsidian sessions only (plugin data); desktop-app sessions read only (resume or view) |
| Q7 | Replace Agent Client or run both | **Decided (owner, round 2):** keep Agent Client on until the new lean-gate version is complete and tested; then the owner switches it off but keeps it installed |
| Q8 | Keeping the adapter current | **Decided (owner, round 3):** lean-gate Health warns when `claude-agent-acp` is older than the version B0 tested, with the update command; it never updates by itself |
| Q10 | When an account limit is reached (C15) | **Decided (owner, round 1):** ask, and propose the next best model to continue with (same chat agent on API, or another chat agent or model); which is "next best" is Q13 |
| Q13 | How the next model is proposed (Q10) | **Decided (owner, round 2):** a list to pick from: every enabled chat agent and pool not at its own limit or spend cap, with its price so far today |
| Q11 | Daily API spend cap (C15) | **Decided (owner, round 1):** a daily cap per chat agent, hard stop: past it API turns are refused until the next day or until the owner raises it |
| Q12 | What the chat cache does (C17) | **Decided (owner, round 1):** all four: keep the prompt cache warm (resume, 1-hour cache where allowed, compact idle chats before expiry), summary hand-off on chat agent switch or long chats, an answer cache on disk, and cache savings shown per turn. Answer cache (owner, round 3): a saved answer is reused only for the exact same question about the same note, the note unchanged since, and under 24 hours old; shown as "cached answer" with an "Ask again" button |
| Q9 | Does resuming an account session with the API key (C15) keep the transcript and tools? | B0 checks: one turn on the account, resume the same session id with the API key, one more turn |

## Not in scope

Remote Control and the phone (C4). Artifacts. A built-in browser or terminal (C12). Writing the desktop app's records (C11). Obsidian mobile. Changing Agent Client (C14).
