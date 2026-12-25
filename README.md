# 墨池 Inkwell

本地优先的个人记录系统：笔记、金词金句、任务、收藏稍后读——所有内容都在你自己的磁盘上。

纯 Markdown + SQLite，无账号、无云端、无依赖服务。`data/` 目录就是全部数据：复制它，就完成了全量备份。

## 快速开始

要求：Node.js ≥ 20，[pnpm](https://pnpm.io)（`corepack enable` 后可用）。

```bash
pnpm i        # 安装依赖
pnpm seed     # 生成示例内容（幂等，已有数据会跳过）
pnpm dev      # 启动，访问 http://127.0.0.1:3000
```

生产构建：`pnpm build && pnpm start`。

## 开机自启动（Windows）

登录后自动启动本地服务（无需管理员权限）：

```powershell
powershell -ExecutionPolicy Bypass -File scripts\install-autostart.ps1
```

- 注册当前用户的「登录时」计划任务 `墨池 Inkwell 本地服务`，调用 `scripts\start-server.ps1`
- 启动器先检测 `127.0.0.1:3000` 是否已监听：已在监听则跳过（避免与手动 `pnpm dev/start` 冲突），否则隐藏窗口启动 `next start -p 3000 -H 127.0.0.1`
- 日志写入 `data\logs\`（`launcher.log` / `server.out.log` / `server.err.log`）
- 移除自启动：`powershell -ExecutionPolicy Bypass -File scripts\uninstall-autostart.ps1`

## 功能

| 模块 | 说明 |
| --- | --- |
| **笔记** | 独立笔记流，`[[双链]]` 互联，按标签过滤，置顶 |
| **金词金句** | 随手记下打动你的词与句，带出处与标签，可置顶、复制、编辑，支持全局搜索 |
| **任务** | 看板视图（今天 / 本周 / 全部 / 已完成），快速添加支持自然语言日期（「周五」「下周三」），可关联笔记 |
| **收藏** | 粘贴 URL 即存（断网也能存），在线时自动抓取标题 / 描述 / favicon；状态流 收件箱 → 阅读中 → 已读 → 归档；每条收藏可写纸面阅读笔记，`==双等号==` 标高亮 |
| **搜索** | 全文搜索（SQLite FTS5 trigram），覆盖笔记、金句、任务、收藏 |
| **设置** | 外观主题（深色 / 浅色 / 暖星云 / 樱花粉 / 跟随系统）、索引重建、zip 备份导入导出 |
| **命令面板** | ⌘K 全局搜索内容 + 快速执行动作 |

## 快捷键

macOS 上 `⌘` = Cmd；Windows / Linux 上对应 `Ctrl`。

| 快捷键 | 作用 |
| --- | --- |
| `⌘ K` | 命令面板（搜索 + 全部动作） |
| `⌘ ⇧ ?` | 快捷键帮助 |
| `⌘ B` | 折叠 / 展开侧栏 |
| `⌘ S` | 保存当前编辑器（也会自动保存） |
| `⌘ ⇧ H` | 给选中文字上高亮（阅读笔记） |
| `[[` | 编辑器中触发双链补全 |
| `Esc` | 关闭浮层 / 退出补全 |

## 数据与备份

```
data/
├── content/     # 全部 Markdown（notes/）
├── app.db       # SQLite：金句、任务、收藏、双链索引、全文搜索
└── uploads/     # 网页 favicon 等附件
```

- **备份**：复制整个 `data/` 目录；或在「设置 → 备份与恢复」导出一个 zip 快照。
- **恢复**：解压 / 导入 zip（合并式：同名文件覆盖，数据库按主键合并），或直接把内容放回 `data/`。
- **迁移**：把 `data/` 拷到新机器的同一位置即可。
- Markdown 文件被外部工具（如 Obsidian）修改后，在「设置 → 索引」点重建即可同步 SQLite 索引。

## 写作语法

- `[[页面标题]]` — 双链（编辑器中输入 `[[` 有补全；不存在的目标可点击创建笔记）
- `==高亮==` — 纸面高亮（阅读笔记）
- 工具条「插入日期」— 选择日期后以「2026年12月25日」这样的中文日期插入正文
- `# 标签`（frontmatter `tags`）— 笔记 / 收藏的标签
- `- [ ]` / `- [x]` — 任务清单

## 开发

```bash
pnpm test    # vitest 单元测试（日期、双链、搜索、收藏、zip）
pnpm lint    # eslint
pnpm build   # 生产构建
pnpm seed    # 重新生成示例内容
pnpm reindex # 扫描 data/content 重建 SQLite 索引（外部工具改文件后用）
```

性能提示：`pnpm dev` 按需编译，重启后每个路由首次访问要现编译（数秒一次），属开发模式正常行为；日常使用建议 `pnpm build && pnpm start`，笔记列表已预取详情页，点击即开。

技术栈：Next.js 15（App Router, Server Actions）、React 19、Tailwind CSS 4、TipTap 3 + tiptap-markdown、better-sqlite3（FTS5）、zod、vitest。零运行时外部依赖，编辑器内容序列化为纯 Markdown 存储。

## 目录速览

```
src/
├── app/            # 路由（(shell) 布局 + 各页面 + API 导出）
├── components/     # shell / notes / tasks / bookmarks / settings …
├── lib/            # content、db、indexer、markdown 扩展、actions（Server Actions）
└── scripts/        # seed.ts 示例内容、reindex.ts 索引重建
```
