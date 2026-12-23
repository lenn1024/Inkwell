import fs from "node:fs";
import path from "node:path";
import { getDb } from "@/lib/db";
import { DATA_DIR } from "@/lib/paths";
import { buildZip, type ZipEntry } from "@/lib/zip";

export const dynamic = "force-dynamic";

/** 导出时跳过的运行时文件（导出前已 checkpoint，wal 为空） */
const SKIP_NAMES = new Set(["app.db-wal", "app.db-shm", ".import-tmp.db"]);

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

/** 全量备份导出：data/ 目录快照（app.db + content/ + uploads/）为 zip 下载 */
export function GET(): Response {
  // WAL checkpoint：确保 app.db 主文件包含全部已提交数据
  getDb().pragma("wal_checkpoint(TRUNCATE)");

  const entries: ZipEntry[] = [];
  const walk = (dir: string, rel: string) => {
    if (!fs.existsSync(dir)) return;
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      if (e.name.startsWith(".") || SKIP_NAMES.has(e.name)) continue;
      const abs = path.join(dir, e.name);
      const childRel = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) walk(abs, childRel);
      else if (e.isFile()) {
        entries.push({
          path: childRel,
          data: fs.readFileSync(abs),
          mtime: fs.statSync(abs).mtime,
        });
      }
    }
  };
  walk(DATA_DIR, "");

  const zip = buildZip(entries);
  const now = new Date();
  const stamp = `${now.getFullYear()}${pad2(now.getMonth() + 1)}${pad2(now.getDate())}-${pad2(now.getHours())}${pad2(now.getMinutes())}`;
  const body = new Uint8Array(zip);
  return new Response(body, {
    headers: {
      "content-type": "application/zip",
      "content-disposition": `attachment; filename="inkwell-backup-${stamp}.zip"`,
      "cache-control": "no-store",
    },
  });
}
