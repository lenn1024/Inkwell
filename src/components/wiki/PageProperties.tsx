"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Trash2, X } from "lucide-react";
import { deletePage, updatePage } from "@/lib/actions/pages";
import type { WikiPageData } from "./types";

interface Props {
  page: WikiPageData;
  onDone: () => void;
}

const inputCls =
  "w-full rounded-btn border border-hairline bg-surface-2 px-2.5 py-1.5 text-sm text-ink placeholder:text-ink-tertiary focus:border-accent focus:outline-none";

/** 属性浮层：深色弹层（与命令面板同族），编辑标题/别名/标签 + 删除 */
export function PageProperties({ page, onDone }: Props) {
  const router = useRouter();
  const [title, setTitle] = React.useState(page.title);
  const [aliases, setAliases] = React.useState(page.aliases.join(", "));
  const [tags, setTags] = React.useState(page.tags.join(", "));
  const [error, setError] = React.useState<string | null>(null);
  const [saving, setSaving] = React.useState(false);
  const [armDelete, setArmDelete] = React.useState(false);

  async function save() {
    setSaving(true);
    setError(null);
    const res = await updatePage({
      id: page.id,
      title: title.trim() || undefined,
      aliases: splitCsv(aliases),
      tags: splitCsv(tags),
    });
    setSaving(false);
    if (!res.ok) {
      setError(res.error ?? "保存失败");
      return;
    }
    onDone();
    router.refresh();
  }

  async function doDelete() {
    setError(null);
    const res = await deletePage({ id: page.id });
    if (!res.ok) {
      setError(res.error ?? "删除失败");
      setArmDelete(false);
      return;
    }
    onDone();
    router.push("/wiki");
    router.refresh();
  }

  return (
    <div
      className="fixed inset-0 z-40 flex items-start justify-end bg-[rgba(2,3,5,0.35)] p-16 animate-fade-in"
      onClick={onDone}
    >
      <div
        className="w-80 rounded-card border border-hairline bg-surface-3 p-4 animate-panel-in"
        style={{ boxShadow: "var(--tl-shadow-overlay), inset 0 1px 0 var(--tl-overlay-highlight)" }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-[11px] font-medium uppercase tracking-[0.4px] text-ink-subtle">
            页面属性
          </h2>
          <button
            type="button"
            onClick={onDone}
            aria-label="关闭"
            className="rounded-btn p-1 text-ink-tertiary hover:bg-surface-2 hover:text-ink-muted"
          >
            <X size={14} strokeWidth={1.5} />
          </button>
        </div>

        <dl className="space-y-3">
          <div>
            <dt className="mb-1 text-xs text-ink-subtle">标题</dt>
            <dd>
              <input
                className={inputCls}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
            </dd>
          </div>
          <div>
            <dt className="mb-1 text-xs text-ink-subtle">别名（逗号分隔，wikilink 可指向）</dt>
            <dd>
              <input
                className={inputCls}
                value={aliases}
                placeholder="GTD, Getting Things Done"
                onChange={(e) => setAliases(e.target.value)}
              />
            </dd>
          </div>
          <div>
            <dt className="mb-1 text-xs text-ink-subtle">标签（逗号分隔）</dt>
            <dd>
              <input
                className={inputCls}
                value={tags}
                placeholder="方法, 生活"
                onChange={(e) => setTags(e.target.value)}
              />
            </dd>
          </div>
        </dl>

        {error && <p className="mt-2 text-xs text-error">{error}</p>}

        <div className="mt-4 flex items-center justify-between">
          <button
            type="button"
            onClick={() => (armDelete ? void doDelete() : setArmDelete(true))}
            onBlur={() => setArmDelete(false)}
            className={`flex items-center gap-1.5 rounded-btn px-2 py-1.5 text-xs transition-colors ${
              armDelete
                ? "border border-error/50 bg-error/10 text-error"
                : "text-error/80 hover:bg-surface-2 hover:text-error"
            }`}
          >
            <Trash2 size={13} strokeWidth={1.5} />
            {armDelete ? "确认删除" : "删除页面"}
          </button>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={onDone}
              className="rounded-btn px-3 py-1.5 text-sm text-ink-muted hover:bg-surface-2"
            >
              取消
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => void save()}
              className="rounded-btn bg-accent px-3 py-1.5 text-sm font-medium text-white transition-colors hover:bg-accent-hover disabled:opacity-50"
            >
              {saving ? "保存中…" : "保存"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function splitCsv(s: string): string[] {
  return s
    .split(/[,，]/)
    .map((x) => x.trim())
    .filter(Boolean);
}
