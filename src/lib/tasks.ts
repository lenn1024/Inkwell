import { getDb } from "./db";
import { todayStr } from "./dates";

/**
 * 任务的查询层（SQLite 只存结构化数据，无文件）。
 */

export interface TaskRow {
  id: string;
  title: string;
  notes: string | null;
  status: "todo" | "doing" | "done" | "archived";
  priority: "urgent" | "high" | "medium" | "low";
  due_date: string | null;
  area: string | null;
  page_id: string | null;
  sort_order: number;
  created_at: string;
  completed_at: string | null;
}

export type TaskView = "today" | "week" | "all" | "done";

export function parseTaskView(v: string | undefined): TaskView {
  if (v === "week" || v === "all" || v === "done") return v;
  return "today";
}

function addDays(dateStr: string, n: number): string {
  const d = new Date(`${dateStr}T00:00:00`);
  d.setDate(d.getDate() + n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** 按视图列任务：今天（到期≤今天或无期日）/ 近 7 天 / 全部 / 已完成 */
export function listTasks(view: TaskView): TaskRow[] {
  const db = getDb();
  const today = todayStr();
  const weekEnd = addDays(today, 7);

  let where: string;
  let params: unknown[] = [];
  switch (view) {
    case "today":
      // 今天 = 已到期（含逾期）或未设日期的待办；未到期的未来任务不出现
      where = "status IN ('todo','doing') AND (due_date IS NULL OR due_date <= ?)";
      params = [today];
      break;
    case "week":
      where = "status IN ('todo','doing') AND (due_date IS NULL OR due_date <= ?)";
      params = [weekEnd];
      break;
    case "all":
      where = "status != 'archived'";
      break;
    case "done":
      where = "status = 'done'";
      break;
  }

  return db
    .prepare(
      `SELECT id, title, notes, status, priority, due_date, area, page_id, sort_order, created_at, completed_at
       FROM tasks WHERE ${where}
       ORDER BY sort_order ASC, completed_at DESC NULLS LAST, created_at DESC`,
    )
    .all(...params) as TaskRow[];
}

export function getTaskById(id: string): TaskRow | undefined {
  return getDb()
    .prepare(
      "SELECT id, title, notes, status, priority, due_date, area, page_id, sort_order, created_at, completed_at FROM tasks WHERE id = ?",
    )
    .get(id) as TaskRow | undefined;
}
