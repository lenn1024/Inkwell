"use client";

import * as React from "react";
import {
  BookOpen,
  Feather,
  Heart,
  LayoutGrid,
  Loader2,
  Pin,
  Plus,
  ScrollText,
  Search,
  Sparkles,
} from "lucide-react";
import {
  formatAuthorColophon,
  POETRY_CATEGORIES,
  POETRY_CATEGORY_MAP,
  resolvePoetryHighlight,
  type PoetryCategory,
  type PoetryLayout,
  type PoetryWorkRow,
} from "@/lib/poetry-core";
import {
  deletePoetryWork,
  importStarterPoetryAction,
  togglePoetryFavorite,
  togglePoetryPin,
  updatePoetryWork,
} from "@/lib/actions/poetry";
import { InkLandscapeBackdrop, SealStamp } from "./SealStamp";
import { PoetryScrollStage } from "./PoetryScrollStage";
import { PoetryEditorModal } from "./PoetryEditorModal";
import { useToast } from "@/components/ui/Toast";
import { cn } from "@/lib/utils";

type CategoryFilter = "all" | "favorites" | PoetryCategory;
type ViewMode = "scroll" | "gallery";

export function PoetryStudio({
  initialWorks,
  initialSelectedId,
  initialOpenNew = false,
}: {
  initialWorks: PoetryWorkRow[];
  initialSelectedId?: string;
  initialOpenNew?: boolean;
}) {
  const { toast } = useToast();
  const [works, setWorks] = React.useState<PoetryWorkRow[]>(initialWorks);
  const [selectedId, setSelectedId] = React.useState<string | null>(
    () =>
      (initialSelectedId && initialWorks.some((w) => w.id === initialSelectedId)
        ? initialSelectedId
        : initialWorks[0]?.id) ?? null,
  );
  const [catFilter, setCatFilter] = React.useState<CategoryFilter>("all");
  const [dynastyFilter, setDynastyFilter] = React.useState<string>("all");
  const [query, setQuery] = React.useState("");
  const [viewMode, setViewMode] = React.useState<ViewMode>("scroll");
  const [fullscreen, setFullscreen] = React.useState(false);

  const [editorOpen, setEditorOpen] = React.useState(initialOpenNew);
  const [editingWork, setEditingWork] = React.useState<PoetryWorkRow | null>(null);
  const [seeding, setSeeding] = React.useState(false);

  // 快捷键：F 全屏赏读，Esc 退出全屏
  React.useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      const target = e.target as HTMLElement | null;
      const editable =
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable);
      if (editable) return;

      if (e.key === "Escape" && fullscreen) {
        e.preventDefault();
        setFullscreen(false);
      } else if ((e.key === "f" || e.key === "F") && !e.metaKey && !e.ctrlKey && !e.altKey && selectedId) {
        e.preventDefault();
        setFullscreen((v) => !v);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [fullscreen, selectedId]);

  const dynasties = React.useMemo(() => {
    const set = new Set<string>();
    for (const w of works) {
      if (w.dynasty.trim()) set.add(w.dynasty.trim());
    }
    return [...set];
  }, [works]);

  const filtered = React.useMemo(() => {
    let list = works;
    if (catFilter === "favorites") {
      list = list.filter((w) => w.favorite === 1);
    } else if (catFilter !== "all") {
      list = list.filter((w) => w.category === catFilter);
    }
    if (dynastyFilter !== "all") {
      list = list.filter((w) => w.dynasty.trim() === dynastyFilter);
    }
    const q = query.trim().toLowerCase();
    if (q) {
      list = list.filter(
        (w) =>
          w.title.toLowerCase().includes(q) ||
          w.author.toLowerCase().includes(q) ||
          w.dynasty.toLowerCase().includes(q) ||
          w.content.toLowerCase().includes(q) ||
          w.highlight.toLowerCase().includes(q) ||
          w.notes.toLowerCase().includes(q) ||
          w.tags.toLowerCase().includes(q),
      );
    }
    return list;
  }, [catFilter, dynastyFilter, query, works]);

  const activeWork = React.useMemo(
    () => filtered.find((w) => w.id === selectedId) ?? works.find((w) => w.id === selectedId) ?? filtered[0] ?? null,
    [filtered, selectedId, works],
  );

  const favCount = React.useMemo(() => works.filter((w) => w.favorite === 1).length, [works]);

  async function handleImportStarters() {
    if (seeding) return;
    setSeeding(true);
    try {
      const res = await importStarterPoetryAction();
      if (res.ok && res.data) {
        setWorks(res.data.works);
        if (res.data.works.length > 0) setSelectedId(res.data.works[0].id);
        toast({
          title: `已收录 ${res.data.added} 篇传世名作`,
          description: "涵盖古诗、宋词、古文、辞赋与元曲，可点击「竖排古籍」体验卷轴意境",
          variant: "success",
        });
      } else {
        toast({ title: "导入失败", description: res.error, variant: "error" });
      }
    } finally {
      setSeeding(false);
    }
  }

  async function handleChangeLayout(work: PoetryWorkRow, layout: PoetryLayout) {
    if (work.layout === layout) return;
    setWorks((prev) => prev.map((w) => (w.id === work.id ? { ...w, layout } : w)));
    const res = await updatePoetryWork({ id: work.id, layout });
    if (!res.ok) {
      setWorks((prev) => prev.map((w) => (w.id === work.id ? { ...w, layout: work.layout } : w)));
    }
  }

  async function handleToggleFavorite(work: PoetryWorkRow) {
    const next = work.favorite === 1 ? 0 : 1;
    setWorks((prev) => prev.map((w) => (w.id === work.id ? { ...w, favorite: next } : w)));
    const res = await togglePoetryFavorite({ id: work.id, favorite: next === 1 });
    if (!res.ok) {
      setWorks((prev) => prev.map((w) => (w.id === work.id ? { ...w, favorite: work.favorite } : w)));
    }
  }

  async function handleTogglePin(work: PoetryWorkRow) {
    const next = work.pinned === 1 ? 0 : 1;
    setWorks((prev) =>
      prev
        .map((w) => (w.id === work.id ? { ...w, pinned: next } : w))
        .sort((a, b) => b.pinned - a.pinned || b.favorite - a.favorite || b.updated_at.localeCompare(a.updated_at)),
    );
    const res = await togglePoetryPin({ id: work.id, pinned: next === 1 });
    if (!res.ok) {
      setWorks((prev) => prev.map((w) => (w.id === work.id ? { ...w, pinned: work.pinned } : w)));
    }
  }

  async function handleDelete(work: PoetryWorkRow) {
    const remaining = works.filter((w) => w.id !== work.id);
    setWorks(remaining);
    if (selectedId === work.id) {
      setSelectedId(remaining[0]?.id ?? null);
      setFullscreen(false);
    }
    const res = await deletePoetryWork({ id: work.id });
    if (res.ok) {
      toast({ title: `已移除《${work.title}》`, variant: "default", duration: 2200 });
    } else {
      setWorks(works);
      toast({ title: "删除失败", description: res.error, variant: "error" });
    }
  }

  function openNewModal() {
    setEditingWork(null);
    setEditorOpen(true);
  }

  function openEditModal(work: PoetryWorkRow) {
    setEditingWork(work);
    setEditorOpen(true);
  }

  return (
    <div className="relative flex h-full min-h-0 flex-col overflow-hidden">
      {/* 淡墨远山与轻烟意境背景 */}
      <InkLandscapeBackdrop />

      {/* 顶部雅致标题与筛选区 */}
      <header className="relative z-10 shrink-0 px-5 pt-5 pb-3 sm:px-8">
        <div className="mx-auto flex max-w-[1360px] flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <SealStamp text="雅集" variant="solid" size="md" />
            <div>
              <div className="flex items-baseline gap-2.5">
                <h1 className="font-serif text-[23px] font-semibold tracking-[0.06em] text-ink">
                  诗词歌赋
                </h1>
                <span className="hidden text-[12px] tracking-wider text-ink-tertiary sm:inline">
                  {works.length > 0 ? `藏卷 ${works.length} 篇 · 珍藏 ${favCount} 篇` : "藏诗录文 · 宣纸雅集"}
                </span>
              </div>
            </div>
          </div>

          {/* 右侧操作：视图切换 + 手录新篇 */}
          <div className="flex items-center gap-2">
            {works.length > 0 && (
              <div className="inline-flex items-center rounded-full border border-hairline bg-surface/70 p-0.5 backdrop-blur-md">
                <button
                  type="button"
                  onClick={() => setViewMode("scroll")}
                  className={cn(
                    "flex h-7.5 items-center gap-1.5 rounded-full px-3 text-[12px] font-medium transition-colors",
                    viewMode === "scroll" ? "bg-surface-4 text-ink" : "text-ink-subtle hover:text-ink",
                  )}
                >
                  <ScrollText size={13} />
                  展卷赏读
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode("gallery")}
                  className={cn(
                    "flex h-7.5 items-center gap-1.5 rounded-full px-3 text-[12px] font-medium transition-colors",
                    viewMode === "gallery" ? "bg-surface-4 text-ink" : "text-ink-subtle hover:text-ink",
                  )}
                >
                  <LayoutGrid size={13} />
                  长廊总览
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={openNewModal}
              className="flex h-9 items-center gap-1.5 rounded-full bg-[#b83b2a] px-4 text-[13px] font-medium text-[#fdf7f2] shadow-[0_6px_18px_-5px_rgba(184,59,42,0.55)] transition-all hover:bg-[#a23223] active:scale-[0.985]"
            >
              <Plus size={15} strokeWidth={2.1} />
              <span>录新篇</span>
            </button>
          </div>
        </div>

        {/* 体裁过滤胶囊 + 朝代 + 搜索 */}
        {works.length > 0 && (
          <div className="mx-auto mt-3.5 flex max-w-[1360px] flex-wrap items-center gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <CategoryPill
                active={catFilter === "all"}
                onClick={() => setCatFilter("all")}
                label={`全部 (${works.length})`}
              />
              {POETRY_CATEGORIES.map((cat) => {
                const n = works.filter((w) => w.category === cat.id).length;
                return (
                  <CategoryPill
                    key={cat.id}
                    active={catFilter === cat.id}
                    onClick={() => setCatFilter(cat.id)}
                    seal={cat.seal}
                    label={`${cat.label}${n > 0 ? ` · ${n}` : ""}`}
                  />
                );
              })}
              <CategoryPill
                active={catFilter === "favorites"}
                onClick={() => setCatFilter("favorites")}
                icon={<Heart size={11.5} className="text-[#b83b2a]" fill={catFilter === "favorites" ? "currentColor" : "none"} />}
                label={`珍藏 (${favCount})`}
              />
            </div>

            <div className="flex-1" />

            {dynasties.length > 1 && (
              <select
                aria-label="按朝代筛选"
                value={dynastyFilter}
                onChange={(e) => setDynastyFilter(e.target.value)}
                className="h-8.5 rounded-full border border-hairline bg-surface/75 px-3 text-[12px] text-ink-muted backdrop-blur-md outline-none focus:border-accent"
              >
                <option value="all">全部朝代</option>
                {dynasties.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            )}

            <div className="relative w-full sm:w-56">
              <Search
                size={13.5}
                className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-ink-tertiary"
              />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="搜篇名、作者、名句…"
                className="h-8.5 w-full rounded-full border border-hairline bg-surface/75 pr-3 pl-8.5 text-[12.5px] text-ink backdrop-blur-md outline-none placeholder:text-ink-tertiary focus:border-accent"
              />
            </div>
          </div>
        )}
      </header>

      {/* ========== 主内容区 ========== */}
      <div className="relative z-10 min-h-0 flex-1 overflow-hidden px-5 pb-5 sm:px-8">
        {works.length === 0 ? (
          /* 空态：极具东方书房意境的初见卷首 */
          <div className="flex h-full items-center justify-center overflow-y-auto py-4">
            <div className="paper-sheet relative mx-auto max-w-[680px] overflow-hidden rounded-[24px] border border-paper-hairline bg-paper-bg px-8 py-12 text-center shadow-paper sm:px-14 sm:py-16">
              <div
                aria-hidden
                className="pointer-events-none absolute inset-3.5 rounded-[16px] border border-paper-hairline/75"
              />
              <div className="relative flex flex-col items-center">
                <SealStamp text="雅集" variant="solid" size="lg" />
                <h2 className="mt-5 font-serif text-[26px] font-semibold tracking-[0.12em] text-paper-ink sm:text-[30px]">
                  一卷宣纸，藏尽风雅
                </h2>
                <p className="mt-3 max-w-md font-serif text-[14.5px] leading-[2] text-paper-ink-muted">
                  收录令你心动的一诗、一词、一篇古文或辞赋。支持横排雅读与竖排古籍卷轴、遮句背诵、笺注赏析，以及一键导出高清宣纸意境书签。
                </p>

                <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
                  <button
                    type="button"
                    onClick={openNewModal}
                    className="flex h-10 items-center gap-2 rounded-full bg-[#b83b2a] px-5 text-[13.5px] font-medium text-[#fdf7f2] shadow-[0_8px_22px_-6px_rgba(184,59,42,0.55)] transition-all hover:bg-[#a23223]"
                  >
                    <Feather size={15} />
                    手录第一篇
                  </button>
                  <button
                    type="button"
                    disabled={seeding}
                    onClick={() => void handleImportStarters()}
                    className="flex h-10 items-center gap-2 rounded-full border border-paper-hairline-strong bg-paper-card px-5 text-[13px] font-medium text-paper-ink transition-colors hover:bg-paper-tint disabled:opacity-50"
                  >
                    {seeding ? <Loader2 size={14.5} className="animate-spin" /> : <Sparkles size={14.5} className="text-[#b83b2a]" />}
                    导入 8 篇传世名作体验
                  </button>
                </div>
              </div>
            </div>
          </div>
        ) : filtered.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center text-center">
            <BookOpen size={28} strokeWidth={1.4} className="text-ink-tertiary" />
            <p className="mt-3 font-serif text-[15px] text-ink-muted">此间未觅得匹配篇目</p>
            <button
              type="button"
              onClick={() => {
                setCatFilter("all");
                setDynastyFilter("all");
                setQuery("");
              }}
              className="mt-3 rounded-full border border-hairline bg-surface/75 px-3.5 py-1.5 text-[12px] text-ink-subtle hover:text-ink"
            >
              重置筛选
            </button>
          </div>
        ) : viewMode === "gallery" ? (
          /* 长廊总览视图：如博物馆展柜般的宣纸藏品卡片阵 */
          <div className="h-full overflow-y-auto pt-1 pb-6">
            <div className="mx-auto grid max-w-[1360px] grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {filtered.map((work) => {
                const cat = POETRY_CATEGORY_MAP[work.category] ?? POETRY_CATEGORY_MAP.shi;
                const quote = resolvePoetryHighlight(work);
                return (
                  <article
                    key={work.id}
                    onClick={() => {
                      setSelectedId(work.id);
                      setViewMode("scroll");
                    }}
                    className="paper-sheet group relative flex cursor-pointer flex-col justify-between overflow-hidden rounded-[18px] border border-paper-hairline bg-paper-bg p-5 text-paper-ink shadow-card transition-all duration-300 hover:-translate-y-1 hover:shadow-paper"
                  >
                    <div
                      aria-hidden
                      className="pointer-events-none absolute inset-2 rounded-[12px] border border-paper-hairline/60"
                    />
                    <div className="relative">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <SealStamp text={cat.seal} variant="solid" size="xs" />
                          <span className="font-serif text-[12px] tracking-wider text-paper-ink-muted">
                            {formatAuthorColophon(work.dynasty, work.author)}
                          </span>
                        </div>
                        <div className="flex items-center gap-1">
                          {work.pinned === 1 && <Pin size={12} className="text-paper-accent" />}
                          {work.favorite === 1 && <Heart size={12.5} className="text-[#b83b2a]" fill="currentColor" />}
                        </div>
                      </div>

                      <h3 className="mt-3 font-serif text-[19px] font-semibold tracking-[0.04em] text-paper-ink transition-colors group-hover:text-[#b83b2a]">
                        {work.title}
                      </h3>

                      <p className="mt-3 line-clamp-3 font-serif text-[14px] leading-[1.9] text-paper-body/90">
                        「{quote}」
                      </p>
                    </div>

                    <div className="relative mt-5 flex items-center justify-between border-t border-paper-hairline/80 pt-3 text-[11px] text-paper-ink-subtle">
                      <span>{work.layout === "vertical" ? "竖排古籍" : "横排雅读"}</span>
                      <span className="font-serif text-[#b83b2a]/85 opacity-0 transition-opacity group-hover:opacity-100">
                        展卷赏读 →
                      </span>
                    </div>
                  </article>
                );
              })}
            </div>
          </div>
        ) : (
          /* 展卷赏读主视图：左侧典藏书目签 + 右侧大宣纸展卷主台 */
          <div className="mx-auto grid h-full max-w-[1360px] grid-cols-1 gap-5 lg:grid-cols-[310px_minmax(0,1fr)] xl:grid-cols-[340px_minmax(0,1fr)]">
            {/* 左：典藏书目签列表 */}
            <aside className="flex min-h-0 flex-col overflow-hidden rounded-[18px] border border-hairline bg-surface/68 backdrop-blur-xl">
              <div className="flex shrink-0 items-center justify-between border-b border-hairline px-4 py-2.5 text-[11.5px] text-ink-tertiary">
                <span>典藏卷目</span>
                <span className="font-mono tabular-nums">{filtered.length} 篇</span>
              </div>
              <div className="min-h-0 flex-1 overflow-y-auto p-2 space-y-1">
                {filtered.map((work) => {
                  const active = activeWork?.id === work.id;
                  const cat = POETRY_CATEGORY_MAP[work.category] ?? POETRY_CATEGORY_MAP.shi;
                  const quote = resolvePoetryHighlight(work);
                  return (
                    <button
                      key={work.id}
                      type="button"
                      onClick={() => setSelectedId(work.id)}
                      className={cn(
                        "group relative flex w-full flex-col gap-1.5 rounded-[13px] px-3.5 py-3 text-left transition-all duration-150",
                        active
                          ? "bg-surface-4/95 shadow-xs ring-1 ring-hairline-strong"
                          : "hover:bg-surface-2/80",
                      )}
                    >
                      {active && (
                        <span
                          aria-hidden
                          className="absolute top-3 bottom-3 left-0 w-[3px] rounded-r-full bg-[#b83b2a]"
                        />
                      )}
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-2">
                          <SealStamp text={cat.seal} variant={active ? "solid" : "outline"} size="xs" />
                          <span className="truncate font-serif text-[14.5px] font-semibold text-ink">
                            {work.title}
                          </span>
                        </div>
                        <div className="flex shrink-0 items-center gap-1">
                          {work.pinned === 1 && <Pin size={11.5} className="text-accent" />}
                          {work.favorite === 1 && (
                            <Heart size={12} className="text-[#b83b2a]" fill="currentColor" />
                          )}
                        </div>
                      </div>

                      <p className="truncate font-serif text-[11.5px] text-ink-subtle">
                        {formatAuthorColophon(work.dynasty, work.author)}
                      </p>

                      {quote && (
                        <p className="line-clamp-1 font-serif text-[12px] text-ink-tertiary">
                          {quote}
                        </p>
                      )}
                    </button>
                  );
                })}
              </div>
            </aside>

            {/* 右：宣纸展卷主台（独立顺滑滚动，占 70%+ 视口主角空间） */}
            <div className="min-h-0 overflow-y-auto pr-0.5 pb-4">
              {activeWork && (
                <PoetryScrollStage
                  work={activeWork}
                  onToggleFullscreen={() => setFullscreen(true)}
                  onChangeLayout={(layout) => void handleChangeLayout(activeWork, layout)}
                  onToggleFavorite={() => void handleToggleFavorite(activeWork)}
                  onTogglePin={() => void handleTogglePin(activeWork)}
                  onEdit={() => openEditModal(activeWork)}
                  onDelete={() => void handleDelete(activeWork)}
                />
              )}
            </div>
          </div>
        )}
      </div>

      {/* ========== 全屏静心赏读模式 ========== */}
      {fullscreen && activeWork && (
        <div className="fixed inset-0 z-50 flex animate-fade-in flex-col overflow-y-auto bg-canvas/94 p-4 backdrop-blur-2xl sm:p-8">
          <InkLandscapeBackdrop />
          <div className="relative z-10 my-auto">
            <PoetryScrollStage
              work={activeWork}
              fullscreen
              onToggleFullscreen={() => setFullscreen(false)}
              onChangeLayout={(layout) => void handleChangeLayout(activeWork, layout)}
              onToggleFavorite={() => void handleToggleFavorite(activeWork)}
              onTogglePin={() => void handleTogglePin(activeWork)}
              onEdit={() => openEditModal(activeWork)}
              onDelete={() => void handleDelete(activeWork)}
            />
          </div>
        </div>
      )}

      {/* 录入 / 修订弹窗 */}
      <PoetryEditorModal
        open={editorOpen}
        onOpenChange={setEditorOpen}
        editing={editingWork}
        onSaved={(saved, isNew) => {
          if (isNew) {
            setWorks((prev) => [saved, ...prev]);
            setSelectedId(saved.id);
          } else {
            setWorks((prev) => prev.map((w) => (w.id === saved.id ? saved : w)));
          }
        }}
      />
    </div>
  );
}

function CategoryPill({
  active,
  label,
  seal,
  icon,
  onClick,
}: {
  active: boolean;
  label: string;
  seal?: string;
  icon?: React.ReactNode;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-[12px] font-medium backdrop-blur-md transition-all",
        active
          ? "border-[#b83b2a]/50 bg-[#b83b2a]/12 text-ink shadow-xs"
          : "border-hairline bg-surface/65 text-ink-subtle hover:border-hairline-strong hover:text-ink",
      )}
    >
      {seal && (
        <span
          className={cn(
            "inline-flex size-4 items-center justify-center rounded-[3px] font-serif text-[10px] font-semibold",
            active ? "bg-[#b83b2a] text-[#fdf7f2]" : "bg-surface-3 text-ink-muted",
          )}
        >
          {seal}
        </span>
      )}
      {icon}
      <span>{label}</span>
    </button>
  );
}
