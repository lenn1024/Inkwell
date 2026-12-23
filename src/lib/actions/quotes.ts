"use server";

import { revalidatePath } from "next/cache";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { getDb } from "@/lib/db";
import { nowIso } from "@/lib/content";
import { tagsFromString, tagsToString } from "@/lib/bookmarks-core";
import type { ActionResult } from "./pages";

function refresh(): void {
  revalidatePath("/", "layout");
}

/**
 * 金词金句 Server Actions。
 * 参数校验用 safeParse 而不是 parse：校验失败要回到 { ok:false, error }，
 * 由客户端 toast 呈现而不是抛成未处理异常。
 */

const quoteFields = z.object({
  text: z.string().trim().min(1, "请填写金句内容").max(2000, "内容过长（最多 2000 字）"),
  source: z.string().trim().max(200, "出处过长（最多 200 字）").optional(),
  tags: z.string().max(200, "标签过长（最多 200 字）").optional(),
});

export async function createQuote(input: {
  text: string;
  source?: string;
  tags?: string;
}): Promise<ActionResult<{ id: string }>> {
  const parsed = quoteFields.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "输入不合法" };
  }
  const id = randomUUID();
  const now = nowIso();
  getDb()
    .prepare(
      `INSERT INTO quotes(id, text, source, tags, pinned, created_at, updated_at)
       VALUES (?, ?, ?, ?, 0, ?, ?)`,
    )
    .run(
      id,
      parsed.data.text,
      parsed.data.source ?? "",
      tagsToString(tagsFromString(parsed.data.tags ?? "")),
      now,
      now,
    );
  refresh();
  return { ok: true, data: { id } };
}

export async function updateQuote(input: {
  id: string;
  text: string;
  source?: string;
  tags?: string;
}): Promise<ActionResult<void>> {
  const parsed = z
    .object({
      id: z.string().min(1),
      text: z.string().trim().min(1, "请填写金句内容").max(2000, "内容过长（最多 2000 字）"),
      source: z.string().trim().max(200, "出处过长（最多 200 字）").optional(),
      tags: z.string().max(200, "标签过长（最多 200 字）").optional(),
    })
    .safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "输入不合法" };
  }
  const res = getDb()
    .prepare("UPDATE quotes SET text = ?, source = ?, tags = ?, updated_at = ? WHERE id = ?")
    .run(
      parsed.data.text,
      parsed.data.source ?? "",
      tagsToString(tagsFromString(parsed.data.tags ?? "")),
      nowIso(),
      parsed.data.id,
    );
  if (res.changes === 0) return { ok: false, error: "金句不存在" };
  refresh();
  return { ok: true };
}

/** 置顶不更新 updated_at：取消置顶后仍按原来的编辑顺序排列 */
export async function setQuotePinned(input: { id: string; pinned: boolean }): Promise<ActionResult<void>> {
  const parsed = z.object({ id: z.string().min(1), pinned: z.boolean() }).safeParse(input);
  if (!parsed.success) return { ok: false, error: "参数不合法" };
  const res = getDb()
    .prepare("UPDATE quotes SET pinned = ? WHERE id = ?")
    .run(parsed.data.pinned ? 1 : 0, parsed.data.id);
  if (res.changes === 0) return { ok: false, error: "金句不存在" };
  refresh();
  return { ok: true };
}

export async function deleteQuote(input: { id: string }): Promise<ActionResult<void>> {
  const parsed = z.object({ id: z.string().min(1) }).safeParse(input);
  if (!parsed.success) return { ok: false, error: "参数不合法" };
  getDb().prepare("DELETE FROM quotes WHERE id = ?").run(parsed.data.id);
  refresh();
  return { ok: true };
}
