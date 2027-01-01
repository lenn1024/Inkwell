import { notFound } from "next/navigation";
import { getBacklinks, getPageByPath, listAllPageRefs } from "@/lib/indexer";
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

export default async function NoteDetailPage({
  params,
  searchParams,
}: {
  params: Promise<Params>;
  searchParams: Promise<{ edit?: string }>;
}) {
  const [{ id }, { edit }] = await Promise.all([params, searchParams]);
  const fileName = decodeURIComponent(id);
  const relPath = `notes/${fileName}.md`;

  const page = getPageByPath(relPath);
  if (!page) notFound();

  const disk = readPageFile(relPath);
  if (!disk) notFound();

  const attachments = listAttachmentsByPage(page.id);
  const backlinks = getBacklinks(page.id).map((b) => ({
    id: b.source.id,
    title: b.source.title,
    path: b.source.path,
    updatedAt: b.source.updated_at,
  }));

  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="px-4 pt-5 pb-12 sm:px-6 lg:px-8">
        <PageEditor
          metaEditable
          pinned={Boolean(page.pinned)}
          initialMode={edit === "1" ? "edit" : "read"}
          initialAttachments={attachments}
          backlinks={backlinks}
          page={{
            id: page.id,
            path: relPath,
            title: disk.frontmatter.title,
            aliases: disk.frontmatter.aliases,
            tags: disk.frontmatter.tags,
            body: disk.body,
            createdAt: disk.frontmatter.created || page.created_at,
            updatedAt: page.updated_at,
            wordCount: page.word_count,
          }}
          pages={listAllPageRefs()}
        />
      </div>
    </div>
  );
}
