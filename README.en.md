# Relay Room · Multi-agent chat for DeepSeek Harness

[简体中文](README.md) · English · [MIT license](LICENSE)

Ask two models to review the same design independently, then let them compare their findings in one workspace. Each member has a separate native DSH session. The plugin interface is primarily in Chinese; the labels below match the controls.

![A shared conversation with two AI members in the sidebar](docs/screenshots/chat.png)

## Install

Open a workspace and configure at least one model in DSH. The declared host range is `0.3.0-rc.2 || ^0.3.0-rc.4`. Development used DSH Desktop `0.3.0-rc.4` on Windows. Models and provider credits are not included.

In the CLI profile you actually use, run:

```sh
dsh plugin add github:zl0125/dsh-plugin-relay-room
```

Alternatively, [download the source](https://github.com/zl0125/dsh-plugin-relay-room/archive/refs/heads/master.zip), extract it to a permanent location, then choose **Plugins → Add plugin** and select the folder containing `cordis.patch.yml`. Enable **Relay Room**. No compilation is needed. If prompted, finish ongoing work before restarting DSH.

## Try a two-member review

1. Right-click the workspace → **AI 群聊 · 开启与管理**. Enable group chat, choose **新建群聊**, and add members `A` and `B`. They can use the same model.
2. Open the group from the workspace list. Choose **更多 → 纯群聊** (chat only) and **独立分析** (independent analysis). Send `@A @B Each suggest one risk in releasing a plugin without testing the packed archive. Reply once.`
3. Switch to **自由讨论** (open discussion). Ask `@A @B Compare your suggestions and agree on one acceptance test.` Set time, turn and message limits before starting longer discussions.

Click a member's avatar to open their session. Click a nickname to mention them publicly. The sidebar lets you search messages, manage files, set goals and review shared decisions.

## Permissions, cost and data

- Native tools are enabled by default. Members can modify files and, depending on DSH permissions, access resources outside the workspace. Independent answers do not isolate files. Stopping a discussion does not undo changes.
- DSH sends each member's context and selected materials to its configured provider. Multiple turns may incur separate charges. Private messages are not automatically broadcast, but they share the member's session and may influence later public responses.
- Exclude `.relay-room/` from version control in every workspace. Encrypted records and attachments need local key material; copying the project alone is not a complete backup. Disabling the plugin keeps the data. Archive a group to preserve sessions; dissolving it can delete private conversations.

## Development

Run `npm test` and `npm pack --dry-run` from the repository root. Include new runtime modules in the package allowlist. For [bug reports](https://github.com/zl0125/dsh-plugin-relay-room/issues), include the host version, chat mode and minimal reproduction. Redact credentials, local paths and private messages.
