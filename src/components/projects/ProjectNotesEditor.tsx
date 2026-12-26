"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { EditorContent, useEditor, type Editor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { Placeholder } from "@tiptap/extensions";
import TaskList from "@tiptap/extension-task-list";
import TaskItem from "@tiptap/extension-task-item";
import Image from "@tiptap/extension-image";
import { Markdown } from "tiptap-markdown";
import { ExternalLink, Globe, Star } from "lucide-react";
import { Highlight } from "@/lib/markdown/Highlight";
import { PaperUnderline } from "@/lib/markdown/Underline";
import { ImageUpload } from "@/lib/markdown/ImageUpload";
import { saveProjectNotes, setProjectStatus, updateProject } from "@/lib/actions/projects";
import { resetSaveIndicator, setSaveIndicator } from "@/lib/save-indicator";
import { useGlobalHotkeys } from "@/lib/hotkeys";
import { EditorToolbar } from "@/components/notes/EditorToolbar";
import { useToast } from "@/components/ui/Toast";
import {
  formatStars,
  languageColor,
  PROJECT_STATUS_LABEL,
  PROJECT_STATUSES,
  type ProjectRow,
  type ProjectStatus,
} from "@/lib/projects-core";
import { hostOf } from "@/lib/bookmarks-core";

const AUTOSAVE_DELAY = 800;

function getMarkdown(editor: Editor): string | null {
  const md = (editor.storage as unknown as Record<string, { getMarkdown?: () => string }>).markdown;
  return typeof md?.getMarkdown === "function" ? md.getMarkdown() : null;
}

export function ProjectNotesEditor({ project }: { project: ProjectRow }) {
  const router = useRouter();
  const { toast } = useToast();
  const initialRef = React.useRef(project.notes ?? "");
  const [nameDraft, setNameDraft] = React.useState(project.name);
  const [status, setStatus] = React.useState<ProjectStatus>(project.status);

  React.useEffect(() => resetSaveIndicator, []);

  const editor = useEditor({
    immediatelyRender: false,
    extensions: [
      StarterKit.configure({ link: { openOnClick: false, autolink: false }, underline: false }),
      TaskList,
      TaskItem.configure({ nested: true }),
      Placeholder.configure({ placeholder: "记录架构亮点、试用体验、可借鉴之处… 用 ==双等号== 标出重点" }),
      Highlight,
      PaperUnderline,
      Image.configure({ inline: true }),
      ImageUpload.configure({
        onError: (message) => toast({ title: "图片上传失败", description: message, variant: "error" }),
      }),
      Markdown.configure({ html: false, breaks: false, linkify: false }),
    ],
    content: initialRef.current,
    editorProps: {
      attributes: { class: "tiptap-prose focus:outline-none" },
    },
  });

  const saveNowRef = React.useRef<() => void>(() => {});
  useGlobalHotkeys([{ combo: "mod+s", inEditor: true, handler: () => saveNowRef.current() }]);

  React.useEffect(() => {
    if (!editor) return;
    let timer: number | undefined;
    let disposed = false;
    let idleToken = 0;

    const saveNow = async () => {
      window.clearTimeout(timer);
      const markdown = getMarkdown(editor);
      if (markdown == null || markdown === initialRef.current) return;
      setSaveIndicator("saving");
      const res = await saveProjectNotes({ id: project.id, notes: markdown });
      if (disposed || editor.isDestroyed) return;
      if (res.ok) {
        initialRef.current = markdown;
        setSaveIndicator("saved");
        const stamp = ++idleToken;
        window.setTimeout(() => {
          if (stamp === idleToken) setSaveIndicator("idle");
        }, 3000);
      } else {
        setSaveIndicator("dirty");
      }
    };
    saveNowRef.current = () => void saveNow();

    const handler = () => {
      const markdown = getMarkdown(editor);
      if (markdown != null && markdown !== initialRef.current) {
        setSaveIndicator("dirty");
        ++idleToken;
      }
      window.clearTimeout(timer);
      timer = window.setTimeout(() => void saveNow(), AUTOSAVE_DELAY);
    };

    editor.on("update", handler);
    editor.on("blur", () => void saveNow());
    return () => {
      disposed = true;
      window.clearTimeout(timer);
    };
  }, [editor, project.id]);

  async function saveName() {
    const next = nameDraft.trim();
    if (!next || next === project.name) {
      setNameDraft(project.name);
      return;
    }
    const res = await updateProject({ id: project.id, name: next });
    if (res.ok) router.refresh();
    else {
      setNameDraft(project.name);
      toast({ title: "重命名失败", description: res.error, variant: "error" });
    }
  }

  async function onStatusChange(next: ProjectStatus) {
    setStatus(next);
    const res = await setProjectStatus({ id: project.id, status: next });
    if (res.ok) router.refresh();
    else {
      setStatus(project.status);
      toast({ title: "状态更新失败", description: res.error, variant: "error" });
    }
  }

  const starText = formatStars(project.stars);

  return (
    <div className="w-full pb-10">
      <article className="paper-sheet relative rounded-paper border border-paper-hairline-strong/80 bg-paper-bg px-6 py-10 shadow-paper sm:px-12 sm:py-12">
        <input
          type="text"
          value={nameDraft}
          onChange={(e) => setNameDraft(e.target.value)}
          onBlur={() => void saveName()}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              e.currentTarget.blur();
            } else if (e.key === "Escape") {
              setNameDraft(project.name);
              e.currentTarget.blur();
            }
          }}
          aria-label="项目名称"
          className="paper-title-input"
        />

        {/* 项目元信息条 */}
        <div className="mb-4 flex flex-wrap items-center gap-2 text-[12px] text-paper-ink-muted">
          <a
            href={project.repo_url}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 rounded-chip bg-paper-tint px-2 py-0.5 font-mono text-[11.5px] text-paper-accent transition-colors hover:bg-paper-hairline"
          >
            {hostOf(project.repo_url)}
            <ExternalLink size={11} />
          </a>

          {project.homepage && (
            <a
              href={project.homepage}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 rounded-chip bg-paper-tint px-2 py-0.5 text-[11.5px] text-paper-ink-muted transition-colors hover:bg-paper-hairline hover:text-paper-ink"
            >
              <Globe size={11} />
              官网
            </a>
          )}

          {starText && (
            <span className="inline-flex items-center gap-1 rounded-chip bg-paper-tint px-2 py-0.5 font-mono text-[11.5px] text-paper-ink">
              <Star size={11} className="fill-amber-500 text-amber-500" />
              {starText}
            </span>
          )}

          {project.language && (
            <span className="inline-flex items-center gap-1.5 rounded-chip bg-paper-tint px-2 py-0.5 text-[11.5px] text-paper-ink">
              <span
                aria-hidden
                className="size-2 rounded-full"
                style={{ backgroundColor: languageColor(project.language) }}
              />
              {project.language}
            </span>
          )}

          <select
            value={status}
            onChange={(e) => void onStatusChange(e.target.value as ProjectStatus)}
            aria-label="追踪状态"
            className="ml-auto h-6.5 rounded-chip border border-paper-hairline-strong bg-paper-card px-2 text-[11.5px] font-medium text-paper-ink outline-none focus:border-paper-accent"
          >
            {PROJECT_STATUSES.map((s) => (
              <option key={s} value={s}>
                {PROJECT_STATUS_LABEL[s]}
              </option>
            ))}
          </select>
        </div>

        {project.description && (
          <p className="mb-6 rounded-[10px] border border-paper-hairline bg-paper-tint/70 px-3.5 py-2.5 text-[13.5px] leading-relaxed text-paper-ink-muted">
            {project.description}
          </p>
        )}

        <EditorToolbar editor={editor} />
        <EditorContent editor={editor} />
      </article>
    </div>
  );
}
