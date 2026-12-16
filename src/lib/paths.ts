import path from "node:path";

/** 数据根目录：本仓库内 data/（本地优先，复制即备份） */
export const DATA_DIR = path.join(process.cwd(), "data");
export const CONTENT_DIR = path.join(DATA_DIR, "content");
export const DB_PATH = path.join(DATA_DIR, "app.db");
export const UPLOADS_DIR = path.join(DATA_DIR, "uploads");
export const INBOX_DIR = path.join(CONTENT_DIR, "inbox");

/** 仓库根（脚本、配置读取用） */
export const ROOT_DIR = process.cwd();
