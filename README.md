# 知序 Zhixu

知序是一个依托 Obsidian Markdown 的本地个人知识库网页。它保留 Vault 作为唯一事实来源，同时提供更容易进入的收集、学习、研究、关系图与回顾流程。

![知序首页](docs/screenshots/zhixu-dashboard.png)

## 它解决什么问题

- 首页直接回答“今天学什么、上次停在哪里、研究下一步是什么”。
- 将原始材料、知识笔记、研究创作和规则模板组织成 A/B/C/D 流程。
- A 层材料必须经过人工确认才会提炼为 B 层笔记。
- 阅读器支持精确位置恢复、学习状态、高亮、批注和本地 Ollama 问答。
- 关系图支持拖动、筛选、邻居展开和节点跳转。
- 研究页按项目组织论文、问题、实验与输出。
- 可选连接本地 B 站转写助手，用 Qwen 生成视频文字稿。

![知序关系图](docs/screenshots/zhixu-graph.png)

## A/B/C/D 知识流

| 层级 | 作用 | 自动化边界 |
| --- | --- | --- |
| A 原始素材 | 网页、视频、摘录、灵感和 Inbox | 低门槛收集 |
| B 知识提炼 | 标准化概念、摘要、关键词与双向链接 | 机器建议，人工确认 |
| C 创作输出 | 研究问题、实验、项目和正式输出 | 只由人写和修改 |
| D 规则模板 | 提示词、格式规范与操作流程 | 由用户维护 |

知序不会自动改写 Vault 标签或分类，也不会在未经确认时把推荐内容写入知识库。

## 快速开始

需要 Node.js 20 或更高版本。

```powershell
npm install
npm run build
npm start
```

打开 `http://127.0.0.1:43110/`。仓库默认读取自带的 `demo-vault`，其中是完全合成的 Adaptive RAG 示例内容，可以直接体验首页、索引、研究页、阅读器和关系图。

Windows 也可以运行：

```powershell
.\start.ps1
```

## 连接自己的 Obsidian Vault

复制一份本地配置文件 `config.local.ps1`，该文件已经被 `.gitignore` 排除：

```powershell
$env:OBSIDIAN_VAULT_PATH = "D:\Notes\My Obsidian Vault"
$env:PORT = "43110"
```

然后重新运行 `start.ps1`。也可以参考 `.env.example` 直接设置环境变量。

建议先备份 Vault。知序以读取现有 Markdown 为主，涉及学习状态、批注或提炼确认的写入都由明确操作触发。

## 可选：本地 Ollama 问答

先启动 Ollama 并准备模型，然后设置：

```powershell
$env:OLLAMA_URL = "http://127.0.0.1:11434"
$env:OLLAMA_MODEL = "qwen3:4b"
```

在阅读器中选中文字，即可把当前文章、选区与追问上下文发送给本机模型。内容不会上传到远程 AI 服务。

## 可选：B 站视频转写

知序可以连接已有的本地 B 站学习助手：

```powershell
$env:BILIBILI_HELPER_URL = "http://127.0.0.1:8765"
$env:BILIBILI_HELPER_START_SCRIPT = "D:\Tools\bilibili-study-mode\local_helper\start-helper-background.ps1"
$env:BILIBILI_HELPER_TOKEN_PATH = "C:\Users\YourName\AppData\Local\BilibiliStudyHelper\data\pairing-token.txt"
```

助手负责下载和调用本地 Qwen 语音转文字模型；知序负责展示状态、发起任务并把结果放入待确认的收集流程。

## 技术结构

- React + TypeScript + Vite
- Express 本地 API
- Sigma.js + Graphology 关系图
- Obsidian Markdown + YAML frontmatter
- 可选 Ollama 与本地 B 站转写助手

## 开发与检查

```powershell
npm run dev
npm run check
npm run build
node --check server/index.mjs
```

## 隐私说明

公开仓库不包含个人 Vault、课程资料、论文全文、批注、模型文件、配对令牌或绝对路径。`demo-vault` 仅用于演示。请不要提交 `.env`、`config.local.ps1` 或自己的 Vault。

## 项目状态

知序目前面向单人、本地、长期学习场景。推荐系统提供候选内容和可解释依据，但由用户决定是否收集与提炼；它不是无人监管的自动爬取系统。
