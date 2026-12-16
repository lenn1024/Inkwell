"use server";

import { revalidatePath } from "next/cache";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { getDb } from "@/lib/db";
import { nowIso } from "@/lib/content";
import type { ActionResult } from "./pages";

function refresh(): void {
  revalidatePath("/", "layout");
}

/**
 * 任务 Server Actions（§6.3）。
 * 任务是纯 SQLite 结构化数据（无对应文件），文件即真相原则对任务不适用。
 */

/** 快速添加：title 已在客户端完成自然日期剥离（lib/natural-dates） */
export async function createTask(input: {
  title: string;
  dueDate?: string | null;
  priority?: "urgent" | "high" | "medium" | "low";
  area?: string | null;
  notes?: string | null;
}): Promise<ActionResult<{ id: string }>> {
  const parsed = z
    .object({
      title: z.string().trim().min(1, "任务标题不能为空"),
      dueDate: z
        .string()
        .regex(/^\d{4}-\d{2}-\d{2}$/, "日期格式 YYYY-MM-DD")
        .nullish(),
      priority: z.enum(["urgent", "high", "medium", "low"]).optional(),
      area: z.string().trim().max(40).nullish(),
      notes: z.string().max(4000).nullish(),
    })
    .parse(input);

  const id = randomUUID();
  const db = getDb();
  // 新任务排到当前视图末尾（sort_order 取 max+1）
  const max = db.prepare("SELECT COALESCE(MAX(sort_order), 0) + 1 AS next FROM tasks").get() as {
    next: number;
  };
  db.prepare(
    `INSERT INTO tasks(id, title, notes, status, priority, due_date, area, sort_order, created_at)
     VALUES (?, ?, ?, 'todo', ?, ?, ?, ?, ?)`,
  ).run(
    id,
    parsed.title,
    parsed.notes ?? null,
    parsed.priority ?? "medium",
    parsed.dueDate ?? null,
    parsed.area ?? null,
    max.next,
    nowIso(),
  );
  refresh();
  return { ok: true, data: { id } };
}

/** 勾选/取消勾选：勾选即写 completed_at（§6.3 验收硬性要求） */
export async function toggleTask(input: { id: string; done: boolean }): Promise<ActionResult<void>> {
  const parsed = z.object({ id: z.string().min(1), done: z.boolean() }).parse(input);
  const db = getDb();
  if (parsed.done) {
    db.prepare("UPDATE tasks SET status = 'done', completed_at = ? WHERE id = ?").run(nowIso(), parsed.id);
  } else {
    db.prepare("UPDATE tasks SET status = 'todo', completed_at = NULL WHERE id = ?").run(parsed.id);
  }
  refresh();
  return { ok: true };
}

/** 更新任务字段（详情展开编辑：备注/优先级/日期/区域/关联页面） */
export async function updateTask(input: {
  id: string;
  title?: string;
  notes?: string | null;
  priority?: "urgent" | "high" | "medium" | "low";
  dueDate?: string | null;
  area?: string | null;
  pageId?: string | null;
}): Promise<ActionResult<void>> {
  const parsed = z
    .object({
      id: z.string().min(1),
      title: z.string().trim().min(1).optional(),
      notes: z.string().max(4000).nullish(),
      priority: z.enum(["urgent", "high", "medium", "low"]).optional(),
      dueDate: z
        .string()
        .regex(/^\d{4}-\d{2}-\d{2}$/)
        .nullish(),
      area: z.string().trim().max(40).nullish(),
      pageId: z.string().nullish(),
    })
    .parse(input);

  const db = getDb();
  const sets: string[] = [];
  const params: unknown[] = [];
  if (parsed.title !== undefined) {
    sets.push("title = ?");
    params.push(parsed.title);
  }
  if (parsed.notes !== undefined) {
    sets.push("notes = ?");
    params.push(parsed.notes ?? null);
  }
  if (parsed.priority !== undefined) {
    sets.push("priority = ?");
    params.push(parsed.priority);
  }
  if (parsed.dueDate !== undefined) {
    sets.push("due_date = ?");
    params.push(parsed.dueDate ?? null);
  }
  if (parsed.area !== undefined) {
    sets.push("area = ?");
    params.push(parsed.area ?? null);
  }
  if (parsed.pageId !== undefined) {
    // 关联的页面必须真实存在（任务↔wiki 页关联，§6.3 验收）
    if (parsed.pageId) {
      const exists = db.prepare("SELECT 1 FROM pages WHERE id = ?").get(parsed.pageId);
      if (!exists) return { ok: false, error: "关联页面不存在" };
    }
    sets.push("page_id = ?");
    params.push(parsed.pageId ?? null);
  }
  if (sets.length === 0) return { ok: true };
  params.push(parsed.id);
  db.prepare(`UPDATE tasks SET ${sets.join(", ")} WHERE id = ?`).run(...params);
  refresh();
  return { ok: true };
}

/** 拖拽排序：传入当前视图的任务 id 顺序（前端整表算好） */
export async function reorderTasks(input: { ids: string[] }): Promise<ActionResult<void>> {
  const parsed = z.object({ ids: z.array(z.string().min(1)).max(500) }).parse(input);
  const db = getDb();
  const stmt = db.prepare("UPDATE tasks SET sort_order = ? WHERE id = ?");
  const tx = db.transaction(() => {
    parsed.ids.forEach((id, i) => stmt.run(i, id));
  });
  tx();
  refresh();
  return { ok: true };
}

export async function deleteTask(input: { id: string }): Promise<ActionResult<void>> {
  const parsed = z.object({ id: z.string().min(1) }).parse(input);
  getDb().prepare("DELETE FROM tasks WHERE id = ?").run(parsed.id);
  refresh();
  return { ok: true };
}
