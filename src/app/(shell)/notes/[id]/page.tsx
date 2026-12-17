import { notFound } from "next/navigation";
import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { getPageByPath, listAllPageRefs } from "@/lib/indexer";
import { readPageFile } from "@/lib/content";
import { PageEditor } from "@/components/notes/PageEditor";

interface Params {
  id: string;
}

export async function generateMetadata({ params }: { params: Promise<Params> }) {
  const { id } = await params;
  const fileName = decodeURIComponent(id);
  return { title: `${fileName} · 笔记` };
}

export default async function NoteDetailPage({ params }: { params: Promise<Params> }) {
  const { id } = await params;
  const fileName = decodeURIComponent(id);
  const relPath = `notes/${fileName}.md`;

  const page = getPageByPath(relPath);
  if (!page) notFound();

  const disk = readPageFile(relPath);
  if (!disk) notFound();

  return (
    <div className="min-h-0 flex-1 overflow-y-auto bg-canvas">
      <div className="px-4 pb-10 pt-6 sm:px-6 lg:px-8">
        <Link
          href="/notes"
          className="mb-4 inline-flex h-8 items-center gap-1.5 rounded-btn pr-3 pl-1.5 text-[13px] font-medium text-ink-subtle transition-colors hover:bg-surface-2 hover:text-ink"
        >
          <ChevronLeft size={15} strokeWidth={1.75} aria-hidden />
          全部笔记
        </Link>
        <PageEditor
          metaEditable
          page={{
            id: page.id,
            path: relPath,
            title: disk.frontmatter.title,
            aliases: disk.frontmatter.aliases,
            tags: disk.frontmatter.tags,
            body: disk.body,
            updatedAt: page.updated_at,
            wordCount: page.word_count,
          }}
          pages={listAllPageRefs()}
        />
      </div>
    </div>
  );
}
