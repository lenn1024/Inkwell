import { Extension } from "@tiptap/core";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { uploadImage } from "@/lib/image-upload";

export interface ImageUploadOptions {
  /** 上传失败时的回调（用于 toast 提示） */
  onError?: (message: string) => void;
}

/** 从粘贴板 / 拖拽的 DataTransfer 里收集图片文件 */
function collectImageFiles(data: DataTransfer | null): File[] {
  if (!data) return [];
  const files: File[] = [];
  if (data.files && data.files.length > 0) {
    for (const f of Array.from(data.files)) {
      if (f.type.startsWith("image/")) files.push(f);
    }
  }
  if (files.length === 0 && data.items) {
    for (const item of Array.from(data.items)) {
      if (item.kind === "file" && item.type.startsWith("image/")) {
        const f = item.getAsFile();
        if (f) files.push(f);
      }
    }
  }
  return files;
}

/**
 * 图片粘贴 / 拖拽上传扩展：
 * 粘贴或拖入图片文件 → 上传到 /api/uploads → 在落点插入 image 节点。
 * 非图片的粘贴/拖拽返回 false，交回编辑器默认行为（文字、HTML 等）。
 */
export const ImageUpload = Extension.create<ImageUploadOptions>({
  name: "imageUpload",

  addOptions() {
    return { onError: undefined };
  },

  addProseMirrorPlugins() {
    const { editor } = this;
    const onError = this.options.onError;

    async function insertImages(files: File[], pos: number) {
      let at = pos;
      for (const file of files) {
        const result = await uploadImage(file);
        if (!result.ok || !result.url) {
          onError?.(result.error ?? "图片上传失败");
          continue;
        }
        const alt = file.name.replace(/\.[^.]+$/, "");
        const node = { type: "image", attrs: { src: result.url, alt } };
        editor.chain().focus().insertContentAt(at, node).run();
        at += 1;
      }
    }

    return [
      new Plugin({
        key: new PluginKey("imageUpload"),
        props: {
          handlePaste: (view, event) => {
            const files = collectImageFiles(event.clipboardData);
            if (files.length === 0) return false;
            event.preventDefault();
            void insertImages(files, view.state.selection.from);
            return true;
          },
          handleDrop: (view, event) => {
            const files = collectImageFiles(event.dataTransfer);
            if (files.length === 0) return false;
            event.preventDefault();
            const coords = view.posAtCoords({ left: event.clientX, top: event.clientY });
            void insertImages(files, coords?.pos ?? view.state.selection.from);
            return true;
          },
        },
      }),
    ];
  },
});
