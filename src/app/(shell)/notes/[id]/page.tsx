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
    <div className="min-h-0 flex-1 overflow-y-auto bg-canvas p-4">
      <div className="mx-auto w-full max-w-[42rem] pb-6">
        <Link
          href="/notes"
          className="mb-3 inline-flex items-center gap-1 text-xs text-ink-tertiary transition-colors hover:text-ink-muted"
        >
          <ChevronLeft size={13} strokeWidth={1.5} />
          返回笔记列表
        </Link>
        <PageEditor
          docTitle={disk.frontmatter.title}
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
