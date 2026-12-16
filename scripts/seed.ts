/**
 * 种子内容：中文示例，让首次运行就有内容可看。
 * 使用方式：pnpm exec tsx scripts/seed.ts（幂等：已存在的文件跳过）
 */
import { indexPage, rebuildAll } from "../src/lib/indexer";
import { newPageFile, writePageFile, readPageFile, listAllMdFiles } from "../src/lib/content";
import { CONTENT_DIR } from "../src/lib/paths";
import { getDb } from "../src/lib/db";
import { pad2, todayStr } from "../src/lib/dates";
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
  seedTasksAndHabits();
  const sample = readPageFile("wiki/首页.md");
  console.log(`抽查 wiki/首页.md: id=${sample?.frontmatter.id.slice(0, 8)}… title=${sample?.frontmatter.title}`);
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
