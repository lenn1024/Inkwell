"use server";

import { revalidatePath } from "next/cache";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { getDb } from "@/lib/db";
import { nowIso } from "@/lib/content";
import { tagsFromString, tagsToString } from "@/lib/bookmarks-core";
import {
  fallbackProjectName,
  normalizeProjectUrl,
  type ProjectStatus,
} from "@/lib/projects-core";
import { fetchProjectMeta } from "@/lib/project-fetch";
import type { ActionResult } from "./pages";

function refresh(): void {
  revalidatePath("/", "layout");
}

const STATUS_ENUM = z.enum(["watching", "trying", "using", "archived"]);

/** 新增开源项目：自动识别 GitHub 短写或 URL，尝试拉取简介/语言/Star，离线静默降级 */
export async function createProject(input: {
  repoUrl: string;
  name?: string;
  description?: string;
  homepage?: string;
  language?: string;
  status?: ProjectStatus;
  tags?: string;
  notes?: string;
}): Promise<ActionResult<{ id: string; name: string; fetched: boolean }>> {
  const url = normalizeProjectUrl(input.repoUrl ?? "");
  if (!url) {
    return { ok: false, error: "请输入有效的仓库链接，或 GitHub 短写（如 owner/repo）" };
  }

  const parsed = z
    .object({
      name: z.string().trim().max(160).optional(),
      description: z.string().trim().max(600).optional(),
      homepage: z.string().trim().max(300).optional(),
      language: z.string().trim().max(40).optional(),
      status: STATUS_ENUM.optional(),
      tags: z.string().max(300).optional(),
      notes: z.string().max(20000).optional(),
    })
    .safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "输入不合法" };
  }

  const meta = await fetchProjectMeta(url);
  const userTags = tagsFromString(parsed.data.tags ?? "");
  const finalTags = userTags.length > 0 ? userTags : (meta?.topics ?? []).slice(0, 4);

  const name = parsed.data.name || meta?.name || fallbackProjectName(url);
  const description = parsed.data.description || meta?.description || null;
  const rawHome = parsed.data.homepage || meta?.homepage || null;
  const homepage = rawHome && /^https?:\/\//i.test(rawHome) ? rawHome : null;
  const language = parsed.data.language || meta?.language || null;
  const stars = meta?.stars ?? null;
  const status: ProjectStatus = parsed.data.status ?? "watching";
  const notes = parsed.data.notes?.trim() || null;

  const id = randomUUID();
  const now = nowIso();
  getDb()
    .prepare(
      `INSERT INTO projects(id, name, repo_url, homepage, description, language, stars, status, tags, notes, pinned, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`,
    )
    .run(id, name, url, homepage, description, language, stars, status, tagsToString(finalTags), notes, now, now);

  refresh();
  return { ok: true, data: { id, name, fetched: meta !== null } };
}

/** 更新项目基本信息（卡片内就地编辑） */
export async function updateProject(input: {
  id: string;
  name?: string;
  repoUrl?: string;
  homepage?: string | null;
  description?: string | null;
  language?: string | null;
  status?: ProjectStatus;
  tags?: string;
}): Promise<ActionResult<void>> {
  const parsed = z
    .object({
      id: z.string().min(1),
      name: z.string().trim().min(1, "项目名不能为空").max(160).optional(),
      repoUrl: z.string().trim().optional(),
      homepage: z.string().trim().max(300).nullish(),
      description: z.string().trim().max(600).nullish(),
      language: z.string().trim().max(40).nullish(),
      status: STATUS_ENUM.optional(),
      tags: z.string().max(300).optional(),
    })
    .safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "参数不合法" };
  }

  const sets: string[] = [];
  const params: unknown[] = [];

  if (parsed.data.name !== undefined) {
    sets.push("name = ?");
    params.push(parsed.data.name);
  }
  if (parsed.data.repoUrl !== undefined) {
    const normalized = normalizeProjectUrl(parsed.data.repoUrl);
    if (!normalized) return { ok: false, error: "仓库链接不合法" };
    sets.push("repo_url = ?");
    params.push(normalized);
  }
  if (parsed.data.homepage !== undefined) {
    const h = parsed.data.homepage?.trim() || null;
    sets.push("homepage = ?");
    params.push(h && /^https?:\/\//i.test(h) ? h : h ? `https://${h}` : null);
  }
  if (parsed.data.description !== undefined) {
    sets.push("description = ?");
    params.push(parsed.data.description?.trim() || null);
  }
  if (parsed.data.language !== undefined) {
    sets.push("language = ?");
    params.push(parsed.data.language?.trim() || null);
  }
  if (parsed.data.status !== undefined) {
    sets.push("status = ?");
    params.push(parsed.data.status);
  }
  if (parsed.data.tags !== undefined) {
    sets.push("tags = ?");
    params.push(tagsToString(tagsFromString(parsed.data.tags)));
  }

  if (sets.length === 0) return { ok: true };
  sets.push("updated_at = ?");
  params.push(nowIso(), parsed.data.id);

  const res = getDb().prepare(`UPDATE projects SET ${sets.join(", ")} WHERE id = ?`).run(...params);
  if (res.changes === 0) return { ok: false, error: "项目不存在" };
  refresh();
  return { ok: true };
}

/** 重新拉取 GitHub / 网页元信息（更新 Star、主语言、简介、官网） */
export async function refreshProjectMeta(input: { id: string }): Promise<ActionResult<{ stars: number | null }>> {
  const parsed = z.object({ id: z.string().min(1) }).safeParse(input);
  if (!parsed.success) return { ok: false, error: "参数不合法" };
  const row = getDb()
    .prepare("SELECT repo_url, description, homepage, language, stars FROM projects WHERE id = ?")
    .get(parsed.data.id) as
    | { repo_url: string; description: string | null; homepage: string | null; language: string | null; stars: number | null }
    | undefined;
  if (!row) return { ok: false, error: "项目不存在" };

  const meta = await fetchProjectMeta(row.repo_url);
  if (!meta) return { ok: false, error: "无法连接仓库接口，请稍后重试" };

  getDb()
    .prepare(
      `UPDATE projects
       SET description = COALESCE(?, description),
           homepage = COALESCE(?, homepage),
           language = COALESCE(?, language),
           stars = COALESCE(?, stars),
           updated_at = ?
       WHERE id = ?`,
    )
    .run(meta.description, meta.homepage, meta.language, meta.stars, nowIso(), parsed.data.id);

  refresh();
  return { ok: true, data: { stars: meta.stars } };
}

/** 切换项目状态 */
export async function setProjectStatus(input: { id: string; status: ProjectStatus }): Promise<ActionResult<void>> {
  const parsed = z.object({ id: z.string().min(1), status: STATUS_ENUM }).safeParse(input);
  if (!parsed.success) return { ok: false, error: "参数不合法" };
  const res = getDb()
    .prepare("UPDATE projects SET status = ?, updated_at = ? WHERE id = ?")
    .run(parsed.data.status, nowIso(), parsed.data.id);
  if (res.changes === 0) return { ok: false, error: "项目不存在" };
  refresh();
  return { ok: true };
}

/** 置顶/取消置顶（不改 updated_at） */
export async function setProjectPinned(input: { id: string; pinned: boolean }): Promise<ActionResult<void>> {
  const parsed = z.object({ id: z.string().min(1), pinned: z.boolean() }).safeParse(input);
  if (!parsed.success) return { ok: false, error: "参数不合法" };
  const res = getDb()
    .prepare("UPDATE projects SET pinned = ? WHERE id = ?")
    .run(parsed.data.pinned ? 1 : 0, parsed.data.id);
  if (res.changes === 0) return { ok: false, error: "项目不存在" };
  refresh();
  return { ok: true };
}

/** 保存项目研究笔记（/projects/[id] 宣纸编辑器自动保存） */
export async function saveProjectNotes(input: { id: string; notes: string }): Promise<ActionResult<void>> {
  const parsed = z.object({ id: z.string().min(1), notes: z.string().max(100_000) }).safeParse(input);
  if (!parsed.success) return { ok: false, error: "笔记内容过长或参数非法" };
  const res = getDb()
    .prepare("UPDATE projects SET notes = ?, updated_at = ? WHERE id = ?")
    .run(parsed.data.notes, nowIso(), parsed.data.id);
  if (res.changes === 0) return { ok: false, error: "项目不存在" };
  refresh();
  return { ok: true };
}

export async function deleteProject(input: { id: string }): Promise<ActionResult<void>> {
  const parsed = z.object({ id: z.string().min(1) }).safeParse(input);
  if (!parsed.success) return { ok: false, error: "参数不合法" };
  getDb().prepare("DELETE FROM projects WHERE id = ?").run(parsed.data.id);
  refresh();
  return { ok: true };
}
