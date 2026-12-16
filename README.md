# Isle 屿

本地优先的个人知识系统：Wiki 双链、笔记、日记、任务、习惯、收藏稍后读——所有内容都在你自己的磁盘上。

纯 Markdown + SQLite，无账号、无云端、无依赖服务。`data/` 目录就是全部数据：复制它，就完成了全量备份。

## 快速开始

要求：Node.js ≥ 20，[pnpm](https://pnpm.io)（`corepack enable` 后可用）。

```bash
pnpm i        # 安装依赖
pnpm seed     # 生成示例内容（幂等，已有数据会跳过）
pnpm dev      # 启动，访问 http://127.0.0.1:3000
```

生产构建：`pnpm build && pnpm start`。

## 功能

| 模块 | 说明 |
| --- | --- |
| **Wiki 知识库** | 目录树 + 纸面编辑器，`[[页面标题]]` 双链，不存在的目标可点击创建；别名与标签 |
| **笔记** | 独立笔记流，按标签过滤 |
| **日记** | 按月日历，每日一页（`journal/2026/2026-12-17.md`），模板可自定义 |
| **任务** | 看板视图（今天 / 本周 / 全部 / 已完成），快速添加支持自然语言日期（「周五」「下周三」），可关联页面 |
| **习惯** | 每日打卡 + 12 周热力图 + 连续天数 |
| **收藏** | 粘贴 URL 即存（断网也能存），在线时自动抓取标题 / 描述 / favicon；状态流 收件箱 → 阅读中 → 已读 → 归档；每条收藏可写纸面阅读笔记，`==双等号==` 标高亮 |
| **搜索** | 全文搜索（SQLite FTS5 trigram），覆盖页面、笔记、日记、任务、收藏 |
| **命令面板** | ⌘K 全局搜索页面 + 快速执行动作 |

## 快捷键

macOS 上 `⌘` = Cmd；Windows / Linux 上对应 `Ctrl`。

| 快捷键 | 作用 |
| --- | --- |
| `⌘ K` | 命令面板（搜索 + 全部动作） |
| `⌘ ⇧ A` | 快速捕捉（闪念进收件箱） |
| `⌘ ⇧ ?` | 快捷键帮助 |
| `⌘ B` | 折叠 / 展开侧栏 |
| `⌘ S` | 保存当前编辑器（也会自动保存） |
| `⌘ ⇧ H` | 给选中文字上高亮（阅读笔记） |
| `[[` | 编辑器中触发双链补全 |
| `Esc` | 关闭浮层 / 退出补全 |

## 数据与备份

```
data/
├── content/     # 全部 Markdown（wiki/ notes/ journal/ inbox/ templates/）
├── app.db       # SQLite：任务、习惯、收藏、双链索引、全文搜索
└── uploads/     # 网页 favicon 等附件
```

- **备份**：复制整个 `data/` 目录；或在「设置 → 备份与恢复」导出一个 zip 快照。
- **恢复**：解压 / 导入 zip（合并式：同名文件覆盖，数据库按主键合并），或直接把内容放回 `data/`。
- **迁移**：把 `data/` 拷到新机器的同一位置即可。
- Markdown 文件被外部工具（如 Obsidian）修改后，在「设置 → 索引」点重建即可同步 SQLite 索引。

## 写作语法

- `[[页面标题]]` — 双链（编辑器中输入 `[[` 有补全）
- `==高亮==` — 纸面高亮（阅读笔记）
- `# 标签`（frontmatter `tags`）— 页面 / 笔记 / 收藏的标签
- `- [ ]` / `- [x]` — 任务清单

## 开发

```bash
pnpm test    # vitest 单元测试（日期、双链、搜索、习惯、收藏、zip）
pnpm lint    # eslint
pnpm build   # 生产构建
pnpm seed    # 重新生成示例内容
```

技术栈：Next.js 15（App Router, Server Actions）、React 19、Tailwind CSS 4、TipTap 3 + tiptap-markdown、better-sqlite3（FTS5）、zod、vitest。零运行时外部依赖，编辑器内容序列化为纯 Markdown 存储。

## 目录速览

```
src/
├── app/            # 路由（(shell) 布局 + 各页面 + API 导出）
├── components/     # shell / wiki / tasks / habits / bookmarks / settings …
├── lib/            # content、db、indexer、markdown 扩展、actions（Server Actions）
└── scripts/seed.ts # 示例内容生成
```
