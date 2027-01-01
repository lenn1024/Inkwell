"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Check, Copy, Download, FileArchive, FolderOpen, Palette, RefreshCw, Upload } from "lucide-react";
import { useToast } from "@/components/ui/Toast";
import { rebuildIndexAction, importBackup } from "@/lib/actions/settings";
import { ThemeSelector } from "./ThemeSelector";
import type { DataStats } from "@/lib/settings";
import { cn } from "@/lib/utils";

function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} kB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

const COUNT_ITEMS: Array<{ key: keyof DataStats["counts"]; label: string }> = [
  { key: "note", label: "笔记" },
  { key: "poetry", label: "诗词歌赋" },
  { key: "quotes", label: "金词金句" },
  { key: "tasksOpen", label: "待办任务" },
  { key: "tasksDone", label: "已完成" },
  { key: "bookmarks", label: "收藏" },
  { key: "projects", label: "开源项目" },
  { key: "gallery", label: "画廊图片" },
  { key: "music", label: "本地音乐" },
  { key: "videos", label: "本地视频" },
];

export function SettingsBoard({ stats }: { stats: DataStats }) {
  const router = useRouter();
  const { toast } = useToast();
  const [rebuilding, setRebuilding] = React.useState(false);
  const [importing, setImporting] = React.useState(false);
  const [copiedPath, setCopiedPath] = React.useState(false);
  const [pickedFile, setPickedFile] = React.useState<string | null>(null);
  const fileInputRef = React.useRef<HTMLInputElement>(null);

  async function handleCopyPath() {
    try {
      await navigator.clipboard.writeText(stats.dataDir);
      setCopiedPath(true);
      window.setTimeout(() => setCopiedPath(false), 1800);
      toast({ title: "已复制数据目录路径", variant: "success", duration: 2000 });
    } catch {
      toast({ title: "复制失败", variant: "error" });
    }
  }

  async function handleRebuild() {
    setRebuilding(true);
    try {
      const result = await rebuildIndexAction();
      if (result.ok && result.data) {
        toast({ title: "索引重建完成", description: `共 ${result.data.pages} 个文件`, variant: "success" });
        router.refresh();
      } else {
        toast({ title: "索引重建失败", description: result.error, variant: "error" });
      }
    } catch {
      toast({ title: "索引重建失败", variant: "error" });
    } finally {
      setRebuilding(false);
    }
  }

  async function handleImport(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const input = fileInputRef.current;
    if (!input?.files?.length) {
      toast({ title: "请先选择备份 zip 文件", variant: "error" });
      return;
    }
    const fd = new FormData();
    fd.set("file", input.files[0]);
    setImporting(true);
    try {
      const result = await importBackup(fd);
      if (result.ok && result.data) {
        const d = result.data;
        const parts = [`${d.files} 个文件`];
        if (d.hasDb) parts.push(`${d.tables} 张数据表合并`);
        parts.push(`索引 ${d.pages} 页`);
        toast({ title: "导入完成", description: parts.join("，"), variant: "success" });
        input.value = "";
        setPickedFile(null);
        router.refresh();
      } else {
        toast({ title: "导入失败", description: result.error, variant: "error" });
      }
    } catch {
      toast({ title: "导入失败", description: "导入过程出现异常，未完成", variant: "error" });
    } finally {
      setImporting(false);
    }
  }

  return (
    <div className="flex flex-col gap-5">
      <header className="flex items-baseline gap-2.5">
        <h1 className="text-[22px] font-semibold tracking-tight text-ink">设置</h1>
        <span className="text-xs text-ink-tertiary">外观 · 数据 · 索引与备份</span>
      </header>

      {/* 外观（主题可视化色板） */}
      <section className="studio-card p-5">
        <h2 className="flex items-center gap-2 text-[15px] font-semibold text-ink">
          <Palette size={16} strokeWidth={1.7} className="text-accent" />
          外观主题
        </h2>
        <p className="mt-1 text-[13px] text-ink-subtle">
          切换即生效并保存在本地；侧栏底部也可一键轮换外观。
        </p>
        <ThemeSelector />
      </section>

      {/* 数据概况 */}
      <section className="studio-card p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-[15px] font-semibold text-ink">
            <FolderOpen size={16} strokeWidth={1.7} className="text-accent" />
            本地数据目录
          </h2>
          <span className="font-mono text-xs text-ink-tertiary">
            合计 {formatBytes(stats.bytes.total)}
          </span>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-2">
          <code className="rounded-btn border border-hairline bg-surface-2 px-3 py-1.5 font-mono text-[12.5px] text-ink-muted">
            {stats.dataDir}
          </code>
          <button
            type="button"
            onClick={() => void handleCopyPath()}
            className="flex h-8 items-center gap-1.5 rounded-btn border border-hairline bg-surface-2 px-2.5 text-xs text-ink-subtle transition-colors hover:border-hairline-strong hover:text-ink"
          >
            {copiedPath ? <Check size={13} className="text-success" /> : <Copy size={13} />}
            {copiedPath ? "已复制" : "复制路径"}
          </button>
        </div>

        <dl className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5">
          {COUNT_ITEMS.map((item) => (
            <div
              key={item.key}
              className="rounded-btn border border-hairline bg-surface-2/60 px-3 py-2.5"
            >
              <dt className="text-[11.5px] text-ink-subtle">{item.label}</dt>
              <dd className="mt-1 font-mono text-[18px] font-semibold tabular-nums text-ink">
                {stats.counts[item.key]}
              </dd>
            </div>
          ))}
        </dl>

        <p className="mt-3.5 font-mono text-[11.5px] text-ink-tertiary">
          SQLite {formatBytes(stats.bytes.db)} · Markdown {stats.mdFiles} 个文件 ({formatBytes(stats.bytes.content)}) ·
          附件 {formatBytes(stats.bytes.uploads)}
        </p>
      </section>

      {/* 索引与备份双栏 */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <section className="studio-card flex flex-col justify-between p-5">
          <div>
            <h2 className="text-[15px] font-semibold text-ink">全文与双链索引</h2>
            <p className="mt-1.5 text-[13px] leading-relaxed text-ink-subtle">
              如果 Markdown 文件被外部编辑器修改，可在此一键同步 SQLite 索引。
            </p>
          </div>
          <button
            type="button"
            onClick={handleRebuild}
            disabled={rebuilding}
            className={cn(
              "mt-4 flex h-9 w-fit items-center gap-2 rounded-btn border border-hairline-strong bg-surface-2 px-3.5 text-[13px] font-medium text-ink",
              "transition-colors duration-150 hover:border-accent/55 hover:bg-surface-3 disabled:cursor-not-allowed disabled:opacity-50",
            )}
          >
            <RefreshCw size={14} strokeWidth={1.7} className={rebuilding ? "animate-spin" : undefined} aria-hidden />
            {rebuilding ? "重建中…" : "重建索引"}
          </button>
        </section>

        <section className="studio-card flex flex-col justify-between p-5">
          <div>
            <h2 className="text-[15px] font-semibold text-ink">导出快照</h2>
            <p className="mt-1.5 text-[13px] leading-relaxed text-ink-subtle">
              将数据库与全部 Markdown、附件打包为单个 zip 文件，随时迁移或归档。
            </p>
          </div>
          <a
            href="/api/settings/export"
            download
            className="mt-4 flex h-9 w-fit items-center gap-2 rounded-btn bg-accent px-4 text-[13px] font-medium text-white shadow-sm transition-colors hover:bg-accent-hover"
          >
            <Download size={14} strokeWidth={1.85} aria-hidden />
            导出 zip 备份
          </a>
        </section>
      </div>

      {/* 合并导入 */}
      <section className="studio-card p-5">
        <h2 className="text-[15px] font-semibold text-ink">合并式恢复</h2>
        <p className="mt-1 text-[13px] text-ink-subtle">
          从 zip 备份恢复：同名文件覆盖、数据库按主键合并，导入后自动重建索引，不会删除现有数据。
        </p>
        <form onSubmit={handleImport} className="mt-4 flex flex-wrap items-center gap-2.5">
          <input
            ref={fileInputRef}
            type="file"
            accept=".zip"
            aria-label="选择备份 zip 文件"
            onChange={(e) => setPickedFile(e.target.files?.[0]?.name ?? null)}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="flex h-9 items-center gap-2 rounded-btn border border-dashed border-hairline-strong bg-surface-2/70 px-3.5 text-[13px] text-ink-muted transition-colors hover:border-accent/60 hover:text-ink"
          >
            <FileArchive size={14} strokeWidth={1.7} className="text-accent" />
            {pickedFile ?? "选择备份 .zip 文件"}
          </button>
          <button
            type="submit"
            disabled={importing || !pickedFile}
            className="flex h-9 items-center gap-1.5 rounded-btn bg-accent px-4 text-[13px] font-medium text-white shadow-sm transition-colors hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Upload size={14} strokeWidth={1.85} aria-hidden />
            {importing ? "导入中…" : "开始导入"}
          </button>
        </form>
      </section>
    </div>
  );
}
