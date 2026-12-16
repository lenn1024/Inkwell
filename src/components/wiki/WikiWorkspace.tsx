"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronDown, ChevronRight, FileText, Folder, Link2, Plus } from "lucide-react";
import type { TreeNode } from "@/lib/indexer";
import { createPage } from "@/lib/actions/pages";
import type { BacklinkItem, PageRef, WikiPageData } from "./types";
import { PageEditor } from "./PageEditor";
import { contentHref } from "@/lib/routes";

export interface WikiWorkspaceProps {
  page: WikiPageData;
  backlinks: BacklinkItem[];
  tree: TreeNode[];
  pages: PageRef[];
}

export function WikiWorkspace({ page, backlinks, tree, pages }: WikiWorkspaceProps) {
  return (
    <div className="flex h-full min-h-0">
      {/* 左：页面树 */}
      <aside className="hidden w-56 shrink-0 overflow-y-auto border-r border-hairline bg-surface px-2 py-3 lg:block">
        <div className="mb-1.5 flex items-center justify-between px-2">
          <span className="text-[11px] font-medium uppercase tracking-[0.4px] text-ink-subtle">
            页面
          </span>
          <NewPageButton />
        </div>
        <FileTree nodes={tree} currentPath={page.path} />
      </aside>

      {/* 中：纸页（深色画布留 16px 边距，暖纸页浮起） */}
      <div className="min-h-0 min-w-0 flex-1 overflow-y-auto bg-canvas p-4">
        <PageEditor page={page} pages={pages} />
      </div>

      {/* 右：反链面板 */}
      <aside className="hidden w-60 shrink-0 overflow-y-auto border-l border-hairline bg-surface px-3 py-4 xl:block">
        <BacklinksPanel backlinks={backlinks} />
      </aside>
    </div>
  );
}

/** 新建 Wiki 页面 → 跳转到新页（标题可随后在属性里改） */
function NewPageButton() {
  const router = useRouter();
  const [creating, setCreating] = React.useState(false);
  return (
    <button
      type="button"
      title="新建页面"
      aria-label="新建页面"
      disabled={creating}
      onClick={() => {
        setCreating(true);
        void createPage({ title: "未命名" }).then((res) => {
          setCreating(false);
          if (res.ok && res.data) router.push(contentHref(res.data.path));
          else router.refresh();
        });
      }}
      className="rounded-btn p-1 text-ink-tertiary transition-colors hover:bg-surface-3 hover:text-ink-muted disabled:opacity-50"
    >
      <Plus size={13} strokeWidth={1.5} />
    </button>
  );
}

function FileTree({ nodes, currentPath, depth = 0 }: { nodes: TreeNode[]; currentPath: string; depth?: number }) {
  return (
    <ul className="space-y-px">
      {nodes.map((node) =>
        node.kind === "folder" ? (
          <FolderRow key={node.path} node={node} currentPath={currentPath} depth={depth} />
        ) : (
          <PageRow key={node.path} node={node} active={node.path === currentPath} depth={depth} />
        ),
      )}
    </ul>
  );
}

function FolderRow({ node, currentPath, depth }: { node: TreeNode; currentPath: string; depth: number }) {
  const [open, setOpen] = React.useState(true);
  return (
    <li>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center gap-1.5 rounded-btn px-2 py-1 text-left text-sm text-ink-muted hover:bg-surface-3"
        style={{ paddingLeft: 8 + depth * 12 }}
      >
        {open ? (
          <ChevronDown size={14} strokeWidth={1.5} className="text-ink-tertiary" />
        ) : (
          <ChevronRight size={14} strokeWidth={1.5} className="text-ink-tertiary" />
        )}
        <Folder size={14} strokeWidth={1.5} className="text-ink-tertiary" />
        <span className="truncate">{node.name}</span>
      </button>
      {open && <FileTree nodes={node.children} currentPath={currentPath} depth={depth + 1} />}
    </li>
  );
}

function PageRow({ node, active, depth }: { node: TreeNode; active: boolean; depth: number }) {
  return (
    <li>
      <Link
        href={contentHref(node.path)}
        className={`flex items-center gap-1.5 rounded-btn px-2 py-1 text-sm ${
          active ? "bg-surface-2 text-ink" : "text-ink-muted hover:bg-surface-3"
        }`}
        style={{ paddingLeft: 8 + depth * 12 + 16 }}
      >
        <FileText size={13} strokeWidth={1.5} className={active ? "text-accent" : "text-ink-tertiary"} />
        <span className="truncate">{node.name}</span>
      </Link>
    </li>
  );
}

function BacklinksPanel({ backlinks }: { backlinks: BacklinkItem[] }) {
  return (
    <div>
      <h3 className="mb-2 flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-[0.4px] text-ink-subtle">
        <Link2 size={12} strokeWidth={1.5} />
        反向链接
      </h3>
      {backlinks.length === 0 ? (
        <p className="px-1 text-xs text-ink-tertiary">暂无反向链接</p>
      ) : (
        <ul className="space-y-1">
          {backlinks.map((b) => (
            <li key={b.id}>
              <Link
                href={contentHref(b.path)}
                title={b.snippet}
                className="block rounded-btn px-2 py-1.5 text-sm text-ink-muted hover:bg-surface-3"
              >
                <span className="block truncate">{b.title}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
