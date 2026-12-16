/**
 * 种子内容：中文示例，让首次运行就有内容可看。
 * 使用方式：pnpm exec tsx scripts/seed.ts（幂等：已存在的文件跳过）
 */
import { indexPage, rebuildAll } from "../src/lib/indexer";
import { newPageFile, writePageFile, readPageFile, listAllMdFiles } from "../src/lib/content";
import { CONTENT_DIR } from "../src/lib/paths";
import fs from "node:fs";
import path from "node:path";

const pages: { title: string; relPath: string; body: string; aliases?: string[]; tags?: string[] }[] = [
  {
    title: "首页",
    relPath: "wiki/首页.md",
    tags: ["MOC"],
    body: `# 首页

欢迎来到 Isle（屿）。这里是一个本地优先的个人知识系统——所有内容都在 \`data/\` 目录下的 Markdown 文件里，复制这个目录就完成了全量备份。

## 从这里开始

- [[项目管理]]：如何组织要做的事
- [[读书笔记方法]]：卡片盒笔记的实践
- [[健康习惯]]：追踪与复盘

## 这套系统的设计

- 文件即真相：Wiki / 笔记 / 日记的正文是磁盘上的纯 Markdown
- 双链：用 \`[[页面标题]]\` 链接任意页面，不存在的目标可以点击创建
- 命令面板：按 ⌘K（Windows 上 Ctrl+K）唤起全局操作中枢

> 先写下你关心的东西，结构会自己长出来。`,
  },
  {
    title: "项目管理",
    relPath: "wiki/项目管理.md",
    aliases: ["GTD"],
    tags: ["方法"],
    body: `# 项目管理

项目是「需要多个行动才能完成的结果」。区别于[[健康习惯]]这类持续型事务，项目有明确的终点。

## 收集

一切进入[[收件箱]]的东西都要被处理。不要在脑子里存任务。

## 澄清

- 两分钟内能做完的？立刻做。
- 需要安排的？写入任务列表，标注截止日。
- 是参考资料？归档到对应的 Wiki 页面。

## 回顾

每周看一次所有进行中的项目，问自己：「下一步行动是什么？」`,
  },
  {
    title: "收件箱",
    relPath: "wiki/收件箱.md",
    tags: ["方法"],
    body: `# 收件箱

所有未处理的输入先落在这里。用 ⌘⇧A 随时捕捉闪念，事后再整理。

处理原则见[[项目管理]]。`,
  },
  {
    title: "读书笔记方法",
    relPath: "wiki/读书笔记方法.md",
    aliases: ["卡片盒", "Zettelkasten"],
    tags: ["方法", "笔记"],
    body: `# 读书笔记方法

## 三层笔记

1. ** fleeting**：阅读时随手记，不求完整
2. **文献笔记**：用自己的话概括来源观点
3. **永久笔记**：一条笔记只说一件事，并与其他笔记建立连接

## 连接比收集重要

写永久笔记时，问：这条想法和哪条已有的想法相关？用双链 \`[[…]]\` 连接它们，参见[[首页]]的入口结构。`,
  },
  {
    title: "健康习惯",
    relPath: "wiki/健康习惯.md",
    tags: ["健康"],
    body: `# 健康习惯

## 当前追踪

- 每天快走 30 分钟
- 睡前不刷手机
- 每周三次力量训练

习惯的关键不是强度，而是不断链。见习惯页面的连续天数热力图。

相关：[[项目管理]]中的每周回顾也包含习惯复盘。`,
  },
  {
    title: "咖啡",
    relPath: "wiki/生活/咖啡.md",
    tags: ["生活"],
    body: `# 咖啡

手冲参数备忘。

## 常用豆子

- 埃塞俄比亚 水洗：92°C，1:16， fruity
- 哥伦比亚：90°C，1:15，均衡

笔记方法参考[[读书笔记方法]]——同样的思路也适用于味觉记录。`,
  },
];

function main(): void {
  fs.mkdirSync(CONTENT_DIR, { recursive: true });
  const existing = new Set(listAllMdFiles());
  let created = 0;
  for (const p of pages) {
    if (existing.has(p.relPath)) continue;
    const file = newPageFile({
      title: p.title,
      type: "wiki",
      relPath: p.relPath,
      body: p.body,
      tags: p.tags,
      aliases: p.aliases,
    });
    writePageFile(file);
    created++;
  }
  // templates
  const dailyTpl = path.join(CONTENT_DIR, "templates/daily.md");
  if (!fs.existsSync(dailyTpl)) {
    fs.mkdirSync(path.dirname(dailyTpl), { recursive: true });
    fs.writeFileSync(
      dailyTpl,
      `---\ntitle: 日记模板\ntype: note\n---\n\n## 今日待办\n\n- [ ] \n\n## 记录\n\n\n## 感悟\n\n`,
      "utf8",
    );
  }
  const count = rebuildAll();
  console.log(`seed 完成：新建 ${created} 页，索引 ${count} 个文件`);
  const sample = readPageFile("wiki/首页.md");
  console.log(`抽查 wiki/首页.md: id=${sample?.frontmatter.id.slice(0, 8)}… title=${sample?.frontmatter.title}`);
}

main();
