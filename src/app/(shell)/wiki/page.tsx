import { redirect } from "next/navigation";
import { getWikiTree } from "@/lib/indexer";

/** /wiki → 跳第一个页面（首页），保持「首页即入口」的克制设计 */
export default function WikiIndexPage() {
  const tree = getWikiTree();
  const first = flatten(tree)[0];
  if (first) {
    const slug = first.page.path.replace(/^wiki\//, "").replace(/\.md$/, "");
    // 逐段编码，斜杠保持为路径分隔符（整段 encodeURIComponent 会把 / 也编码）
    const encoded = slug.split("/").map(encodeURIComponent).join("/");
    redirect(`/wiki/${encoded}`);
  }
  return (
    <div className="flex h-full items-center justify-center">
      <p className="text-sm text-ink-subtle">
        知识库为空。运行 <code className="font-mono text-xs">pnpm seed</code> 或在命令面板新建页面。
      </p>
    </div>
  );
}

function flatten(nodes: { page?: { path: string }; children: unknown[] }[]): { page: { path: string } }[] {
  const out: { page: { path: string } }[] = [];
  const walk = (ns: { page?: { path: string }; children: unknown[] }[]) => {
    for (const n of ns) {
      if (n.page) out.push({ page: n.page });
      walk(n.children as { page?: { path: string }; children: unknown[] }[]);
    }
  };
  walk(nodes);
  return out;
}
