import { notFound } from "next/navigation";
import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { getPageByPath, listAllPageRefs } from "@/lib/indexer";
import { PageEditor } from "@/components/notes/PageEditor";
import { isValidDateStr } from "@/lib/dates";
import { getOrCreateJournalPage } from "@/lib/journal";

interface Params {
  date: string;
}

export async function generateMetadata({ params }: { params: Promise<Params> }) {
  const { date } = await params;
  return { title: isValidDateStr(date) ? `${date} · 日记` : "日记" };
}

export default async function JournalDayPage({ params }: { params: Promise<Params> }) {
  const { date } = await params;
  if (!isValidDateStr(date)) notFound();

  // 幂等：同一天永远只有一个文件
  const file = getOrCreateJournalPage(date);
  if (!file) notFound();

  const relPath = file.relPath;
  const row = getPageByPath(relPath) ?? undefined;

  return (
    <div className="min-h-0 flex-1 overflow-y-auto bg-canvas px-4 pb-10 pt-6 sm:px-6 lg:px-8">
      <Link
        href="/journal"
        className="mb-4 inline-flex h-8 items-center gap-1.5 rounded-btn pr-3 pl-1.5 text-[13px] font-medium text-ink-subtle transition-colors hover:bg-surface-2 hover:text-ink"
      >
        <ChevronLeft size={15} strokeWidth={1.75} aria-hidden />
        返回月历
      </Link>
      <PageEditor
        docTitle={file.frontmatter.title}
        page={{
          id: file.frontmatter.id,
          path: relPath,
          title: file.frontmatter.title,
          aliases: file.frontmatter.aliases,
          tags: file.frontmatter.tags,
          body: file.body,
          updatedAt: row?.updated_at ?? file.frontmatter.updated,
          wordCount: row?.word_count ?? 0,
        }}
        pages={listAllPageRefs()}
      />
    </div>
  );
}

export const dynamic = "force-dynamic";
