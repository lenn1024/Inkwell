/**
 * 种子内容：中文示例，让首次运行就有内容可看。
 * 使用方式：pnpm exec tsx scripts/seed.ts（幂等：已存在的文件跳过）
 */
import { rebuildAll } from "../src/lib/indexer";
import { newPageFile, writePageFile, readPageFile, listAllMdFiles, nowIso } from "../src/lib/content";
import { CONTENT_DIR } from "../src/lib/paths";
import { getDb } from "../src/lib/db";
import { pad2, todayStr, journalRelPath, journalTitle } from "../src/lib/dates";
import { tagsToString, extractHighlights } from "../src/lib/bookmarks-core";
import { randomUUID } from "node:crypto";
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

/** M5 种子：3 篇笔记（type: note，进入 notes 列表与搜索） */
const notes: { title: string; relPath: string; body: string; tags?: string[] }[] = [
  {
    title: "双链的复利",
    relPath: "notes/双链的复利.md",
    tags: ["笔记"],
    body: `# 双链的复利

一条笔记孤立地放着，只是一段存档；连上另一条，它开始参与思考。

## 观察

- 旧笔记被新问题重新激活，是最有价值的时刻
- 链接应该指向具体的想法，而不是宽泛的主题

和[[读书笔记方法]]里「永久笔记」的原则一致：连接比收集重要。`,
  },
  {
    title: "浅阅读与深阅读",
    relPath: "notes/浅阅读与深阅读.md",
    tags: ["方法"],
    body: `# 浅阅读与深阅读

信息密度不同，处理方式也应该不同。

## 浅阅读

收藏和[[收件箱]]适合放：资讯、教程、待验证的工具。标记状态，定期清理。

## 深阅读

值得写文献笔记的内容：书、论文、长文。用自己的话输出，不摘抄。`,
  },
  {
    title: "手冲咖啡参数实验",
    relPath: "notes/手冲咖啡参数实验.md",
    tags: ["生活", "咖啡"],
    body: `# 手冲咖啡参数实验

记录几组参数，方便对比。基线来自[[咖啡]]。

## 埃塞水洗

- 水温 92°C，粉水比 1:16，中细研磨
- 风味：柑橘、红茶感；比 1:15 更干净

## 下一步

同一支豆子试 90°C，看甜度是否上来。`,
  },
];

/** M5 种子：最近 3 天的日记（index 0=今天，1=昨天，2=前天） */
const journalBodies: string[] = [
  `## 今日待办

- [ ] 整理本周收件箱
- [ ] 写周回顾
- [ ] 读完《卡片盒笔记》第三章

## 记录



## 感想

试着把每天最重要的三件事写在日记开头，一天的目标会清晰很多。`,
  `## 今日待办

- [x] 快走 30 分钟
- [x] 写完周报
- [ ] 预约牙医复查

## 记录

任务列表里逾期项越积越多，决定每天清一条，先从「买滤纸和咖啡豆」开始。

## 感想

睡前没刷手机，看书 20 分钟就困了——早睡原来这么容易。`,
  `## 今日待办

- [x] 把会议纪要归档进[[收件箱]]
- [ ] 读完《卡片盒笔记》第二章

## 记录

下午的雨下了一整个小时。泡了埃塞水洗，酸质比上次明亮，参数记进了[[手冲咖啡参数实验]]。

## 感想

把两条旧笔记连起来的时候，忽然看出了它们说的是同一件事。`,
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
  // M5：3 篇笔记
  for (const n of notes) {
    if (existing.has(n.relPath)) continue;
    writePageFile(
      newPageFile({ title: n.title, type: "note", relPath: n.relPath, body: n.body, tags: n.tags }),
    );
    created++;
  }
  // M5：最近 3 天日记（journalBodies[0]=今天）
  const today = todayStr();
  const addDays = (delta: number) => {
    const d = new Date(`${today}T00:00:00`);
    d.setDate(d.getDate() + delta);
    return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
  };
  journalBodies.forEach((body, i) => {
    const date = addDays(-i);
    const relPath = journalRelPath(date);
    if (existing.has(relPath)) return;
    writePageFile(newPageFile({ title: journalTitle(date), type: "journal", relPath, body }));
    created++;
  });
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
  seedTasksAndHabits();
  seedBookmarks();
  const sample = readPageFile("wiki/首页.md");
  console.log(`抽查 wiki/首页.md: id=${sample?.frontmatter.id.slice(0, 8)}… title=${sample?.frontmatter.title}`);
}

/** M5 种子：4 条收藏（覆盖四种状态与高亮笔记，离线不抓元信息） */
function seedBookmarks(): void {
  const db = getDb();
  const n = (db.prepare("SELECT COUNT(*) AS n FROM bookmarks").get() as { n: number }).n;
  if (n > 0) {
    console.log(`收藏已有 ${n} 条，跳过收藏种子`);
    return;
  }

  const items: Array<{
    url: string;
    title: string;
    description: string;
    status: "inbox" | "reading" | "done" | "archived";
    tags: string[];
    notes?: string;
  }> = [
    {
      url: "https://en.wikipedia.org/wiki/Zettelkasten",
      title: "Zettelkasten - Wikipedia",
      description: "卡片盒笔记法的百科条目：起源、方法与卢曼的实践。",
      status: "reading",
      tags: ["笔记", "方法"],
      notes: `## 摘录\n\n卢曼的卡片盒之所以能「自己思考」，关键在于 ==每张卡片只写一个想法==，并且强制建立引用。\n\n## 想法\n\n对应「读书笔记方法」里的永久笔记——一条一事，用双链连接。`,
    },
    {
      url: "https://nextjs.org/docs/app/getting-started",
      title: "Next.js App Router 入门",
      description: "布局、流式渲染与服务端组件的官方入门文档。",
      status: "inbox",
      tags: ["开发"],
    },
    {
      url: "https://coffeeadastra.com/improving-espresso-brewing/",
      title: "改善浓缩咖啡萃取的系统性方法",
      description: "从研磨、粉量到压力曲线，把萃取变量拆开来逐一控制。",
      status: "done",
      tags: ["咖啡", "方法"],
      notes: `## 要点\n\n==先固定粉量再调研磨==，一次只动一个变量。\n\n可以把「手冲咖啡参数实验」的记录思路复用到这里。`,
    },
    {
      url: "https://book.douban.com/subject/35545254/",
      title: "《卡片盒笔记写作法》（豆瓣）",
      description: "申克·阿伦斯著，中文版条目：从记录到写作的完整工作流。",
      status: "inbox",
      tags: ["阅读", "笔记"],
    },
  ];

  const insert = db.prepare(
    `INSERT INTO bookmarks(id, url, title, description, favicon, status, tags, reading_notes, created_at, updated_at, highlights)
     VALUES (?, ?, ?, ?, NULL, ?, ?, ?, ?, ?, ?)`,
  );
  items.forEach((b) => {
    insert.run(
      randomUUID(),
      b.url,
      b.title,
      b.description,
      b.status,
      tagsToString(b.tags),
      b.notes ?? null,
      nowIso(),
      nowIso(),
      JSON.stringify(extractHighlights(b.notes ?? "")),
    );
  });
  console.log(`seed 完成：收藏 ${items.length} 条`);
}

/** M3 种子：6 个任务（各种状态）+ 2 个习惯（4 周打卡记录） */
function seedTasksAndHabits(): void {
  const db = getDb();
  const taskCount = (db.prepare("SELECT COUNT(*) AS n FROM tasks").get() as { n: number }).n;
  if (taskCount > 0) {
    console.log(`任务已有 ${taskCount} 条，跳过任务种子`);
    return;
  }

  const today = todayStr();
  const addDays = (n: number) => {
    const d = new Date(`${today}T00:00:00`);
    d.setDate(d.getDate() + n);
    return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
  };
  const nowIso = () => new Date().toISOString();
  const nowLocal = `${nowIso().slice(0, 16)}${Intl.DateTimeFormat().resolvedOptions().timeZone === "Asia/Shanghai" ? "+08:00" : ""}`;

  const projectId = db.prepare("SELECT id FROM pages WHERE title = '项目管理'").get() as
    | { id: string }
    | undefined;

  const tasks: Array<{
    title: string;
    status: "todo" | "doing" | "done";
    priority: "urgent" | "high" | "medium" | "low";
    due: string | null;
    area?: string;
    notes?: string;
    pageId?: string;
    completed?: string;
  }> = [
    {
      title: "整理本周收件箱",
      status: "todo",
      priority: "high",
      due: today,
      area: "工作台",
      notes: "把收件箱里的捕捉转成笔记或任务",
      pageId: projectId?.id,
    },
    {
      title: "写周回顾",
      status: "todo",
      priority: "medium",
      due: addDays(2),
      area: "工作台",
      pageId: projectId?.id,
    },
    {
      title: "读完《卡片盒笔记》第三章",
      status: "doing",
      priority: "low",
      due: addDays(5),
    },
    { title: "买滤纸和咖啡豆", status: "todo", priority: "low", due: addDays(-1) }, // 逾期示例
    {
      title: "预约牙医复查",
      status: "todo",
      priority: "urgent",
      due: today,
    },
    {
      title: "完成季度目标复盘",
      status: "done",
      priority: "medium",
      due: addDays(-3),
      completed: nowLocal,
    },
  ];

  const insert = db.prepare(
    `INSERT INTO tasks(id, title, notes, status, priority, due_date, area, page_id, sort_order, created_at, completed_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  tasks.forEach((t, i) => {
    insert.run(
      randomUUID(),
      t.title,
      t.notes ?? null,
      t.status,
      t.priority,
      t.due,
      t.area ?? null,
      t.pageId ?? null,
      i,
      nowLocal,
      t.completed ?? null,
    );
  });

  // 习惯：每天快走 + 睡前不刷手机，各带 ~4 周打卡记录
  const habits: Array<{ name: string; target: number; rate: number; skipDays: number[] }> = [
    { name: "每天快走 30 分钟", target: 6, rate: 0.85, skipDays: [3, 17, 22, 29] },
    { name: "睡前不刷手机", target: 5, rate: 0.6, skipDays: [1, 2, 5, 9, 10, 14, 15, 16, 20, 21, 25, 26] },
  ];
  const insertHabit = db.prepare(
    `INSERT INTO habits(id, name, color, cadence, target_per_week, created_at)
     VALUES (?, ?, 0, 'daily', ?, ?)`,
  );
  const insertLog = db.prepare("INSERT OR IGNORE INTO habit_logs(habit_id, date, count) VALUES (?, ?, ?)");
  // 4 周窗口：过去 28 天，未到今天为止；确定性伪随机（无 Math.random，保证可重复）
  const logDates: string[] = [];
  for (let i = 28; i >= 0; i--) logDates.push(addDays(-i));

  for (const h of habits) {
    const id = randomUUID();
    insertHabit.run(id, h.name, h.target, nowLocal);
    logDates.forEach((date, idx) => {
      // 确定性模式：idx 哈希 + 跳过日
      const dayNum = Number(date.slice(-2));
      const bucket = (idx * 7 + 3) % 10; // 0-9
      const hit = bucket < h.rate * 10 && !h.skipDays.includes(dayNum);
      if (hit) insertLog.run(id, date, 1);
    });
  }

  console.log(`seed 完成：任务 ${tasks.length} 条，习惯 ${habits.length} 个（4 周打卡记录）`);
}
main();
