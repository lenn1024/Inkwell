import type { Metadata } from "next";
import Link from "next/link";
import { Search } from "lucide-react";
import { searchAll, type SearchHit } from "@/lib/search";

export const metadata: Metadata = { title: "搜索" };

export default async function SearchPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const { q } = await searchParams;
  const query = (q ?? "").trim();
  const hits: SearchHit[] = query ? searchAll(query, 60) : [];
  const groups = groupHits(hits);

  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto w-full max-w-4xl px-5 py-6 sm:px-8 lg:px-10">
        <header className="mb-5 flex items-baseline gap-2.5">
          <h1 className="text-[22px] font-semibold tracking-tight text-ink">搜索</h1>
          <span className="text-xs text-ink-tertiary">
            {query ? `「${query}」命中 ${hits.length} 条` : "全文检索笔记、项目、金句、任务与收藏"}
          </span>
        </header>

        <form action="/search" method="get" className="mb-6 flex items-center gap-2">
          <input
            type="search"
            name="q"
            defaultValue={query}
            autoFocus
            placeholder="搜索笔记、开源项目、金句、任务、收藏…"
            className="h-10 w-full rounded-btn border border-hairline bg-surface px-3.5 text-[14.5px] text-ink shadow-card outline-none transition-colors placeholder:text-ink-tertiary focus:border-accent"
          />
          <button
            type="submit"
            className="flex h-10 shrink-0 items-center gap-1.5 rounded-btn bg-accent px-4 text-[13px] font-medium text-white transition-colors hover:bg-accent-hover"
          >
            <Search size={15} strokeWidth={1.75} aria-hidden />
            搜索
          </button>
        </form>

        {query && hits.length === 0 && (
          <div className="rounded-card border border-hairline bg-surface p-10 text-center">
            <p className="text-[15px] text-ink-muted">没有匹配的结果</p>
            <p className="mt-1 text-[13px] text-ink-subtle">试试更短的关键词，或检查拼写</p>
          </div>
        )}

        {groups.map((g) => (
          <section key={g.type} className="mb-6">
            <h2 className="mb-2 text-xs font-medium uppercase tracking-[0.4px] text-ink-subtle">
              {TYPE_LABEL[g.type]} · {g.hits.length}
            </h2>
            <ul className="space-y-2">
              {g.hits.map((hit) => (
                <SearchRow key={`${hit.type}:${hit.id}`} hit={hit} />
              ))}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}

const TYPE_LABEL: Record<SearchHit["type"], string> = {
  note: "笔记",
  poetry: "诗词歌赋",
  music: "音乐",
  video: "视频",
  gallery: "画廊",
  project: "开源项目",
  task: "任务",
  bookmark: "收藏",
  quote: "金词金句",
};

function groupHits(hits: SearchHit[]): { type: SearchHit["type"]; hits: SearchHit[] }[] {
  const order: SearchHit["type"][] = ["note", "poetry", "music", "video", "gallery", "project", "task", "bookmark", "quote"];
  const map = new Map<SearchHit["type"], SearchHit[]>();
  for (const hit of hits) {
    const arr = map.get(hit.type) ?? [];
    arr.push(hit);
    map.set(hit.type, arr);
  }
  return order.filter((t) => map.has(t)).map((t) => ({ type: t, hits: map.get(t)! }));
}

function SearchRow({ hit }: { hit: SearchHit }) {
  const href =
    hit.type === "task"
      ? "/tasks"
      : hit.type === "bookmark"
        ? `/bookmarks/${hit.id}`
        : hit.type === "quote"
          ? "/quotes"
          : hit.type === "project"
            ? `/projects/${hit.id}`
            : hit.type === "gallery"
              ? `/gallery?open=${encodeURIComponent(hit.id)}`
              : hit.type === "music"
                ? `/music?play=${encodeURIComponent(hit.id)}`
                : hit.type === "video"
                  ? `/videos?play=${encodeURIComponent(hit.id)}`
                  : hit.type === "poetry"
                    ? `/poetry?id=${encodeURIComponent(hit.id)}`
                    : contentPathHref(hit.path);
  const crumbs = hit.path
    ? hit.path.replace(/\.md$/, "").split("/")
    : hit.type === "bookmark"
      ? ["稍后读"]
      : hit.type === "quote"
        ? ["金词金句"]
        : hit.type === "project"
          ? ["开源项目"]
          : hit.type === "gallery"
            ? ["画廊"]
            : hit.type === "music"
              ? ["音乐 · 点击播放"]
              : hit.type === "video"
                ? ["视频 · 点击播放"]
                : hit.type === "poetry"
                  ? ["诗词歌赋"]
                  : ["任务"];
  return (
    <li>
      <Link
        href={href}
        className="studio-card block px-4 py-3 transition-colors hover:border-accent/50"
      >
        <span className="block truncate text-[15px] font-medium text-ink">{hit.title}</span>
        <span className="mt-0.5 block truncate text-xs text-ink-subtle">{crumbs.join(" / ")}</span>
      </Link>
    </li>
  );
}

function contentPathHref(path: string): string {
  const p = path.replace(/\.md$/, "");
  if (p.startsWith("notes/")) return `/notes/${encodeURIComponent(p.slice(6))}`;
  return "/notes";
}
