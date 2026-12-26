"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Check,
  ChevronDown,
  Download,
  ExternalLink,
  FolderGit2,
  Globe,
  Loader2,
  Pencil,
  Pin,
  Plus,
  RefreshCw,
  Search,
  Star,
  StickyNote,
  Trash2,
  X,
} from "lucide-react";
import {
  createProject,
  deleteProject,
  refreshProjectMeta,
  setProjectPinned,
  setProjectStatus,
  updateProject,
} from "@/lib/actions/projects";
import {
  formatStars,
  languageColor,
  nextProjectStatus,
  nextProjectStatusLabel,
  parseGitHubRepo,
  PROJECT_STATUS_LABEL,
  PROJECT_STATUSES,
  type ProjectRow,
  type ProjectStatus,
} from "@/lib/projects-core";
import { hostOf, tagsFromString } from "@/lib/bookmarks-core";
import { fmtWhen } from "@/lib/format";
import { useToast } from "@/components/ui/Toast";
import { cn } from "@/lib/utils";

type SortKey = "updated" | "stars";

export function ProjectsBoard({
  projects,
  view,
  activeTag,
  activeLang,
  focusNew,
}: {
  projects: ProjectRow[];
  view: "all" | ProjectStatus;
  activeTag: string | null;
  activeLang: string | null;
  focusNew: boolean;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const repoRef = React.useRef<HTMLInputElement>(null);

  const [repoUrl, setRepoUrl] = React.useState("");
  const [tagsInput, setTagsInput] = React.useState("");
  const [showMore, setShowMore] = React.useState(false);
  const [customName, setCustomName] = React.useState("");
  const [customLang, setCustomLang] = React.useState("");
  const [customHomepage, setCustomHomepage] = React.useState("");
  const [customDesc, setCustomDesc] = React.useState("");
  const [customStatus, setCustomStatus] = React.useState<ProjectStatus>("watching");
  const [saving, setSaving] = React.useState(false);

  const [query, setQuery] = React.useState("");
  const [sort, setSort] = React.useState<SortKey>("updated");

  React.useEffect(() => {
    if (focusNew) repoRef.current?.focus();
  }, [focusNew]);

  const detectedGh = React.useMemo(() => parseGitHubRepo(repoUrl), [repoUrl]);

  async function onCreate(e: React.FormEvent) {
    e.preventDefault();
    if (saving || !repoUrl.trim()) return;
    setSaving(true);
    const res = await createProject({
      repoUrl,
      name: customName || undefined,
      description: customDesc || undefined,
      homepage: customHomepage || undefined,
      language: customLang || undefined,
      status: customStatus,
      tags: tagsInput,
    });
    setSaving(false);
    if (res.ok && res.data) {
      toast({
        title: `已收录 ${res.data.name}`,
        description: res.data.fetched ? "已自动抓取仓库简介与元信息" : "已本地保存（可随时补充或刷新元信息）",
        variant: "success",
      });
      setRepoUrl("");
      setTagsInput("");
      setCustomName("");
      setCustomLang("");
      setCustomHomepage("");
      setCustomDesc("");
      setCustomStatus("watching");
      setShowMore(false);
      router.refresh();
    } else {
      toast({ title: "收录失败", description: res.error, variant: "error" });
    }
  }

  // 状态计数
  const counts: Record<"all" | ProjectStatus, number> = {
    all: projects.length,
    watching: 0,
    trying: 0,
    using: 0,
    archived: 0,
  };
  for (const p of projects) counts[p.status]++;

  // 当前状态视图下可用的语言与标签
  const byStatus = view === "all" ? projects : projects.filter((p) => p.status === view);

  const allLangs = React.useMemo(() => {
    const map = new Map<string, number>();
    for (const p of byStatus) {
      if (p.language) map.set(p.language, (map.get(p.language) ?? 0) + 1);
    }
    return [...map.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  }, [byStatus]);

  const allTags = React.useMemo(() => {
    const map = new Map<string, number>();
    for (const p of byStatus) {
      for (const t of tagsFromString(p.tags)) map.set(t, (map.get(t) ?? 0) + 1);
    }
    return [...map.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "zh-Hans-CN"));
  }, [byStatus]);

  const visible = React.useMemo(() => {
    const q = query.trim().toLowerCase();
    let list = byStatus;
    if (activeLang) list = list.filter((p) => p.language === activeLang);
    if (activeTag) list = list.filter((p) => tagsFromString(p.tags).includes(activeTag));
    if (q) {
      list = list.filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.repo_url.toLowerCase().includes(q) ||
          (p.description ?? "").toLowerCase().includes(q) ||
          (p.language ?? "").toLowerCase().includes(q) ||
          p.tags.toLowerCase().includes(q) ||
          (p.notes ?? "").toLowerCase().includes(q),
      );
    }
    const sorted = [...list];
    if (sort === "stars") {
      sorted.sort((a, b) => {
        if (b.pinned !== a.pinned) return b.pinned - a.pinned;
        return (b.stars ?? -1) - (a.stars ?? -1);
      });
    } else {
      sorted.sort((a, b) => {
        if (b.pinned !== a.pinned) return b.pinned - a.pinned;
        return a.updated_at < b.updated_at ? 1 : a.updated_at > b.updated_at ? -1 : 0;
      });
    }
    return sorted;
  }, [byStatus, activeLang, activeTag, query, sort]);

  function buildHref(next: { view?: "all" | ProjectStatus; tag?: string | null; lang?: string | null }): string {
    const v = next.view !== undefined ? next.view : view;
    const t = next.tag !== undefined ? next.tag : activeTag;
    const l = next.lang !== undefined ? next.lang : activeLang;
    const params = new URLSearchParams();
    if (v !== "all") params.set("view", v);
    if (t) params.set("tag", t);
    if (l) params.set("lang", l);
    const qs = params.toString();
    return qs ? `/projects?${qs}` : "/projects";
  }

  return (
    <div className="w-full">
      {/* 紧凑页头：标题 + 计数 + 搜索 + 排序 + 导出 */}
      <header className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-baseline gap-2.5">
          <h1 className="text-[22px] font-semibold tracking-tight text-ink">开源项目</h1>
          <span className="font-mono text-xs tabular-nums text-ink-tertiary">
            {visible.length === projects.length
              ? `${projects.length} 个`
              : `${visible.length} / ${projects.length} 个`}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-48 sm:w-56">
            <Search
              size={14}
              strokeWidth={1.75}
              className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-ink-tertiary"
              aria-hidden
            />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="搜索项目、语言、标签…"
              aria-label="搜索开源项目"
              className="h-8.5 w-full rounded-btn border border-hairline bg-surface pr-7 pl-8.5 text-[13px] text-ink shadow-card placeholder:text-ink-tertiary transition-colors focus:border-accent/60 focus:outline-none"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery("")}
                aria-label="清除搜索"
                className="absolute top-1/2 right-1.5 flex size-5 -translate-y-1/2 items-center justify-center rounded-btn text-ink-tertiary hover:bg-surface-2 hover:text-ink"
              >
                <X size={12} />
              </button>
            )}
          </div>

          <div
            role="radiogroup"
            aria-label="排序方式"
            className="flex h-8.5 items-center rounded-btn border border-hairline bg-surface p-0.5 text-[12px] shadow-card"
          >
            <button
              type="button"
              role="radio"
              aria-checked={sort === "updated"}
              onClick={() => setSort("updated")}
              className={cn(
                "flex h-7 items-center rounded-[7px] px-2.5 transition-colors",
                sort === "updated" ? "bg-surface-4 font-medium text-ink" : "text-ink-tertiary hover:text-ink-subtle",
              )}
            >
              最近更新
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={sort === "stars"}
              onClick={() => setSort("stars")}
              className={cn(
                "flex h-7 items-center gap-1 rounded-[7px] px-2.5 transition-colors",
                sort === "stars" ? "bg-surface-4 font-medium text-ink" : "text-ink-tertiary hover:text-ink-subtle",
              )}
            >
              <Star size={11.5} />
              Star
            </button>
          </div>

          <a
            href="/api/projects/export"
            download
            title="导出全部开源项目为 JSON"
            className="flex h-8.5 items-center gap-1.5 rounded-btn border border-hairline bg-surface px-3 text-[12.5px] text-ink-subtle shadow-card transition-colors hover:border-hairline-strong hover:text-ink"
          >
            <Download size={13.5} />
            导出
          </a>
        </div>
      </header>

      {/* 快速收录栏：支持粘贴 GitHub 链接或 owner/repo 短写，自动抓取简介/语言/Star */}
      <form
        onSubmit={onCreate}
        className="studio-card mb-5 p-2.5 transition-colors focus-within:border-accent/55"
      >
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <div className="flex min-w-0 flex-1 items-center gap-2 px-1.5">
            <FolderGit2 size={15.5} strokeWidth={1.75} className="shrink-0 text-accent" aria-hidden />
            <input
              ref={repoRef}
              type="text"
              value={repoUrl}
              onChange={(e) => setRepoUrl(e.target.value)}
              placeholder="粘贴仓库链接或输入 owner/repo（如 vercel/next.js）"
              className="h-8.5 min-w-0 flex-1 bg-transparent text-[14px] text-ink outline-none placeholder:text-ink-tertiary"
            />
            {detectedGh && (
              <span className="hidden shrink-0 items-center gap-1 rounded-chip bg-accent/14 px-2 py-0.5 font-mono text-[11px] text-accent sm:inline-flex">
                GitHub · 自动抓元信息
              </span>
            )}
          </div>

          <div className="flex items-center gap-2 border-t border-hairline/70 pt-2 sm:border-t-0 sm:border-l sm:pt-0 sm:pl-2.5">
            <input
              type="text"
              value={tagsInput}
              onChange={(e) => setTagsInput(e.target.value)}
              placeholder="标签，逗号分隔"
              className="h-8.5 w-full bg-transparent px-1.5 text-[13px] text-ink outline-none placeholder:text-ink-tertiary sm:w-40"
            />
            <button
              type="button"
              onClick={() => setShowMore((v) => !v)}
              title="手动填写名称、语言、简介或初始状态"
              className={cn(
                "flex h-8.5 shrink-0 items-center gap-1 rounded-btn border border-hairline px-2.5 text-[12px] text-ink-subtle transition-colors hover:border-hairline-strong hover:text-ink",
                showMore && "bg-surface-2 text-ink",
              )}
            >
              详情
              <ChevronDown size={13} className={cn("transition-transform", showMore && "rotate-180")} />
            </button>
            <button
              type="submit"
              disabled={saving || !repoUrl.trim()}
              className="flex h-8.5 shrink-0 items-center justify-center gap-1.5 rounded-btn bg-accent px-4 text-[13px] font-medium text-white shadow-sm transition-all hover:bg-accent-hover active:scale-[0.98] disabled:opacity-40"
            >
              {saving ? <Loader2 size={14} className="animate-spin" /> : <Plus size={14.5} strokeWidth={2.2} />}
              {saving ? "收录中…" : "收录"}
            </button>
          </div>
        </div>

        {/* 可展开的手动补充字段 */}
        {showMore && (
          <div className="mt-2.5 grid grid-cols-1 gap-2 border-t border-hairline/70 pt-2.5 sm:grid-cols-4">
            <input
              type="text"
              value={customName}
              onChange={(e) => setCustomName(e.target.value)}
              placeholder="自定义名称（留空自动取）"
              className="h-8 rounded-btn border border-hairline bg-canvas/70 px-2.5 text-[12.5px] text-ink outline-none placeholder:text-ink-tertiary focus:border-accent/60"
            />
            <input
              type="text"
              value={customLang}
              onChange={(e) => setCustomLang(e.target.value)}
              placeholder="主语言（如 Rust / TypeScript）"
              className="h-8 rounded-btn border border-hairline bg-canvas/70 px-2.5 text-[12.5px] text-ink outline-none placeholder:text-ink-tertiary focus:border-accent/60"
            />
            <input
              type="text"
              value={customHomepage}
              onChange={(e) => setCustomHomepage(e.target.value)}
              placeholder="官网 / 文档 URL（可选）"
              className="h-8 rounded-btn border border-hairline bg-canvas/70 px-2.5 text-[12.5px] text-ink outline-none placeholder:text-ink-tertiary focus:border-accent/60"
            />
            <select
              value={customStatus}
              onChange={(e) => setCustomStatus(e.target.value as ProjectStatus)}
              aria-label="初始追踪状态"
              className="h-8 rounded-btn border border-hairline bg-canvas/70 px-2.5 text-[12.5px] text-ink outline-none focus:border-accent/60"
            >
              {PROJECT_STATUSES.map((s) => (
                <option key={s} value={s}>
                  状态：{PROJECT_STATUS_LABEL[s]}
                </option>
              ))}
            </select>
            <input
              type="text"
              value={customDesc}
              onChange={(e) => setCustomDesc(e.target.value)}
              placeholder="项目简介或你关注它的原因（可选）"
              className="h-8 rounded-btn border border-hairline bg-canvas/70 px-2.5 text-[12.5px] text-ink outline-none placeholder:text-ink-tertiary focus:border-accent/60 sm:col-span-4"
            />
          </div>
        )}
      </form>

      {/* 状态分段筛选 */}
      <div className="mb-3.5 flex flex-wrap items-center gap-2">
        <nav
          className="inline-flex flex-wrap items-center gap-0.5 rounded-btn border border-hairline bg-surface p-0.5 shadow-card"
          aria-label="状态筛选"
        >
          {(["all", ...PROJECT_STATUSES] as ("all" | ProjectStatus)[]).map((v) => (
            <Link
              key={v}
              href={buildHref({ view: v })}
              className={cn(
                "flex h-8 items-center gap-1.5 rounded-[7px] px-3 text-[13px] transition-colors",
                view === v ? "bg-surface-4 font-medium text-ink" : "text-ink-subtle hover:text-ink",
              )}
            >
              <span>{v === "all" ? "全部" : PROJECT_STATUS_LABEL[v]}</span>
              <span className="font-mono text-[11px] tabular-nums text-ink-tertiary">{counts[v]}</span>
            </Link>
          ))}
        </nav>

        {(activeTag || activeLang || query) && (
          <Link
            href={buildHref({ tag: null, lang: null })}
            onClick={() => setQuery("")}
            className="flex h-7.5 items-center gap-1 rounded-btn px-2 text-xs text-ink-subtle transition-colors hover:bg-surface-2 hover:text-ink"
          >
            <X size={12} />
            重置筛选
          </Link>
        )}
      </div>

      {/* 语言与标签筛选条 */}
      {(allLangs.length > 0 || allTags.length > 0) && (
        <div className="mb-5 flex flex-wrap items-center gap-1.5">
          {allLangs.map(([lang, count]) => (
            <Link
              key={`lang:${lang}`}
              href={buildHref({ lang: activeLang === lang ? null : lang })}
              className={cn(
                "flex h-7 items-center gap-1.5 rounded-chip border px-2.5 text-[12px] transition-colors",
                activeLang === lang
                  ? "border-accent/55 bg-accent/15 font-medium text-ink"
                  : "border-hairline bg-surface text-ink-subtle hover:border-hairline-strong hover:text-ink",
              )}
            >
              <span
                aria-hidden
                className="size-2 rounded-full"
                style={{ backgroundColor: languageColor(lang) }}
              />
              <span>{lang}</span>
              <span className="font-mono text-[10.5px] text-ink-tertiary">{count}</span>
            </Link>
          ))}
          {allLangs.length > 0 && allTags.length > 0 && (
            <span aria-hidden className="mx-0.5 h-3.5 w-px bg-hairline-strong" />
          )}
          {allTags.map(([t, count]) => (
            <Link
              key={`tag:${t}`}
              href={buildHref({ tag: activeTag === t ? null : t })}
              className={cn(
                "flex h-7 items-center gap-1 rounded-chip border px-2.5 text-[12px] transition-colors",
                activeTag === t
                  ? "border-accent/55 bg-accent/15 font-medium text-ink"
                  : "border-hairline bg-surface text-ink-subtle hover:border-hairline-strong hover:text-ink",
              )}
            >
              <span>#{t}</span>
              <span className="font-mono text-[10.5px] text-ink-tertiary">{count}</span>
            </Link>
          ))}
        </div>
      )}

      {/* 双栏开源项目卡片墙 */}
      {visible.length === 0 ? (
        <div className="studio-card border-dashed px-6 py-14 text-center">
          <div className="mx-auto flex size-11 items-center justify-center rounded-card border border-hairline bg-surface-2">
            <FolderGit2 size={18} className="text-accent" aria-hidden />
          </div>
          <p className="mt-3.5 text-[15px] font-medium text-ink">
            {projects.length === 0 ? "还没有收录开源项目" : "当前筛选下暂无项目"}
          </p>
          <p className="mt-1 text-[13px] text-ink-subtle">
            {projects.length === 0
              ? "在上方粘贴 GitHub 链接或输入 owner/repo，自动拉取简介、主语言与 Star 数。"
              : "切换状态、语言或清除关键词看看全部。"}
          </p>
        </div>
      ) : (
        <ul className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
          {visible.map((project) => (
            <ProjectCard
              key={project.id}
              project={project}
              activeTag={activeTag}
              activeLang={activeLang}
              tagHref={(t) => buildHref({ tag: activeTag === t ? null : t })}
              langHref={(l) => buildHref({ lang: activeLang === l ? null : l })}
            />
          ))}
        </ul>
      )}
    </div>
  );
}

/* ---------------- 单张项目卡片 ---------------- */

const STATUS_BADGE_CLASS: Record<ProjectStatus, string> = {
  watching: "border-hairline bg-surface-2 text-ink-subtle",
  trying: "border-warning/35 bg-warning/12 text-warning",
  using: "border-success/35 bg-success/12 text-success",
  archived: "border-hairline bg-surface-2 text-ink-tertiary",
};

function ProjectCard({
  project,
  activeTag,
  activeLang,
  tagHref,
  langHref,
}: {
  project: ProjectRow;
  activeTag: string | null;
  activeLang: string | null;
  tagHref: (t: string) => string;
  langHref: (l: string) => string;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const [busy, setBusy] = React.useState(false);
  const [refreshing, setRefreshing] = React.useState(false);
  const [editing, setEditing] = React.useState(false);
  const [confirmDelete, setConfirmDelete] = React.useState(false);

  const [draftName, setDraftName] = React.useState(project.name);
  const [draftUrl, setDraftUrl] = React.useState(project.repo_url);
  const [draftHome, setDraftHome] = React.useState(project.homepage ?? "");
  const [draftLang, setDraftLang] = React.useState(project.language ?? "");
  const [draftDesc, setDraftDesc] = React.useState(project.description ?? "");
  const [draftTags, setDraftTags] = React.useState(project.tags);
  const [draftStatus, setDraftStatus] = React.useState<ProjectStatus>(project.status);

  const tagList = tagsFromString(project.tags);
  const hasNotes = Boolean(project.notes?.trim());
  const starText = formatStars(project.stars);

  React.useEffect(() => {
    if (!confirmDelete) return;
    const t = window.setTimeout(() => setConfirmDelete(false), 3000);
    return () => window.clearTimeout(t);
  }, [confirmDelete]);

  function openEdit() {
    setDraftName(project.name);
    setDraftUrl(project.repo_url);
    setDraftHome(project.homepage ?? "");
    setDraftLang(project.language ?? "");
    setDraftDesc(project.description ?? "");
    setDraftTags(project.tags);
    setDraftStatus(project.status);
    setEditing(true);
  }

  async function onSaveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (busy || !draftName.trim()) return;
    setBusy(true);
    const res = await updateProject({
      id: project.id,
      name: draftName,
      repoUrl: draftUrl,
      homepage: draftHome || null,
      language: draftLang || null,
      description: draftDesc || null,
      tags: draftTags,
      status: draftStatus,
    });
    setBusy(false);
    if (res.ok) {
      setEditing(false);
      router.refresh();
    } else {
      toast({ title: "保存失败", description: res.error, variant: "error" });
    }
  }

  async function onAdvanceStatus() {
    if (busy) return;
    setBusy(true);
    const next = nextProjectStatus(project.status);
    const res = await setProjectStatus({ id: project.id, status: next });
    setBusy(false);
    if (res.ok) {
      toast({ title: `已更新为「${PROJECT_STATUS_LABEL[next]}」`, variant: "success", duration: 2000 });
      router.refresh();
    } else {
      toast({ title: "状态更新失败", description: res.error, variant: "error" });
    }
  }

  async function onTogglePin() {
    if (busy) return;
    setBusy(true);
    const res = await setProjectPinned({ id: project.id, pinned: !project.pinned });
    setBusy(false);
    if (res.ok) router.refresh();
    else toast({ title: "操作失败", description: res.error, variant: "error" });
  }

  async function onRefreshMeta() {
    if (refreshing) return;
    setRefreshing(true);
    const res = await refreshProjectMeta({ id: project.id });
    setRefreshing(false);
    if (res.ok) {
      toast({
        title: "元信息已更新",
        description: res.data?.stars != null ? `当前 ★ ${formatStars(res.data.stars)}` : undefined,
        variant: "success",
        duration: 2200,
      });
      router.refresh();
    } else {
      toast({ title: "刷新失败", description: res.error, variant: "error" });
    }
  }

  async function onDelete() {
    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }
    setConfirmDelete(false);
    if (busy) return;
    setBusy(true);
    const res = await deleteProject({ id: project.id });
    setBusy(false);
    if (res.ok) {
      toast({ title: "已移除项目", variant: "success" });
      router.refresh();
    } else {
      toast({ title: "删除失败", description: res.error, variant: "error" });
    }
  }

  return (
    <li
      className={cn(
        "studio-card group relative flex flex-col justify-between p-4.5 transition-all duration-150 hover:border-hairline-strong hover:bg-surface-2/70",
        Boolean(project.pinned) && "border-accent/35",
      )}
    >
      {editing ? (
        <form onSubmit={onSaveEdit} className="flex flex-col gap-2.5">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <input
              autoFocus
              type="text"
              value={draftName}
              onChange={(e) => setDraftName(e.target.value)}
              placeholder="项目名称"
              aria-label="项目名称"
              className="h-8.5 rounded-btn border border-hairline bg-canvas/80 px-2.5 text-[13px] font-medium text-ink outline-none focus:border-accent"
            />
            <input
              type="text"
              value={draftLang}
              onChange={(e) => setDraftLang(e.target.value)}
              placeholder="主语言（如 TypeScript）"
              aria-label="主语言"
              className="h-8.5 rounded-btn border border-hairline bg-canvas/80 px-2.5 text-[13px] text-ink outline-none focus:border-accent"
            />
          </div>
          <input
            type="text"
            value={draftUrl}
            onChange={(e) => setDraftUrl(e.target.value)}
            placeholder="仓库地址 https://…"
            aria-label="仓库地址"
            className="h-8.5 rounded-btn border border-hairline bg-canvas/80 px-2.5 font-mono text-[12px] text-ink outline-none focus:border-accent"
          />
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <input
              type="text"
              value={draftHome}
              onChange={(e) => setDraftHome(e.target.value)}
              placeholder="官网 / 文档链接（可选）"
              aria-label="官网链接"
              className="h-8.5 rounded-btn border border-hairline bg-canvas/80 px-2.5 text-[12.5px] text-ink outline-none focus:border-accent"
            />
            <select
              value={draftStatus}
              onChange={(e) => setDraftStatus(e.target.value as ProjectStatus)}
              aria-label="追踪状态"
              className="h-8.5 rounded-btn border border-hairline bg-canvas/80 px-2.5 text-[12.5px] text-ink outline-none focus:border-accent"
            >
              {PROJECT_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {PROJECT_STATUS_LABEL[s]}
                </option>
              ))}
            </select>
          </div>
          <textarea
            value={draftDesc}
            onChange={(e) => setDraftDesc(e.target.value)}
            rows={2}
            placeholder="项目简介 / 吸引点"
            aria-label="项目简介"
            className="w-full resize-y rounded-btn border border-hairline bg-canvas/80 px-2.5 py-1.5 text-[13px] leading-relaxed text-ink outline-none focus:border-accent"
          />
          <input
            type="text"
            value={draftTags}
            onChange={(e) => setDraftTags(e.target.value)}
            placeholder="标签，逗号分隔"
            aria-label="标签"
            className="h-8.5 rounded-btn border border-hairline bg-canvas/80 px-2.5 text-[12.5px] text-ink outline-none focus:border-accent"
          />
          <div className="flex items-center justify-end gap-1.5">
            <button
              type="button"
              onClick={() => setEditing(false)}
              className="flex h-7.5 items-center gap-1 rounded-btn border border-hairline px-2.5 text-xs text-ink-subtle hover:border-hairline-strong hover:text-ink"
            >
              <X size={12.5} />
              取消
            </button>
            <button
              type="submit"
              disabled={busy || !draftName.trim()}
              className="flex h-7.5 items-center gap-1 rounded-btn bg-accent px-3 text-xs font-medium text-white hover:bg-accent-hover disabled:opacity-40"
            >
              {busy ? <Loader2 size={12.5} className="animate-spin" /> : <Check size={12.5} />}
              保存
            </button>
          </div>
        </form>
      ) : (
        <>
          <div>
            {/* 头部：仓库名 + 外链 + 右上悬停操作 */}
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  <a
                    href={project.repo_url}
                    target="_blank"
                    rel="noreferrer"
                    className="group/link inline-flex min-w-0 items-center gap-1.5 text-[15.5px] font-semibold tracking-tight text-ink transition-colors hover:text-accent"
                  >
                    {project.pinned > 0 && (
                      <Pin size={12.5} strokeWidth={2} className="shrink-0 text-accent" aria-hidden />
                    )}
                    <span className="truncate font-mono text-[14.5px]">{project.name}</span>
                    <ExternalLink
                      size={12.5}
                      className="shrink-0 text-ink-tertiary opacity-60 transition-opacity group-hover/link:opacity-100"
                    />
                  </a>
                  {project.homepage && (
                    <a
                      href={project.homepage}
                      target="_blank"
                      rel="noreferrer"
                      title={`打开官网：${project.homepage}`}
                      aria-label="打开项目官网"
                      className="flex size-6 shrink-0 items-center justify-center rounded-btn text-ink-tertiary transition-colors hover:bg-surface-3 hover:text-accent"
                    >
                      <Globe size={13} />
                    </a>
                  )}
                </div>

                {/* 元信息行：Star + 语言 + 托管站点 */}
                <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11.5px] text-ink-subtle">
                  {starText && (
                    <span className="inline-flex items-center gap-1 font-mono font-medium tabular-nums text-ink-muted">
                      <Star size={12} className="fill-warning/80 text-warning" aria-hidden />
                      {starText}
                    </span>
                  )}
                  {project.language && (
                    <Link
                      href={langHref(project.language)}
                      className={cn(
                        "inline-flex items-center gap-1.5 transition-colors hover:text-ink",
                        activeLang === project.language && "font-medium text-accent",
                      )}
                    >
                      <span
                        aria-hidden
                        className="size-2 rounded-full"
                        style={{ backgroundColor: languageColor(project.language) }}
                      />
                      {project.language}
                    </Link>
                  )}
                  <span className="font-mono text-[11px] text-ink-tertiary">{hostOf(project.repo_url)}</span>
                </div>
              </div>

              {/* 悬停操作组 */}
              <div
                className={cn(
                  "flex shrink-0 items-center gap-0.5 transition-opacity duration-150",
                  project.pinned || confirmDelete || refreshing
                    ? "opacity-100"
                    : "opacity-0 group-hover:opacity-100 focus-within:opacity-100",
                )}
              >
                <button
                  type="button"
                  onClick={onTogglePin}
                  disabled={busy}
                  title={project.pinned ? "取消置顶" : "置顶"}
                  aria-label={project.pinned ? "取消置顶" : "置顶"}
                  className={cn(
                    "flex size-7 items-center justify-center rounded-btn transition-colors hover:bg-surface-3",
                    project.pinned ? "text-accent" : "text-ink-tertiary hover:text-ink",
                  )}
                >
                  <Pin size={13.5} className={project.pinned ? "fill-current" : undefined} />
                </button>
                <button
                  type="button"
                  onClick={onRefreshMeta}
                  disabled={refreshing}
                  title="刷新仓库 Star 与简介"
                  aria-label="刷新仓库元信息"
                  className="flex size-7 items-center justify-center rounded-btn text-ink-tertiary transition-colors hover:bg-surface-3 hover:text-ink disabled:opacity-40"
                >
                  <RefreshCw size={13} className={refreshing ? "animate-spin text-accent" : undefined} />
                </button>
                <button
                  type="button"
                  onClick={openEdit}
                  disabled={busy}
                  title="编辑项目信息"
                  aria-label="编辑项目信息"
                  className="flex size-7 items-center justify-center rounded-btn text-ink-tertiary transition-colors hover:bg-surface-3 hover:text-ink"
                >
                  <Pencil size={13.5} />
                </button>
                <button
                  type="button"
                  onClick={onDelete}
                  disabled={busy}
                  title={confirmDelete ? "再点一次确认删除" : "删除项目"}
                  aria-label={confirmDelete ? "确认删除项目" : "删除项目"}
                  className={cn(
                    "flex h-7 items-center justify-center rounded-btn text-[11.5px] font-medium transition-colors",
                    confirmDelete
                      ? "bg-error/15 px-2 text-error"
                      : "size-7 text-ink-tertiary hover:bg-error/12 hover:text-error",
                  )}
                >
                  {confirmDelete ? "确认删除" : <Trash2 size={13.5} />}
                </button>
              </div>
            </div>

            {/* 简介 */}
            {project.description ? (
              <p className="mt-2.5 line-clamp-2 text-[13px] leading-relaxed text-ink-subtle">
                {project.description}
              </p>
            ) : (
              <p className="mt-2.5 text-[12.5px] text-ink-tertiary italic">暂无简介，可点右上角编辑或刷新</p>
            )}
          </div>

          {/* 底部：状态流转 + 标签 + 研究笔记入口 */}
          <div className="mt-4 flex flex-wrap items-center gap-1.5 border-t border-hairline/70 pt-3">
            <button
              type="button"
              onClick={onAdvanceStatus}
              disabled={busy}
              title={`点击切换为「${nextProjectStatusLabel(project.status)}」`}
              className={cn(
                "rounded-chip border px-2 py-0.5 text-[11px] font-medium transition-all hover:brightness-110 disabled:opacity-40",
                STATUS_BADGE_CLASS[project.status],
              )}
            >
              {PROJECT_STATUS_LABEL[project.status]}
            </button>

            {tagList.map((t) => (
              <Link
                key={t}
                href={tagHref(t)}
                className={cn(
                  "rounded-chip px-1.5 py-0.5 text-[11px] transition-colors",
                  activeTag === t
                    ? "bg-accent/18 font-medium text-accent"
                    : "bg-surface-2 text-ink-subtle hover:bg-surface-3 hover:text-ink",
                )}
              >
                #{t}
              </Link>
            ))}

            <div className="ml-auto flex items-center gap-2">
              <span className="font-mono text-[11px] tabular-nums text-ink-tertiary">
                {fmtWhen(project.updated_at, false)}
              </span>
              <Link
                href={`/projects/${project.id}`}
                title={hasNotes ? "查看/编辑研究笔记" : "写研究笔记"}
                className={cn(
                  "inline-flex h-7 items-center gap-1 rounded-btn px-2 text-[11.5px] font-medium transition-colors",
                  hasNotes
                    ? "bg-accent/14 text-accent hover:bg-accent/22"
                    : "text-ink-subtle hover:bg-surface-3 hover:text-ink",
                )}
              >
                <StickyNote size={12.5} />
                {hasNotes ? "笔记" : "写笔记"}
              </Link>
            </div>
          </div>
        </>
      )}
    </li>
  );
}
