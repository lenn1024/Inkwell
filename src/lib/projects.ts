import { getDb } from "./db";
import type { ProjectRow } from "./projects-core";

/**
 * 开源项目查询层（SQLite 为唯一真相，随 data/app.db 备份与恢复）。
 */

export type { ProjectRow, ProjectStatus } from "./projects-core";

export function listProjects(): ProjectRow[] {
  return getDb()
    .prepare(
      `SELECT id, name, repo_url, homepage, description, language, stars, status, tags, notes, pinned, created_at, updated_at
       FROM projects
       ORDER BY pinned DESC, updated_at DESC`,
    )
    .all() as ProjectRow[];
}

export function getProjectById(id: string): ProjectRow | undefined {
  return getDb()
    .prepare(
      `SELECT id, name, repo_url, homepage, description, language, stars, status, tags, notes, pinned, created_at, updated_at
       FROM projects WHERE id = ?`,
    )
    .get(id) as ProjectRow | undefined;
}
