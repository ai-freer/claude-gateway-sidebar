# Claude Gateway Sidebar

一个第三方兼容的 Chrome 扩展。在 macOS 上把浏览器侧栏连接到 Claude Desktop 3P 当前使用的本机 Gateway。可引用网页、截图、本地文本文件、Cowork 项目和 Claude Code Skills。这个项目由个人维护，与 Anthropic 无隶属关系。

[下载最新版本](https://github.com/ai-freer/claude-gateway-sidebar/releases/latest) · [English](README.en.md)

## 安装

需要 macOS、Google Chrome 116 或更新版本、`/usr/bin/python3`，以及已在 Claude Desktop 3P 应用的 Gateway 配置。当前连接器要求 Gateway 在本机通过 HTTP 回环地址提供 Anthropic Messages API，支持静态 Bearer 或 `x-api-key`，也可用于无需凭据的本机 Gateway。先在 Claude Desktop 确认该 Gateway 能正常对话。普通 Claude 登录、直接的远程 HTTPS Gateway 和企业 SSO 不在当前支持范围内。

1. 从 Releases 下载 `claude-gateway-sidebar-<版本>.zip`，解压到会长期保留的位置。也可以下载源码 ZIP 或 clone 本仓库。
2. 在 Terminal 输入 `cd `，把刚解压的文件夹拖到 Terminal，再回车。运行：

   ```sh
   /usr/bin/python3 -I native_host.py --install
   ```

   如果 macOS 提示安装 Command Line Tools，安装完成后重跑命令。
3. 打开 `chrome://extensions`，开启「开发者模式」，点「加载已解压的扩展程序」，选择含 `manifest.json` 的同一文件夹。
4. 在普通网页上打开工具栏里的 **Claude Gateway Sidebar**。模型列表来自当前 Desktop Gateway 配置。模型列表为空时，先确认 Gateway 正在运行，再从侧栏菜单刷新。

## 在 Claude Desktop 继续

侧栏收到回复后，点对话标题 → **在 Claude Desktop 继续**。Cowork 会打开新任务草稿，Code 会打开 Code 草稿。你可以先在侧栏输入下一条追问，留在输入框里，再一起带到桌面检查、编辑并发送。

草稿会带上最近问答、已共享且仍保留的文字资料，以及所选项目和 Skills 的名称。长内容会标出省略处。截图仅保留文字记录，工作目录和模型可在桌面选择。发送后会建立新的桌面对话；侧栏历史独立保存在 Chrome 中。如果桌面已有未发送的草稿，请检查合并后的文字。

## 路径兼容性

| 用途 | 当前读取位置 | 兼容范围 |
| --- | --- | --- |
| Gateway 聊天 | `~/Library/Application Support/Claude-3p/configLibrary/_meta.json` → `<应用中的配置 UUID>.json` | 在开发机和第三方 Gateway 部署文档中均可见。Anthropic 的 3P 部署文档未把这个本机配置库定义为公共接口。企业 MDM、SSO 和其他 3P 配置方式可能不产生这个文件。 |
| Cowork 项目和 Skills | 在 `~/Library/Application Support/Claude-3p/local-agent-mode-sessions/` 下匹配 `*/*/spaces.json`、`*/*/cowork_plugins/` 和 `skills-plugin/*/*/skills/` | 通配符替代账户、组织等动态目录名，根目录、层数和数据格式来自客户端内部实现。读不到项目或 Skills 时，仍可用 Gateway 聊天。 |
| Claude Code 本地会话和个人 Skills | `~/.claude/projects/*/*.jsonl`、`~/.claude/skills/*/SKILL.md` | Anthropic 文档列出了默认根目录。Native Host 在能读取 `CLAUDE_CONFIG_DIR` 环境变量时也使用该目录。只在 Terminal 里导出的变量通常不会传给从 Dock 启动的 Chrome。 |
| Claude Code 其他项目线索和插件 | `~/.claude.json` 的 `projects`、`~/.claude/plugins/installed_plugins.json`、Desktop 3P 的 `claude-code-sessions/**/*.json` | 具体 JSON 字段和 Desktop 会话元数据格式可能随客户端版本变化。扩展只从日志提取项目工作目录，不导入历史对话。 |

参考：[Claude Desktop Gateway 部署](https://claude.com/docs/third-party/claude-desktop/gateway) · [已公开的 macOS 3P 配置库示例](https://github.com/databricks/unity-gateway/blob/main/docs/claude-desktop.md) · [Claude Code 会话文档](https://code.claude.com/docs/en/how-claude-code-works#work-with-sessions) · [Claude Code 配置目录](https://code.claude.com/docs/en/claude-directory)

## 网页、文件与数据

- 侧栏首次会提示选择网页共享方式。当前默认是随发送附上正在看的普通网页。选择「只在我手动添加时共享」后，可用 `@` 或 `+` 显式添加页面，或在设置中改回自动共享。发送前可在输入框上方检查并移除共享标签页。已排除的网站仍可手动添加。
- 安装时会申请网站访问权，以便引用当前页或其他标签页及处理用户确认的网页操作。书签、历史、标签组名称和通知按需另行授权。可在 Chrome 的扩展详情里限制可访问的网站。
- 网页正文、截图、选中的本地文件和项目上下文会随消息交给本机 Gateway，Gateway 可能把这些内容转发给你选用的模型服务。扩展在当前 Chrome 配置本地保存对话及部分文字附件。截图只在附加的当轮发送。
- 选中的项目和 Skill 以文本形式传递。扩展不运行 Skill 脚本、Claude Code 命令或 Cowork Connectors。网页操作可预览，并由用户逐步确认。网页自身可能在操作后自动保存。
- Gateway 凭据由本机 Python 连接器直接读取和使用。安装程序只在当前用户下注册连接器。

## 更新和卸载

从 0.13.0 升级到 0.13.1 时，把新版文件覆盖到 Chrome 当前加载的原文件夹，以便保留侧栏历史。在该文件夹重新运行上面的安装命令更新本机连接器，再到 Chrome 扩展详情点「重新加载」。扩展以开发者模式安装，更新由你手动下载。

卸载时，从 `chrome://extensions` 移除此扩展，再按需删除以下两项：

- `~/Library/Application Support/Claude Gateway Sidebar/`
- `~/Library/Application Support/Google/Chrome/NativeMessagingHosts/io.github.ai_freer.claude_gateway_sidebar.json`

## 开发

扩展无需构建。运行 `python3 -B -m unittest discover -p test_native_host.py` 验证 Native Host。

项目自有代码采用 [MITNC v1.0](LICENSE)（MIT + NO CLAUDE License，`SPDX-License-Identifier: LicenseRef-MITNC-1.0`）许可证。完整文本见 [LICENSE](LICENSE) 或 [MITNC v1.0](https://github.com/the-shop/mitnc/blob/v1.0/LICENSE)。Claude 名称和 Claude Spark 标志归 Anthropic 所有。界面中的 Spark 源自 [Anthropic 媒体素材](https://www.anthropic.com/press-kit)，第三方标志不属于本项目的 MITNC 授权范围。
