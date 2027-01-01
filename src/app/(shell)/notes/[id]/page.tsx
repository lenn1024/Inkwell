import { notFound } from "next/navigation";
import { getPageByPath, listAllPageRefs } from "@/lib/indexer";
import { readPageFile } from "@/lib/content";
import { listAttachmentsByPage } from "@/lib/attachments";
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

  const attachments = listAttachmentsByPage(page.id);

  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="px-4 pt-5 pb-12 sm:px-6 lg:px-8">
        <PageEditor
          metaEditable
          pinned={Boolean(page.pinned)}
          initialAttachments={attachments}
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
