"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getDb } from "@/lib/db";
import {
  deleteAttachmentById,
  ensureAttachmentTable,
  sanitizeAttachmentFilename,
} from "@/lib/attachments";
import type { ActionResult } from "./pages";

export async function deleteNoteAttachmentAction(input: { id: string }): Promise<ActionResult<void>> {
  const parsed = z.object({ id: z.string().min(1) }).safeParse(input);
  if (!parsed.success) return { ok: false, error: "参数不合法" };
  deleteAttachmentById(parsed.data.id);
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function renameNoteAttachmentAction(input: {
  id: string;
  filename: string;
}): Promise<ActionResult<{ filename: string }>> {
  const parsed = z
    .object({
      id: z.string().min(1),
      filename: z.string().trim().min(1, "文件名不能为空").max(180),
    })
    .safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "参数不合法" };
  }

  ensureAttachmentTable();
  const clean = sanitizeAttachmentFilename(parsed.data.filename);
  const res = getDb()
    .prepare("UPDATE page_attachments SET filename = ? WHERE id = ?")
    .run(clean, parsed.data.id);
  if (res.changes === 0) return { ok: false, error: "附件不存在" };
  revalidatePath("/", "layout");
  return { ok: true, data: { filename: clean } };
}
