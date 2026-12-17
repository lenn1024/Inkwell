/**
 * 客户端安全的路由映射（不 import node 模块）。
 * content 相对路径 → 应用路由：
 *   notes/原子习惯.md    → /notes/原子习惯
 *   journal/2026/2026-12-16.md → /journal/2026-12-16
 */
export function contentHref(relPath: string): string {
  const p = relPath.replace(/\\/g, "/").replace(/\.md$/, "");
  if (p.startsWith("notes/")) return "/notes/" + encodeURIComponent(p.slice(6));
  if (p.startsWith("journal/")) return "/journal/" + p.split("/").pop();
  return "/notes";
}

/** 页面引用（任务关联 / 补全候选等 UI 用的最小形状） */
export interface PageRef {
  id: string;
  title: string;
  path: string;
}
