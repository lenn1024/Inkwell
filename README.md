# 墨池 Inkwell

本地优先的个人知识与生活记录系统：笔记、诗词歌赋、金词金句、画廊、任务、收藏、开源项目与本地音乐——所有内容都在你自己的磁盘上。

纯 Markdown + SQLite，无账号、无云端、无外部依赖服务。`data/` 目录就是全部数据：复制它，就完成了全量备份。

## 快速开始

要求：Node.js ≥ 20，[pnpm](https://pnpm.io)（`corepack enable` 后可用）。

```bash
pnpm i        # 安装依赖
pnpm seed     # 生成示例内容（幂等，已有数据会跳过）
pnpm dev      # 启动，访问 http://127.0.0.1:3000
```

生产构建：`pnpm build && pnpm start`。

## 本地域名（macOS / Linux）

项目已在 `next.config.ts` 放行本地域名 `inkwell.dxg`，运行一键脚本写入 `/etc/hosts` 并刷新 DNS 后即可通过 `http://inkwell.dxg:3000` 访问：

```bash
bash scripts/setup-local-domain.sh          # 配置 http://inkwell.dxg:3000
bash scripts/setup-local-domain.sh --remove # 移除映射
```

> 若开启了系统代理（如 Shadowrocket / Clash / Surge）与 Fake-IP，请在代理规则中将 `inkwell.dxg` 加入跳过代理与直连列表，或直接使用 `http://inkwell.localhost:3000`。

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

### 记录

| 模块 | 路由 | 说明 |
| --- | --- | --- |
| **笔记** | `/notes` | Markdown 富文本流，`[[双链]]` 补全与反向链接，支持按标签过滤、置顶、图片粘贴上传与工具条插入中文日期 |
| **诗词歌赋** | `/poetry` | 古诗 / 古词 / 古文 / 辞赋 / 元曲典藏雅集；支持「横排雅读」与「宋版竖排古籍分叶」、疑难字与古音多音词自动朱砂注音、遮句背诵模式、题眼名句与笺注赏析、导出高清宣纸书签 PNG，以及 A4/A5 实时打印预览与导出 PDF |
| **金词金句** | `/quotes` | 随手记下打动你的词与句，带出处与标签，可置顶、复制、编辑 |
| **画廊** | `/gallery` | 本地上传 / 拖拽 / 链接抓取图片，自动识别像素尺寸、画幅分类并提取主色调色板，支持灯箱预览、星标与批量管理 |

### 生活

| 模块 | 路由 | 说明 |
| --- | --- | --- |
| **任务** | `/tasks` | 看板视图（今天 / 本周 / 全部 / 已完成），快速添加支持自然语言日期（「周五」「下周三」），支持拖拽排序与关联笔记 |
| **收藏** | `/bookmarks` | 粘贴 URL 即存（断网也能存），在线自动抓取标题 / 描述 / favicon；状态流 收件箱 → 阅读中 → 已读 → 归档；纸面阅读笔记支持 `==高亮==` 摘录与导出 |
| **开源项目** | `/projects` | 粘贴 GitHub 仓库自动抓取语言 / Star / 简介，支持状态跟踪、研究笔记、置顶与导出 |
| **音乐 · 留声** | `/music` | 本地无损音乐工作台（MP3 / FLAC / WAV / M4A / AAC / OGG / OPUS / AIFF）；支持零拷贝关联本机音乐文件夹与拖拽/浏览器上传；黑胶唱盘 / 3D 封面大舞台、60fps 实时音频可视化（声波 / 频谱 / 极光）、Web Audio 3 段声场 EQ、自动联网下载同步 `.lrc` 歌词与 600×600 正版高清专辑封面、跨页面悬浮迷你播放胶囊，并支持 **小爱音箱 / 局域网 DLNA 投屏** 与 **本机蓝牙 / AirPlay 输出切换** |

### 通用

| 模块 | 路由 | 说明 |
| --- | --- | --- |
| **全局搜索 & 命令面板** | `/search` / `⌘ K` | SQLite FTS5 trigram 全文检索 + 短查询 LIKE 降级，覆盖全部 8 类内容与快捷操作 |
| **设置** | `/settings` | 6 套外观主题（典藏双境·宋窑「曜夜建盏 / 天青汝窑」+ 深色 / 浅色 / 暖星云·日落暖杏 / 樱花粉，均支持跟随系统昼夜切换并持久化于 SQLite 重启不丢）、本地数据统计、索引重建、zip 全量备份导出与合并恢复 |

## 快捷键

macOS 上 `⌘` = Cmd，`⌥` = Option；Windows / Linux 上分别对应 `Ctrl` 与 `Alt`。

| 快捷键 | 作用 |
| --- | --- |
| `⌘ K` | 命令面板（搜索 + 全部动作） |
| `⌘ ⌥ N` | 新建笔记并进入编辑 |
| `⌘ ⇧ ?` | 快捷键帮助 |
| `⌘ B` | 折叠 / 展开侧栏 |
| `⌘ S` | 保存当前编辑器（也会自动保存） |
| `⌘ ⇧ H` | 给选中文字上高亮（阅读笔记） |
| `[[` | 编辑器中触发双链补全 |
| `Space` | 音乐页播放 / 暂停 |
| `F` | 音乐页 / 诗词歌赋页进入或退出全屏沉浸模式 |
| `Esc` | 关闭浮层 / 退出全屏 / 取消补全 |

## 数据与备份

```
data/
├── content/          # 全部 Markdown 笔记（notes/）
├── app.db            # SQLite：诗词、金句、画廊、任务、收藏、开源项目、音乐曲库、应用偏好、双链与 FTS5 索引
└── uploads/
    ├── favicons/     # 收藏网页图标
    ├── gallery/      # 画廊原图
    ├── music/        # 浏览器上传的音频文件与 .lrc 歌词
    └── music-covers/ # 哈希去重的专辑高清封面缓存
```

- **备份**：复制整个 `data/` 目录；或在「设置 → 导出快照」导出一个 zip 快照。
- **恢复**：在「设置 → 合并式恢复」导入 zip（同名文件覆盖，数据库按主键合并），或直接把内容放回 `data/`。
- **迁移**：把 `data/` 拷到新机器的同一位置即可。
- Markdown 文件被外部工具（如 Obsidian）修改后，在「设置 → 索引」点重建即可同步 SQLite 索引。
- 通过「关联本地音乐文件夹」导入的音频采用零拷贝直连磁盘流式播放，不重复占用 `data/` 空间。

## 写作语法

- `[[页面标题]]` — 双链（编辑器中输入 `[[` 有补全；不存在的目标可点击创建笔记）
- `==高亮==` — 纸面高亮（阅读笔记）
- 工具条「插入日期」— 选择日期后以「2026年12月25日」这样的中文日期插入正文
- `# 标签`（frontmatter `tags`）— 笔记 / 收藏的标签
- `- [ ]` / `- [x]` — 任务清单

## 开发

```bash
pnpm test    # vitest 单元测试（18 个测试文件，覆盖日期、双链、搜索、收藏、画廊、音乐、歌词/封面抓取、DLNA、诗词注音与打印、zip）
pnpm lint    # eslint
pnpm build   # 生产构建
pnpm seed    # 重新生成示例内容
pnpm reindex # 扫描 data/content 重建 SQLite 索引（外部工具改文件后用）
```

性能提示：`pnpm dev` 按需编译，重启后每个路由首次访问要现编译（数秒一次），属开发模式正常行为；日常使用建议 `pnpm build && pnpm start`，笔记列表已预取详情页，点击即开。

技术栈：Next.js 15（App Router、Server Actions、Turbopack）、React 19、Tailwind CSS 4、TipTap 3 + tiptap-markdown、better-sqlite3（WAL + FTS5 trigram）、Web Audio API、zod、vitest。零外部运行依赖，编辑器内容序列化为纯 Markdown 存储。

## 目录速览

```
src/
├── app/            # 路由（(shell) 布局 + 8 大模块页面 + API 路由 + uploads 静态服务）
├── components/     # shell / notes / poetry / quotes / gallery / tasks / bookmarks / projects / music / settings / palette / ui
├── lib/            # content、db（v1–v12 迁移）、indexer、search、dlna、lyrics/cover-fetch、poetry-pinyin、markdown 扩展、actions
└── styles/         # tokens.css（6 套主题设计令牌单一来源）
scripts/            # seed.ts、reindex.ts、setup-local-domain.sh、Windows 自启动脚本
tests/              # vitest 单元测试
```
