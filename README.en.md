# Claude Gateway Sidebar

[简体中文](README.md)

An independently maintained Chrome extension compatible with a local Gateway configured in Claude Desktop 3P on macOS. It can attach tabs, screenshots, local text files, Cowork project context, and Claude Code skills to chats. This project is unaffiliated with Anthropic.

## Install on macOS

1. Download the ZIP from the [latest release](https://github.com/ai-freer/claude-gateway-sidebar/releases/latest) and extract it to a folder you plan to keep.
2. In Terminal, change to that folder and run `/usr/bin/python3 -I native_host.py --install`. If macOS asks to install Command Line Tools, do so and rerun the command.
3. In Google Chrome 116 or later, open `chrome://extensions`, enable Developer mode, click **Load unpacked**, and choose the folder containing `manifest.json`.
4. Open the sidebar from the toolbar on a regular web page. Use **Refresh models and projects** after changing the active Gateway configuration.

The connector reads the profile applied under `~/Library/Application Support/Claude-3p/configLibrary/`. It supports local HTTP loopback Gateways exposing the Anthropic Messages API, using static Bearer or `x-api-key` authentication where required. A standard Claude sign-in, a remote HTTPS endpoint, and enterprise SSO are outside the current compatibility scope.

Cowork discovery relies on internal Desktop directory layouts, which can vary by release. Claude Code uses the documented default `~/.claude/projects/` transcript directory and `~/.claude/skills/` directory. An alternate `CLAUDE_CONFIG_DIR` works when it is present in the native host environment. The [Chinese README](README.md#路径兼容性) lists the exact paths and the update and uninstall steps.

The first-run sidebar offers manual-only page sharing. Automatic sharing is enabled by default until you opt out. The extension sends selected context to your local Gateway, which may forward it to your chosen model provider. Chrome stores chats and some text attachments locally.

Project-owned code is [MIT licensed](LICENSE). The Claude name and Spark belong to Anthropic. Third-party marks are outside the scope of the MIT license.
