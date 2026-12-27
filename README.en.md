# Relay Room · Multi-agent chat for DeepSeek Harness

[简体中文](README.md) · English · [Details (ZH)](docs/DETAIL.md) · [MIT license](LICENSE)

Run autonomous multi-agent group chats inside a DeepSeek Harness (DSH) workspace. Each member runs in its own native DSH session, model, and native agent preset. Starting in **v0.2.0**, Relay Room removes the external routing model and fixed response modes: members read messages directly and decide whether to speak, stay silent (`relay silent` / `[SILENT]`), watch follow-up events (`watch`), wait for named deliverables (`wait`), claim working scopes (`claim`), create/update group goals, announcements, and shared memory (`goal_set` / `set_room_info` / `memory_add`, with no weakening of existing restrictions), delegate/review, or ask the human (`request_human`). The plugin UI is primarily in Chinese; labels below match the on-screen controls.

## Install

Open a workspace and configure at least one model in DSH. Declared compatibility: `0.3.0-rc.2 || ^0.3.0-rc.4 || ^0.4.0-rc.1`. On DSH 0.4, rooms use the main directory of the workspace's default environment. Changing it does not migrate rooms; restore the original main directory to access them again. Models and provider credits are supplied by DSH.

```sh
# Install from GitHub
dsh plugin add github:zl0125/dsh-plugin-relay-room

# Or install from npm
dsh plugin add dsh-plugin-relay-room
```

Alternatively, [download the source](https://github.com/zl0125/dsh-plugin-relay-room/archive/refs/heads/master.zip), extract it to a permanent folder, then open **Plugins → Add plugin** and choose the folder containing `cordis.patch.yml`. Enable **Relay Room** (no build step required for installation).

## Core Workflows

### 1. Autonomous delivery & natural group chat (v0.2.x)
- **No `@` → all participating members**: When you send a message without a leading `@`, every active non-muted member with **参与全员消息** (`participate`) enabled receives it and independently decides whether to reply or stay silent. Mid-message `@` mentions still broadcast to participating members (with a pre-send hint).
- **Leading `@A` / `@all`**: A leading `@member` (optionally prefixed with `请`/`麻烦`/`让`) or `@all` delivers directly to the mentioned member(s) (or all non-muted members for `@all`). Member-authored `@all` does not wake anyone to prevent fan-out storms.
- **Silent termination & anti-loop guard**: Members with no new information stay silent (no empty chat bubble, no error). An adjustable auto-wakeup limit (`autoLimit`, default `50`) pauses runaway loops with one-click continue/adjust/stop.
- **Lightweight composer options**: Toggle **独立作答** (`isolated`) for blind/independent answers (auto-revealed when the batch finishes), **仅记录** (`opinion`) to log a note without waking models, or **暂存多段资料** (`collect` / `start`) to stage multi-part material before starting.
- **Fault isolation**: If one member hits quota, rate-limit, auth, context, or corrupt-session errors, siblings keep running and an inline failure card lets you switch models, retry, reset only that member's session, or skip without losing history or deliverables.

### 2. Create groups, templates & conversation branch imports
- Right-click any workspace → **新建群聊** or **管理群聊**, or open **从模板 / 已有群建群** to manage editable templates or clone an existing roster.
- Right-click any completed ordinary session (including forked/rewound sessions) → **AI 群聊 ▸** to fork it into a new or existing group without modifying the original conversation.
- Configure each member's native DSH **会话模式** (`agentPreset`), model, reasoning effort, individual tool ceiling (`project` / `inspect` / `chat`), and collaboration toggles under **群设置 → 成员权限**.

### 3. Native AI tools (`relay_room_create`, `relay_room_send`, `relay_room_templates`)
- **`relay_room_create`**: Query catalogs/sessions/rooms (`catalog`, `sessions`, `inspect_session`, `room_info`, `results`) and propose group creations or edits (executed after you reply with the one-time confirmation phrase).
- **`relay_room_send`**: Directly send authorized public instructions to an existing group without choosing a mode (full `project` permissions by default; supports `isolated`, `toolPolicy`, and one-shot `notify` result callback when you explicitly ask to be notified).
- **`relay_room_templates`**: List, save, delete, or reset group templates without invoking member models.

### 4. Member removal, dissolution & v1 → v2 migration
- Removing a member or dissolving a group offers a unified 3-option dialog for private sessions: delete, release as ordinary workspace sessions, or bind & archive.
- Existing v0.1.x encrypted rooms are backed up byte-for-byte to `.relay-room/rooms/<roomHash>/backups/` before upgrading in-place to v2; chat history, member sessions, and grants are preserved while stale pending queues/waits are safely cancelled.

## Permissions, cost and data

- Effective tool access is the strictest of room ceiling, message policy, text-level restriction, and member `toolPolicy` (default `project`). Switch to **仅聊天** or **只读检查** when you do not want file edits. When message text triggers a downgrade, the pre-send route hint and policy chip show the effective level and reason.
- Native DSH sessions under `chat` / `inspect` enforce `restrict({ allow: ['relay'] })` and `tools.guard` with audit entries (`已按工具上限拦截`). For external MCP-bridged runtimes (e.g., AGY), DSH cannot strip built-in tools owned by the external runtime itself.
- Add `.relay-room/` to `.gitignore` in every workspace. Encrypted records rely on local key material; copying the project directory alone is not a full backup.

## Development

Client modules live in `client/` and bundle into the committed `client.js` via zero-dependency `scripts/build-client.mjs`.

```sh
npm run build:client
node scripts/build-client.mjs --check
npm test
npm pack --dry-run
```

Update the `files` allowlist in [package.json](package.json) when adding runtime files or screenshots. For [bug reports](https://github.com/zl0125/dsh-plugin-relay-room/issues), include DSH version and minimal reproduction steps, and redact credentials, local paths, and private content.
