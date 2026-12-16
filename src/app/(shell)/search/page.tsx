import type { Metadata } from "next";
import Link from "next/link";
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
    <div className="min-h-0 flex-1 overflow-y-auto bg-canvas">
      <div className="mx-auto w-full max-w-3xl px-4 py-6">
        <header className="mb-5">
          <h1 className="text-lg font-medium text-ink">搜索</h1>
          <p className="mt-1 text-xs text-ink-tertiary">
            {query ? `「${query}」命中 ${hits.length} 条` : "输入关键词开始全文搜索"}
          </p>
        </header>

        <form action="/search" method="get" className="mb-6 flex items-center gap-2">
          <input
            type="search"
            name="q"
            defaultValue={query}
            autoFocus
            placeholder="搜索页面、笔记、日记、任务、收藏…"
            className="h-10 w-full rounded-btn border border-hairline bg-surface px-3 text-sm text-ink outline-none transition-colors placeholder:text-ink-tertiary focus:border-accent"
          />
          <button
            type="submit"
            className="h-10 shrink-0 rounded-btn bg-accent px-4 text-[13px] font-medium text-white transition-colors hover:bg-accent-hover"
          >
            搜索
          </button>
        </form>

        {query && hits.length === 0 && (
          <div className="rounded-card border border-hairline bg-surface p-10 text-center">
            <p className="text-sm text-ink-muted">没有匹配的结果</p>
            <p className="mt-1 text-xs text-ink-tertiary">试试更短的关键词，或检查拼写</p>
          </div>
        )}

        {groups.map((g) => (
          <section key={g.type} className="mb-6">
            <h2 className="mb-2 text-[11px] font-medium uppercase tracking-[0.4px] text-ink-subtle">
              {TYPE_LABEL[g.type]} · {g.hits.length}
            </h2>
            <ul className="space-y-1.5">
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
  wiki: "页面",
  note: "笔记",
  journal: "日记",
  inbox: "收件箱",
  task: "任务",
  bookmark: "收藏",
};

function groupHits(hits: SearchHit[]): { type: SearchHit["type"]; hits: SearchHit[] }[] {
  const order: SearchHit["type"][] = ["wiki", "note", "journal", "inbox", "task", "bookmark"];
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
    hit.type === "task" ? "/tasks" : hit.type === "bookmark" ? `/bookmarks/${hit.id}` : contentPathHref(hit.path);
  const crumbs = hit.path
    ? hit.path.replace(/\.md$/, "").split("/")
    : hit.type === "bookmark"
      ? ["稍后读"]
      : ["任务"];
  return (
    <li>
      <Link
        href={href}
        className="block rounded-card border border-hairline bg-surface px-4 py-2.5 transition-colors hover:border-accent/50"
      >
        <span className="block truncate text-sm text-ink">{hit.title}</span>
        <span className="mt-0.5 block truncate text-[11px] text-ink-tertiary">{crumbs.join(" / ")}</span>
      </Link>
    </li>
  );
}

function contentPathHref(path: string): string {
  const p = path.replace(/\.md$/, "");
  if (p.startsWith("wiki/")) return `/wiki/${p.slice(5)}`;
  if (p.startsWith("notes/")) return `/notes/${p.slice(6)}`;
  if (p.startsWith("journal/")) return `/journal/${p.split("/").pop()}`;
  return "/inbox";
}
