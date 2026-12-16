import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { CONTENT_DIR } from "./paths";

export interface PageFrontmatter {
  id: string;
  title: string;
  aliases: string[];
  tags: string[];
  type: "wiki" | "note" | "journal" | "inbox";
  created: string;
  updated: string;
  /** 笔记置顶（仅 notes 列表用；false 时省略不写盘） */
  pinned?: boolean;
}

export interface PageFile {
  frontmatter: PageFrontmatter;
  /** 正文（不含 frontmatter 块） */
  body: string;
  /** content/ 下相对路径，POSIX 风格，如 `wiki/项目管理.md` */
  relPath: string;
}

/** frontmatter 序列化：保持稳定键序，日期精确到分 */
export function serializeFrontmatter(fm: PageFrontmatter): string {
  const lines: string[] = [];
  lines.push(`id: ${fm.id}`);
  lines.push(`title: ${quoteYaml(fm.title)}`);
  lines.push(`aliases: [${fm.aliases.map(quoteYaml).join(", ")}]`);
  lines.push(`tags: [${fm.tags.map(quoteYaml).join(", ")}]`);
  lines.push(`type: ${fm.type}`);
  if (fm.pinned) lines.push("pinned: true");
  lines.push(`created: ${fm.created}`);
  lines.push(`updated: ${fm.updated}`);
  return lines.join("\n");
}

function quoteYaml(s: string): string {
  // 含特殊字符时加双引号；纯中文/字母数字免引号
  if (/^[^:#\[\]{},'"\n]+$/.test(s) && s.trim() === s && s.length > 0) return s;
  return JSON.stringify(s);
}

const FM_RE = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/;

/** 解析 frontmatter（轻量 YAML：仅本项目写出的扁平结构 + 兼容手写的数组两种写法） */
export function parseFrontmatter(raw: string): { fm: Partial<PageFrontmatter>; body: string } {
  const m = FM_RE.exec(raw);
  if (!m) return { fm: {}, body: raw };
  const fm: Partial<PageFrontmatter> = {};
  for (const line of m[1].split(/\r?\n/)) {
    const idx = line.indexOf(":");
    if (idx === -1) continue;
    const key = line.slice(0, idx).trim();
    let value = line.slice(idx + 1).trim();
    if (key === "aliases" || key === "tags") {
      if (value.startsWith("[") && value.endsWith("]")) {
        value = value.slice(1, -1);
        fm[key] = value
          .split(",")
          .map((s) => unquoteYaml(s.trim()))
          .filter(Boolean);
      } else {
        fm[key] = value ? [unquoteYaml(value)] : [];
      }
    } else if (key === "id" || key === "title" || key === "type" || key === "created" || key === "updated") {
      fm[key] = unquoteYaml(value) as never;
    } else if (key === "pinned") {
      fm.pinned = value === "true";
    }
  }
  return { fm, body: raw.slice(m[0].length) };
}

function unquoteYaml(s: string): string {
  if ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'"))) {
    try {
      return JSON.parse(s);
    } catch {
      return s.slice(1, -1);
    }
  }
  return s;
}

/** 读一个页面文件；不存在返回 null */
export function readPageFile(relPath: string): PageFile | null {
  const abs = path.join(CONTENT_DIR, relPath);
  if (!fs.existsSync(abs)) return null;
  const raw = fs.readFileSync(abs, "utf8");
  const { fm, body } = parseFrontmatter(raw);
  return {
    frontmatter: {
      id: fm.id ?? randomUUID(),
      title: fm.title ?? path.basename(relPath, ".md"),
      aliases: fm.aliases ?? [],
      tags: fm.tags ?? [],
      type: (fm.type as PageFile["frontmatter"]["type"]) ?? "wiki",
      created: fm.created ?? nowIso(),
      updated: fm.updated ?? nowIso(),
      pinned: fm.pinned ?? false,
    },
    body,
    relPath: relPath.split(path.sep).join("/"),
  };
}

export function writePageFile(page: PageFile): void {
  const abs = path.join(CONTENT_DIR, page.relPath);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  const content = `---\n${serializeFrontmatter(page.frontmatter)}\n---\n\n${page.body}`;
  fs.writeFileSync(abs, content, "utf8");
}

export function deletePageFile(relPath: string): void {
  const abs = path.join(CONTENT_DIR, relPath);
  fs.rmSync(abs, { force: true });
  // 清理空目录（只清 wiki/ 下的，不动根）
  let dir = path.dirname(abs);
  while (dir.startsWith(CONTENT_DIR) && dir !== CONTENT_DIR) {
    try {
      fs.rmdirSync(dir); // 仅空目录可删
      dir = path.dirname(dir);
    } catch {
      break;
    }
  }
}

export function movePageFile(from: string, to: string): void {
  const absFrom = path.join(CONTENT_DIR, from);
  const absTo = path.join(CONTENT_DIR, to);
  fs.mkdirSync(path.dirname(absTo), { recursive: true });
  fs.renameSync(absFrom, absTo);
}

export function nowIso(): string {
  return new Date().toISOString().slice(0, 16).replace("T", " ");
}

export function newPageFile(opts: {
  title: string;
  type: PageFrontmatter["type"];
  relPath: string;
  body?: string;
  tags?: string[];
  aliases?: string[];
  pinned?: boolean;
}): PageFile {
  const now = nowIso();
  return {
    frontmatter: {
      id: randomUUID(),
      title: opts.title,
      aliases: opts.aliases ?? [],
      tags: opts.tags ?? [],
      type: opts.type,
      created: now,
      updated: now,
      ...(opts.pinned ? { pinned: true } : {}),
    },
    body: opts.body ?? "",
    relPath: opts.relPath,
  };
}

/** 列出 content/ 下所有 .md 的相对路径（POSIX 风格）；跳过 templates/（模板不是内容页） */
export function listAllMdFiles(): string[] {
  const out: string[] = [];
  const walk = (dir: string, rel: string) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.name.startsWith(".")) continue;
      const abs = path.join(dir, entry.name);
      const childRel = rel ? `${rel}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        if (childRel === "templates") continue;
        walk(abs, childRel);
      } else if (entry.isFile() && entry.name.endsWith(".md")) {
        out.push(childRel);
      }
    }
  };
  if (fs.existsSync(CONTENT_DIR)) walk(CONTENT_DIR, "");
  return out.sort();
}
