"use server";

import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { INBOX_DIR } from "@/lib/paths";

const captureSchema = z.object({
  text: z.string().trim().min(1, "内容不能为空").max(4000),
});

/**
 * 快速捕捉：原文落盘 data/content/inbox/，文件即真相。
 * 文件名按时间戳排序天然有序，M2 收件箱视图直接读取此目录。
 */
export async function captureToInbox(text: string): Promise<{ ok: true; file: string } | { ok: false; error: string }> {
  const parsed = captureSchema.safeParse({ text });
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "输入无效" };
  }

  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
  const iso = now.toISOString();

  const frontmatter = [
    "---",
    `title: 快速捕捉 ${pad(now.getHours())}:${pad(now.getMinutes())}`,
    "type: inbox",
    `created: ${iso}`,
    `updated: ${iso}`,
    "tags: []",
    "---",
    "",
  ].join("\n");

  const file = `capture-${stamp}.md`;
  const filePath = path.join(INBOX_DIR, file);

  try {
    await mkdir(INBOX_DIR, { recursive: true });
    await writeFile(filePath, frontmatter + parsed.data.text + "\n", "utf-8");
    return { ok: true, file };
  } catch (err) {
    console.error("[capture] 写入失败:", err);
    return { ok: false, error: "写入文件失败" };
  }
}
