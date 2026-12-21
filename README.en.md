# Relay Room · Multi-agent chat for DeepSeek Harness

[简体中文](README.md) · English · [Details (ZH)](docs/DETAIL.md) · [MIT license](LICENSE)

Run multi-agent group chats inside a DeepSeek Harness (DSH) workspace. Each member runs in its own native DSH session and model. Import branches from ordinary conversations into new or existing groups, customize persistent group templates, or ask AI in ordinary sessions to create groups and design templates via native tools. The plugin UI is primarily in Chinese; labels below match the on-screen controls.

## Install

Open a workspace and configure at least one model in DSH. Declared compatibility: `0.3.0-rc.2 || ^0.3.0-rc.4` (developed on Windows DSH Desktop `0.3.0-rc.4`). Models and provider credits are supplied by DSH.

```sh
# Install from GitHub
dsh plugin add github:zl0125/dsh-plugin-relay-room

# Or install from npm
dsh plugin add dsh-plugin-relay-room
```

Alternatively, [download the source](https://github.com/zl0125/dsh-plugin-relay-room/archive/refs/heads/master.zip), extract it to a permanent folder, then open **Plugins → Add plugin** and choose the folder containing `cordis.patch.yml`. Enable **Relay Room** (no build step required for installation).

## Core Workflows

### 1. Create a group from a workspace or template
- Right-click any workspace → **新建群聊** (auto-enables the workspace and opens the create form) or **管理群聊** (opens the workspace overview panel).
- In the overview panel, click **＋ 新建群聊** or **从模板 / 已有群建群**.
- **Editable templates**: 4 built-in templates (**多模型讨论**, **代码评审团**, **方案辩论组**, **写作与审校**) support adding, editing, deleting, resetting to defaults, and saving any form as a template. Leave a template member's provider/model empty to auto-assign diverse available models, or pin a specific model and reasoning effort.
- **Clone existing room**: reuse members, models, efforts, and hints from an existing group without copying chat history or private sessions.

### 2. Import ordinary conversation branches
- Right-click any completed ordinary session (or its header) → **AI 群聊 ▸**:
  - **新建群聊（导入当前对话分支）**: start a new group with a native fork of the current conversation as the first member.
  - **导入分支到已有群聊…**: choose any active group (same workspace or cross-workspace), customize the nickname, and import in one step.
- You can also import branches inside **新建群聊 → ＋ 导入对话分支** or **群聊管理 → 添加成员 → 导入普通对话分支**.
- Branch imports create an independent native session fork; the original ordinary conversation is never modified or deleted when removing members or dissolving the group.

### 3. Native AI tools (`relay_room_create` & `relay_room_templates`)
- **`relay_room_create`** (ordinary workspace sessions): ask AI in natural language to open a group, pick models, and start a discussion. The tool presents the plan, public topic, and a one-time confirmation phrase (`确认群聊操作 ...`); execution only starts after you reply with the phrase, and the new group syncs automatically into the workspace sidebar. Also supports `send`, `add`, `remove`, `results`, `pause`, `resume`, and `stop`.
- **`relay_room_templates`** (ordinary and other non-internal sessions; suspended during automated group turns): ask AI to `list`, `save`, `delete`, or `reset` group templates directly in conversation without invoking any group member models.

### 4. Try a two-member review
1. Open the group from the workspace list. Click the mode button, choose **仅聊天** (chat only) and **独立回答** (independent answers). Send `@A @B Each suggest one risk in releasing a plugin without testing the packed archive. Reply once.`
2. Switch to **自由讨论** (open discussion) and send `@A @B Compare your suggestions and agree on one acceptance test.` Set time, turn, and message limits in **群设置 → 协作** before longer runs.
3. Click a member's avatar to open their private session (use the top-bar `← 群聊 / 私聊` switcher to return). Click a nickname in chat to mention them publicly.

### 5. Member removal, history & room dissolution
- Removing a member with private sessions or clicking **解散群聊** always opens a unified 3-option dialog:
  1. Delete private sessions (irreversible),
  2. Keep private sessions and show them as normal conversations in the workspace, or
  3. Bind private sessions to the workspace and archive them.
- Removed members appear under **历史成员**, supporting **进入私聊** (including unarchiving archived DMs), **重新加入**, and **删除用户** (permanently deletes the historical member entry and frees the nickname while keeping public chat history and released sessions intact).

## Permissions, cost and data

- Native tools default to **允许执行** (`execute`). Members can edit files or access resources according to their own DSH session permissions. Switch to **仅聊天** or **只读检查** when you do not want edits. Independent answers isolate replies within the round, not the filesystem.
- Each member's visible context is sent to its configured provider. Private messages are not auto-broadcast, but they share the member's session and may influence later public replies.
- Add `.relay-room/` to `.gitignore` in every workspace. Encrypted records rely on local key material; copying the project directory alone is not a full backup.

## Development

Client modules live in `client/` and bundle into the committed `client.js` via zero-dependency `scripts/build-client.mjs`.

```sh
npm run build:client
node scripts/build-client.mjs --check
npm test
npm pack --dry-run
```

Update the `files` allowlist in [package.json](package.json) when adding runtime files or screenshots. For [bug reports](https://github.com/zl0125/dsh-plugin-relay-room/issues), include DSH version, chat mode, and minimal reproduction steps, and redact credentials, local paths, and private content.
