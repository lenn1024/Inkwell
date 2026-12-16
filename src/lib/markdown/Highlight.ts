import { Mark, mergeAttributes, markInputRule } from "@tiptap/core";
import type { MarkdownIt } from "markdown-it";
import { highlightIt } from "./highlight-it";

/**
 * ==高亮== mark（§6.4 阅读笔记）：
 * - 输入：markInputRule 让用户键入 `==文本==` 即时上高亮
 * - 解析：markdown-it 插件把 `==x==` 转 <mark data-paper-highlight>，由 parseHTML 接住
 * - 序列化：tiptap-markdown mark spec { open: "==", close: "==" }
 * - 渲染：globals.css 的 mark[data-paper-highlight] 上 --tl-paper-highlight 底色
 */
export interface HighlightOptions {
  HTMLAttributes: Record<string, unknown>;
}

/** ==文本== → 高亮 mark（末尾输入 == 触发） */
const HIGHLIGHT_INPUT_RE = /==([^=]+)==$/;

export const Highlight = Mark.create<HighlightOptions>({
  name: "paperHighlight",

  addOptions() {
    return { HTMLAttributes: {} };
  },

  parseHTML() {
    return [{ tag: `mark[data-paper-highlight]` }];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      "mark",
      mergeAttributes(this.options.HTMLAttributes, HTMLAttributes, {
        "data-paper-highlight": "true",
      }),
      0,
    ];
  },

  addInputRules() {
    return [
      markInputRule({
        find: HIGHLIGHT_INPUT_RE,
        type: this.type,
      }),
    ];
  },

  addCommands() {
    return {
      setPaperHighlight:
        () =>
        ({ commands }) =>
          commands.setMark(this.name),
      togglePaperHighlight:
        () =>
        ({ commands }) =>
          commands.toggleMark(this.name),
      unsetPaperHighlight:
        () =>
        ({ commands }) =>
          commands.unsetMark(this.name),
    };
  },

  addKeyboardShortcuts() {
    return {
      "Mod-Shift-h": () => this.editor.commands.togglePaperHighlight(),
    };
  },

  addStorage() {
    return {
      markdown: {
        serialize: {
          open: "==",
          close: "==",
          mixable: true,
          expelEnclosingWhitespace: true,
        } as {
          open: string;
          close: string;
          mixable: boolean;
          expelEnclosingWhitespace: boolean;
        },
        parse: {
          setup(md: MarkdownIt) {
            md.use(highlightIt);
          },
          updateDOM() {
            // no-op：节点由 parseHTML 的 mark[data-paper-highlight] 规则生成
          },
        },
      },
    };
  },
});

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    paperHighlight: {
      setPaperHighlight: () => ReturnType;
      togglePaperHighlight: () => ReturnType;
      unsetPaperHighlight: () => ReturnType;
    };
  }
}
