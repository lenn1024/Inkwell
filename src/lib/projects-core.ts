/**
 * 开源项目纯函数层：无 db / fs 依赖，客户端与服务端共用。
 * 支持 GitHub 仓库短写（owner/repo）与标准 URL 规范化、状态流转、Star 格式化与语言色点。
 */

export type ProjectStatus = "watching" | "trying" | "using" | "archived";

export const PROJECT_STATUSES: ProjectStatus[] = ["watching", "trying", "using", "archived"];

export const PROJECT_STATUS_LABEL: Record<ProjectStatus, string> = {
  watching: "关注中",
  trying: "试用中",
  using: "在用",
  archived: "已归档",
};

export function nextProjectStatus(s: ProjectStatus): ProjectStatus {
  switch (s) {
    case "watching":
      return "trying";
    case "trying":
      return "using";
    case "using":
      return "archived";
    case "archived":
      return "watching";
  }
}

export function nextProjectStatusLabel(s: ProjectStatus): string {
  switch (s) {
    case "watching":
      return "开始试用";
    case "trying":
      return "标记在用";
    case "using":
      return "归档";
    case "archived":
      return "重新关注";
  }
}

export function parseProjectStatus(v: string | undefined): ProjectStatus | null {
  return PROJECT_STATUSES.includes(v as ProjectStatus) ? (v as ProjectStatus) : null;
}

export interface ProjectRow {
  id: string;
  name: string;
  repo_url: string;
  homepage: string | null;
  description: string | null;
  language: string | null;
  stars: number | null;
  status: ProjectStatus;
  /** 逗号分隔 */
  tags: string;
  /** Markdown 研究笔记 */
  notes: string | null;
  pinned: number;
  created_at: string;
  updated_at: string;
}

/** 解析 GitHub owner/repo（支持 `owner/repo` 短写与 `https://github.com/owner/repo/...`） */
export function parseGitHubRepo(input: string): { owner: string; repo: string } | null {
  const raw = input.trim();
  if (!raw) return null;

  // 短写格式：owner/repo（无空格、无协议、仅一段斜杠）
  const shortMatch = /^([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+?)(?:\.git)?$/.exec(raw);
  if (shortMatch && !shortMatch[1].includes(".")) {
    return { owner: shortMatch[1], repo: shortMatch[2] };
  }

  const withProto = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
  try {
    const u = new URL(withProto);
    const host = u.hostname.replace(/^www\./, "").toLowerCase();
    if (host !== "github.com") return null;
    const parts = u.pathname.split("/").filter(Boolean);
    if (parts.length < 2) return null;
    const owner = parts[0];
    const repo = parts[1].replace(/\.git$/i, "");
    if (!owner || !repo) return null;
    return { owner, repo };
  } catch {
    return null;
  }
}

/** 规范化仓库 URL：支持 `owner/repo` 自动补全为 GitHub URL，也支持 GitLab / Gitee / 任意 http(s) URL */
export function normalizeProjectUrl(input: string): string | null {
  const raw = input.trim();
  if (!raw) return null;

  const ghShort = /^([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+?)(?:\.git)?$/.exec(raw);
  if (ghShort && !ghShort[1].includes(".")) {
    return `https://github.com/${ghShort[1]}/${ghShort[2]}`;
  }

  const withProto = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
  try {
    const u = new URL(withProto);
    if (u.protocol !== "http:" && u.protocol !== "https:") return null;
    if (!u.hostname.includes(".")) return null;
    return u.toString().replace(/\/+$/, "");
  } catch {
    return null;
  }
}

/** 从 URL 推断默认项目名（无网络/未手动填写时兜底） */
export function fallbackProjectName(url: string): string {
  const gh = parseGitHubRepo(url);
  if (gh) return `${gh.owner}/${gh.repo}`;
  try {
    const u = new URL(url);
    const parts = u.pathname.split("/").filter(Boolean);
    if (parts.length >= 2) return `${parts[0]}/${parts[1].replace(/\.git$/i, "")}`;
    if (parts.length === 1) return parts[0];
    return u.hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

/** 格式化 Star 数：1234 -> 1.2k，42890 -> 42.9k */
export function formatStars(stars: number | null | undefined): string {
  if (stars == null || Number.isNaN(stars)) return "";
  if (stars >= 10000) return `${(stars / 1000).toFixed(1).replace(/\.0$/, "")}k`;
  if (stars >= 1000) return `${(stars / 1000).toFixed(1)}k`;
  return String(stars);
}

/** 常见编程语言标识色（GitHub Linguist 体系） */
const LANGUAGE_COLORS: Record<string, string> = {
  TypeScript: "#3178c6",
  JavaScript: "#f1e05a",
  Python: "#3572a5",
  Rust: "#dea584",
  Go: "#00add8",
  Java: "#b07219",
  "C++": "#f34b7d",
  C: "#555555",
  "C#": "#178600",
  Swift: "#f05138",
  Kotlin: "#a97bff",
  Vue: "#41b883",
  Svelte: "#ff3e00",
  Ruby: "#701516",
  PHP: "#4f5d95",
  Zig: "#ec915c",
  Shell: "#89e051",
  Dart: "#00b4ab",
  Lua: "#000080",
  HTML: "#e34c26",
  CSS: "#563d7c",
};

export function languageColor(lang: string | null | undefined): string {
  if (!lang) return "#8d93a1";
  return LANGUAGE_COLORS[lang] ?? "#8d93a1";
}
