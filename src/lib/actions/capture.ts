"use server";

import { revalidatePath } from "next/cache";
import path from "node:path";
import { z } from "zod";
import { newPageFile, writePageFile, nowIso } from "@/lib/content";
import { indexPage } from "@/lib/indexer";

const captureSchema = z.object({
  text: z.string().trim().min(1, "内容不能为空").max(4000),
});

export interface CaptureResult {
  ok: boolean;
  error?: string;
  file?: string;
}

/**
 * 快速捕捉：原文落盘 data/content/inbox/ 并索引（文件即真相）。
 * 文件名按时间戳排序天然有序，收件箱视图按 created_at 倒序读取。
 */
export async function captureToInbox(text: string): Promise<CaptureResult> {
  const parsed = captureSchema.safeParse({ text });
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "输入无效" };
  }

  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;

  const title = `快速捕捉 ${pad(now.getHours())}:${pad(now.getMinutes())}`;
  const file = `capture-${stamp}.md`;
  const relPath = path.posix.join("inbox", file);

  try {
    const page = newPageFile({ title, type: "inbox", relPath, body: `${parsed.data.text}\n` });
    // 秒级时间戳保证同一分钟内多条捕捉的排序
    page.frontmatter.created = nowIso() + ":" + pad(now.getSeconds());
    page.frontmatter.updated = page.frontmatter.created;
    writePageFile(page);
    const id = indexPage(relPath);
    if (!id) return { ok: false, error: "索引失败" };
    revalidatePath("/", "layout");
    return { ok: true, file: relPath };
  } catch (err) {
    console.error("[capture] 写入失败:", err);
    return { ok: false, error: "写入文件失败" };
  }
}
