import { notFound } from "next/navigation";
import { getPageByPath, getWikiTree, getBacklinks, listWikiPageRefs } from "@/lib/indexer";
import { readPageFile } from "@/lib/content";
import { WikiWorkspace } from "@/components/wiki/WikiWorkspace";

interface Params {
  slug: string[];
}

export default async function WikiDetailPage({ params }: { params: Promise<Params> }) {
  const { slug } = await params;
  // Next.js 15 传给 params 的是未解码的百分号编码段 —— 必须逐段 decode
  const relPath = `wiki/${slug.map((s) => decodeURIComponent(s)).join("/")}.md`;

  const page = getPageByPath(relPath);
  if (!page) notFound();

  const disk = readPageFile(relPath);
  if (!disk) notFound();

  const backlinks = getBacklinks(page.id);
  const tree = getWikiTree();

  return (
    <WikiWorkspace
      page={{
        id: page.id,
        path: page.path,
        title: disk.frontmatter.title,
        aliases: disk.frontmatter.aliases,
        tags: disk.frontmatter.tags,
        body: disk.body,
        updatedAt: page.updated_at,
        wordCount: page.word_count,
      }}
      backlinks={backlinks.map((b) => ({
        id: b.source.id,
        title: b.source.title,
        path: b.source.path,
        snippet: "",
      }))}
      tree={tree}
      pages={listWikiPageRefs()}
    />
  );
}
