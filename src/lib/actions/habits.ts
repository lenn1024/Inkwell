"use server";

import { revalidatePath } from "next/cache";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { getDb } from "@/lib/db";
import { todayStr } from "@/lib/dates";
import { nowIso } from "@/lib/content";
import type { ActionResult } from "./pages";

function refresh(): void {
  revalidatePath("/", "layout");
}

/**
 * 习惯 Server Actions（§6.3）：打卡 = habit_logs 的 insert/delete。
 */

export async function createHabit(input: {
  name: string;
  targetPerWeek?: number;
}): Promise<ActionResult<{ id: string }>> {
  const parsed = z
    .object({
      name: z.string().trim().min(1, "习惯名称不能为空").max(60),
      targetPerWeek: z.number().int().min(1).max(7).optional(),
    })
    .parse(input);

  const id = randomUUID();
  getDb()
    .prepare(
      `INSERT INTO habits(id, name, color, cadence, target_per_week, created_at)
       VALUES (?, ?, 0, 'daily', ?, ?)`,
    )
    .run(id, parsed.name, parsed.targetPerWeek ?? 7, nowIso());
  refresh();
  return { ok: true, data: { id } };
}

/** 今日打卡切换：有记录则删（取消），无则插（打卡） */
export async function toggleHabitCheckin(input: {
  habitId: string;
  date?: string;
}): Promise<ActionResult<{ checked: boolean }>> {
  const parsed = z
    .object({
      habitId: z.string().min(1),
      date: z
        .string()
        .regex(/^\d{4}-\d{2}-\d{2}$/)
        .optional(),
    })
    .parse(input);
  const date = parsed.date ?? todayStr();

  const db = getDb();
  const habit = db.prepare("SELECT id FROM habits WHERE id = ?").get(parsed.habitId);
  if (!habit) return { ok: false, error: "习惯不存在" };
  if (date > todayStr()) return { ok: false, error: "不能给未来日期打卡" };

  const existing = db
    .prepare("SELECT 1 FROM habit_logs WHERE habit_id = ? AND date = ?")
    .get(parsed.habitId, date);
  if (existing) {
    db.prepare("DELETE FROM habit_logs WHERE habit_id = ? AND date = ?").run(parsed.habitId, date);
    refresh();
    return { ok: true, data: { checked: false } };
  }
  db.prepare("INSERT INTO habit_logs(habit_id, date, count) VALUES (?, ?, 1)").run(parsed.habitId, date);
  refresh();
  return { ok: true, data: { checked: true } };
}

export async function deleteHabit(input: { id: string }): Promise<ActionResult<void>> {
  const parsed = z.object({ id: z.string().min(1) }).parse(input);
  const db = getDb();
  const tx = db.transaction(() => {
    db.prepare("DELETE FROM habit_logs WHERE habit_id = ?").run(parsed.id);
    db.prepare("DELETE FROM habits WHERE id = ?").run(parsed.id);
  });
  tx();
  refresh();
  return { ok: true };
}
